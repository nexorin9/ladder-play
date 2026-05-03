import { describe, it, expect } from 'vitest';
import {
  Profiler,
  ComparisonReport,
} from '../../src/engine/profiling.js';
import {
  ProfileStyle,
  PlayerProfile,
  GameSession,
  DoctorLevel,
  GamePhase,
  AntimicrobialTier,
  RuleResultVerdict,
} from '../../src/shared/types.js';

// ===== Test Helpers =====

function createMockSession(overrides: Partial<GameSession> = {}): GameSession {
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

function makeRuleResult(
  ruleId: string,
  ruleName: string,
  verdict: RuleResultVerdict,
  score: number,
  message: string,
) {
  return { ruleId, ruleName, verdict, score, message };
}

function makeProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    playerName: '测试医生',
    style: ProfileStyle.Conservative,
    accuracy: 0.75,
    tierDistribution: { nonRestricted: 5, restricted: 3, specialUse: 1 },
    commonErrors: [],
    strengths: ['准确率良好'],
    weaknesses: ['暂无明显弱项'],
    totalGames: 2,
    totalScore: 540,
    averageScore: 270,
    ...overrides,
  };
}

// ===== Profiler Tests =====

describe('Profiler - analyzeTierDistribution', () => {
  it('空会话列表应返回全零分布', () => {
    const profiler = new Profiler();
    const result = profiler.analyzeTierDistribution([]);
    expect(result).toEqual({ nonRestricted: 0, restricted: 0, specialUse: 0 });
  });

  it('单个会话应正确统计分级分布', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      tierDistribution: { nonRestricted: 3, restricted: 2, specialUse: 1 },
    });
    const result = profiler.analyzeTierDistribution([session]);
    expect(result.nonRestricted).toBe(3);
    expect(result.restricted).toBe(2);
    expect(result.specialUse).toBe(1);
  });

  it('多个会话应累加分分布', () => {
    const profiler = new Profiler();
    const s1 = createMockSession({
      id: 's1',
      tierDistribution: { nonRestricted: 2, restricted: 1, specialUse: 0 },
    });
    const s2 = createMockSession({
      id: 's2',
      tierDistribution: { nonRestricted: 1, restricted: 3, specialUse: 2 },
    });
    const result = profiler.analyzeTierDistribution([s1, s2]);
    expect(result).toEqual({ nonRestricted: 3, restricted: 4, specialUse: 2 });
  });

  it('零值分布不影响累加', () => {
    const profiler = new Profiler();
    const s1 = createMockSession({
      tierDistribution: { nonRestricted: 0, restricted: 0, specialUse: 0 },
    });
    const s2 = createMockSession({
      tierDistribution: { nonRestricted: 5, restricted: 0, specialUse: 0 },
    });
    const result = profiler.analyzeTierDistribution([s1, s2]);
    expect(result.nonRestricted).toBe(5);
    expect(result.restricted).toBe(0);
    expect(result.specialUse).toBe(0);
  });
});

describe('Profiler - analyzeAccuracy', () => {
  it('空会话应返回 0', () => {
    const profiler = new Profiler();
    expect(profiler.analyzeAccuracy([])).toBe(0);
  });

  it('满分操作应返回 1', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      score: 60, // 60 = max per round
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: ['amoxicillin'],
            tier: AntimicrobialTier.NonRestricted,
            bypassRequested: false,
          },
          result: [makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Pass, 10, 'ok')],
          score: 60,
        },
      ],
    });
    expect(profiler.analyzeAccuracy([session])).toBe(1);
  });

  it('一半得分应返回 0.5', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      score: 30,
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: ['amoxicillin'],
            tier: AntimicrobialTier.NonRestricted,
            bypassRequested: false,
          },
          result: [],
          score: 30,
        },
      ],
    });
    expect(profiler.analyzeAccuracy([session])).toBe(0.5);
  });

  it('多个会话应计算总体准确率', () => {
    const profiler = new Profiler();
    const s1 = createMockSession({
      id: 's1',
      score: 60,
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: [],
            tier: AntimicrobialTier.NonRestricted,
            bypassRequested: false,
          },
          result: [],
          score: 60,
        },
      ],
    });
    const s2 = createMockSession({
      id: 's2',
      score: 30,
      actions: [
        {
          caseId: 'c2',
          action: {
            selectedDrugIds: [],
            tier: AntimicrobialTier.NonRestricted,
            bypassRequested: false,
          },
          result: [],
          score: 30,
        },
      ],
    });
    // total: 90 / 120 = 0.75
    expect(profiler.analyzeAccuracy([s1, s2])).toBe(0.75);
  });
});

