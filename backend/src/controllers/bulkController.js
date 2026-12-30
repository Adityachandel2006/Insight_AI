import fs from 'fs/promises';
import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { BulkBatch } from '../models/BulkBatch.js';
import { enqueueBulkJob, retryFailedBatchRecords } from '../services/bulkJobService.js';
import { buildBatchCsv, streamBatchPdfReport } from '../services/exportService.js';
import {
  parseUploadedFile,
  sanitizeFilename,
  validateAndPartitionRows,
  validateFileType,
} from '../services/fileParserService.js';

function detectColumn(columns, candidates) {
  const lowered = columns.map((c) => ({ raw: c, norm: c.toLowerCase() }));
  for (const cand of candidates) {
    const match = lowered.find((c) => c.norm === cand || c.norm.includes(cand));
    if (match) return match.raw;
  }
  return '';
}

async function cleanupUploadedFile(file) {
  if (file?.path) {
    await fs.unlink(file.path).catch(() => {});
  }
}

export async function previewBulkFile(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a .csv or .xlsx file.' });
    }

    const fileType = validateFileType(req.file.originalname, req.file.mimetype);
    if (!fileType) {
      return res.status(400).json({ error: 'Only .csv and .xlsx files are supported.' });
    }

    const { columns, rows } = await parseUploadedFile(req.file.path, fileType);
    if (columns.length === 0 || rows.length === 0) {
      return res.status(400).json({
        error: 'The uploaded file has no data rows or column headers.',
      });
    }

    const suggestedReviewColumn =
      detectColumn(columns, ['review', 'feedback', 'comment', 'text', 'body', 'message']) ||
      columns[0];
    const suggestedProductColumn = detectColumn(columns, ['product', 'item', 'brand', 'sku']);

    return res.json({
      filename: sanitizeFilename(req.file.originalname),
      fileType,
      totalRows: rows.length,
      columns,
      suggestedReviewColumn,
      suggestedProductColumn,
      previewRows: rows.slice(0, 10),
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not parse uploaded file.' });
  } finally {
    await cleanupUploadedFile(req.file);
  }
}

export async function processBulkFile(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please attach a .csv or .xlsx file.' });
    }

    const fileType = validateFileType(req.file.originalname, req.file.mimetype);
    if (!fileType) {
      return res.status(400).json({ error: 'Only .csv and .xlsx files are supported.' });
    }

    const reviewColumn = String(req.body?.reviewColumn || '').trim();
    const productColumn = String(req.body?.productColumn || '').trim();
    const defaultProduct = String(req.body?.productName || '').trim().slice(0, 80);
    const model = String(req.body?.model || 'ensemble').trim();

    if (!reviewColumn) {
      return res.status(400).json({ error: 'Please select which column contains review text.' });
    }

    const { columns, rows } = await parseUploadedFile(req.file.path, fileType);
    if (!columns.includes(reviewColumn)) {
      return res.status(400).json({
        error: `Selected review column "${reviewColumn}" was not found in the uploaded file.`,
      });
    }

    if (productColumn && !columns.includes(productColumn)) {
      return res.status(400).json({
        error: `Selected product column "${productColumn}" was not found in the uploaded file.`,
      });
    }

    const { validRecords, invalidRecords } = validateAndPartitionRows(
      rows,
      reviewColumn,
      productColumn,
      defaultProduct
    );

    if (validRecords.length === 0) {
      return res.status(400).json({
        error: 'No valid review rows were found in the selected column.',
        invalidRows: invalidRecords.length,
        invalidRecords: invalidRecords.slice(0, 20),
      });
    }

    const batch = await BulkBatch.create({
      userId: req.user?.id || null,
      filename: sanitizeFilename(req.file.originalname),
      fileType,
      productName: defaultProduct,
      reviewColumn,
      productColumn,
      modelUsed: model,
      status: 'queued',
      totalRows: rows.length,
      validRows: validRecords.length,
      invalidRows: invalidRecords.length,
      invalidRecords: invalidRecords.slice(0, 100),
    });

    enqueueBulkJob({
      batchId: batch._id,
      validRecords,
      fileType,
      model,
    });

    return res.status(202).json({
      batchId: batch._id,
      status: batch.status,
      filename: batch.filename,
      totalRows: batch.totalRows,
      validRows: batch.validRows,
      invalidRows: batch.invalidRows,
      invalidRecords: batch.invalidRecords,
    });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFile(req.file);
  }
}

