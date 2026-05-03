import { Router } from 'express';
import {
  getPlayerProfile,
  getPlayerHistory,
  getLeaderboard,
} from '../controllers/player-controller.js';

const router = Router();

router.get('/leaderboard', getLeaderboard);
router.get('/:name/profile', getPlayerProfile);
router.get('/:name/history', getPlayerHistory);

export default router;
