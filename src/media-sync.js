import { connectionForMedia } from './storage-preferences.js';
import { enqueueMediaSync, completeMediaSync, failMediaSync, getMediaManifest } from './media-repository.js';

// Callers provide only a Blob. The original asset remains in IndexedDB until
// completeMediaSync records a checksum-matching cloud copy.
export async function syncMediaBlob({ mediaId, blob, name = '', contentType = '' } = {}) {
  const manifest = await getMediaManifest(mediaId); if (!manifest || !(blob instanceof Blob) || !blob.size) return { skipped:true, reason:'local-media-unavailable' };
  const connectionId = connectionForMedia(contentType || manifest.kind); if (!connectionId) return { skipped:true, reason:'no-storage-account' };
  await enqueueMediaSync({ mediaId, connectionId, contentType: contentType || manifest.kind });
  try {
    const form = new FormData(); form.append('media', blob, name || `${mediaId.replace(/[^a-z0-9._-]/gi, '-')}`); form.append('connectionId', connectionId); form.append('checksum', manifest.checksum); form.append('contentType', contentType || manifest.kind);
    const response = await fetch('/api/storage/drive/upload', { method:'POST', body:form }); const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error?.message || 'Cloud upload failed.');
    await completeMediaSync({ mediaId, connectionId, fileId:body.media.fileId, checksum:body.media.checksum, webViewLink:body.media.webViewLink }); return { synced:true, media:body.media };
  } catch (error) { await failMediaSync({ mediaId, connectionId, error:error.message }); return { synced:false, error:error.message }; }
}
export async function retrieveCloudMedia(mediaId) {
  const manifest = await getMediaManifest(mediaId), cloud = manifest?.cloud;
  if (!cloud?.connectionId || !cloud?.fileId) return null;
  const response = await fetch(`/api/storage/drive/media/${encodeURIComponent(cloud.connectionId)}/${encodeURIComponent(cloud.fileId)}`);
  if (!response.ok) return null;
  const blob = await response.blob();
  if (!blob.size) return null;
  return blob;
}
