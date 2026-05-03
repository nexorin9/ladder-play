import { describe, it, expect } from 'vitest';
import {
  FeedbackGenerator,
  generateExplanation,
  generateImprovementTips,
  generatePatientEducation,
} from '../../src/llm/feedback.js';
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
} from '../../src/llm/feedback-templates.js';
import {
  AntimicrobialTier,
  CaseSeverity,
  InfectionType,
  DoctorLevel,
  RuleResultVerdict,
  DrugCategory,
  ProfileStyle,
} from '../../src/shared/types.js';
import type { CaseScenario, Drug, GameAction, RuleResult, ErrorPattern } from '../../src/shared/types.js';

// ===== Test Data =====

const TEST_DRUG_AMOXICILLIN: Drug = {
  id: 'amoxicillin',
  name: '阿莫西林',
  nameEn: 'Amoxicillin',
  tier: AntimicrobialTier.NonRestricted,
  category: DrugCategory.Penicillin,
  spectrum: ['G+球菌', 'G-杆菌（部分）'],
  sideEffects: ['过敏反应', '胃肠道反应'],
  note: '口服吸收好；对肺炎链球菌有效',
  commonDosage: '0.5g tid po',
  outpatientAllowed: true,
};

const TEST_DRUG_MEROPENEM: Drug = {
  id: 'meropenem',
  name: '美罗培南',
  nameEn: 'Meropenem',
  tier: AntimicrobialTier.SpecialUse,
  category: DrugCategory.Carbapenem,
  spectrum: ['G+球菌', 'G-杆菌（包括ESBL株）', '厌氧菌', '铜绿假单胞菌'],
  sideEffects: ['胃肠道反应', '肝功能异常', '皮疹'],
  note: '中枢毒性低于亚胺培南；重症感染经验治疗首选',
  commonDosage: '1g q8h iv',
  outpatientAllowed: false,
};

const TEST_CASE: CaseScenario = {
  id: 'test-cap-001',
  title: '轻症社区获得性肺炎',
  description: '患者28岁女性，发热、咳嗽3天，体温38.2°C，咳少量白痰，无胸闷气促。既往体健，无药物过敏史。',
  severity: CaseSeverity.Mild,
  infectionType: InfectionType.CommunityAcquired,
  patientInfo: {
    age: 28,
    weight: 55,
    gender: 'female',
    allergies: [],
    underlyingConditions: [],
    organFunction: { liver: 'normal', renal: 'normal' },
    specialPopulation: [],
  },
  vitalSigns: {
    temperature: '38.2°C',
    heartRate: '88 bpm',
    bloodPressure: '115/75 mmHg',
    respiratoryRate: '18/min',
    oxygenSaturation: '97%',
  },
  labFindings: ['WBC 9.8×10^9/L', 'CRP 25 mg/L', '胸部CT示右肺下叶斑片状影'],
  correctDrugIds: ['amoxicillin', 'azithromycin'],
  acceptableAlternatives: ['cefuroxime', 'levofloxacin'],
  tierRequired: AntimicrobialTier.NonRestricted,
  commonMistakes: ['使用美罗培南（过度治疗）', '使用万古霉素（过度治疗）'],
  tags: ['肺炎', '社区获得', '经验治疗'],
  difficulty: 2,
};

const TEST_ACTION_PASS: GameAction = {
  selectedDrugIds: ['amoxicillin'],
  tier: AntimicrobialTier.NonRestricted,
  reasoning: '轻症CAP，阿莫西林覆盖常见病原体',
  bypassRequested: false,
};

const TEST_ACTION_FAIL: GameAction = {
  selectedDrugIds: ['meropenem'],
  tier: AntimicrobialTier.SpecialUse,
  reasoning: '',
  bypassRequested: false,
};

