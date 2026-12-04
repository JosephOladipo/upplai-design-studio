import { PLATFORM_FORMATS, ADAPTATION_METHODS, customPlatformFormat, compatibleVariantGroups, estimateAiRequests, variantIdentity, recommendBackground } from './platform-adaptation.mjs';
import { analyzeImageBackground, imageDimensions, initialResizeTransform, renderResizedImage } from './media-resize.mjs';
import { saveMediaVariant, loadMediaVariant } from './calendar-assets.js';
import { mountResizeEditor } from './resize-editor.mjs';

const readable = method => method === ADAPTATION_METHODS.aiCanvas ? 'AI Canvas Adaptation' : method === ADAPTATION_METHODS.aiRedesign ? 'AI Full Redesign' : 'Native Smart Reframe';
const asBlob = async dataUrl => (await fetch(dataUrl)).blob();

// Shared, host-agnostic workspace. Hosts own their source selection and
// publishing/reel handoff; this module owns no localStorage metadata.
export async function mountSmartAdaptationWorkspace(host, options = {}) {
  const source = options.source;
  if (!(source instanceof Blob) || !source.size || !source.type.startsWith('image/')) throw new Error('Choose an image artwork before opening Smart Resize.');
  const formats = [...(options.formats || PLATFORM_FORMATS)], sourceId = options.sourceId || 'smart-adaptation-source', sourceRevision = options.sourceRevision || 'v1';
  const sourceInfo = await imageDimensions(source); let selected = new Set(options.selectedFormatIds || formats.map(value => value.id)); let globalMethod = ADAPTATION_METHODS.native;
  const methods = new Map(), variants = new Map(), analysis = await analyzeImageBackground(source);
  let previewUrl = URL.createObjectURL(source), currentEditor = null, preparing = false;
  host.hidden = false; host.replaceChildren();
  const root = document.createElement('section'); root.className = 'smart-adaptation-workspace';
  root.innerHTML = `<header><div><h2>Smart Platform Adaptation</h2><p class="hint">${sourceInfo.width} × ${sourceInfo.height} original · Native preparation makes zero AI requests.</p></div><button type="button" data-action="close">Close</button></header><div class="smart-adaptation-layout"><aside class="smart-adaptation-source"><img alt="Original artwork"><p class="smart-adaptation-recommendation hint"></p><label>Global method<select data-role="method"><option value="native">Native Smart Reframe</option><option value="ai-canvas">AI Canvas Adaptation</option><option value="ai-redesign">AI Full Redesign</option></select></label><label>AI quality<select data-role="quality"><option value="draft">Draft</option><option value="standard" selected>Standard</option><option value="premium">Premium</option></select></label><label>AI instructions<textarea data-role="instructions" maxlength="1200" placeholder="Optional composition direction"></textarea></label><div class="smart-adaptation-actions"><button type="button" data-action="all">Select all</button><button type="button" data-action="none">Deselect all</button></div></aside><section class="smart-adaptation-targets"><div class="smart-adaptation-summary" aria-live="polite"></div><div class="smart-adaptation-target-list"></div><div class="smart-adaptation-actions"><button type="button" data-action="prepare">Prepare selected</button><button type="button" data-action="approve">Approve validated</button><button type="button" data-action="publish">Send approved to Publishing</button><button type="button" data-action="reels">Send approved vertical variants to Reel Builder</button></div><p class="smart-adaptation-status hint" aria-live="polite"></p></section></div><section class="smart-adaptation-editor" hidden></section>`;
  host.append(root); const original = root.querySelector('img'); original.src = previewUrl;
  const list = root.querySelector('.smart-adaptation-target-list'), summary = root.querySelector('.smart-adaptation-summary'), status = root.querySelector('.smart-adaptation-status'), editorHost = root.querySelector('.smart-adaptation-editor');
  const selectedFormats = () => formats.filter(format => selected.has(format.id));
  const methodFor = format => methods.get(format.id) || globalMethod;
  const recommendation = recommendBackground(analysis); root.querySelector('.smart-adaptation-recommendation').textContent = `Recommended: ${recommendation.reason}`;
  function render() {
    const active = selectedFormats(), aiTargets = active.filter(format => methodFor(format) !== ADAPTATION_METHODS.native);
    const reusable = active.filter(format => variants.get(format.id)?.status === 'approved' || variants.get(format.id)?.status === 'ready').length;
    const aiRequests = new Set(aiTargets.map(format => `${methodFor(format)}:${format.width}x${format.height}`)).size;
    summary.textContent = `${active.length} platforms · ${compatibleVariantGroups(active, { method: globalMethod }).length} unique target variants · ${aiRequests} new AI request${aiRequests === 1 ? '' : 's'} · ${reusable} reusable/ready`;
    list.replaceChildren(...formats.map(format => { const state = variants.get(format.id), card = document.createElement('article'); card.className = `smart-adaptation-target ${selected.has(format.id) ? 'selected' : ''}`; card.innerHTML = `<label><input type="checkbox" ${selected.has(format.id) ? 'checked' : ''}> <strong>${format.label}</strong><small>${format.width} × ${format.height} · ${format.category}</small></label><label>Method<select><option value="native">Native</option><option value="ai-canvas">AI Canvas</option><option value="ai-redesign">AI Redesign</option></select></label><small>${state?.status === 'approved' ? 'Approved' : state?.status === 'ready' ? 'Ready for review' : state?.status === 'processing' ? 'Preparing…' : state?.error || 'Not prepared'}</small><div><button type="button" data-action="frame" ${state?.method === 'native' ? '' : 'disabled'}>Frame</button><button type="button" data-action="approve" ${state?.status === 'ready' ? '' : 'disabled'}>Approve</button></div>`;
      const [check, method] = [card.querySelector('input'), card.querySelector('select')]; method.value = methodFor(format); check.onchange = () => { check.checked ? selected.add(format.id) : selected.delete(format.id); render(); }; method.onchange = () => { methods.set(format.id, method.value); render(); };
      card.querySelector('[data-action="approve"]').onclick = () => { const item = variants.get(format.id); if (item) { item.status = 'approved'; item.approvedAt = new Date().toISOString(); options.onVariant?.(format, item); render(); } };
      card.querySelector('[data-action="frame"]').onclick = () => openEditor(format);
      return card;
    }));
  }
  async function saveNative(format, transform = null) {
    const base = transform || { ...initialResizeTransform(sourceInfo, format, 'fit'), background: recommendation };
    const identity = variantIdentity({ sourceId, sourceRevision, target: format, method: ADAPTATION_METHODS.native, transform: base, background: base.background }); const cached = await loadMediaVariant(identity);
    const blob = cached?.blob || await renderResizedImage(source, base); if (!cached) await saveMediaVariant(identity, { originalAssetRef: sourceId, blob, transform: base, preset: format.id, platform: format.platform, sourceRevision, adaptationMethod: ADAPTATION_METHODS.native, background: base.background });
    return { assetRef: identity, blob, transform: base, method: ADAPTATION_METHODS.native, width: format.width, height: format.height, status: 'ready', reusable: Boolean(cached) };
  }
  async function saveAi(format, method) {
    const identity = variantIdentity({ sourceId, sourceRevision, target: format, method, transform: { mode: 'ai' }, background: { mode: 'none' } }); const cached = await loadMediaVariant(identity);
    if (cached?.blob) return { assetRef: identity, blob: cached.blob, transform: cached.transform, method, width: format.width, height: format.height, status: 'ready', reusable: true };
    const form = new FormData(); form.append('image', source, 'approved-artwork.png'); form.append('target', JSON.stringify(format)); form.append('method', method); form.append('quality', root.querySelector('[data-role="quality"]').value); form.append('instruction', root.querySelector('[data-role="instructions"]').value); form.append('copy', JSON.stringify(options.copy || {})); form.append('brand', JSON.stringify(options.brand || {}));
    const response = await fetch('/api/adaptation/ai', { method: 'POST', body: form }); const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'AI adaptation failed.');
    const raw = await asBlob(data.image); const rawSize = await imageDimensions(raw); const transform = { ...initialResizeTransform(rawSize, format, 'fit'), background: { mode: 'none' } }; // Re-encode even exact mock/SVG outputs so Publishing only receives inspected PNG bytes.
    const blob = await renderResizedImage(raw, transform, { type: 'image/png' });
    await saveMediaVariant(identity, { originalAssetRef: sourceId, blob, transform, preset: format.id, platform: format.platform, sourceRevision, adaptationMethod: method, background: transform.background });
    return { assetRef: identity, blob, transform, method, width: format.width, height: format.height, status: 'ready', aiRequest: true, apiDimensions: rawSize };
  }
  async function openEditor(format) { const item = variants.get(format.id) || await saveNative(format); variants.set(format.id, item); editorHost.hidden = false; currentEditor?.destroy?.(); currentEditor = await mountResizeEditor(editorHost, { blob: source, initial: item.transform, platform: format.label, onSave: async value => { const saved = await saveNative(format, value.transform); variants.set(format.id, saved); options.onVariant?.(format, saved); render(); } }); render(); }
  async function prepare() {
    if (preparing) return;
    const active = selectedFormats(); if (!active.length) throw new Error('Select one or more platforms.'); const ai = active.filter(format => methodFor(format) !== ADAPTATION_METHODS.native);
    if (ai.length) { const unique = new Set(ai.map(format => `${methodFor(format)}:${format.width}x${format.height}`)).size; status.textContent = `Awaiting AI authorization for ${unique} request${unique === 1 ? '' : 's'}…`; if (!globalThis.confirm(`This will make up to ${unique} paid AI image request${unique === 1 ? '' : 's'} for ${ai.length} selected platform target${ai.length === 1 ? '' : 's'}. Continue?`)) { status.textContent = 'AI generation was not authorized; nothing was submitted.'; return; } }
    preparing = true; root.querySelector('[data-action="prepare"]').disabled = true;
    try { for (const format of active) { const method = methodFor(format); variants.set(format.id, { status: 'processing', method }); status.textContent = method === ADAPTATION_METHODS.native ? `Preparing ${format.label} locally…` : `Preparing source artwork for ${readable(method)}…`; render(); try { if (method !== ADAPTATION_METHODS.native) status.textContent = `Submitting AI request for ${format.label}…`; const item = method === ADAPTATION_METHODS.native ? await saveNative(format) : await saveAi(format, method); if (method !== ADAPTATION_METHODS.native) status.textContent = `Validating and saving returned artwork for ${format.label}…`; variants.set(format.id, item); options.onVariant?.(format, item); } catch (error) { variants.set(format.id, { status: 'failed', method, error: error.message || 'Preparation failed.' }); status.textContent = `${format.label} failed: ${error.message || 'The request did not complete.'}`; } render(); }
      status.textContent = 'Completed. New variants await visual approval.';
    } finally { preparing = false; root.querySelector('[data-action="prepare"]').disabled = false; }
  }
  root.querySelector('[data-role="method"]').onchange = event => { globalMethod = event.target.value; render(); };
  root.querySelector('[data-action="all"]').onclick = () => { selected = new Set(formats.map(format => format.id)); render(); };
  root.querySelector('[data-action="none"]').onclick = () => { selected.clear(); render(); };
  root.querySelector('[data-action="prepare"]').onclick = () => prepare().catch(error => { status.textContent = error.message; });
  root.querySelector('[data-action="approve"]').onclick = () => { for (const [id, item] of variants.entries()) if (item.status === 'ready') { item.status = 'approved'; item.approvedAt = new Date().toISOString(); options.onVariant?.(formats.find(format => format.id === id), item); } render(); };
  root.querySelector('[data-action="publish"]').onclick = () => options.onSendToPublishing?.(Object.fromEntries([...variants.entries()].filter(([, item]) => item.status === 'approved')));
  root.querySelector('[data-action="reels"]').onclick = () => options.onSendToReels?.(Object.fromEntries([...variants.entries()].filter(([id, item]) => formats.find(format => format.id === id)?.category === 'reel' && item.status === 'approved')));
  root.querySelector('[data-action="close"]').onclick = () => { currentEditor?.destroy?.(); URL.revokeObjectURL(previewUrl); host.hidden = true; host.replaceChildren(); };
  render();
  return { variants, destroy: () => { currentEditor?.destroy?.(); URL.revokeObjectURL(previewUrl); host.replaceChildren(); host.hidden = true; } };
}
