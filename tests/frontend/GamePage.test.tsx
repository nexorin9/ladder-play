import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import GamePage from '../../src/frontend/src/pages/GamePage.js';

// Mock API module
vi.mock('../../src/frontend/src/services/api.js', () => ({
  listDrugs: vi.fn().mockResolvedValue([
    { id: 'amoxicillin', name: '阿莫西林', nameEn: 'Amoxicillin', tier: 'non_restricted', category: '青霉素类', spectrum: ['G+菌', 'G-菌'], sideEffects: ['皮疹'], outpatientAllowed: true },
    { id: 'ceftriaxone', name: '头孢曲松', nameEn: 'Ceftriaxone', tier: 'restricted', category: '头孢菌素类', spectrum: ['G-菌', 'G+菌'], sideEffects: ['过敏'], outpatientAllowed: true },
    { id: 'imipenem', name: '亚胺培南', nameEn: 'Imipenem', tier: 'special_use', category: '碳青霉烯类', spectrum: ['G-菌', '厌氧菌'], sideEffects: ['抽搐'], outpatientAllowed: false },
  ]),
  createGame: vi.fn().mockResolvedValue({
    sessionId: 'test-session-123',
    currentCase: {
      id: 'cap-mild-001',
      title: '社区获得性肺炎（轻度）',
      description: '患者因咳嗽、发热3天就诊',
      severity: 'mild',
      infectionType: 'community_acquired',
      patientInfo: { age: 35, weight: 70, gender: 'male', allergies: [], underlyingConditions: [], organFunction: { liver: 'normal', renal: 'normal' }, specialPopulation: [] },
      vitalSigns: { temperature: '38.5°C', heartRate: '90 bpm', bloodPressure: '120/80 mmHg', respiratoryRate: '20/min', oxygenSaturation: '96%' },
      labFindings: ['WBC 12×10^9/L', 'CRP 45mg/L'],
      correctDrugIds: ['amoxicillin'],
      acceptableAlternatives: [],
      tierRequired: 'non_restricted',
      commonMistakes: [],
      tags: ['肺炎', '社区获得'],
      difficulty: 2,
    },
    totalCases: 3,
    score: 0,
    phase: 'case_intro',
    playerName: '测试医生',
    doctorLevel: 'intermediate',
  }),
  submitAction: vi.fn().mockResolvedValue({
    feedback: {
      verdict: 'perfect',
      totalScore: 100,
      tierMatch: true,
      bypassUsed: false,
      ruleResults: [
        { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: 'pass', score: 50, message: '药品级别与病情严重度匹配' },
        { ruleId: 'tier-access', ruleName: '处方权限', verdict: 'pass', score: 30, message: '医生职称具备相应处方权限' },
      ],
      correctDrugs: [{ id: 'amoxicillin', name: '阿莫西林' }],
      explanation: '选择合理',
      improvementTips: ['继续保持'],
    },
    currentScore: 80,
    tierDistribution: { nonRestricted: 1, restricted: 0, specialUse: 0 },
    phase: 'feedback',
  }),
  nextCase: vi.fn().mockResolvedValue({
    hasNext: true,
    case: {
      id: 'cap-moderate-002',
      title: '社区获得性肺炎（中度）',
      description: '患者咳嗽、咳痰伴高热',
      severity: 'moderate',
      infectionType: 'community_acquired',
      patientInfo: { age: 50, weight: 65, gender: 'female', allergies: ['青霉素'], underlyingConditions: ['糖尿病'], organFunction: { liver: 'normal', renal: 'normal' }, specialPopulation: [] },
      vitalSigns: { temperature: '39.0°C', heartRate: '100 bpm', bloodPressure: '130/85 mmHg', respiratoryRate: '22/min', oxygenSaturation: '94%' },
      labFindings: ['WBC 15×10^9/L', 'CRP 80mg/L'],
      correctDrugIds: ['ceftriaxone'],
      acceptableAlternatives: ['levofloxacin'],
      tierRequired: 'restricted',
      commonMistakes: ['amoxicillin'],
      tags: ['肺炎', '社区获得'],
      difficulty: 3,
    },
    phase: 'case_intro',
  }),
}));

