export const LOGO_VISIBILITY = Object.freeze(['default', 'visible', 'hidden']);
export const LOGO_PLACEMENTS = Object.freeze(['auto', 'top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);

export function resolveLogoSettings(post = {}, brandDefaults = {}, context = {}) {
  const defaultVisibility = brandDefaults.logoVisibility === 'hidden' ? 'hidden' : 'visible';
  const visibility = LOGO_VISIBILITY.includes(post.logoVisibility) && post.logoVisibility !== 'default' ? post.logoVisibility : defaultVisibility;
  const requested = LOGO_PLACEMENTS.includes(post.logoPlacement) ? post.logoPlacement : (LOGO_PLACEMENTS.includes(brandDefaults.logoPlacement) ? brandDefaults.logoPlacement : 'auto');
  if (visibility === 'hidden') return { visibility, placement: 'auto', requestedPlacement: requested };
  const auto = LOGO_PLACEMENTS.includes(context.suggestedPlacement) && context.suggestedPlacement !== 'auto'
    ? context.suggestedPlacement
    : ({ left: 'top-left', right: 'top-right', center: 'bottom-right', top: 'bottom-right', bottom: 'top-right' }[context.composition] || 'top-left');
  return { visibility, placement: requested === 'auto' ? auto : requested, requestedPlacement: requested };
}

export function logoGenerationInstruction(settings = {}) {
  return settings.visibility === 'hidden'
    ? 'POST LOGO REQUIREMENT: Logo visibility is Hidden. Do not render any logo, wordmark, brand mark, watermark, icon, signature, or substitute branding anywhere in the artwork.'
    : `POST LOGO REQUIREMENT: The application will place the official Brand Kit logo as a separate native overlay at ${settings.placement || 'an automatically selected safe position'}. Do not redraw, imitate, or generate any logo or wordmark in the AI artwork.`;
}
