import { describe, it, expect, beforeEach } from 'vitest';
import { ScoreEngine, ScoreConfig, DEFAULT_SCORE_CONFIG } from '../../src/engine/scoring.js';
import {
  AntimicrobialTier,
  CaseSeverity,
  RuleResultVerdict,
  GameSession,
  DoctorLevel,
  GamePhase,
} from '../../src/shared/types.js';

// ===== Test Helpers =====

function createDrug(id: string, name: string, category: string) {
  return { id, name, nameEn: name, tier: AntimicrobialTier.Restricted, spectrum: [], sideEffects: [], note: '', commonDosage: '', outpatientAllowed: true, category: category as any };
}

function createEmptySession(overrides: Partial<GameSession> = {}): GameSession {
  return {
    id: 'test-session',
    playerName: '测试医生',
    doctorLevel: DoctorLevel.Intermediate,
    cases: [],
    currentCaseIndex: 0,
    phase: GamePhase.Init,
    actions: [],
    score: 0,
    tierDistribution: { nonRestricted: 0, restricted: 0, specialUse: 0 },
    startTime: new Date(),
    ...overrides,
  };
}

// ===== ScoreEngine Tests =====

describe('ScoreEngine - 配置管理', () => {
  it('使用默认配置创建引擎', () => {
    const engine = new ScoreEngine();
    expect(engine.getConfig()).toEqual(DEFAULT_SCORE_CONFIG);
  });

  it('使用自定义配置创建引擎', () => {
    const engine = new ScoreEngine({ basePoints: 20, bypassPenalty: 15 });
    expect(engine.getConfig().basePoints).toBe(20);
    expect(engine.getConfig().bypassPenalty).toBe(15);
    expect(engine.getConfig().deescalationReward).toBe(DEFAULT_SCORE_CONFIG.deescalationReward);
  });

  it('支持动态更新配置', () => {
    const engine = new ScoreEngine();
    engine.updateConfig({ synergyBonus: 10 });
    expect(engine.getConfig().synergyBonus).toBe(10);
  });

  it('serializeConfig 返回当前配置快照', () => {
    const engine = new ScoreEngine();
    const config = engine.serializeConfig();
    expect(config.basePoints).toBe(DEFAULT_SCORE_CONFIG.basePoints);
  });
});

describe('ScoreEngine - calculateTierMatchScore', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('轻症 match 非限制级 → 满分+奖励', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.NonRestricted, CaseSeverity.Mild);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints + DEFAULT_SCORE_CONFIG.tierMatchBonus);
  });

  it('轻症 match 限制级 → 1级偏差，部分得分', () => {
    // 轻症推荐非限制级，限制级比推荐级高1级
    const result = engine.calculateTierMatchScore(AntimicrobialTier.Restricted, CaseSeverity.Mild);
    expect(result.score).toBe(Math.round(DEFAULT_SCORE_CONFIG.basePoints * 0.5));
  });

  it('轻症 match 特殊使用级 → 过度升级', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.SpecialUse, CaseSeverity.Mild);
    expect(result.score).toBe(0);
    expect(result.message).toContain('过度升级');
  });

  it('重症 match 限制级 → 满分+奖励', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.Restricted, CaseSeverity.Severe);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints + DEFAULT_SCORE_CONFIG.tierMatchBonus);
  });

  it('重症 match 非限制级 → 1级偏差，部分得分', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.NonRestricted, CaseSeverity.Severe);
    expect(result.score).toBe(Math.round(DEFAULT_SCORE_CONFIG.basePoints * 0.5));
  });

  it('危重 match 特殊使用级 → 满分（可接受范围，非最低推荐级）', () => {
    // 危重推荐限制/特殊，特殊使用级在范围内但不是最低推荐级
    const result = engine.calculateTierMatchScore(AntimicrobialTier.SpecialUse, CaseSeverity.Critical);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints);
  });

  it('中症 match 非限制级 → 满分+奖励（精确匹配最低推荐级）', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.NonRestricted, CaseSeverity.Moderate);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints + DEFAULT_SCORE_CONFIG.tierMatchBonus);
  });

  it('中症 match 限制级 → 满分（可接受范围）', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.Restricted, CaseSeverity.Moderate);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints);
  });

  it('中症 match 特殊使用级 → 2级偏差，0分', () => {
    const result = engine.calculateTierMatchScore(AntimicrobialTier.SpecialUse, CaseSeverity.Moderate);
    expect(result.score).toBe(0);
  });

  it('危重 match 非限制级 → 1级偏差（与最低推荐级限制级差1级）', () => {
    // 危重推荐限制/特殊，非限制与最低推荐级差1级
    const result = engine.calculateTierMatchScore(AntimicrobialTier.NonRestricted, CaseSeverity.Critical);
    expect(result.score).toBe(Math.round(DEFAULT_SCORE_CONFIG.basePoints * 0.5));
  });
});

