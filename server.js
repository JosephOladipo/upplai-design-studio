const express = require('express');
const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs');

// Tiny .env loader so this project keeps zero runtime dependencies beyond Express.
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (let lineNumber = 0; lineNumber < lines.length; lineNumber += 1) {
    const trimmed = lines[lineNumber].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (key === 'BUFFER_CONNECTIONS_JSON' && value.startsWith('[')) {
      let depth = (value.match(/\[/g) || []).length - (value.match(/\]/g) || []).length;
      while (depth > 0 && lineNumber + 1 < lines.length) {
        lineNumber += 1;
        value += `\n${lines[lineNumber].trim()}`;
        depth += (lines[lineNumber].match(/\[/g) || []).length - (lines[lineNumber].match(/\]/g) || []).length;
      }
    }
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!(key in process.env)) process.env[key] = value;
  }
}


const { readConfig, qualityMap } = require('./src/ai-config.cjs');
const { randomUUID } = require('node:crypto');
const config = readConfig();
const app = express();
require('./src/access-control.cjs').installAccessControl(app);
const mediaTempDir = path.join(__dirname, '.media-tmp');
fs.mkdirSync(mediaTempDir, { recursive: true });
const batchReelDir = path.join(__dirname, '.batch-reel-outputs');
fs.mkdirSync(batchReelDir, { recursive: true });
const MAX_IMAGE_UPLOAD_BYTES = Number(process.env.MAX_IMAGE_UPLOAD_BYTES || 10 * 1024 * 1024);
const MAX_VIDEO_UPLOAD_BYTES = Number(process.env.MAX_VIDEO_UPLOAD_BYTES || 500 * 1024 * 1024);
const aiImageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const mediaUpload = multer({ storage: multer.diskStorage({ destination: mediaTempDir, filename: (_req, file, done) => done(null, `${Date.now()}-${randomUUID()}${path.extname(file.originalname || '')}`) }), limits: { fileSize: Math.max(MAX_IMAGE_UPLOAD_BYTES, MAX_VIDEO_UPLOAD_BYTES) } });
const batchReelUpload = multer({ storage: multer.diskStorage({ destination: mediaTempDir, filename: (_req, file, done) => done(null, `${Date.now()}-${randomUUID()}${path.extname(file.originalname || '')}`) }), limits: { fileSize: Math.max(MAX_IMAGE_UPLOAD_BYTES, 100 * 1024 * 1024) } });
const driveUpload = multer({ storage: multer.diskStorage({ destination: mediaTempDir, filename: (_req, file, done) => done(null, `${Date.now()}-${randomUUID()}${path.extname(file.originalname || '')}`) }), limits: { fileSize: MAX_VIDEO_UPLOAD_BYTES } });
const port = process.env.PORT || 3000;
let aiBusy = false;
const plans = new Map(); // Short-lived local plans; never persistent content storage.
app.use(['/api/ai/generate-caption', '/api/ai/generate-alt-text'], express.json({ limit: '16mb' }));
// Only AI design routes need two 50k instruction fields (including JSON escaping).
app.use(['/api/ai/design-plan', '/api/ai/generate-carousel-content', '/api/ai/ai-designer-plan'], express.json({ limit: '1mb' }));
app.use(express.json({ limit: '32kb' }));
app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'Upplai Design Studio', bufferConfigured: Boolean(process.env.BUFFER_API_KEY || process.env.BUFFER_CONNECTIONS_JSON), cloudinaryConfigured: Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET), mediaLimits: { imageBytes: MAX_IMAGE_UPLOAD_BYTES, videoBytes: MAX_VIDEO_UPLOAD_BYTES } }));
function storageRequest(req, res) {
  const configuredOrigin = normalizedOrigin(process.env.APP_ORIGIN), requestOrigin = normalizedOrigin(req.headers.origin), expectedOrigin = configuredOrigin || `${req.protocol}://${req.get('host')}`;
  if (req.headers.origin && requestOrigin !== expectedOrigin) { failure(res, 403, 'REQUEST_BLOCKED', 'Use the local application to manage Drive storage.'); return false; }
  return true;
}
app.get('/api/storage/drive/config', async (_req, res) => { const { driveConfiguration } = await import('./src/google-drive.mjs'); res.json(driveConfiguration()); });
app.get('/api/storage/drive/connections', async (req, res) => { if (!storageRequest(req,res)) return; try { const { listConnections } = await import('./src/google-drive.mjs'); res.json({ connections: await listConnections() }); } catch (error) { failure(res, 503, 'DRIVE_STORAGE_UNAVAILABLE', error.message); } });
app.get('/api/storage/drive/connections/:id/details', async (req, res) => { if (!storageRequest(req,res)) return; try { const { connectionDetails } = await import('./src/google-drive.mjs'); res.json({ connection: await connectionDetails(req.params.id) }); } catch (error) { failure(res, 503, 'DRIVE_DETAILS_FAILED', error.message); } });
app.get('/api/storage/drive/oauth/start', async (req, res) => { if (!storageRequest(req,res)) return; try { const { authorizationUrl } = await import('./src/google-drive.mjs'); res.json({ authorizationUrl: authorizationUrl(req.query.label) }); } catch (error) { failure(res, 503, 'DRIVE_NOT_CONFIGURED', error.message); } });
app.get('/api/storage/drive/oauth/callback', async (req, res) => { try { if (req.query.error) throw new Error(`Google authorization was not completed: ${req.query.error}.`); const { exchangeCode } = await import('./src/google-drive.mjs'); const connection = await exchangeCode({ code: req.query.code, state: req.query.state }); res.type('html').send(`<!doctype html><title>Drive connected</title><p>Google Drive connected as ${String(connection.email || connection.label).replace(/[<>&]/g, '')}. You can close this window.</p><script>window.opener?.postMessage({type:'upplai-drive-connected'},window.location.origin);</script>`); } catch (error) { res.status(400).type('html').send(`<!doctype html><title>Drive connection failed</title><p>${String(error.message || 'Drive authorization failed.').replace(/[<>&]/g, '')}</p>`); } });
app.patch('/api/storage/drive/connections/:id', express.json({ limit: '8kb' }), async (req, res) => { if (!storageRequest(req,res)) return; try { const { renameConnection } = await import('./src/google-drive.mjs'); res.json({ connection: await renameConnection(req.params.id, req.body?.label) }); } catch (error) { failure(res, 400, 'DRIVE_RENAME_FAILED', error.message); } });
app.delete('/api/storage/drive/connections/:id', async (req, res) => { if (!storageRequest(req,res)) return; try { const { disconnectConnection } = await import('./src/google-drive.mjs'); await disconnectConnection(req.params.id); res.status(204).end(); } catch (error) { failure(res, 400, 'DRIVE_DISCONNECT_FAILED', error.message); } });
app.get('/api/storage/drive/connections/:id/quota', async (req, res) => { if (!storageRequest(req,res)) return; try { const { quota } = await import('./src/google-drive.mjs'); res.json({ storageQuota: await quota(req.params.id) }); } catch (error) { failure(res, 503, 'DRIVE_QUOTA_FAILED', error.message); } });
app.post('/api/storage/drive/upload', (req,res,next) => driveUpload.single('media')(req,res,error => error ? failure(res, 400, 'INVALID_MEDIA', error.message) : next()), async (req,res) => { if (!storageRequest(req,res)) return; const file=req.file; if (!file) return failure(res,400,'INVALID_MEDIA','Choose a durable media file to upload.'); try { const { uploadMedia } = await import('./src/google-drive.mjs'); const media=await uploadMedia({ connectionId:req.body.connectionId, buffer:await fs.promises.readFile(file.path), name:req.body.name||file.originalname, mimeType:file.mimetype, checksum:req.body.checksum, contentType:req.body.contentType||'media' }); res.json({ uploaded:true, media }); } catch(error) { failure(res,503,'DRIVE_UPLOAD_FAILED',error.message); } finally { fs.unlink(file.path,()=>{}); } });
app.get('/api/storage/drive/media/:connectionId/:fileId', async (req,res) => { if (!storageRequest(req,res)) return; try { const { downloadMedia } = await import('./src/google-drive.mjs'); const media = await downloadMedia({ connectionId:req.params.connectionId, fileId:req.params.fileId }); res.set('content-type', media.mimeType).set('cache-control','no-store').end(media.buffer); } catch(error) { failure(res,404,'DRIVE_MEDIA_UNAVAILABLE',error.message); } });
app.post('/api/storage/backups', async (req,res) => { if (!storageRequest(req,res)) return; try { const { connectionId, backup } = req.body || {}; if (typeof connectionId !== 'string' || !backup || typeof backup !== 'object') return failure(res,400,'INVALID_BACKUP','Choose a Drive account and valid metadata backup.'); const { uploadMetadataBackup } = await import('./src/google-drive.mjs'); res.json({ backup:await uploadMetadataBackup({connectionId,backup}) }); } catch(error) { failure(res,503,'BACKUP_UPLOAD_FAILED',error.message); } });
app.get('/api/storage/backups', async (req,res) => { if (!storageRequest(req,res)) return; try { const { listConnections, listMetadataBackups } = await import('./src/google-drive.mjs'); const connections=await listConnections(); const results=await Promise.all(connections.map(async connection=>({ connection:{id:connection.id,label:connection.label,email:connection.email,userId:connection.userId}, backups:await listMetadataBackups(connection.id).catch(error=>({error:error.message}) ) }))); res.json({accounts:results}); } catch(error) { failure(res,503,'BACKUP_DISCOVERY_FAILED',error.message); } });
app.get('/api/storage/backups/:connectionId/:fileId', async (req,res) => { if (!storageRequest(req,res)) return; try { const { downloadMetadataBackup } = await import('./src/google-drive.mjs'); res.json({backup:await downloadMetadataBackup({connectionId:req.params.connectionId,fileId:req.params.fileId})}); } catch(error) { failure(res,404,'BACKUP_UNAVAILABLE',error.message); } });
function safeDestinations(body) {
  const legacy = Array.isArray(body.channelIds) ? body.channelIds.map(channelId => ({ connectionId: 'legacy', channelId })) : [];
  const values = Array.isArray(body.destinations) ? body.destinations : legacy;
  return values.filter(item => item && typeof item.connectionId === 'string' && item.connectionId.length <= 80 && typeof item.channelId === 'string' && item.channelId.length <= 160);
}
function safeTikTokTitle(value) { return typeof value === 'string' ? value.slice(0, 1000) : ''; }
function safeChannelTexts(value) { return value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(([id,text]) => typeof id === 'string' && id.length < 250 && typeof text === 'string' && text.trim() && text.length <= 8000).map(([id,text]) => [id,text.trim()])) : {}; }
function safeAccessibility(value) { const text = item => typeof item === 'string' ? item.trim().slice(0, 2000) : ''; return value && typeof value === 'object' ? { altTextMode: value.altTextMode === 'platform' ? 'platform' : 'generic', genericAltText: text(value.genericAltText), platformAltText: Object.fromEntries(Object.entries(value.platformAltText || {}).filter(([key]) => typeof key === 'string' && key.length < 250).map(([key,item]) => [key,text(item)])), carouselSlideAltText: Array.isArray(value.carouselSlideAltText) ? value.carouselSlideAltText.slice(0, 10).map(text) : [] } : {}; }
async function connections() { const { getBufferConnections } = await import('./src/buffer-connections.mjs'); return getBufferConnections(); }
function zernioPostFailure(res, error) {
  const diagnostic = error?.diagnostic && typeof error.diagnostic === 'object' ? error.diagnostic : {};
  const details = { method:diagnostic.method || null, path:diagnostic.path || '/v1/posts', durationMs:Number.isFinite(diagnostic.durationMs) ? diagnostic.durationMs : null, upstreamStatus:Number(diagnostic.upstreamStatus) || 0, upstreamRequestId:diagnostic.upstreamRequestId || null, responseBody:diagnostic.responseBody || null, errorName:diagnostic.errorName || null, networkCode:diagnostic.networkCode || null, networkMessage:diagnostic.networkMessage || null, parseError:diagnostic.parseError || null };
  console.error('[Zernio Post Failure]', { code:error?.code || 'ZERNIO_FAILED', message:error?.message || 'Zernio publishing failed.', ...details });
  const status = error?.code === 'AUTH' ? 401 : error?.code === 'RATE_LIMITED' ? 429 : error?.code === 'PERMISSION' ? 403 : error?.code === 'REQUEST_FAILED' ? 422 : 502;
  return failure(res, status, error?.code || 'ZERNIO_FAILED', error?.message || 'Zernio publishing failed.', details);
}
app.post('/api/publishing/posts', async (req,res) => {
  const body=req.body||{}; const validMode=['shareNow','customScheduled'].includes(body.mode); const destinations=safeDestinations(body); const channelTexts=safeChannelTexts(body.channelTexts); const accessibility=safeAccessibility(body.accessibility); const tiktokTitle=safeTikTokTitle(body.tiktokTitle); const safeUrl=value=>typeof value==='string'&&value.length<=2000&&/^https:\/\//i.test(value); const singleMedia=!body.media||safeUrl(body.media?.url); const carouselMedia=body.media?.type==='carousel'&&Array.isArray(body.media.items)&&body.media.items.length>=2&&body.media.items.length<=10&&body.media.items.every(item=>safeUrl(item?.url)&&item.resourceType==='image'); const requestedMediaByDestination=body.mediaByDestination&&typeof body.mediaByDestination==='object'?Object.entries(body.mediaByDestination):[]; const validDestinationImage=item=>item?.resourceType==='image'&&safeUrl(item?.url)&&['image/png','image/jpeg','image/webp'].includes(item?.mimeType)&&Number(item?.width)>0&&Number(item?.height)>0; const validDocumentItem=item=>item?.resourceType==='document'&&safeUrl(item?.url)&&item.mimeType==='application/pdf'&&typeof item.title==='string'&&item.title.trim()&&safeUrl(item?.thumbnailUrl); const invalidDestinationMedia=requestedMediaByDestination.some(([,item])=>!validDestinationImage(item)&&!validDocumentItem(item)); const mediaByDestination=Object.fromEntries(requestedMediaByDestination.filter(([key,item])=>key.length<250&&(validDestinationImage(item)||validDocumentItem(item))).map(([key,item])=>[key,validDestinationImage(item)?{url:item.url,resourceType:'image',mimeType:item.mimeType,width:Number(item.width),height:Number(item.height),bytes:Number(item.bytes)||undefined}:{url:item.url,resourceType:'document',mimeType:'application/pdf',title:item.title.trim().slice(0,120),thumbnailUrl:item.thumbnailUrl}]));
  if(!validMode||!destinations.length||typeof body.text!=='string'||!body.text.trim()) return failure(res,400,'INVALID_INPUT','Add content and select at least one channel.');
  if(body.media&&!(singleMedia||carouselMedia)) return failure(res,400,'INVALID_MEDIA','Choose valid public media before publishing.');
  if(invalidDestinationMedia) return failure(res,400,'INVALID_DESTINATION_MEDIA','A selected destination has invalid public media. Prepare its approved variant again.');
  if(body.mode==='customScheduled'&&(!body.dueAt||Number.isNaN(Date.parse(body.dueAt))||Date.parse(body.dueAt)<=Date.now())) return failure(res,400,'INVALID_SCHEDULE','Choose a future schedule time.');
  try { const { publishAcrossConnections }=await import('./src/buffer-connections.mjs'); const results=await publishAcrossConnections({connections:await connections(),destinations,text:body.text.trim(),channelTexts,tiktokTitle,accessibility,mode:body.mode,dueAt:body.mode==='customScheduled'?body.dueAt:undefined,media:body.media,mediaByDestination}); const accepted=results.filter(x=>x.success).length; res.status(accepted===results.length?200:accepted?207:502).json({published:accepted>0,accepted,failed:results.length-accepted,results}); }
  catch(error) { failure(res,error?.code==='NOT_CONFIGURED'||error?.code==='CONFIGURATION'?503:502,error?.code||'BUFFER_FAILED',error?.message||'Buffer publishing failed.'); }
});
app.get('/api/buffer/posts', async (req, res) => { const status=req.query.status; if(!['scheduled','sent'].includes(status)) return failure(res,400,'INVALID_INPUT','Choose scheduled or sent posts.'); try { const { aggregateBufferPosts }=await import('./src/buffer-connections.mjs'); const result=await aggregateBufferPosts({connections:await connections(),status}); res.json(result); } catch(error) { failure(res,error?.code==='NOT_CONFIGURED'||error?.code==='CONFIGURATION'?503:502,error?.code||'BUFFER_FAILED',error?.message||'Buffer posts are unavailable.'); } });
app.post('/api/buffer/posts/:id/reschedule', async (req,res) => { const dueAt=req.body?.dueAt; const connectionId=req.body?.connectionId; if(!dueAt||Number.isNaN(Date.parse(dueAt))||Date.parse(dueAt)<=Date.now()) return failure(res,400,'INVALID_SCHEDULE','Choose a future schedule time.'); try { const { findBufferConnection }=await import('./src/buffer-connections.mjs'); const { rescheduleBufferPost }=await import('./src/buffer-posts.mjs'); const connection=findBufferConnection(await connections(),connectionId||'legacy'); await rescheduleBufferPost({apiKey:connection.apiKey,id:req.params.id,dueAt}); res.json({updated:true}); } catch(error) { failure(res,error?.code==='NOT_FOUND'?404:502,error?.code||'BUFFER_FAILED',error?.message||'Buffer could not reschedule this post.'); } });
app.delete('/api/buffer/posts/:id', async (req,res) => { const connectionId=req.query.connectionId||req.body?.connectionId; try { const { findBufferConnection }=await import('./src/buffer-connections.mjs'); const { deleteBufferPost }=await import('./src/buffer-posts.mjs'); const connection=findBufferConnection(await connections(),connectionId||'legacy'); await deleteBufferPost({apiKey:connection.apiKey,id:req.params.id}); res.json({deleted:true}); } catch(error) { failure(res,error?.code==='NOT_FOUND'?404:502,error?.code||'BUFFER_FAILED',error?.message||'Buffer could not cancel this post.'); } });
app.get('/api/buffer/channels', async (_req,res) => { try { const { aggregateBufferChannels }=await import('./src/buffer-connections.mjs'); const result=await aggregateBufferChannels({connections:await connections()}); res.json({connected:result.channels.length>0,...result}); } catch(error) { failure(res,error?.code==='NOT_CONFIGURED'||error?.code==='CONFIGURATION'?503:502,error?.code||'BUFFER_FAILED',error?.message||'Buffer connection failed.'); } });
app.get('/api/zernio/connections', async (_req, res) => {
  const { getZernioConnections, connectionStatus } = await import('./src/zernio.mjs');
  const configured = getZernioConnections();
  const missing = [1, 2].filter(index => !configured.some(connection => connection.id === `zernio-${index}`)).map(index => ({ id:`zernio-${index}`, provider:'zernio', name:process.env[`ZERNIO_ACCOUNT_${index}_LABEL`] || `Zernio ${index}`, configured:false, status:'not-configured', accountCount:0 }));
  const connections = await Promise.all(configured.map(connection => connectionStatus(connection)));
  res.json({ connections:[...connections, ...missing], autoFailover:false });
});
app.get('/api/zernio/connections/:connectionId/accounts', async (req, res) => {
  const { getZernioConnections, listZernioAccounts } = await import('./src/zernio.mjs'); const connection=getZernioConnections().find(value=>value.id===req.params.connectionId);
  if(!connection) return failure(res,404,'NOT_CONFIGURED','This Zernio connection is not configured.');
  try { res.json({ connection:{id:connection.id,provider:'zernio',name:connection.name}, accounts:await listZernioAccounts(connection) }); }
  catch(error) { failure(res,error?.status===401?401:error?.status===429?429:502,error?.code||'ZERNIO_FAILED',error?.message||'Zernio account discovery failed.'); }
});
app.post('/api/publishing/unified/prepare', async (req, res) => {
  const body = req.body || {};
  const destinations = Array.isArray(body.destinations) ? body.destinations.filter(value => value && typeof value.id === 'string' && typeof value.provider === 'string' && typeof value.connectionId === 'string' && typeof value.providerAccountId === 'string').slice(0, 100) : [];
  if (body.mode === 'customScheduled' && (!body.dueAt || Number.isNaN(Date.parse(body.dueAt)) || Date.parse(body.dueAt) <= Date.now())) return failure(res, 400, 'INVALID_SCHEDULE', 'Choose a future schedule time.');
  try { const { prepareUnifiedPublishing } = await import('./src/publishing-orchestrator.mjs'); res.json(prepareUnifiedPublishing({ operationId: typeof body.operationId === 'string' && body.operationId.length <= 120 ? body.operationId : randomUUID(), destinations, mode: body.mode, dueAt: body.dueAt, timezone: body.timezone })); }
  catch (error) { failure(res, 400, error.code || 'INVALID_INPUT', error.message || 'Could not prepare publishing operation.'); }
});
app.post('/api/zernio/posts', async (req, res) => {
  const body=req.body||{}; const connectionId=typeof body.connectionId==='string'?body.connectionId.trim():''; const rawDestinations=Array.isArray(body.destinations)?body.destinations:[];
  if(!connectionId) return failure(res,400,'MISSING_CONNECTION','Choose a Zernio connection.');
  if(typeof body.content!=='string'||!body.content.trim()) return failure(res,400,'MISSING_CONTENT','Add a caption before publishing.');
  if(!rawDestinations.length) return failure(res,400,'MISSING_DESTINATIONS','Select at least one Zernio account.');
  const { normalizeZernioDestinations, getZernioConnections, listZernioAccounts, createZernioPost, zernioReceipt } = await import('./src/zernio.mjs');
  const destinations=normalizeZernioDestinations(rawDestinations);
  if(destinations.some(value=>!value.providerAccountId)) return failure(res,400,'INVALID_ACCOUNT','A selected Zernio account is missing its account ID. Refresh connections and select it again.');
  if(destinations.some(value=>!value.platform)) return failure(res,400,'MISSING_PLATFORM','A selected Zernio account is missing its platform. Refresh connections and select it again.');
  if(body.scheduledFor&&(!Number.isFinite(Date.parse(body.scheduledFor))||Date.parse(body.scheduledFor)<=Date.now())) return failure(res,400,'INVALID_SCHEDULE','Choose a future schedule time.');
  const safeUrl=value=>typeof value==='string'&&value.length<=2000&&/^https:\/\//i.test(value); const rawMedia=Array.isArray(body.mediaItems)?body.mediaItems:[];
  if(rawMedia.some(item=>!item||!['image','video','document'].includes(item.type)||!safeUrl(item.url))) return failure(res,400,'INVALID_MEDIA','Each Zernio media item needs a valid public HTTPS URL.');
  const mediaItems=rawMedia.slice(0,10).map(item=>({type:item.type,url:item.url}));
  try { const connection=getZernioConnections().find(value=>value.id===connectionId); if(!connection) return failure(res,404,'NOT_CONFIGURED','This Zernio connection is not configured.'); const accounts=await listZernioAccounts(connection); const owned=new Map(accounts.map(account=>[account.providerAccountId,account])); const invalid=destinations.find(destination=>!owned.has(destination.providerAccountId)||owned.get(destination.providerAccountId).platform!==destination.platform); if(invalid) return failure(res,400,'INVALID_DESTINATION','A selected Zernio account does not belong to this connection or platform. Refresh connections and select it again.'); const output=await createZernioPost(connection,{content:body.content.trim(),destinations,mediaItems,scheduledFor:body.scheduledFor,timezone:typeof body.timezone==='string'?body.timezone.slice(0,80):'UTC',requestId:typeof body.requestId==='string'?body.requestId.slice(0,120):randomUUID()}); const receipt=zernioReceipt(output,{scheduledFor:body.scheduledFor}); res.status(receipt.accepted?201:202).json({submitted:receipt.accepted,accepted:receipt.accepted,provider:'zernio',connectionId,postId:receipt.postId,providerStatus:receipt.providerStatus,deliveryStatus:receipt.deliveryStatus,platforms:destinations.map(destination=>destination.platform)}); }
  catch(error) { zernioPostFailure(res, error); }
});
function mediaFailure(error, file) {
  const status = Number(error?.http_code || error?.status || error?.response?.status || 0);
  const headers = error?.response?.headers || error?.headers || {};
  const upstream = error?.error?.message || error?.response?.body?.error?.message || error?.response?.data?.error?.message || headers['x-cld-error'] || headers['X-Cld-Error'] || error?.message || 'Upload failed.';
  const message = String(upstream).replace(/[\r\n]+/g, ' ').slice(0, 180);
  const lowered = message.toLowerCase();
  const code = error?.code === 'NOT_CONFIGURED' ? 'NOT_CONFIGURED' : error?.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : status === 401 || /api key|signature|authorization|authentication/i.test(lowered) ? 'AUTH' : status === 403 && /permission|not allowed|denied|restricted|disabled/i.test(lowered) ? 'PERMISSION' : status === 403 ? 'ACCOUNT_RESTRICTED' : /invalid|parameter|format|resource type/i.test(lowered) ? 'INVALID_PARAMETER' : /network|fetch|socket|timeout/i.test(lowered) ? 'NETWORK' : 'UPLOAD_FAILED';
  console.error('[Cloudinary Upload Error]', { category: code, status, message, errorName: error?.name || null, errorCode: error?.code || null, cloudinaryHeader: headers['x-cld-error'] || headers['X-Cld-Error'] || null, fileReceived: Boolean(file), mimeType: file?.mimetype || null, bytes: file?.size || 0, resourceType: file?.mimetype?.startsWith('video/') ? 'video' : file ? 'image' : null });
  const safeMessages = { NOT_CONFIGURED:'Cloudinary is not configured on this server.', FILE_TOO_LARGE:'Media file is too large.', AUTH:'Cloudinary authentication failed.', PERMISSION:'Cloudinary denied permission to upload media.', ACCOUNT_RESTRICTED:'Cloudinary rejected this upload. Check the safe server diagnostic for the account restriction reason.', INVALID_PARAMETER:'Cloudinary rejected the media upload parameters.', NETWORK:'Could not reach Cloudinary.', UPLOAD_FAILED:'Cloudinary upload failed.' };
  return { status: code === 'NOT_CONFIGURED' ? 503 : code === 'FILE_TOO_LARGE' ? 413 : code === 'AUTH' ? 401 : code === 'PERMISSION' || code === 'ACCOUNT_RESTRICTED' ? 403 : 502, code, message: safeMessages[code] };
}app.post('/api/media/upload', (req, res, next) => mediaUpload.single('media')(req, res, error => {
  if (error) { const safe = mediaFailure(error, req.file); return res.status(safe.status).json({ uploaded: false, error: { code: safe.code, message: safe.message } }); }
  next();
}), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ uploaded:false, error:{ code:'NO_FILE', message:'Choose one media file to upload.' } });
  const supported = ['image/png','image/jpeg','image/webp','video/mp4','video/quicktime','video/webm','application/pdf'];
  if (!supported.includes(file.mimetype)) { fs.unlink(file.path, () => {}); return res.status(415).json({ uploaded:false, error:{ code:'UNSUPPORTED_TYPE', message:'Use PNG, JPG, WebP, MP4, MOV, WebM, or PDF media.' } }); }
  const limit = file.mimetype.startsWith('video/') ? MAX_VIDEO_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
  if (file.size > limit) { fs.unlink(file.path, () => {}); return res.status(413).json({ uploaded:false, error:{ code:'FILE_TOO_LARGE', message:'This media file exceeds the configured upload limit.' } }); }
  try { const { uploadMedia } = await import('./src/cloudinary.mjs'); const media = await uploadMedia(file.path, file.mimetype); res.json({ uploaded:true, media }); }
  catch (error) { const safe = mediaFailure(error, file); res.status(safe.status).json({ uploaded:false, error:{ code: safe.code, message: safe.message } }); }
  finally { fs.unlink(file.path, () => {}); }
});app.get('/api/ai/status', (_req, res) => res.json({ configured: Boolean(config.apiKey), mockMode: config.mockMode,
  designModel: config.designModel, imageModel: config.imageModel, imageEngine: 'OpenAI Images API',
  defaultQuality: Object.keys(qualityMap).find(k => qualityMap[k] === config.quality) || 'draft', error: config.error }));
