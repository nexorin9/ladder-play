import { useState, useEffect, useRef } from 'react';

interface RuleResult {
  ruleId: string;
  ruleName: string;
  verdict: 'pass' | 'fail' | 'warning' | 'not_applicable';
  score: number;
  message: string;
  details?: string;
}

interface Drug {
  id: string;
  name: string;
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

interface FeedbackPanelProps {
  feedback: FeedbackData;
  currentScore: number;
  previousScore: number;
  onNext: () => void;
  onFinish: () => void;
  isLastCase: boolean;
  loading: boolean;
}

const VERDICT_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  perfect: { label: '完美！', color: '#22c55e', icon: '🏆' },
  good: { label: '基本合理', color: '#3b82f6', icon: '👍' },
  fair: { label: '有待改进', color: '#f59e0b', icon: '⚠️' },
  poor: { label: '需要复习', color: '#ef4444', icon: '❌' },
};

const VERDICT_CLASSES: Record<string, string> = {
  pass: 'rule-pass',
  fail: 'rule-fail',
  warning: 'rule-warning',
  not_applicable: 'rule-na',
};

const VERDICT_LABELS: Record<string, string> = {
  pass: '✓ 通过',
  fail: '✗ 未通过',
  warning: '⚠ 注意',
  not_applicable: '— 不适用',
};

function AnimatedScore({ value, prefix = '' }: { value: number; prefix?: string }) {
  const [display, setDisplay] = useState(0);
  const frameRef = useRef<number>(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 600;
    const from = 0;

    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (value - from) * eased));

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(animate);
      }
    };

    frameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameRef.current);
  }, [value]);

  const sign = display > 0 ? '+' : '';
  return <span className="animated-score">{prefix}{sign}{display}</span>;
}

function CollapsibleRule({ rule }: { rule: RuleResult }) {
  const [expanded, setExpanded] = useState(rule.verdict === 'fail');

  if (!rule.details) {
    return (
      <div className={`rule-result ${VERDICT_CLASSES[rule.verdict]}`}>
        <div className="rule-result__header">
          <span className="rule-result__verdict">
            {VERDICT_LABELS[rule.verdict]}
          </span>
          <span className="rule-result__name">{rule.ruleName}</span>
          <span className="rule-result__score">
            {rule.score > 0 ? `+${rule.score}` : rule.score}
          </span>
        </div>
        <p className="rule-result__message">{rule.message}</p>
      </div>
    );
  }

  return (
    <div className={`rule-result ${VERDICT_CLASSES[rule.verdict]}`}>
      <div
        className="rule-result__header rule-result__header--clickable"
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && setExpanded(!expanded)}
      >
        <span className={`rule-result__expand-icon ${expanded ? 'expanded' : ''}`}>
          ▶
        </span>
        <span className="rule-result__verdict">
          {VERDICT_LABELS[rule.verdict]}
        </span>
        <span className="rule-result__name">{rule.ruleName}</span>
        <span className="rule-result__score">
          {rule.score > 0 ? `+${rule.score}` : rule.score}
        </span>
      </div>
      <p className="rule-result__message">{rule.message}</p>
      {expanded && (
        <div className="rule-result__details">{rule.details}</div>
      )}
    </div>
  );
}

export default function FeedbackPanel({
  feedback,
  currentScore,
  previousScore,
  onNext,
  onFinish,
  isLastCase,
  loading,
}: FeedbackPanelProps) {
  const [visible, setVisible] = useState(false);
  const config = VERDICT_CONFIG[feedback.verdict] || VERDICT_CONFIG.poor;
  const roundScore = Math.max(0, currentScore - previousScore);
  const isCorrect = feedback.verdict === 'perfect' || feedback.verdict === 'good';

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 50);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className={`feedback-panel ${visible ? 'feedback-panel--visible' : ''}`} style={{ borderColor: config.color }}>
      <div className="feedback-panel__header" style={{ background: config.color }}>
        <span className="feedback-panel__icon">{config.icon}</span>
        <span className="feedback-panel__verdict">{config.label}</span>
        <span className="feedback-panel__score">
          <AnimatedScore value={roundScore} prefix="" />分
        </span>
      </div>

      <div className="feedback-panel__body">
        <p className="feedback-panel__explanation">{feedback.explanation}</p>

        <div className="feedback-panel__score-row">
          <div className="feedback-panel__score-bar">
            <span className="score-bar__label">当前总分</span>
            <span className="score-bar__value"><AnimatedScore value={currentScore} /></span>
          </div>
          {feedback.bypassUsed && (
            <div className="feedback-panel__bypass-badge">
              ⚡ 越级使用
            </div>
          )}
        </div>

        <div className="feedback-panel__rules">
          <h4 className="feedback-panel__section-title">
            📋 规则判定明细
            <span className="section-title__hint">（点击可展开详情）</span>
          </h4>
          <div className="rule-results">
            {feedback.ruleResults.map((rule) => (
              <CollapsibleRule key={rule.ruleId} rule={rule} />
            ))}
          </div>
        </div>

        {feedback.improvementTips.length > 0 && (
          <div className="feedback-panel__tips">
            <h4 className="feedback-panel__section-title">💡 改进建议</h4>
            <ul className="tip-list">
              {feedback.improvementTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        )}

        {feedback.correctDrugs.length > 0 && feedback.verdict !== 'perfect' && (
          <div className="feedback-panel__correct">
            <h4 className="feedback-panel__section-title">✅ 推荐用药参考</h4>
            <div className="correct-drugs">
              {feedback.correctDrugs.map((drug) => (
                <span key={drug.id} className="correct-drug-tag">{drug.name}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="feedback-panel__actions">
        {isLastCase ? (
          <button
            className="btn btn-primary btn-lg btn--pulse"
            onClick={onFinish}
            disabled={loading}
            type="button"
          >
            {loading ? '加载中...' : '🏁 查看结果'}
          </button>
        ) : (
          <button
            className="btn btn-primary btn-lg btn--pulse"
            onClick={onNext}
            disabled={loading}
            type="button"
          >
            {loading ? '加载中...' : '➡️ 下一题'}
          </button>
        )}
      </div>
    </div>
  );
}
