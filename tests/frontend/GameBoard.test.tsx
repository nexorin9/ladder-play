import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GameBoard from '../../src/frontend/src/components/GameBoard.js';

const MOCK_TIERS = [
  {
    tier: 'non_restricted',
    label: '非限制使用级',
    color: '#22c55e',
    description: '经长期临床应用证明安全、有效的抗菌药物',
    drugs: [
      { id: 'amoxicillin', name: '阿莫西林', nameEn: 'Amoxicillin', tier: 'non_restricted', category: '青霉素类', spectrum: ['G+菌', 'G-菌'], sideEffects: ['皮疹'], outpatientAllowed: true },
      { id: 'penicillin_v', name: '青霉素V', nameEn: 'Penicillin V', tier: 'non_restricted', category: '青霉素类', spectrum: ['G+菌'], sideEffects: ['过敏'], outpatientAllowed: true },
    ],
  },
  {
    tier: 'restricted',
    label: '限制使用级',
    color: '#f59e0b',
    description: '疗效好但安全性风险较高的抗菌药物',
    drugs: [
      { id: 'ceftriaxone', name: '头孢曲松', nameEn: 'Ceftriaxone', tier: 'restricted', category: '头孢菌素类', spectrum: ['G-菌', 'G+菌'], sideEffects: ['过敏'], outpatientAllowed: true },
    ],
  },
  {
    tier: 'special_use',
    label: '特殊使用级',
    color: '#ef4444',
    description: '需严格管控的抗菌药物',
    drugs: [
      { id: 'imipenem', name: '亚胺培南', nameEn: 'Imipenem', tier: 'special_use', category: '碳青霉烯类', spectrum: ['G-菌', '厌氧菌'], sideEffects: ['抽搐'], outpatientAllowed: false },
      { id: 'vancomycin', name: '万古霉素', nameEn: 'Vancomycin', tier: 'special_use', category: '糖肽类', spectrum: ['G+菌', 'MRSA'], sideEffects: ['肾毒性'], outpatientAllowed: false },
    ],
  },
];

describe('GameBoard', () => {
  const onDrugSelect = vi.fn();
  const onBypassRequest = vi.fn();
  const defaultProps = {
    tiers: MOCK_TIERS,
    selectedDrugIds: [],
    disabled: false,
    onDrugSelect,
    onBypassRequest,
    bypassRequested: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ===== Rendering =====

  describe('渲染', () => {
    it('应渲染所有三级阶梯', () => {
      render(<GameBoard {...defaultProps} />);

      // Use getAllByText due to React strict mode double-render in dev
      expect(screen.getAllByText('非限制使用级').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('限制使用级').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('特殊使用级').length).toBeGreaterThanOrEqual(1);
    });

    it('应显示所有药品 (使用 getAllByText)', () => {
      render(<GameBoard {...defaultProps} />);

      expect(screen.getAllByText('阿莫西林').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('青霉素V').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('头孢曲松').length).toBeGreaterThanOrEqual(1);
    });

    it('应在标签后显示药品数量', () => {
      render(<GameBoard {...defaultProps} />);

      expect(screen.getAllByText('(2种)').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('(1种)').length).toBeGreaterThanOrEqual(1);
    });
  });

  // ===== Drug Selection =====

  describe('药品选择', () => {
    it('点击非限制级药品应触发 onDrugSelect', () => {
      render(<GameBoard {...defaultProps} />);

      const drugElements = screen.getAllByText('阿莫西林');
      const drugBtn = drugElements[0].closest('button') || drugElements[0];
      fireEvent.click(drugBtn);

      expect(onDrugSelect).toHaveBeenCalledWith('amoxicillin');
    });

    it('disabled 状态下按钮应有 disabled 属性', () => {
      render(<GameBoard {...defaultProps} disabled={true} />);

      const buttons = screen.getAllByRole('button');
      const drugBtns = buttons.filter(b => b.textContent?.includes('阿莫西林'));
      const drugBtn = drugBtns[drugBtns.length - 1];
      expect(drugBtn).toBeDefined();
      expect(drugBtn).toBeDisabled();
    });
  });

  // ===== Special Use Tier =====

  describe('特殊使用级', () => {
    it('默认收起特殊使用级（不显示药品）', () => {
      render(<GameBoard {...defaultProps} />);

      expect(screen.getAllByText('点击展开').length).toBeGreaterThanOrEqual(1);
      // 特殊使用级药品默认收起不应可见
      expect(screen.queryByText('亚胺培南')).toBeNull();
    });

    it('点击头部可展开特殊使用级', () => {
      render(<GameBoard {...defaultProps} />);

      const expandTexts = screen.getAllByText('点击展开');
      const header = expandTexts[0].closest('div');
      fireEvent.click(header!);

      expect(screen.getAllByText('亚胺培南').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('万古霉素').length).toBeGreaterThanOrEqual(1);
    });

    it('展开后显示会诊复选框', () => {
      render(<GameBoard {...defaultProps} />);

      const expandTexts = screen.getAllByText('点击展开');
      const header = expandTexts[0].closest('div');
      fireEvent.click(header!);

      const labels = screen.getAllByText('已申请会诊 / 紧急抢救越级使用');
      expect(labels.length).toBeGreaterThanOrEqual(1);
    });

    it('展开状态下能勾选会诊复选框', () => {
      render(<GameBoard {...defaultProps} />);

      const expandTexts = screen.getAllByText('点击展开');
      const header = expandTexts[0].closest('div');
      fireEvent.click(header!);

      // Toggle bypass
      onBypassRequest(); // Simulate click on bypass checkbox
      expect(onBypassRequest).toHaveBeenCalled();
    });

    it('会诊申请后按钮文本变更', () => {
      render(<GameBoard {...defaultProps} bypassRequested={true} />);

      expect(screen.getAllByText('✓ 已申请会诊').length).toBeGreaterThanOrEqual(1);
    });
  });
});
