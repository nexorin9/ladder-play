import { CaseScenario, CaseSeverity, InfectionType, AntimicrobialTier } from '../shared/types.js';
import { PRESET_CASES } from './preset-cases.js';
import { v4 as uuidv4 } from 'uuid';

export interface CaseFilter {
  difficulty?: number | number[];
  severity?: CaseSeverity | CaseSeverity[];
  infectionType?: InfectionType | InfectionType[];
  tierRequired?: AntimicrobialTier | AntimicrobialTier[];
  tags?: string[];
  maxDifficulty?: number;
  minDifficulty?: number;
}

export interface CaseManager {
  /** 获取全部可用病例 */
  getAllCases(): CaseScenario[];
  /** 按 ID 查找病例 */
  getCaseById(id: string): CaseScenario | undefined;
  /** 按难度筛选 */
  getCasesByDifficulty(level: number): CaseScenario[];
  /** 随机抽取指定数量的病例，支持过滤 */
  getRandomCases(count: number, filters?: CaseFilter): CaseScenario[];
  /** 获取所有标签 */
  getAllTags(): string[];
  /** 获取所有感染类型 */
  getAllInfectionTypes(): InfectionType[];
  /** 获取所有难度级别 */
  getAllDifficulties(): number[];
  /** 获取所有严重度 */
  getAllSeverities(): CaseSeverity[];
  /** 获取所有药品级别 */
  getAllTiers(): AntimicrobialTier[];
  /** 标记病例已使用（避免同一局重复） */
  markCaseUsed(id: string): void;
  /** 重置已使用标记 */
  resetUsedCases(): void;
  /** 获取已使用病例 ID 列表 */
  getUsedCaseIds(): string[];
  /** 统计病例库信息 */
  getStats(): { total: number; byDifficulty: Record<number, number>; bySeverity: Record<string, number>; byTier: Record<string, number> };
  /** 添加自定义病例 */
  addCase(c: CaseScenario): CaseScenario;
  /** 更新已有病例 */
  updateCase(id: string, updates: Partial<CaseScenario>): CaseScenario | undefined;
  /** 删除病例 */
  deleteCase(id: string): boolean;
}

