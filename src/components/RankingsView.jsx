import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  Scale,
  Calendar,
  TrendingUp,
  TrendingDown,
  Minus,
  X,
  Clock,
  SlidersHorizontal,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { fetchPowerRatings } from '../lib/api.js';
import TeamLogo from './TeamLogo.jsx';

const CLASS_FILTERS = [
  { id: '11-MAN', label: 'All 11-Man' },
  { id: '6A', label: 'Class 6A' },
  { id: '5A', label: 'Class 5A' },
  { id: '4A', label: 'Class 4A' },
  { id: '3A', label: 'Class 3A' },
  { id: '8-MAN', label: 'All 8-Man' },
  { id: '2A', label: 'Class 2A' },
  { id: '1A', label: 'Class 1A' },
];

const RATING_MODELS = [
  {
    id: 'consensus',
    label: 'Consensus',
    desc: 'Composite rank averaging each team’s Damped SRS, Colley Matrix, and Dynamic Elo ranks — with MaxPreps alongside for comparison.',
  },
  {
    id: 'maxpreps',
    label: 'MaxPreps',
    desc: 'Official MaxPreps computer rating & strength of schedule (full season snapshot).',
  },
  {
    id: 'srs',
    label: 'Damped SRS',
    desc: 'Points above Idaho pool average (margin capped ±24, 2.0 pt home-field, 2.5-game ridge prior for mid-season stability).',
  },
  {
    id: 'colley',
    label: 'Colley Matrix',
    desc: 'Pure Win/Loss + Strength of Schedule (ignores margin of victory; built-in 0.500 Bayesian prior works from Week 1).',
  },
  {
    id: 'elo',
    label: 'Dynamic Elo',
    desc: 'Chronological week-by-week Elo (starts at 1500, MOV-adjusted, playoff-weighted) — powers win probabilities.',
  },
];

function MovementBadge({ movement }) {
  const num = Number(movement || 0);
  if (num > 0) {
    return (
      <span className="move-badge move-up" title={`Up ${num}`}>
        <TrendingUp size={13} /> +{num}
      </span>
    );
  }
  if (num < 0) {
    return (
      <span className="move-badge move-down" title={`Down ${Math.abs(num)}`}>
        <TrendingDown size={13} /> {num}
      </span>
    );
  }
  return (
    <span className="move-badge move-flat" title="No change">
      <Minus size={12} />
    </span>
  );
}

function getPoolForClass(selectedClass) {
  return ['8-MAN', '2A', '1A'].includes(selectedClass) ? '8-man' : '11-man';
}

