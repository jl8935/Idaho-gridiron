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
  Loader2,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { fetchPowerRatings } from '../lib/api.js';
import TeamLogo from './TeamLogo.jsx';

const CLASS_FILTERS = [
  { id: '11-MAN', label: '11-MAN' },
  { id: '6A', label: '6A' },
  { id: '5A', label: '5A' },
  { id: '4A', label: '4A' },
  { id: '3A', label: '3A' },
  { id: '8-MAN', label: '8-MAN' },
  { id: '2A', label: '2A' },
  { id: '1A', label: '1A' },
];

const RATING_MODELS = [
  {
    id: 'consensus',
    label: 'Consensus',
    desc: 'Composite rank averaging Damped SRS, Colley Matrix, and Dynamic Elo — with MaxPreps beside it as a benchmark.',
  },
  {
    id: 'maxpreps',
    label: 'MaxPreps',
    desc: 'Official MaxPreps computer rating and strength of schedule.',
  },
  {
    id: 'srs',
    label: 'Damped SRS',
    desc: 'Points above Idaho pool average (margin capped ±24, 2.0 pt home-field, ridge-damped for mid-season stability).',
  },
  {
    id: 'colley',
    label: 'Colley Matrix',
    desc: 'Pure Win/Loss + Strength of Schedule — ignores score margins completely.',
  },
  {
    id: 'elo',
    label: 'Dynamic Elo',
    desc: 'Chronological week-by-week Elo (starts at 1500, MOV-adjusted, playoff-weighted).',
  },
];

function MovementBadge({ movement }) {
  const num = Number(movement || 0);
  if (num > 0) {
    return (
      <span className="move-badge move-up" title={`Up ${num}`}>
        <TrendingUp size={12} /> +{num}
      </span>
    );
  }
  if (num < 0) {
    return (
      <span className="move-badge move-down" title={`Down ${Math.abs(num)}`}>
        <TrendingDown size={12} /> {num}
      </span>
    );
  }
  return (
    <span className="move-badge move-flat" title="No change">
      <Minus size={11} />
    </span>
  );
}

function getPoolForClass(selectedClass) {
  return ['8-MAN', '2A', '1A'].includes(selectedClass) ? '8-man' : '11-man';
}

