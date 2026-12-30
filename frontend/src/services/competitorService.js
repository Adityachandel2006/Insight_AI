import api from './api';

export const COMPARISON_CATEGORIES = [
  'Camera',
  'Battery',
  'Performance',
  'Display',
  'Price',
  'Customer Support',
  'UI & Usability',
  'Delivery & Shipping',
  'Build Quality',
];

export const DEFAULT_COMPARISON_CATEGORIES = [
  'Camera',
  'Battery',
  'Performance',
  'Display',
  'Price',
  'Customer Support',
];

function extractError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express and Flask ML services are running.`;
  }
  return err.message || fallback;
}

export async function fetchComparableProducts() {
  try {
    const res = await api.get('/competitors/products');
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to fetch stored products.'));
  }
}

export async function uploadProductDataset({ file, productName, model = 'ensemble' }) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('productName', productName);
  formData.append('model', model);

  try {
    const res = await api.post('/competitors/upload-dataset', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to upload product review dataset.'));
  }
}

export async function runCompetitorComparison({ products, categories }) {
  try {
    const res = await api.post('/competitors/compare', { products, categories });
    return res.data;
  } catch (err) {
    throw new Error(extractError(err, 'Failed to compare selected products.'));
  }
}
