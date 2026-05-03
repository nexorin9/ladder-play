import { Link } from 'react-router-dom';

const TIERS = [
  {
    level: '非限制使用级',
    color: '#22c55e',
    description: '经长期临床应用证明安全、有效，对病原菌耐药性影响较小，价格相对较低的抗菌药物。',
    examples: '青霉素G、阿莫西林、头孢唑林、阿奇霉素、左氧氟沙星',
    access: '初级及以上职称医师均可开具',
  },
  {
    level: '限制使用级',
    color: '#f59e0b',
    description: '疗效好但安全性风险较高、或对病原菌耐药性影响较大、或价格较高的抗菌药物。',
    examples: '头孢曲松、头孢哌酮舒巴坦、阿米卡星、万古霉素（口服）',
    access: '中级及以上职称医师可开具',
  },
  {
    level: '特殊使用级',
    color: '#ef4444',
    description: '疗效独特但不良反应明显、易导致耐药、或价格昂贵，需严格管控的抗菌药物。',
    examples: '亚胺培南、美罗培南、万古霉素（注射）、利奈唑胺、替加环素',
    access: '高级职称医师 + 会诊后方可开具',
  },
];

export default function HomePage() {
  return (
    <div className="home-page">
      <section className="hero">
        <h1 className="hero-title">阶梯弈</h1>
        <p className="hero-subtitle">抗菌药物分级管理 · 阶梯用药推演游戏</p>
        <p className="hero-desc">
          在回合制推演中掌握抗菌药物三级分级管理制度，提升合理用药能力
        </p>
        <div className="hero-actions">
          <Link to="/game" className="btn btn-primary btn-lg">
            开始游戏
          </Link>
          <Link to="/cases" className="btn btn-secondary btn-lg">
            浏览病例库
          </Link>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">游戏规则</h2>
        <div className="rules-grid">
          <div className="rule-card">
            <div className="rule-icon">📖</div>
            <h3>阅读病例</h3>
            <p>系统展示患者病情、症状、体征和实验室检查结果</p>
          </div>
          <div className="rule-card">
            <div className="rule-icon">💊</div>
            <h3>选择用药</h3>
            <p>根据病情严重程度选择适当阶梯级别的抗菌药物</p>
          </div>
          <div className="rule-card">
            <div className="rule-icon">⚖️</div>
            <h3>规则判定</h3>
            <p>系统根据分级管理规则和处方合理性进行多维度评分</p>
          </div>
          <div className="rule-card">
            <div className="rule-icon">📈</div>
            <h3>持续提升</h3>
            <p>获取个性化反馈和画像分析，持续改进用药决策</p>
          </div>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">三级分级制度</h2>
        <div className="tier-cards">
          {TIERS.map((tier) => (
            <div key={tier.level} className="tier-card" style={{ borderTopColor: tier.color }}>
              <h3 style={{ color: tier.color }}>{tier.level}</h3>
              <p className="tier-desc">{tier.description}</p>
              <div className="tier-info">
                <span className="tier-label">代表药物：</span>
                <span>{tier.examples}</span>
              </div>
              <div className="tier-info">
                <span className="tier-label">处方权限：</span>
                <span>{tier.access}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section cta-section">
        <h2 className="section-title">准备好挑战了吗？</h2>
        <p>选择医生职称级别，系统将根据您的级别调整用药决策难度</p>
        <Link to="/game" className="btn btn-primary btn-lg">
          开始推演
        </Link>
      </section>
    </div>
  );
}
