import {
  AntimicrobialTier,
  CaseScenario,
  CaseSeverity,
  Drug,
  GameSession,
  RuleResult,
  RuleResultVerdict,
  ScoreBreakdown,
} from '../shared/types.js';

// ===== Score Configuration =====

export interface ScoreConfig {
  /** 基础分（单条规则满分） */
  basePoints: number;
  /** 阶梯匹配奖励分 */
  tierMatchBonus: number;
  /** 越级扣分基数 */
  bypassPenalty: number;
  /** 降阶梯奖励分 */
  deescalationReward: number;
  /** 合理联用加分 */
  synergyBonus: number;
  /** 不合理联用扣分 */
  antagonismPenalty: number;
  /** 同类重复扣分 */
  duplicatePenalty: number;
  /** 回合数奖励（完成整个疗程的奖励倍数） */
  completionMultiplier: number;
  /** 准确率门槛：高于此值的额外奖励系数 */
  accuracyThreshold: number;
  /** 额外奖励系数 */
  accuracyBonusMultiplier: number;
}

export const DEFAULT_SCORE_CONFIG: ScoreConfig = {
  basePoints: 10,
  tierMatchBonus: 5,
  bypassPenalty: 8,
  deescalationReward: 5,
  synergyBonus: 5,
  antagonismPenalty: 5,
  duplicatePenalty: 5,
  completionMultiplier: 1.05,
  accuracyThreshold: 0.8,
  accuracyBonusMultiplier: 1.1,
};

// ===== Tier Matching Weights =====

/**
 * 病情严重度对应的推荐药品级别矩阵
 * 矩阵值：[推荐级, 可接受级]
 * 轻症 → 非限制级  中症 → 非限制/限制  重症 → 限制级  危重 → 限制/特殊
 */
const SEVERITY_TIER_MAP: Record<CaseSeverity, AntimicrobialTier[]> = {
  [CaseSeverity.Mild]: [AntimicrobialTier.NonRestricted],
  [CaseSeverity.Moderate]: [AntimicrobialTier.NonRestricted, AntimicrobialTier.Restricted],
  [CaseSeverity.Severe]: [AntimicrobialTier.Restricted],
  [CaseSeverity.Critical]: [AntimicrobialTier.Restricted, AntimicrobialTier.SpecialUse],
};

/**
 * 药品级别数值映射（用于计算级差）
 */
function tierToLevel(tier: AntimicrobialTier): number {
  switch (tier) {
    case AntimicrobialTier.NonRestricted: return 1;
    case AntimicrobialTier.Restricted: return 2;
    case AntimicrobialTier.SpecialUse: return 3;
  }
}

// ===== Combination Helpers =====

interface CombinationRule {
  drugIds: string[];
  type: 'synergy' | 'antagonism';
  description: string;
}

/**
 * 预定义的协同/拮抗组合规则
 */
const COMBINATION_RULES: CombinationRule[] = [
  // 协同组合
  { drugIds: ['penicillin-g', 'gentamicin'], type: 'synergy', description: '青霉素+庆大霉素：肠球菌心内膜炎协同' },
  { drugIds: ['ceftriaxone', 'metronidazole'], type: 'synergy', description: '头孢曲松+甲硝唑：腹腔感染协同' },
  { drugIds: ['cefoperazone-sulbactam', 'metronidazole'], type: 'synergy', description: '头孢哌酮舒巴坦+甲硝唑：腹腔感染协同' },
  { drugIds: ['vancomycin', 'gentamicin'], type: 'synergy', description: '万古霉素+庆大霉素：MRSA 重症协同' },
  { drugIds: ['piperacillin-tazobactam', 'ciprofloxacin'], type: 'synergy', description: '哌拉西林他唑巴坦+环丙沙星：重症感染协同' },
  { drugIds: ['ceftazidime', 'amikacin'], type: 'synergy', description: '头孢他啶+阿米卡星：铜绿假单胞菌协同' },
  { drugIds: ['cefepime', 'metronidazole'], type: 'synergy', description: '头孢吡肟+甲硝唑：腹腔+革兰阴性协同' },
  { drugIds: ['meropenem', 'ciprofloxacin'], type: 'synergy', description: '美罗培南+环丙沙星：重症/耐药菌协同' },
  { drugIds: ['amphotericin-b', 'flucytosine'], type: 'synergy', description: '两性霉素B+氟胞嘧啶：侵袭性真菌感染协同' },
  { drugIds: ['ceftriaxone', 'azithromycin'], type: 'synergy', description: '头孢曲松+阿奇霉素：CAP 协同方案' },
  // 拮抗组合
  { drugIds: ['azithromycin', 'clindamycin'], type: 'antagonism', description: '阿奇霉素+克林霉素：作用靶点重叠（50S 核糖体）' },
];

