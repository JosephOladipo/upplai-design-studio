import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);

test('the browser can load the shared Carousel correction module required by Calendar rendering', async () => {
  const app = require('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/src/carousel-corrections.mjs`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /javascript/);
    assert.match(await response.text(), /buildCarouselCorrectionInstruction/);
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test('the browser can load only the newly required publishing handoff modules', async () => {
  const app = require('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    for (const [moduleName, exportedSymbol] of [['destination-registry.mjs', 'normalizeDestination'], ['publishing-handoff.mjs', 'handoffToPublishing']]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/src/${moduleName}`);
      assert.equal(response.status, 200, moduleName);
      assert.match(response.headers.get('content-type') || '', /javascript/);
      assert.match(await response.text(), new RegExp(exportedSymbol));
    }
    const serverOnly = await fetch(`http://127.0.0.1:${server.address().port}/src/zernio.mjs`);
    assert.equal(serverOnly.status, 404);
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Calendar table module remains browser-parseable after batch integration', () => {
  const source = fs.readFileSync(new URL('../public/calendar-table.js', import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?;\r?$/gm, '')
    .replace(/^export\s+/gm, '');
  assert.doesNotThrow(() => new vm.Script(source, { filename: 'calendar-table.js' }));
  assert.match(fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), /calendar-table\.js\?v=calendar-stabilization-2/);
});
