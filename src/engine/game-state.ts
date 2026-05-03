import { v4 as uuidv4 } from 'uuid';
import {
  AntimicrobialTier,
  CaseScenario,
  DoctorLevel,
  Drug,
  Feedback,
  GameAction,
  GamePhase,
  GameResult,
  GameSession,
  GameSummary,
  RuleResultVerdict,
  ScoreBreakdown,
  TierDistribution,
  ErrorPattern,
} from '../shared/types.js';
import { getDrugById } from './classification.js';
import { RuleEngine, RuleContext, DEFAULT_RULES } from './rules.js';
import { createCaseManager, CaseFilter, CaseManager } from '../cases/case-manager.js';
import { FeedbackGenerator } from '../llm/feedback.js';

// ===== Game Engine Configuration =====

export interface GameEngineConfig {
  doctorLevel: DoctorLevel;
  caseCount: number;
  filters?: CaseFilter;
  playerName?: string;
  emergency?: boolean;
  hasConsultation?: boolean;
  isOutpatient?: boolean;
}

// ===== Helper Functions =====

function generateExplanation(verdict: Feedback['verdict']): string {
  switch (verdict) {
    case 'perfect':
      return '完美！你的用药选择完全符合抗菌药物临床应用指导原则。';
    case 'good':
      return '基本合理，但存在一些需要注意的地方，请阅读反馈详情。';
    case 'fair':
      return '用药方案存在一定问题，请仔细阅读每条规则反馈。';
    case 'poor':
      return '用药选择存在重大问题，建议重新学习相关指南。';
  }
}

function getErrorSuggestion(ruleId: string): string {
  const suggestions: Record<string, string> = {
    'tier-match': '注意药品级别与病情严重程度的匹配，轻症优先使用非限制级，危重感染应及时升级',
    'tier-access': '确认你的处方权限范围，必要时请上级医师或抗感染专家会诊',
    'bypass': '越级使用须符合紧急抢救条件，并24小时内补办审批手续',
    'combination': '注意药物联用的协同效应和可能出现的拮抗作用',
    'spectrum-match': '确保所选药品的抗菌谱覆盖感染部位的可能病原菌',
    'contraindication': '用药前仔细核对患者过敏史、基础疾病和器官功能状态',
  };
  return suggestions[ruleId] ?? '请参考《抗菌药物临床应用指导原则》';
}

function sumResultsByRule(
  actions: GameSession['actions'],
  ruleId: string,
): number {
  return actions.reduce((sum, a) => {
    const result = a.result.find((r) => r.ruleId === ruleId);
    return sum + (result?.score ?? 0);
  }, 0);
}

// ===== GameEngine Class =====

export class GameEngine {
  private sessions: Map<string, GameSession>;
  private caseManager: CaseManager;
  private ruleEngine: RuleEngine;

  constructor(
    caseManager?: CaseManager,
    ruleEngine?: RuleEngine,
  ) {
    this.sessions = new Map();
    this.caseManager = caseManager ?? createCaseManager();
    this.ruleEngine = ruleEngine ?? new RuleEngine(DEFAULT_RULES);
  }

  // ===== Session Management =====

  /**
   * 获取所有活跃游戏会话的 ID 列表
   */
  getActiveSessionIds(): string[] {
    return Array.from(this.sessions.keys());
  }

  /**
   * 获取指定游戏会话
   */
  getSession(sessionId: string): GameSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * 删除游戏会话
   */
  deleteSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  // ===== 1. startGame =====

  /**
   * 开始新游戏：初始化 GameSession，随机抽取病例，设置初始状态为 CaseIntro
   */
  startGame(config: GameEngineConfig): GameSession {
    const cases = this.caseManager.getRandomCases(config.caseCount, config.filters);

    if (cases.length === 0) {
      throw new Error('没有符合条件的病例，请调整筛选条件');
    }

    const session: GameSession = {
      id: uuidv4(),
      playerName: config.playerName ?? '未知玩家',
      doctorLevel: config.doctorLevel,
      cases,
      currentCaseIndex: 0,
      phase: GamePhase.CaseIntro,
      actions: [],
      score: 0,
      tierDistribution: {
        nonRestricted: 0,
        restricted: 0,
        specialUse: 0,
      },
      startTime: new Date(),
    };

    this.sessions.set(session.id, session);
    return session;
  }