const ALL_PASS_RESULTS: RuleResult[] = [
  { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: RuleResultVerdict.Pass, score: 10, message: '轻度感染使用非限制使用级药品合理' },
  { ruleId: 'tier-access', ruleName: '处方权限', verdict: RuleResultVerdict.Pass, score: 10, message: '处方权限检查通过' },
  { ruleId: 'bypass', ruleName: '越级使用', verdict: RuleResultVerdict.NotApplicable, score: 0, message: '未申请越级使用，跳过检查' },
  { ruleId: 'combination', ruleName: '药物联用', verdict: RuleResultVerdict.NotApplicable, score: 0, message: '单药治疗，无联用问题' },
  { ruleId: 'spectrum-match', ruleName: '抗菌谱覆盖', verdict: RuleResultVerdict.Pass, score: 10, message: '所选药品可覆盖预期病原菌' },
  { ruleId: 'contraindication', ruleName: '禁忌检查', verdict: RuleResultVerdict.Pass, score: 10, message: '禁忌检查通过' },
];

const SOME_FAIL_RESULTS: RuleResult[] = [
  { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: RuleResultVerdict.Fail, score: 0, message: '轻度感染使用特殊使用级风险过高' },
  { ruleId: 'tier-access', ruleName: '处方权限', verdict: RuleResultVerdict.Fail, score: 0, message: '超出当前处方权限' },
  { ruleId: 'bypass', ruleName: '越级使用', verdict: RuleResultVerdict.NotApplicable, score: 0, message: '未申请越级使用，跳过检查' },
  { ruleId: 'combination', ruleName: '药物联用', verdict: RuleResultVerdict.NotApplicable, score: 0, message: '单药治疗，无联用问题' },
  { ruleId: 'spectrum-match', ruleName: '抗菌谱覆盖', verdict: RuleResultVerdict.Pass, score: 10, message: '抗菌谱覆盖' },
  { ruleId: 'contraindication', ruleName: '禁忌检查', verdict: RuleResultVerdict.Pass, score: 10, message: '禁忌检查通过' },
];

const TEST_ERROR_PATTERNS: ErrorPattern[] = [
  {
    pattern: 'tier-match: 轻度感染使用特殊使用级风险过高',
    frequency: 3,
    examples: ['轻度感染使用特殊使用级风险过高，可能过度治疗'],
    suggestion: '注意药品级别与病情严重程度的匹配',
  },
  {
    pattern: 'tier-access: 超出当前处方权限',
    frequency: 2,
    examples: ['美罗培南（特殊使用级需高级职称+会诊审批）'],
    suggestion: '确认你的处方权限范围，必要时请上级医师会诊',
  },
];

// ===== System Prompt Tests =====

describe('反馈系统提示词', () => {
  it('EXPLANATION_SYSTEM_PROMPT 应包含反馈解释要求', () => {
    expect(EXPLANATION_SYSTEM_PROMPT).toContain('反馈解释');
    expect(EXPLANATION_SYSTEM_PROMPT).toContain('规则');
    expect(EXPLANATION_SYSTEM_PROMPT).toContain('中文');
  });

  it('IMPROVEMENT_SYSTEM_PROMPT 应包含改进建议要求', () => {
    expect(IMPROVEMENT_SYSTEM_PROMPT).toContain('改进建议');
    expect(IMPROVEMENT_SYSTEM_PROMPT).toContain('2-3条');
  });

  it('PATIENT_EDUCATION_SYSTEM_PROMPT 应包含患者教育要求', () => {
    expect(PATIENT_EDUCATION_SYSTEM_PROMPT).toContain('患者');
    expect(PATIENT_EDUCATION_SYSTEM_PROMPT).toContain('通俗易懂');
  });
});

// ===== Prompt Builder Tests =====

