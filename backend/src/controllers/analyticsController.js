import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { compareProductsPayload } from '../services/mlClient.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function getAnalyticsOverview(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const [agg] = await Analysis.aggregate([
      { $match: { userId } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalReviews: { $sum: 1 },
                positiveCount: {
                  $sum: { $cond: [{ $eq: ['$overallSentiment', 'Positive'] }, 1, 0] },
                },
                neutralCount: {
                  $sum: { $cond: [{ $eq: ['$overallSentiment', 'Neutral'] }, 1, 0] },
                },
                negativeCount: {
                  $sum: { $cond: [{ $eq: ['$overallSentiment', 'Negative'] }, 1, 0] },
                },
                mixedCount: {
                  $sum: { $cond: [{ $eq: ['$overallSentiment', 'Mixed'] }, 1, 0] },
                },
              },
            },
          ],
          recentActivity: [
            { $sort: { createdAt: -1 } },
            { $limit: 5 },
            {
              $project: {
                productName: 1,
                originalText: 1,
                overallSentiment: 1,
                confidenceScore: 1,
                createdAt: 1,
              },
            },
          ],
          topAspects: [
            { $unwind: '$aspects' },
            {
              $group: {
                _id: '$aspects.aspect',
                total: { $sum: 1 },
                positive: {
                  $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Positive'] }, 1, 0] },
                },
                negative: {
                  $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Negative'] }, 1, 0] },
                },
              },
            },
            { $sort: { total: -1 } },
            { $limit: 6 },
          ],
        },
      },
    ]);

    const t = agg?.totals?.[0] || {
      totalReviews: 0,
      positiveCount: 0,
      neutralCount: 0,
      negativeCount: 0,
      mixedCount: 0,
    };

    const satisfactionScore = t.totalReviews
      ? Math.round(
          ((t.positiveCount + (t.neutralCount + t.mixedCount) * 0.5) / t.totalReviews) * 100
        )
      : 0;

    return sendSuccess(res, {
      message: 'Overview analytics retrieved.',
      data: {
        kpis: { ...t, satisfactionScore },
        recentActivity: agg?.recentActivity || [],
        topAspects: agg?.topAspects || [],
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getUserAspectAnalytics(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const docs = await Analysis.find({ userId, 'aspects.0': { $exists: true } })
      .select('productName aspects originalText')
      .lean();

    const map = new Map();
    for (const doc of docs) {
      for (const asp of doc.aspects || []) {
        const cur = map.get(asp.aspect) || {
          aspect: asp.aspect,
          positive: 0,
          neutral: 0,
          negative: 0,
          total: 0,
        };
        cur.total += 1;
        if (asp.sentiment === 'Positive') cur.positive += 1;
        else if (asp.sentiment === 'Negative') cur.negative += 1;
        else cur.neutral += 1;
        map.set(asp.aspect, cur);
      }
    }

    return sendSuccess(res, {
      message: 'Aspect analytics retrieved.',
      data: Array.from(map.values()).sort((a, b) => b.total - a.total),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getUserCompetitorAnalytics(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const productsQuery = String(req.query.products || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (productsQuery.length < 2) {
      return next(
        new ApiError(
          400,
          'Pass at least 2 comma-separated product names in ?products=BrandA,BrandB.'
        )
      );
    }

    const payloads = [];
    for (const productName of productsQuery.slice(0, 4)) {
      const docs = await Analysis.find({ userId, productName }).lean();
      const sentimentCounts = { Positive: 0, Neutral: 0, Negative: 0, Mixed: 0 };
      const aspects = {};
      for (const doc of docs) {
        if (sentimentCounts[doc.overallSentiment] !== undefined) {
          sentimentCounts[doc.overallSentiment] += 1;
        }
        for (const asp of doc.aspects || []) {
          const key = asp.aspect === 'Audio & Display' ? 'Display' : asp.aspect;
          if (!aspects[key]) aspects[key] = { positive: 0, neutral: 0, negative: 0, total: 0 };
          aspects[key].total += 1;
          if (asp.sentiment === 'Positive') aspects[key].positive += 1;
          else if (asp.sentiment === 'Negative') aspects[key].negative += 1;
          else aspects[key].neutral += 1;
        }
      }
      payloads.push({ productName, sampleSize: docs.length, sentimentCounts, aspects, topComplaints: [] });
    }

    const comparison = await compareProductsPayload({
      products: payloads,
      categories: ['Camera', 'Battery', 'Performance', 'Display', 'Price', 'Customer Support'],
    });

    return sendSuccess(res, {
      message: 'Competitor analytics retrieved.',
      data: comparison,
    });
  } catch (err) {
    return next(err);
  }
}
