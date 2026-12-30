import { Router } from 'express';
import {
  getAnalyticsOverview,
  getUserAspectAnalytics,
  getUserCompetitorAnalytics,
} from '../controllers/analyticsController.js';
import { getTrendsAnalytics } from '../controllers/trendsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/overview', getAnalyticsOverview);
router.get('/trends', getTrendsAnalytics);
router.get('/aspects', getUserAspectAnalytics);
router.get('/competitors', getUserCompetitorAnalytics);

export default router;
