import {
  AntimicrobialTier,
  CaseScenario,
  CaseSeverity,
  DoctorLevel,
  Drug,
  DrugCategory,
  GameAction,
  InfectionType,
  RuleResult,
  RuleResultVerdict,
} from '../shared/types.js';
import { canPrescribe, getDrugById, getDrugTier, isBypassAllowed } from './classification.js';

// ===== Rule Context =====

export interface RuleContext {
  doctorLevel: DoctorLevel;
  emergency: boolean;
  hasConsultation: boolean;
  isOutpatient: boolean;
}

// ===== Rule Definition =====

export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  evaluate: (caseScenario: CaseScenario, action: GameAction, context: RuleContext) => RuleResult;
}

// ===== Helpers =====

function getSelectedDrugs(action: GameAction): Drug[] {
  return action.selectedDrugIds
    .map((id) => getDrugById(id))
    .filter((d): d is Drug => d !== undefined);
}

function makeResult(
  ruleId: string,
  ruleName: string,
  verdict: RuleResultVerdict,
  score: number,
  message: string,
  details?: string,
): RuleResult {
  return { ruleId, ruleName, verdict, score, message, details };
}

// ===== Infection-to-pathogen mapping =====

const INFECTION_PATHOGENS: Record<InfectionType, string[]> = {
  [InfectionType.CommunityAcquired]: ['G+球菌', '非典型病原体'],
  [InfectionType.Nosocomial]: ['G-杆菌', 'G+球菌'],
  [InfectionType.SurgicalSite]: ['G+球菌', '厌氧菌'],
  [InfectionType.CatheterRelated]: ['G+球菌', 'G-杆菌'],
  [InfectionType.Aspiration]: ['厌氧菌', 'G-杆菌'],
  [InfectionType.Opportunistic]: ['真菌', 'G-杆菌'],
  [InfectionType.PostTraumatic]: ['G+球菌', '厌氧菌', 'G-杆菌'],
  [InfectionType.DeviceRelated]: ['G+球菌'],
};

// ===== Synergistic & antagonistic combination definitions =====

const SYNERGISTIC_COMBOS: Array<[DrugCategory, DrugCategory]> = [
  [DrugCategory.Penicillin, DrugCategory.Aminoglycoside],
  [DrugCategory.ThirdGenCephalosporin, DrugCategory.Aminoglycoside],
  [DrugCategory.FourthGenCephalosporin, DrugCategory.Aminoglycoside],
  [DrugCategory.Carbapenem, DrugCategory.Aminoglycoside],
  [DrugCategory.BLBLI, DrugCategory.Aminoglycoside],
  [DrugCategory.Nitroimidazole, DrugCategory.ThirdGenCephalosporin],
  [DrugCategory.Nitroimidazole, DrugCategory.Fluoroquinolone],
  [DrugCategory.Glycopeptide, DrugCategory.Carbapenem],
  [DrugCategory.Penicillin, DrugCategory.Fluoroquinolone],
  [DrugCategory.ThirdGenCephalosporin, DrugCategory.Fluoroquinolone],
];

const ANTAGONISTIC_COMBOS: Array<[DrugCategory, DrugCategory]> = [
  [DrugCategory.Macrolide, DrugCategory.Lincosamide],
];

// ===== Penicillin-related categories for allergy check =====

const PENICILLIN_RELATED: DrugCategory[] = [
  DrugCategory.Penicillin,
  DrugCategory.FirstGenCephalosporin,
  DrugCategory.SecondGenCephalosporin,
  DrugCategory.ThirdGenCephalosporin,
  DrugCategory.FourthGenCephalosporin,
  DrugCategory.Carbapenem,
  DrugCategory.BLBLI,
];

// ===== 1. tierMatchRule: 药品级别与病情严重程度匹配 =====

