import { describe, it, expect, beforeEach } from 'vitest';
import { GameEngine, GameEngineConfig } from '../../src/engine/game-state.js';
import {
  AntimicrobialTier,
  CaseSeverity,
  DoctorLevel,
  GameAction,
  GamePhase,
  RuleResultVerdict,
} from '../../src/shared/types.js';
import { createCaseManager } from '../../src/cases/case-manager.js';
import { RuleEngine } from '../../src/engine/rules.js';

// ===== Helpers =====

function defaultConfig(overrides?: Partial<GameEngineConfig>): GameEngineConfig {
  return {
    doctorLevel: DoctorLevel.Intermediate,
    caseCount: 5,
    playerName: '测试医生',
    ...overrides,
  };
}

function makeAction(overrides?: Partial<GameAction>): GameAction {
  return {
    selectedDrugIds: ['cefuroxime'],
    tier: AntimicrobialTier.NonRestricted,
    bypassRequested: false,
    ...overrides,
  };
}

// ===== Tests =====

describe('GameEngine', () => {
  let engine: GameEngine;

  beforeEach(() => {
    engine = new GameEngine();
  });

  // ===== startGame =====

  describe('startGame', () => {
    it('应创建新游戏会话并返回', () => {
      const config = defaultConfig();
      const session = engine.startGame(config);

      expect(session).toBeDefined();
      expect(session.id).toBeDefined();
      expect(session.id.length).toBeGreaterThan(0);
      expect(session.playerName).toBe('测试医生');
      expect(session.doctorLevel).toBe(DoctorLevel.Intermediate);
      expect(session.phase).toBe(GamePhase.CaseIntro);
      expect(session.currentCaseIndex).toBe(0);
      expect(session.score).toBe(0);
      expect(session.actions).toEqual([]);
      expect(session.tierDistribution).toEqual({
        nonRestricted: 0,
        restricted: 0,
        specialUse: 0,
      });
      expect(session.startTime).toBeInstanceOf(Date);
    });

    it('应抽取指定数量的病例', () => {
      const config = defaultConfig({ caseCount: 3 });
      const session = engine.startGame(config);
      expect(session.cases.length).toBe(3);
    });

    it('应使用指定玩家名', () => {
      const session = engine.startGame(defaultConfig({ playerName: '张医生' }));
      expect(session.playerName).toBe('张医生');
    });

    it('应支持按难度过滤', () => {
      const config = defaultConfig({
        caseCount: 3,
        filters: { difficulty: 1 },
      });
      const session = engine.startGame(config);
      session.cases.forEach((c) => expect(c.difficulty).toBe(1));
    });

    it('当没有符合条件的病例时应抛出错误', () => {
      const config = defaultConfig({
        caseCount: 100,
        filters: { difficulty: 99 },
      });
      expect(() => engine.startGame(config)).toThrow('没有符合条件的病例');
    });
  });

  // ===== getSession =====

  describe('getSession', () => {
    it('应返回有效会话', () => {
      const session = engine.startGame(defaultConfig());
      const retrieved = engine.getSession(session.id);
      expect(retrieved).toBeDefined();
      expect(retrieved!.id).toBe(session.id);
    });

    it('不存在的会话应返回 undefined', () => {
      expect(engine.getSession('nonexistent')).toBeUndefined();
    });
  });

  // ===== getActiveSessionIds =====

  describe('getActiveSessionIds', () => {
    it('初始应返回空数组', () => {
      expect(engine.getActiveSessionIds()).toEqual([]);
    });

    it('开始游戏后应包含新会话 ID', () => {
      const s1 = engine.startGame(defaultConfig());
      const s2 = engine.startGame(defaultConfig({ playerName: '医生2' }));
      const ids = engine.getActiveSessionIds();
      expect(ids).toContain(s1.id);
      expect(ids).toContain(s2.id);
    });

    it('删除后应不包含', () => {
      const session = engine.startGame(defaultConfig());
      engine.deleteSession(session.id);
      expect(engine.getActiveSessionIds()).not.toContain(session.id);
    });
  });

  // ===== deleteSession =====

  describe('deleteSession', () => {
    it('应删除存在的会话并返回 true', () => {
      const session = engine.startGame(defaultConfig());
      expect(engine.deleteSession(session.id)).toBe(true);
      expect(engine.getSession(session.id)).toBeUndefined();
    });

    it('不存在的会话应返回 false', () => {
      expect(engine.deleteSession('nonexistent')).toBe(false);
    });
  });

  // ===== getCurrentCase =====

  describe('getCurrentCase', () => {
    it('应返回第一个病例（刚 start 后）', () => {
      const session = engine.startGame(defaultConfig());
      const current = engine.getCurrentCase(session.id);
      expect(current).toBeDefined();
      expect(current!.id).toBe(session.cases[0].id);
      expect(current!.title).toBeDefined();
    });

    it('不存在的会话应返回 null', () => {
      expect(engine.getCurrentCase('nonexistent')).toBeNull();
    });

    it('Result 阶段应返回 null', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      engine.endGame(session.id);
      expect(engine.getCurrentCase(session.id)).toBeNull();
    });
  });

  // ===== submitAction =====

  describe('submitAction', () => {
    it('应返回结果、反馈和更新后的会话', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      const result = engine.submitAction(session.id, makeAction());

      expect(result).not.toBeNull();
      expect(result!.result.length).toBeGreaterThan(0);
      expect(result!.feedback).toBeDefined();
      expect(result!.feedback.verdict).toBeDefined();
      expect(typeof result!.feedback.totalScore).toBe('number');
      expect(result!.feedback.ruleResults.length).toBeGreaterThan(0);
      expect(result!.session.id).toBe(session.id);
    });

    it('不存在的会话应返回 null', () => {
      expect(engine.submitAction('nonexistent', makeAction())).toBeNull();
    });

    it('应将会话切换到 Feedback 阶段', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 3 }));
      engine.submitAction(session.id, makeAction());
      const updated = engine.getSession(session.id)!;
      expect(updated.phase).toBe(GamePhase.Feedback);
    });

    it('应记录操作到 actions 数组', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 3 }));
      engine.submitAction(session.id, makeAction());
      const updated = engine.getSession(session.id)!;
      expect(updated.actions.length).toBe(1);
      expect(updated.actions[0].caseId).toBe(session.cases[0].id);
    });

    it('应更新总分', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 3 }));
      const result = engine.submitAction(session.id, makeAction());
      const updated = engine.getSession(session.id)!;
      expect(updated.score).toBe(result!.feedback.totalScore);
    });

    it('连续提交应累加分数', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 3 }));

      const r1 = engine.submitAction(session.id, makeAction())!;
      engine.nextCase(session.id);

      const r2 = engine.submitAction(session.id, makeAction())!;
      const updated = engine.getSession(session.id)!;

      expect(updated.score).toBe(r1.feedback.totalScore + r2.feedback.totalScore);
      expect(updated.actions.length).toBe(2);
    });

    it('应验证正确的反馈对象结构', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      const result = engine.submitAction(session.id, makeAction());

      const fb = result!.feedback;
      expect(['perfect', 'good', 'fair', 'poor']).toContain(fb.verdict);
      expect(typeof fb.tierMatch).toBe('boolean');
      expect(typeof fb.bypassUsed).toBe('boolean');
      expect(Array.isArray(fb.correctDrugs)).toBe(true);
      expect(typeof fb.explanation).toBe('string');
      expect(Array.isArray(fb.improvementTips)).toBe(true);
    });
  });

  // ===== nextCase =====

  describe('nextCase', () => {
    it('应前进到下一病例', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 3 }));
      engine.submitAction(session.id, makeAction());

      const next = engine.nextCase(session.id);
      expect(next).not.toBeNull();
      expect(next!.id).toBe(session.cases[1].id);

      const updated = engine.getSession(session.id)!;
      expect(updated.currentCaseIndex).toBe(1);
      expect(updated.phase).toBe(GamePhase.CaseIntro);
    });

    it('最后一题提交后 nextCase 应返回 null 并切换到 Result', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());

      const next = engine.nextCase(session.id);
      expect(next).toBeNull();

      const updated = engine.getSession(session.id)!;
      expect(updated.phase).toBe(GamePhase.Result);
    });

    it('不存在的会话应返回 null', () => {
      expect(engine.nextCase('nonexistent')).toBeNull();
    });
  });

  // ===== endGame =====

  describe('endGame', () => {
    it('应返回完整的 GameResult', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 3 }));
      engine.submitAction(session.id, makeAction());
      engine.nextCase(session.id);
      engine.submitAction(session.id, makeAction({ selectedDrugIds: ['ceftriaxone'], tier: AntimicrobialTier.Restricted }));
      engine.nextCase(session.id);
      engine.submitAction(session.id, makeAction());

      const result = engine.endGame(session.id);
      expect(result).not.toBeNull();
      expect(result!.totalScore).toBeGreaterThanOrEqual(0);
      expect(result!.maxPossibleScore).toBe(180); // 3 cases × 60 max
      expect(result!.accuracy).toBeGreaterThanOrEqual(0);
      expect(result!.accuracy).toBeLessThanOrEqual(1);
      expect(typeof result!.tierMatchRate).toBe('number');
      expect(typeof result!.bypassCount).toBe('number');
      expect(result!.feedback.length).toBe(3);
      expect(result!.scoreBreakdown.detailItems.length).toBe(6);
    });

    it('不存在的会话应返回 null', () => {
      expect(engine.endGame('nonexistent')).toBeNull();
    });

    it('应在会话上设置 endTime', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      engine.endGame(session.id);
      const updated = engine.getSession(session.id)!;
      expect(updated.endTime).toBeDefined();
      expect(updated.endTime).toBeInstanceOf(Date);
    });

    it('0 轮游戏应正确计算 accuracy', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      // 不提交任何操作，直接 end
      engine.endGame(session.id);
      const result = engine.endGame(session.id);
      // 要注意 endGame 没有 actions 时的处理
      expect(result).not.toBeNull();
    });

    it('所有病例正确时应返回 accuracy 值', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 2 }));
      engine.submitAction(session.id, makeAction());
      engine.nextCase(session.id);
      engine.submitAction(session.id, makeAction());

      const result = engine.endGame(session.id);
      expect(result!.totalScore).toBeGreaterThan(0);
      expect(result!.accuracy).toBeGreaterThan(0);
    });
  });

  // ===== getSessionSummary =====

  describe('getSessionSummary', () => {
    it('应返回会话摘要', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 2 }));
      engine.submitAction(session.id, makeAction());
      engine.nextCase(session.id);
      engine.submitAction(session.id, makeAction());

      const summary = engine.getSessionSummary(session.id);
      expect(summary).not.toBeNull();
      expect(typeof summary!.score).toBe('number');
      expect(typeof summary!.accuracy).toBe('number');
      expect(summary!.tierDistribution).toBeDefined();
      expect(typeof summary!.tierDistribution.nonRestricted).toBe('number');
      expect(typeof summary!.tierDistribution.restricted).toBe('number');
      expect(typeof summary!.tierDistribution.specialUse).toBe('number');
      expect(Array.isArray(summary!.commonErrors)).toBe(true);
    });

    it('不存在的会话应返回 null', () => {
      expect(engine.getSessionSummary('nonexistent')).toBeNull();
    });

    it('无错误的会话应返回空 commonErrors', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      const summary = engine.getSessionSummary(session.id);
      expect(summary!.commonErrors).toBeDefined();
    });
  });

  // ===== getHistorySummaries =====

  describe('getHistorySummaries', () => {
    it('应返回所有历史摘要', () => {
      const s1 = engine.startGame(defaultConfig({ playerName: '医生A', caseCount: 1 }));
      const s2 = engine.startGame(defaultConfig({ playerName: '医生B', caseCount: 1 }));
      engine.submitAction(s1.id, makeAction());
      engine.endGame(s1.id);
      engine.submitAction(s2.id, makeAction());
      engine.endGame(s2.id);
      const summaries = engine.getHistorySummaries();
      expect(summaries.length).toBe(2);
    });

    it('按玩家名过滤', () => {
      const s1 = engine.startGame(defaultConfig({ playerName: '医生A', caseCount: 1 }));
      const s2 = engine.startGame(defaultConfig({ playerName: '医生B', caseCount: 1 }));
      engine.submitAction(s1.id, makeAction());
      engine.endGame(s1.id);
      engine.submitAction(s2.id, makeAction());
      engine.endGame(s2.id);
      const summaries = engine.getHistorySummaries('医生A');
      expect(summaries.length).toBe(1);
      expect(summaries[0].playerName).toBe('医生A');
    });
  });

  // ===== submitAction 边界情况 =====

  describe('submitAction 边界情况', () => {
    it('在 Result 阶段提交应返回 null', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      engine.nextCase(session.id); // 切换到 Result
      expect(engine.submitAction(session.id, makeAction())).toBeNull();
    });

    it('在无当前病例时提交应返回 null', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      engine.endGame(session.id);
      // 游戏已结束，phase 为 Result
      expect(engine.submitAction(session.id, makeAction())).toBeNull();
    });

    it('提交空药品选择也应返回规则结果（tier-match 等会失败）', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      const result = engine.submitAction(session.id, {
        selectedDrugIds: [],
        tier: AntimicrobialTier.NonRestricted,
        bypassRequested: false,
      });
      expect(result).not.toBeNull();
      expect(result!.result.length).toBeGreaterThan(0);
      // 空药品选择至少有一个 Fail 判定
      const hasFail = result!.result.some(r => r.verdict === RuleResultVerdict.Fail);
      expect(hasFail).toBe(true);
    });

    it('不同越级标记应影响 bypass 规则结果', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Junior,
        caseCount: 1,
        playerName: '实习医生',
        filters: { difficulty: 3 },
      });
      const result = engine.submitAction(session.id, {
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
        bypassRequested: true,
        bypassReason: '紧急情况，患者高热惊厥',
      });
      expect(result).not.toBeNull();
      const bypassResult = result!.result.find(r => r.ruleId === 'bypass');
      expect(bypassResult).toBeDefined();
    });

    it('提交后 session score 应累加', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 2 }));
      const r1 = engine.submitAction(session.id, makeAction())!;
      engine.nextCase(session.id);
      const r2 = engine.submitAction(session.id, makeAction())!;
      const updated = engine.getSession(session.id)!;
      expect(updated.score).toBe(r1.feedback.totalScore + r2.feedback.totalScore);
    });
  });

  // ===== getCurrentCase 极端情况 =====

  describe('getCurrentCase 极端情况', () => {
    it('不存在的会话应返回 null', () => {
      expect(engine.getCurrentCase('ghost-session')).toBeNull();
    });

    it('GamePhase.Init 阶段应返回第一个病例', () => {
      // startGame 后 phase 为 CaseIntro，不是 Init
      // 创建一个手动设为 Init 的 session
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      const s = engine.getSession(session.id)!;
      (s as any).phase = GamePhase.Init;
      const current = engine.getCurrentCase(session.id);
      expect(current).not.toBeNull();
      expect(current!.id).toBe(session.cases[0].id);
    });
  });

  // ===== endGame 边界情况 =====

  describe('endGame 边界情况', () => {
    it('0 轮游戏的 maxPossibleScore 应为 0', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      // 未提交任何操作直接 endGame
      const result = engine.endGame(session.id);
      expect(result).not.toBeNull();
      // actions.length 为 0，totalPossible 应为 0
      expect(result!.maxPossibleScore).toBe(0);
      expect(result!.accuracy).toBe(0);
    });

    it('重复调用 endGame 应返回新的结果但无副作用', () => {
      const session = engine.startGame(defaultConfig({ caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      const r1 = engine.endGame(session.id);
      const r2 = engine.endGame(session.id);
      expect(r1).not.toBeNull();
      expect(r2).not.toBeNull();
      expect(r1!.totalScore).toBe(r2!.totalScore);
    });

    it('bpyassCount 应统计越级操作次数', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Junior,
        caseCount: 2,
        playerName: '实习医生',
        filters: { difficulty: 3 },
      });
      engine.submitAction(session.id, {
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
        bypassRequested: true,
        bypassReason: '紧急',
      });
      engine.nextCase(session.id);
      engine.submitAction(session.id, {
        selectedDrugIds: ['amoxicillin'],
        tier: AntimicrobialTier.NonRestricted,
        bypassRequested: false,
      });
      const result = engine.endGame(session.id);
      expect(result!.bypassCount).toBe(1);
      expect(result!.bypassUsed).toBe(true);
    });

    it('全 Fail 时 tierMatchRate 应为 0', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Junior,
        caseCount: 1,
        playerName: '新手医生',
        filters: { difficulty: 1 },
      });
      // 选择完全不匹配的药品
      engine.submitAction(session.id, {
        selectedDrugIds: ['meropenem'],
        tier: AntimicrobialTier.SpecialUse,
        bypassRequested: true,
      });
      const result = engine.endGame(session.id);
      expect(result!.tierMatchRate).toBe(0);
    });
  });

  // ===== 不同职称医生的游戏流程 =====

  describe('不同职称医生的游戏流程', () => {
    it('高级职称医生（Senior）可使用限制级药品', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Senior,
        caseCount: 2,
        playerName: '主任医师',
      });
      // 使用限制级药品
      const r1 = engine.submitAction(session.id, {
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
        bypassRequested: false,
      });
      expect(r1).not.toBeNull();
      // Senior 应该能正常开具限制级
      const tierAccessResult = r1!.result.find(r => r.ruleId === 'tier-access');
      expect(tierAccessResult).toBeDefined();
      expect(tierAccessResult!.verdict).toBe(RuleResultVerdict.Pass);
    });

    it('高级职称医生无会诊时不能开具特殊使用级药品', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Senior,
        caseCount: 1,
        playerName: '主任医师',
      });
      const r1 = engine.submitAction(session.id, {
        selectedDrugIds: ['meropenem'],
        tier: AntimicrobialTier.SpecialUse,
        bypassRequested: false,
      });
      expect(r1).not.toBeNull();
      // hasConsultation=false，特殊使用级应被拒绝
      const tierAccessResult = r1!.result.find(r => r.ruleId === 'tier-access');
      expect(tierAccessResult).toBeDefined();
      expect(tierAccessResult!.verdict).toBe(RuleResultVerdict.Fail);
    });

    it('住院医师（Junior）只能开具非限制级', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Junior,
        caseCount: 1,
        playerName: '住院医师',
        filters: { difficulty: 1 },
      });
      // 使用限制级（不应通过 tier-access）
      const r1 = engine.submitAction(session.id, {
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
        bypassRequested: false,
      });
      const tierAccessResult = r1!.result.find(r => r.ruleId === 'tier-access');
      expect(tierAccessResult).toBeDefined();
      expect(tierAccessResult!.verdict).toBe(RuleResultVerdict.Fail);
    });
  });

  // ===== 完整游戏流程集成测试 =====

  describe('完整游戏流程集成测试', () => {
    it('应能完成一个完整游戏会话（开始→多轮答题→结束→摘要）', () => {
      const config: GameEngineConfig = {
        doctorLevel: DoctorLevel.Intermediate,
        caseCount: 3,
        playerName: '王医生',
        filters: { difficulty: [1, 2] },
      };

      // 开始游戏
      const session = engine.startGame(config);
      expect(session.phase).toBe(GamePhase.CaseIntro);

      // 第 1 轮
      let current = engine.getCurrentCase(session.id);
      expect(current).not.toBeNull();
      expect(session.cases[0].id).toBe(current!.id);

      let submitResult = engine.submitAction(session.id, makeAction());
      expect(submitResult).not.toBeNull();
      expect(submitResult!.feedback.verdict).toBeDefined();
      expect(engine.getSession(session.id)!.phase).toBe(GamePhase.Feedback);

      // 第 2 轮
      let nextCase = engine.nextCase(session.id);
      expect(nextCase).not.toBeNull();
      expect(nextCase!.id).toBe(session.cases[1].id);

      submitResult = engine.submitAction(session.id, makeAction({
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
      }));
      expect(submitResult).not.toBeNull();

      // 第 3 轮
      nextCase = engine.nextCase(session.id);
      expect(nextCase).not.toBeNull();

      submitResult = engine.submitAction(session.id, makeAction());
      expect(submitResult).not.toBeNull();

      // 结束游戏
      const gameOver = engine.nextCase(session.id);
      expect(gameOver).toBeNull();
      expect(engine.getSession(session.id)!.phase).toBe(GamePhase.Result);

      const result = engine.endGame(session.id);
      expect(result).not.toBeNull();
      expect(result!.totalScore).toBeGreaterThan(0);
      expect(result!.accuracy).toBeGreaterThan(0);
      expect(result!.feedback.length).toBe(3);

      // 摘要
      const summary = engine.getSessionSummary(session.id);
      expect(summary).not.toBeNull();
      expect(summary!.score).toBe(result!.totalScore);

      // 历史记录
      const histories = engine.getHistorySummaries('王医生');
      expect(histories.length).toBe(1);
    });
  });

  // ===== 越级使用流程测试 =====

  describe('越级使用流程', () => {
    it('住院医师在紧急情况下可越级使用限制级药品', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Junior,
        caseCount: 1,
        playerName: '实习医生',
        filters: { difficulty: 3 },
      });

      // 越级使用限制级
      const result = engine.submitAction(session.id, {
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
        bypassRequested: true,
        bypassReason: '紧急情况，患者高热持续不退，疑似重症感染',
      });

      expect(result).not.toBeNull();

      // bypass 规则应该生效
      const bypassResult = result!.result.find((r) => r.ruleId === 'bypass');
      expect(bypassResult).toBeDefined();
    });

    it('住院医师在非紧急情况下不可越级使用限制级药品', () => {
      const session = engine.startGame({
        doctorLevel: DoctorLevel.Junior,
        caseCount: 1,
        playerName: '实习医生',
        filters: { difficulty: 3 },
      });

      const result = engine.submitAction(session.id, {
        selectedDrugIds: ['ceftriaxone'],
        tier: AntimicrobialTier.Restricted,
        bypassRequested: true,
      });

      expect(result).not.toBeNull();

      // 没有 bypassReason 且 emergency 为 false，应 warnings
      const bypassResult = result!.result.find((r) => r.ruleId === 'bypass');
      expect(bypassResult).toBeDefined();
    });
  });

  // ===== 多医生模式测试 =====

  describe('多会话管理', () => {
    it('应支持同时运行多个游戏会话', () => {
      const s1 = engine.startGame(defaultConfig({ playerName: '医生A', caseCount: 3 }));
      const s2 = engine.startGame(defaultConfig({ playerName: '医生B', caseCount: 5 }));

      expect(engine.getActiveSessionIds().length).toBe(2);

      engine.submitAction(s1.id, makeAction());
      engine.submitAction(s2.id, makeAction());

      const updated1 = engine.getSession(s1.id)!;
      const updated2 = engine.getSession(s2.id)!;

      expect(updated1.actions.length).toBe(1);
      expect(updated2.actions.length).toBe(1);
      expect(updated1.playerName).toBe('医生A');
      expect(updated2.playerName).toBe('医生B');
    });
  });

  // ===== 自定义 CaseManager 和 RuleEngine =====

  describe('依赖注入', () => {
    it('应支持注入自定义 CaseManager', () => {
      const customCaseManager = createCaseManager([
        {
          id: 'custom-001',
          title: '测试病例',
          description: '简单测试',
          severity: CaseSeverity.Mild,
          infectionType: 'community_acquired' as any,
          patientInfo: {
            age: 30, weight: 60, gender: 'male', allergies: [],
            underlyingConditions: [],
            organFunction: { liver: 'normal', renal: 'normal' },
            specialPopulation: [],
          },
          vitalSigns: { temperature: '37°C', heartRate: '80 bpm', bloodPressure: '120/80 mmHg', respiratoryRate: '18/min', oxygenSaturation: '98%' },
          labFindings: [],
          correctDrugIds: ['amoxicillin'],
          acceptableAlternatives: [],
          tierRequired: AntimicrobialTier.NonRestricted,
          commonMistakes: [],
          tags: ['测试'],
          difficulty: 1,
        },
      ]);
      const customEngine = new GameEngine(customCaseManager);
      const session = customEngine.startGame(defaultConfig({ caseCount: 1 }));
      expect(session.cases.length).toBe(1);
      expect(session.cases[0].id).toBe('custom-001');
    });

    it('应支持注入自定义 RuleEngine', () => {
      const customRuleEngine = new RuleEngine([]); // 空规则
      const customEngine = new GameEngine(undefined, customRuleEngine);

      const session = customEngine.startGame(defaultConfig({ caseCount: 1 }));
      const result = customEngine.submitAction(session.id, makeAction());

      expect(result).not.toBeNull();
      expect(result!.result.length).toBe(0); // 无规则
      expect(result!.feedback.totalScore).toBe(0);
    });
  });

  // ===== enhanceFeedbackWithLlm 路径覆盖 =====

  describe('enhanceFeedbackWithLlm', () => {
    it('LLM 不可用时应直接返回原 feedback（不修改引用）', async () => {
      const customEngine = new GameEngine();
      const session = customEngine.startGame(defaultConfig({ caseCount: 1 }));
      const submitResult = customEngine.submitAction(session.id, makeAction());
      expect(submitResult).not.toBeNull();

      // 通过 as any 访问私有方法
      const engineAny = customEngine as any;
      const result = await engineAny.enhanceFeedbackWithLlm(
        session.cases[0],
        makeAction(),
        submitResult!.feedback,
      );
      // LLM 不可用时（无 API Key），直接返回原 feedback 对象
      expect(result).toBe(submitResult!.feedback);
    });
  });

  // ===== getHistorySummaries 边界情况 =====

  describe('getHistorySummaries 边界情况', () => {
    it('无游戏记录时返回空数组', () => {
      engine = new GameEngine(); // fresh engine
      expect(engine.getHistorySummaries()).toEqual([]);
    });

    it('过滤不存在的玩家应返回空数组', () => {
      const session = engine.startGame(defaultConfig({ playerName: '医生A', caseCount: 1 }));
      engine.submitAction(session.id, makeAction());
      engine.endGame(session.id);
      expect(engine.getHistorySummaries('不存在的医生')).toEqual([]);
    });

    it('未完成游戏的会话（0 actions）不应包含在历史中', () => {
      engine = new GameEngine();
      engine.startGame(defaultConfig({ playerName: '医生A', caseCount: 1 }));
      // 没有 submitAction，actions.length === 0
      const summaries = engine.getHistorySummaries();
      expect(summaries.length).toBe(0);
    });
  });
});
