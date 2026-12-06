import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); let chromium;
try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch {}

test('Design Prompt opens locally for pending, generated, and legacy Calendar posts', { skip: !chromium ? 'Install Playwright to run browser coverage' : false, timeout: 60000 }, async () => {
  const app = require('../server.js'), server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true }); const page = await browser.newPage(); const requests = [];
    page.on('request', request => { if (request.url().includes('/api/')) requests.push(request.url()); }); await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.evaluate(() => { localStorage.setItem('upplai-design-studio:calendar:v1', JSON.stringify({ rows: [{ id:'pending', date:'2026-12-01', headline:'Pending copy', supportingCopy:'Keep this exact', cta:'Go', status:'ready' }, { id:'generated', date:'2026-12-02', headline:'Generated copy', status:'generated', resultRef:'missing-legacy' }, { id:'legacy', date:'2026-12-03', headline:'Legacy copy', rawCopy:'Old source', status:'failed' }] })); });
    await page.reload(); await page.locator('#nav-calendar').click();
    for (const headline of ['Pending copy', 'Generated copy', 'Legacy copy']) { const row = page.locator('#calendar-table-body tr').filter({ hasText: headline }); await row.locator('summary').click(); await row.getByRole('menuitem', { name: 'Design Prompt' }).click(); await page.locator('#calendar-prompt-studio').waitFor(); assert.match(await page.locator('#calendar-prompt-studio textarea').first().inputValue(), new RegExp(headline)); await page.locator('#calendar-prompt-studio').getByRole('button', { name: 'Close' }).click(); }
    assert.deepEqual(requests, []);
  } finally { await browser?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
