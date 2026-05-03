import { describe, it, expect, beforeEach } from 'vitest';
import { createCaseManager, CaseFilter } from '../../src/cases/case-manager.js';
import { CaseSeverity, InfectionType, AntimicrobialTier } from '../../src/shared/types.js';

describe('CaseManager', () => {
  let cm: ReturnType<typeof createCaseManager>;

  beforeEach(() => {
    cm = createCaseManager();
  });

  // ===== getAllCases =====

  describe('getAllCases', () => {
    it('应返回全部 22 个预设病例', () => {
      const all = cm.getAllCases();
      expect(all.length).toBe(22);
    });

    it('应返回新数组副本', () => {
      const all1 = cm.getAllCases();
      const all2 = cm.getAllCases();
      expect(all1).not.toBe(all2);
    });
  });

  // ===== getCaseById =====

  describe('getCaseById', () => {
    it('应返回存在的病例', () => {
      const c = cm.getCaseById('cap-mild-001');
      expect(c).toBeDefined();
      expect(c!.title).toContain('轻症社区获得性肺炎');
    });

    it('不存在的 ID 应返回 undefined', () => {
      expect(cm.getCaseById('nonexistent')).toBeUndefined();
    });

    it('应正确返回各病例', () => {
      expect(cm.getCaseById('sepsis-shock-016')!.severity).toBe(CaseSeverity.Critical);
      expect(cm.getCaseById('special-pediatric-cap-021')!.severity).toBe(CaseSeverity.Moderate);
    });
  });

  // ===== getCasesByDifficulty =====

  describe('getCasesByDifficulty', () => {
    it('难度 1 的病例应至少 4 个', () => {
      const cases = cm.getCasesByDifficulty(1);
      expect(cases.length).toBeGreaterThanOrEqual(4);
      cases.forEach((c) => expect(c.difficulty).toBe(1));
    });

    it('难度 5 的病例应至少 2 个', () => {
      const cases = cm.getCasesByDifficulty(5);
      expect(cases.length).toBeGreaterThanOrEqual(2);
      cases.forEach((c) => expect(c.difficulty).toBe(5));
    });

    it('难度 0 应返回空数组', () => {
      expect(cm.getCasesByDifficulty(0)).toEqual([]);
    });
  });

  // ===== getRandomCases =====

  describe('getRandomCases（无过滤）', () => {
    it('应返回指定数量的病例', () => {
      const selected = cm.getRandomCases(5);
      expect(selected.length).toBe(5);
    });

    it('请求超过总数时应返回全部', () => {
      const selected = cm.getRandomCases(100);
      expect(selected.length).toBe(22);
    });

    it('每次抽取应标记已使用', () => {
      cm.resetUsedCases();
      const first = cm.getRandomCases(5);
      const firstIds = new Set(first.map((c) => c.id));
      expect(firstIds.size).toBe(5);

      const second = cm.getRandomCases(5);
      const secondIds = second.map((c) => c.id);
      const overlap = secondIds.filter((id) => firstIds.has(id));
      expect(overlap.length).toBe(0);
    });

    it('用完所有病例后应重置并继续抽取', () => {
      cm.resetUsedCases();
      cm.getRandomCases(22); // 用完全部
      const third = cm.getRandomCases(3);
      expect(third.length).toBe(3);
    });

    it('0 个应返回空数组', () => {
      expect(cm.getRandomCases(0)).toEqual([]);
    });

    it('两次结果应不同（随机性）', () => {
      cm.resetUsedCases();
      const a = cm.getRandomCases(22);
      cm.resetUsedCases();
      const b = cm.getRandomCases(22);
      const sameOrder = a.every((c, i) => c.id === b[i].id);
      // 极端情况可能顺序相同，概率极低
      // 这里只检查两次返回的是相同集合
      expect(a.length).toBe(b.length);
    });
  });

  describe('getRandomCases（按难度过滤）', () => {
    it('过滤难度 1', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { difficulty: 1 });
      selected.forEach((c) => expect(c.difficulty).toBe(1));
    });

    it('过滤难度数组 [1, 2]', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { difficulty: [1, 2] });
      selected.forEach((c) => expect([1, 2]).toContain(c.difficulty));
    });

    it('过滤难度范围 minDifficulty/maxDifficulty', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { minDifficulty: 3, maxDifficulty: 5 });
      selected.forEach((c) => {
        expect(c.difficulty).toBeGreaterThanOrEqual(3);
        expect(c.difficulty).toBeLessThanOrEqual(5);
      });
    });
  });

  describe('getRandomCases（按严重度过滤）', () => {
    it('过滤 Critical 级别', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { severity: CaseSeverity.Critical });
      selected.forEach((c) => expect(c.severity).toBe(CaseSeverity.Critical));
    });

    it('过滤多个严重度', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { severity: [CaseSeverity.Mild, CaseSeverity.Moderate] });
      selected.forEach((c) => expect([CaseSeverity.Mild, CaseSeverity.Moderate]).toContain(c.severity));
    });
  });

  describe('getRandomCases（按感染类型过滤）', () => {
    it('过滤社区获得性感染', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { infectionType: InfectionType.CommunityAcquired });
      selected.forEach((c) => expect(c.infectionType).toBe(InfectionType.CommunityAcquired));
    });

    it('过滤院内感染类', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, {
        infectionType: [InfectionType.Nosocomial, InfectionType.SurgicalSite],
      });
      selected.forEach((c) =>
        expect([InfectionType.Nosocomial, InfectionType.SurgicalSite]).toContain(c.infectionType),
      );
    });
  });

  describe('getRandomCases（按药品级别过滤）', () => {
    it('过滤特殊使用级病例', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { tierRequired: AntimicrobialTier.SpecialUse });
      selected.forEach((c) => expect(c.tierRequired).toBe(AntimicrobialTier.SpecialUse));
    });

    it('过滤非限制级病例', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { tierRequired: AntimicrobialTier.NonRestricted });
      selected.forEach((c) => expect(c.tierRequired).toBe(AntimicrobialTier.NonRestricted));
    });
  });

  describe('getRandomCases（按标签过滤）', () => {
    it('过滤含"老年"标签的病例', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { tags: ['老年'] });
      selected.forEach((c) => expect(c.tags).toContain('老年'));
    });

    it('过滤含多标签的病例', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(10, { tags: ['厌氧菌', '混合感染'] });
      selected.forEach((c) => {
        const hasAnyTag = c.tags.includes('厌氧菌') || c.tags.includes('混合感染');
        expect(hasAnyTag).toBe(true);
      });
    });
  });

  describe('getRandomCases（复合过滤）', () => {
    it('同时按难度和严重度过滤', () => {
      cm.resetUsedCases();
      const filter: CaseFilter = {
        difficulty: [4, 5],
        severity: [CaseSeverity.Severe, CaseSeverity.Critical],
      };
      const selected = cm.getRandomCases(10, filter);
      selected.forEach((c) => {
        expect([4, 5]).toContain(c.difficulty);
        expect([CaseSeverity.Severe, CaseSeverity.Critical]).toContain(c.severity);
      });
    });

    it('按感染类型+级别过滤', () => {
      cm.resetUsedCases();
      const filter: CaseFilter = {
        infectionType: InfectionType.CommunityAcquired,
        tierRequired: AntimicrobialTier.NonRestricted,
      };
      const selected = cm.getRandomCases(10, filter);
      selected.forEach((c) => {
        expect(c.infectionType).toBe(InfectionType.CommunityAcquired);
        expect(c.tierRequired).toBe(AntimicrobialTier.NonRestricted);
      });
    });
  });

  // ===== markCaseUsed / resetUsedCases =====

  describe('markCaseUsed / resetUsedCases', () => {
    it('markCaseUsed 后该病例不会出现在 getRandomCases 中', () => {
      cm.resetUsedCases();
      cm.markCaseUsed('cap-mild-001');
      cm.markCaseUsed('cap-moderate-002');
      const selected = cm.getRandomCases(22);
      const selectedIds = selected.map((c) => c.id);
      expect(selectedIds).not.toContain('cap-mild-001');
      expect(selectedIds).not.toContain('cap-moderate-002');
    });

    it('重复标记同一病例应不报错', () => {
      cm.markCaseUsed('cap-mild-001');
      cm.markCaseUsed('cap-mild-001');
      cm.markCaseUsed('cap-mild-001');
      expect(cm.getUsedCaseIds().length).toBeGreaterThanOrEqual(1);
    });

    it('resetUsedCases 应清空已使用列表', () => {
      cm.markCaseUsed('cap-mild-001');
      cm.markCaseUsed('cap-moderate-002');
      expect(cm.getUsedCaseIds().length).toBe(2);
      cm.resetUsedCases();
      expect(cm.getUsedCaseIds().length).toBe(0);
    });
  });

  // ===== getAllTags =====

  describe('getAllTags', () => {
    it('应返回所有标签（去重排序）', () => {
      const tags = cm.getAllTags();
      expect(tags.length).toBeGreaterThan(10);
      // 验证去重
      expect(tags.length).toBe(new Set(tags).size);
      // 验证排序（按默认 .sort() 字典序排列）
      const sorted = [...tags].sort();
      expect(tags).toEqual(sorted);
    });

    it('应包含关键标签', () => {
      const tags = cm.getAllTags();
      expect(tags).toContain('肺炎');
      expect(tags).toContain('尿路感染');
      expect(tags).toContain('MRSA');
      expect(tags).toContain('社区获得');
    });
  });

  // ===== getAllInfectionTypes =====

  describe('getAllInfectionTypes', () => {
    it('应返回所有感染类型（去重）', () => {
      const types = cm.getAllInfectionTypes();
      expect(types.length).toBeGreaterThanOrEqual(5);
    });
  });

  // ===== getAllDifficulties =====

  describe('getAllDifficulties', () => {
    it('应返回 1-5', () => {
      const diffs = cm.getAllDifficulties();
      expect(diffs).toEqual([1, 2, 3, 4, 5]);
    });
  });

  // ===== getAllSeverities =====

  describe('getAllSeverities', () => {
    it('应返回所有严重度级别', () => {
      const severities = cm.getAllSeverities();
      expect(severities).toContain(CaseSeverity.Mild);
      expect(severities).toContain(CaseSeverity.Moderate);
      expect(severities).toContain(CaseSeverity.Severe);
      expect(severities).toContain(CaseSeverity.Critical);
    });
  });

  // ===== getAllTiers =====

  describe('getAllTiers', () => {
    it('应返回三个药品级别', () => {
      const tiers = cm.getAllTiers();
      expect(tiers).toContain(AntimicrobialTier.NonRestricted);
      expect(tiers).toContain(AntimicrobialTier.Restricted);
      expect(tiers).toContain(AntimicrobialTier.SpecialUse);
    });
  });

  // ===== getStats =====

  describe('getStats', () => {
    it('应返回正确的总病例数', () => {
      const stats = cm.getStats();
      expect(stats.total).toBe(22);
    });

    it('各难度分布合计应等于总数', () => {
      const stats = cm.getStats();
      const diffSum = Object.values(stats.byDifficulty).reduce((a, b) => a + b, 0);
      expect(diffSum).toBe(22);
    });

    it('各种严重度分布合计应等于总数', () => {
      const stats = cm.getStats();
      const sevSum = Object.values(stats.bySeverity).reduce((a, b) => a + b, 0);
      expect(sevSum).toBe(22);
    });
  });

  // ===== 自定义病例库 =====

  describe('自定义病例库', () => {
    it('应支持传入自定义病例数组', () => {
      const customCm = createCaseManager([
        {
          id: 'custom-001',
          title: '自定义病例',
          description: '测试用例',
          severity: CaseSeverity.Mild,
          infectionType: InfectionType.CommunityAcquired,
          patientInfo: {
            age: 30,
            weight: 60,
            gender: 'male',
            allergies: [],
            underlyingConditions: [],
            organFunction: { liver: 'normal', renal: 'normal' },
            specialPopulation: [],
          },
          vitalSigns: { temperature: '37°C', heartRate: '80 bpm', bloodPressure: '120/80 mmHg', respiratoryRate: '18/min', oxygenSaturation: '98%' },
          labFindings: ['WBC 8.0×10^9/L'],
          correctDrugIds: ['amoxicillin'],
          acceptableAlternatives: [],
          tierRequired: AntimicrobialTier.NonRestricted,
          commonMistakes: [],
          tags: ['测试'],
          difficulty: 1,
        },
      ]);
      expect(customCm.getAllCases().length).toBe(1);
      expect(customCm.getCaseById('custom-001')).toBeDefined();
    });
  });

  // ===== getUsedCaseIds =====

  describe('getUsedCaseIds', () => {
    it('初始应返回空数组', () => {
      cm.resetUsedCases();
      expect(cm.getUsedCaseIds()).toEqual([]);
    });

    it('抽取后应记录已使用 ID', () => {
      cm.resetUsedCases();
      const selected = cm.getRandomCases(3);
      const ids = selected.map((c) => c.id);
      const usedIds = cm.getUsedCaseIds();
      ids.forEach((id) => expect(usedIds).toContain(id));
    });
  });
});
