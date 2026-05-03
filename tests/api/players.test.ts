import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/api/server.js';
import { resetEngine } from '../../src/api/engine-instance.js';
import type { Express } from 'express';

describe('Players API Endpoints', () => {
  let app: Express;

  beforeEach(() => {
    resetEngine();
    app = createApp();
  });

  // ===== GET /api/players/:name/profile =====

  describe('GET /api/players/:name/profile', () => {
    it('无游戏记录时应返回空画像', async () => {
      const res = await request(app).get('/api/players/新玩家/profile');
      expect(res.status).toBe(200);
      expect(res.body.playerName).toBe('新玩家');
      expect(res.body.totalGames).toBe(0);
      expect(res.body.message).toBe('该玩家暂无游戏记录');
    });

    it('有游戏记录时应返回完整画像', async () => {
      // 创建并完成一个游戏
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 1, playerName: '画像测试' });
      const sessionId = createRes.body.sessionId;

      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${sessionId}/next`);

      const res = await request(app).get('/api/players/画像测试/profile');
      expect(res.status).toBe(200);
      expect(res.body.playerName).toBe('画像测试');
      expect(res.body.totalGames).toBeGreaterThanOrEqual(1);
      expect(res.body.style).toBeDefined();
      expect(res.body.accuracy).toBeDefined();
      expect(res.body.tierDistribution).toBeDefined();
    });

    it('画像包含核心字段', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'intermediate', caseCount: 2, playerName: '字段测试' });
      const sessionId = createRes.body.sessionId;

      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${sessionId}/next`);
      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['ceftriaxone'], tier: 'restricted' });
      await request(app).post(`/api/games/${sessionId}/next`);

      const res = await request(app).get('/api/players/字段测试/profile');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('style');
      expect(res.body).toHaveProperty('accuracy');
      expect(res.body).toHaveProperty('strengths');
      expect(res.body).toHaveProperty('weaknesses');
      expect(res.body).toHaveProperty('commonErrors');
      expect(res.body).toHaveProperty('totalGames');
      expect(res.body).toHaveProperty('totalScore');
    });
  });

  // ===== GET /api/players/:name/history =====

  describe('GET /api/players/:name/history', () => {
    it('无游戏记录时应返回空列表', async () => {
      const res = await request(app).get('/api/players/无记录玩家/history');
      expect(res.status).toBe(200);
      expect(res.body.playerName).toBe('无记录玩家');
      expect(res.body.totalGames).toBe(0);
      expect(res.body.games).toEqual([]);
    });

    it('有游戏记录时应返回历史列表', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1, playerName: '历史测试' });
      const sessionId = createRes.body.sessionId;

      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${sessionId}/next`);

      const res = await request(app).get('/api/players/历史测试/history');
      expect(res.status).toBe(200);
      expect(res.body.playerName).toBe('历史测试');
      expect(res.body.totalGames).toBe(1);
      expect(res.body.games.length).toBe(1);
      expect(res.body.games[0]).toHaveProperty('id');
      expect(res.body.games[0]).toHaveProperty('totalScore');
      expect(res.body.games[0]).toHaveProperty('accuracy');
    });

    it('应不混入其他玩家的记录', async () => {
      // 为玩家A创建游戏
      const r1 = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 1, playerName: '玩家A' });
      await request(app)
        .post(`/api/games/${r1.body.sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${r1.body.sessionId}/next`);

      // 为玩家B创建游戏
      const r2 = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1, playerName: '玩家B' });
      await request(app)
        .post(`/api/games/${r2.body.sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${r2.body.sessionId}/next`);

      const resA = await request(app).get('/api/players/玩家A/history');
      expect(resA.body.totalGames).toBe(1);
      resA.body.games.forEach((g: any) => {
        expect(g.playerName).toBe('玩家A');
      });

      const resB = await request(app).get('/api/players/玩家B/history');
      expect(resB.body.totalGames).toBe(1);
    });
  });

  // ===== GET /api/players/leaderboard =====

  describe('GET /api/players/leaderboard', () => {
    it('无游戏记录时应返回空排行榜', async () => {
      const res = await request(app).get('/api/players/leaderboard');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('有游戏记录时应返回排行榜', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 1, playerName: '榜首玩家' });
      const sessionId = createRes.body.sessionId;

      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${sessionId}/next`);

      const res = await request(app).get('/api/players/leaderboard');
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThanOrEqual(1);
      expect(res.body[0]).toHaveProperty('rank');
      expect(res.body[0]).toHaveProperty('playerName');
      expect(res.body[0]).toHaveProperty('totalScore');
      expect(res.body[0]).toHaveProperty('averageAccuracy');
    });

    it('应按总积分降序排列', async () => {
      // 玩家A（高级职称，分数较高）
      const r1 = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 1, playerName: '高分玩家' });
      await request(app)
        .post(`/api/games/${r1.body.sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${r1.body.sessionId}/next`);

      // 玩家B
      const r2 = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1, playerName: '低分玩家' });
      await request(app)
        .post(`/api/games/${r2.body.sessionId}/actions`)
        .send({ selectedDrugIds: ['ceftriaxone'], tier: 'restricted' });
      await request(app).post(`/api/games/${r2.body.sessionId}/next`);

      // 另外为高分玩家再开一局
      const r3 = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'senior', caseCount: 1, playerName: '高分玩家' });
      await request(app)
        .post(`/api/games/${r3.body.sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${r3.body.sessionId}/next`);

      const res = await request(app).get('/api/players/leaderboard');
      expect(res.status).toBe(200);
      // 确认排行榜按总积分降序
      for (let i = 1; i < res.body.length; i++) {
        expect(res.body[i - 1].totalScore).toBeGreaterThanOrEqual(res.body[i].totalScore);
      }
    });

    it('排行榜条目包含排名和统计信息', async () => {
      const createRes = await request(app)
        .post('/api/games')
        .send({ doctorLevel: 'junior', caseCount: 1, playerName: '统计玩家' });
      const sessionId = createRes.body.sessionId;

      await request(app)
        .post(`/api/games/${sessionId}/actions`)
        .send({ selectedDrugIds: ['amoxicillin'], tier: 'non_restricted' });
      await request(app).post(`/api/games/${sessionId}/next`);

      const res = await request(app).get('/api/players/leaderboard');
      const entry = res.body[0];
      expect(entry).toHaveProperty('rank');
      expect(entry).toHaveProperty('totalGames');
      expect(entry).toHaveProperty('averageScore');
      expect(typeof entry.averageAccuracy).toBe('number');
    });
  });
});