export function createCaseManager(initialCases: CaseScenario[] = PRESET_CASES): CaseManager {
  const usedCaseIds = new Set<string>();
  // Clone so we can safely mutate without affecting the original reference
  const cases: CaseScenario[] = [...initialCases];

  function getAllCases(): CaseScenario[] {
    return [...cases];
  }

  function getCaseById(id: string): CaseScenario | undefined {
    return cases.find((c) => c.id === id);
  }

  function getCasesByDifficulty(level: number): CaseScenario[] {
    return cases.filter((c) => c.difficulty === level);
  }

  function matchesFilter(c: CaseScenario, filter: CaseFilter): boolean {
    if (filter.difficulty !== undefined) {
      const levels = Array.isArray(filter.difficulty) ? filter.difficulty : [filter.difficulty];
      if (!levels.includes(c.difficulty)) return false;
    }
    if (filter.minDifficulty !== undefined && c.difficulty < filter.minDifficulty) return false;
    if (filter.maxDifficulty !== undefined && c.difficulty > filter.maxDifficulty) return false;
    if (filter.severity !== undefined) {
      const severities = Array.isArray(filter.severity) ? filter.severity : [filter.severity];
      if (!severities.includes(c.severity)) return false;
    }
    if (filter.infectionType !== undefined) {
      const types = Array.isArray(filter.infectionType) ? filter.infectionType : [filter.infectionType];
      if (!types.includes(c.infectionType)) return false;
    }
    if (filter.tierRequired !== undefined) {
      const tiers = Array.isArray(filter.tierRequired) ? filter.tierRequired : [filter.tierRequired];
      if (!tiers.includes(c.tierRequired)) return false;
    }
    if (filter.tags !== undefined && filter.tags.length > 0) {
      const hasTag = filter.tags.some((tag) => c.tags.includes(tag));
      if (!hasTag) return false;
    }
    return true;
  }

  function getRandomCases(count: number, filters?: CaseFilter): CaseScenario[] {
    const available = filters
      ? cases.filter((c) => matchesFilter(c, filters) && !usedCaseIds.has(c.id))
      : cases.filter((c) => !usedCaseIds.has(c.id));

    // 无可用病例时重置标记
    if (available.length === 0) {
      usedCaseIds.clear();
      const resetAvailable = filters
        ? cases.filter((c) => matchesFilter(c, filters))
        : [...cases];
      return shuffleAndTake(resetAvailable, count);
    }

    return shuffleAndTake(available, count);
  }

  function shuffleAndTake(source: CaseScenario[], count: number): CaseScenario[] {
    const shuffled = [...source];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const actualCount = Math.min(count, shuffled.length);
    const selected = shuffled.slice(0, actualCount);
    selected.forEach((c) => usedCaseIds.add(c.id));
    return selected;
  }

  function getAllTags(): string[] {
    const tagSet = new Set<string>();
    cases.forEach((c) => c.tags.forEach((t) => tagSet.add(t)));
    return Array.from(tagSet).sort();
  }

  function getAllInfectionTypes(): InfectionType[] {
    const typeSet = new Set<InfectionType>();
    cases.forEach((c) => typeSet.add(c.infectionType));
    return Array.from(typeSet);
  }

  function getAllDifficulties(): number[] {
    const diffSet = new Set<number>();
    cases.forEach((c) => diffSet.add(c.difficulty));
    return Array.from(diffSet).sort();
  }

  function getAllSeverities(): CaseSeverity[] {
    const sevSet = new Set<CaseSeverity>();
    cases.forEach((c) => sevSet.add(c.severity));
    return Array.from(sevSet);
  }

  function getAllTiers(): AntimicrobialTier[] {
    const tierSet = new Set<AntimicrobialTier>();
    cases.forEach((c) => tierSet.add(c.tierRequired));
    return Array.from(tierSet);
  }

  function markCaseUsed(id: string): void {
    usedCaseIds.add(id);
  }

  function resetUsedCases(): void {
    usedCaseIds.clear();
  }

  function getUsedCaseIds(): string[] {
    return Array.from(usedCaseIds);
  }

  function getStats(): { total: number; byDifficulty: Record<number, number>; bySeverity: Record<string, number>; byTier: Record<string, number> } {
    const byDifficulty: Record<number, number> = {};
    const bySeverity: Record<string, number> = {};
    const byTier: Record<string, number> = {};

    cases.forEach((c) => {
      byDifficulty[c.difficulty] = (byDifficulty[c.difficulty] || 0) + 1;
      bySeverity[c.severity] = (bySeverity[c.severity] || 0) + 1;
      byTier[c.tierRequired] = (byTier[c.tierRequired] || 0) + 1;
    });

    return { total: cases.length, byDifficulty, bySeverity, byTier };
  }

  function addCase(c: CaseScenario): CaseScenario {
    cases.push(c);
    return c;
  }

  function updateCase(id: string, updates: Partial<CaseScenario>): CaseScenario | undefined {
    const idx = cases.findIndex((c) => c.id === id);
    if (idx === -1) return undefined;
    cases[idx] = { ...cases[idx], ...updates };
    return cases[idx];
  }

  function deleteCase(id: string): boolean {
    const idx = cases.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    cases.splice(idx, 1);
    return true;
  }

  return {
    getAllCases,
    getCaseById,
    getCasesByDifficulty,
    getRandomCases,
    getAllTags,
    getAllInfectionTypes,
    getAllDifficulties,
    getAllSeverities,
    getAllTiers,
    markCaseUsed,
    resetUsedCases,
    getUsedCaseIds,
    getStats,
    addCase,
    updateCase,
    deleteCase,
  };
}
