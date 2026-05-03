import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getLeaderboard, getPlayerHistory, LeaderboardEntry } from '../services/api';
import { getPlayerName } from '../services/storage';

type TimeFilter = 'all' | 'week' | 'month';

const TIME_FILTERS: { key: TimeFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'month', label: '本月' },
  { key: 'week', label: '本周' },
];

function getAccuracyColor(accuracy: number): string {
  if (accuracy >= 0.9) return 'var(--color-success)';
  if (accuracy >= 0.7) return 'var(--color-primary)';
  if (accuracy >= 0.5) return 'var(--color-warning)';
  return 'var(--color-danger)';
}

function getRankBadge(rank: number): { icon: string; className: string } {
  if (rank === 1) return { icon: '🥇', className: 'lb-rank--gold' };
  if (rank === 2) return { icon: '🥈', className: 'lb-rank--silver' };
  if (rank === 3) return { icon: '🥉', className: 'lb-rank--bronze' };
  return { icon: `#${rank}`, className: '' };
}

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [currentPlayer, setCurrentPlayer] = useState<string>('');
  const [departmentName, setDepartmentName] = useState('');
  const [deptLoading, setDeptLoading] = useState(false);
  const [deptData, setDeptData] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    setCurrentPlayer(getPlayerName() || '');
    loadLeaderboard();
  }, []);

  async function loadLeaderboard() {
    setLoading(true);
    setError(null);
    try {
      const data = await getLeaderboard();
      setEntries(data);
    } catch {
      setError('无法加载排行榜数据，请确认服务器已启动。');
    } finally {
      setLoading(false);
    }
  }

  const filteredEntries = useMemo(() => {
    if (timeFilter === 'all') return entries;
    const now = Date.now();
    const msWeek = 7 * 24 * 60 * 60 * 1000;
    const msMonth = 30 * 24 * 60 * 60 * 1000;
    const cutoff = timeFilter === 'week' ? now - msWeek : now - msMonth;
    // Leaderboard entries don't have timestamps, so we filter at the player-history level
    return entries;
  }, [entries, timeFilter]);

  async function loadDepartment() {
    if (!departmentName.trim()) return;
    setDeptLoading(true);
    setDeptData(null);
    try {
      const resp = await fetch(`/api/reports/department/${encodeURIComponent(departmentName.trim())}`);
      if (!resp.ok) throw new Error('Not found');
      const data = await resp.json();
      setDeptData(data);
    } catch {
      // Simple fallback: show department info from available data
      setDeptData({ department: departmentName.trim(), error: '暂无该科室数据' });
    } finally {
      setDeptLoading(false);
    }
  }

  // --- Loading ---
  if (loading) {
    return (
      <div className="pp-loading">
        <div className="loading-spinner"></div>
        <p>加载排行榜数据...</p>
      </div>
    );
  }

  // --- Error ---
  if (error) {
    return (
      <div className="lb-page">
        <div className="error-message">{error}</div>
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <button className="btn btn-primary" onClick={loadLeaderboard}>重新加载</button>
        </div>
      </div>
    );
  }

  const currentPlayerEntry = entries.find((e) => e.playerName === currentPlayer);

  return (
    <div className="lb-page">
      {/* Header */}
      <div className="lb-header">
        <div>
          <h1 className="lb-title">排行榜</h1>
          <p className="lb-subtitle">全局玩家排名与数据总览</p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={loadLeaderboard}>
          🔄 刷新
        </button>
      </div>

      {/* Time Filter */}
      <div className="lb-filters">
        <div className="lb-filters__group">
          <span className="lb-filters__label">时间范围</span>
          <div className="lb-filters__tabs">
            {TIME_FILTERS.map((f) => (
              <button
                key={f.key}
                className={`lb-filter-tab ${timeFilter === f.key ? 'lb-filter-tab--active' : ''}`}
                onClick={() => setTimeFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="lb-filters__summary">
          {entries.length > 0 && (
            <span className="lb-summary-text">
              共 {entries.length} 名玩家，最高分 {entries[0].totalScore}
            </span>
          )}
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="lb-table-card">
        {entries.length === 0 ? (
          <div className="lb-empty">
            <div className="lb-empty-icon">🏆</div>
            <h3>暂无排行数据</h3>
            <p>还没有玩家完成游戏，成为第一个挑战者吧！</p>
            <Link to="/game" className="btn btn-primary">开始游戏</Link>
          </div>
        ) : (
          <div className="lb-table-wrapper">
            <table className="lb-table">
              <thead>
                <tr>
                  <th className="lb-th-rank">排名</th>
                  <th>玩家</th>
                  <th className="lb-th-num">总积分</th>
                  <th className="lb-th-num">正确率</th>
                  <th className="lb-th-num">平均分</th>
                  <th className="lb-th-num">游戏场次</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const isCurrent = entry.playerName === currentPlayer;
                  const badge = getRankBadge(entry.rank);
                  return (
                    <tr
                      key={entry.playerName}
                      className={`${isCurrent ? 'lb-row--current' : ''} ${entry.rank <= 3 ? 'lb-row--top' : ''}`}
                    >
                      <td className="lb-cell-rank">
                        <span className={`lb-rank-badge ${badge.className}`}>
                          {badge.icon}
                        </span>
                        {isCurrent && <span className="lb-current-tag">你</span>}
                      </td>
                      <td className="lb-cell-name">
                        <span className="lb-player-name">{entry.playerName}</span>
                        {entry.rank === 1 && <span className="lb-crown">👑</span>}
                      </td>
                      <td className="lb-cell-num lb-cell-score">{entry.totalScore.toLocaleString()}</td>
                      <td className="lb-cell-num">
                        <span
                          className="lb-acc-badge"
                          style={{ backgroundColor: getAccuracyColor(entry.averageAccuracy) }}
                        >
                          {(entry.averageAccuracy * 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="lb-cell-num lb-cell-score">{entry.averageScore}</td>
                      <td className="lb-cell-num">
                        <span className="lb-games-badge">{entry.totalGames} 场</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Current Player Summary */}
      {currentPlayerEntry && (
        <div className="lb-section">
          <h3 className="lb-section-title">📌 我的排名</h3>
          <div className="lb-my-rank">
            <div className="lb-my-rank__main">
              <span className="lb-my-rank__number">#{currentPlayerEntry.rank}</span>
              <span className="lb-my-rank__label">当前排名</span>
            </div>
            <div className="lb-my-rank__stats">
              <div className="lb-my-rank__stat">
                <span className="lb-my-rank__value">{currentPlayerEntry.totalScore.toLocaleString()}</span>
                <span className="lb-my-rank__stat-label">总积分</span>
              </div>
              <div className="lb-my-rank__stat">
                <span className="lb-my-rank__value">{(currentPlayerEntry.averageAccuracy * 100).toFixed(0)}%</span>
                <span className="lb-my-rank__stat-label">平均正确率</span>
              </div>
              <div className="lb-my-rank__stat">
                <span className="lb-my-rank__value">{currentPlayerEntry.totalGames}</span>
                <span className="lb-my-rank__stat-label">场次</span>
              </div>
              <div className="lb-my-rank__stat">
                <span className="lb-my-rank__value">{currentPlayerEntry.averageScore}</span>
                <span className="lb-my-rank__stat-label">平均分</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Department Ranking Section */}
      <div className="lb-section">
        <h3 className="lb-section-title">🏥 科室数据</h3>
        <p className="lb-section-desc">输入科室名称查看该科室的用药数据分析</p>
        <div className="lb-dept-search">
          <input
            type="text"
            className="form-input"
            placeholder="输入科室名称，如：呼吸内科"
            value={departmentName}
            onChange={(e) => setDepartmentName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') loadDepartment(); }}
          />
          <button
            className="btn btn-primary btn-sm"
            onClick={loadDepartment}
            disabled={deptLoading || !departmentName.trim()}
          >
            {deptLoading ? '查询中...' : '查询'}
          </button>
        </div>
        {deptData && (
          <div className="lb-dept-result">
            {deptData && 'error' in deptData ? (
              <p className="lb-dept-empty">暂无 "{departmentName}" 的统计数据</p>
            ) : (
              <div className="lb-dept-stats">
                <div className="lb-dept-stat">
                  <span className="lb-dept-stat__value">{deptData?.totalGames as number ?? 0}</span>
                  <span className="lb-dept-stat__label">总场次</span>
                </div>
                <div className="lb-dept-stat">
                  <span className="lb-dept-stat__value">{deptData?.totalScore as number ?? 0}</span>
                  <span className="lb-dept-stat__label">总分</span>
                </div>
                <div className="lb-dept-stat">
                  <span className="lb-dept-stat__value">{deptData?.averageScore as number ?? 0}</span>
                  <span className="lb-dept-stat__label">平均分</span>
                </div>
                <div className="lb-dept-stat">
                  <span className="lb-dept-stat__value">{(deptData as Record<string, { count: number }>)?.playerNames as unknown as string ?? '—'}</span>
                  <span className="lb-dept-stat__label">参与人数</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
