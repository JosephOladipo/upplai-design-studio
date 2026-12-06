import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url); const { chromium }=require('playwright');

test('Storage workspace scans, creates backups and previews a confirmation-gated restore', { timeout:60000 }, async () => {
  const app=require('../server.js'), server=app.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve)); let browser;
  try { browser=await chromium.launch({headless:true,executablePath:process.env.UPPLAI_BROWSER_EXECUTABLE||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}); const page=await browser.newPage({viewport:{width:1440,height:1000}}); await page.goto(`http://127.0.0.1:${server.address().port}`); await page.locator('#nav-storage').click(); await page.locator('#storage-scan').click(); await page.locator('#storage-recovery-status').getByText(/Scan complete/).waitFor(); await page.locator('#storage-backup').click(); await page.locator('#storage-backup-select').waitFor(); assert.ok(await page.locator('#storage-backup-select option').count()>1); await page.locator('#storage-backup-preview').click(); await page.locator('#storage-restore-preview').getByText(/Backup has/).waitFor(); } finally { await browser?.close(); server.closeAllConnections?.(); await new Promise(resolve=>server.close(resolve)); }
});