describe('反馈提示构建器', () => {
  it('buildExplanationPrompt 应包含病例信息和规则结果', () => {
    const prompt = buildExplanationPrompt({
      caseScenario: TEST_CASE,
      action: TEST_ACTION_PASS,
      ruleResults: ALL_PASS_RESULTS,
    });

    expect(prompt).toContain(TEST_CASE.title);
    expect(prompt).toContain('阶梯匹配');
    expect(prompt).toContain('10分');
    expect(prompt).toContain('非限制使用级');
  });

  it('buildExplanationPrompt 应反映总体判定', () => {
    const passPrompt = buildExplanationPrompt({
      caseScenario: TEST_CASE,
      action: TEST_ACTION_PASS,
      ruleResults: ALL_PASS_RESULTS,
    });
    expect(passPrompt).toContain('全部通过');

    const failPrompt = buildExplanationPrompt({
      caseScenario: TEST_CASE,
      action: TEST_ACTION_FAIL,
      ruleResults: SOME_FAIL_RESULTS,
    });
    expect(failPrompt).toContain('存在问题');
  });

  it('buildExplanationPrompt 应包含患者信息', () => {
    const prompt = buildExplanationPrompt({
      caseScenario: TEST_CASE,
      action: TEST_ACTION_PASS,
      ruleResults: ALL_PASS_RESULTS,
    });

    expect(prompt).toContain('28岁');
    expect(prompt).toContain('女');
    expect(prompt).toContain('无');
  });

  it('buildImprovementTipPrompt 应包含错误模式信息', () => {
    const prompt = buildImprovementTipPrompt({
      errors: TEST_ERROR_PATTERNS.map((e) => ({
        pattern: e.pattern,
        frequency: e.frequency,
        examples: e.examples,
        suggestion: e.suggestion,
      })),
    });

    expect(prompt).toContain('tier-match');
    expect(prompt).toContain('出现次数: 3');
    expect(prompt).toContain('改进建议');
  });

  it('buildPatientEducationPrompt 应包含药品和患者信息', () => {
    const prompt = buildPatientEducationPrompt({
      drug: TEST_DRUG_AMOXICILLIN,
      caseScenario: TEST_CASE,
    });

    expect(prompt).toContain('阿莫西林');
    expect(prompt).toContain('非限制使用级');
    expect(prompt).toContain('28岁');
    expect(prompt).toContain('0.5g tid po');
  });
});

// ===== Fallback Template Tests =====

