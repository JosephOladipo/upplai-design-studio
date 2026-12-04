import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDestination, connectionFilterMatches } from '../src/destination-registry.mjs';
import { prepareUnifiedPublishing } from '../src/publishing-orchestrator.mjs';

const connections = [
  { id: 'buffer-a', provider: 'buffer' }, { id: 'buffer-b', provider: 'buffer' },
  { id: 'zernio-1', provider: 'zernio' }, { id: 'zernio-2', provider: 'zernio' }
];
test('registry keeps all seven discovered destinations and never deduplicates matching account labels', () => {
  const destinations = [
    ...['instagram', 'facebook', 'tiktok'].map((platform, index) => normalizeDestination({ id: `a${index}`, service: platform, name: 'Upplai' }, { provider: 'buffer', connectionId: 'buffer-a' })),
    ...['x', 'linkedin'].map((platform, index) => normalizeDestination({ id: `b${index}`, service: platform, name: 'Upplai' }, { provider: 'buffer', connectionId: 'buffer-b' })),
    ...['linkedin', 'linkedin'].map((platform, index) => normalizeDestination({ providerAccountId: `z${index}`, platform, name: 'Upplai', profileId: { _id: `profile-${index}` } }, { provider: 'zernio', connectionId: 'zernio-1' }))
  ];
  assert.equal(destinations.length, 7);
  assert.equal(new Set(destinations.map(item => item.id)).size, 7);
  assert.equal(destinations.filter(item => item.platform === 'linkedin').length, 3);
  assert.equal(destinations.at(-1).profileId, 'profile-1');
  assert.equal(destinations.filter(item => connectionFilterMatches(item, 'all', connections)).length, 7);
  assert.equal(destinations.filter(item => connectionFilterMatches(item, 'buffer-2', connections)).length, 2);
});
test('mixed provider preparation tracks each destination independently and remains delivery-safe', () => {
  const buffer = normalizeDestination({ id: 'buffer-account', service: 'instagram' }, { provider: 'buffer', connectionId: 'buffer-a' });
  const zernio = normalizeDestination({ providerAccountId: 'zernio-account', platform: 'linkedin' }, { provider: 'zernio', connectionId: 'zernio-1' });
  const plan = prepareUnifiedPublishing({ operationId: 'op-1', destinations: [buffer, zernio], mode: 'customScheduled', dueAt: '2030-01-01T10:00:00.000Z', timezone: 'Africa/Lagos' });
  assert.equal(plan.deliveries.length, 2);
  assert.equal(plan.safeToDeliver, false);
  assert.match(plan.warning, /Durable server-side delivery tracking/);
  assert.notEqual(plan.deliveries[0].idempotencyKey, plan.deliveries[1].idempotencyKey);
});
