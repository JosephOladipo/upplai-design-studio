import {
  loadCalendar, saveCalendar, calendarSummary, localDateKey, normalizeStatus,
  rowsInOrder, selectAllRows, selectTodayRows, selectUngeneratedRows, getSelectedRowsInOrder, bulkEditCalendarRows, bulkFieldValue
} from '/src/calendar.js';
import { createCalendarQueue, todayEligibleIds, calendarSingleImageInput } from '/src/calendar-generation.js';
import { calendarResultRef, saveCalendarAsset, loadCalendarAsset, resolveCalendarArtwork, removeCalendarAsset, saveMediaVariant, loadMediaVariant, listMediaVariants } from '/src/calendar-assets.js';
import { generateCalendarDesign } from '/app.js';
import { generateCarouselDesign, generateCarouselStudio, studioProjectToDraft } from '/carousel.js';
import { generateMultiPageDesign } from '/multi-page.js';
import { aiRequest, activeBrandContext } from '/src/ai-style.js';
import { downloadPng, previewPngBlob } from '/src/export.js';
import { showProcessing, hideProcessing } from '/src/processing.js';
import { loadContentLibrary, createFolder, renameFolder, deleteFolder, assignFolder, setArchived, groupContentRows } from '/src/content-library.js';
import { visualStyles, subjectTypes, compositions } from '/src/ai-plan.mjs';
import { compileCalendarPrompts, loadCalendarPrompt, saveCalendarPrompt } from '/src/calendar-prompt-studio.js';
import { createBatch, saveBatch, loadBatches, batchSummary, prepareBatch, publishReadyBatch, calendarSchedule } from '/src/batch-production.mjs?v=calendar-recovery-1';
import { platformFitRecommendations, imageDimensions, initialResizeTransform, renderResizedImage } from '/src/media-resize.mjs';
import { formatPresets } from '/src/design-format.js';
import { handoffToPublishing } from '/src/publishing-handoff.mjs';
import { captionSourceIdentity, captionFingerprint, resolveCaption, saveCaption } from '/src/caption-repository.js';
import { mountSmartAdaptationWorkspace } from '/src/smart-adaptation-workspace.mjs';
import { mountSmartAdaptationBatchWorkspace } from '/src/smart-adaptation-batch.mjs';

const labels = {
  ready: 'Ready',
  planning: 'Planning',
  'content-ready': 'Content Ready',
  generating: 'Generating',
  partial: 'Partial',
  'reel-ready': 'Reel Ready',
  generated: 'Generated',
  failed: 'Failed',
  stale: 'Stale',
  skipped: 'Skipped'
};

const human = value =>
  value === 'none' ? 'No Main Subject' :
  value === '3d' ? '3D' :
  value === 'auto' ? 'Auto' :
  String(value || 'Auto')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, character => character.toUpperCase());

const dateLabel = date =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric'
  }).format(new Date(`${date}T00:00:00`));

const empty = document.getElementById('calendar-empty');
const workspace = document.getElementById('calendar-workspace');
const clearButton = document.getElementById('clear-calendar');
const table = document.getElementById('calendar-table-body');
const summary = document.getElementById('calendar-summary');
const eligible = document.getElementById('calendar-eligible-count');
const details = document.getElementById('calendar-details');
const calendarStatus = document.getElementById('calendar-status');
const generateSelected = document.getElementById('generate-selected-calendar');
const generateToday = document.getElementById('generate-today-calendar');
const librarySearch = document.getElementById('calendar-library-search'); const libraryStatus = document.getElementById('calendar-library-status'); const libraryFormat = document.getElementById('calendar-library-format'); const libraryDate = document.getElementById('calendar-library-date'); const libraryFolder = document.getElementById('calendar-library-folder'); const folderList = document.getElementById('calendar-folder-list'); const contentGroup = document.getElementById('calendar-content-group');
const calendarDebug = new URLSearchParams(location.search).has('calendarDebug') && ['localhost', '127.0.0.1'].includes(location.hostname);
const reportCalendarRender = detail => {
  if (calendarDebug) window.__calendarRenderDiagnostics = detail;
  if (calendarDebug) console.debug('[Calendar render]', detail);
  document.dispatchEvent(new CustomEvent('calendar:rendered', { detail }));
  return detail;
};
if (calendarDebug) window.__calendarTableModuleLoaded = true;

const selectionButtons = [
  'select-all-calendar',
  'select-today-calendar',
  'select-ungenerated-calendar',
  'clear-calendar-selection'
].map(id => document.getElementById(id));
const bulkActions = document.getElementById('calendar-bulk-actions');
const selectedCount = document.getElementById('calendar-selected-count');
const bulkEditor = document.getElementById('calendar-bulk-editor');
const bulkEditorSummary = document.getElementById('calendar-bulk-editor-summary');
const bulkFields = {
  visualStyle: document.getElementById('bulk-visual-style'),
  subjectType: document.getElementById('bulk-subject'),
  composition: document.getElementById('bulk-composition'),
  quality: document.getElementById('bulk-quality'),
  renderMode: document.getElementById('bulk-render-mode'),
  logoVisibility: document.getElementById('bulk-logo-visibility'),
  logoPlacement: document.getElementById('bulk-logo-placement')
};
const batchReview = document.getElementById('calendar-batch-review');
const batchSummaryNode = document.getElementById('calendar-batch-summary');
const batchItemsNode = document.getElementById('calendar-batch-items');
const batchSetup = document.getElementById('calendar-batch-setup');
const batchSetupSummary = document.getElementById('calendar-batch-setup-summary');
const batchScheduleSetup = document.getElementById('calendar-batch-schedule-setup');
const batchSchedulePreview = document.getElementById('calendar-batch-schedule-preview');

const review = document.getElementById('calendar-review');
const reviewEmpty = document.getElementById('calendar-review-empty');
const reviewSelect = document.getElementById('calendar-review-select');
const reviewPrevious = document.getElementById('review-previous');
const reviewNext = document.getElementById('review-next');
const reviewCount = document.getElementById('calendar-review-count');
const reviewPosition = document.getElementById('calendar-review-position');
const reviewPreview = document.getElementById('calendar-review-preview');
const reviewMeta = document.getElementById('calendar-review-meta');
const reviewMessage = document.getElementById('calendar-review-message');
const reviewDownload = document.getElementById('download-calendar-review');
const reviewRegenerate = document.getElementById('regenerate-calendar-review');
const reviewEditDesign = document.getElementById('edit-calendar-design');
const carouselReviewControls = document.getElementById('carousel-review-controls');
const carouselReviewStrip = document.getElementById('carousel-review-strip');
const carouselReviewPrevious = document.getElementById('carousel-review-previous');
const carouselReviewNext = document.getElementById('carousel-review-next');
const carouselReviewPosition = document.getElementById('carousel-review-position');
let selectedIds = new Set();
let detailId = null;
let reviewId = null;
let reviewObjectUrl = null;
let reviewLoadEpoch = 0;
let carouselSlideIndex = 0;
let activeBatch = null;
let calendarPage = 1;
let calendarPageSize = 25;

const sessionResults = new Map();

