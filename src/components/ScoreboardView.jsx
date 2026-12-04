import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Trophy,
  Flame,
  Scale,
  MapPin,
  Loader2,
  X,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { fetchScoreboard, formatGameDate } from '../lib/api.js';
import TeamLogo from './TeamLogo.jsx';

const SCOREBOARD_CLASSES = [
  { id: '6A', label: 'Class 6A' },
  { id: '5A', label: 'Class 5A' },
  { id: '4A', label: 'Class 4A' },
  { id: '3A', label: 'Class 3A' },
  { id: '2A', label: 'Class 2A' },
  { id: '1A', label: 'Class 1A' },
  { id: '11-MAN', label: 'All 11-Man' },
  { id: '8-MAN', label: 'All 8-Man' },
  { id: 'ALL', label: 'All Idaho' },
];

export default function ScoreboardView({
  season,
  initialClass = '6A',
  refreshNonce = 0,
  onOpenTeam,
  onCompareMatchup,
}) {
  const [classFilter, setClassFilter] = useState(
    SCOREBOARD_CLASSES.some((c) => c.id === initialClass) ? initialClass : '6A'
  );
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedWeek, setSelectedWeek] = useState('ALL');
  const [teamQuery, setTeamQuery] = useState('');
  const [playoffsOnly, setPlayoffsOnly] = useState(false);
  const [closeGamesOnly, setCloseGamesOnly] = useState(false);
  const weekStripRef = useRef(null);

  useEffect(() => {
    const el = weekStripRef.current?.querySelector('.week-pill.is-active');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedWeek, data]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchScoreboard({ season, classFilter, refresh: refreshNonce > 0 })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        // Default to the latest week that has games when switching class/season
        if (res.weeks?.length > 0) {
          setSelectedWeek((prev) => {
            if (prev === 'ALL') return res.weeks[res.weeks.length - 1].weekKey;
            const stillExists = res.weeks.some((w) => w.weekKey === prev);
            return stillExists ? prev : res.weeks[res.weeks.length - 1].weekKey;
          });
        } else {
          setSelectedWeek('ALL');
        }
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
  }, [season, classFilter, refreshNonce]);

  const filteredGames = useMemo(() => {
    const games = data?.games || [];
    const q = teamQuery.trim().toLowerCase();

    return games.filter((g) => {
      if (selectedWeek !== 'ALL' && g.weekKey !== selectedWeek) return false;
      if (playoffsOnly && !g.isPlayoff) return false;
      if (closeGamesOnly && !g.isCloseGame) return false;
      if (q) {
        const hay = `${g.away.schoolFormattedName} ${g.home.schoolFormattedName} ${g.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, selectedWeek, teamQuery, playoffsOnly, closeGamesOnly]);

  // Group displayed games by week when "All Weeks" is selected
  const groupedByWeek = useMemo(() => {
    const map = new Map();
    for (const g of filteredGames) {
      if (!map.has(g.weekKey)) {
        map.set(g.weekKey, { weekKey: g.weekKey, label: g.weekLabel, games: [] });
      }
      map.get(g.weekKey).games.push(g);
    }
    return Array.from(map.values());
  }, [filteredGames]);

  return (
    <div className="view-section">
      {/* Class + Search + Quick Toggle Bar */}
      <div className="filter-card">
        <div className="filter-strip-header">
          <div className="pill-scroll" role="tablist" aria-label="Scoreboard classification">
            {SCOREBOARD_CLASSES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={classFilter === c.id}
                className={`filter-pill ${classFilter === c.id ? 'is-active' : ''}`}
                onClick={() => setClassFilter(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="scoreboard-controls-right">
            <div className="search-box compact">
              <Search size={15} className="search-box-icon" />
              <input
                type="text"
                placeholder="Filter by team..."
                value={teamQuery}
                onChange={(e) => setTeamQuery(e.target.value)}
              />
              {teamQuery && (
                <button type="button" className="search-clear" onClick={() => setTeamQuery('')}>
                  <X size={14} />
                </button>
              )}
            </div>

            <button
              type="button"
              className={`toggle-chip ${playoffsOnly ? 'is-active gold' : ''}`}
              onClick={() => setPlayoffsOnly((v) => !v)}
            >
              <Trophy size={14} /> Playoffs
            </button>
            <button
              type="button"
              className={`toggle-chip ${closeGamesOnly ? 'is-active coral' : ''}`}
              onClick={() => setCloseGamesOnly((v) => !v)}
            >
              <Flame size={14} /> Close (≤8)
            </button>
          </div>
        </div>

        {/* Week of the Season Strip */}
        {data?.weeks?.length > 0 && (
          <div className="week-strip-wrap">
            <span className="week-strip-label">WEEK</span>
            <div className="pill-scroll week-scroll" ref={weekStripRef}>
              <button
                type="button"
                className={`week-pill ${selectedWeek === 'ALL' ? 'is-active' : ''}`}
                onClick={() => setSelectedWeek('ALL')}
              >
                <span className="week-pill-main">All Weeks</span>
                <span className="week-pill-sub">{data.totalGames} games</span>
              </button>
              {data.weeks.map((w) => (
                <button
                  key={w.weekKey}
                  type="button"
                  className={`week-pill ${w.isPlayoffWeek ? 'is-playoff' : ''} ${
                    selectedWeek === w.weekKey ? 'is-active' : ''
                  }`}
                  onClick={() => setSelectedWeek(w.weekKey)}
                >
                  <span className="week-pill-main">{w.shortLabel}</span>
                  <span className="week-pill-sub">
                    {w.dateLabel} · {w.gameCount}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Loading / Error / Games */}
      {loading ? (
        <div className="card loading-panel">
          <Loader2 size={28} className="spin" />
          <div>
            <div className="loading-title">Loading {classFilter} scoreboard...</div>
            <div className="loading-sub">
              {classFilter === 'ALL' || classFilter === '11-MAN'
                ? 'First pull fetches schedules across Idaho teams and caches them locally (~5–8s).'
                : 'Fetching schedules and deduplicating matchups from MaxPreps...'}
            </div>
          </div>
        </div>
      ) : error ? (
        <div className="card error-panel">
          <AlertCircle size={22} />
          <div>
            <strong>Could not load scoreboard</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="card empty-state">
          No games match your selected week and filters. Try switching to <strong>All Weeks</strong> or clearing filters.
        </div>
      ) : (
        <div className="scoreboard-weeks-stack">
          {groupedByWeek.map((group) => (
            <section key={group.weekKey} className="week-group">
              <div className="week-group-header">
                <h3>{group.label}</h3>
                <span className="week-group-count">
                  {group.games.length} {group.games.length === 1 ? 'game' : 'games'}
                </span>
              </div>

              <div className="games-grid">
                {group.games.map((game) => {
                  const awayWon = game.hasResult && game.away.result === 'W';
                  const homeWon = game.hasResult && game.home.result === 'W';
                  const canCompare = game.away.isIdaho && game.home.isIdaho;

                  return (
                    <article
                      key={game.contestId}
                      className={`card game-card ${game.isPlayoff ? 'is-playoff-card' : ''}`}
                    >
                      <div className="game-card-top">
                        <span className="game-date">{formatGameDate(game.date)}</span>
                        <div className="game-badges">
                          {game.isPlayoff && (
                            <span className="tag-badge tag-playoff">
                              <Trophy size={11} /> {game.bracketName ? `${game.bracketName} Playoff` : 'Playoff'}
                            </span>
                          )}
                          {!game.isPlayoff && game.gameType === 'conference' && (
                            <span className="tag-badge tag-conf">Conf</span>
                          )}
                          {game.isCloseGame && (
                            <span className="tag-badge tag-close">Close</span>
                          )}
                          {game.hasResult && <span className="tag-badge tag-final">Final</span>}
                        </div>
                      </div>

                      <div className="game-teams">
                        {[
                          { side: game.away, won: awayWon, role: game.isNeutral ? 'N' : 'AWAY' },
                          { side: game.home, won: homeWon, role: game.isNeutral ? 'N' : 'HOME' },
                        ].map(({ side, won, role }, idx) => (
                          <div
                            key={`${game.contestId}-${idx}`}
                            className={`game-team-row ${won ? 'is-winner' : ''} ${
                              game.hasResult && !won ? 'is-loser' : ''
                            }`}
                            onClick={() => side.isIdaho && onOpenTeam(side.teamPath)}
                            style={{ cursor: side.isIdaho ? 'pointer' : 'default' }}
                          >
                            <span
                              className="team-color-bar"
                              style={{ backgroundColor: side.primaryColor || '#334155' }}
                            />
                            <TeamLogo
                              src={side.mascotUrl}
                              name={side.schoolName}
                              acronym={side.acronym}
                              color={side.primaryColor}
                              size={30}
                            />
                            <div className="game-team-info">
                              <div className="game-team-name-line">
                                {side.classRank && side.className && (
                                  <span className="mini-rank">#{side.classRank}</span>
                                )}
                                <span className="game-team-name">{side.schoolName}</span>
                                {!side.isIdaho && side.state && (
                                  <span className="oos-badge">{side.state}</span>
                                )}
                              </div>
                              <div className="game-team-meta">
                                {side.className && (
                                  <span className={`class-dot class-${side.className.toLowerCase()}`}>
                                    {side.className}
                                  </span>
                                )}
                                {side.overall && <span className="tabular">{side.overall}</span>}
                                <span className="role-hint">{role}</span>
                              </div>
                            </div>
                            <div className="game-score tabular">
                              {game.hasResult && side.score !== null ? side.score : '—'}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="game-card-footer">
                        <span className="game-location" title={game.location || ''}>
                          {game.location ? (
                            <>
                              <MapPin size={12} /> {game.location}
                            </>
                          ) : game.isNeutral ? (
                            'Neutral Site'
                          ) : (
                            `At ${game.home.schoolName}`
                          )}
                        </span>
                        <div className="game-card-actions">
                          {canCompare && (
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => onCompareMatchup(game.away.teamPath, game.home.teamPath)}
                            >
                              <Scale size={12} /> Matchup
                            </button>
                          )}
                          {game.canonicalUrl && (
                            <a
                              href={game.canonicalUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mini-btn ghost"
                              title="Open on MaxPreps"
                            >
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
