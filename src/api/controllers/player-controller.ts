import { Request, Response, NextFunction } from 'express';
import { getEngine } from '../engine-instance.js';
import { Profiler } from '../../engine/profiling.js';
import { GameSession } from '../../shared/types.js';

function getPlayerSessions(playerName?: string): GameSession[] {
  const engine = getEngine();
  const sessionIds = engine.getActiveSessionIds();
  const sessions: GameSession[] = [];

  for (const id of sessionIds) {
    const session = engine.getSession(id);
    if (!session || session.actions.length === 0) continue;
    if (playerName && session.playerName !== playerName) continue;
    sessions.push(session);
  }

  return sessions;
}

export function getPlayerProfile(req: Request, res: Response, next: NextFunction): void {
  try {
    const playerName = req.params.name as string;
    const sessions = getPlayerSessions(playerName);

    if (sessions.length === 0) {
      res.json({
        playerName,
        totalGames: 0,
        message: '该玩家暂无游戏记录',
      });
      return;
    }

    const profiler = new Profiler();
    const profile = profiler.buildProfile(sessions);
    res.json(profile);
  } catch (err) {
    next(err);
  }
}

export function getPlayerHistory(req: Request, res: Response, next: NextFunction): void {
  try {
    const playerName = req.params.name as string;
    const engine = getEngine();
    const histories = engine.getHistorySummaries(playerName);

    res.json({
      playerName,
      totalGames: histories.length,
      games: histories,
    });
  } catch (err) {
    next(err);
  }
}

export function getLeaderboard(req: Request, res: Response, next: NextFunction): void {
  try {
    const engine = getEngine();
    const allHistories = engine.getHistorySummaries();

    const playerMap = new Map<string, { totalScore: number; totalGames: number; totalAccuracy: number }>();
    for (const h of allHistories) {
      const existing = playerMap.get(h.playerName) || { totalScore: 0, totalGames: 0, totalAccuracy: 0 };
      existing.totalScore += h.totalScore;
      existing.totalGames += 1;
      existing.totalAccuracy += h.accuracy;
      playerMap.set(h.playerName, existing);
    }

    const leaderboard = Array.from(playerMap.entries())
      .map(([name, data]) => ({
        playerName: name,
        totalScore: data.totalScore,
        totalGames: data.totalGames,
        averageAccuracy: Math.round((data.totalAccuracy / data.totalGames) * 10000) / 100,
        averageScore: Math.round(data.totalScore / data.totalGames),
      }))
      .sort((a, b) => b.totalScore - a.totalScore)
      .map((entry, index) => ({ rank: index + 1, ...entry }));

    res.json(leaderboard);
  } catch (err) {
    next(err);
  }
}
