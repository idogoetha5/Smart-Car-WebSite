import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStorageClient, inventory, snapshotBucket } from './storage-snapshot.mjs';
const file = (name, content = 'abc') => ({ name, id: 'fake-' + name, metadata: { size: Buffer.byteLength(content) }, updated_at: '2026-12-13T00:00:00Z' });
const folder = name => ({ name, id: null, metadata: null });
const tree = {
  '': [folder('admin-uploads'), file('a.jpg'), file('b.jpg')],
  'admin-uploads': [file('space # &.png'), folder('nested')],
  'admin-uploads/nested': [file('sample.jpg'), file('.emptyFolderPlaceholder', '')],
};
function fakeClient() {
  const requests = [];
  return { requests,
    async list(bucket, prefix, offset, limit) {
      assert.equal(bucket, 'vehicles');
      return (tree[prefix] || []).slice(offset, offset + limit);
    },
    async download(bucket, path) {
      requests.push(path);
      return new Response(path.endsWith('.emptyFolderPlaceholder') ? '' : 'abc');
    },
  };
}
async function temp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'storage-snapshot-test-'));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
test('recursive paginated listing downloads files, never virtual directories, retaining valid zero-byte objects', () => temp(async dir => {
  const client = fakeClient();
  assert.equal(await snapshotBucket(client, 'vehicles', dir, 2), 5);
  assert.deepEqual(client.requests, ['a.jpg', 'admin-uploads/nested/.emptyFolderPlaceholder', 'admin-uploads/nested/sample.jpg', 'admin-uploads/space # &.png', 'b.jpg']);
  assert.equal(await readFile(join(dir, 'vehicles/admin-uploads/space # &.png'), 'utf8'), 'abc');
  assert.equal(await readFile(join(dir, 'vehicles/admin-uploads/nested/.emptyFolderPlaceholder'), 'utf8'), '');
  assert.equal((await readFile(join(dir, 'vehicles.names'), 'utf8')).trim().split('\n').length, 5);
}));
test('URL path components are encoded independently and provider redirects rejected', async () => {
  const client = createStorageClient({ url: 'https://example.test', key: 'synthetic', fetcher: async (url, options) => {
    assert.equal(url.href, 'https://example.test/storage/v1/object/vehicles/admin-uploads/space%20%23%20%26.png');
    assert.equal(options.redirect, 'error');
    return new Response('abc');
  }});
  await client.download('vehicles', 'admin-uploads/space # &.png');
});
test('malformed HTTP/list response, duplicate entries, and traversal do not silently become empty', async () => {
  for (const page of [{ error: 'forbidden' }, [file('a'),file('a')], [file('..')], [{ name: 'incomplete' }]]) {
    await assert.rejects(inventory({ list: async () => page }, 'vehicles'));
  }
  const client = createStorageClient({ url: 'https://example.test', key: 'synthetic', fetcher: async () => new Response('{}', { status: 403 }) });
  await assert.rejects(inventory(client, 'vehicles'), /HTTP 403/);
});
test('wrong downloaded size and concurrent inventory changes block publishing', () => temp(async dir => {
  await assert.rejects(snapshotBucket({ list: async () => [file('a')], download: async () => new Response('x') }, 'vehicles', join(dir, 'wrong')), /size differs/);
  let n = 0;
  await assert.rejects(snapshotBucket({ list: async () => [file(++n === 1 ? 'a' : 'b')], download: async () => new Response('abc') }, 'vehicles', join(dir, 'changing')), /changed during/);
}));
