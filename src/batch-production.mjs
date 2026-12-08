// Batch orchestration is intentionally provider-agnostic. Browser UI supplies
// the existing caption, resize, asset and publishing adapters; this module only
// owns stable IDs, reuse, failure isolation and resumable state.
export const BATCH_STORAGE_KEY = 'upplai-design-studio:publishing-batches:v1';
const now = () => new Date().toISOString();
const keyFor = (postId, platform) => `${postId}:${platform}`;
const validPlatforms = new Set(['instagram', 'facebook', 'linkedin', 'x', 'tiktok']);
const clone = value => JSON.parse(JSON.stringify(value));

export function createBatch(rows, selectedIds, { platforms = [], platformMode = 'batch' } = {}) {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || []);
  const targets = [...new Set(platforms.filter(platform => validPlatforms.has(platform)))];
  const items = rows.filter(row => selected.has(row.id)).map(row => { const saved = Array.isArray(row.publishing?.platforms) ? row.publishing.platforms.filter(platform => validPlatforms.has(platform)) : []; return { postId: row.id, version: row.inputFingerprint || '', headline: row.headline || '', platforms: platformMode === 'existing' && saved.length ? saved : targets, state: 'not-prepared', captions: {}, variants: {}, errors: [], published: {}, schedule: row.publishing?.schedule || null }; });
  return { id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, version: 1, createdAt: now(), updatedAt: now(), platformMode, platforms: targets, itemIds: items.map(item => item.postId), items, cancelled: false };
}

export function loadBatches(storage = globalThis.localStorage) { try { const value = JSON.parse(storage.getItem(BATCH_STORAGE_KEY) || 'null'); return Array.isArray(value?.batches) ? value.batches : []; } catch { return []; } }
export function saveBatch(batch, storage = globalThis.localStorage) { const batches = loadBatches(storage).filter(value => value.id !== batch.id); const next = { ...batch, updatedAt: now() }; storage.setItem(BATCH_STORAGE_KEY, JSON.stringify({ version: 1, batches: [...batches, next].slice(-20) })); return next; }

function setItem(batch, postId, update) { return { ...batch, items: batch.items.map(item => item.postId === postId ? { ...item, ...update } : item) }; }
function itemReady(item) { return item.platforms.length > 0 && item.errors.length === 0 && item.platforms.every(platform => item.captions[platform]?.state === 'ready' && Boolean(item.captions[platform]?.text?.trim()) && item.variants[platform]?.state === 'ready'); }
export function batchSummary(batch) { const items = batch.items || []; return { total: items.length, ready: items.filter(item => itemReady(item)).length, needsAttention: items.filter(item => item.state === 'needs-attention').length, published: items.filter(item => item.state === 'published' || item.state === 'scheduled').length, partial: items.filter(item => item.state === 'partially-published').length }; }

async function pooled(values, limit, work) { const results = []; let cursor = 0; const worker = async () => { while (cursor < values.length) { const value = values[cursor++]; results.push(await work(value)); } }; await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, values.length)) }, worker)); return results; }

export async function prepareBatch(batch, rows, adapters, { regenerate = false, concurrency = 2, onProgress = () => {} } = {}) {
  const byId = new Map(rows.map(row => [row.id, row])); let next = clone(batch);
  await pooled(next.items, concurrency, async item => {
    if (next.cancelled) return;
    const row = byId.get(item.postId);
    if (!row || row.inputFingerprint !== item.version) { next = setItem(next, item.postId, { state: 'needs-attention', errors: ['The post changed or is no longer available.'], captions: {}, variants: {} }); onProgress(next); return; }
    let current = { ...item, state: 'preparing', errors: [] };
    next = setItem(next, item.postId, current); onProgress(next);
    for (const platform of current.platforms) {
      try {
        // Repository captions win over transient batch state.  A `ready`
        // marker alone is never a caption: it must carry real text.
        const stored = !regenerate && await adapters.resolveCaption?.(row, platform, current);
        const reusable = current.captions[platform];
        const candidate = stored?.text ? { state: 'ready', ...stored, reused: true } : !regenerate && reusable?.state === 'ready' && String(reusable.text || '').trim() ? { ...reusable, reused: true } : { state: 'ready', ...(await adapters.generateCaption(row, platform)) };
        if (!String(candidate.text || '').trim()) throw new Error('Caption generation returned no usable caption.');
        const caption = candidate;
        current.captions = { ...current.captions, [platform]: caption };
      } catch (error) { current.errors = [...current.errors, `${platform}: ${error.message || 'Caption generation failed.'}`]; current.captions = { ...current.captions, [platform]: { state: 'failed' } }; }
      try {
        const variant = !regenerate && current.variants[platform]?.state === 'ready' ? { ...current.variants[platform], reused: true } : !regenerate && await adapters.hasVariant?.(row, platform) ? { state: 'ready', reused: true } : { state: 'ready', ...(await adapters.prepareVariant(row, platform)) };
        current.variants = { ...current.variants, [platform]: variant };
      } catch (error) { current.errors = [...current.errors, `${platform}: ${error.message || 'Platform resize failed.'}`]; current.variants = { ...current.variants, [platform]: { state: 'failed' } }; }
    }
    if (!current.errors.length && adapters.validate) { try { await adapters.validate(row, current); } catch (error) { current.errors = [error.message || 'Validation failed.']; } }
    current.state = itemReady(current) ? 'ready' : 'needs-attention'; next = setItem(next, item.postId, current); onProgress(next);
  });
  return { ...next, updatedAt: now() };
}

export async function publishReadyBatch(batch, rows, adapters, { onProgress = () => {} } = {}) {
  const byId = new Map(rows.map(row => [row.id, row])); let next = clone(batch);
  for (const item of next.items.filter(item => (item.state === 'ready' || item.state === 'partially-published' || item.state === 'needs-attention') && itemReady(item))) {
    const row = byId.get(item.postId); if (!row || row.inputFingerprint !== item.version) continue;
    let current = { ...item, state: 'publishing' }; next = setItem(next, item.postId, current); onProgress(next);
    const targets = current.destinations?.length ? current.destinations : current.platforms.map(platform => ({id:platform,platform}));
    for (const destination of targets) {
      const {id,platform}=destination;
      if (current.published[id]?.version === item.version && current.published[id]?.success) continue;
      try { current.published = { ...current.published, [id]: { success: true, version: item.version, ...(await adapters.publish(row, platform, current, destination)) } }; }
      catch (error) { current.published = { ...current.published, [id]: { success: false, version: item.version, error: error.message || 'Publish failed.' } }; }
      next = setItem(next, item.postId, current); onProgress(next);
      next = setItem(next, item.postId, current); onProgress(next);
    }
    const outcomes = targets.map(target => current.published[target.id]); current.state = outcomes.every(outcome => outcome.success) ? outcomes.every(outcome => outcome.scheduled) ? 'scheduled' : 'published' : outcomes.some(outcome => outcome.success) ? 'partially-published' : 'needs-attention'; next = setItem(next, item.postId, current); onProgress(next);
  }
  return { ...next, updatedAt: now() };
}

export function calendarSchedule(batch, rows) { const byId = new Map(rows.map(row => [row.id, row])); return batch.items.map(item => ({ postId: item.postId, schedule: item.schedule || byId.get(item.postId)?.publishing?.schedule || null })); }
