// Small browser-only store for Calendar review assets. Calendar metadata stays in localStorage.
import { saveMediaManifest, listMediaManifests } from './media-repository.js';
import { syncMediaBlob, retrieveCloudMedia } from './media-sync.js';
const DB_NAME = 'upplai-design-studio-assets';
const STORE_NAME = 'calendar-results';
const VERSION = 2;

function openDatabase(factory = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!factory) { reject(new Error('Persistent review storage is unavailable in this browser.')); return; }
    const request = factory.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      if (!request.result.objectStoreNames.contains('media-manifest')) request.result.createObjectStore('media-manifest', { keyPath: 'id' });
      if (!request.result.objectStoreNames.contains('media-sync-queue')) request.result.createObjectStore('media-sync-queue', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open review storage.'));
  });
}

async function transact(mode, work) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = work(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || new Error('Asset storage transaction aborted.'));
      request.onerror = () => reject(request.error || new Error('Review asset storage failed.'));
    });
  } finally { database.close(); }
}

export function calendarResultRef(rowId) { return `calendar-result:${rowId}`; }

export async function saveCalendarAsset(resultRef, result) {
  if (!resultRef) throw new Error('Generated result is unavailable for review storage.');
  const multi = result?.type === 'carousel' || result?.type === 'multi-page';
  if (!multi && !result?.preview?.outerHTML) throw new Error('Generated preview is unavailable for review storage.');
  if (multi && !Array.isArray(result.slides)) throw new Error('Generated multi-page result is unavailable for review storage.');
  // The editable DOM is the canonical source, but a serialized DOM can contain
  // short-lived blob URLs. Keep a rendered PNG beside it so previously created
  // designs remain reviewable after a reload.
  const updatedAt = new Date().toISOString(), revision = `${resultRef}:v:${updatedAt}`;
  const asset = multi ? { id: resultRef, type: result.type, width: result.width, height: result.height, style: result.style || '', slides: result.slides.map((slide,index) => ({ slideId: slide.slideId, order: slide.order, type: slide.type, html: slide.preview?.outerHTML || '', fallbackBlob: slide.fallbackBlob instanceof Blob ? slide.fallbackBlob : null, mediaRef: slide.fallbackBlob instanceof Blob ? `${revision}:slide:${index}` : '', width: slide.width, height: slide.height })), updatedAt } : { id: resultRef, type: 'single-image', html: result.preview.outerHTML, fallbackBlob: result.fallbackBlob instanceof Blob ? result.fallbackBlob : null, mediaRef: result.fallbackBlob instanceof Blob ? revision : '', width: Number(result.preview.dataset?.canvasWidth) || 1080, height: Number(result.preview.dataset?.canvasHeight) || 1350, style: result.style || '', updatedAt };
  if (multi && asset.slides.some(slide => !slide.html)) throw new Error('Generated page is unavailable for review storage.');
  await transact('readwrite', store => store.put(asset));
  if (asset.fallbackBlob) { await saveMediaManifest({ id:asset.mediaRef, blob:asset.fallbackBlob, kind:'image', sourceRef:resultRef, versionOf:resultRef, mimeType:asset.fallbackBlob.type }); void syncMediaBlob({ mediaId:asset.mediaRef, blob:asset.fallbackBlob, contentType:'image' }); }
  for (const slide of asset.slides || []) if (slide.fallbackBlob) { await saveMediaManifest({ id:slide.mediaRef, blob:slide.fallbackBlob, kind:'carousel-slide', sourceRef:resultRef, versionOf:resultRef, mimeType:slide.fallbackBlob.type }); void syncMediaBlob({ mediaId:slide.mediaRef, blob:slide.fallbackBlob, contentType:'carousel-slide' }); }
  return asset.id;
}

export async function loadCalendarAsset(resultRef) {
  if (!resultRef) return null;
  return transact('readonly', store => store.get(resultRef));
}
// One non-destructive resolver for Calendar/Review consumers. Legacy assets
// may retain only a mediaRef, while recovered installations may retain only a
// verified Drive manifest. Keep the calendar result ID and relationships intact.
export async function resolveCalendarArtwork(resultRef) {
  const asset=await loadCalendarAsset(resultRef); if(!asset) return null;
  const hydrate=async item=>{if(!item) return item;if(item.fallbackBlob instanceof Blob&&item.fallbackBlob.size) return item;const blob=await retrieveCloudMedia(item.mediaRef||item.id||resultRef);return blob?{...item,fallbackBlob:blob,recoveredFromCloud:true}:item;};
  if(Array.isArray(asset.slides)) return {...asset,slides:await Promise.all(asset.slides.map(hydrate))};
  return hydrate(asset);
}
export async function listCalendarAssets() { return transact('readonly', store => store.getAll()); }
export async function loadStoredMediaBlob(id) {
  const asset = await loadCalendarAsset(id);
  if (!asset) return null;
  if (asset.file instanceof Blob) return asset.file;
  if (asset.blob instanceof Blob) return asset.blob;
  if (asset.fallbackBlob instanceof Blob) return asset.fallbackBlob;
  const slide = asset.slides?.find(item => item.fallbackBlob instanceof Blob); return slide?.fallbackBlob || null;
}

