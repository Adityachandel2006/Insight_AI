import { Router } from 'express';
import {
  exportBulkCsv,
  exportBulkPdf,
  getBulkBatchDetails,
  listBulkBatches,
  previewBulkFile,
  processBulkFile,
  retryBulkBatch,
} from '../controllers/bulkController.js';
import { optionalAuth } from '../middleware/authMiddleware.js';
import { uploadReviewFile } from '../middleware/uploadMiddleware.js';

const router = Router();

router.post('/preview', optionalAuth, uploadReviewFile.single('file'), previewBulkFile);
router.post('/process', optionalAuth, uploadReviewFile.single('file'), processBulkFile);
router.get('/', optionalAuth, listBulkBatches);
router.get('/:batchId', optionalAuth, getBulkBatchDetails);
router.post('/:batchId/retry', optionalAuth, retryBulkBatch);
router.get('/:batchId/export/csv', optionalAuth, exportBulkCsv);
router.get('/:batchId/export/pdf', optionalAuth, exportBulkPdf);

export default router;
