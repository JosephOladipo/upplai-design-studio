import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require(process.env.UPPLAI_PLAYWRIGHT_MODULE || 'playwright')); } catch {}

const viewports = [
  { width: 1920, height: 1080, desktop: true },
  { width: 1440, height: 1000, desktop: true },
  { width: 1366, height: 900, desktop: true },
  { width: 1024, height: 900, desktop: true },
  { width: 768, height: 900, desktop: false },
  { width: 390, height: 844, desktop: false },
  { width: 360, height: 800, desktop: false }
];

test('Reel Builder shell contains its workspace at all supported breakpoints', { skip: !chromium ? 'Install Playwright or set UPPLAI_PLAYWRIGHT_MODULE for browser coverage' : false, timeout: 120000 }, async () => {
  process.env.OPENAI_MOCK_MODE = 'true';
  const app = require('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.UPPLAI_BROWSER_CHANNEL || 'msedge', headless: true });
    for (const viewport of viewports) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      if (viewport.width <= 767) {
        await page.getByRole('button', { name: 'More', exact: true }).click();
        await page.locator('[data-mobile-workspace="reels"]').click();
      } else {
        await page.getByRole('button', { name: 'Reels', exact: true }).click();
      }
      await page.locator('#section-reels').waitFor({ state: 'visible' });
      await page.locator('.reel-project-header').waitFor({ state: 'visible' });

      const layout = await page.evaluate(() => {
        const rect = selector => {
          const node = document.querySelector(selector);
          const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
          return { left, right, top, bottom, width, height };
        };
        const sourceButtons = [...document.querySelectorAll('#reel-start-options button')].map(button => {
          const { left, right, top, bottom } = button.getBoundingClientRect();
          return { left, right, top, bottom };
        });
        return {
          scrollWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
          sidebar: rect('#studio-navigation'),
          workspace: rect('#section-reels'),
          heading: rect('.reel-project-header'),
          preview: rect('#reel-preview'),
          sourceButtons
        };
      });
      assert.ok(layout.scrollWidth <= layout.viewportWidth + 1, `${viewport.width}px has horizontal page overflow`);
      assert.ok(layout.heading.bottom <= layout.workspace.bottom + 1, `${viewport.width}px header escapes the Reel workspace`);
      assert.ok(layout.preview.width > 0 && layout.preview.height > 0, `${viewport.width}px preview is not measurable`);
      assert.ok(Math.abs((layout.preview.height / layout.preview.width) - (16 / 9)) < .05, `${viewport.width}px preview lost its 9:16 aspect ratio`);
      for (let i = 0; i < layout.sourceButtons.length; i++) {
        for (let j = i + 1; j < layout.sourceButtons.length; j++) {
          const a = layout.sourceButtons[i], b = layout.sourceButtons[j];
          const overlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          assert.equal(overlap, 0, `${viewport.width}px source selection buttons overlap`);
        }
      }
      if (viewport.desktop) assert.ok(layout.workspace.left >= layout.sidebar.right - 1, `${viewport.width}px sidebar overlaps the workspace`);
      fs.mkdirSync('test-results', { recursive: true });
      await page.screenshot({ path: `test-results/reel-layout-${viewport.width}.png`, fullPage: false });
      await page.close();
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
