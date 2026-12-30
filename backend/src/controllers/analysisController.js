import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { saveAnalysisIfUnique } from '../services/analysisPersistenceService.js';
import { analyzeSingleText, isMlUnavailableError } from '../services/mlClient.js';

const MAX_REVIEW_LENGTH = 5000;

export async function analyzeSingle(req, res, next) {
  try {
    const { text, productName = '', model = 'ensemble', saveToHistory = true } = req.body || {};

    if (typeof text !== 'string' || text.trim().length < 3) {
      return res.status(400).json({
        error: 'Review text must be at least 3 characters long.',
      });
    }

    if (text.length > MAX_REVIEW_LENGTH) {
      return res.status(400).json({
        error: `Review text cannot exceed ${MAX_REVIEW_LENGTH} characters.`,
      });
    }

    const cleanProductName = typeof productName === 'string' ? productName.trim().slice(0, 80) : '';
    const mlResult = await analyzeSingleText({
      text: text.trim(),
      model,
      productName: cleanProductName,
    });

    let savedDoc = null;
    let duplicatePrevented = false;
    if (saveToHistory) {
      const persistence = await saveAnalysisIfUnique({
        userId: req.user?.id || null,
        productName: cleanProductName || null,
        source: 'manual',
        mlResult,
      });
      savedDoc = persistence.doc;
      duplicatePrevented = persistence.duplicatePrevented;
    }

    return res.status(200).json({
      ...mlResult,
      id: savedDoc?._id || null,
      savedToHistory: Boolean(savedDoc),
      duplicatePrevented,
    });
  } catch (err) {
    if (isMlUnavailableError(err)) {
      return res.status(err.statusCode || 503).json({
        error: err.message || 'ML analysis service is currently unavailable.',
        code: err.code || 'ML_SERVICE_UNAVAILABLE',
      });
    }
    return next(err);
  }
}

export async function listAnalyses(req, res, next) {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const page = Math.max(1, Number(req.query.page || 1));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.user?.id && mongoose.Types.ObjectId.isValid(req.user.id)) {
      filter.userId = new mongoose.Types.ObjectId(req.user.id);
    }
    if (req.query.sentiment && req.query.sentiment !== 'all') {
      filter.overallSentiment = req.query.sentiment;
    }
    if (req.query.product && req.query.product !== 'all') {
      filter.productName = String(req.query.product);
    }

    const [items, total] = await Promise.all([
      Analysis.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Analysis.countDocuments(filter),
    ]);

    return res.json({ items, total, page, limit });
  } catch (err) {
    return next(err);
  }
}
