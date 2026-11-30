import test from 'node:test';
import assert from 'node:assert/strict';
import { artworkBackground, artworkInstructions, resolveVisualPolicy } from '../src/artwork-policy.mjs';

test('brand-guided is the neutral default and does not mandate a white canvas', () => {
  assert.equal(artworkBackground({}), 'brand-guided');
  const instructions = artworkInstructions({}, 'Use a dark jewel-tone environment.');
  assert.match(instructions, /UNIVERSAL DESIGN FOUNDATION/);
  assert.match(instructions, /TEXT SAFE AREA/);
  assert.doesNotMatch(instructions, /pure white|#FFFFFF|whiten the canvas/i);
});

test('bright and dark policies preserve distinct treatments without a global brightness gate', () => {
  assert.match(resolveVisualPolicy({ visualPreferences: { backgroundPolicy: 'bright-luminous' } }).direction, /does not require a white background/i);
  assert.match(resolveVisualPolicy({ visualPreferences: { backgroundPolicy: 'dark-premium' } }).direction, /do not whiten the canvas/i);
});

test('conflicting restricted styles fail clearly without changing source instructions', () => {
  const brand = { brandName: 'Night Studio', aiInstruction: 'Keep the existing dark editorial direction.', visualPreferences: { restrictedStyles: ['corporate'] } };
  assert.throws(() => artworkInstructions(brand, 'Create a corporate visual.'), error => error.code === 'BRAND_CONFLICT' && /restricted style/i.test(error.message));
  assert.equal(brand.aiInstruction, 'Keep the existing dark editorial direction.');
});
