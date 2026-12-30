import axios from 'axios';

const VALID_SENTIMENTS = new Set(['Positive', 'Neutral', 'Negative', 'Mixed']);
const VALID_ASPECT_SENTIMENTS = new Set(['Positive', 'Neutral', 'Negative']);

export class MlServiceError extends Error {
  constructor(statusCode, message, code = 'ML_SERVICE_ERROR') {
    super(message);
    this.name = 'MlServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function resolveEnvConfig(overrides = {}) {
  const isProd = process.env.NODE_ENV === 'production';
  const baseURL = overrides.baseURL || process.env.ML_SERVICE_URL || 'http://127.0.0.1:5001';
  const secret =
    overrides.secret ??
    process.env.ML_SERVICE_SECRET ??
    (isProd ? '' : 'dev-insightai-internal-secret-change-me');

  if (isProd && (!secret || secret === 'dev-insightai-internal-secret-change-me')) {
    throw new Error('ML_SERVICE_SECRET must be set to a strong secret in production.');
  }

  return {
    baseURL,
    secret,
    healthTimeoutMs: Number(overrides.healthTimeoutMs || process.env.ML_HEALTH_TIMEOUT_MS || 3000),
    predictTimeoutMs: Number(overrides.predictTimeoutMs || process.env.ML_PREDICT_TIMEOUT_MS || 15000),
    batchTimeoutMs: Number(overrides.batchTimeoutMs || process.env.ML_BATCH_TIMEOUT_MS || 45000),
    summaryTimeoutMs: Number(overrides.summaryTimeoutMs || process.env.ML_SUMMARY_TIMEOUT_MS || 30000),
  };
}

export function isMlUnavailableError(err) {
  if (!err) return false;
  if (err instanceof MlServiceError) {
    return err.statusCode === 502 || err.statusCode === 503 || err.statusCode === 504;
  }
  const code = err.code;
  return (
    code === 'ECONNREFUSED' ||
    code === 'ECONNABORTED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    err.response?.status >= 500
  );
}

function mapAxiosError(err, fallbackMsg = 'ML service request failed.') {
  if (err instanceof MlServiceError) return err;

  const code = err?.code;
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
    return new MlServiceError(
      504,
      'ML analysis service timed out while processing the request. Please try again or use a smaller batch.',
      'ML_SERVICE_TIMEOUT'
    );
  }

  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ECONNRESET') {
    return new MlServiceError(
      503,
      'ML analysis service is currently unreachable. Please ensure the Flask ML service is running.',
      'ML_SERVICE_UNAVAILABLE'
    );
  }

  const status = err?.response?.status;
  if (status >= 500) {
    return new MlServiceError(
      503,
      'ML analysis service returned an internal error.',
      'ML_SERVICE_ERROR'
    );
  }

  if (status === 401 || status === 403) {
    return new MlServiceError(
      502,
      'Backend failed authentication with internal ML service. Verify ML_SERVICE_SECRET configuration.',
      'ML_AUTH_MISMATCH'
    );
  }

  if (status === 400 || status === 413) {
    return new MlServiceError(
      status,
      err?.response?.data?.error || fallbackMsg,
      err?.response?.data?.code || 'ML_VALIDATION_ERROR'
    );
  }

  return new MlServiceError(502, err?.message || fallbackMsg, 'ML_BAD_GATEWAY');
}

export function validateSinglePrediction(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new MlServiceError(502, 'Invalid ML prediction payload: expected JSON object.', 'ML_INVALID_RESPONSE');
  }

  const sentiment = data.overallSentiment || data.sentiment;
  if (!VALID_SENTIMENTS.has(sentiment)) {
    throw new MlServiceError(
      502,
      `Invalid ML prediction payload: unsupported sentiment "${sentiment}".`,
      'ML_INVALID_RESPONSE'
    );
  }

  const conf = Number(data.confidenceScore ?? data.confidence);
  if (!Number.isFinite(conf) || conf < 0 || conf > 1) {
    throw new MlServiceError(
      502,
      'Invalid ML prediction payload: confidenceScore must be between 0 and 1.',
      'ML_INVALID_RESPONSE'
    );
  }

  const probs = data.calibratedProbabilities;
  if (
    !probs ||
    typeof probs !== 'object' ||
    !Number.isFinite(Number(probs.positive)) ||
    !Number.isFinite(Number(probs.neutral)) ||
    !Number.isFinite(Number(probs.negative))
  ) {
    throw new MlServiceError(
      502,
      'Invalid ML prediction payload: calibratedProbabilities missing numeric positive/neutral/negative scores.',
      'ML_INVALID_RESPONSE'
    );
  }

  if (!Array.isArray(data.aspects)) {
    throw new MlServiceError(502, 'Invalid ML prediction payload: aspects must be an array.', 'ML_INVALID_RESPONSE');
  }
  for (const asp of data.aspects) {
    if (!asp || typeof asp.aspect !== 'string' || !VALID_ASPECT_SENTIMENTS.has(asp.sentiment)) {
      throw new MlServiceError(502, 'Invalid ML prediction payload: malformed aspect entry.', 'ML_INVALID_RESPONSE');
    }
  }

  const emotions = data.emotions || data.emotion;
  if (!emotions || typeof emotions.primary !== 'string' || !Array.isArray(emotions.scores)) {
    throw new MlServiceError(502, 'Invalid ML prediction payload: malformed emotions object.', 'ML_INVALID_RESPONSE');
  }

  return {
    ...data,
    overallSentiment: sentiment,
    confidenceScore: conf,
    emotions,
  };
}