describe('ScoreEngine - calculateBypassScore', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('未越级 → 满分', () => {
    const result = engine.calculateBypassScore(false, false);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints);
  });

  it('合理越级 → 满分', () => {
    const result = engine.calculateBypassScore(true, true);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.basePoints);
    expect(result.message).toContain('合规');
  });

  it('不合理越级 → 扣分', () => {
    const result = engine.calculateBypassScore(true, false);
    expect(result.score).toBe(-DEFAULT_SCORE_CONFIG.bypassPenalty);
    expect(result.message).toContain('不合理越级');
  });
});

describe('ScoreEngine - calculateDeescalationScore', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('首轮无降阶梯 → 0分', () => {
    const result = engine.calculateDeescalationScore(null, AntimicrobialTier.Restricted);
    expect(result.score).toBe(0);
  });

  it('降1级（限制→非限制）→ 奖励', () => {
    const result = engine.calculateDeescalationScore(AntimicrobialTier.Restricted, AntimicrobialTier.NonRestricted);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.deescalationReward * 1);
  });

  it('降2级（特殊→非限制）→ 双倍奖励', () => {
    const result = engine.calculateDeescalationScore(AntimicrobialTier.SpecialUse, AntimicrobialTier.NonRestricted);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.deescalationReward * 2);
  });

  it('升级（非限制→限制）→ 0分（由tierMatch处理）', () => {
    const result = engine.calculateDeescalationScore(AntimicrobialTier.NonRestricted, AntimicrobialTier.Restricted);
    expect(result.score).toBe(0);
  });

  it('级别不变 → 0分', () => {
    const result = engine.calculateDeescalationScore(AntimicrobialTier.Restricted, AntimicrobialTier.Restricted);
    expect(result.score).toBe(0);
  });
});

