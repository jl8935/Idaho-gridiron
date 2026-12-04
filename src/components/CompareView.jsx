import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Loader2,
  AlertCircle,
  Trophy,
  Sparkles,
  Users,
} from 'lucide-react';
import { fetchCompare, formatShortDate } from '../lib/api.js';
import TeamLogo from './TeamLogo.jsx';
import TeamPicker from './TeamPicker.jsx';

function ensureReadableBarColor(hex, fallback) {
  if (!hex || typeof hex !== 'string') return fallback;
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return fallback;
  const [r, g, b] = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > 0.78 || lum < 0.08) return fallback;
  return `#${m[1]}${m[2]}${m[3]}`;
}

function StatCompareBar({ label, valA, valB, format = (v) => v, lowerIsBetter = false, colorA, colorB }) {
  const numA = Number(valA ?? 0);
  const numB = Number(valB ?? 0);
  const maxVal = Math.max(Math.abs(numA), Math.abs(numB), 1);

  const aWins = lowerIsBetter ? numA < numB : numA > numB;
  const bWins = lowerIsBetter ? numB < numA : numB > numA;

  const pctA = lowerIsBetter
    ? Math.min(100, Math.max(18, ((maxVal - numA) / maxVal) * 75 + 25))
    : Math.min(100, Math.max(8, (Math.abs(numA) / maxVal) * 100));
  const pctB = lowerIsBetter
    ? Math.min(100, Math.max(18, ((maxVal - numB) / maxVal) * 75 + 25))
    : Math.min(100, Math.max(8, (Math.abs(numB) / maxVal) * 100));

  const safeColorA = ensureReadableBarColor(colorA, '#2563eb');
  const safeColorB = ensureReadableBarColor(colorB, '#059669');

  return (
    <div className="compare-bar-row">
      <div className={`compare-bar-val left tabular ${aWins ? 'is-better' : ''}`}>
        {valA !== null && valA !== undefined ? format(valA) : '—'}
      </div>
      <div className="compare-bar-center">
        <div className="compare-bar-label">{label}</div>
        <div className="compare-bar-tracks">
          <div className="bar-half left">
            <div
              className="bar-fill"
              style={{
                width: `${pctA}%`,
                backgroundColor: aWins ? safeColorA : 'var(--bar-muted)',
              }}
            />
          </div>
          <div className="bar-half right">
            <div
              className="bar-fill"
              style={{
                width: `${pctB}%`,
                backgroundColor: bWins ? safeColorB : 'var(--bar-muted)',
              }}
            />
          </div>
        </div>
      </div>
      <div className={`compare-bar-val right tabular ${bWins ? 'is-better' : ''}`}>
        {valB !== null && valB !== undefined ? format(valB) : '—'}
      </div>
    </div>
  );
}

