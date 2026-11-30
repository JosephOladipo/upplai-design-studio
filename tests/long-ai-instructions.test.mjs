import { normalizeAssistantInput } from '../src/content-assistant.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { AI_INSTRUCTION_LIMIT, instructionText } from '../src/instruction-limits.js';
import { defaultBrandKit, saveBrandKit, loadBrandKit, validateBrandKit } from '../src/brand-kit.js';
import { normalizeBrandContext } from '../src/ai-brand.mjs';
import { saveDesignPrompt, loadSavedDesignPrompts, renameDesignPrompt, duplicateDesignPrompt } from '../src/saved-design-prompts.js';
import { createManualRow, updateManualRow, saveCalendar, loadCalendar, importCalendarCsv } from '../src/calendar.js';
import { calendarRowToDesignInput } from '../src/design-controller.js';
import { directorInput } from '../src/ai-style.js';
import { createDesignPlan, mockPlan } from '../src/ai-design-director.mjs';
import { generateVisual, refineVisual } from '../src/openai-image.mjs';
import { assertPlanningCapacity, assertImagePromptCapacity } from '../src/ai-prompt-capacity.mjs';
import { normalizeCarouselContentInput } from '../src/carousel-content.mjs';
import { createCarouselGenerationCoordinator } from '../src/carousel-studio.mjs';
import { normalizeAiDesignerInput, planAiDesigner } from '../src/ai-designer-planner.mjs';
const longText = (label='post') => `  ${label}\n\t${'Line with formatting and 中文.\n'.repeat(2500)}`.slice(0,49_997) + '\n  ';
const memory = () => { const values = new Map();return { getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key) }; };
const baseInput = { headline:'Exact headline', supportingCopy:'Exact copy', cta:'Try now', visualStyle:'editorial', subjectType:'none', composition:'left', customDirection:'', renderMode:'visual-native-text' };
const brand = instruction => ({ brandName:defaultBrandKit.brandName,aiInstruction:instruction,colors:{...defaultBrandKit.colors},fonts:{...defaultBrandKit.fonts} });
const config = { mockMode:false,designModel:'gpt-5.6-luna',imageModel:'gpt-image-2.5-flare',size:'1024x1536' };
const pngBytes = Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(pngBytes);pngBytes.writeUInt32BE(1024,16);pngBytes.writeUInt32BE(1536,20);const png=pngBytes.toString('base64');
test('one 50,000-character contract preserves whitespace and rejects overflow without truncating',()=>{
  assert.equal(AI_INSTRUCTION_LIMIT,50000);const text=longText();assert.equal(text.length,50000);assert.equal(instructionText(text),text);assert.throws(()=>instructionText(text+'x'),/50,000/);assert.throws(()=>instructionText({}),/must be text/);
});
test('Brand instructions save and reload exactly; quota failure does not overwrite saved text',()=>{
  const previous=globalThis.localStorage,storage=memory();globalThis.localStorage=storage;
  try{const text=longText('brand'),kit={...structuredClone(defaultBrandKit),aiInstruction:text};assert.equal(validateBrandKit(kit),true);saveBrandKit(kit);assert.equal(loadBrandKit().aiInstruction,text);assert.equal(normalizeBrandContext(brand(text)).aiInstruction,text);assert.equal(normalizeAssistantInput({context:{brand:{aiInstruction:text}}}).context.brand.aiInstruction,text);assert.throws(()=>saveBrandKit({...kit,aiInstruction:text+'x'}),/50,000/);assert.equal(loadBrandKit().aiInstruction,text);
    const serialized=storage.getItem('upplai-design-studio-brand-kit');storage.setItem=()=>{throw Error('QuotaExceededError');};assert.throws(()=>saveBrandKit({...kit,aiInstruction:'replacement'}),/Quota/);assert.equal(storage.getItem('upplai-design-studio-brand-kit'),serialized);
  }finally{globalThis.localStorage=previous;}
});
test('Saved Design Prompts preserve all 50k characters across load, rename and duplicate',()=>{
  const storage=memory(),text=longText(),saved=saveDesignPrompt('Long prompt',text,storage);assert.equal(loadSavedDesignPrompts(storage)[0].prompt,text);renameDesignPrompt(saved.id,'Renamed',storage);const copy=duplicateDesignPrompt(saved.id,storage);assert.equal(copy.prompt,text);assert.equal(loadSavedDesignPrompts(storage)[0].prompt,text);assert.throws(()=>saveDesignPrompt('Too long',text+'x',storage),/50,000/);
});
test('Calendar creation, edit, persistence, CSV import and single-image handoff retain exact prompts',()=>{
  const text=longText(),input={date:'2026-10-22',headline:'Test',style:'openai-style',designPrompt:text},created=createManualRow(input);assert.equal(created.row.ai.designPrompt,text);const updated=updateManualRow(created.row,input).row,storage=memory();saveCalendar([updated],storage);assert.equal(loadCalendar(storage).rows[0].ai.designPrompt,text);assert.equal(calendarRowToDesignInput(updated).aiDesignPrompt,text);
  const csv=`Date,Headline,Design Prompt\n2026-10-22,Test,"${text.replaceAll('"','""')}"`;assert.equal(importCalendarCsv(csv).rows[0].ai.designPrompt,text);assert.match(createManualRow({...input,designPrompt:text+'x'}).errors.join(' '),/50,000/);assert.match(importCalendarCsv(csv.replace(text,text+'x')).errors[0].messages.join(' '),/50,000/);
});
test('Design Director receives both full instructions without changing the generated-plan schema',async()=>{
  const post=longText(),permanent=longText('brand'),input={...baseInput,customDirection:post,brandContext:brand(permanent)};let request;
  const plan=await createDesignPlan({config,input,client:{responses:{create:async value=>{request=value;return {status:'completed',output_text:JSON.stringify(mockPlan(baseInput))};}}}});
  assert.ok(plan.imagePrompt);assert.equal(JSON.parse(request.input).customDirection,post);assert.equal(JSON.parse(request.input).brandContext.aiInstruction,permanent);
  assert.equal(directorInput({aiDesignPrompt:post}).customDirection,post);assert.ok(mockPlan(input).imagePrompt);assert.equal(input.customDirection,post);
});
test('image generation and refinement send original brand and post instructions separately in both modes',async()=>{
  const post='  exact post\n\t'+ 'p'.repeat(7000)+'\n ',permanent='  exact brand\n\t'+'b'.repeat(7000)+'\n ',requests=[];
  const client={images:{generate:async request=>{requests.push(request);return {data:[{b64_json:png}]};},edit:async request=>{requests.push(request);return {data:[{b64_json:png}]};}},responses:{create:async()=>({output_text:JSON.stringify({backgroundCanvas:'pass',typographyWithinSafeFrame:true,criticalTextPresent:true})})}};
  for(const fullArtwork of [false,true]) {
  await generateVisual({config,client,plan:mockPlan(baseInput),copy:{...baseInput,customDirection:post},brandInstruction:permanent,quality:'draft',fullArtwork});
  await refineVisual({config,client,plan:mockPlan(baseInput),copy:{...baseInput,customDirection:post},brandInstruction:permanent,instruction:'Move the object',image:{buffer:Buffer.from(png,'base64'),mimetype:'image/png'},quality:'draft',fullArtwork});
  }
  for(const request of requests){assert.ok(request.prompt.includes(post));assert.ok(request.prompt.includes(permanent));assert.match(request.prompt,/PERMANENT BRAND AI INSTRUCTIONS/);assert.match(request.prompt,/POST-SPECIFIC DESIGN PROMPT/);assert.match(request.prompt,/DO NOT generate any logo/);}
});
test('50k source text blocks image generation/refinement with an actionable model warning, never a shortened call',async()=>{
  const post=longText(),input={...baseInput,customDirection:post};let calls=0;const client={images:{generate(){calls++;},edit(){calls++;}}};
  for(const fullArtwork of [false,true]){
    await assert.rejects(generateVisual({config,client,plan:mockPlan(baseInput),copy:input,fullArtwork,quality:'draft'}),error=>error.code==='MODEL_PROMPT_LIMIT'&&/32,000/.test(error.message)&&/unchanged/.test(error.message));
    await assert.rejects(refineVisual({config,client,plan:mockPlan(baseInput),copy:input,fullArtwork,instruction:'Refine',image:{buffer:Buffer.from(png,'base64'),mimetype:'image/png'},quality:'draft'}),error=>error.code==='MODEL_PROMPT_LIMIT');
  }assert.equal(calls,0);assert.equal(input.customDirection,post);
});
test('model-specific combined context checks account for UTF-8, output and schema overhead',()=>{
  assert.doesNotThrow(()=>assertPlanningCapacity({input:longText(),max_output_tokens:4000},config));assert.throws(()=>assertPlanningCapacity({input:longText()}, {...config,designContextTokens:8000}),/No content was removed/);assert.throws(()=>assertPlanningCapacity({input:'small'}, {...config,designModel:'unknown'}),/OPENAI_DESIGN_CONTEXT_TOKENS/);assert.throws(()=>assertImagePromptCapacity('x'.repeat(32001),config),/32,000/);
});
test('Carousel planning, project persistence and slide retry keep full instructions',async()=>{
  const post=longText(),permanent=longText('brand'),raw={topic:'A simple topic',slideCount:3,designMode:'full-ai-artwork',designDirection:post,brandContext:brand(permanent)},requests=[];
  const normalized=normalizeCarouselContentInput(raw);assert.equal(normalized.direction,post);assert.equal(normalized.brandContext.aiInstruction,permanent);
  const coordinator=createCarouselGenerationCoordinator({planContent:async input=>{assert.equal(input.designDirection,post);return {title:'Carousel',slides:Array.from({length:3},()=>({headline:'Slide'}))};},generateVisual:async ({input})=>{requests.push(input);return {assetRef:'carousel-visual:asset'};},persist:async project=>{assert.equal(JSON.parse(JSON.stringify(project)).designDirection,post);}});
  const project=await coordinator.generate(raw);await coordinator.retrySlide(project,0);for(const input of requests){assert.equal(input.designDirection,post);assert.equal(input.brandContext.aiInstruction,permanent);}
});
test('AI Designer carries the two original fields separately from generated copy and visual direction',async()=>{
  const text=longText(),input={rawCopy:'Explain a career idea',designPrompt:text,brandContext:brand(text)};const normalized=normalizeAiDesignerInput(input);assert.equal(normalized.designPrompt,text);assert.equal(normalized.brandContext.aiInstruction,text);const plan=await planAiDesigner({config:{mockMode:true},input});assert.equal(plan.designPrompt,text);assert.equal(plan.brandContext.aiInstruction,text);
});
test('HTTP accepts two full fields, rejects overflow and oversized bodies with explicit messages',async()=>{
  process.env.OPENAI_MOCK_MODE='true';const app=createRequire(import.meta.url)('../server.js'),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try{const base=`http://127.0.0.1:${server.address().port}`,post=longText(),input={...baseInput,customDirection:post,brandContext:brand(post)},send=body=>fetch(base+'/api/ai/design-plan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    let response=await send(input);assert.equal(response.status,200);const {planId}=await response.json();response=await fetch(base+'/api/ai/generate-visual',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({planId,quality:'draft'})});assert.equal(response.status,400);assert.equal((await response.json()).error.code,'MODEL_PROMPT_LIMIT');
    response=await send({...input,customDirection:post+'x'});assert.equal(response.status,400);assert.match((await response.json()).error.message,/50,000/);
    response=await send({...input,brandContext:brand(post+'x')});assert.equal(response.status,400);assert.match((await response.json()).error.message,/50,000/);
    response=await send({...input,unused:'x'.repeat(1024*1024)});assert.equal(response.status,413);assert.equal((await response.json()).error.code,'REQUEST_TOO_LARGE');
    const escaped={...input,customDirection:'\u0001'.repeat(50000),brandContext:brand('\u0002'.repeat(50000))};response=await send(escaped);assert.equal(response.status,200);
  }finally{await new Promise(r=>server.close(r));}
});
