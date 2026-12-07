import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const STORE_DIR = path.join(process.cwd(), '.storage-v2');
const STORE_FILE = path.join(STORE_DIR, 'drive-connections.json');

function configured() { return Boolean(process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET && process.env.GOOGLE_DRIVE_REDIRECT_URI && process.env.DRIVE_TOKEN_ENCRYPTION_KEY); }
function key() { const value = process.env.DRIVE_TOKEN_ENCRYPTION_KEY || ''; return crypto.createHash('sha256').update(value).digest(); }
function encrypt(value) { const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key(), iv), body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]); return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.'); }
function decrypt(value) { const [iv, tag, body] = String(value || '').split('.'); if (!iv || !tag || !body) throw new Error('Saved Drive connection is unreadable. Reconnect the account.'); const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url')); decipher.setAuthTag(Buffer.from(tag, 'base64url')); return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')); }
async function readStore() { try { return JSON.parse(await fs.readFile(STORE_FILE, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return { connections: [] }; throw error; } }
async function writeStore(value) { await fs.mkdir(STORE_DIR, { recursive: true }); await fs.writeFile(STORE_FILE, JSON.stringify(value), { mode: 0o600 }); }
function publicConnection(item) { const { token, ...safe } = item; return safe; }
function state(label) { const payload = Buffer.from(JSON.stringify({ label: String(label || 'Google Drive').slice(0, 80), exp: Date.now() + 10 * 60 * 1000 })).toString('base64url'); const signature = crypto.createHmac('sha256', key()).update(payload).digest('base64url'); return `${payload}.${signature}`; }
function parseState(value) { const [payload, signature] = String(value || '').split('.'); const expected = crypto.createHmac('sha256', key()).update(payload || '').digest('base64url'); if (!payload || !signature || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('Drive authorization state is invalid. Start again from Storage.'); const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); if (Date.now() > data.exp) throw new Error('Drive authorization expired. Start again from Storage.'); return data; }

export function driveConfiguration() { return { configured: configured(), redirectUri: process.env.GOOGLE_DRIVE_REDIRECT_URI || '', scope: DRIVE_SCOPE }; }
export function authorizationUrl(label) { if (!configured()) throw new Error('Google Drive is not configured on this server.'); const url = new URL('https://accounts.google.com/o/oauth2/v2/auth'); url.search = new URLSearchParams({ client_id: process.env.GOOGLE_DRIVE_CLIENT_ID, redirect_uri: process.env.GOOGLE_DRIVE_REDIRECT_URI, response_type: 'code', access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', scope: DRIVE_SCOPE, state: state(label) }); return url.toString(); }
export async function listConnections() { return (await readStore()).connections.map(publicConnection); }
async function identityForToken(token) {
  const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress,displayName,photoLink),storageQuota', { headers: { authorization: `Bearer ${token.access_token}` } });
  const body = await response.json(); if (!response.ok) throw new Error(body.error?.message || 'Could not read Google Drive account details.');
  return { userId: body.user?.permissionId || '', email: body.user?.emailAddress || '', displayName: body.user?.displayName || '', picture: body.user?.photoLink || '', storageQuota: body.storageQuota || {} };
}
export async function exchangeCode({ code, state: encodedState }) {
  if (!configured()) throw new Error('Google Drive is not configured on this server.'); const requested = parseState(encodedState);
  const response = await fetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: process.env.GOOGLE_DRIVE_CLIENT_ID, client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET, redirect_uri: process.env.GOOGLE_DRIVE_REDIRECT_URI, grant_type: 'authorization_code' }) });
  const token = await response.json(); if (!response.ok || !token.access_token) throw new Error(token.error_description || 'Google did not return an access token.');
  const profile = await identityForToken({ ...token, expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000 });
  const store = await readStore();
  for (const existing of store.connections.filter(item => !item.userId)) { try { Object.assign(existing, await identityForToken(decrypt(existing.token))); } catch {} }
  if (store.connections.some(item => item.userId && item.userId === profile.userId)) throw new Error(`This Google account (${profile.email || profile.displayName || 'selected account'}) is already connected.`);
  const connection = { id: `drive:${crypto.randomUUID()}`, label: requested.label === 'Google Drive' && profile.displayName ? profile.displayName : requested.label, email: profile.email, displayName: profile.displayName, userId: profile.userId, picture: profile.picture, connectedAt: new Date().toISOString(), token: encrypt({ ...token, expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000 }) }; store.connections.push(connection); await writeStore(store); return publicConnection(connection);
}
async function connectionWithToken(id) { const store = await readStore(), connection = store.connections.find(item => item.id === id); if (!connection) throw new Error('Selected Drive account is disconnected.'); let token = decrypt(connection.token); if (Date.now() < token.expiresAt - 60_000) return { store, connection, token };
  if (!token.refresh_token) throw new Error('Drive authorization expired. Reconnect this account.'); const response = await fetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: process.env.GOOGLE_DRIVE_CLIENT_ID, client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET, refresh_token: token.refresh_token, grant_type: 'refresh_token' }) }); const refreshed = await response.json(); if (!response.ok || !refreshed.access_token) throw new Error('Drive token refresh failed. Reconnect this account.'); token = { ...token, ...refreshed, expiresAt: Date.now() + Number(refreshed.expires_in || 3600) * 1000 }; connection.token = encrypt(token); await writeStore(store); return { store, connection, token };
}
export async function renameConnection(id, label) { const store = await readStore(), connection = store.connections.find(item => item.id === id); if (!connection) throw new Error('Selected Drive account is disconnected.'); connection.label = String(label || '').trim().slice(0, 80) || connection.label; await writeStore(store); return publicConnection(connection); }
export async function disconnectConnection(id) { const store = await readStore(), connection = store.connections.find(item => item.id === id); if (!connection) return; try { const token = decrypt(connection.token); if (token.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token.refresh_token)}`, { method: 'POST' }); } catch {} store.connections = store.connections.filter(item => item.id !== id); await writeStore(store); }
export async function quota(id) { const { token } = await connectionWithToken(id), response = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', { headers: { authorization: `Bearer ${token.access_token}` } }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message || 'Could not read Drive storage quota.'); return body.storageQuota; }
export async function connectionDetails(id) { const { store, connection, token } = await connectionWithToken(id), details = await identityForToken(token); Object.assign(connection, details); if (!connection.label || connection.label === 'Google Drive') connection.label = details.displayName || details.email || connection.label; await writeStore(store); return { ...publicConnection(connection), storageQuota: details.storageQuota }; }
async function appFolder(token) { const query = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and name='Upplai Design Studio' and trashed=false"); const existing = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&spaces=drive&fields=files(id,name)`, { headers: { authorization: `Bearer ${token.access_token}` } }).then(response => response.json()); if (existing.files?.[0]?.id) return existing.files[0].id; const created = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Upplai Design Studio', mimeType: 'application/vnd.google-apps.folder' }) }).then(response => response.json()); if (!created.id) throw new Error('Could not create the private Upplai Drive folder.'); return created.id; }
const BACKUP_TYPE = 'metadata-backup';
function backupName(id) { return `upplai-backup-${String(id).replace(/[^a-z0-9-]/gi, '').slice(-80)}.json`; }

