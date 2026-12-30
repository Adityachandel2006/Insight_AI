import { Analysis } from '../models/Analysis.js';
import { analyzeAspectsText } from '../services/mlClient.js';

const SUGGESTION_TEMPLATES = {
  Battery:
    'Audit standby power draw and charging efficiency; prioritize battery-optimization firmware updates.',
  Camera:
    'Improve low-light image processing, autofocus stability, and shutter responsiveness.',
  Price:
    'Increase pricing transparency, remove surprise billing friction, and strengthen tier value messaging.',
  'Pricing & Billing':
    'Fix invoice export/billing edge cases and clarify recurring pricing details.',
  Performance:
    'Profile slow endpoints/screens, fix reported crashes, and optimize heavy payload handling.',
  'Customer Support':
    'Lower ticket first-response time and escalate recurring technical/billing complaints quickly.',
  'Delivery & Shipping':
    'Address courier delays, strengthen protective packaging, and improve live delivery tracking.',
  'UI & Usability':
    'Simplify multi-step checkout/onboarding flows and fix form state-reset defects.',
  'Audio & Display':
    'Improve microphone noise filtering, Bluetooth stability, and display calibration.',
  'Build Quality':
    'Reinforce scratch-resistant materials and tighten hardware quality inspection.',
};

export async function analyzeAspects(req, res, next) {
  try {
    const { text, mode = 'baseline', includeAbsent = true } = req.body || {};
    if (typeof text !== 'string' || text.trim().length < 3) {
      return res.status(400).json({ error: 'Review text must be at least 3 characters long.' });
    }
    if (text.length > 5000) {
      return res.status(400).json({ error: 'Review text cannot exceed 5,000 characters.' });
    }

    const result = await analyzeAspectsText({
      text: text.trim(),
      mode,
      includeAbsent: Boolean(includeAbsent),
    });

    return res.json(result);
  } catch (err) {
    if (err.response?.status === 400) {
      return res.status(400).json(err.response.data);
    }
    if (err.code === 'ECONNREFUSED' || err.response?.status >= 500) {
      return res.status(503).json({
        error: 'ML aspect service is unavailable. Ensure Flask ML service is running.',
      });
    }
    return next(err);
  }
}

