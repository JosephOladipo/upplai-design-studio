// Durable media metadata layered over the existing IndexedDB asset store.
// Binary data remains in the caller's asset record; this manifest never stores
// object URLs, so it is safe to use across refreshes and browser restarts.
const DB_NAME = 'upplai-design-studio-assets';
const VERSION = 2;
const MANIFEST = 'media-manifest';
const QUEUE = 'media-sync-queue';

function database(factory = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!factory) return reject(new Error('Persistent media storage is unavailable in this browser.'));
    const request = factory.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('calendar-results')) db.createObjectStore('calendar-results', { keyPath: 'id' });
      if (!db.objectStoreNames.contains(MANIFEST)) db.createObjectStore(MANIFEST, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(QUEUE)) db.createObjectStore(QUEUE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open durable media storage.'));
  });
}

async function transaction(stores, mode, run) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const value = run(tx);
      tx.oncomplete = () => resolve(value && typeof value === 'object' && 'result' in value ? value.result : value);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Media storage transaction failed.'));
    });
  } finally { db.close(); }
}

export async function mediaChecksum(blob) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error('Media bytes are required before they can be saved.');
  if (!globalThis.crypto?.subtle) throw new Error('This browser cannot verify media checksums.');
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
}

export async function saveMediaManifest({ id, blob, kind = 'image', sourceRef = '', versionOf = '', mimeType = '', metadata = {} } = {}) {
  if (!id) throw new Error('A stable media ID is required.');
  const checksum = await mediaChecksum(blob);
  const now = new Date().toISOString();
  const record = { id, kind, sourceRef, versionOf, checksum, mimeType: mimeType || blob.type || 'application/octet-stream', byteLength: blob.size, state: 'saved-local', cloud: null, metadata, createdAt: now, updatedAt: now };
  return transaction([MANIFEST], 'readwrite', tx => { tx.objectStore(MANIFEST).put(record); return record; });
}

export async function getMediaManifest(id) { return transaction([MANIFEST], 'readonly', tx => tx.objectStore(MANIFEST).get(id)); }
export async function listMediaManifests() { return transaction([MANIFEST], 'readonly', tx => tx.objectStore(MANIFEST).getAll()); }
// Cloud recovery restores metadata only. It never invents a new asset ID or
// overwrites a newer local record, which keeps relationships and dedupe stable.
export async function mergeRecoveredMediaManifests(records = []) {
  const safe = records.filter(item => item && typeof item.id === 'string' && item.id && typeof item.checksum === 'string');
  return transaction([MANIFEST], 'readwrite', tx => {
    const store=tx.objectStore(MANIFEST); let merged=0;
    for (const record of safe) { const request=store.get(record.id); request.onsuccess=()=>{ const current=request.result; if (!current || String(current.updatedAt || '') <= String(record.updatedAt || '')) { store.put({ ...record, state:record.cloud?.fileId ? 'cloud-verified' : (record.state || 'saved-local'), recoveredAt:new Date().toISOString() }); merged += 1; } }; }
    return { result:{ received:safe.length, merged } };
  });
}
export async function findMediaByChecksum(checksum) {
  if (!checksum) return null;
  return (await listMediaManifests()).find(item => item.checksum === checksum) || null;
}

export async function enqueueMediaSync({ mediaId, connectionId, contentType = 'media' } = {}) {
  if (!mediaId || !connectionId) throw new Error('Choose a saved asset and Drive account before syncing.');
  const id = `${connectionId}:${mediaId}`;
  const item = { id, mediaId, connectionId, contentType, attempts: 0, state: 'queued', lastError: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  return transaction([QUEUE, MANIFEST], 'readwrite', tx => {
    tx.objectStore(QUEUE).put(item);
    const request = tx.objectStore(MANIFEST).get(mediaId);
    request.onsuccess = () => { if (request.result) tx.objectStore(MANIFEST).put({ ...request.result, state: 'syncing', updatedAt: item.updatedAt }); };
    return item;
  });
}

export async function completeMediaSync({ mediaId, connectionId, fileId, checksum, webViewLink = '' } = {}) {
  if (!mediaId || !connectionId || !fileId || !checksum) throw new Error('Verified Drive file details are required.');
  return transaction([QUEUE, MANIFEST], 'readwrite', tx => {
    tx.objectStore(QUEUE).delete(`${connectionId}:${mediaId}`);
    const request = tx.objectStore(MANIFEST).get(mediaId);
    request.onsuccess = () => {
      const current = request.result;
      if (!current) return;
      if (current.checksum !== checksum) { tx.abort(); return; }
      tx.objectStore(MANIFEST).put({ ...current, state: 'cloud-verified', cloud: { connectionId, fileId, checksum, webViewLink, verifiedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() });
    };
    return mediaId;
  });
}

export async function failMediaSync({ mediaId, connectionId, error } = {}) {
  const id = `${connectionId}:${mediaId}`, now = new Date().toISOString();
  return transaction([QUEUE, MANIFEST], 'readwrite', tx => {
    const queue = tx.objectStore(QUEUE), request = queue.get(id);
    request.onsuccess = () => queue.put({ ...(request.result || { id, mediaId, connectionId, contentType: 'media', createdAt: now }), attempts: (request.result?.attempts || 0) + 1, state: 'failed', lastError: String(error || 'Upload failed.'), updatedAt: now });
    const manifest = tx.objectStore(MANIFEST).get(mediaId);
    manifest.onsuccess = () => { if (manifest.result) tx.objectStore(MANIFEST).put({ ...manifest.result, state: 'failed', updatedAt: now }); };
    return id;
  });
}

export async function listSyncQueue() { return transaction([QUEUE], 'readonly', tx => tx.objectStore(QUEUE).getAll()); }
