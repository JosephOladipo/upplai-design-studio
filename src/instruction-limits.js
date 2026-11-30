// One application-level contract for permanent and post-specific AI instructions.
export const AI_INSTRUCTION_LIMIT = 50_000;
export function instructionText(value = '', label = 'Design Prompt') {
  if (typeof value !== 'string') throw instructionError(`${label} must be text.`);
  if (value.length > AI_INSTRUCTION_LIMIT) throw instructionError(`${label} supports up to 50,000 characters. Your text has not been shortened; edit it before saving or generating.`);
  return value;
}
export function instructionError(message, code = 'INSTRUCTION_LIMIT') {
  return Object.assign(new Error(message), { code, status: 400 });
}
export function sourceInstructionBlocks(designPrompt = '', brandInstruction = '') {
  return [brandInstruction ? `PERMANENT BRAND AI INSTRUCTIONS:\n${brandInstruction}` : '', designPrompt ? `POST-SPECIFIC DESIGN PROMPT:\n${designPrompt}` : ''].filter(Boolean).join('\n\n');
}
// Shared editor behavior; programmatically restored text is never sliced to fit.
export function setupInstructionEditor(element) {
  if (!element || element.dataset.instructionEditor) return;
  element.dataset.instructionEditor = 'true'; element.maxLength = AI_INSTRUCTION_LIMIT;
  element.classList.add('ai-instruction-editor'); element.rows = Math.max(element.rows || 0, 8);
  const counter = document.createElement('output'); counter.id = `${element.id}-counter`; counter.className = 'ai-instruction-counter';
  element.setAttribute('aria-describedby', [element.getAttribute('aria-describedby'), counter.id].filter(Boolean).join(' '));
  element.insertAdjacentElement('afterend', counter);
  const update = () => {
    const length = element.value.length;
    counter.textContent = `${length.toLocaleString('en-US')} / 50,000 characters`;
    element.setCustomValidity(length > AI_INSTRUCTION_LIMIT ? 'Maximum 50,000 characters. Your restored text has not been shortened.' : '');
  };
  element.addEventListener('input', update); element.addEventListener('change', update);
  element.addEventListener('paste', event => {
    const pasted = event.clipboardData?.getData('text'); if (pasted === undefined) return;
    // Textareas normalize Windows CRLF/CR newlines to LF on insertion.
    const pastedLength = pasted.replace(/\r\n?/g, '\n').length;
    if (element.value.length - (element.selectionEnd - element.selectionStart) + pastedLength > AI_INSTRUCTION_LIMIT) {
      event.preventDefault(); counter.textContent = 'Paste exceeds 50,000 characters. Nothing was pasted or removed. Paste a smaller selection.';
    }
  });
  // Values assigned by existing form restoration and saved-prompt selectors also update the counter.
  const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(element, 'value', { configurable: true, get() { return descriptor.get.call(this); }, set(value) { descriptor.set.call(this, value); update(); } });
  update();
}
