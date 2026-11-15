import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchNpmStats, listNpmPackagesByMaintainer } from '../src/lib/npm.ts';
import { fetchPackagistStats, listPackagistPackagesByVendor } from '../src/lib/packagist.ts';

function mockFetch(t, handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  t.after(() => { globalThis.fetch = original; });
}

test('npm bulk and scoped requests return counts for all periods', async (t) => {
  const calls = [];
  mockFetch(t, async (url) => {
    calls.push(url);
    return Response.json(url.includes('one,two') ? { one: { downloads: 3 }, two: null } : { downloads: 5 });
  });
  const stats = await fetchNpmStats(['one', 'two', '@scope/three']);
  assert.deepEqual(stats.map(s => s.downloads.monthly), [3, 0, 5]);
  assert.equal(calls.length, 6);
  assert.ok(calls.some(url => url.includes('%40scope%2Fthree')));
});

test('npm single-package response and HTTP failures', async (t) => {
  mockFetch(t, async url => url.includes('last-day') ? new Response('', { status: 404 }) : Response.json({ downloads: 7 }));
  const [stat] = await fetchNpmStats(['one']);
  assert.deepEqual(stat.downloads, { daily: 0, weekly: 7, monthly: 7 });
  assert.deepEqual(await fetchNpmStats([]), []);
});

test('npm maintainer search paginates, deduplicates and encodes usernames', async (t) => {
  const calls = [];
  mockFetch(t, async url => {
    calls.push(url);
    return Response.json({ objects: calls.length === 1 ? Array.from({ length: 250 }, () => ({ package: { name: 'one' } })) : [{ package: { name: 'two' } }] });
  });
  assert.deepEqual(await listNpmPackagesByMaintainer('a b'), ['one', 'two']);
  assert.ok(calls[0].includes('maintainer%3Aa%20b'));
  assert.ok(calls[1].includes('from=250'));
});

test('Packagist skips absent packages and maps download fields', async (t) => {
  mockFetch(t, async url => url.includes('missing') ? new Response('', { status: 404 }) : Response.json({ package: { description: 'Example', downloads: { total: 9, monthly: 3 } } }));
  const stats = await fetchPackagistStats(['vendor/one', 'vendor/missing']);
  assert.equal(stats.length, 1);
  assert.deepEqual(stats[0].downloads, { daily: 0, monthly: 3, total: 9 });
});

test('discovery HTTP errors surface to callers', async (t) => {
  mockFetch(t, async () => new Response('', { status: 503 }));
  await assert.rejects(listNpmPackagesByMaintainer('one'), /503/);
  await assert.rejects(listPackagistPackagesByVendor('vendor'), /503/);
});
