import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createGame,
  submitAction,
  nextCase,
  listDrugs,
  Drug,
  CaseScenario,
} from '../services/api';
import CasePanel from '../components/CasePanel';
import GameBoard from '../components/GameBoard';
import FeedbackPanel from '../components/FeedbackPanel';
import BypassConfirmationModal from '../components/BypassConfirmationModal';
import { getPlayerName, savePlayerName } from '../services/storage';

type GamePhase = 'setup' | 'playing' | 'feedback' | 'result';

interface RuleResult {
  ruleId: string;
  ruleName: string;
  verdict: 'pass' | 'fail' | 'warning' | 'not_applicable';
  score: number;
  message: string;
  details?: string;
}

interface FeedbackData {
  verdict: 'perfect' | 'good' | 'fair' | 'poor';
  totalScore: number;
  tierMatch: boolean;
  bypassUsed: boolean;
  ruleResults: RuleResult[];
  correctDrugs: Drug[];
  explanation: string;
  improvementTips: string[];
}

interface TierGroup {
  tier: string;
  label: string;
  color: string;
  description: string;
  drugs: Drug[];
}

const DOCTOR_OPTIONS = [
  { value: 'junior', label: '住院医师（初级）', access: '非限制使用级' },
  { value: 'intermediate', label: '主治医师（中级）', access: '非限制+限制使用级' },
  { value: 'senior', label: '主任/副主任医师（高级）', access: '所有级别（特殊级需会诊）' },
];

const TIER_CONFIG: Record<string, { label: string; color: string; description: string }> = {
  non_restricted: {
    label: '非限制使用级',
    color: '#22c55e',
    description: '经长期临床应用证明安全、有效，对病原菌耐药性影响较小，价格相对较低的抗菌药物',
  },
  restricted: {
    label: '限制使用级',
    color: '#f59e0b',
    description: '疗效好但安全性风险较高、或对病原菌耐药性影响较大、或价格较高的抗菌药物',
  },
  special_use: {
    label: '特殊使用级',
    color: '#ef4444',
    description: '疗效独特但不良反应明显、易导致耐药、或价格昂贵，需严格管控的抗菌药物',
  },
};

const SEVERITY_TIER_MAP: Record<string, string[]> = {
  mild: ['non_restricted'],
  moderate: ['non_restricted', 'restricted'],
  severe: ['restricted', 'special_use'],
  critical: ['restricted', 'special_use'],
};

