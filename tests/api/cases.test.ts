import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/api/server.js';
import { resetCaseManager } from '../../src/api/controllers/case-controller.js';
import type { Express } from 'express';

describe('Cases API Endpoints', () => {
  let app: Express;

  beforeEach(() => {
    resetCaseManager();
    app = createApp();
  });

  // ===== GET /api/cases =====

  describe('GET /api/cases', () => {
    it('应返回病例列表', async () => {
      const res = await request(app).get('/api/cases');
      expect(res.status).toBe(200);
      expect(res.body.total).toBeGreaterThanOrEqual(22);
      expect(Array.isArray(res.body.cases)).toBe(true);
      expect(res.body.cases[0]).toHaveProperty('id');
      expect(res.body.cases[0]).toHaveProperty('title');
    });

    it('应按难度过滤', async () => {
      const res = await request(app).get('/api/cases?difficulty=1');
      expect(res.status).toBe(200);
      res.body.cases.forEach((c: any) => {
        expect(c.difficulty).toBe(1);
      });
    });

    it('应按严重度过滤', async () => {
      const res = await request(app).get('/api/cases?severity=mild');
      expect(res.status).toBe(200);
      res.body.cases.forEach((c: any) => {
        expect(c.severity).toBe('mild');
      });
    });

    it('应按感染类型过滤', async () => {
      const res = await request(app).get('/api/cases?infectionType=community_acquired');
      expect(res.status).toBe(200);
      res.body.cases.forEach((c: any) => {
        expect(c.infectionType).toBe('community_acquired');
      });
    });

    it('应按药品级别过滤', async () => {
      const res = await request(app).get('/api/cases?tier=non_restricted');
      expect(res.status).toBe(200);
      res.body.cases.forEach((c: any) => {
        expect(c.tierRequired).toBe('non_restricted');
      });
    });

    it('应按标签过滤', async () => {
      const res = await request(app).get('/api/cases?tag=肺炎');
      expect(res.status).toBe(200);
      res.body.cases.forEach((c: any) => {
        expect(c.tags).toContain('肺炎');
      });
    });

    it('组合过滤条件', async () => {
      const res = await request(app).get('/api/cases?difficulty=3&severity=severe&infectionType=nosocomial');
      expect(res.status).toBe(200);
      res.body.cases.forEach((c: any) => {
        expect(c.difficulty).toBe(3);
        expect(c.severity).toBe('severe');
        expect(c.infectionType).toBe('nosocomial');
      });
    });

    it('不匹配的过滤条件应返回空列表', async () => {
      const res = await request(app).get('/api/cases?difficulty=999');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
      expect(res.body.cases).toEqual([]);
    });
  });

  // ===== GET /api/cases/stats =====

  describe('GET /api/cases/stats', () => {
    it('应返回病例统计信息', async () => {
      const res = await request(app).get('/api/cases/stats');
      expect(res.status).toBe(200);
      expect(res.body.stats).toBeDefined();
      expect(res.body.stats.total).toBeGreaterThanOrEqual(22);
      expect(res.body.stats.byDifficulty).toBeDefined();
      expect(res.body.stats.bySeverity).toBeDefined();
      expect(res.body.stats.byTier).toBeDefined();
      expect(Array.isArray(res.body.tags)).toBe(true);
      expect(Array.isArray(res.body.infectionTypes)).toBe(true);
    });
  });

  // ===== GET /api/cases/random =====

  describe('GET /api/cases/random', () => {
    it('应返回随机病例', async () => {
      const res = await request(app).get('/api/cases/random?count=3');
      expect(res.status).toBe(200);
      expect(res.body.count).toBe(3);
      expect(res.body.cases.length).toBe(3);
    });

    it('默认返回 3 个病例', async () => {
      const res = await request(app).get('/api/cases/random');
      expect(res.status).toBe(200);
      expect(res.body.count).toBe(3);
    });

    it('超出范围应限制为最大值', async () => {
      const res = await request(app).get('/api/cases/random?count=100');
      expect(res.status).toBe(200);
      expect(res.body.count).toBe(22);
    });
  });

  // ===== GET /api/cases/:id =====

  describe('GET /api/cases/:id', () => {
    it('应返回病例详情', async () => {
      const res = await request(app).get('/api/cases/cap-mild-001');
      expect(res.status).toBe(200);
      expect(res.body.id).toBe('cap-mild-001');
      expect(res.body.title).toBeDefined();
      expect(res.body.description).toBeDefined();
      expect(res.body.patientInfo).toBeDefined();
      expect(res.body.correctDrugIds).toBeDefined();
    });

    it('不存在的 ID 应返回 404', async () => {
      const res = await request(app).get('/api/cases/nonexistent');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('病例未找到');
    });
  });

  // ===== POST /api/cases =====

  describe('POST /api/cases', () => {
    const validCasePayload = {
      title: '测试病例：急性阑尾炎',
      description: '患者因右下腹疼痛3天就诊，伴发热，体温38.5°C。',
      severity: 'moderate',
      infectionType: 'community_acquired',
      patientInfo: {
        age: 35,
        weight: 70,
        gender: 'male',
        allergies: ['青霉素'],
        underlyingConditions: [],
        organFunction: { liver: 'normal', renal: 'normal' },
        specialPopulation: [],
      },
      vitalSigns: {
        temperature: '38.5°C',
        heartRate: '90 bpm',
        bloodPressure: '120/80 mmHg',
        respiratoryRate: '20/min',
        oxygenSaturation: '96%',
      },
      labFindings: ['WBC 12×10^9/L', 'CRP 45mg/L'],
      correctDrugIds: ['cefoxitin', 'metronidazole'],
      acceptableAlternatives: ['amoxicillin_clavulanate'],
      tierRequired: 'non_restricted',
      commonMistakes: ['ceftriaxone'],
      tags: ['阑尾炎', '腹腔感染', '社区获得'],
      difficulty: 2,
    };

    it('应创建新病例并返回 201', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send(validCasePayload);

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.id.startsWith('custom-')).toBe(true);
      expect(res.body.title).toBe('测试病例：急性阑尾炎');
      expect(res.body.severity).toBe('moderate');
      expect(res.body.tierRequired).toBe('non_restricted');
      expect(res.body.difficulty).toBe(2);
    });

    it('创建后可在列表中查询到', async () => {
      const createRes = await request(app)
        .post('/api/cases')
        .send(validCasePayload);
      const caseId = createRes.body.id;

      const listRes = await request(app).get('/api/cases');
      const found = listRes.body.cases.find((c: any) => c.id === caseId);
      expect(found).toBeDefined();
      expect(found.title).toBe('测试病例：急性阑尾炎');
    });

    it('创建后可通过 GET /api/cases/:id 获取详情', async () => {
      const createRes = await request(app)
        .post('/api/cases')
        .send(validCasePayload);
      const caseId = createRes.body.id;

      const detailRes = await request(app).get(`/api/cases/${caseId}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.labFindings).toEqual(['WBC 12×10^9/L', 'CRP 45mg/L']);
    });

    it('缺失必填字段应返回 400', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send({ title: '不完整病例' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('无效的 severity 枚举应返回 400', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send({ ...validCasePayload, severity: 'invalid_severity' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('空标题应返回 400', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send({ ...validCasePayload, title: '' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('空 correctDrugIds 应返回 400', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send({ ...validCasePayload, correctDrugIds: [] });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('difficulty 超出范围应返回 400', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send({ ...validCasePayload, difficulty: 99 });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });

    it('空请求体应返回 400', async () => {
      const res = await request(app)
        .post('/api/cases')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });
  });

  // ===== PUT /api/cases/:id =====

  describe('PUT /api/cases/:id', () => {
    it('应更新已有病例的部分字段', async () => {
      const res = await request(app)
        .put('/api/cases/cap-mild-001')
        .send({ difficulty: 2, tags: ['肺炎', '社区获得', '更新测试'] });

      expect(res.status).toBe(200);
      expect(res.body.id).toBe('cap-mild-001');
      expect(res.body.difficulty).toBe(2);
      expect(res.body.tags).toContain('更新测试');
      // 未更新的字段应保持不变
      expect(res.body.title).toBeDefined();
    });

    it('不存在的 ID 应返回 404', async () => {
      const res = await request(app)
        .put('/api/cases/nonexistent')
        .send({ difficulty: 3 });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('病例未找到');
    });

    it('更新后 GET 应反映变更', async () => {
      await request(app)
        .put('/api/cases/cap-moderate-002')
        .send({ title: '更新后的病例标题' });

      const detailRes = await request(app).get('/api/cases/cap-moderate-002');
      expect(detailRes.body.title).toBe('更新后的病例标题');
    });

    it('空的更新体应正常返回（无实际变更）', async () => {
      const before = await request(app).get('/api/cases/cap-mild-001');
      const res = await request(app)
        .put('/api/cases/cap-mild-001')
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.id).toBe('cap-mild-001');
      // 应与更新前一致
      expect(res.body.difficulty).toBe(before.body.difficulty);
    });

    it('无效的枚举值应返回 400', async () => {
      const res = await request(app)
        .put('/api/cases/cap-mild-001')
        .send({ severity: 'invalid' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('验证失败');
    });
  });

  // ===== DELETE /api/cases/:id =====

  describe('DELETE /api/cases/:id', () => {
    it('应删除自定义病例', async () => {
      // 先创建一个自定义病例
      const createRes = await request(app)
        .post('/api/cases')
        .send({
          title: '待删除病例',
          description: '将被删除的测试病例',
          severity: 'mild',
          infectionType: 'community_acquired',
          patientInfo: { age: 30, weight: 60, gender: 'female' },
          correctDrugIds: ['amoxicillin'],
          tierRequired: 'non_restricted',
          difficulty: 1,
        });
      const caseId = createRes.body.id;

      const delRes = await request(app).delete(`/api/cases/${caseId}`);
      expect(delRes.status).toBe(200);
      expect(delRes.body.message).toBe('病例已删除');
    });

    it('删除后再次查询应返回 404', async () => {
      const createRes = await request(app)
        .post('/api/cases')
        .send({
          title: '待删除病例2',
          description: '测试删除后查询',
          severity: 'mild',
          infectionType: 'community_acquired',
          patientInfo: { age: 25, weight: 55, gender: 'male' },
          correctDrugIds: ['amoxicillin'],
          tierRequired: 'non_restricted',
          difficulty: 1,
        });
      const caseId = createRes.body.id;

      await request(app).delete(`/api/cases/${caseId}`);
      const res = await request(app).get(`/api/cases/${caseId}`);
      expect(res.status).toBe(404);
    });

    it('不存在的病例应返回 404', async () => {
      const res = await request(app).delete('/api/cases/nonexistent');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('病例未找到');
    });
  });
});
