import React, { useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  AlertCircle,
  Trophy,
  Scale,
  MapPin,
  ExternalLink,
  ArrowLeft,
} from 'lucide-react';
import { fetchTeamSchedule, formatGameDate } from '../lib/api.js';
import TeamLogo from './TeamLogo.jsx';
import TeamPicker from './TeamPicker.jsx';

const GAME_FILTERS = [
  { id: 'all', label: 'All Games' },
  { id: 'W', label: 'Wins' },
  { id: 'L', label: 'Losses' },
  { id: 'home', label: 'Home' },
  { id: 'away', label: 'Away' },
  { id: 'playoff', label: 'Playoffs' },
];

export default function TeamScheduleView({
  teams = [],
  selectedTeamPath,
  season,
  refreshNonce = 0,
  onSelectTeam,
  onCompareMatchup,
  onBackToRankings,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');

  const activeTeamPath = selectedTeamPath || teams[0]?.teamPath || '';

  useEffect(() => {
    if (!activeTeamPath) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setFilter('all');

    fetchTeamSchedule(activeTeamPath, season, refreshNonce > 0)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTeamPath, season, refreshNonce]);

  const filteredGames = useMemo(() => {
    const games = data?.games || [];
    return games.filter((g) => {
      if (filter === 'W') return g.result === 'W';
      if (filter === 'L') return g.result === 'L';
      if (filter === 'home') return g.homeAway === 'home';
      if (filter === 'away') return g.homeAway === 'away';
      if (filter === 'playoff') return g.isPlayoff;
      return true;
    });
  }, [data, filter]);

  const rankInfo = data?.rankInfo;
  const teamMeta = data?.team;
  const stats = data?.stats;
  const powerRatings = data?.powerRatings;
  const accentColor = teamMeta?.primaryColor || '#0f172a';

  return (
    <div className="view-section">
      {/* Top Team Switcher */}
      <div className="filter-card team-switcher-bar">
        <button type="button" className="back-link-btn" onClick={onBackToRankings}>
          <ArrowLeft size={16} /> Rankings
        </button>
        <div className="team-switcher-picker">
          <TeamPicker
            teams={teams}
            value={activeTeamPath}
            onChange={onSelectTeam}
            placeholder="Pick any Idaho football team..."
          />
        </div>
      </div>

      {loading ? (
        <div className="card loading-panel">
          <Loader2 size={26} className="spin" />
          <div>
            <div className="loading-title">Loading team schedule...</div>
            <div className="loading-sub">Fetching live game results and season stats from MaxPreps.</div>
          </div>
        </div>
      ) : error ? (
        <div className="card error-panel">
          <AlertCircle size={22} />
          <div>
            <strong>Could not load team schedule</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : data ? (
        <>
          {/* Team Hero Banner */}
          <div
            className="card team-hero"
            style={{
              borderTop: `5px solid ${accentColor}`,
            }}
          >
            <div className="team-hero-main">
              <TeamLogo
                src={rankInfo?.mascotUrl || teamMeta?.mascotUrl}
                name={rankInfo?.schoolName || teamMeta?.schoolName}
                acronym={rankInfo?.acronym || teamMeta?.acronym}
                color={accentColor}
                size={68}
              />
              <div className="team-hero-identity">
                <div className="team-hero-badges">
                  {rankInfo?.className && (
                    <span className={`class-badge class-${rankInfo.className.toLowerCase()}`}>
                      Class {rankInfo.className} #{rankInfo.classRank}
                    </span>
                  )}
                  {rankInfo?.stateRank && (
                    <span className="hero-pill">
                      #{rankInfo.stateRank} Idaho {rankInfo.teamSize === 8 ? '8-Man' : '11-Man'}
                    </span>
                  )}
                  {stats?.streak && (
                    <span
                      className={`hero-pill ${
                        stats.streak.startsWith('W') ? 'pill-win' : 'pill-loss'
                      }`}
                    >
                      Streak: {stats.streak}
                    </span>
                  )}
                </div>
                <h2 className="team-hero-name">
                  {rankInfo?.schoolName || teamMeta?.schoolName}{' '}
                  <span className="team-hero-mascot">{teamMeta?.mascot}</span>
                </h2>
                <div className="team-hero-sub">
                  {teamMeta?.city ? `${teamMeta.city}, ${teamMeta.state}` : rankInfo?.schoolFormattedName}
                  {' · '}
                  Season {data.season}
                  {teamMeta?.teamUrl && (
                    <>
                      {' · '}
                      <a href={teamMeta.teamUrl} target="_blank" rel="noreferrer" className="inline-ext-link">
                        MaxPreps <ExternalLink size={12} />
                      </a>
                    </>
                  )}
                </div>
              </div>

              <div className="team-hero-cta">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onCompareMatchup(activeTeamPath, null)}
                >
                  <Scale size={16} /> Compare Team
                </button>
              </div>
            </div>

            {/* Key Stats Grid */}
            <div className="hero-stats-grid">
              <div className="stat-box">
                <span className="stat-label">Overall</span>
                <span className="stat-val tabular">{rankInfo?.overall || `${stats?.wins}-${stats?.losses}`}</span>
                <span className="stat-sub">
                  H {stats?.homeRecord} · A {stats?.awayRecord}
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-label">Rating</span>
                <span className="stat-val tabular">{rankInfo?.rating?.toFixed(2) ?? '—'}</span>
                <span className="stat-sub">SOS {rankInfo?.strength?.toFixed(1) ?? '—'}</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">Points / Gm</span>
                <span className="stat-val tabular">{stats?.ppg ?? '—'}</span>
                <span className="stat-sub">{stats?.pointsFor ?? 0} total PF</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">Allowed / Gm</span>
                <span className="stat-val tabular">{stats?.papg ?? '—'}</span>
                <span className="stat-sub">{stats?.pointsAgainst ?? 0} total PA</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">Avg Margin</span>
                <span
                  className={`stat-val tabular ${
                    (stats?.pointDiffPerGame || 0) > 0
                      ? 'text-win'
                      : (stats?.pointDiffPerGame || 0) < 0
                      ? 'text-loss'
                      : ''
                  }`}
                >
                  {(stats?.pointDiffPerGame || 0) > 0 ? '+' : ''}
                  {stats?.pointDiffPerGame ?? 0}
                </span>
                <span className="stat-sub">per game</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">Last 5</span>
                <div className="form-dots">
                  {(stats?.last5 || []).map((r, i) => (
                    <span key={i} className={`form-dot ${r === 'W' ? 'win' : r === 'L' ? 'loss' : 'tie'}`}>
                      {r}
                    </span>
                  ))}
                </div>
                <span className="stat-sub">Most recent →</span>
              </div>
            </div>

            {powerRatings && (
              <div className="hero-power-strip">
                <span className="hero-power-label">POWER MODELS</span>
                <span className="hero-power-pill">
                  Consensus <strong>#{powerRatings.consensusRank}</strong>
                </span>
                <span className="hero-power-pill">
                  SRS{' '}
                  <strong>
                    {powerRatings.srs > 0 ? `+${powerRatings.srs.toFixed(1)}` : powerRatings.srs.toFixed(1)}
                  </strong>{' '}
                  (#{powerRatings.srsRank})
                </span>
                <span className="hero-power-pill">
                  Colley <strong>{powerRatings.colley.toFixed(3)}</strong> (#{powerRatings.colleyRank})
                </span>
                <span className="hero-power-pill">
                  Elo <strong>{Math.round(powerRatings.elo)}</strong> (#{powerRatings.eloRank})
                </span>
              </div>
            )}
          </div>

          {/* Schedule Filter Bar */}
          <div className="schedule-toolbar">
            <div className="pill-scroll">
              {GAME_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`filter-pill ${filter === f.id ? 'is-active' : ''}`}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="schedule-count">
              Showing {filteredGames.length} of {data.games.length} games
            </span>
          </div>

          {/* Schedule List */}
          <div className="schedule-list">
            {filteredGames.length === 0 ? (
              <div className="card empty-state">No games match this filter.</div>
            ) : (
              filteredGames.map((g, idx) => {
                const opp = g.opponent;
                const haLabel = g.homeAway === 'home' ? 'vs' : g.homeAway === 'away' ? '@' : 'vs (N)';

                return (
                  <div key={g.contestId || idx} className={`card schedule-row ${g.isPlayoff ? 'is-playoff-row' : ''}`}>
                    <div className="sched-date-col">
                      <span className="sched-game-num">Game {data.games.indexOf(g) + 1}</span>
                      <span className="sched-date">{formatGameDate(g.date)}</span>
                    </div>

                    <div
                      className="sched-opp-col"
                      onClick={() => opp.isIdaho && onSelectTeam(opp.teamPath)}
                      style={{ cursor: opp.isIdaho ? 'pointer' : 'default' }}
                    >
                      <span className={`ha-chip ha-${g.homeAway}`}>{haLabel}</span>
                      <TeamLogo
                        src={opp.mascotUrl}
                        name={opp.schoolName}
                        acronym={opp.acronym}
                        color={opp.primaryColor}
                        size={34}
                      />
                      <div className="sched-opp-info">
                        <div className="sched-opp-name-line">
                          <span className="team-name">{opp.schoolName}</span>
                          {opp.className && (
                            <span className={`class-badge class-${opp.className.toLowerCase()}`}>
                              {opp.className} #{opp.classRank}
                            </span>
                          )}
                          {!opp.isIdaho && opp.state && <span className="oos-badge">{opp.state}</span>}
                        </div>
                        <div className="sched-opp-meta">
                          {opp.overall && <span className="tabular">{opp.overall}</span>}
                          {g.isPlayoff && (
                            <span className="tag-badge tag-playoff">
                              <Trophy size={11} /> {g.bracketName ? `${g.bracketName} Milk Bowl` : 'Playoff'}
                            </span>
                          )}
                          {!g.isPlayoff && g.gameType === 'conference' && (
                            <span className="tag-badge tag-conf">Conference</span>
                          )}
                          {g.location && (
                            <span className="sched-loc">
                              <MapPin size={11} /> {g.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="sched-result-col">
                      {g.hasResult ? (
                        <div className="result-box">
                          <span className={`res-pill ${g.result === 'W' ? 'win' : g.result === 'L' ? 'loss' : 'tie'}`}>
                            {g.result}
                          </span>
                          <span className="res-score tabular">
                            {g.teamScore}–{g.opponentScore}
                          </span>
                          {g.eloDelta !== null && g.eloDelta !== undefined && (
                            <span
                              className={`elo-delta-pill tabular ${
                                g.eloDelta > 0 ? 'up' : g.eloDelta < 0 ? 'down' : ''
                              }`}
                              title={`Elo after game: ${Math.round(g.eloAfter || 1500)}`}
                            >
                              {g.eloDelta > 0 ? `+${g.eloDelta.toFixed(1)}` : g.eloDelta.toFixed(1)} Elo
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="tag-badge">Upcoming</span>
                      )}

                      <div className="sched-actions">
                        {opp.isIdaho && (
                          <button
                            type="button"
                            className="mini-btn"
                            title="Compare head-to-head"
                            onClick={() => onCompareMatchup(activeTeamPath, opp.teamPath)}
                          >
                            <Scale size={12} /> Compare
                          </button>
                        )}
                        {g.canonicalUrl && (
                          <a
                            href={g.canonicalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mini-btn ghost"
                            title="Open box score on MaxPreps"
                          >
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