function failure(res, status, code, message, details) { res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } }); }
const batchDiagnostic = label => { if(process.env.UPPLAI_BATCH_DIAGNOSTICS==='1') console.log(`[Batch Reel ${Date.now()}] ${label}`); };
function sendMp4(res, file, headers = {}) { const binary=fs.readFileSync(file); if(!binary.length)throw new Error('MP4 output file is empty.'); res.status(200).set('Content-Type','video/mp4').set('Content-Length',String(binary.length)).set('Cache-Control','no-store').set(headers).end(binary); }
app.post('/api/batch-reels/render', (req,res,next) => batchReelUpload.fields([{name:'image',maxCount:1},{name:'audio',maxCount:1}])(req,res,error=>error?next(error):next()), async (req,res) => {
  batchDiagnostic('Server received multipart request');
  const image=req.files?.image?.[0], audio=req.files?.audio?.[0];
  if(!image || !/^image\/(png|jpeg|webp)$/i.test(image.mimetype)) return failure(res,400,'INVALID_SOURCE','Upload a PNG, JPEG, or WebP source design.');
  if(audio && !/^audio\//i.test(audio.mimetype)) return failure(res,400,'INVALID_AUDIO','Upload a supported audio asset.');
  let settings={}; try { settings=JSON.parse(req.body.settings||'{}'); } catch { return failure(res,400,'INVALID_SETTINGS','Batch Reel settings must be valid JSON.'); }
  const id=randomUUID(), output=path.join(batchReelDir,`${id}.mp4`);
  try { const { render }=require('./src/ffmpeg-batch.cjs'); const metadata=await render({imagePath:image.path,audioPath:audio?.path||'',outputPath:output,duration:Number(settings.duration)||8,width:Number(settings.width)||1080,height:Number(settings.height)||1920,motion:String(settings.motion||'default'),audio:settings.audio||{}}); batchDiagnostic('MP4 file read into Buffer'); sendMp4(res,output,{'X-Upplai-Batch-Reel-Id':id,'X-Upplai-Batch-Reel-Metadata':Buffer.from(JSON.stringify(metadata)).toString('base64url')}); batchDiagnostic('Binary response sent'); }
  catch(error) { fs.rmSync(output,{force:true}); failure(res,503,'BATCH_RENDER_FAILED',error.message); }
  finally { for(const file of [image,audio].filter(Boolean)) fs.rm(file.path,()=>{}); }
});
app.get('/api/batch-reels/output/:id.mp4', (req,res) => { const id=String(req.params.id||''); if(!/^[0-9a-f-]{36}$/i.test(id)) return res.sendStatus(404); const file=path.join(batchReelDir,`${id}.mp4`); if(!fs.existsSync(file)) return res.sendStatus(404); sendMp4(res,file); });
function normalizedOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const origin = new URL(value.trim()).origin;
    return /^https?:\/\//.test(origin) ? origin : '';
  } catch { return ''; }
}
function checkRequest(req, res, multipart = false, allowConcurrent = false) {
  const configuredOrigin = normalizedOrigin(process.env.APP_ORIGIN);
  const requestOrigin = normalizedOrigin(req.headers.origin);
  const expectedOrigin = configuredOrigin || `${req.protocol}://${req.get('host')}`;
  if (!(multipart ? req.is('multipart/form-data') : req.is('application/json')) || (req.headers.origin && requestOrigin !== expectedOrigin)) {
    failure(res, 403, 'REQUEST_BLOCKED', 'Use the local application to generate designs.'); return false;
  }
  if (config.error) { failure(res, 503, 'CONFIGURATION', config.error); return false; }
  if (!config.mockMode && !config.apiKey) { failure(res, 503, 'NOT_CONFIGURED', 'Add OPENAI_API_KEY on the server, or use OPENAI_MOCK_MODE=true.'); return false; }
  if (aiBusy && !allowConcurrent) { failure(res, 429, 'BUSY', 'A design request is already running. Please wait.'); return false; }
  return true;
}
function reportError(res, error) {
  if (['INSTRUCTION_LIMIT','MODEL_PROMPT_LIMIT','MODEL_CONTEXT_LIMIT','BRAND_CONFLICT'].includes(error?.code)) return failure(res, 400, error.code, error.message);
  if (/context_length|context_window|prompt.*too.long|max.*prompt/i.test(String(error?.code || '') + ' ' + String(error?.message || ''))) return failure(res, 400, 'MODEL_CONTEXT_LIMIT', 'The selected AI model rejected the combined prompt as too large. Your instructions are unchanged. Shorten them yourself before generating again.');
  // LOCAL DEBUG ONLY: log the upstream error to the server console.
  console.error('OPENAI GENERATION ERROR:', error);

  const timeout =
    /timeout|timed out/i.test(error?.name || '') ||
    error?.name === 'AbortError';

  failure(
    res,
    timeout ? 504 : 502,
    timeout ? 'TIMEOUT' : 'GENERATION_FAILED',
    timeout
      ? 'The generation request timed out. No automatic retry was made.'
      : 'Generation failed or returned invalid data. Check the local server console for details.'
  );
}
function validAssistantBody(value) {
  if (!value || typeof value !== 'object') return false;
  const textFields = [value.sourceCaption, value.instruction, value.context?.headline, value.context?.supportingCopy, value.context?.cta];
  return textFields.every(field => field === undefined || (typeof field === 'string' && field.length <= 4000));
}
async function assistantRoute(req, res, type) {
  // Caption and accessibility requests are independent of image/design generation.
  if (!checkRequest(req, res, false, true) || !validAssistantBody(req.body)) return;
  try {
    const { generateCaptionOptions, generateAltText } = await import('./src/content-assistant.mjs');
    const result = type === 'caption' ? await generateCaptionOptions({ config, input: req.body }) : await generateAltText({ config, input: req.body });
    res.json({ ...result, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
}
app.post('/api/ai/generate-caption', (req, res) => assistantRoute(req, res, 'caption'));
app.post('/api/ai/generate-alt-text', (req, res) => assistantRoute(req, res, 'alt'));
app.post('/api/ai/generate-carousel-content', async (req, res) => {
  if (!checkRequest(req, res)) return;
  aiBusy = true;
  try {
    const { generateCarouselContent, normalizeCarouselContentInput } = await import('./src/carousel-content.mjs');
    const input = normalizeCarouselContentInput(req.body);
    if (!input.topic) return failure(res, 400, 'INVALID_INPUT', 'Add a carousel prompt, topic, or source text.');
    const carousel = await generateCarouselContent({ config, input });
    res.json({ carousel, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.post('/api/ai/generate-multi-page-content', async (req, res) => {
  if (!checkRequest(req, res)) return;
  aiBusy = true;
  try {
    const { generateMultiPageContent, normalizeMultiPageContentInput } = await import('./src/multi-page-content.mjs');
    const input = normalizeMultiPageContentInput(req.body);
    if (!input.prompt) return failure(res, 400, 'INVALID_INPUT', 'Add a multi-page prompt or creative direction first.');
    const multiPage = await generateMultiPageContent({ config, input });
    res.json({ multiPage, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.post('/api/ai/direct-creative', (req,res,next) => aiImageUpload.single('image')(req,res,error=>error?failure(res,400,'INVALID_IMAGE','Reference must be under 10 MB.'):next()), async (req,res) => {
  if (!checkRequest(req,res,true)) return;
  if(req.file && !['image/png','image/jpeg','image/webp'].includes(req.file.mimetype)) return failure(res,400,'INVALID_IMAGE','Choose PNG, JPEG or WebP.');
  aiBusy=true;
  try { const input=JSON.parse(req.body.settings||'{}'); const {directCreative}=await import('./src/direct-creative.mjs'); res.json(await directCreative({config,input,image:req.file})); }
  catch(error){reportError(res,error);} finally{aiBusy=false;}
});

app.post('/api/ai/ai-designer-plan', async (req, res) => {
  if (!checkRequest(req, res)) return;
  aiBusy = true;
  try {
    const { planAiDesigner } = await import('./src/ai-designer-planner.mjs');
    const plan = await planAiDesigner({ config, input: req.body });
    res.json({ plan, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.post('/api/ai/design-plan', async (req, res) => {
  if (!checkRequest(req, res)) return;
  aiBusy = true;
  try {
    const { AI_INSTRUCTION_LIMIT } = await import('./src/instruction-limits.js');
    const { visualStyles, subjectTypes, compositions } = await import('./src/ai-plan.mjs');
    const input = req.body || {};
    const subjectType = input.subjectType === undefined ? 'auto' : input.subjectType;
    for (const [key, max] of Object.entries({ headline: 180, supportingCopy: 700, cta: 70, customDirection: AI_INSTRUCTION_LIMIT })) {
      if (typeof input[key] !== 'string' || input[key].length > max) return failure(res, 400, 'INVALID_INPUT', 'Invalid or excessive ' + key + ' (maximum ' + max.toLocaleString('en-US') + ' characters). Your text was not shortened.');
    }
    if (!input.headline.trim() || !visualStyles.includes(input.visualStyle) || !subjectTypes.includes(subjectType) || !['auto', ...compositions].includes(input.composition)) return failure(res, 400, 'INVALID_INPUT', 'Add a headline and choose valid design options.');
    const { normalizeBrandContext } = await import('./src/ai-brand.mjs');
    const brandContext = input.brandContext === undefined ? null : normalizeBrandContext(input.brandContext);
    if (input.brandContext !== undefined && !brandContext) return failure(res, 400, 'INVALID_INPUT', 'Invalid brand context.');
    const { createDesignPlan } = await import('./src/ai-design-director.mjs');
    if (input.visualContext !== undefined && (typeof input.visualContext !== 'string' || input.visualContext.length > 6000)) return failure(res,400,'INVALID_INPUT','Generated visual context must be at most 6,000 characters.');
    const sanitized = Object.fromEntries(['headline','supportingCopy','cta','customDirection','visualStyle','composition'].map(k => [k,input[k]]));
    sanitized.visualContext = input.visualContext || '';
    sanitized.brandingMode = ['prompt-only','brand-guided','strict-palette','brand-kit'].includes(input.brandingMode) ? input.brandingMode : 'brand-kit';
    sanitized.palette = Array.isArray(input.palette) ? input.palette.filter(value => /^#[0-9a-f]{6}$/i.test(value)).slice(0, 6) : [];
    sanitized.renderMode = input.renderMode === 'full-ai-artwork' ? 'full-ai-artwork' : 'visual-native-text';
    sanitized.subjectType = subjectType;
    if (brandContext) sanitized.brandContext = brandContext;
    const plan = await createDesignPlan({ config, input: sanitized });
    for (const [id, entry] of plans) if (entry.expires < Date.now()) plans.delete(id);
    if (plans.size >= 50) plans.delete(plans.keys().next().value);
    const planId = randomUUID();
   plans.set(planId, {
  plan,
  renderMode: sanitized.renderMode,
  headline: sanitized.headline,
  supportingCopy: sanitized.supportingCopy,
  cta: sanitized.cta,
  customDirection: sanitized.customDirection,
  visualContext: sanitized.visualContext,
  brandContext: sanitized.brandContext || null,
  brandingMode: sanitized.brandingMode,
  palette: sanitized.palette,
  expires: Date.now() + 24 * 60 * 60 * 1000
});
    res.json({ plan, planId, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.post('/api/ai/generate-visual', async (req, res) => {
  if (!checkRequest(req, res)) return;
  const entry = plans.get(req.body?.planId);
  if (!entry || entry.expires < Date.now()) return failure(res, 400, 'PLAN_EXPIRED', 'Generate a new design plan first. The previous plan has expired.');
  const quality = req.body.quality;
  if (!Object.hasOwn(qualityMap, quality)) return failure(res, 400, 'INVALID_QUALITY', 'Choose Draft, Standard or Premium.');
  aiBusy = true;
  try {
    const { generateVisual } = await import('./src/openai-image.mjs');
    let targetCanvas = null;
    if (req.body.format) {
      const { normalizeFormat } = await import('./src/design-format.js');
      try { targetCanvas = normalizeFormat(req.body.format.id, req.body.format.width, req.body.format.height); }
      catch (error) { return failure(res, 400, 'INVALID_FORMAT', error.message); }
      if (entry.renderMode !== 'full-ai-artwork') return failure(res, 400, 'INVALID_FORMAT', 'Editable designs resize locally.');
    }
    const result = await generateVisual({ config, plan: entry.plan, quality, fullArtwork: entry.renderMode === 'full-ai-artwork', copy: { ...entry, firstGeneration: req.body?.firstGeneration === true }, brandInstruction: entry.brandContext?.aiInstruction || '', targetCanvas, reviewOnly: req.body?.qualityReviewOnly === true, skipQualityReview: req.body?.skipQualityReview === true });
    res.json({ ...result, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.post('/api/ai/ai-designer-reference', (req, res, next) => aiImageUpload.single('image')(req, res, error => {
  if (error) return failure(res, 400, 'INVALID_IMAGE', 'Choose one PNG, JPG, or WebP reference image under 10 MB.');
  next();
}), async (req, res) => {
  if (!checkRequest(req, res, true)) return;
  if (!req.file || !['image/png','image/jpeg','image/webp'].includes(req.file.mimetype)) return failure(res, 400, 'INVALID_IMAGE', 'Choose a PNG, JPG, or WebP reference image.');
  let planned; try { planned = JSON.parse(req.body?.plan || ''); } catch { return failure(res, 400, 'INVALID_INPUT', 'AI Designer requires a valid reviewed plan.'); }
  const usage = ['style_inspiration','feature_subject','layout_inspiration','supporting_visual'].includes(req.body?.referenceUsage) ? req.body.referenceUsage : null;
  if (!usage || !planned?.headline || !['native','full_ai'].includes(req.body?.textMode)) return failure(res, 400, 'INVALID_INPUT', 'Choose a reference usage and reviewed AI Designer plan.');
  aiBusy = true;
  try {
    const { mockPlan } = await import('./src/ai-design-director.mjs');
    const { refineVisual } = await import('./src/openai-image.mjs');
    const usageInstruction = { style_inspiration:'Use this reference only for visual mood, lighting, spacing, texture and broad visual language. Do not copy logos, trademarks, or an exact protected identity.', feature_subject:'Use the visible subject from this reference as the visual subject where possible. Preserve the subject; do not replace it with an invented unrelated one.', layout_inspiration:'Use this reference only as layout and hierarchy inspiration while preserving supplied copy and selected brand constraints.', supporting_visual:'Use this reference as a secondary supporting visual, never as the dominant layout driver.' }[usage];
    const fullArtwork = req.body.textMode === 'full_ai';
    const plan = mockPlan({ headline: String(planned.headline).slice(0, 180), supportingCopy: String(planned.body || '').slice(0, 700), cta: String(planned.cta || '').slice(0, 70), customDirection: [String(planned.visualDirection || '').slice(0, 600), usageInstruction].filter(Boolean).join('\n'), visualStyle: 'editorial', subjectType: 'auto', composition: 'center' });
    const { instructionText } = await import('./src/instruction-limits.js');
    const { normalizeBrandContext } = await import('./src/ai-brand.mjs');
    const brandContext = planned.brandContext ? normalizeBrandContext(planned.brandContext) : null;
    const copy = { headline: plan.headline, supportingCopy: plan.supportingCopy, cta: plan.cta, customDirection: instructionText(planned.designPrompt ?? ''), visualContext: `${planned.visualDirection || ''}\n${usageInstruction}` };
    const result = await refineVisual({ config, plan, quality: 'standard', image: req.file, instruction: usageInstruction, copy, brandInstruction: brandContext?.aiInstruction || '', fullArtwork });
    res.json({ ...result, plan, referenceUsage: usage, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.post('/api/ai/refine-visual', (req, res, next) => aiImageUpload.single('image')(req, res, error => {
  if (error) return failure(res, 400, 'INVALID_IMAGE', 'Choose a PNG, JPG, or WebP visual under 10 MB.');
  next();
}), async (req, res) => {
  if (!checkRequest(req, res, true)) return;
  const entry = plans.get(req.body?.planId);
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
  const quality = req.body?.quality;
  if (!entry || entry.expires < Date.now()) return failure(res, 400, 'PLAN_EXPIRED', 'Generate a new design plan first. The previous plan has expired.');
  if (!instruction || instruction.length > 1200) return failure(res, 400, 'INVALID_INPUT', 'Add a refinement instruction of up to 1,200 characters.');
  if (!Object.hasOwn(qualityMap, quality)) return failure(res, 400, 'INVALID_QUALITY', 'Choose Draft, Standard or Premium.');
  if (!req.file || !['image/png','image/jpeg','image/webp'].includes(req.file.mimetype)) return failure(res, 400, 'INVALID_IMAGE', 'Choose a PNG, JPG, or WebP visual to refine.');
  aiBusy = true;
  try {
    const { refineVisual } = await import('./src/openai-image.mjs');
    let targetCanvas = null;
    if (req.body.format) {
      const { normalizeFormat } = await import('./src/design-format.js');
      try { const format = JSON.parse(req.body.format); targetCanvas = normalizeFormat(format.id, format.width, format.height); }
      catch (error) { return failure(res, 400, 'INVALID_FORMAT', error.message); }
    }
    const result = await refineVisual({ config, plan: entry.plan, quality, image: req.file, instruction, copy: entry, brandInstruction: entry.brandContext?.aiInstruction || '', fullArtwork: entry.renderMode === 'full-ai-artwork', targetCanvas, reviewOnly: req.body?.qualityReviewOnly === 'true' });
    res.json({ ...result, mockMode: config.mockMode });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});app.post('/api/reels/plan', async (req,res) => { const content=String(req.body?.content||'').trim(); const targetDuration=Number(req.body?.targetDuration||30); const style=String(req.body?.style||'educational'); if(!content) return failure(res,400,'INVALID_INPUT','Add Reel topic or content.'); try { const { planReel }=await import('./src/reel-planner.mjs'); res.json({ plan: await planReel({config,content,targetDuration,style}) }); } catch(error) { failure(res,502,'REEL_PLAN_FAILED',error?.message||'Reel planning failed.'); } });

// Smart Adaptation always receives the approved local image as the edit
// reference. It has no browser credentials and is only reached after the UI's
// explicit paid-operation confirmation.
app.post('/api/adaptation/ai', (req, res, next) => aiImageUpload.single('image')(req, res, error => {
  if (error) return failure(res, 400, 'INVALID_IMAGE', 'Choose one PNG, JPG, or WebP artwork under 10 MB.');
  next();
}), async (req, res) => {
  if (!checkRequest(req, res, true)) return;
  if (aiBusy) return failure(res, 429, 'AI_BUSY', 'Another image adaptation is in progress. Wait for it to complete.');
  const method = req.body?.method;
  if (!['ai-canvas', 'ai-redesign'].includes(method)) return failure(res, 400, 'INVALID_METHOD', 'Choose AI Canvas Adaptation or AI Full Redesign.');
  if (!req.file || !['image/png', 'image/jpeg', 'image/webp'].includes(req.file.mimetype)) return failure(res, 400, 'INVALID_IMAGE', 'Choose a PNG, JPG, or WebP artwork.');
  let target, copy, brand;
  try { target = JSON.parse(req.body?.target || ''); copy = JSON.parse(req.body?.copy || '{}'); brand = JSON.parse(req.body?.brand || '{}'); } catch { return failure(res, 400, 'INVALID_INPUT', 'Adaptation details are malformed.'); }
  const width = Number(target?.width), height = Number(target?.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 320 || width > 4096 || height > 4096) return failure(res, 400, 'INVALID_FORMAT', 'Choose valid target dimensions.');
  const quality = Object.hasOwn(qualityMap, req.body?.quality) ? req.body.quality : 'standard';
  const instruction = String(req.body?.instruction || '').trim().slice(0, 1200);
  const normalizedBrand = (await import('./src/ai-brand.mjs')).normalizeBrandContext(brand);
  const approvedCopy = { headline: String(copy.headline || '').slice(0, 300), supportingCopy: String(copy.supportingCopy || copy.body || '').slice(0, 900), cta: String(copy.cta || '').slice(0, 140), customDirection: instruction, brandContext: normalizedBrand };
  aiBusy = true;
  try {
    const { mockPlan } = await import('./src/ai-design-director.mjs'); const { refineVisual } = await import('./src/openai-image.mjs');
    const plan = mockPlan({ ...approvedCopy, visualStyle: String(copy.visualStyle || 'editorial').slice(0, 80), subjectType: 'auto', composition: 'center' });
    const requested = method === 'ai-redesign' ? 'Create a fresh intentional platform composition from this approved artwork reference. Preserve every approved headline, supporting copy and CTA exactly; preserve subject identity, visual style, brand palette and native logo placement. Do not invent or replace a logo.' : 'Adapt this approved artwork to the target canvas. Extend backgrounds and recompose visual elements where required. Preserve every approved headline, supporting copy and CTA exactly, subject identity, visual style, brand palette and native logo placement. Do not stretch or merely pad the original.';
    const result = await refineVisual({ config, plan, quality, image: req.file, instruction: [requested, instruction].filter(Boolean).join('\n'), copy: approvedCopy, brandInstruction: String(normalizedBrand?.aiInstruction || '').slice(0, 1200), fullArtwork: true, targetCanvas: { id: 'custom', width, height }, reviewOnly: true });
    res.json({ image: result.image, method, target: { width, height }, mockMode: config.mockMode, requiresManualReview: true, apiAssessment: result.artworkAcceptance || null });
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});

app.post('/api/reels/visual', async (req, res) => {
  if (!checkRequest(req, res)) return;
  const scene = req.body?.scene;
  if (!scene || typeof scene !== 'object') return failure(res, 400, 'INVALID_INPUT', 'Choose a Reel scene.');
  const { normalizeBrandContext } = await import('./src/ai-brand.mjs');
  const brandContext = req.body?.brandContext === undefined ? null : normalizeBrandContext(req.body.brandContext);
  if (req.body?.brandContext !== undefined && !brandContext) return failure(res, 400, 'INVALID_INPUT', 'Invalid brand context.');
  aiBusy = true;
  try {
    const { reelVisualPrompt } = await import('./src/reel-visuals.mjs');
    const { mockPlan } = await import('./src/ai-design-director.mjs');
    const { generateVisual } = await import('./src/openai-image.mjs');
    const copy = { headline: String(scene.headline || 'Reel visual').slice(0, 180), supportingCopy: '', cta: '', customDirection: String(scene.visualDirection || '').slice(0, 600), visualStyle: 'editorial', subjectType: 'auto', composition: 'center', brandContext };
    const plan = mockPlan(copy);
    plan.imagePrompt = reelVisualPrompt(scene);
    res.json(await generateVisual({ config, plan, quality: 'draft', copy, brandInstruction: brandContext?.aiInstruction || '' }));
  } catch (error) { reportError(res, error); }
  finally { aiBusy = false; }
});
app.use('/api', (_req, res) => failure(res, 404, 'API_NOT_FOUND', 'This API endpoint is unavailable. Restart the local app and try again.'));
// Only browser modules are public; server-only modules stay private.
const browserSafeMjs = new Set(['/ai-plan.mjs', '/destination-registry.mjs', '/publishing-handoff.mjs', '/linkedin-carousel-document.mjs', '/carousel-studio.mjs', '/carousel-corrections.mjs', '/reel-music-library.mjs', '/audio-library-service.mjs', '/reel-project.mjs', '/reel-planner.mjs', '/reel-design-adapter.mjs', '/reel-source-conversion.mjs', '/media-resize.mjs', '/resize-editor.mjs', '/platform-adaptation.mjs', '/smart-adaptation-workspace.mjs', '/smart-adaptation-batch.mjs', '/logo-settings.mjs', '/batch-production.mjs', '/batch-reel.mjs']);
app.use('/src', (req, res, next) => {
  if (!/^\/[a-z-]+\.js$/.test(req.path) && req.path !== '/artwork-policy.mjs' && !browserSafeMjs.has(req.path)) return res.sendStatus(404);
  next();
}, express.static(path.join(__dirname, 'src')));
app.use(express.static(path.join(__dirname, 'public')));
app.use((error, _req, res, _next) => { const details={name:error?.name||'Error',code:error?.code||'',message:String(error?.message||'').slice(0,1000),stack:String(error?.stack||'').split('\n').slice(0,5).join('\n')}; console.error('[Server request error]',details); if(res.headersSent)return res.destroy(error); if(error?.type==='entity.too.large')return failure(res,413,'REQUEST_TOO_LARGE','This request exceeds the allowed body size. Your instructions have not been shortened. Reduce the request size and try again.'); if(error?.type==='entity.parse.failed')return failure(res,400,'INVALID_JSON','Invalid JSON request.'); return failure(res,500,'INTERNAL_REQUEST_ERROR','The server could not complete this request.',details); });
if (require.main === module) app.listen(port, '0.0.0.0', () => {
  console.log('Upplai Design Studio: http://localhost:' + port);
  console.log(config.mockMode ? 'Mock Mode — No API Usage' : 'OpenAI live mode: requests only after an explicit generation action.');
});
module.exports = app;
