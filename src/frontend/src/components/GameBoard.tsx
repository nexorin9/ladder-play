import { useState } from 'react';
import { Drug } from '../services/api';
import DrugCard from './DrugCard';

interface TierSection {
  tier: string;
  label: string;
  color: string;
  description: string;
  drugs: Drug[];
}

interface GameBoardProps {
  tiers: TierSection[];
  selectedDrugIds: string[];
  disabled: boolean;
  onDrugSelect: (drugId: string) => void;
  onBypassRequest: () => void;
  bypassRequested: boolean;
}

export default function GameBoard({
  tiers,
  selectedDrugIds,
  disabled,
  onDrugSelect,
  onBypassRequest,
  bypassRequested,
}: GameBoardProps) {
  return (
    <div className="game-board">
      <h3 className="game-board__title">💊 选择抗菌药物</h3>
      <div className="game-board__tiers">
        {tiers.map((tier) => (
          <TierSection
            key={tier.tier}
            tier={tier}
            selectedDrugIds={selectedDrugIds}
            disabled={disabled}
            onDrugSelect={onDrugSelect}
            onBypassRequest={onBypassRequest}
            bypassRequested={bypassRequested}
          />
        ))}
      </div>
    </div>
  );
}

function TierSection({
  tier,
  selectedDrugIds,
  disabled,
  onDrugSelect,
  onBypassRequest,
  bypassRequested,
}: {
  tier: TierSection;
  selectedDrugIds: string[];
  disabled: boolean;
  onDrugSelect: (drugId: string) => void;
  onBypassRequest: () => void;
  bypassRequested: boolean;
}) {
  const [collapsed, setCollapsed] = useState(tier.tier === 'special_use');

  const isSpecialUse = tier.tier === 'special_use';
  const tierDrugCount = tier.drugs.length;

  return (
    <div
      className={`tier-section tier-section--${tier.tier}`}
      style={{ borderLeftColor: tier.color }}
    >
      <div
        className="tier-section__header"
        onClick={() => isSpecialUse && setCollapsed(!collapsed)}
        style={{ cursor: isSpecialUse ? 'pointer' : 'default' }}
      >
        <div className="tier-section__header-left">
          {isSpecialUse && (
            <span className="tier-section__collapse-icon">
              {collapsed ? '▶' : '▼'}
            </span>
          )}
          <span className="tier-section__dot" style={{ color: tier.color }}>●</span>
          <span className="tier-section__label">{tier.label}</span>
          <span className="tier-section__count">({tierDrugCount}种)</span>
        </div>
        {isSpecialUse && (
          <div className="tier-section__access">
            {collapsed ? '点击展开' : '需高级职称+会诊'}
          </div>
        )}
      </div>

      {isSpecialUse && collapsed ? (
        <div className="tier-section__collapsed">
          <p className="tier-section__hint">
            特殊使用级抗菌药物需经会诊后使用，点击上方展开选择
          </p>
          {!disabled && (
            <button
              className={`btn ${bypassRequested ? 'btn-warning' : 'btn-secondary'} btn-sm`}
              onClick={onBypassRequest}
              type="button"
            >
              {bypassRequested ? '✓ 已申请会诊' : '📋 申请会诊'}
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="tier-section__desc">{tier.description}</p>
          {isSpecialUse && (
            <div className="tier-section__bypass">
              <label className="bypass-label">
                <input
                  type="checkbox"
                  checked={bypassRequested}
                  onChange={onBypassRequest}
                  disabled={disabled}
                />
                <span>已申请会诊 / 紧急抢救越级使用</span>
              </label>
            </div>
          )}
          <div className="tier-section__drugs">
            {tier.drugs.map((drug) => (
              <DrugCard
                key={drug.id}
                drug={drug}
                selected={selectedDrugIds.includes(drug.id)}
                disabled={disabled}
                onClick={onDrugSelect}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