export const tierMatchRule: RuleDefinition = {
  id: 'tier-match',
  name: '阶梯匹配',
  description: '所选药品的级别是否与患者病情严重程度匹配',
  evaluate: (caseScenario: CaseScenario, action: GameAction): RuleResult => {
    const selectedDrugs = getSelectedDrugs(action);
    if (selectedDrugs.length === 0) {
      return makeResult(
        'tier-match', '阶梯匹配', RuleResultVerdict.Fail, 0,
        '未选择任何药品',
      );
    }

    const highestTier = selectedDrugs.reduce(
      (max, d) => {
        const order = [AntimicrobialTier.NonRestricted, AntimicrobialTier.Restricted, AntimicrobialTier.SpecialUse];
        return order.indexOf(d.tier) > order.indexOf(max) ? d.tier : max;
      },
      AntimicrobialTier.NonRestricted,
    );

    const severity = caseScenario.severity;

    if (severity === CaseSeverity.Mild) {
      if (highestTier === AntimicrobialTier.NonRestricted) {
        return makeResult(
          'tier-match', '阶梯匹配', RuleResultVerdict.Pass, 10,
          '轻度感染使用非限制使用级药品合理',
        );
      }
      return makeResult(
        'tier-match', '阶梯匹配', RuleResultVerdict.Warning, 5,
        '轻度感染使用较高级别药品可能过度治疗，建议优先选用非限制使用级',
      );
    }

    if (severity === CaseSeverity.Moderate) {
      if (highestTier === AntimicrobialTier.SpecialUse) {
        return makeResult(
          'tier-match', '阶梯匹配', RuleResultVerdict.Warning, 5,
          '中度感染直接使用特殊使用级可能过度，建议先尝试限制使用级',
        );
      }
      return makeResult(
        'tier-match', '阶梯匹配', RuleResultVerdict.Pass, 10,
        '药品级别与中度感染匹配',
      );
    }

    if (severity === CaseSeverity.Severe) {
      if (highestTier === AntimicrobialTier.NonRestricted) {
        return makeResult(
          'tier-match', '阶梯匹配', RuleResultVerdict.Fail, 0,
          '严重感染使用非限制使用级药品风险过高，抗菌谱和抗菌强度可能不足',
        );
      }
      return makeResult(
        'tier-match', '阶梯匹配', RuleResultVerdict.Pass, 10,
        '药品级别适用于严重感染',
      );
    }

    // Critical
    if (highestTier === AntimicrobialTier.NonRestricted) {
      return makeResult(
        'tier-match', '阶梯匹配', RuleResultVerdict.Fail, 0,
        '危重感染不应使用非限制使用级药品',
      );
    }
    if (highestTier === AntimicrobialTier.Restricted) {
      return makeResult(
        'tier-match', '阶梯匹配', RuleResultVerdict.Warning, 5,
        '危重感染建议使用特殊使用级药品以获得更广抗菌谱',
      );
    }
    return makeResult(
      'tier-match', '阶梯匹配', RuleResultVerdict.Pass, 10,
      '特殊使用级药品适用于危重感染',
    );
  },
};

// ===== 2. tierAccessRule: 医生处方权检查 =====

export const tierAccessRule: RuleDefinition = {
  id: 'tier-access',
  name: '处方权限',
  description: '医生职称级别是否满足所选药品的处方权要求',
  evaluate: (caseScenario: CaseScenario, action: GameAction, context: RuleContext): RuleResult => {
    const selectedDrugs = getSelectedDrugs(action);
    if (selectedDrugs.length === 0) {
      return makeResult(
        'tier-access', '处方权限', RuleResultVerdict.NotApplicable, 0,
        '未选择药品，跳过处方权检查',
      );
    }

    const violations: string[] = [];

    for (const drug of selectedDrugs) {
      // Special use requires consultation for Senior
      if (drug.tier === AntimicrobialTier.SpecialUse) {
        if (context.doctorLevel !== DoctorLevel.Senior || !context.hasConsultation) {
          violations.push(`${drug.name}（特殊使用级需高级职称+会诊审批）`);
          continue;
        }
      }

      const canNormally = canPrescribe(context.doctorLevel, drug.tier);

      if (!canNormally) {
        // Check if bypass is justified
        if (isBypassAllowed(context.doctorLevel, drug.tier, context.emergency)) {
          continue; // OK: emergency bypass
        }

        violations.push(`${drug.name}（${drug.tier}）`);
      }

      // Check outpatient restriction
      if (context.isOutpatient && drug.tier === AntimicrobialTier.SpecialUse) {
        violations.push(`${drug.name}（特殊使用级禁止门诊使用）`);
      }
    }

    if (violations.length > 0) {
      return makeResult(
        'tier-access', '处方权限', RuleResultVerdict.Fail, 0,
        `以下药品超出当前处方权限：${violations.join('、')}`,
        `医生级别: ${context.doctorLevel}，越级模式: ${context.emergency ? '紧急' : '常规'}`,
      );
    }

    return makeResult(
      'tier-access', '处方权限', RuleResultVerdict.Pass, 10,
      '处方权限检查通过',
    );
  },
};

// ===== 3. bypassRule: 越级使用合理性检查 =====

