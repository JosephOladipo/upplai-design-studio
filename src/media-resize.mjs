// Shared, non-destructive media framing.  A transform is deliberately only
// metadata; the source Blob remains untouched and export applies this exact
// transform to pixels.
export const RESIZE_MODES = Object.freeze(['fit', 'fill']);

export function normalizeResizeTransform(value = {}, source, target) {
  if (!source?.width || !source?.height || !target?.width || !target?.height) throw new Error('Source and destination dimensions are required.');
  const mode = RESIZE_MODES.includes(value.mode) ? value.mode : 'fit';
  const base = mode === 'fit'
    ? Math.min(target.width / source.width, target.height / source.height)
    : Math.max(target.width / source.width, target.height / source.height);
  const zoom = Math.max(0.1, Math.min(8, Number(value.zoom) || 1));
  const scale = base * zoom;
  const width = source.width * scale, height = source.height * scale;
  // Positions are normalized around centre so they survive a responsive UI.
  const maxX = Math.max(0, (width - target.width) / 2);
  const maxY = Math.max(0, (height - target.height) / 2);
  const offsetX = Math.max(-maxX, Math.min(maxX, Number(value.offsetX) || 0));
  const offsetY = Math.max(-maxY, Math.min(maxY, Number(value.offsetY) || 0));
  return { mode, zoom, offsetX, offsetY, source: { width: source.width, height: source.height }, target: { width: target.width, height: target.height } };
}

export function resizePlacement(transform) {
  const { source, target } = transform;
  const value = normalizeResizeTransform(transform, source, target);
  const base = value.mode === 'fit'
    ? Math.min(target.width / source.width, target.height / source.height)
    : Math.max(target.width / source.width, target.height / source.height);
  const width = source.width * base * value.zoom, height = source.height * base * value.zoom;
  return { x: (target.width - width) / 2 + value.offsetX, y: (target.height - height) / 2 + value.offsetY, width, height };
}

export function initialResizeTransform(source, target, mode = 'fit') {
  return normalizeResizeTransform({ mode }, source, target);
}

export function dragResizeTransform(transform, dx, dy, previewScale = 1) {
  const safeScale = Number(previewScale) || 1;
  return normalizeResizeTransform({ ...transform, offsetX: transform.offsetX + dx / safeScale, offsetY: transform.offsetY + dy / safeScale }, transform.source, transform.target);
}

export function zoomResizeTransform(transform, zoom) {
  return normalizeResizeTransform({ ...transform, zoom }, transform.source, transform.target);
}

export async function imageDimensions(blob) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error('The source image is unavailable.');
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image(); image.src = url; await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('The source image has no usable dimensions.');
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}

export async function renderResizedImage(blob, transform, { type = 'image/png', quality } = {}) {
  const source = await imageDimensions(blob);
  const value = normalizeResizeTransform(transform, source, transform.target);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = value.target.width; canvas.height = value.target.height;
    const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas image export is unavailable in this browser.');
    const placement = resizePlacement(value);
    context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
    const output = await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Resized image encoding failed.')), type, quality));
    return assertImageDimensions(output, value.target);
  } finally { URL.revokeObjectURL(url); }
}

// A canvas sized in CSS can look correct while a cached or substituted Blob is
// still the original. Verify encoded bytes before persistence or handoff.
export async function assertImageDimensions(blob, expected) {
  const actual = await imageDimensions(blob);
  if (actual.width !== expected.width || actual.height !== expected.height) {
    throw new Error(`Rendered image dimensions are ${actual.width} × ${actual.height}, not the requested ${expected.width} × ${expected.height}.`);
  }
  return blob;
}

export function safeArea(target, ratio = .08) {
  const inset = Math.round(Math.min(target.width, target.height) * ratio);
  return { x: inset, y: inset, width: target.width - inset * 2, height: target.height - inset * 2 };
}

export function platformFitRecommendations(platform = '', mediaType = 'image') {
  const key = String(platform).toLowerCase();
  if (mediaType === 'video' || /tiktok|youtube|reel|instagram/.test(key)) return ['reel', 'portrait', 'square', 'landscape'];
  if (/linkedin/.test(key)) return ['landscape', 'square', 'portrait'];
  return ['portrait', 'square', 'landscape', 'story'];
}
