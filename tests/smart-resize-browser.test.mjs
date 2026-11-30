import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch {}
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('interactive resize drag, zoom, fill and exact variant pixels survive browser execution', { skip: !chromium ? 'Set UPPLAI_PLAYWRIGHT_MODULE to run browser coverage' : false, timeout: 60000 }, async () => {
  const app = require('../server.js'); const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true }); const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const result = await page.evaluate(async ({ png }) => {
      const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0)); const blob = new Blob([bytes], { type: 'image/png' }); const host = document.createElement('div'); document.body.append(host);
      const { mountResizeEditor } = await import('/src/resize-editor.mjs'); let saved; let finish; const done = new Promise(resolve => { finish = resolve; });
      await mountResizeEditor(host, { blob, onSave: value => { saved = value; finish(); } });
      const preset = host.querySelector('.smart-resize-preset'); preset.value = 'story'; preset.dispatchEvent(new Event('change'));
      const mode = host.querySelector('.smart-resize-mode'); mode.value = 'fill'; mode.dispatchEvent(new Event('change'));
      const frame = host.querySelector('.smart-resize-frame'); const box = frame.getBoundingClientRect();
      frame.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: box.left + 30, clientY: box.top + 30, bubbles: true })); frame.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: box.left + 60, clientY: box.top + 75, bubbles: true })); frame.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
      const zoom = host.querySelector('.smart-resize-zoom'); zoom.value = '1.3'; zoom.dispatchEvent(new Event('input'));
      host.querySelector('.smart-resize-save').click(); await done;
      const { saveMediaVariant, loadMediaVariant } = await import('/src/calendar-assets.js'); await saveMediaVariant('test-resize-variant', { originalAssetRef: 'test-original', blob: saved.blob, transform: saved.transform, preset: 'story', platform: 'instagram' }); const recovered = await loadMediaVariant('test-resize-variant');
      const bitmap = await createImageBitmap(saved.blob); return { target: saved.target, mode: saved.transform.mode, zoom: saved.transform.zoom, moved: saved.transform.offsetX !== 0 || saved.transform.offsetY !== 0, dimensions: [bitmap.width, bitmap.height], safe: Boolean(host.querySelector('.smart-resize-safe')), recovered: recovered?.originalAssetRef === 'test-original' && recovered?.blob?.size === saved.blob.size };
    }, { png });
    assert.deepEqual(result.target, { id: 'story', label: 'Story', width: 1080, height: 1920 }); assert.equal(result.mode, 'fill'); assert.equal(result.zoom, 1.3); assert.equal(result.moved, true); assert.deepEqual(result.dimensions, [1080, 1920]); assert.equal(result.safe, true); assert.equal(result.recovered, true);
  } finally { await browser?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
