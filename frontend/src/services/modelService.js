import api from './api';

function extractErr(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request) {
    return 'Cannot reach InsightAI backend API. Ensure Express and Flask services are running.';
  }
  return err.message || fallback;
}

export async function fetchModelPerformanceData() {
  try {
    const res = await api.get('/models/performance', { timeout: 10000 });
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to fetch ML model performance benchmarks.'));
  }
}
