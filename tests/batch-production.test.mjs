import test from 'node:test';
import assert from 'node:assert/strict';
import { createBatch, prepareBatch, publishReadyBatch, saveBatch, loadBatches, calendarSchedule } from '../src/batch-production.mjs';

const rows = [
  { id: 'dec-1', headline: 'December one', inputFingerprint: 'v1', publishing: { schedule: '2026-12-01T09:00:00Z' } },
  { id: 'dec-2', headline: 'December two', inputFingerprint: 'v2', publishing: { schedule: '2026-12-01T15:00:00Z' } },
  { id: 'nov-1', headline: 'November', inputFingerprint: 'v3' }
];
const memory = () => { const values = new Map(); return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) }; };

test('batch creation uses only the selected stable IDs', () => {
  const batch = createBatch(rows, new Set(['dec-1', 'dec-2']), { platforms: ['instagram', 'linkedin'] });
  assert.deepEqual(batch.itemIds, ['dec-1', 'dec-2']);
  assert.ok(!batch.itemIds.includes('nov-1'));
});

test('prepare uses each post independently, reuses valid work, and isolates a failure', async () => {
  const calls = [];
  const batch = createBatch(rows, new Set(['dec-1', 'dec-2']), { platforms: ['instagram'] });
  batch.items[0].captions.instagram = { state: 'ready', text: 'Existing approved caption' };
  const prepared = await prepareBatch(batch, rows, {
    hasCaption: row => row.id === 'dec-1', hasVariant: () => false,
    generateCaption: async (row, platform) => { calls.push(`caption:${row.id}:${platform}`); if (row.id === 'dec-2') throw new Error('caption unavailable'); return { text: `${row.id} ${platform}` }; },
    prepareVariant: async (row, platform) => { calls.push(`resize:${row.id}:${platform}`); return { assetRef: `${row.id}:${platform}` }; }
  });
  assert.ok(!calls.includes('caption:dec-1:instagram'), 'existing caption reused');
  assert.ok(calls.includes('caption:dec-2:instagram'));
  assert.equal(prepared.items.find(item => item.postId === 'dec-1').state, 'ready');
  assert.equal(prepared.items.find(item => item.postId === 'dec-2').state, 'needs-attention');
});

test('retrying failed work leaves valid caption and variant state reusable', async () => {
  const batch = createBatch(rows, new Set(['dec-1']), { platforms: ['instagram'] });
  let attempts = 0;
  const fail = await prepareBatch(batch, rows, { generateCaption: async () => { attempts++; throw new Error('temporary'); }, prepareVariant: async () => ({}) });
  const retry = await prepareBatch(fail, rows, { hasCaption: () => false, hasVariant: () => true, generateCaption: async () => { attempts++; return { text: 'Recovered caption' }; }, prepareVariant: async () => { throw new Error('should reuse'); } });
  assert.equal(attempts, 2); assert.equal(retry.items[0].state, 'ready'); assert.equal(retry.items[0].variants.instagram.reused, true);
});

test('successful platform publication is never repeated during a partial retry', async () => {
  const batch = createBatch(rows, new Set(['dec-1']), { platforms: ['instagram', 'linkedin'] });
  batch.items[0].state = 'ready'; batch.items[0].captions = { instagram: { state: 'ready', text: 'Instagram caption' }, linkedin: { state: 'ready', text: 'LinkedIn caption' } }; batch.items[0].variants = { instagram: { state: 'ready' }, linkedin: { state: 'ready' } };
  const calls = []; const first = await publishReadyBatch(batch, rows, { publish: async (_row, platform) => { calls.push(platform); if (platform === 'linkedin') throw new Error('down'); return {}; } });
  const retry = await publishReadyBatch(first, rows, { publish: async (_row, platform) => { calls.push(platform); return {}; } });
  assert.deepEqual(calls, ['instagram', 'linkedin', 'linkedin']);
  assert.equal(retry.items[0].state, 'published');
});

test('calendar schedules and persisted batches survive reload without temporary URLs', () => {
  const batch = createBatch(rows, new Set(['dec-1', 'dec-2']), { platforms: ['instagram'] }); const storage = memory(); saveBatch(batch, storage);
  assert.deepEqual(loadBatches(storage)[0].itemIds, ['dec-1', 'dec-2']);
  assert.deepEqual(calendarSchedule(batch, rows).map(value => value.schedule), ['2026-12-01T09:00:00Z', '2026-12-01T15:00:00Z']);
});

test('existing-platform mode falls back to the selected batch targets and retains folder-scoped IDs', () => {
  const folderRows = rows.map(row => ({ ...row, folderId: row.id.startsWith('dec') ? 'december' : 'november' }));
  const batch = createBatch(folderRows, new Set(['dec-1', 'dec-2']), { platforms: ['facebook'], platformMode: 'existing' });
  assert.deepEqual(batch.itemIds, ['dec-1', 'dec-2']);
  assert.ok(batch.items.every(item => item.platforms.includes('facebook')));
  assert.ok(!batch.itemIds.includes('nov-1'));
});

test('successful scheduled destinations are tracked as scheduled and partial retries retain success', async () => {
  const batch = createBatch(rows, new Set(['dec-1']), { platforms: ['instagram', 'linkedin'] });
  batch.items[0].state = 'ready'; batch.items[0].captions = { instagram: { state: 'ready', text: 'Instagram caption' }, linkedin: { state: 'ready', text: 'LinkedIn caption' } }; batch.items[0].variants = { instagram: { state: 'ready' }, linkedin: { state: 'ready' } };
  const partial = await publishReadyBatch(batch, rows, { publish: async (_row, platform) => { if (platform === 'linkedin') throw new Error('offline'); return { scheduled: true }; } });
  assert.equal(partial.items[0].state, 'partially-published');
  const retried = await publishReadyBatch(partial, rows, { publish: async () => ({ scheduled: true }) });
  assert.equal(retried.items[0].state, 'scheduled');
});
