import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { saveAnalysisIfUnique } from '../services/analysisPersistenceService.js';
import { analyzeSingleText, isMlUnavailableError } from '../services/mlClient.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function createReview(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const { text, productName = '', model = 'ensemble', reviewDate = null } = req.body;

    let mlResult;
    try {
      mlResult = await analyzeSingleText({
        text: text.trim(),
        model,
        productName: typeof productName === 'string' ? productName.trim().slice(0, 80) : '',
      });
    } catch (mlErr) {
      if (isMlUnavailableError(mlErr)) {
        return next(new ApiError(mlErr.statusCode || 503, mlErr.message || 'ML service is currently unavailable.'));
      }
      throw mlErr;
    }

    const parsedDate = reviewDate ? new Date(reviewDate) : new Date();
    const { doc, duplicatePrevented } = await saveAnalysisIfUnique({
      userId,
      productName: typeof productName === 'string' ? productName.trim().slice(0, 80) : null,
      source: 'manual',
      mlResult,
      reviewDate: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
    });

    return sendSuccess(res, {
      statusCode: duplicatePrevented ? 200 : 201,
      message: duplicatePrevented
        ? 'Duplicate review prevented; existing analysis returned.'
        : 'Review analyzed and stored.',
      data: doc,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listReviews(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const skip = (page - 1) * limit;

    const filter = { userId };
    if (req.query.sentiment && req.query.sentiment !== 'all') {
      filter.overallSentiment = req.query.sentiment;
    }
    if (req.query.productName && req.query.productName !== 'all') {
      filter.productName = String(req.query.productName);
    }
    if (req.query.q) {
      const re = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
      filter.$or = [{ originalText: re }, { productName: re }];
    }

    const [items, total] = await Promise.all([
      Analysis.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Analysis.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Reviews retrieved successfully.',
      data: items,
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

export async function getReviewById(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const doc = await Analysis.findOne({ _id: req.params.id, userId }).lean();
    if (!doc) {
      return next(new ApiError(404, 'Review not found for your account.'));
    }

    return sendSuccess(res, {
      message: 'Review retrieved successfully.',
      data: doc,
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteReviewById(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const deleted = await Analysis.findOneAndDelete({ _id: req.params.id, userId });
    if (!deleted) {
      return next(new ApiError(404, 'Review not found or not owned by you.'));
    }

    return sendSuccess(res, {
      message: 'Review deleted successfully.',
      data: { deletedId: req.params.id },
    });
  } catch (err) {
    return next(err);
  }
}
