import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore, loadPasscode, passcodeMatches, safeEqual } from './storage.mjs';

const tmpDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'gymlog-'));

test('store starts empty, versions writes, and rejects stale writes', async () => {
  const store = createStore(await tmpDir());
  assert.deepEqual(await store.get(), { version: 0, updatedAt: null, doc: null });
  const first = await store.put({ meals: [1] }, 0);
  assert.equal(first.conflict, false);
  assert.equal(first.version, 1);
  const stale = await store.put({ meals: [2] }, 0);
  assert.equal(stale.conflict, true);
  assert.deepEqual(stale.doc, { meals: [1] });
  assert.equal((await store.get()).version, 1);
});

test('concurrent writes on the same base version: exactly one wins', async () => {
  const store = createStore(await tmpDir());
  const results = await Promise.all([store.put({ a: 1 }, 0), store.put({ b: 2 }, 0), store.put({ c: 3 }, 0)]);
  assert.equal(results.filter((r) => !r.conflict).length, 1);
  assert.equal((await store.get()).version, 1);
});

test('passcode is generated once and then reused; env value wins', async () => {
  const dir = await tmpDir();
  const a = await loadPasscode(dir);
  assert.match(a, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(await loadPasscode(dir), a);
  assert.equal(await loadPasscode(dir, 'from-env'), 'from-env');
  assert.equal(safeEqual(a, a), true);
  assert.equal(safeEqual(a, 'nope'), false);
});

test('passcodes match regardless of case and surrounding spaces', () => {
  assert.equal(passcodeMatches('BLUE-OTTER-7731-LIFT', 'Blue-otter-7731-lift'), true);
  assert.equal(passcodeMatches('  blue-otter-7731-lift ', 'Blue-otter-7731-lift'), true);
  assert.equal(passcodeMatches('Blue-otter-7731-lifx', 'Blue-otter-7731-lift'), false);
  assert.equal(passcodeMatches('', ''), false);
  assert.equal(passcodeMatches(undefined, 'ABCD-EFGH-JKLM'), false);
});