export function validateBatchPrediction(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.results)) {
    throw new MlServiceError(502, 'Invalid ML batch payload: expected results array.', 'ML_INVALID_RESPONSE');
  }

  const validatedResults = data.results.map((row) => {
    if (row && row.status === 'success' && row.analysis) {
      return {
        ...row,
        analysis: validateSinglePrediction(row.analysis),
      };
    }
    return row;
  });

  return {
    ...data,
    results: validatedResults,
  };
}

export function validateAspectResponse(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.aspects)) {
    throw new MlServiceError(502, 'Invalid ML aspect analysis response.', 'ML_INVALID_RESPONSE');
  }
  return data;
}

export function validateSummaryResponse(data) {
  if (!data || typeof data !== 'object' || typeof data.executiveSummary !== 'string') {
    throw new MlServiceError(502, 'Invalid ML summary response.', 'ML_INVALID_RESPONSE');
  }
  return data;
}

export function validateComparisonResponse(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.products)) {
    throw new MlServiceError(502, 'Invalid ML competitor comparison response.', 'ML_INVALID_RESPONSE');
  }
  return data;
}

export function validateAskResponse(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    typeof data.answer !== 'string' ||
    !data.evidenceCounts ||
    !Array.isArray(data.supportingReviews)
  ) {
    throw new MlServiceError(502, 'Invalid ML review Q&A response.', 'ML_INVALID_RESPONSE');
  }
  return data;
}

export function validateModelPerformanceResponse(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    !data.config ||
    !data.evaluation ||
    !data.evaluation.test_evaluation
  ) {
    throw new MlServiceError(502, 'Invalid ML model performance metadata response.', 'ML_INVALID_RESPONSE');
  }
  return data;
}

export function createMlClient(overrides = {}) {
  const cfg = resolveEnvConfig(overrides);
  const mlHttp = axios.create({
    baseURL: cfg.baseURL,
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-API-Key': cfg.secret,
    },
  });

  return {
    async checkMlHealth() {
      try {
        const res = await mlHttp.get('/health', { timeout: cfg.healthTimeoutMs });
        if (!res.data || typeof res.data.status !== 'string') {
          throw new MlServiceError(502, 'Invalid ML health response.', 'ML_INVALID_RESPONSE');
        }
        return res.data;
      } catch (err) {
        throw mapAxiosError(err, 'ML health check failed.');
      }
    },

    async analyzeSingleText({ text, model = 'ensemble', productName = '' }) {
      try {
        const res = await mlHttp.post(
          '/predict',
          { text, model, productName },
          { timeout: cfg.predictTimeoutMs }
        );
        return validateSinglePrediction(res.data);
      } catch (err) {
        throw mapAxiosError(err, 'Single review ML prediction failed.');
      }
    },

    async analyzeBatchChunk({ items, model = 'ensemble' }) {
      try {
        const res = await mlHttp.post(
          '/predict/batch',
          { items, model },
          { timeout: cfg.batchTimeoutMs }
        );
        return validateBatchPrediction(res.data);
      } catch (err) {
        throw mapAxiosError(err, 'Batch review ML prediction failed.');
      }
    },

    async analyzeAspectsText({ text, mode = 'baseline', includeAbsent = true }) {
      try {
        const res = await mlHttp.post(
          '/analyze-aspects',
          { text, mode, includeAbsent },
          { timeout: cfg.predictTimeoutMs }
        );
        return validateAspectResponse(res.data);
      } catch (err) {
        throw mapAxiosError(err, 'Aspect ML analysis failed.');
      }
    },

    async summarizeReviewsPayload(payload) {
      try {
        const res = await mlHttp.post('/summarize', payload, { timeout: cfg.summaryTimeoutMs });
        return validateSummaryResponse(res.data);
      } catch (err) {
        throw mapAxiosError(err, 'Review summarization ML request failed.');
      }
    },

    async compareProductsPayload(payload) {
      try {
        const res = await mlHttp.post('/compare-products', payload, { timeout: cfg.summaryTimeoutMs });
        return validateComparisonResponse(res.data);
      } catch (err) {
        throw mapAxiosError(err, 'Competitor comparison ML request failed.');
      }
    },

    async askReviewsQuestion(payload) {
      try {
        const res = await mlHttp.post('/ask-reviews', payload, { timeout: cfg.summaryTimeoutMs });
        return validateAskResponse(res.data);
      } catch (err) {
        throw mapAxiosError(err, 'Ask Your Reviews ML request failed.');
      }
    },

    async fetchModelPerformance() {
      try {
        const [infoRes, modelsRes] = await Promise.all([
          mlHttp.get('/models/info', { timeout: cfg.healthTimeoutMs }),
          mlHttp.get('/models', { timeout: cfg.healthTimeoutMs }),
        ]);
        const validated = validateModelPerformanceResponse(infoRes.data);
        return {
          ...validated,
          catalog: modelsRes.data || null,
        };
      } catch (err) {
        throw mapAxiosError(err, 'Failed to fetch ML model performance metadata.');
      }
    },
  };
}

const defaultClient = createMlClient();

export const checkMlHealth = () => defaultClient.checkMlHealth();
export const analyzeSingleText = (args) => defaultClient.analyzeSingleText(args);
export const analyzeBatchChunk = (args) => defaultClient.analyzeBatchChunk(args);
export const analyzeAspectsText = (args) => defaultClient.analyzeAspectsText(args);
export const summarizeReviewsPayload = (payload) => defaultClient.summarizeReviewsPayload(payload);
export const compareProductsPayload = (payload) => defaultClient.compareProductsPayload(payload);
export const askReviewsQuestion = (payload) => defaultClient.askReviewsQuestion(payload);
export const fetchModelPerformance = () => defaultClient.fetchModelPerformance();
