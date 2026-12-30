import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { Analysis } from '../models/Analysis.js';
import { Report } from '../models/Report.js';
import { escapeCsvCell } from '../services/fileParserService.js';
import { summarizeReviewsPayload } from '../services/mlClient.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

const RANGE_DAYS = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

function resolvePeriod(query = {}) {
  const range = String(query.range || '30d').trim();
  if (range === 'all') {
    return {
      range: 'all',
      startDate: null,
      endDate: null,
      periodLabel: 'All Time',
    };
  }

  const now = new Date();
  let end = query.endDate ? new Date(query.endDate) : new Date(now);
  if (Number.isNaN(end.getTime())) end = new Date(now);
  end.setHours(23, 59, 59, 999);

  let start;
  if (range === 'custom' && query.startDate) {
    start = new Date(query.startDate);
    if (Number.isNaN(start.getTime())) {
      start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    }
  } else {
    const days = RANGE_DAYS[range] || 30;
    start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  }
  start.setHours(0, 0, 0, 0);

  if (start > end) {
    const tmp = new Date(start);
    start = new Date(end);
    start.setHours(0, 0, 0, 0);
    end = tmp;
    end.setHours(23, 59, 59, 999);
  }

  return {
    range,
    startDate: start,
    endDate: end,
    periodLabel: `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`,
  };
}

async function buildUserReportData(req) {
  const userObjectId = new mongoose.Types.ObjectId(req.user.id);
  const product = String(req.query.product || 'all').trim();
  const title = String(req.query.title || 'Customer Feedback Intelligence Report')
    .trim()
    .slice(0, 100);
  const period = resolvePeriod(req.query);

  const filter = { userId: userObjectId };
  if (product !== 'all') {
    filter.productName = product;
  }
  if (period.startDate && period.endDate) {
    filter.createdAt = { $gte: period.startDate, $lte: period.endDate };
  }

  const sentimentCounts = { Positive: 0, Neutral: 0, Negative: 0, Mixed: 0 };
  const aspectMap = new Map();
  const positiveSamples = [];
  const negativeSamples = [];
  const sampleRows = [];
  let totalReviews = 0;

  const cursor = Analysis.find(filter)
    .sort({ createdAt: -1 })
    .select('productName originalText overallSentiment confidenceScore aspects emotions urgency explanation createdAt')
    .cursor({ batchSize: 200 });

  for await (const doc of cursor) {
    totalReviews += 1;
    if (sentimentCounts[doc.overallSentiment] !== undefined) {
      sentimentCounts[doc.overallSentiment] += 1;
    }

    const prod = doc.productName || 'Unspecified';
    if (sampleRows.length < 200) {
      sampleRows.push(doc);
    }
    if ((doc.overallSentiment === 'Positive' || doc.overallSentiment === 'Mixed') && positiveSamples.length < 100) {
      positiveSamples.push({ text: doc.originalText, productName: prod });
    }
    if ((doc.overallSentiment === 'Negative' || doc.overallSentiment === 'Mixed') && negativeSamples.length < 100) {
      negativeSamples.push({ text: doc.originalText, productName: prod });
    }

    for (const asp of doc.aspects || []) {
      if (!aspectMap.has(asp.aspect)) {
        aspectMap.set(asp.aspect, {
          aspect: asp.aspect,
          positive: 0,
          neutral: 0,
          negative: 0,
          total: 0,
          posExamples: [],
          negExamples: [],
        });
      }
      const entry = aspectMap.get(asp.aspect);
      entry.total += 1;
      if (asp.sentiment === 'Positive') {
        entry.positive += 1;
        if (entry.posExamples.length < 3) {
          entry.posExamples.push({ productName: prod, mention: asp.mention || doc.originalText });
        }
      } else if (asp.sentiment === 'Negative') {
        entry.negative += 1;
        if (entry.negExamples.length < 3) {
          entry.negExamples.push({ productName: prod, mention: asp.mention || doc.originalText });
        }
      } else {
        entry.neutral += 1;
      }
    }
  }

  const aspectAnalysis = Array.from(aspectMap.values())
    .map((a) => ({
      aspect: a.aspect,
      positive: a.positive,
      neutral: a.neutral,
      negative: a.negative,
      total: a.total,
      satisfactionPct: Math.round(((a.positive + a.neutral * 0.5) / Math.max(a.total, 1)) * 100),
      negExamples: a.negExamples,
    }))
    .sort((a, b) => b.total - a.total);

  const keyComplaints = aspectAnalysis
    .filter((a) => a.negative > 0)
    .sort((a, b) => b.negative - a.negative)
    .slice(0, 6)
    .map((a) => ({
      aspect: a.aspect,
      complaintCount: a.negative,
      example: a.negExamples[0]?.mention || '',
      productName: a.negExamples[0]?.productName || '',
    }));

  const [availableProducts, aiSummary] = await Promise.all([
    Analysis.distinct('productName', {
      userId: userObjectId,
      productName: { $nin: [null, ''] },
    }),
    summarizeReviewsPayload({
      totalReviews,
      sentimentCounts,
      aspectAggregates: Array.from(aspectMap.values()),
      positiveSamples,
      negativeSamples,
    }),
  ]);

  const sentimentDistribution = ['Positive', 'Neutral', 'Negative', 'Mixed'].map((label) => ({
    label,
    count: sentimentCounts[label],
    percentage: totalReviews ? Number(((sentimentCounts[label] / totalReviews) * 100).toFixed(1)) : 0,
  }));

  return {
    reportMeta: {
      title,
      generatedAt: new Date().toISOString(),
      periodLabel: period.periodLabel,
      range: period.range,
      product,
      ownerName: req.user.name,
      ownerEmail: req.user.email,
    },
    totalReviews,
    availableProducts: availableProducts.sort(),
    sentimentDistribution,
    aspectAnalysis,
    keyComplaints,
    aiSummary,
    sampleRows,
  };
}

