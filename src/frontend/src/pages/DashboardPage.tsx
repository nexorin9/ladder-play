import { useState, useEffect } from 'react';
import {
  getDashboardReport,
  getAccuracyReport,
  getTierDistributionReport,
  getCommonErrorsReport,
  DashboardData,
  AccuracyReport,
  TierDistributionReport,
  CommonErrorsReport,
} from '../services/api';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';

const TIER_COLORS = {
  nonRestricted: '#22c55e',
  restricted: '#f59e0b',
  specialUse: '#ef4444',
};

const TIER_LABELS: Record<string, string> = {
  nonRestricted: '非限制使用级',
  restricted: '限制使用级',
  specialUse: '特殊使用级',
};

const ACC_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444'];
const ACC_LABELS = ['优秀 (≥90%)', '良好 (70-89%)', '一般 (50-69%)', '待提高 (<50%)'];

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [accuracy, setAccuracy] = useState<AccuracyReport | null>(null);
  const [tierDist, setTierDist] = useState<TierDistributionReport | null>(null);
  const [commonErrors, setCommonErrors] = useState<CommonErrorsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [d, a, t, e] = await Promise.all([
        getDashboardReport(),
        getAccuracyReport(),
        getTierDistributionReport(),
        getCommonErrorsReport(),
      ]);
      setDashboard(d);
      setAccuracy(a);
      setTierDist(t);
      setCommonErrors(e);
    } catch {
      setError('无法加载统计看板数据，请确认服务器已启动。');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="pp-loading">
        <div className="loading-spinner"></div>
        <p>加载统计看板数据...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="db-page">
        <div className="error-message">{error}</div>
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <button className="btn btn-primary" onClick={loadAll}>重新加载</button>
        </div>
      </div>
    );
  }

  const accDistData = accuracy
    ? Object.entries(accuracy.accuracyDistribution).map(([key, value], i) => ({
        name: ACC_LABELS[i] || key,
        value,
        color: ACC_COLORS[i],
      }))
    : [];

  const tierChartData = tierDist
    ? Object.entries(tierDist.distribution).map(([key, val]) => ({
        name: TIER_LABELS[key] || key,
        count: val.count,
        percentage: val.percentage,
        color: TIER_COLORS[key as keyof typeof TIER_COLORS] || '#6b7280',
      }))
    : [];

  const doctorLevelData = accuracy
    ? Object.entries(accuracy.byDoctorLevel).map(([level, stats]) => ({
        name: level === 'junior' ? '初级' : level === 'intermediate' ? '中级' : '高级',
        total: stats.total,
        passed: stats.passed,
        passRate: stats.total > 0 ? Math.round((stats.passed / stats.total) * 100) : 0,
      }))
    : [];

  return (
    <div className="db-page">
      {/* Header */}
      <div className="db-header">
        <div>
          <h1 className="db-title">统计看板</h1>
          <p className="db-subtitle">全局数据统计与可视化分析</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={loadAll}>
          🔄 刷新
        </button>
      </div>

      {/* Stats Cards */}
      {dashboard && (
        <div className="db-stats-grid">
          <div className="db-stat-card db-stat-card--blue">
            <div className="db-stat-card__icon">🎮</div>
            <div className="db-stat-card__value">{dashboard.totalGames}</div>
            <div className="db-stat-card__label">总游戏场次</div>
          </div>
          <div className="db-stat-card db-stat-card--green">
            <div className="db-stat-card__icon">👥</div>
            <div className="db-stat-card__value">{dashboard.uniquePlayers}</div>
            <div className="db-stat-card__label">参与玩家</div>
          </div>
          <div className="db-stat-card db-stat-card--purple">
            <div className="db-stat-card__icon">📊</div>
            <div className="db-stat-card__value">{(dashboard.averageAccuracy * 100).toFixed(0)}%</div>
            <div className="db-stat-card__label">平均正确率</div>
          </div>
          <div className="db-stat-card db-stat-card--orange">
            <div className="db-stat-card__icon">⭐</div>
            <div className="db-stat-card__value">{dashboard.averageScore}</div>
            <div className="db-stat-card__label">平均分</div>
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="db-charts-row">
        {/* Accuracy Distribution */}
        <div className="db-section">
          <h3 className="db-section-title">正确率分布</h3>
          {accDistData.length > 0 ? (
            <div className="db-chart-container">
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={accDistData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={90}
                    paddingAngle={3}
                    dataKey="value"
                    label={({ name, value }) => `${name}: ${value}人`}
                  >
                    {accDistData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="db-tier-legend">
                {accDistData.map((d, i) => (
                  <span key={i} className="db-tier-legend__item">
                    <span className="db-tier-legend__dot" style={{ color: d.color }}>●</span>
                    <span className="db-tier-legend__label">{d.name} ({d.value})</span>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="db-empty-hint">暂无正确率分布数据</p>
          )}
        </div>

        {/* Tier Distribution */}
        <div className="db-section">
          <h3 className="db-section-title">药品级别选择分布</h3>
          {tierChartData.length > 0 ? (
            <div className="db-chart-container">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={tierChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => `${Number(val).toLocaleString()} 次`} />
                  <Bar dataKey="count" name="选择次数" radius={[4, 4, 0, 0]}>
                    {tierChartData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <div className="db-tier-legend">
                {tierChartData.map((d, i) => (
                  <span key={i} className="db-tier-legend__item">
                    <span className="db-tier-legend__dot" style={{ color: d.color }}>●</span>
                    <span className="db-tier-legend__label">{d.name}: {d.percentage.toFixed(1)}%</span>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="db-empty-hint">暂无药品级别分布数据</p>
          )}
        </div>
      </div>

      {/* Doctor Level Section */}
      {doctorLevelData.length > 0 && (
        <div className="db-section">
          <h3 className="db-section-title">按医生职称分布</h3>
          <div className="db-chart-container">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={doctorLevelData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" fontSize={12} />
                <YAxis type="category" dataKey="name" fontSize={13} width={80} />
                <Tooltip />
                <Legend />
                <Bar dataKey="passed" name="通过" fill="#22c55e" radius={[0, 4, 4, 0]} />
                <Bar dataKey="total" name="总数" fill="#3b82f6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Common Errors Section */}
      <div className="db-section">
        <h3 className="db-section-title">🔥 热门错误排行</h3>
        {commonErrors && commonErrors.errors.length > 0 ? (
          <div className="db-errors-list">
            {commonErrors.errors.slice(0, 10).map((err, i) => {
              const maxFreq = commonErrors.errors[0].frequency;
              const barWidth = maxFreq > 0 ? (err.frequency / maxFreq) * 100 : 0;
              return (
                <div key={err.pattern} className="db-error-item">
                  <div className="db-error-header">
                    <span className="db-error-rank">#{i + 1}</span>
                    <span className="db-error-rule">{err.ruleName}</span>
                    <span className="db-error-count">{err.frequency} 次</span>
                  </div>
                  <div className="db-error-bar-track">
                    <div
                      className="db-error-bar-fill"
                      style={{ width: `${barWidth}%` }}
                    ></div>
                  </div>
                  <p className="db-error-pattern">{err.pattern}</p>
                  {err.suggestion && (
                    <p className="db-error-suggestion">💡 {err.suggestion}</p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="db-empty-hint">暂无错误数据，开始游戏后将会生成统计</p>
        )}
      </div>
    </div>
  );
}
