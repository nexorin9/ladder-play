import { Command } from 'commander';
import * as readline from 'readline';
import {
  GameEngine,
  GameEngineConfig,
} from '../engine/game-state.js';
import {
  DoctorLevel,
  AntimicrobialTier,
  GameAction,
  CaseScenario,
  Feedback,
  GameResult,
  GameSession,
  Drug,
} from '../shared/types.js';
import {
  DRUG_DATABASE,
  TIER_LABELS,
  DOCTOR_LABELS,
  DEFAULT_CASE_COUNT,
} from '../shared/constants.js';
import {
  getDrugById,
  getDrugsByTier,
  isBypassAllowed,
  canPrescribe,
} from '../engine/classification.js';
import { Profiler } from '../engine/profiling.js';
import {
  saveGameResult,
  displayHistory,
  displayLeaderboard,
  replayGame,
  exportJSON,
  exportCSV,
} from './report.js';

// ===== ANSI Color Helpers =====
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
};

function green(t: string): string { return `${C.green}${t}${C.reset}`; }
function red(t: string): string { return `${C.red}${t}${C.reset}`; }
function yellow(t: string): string { return `${C.yellow}${t}${C.reset}`; }
function cyan(t: string): string { return `${C.cyan}${t}${C.reset}`; }
function gray(t: string): string { return `${C.gray}${t}${C.reset}`; }
function bold(t: string): string { return `${C.bold}${t}${C.reset}`; }
function dim(t: string): string { return `${C.dim}${t}${C.reset}`; }

function tierColor(t: string, tier: AntimicrobialTier): string {
  const fn = tier === AntimicrobialTier.NonRestricted ? green :
    tier === AntimicrobialTier.Restricted ? yellow : red;
  return fn(t);
}

// ===== Display =====

function banner(title: string): void {
  console.log(`\n${C.cyan}${'═'.repeat(56)}${C.reset}`);
  console.log(`${C.bold}${C.cyan}  ${title}${C.reset}`);
  console.log(`${C.cyan}${'═'.repeat(56)}${C.reset}\n`);
}

function sep(): void {
  console.log(gray('─'.repeat(50)));
}

function cw(n: number): void {
  process.stdout.write('\x1b[2J\x1b[H');
  console.log(`${bold(cyan('阶梯弈 — 抗菌药物分级管理阶梯用药推演游戏'))}`);
  console.log(gray('─'.repeat(56)));
}

// ===== Game UI =====

interface CliOptions {
  mode: string;
  cases: string;
  level: string;
  player: string;
  bypassReason: boolean;
}

function parseLevel(s: string): DoctorLevel {
  switch (s) {
    case 'senior': return DoctorLevel.Senior;
    case 'intermediate': return DoctorLevel.Intermediate;
    default: return DoctorLevel.Junior;
  }
}

interface DrugEntry {
  index: number;
  drug: Drug;
  status: 'available' | 'bypass' | 'forbidden';
  statusText: string;
}

function buildDrugEntries(doctorLevel: DoctorLevel): DrugEntry[] {
  let idx = 1;
  const entries: DrugEntry[] = [];
  const tiers = [
    AntimicrobialTier.NonRestricted,
    AntimicrobialTier.Restricted,
    AntimicrobialTier.SpecialUse,
  ];
  for (const tier of tiers) {
    const drugs = getDrugsByTier(tier);
    for (const drug of drugs) {
      let status: DrugEntry['status'];
      let statusText: string;
      if (canPrescribe(doctorLevel, drug.tier)) {
        status = 'available';
        statusText = '✓ 可直接开具';
      } else if (isBypassAllowed(doctorLevel, drug.tier, true)) {
        status = 'bypass';
        statusText = '⚡ 越级使用（需确认）';
      } else {
        status = 'forbidden';
        statusText = '✗ 无处方权';
      }
      entries.push({ index: idx++, drug, status, statusText });
    }
  }
  return entries;
}

function showIntro(opts: CliOptions): void {
  cw(0);
  console.log(`\n  ${bold('玩家')}: ${opts.player}`);
  console.log(`  ${bold('职称')}: ${DOCTOR_LABELS[opts.level] || opts.level}`);
  console.log(`  ${bold('病例数')}: ${opts.cases}`);
  console.log(`  ${bold('模式')}: ${opts.mode === 'quick' ? '快速' : '完整'}`);
  console.log();
  console.log(gray('  游戏规则:'));
  console.log(gray('  根据患者病情选择合适的抗菌药物。药品分为三级:'));
  console.log(`  ${green('■ 非限制使用级')} ${gray('— 住院医师及以上，轻中度感染')}`);
  console.log(`  ${yellow('■ 限制使用级')} ${gray('— 主治医师及以上，中重度感染')}`);
  console.log(`  ${red('■ 特殊使用级')} ${gray('— 高级职称+会诊，重症/特殊感染')}`);
  console.log(`\n  ${dim('按 Enter 开始...')}`);
}