const optionLabel = value => value === 'auto' ? 'Auto' : value === 'none' ? 'No Main Subject' : value === '3d' ? '3D' : String(value).replaceAll('-', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
function fillBulkOptions(element, values) { element.replaceChildren(new Option('No change', ''), ...values.map(value => new Option(optionLabel(value), value))); }
fillBulkOptions(bulkFields.visualStyle, visualStyles);
fillBulkOptions(bulkFields.subjectType, subjectTypes);
fillBulkOptions(bulkFields.composition, ['auto', ...compositions]);
fillBulkOptions(bulkFields.quality, ['draft', 'standard', 'premium']);

const plannedCalendarFormat = row => row.contentFormat === 'ai_designer'
  ? ({ single_image: 'single-image', carousel: 'carousel', multi_page: 'multi-page' }[row.aiDesignerPlan?.format] || 'single-image')
  : row.contentFormat;
const isPaginatedCalendarResult = row => ['carousel', 'multi-page'].includes(plannedCalendarFormat(row));
const publishingCalendarResult = row => ({
  ...row,
  contentType: row.contentFormat === 'reel' ? 'video' : plannedCalendarFormat(row),
  contentFormat: row.contentFormat === 'reel' ? 'reel' : plannedCalendarFormat(row),
  ...(row.contentFormat === 'reel' ? { reelMediaRef: row.reelRenderRef || '' } : {})
});
async function sendCalendarResultToPublishing(row, control = null) {
  if (!row?.resultRef && !row?.reelRenderRef) throw new Error('This post has no saved generated media. Generate or restore the design before sending it to Publish.');
  if (control) control.disabled = true;
  calendarStatus.textContent = 'Preparing the saved design for Publishing…';
  try {
    await handoffToPublishing(publishingCalendarResult(row));
    calendarStatus.textContent = 'Design ready in Publishing.';
  } catch (error) {
    calendarStatus.textContent = error.message || 'This design could not be prepared for Publishing.';
  } finally { if (control) control.disabled = false; }
}

function convertRowsToBatchReels(rowsToConvert) {
  const eligibleRows = rowsToConvert.filter(row => row?.id && row.resultRef && row.contentFormat !== 'reel');
  const ineligibleRows = rowsToConvert.filter(row => !eligibleRows.includes(row));
  if (!eligibleRows.length) {
    calendarStatus.textContent = 'None of the selected posts has a generated image available for Batch Reels. Generate an image first.';
    return;
  }
  const designs = eligibleRows.map(row => ({
    id: row.id,
    name: row.headline || row.id,
    headline: row.headline || '',
    resultRef: row.resultRef,
    folderId: row.folderId || '',
    thumbnail: row.thumbnail || '',
    caption: row.publishing?.caption || ''
  }));
  try { localStorage.setItem('upplai-batch-reel-import:v1', JSON.stringify({ designs, createdAt: new Date().toISOString() })); } catch { /* the event still supports the current session */ }
  document.dispatchEvent(new CustomEvent('batch-reel:import-designs', { detail: { designs } }));
  document.dispatchEvent(new Event('navigate:reels'));
  calendarStatus.textContent = `${eligibleRows.length} generated design${eligibleRows.length === 1 ? '' : 's'} added to Batch Reel Studio.${ineligibleRows.length ? ` ${ineligibleRows.length} skipped because no generated image is available.` : ''}`;
}

const reelCalendarInput = row => {
  const content = row.rawCopy || [row.headline, row.supportingCopy, row.cta].filter(Boolean).join('\n');
  if (!content.trim()) throw new Error('Add a Reel concept or script before generating this Calendar item.');
  const targets = [15, 30, 45, 60];
  const requested = Number(row.reelDuration) || 30;
  const targetDuration = targets.reduce((closest, value) => Math.abs(value - requested) < Math.abs(closest - requested) ? value : closest, 30);
  return {
    content: content.trim().slice(0, 8000),
    targetDuration,
    style: row.creativeDirection?.trim().slice(0, 400) || 'educational'
  };
};

async function planCalendarReel(input) {
  const response = await fetch('/api/reels/plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Reel planning failed.');
  return data.plan;
}

async function createCalendarReelProject(row, plan, input) {
  await import('/reels.js');
  return new Promise((resolve, reject) => {
    document.dispatchEvent(new CustomEvent('reel:use-calendar-project', {
      detail: {
        calendarRowId: row.id,
        title: row.headline,
        content: input.content,
        style: input.style,
        plan,
        audioMode: row.audioMode,
        creativeDirection: row.creativeDirection,
        completion: { resolve, reject }
      }
    }));
  });
}

async function generateCalendarReel(row) {
  const input = reelCalendarInput(row);
  const plan = await planCalendarReel(input);
  const created = await createCalendarReelProject(row, plan, input);
  if (!created?.projectId || !created?.project?.scenes?.length) throw new Error('Reel project could not be created from the Calendar plan.');
  return {
    calendarStatus: 'reel-ready',
    skipResultPersistence: true,
    reelPlan: plan,
    reelProject: created.project,
    reelProjectId: created.projectId,
    reelTotalDuration: created.totalDuration
  };
}

async function openCalendarReel(row) {
  if (!row.reelProject?.scenes?.length) {
    calendarStatus.textContent = 'This Calendar Reel project is unavailable. Generate it again.';
    return;
  }
  try {
    await import('/reels.js');
    await new Promise((resolve, reject) => {
      document.dispatchEvent(new CustomEvent('reel:open-calendar-project', {
        detail: { project: row.reelProject, completion: { resolve, reject } }
      }));
    });
  } catch (error) {
    calendarStatus.textContent = error.message || 'The Reel workspace could not be opened.';
  }
}

const aiDesignerPlannerInput = row => ({
  designPrompt: row.ai?.designPrompt || '', brandContext: activeBrandContext(),
  rawCopy: row.rawCopy || [row.headline, row.supportingCopy, row.cta].filter(Boolean).join('\n'),
  creativeDirection: row.creativeDirection || row.ai?.direction || '',
  format: 'auto',
  textMode: row.textMode || 'auto',
  pageCount: row.pageCount || row.slideCount || 0,
  rewriteStrength: row.rewriteStrength || 'balanced',
  referenceUsage: row.referenceUsage || 'none',
  hasReferenceImage: false
});

const retainedAiDesignerPlan = plan => ({
  designPrompt: plan.designPrompt || '', brandContext: plan.brandContext || null,
  format: plan.format,
  recommendedFormat: plan.recommendedFormat,
  recommendedTextMode: plan.recommendedTextMode,
  formatReason: plan.formatReason,
  textMode: plan.textMode,
  headline: plan.headline,
  subheadline: plan.subheadline,
  body: plan.body,
  cta: plan.cta,
  designIntent: plan.designIntent,
  layoutDirection: plan.layoutDirection,
  visualDirection: plan.visualDirection,
  slides: (plan.slides || []).map(slide => ({
    page: slide.page,
    role: slide.role,
    headline: slide.headline,
    body: slide.body,
    cta: slide.cta,
    layoutDirection: slide.layoutDirection,
    visualDirection: slide.visualDirection
  }))
});

const carouselFromAiDesignerPlan = plan => ({
  id: `calendar-ai-designer-${Date.now()}`,
  title: plan.headline,
  description: plan.body || plan.subheadline,
  style: 'minimal-editorial',
  designMode: plan.textMode === 'full_ai' ? 'full-ai-artwork' : 'native',
  slides: plan.slides.map((slide, order) => ({
    type: slide.role,
    headline: slide.headline,
    body: slide.body,
    cta: slide.cta,
    order
  }))
});

const multiPageFromAiDesignerPlan = plan => ({
  id: `calendar-ai-designer-${Date.now()}`,
  title: plan.headline,
  description: plan.body || plan.subheadline,
  direction: plan.visualDirection || plan.designIntent,
  designMode: plan.textMode === 'full_ai' ? 'full-ai-artwork' : 'native',
  pages: plan.slides.map((slide, order) => ({
    headline: slide.headline,
    supportingCopy: slide.body,
    cta: slide.cta,
    order
  }))
});

async function generateAiDesignerCalendarRow(row) {
  const response = await aiRequest('ai-designer-plan', aiDesignerPlannerInput(row));
  const plan = retainedAiDesignerPlan(response?.plan || {});
  if (!plan.format || !plan.headline) throw new Error('AI Designer did not return a usable plan.');

  try {
    let result;
    if (plan.format === 'carousel') {
      const project = await generateCarouselStudio({
        source: 'calendar', sourceIdentity: row.id, topic: row.rawCopy || plan.headline,
        supportingCopy: plan.body || plan.subheadline || row.supportingCopy,
        slideCount: plan.slides?.length || row.slideCount || 5, goal: row.goal || 'educate',
        designMode: plan.textMode === 'full_ai' ? 'full-ai-artwork' : 'ai-assisted',
        designPrompt: [row.ai?.designPrompt, row.creativeDirection, plan.designPrompt, plan.visualDirection, plan.designIntent].filter(Boolean).join('\n'),
        style: row.carousel?.style || 'minimal-editorial'
      });
      const carousel = studioProjectToDraft(project);
      result = await generateCarouselDesign(carousel);
      return {
        result, plan, carouselProject: project, carousel,
        calendarRowPatch: { carousel, carouselProject: project, carouselProjectId: project.id, carouselProgress: `${project.slides.filter(slide => slide.visualStatus === 'ready').length}/${project.slides.length}` }
      };
    } else if (plan.format === 'multi_page') {
      result = await generateMultiPageDesign(multiPageFromAiDesignerPlan(plan));
    } else {
      const input = calendarSingleImageInput({
        ...row,
        headline: plan.headline,
        supportingCopy: plan.body || plan.subheadline,
        cta: plan.cta,
        style: plan.textMode === 'full_ai' ? 'openai-style' : row.style,
        ai: {
          ...row.ai,
          direction: [row.ai?.direction, plan.visualDirection, plan.designIntent].filter(Boolean).join(' '),
          renderMode: plan.textMode === 'full_ai' ? 'full-ai-artwork' : 'visual-native-text'
        }
      });
      result = await generateCalendarDesign(input);
    }
    return { result, plan };
  } catch (error) {
    error.aiDesignerPlan = plan;
    throw error;
  }
}

const generateCalendarCarousel = async row => {
  const project = await generateCarouselStudio({
    source: 'calendar', sourceIdentity: row.id, topic: row.rawCopy || row.headline || row.carousel?.title,
    supportingCopy: row.supportingCopy, slideCount: row.slideCount || row.carousel?.slides?.length || 5,
    goal: row.goal || 'educate', designMode: row.carousel?.designMode || row.ai?.renderMode || 'full-ai-artwork',
    designPrompt: row.ai?.designPrompt || row.creativeDirection || row.ai?.direction || '', style: row.carousel?.style || 'minimal-editorial'
  });
  const carousel = studioProjectToDraft(project);
  const result = await generateCarouselDesign(carousel);
  return { ...result, carouselProject: project, carousel, calendarStatus: project.status === 'ready' ? 'generated' : project.status, calendarRowPatch: { carousel, carouselProject: project, carouselProjectId: project.id, carouselProgress: `${project.slides.filter(slide => slide.visualStatus === 'ready').length}/${project.slides.length}` } };
};
const generateCalendarRow = row =>
  row.contentFormat === 'carousel'
    ? generateCalendarCarousel(row)
    : row.contentFormat === 'multi-page'
      ? generateMultiPageDesign(row.multiPage)
    : row.contentFormat === 'ai_designer'
      ? generateAiDesignerCalendarRow(row)
      : row.contentFormat === 'reel'
        ? generateCalendarReel(row)
      : generateCalendarDesign(row);

const queue = createCalendarQueue(generateCalendarRow);

function rows() {
  return rowsInOrder(loadCalendar()?.rows || []);
}

export function getSelectedRowsInOrderForCalendar() {
  return getSelectedRowsInOrder(rows(), selectedIds);
}

function hasReview(row) {
  return Boolean(
    sessionResults.get(row.id)?.preview ||
    row.resultRef ||
    row.reelProject?.scenes?.length
  );
}

document.addEventListener('click', event => {
  if (!event.target.closest('.calendar-action-menu')) {
    closeActionMenus();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeActionMenus();
  }
});

['input','change'].forEach(type => [librarySearch, libraryStatus, libraryFormat, libraryDate, libraryFolder].forEach(control => control.addEventListener(type, () => { selectedIds = new Set(); render(); })));
document.getElementById('calendar-add-folder').addEventListener('click', () => { const name = prompt('Folder name:'); if (!name) return; try { createFolder(name); render(); } catch (error) { calendarStatus.textContent = error.message; } });

function visibleCalendarRows(currentRows, library = loadContentLibrary()) {
  const date = libraryDate.value, query = librarySearch.value.toLowerCase();
  let visible = currentRows.filter(row => date === 'archived' ? row.archived : !row.archived).filter(row => !libraryStatus.value || row.status === libraryStatus.value).filter(row => !libraryFormat.value || (row.contentFormat || 'single-image') === libraryFormat.value).filter(row => !libraryFolder.value || row.folderId === libraryFolder.value).filter(row => !query || `${row.headline} ${row.supportingCopy || ''} ${library.folders.find(folder => folder.id === row.folderId)?.name || ''}`.toLowerCase().includes(query)).filter(row => !date || date === 'archived' || date === 'today' && row.date === localDateKey() || date === 'upcoming' && row.date > localDateKey() || date === 'past' && row.date < localDateKey());
  if (!query && !libraryStatus.value && !libraryFormat.value && !libraryFolder.value && !date) {
    const groups = groupContentRows(currentRows, localDateKey()), grouped = [...groups.today, ...groups.upcoming, ...groups.library, ...groups.todayCompleted], groupedIds = new Set(grouped.map(row => row.id));
    visible = [...grouped, ...currentRows.filter(row => !row.archived && !groupedIds.has(row.id))];
  }
  return visible;
}

function setActiveFolder(folderId) { libraryFolder.value = folderId || ''; selectedIds = new Set(); render(); }
function renderBulkActions(visible) { const visibleSelected = visible.filter(row => selectedIds.has(row.id)); bulkActions.hidden = !visibleSelected.length; selectedCount.textContent = `${visibleSelected.length} selected`; document.getElementById('select-all-calendar').textContent = visibleSelected.length === visible.length && visible.length ? 'Deselect visible' : 'Select all visible'; }

function renderBatchReview(batch) {
  const summary = batchSummary(batch); batchReview.hidden = false;
  batchSummaryNode.textContent = `${summary.total} selected posts · ${summary.ready} ready · ${summary.needsAttention} need attention · ${summary.published + summary.partial} delivered. Each post keeps its own caption, media, schedule, and publish result.`;
  batchItemsNode.replaceChildren(...batch.items.map(item => { const row = document.createElement('div'); const status = document.createElement('p'); status.textContent = `${item.headline || item.postId} — ${item.state.replaceAll('-', ' ')}`; row.append(status); if (item.errors?.length) { const errors = document.createElement('p'); errors.className = 'batch-item-error'; errors.textContent = item.errors.join(' '); row.append(errors); } return row; }));
}

async function prepareCalendarBatch(batch, { regenerate = false } = {}) {
  const adapters = {
    resolveCaption: async (row, platform) => resolveCaption({ identity: captionSourceIdentity({ calendarId: row.id }), fingerprint: captionFingerprint(row), platform }),
    generateCaption: async (row, platform) => {
      const response = await fetch('/api/ai/generate-caption', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'platform', platforms: [{ id: platform, service: platform }], sourceCaption: '', instruction: row.ai?.designPrompt || row.creativeDirection || '', controls: { tone: row.publishing?.tone || '', length: row.publishing?.captionLength || 'medium', hashtags: row.publishing?.hashtags || 'none' }, context: { headline: row.headline, supportingCopy: row.supportingCopy, cta: row.cta, objective: row.publishing?.objective || '' } }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Caption generation failed.');
      const text = data.platformCaptions?.[platform]?.[0]?.text; if (!text) throw new Error('Caption generation returned no usable caption.');
      saveCaption({ identity: captionSourceIdentity({ calendarId: row.id }), fingerprint: captionFingerprint(row), platform, text, source: 'batch-generated', approved: true });
      return { text, source: 'batch-generated' };
    },
    prepareVariant: async (row, platform) => {
      const result = await resultFor(row); if (!result?.preview) throw new Error('Generate and save this post before preparing platform media.');
      const blob = await previewPngBlob(result.preview); const source = await imageDimensions(blob); const preset = formatPresets.find(item => item.id === platformFitRecommendations(platform, 'image')[0]) || formatPresets.find(item => item.id === 'portrait');
      const transform = initialResizeTransform(source, preset, 'fit'); const variant = await renderResizedImage(blob, transform); const assetRef = `batch-resize:${row.id}:${platform}:${row.inputFingerprint || ''}`;
      await saveMediaVariant(assetRef, { originalAssetRef: row.resultRef || row.id, blob: variant, transform, preset: preset.id, platform }); return { assetRef, width: preset.width, height: preset.height };
    },
    validate: async (row, item) => { if (!row.resultRef) throw new Error('A saved design is required before publishing.'); if (!item.platforms.length) throw new Error('Choose at least one platform.'); }
  };
  const prepared = await prepareBatch(batch, rows(), adapters, { regenerate, concurrency: 2, onProgress: value => { activeBatch = saveBatch(value); renderBatchReview(activeBatch); } });
  activeBatch = saveBatch(prepared); renderBatchReview(activeBatch); return activeBatch;
}

const platformAliases = { twitter: 'x', 'twitter/x': 'x', linkedin: 'linkedin', instagram: 'instagram', facebook: 'facebook', tiktok: 'tiktok', 'tik tok': 'tiktok' };
const platformForChannel = channel => platformAliases[String(channel.service || '').trim().toLowerCase()] || String(channel.service || '').trim().toLowerCase();
async function uploadBatchVariant(item, platform) {
  const stored = await loadMediaVariant(item.variants[platform]?.assetRef);
  if (!stored?.blob) throw new Error('The prepared platform media is unavailable. Prepare this post again.');
  const form = new FormData(); form.append('media', stored.blob, `${item.postId}-${platform}.png`);
  const response = await fetch('/api/media/upload', { method: 'POST', body: form }); const data = await response.json();
  if (!response.ok || !data.media?.url) throw new Error(data.error?.message || 'Media upload failed.');
  return data.media;
}
async function deliverCalendarBatch(batch, schedule = false) {
  const channelsResponse = await fetch('/api/buffer/channels'); const channelData = await channelsResponse.json();
  if (!channelsResponse.ok) throw new Error(channelData.error?.message || 'Connected publishing accounts are unavailable.');
  const channels = channelData.channels || [];
  const next = await publishReadyBatch(batch, rows(), { publish: async (row, platform, item) => {
    const channel = channels.find(value => platformForChannel(value) === platform);
    if (!channel) throw new Error(`No connected ${platform} account.`);
    const dueAt = item.schedule || row.publishing?.schedule || null;
    if (schedule && (!dueAt || Number.isNaN(Date.parse(dueAt)) || Date.parse(dueAt) <= Date.now())) throw new Error('A future Calendar schedule is required.');
    const media = await uploadBatchVariant(item, platform); const destinationKey = `${channel.connectionId || 'legacy'}:${channel.id}`;
    const response = await fetch('/api/publishing/posts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: item.captions[platform]?.text || '', destinations: [{ connectionId: channel.connectionId || 'legacy', channelId: channel.id }], mode: schedule ? 'customScheduled' : 'shareNow', ...(schedule ? { dueAt } : {}), mediaByDestination: { [destinationKey]: media } }) });
    const data = await response.json(); const outcome = data.results?.[0];
    if (!response.ok || !outcome?.success) throw new Error(outcome?.error || data.error?.message || 'Publishing failed.');
    return { scheduled: schedule, resultId: outcome.id || outcome.postId || '' };
  } }, { onProgress: value => { activeBatch = saveBatch(value); renderBatchReview(activeBatch); } });
  activeBatch = saveBatch(next); renderBatchReview(activeBatch); return activeBatch;
}

function render() {
  const currentRows = rows();
  const library = loadContentLibrary();
  const loaded = currentRows.length > 0;

  empty.hidden = loaded;
  workspace.hidden = !loaded;
  clearButton.hidden = !loaded;

  if (!loaded) {
    table.replaceChildren();
    summary.replaceChildren();
    details.hidden = true;
    return reportCalendarRender({ stored: 0, visible: 0, mounted: 0, filtered: false, error: '' });
  }

  const info = calendarSummary(
    currentRows,
    selectedIds,
    localDateKey()
  );

  const values = [
    [`${info.total} Posts`, 'total'],
    [`${info.today} Today`, 'today'],
    [`${info.byStatus.ready} Ready`, 'ready'],
    [`${info.byStatus.generated} Generated`, 'generated'],
    [`${info.selected} Selected`, 'selected']
  ];

  summary.replaceChildren(
    ...values.map(([text, name]) => {
      const item = document.createElement('span');
      item.dataset.summary = name;
      item.textContent = text;
      return item;
    })
  );

  eligible.textContent = String(info.eligibleToday);

  generateSelected.disabled =
    queue.running || info.selected === 0;

  generateToday.disabled =
    queue.running || info.eligibleToday === 0;

  selectionButtons.forEach(button => {
    button.disabled = queue.running;
  });

  const activeFolderId = libraryFolder.value;
  libraryFolder.replaceChildren(new Option('All folders', '')); library.folders.forEach(folder => libraryFolder.add(new Option(folder.name, folder.id))); libraryFolder.value = [...libraryFolder.options].some(option => option.value === activeFolderId) ? activeFolderId : '';
  const visible = visibleCalendarRows(currentRows, library);
  const pageCount = Math.max(1, Math.ceil(visible.length / calendarPageSize));
  calendarPage = Math.min(calendarPage, pageCount);
  const pageRows = visible.slice((calendarPage - 1) * calendarPageSize, calendarPage * calendarPageSize);
  if (!librarySearch.value && !libraryStatus.value && !libraryFormat.value && !libraryFolder.value && !libraryDate.value) {
    const groups = groupContentRows(currentRows, localDateKey());
    contentGroup.textContent = groups.today.length ? `Today — Needs Attention · ${groups.today.length} item${groups.today.length === 1 ? '' : 's'}` : 'No posts need attention today.';
  } else { const activeFolder = library.folders.find(folder => folder.id === libraryFolder.value); contentGroup.textContent = activeFolder ? `${activeFolder.name} · ${visible.length} post${visible.length === 1 ? '' : 's'}.` : `${visible.length} matching content item${visible.length === 1 ? '' : 's'}.`; }
  const filtersActive = Boolean(librarySearch.value || libraryStatus.value || libraryFormat.value || libraryFolder.value || libraryDate.value);
  renderBulkActions(pageRows);
  try {
    table.replaceChildren(...pageRows.map(rowElement));
  } catch (error) {
    const message = 'Saved Calendar posts could not be rendered. Reload the page; your imported data has not been removed.';
    const cell = document.createElement('td');
    cell.colSpan = 7;
    cell.textContent = message;
    const failed = document.createElement('tr');
    failed.append(cell);
    table.replaceChildren(failed);
    calendarStatus.textContent = message;
    console.error('[Calendar render] Row rendering failed.', error);
    return reportCalendarRender({ stored: currentRows.length, visible: visible.length, mounted: 0, filtered: filtersActive, error: 'ROW_RENDER_FAILED' });
  }
  if (!visible.length) {
    const cell = document.createElement('td');
    cell.colSpan = 7;
    cell.textContent = filtersActive ? 'No posts match the current filters. ' : 'No active posts are available.';
    if (filtersActive) {
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.textContent = 'Reset Filters';
      reset.addEventListener('click', () => {
        librarySearch.value = ''; libraryStatus.value = ''; libraryFormat.value = ''; libraryDate.value = ''; libraryFolder.value = '';
        render();
      });
      cell.append(reset);
    }
    const emptyRow = document.createElement('tr');
    emptyRow.append(cell);
    table.replaceChildren(emptyRow);
  }
  const allFolders = document.createElement('button'); allFolders.type = 'button'; allFolders.textContent = `← All folders (${currentRows.length})`; allFolders.className = !libraryFolder.value ? 'active' : ''; allFolders.onclick = () => setActiveFolder('');
  folderList.replaceChildren(allFolders, ...library.folders.map(folder => { const item = document.createElement('span'); const open = document.createElement('button'); open.type = 'button'; open.textContent = `${folder.name} (${currentRows.filter(row => row.folderId === folder.id).length})`; open.className = libraryFolder.value === folder.id ? 'active' : ''; open.onclick = () => setActiveFolder(folder.id); const rename = document.createElement('button'); rename.textContent = 'Rename'; rename.onclick = () => { const name = prompt('Folder name:', folder.name); if (name) { renameFolder(folder.id, name); render(); } }; const remove = document.createElement('button'); remove.textContent = 'Delete'; remove.onclick = () => { if (confirm(`Delete ${folder.name}? Content will become Unfiled.`)) { saveCalendar(deleteFolder(folder.id, rows())); setActiveFolder(''); } }; item.append(open, rename, remove); return item; }));

  renderDetails(
    currentRows.find(row => row.id === detailId)
  );
  const pageInfo = document.getElementById('calendar-page-info');
  if (pageInfo) pageInfo.textContent = visible.length ? `Showing ${(calendarPage - 1) * calendarPageSize + 1}–${Math.min(calendarPage * calendarPageSize, visible.length)} of ${visible.length} posts` : 'Showing 0 posts';
  document.getElementById('calendar-page-previous')?.toggleAttribute('disabled', calendarPage <= 1);
  document.getElementById('calendar-page-next')?.toggleAttribute('disabled', calendarPage >= pageCount);
  return reportCalendarRender({ stored: currentRows.length, visible: visible.length, mounted: pageRows.length, filtered: filtersActive, error: '' });
}

function closeActionMenus(except) {
  document
    .querySelectorAll('.calendar-action-menu[open]')
    .forEach(menu => {
      if (menu !== except) {
        menu.removeAttribute('open');
      }
    });
}

function menuItem(label, action) {
  const item = document.createElement('button');

  item.type = 'button';
  item.setAttribute('role', 'menuitem');
  item.textContent = label;

  item.addEventListener('click', event => {
    closeActionMenus();
    action(event);
  });

  return item;
}

function rowElement(row) {
  const item = document.createElement('tr');

  const checkbox = document.createElement('input');

  checkbox.type = 'checkbox';
  checkbox.checked = selectedIds.has(row.id);
  checkbox.disabled = queue.running;

  checkbox.setAttribute(
    'aria-label',
    `Select ${row.headline}`
  );

  checkbox.addEventListener('change', () => {
    checkbox.checked
      ? selectedIds.add(row.id)
      : selectedIds.delete(row.id);

    render();
  });

  const select = document.createElement('td');
  select.dataset.label = 'Select';
  select.append(checkbox);

  const date = document.createElement('td');
  date.dataset.label = 'Date';
  date.textContent = dateLabel(row.date);

  const headline = document.createElement('td');
  headline.dataset.label = 'Title';
  headline.className = 'calendar-headline';
  headline.title = row.headline;
  headline.textContent = row.headline;

  const method = document.createElement('td');
  method.dataset.label = 'Design method';
  method.textContent = human(row.style);

  if (row.style === 'openai-style') {
    const ai = document.createElement('span');
    ai.className = 'calendar-ai-badge';
    ai.textContent = 'AI';
    method.append(ai);
  }

  const format = document.createElement('td');
  format.dataset.label = 'Format';
  const formatBadge = document.createElement('span');

  formatBadge.className = 'calendar-format-badge';
  formatBadge.textContent =
    row.contentFormat === 'carousel' ? 'Carousel' : row.contentFormat === 'multi-page' ? 'Multi-Page' : row.contentFormat === 'ai_designer' ? 'AI Designer' : row.contentFormat === 'reel' ? 'Reel' : row.contentFormat === 'auto' ? 'Auto' : 'Single';

  format.append(formatBadge);
  if (row.logoVisibility && row.logoVisibility !== 'default') { const logoState = document.createElement('small'); logoState.textContent = row.logoVisibility === 'hidden' ? 'Logo: Hidden' : `Logo: ${row.logoPlacement === 'auto' || !row.logoPlacement ? 'Auto' : human(row.logoPlacement)}`; format.append(logoState); }
  if (row.folderId) { const folder = loadContentLibrary().folders.find(item => item.id === row.folderId); if (folder) { const badge = document.createElement('small'); badge.textContent = folder.name; format.append(badge); } }

  const state = document.createElement('td');
  state.dataset.label = 'Status';
  const badge = document.createElement('span');
  const value = normalizeStatus(row.status);

  badge.className = 'calendar-status-badge';
  badge.dataset.status = value;
  badge.textContent = labels[value];

  state.append(badge);

  const action = document.createElement('td');
  action.dataset.label = 'Action';
  action.className = 'calendar-row-actions';

  const primary = document.createElement('button');
  primary.type = 'button'; primary.className = 'calendar-mobile-primary';
  if (row.contentFormat === 'reel' && ['reel-ready', 'generated'].includes(value)) { primary.textContent = value === 'generated' ? 'Review Reel' : 'Open Reel'; primary.onclick = () => openCalendarReel(row); }
  else if (value === 'generated') { primary.textContent = 'Review'; primary.onclick = () => { openReview(row); document.dispatchEvent(new Event('navigate:review')); }; }
  else if (value === 'failed' || value === 'stale' || value === 'partial') { primary.textContent = 'Retry'; primary.onclick = () => runCalendarQueue(new Set([row.id]), 'Selected'); }
  else if (value === 'ready') { primary.textContent = 'Generate'; primary.onclick = () => runCalendarQueue(new Set([row.id]), 'Selected'); }
  else { primary.textContent = 'Edit'; primary.onclick = () => document.dispatchEvent(new CustomEvent('calendar:edit', { detail: { id: row.id, context: { source: 'CALENDAR', calendarItemId: row.id, contentType: row.contentFormat || 'single-image', resultRef: row.resultRef || '', designMode: row.carousel?.designMode || row.multiPage?.designMode || 'native', pageOrSlideIndex: 0, returnDestination: 'CALENDAR', row } } })); }

  const menu = document.createElement('details');
  menu.className = 'calendar-action-menu';

  const trigger = document.createElement('summary');
  trigger.textContent = 'Actions';

  trigger.setAttribute(
    'aria-label',
    `Actions for ${row.headline}`
  );

  trigger.addEventListener('click', () =>
    setTimeout(() => closeActionMenus(menu), 0)
  );

  const items = document.createElement('div');

  items.className = 'calendar-action-menu-items';
  items.setAttribute('role', 'menu');

  const canReview =
    hasReview(row) ||
    ['generated', 'reel-ready', 'stale', 'failed'].includes(value);

  if (canReview) {
    items.append(
      menuItem(row.contentFormat === 'reel' ? 'Open Reel' : 'View design', () => {
        if (row.contentFormat === 'reel') { openCalendarReel(row); return; }
        openReview(row);
        document.dispatchEvent(new Event('navigate:review'));
      })
    );
  }

  items.append(
    menuItem('Edit content', () =>
      document.dispatchEvent(
        new CustomEvent('calendar:edit', {
          detail: { id: row.id, context: { source: 'CALENDAR', calendarItemId: row.id, contentType: row.contentFormat || 'single-image', resultRef: row.resultRef || '', designMode: row.carousel?.designMode || row.multiPage?.designMode || 'native', pageOrSlideIndex: 0, returnDestination: 'CALENDAR', row } }
        })
      )
    )
  );
  items.append(menuItem('Design Prompt', () => openCalendarPromptStudio(row)));
  const folderSelect = document.createElement('select'); folderSelect.add(new Option('Unfiled', '')); loadContentLibrary().folders.forEach(folder => folderSelect.add(new Option(folder.name, folder.id))); folderSelect.value = row.folderId || ''; folderSelect.onchange = () => { saveCalendar(assignFolder(rows(), row.id, folderSelect.value)); render(); }; items.append(folderSelect);
  items.append(menuItem(row.archived ? 'Restore' : 'Archive', () => { saveCalendar(setArchived(rows(), row.id, !row.archived)); render(); }));

  if (['ready', 'stale', 'failed'].includes(value)) {
    items.append(
      menuItem(
        value === 'stale' || value === 'failed'
          ? 'Regenerate'
          : 'Generate',
        () =>
          runCalendarQueue(
            new Set([row.id]),
            'Selected'
          )
      )
    );
  }

  if (canReview && value === 'generated' && row.contentFormat !== 'reel') {
    items.append(
      menuItem('Regenerate', () => {
        reviewId = row.id;
        regenerateReview();
      })
    );
  }

  if (canReview && row.contentFormat !== 'reel' && row.resultRef) {
    items.append(menuItem('Smart Resize', () => openCalendarSmartResize(row).catch(error => { calendarStatus.textContent = error.message || 'Smart Resize could not open.'; })));
    items.append(menuItem('Convert to Reels', () => convertRowsToBatchReels([row])));
  }

  if (canReview && (row.contentFormat !== 'reel' || row.reelRenderRef)) {
    items.append(
      menuItem('Send to Publish', event => sendCalendarResultToPublishing(row, event.currentTarget))
    );

    if (row.contentFormat !== 'reel') items.append(menuItem('Download PNG', () => downloadRow(row)));
  }

  items.append(
    menuItem('Delete', () =>
      document.dispatchEvent(
        new CustomEvent('calendar:delete', {
          detail: {
            id: row.id,
            resultRef: row.resultRef
          }
        })
      )
    )
  );

  menu.append(trigger, items);
  const compactDetails = document.createElement('details'); compactDetails.className = 'calendar-mobile-details ux-disclosure';
  const compactSummary = document.createElement('summary'); compactSummary.textContent = 'Details';
  const compactBody = document.createElement('div'); compactBody.className = 'calendar-mobile-detail-body';
  const direction = row.ai?.direction || row.ai?.designPrompt || row.supportingCopy || '';
  compactBody.textContent = `Design: ${human(row.style)}${row.style === 'openai-style' ? ` · ${human(row.ai?.renderMode || row.ai?.visualStyle)}` : ''}${row.cta ? ` · CTA: ${row.cta}` : ''}${direction ? ` · ${direction}` : ''}`;
  if (value === 'stale') { const stale = document.createElement('p'); stale.className = 'calendar-mobile-stale-note'; stale.textContent = 'Content changed after generation. Regenerate to update this design.'; compactBody.append(stale); }
  compactDetails.append(compactSummary, compactBody); action.append(primary, compactDetails, menu);

  item.append(
    select,
    date,
    headline,
    method,
    format,
    state,
    action
  );

  return item;
}

function addDetail(grid, label, value) {
  const term = document.createElement('dt');
  const description = document.createElement('dd');

  term.textContent = label;
  description.textContent = value || '—';

  grid.append(term, description);
}

function renderDetails(row) {
  details.replaceChildren();
  details.hidden = !row;

  if (!row) return;

  const heading = document.createElement('div');
  heading.className = 'calendar-details-heading';

  const title = document.createElement('h2');
  title.textContent = 'Post Details';

  const close = document.createElement('button');

  close.className = 'calendar-details-close';
  close.type = 'button';
  close.textContent = 'Close';

  close.addEventListener('click', () => {
    detailId = null;
    render();
  });

  heading.append(title, close);

  const grid = document.createElement('dl');
  grid.className = 'calendar-detail-grid';

  addDetail(grid, 'Date', row.date);
  addDetail(grid, 'Headline', row.headline);
  addDetail(
    grid,
    'Supporting Copy',
    row.supportingCopy
  );
  addDetail(grid, 'CTA', row.cta);
  addDetail(
    grid,
    'Design Method',
    human(row.style)
  );
  addDetail(
    grid,
    'Status',
    labels[normalizeStatus(row.status)]
  );

  if (row.style === 'openai-style') {
    addDetail(
      grid,
      'Visual Style',
      human(row.ai.visualStyle)
    );

    addDetail(
      grid,
      'Visual Subject',
      human(row.ai.subjectType)
    );

    addDetail(
      grid,
      'Composition',
      human(row.ai.composition)
    );

    addDetail(
      grid,
      'Visual Direction',
      row.ai.direction
    );

    addDetail(
      grid,
      'Quality',
      human(row.ai.quality)
    );
  }

  details.append(heading, grid);
}

document.addEventListener(
  'calendar:changed',
  event => {
    if (event.detail?.removedId) {
      selectedIds.delete(
        event.detail.removedId
      );
    }

    for (const id of event.detail?.removedIds || []) selectedIds.delete(id);

    if (
      event.detail?.removedId &&
      event.detail?.resultRef
    ) {
      removeCalendarAsset(
        event.detail.resultRef
      ).catch(() => {});
    }

    for (
      const resultRef of
      event.detail?.resultRefs || []
    ) {
      removeCalendarAsset(
        resultRef
      ).catch(() => {});
    }

    if (event.detail?.resetSelection) {
      selectedIds = new Set();
    }

    if (event.detail?.resetFilters) {
      librarySearch.value = '';
      libraryStatus.value = '';
      libraryFormat.value = '';
      libraryDate.value = '';
      libraryFolder.value = '';
    }

    if (
      event.detail?.closeDetails ||
      event.detail?.removedId === detailId
    ) {
      detailId = null;
    }

    render();
  }
);

function openBulkEditor() {
  const selected = getSelectedRowsInOrderForCalendar();
  if (!selected.length) return;
  bulkEditorSummary.textContent = `${selected.length} selected post${selected.length === 1 ? '' : 's'}. Mixed values are shown below; leave a field unchanged to preserve each post.`;
  for (const [field, control] of Object.entries(bulkFields)) {
    const state = bulkFieldValue(rows(), selectedIds, field);
    control.value = '';
    control.dataset.mixed = String(state.mixed);
    control.setAttribute('aria-label', state.mixed ? `${control.closest('label')?.textContent?.trim() || field}: mixed values; no change selected` : control.closest('label')?.textContent?.trim() || field);
    control.closest('label').dataset.mixed = state.mixed ? 'Mixed values' : state.value ? `Current: ${optionLabel(state.value)}` : 'No current value';
  }
  bulkEditor.showModal();
}

document.getElementById('edit-selected-calendar').addEventListener('click', openBulkEditor);
document.getElementById('convert-selected-to-reels')?.addEventListener('click', () => convertRowsToBatchReels(getSelectedRowsInOrderForCalendar()));
document.getElementById('calendar-resize-selected')?.addEventListener('click', async () => {
  const selected = getSelectedRowsInOrderForCalendar().filter(row => row.resultRef && row.contentFormat !== 'reel');
  if (!selected.length) { calendarStatus.textContent = 'Select one or more generated image posts before resizing.'; return; }
  try { await openCalendarBatchSmartResize(selected); } catch (error) { calendarStatus.textContent = error.message || 'Smart Resize could not open.'; }
});
document.getElementById('review-smart-resize')?.addEventListener('click', () => { const row = rows().find(value => value.id === reviewId); if (row) openCalendarSmartResize(row).catch(error => { reviewMessage.textContent = error.message || 'Smart Resize could not open.'; }); });
document.getElementById('review-platform-variants')?.addEventListener('click', async () => {
  const row = rows().find(value => value.id === reviewId); if (!row?.resultRef) return;
  const variants = await listMediaVariants(row.resultRef); const panel = document.getElementById('calendar-review-variants') || document.createElement('section'); panel.id = 'calendar-review-variants'; panel.className = 'calendar-review-variants'; panel.replaceChildren();
  panel.append(Object.assign(document.createElement('strong'), { textContent: `Platform variants (${variants.length})` }));
  for (const variant of variants) { const line = document.createElement('div'); line.textContent = `${variant.preset || 'Custom'} · ${variant.transform?.target?.width || '?'} × ${variant.transform?.target?.height || '?'} · ${variant.adaptationMethod || 'native'} · ${variant.status || 'ready'}`; const approve = document.createElement('button'); approve.type = 'button'; approve.textContent = 'Approve'; approve.onclick = async () => { await saveMediaVariant(variant.id, { ...variant, blob: variant.blob, status: 'approved' }); line.append(' · approved'); approve.disabled = true; }; const reject = document.createElement('button'); reject.type = 'button'; reject.textContent = 'Reject'; reject.onclick = () => { line.append(' · rejected (master preserved)'); reject.disabled = true; }; line.append(' ', approve, ' ', reject); panel.append(line); }
  if (!variants.length) panel.append(Object.assign(document.createElement('p'), { textContent: 'No prepared variants yet. Open Smart Resize to prepare one.' })); document.getElementById('calendar-review-message').after(panel);
});
document.getElementById('calendar-page-size')?.addEventListener('change', event => { calendarPageSize = Number(event.target.value) || 25; calendarPage = 1; render(); });
document.getElementById('calendar-page-previous')?.addEventListener('click', () => { calendarPage = Math.max(1, calendarPage - 1); render(); });
document.getElementById('calendar-page-next')?.addEventListener('click', () => { calendarPage += 1; render(); });
document.getElementById('prepare-batch-publishing').addEventListener('click', () => {
  const selected = getSelectedRowsInOrderForCalendar();
  if (!selected.length) { calendarStatus.textContent = 'Select one or more Calendar posts before sending them to Publish.'; return; }
  document.dispatchEvent(new CustomEvent('publishing:open-batch', {
    detail: { ids: selected.map(row => row.id), folderId: libraryFolder.value || '', source: 'calendar' }
  }));
  document.dispatchEvent(new Event('navigate:publishing'));
});
document.getElementById('cancel-calendar-batch').addEventListener('click', () => batchSetup.close());
document.getElementById('start-calendar-batch').addEventListener('click', async () => {
  const selected = getSelectedRowsInOrderForCalendar(); const platforms = [...document.querySelectorAll('input[name="batch-platform"]:checked')].map(input => input.value);
  const platformMode = document.querySelector('input[name="batch-platform-mode"]:checked')?.value || 'existing';
  if (!platforms.length) { batchSetupSummary.textContent = 'Choose at least one platform.'; return; }
  batchSetup.close(); activeBatch = saveBatch(createBatch(rows(), selectedIds, { platforms, platformMode })); renderBatchReview(activeBatch); calendarStatus.textContent = `Preparing ${activeBatch.items.length} posts with controlled concurrency…`;
  try { const prepared = await prepareCalendarBatch(activeBatch); const info = batchSummary(prepared); calendarStatus.textContent = `Batch complete: ${info.ready} ready, ${info.needsAttention} need attention.`; }
  catch (error) { calendarStatus.textContent = error.message || 'Batch preparation could not start.'; }
});
document.getElementById('calendar-batch-retry').addEventListener('click', async () => { if (!activeBatch) return; calendarStatus.textContent = 'Retrying only missing or failed batch work…'; try { await prepareCalendarBatch(activeBatch); calendarStatus.textContent = 'Batch retry complete.'; } catch (error) { calendarStatus.textContent = error.message || 'Batch retry failed.'; } });
document.getElementById('calendar-batch-regenerate').addEventListener('click', async () => { if (!activeBatch || !confirm('Regenerate every caption and platform variant in this batch?')) return; calendarStatus.textContent = 'Regenerating batch work…'; try { await prepareCalendarBatch(activeBatch, { regenerate: true }); calendarStatus.textContent = 'Batch regenerated.'; } catch (error) { calendarStatus.textContent = error.message || 'Batch regeneration failed.'; } });
document.getElementById('calendar-batch-publish').addEventListener('click', async () => { if (!activeBatch || !confirm('Publish every ready post/platform in this batch now?')) return; calendarStatus.textContent = 'Publishing ready posts; successful platforms will not be repeated on retry…'; try { await deliverCalendarBatch(activeBatch); calendarStatus.textContent = 'Batch publishing complete. Check Batch Review for individual results.'; } catch (error) { calendarStatus.textContent = error.message || 'Batch publishing could not start.'; } });
function plannedBatchSchedule() {
  if (!activeBatch) return []; const mode = document.querySelector('input[name="batch-schedule-mode"]:checked')?.value || 'calendar';
  if (mode === 'calendar') return calendarSchedule(activeBatch, rows());
  const start = document.getElementById('batch-schedule-start').value; const interval = Number(document.getElementById('batch-schedule-interval').value);
  if (!start || !Number.isFinite(interval)) return []; const first = new Date(start); if (Number.isNaN(first.getTime())) return [];
  return activeBatch.items.map((item, index) => ({ postId: item.postId, schedule: new Date(first.getTime() + index * interval * 60000).toISOString() }));
}
function renderBatchSchedulePreview() { const schedule = plannedBatchSchedule(); batchSchedulePreview.textContent = schedule.length ? schedule.map(value => `${new Date(value.schedule).toLocaleString()} — ${activeBatch.items.find(item => item.postId === value.postId)?.headline || value.postId}`).join('\n') : 'Choose a valid start date and time to preview this batch schedule.'; }
document.getElementById('calendar-batch-schedule').addEventListener('click', () => { if (!activeBatch) return; renderBatchSchedulePreview(); batchScheduleSetup.showModal(); });
document.querySelectorAll('input[name="batch-schedule-mode"], #batch-schedule-start, #batch-schedule-interval').forEach(control => control.addEventListener('change', renderBatchSchedulePreview));
document.getElementById('cancel-calendar-batch-schedule').addEventListener('click', () => batchScheduleSetup.close());
document.getElementById('confirm-calendar-batch-schedule').addEventListener('click', async () => { const schedule = plannedBatchSchedule(); if (!schedule.length || schedule.some(value => !value.schedule || Date.parse(value.schedule) <= Date.now())) { batchSchedulePreview.textContent = 'Every post needs a future schedule before it can be submitted.'; return; } if (!confirm(`Schedule ${schedule.length} post${schedule.length === 1 ? '' : 's'} at the previewed times?`)) return; activeBatch = { ...activeBatch, items: activeBatch.items.map(item => ({ ...item, schedule: schedule.find(value => value.postId === item.postId)?.schedule || item.schedule })) }; activeBatch = saveBatch(activeBatch); batchScheduleSetup.close(); calendarStatus.textContent = 'Scheduling ready posts…'; try { await deliverCalendarBatch(activeBatch, true); calendarStatus.textContent = 'Batch scheduling complete. Check Batch Review for individual results.'; } catch (error) { calendarStatus.textContent = error.message || 'Batch scheduling could not start.'; } });
document.getElementById('calendar-batch-close').addEventListener('click', () => { batchReview.hidden = true; });
document.getElementById('cancel-calendar-bulk-edit').addEventListener('click', () => bulkEditor.close());
document.getElementById('deselect-calendar').addEventListener('click', () => { selectedIds = new Set(); render(); });
document.getElementById('delete-selected-calendar').addEventListener('click', () => document.dispatchEvent(new CustomEvent('calendar:bulk-delete', { detail: { ids: [...selectedIds] } })));
document.getElementById('apply-calendar-bulk-edit').addEventListener('click', () => {
  const changes = Object.fromEntries(Object.entries(bulkFields).map(([field, control]) => [field, control.value]).filter(([, value]) => value));
  const selected = new Set(selectedIds);
  if (!Object.keys(changes).length) { bulkEditor.close(); return; }
  saveCalendar(bulkEditCalendarRows(rows(), selected, changes));
  calendarStatus.textContent = `Updated ${selected.size} selected post${selected.size === 1 ? '' : 's'}.`;
  bulkEditor.close();
  document.dispatchEvent(new CustomEvent('calendar:changed'));
});

document
  .getElementById('select-all-calendar')
  .addEventListener('click', () => {
    const visible = visibleCalendarRows(rows());
    const visibleIds = new Set(visible.map(row => row.id));
    const pageRows = visible.slice((calendarPage - 1) * calendarPageSize, calendarPage * calendarPageSize);
    const pageIds = new Set(pageRows.map(row => row.id));
    const allVisibleSelected = pageRows.length > 0 && pageRows.every(row => selectedIds.has(row.id));
    selectedIds = allVisibleSelected ? new Set([...selectedIds].filter(id => !pageIds.has(id))) : new Set([...selectedIds, ...pageIds]);
    render();
  });

document
  .getElementById('select-today-calendar')
  .addEventListener('click', () => {
    selectedIds = selectTodayRows(
      rows(),
      localDateKey()
    );

    render();
  });

document
  .getElementById('select-ungenerated-calendar')
  .addEventListener('click', () => {
    selectedIds = selectUngeneratedRows(rows());
    render();
  });

document
  .getElementById('clear-calendar-selection')
  .addEventListener('click', () => {
    selectedIds = new Set();
    render();
  });

function reviewFilename(row) {
  const slug = row.headline
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'design';

  return `upplai-${row.date}-${slug}.png`;
}

function openCalendarPromptStudio(row) {
  const old = document.getElementById('calendar-prompt-studio'); if (old) old.remove();
  const values = loadCalendarPrompt(row), dialog = document.createElement('dialog'); dialog.id = 'calendar-prompt-studio'; dialog.className = 'calendar-prompt-studio';
  dialog.innerHTML = '<form method="dialog"><header><strong>Design Prompt</strong><button value="cancel" aria-label="Close">×</button></header><label>Creative Prompt<textarea rows="7"></textarea></label><details><summary>Production Prompt</summary><pre></pre></details><label>Last Used Prompt<textarea rows="3" readonly></textarea></label><footer><button type="button" data-action="copy">Copy</button><button type="button" data-action="save">Save</button><button type="button" data-action="open">Open in AI Designer</button></footer><p class="hint" role="status"></p></form>';
  const prompt = dialog.querySelector('textarea'), lastUsed = dialog.querySelectorAll('textarea')[1], status = dialog.querySelector('[role=status]'); prompt.value = values.prompt; dialog.querySelector('pre').textContent = compileCalendarPrompts(row).production; lastUsed.value = values.lastUsed;
  dialog.querySelector('[data-action=copy]').onclick = async () => { try { await navigator.clipboard.writeText(prompt.value); } catch { prompt.select(); document.execCommand('copy'); } status.textContent = 'Prompt copied locally.'; };
  dialog.querySelector('[data-action=save]').onclick = () => { const saved = saveCalendarPrompt(row, prompt.value, 'saved'); lastUsed.value = saved.lastUsed; status.textContent = 'Saved for this Calendar post.'; };
  dialog.querySelector('[data-action=open]').onclick = () => { const saved = saveCalendarPrompt(row, prompt.value, 'opened-in-ai-designer'); document.dispatchEvent(new CustomEvent('calendar:open-ai-designer-prompt', { detail: { row, prompt: saved.prompt } })); dialog.close(); };
  document.body.append(dialog); dialog.showModal();
}

function previewFromAsset(asset) {
  // Prefer the durable rendered fallback after a reload. It avoids restoring a
  // dead blob: URL embedded in legacy serialized markup.
  if (asset.fallbackBlob instanceof Blob && asset.fallbackBlob.size) {
    const image = new Image();
    image.src = URL.createObjectURL(asset.fallbackBlob);
    image.alt = 'Saved Calendar design';
    image.dataset.canvasWidth = String(asset.width || 1080);
    image.dataset.canvasHeight = String(asset.height || 1350);
    if (asset.recoveredFromCloud) image.dataset.recoveredFromCloud = 'true';
    image.style.cssText = `width:${asset.width || 1080}px;height:${asset.height || 1350}px;object-fit:cover;display:block;`;
    return image;
  }
  if (!asset?.html || typeof asset.html !== 'string') return null;
  const template =
    document.createElement('template');

  template.innerHTML = asset.html;

  return template.content.firstElementChild;
}

function carouselFromAsset(asset) {
  return {
    type: 'carousel',
    style: asset.style,
    slides: (asset.slides || []).map(slide => ({
      ...slide,
      preview: previewFromAsset(slide)
    })).filter(slide => slide.preview)
  };
}

async function resultFor(row) {
  const cached = sessionResults.get(row.id);

  if (cached?.preview) {
    return cached;
  }

  const asset =
    await resolveCalendarArtwork(row.resultRef);

  if (!asset) return null;

  const result = ['carousel', 'multi-page'].includes(asset.type)
    ? carouselFromAsset(asset)
    : {
        preview: previewFromAsset(asset),
        style: asset.style || row.style
      };

  if (!['carousel', 'multi-page'].includes(asset.type) && !result.preview) return null;

  sessionResults.set(row.id, result);

  return result;
}

async function openCalendarSmartResize(row) {
  const result = await resultFor(row); if (!result?.preview) throw new Error('The generated Calendar artwork is unavailable. Regenerate it before resizing.');
  const blob = await previewPngBlob(result.preview.cloneNode(true));
  let host = document.getElementById('calendar-smart-resize-host'); if (!host) { host = document.createElement('section'); host.id = 'calendar-smart-resize-host'; reviewPreview.after(host); }
  await mountSmartAdaptationWorkspace(host, {
    source: blob, sourceId: row.resultRef || `calendar-result:${row.id}`, sourceRevision: row.inputFingerprint || row.generatedAt || 'v1',
    copy: { headline: row.headline, supportingCopy: row.supportingCopy, cta: row.cta, visualStyle: row.style || '', customDirection: row.ai?.direction || row.ai?.designPrompt || '' }, brand: activeBrandContext?.() || {},
    onSendToPublishing: variants => document.dispatchEvent(new CustomEvent('smart-adaptation:publishing-ready', { detail: { variants, source: 'calendar', rowId: row.id } })),
    onSendToReels: variants => document.dispatchEvent(new CustomEvent('smart-adaptation:reels-ready', { detail: { variants, source: 'calendar', rowId: row.id } }))
  });
}

async function openCalendarBatchSmartResize(selectedRows) {
  const items = [];
  for (const row of selectedRows.filter(value => value.resultRef && value.contentFormat !== 'reel')) {
    const result = await resultFor(row);
    if (result?.preview) items.push({ blob: await previewPngBlob(result.preview.cloneNode(true)), sourceId: row.resultRef, sourceRevision: row.inputFingerprint || row.generatedAt || 'v1', name: row.headline, row });
  }
  if (!items.length) throw new Error('None of the selected posts has a generated image available.');
  let host = document.getElementById('calendar-smart-resize-host');
  if (!host) { host = document.createElement('section'); host.id = 'calendar-smart-resize-host'; reviewPreview.after(host); }
  await mountSmartAdaptationBatchWorkspace(host, { items, onVariants: (item, variants) => document.dispatchEvent(new CustomEvent('smart-adaptation:batch-ready', { detail: { rowId: item.row.id, sourceId: item.sourceId, variants: [...variants.values()] } })) });
}

function clearReviewPreview() {
  if (reviewObjectUrl) {
    URL.revokeObjectURL(reviewObjectUrl);
  }

  reviewObjectUrl = null;
  reviewPreview.replaceChildren();
}
function boundedReviewResult(row, timeoutMs = 12000) {
  return Promise.race([resultFor(row),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Artwork retrieval timed out. Check the connected Drive account or retry.')),timeoutMs))]);
}

function renderCarouselReview(row, result) {
  const slides = result?.slides || [];
  carouselSlideIndex = Math.min(carouselSlideIndex, Math.max(0, slides.length - 1));
  const slide = slides[carouselSlideIndex];

  carouselReviewControls.hidden = !slide;
  carouselReviewStrip.hidden = !slide;

  if (!slide) {
    reviewPreview.textContent = 'Carousel slides could not be loaded.';
    return;
  }

  reviewPreview.replaceChildren(slide.preview.cloneNode(true));
  carouselReviewPosition.textContent =
    'Slide ' + (carouselSlideIndex + 1) + ' of ' + slides.length;
  carouselReviewPrevious.disabled = carouselSlideIndex === 0;
  carouselReviewNext.disabled = carouselSlideIndex === slides.length - 1;
  carouselReviewStrip.replaceChildren(...slides.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = index === carouselSlideIndex
      ? 'carousel-review-thumbnail active'
      : 'carousel-review-thumbnail';
    button.textContent = String(index + 1);
    button.title = 'Slide ' + (index + 1);
    button.addEventListener('click', () => {
      carouselSlideIndex = index;
      renderCarouselReview(row, result);
    });
    return button;
  }));

  reviewEditDesign.textContent = 'Edit Slide';
  reviewDownload.disabled = false;
  reviewMessage.textContent = '';
}

async function openReview(row) {
  if (reviewId !== row.id) {
    carouselSlideIndex = 0;
  }

  reviewId = row.id;
  const epoch = ++reviewLoadEpoch;

  renderReviewNavigation();

  review.hidden = false;

  clearReviewPreview();
  carouselReviewControls.hidden = true;
  carouselReviewStrip.hidden = true;
  reviewEditDesign.textContent = 'Edit Design';

  reviewDownload.disabled = true;

  reviewPreview.textContent =
    isPaginatedCalendarResult(row)
      ? 'Loading ordered pages…'
      : 'Loading design…';

  reviewMeta.replaceChildren();

  const fields = [
    ['Date', row.date],
    ['Content', row.headline],
    ['Style', human(row.style)],
    ...(row.aiDesignerPlan ? [['AI Designer plan', `${human(plannedCalendarFormat(row))}${row.aiDesignerPlan.formatReason ? ` · ${row.aiDesignerPlan.formatReason}` : ''}`]] : []),
    [
      'Status',
      labels[normalizeStatus(row.status)]
    ]
  ];

  for (const [label, value] of fields) {
    const field =
      document.createElement('div');

    const term =
      document.createElement('span');

    const description =
      document.createElement('strong');

    term.textContent = label;
    description.textContent = value;

    if (label === 'Status') {
      description.className =
        `calendar-status-badge review-status-${normalizeStatus(row.status)}`;
    }

    field.append(term, description);
    reviewMeta.append(field);
  }

  reviewMessage.textContent = 'Loading local artwork; retrieving the verified Drive copy if needed…';

  let result;
  try { result = await boundedReviewResult(row); }
  catch(error) { if(epoch!==reviewLoadEpoch||reviewId!==row.id)return; reviewPreview.textContent='Artwork unavailable.';reviewMessage.textContent=`${error.message||'Artwork could not be retrieved.'} Retry this design or reconnect the Drive account that contains its verified copy.`;return; }

  if (epoch !== reviewLoadEpoch || reviewId !== row.id) {
    return;
  }

  if (isPaginatedCalendarResult(row)) {
    renderCarouselReview(row, result);
    return;
  }

  if (result?.preview) {
    try {
      const blob =
        await previewPngBlob(result.preview);

      if (epoch !== reviewLoadEpoch || reviewId !== row.id) {
        return;
      }

      reviewObjectUrl =
        URL.createObjectURL(blob);

      const image = new Image();

      image.src = reviewObjectUrl;

      image.alt =
        `${row.headline} generated design`;

      reviewPreview.replaceChildren(image);

      reviewDownload.disabled = false;

      reviewMessage.textContent =
        normalizeStatus(row.status) === 'stale'
          ? 'This preview was generated from earlier content. Regenerate it to use the current post.'
          : normalizeStatus(row.status) === 'failed'
            ? 'Showing the last successful preview. The latest regeneration failed.'
            : (result.preview.dataset?.recoveredFromCloud === 'true' ? 'Artwork recovered successfully from Google Drive.' : 'Artwork recovered successfully.');
    } catch {
      reviewPreview.textContent =
        'Artwork unavailable.';

      reviewMessage.textContent =
        'Artwork was found but could not be rendered. Retry retrieval or reconnect the Drive account that stores the verified copy.';
    }
  } else {
    reviewPreview.textContent =
      'Artwork unavailable.';

    reviewMessage.textContent =
      'No local or verified cloud artwork is available for this design. Retry after reconnecting its Drive account; nothing was regenerated.';
  }
}

function reviewableRows() {
  return rows().filter(
    row =>
      hasReview(row) ||
      ['generated', 'stale', 'failed'].includes(
        normalizeStatus(row.status)
      )
  );
}

function renderReviewNavigation() {
  const available = reviewableRows();

  reviewCount.textContent =
    `Generated Designs: ${available.length}`;

  reviewEmpty.hidden =
    available.length > 0;

  review.hidden =
    !available.length;

  reviewSelect.replaceChildren(
    ...available.map(
      row =>
        new Option(
          `${dateLabel(row.date)} — ${row.headline.slice(0, 56)}`,
          row.id
        )
    )
  );

  const index = Math.max(
    0,
    available.findIndex(
      row => row.id === reviewId
    )
  );

  if (available[index]) {
    reviewSelect.value =
      available[index].id;
  }

  reviewPrevious.disabled =
    index <= 0;

  reviewNext.disabled =
    index < 0 ||
    index >= available.length - 1;

  reviewPosition.textContent =
    available.length
      ? `${index + 1} of ${available.length}`
      : '';
}

async function persistResult(row, result) {
  sessionResults.set(row.id, result);

  const resultRef =
    calendarResultRef(row.id);

  try {
    const durableResult = ['carousel', 'multi-page'].includes(result?.type)
      ? {
          ...result,
          slides: await Promise.all(result.slides.map(async slide => ({
            ...slide,
            fallbackBlob: await previewPngBlob(slide.preview.cloneNode(true)).catch(() => null),
            width: Number(slide.preview.dataset?.canvasWidth) || result.width || 1080,
            height: Number(slide.preview.dataset?.canvasHeight) || result.height || 1350
          })))
        }
      : {
          ...result,
          fallbackBlob: await previewPngBlob(result.preview.cloneNode(true)).catch(() => null)
        };
    await saveCalendarAsset(
      resultRef,
      durableResult
    );

    return resultRef;
  } catch {
    calendarStatus.textContent =
      'Generated design is ready for this session, but persistent review storage is unavailable in this browser.';

    return null;
  }
}

async function regenerateReview() {
  const row = rows().find(
    item => item.id === reviewId
  );

  if (!row || queue.running) return;

  const generating = {
    ...row,
    status: 'generating',
    error: null
  };

  saveCalendar(
    rows().map(item =>
      item.id === row.id
        ? generating
        : item
    )
  );

  render();

  const calendarReviewOperation = showProcessing({ title: 'Generating your designs…', message: 'Creating the selected Calendar content.' });
  try {
    const generatedDesign =
      await generateCalendarRow(generating);
    const result = generatedDesign?.result || generatedDesign;
    const plan = generatedDesign?.plan;

    const resultRef =
      await persistResult(row, result);

    const generated = {
      ...generating,
      status: 'generated',
      generatedAt:
        new Date().toISOString(),
      error: null,
      ...(plan ? { aiDesignerPlan: plan } : {}),
      resultRef:
        resultRef || row.resultRef
    };

    saveCalendar(
      rows().map(item =>
        item.id === row.id
          ? generated
          : item
      )
    );

    await openReview(generated);
  } catch (error) {
    const failed = {
      ...generating,
      status: 'failed',
      generatedAt: row.generatedAt,
      error: String(
        error?.message || error
      ).slice(0, 180),
      resultRef: row.resultRef
    };

    saveCalendar(
      rows().map(item =>
        item.id === row.id
          ? failed
          : item
      )
    );

    calendarStatus.textContent =
      failed.error;

    await openReview(failed);
  } finally {
    hideProcessing(calendarReviewOperation);
  }

  render();
}

reviewSelect.addEventListener(
  'change',
  () => {
    const row = reviewableRows().find(
      item =>
        item.id === reviewSelect.value
    );

    if (row) {
      openReview(row);
    }
  }
);

reviewPrevious.addEventListener(
  'click',
  () => {
    const available = reviewableRows();

    const index =
      available.findIndex(
        row => row.id === reviewId
      );

    if (index > 0) {
      openReview(
        available[index - 1]
      );
    }
  }
);

reviewNext.addEventListener(
  'click',
  () => {
    const available = reviewableRows();

    const index =
      available.findIndex(
        row => row.id === reviewId
      );

    if (
      index >= 0 &&
      index < available.length - 1
    ) {
      openReview(
        available[index + 1]
      );
    }
  }
);

window.addEventListener(
  'beforeunload',
  clearReviewPreview
);

document
  .getElementById('go-to-calendar')
  .addEventListener('click', () =>
    document.dispatchEvent(
      new Event('navigate:calendar')
    )
  );

document
  .getElementById('edit-calendar-review')
  .addEventListener('click', () => {
    if (reviewId) {
      const row = rows().find(item => item.id === reviewId);
      document.dispatchEvent(
        new CustomEvent('calendar:edit', {
          detail: { id: reviewId, context: row ? { source: 'CALENDAR', calendarItemId: row.id, contentType: row.contentFormat || 'single-image', resultRef: row.resultRef || '', designMode: row.carousel?.designMode || row.multiPage?.designMode || 'native', pageOrSlideIndex: 0, returnDestination: 'CALENDAR', row } : null }
        })
      );
      if (!row || !isPaginatedCalendarResult(row)) document.dispatchEvent(new Event('navigate:calendar'));
    }
  });

async function downloadRow(row) {
  const result = await resultFor(row);

  if (!result?.preview) {
    calendarStatus.textContent =
      'Generated preview is unavailable. Regenerate this design to download it.';

    return;
  }

  try {
    await downloadPng(
      result.preview,
      result.style || row.style,
      reviewFilename(row)
    );
  } catch {
    calendarStatus.textContent =
      'PNG download failed in this browser. Please try again in a current Chrome or Edge browser.';
  }
}

reviewDownload.addEventListener(
  'click',
  async () => {
    const row = rows().find(
      item => item.id === reviewId
    );

    const result =
      row && await resultFor(row);

    const preview = row?.contentFormat === 'carousel'
      ? result?.slides?.[carouselSlideIndex]?.preview
      : result?.preview;

    if (!row || !preview) {
      return;
    }

    try {
      await downloadPng(
        preview,
        result.style || row.style,
        isPaginatedCalendarResult(row)
          ? reviewFilename(row).replace(/\.png$/, '-slide-' + (carouselSlideIndex + 1) + '.png')
          : reviewFilename(row)
      );
    } catch {
      reviewMessage.textContent =
        'PNG download failed in this browser. Please try again in a current Chrome or Edge browser.';
    }
  }
);

// ==========================================================
// REVIEW -> FULL CREATE EDITOR
// ==========================================================

reviewEditDesign.addEventListener(
  'click',
  async () => {
    const row = rows().find(
      item => item.id === reviewId
    );

    if (!row) return;

    const result =
      await resultFor(row);

    const carouselSlide =
      isPaginatedCalendarResult(row)
        ? result?.slides?.[carouselSlideIndex]
        : null;

    if (!result?.preview && !carouselSlide?.preview) {
      reviewMessage.textContent =
        'The editable design is unavailable. Regenerate this design first.';

      return;
    }

    // First open the real Create workspace.
    document.dispatchEvent(
      new Event('navigate:create')
    );

    // Then hand the generated design to
    // Create's full editor.
    requestAnimationFrame(() => {
      if (carouselSlide) {
        document.dispatchEvent(new CustomEvent('calendar:carousel-slide-edit', {
          detail: {
            id: row.id,
            resultRef: row.resultRef,
            style: result.style || row.style,
            slideIndex: carouselSlideIndex,
            preview: carouselSlide.preview
          }
        }));
        return;
      }

      document.dispatchEvent(
        new CustomEvent(
          'calendar:design-edit',
          {
            detail: {
              id: row.id,
              resultRef: row.resultRef || '',
              row,
              preview: result.preview,
              style: result.style || row.style
            }
          }
        )
      );
    });
  }
);

document.addEventListener('calendar:design-saved', event => {
  const { id, resultRef, result } = event.detail || {};
  const row = rows().find(item => item.id === id);

  if (!row || !result?.preview) return;

  row.resultRef = resultRef;
  sessionResults.set(id, {
    preview: result.preview.cloneNode(true),
    style: result.style || row.style
  });

  render();
  openReview(row);
});

document.addEventListener('calendar:carousel-slide-saved', event => {
  const { id, resultRef, style, slideIndex, slides } = event.detail || {};
  const row = rows().find(item => item.id === id);
  if (!row || !Array.isArray(slides)) return;

  carouselSlideIndex = slideIndex;
  sessionResults.set(id, {
    type: 'carousel',
    style: style || row.style,
    slides: slides.map(slide => ({
      ...slide,
      preview: slide.preview.cloneNode(true)
    }))
  });

  row.resultRef = resultRef;
  render();
  openReview(row);
});

carouselReviewPrevious.addEventListener('click', async () => {
  if (carouselSlideIndex <= 0) return;
  carouselSlideIndex -= 1;
  const row = rows().find(item => item.id === reviewId);
  if (row) renderCarouselReview(row, await resultFor(row));
});

carouselReviewNext.addEventListener('click', async () => {
  const row = rows().find(item => item.id === reviewId);
  const result = row && await resultFor(row);
  if (!row || carouselSlideIndex >= (result?.slides?.length || 0) - 1) return;
  carouselSlideIndex += 1;
  renderCarouselReview(row, result);
});

reviewRegenerate.addEventListener(
  'click',
  regenerateReview
);

document
  .getElementById('send-calendar-review')
  .addEventListener('click', async event => {
    const row = rows().find(
      item => item.id === reviewId
    );

    if (row) await sendCalendarResultToPublishing(row, event.currentTarget);
  });
document.getElementById('convert-calendar-review-to-reels')?.addEventListener('click', () => {
  const row = rows().find(item => item.id === reviewId);
  if (row) convertRowsToBatchReels([row]);
});

document.addEventListener('reel:rendered', event => {
  const detail = event.detail || {};
  if (!detail.calendarRowId || !detail.render?.assetRef) return;
  const nextRows = rows().map(row =>
    row.id === detail.calendarRowId && row.reelProjectId === detail.projectId
      ? {
          ...row,
          status: 'generated',
          error: null,
          generatedAt: new Date().toISOString(),
          reelRenderRef: detail.render.assetRef,
          reelRender: detail.render
        }
      : row
  );
  saveCalendar(nextRows);
  calendarStatus.textContent = 'Reel render complete. It is ready for Publishing.';
  render();
});

async function runCalendarQueue(
  ids,
  title
) {
  if (queue.running || !ids.size) {
    return;
  }

  render();
  const calendarQueueOperation = showProcessing({ title: 'Generating your designs…', message: 'Creating the selected Calendar content.' });

  let result;
  try {
    result = await queue.run(
      rows(),
      ids,
      async (
        nextRows,
        row,
        queueSummary
      ) => {
        saveCalendar(nextRows);

        calendarStatus.textContent =
          `Generating ${queueSummary.generated + queueSummary.failed + 1} of ${queueSummary.selected}… Current: ${row.headline}`;

        document.dispatchEvent(
          new CustomEvent(
            'calendar:changed'
          )
        );
      }
    );

  if (result.summary) {
    let finalRows = result.rows;

    for (
      const [id, design]
      of result.results
    ) {
      const row = finalRows.find(
        item => item.id === id
      );

      const generatedResult = design?.result || design;
      const plan = design?.plan;

      const resultRef =
        row && !design?.skipResultPersistence &&
        await persistResult(
          row,
          generatedResult
        );

      finalRows = finalRows.map(
        item =>
          item.id === id
            ? {
                ...item,
                ...(plan ? { aiDesignerPlan: plan } : {}),
                ...(design?.reelProject ? {
                  reelProject: design.reelProject,
                  reelProjectId: design.reelProjectId,
                  reelPlan: design.reelPlan,
                  reelTotalDuration: design.reelTotalDuration
                } : {}),
                ...(design?.carouselProject ? {
                  carousel: design.carousel,
                  carouselProject: design.carouselProject,
                  carouselProjectId: design.carouselProject.id,
                  carouselProgress: `${design.carouselProject.slides.filter(slide => slide.visualStatus === 'ready').length}/${design.carouselProject.slides.length}`
                } : {}),
                resultRef:
                  resultRef ||
                  item.resultRef
              }
            : item
      );
    }

    saveCalendar(finalRows);

    const queueSummary =
      result.summary;

    calendarStatus.textContent =
      title === 'Today'
        ? `Today's Designs · Eligible: ${queueSummary.selected} · Generated: ${queueSummary.generated} · Skipped: ${queueSummary.skipped} · Failed: ${queueSummary.failed}`
        : `Selected: ${queueSummary.selected} · Generated: ${queueSummary.generated} · Skipped: ${queueSummary.skipped} · Failed: ${queueSummary.failed}`;
  }

  render();
  } finally {
    hideProcessing(calendarQueueOperation);
  }
}

generateSelected.addEventListener(
  'click',
  () =>
    runCalendarQueue(
      new Set(selectedIds),
      'Selected'
    )
);
document.getElementById('calendar-bulk-generate')?.addEventListener('click', () => runCalendarQueue(new Set(selectedIds), 'Selected'));

generateToday.addEventListener(
  'click',
  () => {
    const currentRows = rows();
    const today = localDateKey();

    const ids =
      todayEligibleIds(
        currentRows,
        today
      );

    console.log(
      'GENERATE TODAY DEBUG',
      {
        today,
        rows: currentRows.map(
          row => ({
            id: row.id,
            date: row.date,
            status: row.status,
            normalizedStatus:
              normalizeStatus(row.status),
            selected:
              ids.has(row.id),
            headline:
              row.headline
          })
        )
      }
    );

    runCalendarQueue(
      ids,
      'Today'
    );
  }
);

// Saved batches remain in their existing persistence store, but their review
// workspace now belongs to Publish. Calendar must not reopen that UI on load.
render();
renderReviewNavigation();
