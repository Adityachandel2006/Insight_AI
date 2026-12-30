import { Router } from 'express';
import {
  createReview,
  deleteReviewById,
  getReviewById,
  listReviews,
} from '../controllers/reviewController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody, validateObjectIdParam } from '../middleware/validateMiddleware.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validateBody({
    text: { required: true, type: 'string', minLength: 3, maxLength: 5000, label: 'Review text' },
    productName: { type: 'string', maxLength: 80, label: 'Product name' },
    model: {
      type: 'string',
      enum: ['ensemble', 'logistic_regression', 'naive_bayes', 'svm'],
      label: 'Model',
    },
  }),
  createReview
);
router.get('/', listReviews);
router.get('/:id', validateObjectIdParam('id'), getReviewById);
router.delete('/:id', validateObjectIdParam('id'), deleteReviewById);

export default router;
