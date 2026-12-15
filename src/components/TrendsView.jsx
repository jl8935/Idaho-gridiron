import React, { useEffect, useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Zap,
  Shield,
  Flame,
  Split,
  Award,
  Scale,
  Lock,
  Target,
  AlertTriangle,
  History,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { fetchPowerRatings, formatShortDate } from '../lib/api.js';
import TeamLogo from './TeamLogo.jsx';

const CLASS_FILTERS = [
  { id: '6A', label: '6A' },
  { id: '5A', label: '5A' },
  { id: '4A', label: '4A' },
  { id: '3A', label: '3A' },
  { id: '2A', label: '2A' },
  { id: '1A', label: '1A' },
];

function getPoolForClass(cls) {
  return ['2A', '1A'].includes(cls) ? '8-man' : '11-man';
}

function describeLastGame(team) {
  const hist = team.eloHistory || [];
  if (!hist.length) return null;
  const last = hist[hist.length - 1];
  const loc = last.homeAway === 'away' ? '@' : 'vs';
  const score = `${last.teamScore}–${last.oppScore}`;
  return {
    text: `${last.result} ${score} ${loc} ${last.oppName || 'Opponent'}`,
    date: formatShortDate(last.date),
    isPlayoff: last.isPlayoff,
  };
}

function describeModelSplit(team) {
  const models = [
    { key: 'SRS', label: 'SRS', rank: team.srsClassRank },
    { key: 'COL', label: 'Colley', rank: team.colleyClassRank },
    { key: 'ELO', label: 'Elo', rank: team.eloClassRank },
    { key: 'MP', label: 'MaxPreps', rank: team.classRank },
  ].filter((m) => typeof m.rank === 'number');

  if (models.length < 2) return null;

  const best = [...models].sort((a, b) => a.rank - b.rank)[0];
  const worst = [...models].sort((a, b) => b.rank - a.rank)[0];
  const spread = worst.rank - best.rank;

  let note = `${best.label} highest (#${best.rank}) vs. ${worst.label} (#${worst.rank})`;
  if (best.key === 'SRS' && worst.key === 'COL') {
    note = `Stronger scoring margin (SRS #${best.rank}) than W-L resume (Colley #${worst.rank})`;
  } else if (best.key === 'COL' && worst.key === 'SRS') {
    note = `Winning close games — W-L resume (Colley #${best.rank}) outpaces margin (SRS #${worst.rank})`;
  } else if (best.key === 'MP') {
    note = `MaxPreps (#${best.rank}) is higher on them than ${worst.label} (#${worst.rank})`;
  } else if (worst.key === 'MP') {
    note = `Our models (${best.label} #${best.rank}) are higher on them than MaxPreps (#${worst.rank})`;
  }

  return { models, best, worst, spread, note };
}

function isWithinNext7Days(isoDate) {
  if (!isoDate) return false;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return false;
  const now = Date.now();
  const twelveHoursAgo = now - 12 * 60 * 60 * 1000;
  const sevenDaysAhead = now + 7 * 24 * 60 * 60 * 1000;
  return parsed >= twelveHoursAgo && parsed <= sevenDaysAhead;
}

export default function TrendsView({
  rankingsData,
  season = '26-27',
  selectedClass,
  onSelectClass,
  onOpenTeam,
  onCompareMatchup,
}) {
  const activeClass = CLASS_FILTERS.some((f) => f.id === selectedClass) ? selectedClass : '6A';
  const pool = getPoolForClass(activeClass);
  const seasonYear = `20${String(season).split('-')[0]}`;

  const [powerData, setPowerData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPowerRatings({ season, pool })
      .then((res) => {
        if (!cancelled) setPowerData(res);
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
  }, [season, pool]);

  const baseTeams = rankingsData?.teams || [];
  const countsByFilter = useMemo(() => {
    const map = {};
    for (const f of CLASS_FILTERS) {
      map[f.id] = baseTeams.filter((t) => t.className === f.id).length;
    }
    return map;
  }, [baseTeams]);

  const classTeams = useMemo(() => {
    if (!powerData || powerData.pool !== pool) return [];
    return (powerData.teams || []).filter((t) => t.className === activeClass);
  }, [powerData, pool, activeClass]);

  const analytics = useMemo(() => {
    if (!classTeams.length) {
      return {
        risers: [],
        fallers: [],
        debated: [],
        upsets: [],
        toughestSos: null,
        topOffense: null,
        topDefense: null,
        biggestClimber: null,
        isLiveSlate: false,
        slateLocks: [],
        slateClosest: [],
      };
    }

    const withGames = classTeams.filter((t) => (t.asOfGamesPlayed || 0) >= 3);

    const posRisers = [...classTeams]
      .filter((t) => (t.lastEloDelta || 0) > 0)
      .sort((a, b) => b.lastEloDelta - a.lastEloDelta);

    const negFallers = [...classTeams]
      .filter((t) => (t.lastEloDelta || 0) < 0)
      .sort((a, b) => a.lastEloDelta - b.lastEloDelta);

    // Keep Stock Up and Stock Down balanced with an equal number of rows
    const balancedMoverCount =
      posRisers.length > 0 && negFallers.length > 0
        ? Math.min(5, posRisers.length, negFallers.length)
        : 5;

    const risers = posRisers.slice(0, balancedMoverCount);
    const fallers = negFallers.slice(0, balancedMoverCount);

    const debated = classTeams
      .map((team) => ({ team, split: describeModelSplit(team) }))
      .filter((x) => x.split && x.split.spread > 0)
      .sort((a, b) => {
        if (b.split.spread !== a.split.spread) return b.split.spread - a.split.spread;
        return (a.team.consensusClassRank ?? 99) - (b.team.consensusClassRank ?? 99);
      })
      .slice(0, 5);

    const upsets = (powerData?.upsets || [])
      .filter((u) => u.winner?.className === activeClass || u.loser?.className === activeClass)
      .slice(0, 5);

    const toughestSos =
      [...withGames].sort((a, b) => (b.srsSos ?? -999) - (a.srsSos ?? -999))[0] || null;
    const topOffense =
      [...withGames].sort((a, b) => (b.asOfPpg ?? 0) - (a.asOfPpg ?? 0))[0] || null;
    const topDefense =
      [...withGames].sort((a, b) => (a.asOfPapg ?? 999) - (b.asOfPapg ?? 999))[0] || null;
    const biggestClimber =
      [...withGames].sort((a, b) => (b.elo ?? 1500) - (a.elo ?? 1500))[0] || null;

    // Weekly Slate (Upcoming 7 days) vs. Offseason Season Rewind fallback
    const upcomingClassGames = (powerData?.upcomingSlate || []).filter(
      (g) =>
        (g.favorite?.className === activeClass || g.underdog?.className === activeClass) &&
        isWithinNext7Days(g.date)
    );

    const isLiveSlate = upcomingClassGames.length > 0;
    let slateLocks = [];
    let slateClosest = [];

    if (isLiveSlate) {
      slateLocks = upcomingClassGames
        .filter((g) => g.favoriteWinProb >= 85 && g.projectedMargin >= 17)
        .sort((a, b) => {
          if (b.favoriteWinProb !== a.favoriteWinProb) return b.favoriteWinProb - a.favoriteWinProb;
          return b.projectedMargin - a.projectedMargin;
        })
        .slice(0, 5);

      slateClosest = upcomingClassGames
        .filter((g) => {
          const involvesTop10 =
            (g.favorite?.classRank && g.favorite.classRank <= 10) ||
            (g.underdog?.classRank && g.underdog.classRank <= 10);
          return involvesTop10 && (g.projectedMargin <= 7.5 || g.underdogWinProb >= 32);
        })
        .sort((a, b) => b.underdogWinProb - a.underdogWinProb)
        .slice(0, 5);
    } else {
      const classRewind = (powerData?.rewindGames || []).filter(
        (g) => g.favorite?.className === activeClass || g.underdog?.className === activeClass
      );

      slateLocks = [...classRewind]
        .sort((a, b) => {
          if (b.favoriteWinProb !== a.favoriteWinProb) return b.favoriteWinProb - a.favoriteWinProb;
          return b.projectedMargin - a.projectedMargin;
        })
        .slice(0, 5);

      slateClosest = [...classRewind]
        .sort((a, b) => {
          const diffA = Math.abs(50 - a.favoriteWinProb);
          const diffB = Math.abs(50 - b.favoriteWinProb);
          if (diffA !== diffB) return diffA - diffB;
          return a.projectedMargin - b.projectedMargin;
        })
        .slice(0, 5);
    }

    return {
      risers,
      fallers,
      debated,
      upsets,
      toughestSos,
      topOffense,
      topDefense,
      biggestClimber,
      isLiveSlate,
      slateLocks,
      slateClosest,
    };
  }, [classTeams, powerData, activeClass]);

  const hasData = Boolean(powerData && powerData.pool === pool);
  const teamsAt3Plus = classTeams.filter((t) => (t.asOfGamesPlayed || 0) >= 3).length;
  const requiredReady = Math.ceil(classTeams.length * 0.5);
  const isLockedEarlySeason = hasData && classTeams.length > 0 && teamsAt3Plus < requiredReady;
  const progressPct =
    requiredReady > 0 ? Math.min(100, Math.round((teamsAt3Plus / requiredReady) * 100)) : 0;

  return (
    <div className="view-section trends-view">
      {/* Editorial Filter Bar */}
      <div className="filter-card">
        <div className="filter-strip-header">
          <div className="class-bar-wrap">
            <span className="bar-kicker">CLASS</span>
            <div
              className="segmented-strip"
              role="tablist"
              aria-label="Filter movers by Idaho classification"
            >
              {CLASS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={activeClass === f.id}
                  className={`seg-btn ${activeClass === f.id ? 'is-active' : ''}`}
                  onClick={() => onSelectClass(f.id)}
                >
                  <span>{f.label}</span>
                  <span className="seg-count">{countsByFilter[f.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <span className="model-meta-tag tabular">
            CLASS {activeClass} · {classTeams.length} TEAMS
          </span>
        </div>
      </div>

      {loading && !hasData ? (
        <div className="card loading-panel">
          <Loader2 size={22} className="spin" />
          <div>
            <div className="loading-title">Analyzing Class {activeClass} trends &amp; upsets...</div>
          </div>
        </div>
      ) : error ? (
        <div className="card error-panel">
          <AlertCircle size={20} />
          <div>
            <strong>Could not load trends</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : (
        <div className={isLockedEarlySeason ? 'trends-locked-wrap' : ''}>
          {isLockedEarlySeason && (
            <div className="trends-lock-overlay" role="status" aria-live="polite">
              <div className="card trends-lock-card">
                <div className="trends-lock-icon">
                  <Lock size={22} />
                </div>
                <span className="trends-lock-pill">UNLOCKS AFTER WEEK 3</span>
                <h3 className="trends-lock-title display-caps">
                  CLASS {activeClass} MOVERS &amp; SHAKERS
                </h3>
                <p className="trends-lock-desc">
                  Waiting for Class {activeClass} teams to log at least 3 games so Stock Up/Down,
                  Most Debated Teams, and Biggest Upsets are backed by real sample size.
                </p>
                <div className="trends-lock-progress-wrap">
                  <div className="trends-lock-progress-bar">
                    <div
                      className="trends-lock-progress-fill"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span className="trends-lock-progress-text tabular">
                    {teamsAt3Plus} of {classTeams.length} Class {activeClass} teams at 3+ games
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className={isLockedEarlySeason ? 'trends-locked-content' : 'trends-content'}>
            {/* 4-Card Class Leaders Strip */}
            <div className="trends-kpi-grid">
              {analytics.toughestSos && (
                <button
                  type="button"
                  className="card trends-kpi-card"
                  onClick={() => onOpenTeam(analytics.toughestSos.teamPath)}
                >
                  <div className="trends-kpi-kicker">
                    <Shield size={13} /> TOUGHEST SCHEDULE
                  </div>
                  <div className="trends-kpi-main">
                    <TeamLogo
                      src={analytics.toughestSos.mascotUrl}
                      name={analytics.toughestSos.schoolName}
                      acronym={analytics.toughestSos.acronym}
                      size={28}
                    />
                    <div className="trends-kpi-text">
                      <span className="team-name display-caps">
                        {analytics.toughestSos.schoolName}
                      </span>
                      <span className="trends-kpi-sub tabular">
                        Opponents {analytics.toughestSos.srsSos > 0 ? '+' : ''}
                        {analytics.toughestSos.srsSos.toFixed(1)} pts vs. avg
                      </span>
                    </div>
                    <span className="trends-kpi-stat tabular">
                      {analytics.toughestSos.srsSos > 0
                        ? `+${analytics.toughestSos.srsSos.toFixed(1)}`
                        : analytics.toughestSos.srsSos.toFixed(1)}
                    </span>
                  </div>
                </button>
              )}

              {analytics.topOffense && (
                <button
                  type="button"
                  className="card trends-kpi-card"
                  onClick={() => onOpenTeam(analytics.topOffense.teamPath)}
                >
                  <div className="trends-kpi-kicker">
                    <Flame size={13} /> HIGHEST-SCORING OFFENSE
                  </div>
                  <div className="trends-kpi-main">
                    <TeamLogo
                      src={analytics.topOffense.mascotUrl}
                      name={analytics.topOffense.schoolName}
                      acronym={analytics.topOffense.acronym}
                      size={28}
                    />
                    <div className="trends-kpi-text">
                      <span className="team-name display-caps">
                        {analytics.topOffense.schoolName}
                      </span>
                      <span className="trends-kpi-sub tabular">
                        {analytics.topOffense.pointsFor} pts in{' '}
                        {analytics.topOffense.asOfGamesPlayed} games
                      </span>
                    </div>
                    <span className="trends-kpi-stat tabular text-win">
                      {analytics.topOffense.asOfPpg.toFixed(1)}
                      <small className="trends-kpi-unit">pts/g</small>
                    </span>
                  </div>
                </button>
              )}

              {analytics.topDefense && (
                <button
                  type="button"
                  className="card trends-kpi-card"
                  onClick={() => onOpenTeam(analytics.topDefense.teamPath)}
                >
                  <div className="trends-kpi-kicker">
                    <Award size={13} /> STINGIEST DEFENSE
                  </div>
                  <div className="trends-kpi-main">
                    <TeamLogo
                      src={analytics.topDefense.mascotUrl}
                      name={analytics.topDefense.schoolName}
                      acronym={analytics.topDefense.acronym}
                      size={28}
                    />
                    <div className="trends-kpi-text">
                      <span className="team-name display-caps">
                        {analytics.topDefense.schoolName}
                      </span>
                      <span className="trends-kpi-sub tabular">
                        {analytics.topDefense.pointsAgainst} allowed in{' '}
                        {analytics.topDefense.asOfGamesPlayed} games
                      </span>
                    </div>
                    <span className="trends-kpi-stat tabular">
                      {analytics.topDefense.asOfPapg.toFixed(1)}
                      <small className="trends-kpi-unit">pa/g</small>
                    </span>
                  </div>
                </button>
              )}

              {analytics.biggestClimber && (
                <button
                  type="button"
                  className="card trends-kpi-card"
                  onClick={() => onOpenTeam(analytics.biggestClimber.teamPath)}
                >
                  <div className="trends-kpi-kicker">
                    <TrendingUp size={13} /> BIGGEST SEASON CLIMB
                  </div>
                  <div className="trends-kpi-main">
                    <TeamLogo
                      src={analytics.biggestClimber.mascotUrl}
                      name={analytics.biggestClimber.schoolName}
                      acronym={analytics.biggestClimber.acronym}
                      size={28}
                    />
                    <div className="trends-kpi-text">
                      <span className="team-name display-caps">
                        {analytics.biggestClimber.schoolName}
                      </span>
                      <span className="trends-kpi-sub tabular">
                        Up from 1500 baseline ({analytics.biggestClimber.overall})
                      </span>
                    </div>
                    <span className="trends-kpi-stat tabular text-win">
                      +{Math.round(analytics.biggestClimber.elo - 1500)}
                    </span>
                  </div>
                </button>
              )}
            </div>

            {/* Row 1: Balanced Stock Up & Stock Down */}
            <div className="trends-grid">
              <section className="card trends-panel">
                <div className="card-rule-header trends-panel-head">
                  <h3 className="trends-panel-title">
                    <TrendingUp size={15} className="text-win" /> STOCK UP · LATEST GAME
                  </h3>
                  <span className="trends-panel-sub">Biggest statement wins vs. expectations</span>
                </div>

                {analytics.risers.length === 0 ? (
                  <div className="empty-state">No recent Elo risers in Class {activeClass}.</div>
                ) : (
                  <div className="trends-list">
                    {analytics.risers.map((team) => {
                      const lastGame = describeLastGame(team);
                      return (
                        <div
                          key={team.teamPath}
                          className="trends-row"
                          onClick={() => onOpenTeam(team.teamPath)}
                        >
                          <div className="trends-row-left">
                            <span className="trends-rk tabular">#{team.consensusClassRank}</span>
                            <TeamLogo
                              src={team.mascotUrl}
                              name={team.schoolName}
                              acronym={team.acronym}
                              size={26}
                            />
                            <div className="trends-row-info">
                              <div className="trends-row-title">
                                <span className="team-name display-caps">{team.schoolName}</span>
                                <span className="trends-rec tabular">{team.overall}</span>
                              </div>
                              {lastGame && (
                                <div className="trends-row-sub">
                                  {lastGame.text}
                                  {lastGame.isPlayoff && (
                                    <span className="trends-mini-tag">PLAYOFF</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="trends-row-right tabular">
                            <span className="trends-delta is-up">
                              +{team.lastEloDelta.toFixed(1)}
                            </span>
                            <span className="trends-delta-sub">Elo pts</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="card trends-panel">
                <div className="card-rule-header trends-panel-head">
                  <h3 className="trends-panel-title">
                    <TrendingDown size={15} className="text-loss" /> STOCK DOWN · LATEST GAME
                  </h3>
                  <span className="trends-panel-sub">Toughest setbacks vs. expectations</span>
                </div>

                {analytics.fallers.length === 0 ? (
                  <div className="empty-state">No recent Elo fallers in Class {activeClass}.</div>
                ) : (
                  <div className="trends-list">
                    {analytics.fallers.map((team) => {
                      const lastGame = describeLastGame(team);
                      return (
                        <div
                          key={team.teamPath}
                          className="trends-row"
                          onClick={() => onOpenTeam(team.teamPath)}
                        >
                          <div className="trends-row-left">
                            <span className="trends-rk tabular">#{team.consensusClassRank}</span>
                            <TeamLogo
                              src={team.mascotUrl}
                              name={team.schoolName}
                              acronym={team.acronym}
                              size={26}
                            />
                            <div className="trends-row-info">
                              <div className="trends-row-title">
                                <span className="team-name display-caps">{team.schoolName}</span>
                                <span className="trends-rec tabular">{team.overall}</span>
                              </div>
                              {lastGame && (
                                <div className="trends-row-sub">
                                  {lastGame.text}
                                  {lastGame.isPlayoff && (
                                    <span className="trends-mini-tag">PLAYOFF</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="trends-row-right tabular">
                            <span className="trends-delta is-down">
                              {team.lastEloDelta.toFixed(1)}
                            </span>
                            <span className="trends-delta-sub">Elo pts</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Row 2: Weekly Slate (Live) OR Season Rewind (Offseason Fallback) */}
            <div className="slate-section">
              <div className="slate-section-bar">
                <h3 className="slate-section-title display-caps">
                  {analytics.isLiveSlate ? (
                    <>
                      <Target size={15} className="text-win" /> WEEKLY SLATE · LOCKS &amp; UPSET
                      WATCHES
                    </>
                  ) : (
                    <>
                      <History size={15} /> {seasonYear} SEASON REWIND · TOP LOCKS &amp; CLOSEST
                      CALLS
                    </>
                  )}
                </h3>
                <span className="slate-section-meta">
                  {analytics.isLiveSlate
                    ? 'Next 7 days · Damped SRS spreads & Dynamic Elo odds · Click any row to compare'
                    : 'No upcoming games in next 7 days · Pregame Elo odds & SRS spreads vs. final results · Click to compare'}
                </span>
              </div>

              <div className="trends-grid">
                {/* Left: Locks / Biggest Favorites */}
                <section className="card trends-panel">
                  <div className="card-rule-header trends-panel-head">
                    <h3 className="trends-panel-title">
                      <Target size={15} className="text-win" />{' '}
                      {analytics.isLiveSlate
                        ? 'LOCKS · BIGGEST FAVORITES'
                        : `TOP LOCKS OF ${seasonYear}`}
                    </h3>
                    <span className="trends-panel-sub">
                      {analytics.isLiveSlate
                        ? '≥85% Elo win prob & ≥17 pt SRS spread'
                        : 'Highest pregame Elo win probability'}
                    </span>
                  </div>

                  {analytics.slateLocks.length === 0 ? (
                    <div className="empty-state">
                      No qualifying Class {activeClass} locks found.
                    </div>
                  ) : (
                    <div className="trends-list">
                      {analytics.slateLocks.map((g) => (
                        <div
                          key={g.contestId}
                          className="trends-row trends-row-slate"
                          onClick={() =>
                            onCompareMatchup(g.favorite.teamPath, g.underdog.teamPath)
                          }
                        >
                          <div className="trends-upset-main">
                            <div className="trends-upset-meta">
                              <span className="slate-prob-pill is-lock tabular">
                                {g.favoriteWinProb.toFixed(0)}% WIN PROB
                              </span>
                              <span className="slate-spread-tag tabular">
                                {g.favorite.schoolName.toUpperCase()} -{g.projectedMargin.toFixed(1)}
                              </span>
                              <span className="trends-upset-date">{formatShortDate(g.date)}</span>
                              {g.isPlayoff && <span className="trends-mini-tag">PLAYOFF</span>}
                            </div>
                            <div className="trends-upset-matchup">
                              <span className="team-name display-caps">
                                {g.favorite.schoolName}
                              </span>
                              <span className="trends-upset-over">vs.</span>
                              <span className="trends-upset-loser display-caps">
                                {g.underdog.schoolName}
                              </span>
                            </div>
                          </div>

                          <div className="slate-row-right tabular">
                            {!analytics.isLiveSlate && (
                              <div className="slate-final-wrap">
                                <span
                                  className={`slate-final-score ${
                                    g.favoriteWon ? 'text-win' : 'text-loss'
                                  }`}
                                >
                                  {g.favorite.score}–{g.underdog.score}
                                </span>
                                <span className="trends-delta-sub">
                                  {g.favoriteWon ? 'FINAL · HELD' : 'FINAL · UPSET'}
                                </span>
                              </div>
                            )}
                            <span className="icon-action-btn" title="Compare matchup">
                              <Scale size={13} />
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Right: Upset Watch / Closest Calls */}
                <section className="card trends-panel">
                  <div className="card-rule-header trends-panel-head">
                    <h3 className="trends-panel-title">
                      <AlertTriangle size={15} className="text-gold" />{' '}
                      {analytics.isLiveSlate
                        ? 'UPSET WATCH · CLOSEST CALLS'
                        : `CLOSEST CALLS OF ${seasonYear}`}
                    </h3>
                    <span className="trends-panel-sub">
                      {analytics.isLiveSlate
                        ? 'Top-10 matchups · ≤7.5 pt spread or ≥32% upset odds'
                        : 'Tightest pregame projected coin-flips'}
                    </span>
                  </div>

                  {analytics.slateClosest.length === 0 ? (
                    <div className="empty-state">
                      No qualifying Class {activeClass} close calls found.
                    </div>
                  ) : (
                    <div className="trends-list">
                      {analytics.slateClosest.map((g) => (
                        <div
                          key={g.contestId}
                          className="trends-row trends-row-slate"
                          onClick={() =>
                            onCompareMatchup(g.favorite.teamPath, g.underdog.teamPath)
                          }
                        >
                          <div className="trends-upset-main">
                            <div className="trends-upset-meta">
                              <span className="slate-prob-pill is-watch tabular">
                                {g.underdogWinProb.toFixed(0)}% UPSET ODDS
                              </span>
                              <span className="slate-spread-tag tabular">
                                {g.favorite.schoolName.toUpperCase()} -{g.projectedMargin.toFixed(1)}
                              </span>
                              <span className="trends-upset-date">{formatShortDate(g.date)}</span>
                              {g.isPlayoff && <span className="trends-mini-tag">PLAYOFF</span>}
                            </div>
                            <div className="trends-upset-matchup">
                              <span className="team-name display-caps">
                                {g.favorite.schoolName}
                              </span>
                              <span className="trends-upset-over">vs.</span>
                              <span className="trends-upset-loser display-caps">
                                {g.underdog.schoolName}
                              </span>
                            </div>
                          </div>

                          <div className="slate-row-right tabular">
                            {!analytics.isLiveSlate && (
                              <div className="slate-final-wrap">
                                <span
                                  className={`slate-final-score ${
                                    g.favoriteWon ? '' : 'text-gold'
                                  }`}
                                >
                                  {g.favorite.score}–{g.underdog.score}
                                </span>
                                <span className="trends-delta-sub">
                                  {g.favoriteWon ? 'FINAL · FAV WON' : 'FINAL · DOG WON'}
                                </span>
                              </div>
                            )}
                            <span className="icon-action-btn" title="Compare matchup">
                              <Scale size={13} />
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Row 3: Model Disagreements & Biggest Upsets */}
            <div className="trends-grid">
              <section className="card trends-panel">
                <div className="card-rule-header trends-panel-head">
                  <h3 className="trends-panel-title">
                    <Split size={15} /> MOST DEBATED TEAMS
                  </h3>
                  <span className="trends-panel-sub">Where the 4 indexes disagree most</span>
                </div>

                {analytics.debated.length === 0 ? (
                  <div className="empty-state">
                    All 4 indexes are closely aligned in Class {activeClass}.
                  </div>
                ) : (
                  <div className="trends-list">
                    {analytics.debated.map(({ team, split }) => (
                      <div
                        key={team.teamPath}
                        className="trends-row trends-row-split"
                        onClick={() => onOpenTeam(team.teamPath)}
                      >
                        <div className="trends-split-top">
                          <div className="trends-row-left">
                            <span className="trends-rk tabular">#{team.consensusClassRank}</span>
                            <TeamLogo
                              src={team.mascotUrl}
                              name={team.schoolName}
                              acronym={team.acronym}
                              size={26}
                            />
                            <div className="trends-row-info">
                              <div className="trends-row-title">
                                <span className="team-name display-caps">{team.schoolName}</span>
                                <span className="trends-rec tabular">{team.overall}</span>
                              </div>
                              <div className="trends-row-sub">{split.note}</div>
                            </div>
                          </div>
                          <span className="trends-spread-badge tabular">
                            ±{split.spread} spots
                          </span>
                        </div>

                        <div className="trends-split-pills tabular">
                          {split.models.map((m) => (
                            <span
                              key={m.key}
                              className={`trends-model-pill ${
                                m.key === split.best.key
                                  ? 'is-best'
                                  : m.key === split.worst.key
                                  ? 'is-worst'
                                  : ''
                              }`}
                            >
                              {m.key} <strong>#{m.rank}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card trends-panel">
                <div className="card-rule-header trends-panel-head">
                  <h3 className="trends-panel-title">
                    <Zap size={15} className="text-gold" /> BIGGEST UPSETS · CLASS {activeClass}
                  </h3>
                  <span className="trends-panel-sub">Underdogs who beat the longest odds</span>
                </div>

                {analytics.upsets.length === 0 ? (
                  <div className="empty-state">
                    No major Elo upsets recorded yet for Class {activeClass}.
                  </div>
                ) : (
                  <div className="trends-list">
                    {analytics.upsets.map((u) => (
                      <div
                        key={u.contestId}
                        className="trends-row trends-row-upset"
                        onClick={() => onOpenTeam(u.winner.teamPath)}
                      >
                        <div className="trends-upset-main">
                          <div className="trends-upset-meta">
                            <span className="trends-upset-prob tabular">
                              GIVEN {u.winnerWinProb.toFixed(0)}% CHANCE TO WIN
                            </span>
                            <span className="trends-upset-date">{formatShortDate(u.date)}</span>
                            {u.isPlayoff && <span className="trends-mini-tag">PLAYOFF</span>}
                          </div>
                          <div className="trends-upset-matchup">
                            <span className="team-name display-caps">{u.winner.schoolName}</span>
                            {u.winner.className && (
                              <span className="class-tag">{u.winner.className}</span>
                            )}
                            <span className="trends-upset-score tabular">
                              {u.winner.score}–{u.loser.score}
                            </span>
                            <span className="trends-upset-over">def.</span>
                            <span className="trends-upset-loser display-caps">
                              {u.loser.schoolName}
                            </span>
                            {u.loser.className && u.loser.className !== u.winner.className && (
                              <span className="class-tag">{u.loser.className}</span>
                            )}
                          </div>
                        </div>

                        <div className="trends-upset-right" onClick={(e) => e.stopPropagation()}>
                          <div className="trends-row-right tabular">
                            <span className="trends-delta is-up">+{u.eloSwing.toFixed(1)}</span>
                            <span className="trends-delta-sub">Elo pts</span>
                          </div>
                          <button
                            type="button"
                            className="icon-action-btn"
                            title="Compare matchup"
                            onClick={() => onCompareMatchup(u.winner.teamPath, u.loser.teamPath)}
                          >
                            <Scale size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
