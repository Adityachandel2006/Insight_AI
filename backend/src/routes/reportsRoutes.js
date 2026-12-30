import { Router } from 'express';
import {
  createReport,
  exportReportCsv,
  exportReportPdf,
  getReportById,
  getReportPreview,
  listReports,
} from '../controllers/reportsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody, validateObjectIdParam } from '../middleware/validateMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/preview', getReportPreview);
router.get('/export/csv', exportReportCsv);
router.get('/export/pdf', exportReportPdf);

router.post(
  '/',
  validateBody({
    title: { type: 'string', maxLength: 120, label: 'Report title' },
    type: {
      type: 'string',
      enum: ['summary', 'trends', 'aspects', 'competitors', 'full'],
      label: 'Report type',
    },
  }),
  createReport
);
router.get('/', listReports);
router.get('/:id', validateObjectIdParam('id'), getReportById);

export default router;
