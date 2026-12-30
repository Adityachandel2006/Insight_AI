import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { AskSession } from '../models/AskSession.js';
import { askReviewsQuestion, isMlUnavailableError } from '../services/mlClient.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

const SUGGESTED_QUESTIONS = [
  'What are the most common customer complaints?',
  'What do customers like most about this product?',
  'Why are customers unhappy?',
  'What are the top three product issues?',
  'Compare positive and negative feedback.',
  'What improvements should we prioritize?',
];

function buildUserScopedFilter(userId, { productName = 'all', startDate = '', endDate = '' } = {}) {
  const filter = {
    userId: new mongoose.Types.ObjectId(String(userId)),
  };

  const cleanProd = String(productName || 'all').trim();
  if (cleanProd && cleanProd !== 'all') {
    filter.productName = cleanProd;
  }

  const dateCond = {};
  if (startDate) {
    const start = new Date(`${startDate}T00:00:00.000Z`);
    if (!Number.isNaN(start.getTime())) {
      dateCond.$gte = start;
    }
  }
  if (endDate) {
    const end = new Date(`${endDate}T23:59:59.999Z`);
    if (!Number.isNaN(end.getTime())) {
      dateCond.$lte = end;
    }
  }
  if (Object.keys(dateCond).length > 0) {
    filter.reviewDate = dateCond;
  }

  return filter;
}

async function aggregateExactStats(matchFilter) {
  const [agg] = await Analysis.aggregate([
    { $match: matchFilter },
    {
      $facet: {
        totals: [{ $count: 'count' }],
        sentiments: [
          { $group: { _id: '$overallSentiment', count: { $sum: 1 } } },
        ],
        aspects: [
          { $unwind: '$aspects' },
          {
            $group: {
              _id: '$aspects.aspect',
              positive: {
                $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Positive'] }, 1, 0] },
              },
              negative: {
                $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Negative'] }, 1, 0] },
              },
              neutral: {
                $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Neutral'] }, 1, 0] },
              },
              total: { $sum: 1 },
            },
          },
          { $sort: { total: -1 } },
        ],
        emotions: [
          { $match: { 'emotions.primary': { $exists: true, $ne: null } } },
          { $group: { _id: '$emotions.primary', count: { $sum: 1 } } },
        ],
      },
    },
  ]);

  const totalReviews = agg?.totals?.[0]?.count || 0;
  const sentimentCounts = { Positive: 0, Neutral: 0, Negative: 0, Mixed: 0 };
  for (const row of agg?.sentiments || []) {
    if (row._id && sentimentCounts[row._id] !== undefined) {
      sentimentCounts[row._id] = row.count;
    }
  }

  const aspectAggregates = (agg?.aspects || []).map((a) => ({
    aspect: a._id,
    positive: a.positive,
    negative: a.negative,
    neutral: a.neutral,
    total: a.total,
  }));

  const emotionCounts = {};
  for (const e of agg?.emotions || []) {
    if (e._id) emotionCounts[e._id] = e.count;
  }

  return {
    totalReviews,
    sentimentCounts,
    aspectAggregates,
    emotionCounts,
  };
}

