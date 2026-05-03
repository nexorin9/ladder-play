import {
  ProfileStyle,
  PlayerProfile,
  ErrorPattern,
  TierDistribution,
  GameSession,
  RuleResultVerdict,
} from '../shared/types.js';

// ===== ComparisonReport Interface =====

export interface ComparisonReport {
  playerName: string;
  playerStyle: ProfileStyle;
  overallRank: number;
  totalPlayers: number;
  accuracyPercentile: number;
  tierDistributionComparison: {
    nonRestricted: { player: number; average: number; deviation: number };
    restricted: { player: number; average: number; deviation: number };
    specialUse: { player: number; average: number; deviation: number };
  };
  commonErrorsComparison: {
    playerErrorCount: number;
    averageErrorCount: number;
    isAboveAverage: boolean;
  };
  strengthsComparison: string[];
  improvementsComparison: string[];
}

// ===== Scaling Constants =====

const MAX_POSSIBLE_PER_ROUND = 60; // 6 rules × 10 base points

// ===== Profiler Class =====

export class Profiler {
  /**
   * 分析玩家历史游戏的药品级别选择分布
   */
  analyzeTierDistribution(sessions: GameSession[]): TierDistribution {
    const total: TierDistribution = {
      nonRestricted: 0,
      restricted: 0,
      specialUse: 0,
    };

    for (const session of sessions) {
      total.nonRestricted += session.tierDistribution.nonRestricted;
      total.restricted += session.tierDistribution.restricted;
      total.specialUse += session.tierDistribution.specialUse;
    }

    return total;
  }

  /**
   * 计算总体准确率（所有操作得分之和 / 满分之和）
   */
  analyzeAccuracy(sessions: GameSession[]): number {
    let totalScore = 0;
    let totalPossible = 0;

    for (const session of sessions) {
      totalScore += session.score;
      totalPossible += session.actions.length * MAX_POSSIBLE_PER_ROUND;
    }

    if (totalPossible <= 0) return 0;
    return Math.round((totalScore / totalPossible) * 10000) / 10000;
  }

