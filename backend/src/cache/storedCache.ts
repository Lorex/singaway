import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import type { CacheStats } from './ttlCache.js';

/**
 * Answers of the flight provider, kept in the local database so that a restart does not cost
 * another search. A database that fails only means a new search, never an error.
 */
export function openStoredCache(
  ttlSeconds: number,
  filename = fileURLToPath(new URL('../../data/singaway.sqlite', import.meta.url)),
) {
  const connect = () => {
    const db = new Database(filename);
    db.exec(`
      CREATE TABLE IF NOT EXISTS search_cache (
        key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS search_cache_expires ON search_cache (expires);
    `);
    return {
      db,
      find: db
        .prepare<[string, number], string>('SELECT value FROM search_cache WHERE key = ? AND expires > ?')
        .pluck(),
      put: db.prepare('INSERT OR REPLACE INTO search_cache VALUES (?, ?, ?)'),
      prune: db.prepare('DELETE FROM search_cache WHERE expires <= ?'),
      count: db.prepare<[number], number>('SELECT count(*) FROM search_cache WHERE expires > ?').pluck(),
    };
  };
  let store: ReturnType<typeof connect> | undefined;
  let hits = 0;
  let misses = 0;
  function attempt<T>(use: (s: ReturnType<typeof connect>) => T): T | undefined {
    try {
      return use((store ??= connect()));
    } catch {
      console.warn('[SingAway] 查詢快取無法讀寫，改為直接查詢');
    }
  }
  return {
    get<T>(key: string, now = Date.now()): T | undefined {
      const value = attempt((s) => s.find.get(key, now));
      if (value === undefined) misses += 1;
      else hits += 1;
      return value === undefined ? undefined : (JSON.parse(value) as T);
    },
    set(key: string, value: unknown, now = Date.now()) {
      attempt((s) => {
        s.prune.run(now);
        s.put.run(key, JSON.stringify(value), now + ttlSeconds * 1000);
      });
    },
    stats: (): CacheStats => ({
      size: attempt((s) => s.count.get(Date.now())) ?? 0,
      hits,
      misses,
      ttlSeconds,
    }),
    close: () => store?.db.close(),
  };
}
