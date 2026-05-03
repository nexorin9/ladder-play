import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  PieChart, Pie, Cell,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import { getPlayerName } from '../services/storage';
import {
  getGameResult, getPlayerProfile, getPlayerHistory,
  FeedbackItem,
  GameResultData,
  GameResultSummary,
} from '../services/api';

// ===== Types =====

interface PlayerProfileData {
  playerName: string;
  style: string;
  accuracy: number;
  tierDistribution: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  commonErrors: Array<{ pattern: string; frequency: number; examples: string[]; suggestion: string }>;
  totalGames: number;
  totalScore: number;
  averageScore: number;
}

interface HistoryGame {
  id: string;
  playerName: string;
  date: string;
  totalCases: number;
  totalScore: number;
  maxPossibleScore: number;
  accuracy: number;
  doctorLevel: string;
}

// ===== Constants =====

const STYLE_CONFIG: Record<string, { label: string; desc: string; color: string }> = {
  conservative: {
    label: '保守型',
    desc: '倾向于选择非限制使用级药品，注重安全第一。建议在重症感染中适当考虑升级治疗。',
    color: '#22c55e',
  },
  aggressive: {
    label: '激进型',
    desc: '倾向于使用高级别/广谱抗生素，覆盖面广。需注意降阶梯和耐药性管理。',
    color: '#ef4444',
  },
  precise: {
    label: '精准型',
    desc: '药品选择精准匹配病情与感染类型，对适应证把握出色。',
    color: '#2563eb',
  },
  experienced: {
    label: '经验型',
    desc: '不同级别间灵活切换，用药经验丰富，临床判断成熟。',
    color: '#8b5cf6',
  },
  erratic: {
    label: '不稳定型',
    desc: '用药模式波动较大，建议系统化回顾抗菌药物分级管理原则。',
    color: '#f59e0b',
  },
};

const TIER_LABELS: Record<string, string> = {
  non_restricted: '非限制使用级',
  restricted: '限制使用级',
  special_use: '特殊使用级',
};

const TIER_COLORS = ['#22c55e', '#f59e0b', '#ef4444'];

const PIE_COLORS = { correct: '#22c55e', incorrect: '#ef4444' };

const VERDICT_COLORS: Record<string, string> = {
  perfect: '#22c55e',
  good: '#3b82f6',
  fair: '#f59e0b',
  poor: '#ef4444',
};

const VERDICT_LABELS: Record<string, string> = {
  perfect: '完美',
  good: '良好',
  fair: '一般',
  poor: '差',
};

// ===== Helpers =====

function getAccuracyColor(pct: number): string {
  if (pct >= 80) return '#22c55e';
  if (pct >= 60) return '#f59e0b';
  return '#ef4444';
}

function getStarRating(accuracyPct: number): number {
  if (accuracyPct >= 90) return 5;
  if (accuracyPct >= 75) return 4;
  if (accuracyPct >= 60) return 3;
  if (accuracyPct >= 40) return 2;
  return 1;
}

// ===== Radar Data =====

function buildRadarData(result: GameResultData) {
  const detailMap: Record<string, number> = {};
  for (const item of result.scoreBreakdown.detailItems) {
    detailMap[item.label] = Math.max(0, item.score);
  }
  const maxV = Math.max(...Object.values(detailMap), 1);
  return Object.entries(detailMap).map(([label, score]) => ({
    category: label,
    score: Math.round((score / maxV) * 100),
    满分: 100,
  }));
}

function buildProfileRadarData(profile: PlayerProfileData) {
  return [
    { category: '用药准确率', value: Math.round(profile.accuracy * 100), full: 100 },
    { category: '经验丰富度', value: Math.min(profile.totalGames * 20 + 20, 100), full: 100 },
  ];
}

// ===== Component =====

