import { instructionText } from './instruction-limits.js';
import { normalizeBrandContext } from './ai-brand.mjs';
import { assertPlanningCapacity } from './ai-prompt-capacity.mjs';
import { artworkInstructions, resolveVisualPolicy } from './artwork-policy.mjs';
const goals = ['educate', 'explain', 'tips', 'story', 'promote', 'thought-leadership'];
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const requestedCount = prompt => { const match = clean(prompt, 1600).match(/\b([3-9]|10)[\s-]*slide(?:s)?\b/i); return match ? Number(match[1]) : null; };
export const carouselStrategies = ['auto', 'educational', 'storytelling', 'problem-solution', 'step-by-step', 'checklist', 'myth-vs-fact', 'before-after', 'comparison', 'promotional'];
export const carouselSlideRoles = ['cover', 'problem', 'insight', 'educational', 'comparison', 'before-after', 'example', 'checklist', 'statistic', 'quote', 'solution', 'summary', 'cta'];
const rolesFor = (count, strategy = 'auto') => {
  const byStrategy = {
    educational: ['cover', 'problem', 'educational', 'example', 'summary', 'cta'],
    storytelling: ['cover', 'problem', 'insight', 'example', 'solution', 'cta'],
    'problem-solution': ['cover', 'problem', 'problem', 'insight', 'solution', 'cta'],
    'step-by-step': ['cover', 'educational', 'educational', 'educational', 'summary', 'cta'],
    checklist: ['cover', 'checklist', 'checklist', 'example', 'summary', 'cta'],
    'myth-vs-fact': ['cover', 'comparison', 'comparison', 'insight', 'summary', 'cta'],
    'before-after': ['cover', 'before-after', 'before-after', 'solution', 'summary', 'cta'],
    comparison: ['cover', 'comparison', 'comparison', 'example', 'summary', 'cta'],
    promotional: ['cover', 'problem', 'solution', 'example', 'summary', 'cta']
  };
  if (byStrategy[strategy]) return ['cover', ...byStrategy[strategy].slice(1, Math.max(1, count - 1)), count > 2 ? 'cta' : 'summary'].slice(0, count);
  const legacy = { 3: ['cover', 'insight', 'cta'], 5: ['cover', 'context', 'insight', 'list', 'cta'], 7: ['cover', 'context', 'insight', 'list', 'stat', 'conclusion', 'cta'], 10: ['cover', 'context', 'insight', 'list', 'visual', 'stat', 'insight', 'conclusion', 'list', 'cta'] };
  if (legacy[count]) return legacy[count];
  const roles = ['cover', 'context', 'problem', 'insight', 'steps', 'example', 'data', 'comparison', 'summary', 'cta'];
  return ['cover', ...roles.slice(1, Math.max(1, count - 1)), 'cta'].slice(0, count);
};

export function normalizeCarouselContentInput(value = {}) {
  const prompt = clean(value.prompt, 1600);
  const selectedCount = Number(value.slideCount);
  const slideCount = requestedCount(prompt) || (selectedCount >= 3 && selectedCount <= 10 ? selectedCount : 5);
  const topic = clean(value.topic, 1600) || prompt;
  return {
    prompt, topic,
    slideCount,
    goal: goals.includes(value.goal) ? value.goal : 'educate',
    direction: instructionText(value.designDirection ?? value.direction ?? ''),
    brandContext: value.brandContext ? normalizeBrandContext(value.brandContext) : null,
    renderMode: ['native', 'visual-native-text', 'full-ai-artwork'].includes(value.renderMode) ? value.renderMode : 'native',
    strategy: carouselStrategies.includes(value.strategy) ? value.strategy : 'auto',
    roles: rolesFor(slideCount, carouselStrategies.includes(value.strategy) ? value.strategy : 'auto'),
    brand: { name: clean(value.brand?.name, 120) }
  };
}

