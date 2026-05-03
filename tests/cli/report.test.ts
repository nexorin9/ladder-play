import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { GameEngine } from '../../src/engine/game-state.js';
import { DoctorLevel, AntimicrobialTier } from '../../src/shared/types.js';
import {
  saveGameResult,
  listGameHistory,
  loadGameRecord,
  exportJSON,
  exportCSV,
  showLeaderboard,
  replayGame,
  getDataDir,
  SavedGameRecord,
} from '../../src/cli/report.js';

describe('Report Module', () => {
  let engine: GameEngine;

  beforeEach(() => {
    engine = new GameEngine();
  });

  it('saveGameResult persists game record to disk', async () => {
    const session = engine.startGame({
      doctorLevel: DoctorLevel.Junior,
      caseCount: 1,
      playerName: '测试保存',
    });

    const current = engine.getCurrentCase(session.id);
    expect(current).not.toBeNull();

    const action = {
      selectedDrugIds: [current!.correctDrugIds[0]],
      tier: current!.tierRequired,
      bypassRequested: false,
    };

    engine.submitAction(session.id, action);
    engine.nextCase(session.id);
    const result = engine.endGame(session.id);
    expect(result).not.toBeNull();

    const savedPath = await saveGameResult(session, result!);
    expect(savedPath).toContain(session.id);
    expect(savedPath).toContain('.json');

    // Verify file exists and is valid JSON
    const content = await fs.readFile(savedPath, 'utf-8');
    const parsed: SavedGameRecord = JSON.parse(content);
    expect(parsed.session.id).toBe(session.id);
    expect(parsed.result.totalScore).toBe(result!.totalScore);
    expect(parsed.savedAt).toBeDefined();

    // Cleanup
    await fs.unlink(savedPath);
  });

  it('listGameHistory returns summaries sorted by date', async () => {
    // Create two game records
    const session1 = engine.startGame({
      doctorLevel: DoctorLevel.Junior,
      caseCount: 1,
      playerName: '玩家A',
    });
    const s1case = engine.getCurrentCase(session1.id);
    engine.submitAction(session1.id, {
      selectedDrugIds: [s1case!.correctDrugIds[0]],
      tier: s1case!.tierRequired,
      bypassRequested: false,
    });
    engine.nextCase(session1.id);
    const result1 = engine.endGame(session1.id);

    // Small delay to ensure different timestamps
    await new Promise(r => setTimeout(r, 10));

    const session2 = engine.startGame({
      doctorLevel: DoctorLevel.Senior,
      caseCount: 1,
      playerName: '玩家B',
    });
    const s2case = engine.getCurrentCase(session2.id);
    engine.submitAction(session2.id, {
      selectedDrugIds: [s2case!.correctDrugIds[0]],
      tier: s2case!.tierRequired,
      bypassRequested: false,
    });
    engine.nextCase(session2.id);
    const result2 = engine.endGame(session2.id);

    const p1 = await saveGameResult(session1, result1!);
    const p2 = await saveGameResult(session2, result2!);

    const history = await listGameHistory();
    expect(history.length).toBeGreaterThanOrEqual(2);

    // Most recent first
    for (let i = 1; i < history.length; i++) {
      expect(history[i - 1].date.getTime()).toBeGreaterThanOrEqual(history[i].date.getTime());
    }

    // Cleanup
    await fs.unlink(p1);
    await fs.unlink(p2);
  });

  it('loadGameRecord returns null for non-existent game', async () => {
    const record = await loadGameRecord('non-existent-id');
    expect(record).toBeNull();
  });

  it('exportJSON creates valid JSON file', async () => {
    const session = engine.startGame({
      doctorLevel: DoctorLevel.Junior,
      caseCount: 1,
      playerName: '导出测试',
    });
    const current = engine.getCurrentCase(session.id);
    engine.submitAction(session.id, {
      selectedDrugIds: [current!.correctDrugIds[0]],
      tier: current!.tierRequired,
      bypassRequested: false,
    });
    engine.nextCase(session.id);
    const result = engine.endGame(session.id);

    const savedPath = await saveGameResult(session, result!);

    // Export to a temp file
    const tmpPath = path.join(getDataDir(), `${session.id}_export_test.json`);
    const exportedPath = await exportJSON(session.id, tmpPath);
    expect(exportedPath).toBe(tmpPath);

    const content = await fs.readFile(exportedPath, 'utf-8');
    const parsed = JSON.parse(content);
    expect(parsed.session.id).toBe(session.id);
    expect(parsed.result.totalScore).toBe(result!.totalScore);

    // Cleanup
    await fs.unlink(savedPath);
    await fs.unlink(exportedPath);
  });

  it('exportCSV creates valid CSV file', async () => {
    const session = engine.startGame({
      doctorLevel: DoctorLevel.Intermediate,
      caseCount: 2,
      playerName: 'CSV测试',
    });

    // Play through 2 cases
    for (let i = 0; i < 2; i++) {
      const current = engine.getCurrentCase(session.id);
      const action = {
        selectedDrugIds: [current!.correctDrugIds[0]],
        tier: current!.tierRequired,
        bypassRequested: false,
      };
      engine.submitAction(session.id, action);
      engine.nextCase(session.id);
    }

    const result = engine.endGame(session.id);
    const savedPath = await saveGameResult(session, result!);

    // Export CSV
    const csvPath = path.join(getDataDir(), `${session.id}_test.csv`);
    const exportedPath = await exportCSV(session.id, csvPath);

    const content = await fs.readFile(exportedPath, 'utf-8');
    expect(content).toContain('病例序号');
    expect(content).toContain('得分');
    expect(content).toContain('阶梯匹配');

    // Should have header + 2 data rows
    const lines = content.trim().split('\n');
    expect(lines.length).toBe(3); // header + 2 cases

    // Cleanup
    await fs.unlink(savedPath);
    await fs.unlink(exportedPath);
  });

  it('showLeaderboard aggregates by player name', async () => {
    // Create 2 games for same player
    const session1 = engine.startGame({
      doctorLevel: DoctorLevel.Junior,
      caseCount: 1,
      playerName: '排行玩家',
    });
    const s1case = engine.getCurrentCase(session1.id);
    engine.submitAction(session1.id, {
      selectedDrugIds: [s1case!.correctDrugIds[0]],
      tier: s1case!.tierRequired,
      bypassRequested: false,
    });
    engine.nextCase(session1.id);
    const result1 = engine.endGame(session1.id);

    const session2 = engine.startGame({
      doctorLevel: DoctorLevel.Junior,
      caseCount: 1,
      playerName: '排行玩家',
    });
    const s2case = engine.getCurrentCase(session2.id);
    engine.submitAction(session2.id, {
      selectedDrugIds: [s2case!.correctDrugIds[0]],
      tier: s2case!.tierRequired,
      bypassRequested: false,
    });
    engine.nextCase(session2.id);
    const result2 = engine.endGame(session2.id);

    const p1 = await saveGameResult(session1, result1!);
    const p2 = await saveGameResult(session2, result2!);

    const board = await showLeaderboard();
    const playerEntry = board.find(e => e.playerName === '排行玩家');
    expect(playerEntry).toBeDefined();
    expect(playerEntry!.totalGames).toBe(2);
    expect(playerEntry!.totalScore).toBe(result1!.totalScore + result2!.totalScore);

    // Cleanup
    await fs.unlink(p1);
    await fs.unlink(p2);
  });

  it('exportJSON throws error for non-existent game', async () => {
    await expect(exportJSON('non-existent-id')).rejects.toThrow('未找到');
  });

  it('exportCSV throws error for non-existent game', async () => {
    await expect(exportCSV('non-existent-id')).rejects.toThrow('未找到');
  });
});
