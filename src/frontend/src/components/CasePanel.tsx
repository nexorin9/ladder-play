import { CaseScenario } from '../services/api';

interface CasePanelProps {
  caseData: CaseScenario;
  caseIndex: number;
  totalCases: number;
}

export default function CasePanel({ caseData, caseIndex, totalCases }: CasePanelProps) {
  const severityColors: Record<string, string> = {
    mild: '#22c55e',
    moderate: '#f59e0b',
    severe: '#ef4444',
    critical: '#dc2626',
  };
  const severityLabels: Record<string, string> = {
    mild: '轻度',
    moderate: '中度',
    severe: '重度',
    critical: '危重',
  };

  const { patientInfo, vitalSigns, labFindings } = caseData;

  return (
    <div className="case-panel">
      <div className="case-panel__header">
        <div className="case-panel__title-area">
          <h3 className="case-panel__title">{caseData.title}</h3>
          <span
            className="case-panel__severity"
            style={{ background: severityColors[caseData.severity] || '#64748b' }}
          >
            {severityLabels[caseData.severity] || caseData.severity}
          </span>
          <span className="case-panel__difficulty">
            {'★'.repeat(caseData.difficulty)}
            {'☆'.repeat(5 - caseData.difficulty)}
          </span>
        </div>
        <div className="case-panel__progress">
          第 {caseIndex + 1}/{totalCases} 题
        </div>
      </div>

      <div className="case-panel__description">
        <p>{caseData.description}</p>
      </div>

      <div className="case-panel__sections">
        <div className="case-panel__section">
          <h4 className="case-panel__section-title">📋 患者信息</h4>
          <div className="case-panel__info-grid">
            <div className="info-item">
              <span className="info-label">年龄</span>
              <span className="info-value">{patientInfo.age}岁</span>
            </div>
            <div className="info-item">
              <span className="info-label">性别</span>
              <span className="info-value">{patientInfo.gender === 'male' ? '男' : '女'}</span>
            </div>
            {patientInfo.allergies && patientInfo.allergies.length > 0 && (
              <div className="info-item info-item--full">
                <span className="info-label">过敏史</span>
                <span className="info-value info-value--danger">
                  {patientInfo.allergies.join('、')}
                </span>
              </div>
            )}
            {patientInfo.specialPopulation && patientInfo.specialPopulation.length > 0 && (
              <div className="info-item info-item--full">
                <span className="info-label">特殊人群</span>
                <span className="info-value info-value--warning">
                  {patientInfo.specialPopulation.join('、')}
                </span>
              </div>
            )}
          </div>
        </div>

        {vitalSigns && (
          <div className="case-panel__section">
            <h4 className="case-panel__section-title">🌡️ 生命体征</h4>
            <div className="case-panel__info-grid">
              {vitalSigns.temperature && (
                <div className="info-item">
                  <span className="info-label">体温</span>
                  <span className="info-value">{vitalSigns.temperature}</span>
                </div>
              )}
              {vitalSigns.heartRate && (
                <div className="info-item">
                  <span className="info-label">心率</span>
                  <span className="info-value">{vitalSigns.heartRate}</span>
                </div>
              )}
              {vitalSigns.bloodPressure && (
                <div className="info-item">
                  <span className="info-label">血压</span>
                  <span className="info-value">{vitalSigns.bloodPressure}</span>
                </div>
              )}
              {vitalSigns.respiratoryRate && (
                <div className="info-item">
                  <span className="info-label">呼吸</span>
                  <span className="info-value">{vitalSigns.respiratoryRate}</span>
                </div>
              )}
              {vitalSigns.oxygenSaturation && (
                <div className="info-item">
                  <span className="info-label">SpO₂</span>
                  <span className="info-value">{vitalSigns.oxygenSaturation}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {labFindings && labFindings.length > 0 && (
          <div className="case-panel__section">
            <h4 className="case-panel__section-title">🔬 实验室检查</h4>
            <ul className="case-panel__lab-list">
              {labFindings.map((finding, i) => (
                <li key={i}>{finding}</li>
              ))}
            </ul>
          </div>
        )}

        {caseData.tags && caseData.tags.length > 0 && (
          <div className="case-panel__tags">
            {caseData.tags.map((tag) => (
              <span key={tag} className="tag">{tag}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