describe('Profiler - analyzeCommonErrors', () => {
  it('空会话应返回空数组', () => {
    const profiler = new Profiler();
    expect(profiler.analyzeCommonErrors([])).toEqual([]);
  });

  it('Pass 和 NotApplicable 不应视为错误', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: ['amoxicillin'],
            tier: AntimicrobialTier.NonRestricted,
            bypassRequested: false,
          },
          result: [
            makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Pass, 10, '匹配'),
            makeRuleResult('spectrum', '抗菌谱', RuleResultVerdict.NotApplicable, 0, '不适'),
          ],
          score: 60,
        },
      ],
    });
    expect(profiler.analyzeCommonErrors([session])).toEqual([]);
  });

  it('Fail 和 Warning 应被视为错误', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: ['vancomycin'],
            tier: AntimicrobialTier.SpecialUse,
            bypassRequested: true,
          },
          result: [
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, '不合理越级'),
          ],
          score: -8,
        },
      ],
    });
    const errors = profiler.analyzeCommonErrors([session]);
    expect(errors.length).toBe(1);
    expect(errors[0].pattern).toContain('bypass');
    expect(errors[0].frequency).toBe(1);
  });

  it('同类错误应合并计数', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: ['vancomycin'],
            tier: AntimicrobialTier.SpecialUse,
            bypassRequested: true,
          },
          result: [
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, '不合理越级A'),
          ],
          score: -8,
        },
        {
          caseId: 'c2',
          action: {
            selectedDrugIds: ['meropenem'],
            tier: AntimicrobialTier.SpecialUse,
            bypassRequested: true,
          },
          result: [
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, '不合理越级B'),
          ],
          score: -8,
        },
      ],
    });
    const errors = profiler.analyzeCommonErrors([session]);
    expect(errors.length).toBe(1);
    expect(errors[0].frequency).toBe(2);
    expect(errors[0].examples.length).toBe(2);
  });

  it('错误应按频率降序排序', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      actions: [
        {
          caseId: 'c1',
          action: { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, '越级'),
          ],
          score: -8,
        },
        {
          caseId: 'c2',
          action: { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, '越级'),
            makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Fail, 0, '不匹配'),
          ],
          score: -8,
        },
      ],
    });
    const errors = profiler.analyzeCommonErrors([session]);
    expect(errors.length).toBe(2);
    expect(errors[0].frequency).toBeGreaterThanOrEqual(errors[1].frequency);
  });

  it('错误的 examples 不应超过 3 个', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      actions: Array(10).fill(null).map((_, i) => ({
        caseId: `c${i}`,
        action: { selectedDrugIds: [], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
        result: [
          makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, `越级${i}`),
        ],
        score: -8,
      })),
    });
    const errors = profiler.analyzeCommonErrors([session]);
    expect(errors.length).toBe(1);
    expect(errors[0].examples.length).toBeLessThanOrEqual(3);
    expect(errors[0].frequency).toBe(10);
  });
});

describe('Profiler - determineStyle', () => {
  it('空选择数据应返回 Conservative', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0,
      { nonRestricted: 0, restricted: 0, specialUse: 0 },
      [],
      0,
    );
    expect(style).toBe(ProfileStyle.Conservative);
  });

  it('高非限制级占比 + 低错误率 → Conservative', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0.8,
      { nonRestricted: 8, restricted: 1, specialUse: 1 },
      [{ pattern: 'a', frequency: 1, examples: [], suggestion: '' }],
      3,
    );
    expect(style).toBe(ProfileStyle.Conservative);
  });

  it('高特殊使用级占比 → Aggressive', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0.7,
      { nonRestricted: 1, restricted: 2, specialUse: 4 },
      [{ pattern: 'a', frequency: 2, examples: [], suggestion: '' }],
      3,
    );
    expect(style).toBe(ProfileStyle.Aggressive);
  });

  it('高准确率 → Precise', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0.92,
      { nonRestricted: 3, restricted: 4, specialUse: 3 },
      [{ pattern: 'a', frequency: 1, examples: [], suggestion: '' }],
      3,
    );
    expect(style).toBe(ProfileStyle.Precise);
  });

  it('良好准确率 + 均衡分布 + 多场次 → Experienced', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0.72,
      { nonRestricted: 5, restricted: 3, specialUse: 2 },
      [{ pattern: 'a', frequency: 1, examples: [], suggestion: '' }],
      4,
    );
    expect(style).toBe(ProfileStyle.Experienced);
  });

  it('低准确率 + 高错误率 → Erratic', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0.25,
      { nonRestricted: 3, restricted: 3, specialUse: 4 },
      [{ pattern: 'a', frequency: 8, examples: [], suggestion: '' }],
      2,
    );
    expect(style).toBe(ProfileStyle.Erratic);
  });

  it('无游戏记录时默认 Conservative', () => {
    const profiler = new Profiler();
    const style = profiler.determineStyle(
      0,
      { nonRestricted: 0, restricted: 0, specialUse: 0 },
      [],
      0,
    );
    expect(style).toBe(ProfileStyle.Conservative);
  });
});