export const bypassRule: RuleDefinition = {
  id: 'bypass',
  name: '越级使用',
  description: '越级使用抗菌药物是否符合法规要求',
  evaluate: (caseScenario: CaseScenario, action: GameAction, context: RuleContext): RuleResult => {
    if (!action.bypassRequested) {
      return makeResult(
        'bypass', '越级使用', RuleResultVerdict.NotApplicable, 0,
        '未申请越级使用，跳过检查',
      );
    }

    const selectedDrugs = getSelectedDrugs(action);
    const bypassNeeded = selectedDrugs.some((drug) => {
      return !canPrescribe(context.doctorLevel, drug.tier) && drug.tier !== AntimicrobialTier.NonRestricted;
    });

    if (!bypassNeeded) {
      return makeResult(
        'bypass', '越级使用', RuleResultVerdict.Warning, 5,
        '申请了越级使用但所选药品未超出处方权限，无需越级',
      );
    }

    // Check emergency condition
    if (!context.emergency) {
      return makeResult(
        'bypass', '越级使用', RuleResultVerdict.Fail, 0,
        '越级使用仅在紧急抢救情况下允许（严重感染、脓毒症等）。非紧急情况不得越级使用抗菌药物',
        '法规依据：《抗菌药物临床应用管理办法》第二十七条',
      );
    }

    // Check if bypass is structurally allowed
    const anyInvalid = selectedDrugs.some((drug) => {
      return !canPrescribe(context.doctorLevel, drug.tier) &&
        !isBypassAllowed(context.doctorLevel, drug.tier, true);
    });

    if (anyInvalid) {
      return makeResult(
        'bypass', '越级使用', RuleResultVerdict.Fail, 0,
        '越级使用只能升一级（非限制→限制，或限制→特殊使用），不能跨级越级',
      );
    }

    if (!action.bypassReason || action.bypassReason.trim().length < 5) {
      return makeResult(
        'bypass', '越级使用', RuleResultVerdict.Warning, 5,
        '越级使用通过，但建议填写越级原因（24h内需补办审批手续）',
        '法规要求：越级使用限1天用量，24小时内补办越级使用审批手续',
      );
    }

    return makeResult(
      'bypass', '越级使用', RuleResultVerdict.Pass, 10,
      '越级使用合规（紧急情况、合理越级、有原因说明），请注意24h内补办手续',
    );
  },
};

// ===== 4. combinationRule: 药物联用合理性 =====

export const combinationRule: RuleDefinition = {
  id: 'combination',
  name: '药物联用',
  description: '多种抗菌药物联用是否合理（协同/拮抗/重复）',
  evaluate: (caseScenario: CaseScenario, action: GameAction): RuleResult => {
    const selectedDrugs = getSelectedDrugs(action);
    if (selectedDrugs.length <= 1) {
      return makeResult(
        'combination', '药物联用', RuleResultVerdict.NotApplicable, 0,
        '单药治疗，无联用问题',
      );
    }

    const categories = selectedDrugs.map((d) => d.category);
    const details: string[] = [];
    let totalBonus = 0;
    let totalPenalty = 0;

    // Check same-category duplicates
    const categoryCounts = new Map<DrugCategory, number>();
    for (const cat of categories) {
      categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
    }
    for (const [cat, count] of categoryCounts) {
      if (count > 1) {
        totalPenalty += 5;
        details.push(`同类药物重复（${cat} ×${count}），可能增加不良反应风险而无额外获益`);
      }
    }

    // Check synergistic combinations
    for (const [a, b] of SYNERGISTIC_COMBOS) {
      if (categories.includes(a) && categories.includes(b)) {
        totalBonus += 10;
        details.push(`协同联用（${a} + ${b}），增强抗菌效果`);
      }
    }

    // Check antagonistic combinations
    for (const [a, b] of ANTAGONISTIC_COMBOS) {
      if (categories.includes(a) && categories.includes(b)) {
        totalPenalty += 10;
        details.push(`拮抗联用（${a} + ${b}），可能降低抗菌效果`);
      }
    }

    // Check redundant spectrum coverage
    const allSpectra = new Set(selectedDrugs.flatMap((d) => d.spectrum));
    const coverageCount = selectedDrugs.filter((d) =>
      d.spectrum.some((s) => s === 'G+球菌' || s === 'G-杆菌'),
    ).length;
    if (coverageCount > 2) {
      totalPenalty += 3;
      details.push('多种药品覆盖相同菌谱（G+球菌/G-杆菌），可能存在过度覆盖');
    }

    const netScore = 10 + totalBonus - totalPenalty;
    const verdict =
      totalPenalty > totalBonus
        ? RuleResultVerdict.Warning
        : totalBonus > 0
          ? RuleResultVerdict.Pass
          : RuleResultVerdict.Pass;

    return makeResult(
      'combination', '药物联用', verdict, Math.max(0, netScore),
      details.length > 0 ? details.join('；') : '联用方案合理，无明显问题',
    );
  },
};

