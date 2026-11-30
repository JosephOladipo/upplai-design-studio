import { instructionText } from './instruction-limits.js';
// Shared, browser-safe Carousel Studio project model and orchestration.  It has
// no DOM or storage dependency so Create and Calendar use the exact same path.
const clean = (value, max = 1200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const id = (prefix = 'carousel') => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const modes = new Set(['template', 'ai-assisted', 'full-ai-artwork']);

export const CAROUSEL_STUDIO_SCHEMA_VERSION = 2;
export const carouselDesignMode = value => ({ native: 'template', 'visual-native-text': 'ai-assisted', template: 'template', 'ai-assisted': 'ai-assisted', 'full-ai-artwork': 'full-ai-artwork' }[value] || 'full-ai-artwork');
export const providerRenderMode = value => ({ template: 'native', 'ai-assisted': 'visual-native-text', 'full-ai-artwork': 'full-ai-artwork' }[carouselDesignMode(value)]);

export function carouselSlideVisualContext(project, slide, input = {}) {
  const role = clean(slide?.role, 80) || 'content';
  const safeArea = role === 'cover'
    ? 'Use a strong hook hierarchy with a generous top and side text region. Put the hero subject or visual motif away from that region.'
    : role === 'cta'
      ? 'Use one clear closing action in the lower third. Keep the action large, calm and away from the edges; do not add extra CTAs.'
      : 'Use a deliberate asymmetric editorial grid with a protected text region and a distinct focal subject outside it.';
  const comparison = ['comparison', 'before-after'].includes(role);
  const roleDirection = {
    cover: 'Make this the campaign’s strongest first impression: one unmistakable visual idea and an immediate hook.',
    problem: 'Make the tension or obstacle tangible through a meaningful scene, object, contrast or metaphor.',
    solution: 'Show a credible resolution or transformation, not a generic decorative background.',
    comparison: 'Show a clear visual contrast between the two ideas without cramped labels.',
    'before-after': 'Use a coherent before/after transformation with obvious visual differentiation.',
    checklist: 'Use an organized, scannable composition with an illustrative motif; avoid a wall of tiny text.',
    statistic: 'Use a bold data-led focal composition; do not invent numerical claims.',
    cta: 'Close the story with confident visual resolution and one action only.'
  }[role] || 'Advance the campaign with a concrete, slide-specific visual story rather than a repeated template.';
  return [
    `CAROUSEL CAMPAIGN: ${clean(project?.campaignPlan?.centralCreativeConcept, 600) || clean(project?.artDirection?.visualConcept, 600)}`,
    `STRATEGY AND ROLE: ${clean(project?.strategy || input.strategy, 80) || 'auto'}; ${role}.`,
    `SLIDE-SPECIFIC VISUAL INTENT: ${clean(slide?.visualIntent, 700) || 'Create a distinct composition that advances the story.'}`,
    `ROLE DIRECTION: ${roleDirection}`,
    `COMPOSITION: ${safeArea} ${comparison ? 'A deliberate comparison may use two clearly related zones; make the contrast explicit and visually unified.' : 'Use one coherent scene and one main focal concept. Do not use split-screen, multi-panel, partitioned, or two-unrelated-scene layouts.'} Do not produce an almost-empty solid-color canvas, tiny centered copy, or a generic repeated layout.`,
    'INTEGRITY: Render anatomically correct people with normal hands, fingers, limbs and faces. Keep major objects complete, grounded and realistically proportioned. Avoid duplicated people, limbs, hands, fingers, objects, floating objects, fused geometry, fragmented scenes, repeated visual zones and random clutter.',
    input.creativeMode === 'premium-clean' ? 'PREMIUM CLEAN MODE: favor a simple, classy, high-end editorial campaign. Use restrained elements, generous intentional negative space, clean typography integration, a strong focal point and polished advertising finish; never turn simplicity into emptiness.' : '',
    clean(project?.artDirection?.continuityRules, 600),
    'Keep the palette, lighting and visual motif related to the campaign, while changing viewpoint, subject treatment and focal emphasis on each slide.'
  ].filter(Boolean).join('\n');
}

export function carouselRoles(count) {
  const middle = ['context', 'problem', 'insight', 'steps', 'example', 'data', 'comparison', 'summary'];
  return ['cover', ...middle.slice(0, Math.max(0, count - 2)), count > 2 ? 'cta' : 'closing'];
}

export function normalizeCarouselStudioInput(value = {}) {
  const requested = Number(value.slideCount);
  const slideCount = requested >= 3 && requested <= 10 ? requested : 5;
  const topic = clean(value.topic || value.prompt || value.rawCopy || value.headline, 1600);
  return {
    source: value.source === 'calendar' ? 'calendar' : 'manual',
    sourceIdentity: clean(value.sourceIdentity, 180), topic,
    supportingCopy: clean(value.supportingCopy || value.body, 1600),
    slideCount, goal: clean(value.goal, 80) || 'educate', strategy: clean(value.strategy, 80) || 'auto',
    designMode: carouselDesignMode(value.designMode || value.renderMode), creativeMode: value.creativeMode === 'premium-clean' ? 'premium-clean' : 'brand-guided',
    designDirection: instructionText(value.designPrompt ?? value.designDirection ?? value.direction ?? value.creativeDirection ?? ''),
    brandContext: value.brandContext && typeof value.brandContext === 'object' ? value.brandContext : {},
    logoSetting: value.logoSetting === false ? false : true,
    visualStyle: clean(value.visualStyle, 120), imageQuality: clean(value.imageQuality, 80),
    style: clean(value.style, 100) || 'minimal-editorial',
    carouselBlueprint: value.carouselBlueprint && Array.isArray(value.carouselBlueprint.slides) ? value.carouselBlueprint : null
  };
}

export function createCarouselArtDirection(input, blueprint = {}) {
  return {
    visualConcept: clean(blueprint.centralCreativeConcept, 600) || clean(input.designDirection, 500) || `A cohesive ${input.goal} carousel about ${input.topic}`,
    palette: input.brandContext?.colors ? JSON.stringify(input.brandContext.colors) : 'A cohesive message-appropriate palette',
    typographyDirection: 'Role-aware hierarchy with a protected text-safe region, generous internal padding, and breathing room between headline, supporting copy and CTA',
    imageryDirection: input.visualStyle || input.brandContext?.visualPreferences?.preferredStyles?.join(', ') || 'Message-appropriate high-quality visual language',
    geometry: 'Geometry and decorative treatment guided by the selected brand', spacing: 'Generous and consistent',
    visualMotif: 'A single repeated visual motif across every slide',
    compositionRules: '1080×1350. Keep all text and logos inside a role-aware safe region with generous top, side and bottom clearance. Keep faces, focal objects and important geometry outside that text region.',
    continuityRules: clean(blueprint.continuityRequirements, 600) || 'Keep palette, lighting, spacing, and subject treatment consistent between slides while varying perspective, focal point and composition',
    blueprintTitle: clean(blueprint.title, 180)
  };
}

export function createCarouselProject(inputValue, blueprint) {
  const input = normalizeCarouselStudioInput(inputValue);
  if (!input.topic) throw new Error('Add a carousel topic or source content.');
  if (!blueprint || !Array.isArray(blueprint.slides) || blueprint.slides.length !== input.slideCount) throw new Error('Carousel content planning returned an incomplete slide sequence.');
  const now = new Date().toISOString();
  const artDirection = createCarouselArtDirection(input, blueprint);
  return {
    id: id('carousel'), schemaVersion: CAROUSEL_STUDIO_SCHEMA_VERSION,
    source: input.source, sourceIdentity: input.sourceIdentity, title: clean(blueprint.title, 180) || input.topic,
    description: clean(blueprint.description, 700), topic: input.topic, goal: input.goal, strategy: clean(blueprint.strategy, 80) || input.strategy,
    campaignPlan: { communicationObjective: clean(blueprint.communicationObjective, 240) || input.goal, targetAudience: clean(blueprint.targetAudience, 240), centralCreativeConcept: clean(blueprint.centralCreativeConcept, 600), artisticTreatment: clean(blueprint.artisticTreatment, 400), continuityRequirements: clean(blueprint.continuityRequirements, 600) },
    brandContext: input.brandContext, slideCount: input.slideCount, designMode: input.designMode, designDirection: input.designDirection,
    style: input.style, artDirection, status: 'content-ready', versions: [], createdAt: now, updatedAt: now,
    slides: blueprint.slides.map((slide, index) => ({
      id: id('slide'), index, role: clean(slide.role, 80) || carouselRoles(input.slideCount)[index],
      content: { headline: clean(slide.headline, 180), body: clean(slide.body, 700), supportingText: clean(slide.supportingText, 400), cta: clean(slide.cta, 80) },
      visualIntent: clean(slide.visualIntent, 700) || `${slide.role || carouselRoles(input.slideCount)[index]}: advance the campaign with a distinct composition supporting ${clean(slide.headline, 180)}.`,
      assetRef: '', renderedHtml: '', status: 'planned', contentStatus: 'ready', visualStatus: 'pending', error: '', generationVersion: 0, updatedAt: now
    }))
  };
}

export function cloneCarouselProject(project) { return JSON.parse(JSON.stringify(project)); }

export function projectStatus(project) {
  const slides = Array.isArray(project?.slides) ? project.slides : [];
  if (!slides.length) return 'failed';
  if (slides.some(slide => slide.status === 'generating')) return 'generating';
  const failed = slides.filter(slide => slide.visualStatus === 'failed').length;
  const ready = slides.filter(slide => slide.visualStatus === 'ready').length;
  if (failed && ready) return 'partial';
  if (failed) return 'failed';
  return ready === slides.length ? 'ready' : 'design-ready';
}

function validateVisual(result, mode) {
  if (mode !== 'template' && !clean(result?.assetRef, 500)) throw new Error(`${mode === 'full-ai-artwork' ? 'Full AI Artwork' : 'AI-Assisted Design'} did not return a usable generated slide asset.`);
  return result || {};
}

export function createCarouselGenerationCoordinator({ planContent, generateVisual, persist = async () => {}, onProgress = () => {} } = {}) {
  const running = new Map();
  const generate = async rawInput => {
    const input = normalizeCarouselStudioInput(rawInput);
    const key = `${input.source}:${input.sourceIdentity || input.topic}:${input.designMode}:${input.slideCount}`;
    if (running.has(key)) return running.get(key);
    const operation = (async () => {
      onProgress({ status: 'planning', message: 'Planning carousel…' });
      const blueprint = await planContent({ ...input, renderMode: providerRenderMode(input.designMode) });
      let project = createCarouselProject(input, blueprint);
      await persist(project);
      onProgress({ status: 'content-ready', message: 'Content ready. Creating art direction…', project });
      for (let index = 0; index < project.slides.length; index += 1) {
        const slide = project.slides[index];
        slide.status = 'generating'; project.status = 'generating'; project.updatedAt = new Date().toISOString();
        onProgress({ status: 'generating', message: `Generating slide ${index + 1} of ${project.slides.length}…`, index, project });
        try {
          const output = input.designMode === 'template'
            ? { renderedHtml: 'native-template' }
            : await generateVisual({ input, project, slide, index });
          const valid = validateVisual(output, input.designMode);
          slide.assetRef = clean(valid.assetRef, 500);
          slide.renderedHtml = clean(valid.renderedHtml, 120) || (input.designMode === 'full-ai-artwork' ? '' : 'native-carousel-layout'); slide.qualityReview = clean(valid.qualityReview, 500);
          slide.visualStatus = 'ready'; slide.status = 'ready'; slide.error = ''; slide.generationVersion += 1;
        } catch (error) {
          slide.status = 'failed'; slide.visualStatus = 'failed'; slide.error = clean(error?.message || 'Slide visual generation failed.', 500);
        }
        slide.updatedAt = new Date().toISOString(); project.status = projectStatus(project); project.updatedAt = new Date().toISOString();
        await persist(project);
      }
      project.status = projectStatus(project); await persist(project);
      onProgress({ status: project.status, message: project.status === 'ready' ? 'Carousel ready.' : `${project.slides.filter(s => s.visualStatus === 'ready').length}/${project.slides.length} slides ready.`, project });
      return project;
    })();
    running.set(key, operation);
    try { return await operation; } finally { running.delete(key); }
  };
  const retrySlide = async (project, index, rawInput = {}) => {
    const input = normalizeCarouselStudioInput({ ...rawInput, ...project, designMode: project.designMode });
    const next = cloneCarouselProject(project); const slide = next.slides[index];
    if (!slide) throw new Error('Carousel slide is unavailable.');
    slide.status = 'generating'; slide.visualStatus = 'pending'; slide.error = ''; next.status = 'generating'; await persist(next);
    try {
      const output = input.designMode === 'template' ? { renderedHtml: 'native-template' } : await generateVisual({ input, project: next, slide, index });
      const valid = validateVisual(output, input.designMode); slide.assetRef = clean(valid.assetRef, 500); slide.renderedHtml = clean(valid.renderedHtml, 120) || (input.designMode === 'full-ai-artwork' ? '' : 'native-carousel-layout'); slide.qualityReview = clean(valid.qualityReview, 500); slide.status = 'ready'; slide.visualStatus = 'ready'; slide.generationVersion += 1;
    } catch (error) { slide.status = 'failed'; slide.visualStatus = 'failed'; slide.error = clean(error?.message || 'Slide visual generation failed.', 500); }
    slide.updatedAt = new Date().toISOString(); next.status = projectStatus(next); next.updatedAt = new Date().toISOString(); await persist(next); return next;
  };
  return { generate, retrySlide };
}
