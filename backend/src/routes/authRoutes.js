import { Router } from 'express';
import { getMe, login, logout, register } from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validateMiddleware.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

router.post(
  '/register',
  authLimiter,
  validateBody({
    name: { required: true, type: 'string', minLength: 2, maxLength: 80, label: 'Name' },
    email: {
      required: true,
      type: 'string',
      pattern: EMAIL_RE,
      patternMessage: 'Please provide a valid email address.',
      label: 'Email',
    },
    password: {
      required: true,
      type: 'string',
      pattern: PASSWORD_RE,
      patternMessage: 'Password must be 8–128 characters and include at least one letter and one number.',
      label: 'Password',
    },
    company: { type: 'string', maxLength: 100, label: 'Company' },
  }),
  register
);

router.post(
  '/login',
  authLimiter,
  validateBody({
    email: {
      required: true,
      type: 'string',
      pattern: EMAIL_RE,
      patternMessage: 'Please provide a valid email address.',
      label: 'Email',
    },
    password: { required: true, type: 'string', minLength: 1, label: 'Password' },
  }),
  login
);

router.post('/logout', logout);
router.get('/me', requireAuth, getMe);

export default router;
