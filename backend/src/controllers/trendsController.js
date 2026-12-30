import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { Analysis } from '../models/Analysis.js';
import { escapeCsvCell } from '../services/fileParserService.js';

const RANGE_DAYS = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '180d': 180,
};

function resolveDateWindows({ range = '30d', startDate, endDate }) {
  const now = new Date();
  let currentEnd = endDate ? new Date(endDate) : new Date(now);
  if (Number.isNaN(currentEnd.getTime())) currentEnd = new Date(now);
  currentEnd.setHours(23, 59, 59, 999);

  let currentStart;
  if (range === 'custom' && startDate) {
    currentStart = new Date(startDate);
    if (Number.isNaN(currentStart.getTime())) {
      currentStart = new Date(currentEnd.getTime() - 29 * 24 * 60 * 60 * 1000);
    }
  } else {
    const days = RANGE_DAYS[range] || 30;
    currentStart = new Date(currentEnd.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  }
  currentStart.setHours(0, 0, 0, 0);

  if (currentStart > currentEnd) {
    const tmp = new Date(currentStart);
    currentStart = new Date(currentEnd);
    currentStart.setHours(0, 0, 0, 0);
    currentEnd = tmp;
    currentEnd.setHours(23, 59, 59, 999);
  }

  const spanMs = Math.max(24 * 60 * 60 * 1000, currentEnd.getTime() - currentStart.getTime() + 1);
  const prevEnd = new Date(currentStart.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - spanMs + 1);

  return { currentStart, currentEnd, prevStart, prevEnd };
}

function getIsoWeekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function buildContinuousBuckets(start, end, granularity) {
  const keys = [];
  const seen = new Set();
  const cursor = new Date(start);
  const maxBuckets = 120;

  while (cursor <= end && keys.length < maxBuckets) {
    let key;
    if (granularity === 'month') {
      key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
      cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
    } else if (granularity === 'week') {
      key = getIsoWeekKey(cursor);
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    } else {
      key = cursor.toISOString().slice(0, 10);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }

  // Ensure end date bucket is included
  let endKey;
  if (granularity === 'month') {
    endKey = `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}`;
  } else if (granularity === 'week') {
    endKey = getIsoWeekKey(end);
  } else {
    endKey = end.toISOString().slice(0, 10);
  }
  if (!seen.has(endKey) && keys.length < maxBuckets) {
    keys.push(endKey);
  }

  return keys;
}

function summarizePeriodTotals(doc = {}) {
  const total = doc.total || 0;
  const positive = doc.positive || 0;
  const neutral = doc.neutral || 0;
  const negative = doc.negative || 0;
  const mixed = doc.mixed || 0;
  const positivePct = total ? Number(((positive / total) * 100).toFixed(1)) : null;
  const negativePct = total ? Number(((negative / total) * 100).toFixed(1)) : null;
  const neutralPct = total ? Number(((neutral / total) * 100).toFixed(1)) : null;
  const satisfactionPct = total
    ? Number((((positive + (neutral + mixed) * 0.5) / total) * 100).toFixed(1))
    : null;

  return { total, positive, neutral, negative, mixed, positivePct, negativePct, neutralPct, satisfactionPct };
}

async function computeTrendsAnalytics(query = {}, userId = null) {
  const granularity = ['day', 'week', 'month'].includes(query.granularity)
    ? query.granularity
    : 'day';
  const product = String(query.product || 'all').trim();
  const { currentStart, currentEnd, prevStart, prevEnd } = resolveDateWindows(query);

  const dateFormat =
    granularity === 'month' ? '%Y-%m' : granularity === 'week' ? '%G-W%V' : '%Y-%m-%d';

  const baseProductMatch = {
    ...(userId ? { userId: new mongoose.Types.ObjectId(userId) } : {}),
    ...(product !== 'all' ? { productName: product } : {}),
  };

  // Single MongoDB aggregation pipeline with effectiveDate = reviewDate || createdAt
  const [mainAgg, aspectAgg, availableProducts] = await Promise.all([
    Analysis.aggregate([
      {
        $addFields: {
          effectiveDate: { $ifNull: ['$reviewDate', '$createdAt'] },
        },
      },
      {
        $match: {
          ...baseProductMatch,
          effectiveDate: { $gte: prevStart, $lte: currentEnd },
        },
      },
      {
        $facet: {
          currentTotals: [
            { $match: { effectiveDate: { $gte: currentStart, $lte: currentEnd } } },
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                positive: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Positive'] }, 1, 0] } },
                neutral: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Neutral'] }, 1, 0] } },
                negative: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Negative'] }, 1, 0] } },
                mixed: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Mixed'] }, 1, 0] } },
              },
            },
          ],
          previousTotals: [
            { $match: { effectiveDate: { $gte: prevStart, $lte: prevEnd } } },
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                positive: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Positive'] }, 1, 0] } },
                neutral: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Neutral'] }, 1, 0] } },
                negative: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Negative'] }, 1, 0] } },
                mixed: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Mixed'] }, 1, 0] } },
              },
            },
          ],
          timelineBuckets: [
            { $match: { effectiveDate: { $gte: currentStart, $lte: currentEnd } } },
            {
              $group: {
                _id: { $dateToString: { format: dateFormat, date: '$effectiveDate' } },
                total: { $sum: 1 },
                positive: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Positive'] }, 1, 0] } },
                neutral: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Neutral'] }, 1, 0] } },
                negative: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Negative'] }, 1, 0] } },
                mixed: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Mixed'] }, 1, 0] } },
              },
            },
            { $sort: { _id: 1 } },
          ],
          productBuckets: [
            {
              $match: {
                effectiveDate: { $gte: currentStart, $lte: currentEnd },
                productName: { $nin: [null, ''] },
              },
            },
            {
              $group: {
                _id: {
                  bucket: { $dateToString: { format: dateFormat, date: '$effectiveDate' } },
                  product: '$productName',
                },
                total: { $sum: 1 },
                positive: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Positive'] }, 1, 0] } },
                neutral: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Neutral'] }, 1, 0] } },
                mixed: { $sum: { $cond: [{ $eq: ['$overallSentiment', 'Mixed'] }, 1, 0] } },
              },
            },
            { $sort: { '_id.bucket': 1 } },
          ],
        },
      },
    ]),
    Analysis.aggregate([
      {
        $addFields: {
          effectiveDate: { $ifNull: ['$reviewDate', '$createdAt'] },
        },
      },
      {
        $match: {
          ...baseProductMatch,
          effectiveDate: { $gte: currentStart, $lte: currentEnd },
          'aspects.0': { $exists: true },
        },
      },
      { $unwind: '$aspects' },
      {
        $facet: {
          aspectTimeline: [
            {
              $group: {
                _id: {
                  bucket: { $dateToString: { format: dateFormat, date: '$effectiveDate' } },
                  aspect: '$aspects.aspect',
                },
                total: { $sum: 1 },
                positive: { $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Positive'] }, 1, 0] } },
                negative: { $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Negative'] }, 1, 0] } },
              },
            },
            { $sort: { '_id.bucket': 1 } },
          ],
          topComplaints: [
            { $match: { 'aspects.sentiment': 'Negative' } },
            {
              $group: {
                _id: '$aspects.aspect',
                count: { $sum: 1 },
                examples: { $push: { $ifNull: ['$aspects.mention', '$originalText'] } },
              },
            },
            { $sort: { count: -1 } },
            { $limit: 6 },
          ],
        },
      },
    ]),
    Analysis.distinct('productName', { productName: { $nin: [null, ''] } }),
  ]);

  const mainFacet = mainAgg[0] || {};
  const aspectFacet = aspectAgg[0] || {};

  const currentPeriod = summarizePeriodTotals(mainFacet.currentTotals?.[0]);
  const previousPeriod = summarizePeriodTotals(mainFacet.previousTotals?.[0]);

  const positivePctDelta =
    currentPeriod.positivePct !== null && previousPeriod.positivePct !== null
      ? Number((currentPeriod.positivePct - previousPeriod.positivePct).toFixed(1))
      : null;
  const negativePctDelta =
    currentPeriod.negativePct !== null && previousPeriod.negativePct !== null
      ? Number((currentPeriod.negativePct - previousPeriod.negativePct).toFixed(1))
      : null;
  const satisfactionDelta =
    currentPeriod.satisfactionPct !== null && previousPeriod.satisfactionPct !== null
      ? Number((currentPeriod.satisfactionPct - previousPeriod.satisfactionPct).toFixed(1))
      : null;

  // Build continuous timeline with explicit missing-date & low-volume metadata
  const bucketLookup = new Map(
    (mainFacet.timelineBuckets || []).map((b) => [b._id, b])
  );
  const continuousKeys = buildContinuousBuckets(currentStart, currentEnd, granularity);
  const timeline = continuousKeys.map((key) => {
    const raw = bucketLookup.get(key);
    if (!raw || raw.total === 0) {
      return {
        bucket: key,
        total: 0,
        positive: 0,
        neutral: 0,
        negative: 0,
        mixed: 0,
        positivePct: null,
        negativePct: null,
        satisfactionPct: null,
        missingData: true,
        lowVolume: true,
      };
    }

    const posPct = Number(((raw.positive / raw.total) * 100).toFixed(1));
    const negPct = Number(((raw.negative / raw.total) * 100).toFixed(1));
    const satPct = Number(
      (((raw.positive + (raw.neutral + raw.mixed) * 0.5) / raw.total) * 100).toFixed(1)
    );

    return {
      bucket: key,
      total: raw.total,
      positive: raw.positive,
      neutral: raw.neutral,
      negative: raw.negative,
      mixed: raw.mixed,
      positivePct: posPct,
      negativePct: negPct,
      satisfactionPct: satPct,
      missingData: false,
      lowVolume: raw.total < 3,
    };
  });

  // Sudden negative spike detection (requires >= 2 negative reviews in bucket to prevent false single-review alarms)
  const activeBuckets = timeline.filter((b) => !b.missingData);
  const totalNegActive = activeBuckets.reduce((acc, b) => acc + b.negative, 0);
  const totalVolActive = activeBuckets.reduce((acc, b) => acc + b.total, 0);
  const baselineNegPct = totalVolActive
    ? Number(((totalNegActive / totalVolActive) * 100).toFixed(1))
    : 0;

  const negativeSpikes = [];
  for (let i = 0; i < activeBuckets.length; i++) {
    const cur = activeBuckets[i];
    const prev = i > 0 ? activeBuckets[i - 1] : null;
    if (cur.negative < 2) continue;

    const jumpedOverBaseline = cur.negativePct >= baselineNegPct + 18;
    const jumpedOverPrev = prev && cur.negative >= Math.max(2, Math.ceil(prev.negative * 1.75));
    if (jumpedOverBaseline || jumpedOverPrev) {
      negativeSpikes.push({
        bucket: cur.bucket,
        negativeCount: cur.negative,
        totalCount: cur.total,
        negativePct: cur.negativePct,
        baselineNegPct,
        severity: cur.negative >= 4 || cur.negativePct >= 65 ? 'high' : 'elevated',
        reason: jumpedOverBaseline
          ? `Negative share (${cur.negativePct}%) exceeded baseline (${baselineNegPct}%) across n=${cur.total} reviews.`
          : `Negative count rose to ${cur.negative} from ${prev.negative} in the prior active period.`,
      });
    }
  }

  // Product-wise trend series over the continuous buckets
  const trackedProducts = Array.from(
    new Set((mainFacet.productBuckets || []).map((p) => p._id.product))
  ).slice(0, 5);
  const prodLookup = new Map();
  for (const row of mainFacet.productBuckets || []) {
    prodLookup.set(`${row._id.bucket}::${row._id.product}`, row);
  }
  const productTrends = continuousKeys.map((bucket) => {
    const point = { bucket };
    for (const pName of trackedProducts) {
      const cell = prodLookup.get(`${bucket}::${pName}`);
      point[pName] =
        cell && cell.total > 0
          ? Math.round(((cell.positive + (cell.neutral + cell.mixed) * 0.5) / cell.total) * 100)
          : null;
    }
    return point;
  });

  // Aspect-wise trend series (top 5 most active aspects)
  const aspectTotals = new Map();
  const aspectLookup = new Map();
  for (const row of aspectFacet.aspectTimeline || []) {
    const aName = row._id.aspect;
    aspectTotals.set(aName, (aspectTotals.get(aName) || 0) + row.total);
    aspectLookup.set(`${row._id.bucket}::${aName}`, row);
  }
  const trackedAspects = Array.from(aspectTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name]) => name);

  const aspectTrends = continuousKeys.map((bucket) => {
    const point = { bucket };
    for (const aName of trackedAspects) {
      const cell = aspectLookup.get(`${bucket}::${aName}`);
      point[aName] = cell ? cell.negative : 0;
    }
    return point;
  });

  const topComplaints = (aspectFacet.topComplaints || []).map((c) => ({
    aspect: c._id,
    count: c.count,
    sampleMention: c.examples?.[0] || '',
  }));

  const missingBucketsCount = timeline.filter((b) => b.missingData).length;
  const lowVolumeBucketsCount = timeline.filter((b) => !b.missingData && b.lowVolume).length;

  return {
    filters: {
      granularity,
      product,
      currentStart: currentStart.toISOString(),
      currentEnd: currentEnd.toISOString(),
      prevStart: prevStart.toISOString(),
      prevEnd: prevEnd.toISOString(),
    },
    availableProducts: availableProducts.sort(),
    periodComparison: {
      current: currentPeriod,
      previous: previousPeriod,
      deltas: {
        totalReviews: currentPeriod.total - previousPeriod.total,
        positivePctDelta,
        negativePctDelta,
        satisfactionDelta,
      },
    },
    dataQuality: {
      totalBuckets: timeline.length,
      activeBuckets: activeBuckets.length,
      missingBucketsCount,
      lowVolumeBucketsCount,
      note:
        missingBucketsCount > 0 || lowVolumeBucketsCount > 0
          ? `${missingBucketsCount} empty period(s) left uninterpolated (gaps shown) and ${lowVolumeBucketsCount} low-volume period(s) (n < 3) flagged to avoid misleading trend spikes.`
          : 'All periods contain sufficient review volume.',
    },
    timeline,
    trackedProducts,
    productTrends,
    trackedAspects,
    aspectTrends,
    topComplaints,
    negativeSpikes,
  };
}

