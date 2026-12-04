const q = id => document.getElementById(id);
const page = q('publishing-connections-page');
const status = q('publishing-connections-status');

function card(connection, accounts = []) {
  const article = document.createElement('article'); article.className = `connection-card ${connection.status || 'error'}`;
  const heading = document.createElement('h2'); heading.textContent = connection.name || connection.id;
  const state = document.createElement('p'); const count = Number(connection.accountCount ?? connection.channelCount ?? accounts.length) || 0;
  state.className = 'hint'; state.textContent = connection.status === 'connected' ? (count ? `Connected · ${count} social account${count === 1 ? '' : 's'}` : 'Connected — No social accounts') : (connection.error || 'Connection is unavailable.');
  const meta = document.createElement('small'); meta.textContent = `${connection.provider === 'zernio' ? 'Zernio' : 'Buffer'} · Last verified ${new Date().toLocaleString()}`;
  const list = document.createElement('ul');
  accounts.forEach(account => { const item = document.createElement('li'); item.textContent = `${String(account.platform || account.service || 'Account').toUpperCase()} · ${account.name || account.username || 'Connected account'}${account.username ? ` (@${String(account.username).replace(/^@/, '')})` : ''}`; list.append(item); });
  if (connection.status === 'connected' && !accounts.length) list.append(Object.assign(document.createElement('li'), { textContent: 'No connected social accounts were returned by this provider.' }));
  article.append(heading, state, meta, list); return article;
}
async function refresh() {
  status.textContent = 'Verifying configured connections…'; page.replaceChildren();
  const [bufferResponse, zernioResponse] = await Promise.all([fetch('/api/buffer/channels').catch(() => null), fetch('/api/zernio/connections').catch(() => null)]);
  const buffer = bufferResponse?.ok ? await bufferResponse.json() : { connections: [] };
  const zernio = zernioResponse?.ok ? await zernioResponse.json() : { connections: [] };
  const connections = [...(buffer.connections || []).map(value => ({ ...value, provider: 'buffer' })), ...(zernio.connections || [])];
  const accountsByConnection = new Map();
  (buffer.channels || []).forEach(account => { const values = accountsByConnection.get(account.connectionId) || []; values.push(account); accountsByConnection.set(account.connectionId, values); });
  await Promise.all((zernio.connections || []).filter(value => value.status === 'connected').map(async value => { const response = await fetch(`/api/zernio/connections/${encodeURIComponent(value.id)}/accounts`); if (response.ok) accountsByConnection.set(value.id, (await response.json()).accounts || []); }));
  connections.forEach(connection => page.append(card(connection, accountsByConnection.get(connection.id) || [])));
  status.textContent = `${connections.length} configured connection${connections.length === 1 ? '' : 's'} checked. Refreshing accounts never publishes content.`;
}
q('publishing-connections-refresh')?.addEventListener('click', () => refresh().catch(error => { status.textContent = error.message || 'Could not refresh publishing connections.'; }));
document.addEventListener('workspace:changed', event => { if (event.detail?.workspace === 'publishing-connections') refresh().catch(error => { status.textContent = error.message || 'Could not load publishing connections.'; }); });
