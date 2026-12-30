import api from './api';

export const MAX_REVIEW_CHARS = 5000;
export const MIN_REVIEW_CHARS = 3;

export const EXAMPLE_REVIEWS = [
  {
    id: 'ex-mixed-camera',
    label: 'Mixed Product Review',
    productName: 'PixelCam Pro',
    text: 'I love the camera quality, but the battery drains very quickly.',
  },
  {
    id: 'ex-negation-saas',
    label: 'Negation & Billing Friction',
    productName: 'CloudDesk CRM',
    text: 'The dashboard is not slow at all, however support did not resolve our invoice error for three days.',
  },
  {
    id: 'ex-positive-audio',
    label: 'High Praise Review',
    productName: 'PulsePods Pro',
    text: 'Noise cancellation is outstanding on flights and the multipoint Bluetooth pairing works seamlessly every time.',
  },
  {
    id: 'ex-urgent-bug',
    label: 'Urgent Checkout Failure',
    productName: 'ShopFlow Checkout',
    text: 'Checkout keeps crashing on mobile Safari and double-charged my card. Extremely frustrating experience.',
  },
];

// Clearly labeled illustrative preview sample for inspecting the UI before the backend runs.
// Never returned by analyzeReview(); analyzeReview() always calls the real backend via Axios.
export const ILLUSTRATIVE_PREVIEW_RESULT = {
  isIllustrativePreview: true,
  savedToHistory: false,
  productName: 'PixelCam Pro',
  originalText: 'I love the camera quality, but the battery drains very quickly.',
  modelUsed: 'ensemble',
  overallSentiment: 'Mixed',
  confidenceScore: 0.86,
  calibratedProbabilities: {
    positive: 0.44,
    neutral: 0.14,
    negative: 0.42,
  },
  indicators: {
    positive: ['love the camera quality'],
    negative: ['battery drains very quickly'],
    negations: [],
  },
  emotions: {
    primary: 'Mixed (Admiration & Frustration)',
    scores: [
      { emotion: 'Joy', score: 42 },
      { emotion: 'Frustration', score: 48 },
      { emotion: 'Trust', score: 26 },
      { emotion: 'Anger', score: 15 },
      { emotion: 'Sadness', score: 12 },
      { emotion: 'Surprise', score: 8 },
    ],
  },
  importantPhrases: [
    { phrase: 'camera quality', polarity: 'positive', weight: 0.91 },
    { phrase: 'love', polarity: 'positive', weight: 0.87 },
    { phrase: 'battery drains', polarity: 'negative', weight: 0.89 },
    { phrase: 'very quickly', polarity: 'negative', weight: 0.72 },
  ],
  aspects: [
    {
      aspect: 'Camera',
      sentiment: 'Positive',
      confidence: 0.93,
      mention: 'I love the camera quality',
    },
    {
      aspect: 'Battery',
      sentiment: 'Negative',
      confidence: 0.91,
      mention: 'the battery drains very quickly',
    },
  ],
  explanation:
    'The review contains two contrasting clauses joined by "but": strong praise toward Camera ("love the camera quality") and a clear complaint about Battery ("battery drains very quickly"). Because positive and negative aspect signals carry nearly equal calibrated probabilities (44% vs 42%), the overall sentiment is classified as Mixed.',
};

export function validateReviewInput(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return 'Please enter a customer review before running analysis.';
  }
  if (trimmed.length < MIN_REVIEW_CHARS) {
    return `Review text must be at least ${MIN_REVIEW_CHARS} characters long.`;
  }
  if (text.length > MAX_REVIEW_CHARS) {
    return `Review exceeds the ${MAX_REVIEW_CHARS.toLocaleString()} character limit (${text.length.toLocaleString()} entered).`;
  }
  return null;
}

export async function analyzeReview({ text, productName = '', model = 'ensemble' }) {
  const validationError = validateReviewInput(text);
  if (validationError) {
    throw new Error(validationError);
  }

  try {
    const response = await api.post('/analyses/single', {
      text: text.trim(),
      productName: productName.trim() || undefined,
      model,
      saveToHistory: true,
    });

    return {
      ...response.data,
      isIllustrativePreview: false,
      savedToHistory: Boolean(response.data?.savedToHistory),
    };
  } catch (err) {
    if (err.response) {
      const serverMsg =
        err.response.data?.message ||
        err.response.data?.error ||
        `Server responded with status ${err.response.status}`;
      const error = new Error(serverMsg);
      error.status = err.response.status;
      throw error;
    }

    if (err.request) {
      const error = new Error(
        `Cannot reach backend API (${api.defaults.baseURL}/analyses/single). Ensure the Express server and Flask ML service are running.`
      );
      error.isNetworkError = true;
      throw error;
    }

    throw err;
  }
}
