import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildCarouselCorrectionInstruction, selectedCorrectionDefects } from '../src/carousel-corrections.mjs';

test('targeted correction instruction preserves approved campaign copy and names only selected defects', () => {
  const instruction = buildCarouselCorrectionInstruction({ defects: ['anatomy', 'split-scene', 'not-real'], headline: 'Match the role', body: 'Tailor every application.', cta: '', role: 'problem', campaign: 'From generic to targeted resumes', direction: 'Premium clean editorial' });
  assert.match(instruction, /Correct anatomy/i);
  assert.match(instruction, /accidental split-screen/i);
  assert.match(instruction, /Match the role/);
  assert.match(instruction, /Tailor every application/);
  assert.doesNotMatch(instruction, /not-real/);
  assert.deepEqual(selectedCorrectionDefects(['anatomy','anatomy','bad']), ['anatomy']);
});

test('Carousel Fix with AI keeps candidate and original references separate until explicit acceptance', () => {
  const source = fs.readFileSync('public/carousel.js', 'utf8');
  assert.match(source, /id = 'carousel-fix-slide'/);
  assert.match(source, /correctionCandidateAssetId/);
  assert.match(source, /correctionOriginalAssetId/);
  assert.match(source, /saveCarouselVisualAsset\(candidateRef/);
  assert.match(source, /\/api\/ai\/refine-visual/);
  assert.match(source, /carousel-correction-accept/);
  assert.match(source, /slide\.settings\.visualAssetId = slide\.settings\.correctionCandidateAssetId/);
});