export default function RankingsView({
  rankingsData,
  season = '26-27',
  selectedClass,
  onSelectClass,
  onOpenTeam,
  onCompareTeam,
  onOpenFaq,
}) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('rank');
  const [sortDir, setSortDir] = useState('asc');
  const [model, setModel] = useState('consensus');

  const [powerData, setPowerData] = useState(null);
  const [powerLoading, setPowerLoading] = useState(false);
  const [powerError, setPowerError] = useState(null);

  const pool = getPoolForClass(selectedClass);
  const isCustomModel = model !== 'maxpreps';
  const isConsensus = model === 'consensus';
  const isSpecificClass = ['6A', '5A', '4A', '3A', '2A', '1A'].includes(selectedClass);

  // Always load pool power ratings so PF, PA, CONF, STREAK, and SRS/Colley/Elo are ready
  useEffect(() => {
    let cancelled = false;
    setPowerLoading(true);
    setPowerError(null);

    fetchPowerRatings({ season, pool })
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
  }, [season, pool]);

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
    if (powerData && powerData.pool === pool) {
      return powerData.teams || [];
    }
    return baseTeams;
  }, [powerData, pool, baseTeams]);

  function getModelRank(team) {
    if (model === 'maxpreps') return isSpecificClass ? team.classRank : team.stateRank;
    if (model === 'consensus') return isSpecificClass ? team.consensusClassRank : team.consensusRank;
    if (model === 'srs') return isSpecificClass ? team.srsClassRank : team.srsRank;
    if (model === 'colley') return isSpecificClass ? team.colleyClassRank : team.colleyRank;
    if (model === 'elo') return isSpecificClass ? team.eloClassRank : team.eloRank;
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
      if (sortBy === 'rank') cmp = (getModelRank(a) ?? 999) - (getModelRank(b) ?? 999);
      else if (sortBy === 'avg') cmp = (getConsensusAvg(a) ?? 999) - (getConsensusAvg(b) ?? 999);
      else if (sortBy === 'rating') cmp = (a.rating ?? 0) - (b.rating ?? 0);
      else if (sortBy === 'mpRank') cmp = (getMetricRank(a, 'maxpreps') ?? 999) - (getMetricRank(b, 'maxpreps') ?? 999);
      else if (sortBy === 'strength') cmp = (a.strength ?? 0) - (b.strength ?? 0);
      else if (sortBy === 'srs') cmp = (a.srs ?? -999) - (b.srs ?? -999);
      else if (sortBy === 'srsRank') cmp = (getMetricRank(a, 'srs') ?? 999) - (getMetricRank(b, 'srs') ?? 999);
      else if (sortBy === 'colley') cmp = (a.colley ?? 0) - (b.colley ?? 0);
      else if (sortBy === 'colleyRank') cmp = (getMetricRank(a, 'colley') ?? 999) - (getMetricRank(b, 'colley') ?? 999);
      else if (sortBy === 'elo') cmp = (a.elo ?? 0) - (b.elo ?? 0);
      else if (sortBy === 'eloRank') cmp = (getMetricRank(a, 'elo') ?? 999) - (getMetricRank(b, 'elo') ?? 999);
      else if (sortBy === 'pf') cmp = (a.pointsFor ?? 0) - (b.pointsFor ?? 0);
      else if (sortBy === 'pa') cmp = (a.pointsAgainst ?? 0) - (b.pointsAgainst ?? 0);
      else if (sortBy === 'record') cmp = parseWinPct(a.overall) - parseWinPct(b.overall);
      else if (sortBy === 'team') cmp = a.schoolName.localeCompare(b.schoolName);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [activeTeamsSource, selectedClass, isSpecificClass, search, sortBy, sortDir, model]);

  function handleSort(col) {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      const ascCols = new Set(['rank', 'avg', 'team', 'srsRank', 'colleyRank', 'eloRank', 'mpRank', 'pa']);
      setSortDir(ascCols.has(col) ? 'asc' : 'desc');
    }
  }

  function handleSelectModel(nextModel) {
    setModel(nextModel);
    setSortBy('rank');
    setSortDir('asc');
  }

  function SortIcon({ col }) {
    if (sortBy !== col) return <ArrowUpDown size={12} className="sort-icon muted" />;
    return sortDir === 'asc' ? (
      <ChevronUp size={13} className="sort-icon active" />
    ) : (
      <ChevronDown size={13} className="sort-icon active" />
    );
  }

  const activeModelMeta = RATING_MODELS.find((m) => m.id === model);
  const hasPower = Boolean(powerData && powerData.pool === pool);
  const showCustomColumns = isCustomModel && hasPower;

  return (
    <div className="view-section">
      {/* Compact Editorial Filter Bar */}
      <div className="filter-card">
        <div className="filter-strip-header">
          <div className="class-bar-wrap">
            <span className="bar-kicker">CLASS</span>
            <div className="segmented-strip" role="tablist" aria-label="Filter by Idaho classification">
              {CLASS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedClass === f.id}
                  className={`seg-btn ${selectedClass === f.id ? 'is-active' : ''}`}
                  onClick={() => onSelectClass(f.id)}
                >
                  <span>{f.label}</span>
                  <span className="seg-count">{countsByFilter[f.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="search-box">
            <Search size={15} className="search-box-icon" />
            <input
              type="text"
              placeholder="Filter school or city..."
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

        {/* Model Selector Row (Consensus First — No Time Machine) */}
        <div className="model-toolbar">
          <div className="model-toolbar-left">
            <span className="bar-kicker">INDEX</span>
            <div className="segmented-strip">
              {RATING_MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`seg-btn model-seg ${model === m.id ? 'is-active' : ''}`}
                  onClick={() => handleSelectModel(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="faq-inline-link" onClick={onOpenFaq}>
            <HelpCircle size={13} /> How indexes work
          </button>
        </div>

        <div className="model-desc-strip">
          <span>{activeModelMeta?.desc}</span>
          {hasPower && (
            <span className="model-meta-tag tabular">
              {pool.toUpperCase()} · {powerData.gamesAnalyzed} GAMES
            </span>
          )}
        </div>
      </div>

      {/* Loading / Error */}
      {isCustomModel && powerLoading && !hasPower ? (
        <div className="card loading-panel">
          <Loader2 size={22} className="spin" />
          <div>
            <div className="loading-title">Computing Idaho {pool} standings &amp; indexes...</div>
          </div>
        </div>
      ) : isCustomModel && powerError ? (
        <div className="card error-panel">
          <AlertCircle size={20} />
          <div>
            <strong>Could not compute ratings</strong>
            <p>{powerError}</p>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Standings & Rankings Table */}
          <div className={`card table-card desktop-only ${powerLoading ? 'is-dimmed' : ''}`}>
            <div className="table-scroll">
              <table className="rankings-table">
                <thead>
                  <tr>
                    <th className="col-rank" onClick={() => handleSort('rank')}>
                      <span>{isSpecificClass ? `${selectedClass} RK` : 'RK'}</span>
                      <SortIcon col="rank" />
                    </th>
                    <th className="col-team" onClick={() => handleSort('team')}>
                      <span>TEAM</span>
                      <SortIcon col="team" />
                    </th>
                    <th className="col-class">CLS</th>
                    <th className="col-num" onClick={() => handleSort('record')}>
                      <span>W-L</span>
                      <SortIcon col="record" />
                    </th>
                    {hasPower && (
                      <>
                        <th className="col-num">CONF</th>
                        <th className="col-num" onClick={() => handleSort('pf')}>
                          <span>PF</span>
                          <SortIcon col="pf" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('pa')}>
                          <span>PA</span>
                          <SortIcon col="pa" />
                        </th>
                        <th className="col-num">STK</th>
                      </>
                    )}

                    {showCustomColumns && isConsensus ? (
                      <>
                        <th className="col-num col-highlight" onClick={() => handleSort('avg')}>
                          <span>AVG</span>
                          <SortIcon col="avg" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('srsRank')}>
                          <span>SRS</span>
                          <SortIcon col="srsRank" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('colleyRank')}>
                          <span>COL</span>
                          <SortIcon col="colleyRank" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('eloRank')}>
                          <span>ELO</span>
                          <SortIcon col="eloRank" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('mpRank')}>
                          <span>MP</span>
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
                          <span>COLLEY</span>
                          <SortIcon col="colley" />
                        </th>
                        <th
                          className={`col-num ${model === 'elo' ? 'col-highlight' : ''}`}
                          onClick={() => handleSort('elo')}
                        >
                          <span>ELO</span>
                          <SortIcon col="elo" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('rating')}>
                          <span>MP</span>
                          <SortIcon col="rating" />
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="col-num col-highlight" onClick={() => handleSort('rating')}>
                          <span>RATING</span>
                          <SortIcon col="rating" />
                        </th>
                        <th className="col-num" onClick={() => handleSort('strength')}>
                          <span>SOS</span>
                          <SortIcon col="strength" />
                        </th>
                        <th className="col-move">MV</th>
                      </>
                    )}

                    <th className="col-actions"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTeams.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="empty-cell">
                        No Idaho teams match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTeams.map((team) => {
                      const displayRank = getModelRank(team);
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
                            <span className={`rank-num ${displayRank === 1 ? 'top-1' : ''}`}>
                              {displayRank ?? '—'}
                            </span>
                          </td>
                          <td className="col-team">
                            <div className="team-cell">
                              <TeamLogo
                                src={team.mascotUrl}
                                name={team.schoolName}
                                acronym={team.acronym}
                                size={26}
                              />
                              <div className="team-cell-text">
                                <span className="team-name display-caps">{team.schoolName}</span>
                                <span className="team-sub">{team.schoolFormattedName}</span>
                              </div>
                            </div>
                          </td>
                          <td className="col-class">
                            <span className="class-tag">{team.className || '—'}</span>
                          </td>
                          <td className="col-num tabular bold">{team.overall}</td>

                          {hasPower && (
                            <>
                              <td className="col-num tabular muted">{team.confRecord ?? '—'}</td>
                              <td className="col-num tabular">{team.pointsFor ?? '—'}</td>
                              <td className="col-num tabular muted">{team.pointsAgainst ?? '—'}</td>
                              <td className="col-num tabular">
                                <span
                                  className={`streak-tag ${
                                    String(team.streak || '').startsWith('W')
                                      ? 'is-win'
                                      : String(team.streak || '').startsWith('L')
                                      ? 'is-loss'
                                      : ''
                                  }`}
                                >
                                  {team.streak || '—'}
                                </span>
                              </td>
                            </>
                          )}

                          {showCustomColumns && isConsensus ? (
                            <>
                              <td className="col-num tabular col-highlight">
                                <span className="rating-accent">{avgRk != null ? avgRk.toFixed(2) : '—'}</span>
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
                                <span className={model === 'srs' ? 'rating-accent' : ''}>
                                  {team.srs > 0 ? `+${team.srs.toFixed(1)}` : team.srs.toFixed(1)}
                                </span>
                                <span className="metric-inline-rk">#{srsRk}</span>
                              </td>
                              <td className={`col-num tabular ${model === 'colley' ? 'col-highlight' : ''}`}>
                                <span className={model === 'colley' ? 'rating-accent' : ''}>
                                  {team.colley.toFixed(3)}
                                </span>
                                <span className="metric-inline-rk">#{colleyRk}</span>
                              </td>
                              <td className={`col-num tabular ${model === 'elo' ? 'col-highlight' : ''}`}>
                                <span className={model === 'elo' ? 'rating-accent' : ''}>
                                  {Math.round(team.elo)}
                                </span>
                                <span className="metric-inline-rk">#{eloRk}</span>
                              </td>
                              <td className="col-num tabular muted">#{mpRk ?? '—'}</td>
                            </>
                          ) : (
                            <>
                              <td className="col-num tabular col-highlight">
                                <span className="rating-accent">{team.rating.toFixed(2)}</span>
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
                                <Calendar size={13} />
                              </button>
                              <button
                                type="button"
                                className="icon-action-btn"
                                title="Compare matchup"
                                onClick={() => onCompareTeam(team.teamPath)}
                              >
                                <Scale size={13} />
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
                      <span className={`rank-num ${displayRank === 1 ? 'top-1' : ''}`}>
                        {displayRank ?? '—'}
                      </span>
                      <TeamLogo
                        src={team.mascotUrl}
                        name={team.schoolName}
                        acronym={team.acronym}
                        size={30}
                      />
                      <div className="mobile-rank-info">
                        <div className="mobile-rank-title">
                          <span className="team-name display-caps">{team.schoolName}</span>
                          {team.className && <span className="class-tag">{team.className}</span>}
                          <span className="bold tabular mobile-rec-inline">{team.overall}</span>
                          {hasPower && team.streak && (
                            <span
                              className={`streak-tag ${
                                String(team.streak).startsWith('W') ? 'is-win' : 'is-loss'
                              }`}
                            >
                              {team.streak}
                            </span>
                          )}
                        </div>
                        <div className="mobile-rank-sub tabular">
                          {showCustomColumns && isConsensus ? (
                            <>
                              <span className="bold">AVG {avgRk != null ? avgRk.toFixed(1) : '—'}</span>
                              <span>·</span>
                              <span>SRS #{srsRk}</span>
                              <span>·</span>
                              <span>COL #{colleyRk}</span>
                              <span>·</span>
                              <span>ELO #{eloRk}</span>
                              <span>·</span>
                              <span>MP #{mpRk ?? '—'}</span>
                            </>
                          ) : showCustomColumns ? (
                            <>
                              <span>SRS {team.srs > 0 ? `+${team.srs.toFixed(1)}` : team.srs.toFixed(1)}</span>
                              <span>·</span>
                              <span>COL {team.colley.toFixed(3)}</span>
                              <span>·</span>
                              <span>ELO {Math.round(team.elo)}</span>
                            </>
                          ) : (
                            <>
                              <span>RTG {team.rating.toFixed(1)}</span>
                              <span>·</span>
                              <span>SOS {team.strength.toFixed(1)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mobile-rank-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="icon-action-btn"
                        title="Compare matchup"
                        onClick={() => onCompareTeam(team.teamPath)}
                      >
                        <Scale size={14} />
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
