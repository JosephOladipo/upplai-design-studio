// Provider-neutral destination model. Identity intentionally includes the
// provider and connection: two accounts with the same display name are still
// distinct publishing destinations.
const text = value => String(value || '').trim();
const platform = value => ({ twitter: 'x', x: 'x' }[text(value).toLowerCase()] || text(value).toLowerCase());

export function destinationId({ provider, connectionId, providerAccountId }) {
  return [text(provider).toLowerCase(), text(connectionId), text(providerAccountId)].join(':');
}

export function normalizeDestination(account, { provider, connectionId, connectionName = '', connectionStatus = 'connected' } = {}) {
  const providerAccountId = text(account?.providerAccountId || account?.id || account?.channelId);
  const normalizedProvider = text(provider || account?.provider).toLowerCase();
  const normalizedConnection = text(connectionId || account?.connectionId || 'legacy');
  return {
    id: destinationId({ provider: normalizedProvider, connectionId: normalizedConnection, providerAccountId }),
    provider: normalizedProvider,
    connectionId: normalizedConnection,
    connectionName: text(connectionName || account?.connectionName),
    providerAccountId,
    platform: platform(account?.platform || account?.service),
    name: text(account?.name || account?.displayName || account?.username) || 'Connected account',
    username: text(account?.username || account?.handle).replace(/^@/, ''),
    avatar: text(account?.avatar || account?.avatarUrl),
    profileId: text(account?.profileId?._id || account?.profileId || account?.profile?._id),
    connectionStatus,
    capabilities: Array.isArray(account?.capabilities) ? account.capabilities : ['publish', 'schedule'],
    source: account
  };
}

export function connectionFilterMatches(destination, filter, connections = []) {
  if (filter === 'all' || filter === 'preferences') return true;
  const direct = connections.find(connection => connection.id === filter)?.id || filter;
  if (destination.connectionId === direct) return true;
  // UI labels remain backward compatible with legacy Buffer ids while the
  // runtime registry uses the configured connection ids.
  if (/^buffer-[12]$/.test(filter) && destination.provider === 'buffer') {
    const ordered = connections.filter(connection => connection.provider === 'buffer' || !connection.provider);
    return destination.connectionId === ordered[Number(filter.at(-1)) - 1]?.id;
  }
  return false;
}

export function groupDestinations(destinations) {
  return destinations.reduce((groups, destination) => {
    const key = `${destination.provider}:${destination.connectionId}`;
    (groups[key] ||= []).push(destination);
    return groups;
  }, {});
}

export function createDeliveryPlan({ operationId, destinations, mode = 'shareNow', dueAt, timezone = 'UTC' }) {
  const unique = new Map();
  for (const destination of destinations || []) if (destination?.id && !unique.has(destination.id)) unique.set(destination.id, destination);
  return [...unique.values()].map(destination => ({
    idempotencyKey: `${operationId}:${destination.id}`,
    destinationId: destination.id,
    provider: destination.provider,
    connectionId: destination.connectionId,
    providerAccountId: destination.providerAccountId,
    platform: destination.platform,
    mode,
    dueAt: dueAt || null,
    timezone,
    status: 'pending'
  }));
}
