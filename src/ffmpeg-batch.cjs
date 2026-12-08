const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const validMotion = new Set(['default','static','zoom-in','zoom-out','pan-left','pan-right','pan-up','pan-down']);
const diagnostic = label => { if(process.env.UPPLAI_BATCH_DIAGNOSTICS==='1') console.log(`[Batch Reel ${Date.now()}] ${label}`); };
const executable = (name, configured) => configured || process.env[name] || name.toLowerCase();
function run(file, args, { timeout = 180000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { windowsHide: true, stdio: ['ignore','pipe','pipe'] }); let stderr='';
    const timer=setTimeout(()=>{child.kill();reject(new Error(`${path.basename(file)} timed out after ${timeout / 1000}s.`));},timeout);
    child.stderr.on('data', value=>{stderr+=value;}); child.on('error', error=>{clearTimeout(timer);reject(error);});
    child.on('close', code=>{clearTimeout(timer);code===0?resolve(stderr):reject(new Error(`${path.basename(file)} exited ${code}: ${stderr.slice(-1500)}`));});
  });
}
async function probe(file, ffprobe) {
  const child=spawn(ffprobe,['-v','error','-show_entries','format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate','-of','json',file],{windowsHide:true,stdio:['ignore','pipe','pipe']}); let out='',err='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);
  await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',code=>code===0?resolve():reject(new Error(`ffprobe exited ${code}: ${err}`)));}); return JSON.parse(out);
}
function motionFilter(motion, width, height, duration) {
  // Never insert the old navy letterbox.  A fitted foreground remains fully
  // visible over a blurred extension of the same approved artwork.
  const base=`split=2[bgsrc][fgsrc];[bgsrc]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=18:4[bg];[fgsrc]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`;
  if (!validMotion.has(motion) || motion==='static'||motion==='default') return `${base},fps=30`;
  const frames=Math.round(duration*30), zoom=motion==='zoom-out'?'max(1.08-on/${frames}*0.08,1)':'min(1+on/'+frames+'*0.08,1.08)';
  return `${base},zoompan=z='${zoom}':d=${frames}:s=${width}x${height}:fps=30`;
}
async function available(options={}) { try { await run(executable('UPPLAI_FFPROBE_PATH',options.ffprobe),['-version'],{timeout:10000}); await run(executable('UPPLAI_FFMPEG_PATH',options.ffmpeg),['-version'],{timeout:10000}); return true; } catch { return false; } }
async function render({ imagePath, audioPath='', outputPath, duration=8, width=1080, height=1920, motion='default', audio={} }, options={}) {
  if (!await available(options)) throw new Error('FFmpeg/FFprobe are unavailable to this server. Set UPPLAI_FFMPEG_PATH and UPPLAI_FFPROBE_PATH, or restart the server after updating PATH.');
  if (!Number.isFinite(duration)||duration<2||duration>3600) throw new Error('Batch Reel duration must be 2–3600 seconds.');
  if (![width,height].every(v=>Number.isInteger(v)&&v>=2&&v<=4096&&v%2===0)||width*height>8294400) throw new Error('Unsupported Batch Reel dimensions.');
  await fs.mkdir(path.dirname(outputPath),{recursive:true}); const ffmpeg=executable('UPPLAI_FFMPEG_PATH',options.ffmpeg), args=['-y','-loop','1','-framerate','30','-i',imagePath];
  const hasAudio=Boolean(audioPath); if(hasAudio) args.push('-stream_loop','-1','-ss',String(Math.max(0,Number(audio.startOffset)||0)),'-i',audioPath);
  args.push('-t',String(duration),'-filter:v',motionFilter(motion,width,height,duration));
  if(hasAudio) { const volume=Math.max(0,Math.min(1,Number(audio.volume??1))); const fadeIn=Math.max(0,Number(audio.fadeIn)||0),fadeOut=Math.max(0,Number(audio.fadeOut)||0); let af=`volume=${volume}`;if(fadeIn)af+=`,afade=t=in:st=0:d=${fadeIn}`;if(fadeOut)af+=`,afade=t=out:st=${Math.max(0,duration-fadeOut)}:d=${fadeOut}`;args.push('-filter:a',af,'-map','0:v:0','-map','1:a:0','-c:a','aac','-b:a','192k'); } else args.push('-map','0:v:0');
  args.push('-c:v','libx264','-preset','medium','-crf','20','-pix_fmt','yuv420p','-r','30','-threads','2','-movflags','+faststart',outputPath);
  diagnostic('FFmpeg process started'); await run(ffmpeg,args); diagnostic('FFmpeg process completed'); const meta=await probe(outputPath,executable('UPPLAI_FFPROBE_PATH',options.ffprobe)); diagnostic('FFprobe validation completed'); const video=meta.streams.find(s=>s.codec_type==='video'),sound=meta.streams.find(s=>s.codec_type==='audio'),actual=Number(meta.format.duration);
  if(!video||video.codec_name!=='h264'||video.width!==width||video.height!==height||Math.abs(actual-duration)>1/30||!Number(meta.format.size)) throw new Error(`FFprobe validation failed: expected ${width}×${height} ${duration}s H.264; got ${video?.width}×${video?.height} ${actual}s ${video?.codec_name}.`);
  if(hasAudio&&sound?.codec_name!=='aac') throw new Error(`FFprobe validation failed: expected AAC audio; got ${sound?.codec_name||'none'}.`); if(!hasAudio&&sound) throw new Error('FFprobe validation failed: silent Reel unexpectedly has audio.');
  return {duration:actual,width:video.width,height:video.height,videoCodec:video.codec_name,audioCodec:sound?.codec_name||'',bytes:Number(meta.format.size)};
}
module.exports={available,render};
