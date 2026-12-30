import fs from 'fs/promises';
import { Analysis } from '../models/Analysis.js';
import { CompetitorComparison } from '../models/CompetitorComparison.js';
import {
  parseUploadedFile,
  validateAndPartitionRows,
  validateFileType,
} from '../services/fileParserService.js';
import { analyzeBatchChunk, compareProductsPayload } from '../services/mlClient.js';

const DEFAULT_CATEGORIES = [
  'Camera',
  'Battery',
  'Performance',
  'Display',
  'Price',
  'Customer Support',
];

function detectReviewColumn(columns) {
  const candidates = ['review', 'feedback', 'comment', 'text', 'body', 'message'];
  const lowered = columns.map((c) => ({ raw: c, norm: c.toLowerCase() }));
  for (const cand of candidates) {
    const match = lowered.find((c) => c.norm === cand || c.norm.includes(cand));
    if (match) return match.raw;
  }
  return columns[0];
}

export async function listComparableProducts(_req, res, next) {
  try {
    const aggregated = await Analysis.aggregate([
      { $match: { productName: { $nin: [null, ''] } } },
      {
        $group: {
          _id: '$productName',
          reviewCount: { $sum: 1 },
          lastAnalyzedAt: { $max: '$createdAt' },
        },
      },
      { $sort: { reviewCount: -1, _id: 1 } },
    ]);

    const products = aggregated.map((item) => ({
      productName: item._id,
      reviewCount: item.reviewCount,
      lastAnalyzedAt: item.lastAnalyzedAt,
    }));

    return res.json({ products, defaultCategories: DEFAULT_CATEGORIES });
  } catch (err) {
    return next(err);
  }
}

export async function uploadProductDataset(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please attach a .csv or .xlsx review file.' });
    }

    const fileType = validateFileType(req.file.originalname, req.file.mimetype);
    if (!fileType) {
      return res.status(400).json({ error: 'Only .csv and .xlsx files are permitted.' });
    }

    const productName = String(req.body?.productName || '').trim().slice(0, 80);
    const model = String(req.body?.model || 'ensemble').trim();

    if (!productName) {
      return res.status(400).json({ error: 'Please specify a Product / Brand name for this dataset.' });
    }

    const { columns, rows } = await parseUploadedFile(req.file.path, fileType);
    if (!columns.length || !rows.length) {
      return res.status(400).json({ error: 'Uploaded file contains no data rows.' });
    }

    const requestedCol = String(req.body?.reviewColumn || '').trim();
    const reviewColumn =
      requestedCol && columns.includes(requestedCol) ? requestedCol : detectReviewColumn(columns);

    const { validRecords, invalidRecords } = validateAndPartitionRows(
      rows,
      reviewColumn,
      '',
      productName
    );

    if (validRecords.length === 0) {
      return res.status(400).json({
        error: `No valid reviews found in column "${reviewColumn}".`,
        invalidRows: invalidRecords.length,
      });
    }

    const docsToInsert = [];
    for (let offset = 0; offset < validRecords.length; offset += 25) {
      const chunk = validRecords.slice(offset, offset + 25);
      const mlRes = await analyzeBatchChunk({ items: chunk, model });

      for (const itemRes of mlRes.results || []) {
        if (itemRes.status === 'success' && itemRes.analysis) {
          const a = itemRes.analysis;
          docsToInsert.push({
            rowIndex: itemRes.rowIndex,
            productName,
            source: fileType,
            originalText: a.originalText,
            modelUsed: model,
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
        }
      }
    }

    if (docsToInsert.length > 0) {
      await Analysis.insertMany(docsToInsert, { ordered: false });
    }

    return res.status(201).json({
      productName,
      reviewColumn,
      modelUsed: model,
      totalRows: rows.length,
      validRows: validRecords.length,
      invalidRows: invalidRecords.length,
      analyzedCount: docsToInsert.length,
    });
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.response?.status >= 500) {
      return res.status(503).json({
        error: 'ML service is unavailable. Ensure Flask ML service is running.',
      });
    }
    return next(err);
  } finally {
    if (req.file?.path) {
      await fs.unlink(req.file.path).catch(() => {});
    }
  }
}