function showCaseInfo(c: CaseScenario, idx: number, total: number): void {
  cw(idx);
  banner(`第 ${idx + 1} / ${total} 题`);
  console.log(`  ${bold(c.title)}`);
  console.log(`  ${gray(`严重度: ${c.severity}  |  感染: ${c.infectionType}  |  难度: ${'★'.repeat(c.difficulty)}${'☆'.repeat(5 - c.difficulty)}`)}`);
  sep();

  console.log(`  ${bold('患者')} ${c.patientInfo.age}岁/${c.patientInfo.gender === 'male' ? '男' : '女'}/${c.patientInfo.weight}kg`);
  if (c.patientInfo.allergies.length) console.log(`  ${red('⚠ 过敏')}: ${c.patientInfo.allergies.join('、')}`);
  if (c.patientInfo.underlyingConditions.length) console.log(`  ${yellow('⚠ 基础病')}: ${c.patientInfo.underlyingConditions.join('、')}`);
  if (c.patientInfo.specialPopulation.length) console.log(`  ${yellow('⚠ 特殊')}: ${c.patientInfo.specialPopulation.join('、')}`);
  console.log(`  ${gray(`肝: ${c.patientInfo.organFunction.liver}  |  肾: ${c.patientInfo.organFunction.renal}`)}`);
  sep();

  console.log(`  ${bold('病情')}: ${c.description}`);
  sep();

  const vs = c.vitalSigns;
  console.log(`  ${bold('体征')} T ${vs.temperature}  HR ${vs.heartRate}  BP ${vs.bloodPressure}`);
  console.log(`  R ${vs.respiratoryRate}  SpO₂ ${vs.oxygenSaturation}`);
  sep();

  if (c.labFindings.length) {
    console.log(`  ${bold('检查')}`);
    c.labFindings.forEach(f => console.log(`  • ${f}`));
    sep();
  }
}

function showDrugList(entries: DrugEntry[]): void {
  console.log(`  ${bold('抗菌药物清单')}`);
  let currentTier: AntimicrobialTier | null = null;
  for (const e of entries) {
    if (e.drug.tier !== currentTier) {
      currentTier = e.drug.tier;
      console.log(`\n  ${tierColor('■ ' + TIER_LABELS[currentTier], currentTier)}`);
    }
    const sn = e.index.toString().padEnd(3);
    const statusShow = e.status === 'available' ? green(e.statusText) :
      e.status === 'bypass' ? yellow(e.statusText) : red(e.statusText);
    console.log(`  ${sn} ${e.drug.name.padEnd(12)} ${gray(e.drug.nameEn.padEnd(20))} ${statusShow}`);
    console.log(`      ${gray(`${e.drug.spectrum.join('、')}  |  ${e.drug.commonDosage}`)}`);
    if (e.drug.note) console.log(`      ${gray('备注: ' + e.drug.note)}`);
  }
  console.log();
}

function showFeedbackUI(feedback: Feedback): void {
  cw(100);
  banner('判定反馈');

  const vLabel = feedback.verdict === 'perfect' ? '完美' :
    feedback.verdict === 'good' ? '良好' :
    feedback.verdict === 'fair' ? '一般' : '需改进';
  const vFn = feedback.verdict === 'perfect' ? green :
    feedback.verdict === 'good' ? cyan :
    feedback.verdict === 'fair' ? yellow : red;

  console.log(`  ${bold('判定')}: ${vFn(bold(vLabel))}  |  ${bold('得分')}: ${feedback.totalScore}`);
  console.log();
  console.log(`  ${feedback.explanation}`);
  sep();

  for (const r of feedback.ruleResults) {
    const icon = r.verdict === 'pass' ? green('✓') :
      r.verdict === 'fail' ? red('✗') :
      r.verdict === 'warning' ? yellow('⚠') : gray('–');
    const sc = r.score >= 0 ? green(`+${r.score}`) : red(`${r.score}`);
    console.log(`  ${icon} ${r.ruleName}: ${sc}`);
    console.log(`       ${gray(r.message)}`);
  }
  sep();

  if (feedback.improvementTips.length) {
    console.log(`  ${bold('改进')}`);
    feedback.improvementTips.forEach(t => console.log(`  ${yellow('→')} ${t}`));
    console.log();
  }

  if (feedback.verdict !== 'perfect' && feedback.correctDrugs.length) {
    console.log(`  ${bold('参考')}: 推荐用药 — ${feedback.correctDrugs.map(d => d.name).join('、')}`);
  }
}

