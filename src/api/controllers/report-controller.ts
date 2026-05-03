import { Request, Response, NextFunction } from 'express';
import { getEngine } from '../engine-instance.js';
import { RuleResultVerdict } from '../../shared/types.js';

function getErrorSuggestion(ruleId: string): string {
  const suggestions: Record<string, string> = {
    'tier-match': '注意药品级别与病情严重程度的匹配',
    'tier-access': '确认处方权限范围，必要时请上级医师会诊',
    'bypass': '越级使用须符合紧急抢救条件，并24h内补办审批',
    'combination': '注意药物联用的协同效应和拮抗作用',
    'spectrum-match': '确保抗菌谱覆盖可能病原菌',
    'contraindication': '核对患者过敏史和器官功能状态',
  };
  return suggestions[ruleId] ?? '参考《抗菌药物临床应用指导原则》';
}

export function getAccuracyReport(req: Request, res: Response, next: NextFunction): void {
  try {
    const engine = getEngine();
    const allHistories = engine.getHistorySummaries();
    const total = allHistories.length;
    const passed = allHistories.filter(h => h.accuracy >= 0.6).length;

    const byDoctorLevel: Record<string, { total: number; passed: number }> = {};
    for (const h of allHistories) {
      if (!byDoctorLevel[h.doctorLevel]) byDoctorLevel[h.doctorLevel] = { total: 0, passed: 0 };
      byDoctorLevel[h.doctorLevel].total++;
      if (h.accuracy >= 0.6) byDoctorLevel[h.doctorLevel].passed++;
    }

    res.json({
      totalGames: total,
      passedGames: passed,
      passRate: total > 0 ? Math.round((passed / total) * 10000) / 100 : 0,
      accuracyDistribution: {
        excellent: allHistories.filter(h => h.accuracy >= 0.9).length,
        good: allHistories.filter(h => h.accuracy >= 0.7 && h.accuracy < 0.9).length,
        fair: allHistories.filter(h => h.accuracy >= 0.5 && h.accuracy < 0.7).length,
        poor: allHistories.filter(h => h.accuracy < 0.5).length,
      },
      byDoctorLevel,
    });
  } catch (err) {
    next(err);
  }
}

export function getTierDistributionReport(req: Request, res: Response, next: NextFunction): void {
  try {
    const engine = getEngine();
    const sessionIds = engine.getActiveSessionIds();

    let totalNonRestricted = 0;
    let totalRestricted = 0;
    let totalSpecialUse = 0;
    let sessionCount = 0;

    for (const id of sessionIds) {
      const session = engine.getSession(id);
      if (session && session.actions.length > 0) {
        totalNonRestricted += session.tierDistribution.nonRestricted;
        totalRestricted += session.tierDistribution.restricted;
        totalSpecialUse += session.tierDistribution.specialUse;
        sessionCount++;
      }
    }

    const grandTotal = totalNonRestricted + totalRestricted + totalSpecialUse;

    res.json({
      totalGames: sessionCount,
      totalSelections: grandTotal,
      distribution: {
        nonRestricted: { count: totalNonRestricted, percentage: grandTotal > 0 ? Math.round((totalNonRestricted / grandTotal) * 10000) / 100 : 0 },
        restricted: { count: totalRestricted, percentage: grandTotal > 0 ? Math.round((totalRestricted / grandTotal) * 10000) / 100 : 0 },
        specialUse: { count: totalSpecialUse, percentage: grandTotal > 0 ? Math.round((totalSpecialUse / grandTotal) * 10000) / 100 : 0 },
      },
    });
  } catch (err) {
    next(err);
  }
}

export function getCommonErrorsReport(req: Request, res: Response, next: NextFunction): void {
  try {
    const engine = getEngine();
    const sessionIds = engine.getActiveSessionIds();
    const errorMap = new Map<string, { count: number; examples: string[]; ruleId: string; ruleName: string }>();

    for (const id of sessionIds) {
      const session = engine.getSession(id);
      if (!session) continue;

      for (const action of session.actions) {
        for (const result of action.result) {
          if (result.verdict === RuleResultVerdict.Fail || result.verdict === RuleResultVerdict.Warning) {
            const key = `${result.ruleId}:${result.message.slice(0, 30)}`;
            if (!errorMap.has(key)) {
              errorMap.set(key, {
                count: 0,
                examples: [],
                ruleId: result.ruleId,
                ruleName: result.ruleName,
              });
            }
            const entry = errorMap.get(key)!;
            entry.count++;
            if (entry.examples.length < 3) {
              entry.examples.push(result.message);
            }
          }
        }
      }
    }

    const errors = Array.from(errorMap.entries())
      .map(([key, data]) => ({
        pattern: key,
        ruleId: data.ruleId,
        ruleName: data.ruleName,
        frequency: data.count,
        examples: data.examples,
        suggestion: getErrorSuggestion(data.ruleId),
      }))
      .sort((a, b) => b.frequency - a.frequency);

    res.json({
      totalSessions: sessionIds.length,
      totalErrorTypes: errors.length,
      errors,
    });
  } catch (err) {
    next(err);
  }
}

