import { Router } from 'express';
import {
  askQuestion,
  deleteAskSession,
  getAskScopeOptions,
  getAskSessionById,
  listAskSessions,
} from '../controllers/askController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/scope-options', getAskScopeOptions);
router.get('/sessions', listAskSessions);
router.get('/sessions/:id', getAskSessionById);
router.delete('/sessions/:id', deleteAskSession);
router.post('/', askQuestion);

export default router;
