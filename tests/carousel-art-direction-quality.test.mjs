import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { carouselSlideVisualContext } from '../src/carousel-studio.mjs';
import { generateVisual } from '../src/openai-image.mjs';
import { normalizeArtworkAssessment, assessFullArtwork } from '../src/full-artwork-validation.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const config = { mockMode: false, size: '1024x1536', imageModel: 'gpt-image-2.5-flare', designModel: 'gpt-5.6-luna', quality: 'low', designContextTokens: 0 };
const plan = { imagePrompt: 'Create a premium editorial campaign visual.', imageStyle: 'editorial' };
const copy = { headline: 'Stop losing qualified candidates', supportingCopy: 'Make every application count.', cta: '', customDirection: '', brandContext: {} };

test('carousel slide direction is role-specific and rejects sparse generic composition', () => {
  const context = carouselSlideVisualContext({ strategy: 'problem-solution', campaignPlan: { centralCreativeConcept: 'A confident path from friction to clarity' }, artDirection: { continuityRules: 'Keep a coherent palette.' } }, { role: 'problem', visualIntent: 'Show the hidden friction in an application process.' });
  assert.match(context, /problem-solution; problem/i);
  assert.match(context, /hidden friction/i);
  assert.match(context, /almost-empty solid-color canvas/i);
  assert.match(context, /almost-empty solid-color canvas/i);
  assert.match(context, /duplicated people, limbs, hands/i);
  assert.match(context, /Do not use split-screen/i);
});

test('quality review classifies mocked anatomy, split-scene and typography defects without discarding artwork', () => {
  const review = normalizeArtworkAssessment({ backgroundCanvas: 'pass', typographyWithinSafeFrame: true, criticalTextPresent: true, qualityStatus: 'fail', defects: ['anatomy', 'split-scene', 'tiny-text'], qualityExplanation: 'Extra hands and a merged split scene.', qualityConfidence: 91 });
  assert.equal(review.accepted, true);
  assert.equal(review.qualityReview.status, 'fail');
  assert.deepEqual(review.qualityReview.defects, ['anatomy', 'split-scene', 'tiny-text']);
  assert.equal(review.qualityReview.confidence, 91);
});

test('vision review receives the original local PNG pixels as an input image, not a prompt description', async () => {
  const fixture = fs.existsSync('test-results/reel-layout-1366.png') ? fs.readFileSync('test-results/reel-layout-1366.png') : Buffer.from(png, 'base64');
  const image = `data:image/png;base64,${fixture.toString('base64')}`;
  let request;
  const client = { responses: { create: async value => { request = value; return { output_text: JSON.stringify({ backgroundCanvas: 'pass', typographyWithinSafeFrame: true, criticalTextPresent: true, qualityStatus: 'pass', defects: [], qualityExplanation: 'Coherent fixture.', qualityConfidence: 84 }) }; } } };
  const review = await assessFullArtwork({ client, config, image, backgroundPolicy: 'brand-guided', copy: { headline: 'Quality fixture' } });
  assert.equal(request.input[0].content[0].type, 'input_image');
  assert.equal(request.input[0].content[0].image_url, image);
  assert.equal(request.input[0].content[0].detail, 'high');
  assert.equal(review.qualityReview.status, 'pass');
});

test('first-generation carousel artwork uses its real canvas without a reformat instruction', async () => {
  const prompts = [];
  const client = {
    images: { generate: async request => { prompts.push(request.prompt); return { data: [{ b64_json: png }] }; } },
    responses: { create: async () => ({ output_text: JSON.stringify({ backgroundCanvas: 'pass', typographyWithinSafeFrame: true, criticalTextPresent: true }) }) }
  };
  await generateVisual({ config, plan, quality: 'draft', client, fullArtwork: true, copy: { ...copy, firstGeneration: true }, targetCanvas: { width: 1080, height: 1350, id: 'portrait' }, reviewOnly: true });
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /CANVAS COMPOSITION: Create a complete new composition specifically for 1080 × 1350/);
  assert.doesNotMatch(prompts[0], /REFORMAT EXISTING APPROVED DESIGN/);
  assert.match(prompts[0], /ESSENTIAL HEADLINE/);
});

test('inconclusive carousel quality is retained for review without another image request', async () => {
  let images = 0;
  const client = {
    images: { generate: async () => { images += 1; return { data: [{ b64_json: png }] }; } },
    responses: { create: async () => ({ output_text: JSON.stringify({ backgroundCanvas: 'pass', typographyWithinSafeFrame: false, criticalTextPresent: false }) }) }
  };
  const result = await generateVisual({ config, plan, quality: 'draft', client, fullArtwork: true, copy, reviewOnly: true });
  assert.equal(images, 1);
  assert.equal(result.artworkRequiresReview, true);
  assert.equal(result.artworkAttempts, 1);
});
