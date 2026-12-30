import { Router } from 'express';
import { analyzeSingle, listAnalyses } from '../controllers/analysisController.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.post('/single', optionalAuth, analyzeSingle);
router.get('/', optionalAuth, listAnalyses);

export default router;
