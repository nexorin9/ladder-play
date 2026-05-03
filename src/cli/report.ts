import * as fs from 'fs/promises';
import * as path from 'path';
import { fileURLToPath } from 'url';
import {
  GameSession,
  GameResult,
  GameSummary,
  DoctorLevel,
} from '../shared/types.js';
import { TIER_LABELS, DOCTOR_LABELS } from '../shared/constants.js';

// ===== File Storage Helpers =====

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data/games');

export function getDataDir(): string {
  return DATA_DIR;
}

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

export interface SavedGameRecord {
  session: GameSession;
  result: GameResult;
  savedAt: string;
}

function getGameFilePath(gameId: string): string {
  return path.join(DATA_DIR, `${gameId}.json`);
}

// ===== Public API =====

/**
 * 保存游戏结果到 data/games/ 目录
 */
export async function saveGameResult(
  session: GameSession,
  result: GameResult,
): Promise<string> {
  await ensureDataDir();
  const record: SavedGameRecord = {
    session,
    result,
    savedAt: new Date().toISOString(),
  };
  const fp = getGameFilePath(session.id);
  await fs.writeFile(fp, JSON.stringify(record, null, 2), 'utf-8');
  return fp;
}

/**
 * 列出所有历史游戏记录摘要
 */
export async function listGameHistory(): Promise<GameSummary[]> {
  await ensureDataDir();
  let files: string[];
  try {
    files = await fs.readdir(DATA_DIR);
  } catch {
    return [];
  }

  const summaries: GameSummary[] = [];

  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    try {
      const data = await fs.readFile(path.join(DATA_DIR, file), 'utf-8');
      const record: SavedGameRecord = JSON.parse(data);
      const s = record.session;
      const r = record.result;
      summaries.push({
        id: s.id,
        playerName: s.playerName,
        date: new Date(s.startTime),
        totalCases: s.actions.length,
        totalScore: r.totalScore,
        maxPossibleScore: r.maxPossibleScore,
        accuracy: r.accuracy,
        doctorLevel: s.doctorLevel,
      });
    } catch {
      // skip corrupted files
    }
  }

  return summaries.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * 加载指定游戏记录
 */
export async function loadGameRecord(gameId: string): Promise<SavedGameRecord | null> {
  await ensureDataDir();
  try {
    const data = await fs.readFile(getGameFilePath(gameId), 'utf-8');
    return JSON.parse(data) as SavedGameRecord;
  } catch {
    return null;
  }
}

/**
 * 导出游戏记录为 JSON 文件
 */
export async function exportJSON(gameId: string, filepath?: string): Promise<string> {
  const record = await loadGameRecord(gameId);
  if (!record) throw new Error(`游戏记录 ${gameId} 未找到`);

  const outputPath = filepath ?? path.join(DATA_DIR, `${gameId}.json`);
  await fs.writeFile(outputPath, JSON.stringify(record, null, 2), 'utf-8');
  return outputPath;
}

/**
 * 导出游戏记录为 CSV 文件（病例级别数据）
 */
export async function exportCSV(gameId: string, filepath?: string): Promise<string> {
  const record = await loadGameRecord(gameId);
  if (!record) throw new Error(`游戏记录 ${gameId} 未找到`);

  const rows: string[] = [];
  // CSV header (BOM + columns)
  rows.push('病例序号,病例名称,严重度,感染类型,难度,选择药品ID,药品级别,得分,阶梯匹配,处方权限,越级使用,联用,抗菌谱,禁忌');

  for (let i = 0; i < record.session.actions.length; i++) {
    const action = record.session.actions[i];
    const caseSc = record.session.cases.find(c => c.id === action.caseId);
    if (!caseSc) continue;

    const ruleResults = action.result;
    const getScore = (ruleId: string): string => {
      const r = ruleResults.find(rr => rr.ruleId === ruleId);
      return r ? r.score.toString() : '0';
    };

    const selectedDrugIds = action.action.selectedDrugIds.join(';');
    rows.push([
      i + 1,
      `"${caseSc.title}"`,
      caseSc.severity,
      caseSc.infectionType,
      caseSc.difficulty,
      `"${selectedDrugIds}"`,
      action.action.tier,
      action.score,
      getScore('tier-match'),
      getScore('tier-access'),
      getScore('bypass'),
      getScore('combination'),
      getScore('spectrum-match'),
      getScore('contraindication'),
    ].join(','));
  }

  const outputPath = filepath ?? path.join(DATA_DIR, `${gameId}.csv`);
  // Write with BOM for Excel compatibility
  await fs.writeFile(outputPath, '﻿' + rows.join('\n'), 'utf-8');
  return outputPath;
}

// ===== Leaderboard =====

export interface PlayerLeaderboardEntry {
  rank: number;
  playerName: string;
  totalScore: number;
  averageAccuracy: number;
  totalGames: number;
  bestScore: number;
  levels: DoctorLevel[];
}

/**
 * 计算排行榜（按玩家聚合）
 */
