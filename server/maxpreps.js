import { getCached, setCached } from './cache.js';
import { computePoolRatings, eloWinProbability } from './ratings.js';

const ORIGIN = 'https://www.maxpreps.com';
const DEFAULT_SEASON = '26-27';

const HEADERS = {
  'User-Agent': 'IdahoGridironDashboard/1.0 (local personal dashboard)',
  Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const EIGHT_MAN_CLASSES = new Set(['Class 2A', 'Class 1A', '2A', '1A']);
const CLASS_ORDER = ['6A', '5A', '4A', '3A', '2A', '1A'];

const RANKINGS_TTL = 30 * 60 * 1000; // 30 minutes
const SCHEDULE_TTL = 30 * 60 * 1000; // 30 minutes
const BUILD_ID_TTL = 6 * 60 * 60 * 1000; // 6 hours

let inFlightRequests = new Map();

function dedupeInFlight(key, fn) {
  if (inFlightRequests.has(key)) return inFlightRequests.get(key);
  const promise = fn().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export function normalizeTeamPath(urlOrPath) {
  if (!urlOrPath) return '';
  let p = String(urlOrPath).trim();
  p = p.replace(/^https?:\/\/(www\.)?maxpreps\.com\//i, '');
  p = p.split('?')[0].split('#')[0];
  p = p.replace(/^\/+|\/+$/g, '');
  // Strip trailing /schedule, /rankings, /roster, or season segment like /26-27/schedule
  p = p.replace(/\/(\d{2}-\d{2}\/)?(schedule|rankings|roster|standings|stats)$/i, '');
  return p.toLowerCase();
}

export function shortClassName(rawName) {
  if (!rawName) return 'Unclassified';
  const m = String(rawName).match(/(\dA)/i);
  return m ? m[1].toUpperCase() : String(rawName).trim();
}

function extractNextData(html) {
  const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) {
    throw new Error('Could not find __NEXT_DATA__ in MaxPreps HTML response');
  }
  return JSON.parse(match[1]);
}

async function fetchHtmlPageProps(pagePath, queryParams = {}) {
  const clean = pagePath.replace(/^\/+|\/+$/g, '');
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const url = `${ORIGIN}/${clean}/${suffix}`;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) {
    const err = new Error(`MaxPreps HTTP ${res.status} for ${url}`);
    err.status = res.status;
    throw err;
  }
  const html = await res.text();
  const nextData = extractNextData(html);
  if (nextData?.buildId) {
    await setCached('maxpreps_build_id', nextData.buildId, BUILD_ID_TTL);
  }
  return {
    buildId: nextData.buildId,
    pageProps: nextData?.props?.pageProps || {},
  };
}

export async function getBuildId(forceRefresh = false) {
  if (!forceRefresh) {
    const cached = await getCached('maxpreps_build_id');
    if (cached.hit && cached.value) return cached.value;
  }
  return dedupeInFlight('build_id', async () => {
    const { buildId } = await fetchHtmlPageProps('id/football/rankings/1');
    if (!buildId) throw new Error('Unable to resolve MaxPreps buildId');
    await setCached('maxpreps_build_id', buildId, BUILD_ID_TTL);
    return buildId;
  });
}

export async function fetchMaxPrepsPage(pagePath, queryParams = {}, { retries = 1 } = {}) {
  const clean = pagePath.replace(/^\/+|\/+$/g, '');
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  try {
    const buildId = await getBuildId(false);
    const url = `${ORIGIN}/_next/data/${buildId}/${clean}.json${suffix}`;
    const res = await fetch(url, {
      headers: {
        ...HEADERS,
        Accept: 'application/json',
      },
    });
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (json?.pageProps) return json.pageProps;
      }
    }
    if (res.status === 404 && retries > 0) {
      await getBuildId(true);
      return fetchMaxPrepsPage(pagePath, queryParams, { retries: retries - 1 });
    }
  } catch {
    // Fallback to HTML __NEXT_DATA__
  }

  const { pageProps } = await fetchHtmlPageProps(clean, queryParams);
  return pageProps;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current], current);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

function seasonSlugForPath(season, isCurrentSeason) {
  if (!season || isCurrentSeason) return '';
  return `${season}/`;
}

