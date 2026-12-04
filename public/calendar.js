import { setupInstructionEditor } from '/src/instruction-limits.js';
const columns = [
  'Date',
  'Headline',
  'Supporting Copy',
  'CTA',
  'Design Method',
  'Visual Style',
  'Visual Subject',
  'Composition',
  'Visual Direction',
  'Quality',
  'Render Mode',
  'Design Prompt',
  'Content Format','Raw Copy','Creative Direction','Text Mode','Slide Count','Page Count','Reel Duration','Audio Mode','Reference Usage'
];

import {
  importCalendarCsv,
  loadCalendar,
  saveCalendar,
  clearCalendar,
  createManualRow,
  updateManualRow,
  deleteCalendarRow, deleteCalendarRows,
  shouldConfirmCalendarReplacement,
  localDateKey
} from '/src/calendar.js';
import { designStyles } from '/src/styles.js';
import { visualStyles, subjectTypes, compositions } from '/src/ai-plan.mjs';

const exampleRows = [
  [
    '2026-09-21',
    '5 Resume Mistakes Costing You Interviews',
    'Small resume mistakes can prevent strong candidates from reaching the interview stage.',
    'Check Your Resume',
    'Bold Statement',
    '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''
  ],
  [
    '2026-09-22',
    '4 Interview Hacks That Actually Work',
    'Small changes in how you prepare can make a big difference.',
    'Learn More',
    'OpenAI Style',
    'Editorial',
    'No Main Subject',
    'Left',
    'Premium modern interview environment, no people, soft daylight, clean professional atmosphere, leave negative space on the left for headline text.',
    'Draft',
    'full-ai-artwork',
    'Use transparent intentional artwork on a pure white canvas.',
    'single-image','','','','','','','',''
  ]
];

