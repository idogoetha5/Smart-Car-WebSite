// Snapshot all objects in one already-configured Supabase Storage bucket.
// No credentials or downloaded content are printed; errors fail the backup.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

function safeSegment(name) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\/\\\x00-\x1f\x7f]/.test(name)) {
    throw new Error('Unsafe or invalid Storage object name');
  }
  return name;
}

const segmentPath = key => key.split('/').map(s => encodeURIComponent(safeSegment(s))).join('/');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createStorageClient({ url, key, fetcher = fetch }) {
  const base = new URL(url);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('Invalid HTTPS Storage base URL');
  }
  if (!key) throw new Error('Missing Storage credentials');
  async function request(path, options = {}) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let response;
      try {
        response = await fetcher(new URL('/storage/v1/' + path, base), {
          ...options,
          headers: { Authorization: 'Bearer ' + key, apikey: key, ...options.headers },
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
        });
      } catch {
        if (attempt === 2) throw new Error('Storage network request failed');
        await pause(500 * (attempt + 1));
        continue;
      }
      if (response.ok) return response;
      const status = response.status;
      await response.body?.cancel().catch(() => {});
      if (attempt === 2 || (status !== 429 && status < 500)) throw new Error('Storage returned HTTP ' + status);
      await pause(500 * (attempt + 1));
    }
    throw new Error('Storage request failed');
  }
  return {
    async list(bucket, prefix, offset, limit) {
      const response = await request('object/list/' + encodeURIComponent(safeSegment(bucket)), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, limit, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      return response.json();
    },
    async download(bucket, path) {
      return request('object/' + encodeURIComponent(safeSegment(bucket)) + '/' + segmentPath(path));
    },
  };
}

export async function inventory(client, bucket, pageSize = 100) {
  safeSegment(bucket);
  const files = new Map();
  const folders = [''];
  const seenFolders = new Set(folders);
  for (let i = 0; i < folders.length; i++) {
    const prefix = folders[i];
    let offset = 0;
    const seen = new Set();
    for (;;) {
      const page = await client.list(bucket, prefix, offset, pageSize);
      if (!Array.isArray(page) || page.length > pageSize) throw new Error('Invalid Storage listing response');
      for (const item of page) {
        const name = safeSegment(item?.name);
        if (seen.has(name)) throw new Error('Duplicate Storage listing entry; inventory may have changed');
        seen.add(name);
        const path = prefix ? prefix + '/' + name : name;
        if (item.id === null && item.metadata === null) {
          if (seenFolders.has(path)) throw new Error('Duplicate Storage folder');
          seenFolders.add(path);
          folders.push(path);
          continue;
        }
        if (typeof item.id !== 'string' || !item.id || !item.metadata || typeof item.metadata !== 'object') {
          throw new Error('Invalid Storage file metadata');
        }
        const size = item.metadata.size;
        if (!Number.isSafeInteger(size) || size < 0) throw new Error('Invalid Storage object size');
        if (files.has(path)) throw new Error('Duplicate Storage object');
        files.set(path, { path, id: item.id, size, updated: item.updated_at ?? null });
      }
      if (page.length < pageSize) break;
      offset += page.length;
    }
  }
  return [...files.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

export async function snapshotBucket(client, bucket, work, pageSize = 100) {
  const files = await inventory(client, bucket, pageSize);
  if (!files.length) throw new Error('Empty bucket inventory; refusing an empty backup');
  // Object name hierarchy must be representable without file/folder conflicts.
  const paths = new Set(files.map(f => f.path));
  for (const { path } of files) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      if (paths.has(parts.slice(0, i).join('/'))) throw new Error('Storage file/folder name collision');
    }
  }
  const root = join(resolve(work), safeSegment(bucket));
  for (const file of files) {
    const output = join(root, ...file.path.split('/'));
    await mkdir(dirname(output), { recursive: true });
    const response = await client.download(bucket, file.path);
    if (!response.body) throw new Error('Storage returned no download body');
    await pipeline(Readable.fromWeb(response.body), createWriteStream(output, { flags: 'wx' }));
    if ((await stat(output)).size !== file.size) throw new Error('Downloaded object size differs from inventory');
  }
  // A concurrent upload/delete during pagination must not create a falsely green backup.
  const finalInventory = await inventory(client, bucket, pageSize);
  if (JSON.stringify(finalInventory) !== JSON.stringify(files)) {
    throw new Error('Storage inventory changed during the backup; retry required');
  }
  await writeFile(join(work, bucket + '.names'), files.map(f => f.path).join('\n') + '\n', { flag: 'wx' });
  return files.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [bucket, work] = process.argv.slice(2);
    const client = createStorageClient({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
    console.log(await snapshotBucket(client, bucket, work));
  } catch (error) {
    console.error('Storage snapshot failed:', error.message);
    process.exitCode = 1;
  }
}