function canAccessBatch(batch, user) {
  if (!batch.userId) return true;
  return Boolean(user?.id && String(batch.userId) === String(user.id));
}

export async function listBulkBatches(req, res, next) {
  try {
    const filter = req.user?.id ? { userId: req.user.id } : { userId: null };
    const batches = await BulkBatch.find(filter)
      .sort({ createdAt: -1 })
      .limit(20)
      .select('-failedRecords -invalidRecords')
      .lean();
    return res.json({ batches });
  } catch (err) {
    return next(err);
  }
}

export async function getBulkBatchDetails(req, res, next) {
  try {
    const { batchId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      return res.status(400).json({ error: 'Invalid batch ID.' });
    }

    const batch = await BulkBatch.findById(batchId).lean();
    if (!batch) {
      return res.status(404).json({ error: 'Batch not found.' });
    }
    if (!canAccessBatch(batch, req.user)) {
      return res.status(403).json({ error: 'You do not have permission to access this batch.' });
    }

    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const skip = (page - 1) * limit;

    const filter = { batchId: batch._id };
    if (req.query.sentiment && req.query.sentiment !== 'all') {
      filter.overallSentiment = req.query.sentiment;
    }

    const [records, totalRecords] = await Promise.all([
      Analysis.find(filter).sort({ rowIndex: 1 }).skip(skip).limit(limit).lean(),
      Analysis.countDocuments(filter),
    ]);

    const aspectInsights = Object.entries(batch.aspectStats || {}).map(([aspect, counts]) => ({
      aspect,
      positive: counts.Positive || 0,
      neutral: counts.Neutral || 0,
      negative: counts.Negative || 0,
      total: (counts.Positive || 0) + (counts.Neutral || 0) + (counts.Negative || 0),
    }));

    return res.json({
      batch: {
        ...batch,
        aspectInsights: aspectInsights.sort((a, b) => b.total - a.total),
      },
      records,
      pagination: {
        page,
        limit,
        totalRecords,
        totalPages: Math.max(1, Math.ceil(totalRecords / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function retryBulkBatch(req, res, next) {
  try {
    const { batchId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      return res.status(400).json({ error: 'Invalid batch ID.' });
    }
    const existing = await BulkBatch.findById(batchId).select('userId').lean();
    if (!existing) return res.status(404).json({ error: 'Batch not found.' });
    if (!canAccessBatch(existing, req.user)) {
      return res.status(403).json({ error: 'You do not have permission to retry this batch.' });
    }
    const batch = await retryFailedBatchRecords(batchId);
    return res.status(202).json({
      batchId: batch._id,
      status: batch.status,
      message: 'Retrying failed records in background.',
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
}

export async function exportBulkCsv(req, res, next) {
  try {
    const { batchId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      return res.status(400).json({ error: 'Invalid batch ID.' });
    }

    const batch = await BulkBatch.findById(batchId).lean();
    if (!batch) {
      return res.status(404).json({ error: 'Batch not found.' });
    }
    if (!canAccessBatch(batch, req.user)) {
      return res.status(403).json({ error: 'You do not have permission to export this batch.' });
    }

    const analyses = await Analysis.find({ batchId: batch._id }).sort({ rowIndex: 1 }).lean();
    const csvContent = buildBatchCsv(analyses);
    const safeName = sanitizeFilename(batch.filename.replace(/\.(csv|xlsx)$/i, ''));

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-analyzed.csv"`);
    return res.send(csvContent);
  } catch (err) {
    return next(err);
  }
}

export async function exportBulkPdf(req, res, next) {
  try {
    const { batchId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      return res.status(400).json({ error: 'Invalid batch ID.' });
    }

    const batch = await BulkBatch.findById(batchId);
    if (!batch) {
      return res.status(404).json({ error: 'Batch not found.' });
    }
    if (!canAccessBatch(batch, req.user)) {
      return res.status(403).json({ error: 'You do not have permission to export this report.' });
    }

    const analyses = await Analysis.find({ batchId: batch._id }).sort({ rowIndex: 1 }).lean();
    const safeName = sanitizeFilename(batch.filename.replace(/\.(csv|xlsx)$/i, ''));

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-report.pdf"`);
    return streamBatchPdfReport(batch, analyses, res);
  } catch (err) {
    return next(err);
  }
}
