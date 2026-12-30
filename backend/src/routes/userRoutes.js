import { Router } from 'express';
import {
  changePassword,
  getProfile,
  updateProfile,
} from '../controllers/userController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validateMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/profile', getProfile);
router.put(
  '/profile',
  validateBody({
    name: { type: 'string', minLength: 2, maxLength: 80, label: 'Name' },
    company: { type: 'string', maxLength: 100, label: 'Company' },
  }),
  updateProfile
);

router.put(
  '/password',
  authLimiter,
  validateBody({
    currentPassword: { required: true, type: 'string', minLength: 1, label: 'Current password' },
    newPassword: { required: true, type: 'string', minLength: 8, maxLength: 128, label: 'New password' },
  }),
  changePassword
);

export default router;
