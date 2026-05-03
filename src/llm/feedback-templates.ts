/**
 * LLM 反馈与解释生成 - 提示模板与回退模板
 *
 * 本文件包含三类模板：
 * 1. LLM 系统提示词（用于生成自然语言解释）
 * 2. 提示构建函数（组装请求参数）
 * 3. 确定性回退模板（LLM 不可用时使用）
 */

import type { CaseScenario, Drug, GameAction, RuleResult } from '../shared/types.js';
import { RuleResultVerdict } from '../shared/types.js';
import { TIER_LABELS } from '../shared/constants.js';

// ===== 1. System Prompts =====

export const EXPLANATION_SYSTEM_PROMPT = `你是一位抗菌药物临床应用培训专家，负责向医师解释其用药选择的合理性。

根据提供的病例信息、医师的用药选择和规则判定结果，生成一段简明扼要的反馈解释。

要求：
1. 先给出总体评估（正确/基本正确/需改进/错误）
2. 针对每条未通过的规则给出具体问题说明
3. 引用具体的临床依据（级别管理、处方权限、抗菌谱覆盖、禁忌等）
4. 提出改进建议
5. **不要否定或绕过规则引擎的判定**，以规则结果为准
6. 语言专业、客观、有建设性
7. 用中文回答，300字以内`;

export const IMPROVEMENT_SYSTEM_PROMPT = `你是一位抗菌药物临床应用培训专家，负责根据医师的常见错误模式生成个性化改进建议。

根据提供的错误模式列表，生成2-3条具体的、可操作的改进建议。

要求：
1. 每条建议针对一类具体错误（如级别匹配、处方权限、联用等）
2. 建议须具体、可执行，包含明确的行动指引
3. 引用抗菌药物分级管理原则或临床指南依据
4. 语气鼓励、专业、建设性
5. 用中文回答，每条建议50-100字`;

export const PATIENT_EDUCATION_SYSTEM_PROMPT = `你是一位临床药师，负责向患者解释其将要使用的抗菌药物的基本信息和注意事项。

根据患者信息和药品信息，生成一段患者易于理解的教育文案。

要求：
1. 药品名称及主要作用（通俗语言，避免过多医学术语）
2. 常见的用法用量参考（遵医嘱为准）
3. 注意事项（如饮食禁忌、是否需要完成全程治疗）
4. 常见不良反应及处理
5. 出现哪些症状需要及时就医
6. 语言通俗易懂，语气亲切
7. 用中文回答，300字以内`;

// ===== 2. Prompt Builders =====

export interface ExplanationPromptParams {
  caseScenario: CaseScenario;
  action: GameAction;
  ruleResults: RuleResult[];
}

export function buildExplanationPrompt(params: ExplanationPromptParams): string {
  const { caseScenario, action, ruleResults } = params;
  const verdict = ruleResults.every(r => r.verdict === RuleResultVerdict.Pass || r.verdict === RuleResultVerdict.NotApplicable)
    ? '✅ 全部通过'
    : ruleResults.some(r => r.verdict === RuleResultVerdict.Fail)
      ? '❌ 存在问题'
      : '⚠️ 基本通过（有注意事项）';

  const parts: string[] = [
    `【总体判定】${verdict}`,
    '',
    `【病例信息】`,
    `标题: ${caseScenario.title}`,
    `严重度: ${caseScenario.severity}`,
    `感染类型: ${caseScenario.infectionType}`,
    `难度: ${caseScenario.difficulty}/5`,
    `患者: ${caseScenario.patientInfo.age}岁${caseScenario.patientInfo.gender === 'male' ? '男' : '女'}`,
    `过敏史: ${caseScenario.patientInfo.allergies.length > 0 ? caseScenario.patientInfo.allergies.join('、') : '无'}`,
    `基础病: ${caseScenario.patientInfo.underlyingConditions.length > 0 ? caseScenario.patientInfo.underlyingConditions.join('、') : '无'}`,
    `器官功能: 肝(${caseScenario.patientInfo.organFunction.liver}) 肾(${caseScenario.patientInfo.organFunction.renal})`,
    '',
    `【用户选择】`,
    `所选药品ID: ${action.selectedDrugIds.join(', ')}`,
    `药品级别: ${TIER_LABELS[action.tier]}`,
    `越级使用: ${action.bypassRequested ? '是' : '否'}`,
    action.reasoning ? `推理说明: ${action.reasoning}` : '',
    '',
    `【规则判定结果】`,
    ...ruleResults.map((r, i) => {
      const v = r.verdict === RuleResultVerdict.Pass ? '✓' : r.verdict === RuleResultVerdict.Fail ? '✗' : r.verdict === RuleResultVerdict.Warning ? '!' : '-';
      return `${i + 1}. ${v} ${r.ruleName}: ${r.message} (${r.score}分)`;
    }),
    '',
    `请基于以上信息，生成一段对医师的反馈解释（300字以内，中文）。`,
  ];

  return parts.filter(p => p !== '').join('\n');
}

export interface ImprovementTipParams {
  errors: Array<{
    pattern: string;
    frequency: number;
    examples: string[];
    suggestion: string;
  }>;
}

export function buildImprovementTipPrompt(params: ImprovementTipParams): string {
  const parts: string[] = [
    '以下是医师在抗菌药物处方练习中出现的错误模式，请据此生成个性化改进建议：',
    '',
    ...params.errors.map((e, i) =>
      `【错误${i + 1}】${e.pattern}
  出现次数: ${e.frequency}
  示例: ${e.examples.join('; ')}
  参考建议: ${e.suggestion}`
    ),
    '',
    '请生成2-3条个性化的改进建议（中文，每条50-100字）。',
  ];

  return parts.join('\n');
}

