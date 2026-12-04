import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch (error) {
  if (process.env.UPPLAI_REQUIRE_PLAYWRIGHT === 'true') throw error;
}

const csv = [
  'Date,Headline,Supporting Copy,CTA,Design Method,Visual Style,Visual Subject,Composition,Visual Direction,Quality',
  ...Array.from({ length: 60 }, (_, index) => {
    const day = String((index % 28) + 1).padStart(2, '0');
    return `2026-11-${day},Imported post ${index + 1},Supporting copy ${index + 1},Learn more,Premium Editorial,Editorial,No Main Subject,Auto,Professional workspace,Draft`;
  })
].join('\n');

test('Calendar keeps a 60-row CSV visible, editable, and recoverable after refresh', { skip: !chromium ? 'Install Playwright or set UPPLAI_PLAYWRIGHT_MODULE to run browser coverage' : false, timeout: 60000 }, async () => {
  const app = require('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('#nav-calendar').click();
    // Reproduce the failure mode: an old status filter hid a newly imported
    // Ready-only CSV while the import status still reported success.
    await page.locator('#calendar-library-status').selectOption('generated');
    await page.locator('#calendar-csv').setInputFiles({ name: 'calendar.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.locator('#calendar-table-body tr').first().waitFor();
    assert.equal(await page.locator('#calendar-page-size').inputValue(), '25');
    assert.equal(await page.locator('#calendar-table-body tr').count(), 25);
    const firstPost = page.locator('#calendar-table-body').getByText('Imported post 1', { exact: true });
    const lastPost = page.locator('#calendar-table-body').getByText('Imported post 60', { exact: true });
    assert.equal(await firstPost.count(), 1);
    assert.equal(await firstPost.isVisible(), true);
    assert.equal(await lastPost.count(), 0);
    await page.locator('#calendar-page-next').click();
    await page.locator('#calendar-page-next').click();
    assert.equal(await lastPost.isVisible(), true);
    await page.locator('#calendar-page-size').selectOption('100');
    assert.equal(await page.locator('#calendar-table-body tr').count(), 60);
    assert.equal(await page.locator('#calendar-summary [data-summary="total"]').textContent(), '60 Posts');
    assert.equal(await page.locator('#calendar-workspace').isVisible(), true);
    assert.equal(await page.locator('#calendar-library-status').inputValue(), '');
    assert.ok((await page.locator('.calendar-panel').boundingBox()).width > 1000, 'desktop Calendar should use the available workspace width');
    await page.locator('#calendar-table-body tr').first().locator('summary').click();
    await page.getByRole('menuitem', { name: 'Edit content' }).click();
    await page.locator('#manual-headline').waitFor();
    assert.equal(await page.locator('#manual-headline').inputValue(), 'Imported post 1');
    await page.locator('#manual-content-format').selectOption('carousel');
    await page.locator('#manual-headline').fill('Edited browser post');
    await page.locator('#manual-platform').fill('linkedin');
    await page.locator('#manual-creative-direction').fill('Line one\nLine two stays intact.');
    await page.locator('#manual-calendar-form').evaluate(form => form.requestSubmit());
    await page.getByText('Post updated.').waitFor();
    assert.equal(await page.locator('#manual-calendar-form').isHidden(), true);
    await page.reload();
    await page.locator('#nav-create').click();
    await page.locator('#nav-calendar').click();
    await page.locator('#calendar-table-body tr').first().waitFor();
    assert.equal(await page.locator('#calendar-page-size').inputValue(), '25');
    assert.equal(await page.locator('#calendar-table-body tr').count(), 25);
    await page.locator('#calendar-page-next').click();
    await page.locator('#calendar-page-next').click();
    assert.equal(await page.locator('#calendar-table-body').getByText('Imported post 60', { exact: true }).isVisible(), true);
    await page.locator('#calendar-page-previous').click();
    await page.locator('#calendar-page-previous').click();
    assert.equal(await page.locator('#calendar-table-body').getByText('Edited browser post', { exact: true }).count(), 1);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('upplai-design-studio:calendar:v1')).rows.find(row => row.headline === 'Edited browser post'));
    assert.equal(saved.platform, 'linkedin');
    assert.equal(saved.creativeDirection, 'Line one\nLine two stays intact.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#calendar-table-body tr').first().waitFor();
    assert.equal(await page.locator('#calendar-table-body').getByText('Imported post 1', { exact: true }).count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});
