import api from './api';

export const ABSA_PRESETS = [
  {
    label: 'Camera / Battery / Price',
    text: 'The camera is excellent, battery backup is poor, and the phone is reasonably priced.',
  },
  {
    label: 'UI / Support / Billing',
    text: 'The dashboard UI is intuitive and fast, support was helpful, but invoice billing failed twice.',
  },
  {
    label: 'Delivery / Build / Audio',
    text: 'Audio noise cancellation is crisp, though delivery arrived late and the charging case scratches easily.',
  },
];

function extractError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express and Flask ML services are running.`;
  }
  return err.message || fallback;
}

export async function analyzeTextAspects({ text, mode = 'baseline', includeAbsent = true }) {
  try {
    const res = await api.post('/aspects/analyze', { text, mode, includeAbsent });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to run aspect-based sentiment analysis.'));
  }
}

export async function fetchAspectAnalytics(product = 'all') {
  try {
    const res = await api.get('/aspects/analytics', { params: { product } });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to load aspect analytics.'));
  }
}
