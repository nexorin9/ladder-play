import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  BarChart, Bar, Cell,
} from 'recharts';
import { getPlayerName } from '../services/storage';
import { getPlayerProfile, getPlayerHistory } from '../services/api';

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

interface HistoryGameSummary {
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

const STYLE_CONFIG: Record<string, { label: string; desc: string; color: string; icon: string }> = {
  conservative: {
    label: '谨慎保守型',
    desc: '倾向于选择非限制使用级药品，注重安全第一。建议在重症感染中适当考虑升级治疗。',
    color: '#22c55e',
    icon: '🛡️',
  },
  aggressive: {
    label: '激进升级型',
    desc: '倾向于使用高级别/广谱抗生素，覆盖面广。需注意降阶梯和耐药性管理。',
    color: '#ef4444',
    icon: '⚡',
  },
  precise: {
    label: '精准选择型',
    desc: '药品选择精准匹配病情与感染类型，对适应证把握出色。',
    color: '#2563eb',
    icon: '🎯',
  },
  experienced: {
    label: '经验丰富型',
    desc: '不同级别间灵活切换，用药经验丰富，临床判断成熟。',
    color: '#8b5cf6',
    icon: '🧠',
  },
  erratic: {
    label: '波动不稳定型',
    desc: '用药模式波动较大，建议系统化回顾抗菌药物分级管理原则。',
    color: '#f59e0b',
    icon: '🌊',
  },
};

const TIER_LABELS: Record<string, string> = {
  non_restricted: '非限制使用级',
  restricted: '限制使用级',
  special_use: '特殊使用级',
};

const TIER_KEYS = ['non_restricted', 'restricted', 'special_use'];
const TIER_COLORS = ['#22c55e', '#f59e0b', '#ef4444'];

const CHART_COLORS = {
  primary: '#2563eb',
  secondary: '#8b5cf6',
  success: '#22c55e',
  warning: '#f59e0b',
  danger: '#ef4444',
  info: '#06b6d4',
};

// ===== Helpers =====

function getAccuracyColor(pct: number): string {
  if (pct >= 80) return CHART_COLORS.success;
  if (pct >= 60) return CHART_COLORS.warning;
  return CHART_COLORS.danger;
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  } catch {
    return dateStr;
  }
}

/**
 * Build multi-dimensional capability values for the radar chart
 * from the profile data. Derived heuristically since the backend
 * only provides accuracy + tierDistribution + commonErrors.
 */
function buildRadarMetrics(profile: PlayerProfileData): Array<{ category: string; value: number; full: number }> {
  const accuracy = Math.round(profile.accuracy * 100);

  // Tier balance score: 0-100, higher when all three tiers are used somewhat evenly
  const total = Object.values(profile.tierDistribution).reduce((s, v) => s + v, 0);
  let tierBalance = 0;
  if (total > 0) {
    const ratios = TIER_KEYS.map((k) => (profile.tierDistribution[k] || 0) / total);
    // Perfect balance (33% each) = 100, all in one tier = ~30
    const ideal = 1 / 3;
    const deviation = ratios.reduce((s, r) => s + Math.abs((r || 0) - ideal), 0);
    tierBalance = Math.round(Math.max(0, 100 - deviation * 100));
  }

  // De-escalation awareness: partly from accuracy, partly from tier balance
  const deescalation = Math.round(Math.min(100, accuracy * 0.5 + tierBalance * 0.5));

  // Combination rationality: from common errors count
  const errorCount = profile.commonErrors.reduce((s, e) => s + e.frequency, 0);
  const combinationScore = Math.round(Math.max(0, Math.min(100, 100 - errorCount * 8)));

  // Medication safety: from weaknesses count
  const safetyScore = Math.round(Math.max(0, Math.min(100,
    accuracy * 0.4 + (100 - profile.weaknesses.length * 15) * 0.6
  )));

  return [
    { category: '用药准确率', value: accuracy, full: 100 },
    { category: '阶梯匹配', value: tierBalance, full: 100 },
    { category: '降阶梯意识', value: deescalation, full: 100 },
    { category: '联合理性', value: combinationScore, full: 100 },
    { category: '用药安全性', value: safetyScore, full: 100 },
  ];
}

/**
 * Build data for the accuracy-by-tier bar chart.
 */
function buildTierAccuracyData(profile: PlayerProfileData): Array<{ name: string; 选择次数: number; color: string }> {
  return TIER_KEYS
    .map((key, i) => ({
      name: TIER_LABELS[key] || key,
      选择次数: profile.tierDistribution[key] || 0,
      color: TIER_COLORS[i],
    }))
    .filter((d) => d.选择次数 > 0);
}

/**
 * Build data for the historical trend line chart.
 */
