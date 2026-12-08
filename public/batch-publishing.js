import { generateVideoCaptions } from './media-caption.js';
import { loadReelRenderAsset } from '/src/calendar-assets.js';
import { loadCalendar } from '/src/calendar.js';
import { loadCalendarAsset, saveMediaVariant, loadMediaVariant } from '/src/calendar-assets.js';
import { createBatch, loadBatches, saveBatch, batchSummary, prepareBatch, publishReadyBatch, calendarSchedule } from '/src/batch-production.mjs';
import { previewPngBlob } from '/src/export.js';
import { platformFitRecommendations, imageDimensions, initialResizeTransform, renderResizedImage } from '/src/media-resize.mjs';
import { formatPresets } from '/src/design-format.js';
import { normalizeDestination } from '/src/destination-registry.mjs';
import { captionSourceIdentity, captionFingerprint, resolveCaption, saveCaption } from '/src/caption-repository.js';

const q = id => document.getElementById(id);
const ui = { panel:q('publishing-batch'), summary:q('batch-publish-summary'), list:q('batch-publish-items'), status:q('batch-publish-status'), saved:q('batch-publish-saved'), add:q('batch-publish-add-post'), details:q('batch-technical-log') };
let active = null;
let batchDestinations = new Map();
const rows = () => [...(loadCalendar()?.rows || []),...Object.values(active?.videoSources||{})];
let busy=false;
const legacyKey='upplai-reel-publishing-batch:v1';
function importVideos(){
 if(busy)return;
 const draft=JSON.parse(localStorage.getItem(legacyKey)||'{"items":[]}');
 if(!draft.items.length)throw Error('No saved video drafts.');
 const existing=loadBatches().find(b=>b.items.some(i=>i.postId.startsWith('reel:')));
 if(existing && (!active||active.id!==existing.id)){if(!confirm('Open the existing video batch to preserve its delivery receipts?'))return;active=existing;}
 if(!active)active=createBatch([],[],{platforms:['instagram','facebook','tiktok']});
 active.videoSources ||= {};
 for(const video of draft.items){if(!video.mediaRef)continue;const id='reel:'+video.mediaRef;if(active.videoSources[id])continue;
 const row={id,inputFingerprint:video.mediaRef,headline:video.title||'Video',resultRef:video.mediaRef,video};active.videoSources[id]=row;
 const item=createBatch([row],[id],{platforms:['instagram','facebook','tiktok']}).items[0];
 for(const platform of item.platforms){const text=video.platformCaptions?.[platform];if(typeof text==='string'&&text.trim())item.captions[platform]={state:'ready',text};item.variants[platform]={state:'ready',assetRef:video.mediaRef};}
 item.state=item.platforms.every(p=>item.captions[p]?.text)?'ready':'not-prepared';active.items.push(item);active.itemIds.push(id);
 }persist();ui.status.textContent='Video drafts imported. Select publishing accounts and set a schedule.';
}

const platforms = () => [...document.querySelectorAll('#batch-publish-platforms input:checked')].map(input => input.value);
const technical = error => `${new Date().toISOString()} ${error}`;
const userError = message => /caption/i.test(message) ? 'Caption generation failed. Retry the caption when the provider is available.' : /design|asset|media/i.test(message) ? 'Original image unavailable. Open the post and regenerate or retry its media.' : /account|connected/i.test(message) ? 'Publishing account not connected. Connect an account, then retry.' : 'This item needs attention. Retry only the failed operation.';
export const formatBatchTimestamp = value => { const date=new Date(value); return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString(); };

