interface BypassConfirmationModalProps {
  tierName: string;
  tierColor: string;
  drugName: string;
  doctorLevel: string;
  onConfirm: (withBypass: boolean) => void;
  onCancel: () => void;
}

const DOCTOR_LEVEL_LABELS: Record<string, string> = {
  junior: '住院医师（初级）',
  intermediate: '主治医师（中级）',
  senior: '主任/副主任医师（高级）',
};

const TIER_INFO: Record<string, { label: string; rules: string[] }> = {
  restricted: {
    label: '限制使用级',
    rules: [
      '中级及以上职称方可开具',
      '门诊可开具，需控制使用',
      '病原菌耐药性影响较大'
    ],
  },
  special_use: {
    label: '特殊使用级',
    rules: [
      '需高级职称医师会诊后开具',
      '门诊禁止使用，仅限住院',
      '紧急情况可越级使用（限1天用量）',
      '24小时内补办会诊手续'
    ],
  },
};

export default function BypassConfirmationModal({
  tierName,
  tierColor,
  drugName,
  doctorLevel,
  onConfirm,
  onCancel,
}: BypassConfirmationModalProps) {
  const info = TIER_INFO[tierName];
  if (!info) return null;

  const isSenior = doctorLevel === 'senior';
  const isSpecial = tierName === 'special_use';
  const canPrescribeNormally = isSenior || (tierName === 'restricted' && doctorLevel === 'intermediate');

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ borderLeftColor: tierColor }}>
          <h3 className="modal-title">
            <span className="modal-tier-dot" style={{ color: tierColor }}>●</span>
            {info.label} — 用药确认
          </h3>
          <button className="modal-close" onClick={onCancel} type="button">✕</button>
        </div>

        <div className="modal-body">
          <div className="modal-drug-name">
            已选择药品：<strong>{drugName}</strong>
          </div>

          <div className="modal-section">
            <h4 className="modal-section-title">适用规则</h4>
            <ul className="modal-rule-list">
              {info.rules.map((rule, i) => (
                <li key={i}>{rule}</li>
              ))}
            </ul>
          </div>

          <div className="modal-section">
            <h4 className="modal-section-title">当前处方权限</h4>
            <div className="modal-doctor-level">
              <strong>{DOCTOR_LEVEL_LABELS[doctorLevel] || doctorLevel}</strong>
            </div>
            {canPrescribeNormally ? (
              <div className="modal-status modal-status--ok">
                ✓ 您具备此药品的处方权限，可直接开具
              </div>
            ) : isSpecial && isSenior ? (
              <div className="modal-status modal-status--warning">
                ⚠ 特殊使用级需经会诊，请确认已申请会诊
              </div>
            ) : (
              <div className="modal-status modal-status--warning">
                ⚠ 您的职称级别不满足常规处方权限
                {isSpecial ? '，可以通过「紧急越级」通道使用（限1天用量，24h内补签）' : ''}
              </div>
            )}
          </div>
        </div>

        <div className="modal-actions">
          <button
            className="btn btn-secondary"
            onClick={onCancel}
            type="button"
          >
            取消选择
          </button>
          {canPrescribeNormally ? (
            <button
              className="btn btn-primary"
              onClick={() => onConfirm(false)}
              type="button"
            >
              确认，直接开具
            </button>
          ) : (
            <button
              className="btn btn-warning"
              onClick={() => onConfirm(true)}
              type="button"
            >
              ⚡ 紧急越级使用
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
