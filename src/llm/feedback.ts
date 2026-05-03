/**
 * LLM 辅助反馈与解释生成器
 *
 * 提供三类 LLM 增强的反馈生成：
 * 1. generateExplanation - 基于病例、用户选择和规则结果生成自然语言解释
 * 2. generateImprovementTips - 基于错误模式生成个性化改进建议
 * 3. generatePatientEducation - 针对患者生成通俗易懂的用药教育文案
 *
 * 设计原则：
 * - LLM 反馈作为增强（丰富语言表达、提供更自然的解释）
 * - 规则引擎判定始终是核心事实来源（LLM 不得否定规则结果）
 * - LLM 不可用时自动降级到确定性回退模板
 *
 * 与 generator.ts 的关联：
 * - feedback.ts 专注于「反馈解释」的生成
 * - generator.ts 专注于「病例场景」的生成
 * - 两者共享 callLlm 函数和 LlmConfig
 */

import type { CaseScenario, Drug, GameAction, RuleResult, ErrorPattern } from '../shared/types.js';
import { RuleResultVerdict } from '../shared/types.js';
import { loadLlmConfig, isLlmAvailable, type LlmConfig } from './config.js';
import { callLlm } from './generator.js';
import {
  EXPLANATION_SYSTEM_PROMPT,
  IMPROVEMENT_SYSTEM_PROMPT,
  PATIENT_EDUCATION_SYSTEM_PROMPT,
  buildExplanationPrompt,
  buildImprovementTipPrompt,
  buildPatientEducationPrompt,
  fallbackExplanation,
  fallbackImprovementTips,
  fallbackPatientEducation,
  type ExplanationPromptParams,
  type ImprovementTipParams,
  type PatientEducationParams,
  type FallbackExplanationInput,
} from './feedback-templates.js';
import { getDrugById } from '../engine/classification.js';

// ===== Return Types =====

export interface FeedbackGenResult {
  text: string;
  source: 'llm' | 'fallback';
  error?: string;
}

export interface FeedbackGenMultiResult {
  items: string[];
  source: 'llm' | 'fallback';
  error?: string;
}

// ===== FeedbackGenerator Class =====

export class FeedbackGenerator {
  private config: LlmConfig;

  constructor(config?: LlmConfig) {
    this.config = config ?? loadLlmConfig();
  }

  /**
   * 是否可用（即 LLM 已配置）
   */
  isAvailable(): boolean {
    return isLlmAvailable(this.config);
  }

  // ===== 1. generateExplanation =====

  /**
   * 基于病例、用户选择和规则判定结果，生成自然语言解释。
   *
   * @param params 解释生成参数
   * @param useLlm 是否尝试 LLM（默认 true）
   * @returns 包含解释文本和来源标记
   */
  async generateExplanation(
    params: ExplanationPromptParams,
    useLlm = true,
  ): Promise<FeedbackGenResult> {
    const { caseScenario, action, ruleResults } = params;

    // 构建回退输入（同时也用于 LLM 成功时的结构化判断）
    const verdict = this.determineVerdict(ruleResults);
    const correctDrugs = caseScenario.correctDrugIds
      .map((id) => getDrugById(id))
      .filter((d): d is Drug => d !== undefined);
    const correctDrugNames = correctDrugs.map((d) => d.name);

    const fallbackInput: FallbackExplanationInput = {
      verdict,
      totalScore: ruleResults.reduce((sum, r) => sum + r.score, 0),
      tierMatch: ruleResults.some(
        (r) => r.ruleId === 'tier-match' && r.verdict === RuleResultVerdict.Pass,
      ),
      bypassUsed: action.bypassRequested,
      ruleResults,
      correctDrugNames,
    };

    // LLM 路径
    if (useLlm && this.isAvailable()) {
      try {
        const prompt = buildExplanationPrompt(params);
        const content = await callLlm(prompt, EXPLANATION_SYSTEM_PROMPT, this.config);
        if (content && content.length > 10) {
          return { text: content, source: 'llm' };
        }
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        // 降级到回退
        return { text: fallbackExplanation(fallbackInput), source: 'fallback', error };
      }
    }

    // 回退路径
    return { text: fallbackExplanation(fallbackInput), source: 'fallback' };
  }

  // ===== 2. generateImprovementTips =====