// ===== 5. spectrumMatchRule: 抗菌谱覆盖 =====

export const spectrumMatchRule: RuleDefinition = {
  id: 'spectrum-match',
  name: '抗菌谱覆盖',
  description: '所选药品的抗菌谱是否能覆盖感染部位可能的病原菌',
  evaluate: (caseScenario: CaseScenario, action: GameAction): RuleResult => {
    const selectedDrugs = getSelectedDrugs(action);
    if (selectedDrugs.length === 0) {
      return makeResult(
        'spectrum-match', '抗菌谱覆盖', RuleResultVerdict.Fail, 0,
        '未选择药品，无法覆盖病原菌',
      );
    }

    const expectedPathogens = INFECTION_PATHOGENS[caseScenario.infectionType];
    if (!expectedPathogens || expectedPathogens.length === 0) {
      return makeResult(
        'spectrum-match', '抗菌谱覆盖', RuleResultVerdict.NotApplicable, 0,
        '无法确定感染类型的预期病原菌谱',
      );
    }

    const coveredSpectra = new Set(selectedDrugs.flatMap((d) => d.spectrum));
    const uncovered: string[] = [];

    for (const pathogen of expectedPathogens) {
      let isCovered = false;
      // Check across all selected drugs' spectra
      for (const drug of selectedDrugs) {
        if (drug.spectrum.some((s) => s.includes(pathogen) || pathogen.includes(s))) {
          isCovered = true;
          break;
        }
      }
      if (!isCovered) {
        uncovered.push(pathogen);
      }
    }

    if (uncovered.length === expectedPathogens.length) {
      return makeResult(
        'spectrum-match', '抗菌谱覆盖', RuleResultVerdict.Fail, 0,
        `所选药品均不能覆盖预期病原菌（${uncovered.join('、')}）`,
      );
    }

    if (uncovered.length > 0) {
      return makeResult(
        'spectrum-match', '抗菌谱覆盖', RuleResultVerdict.Warning, 5,
        `部分病原菌未被覆盖：${uncovered.join('、')}。建议联合用药或更换抗菌谱更广的药品`,
      );
    }

    return makeResult(
      'spectrum-match', '抗菌谱覆盖', RuleResultVerdict.Pass, 10,
      `所选药品可覆盖预期病原菌（${expectedPathogens.join('、')}）`,
    );
  },
};

// ===== 6. contraindicationRule: 禁忌症检查 =====

