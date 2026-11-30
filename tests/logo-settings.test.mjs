import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLogoSettings, logoGenerationInstruction } from '../src/logo-settings.mjs';
import { createManualRow, bulkEditCalendarRows, saveCalendar, loadCalendar } from '../src/calendar.js';
import { calendarRowToDesignInput } from '../src/design-controller.js';

test('brand defaults and post overrides resolve logo visibility predictably', () => {
  const visible = { logoVisibility: 'visible', logoPlacement: 'auto' };
  assert.deepEqual(resolveLogoSettings({}, visible, { composition: 'left' }), { visibility: 'visible', placement: 'top-left', requestedPlacement: 'auto' });
  assert.equal(resolveLogoSettings({ logoVisibility: 'hidden' }, visible).visibility, 'hidden');
  assert.equal(resolveLogoSettings({ logoVisibility: 'visible' }, { logoVisibility: 'hidden', logoPlacement: 'auto' }).visibility, 'visible');
});

test('hidden logo generation expressly forbids logo, wordmark, and substitute branding', () => {
  const instruction = logoGenerationInstruction(resolveLogoSettings({ logoVisibility: 'hidden' }, { logoVisibility: 'visible' }));
  assert.match(instruction, /do not render any logo/i);
  assert.match(instruction, /wordmark/i);
  assert.match(instruction, /substitute branding/i);
});

test('manual placement persists through a Calendar row and design input', () => {
  const row = createManualRow({ date: '2026-12-01', headline: 'Logo test', style: 'OpenAI Style', logoVisibility: 'visible', logoPlacement: 'bottom-right' }).row;
  const storage = (() => { const values = new Map(); return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) }; })();
  saveCalendar([row], storage);
  const reloaded = loadCalendar(storage).rows[0];
  const input = calendarRowToDesignInput(reloaded);
  assert.equal(reloaded.logoPlacement, 'bottom-right');
  assert.equal(input.logoPlacement, 'bottom-right');
});

test('bulk logo visibility changes only selected logo fields', () => {
  const first = createManualRow({ date: '2026-12-01', headline: 'One', style: 'OpenAI Style', logoVisibility: 'default' }).row;
  const second = { ...first, id: 'two', headline: 'Two', logoVisibility: 'visible' };
  const changed = bulkEditCalendarRows([first, second], new Set([first.id, second.id]), { logoVisibility: 'hidden' });
  assert.deepEqual(changed.map(row => row.logoVisibility), ['hidden', 'hidden']);
  assert.deepEqual(changed.map(row => row.headline), ['One', 'Two']);
  assert.deepEqual(changed.map(row => row.ai.visualStyle), [first.ai.visualStyle, first.ai.visualStyle]);
});