export async function getAspectAnalytics(req, res, next) {
  try {
    const selectedProduct = String(req.query.product || 'all').trim();
    const matchFilter = { 'aspects.0': { $exists: true } };
    if (selectedProduct !== 'all') {
      matchFilter.productName = selectedProduct;
    }

    const [docs, distinctProducts] = await Promise.all([
      Analysis.find(matchFilter)
        .sort({ createdAt: -1 })
        .select('productName originalText aspects createdAt')
        .lean(),
      Analysis.distinct('productName', { productName: { $nin: [null, ''] } }),
    ]);

    const aspectMap = new Map();
    const productAspectMap = new Map();
    let totalMentions = 0;

    for (const doc of docs) {
      const prod = doc.productName || 'Unspecified';
      for (const asp of doc.aspects || []) {
        totalMentions += 1;
        if (!aspectMap.has(asp.aspect)) {
          aspectMap.set(asp.aspect, {
            aspect: asp.aspect,
            totalMentions: 0,
            positive: 0,
            neutral: 0,
            negative: 0,
            confSum: 0,
            positiveExamples: [],
            negativeExamples: [],
          });
        }

        const entry = aspectMap.get(asp.aspect);
        entry.totalMentions += 1;
        entry.confSum += asp.confidence || 0;

        if (asp.sentiment === 'Positive') {
          entry.positive += 1;
          if (entry.positiveExamples.length < 3) {
            entry.positiveExamples.push({
              productName: prod,
              mention: asp.mention || doc.originalText,
              originalText: doc.originalText,
            });
          }
        } else if (asp.sentiment === 'Negative') {
          entry.negative += 1;
          if (entry.negativeExamples.length < 3) {
            entry.negativeExamples.push({
              productName: prod,
              mention: asp.mention || doc.originalText,
              originalText: doc.originalText,
            });
          }
        } else {
          entry.neutral += 1;
        }

        // Cross-product matrix accumulation (always across all products when comparing)
        if (!productAspectMap.has(prod)) {
          productAspectMap.set(prod, new Map());
        }
        const prodMap = productAspectMap.get(prod);
        if (!prodMap.has(asp.aspect)) {
          prodMap.set(asp.aspect, { positive: 0, neutral: 0, negative: 0, total: 0 });
        }
        const pEntry = prodMap.get(asp.aspect);
        pEntry.total += 1;
        if (asp.sentiment === 'Positive') pEntry.positive += 1;
        else if (asp.sentiment === 'Negative') pEntry.negative += 1;
        else pEntry.neutral += 1;
      }
    }

    const aspectStats = Array.from(aspectMap.values())
      .map((a) => ({
        aspect: a.aspect,
        totalMentions: a.totalMentions,
        mentionSharePct: totalMentions
          ? Math.round((a.totalMentions / totalMentions) * 100)
          : 0,
        positive: a.positive,
        neutral: a.neutral,
        negative: a.negative,
        positivePct: Math.round((a.positive / Math.max(a.totalMentions, 1)) * 100),
        negativePct: Math.round((a.negative / Math.max(a.totalMentions, 1)) * 100),
        avgConfidence: Number((a.confSum / Math.max(a.totalMentions, 1)).toFixed(2)),
        positiveExamples: a.positiveExamples,
        negativeExamples: a.negativeExamples,
      }))
      .sort((a, b) => b.totalMentions - a.totalMentions);

    const mostComplained = [...aspectStats]
      .filter((a) => a.negative > 0)
      .sort((a, b) => b.negative - a.negative || b.negativePct - a.negativePct);

    const improvementSuggestions = mostComplained.slice(0, 5).map((item) => ({
      aspect: item.aspect,
      complaintCount: item.negative,
      negativePct: item.negativePct,
      sampleComplaint: item.negativeExamples[0]?.mention || '',
      suggestion:
        SUGGESTION_TEMPLATES[item.aspect] ||
        `Investigate recurring negative reviews mentioning ${item.aspect} and address top friction points.`,
    }));

    // Build cross-product comparison rows (one row per aspect, columns per product satisfaction %)
    const allDocsForMatrix =
      selectedProduct === 'all'
        ? docs
        : await Analysis.find({ 'aspects.0': { $exists: true } })
            .select('productName aspects')
            .lean();

    const matrixProdMap = new Map();
    const matrixProductNames = new Set();
    for (const d of allDocsForMatrix) {
      const pName = d.productName || 'Unspecified';
      matrixProductNames.add(pName);
      for (const asp of d.aspects || []) {
        if (!matrixProdMap.has(asp.aspect)) matrixProdMap.set(asp.aspect, new Map());
        const byProd = matrixProdMap.get(asp.aspect);
        if (!byProd.has(pName)) byProd.set(pName, { pos: 0, neu: 0, total: 0 });
        const cell = byProd.get(pName);
        cell.total += 1;
        if (asp.sentiment === 'Positive') cell.pos += 1;
        else if (asp.sentiment === 'Neutral') cell.neu += 1;
      }
    }

    const comparisonProducts = Array.from(matrixProductNames).slice(0, 5);
    const productComparison = Array.from(matrixProdMap.entries()).map(([aspectName, byProd]) => {
      const row = { aspect: aspectName };
      for (const pName of comparisonProducts) {
        const stats = byProd.get(pName);
        row[pName] = stats
          ? Math.round(((stats.pos + stats.neu * 0.5) / stats.total) * 100)
          : null;
      }
      return row;
    });

    return res.json({
      totalReviewsWithAspects: docs.length,
      totalAspectMentions: totalMentions,
      availableProducts: distinctProducts.sort(),
      aspectStats,
      mostComplained,
      improvementSuggestions,
      comparisonProducts,
      productComparison,
    });
  } catch (err) {
    return next(err);
  }
}
