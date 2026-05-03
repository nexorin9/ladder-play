import { Router } from 'express';
import { listDrugs, getDrugDetail } from '../controllers/game-controller.js';

const router = Router();

router.get('/', listDrugs);
router.get('/:id', getDrugDetail);

export default router;