// Metadata backups deliberately use the same private app folder as media, but
// are marked separately so they can be discovered without downloading assets.
export async function uploadMetadataBackup({ connectionId, backup }) {
  if (!backup?.id || !backup?.createdAt || !backup?.payload) throw new Error('A versioned metadata backup is required.');
  const body = Buffer.from(JSON.stringify(backup), 'utf8');
  if (body.length > 8 * 1024 * 1024) throw new Error('Metadata backup is too large. Media bytes are stored separately.');
  const { token } = await connectionWithToken(connectionId), parent = await appFolder(token);
  const metadata = { name: backupName(backup.id), parents: [parent], mimeType: 'application/json', appProperties: { upplaiContentType: BACKUP_TYPE, upplaiBackupId: String(backup.id), upplaiSchemaVersion: String(backup.version || 1), upplaiCreatedAt: String(backup.createdAt) } };
  const created = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,createdTime,size,appProperties', { method: 'POST', headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify(metadata) });
  const file = await created.json(); if (!created.ok || !file.id) throw new Error(file.error?.message || 'Could not create metadata backup.');
  const written = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(file.id)}?uploadType=media&fields=id,name,createdTime,size,appProperties`, { method: 'PATCH', headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json' }, body });
  const result = await written.json(); if (!written.ok || !result.id) throw new Error(result.error?.message || 'Could not save metadata backup.');
  return { fileId: result.id, name: result.name, createdAt: backup.createdAt, version: backup.version };
}
export async function listMetadataBackups(connectionId) {
  const { token } = await connectionWithToken(connectionId);
  const query = encodeURIComponent(`appProperties has { key='upplaiContentType' and value='${BACKUP_TYPE}' } and trashed=false`);
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=createdTime desc&fields=files(id,name,createdTime,size,appProperties)`, { headers: { authorization: `Bearer ${token.access_token}` } });
  const body = await response.json(); if (!response.ok) throw new Error(body.error?.message || 'Could not discover metadata backups.');
  return (body.files || []).map(file => ({ fileId:file.id, name:file.name, createdAt:file.appProperties?.upplaiCreatedAt || file.createdTime, version:Number(file.appProperties?.upplaiSchemaVersion || 1), backupId:file.appProperties?.upplaiBackupId || '' }));
}
export async function downloadMetadataBackup({ connectionId, fileId }) {
  const { token } = await connectionWithToken(connectionId);
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { authorization: `Bearer ${token.access_token}` } });
  if (!response.ok) throw new Error('Cloud backup is unavailable from this Drive account.');
  const backup = JSON.parse(Buffer.from(await response.arrayBuffer()).toString('utf8'));
  if (!backup?.id || !backup?.payload || !Number.isInteger(backup.version)) throw new Error('Cloud backup has an invalid format.');
  return backup;
}
export async function uploadMedia({ connectionId, buffer, name, mimeType, checksum, contentType = 'media' }) { if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Media bytes are required for Drive upload.'); const actual = crypto.createHash('sha256').update(buffer).digest('hex'); if (checksum && actual !== checksum) throw new Error('Media checksum changed before upload; keep the local original and try again.'); const { token } = await connectionWithToken(connectionId), parent = await appFolder(token), metadata = { name: String(name || `${contentType}-${actual.slice(0, 12)}`).slice(0, 180), parents: [parent], appProperties: { upplaiChecksum: actual, upplaiContentType: contentType } };
  const start = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink,size,md5Checksum', { method: 'POST', headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': mimeType || 'application/octet-stream', 'x-upload-content-length': String(buffer.length) }, body: JSON.stringify(metadata) }); const location = start.headers.get('location'); if (!start.ok || !location) throw new Error((await start.text()) || 'Could not start resumable Drive upload.'); const uploaded = await fetch(location, { method: 'PUT', headers: { authorization: `Bearer ${token.access_token}`, 'content-length': String(buffer.length), 'content-type': mimeType || 'application/octet-stream' }, body: buffer }); const file = await uploaded.json(); if (!uploaded.ok || !file.id) throw new Error(file.error?.message || 'Drive upload failed.'); return { fileId: file.id, name: file.name, webViewLink: file.webViewLink || '', checksum: actual, bytes: Number(file.size) || buffer.length };
}
export async function downloadMedia({ connectionId, fileId }) { const { token } = await connectionWithToken(connectionId); const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { authorization: `Bearer ${token.access_token}` } }); if (!response.ok) throw new Error('Cloud media is unavailable from this Drive account.'); return { buffer: Buffer.from(await response.arrayBuffer()), mimeType: response.headers.get('content-type') || 'application/octet-stream' }; }
