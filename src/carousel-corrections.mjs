const allowed = new Set(['anatomy','duplicate-person','split-scene','fragmented-composition','object-integrity','tiny-text','edge-text','weak-hierarchy','sparse','clutter','generic-layout']);
const directions = {
  anatomy: 'Correct anatomy: exactly normal hands, fingers, limbs, faces and poses; remove any extra or duplicated body parts.',
  'duplicate-person': 'Keep only the intended people; remove duplicated people or partial duplicate bodies.',
  'split-scene': 'Replace any accidental split-screen or merged scenes with one coherent unified scene.',
  'fragmented-composition': 'Unify fragmented zones into one connected composition with one focal concept.',
  'object-integrity': 'Repair incomplete, fused, floating, duplicated or distorted objects; preserve realistic proportions.',
  'tiny-text': 'Make the approved headline prominent and readable; remove tiny or decorative unreadable text.',
  'edge-text': 'Move approved text comfortably inside safe margins.',
  'weak-hierarchy': 'Strengthen editorial hierarchy, focal point, spacing and typographic balance.',
  sparse: 'Use the frame intentionally with meaningful supporting visual depth; avoid an almost-empty canvas.',
  clutter: 'Remove unnecessary clutter and disconnected decorative elements while preserving the central concept.',
  'generic-layout': 'Replace generic template-like treatment with a refined, specific editorial advertising composition.'
};

export function selectedCorrectionDefects(values = []) { return [...new Set(values)].filter(value => allowed.has(value)); }
export function buildCarouselCorrectionInstruction({ defects = [], headline = '', body = '', cta = '', role = 'content', campaign = '', direction = '' } = {}) {
  const selected = selectedCorrectionDefects(defects);
  if (!selected.length) throw new Error('Select at least one quality issue to correct.');
  return [
    'TARGETED CAROUSEL CORRECTION: edit the supplied artwork; preserve the successful composition, approved campaign concept, brand treatment, role and visual continuity unless a selected defect requires a change.',
    `Slide role: ${role}. Campaign context: ${campaign || 'Preserve the existing campaign.'}`,
    `Approved copy must remain exactly: ${JSON.stringify({ headline, body, cta })}.`,
    'Selected corrections:', ...selected.map(defect => `- ${directions[defect]}`),
    direction ? `Keep this creative direction: ${direction}` : '',
    'Do not add a logo, CTA, person, object, panel, or scene that was not needed. Do not turn an intentional comparison role into an unrelated split layout. Return one complete premium corrected artwork.'
  ].filter(Boolean).join('\n');
}
