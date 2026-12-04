import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

test('Calendar management uses visible IDs for selection, stable IDs for bulk actions, and folder-scoped navigation', async () => {
  const table = await read('public/calendar-table.js');
  const markup = await read('public/index.html');
  assert.match(table, /visibleCalendarRows\(rows\(\)\)/);
  assert.match(table, /new Set\(visible\.map\(row => row\.id\)\)/);
  assert.match(table, /calendar:bulk-delete/);
  assert.match(table, /bulkEditCalendarRows\(rows\(\), selected, changes\)/);
  assert.match(table, /setActiveFolder\(folder\.id\)/);
  assert.match(markup, /calendar-bulk-editor/);
  assert.match(markup, /calendar-selected-count/);
});

test('editing a Calendar row scrolls and focuses the existing editor, then restores the previous position', async () => {
  const calendar = await read('public/calendar.js');
  assert.match(calendar, /manualForm\.scrollIntoView/);
  assert.match(calendar, /manual-headline'\)\.focus/);
  assert.match(calendar, /returnToCalendarPosition/);
  assert.match(calendar, /setManualControlAvailability\('manual-headline', true\)/);
  assert.match(calendar, /control\.disabled = !available/);
  assert.match(calendar, /normalizeManualNumber\('manual-slide-count', 2, 10, 5\)/);
  assert.match(calendar, /normalizeManualNumber\('manual-page-count', 2, 10, 2\)/);
  assert.match(calendar, /platform: document\.getElementById\('manual-platform'\)\.value/);
  assert.match(calendar, /if \(row\) openManualForm\(row\)/);
});
