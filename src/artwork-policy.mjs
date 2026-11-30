import { instructionText, instructionError } from './instruction-limits.js';

export const visualTreatments = Object.freeze(['brand-guided','bright-luminous','dark-premium','creative-freedom','custom']);
export function normalizeVisualPreferences(value = {}) {
  const styles = list => Array.isArray(list) ? [...new Set(list.map(item => String(item).trim()).filter(Boolean))].slice(0,20) : [];
  return {
    backgroundPolicy: visualTreatments.includes(value.backgroundPolicy) ? value.backgroundPolicy : 'brand-guided',
    backgroundInstructions: instructionText(value.backgroundInstructions ?? '', 'Custom visual instructions'),
    backgroundColor: /^#[0-9a-f]{6}$/i.test(value.backgroundColor || '') ? value.backgroundColor.toUpperCase() : '',
    brightnessPreference: ['any','light','dark'].includes(value.brightnessPreference) ? value.brightnessPreference : 'any',
    preferredStyles: styles(value.preferredStyles), restrictedStyles: styles(value.restrictedStyles),
    logoPreference: ['native','text','none'].includes(value.logoPreference) ? value.logoPreference : 'native',
    logoVisibility: value.logoVisibility === 'hidden' ? 'hidden' : 'visible',
    logoPlacement: ['auto','top-left','top-center','top-right','bottom-left','bottom-center','bottom-right'].includes(value.logoPlacement) ? value.logoPlacement : 'auto'
  };
}
export const aiLogoProhibition = 'MANDATORY LOGO POLICY (Logo On AND Logo Off): DO NOT generate any logo, brand mark, wordmark, signature, fake branding graphic or approximate brand symbol. Never imitate, redraw or invent a brand logo. The application places the selected brand’s real logo as a separate native object when enabled; when disabled, add no logo. Preserve legitimate user-requested normal copy containing company or product names. This technical rule overrides conflicting creative instructions.';
export const artworkSafeArea = 'TEXT SAFE AREA: Keep all important text comfortably inside all four edges with deliberate margins. Separate headline, supporting copy, CTA and visual elements. Never clip text. Allow creative layouts inside the safe frame.';
export const universalDesignQuality = 'UNIVERSAL DESIGN FOUNDATION: Create premium composition, intentional visual hierarchy, appropriate local contrast, complete object geometry and believable proportions. Integrate subjects with coherent perspective, realistic contact shadows and lighting appropriate to the scene. Use professional typography and preserve approved wording. Avoid accidental cropping, malformed objects and disconnected subjects. Bright, dark, colorful, monochrome, photographic, editorial, minimalist, luxury, 3D and mixed-media treatments are all valid. No global color, brightness, background or aesthetic is prescribed.';
export function artworkBackground(brandContext = {}) {
  return normalizeVisualPreferences(typeof brandContext === 'object' ? brandContext?.visualPreferences : {}).backgroundPolicy;
}
function requestedTone(text = '') {
  const affirmative = text.split(/[.!?;\n]/).filter(clause => !/\b(no|avoid|never|not|without)\b/i.test(clause)).join(' ');
  if (/\b(dark|black|deep navy|moody)\s+(background|canvas|environment)s?\b/i.test(affirmative)) return 'dark';
  if (/\b(white|bright|light|luminous)\s+(background|canvas|environment)s?\b/i.test(affirmative)) return 'light';
  return '';
}
export function resolveVisualPolicy(brandContext = {}, postPrompt = '', visualStyle = '') {
  const preferences = normalizeVisualPreferences(brandContext?.visualPreferences);
  const policy = preferences.backgroundPolicy;
  const restricted = preferences.restrictedStyles.map(style => style.toLowerCase());
  const overlap = preferences.preferredStyles.find(style => restricted.includes(style.toLowerCase()));
  const conflict = message => { throw instructionError(`Brand instruction conflict: ${message} Update the selected brand settings or this post's prompt; no instructions were removed.`, 'BRAND_CONFLICT'); };
  if (overlap) conflict(`“${overlap}” is both preferred and restricted.`);
  if (visualStyle && visualStyle !== 'auto' && restricted.includes(visualStyle.toLowerCase())) conflict(`the selected style “${visualStyle}” is restricted by ${brandContext.brandName || 'this brand'}.`);
  for (const style of preferences.restrictedStyles) {
    const escaped = style.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    if (new RegExp(`\\b(?:use|create|make|choose)\\s+(?:a\\s+|an\\s+)?${escaped}\\b`,'i').test(postPrompt)) conflict(`the post requests the restricted style “${style}”.`);
  }
  const mandatoryTone = preferences.brightnessPreference === 'any' ? requestedTone(brandContext?.aiInstruction || '') : preferences.brightnessPreference;
  const treatmentTone = policy === 'dark-premium' ? 'dark' : policy === 'bright-luminous' ? 'light' : '';
  const postTone = requestedTone(postPrompt);
  if (mandatoryTone && ((treatmentTone && treatmentTone !== mandatoryTone) || (postTone && postTone !== mandatoryTone))) conflict(`the post or visual treatment contradicts the brand's ${mandatoryTone} background preference.`);
  if (policy === 'custom' && !preferences.backgroundInstructions.trim()) conflict('Custom treatment needs saved background/style instructions.');
  if (policy === 'custom' && mandatoryTone && requestedTone(preferences.backgroundInstructions) && requestedTone(preferences.backgroundInstructions) !== mandatoryTone) conflict('Custom treatment contradicts the brand background preference.');
  const treatments = {
    'brand-guided': 'Follow the selected brand’s saved visual directions. Infer background and lighting from that brand and the post, without a universal brightness or canvas color.',
    'bright-luminous': 'Use a light, colorful, dimensional and naturally illuminated treatment. Bright does not require a white background; preserve appropriate material and environmental colors.',
    'dark-premium': 'Use rich dark environments with controlled lighting and readable local contrast. Preserve deep tones; do not whiten the canvas.',
    'creative-freedom': 'Choose the visual treatment most appropriate to this message, within mandatory brand constraints. Any suitable background or brightness is valid.',
    custom: preferences.backgroundInstructions
  };
  return { ...preferences, policy, direction: treatments[policy], resolvedTone: mandatoryTone || postTone || treatmentTone || 'any', resolution: 'Technical requirements first; mandatory brand constraints next; visual treatment next; post-specific creative composition last. Keep all supplied source instructions intact.' };
}
export function artworkInstructions(brandContext = {}, postPrompt = '', visualStyle = '') {
  const context = brandContext && typeof brandContext === 'object' ? brandContext : {};
  const policy = resolveVisualPolicy(context, postPrompt, visualStyle);
  const identity = context.colors ? `Selected brand identity: ${JSON.stringify({ brandId:context.brandId, brandName:context.brandName, colors:context.colors, fonts:context.fonts, preferredStyles:policy.preferredStyles, restrictedStyles:policy.restrictedStyles, logoPreference:policy.logoPreference })}. Use only this brand's saved palette and typography preferences. No other brand identity is supplied or permitted.` : 'No brand identity supplied. Use a neutral, message-appropriate treatment; do not infer another brand.';
  return [
    `1. GLOBAL TECHNICAL, SAFETY AND QUALITY REQUIREMENTS\n${universalDesignQuality}\n${artworkSafeArea}\n${aiLogoProhibition}`,
    `2. SELECTED BRAND IDENTITY AND MANDATORY DEFAULT INSTRUCTIONS\n${identity}\n${context.aiInstruction ? `PERMANENT BRAND AI INSTRUCTIONS:\n${context.aiInstruction}` : 'No additional permanent instruction.'}\nMandatory brightness preference: ${policy.brightnessPreference}. ${policy.backgroundColor ? `Saved canvas/background color preference: ${policy.backgroundColor}.` : ''}`,
    `3. SELECTED VISUAL TREATMENT: ${policy.policy}\n${policy.direction}`,
    `4. INDIVIDUAL POST-SPECIFIC DESIGN PROMPT\n${postPrompt ? `POST-SPECIFIC DESIGN PROMPT:\n${postPrompt}` : 'No post-specific direction.'}`,
    `PRIORITY AND CONFLICT RESOLUTION: ${policy.resolution} Post prompts may control composition but cannot override mandatory brand restrictions. If a natural-language conflict remains, explicitly identify the conflicting requirements rather than omit, rewrite or summarize source instructions.`
  ].join('\n\n');
}
