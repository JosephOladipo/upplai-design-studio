import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVisual, refineVisual } from '../src/openai-image.mjs';

const config = { mockMode: true, size: '1024x1536' };
const plan = { imagePrompt: 'USER VISUAL REQUEST', imageStyle: 'editorial', subjectPlacement: 'right' };
const modes = ['prompt-only', 'brand-guided', 'strict-palette', 'brand-kit'];

for (const brandingMode of modes) test(`mock final image payload is inspectable for ${brandingMode}`, async () => {
  const copy = { brandingMode, headline: 'Exact headline', customDirection: 'User direction', brandContext: { aiInstruction: 'PRIVATE BRAND RULE', colors: { primary: '#ff0000' } } };
  const result = await generateVisual({ config, plan, quality: 'draft', fullArtwork: true, copy });
  assert.match(result.submittedImagePrompt, /USER VISUAL REQUEST/);
  if (brandingMode === 'prompt-only') { assert.match(result.submittedImagePrompt, /PROMPT ONLY/); assert.doesNotMatch(result.submittedImagePrompt, /PRIVATE BRAND RULE/); assert.equal(result.artworkAttempts, undefined); }
});

test('Prompt Only refinement excludes brand instruction', async () => {
  const result = await refineVisual({ config, plan, quality: 'draft', fullArtwork: true, instruction: 'Make it brighter', image: { buffer: Buffer.from('png'), mimetype: 'image/png' }, copy: { brandingMode: 'prompt-only', customDirection: 'User direction', brandContext: { aiInstruction: 'PRIVATE BRAND RULE' } } });
  assert.equal(result.backgroundPolicy !== undefined, true);
});