export async function getReportPreview(req, res, next) {
  try {
    const report = await buildUserReportData(req);
    const { sampleRows: _omit, ...previewPayload } = report;
    return res.json(previewPayload);
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.response?.status >= 500) {
      return res.status(503).json({
        error: 'ML summarization service is unavailable. Ensure Flask ML service is running.',
      });
    }
    return next(err);
  }
}

export async function exportReportCsv(req, res, next) {
  try {
    const report = await buildUserReportData(req);
    const rows = [
      ['Report Title', report.reportMeta.title],
      ['Generated At', report.reportMeta.generatedAt],
      ['Selected Time Period', report.reportMeta.periodLabel],
      ['Product Filter', report.reportMeta.product],
      ['Account Owner', report.reportMeta.ownerEmail],
      ['Total Reviews', report.totalReviews],
      [],
      ['Section', 'Category / Metric', 'Count', 'Share / Satisfaction (%)', 'Details'],
      ...report.sentimentDistribution.map((s) => [
        'Sentiment Distribution',
        s.label,
        s.count,
        s.percentage,
        '',
      ]),
      ...report.aspectAnalysis.map((a) => [
        'Aspect-Wise Analysis',
        a.aspect,
        a.total,
        a.satisfactionPct,
        `Pos: ${a.positive}, Neu: ${a.neutral}, Neg: ${a.negative}`,
      ]),
      ...report.keyComplaints.map((c) => [
        'Key Complaint',
        c.aspect,
        c.complaintCount,
        '-',
        c.example,
      ]),
      ['AI Executive Summary', 'Overall', report.totalReviews, '-', report.aiSummary.executiveSummary],
      [],
      ['Analysis Date', 'Product', 'Sentiment', 'Confidence (%)', 'Review Text', 'Aspects'],
      ...report.sampleRows.map((r) => [
        new Date(r.createdAt).toISOString(),
        r.productName || '',
        r.overallSentiment,
        Math.round((r.confidenceScore || 0) * 100),
        r.originalText,
        (r.aspects || []).map((a) => `${a.aspect}:${a.sentiment}`).join(' | '),
      ]),
    ];

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="insightai-intelligence-report.csv"');
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}

export async function exportReportPdf(req, res, next) {
  try {
    const report = await buildUserReportData(req);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="insightai-intelligence-report.pdf"');

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    doc.pipe(res);

    // Header
    doc.fontSize(20).fillColor('#1e1b4b').text(report.reportMeta.title);
    doc
      .moveDown(0.3)
      .fontSize(9.5)
      .fillColor('#475569')
      .text(
        `Generated: ${new Date(report.reportMeta.generatedAt).toLocaleString()}   |   Period: ${report.reportMeta.periodLabel}`
      );
    doc
      .fontSize(9.5)
      .fillColor('#475569')
      .text(
        `Account: ${report.reportMeta.ownerName} (${report.reportMeta.ownerEmail})   |   Product: ${report.reportMeta.product}   |   Reviews: ${report.totalReviews}`
      );
    doc.moveDown(1);

    // 1. Sentiment Distribution
    doc.fontSize(13).fillColor('#0f172a').text('1. Sentiment Distribution');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    for (const s of report.sentimentDistribution) {
      doc.text(`• ${s.label}: ${s.count} review(s) (${s.percentage}%)`);
    }
    doc.moveDown(1);

    // 2. AI Summaries
    doc.fontSize(13).fillColor('#0f172a').text('2. AI-Powered Executive Summary');
    doc.moveDown(0.3).fontSize(10).fillColor('#1e293b').text(report.aiSummary.executiveSummary);
    doc.moveDown(0.4);
    doc.fontSize(9.5).fillColor('#047857').text(`Positive Summary: ${report.aiSummary.positiveSummary.summary}`);
    doc.moveDown(0.25);
    doc.fontSize(9.5).fillColor('#be123c').text(`Negative Summary: ${report.aiSummary.negativeSummary.summary}`);
    doc.moveDown(1);

    // 3. Aspect-Wise Analysis
    doc.fontSize(13).fillColor('#0f172a').text('3. Aspect-Wise Analysis');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    if (report.aspectAnalysis.length === 0) {
      doc.text('No aspect-level mentions recorded in this period.');
    } else {
      for (const a of report.aspectAnalysis) {
        doc.text(
          `• ${a.aspect} (${a.total} mentions, ${a.satisfactionPct}% satisfaction): +${a.positive} Pos / ${a.neutral} Neu / -${a.negative} Neg`
        );
      }
    }
    doc.moveDown(1);

    // 4. Key Complaints & Recommendations
    doc.fontSize(13).fillColor('#0f172a').text('4. Key Complaints & Recommendations');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    if (report.keyComplaints.length === 0) {
      doc.text('No negative aspect complaints found in the selected period.');
    } else {
      for (const c of report.keyComplaints) {
        doc.text(
          `• ${c.aspect} (${c.complaintCount} complaint(s))${c.example ? ` — "${c.example}"` : ''}`
        );
      }
    }

    if (report.aiSummary.suggestedImprovements?.length) {
      doc.moveDown(0.5);
      for (const imp of report.aiSummary.suggestedImprovements) {
        doc.text(`• [${imp.priority}] ${imp.aspect}: ${imp.recommendation}`);
      }
    }

    doc.end();
  } catch (err) {
    return next(err);
  }
}

export async function createReport(req, res, next) {
  try {
    const body = req.body || {};
    const mergedReq = {
      user: req.user,
      query: {
        title: body.title || 'Customer Feedback Intelligence Report',
        range: body.range || '30d',
        startDate: body.startDate,
        endDate: body.endDate,
        product: body.productName || body.product || 'all',
      },
    };
    const computed = await buildUserReportData(mergedReq);
    const range = computed.reportMeta.range;
    const product = computed.reportMeta.product;

    const saved = await Report.create({
      userId: new mongoose.Types.ObjectId(req.user.id),
      title: computed.reportMeta.title,
      reportType: body.reportType || body.type || 'full',
      reportData: {
        periodLabel: computed.reportMeta.periodLabel,
        range,
        productName: product,
        totalReviews: computed.totalReviews,
        sentimentDistribution: computed.sentimentDistribution,
        aspectAnalysis: computed.aspectAnalysis.map(({ negExamples: _neg, ...rest }) => rest),
        keyComplaints: computed.keyComplaints,
        aiSummary: computed.aiSummary,
      },
      fileReference: {
        csvUrl: `/api/reports/export/csv?range=${encodeURIComponent(range)}&product=${encodeURIComponent(product)}`,
        pdfUrl: `/api/reports/export/pdf?range=${encodeURIComponent(range)}&product=${encodeURIComponent(product)}`,
        format: 'both',
      },
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Intelligence report generated and saved.',
      data: saved,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listReports(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));
    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      Report.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Report.countDocuments({ userId }),
    ]);

    return sendSuccess(res, {
      message: 'Reports retrieved successfully.',
      data: reports,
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

export async function getReportById(req, res, next) {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const report = await Report.findOne({ _id: req.params.id, userId }).lean();
    if (!report) {
      return next(new ApiError(404, 'Report not found for your account.'));
    }

    return sendSuccess(res, {
      message: 'Report retrieved successfully.',
      data: report,
    });
  } catch (err) {
    return next(err);
  }
}
