import { computePoolRatings, eloWinProbability } from '../../shared/ratings.js';

const rankingsCache = new Map();
const bundleCache = new Map();
const powerCache = new Map();

function dataUrl(relPath, bust = false) {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');
  const suffix = bust ? `?t=${Date.now()}` : '';
  return `${base}data/${relPath}${suffix}`;
}

export function clearStaticMemoryCache() {
  rankingsCache.clear();
  bundleCache.clear();
  powerCache.clear();
}

export async function loadStaticRankings(season = '26-27', refresh = false) {
  if (!refresh && rankingsCache.has(season)) return rankingsCache.get(season);
  const res = await fetch(dataUrl(`${season}/rankings.json`, refresh));
  if (!res.ok) throw new Error(`Static rankings not found for ${season} (${res.status})`);
  const data = await res.json();
  rankingsCache.set(season, data);
  return data;
}

async function loadStaticBundle(season = '26-27', refresh = false) {
  if (!refresh && bundleCache.has(season)) return bundleCache.get(season);
  const res = await fetch(dataUrl(`${season}/bundle.json`, refresh));
  if (!res.ok) throw new Error(`Static bundle not found for ${season} (${res.status})`);
  const data = await res.json();
  bundleCache.set(season, data);
  return data;
}

export async function loadStaticPowerRatings({ season = '26-27', pool = '11-man', asOfWeek = '', refresh = false } = {}) {
  const normPool = String(pool || '11-man').toLowerCase() === '8-man' ? '8-man' : '11-man';
  const weekKey = asOfWeek && asOfWeek !== 'FINAL' && asOfWeek !== 'ALL' ? String(asOfWeek) : null;
  const cacheKey = `${season}|${normPool}|${weekKey || 'FINAL'}`;
  if (!refresh && powerCache.has(cacheKey)) return powerCache.get(cacheKey);

  const [rankingsData, bundle] = await Promise.all([
    loadStaticRankings(season, refresh),
    loadStaticBundle(season, refresh),
  ]);

  const targetSize = normPool === '8-man' ? 8 : 11;
  const poolTeams = rankingsData.teams.filter((t) => t.teamSize === targetSize);
  const poolData = bundle.pools?.[normPool] || { weeks: [], games: [] };

  const computed = computePoolRatings(poolTeams, poolData.games, { asOfWeekKey: weekKey });

  const enrichedTeams = poolTeams.map((t) => {
    const r = computed.byTeamPath.get(t.teamPath) || {};
    return {
      ...t,
      asOfRecord: r.asOfRecord ?? t.overall,
      confRecord: r.confRecord ?? '0-0',
      pointsFor: r.pointsFor ?? 0,
      pointsAgainst: r.pointsAgainst ?? 0,
      streak: r.streak ?? '—',
      asOfGamesPlayed: r.asOfGamesPlayed ?? 0,
      asOfPpg: r.asOfPpg ?? 0,
      asOfPapg: r.asOfPapg ?? 0,
      srs: r.srs ?? 0,
      srsSos: r.srsSos ?? 0,
      srsRank: r.srsRank ?? null,
      srsClassRank: r.srsClassRank ?? null,
      colley: r.colley ?? 0.5,
      colleyRank: r.colleyRank ?? null,
      colleyClassRank: r.colleyClassRank ?? null,
      elo: r.elo ?? 1500,
      eloRank: r.eloRank ?? null,
      eloClassRank: r.eloClassRank ?? null,
      lastEloDelta: r.lastEloDelta ?? 0,
      eloHistory: r.eloHistory ?? [],
      consensusAvg: r.consensusAvg ?? null,
      consensusClassAvg: r.consensusClassAvg ?? null,
      consensusRank: r.consensusRank ?? null,
      consensusClassRank: r.consensusClassRank ?? null,
    };
  });

  const activeWeekMeta = weekKey ? poolData.weeks.find((w) => w.weekKey === weekKey) || null : null;

  const payload = {
    season: rankingsData.season,
    pool: normPool,
    asOfWeek: weekKey,
    asOfWeekLabel: activeWeekMeta ? activeWeekMeta.label : 'Full Season (Final)',
    isTimeMachine: Boolean(weekKey),
    gamesAnalyzed: computed.gamesAnalyzed,
    weeks: poolData.weeks,
    fromCache: true,
    cachedAt: bundle.exportedAt,
    teams: enrichedTeams,
    upsets: computed.upsets || [],
    upcomingSlate: computed.upcomingSlate || [],
    rewindGames: computed.rewindGames || [],
  };

  powerCache.set(cacheKey, payload);
  return payload;
}

