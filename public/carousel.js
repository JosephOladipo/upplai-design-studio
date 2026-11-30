import { setupInstructionEditor } from '/src/instruction-limits.js';
import { activeBrandContext } from '/src/ai-style.js';
import { brand } from '/src/brand.js';
import { downloadPng, previewPngBlob } from '/src/export.js';
import { loadCalendar, saveCalendar, createManualRow, updateManualRow } from '/src/calendar.js';
import { saveCalendarAsset, saveCarouselImportAsset, loadCarouselImportAsset, saveCarouselVisualAsset, loadCarouselVisualAsset } from '/src/calendar-assets.js';
import { carouselStyles, carouselTemplates, loadCarouselDraft, saveCarouselDraft, createCarouselDraft, normalizeCarousel, addSlide, duplicateSlide, deleteSlide, moveSlide, slideFitWarning, roleSequence, loadSavedCarousels, saveCarouselProject, duplicateCarouselProject, removeCarouselProject } from '/src/carousel.js';
import { showProcessing, hideProcessing } from '/src/processing.js';
import { handoffToPublishing } from '/src/publishing-handoff.mjs';
import { loadSavedCarouselPrompts, saveCarouselPrompt, renameCarouselPrompt, duplicateCarouselPrompt, deleteCarouselPrompt } from '/src/saved-carousel-prompts.js';
import { createCarouselGenerationCoordinator, carouselDesignMode, normalizeCarouselStudioInput, providerRenderMode, carouselSlideVisualContext } from '/src/carousel-studio.mjs';
import { buildCarouselCorrectionInstruction } from '/src/carousel-corrections.mjs';
import { initialResizeTransform, renderResizedImage } from '/src/media-resize.mjs';

const q = id => document.getElementById(id);
let draft = loadCarouselDraft();
const CAROUSEL_RECOVERY_KEY = 'upplai-design-studio-carousel-recovery';
let selected = (() => { try { return Number(JSON.parse(localStorage.getItem(CAROUSEL_RECOVERY_KEY))?.selected) || 0; } catch { return 0; } })();
let calendarEditingId = null;
let savedDraftId = null;
let autoSaveTimer = null;
let importQueue = [];
const importedAssets = new Map();
let previewZoom = .4;
let previewZoomMode = 'fit';
let carouselGeneration = null;
const carouselVisualUrls = new Map();
const carouselDiagnosticEnabled = () => ['localhost', '127.0.0.1'].includes(location.hostname) || globalThis.__UPPLAI_CAROUSEL_DIAGNOSTICS__ === true;
const carouselDiagnostic = (event, detail = {}) => { if (carouselDiagnosticEnabled()) console.info(`[CAROUSEL ARTWORK] ${event}`, detail); };
const imageByteLength = value => value instanceof Blob ? value.size : typeof value === 'string' ? Math.max(0, Math.floor((value.split(',')[1]?.length || 0) * .75)) : 0;
const builder = q('carousel-builder');
const campaignStrategies = [['auto', 'Auto / AI Recommended'], ['educational', 'Educational'], ['storytelling', 'Storytelling'], ['problem-solution', 'Problem → Solution'], ['step-by-step', 'Step-by-Step'], ['checklist', 'Checklist'], ['myth-vs-fact', 'Myth vs Fact'], ['before-after', 'Before and After'], ['comparison', 'Comparison'], ['promotional', 'Promotional']];
const slideRoles = [['cover', 'Cover / Hook'], ['problem', 'Problem'], ['insight', 'Insight'], ['educational', 'Educational Content'], ['comparison', 'Comparison'], ['before-after', 'Before and After'], ['example', 'Example'], ['checklist', 'Checklist'], ['statistic', 'Statistic'], ['quote', 'Quote'], ['solution', 'Solution'], ['summary', 'Summary'], ['cta', 'CTA']];
function ensureCarouselSelect(id, label, values, before) { let select = q(id); if (select) return select; const wrap = document.createElement('label'); wrap.textContent = label; select = document.createElement('select'); select.id = id; select.append(...values.map(([value, text]) => new Option(text, value))); wrap.append(select); before.before(wrap); return select; }
const carouselStrategyControl = ensureCarouselSelect('carousel-ai-strategy', 'Strategy', campaignStrategies, q('carousel-ai-goal').closest('label'));
const carouselCreativeModeControl = ensureCarouselSelect('carousel-ai-creative-mode', 'Creative Quality', [['premium-clean', 'Premium Clean'], ['brand-guided', 'Brand Guided']], q('carousel-ai-goal').closest('label'));
const carouselQualityReviewControl = ensureCarouselSelect('carousel-ai-quality-review', 'Visual Quality Review', [['on', 'Review generated visuals (uses vision analysis)'], ['off', 'Skip visual review']], q('carousel-ai-goal').closest('label'));
const carouselRoleControl = ensureCarouselSelect('carousel-slide-role', 'Slide Role', slideRoles, q('carousel-slide-headline').previousElementSibling);
const generator = q('generator');
const standardPreview = q('create-preview-panel');
const setupStage = q('carousel-setup');
const editorStage = document.createElement('section');
editorStage.id = 'carousel-editor-stage';
[...builder.children].filter(node => node !== setupStage).forEach(node => editorStage.append(node));
builder.append(editorStage);
const correctionPanel = document.createElement('section'); correctionPanel.id = 'carousel-correction-panel'; correctionPanel.hidden = true; correctionPanel.className = 'carousel-correction-panel';
correctionPanel.innerHTML = '<h4>Fix with AI</h4><p class="hint">Choose only the issues to correct. This creates a candidate; your current artwork stays unchanged until you accept it.</p><div id="carousel-correction-defects"></div><div class="carousel-correction-compare"><img id="carousel-correction-before" alt="Current artwork"><img id="carousel-correction-after" alt="Corrected candidate" hidden></div><div class="carousel-actions"><button id="carousel-correction-run" type="button">Generate Correction</button><button id="carousel-correction-keep" type="button">Keep Original</button><button id="carousel-correction-accept" type="button" hidden>Accept Correction</button><button id="carousel-correction-again" type="button" hidden>Try Again</button></div><p id="carousel-correction-status" class="hint" aria-live="polite"></p>';
q('carousel-regenerate-slide').closest('.carousel-actions').after(correctionPanel);
const fixSlideButton = document.createElement('button'); fixSlideButton.id = 'carousel-fix-slide'; fixSlideButton.type = 'button'; fixSlideButton.textContent = 'Fix with AI'; q('carousel-regenerate-slide').before(fixSlideButton);
const resizeSlidePreset = document.createElement('select'); resizeSlidePreset.id = 'carousel-resize-preset'; resizeSlidePreset.innerHTML = '<option value="1080x1080">Square · 1080 × 1080</option><option value="1080x1350" selected>Portrait · 1080 × 1350</option><option value="1080x1440">Tall · 1080 × 1440</option><option value="1080x1920">Story · 1080 × 1920</option><option value="1920x1080">Landscape · 1920 × 1080</option>';
const resizeSlideButton = document.createElement('button'); resizeSlideButton.id = 'carousel-resize-slide'; resizeSlideButton.type = 'button'; resizeSlideButton.textContent = 'Resize Slide as Variant';
const resizeCarouselButton = document.createElement('button'); resizeCarouselButton.id = 'carousel-resize-all'; resizeCarouselButton.type = 'button'; resizeCarouselButton.textContent = 'Resize All Slides as Variant';
q('carousel-download-current').before(resizeSlidePreset, resizeSlideButton, resizeCarouselButton);
function setCarouselStage(stage) { setupStage.hidden = stage === 'editor'; editorStage.hidden = stage !== 'editor'; }
function renderCarouselPrompts(selectedId = '') { const select = q('carousel-prompt-select'); const prompts = loadSavedCarouselPrompts(); select.replaceChildren(new Option('Select Saved Prompt', ''), ...prompts.map(item => new Option(item.name, item.id))); select.value = selectedId; }
function selectedCarouselPrompt() { return loadSavedCarouselPrompts().find(item => item.id === q('carousel-prompt-select').value) || null; }
function manageCarouselPrompt(action) { const field = q('carousel-ai-prompt'); const current = selectedCarouselPrompt(); try { if (action === 'save') { const name = prompt('Saved carousel prompt name:'); if (!name) return; const item = saveCarouselPrompt(name, field.value); renderCarouselPrompts(item.id); } if (action === 'rename') { if (!current) return; const name = prompt('Rename saved carousel prompt:', current.name); if (!name) return; renameCarouselPrompt(current.id, name); renderCarouselPrompts(current.id); } if (action === 'duplicate') { if (!current) return; const item = duplicateCarouselPrompt(current.id); renderCarouselPrompts(item.id); } if (action === 'delete') { if (!current || !confirm(`Delete saved carousel prompt "${current.name}"?`)) return; deleteCarouselPrompt(current.id); renderCarouselPrompts(); } } catch (error) { q('carousel-ai-status').textContent = error.message || 'Saved prompt could not be updated.'; } }

