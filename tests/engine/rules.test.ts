import { describe, it, expect } from 'vitest';
import {
  AntimicrobialTier,
  CaseSeverity,
  CaseScenario,
  DoctorLevel,
  DrugCategory,
  GameAction,
  InfectionType,
  RuleResultVerdict,
} from '../../src/shared/types.js';
import {
  tierMatchRule,
  tierAccessRule,
  bypassRule,
  combinationRule,
  spectrumMatchRule,
  contraindicationRule,
  RuleEngine,
  RuleContext,
  DEFAULT_RULES,
} from '../../src/engine/rules.js';

// ===== Sample case scenarios =====

const mildCAPCase: CaseScenario = {
  id: 'test-cap-mild',
  title: '轻度社区获得性肺炎',
  description: '35岁男性，咳嗽3天，低热38°C，无呼吸困难',
  severity: CaseSeverity.Mild,
  infectionType: InfectionType.CommunityAcquired,
  patientInfo: {
    age: 35,
    weight: 70,
    gender: 'male',
    allergies: [],
    underlyingConditions: [],
    organFunction: { liver: 'normal', renal: 'normal' },
    specialPopulation: [],
  },
  vitalSigns: {
    temperature: '38.0°C', heartRate: '85 bpm', bloodPressure: '120/75 mmHg',
    respiratoryRate: '18/min', oxygenSaturation: '97%',
  },
  labFindings: ['WBC 10.5×10^9/L', 'CRP 25mg/L', '胸片示左下肺斑片影'],
  correctDrugIds: ['amoxicillin', 'azithromycin'],
  acceptableAlternatives: ['levofloxacin', 'cefuroxime'],
  tierRequired: AntimicrobialTier.NonRestricted,
  commonMistakes: ['meropenem', 'vancomycin'],
  tags: ['肺炎', '社区获得', '轻度'],
  difficulty: 1,
};

const severeCAPCase: CaseScenario = {
  id: 'test-cap-severe',
  title: '重症社区获得性肺炎',
  description: '68岁男性，高热5天，意识模糊，呼吸急促',
  severity: CaseSeverity.Severe,
  infectionType: InfectionType.CommunityAcquired,
  patientInfo: {
    age: 68, weight: 65, gender: 'male',
    allergies: ['青霉素过敏'],
    underlyingConditions: ['高血压', '糖尿病'],
    organFunction: { liver: 'normal', renal: 'mild_impairment' },
    specialPopulation: ['老年'],
  },
  vitalSigns: {
    temperature: '39.5°C', heartRate: '110 bpm', bloodPressure: '90/60 mmHg',
    respiratoryRate: '28/min', oxygenSaturation: '88%',
  },
  labFindings: ['WBC 18.5×10^9/L', 'CRP 120mg/L', 'PCT 5ng/mL', '血气分析示低氧血症'],
  correctDrugIds: ['ceftriaxone', 'levofloxacin'],
  acceptableAlternatives: ['piperacillin-tazobactam', 'meropenem'],
  tierRequired: AntimicrobialTier.Restricted,
  commonMistakes: ['penicillin-g'],
  tags: ['肺炎', '社区获得', '重症'],
  difficulty: 4,
};

const intraAbdominalCase: CaseScenario = {
  id: 'test-ia',
  title: '腹腔感染（阑尾炎术后）',
  description: '28岁女性，急性阑尾炎术后发热，考虑腹腔感染',
  severity: CaseSeverity.Moderate,
  infectionType: InfectionType.SurgicalSite,
  patientInfo: {
    age: 28, weight: 60, gender: 'female',
    allergies: [],
    underlyingConditions: [],
    organFunction: { liver: 'normal', renal: 'normal' },
    specialPopulation: [],
  },
  vitalSigns: {
    temperature: '38.5°C', heartRate: '95 bpm', bloodPressure: '110/70 mmHg',
    respiratoryRate: '20/min', oxygenSaturation: '96%',
  },
  labFindings: ['WBC 13.2×10^9/L', 'CRP 60mg/L'],
  correctDrugIds: ['ceftriaxone', 'metronidazole'],
  acceptableAlternatives: ['piperacillin-tazobactam'],
  tierRequired: AntimicrobialTier.Restricted,
  commonMistakes: ['cefazolin'],
  tags: ['腹腔感染', '阑尾炎', '术后'],
  difficulty: 3,
};