export async function getAskScopeOptions(req, res, next) {
  try {
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const [summary] = await Analysis.aggregate([
      { $match: { userId: userObjId } },
      {
        $group: {
          _id: null,
          totalReviews: { $sum: 1 },
          products: { $addToSet: '$productName' },
          minDate: { $min: '$reviewDate' },
          maxDate: { $max: '$reviewDate' },
        },
      },
    ]);

    const products = (summary?.products || [])
      .filter((p) => typeof p === 'string' && p.trim().length > 0)
      .sort((a, b) => a.localeCompare(b));

    return sendSuccess(res, {
      message: 'Ask scope options loaded.',
      data: {
        totalReviews: summary?.totalReviews || 0,
        products,
        minDate: summary?.minDate ? new Date(summary.minDate).toISOString().slice(0, 10) : '',
        maxDate: summary?.maxDate ? new Date(summary.maxDate).toISOString().slice(0, 10) : '',
        suggestedQuestions: SUGGESTED_QUESTIONS,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listAskSessions(req, res, next) {
  try {
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const sessions = await AskSession.find({ userId: userObjId })
      .sort({ updatedAt: -1 })
      .limit(25)
      .select('title filters messages.role createdAt updatedAt')
      .lean();

    const formatted = sessions.map((s) => ({
      id: s._id,
      title: s.title,
      filters: s.filters,
      messageCount: s.messages?.length || 0,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));

    return sendSuccess(res, {
      message: 'Ask Your Reviews sessions retrieved.',
      data: formatted,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAskSessionById(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ApiError(400, 'Invalid session ID.'));
    }
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const session = await AskSession.findOne({ _id: req.params.id, userId: userObjId }).lean();
    if (!session) {
      return next(new ApiError(404, 'Conversation session not found for your account.'));
    }
    return sendSuccess(res, {
      message: 'Session loaded.',
      data: {
        id: session._id,
        title: session.title,
        filters: session.filters,
        messages: session.messages,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteAskSession(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ApiError(400, 'Invalid session ID.'));
    }
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const deleted = await AskSession.findOneAndDelete({ _id: req.params.id, userId: userObjId });
    if (!deleted) {
      return next(new ApiError(404, 'Conversation session not found for your account.'));
    }
    return sendSuccess(res, { message: 'Conversation session deleted.' });
  } catch (err) {
    return next(err);
  }
}

export async function askQuestion(req, res, next) {
  try {
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const question = String(req.body?.question || '').trim();
    if (question.length < 3) {
      return next(new ApiError(400, 'Question must be at least 3 characters long.'));
    }
    if (question.length > 600) {
      return next(new ApiError(400, 'Question cannot exceed 600 characters.'));
    }

    const sessionId = req.body?.sessionId || null;
    let session = null;
    if (sessionId) {
      if (!mongoose.Types.ObjectId.isValid(String(sessionId))) {
        return next(new ApiError(400, 'Invalid conversation sessionId.'));
      }
      session = await AskSession.findOne({ _id: sessionId, userId: userObjId });
      if (!session) {
        return next(new ApiError(404, 'Conversation session not found for your account.'));
      }
    }

    const incomingFilters = req.body?.filters || {};
    const effectiveFilters = {
      productName: String(
        incomingFilters.productName ?? session?.filters?.productName ?? 'all'
      ).trim(),
      startDate: String(
        incomingFilters.startDate ?? session?.filters?.startDate ?? ''
      ).trim(),
      endDate: String(
        incomingFilters.endDate ?? session?.filters?.endDate ?? ''
      ).trim(),
    };

    const matchFilter = buildUserScopedFilter(req.user.id, effectiveFilters);
    const [stats, rawReviews] = await Promise.all([
      aggregateExactStats(matchFilter),
      Analysis.find(matchFilter)
        .sort({ reviewDate: -1, createdAt: -1 })
        .limit(350)
        .select('_id originalText productName overallSentiment confidenceScore reviewDate aspects emotions.primary')
        .lean(),
    ]);

    const serializedReviews = rawReviews.map((r) => ({
      id: String(r._id),
      text: r.originalText,
      productName: r.productName || 'Unspecified',
      overallSentiment: r.overallSentiment,
      confidenceScore: r.confidenceScore,
      reviewDate: r.reviewDate ? new Date(r.reviewDate).toISOString() : null,
      aspects: (r.aspects || []).map((a) => ({
        aspect: a.aspect,
        sentiment: a.sentiment,
      })),
      emotion: r.emotions?.primary || null,
    }));

    const priorTurns = (session?.messages || []).slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
      focusedAspect: m.focusedAspect || null,
      intent: m.intent || 'general',
    }));

    let ragResult;
    try {
      ragResult = await askReviewsQuestion({
        question,
        scope: {
          productName:
            effectiveFilters.productName === 'all' ? '' : effectiveFilters.productName,
          startDate: effectiveFilters.startDate || null,
          endDate: effectiveFilters.endDate || null,
        },
        stats,
        reviews: serializedReviews,
        conversationHistory: priorTurns,
      });
    } catch (mlErr) {
      if (isMlUnavailableError(mlErr)) {
        return next(new ApiError(mlErr.statusCode || 503, mlErr.message || 'ML service is unavailable.'));
      }
      throw mlErr;
    }

    const userMsg = {
      role: 'user',
      content: question,
      createdAt: new Date(),
    };
    const assistantMsg = {
      role: 'assistant',
      content: ragResult.answer,
      evidenceStatus: ragResult.evidenceStatus || 'strong',
      intent: ragResult.intent || 'general',
      focusedAspect: ragResult.focusedAspect || null,
      evidenceCounts: ragResult.evidenceCounts,
      keyInsights: ragResult.keyInsights || [],
      supportingReviews: ragResult.supportingReviews || [],
      followUpSuggestions: ragResult.followUpSuggestions || [],
      createdAt: new Date(),
    };

    if (!session) {
      session = await AskSession.create({
        userId: userObjId,
        title: question.slice(0, 72),
        filters: effectiveFilters,
        messages: [userMsg, assistantMsg],
      });
    } else {
      session.filters = effectiveFilters;
      session.messages.push(userMsg, assistantMsg);
      await session.save();
    }

    return sendSuccess(res, {
      message: 'Review question answered from verified evidence.',
      data: {
        sessionId: session._id,
        title: session.title,
        filters: session.filters,
        reply: assistantMsg,
        messages: session.messages,
      },
    });
  } catch (err) {
    return next(err);
  }
}
