import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getPlayerHistory, getGameResult, deleteGame,
  GameResultData, GameResultSummary,
} from '../services/api';
import { getPlayerName, savePlayerName } from '../services/storage';

// ===== Types =====

interface HistoryRecord {
  id: string;
  playerName: string;
  date: string;
  totalCases: number;
  totalScore: number;
  maxPossibleScore: number;
  accuracy: number;
  doctorLevel: string;
}

interface HistoryResponse {
  playerName: string;
  totalGames: number;
  games: HistoryRecord[];
}

type SortField = 'date' | 'totalScore' | 'accuracy' | 'totalCases';
type SortOrder = 'desc' | 'asc';

interface DetailState {
  loading: boolean;
  error: string | null;
  result: GameResultData | null;
  summary: GameResultSummary | null;
}

// ===== Constants =====

const DOCTOR_LABELS: Record<string, string> = {
  junior: '住院医师',
  intermediate: '主治医师',
  senior: '主任/副主任医师',
};

const ACCURACY_COLORS = [
  { max: 100, min: 80, color: '#22c55e', bg: '#f0fdf4' },
  { max: 79, min: 60, color: '#f59e0b', bg: '#fffbeb' },
  { max: 59, min: 0, color: '#ef4444', bg: '#fef2f2' },
];

function getAccuracyStyle(pct: number) {
  const entry = ACCURACY_COLORS.find((e) => pct >= e.min && pct <= e.max);
  return entry || ACCURACY_COLORS[2];
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day} ${hh}:${mm}`;
  } catch {
    return iso;
  }
}

function formatDateShort(iso: string): string {
  try {
    const d = new Date(iso);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${m}-${day}`;
  } catch {
    return iso;
  }
}

function getDateOnly(iso: string): string {
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return iso;
  }
}

// ===== Component =====