const escapeCell = value => {
  const cell = String(value ?? '');
  return /[",\r\n]/.test(cell)
    ? `"${cell.replaceAll('"', '""')}"`
    : cell;
};

function downloadTemplate() {
  const csv = [columns, ...exampleRows]
    .map(row => row.map(escapeCell).join(','))
    .join('\r\n');
  const blob = new Blob([`\uFEFF${csv}\r\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'upplai-content-calendar-template.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const downloadButton = document.getElementById('download-calendar-template');
const upload = document.getElementById('calendar-csv');
const status = document.getElementById('calendar-status');
const importErrors = document.getElementById('calendar-import-errors');
const empty = document.getElementById('calendar-empty');
const workspace = document.getElementById('calendar-workspace');
const clearButton = document.getElementById('clear-calendar');
const addButton = document.getElementById('add-calendar-post');
const manualForm = document.getElementById('manual-calendar-form');
const calendarDebug = new URLSearchParams(location.search).has('calendarDebug') && ['localhost', '127.0.0.1'].includes(location.hostname);
const reportCalendarImport = detail => { if (calendarDebug) console.debug('[Calendar import]', detail); };
const manualErrors = document.getElementById('manual-calendar-errors');
const manualStyle = document.getElementById('manual-style');
const manualAi = document.getElementById('manual-ai-fields');
const fieldLabel = id => document.getElementById(id)?.closest('label');
const formatSpecificFields = ['manual-raw-copy','manual-creative-direction','manual-text-mode','manual-slide-count','manual-page-count','manual-reel-duration','manual-audio-mode','manual-reference-usage'];
const aiOnlyFields = ['manual-visual-style','manual-subject','manual-composition','manual-logo-visibility','manual-logo-placement','manual-render-mode','manual-design-prompt','manual-direction','manual-quality'];
const setManualControlAvailability = (id, available) => {
  const control = document.getElementById(id);
  const label = fieldLabel(id);
  if (label) label.hidden = !available;
  if (control) control.disabled = !available;
};
const normalizeManualNumber = (id, min, max, fallback) => {
  const control = document.getElementById(id);
  if (!control || control.disabled) return;
  const value = Number(control.value);
  if (!Number.isFinite(value) || value < min || value > max) control.value = String(fallback);
};
function updateManualFormatFields() {
  const format = document.getElementById('manual-content-format').value;
  const show = new Set({
    'single-image': ['manual-creative-direction'], carousel: ['manual-raw-copy','manual-slide-count','manual-creative-direction'], 'multi-page': ['manual-raw-copy','manual-page-count','manual-creative-direction'], ai_designer: ['manual-raw-copy','manual-creative-direction','manual-text-mode','manual-reference-usage'], reel: ['manual-raw-copy','manual-reel-duration','manual-audio-mode','manual-creative-direction'], auto: ['manual-raw-copy','manual-creative-direction']
  }[format] || ['manual-creative-direction']);
  formatSpecificFields.forEach(id => setManualControlAvailability(id, show.has(id)));
  // Headline is a required canonical field for every Calendar row. Hiding it
  // made native constraint validation block submit before our save handler ran.
  setManualControlAvailability('manual-headline', true);
  ['manual-copy','manual-cta','manual-style'].forEach(id => setManualControlAvailability(id, format === 'single-image'));
  const aiVisible = format === 'single-image' && manualStyle.value === 'openai-style';
  manualAi.hidden = !aiVisible;
  aiOnlyFields.forEach(id => setManualControlAvailability(id, aiVisible));
  if (aiVisible) document.getElementById('manual-logo-placement').disabled = document.getElementById('manual-logo-visibility').value === 'hidden';
  normalizeManualNumber('manual-slide-count', 2, 10, 5);
  normalizeManualNumber('manual-page-count', 2, 10, 2);
  normalizeManualNumber('manual-reel-duration', 5, 120, 15);
}
let editingId = null;
let editReturnScrollY = null;
for (const style of designStyles) manualStyle.add(new Option(style.name, style.id));
const labelFor = value => value === 'auto' ? 'Auto' : value === 'none' ? 'No Main Subject' : value === '3d' ? '3D' : value[0].toUpperCase() + value.slice(1);
const fill = (element, values) => values.forEach(value => element.add(new Option(labelFor(value), value)));
fill(document.getElementById('manual-visual-style'), visualStyles);
fill(document.getElementById('manual-subject'), subjectTypes);
fill(document.getElementById('manual-composition'), ['auto', ...compositions]);
function openManualForm(row) {
  if (row) editReturnScrollY = window.scrollY;
  editingId = row?.id ?? null;
  manualForm.reset();
  document.getElementById('manual-date').value = row?.date ?? localDateKey();
  document.getElementById('manual-headline').value = row?.headline ?? '';
  document.getElementById('manual-copy').value = row?.supportingCopy ?? '';
  document.getElementById('manual-cta').value = row?.cta ?? '';
  document.getElementById('manual-platform').value = row?.platform ?? '';
  document.getElementById('manual-content-format').value = row?.contentFormat ?? 'single-image';
  manualStyle.value = row?.style ?? 'premium-editorial';
  document.getElementById('manual-visual-style').value = row?.ai?.visualStyle ?? 'auto';
  document.getElementById('manual-subject').value = row?.ai?.subjectType ?? 'auto';
  document.getElementById('manual-composition').value = row?.ai?.composition ?? 'auto';
  document.getElementById('manual-direction').value = row?.ai?.direction ?? '';
  document.getElementById('manual-render-mode').value = row?.ai?.renderMode || 'visual-native-text';
  document.getElementById('manual-design-prompt').value = row?.ai?.designPrompt || '';
  document.getElementById('manual-quality').value = row?.ai?.quality ?? 'draft';
  document.getElementById('manual-logo-visibility').value = row?.logoVisibility ?? 'default';
  document.getElementById('manual-logo-placement').value = row?.logoPlacement ?? 'auto';
  document.getElementById('manual-raw-copy').value = row?.rawCopy ?? ''; document.getElementById('manual-creative-direction').value = row?.creativeDirection ?? ''; document.getElementById('manual-text-mode').value = row?.textMode ?? 'auto'; document.getElementById('manual-slide-count').value = row?.slideCount || ''; document.getElementById('manual-page-count').value = row?.pageCount || ''; document.getElementById('manual-reel-duration').value = row?.reelDuration || ''; document.getElementById('manual-audio-mode').value = row?.audioMode ?? ''; document.getElementById('manual-reference-usage').value = row?.referenceUsage ?? 'none';
  manualErrors.textContent = '';
  manualAi.hidden = manualStyle.value !== 'openai-style';
  manualForm.querySelector('h2').textContent = editingId ? 'Edit Post' : 'Add Post';
  manualForm.querySelector('[type="submit"]').textContent = editingId ? 'Save Changes' : 'Save Post';
  manualForm.hidden = false;
  manualForm.dataset.contentFormat = document.getElementById('manual-content-format').value;
  updateManualFormatFields();
  if (row) requestAnimationFrame(() => {
    manualForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('manual-headline').focus({ preventScroll: true });
  });
}
addButton.addEventListener('click', () => openManualForm());
document.addEventListener('calendar:edit', event => {
  const row = (loadCalendar()?.rows || []).find(item => item.id === event.detail?.id);
  if (row) openManualForm(row);
});
document.addEventListener('calendar:delete', event => {
  const id = event.detail?.id;
  const existing = loadCalendar()?.rows || [];
  const row = existing.find(item => item.id === id);
  if (!row || !window.confirm(`Delete “${row.headline}” from the Calendar?`)) return;
  saveCalendar(deleteCalendarRow(existing, id));
  status.textContent = 'Post deleted from Calendar.';
  document.dispatchEvent(new CustomEvent('calendar:changed', { detail: { removedId: id, resultRef: row.resultRef } }));
});
document.addEventListener('calendar:bulk-delete', event => {
  const ids = new Set(event.detail?.ids || []);
  const existing = loadCalendar()?.rows || [];
  const removed = existing.filter(row => ids.has(row.id));
  if (!removed.length || !window.confirm(`Delete ${removed.length} selected post${removed.length === 1 ? '' : 's'}?`)) return;
  saveCalendar(deleteCalendarRows(existing, ids));
  status.textContent = `${removed.length} selected post${removed.length === 1 ? '' : 's'} deleted from Calendar.`;
  document.dispatchEvent(new CustomEvent('calendar:changed', { detail: { removedIds: removed.map(row => row.id), resultRefs: removed.map(row => row.resultRef).filter(Boolean) } }));
});
manualStyle.addEventListener('change', updateManualFormatFields);
document.getElementById('manual-logo-visibility').addEventListener('change', updateManualFormatFields);
document.getElementById('manual-content-format').addEventListener('change', event => { manualForm.dataset.contentFormat = event.target.value; updateManualFormatFields(); });
function returnToCalendarPosition() { if (editReturnScrollY !== null) { window.scrollTo({ top: editReturnScrollY, behavior: 'smooth' }); editReturnScrollY = null; } }
document.getElementById('cancel-calendar-post').addEventListener('click', () => { editingId = null; manualForm.hidden = true; manualForm.reset(); returnToCalendarPosition(); });
manualForm.addEventListener('submit', event => {
  event.preventDefault();
  const existing = loadCalendar()?.rows || [];
  const input = { date: document.getElementById('manual-date').value, headline: document.getElementById('manual-headline').value, supportingCopy: document.getElementById('manual-copy').value, cta: document.getElementById('manual-cta').value, platform: document.getElementById('manual-platform').value, contentFormat: document.getElementById('manual-content-format').value, carousel: existing.find(item => item.id === editingId)?.carousel, style: manualStyle.value, visualStyle: document.getElementById('manual-visual-style').value, subjectType: document.getElementById('manual-subject').value, composition: document.getElementById('manual-composition').value, direction: document.getElementById('manual-direction').value, quality: document.getElementById('manual-quality').value, logoVisibility: document.getElementById('manual-logo-visibility').value, logoPlacement: document.getElementById('manual-logo-placement').value, renderMode: document.getElementById('manual-render-mode').value, designPrompt: document.getElementById('manual-design-prompt').value, rawCopy: document.getElementById('manual-raw-copy').value, creativeDirection: document.getElementById('manual-creative-direction').value, textMode: document.getElementById('manual-text-mode').value, slideCount: document.getElementById('manual-slide-count').value, pageCount: document.getElementById('manual-page-count').value, reelDuration: document.getElementById('manual-reel-duration').value, audioMode: document.getElementById('manual-audio-mode').value, referenceUsage: document.getElementById('manual-reference-usage').value };
  const index = existing.findIndex(row => row.id === editingId);
  const result = index < 0 ? createManualRow(input, existing) : updateManualRow(existing[index], input);
  if (!result.row) { manualErrors.textContent = result.errors.join(' '); return; }
  const rows = index < 0 ? [...existing, result.row] : existing.map((row, rowIndex) => rowIndex === index ? result.row : row);
  try { saveCalendar(rows); } catch { manualErrors.textContent = 'The post could not be saved because browser storage is full or blocked. Your Design Prompt is still in the editor. Free storage and save again before leaving this page.'; return; }
  manualForm.hidden = true; manualForm.reset();
  status.textContent = index < 0 ? 'Post added to Calendar.' : 'Post updated.';
  editingId = null;
  document.dispatchEvent(new CustomEvent('calendar:changed'));
  returnToCalendarPosition();
});

function showSavedCalendar(calendar) {
  const count = calendar.rows.length;
  empty.hidden = true;
  workspace.hidden = count === 0;
  clearButton.hidden = false;
  status.textContent = `Calendar loaded. ${count} post${count === 1 ? '' : 's'} ready.`;
}

function showEmptyCalendar() {
  empty.hidden = false;
  workspace.hidden = true;
  clearButton.hidden = true;
}

function formatIssues(errors) {
  return errors.map(issue => `Row ${issue.row ?? 'CSV'} — ${issue.messages.join(' ')}`);
}

function showImportErrors(errors = []) {
  const list = importErrors.querySelector('ul');
  list.replaceChildren(...formatIssues(errors).map(message => {
    const item = document.createElement('li');
    item.textContent = message;
    return item;
  }));
  importErrors.hidden = !errors.length;
}

function adjustmentSummary(adjustments = {}) {
  const labels = [
    ['visualStylesNormalized', 'Visual Styles normalized'],
    ['visualSubjectsMoved', 'Visual Subjects moved to Visual Direction'],
    ['compositionsDefaulted', 'Compositions defaulted to Auto'],
    ['qualityDefaulted', 'Quality values defaulted to Draft']
  ];
  return labels.filter(([key]) => adjustments[key]).map(([key, label]) => `${adjustments[key]} ${label}`);
}

downloadButton.addEventListener('click', downloadTemplate);

upload.addEventListener('change', async () => {
  const file = upload.files?.[0];
  if (!file) return;
  try {
    const result = importCalendarCsv(await file.text());
    if (!result.rows.length) {
      status.textContent = `No posts imported from ${file.name}. ${result.errors.length} row${result.errors.length === 1 ? '' : 's'} need attention.`;
      showImportErrors(result.errors);
      return;
    }
    const existing = loadCalendar()?.rows || [];
    if (shouldConfirmCalendarReplacement(existing, result.rows) && !window.confirm('Importing this CSV will replace your current Calendar, including manually added posts. Continue?')) {
      upload.value = '';
      return;
    }
    const calendar = saveCalendar(result.rows);
    const persisted = loadCalendar();
    if (!persisted || persisted.rows.length !== result.rows.length) throw new Error('PERSISTENCE_MISMATCH');
    empty.hidden = true;
    workspace.hidden = false;
    clearButton.hidden = false;
    const changes = adjustmentSummary(result.adjustments);
    const attention = result.errors.length ? ` ${result.errors.length} row${result.errors.length === 1 ? '' : 's'} need attention.` : '';
    showImportErrors(result.errors);
    // An import replaces the current data set. It must also start from an
    // unfiltered view; otherwise a prior search/status/date filter can make a
    // successful import appear empty even though its rows were saved.
    let rendering = null;
    const captureRender = event => { rendering = event.detail; };
    document.addEventListener('calendar:rendered', captureRender, { once: true });
    document.dispatchEvent(new CustomEvent('calendar:changed', { detail: { resetSelection: true, closeDetails: true, resetFilters: true } }));
    reportCalendarImport({ parsed: result.totalRows, normalized: result.rows.length, persisted: persisted.rows.length, visible: rendering?.visible ?? -1, mounted: rendering?.mounted ?? -1 });
    if (!rendering || rendering.error || rendering.mounted !== result.rows.length) throw new Error('RENDER_MISMATCH');
    status.textContent = `${calendar.rows.length} post${calendar.rows.length === 1 ? '' : 's'} imported.${changes.length ? ` ${changes.join(' · ')}.` : ''}${attention}`;
  } catch (error) {
    status.textContent = error?.message === 'PERSISTENCE_MISMATCH' || error?.message === 'RENDER_MISMATCH'
      ? `The CSV was read but the Calendar could not confirm all posts were saved and displayed. Your existing Calendar has not been cleared. Reload and try again.`
      : `Could not read ${file.name}. Choose a valid UTF-8 CSV file.`;
  }
});

clearButton.addEventListener('click', () => {
  const resultRefs = (loadCalendar()?.rows || []).map(row => row.resultRef).filter(Boolean);
  clearCalendar();
  upload.value = '';
  status.textContent = 'Calendar cleared.';
  showEmptyCalendar();
  showImportErrors();
  document.dispatchEvent(new CustomEvent('calendar:changed', { detail: { resetSelection: true, closeDetails: true, resultRefs } }));
});

const savedCalendar = loadCalendar();
if (savedCalendar) showSavedCalendar(savedCalendar);
else showEmptyCalendar();

export { columns, exampleRows, escapeCell };

setupInstructionEditor(document.getElementById('manual-design-prompt'));
