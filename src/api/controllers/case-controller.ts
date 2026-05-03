import { Request, Response, NextFunction } from 'express';
import { createCaseManager } from '../../cases/case-manager.js';
import { CaseSeverity, InfectionType, AntimicrobialTier } from '../../shared/types.js';
import { v4 as uuidv4 } from 'uuid';

let caseManager = createCaseManager();

export function resetCaseManager(): void {
  caseManager = createCaseManager();
}

export function listCases(req: Request, res: Response, next: NextFunction): void {
  try {
    const difficulty = req.query.difficulty as string | undefined;
    const severity = req.query.severity as string | undefined;
    const infectionType = req.query.infectionType as string | undefined;
    const tier = req.query.tier as string | undefined;
    const tag = req.query.tag as string | undefined;

    let cases = caseManager.getAllCases();

    if (difficulty) {
      const diffNum = parseInt(difficulty, 10);
      if (!isNaN(diffNum)) {
        cases = cases.filter(c => c.difficulty === diffNum);
      }
    }
    if (severity) {
      cases = cases.filter(c => c.severity === severity);
    }
    if (infectionType) {
      cases = cases.filter(c => c.infectionType === infectionType);
    }
    if (tier) {
      cases = cases.filter(c => c.tierRequired === tier);
    }
    if (tag) {
      cases = cases.filter(c => c.tags.includes(tag));
    }

    res.json({
      total: cases.length,
      cases: cases.map(c => ({
        id: c.id,
        title: c.title,
        severity: c.severity,
        infectionType: c.infectionType,
        difficulty: c.difficulty,
        tierRequired: c.tierRequired,
        tags: c.tags,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export function getCaseDetail(req: Request, res: Response, next: NextFunction): void {
  try {
    const caseId = req.params.id as string;
    const c = caseManager.getCaseById(caseId);
    if (!c) {
      res.status(404).json({ error: '病例未找到' });
      return;
    }
    res.json(c);
  } catch (err) {
    next(err);
  }
}

export function getCaseStats(req: Request, res: Response, next: NextFunction): void {
  try {
    const stats = caseManager.getStats();
    const tags = caseManager.getAllTags();
    const infectionTypes = caseManager.getAllInfectionTypes();
    const difficulties = caseManager.getAllDifficulties();
    const severities = caseManager.getAllSeverities();
    const tiers = caseManager.getAllTiers();

    res.json({ stats, tags, infectionTypes, difficulties, severities, tiers });
  } catch (err) {
    next(err);
  }
}

export function getRandomCases(req: Request, res: Response, next: NextFunction): void {
  try {
    const count = parseInt(req.query.count as string, 10) || 3;
    const difficulty = req.query.difficulty ? parseInt(req.query.difficulty as string, 10) : undefined;
    const filters: Record<string, number[]> = {};
    if (difficulty) filters.difficulty = [difficulty];

    const selected = caseManager.getRandomCases(Math.min(Math.max(count, 1), 22), filters as any);
    res.json({
      count: selected.length,
      cases: selected.map(c => ({
        id: c.id,
        title: c.title,
        severity: c.severity,
        infectionType: c.infectionType,
        difficulty: c.difficulty,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export function createCase(req: Request, res: Response, next: NextFunction): void {
  try {
    const caseData = req.body;
    const newCase = {
      id: `custom-${uuidv4().slice(0, 8)}`,
      ...caseData,
    };
    const saved = caseManager.addCase(newCase);
    res.status(201).json(saved);
  } catch (err) {
    next(err);
  }
}

export function updateCase(req: Request, res: Response, next: NextFunction): void {
  try {
    const caseId = req.params.id as string;
    const updates = req.body;
    const updated = caseManager.updateCase(caseId, updates);
    if (!updated) {
      res.status(404).json({ error: '病例未找到' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

export function deleteCase(req: Request, res: Response, next: NextFunction): void {
  try {
    const caseId = req.params.id as string;
    const deleted = caseManager.deleteCase(caseId);
    if (!deleted) {
      res.status(404).json({ error: '病例未找到' });
      return;
    }
    res.json({ message: '病例已删除' });
  } catch (err) {
    next(err);
  }
}
