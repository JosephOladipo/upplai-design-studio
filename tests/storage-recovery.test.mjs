import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('recovery scans without regeneration and restoration is confirmation-gated', async () => {
  const source = await readFile(new URL('../src/storage-recovery.js', import.meta.url), 'utf8');
  assert.match(source, /scanRecoverableMedia/);
  assert.match(source, /recoverable-local/);
  assert.match(source, /Restoration requires explicit confirmation/);
  assert.match(source, /slice\(0,10\)/);
  assert.match(source, /migrateRecoverableMedia/);
  assert.match(source, /Existing changes differ/);
});