function buildTrendData(histories: HistoryGameSummary[]): Array<{ label: string; 得分: number; 正确率: number }> {
  return histories.map((h, i) => ({
    label: `#${i + 1}`,
    得分: h.totalScore,
    正确率: Math.round(h.accuracy * 100),
  }));
}

// ===== Component =====

export default function ProfilePage() {
  const [playerName, setPlayerName] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [histories, setHistories] = useState<HistoryGameSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async (name: string) => {
    try {
      const [pd, hd] = await Promise.all([
        getPlayerProfile(name),
        getPlayerHistory(name),
      ]);
      if (pd && typeof pd === 'object' && 'style' in pd) {
        setProfile(pd as unknown as PlayerProfileData);
      } else {
        setProfile(null);
      }
      const historyData = hd as unknown as { games?: HistoryGameSummary[] };
      setHistories(historyData.games || []);
    } catch {
      setProfile(null);
      setHistories([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const name = getPlayerName();
    setPlayerName(name);
    if (name) {
      loadData(name);
    } else {
      setLoading(false);
    }
  }, [loadData]);

  function handleRefresh() {
    setRefreshing(true);
    if (playerName) {
      loadData(playerName);
    }
  }

  function handleExportJSON() {
    if (!profile) return;
    const data = JSON.stringify({ profile, histories }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profile-${playerName}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportCSV() {
    if (histories.length === 0) return;
    const header = '序号,日期,分数,正确率,病例数\n';
    const rows = histories.map((h, i) =>
      `${i + 1},${h.date},${h.totalScore},${Math.round(h.accuracy * 100)}%,${h.totalCases}`
    ).join('\n');
    const bom = '﻿';
    const blob = new Blob([bom + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profile-history-${playerName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ===== No Player Name =====
  if (loading) {
    return (
      <div className="pp-loading">
        <div className="loading-spinner"></div>
        <p>加载画像数据...</p>
      </div>
    );
  }

  if (!playerName) {
    return (
      <div className="pp-empty">
        <div className="pp-empty-icon">👤</div>
        <h2>未设置玩家名称</h2>
        <p>请先在首页设置您的姓名，系统将根据游戏记录生成个性化用药风格画像。</p>
        <Link to="/" className="btn btn-primary btn-lg">去首页设置</Link>
      </div>
    );
  }

  if (!profile && !loading) {
    return (
      <div className="pp-empty">
        <div className="pp-empty-icon">📊</div>
        <h2>暂无画像数据</h2>
        <p>完成至少一局游戏后，系统将为您生成多维度用药风格画像与能力评估。</p>
        <Link to="/game" className="btn btn-primary btn-lg">开始游戏</Link>
      </div>
    );
  }

  // ===== Derived data =====
  const styleConfig = profile ? STYLE_CONFIG[profile.style] || STYLE_CONFIG.experienced : null;
  const radarMetrics = profile ? buildRadarMetrics(profile) : [];
  const tierData = profile ? buildTierAccuracyData(profile) : [];
  const trendData = buildTrendData(histories);
  const avgAccuracy = histories.length > 0
    ? Math.round(histories.reduce((s, h) => s + h.accuracy, 0) / histories.length * 100)
    : 0;

  return (
    <div className="pp-page">
      {/* ===== Header: Style Badge + Summary ===== */}
      <div className="pp-header">
        <div className="pp-header__top">
          <div className="pp-header__info">
            <h1 className="pp-header__name">{playerName}</h1>
            <p className="pp-header__subtitle">用药风格画像 & 多维度能力评估</p>
          </div>
          <div className="pp-header__actions">
            <button
              className="btn btn-secondary btn-sm"
              onClick={handleRefresh}
              disabled={refreshing}
              type="button"
            >
              {refreshing ? '刷新中...' : '🔄 刷新'}
            </button>
          </div>
        </div>

        {styleConfig && (
          <div className="pp-style-banner" style={{ borderColor: styleConfig.color }}>
            <div className="pp-style-icon">{styleConfig.icon}</div>
            <div className="pp-style-content">
              <span className="pp-style-label" style={{ color: styleConfig.color }}>
                {styleConfig.label}
              </span>
              <p className="pp-style-desc">{styleConfig.desc}</p>
            </div>
          </div>
        )}

        <div className="pp-stats-grid">
          <div className="pp-stat-card">
            <span className="pp-stat-value">{profile!.totalGames}</span>
            <span className="pp-stat-label">游戏场次</span>
          </div>
          <div className="pp-stat-card">
            <span className="pp-stat-value">{profile!.averageScore}</span>
            <span className="pp-stat-label">平均分</span>
          </div>
          <div className="pp-stat-card">
            <span className="pp-stat-value" style={{ color: getAccuracyColor(Math.round(profile!.accuracy * 100)) }}>
              {Math.round(profile!.accuracy * 100)}%
            </span>
            <span className="pp-stat-label">总准确率</span>
          </div>
          <div className="pp-stat-card">
            <span className="pp-stat-value">{profile!.totalScore}</span>
            <span className="pp-stat-label">累计总分</span>
          </div>
        </div>
      </div>

      {/* ===== Radar Chart ===== */}
      <div className="pp-section">
        <h2 className="pp-section-title">📡 多维度能力雷达</h2>
        <p className="pp-section-desc">基于用药准确率、阶梯匹配、降阶梯意识、联合理性与用药安全性五个维度评估</p>
        <div className="pp-chart-container">
          <ResponsiveContainer width="100%" height={320}>
            <RadarChart data={radarMetrics}>
              <PolarGrid />
              <PolarAngleAxis dataKey="category" tick={{ fontSize: 12 }} />
              <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
              <Radar
                name="能力值"
                dataKey="value"
                stroke={CHART_COLORS.primary}
                fill={CHART_COLORS.primary}
                fillOpacity={0.15}
                strokeWidth={2}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
        <div className="pp-radar-legend">
          {radarMetrics.map((m) => (
            <div key={m.category} className="pp-radar-legend__item">
              <span className="pp-radar-legend__label">{m.category}</span>
              <span
                className="pp-radar-legend__value"
                style={{ color: getAccuracyColor(m.value) }}
              >
                {m.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ===== History Trend ===== */}
      {trendData.length > 1 && (
        <div className="pp-section">
          <h2 className="pp-section-title">📈 历史成绩趋势</h2>
          <p className="pp-section-desc">各次游戏的得分与正确率变化趋势</p>
          <div className="pp-chart-container">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="得分"
                  stroke={CHART_COLORS.primary}
                  strokeWidth={2}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="正确率"
                  stroke={CHART_COLORS.success}
                  strokeWidth={2}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ===== Two Column: Errors + Tier Accuracy ===== */}
      <div className="pp-cols-row">
        {/* Common Errors */}
        <div className="pp-section pp-col">
          <h2 className="pp-section-title">⚠️ 常见错误模式</h2>
          {profile!.commonErrors.length > 0 ? (
            <div className="pp-errors-list">
              {profile!.commonErrors.map((err, i) => (
                <div key={i} className="pp-error-item">
                  <div className="pp-error-header">
                    <span className="pp-error-pattern">
                      {err.pattern.split(':')[1]?.trim() || err.pattern}
                    </span>
                    <span className="pp-error-freq">{err.frequency} 次</span>
                  </div>
                  <div className="pp-error-bar-track">
                    <div
                      className="pp-error-bar-fill"
                      style={{
                        width: `${Math.min(100, (err.frequency / Math.max(1, profile!.commonErrors[0].frequency)) * 100)}%`,
                        background: i === 0 ? CHART_COLORS.danger : CHART_COLORS.warning,
                      }}
                    />
                  </div>
                  {err.suggestion && (
                    <p className="pp-error-suggestion">💡 {err.suggestion}</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="pp-empty-hint">暂无错误记录，用药规范！</p>
          )}
        </div>

        {/* Tier Accuracy Distribution */}
        <div className="pp-section pp-col">
          <h2 className="pp-section-title">📊 药品级别选择分布</h2>
          {tierData.length > 0 ? (
            <div className="pp-chart-container">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={tierData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="选择次数" radius={[4, 4, 0, 0]}>
                    {tierData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="pp-empty-hint">暂无选择分布数据</p>
          )}
          <div className="pp-tier-legend">
            {TIER_KEYS.map((key, i) => (
              <div key={key} className="pp-tier-legend__item">
                <span className="pp-tier-legend__dot" style={{ color: TIER_COLORS[i] }}>●</span>
                <span className="pp-tier-legend__label">{TIER_LABELS[key]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ===== Strengths & Weaknesses ===== */}
      <div className="pp-cols-row">
        {/* Strengths */}
        <div className="pp-section pp-col">
          <h2 className="pp-section-title">✅ 优势</h2>
          {profile!.strengths.length > 0 ? (
            <ul className="pp-sw-list">
              {profile!.strengths.map((s, i) => (
                <li key={i} className="pp-sw-item pp-sw-item--strength">
                  <span className="pp-sw-bullet">✓</span>
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <p className="pp-empty-hint">暂无明显优势模式</p>
          )}
        </div>

        {/* Weaknesses / Improvement Suggestions */}
        <div className="pp-section pp-col">
          <h2 className="pp-section-title">📌 待改进 & 建议</h2>
          {profile!.weaknesses.length > 0 ? (
            <>
              <ul className="pp-sw-list">
                {profile!.weaknesses.map((w, i) => (
                  <li key={i} className="pp-sw-item pp-sw-item--weakness">
                    <span className="pp-sw-bullet">!</span>
                    {w}
                  </li>
                ))}
              </ul>
              <div className="pp-suggestions">
                <h3 className="pp-suggestions-title">🎯 改进建议</h3>
                <ul className="pp-suggestions-list">
                  {profile!.commonErrors.length > 0 && (
                    <li>重点关注 "{profile!.commonErrors[0].pattern.split(':')[1]?.trim() || profile!.commonErrors[0].pattern}" 问题，这是您最频繁的错误模式</li>
                  )}
                  <li>系统复习《抗菌药物临床应用指导原则》中关于分级管理的章节</li>
                  {profile!.accuracy < 0.7 && <li>建议从较简单的非限制级病例开始练习，逐步提升难度</li>}
                  {profile!.commonErrors.length > 2 && <li>建议针对高频错误类型进行专项训练</li>}
                  <li>多使用「阶梯弈」复习模式回顾错题，巩固知识点</li>
                </ul>
              </div>
            </>
          ) : (
            <p className="pp-empty-hint">暂无明显弱项，继续保持！</p>
          )}
        </div>
      </div>

      {/* ===== Historical Comparison ===== */}
      {histories.length > 0 && (
        <div className="pp-section">
          <h2 className="pp-section-title">📈 历史对比</h2>
          <p className="pp-section-desc">本局与历史平均表现对比</p>
          <div className="pp-compare-grid">
            <div className="pp-compare-item">
              <span className="pp-compare-label">本局最高分</span>
              <span className="pp-compare-value" style={{ color: CHART_COLORS.primary }}>
                {Math.max(...histories.map((h) => h.totalScore))}
              </span>
            </div>
            <div className="pp-compare-item">
              <span className="pp-compare-label">平均分</span>
              <span className="pp-compare-value">{profile!.averageScore}</span>
            </div>
            <div className="pp-compare-item">
              <span className="pp-compare-label">最高准确率</span>
              <span className="pp-compare-value" style={{ color: CHART_COLORS.success }}>
                {Math.max(...histories.map((h) => Math.round(h.accuracy * 100)))}%
              </span>
            </div>
            <div className="pp-compare-item">
              <span className="pp-compare-label">平均准确率</span>
              <span className="pp-compare-value">{avgAccuracy}%</span>
            </div>
            <div className="pp-compare-item">
              <span className="pp-compare-label">总游戏场次</span>
              <span className="pp-compare-value">{histories.length}</span>
            </div>
            <div className="pp-compare-item">
              <span className="pp-compare-label">最常用职称</span>
              <span className="pp-compare-value" style={{ fontSize: '1rem' }}>
                {(() => {
                  const counts: Record<string, number> = {};
                  histories.forEach((h) => {
                    counts[h.doctorLevel] = (counts[h.doctorLevel] || 0) + 1;
                  });
                  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
                  const levelLabels: Record<string, string> = {
                    junior: '初级医师',
                    intermediate: '中级医师',
                    senior: '高级医师',
                  };
                  return entries.length > 0 ? levelLabels[entries[0][0]] || entries[0][0] : '—';
                })()}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ===== Recent Games Table ===== */}
      {histories.length > 0 && (
        <div className="pp-section">
          <h2 className="pp-section-title">📋 最近游戏记录</h2>
          <div className="pp-table-wrapper">
            <table className="pp-table">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>职称</th>
                  <th>病例数</th>
                  <th>得分</th>
                  <th>正确率</th>
                </tr>
              </thead>
              <tbody>
                {[...histories].reverse().slice(0, 10).map((h) => (
                  <tr key={h.id}>
                    <td>{formatDate(h.date)}</td>
                    <td>{h.doctorLevel}</td>
                    <td>{h.totalCases}</td>
                    <td className="pp-cell-score">{h.totalScore}</td>
                    <td>
                      <span
                        className="pp-accuracy-badge"
                        style={{ background: getAccuracyColor(Math.round(h.accuracy * 100)) }}
                      >
                        {Math.round(h.accuracy * 100)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===== Export ===== */}
      <div className="pp-export-section">
        <h2 className="pp-section-title">📤 导出数据</h2>
        <div className="pp-export-buttons">
          <button className="btn btn-secondary" onClick={handleExportJSON} type="button">
            导出画像 JSON
          </button>
          <button
            className="btn btn-secondary"
            onClick={handleExportCSV}
            disabled={histories.length === 0}
            type="button"
          >
            导出历史 CSV
          </button>
        </div>
      </div>
    </div>
  );
}