async function persist() { try { draft = await externalizeEmbeddedSlideAssets(draft); saveCarouselDraft(draft); localStorage.setItem(CAROUSEL_RECOVERY_KEY, JSON.stringify({ selected, prompt: q('carousel-ai-prompt')?.value || '', direction: q('carousel-ai-direction')?.value || '', creationMode: document.querySelector('[data-carousel-creation].active')?.dataset.carouselCreation || 'prompt', designMode: q('carousel-ai-render-mode')?.value || 'full-ai-artwork', modeVersion: 2 })); } catch { q('carousel-ai-status').textContent = 'Draft could not be saved: browser storage is full or blocked. Keep this page open and copy your instructions before refreshing.'; } scheduleAutoSave(); }
function active() { return draft.slides[selected]; }
async function hydrateImportedAssets(source = draft) { const refs = new Set(); source.slides.forEach(slide => { if (slide.settings?.sourceType === 'imported-image' && slide.settings?.importAssetId) refs.add(slide.settings.importAssetId); (slide.settings?.embeddedAssetIds || []).forEach(id => refs.add(id)); }); await Promise.all([...refs].map(async id => { if (importedAssets.has(id)) return; const asset = await loadCarouselImportAsset(id); if (asset?.dataUrl) importedAssets.set(id, asset.dataUrl); })); }
async function decodeCarouselVisual(url) { const image = new Image(); image.src = url; try { await image.decode(); } catch (error) { throw new Error(`Generated artwork could not be decoded (${error?.message || 'unsupported image'}).`); } }
async function visualUrlForAsset(asset, ref) {
  if (carouselVisualUrls.has(ref)) return carouselVisualUrls.get(ref);
  const source = asset?.blob instanceof Blob ? asset.blob : asset?.dataUrl;
  if (!source) throw new Error('Generated artwork record does not contain image data.');
  const url = source instanceof Blob ? URL.createObjectURL(source) : source;
  try { await decodeCarouselVisual(url); } catch (error) { if (source instanceof Blob) URL.revokeObjectURL(url); throw error; }
  carouselVisualUrls.set(ref, url);
  return url;
}
async function hydrateCarouselVisuals(source = draft) { await Promise.all(source.slides.filter(slide => slide.settings?.visualAssetId && !slide.settings?.aiVisual).map(async slide => { const ref = slide.settings.visualAssetId; try { const asset = await loadCarouselVisualAsset(ref); carouselDiagnostic('asset retrieval', { slideId: slide.id, assetRef: ref, found: Boolean(asset), mimeType: asset?.mimeType || asset?.blob?.type || '', byteLength: asset?.byteLength || asset?.blob?.size || imageByteLength(asset?.dataUrl) }); if (!asset) throw new Error('The generated artwork file is unavailable in this browser.'); slide.settings.aiVisual = await visualUrlForAsset(asset, ref); carouselDiagnostic('image decoded', { slideId: slide.id, assetRef: ref, previewUrl: slide.settings.aiVisual.startsWith('blob:') ? 'blob' : 'data-url' }); } catch (error) { slide.settings.carouselSlideStatus = 'failed'; slide.settings.carouselSlideError = error.message || 'Generated artwork could not be loaded. Regenerate this slide to restore it.'; carouselDiagnostic('asset hydration failed', { slideId: slide.id, assetRef: ref, error: slide.settings.carouselSlideError }); } })); }
async function externalizeEmbeddedSlideAssets(source) { const next = normalizeCarousel(source); const writes = []; for (const slide of next.slides) { const html = slide.settings?.editedHtml; if (!html || !/data:image\//i.test(html)) continue; const ids = [...(slide.settings.embeddedAssetIds || [])]; let sequence = 0; slide.settings.editedHtml = html.replace(/src=(['"])(data:image\/[\s\S]*?)\1/gi, (_whole, quote, dataUrl) => { const id = `carousel-embedded:${next.id}:${slide.id}:${Date.now()}:${sequence++}`; ids.push(id); importedAssets.set(id, dataUrl); writes.push(saveCarouselImportAsset(id, dataUrl, { source: 'edited-slide' })); return `data-carousel-asset-id=${quote}${id}${quote} src=${quote}${quote}`; }); slide.settings.embeddedAssetIds = ids; } await Promise.all(writes); return next; }
async function migrateLegacyVisuals() { let changed = false; for (const slide of draft.slides) { const dataUrl = slide.settings?.aiVisual; if (!/^data:image\//i.test(dataUrl || '') || slide.settings?.visualAssetId) continue; const id = `carousel-visual:${draft.id}:${slide.id}:${Date.now()}`; await saveCarouselVisualAsset(id, dataUrl, { sourceType: slide.settings?.sourceType || 'ai-visual-native-text' }); slide.settings.visualAssetId = id; changed = true; } if (changed) await persist(); }
function meaningful() { return Boolean(draft.title || draft.description || draft.slides.some(slide => slide.headline || slide.body || slide.cta || slide.settings?.editedHtml)); }
function project() { return { id: savedDraftId || draft.id, name: draft.projectName || draft.title || 'Untitled Carousel', carousel: draft, selectedSlide: selected }; }
function renderSavedCarousels() { const list = q('carousel-saved-list'); const saved = loadSavedCarousels(); q('carousel-draft-state').textContent = savedDraftId ? `Editing: ${saved.find(item => item.id === savedDraftId)?.name || draft.projectName || draft.title || 'Untitled Carousel'} · Saved` : 'New carousel · not yet saved'; list.replaceChildren(...saved.map(item => { const card = document.createElement('article'); card.className = 'carousel-saved-card'; const info = document.createElement('div'); info.innerHTML = `<strong></strong><small>${carouselStyles.find(style => style.id === item.carousel.style)?.name || item.carousel.style} · ${item.carousel.slides.length} slides · ${new Date(item.updatedAt).toLocaleDateString()}</small>`; info.querySelector('strong').textContent = item.name; const actions = document.createElement('div'); for (const [label, action] of [['Open', () => openSaved(item)], ['Duplicate', () => { const copy = duplicateCarouselProject(item); renderSavedCarousels(); if (copy) openSaved(copy); }], ['Rename', () => renameSaved(item)], ['Delete', () => deleteSaved(item)]]) { const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.onclick = action; actions.append(button); } card.append(info, actions); return card; })); if (!saved.length) list.textContent = 'No saved carousel drafts yet.'; }
function saveCurrentDraft() { if (!meaningful()) { q('carousel-ai-status').textContent = 'Add some content before saving this draft.'; return; } if (!savedDraftId) savedDraftId = `carousel-project-${Date.now()}-${Math.random().toString(36).slice(2,8)}`; try { const saved = saveCarouselProject(project()); draft.projectName = saved.name; q('carousel-ai-status').textContent = 'Carousel draft saved.'; renderSavedCarousels(); } catch (error) { q('carousel-ai-status').textContent = error.message || 'Carousel draft could not be saved.'; savedDraftId = null; } }
function scheduleAutoSave() { if (!savedDraftId) return; clearTimeout(autoSaveTimer); autoSaveTimer = setTimeout(() => { try { saveCarouselProject(project()); q('carousel-ai-status').textContent = 'Changes saved.'; renderSavedCarousels(); } catch (error) { q('carousel-ai-status').textContent = error.message || 'Changes could not be saved.'; } }, 500); }
function openSaved(item) { if (!item || (meaningful() && !savedDraftId && !confirm('Discard the current unsaved carousel and open this saved draft?'))) return; draft = normalizeCarousel(item.carousel); draft.projectName = item.name; savedDraftId = item.id; selected = item.selectedSlide || 0; calendarEditingId = null; render(); q('carousel-ai-status').textContent = 'Saved carousel opened.'; }
function renameSaved(item) { const name = prompt('Rename carousel draft:', item.name); if (!name?.trim()) return; saveCarouselProject({ ...item, name: name.trim() }); if (item.id === savedDraftId) draft.projectName = name.trim(); renderSavedCarousels(); }
function deleteSaved(item) { if (!confirm('Delete this carousel draft? This cannot be undone.')) return; removeCarouselProject(item.id); if (item.id === savedDraftId) savedDraftId = null; renderSavedCarousels(); }
function escape(value = '') { const element = document.createElement('span'); element.textContent = value; return element.innerHTML; }
export function createCarouselSlide(sourceDraft, index = 0) {
  const carousel = normalizeCarousel(sourceDraft); const slide = carousel.slides[index]; const total = carousel.slides.length;
  if (!slide) throw new Error('Carousel slide is unavailable.');
  const type = slide.type; const style = carousel.style;
  const page = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const progress = style === 'progress-story' ? `${index + 1} of ${total}` : style === 'swipe-guide' ? (type === 'cta' ? page : 'SWIPE →') : style === 'numbered-steps' ? String(index + 1).padStart(2, '0') : type === 'cta' ? brand.name.toUpperCase() : page;
  const logo = brand.logoUrl ? `<img class="carousel-logo" data-editor-id="logo" data-editor-type="logo" src="${escape(brand.logoUrl)}" alt="${escape(brand.name)}">` : `<span class="carousel-logo-text" data-editor-id="logo" data-editor-type="text" data-editor-text="true">${escape(brand.name)}</span>`;
  const cta = slide.cta ? `<span class="carousel-cta" data-editor-id="cta" data-editor-type="button" data-editor-text="true">${escape(slide.cta)}</span>` : '';
  const template = document.createElement('template');
  if (slide.settings?.sourceType === 'ai-artwork') {
    if (slide.settings?.aiVisual) { const target = slide.settings?.resizeVariant?.transform?.target; const size = target ? ` data-canvas-width="${target.width}" data-canvas-height="${target.height}" style="width:${target.width}px;height:${target.height}px"` : ''; template.innerHTML = `<article class="carousel-slide carousel-ai-artwork"${size}><img class="carousel-ai-artwork-image" data-editor-id="ai-artwork" data-editor-type="image" src="${escape(slide.settings.aiVisual)}" alt="Generated carousel artwork"></article>`; return template.content.firstElementChild; }
    const error = slide.settings?.carouselSlideError;
    template.innerHTML = `<article class="carousel-slide carousel-artwork-state${error ? ' is-error' : ''}"><div><strong>${error ? 'Generated artwork unavailable' : 'Loading generated artwork…'}</strong><p>${escape(error || 'This slide remains AI artwork. It will appear as soon as its saved image is loaded.')}</p></div></article>`;
    return template.content.firstElementChild;
  }
  if (slide.settings?.sourceType === 'ai-visual-native-text' && !slide.settings?.aiVisual) {
    const error = slide.settings?.carouselSlideError;
    template.innerHTML = `<article class="carousel-slide carousel-artwork-state${error ? ' is-error' : ''}"><div><strong>${error ? 'Generated visual unavailable' : 'Loading generated visual…'}</strong><p>${escape(error || 'This AI-assisted slide will appear as soon as its saved visual is loaded.')}</p></div></article>`;
    return template.content.firstElementChild;
  }
  const aiVisualStyle = slide.settings?.aiVisual ? `background-image:linear-gradient(rgba(10,18,34,.12),rgba(10,18,34,.25)),url("${escape(slide.settings.aiVisual)}");background-size:cover;background-position:center;` : '';
  if (slide.settings?.editedHtml) { template.innerHTML = slide.settings.editedHtml; const edited = template.content.firstElementChild; if (edited) { edited.querySelectorAll('[data-carousel-asset-id]').forEach(image => { image.src = importedAssets.get(image.dataset.carouselAssetId) || ''; }); return edited; } }
  if (slide.settings?.sourceType === 'imported-image') { const source = importedAssets.get(slide.settings.importAssetId); template.innerHTML = `<article class="carousel-slide carousel-imported-image" style="--carousel-primary:${brand.colors.primary};--carousel-secondary:${brand.colors.primaryLight};--carousel-accent:${brand.colors.pink};--carousel-text:${brand.colors.navy};--carousel-light:${brand.colors.white};--carousel-heading:${brand.headingFont};--carousel-body:${brand.bodyFont}">${source ? `<img class="carousel-imported-base" data-editor-id="imported-base" data-editor-type="image" src="${escape(source)}" alt="Imported carousel slide">` : '<span class="carousel-import-missing">Loading imported slide…</span>'}</article>`; return template.content.firstElementChild; }
  template.innerHTML = `<article class="carousel-slide carousel-${style} carousel-${type}" style="--carousel-primary:${brand.colors.primary};--carousel-secondary:${brand.colors.primaryLight};--carousel-accent:${brand.colors.pink};--carousel-text:${brand.colors.navy};--carousel-light:${brand.colors.white};--carousel-heading:${brand.headingFont};--carousel-body:${brand.bodyFont};${aiVisualStyle}"><span class="carousel-decoration" data-editor-id="decoration" data-editor-type="shape"></span><div class="carousel-progress" data-editor-id="progress" data-editor-type="text" data-editor-text="true">${progress}</div><div class="carousel-copy"><h2 data-editor-id="headline" data-editor-type="text" data-editor-text="true">${escape(slide.headline || carousel.title)}</h2>${slide.body || carousel.description ? `<p data-editor-id="supporting-copy" data-editor-type="text" data-editor-text="true">${escape(slide.body || carousel.description)}</p>` : ''}${cta}</div><span class="carousel-page-indicator" data-editor-id="page-indicator" data-editor-type="text" data-editor-text="true">${page}</span><div class="carousel-brand">${logo}</div></article>`;
  return template.content.firstElementChild;
}
export async function generateCarouselDesign(sourceDraft) {
  const carousel = normalizeCarousel(sourceDraft);
  await hydrateImportedAssets(carousel);
  await hydrateCarouselVisuals(carousel);
  const slides = [];
  for (let index = 0; index < carousel.slides.length; index += 1) {
    if (slideFitWarning(carousel.slides[index])) throw new Error(`Slide ${index + 1} is too long for this carousel design.`);
    slides.push({ slideId: carousel.slides[index].id, order: index, type: carousel.slides[index].type, preview: createCarouselSlide(carousel, index) });
  }
  return { type: 'carousel', width: 1080, height: 1350, style: carousel.style, slides };
}
export function studioProjectToDraft(project) {
  return normalizeCarousel({
    ...createCarouselDraft(), id: project.id, title: project.title, description: project.description,
    style: project.style || 'minimal-editorial', designMode: project.designMode, studioProject: project, designPrompt: project.designDirection, brandContext: project.brandContext, strategy: project.strategy || 'auto', campaignPlan: project.campaignPlan || {},
    slides: project.slides.map((slide, order) => ({ id: slide.id, type: slide.role, headline: slide.content?.headline || '', body: slide.content?.body || '', cta: slide.content?.cta || '', order, settings: {
      sourceType: project.designMode === 'full-ai-artwork' ? 'ai-artwork' : project.designMode === 'ai-assisted' ? 'ai-visual-native-text' : 'template',
      visualAssetId: slide.assetRef || '', carouselSlideStatus: slide.visualStatus, carouselSlideError: slide.error || '', carouselSlideQualityReview: slide.qualityReview || ''
    }}))
  });
}
export async function generateCarouselStudio(rawInput, { onProgress = () => {} } = {}) {
  const coordinator = createCarouselGenerationCoordinator({
    planContent: async input => {
      if (input.carouselBlueprint) return input.carouselBlueprint;
      const response = await fetch('/api/ai/generate-carousel-content', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...input, renderMode: providerRenderMode(input.designMode) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Carousel content planning failed.'); return data.carousel;
    },
    generateVisual: async ({ input, project, slide, index }) => {
      const role = slide.role || 'content';
      const planResponse = await fetch('/api/ai/design-plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ headline: slide.content.headline || project.title, supportingCopy: slide.content.body || '', cta: role === 'cta' ? slide.content.cta || '' : '', visualStyle: input.visualStyle || 'auto', subjectType: 'auto', composition: 'auto', brandContext: input.brandContext, customDirection: project.designDirection, visualContext: carouselSlideVisualContext(project, slide, input), renderMode: providerRenderMode(input.designMode) }) });
      const plan = await planResponse.json(); if (!planResponse.ok) throw new Error(plan.error?.message || 'Carousel visual planning failed.');
      const response = await fetch('/api/ai/generate-visual', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planId: plan.planId, quality: input.imageQuality || 'draft', format: input.designMode === 'full-ai-artwork' ? { id: 'portrait' } : undefined, firstGeneration: input.designMode === 'full-ai-artwork', qualityReviewOnly: input.designMode === 'full-ai-artwork', skipQualityReview: input.qualityReview !== true }) });
      const visual = await response.json(); if (!response.ok || !visual.image) throw new Error(visual.error?.message || 'Carousel visual generation failed.');
      if (typeof visual.image !== 'string' || !/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/i.test(visual.image)) throw new Error('Carousel visual generation returned an unusable image payload.');
      const assetRef = `carousel-visual:${project.id}:${slide.id}:${Date.now()}`;
      carouselDiagnostic('generation response', { slideId: slide.id, index, mimeType: visual.image.slice(5, visual.image.indexOf(';')), byteLength: imageByteLength(visual.image) });
      const review = visual.artworkReview || null;
      const qualityReview = review?.status ? `Quality review: ${review.status}${review.defects?.length ? ` — ${review.defects.join(', ')}` : ''}${review.explanation ? ` — ${review.explanation}` : ''}.` : (visual.artworkRequiresReview ? 'Quality review: review recommended; the headline or safe-area assessment was inconclusive.' : 'Quality review: not requested.');
      await saveCarouselVisualAsset(assetRef, visual.image, { sourceType: input.designMode, carouselId: project.id, slideId: slide.id, artDirection: project.artDirection, qualityReview });
      const persisted = await loadCarouselVisualAsset(assetRef);
      if (!persisted?.blob?.size && !persisted?.dataUrl) throw new Error('Generated artwork was returned but could not be saved in browser storage. Free browser storage and retry this slide.');
      carouselDiagnostic('asset saved', { slideId: slide.id, assetRef, mimeType: persisted.mimeType || persisted.blob?.type || '', byteLength: persisted.byteLength || persisted.blob?.size || imageByteLength(persisted.dataUrl) });
      return { assetRef, qualityReview };
    },
    // A project snapshot is saved only after a validated planning or slide step.
    // Asset pixels remain in IndexedDB; localStorage keeps references and metadata.
    persist: async project => { if (project.source === 'manual') saveCarouselDraft(studioProjectToDraft(project)); }, onProgress
  });
  carouselGeneration = coordinator;
  return coordinator.generate(normalizeCarouselStudioInput({ ...rawInput, brandContext: rawInput.brandContext || activeBrandContext() }));
}
const clampZoom = value => Math.min(1.25, Math.max(.25, value));
function setPreviewZoom(value, mode = 'manual') { previewZoom = clampZoom(value); previewZoomMode = mode; q('carousel-preview').style.setProperty('--carousel-preview-scale', String(previewZoom)); q('carousel-zoom-value').textContent = `${Math.round(previewZoom * 100)}%`; }
function fitPreview() { const holder = q('carousel-preview'); const width = holder.clientWidth; const height = holder.clientHeight; if (width && height) setPreviewZoom(Math.min(width / 1080, height / 1350) * .96, 'fit'); }
function renderPreview() { q('carousel-preview').replaceChildren(createCarouselSlide(draft, selected)); q('carousel-warning').hidden = !slideFitWarning(active()); if (previewZoomMode === 'fit') requestAnimationFrame(fitPreview); }function renderEditor() {
  const slide = active();
  q('carousel-title').value = draft.title;
  q('carousel-description').value = draft.description;
  q('carousel-style').value = draft.style;
  q('carousel-selected-label').textContent = `Slide ${selected + 1} — ${slide.type === 'cta' ? 'CTA' : slide.type[0].toUpperCase() + slide.type.slice(1)}`;
  q('carousel-slide-headline').value = slide.headline;
  q('carousel-slide-body').value = slide.body;
  carouselRoleControl.value = slide.type;
  q('carousel-slide-cta-wrap').hidden = slide.type !== 'cta' && !slide.cta;
  q('carousel-slide-cta').value = slide.cta;
  if (slide.settings?.carouselSlideQualityReview) q('carousel-ai-status').textContent = slide.settings.carouselSlideQualityReview;
  q('carousel-prev').disabled = selected === 0; q('carousel-next').disabled = selected === draft.slides.length - 1;
  q('carousel-add').disabled = draft.slides.length >= 10;
  q('carousel-delete').disabled = draft.slides.length <= 2;
  q('carousel-left').disabled = selected === 0; q('carousel-right').disabled = selected === draft.slides.length - 1;
  q('carousel-strip').replaceChildren(...draft.slides.map((item, index) => { const button = document.createElement('button'); button.type = 'button'; button.className = `carousel-tab${index === selected ? ' active' : ''}`; button.textContent = `${index + 1}${item.type === 'cover' ? ' Cover' : item.type === 'cta' ? ' CTA' : ''}`; button.onclick = () => { selected = index; render(); }; return button; }));
  q('carousel-template-cards').replaceChildren(...carouselTemplates.map(template => { const card = document.createElement('button'); card.type = 'button'; card.className = `carousel-template-card${template.id === draft.style ? ' active' : ''}`; card.innerHTML = `<span class="carousel-template-swatch carousel-${template.id}"><b>${template.name.slice(0, 2)}</b></span><span>${template.name}</span>`; card.onclick = () => applyTemplate(template.id); return card; }));
  q('carousel-template-heading').closest('.carousel-template-library').hidden = carouselDesignMode(draft.designMode) !== 'template';
  renderPreview();
}
function render() { draft = normalizeCarousel(draft); selected = Math.min(selected, draft.slides.length - 1); setCarouselStage(meaningful() ? 'editor' : 'setup'); if (!editorStage.hidden) renderEditor(); void persist(); Promise.all([hydrateImportedAssets(), hydrateCarouselVisuals()]).then(() => { if (!editorStage.hidden) renderPreview(); }).catch(() => { q('carousel-ai-status').textContent = 'Saved carousel assets could not be loaded. Regenerate the affected slide to restore it.'; }); }
function applyTemplate(style) { if (!carouselStyles.some(template => template.id === style) || style === draft.style) return; draft.style = style; draft.theme.style = style; render(); }
const supportedImportTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const fileData = file => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('The image could not be read.')); reader.readAsDataURL(file); });
function renderImportQueue() { const list = q('carousel-import-list'); list.replaceChildren(...importQueue.map((item, index) => { const row = document.createElement('div'); row.className = 'carousel-import-item'; const image = document.createElement('img'); image.src = item.dataUrl; image.alt = `Imported slide ${index + 1}`; const name = document.createElement('span'); name.textContent = `${index + 1}. ${item.name}`; const up = document.createElement('button'); up.type = 'button'; up.textContent = '↑'; up.disabled = index === 0; up.onclick = () => { [importQueue[index - 1], importQueue[index]] = [importQueue[index], importQueue[index - 1]]; renderImportQueue(); }; const down = document.createElement('button'); down.type = 'button'; down.textContent = '↓'; down.disabled = index === importQueue.length - 1; down.onclick = () => { [importQueue[index + 1], importQueue[index]] = [importQueue[index], importQueue[index + 1]]; renderImportQueue(); }; const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove'; remove.onclick = () => { importQueue.splice(index, 1); renderImportQueue(); }; row.append(image, name, up, down, remove); return row; })); q('carousel-import-confirm').disabled = importQueue.length < 2; }
async function queueImportedFiles(files) { const valid = [...files].filter(file => supportedImportTypes.has(file.type) && file.size <= 10 * 1024 * 1024).slice(0, 10 - importQueue.length); if (!valid.length) { q('carousel-ai-status').textContent = 'Choose up to 10 PNG, JPG, or WebP images under 10MB each.'; return; } const importQueueOperation = showProcessing({ title: 'Preparing your carousel…', message: 'Processing the uploaded slides.' }); try { for (const file of valid) importQueue.push({ name: file.name, dataUrl: await fileData(file), mimeType: file.type }); renderImportQueue(); q('carousel-ai-status').textContent = `${importQueue.length} image slides ready to import.`; } catch (error) { q('carousel-ai-status').textContent = error.message || 'An image could not be prepared.'; } finally { hideProcessing(importQueueOperation); } }
async function commitImport() { if (importQueue.length < 2) return; if (meaningful() && !confirm('Importing will replace the current carousel slides. Continue?')) return; const importCommitOperation = showProcessing({ title: 'Preparing your carousel…', message: 'Saving the uploaded slides in this browser.' }); try { const slides = []; for (let index = 0; index < importQueue.length; index += 1) { const item = importQueue[index]; const importAssetId = `carousel-import:${Date.now()}:${index}:${Math.random().toString(36).slice(2,8)}`; await saveCarouselImportAsset(importAssetId, item.dataUrl, { mimeType: item.mimeType, name: item.name }); importedAssets.set(importAssetId, item.dataUrl); slides.push({ id: `slide-${Date.now()}-${index}-${Math.random().toString(36).slice(2,8)}`, type: index === 0 ? 'cover' : index === importQueue.length - 1 ? 'cta' : 'insight', headline: '', body: '', cta: '', order: index, settings: { sourceType: 'imported-image', importAssetId, objectFit: 'contain' } }); } draft = normalizeCarousel({ ...createCarouselDraft(), title: draft.title, description: draft.description, slides }); savedDraftId = null; calendarEditingId = null; selected = 0; importQueue = []; q('carousel-import-panel').hidden = true; render(); q('carousel-ai-status').textContent = 'Imported carousel ready to edit.'; } catch (error) { q('carousel-ai-status').textContent = error.message || 'Carousel import failed.'; } finally { hideProcessing(importCommitOperation); } }
function updateSlide(field, value) { draft.slides[selected][field] = value; render(); }
q('carousel-title').oninput = event => { draft.title = event.target.value; render(); };
q('carousel-description').oninput = event => { draft.description = event.target.value; render(); };
q('carousel-style').onchange = event => { draft.style = event.target.value; draft.theme.style = event.target.value; render(); };
q('carousel-slide-headline').oninput = event => updateSlide('headline', event.target.value);
q('carousel-slide-body').oninput = event => updateSlide('body', event.target.value);
q('carousel-slide-cta').oninput = event => updateSlide('cta', event.target.value);
carouselRoleControl.onchange = event => { draft.slides[selected].type = event.target.value; if (draft.studioProject?.slides?.[selected]) draft.studioProject.slides[selected].role = event.target.value; render(); };
q('carousel-prev').onclick = () => { selected -= 1; render(); }; q('carousel-next').onclick = () => { selected += 1; render(); };
q('carousel-fit').onclick = fitPreview; q('carousel-zoom-out').onclick = () => setPreviewZoom(previewZoom - .1); q('carousel-zoom-in').onclick = () => setPreviewZoom(previewZoom + .1);
q('carousel-import-open').onclick = () => { q('carousel-import-panel').hidden = !q('carousel-import-panel').hidden; renderImportQueue(); };
q('carousel-import-choose').onclick = () => q('carousel-import-input').click();
q('carousel-import-input').onchange = event => { queueImportedFiles(event.target.files || []); event.target.value = ''; };
q('carousel-import-confirm').onclick = commitImport;
new ResizeObserver(() => { if (previewZoomMode === 'fit') fitPreview(); }).observe(q('carousel-preview'));
q('carousel-add').onclick = () => { draft = addSlide(draft, selected); selected += 1; render(); };
q('carousel-add-upload').onclick = () => { q('carousel-import-input').onchange = async event => { const files = event.target.files || []; event.target.value = ''; if (!files.length) return; const file = files[0]; if (!supportedImportTypes.has(file.type) || file.size > 10 * 1024 * 1024) { q('carousel-ai-status').textContent = 'Choose a PNG, JPG, or WebP image under 10MB.'; return; } const addUploadOperation = showProcessing({ title: 'Preparing your carousel…', message: 'Processing the uploaded slide.' }); try { const dataUrl = await fileData(file); const importAssetId = `carousel-import:${Date.now()}:${Math.random().toString(36).slice(2,8)}`; await saveCarouselImportAsset(importAssetId, dataUrl, { mimeType: file.type, name: file.name }); importedAssets.set(importAssetId, dataUrl); const next = addSlide(draft, selected); next.slides[selected + 1].settings = { sourceType: 'imported-image', importAssetId, objectFit: 'contain' }; draft = next; selected += 1; render(); } catch (error) { q('carousel-ai-status').textContent = error.message || 'The image slide could not be added.'; } finally { hideProcessing(addUploadOperation); q('carousel-import-input').onchange = event2 => { queueImportedFiles(event2.target.files || []); event2.target.value = ''; }; } }; q('carousel-import-input').click(); };
q('carousel-duplicate').onclick = () => { draft = duplicateSlide(draft, selected); selected += 1; render(); };
q('carousel-delete').onclick = () => { draft = deleteSlide(draft, selected); selected = Math.min(selected, draft.slides.length - 1); render(); };
q('carousel-left').onclick = () => { draft = moveSlide(draft, selected, -1); selected -= 1; render(); };
q('carousel-right').onclick = () => { draft = moveSlide(draft, selected, 1); selected += 1; render(); };
const correctionDefects = ['anatomy','duplicate-person','split-scene','fragmented-composition','object-integrity','tiny-text','edge-text','weak-hierarchy','sparse','clutter','generic-layout'];
function openCorrectionPanel() {
  const slide = active(); if (!slide?.settings?.visualAssetId) { q('carousel-ai-status').textContent = 'Generate this slide before requesting a correction.'; return; }
  const review = String(slide.settings.carouselSlideQualityReview || ''); const list = q('carousel-correction-defects');
  list.replaceChildren(...correctionDefects.map(defect => { const label = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox'; input.value = defect; input.checked = review.includes(defect); label.append(input, ` ${defect.replace(/-/g, ' ')}`); return label; }));
  q('carousel-correction-before').src = slide.settings.aiVisual || ''; q('carousel-correction-after').hidden = true; q('carousel-correction-accept').hidden = true; q('carousel-correction-again').hidden = true; q('carousel-correction-status').textContent = ''; correctionPanel.hidden = false;
}
async function runCorrection() {
  const slide = active(), project = draft.studioProject; if (!slide?.settings?.visualAssetId || !project?.slides?.[selected]) return;
  const defects = [...q('carousel-correction-defects').querySelectorAll('input:checked')].map(input => input.value); const source = project.slides[selected];
  let instruction; try { instruction = buildCarouselCorrectionInstruction({ defects, headline: source.content.headline, body: source.content.body, cta: source.content.cta, role: source.role, campaign: project.campaignPlan?.centralCreativeConcept, direction: project.designDirection }); } catch (error) { q('carousel-correction-status').textContent = error.message; return; }
  const operation = showProcessing({ title: 'Creating corrected candidate…', message: 'Your original artwork remains unchanged.' }); q('carousel-correction-run').disabled = true;
  try {
    const planResponse = await fetch('/api/ai/design-plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ headline: source.content.headline || project.title, supportingCopy: source.content.body || '', cta: source.role === 'cta' ? source.content.cta || '' : '', visualStyle: 'auto', subjectType: 'auto', composition: 'auto', brandContext: project.brandContext, customDirection: project.designDirection, visualContext: carouselSlideVisualContext(project, source, { creativeMode: project.creativeMode }), renderMode: providerRenderMode(project.designMode) }) });
    const planned = await planResponse.json(); if (!planResponse.ok) throw new Error(planned.error?.message || 'Correction planning failed.');
    const asset = await loadCarouselVisualAsset(slide.settings.visualAssetId); if (!asset?.blob) throw new Error('Original artwork is unavailable. Regenerate this slide instead.');
    const form = new FormData(); form.append('planId', planned.planId); form.append('quality', 'draft'); form.append('instruction', instruction); form.append('qualityReviewOnly', 'true'); form.append('image', asset.blob, 'carousel-original.png');
    const response = await fetch('/api/ai/refine-visual', { method: 'POST', body: form }); const corrected = await response.json(); if (!response.ok || !corrected.image) throw new Error(corrected.error?.message || 'AI correction failed. Your original artwork is unchanged.');
    const candidateRef = `carousel-correction:${project.id}:${source.id}:${Date.now()}`; await saveCarouselVisualAsset(candidateRef, corrected.image, { sourceType: 'carousel-correction-candidate', originalAssetRef: slide.settings.visualAssetId, selectedDefects: defects });
    slide.settings.correctionCandidateAssetId = candidateRef; slide.settings.correctionOriginalAssetId = slide.settings.visualAssetId; const candidate = await loadCarouselVisualAsset(candidateRef); slide.settings.correctionCandidateVisual = await visualUrlForAsset(candidate, candidateRef); await persist();
    q('carousel-correction-after').src = slide.settings.correctionCandidateVisual; q('carousel-correction-after').hidden = false; q('carousel-correction-accept').hidden = false; q('carousel-correction-again').hidden = false; q('carousel-correction-status').textContent = 'Candidate ready. Compare it with the original, then accept or keep the original.';
  } catch (error) { q('carousel-correction-status').textContent = error.message || 'Correction failed. Your original artwork is unchanged.'; }
  finally { hideProcessing(operation); q('carousel-correction-run').disabled = false; }
}
q('carousel-correction-run').onclick = runCorrection;
q('carousel-correction-keep').onclick = () => { correctionPanel.hidden = true; q('carousel-ai-status').textContent = 'Original artwork kept. Correction candidate remains saved for this draft.'; };
q('carousel-correction-again').onclick = runCorrection;
q('carousel-correction-accept').onclick = async () => { const slide = active(); if (!slide?.settings?.correctionCandidateAssetId) return; slide.settings.visualAssetId = slide.settings.correctionCandidateAssetId; slide.settings.aiVisual = slide.settings.correctionCandidateVisual; slide.settings.correctionAcceptedAt = new Date().toISOString(); await persist(); correctionPanel.hidden = true; renderPreview(); q('carousel-ai-status').textContent = 'Corrected candidate accepted. The original is retained in this draft history.'; };
fixSlideButton.onclick = openCorrectionPanel;
q('carousel-regenerate-slide').onclick = async () => {
  const project = draft.studioProject;
  if (!project || !carouselGeneration) { q('carousel-ai-status').textContent = 'Generate this Carousel Studio project before regenerating a slide.'; return; }
  const source = draft.slides[selected]; const target = project.slides[selected];
  if (!source || !target) return;
  target.content = { ...target.content, headline: source.headline, body: source.body, cta: source.cta };
  const operation = showProcessing({ title: 'Regenerating slide…', message: `Updating slide ${selected + 1} with the shared art direction.` });
  try {
    const next = await carouselGeneration.retrySlide(project, selected, { source: project.source, sourceIdentity: project.sourceIdentity, topic: project.topic, designMode: project.designMode, designDirection: project.designDirection, style: project.style });
    draft = studioProjectToDraft(next); await hydrateCarouselVisuals(draft); q('carousel-ai-status').textContent = next.status === 'ready' ? 'Carousel ready.' : `Slide could not be generated. ${next.slides[selected]?.error || 'Retry it when ready.'}`; render();
  } catch (error) { q('carousel-ai-status').textContent = error.message || 'Slide could not be regenerated.'; }
  finally { hideProcessing(operation); }
};
q('carousel-edit-slide').onclick = () => {
  const source = q('carousel-preview').firstElementChild;
  if (!source) return;
  const context = { draft: normalizeCarousel(draft), slideIndex: selected, slideId: draft.slides[selected]?.id, preview: source.cloneNode(true) };
  console.info(`[CAROUSEL EDIT] clicked slide ${selected + 1}`);
  document.dispatchEvent(new Event('navigate:create'));
  requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('carousel:builder-slide-edit', { detail: context })));
};
q('carousel-new').onclick = () => { if (meaningful() && !confirm('Start a new carousel and discard this draft?')) return; draft = createCarouselDraft(); savedDraftId = null; calendarEditingId = null; selected = 0; render(); };
q('carousel-save-draft').onclick = saveCurrentDraft;
function hasCarouselContent() { return Boolean(draft.title || draft.description || draft.slides.some(item => item.headline || item.body || item.cta)); }
function carouselGenerationInput() { return { prompt: q('carousel-ai-prompt').value, topic: q('carousel-ai-topic').value, slideCount: Number(q('carousel-ai-count').value), goal: q('carousel-ai-goal').value, strategy: carouselStrategyControl.value, creativeMode: carouselCreativeModeControl.value, qualityReview: carouselQualityReviewControl.value === 'on', direction: q('carousel-ai-direction').value, renderMode: q('carousel-ai-render-mode').value, brand: { name: brand.name }, brandContext: activeBrandContext() }; }
q('carousel-prompt-select').onchange = () => { const item = selectedCarouselPrompt(); if (item) q('carousel-ai-prompt').value = item.prompt; };
q('carousel-prompt-save').onclick = () => manageCarouselPrompt('save');
q('carousel-prompt-rename').onclick = () => manageCarouselPrompt('rename');
q('carousel-prompt-duplicate').onclick = () => manageCarouselPrompt('duplicate');
q('carousel-prompt-delete').onclick = () => manageCarouselPrompt('delete');
renderCarouselPrompts();
void migrateLegacyVisuals().then(() => hydrateCarouselVisuals()).then(() => renderPreview()).catch(() => {});
document.querySelectorAll('[data-carousel-creation]').forEach(control => control.onclick = () => { const mode = control.dataset.carouselCreation; document.querySelectorAll('[data-carousel-creation]').forEach(item => item.classList.toggle('active', item === control)); q('carousel-prompt-workspace').hidden = mode !== 'prompt'; q('carousel-ai-manual').hidden = mode !== 'manual'; q('carousel-import-open').hidden = mode !== 'import'; });
try { const recovery = JSON.parse(localStorage.getItem(CAROUSEL_RECOVERY_KEY)); if (recovery) { q('carousel-ai-prompt').value = recovery.prompt || ''; q('carousel-ai-direction').value = recovery.direction ?? draft.studioProject?.designDirection ?? ''; const recoveredMode = recovery.modeVersion === 2 ? recovery.designMode : recovery.designMode === 'template' ? 'full-ai-artwork' : recovery.designMode; q('carousel-ai-render-mode').value = carouselDesignMode(recoveredMode); const control = document.querySelector(`[data-carousel-creation="${recovery.creationMode || 'prompt'}"]`); control?.click(); } } catch { /* existing draft is still restored by loadCarouselDraft */ }
q('carousel-ai-direction').addEventListener('input', persist); q('carousel-ai-prompt').addEventListener('input', persist); q('carousel-ai-render-mode').addEventListener('change', persist); q('carousel-ai-count').addEventListener('change', persist);
q('carousel-ai-manual').onclick = () => { if (hasCarouselContent() && !confirm('Start a manual carousel and replace the current draft?')) return; const count = Number(q('carousel-ai-count').value); draft = normalizeCarousel({ ...createCarouselDraft(), slides: roleSequence(count).map((type, order) => ({ type, order, headline: '', body: '', cta: '' })) }); savedDraftId = null; calendarEditingId = null; selected = 0; q('carousel-ai-status').textContent = 'Manual carousel started.'; render(); };
q('carousel-ai-generate').onclick = async () => {
  const topic = q('carousel-ai-prompt').value.trim() || q('carousel-ai-topic').value.trim(); const status = q('carousel-ai-status'); const generate = q('carousel-ai-generate');
  if (!topic) { status.textContent = 'Add a topic or source text first.'; return; }
  if (hasCarouselContent() && !confirm('Generate a new carousel and replace the current slide content?')) return;
  generate.disabled = true; status.textContent = 'Generating carousel…'; const carouselGenerationOperation = showProcessing({ title: 'Generating your carousel…', message: 'Creating the content structure and slide story.' });
  try {
    const input = carouselGenerationInput();
    const project = await generateCarouselStudio({ ...input, source: 'manual', sourceIdentity: savedDraftId || draft.id, designMode: carouselDesignMode(input.renderMode) }, { onProgress: event => { status.textContent = event.message; } });
    draft = studioProjectToDraft(project);
    await hydrateCarouselVisuals(draft);
    savedDraftId = null; calendarEditingId = null; selected = 0; render(); status.textContent = project.status === 'ready' ? 'Carousel ready.' : `${project.slides.filter(slide => slide.visualStatus === 'ready').length}/${project.slides.length} slides ready. Retry failed slides from the editor.`; if(project.status !== 'ready')status.textContent += ` ${project.slides.find(slide => slide.error)?.error || ''}`; generate.textContent = '✨ Regenerate Carousel';
  } catch (error) { status.textContent = error.message || 'Carousel generation failed. Your current carousel is unchanged.'; }
  finally { hideProcessing(carouselGenerationOperation); generate.disabled = false; }
};
q('carousel-save-calendar').onclick = () => {
  const date = prompt('Calendar date (YYYY-MM-DD):', new Date().toLocaleDateString('en-CA'));
  if (!date) return;
  const existing = loadCalendar()?.rows || [];
  const input = { date, headline: draft.title || active().headline || 'Carousel', supportingCopy: draft.description, cta: draft.slides.at(-1)?.cta || '', style: 'premium-editorial', contentFormat: 'carousel', carousel: draft };
  const index = existing.findIndex(row => row.id === calendarEditingId);
  const result = index < 0 ? createManualRow(input, existing) : updateManualRow(existing[index], input);
  if (!result.row) { alert(result.errors?.join(' ') || 'Carousel could not be saved to Calendar.'); return; }
  saveCalendar(index < 0 ? [...existing, result.row] : existing.map((row, i) => i === index ? result.row : row));
  calendarEditingId = result.row.id;
  document.dispatchEvent(new Event('calendar:changed'));
  document.dispatchEvent(new Event('navigate:calendar'));
};
document.addEventListener('calendar:edit', event => {
  const context = event.detail?.context;
  const row = context?.contentType === 'carousel' && context.calendarItemId === event.detail?.id
    ? context.row
    : (loadCalendar()?.rows || []).find(item => item.id === event.detail?.id);
  if (!row || row.contentFormat !== 'carousel') return;
  // Calendar owns this edit context. Never fall back to the last active draft.
  draft = normalizeCarousel(row.carousel); savedDraftId = null; calendarEditingId = context?.calendarItemId || row.id; selected = Number(context?.pageOrSlideIndex) || 0;
  document.querySelector('[data-content-type="carousel"]').click();
  document.dispatchEvent(new Event('navigate:create'));
});
function carouselFileBase() { return (draft.title || 'upplai-carousel').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'upplai-carousel'; }
async function carouselResizeSource(slide, index) {
    if (slide?.settings?.visualAssetId) return loadCarouselVisualAsset(slide.settings.visualAssetId);
    if (slide?.settings?.sourceType === 'imported-image' && slide.settings.importAssetId) {
      const imported = await loadCarouselImportAsset(slide.settings.importAssetId);
      if (!imported?.dataUrl) throw new Error('This imported slide is unavailable. Upload it again before resizing.');
      const blob = await (await fetch(imported.dataUrl)).blob(); return { blob };
    }
    // Native templates and Native + AI slides are flattened through the same
    // existing PNG exporter used for download. Their editable original state
    // remains in the draft; the resize result is a separate raster variant.
    const preview = createCarouselSlide(draft, index);
    return { blob: await previewPngBlob(preview) };
}
async function resizeCarouselArtworkSlide(slide, width, height) {
    const index = draft.slides.indexOf(slide);
    if (index < 0) throw new Error('Carousel slide is unavailable.');
    const source = await carouselResizeSource(slide, index);
    if (!source?.blob) throw new Error('The original slide image is unavailable. Regenerate it before resizing.');
    const dimensions = await new Promise((resolve, reject) => { const url = URL.createObjectURL(source.blob), image = new Image(); image.onload = () => { URL.revokeObjectURL(url); resolve({ width: image.naturalWidth, height: image.naturalHeight }); }; image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The saved slide image could not be decoded.')); }; image.src = url; });
    const transform = initialResizeTransform(dimensions, { width, height }, 'fit');
    const blob = await renderResizedImage(source.blob, transform);
    const original = slide.settings.resizeOriginalAssetId || slide.settings.visualAssetId || slide.settings.importAssetId || `carousel-native:${draft.id}:${slide.id}`;
    const ref = `carousel-resize:${draft.id}:${slide.id}:${width}x${height}:${Date.now()}`;
    await saveCarouselVisualAsset(ref, blob, { sourceType: 'carousel-resize-variant', originalAssetRef: original, transform, target: { width, height } });
    slide.settings.resizeOriginalAssetId = original; slide.settings.resizeOriginalSourceType ||= slide.settings.sourceType || 'native-template'; slide.settings.visualAssetId = ref; slide.settings.aiVisual = await visualUrlForAsset(await loadCarouselVisualAsset(ref), ref); slide.settings.sourceType = 'ai-artwork';
    slide.settings.resizeVariant = { assetRef: ref, preset: resizeSlidePreset.value, transform, createdAt: new Date().toISOString() };
    return ref;
}
resizeSlideButton.onclick = async () => {
  const [width, height] = resizeSlidePreset.value.split('x').map(Number); resizeSlideButton.disabled = true;
  try { await resizeCarouselArtworkSlide(active(), width, height); await persist(); render(); q('carousel-ai-status').textContent = `Saved a ${width} × ${height} slide variant. The original asset remains available.`; }
  catch (error) { q('carousel-ai-status').textContent = error.message || 'Slide resize failed. The original is unchanged.'; }
  finally { resizeSlideButton.disabled = false; }
};
resizeCarouselButton.onclick = async () => {
  const [width, height] = resizeSlidePreset.value.split('x').map(Number); resizeCarouselButton.disabled = true;
  try { for (const slide of draft.slides) await resizeCarouselArtworkSlide(slide, width, height); draft.resizeVariant = { name: `${width} × ${height}`, preset: resizeSlidePreset.value, createdAt: new Date().toISOString() }; await persist(); render(); q('carousel-ai-status').textContent = `Saved ${width} × ${height} variants for all slides. Original assets remain available.`; }
  catch (error) { q('carousel-ai-status').textContent = error.message || 'Carousel resize stopped; original assets are unchanged.'; }
  finally { resizeCarouselButton.disabled = false; }
};
async function exportSlide(index) { const previous = selected; selected = index; render(); await new Promise(resolve => requestAnimationFrame(resolve)); await downloadPng(q('carousel-preview').firstElementChild, 'carousel', `${carouselFileBase()}-slide-${String(index + 1).padStart(2, '0')}.png`); selected = previous; render(); }
q('carousel-download-current').onclick = () => exportSlide(selected);
q('carousel-download-all').onclick = async () => { q('carousel-download-all').disabled = true; try { for (let index = 0; index < draft.slides.length; index += 1) await exportSlide(index); } finally { q('carousel-download-all').disabled = false; } };
q('carousel-send-publishing').onclick = async () => {
  const button = q('carousel-send-publishing');
  if (button.disabled) return;
  if (draft.studioProject && draft.studioProject.status !== 'ready') { q('carousel-ai-status').textContent = 'Finish or retry every slide before sending this carousel to Publishing.'; return; }
  button.disabled = true;
  const carouselPublishingOperation = showProcessing({ title: 'Preparing carousel for Publishing…', message: 'Serializing your current slides in order.' });
  try {
    console.info('[CAROUSEL PUBLISH] 1. clicked');
    const source = normalizeCarousel(draft);
    console.info('[CAROUSEL PUBLISH] 2. preparing slides');
    const result = await generateCarouselDesign(draft);
    result.slides.forEach((slide, index) => console.info(`[CAROUSEL PUBLISH] ${index + 3}. slide ${index + 1} complete`));
    const resultRef = `carousel-builder:${source.id}`;
    await saveCalendarAsset(resultRef, result);
    console.info('[CAROUSEL PUBLISH] handoff stored');
    await handoffToPublishing({ resultRef, headline: source.title || source.slides[0]?.headline || 'Carousel', supportingCopy: source.description, cta: source.slides.at(-1)?.cta || '', carousel: source, contentFormat: 'carousel' });
    console.info('[CAROUSEL PUBLISH] opening Publishing');
  } catch (error) {
    console.error('[CAROUSEL PUBLISH] failed', error);
    q('carousel-ai-status').textContent = `Could not prepare the carousel for Publishing. Your carousel has not been changed.${error?.message ? ` ${error.message}` : ''}`;
  } finally {
    hideProcessing(carouselPublishingOperation);
    button.disabled = false;
  }
};
document.addEventListener('carousel:builder-draft-commit', event => { const next = event.detail?.draft; if (!next) return; draft = normalizeCarousel(next); selected = event.detail.slideIndex; persist(); });

document.addEventListener('carousel:builder-slide-preview', event => { const index = event.detail?.slideIndex; if (!Number.isInteger(index) || index < 0 || index >= draft.slides.length) return; event.detail.resolve?.({ draft: normalizeCarousel(draft), preview: createCarouselSlide(draft, index) }); });
document.addEventListener('carousel:builder-slide-saved', event => { const { draft: saved, slideIndex, preview: edited } = event.detail || {}; if (!saved || !edited?.outerHTML) return; draft = normalizeCarousel(saved); const slide = draft.slides[slideIndex]; if (!slide) return; slide.settings = { ...(slide.settings || {}), editedHtml: edited.outerHTML }; selected = slideIndex; builder.hidden = false; generator.hidden = true; standardPreview.hidden = true; document.querySelectorAll('[data-content-type]').forEach(item => item.classList.toggle('active', item.dataset.contentType === 'carousel')); render(); console.info(`[CAROUSEL EDIT] returned to builder with slide ${slideIndex + 1}`); document.dispatchEvent(new Event('navigate:create')); });
document.querySelectorAll('[data-content-type]').forEach(button => button.onclick = () => { const carousel = button.dataset.contentType === 'carousel'; builder.hidden = !carousel; generator.hidden = carousel; standardPreview.hidden = carousel; document.querySelectorAll('[data-content-type]').forEach(item => item.classList.toggle('active', item === button)); if (carousel) render(); });
document.addEventListener('ai-designer:carousel-plan', async event => { const plan = event.detail?.plan; if (!plan) return; const fullArtwork = plan.textMode === 'full_ai'; draft = normalizeCarousel({ ...createCarouselDraft(), title: plan.headline, description: plan.body, designPrompt: plan.designPrompt || '', brandContext: plan.brandContext || null, designMode: fullArtwork ? 'full-ai-artwork' : 'native', slides: plan.slides.map((slide, order) => ({ type: slide.role, headline: slide.headline, body: slide.body, cta: slide.cta, order })) }); selected = 0; document.querySelector('[data-content-type="carousel"]')?.click(); if(plan.designPrompt !== undefined)q('carousel-ai-direction').value=plan.designPrompt; if (!fullArtwork) { render(); persist(); q('carousel-ai-status').textContent = 'AI Designer content is ready to edit.'; return; } const status = q('carousel-ai-status'); const operation = showProcessing({ title: 'Generating AI carousel artwork…', message: 'Creating each slide with the shared brand-aware image engine.' }); try { const project = await generateCarouselStudio({ source: 'manual', sourceIdentity: draft.id, topic: plan.headline, supportingCopy: plan.body, slideCount: plan.slides.length, goal: 'educate', designMode: 'full-ai-artwork', designPrompt: plan.designPrompt || '', brandContext: plan.brandContext || activeBrandContext(), carouselBlueprint: { title: plan.headline, description: plan.body || '', slides: plan.slides.map(slide => ({ role: slide.role, headline: slide.headline, body: slide.body, cta: slide.cta, visualIntent: slide.visualDirection || plan.visualDirection || plan.designIntent || '' })) } }, { onProgress: message => { status.textContent = message.message; } }); draft = studioProjectToDraft(project); await hydrateCarouselVisuals(draft); render(); status.textContent = project.status === 'ready' ? 'AI Designer carousel artwork is ready.' : `${project.slides.filter(slide => slide.visualStatus === 'ready').length}/${project.slides.length} AI artwork slides are ready. Retry failed slides from the editor.`; } catch (error) { render(); status.textContent = `AI artwork generation failed. Your planned carousel content is still available to edit. ${error.message || ''}`; } finally { hideProcessing(operation); } });
render();
renderSavedCarousels();

q('carousel-create-reel').onclick=()=>{if(draft.studioProject&&draft.studioProject.status!=='ready'){q('carousel-ai-status').textContent='Finish or retry every slide before creating a Reel.';return;}const previews=draft.slides.map((_,index)=>createCarouselSlide(draft,index));document.dispatchEvent(new CustomEvent('reel:use-rendered-designs',{detail:{title:draft.title||'Carousel Reel',previews}}));};

addEventListener('beforeunload', () => carouselVisualUrls.forEach(url => { if (url.startsWith('blob:')) URL.revokeObjectURL(url); }));

setupInstructionEditor(q('carousel-ai-direction'));
