import { Router } from 'express';
import {
  exportTrendsCsv,
  exportTrendsPdf,
  getTrendsAnalytics,
} from '../controllers/trendsController.js';

const router = Router();

router.get('/', getTrendsAnalytics);
router.get('/export/csv', exportTrendsCsv);
router.get('/export/pdf', exportTrendsPdf);

export default router;
