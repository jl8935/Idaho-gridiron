import React, { useEffect, useState, useCallback } from 'react';
import {
  Trophy,
  CalendarDays,
  Shield,
  Scale,
  RefreshCw,
  Sun,
  Moon,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { fetchRankings, clearServerCache } from './lib/api.js';
import RankingsView from './components/RankingsView.jsx';
import ScoreboardView from './components/ScoreboardView.jsx';
import TeamScheduleView from './components/TeamScheduleView.jsx';
import CompareView from './components/CompareView.jsx';

const TABS = [
  { id: 'rankings', label: 'Rankings', icon: Trophy },
  { id: 'scoreboard', label: 'Scoreboard', icon: CalendarDays },
  { id: 'team', label: 'Team Schedule', icon: Shield },
  { id: 'compare', label: 'Matchups', icon: Scale },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('rankings');
  const [season, setSeason] = useState('26-27');
  const [selectedClass, setSelectedClass] = useState('11-MAN');
  const [selectedTeamPath, setSelectedTeamPath] = useState('');
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');

  const [rankingsData, setRankingsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [error, setError] = useState(null);

  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'light';
    return window.localStorage.getItem('idaho-gridiron-theme') || 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('idaho-gridiron-theme', theme);
  }, [theme]);

  const loadRankings = useCallback(
    async (force = false) => {
      try {
        if (force) setRefreshing(true);
        else setLoading(true);
        setError(null);
        const data = await fetchRankings(season, force);
        setRankingsData(data);
        if (data.teams?.length > 0) {
          setSelectedTeamPath((prev) => prev || data.teams[0].teamPath);
          setCompareA((prev) => prev || data.teams[0].teamPath);
          setCompareB((prev) => prev || data.teams[1]?.teamPath || data.teams[0].teamPath);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [season]
  );

  useEffect(() => {
    loadRankings(false);
  }, [loadRankings]);

  async function handleRefreshAll() {
    setRefreshing(true);
    try {
      await clearServerCache();
      await loadRankings(true);
      setRefreshNonce((n) => n + 1);
    } finally {
      setRefreshing(false);
    }
  }

  function handleOpenTeam(teamPath) {
    setSelectedTeamPath(teamPath);
    setActiveTab('team');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleCompareTeam(teamPath) {
    const teams = rankingsData?.teams || [];
    const target = teams.find((t) => t.teamPath === teamPath);
    // Pick a sensible rival in the same class as default Team B
    const peer =
      teams.find((t) => t.teamPath !== teamPath && t.className === target?.className) ||
      teams.find((t) => t.teamPath !== teamPath);
    setCompareA(teamPath);
    if (peer) setCompareB(peer.teamPath);
    setActiveTab('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleCompareMatchup(teamA, teamB) {
    if (teamA && teamB) {
      setCompareA(teamA);
      setCompareB(teamB);
      setActiveTab('compare');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (teamA) {
      handleCompareTeam(teamA);
    }
  }

  const seasonOptions = rankingsData?.availableSeasons?.length
    ? rankingsData.availableSeasons
    : [
        { label: '2026–27', season: '26-27' },
        { label: '2025–26', season: '25-26' },
      ];

  const teams = rankingsData?.teams || [];

  return (
    <div className="app-shell">
      {/* Sticky Stadium Header */}
      <header className="top-header">
        <div className="container header-inner">
          <div className="brand-block" onClick={() => setActiveTab('rankings')}>
            <div className="brand-badge">ID</div>
            <div>
              <h1 className="brand-title">IDAHO GRIDIRON</h1>
              <p className="brand-sub">High School Football Hub</p>
            </div>
          </div>

          <nav className="desktop-nav" aria-label="Main navigation">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`nav-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={16} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="header-controls">
            <select
              className="season-select"
              value={season}
              onChange={(e) => {
                setSeason(e.target.value);
                setSelectedTeamPath('');
              }}
              aria-label="Select football season"
            >
              {seasonOptions.map((opt) => (
                <option key={opt.season} value={opt.season}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="header-icon-btn"
              onClick={handleRefreshAll}
              disabled={refreshing}
              title="Refresh live data from MaxPreps"
            >
              <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
              <span className="hide-mobile">{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              className="header-icon-btn icon-only"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label="Toggle color theme"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container main-content">
        {/* Compact Status Summary Bar */}
        {rankingsData && (
          <div className="status-strip">
            <div className="status-strip-left">
              <span className="status-dot" />
              <span>
                <strong>{rankingsData.counts?.total ?? teams.length}</strong> Idaho teams ({rankingsData.counts?.elevenMan ?? 0} 11-Man · {rankingsData.counts?.eightMan ?? 0} 8-Man)
              </span>
            </div>
            <div className="status-strip-right">
              <span>
                Source: MaxPreps {rankingsData.fromCache ? '(Cached)' : '(Live)'}
                {rankingsData.lastUpdated ? ` · Updated ${rankingsData.lastUpdated.slice(0, 10)}` : ''}
              </span>
            </div>
          </div>
        )}

        {loading && !rankingsData ? (
          <div className="card loading-panel hero-loading">
            <Loader2 size={32} className="spin" />
            <div>
              <div className="loading-title">Loading Idaho Football ({season})...</div>
              <div className="loading-sub">Fetching 6A–1A classifications and ratings from MaxPreps.</div>
            </div>
          </div>
        ) : error && !rankingsData ? (
          <div className="card error-panel">
            <AlertCircle size={24} />
            <div>
              <strong>Could not reach MaxPreps data</strong>
              <p>{error}</p>
              <button type="button" className="primary-btn" onClick={() => loadRankings(true)}>
                Try Again
              </button>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'rankings' && (
              <RankingsView
                rankingsData={rankingsData}
                season={season}
                refreshNonce={refreshNonce}
                selectedClass={selectedClass}
                onSelectClass={setSelectedClass}
                onOpenTeam={handleOpenTeam}
                onCompareTeam={handleCompareTeam}
              />
            )}

            {activeTab === 'scoreboard' && (
              <ScoreboardView
                season={season}
                initialClass={selectedClass}
                refreshNonce={refreshNonce}
                onOpenTeam={handleOpenTeam}
                onCompareMatchup={handleCompareMatchup}
              />
            )}

            {activeTab === 'team' && (
              <TeamScheduleView
                teams={teams}
                selectedTeamPath={selectedTeamPath}
                season={season}
                refreshNonce={refreshNonce}
                onSelectTeam={setSelectedTeamPath}
                onCompareMatchup={handleCompareMatchup}
                onBackToRankings={() => setActiveTab('rankings')}
              />
            )}

            {activeTab === 'compare' && (
              <CompareView
                teams={teams}
                teamAPath={compareA}
                teamBPath={compareB}
                season={season}
                onChangeTeams={(a, b) => {
                  setCompareA(a);
                  setCompareB(b);
                }}
                onOpenTeam={handleOpenTeam}
              />
            )}
          </>
        )}
      </main>

      {/* Sticky Mobile Bottom Tab Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`mobile-nav-btn ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab(tab.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Icon size={20} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