describe('ScoreEngine - calculateCombinationScore', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('单药治疗 → 0分（中性）', () => {
    const drugs = [createDrug('penicillin-g', '青霉素G', 'Penicillin')];
    const result = engine.calculateCombinationScore(['penicillin-g'], drugs);
    expect(result.score).toBe(0);
  });

  it('协同组合 → 奖励分', () => {
    const drugs = [
      createDrug('ceftriaxone', '头孢曲松', 'ThirdGenCephalosporin'),
      createDrug('metronidazole', '甲硝唑', 'Nitroimidazole'),
    ];
    const result = engine.calculateCombinationScore(['ceftriaxone', 'metronidazole'], drugs);
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.synergyBonus);
    expect(result.message).toContain('协同');
  });

  it('拮抗组合 → 扣分', () => {
    const drugs = [
      createDrug('azithromycin', '阿奇霉素', 'Macrolide'),
      createDrug('clindamycin', '克林霉素', 'Lincosamide'),
    ];
    const result = engine.calculateCombinationScore(['azithromycin', 'clindamycin'], drugs);
    expect(result.score).toBe(-DEFAULT_SCORE_CONFIG.antagonismPenalty);
    expect(result.message).toContain('拮抗');
  });

  it('同类重复 → 扣分', () => {
    const drugs = [
      createDrug('ceftriaxone', '头孢曲松', 'ThirdGenCephalosporin'),
      createDrug('ceftazidime', '头孢他啶', 'ThirdGenCephalosporin'),
    ];
    const result = engine.calculateCombinationScore(['ceftriaxone', 'ceftazidime'], drugs);
    expect(result.score).toBe(-DEFAULT_SCORE_CONFIG.duplicatePenalty);
    expect(result.message).toContain('同类重复');
  });

  it('协同+同类重复 → 净得分（协同-重复）', () => {
    const drugs = [
      createDrug('ceftriaxone', '头孢曲松', 'ThirdGenCephalosporin'),
      createDrug('azithromycin', '阿奇霉素', 'Macrolide'),
      createDrug('ceftazidime', '头孢他啶', 'ThirdGenCephalosporin'),
    ];
    const result = engine.calculateCombinationScore(['ceftriaxone', 'azithromycin', 'ceftazidime'], drugs);
    // 协同(ceftriaxone+azithromycin) +5, 重复(ceftriaxone+ceftazidime) -5 = 0
    expect(result.score).toBe(DEFAULT_SCORE_CONFIG.synergyBonus - DEFAULT_SCORE_CONFIG.duplicatePenalty);
  });

  it('中性联用 → 0分', () => {
    const drugs = [
      createDrug('penicillin-g', '青霉素G', 'Penicillin'),
      createDrug('metronidazole', '甲硝唑', 'Nitroimidazole'),
    ];
    // 青霉素+甲硝唑不在预定义规则中
    const result = engine.calculateCombinationScore(['penicillin-g', 'metronidazole'], drugs);
    expect(result.score).toBe(0);
  });
});

describe('ScoreEngine - 聚合函数', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('calculateRoundScore 累加规则分数', () => {
    const results = [
      { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: RuleResultVerdict.Pass, score: 15, message: '' },
      { ruleId: 'bypass', ruleName: '越级使用', verdict: RuleResultVerdict.Pass, score: 10, message: '' },
      { ruleId: 'combination', ruleName: '联用', verdict: RuleResultVerdict.Pass, score: 5, message: '' },
    ];
    expect(engine.calculateRoundScore(results)).toBe(30);
  });

  it('calculateTotalScore 累加多轮分数', () => {
    expect(engine.calculateTotalScore([30, 25, 40])).toBe(95);
  });

  it('calculateAccuracy 计算正确率', () => {
    expect(engine.calculateAccuracy(75, 100)).toBe(0.75);
  });

  it('calculateAccuracy 防止除以零', () => {
    expect(engine.calculateAccuracy(0, 0)).toBe(0);
  });

  it('calculateTierMatchRate 计算无失败比率', () => {
    const results = [
      [
        { ruleId: 'a', verdict: RuleResultVerdict.Pass, score: 10 },
        { ruleId: 'b', verdict: RuleResultVerdict.Pass, score: 10 },
      ],
      [
        { ruleId: 'a', verdict: RuleResultVerdict.Fail, score: 0 },
        { ruleId: 'b', verdict: RuleResultVerdict.Pass, score: 10 },
      ],
      [
        { ruleId: 'a', verdict: RuleResultVerdict.Pass, score: 10 },
        { ruleId: 'b', verdict: RuleResultVerdict.Pass, score: 10 },
      ],
    ] as any[];
    expect(engine.calculateTierMatchRate(results)).toBe(2 / 3);
  });

  it('calculateTierMatchRate 空列表返回0', () => {
    expect(engine.calculateTierMatchRate([])).toBe(0);
  });
});

