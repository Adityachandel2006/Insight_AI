import { Router } from 'express';
import {
  createProduct,
  deleteProductById,
  getProductById,
  listProducts,
} from '../controllers/productController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody, validateObjectIdParam } from '../middleware/validateMiddleware.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validateBody({
    name: { required: true, type: 'string', minLength: 2, maxLength: 80, label: 'Product name' },
    brand: { type: 'string', maxLength: 80, label: 'Brand' },
    category: { type: 'string', maxLength: 60, label: 'Category' },
    description: { type: 'string', maxLength: 500, label: 'Description' },
  }),
  createProduct
);
router.get('/', listProducts);
router.get('/:id', validateObjectIdParam('id'), getProductById);
router.delete('/:id', validateObjectIdParam('id'), deleteProductById);

export default router;
