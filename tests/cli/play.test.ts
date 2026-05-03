import { GameEngine } from '../../src/engine/game-state.js';
import { DoctorLevel, AntimicrobialTier } from '../../src/shared/types.js';
import { isBypassAllowed, canPrescribe } from '../../src/engine/classification.js';
import { Profiler } from '../../src/engine/profiling.js';
import { describe, it, expect } from 'vitest';

describe('CLI Game Flow', () => {
  it('can start and complete a game with junior doctor', () => {
    const engine = new GameEngine();
    const session = engine.startGame({
      doctorLevel: DoctorLevel.Junior,
      caseCount: 3,
      playerName: '测试玩家',
    });

    expect(session.id).toBeDefined();
    expect(session.cases.length).toBe(3);
    expect(session.phase).toBe('case_intro');

    // Play through 3 cases
    for (let i = 0; i < 3; i++) {
      const current = engine.getCurrentCase(session.id);
      expect(current).not.toBeNull();

      // Pick first drug from correct drugs if available, otherwise pick first available drug
      const drugId = current!.correctDrugIds[0];

      const action = {
        selectedDrugIds: [drugId],
        tier: AntimicrobialTier.NonRestricted,
        bypassRequested: false,
      };

      const result = engine.submitAction(session.id, action);
      expect(result).not.toBeNull();
      expect(result!.feedback).toBeDefined();
      expect(result!.result.length).toBeGreaterThan(0);

      // Move to next
      if (i < 2) {
        const next = engine.nextCase(session.id);
        expect(next).not.toBeNull();
      } else {
        const next = engine.nextCase(session.id);
        expect(next).toBeNull();
        expect(session.phase).toBe('result');
      }
    }

    // End game
    const gameResult = engine.endGame(session.id);
    expect(gameResult).not.toBeNull();
    expect(gameResult!.totalScore).toBeGreaterThanOrEqual(0);
    expect(gameResult!.accuracy).toBeGreaterThanOrEqual(0);
    expect(gameResult!.scoreBreakdown.detailItems.length).toBeGreaterThan(0);

    // Profiling
    const profiler = new Profiler();
    const profile = profiler.buildProfile([session]);
    expect(profile.playerName).toBe('测试玩家');
    expect(profile.style).toBeDefined();
    expect(profile.strengths.length).toBeGreaterThan(0);
    expect(profiler.generateProfileDescription(profile)).toContain('【');
  });

  it('handles senior doctor with consultation path', () => {
    const engine = new GameEngine();
    const session = engine.startGame({
      doctorLevel: DoctorLevel.Senior,
      caseCount: 1,
      playerName: '主任医师',
    });

    const current = engine.getCurrentCase(session.id);
    // Senior can prescribe special use drugs with consultation
    const action = {
      selectedDrugIds: [current!.correctDrugIds[0]],
      tier: current!.tierRequired,
      bypassRequested: false,
    };

    const result = engine.submitAction(session.id, action);
    expect(result).not.toBeNull();
  });

  it('junior doctor bypass flow works', () => {
    // Junior can bypass to restricted in emergency
    expect(canPrescribe(DoctorLevel.Junior, AntimicrobialTier.NonRestricted)).toBe(true);
    expect(canPrescribe(DoctorLevel.Junior, AntimicrobialTier.Restricted)).toBe(false);
    expect(isBypassAllowed(DoctorLevel.Junior, AntimicrobialTier.Restricted, true)).toBe(true);
    expect(isBypassAllowed(DoctorLevel.Junior, AntimicrobialTier.SpecialUse, true)).toBe(false); // can't bypass 2 levels
  });

  it('intermediate doctor bypass flow works', () => {
    expect(canPrescribe(DoctorLevel.Intermediate, AntimicrobialTier.NonRestricted)).toBe(true);
    expect(canPrescribe(DoctorLevel.Intermediate, AntimicrobialTier.Restricted)).toBe(true);
    expect(canPrescribe(DoctorLevel.Intermediate, AntimicrobialTier.SpecialUse)).toBe(false);
    expect(isBypassAllowed(DoctorLevel.Intermediate, AntimicrobialTier.SpecialUse, true)).toBe(true);
  });
});