// Resize variants keep their generated bytes and framing metadata together in
// IndexedDB. Callers retain only variantRef in project/localStorage state.
export async function saveMediaVariant(variantRef, { originalAssetRef = '', blob, transform, preset = 'custom', platform = '', mimeType = '', sourceRevision = '', adaptationMethod = 'native', background = {}, status = 'ready' } = {}) {
  if (!variantRef || !(blob instanceof Blob) || !blob.size) throw new Error('A rendered resize variant is required.');
  await transact('readwrite', store => store.put({ id: variantRef, type: 'media-resize-variant', originalAssetRef, blob, transform, preset, platform, sourceRevision, adaptationMethod, background, status, mimeType: mimeType || blob.type, byteLength: blob.size, updatedAt: new Date().toISOString() }));
  await saveMediaManifest({ id: variantRef, blob, kind: 'variant', sourceRef: originalAssetRef, versionOf: sourceRevision, mimeType: mimeType || blob.type, metadata: { preset, platform, adaptationMethod, transform, background, status, width:transform?.target?.width || 0, height:transform?.target?.height || 0 } });
  void syncMediaBlob({ mediaId: variantRef, blob, contentType:'variant' });
  return variantRef;
}

export async function loadMediaVariant(variantRef) {
  const asset = await loadCalendarAsset(variantRef);
  if (asset?.type === 'media-resize-variant') return asset;
  // A recovered browser has metadata but not IndexedDB bytes. Resolve the
  // verified Drive original without changing its stable variant identity.
  const blob = await retrieveCloudMedia(variantRef);
  return blob ? { id:variantRef, type:'media-resize-variant', blob, mimeType:blob.type, recoveredFromCloud:true } : null;
}

export async function listMediaVariants(originalAssetRef = '') {
  const assets = await transact('readonly', store => store.getAll());
  return assets.filter(asset => asset.type === 'media-resize-variant' && (!originalAssetRef || asset.originalAssetRef === originalAssetRef));
}
// Reconstructs the workspace cards from either IndexedDB or a restored media
// manifest. It never renders or regenerates an adaptation.
export async function listRecoverableMediaVariants(originalAssetRef = '') {
  const local=await listMediaVariants(originalAssetRef), known=new Set(local.map(item=>item.id));
  const remote=(await listMediaManifests()).filter(item=>item.kind==='variant'&&item.sourceRef===originalAssetRef&&!known.has(item.id)).map(item=>({ id:item.id,type:'media-resize-variant',originalAssetRef:item.sourceRef,sourceRevision:item.versionOf||'',preset:item.metadata?.preset||'',platform:item.metadata?.platform||'',adaptationMethod:item.metadata?.adaptationMethod||'native',transform:item.metadata?.transform||{},background:item.metadata?.background||{},status:item.metadata?.status||'ready',width:Number(item.metadata?.width)||Number(item.metadata?.transform?.target?.width)||0,height:Number(item.metadata?.height)||Number(item.metadata?.transform?.target?.height)||0,mimeType:item.mimeType||'',cloud:item.cloud||null,recoveredFromManifest:true }));
  return [...local,...remote];
}

export async function removeCalendarAsset(resultRef) {
  if (!resultRef) return;
  await transact('readwrite', store => store.delete(resultRef));
}

export async function saveCarouselImportAsset(id, dataUrl, metadata = {}) {
  if (!id || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) throw new Error('Imported image data is unavailable.');
  await transact('readwrite', store => store.put({ id, type: 'carousel-import', dataUrl, ...metadata, updatedAt: new Date().toISOString() }));
  return id;
}

export async function loadCarouselImportAsset(id) {
  const asset = await loadCalendarAsset(id);
  return asset?.type === 'carousel-import' ? asset : null;
}

// Carousel AI visuals share the existing IndexedDB store. Draft metadata keeps
// only the reference, so localStorage never receives a generated image URL.
export async function saveCarouselVisualAsset(id, dataUrl, metadata = {}) {
  if (!id) throw new Error('Generated carousel visual is unavailable.');
  const blob = dataUrl instanceof Blob ? dataUrl : await imageDataUrlToBlob(dataUrl);
  if (!blob.size || !/^image\/(?:png|jpeg|webp|svg\+xml)$/i.test(blob.type)) throw new Error('Generated carousel visual has an unsupported image format.');
  await transact('readwrite', store => store.put({ id, type: 'carousel-visual', blob, mimeType: blob.type, byteLength: blob.size, ...metadata, updatedAt: new Date().toISOString() }));
  await saveMediaManifest({ id, blob, kind: 'carousel-slide', sourceRef: metadata.sourceRef || '', mimeType: blob.type, metadata }); void syncMediaBlob({ mediaId:id, blob, contentType:'carousel-slide' });
  return id;
}

export async function loadCarouselVisualAsset(id) {
  const asset = await loadCalendarAsset(id);
  return asset?.type === 'carousel-visual' ? asset : null;
}

