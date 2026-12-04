import {
  clearStaticMemoryCache,
  loadStaticRankings,
  loadStaticPowerRatings,
  loadStaticScoreboard,
  loadStaticTeamSchedule,
  loadStaticCompare,
} from './staticEngine.js';

const BASE = '/api';

// Auto-detect whether a live backend API is running or we are hosted as a static website (Cloudflare Pages / GitHub Pages)
let modePromise = null;

async function detectMode() {
  if (import.meta.env.VITE_STATIC_MODE === 'true') return 'static';
  if (!modePromise) {
    modePromise = fetch(`${BASE}/health`, { method: 'GET' })
      .then((res) => (res.ok ? 'api' : 'static'))
      .catch(() => 'static');
  }
  return modePromise;
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchRankings(season = '26-27', refresh = false) {
  if ((await detectMode()) === 'static') {
    return loadStaticRankings(season, refresh);
  }
  const qs = new URLSearchParams({ season });
  if (refresh) qs.set('refresh', '1');
  return request(`/rankings?${qs.toString()}`);
}

export async function fetchPowerRatings({ season = '26-27', pool = '11-man', asOfWeek = '', refresh = false } = {}) {
  if ((await detectMode()) === 'static') {
    return loadStaticPowerRatings({ season, pool, asOfWeek, refresh });
  }
  const qs = new URLSearchParams({ season, pool });
  if (asOfWeek && asOfWeek !== 'FINAL') qs.set('asOfWeek', asOfWeek);
  if (refresh) qs.set('refresh', '1');
  return request(`/power-ratings?${qs.toString()}`);
}

export async function fetchScoreboard({ season = '26-27', classFilter = '6A', refresh = false } = {}) {
  if ((await detectMode()) === 'static') {
    return loadStaticScoreboard({ season, classFilter, refresh });
  }
  const qs = new URLSearchParams({ season, class: classFilter });
  if (refresh) qs.set('refresh', '1');
  return request(`/scoreboard?${qs.toString()}`);
}

export async function fetchTeamSchedule(teamPath, season = '26-27', refresh = false) {
  if ((await detectMode()) === 'static') {
    return loadStaticTeamSchedule(teamPath, season, refresh);
  }
  const qs = new URLSearchParams({ team: teamPath, season });
  if (refresh) qs.set('refresh', '1');
  return request(`/team/schedule?${qs.toString()}`);
}

export async function fetchCompare(teamA, teamB, season = '26-27') {
  if ((await detectMode()) === 'static') {
    return loadStaticCompare(teamA, teamB, season);
  }
  const qs = new URLSearchParams({ teamA, teamB, season });
  return request(`/compare?${qs.toString()}`);
}

export async function clearServerCache() {
  if ((await detectMode()) === 'static') {
    clearStaticMemoryCache();
    return { ok: true, staticMode: true };
  }
  return request('/cache/clear', { method: 'POST' });
}

export function formatGameDate(isoStr) {
  if (!isoStr) return 'TBA';
  const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return isoStr;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let out = `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}`;
  if (m[4] && m[5]) {
    let hr = Number(m[4]);
    const min = m[5];
    const ampm = hr >= 12 ? 'PM' : 'AM';
    hr = hr % 12 || 12;
    out += ` · ${hr}:${min} ${ampm}`;
  }
  return out;
}

export function formatShortDate(isoStr) {
  if (!isoStr) return 'TBA';
  const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}`;
}
