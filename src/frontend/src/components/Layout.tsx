import { ReactNode, useState, useEffect, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getPlayerName, savePlayerName, getPreferences, savePreferences } from '../services/storage';

const NAV_ITEMS = [
  { path: '/', label: '首页', icon: '🏠' },
  { path: '/game', label: '开始游戏', icon: '🎮' },
  { path: '/cases', label: '病例库', icon: '📋' },
  { path: '/profile', label: '我的画像', icon: '👤' },
  { path: '/reports', label: '统计报告', icon: '📊' },
  { path: '/history', label: '历史记录', icon: '📜' },
];

const TIER_COLORS = {
  nonRestricted: '#22c55e',
  restricted: '#f59e0b',
  specialUse: '#ef4444',
};

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const [playerName, setPlayerName] = useState(getPlayerName() || '');
  const [darkMode, setDarkMode] = useState(() => getPreferences().darkMode);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    savePreferences({ darkMode });
  }, [darkMode]);

  const handleNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.value;
    setPlayerName(name);
    if (name.trim()) {
      savePlayerName(name.trim());
    }
  }, []);

  const toggleDark = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setShowMobileMenu(false);
  }, [location.pathname]);

  return (
    <div className="app-layout">
      <header className="navbar">
        <div className="navbar-brand">
          <Link to="/">
            <span className="brand-icon">⚕️</span>
            <span className="brand-text">阶梯弈</span>
          </Link>
          <span className="brand-subtitle">抗菌药物分级管理推演</span>
        </div>

        <nav className={`navbar-links ${showMobileMenu ? 'navbar-links--open' : ''}`}>
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`nav-link ${location.pathname === item.path ? 'active' : ''}`}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </Link>
          ))}
          <div className="navbar-controls">
            <div className="navbar-player">
              <input
                className="navbar-player__input"
                type="text"
                placeholder="输入玩家名称..."
                value={playerName}
                onChange={handleNameChange}
                maxLength={20}
              />
            </div>
            <button
              className="navbar-theme-toggle"
              onClick={toggleDark}
              title={darkMode ? '切换到亮色模式' : '切换到暗色模式'}
            >
              {darkMode ? '☀️' : '🌙'}
            </button>
          </div>
        </nav>

        <button
          className={`navbar-menu-btn ${showMobileMenu ? 'navbar-menu-btn--open' : ''}`}
          onClick={() => setShowMobileMenu((prev) => !prev)}
          aria-label="菜单"
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
      </header>

      <main className="main-content page-transition">
        {children}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-tiers">
            <span style={{ color: TIER_COLORS.nonRestricted }}>● 非限制使用级</span>
            <span style={{ color: TIER_COLORS.restricted }}>● 限制使用级</span>
            <span style={{ color: TIER_COLORS.specialUse }}>● 特殊使用级</span>
          </div>
          <div className="footer-copy">
            阶梯弈 &copy; {new Date().getFullYear()} — 基于《抗菌药物临床应用指导原则》
          </div>
        </div>
      </footer>
    </div>
  );
}
