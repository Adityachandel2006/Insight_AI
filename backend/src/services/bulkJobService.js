import { Analysis } from '../models/Analysis.js';
import { BulkBatch } from '../models/BulkBatch.js';
import { computeAnalysisDedupHash } from './analysisPersistenceService.js';
import { analyzeBatchChunk, isMlUnavailableError } from './mlClient.js';

const CHUNK_SIZE = 25;

function yieldToEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

function mergeAspectStats(currentMap, chunkStats = {}) {
  const next = new Map(currentMap);
  for (const [aspectName, counts] of Object.entries(chunkStats)) {
    const existing = next.get(aspectName) || { Positive: 0, Neutral: 0, Negative: 0 };
    next.set(aspectName, {
      Positive: (existing.Positive || 0) + (counts.Positive || 0),
      Neutral: (existing.Neutral || 0) + (counts.Neutral || 0),
      Negative: (existing.Negative || 0) + (counts.Negative || 0),
    });
  }
  return next;
}

async function processChunksForBatch(batchId, records, fileType, model) {
  try {
    const batch = await BulkBatch.findById(batchId);
    if (!batch) return;

    batch.status = 'processing';
    await batch.save();

    const totalToProcess = records.length;
    if (totalToProcess === 0) {
      batch.status = 'failed';
      batch.errorMessage = 'No valid review rows to analyze.';
      batch.progressPct = 100;
      await batch.save();
      return;
    }

    for (let offset = 0; offset < records.length; offset += CHUNK_SIZE) {
      const chunk = records.slice(offset, offset + CHUNK_SIZE);
      await yieldToEventLoop();

      try {
        const mlResponse = await analyzeBatchChunk({ items: chunk, model });
        const docsToInsert = [];

        const candidates = [];
        for (const itemResult of mlResponse.results || []) {
          const originalItem = chunk.find((c) => c.rowIndex === itemResult.rowIndex);
          if (itemResult.status === 'success' && itemResult.analysis) {
            const a = itemResult.analysis;
            const resolvedProduct = a.productName || originalItem?.productName || batch.productName || null;
            const dedupHash = computeAnalysisDedupHash({
              userId: batch.userId || null,
              productName: resolvedProduct || '',
              text: a.originalText,
              modelUsed: a.modelUsed || model,
            });
            candidates.push({ itemResult, a, resolvedProduct, dedupHash });
          } else {
            batch.failedCount += 1;
            batch.failedRecords.push({
              rowIndex: itemResult.rowIndex,
              text: originalItem?.text || '',
              productName: originalItem?.productName || '',
              error: itemResult.error || 'ML service rejected record',
            });
          }
        }

        const existingHashes = new Set();
        if (candidates.length > 0) {
          const found = await Analysis.find({
            userId: batch.userId || null,
            dedupHash: { $in: candidates.map((c) => c.dedupHash) },
          })
            .select('dedupHash')
            .lean();
          for (const f of found) {
            existingHashes.add(f.dedupHash);
          }
        }

        const seenInChunk = new Set();
        for (const cand of candidates) {
          const { itemResult, a, resolvedProduct, dedupHash } = cand;
          if (existingHashes.has(dedupHash) || seenInChunk.has(dedupHash)) {
            continue;
          }
          seenInChunk.add(dedupHash);

          docsToInsert.push({
            userId: batch.userId || null,
            batchId: batch._id,
            rowIndex: itemResult.rowIndex,
            productName: resolvedProduct,
            source: fileType,
            originalText: a.originalText,
            dedupHash,
            modelUsed: a.modelUsed,
            overallSentiment: a.overallSentiment,
            confidenceScore: a.confidenceScore,
            calibratedProbabilities: a.calibratedProbabilities,
            aspects: a.aspects,
            emotions: a.emotions,
            indicators: a.indicators,
            importantPhrases: a.importantPhrases,
            urgency: a.urgency,
            explanation: a.explanation,
          });

          batch.successCount += 1;
          const sentKey = a.overallSentiment;
          if (batch.sentimentDistribution[sentKey] !== undefined) {
            batch.sentimentDistribution[sentKey] += 1;
          }
        }

        if (docsToInsert.length > 0) {
          await Analysis.insertMany(docsToInsert, { ordered: false });
        }

        batch.aspectStats = mergeAspectStats(batch.aspectStats, mlResponse.aspectStats);
      } catch (chunkErr) {
        const errText = isMlUnavailableError(chunkErr)
          ? chunkErr.message
          : chunkErr?.response?.data?.error || chunkErr.message || 'ML batch chunk failed';
        // Record partial chunk failure without aborting remaining chunks
        for (const item of chunk) {
          batch.failedCount += 1;
          batch.failedRecords.push({
            rowIndex: item.rowIndex,
            text: item.text,
            productName: item.productName || '',
            error: errText,
          });
        }
      }

      batch.processedRows += chunk.length;
      batch.progressPct = Math.min(
        100,
        Math.round((batch.processedRows / Math.max(batch.validRows, 1)) * 100)
      );
      await batch.save();
    }

    batch.progressPct = 100;
    if (batch.successCount === 0 && batch.failedCount > 0) {
      batch.status = 'failed';
      batch.errorMessage = 'All records failed during ML analysis.';
    } else if (batch.failedCount > 0) {
      batch.status = 'partial';
    } else {
      batch.status = 'completed';
    }
    await batch.save();
  } catch (fatalErr) {
    console.error(`[BulkJob] Fatal error for batch ${batchId}:`, fatalErr);
    await BulkBatch.findByIdAndUpdate(batchId, {
      status: 'failed',
      errorMessage: fatalErr.message || 'Unexpected batch job failure',
    });
  }
}

export function enqueueBulkJob({ batchId, validRecords, fileType, model }) {
  setImmediate(() => {
    processChunksForBatch(batchId, validRecords, fileType, model);
  });
}

export async function retryFailedBatchRecords(batchId) {
  const batch = await BulkBatch.findById(batchId);
  if (!batch) {
    throw new Error('Batch not found.');
  }
  if (!batch.failedRecords || batch.failedRecords.length === 0) {
    throw new Error('There are no failed records to retry.');
  }

  const recordsToRetry = batch.failedRecords.map((r) => ({
    rowIndex: r.rowIndex,
    text: r.text,
    productName: r.productName,
  }));

  batch.failedRecords = [];
  batch.failedCount = 0;
  batch.processedRows = Math.max(0, batch.validRows - recordsToRetry.length);
  batch.progressPct = Math.round((batch.processedRows / Math.max(batch.validRows, 1)) * 100);
  batch.status = 'queued';
  batch.errorMessage = null;
  await batch.save();

  enqueueBulkJob({
    batchId: batch._id,
    validRecords: recordsToRetry,
    fileType: batch.fileType,
    model: batch.modelUsed,
  });

  return batch;
}
