import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch {}
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('Smart Resize exposes platform selection and does not call AI until the explicit preparation action', { skip: !chromium ? 'Set UPPLAI_PLAYWRIGHT_MODULE to run browser coverage' : false, timeout: 60000 }, async () => {
  const app = require('../server.js'); const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true }); const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); await page.goto(`http://127.0.0.1:${server.address().port}`);
    const result = await page.evaluate(async pngData => {
      const bytes = Uint8Array.from(atob(pngData), value => value.charCodeAt(0)); const source = new Blob([bytes], { type: 'image/png' }); const host = document.createElement('div'); document.body.append(host); let calls = 0; const nativeFetch = window.fetch; window.fetch = (...args) => { if (String(args[0]).includes('/api/adaptation/ai')) calls += 1; return nativeFetch(...args); };
      const { mountSmartAdaptationWorkspace } = await import('/src/smart-adaptation-workspace.mjs'); await mountSmartAdaptationWorkspace(host, { source, sourceId: 'test-source' });
      return { title: host.querySelector('h2')?.textContent, targets: host.querySelectorAll('.smart-adaptation-target').length, hasControls: Boolean(host.querySelector('[data-action="prepare"]') && host.querySelector('[data-action="approve"]')), requests: calls, summary: host.querySelector('.smart-adaptation-summary')?.textContent };
    }, png);
    assert.equal(result.title, 'Smart Platform Adaptation'); assert.equal(result.targets, 8); assert.equal(result.hasControls, true); assert.equal(result.requests, 0); assert.match(result.summary, /unique target variants/);
  } finally { await browser?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
