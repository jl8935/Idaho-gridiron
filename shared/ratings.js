/**
 * Mathematical rating models for Idaho High School Football:
 *   1. Damped SRS (Ridge-regularized Simple Rating System with capped MOV & HFA)
 *   2. Colley Matrix (Win/Loss only with built-in Bayesian 0.500 prior)
 *   3. Dynamic Elo (Chronological MOV-adjusted Elo with per-game swings & win probability)
 *   4. Consensus (Composite rank across SRS, Colley, Dynamic Elo, and MaxPreps)
 *
 * Designed to stay stable mid-season (even with disconnected conferences in Weeks 1–4)
 * and converge smoothly through the playoffs.
 */

const SRS_MOV_CAP = 24;
const SRS_HFA = 2.0; // points for home team
const SRS_DAMPING_IDAHO = 2.5; // virtual games vs 0.0 average opponent
const SRS_DAMPING_OOS = 4.5; // stronger damping for 1-game out-of-state visitors

const ELO_START = 1500;
const ELO_HFA = 45; // ~2 points home-field advantage in Elo space
const ELO_K = 36; // responsive for 9-12 game HS football seasons

/**
 * Exact linear system solver Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  if (n === 0) return [];
  // Clone augmented matrix
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivot
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }

    if (maxAbs < 1e-12) {
      continue;
    }

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivotVal = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivotVal;
      if (factor === 0) continue;
      M[r][col] = 0;
      for (let c = col + 1; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  // Back substitution
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = Math.abs(M[i][i]) < 1e-12 ? 0 : sum / M[i][i];
  }
  return x;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function eloWinProbability(eloA, eloB, hfaForA = 0) {
  const diff = (eloA ?? ELO_START) + hfaForA - (eloB ?? ELO_START);
  return 1 / (1 + Math.pow(10, -diff / 400));
}

/**
 * Compute Damped SRS, Colley Matrix, and Dynamic Elo for one pool (11-man or 8-man).
 *
 * @param {Array} poolTeams - Idaho teams in this pool (each has teamPath, className, etc.)
 * @param {Array} games - Deduplicated contests involving at least one team in this pool
 * @param {Object} options - { asOfWeekKey?: string|null }
 */