export async function loadStaticScoreboard({ season = '26-27', classFilter = '6A', refresh = false } = {}) {
  const bundle = await loadStaticBundle(season, refresh);
  const norm = String(classFilter || '6A').toUpperCase();

  let sourceGames = [];
  let sourceWeeks = [];

  if (norm === 'ALL') {
    const map = new Map();
    for (const g of [...(bundle.pools['11-man']?.games || []), ...(bundle.pools['8-man']?.games || [])]) {
      if (!map.has(g.contestId)) map.set(g.contestId, g);
    }
    sourceGames = Array.from(map.values()).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    sourceWeeks = bundle.pools['11-man']?.weeks || [];
  } else if (norm === '11-MAN') {
    sourceGames = bundle.pools['11-man']?.games || [];
    sourceWeeks = bundle.pools['11-man']?.weeks || [];
  } else if (norm === '8-MAN') {
    sourceGames = bundle.pools['8-man']?.games || [];
    sourceWeeks = bundle.pools['8-man']?.weeks || [];
  } else {
    const poolName = ['2A', '1A'].includes(norm) ? '8-man' : '11-man';
    const poolData = bundle.pools[poolName] || { weeks: [], games: [] };
    sourceGames = poolData.games.filter(
      (g) => g.away?.className === norm || g.home?.className === norm
    );
    sourceWeeks = poolData.weeks;
  }

  // Recompute game counts per week for the active class filter
  const countByWeek = new Map();
  for (const g of sourceGames) {
    countByWeek.set(g.weekKey, (countByWeek.get(g.weekKey) || 0) + 1);
  }
  const weeks = sourceWeeks
    .filter((w) => countByWeek.has(w.weekKey))
    .map((w) => ({
      ...w,
      gameCount: countByWeek.get(w.weekKey) || 0,
    }));

  return {
    season,
    classFilter: norm,
    totalGames: sourceGames.length,
    weeks,
    games: sourceGames,
    fromCache: true,
    cachedAt: bundle.exportedAt,
  };
}

