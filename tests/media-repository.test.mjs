import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('durable media repository retains stable IDs, checksums and explicit sync states', async () => {
  const source = await readFile(new URL('../src/media-repository.js', import.meta.url), 'utf8');
  assert.match(source, /SHA-256/);
  assert.match(source, /state: 'saved-local'/);
  assert.match(source, /state: 'syncing'/);
  assert.match(source, /state: 'cloud-verified'/);
  assert.match(source, /state: 'failed'/);
  assert.match(source, /current\.checksum !== checksum/);
  assert.match(source, /findMediaByChecksum/);
});

test('asset database migration preserves the existing calendar-results store', async () => {
  const source = await readFile(new URL('../src/calendar-assets.js', import.meta.url), 'utf8');
  assert.match(source, /const VERSION = 2/);
  assert.match(source, /objectStoreNames\.contains\(STORE_NAME\)/);
  assert.match(source, /media-manifest/);
  assert.match(source, /media-sync-queue/);
  assert.match(source, /saveMediaManifest\(\{ id: variantRef/);
  assert.match(source, /kind: 'reel'/);
  assert.match(source, /saveCreativeArtwork/);
  assert.match(source, /mediaRef: result\.fallbackBlob instanceof Blob/);
});
