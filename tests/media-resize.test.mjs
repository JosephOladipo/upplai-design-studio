import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPresets, normalizeFormat } from '../src/design-format.js';
import { initialResizeTransform, resizePlacement, dragResizeTransform, zoomResizeTransform, safeArea, platformFitRecommendations } from '../src/media-resize.mjs';

test('central platform presets include exact advertised dimensions', () => {
  assert.deepEqual(formatPresets.filter(item => ['square', 'portrait', 'tall-portrait', 'story', 'reel', 'landscape'].includes(item.id)).map(item => [item.id, item.width, item.height]), [
    ['square', 1080, 1080], ['portrait', 1080, 1350], ['tall-portrait', 1080, 1440], ['story', 1080, 1920], ['reel', 1080, 1920], ['landscape', 1920, 1080]
  ]);
  assert.deepEqual(normalizeFormat('custom', 1440, 1080), { id: 'custom', label: 'Custom', width: 1440, height: 1080 });
});

test('fit retains every source pixel and fill covers destination without distortion', () => {
  const source = { width: 1080, height: 1350 }, target = { width: 1080, height: 1920 };
  const fit = initialResizeTransform(source, target, 'fit');
  const fill = initialResizeTransform(source, target, 'fill');
  assert.deepEqual(resizePlacement(fit), { x: 0, y: 285, width: 1080, height: 1350 });
  const placement = resizePlacement(fill);
  assert.equal(placement.height, 1920); assert.ok(placement.width > 1080); assert.equal(placement.x, (1080 - placement.width) / 2);
});

test('drag and zoom are non-destructive, bounded transform metadata', () => {
  const start = initialResizeTransform({ width: 1080, height: 1350 }, { width: 1080, height: 1080 }, 'fill');
  const zoomed = zoomResizeTransform(start, 1.5);
  const moved = dragResizeTransform(zoomed, 100000, -100000, 1);
  assert.equal(moved.zoom, 1.5); assert.ok(Number.isFinite(moved.offsetX)); assert.ok(Number.isFinite(moved.offsetY));
  assert.ok(Math.abs(moved.offsetX) <= (1080 * 1.5 - 1080) / 2);
});

test('safe-area and platform advice are deterministic and channel-aware', () => {
  assert.deepEqual(safeArea({ width: 1080, height: 1350 }), { x: 86, y: 86, width: 908, height: 1178 });
  assert.equal(platformFitRecommendations('LinkedIn')[0], 'landscape');
  assert.equal(platformFitRecommendations('Instagram', 'video')[0], 'reel');
});
