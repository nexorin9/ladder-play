import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/api/server.js';
import { resetEngine } from '../../src/api/engine-instance.js';
import type { Express } from 'express';

describe('Game API Endpoints', () => {
  let app: Express;

  beforeEach(() => {
    resetEngine();
    app = createApp();
  });

  // ===== POST /api/games =====

  describe('POST /api/games', () => {
    it('应创建新游戏并返回会话信息', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({
          doctorLevel: 'intermediate',
          caseCount: 3,
          playerName: '测试医生',
        });

      expect(res.status).toBe(201);
      expect(res.body.sessionId).toBeDefined();
      expect(res.body.sessionId.length).toBeGreaterThan(0);
      expect(res.body.phase).toBe('case_intro');
      expect(res.body.playerName).toBe('测试医生');
      expect(res.body.doctorLevel).toBe('intermediate');
      expect(res.body.totalCases).toBe(3);
      expect(res.body.currentCase).toBeDefined();
      expect(res.body.currentCase.id).toBeDefined();
      expect(res.body.currentCase.title).toBeDefined();
    });

    it('应使用默认值创建游戏（不传可选参数）', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior' });

      expect(res.status).toBe(201);
      expect(res.body.playerName).toBe('匿名玩家');
      expect(res.body.totalCases).toBe(5);
    });

    it('缺失 doctorLevel 应返回 400', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({ caseCount: 3 });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('无效的 doctorLevel 应返回 400', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'InvalidLevel' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('caseCount 超出范围应返回 400', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 100 });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('caseCount 为 0 应返回 400', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 0 });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('空请求体应返回 400', async () => {
      const res = await request(app)
        .post('/api/games')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });
  });

  // ===== GET /api/games/:id =====

  describe('GET /api/games/:id', () => {
    it('应返回游戏会话详情', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'intermediate', caseCount: 3, playerName: '张医生' });

      const sessionId = createRes.body.sessionId;

      const res = await request(app).get(`/api/games/${sessionId}`);
      expect(res.status).toBe(200);
      expect(res.body.sessionId).toBe(sessionId);
      expect(res.body.playerName).toBe('张医生');
      expect(res.body.doctorLevel).toBe('intermediate');
      expect(res.body.totalCases).toBe(3);
      expect(res.body.score).toBe(0);
      expect(res.body.currentCase).toBeDefined();
    });

    it('不存在的会话 ID 应返回 404', async () => {
      const res = await request(app).get('/api/games/nonexistent-id');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('游戏会话未找到');
    });

    it('提交操作后应显示更新后的分数', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 3 });

      const sessionId = createRes.body.sessionId;

      // 提交一个任意已知的药品（senior 可开任何药）
      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['amoxicillin'],
          tier: 'non_restricted',
        });

      const res = await request(app).get(`/api/games/${sessionId}`);
      expect(res.status).toBe(200);
      expect(typeof res.body.score).toBe('number');
    });
  });

  // ===== POST /api/games/:id/actions =====

  describe('POST /api/games/:id/actions', () => {
    it('应提交正确操作并返回反馈', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      const res = await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['amoxicillin'],
          tier: 'non_restricted',
        });

      expect(res.status).toBe(200);
      expect(res.body.feedback).toBeDefined();
      expect(res.body.feedback.verdict).toBeDefined();
      expect(['perfect', 'good', 'fair', 'poor']).toContain(res.body.feedback.verdict);
      expect(res.body.feedback.ruleResults).toBeDefined();
      expect(res.body.feedback.ruleResults.length).toBeGreaterThan(0);
      expect(typeof res.body.currentScore).toBe('number');
      expect(res.body.phase).toBe('feedback');
    });

    it('提交错误操作应返回正确的反馈', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      // 提交特殊使用级药品（junior 无处方权）
      const res = await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['imipenem'],
          tier: 'special_use',
        });

      expect(res.status).toBe(200);
      expect(res.body.feedback).toBeDefined();
      // Junior 不能开特殊使用级，规则引擎应有反馈
      const tierResult = res.body.feedback.ruleResults.find((r: any) => r.ruleId === 'tier-access');
      expect(tierResult).toBeDefined();
    });

    it('缺少必要参数应返回 400', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      const res = await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({});
      expect(res.status).toBe(400);
    });

    it('无效的 tier 应返回 400', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      const res = await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'InvalidTier' });
      expect(res.status).toBe(400);
    });

    it('不存在的会话应返回 404', async () => {
      const res = await request(app)
        .post('/api/games/nonexistent/actions')
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      expect(res.status).toBe(404);
    });

    it('提交越级使用应包含 bypass 相关字段', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1, filters: { difficulty: 3 } });

      const sessionId = createRes.body.sessionId;

      const res = await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['ceftriaxone'],
          tier: 'restricted',
          bypassRequested: true,
          bypassReason: '紧急抢救，患者感染性休克',
        });

      expect(res.status).toBe(200);
      const bypassResult = res.body.feedback.ruleResults.find((r: any) => r.ruleId === 'bypass');
      expect(bypassResult).toBeDefined();
    });
  });

  // ===== POST /api/games/:id/next =====

  describe('POST /api/games/:id/next', () => {
    it('应前进到下一病例', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'intermediate', caseCount: 3 });

      const sessionId = createRes.body.sessionId;

      // 提交操作（使用已知药品 ID）
      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['amoxicillin'],
          tier: 'non_restricted',
        });

      const res = await request(app).post(`/api/games/${sessionId}/next`);
      expect(res.status).toBe(200);
      expect(res.body.hasNext).toBe(true);
      expect(res.body.case).toBeDefined();
    });

    it('最后一题后 nextCase 应返回 hasNext=false', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'intermediate', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['amoxicillin'],
          tier: 'non_restricted',
        });

      const res = await request(app).post(`/api/games/${sessionId}/next`);
      expect(res.status).toBe(200);
      expect(res.body.hasNext).toBe(false);
      expect(res.body.case).toBeNull();
    });

    it('不存在的会话应返回 404', async () => {
      const res = await request(app).post('/api/games/nonexistent/next');
      expect(res.status).toBe(404);
    });
  });

  // ===== GET /api/games/:id/result =====

  describe('GET /api/games/:id/result', () => {
    it('应返回完整游戏结果', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'intermediate', caseCount: 2 });

      const sessionId = createRes.body.sessionId;

      // 完成 2 轮
      for (let i = 0; i < 2; i++) {
        await request(app)
          .post(`/api/games/${sessionId}/actions`)
          .send({
            selectedDrugIds: ['amoxicillin'],
            tier: 'non_restricted',
          });
        if (i < 1) {
          await request(app).post(`/api/games/${sessionId}/next`);
        }
      }

      const res = await request(app).get(`/api/games/${sessionId}/result`);
      expect(res.status).toBe(200);
      expect(res.body.result).toBeDefined();
      expect(typeof res.body.result.totalScore).toBe('number');
      expect(typeof res.body.result.accuracy).toBe('number');
      expect(res.body.result.scoreBreakdown).toBeDefined();
      expect(res.body.result.scoreBreakdown.detailItems.length).toBe(6);
      expect(res.body.summary).toBeDefined();
      expect(res.body.summary.commonErrors).toBeDefined();
    });

    it('不存在的会话应返回 404', async () => {
      const res = await request(app).get('/api/games/nonexistent/result');
      expect(res.status).toBe(404);
    });

    it('未完成游戏的会话也能返回结果（分数为 0）', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      const res = await request(app).get(`/api/games/${sessionId}/result`);
      expect(res.status).toBe(200);
      expect(res.body.result.totalScore).toBe(0);
    });
  });

  // ===== GET /api/games =====

  describe('GET /api/games', () => {
    it('初始状态应返回空列表（无操作的游戏不显示）', async () => {
      await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', playerName: '玩家A' });

      const res = await request(app).get('/api/games');
      expect(res.status).toBe(200);
      expect(res.body.games).toEqual([]);
    });

    it('完成游戏后应包含在 history 中', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', playerName: '玩家B', caseCount: 1 });

      const sessionId = createRes.body.sessionId;
      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({
          selectedDrugIds: ['amoxicillin'],
          tier: 'non_restricted',
        });
      await request(app).post(`/api/games/${sessionId}/next`);

      const res = await request(app).get('/api/games');
      expect(res.status).toBe(200);
      expect(res.body.games.length).toBe(1);
    });

    it('应按玩家名过滤', async () => {
      const r1 = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', playerName: '过滤测试', caseCount: 1 });
      await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', playerName: '其他玩家', caseCount: 1 });

      const s1 = r1.body.sessionId;
      await request(app)
        .post(`/api/games/${s1}/actions`)
        .send({
          selectedDrugIds: ['amoxicillin'],
          tier: 'non_restricted',
        });
      await request(app).post(`/api/games/${s1}/next`);

      const res = await request(app).get('/api/games?player=过滤测试');
      expect(res.status).toBe(200);
      expect(res.body.games.length).toBe(1);
      expect(res.body.games[0].playerName).toBe('过滤测试');
    });
  });

  // ===== DELETE /api/games/:id =====

  describe('DELETE /api/games/:id', () => {
    it('应删除游戏会话并返回成功', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;

      const res = await request(app).delete(`/api/games/${sessionId}`);
      expect(res.status).toBe(200);
      expect(res.body.message).toBe('游戏会话已删除');
    });

    it('删除后再次查询应返回 404', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1 });

      const sessionId = createRes.body.sessionId;
      await request(app).delete(`/api/games/${sessionId}`);

      const res = await request(app).get(`/api/games/${sessionId}`);
      expect(res.status).toBe(404);
    });

    it('不存在的会话应返回 404', async () => {
      const res = await request(app).delete('/api/games/nonexistent');
      expect(res.status).toBe(404);
    });
  });

  // ===== 健康检查端点 =====

  describe('GET /api/health', () => {
    it('应返回健康状态', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });
  });

  // ===== 404 处理 =====

  describe('不存在的端点', () => {
    it('应返回 404 JSON', async () => {
      const res = await request(app).get('/api/nonexistent');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('接口未找到');
    });
  });
});
