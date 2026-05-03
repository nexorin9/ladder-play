import { Request, Response, NextFunction } from 'express';
import { generateCases, generateCaseVariation, validateGeneratedCase, isLlmAvailable, loadLlmConfig } from '../../llm/index.js';
import { PRESET_CASES } from '../../cases/preset-cases.js';
import { AntimicrobialTier, CaseSeverity, InfectionType } from '../../shared/types.js';

/**
 * POST /api/llm/generate
 * 生成抗菌药物治疗病例场景
 *
 * Body:
 * - infectionType: InfectionType（必填）
 * - tierRequired: AntimicrobialTier（必填）
 * - difficulty: 1-5（必填）
 * - severity?: CaseSeverity（可选）
 * - specialPopulation?: string[]（可选）
 * - count?: number（生成数量，默认1）
 * - useLlm?: boolean（是否尝试LLM，默认true）
 */
export async function generateLlmCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { infectionType, tierRequired, difficulty, severity, specialPopulation, count, useLlm } = req.body;

    // 验证必填参数
    if (!infectionType) {
      res.status(400).json({ error: '缺少必填参数: infectionType', validValues: Object.values(InfectionType) });
      return;
    }
    if (!tierRequired) {
      res.status(400).json({ error: '缺少必填参数: tierRequired', validValues: Object.values(AntimicrobialTier) });
      return;
    }
    if (difficulty === undefined || difficulty < 1 || difficulty > 5) {
      res.status(400).json({ error: 'difficulty 必须为 1-5 之间的整数' });
      return;
    }

    // 验证参数合法性
    if (!Object.values(InfectionType).includes(infectionType)) {
      res.status(400).json({ error: '无效的 infectionType', validValues: Object.values(InfectionType) });
      return;
    }
    if (!Object.values(AntimicrobialTier).includes(tierRequired)) {
      res.status(400).json({ error: '无效的 tierRequired', validValues: Object.values(AntimicrobialTier) });
      return;
    }
    if (severity && !Object.values(CaseSeverity).includes(severity)) {
      res.status(400).json({ error: '无效的 severity', validValues: Object.values(CaseSeverity) });
      return;
    }

    const result = await generateCases({
      infectionType: infectionType as InfectionType,
      tierRequired: tierRequired as AntimicrobialTier,
      difficulty: difficulty as 1 | 2 | 3 | 4 | 5,
      severity: severity as CaseSeverity | undefined,
      specialPopulation: specialPopulation as string[] | undefined,
      count: Math.min(Math.max(count || 1, 1), 10),
      useLlm: useLlm !== false,
    });

    const llmAvailable = isLlmAvailable(loadLlmConfig());

    res.json({
      source: result.source,
      total: result.cases.length,
      cases: result.cases.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        severity: c.severity,
        infectionType: c.infectionType,
        difficulty: c.difficulty,
        tierRequired: c.tierRequired,
        tags: c.tags,
        correctDrugIds: c.correctDrugIds,
        acceptableAlternatives: c.acceptableAlternatives,
        commonMistakes: c.commonMistakes,
      })),
      llmAvailable,
      errors: result.errors,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/llm/generate-variation
 * 基于已有病例生成变体
 *
 * Body:
 * - baseCaseId: string（必填，已有病例的 ID）
 */
export async function generateVariation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { baseCaseId } = req.body;

    if (!baseCaseId) {
      res.status(400).json({ error: '缺少必填参数: baseCaseId' });
      return;
    }

    const result = await generateCaseVariation(baseCaseId, PRESET_CASES);

    res.json({
      source: result.source,
      total: result.cases.length,
      case: result.cases[0] ? {
        id: result.cases[0].id,
        title: result.cases[0].title,
        description: result.cases[0].description,
        severity: result.cases[0].severity,
        infectionType: result.cases[0].infectionType,
        difficulty: result.cases[0].difficulty,
        tierRequired: result.cases[0].tierRequired,
        tags: result.cases[0].tags,
      } : null,
      errors: result.errors,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/llm/validate
 * 验证自定义病例数据是否合法
 *
 * Body: CaseScenario（部分字段可选）
 */
export function validateCase(req: Request, res: Response, next: NextFunction): void {
  try {
    const caseData = req.body;
    const errors = validateGeneratedCase(caseData);

    if (errors.length > 0) {
      res.json({
        valid: false,
        errors,
      });
      return;
    }

    res.json({ valid: true, errors: [] });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/llm/status
 * 查看 LLM 模块配置状态（不暴露密钥）
 */
export function getLlmStatus(_req: Request, res: Response, next: NextFunction): void {
  try {
    const config = loadLlmConfig();
    res.json({
      available: isLlmAvailable(config),
      model: config.model,
      apiUrl: config.apiUrl.replace(/\/?$/, ''),
      temperature: config.temperature,
      maxTokens: config.maxTokens,
      timeoutMs: config.timeoutMs,
      // 不暴露 API Key
    });
  } catch (err) {
    next(err);
  }
}