async function loadBatchDestinations() {
  const host=q('batch-destinations-list'); const status=q('batch-destinations-status'); status.textContent='Discovering publishing accounts…'; host.replaceChildren();
  const [bufferResponse,zernioResponse]=await Promise.all([fetch('/api/buffer/channels').catch(()=>null),fetch('/api/zernio/connections').catch(()=>null)]);
  const buffer=bufferResponse?.ok?await bufferResponse.json():{channels:[],connections:[]}; const zernio=zernioResponse?.ok?await zernioResponse.json():{connections:[]}; const all=[];
  (buffer.channels||[]).forEach(account=>all.push(normalizeDestination(account,{provider:'buffer',connectionId:account.connectionId||'legacy',connectionName:(buffer.connections||[]).find(value=>value.id===account.connectionId)?.name})));
  await Promise.all((zernio.connections||[]).filter(connection=>connection.status==='connected').map(async connection=>{const response=await fetch(`/api/zernio/connections/${encodeURIComponent(connection.id)}/accounts`);if(response.ok)(await response.json()).accounts.forEach(account=>all.push(normalizeDestination(account,{provider:'zernio',connectionId:connection.id,connectionName:connection.name})));}));
  all.forEach(destination=>{const label=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.value=destination.id;input.checked=batchDestinations.has(destination.id);input.onchange=()=>input.checked?batchDestinations.set(destination.id,destination):batchDestinations.delete(destination.id);label.append(input,document.createTextNode(` ${destination.platform.toUpperCase()} · ${destination.name}${destination.username?` (@${destination.username})`:''} · ${destination.provider==='zernio'?'Zernio':'Buffer'} · ${destination.connectionName||destination.connectionId}`));host.append(label);});
  status.textContent=`${all.length} available destinations · ${batchDestinations.size} selected. Select the accounts to receive your posts.`;
}
async function prepareBatchDeliveryPlan() { if(!active) throw new Error('Choose Calendar posts before preparing destinations.'); if(!batchDestinations.size) throw new Error('Select at least one destination.'); const response=await fetch('/api/publishing/unified/prepare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:`batch-${active.id}`,destinations:[...batchDestinations.values()],mode:'shareNow',timezone:Intl.DateTimeFormat().resolvedOptions().timeZone})});const plan=await response.json();if(!response.ok)throw new Error(plan.error?.message||'Could not prepare batch destinations.');q('batch-destinations-status').textContent=`Prepared ${active.items.length * plan.deliveries.length} independent delivery operations (${active.items.length} posts × ${plan.deliveries.length} destinations). ${plan.warning||''}`;}

const previewUrls=new Set();
function render() { for(const url of previewUrls)URL.revokeObjectURL(url);previewUrls.clear();
  const saved = loadBatches();
  ui.saved.replaceChildren(new Option('Choose saved batch', ''), ...saved.map(batch => new Option(`${batch.items.length} posts · ${formatBatchTimestamp(batch.updatedAt)}`, batch.id)));
  ui.add.replaceChildren(new Option('Choose a Calendar post', ''), ...rows().filter(row => row.resultRef && !row.video).map(row => new Option(row.headline || row.id, row.id)));
  if (!active) { ui.list.replaceChildren(); ui.summary.textContent = 'Select Calendar posts, then use Send to Publish to prepare them here.'; return; }
  const info = batchSummary(active);
  ui.summary.textContent = `Selected posts: ${info.total} · Ready: ${info.ready} · Needs attention: ${info.needsAttention}`;
  ui.list.replaceChildren(...active.items.map(item => {
    const row = document.createElement('article'); row.className = `batch-post batch-${item.state}`;
    const title = document.createElement('strong'); title.textContent = item.headline || item.postId;
    const state = document.createElement('p'); state.textContent = `${item.state.replaceAll('-', ' ')} · ${item.platforms.join(', ') || 'no platforms'}`;
    row.append(title, state);
    if(active.videoSources?.[item.postId]){const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Video preview and captions';details.append(summary);let url;details.ontoggle=async()=>{if(!details.open||details.querySelector('video'))return;try{const blob=await loadReelRenderAsset(active.videoSources[item.postId].video.mediaRef);if(!blob?.size)throw Error('Video unavailable');if(!details.isConnected)return;url=URL.createObjectURL(blob);const v=document.createElement('video');v.controls=true;v.preload='metadata';v.src=url;v.style.maxWidth='240px';details.append(v);v.addEventListener('emptied',()=>URL.revokeObjectURL(url),{once:true});previewUrls.add(url);}catch(e){summary.textContent=e.message;}};for(const platform of item.platforms){const label=document.createElement('label');label.textContent=platform;const input=document.createElement('textarea');input.rows=3;input.value=item.captions[platform]?.text||'';input.disabled=busy||Object.values(item.published).some(r=>r.success);input.onchange=()=>{item.captions[platform]={state:'ready',text:input.value};item.state=item.platforms.every(p=>item.captions[p]?.text?.trim())?'ready':'not-prepared';active=saveBatch(active);};label.append(input);details.append(label);}row.append(details);}
    for(const [id,receipt] of Object.entries(item.published||{})){const line=document.createElement('p');line.textContent=id+': '+(receipt.success?(receipt.scheduled?'Scheduled':'Accepted'):receipt.error||'Failed');row.append(line);}
    for (const error of item.errors || []) { const readable = document.createElement('p'); readable.className='batch-item-error'; readable.textContent=userError(error); row.append(readable); ui.details.textContent += `${technical(`${item.postId}: ${error}`)}\n`; }
    if (item.errors?.length) { const retry=document.createElement('button'); retry.type='button'; retry.textContent='Retry item'; retry.onclick=()=>prepare(false, new Set([item.postId])); row.append(retry); }
    const remove=document.createElement('button'); remove.type='button'; remove.textContent='Remove'; remove.onclick=()=>{ if(busy)return; if(Object.values(item.published||{}).some(r=>r.success)){alert('Keep delivered items to preserve receipts.');return;} active={...active,items:active.items.filter(value=>value.postId!==item.postId),itemIds:active.itemIds.filter(id=>id!==item.postId)}; persist(); }; row.append(remove);
    return row;
  }));
}
function persist() { active=saveBatch(active); render(); }
function selectedRows(ids) { return rows().filter(row=>ids.has(row.id)); }
async function designBlob(row) { const asset=await loadCalendarAsset(row.resultRef); const html=asset?.html || asset?.slides?.[0]?.html; if (!html) throw new Error('Original image asset is unavailable.'); const host=document.createElement('div'); host.innerHTML=html; const preview=host.firstElementChild; if (!preview) throw new Error('Original image asset is invalid.'); return previewPngBlob(preview); }
const adapters = () => ({
  resolveCaption: async (row, platform) => row.video ? null : resolveCaption({ identity: captionSourceIdentity({ calendarId: row.id }), fingerprint: captionFingerprint(row), platform }),
  generateCaption: async (row, platform) => { if(row.video){const result=await generateVideoCaptions(row.video,[platform],{tone:q('batch-caption-tone').value,length:q('batch-caption-length').value,hashtags:'few'},q('batch-caption-instruction').value);return {text:result[platform]};} const response=await fetch('/api/ai/generate-caption',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'platform',platforms:[{id:platform,service:platform}],sourceCaption:'',instruction:q('batch-caption-instruction').value,controls:{tone:q('batch-caption-tone').value,length:q('batch-caption-length').value,hashtags:row.publishing?.hashtags||'none'},context:{headline:row.headline,supportingCopy:row.supportingCopy,cta:row.cta}})}); const data=await response.json(); if(!response.ok) throw new Error(data.error?.message||'Caption generation failed.'); const text=data.platformCaptions?.[platform]?.[0]?.text; if(!text) throw new Error('Caption generation returned no usable caption.'); saveCaption({identity:captionSourceIdentity({calendarId:row.id}),fingerprint:captionFingerprint(row),platform,text,source:'batch-generated',approved:true}); return {text,source:'batch-generated'}; },
  prepareVariant: async (row, platform) => { if(row.video)return {assetRef:row.video.mediaRef}; const blob=await designBlob(row); const source=await imageDimensions(blob); const preset=formatPresets.find(value=>value.id===platformFitRecommendations(platform,'image')[0])||formatPresets.find(value=>value.id==='portrait'); const variant=await renderResizedImage(blob,initialResizeTransform(source,preset,'fit')); const assetRef=`batch-resize:${row.id}:${platform}:${row.inputFingerprint||''}`; await saveMediaVariant(assetRef,{originalAssetRef:row.resultRef,blob:variant,preset:preset.id,platform}); return {assetRef,width:preset.width,height:preset.height}; },
  validate: async (row,item) => { if(!row.resultRef) throw new Error('A saved design is required before publishing.'); if(!item.platforms.length) throw new Error('Choose at least one platform.'); }
});
async function prepare(regenerate=false, onlyIds=null) { if(!active||busy) return; const original=active; if(onlyIds) active={...active,items:active.items.filter(item=>onlyIds.has(item.postId))}; ui.status.textContent='Preparing captions and platform sizes…'; ui.details.textContent=''; try { const prepared=await prepareBatch(active,rows(),adapters(),{regenerate,concurrency:2,onProgress:value=>{ active=value; render(); }}); active=onlyIds?{...original,items:original.items.map(item=>prepared.items.find(value=>value.postId===item.postId)||item)}:prepared; persist(); ui.status.textContent='Batch preparation complete.'; } catch(error) { active=original; ui.status.textContent=userError(error.message||''); ui.details.textContent=technical(error.message||String(error)); } }
const platformFor = channel => ({twitter:'x','twitter/x':'x','tik tok':'tiktok'})[String(channel.service||'').toLowerCase()]||String(channel.service||'').toLowerCase();
async function deliver(schedule){
 if(busy)return;if(!active?.items.length)throw Error('Import videos or select Calendar posts first.');
 const selected=[...batchDestinations.values()];if(!selected.length)throw Error('Refresh destinations and select accounts first.');
 const start=Date.parse(q('unified-start').value),interval=Number(q('unified-interval').value);const useStart=!!q('unified-start').value;
 const planned=structuredClone(active);let index=0;let count=0;
 for(const item of planned.items){if(['scheduled','published'].includes(item.state))continue;
 const targets=selected.filter(d=>item.platforms.includes(d.platform));if(!targets.length)throw Error('No matching account for '+item.headline);
 const old=Object.values(item.published||{});if(old.some(r=>r.success)&&!item.destinations?.length)throw Error('Legacy delivery receipts require manual reconciliation: '+item.headline);
 if(item.destinations?.length&&old.length&&JSON.stringify(item.destinations.map(d=>d.id).sort())!==JSON.stringify(targets.map(d=>d.id).sort()))throw Error('Keep the original accounts when retrying '+item.headline);
 item.destinations=targets;item.platforms=[...new Set(targets.map(d=>d.platform))];
 if(!item.platforms.every(p=>item.captions[p]?.text?.trim()&&item.variants[p]?.state==='ready'))throw Error('Prepare missing captions/media for '+item.headline);
 item.errors=[];item.state='ready';if(schedule){if(!old.length&&useStart)item.schedule=new Date(start+index*interval*60000).toISOString();if(!item.schedule||Date.parse(item.schedule)<=Date.now())throw Error('Set a future schedule for '+item.headline);}index++;count+=targets.filter(d=>!item.published[d.id]?.success).length;
 }
 if(!count)throw Error('No pending deliveries.');if(!confirm((schedule?'Schedule ':'Publish ')+count+' account deliveries?'))return;
 active=saveBatch(planned);busy=true;const disabled=[...ui.panel.querySelectorAll('button,input,select,textarea')];disabled.forEach(el=>el.disabled=true);
 const hosted=new Map();const journalKey='upplai-batch-submission-journal:v1';
 try{active=await publishReadyBatch(active,rows(),{publish:async(row,platform,item,d)=>{
 const key=active.id+':'+item.postId+':'+d.id;const journal=JSON.parse(localStorage.getItem(journalKey)||'{}');if(journal[key])throw Error('Previous submission uncertain. Check provider before retrying.');
 const ref=item.variants[platform].assetRef;let media=hosted.get(ref);if(!media){const blob=row.video?await loadReelRenderAsset(ref):(await loadMediaVariant(ref))?.blob;if(!blob?.size)throw Error('Saved media unavailable');const form=new FormData();form.append('media',blob,row.video?'reel.mp4':'artwork.png');const r=await fetch('/api/media/upload',{method:'POST',body:form});const data=await r.json();if(!r.ok||!data.media?.url?.startsWith('https://'))throw Error(data.error?.message||'Media upload failed');media={...data.media,resourceType:row.video?'video':'image'};hosted.set(ref,media);}
 const z=d.provider==='zernio';const text=item.captions[platform].text;const dueAt=item.schedule;const payload=z?{connectionId:d.connectionId,content:text,destinations:[{platform,providerAccountId:d.providerAccountId}],mediaItems:[{type:row.video?'video':'image',url:media.url}],requestId:await stableRequest(key),...(schedule?{scheduledFor:dueAt,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}:{})}:{text,tiktokTitle:item.headline,destinations:[{connectionId:d.connectionId,channelId:d.providerAccountId}],mode:schedule?'customScheduled':'shareNow',...(schedule?{dueAt}:{}),...(row.video?{media}:{mediaByDestination:{[d.connectionId+':'+d.providerAccountId]:media}})};
 journal[key]=true;localStorage.setItem(journalKey,JSON.stringify(journal));const response=await fetch(z?'/api/zernio/posts':'/api/publishing/posts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();const outcome=z?data:data.results?.[0];if(!response.ok||!(z?data.accepted:outcome?.success))throw Error(outcome?.error?.message||outcome?.error||data.error?.message||'Provider did not confirm acceptance; check provider before retrying.');return {scheduled:schedule,resultId:outcome.postId||outcome.id||''};
 }},{onProgress:value=>{active=saveBatch(value);ui.status.textContent='Submitting batch deliveries...';}});active=saveBatch(active);ui.status.textContent='Delivery finished. Review individual account receipts.';
 }finally{busy=false;disabled.forEach(el=>el.disabled=false);render();}
}
async function stableRequest(key){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));return 'batch-'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}

