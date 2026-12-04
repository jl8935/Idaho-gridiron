import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getIdahoRankings, getScoreboard } from '../server/maxpreps.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_ROOT = path.resolve(__dirname, '..', 'public', 'data');

const seasonsArg = process.argv.slice(2).filter((a) => /^\d{2}-\d{2}$/.test(a));
const envSeasons = (process.env.SEASONS || '')
  .split(',')
  .map((s) => s.trim())
  .filter((s) => /^\d{2}-\d{2}$/.test(s));

const SEASONS = seasonsArg.length ? seasonsArg : envSeasons.length ? envSeasons : ['26-27'];
const FORCE_REFRESH = process.env.FORCE_REFRESH === '1' || process.argv.includes('--refresh');

async function exportSeason(season) {
  console.log(`[export] Fetching Idaho football rankings for ${season}...`);
  const rankings = await getIdahoRankings(season, { forceRefresh: FORCE_REFRESH });

  console.log(`[export] Fetching all 11-Man and 8-Man schedules for ${season}...`);
  const [sb11, sb8] = await Promise.all([
    getScoreboard({ season, classFilter: '11-MAN', forceRefresh: FORCE_REFRESH }),
    getScoreboard({ season, classFilter: '8-MAN', forceRefresh: FORCE_REFRESH }),
  ]);

  // Extract team colors & mascots discovered from schedules so Team Schedule & Compare have rich branding
  const teamExtras = {};
  const recordSide = (side) => {
    if (!side?.teamPath || teamExtras[side.teamPath]) return;
    teamExtras[side.teamPath] = {
      city: side.city || '',
      state: side.state || 'ID',
      mascot: side.mascot || '',
      primaryColor: side.primaryColor || '#1e293b',
      secondaryColor: side.secondaryColor || '#ffffff',
      teamUrl: side.teamUrl || '',
    };
  };

  for (const g of [...sb11.games, ...sb8.games]) {
    recordSide(g.away);
    recordSide(g.home);
  }

  const seasonDir = path.join(OUT_ROOT, season);
  await fs.mkdir(seasonDir, { recursive: true });

  const exportedAt = new Date().toISOString();

  const rankingsPayload = {
    season: rankings.season,
    lastUpdated: rankings.lastUpdated,
    availableSeasons: SEASONS.map((s) => {
      const [y1, y2] = s.split('-');
      return { label: `20${y1}–${y2}`, year: Number(`20${y1}`), season: s };
    }),
    classes: rankings.classes,
    counts: rankings.counts,
    teams: rankings.teams,
    exportedAt,
    staticMode: true,
  };

  const bundlePayload = {
    season: rankings.season,
    exportedAt,
    teamExtras,
    pools: {
      '11-man': {
        weeks: sb11.weeks,
        games: sb11.games,
      },
      '8-man': {
        weeks: sb8.weeks,
        games: sb8.games,
      },
    },
  };

  await fs.writeFile(
    path.join(seasonDir, 'rankings.json'),
    JSON.stringify(rankingsPayload),
    'utf8'
  );
  await fs.writeFile(
    path.join(seasonDir, 'bundle.json'),
    JSON.stringify(bundlePayload),
    'utf8'
  );

  console.log(
    `[export] Saved ${season}: ${rankings.counts.total} teams, ${sb11.games.length} 11-man games, ${sb8.games.length} 8-man games.`
  );
  return {
    season,
    exportedAt,
    totalTeams: rankings.counts.total,
    games11: sb11.games.length,
    games8: sb8.games.length,
  };
}

async function main() {
  await fs.mkdir(OUT_ROOT, { recursive: true });
  const results = [];
  for (const s of SEASONS) {
    results.push(await exportSeason(s));
  }

  const manifest = {
    defaultSeason: SEASONS[0],
    exportedAt: new Date().toISOString(),
    seasons: results,
  };
  await fs.writeFile(path.join(OUT_ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`[export] Done! Wrote manifest to ${path.join(OUT_ROOT, 'manifest.json')}`);
}

main().catch((err) => {
  console.error('[export] Failed:', err);
  process.exit(1);
});
