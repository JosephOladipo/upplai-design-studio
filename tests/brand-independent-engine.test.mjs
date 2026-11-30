import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrandProfile, loadBrandKit, loadBrandProfiles, saveBrandKit, selectBrandProfile } from '../src/brand-kit.js';
import { artworkInstructions, resolveVisualPolicy } from '../src/artwork-policy.mjs';
import { generateVisual } from '../src/openai-image.mjs';

const memoryStorage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
};
const brand = (name, colors, visualPreferences = {}) => ({ brandName: name, aiInstruction: `${name} permanent instruction.`, colors, fonts: { heading: 'Arial', body: 'Arial' }, visualPreferences });
const violet = { primary: '#6D28D9', secondary: '#312E81', accent: '#F59E0B', dark: '#111827', light: '#F5F3FF' };

test('separate profiles persist independently and a new brand never inherits Upplai assets or instructions', () => {
  const storage = memoryStorage();
  const original = loadBrandKit(storage);
  assert.equal(original.brandName, 'Upplai');
  const other = createBrandProfile('Night Studio', storage);
  assert.equal(other.aiInstruction, '');
  assert.equal(other.logos.primary, '');
  assert.notEqual(other.colors.primary, original.colors.primary);
  const saved = saveBrandKit({ ...other, aiInstruction: 'Dark editorial work only.\nKeep full contrast.', colors: violet, visualPreferences: { backgroundPolicy: 'custom', backgroundInstructions: 'Use a charcoal gallery background with warm rim light.', logoPreference: 'text' } }, storage);
  selectBrandProfile(original.brandId, storage);
  assert.equal(loadBrandKit(storage).aiInstruction, original.aiInstruction);
  selectBrandProfile(saved.brandId, storage);
  const reloaded = loadBrandKit(storage);
  assert.equal(reloaded.aiInstruction, 'Dark editorial work only.\nKeep full contrast.');
  assert.equal(reloaded.visualPreferences.backgroundInstructions, 'Use a charcoal gallery background with warm rim light.');
  assert.equal(loadBrandProfiles(storage).profiles.length, 2);
});

test('prompt construction uses only the selected brand and keeps full policy hierarchy', () => {
  const night = brand('Night Studio', violet, { backgroundPolicy: 'dark-premium', brightnessPreference: 'dark', preferredStyles: ['luxury'] });
  const prompt = artworkInstructions(night, 'Use a cinematic dark gallery composition.', 'luxury');
  assert.match(prompt, /1\. GLOBAL TECHNICAL/);
  assert.match(prompt, /2\. SELECTED BRAND IDENTITY/);
  assert.match(prompt, /3\. SELECTED VISUAL TREATMENT: dark-premium/);
  assert.match(prompt, /4\. INDIVIDUAL POST-SPECIFIC/);
  assert.match(prompt, /#6D28D9/);
  assert.doesNotMatch(prompt, /Upplai|#50C4F8/i);
});

test('bright does not require white, dark is not rejected by brightness, and conflicts are actionable', () => {
  assert.match(resolveVisualPolicy(brand('Bright', violet, { backgroundPolicy: 'bright-luminous' })).direction, /does not require a white background/i);
  const dark = resolveVisualPolicy(brand('Dark', violet, { backgroundPolicy: 'dark-premium', brightnessPreference: 'dark' }), 'Dark graphite studio');
  assert.equal(dark.resolvedTone, 'dark');
  assert.throws(() => resolveVisualPolicy(brand('Restricted', violet, { restrictedStyles: ['corporate'] }), 'Create a corporate visual.'), error => error.code === 'BRAND_CONFLICT');
});

test('mock image generation reflects the selected brand rather than a global Upplai palette', async () => {
  const context = brand('Night Studio', violet, { backgroundPolicy: 'dark-premium' });
  const result = await generateVisual({ config: { mockMode: true, size: '1024x1536' }, plan: { imagePrompt: 'A sculpture', imageStyle: 'luxury', subjectPlacement: 'right' }, quality: 'draft', fullArtwork: true, copy: { brandContext: context, customDirection: 'A dark premium setting.' } });
  const svg = Buffer.from(result.image.split(',')[1], 'base64').toString('utf8');
  assert.match(svg, /#111827/);
  assert.match(svg, /#6D28D9/);
  assert.doesNotMatch(svg, /#50C4F8/i);
});
