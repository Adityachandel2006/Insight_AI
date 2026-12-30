import api from './api';

function extractError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express and Flask ML services are running.`;
  }
  return err.message || fallback;
}

export async function fetchReportPreview(params = {}) {
  try {
    const res = await api.get('/reports/preview', { params });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to build report preview.'));
  }
}

export async function saveReportSnapshot(payload = {}) {
  try {
    const res = await api.post('/reports', payload);
    return res.data.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to save report snapshot.'));
  }
}

export async function fetchSavedReports() {
  try {
    const res = await api.get('/reports');
    return res.data.data || [];
  } catch (err) {
    throw new Error(extractError(err, 'Failed to load saved reports.'));
  }
}

export async function downloadIntelligenceReport(format, params = {}) {
  try {
    const endpoint = format === 'pdf' ? '/reports/export/pdf' : '/reports/export/csv';
    const res = await api.get(endpoint, {
      params,
      responseType: 'blob',
      timeout: 30000,
    });
    const blob = new Blob([res.data], {
      type: format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `insightai-intelligence-report.${format === 'pdf' ? 'pdf' : 'csv'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    throw new Error(extractError(err, `Failed to export ${format.toUpperCase()} report.`));
  }
}