describe('ScoreEngine - generateScoreBreakdown', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('空会话的分数明细', () => {
    const session = createEmptySession();
    const breakdown = engine.generateScoreBreakdown(session);
    expect(breakdown.baseScore).toBe(0);
    expect(breakdown.totalScore).toBe(0);
    expect(breakdown.detailItems).toHaveLength(7);
  });

  it('含操作的会话生成完整分数明细', () => {
    const session = createEmptySession({
      score: 75,
      actions: [
        {
          caseId: 'case-1',
          action: { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: RuleResultVerdict.Pass, score: 15, message: '' },
            { ruleId: 'tier-access', ruleName: '处方权限', verdict: RuleResultVerdict.Pass, score: 10, message: '' },
            { ruleId: 'bypass', ruleName: '越级使用', verdict: RuleResultVerdict.NotApplicable, score: 10, message: '' },
            { ruleId: 'combination', ruleName: '联用', verdict: RuleResultVerdict.NotApplicable, score: 0, message: '' },
            { ruleId: 'spectrum-match', ruleName: '抗菌谱', verdict: RuleResultVerdict.Pass, score: 10, message: '' },
            { ruleId: 'contraindication', ruleName: '禁忌', verdict: RuleResultVerdict.Pass, score: 10, message: '' },
          ],
          score: 55,
        },
      ],
    });

    const breakdown = engine.generateScoreBreakdown(session);
    expect(breakdown.tierMatchScore).toBe(15);
    expect(breakdown.bypassScore).toBe(10);
    expect(breakdown.combinationScore).toBe(0);
  });

  it('caseCount < 5 时无完成奖励', () => {
    const session = createEmptySession({
      score: 100,
      actions: [
        {
          caseId: 'case-1',
          action: { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [{ ruleId: 'tier-match', verdict: RuleResultVerdict.Pass, score: 10, message: '' } as any],
          score: 10,
        },
      ],
    });
    const breakdown = engine.generateScoreBreakdown(session);
    expect(breakdown.timeBonus).toBe(0);
    expect(breakdown.totalScore).toBe(100);
  });

  it('caseCount >= 5 时含完成奖励（5%额外系数）', () => {
    const actions = Array.from({ length: 5 }, (_, i) => ({
      caseId: `case-${i + 1}`,
      action: { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
      result: [{ ruleId: 'tier-match', verdict: RuleResultVerdict.Pass, score: 15, message: '' } as any],
      score: 15,
    }));
    const session = createEmptySession({ score: 75, actions });
    const breakdown = engine.generateScoreBreakdown(session);
    // completionBonus = round(75 * (1.05 - 1)) = round(3.75) = 4
    expect(breakdown.timeBonus).toBe(4);
    expect(breakdown.totalScore).toBe(79);
  });

  it('detailItems 包含7个维度的明细', () => {
    const session = createEmptySession({
      actions: [
        {
          caseId: 'case-1',
          action: { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            { ruleId: 'tier-match', score: 15, verdict: RuleResultVerdict.Pass, message: '' } as any,
            { ruleId: 'tier-access', score: 10, verdict: RuleResultVerdict.Pass, message: '' } as any,
            { ruleId: 'bypass', score: 10, verdict: RuleResultVerdict.Pass, message: '' } as any,
            { ruleId: 'combination', score: 0, verdict: RuleResultVerdict.NotApplicable, message: '' } as any,
            { ruleId: 'spectrum-match', score: 10, verdict: RuleResultVerdict.Pass, message: '' } as any,
            { ruleId: 'contraindication', score: 10, verdict: RuleResultVerdict.Pass, message: '' } as any,
          ],
          score: 55,
        },
      ],
    });
    const breakdown = engine.generateScoreBreakdown(session);
    expect(breakdown.detailItems).toHaveLength(7);
    expect(breakdown.detailItems[0].label).toBe('阶梯匹配');
    expect(breakdown.detailItems[1].label).toBe('处方权限');
    expect(breakdown.detailItems[2].label).toBe('越级使用');
    expect(breakdown.detailItems[3].label).toBe('降阶梯');
    expect(breakdown.detailItems[4].label).toBe('药物联用');
    expect(breakdown.detailItems[5].label).toBe('抗菌谱覆盖');
    expect(breakdown.detailItems[6].label).toBe('禁忌检查');
  });
});

