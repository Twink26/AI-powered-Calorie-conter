// Postgres storage for cloud hosting (e.g. a free Neon database), used when DATABASE_URL is set.
// Same interface and guarantees as the file store: a write must name the version it was
// based on; the version check happens inside a single UPDATE, so it is atomic.
import pg from 'pg';
import { generateCode } from './storage.mjs';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS gymlog_doc (
    id INT PRIMARY KEY,
    version INT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    doc JSONB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS gymlog_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`;

// Neon (and libpq) connection strings may carry `channel_binding=require`. The pg driver
// doesn't read that parameter from the URL, so translate it into the driver option.
export function pgConfig(connectionString) {
  const url = new URL(connectionString);
  const binding = url.searchParams.get('channel_binding');
  url.searchParams.delete('channel_binding');
  return {
    connectionString: url.toString(),
    enableChannelBinding: binding === 'require' || binding === 'prefer',
  };
}

export async function createPgStore(connectionString) {
  const pool = new pg.Pool({ ...pgConfig(connectionString), max: 4, idleTimeoutMillis: 30000 });
  // Hosted databases (e.g. Neon) suspend when idle and drop idle connections. Without this
  // listener that error would crash the server; the pool simply reconnects on the next query.
  pool.on('error', (err) => console.warn('Postgres idle connection closed:', err.message));
  await pool.query(SCHEMA);

  const current = async () => {
    const { rows } = await pool.query('SELECT version, updated_at, doc FROM gymlog_doc WHERE id = 1');
    if (!rows.length) return { version: 0, updatedAt: null, doc: null };
    return { version: rows[0].version, updatedAt: rows[0].updated_at.toISOString(), doc: rows[0].doc };
  };

  return {
    get: current,
    put: async (doc, baseVersion) => {
      const json = JSON.stringify(doc);
      const res =
        baseVersion === 0
          ? await pool.query(
              `INSERT INTO gymlog_doc (id, version, doc) VALUES (1, 1, $1::jsonb)
               ON CONFLICT (id) DO NOTHING RETURNING version, updated_at`,
              [json]
            )
          : await pool.query(
              `UPDATE gymlog_doc SET version = version + 1, updated_at = now(), doc = $1::jsonb
               WHERE id = 1 AND version = $2 RETURNING version, updated_at`,
              [json, baseVersion]
            );
      if (!res.rows.length) return { conflict: true, ...(await current()) };
      return { conflict: false, version: res.rows[0].version, updatedAt: res.rows[0].updated_at.toISOString() };
    },
    // Passcode generated once and kept in the database (cloud disks are wiped on restart).
    loadPasscode: async (fromEnv) => {
      if (fromEnv) return fromEnv;
      await pool.query('INSERT INTO gymlog_config (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [
        'passcode',
        generateCode(),
      ]);
      const { rows } = await pool.query('SELECT value FROM gymlog_config WHERE key = $1', ['passcode']);
      return rows[0].value;
    },
    close: () => pool.end(),
  };
}
