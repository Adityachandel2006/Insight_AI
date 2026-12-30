import api from './api';

function extractError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express and MongoDB are running.`;
  }
  return err.message || fallback;
}

export async function fetchTrendsAnalytics({
  granularity = 'day',
  range = '30d',
  startDate = '',
  endDate = '',
  product = 'all',
} = {}) {
  try {
    const params = { granularity, range, product };
    if (range === 'custom') {
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
    }
    const res = await api.get('/trends', { params });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to load trends analytics.'));
  }
}

export async function downloadTrendsExport(
  format,
  { granularity = 'day', range = '30d', startDate = '', endDate = '', product = 'all' } = {}
) {
  try {
    const params = { granularity, range, product };
    if (range === 'custom') {
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
    }
    const endpoint = format === 'pdf' ? '/trends/export/pdf' : '/trends/export/csv';
    const res = await api.get(endpoint, { params, responseType: 'blob', timeout: 30000 });
    const blob = new Blob([res.data], {
      type: format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `insightai-trends.${format === 'pdf' ? 'pdf' : 'csv'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    throw new Error(extractError(err, `Failed to export ${format.toUpperCase()} trend report.`));
  }
}
