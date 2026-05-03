import { Router } from 'express';
import {
  generateLlmCase,
  generateVariation,
  validateCase,
  getLlmStatus,
} from '../controllers/llm-controller.js';

const router = Router();

router.post('/generate', generateLlmCase);
router.post('/generate-variation', generateVariation);
router.post('/validate', validateCase);
router.get('/status', getLlmStatus);

export default router;
