import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const read = path => readFile(new URL(path, `${root}/`), 'utf8');

test('Carousel setup defaults to Full AI Artwork while keeping templates explicit', async () => {
  const html = await read('public/index.html');
  assert.match(html, /<option value="full-ai-artwork" selected>Full AI Artwork<\/option>/);
  assert.match(html, /<option value="template">Template<\/option>/);
});

test('Carousel artwork is hydrated from durable assets and never rendered as a template while unavailable', async () => {
  const source = await read('public/carousel.js');
  assert.match(source, /loadCarouselVisualAsset\(ref\)/);
  assert.match(source, /URL\.createObjectURL\(source\)/);
  assert.match(source, /await image\.decode\(\)/);
  assert.match(source, /Generated artwork unavailable/);
  assert.match(source, /Loading generated artwork/);
  assert.match(source, /await hydrateCarouselVisuals\(draft\)/);
  assert.match(source, /renderMode: providerRenderMode\(input\.designMode\)/);
  assert.match(source, /ai-designer:carousel-plan[\s\S]*?Generating AI carousel artwork/);
});

test('Carousel desktop workspace uses the available width and retains a mobile single-column override', async () => {
  const css = await read('public/styles.css');
  assert.match(css, /\.carousel-workspace\{display:grid;grid-template-columns:minmax\(460px,1\.15fr\) minmax\(360px,\.85fr\)/);
  assert.match(css, /@media\(max-width:760px\)\{\.carousel-workspace\{grid-template-columns:1fr\}/);
});
