export const PUBLISHING_PREFERENCES_KEY = 'upplai-design-studio-publishing-preferences:v1';
export const connectionIds = ['buffer-1', 'buffer-2', 'zernio-1', 'zernio-2'];
export const preferencePlatforms = ['instagram', 'facebook', 'linkedin', 'x', 'tiktok'];
const normalize = value => connectionIds.includes(value) ? value : '';
export function loadPublishingPreferences(storage = globalThis.localStorage) { try { const value=JSON.parse(storage.getItem(PUBLISHING_PREFERENCES_KEY)||'{}'); return { version:1, global:normalize(value.global)||'buffer-1', platforms:Object.fromEntries(preferencePlatforms.map(platform=>[platform,normalize(value.platforms?.[platform])])) }; } catch { return { version:1, global:'buffer-1', platforms:{} }; } }
export function savePublishingPreferences(next, storage = globalThis.localStorage) { const value={ version:1, global:normalize(next?.global)||'buffer-1', platforms:Object.fromEntries(preferencePlatforms.map(platform=>[platform,normalize(next?.platforms?.[platform])])) }; storage.setItem(PUBLISHING_PREFERENCES_KEY,JSON.stringify(value)); return value; }
export function resolvePublishingConnection({ explicit='', post='', platform='', preferences=loadPublishingPreferences() }={}) { return normalize(explicit)||normalize(post)||normalize(preferences.platforms?.[platform])||normalize(preferences.global)||'buffer-1'; }