describe('回退模板（fallback templates）', () => {
  describe('fallbackExplanation', () => {
    it('perfect 应返回肯定反馈', () => {
      const text = fallbackExplanation({
        verdict: 'perfect',
        totalScore: 40,
        tierMatch: true,
        bypassUsed: false,
        ruleResults: ALL_PASS_RESULTS,
        correctDrugNames: ['阿莫西林'],
      });

      expect(text).toContain('完美');
      expect(text).toContain('40分');
    });

    it('poor 应返回问题反馈', () => {
      const text = fallbackExplanation({
        verdict: 'poor',
        totalScore: 20,
        tierMatch: false,
        bypassUsed: false,
        ruleResults: SOME_FAIL_RESULTS,
        correctDrugNames: ['阿莫西林', '阿奇霉素'],
      });

      expect(text).toContain('重大');
      expect(text).toContain('阶梯匹配');
      expect(text).toContain('推荐方案');
    });

    it('good 不包含推荐方案（无严重错误时）', () => {
      const resultsWithWarnings: RuleResult[] = ALL_PASS_RESULTS.map((r, i) =>
        i === 4 ? { ...r, verdict: RuleResultVerdict.Warning as const, score: 5 } : r,
      );
      const text = fallbackExplanation({
        verdict: 'good',
        totalScore: 35,
        tierMatch: true,
        bypassUsed: false,
        ruleResults: resultsWithWarnings,
        correctDrugNames: ['阿莫西林'],
      });

      expect(text).toContain('基本合理');
      expect(text).toContain('需要注意');
    });

    it('无关失败时也含关键改进点', () => {
      const text = fallbackExplanation({
        verdict: 'fair',
        totalScore: 20,
        tierMatch: false,
        bypassUsed: false,
        ruleResults: SOME_FAIL_RESULTS,
        correctDrugNames: ['阿莫西林'],
      });

      expect(text).toContain('关键改进点');
      expect(text).toContain('阶梯匹配');
      expect(text).toContain('处方权限');
    });
  });

  describe('fallbackImprovementTips', () => {
    it('无错误时应返回鼓励性建议', () => {
      const tips = fallbackImprovementTips({ errors: [] });
      expect(tips).toHaveLength(1);
      expect(tips[0]).toContain('继续保持');
    });

    it('有错误时应返回对应条数的建议', () => {
      const tips = fallbackImprovementTips({
        errors: TEST_ERROR_PATTERNS.map((e) => ({
          pattern: e.pattern,
          frequency: e.frequency,
          suggestion: e.suggestion,
        })),
      });

      expect(tips.length).toBeGreaterThanOrEqual(1);
      expect(tips.length).toBeLessThanOrEqual(3);
      expect(tips[0]).toContain('tier-match');
    });

    it('超过3个错误时只返回前3个', () => {
      const manyErrors = [
        ...TEST_ERROR_PATTERNS,
        ...TEST_ERROR_PATTERNS,
        ...TEST_ERROR_PATTERNS,
      ];
      const tips = fallbackImprovementTips({
        errors: manyErrors.map((e) => ({
          pattern: e.pattern,
          frequency: e.frequency,
          suggestion: e.suggestion,
        })),
      });

      expect(tips.length).toBeLessThanOrEqual(3);
    });
  });

  describe('fallbackPatientEducation', () => {
    it('应包含药品名称和用法说明', () => {
      const text = fallbackPatientEducation({
        drug: TEST_DRUG_AMOXICILLIN,
        patientInfo: {
          age: 28,
          gender: 'female',
          allergies: [],
          underlyingConditions: [],
        },
      });

      expect(text).toContain('阿莫西林');
      expect(text).toContain('Amoxicillin');
      expect(text).toContain('用法用量');
      expect(text).toContain('0.5g tid po');
      expect(text).toContain('遵医嘱');
    });

    it('有过敏史时应包含过敏提示', () => {
      const text = fallbackPatientEducation({
        drug: TEST_DRUG_AMOXICILLIN,
        patientInfo: {
          age: 45,
          gender: 'male',
          allergies: ['青霉素'],
          underlyingConditions: ['高血压'],
        },
      });

      expect(text).toContain('青霉素');
      expect(text).toContain('过敏提示');
      expect(text).toContain('过敏症状');
    });

    it('应包含不良反应表述', () => {
      const text = fallbackPatientEducation({
        drug: TEST_DRUG_MEROPENEM,
        patientInfo: {
          age: 60,
          gender: 'male',
          allergies: [],
          underlyingConditions: ['糖尿病'],
        },
      });

      expect(text).toContain('不良反应');
      expect(text).toContain('胃肠道反应');
    });

    it('应包含就医警示', () => {
      const text = fallbackPatientEducation({
        drug: TEST_DRUG_AMOXICILLIN,
        patientInfo: {
          age: 30,
          gender: 'female',
          allergies: [],
          underlyingConditions: [],
        },
      });

      expect(text).toContain('立即就医');
      expect(text).toContain('全程治疗');
      expect(text).toContain('不可自行增减');
    });
  });
});

// ===== FeedbackGenerator Class Tests (Fallback Mode) =====

describe('FeedbackGenerator（回退模式）', () => {
  const generator = new FeedbackGenerator();

  it('isAvailable 应返回 false（默认无 API Key）', () => {
    expect(generator.isAvailable()).toBe(false);
  });

  describe('generateExplanation（回退）', () => {
    it('全部通过时应返回完美解释', async () => {
      const result = await generator.generateExplanation(
        { caseScenario: TEST_CASE, action: TEST_ACTION_PASS, ruleResults: ALL_PASS_RESULTS },
        false, // force fallback
      );

      expect(result.source).toBe('fallback');
      expect(result.text).toContain('完美');
      expect(result.text).toContain('40');
    });

    it('存在失败时应返回问题解释', async () => {
      const result = await generator.generateExplanation(
        { caseScenario: TEST_CASE, action: TEST_ACTION_FAIL, ruleResults: SOME_FAIL_RESULTS },
        false,
      );

      expect(result.source).toBe('fallback');
      expect(result.text).toContain('问题');
      expect(result.text).toContain('阶梯匹配');
    });
  });

  describe('generateImprovementTips（回退）', () => {
    it('有错误模式时返回建议', async () => {
      const result = await generator.generateImprovementTips(TEST_ERROR_PATTERNS, false);

      expect(result.source).toBe('fallback');
      expect(result.items.length).toBeGreaterThanOrEqual(1);
      expect(result.items[0]).toBeDefined();
    });

    it('无错误时返回鼓励建议', async () => {
      const result = await generator.generateImprovementTips([], false);

      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toContain('继续保持');
    });
  });

  describe('generatePatientEducation（回退）', () => {
    it('应生成用药教育文案', async () => {
      const result = await generator.generatePatientEducation(
        { drug: TEST_DRUG_AMOXICILLIN, caseScenario: TEST_CASE },
        false,
      );

      expect(result.source).toBe('fallback');
      expect(result.text).toContain('阿莫西林');
      expect(result.text).toContain('用法用量');
      expect(result.text).toContain('遵医嘱');
    });

    it('应适应不同药品', async () => {
      const result = await generator.generatePatientEducation(
        { drug: TEST_DRUG_MEROPENEM, caseScenario: TEST_CASE },
        false,
      );

      expect(result.source).toBe('fallback');
      expect(result.text).toContain('美罗培南');
      expect(result.text).toContain('不良反应');
    });
  });
});