export default function GamePage() {
  const navigate = useNavigate();

  // Setup state
  const [playerName, setPlayerNameState] = useState(getPlayerName() || '');
  const [doctorLevel, setDoctorLevel] = useState<'junior' | 'intermediate' | 'senior'>('intermediate');
  const [caseCount, setCaseCount] = useState(10);

  // Game state
  const [phase, setPhase] = useState<GamePhase>('setup');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [currentCase, setCurrentCase] = useState<CaseScenario | null>(null);
  const [tierGroups, setTierGroups] = useState<TierGroup[]>([]);
  const [selectedDrugIds, setSelectedDrugIds] = useState<string[]>([]);
  const [bypassRequested, setBypassRequested] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackData | null>(null);
  const [currentScore, setCurrentScore] = useState(0);
  const [previousScore, setPreviousScore] = useState(0);
  const [currentCaseIndex, setCurrentCaseIndex] = useState(0);
  const [totalCases, setTotalCases] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bypass modal state
  const [bypassModal, setBypassModal] = useState<{
    drugId: string;
    drugName: string;
    tier: string;
    tierColor: string;
  } | null>(null);

  // Hint state
  const [hintUsed, setHintUsed] = useState(false);
  const [hintContent, setHintContent] = useState<string | null>(null);

  // Load drugs from API
  const loadDrugs = useCallback(async () => {
    try {
      const drugs = await listDrugs();
      const grouped: TierGroup[] = ['non_restricted', 'restricted', 'special_use'].map((tier) => ({
        tier,
        ...TIER_CONFIG[tier],
        drugs: drugs.filter((d: Drug) => d.tier === tier),
      }));
      setTierGroups(grouped);
    } catch {
      setError('无法加载药品数据库，请确保后端服务已启动');
    }
  }, []);

  // Load saved player name
  useEffect(() => {
    const saved = getPlayerName();
    if (saved) setPlayerNameState(saved);
    loadDrugs();
  }, [loadDrugs]);

  // Start game
  const handleStartGame = async () => {
    if (!playerName.trim()) {
      setError('请输入你的名字');
      return;
    }

    setLoading(true);
    setError(null);
    setHintUsed(false);
    setHintContent(null);

    try {
      savePlayerName(playerName.trim());
      const session = await createGame({
        playerName: playerName.trim(),
        doctorLevel,
        caseCount,
      });

      setSessionId(session.sessionId || session.id || null);
      setCurrentCase(session.currentCase ?? null);
      setCurrentCaseIndex(0);
      setTotalCases(session.totalCases ?? 0);
      setCurrentScore(session.score || 0);
      setPreviousScore(0);
      setSelectedDrugIds([]);
      setBypassRequested(false);
      setFeedback(null);
      setPhase('playing');
    } catch (err) {
      setError('创建游戏失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  };

  // Drug selection toggle with bypass confirmation
  const handleDrugSelect = (drugId: string) => {
    // If already selected, just deselect
    if (selectedDrugIds.includes(drugId)) {
      setSelectedDrugIds((prev) => prev.filter((id) => id !== drugId));
      return;
    }

    const drug = tierGroups.flatMap((g) => g.drugs).find((d) => d.id === drugId);
    if (!drug) return;

    // For non_restricted tier, select directly
    if (drug.tier === 'non_restricted') {
      setSelectedDrugIds((prev) => [...prev, drugId]);
      return;
    }

    // For restricted/special tier, show bypass confirmation modal
    const tierConfig = TIER_CONFIG[drug.tier];
    const isSenior = doctorLevel === 'senior';
    const bypassNeeded =
      drug.tier === 'special_use' ||
      (drug.tier === 'restricted' && doctorLevel === 'junior');

    if (bypassNeeded) {
      setBypassModal({
        drugId: drug.id,
        drugName: drug.name,
        tier: drug.tier,
        tierColor: tierConfig.color,
      });
    } else {
      setSelectedDrugIds((prev) => [...prev, drugId]);
    }
  };

  // Handle bypass modal confirm
  const handleBypassConfirm = (withBypass: boolean) => {
    if (!bypassModal) return;

    setSelectedDrugIds((prev) => [...prev, bypassModal.drugId]);
    if (withBypass) {
      setBypassRequested(true);
    }
    setBypassModal(null);
  };

  // Handle bypass modal cancel
  const handleBypassCancel = () => {
    setBypassModal(null);
  };

  // Hint system
  const handleRequestHint = () => {
    if (hintUsed || !currentCase) return;

    const severity = currentCase.severity;
    const recommendedTiers = SEVERITY_TIER_MAP[severity] || ['non_restricted'];
    const tierNames = recommendedTiers
      .map((t) => TIER_CONFIG[t]?.label)
      .filter(Boolean);

    setHintContent(
      `该病例严重度为「${severity === 'mild' ? '轻度' : severity === 'moderate' ? '中度' : severity === 'severe' ? '重度' : '危重'}」，` +
      `建议选择 ${tierNames.join('或')} 的抗菌药物。` +
      `（使用提示将扣除本题最高分的 20%）`
    );
    setHintUsed(true);
  };

  // Submit action
  const handleSubmit = async () => {
    if (!sessionId || selectedDrugIds.length === 0) {
      setError('请至少选择一种药品');
      return;
    }

    setLoading(true);
    setError(null);
    setPreviousScore(currentScore);

    try {
      const selectedDrug = tierGroups
        .flatMap((g) => g.drugs)
        .find((d) => d.id === selectedDrugIds[0]);
      const tier = selectedDrug?.tier || 'non_restricted';

      const actionResponse = await submitAction(sessionId, {
        selectedDrugIds,
        tier,
        bypassRequested,
      });

      const actionFeedback = actionResponse as unknown as {
        feedback: FeedbackData;
        currentScore: number;
        phase: string;
      };

      // Apply hint penalty: deduct 20% of max round score
      let adjustedScore = actionFeedback.currentScore;
      if (hintUsed) {
        const roundScore = actionFeedback.currentScore - previousScore;
        const penalty = Math.round(Math.max(roundScore, 10) * 0.2);
        adjustedScore = actionFeedback.currentScore - penalty;
      }

      setFeedback(actionFeedback.feedback);
      setCurrentScore(adjustedScore);
      setPhase('feedback');
    } catch (err) {
      setError('提交失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  };

  // Next case
  const handleNextCase = async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    setHintUsed(false);
    setHintContent(null);

    try {
      const nextData = await nextCase(sessionId);
      if (nextData.hasNext && nextData.case) {
        setCurrentCase(nextData.case);
        setCurrentCaseIndex((prev) => prev + 1);
        setSelectedDrugIds([]);
        setBypassRequested(false);
        setFeedback(null);
        setPhase('playing');
      } else {
        navigate(`/result?sessionId=${sessionId}`);
      }
    } catch (err) {
      setError('加载下一题失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  };

  // View result — navigate to standalone result page
  const handleFinish = () => {
    navigate(`/result?sessionId=${sessionId}`);
  };

  // Reset game
  const handleReplay = () => {
    setPhase('setup');
    setSessionId(null);
    setCurrentCase(null);
    setSelectedDrugIds([]);
    setBypassRequested(false);
    setFeedback(null);
    setCurrentScore(0);
    setPreviousScore(0);
    setCurrentCaseIndex(0);
    setTotalCases(0);
    setError(null);
    setHintUsed(false);
    setHintContent(null);
  };

  // Render: Setup
  if (phase === 'setup') {
    return (
      <div className="game-setup">
        <div className="game-setup__card">
          <h2 className="game-setup__title">🎮 开始推演</h2>
          <p className="game-setup__subtitle">配置游戏参数，开始抗菌药物分级管理训练</p>

          {error && <div className="error-message">{error}</div>}

          <div className="setup-form">
            <div className="form-group">
              <label className="form-label">你的名字</label>
              <input
                type="text"
                className="form-input"
                placeholder="输入姓名或昵称"
                value={playerName}
                onChange={(e) => setPlayerNameState(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">医生职称级别</label>
              <div className="doctor-options">
                {DOCTOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    className={`doctor-option ${doctorLevel === opt.value ? 'doctor-option--active' : ''}`}
                    onClick={() => setDoctorLevel(opt.value as typeof doctorLevel)}
                    type="button"
                  >
                    <span className="doctor-option__title">{opt.label}</span>
                    <span className="doctor-option__access">处方权限：{opt.access}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">病例数量</label>
              <div className="case-count-selector">
                {[5, 10, 15, 20].map((n) => (
                  <button
                    key={n}
                    className={`case-count-btn ${caseCount === n ? 'case-count-btn--active' : ''}`}
                    onClick={() => setCaseCount(n)}
                    type="button"
                  >
                    {n}题
                  </button>
                ))}
              </div>
            </div>

            <button
              className="btn btn-primary btn-lg game-setup__start"
              onClick={handleStartGame}
              disabled={loading || !playerName.trim()}
              type="button"
            >
              {loading ? '加载中...' : '🚀 开始推演'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Render: Playing
  if (phase === 'playing' && currentCase) {
    return (
      <div className="game-play">
        {error && <div className="error-message">{error}</div>}

        <div className="game-play__layout">
          <div className="game-play__left">
            <CasePanel
              caseData={currentCase}
              caseIndex={currentCaseIndex}
              totalCases={totalCases}
            />

            {/* Hint system */}
            <div className="game-play__hint-section">
              {!hintUsed ? (
                <button
                  className="btn btn-sm btn-secondary hint-btn"
                  onClick={handleRequestHint}
                  type="button"
                  title="获取当前病例的分级提示（扣除20%得分）"
                >
                  💡 请求提示（扣20%）
                </button>
              ) : hintContent ? (
                <div className="hint-content">
                  <span className="hint-icon">💡</span>
                  <span className="hint-text">{hintContent}</span>
                </div>
              ) : null}
            </div>

            <div className="game-play__actions">
              <button
                className="btn btn-primary btn-lg"
                onClick={handleSubmit}
                disabled={loading || selectedDrugIds.length === 0}
                type="button"
              >
                {loading ? '提交中...' : '✅ 确认提交'}
              </button>
              {selectedDrugIds.length > 0 && (
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    setSelectedDrugIds([]);
                    setBypassRequested(false);
                  }}
                  type="button"
                >
                  🔄 重置选择
                </button>
              )}
            </div>
          </div>

          <div className="game-play__right">
            <GameBoard
              tiers={tierGroups}
              selectedDrugIds={selectedDrugIds}
              disabled={loading}
              onDrugSelect={handleDrugSelect}
              onBypassRequest={() => setBypassRequested(!bypassRequested)}
              bypassRequested={bypassRequested}
            />
          </div>
        </div>

        {/* Bypass confirmation modal */}
        {bypassModal && (
          <BypassConfirmationModal
            tierName={bypassModal.tier}
            tierColor={bypassModal.tierColor}
            drugName={bypassModal.drugName}
            doctorLevel={doctorLevel}
            onConfirm={handleBypassConfirm}
            onCancel={handleBypassCancel}
          />
        )}
      </div>
    );
  }

  // Render: Feedback
  if (phase === 'feedback' && feedback) {
    return (
      <div className="game-feedback">
        {error && <div className="error-message">{error}</div>}
        <FeedbackPanel
          feedback={feedback}
          currentScore={currentScore}
          previousScore={previousScore}
          onNext={handleNextCase}
          onFinish={handleFinish}
          isLastCase={currentCaseIndex >= totalCases - 1}
          loading={loading}
        />
      </div>
    );
  }


  // Loading state
  return (
    <div className="game-loading">
      <div className="loading-spinner"></div>
      <p>加载游戏中...</p>
    </div>
  );
}