// Mock storage module
vi.mock('../../src/frontend/src/services/storage.js', () => ({
  getPlayerName: vi.fn().mockReturnValue(''),
  savePlayerName: vi.fn(),
}));

describe('GamePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ===== Setup Phase =====

  describe('Setup Phase', () => {
    it('应渲染游戏设置标题', () => {
      render(
        <MemoryRouter>
          <GamePage />
        </MemoryRouter>
      );
      const titles = screen.getAllByText('🎮 开始推演');
      expect(titles.length).toBeGreaterThanOrEqual(1);
    });

    it('应显示三个医生职称按钮', () => {
      render(
        <MemoryRouter>
          <GamePage />
        </MemoryRouter>
      );
      const buttons = screen.getAllByRole('button');
      const hasJunior = buttons.some(b => b.textContent?.includes('住院医师（初级）'));
      const hasIntermediate = buttons.some(b => b.textContent?.includes('主治医师（中级）'));
      const hasSenior = buttons.some(b => b.textContent?.includes('主任/副主任医师（高级）'));
      expect(hasJunior).toBe(true);
      expect(hasIntermediate).toBe(true);
      expect(hasSenior).toBe(true);
    });

    it('开始按钮默认禁用（名字为空）', () => {
      render(
        <MemoryRouter>
          <GamePage />
        </MemoryRouter>
      );
      const buttons = screen.getAllByRole('button');
      const startBtn = buttons.find(b => b.textContent?.includes('🚀 开始推演'));
      expect(startBtn).toBeDisabled();
    });
  });

  // ===== Playing Phase =====

  describe('Playing Phase', () => {
    it('开始游戏后应显示病例和药品选择', async () => {
      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <GamePage />
        </MemoryRouter>
      );

      // Type name
      const inputs = screen.getAllByPlaceholderText('输入姓名或昵称');
      await user.type(inputs[0], '测试医生');

      // Click start
      const buttons = screen.getAllByRole('button');
      const startBtn = buttons.find(b => b.textContent?.includes('🚀 开始推演'));
      await user.click(startBtn!);

      await waitFor(() => {
        const titles = screen.getAllByText('社区获得性肺炎（轻度）');
        expect(titles.length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getByText('💊 选择抗菌药物')).toBeInTheDocument();
    });
  });

  // ===== Feedback Phase =====

  describe('Feedback Phase', () => {
    it('提交选择后应显示反馈', async () => {
      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <GamePage />
        </MemoryRouter>
      );

      // Type name and start game
      const inputs = screen.getAllByPlaceholderText('输入姓名或昵称');
      await user.type(inputs[0], '测试医生');

      const buttons = screen.getAllByRole('button');
      const startBtn = buttons.find(b => b.textContent?.includes('🚀 开始推演'));
      await user.click(startBtn!);

      // Wait for game to start
      await waitFor(() => {
        expect(screen.getAllByText('社区获得性肺炎（轻度）').length).toBeGreaterThanOrEqual(1);
      });

      // Click "阿莫西林" drug card using userEvent
      const drugTexts = screen.getAllByText('阿莫西林');
      const drugBtn = drugTexts[0].closest('button') || drugTexts[0];
      await user.click(drugBtn);

      // Click submit
      const allBtns = screen.getAllByRole('button');
      const submitBtn = allBtns.find(b => b.textContent?.includes('✅ 确认提交'));
      await user.click(submitBtn!);

      // Wait for feedback to appear
      await waitFor(() => {
        expect(screen.getAllByText('选择合理').length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getAllByText('继续保持').length).toBeGreaterThanOrEqual(1);
    });
  });
});
