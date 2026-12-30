import { Router } from 'express';
import {
  exportSummaryCsv,
  exportSummaryPdf,
  getReviewSummary,
} from '../controllers/insightsController.js';

const router = Router();

router.get('/summary', getReviewSummary);
router.get('/export/csv', exportSummaryCsv);
router.get('/export/pdf', exportSummaryPdf);

export default router;