function showResultUI(
  result: GameResult,
  session: GameSession,
  playerName: string,
): void {
  cw(200);
  banner('游戏结束！');

  const pct = (result.accuracy * 100).toFixed(1);
  const accFn = result.accuracy >= 0.7 ? green : result.accuracy >= 0.5 ? yellow : red;
  const stars = result.accuracy >= 0.9 ? '⭐⭐⭐⭐⭐' :
    result.accuracy >= 0.8 ? '⭐⭐⭐⭐' :
    result.accuracy >= 0.7 ? '⭐⭐⭐' :
    result.accuracy >= 0.5 ? '⭐⭐' : '⭐';

  console.log(`  ${bold('玩家')}: ${playerName}`);
  console.log(`  ${bold('总得分')}: ${green(bold(result.totalScore.toString()))} / ${result.maxPossibleScore}`);
  console.log(`  ${bold('准确率')}: ${accFn(`${pct}%`)}  ${stars}`);
  console.log(`  ${bold('阶梯匹配率')}: ${(result.tierMatchRate * 100).toFixed(0)}%${result.bypassUsed ? `  ${yellow('含越级')}(${result.bypassCount}次)` : ''}`);
  sep();

  console.log(`  ${bold('得分明细')}`);
  for (const d of result.scoreBreakdown.detailItems) {
    const sc = d.score >= 0 ? green(`+${d.score}`) : red(`${d.score}`);
    console.log(`  ${sc.toString().padStart(6)}  ${d.label}`);
  }
  console.log(`  ${green('─────')}`);
  console.log(`  ${green(bold(`+${result.totalScore}`))}  ${bold('合计')}`);
  sep();

  // Profiling
  const profiler = new Profiler();
  const profile = profiler.buildProfile([session]);
  console.log(`  ${bold('用药风格')}`);
  console.log(`  ${profiler.generateProfileDescription(profile)}`);
  console.log();

  if (profile.strengths.length) {
    console.log(`  ${bold('优势')}`);
    profile.strengths.forEach(s => console.log(`  ${green('•')} ${s}`));
    console.log();
  }
  if (profile.weaknesses.length) {
    console.log(`  ${bold('待改进')}`);
    profile.weaknesses.forEach(w => console.log(`  ${yellow('•')} ${w}`));
    console.log();
  }
  if (profile.commonErrors.length) {
    console.log(`  ${bold('常见错误')}`);
    profile.commonErrors.forEach(e => {
      const name = e.pattern.split(':')[1] || e.pattern;
      console.log(`  ${red('•')} ${name.trim()} (${e.frequency}次)`);
      console.log(`    ${gray(e.suggestion)}`);
    });
    console.log();
  }
}

// ===== Game Loop =====

function makePrompt(rl: readline.Interface) {
  return (q: string): Promise<string> => new Promise(r => rl.question(q, r));
}