describe('Profiler - generateProfileDescription', () => {
  it('Conservative 风格应返回正确标题和说明', () => {
    const profiler = new Profiler();
    const profile = makeProfile({ style: ProfileStyle.Conservative });
    const desc = profiler.generateProfileDescription(profile);
    expect(desc).toContain('谨慎保守型');
    expect(desc).toContain('能窄不广');
  });

  it('Aggressive 风格应返回正确标题和说明', () => {
    const profiler = new Profiler();
    const profile = makeProfile({ style: ProfileStyle.Aggressive });
    const desc = profiler.generateProfileDescription(profile);
    expect(desc).toContain('激进升级型');
    expect(desc).toContain('耐药性');
  });

  it('Precise 风格应返回正确标题和说明', () => {
    const profiler = new Profiler();
    const profile = makeProfile({ style: ProfileStyle.Precise });
    const desc = profiler.generateProfileDescription(profile);
    expect(desc).toContain('精准选择型');
    expect(desc).toContain('适应证');
  });

  it('Experienced 风格应返回正确标题和说明', () => {
    const profiler = new Profiler();
    const profile = makeProfile({ style: ProfileStyle.Experienced });
    const desc = profiler.generateProfileDescription(profile);
    expect(desc).toContain('经验丰富型');
    expect(desc).toContain('降阶梯');
  });

  it('Erratic 风格应返回正确标题和说明', () => {
    const profiler = new Profiler();
    const profile = makeProfile({ style: ProfileStyle.Erratic });
    const desc = profiler.generateProfileDescription(profile);
    expect(desc).toContain('波动不稳定型');
    expect(desc).toContain('指导原则');
  });
});

describe('Profiler - compareWithPeers', () => {
  it('单人比较应返回 rank=1, percentile=100', () => {
    const profiler = new Profiler();
    const profile = makeProfile({ playerName: '医生A' });
    const report = profiler.compareWithPeers(profile, [profile]);
    expect(report.overallRank).toBe(1);
    expect(report.totalPlayers).toBe(1);
    expect(report.accuracyPercentile).toBe(100);
  });

  it('多玩家应正确排序和计算分位数', () => {
    const profiler = new Profiler();
    const best = makeProfile({ playerName: '最佳医生', accuracy: 0.95 });
    const mid = makeProfile({ playerName: '中等医生', accuracy: 0.7 });
    const worst = makeProfile({ playerName: '较差医生', accuracy: 0.4 });

    const reportBest = profiler.compareWithPeers(best, [best, mid, worst]);
    expect(reportBest.overallRank).toBe(1);

    const reportMid = profiler.compareWithPeers(mid, [best, mid, worst]);
    expect(reportMid.overallRank).toBe(2);

    const reportWorst = profiler.compareWithPeers(worst, [best, mid, worst]);
    expect(reportWorst.overallRank).toBe(3);
  });

  it('分级分布对比应包含偏差值', () => {
    const profiler = new Profiler();
    const p1 = makeProfile({
      playerName: '医生A',
      tierDistribution: { nonRestricted: 8, restricted: 1, specialUse: 1 },
    });
    const p2 = makeProfile({
      playerName: '医生B',
      tierDistribution: { nonRestricted: 2, restricted: 5, specialUse: 3 },
    });
    const report = profiler.compareWithPeers(p1, [p1, p2]);
    expect(report.tierDistributionComparison.nonRestricted.player).toBeGreaterThan(0);
    expect(report.tierDistributionComparison.nonRestricted.average).toBeGreaterThan(0);
    expect(typeof report.tierDistributionComparison.nonRestricted.deviation).toBe('number');
  });

  it('错误比较应正确判定是否高于平均水平', () => {
    const profiler = new Profiler();
    const p1 = makeProfile({
      playerName: '医生A',
      commonErrors: [{ pattern: 'bypass', frequency: 5, examples: [], suggestion: '' }],
    });
    const p2 = makeProfile({
      playerName: '医生B',
      commonErrors: [{ pattern: 'tier-match', frequency: 1, examples: [], suggestion: '' }],
    });
    const report = profiler.compareWithPeers(p1, [p1, p2]);
    expect(report.commonErrorsComparison.isAboveAverage).toBe(true);
  });
});

