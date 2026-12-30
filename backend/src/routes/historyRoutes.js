import { Router } from 'express';
import {
  deleteUserAnalysisById,
  getUserAnalysisById,
  listUserAnalyses,
  listUserBulkHistory,
} from '../controllers/historyController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/analyses', listUserAnalyses);
router.get('/analyses/:id', getUserAnalysisById);
router.delete('/analyses/:id', deleteUserAnalysisById);
router.get('/batches', listUserBulkHistory);

export default router;