export async function showLeaderboard(): Promise<PlayerLeaderboardEntry[]> {
  const summaries = await listGameHistory();

  // Aggregate by player name
  const playerMap = new Map<string, {
    totalScore: number;
    totalMax: number;
    games: number;
    bestScore: number;
    levels: Set<DoctorLevel>;
  }>();

  for (const s of summaries) {
    const key = s.playerName;
    if (!playerMap.has(key)) {
      playerMap.set(key, { totalScore: 0, totalMax: 0, games: 0, bestScore: 0, levels: new Set() });
    }
    const entry = playerMap.get(key)!;
    entry.totalScore += s.totalScore;
    entry.totalMax += s.maxPossibleScore;
    entry.games++;
    entry.bestScore = Math.max(entry.bestScore, s.totalScore);
    entry.levels.add(s.doctorLevel);
  }

  const leaderboard: PlayerLeaderboardEntry[] = Array.from(playerMap.entries())
    .map(([playerName, data]) => ({
      playerName,
      totalScore: data.totalScore,
      averageAccuracy: data.totalMax > 0
        ? Math.round((data.totalScore / data.totalMax) * 10000) / 10000
        : 0,
      totalGames: data.games,
      bestScore: data.bestScore,
      levels: Array.from(data.levels),
    }))
    .sort((a, b) => b.totalScore - a.totalScore)
    .map((entry, index) => ({ rank: index + 1, ...entry }));

  return leaderboard;
}

// ===== Replay =====

/**
 * 复盘指定游戏（逐步回放）
 */
export async function replayGame(gameId: string): Promise<void> {
  const record = await loadGameRecord(gameId);
  if (!record) {
    console.error(`游戏记录 ${gameId} 未找到`);
    return;
  }

  const { session, result } = record;

  console.log(`\n═══════════════════════════════════════════`);
  console.log(`  游戏复盘 — ${session.playerName}`);
  console.log(`  日期: ${new Date(session.startTime).toLocaleString()}`);
  console.log(`  职称: ${DOCTOR_LABELS[session.doctorLevel] || session.doctorLevel}`);
  console.log(`═══════════════════════════════════════════\n`);

  for (let i = 0; i < session.actions.length; i++) {
    const action = session.actions[i];
    const caseSc = session.cases.find(c => c.id === action.caseId);
    if (!caseSc) continue;

    console.log(`── 第 ${i + 1}/${session.actions.length} 题 ──────────────────────`);
    console.log(`  病例: ${caseSc.title}`);
    console.log(`  严重度: ${caseSc.severity}  |  感染: ${caseSc.infectionType}`);
    console.log(`  患者: ${caseSc.patientInfo.age}岁/${caseSc.patientInfo.gender === 'male' ? '男' : '女'}`);
    console.log(`  过敏: ${caseSc.patientInfo.allergies.length ? caseSc.patientInfo.allergies.join('、') : '无'}`);
    console.log(`  选择: ${action.action.selectedDrugIds.join(', ') || '(未选择)'}`);
    console.log(`  级别: ${TIER_LABELS[action.action.tier]}`);
    console.log(`  得分: ${action.score}`);

    for (const r of action.result) {
      const icon = r.verdict === 'pass' ? '✓' :
        r.verdict === 'fail' ? '✗' :
        r.verdict === 'warning' ? '⚠' : '–';
      const sc = r.score >= 0 ? `+${r.score}` : `${r.score}`;
      console.log(`    ${icon} ${r.ruleName}: ${sc}`);
    }
    console.log(`  ${'─'.repeat(40)}`);
    console.log('');
  }

  // Summary
  console.log(`── 总结果 ──────────────────────────────`);
  const pct = (result.accuracy * 100).toFixed(1);
  console.log(`  总分: ${result.totalScore} / ${result.maxPossibleScore}`);
  console.log(`  准确率: ${pct}%`);
  console.log(`  阶梯匹配率: ${(result.tierMatchRate * 100).toFixed(0)}%`);
  console.log(`  越级次数: ${result.bypassCount}`);
  console.log(`────────────────────────────────────────\n`);
}

// ===== CLI Display Helpers =====

/**
 * 在控制台打印历史记录列表
 */
export async function displayHistory(): Promise<void> {
  const history = await listGameHistory();

  if (history.length === 0) {
    console.log('\n暂无游戏记录。请先运行 ladder-play play 进行游戏。\n');
    return;
  }

  console.log(`\n═══════════════════════════════════════════`);
  console.log(`  游戏历史记录（共 ${history.length} 条）`);
  console.log(`═══════════════════════════════════════════\n`);

  for (const h of history) {
    const dateStr = new Date(h.date).toLocaleString();
    const pct = (h.accuracy * 100).toFixed(1);
    console.log(`  ${h.id.slice(0, 8)}...`);
    console.log(`  玩家: ${h.playerName.padEnd(12)}  日期: ${dateStr}`);
    console.log(`  分数: ${h.totalScore}/${h.maxPossibleScore}  (${pct}%)  |  病例: ${h.totalCases}  |  职称: ${DOCTOR_LABELS[h.doctorLevel] || h.doctorLevel}`);
    console.log(`  ${'─'.repeat(50)}`);
  }
  console.log('');
}

/**
 * 在控制台打印排行榜
 */
export async function displayLeaderboard(): Promise<void> {
  const board = await showLeaderboard();

  if (board.length === 0) {
    console.log('\n暂无排行榜数据。请先运行 ladder-play play 进行游戏。\n');
    return;
  }

  console.log(`\n═══════════════════════════════════════════`);
  console.log(`  🏆 排行榜`);
  console.log(`═══════════════════════════════════════════\n`);
  console.log(`  排名  玩家             总分      平均准确率  游戏数  最佳`);

  for (const entry of board) {
    const pct = (entry.averageAccuracy * 100).toFixed(1);
    const rankStr = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : ` ${entry.rank}.`;
    console.log(`  ${rankStr}   ${entry.playerName.padEnd(16)} ${String(entry.totalScore).padStart(6)}    ${pct.padStart(7)}%    ${String(entry.totalGames).padStart(3)}    ${entry.bestScore}`);
  }
  console.log('');
}
