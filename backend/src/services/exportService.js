import PDFDocument from 'pdfkit';
import { escapeCsvCell } from './fileParserService.js';

export function buildBatchCsv(analyses) {
  const headers = [
    'Row Index',
    'Product',
    'Review Text',
    'Overall Sentiment',
    'Confidence (%)',
    'Positive Prob (%)',
    'Neutral Prob (%)',
    'Negative Prob (%)',
    'Primary Emotion',
    'Urgency',
    'Aspects',
    'Explanation',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const item of analyses) {
    const aspectsSummary = (item.aspects || [])
      .map((a) => `${a.aspect}: ${a.sentiment}`)
      .join(' | ');

    const row = [
      item.rowIndex ?? '',
      item.productName || '',
      item.originalText || '',
      item.overallSentiment || '',
      Math.round((item.confidenceScore || 0) * 100),
      Math.round((item.calibratedProbabilities?.positive || 0) * 100),
      Math.round((item.calibratedProbabilities?.neutral || 0) * 100),
      Math.round((item.calibratedProbabilities?.negative || 0) * 100),
      item.emotions?.primary || '',
      item.urgency || '',
      aspectsSummary,
      item.explanation || '',
    ];

    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}

export function streamBatchPdfReport(batch, analyses, res) {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  doc.pipe(res);

  // Header
  doc
    .fontSize(20)
    .fillColor('#1e1b4b')
    .text('InsightAI — Bulk Review Intelligence Report', { align: 'left' });
  doc
    .moveDown(0.3)
    .fontSize(10)
    .fillColor('#475569')
    .text(`File: ${batch.filename}   |   Format: ${batch.fileType.toUpperCase()}   |   Generated: ${new Date().toLocaleString()}`);

  doc.moveDown(1);

  // Batch Summary KPIs
  doc.fontSize(13).fillColor('#0f172a').text('1. Processing & Sentiment Summary');
  doc.moveDown(0.4);
  doc.fontSize(10).fillColor('#334155');
  doc.text(`• Total Uploaded Rows: ${batch.totalRows}`);
  doc.text(`• Valid Rows Analyzed: ${batch.successCount} succeeded / ${batch.failedCount} failed / ${batch.invalidRows} invalid skipped`);
  doc.text(`• Model Pipeline: ${batch.modelUsed}`);
  doc.moveDown(0.4);

  const dist = batch.sentimentDistribution || {};
  doc.text(
    `• Sentiment Distribution: Positive (${dist.Positive || 0}), Neutral (${dist.Neutral || 0}), Negative (${dist.Negative || 0}), Mixed (${dist.Mixed || 0})`
  );

  doc.moveDown(1);

  // Aspect Breakdown
  doc.fontSize(13).fillColor('#0f172a').text('2. Aspect-Level Insights');
  doc.moveDown(0.4);
  doc.fontSize(10).fillColor('#334155');

  const aspectEntries = batch.aspectStats ? Array.from(batch.aspectStats.entries()) : [];
  if (aspectEntries.length === 0) {
    doc.text('No explicit product aspect mentions detected across this batch.');
  } else {
    aspectEntries.forEach(([aspect, counts]) => {
      doc.text(
        `• ${aspect}: Positive (${counts.Positive || 0}) | Neutral (${counts.Neutral || 0}) | Negative (${counts.Negative || 0})`
      );
    });
  }

  doc.moveDown(1);

  // Sample Analyzed Reviews
  doc.fontSize(13).fillColor('#0f172a').text('3. Analyzed Review Highlights (Top 15)');
  doc.moveDown(0.4);

  analyses.slice(0, 15).forEach((item, idx) => {
    if (doc.y > 720) doc.addPage();
    doc
      .fontSize(10)
      .fillColor('#1e293b')
      .text(
        `${idx + 1}. [Row ${item.rowIndex ?? '-'}] ${item.overallSentiment} (${Math.round(
          (item.confidenceScore || 0) * 100
        )}% conf)${item.productName ? ` — ${item.productName}` : ''}`,
        { continued: false }
      );
    doc.fontSize(9).fillColor('#475569').text(`"${item.originalText}"`);
    if (item.aspects?.length) {
      doc
        .fontSize(8.5)
        .fillColor('#4f46e5')
        .text(`Aspects: ${item.aspects.map((a) => `${a.aspect}: ${a.sentiment}`).join(', ')}`);
    }
    doc.moveDown(0.5);
  });

  doc.end();
}