export interface PatientEducationParams {
  drug: Drug;
  caseScenario: CaseScenario;
}

export function buildPatientEducationPrompt(params: PatientEducationParams): string {
  const { drug, caseScenario } = params;

  return `请为以下患者生成用药教育文案：

【患者信息】
年龄: ${caseScenario.patientInfo.age}岁
性别: ${caseScenario.patientInfo.gender === 'male' ? '男' : '女'}
${caseScenario.patientInfo.allergies.length > 0 ? `过敏史: ${caseScenario.patientInfo.allergies.join('、')}` : '过敏史: 无'}
${caseScenario.patientInfo.underlyingConditions.length > 0 ? `基础病: ${caseScenario.patientInfo.underlyingConditions.join('、')}` : ''}
${caseScenario.patientInfo.specialPopulation.length > 0 ? `特殊人群: ${caseScenario.patientInfo.specialPopulation.join('、')}` : ''}

【药品信息】
药品名: ${drug.name}（${drug.nameEn}）
级别: ${TIER_LABELS[drug.tier]}
抗菌谱: ${drug.spectrum.join('、')}
常用剂量: ${drug.commonDosage}
注意事项: ${drug.note}
主要副作用: ${drug.sideEffects.join('、')}

请生成患者教育文案（300字以内，中文，通俗易懂）。`;
}

// ===== 3. Fallback Templates =====

export interface FallbackExplanationInput {
  verdict: 'perfect' | 'good' | 'fair' | 'poor';
  totalScore: number;
  tierMatch: boolean;
  bypassUsed: boolean;
  ruleResults: RuleResult[];
  correctDrugNames: string[];
}

export function fallbackExplanation(input: FallbackExplanationInput): string {
  const { verdict, totalScore, ruleResults } = input;
  const failedResults = ruleResults.filter(
    r => r.verdict === RuleResultVerdict.Fail || r.verdict === RuleResultVerdict.Warning,
  );

  let explanation = '';

  switch (verdict) {
    case 'perfect':
      explanation = '完美！你的用药选择完全符合抗菌药物临床应用指导原则。';
      break;
    case 'good':
      explanation = '基本合理，但存在一些需要注意的地方，请阅读以下反馈详情。';
      break;
    case 'fair':
      explanation = '用药方案存在一定问题，请仔细阅读每条规则反馈并改进。';
      break;
    case 'poor':
      explanation = '用药选择存在重大问题，建议重新学习相关指南。';
      break;
  }

  if (failedResults.length > 0) {
    explanation += '\n\n关键改进点：';
    for (const r of failedResults) {
      explanation += `\n• ${r.ruleName}：${r.message}`;
      if (r.details) {
        explanation += `（${r.details}）`;
      }
    }
  }

  if (input.correctDrugNames.length > 0 && failedResults.some(r => r.verdict === RuleResultVerdict.Fail)) {
    explanation += `\n\n推荐方案：可考虑使用 ${input.correctDrugNames.join('、')}。`;
  }

  explanation += `\n\n本轮得分：${totalScore}分`;
  return explanation;
}

export interface FallbackImprovementTipInput {
  errors: Array<{
    pattern: string;
    frequency: number;
    suggestion: string;
  }>;
}

export function fallbackImprovementTips(input: FallbackImprovementTipInput): string[] {
  if (input.errors.length === 0) {
    return ['继续保持！你的处方选择整体合理，注意日常积累即可。'];
  }

  return input.errors.slice(0, 3).map((e) => {
    return `【${e.pattern.split(':')[0] || '改进建议'}】${e.suggestion}`;
  });
}

export interface FallbackPatientEducationInput {
  drug: Drug;
  patientInfo: {
    age: number;
    gender: string;
    allergies: string[];
    underlyingConditions: string[];
  };
}

export function fallbackPatientEducation(input: FallbackPatientEducationInput): string {
  const { drug, patientInfo } = input;
  const parts: string[] = [];

  parts.push(`【${drug.name}（${drug.nameEn}）用药说明】`);
  parts.push('');
  parts.push(`${drug.name}是一种${drug.spectrum.join('、')}类抗菌药物，主要用于治疗敏感菌引起的感染。`);
  parts.push('');
  parts.push(`【用法用量】`);

  const dosageNote = drug.commonDosage ? `常规用法为 ${drug.commonDosage}。` : '';
  parts.push(`${dosageNote}请严格遵医嘱用药，不可自行增减剂量或停药。`);

  if (drug.sideEffects.length > 0) {
    parts.push('');
    parts.push('【常见不良反应】');
    parts.push(drug.sideEffects.join('、') + '。用药期间如出现不适，请及时告知医护人员。');
  }

  if (patientInfo.allergies.length > 0) {
    parts.push('');
    parts.push('【过敏提示】');
    parts.push(`您有${patientInfo.allergies.join('、')}过敏史，用药期间请密切观察是否出现皮疹、瘙痒、呼吸困难等过敏症状。`);
  }

  if (drug.note) {
    parts.push('');
    parts.push('【注意事项】');
    parts.push(drug.note);
  }

  parts.push('');
  parts.push('⚠️ 如出现以下情况请立即就医：严重皮疹/水疱、呼吸困难、面部/喉头水肿、严重腹泻、尿量明显减少。');
  parts.push('');
  parts.push('请完成全程治疗，不要因症状好转自行停药。');

  return parts.join('\n');
}
