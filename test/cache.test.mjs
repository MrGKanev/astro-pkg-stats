import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCache, writeCache, clearCache } from '../src/lib/cache.ts';

function cache(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pkg-stats-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir };
}

test('cache keys distinguish punctuation and long common prefixes', (t) => {
  const options = cache(t);
  const keys = ['@scope/a', '_scope_a', 'x'.repeat(220) + 'a', 'x'.repeat(220) + 'b'];
  keys.forEach((key, i) => writeCache(key, { i }, options));
  keys.forEach((key, i) => assert.deepEqual(readCache(key, options), { i }));
  assert.equal(readdirSync(options.dir).length, keys.length);
});

test('expired, future and malformed entries are cache misses', (t) => {
  const options = cache(t);
  writeCache('key', { ok: true }, options);
  const file = join(options.dir, readdirSync(options.dir)[0]);
  for (const entry of [null, {}, { timestamp: 'yesterday', data: 1 }, { timestamp: Date.now() + 60_000, data: 1 }, { timestamp: Date.now() - 60_000, data: 1 }, { timestamp: Date.now() }]) {
    writeFileSync(file, JSON.stringify(entry));
    assert.equal(readCache('key', { ...options, ttl: 1000 }), null);
  }
  writeFileSync(file, '{broken');
  assert.equal(readCache('key', options), null);
});

test('disabled caching neither reads nor writes and zero TTL expires immediately', (t) => {
  const options = cache(t);
  writeCache('key', 42, { ...options, disabled: true });
  assert.deepEqual(readdirSync(options.dir), []);
  writeCache('key', 42, options);
  assert.equal(readCache('key', { ...options, disabled: true }), null);
  assert.equal(readCache('key', { ...options, ttl: 0 }), null);
  assert.equal(readCache('key', options), 42);
  clearCache(options.dir);
  assert.equal(readCache('key', options), null);
});
