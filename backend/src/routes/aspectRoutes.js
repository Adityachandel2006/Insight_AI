import { Router } from 'express';
import { analyzeAspects, getAspectAnalytics } from '../controllers/aspectController.js';

const router = Router();

router.post('/analyze', analyzeAspects);
router.get('/analytics', getAspectAnalytics);

export default router;