  /**
   * 分析常见错误模式，按频率排序
   */
  analyzeCommonErrors(sessions: GameSession[]): ErrorPattern[] {
    const errorMap = new Map<string, { count: number; examples: string[] }>();

    for (const session of sessions) {
      for (const action of session.actions) {
        for (const result of action.result) {
          if (
            result.verdict === RuleResultVerdict.Fail ||
            result.verdict === RuleResultVerdict.Warning
          ) {
            const key = `${result.ruleId}:${result.ruleName}`;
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
    }

    const commonErrors: ErrorPattern[] = Array.from(errorMap.entries())
      .map(([key, data]) => {
        const ruleId = key.split(':')[0];
        return {
          pattern: key,
          frequency: data.count,
          examples: data.examples,
          suggestion: this.getErrorSuggestion(ruleId),
        };
      })
      .sort((a, b) => b.frequency - a.frequency);

    return commonErrors;
  }

  /**
   * 基于多维指标判定用药风格
   */
  determineStyle(
    accuracy: number,
    tierDistribution: TierDistribution,
    commonErrors: ErrorPattern[],
    totalGames: number,
  ): ProfileStyle {
    const totalSelections =
      tierDistribution.nonRestricted +
      tierDistribution.restricted +
      tierDistribution.specialUse;

    if (totalSelections === 0) return ProfileStyle.Conservative;

    const nonRestrictedRatio = tierDistribution.nonRestricted / totalSelections;
    const specialUseRatio = tierDistribution.specialUse / totalSelections;
    const errorCount = commonErrors.reduce((sum, e) => sum + e.frequency, 0);
    const avgErrorsPerGame = totalGames > 0 ? errorCount / totalGames : 0;

    // Score each style independently
    const scores: Record<ProfileStyle, number> = {
      [ProfileStyle.Conservative]: 0,
      [ProfileStyle.Aggressive]: 0,
      [ProfileStyle.Precise]: 0,
      [ProfileStyle.Experienced]: 0,
      [ProfileStyle.Erratic]: 0,
    };

    // Conservative: majority non-restricted, low error rate
    if (nonRestrictedRatio >= 0.4 && avgErrorsPerGame <= 1) scores[ProfileStyle.Conservative] += 3;
    if (nonRestrictedRatio >= 0.5) scores[ProfileStyle.Conservative] += 2;
    if (nonRestrictedRatio >= 0.4 && specialUseRatio < 0.15) scores[ProfileStyle.Conservative] += 1;

    // Aggressive: high special-use ratio
    if (specialUseRatio >= 0.3) scores[ProfileStyle.Aggressive] += 3;
    if (specialUseRatio >= 0.4) scores[ProfileStyle.Aggressive] += 2;
    if (nonRestrictedRatio < 0.2) scores[ProfileStyle.Aggressive] += 1;

    // Precise: high accuracy, low error count
    if (accuracy >= 0.8) scores[ProfileStyle.Precise] += 3;
    if (accuracy >= 0.9) scores[ProfileStyle.Precise] += 2;
    if (avgErrorsPerGame <= 0.5) scores[ProfileStyle.Precise] += 1;

    // Experienced: good accuracy, diverse tier coverage, sufficient games
    if (accuracy >= 0.7) scores[ProfileStyle.Experienced] += 2;
    if (nonRestrictedRatio >= 0.2 && specialUseRatio >= 0.1) scores[ProfileStyle.Experienced] += 2;
    if (totalGames >= 3) scores[ProfileStyle.Experienced] += 1;

    // Erratic: low accuracy, high error rate
    if (accuracy < 0.5) scores[ProfileStyle.Erratic] += 3;
    if (avgErrorsPerGame > 2) scores[ProfileStyle.Erratic] += 2;
    if (accuracy < 0.3) scores[ProfileStyle.Erratic] += 1;

    // Find highest score among all styles
    let bestScore = 0;
    for (const score of Object.values(scores)) {
      if (score > bestScore) bestScore = score;
    }

    if (bestScore <= 0) return ProfileStyle.Conservative;

    // Tie-breaking priority: Precise > Experienced > Conservative > Aggressive > Erratic
    const stylePriority: ProfileStyle[] = [
      ProfileStyle.Precise,
      ProfileStyle.Experienced,
      ProfileStyle.Conservative,
      ProfileStyle.Aggressive,
      ProfileStyle.Erratic,
    ];

    for (const style of stylePriority) {
      if (scores[style] === bestScore) return style;
    }

    return ProfileStyle.Conservative;
  }

  /**
   * 生成可读的用药风格描述文案
   */
  generateProfileDescription(profile: PlayerProfile): string {
    const styleLabels: Record<ProfileStyle, string> = {
      [ProfileStyle.Conservative]: '谨慎保守型',
      [ProfileStyle.Aggressive]: '激进升级型',
      [ProfileStyle.Precise]: '精准选择型',
      [ProfileStyle.Experienced]: '经验丰富型',
      [ProfileStyle.Erratic]: '波动不稳定型',
    };

    const styleTexts: Record<ProfileStyle, string> = {
      [ProfileStyle.Conservative]:
        '你倾向于选择非限制使用级抗菌药物，用药风格谨慎保守，遵循「能窄不广、能低不高」的原则。这种风格在轻中度感染中安全性高，但需注意在重症感染中及时升级。',
      [ProfileStyle.Aggressive]:
        '你倾向于选择高级别抗菌药物，用药风格较为激进。在重症感染或耐药菌感染中可能合理，但需注意过度使用广谱抗菌药物可能增加耐药性和不良反应风险。',
      [ProfileStyle.Precise]:
        '你的用药选择精准，能够根据病情严重度和感染类型匹配合适级别的抗菌药物。你对各阶梯药物的适应证把握准确，体现了良好的临床药学素养。',
      [ProfileStyle.Experienced]:
        '你的用药风格成熟稳健，能够在不同病情下灵活选择各级别抗菌药物。你对降阶梯治疗、药物联用和抗菌谱覆盖有较好的把控，体现了丰富的临床经验。',
      [ProfileStyle.Erratic]:
        '你的用药选择在不同病例间波动较大，准确性不稳定。建议加强对《抗菌药物临床应用指导原则》的学习，重点关注药品级别选择、抗菌谱匹配和规范治疗。',
    };

    return `【${styleLabels[profile.style]}】${styleTexts[profile.style]}`;
  }

  /**
   * 与全体玩家比较，生成对比报告
   */
  compareWithPeers(
    profile: PlayerProfile,
    allProfiles: PlayerProfile[],
  ): ComparisonReport {
    const totalPlayers = allProfiles.length;
    const sortedByAccuracy = [...allProfiles].sort(
      (a, b) => b.accuracy - a.accuracy,
    );
    const rank =
      sortedByAccuracy.findIndex(
        (p) => p.playerName === profile.playerName,
      ) + 1;
    const accuracyPercentile =
      totalPlayers > 1
        ? Math.round(((totalPlayers - rank) / (totalPlayers - 1)) * 100)
        : 100;

    // Average tier distribution across all players
    const sumTier: TierDistribution = {
      nonRestricted: 0,
      restricted: 0,
      specialUse: 0,
    };
    for (const p of allProfiles) {
      sumTier.nonRestricted += p.tierDistribution.nonRestricted;
      sumTier.restricted += p.tierDistribution.restricted;
      sumTier.specialUse += p.tierDistribution.specialUse;
    }
    const avgTier: TierDistribution = {
      nonRestricted:
        totalPlayers > 0
          ? Math.round((sumTier.nonRestricted / totalPlayers) * 100) / 100
          : 0,
      restricted:
        totalPlayers > 0
          ? Math.round((sumTier.restricted / totalPlayers) * 100) / 100
          : 0,
      specialUse:
        totalPlayers > 0
          ? Math.round((sumTier.specialUse / totalPlayers) * 100) / 100
          : 0,
    };

    // Normalize player tier distribution
    const playerTotal =
      profile.tierDistribution.nonRestricted +
      profile.tierDistribution.restricted +
      profile.tierDistribution.specialUse;
    const playerTierNorm = playerTotal > 0
      ? {
          nonRestricted:
            Math.round(
              (profile.tierDistribution.nonRestricted / playerTotal) * 100,
            ) / 100,
          restricted:
            Math.round(
              (profile.tierDistribution.restricted / playerTotal) * 100,
            ) / 100,
          specialUse:
            Math.round(
              (profile.tierDistribution.specialUse / playerTotal) * 100,
            ) / 100,
        }
      : { nonRestricted: 0, restricted: 0, specialUse: 0 };

    // Average error count
    const avgErrorCount =
      totalPlayers > 0
        ? allProfiles.reduce(
            (sum, p) =>
              sum + p.commonErrors.reduce((s, e) => s + e.frequency, 0),
            0,
          ) / totalPlayers
        : 0;
    const playerErrorCount = profile.commonErrors.reduce(
      (sum, e) => sum + e.frequency,
      0,
    );

    return {
      playerName: profile.playerName,
      playerStyle: profile.style,
      overallRank: rank,
      totalPlayers,
      accuracyPercentile,
      tierDistributionComparison: {
        nonRestricted: {
          player: playerTierNorm.nonRestricted,
          average: avgTier.nonRestricted,
          deviation:
            Math.round(
              (playerTierNorm.nonRestricted - avgTier.nonRestricted) * 100,
            ) / 100,
        },
        restricted: {
          player: playerTierNorm.restricted,
          average: avgTier.restricted,
          deviation:
            Math.round(
              (playerTierNorm.restricted - avgTier.restricted) * 100,
            ) / 100,
        },
        specialUse: {
          player: playerTierNorm.specialUse,
          average: avgTier.specialUse,
          deviation:
            Math.round(
              (playerTierNorm.specialUse - avgTier.specialUse) * 100,
            ) / 100,
        },
      },
      commonErrorsComparison: {
        playerErrorCount,
        averageErrorCount: Math.round(avgErrorCount * 100) / 100,
        isAboveAverage: playerErrorCount > avgErrorCount,
      },
      strengthsComparison: profile.strengths,
      improvementsComparison: profile.weaknesses,
    };
  }

  /**
   * 基于玩家游戏历史构建完整画像
   */
  buildProfile(
    sessions: GameSession[],
    allProfiles?: PlayerProfile[],
  ): PlayerProfile {
    const tierDistribution = this.analyzeTierDistribution(sessions);
    const accuracy = this.analyzeAccuracy(sessions);
    const commonErrors = this.analyzeCommonErrors(sessions);
    const totalGames = sessions.length;
    const totalScore = sessions.reduce((sum, s) => sum + s.score, 0);
    const averageScore = totalGames > 0 ? Math.round(totalScore / totalGames) : 0;
    const style = this.determineStyle(
      accuracy,
      tierDistribution,
      commonErrors,
      totalGames,
    );

    // Derive strengths and weaknesses from data
    const totalSelections =
      tierDistribution.nonRestricted +
      tierDistribution.restricted +
      tierDistribution.specialUse;
    const nonRestrictedRatio =
      totalSelections > 0
        ? tierDistribution.nonRestricted / totalSelections
        : 0;
    const restrictedRatio =
      totalSelections > 0 ? tierDistribution.restricted / totalSelections : 0;
    const specialUseRatio =
      totalSelections > 0 ? tierDistribution.specialUse / totalSelections : 0;

    const strengths: string[] = [];
    const weaknesses: string[] = [];

    // Accuracy-based
    if (accuracy >= 0.85) {
      strengths.push('整体用药准确率优秀（≥85%）');
    } else if (accuracy >= 0.7) {
      strengths.push('整体用药准确率良好（≥70%）');
    } else if (accuracy < 0.5) {
      weaknesses.push('整体用药准确率偏低（<50%），需加强规范学习');
    }

    // Tier balance
    if (nonRestrictedRatio >= 0.4 && restrictedRatio >= 0.2 && specialUseRatio >= 0.1) {
      strengths.push('药品级别选择均衡，能灵活运用三个阶梯的药品');
    }
    if (nonRestrictedRatio >= 0.4 && accuracy >= 0.7) {
      strengths.push('对非限制使用级药品掌握良好，基础用药扎实');
    } else if (nonRestrictedRatio >= 0.6 && accuracy < 0.6) {
      weaknesses.push('过度依赖非限制使用级药品，可能延误重症治疗');
    }
    if (specialUseRatio >= 0.3 && accuracy >= 0.7) {
      strengths.push('对特殊使用级药品适应证把握准确');
    } else if (specialUseRatio >= 0.3 && accuracy < 0.6) {
      weaknesses.push('特殊使用级药品使用频率偏高，需注意耐药性与合规风险');
    }

    // Error patterns
    if (commonErrors.length === 0) {
      strengths.push('无明显错误模式，用药规范');
    } else {
      for (const error of commonErrors.slice(0, 2)) {
        const patternName = error.pattern.split(':')[1]?.trim() ?? error.pattern;
        weaknesses.push(
          `常见问题：${patternName}（共${error.frequency}次）`,
        );
      }
    }

    const playerName =
      sessions.length > 0 ? sessions[0].playerName : '未知玩家';

    const profile: PlayerProfile = {
      playerName,
      style,
      accuracy,
      tierDistribution: { ...tierDistribution },
      commonErrors,
      strengths: strengths.length > 0 ? strengths : ['暂无充足数据判断优势'],
      weaknesses: weaknesses.length > 0 ? weaknesses : ['暂无明显弱项'],
      totalGames,
      totalScore,
      averageScore,
    };

    return profile;
  }

  // ===== Private Helpers =====

  private getErrorSuggestion(ruleId: string): string {
    const suggestions: Record<string, string> = {
      'tier-match':
        '注意药品级别与病情严重程度的匹配，轻症优先使用非限制级，危重感染应及时升级',
      'tier-access':
        '确认你的处方权限范围，必要时请上级医师或抗感染专家会诊',
      'bypass':
        '越级使用须符合紧急抢救条件，并24小时内补办审批手续',
      'combination':
        '注意药物联用的协同效应和可能出现的拮抗作用',
      'spectrum-match':
        '确保所选药品的抗菌谱覆盖感染部位的可能病原菌',
      'contraindication':
        '用药前仔细核对患者过敏史、基础疾病和器官功能状态',
    };
    return suggestions[ruleId] ?? '请参考《抗菌药物临床应用指导原则》';
  }
}