  // ===== 2. getCurrentCase =====

  /**
   * 获取当前正在处理的病例
   */
  getCurrentCase(sessionId: string): CaseScenario | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    if (session.phase === GamePhase.Result) return null;

    const current = session.cases[session.currentCaseIndex];
    return current ?? null;
  }

  // ===== 3. submitAction =====

  /**
   * 提交当前病例的用药选择，运行规则引擎，生成反馈
   *
   * 返回结果中包含：
   * - result: 所有规则的判定结果
   * - feedback: 综合反馈对象
   * - session: 更新后的游戏会话
   */
  submitAction(
    sessionId: string,
    action: GameAction,
  ): { result: ReturnType<RuleEngine['evaluateAll']>; feedback: Feedback; session: GameSession } | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const currentCase = this.getCurrentCase(sessionId);
    if (!currentCase) return null;

    // 创建规则上下文
    const context: RuleContext = {
      doctorLevel: session.doctorLevel,
      emergency: action.bypassRequested,
      hasConsultation: false,
      isOutpatient: false,
    };

    // 运行所有规则
    const results = this.ruleEngine.evaluateAll(currentCase, action, context);

    // 计算本轮得分
    const roundScore = results.reduce((sum, r) => sum + r.score, 0);

    // 更新分级分布
    const tierDist = { ...session.tierDistribution };
    if (action.tier === AntimicrobialTier.NonRestricted) tierDist.nonRestricted++;
    else if (action.tier === AntimicrobialTier.Restricted) tierDist.restricted++;
    else if (action.tier === AntimicrobialTier.SpecialUse) tierDist.specialUse++;

    // 记录本轮操作
    session.actions.push({
      caseId: currentCase.id,
      action,
      result: results,
      score: roundScore,
    });

    session.score += roundScore;
    session.tierDistribution = tierDist;
    session.phase = GamePhase.Feedback;

    // 生成反馈
    const feedback = this.generateFeedback(currentCase, results, action);

    return { result: results, feedback, session };
  }

  // ===== 4. nextCase =====

  /**
   * 前进到下一病例。若已到最后一题，切换到 Result 阶段并返回 null。
   */
  nextCase(sessionId: string): CaseScenario | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const nextIndex = session.currentCaseIndex + 1;

    if (nextIndex >= session.cases.length) {
      session.phase = GamePhase.Result;
      return null;
    }

    session.currentCaseIndex = nextIndex;
    session.phase = GamePhase.CaseIntro;
    return session.cases[nextIndex];
  }

  // ===== 5. endGame =====

  /**
   * 结束游戏，计算最终结果
   */
  endGame(sessionId: string): GameResult | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    session.endTime = new Date();
    session.phase = GamePhase.Result;

    const totalCases = session.actions.length;
    const totalPossible = totalCases * 60; // 6 条规则 × 10 分满分
    const totalScore = session.score;
    const accuracy = totalPossible > 0
      ? Math.round((totalScore / totalPossible) * 10000) / 10000
      : 0;

    // 计算无 Fail 判定的轮次比例
    const tiersMatchCount = session.actions.filter((a) =>
      a.result.every((r) => r.verdict !== RuleResultVerdict.Fail),
    ).length;
    const tierMatchRate = session.actions.length > 0
      ? tiersMatchCount / session.actions.length
      : 0;

    const bypassCount = session.actions.filter((a) => a.action.bypassRequested).length;

    // 按规则汇总得分
    const tierMatchScore = sumResultsByRule(session.actions, 'tier-match');
    const bypassScore = sumResultsByRule(session.actions, 'bypass');
    const combinationScore = sumResultsByRule(session.actions, 'combination');

    const scoreBreakdown: ScoreBreakdown = {
      baseScore: totalScore,
      tierMatchScore,
      bypassScore,
      deescalationScore: 0,
      combinationScore,
      timeBonus: 0,
      totalScore,
      detailItems: [
        { label: '阶梯匹配', score: tierMatchScore, reason: '药品级别与病情严重程度匹配评分' },
        { label: '处方权限', score: sumResultsByRule(session.actions, 'tier-access'), reason: '处方权限合规评分' },
        { label: '越级使用', score: bypassScore, reason: '越级使用合理性评分' },
        { label: '药物联用', score: combinationScore, reason: '联用合理性评分（协同/拮抗/重复）' },
        { label: '抗菌谱覆盖', score: sumResultsByRule(session.actions, 'spectrum-match'), reason: '抗菌谱病原菌覆盖评分' },
        { label: '禁忌检查', score: sumResultsByRule(session.actions, 'contraindication'), reason: '患者禁忌与用药安全评分' },
      ],
    };

    // 构建每轮反馈列表
    const feedbacks: Feedback[] = session.actions.map((a) => {
      const caseSc = session.cases.find((c) => c.id === a.caseId);
      return this.generateFeedback(caseSc ?? session.cases[0], a.result, a.action);
    });

    return {
      totalScore,
      maxPossibleScore: totalPossible,
      accuracy,
      tierMatchRate,
      bypassUsed: bypassCount > 0,
      bypassCount,
      feedback: feedbacks,
      scoreBreakdown,
    };
  }

  // ===== 6. getSessionSummary =====

  /**
   * 获取会话摘要：总分、准确率、分级分布、常见错误模式
   */
  getSessionSummary(sessionId: string): {
    score: number;
    accuracy: number;
    tierDistribution: TierDistribution;
    commonErrors: ErrorPattern[];
  } | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const totalCases = session.actions.length;
    const totalPossible = totalCases * 60;
    const accuracy = totalPossible > 0
      ? Math.round((session.score / totalPossible) * 10000) / 10000
      : 0;

    // 提取常见错误模式
    const errorMap = new Map<string, { count: number; examples: string[] }>();

    for (const action of session.actions) {
      for (const result of action.result) {
        if (result.verdict === RuleResultVerdict.Fail || result.verdict === RuleResultVerdict.Warning) {
          const key = `${result.ruleId}: ${result.message.slice(0, 20)}`;
          if (!errorMap.has(key)) {
            errorMap.set(key, { count: 0, examples: [] });
          }
          const entry = errorMap.get(key)!;
          entry.count++;
          if (entry.examples.length < 3) {
            entry.examples.push(result.message);
          }
        }
      }
    }

    const commonErrors: ErrorPattern[] = Array.from(errorMap.entries())
      .map(([key, data]) => {
        const ruleId = key.split(':')[0];
        return {
          pattern: key,
          frequency: data.count,
          examples: data.examples,
          suggestion: getErrorSuggestion(ruleId),
        };
      })
      .sort((a, b) => b.frequency - a.frequency);

    return {
      score: session.score,
      accuracy,
      tierDistribution: { ...session.tierDistribution },
      commonErrors,
    };
  }

  // ===== 7. getHistorySummaries =====

  /**
   * 获取指定玩家的历史游戏摘要列表
   */
  getHistorySummaries(playerName?: string): GameSummary[] {
    const summaries: GameSummary[] = [];

    for (const session of this.sessions.values()) {
      if (playerName && session.playerName !== playerName) continue;
      if (session.actions.length === 0) continue;

      const totalPossible = session.actions.length * 60;
      const accuracy = totalPossible > 0
        ? Math.round((session.score / totalPossible) * 10000) / 10000
        : 0;

      summaries.push({
        id: session.id,
        playerName: session.playerName,
        date: session.startTime,
        totalCases: session.actions.length,
        totalScore: session.score,
        maxPossibleScore: totalPossible,
        accuracy,
        doctorLevel: session.doctorLevel,
      });
    }

    return summaries.sort(
      (a, b) => b.date.getTime() - a.date.getTime(),
    );
  }

  // ===== Private: Feedback Generation =====

  private generateFeedback(
    caseScenario: CaseScenario,
    results: ReturnType<RuleEngine['evaluateAll']>,
    action: GameAction,
  ): Feedback {
    const hasFail = results.some((r) => r.verdict === RuleResultVerdict.Fail);
    const hasWarning = results.some((r) => r.verdict === RuleResultVerdict.Warning);
    const allPass = results.every(
      (r) => r.verdict === RuleResultVerdict.Pass || r.verdict === RuleResultVerdict.NotApplicable,
    );

    let verdict: Feedback['verdict'];
    if (allPass) verdict = 'perfect';
    else if (!hasFail) verdict = 'good';
    else if (hasFail && hasWarning) verdict = 'fair';
    else verdict = 'poor';

    const totalScore = results.reduce((sum, r) => sum + r.score, 0);
    const tierMatch = results.some(
      (r) => r.ruleId === 'tier-match' && r.verdict === RuleResultVerdict.Pass,
    );

    const correctDrugs: Drug[] = caseScenario.correctDrugIds
      .map((id) => getDrugById(id))
      .filter((d): d is Drug => d !== undefined);

    const failedResults = results.filter(
      (r) => r.verdict === RuleResultVerdict.Fail || r.verdict === RuleResultVerdict.Warning,
    );
    const improvementTips = failedResults.map((r) => `${r.ruleName}：${r.message}`);

    return {
      verdict,
      totalScore,
      tierMatch,
      bypassUsed: action.bypassRequested,
      ruleResults: results,
      correctDrugs,
      explanation: generateExplanation(verdict),
      improvementTips,
    };
  }

  // ===== Private: LLM Enhanced Feedback =====

  private llmFeedbackGen: FeedbackGenerator | null = null;

  private getLlmFeedbackGen(): FeedbackGenerator {
    if (!this.llmFeedbackGen) {
      this.llmFeedbackGen = new FeedbackGenerator();
    }
    return this.llmFeedbackGen;
  }

  /**
   * 对已生成的 Feedback 进行 LLM 增强（可选异步调用）。
   *
   * LLM 可用时：
   * - 在 ruleResults 基础上生成更自然的解释（llmExplanation）
   * - 生成个性化的改进建议（llmImprovementTips）
   * - 为第一个正确答案生成患者用药教育文案（patientEducation）
   *
   * LLM 不可用时直接返回原 feedback，不修改任何值。
   *
   * 设计原则：规则引擎的判定（verdict/score/ruleResults）始终是核心事实，
   * LLM 仅增强文本表述，不改变任何判定结果。
   */
  async enhanceFeedbackWithLlm(
    caseScenario: CaseScenario,
    action: GameAction,
    feedback: Feedback,
  ): Promise<Feedback> {
    const gen = this.getLlmFeedbackGen();
    if (!gen.isAvailable()) {
      return feedback;
    }

    // 1. 尝试生成 LLM 增强解释
    try {
      const explanationResult = await gen.generateExplanation(
        { caseScenario, action, ruleResults: feedback.ruleResults },
        true,
      );
      if (explanationResult.source === 'llm' && explanationResult.text.length > 10) {
        feedback.llmExplanation = explanationResult.text;
      }
    } catch {
      // LLM 失败时不阻断主流程，静默忽略
    }

    // 2. 尝试生成 LLM 增强改进建议（基于 ruleResults 中的失败/警告）
    try {
      const failedResults = feedback.ruleResults
        .filter((r) => r.verdict === RuleResultVerdict.Fail || r.verdict === RuleResultVerdict.Warning);
      if (failedResults.length > 0) {
        const errorPatterns: ErrorPattern[] = failedResults.map((r) => ({
          pattern: `${r.ruleId}: ${r.message.slice(0, 30)}`,
          frequency: 1,
          examples: [r.message],
          suggestion: r.details ?? '请参考抗菌药物临床应用指导原则',
        }));
        const tipsResult = await gen.generateImprovementTips(errorPatterns, true);
        if (tipsResult.source === 'llm' && tipsResult.items.length > 0) {
          feedback.llmImprovementTips = tipsResult.items;
        }
      }
    } catch {
      // 静默忽略
    }

    // 3. 尝试为第一个正确答案生成患者教育文案
    try {
      const firstCorrectDrug = feedback.correctDrugs[0];
      if (firstCorrectDrug) {
        const eduResult = await gen.generatePatientEducation(
          { drug: firstCorrectDrug, caseScenario },
          true,
        );
        if (eduResult.source === 'llm' && eduResult.text.length > 10) {
          feedback.patientEducation = eduResult.text;
        } else {
          // LLM 不可用时使用回退模板
          feedback.patientEducation = eduResult.text;
        }
      }
    } catch {
      // 静默忽略
    }

    return feedback;
  }
}