export async function getTrendsAnalytics(req, res, next) {
  try {
    const data = await computeTrendsAnalytics(req.query, req.user?.id || null);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

export async function exportTrendsCsv(req, res, next) {
  try {
    const data = await computeTrendsAnalytics(req.query, req.user?.id || null);
    const rows = [
      ['Bucket', 'Total Reviews', 'Positive', 'Neutral', 'Negative', 'Mixed', 'Positive (%)', 'Negative (%)', 'Satisfaction (%)', 'Low Volume Flag', 'Missing Data'],
    ];

    for (const b of data.timeline) {
      rows.push([
        b.bucket,
        b.total,
        b.positive,
        b.neutral,
        b.negative,
        b.mixed,
        b.positivePct ?? 'N/A',
        b.negativePct ?? 'N/A',
        b.satisfactionPct ?? 'N/A',
        b.lowVolume ? 'YES' : 'NO',
        b.missingData ? 'YES' : 'NO',
      ]);
    }

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="insightai-sentiment-trends.csv"');
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}

export async function exportTrendsPdf(req, res, next) {
  try {
    const data = await computeTrendsAnalytics(req.query, req.user?.id || null);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="insightai-trends-report.pdf"');

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(20).fillColor('#1e1b4b').text('InsightAI — Sentiment Trends & Analytics Report');
    doc
      .moveDown(0.3)
      .fontSize(10)
      .fillColor('#475569')
      .text(
        `Granularity: ${data.filters.granularity.toUpperCase()}  |  Product: ${data.filters.product}  |  Range: ${data.filters.currentStart.slice(0, 10)} to ${data.filters.currentEnd.slice(0, 10)}`
      );
    doc.moveDown(0.5).fontSize(9.5).fillColor('#64748b').text(data.dataQuality.note);
    doc.moveDown(1);

    const cur = data.periodComparison.current;
    const prev = data.periodComparison.previous;
    const d = data.periodComparison.deltas;

    doc.fontSize(13).fillColor('#0f172a').text('1. Current vs. Previous Period');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    doc.text(`• Current Period Reviews: ${cur.total} (Previous: ${prev.total})`);
    doc.text(
      `• Positive Share: ${cur.positivePct ?? 'N/A'}% (Change: ${d.positivePctDelta !== null ? `${d.positivePctDelta >= 0 ? '+' : ''}${d.positivePctDelta} pts` : 'N/A'})`
    );
    doc.text(
      `• Negative Share: ${cur.negativePct ?? 'N/A'}% (Change: ${d.negativePctDelta !== null ? `${d.negativePctDelta >= 0 ? '+' : ''}${d.negativePctDelta} pts` : 'N/A'})`
    );
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#0f172a').text('2. Negative Feedback Spikes & Top Complaints');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    if (data.negativeSpikes.length === 0) {
      doc.text('• No sudden negative feedback spikes detected (requires >= 2 negative reviews in a bucket).');
    } else {
      data.negativeSpikes.forEach((s) => {
        doc.text(`• [SPIKE ${s.bucket}] ${s.reason}`);
      });
    }
    doc.moveDown(0.4);
    data.topComplaints.forEach((c) => {
      doc.text(`• Complaint — ${c.aspect}: ${c.count} negative mention(s)`);
    });

    doc.end();
  } catch (err) {
    return next(err);
  }
}