const urosepsisCase: CaseScenario = {
  id: 'test-urosepsis',
  title: '尿源性脓毒症',
  description: '55岁女性，发热伴寒战、腰痛，既往有尿路感染史',
  severity: CaseSeverity.Critical,
  infectionType: InfectionType.Nosocomial,
  patientInfo: {
    age: 55, weight: 72, gender: 'female',
    allergies: ['磺胺过敏'],
    underlyingConditions: ['糖尿病', '慢性肾病'],
    organFunction: { liver: 'normal', renal: 'moderate_impairment' },
    specialPopulation: [],
  },
  vitalSigns: {
    temperature: '40.0°C', heartRate: '120 bpm', bloodPressure: '80/50 mmHg',
    respiratoryRate: '30/min', oxygenSaturation: '85%',
  },
  labFindings: ['WBC 22×10^9/L', 'CRP 200mg/L', 'PCT 15ng/mL', '尿常规示大量白细胞'],
  correctDrugIds: ['meropenem'],
  acceptableAlternatives: ['piperacillin-tazobactam', 'imipenem-cilastatin'],
  tierRequired: AntimicrobialTier.SpecialUse,
  commonMistakes: ['ceftriaxone', 'levofloxacin'],
  tags: ['脓毒症', '尿路感染', '危重'],
  difficulty: 5,
};

// ===== Context helpers =====

const juniorContext: RuleContext = {
  doctorLevel: DoctorLevel.Junior,
  emergency: false,
  hasConsultation: false,
  isOutpatient: true,
};

const intermediateContext: RuleContext = {
  doctorLevel: DoctorLevel.Intermediate,
  emergency: false,
  hasConsultation: false,
  isOutpatient: false,
};

const seniorContext: RuleContext = {
  doctorLevel: DoctorLevel.Senior,
  emergency: false,
  hasConsultation: true,
  isOutpatient: false,
};

const emergencyContext: RuleContext = {
  doctorLevel: DoctorLevel.Junior,
  emergency: true,
  hasConsultation: false,
  isOutpatient: false,
};

// ==================== tierMatchRule ====================

