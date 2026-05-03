import { Request, Response, NextFunction } from 'express';
import { DoctorLevel, AntimicrobialTier } from '../../shared/types.js';
import { getDrugById, getDrugsByTier, searchDrugs } from '../../engine/classification.js';
import { DRUG_DATABASE } from '../../shared/constants.js';
import { getEngine } from '../engine-instance.js';

export function createGame(req: Request, res: Response, next: NextFunction): void {
  try {
    const { doctorLevel, caseCount, playerName, filters } = req.body;

    if (!doctorLevel || !Object.values(DoctorLevel).includes(doctorLevel)) {
      res.status(400).json({ error: '无效的医生级别', validValues: Object.values(DoctorLevel) });
      return;
    }

    const count = caseCount || 5;
    const engine = getEngine();
    const session = engine.startGame({
      doctorLevel: doctorLevel as DoctorLevel,
      caseCount: Math.min(Math.max(count, 1), 22),
      playerName: playerName || '匿名玩家',
      filters: filters || {},
    });

    const currentCase = engine.getCurrentCase(session.id);
    res.status(201).json({
      sessionId: session.id,
      phase: session.phase,
      playerName: session.playerName,
      doctorLevel: session.doctorLevel,
      totalCases: session.cases.length,
      currentCase: currentCase
        ? {
            id: currentCase.id,
            title: currentCase.title,
            description: currentCase.description,
            severity: currentCase.severity,
            infectionType: currentCase.infectionType,
            difficulty: currentCase.difficulty,
            tags: currentCase.tags,
            patientInfo: currentCase.patientInfo,
            vitalSigns: currentCase.vitalSigns,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

export function getGame(req: Request, res: Response, next: NextFunction): void {
  try {
    const sessionId = req.params.id as string;
    const engine = getEngine();
    const session = engine.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: '游戏会话未找到' });
      return;
    }

    const currentCase = engine.getCurrentCase(sessionId);
    res.json({
      sessionId: session.id,
      phase: session.phase,
      playerName: session.playerName,
      doctorLevel: session.doctorLevel,
      currentCaseIndex: session.currentCaseIndex,
      totalCases: session.cases.length,
      score: session.score,
      tierDistribution: session.tierDistribution,
      currentCase: currentCase
        ? {
            id: currentCase.id,
            title: currentCase.title,
            description: currentCase.description,
            severity: currentCase.severity,
            infectionType: currentCase.infectionType,
            difficulty: currentCase.difficulty,
            patientInfo: currentCase.patientInfo,
            vitalSigns: currentCase.vitalSigns,
            labFindings: currentCase.labFindings,
            tags: currentCase.tags,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

export function submitAction(req: Request, res: Response, next: NextFunction): void {
  try {
    const sessionId = req.params.id as string;
    const engine = getEngine();
    const session = engine.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: '游戏会话未找到' });
      return;
    }

    const { selectedDrugIds, tier, bypassRequested, bypassReason, reasoning } = req.body;
    if (!selectedDrugIds || !tier) {
      res.status(400).json({ error: '缺少必要参数: selectedDrugIds, tier' });
      return;
    }

    const selectedTier = tier as AntimicrobialTier;
    if (!Object.values(AntimicrobialTier).includes(selectedTier)) {
      res.status(400).json({ error: '无效的药品级别', validValues: Object.values(AntimicrobialTier) });
      return;
    }

    const result = engine.submitAction(sessionId, {
      selectedDrugIds,
      tier: selectedTier,
      bypassRequested: bypassRequested || false,
      bypassReason,
      reasoning,
    });

    if (!result) {
      res.status(400).json({ error: '无法提交操作，请检查游戏状态' });
      return;
    }

    res.json({
      feedback: result.feedback,
      currentScore: result.session.score,
      tierDistribution: result.session.tierDistribution,
      phase: result.session.phase,
    });
  } catch (err) {
    next(err);
  }
}

export function nextCaseAction(req: Request, res: Response, next: NextFunction): void {
  try {
    const sessionId = req.params.id as string;
    const engine = getEngine();
    const session = engine.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: '游戏会话未找到' });
      return;
    }

    const nextCaseData = engine.nextCase(sessionId);
    res.json({
      hasNext: nextCaseData !== null,
      phase: session.phase,
      case: nextCaseData
        ? {
            id: nextCaseData.id,
            title: nextCaseData.title,
            description: nextCaseData.description,
            severity: nextCaseData.severity,
            infectionType: nextCaseData.infectionType,
            difficulty: nextCaseData.difficulty,
            tags: nextCaseData.tags,
            patientInfo: nextCaseData.patientInfo,
            vitalSigns: nextCaseData.vitalSigns,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

export function getGameResult(req: Request, res: Response, next: NextFunction): void {
  try {
    const sessionId = req.params.id as string;
    const engine = getEngine();
    const session = engine.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: '游戏会话未找到' });
      return;
    }

    const result = engine.endGame(sessionId);
    const summary = engine.getSessionSummary(sessionId);
    res.json({ result, summary });
  } catch (err) {
    next(err);
  }
}

export function listGames(req: Request, res: Response, next: NextFunction): void {
  try {
    const playerName = req.query.player as string | undefined;
    const histories = getEngine().getHistorySummaries(playerName);
    res.json({
      total: histories.length,
      games: histories,
    });
  } catch (err) {
    next(err);
  }
}

export function deleteGame(req: Request, res: Response, next: NextFunction): void {
  try {
    const sessionId = req.params.id as string;
    const deleted = getEngine().deleteSession(sessionId);
    if (!deleted) {
      res.status(404).json({ error: '游戏会话未找到' });
      return;
    }
    res.json({ message: '游戏会话已删除' });
  } catch (err) {
    next(err);
  }
}

export function listDrugs(req: Request, res: Response, next: NextFunction): void {
  try {
    const tier = req.query.tier as string | undefined;
    const search = req.query.search as string | undefined;

    if (tier) {
      const tierValue = tier as AntimicrobialTier;
      if (Object.values(AntimicrobialTier).includes(tierValue)) {
        res.json(getDrugsByTier(tierValue));
        return;
      }
      res.status(400).json({ error: '无效的药品级别', validValues: Object.values(AntimicrobialTier) });
      return;
    }

    if (search) {
      res.json(searchDrugs(search));
      return;
    }

    res.json(DRUG_DATABASE);
  } catch (err) {
    next(err);
  }
}

export function getDrugDetail(req: Request, res: Response, next: NextFunction): void {
  try {
    const drugId = req.params.id as string;
    const drug = getDrugById(drugId);
    if (!drug) {
      res.status(404).json({ error: '药品未找到' });
      return;
    }
    res.json(drug);
  } catch (err) {
    next(err);
  }
}