describe('ScoreEngine - calculateGameResult', () => {
  let engine: ScoreEngine;

  beforeEach(() => {
    engine = new ScoreEngine();
  });

  it('空会话的游戏结果', () => {
    const session = createEmptySession();
    const result = engine.calculateGameResult(session);
    expect(result.totalScore).toBe(0);
    expect(result.accuracy).toBe(0);
    expect(result.maxPossibleScore).toBe(0);
    expect(result.tierMatchRate).toBe(0);
  });

  it('含操作的游戏结果包含准确率和匹配率', () => {
    const session = createEmptySession({
      score: 55,
      actions: [
        {
          caseId: 'case-1',
          action: { selectedDrugIds: ['amoxicillin'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            { ruleId: 'tier-match', verdict: RuleResultVerdict.Pass, score: 15, message: '' } as any,
            { ruleId: 'tier-access', verdict: RuleResultVerdict.Pass, score: 10, message: '' } as any,
            { ruleId: 'bypass', verdict: RuleResultVerdict.Pass, score: 10, message: '' } as any,
            { ruleId: 'combination', verdict: RuleResultVerdict.NotApplicable, score: 0, message: '' } as any,
            { ruleId: 'spectrum-match', verdict: RuleResultVerdict.Pass, score: 10, message: '' } as any,
            { ruleId: 'contraindication', verdict: RuleResultVerdict.Pass, score: 10, message: '' } as any,
          ],
          score: 55,
        },
      ],
    });
    const result = engine.calculateGameResult(session);
    expect(result.maxPossibleScore).toBe(60);
    expect(result.totalScore).toBeGreaterThan(0);
    expect(result.tierMatchRate).toBe(1);
  });

  it('failed 操作影响 tierMatchRate', () => {
    const session = createEmptySession({
      score: 10,
      actions: [
        {
          caseId: 'case-1',
          action: { selectedDrugIds: ['wrong'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false },
          result: [
            { ruleId: 'tier-match', verdict: RuleResultVerdict.Fail, score: 0, message: '' } as any,
          ],
          score: 0,
        },
      ],
    });
    const result = engine.calculateGameResult(session);
    expect(result.tierMatchRate).toBe(0);
  });

  it('多轮操作产生准确的聚合结果', () => {
    const session = createEmptySession({
      score: 100,
      actions: [
        {
          caseId: 'case-1',
          action: { selectedDrugIds: ['a'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            { ruleId: 'tier-match', verdict: RuleResultVerdict.Pass, score: 15 } as any,
            { ruleId: 'tier-access', verdict: RuleResultVerdict.Pass, score: 10 } as any,
            { ruleId: 'bypass', verdict: RuleResultVerdict.Pass, score: 10 } as any,
            { ruleId: 'combination', verdict: RuleResultVerdict.NotApplicable, score: 0 } as any,
            { ruleId: 'spectrum-match', verdict: RuleResultVerdict.Pass, score: 10 } as any,
            { ruleId: 'contraindication', verdict: RuleResultVerdict.Pass, score: 10 } as any,
          ],
          score: 55,
        },
        {
          caseId: 'case-2',
          action: { selectedDrugIds: ['b'], tier: AntimicrobialTier.Restricted, bypassRequested: false },
          result: [
            { ruleId: 'tier-match', verdict: RuleResultVerdict.Fail, score: 0 } as any,
            { ruleId: 'tier-access', verdict: RuleResultVerdict.Pass, score: 10 } as any,
            { ruleId: 'bypass', verdict: RuleResultVerdict.Pass, score: 10 } as any,
            { ruleId: 'combination', verdict: RuleResultVerdict.NotApplicable, score: 0 } as any,
            { ruleId: 'spectrum-match', verdict: RuleResultVerdict.Warning, score: 5 } as any,
            { ruleId: 'contraindication', verdict: RuleResultVerdict.Pass, score: 10 } as any,
          ],
          score: 35,
        },
      ],
    });
    const result = engine.calculateGameResult(session);
    expect(result.maxPossibleScore).toBe(120);
    expect(result.tierMatchRate).toBe(0.5); // 仅第1轮无Fail
  });
});