describe('Profiler - buildProfile', () => {
  it('空会话应返回默认画像', () => {
    const profiler = new Profiler();
    const profile = profiler.buildProfile([]);
    expect(profile.playerName).toBe('未知玩家');
    expect(profile.style).toBe(ProfileStyle.Conservative);
    expect(profile.accuracy).toBe(0);
    expect(profile.totalGames).toBe(0);
  });

  it('单个完美会话应构建 Precise 画像', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      playerName: '高手医生',
      score: 60,
      tierDistribution: { nonRestricted: 1, restricted: 0, specialUse: 0 },
      actions: [
        {
          caseId: 'c1',
          action: {
            selectedDrugIds: ['amoxicillin'],
            tier: AntimicrobialTier.NonRestricted,
            bypassRequested: false,
          },
          result: [
            makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Pass, 15, '完美匹配'),
            makeRuleResult('tier-access', '处方权限', RuleResultVerdict.Pass, 10, '合规'),
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.NotApplicable, 10, '未越级'),
            makeRuleResult('combination', '联用', RuleResultVerdict.NotApplicable, 10, '单药'),
            makeRuleResult('spectrum-match', '抗菌谱', RuleResultVerdict.Pass, 10, '覆盖'),
            makeRuleResult('contraindication', '禁忌', RuleResultVerdict.Pass, 5, '安全'),
          ],
          score: 60,
        },
      ],
    });
    const profile = profiler.buildProfile([session]);
    expect(profile.playerName).toBe('高手医生');
    expect(profile.accuracy).toBeGreaterThanOrEqual(0.9);
    expect(profile.totalGames).toBe(1);
    expect(profile.strengths.length).toBeGreaterThanOrEqual(1);
  });

  it('多场次数据应生成分级分布和正确统计', () => {
    const profiler = new Profiler();
    const s1 = createMockSession({
      id: 's1',
      playerName: '测试医生',
      score: 50,
      tierDistribution: { nonRestricted: 3, restricted: 1, specialUse: 0 },
      actions: [{ caseId: 'c1', action: { selectedDrugIds: ['a'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false }, result: [], score: 50 }],
    });
    const s2 = createMockSession({
      id: 's2',
      playerName: '测试医生',
      score: 40,
      tierDistribution: { nonRestricted: 1, restricted: 2, specialUse: 1 },
      actions: [{ caseId: 'c2', action: { selectedDrugIds: ['b'], tier: AntimicrobialTier.Restricted, bypassRequested: false }, result: [], score: 40 }],
    });
    const profile = profiler.buildProfile([s1, s2]);
    expect(profile.totalGames).toBe(2);
    expect(profile.tierDistribution.nonRestricted).toBe(4);
    expect(profile.tierDistribution.restricted).toBe(3);
    expect(profile.tierDistribution.specialUse).toBe(1);
    expect(profile.totalScore).toBe(90);
    expect(profile.averageScore).toBe(45);
  });

  it('错误模式应写入 weaknesses', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      playerName: '粗心医生',
      score: 10,
      tierDistribution: { nonRestricted: 0, restricted: 0, specialUse: 2 },
      actions: [
        {
          caseId: 'c1',
          action: { selectedDrugIds: ['meropenem'], tier: AntimicrobialTier.SpecialUse, bypassRequested: false },
          result: [
            makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Fail, 0, '级别不匹配'),
          ],
          score: 0,
        },
        {
          caseId: 'c2',
          action: { selectedDrugIds: ['vancomycin'], tier: AntimicrobialTier.SpecialUse, bypassRequested: true },
          result: [
            makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Fail, 0, '级别不匹配'),
            makeRuleResult('bypass', '越级使用', RuleResultVerdict.Fail, -8, '不合理越级'),
          ],
          score: -8,
        },
      ],
    });
    const profile = profiler.buildProfile([session]);
    expect(profile.weaknesses.length).toBeGreaterThanOrEqual(1);
    expect(profile.commonErrors.length).toBeGreaterThanOrEqual(1);

    // specialUse ratio > 30% (2/2 = 100%) and accuracy < 0.6 → weakness
    const hasSpecialUseWarning = profile.weaknesses.some(
      (w) => w.includes('特殊使用级') || w.includes('特殊'),
    );
    expect(hasSpecialUseWarning).toBe(true);
  });

  it('无错误时 strengths 应包含用药规范相关描述', () => {
    const profiler = new Profiler();
    const session = createMockSession({
      score: 60,
      tierDistribution: { nonRestricted: 1, restricted: 0, specialUse: 0 },
      actions: [
        {
          caseId: 'c1',
          action: { selectedDrugIds: ['penicillin-g'], tier: AntimicrobialTier.NonRestricted, bypassRequested: false },
          result: [
            makeRuleResult('tier-match', '阶梯匹配', RuleResultVerdict.Pass, 15, '匹配'),
          ],
          score: 60,
        },
      ],
    });
    const profile = profiler.buildProfile([session]);
    const hasNoErrorStrength = profile.strengths.some(
      (s) => s.includes('无明显错误'),
    );
    expect(hasNoErrorStrength).toBe(true);
  });
});
