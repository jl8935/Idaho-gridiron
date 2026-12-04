import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.resolve(__dirname, '..', 'cache');

const memoryCache = new Map();

function toSafeFilename(key) {
  return key.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
}

async function ensureCacheDir() {
  await fs.mkdir(CACHE_DIR, { recursive: true });
}

export async function getCached(key, { allowStale = false } = {}) {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem) {
    const expired = mem.ttlMs > 0 && now - mem.savedAt > mem.ttlMs;
    if (!expired || allowStale) {
      return { hit: true, value: mem.value, savedAt: mem.savedAt, stale: expired };
    }
  }

  try {
    const filePath = path.join(CACHE_DIR, toSafeFilename(key));
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    memoryCache.set(key, parsed);
    const expired = parsed.ttlMs > 0 && now - parsed.savedAt > parsed.ttlMs;
    if (!expired || allowStale) {
      return { hit: true, value: parsed.value, savedAt: parsed.savedAt, stale: expired };
    }
  } catch {
    // Cache miss
  }

  return { hit: false, value: null, savedAt: null, stale: false };
}

export async function setCached(key, value, ttlMs = 30 * 60 * 1000) {
  const entry = {
    key,
    value,
    savedAt: Date.now(),
    ttlMs,
  };
  memoryCache.set(key, entry);
  try {
    await ensureCacheDir();
    const filePath = path.join(CACHE_DIR, toSafeFilename(key));
    await fs.writeFile(filePath, JSON.stringify(entry), 'utf8');
  } catch (err) {
    console.warn(`[cache] failed writing ${key}:`, err.message);
  }
  return entry;
}

export async function clearCache(prefix = '') {
  for (const key of memoryCache.keys()) {
    if (!prefix || key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
  try {
    await ensureCacheDir();
    const files = await fs.readdir(CACHE_DIR);
    await Promise.all(
      files
        .filter((f) => f.endsWith('.json') && (!prefix || f.startsWith(prefix.replace(/[^a-zA-Z0-9_-]/g, '_'))))
        .map((f) => fs.unlink(path.join(CACHE_DIR, f)).catch(() => {}))
    );
  } catch {
    // ignore
  }
}

export async function getCacheStats() {
  let diskFiles = 0;
  let newestAt = null;
  try {
    await ensureCacheDir();
    const files = await fs.readdir(CACHE_DIR);
    diskFiles = files.filter((f) => f.endsWith('.json')).length;
    for (const entry of memoryCache.values()) {
      if (!newestAt || entry.savedAt > newestAt) newestAt = entry.savedAt;
    }
  } catch {
    // ignore
  }
  return {
    memoryEntries: memoryCache.size,
    diskEntries: diskFiles,
    lastUpdated: newestAt ? new Date(newestAt).toISOString() : null,
  };
}
