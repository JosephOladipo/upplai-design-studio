import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarPromptIdentity, compileCalendarPrompts } from '../src/calendar-prompt-studio.js';

test('Calendar Prompt Studio compiles exact copy locally with stable identity and no global brand instruction', () => {
  const row = { id: 'legacy-42', headline: 'Exact headline', supportingCopy: 'Exact supporting copy', cta: 'Apply now', ai: { direction: 'Warm editorial' }, contentFormat: 'single-image' };
  const prompts = compileCalendarPrompts(row);
  assert.equal(calendarPromptIdentity(row), 'calendar:legacy-42');
  assert.match(prompts.creative, /Exact headline/);
  assert.match(prompts.creative, /Exact supporting copy/);
  assert.match(prompts.creative, /Do not apply automatic global Brand Kit restrictions/);
  assert.doesNotMatch(prompts.creative, /PERMANENT BRAND AI INSTRUCTIONS/);
  assert.match(prompts.production, /Calendar identity: calendar:legacy-42/);
});