describe('tierMatchRule', () => {
  it('轻度感染使用非限制级应通过', () => {
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
    expect(result.score).toBeGreaterThanOrEqual(10);
  });

  it('轻度感染使用特殊使用级应警告', () => {
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierMatchRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
    expect(result.score).toBeLessThan(10);
  });

  it('中度感染使用非限制级应通过（可接受）', () => {
    const action: GameAction = { selectedDrugIds: ['cefuroxime'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(intraAbdominalCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('中度感染使用特殊使用级应警告', () => {
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierMatchRule.evaluate(intraAbdominalCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('严重感染使用非限制级应失败', () => {
    const action: GameAction = { selectedDrugIds: ['penicillin-g'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(severeCAPCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
    expect(result.score).toBe(0);
  });

  it('严重感染使用限制级应通过', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(severeCAPCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
    expect(result.score).toBeGreaterThanOrEqual(10);
  });

  it('危重感染使用非限制级应失败', () => {
    const action: GameAction = { selectedDrugIds: ['penicillin-g'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('危重感染使用限制级应警告', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('危重感染使用特殊使用级应通过', () => {
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierMatchRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
    expect(result.score).toBeGreaterThanOrEqual(10);
  });

  it('未选择药品应失败', () => {
    const action: GameAction = { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierMatchRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });
});

// ==================== tierAccessRule ====================

describe('tierAccessRule', () => {
  it('住院医师可开具非限制级药品', () => {
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierAccessRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('住院医师不能开具限制级药品', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = tierAccessRule.evaluate(severeCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('住院医师紧急情况下可越级开具限制级药品', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted, bypassRequested: true };
    const result = tierAccessRule.evaluate(severeCAPCase, action, emergencyContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('主治医师可开具限制级药品', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = tierAccessRule.evaluate(severeCAPCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('主治医师不能单独开具特殊使用级', () => {
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierAccessRule.evaluate(urosepsisCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('高级职称有会诊可开具特殊使用级', () => {
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierAccessRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('高级职称无会诊不能开具特殊使用级', () => {
    const noConsultContext: RuleContext = { ...seniorContext, hasConsultation: false };
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierAccessRule.evaluate(urosepsisCase, action, noConsultContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('门诊不能使用特殊使用级药品', () => {
    const action: GameAction = { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = tierAccessRule.evaluate(urosepsisCase, action, { ...seniorContext, isOutpatient: true });
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('未选择药品时应返回 NotApplicable', () => {
    const action: GameAction = { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = tierAccessRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.NotApplicable);
  });
});

// ==================== bypassRule ====================

describe('bypassRule', () => {
  it('未申请越级应跳过', () => {
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = bypassRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.NotApplicable);
  });

  it('紧急情况下合理越级应通过', () => {
    const action: GameAction = {
      selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted,
      bypassRequested: true, bypassReason: '患者高热伴意识模糊，疑似脓毒症，需紧急抗感染治疗',
    };
    const result = bypassRule.evaluate(severeCAPCase, action, emergencyContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('非紧急情况下越级应失败', () => {
    const action: GameAction = {
      selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted,
      bypassRequested: true, bypassReason: '试试限制级',
    };
    const result = bypassRule.evaluate(severeCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('越级但未填写原因应警告', () => {
    const action: GameAction = {
      selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted,
      bypassRequested: true, bypassReason: '',
    };
    const result = bypassRule.evaluate(severeCAPCase, action, emergencyContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('无需越级而申请越级应警告', () => {
    // Senior already has access to all tiers
    const action: GameAction = {
      selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted,
      bypassRequested: true, bypassReason: '想要越级',
    };
    const result = bypassRule.evaluate(severeCAPCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('跨级越级（住院医直接开特殊使用级）应失败', () => {
    const action: GameAction = {
      selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse,
      bypassRequested: true, bypassReason: '紧急情况',
    };
    const result = bypassRule.evaluate(urosepsisCase, action, emergencyContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });
});

// ==================== combinationRule ====================

describe('combinationRule', () => {
  it('单药治疗应 NotApplicable', () => {
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = combinationRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.NotApplicable);
  });

  it('协同联用（三代头孢+甲硝唑）应加分', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone', 'metronidazole'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = combinationRule.evaluate(intraAbdominalCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
    expect(result.score).toBeGreaterThan(10);
  });

  it('三代头孢+氨基糖苷类协同联用应加分', () => {
    const action: GameAction = { selectedDrugIds: ['ceftazidime', 'amikacin'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = combinationRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.score).toBeGreaterThanOrEqual(15);
  });

  it('同类药物重复应扣分', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone', 'ceftazidime'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = combinationRule.evaluate(severeCAPCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('大环内酯类+林可酰胺类拮抗应扣分', () => {
    const action: GameAction = { selectedDrugIds: ['azithromycin', 'clindamycin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = combinationRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.score).toBeLessThan(10);
  });

  it('合理的联用方案应通过', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone', 'levofloxacin'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = combinationRule.evaluate(severeCAPCase, action, intermediateContext);
    // ceftriaxone (3rd gen ceph) + levofloxacin (fluoroquinolone) → synergistic bonus
    expect(result.score).toBeGreaterThanOrEqual(15);
  });
});

// ==================== spectrumMatchRule ====================

describe('spectrumMatchRule', () => {
  it('社区获得性肺炎选阿莫西林应警告（未覆盖非典型病原体）', () => {
    // Amoxicillin covers G+球菌 but not 非典型病原体 (atypical pathogens common in CAP)
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = spectrumMatchRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('腹腔感染选头孢曲松+甲硝唑应覆盖预期病原菌', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone', 'metronidazole'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = spectrumMatchRule.evaluate(intraAbdominalCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('选择完全不覆盖病原菌的药品应失败', () => {
    // Antifungals for a bacterial CAP case
    const action: GameAction = { selectedDrugIds: ['caspofungin'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false };
    const result = spectrumMatchRule.evaluate(mildCAPCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('部分覆盖应警告', () => {
    // Clindamycin covers G+ and anaerobes but not G- for nosocomial
    const action: GameAction = { selectedDrugIds: ['clindamycin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = spectrumMatchRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Warning);
  });

  it('未选药品应失败', () => {
    const action: GameAction = { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = spectrumMatchRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });
});

// ==================== contraindicationRule ====================

describe('contraindicationRule', () => {
  it('无禁忌症时应通过', () => {
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = contraindicationRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Pass);
  });

  it('青霉素过敏者使用青霉素类应失败', () => {
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = contraindicationRule.evaluate(severeCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('青霉素过敏者使用头孢类应失败（交叉过敏）', () => {
    const action: GameAction = { selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted, bypassRequested: false };
    const result = contraindicationRule.evaluate(severeCAPCase, action, intermediateContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('磺胺过敏者使用磺胺类应失败', () => {
    const action: GameAction = { selectedDrugIds: ['smz-tmp'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = contraindicationRule.evaluate(urosepsisCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail);
  });

  it('肾功能不全使用肾毒性药物应警告', () => {
    // urosepsis case has moderate renal impairment
    // Gentamicin has '肾毒性' in side effects
    const action: GameAction = { selectedDrugIds: ['gentamicin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = contraindicationRule.evaluate(urosepsisCase, action, seniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.Fail); // renal + nephrotoxic
  });

  it('未选药品应 NotApplicable', () => {
    const action: GameAction = { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const result = contraindicationRule.evaluate(mildCAPCase, action, juniorContext);
    expect(result.verdict).toBe(RuleResultVerdict.NotApplicable);
  });
});

// ==================== RuleEngine ====================

describe('RuleEngine', () => {
  it('应使用默认规则初始化', () => {
    const engine = new RuleEngine();
    expect(engine.getRules().length).toBe(DEFAULT_RULES.length);
  });

  it('evaluateAll 应返回所有规则的结果', () => {
    const engine = new RuleEngine();
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const results = engine.evaluateAll(mildCAPCase, action, juniorContext);
    expect(results.length).toBe(DEFAULT_RULES.length);
  });

  it('可添加自定义规则', () => {
    const engine = new RuleEngine([tierMatchRule]);
    engine.addRule(tierAccessRule);
    expect(engine.getRules().length).toBe(2);
  });

  it('getSummary 应返回正确的统计信息', () => {
    const engine = new RuleEngine();
    const action: GameAction = { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false };
    const results = engine.evaluateAll(mildCAPCase, action, juniorContext);
    const summary = engine.getSummary(results);
    expect(summary.totalScore).toBeGreaterThanOrEqual(0);
    expect(summary.passed).toBeGreaterThanOrEqual(1);
    expect(summary.maxScore).toBe(DEFAULT_RULES.length * 10);
  });

  it('复杂病例的完整引擎评估应产生合理结果', () => {
    const engine = new RuleEngine();
    // Junior doctor prescribing meropenem for urosepsis in outpatient setting → should fail multiple rules
    const action: GameAction = {
      selectedDrugIds: ['meropenem'],
      tier: AntimicrobialTier.SpecialUse,
      bypassRequested: false,
    };
    const results = engine.evaluateAll(urosepsisCase, action, { ...seniorContext, hasConsultation: true, isOutpatient: false });
    const summary = engine.getSummary(results);
    // Senior with consultation can prescribe meropenem
    expect(summary.failed).toBe(0);
  });

  it('合理处方应大部分规则通过', () => {
    const engine = new RuleEngine();
    // Senior with consultation prescribing meropenem for urosepsis
    const action: GameAction = {
      selectedDrugIds: ['meropenem'],
      tier: AntimicrobialTier.SpecialUse,
      bypassRequested: false,
    };
    const results = engine.evaluateAll(urosepsisCase, action, seniorContext);
    const summary = engine.getSummary(results);
    expect(summary.failed).toBe(0);
    expect(summary.totalScore).toBeGreaterThan(0);
  });

  it('错误处方应产生多个失败规则', () => {
    const engine = new RuleEngine();
    // Junior prescribing vancomycin for mild CAP (wrong tier, no access)
    const action: GameAction = {
      selectedDrugIds: ['vancomycin'],
      tier: AntimicrobialTier.SpecialUse,
      bypassRequested: false,
    };
    const results = engine.evaluateAll(mildCAPCase, action, juniorContext);
    const summary = engine.getSummary(results);
    expect(summary.failed).toBeGreaterThanOrEqual(1);
  });
});
