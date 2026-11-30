const pngDimensions = image => {
  const bytes = Buffer.from(String(image).replace(/^data:image\/png;base64,/, ''), 'base64');
  if (bytes.length < 24 || bytes.toString('ascii', 1, 4) !== 'PNG') throw new Error('Full AI validation requires a PNG image.');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

export function proportionalSafeFrame(width, height) {
  return { top: Math.round(height * 80 / 1350), bottom: Math.round(height * 80 / 1350), left: Math.round(width * 75 / 1080), right: Math.round(width * 75 / 1080) };
}

export function normalizeArtworkAssessment(value, backgroundPolicy) {
  const safe = value && value.typographyWithinSafeFrame === true && value.criticalTextPresent === true;
  const background = value?.backgroundCanvas === 'pass';
  // Background treatment is diagnostic; brightness alone never rejects artwork.
  // Critical typography remains the technical correction gate.
  const defects = Array.isArray(value?.defects) ? value.defects.filter(item => typeof item === 'string').slice(0, 8) : [];
  const status = ['pass','warning','fail'].includes(value?.qualityStatus) ? value.qualityStatus : (!safe ? 'warning' : 'pass');
  return { accepted: Boolean(safe), backgroundAccepted: Boolean(background), backgroundDiagnostic: value?.backgroundCanvas === 'pass' ? 'pass' : value?.backgroundCanvas === 'fail' ? 'fail' : 'unknown', safeAreaAccepted: Boolean(safe), reason: !safe ? 'Critical typography is outside the required safe frame or missing.' : '', qualityReview: { status, defects, explanation: String(value?.qualityExplanation || '').slice(0, 500), confidence: Math.max(0, Math.min(100, Number(value?.qualityConfidence) || 0)) } };
}

export async function assessFullArtwork({ client, config, image, backgroundPolicy, visualPolicy = {}, copy = {} }) {
  const { width, height } = pngDimensions(image);
  const frame = proportionalSafeFrame(width, height);
  const headline = String(copy.headline || '').trim().slice(0, 300);
  const backgroundInstruction = `Evaluate backgroundCanvas against the selected visual treatment (${backgroundPolicy || 'brand-guided'}): ${visualPolicy.direction || 'Follow the supplied brand and post context; no fixed background color is required.'} Return pass when coherent with that treatment, fail only for a clear treatment mismatch. Dark, bright, colorful, monochrome and photographic backgrounds are valid. Never fail an image merely because it is dark, saturated, not white, or has natural scene lighting. Do not use global brightness thresholds.`;
  const response = await client.responses.create({
    model: config.designModel, store: false, max_output_tokens: 300,
    text: { format: { type: 'json_schema', name: 'full_artwork_acceptance', strict: true, schema: { type: 'object', additionalProperties: false, properties: { backgroundCanvas: { type: 'string', enum: ['pass', 'fail'] }, typographyWithinSafeFrame: { type: 'boolean' }, criticalTextPresent: { type: 'boolean' }, qualityStatus: { type: 'string', enum: ['pass','warning','fail'] }, defects: { type: 'array', items: { type: 'string', enum: ['anatomy','duplicate-person','split-scene','fragmented-composition','object-integrity','tiny-text','edge-text','weak-hierarchy','sparse','clutter','generic-layout'] } }, qualityExplanation: { type: 'string' }, qualityConfidence: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['backgroundCanvas', 'typographyWithinSafeFrame', 'criticalTextPresent', 'qualityStatus', 'defects', 'qualityExplanation', 'qualityConfidence'] } } },
    instructions: `Inspect this generated Full AI social artwork. ${headline ? `The essential headline is ${JSON.stringify(headline)}. Assess criticalTextPresent and typographyWithinSafeFrame only for that exact essential headline.` : 'No essential headline was supplied; do not reject the artwork for missing optional typography.'} ${backgroundInstruction} The essential headline must stay within this image's safe frame: top ${frame.top}px, bottom ${frame.bottom}px, left ${frame.left}px, right ${frame.right}px. Supporting copy and CTA are optional. Do not mark either typography field false because optional copy or a CTA is absent, uncertain, small, decorative, or outside the frame. Mark typographyWithinSafeFrame false only when the essential headline itself visibly breaches the frame. Also review anatomy, duplicated people/limbs/hands/fingers, merged or split scenes, fragmented composition, broken or floating objects, tiny/edge text, hierarchy, clutter, sparse layout and generic quality. Return fail only for an obvious unusable defect, warning for uncertainty or a notable quality issue, and pass for a coherent publication-ready design.`,
    input: [{ role: 'user', content: [{ type: 'input_image', image_url: image, detail: 'high' }] }]
  });
  let parsed;
  try { parsed = JSON.parse(response.output_text || ''); } catch { parsed = null; }
  return { ...normalizeArtworkAssessment(parsed, backgroundPolicy), frame };
}
