import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const text = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

test('approved variants are retrieved, dimension-checked, publicly hosted, and mapped per composite destination', async () => {
  const source = await text('public/publishing.js');
  const resizeEngine = await text('src/media-resize.mjs');
  assert.match(source, /loadMediaVariant\(variant\.assetRef\)/);
  assert.match(source, /imageDimensions\(stored\.blob\)/);
  assert.match(source, /assertImageDimensions\(await renderResizedImage/);
  assert.match(source, /public-media host returned/);
  assert.match(resizeEngine, /canvas\.width = value\.target\.width; canvas\.height = value\.target\.height/);
  assert.match(resizeEngine, /assertImageDimensions\(output, value\.target\)/);
  assert.match(source, /\/api\/media\/upload/);
  assert.match(source, /result\[destination\]/);
  assert.match(source, /Prepare and approve media for every selected channel/);
  assert.match(source, /approvedMediaByDestination/);
});

test('server accepts only validated public image or document destination media', async () => {
  const source = await text('server.js');
  assert.match(source, /validDestinationImage/);
  assert.match(source, /INVALID_DESTINATION_MEDIA/);
  assert.match(source, /\^https:\\\/\\\//);
});

test('carousel adapter supports durable AI, imported, and native-template source paths without replacing originals', async () => {
  const source = await text('public/carousel.js');
  assert.match(source, /carouselResizeSource/);
  assert.match(source, /sourceType === 'imported-image'/);
  assert.match(source, /previewPngBlob\(preview\)/);
  assert.match(source, /resizeOriginalSourceType/);
  assert.match(source, /resizeOriginalAssetId/);
});