async function imageDataUrlToBlob(dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/i.test(dataUrl)) throw new Error('Generated carousel visual is unavailable or malformed.');
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  if (!blob.size) throw new Error('Generated carousel visual has no image bytes.');
  return blob;
}

// Blob persistence shares the existing asset database; localStorage stores only its key.
export async function savePublishingMedia(file, id = 'publishing-current-media') {
  if (!file || !id) throw new Error('Publishing media is unavailable for recovery.');
  await transact('readwrite', store => store.put({ id, type: 'publishing-media', file }));
  if (file instanceof Blob && file.size) { await saveMediaManifest({ id, blob:file, kind:'media', mimeType:file.type }); void syncMediaBlob({ mediaId:id, blob:file, contentType:'media' }); }
  return id;
}

export async function saveCreativeArtwork(blob, id = `creative-artwork:${crypto.randomUUID()}`) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error('Artwork bytes are required before saving.');
  await transact('readwrite', store => store.put({ id, type:'creative-artwork', blob, mimeType:blob.type, byteLength:blob.size, createdAt:new Date().toISOString() }));
  await saveMediaManifest({ id, blob, kind:'image', mimeType:blob.type }); void syncMediaBlob({ mediaId:id, blob, contentType:'image' }); return id;
}
export async function loadCreativeArtwork(id) { const asset=await loadCalendarAsset(id); return asset?.type==='creative-artwork' ? asset.blob : retrieveCloudMedia(id); }

export async function saveReelVisualAsset(file, id = `reel-visual:${crypto.randomUUID()}`) {
  if (!(file instanceof Blob) || !file.size) throw new Error('Generated Reel visual is unavailable.');
  await transact('readwrite', store => store.put({ id, type: 'reel-visual', file })); await saveMediaManifest({ id, blob: file, kind: 'reel-visual', mimeType: file.type }); void syncMediaBlob({ mediaId:id, blob:file, contentType:'reel-visual' });
  return id;
}
export async function loadReelVisualAsset(id) { const asset = await loadCalendarAsset(id); return asset?.type === 'reel-visual' ? asset.file : retrieveCloudMedia(id); }

export async function saveReelUploadAsset(file, id = `reel-upload:${crypto.randomUUID()}`) {
  if (!(file instanceof Blob) || !file.size) throw new Error('Uploaded Reel media is unavailable.');
  const kind=file.type.startsWith('audio/') ? 'audio' : 'reel-upload'; await transact('readwrite', store => store.put({ id, type: 'reel-upload', file })); await saveMediaManifest({ id, blob: file, kind, mimeType: file.type }); void syncMediaBlob({ mediaId:id, blob:file, contentType:kind }); return id;
}
export async function loadReelUploadAsset(id) { const asset=await loadCalendarAsset(id); return asset?.type==='reel-upload'?asset.file:retrieveCloudMedia(id); }

export async function saveReelRenderAsset(file, id = `reel-render:${crypto.randomUUID()}`) {
  if (!(file instanceof Blob) || !file.size || file.type !== 'video/mp4') throw new Error('A completed MP4 video is required.');
  await transact('readwrite', store => store.put({ id, type: 'reel-render', file })); await saveMediaManifest({ id, blob: file, kind: 'reel', mimeType: file.type }); void syncMediaBlob({ mediaId:id, blob:file, contentType:'reel' }); return id;
}
export async function loadReelRenderAsset(id) { const asset = await loadCalendarAsset(id); return asset?.type === 'reel-render' ? asset.file : retrieveCloudMedia(id); }

export async function listAudioLibraryAssets() {
  const assets = await transact('readonly', store => store.getAll());
  const catalog = assets.filter(asset => asset.type === 'audio-library');
  const cataloguedRefs = new Set(catalog.map(asset => asset.assetRef));
  // Older Single Reel uploads were stored as reel-upload blobs before the
  // catalog existed. Surface those audio blobs without writing, moving, or
  // duplicating their files, so legacy work remains usable in Batch Reels.
  const legacy = assets.filter(asset => asset.type === 'reel-upload' && asset.file?.type?.startsWith('audio/') && !cataloguedRefs.has(asset.id)).map(asset => ({
    id: `audio-library:recovered:${asset.id.slice('reel-upload:'.length)}`,
    assetRef: asset.id,
    title: asset.file.name || 'Recovered audio',
    filename: asset.file.name || 'recovered-audio',
    category: 'Background Music',
    duration: 0,
    mime: asset.file.type || 'audio/mpeg',
    size: asset.file.size || 0,
    createdAt: asset.createdAt || ''
  }));
  return [...catalog, ...legacy];
}
// Commit catalog metadata separately from the binary, in one transaction.
export async function writeAudioLibraryAsset(metadata, file) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite'), store = transaction.objectStore(STORE_NAME);
      if (file) store.put({ id: metadata.assetRef, type: 'reel-upload', file });
      store.put({ ...metadata, type: 'audio-library' });
      transaction.oncomplete = resolve;
      transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error('Audio could not be saved. Check available browser storage.'));
    });
  } finally { database.close(); }
}
