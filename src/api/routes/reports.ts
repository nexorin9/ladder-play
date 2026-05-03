import { Router } from 'express';
import {
  getAccuracyReport,
  getTierDistributionReport,
  getCommonErrorsReport,
  getDepartmentReport,
  getDashboardReport,
  exportReport,
} from '../controllers/report-controller.js';

const router = Router();

router.get('/accuracy', getAccuracyReport);
router.get('/tier-distribution', getTierDistributionReport);
router.get('/common-errors', getCommonErrorsReport);
router.get('/department/:name', getDepartmentReport);
router.get('/dashboard', getDashboardReport);
router.get('/export/:gameId', exportReport);

export default router;