async function fetchPaginatedRankings(basePath, queryParams = {}) {
  const firstPage = await fetchMaxPrepsPage(`${basePath}/1`, queryParams);
  const listData = firstPage?.rankingsListData;
  if (!listData || !Array.isArray(listData.rankings)) {
    return { rankings: [], totalCount: 0, lastUpdated: null, rawFirstPage: firstPage };
  }
  const all = [...listData.rankings];
  const totalCount = Number(listData.totalCount || all.length);
  const pageSize = all.length || 25;
  const totalPages = Math.ceil(totalCount / pageSize);

  if (totalPages > 1) {
    const extraPages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const pages = await runPool(extraPages, 4, async (p) => {
      try {
        const data = await fetchMaxPrepsPage(`${basePath}/${p}`, queryParams);
        return data?.rankingsListData?.rankings || [];
      } catch {
        return [];
      }
    });
    for (const rows of pages) {
      all.push(...rows);
    }
  }

  return {
    rankings: all,
    totalCount,
    lastUpdated: listData.lastUpdated || null,
    year: listData.year || null,
    rawFirstPage: firstPage,
  };
}

function normalizeTeamRow(row, extra = {}) {
  const teamPath = normalizeTeamPath(row.teamLink || row.teamPath);
  return {
    schoolId: row.schoolId,
    schoolName: row.schoolName,
    schoolFormattedName: row.schoolFormattedName,
    acronym: row.schoolNameAcronym || '',
    mascotUrl: row.schoolMascotUrl || '',
    stateCode: row.stateCode || 'ID',
    overall: row.overall || '0-0',
    rating: typeof row.rating === 'number' ? Number(row.rating.toFixed(2)) : Number(row.rating || 0),
    strength: typeof row.strength === 'number' ? Number(row.strength.toFixed(2)) : Number(row.strength || 0),
    movement: row.movement ?? '0',
    teamSize: row.teamSize || extra.teamSize || 11,
    teamLink: row.teamLink || `${ORIGIN}/${teamPath}/`,
    teamPath,
    lastUpdated: row.lastUpdated || null,
    stateRank: extra.stateRank ?? row.rank ?? null,
    className: extra.className ?? null,
    classRank: extra.classRank ?? null,
    divisionId: extra.divisionId ?? null,
  };
}

