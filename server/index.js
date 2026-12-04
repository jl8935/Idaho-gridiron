import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  getIdahoRankings,
  getTeamSchedule,
  getScoreboard,
  getPowerRatings,
  getCachedPoolPowerRatings,
  compareTeams,
  normalizeTeamPath,
} from './maxpreps.js';
import { clearCache, getCacheStats } from './cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.use(express.json());

// Health & cache status
app.get('/api/health', async (_req, res) => {
  const cache = await getCacheStats();
  res.json({
    ok: true,
    service: 'Idaho Gridiron API',
    defaultSeason: '26-27',
    cache,
  });
});

// Idaho rankings (all 11-man + 8-man teams with class annotations)
app.get('/api/rankings', async (req, res) => {
  try {
    const season = req.query.season ? String(req.query.season) : '26-27';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await getIdahoRankings(season, { forceRefresh });
    res.json(data);
  } catch (err) {
    console.error('[api/rankings]', err);
    res.status(502).json({ error: err.message || 'Failed to load Idaho rankings from MaxPreps' });
  }
});

// Weekly scoreboard filtered by class ('6A', '5A', '4A', '3A', '2A', '1A', '11-MAN', '8-MAN', 'ALL')
app.get('/api/scoreboard', async (req, res) => {
  try {
    const season = req.query.season ? String(req.query.season) : '26-27';
    const classFilter = req.query.class ? String(req.query.class) : '6A';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await getScoreboard({ season, classFilter, forceRefresh });
    res.json(data);
  } catch (err) {
    console.error('[api/scoreboard]', err);
    res.status(502).json({ error: err.message || 'Failed to load weekly scoreboard' });
  }
});

// Power ratings (Damped SRS, Colley Matrix, Dynamic Elo, Consensus) + As-of-Week Time Machine
app.get('/api/power-ratings', async (req, res) => {
  try {
    const season = req.query.season ? String(req.query.season) : '26-27';
    const pool = req.query.pool ? String(req.query.pool) : '11-man';
    const asOfWeek = req.query.asOfWeek ? String(req.query.asOfWeek) : null;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await getPowerRatings({ season, pool, asOfWeek, forceRefresh });
    const { _contestEloDeltas, ...publicData } = data;
    res.json(publicData);
  } catch (err) {
    console.error('[api/power-ratings]', err);
    res.status(502).json({ error: err.message || 'Failed to compute power ratings' });
  }
});

// Single team full schedule + ranking metadata + Elo swings
app.get('/api/team/schedule', async (req, res) => {
  try {
    const teamPath = normalizeTeamPath(req.query.team);
    if (!teamPath) {
      return res.status(400).json({ error: 'Missing required ?team= parameter' });
    }
    const season = req.query.season ? String(req.query.season) : '26-27';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    const [rankingsData, schedule] = await Promise.all([
      getIdahoRankings(season).catch(() => ({ teams: [] })),
      getTeamSchedule(teamPath, season, { forceRefresh }),
    ]);

    const rankMap = new Map(rankingsData.teams.map((t) => [t.teamPath, t]));
    const rankInfo = rankMap.get(teamPath) || null;

    // Attach power ratings & per-game Elo deltas if pool is cached (or compute if requested)
    const pool = rankInfo?.teamSize === 8 ? '8-man' : '11-man';
    let powerTeam = null;
    let eloHistoryMap = new Map();
    try {
      const pr = await getCachedPoolPowerRatings(season, pool);
      if (pr) {
        powerTeam = pr.teams.find((t) => t.teamPath === teamPath) || null;
        if (powerTeam?.eloHistory) {
          eloHistoryMap = new Map(powerTeam.eloHistory.map((h) => [h.contestId, h]));
        }
      }
    } catch {
      // optional enrichment
    }

    // Enrich opponents with Idaho rank/class info + per-game Elo swing
    const enrichedGames = schedule.games.map((g) => {
      const oppRank = rankMap.get(g.opponent?.teamPath);
      const eloEntry = eloHistoryMap.get(g.contestId) || null;
      return {
        ...g,
        eloDelta: eloEntry?.delta ?? null,
        eloAfter: eloEntry?.eloAfter ?? null,
        opponent: {
          ...g.opponent,
          className: oppRank?.className || null,
          classRank: oppRank?.classRank || null,
          stateRank: oppRank?.stateRank || null,
          overall: oppRank?.overall || null,
          rating: oppRank?.rating ?? null,
          isIdaho: g.opponent?.state === 'ID' || Boolean(oppRank),
        },
      };
    });

    res.json({
      ...schedule,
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
      games: enrichedGames,
    });
  } catch (err) {
    console.error('[api/team/schedule]', err);
    res.status(502).json({ error: err.message || 'Failed to load team schedule' });
  }
});

// Head-to-head matchup comparison
app.get('/api/compare', async (req, res) => {
  try {
    const teamA = normalizeTeamPath(req.query.teamA);
    const teamB = normalizeTeamPath(req.query.teamB);
    if (!teamA || !teamB) {
      return res.status(400).json({ error: 'Both ?teamA= and ?teamB= parameters are required' });
    }
    const season = req.query.season ? String(req.query.season) : '26-27';
    const data = await compareTeams(teamA, teamB, season);
    res.json(data);
  } catch (err) {
    console.error('[api/compare]', err);
    res.status(502).json({ error: err.message || 'Failed to compare teams' });
  }
});

// Clear cache to force fresh live pull
app.post('/api/cache/clear', async (_req, res) => {
  await clearCache();
  const cache = await getCacheStats();
  res.json({ ok: true, cache });
});

// Serve built frontend in production mode
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Idaho Gridiron server running at http://localhost:${PORT}`);
});
