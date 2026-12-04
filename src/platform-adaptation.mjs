// The one registry used by publishing, Smart Resize, and Reel preparation.
// Keep IDs stable: they are part of persisted variant identities.
export const PLATFORM_FORMATS = Object.freeze([
  { id: 'instagram-feed', label: 'Instagram Feed', category: 'feed', platform: 'instagram', width: 1080, height: 1350, recommended: true },
  { id: 'facebook-feed', label: 'Facebook Feed', category: 'feed', platform: 'facebook', width: 1080, height: 1350, recommended: true },
  { id: 'linkedin-feed', label: 'LinkedIn Feed', category: 'feed', platform: 'linkedin', width: 1080, height: 1350, recommended: true },
  { id: 'x-landscape', label: 'X Landscape', category: 'feed', platform: 'x', width: 1600, height: 900 },
  { id: 'square-feed', label: 'Square Feed', category: 'feed', platform: 'square', width: 1080, height: 1080 },
  { id: 'instagram-reel', label: 'Instagram Reels', category: 'reel', platform: 'instagram', width: 1080, height: 1920, safeZone: 'instagram' },
  { id: 'facebook-reel', label: 'Facebook Reels', category: 'reel', platform: 'facebook', width: 1080, height: 1920, safeZone: 'facebook' },
  { id: 'tiktok-video', label: 'TikTok Video', category: 'reel', platform: 'tiktok', width: 1080, height: 1920, safeZone: 'tiktok' }
]);

export const ADAPTATION_METHODS = Object.freeze({ native: 'native', aiCanvas: 'ai-canvas', aiRedesign: 'ai-redesign' });
export const NATIVE_BACKGROUNDS = Object.freeze(['sampled', 'white', 'solid', 'brand', 'blur', 'gradient', 'manual', 'transparent']);

// Pure decision layer so the browser analyser and final renderer make the
// same recommendation. `edgeVariance` is 0–1 and `brightness` is 0–255.
export function recommendBackground({ edgeVariance = 1, brightness = 128, dominantColor = '#101d30', sourceMatchesTarget = false, photographic = false } = {}) {
  if (sourceMatchesTarget) return { mode: 'none', color: dominantColor, reason: 'Source already matches the requested canvas.' };
  if (brightness >= 238 && edgeVariance < .08) return { mode: 'white', color: '#ffffff', reason: 'Near-white solid artwork receives a seamless white extension.' };
  if (edgeVariance < .055) return { mode: 'sampled', color: dominantColor, reason: 'A sampled solid edge provides the least visible extension.' };
  if (photographic || edgeVariance > .18) return { mode: 'blur', color: dominantColor, reason: 'Photographic or detailed artwork retains context with a blurred extension.' };
  return { mode: 'gradient', color: dominantColor, reason: 'A matching gradient gives the artwork a continuous canvas without dark bars.' };
}

export function platformFormat(id) {
  const preset = PLATFORM_FORMATS.find(value => value.id === id);
  if (!preset) throw new Error(`Unknown platform format: ${id}`);
  return { ...preset };
}

export function formatForPlatform(platform = '', category = '') {
  const value = String(platform).toLowerCase();
  return PLATFORM_FORMATS.find(item => item.platform === value && (!category || item.category === category)) || PLATFORM_FORMATS.find(item => item.id === 'instagram-feed');
}

export function customPlatformFormat(width, height) {
  const w = Number(width), h = Number(height);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 320 || h < 320 || w > 4096 || h > 4096) throw new Error('Custom dimensions must be whole numbers from 320 to 4096 pixels.');
  return { id: `custom-${w}x${h}`, label: 'Custom', category: 'custom', platform: 'custom', width: w, height: h };
}

// Platform labels do not cause duplicate pixel work. A variant only differs
// when pixels or composition configuration differs.
export function variantIdentity({ sourceId = '', sourceRevision = '', target, method = ADAPTATION_METHODS.native, transform = {}, background = {} } = {}) {
  if (!sourceId || !target?.width || !target?.height) throw new Error('A source identity and target dimensions are required.');
  const framing = { mode: transform.mode || 'fit', zoom: Number(transform.zoom || 1).toFixed(4), offsetX: Number(transform.offsetX || 0).toFixed(1), offsetY: Number(transform.offsetY || 0).toFixed(1) };
  const backdrop = { mode: background.mode || 'sampled', color: background.color || '', brandColor: background.brandColor || '', gradientTo: background.gradientTo || '' };
  return `adapt:${[sourceId, sourceRevision || 'v1', `${target.width}x${target.height}`, method, JSON.stringify(framing), JSON.stringify(backdrop)].join(':')}`;
}

export function compatibleVariantGroups(formats, configuration = {}) {
  const groups = new Map();
  for (const format of formats) {
    const key = `${format.width}x${format.height}:${configuration.method || 'native'}:${JSON.stringify(configuration.transform || {})}:${JSON.stringify(configuration.background || {})}`;
    groups.set(key, [...(groups.get(key) || []), format]);
  }
  return [...groups.values()];
}

export function estimateAiRequests(formats, method) {
  return method === ADAPTATION_METHODS.native ? 0 : compatibleVariantGroups(formats, { method }).length;
}

export function contentClippingRisk(source, target, transform = {}) {
  const sourceRatio = source.width / source.height, targetRatio = target.width / target.height;
  const filling = (transform.mode || 'fit') === 'fill';
  if (!filling || Math.abs(sourceRatio - targetRatio) < .035) return { level: 'low', message: 'The complete source remains visible.' };
  const lost = sourceRatio > targetRatio ? 1 - targetRatio / sourceRatio : 1 - sourceRatio / targetRatio;
  return { level: lost > .28 ? 'high' : 'medium', message: `Crop-and-fill may clip about ${Math.round(lost * 100)}% at the edges. Review headline, CTA, and logo; consider AI Canvas Adaptation.` };
}