export default function HistoryPage() {
  const navigate = useNavigate();
  const playerName = getPlayerName();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [totalGames, setTotalGames] = useState(0);

  // Filters
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  // Detail panel
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState>({ loading: false, error: null, result: null, summary: null });

  // Replay mode
  const [replayStep, setReplayStep] = useState(0);
  const [replayActive, setReplayActive] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Export
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadHistory() {
    setLoading(true);
    setError(null);
    try {
      const name = playerName || '匿名玩家';
      const resp = await getPlayerHistory(name) as unknown as HistoryResponse;
      const games: HistoryRecord[] = resp.games || [];
      setRecords(games);
      setTotalGames(resp.totalGames || games.length);

      // If no player name set but history was returned, save the name
      if (!playerName && games.length > 0 && games[0].playerName) {
        savePlayerName(games[0].playerName);
      }
    } catch (err) {
      setError('加载历史记录失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(gameId: string) {
    setSelectedId(gameId);
    setReplayActive(false);
    setReplayStep(0);
    setDetail({ loading: true, error: null, result: null, summary: null });
    try {
      const resp = await getGameResult(gameId);
      setDetail({ loading: false, error: null, result: resp.result, summary: resp.summary });
    } catch (err) {
      setDetail({
        loading: false,
        error: '加载详情失败：' + (err instanceof Error ? err.message : '未知错误'),
        result: null,
        summary: null,
      });
    }
  }

  function closeDetail() {
    setSelectedId(null);
    setDetail({ loading: false, error: null, result: null, summary: null });
    setReplayActive(false);
    setReplayStep(0);
  }

  function startReplay() {
    if (!detail.result) return;
    setReplayActive(true);
    setReplayStep(0);
  }

  function nextReplayStep() {
    if (!detail.result) return;
    if (replayStep < detail.result.feedback.length - 1) {
      setReplayStep((s) => s + 1);
    }
  }

  function prevReplayStep() {
    if (replayStep > 0) {
      setReplayStep((s) => s - 1);
    }
  }

  function exitReplay() {
    setReplayActive(false);
    setReplayStep(0);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteGame(deleteTarget);
      setRecords((prev) => prev.filter((r) => r.id !== deleteTarget));
      if (selectedId === deleteTarget) closeDetail();
      setDeleteTarget(null);
    } catch (err) {
      setError('删除失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setDeleting(false);
    }
  }

  function handleExportCSV() {
    setExporting(true);
    try {
      const bom = '﻿';
      const header = '日期,玩家,医生级别,题数,总分,最大可能分,正确率\n';
      const rows = filteredRecords.map((r) =>
        [
          formatDate(r.date),
          r.playerName,
          DOCTOR_LABELS[r.doctorLevel] || r.doctorLevel,
          r.totalCases,
          r.totalScore,
          r.maxPossibleScore,
          (r.accuracy * 100).toFixed(1) + '%',
        ].join(',')
      ).join('\n');
      const blob = new Blob([bom + header + rows], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ladder-play-history-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // silent
    } finally {
      setTimeout(() => setExporting(false), 1000);
    }
  }

  function handleReplayGame(gameId: string) {
    // Navigate to game page with session param
    navigate(`/game?replay=${gameId}`);
  }

  // ===== Filtered & Sorted Records =====

  const filteredRecords = useMemo(() => {
    let filtered = [...records];

    // Date range filter
    if (dateStart) {
      filtered = filtered.filter((r) => getDateOnly(r.date) >= dateStart);
    }
    if (dateEnd) {
      filtered = filtered.filter((r) => getDateOnly(r.date) <= dateEnd);
    }

    // Sort
    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'date':
          cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
          break;
        case 'totalScore':
          cmp = a.totalScore - b.totalScore;
          break;
        case 'accuracy':
          cmp = a.accuracy - b.accuracy;
          break;
        case 'totalCases':
          cmp = a.totalCases - b.totalCases;
          break;
      }
      return sortOrder === 'desc' ? -cmp : cmp;
    });

    return filtered;
  }, [records, dateStart, dateEnd, sortField, sortOrder]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  }

  function getSortIcon(field: SortField): string {
    if (sortField !== field) return '↕';
    return sortOrder === 'desc' ? '↓' : '↑';
  }

  // ===== Render Helpers =====

  function renderAccuracyBadge(pct: number) {
    const s = getAccuracyStyle(pct);
    const pctDisplay = Math.round(pct * 100);
    return (
      <span
        className="hp-acc-badge"
        style={{ background: s.bg, color: s.color, borderColor: s.color }}
      >
        {pctDisplay}%
      </span>
    );
  }

  // ===== Delete Confirmation Modal =====

  function renderDeleteModal() {
    if (!deleteTarget) return null;
    const target = records.find((r) => r.id === deleteTarget);
    return (
      <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
        <div className="modal-content" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header" style={{ borderLeftColor: '#ef4444' }}>
            <span className="modal-title">🗑️ 确认删除</span>
            <button className="modal-close" onClick={() => setDeleteTarget(null)} type="button">✕</button>
          </div>
          <div className="modal-body">
            <p className="cases-delete-text">
              确定要删除 <strong>{target ? formatDate(target.date) : '该'}</strong> 游戏记录吗？
            </p>
            {target && (
              <p style={{ fontSize: '0.85rem', color: '#64748b', marginTop: 8 }}>
                玩家：{target.playerName} | 分数：{target.totalScore} | 题数：{target.totalCases}
              </p>
            )}
            <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: 8 }}>
              此操作不可撤销。
            </p>
          </div>
          <div className="modal-actions">
            <button
              className="btn btn-secondary"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
              type="button"
            >
              取消
            </button>
            <button
              className="btn btn-warning"
              onClick={handleDelete}
              disabled={deleting}
              type="button"
            >
              {deleting ? '删除中...' : '确认删除'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Detail Panel =====

  function renderDetailPanel() {
    if (!selectedId) return null;

    return (
      <div className="hp-detail-panel">
        <div className="hp-detail-header">
          <h3>
            📋 游戏详情
            <span className="section-title__hint">{selectedId.slice(0, 8)}</span>
          </h3>
          <div className="hp-detail-actions">
            {detail.result && !replayActive && (
              <button className="btn btn-sm btn-secondary" onClick={startReplay} type="button">
                🔄 复盘回放
              </button>
            )}
            {replayActive && (
              <button className="btn btn-sm btn-secondary" onClick={exitReplay} type="button">
                ✕ 退出复盘
              </button>
            )}
            <button className="btn btn-sm btn-secondary" onClick={() => handleReplayGame(selectedId)} type="button">
              🎮 重新挑战
            </button>
            <button className="btn btn-sm btn-secondary" onClick={closeDetail} type="button">
              关闭
            </button>
          </div>
        </div>

        {detail.loading && (
          <div className="hp-detail-loading">
            <div className="loading-spinner"></div>
            <p>加载详情...</p>
          </div>
        )}

        {detail.error && (
          <div className="error-message">{detail.error}</div>
        )}

        {detail.result && !replayActive && renderResultSummary()}

        {detail.result && replayActive && renderReplayView()}
      </div>
    );
  }

  function renderResultSummary() {
    const r = detail.result;
    if (!r) return null;

    const accPct = Math.round(r.accuracy * 100);
    const correctCount = r.feedback.filter((f) => f.verdict === 'perfect' || f.verdict === 'good').length;

    return (
      <div className="hp-detail-body">
        {/* Stats row */}
        <div className="hp-detail-stats">
          <div className="hp-detail-stat">
            <span className="hp-detail-stat__value">{r.totalScore}</span>
            <span className="hp-detail-stat__label">总分</span>
          </div>
          <div className="hp-detail-stat">
            <span className="hp-detail-stat__value" style={{ color: getAccuracyStyle(r.accuracy).color }}>
              {accPct}%
            </span>
            <span className="hp-detail-stat__label">正确率</span>
          </div>
          <div className="hp-detail-stat">
            <span className="hp-detail-stat__value">
              {Math.round(r.tierMatchRate * 100)}%
            </span>
            <span className="hp-detail-stat__label">阶梯匹配率</span>
          </div>
          <div className="hp-detail-stat">
            <span className="hp-detail-stat__value">{correctCount}/{r.feedback.length}</span>
            <span className="hp-detail-stat__label">正确题数</span>
          </div>
        </div>

        {/* Score breakdown */}
        {r.scoreBreakdown.detailItems.length > 0 && (
          <div className="hp-detail-section">
            <h4 className="hp-detail-section__title">评分明细</h4>
            <div className="hp-breakdown-list">
              {r.scoreBreakdown.detailItems.map((item) => (
                <div key={item.label} className="hp-breakdown-item">
                  <div className="hp-breakdown-item__info">
                    <span className="hp-breakdown-item__label">{item.label}</span>
                    <span className="hp-breakdown-item__reason">{item.reason}</span>
                  </div>
                  <span className={`hp-breakdown-item__score ${item.score >= 0 ? 'positive' : 'negative'}`}>
                    {item.score > 0 ? `+${item.score}` : item.score}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Round table */}
        <div className="hp-detail-section">
          <h4 className="hp-detail-section__title">回合明细</h4>
          <div className="hp-table-wrapper">
            <table className="hp-table">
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
                {r.feedback.map((f, i) => (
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
                    <td>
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

        {/* Common errors */}
        {detail.summary && detail.summary.commonErrors && detail.summary.commonErrors.length > 0 && (
          <div className="hp-detail-section">
            <h4 className="hp-detail-section__title">⚠️ 常见错误</h4>
            <div className="hp-errors-list">
              {detail.summary.commonErrors.map((err, i) => (
                <div key={i} className="hp-error-item">
                  <div className="hp-error-header">
                    <span className="hp-error-pattern">{err.pattern}</span>
                    <span className="hp-error-count">出现 {err.frequency} 次</span>
                  </div>
                  {err.suggestion && <p className="hp-error-suggestion">💡 {err.suggestion}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderReplayView() {
    const r = detail.result;
    if (!r) return null;

    const fb = r.feedback[replayStep];
    if (!fb) {
      return <div className="hp-detail-loading"><p>无反馈数据</p></div>;
    }

    const total = r.feedback.length;
    const hasPrev = replayStep > 0;
    const hasNext = replayStep < total - 1;

    return (
      <div className="hp-replay">
        <div className="hp-replay-progress">
          <div className="hp-replay-progress-bar">
            <div
              className="hp-replay-progress-fill"
              style={{ width: `${((replayStep + 1) / total) * 100}%` }}
            />
          </div>
          <span className="hp-replay-step-label">
            第 {replayStep + 1} / {total} 题
          </span>
        </div>

        <div className="hp-replay-content">
          <div className="hp-replay-card">
            <div className="hp-replay-card__header">
              <span className="rp-verdict-badge" style={{ background: VERDICT_COLORS[fb.verdict] || '#6b7280' }}>
                {VERDICT_LABELS[fb.verdict] || fb.verdict}
              </span>
              <span className="hp-replay-card__score">
                得分：<strong>{fb.totalScore}</strong>
              </span>
            </div>

            <div className="hp-replay-card__section">
              <div className="hp-replay-card__label">阶梯匹配</div>
              <div>{fb.tierMatch ? '✅ 匹配' : '❌ 不匹配'}</div>
            </div>

            {fb.bypassUsed && (
              <div className="hp-replay-card__section">
                <div className="hp-replay-card__label">越级使用</div>
                <div>⚡ 已申请越级</div>
              </div>
            )}

            {fb.explanation && (
              <div className="hp-replay-card__section">
                <div className="hp-replay-card__label">解释</div>
                <p className="hp-replay-card__explanation">{fb.explanation}</p>
              </div>
            )}

            <div className="hp-replay-card__section">
              <div className="hp-replay-card__label">规则明细</div>
              <div className="rule-results">
                {fb.ruleResults.map((rr, idx) => (
                  <div key={idx} className={`rule-result rule-${rr.verdict === 'fail' ? 'fail' : rr.verdict === 'warning' ? 'warning' : rr.verdict === 'pass' ? 'pass' : 'na'}`}>
                    <div className="rule-result__header">
                      <span className="rule-result__verdict">
                        {rr.verdict === 'pass' ? '✓' : rr.verdict === 'fail' ? '✗' : rr.verdict === 'warning' ? '⚠' : '—'}
                      </span>
                      <span className="rule-result__name">{rr.ruleName}</span>
                      {rr.score !== 0 && (
                        <span className={`rule-result__score ${rr.score > 0 ? 'score-positive' : 'score-negative'}`}>
                          {rr.score > 0 ? `+${rr.score}` : rr.score}
                        </span>
                      )}
                    </div>
                    <div className="rule-result__message">{rr.message}</div>
                  </div>
                ))}
              </div>
            </div>

            {fb.correctDrugs && fb.correctDrugs.length > 0 && (
              <div className="hp-replay-card__section">
                <div className="hp-replay-card__label">推荐药品</div>
                <div className="correct-drugs">
                  {fb.correctDrugs.map((dg) => (
                    <span key={dg.id} className="correct-drug-tag">{dg.name}</span>
                  ))}
                </div>
              </div>
            )}

            {fb.improvementTips && fb.improvementTips.length > 0 && (
              <div className="hp-replay-card__section">
                <div className="hp-replay-card__label">改进建议</div>
                <ul className="tip-list">
                  {fb.improvementTips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="hp-replay-nav">
          <button
            className="btn btn-secondary"
            disabled={!hasPrev}
            onClick={prevReplayStep}
            type="button"
          >
            ← 上一题
          </button>
          <span className="hp-replay-nav__info">
            {replayStep + 1} / {total}
          </span>
          <button
            className="btn btn-primary"
            disabled={!hasNext}
            onClick={nextReplayStep}
            type="button"
          >
            下一题 →
          </button>
        </div>

        {!hasNext && (
          <div className="hp-replay-end">
            <p>🎉 复盘结束！</p>
            <button className="btn btn-secondary" onClick={exitReplay} type="button">
              返回详情
            </button>
          </div>
        )}
      </div>
    );
  }

  // ===== Main Render =====

  // Loading state
  if (loading) {
    return (
      <div className="pp-loading">
        <div className="loading-spinner"></div>
        <p>加载历史记录...</p>
      </div>
    );
  }

  // Empty state
  if (records.length === 0) {
    return (
      <div className="pp-empty">
        <div className="pp-empty-icon">📜</div>
        <h2>暂无游戏记录</h2>
        <p>完成一局游戏后，您的历史记录和成绩走势将显示在这里。</p>
        <button className="btn btn-primary btn-lg" onClick={() => navigate('/game')} type="button">
          🎮 开始游戏
        </button>
      </div>
    );
  }

  return (
    <div className="hp-page">
      {/* Header */}
      <div className="hp-header">
        <div className="hp-header__left">
          <h1 className="hp-title">历史记录</h1>
          <p className="hp-subtitle">
            共 <strong>{totalGames}</strong> 局游戏，当前显示 {filteredRecords.length} 局
          </p>
        </div>
        <div className="hp-header__actions">
          <button
            className="btn btn-secondary btn-sm"
            onClick={handleExportCSV}
            disabled={exporting || filteredRecords.length === 0}
            type="button"
          >
            {exporting ? '已导出' : '📤 导出 CSV'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={loadHistory} type="button">
            🔄 刷新
          </button>
        </div>
      </div>

      {/* Error */}
      {error && <div className="error-message">{error}</div>}

      {/* Filters */}
      <div className="hp-filters">
        <div className="hp-filters__group">
          <label className="hp-filters__label">起始日期</label>
          <input
            type="date"
            className="form-input hp-filters__input"
            value={dateStart}
            onChange={(e) => setDateStart(e.target.value)}
          />
        </div>
        <div className="hp-filters__group">
          <label className="hp-filters__label">结束日期</label>
          <input
            type="date"
            className="form-input hp-filters__input"
            value={dateEnd}
            onChange={(e) => setDateEnd(e.target.value)}
          />
        </div>
        {(dateStart || dateEnd) && (
          <button
            className="hp-filters__clear"
            onClick={() => { setDateStart(''); setDateEnd(''); }}
            type="button"
          >
            清除筛选
          </button>
        )}
      </div>

      {/* History Table */}
      <div className="hp-table-card">
        <div className="hp-table-wrapper">
          <table className="hp-table">
            <thead>
              <tr>
                <th className="hp-th-sortable" onClick={() => toggleSort('date')} style={{ cursor: 'pointer' }}>
                  日期 <span className="hp-sort-icon">{getSortIcon('date')}</span>
                </th>
                <th>玩家</th>
                <th>医生级别</th>
                <th className="hp-th-sortable" onClick={() => toggleSort('totalCases')} style={{ cursor: 'pointer' }}>
                  题数 <span className="hp-sort-icon">{getSortIcon('totalCases')}</span>
                </th>
                <th className="hp-th-sortable" onClick={() => toggleSort('totalScore')} style={{ cursor: 'pointer' }}>
                  总分 <span className="hp-sort-icon">{getSortIcon('totalScore')}</span>
                </th>
                <th className="hp-th-sortable" onClick={() => toggleSort('accuracy')} style={{ cursor: 'pointer' }}>
                  正确率 <span className="hp-sort-icon">{getSortIcon('accuracy')}</span>
                </th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.map((rec) => {
                const isSelected = selectedId === rec.id;
                const accPct = Math.round(rec.accuracy * 100);
                return (
                  <tr
                    key={rec.id}
                    className={`hp-row ${isSelected ? 'hp-row--selected' : ''}`}
                  >
                    <td
                      className="hp-cell-date"
                      onClick={() => loadDetail(rec.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <span className="hp-cell-date__full">{formatDate(rec.date)}</span>
                      <span className="hp-cell-date__short">{formatDateShort(rec.date)}</span>
                    </td>
                    <td>{rec.playerName}</td>
                    <td>
                      <span className="hp-doctor-tag">
                        {DOCTOR_LABELS[rec.doctorLevel] || rec.doctorLevel}
                      </span>
                    </td>
                    <td className="hp-cell-num">{rec.totalCases}</td>
                    <td className="hp-cell-num hp-cell-score">{rec.totalScore}</td>
                    <td>{renderAccuracyBadge(rec.accuracy)}</td>
                    <td>
                      <div className="hp-cell-actions">
                        <button
                          className="btn btn-sm btn-secondary"
                          onClick={() => loadDetail(rec.id)}
                          title="查看详情"
                          type="button"
                        >
                          📋
                        </button>
                        <button
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleReplayGame(rec.id)}
                          title="重新挑战"
                          type="button"
                        >
                          🎮
                        </button>
                        <button
                          className="btn btn-sm btn-secondary"
                          onClick={() => setDeleteTarget(rec.id)}
                          title="删除"
                          type="button"
                        >
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredRecords.length === 0 && (
          <div className="hp-empty-filter">
            <p>没有符合条件的记录，请调整筛选条件</p>
          </div>
        )}
      </div>

      {/* Detail Panel */}
      {renderDetailPanel()}

      {/* Delete Modal */}
      {renderDeleteModal()}
    </div>
  );
}

// ===== Reused constants from other pages =====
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