export function computePoolRatings(poolTeams, games, { asOfWeekKey = null } = {}) {
  const idahoSet = new Set(poolTeams.map((t) => t.teamPath));

  // Filter to completed games (and <= asOfWeekKey if time-machine active)
  const completedGames = games
    .filter((g) => {
      if (!g.hasResult) return false;
      if (g.away?.score === null || g.home?.score === null) return false;
      if (g.away?.score === undefined || g.home?.score === undefined) return false;
      if (!idahoSet.has(g.away.teamPath) && !idahoSet.has(g.home.teamPath)) return false;
      if (asOfWeekKey && g.weekKey && g.weekKey > asOfWeekKey) return false;
      return true;
    })
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  // Build node index (all Idaho pool teams + any opponent they faced)
  const nodePaths = [...poolTeams.map((t) => t.teamPath)];
  const nodeIndex = new Map(nodePaths.map((p, i) => [p, i]));

  for (const g of completedGames) {
    for (const p of [g.away.teamPath, g.home.teamPath]) {
      if (p && !nodeIndex.has(p)) {
        nodeIndex.set(p, nodePaths.length);
        nodePaths.push(p);
      }
    }
  }

  const N = nodePaths.length;

  // Per-team as-of-week W-L-T and scoring stats
  const teamStats = new Map();
  for (const p of nodePaths) {
    teamStats.set(p, {
      wins: 0,
      losses: 0,
      ties: 0,
      confWins: 0,
      confLosses: 0,
      gamesPlayed: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      cappedMovSum: 0,
      resultsSeq: [],
    });
  }

  // Matrices for Colley and Damped SRS
  const colleyA = Array.from({ length: N }, () => new Array(N).fill(0));
  const colleyB = new Array(N).fill(1);
  for (let i = 0; i < N; i++) colleyA[i][i] = 2;

  const srsA = Array.from({ length: N }, () => new Array(N).fill(0));
  const srsB = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    srsA[i][i] = idahoSet.has(nodePaths[i]) ? SRS_DAMPING_IDAHO : SRS_DAMPING_OOS;
  }

  // Dynamic Elo state
  const eloMap = new Map();
  const eloHistoryByTeam = new Map();
  const contestEloDeltas = new Map(); // contestId -> { awayDelta, homeDelta, awayPre, homePre, awayWinProb }
  const upsets = [];
  const completedIdahoSnapshots = [];

  for (const p of nodePaths) {
    eloMap.set(p, ELO_START);
    eloHistoryByTeam.set(p, []);
  }

  for (const g of completedGames) {
    const pAway = g.away.teamPath;
    const pHome = g.home.teamPath;
    const iAway = nodeIndex.get(pAway);
    const iHome = nodeIndex.get(pHome);
    if (iAway === undefined || iHome === undefined || iAway === iHome) continue;

    const sAway = Number(g.away.score);
    const sHome = Number(g.home.score);
    const rawDiffHome = sHome - sAway;
    const cappedDiffHome = clamp(rawDiffHome, -SRS_MOV_CAP, SRS_MOV_CAP);
    const hfa = g.isNeutral ? 0 : SRS_HFA;

    // Update basic stats
    const stAway = teamStats.get(pAway);
    const stHome = teamStats.get(pHome);
    stAway.gamesPlayed++;
    stHome.gamesPlayed++;
    stAway.pointsFor += sAway;
    stAway.pointsAgainst += sHome;
    stHome.pointsFor += sHome;
    stHome.pointsAgainst += sAway;
    stAway.cappedMovSum -= cappedDiffHome;
    stHome.cappedMovSum += cappedDiffHome;

    let resHome = 0.5;
    const isConf = g.gameType === 'conference';
    if (sHome > sAway) {
      stHome.wins++;
      stAway.losses++;
      stHome.resultsSeq.push('W');
      stAway.resultsSeq.push('L');
      if (isConf) {
        stHome.confWins++;
        stAway.confLosses++;
      }
      resHome = 1;
    } else if (sAway > sHome) {
      stAway.wins++;
      stHome.losses++;
      stAway.resultsSeq.push('W');
      stHome.resultsSeq.push('L');
      if (isConf) {
        stAway.confWins++;
        stHome.confLosses++;
      }
      resHome = 0;
    } else {
      stHome.ties++;
      stAway.ties++;
      stHome.resultsSeq.push('T');
      stAway.resultsSeq.push('T');
    }

    // Colley Matrix updates: C_ii += 1, C_ij -= 1, b_i += (W-L)/2
    colleyA[iHome][iHome] += 1;
    colleyA[iAway][iAway] += 1;
    colleyA[iHome][iAway] -= 1;
    colleyA[iAway][iHome] -= 1;
    if (resHome === 1) {
      colleyB[iHome] += 0.5;
      colleyB[iAway] -= 0.5;
    } else if (resHome === 0) {
      colleyB[iAway] += 0.5;
      colleyB[iHome] -= 0.5;
    }

    // Damped SRS updates: (n_i + k)*r_i - sum(r_opp) = sum(cappedMOV - hfa)
    srsA[iHome][iHome] += 1;
    srsA[iAway][iAway] += 1;
    srsA[iHome][iAway] -= 1;
    srsA[iAway][iHome] -= 1;
    srsB[iHome] += cappedDiffHome - hfa;
    srsB[iAway] += -cappedDiffHome + hfa;

    // Dynamic Elo update (chronological)
    const preHome = eloMap.get(pHome);
    const preAway = eloMap.get(pAway);
    const eloHfa = g.isNeutral ? 0 : ELO_HFA;
    const expHome = eloWinProbability(preHome, preAway, eloHfa);
    const expAway = 1 - expHome;

    // Record Idaho-vs-Idaho upsets & pregame projections once both teams have at least 2 prior games
    const homePriorGames = stHome.gamesPlayed - 1;
    const awayPriorGames = stAway.gamesPlayed - 1;
    const bothIdaho = idahoSet.has(pHome) && idahoSet.has(pAway);
    if (bothIdaho && homePriorGames >= 2 && awayPriorGames >= 2 && resHome !== 0.5) {
      const homeFavored = expHome >= 0.5;
      const favSide = homeFavored ? g.home : g.away;
      const dogSide = homeFavored ? g.away : g.home;
      const favProb = Number(((homeFavored ? expHome : expAway) * 100).toFixed(1));
      const dogProb = Number((100 - favProb).toFixed(1));
      const favWon = (homeFavored && resHome === 1) || (!homeFavored && resHome === 0);

      completedIdahoSnapshots.push({
        contestId: g.contestId,
        date: g.date,
        weekKey: g.weekKey,
        isPlayoff: Boolean(g.isPlayoff),
        isNeutral: Boolean(g.isNeutral),
        homeFavored,
        favoriteWinProb: favProb,
        underdogWinProb: dogProb,
        favoriteWon: favWon,
        favorite: {
          teamPath: favSide.teamPath,
          schoolName: favSide.schoolName,
          className: favSide.className || null,
          score: Number(favSide.score),
          mascotUrl: favSide.mascotUrl || '',
          acronym: favSide.acronym || '',
        },
        underdog: {
          teamPath: dogSide.teamPath,
          schoolName: dogSide.schoolName,
          className: dogSide.className || null,
          score: Number(dogSide.score),
          mascotUrl: dogSide.mascotUrl || '',
          acronym: dogSide.acronym || '',
        },
      });

      const winnerIsHome = resHome === 1;
      const winnerProb = winnerIsHome ? expHome : expAway;
      if (winnerProb < 0.48) {
        const winnerSide = winnerIsHome ? g.home : g.away;
        const loserSide = winnerIsHome ? g.away : g.home;
        upsets.push({
          contestId: g.contestId,
          date: g.date,
          weekKey: g.weekKey,
          isPlayoff: Boolean(g.isPlayoff),
          bracketName: g.bracketName || null,
          winnerWinProb: Number((winnerProb * 100).toFixed(1)),
          eloSwing: 0, // filled right after delta calculation
          winner: {
            teamPath: winnerSide.teamPath,
            schoolName: winnerSide.schoolName,
            className: winnerSide.className || null,
            score: Number(winnerSide.score),
            mascotUrl: winnerSide.mascotUrl || '',
            acronym: winnerSide.acronym || '',
          },
          loser: {
            teamPath: loserSide.teamPath,
            schoolName: loserSide.schoolName,
            className: loserSide.className || null,
            score: Number(loserSide.score),
            mascotUrl: loserSide.mascotUrl || '',
            acronym: loserSide.acronym || '',
          },
        });
      }
    }

    const absMargin = Math.min(Math.abs(rawDiffHome), 35);
    const winnerPreDiff =
      resHome === 1 ? preHome + eloHfa - preAway : resHome === 0 ? preAway - (preHome + eloHfa) : 0;
    const movMult =
      absMargin === 0
        ? 1.0
        : Math.log(absMargin + 1) * (2.2 / (Math.max(winnerPreDiff, -400) * 0.001 + 2.2));
    const playoffMult = g.isPlayoff ? 1.15 : 1.0;

    // Slightly damp Elo changes when an out-of-state 1-game visitor plays
    const oosMult = bothIdaho ? 1.0 : 0.75;
    const deltaHome = ELO_K * movMult * playoffMult * oosMult * (resHome - expHome);
    const deltaAway = -deltaHome;

    if (upsets.length > 0 && upsets[upsets.length - 1].contestId === g.contestId) {
      upsets[upsets.length - 1].eloSwing = Number(Math.abs(deltaHome).toFixed(1));
    }

    const postHome = preHome + deltaHome;
    const postAway = preAway + deltaAway;
    eloMap.set(pHome, postHome);
    eloMap.set(pAway, postAway);

    contestEloDeltas.set(g.contestId, {
      awayPre: Number(preAway.toFixed(1)),
      homePre: Number(preHome.toFixed(1)),
      awayDelta: Number(deltaAway.toFixed(1)),
      homeDelta: Number(deltaHome.toFixed(1)),
      awayWinProb: Number((expAway * 100).toFixed(1)),
      homeWinProb: Number((expHome * 100).toFixed(1)),
    });

    if (idahoSet.has(pHome)) {
      eloHistoryByTeam.get(pHome).push({
        contestId: g.contestId,
        weekKey: g.weekKey,
        date: g.date,
        eloAfter: Number(postHome.toFixed(1)),
        delta: Number(deltaHome.toFixed(1)),
        result: resHome === 1 ? 'W' : resHome === 0 ? 'L' : 'T',
        teamScore: sHome,
        oppScore: sAway,
        oppName: g.away.schoolName || '',
        oppPath: pAway,
        isPlayoff: Boolean(g.isPlayoff),
        homeAway: g.isNeutral ? 'neutral' : 'home',
      });
    }
    if (idahoSet.has(pAway)) {
      eloHistoryByTeam.get(pAway).push({
        contestId: g.contestId,
        weekKey: g.weekKey,
        date: g.date,
        eloAfter: Number(postAway.toFixed(1)),
        delta: Number(deltaAway.toFixed(1)),
        result: resHome === 0 ? 'W' : resHome === 1 ? 'L' : 'T',
        teamScore: sAway,
        oppScore: sHome,
        oppName: g.home.schoolName || '',
        oppPath: pHome,
        isPlayoff: Boolean(g.isPlayoff),
        homeAway: g.isNeutral ? 'neutral' : 'away',
      });
    }
  }

  // Solve Colley & SRS
  const colleyRaw = solveLinearSystem(colleyA, colleyB);
  const srsRaw = solveLinearSystem(srsA, srsB);

  // Re-center Idaho SRS mean to 0.0 for intuitive point-spread interpretation
  const idahoIndices = poolTeams.map((t) => nodeIndex.get(t.teamPath)).filter((i) => i !== undefined);
  const srsMean =
    idahoIndices.length > 0
      ? idahoIndices.reduce((acc, idx) => acc + srsRaw[idx], 0) / idahoIndices.length
      : 0;

  // Build result objects for Idaho teams
  const results = poolTeams.map((t) => {
    const idx = nodeIndex.get(t.teamPath);
    const st = teamStats.get(t.teamPath) || {
      wins: 0,
      losses: 0,
      ties: 0,
      gamesPlayed: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      cappedMovSum: 0,
    };

    const srs = Number((srsRaw[idx] - srsMean).toFixed(2));
    const avgCappedMov = st.gamesPlayed > 0 ? st.cappedMovSum / st.gamesPlayed : 0;
    const srsSos = Number((srs - avgCappedMov).toFixed(2));
    const colley = Number(colleyRaw[idx].toFixed(4));
    const elo = Number((eloMap.get(t.teamPath) ?? ELO_START).toFixed(1));
    const eloHistory = eloHistoryByTeam.get(t.teamPath) || [];
    const lastEloDelta = eloHistory.length > 0 ? eloHistory[eloHistory.length - 1].delta : 0;

    const seq = st.resultsSeq || [];
    let streak = '—';
    if (seq.length > 0) {
      const lastRes = seq[seq.length - 1];
      let cnt = 0;
      for (let i = seq.length - 1; i >= 0; i--) {
        if (seq[i] === lastRes) cnt++;
        else break;
      }
      streak = `${lastRes}${cnt}`;
    }

    return {
      teamPath: t.teamPath,
      className: t.className,
      mpStateRank: typeof t.stateRank === 'number' ? t.stateRank : null,
      mpClassRank: typeof t.classRank === 'number' ? t.classRank : null,
      asOfRecord: st.ties > 0 ? `${st.wins}-${st.losses}-${st.ties}` : `${st.wins}-${st.losses}`,
      confRecord: `${st.confWins || 0}-${st.confLosses || 0}`,
      pointsFor: st.pointsFor || 0,
      pointsAgainst: st.pointsAgainst || 0,
      streak,
      asOfGamesPlayed: st.gamesPlayed,
      asOfPpg: st.gamesPlayed > 0 ? Number((st.pointsFor / st.gamesPlayed).toFixed(1)) : 0,
      asOfPapg: st.gamesPlayed > 0 ? Number((st.pointsAgainst / st.gamesPlayed).toFixed(1)) : 0,
      srs,
      srsSos,
      colley,
      elo,
      lastEloDelta,
      eloHistory,
    };
  });

  // Assign pool ranks for SRS, Colley, Elo, and Consensus
  const assignRanks = (list, field, rankField) => {
    const sorted = [...list].sort((a, b) => b[field] - a[field]);
    sorted.forEach((item, i) => {
      item[rankField] = i + 1;
    });
  };

  assignRanks(results, 'srs', 'srsRank');
  assignRanks(results, 'colley', 'colleyRank');
  assignRanks(results, 'elo', 'eloRank');

  // Consensus score = average rank across SRS, Colley, Elo, and MaxPreps (lower is better)
  const includeMp = !asOfWeekKey;
  const meanRanks = (vals) => {
    const valid = vals.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (!valid.length) return null;
    return Number((valid.reduce((s, v) => s + v, 0) / valid.length).toFixed(2));
  };

  for (const item of results) {
    item.consensusAvg = meanRanks([
      item.srsRank,
      item.colleyRank,
      item.eloRank,
      includeMp ? item.mpStateRank : null,
    ]);
  }
  const byConsensus = [...results].sort((a, b) => {
    if (a.consensusAvg !== b.consensusAvg) return a.consensusAvg - b.consensusAvg;
    return b.srs - a.srs;
  });
  byConsensus.forEach((item, i) => {
    item.consensusRank = i + 1;
  });

  // Also assign class ranks for each model
  const byClass = new Map();
  for (const item of results) {
    const c = item.className || 'OTHER';
    if (!byClass.has(c)) byClass.set(c, []);
    byClass.get(c).push(item);
  }
  for (const group of byClass.values()) {
    assignRanks(group, 'srs', 'srsClassRank');
    assignRanks(group, 'colley', 'colleyClassRank');
    assignRanks(group, 'elo', 'eloClassRank');
    for (const item of group) {
      item.consensusClassAvg = meanRanks([
        item.srsClassRank,
        item.colleyClassRank,
        item.eloClassRank,
        includeMp ? item.mpClassRank : null,
      ]);
    }
    const cSorted = [...group].sort((a, b) => {
      if (a.consensusClassAvg !== b.consensusClassAvg) return a.consensusClassAvg - b.consensusClassAvg;
      if (a.consensusRank !== b.consensusRank) return a.consensusRank - b.consensusRank;
      return b.srs - a.srs;
    });
    cSorted.forEach((item, i) => {
      item.consensusClassRank = i + 1;
    });
  }

  upsets.sort((a, b) => a.winnerWinProb - b.winnerWinProb);

  const byTeamPath = new Map(results.map((r) => [r.teamPath, r]));

  // Helper: round projected spread to clean 0.5 increments
  const roundHalf = (val) => Math.round(val * 2) / 2;

  // Build upcoming slate (unplayed Idaho-vs-Idaho games in the pool) with live SRS spreads & Elo win probs
  const upcomingSlate = games
    .filter((g) => !g.hasResult && idahoSet.has(g.away?.teamPath) && idahoSet.has(g.home?.teamPath))
    .map((g) => {
      const rHome = byTeamPath.get(g.home.teamPath);
      const rAway = byTeamPath.get(g.away.teamPath);
      const eloHfa = g.isNeutral ? 0 : ELO_HFA;
      const srsHfa = g.isNeutral ? 0 : SRS_HFA;
      const expHome = eloWinProbability(rHome?.elo ?? ELO_START, rAway?.elo ?? ELO_START, eloHfa);
      const homeFavored = expHome >= 0.5;
      const favSide = homeFavored ? g.home : g.away;
      const dogSide = homeFavored ? g.away : g.home;
      const rFav = homeFavored ? rHome : rAway;
      const rDog = homeFavored ? rAway : rHome;
      const favProb = Number(((homeFavored ? expHome : 1 - expHome) * 100).toFixed(1));
      const dogProb = Number((100 - favProb).toFixed(1));
      const rawSpreadFav = homeFavored
        ? (rHome?.srs ?? 0) - (rAway?.srs ?? 0) + srsHfa
        : (rAway?.srs ?? 0) - (rHome?.srs ?? 0) - srsHfa;

      return {
        contestId: g.contestId,
        date: g.date,
        weekKey: g.weekKey,
        isPlayoff: Boolean(g.isPlayoff),
        isNeutral: Boolean(g.isNeutral),
        favoriteWinProb: favProb,
        underdogWinProb: dogProb,
        projectedMargin: Math.max(0.5, roundHalf(Math.abs(rawSpreadFav))),
        favorite: {
          teamPath: favSide.teamPath,
          schoolName: favSide.schoolName,
          className: favSide.className || rFav?.className || null,
          classRank: rFav?.consensusClassRank ?? null,
          mascotUrl: favSide.mascotUrl || '',
          acronym: favSide.acronym || '',
        },
        underdog: {
          teamPath: dogSide.teamPath,
          schoolName: dogSide.schoolName,
          className: dogSide.className || rDog?.className || null,
          classRank: rDog?.consensusClassRank ?? null,
          mascotUrl: dogSide.mascotUrl || '',
          acronym: dogSide.acronym || '',
        },
      };
    })
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  // Attach solved SRS spread + class rank to completed snapshots for Season Rewind (Locks & Closest Calls)
  const rewindGames = completedIdahoSnapshots.map((s) => {
    const rFav = byTeamPath.get(s.favorite.teamPath);
    const rDog = byTeamPath.get(s.underdog.teamPath);
    const srsHfa = s.isNeutral ? 0 : SRS_HFA;
    const rawSpreadFav = s.homeFavored
      ? (rFav?.srs ?? 0) - (rDog?.srs ?? 0) + srsHfa
      : (rFav?.srs ?? 0) - (rDog?.srs ?? 0) - srsHfa;
    return {
      ...s,
      projectedMargin: Math.max(0.5, roundHalf(Math.abs(rawSpreadFav))),
      favorite: {
        ...s.favorite,
        classRank: rFav?.consensusClassRank ?? null,
      },
      underdog: {
        ...s.underdog,
        classRank: rDog?.consensusClassRank ?? null,
      },
    };
  });

  return {
    gamesAnalyzed: completedGames.length,
    byTeamPath,
    contestEloDeltas,
    upsets,
    upcomingSlate,
    rewindGames,
  };
}