export default function RankingsView({
  rankingsData,
  season = '26-27',
  refreshNonce = 0,
  selectedClass,
  onSelectClass,
  onOpenTeam,
  onCompareTeam,
}) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('rank');
  const [sortDir, setSortDir] = useState('asc');

  const [model, setModel] = useState('consensus');
  const [asOfWeek, setAsOfWeek] = useState('FINAL');
  const [powerData, setPowerData] = useState(null);
  const [powerLoading, setPowerLoading] = useState(false);
  const [powerError, setPowerError] = useState(null);

  const pool = getPoolForClass(selectedClass);
  const isCustomModel = model !== 'maxpreps';
  const isConsensus = model === 'consensus';
  const isSpecificClass = ['6A', '5A', '4A', '3A', '2A', '1A'].includes(selectedClass);

  // Reset week selector when switching pools or seasons
  useEffect(() => {
    setAsOfWeek('FINAL');
  }, [pool, season]);

  // Fetch power ratings when a custom model is selected
  useEffect(() => {
    if (!isCustomModel) return;
    let cancelled = false;
    setPowerLoading(true);
    setPowerError(null);

    fetchPowerRatings({
      season,
      pool,
      asOfWeek: asOfWeek === 'FINAL' ? '' : asOfWeek,
      refresh: refreshNonce > 0,
    })
      .then((res) => {
        if (!cancelled) setPowerData(res);
      })
      .catch((err) => {
        if (!cancelled) setPowerError(err.message);
      })
      .finally(() => {
        if (!cancelled) setPowerLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isCustomModel, season, pool, asOfWeek, refreshNonce]);

  const baseTeams = rankingsData?.teams || [];

  const countsByFilter = useMemo(() => {
    const map = {
      '11-MAN': baseTeams.filter((t) => t.teamSize === 11).length,
      '8-MAN': baseTeams.filter((t) => t.teamSize === 8).length,
    };
    for (const cls of ['6A', '5A', '4A', '3A', '2A', '1A']) {
      map[cls] = baseTeams.filter((t) => t.className === cls).length;
    }
    return map;
  }, [baseTeams]);

  const activeTeamsSource = useMemo(() => {
    if (isCustomModel && powerData && powerData.pool === pool) {
      return powerData.teams || [];
    }
    return baseTeams;
  }, [isCustomModel, powerData, pool, baseTeams]);

  function getModelRank(team) {
    if (model === 'maxpreps') {
      return isSpecificClass ? team.classRank : team.stateRank;
    }
    if (model === 'consensus') {
      return isSpecificClass ? team.consensusClassRank : team.consensusRank;
    }
    if (model === 'srs') {
      return isSpecificClass ? team.srsClassRank : team.srsRank;
    }
    if (model === 'colley') {
      return isSpecificClass ? team.colleyClassRank : team.colleyRank;
    }
    if (model === 'elo') {
      return isSpecificClass ? team.eloClassRank : team.eloRank;
    }
    return team.stateRank;
  }

  function getMetricRank(team, metric) {
    if (metric === 'srs') return isSpecificClass ? team.srsClassRank : team.srsRank;
    if (metric === 'colley') return isSpecificClass ? team.colleyClassRank : team.colleyRank;
    if (metric === 'elo') return isSpecificClass ? team.eloClassRank : team.eloRank;
    if (metric === 'maxpreps') return isSpecificClass ? team.classRank : team.stateRank;
    return null;
  }

  function getConsensusAvg(team) {
    return isSpecificClass ? (team.consensusClassAvg ?? team.consensusAvg) : team.consensusAvg;
  }

  const filteredTeams = useMemo(() => {
    let list = activeTeamsSource;
    if (selectedClass === '11-MAN') {
      list = list.filter((t) => t.teamSize === 11);
    } else if (selectedClass === '8-MAN') {
      list = list.filter((t) => t.teamSize === 8);
    } else if (isSpecificClass) {
      list = list.filter((t) => t.className === selectedClass);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.schoolName.toLowerCase().includes(q) ||
          t.schoolFormattedName.toLowerCase().includes(q) ||
          (t.acronym && t.acronym.toLowerCase().includes(q))
      );
    }

    const parseWinPct = (rec) => {
      const [w, l] = String(rec || '0-0')
        .split('-')
        .map(Number);
      const total = (w || 0) + (l || 0);
      return total ? w / total : 0;
    };

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'rank') {
        cmp = (getModelRank(a) ?? 999) - (getModelRank(b) ?? 999);
      } else if (sortBy === 'avg') {
        cmp = (getConsensusAvg(a) ?? 999) - (getConsensusAvg(b) ?? 999);
      } else if (sortBy === 'rating') {
        cmp = (a.rating ?? 0) - (b.rating ?? 0);
      } else if (sortBy === 'mpRank') {
        cmp = (getMetricRank(a, 'maxpreps') ?? 999) - (getMetricRank(b, 'maxpreps') ?? 999);
      } else if (sortBy === 'strength') {
        cmp = (a.strength ?? 0) - (b.strength ?? 0);
      } else if (sortBy === 'srs') {
        cmp = (a.srs ?? -999) - (b.srs ?? -999);
      } else if (sortBy === 'srsRank') {
        cmp = (getMetricRank(a, 'srs') ?? 999) - (getMetricRank(b, 'srs') ?? 999);
      } else if (sortBy === 'colley') {
        cmp = (a.colley ?? 0) - (b.colley ?? 0);
      } else if (sortBy === 'colleyRank') {
        cmp = (getMetricRank(a, 'colley') ?? 999) - (getMetricRank(b, 'colley') ?? 999);
      } else if (sortBy === 'elo') {
        cmp = (a.elo ?? 0) - (b.elo ?? 0);
      } else if (sortBy === 'eloRank') {
        cmp = (getMetricRank(a, 'elo') ?? 999) - (getMetricRank(b, 'elo') ?? 999);
      } else if (sortBy === 'record') {
        const recA = isCustomModel ? a.asOfRecord : a.overall;
        const recB = isCustomModel ? b.asOfRecord : b.overall;
        cmp = parseWinPct(recA) - parseWinPct(recB);
      } else if (sortBy === 'team') {
        cmp = a.schoolName.localeCompare(b.schoolName);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [activeTeamsSource, selectedClass, isSpecificClass, search, sortBy, sortDir, model, isCustomModel]);

  function handleSort(col) {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      const ascCols = new Set(['rank', 'avg', 'team', 'srsRank', 'colleyRank', 'eloRank', 'mpRank']);
      setSortDir(ascCols.has(col) ? 'asc' : 'desc');
    }
  }

  function handleSelectModel(nextModel) {
    setModel(nextModel);
    setSortBy('rank');
    setSortDir('asc');
    if (nextModel === 'maxpreps') {
      setAsOfWeek('FINAL');
    }
  }

  function SortIcon({ col }) {
    if (sortBy !== col) return <ArrowUpDown size={13} className="sort-icon muted" />;
    return sortDir === 'asc' ? (
      <ChevronUp size={14} className="sort-icon active" />
    ) : (
      <ChevronDown size={14} className="sort-icon active" />
    );
  }

  const activeModelMeta = RATING_MODELS.find((m) => m.id === model);
  const showCustomColumns = isCustomModel && powerData && powerData.pool === pool;

  return (
    <div className="view-section">
      {/* Class Filter + Search + Model Switcher Card */}
      <div className="filter-card">
        <div className="filter-strip-header">
          <div className="pill-scroll" role="tablist" aria-label="Filter by Idaho classification">
            {CLASS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={selectedClass === f.id}
                className={`filter-pill ${selectedClass === f.id ? 'is-active' : ''}`}
                onClick={() => onSelectClass(f.id)}
              >
                <span>{f.label}</span>
                <span className="pill-count">{countsByFilter[f.id] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="search-box">
            <Search size={16} className="search-box-icon" />
            <input
              type="text"
              placeholder="Search school or city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Clear">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Ranking System & In-Season Time Machine Row */}
        <div className="model-toolbar">
          <div className="model-toolbar-left">
            <span className="model-toolbar-label">
              <SlidersHorizontal size={13} /> MODEL
            </span>
            <div className="pill-scroll">
              {RATING_MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`model-pill ${model === m.id ? 'is-active' : ''}`}
                  onClick={() => handleSelectModel(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {isCustomModel && (
            <div className="time-machine-control">
              <Clock size={14} className="tm-icon" />
              <label htmlFor="as-of-week-select" className="tm-label">
                As of:
              </label>
              <select
                id="as-of-week-select"
                className="tm-select"
                value={asOfWeek}
                onChange={(e) => setAsOfWeek(e.target.value)}
                disabled={powerLoading}
              >
                <option value="FINAL">Full Season (Final)</option>
                {(powerData?.weeks || []).map((w) => (
                  <option key={w.weekKey} value={w.weekKey}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="model-desc-strip">
          <span>{activeModelMeta?.desc}</span>
          {showCustomColumns && (
            <span className="model-meta-tag">
              {powerData.isTimeMachine ? `Time Machine · ${powerData.asOfWeekLabel}` : `${pool.toUpperCase()} Pool`}
              {' · '}
              {powerData.gamesAnalyzed} completed games
            </span>
          )}
        </div>
      </div>

      {/* Custom model loading / error */}
      {isCustomModel && powerLoading && !showCustomColumns ? (
        <div className="card loading-panel">
          <Loader2 size={26} className="spin" />
          <div>
            <div className="loading-title">
              Computing Consensus, Damped SRS, Colley Matrix &amp; Dynamic Elo ({pool})...
            </div>
            <div className="loading-sub">
              First run loads {pool === '8-man' ? '45' : '88'} team schedules and caches them locally (~5s). Switching weeks or models is instant afterward.
            </div>
          </div>
        </div>
      ) : isCustomModel && powerError ? (
        <div className="card error-panel">
          <AlertCircle size={22} />
          <div>
            <strong>Could not compute custom ratings</strong>
            <p>{powerError}</p>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className={`card table-card desktop-only ${powerLoading ? 'is-dimmed' : ''}`}>
            <div className="table-scroll">
              <table className="rankings-table">
                <thead>
                  <tr>
                    <th className="col-rank" onClick={() => handleSort('rank')}>
                      <span>{isSpecificClass ? `${selectedClass} Rk` : 'Rank'}</span>
                      <SortIcon col="rank" />
                    </th>
                    <th className="col-team" onClick={() => handleSort('team')}>
                      <span>Team</span>
                      <SortIcon col="team" />
                    </th>
                    <th className="col-class">Class</th>
                    <th className="col-num" onClick={() => handleSort('record')}>
                      <span>{showCustomColumns && powerData.isTimeMachine ? 'Rec (As Of)' : 'Record'}</span>
                      <SortIcon col="record" />
                    </th>

                    {showCustomColumns && isConsensus ? (
                      <>
                        <th className="col-num col-highlight" onClick={() => handleSort('avg')}>
                          <span>Avg Rk</span>
                          <SortIcon col="avg" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('srsRank')}>
                          <span>SRS Rk</span>
                          <SortIcon col="srsRank" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('colleyRank')}>
                          <span>Colley Rk</span>
                          <SortIcon col="colleyRank" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('eloRank')}>
                          <span>Elo Rk</span>
                          <SortIcon col="eloRank" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('mpRank')}>
                          <span>{powerData.isTimeMachine ? 'MP (Final)' : 'MaxPreps Rk'}</span>
                          <SortIcon col="mpRank" />
                        </th>
                      </>
                    ) : showCustomColumns ? (
                      <>
                        <th
                          className={`col-num ${model === 'srs' ? 'col-highlight' : ''}`}
                          onClick={() => handleSort('srs')}
                        >
                          <span>SRS</span>
                          <SortIcon col="srs" />
                        </th>
                        <th
                          className={`col-num ${model === 'colley' ? 'col-highlight' : ''}`}
                          onClick={() => handleSort('colley')}
                        >
                          <span>Colley</span>
                          <SortIcon col="colley" />
                        </th>
                        <th
                          className={`col-num ${model === 'elo' ? 'col-highlight' : ''}`}
                          onClick={() => handleSort('elo')}
                        >
                          <span>Elo</span>
                          <SortIcon col="elo" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('rating')}>
                          <span>{powerData.isTimeMachine ? 'MP (Final)' : 'MaxPreps'}</span>
                          <SortIcon col="rating" />
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="col-num" onClick={() => handleSort('rating')}>
                          <span>Rating</span>
                          <SortIcon col="rating" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('strength')}>
                          <span>Strength</span>
                          <SortIcon col="strength" />
                        </th>
                        <th className="col-move">Move</th>
                      </>
                    )}

                    <th className="col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTeams.length === 0 ? (
                    <tr>
                      <td colSpan={showCustomColumns && isConsensus ? 10 : showCustomColumns ? 9 : 8} className="empty-cell">
                        No Idaho teams match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTeams.map((team) => {
                      const displayRank = getModelRank(team);
                      const rec = showCustomColumns ? team.asOfRecord : team.overall;
                      const avgRk = getConsensusAvg(team);
                      const srsRk = getMetricRank(team, 'srs');
                      const colleyRk = getMetricRank(team, 'colley');
                      const eloRk = getMetricRank(team, 'elo');
                      const mpRk = getMetricRank(team, 'maxpreps');

                      return (
                        <tr
                          key={team.teamPath}
                          className="ranking-row"
                          onClick={() => onOpenTeam(team.teamPath)}
                        >
                          <td className="col-rank">
                            <span className={`rank-num ${displayRank <= 3 ? `top-${displayRank}` : ''}`}>
                              {displayRank ?? '—'}
                            </span>
                          </td>
                          <td className="col-team">
                            <div className="team-cell">
                              <TeamLogo
                                src={team.mascotUrl}
                                name={team.schoolName}
                                acronym={team.acronym}
                                size={34}
                              />
                              <div className="team-cell-text">
                                <span className="team-name">{team.schoolName}</span>
                                <span className="team-sub">
                                  {team.schoolFormattedName}
                                  {isSpecificClass && showCustomColumns && team.consensusRank
                                    ? ` · #${team.consensusRank} ${pool === '8-man' ? '8-Man' : '11-Man'}`
                                    : isSpecificClass && team.stateRank
                                    ? ` · #${team.stateRank} State`
                                    : ''}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="col-class">
                            {team.className ? (
                              <span className={`class-badge class-${team.className.toLowerCase()}`}>
                                {team.className}
                                {!isSpecificClass && !showCustomColumns && team.classRank
                                  ? ` #${team.classRank}`
                                  : ''}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="col-num tabular bold">{rec}</td>

                          {showCustomColumns && isConsensus ? (
                            <>
                              <td className="col-num tabular col-highlight">
                                <span className="rating-pill">{avgRk != null ? avgRk.toFixed(2) : '—'}</span>
                              </td>
                              <td className="col-num tabular">
                                <div className="metric-rank-cell">
                                  <span className="metric-rank-num">#{srsRk ?? '—'}</span>
                                  <span className="metric-rank-sub">
                                    {team.srs > 0 ? `+${team.srs.toFixed(1)}` : team.srs.toFixed(1)}
                                  </span>
                                </div>
                              </td>
                              <td className="col-num tabular">
                                <div className="metric-rank-cell">
                                  <span className="metric-rank-num">#{colleyRk ?? '—'}</span>
                                  <span className="metric-rank-sub">{team.colley.toFixed(3)}</span>
                                </div>
                              </td>
                              <td className="col-num tabular">
                                <div className="metric-rank-cell">
                                  <span className="metric-rank-num">#{eloRk ?? '—'}</span>
                                  <span className="metric-rank-sub">{Math.round(team.elo)}</span>
                                </div>
                              </td>
                              <td className="col-num tabular">
                                <div className="metric-rank-cell muted">
                                  <span className="metric-rank-num">#{mpRk ?? '—'}</span>
                                  <span className="metric-rank-sub">{team.rating.toFixed(1)}</span>
                                </div>
                              </td>
                            </>
                          ) : showCustomColumns ? (
                            <>
                              <td className={`col-num tabular ${model === 'srs' ? 'col-highlight' : ''}`}>
                                <span className={model === 'srs' ? 'rating-pill' : ''}>
                                  {team.srs > 0 ? `+${team.srs.toFixed(1)}` : team.srs.toFixed(1)}
                                </span>
                                <span className="metric-inline-rk">#{srsRk}</span>
                              </td>
                              <td className={`col-num tabular ${model === 'colley' ? 'col-highlight' : ''}`}>
                                <span className={model === 'colley' ? 'rating-pill' : ''}>
                                  {team.colley.toFixed(3)}
                                </span>
                                <span className="metric-inline-rk">#{colleyRk}</span>
                              </td>
                              <td className={`col-num tabular ${model === 'elo' ? 'col-highlight' : ''}`}>
                                <span className={model === 'elo' ? 'rating-pill' : ''}>
                                  {Math.round(team.elo)}
                                </span>
                                <span className="metric-inline-rk">#{eloRk}</span>
                              </td>
                              <td className="col-num tabular muted">
                                #{mpRk ?? '—'} ({team.rating.toFixed(1)})
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="col-num tabular">
                                <span className="rating-pill">{team.rating.toFixed(2)}</span>
                              </td>
                              <td className="col-num tabular muted">{team.strength.toFixed(2)}</td>
                              <td className="col-move">
                                <MovementBadge movement={team.movement} />
                              </td>
                            </>
                          )}

                          <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="icon-action-btn"
                                title="View schedule"
                                onClick={() => onOpenTeam(team.teamPath)}
                              >
                                <Calendar size={15} />
                                <span>Schedule</span>
                              </button>
                              <button
                                type="button"
                                className="icon-action-btn secondary"
                                title="Compare matchup"
                                onClick={() => onCompareTeam(team.teamPath)}
                              >
                                <Scale size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className={`mobile-only mobile-rank-list ${powerLoading ? 'is-dimmed' : ''}`}>
            {filteredTeams.length === 0 ? (
              <div className="card empty-state">No Idaho teams match your filter.</div>
            ) : (
              filteredTeams.map((team) => {
                const displayRank = getModelRank(team);
                const rec = showCustomColumns ? team.asOfRecord : team.overall;
                const avgRk = getConsensusAvg(team);
                const srsRk = getMetricRank(team, 'srs');
                const colleyRk = getMetricRank(team, 'colley');
                const eloRk = getMetricRank(team, 'elo');
                const mpRk = getMetricRank(team, 'maxpreps');

                return (
                  <div
                    key={team.teamPath}
                    className="card mobile-rank-card"
                    onClick={() => onOpenTeam(team.teamPath)}
                  >
                    <div className="mobile-rank-left">
                      <span className={`rank-num ${displayRank <= 3 ? `top-${displayRank}` : ''}`}>
                        {displayRank ?? '—'}
                      </span>
                      <TeamLogo
                        src={team.mascotUrl}
                        name={team.schoolName}
                        acronym={team.acronym}
                        size={38}
                      />
                      <div className="mobile-rank-info">
                        <div className="mobile-rank-title">
                          <span className="team-name">{team.schoolName}</span>
                          {team.className && (
                            <span className={`class-badge class-${team.className.toLowerCase()}`}>
                              {team.className}
                            </span>
                          )}
                          <span className="bold tabular mobile-rec-inline">{rec}</span>
                        </div>
                        <div className="mobile-rank-sub">
                          {showCustomColumns && isConsensus ? (
                            <>
                              <span className="tabular bold">Avg {avgRk != null ? avgRk.toFixed(1) : '—'}</span>
                              <span>·</span>
                              <span className="tabular">SRS #{srsRk}</span>
                              <span>·</span>
                              <span className="tabular">Col #{colleyRk}</span>
                              <span>·</span>
                              <span className="tabular">Elo #{eloRk}</span>
                              <span>·</span>
                              <span className="tabular">MP #{mpRk ?? '—'}</span>
                            </>
                          ) : showCustomColumns ? (
                            <>
                              <span className="tabular">
                                SRS {team.srs > 0 ? `+${team.srs.toFixed(1)}` : team.srs.toFixed(1)}
                              </span>
                              <span>·</span>
                              <span className="tabular">Col {team.colley.toFixed(3)}</span>
                              <span>·</span>
                              <span className="tabular">Elo {Math.round(team.elo)}</span>
                            </>
                          ) : (
                            <>
                              <span className="tabular">Rtg {team.rating.toFixed(1)}</span>
                              <span>·</span>
                              <span className="tabular">SOS {team.strength.toFixed(1)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mobile-rank-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="icon-action-btn secondary"
                        title="Compare matchup"
                        onClick={() => onCompareTeam(team.teamPath)}
                      >
                        <Scale size={16} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
