import api from './api';

function extractError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express server is running.`;
  }
  return err.message || fallback;
}

export async function fetchIndividualHistory({
  page = 1,
  limit = 12,
  q = '',
  sentiment = 'all',
  source = 'all',
  startDate = '',
  endDate = '',
} = {}) {
  try {
    const res = await api.get('/history/analyses', {
      params: { page, limit, q, sentiment, source, startDate, endDate },
    });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to fetch individual analysis history.'));
  }
}

export async function fetchAnalysisDetail(id) {
  try {
    const res = await api.get(`/history/analyses/${id}`);
    return res.data.item;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to fetch analysis details.'));
  }
}

export async function deleteAnalysisRecord(id) {
  try {
    const res = await api.delete(`/history/analyses/${id}`);
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to delete analysis record.'));
  }
}

export async function fetchBulkHistory({
  page = 1,
  limit = 10,
  q = '',
  startDate = '',
  endDate = '',
} = {}) {
  try {
    const res = await api.get('/history/batches', {
      params: { page, limit, q, startDate, endDate },
    });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to fetch bulk upload history.'));
  }
}
