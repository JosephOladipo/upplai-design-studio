import { listCalendarAssets, loadStoredMediaBlob, removeCalendarAsset } from './calendar-assets.js';
import { listMediaManifests, saveMediaManifest, mergeRecoveredMediaManifests } from './media-repository.js';
import { syncMediaBlob } from './media-sync.js';

const BACKUP_KEY = 'upplai-storage-backups:v1';
// Explicit allow-list: cloud metadata must never contain OAuth tokens, API keys,
// encryption keys, or arbitrary browser storage.
const STATE_KEYS = ['upplai-design-studio:calendar:v1', 'upplai-caption-repository', 'upplai-design-studio:form:v1', 'upplai-storage-preferences:v1', 'upplai-brand-kits:v1', 'upplai-carousel-drafts:v1', 'upplai-reel-projects:v1', 'upplai-audio-library:v1', 'upplai-publishing-history:v1', 'upplai-batch-progress:v1', 'upplai-design-studio:ai-session:v1', 'upplai-ai-designer-v3:projects'];
const SECRET_PATTERN = /(?:token|secret|api[_-]?key|password|credential|encryption)/i;
function safeState() { return Object.fromEntries(STATE_KEYS.map(key => [key, localStorage.getItem(key)])); }
function withoutSecrets(value) { if (Array.isArray(value)) return value.map(withoutSecrets); if (!value || typeof value !== 'object') return value; return Object.fromEntries(Object.entries(value).filter(([key]) => !SECRET_PATTERN.test(key)).map(([key,item]) => [key,withoutSecrets(item)])); }
function identityRef(connection) { return connection?.userId ? `user:${connection.userId}` : connection?.email ? `email:${String(connection.email).toLowerCase()}` : ''; }
export async function scanRecoverableMedia() {
  const [assets, manifests] = await Promise.all([listCalendarAssets(), listMediaManifests()]); const manifestIds = new Set(manifests.map(item => item.id));
  return assets.map(asset => ({ id: asset.id, type: asset.type || 'unknown', state: manifestIds.has(asset.id) ? 'registered' : (asset.file || asset.blob || asset.fallbackBlob || asset.html || asset.slides?.some(slide => slide.fallbackBlob || slide.html)) ? 'recoverable-local' : 'missing-media', relationship: asset.originalAssetRef || '' }));
}
export async function migrateRecoverableMedia({ onProgress = () => {} } = {}) {
  const records = await scanRecoverableMedia(); const candidates=records.filter(item=>item.state==='recoverable-local' || item.state==='registered'); let completed=0, synced=0, failed=0;
  for (const item of candidates) { completed += 1; const blob=await loadStoredMediaBlob(item.id); if (!blob) { failed += 1; onProgress({completed,total:candidates.length,synced,failed,item}); continue; } const manifests=await listMediaManifests(); let mediaId=manifests.some(entry=>entry.id===item.id)?item.id:item.id; if(!manifests.some(entry=>entry.id===mediaId)) await saveMediaManifest({id:mediaId,blob,kind:item.type,sourceRef:item.relationship,mimeType:blob.type}); const result=await syncMediaBlob({mediaId,blob,contentType:item.type}); if(result.synced) synced += 1; else if(!result.skipped) failed += 1; onProgress({completed,total:candidates.length,synced,failed,item,result}); }
  return { total:candidates.length, synced, failed };
}
export async function cleanUpVerifiedCache(confirmed = false) {
  if (!confirmed) throw new Error('Cache cleanup requires explicit confirmation.');
  const manifests=await listMediaManifests(), eligible=manifests.filter(item=>item.state==='cloud-verified' && item.cloud?.fileId);
  // Delete only the local record whose stable ID matches a verified manifest.
  // Parent canvas records and unverified/recoverable originals are deliberately
  // retained, so cleanup cannot break a relationship or remove the sole copy.
  for (const item of eligible) await removeCalendarAsset(item.id);
  return { eligible:eligible.length, retained:manifests.length-eligible.length };
}
export async function createStorageBackup() {
  const backup = { id:`backup:${crypto.randomUUID()}`, version:2, createdAt:new Date().toISOString(), state:safeState(), mediaManifest:await listMediaManifests() }; const saved=JSON.parse(localStorage.getItem(BACKUP_KEY)||'[]'); saved.unshift(backup); localStorage.setItem(BACKUP_KEY,JSON.stringify(saved.slice(0,10))); return backup;
}
export async function createCloudBackup(connections = []) {
  const mediaManifest = (await listMediaManifests()).map(item => ({ ...item, cloud:item.cloud ? { ...item.cloud, connectionRef:identityRef(connections.find(connection => connection.id === item.cloud.connectionId)), connectionId:undefined } : null }));
  const backup = { id:`backup:${crypto.randomUUID()}`, version:2, createdAt:new Date().toISOString(), payload:withoutSecrets({ state:safeState(), mediaManifest, accounts:connections.map(connection => ({ userId:connection.userId || '', email:connection.email || '', label:connection.label || '' })), publishingGuard:{ restoredAt:null, sourceBackupId:null } }) };
  return backup;
}
export function reconcileBackup(backup, connections = []) {
  if (!backup?.payload || backup.version !== 2) throw new Error('This cloud backup version is not supported.');
  const byIdentity = new Map(connections.map(connection => [identityRef(connection), connection.id]));
  const mediaManifest = (backup.payload.mediaManifest || []).map(item => ({ ...item, cloud:item.cloud ? { ...item.cloud, connectionId:byIdentity.get(item.cloud.connectionRef) || '', connectionRef:undefined } : null }));
  const unresolved = mediaManifest.filter(item => item.cloud && !item.cloud.connectionId).map(item => item.id);
  const state = { ...(backup.payload.state || {}) };
  // A restored publishing record is history only. It cannot be used as a new
  // dispatch instruction, preventing a cross-device restore from re-posting.
  if (state['upplai-publishing-history:v1']) { let records=[]; try { records=JSON.parse(state['upplai-publishing-history:v1'] || '[]'); } catch {} state['upplai-publishing-history:v1'] = JSON.stringify({ restoredHistory:true, sourceBackupId:backup.id, records }); }
  return { id:backup.id, createdAt:backup.createdAt, state, mediaManifest, unresolvedMedia:unresolved, conflicts:Object.keys(state).filter(key => localStorage.getItem(key) !== null && localStorage.getItem(key) !== state[key]) };
}
export async function restoreCloudBackup(backup, connections, confirmed = false, overwrite = false) {
  if (!confirmed) throw new Error('Cloud restoration requires explicit confirmation.');
  const preview=reconcileBackup(backup,connections); if (preview.conflicts.length && !overwrite) throw new Error('Existing changes differ from this backup. Review conflicts and explicitly allow overwrite.');
  for(const [key,value] of Object.entries(preview.state)) { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key,value); }
  await mergeRecoveredMediaManifests(preview.mediaManifest);
  return preview;
}
export function listStorageBackups() { try { return JSON.parse(localStorage.getItem(BACKUP_KEY)||'[]'); } catch { return []; } }
export function previewStorageRestore(id) { const backup=listStorageBackups().find(item=>item.id===id); if(!backup) throw new Error('Backup is unavailable.'); const keys=Object.keys(backup.state).filter(key=>backup.state[key] !== null), conflicts=keys.filter(key=>localStorage.getItem(key)!==null && localStorage.getItem(key)!==backup.state[key]); return { id:backup.id, createdAt:backup.createdAt, keys, mediaRecords:backup.mediaManifest.length, conflicts }; }
export function restoreStorageBackup(id, confirmed = false, overwrite = false) { if (!confirmed) throw new Error('Restoration requires explicit confirmation.'); const preview=previewStorageRestore(id); if (preview.conflicts.length && !overwrite) throw new Error('Existing changes differ from this backup. Review conflicts and explicitly allow overwrite.'); const backup=listStorageBackups().find(item=>item.id===id); for(const [key,value] of Object.entries(backup.state)) { if(value === null) localStorage.removeItem(key); else localStorage.setItem(key,value); } return preview; }
