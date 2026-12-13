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
      };
    }

    const withGames = classTeams.filter((t) => (t.asOfGamesPlayed || 0) >= 3);

    const risers = [...classTeams]
      .filter((t) => (t.lastEloDelta || 0) > 0)
      .sort((a, b) => b.lastEloDelta - a.lastEloDelta)
      .slice(0, 5);

    const fallers = [...classTeams]
      .filter((t) => (t.lastEloDelta || 0) < 0)
      .sort((a, b) => a.lastEloDelta - b.lastEloDelta)
      .slice(0, 5);

    const debated = classTeams
      .map((team) => ({ team, split: describeModelSplit(team) }))
      .filter((x) => x.split && x.split.spread > 0)
      .sort((a, b) => {
        if (b.split.spread !== a.split.spread) return b.split.spread - a.split.spread;
        return (a.team.consensusClassRank ?? 99) - (b.team.consensusClassRank ?? 99);
      })
      .slice(0, 5);

    const upsets = (powerData?.upsets || [])
      .filter(
        (u) =>
          u.winner?.className === activeClass || u.loser?.className === activeClass
      )
      .slice(0, 5);

    const toughestSos = [...withGames].sort((a, b) => (b.srsSos ?? -999) - (a.srsSos ?? -999))[0] || null;
    const topOffense = [...withGames].sort((a, b) => (b.asOfPpg ?? 0) - (a.asOfPpg ?? 0))[0] || null;
    const topDefense = [...withGames].sort((a, b) => (a.asOfPapg ?? 999) - (b.asOfPapg ?? 999))[0] || null;
    const biggestClimber = [...withGames].sort((a, b) => (b.elo ?? 1500) - (a.elo ?? 1500))[0] || null;

    return {
      risers,
      fallers,
      debated,
      upsets,
      toughestSos,
      topOffense,
      topDefense,
      biggestClimber,
    };
  }, [classTeams, powerData, activeClass]);

  const hasData = Boolean(powerData && powerData.pool === pool);
  const teamsAt3Plus = classTeams.filter((t) => (t.asOfGamesPlayed || 0) >= 3).length;
  const requiredReady = Math.ceil(classTeams.length * 0.5);
  const isLockedEarlySeason = hasData && classTeams.length > 0 && teamsAt3Plus < requiredReady;
  const progressPct = requiredReady > 0 ? Math.min(100, Math.round((teamsAt3Plus / requiredReady) * 100)) : 0;

  return (
    <div className="view-section trends-view">
      {/* Editorial Filter Bar */}
      <div className="filter-card">
        <div className="filter-strip-header">
          <div className="class-bar-wrap">
            <span className="bar-kicker">CLASS</span>
            <div className="segmented-strip" role="tablist" aria-label="Filter movers by Idaho classification">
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

        <div className="model-desc-strip">
          <span>
            What the numbers say about Class {activeClass}: biggest statement wins, toughest setbacks, where the 4 polls disagree, and the season&apos;s biggest upsets.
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
                  Most Debated Polls, and Biggest Upsets are backed by real sample size.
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
                    <span className="team-name display-caps">{analytics.toughestSos.schoolName}</span>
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
                    <span className="team-name display-caps">{analytics.topOffense.schoolName}</span>
                    <span className="trends-kpi-sub tabular">
                      {analytics.topOffense.pointsFor} pts in {analytics.topOffense.asOfGamesPlayed} games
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
                    <span className="team-name display-caps">{analytics.topDefense.schoolName}</span>
                    <span className="trends-kpi-sub tabular">
                      {analytics.topDefense.pointsAgainst} allowed in {analytics.topDefense.asOfGamesPlayed} games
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
                    <span className="team-name display-caps">{analytics.biggestClimber.schoolName}</span>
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

          {/* Row 1: Latest Elo Risers & Fallers */}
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
                                {lastGame.isPlayoff && <span className="trends-mini-tag">PLAYOFF</span>}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="trends-row-right tabular">
                          <span className="trends-delta is-up">+{team.lastEloDelta.toFixed(1)}</span>
                          <span className="trends-delta-sub">rating pts</span>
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
                                {lastGame.isPlayoff && <span className="trends-mini-tag">PLAYOFF</span>}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="trends-row-right tabular">
                          <span className="trends-delta is-down">{team.lastEloDelta.toFixed(1)}</span>
                          <span className="trends-delta-sub">rating pts</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Row 2: Model Disagreements & Biggest Upsets */}
          <div className="trends-grid">
            <section className="card trends-panel">
              <div className="card-rule-header trends-panel-head">
                <h3 className="trends-panel-title">
                  <Split size={15} /> MOST DEBATED TEAMS
                </h3>
                <span className="trends-panel-sub">Where the 4 polls disagree most</span>
              </div>

              {analytics.debated.length === 0 ? (
                <div className="empty-state">All 4 indexes are closely aligned in Class {activeClass}.</div>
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
                <div className="empty-state">No major Elo upsets recorded yet for Class {activeClass}.</div>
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
                          {u.winner.className && <span className="class-tag">{u.winner.className}</span>}
                          <span className="trends-upset-score tabular">
                            {u.winner.score}–{u.loser.score}
                          </span>
                          <span className="trends-upset-over">def.</span>
                          <span className="trends-upset-loser display-caps">{u.loser.schoolName}</span>
                          {u.loser.className && u.loser.className !== u.winner.className && (
                            <span className="class-tag">{u.loser.className}</span>
                          )}
                        </div>
                      </div>

                      <div className="trends-upset-right" onClick={(e) => e.stopPropagation()}>
                        <div className="trends-row-right tabular">
                          <span className="trends-delta is-up">+{u.eloSwing.toFixed(1)}</span>
                          <span className="trends-delta-sub">rating pts</span>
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
