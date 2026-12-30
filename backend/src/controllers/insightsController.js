import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { Analysis } from '../models/Analysis.js';
import { BulkBatch } from '../models/BulkBatch.js';
import { escapeCsvCell } from '../services/fileParserService.js';
import { summarizeReviewsPayload } from '../services/mlClient.js';

const RETRIEVAL_SAMPLE_CAP = 120;
const CURSOR_BATCH_SIZE = 200;

function buildScopeFilter(query = {}) {
  const filter = {};
  const product = String(query.product || 'all').trim();
  const batchId = String(query.batchId || 'all').trim();

  if (product && product !== 'all') {
    filter.productName = product;
  }

  if (batchId && batchId !== 'all') {
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      const err = new Error('Invalid batchId filter.');
      err.status = 400;
      throw err;
    }
    filter.batchId = new mongoose.Types.ObjectId(batchId);
  }

  return { filter, product, batchId };
}

async function computeGroundedSummary(query) {
  const { filter, product, batchId } = buildScopeFilter(query);

  const sentimentCounts = { Positive: 0, Neutral: 0, Negative: 0, Mixed: 0 };
  const aspectMap = new Map();
  const positiveSamples = [];
  const negativeSamples = [];
  let totalReviews = 0;

  // Stream through MongoDB in batches of 200 to handle large collections safely
  const cursor = Analysis.find(filter)
    .sort({ createdAt: -1 })
    .select('productName originalText overallSentiment aspects rowIndex')
    .cursor({ batchSize: CURSOR_BATCH_SIZE });

  for await (const doc of cursor) {
    totalReviews += 1;
    const label = doc.overallSentiment;
    if (sentimentCounts[label] !== undefined) {
      sentimentCounts[label] += 1;
    }

    const prod = doc.productName || 'Unspecified';

    if ((label === 'Positive' || label === 'Mixed') && positiveSamples.length < RETRIEVAL_SAMPLE_CAP) {
      positiveSamples.push({
        text: doc.originalText,
        productName: prod,
        rowIndex: doc.rowIndex ?? null,
      });
    }

    if ((label === 'Negative' || label === 'Mixed') && negativeSamples.length < RETRIEVAL_SAMPLE_CAP) {
      negativeSamples.push({
        text: doc.originalText,
        productName: prod,
        rowIndex: doc.rowIndex ?? null,
      });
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
          entry.posExamples.push({
            productName: prod,
            mention: asp.mention || doc.originalText,
            rowIndex: doc.rowIndex ?? null,
          });
        }
      } else if (asp.sentiment === 'Negative') {
        entry.negative += 1;
        if (entry.negExamples.length < 3) {
          entry.negExamples.push({
            productName: prod,
            mention: asp.mention || doc.originalText,
            rowIndex: doc.rowIndex ?? null,
          });
        }
      } else {
        entry.neutral += 1;
      }
    }
  }

  const [availableProducts, availableBatches, mlSummary] = await Promise.all([
    Analysis.distinct('productName', { productName: { $nin: [null, ''] } }),
    BulkBatch.find()
      .sort({ createdAt: -1 })
      .limit(20)
      .select('filename fileType totalRows successCount createdAt')
      .lean(),
    summarizeReviewsPayload({
      totalReviews,
      sentimentCounts,
      aspectAggregates: Array.from(aspectMap.values()),
      positiveSamples,
      negativeSamples,
    }),
  ]);

  return {
    ...mlSummary,
    scope: {
      product,
      batchId,
      retrievalBatchSize: CURSOR_BATCH_SIZE,
    },
    availableProducts: availableProducts.sort(),
    availableBatches,
  };
}

export async function getReviewSummary(req, res, next) {
  try {
    const summary = await computeGroundedSummary(req.query);
    return res.json(summary);
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.response?.status >= 500) {
      return res.status(503).json({
        error: 'ML summarization service is unavailable. Ensure Flask ML service is running.',
      });
    }
    return next(err);
  }
}

