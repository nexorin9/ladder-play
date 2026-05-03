import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock recharts FIRST (before component imports) to avoid jsdom SVG issues
vi.mock('recharts', () => {
  const MockDiv = ({ children }: { children?: React.ReactNode }) => children ? <>{children}</> : null;
  const MockNull = () => null;
  return {
    ResponsiveContainer: MockDiv,
    PieChart: MockDiv,
    Pie: MockNull,
    Cell: MockNull,
    BarChart: MockDiv,
    Bar: MockNull,
    XAxis: MockNull,
    YAxis: MockNull,
    CartesianGrid: MockNull,
    Tooltip: MockNull,
    Legend: MockNull,
    RadarChart: MockDiv,
    Radar: MockNull,
    PolarGrid: MockNull,
    PolarAngleAxis: MockNull,
    PolarRadiusAxis: MockNull,
  };
});

import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ResultPage from '../../src/frontend/src/pages/ResultPage.js';

// Mock API
const mockGetGameResult = vi.fn();
const mockGetPlayerProfile = vi.fn();
const mockGetPlayerHistory = vi.fn();

vi.mock('../../src/frontend/src/services/api.js', () => ({
  getGameResult: (...args: unknown[]) => mockGetGameResult(...args),
  getPlayerProfile: (...args: unknown[]) => mockGetPlayerProfile(...args),
  getPlayerHistory: (...args: unknown[]) => mockGetPlayerHistory(...args),
}));

// Mock storage
vi.mock('../../src/frontend/src/services/storage.js', () => ({
  getPlayerName: vi.fn().mockReturnValue('测试玩家'),
}));

const MOCK_GAME_RESULT = {
  result: {
    totalScore: 850,
    maxPossibleScore: 1000,
    accuracy: 0.85,
    tierMatchRate: 0.9,
    bypassUsed: false,
    bypassCount: 0,
    feedback: [
      {
        verdict: 'perfect',
        totalScore: 100,
        tierMatch: true,
        bypassUsed: false,
        ruleResults: [
          { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: 'pass', score: 50, message: '匹配' },
          { ruleId: 'tier-access', ruleName: '处方权限', verdict: 'pass', score: 30, message: '权限符合' },
        ],
        correctDrugs: [{ id: 'amoxicillin', name: '阿莫西林' }],
        explanation: '合理选择',
        improvementTips: [],
      },
      {
        verdict: 'good',
        totalScore: 70,
        tierMatch: true,
        bypassUsed: false,
        ruleResults: [
          { ruleId: 'tier-match', ruleName: '阶梯匹配', verdict: 'pass', score: 40, message: '匹配' },
          { ruleId: 'spectrum-match', ruleName: '抗菌谱覆盖', verdict: 'warning', score: 30, message: '部分覆盖' },
        ],
        correctDrugs: [{ id: 'ceftriaxone', name: '头孢曲松' }],
        explanation: '基本合理',
        improvementTips: ['注意抗菌谱覆盖'],
      },
    ],
    scoreBreakdown: {
      detailItems: [
        { label: '阶梯匹配', score: 40, reason: '正确匹配病例级别' },
        { label: '处方权限', score: 30, reason: '符合权限要求' },
        { label: '越级使用', score: 20, reason: '未涉及越级' },
        { label: '联合理性', score: 15, reason: '联用合理' },
        { label: '抗菌谱覆盖', score: 10, reason: '部分覆盖' },
        { label: '用药安全', score: 5, reason: '无禁忌' },
      ],
    },
  },
  summary: {
    score: 850,
    accuracy: 0.85,
    tierDistribution: { nonRestricted: 1, restricted: 1, specialUse: 0 },
    commonErrors: [
      { pattern: '抗菌谱不足', frequency: 1, examples: ['选择阿莫西林治疗腹腔感染'], suggestion: '考虑加用抗厌氧菌药物' },
    ],
  },
};

const MOCK_PROFILE = {
  playerName: '测试玩家',
  style: 'precise',
  accuracy: 0.85,
  tierDistribution: { nonRestricted: 1, restricted: 1, specialUse: 0 },
  strengths: ['阶梯匹配准确', '处方权限合规'],
  weaknesses: ['抗菌谱覆盖不足'],
  commonErrors: [{ pattern: '抗菌谱不足', frequency: 1, examples: [], suggestion: '注意覆盖' }],
  totalGames: 3,
  totalScore: 2100,
  averageScore: 700,
};

const MOCK_HISTORY_RESPONSE = {
  games: [
    { id: 'game-1', playerName: '测试玩家', date: '2026-05-01', totalCases: 2, totalScore: 850, maxPossibleScore: 1000, accuracy: 0.85, doctorLevel: 'intermediate' },
    { id: 'game-2', playerName: '测试玩家', date: '2026-05-02', totalCases: 3, totalScore: 720, maxPossibleScore: 1000, accuracy: 0.72, doctorLevel: 'senior' },
  ],
};

describe('ResultPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('无 sessionId', () => {
    it('缺少会话 ID 时应显示错误', async () => {
      render(
        <MemoryRouter>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        const errorTexts = screen.getAllByText('无法加载结果');
        expect(errorTexts.length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getByText(/缺少游戏会话 ID/)).toBeInTheDocument();
    });
  });

  describe('游戏结果展示', () => {
    beforeEach(() => {
      mockGetGameResult.mockResolvedValue(MOCK_GAME_RESULT);
      mockGetPlayerProfile.mockResolvedValue(MOCK_PROFILE);
      mockGetPlayerHistory.mockResolvedValue(MOCK_HISTORY_RESPONSE);
    });

    it('应显示总分和准确率', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        const scoreTexts = screen.getAllByText('850');
        expect(scoreTexts.length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getAllByText('85%').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('90%').length).toBeGreaterThanOrEqual(1);
    });

    it('应显示评分明细', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        const items = screen.getAllByText('阶梯匹配');
        expect(items.length).toBeGreaterThanOrEqual(1);
      });
    });

    it('应显示回合得分明细表', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        // Use text match function to handle emoji prefix
        const found = screen.getAllByText((content: string) => content.includes('回合得分明细'));
        expect(found.length).toBeGreaterThanOrEqual(1);
      });
    });

    it('应显示玩家画像', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        const styleLabels = screen.getAllByText('精准型');
        expect(styleLabels.length).toBeGreaterThanOrEqual(1);
      });
    });

    it('应显示历史对比', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        // Use text match function to handle emoji prefix
        const found = screen.getAllByText((content: string) => content.includes('历史对比'));
        expect(found.length).toBeGreaterThanOrEqual(1);
      });
    });

    it('应显示操作按钮', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        const btns = screen.getAllByText('🔄 再来一局');
        expect(btns.length).toBeGreaterThanOrEqual(1);
      });
    });

    it('应显示导出按钮', async () => {
      render(
        <MemoryRouter initialEntries={['/result?sessionId=test-session']}>
          <ResultPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        const btns = screen.getAllByText('导出 JSON');
        expect(btns.length).toBeGreaterThanOrEqual(1);
      });
    });
  });
});
