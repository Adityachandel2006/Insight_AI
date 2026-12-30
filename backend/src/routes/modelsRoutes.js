import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { fetchModelPerformance, isMlUnavailableError } from '../services/mlClient.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

router.use(requireAuth);

router.get('/performance', async (_req, res, next) => {
  try {
    const perf = await fetchModelPerformance();
    return sendSuccess(res, {
      message: 'ML model performance benchmarks retrieved.',
      data: perf,
    });
  } catch (err) {
    if (isMlUnavailableError(err)) {
      return next(
        new ApiError(
          err.statusCode || 503,
          err.message || 'ML service is unavailable to provide model metrics.'
        )
      );
    }
    return next(err);
  }
});

export default router;