export async function loadStaticTeamSchedule(teamPath, season = '26-27', refresh = false) {
  const [rankingsData, bundle] = await Promise.all([
    loadStaticRankings(season, refresh),
    loadStaticBundle(season, refresh),
  ]);

  const rankMap = new Map(rankingsData.teams.map((t) => [t.teamPath, t]));
  const rankInfo = rankMap.get(teamPath) || null;
  const pool = rankInfo?.teamSize === 8 ? '8-man' : '11-man';
  const poolGames = bundle.pools?.[pool]?.games || [];
  const pr = await loadStaticPowerRatings({ season, pool, refresh });
  const powerTeam = pr.teams.find((t) => t.teamPath === teamPath) || null;
  const eloHistoryMap = new Map((powerTeam?.eloHistory || []).map((h) => [h.contestId, h]));

  const teamGames = poolGames
    .filter((g) => g.away?.teamPath === teamPath || g.home?.teamPath === teamPath)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  let wins = 0;
  let losses = 0;
  let ties = 0;
  let pointsFor = 0;
  let pointsAgainst = 0;
  let homeWins = 0;
  let homeLosses = 0;
  let awayWins = 0;
  let awayLosses = 0;

  let selfSide = null;

  const games = teamGames.map((g) => {
    const isHome = g.home?.teamPath === teamPath;
    const self = isHome ? g.home : g.away;
    const opp = isHome ? g.away : g.home;
    if (!selfSide) selfSide = self;

    const homeAway = g.isNeutral ? 'neutral' : isHome ? 'home' : 'away';
    const margin =
      g.hasResult && self.score !== null && opp.score !== null ? self.score - opp.score : null;

    if (g.hasResult && self.score !== null && opp.score !== null) {
      pointsFor += self.score;
      pointsAgainst += opp.score;
      if (self.result === 'W') {
        wins++;
        if (homeAway === 'home') homeWins++;
        else if (homeAway === 'away') awayWins++;
      } else if (self.result === 'L') {
        losses++;
        if (homeAway === 'home') homeLosses++;
        else if (homeAway === 'away') awayLosses++;
      } else if (self.result === 'T') {
        ties++;
      }
    }

    const eloEntry = eloHistoryMap.get(g.contestId) || null;

    return {
      contestId: g.contestId,
      date: g.date,
      weekKey: g.weekKey,
      hasResult: g.hasResult,
      location: g.location,
      summary: g.summary,
      gameType: g.gameType,
      isPlayoff: g.isPlayoff,
      tournamentName: g.tournamentName,
      bracketName: g.bracketName,
      canonicalUrl: g.canonicalUrl,
      homeAway,
      result: self.result,
      teamScore: self.score,
      opponentScore: opp.score,
      margin,
      eloDelta: eloEntry?.delta ?? null,
      eloAfter: eloEntry?.eloAfter ?? null,
      team: self,
      opponent: opp,
    };
  });

  const completed = games.filter((g) => g.hasResult && g.result);
  const gamesPlayed = completed.length;
  const last5 = completed.slice(-5).map((g) => g.result);
  let streak = '';
  if (completed.length > 0) {
    const lastRes = completed[completed.length - 1].result;
    let count = 0;
    for (let i = completed.length - 1; i >= 0; i--) {
      if (completed[i].result === lastRes) count++;
      else break;
    }
    streak = `${lastRes}${count}`;
  }

  const extras = bundle.teamExtras?.[teamPath] || {};
  const teamMeta = {
    schoolId: rankInfo?.schoolId || selfSide?.schoolId || null,
    schoolName: rankInfo?.schoolName || selfSide?.schoolName || teamPath,
    formattedName: rankInfo?.schoolFormattedName || selfSide?.formattedName || teamPath,
    city: extras.city || selfSide?.city || '',
    state: extras.state || selfSide?.state || 'ID',
    mascot: extras.mascot || selfSide?.mascot || '',
    mascotUrl: rankInfo?.mascotUrl || selfSide?.mascotUrl || '',
    primaryColor: extras.primaryColor || selfSide?.primaryColor || '#1e293b',
    secondaryColor: extras.secondaryColor || selfSide?.secondaryColor || '#ffffff',
    acronym: rankInfo?.acronym || selfSide?.acronym || '',
    teamPath,
    teamUrl: rankInfo?.teamLink || extras.teamUrl || '',
  };

  return {
    teamPath,
    season,
    team: teamMeta,
    rankInfo,
    powerRatings: powerTeam
      ? {
          srs: powerTeam.srs,
          srsSos: powerTeam.srsSos,
          srsRank: powerTeam.srsRank,
          srsClassRank: powerTeam.srsClassRank,
          colley: powerTeam.colley,
          colleyRank: powerTeam.colleyRank,
          colleyClassRank: powerTeam.colleyClassRank,
          elo: powerTeam.elo,
          eloRank: powerTeam.eloRank,
          eloClassRank: powerTeam.eloClassRank,
          consensusRank: powerTeam.consensusRank,
          consensusClassRank: powerTeam.consensusClassRank,
        }
      : null,
    stats: {
      wins,
      losses,
      ties,
      gamesPlayed,
      pointsFor,
      pointsAgainst,
      ppg: gamesPlayed ? Number((pointsFor / gamesPlayed).toFixed(1)) : 0,
      papg: gamesPlayed ? Number((pointsAgainst / gamesPlayed).toFixed(1)) : 0,
      pointDiffPerGame: gamesPlayed ? Number(((pointsFor - pointsAgainst) / gamesPlayed).toFixed(1)) : 0,
      homeRecord: `${homeWins}-${homeLosses}`,
      awayRecord: `${awayWins}-${awayLosses}`,
      last5,
      streak,
    },
    games,
  };
}

