// Durable, provider-agnostic state for Batch Reel Studio.  Audio is always a
// reference to an Audio Library asset; variants never copy or mutate the file.
export const BATCH_REEL_STORAGE_KEY = 'upplai-batch-reels:v1';
const stamp = () => new Date().toISOString();
const uid = prefix => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const clone = value => JSON.parse(JSON.stringify(value));
const number = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;

export function normalizeAudioSettings(value = {}) {
  return { startOffset: number(value.startOffset ?? value.offset, 0, 86400, 0), duration: number(value.duration, 0, 86400, 0), volume: number(value.volume, 0, 1, 1), fadeIn: number(value.fadeIn, 0, 30, 0), fadeOut: number(value.fadeOut, 0, 30, 0), loop: Boolean(value.loop), trimEnd: number(value.trimEnd, 0, 86400, 0) };
}
export function noAudio() { return { kind: 'none', assetId: '', settings: normalizeAudioSettings() }; }
export function unassignedAudio() { return { kind: 'unassigned', assetId: '', settings: normalizeAudioSettings() }; }
export function audioAssignment(assetId, settings = {}) { return assetId ? { kind: 'asset', assetId: String(assetId), settings: normalizeAudioSettings(settings) } : noAudio(); }
export function normalizeAssignment(value) {
  if (value?.kind === 'none') return noAudio();
  if (value?.kind === 'asset' && value.assetId) return audioAssignment(value.assetId, value.settings);
  return unassignedAudio();
}
export function createReelVariant(source, value = {}) {
  const sourceDesignId = String(value.sourceDesignId || source?.id || '');
  if (!sourceDesignId) throw new Error('A stable source design ID is required.');
  return { id: value.id || uid('reel-variant'), sourceDesignId, sourcePostId: String(value.sourcePostId || source?.postId || source?.calendarId || sourceDesignId), captionIdentity: String(value.captionIdentity || `calendar:${value.sourcePostId || source?.postId || source?.calendarId || sourceDesignId}`), captionVersion: String(value.captionVersion || source?.inputFingerprint || ''), sourceName: String(value.sourceName || source?.name || source?.headline || 'Untitled design'), sourceThumbnail: String(value.sourceThumbnail || source?.thumbnail || source?.imageRef || ''), sourceResultRef: String(value.sourceResultRef || source?.resultRef || ''), sourceAssetRef: String(value.sourceAssetRef || source?.sourceAssetRef || ''), approvedVerticalRef: String(value.approvedVerticalRef || source?.approvedVerticalRef || ''), sourceCaption: String(value.sourceCaption || source?.caption || ''), sourceDate: String(value.sourceDate || source?.date || ''), folderId: String(value.folderId || source?.folderId || ''), motionStyle: String(value.motionStyle || 'default'), duration: number(value.duration, 2, 3600, 8), audio: normalizeAssignment(value.audio), render: value.render || { state: 'not-rendered', snapshot: null, outputRef: '', error: '' }, approved: Boolean(value.approved), createdAt: value.createdAt || stamp(), updatedAt: stamp() };
}
export function createBatchReelProject(designs = [], value = {}) {
  const variants = Array.isArray(value.variants) ? value.variants.map(variant => createReelVariant({ id: variant.sourceDesignId }, variant)) : designs.map(design => createReelVariant(design));
  return { id: value.id || uid('batch-reel'), version: 1, title: String(value.title || 'Batch Reels'), batchDefaultAudio: normalizeAssignment(value.batchDefaultAudio), variants, library: Array.isArray(value.library) ? value.library : [], createdAt: value.createdAt || stamp(), updatedAt: stamp() };
}
export function addReelVariants(project, designs = []) {
  const existing = new Set(project.variants.map(variant => variant.sourceDesignId));
  const additions = designs.filter(design => design?.id && !existing.has(String(design.id))).map(design => createReelVariant(design));
  return { ...project, variants: [...project.variants, ...additions], updatedAt: stamp() };
}
export function effectiveAudio(project, variant) {
  const own = normalizeAssignment(variant?.audio);
  // An explicit no-audio choice intentionally defeats the batch default.
  return own.kind === 'unassigned' ? normalizeAssignment(project.batchDefaultAudio) : own;
}
function update(project, ids, transform) {
  const wanted = new Set(ids || []); const variants = project.variants.map(v => wanted.has(v.id) ? { ...transform(clone(v)), updatedAt: stamp() } : v);
  return { ...project, variants, updatedAt: stamp() };
}
export function assignAudio(project, variantIds, assetId, { onlyUnassigned = false, settings = {} } = {}) {
  return update(project, variantIds, variant => onlyUnassigned && variant.audio.kind !== 'unassigned' ? variant : { ...variant, audio: audioAssignment(assetId, settings), render: { ...variant.render, state: 'stale' } });
}
export function removeAudio(project, variantIds) { return update(project, variantIds, v => ({ ...v, audio: noAudio(), render: { ...v.render, state: 'stale' } })); }
export function clearAssignments(project) { return { ...project, batchDefaultAudio: unassignedAudio(), variants: project.variants.map(v => ({ ...v, audio: unassignedAudio(), render: { ...v.render, state: 'stale' } })), updatedAt: stamp() }; }
export function setAudioSettings(project, variantIds, settings) { return update(project, variantIds, v => ({ ...v, audio: { ...normalizeAssignment(v.audio), settings: normalizeAudioSettings({ ...v.audio?.settings, ...settings }) }, render: { ...v.render, state: 'stale' } })); }
export function setReelSettings(project, variantIds, settings = {}) { return update(project, variantIds, variant => ({ ...variant, duration: number(settings.duration ?? variant.duration, 2, 3600, variant.duration), motionStyle: String(settings.motionStyle || variant.motionStyle || 'default'), render: { ...variant.render, state: 'stale' } })); }
export function setBatchDefaultAudio(project, assetId, settings = {}) { return { ...project, batchDefaultAudio: audioAssignment(assetId, settings), updatedAt: stamp() }; }
export function rotateAudio(project, variantIds, assetIds) { const ids = [...new Set(assetIds || [])].filter(Boolean); if (!ids.length) return project; let index = 0; return update(project, variantIds, v => ({ ...v, audio: audioAssignment(ids[index++ % ids.length], v.audio?.settings), render: { ...v.render, state: 'stale' } })); }
export function shuffleAudio(project, variantIds, assetIds, random = Math.random) { const shuffled = [...new Set(assetIds || [])].filter(Boolean); for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; } return rotateAudio(project, variantIds, shuffled); }
export function duplicateVariant(project, variantId, changes = {}) { const source = project.variants.find(v => v.id === variantId); if (!source) throw new Error('Reel variant not found.'); const duplicate = createReelVariant({ id: source.sourceDesignId }, { ...clone(source), ...changes, id: '', render: { state: 'not-rendered', snapshot: null, outputRef: '', error: '' } }); return { ...project, variants: [...project.variants, duplicate], updatedAt: stamp() }; }
export function selectVariants(project, { ids, folderId, unassigned, audioAssetId } = {}) { const wanted = ids ? new Set(ids) : null; return project.variants.filter(v => (!wanted || wanted.has(v.id)) && (!folderId || v.folderId === folderId) && (!unassigned || v.audio.kind === 'unassigned') && (!audioAssetId || effectiveAudio(project, v).assetId === audioAssetId)); }
export function audioUsage(project) { const usage = {}; for (const variant of project.variants) { const id = effectiveAudio(project, variant).assetId; if (id) usage[id] = (usage[id] || 0) + 1; } return usage; }
export function queueRender(project, variantId) { const variant = project.variants.find(v => v.id === variantId); if (!variant) throw new Error('Reel variant not found.'); const snapshot = { variantId: variant.id, sourceDesignId: variant.sourceDesignId, audio: effectiveAudio(project, variant), motionStyle: variant.motionStyle, duration: variant.duration, queuedAt: stamp() }; return update(project, [variantId], v => ({ ...v, render: { ...v.render, state: 'queued', error: '', snapshot } })); }
export function completeRender(project, variantId, output) { const metadata = typeof output === 'string' ? { outputRef: output } : (output || {}); return update(project, [variantId], v => ({ ...v, render: { ...v.render, ...metadata, state: 'completed', outputRef: String(metadata.outputRef || ''), error: '' } })); }
export function failRender(project, variantId, error) { return update(project, [variantId], v => ({ ...v, render: { ...v.render, state: 'failed', error: String(error || 'Render failed.') } })); }
export function setApproval(project, variantIds, approved = true) { return update(project, variantIds, variant => ({ ...variant, approved: Boolean(approved) })); }
export async function renderQueued(project, render, hasAsset = async () => true) { let next = project; for (const variant of project.variants.filter(v => v.render?.state === 'queued')) { const audio = variant.render.snapshot?.audio; if (audio?.kind === 'asset' && !(await hasAsset(audio.assetId))) { next = failRender(next, variant.id, 'Assigned audio is unavailable. Upload or select the track again.'); continue; } try { next = completeRender(next, variant.id, await render(clone(variant.render.snapshot))); } catch (error) { next = failRender(next, variant.id, error?.message); } } return next; }
export function loadBatchReel(storage = globalThis.localStorage) { try { const saved = JSON.parse(storage.getItem(BATCH_REEL_STORAGE_KEY) || 'null'); return saved?.variants ? createBatchReelProject([], saved) : null; } catch { return null; } }
export function saveBatchReel(project, storage = globalThis.localStorage) { const next = { ...project, updatedAt: stamp() }; storage.setItem(BATCH_REEL_STORAGE_KEY, JSON.stringify(next)); return next; }
