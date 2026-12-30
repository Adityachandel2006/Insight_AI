import { Router } from 'express';
import {
  deleteAlertById,
  getAlertRules,
  listAlerts,
  markAlertRead,
  markAllAlertsRead,
  triggerManualEvaluation,
  updateAlertRules,
} from '../controllers/alertController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/', listAlerts);
router.get('/rules', getAlertRules);
router.put('/rules', updateAlertRules);
router.post('/evaluate', triggerManualEvaluation);
router.patch('/read-all', markAllAlertsRead);
router.patch('/:id/read', markAlertRead);
router.delete('/:id', deleteAlertById);

export default router;
