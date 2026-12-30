import { Router } from 'express';
import mongoose from 'mongoose';
import { processBulkFile } from '../controllers/bulkController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { uploadReviewFile } from '../middleware/uploadMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import { Analysis } from '../models/Analysis.js';
import { BulkBatch } from '../models/BulkBatch.js';
import { saveAnalysisIfUnique } from '../services/analysisPersistenceService.js';
import { analyzeSingleText, isMlUnavailableError } from '../services/mlClient.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/analyze',
  validateBody({
    text: { required: true, type: 'string', minLength: 3, maxLength: 5000, label: 'Review text' },
    productName: { type: 'string', maxLength: 80, label: 'Product name' },
    model: {
      type: 'string',
      enum: ['ensemble', 'best', 'vivekn_nb', 'logistic_regression', 'naive_bayes', 'complement_nb', 'svm'],
      label: 'Model',
    },
  }),
  async (req, res, next) => {
    try {
      const { text, productName = '', model = 'ensemble' } = req.body;
      let mlResult;
      try {
        mlResult = await analyzeSingleText({
          text: text.trim(),
          model,
          productName: productName.trim().slice(0, 80),
        });
      } catch (mlErr) {
        if (isMlUnavailableError(mlErr)) {
          return next(new ApiError(mlErr.statusCode || 503, mlErr.message || 'ML analysis service is unavailable.'));
        }
        throw mlErr;
      }

      const { doc: saved, duplicatePrevented } = await saveAnalysisIfUnique({
        userId: req.user.id,
        productName: productName.trim().slice(0, 80) || null,
        source: 'manual',
        mlResult,
      });

      return sendSuccess(res, {
        message: duplicatePrevented
          ? 'Existing identical analysis returned (duplicate record prevented).'
          : 'Sentiment analysis completed.',
        data: { ...mlResult, id: saved._id, duplicatePrevented },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post('/bulk', uploadReviewFile.single('file'), processBulkFile);

router.get('/history', async (req, res, next) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const skip = (page - 1) * limit;

    const [analyses, totalAnalyses, batches] = await Promise.all([
      Analysis.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Analysis.countDocuments({ userId }),
      BulkBatch.find({ userId })
        .sort({ createdAt: -1 })
        .limit(10)
        .select('-failedRecords -invalidRecords')
        .lean(),
    ]);

    return sendSuccess(res, {
      message: 'Sentiment history retrieved.',
      data: { analyses, batches },
      meta: {
        page,
        limit,
        totalAnalyses,
        totalPages: Math.max(1, Math.ceil(totalAnalyses / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
