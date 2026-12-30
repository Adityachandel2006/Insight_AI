import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { BulkBatch } from '../models/BulkBatch.js';

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDateFilter(startDate, endDate) {
  const dateFilter = {};
  if (startDate) {
    const start = new Date(startDate);
    if (!Number.isNaN(start.getTime())) {
      start.setHours(0, 0, 0, 0);
      dateFilter.$gte = start;
    }
  }
  if (endDate) {
    const end = new Date(endDate);
    if (!Number.isNaN(end.getTime())) {
      end.setHours(23, 59, 59, 999);
      dateFilter.$lte = end;
    }
  }
  return Object.keys(dateFilter).length ? dateFilter : null;
}

export async function listUserAnalyses(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
    const skip = (page - 1) * limit;

    const filter = {
      userId: new mongoose.Types.ObjectId(req.user.id),
    };

    const q = String(req.query.q || '').trim();
    if (q) {
      const safeRe = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ originalText: safeRe }, { productName: safeRe }];
    }

    const sentiment = String(req.query.sentiment || 'all').trim();
    if (sentiment !== 'all') {
      filter.overallSentiment = sentiment;
    }

    const source = String(req.query.source || 'all').trim();
    if (source !== 'all') {
      filter.source = source;
    }

    const createdAtRange = buildDateFilter(req.query.startDate, req.query.endDate);
    if (createdAtRange) {
      filter.createdAt = createdAtRange;
    }

    const [items, total] = await Promise.all([
      Analysis.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Analysis.countDocuments(filter),
    ]);

    return res.json({
      items,
      pagination: {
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

export async function getUserAnalysisById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid analysis ID.' });
    }

    const item = await Analysis.findOne({
      _id: id,
      userId: new mongoose.Types.ObjectId(req.user.id),
    }).lean();

    if (!item) {
      return res.status(404).json({ error: 'Analysis record not found for your account.' });
    }

    return res.json({ item });
  } catch (err) {
    return next(err);
  }
}

export async function deleteUserAnalysisById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid analysis ID.' });
    }

    const deleted = await Analysis.findOneAndDelete({
      _id: id,
      userId: new mongoose.Types.ObjectId(req.user.id),
    });

    if (!deleted) {
      return res.status(404).json({ error: 'Analysis record not found or not owned by you.' });
    }

    return res.json({ deletedId: id, message: 'Analysis record deleted.' });
  } catch (err) {
    return next(err);
  }
}

export async function listUserBulkHistory(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(30, Math.max(1, Number(req.query.limit || 10)));
    const skip = (page - 1) * limit;

    const filter = {
      userId: new mongoose.Types.ObjectId(req.user.id),
    };

    const q = String(req.query.q || '').trim();
    if (q) {
      const safeRe = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ filename: safeRe }, { productName: safeRe }];
    }

    const createdAtRange = buildDateFilter(req.query.startDate, req.query.endDate);
    if (createdAtRange) {
      filter.createdAt = createdAtRange;
    }

    const [batches, total] = await Promise.all([
      BulkBatch.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-failedRecords -invalidRecords')
        .lean(),
      BulkBatch.countDocuments(filter),
    ]);

    return res.json({
      batches,
      pagination: {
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
