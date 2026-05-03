import { Router } from 'express';
import {
  createGame,
  getGame,
  submitAction,
  nextCaseAction,
  getGameResult,
  listGames,
  deleteGame,
  listDrugs,
  getDrugDetail,
} from '../controllers/game-controller.js';
import { validateCreateGame, validateSubmitAction } from '../validation/game-validation.js';

const router = Router();

router.post('/', validateCreateGame, createGame);
router.get('/', listGames);
router.get('/:id', getGame);
router.delete('/:id', deleteGame);
router.post('/:id/actions', validateSubmitAction, submitAction);
router.post('/:id/next', nextCaseAction);
router.get('/:id/result', getGameResult);

router.get('/:id/drugs', listDrugs);
router.get('/:id/drugs/:drugId', getDrugDetail);

export default router;
