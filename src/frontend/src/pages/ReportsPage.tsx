import { useState } from 'react';
import LeaderboardPage from './LeaderboardPage';
import DashboardPage from './DashboardPage';

type TabKey = 'leaderboard' | 'dashboard';

const TABS: { key: TabKey; label: string; icon: string }[] = [
  { key: 'leaderboard', label: '排行榜', icon: '🏆' },
  { key: 'dashboard', label: '统计看板', icon: '📊' },
];

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('leaderboard');

  return (
    <div className="rp-tab-page">
      <div className="rp-tab-header">
        <div className="rp-tab-nav">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              className={`rp-tab-btn ${activeTab === tab.key ? 'rp-tab-btn--active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <span className="rp-tab-icon">{tab.icon}</span>
              <span className="rp-tab-label">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="rp-tab-content">
        {activeTab === 'leaderboard' ? <LeaderboardPage /> : <DashboardPage />}
      </div>
    </div>
  );
}
