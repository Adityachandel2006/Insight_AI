import api from './api';

function extractError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express and Flask ML services are running.`;
  }
  return err.message || fallback;
}

export async function fetchReviewSummary({ product = 'all', batchId = 'all' } = {}) {
  try {
    const res = await api.get('/insights/summary', {
      params: { product, batchId },
      timeout: 30000,
    });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to generate AI review summary.'));
  }
}

export async function downloadSummaryExport(format, { product = 'all', batchId = 'all' } = {}) {
  try {
    const endpoint = format === 'pdf' ? '/insights/export/pdf' : '/insights/export/csv';
    const res = await api.get(endpoint, {
      params: { product, batchId },
      responseType: 'blob',
      timeout: 30000,
    });
    const blob = new Blob([res.data], {
      type: format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `insightai-review-summary.${format === 'pdf' ? 'pdf' : 'csv'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    throw new Error(extractError(err, `Failed to export ${format.toUpperCase()} summary.`));
  }
}

export function formatSummaryAsMarkdown(summary) {
  if (!summary) return '';
  const lines = [
    '# InsightAI — AI Customer Review Summary',
    `Reviews Analyzed: ${summary.totalReviews} | Evidence Status: ${summary.evidenceStatus}`,
    '',
    '## Executive Summary',
    summary.executiveSummary,
    '',
    '## Positive Feedback Summary',
    summary.positiveSummary?.summary || '',
    '',
    '## Negative Feedback Summary',
    summary.negativeSummary?.summary || '',
    '',
    '## Recurring Complaints',
    ...(summary.recurringComplaints?.length
      ? summary.recurringComplaints.map(
          (c) => `- **${c.aspect}** (${c.mentionCount} mentions, ${c.sharePct}%)`
        )
      : ['- None met the recurring threshold.']),
    '',
    '## Most Appreciated Features',
    ...(summary.appreciatedFeatures?.length
      ? summary.appreciatedFeatures.map(
          (f) => `- **${f.aspect}** (${f.mentionCount} mentions, ${f.sharePct}%)`
        )
      : ['- None detected.']),
    '',
    '## Key Takeaways',
    ...(summary.keyTakeaways || []).map((t) => `- ${t}`),
    '',
    '## Suggested Business Improvements',
    ...(summary.suggestedImprovements?.length
      ? summary.suggestedImprovements.map(
          (i) => `- [${i.priority}] **${i.aspect}** (${i.supportingCount} mentions): ${i.recommendation}`
        )
      : ['- No complaint-driven improvements needed right now.']),
  ];
  return lines.join('\n');
}
