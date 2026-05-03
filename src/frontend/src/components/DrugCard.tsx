import { Drug } from '../services/api';

interface DrugCardProps {
  drug: Drug;
  selected: boolean;
  disabled: boolean;
  onClick: (drugId: string) => void;
}

const TIER_COLORS: Record<string, string> = {
  non_restricted: '#22c55e',
  restricted: '#f59e0b',
  special_use: '#ef4444',
};

const TIER_LABELS: Record<string, string> = {
  non_restricted: '非限制级',
  restricted: '限制级',
  special_use: '特殊级',
};

export default function DrugCard({ drug, selected, disabled, onClick }: DrugCardProps) {
  const tierColor = TIER_COLORS[drug.tier] || '#64748b';
  const tierLabel = TIER_LABELS[drug.tier] || drug.tier;

  return (
    <button
      className={`drug-card ${selected ? 'drug-card--selected' : ''} ${disabled ? 'drug-card--disabled' : ''}`}
      style={{ borderColor: selected ? tierColor : undefined }}
      onClick={() => !disabled && onClick(drug.id)}
      disabled={disabled}
      type="button"
    >
      <div className="drug-card__header">
        <span className="drug-card__name">{drug.name}</span>
        <span className="drug-card__tier" style={{ background: tierColor }}>
          {tierLabel}
        </span>
      </div>
      {drug.nameEn && <div className="drug-card__en">{drug.nameEn}</div>}
      <div className="drug-card__dosage">{drug.commonDosage || ''}</div>
      <div className="drug-card__spectrum">
        {drug.spectrum.slice(0, 3).join(' · ')}
      </div>
      <div className="drug-card__effects">
        {drug.sideEffects.slice(0, 2).join('；')}
      </div>
      {!drug.outpatientAllowed && (
        <div className="drug-card__restriction">⚠ 禁门诊使用</div>
      )}
      {selected && <div className="drug-card__checkmark">✓</div>}
    </button>
  );
}