export async function loadStaticCompare(teamAPath, teamBPath, season = '26-27') {
  const [schedA, schedB, rankingsData] = await Promise.all([
    loadStaticTeamSchedule(teamAPath, season),
    loadStaticTeamSchedule(teamBPath, season),
    loadStaticRankings(season),
  ]);

  const rankMap = new Map(rankingsData.teams.map((t) => [t.teamPath, t]));

  const buildSide = (sched) => ({
    teamPath: sched.teamPath,
    schoolName: sched.team.schoolName,
    schoolFormattedName: sched.team.formattedName,
    mascot: sched.team.mascot,
    mascotUrl: sched.team.mascotUrl,
    primaryColor: sched.team.primaryColor,
    secondaryColor: sched.team.secondaryColor,
    overall: sched.rankInfo?.overall || `${sched.stats.wins}-${sched.stats.losses}`,
    rating: sched.rankInfo?.rating ?? null,
    strength: sched.rankInfo?.strength ?? null,
    stateRank: sched.rankInfo?.stateRank ?? null,
    className: sched.rankInfo?.className ?? null,
    classRank: sched.rankInfo?.classRank ?? null,
    teamSize: sched.rankInfo?.teamSize ?? 11,
    srs: sched.powerRatings?.srs ?? null,
    srsSos: sched.powerRatings?.srsSos ?? null,
    srsRank: sched.powerRatings?.srsRank ?? null,
    colley: sched.powerRatings?.colley ?? null,
    colleyRank: sched.powerRatings?.colleyRank ?? null,
    elo: sched.powerRatings?.elo ?? null,
    eloRank: sched.powerRatings?.eloRank ?? null,
    consensusRank: sched.powerRatings?.consensusRank ?? null,
    stats: sched.stats,
    games: sched.games,
  });

  const teamA = buildSide(schedA);
  const teamB = buildSide(schedB);

  const directMeetings = schedA.games
    .filter((g) => g.opponent?.teamPath === teamBPath)
    .map((g) => ({
      contestId: g.contestId,
      date: g.date,
      location: g.location,
      isPlayoff: g.isPlayoff,
      bracketName: g.bracketName,
      hasResult: g.hasResult,
      teamAScore: g.teamScore,
      teamBScore: g.opponentScore,
      winner: g.result === 'W' ? 'A' : g.result === 'L' ? 'B' : g.result === 'T' ? 'T' : null,
      summary: g.summary,
    }));

  const oppMapA = new Map();
  for (const g of schedA.games) {
    const oppPath = g.opponent?.teamPath;
    if (!oppPath || oppPath === teamBPath) continue;
    if (!oppMapA.has(oppPath)) oppMapA.set(oppPath, []);
    oppMapA.get(oppPath).push(g);
  }

  const oppMapB = new Map();
  for (const g of schedB.games) {
    const oppPath = g.opponent?.teamPath;
    if (!oppPath || oppPath === teamAPath) continue;
    if (!oppMapB.has(oppPath)) oppMapB.set(oppPath, []);
    oppMapB.get(oppPath).push(g);
  }

  const commonOpponents = [];
  for (const [oppPath, gamesA] of oppMapA.entries()) {
    if (!oppMapB.has(oppPath)) continue;
    const gamesB = oppMapB.get(oppPath);
    const oppRank = rankMap.get(oppPath);
    const oppInfo = gamesA[0].opponent;

    const avgMargin = (list) => {
      const played = list.filter((x) => x.margin !== null);
      if (!played.length) return null;
      return Number((played.reduce((s, x) => s + x.margin, 0) / played.length).toFixed(1));
    };

    const marginA = avgMargin(gamesA);
    const marginB = avgMargin(gamesB);

    commonOpponents.push({
      teamPath: oppPath,
      schoolName: oppRank?.schoolName || oppInfo.schoolName,
      schoolFormattedName: oppRank?.schoolFormattedName || oppInfo.formattedName,
      mascotUrl: oppRank?.mascotUrl || oppInfo.mascotUrl,
      overall: oppRank?.overall || null,
      className: oppRank?.className || null,
      classRank: oppRank?.classRank || null,
      rating: oppRank?.rating ?? null,
      teamAGames: gamesA.map((g) => ({
        date: g.date,
        result: g.result,
        teamScore: g.teamScore,
        opponentScore: g.opponentScore,
        margin: g.margin,
        homeAway: g.homeAway,
        isPlayoff: g.isPlayoff,
      })),
      teamBGames: gamesB.map((g) => ({
        date: g.date,
        result: g.result,
        teamScore: g.teamScore,
        opponentScore: g.opponentScore,
        margin: g.margin,
        homeAway: g.homeAway,
        isPlayoff: g.isPlayoff,
      })),
      marginDiff: marginA !== null && marginB !== null ? Number((marginA - marginB).toFixed(1)) : null,
    });
  }

  commonOpponents.sort((a, b) => (b.rating || 0) - (a.rating || 0));

  const ratingDiff =
    teamA.rating !== null && teamB.rating !== null ? Number((teamA.rating - teamB.rating).toFixed(2)) : null;
  const samePool = teamA.teamSize === teamB.teamSize;
  const eloWinProbA =
    samePool && teamA.elo !== null && teamB.elo !== null
      ? Number((eloWinProbability(teamA.elo, teamB.elo, 0) * 100).toFixed(1))
      : null;
  const srsProjectedSpreadA =
    samePool && teamA.srs !== null && teamB.srs !== null
      ? Number((teamA.srs - teamB.srs).toFixed(1))
      : null;

  return {
    season,
    samePool,
    teamA,
    teamB,
    directMeetings,
    commonOpponents,
    edge: {
      ratingDiff,
      favored: ratingDiff === null ? null : ratingDiff > 0 ? 'A' : ratingDiff < 0 ? 'B' : 'EVEN',
      eloWinProbA,
      eloWinProbB: eloWinProbA !== null ? Number((100 - eloWinProbA).toFixed(1)) : null,
      srsProjectedSpreadA,
      commonOpponentsEdgeA: commonOpponents.filter((c) => c.marginDiff !== null && c.marginDiff > 0).length,
      commonOpponentsEdgeB: commonOpponents.filter((c) => c.marginDiff !== null && c.marginDiff < 0).length,
    },
  };
}