export default function CompareView({
  teams = [],
  teamAPath,
  teamBPath,
  season,
  onChangeTeams,
  onOpenTeam,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Suggest featured matchups from top ranked Idaho teams
  const featuredMatchups = useMemo(() => {
    const byClass = (cls) => teams.filter((t) => t.className === cls);
    const list = [];
    const c6 = byClass('6A');
    const c5 = byClass('5A');
    const c4 = byClass('4A');
    const c2 = byClass('2A');
    const c1 = byClass('1A');

    if (teams.length >= 2) {
      list.push({
        label: `#1 ${teams[0].schoolName} vs #2 ${teams[1].schoolName}`,
        a: teams[0].teamPath,
        b: teams[1].teamPath,
      });
    }
    if (c6.length >= 2) {
      list.push({
        label: `6A Clash: ${c6[0].schoolName} vs ${c6[1].schoolName}`,
        a: c6[0].teamPath,
        b: c6[1].teamPath,
      });
    }
    if (c5.length >= 2) {
      list.push({
        label: `5A Top 2: ${c5[0].schoolName} vs ${c5[1].schoolName}`,
        a: c5[0].teamPath,
        b: c5[1].teamPath,
      });
    }
    if (c4.length >= 2) {
      list.push({
        label: `4A Top 2: ${c4[0].schoolName} vs ${c4[1].schoolName}`,
        a: c4[0].teamPath,
        b: c4[1].teamPath,
      });
    }
    if (c1.length >= 1 && c2.length >= 1) {
      list.push({
        label: `8-Man: ${c1[0].schoolName} vs ${c2[0].schoolName}`,
        a: c1[0].teamPath,
        b: c2[0].teamPath,
      });
    }
    return list;
  }, [teams]);

  const effectiveA = teamAPath || teams[0]?.teamPath || '';
  const effectiveB =
    teamBPath && teamBPath !== effectiveA
      ? teamBPath
      : teams.find((t) => t.teamPath !== effectiveA)?.teamPath || '';

  useEffect(() => {
    if (!effectiveA || !effectiveB || effectiveA === effectiveB) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchCompare(effectiveA, effectiveB, season)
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
  }, [effectiveA, effectiveB, season]);

  return (
    <div className="view-section">
      {/* Matchup Picker Card */}
      <div className="filter-card">
        <div className="compare-picker-grid">
          <TeamPicker
            label="Team A"
            teams={teams}
            value={effectiveA}
            onChange={(val) => onChangeTeams(val, effectiveB)}
          />
          <button
            type="button"
            className="swap-btn"
            title="Swap teams"
            onClick={() => onChangeTeams(effectiveB, effectiveA)}
          >
            <ArrowLeftRight size={18} />
          </button>
          <TeamPicker
            label="Team B"
            teams={teams}
            value={effectiveB}
            onChange={(val) => onChangeTeams(effectiveA, val)}
          />
        </div>

        {featuredMatchups.length > 0 && (
          <div className="featured-matchups-strip">
            <span className="featured-label">
              <Sparkles size={13} /> Quick Matchups:
            </span>
            <div className="pill-scroll">
              {featuredMatchups.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  className={`mini-chip ${effectiveA === m.a && effectiveB === m.b ? 'is-active' : ''}`}
                  onClick={() => onChangeTeams(m.a, m.b)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="card loading-panel">
          <Loader2 size={26} className="spin" />
          <div>
            <div className="loading-title">Building matchup preview...</div>
            <div className="loading-sub">Comparing ratings, schedules, and common opponents.</div>
          </div>
        </div>
      ) : error ? (
        <div className="card error-panel">
          <AlertCircle size={22} />
          <div>
            <strong>Could not compare teams</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : data ? (
        <>
          {/* Matchup Hero Banner */}
          <div className="card compare-hero">
            <div
              className="compare-team-panel left"
              onClick={() => onOpenTeam(data.teamA.teamPath)}
              style={{ borderTop: `4px solid ${data.teamA.primaryColor}` }}
            >
              <TeamLogo
                src={data.teamA.mascotUrl}
                name={data.teamA.schoolName}
                color={data.teamA.primaryColor}
                size={60}
              />
              <div className="compare-team-badges">
                {data.teamA.className && (
                  <span className={`class-badge class-${data.teamA.className.toLowerCase()}`}>
                    {data.teamA.className} #{data.teamA.classRank}
                  </span>
                )}
                {data.teamA.stateRank && (
                  <span className="hero-pill">#{data.teamA.stateRank} State</span>
                )}
              </div>
              <h3>{data.teamA.schoolName}</h3>
              <p className="compare-team-rec tabular">
                {data.teamA.overall} · Rating {data.teamA.rating?.toFixed(2) ?? '—'}
              </p>
              <div className="form-dots">
                {(data.teamA.stats?.last5 || []).map((r, i) => (
                  <span key={i} className={`form-dot ${r === 'W' ? 'win' : r === 'L' ? 'loss' : 'tie'}`}>
                    {r}
                  </span>
                ))}
              </div>
            </div>

            <div className="compare-vs-center">
              <div className="vs-circle">VS</div>
              {data.edge?.eloWinProbA !== null && (
                <div className="edge-callout">
                  <span className="edge-label">Elo Win Probability</span>
                  <div className="win-prob-nums tabular">
                    <strong>{data.edge.eloWinProbA}%</strong>
                    <span className="muted">vs</span>
                    <strong>{data.edge.eloWinProbB}%</strong>
                  </div>
                  <div className="win-prob-bar">
                    <div
                      className="win-prob-fill-a"
                      style={{
                        width: `${data.edge.eloWinProbA}%`,
                        backgroundColor: ensureReadableBarColor(data.teamA.primaryColor, '#2563eb'),
                      }}
                    />
                    <div
                      className="win-prob-fill-b"
                      style={{
                        width: `${data.edge.eloWinProbB}%`,
                        backgroundColor: ensureReadableBarColor(data.teamB.primaryColor, '#059669'),
                      }}
                    />
                  </div>
                </div>
              )}
              {data.edge?.srsProjectedSpreadA !== null && (
                <div className="edge-callout">
                  <span className="edge-label">SRS Neutral Spread</span>
                  <strong className="edge-value">
                    {data.edge.srsProjectedSpreadA === 0
                      ? 'Pick ’Em'
                      : `${data.edge.srsProjectedSpreadA > 0 ? data.teamA.schoolName : data.teamB.schoolName} -${Math.abs(
                          data.edge.srsProjectedSpreadA
                        ).toFixed(1)}`}
                  </strong>
                </div>
              )}
              {data.edge?.ratingDiff !== null && (
                <div className="edge-callout">
                  <span className="edge-label">MaxPreps Edge</span>
                  <strong className="edge-value muted-edge">
                    {data.edge.favored === 'EVEN'
                      ? 'Dead Even'
                      : `${data.edge.favored === 'A' ? data.teamA.schoolName : data.teamB.schoolName} +${Math.abs(
                          data.edge.ratingDiff
                        ).toFixed(1)}`}
                  </strong>
                </div>
              )}
            </div>

            <div
              className="compare-team-panel right"
              onClick={() => onOpenTeam(data.teamB.teamPath)}
              style={{ borderTop: `4px solid ${data.teamB.primaryColor}` }}
            >
              <TeamLogo
                src={data.teamB.mascotUrl}
                name={data.teamB.schoolName}
                color={data.teamB.primaryColor}
                size={60}
              />
              <div className="compare-team-badges">
                {data.teamB.className && (
                  <span className={`class-badge class-${data.teamB.className.toLowerCase()}`}>
                    {data.teamB.className} #{data.teamB.classRank}
                  </span>
                )}
                {data.teamB.stateRank && (
                  <span className="hero-pill">#{data.teamB.stateRank} State</span>
                )}
              </div>
              <h3>{data.teamB.schoolName}</h3>
              <p className="compare-team-rec tabular">
                {data.teamB.overall} · Rating {data.teamB.rating?.toFixed(2) ?? '—'}
              </p>
              <div className="form-dots">
                {(data.teamB.stats?.last5 || []).map((r, i) => (
                  <span key={i} className={`form-dot ${r === 'W' ? 'win' : r === 'L' ? 'loss' : 'tie'}`}>
                    {r}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Direct Meetings This Season */}
          {data.directMeetings.length > 0 && (
            <div className="card section-card">
              <div className="section-card-header">
                <h4>
                  <Trophy size={16} /> Head-to-Head Meetings ({data.season})
                </h4>
              </div>
              <div className="direct-meetings-list">
                {data.directMeetings.map((m) => (
                  <div key={m.contestId} className="direct-meeting-item">
                    <span className="dm-date">{formatShortDate(m.date)}</span>
                    <div className="dm-scoreline">
                      <span className={m.winner === 'A' ? 'bold text-win' : ''}>
                        {data.teamA.schoolName} {m.teamAScore ?? '—'}
                      </span>
                      <span className="dm-sep">—</span>
                      <span className={m.winner === 'B' ? 'bold text-win' : ''}>
                        {m.teamBScore ?? '—'} {data.teamB.schoolName}
                      </span>
                    </div>
                    <div className="dm-tags">
                      {m.isPlayoff && (
                        <span className="tag-badge tag-playoff">
                          <Trophy size={11} /> {m.bracketName || 'Playoff'}
                        </span>
                      )}
                      {m.location && <span className="dm-loc">{m.location}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tale of the Tape Bars */}
          <div className="card section-card">
            <div className="section-card-header">
              <h4>Tale of the Tape</h4>
            </div>
            <div className="compare-bars-stack">
              {data.teamA.srs !== null && data.teamB.srs !== null && (
                <StatCompareBar
                  label="Damped SRS (Points Above Avg)"
                  valA={data.teamA.srs}
                  valB={data.teamB.srs}
                  format={(v) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(1)}`}
                  colorA={data.teamA.primaryColor}
                  colorB={data.teamB.primaryColor}
                />
              )}
              {data.teamA.colley !== null && data.teamB.colley !== null && (
                <StatCompareBar
                  label="Colley Matrix (Pure W/L + SOS)"
                  valA={data.teamA.colley}
                  valB={data.teamB.colley}
                  format={(v) => Number(v).toFixed(3)}
                  colorA={data.teamA.primaryColor}
                  colorB={data.teamB.primaryColor}
                />
              )}
              {data.teamA.elo !== null && data.teamB.elo !== null && (
                <StatCompareBar
                  label="Dynamic Elo"
                  valA={data.teamA.elo}
                  valB={data.teamB.elo}
                  format={(v) => Math.round(Number(v))}
                  colorA={data.teamA.primaryColor}
                  colorB={data.teamB.primaryColor}
                />
              )}
              <StatCompareBar
                label="MaxPreps Rating"
                valA={data.teamA.rating}
                valB={data.teamB.rating}
                format={(v) => Number(v).toFixed(2)}
                colorA={data.teamA.primaryColor}
                colorB={data.teamB.primaryColor}
              />
              <StatCompareBar
                label="Strength of Schedule"
                valA={data.teamA.strength}
                valB={data.teamB.strength}
                format={(v) => Number(v).toFixed(2)}
                colorA={data.teamA.primaryColor}
                colorB={data.teamB.primaryColor}
              />
              <StatCompareBar
                label="Points Scored / Game"
                valA={data.teamA.stats?.ppg}
                valB={data.teamB.stats?.ppg}
                format={(v) => Number(v).toFixed(1)}
                colorA={data.teamA.primaryColor}
                colorB={data.teamB.primaryColor}
              />
              <StatCompareBar
                label="Points Allowed / Game (Lower Better)"
                valA={data.teamA.stats?.papg}
                valB={data.teamB.stats?.papg}
                format={(v) => Number(v).toFixed(1)}
                lowerIsBetter
                colorA={data.teamA.primaryColor}
                colorB={data.teamB.primaryColor}
              />
              <StatCompareBar
                label="Avg Point Margin"
                valA={data.teamA.stats?.pointDiffPerGame}
                valB={data.teamB.stats?.pointDiffPerGame}
                format={(v) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(1)}`}
                colorA={data.teamA.primaryColor}
                colorB={data.teamB.primaryColor}
              />
            </div>
          </div>

          {/* Common Opponents */}
          <div className="card section-card">
            <div className="section-card-header">
              <h4>
                <Users size={16} /> Common Opponents ({data.commonOpponents.length})
              </h4>
              {data.commonOpponents.length > 0 && (
                <span className="common-edge-summary">
                  Margin edge: {data.teamA.schoolName} {data.edge.commonOpponentsEdgeA} –{' '}
                  {data.edge.commonOpponentsEdgeB} {data.teamB.schoolName}
                </span>
              )}
            </div>

            {data.commonOpponents.length === 0 ? (
              <div className="empty-inline">
                These two teams have not played any common opponents in the {data.season} season.
              </div>
            ) : (
              <div className="common-opp-list">
                <div className="common-opp-head">
                  <span>{data.teamA.schoolName}</span>
                  <span>Common Opponent</span>
                  <span>{data.teamB.schoolName}</span>
                </div>
                {data.commonOpponents.map((opp) => (
                  <div key={opp.teamPath} className="common-opp-row">
                    <div className="co-side left">
                      {opp.teamAGames.map((g, i) => (
                        <span key={i} className={`co-score ${g.result === 'W' ? 'win' : 'loss'}`}>
                          {g.result} {g.teamScore}–{g.opponentScore}
                        </span>
                      ))}
                    </div>

                    <div
                      className="co-center"
                      onClick={() => opp.className && onOpenTeam(opp.teamPath)}
                      style={{ cursor: opp.className ? 'pointer' : 'default' }}
                    >
                      <TeamLogo src={opp.mascotUrl} name={opp.schoolName} size={26} />
                      <div className="co-opp-text">
                        <span className="co-opp-name">{opp.schoolName}</span>
                        <span className="co-opp-sub">
                          {opp.className ? `${opp.className} #${opp.classRank}` : ''}
                          {opp.overall ? ` · ${opp.overall}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="co-side right">
                      {opp.teamBGames.map((g, i) => (
                        <span key={i} className={`co-score ${g.result === 'W' ? 'win' : 'loss'}`}>
                          {g.result} {g.teamScore}–{g.opponentScore}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