async function playGame(opts: CliOptions): Promise<void> {
  const doctorLevel = parseLevel(opts.level);
  const caseCount = Math.min(Math.max(parseInt(opts.cases, 10) || DEFAULT_CASE_COUNT, 1), 30);

  showIntro(opts);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = makePrompt(rl);

  await ask('');

  // Start game
  const engine = new GameEngine();
  let session = engine.startGame({
    doctorLevel,
    caseCount,
    playerName: opts.player || '未知玩家',
  });

  const drugEntries = buildDrugEntries(doctorLevel);
  const maxIdx = drugEntries.length;

  // Game loop
  let currentCase = engine.getCurrentCase(session.id);

  while (currentCase) {
    showCaseInfo(currentCase, session.currentCaseIndex, session.cases.length);
    showDrugList(drugEntries);

    // Prompt for drug selection
    let selectedDrug: Drug | null = null;
    let bypassRequested = false;

    while (true) {
      const raw = await ask(`  ${bold('请选择药品编号')} (1-${maxIdx}): `);
      const num = parseInt(raw.trim(), 10);
      if (isNaN(num) || num < 1 || num > maxIdx) {
        console.log(`  ${red(`无效输入，请输入 1-${maxIdx} 之间的数字`)}`);
        continue;
      }
      const entry = drugEntries[num - 1];
      if (entry.status === 'forbidden') {
        console.log(`  ${red(entry.drug.name)} ${red('— 你的职称无此药处方权')}`);
        continue;
      }
      selectedDrug = entry.drug;
      if (entry.status === 'bypass') {
        const ans = await ask(`  ${yellow('此药需越级使用，是否确认? (y/n): ')}`);
        if (ans.toLowerCase() !== 'y' && ans.toLowerCase() !== 'yes') {
          console.log(`  ${gray('已取消选择，请重新选择')}`);
          selectedDrug = null;
          continue;
        }
        bypassRequested = true;
      }
      break;
    }

    // Optional reasoning
    let reasoning: string | undefined;
    if (opts.bypassReason) {
      reasoning = await ask(`  ${gray('输入推理说明（可选，直接回车跳过）: ')}`);
      if (!reasoning) reasoning = undefined;
    }

    // Submit action
    const action: GameAction = {
      selectedDrugIds: [selectedDrug.id],
      tier: selectedDrug.tier,
      reasoning,
      bypassRequested,
      bypassReason: bypassRequested ? '紧急抢救需要' : undefined,
    };

    const result = engine.submitAction(session.id, action);
    if (!result) {
      console.error(red('提交失败'));
      break;
    }

    showFeedbackUI(result.feedback);

    await ask(`\n  ${gray('按 Enter 继续...')}`);

    // Next case
    currentCase = engine.nextCase(session.id);
  }

  // End game
  const gameResult = engine.endGame(session.id);
  if (gameResult) {
    showResultUI(gameResult, session, opts.player);

    // Save game result
    try {
      const savedPath = await saveGameResult(session, gameResult);
      console.log(`\n  ${gray(`游戏记录已保存: ${savedPath}`)}`);
    } catch (err) {
      console.error(`  ${red('保存游戏记录失败:')} ${err}`);
    }

    await ask('');
  }

  rl.close();
}

// ===== Main: CLI Subcommands =====

const program = new Command();

program
  .name('ladder-play')
  .description('阶梯弈 — 抗菌药物分级管理阶梯用药推演游戏')
  .version('1.0.0');

// --- play subcommand (default) ---
program
  .command('play')
  .description('开始游戏')
  .option('--mode <mode>', '游戏模式: quick (快速) / full (完整)', 'quick')
  .option('--cases <n>', '病例数量', '5')
  .option('--level <level>', '医生职称: junior / intermediate / senior', 'junior')
  .option('--player <name>', '玩家名称', '未知玩家')
  .option('--bypass-reason', '输入越级原因（默认跳过）', false)
  .action(async (opts) => {
    try {
      await playGame(opts);
    } catch (err) {
      console.error(red('运行时错误:'), err);
      process.exit(1);
    }
  });

// --- history subcommand ---
program
  .command('history')
  .description('查看游戏历史记录')
  .action(async () => {
    try {
      await displayHistory();
    } catch (err) {
      console.error(red('读取历史记录失败:'), err);
      process.exit(1);
    }
  });

// --- replay subcommand ---
program
  .command('replay <gameId>')
  .description('复盘指定游戏')
  .action(async (gameId) => {
    try {
      await replayGame(gameId);
    } catch (err) {
      console.error(red('复盘失败:'), err);
      process.exit(1);
    }
  });

// --- export subcommand ---
program
  .command('export <gameId>')
  .description('导出游戏记录')
  .option('--format <format>', '导出格式: json / csv', 'json')
  .option('--output <path>', '输出文件路径')
  .action(async (gameId, opts) => {
    try {
      let outputPath: string;
      if (opts.format === 'csv') {
        outputPath = await exportCSV(gameId, opts.output);
      } else {
        outputPath = await exportJSON(gameId, opts.output);
      }
      console.log(`游戏记录已导出至: ${outputPath}`);
    } catch (err: any) {
      console.error(red(`导出失败: ${err.message}`));
      process.exit(1);
    }
  });

// --- leaderboard subcommand ---
program
  .command('leaderboard')
  .description('查看排行榜')
  .action(async () => {
    try {
      await displayLeaderboard();
    } catch (err) {
      console.error(red('读取排行榜失败:'), err);
      process.exit(1);
    }
  });

// Default: run 'play' if no subcommand given
function main(): void {
  const args = process.argv.slice(2);
  const knownCommands = program.commands.map(cmd => cmd.name());
  const isKnownCommand = args.length > 0 && knownCommands.includes(args[0]);

  if (!isKnownCommand) {
    // No subcommand recognized — default to 'play'
    // Prepend 'play' so commander routes to the play subcommand
    program.parse(['node', 'play.ts', 'play', ...args]);
  } else {
    program.parse(process.argv);
  }
}

main();
