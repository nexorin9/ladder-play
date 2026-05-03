import { Router } from 'express';
import {
  listCases,
  getCaseDetail,
  getCaseStats,
  getRandomCases,
  createCase,
  updateCase,
  deleteCase,
} from '../controllers/case-controller.js';
import { validateCreateCase, validateUpdateCase } from '../validation/case-validation.js';

const router = Router();

router.get('/', listCases);
router.get('/stats', getCaseStats);
router.get('/random', getRandomCases);
router.get('/:id', getCaseDetail);
router.post('/', validateCreateCase, createCase);
router.put('/:id', validateUpdateCase, updateCase);
router.delete('/:id', deleteCase);

export default router;
