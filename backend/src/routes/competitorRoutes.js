import { Router } from 'express';
import {
  compareProducts,
  getComparisonHistory,
  listComparableProducts,
  uploadProductDataset,
} from '../controllers/competitorController.js';
import { uploadReviewFile } from '../middleware/uploadMiddleware.js';

const router = Router();

router.get('/products', listComparableProducts);
router.post('/upload-dataset', uploadReviewFile.single('file'), uploadProductDataset);
router.post('/compare', compareProducts);
router.get('/history', getComparisonHistory);

export default router;