// ===== Convenience Functions (Default Instance) Tests =====

describe('便捷函数（默认实例）', () => {
  it('generateExplanation 便捷函数应工作', async () => {
    const result = await generateExplanation(TEST_CASE, TEST_ACTION_PASS, ALL_PASS_RESULTS, false);
    expect(result.source).toBe('fallback');
    expect(result.text.length).toBeGreaterThan(10);
  });

  it('generateImprovementTips 便捷函数应工作', async () => {
    const result = await generateImprovementTips(TEST_ERROR_PATTERNS, false);
    expect(result.source).toBe('fallback');
    expect(result.items.length).toBeGreaterThan(0);
  });

  it('generatePatientEducation 便捷函数应工作', async () => {
    const result = await generatePatientEducation(TEST_CASE, TEST_DRUG_AMOXICILLIN, false);
    expect(result.source).toBe('fallback');
    expect(result.text.length).toBeGreaterThan(10);
  });
});

// ===== Edge Cases =====

describe('边界情况', () => {
  const generator = new FeedbackGenerator();

  it('空规则结果应能生成回退解释', async () => {
    const result = await generator.generateExplanation(
      { caseScenario: TEST_CASE, action: TEST_ACTION_PASS, ruleResults: [] },
      false,
    );

    expect(result.source).toBe('fallback');
    expect(result.text.length).toBeGreaterThan(5);
    expect(result.text).toContain('完美');
  });

  it('单条失败规则应正确生成关键改进点', async () => {
    const singleFail: RuleResult[] = [
      { ruleId: 'contraindication', ruleName: '禁忌检查', verdict: RuleResultVerdict.Fail, score: 0, message: '存在用药禁忌', details: '患者青霉素过敏' },
    ];

    const result = await generator.generateExplanation(
      { caseScenario: TEST_CASE, action: TEST_ACTION_PASS, ruleResults: singleFail },
      false,
    );

    expect(result.text).toContain('禁忌检查');
    expect(result.text).toContain('患者青霉素过敏');
  });

  it('fallbackExplanation 含越级标记', async () => {
    const text = fallbackExplanation({
      verdict: 'fair',
      totalScore: 20,
      tierMatch: false,
      bypassUsed: true,
      ruleResults: SOME_FAIL_RESULTS,
      correctDrugNames: [],
    });

    expect(text).toContain('关键改进点');
  });

  it('fallbackImprovementTips 空错误时输出的建议不包含具体错误名', async () => {
    const tips = fallbackImprovementTips({ errors: [] });
    expect(tips[0]).not.toMatch(/tier-match|bypass|combination/);
  });

  it('buildExplanationPrompt 含越级申请时标记', () => {
    const actionWithBypass: GameAction = {
      ...TEST_ACTION_FAIL,
      bypassRequested: true,
      bypassReason: '紧急抢救',
    };

    const prompt = buildExplanationPrompt({
      caseScenario: TEST_CASE,
      action: actionWithBypass,
      ruleResults: SOME_FAIL_RESULTS,
    });

    expect(prompt).toContain('是');
  });
});
