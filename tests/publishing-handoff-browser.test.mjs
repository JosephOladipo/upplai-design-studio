import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch {}

test('Create/Edit Send to Publish settles the handoff and opens the retained composer', { skip: !chromium ? 'Install Playwright to run browser coverage' : false, timeout: 60000 }, async () => {
  const app = require('../server.js'); const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } }); const errors = [], failures = [];
    page.on('pageerror', error => errors.push(error.message)); page.on('requestfailed', request => failures.push(`${request.url()} ${request.failure()?.errorText || ''}`));
    await page.route('**/api/buffer/channels', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ channels: [], connections: [] }) }));
    await page.route('**/api/zernio/connections', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ connections: [] }) }));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('#headline').fill('Browser handoff'); await page.locator('#supportingCopy').fill('Existing design must transfer without generation.');
    await page.locator('#generator').evaluate(form => form.requestSubmit());
    await page.locator('#send-to-publish').waitFor({ state: 'visible' });
    await page.locator('#send-to-publish').click();
    await page.locator('#section-publishing').waitFor({ state: 'visible' });
    await page.getByText('Generated design ready for publishing.').waitFor();
    assert.equal(await page.locator('#publishing-caption').inputValue(), '', 'Artwork copy must not silently become a publishing caption.');
    assert.equal(await page.locator('#publishing-media img').count(), 1);
    assert.deepEqual(errors, []); assert.deepEqual(failures, []);
  } finally { await browser?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
