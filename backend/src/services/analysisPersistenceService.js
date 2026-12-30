import crypto from 'crypto';
import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';

export function computeAnalysisDedupHash({
  userId = null,
  productName = '',
  text = '',
  modelUsed = 'ensemble',
}) {
  const uid = userId ? String(userId) : 'anon';
  const prod = String(productName || '').trim().toLowerCase();
  const normText = String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const mdl = String(modelUsed || 'ensemble').trim().toLowerCase();
  return crypto
    .createHash('sha256')
    .update(`${uid}|${prod}|${normText}|${mdl}`)
    .digest('hex');
}

export async function saveAnalysisIfUnique({
  userId = null,
  productName = null,
  source = 'manual',
  mlResult,
  reviewDate = new Date(),
  batchId = null,
  rowIndex = null,
}) {
  const normalizedUserId =
    userId && mongoose.Types.ObjectId.isValid(String(userId))
      ? new mongoose.Types.ObjectId(String(userId))
      : null;

  const dedupHash = computeAnalysisDedupHash({
    userId: normalizedUserId,
    productName: mlResult.productName ?? productName ?? '',
    text: mlResult.originalText,
    modelUsed: mlResult.modelUsed || 'ensemble',
  });

  const existing = await Analysis.findOne({
    userId: normalizedUserId,
    dedupHash,
  });

  if (existing) {
    return { doc: existing, duplicatePrevented: true, dedupHash };
  }

  const created = await Analysis.create({
    userId: normalizedUserId,
    batchId,
    rowIndex,
    productName: mlResult.productName ?? (productName || null),
    source,
    originalText: mlResult.originalText,
    dedupHash,
    modelUsed: mlResult.modelUsed,
    overallSentiment: mlResult.overallSentiment,
    confidenceScore: mlResult.confidenceScore,
    calibratedProbabilities: mlResult.calibratedProbabilities,
    aspects: mlResult.aspects,
    emotions: mlResult.emotions,
    indicators: mlResult.indicators,
    importantPhrases: mlResult.importantPhrases,
    urgency: mlResult.urgency,
    explanation: mlResult.explanation,
    reviewDate,
  });

  return { doc: created, duplicatePrevented: false, dedupHash };
}
