import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchScoreboard, formatShortDate } from '../lib/api.js';

export default function ScoreboardTicker({ season = '26-27', onCompareMatchup, onOpenScoreboard }) {
  const [games, setGames] = useState([]);
  const [label, setLabel] = useState('LATEST SCORES');
  const railRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetchScoreboard({ season, classFilter: 'ALL' })
      .then((res) => {
        if (cancelled || !res?.games?.length) return;

        // Show the most recent completed games (Championships + Semis / latest week)
        const completed = res.games.filter((g) => g.hasResult);
        const upcoming = res.games.filter((g) => !g.hasResult);

        // Prefer latest playoff/championship games or upcoming week if in-season
        let pool;
        if (upcoming.length > 0 && completed.length === 0) {
          pool = upcoming.slice(0, 16);
          setLabel('UPCOMING MATCHUPS');
        } else {
          // Take the latest 2 weeks of completed games so all 6 classes (6A-1A) are represented
          const distinctWeeks = Array.from(new Set(completed.map((g) => g.weekKey))).sort();
          const recentWeeks = new Set(distinctWeeks.slice(-2));
          pool = completed
            .filter((g) => recentWeeks.has(g.weekKey))
            .sort((a, b) => {
              // Latest date first, then playoffs, then highest rating
              const d = (b.date || '').localeCompare(a.date || '');
              if (d !== 0) return d;
              if (a.isPlayoff !== b.isPlayoff) return a.isPlayoff ? -1 : 1;
              const rA = Math.max(a.home.rating || 0, a.away.rating || 0);
              const rB = Math.max(b.home.rating || 0, b.away.rating || 0);
              return rB - rA;
            })
            .slice(0, 18);
          const hasFinals = pool.some((g) => g.isPlayoff);
          setLabel(hasFinals ? 'PLAYOFF & FINAL SCORES' : 'LATEST SCORES');
        }

        setGames(pool);
      })
      .catch(() => {
        // fail quietly if ticker data unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [season]);

  const scrollRail = (dir) => {
    if (!railRef.current) return;
    railRef.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const tickerItems = useMemo(() => games, [games]);

  if (tickerItems.length === 0) return null;

  return (
    <section className="ticker-band" aria-label="Scoreboard ticker">
      <div className="container ticker-inner">
        <div className="ticker-label-col">
          <span className="ticker-kicker">{label}</span>
          <button type="button" className="ticker-all-link" onClick={onOpenScoreboard}>
            ALL SCORES →
          </button>
        </div>

        <button
          type="button"
          className="ticker-scroll-btn"
          onClick={() => scrollRail(-1)}
          aria-label="Scroll scores left"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="ticker-rail" ref={railRef}>
          {tickerItems.map((g) => {
            const awayWon = g.hasResult && g.away.result === 'W';
            const homeWon = g.hasResult && g.home.result === 'W';
            const clsTag =
              g.bracketName ||
              g.classesInvolved?.[0] ||
              g.home.className ||
              g.away.className ||
              'ID';
            const tagText = g.isPlayoff
              ? `${clsTag} · ${g.weekShortLabel || 'PLAYOFF'}`
              : g.gameType === 'conference'
              ? `${clsTag} · CONF`
              : `${clsTag} · ${formatShortDate(g.date)}`;

            return (
              <button
                key={g.contestId}
                type="button"
                className="ticker-box"
                onClick={() => {
                  if (g.away.isIdaho && g.home.isIdaho) {
                    onCompareMatchup(g.away.teamPath, g.home.teamPath);
                  } else {
                    onOpenScoreboard();
                  }
                }}
              >
                <div className="ticker-box-head">
                  <span className={`ticker-tag ${g.isPlayoff ? 'is-playoff' : ''}`}>{tagText}</span>
                  <span className="ticker-status">{g.hasResult ? 'FINAL' : formatShortDate(g.date)}</span>
                </div>
                <div className={`ticker-team-line ${awayWon ? 'is-winner' : ''}`}>
                  <span className="ticker-team-name">
                    {g.away.classRank ? <em className="ticker-rk">#{g.away.classRank}</em> : null}
                    {g.away.schoolName}
                  </span>
                  <span className="ticker-score tabular">{g.hasResult ? g.away.score : '—'}</span>
                </div>
                <div className={`ticker-team-line ${homeWon ? 'is-winner' : ''}`}>
                  <span className="ticker-team-name">
                    {g.home.classRank ? <em className="ticker-rk">#{g.home.classRank}</em> : null}
                    {g.home.schoolName}
                  </span>
                  <span className="ticker-score tabular">{g.hasResult ? g.home.score : '—'}</span>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="ticker-scroll-btn"
          onClick={() => scrollRail(1)}
          aria-label="Scroll scores right"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}
