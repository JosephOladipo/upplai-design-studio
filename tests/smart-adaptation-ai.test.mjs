import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
process.env.OPENAI_MOCK_MODE = 'true';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('AI Canvas and AI Redesign require an image reference and return declared target canvases in mock mode', async () => {
  const app = require('../server.js'); const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  try {
    for (const method of ['ai-canvas', 'ai-redesign']) {
      const form = new FormData(); form.append('image', new Blob([png], { type: 'image/png' }), 'approved.png'); form.append('target', JSON.stringify({ width: 1080, height: 1920 })); form.append('method', method); form.append('quality', 'draft'); form.append('copy', JSON.stringify({ headline: 'Approved headline', supportingCopy: 'Approved supporting copy', cta: 'Approved CTA' })); form.append('brand', JSON.stringify({}));
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/adaptation/ai`, { method: 'POST', body: form }); const body = await response.json();
      assert.equal(response.status, 200); assert.equal(body.mockMode, true); assert.equal(body.method, method); assert.deepEqual(body.target, { width: 1080, height: 1920 }); assert.match(body.image, /^data:image\/svg\+xml;base64,/); assert.equal(body.requiresManualReview, true);
    }
  } finally { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
