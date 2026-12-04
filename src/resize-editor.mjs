import { formatPresets, normalizeFormat } from './design-format.js';
import { imageDimensions, initialResizeTransform, normalizeResizeTransform, dragResizeTransform, zoomResizeTransform, resizePlacement, renderResizedImage, safeArea } from './media-resize.mjs';
import { contentClippingRisk, NATIVE_BACKGROUNDS } from './platform-adaptation.mjs';

const imagePresets = formatPresets.filter(item => item.id !== 'linkedin');

// A small, host-agnostic editor. The caller owns persistence, naming, and
// approval so the same UI can be mounted in Publishing or a design workspace.
export async function mountResizeEditor(host, { blob, initial = null, platform = '', onSave = async () => {} } = {}) {
  if (!(blob instanceof Blob) || !blob.type.startsWith('image/')) throw new Error('Interactive resize currently supports a saved PNG, JPEG, WebP, or SVG image. Video framing remains available in Reel Builder.');
  const source = await imageDimensions(blob);
  const initialTarget = initial?.target || imagePresets.find(item => item.id === 'portrait');
  let target = normalizeFormat(initialTarget.id || 'custom', initialTarget.width, initialTarget.height);
  const background = { mode: initial?.background?.mode || 'sampled', color: initial?.background?.color || '', brandColor: initial?.background?.brandColor || '', gradientTo: initial?.background?.gradientTo || '' };
  let transform = normalizeResizeTransform(initial || initialResizeTransform(source, target), source, target);
  let history = [transform], pointer = null, url = URL.createObjectURL(blob);
  host.replaceChildren(); host.hidden = false;
  const root = document.createElement('section'); root.className = 'smart-resize-editor';
  root.innerHTML = `<div class="smart-resize-heading"><strong>Prepare media variant${platform ? ` for ${platform}` : ''}</strong><small>${source.width} × ${source.height} source · native processing only</small></div><div class="smart-resize-grid"><div class="smart-resize-frame" aria-label="Destination crop frame"><img draggable="false" alt="Resize preview"><span class="smart-resize-safe" aria-hidden="true"></span></div><div class="smart-resize-controls"><label>Preset <select class="smart-resize-preset"></select></label><div class="smart-resize-custom" hidden><label>Width <input class="smart-resize-width" type="number" min="320" max="4096"></label><label>Height <input class="smart-resize-height" type="number" min="320" max="4096"></label></div><label>Framing <select class="smart-resize-mode"><option value="fit">Contain / fit — show entire artwork</option><option value="fill">Crop / fill — manual crop</option></select></label><label>Background <select class="smart-resize-background"></select></label><label class="smart-resize-color">Background colour <input type="color" value="#101d30"></label><label>Zoom <input class="smart-resize-zoom" type="range" min="1" max="4" step="0.01"></label><div class="smart-resize-actions"><button type="button" class="smart-resize-undo">Undo</button><button type="button" class="smart-resize-redo">Redo</button><button type="button" class="smart-resize-reset">Reset</button></div><p class="smart-resize-risk hint"></p><p class="hint">Drag to reposition. The inset guide is a safe-zone overlay. Flattened text cannot be independently moved.</p><button type="button" class="smart-resize-save">Save as New Variant</button><p class="smart-resize-status hint" aria-live="polite"></p></div></div>`;
  host.append(root);
  const frame = root.querySelector('.smart-resize-frame'), image = root.querySelector('img'), guide = root.querySelector('.smart-resize-safe'), preset = root.querySelector('.smart-resize-preset'), custom = root.querySelector('.smart-resize-custom'), width = root.querySelector('.smart-resize-width'), height = root.querySelector('.smart-resize-height'), mode = root.querySelector('.smart-resize-mode'), backgroundSelect = root.querySelector('.smart-resize-background'), backgroundColor = root.querySelector('.smart-resize-color input'), zoom = root.querySelector('.smart-resize-zoom'), undo = root.querySelector('.smart-resize-undo'), redo = root.querySelector('.smart-resize-redo'), status = root.querySelector('.smart-resize-status'), risk = root.querySelector('.smart-resize-risk');
  image.src = url;
  preset.append(...imagePresets.map(item => new Option(`${item.label} — ${item.width} × ${item.height}`, item.id)), new Option('Custom', 'custom'));
  backgroundSelect.append(...NATIVE_BACKGROUNDS.map(value => new Option(value === 'sampled' ? 'Sampled edge colour' : value === 'blur' ? 'Blurred extension' : value === 'brand' ? 'Brand colour' : value === 'gradient' ? 'Gradient extension' : value === 'solid' ? 'Solid colour' : 'Transparent (compatible outputs)', value)));
  function record(next) { transform = next; history = history.slice(0, history.indexOf(transform) + 1); history.push(next); render(); }
  function render() {
    const placement = resizePlacement(transform), scale = Math.min(360 / target.width, 420 / target.height);
    frame.style.width = `${target.width * scale}px`; frame.style.height = `${target.height * scale}px`; frame.style.setProperty('--resize-scale', scale);
    image.style.width = `${placement.width * scale}px`; image.style.height = `${placement.height * scale}px`; image.style.left = `${placement.x * scale}px`; image.style.top = `${placement.y * scale}px`;
    const safe = safeArea(target); guide.style.left = `${safe.x * scale}px`; guide.style.top = `${safe.y * scale}px`; guide.style.width = `${safe.width * scale}px`; guide.style.height = `${safe.height * scale}px`;
    mode.value = transform.mode; zoom.value = transform.zoom; width.value = target.width; height.value = target.height; backgroundSelect.value = background.mode; backgroundColor.value = background.color || background.brandColor || '#101d30';
    const finding = contentClippingRisk(source, target, transform); risk.textContent = finding.level === 'low' ? '' : `${finding.message} Native framing will not move embedded text.`;
    undo.disabled = history.indexOf(transform) <= 0; redo.disabled = history.indexOf(transform) >= history.length - 1;
  }
  function useTarget() { try { target = normalizeFormat(preset.value, width.value, height.value); transform = normalizeResizeTransform({ ...transform, target }, source, target); history = [transform]; render(); } catch (error) { status.textContent = error.message; } }
  preset.value = imagePresets.some(item => item.id === target.id) ? target.id : 'custom'; custom.hidden = preset.value !== 'custom';
  preset.onchange = () => { custom.hidden = preset.value !== 'custom'; if (preset.value !== 'custom') useTarget(); };
  width.onchange = height.onchange = useTarget;
  mode.onchange = () => record(normalizeResizeTransform({ ...transform, mode: mode.value }, source, target));
  backgroundSelect.onchange = () => { background.mode = backgroundSelect.value; render(); };
  backgroundColor.oninput = () => { background.color = backgroundColor.value; render(); };
  zoom.oninput = () => record(zoomResizeTransform(transform, zoom.value));
  root.querySelector('.smart-resize-reset').onclick = () => record(initialResizeTransform(source, target, mode.value));
  undo.onclick = () => { const index = history.indexOf(transform); if (index > 0) { transform = history[index - 1]; render(); } };
  redo.onclick = () => { const index = history.indexOf(transform); if (index < history.length - 1) { transform = history[index + 1]; render(); } };
  frame.onpointerdown = event => { pointer = { x: event.clientX, y: event.clientY, transform }; frame.setPointerCapture(event.pointerId); };
  frame.onpointermove = event => { if (!pointer) return; const scale = Number(getComputedStyle(frame).getPropertyValue('--resize-scale')) || 1; transform = dragResizeTransform(pointer.transform, event.clientX - pointer.x, event.clientY - pointer.y, scale); render(); };
  frame.onpointerup = () => { if (!pointer) return; history.push(transform); pointer = null; render(); };
  root.querySelector('.smart-resize-save').onclick = async () => { const button = root.querySelector('.smart-resize-save'); button.disabled = true; status.textContent = 'Rendering exact destination pixels…'; try { const savedTransform = { ...transform, background: { ...background } }; const output = await renderResizedImage(blob, savedTransform); await onSave({ blob: output, transform: savedTransform, source, target, preset: preset.value, clipping: contentClippingRisk(source, target, savedTransform) }); status.textContent = `Saved ${target.width} × ${target.height} variant.`; } catch (error) { status.textContent = error.message || 'Could not save this variant.'; } finally { button.disabled = false; } };
  render();
  return { destroy: () => { URL.revokeObjectURL(url); host.replaceChildren(); host.hidden = true; }, getTransform: () => transform };
}
