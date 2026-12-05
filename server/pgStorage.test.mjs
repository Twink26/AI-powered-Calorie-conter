// Runs against a real Postgres when TEST_DATABASE_URL is set (skipped otherwise):
//   TEST_DATABASE_URL=postgres://user@localhost:5432/db npm run test:server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createPgStore, pgConfig } from './pgStorage.mjs';

const url = process.env.TEST_DATABASE_URL;
const opts = { skip: !url && 'TEST_DATABASE_URL not set' };

async function fresh() {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query('DROP TABLE IF EXISTS gymlog_doc, gymlog_config');
  await c.end();
  return createPgStore(url);
}

test('pg store: empty, versioned writes, stale writes rejected', opts, async () => {
  const store = await fresh();
  try {
    assert.deepEqual(await store.get(), { version: 0, updatedAt: null, doc: null });
    assert.equal((await store.put({ meals: [1] }, 0)).version, 1);
    assert.equal((await store.put({ meals: [1, 2] }, 1)).version, 2);
    const stale = await store.put({ meals: ['old'] }, 1);
    assert.equal(stale.conflict, true);
    assert.equal(stale.version, 2);
    const cur = await store.get();
    assert.deepEqual(cur.doc, { meals: [1, 2] });
    assert.match(cur.updatedAt, /^\d{4}-\d\d-\d\dT/);
  } finally {
    await store.close();
  }
});

test('pg store: concurrent writes on the same version, exactly one wins', opts, async () => {
  const store = await fresh();
  try {
    await store.put({ n: 0 }, 0);
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => store.put({ n }, 1)));
    assert.equal(results.filter((r) => !r.conflict).length, 1);
    assert.equal((await store.get()).version, 2);
    // First insert race too.
    const s2 = await fresh();
    const firsts = await Promise.all([1, 2, 3].map((n) => s2.put({ n }, 0)));
    assert.equal(firsts.filter((r) => !r.conflict).length, 1);
    await s2.close();
  } finally {
    await store.close();
  }
});

test('pg store: passcode generated once, survives restarts, env wins', opts, async () => {
  const store = await fresh();
  const a = await store.loadPasscode();
  await store.close();
  const again = await createPgStore(url);
  try {
    assert.match(a, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(await again.loadPasscode(), a);
    assert.equal(await again.loadPasscode('from-env'), 'from-env');
  } finally {
    await again.close();
  }
});

test('pgConfig turns a Neon channel_binding parameter into the driver option', () => {
  const c = pgConfig('postgresql://u:p@ep-x.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require');
  assert.equal(c.enableChannelBinding, true);
  assert.equal(c.connectionString, 'postgresql://u:p@ep-x.ap-southeast-1.aws.neon.tech/neondb?sslmode=require');
  assert.equal(pgConfig('postgres://u@localhost:5432/db').enableChannelBinding, false);
});