export function getDashboardReport(req: Request, res: Response, next: NextFunction): void {
  try {
    const engine = getEngine();
    const allHistories = engine.getHistorySummaries();

    const totalGames = allHistories.length;
    const uniquePlayers = new Set(allHistories.map(h => h.playerName)).size;
    const totalScore = allHistories.reduce((sum, h) => sum + h.totalScore, 0);
    const avgAccuracy = totalGames > 0
      ? Math.round((allHistories.reduce((sum, h) => sum + h.accuracy, 0) / totalGames) * 10000) / 100
      : 0;

    const tierDistReport = getTierDistributionReport;
    const commonErrorsReport = getCommonErrorsReport;

    res.json({
      totalGames,
      uniquePlayers,
      totalScore,
      averageAccuracy: avgAccuracy,
      averageScore: totalGames > 0 ? Math.round(totalScore / totalGames) : 0,
    });
  } catch (err) {
    next(err);
  }
}

export function getDepartmentReport(req: Request, res: Response, next: NextFunction): void {
  try {
    const departmentName = req.params.name as string;
    const engine = getEngine();
    const sessionIds = engine.getActiveSessionIds();

    const filteredSessions = sessionIds
      .map(id => engine.getSession(id))
      .filter(s => s && s.actions.length > 0 && s.playerName.includes(departmentName));

    const totalGames = filteredSessions.length;
    const totalScore = filteredSessions.reduce((sum, s) => sum + s!.score, 0);
    let totalNonRestricted = 0;
    let totalRestricted = 0;
    let totalSpecialUse = 0;
    const errorMap = new Map<string, number>();

    for (const s of filteredSessions) {
      if (!s) continue;
      totalNonRestricted += s.tierDistribution.nonRestricted;
      totalRestricted += s.tierDistribution.restricted;
      totalSpecialUse += s.tierDistribution.specialUse;

      for (const action of s.actions) {
        for (const result of action.result) {
          if (result.verdict === RuleResultVerdict.Fail) {
            errorMap.set(result.ruleId, (errorMap.get(result.ruleId) ?? 0) + 1);
          }
        }
      }
    }

    const grandTotal = totalNonRestricted + totalRestricted + totalSpecialUse;
    const avgScore = totalGames > 0 ? Math.round(totalScore / totalGames) : 0;

    const commonErrors = Array.from(errorMap.entries())
      .map(([ruleId, count]) => ({ ruleId, count, suggestion: getErrorSuggestion(ruleId) }))
      .sort((a, b) => b.count - a.count);

    res.json({
      department: departmentName,
      totalGames,
      averageScore: avgScore,
      totalScore,
      tierDistribution: {
        nonRestricted: totalNonRestricted,
        restricted: totalRestricted,
        specialUse: totalSpecialUse,
        nonRestrictedPct: grandTotal > 0 ? Math.round((totalNonRestricted / grandTotal) * 10000) / 100 : 0,
        restrictedPct: grandTotal > 0 ? Math.round((totalRestricted / grandTotal) * 10000) / 100 : 0,
        specialUsePct: grandTotal > 0 ? Math.round((totalSpecialUse / grandTotal) * 10000) / 100 : 0,
      },
      commonErrors,
      playerNames: [...new Set(filteredSessions.map(s => s!.playerName))],
    });
  } catch (err) {
    next(err);
  }
}

export function exportReport(req: Request, res: Response, next: NextFunction): void {
  try {
    const gameId = req.params.gameId;
    const format = (req.query.format as string) || 'json';

    const engine = getEngine();
    const allHistories = engine.getHistorySummaries();
    const game = allHistories.find(h => h.id === gameId);

    if (!game) {
      res.status(404).json({ error: '游戏记录未找到' });
      return;
    }

    if (format === 'csv') {
      const header = 'gameId,playerName,date,totalCases,totalScore,maxPossibleScore,accuracy,doctorLevel';
      const row = `${game.id},${game.playerName},${game.date.toISOString()},${game.totalCases},${game.totalScore},${game.maxPossibleScore},${game.accuracy},${game.doctorLevel}`;
      const csv = `${header}\n${row}`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="game-${gameId}.csv"`);
      res.send(csv);
    } else {
      res.json(game);
    }
  } catch (err) {
    next(err);
  }
}