export async function exportSummaryCsv(req, res, next) {
  try {
    const summary = await computeGroundedSummary(req.query);
    const rows = [
      ['Section', 'Topic / Aspect', 'Frequency Type', 'Supporting Count', 'Share (%)', 'Details / Example'],
      ['Evidence', 'Scope Total', summary.evidenceStatus, summary.totalReviews, '100', summary.evidenceNote],
      ['Executive Summary', 'Overall', '-', summary.totalReviews, '-', summary.executiveSummary],
      ['Positive Summary', 'Positive Feedback', '-', summary.positiveSummary.reviewCount, summary.positiveSummary.sharePct, summary.positiveSummary.summary],
      ['Negative Summary', 'Negative Feedback', '-', summary.negativeSummary.reviewCount, summary.negativeSummary.sharePct, summary.negativeSummary.summary],
    ];

    for (const feat of summary.appreciatedFeatures || []) {
      rows.push([
        'Most Appreciated Feature',
        feat.aspect,
        'appreciated',
        feat.mentionCount,
        feat.sharePct,
        feat.examples?.[0]?.mention || '',
      ]);
    }

    for (const comp of summary.recurringComplaints || []) {
      rows.push([
        'Recurring Complaint',
        comp.aspect,
        'recurring',
        comp.mentionCount,
        comp.sharePct,
        comp.examples?.[0]?.mention || '',
      ]);
    }

    for (const iso of summary.isolatedComments || []) {
      rows.push([
        'Isolated Comment',
        iso.aspect,
        'isolated',
        iso.mentionCount,
        iso.sharePct,
        iso.examples?.[0]?.mention || '',
      ]);
    }

    for (const imp of summary.suggestedImprovements || []) {
      rows.push([
        'Suggested Improvement',
        imp.aspect,
        imp.priority,
        imp.supportingCount,
        '-',
        imp.recommendation,
      ]);
    }

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="insightai-review-summary.csv"');
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}

export async function exportSummaryPdf(req, res, next) {
  try {
    const summary = await computeGroundedSummary(req.query);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="insightai-executive-summary.pdf"');

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(20).fillColor('#1e1b4b').text('InsightAI — AI Customer Review Summary');
    doc
      .moveDown(0.3)
      .fontSize(10)
      .fillColor('#475569')
      .text(
        `Reviews Analyzed: ${summary.totalReviews}   |   Evidence Status: ${summary.evidenceStatus.toUpperCase()}   |   Generated: ${new Date().toLocaleString()}`
      );
    doc.moveDown(0.4).fontSize(9.5).fillColor('#64748b').text(summary.evidenceNote);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#0f172a').text('1. Executive Summary');
    doc.moveDown(0.3).fontSize(10.5).fillColor('#1e293b').text(summary.executiveSummary);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#0f172a').text('2. Positive & Negative Feedback Summaries');
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#047857').text(`Positive Feedback: ${summary.positiveSummary.summary}`);
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#be123c').text(`Negative Feedback: ${summary.negativeSummary.summary}`);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#0f172a').text('3. Recurring Complaints vs. Isolated Comments');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    if ((summary.recurringComplaints || []).length === 0) {
      doc.text('• No recurring complaints met the frequency threshold.');
    } else {
      for (const c of summary.recurringComplaints) {
        doc.text(
          `• [RECURRING] ${c.aspect}: ${c.mentionCount} mention(s) (${c.sharePct}%)${
            c.examples?.[0]?.mention ? ` — "${c.examples[0].mention}"` : ''
          }`
        );
      }
    }
    for (const iso of summary.isolatedComments || []) {
      doc.text(`• [ISOLATED] ${iso.aspect}: ${iso.mentionCount} mention(s)`);
    }

    doc.moveDown(1);
    doc.fontSize(13).fillColor('#0f172a').text('4. Key Takeaways & Suggested Improvements');
    doc.moveDown(0.3).fontSize(10).fillColor('#334155');
    for (const tk of summary.keyTakeaways || []) {
      doc.text(`• ${tk}`);
    }
    doc.moveDown(0.4);
    for (const imp of summary.suggestedImprovements || []) {
      doc.text(`• [${imp.priority}] ${imp.aspect} (${imp.supportingCount} mention(s)): ${imp.recommendation}`);
    }

    doc.end();
  } catch (err) {
    return next(err);
  }
}
