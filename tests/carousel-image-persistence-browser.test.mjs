import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch {}

// A real, browser-decodable PNG response matching the server's data-URL contract.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const trace = step => { if (process.env.UPPLAI_CAROUSEL_TEST_TRACE === 'true') console.log(`[carousel-image-test] ${step}`); };

test('Full AI Carousel keeps five real image responses visible, durable, switchable, regenerable and exportable', { skip: !chromium ? 'Install Playwright or set UPPLAI_PLAYWRIGHT_MODULE to run browser coverage' : false, timeout: 60000 }, async () => {
  process.env.OPENAI_MOCK_MODE = 'true';
  const app = require('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (process.env.UPPLAI_CAROUSEL_TEST_TRACE === 'true' && message.text().includes('[CAROUSEL ARTWORK]')) console.log(message.text()); });
    await page.route('**/api/ai/generate-visual', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ image: png, mockMode: false }) }));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    trace('page loaded');
    await page.locator('#nav-create').click();
    await page.locator('[data-content-type="carousel"]').click();
    await page.locator('#carousel-ai-prompt').fill('Five concise job-search lessons with a strong visual story.');
    await page.locator('#carousel-ai-count').selectOption('5');
    await page.locator('#carousel-ai-render-mode').selectOption('full-ai-artwork');
    await page.locator('#carousel-ai-generate').click();
    trace('generation submitted');
    await page.locator('#carousel-preview .carousel-ai-artwork-image').waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('#carousel-strip button')].length === 5);

    const initial = await page.evaluate(async () => {
      const draft = JSON.parse(localStorage.getItem('upplai-design-studio-carousel-draft'));
      const { loadCarouselVisualAsset } = await import('/src/calendar-assets.js');
      const assets = await Promise.all(draft.slides.map(slide => loadCarouselVisualAsset(slide.settings.visualAssetId)));
      return { refs: draft.slides.map(slide => slide.settings.visualAssetId), assets: assets.map(asset => ({ blob: asset?.blob instanceof Blob, size: asset?.blob?.size || 0, type: asset?.blob?.type || '' })), preview: document.querySelector('#carousel-preview img')?.src || '' };
    });
    assert.equal(initial.refs.length, 5);
    assert.ok(initial.refs.every(Boolean));
    assert.ok(initial.assets.every(asset => asset.blob && asset.size > 0 && asset.type === 'image/png'));
    assert.match(initial.preview, /^blob:/);
    trace('five assets stored and first preview decoded');

    for (let index = 1; index < 5; index += 1) {
      await page.locator(`#carousel-strip button:nth-child(${index + 1})`).click();
      await page.locator('#carousel-preview .carousel-ai-artwork-image').waitFor();
      assert.match(await page.locator('#carousel-preview .carousel-ai-artwork-image').getAttribute('src'), /^blob:/);
    }
    const previousRef = initial.refs[4];
    await page.locator('#carousel-regenerate-slide').click();
    await page.waitForFunction(oldRef => JSON.parse(localStorage.getItem('upplai-design-studio-carousel-draft')).slides[4].settings.visualAssetId !== oldRef, previousRef);
    const regenerated = await page.evaluate(() => JSON.parse(localStorage.getItem('upplai-design-studio-carousel-draft')).slides.map(slide => slide.settings.visualAssetId));
    assert.notEqual(regenerated[4], previousRef);
    assert.deepEqual(regenerated.slice(0, 4), initial.refs.slice(0, 4));
    trace('slide regeneration verified');

    // Export reads the same hydrated artwork DOM as the visible preview. The
    // node result is the exact input passed to the existing PNG exporter.
    assert.equal(await page.evaluate(async () => {
      const { generateCarouselDesign } = await import('/carousel.js');
      const draft = JSON.parse(localStorage.getItem('upplai-design-studio-carousel-draft'));
      const result = await generateCarouselDesign(draft);
      return result.slides.length === 5 && result.slides.every(slide => slide.preview.querySelector('img.carousel-ai-artwork-image'));
    }), true);
    trace('export input verified');
    await page.reload();
    await page.locator('#nav-create').click();
    await page.locator('[data-content-type="carousel"]').click();
    await page.locator('#carousel-preview .carousel-ai-artwork-image').waitFor();
    const recovered = await page.evaluate(() => ({ src: document.querySelector('#carousel-preview img')?.src || '', draft: JSON.parse(localStorage.getItem('upplai-design-studio-carousel-draft')) }));
    assert.match(recovered.src, /^blob:/);
    assert.deepEqual(recovered.draft.slides.map(slide => slide.settings.visualAssetId), regenerated);
    assert.deepEqual(errors, []);
    trace('reload recovery verified');
  } finally {
    await browser?.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});
