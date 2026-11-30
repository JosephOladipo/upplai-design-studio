import { instructionError } from './instruction-limits.js';
// GPT Image generation/edit API contract; this is separate from editor/storage capacity.
export const GPT_IMAGE_PROMPT_LIMIT = 32_000;
export function assertImagePromptCapacity(prompt, config = {}) {
  if (prompt.length > GPT_IMAGE_PROMPT_LIMIT) throw instructionError(`Shorten the combined instructions before generating. ${config.imageModel || 'GPT Image'} accepts at most 32,000 characters; this complete image prompt has ${prompt.length.toLocaleString('en-US')}. Both saved fields remain unchanged. The limit includes Brand instructions, this post's Design Prompt, and application policies; edit the fields yourself.`, 'MODEL_PROMPT_LIMIT');
}
export function assertPlanningCapacity(request, config = {}) {
  // A UTF-8 byte upper bound avoids guessing tokens from character count. Account
  // for the output budget, schema and message framing without discarding input.
  const model = config.designModel || 'gpt-5.6-luna';
  const knownWindow = /^gpt-5\.6-luna(?:-\d{4}-\d{2}-\d{2})?$/.test(model) ? 1_050_000 : 0;
  const window = config.designContextTokens || knownWindow;
  const bytes = Buffer.byteLength(JSON.stringify(request), 'utf8') + Number(request.max_output_tokens || 4000) + 2048;
  if (!window) throw instructionError(`The context limit for ${model} is not configured. Set OPENAI_DESIGN_CONTEXT_TOKENS to its documented context window on the server. Your instructions are unchanged.`, 'MODEL_CONTEXT_LIMIT');
  if (bytes > window) throw instructionError(`The combined request may exceed the ${model} context window (${window.toLocaleString('en-US')} tokens; conservative UTF-8 bound ${bytes.toLocaleString('en-US')}). Shorten the instructions yourself or configure a model with sufficient context. No content was removed.`, 'MODEL_CONTEXT_LIMIT');
}
