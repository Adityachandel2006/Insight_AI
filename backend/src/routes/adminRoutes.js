import { Router } from 'express';
import { listAllUsers, updateUserRole } from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import { validateBody, validateObjectIdParam } from '../middleware/validateMiddleware.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/users', listAllUsers);
router.patch(
  '/users/:id/role',
  validateObjectIdParam('id'),
  validateBody({
    role: { required: true, type: 'string', enum: ['user', 'admin'], label: 'Role' },
  }),
  updateUserRole
);

export default router;
