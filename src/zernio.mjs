// Server-only Zernio v1 adapter.  It deliberately has no fallback to Buffer:
// an uncertain provider outcome must never cause cross-provider delivery.
const clean = value => String(value || '').trim();
const base = value => (clean(value) || 'https://zernio.com/api').replace(/\/v1\/?$/i, '').replace(/\/+$/, '');
const platform = value => ({ twitter: 'x', x: 'x' }[String(value || '').toLowerCase()] || String(value || '').toLowerCase());
const zernioPlatform = value => platform(value) === 'x' ? 'twitter' : platform(value);
const safeMessage = value => String(value || '').replace(/[\r\n]+/g, ' ').replace(/bearer\s+[a-z0-9._-]+/ig, 'Bearer [redacted]').slice(0, 180);
const safeBody = value => safeMessage(String(value || '').slice(0, 600));

export class ZernioError extends Error { constructor(code, message, status = 0, retryAfter = null, diagnostic = {}) { super(message); this.code = code; this.status = status; this.retryAfter = retryAfter; this.diagnostic = diagnostic; } }

export function getZernioConnections(env = process.env) {
  if (clean(env.ZERNIO_ENABLED).toLowerCase() !== 'true') return [];
  return [1, 2].flatMap(index => {
    const apiKey = clean(env[`ZERNIO_API_KEY_${index}`]);
    return apiKey ? [{ id: `zernio-${index}`, provider: 'zernio', name: clean(env[`ZERNIO_ACCOUNT_${index}_LABEL`]) || `Zernio ${index}`, apiKey, baseUrl: base(env.ZERNIO_API_BASE_URL), timeout: Math.max(1000, Number(env.ZERNIO_REQUEST_TIMEOUT_MS) || 30000) }] : [];
  });
}