  /**
   * 基于错误模式生成个性化改进建议。
   *
   * @param errors 错误模式列表（from getSessionSummary 或 profiling）
   * @param useLlm 是否尝试 LLM（默认 true）
   * @returns 包含建议列表（字符串数组）和来源标记
   */
  async generateImprovementTips(
    errors: ErrorPattern[],
    useLlm = true,
  ): Promise<FeedbackGenMultiResult> {
    // 回退路径兜底
    const fallbackResult: FeedbackGenMultiResult = {
      items: fallbackImprovementTips({
        errors: errors.map((e) => ({
          pattern: e.pattern,
          frequency: e.frequency,
          suggestion: e.suggestion,
        })),
      }),
      source: 'fallback',
    };

    if (!useLlm || !this.isAvailable()) {
      return fallbackResult;
    }

    try {
      const prompt = buildImprovementTipPrompt({
        errors: errors.map((e) => ({
          pattern: e.pattern,
          frequency: e.frequency,
          examples: e.examples,
          suggestion: e.suggestion,
        })),
      });
      const content = await callLlm(prompt, IMPROVEMENT_SYSTEM_PROMPT, this.config);

      if (content && content.length > 10) {
        // 尝试按换行或编号拆分 LLM 输出为独立的建议
        const lines = content
          .split('\n')
          .map((l) => l.replace(/^\d+[\.\、\s]*/, '').trim())
          .filter((l) => l.length > 5 && !l.startsWith('【'));
        const tips = lines.length >= 1
          ? lines.slice(0, 4)
          : [content];

        return { items: tips, source: 'llm' };
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { ...fallbackResult, error };
    }

    return fallbackResult;
  }

  // ===== 3. generatePatientEducation =====

  /**
   * 针对特定患者和药品，生成通俗易懂的用药教育文案。
   *
   * @param params 患者教育参数（药品和病例信息）
   * @param useLlm 是否尝试 LLM（默认 true）
   * @returns 包含教育文案和来源标记
   */
  async generatePatientEducation(
    params: PatientEducationParams,
    useLlm = true,
  ): Promise<FeedbackGenResult> {
    const { drug, caseScenario } = params;

    const fallbackInput = {
      drug,
      patientInfo: {
        age: caseScenario.patientInfo.age,
        gender: caseScenario.patientInfo.gender,
        allergies: caseScenario.patientInfo.allergies,
        underlyingConditions: caseScenario.patientInfo.underlyingConditions,
      },
    };

    const fallbackResult: FeedbackGenResult = {
      text: fallbackPatientEducation(fallbackInput),
      source: 'fallback',
    };

    if (!useLlm || !this.isAvailable()) {
      return fallbackResult;
    }

    try {
      const prompt = buildPatientEducationPrompt(params);
      const content = await callLlm(prompt, PATIENT_EDUCATION_SYSTEM_PROMPT, this.config);

      if (content && content.length > 10) {
        return { text: content, source: 'llm' };
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { ...fallbackResult, error };
    }

    return fallbackResult;
  }

  // ===== Helper =====

  private determineVerdict(
    results: RuleResult[],
  ): 'perfect' | 'good' | 'fair' | 'poor' {
    const hasFail = results.some((r) => r.verdict === RuleResultVerdict.Fail);
    const hasWarning = results.some((r) => r.verdict === RuleResultVerdict.Warning);
    const allPass = results.every(
      (r) => r.verdict === RuleResultVerdict.Pass || r.verdict === RuleResultVerdict.NotApplicable,
    );

    if (allPass) return 'perfect';
    if (!hasFail) return 'good';
    if (hasFail && hasWarning) return 'fair';
    return 'poor';
  }
}

// ===== Convenience Functions =====

const defaultGenerator = new FeedbackGenerator();

/**
 * 快速生成解释（使用默认 FeedbackGenerator 实例）
 */
export async function generateExplanation(
  caseScenario: CaseScenario,
  action: GameAction,
  ruleResults: RuleResult[],
  useLlm?: boolean,
): Promise<FeedbackGenResult> {
  return defaultGenerator.generateExplanation({ caseScenario, action, ruleResults }, useLlm);
}

/**
 * 快速生成改进建议（使用默认 FeedbackGenerator 实例）
 */
export async function generateImprovementTips(
  errors: ErrorPattern[],
  useLlm?: boolean,
): Promise<FeedbackGenMultiResult> {
  return defaultGenerator.generateImprovementTips(errors, useLlm);
}

/**
 * 快速生成患者用药教育（使用默认 FeedbackGenerator 实例）
 */
export async function generatePatientEducation(
  caseScenario: CaseScenario,
  drug: Drug,
  useLlm?: boolean,
): Promise<FeedbackGenResult> {
  return defaultGenerator.generatePatientEducation({ drug, caseScenario }, useLlm);
}
