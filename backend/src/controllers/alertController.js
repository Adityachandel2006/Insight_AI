import mongoose from 'mongoose';
import { SentimentAlert } from '../models/SentimentAlert.js';
import {
  evaluateUserAlerts,
  getOrCreateAlertRule,
} from '../services/alertMonitorService.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function listAlerts(req, res, next) {
  try {
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const skip = (page - 1) * limit;

    const filter = { userId: userObjId };
    if (req.query.unreadOnly === 'true' || req.query.status === 'unread') {
      filter.isRead = false;
    } else if (req.query.status === 'read') {
      filter.isRead = true;
    }

    if (req.query.severity && ['warning', 'critical'].includes(req.query.severity)) {
      filter.severity = req.query.severity;
    }

    const [alerts, total, unreadCount] = await Promise.all([
      SentimentAlert.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SentimentAlert.countDocuments(filter),
      SentimentAlert.countDocuments({ userId: userObjId, isRead: false }),
    ]);

    return sendSuccess(res, {
      message: 'Sentiment alerts retrieved.',
      data: { alerts, unreadCount },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAlertRules(req, res, next) {
  try {
    const rule = await getOrCreateAlertRule(req.user.id);
    return sendSuccess(res, {
      message: 'Alert monitoring rules retrieved.',
      data: rule,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateAlertRules(req, res, next) {
  try {
    const rule = await getOrCreateAlertRule(req.user.id);
    const body = req.body || {};

    const numChecks = [
      ['negativePctThreshold', 5, 95, 'Negative percentage threshold'],
      ['spikeDeltaPct', 5, 80, 'Baseline spike threshold'],
      ['minSampleSize', 5, 500, 'Minimum sample size'],
      ['minBaselineSampleSize', 5, 500, 'Minimum baseline sample size'],
      ['minComplaintMentions', 2, 100, 'Minimum complaint mentions'],
      ['monitorWindowDays', 1, 90, 'Monitor window (days)'],
      ['baselineWindowDays', 7, 180, 'Baseline window (days)'],
      ['cooldownHours', 1, 168, 'Incident cooldown (hours)'],
    ];

    for (const [field, minVal, maxVal, label] of numChecks) {
      if (body[field] !== undefined) {
        const val = Number(body[field]);
        if (!Number.isFinite(val) || val < minVal || val > maxVal) {
          return next(new ApiError(400, `${label} must be between ${minVal} and ${maxVal}.`));
        }
        rule[field] = val;
      }
    }

    if (body.enabled !== undefined) {
      rule.enabled = Boolean(body.enabled);
    }

    if (Array.isArray(body.monitoredProducts)) {
      rule.monitoredProducts = body.monitoredProducts
        .map((p) => String(p).trim())
        .filter(Boolean)
        .slice(0, 50);
    }

    await rule.save();
    return sendSuccess(res, {
      message: 'Alert monitoring rules updated.',
      data: rule,
    });
  } catch (err) {
    return next(err);
  }
}

export async function triggerManualEvaluation(req, res, next) {
  try {
    const result = await evaluateUserAlerts(req.user.id);
    return sendSuccess(res, {
      message:
        result.createdAlerts.length > 0
          ? `Monitoring check completed: ${result.createdAlerts.length} new alert(s) triggered.`
          : 'Monitoring check completed with no new alerts triggered.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function markAlertRead(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ApiError(400, 'Invalid alert ID.'));
    }
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const updated = await SentimentAlert.findOneAndUpdate(
      { _id: req.params.id, userId: userObjId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean();

    if (!updated) {
      return next(new ApiError(404, 'Alert not found for your account.'));
    }

    return sendSuccess(res, {
      message: 'Alert marked as read.',
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
}

export async function markAllAlertsRead(req, res, next) {
  try {
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const result = await SentimentAlert.updateMany(
      { userId: userObjId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return sendSuccess(res, {
      message: `Marked ${result.modifiedCount || 0} alert(s) as read.`,
      data: { modifiedCount: result.modifiedCount || 0 },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteAlertById(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ApiError(400, 'Invalid alert ID.'));
    }
    const userObjId = new mongoose.Types.ObjectId(req.user.id);
    const deleted = await SentimentAlert.findOneAndDelete({
      _id: req.params.id,
      userId: userObjId,
    });
    if (!deleted) {
      return next(new ApiError(404, 'Alert not found for your account.'));
    }
    return sendSuccess(res, { message: 'Alert removed from history.' });
  } catch (err) {
    return next(err);
  }
}