function errorFor(response, payload, diagnostic) {
  const message = safeMessage(payload?.error?.message || payload?.error || payload?.message || 'Zernio request failed.');
  const status = response.status;
  const retryAfter = Number(response.headers.get('retry-after')) || null;
  const code = status === 401 ? 'AUTH' : status === 429 ? 'RATE_LIMITED' : status === 408 || status >= 500 ? 'TEMPORARILY_UNAVAILABLE' : status === 403 ? 'PERMISSION' : status === 404 ? 'NOT_FOUND' : 'REQUEST_FAILED';
  return new ZernioError(code, code === 'AUTH' ? 'Zernio API authentication failed.' : code === 'RATE_LIMITED' ? 'Zernio rate limit reached. Retry later.' : message || 'Zernio request failed.', status, retryAfter, diagnostic);
}
export async function zernioRequest(connection, path, { method = 'GET', body, requestId, fetcher = fetch } = {}) {
  const controller = new AbortController(); const startedAt = Date.now(); const timer = setTimeout(() => controller.abort(), connection.timeout); const requestPath = `/v1${path}`;
  try {
    const response = await fetcher(`${connection.baseUrl}${requestPath}`, { method, signal: controller.signal, headers: { authorization: `Bearer ${connection.apiKey}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...(requestId ? { 'idempotency-key': requestId, 'x-request-id': requestId } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const raw = await response.text(); let payload = {}; let parseError = null;
    if (raw) { try { payload = JSON.parse(raw); } catch (error) { parseError = error; } }
    const diagnostic = { method, path: requestPath, durationMs: Date.now() - startedAt, upstreamStatus: response.status, upstreamRequestId: response.headers.get('x-request-id') || response.headers.get('request-id') || null, responseBody: safeBody(raw) || null };
    if (!response.ok) throw errorFor(response, payload, diagnostic);
    if (parseError) throw new ZernioError('INVALID_RESPONSE', 'Zernio returned a non-JSON response.', response.status, null, { ...diagnostic, parseError: 'invalid-json' });
    return payload;
  } catch (error) {
    if (error instanceof ZernioError) throw error;
    const diagnostic = { method, path: requestPath, durationMs: Date.now() - startedAt, upstreamStatus: 0, errorName: error?.name || 'Error', networkCode: safeMessage(error?.cause?.code || error?.code || '' ) || null, networkMessage: safeMessage(error?.cause?.message || error?.message || '') || null };
    if (error?.name === 'AbortError') throw new ZernioError('TIMEOUT', 'Zernio request timed out.', 0, null, diagnostic);
    throw new ZernioError('NETWORK_ERROR', 'Zernio network request failed.', 0, null, diagnostic);
  } finally { clearTimeout(timer); }
}
export function zernioDiagnostic(error) {
  const value = error?.diagnostic || {};
  return { method:value.method || null, path:value.path || null, durationMs:Number.isFinite(value.durationMs) ? value.durationMs : null, upstreamStatus:Number(value.upstreamStatus) || 0, upstreamRequestId:value.upstreamRequestId || null, responseBody:value.responseBody || null, errorName:value.errorName || null, networkCode:value.networkCode || null, networkMessage:value.networkMessage || null, parseError:value.parseError || null };
}
export async function listZernioAccounts(connection, options = {}) {
  const data = await zernioRequest(connection, '/accounts', options); const accounts = Array.isArray(data.accounts) ? data.accounts : Array.isArray(data.data) ? data.data : [];
  return accounts.map(account => ({ id: String(account._id || account.id || ''), provider: 'zernio', connectionId: connection.id, connectionName: connection.name, providerAccountId: String(account._id || account.id || ''), profileId: String(account.profileId?._id || account.profileId || account.profile?._id || '') || null, service: platform(account.platform), platform: platform(account.platform), name: account.name || account.username || account.displayName || 'Connected account', username: account.username || '', avatarUrl: account.avatarUrl || account.avatar || '', status: account.status || 'connected', capabilities: account.capabilities || [] })).filter(account => account.id);
}
export async function connectionStatus(connection, options = {}) { try { const accounts = await listZernioAccounts(connection, options); return { id: connection.id, provider: 'zernio', name: connection.name, status: 'connected', configured: true, accountCount: accounts.length, platforms: [...new Set(accounts.map(account => account.platform))], lastVerifiedAt: new Date().toISOString() }; } catch (error) { return { id: connection.id, provider: 'zernio', name: connection.name, status: error.code === 'AUTH' ? 'authentication-failed' : error.code === 'RATE_LIMITED' ? 'rate-limited' : 'temporarily-unavailable', configured: true, accountCount: 0, error: error.message }; } }
export function normalizeZernioDestinations(destinations = []) {
  return Array.isArray(destinations) ? destinations.map(destination => ({
    providerAccountId: clean(destination?.providerAccountId || destination?.accountId || destination?.channelId),
    platform: platform(destination?.platform || destination?.service)
  })) : [];
}
export function zernioReceipt(output = {}, { scheduledFor } = {}) {
  const post = output.post || output.existingPost || output.data || {};
  const postId = clean(post._id || post.id || output.postId);
  const providerStatus = clean(post.status || output.status).toLowerCase();
  const accepted = Boolean(postId);
  const deliveryStatus = !accepted ? 'unknown' : scheduledFor ? 'scheduled' : /published|sent|live/i.test(providerStatus) ? 'published' : 'accepted';
  return { accepted, postId: postId || null, providerStatus: providerStatus || null, deliveryStatus };
}
export async function createZernioPost(connection, { content, destinations, mediaItems = [], scheduledFor, timezone = 'UTC', requestId, fetcher } = {}) {
  const platforms = normalizeZernioDestinations(destinations).map(destination => ({ platform: zernioPlatform(destination.platform), accountId: destination.providerAccountId }));
  if (!platforms.length) throw new ZernioError('INVALID_INPUT', 'Select at least one Zernio account.');
  const payload = { content, platforms, ...(mediaItems.length ? { mediaItems } : {}), ...(scheduledFor ? { scheduledFor, timezone } : { publishNow: true }) };
  return zernioRequest(connection, '/posts', { method: 'POST', body: payload, requestId, fetcher });
}