function open(ids, folderId='') { if(busy)return; const selected=new Set(ids); active=createBatch(rows(),selected,{platforms:platforms(),platformMode:q('batch-platform-existing').checked?'existing':'batch'}); active.sourceFolderId=folderId; persist(); ui.panel.hidden=false; document.querySelector('[data-publishing-tab="batch"]')?.click(); }
document.addEventListener('publishing:open-batch', event=>open(event.detail?.ids||[],event.detail?.folderId||''));
q('batch-generate-missing').onclick=()=>prepare(false); q('batch-regenerate').onclick=()=>prepare(true); q('batch-prepare-media').onclick=()=>prepare(false); q('batch-retry-failed').onclick=()=>prepare(false,new Set(active?.items.filter(item=>item.state==='needs-attention').map(item=>item.postId))); q('batch-publish-ready').onclick=()=>deliver(false).catch(error=>{ui.status.textContent=userError(error.message);ui.details.textContent=technical(error.message)}); q('batch-schedule').onclick=()=>deliver(true).catch(error=>{ui.status.textContent=error.message;ui.details.textContent=technical(error.message)}); q('batch-publish-add').onclick=()=>{if(!ui.add.value)return; if(busy)return;if(!active){open([ui.add.value]);return;}const added=createBatch(rows(),[ui.add.value],{platforms:platforms()}).items[0];if(added&&!active.itemIds.includes(added.postId)){active.items.push(added);active.itemIds.push(added.postId);persist();}}; ui.saved.onchange=()=>{if(busy)return;active=loadBatches().find(batch=>batch.id===ui.saved.value)||null;render();}; render();
q('batch-destinations-refresh').onclick=()=>loadBatchDestinations().catch(error=>{q('batch-destinations-status').textContent=error.message||'Could not load destinations.'});q('batch-destinations-prepare').onclick=()=>prepareBatchDeliveryPlan().catch(error=>{q('batch-destinations-status').textContent=error.message||'Could not prepare delivery plan.'});

const scheduling=document.createElement('section');scheduling.className='publishing-batch';scheduling.innerHTML='<h3>Unified batch scheduling</h3><button type="button" id="unified-import">Import saved video drafts</button><label>Start date and time <input id="unified-start" type="datetime-local"></label><label>Interval (minutes) <input id="unified-interval" type="number" min="1" max="10080" value="180"></label><p>Leave start empty to use existing Calendar schedules. Select accounts below, then Schedule Batch.</p>';ui.panel.prepend(scheduling);q('unified-import').onclick=()=>{try{importVideos();}catch(e){ui.status.textContent=e.message;}};