export default function ResultPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const sessionId = searchParams.get('sessionId');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GameResultData | null>(null);
  const [summary, setSummary] = useState<GameResultSummary | null>(null);
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [histories, setHistories] = useState<HistoryGame[]>([]);
  const [activeExport, setActiveExport] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setError('缺少游戏会话 ID，请从游戏页面进入');
      setLoading(false);
      return;
    }
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function loadData() {
    try {
      const resp = await getGameResult(sessionId!);
      const gameResult: GameResultData = resp.result;
      const gameSummary: GameResultSummary = resp.summary;
      setResult(gameResult);
      setSummary(gameSummary);

      const playerName = getPlayerName();
      if (playerName) {
        try {
          const pd = await getPlayerProfile(playerName);
          // pd may be { playerName, totalGames: 0, message } for empty profiles
          if (pd && 'style' in pd && pd.style) {
            setProfile(pd as unknown as PlayerProfileData);
          }
        } catch { /* skip */ }

        try {
          const hd = await getPlayerHistory(playerName);
          // Response is { playerName, totalGames, games: [...] }
          const data = hd as unknown as { games?: HistoryGame[] };
          setHistories(data.games || []);
        } catch { /* skip */ }
      }
    } catch (err) {
      setError('加载游戏结果失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  }

  function handleReplay() {
    navigate('/game');
  }

  function handleExportJSON() {
    if (!result) return;
    setActiveExport('json');
    const data = JSON.stringify({ result, summary }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `game-result-${sessionId?.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setTimeout(() => setActiveExport(null), 1000);
  }

  function handleExportCSV() {
    if (!result || !result.feedback) return;
    setActiveExport('csv');
    const header = '题目,判定,得分,规则条数\n';
    const rows = result.feedback.map((f, i) =>
      `${i + 1},${f.verdict},${f.totalScore},${f.ruleResults.length}`
    ).join('\n');
    const bom = '﻿';
    const blob = new Blob([bom + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `game-result-${sessionId?.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setTimeout(() => setActiveExport(null), 1000);
  }

  // ===== Loading State =====
  if (loading) {
    return (
      <div className="game-loading">
        <div className="loading-spinner"></div>
        <p>加载游戏结果...</p>
      </div>
    );
  }

  // ===== Error State =====
  if (error || !result) {
    return (
      <div className="page-placeholder">
        <div className="placeholder-icon">😵</div>
        <h2>无法加载结果</h2>
        <p>{error || '未知错误'}</p>
        <div style={{ marginTop: 16, display: 'flex', gap: 12 }}>
          <button className="btn btn-primary" onClick={() => navigate('/game')} type="button">
            🎮 重新游戏
          </button>
          <button className="btn btn-secondary" onClick={() => navigate('/')} type="button">
            🏠 返回首页
          </button>
        </div>
      </div>
    );
  }

  const accuracyPct = Math.round(result.accuracy * 100);
  const maxScore = result.maxPossibleScore;
  const scorePct = maxScore > 0 ? Math.round((result.totalScore / maxScore) * 100) : 0;
  const starRating = getStarRating(accuracyPct);
  const styleConfig = profile ? STYLE_CONFIG[profile.style] || STYLE_CONFIG.experienced : null;

  // Pie data: correct vs incorrect rounds
  const correctCount = result.feedback.filter((f) => f.verdict === 'perfect' || f.verdict === 'good').length;
  const incorrectCount = result.feedback.length - correctCount;
  const pieData = [
    { name: '正确', value: correctCount, color: PIE_COLORS.correct },
    ...(incorrectCount > 0 ? [{ name: '需改进', value: incorrectCount, color: PIE_COLORS.incorrect }] : []),
  ];

  // Tier distribution bar data
  const tierBarData = summary
    ? Object.entries(summary.tierDistribution)
        .filter(([, v]) => v > 0)
        .map(([key, value]) => ({ name: TIER_LABELS[key] || key, 次数: value }))
    : [];

  // Radar chart data
  const radarData = buildRadarData(result);
  const profileRadarData = profile ? buildProfileRadarData(profile) : [];

  // Historical comparison
  const avgAccuracy = histories.length > 0
    ? Math.round(histories.reduce((s, h) => s + h.accuracy, 0) / histories.length * 100)
    : 0;

  return (
    <div className="result-page">
      {/* ===== Header: Score + Stars ===== */}
      <div className="rp-header">
        <div className="rp-header__scores">
          <div className="rp-score-main">
            <span className="rp-score-main__value" style={{ color: getAccuracyColor(accuracyPct) }}>
              {result.totalScore}
            </span>
            <span className="rp-score-main__label">总分</span>
          </div>
          <div className="rp-score-meta">
            <div className="rp-score-meta__item">
              <span className="rp-score-meta__value">{accuracyPct}%</span>
              <span className="rp-score-meta__label">正确率</span>
            </div>
            <div className="rp-score-meta__item">
              <span className="rp-score-meta__value">{scorePct}%</span>
              <span className="rp-score-meta__label">得分率</span>
            </div>
            <div className="rp-score-meta__item">
              <span className="rp-score-meta__value">
                {Math.round(result.tierMatchRate * 100)}%
              </span>
              <span className="rp-score-meta__label">阶梯匹配率</span>
            </div>
            <div className="rp-score-meta__item">
              <span className="rp-score-meta__value">{result.feedback.length}</span>
              <span className="rp-score-meta__label">完成题数</span>
            </div>
          </div>
        </div>
        <div className="rp-header__stars">
          {'⭐'.repeat(starRating)}{'☆'.repeat(5 - starRating)}
          <span className="rp-header__verdict">
            {accuracyPct >= 90 ? '优秀！' : accuracyPct >= 75 ? '良好' : accuracyPct >= 60 ? '继续努力' : '需要加强'}
          </span>
        </div>
      </div>

      {/* ===== Charts Row ===== */}
      <div className="rp-charts-row">
        {/* PieChart */}
        <div className="rp-chart-card">
          <h3 className="rp-chart-title">🎯 整体表现</h3>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={80}
                paddingAngle={3}
                label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
              >
                {pieData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Tier Distribution Bar Chart */}
        <div className="rp-chart-card">
          <h3 className="rp-chart-title">📊 药品级别分布</h3>
          {tierBarData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={tierBarData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="次数" radius={[4, 4, 0, 0]}>
                  {tierBarData.map((_, idx) => (
                    <Cell key={idx} fill={TIER_COLORS[idx % TIER_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="rp-empty-hint">暂无分布数据</p>
          )}
        </div>
      </div>

      {/* ===== Score Breakdown ===== */}
      <div className="rp-section">
        <h3 className="rp-section-title">📋 评分明细</h3>
        <div className="rp-breakdown-list">
          {result.scoreBreakdown.detailItems.map((item) => (
            <div key={item.label} className="rp-breakdown-item">
              <div className="rp-breakdown-item__info">
                <span className="rp-breakdown-item__label">{item.label}</span>
                <span className="rp-breakdown-item__reason">{item.reason}</span>
              </div>
              <span className={`rp-breakdown-item__score ${item.score >= 0 ? 'positive' : 'negative'}`}>
                {item.score > 0 ? `+${item.score}` : item.score}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ===== Radar Charts ===== */}
      <div className="rp-charts-row">
        {/* Game performance radar */}
        <div className="rp-chart-card">
          <h3 className="rp-chart-title">📡 各维度表现</h3>
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={radarData}>
              <PolarGrid />
              <PolarAngleAxis dataKey="category" tick={{ fontSize: 11 }} />
              <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
              <Radar name="本局得分" dataKey="score" stroke="#2563eb" fill="#2563eb" fillOpacity={0.2} />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        {/* Profile radar */}
        <div className="rp-chart-card">
          <h3 className="rp-chart-title">👤 画像能力</h3>
          {profileRadarData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <RadarChart data={profileRadarData}>
                <PolarGrid />
                <PolarAngleAxis dataKey="category" tick={{ fontSize: 11 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Radar name="能力值" dataKey="value" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.2} />
              </RadarChart>
            </ResponsiveContainer>
          ) : (
            <p className="rp-empty-hint">完成更多游戏后生成完整画像</p>
          )}
        </div>
      </div>

      {/* ===== Player Profile ===== */}
      {styleConfig && profile && (
        <div className="rp-section rp-profile-card">
          <h3 className="rp-section-title">🏷️ 用药风格画像</h3>
          <div className="rp-profile-content">
            <div className="rp-profile-badge" style={{ background: styleConfig.color }}>
              {styleConfig.label}
            </div>
            <p className="rp-profile-desc">{styleConfig.desc}</p>
            <div className="rp-profile-stats">
              <span className="rp-profile-stat">
                游戏场次：<strong>{profile.totalGames}</strong>
              </span>
              <span className="rp-profile-stat">
                平均分：<strong>{profile.averageScore}</strong>
              </span>
              <span className="rp-profile-stat">
                总准确率：<strong>{Math.round(profile.accuracy * 100)}%</strong>
              </span>
            </div>
            {profile.strengths.length > 0 && (
              <div className="rp-profile-section">
                <h4>✅ 优势</h4>
                <ul className="rp-profile-list rp-strengths">
                  {profile.strengths.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            )}
            {profile.weaknesses.length > 0 && (
              <div className="rp-profile-section">
                <h4>📌 待改进</h4>
                <ul className="rp-profile-list rp-weaknesses">
                  {profile.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== Round-by-Round Table ===== */}
      <div className="rp-section">
        <h3 className="rp-section-title">📝 回合得分明细</h3>
        <div className="rp-table-wrapper">
          <table className="rp-table">
            <thead>
              <tr>
                <th>#</th>
                <th>判定</th>
                <th>得分</th>
                <th>阶梯匹配</th>
                <th>越级使用</th>
                <th>规则明细</th>
              </tr>
            </thead>
            <tbody>
              {result.feedback.map((f: FeedbackItem, i: number) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>
                    <span
                      className="rp-verdict-badge"
                      style={{ background: VERDICT_COLORS[f.verdict] || '#6b7280' }}
                    >
                      {VERDICT_LABELS[f.verdict] || f.verdict}
                    </span>
                  </td>
                  <td className="rp-cell-score">{f.totalScore}</td>
                  <td>{f.tierMatch ? '✅' : '❌'}</td>
                  <td>{f.bypassUsed ? '⚡' : '—'}</td>
                  <td className="rp-cell-rules">
                    <span className="rp-rules-count">
                      {f.ruleResults.filter((r) => r.verdict === 'pass').length}✓ /
                      {f.ruleResults.filter((r) => r.verdict === 'fail').length}✗ /
                      {f.ruleResults.filter((r) => r.verdict === 'warning').length}⚠
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===== Common Errors ===== */}
      {summary && summary.commonErrors && summary.commonErrors.length > 0 && (
        <div className="rp-section">
          <h3 className="rp-section-title">⚠️ 常见错误</h3>
          <div className="rp-errors-list">
            {summary.commonErrors.map((err, i) => (
              <div key={i} className="rp-error-item">
                <div className="rp-error-header">
                  <span className="rp-error-pattern">{err.pattern}</span>
                  <span className="rp-error-count">出现 {err.frequency} 次</span>
                </div>
                {err.suggestion && <p className="rp-error-suggestion">💡 {err.suggestion}</p>}
                {err.examples.length > 0 && (
                  <div className="rp-error-examples">
                    {err.examples.map((ex, j) => (
                      <span key={j} className="rp-error-example">{ex}</span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== Historical Comparison ===== */}
      {histories.length > 0 && (
        <div className="rp-section">
          <h3 className="rp-section-title">📈 历史对比</h3>
          <div className="rp-compare-grid">
            <div className="rp-compare-item">
              <span className="rp-compare-label">本局得分</span>
              <span className="rp-compare-value">{result.totalScore}</span>
            </div>
            <div className="rp-compare-item">
              <span className="rp-compare-label">历史平均</span>
              <span className="rp-compare-value">
                {Math.round(histories.reduce((s, h) => s + h.totalScore, 0) / histories.length)}
              </span>
            </div>
            <div className="rp-compare-item">
              <span className="rp-compare-label">本局准确率</span>
              <span className="rp-compare-value" style={{ color: getAccuracyColor(accuracyPct) }}>
                {accuracyPct}%
              </span>
            </div>
            <div className="rp-compare-item">
              <span className="rp-compare-label">历史平均准确率</span>
              <span className="rp-compare-value" style={{ color: getAccuracyColor(avgAccuracy) }}>
                {avgAccuracy}%
              </span>
            </div>
            <div className="rp-compare-item">
              <span className="rp-compare-label">总游戏场次</span>
              <span className="rp-compare-value">{histories.length}</span>
            </div>
            <div className="rp-compare-item">
              <span className="rp-compare-label">历史最高分</span>
              <span className="rp-compare-value" style={{ color: '#f59e0b' }}>
                {Math.max(...histories.map((h) => h.totalScore))}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ===== Actions ===== */}
      <div className="rp-actions">
        <button className="btn btn-primary btn-lg" onClick={handleReplay} type="button">
          🔄 再来一局
        </button>
        <button
          className="btn btn-secondary btn-lg"
          onClick={() => navigate('/profile')}
          type="button"
        >
          👤 查看完整画像
        </button>
        <button
          className="btn btn-secondary btn-lg"
          onClick={() => navigate('/')}
          type="button"
        >
          🏠 返回首页
        </button>
      </div>

      {/* ===== Export Buttons ===== */}
      <div className="rp-export-section">
        <h3 className="rp-section-title">📤 导出报告</h3>
        <div className="rp-export-buttons">
          <button
            className="btn btn-secondary"
            onClick={handleExportJSON}
            disabled={activeExport === 'json'}
            type="button"
          >
            {activeExport === 'json' ? '已导出' : '导出 JSON'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={handleExportCSV}
            disabled={activeExport === 'csv'}
            type="button"
          >
            {activeExport === 'csv' ? '已导出' : '导出 CSV'}
          </button>
        </div>
      </div>
    </div>
  );
}
