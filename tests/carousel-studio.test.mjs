import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarouselGenerationCoordinator, createCarouselProject, normalizeCarouselStudioInput } from '../src/carousel-studio.mjs';
import { generateCarouselContent, normalizeCarouselContentInput } from '../src/carousel-content.mjs';

const input = { topic: 'Resume clarity', slideCount: 3, designMode: 'full-ai-artwork', source: 'calendar', sourceIdentity: 'row-1' };
const plan = { title: 'Resume clarity', slides: [{ role: 'cover', headline: 'Start clear' }, { role: 'insight', headline: 'Show proof' }, { role: 'cta', headline: 'Take action' }] };

test('Carousel Studio creates one shared source-aware project with art direction and slide statuses', () => {
  const project = createCarouselProject(input, plan);
  assert.equal(project.schemaVersion, 2);
  assert.equal(project.source, 'calendar');
  assert.equal(project.sourceIdentity, 'row-1');
  assert.equal(project.artDirection.palette.includes('message-appropriate'), true);
  assert.deepEqual(project.slides.map(slide => slide.visualStatus), ['pending', 'pending', 'pending']);
  assert.equal(normalizeCarouselStudioInput({ ...input, slideCount: 'auto' }).slideCount, 5);
  assert.equal(normalizeCarouselStudioInput({ topic: 'Default image carousel' }).designMode, 'full-ai-artwork');
});

test('AI-assisted Carousel persists a generated visual asset instead of silently becoming a template', async () => {
  const engine = createCarouselGenerationCoordinator({
    planContent: async () => plan,
    generateVisual: async ({ index }) => ({ assetRef: `assisted-asset-${index}` })
  });
  const project = await engine.generate({ ...input, designMode: 'ai-assisted' });
  assert.equal(project.status, 'ready');
  assert.deepEqual(project.slides.map(slide => slide.assetRef), ['assisted-asset-0', 'assisted-asset-1', 'assisted-asset-2']);
  assert.ok(project.slides.every(slide => slide.renderedHtml === 'native-carousel-layout'));
});

test('a supplied AI Designer carousel blueprint retains its slide-specific copy through shared artwork generation', async () => {
  const blueprint = { title: 'Designer title', description: 'Designer description', slides: plan.slides.map((slide, index) => ({ ...slide, body: `Specific body ${index + 1}` })) };
  const received = [];
  const engine = createCarouselGenerationCoordinator({
    planContent: async input => input.carouselBlueprint,
    generateVisual: async ({ slide }) => { received.push(slide.content); return { assetRef: `designer-${slide.index}` }; }
  });
  const project = await engine.generate({ ...input, carouselBlueprint: blueprint });
  assert.equal(project.title, 'Designer title');
  assert.deepEqual(received.map(slide => slide.body), ['Specific body 1', 'Specific body 2', 'Specific body 3']);
});

test('Full AI Carousel never silently becomes a template and preserves successful slides after a failure', async () => {
  const persisted = [];
  let failOnce = true;
  const engine = createCarouselGenerationCoordinator({
    planContent: async () => plan,
    generateVisual: async ({ index }) => { if (index === 1 && failOnce) { failOnce = false; throw new Error('provider unavailable'); } return { assetRef: `asset-${index}` }; },
    persist: async project => persisted.push(project)
  });
  const project = await engine.generate(input);
  assert.equal(project.status, 'partial');
  assert.equal(project.slides[0].assetRef, 'asset-0');
  assert.equal(project.slides[1].visualStatus, 'failed');
  assert.equal(project.slides[2].assetRef, 'asset-2');
  assert.ok(persisted.length >= 4);
  const retried = await engine.retrySlide(project, 1, input);
  assert.equal(retried.status, 'ready');
  assert.equal(retried.slides[0].assetRef, 'asset-0');
});

test('Template mode remains usable when visual generation is unavailable', async () => {
  const engine = createCarouselGenerationCoordinator({ planContent: async () => plan, generateVisual: async () => { throw new Error('should not run'); } });
  const project = await engine.generate({ ...input, designMode: 'template' });
  assert.equal(project.status, 'ready');
  assert.ok(project.slides.every(slide => slide.renderedHtml === 'native-template'));
});

test('strategy planning creates role-specific, non-repetitive campaign slides and confines CTA to the final action', async () => {
  const input = normalizeCarouselContentInput({ topic: 'Improve interview preparation', slideCount: 5, strategy: 'problem-solution', renderMode: 'full-ai-artwork' });
  const campaign = await generateCarouselContent({ config: { mockMode: true }, input });
  assert.equal(campaign.strategy, 'problem-solution');
  assert.equal(campaign.slides[0].role, 'cover');
  assert.equal(campaign.slides.at(-1).role, 'cta');
  assert.ok(campaign.slides.slice(0, -1).every(slide => !slide.cta));
  assert.equal(new Set(campaign.slides.map(slide => slide.visualIntent)).size, campaign.slides.length);
});
