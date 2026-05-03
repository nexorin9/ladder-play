import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/api/server.js';
import { resetEngine } from '../../src/api/engine-instance.js';
import type { Express } from 'express';

describe('Reports API Endpoints', () => {
  let app: Express;

  beforeEach(() => {
    resetEngine();
    app = createApp();
  });

  async function createAndPlayGame(
    playerName: string,
    doctorLevel: string,
    drugs: Array<{ drugIds: string[]; tier: string }>,
  ): Promise<string> {
    const createRes = await request(app)
      .post('/api/games')
      .send({ doctorLevel, caseCount: drugs.length, playerName });
    const sessionId = createRes.body.sessionId;

    for (const d of drugs) {
      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: d.drugIds, tier: d.tier });
      await request(app).post(`/api/games/${sessionId}/next`);
    }

    return sessionId;
  }

  // ===== GET /api/reports/accuracy =====

  describe('GET /api/reports/accuracy', () => {
    it('无游戏记录时应返回空报告', async () => {
      const res = await request(app).get('/api/reports/accuracy');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(0);
      expect(res.body.passedGames).toBe(0);
      expect(res.body.passRate).toBe(0);
    });

    it('有游戏记录时应返回正确率分布', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
        { drugIds: ['ceftriaxone'], tier: 'restricted' },
      ]);

      const res = await request(app).get('/api/reports/accuracy');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(1);
      expect(res.body.passedGames).toBeGreaterThanOrEqual(0);
      expect(res.body.passRate).toBeGreaterThanOrEqual(0);
      expect(res.body.accuracyDistribution).toBeDefined();
      expect(res.body.accuracyDistribution).toHaveProperty('excellent');
      expect(res.body.accuracyDistribution).toHaveProperty('good');
      expect(res.body.accuracyDistribution).toHaveProperty('fair');
      expect(res.body.accuracyDistribution).toHaveProperty('poor');
    });

    it('有多个游戏时应返回聚合统计数据', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);
      await createAndPlayGame('医生B', 'junior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/accuracy');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(2);
    });

    it('应按医生级别分组的正确率统计', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);
      await createAndPlayGame('医生B', 'junior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/accuracy');
      expect(res.body.byDoctorLevel).toBeDefined();
      expect(res.body.byDoctorLevel.senior).toBeDefined();
      expect(res.body.byDoctorLevel.junior).toBeDefined();
      expect(res.body.byDoctorLevel.senior.total).toBe(1);
      expect(res.body.byDoctorLevel.junior.total).toBe(1);
    });
  });

  // ===== GET /api/reports/tier-distribution =====

  describe('GET /api/reports/tier-distribution', () => {
    it('无游戏记录时应返回空分布', async () => {
      const res = await request(app).get('/api/reports/tier-distribution');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(0);
      expect(res.body.totalSelections).toBe(0);
    });

    it('有游戏记录时应返回药品级别分布', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
        { drugIds: ['ceftriaxone'], tier: 'restricted' },
        { drugIds: ['vancomycin'], tier: 'special_use' },
      ]);

      const res = await request(app).get('/api/reports/tier-distribution');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(1);
      expect(res.body.totalSelections).toBe(3);
      expect(res.body.distribution.nonRestricted.count).toBe(1);
      expect(res.body.distribution.restricted.count).toBe(1);
      expect(res.body.distribution.specialUse.count).toBe(1);
    });

    it('跨游戏聚合级别分布', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
        { drugIds: ['ceftriaxone'], tier: 'restricted' },
      ]);
      await createAndPlayGame('医生B', 'junior', [
        { drugIds: ['penicillin_v'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/tier-distribution');
      expect(res.body.totalGames).toBe(2);
      expect(res.body.totalSelections).toBe(3);
      expect(res.body.distribution.nonRestricted.count).toBe(2);
      expect(res.body.distribution.restricted.count).toBe(1);
    });

    it('分布百分比之和应为 100', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
        { drugIds: ['ceftriaxone'], tier: 'restricted' },
      ]);

      const res = await request(app).get('/api/reports/tier-distribution');
      const d = res.body.distribution;
      const total = d.nonRestricted.percentage + d.restricted.percentage + d.specialUse.percentage;
      expect(total).toBeCloseTo(100, 1);
    });
  });

  // ===== GET /api/reports/common-errors =====

  describe('GET /api/reports/common-errors', () => {
    it('无游戏记录时应返回空错误列表', async () => {
      const res = await request(app).get('/api/reports/common-errors');
      expect(res.status).toBe(200);
      expect(res.body.errors).toEqual([]);
      expect(res.body.totalErrorTypes).toBe(0);
    });

    it('有错误时应返回错误排行榜', async () => {
      await createAndPlayGame('测试医生', 'junior', [
        { drugIds: ['meropenem'], tier: 'special_use' }, // junior 不能开此药
      ]);

      const res = await request(app).get('/api/reports/common-errors');
      expect(res.status).toBe(200);
      expect(res.body.totalSessions).toBeGreaterThanOrEqual(1);
      expect(res.body.errors.length).toBeGreaterThan(0);
      expect(res.body.errors[0]).toHaveProperty('pattern');
      expect(res.body.errors[0]).toHaveProperty('ruleId');
      expect(res.body.errors[0]).toHaveProperty('frequency');
      expect(res.body.errors[0]).toHaveProperty('suggestion');
    });

    it('错误应按时频降序排列', async () => {
      // 创建有错误模式的游戏
      await createAndPlayGame('测试医生', 'junior', [
        { drugIds: ['meropenem'], tier: 'special_use' },
        { drugIds: ['meropenem'], tier: 'special_use' },
      ]);

      const res = await request(app).get('/api/reports/common-errors');
      expect(res.body.errors.length).toBeGreaterThanOrEqual(1);
      for (let i = 1; i < res.body.errors.length; i++) {
        expect(res.body.errors[i - 1].frequency).toBeGreaterThanOrEqual(res.body.errors[i].frequency);
      }
    });
  });

  // ===== GET /api/reports/department/:name =====

  describe('GET /api/reports/department/:name', () => {
    it('无匹配科室时应返回空报告', async () => {
      const res = await request(app).get('/api/reports/department/不存在的科室');
      expect(res.status).toBe(200);
      expect(res.body.department).toBe('不存在的科室');
      expect(res.body.totalGames).toBe(0);
      expect(res.body.averageScore).toBe(0);
    });

    it('有匹配玩家时应返回科室统计', async () => {
      await createAndPlayGame('内科_医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
        { drugIds: ['ceftriaxone'], tier: 'restricted' },
      ]);
      await createAndPlayGame('内科_医生B', 'junior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/department/内科');
      expect(res.status).toBe(200);
      expect(res.body.department).toBe('内科');
      expect(res.body.totalGames).toBe(2);
      expect(res.body.averageScore).toBeGreaterThan(0);
      expect(res.body.tierDistribution).toBeDefined();
      expect(res.body.playerNames).toContain('内科_医生A');
      expect(res.body.playerNames).toContain('内科_医生B');
    });

    it('不应包含其他科室的玩家', async () => {
      await createAndPlayGame('内科_医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);
      await createAndPlayGame('外科_医生B', 'junior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/department/内科');
      expect(res.body.totalGames).toBe(1);
      expect(res.body.playerNames).toEqual(['内科_医生A']);
    });

    it('包含科室级别分布和常见错误', async () => {
      await createAndPlayGame('儿科_医生A', 'junior', [
        { drugIds: ['meropenem'], tier: 'special_use' },
      ]);

      const res = await request(app).get('/api/reports/department/儿科');
      expect(res.status).toBe(200);
      expect(res.body.tierDistribution).toBeDefined();
      expect(res.body.tierDistribution).toHaveProperty('nonRestricted');
      expect(res.body.tierDistribution).toHaveProperty('restricted');
      expect(res.body.tierDistribution).toHaveProperty('specialUse');
      expect(res.body.commonErrors).toBeDefined();
    });
  });

  // ===== GET /api/reports/dashboard =====

  describe('GET /api/reports/dashboard', () => {
    it('无游戏记录时应返回空看板', async () => {
      const res = await request(app).get('/api/reports/dashboard');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(0);
      expect(res.body.uniquePlayers).toBe(0);
      expect(res.body.totalScore).toBe(0);
      expect(res.body.averageAccuracy).toBe(0);
    });

    it('有游戏记录时返回统计', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/dashboard');
      expect(res.status).toBe(200);
      expect(res.body.totalGames).toBe(1);
      expect(res.body.uniquePlayers).toBe(1);
      expect(res.body.totalScore).toBeGreaterThan(0);
      expect(res.body.averageAccuracy).toBeGreaterThan(0);
      expect(res.body.averageScore).toBeGreaterThan(0);
    });

    it('应正确统计去重玩家数', async () => {
      await createAndPlayGame('医生A', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);
      await createAndPlayGame('医生A', 'intermediate', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get('/api/reports/dashboard');
      expect(res.body.totalGames).toBe(2);
      expect(res.body.uniquePlayers).toBe(1);
    });
  });

  // ===== GET /api/reports/export/:gameId =====

  describe('GET /api/reports/export/:gameId', () => {
    it('不存在游戏 ID 应返回 404', async () => {
      const res = await request(app).get('/api/reports/export/nonexistent-id');
      expect(res.status).toBe(404);
      expect(res.body.error).toContain('未找到');
    });

    it('应导出 JSON 格式的游戏记录', async () => {
      const sessionId = await createAndPlayGame('导出测试', 'senior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get(`/api/reports/export/${sessionId}`);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(sessionId);
      expect(res.body.playerName).toBe('导出测试');
    });

    it('应导出 CSV 格式的游戏记录', async () => {
      const sessionId = await createAndPlayGame('CSV测试', 'junior', [
        { drugIds: ['amoxicillin'], tier: 'non_restricted' },
      ]);

      const res = await request(app).get(`/api/reports/export/${sessionId}?format=csv`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('gameId');
      expect(res.text).toContain(sessionId);
      expect(res.text).toContain('CSV测试');
    });
  });
});