export async function compareProducts(req, res, next) {
  try {
    const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
    const uniqueProducts = Array.from(
      new Set(rawProducts.map((p) => String(p || '').trim()).filter(Boolean))
    );

    if (uniqueProducts.length < 2 || uniqueProducts.length > 4) {
      return res.status(400).json({
        error: 'Please select between 2 and 4 distinct products to compare.',
      });
    }

    const rawCategories = Array.isArray(req.body?.categories)
      ? req.body.categories.map((c) => String(c || '').trim()).filter(Boolean)
      : [];
    const categories = rawCategories.length > 0 ? rawCategories : DEFAULT_CATEGORIES;

    const productPayloads = [];
    const modelsObserved = new Set();

    for (const productName of uniqueProducts) {
      const docs = await Analysis.find({ productName })
        .sort({ createdAt: -1 })
        .select('originalText overallSentiment aspects modelUsed')
        .lean();

      const sentimentCounts = { Positive: 0, Neutral: 0, Negative: 0, Mixed: 0 };
      const aspectsMap = {};
      const complaintMap = new Map();

      for (const doc of docs) {
        if (doc.modelUsed) modelsObserved.add(doc.modelUsed);
        if (sentimentCounts[doc.overallSentiment] !== undefined) {
          sentimentCounts[doc.overallSentiment] += 1;
        }

        for (const asp of doc.aspects || []) {
          // Normalize legacy combined category when comparing Display
          const key = asp.aspect === 'Audio & Display' ? 'Display' : asp.aspect;
          if (!aspectsMap[key]) {
            aspectsMap[key] = { positive: 0, neutral: 0, negative: 0, total: 0 };
          }
          aspectsMap[key].total += 1;
          if (asp.sentiment === 'Positive') aspectsMap[key].positive += 1;
          else if (asp.sentiment === 'Negative') {
            aspectsMap[key].negative += 1;
            const prev = complaintMap.get(key) || {
              aspect: key,
              count: 0,
              example: asp.mention || doc.originalText,
            };
            prev.count += 1;
            complaintMap.set(key, prev);
          } else {
            aspectsMap[key].neutral += 1;
          }
        }
      }

      const topComplaints = Array.from(complaintMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 4);

      productPayloads.push({
        productName,
        sampleSize: docs.length,
        sentimentCounts,
        aspects: aspectsMap,
        topComplaints,
      });
    }

    const methodLabel =
      modelsObserved.size <= 1
        ? `Unified ${Array.from(modelsObserved)[0] || 'ensemble'} pipeline + Clause ABSA`
        : `InsightAI Clause ABSA (${Array.from(modelsObserved).join(', ')})`;

    const comparison = await compareProductsPayload({
      products: productPayloads,
      categories,
      analysisMethod: methodLabel,
    });

    const saved = await CompetitorComparison.create({
      title: uniqueProducts.join(' vs '),
      products: uniqueProducts,
      categories,
      analysisMethod: comparison.analysisMethod,
      volumeBalanced: comparison.volumeBalanced,
      comparisonSummary: comparison.comparisonSummary,
      snapshot: comparison,
    });

    return res.json({
      comparisonId: saved._id,
      ...comparison,
    });
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.response?.status >= 500) {
      return res.status(503).json({
        error: 'ML comparison service is unavailable. Ensure Flask ML service is running.',
      });
    }
    return next(err);
  }
}

export async function getComparisonHistory(_req, res, next) {
  try {
    const history = await CompetitorComparison.find()
      .sort({ createdAt: -1 })
      .limit(10)
      .select('title products categories analysisMethod volumeBalanced createdAt')
      .lean();
    return res.json({ history });
  } catch (err) {
    return next(err);
  }
}