export async function getIdahoRankings(season = DEFAULT_SEASON, { forceRefresh = false } = {}) {
  const cleanSeason = season || DEFAULT_SEASON;
  const cacheKey = `idaho_rankings_${cleanSeason}`;

  if (!forceRefresh) {
    const cached = await getCached(cacheKey);
    if (cached.hit) {
      return { ...cached.value, fromCache: true, cachedAt: new Date(cached.savedAt).toISOString() };
    }
  }

  return dedupeInFlight(cacheKey, async () => {
    // 1. Discover current season + divisions + available seasons from Idaho state rankings page
    const isDefault = cleanSeason === DEFAULT_SEASON;
    const baseStatePath = isDefault ? 'id/football/rankings' : `id/football/${cleanSeason}/rankings`;

    let state11;
    try {
      state11 = await fetchPaginatedRankings(baseStatePath);
    } catch {
      // Fallback if default URL differs
      state11 = await fetchPaginatedRankings(`id/football/${cleanSeason}/rankings`);
    }

    const firstProps = state11.rawFirstPage || {};
    const store = firstProps.initRankingsStoreData || {};
    const detectedSeason = /^\d{2}-\d{2}$/.test(state11.year || '') ? state11.year : cleanSeason;

    const yearOptions = (store.yearOptions || []).slice(0, 6).map((opt) => {
      const yr = Number(opt.label);
      const slug = Number.isFinite(yr) ? `${String(yr).slice(-2)}-${String(yr + 1).slice(-2)}` : opt.label;
      return {
        label: Number.isFinite(yr) ? `${yr}–${String(yr + 1).slice(-2)}` : opt.label,
        year: yr,
        season: slug,
      };
    });

    const rawDivisions = store?.currentStateContexts?.stateDivisions || [];

    // 2. Fetch 8-man overall state rankings too
    let state8 = { rankings: [], totalCount: 0 };
    try {
      state8 = await fetchPaginatedRankings(baseStatePath, { teamsize: 8 });
    } catch {
      // ignore if 8-man unavailable
    }

    // 3. Fetch every Idaho class (6A, 5A, 4A, 3A, 2A, 1A) in parallel
    const divisionResults = await runPool(rawDivisions, 6, async (div) => {
      const code = shortClassName(div.name);
      const slug = div.name.toLowerCase().replace(/\s+/g, '-');
      const primaryTeamSize = EIGHT_MAN_CLASSES.has(div.name) || EIGHT_MAN_CLASSES.has(code) ? 8 : 11;
      const altTeamSize = primaryTeamSize === 8 ? 11 : 8;
      const divPath = `id/football/${detectedSeason}/class/${slug}/rankings`;

      let res = null;
      for (const ts of [primaryTeamSize, altTeamSize]) {
        try {
          const query =
            ts === 8
              ? { statedivisionid: div.divisionId, teamsize: 8 }
              : { statedivisionid: div.divisionId };
          const attempt = await fetchPaginatedRankings(divPath, query);
          if (attempt.rankings.length > 0) {
            res = { ...attempt, teamSize: ts };
            break;
          }
        } catch {
          // try alternate team size
        }
      }

      return {
        code,
        name: div.name,
        divisionId: div.divisionId,
        teamSize: res?.teamSize || primaryTeamSize,
        totalCount: res?.totalCount || 0,
        rankings: res?.rankings || [],
      };
    });

    // Build lookup by schoolId for class metadata
    const classLookup = new Map();
    const classesSummary = [];

    for (const div of divisionResults) {
      if (div.rankings.length === 0) continue;
      classesSummary.push({
        code: div.code,
        name: div.name,
        divisionId: div.divisionId,
        teamSize: div.teamSize,
        count: div.rankings.length,
      });
      for (const row of div.rankings) {
        classLookup.set(row.schoolId, {
          className: div.code,
          classFullName: div.name,
          classRank: row.rank,
          divisionId: div.divisionId,
          teamSize: div.teamSize,
        });
      }
    }

    classesSummary.sort((a, b) => {
      const ia = CLASS_ORDER.indexOf(a.code);
      const ib = CLASS_ORDER.indexOf(b.code);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    // Combine 11-man and 8-man teams, attaching class info
    const teamsMap = new Map();

    for (const row of state11.rankings) {
      const cls = classLookup.get(row.schoolId) || {};
      const team = normalizeTeamRow(row, {
        stateRank: row.rank,
        teamSize: 11,
        className: cls.className || null,
        classRank: cls.classRank || null,
        divisionId: cls.divisionId || null,
      });
      teamsMap.set(team.teamPath, team);
    }

    for (const row of state8.rankings) {
      const cls = classLookup.get(row.schoolId) || {};
      const team = normalizeTeamRow(row, {
        stateRank: row.rank,
        teamSize: 8,
        className: cls.className || null,
        classRank: cls.classRank || null,
        divisionId: cls.divisionId || null,
      });
      if (!teamsMap.has(team.teamPath)) {
        teamsMap.set(team.teamPath, team);
      }
    }

    // Ensure any team that appeared in a class page but not overall state list is still included
    for (const div of divisionResults) {
      for (const row of div.rankings) {
        const tp = normalizeTeamPath(row.teamLink);
        if (!teamsMap.has(tp)) {
          teamsMap.set(
            tp,
            normalizeTeamRow(row, {
              stateRank: null,
              teamSize: div.teamSize,
              className: div.code,
              classRank: row.rank,
              divisionId: div.divisionId,
            })
          );
        }
      }
    }

    const teams = Array.from(teamsMap.values()).sort((a, b) => {
      if (a.teamSize !== b.teamSize) return b.teamSize - a.teamSize;
      return (a.stateRank ?? 999) - (b.stateRank ?? 999);
    });

    const payload = {
      season: detectedSeason,
      lastUpdated: state11.lastUpdated || new Date().toISOString(),
      availableSeasons: yearOptions,
      classes: classesSummary,
      counts: {
        total: teams.length,
        elevenMan: teams.filter((t) => t.teamSize === 11).length,
        eightMan: teams.filter((t) => t.teamSize === 8).length,
      },
      teams,
    };

    const entry = await setCached(cacheKey, payload, RANKINGS_TTL);
    return { ...payload, fromCache: false, cachedAt: new Date(entry.savedAt).toISOString() };
  });
}

function parseHexColor(val, fallback) {
  if (!val || typeof val !== 'string') return fallback;
  const clean = val.replace(/^#/, '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean}`;
  return fallback;
}

function decodeHomeAway(code) {
  if (code === 0) return 'home';
  if (code === 1) return 'away';
  if (code === 2) return 'neutral';
  return 'unknown';
}

function detectGameType(summary, tournamentInfo) {
  if (tournamentInfo?.isTournamentPlayOff) return 'playoff';
  const s = (summary || '').toLowerCase();
  if (s.includes('playoff') || s.includes('championship') || s.includes('tournament')) return 'playoff';
  if (s.includes('non-conference')) return 'non-conference';
  if (s.includes('conference')) return 'conference';
  return 'regular';
}

/**
 * Group any date into its Wed–Tue football week keyed by the Friday (YYYY-MM-DD) of that week.
 */
export function getFootballWeekFriday(dateStr) {
  if (!dateStr) return null;
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  // Offset to the Friday of the Wed–Tue week:
  // Wed(3) -> +2, Thu(4) -> +1, Fri(5) -> 0, Sat(6) -> -1, Sun(0) -> -2, Mon(1) -> -3, Tue(2) -> -4
  const offsetMap = { 3: 2, 4: 1, 5: 0, 6: -1, 0: -2, 1: -3, 2: -4 };
  d.setUTCDate(d.getUTCDate() + offsetMap[dow]);
  return d.toISOString().slice(0, 10);
}

function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}`;
}

function decodeContestTeam(t) {
  if (!Array.isArray(t)) return null;
  const teamUrl = t[13] || '';
  const teamPath = normalizeTeamPath(teamUrl);
  return {
    schoolId: t[1] || null,
    result: t[5] || null,
    score: typeof t[6] === 'number' ? t[6] : null,
    homeAway: decodeHomeAway(t[11]),
    teamUrl,
    teamPath,
    schoolName: t[14] || 'TBA',
    city: t[15] || '',
    state: t[16] || '',
    formattedName: t[19] || t[14] || 'TBA',
    mascotUrl: t[20] || '',
    mascot: t[21] || '',
    primaryColor: parseHexColor(t[22], '#1e293b'),
    secondaryColor: parseHexColor(t[23], '#ffffff'),
    acronym: t[24] || '',
  };
}

export async function getTeamSchedule(teamPathInput, season = DEFAULT_SEASON, { forceRefresh = false } = {}) {
  const teamPath = normalizeTeamPath(teamPathInput);
  const cleanSeason = season || DEFAULT_SEASON;
  const cacheKey = `schedule_${cleanSeason}_${teamPath}`;

  if (!forceRefresh) {
    const cached = await getCached(cacheKey);
    if (cached.hit) {
      return { ...cached.value, fromCache: true, cachedAt: new Date(cached.savedAt).toISOString() };
    }
  }

  return dedupeInFlight(cacheKey, async () => {
    const isDefault = cleanSeason === DEFAULT_SEASON;
    const schedulePath = isDefault ? `${teamPath}/schedule` : `${teamPath}/${cleanSeason}/schedule`;

    let pageProps;
    try {
      pageProps = await fetchMaxPrepsPage(schedulePath);
    } catch {
      pageProps = await fetchMaxPrepsPage(`${teamPath}/schedule`);
    }

    const rawContests = Array.isArray(pageProps.contests) ? pageProps.contests : [];
    const rawTournaments = Array.isArray(pageProps.tournaments) ? pageProps.tournaments : [];
    const tournamentByContest = new Map();
    for (const tr of rawTournaments) {
      if (tr?.contestId) tournamentByContest.set(tr.contestId, tr);
    }

    const teamContext = pageProps.teamContext || {};
    const schoolId = pageProps.schoolId || teamContext.schoolId || null;

    const games = [];
    let wins = 0;
    let losses = 0;
    let ties = 0;
    let pointsFor = 0;
    let pointsAgainst = 0;
    let homeWins = 0;
    let homeLosses = 0;
    let awayWins = 0;
    let awayLosses = 0;

    let selfMeta = null;

    for (const c of rawContests) {
      if (!Array.isArray(c)) continue;
      const isDeleted = Boolean(c[3]);
      if (isDeleted) continue;

      const contestId = c[1];
      const hasResult = Boolean(c[4]);
      const location = c[5] || '';
      const date = c[11] || null;
      const canonicalUrl = c[18] || null;
      const isDateTba = Boolean(c[19]);
      const isTimeTba = Boolean(c[20]);
      const summary = c[29] || '';
      const ticketsUrl = c[35] || null;
      const streamUrl = c[36] || null;
      const tournament = tournamentByContest.get(contestId) || null;
      const gameType = detectGameType(summary, tournament);
      const weekKey = getFootballWeekFriday(date);

      const pair = Array.isArray(c[0]) ? c[0].map(decodeContestTeam).filter(Boolean) : [];
      if (pair.length < 2) continue;

      // Identify which side is "this team"
      let self = pair.find((p) => (schoolId && p.schoolId === schoolId) || p.teamPath === teamPath);
      if (!self) self = pair[0];
      const opp = pair.find((p) => p !== self) || pair[1];

      if (!selfMeta && self) {
        selfMeta = {
          schoolId: self.schoolId,
          schoolName: self.schoolName,
          formattedName: self.formattedName,
          city: self.city,
          state: self.state,
          mascot: self.mascot,
          mascotUrl: self.mascotUrl,
          primaryColor: self.primaryColor,
          secondaryColor: self.secondaryColor,
          acronym: self.acronym,
          teamPath: self.teamPath || teamPath,
          teamUrl: self.teamUrl,
        };
      }

      if (hasResult && self.score !== null && opp.score !== null) {
        pointsFor += self.score;
        pointsAgainst += opp.score;
        if (self.result === 'W') {
          wins++;
          if (self.homeAway === 'home') homeWins++;
          else if (self.homeAway === 'away') awayWins++;
        } else if (self.result === 'L') {
          losses++;
          if (self.homeAway === 'home') homeLosses++;
          else if (self.homeAway === 'away') awayLosses++;
        } else if (self.result === 'T') {
          ties++;
        }
      }

      games.push({
        contestId,
        date,
        weekKey,
        hasResult,
        isDateTba,
        isTimeTba,
        location,
        summary,
        gameType,
        isPlayoff: gameType === 'playoff',
        tournamentName: tournament?.tournamentName || null,
        bracketName: tournament?.bracketName || null,
        canonicalUrl,
        ticketsUrl,
        streamUrl,
        homeAway: self.homeAway,
        result: self.result,
        teamScore: self.score,
        opponentScore: opp.score,
        margin: self.score !== null && opp.score !== null ? self.score - opp.score : null,
        team: self,
        opponent: opp,
      });
    }

    games.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // Build chronological week numbers for this team's games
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

    const payload = {
      teamPath,
      season: cleanSeason,
      team: selfMeta,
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

    const entry = await setCached(cacheKey, payload, SCHEDULE_TTL);
    return { ...payload, fromCache: false, cachedAt: new Date(entry.savedAt).toISOString() };
  });
}

function labelWeeks(weekKeys, gamesByWeek) {
  const sorted = [...weekKeys].sort();
  if (sorted.length === 0) return [];

  // Identify playoff weeks vs regular weeks
  const playoffWeekKeys = sorted.filter((wk) => {
    const list = gamesByWeek.get(wk) || [];
    const playoffCount = list.filter((g) => g.isPlayoff).length;
    return playoffCount > 0 && playoffCount >= list.length * 0.4;
  });

  // Check if the earliest week is a light "Week 0" (e.g., mid-August with fewer games than next week)
  const firstCount = (gamesByWeek.get(sorted[0]) || []).length;
  const secondCount = sorted.length > 1 ? (gamesByWeek.get(sorted[1]) || []).length : firstCount;
  const firstMonthDay = sorted[0]?.slice(5) || '';
  const hasWeekZero = firstMonthDay <= '08-23' && firstCount < secondCount * 0.65;

  let regularIdx = hasWeekZero ? 0 : 1;
  const totalPlayoffWeeks = playoffWeekKeys.length;

  return sorted.map((wk) => {
    const games = gamesByWeek.get(wk) || [];
    const playoffPos = playoffWeekKeys.indexOf(wk);
    const dateLabel = formatShortDate(wk);
    let label;
    let shortLabel;
    let isPlayoffWeek = false;

    if (playoffPos !== -1) {
      isPlayoffWeek = true;
      const fromEnd = totalPlayoffWeeks - 1 - playoffPos;
      if (fromEnd === 0) {
        shortLabel = 'Finals';
        label = `State Finals · ${dateLabel}`;
      } else if (fromEnd === 1) {
        shortLabel = 'Semis';
        label = `Semifinals · ${dateLabel}`;
      } else if (fromEnd === 2) {
        shortLabel = 'Quarters';
        label = `Quarterfinals · ${dateLabel}`;
      } else {
        shortLabel = `Playoffs Rd ${playoffPos + 1}`;
        label = `Playoffs Rd ${playoffPos + 1} · ${dateLabel}`;
      }
    } else {
      shortLabel = `Wk ${regularIdx}`;
      label = `Week ${regularIdx} · ${dateLabel}`;
      regularIdx++;
    }

    return {
      weekKey: wk,
      shortLabel,
      label,
      dateLabel,
      isPlayoffWeek,
      gameCount: games.length,
    };
  });
}

export async function getScoreboard({
  season = DEFAULT_SEASON,
  classFilter = '6A',
  forceRefresh = false,
} = {}) {
  const cleanSeason = season || DEFAULT_SEASON;
  const normClass = (classFilter || '6A').toUpperCase();
  const cacheKey = `scoreboard_${cleanSeason}_${normClass}`;

  if (!forceRefresh) {
    const cached = await getCached(cacheKey);
    if (cached.hit) {
      return { ...cached.value, fromCache: true, cachedAt: new Date(cached.savedAt).toISOString() };
    }
  }

  return dedupeInFlight(cacheKey, async () => {
    const rankingsData = await getIdahoRankings(cleanSeason, { forceRefresh });
    const teamByPath = new Map(rankingsData.teams.map((t) => [t.teamPath, t]));

    let targetTeams;
    if (normClass === 'ALL') {
      targetTeams = rankingsData.teams;
    } else if (normClass === '11-MAN') {
      targetTeams = rankingsData.teams.filter((t) => t.teamSize === 11);
    } else if (normClass === '8-MAN') {
      targetTeams = rankingsData.teams.filter((t) => t.teamSize === 8);
    } else {
      targetTeams = rankingsData.teams.filter((t) => t.className === normClass);
    }

    // Fetch schedules with bounded concurrency
    const schedules = await runPool(targetTeams, 10, async (team) => {
      try {
        return await getTeamSchedule(team.teamPath, cleanSeason, { forceRefresh });
      } catch {
        return null;
      }
    });

    // Deduplicate contests by contestId
    const contestsMap = new Map();

    for (const sched of schedules) {
      if (!sched?.games) continue;
      for (const g of sched.games) {
        if (!g.contestId || !g.weekKey) continue;
        if (contestsMap.has(g.contestId)) continue;

        const tA = g.team;
        const tB = g.opponent;
        // Order as away @ home (or alphabetical if neutral)
        let awayTeam, homeTeam;
        if (tA.homeAway === 'home') {
          homeTeam = tA;
          awayTeam = tB;
        } else if (tB.homeAway === 'home') {
          homeTeam = tB;
          awayTeam = tA;
        } else {
          awayTeam = tA;
          homeTeam = tB;
        }

        const enrich = (side) => {
          const rankInfo = teamByPath.get(side.teamPath);
          return {
            ...side,
            className: rankInfo?.className || null,
            classRank: rankInfo?.classRank || null,
            stateRank: rankInfo?.stateRank || null,
            overall: rankInfo?.overall || null,
            rating: rankInfo?.rating ?? null,
            teamSize: rankInfo?.teamSize || null,
            isIdaho: side.state === 'ID' || Boolean(rankInfo),
          };
        };

        const enrichedAway = enrich(awayTeam);
        const enrichedHome = enrich(homeTeam);
        const classesInvolved = Array.from(
          new Set([enrichedAway.className, enrichedHome.className].filter(Boolean))
        );

        const scoreDiff =
          g.hasResult && enrichedAway.score !== null && enrichedHome.score !== null
            ? Math.abs(enrichedAway.score - enrichedHome.score)
            : null;

        contestsMap.set(g.contestId, {
          contestId: g.contestId,
          date: g.date,
          weekKey: g.weekKey,
          hasResult: g.hasResult,
          isNeutral: enrichedAway.homeAway === 'neutral' || enrichedHome.homeAway === 'neutral',
          location: g.location,
          summary: g.summary,
          gameType: g.gameType,
          isPlayoff: g.isPlayoff,
          tournamentName: g.tournamentName,
          bracketName: g.bracketName,
          canonicalUrl: g.canonicalUrl,
          scoreDiff,
          isCloseGame: scoreDiff !== null && scoreDiff <= 8,
          classesInvolved,
          away: enrichedAway,
          home: enrichedHome,
        });
      }
    }

    const games = Array.from(contestsMap.values()).sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      // Highest-rated matchup first within same kickoff time
      const rA = Math.max(a.home.rating || 0, a.away.rating || 0);
      const rB = Math.max(b.home.rating || 0, b.away.rating || 0);
      return rB - rA;
    });

    const gamesByWeek = new Map();
    for (const game of games) {
      if (!gamesByWeek.has(game.weekKey)) gamesByWeek.set(game.weekKey, []);
      gamesByWeek.get(game.weekKey).push(game);
    }

    const weeks = labelWeeks(Array.from(gamesByWeek.keys()), gamesByWeek);
    const weekLabelMap = new Map(weeks.map((w) => [w.weekKey, w]));

    for (const game of games) {
      const w = weekLabelMap.get(game.weekKey);
      game.weekLabel = w?.label || game.weekKey;
      game.weekShortLabel = w?.shortLabel || game.weekKey;
    }

    const payload = {
      season: cleanSeason,
      classFilter: normClass,
      teamCountLoaded: targetTeams.length,
      totalGames: games.length,
      weeks,
      games,
    };

    const entry = await setCached(cacheKey, payload, SCHEDULE_TTL);
    return { ...payload, fromCache: false, cachedAt: new Date(entry.savedAt).toISOString() };
  });
}

export async function getPowerRatings({
  season = DEFAULT_SEASON,
  pool = '11-man',
  asOfWeek = null,
  forceRefresh = false,
} = {}) {
  const cleanSeason = season || DEFAULT_SEASON;
  const normPool = String(pool || '11-man').toLowerCase() === '8-man' ? '8-man' : '11-man';
  const targetSize = normPool === '8-man' ? 8 : 11;
  const classFilter = normPool === '8-man' ? '8-MAN' : '11-MAN';

  const [rankingsData, scoreboard] = await Promise.all([
    getIdahoRankings(cleanSeason, { forceRefresh }),
    getScoreboard({ season: cleanSeason, classFilter, forceRefresh }),
  ]);

  const poolTeams = rankingsData.teams.filter((t) => t.teamSize === targetSize);
  const weekKey = asOfWeek && asOfWeek !== 'FINAL' && asOfWeek !== 'ALL' ? String(asOfWeek) : null;

  const computed = computePoolRatings(poolTeams, scoreboard.games, { asOfWeekKey: weekKey });

  const enrichedTeams = poolTeams.map((t) => {
    const r = computed.byTeamPath.get(t.teamPath) || {};
    return {
      ...t,
      asOfRecord: r.asOfRecord ?? t.overall,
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

  const activeWeekMeta = weekKey
    ? scoreboard.weeks.find((w) => w.weekKey === weekKey) || null
    : null;

  return {
    season: cleanSeason,
    pool: normPool,
    asOfWeek: weekKey,
    asOfWeekLabel: activeWeekMeta ? activeWeekMeta.label : 'Full Season (Final)',
    isTimeMachine: Boolean(weekKey),
    gamesAnalyzed: computed.gamesAnalyzed,
    weeks: scoreboard.weeks,
    fromCache: scoreboard.fromCache,
    cachedAt: scoreboard.cachedAt,
    teams: enrichedTeams,
    upsets: computed.upsets || [],
    upcomingSlate: computed.upcomingSlate || [],
    rewindGames: computed.rewindGames || [],
    _contestEloDeltas: computed.contestEloDeltas,
  };
}

export async function getCachedPoolPowerRatings(season = DEFAULT_SEASON, pool = '11-man') {
  const cleanSeason = season || DEFAULT_SEASON;
  const normPool = String(pool || '11-man').toLowerCase() === '8-man' ? '8-man' : '11-man';
  const classFilter = normPool === '8-man' ? '8-MAN' : '11-MAN';
  const sbCache = await getCached(`scoreboard_${cleanSeason}_${classFilter}`, { allowStale: true });
  if (!sbCache.hit) return null;
  return getPowerRatings({ season: cleanSeason, pool: normPool, asOfWeek: null, forceRefresh: false });
}

export async function compareTeams(teamAPath, teamBPath, season = DEFAULT_SEASON) {
  const pathA = normalizeTeamPath(teamAPath);
  const pathB = normalizeTeamPath(teamBPath);
  const cleanSeason = season || DEFAULT_SEASON;

  const [rankingsData, schedA, schedB] = await Promise.all([
    getIdahoRankings(cleanSeason),
    getTeamSchedule(pathA, cleanSeason),
    getTeamSchedule(pathB, cleanSeason),
  ]);

  const rankMap = new Map(rankingsData.teams.map((t) => [t.teamPath, t]));
  const sizeA = rankMap.get(pathA)?.teamSize ?? 11;
  const sizeB = rankMap.get(pathB)?.teamSize ?? 11;

  // Load power ratings for the relevant pool(s)
  const poolsNeeded = new Set([sizeA === 8 ? '8-man' : '11-man', sizeB === 8 ? '8-man' : '11-man']);
  const powerMap = new Map();
  await Promise.all(
    Array.from(poolsNeeded).map(async (p) => {
      try {
        const pr = await getPowerRatings({ season: cleanSeason, pool: p });
        for (const t of pr.teams) powerMap.set(t.teamPath, t);
      } catch {
        // ignore if pool ratings fail
      }
    })
  );

  const enrichScheduleTeam = (sched, fallbackPath) => {
    const key = sched.teamPath || fallbackPath;
    const r = rankMap.get(key) || {};
    const pr = powerMap.get(key) || {};
    return {
      teamPath: key,
      schoolName: r.schoolName || sched.team?.schoolName || fallbackPath,
      schoolFormattedName: r.schoolFormattedName || sched.team?.formattedName || fallbackPath,
      mascot: sched.team?.mascot || '',
      mascotUrl: r.mascotUrl || sched.team?.mascotUrl || '',
      primaryColor: sched.team?.primaryColor || '#1e293b',
      secondaryColor: sched.team?.secondaryColor || '#ffffff',
      overall: r.overall || `${sched.stats.wins}-${sched.stats.losses}`,
      rating: r.rating ?? null,
      strength: r.strength ?? null,
      stateRank: r.stateRank ?? null,
      className: r.className ?? null,
      classRank: r.classRank ?? null,
      teamSize: r.teamSize ?? 11,
      srs: pr.srs ?? null,
      srsSos: pr.srsSos ?? null,
      srsRank: pr.srsRank ?? null,
      colley: pr.colley ?? null,
      colleyRank: pr.colleyRank ?? null,
      elo: pr.elo ?? null,
      eloRank: pr.eloRank ?? null,
      consensusRank: pr.consensusRank ?? null,
      stats: sched.stats,
      games: sched.games,
    };
  };

  const teamA = enrichScheduleTeam(schedA, pathA);
  const teamB = enrichScheduleTeam(schedB, pathB);

  // Direct meetings
  const directMeetings = schedA.games
    .filter((g) => g.opponent?.teamPath === pathB)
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

  // Common opponents
  const oppMapA = new Map();
  for (const g of schedA.games) {
    const oppPath = g.opponent?.teamPath;
    if (!oppPath || oppPath === pathB) continue;
    if (!oppMapA.has(oppPath)) oppMapA.set(oppPath, []);
    oppMapA.get(oppPath).push(g);
  }

  const oppMapB = new Map();
  for (const g of schedB.games) {
    const oppPath = g.opponent?.teamPath;
    if (!oppPath || oppPath === pathA) continue;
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
    season: cleanSeason,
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
