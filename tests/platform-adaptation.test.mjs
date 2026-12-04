import test from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORM_FORMATS, formatForPlatform, variantIdentity, compatibleVariantGroups, estimateAiRequests, contentClippingRisk, recommendBackground } from '../src/platform-adaptation.mjs';

test('authoritative registry includes required feed, reel, and square targets', () => {
  assert.deepEqual(PLATFORM_FORMATS.map(value => [value.id, value.width, value.height]), [
    ['instagram-feed', 1080, 1350], ['facebook-feed', 1080, 1350], ['linkedin-feed', 1080, 1350], ['x-landscape', 1600, 900], ['square-feed', 1080, 1080], ['instagram-reel', 1080, 1920], ['facebook-reel', 1080, 1920], ['tiktok-video', 1080, 1920]
  ]);
  assert.deepEqual(formatForPlatform('facebook', 'reel'), PLATFORM_FORMATS.find(value => value.id === 'facebook-reel'));
});

test('identical reel configuration produces one reusable variant and AI estimate', () => {
  const reels = PLATFORM_FORMATS.filter(value => value.category === 'reel').slice(0, 2);
  assert.equal(compatibleVariantGroups(reels, { method: 'native', transform: { mode: 'fit' } }).length, 1);
  assert.equal(estimateAiRequests(reels, 'ai-canvas'), 1);
  const args = { sourceId: 'calendar-result:1', sourceRevision: 'r1', target: reels[0], transform: { mode: 'fit', zoom: 1 }, background: { mode: 'sampled' } };
  assert.equal(variantIdentity(args), variantIdentity({ ...args, target: reels[1] }));
});

test('crop risk warns rather than silently claiming a safe reframe', () => {
  const warning = contentClippingRisk({ width: 1080, height: 1080 }, { width: 1080, height: 1920 }, { mode: 'fill' });
  assert.equal(warning.level, 'high');
  assert.match(warning.message, /consider AI Canvas/i);
});

test('local background policy avoids dark padding for white, solid, and photographic artwork', () => {
  assert.deepEqual(recommendBackground({ brightness: 250, edgeVariance: .01 }), { mode: 'white', color: '#ffffff', reason: 'Near-white solid artwork receives a seamless white extension.' });
  assert.equal(recommendBackground({ brightness: 130, edgeVariance: .02, dominantColor: '#1570a6' }).mode, 'sampled');
  assert.equal(recommendBackground({ brightness: 110, edgeVariance: .3, photographic: true }).mode, 'blur');
});
