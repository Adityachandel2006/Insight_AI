import api from './api';

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateClientFile(file) {
  if (!file) return 'Please select a CSV or XLSX file.';
  const name = file.name.toLowerCase();
  if (!name.endsWith('.csv') && !name.endsWith('.xlsx')) {
    return 'Unsupported file format. Only .csv and .xlsx files are allowed.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return 'File exceeds the 5 MB upload limit.';
  }
  if (file.size === 0) {
    return 'The selected file is empty.';
  }
  return null;
}

function extractApiError(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request) {
    return `Cannot reach backend API (${api.defaults.baseURL}). Ensure Express and Flask ML services are running.`;
  }
  return err.message || fallback;
}

export async function previewUploadedFile(file) {
  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await api.post('/bulk/preview', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    });
    return res.data;
  } catch (err) {
    throw new Error(extractApiError(err, 'Failed to preview uploaded file.'));
  }
}

export async function startBulkProcessing({
  file,
  reviewColumn,
  productColumn,
  productName,
  model,
  onUploadProgress,
}) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('reviewColumn', reviewColumn);
  if (productColumn) formData.append('productColumn', productColumn);
  if (productName) formData.append('productName', productName);
  formData.append('model', model || 'ensemble');

  try {
    const res = await api.post('/bulk/process', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
      onUploadProgress: (evt) => {
        if (evt.total && onUploadProgress) {
          onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return res.data;
  } catch (err) {
    throw new Error(extractApiError(err, 'Failed to start batch processing.'));
  }
}

export async function fetchBatchDetails(batchId, { page = 1, limit = 15, sentiment = 'all' } = {}) {
  try {
    const res = await api.get(`/bulk/${batchId}`, {
      params: { page, limit, sentiment },
    });
    return res.data;
  } catch (err) {
    throw new Error(extractApiError(err, 'Failed to fetch batch results.'));
  }
}

export async function fetchRecentBatches() {
  try {
    const res = await api.get('/bulk');
    return res.data.batches || [];
  } catch (err) {
    throw new Error(extractApiError(err, 'Failed to load recent batches.'));
  }
}

export async function retryBatchFailedRecords(batchId) {
  try {
    const res = await api.post(`/bulk/${batchId}/retry`);
    return res.data;
  } catch (err) {
    throw new Error(extractApiError(err, 'Failed to retry failed records.'));
  }
}

export async function downloadBatchExport(batchId, format, filenameBase = 'insightai-batch') {
  try {
    const endpoint = format === 'pdf' ? `/bulk/${batchId}/export/pdf` : `/bulk/${batchId}/export/csv`;
    const res = await api.get(endpoint, { responseType: 'blob', timeout: 30000 });
    const blob = new Blob([res.data], {
      type: format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filenameBase.replace(/\.(csv|xlsx)$/i, '')}-${
      format === 'pdf' ? 'report.pdf' : 'analyzed.csv'
    }`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    throw new Error(extractApiError(err, `Failed to export ${format.toUpperCase()} file.`));
  }
}
