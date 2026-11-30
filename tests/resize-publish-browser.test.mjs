import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch (error) { if (process.env.UPPLAI_REQUIRE_PLAYWRIGHT === 'true') throw error; }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('approved resize variants recover after refresh and map independently to Buffer destinations', { skip: !chromium ? 'Set UPPLAI_PLAYWRIGHT_MODULE to run browser coverage' : false, timeout: 60000 }, async () => {
  const app = require('../server.js'); const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } }); let uploads = 0, published;
    await page.route('**/api/buffer/channels', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ connected: true, connections: [], duplicates: [], channels: [
      { id: 'channel-a', name: 'Account A Instagram', service: 'instagram', connectionId: 'account-a', connectionName: 'Buffer A' },
      { id: 'channel-b', name: 'Account B LinkedIn', service: 'linkedin', connectionId: 'account-b', connectionName: 'Buffer B' }
    ] }) }));
    await page.route('**/api/media/upload', async route => { uploads += 1; await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ uploaded: true, media: { url: `https://res.cloudinary.example/upplai/variant-${uploads}.png`, resourceType: 'image', mimeType: 'image/png', width: 1080, height: 1920, bytes: png.length } }) }); });
    await page.route('**/api/publishing/posts', async route => { published = route.request().postDataJSON(); await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ published: true, results: [{ connectionId: 'account-a', channelId: 'channel-a', success: true }, { connectionId: 'account-b', channelId: 'channel-b', success: true }] }) }); });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('#nav-publishing').click(); await page.locator('#publishing-media-input').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png });
    await page.locator('#publishing-channels input').nth(0).check(); await page.locator('#publishing-channels input').nth(1).check();
    await page.locator('#publishing-resize-media').click();
    await page.locator('#publishing-resize-all').click();
    await page.locator('.publishing-resize-destination.ready').nth(1).waitFor();
    assert.equal(await page.locator('.publishing-resize-destination.ready').count(), 2);
    await page.locator('.publishing-resize-destination').filter({ hasText: 'Account A Instagram' }).getByRole('img').waitFor();
    await page.locator('.publishing-resize-destination').filter({ hasText: 'Account B LinkedIn' }).getByRole('img').waitFor();
    await page.locator('.publishing-resize-destination').filter({ hasText: 'Account A Instagram' }).getByRole('button', { name: 'Approve' }).click();
    await page.locator('.publishing-resize-destination').filter({ hasText: 'Account B LinkedIn' }).getByRole('button', { name: 'Approve' }).click();
    const saved = await page.evaluate(async () => { const draft = JSON.parse(localStorage.getItem('upplai-design-studio-publishing-draft')); const { loadMediaVariant } = await import('/src/calendar-assets.js'); const refs = Object.values(draft.approvedVariants).map(item => item.assetRef); const assets = await Promise.all(refs.map(loadMediaVariant)); return { draft, ids: refs, assets: assets.map(asset => ({ original: asset?.originalAssetRef, bytes: asset?.blob?.size || 0 })) }; });
    assert.equal(saved.ids.length, 2); assert.equal(new Set(saved.ids).size, 2); assert.ok(saved.assets.every(asset => asset.original && asset.bytes > 0));
    assert.equal(saved.draft.approvedVariants['account-a:channel-a'].status, 'approved'); assert.equal(saved.draft.approvedVariants['account-b:channel-b'].status, 'approved');
    await page.reload(); await page.locator('#nav-publishing').click(); await page.waitForFunction(() => Boolean(JSON.parse(localStorage.getItem('upplai-design-studio-publishing-draft'))?.approvedVariants?.['account-a:channel-a']));
    await page.locator('#publishing-resize-media').click();
    assert.equal(await page.locator('.publishing-resize-destination.approved').count(), 2);
    await page.locator('.publishing-resize-destination').filter({ hasText: 'Account A Instagram' }).getByRole('button', { name: 'Adjust' }).click();
    await page.locator('.smart-resize-mode').selectOption('fill'); await page.locator('.smart-resize-save').click();
    await page.locator('.smart-resize-status').getByText(/Saved 1080 × 1920 variant/).waitFor();
    assert.equal(await page.locator('.publishing-resize-destination').filter({ hasText: 'Account A Instagram' }).getByText(/Ready for review/).count(), 1, 'a crop change invalidates approval');
    await page.locator('#publishing-caption').fill('Safe mocked resize publishing verification.'); page.once('dialog', dialog => dialog.accept()); await page.locator('#publishing-prepare').click();
    await page.waitForFunction(() => document.querySelector('#publishing-result')?.textContent.includes('approve the prepared media'));
    assert.equal(published, undefined, 'unapproved destination blocks the publishing request');
    await page.locator('.publishing-resize-destination').filter({ hasText: 'Account A Instagram' }).getByRole('button', { name: 'Approve' }).click();
    page.once('dialog', dialog => dialog.accept()); await page.locator('#publishing-prepare').click();
    await page.waitForFunction(() => document.querySelector('#publishing-result')?.textContent.includes('Scheduled successfully') || document.querySelector('#publishing-result')?.textContent.includes('Published successfully'));
    assert.equal(uploads, 3, 'each approved destination plus the general media upload is hosted through the existing route');
    assert.equal(published.destinations[0].connectionId, 'account-a'); assert.equal(published.destinations[1].connectionId, 'account-b');
    assert.match(published.mediaByDestination['account-a:channel-a'].url, /^https:\/\/res\.cloudinary\.example\//); assert.match(published.mediaByDestination['account-b:channel-b'].url, /^https:\/\/res\.cloudinary\.example\//);
    assert.notEqual(published.media.url, published.mediaByDestination['account-a:channel-a'].url, 'approved destination variant is never replaced by the general/original media URL');
    await page.setViewportSize({ width: 390, height: 844 }); assert.equal(await page.locator('#publishing-resize-media').isVisible(), true);
  } finally { await browser?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