function mockSlide(role, topic, index, total) {
  const base = topic || 'Your topic';
  const copy = {
    cover: { headline: base, body: 'A practical guide with clear next steps.', cta: '' },
    context: { headline: 'Why this matters', body: `Start with the context behind ${base.toLowerCase()}.`, cta: '' },
    insight: { headline: 'Focus on the key idea', body: `Use one clear, practical insight about ${base.toLowerCase()}.`, cta: '' },
    list: { headline: 'Put this into practice', body: `Choose one action that moves ${base.toLowerCase()} forward.`, cta: '' },
    stat: { headline: 'The important takeaway', body: 'Use a qualitative insight unless a verified number was supplied.', cta: '' },
    visual: { headline: 'See the pattern', body: `Connect this point back to ${base.toLowerCase()} with a simple example.`, cta: '' },
    conclusion: { headline: 'Bring it together', body: `Apply these ideas consistently to improve ${base.toLowerCase()}.`, cta: '' },
    educational: { headline: `Learn one useful part of ${base}`, body: 'Explain one distinct idea in plain language.', cta: '' },
    checklist: { headline: 'Use this checklist', body: 'Keep each point short, specific, and actionable.', cta: '' },
    comparison: { headline: 'Compare the difference', body: 'Show a meaningful contrast using the supplied content.', cta: '' },
    'before-after': { headline: 'Before and after', body: 'Contrast the starting point and improved approach without inventing outcomes.', cta: '' },
    example: { headline: 'See it in practice', body: 'Use a concrete, source-supported example.', cta: '' },
    solution: { headline: 'A better next move', body: 'Offer one practical solution connected to the earlier problem.', cta: '' },
    summary: { headline: 'Keep these takeaways', body: 'Recap only the most useful distinct points.', cta: '' },
    cta: { headline: 'Your next step', body: `Save this guide and use one idea from it today.`, cta: 'Save this post' }
  }[role] || { headline: base, body: '', cta: '' };
  return { role, headline: copy.headline, body: copy.body, cta: copy.cta, order: index, total };
}

function validateResult(value, input) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.slides) || value.slides.length !== input.slideCount) throw new Error('Carousel generation returned an incomplete slide sequence.');
  return {
    title: clean(value.title, 180) || input.topic.slice(0, 180),
    description: clean(value.description, 700),
    strategy: input.strategy,
    communicationObjective: clean(value.communicationObjective, 240) || input.goal,
    targetAudience: clean(value.targetAudience, 240),
    centralCreativeConcept: clean(value.centralCreativeConcept, 600),
    artisticTreatment: clean(value.artisticTreatment, 400),
    continuityRequirements: clean(value.continuityRequirements, 600),
    slides: value.slides.map((slide, index) => ({
      role: carouselSlideRoles.includes(slide?.role) ? slide.role : input.roles[index], headline: clean(slide?.headline, 180), body: clean(slide?.body, 700), cta: clean(slide?.cta, 70), visualIntent: clean(slide?.visualIntent, 700), order: index
    }))
  };
}

export async function generateCarouselContent({ config, input, client }) {
  const safe = normalizeCarouselContentInput(input);
  if (!safe.topic) throw new Error('Add a carousel prompt, topic, or source text.');
  const visualPolicy = resolveVisualPolicy(safe.brandContext || {}, safe.direction, '');
  if (config.mockMode) return { title: safe.topic.slice(0, 180), description: `A ${safe.goal} carousel about ${safe.topic}.`, strategy: safe.strategy, communicationObjective: safe.goal, targetAudience: '', centralCreativeConcept: `One connected story about ${safe.topic}`, artisticTreatment: 'Role-led editorial campaign', continuityRequirements: 'Keep a shared palette, type hierarchy, lighting and visual motif while changing the focal composition on every slide.', slides: safe.roles.map((role, index) => ({ ...mockSlide(role, safe.topic, index, safe.roles.length), visualIntent: `Slide ${index + 1}: use a distinct ${role} composition that advances the story.` })) };
  if (!client) { const { default: OpenAI } = await import('openai'); client = new OpenAI({ apiKey: config.apiKey, maxRetries: 0, timeout: config.timeout }); }
  const request = { model: config.designModel, store: false, max_output_tokens: 3000, instructions: `Create one premium, connected social-media carousel campaign from the supplied source. Return valid JSON only: {"title":"","description":"","communicationObjective":"","targetAudience":"","centralCreativeConcept":"","artisticTreatment":"","continuityRequirements":"","slides":[{"role":"","headline":"","body":"","cta":"","visualIntent":""}]}. Exactly match slide count. Each slide must contribute a different part of the narrative; never repeat generic body copy or CTA. CTA is permitted only on a final CTA role or when explicitly requested. Cover uses a hook, comparison/before-after uses meaningful contrast, checklist uses scannable points, and statistics must be source-supported or qualitative. Include a slide-specific visual intent and reserve comfortable text-safe space away from edges and important subjects.\n\n${artworkInstructions(safe.brandContext || {}, safe.direction, '')}\n\nApply the selected visual policy (${visualPolicy.policy}) when choosing content framing; preserve every supplied source instruction.`, input: JSON.stringify({ task: 'carousel-campaign-plan', ...safe }) };
  assertPlanningCapacity(request, config);
  const response = await client.responses.create(request);
  return validateResult(JSON.parse(response.output_text || '{}'), safe);
}

export { goals };
