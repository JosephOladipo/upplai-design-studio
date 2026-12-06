import { listCalendarAssets } from './calendar-assets.js';
import { listMediaManifests } from './media-repository.js';

const BACKUP_KEY = 'upplai-storage-backups:v1';
const STATE_KEYS = ['upplai-design-studio:calendar:v1', 'upplai-caption-repository', 'upplai-design-studio:form:v1', 'upplai-storage-preferences:v1'];
export async function scanRecoverableMedia() {
  const [assets, manifests] = await Promise.all([listCalendarAssets(), listMediaManifests()]); const manifestIds = new Set(manifests.map(item => item.id));
  return assets.map(asset => ({ id: asset.id, type: asset.type || 'unknown', state: manifestIds.has(asset.id) ? 'registered' : (asset.file || asset.blob || asset.fallbackBlob || asset.html || asset.slides?.some(slide => slide.fallbackBlob || slide.html)) ? 'recoverable-local' : 'missing-media', relationship: asset.originalAssetRef || '' }));
}
export async function createStorageBackup() {
  const state = Object.fromEntries(STATE_KEYS.map(key => [key, localStorage.getItem(key)])); const backup = { id:`backup:${crypto.randomUUID()}`, version:1, createdAt:new Date().toISOString(), state, mediaManifest:await listMediaManifests() }; const saved=JSON.parse(localStorage.getItem(BACKUP_KEY)||'[]'); saved.unshift(backup); localStorage.setItem(BACKUP_KEY,JSON.stringify(saved.slice(0,10))); return backup;
}
export function listStorageBackups() { try { return JSON.parse(localStorage.getItem(BACKUP_KEY)||'[]'); } catch { return []; } }
export function previewStorageRestore(id) { const backup=listStorageBackups().find(item=>item.id===id); if(!backup) throw new Error('Backup is unavailable.'); return { id:backup.id, createdAt:backup.createdAt, keys:Object.keys(backup.state).filter(key=>backup.state[key] !== null), mediaRecords:backup.mediaManifest.length }; }
export function restoreStorageBackup(id, confirmed = false) { if (!confirmed) throw new Error('Restoration requires explicit confirmation.'); const backup=listStorageBackups().find(item=>item.id===id); if(!backup) throw new Error('Backup is unavailable.'); for(const [key,value] of Object.entries(backup.state)) { if(value === null) localStorage.removeItem(key); else localStorage.setItem(key,value); } return previewStorageRestore(id); }