/**
 * 同类重复分组（同一类中的药物不应联用）
 */
const DUPLICATE_GROUPS: Record<string, string[]> = {
  '第三代头孢': ['ceftriaxone', 'ceftazidime', 'cefoperazone-sulbactam'],
  '碳青霉烯类': ['meropenem', 'imipenem-cilastatin'],
  '糖肽类': ['vancomycin', 'teicoplanin'],
  '氨基糖苷类': ['gentamicin', 'amikacin'],
  '大环内酯类': ['erythromycin', 'azithromycin', 'clarithromycin'],
  '喹诺酮类': ['ciprofloxacin', 'levofloxacin', 'moxifloxacin'],
};

// ===== ScoreEngine Class =====

export class ScoreEngine {
  private config: ScoreConfig;

  constructor(config: Partial<ScoreConfig> = {}) {
    this.config = { ...DEFAULT_SCORE_CONFIG, ...config };
  }

  /**
   * 获取当前配置（用于测试验证）
   */
  getConfig(): ScoreConfig {
    return { ...this.config };
  }

  /**
   * 更新配置
   */
  updateConfig(partial: Partial<ScoreConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  // ===== Individual Scoring Functions =====

  /**
   * 阶梯匹配评分：
   * - 完全匹配推荐级 → basePoints + tierMatchBonus
   * - 可接受级（±1 级）→ 扣减
   * - 完全不匹配 → 0
   * - 过度升级（轻症用特殊使用级）→ 额外扣分
   */
  calculateTierMatchScore(
    selectedTier: AntimicrobialTier,
    severity: CaseSeverity,
  ): { score: number; message: string } {
    const recommended = SEVERITY_TIER_MAP[severity];
    const selectedLevel = tierToLevel(selectedTier);
    const minRecommendedLevel = Math.min(...recommended.map(tierToLevel));
    const maxRecommendedLevel = Math.max(...recommended.map(tierToLevel));

    if (recommended.includes(selectedTier)) {
      // 精确匹配推荐级
      if (selectedLevel === minRecommendedLevel) {
        return {
          score: this.config.basePoints + this.config.tierMatchBonus,
          message: `推荐级精确匹配（${selectedTier}），阶梯选择正确`,
        };
      }
      return {
        score: this.config.basePoints,
        message: `药品级别在可接受范围内（${selectedTier}）`,
      };
    }

    // 不匹配：计算级差
    const gap = Math.abs(selectedLevel - minRecommendedLevel);
    if (gap === 1) {
      // 差一级：部分得分
      return {
        score: Math.round(this.config.basePoints * 0.5),
        message: `药品级别（${selectedTier}）与推荐级别有 1 级偏差`,
      };
    }

    // 差两级或以上：0 分
    if (selectedLevel > maxRecommendedLevel) {
      return {
        score: 0,
        message: `过度升级！轻/中度感染不应使用 ${selectedTier} 级药品`,
      };
    }

    return {
      score: 0,
      message: `药品级别（${selectedTier}）与病情严重度（${severity}）严重不匹配`,
    };
  }

  /**
   * 越级使用评分：
   * - 未越级 → basePoints
   * - 合理越级（紧急 + 符合条件）→ 不扣分
   * - 不合理越级 → -bypassPenalty
   */
  calculateBypassScore(
    bypassUsed: boolean,
    isJustified: boolean,
  ): { score: number; message: string } {
    if (!bypassUsed) {
      return {
        score: this.config.basePoints,
        message: '未使用越级处方，合规',
      };
    }

    if (isJustified) {
      return {
        score: this.config.basePoints,
        message: '越级使用符合紧急抢救条件（24 小时内补签审批），合规',
      };
    }

    return {
      score: -this.config.bypassPenalty,
      message: '不合理越级使用！越级须符合紧急抢救条件，且限 1 天用量',
    };
  }

  /**
   * 降阶梯评分：
   * - 从高级别降至低级别 → 奖励
   * - 降级幅度越大，奖励越高
   * - 未降级 → 中性
   * - 升级 → 中性（由 tierMatch 处理）
   */
  calculateDeescalationScore(
    previousTier: AntimicrobialTier | null,
    currentTier: AntimicrobialTier,
  ): { score: number; message: string } {
    if (previousTier === null) {
      return { score: 0, message: '首轮用药，无降阶梯评估' };
    }

    const prevLevel = tierToLevel(previousTier);
    const currLevel = tierToLevel(currentTier);
    const drop = prevLevel - currLevel;

    if (drop > 0) {
      const reward = this.config.deescalationReward * drop;
      return {
        score: reward,
        message: `降阶梯治疗（${previousTier} → ${currentTier}），减少 ${drop} 级，奖励 ${reward} 分`,
      };
    }

    if (drop < 0) {
      // 升级由 tierMatch 评估，此处不重复扣分
      return {
        score: 0,
        message: `升级治疗（${previousTier} → ${currentTier}），由阶梯匹配规则评估合理性`,
      };
    }

    return { score: 0, message: '药品级别不变，维持当前阶梯' };
  }

  /**
   * 联用评分：
   * - 协同组合 → synergyBonus
   * - 拮抗组合 → -antagonismPenalty
   * - 同类重复 → -duplicatePenalty
   * - 仅单药 → 中性
   */
  calculateCombinationScore(
    selectedDrugIds: string[],
    selectedDrugs: Drug[],
  ): { score: number; message: string } {
    if (selectedDrugIds.length <= 1) {
      return { score: 0, message: '单药治疗，无联用评估' };
    }

    let score = 0;
    const messages: string[] = [];

    // 检查协同
    for (const rule of COMBINATION_RULES) {
      if (rule.type !== 'synergy') continue;
      const matched = rule.drugIds.filter((id) => selectedDrugIds.includes(id));
      if (matched.length >= 2) {
        score += this.config.synergyBonus;
        messages.push(`协同组合：${rule.description}`);
      }
    }

    // 检查拮抗
    for (const rule of COMBINATION_RULES) {
      if (rule.type !== 'antagonism') continue;
      const matched = rule.drugIds.filter((id) => selectedDrugIds.includes(id));
      if (matched.length >= 2) {
        score -= this.config.antagonismPenalty;
        messages.push(`拮抗组合：${rule.description}`);
      }
    }

    // 检查同类重复
    for (const [, drugIds] of Object.entries(DUPLICATE_GROUPS)) {
      const matched = drugIds.filter((id) => selectedDrugIds.includes(id));
      if (matched.length >= 2) {
        score -= this.config.duplicatePenalty;
        const drugNames = matched
          .map((id) => selectedDrugs.find((d) => d.id === id)?.name ?? id)
          .join('、');
        messages.push(`同类重复：${drugNames} 属于同一类别，不应联用`);
      }
    }

    if (score > 0) {
      return { score, message: `联用合理，${messages.join('；')}` };
    }
    if (score < 0) {
      return { score, message: `联用问题：${messages.join('；')}` };
    }
    return { score: 0, message: '联用方案中性，无特殊协同或拮抗' };
  }

  // ===== Aggregation Functions =====

  /**
   * 计算单轮总分（累加各规则分数）
   */
  calculateRoundScore(ruleResults: RuleResult[]): number {
    return ruleResults.reduce((sum, r) => sum + r.score, 0);
  }

  /**
   * 计算多轮总分
   */
  calculateTotalScore(scores: number[]): number {
    return scores.reduce((sum, s) => sum + s, 0);
  }

  /**
   * 计算准确率
   */
  calculateAccuracy(totalScore: number, maxPossible: number): number {
    if (maxPossible <= 0) return 0;
    return Math.round((totalScore / maxPossible) * 10000) / 10000;
  }

  /**
   * 计算无 Fail 判定的轮次比率
   */
  calculateTierMatchRate(actionResults: RuleResult[][]): number {
    if (actionResults.length === 0) return 0;
    const passCount = actionResults.filter((results) =>
      results.every((r) => r.verdict !== RuleResultVerdict.Fail),
    ).length;
    return passCount / actionResults.length;
  }

  /**
   * 生成完整的分数明细
   */
  generateScoreBreakdown(session: GameSession): ScoreBreakdown {
    const totalCases = session.actions.length;
    const totalPossible = totalCases * 60;

    // 按规则类型汇总
    const tierMatchScore = this.sumByRule(session, 'tier-match');
    const tierAccessScore = this.sumByRule(session, 'tier-access');
    const bypassScore = this.sumByRule(session, 'bypass');
    const combinationScore = this.sumByRule(session, 'combination');
    const spectrumScore = this.sumByRule(session, 'spectrum-match');
    const contraindicationScore = this.sumByRule(session, 'contraindication');

    // 计降阶梯得分（基于操作历史中的药品级别变化）
    const deescalationScore = this.calculateSessionDeescalation(session);

    // 回合数奖励（完成全部病例的额外系数加成）
    const completionBonus = totalCases >= 5
      ? Math.round(session.score * (this.config.completionMultiplier - 1))
      : 0;

    const totalScore = session.score + completionBonus;

    return {
      baseScore: session.score,
      tierMatchScore,
      bypassScore,
      deescalationScore,
      combinationScore,
      timeBonus: completionBonus,
      totalScore,
      detailItems: [
        { label: '阶梯匹配', score: tierMatchScore, reason: '药品级别与病情严重程度匹配评分' },
        { label: '处方权限', score: tierAccessScore, reason: '处方权限合规评分' },
        { label: '越级使用', score: bypassScore, reason: '越级使用合理性评分' },
        { label: '降阶梯', score: deescalationScore, reason: '降阶梯治疗奖励（从高级别降至低级别）' },
        { label: '药物联用', score: combinationScore, reason: '联用合理性评分（协同/拮抗/重复）' },
        { label: '抗菌谱覆盖', score: spectrumScore, reason: '抗菌谱病原菌覆盖评分' },
        { label: '禁忌检查', score: contraindicationScore, reason: '患者禁忌与用药安全评分' },
      ],
    };
  }

  /**
   * 计算最大可能得分
   */
  calculateMaxPossibleScore(caseCount: number): number {
    return caseCount * 60;
  }

  /**
   * 计算综合结果
   */
  calculateGameResult(session: GameSession): {
    totalScore: number;
    maxPossibleScore: number;
    accuracy: number;
    tierMatchRate: number;
    scoreBreakdown: ScoreBreakdown;
  } {
    const breakdown = this.generateScoreBreakdown(session);
    const totalCases = session.actions.length;
    const maxPossible = this.calculateMaxPossibleScore(totalCases);

    const actionResults = session.actions.map((a) => a.result);
    const tierMatchRate = this.calculateTierMatchRate(actionResults);

    return {
      totalScore: breakdown.totalScore,
      maxPossibleScore: maxPossible,
      accuracy: this.calculateAccuracy(breakdown.totalScore, maxPossible),
      tierMatchRate,
      scoreBreakdown: breakdown,
    };
  }

  // ===== Private Helpers =====

  /**
   * 按规则 ID 汇总会话中所有操作的分数
   */
  private sumByRule(session: GameSession, ruleId: string): number {
    return session.actions.reduce((sum, action) => {
      const result = action.result.find((r) => r.ruleId === ruleId);
      return sum + (result?.score ?? 0);
    }, 0);
  }

  /**
   * 计算会话中的降阶梯得分总和
   */
  private calculateSessionDeescalation(session: GameSession): number {
    let total = 0;
    let previousTier: AntimicrobialTier | null = null;

    for (const actionRecord of session.actions) {
      const result = this.calculateDeescalationScore(previousTier, actionRecord.action.tier);
      total += result.score;
      previousTier = actionRecord.action.tier;
    }

    return total;
  }

  /**
   * 获取当前配置的快照（用于序列化/持久化）
   */
  serializeConfig(): ScoreConfig {
    return { ...this.config };
  }
}
