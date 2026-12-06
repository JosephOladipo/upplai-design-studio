import { listMediaManifests, listSyncQueue } from '/src/media-repository.js';

const $ = id => document.getElementById(id);
const status = message => { $('storage-status').textContent = message; };
const bytes = value => value > 1e9 ? `${(value / 1e9).toFixed(2)} GB` : `${Math.ceil(value / 1e6)} MB`;
async function request(url, options) { const response = await fetch(url, options); const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error?.message || 'Storage request failed.'); return body; }
async function render() {
  try {
    const [config, remote, media, queue] = await Promise.all([request('/api/storage/drive/config'), request('/api/storage/drive/connections'), listMediaManifests(), listSyncQueue()]);
    $('drive-connect').disabled = !config.configured;
    $('drive-connect').title = config.configured ? '' : 'Add Google Drive server environment variables first.';
    $('drive-connections').replaceChildren(...(remote.connections.length ? remote.connections.map(item => { const row = document.createElement('article'); row.innerHTML = `<strong>${item.label}</strong><span>${item.email || 'Google account'} · ${item.id}</span>`; const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Disconnect'; remove.onclick = async () => { await request(`/api/storage/drive/connections/${encodeURIComponent(item.id)}`, { method: 'DELETE' }); await render(); }; row.append(remove); return row; }) : [Object.assign(document.createElement('p'), { textContent: config.configured ? 'No Drive accounts connected.' : 'Google Drive needs server configuration before accounts can be connected.' })]));
    const queued = new Set(queue.map(item => item.mediaId));
    $('storage-media-list').replaceChildren(...(media.length ? media.map(item => { const row = document.createElement('article'); row.innerHTML = `<strong>${item.kind}</strong><span>${bytes(item.byteLength)} · ${queued.has(item.id) ? 'sync queued' : item.state} · ${item.id}</span>`; return row; }) : [Object.assign(document.createElement('p'), { textContent: 'No durable media has been registered yet. Existing assets remain untouched.' })]));
    status(`${media.length} durable media record${media.length === 1 ? '' : 's'} · ${queue.length} sync item${queue.length === 1 ? '' : 's'}.`);
  } catch (error) { status(`Storage is unavailable: ${error.message}`); }
}
$('storage-refresh').onclick = render;
$('drive-connect').onclick = async () => { try { const { authorizationUrl } = await request('/api/storage/drive/oauth/start?label=Google%20Drive'); window.open(authorizationUrl, 'upplai-drive-oauth', 'popup,width=560,height=720'); status('Complete Google authorization in the new window, then refresh.'); } catch (error) { status(error.message); } };
$('storage-cache-limit').onchange = event => localStorage.setItem('upplai-storage-cache-limit', event.target.value);
try { $('storage-cache-limit').value = localStorage.getItem('upplai-storage-cache-limit') || '1073741824'; } catch {}
window.addEventListener('message', event => { if (event.origin === window.location.origin && event.data?.type === 'upplai-drive-connected') render(); });
document.addEventListener('workspace:changed', event => { if (event.detail?.workspace === 'storage') render(); });