export const contraindicationRule: RuleDefinition = {
  id: 'contraindication',
  name: '禁忌检查',
  description: '患者过敏史、基础病、器官功能与药品禁忌的匹配检查',
  evaluate: (caseScenario: CaseScenario, action: GameAction): RuleResult => {
    const selectedDrugs = getSelectedDrugs(action);
    if (selectedDrugs.length === 0) {
      return makeResult(
        'contraindication', '禁忌检查', RuleResultVerdict.NotApplicable, 0,
        '未选择药品，跳过禁忌检查',
      );
    }

    const patient = caseScenario.patientInfo;
    const issues: string[] = [];
    let hasFail = false;

    for (const drug of selectedDrugs) {
      // Check allergies
      for (const allergy of patient.allergies) {
        if (allergy.includes('青霉素') || allergy.includes('青霉素类')) {
          if (PENICILLIN_RELATED.includes(drug.category)) {
            issues.push(`${drug.name}：患者有${allergy}，属于青霉素相关药品，禁用`);
            hasFail = true;
          }
        }
        if (allergy.includes('头孢') && drug.category.toString().includes('cephalosporin')) {
          issues.push(`${drug.name}：患者有${allergy}，属于头孢菌素类，慎用`);
          hasFail = true;
        }
        if (allergy.includes('磺胺') && drug.category === DrugCategory.Sulfonamide) {
          issues.push(`${drug.name}：患者有${allergy}，禁用磺胺类`);
          hasFail = true;
        }
        // Check if drug name appears in allergy list
        if (drug.name.includes(allergy.replace('过敏', '').trim())) {
          issues.push(`${drug.name}：患者有${allergy}，可能存在交叉过敏风险`);
          hasFail = true;
        }
      }

      // Check renal impairment vs nephrotoxic drugs
      const isRenalImpairment =
        patient.organFunction.renal === 'moderate_impairment' ||
        patient.organFunction.renal === 'severe_impairment';
      if (isRenalImpairment) {
        const nephroToxicKeywords = ['肾毒性', '需监测血药浓度', '肾功能'];
        for (const se of drug.sideEffects) {
          if (nephroToxicKeywords.some((kw) => se.includes(kw))) {
            issues.push(`${drug.name}：患者肾功能${patient.organFunction.renal}，${se}，需调整剂量或避免使用`);
            if (se.includes('肾毒性')) {
              hasFail = true;
            }
          }
        }
      }

      // Check liver impairment vs hepatotoxic drugs
      const isLiverImpairment =
        patient.organFunction.liver === 'moderate_impairment' ||
        patient.organFunction.liver === 'severe_impairment';
      if (isLiverImpairment) {
        for (const se of drug.sideEffects) {
          if (se.includes('肝功能异常') || se.includes('肝')) {
            issues.push(`${drug.name}：患者肝功能${patient.organFunction.liver}，${se}，需谨慎使用或调整剂量`);
          }
        }
      }

      // Check special population
      if (patient.specialPopulation.includes('儿童') || patient.specialPopulation.includes('婴儿')) {
        if (drug.category === DrugCategory.Fluoroquinolone) {
          issues.push(`${drug.name}：喹诺酮类禁用于<18岁患者`);
          hasFail = true;
        }
        if (drug.category === DrugCategory.Tetracycline) {
          issues.push(`${drug.name}：四环素类禁用于<8岁儿童`);
          hasFail = true;
        }
        if (drug.category === DrugCategory.Aminoglycoside) {
          issues.push(`${drug.name}：氨基糖苷类在儿童中需谨慎使用，监测血药浓度`);
        }
      }

      if (patient.specialPopulation.includes('孕妇') || patient.specialPopulation.includes('妊娠')) {
        if (drug.category === DrugCategory.Fluoroquinolone) {
          issues.push(`${drug.name}：喹诺酮类避免用于妊娠期`);
          hasFail = true;
        }
        if (drug.category === DrugCategory.Tetracycline) {
          issues.push(`${drug.name}：四环素类避免用于妊娠期`);
          hasFail = true;
        }
        if (drug.category === DrugCategory.Aminoglycoside) {
          issues.push(`${drug.name}：氨基糖苷类妊娠期慎用（可能通过胎盘）`);
        }
      }
    }

    if (issues.length === 0) {
      return makeResult(
        'contraindication', '禁忌检查', RuleResultVerdict.Pass, 10,
        '禁忌检查通过，所选药品与患者情况匹配',
      );
    }

    if (hasFail) {
      return makeResult(
        'contraindication', '禁忌检查', RuleResultVerdict.Fail, 0,
        `存在用药禁忌：${issues.join('；')}`,
      );
    }

    return makeResult(
      'contraindication', '禁忌检查', RuleResultVerdict.Warning, 5,
      `存在注意事项：${issues.join('；')}。请结合临床判断是否使用`,
    );
  },
};

// ===== Default Rules =====

export const DEFAULT_RULES: RuleDefinition[] = [
  tierMatchRule,
  tierAccessRule,
  bypassRule,
  combinationRule,
  spectrumMatchRule,
  contraindicationRule,
];

// ===== Rule Engine =====

export class RuleEngine {
  private rules: RuleDefinition[];

  constructor(rules: RuleDefinition[] = DEFAULT_RULES) {
    this.rules = rules;
  }

  /**
   * 批量运行所有规则并返回 RuleResult[]
   */
  evaluateAll(
    caseScenario: CaseScenario,
    action: GameAction,
    context: RuleContext,
  ): RuleResult[] {
    return this.rules.map((rule) => rule.evaluate(caseScenario, action, context));
  }

  /**
   * 获取规则列表
   */
  getRules(): RuleDefinition[] {
    return [...this.rules];
  }

  /**
   * 添加自定义规则
   */
  addRule(rule: RuleDefinition): void {
    this.rules.push(rule);
  }

  /**
   * 根据规则 ID 获取汇总结果
   */
  getSummary(results: RuleResult[]): {
    totalScore: number;
    maxScore: number;
    passed: number;
    failed: number;
    warnings: number;
  } {
    let totalScore = 0;
    let passed = 0;
    let failed = 0;
    let warnings = 0;

    for (const r of results) {
      totalScore += r.score;
      if (r.verdict === RuleResultVerdict.Pass) passed++;
      else if (r.verdict === RuleResultVerdict.Fail) failed++;
      else if (r.verdict === RuleResultVerdict.Warning) warnings++;
    }

    return {
      totalScore,
      maxScore: this.rules.length * 10,
      passed,
      failed,
      warnings,
    };
  }
}
