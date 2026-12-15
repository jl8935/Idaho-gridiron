import React, { useEffect, useState, useCallback } from 'react';
import {
  Trophy,
  TrendingUp,
  CalendarDays,
  Shield,
  Scale,
  BookOpen,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { fetchRankings } from './lib/api.js';
import ScoreboardTicker from './components/ScoreboardTicker.jsx';
import RankingsView from './components/RankingsView.jsx';
import TrendsView from './components/TrendsView.jsx';
import ScoreboardView from './components/ScoreboardView.jsx';
import TeamScheduleView from './components/TeamScheduleView.jsx';
import CompareView from './components/CompareView.jsx';
import RankingsFaqView from './components/RankingsFaqView.jsx';

const CURRENT_SEASON = '26-27';
const SEASON_DISPLAY_LABEL = '2026 SEASON';

const TABS = [
  { id: 'rankings', label: 'Rankings', icon: Trophy },
  { id: 'trends', label: 'Movers', icon: TrendingUp },
  { id: 'scoreboard', label: 'Scoreboard', icon: CalendarDays },
  { id: 'team', label: 'Team Schedule', icon: Shield },
  { id: 'compare', label: 'Matchups', icon: Scale },
  { id: 'faq', label: 'Rankings FAQ', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('rankings');
  const [selectedClass, setSelectedClass] = useState('6A');
  const [selectedTeamPath, setSelectedTeamPath] = useState('');
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');

  const [rankingsData, setRankingsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadRankings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchRankings(CURRENT_SEASON, false);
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
    }
  }, []);

  useEffect(() => {
    loadRankings();
  }, [loadRankings]);

  function handleOpenTeam(teamPath) {
    setSelectedTeamPath(teamPath);
    setActiveTab('team');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleCompareTeam(teamPath) {
    const teams = rankingsData?.teams || [];
    const target = teams.find((t) => t.teamPath === teamPath);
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

  const teams = rankingsData?.teams || [];

  return (
    <div className="app-shell">
      {/* Editorial Newsprint Masthead */}
      <header className="top-header">
        <div className="container header-inner">
          <div className="brand-block" onClick={() => setActiveTab('rankings')}>
            <img
              src={`${(import.meta.env.BASE_URL || './').replace(/\/?$/, '/')}icon.svg`}
              alt="Idaho Prep Index"
              className="brand-mark-img"
              width={40}
              height={40}
            />
            <div className="brand-copy">
              <h1 className="brand-title">IDAHO PREP INDEX</h1>
              <p className="brand-sub">Idaho HS Football · 6A–1A Scores, Standings &amp; Power Rankings</p>
            </div>
          </div>

          <nav className="desktop-nav" aria-label="Main navigation">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`nav-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="season-static-badge">{SEASON_DISPLAY_LABEL}</div>
        </div>
      </header>

      {/* Immediate Horizontal Scoreboard Ticker */}
      <ScoreboardTicker
        season={CURRENT_SEASON}
        onCompareMatchup={handleCompareMatchup}
        onOpenScoreboard={() => setActiveTab('scoreboard')}
      />

      {/* Main Content */}
      <main className="container main-content">
        {loading && !rankingsData ? (
          <div className="card loading-panel">
            <Loader2 size={24} className="spin" />
            <div>
              <div className="loading-title">Loading IHSAA Football Data...</div>
            </div>
          </div>
        ) : error && !rankingsData ? (
          <div className="card error-panel">
            <AlertCircle size={22} />
            <div>
              <strong>Could not load Idaho football data</strong>
              <p>{error}</p>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'rankings' && (
              <RankingsView
                rankingsData={rankingsData}
                season={CURRENT_SEASON}
                selectedClass={selectedClass}
                onSelectClass={setSelectedClass}
                onOpenTeam={handleOpenTeam}
                onCompareTeam={handleCompareTeam}
                onOpenFaq={() => {
                  setActiveTab('faq');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeTab === 'trends' && (
              <TrendsView
                rankingsData={rankingsData}
                season={CURRENT_SEASON}
                selectedClass={selectedClass}
                onSelectClass={setSelectedClass}
                onOpenTeam={handleOpenTeam}
                onCompareMatchup={handleCompareMatchup}
              />
            )}

            {activeTab === 'scoreboard' && (
              <ScoreboardView
                season={CURRENT_SEASON}
                initialClass={selectedClass}
                onOpenTeam={handleOpenTeam}
                onCompareMatchup={handleCompareMatchup}
              />
            )}

            {activeTab === 'team' && (
              <TeamScheduleView
                teams={teams}
                selectedTeamPath={selectedTeamPath}
                season={CURRENT_SEASON}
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
                season={CURRENT_SEASON}
                onChangeTeams={(a, b) => {
                  setCompareA(a);
                  setCompareB(b);
                }}
                onOpenTeam={handleOpenTeam}
              />
            )}

            {activeTab === 'faq' && (
              <RankingsFaqView onBackToRankings={() => setActiveTab('rankings')} />
            )}
          </>
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-left">
            <span className="footer-brand display-caps">IDAHO PREP INDEX</span>
            <a
              href="https://x.com/IDPrepIndex"
              target="_blank"
              rel="noreferrer"
              className="footer-social-link"
              aria-label="Follow @IDPrepIndex on X"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              <span>@IDPrepIndex</span>
            </a>
          </div>
          <span className="footer-meta tabular">
            Idaho HS Football · 6A–1A · {rankingsData?.counts?.total || 133} Teams
            {(rankingsData?.exportedAt || rankingsData?.lastUpdated) && (
              <>
                {' · '}
                Updated{' '}
                {new Date(rankingsData.exportedAt || rankingsData.lastUpdated).toLocaleDateString(
                  'en-US',
                  { month: 'short', day: 'numeric', year: 'numeric' }
                )}
              </>
            )}
          </span>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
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
              <Icon size={18} />
              <span>{tab.id === 'faq' ? 'FAQ' : tab.id === 'team' ? 'Schedule' : tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
