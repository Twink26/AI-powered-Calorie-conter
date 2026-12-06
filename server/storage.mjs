// File-based storage for the synced document, with optimistic concurrency:
// a write must name the version it was based on, or it is rejected (409),
// so two devices saving at once can never silently overwrite each other.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export function createStore(dataDir) {
  const file = path.join(dataDir, 'gymlog-data.json');
  let chain = Promise.resolve();
  // Serialize all access so a read-check-write can't interleave with another.
  const locked = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  async function read() {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return { version: 0, updatedAt: null, doc: null };
      throw err;
    }
  }

  async function write(record) {
    await fs.mkdir(dataDir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(record));
    await fs.rename(tmp, file); // atomic replace: a crash never leaves a half-written file
  }

  return {
    get: () => locked(read),
    put: (doc, baseVersion) =>
      locked(async () => {
        const current = await read();
        if (baseVersion !== current.version) return { conflict: true, ...current };
        const record = { version: current.version + 1, updatedAt: new Date().toISOString(), doc };
        await write(record);
        return { conflict: false, version: record.version, updatedAt: record.updatedAt };
      }),
  };
}

// Passcode from APP_PASSCODE, else generated once and kept in the data folder.
export async function loadPasscode(dataDir, fromEnv) {
  if (fromEnv) return fromEnv;
  const file = path.join(dataDir, 'passcode.txt');
  try {
    const saved = (await fs.readFile(file, 'utf8')).trim();
    if (saved) return saved;
  } catch {}
  const code = generateCode();
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(file, `${code}\n`, { mode: 0o600 });
  return code;
}

// e.g. "K7QM-2HXP-9TRB": ~59 bits, no look-alike characters (0/O, 1/I/L).
export function generateCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const chars = [...crypto.randomBytes(12)].map((b) => alphabet[b % alphabet.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

// Passcodes are compared ignoring case and surrounding spaces (easier to type on a phone).
export function passcodeMatches(given, expected) {
  const norm = (s) => String(s || '').trim().toUpperCase();
  return Boolean(norm(expected)) && safeEqual(norm(given), norm(expected));
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
