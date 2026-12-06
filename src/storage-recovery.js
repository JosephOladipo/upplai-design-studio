import { listCalendarAssets, loadStoredMediaBlob } from './calendar-assets.js';
import { listMediaManifests, saveMediaManifest } from './media-repository.js';
import { syncMediaBlob } from './media-sync.js';

const BACKUP_KEY = 'upplai-storage-backups:v1';
const STATE_KEYS = ['upplai-design-studio:calendar:v1', 'upplai-caption-repository', 'upplai-design-studio:form:v1', 'upplai-storage-preferences:v1'];
export async function scanRecoverableMedia() {
  const [assets, manifests] = await Promise.all([listCalendarAssets(), listMediaManifests()]); const manifestIds = new Set(manifests.map(item => item.id));
  return assets.map(asset => ({ id: asset.id, type: asset.type || 'unknown', state: manifestIds.has(asset.id) ? 'registered' : (asset.file || asset.blob || asset.fallbackBlob || asset.html || asset.slides?.some(slide => slide.fallbackBlob || slide.html)) ? 'recoverable-local' : 'missing-media', relationship: asset.originalAssetRef || '' }));
}
export async function migrateRecoverableMedia({ onProgress = () => {} } = {}) {
  const records = await scanRecoverableMedia(); const candidates=records.filter(item=>item.state==='recoverable-local' || item.state==='registered'); let completed=0, synced=0, failed=0;
  for (const item of candidates) { completed += 1; const blob=await loadStoredMediaBlob(item.id); if (!blob) { failed += 1; onProgress({completed,total:candidates.length,synced,failed,item}); continue; } const manifests=await listMediaManifests(); let mediaId=manifests.some(entry=>entry.id===item.id)?item.id:item.id; if(!manifests.some(entry=>entry.id===mediaId)) await saveMediaManifest({id:mediaId,blob,kind:item.type,sourceRef:item.relationship,mimeType:blob.type}); const result=await syncMediaBlob({mediaId,blob,contentType:item.type}); if(result.synced) synced += 1; else if(!result.skipped) failed += 1; onProgress({completed,total:candidates.length,synced,failed,item,result}); }
  return { total:candidates.length, synced, failed };
}
export async function createStorageBackup() {
  const state = Object.fromEntries(STATE_KEYS.map(key => [key, localStorage.getItem(key)])); const backup = { id:`backup:${crypto.randomUUID()}`, version:1, createdAt:new Date().toISOString(), state, mediaManifest:await listMediaManifests() }; const saved=JSON.parse(localStorage.getItem(BACKUP_KEY)||'[]'); saved.unshift(backup); localStorage.setItem(BACKUP_KEY,JSON.stringify(saved.slice(0,10))); return backup;
}
export function listStorageBackups() { try { return JSON.parse(localStorage.getItem(BACKUP_KEY)||'[]'); } catch { return []; } }
export function previewStorageRestore(id) { const backup=listStorageBackups().find(item=>item.id===id); if(!backup) throw new Error('Backup is unavailable.'); const keys=Object.keys(backup.state).filter(key=>backup.state[key] !== null), conflicts=keys.filter(key=>localStorage.getItem(key)!==null && localStorage.getItem(key)!==backup.state[key]); return { id:backup.id, createdAt:backup.createdAt, keys, mediaRecords:backup.mediaManifest.length, conflicts }; }
export function restoreStorageBackup(id, confirmed = false, overwrite = false) { if (!confirmed) throw new Error('Restoration requires explicit confirmation.'); const preview=previewStorageRestore(id); if (preview.conflicts.length && !overwrite) throw new Error('Existing changes differ from this backup. Review conflicts and explicitly allow overwrite.'); const backup=listStorageBackups().find(item=>item.id===id); for(const [key,value] of Object.entries(backup.state)) { if(value === null) localStorage.removeItem(key); else localStorage.setItem(key,value); } return preview; }
