import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioLibrary, validateAudioFile, inspectAudioFile } from '../src/reel-music-library.mjs';
import { normalizeAudio, timelineAt, fingerprint } from '../src/reel-timeline.js';
import { createReelProject, createScene } from '../src/reel-project.mjs';
import { desiredAudioTime, soundtrackGain } from '../src/reel-media.js';
import { assertMp4Audio } from '../src/reel-renderer.js';
const file = (name='song.wav',type='audio/wav') => new File(['audio'],name,{type});
test('upload validates empty, oversized, unsupported files and MP3/WAV/M4A MIME variants',()=>{
  for(const [name,mime] of [['a.mp3','audio/mpeg'],['a.wav','audio/x-wav'],['a.m4a',''],['a.m4a','audio/x-m4a']])assert.ok(validateAudioFile(file(name,mime)));
  for(const value of [new File([],'empty.wav'),file('x.exe'),file('x.wav','image/png')])assert.throws(()=>validateAudioFile(value));
  const oversized=file();Object.defineProperty(oversized,'size',{value:101*1024*1024});assert.throws(()=>validateAudioFile(oversized),/100 MB/);
});
test('catalog persists metadata separately; reload, retrieval, rename, category, search, safe deletion and missing assets',async()=>{
  const records=new Map(),binaries=new Map();
  const options={list:async()=>[...records.values()],write:async(track,blob)=>{records.set(track.id,structuredClone(track));if(blob)binaries.set(track.assetRef,blob);},load:async ref=>binaries.get(ref),inspect:async()=>({duration:4,mime:'audio/wav'}),uuid:()=> 'stable'};
  const library=createAudioLibrary(options),blob=file(),track=await library.upload(blob);
  assert.equal(records.size,1);assert.equal(binaries.size,1);assert.equal(JSON.stringify(track).includes('audio/wav;base64'),false);
  const reloaded=createAudioLibrary(options);assert.equal((await reloaded.file(track.id)).size,blob.size);
  await reloaded.update(track.id,{title:'New name',category:'Voiceovers'});assert.equal((await reloaded.list('new','Voiceovers')).length,1);assert.equal((await reloaded.list('missing')).length,0);await assert.rejects(reloaded.update(track.id,{title:' '}),/name/);
  const project=createReelProject();project.audio=normalizeAudio({mode:'music',assetRef:track.assetRef});const restored=JSON.parse(JSON.stringify(project));assert.equal(restored.audio.assetRef,track.assetRef);
  await reloaded.remove(track.id);assert.deepEqual(await library.list(),[]);assert.ok(binaries.get(restored.audio.assetRef));await assert.rejects(reloaded.file(track.id),/no longer/);
  records.get(track.id).deletedAt=null;binaries.clear();await assert.rejects(library.file(track.id),/missing/);
  const broken=createAudioLibrary({...options,write:async()=>{throw Error('quota');}});await assert.rejects(broken.upload(blob),/quota/);
});
test('trim and fade envelope follow the same scene timeline used for preview and export',()=>{
  const p={...createReelProject(),scenes:[createScene({duration:8})]},audio=normalizeAudio({mode:'music',offset:2,trimEnd:8,volume:.8,fadeIn:2,fadeOut:2});
  assert.equal(soundtrackGain(timelineAt(p,0),audio,10),0);assert.equal(soundtrackGain(timelineAt(p,1),audio,10),.4);assert.equal(soundtrackGain(timelineAt(p,3),audio,10),.8);assert.equal(soundtrackGain(timelineAt(p,5),audio,10),.4);assert.equal(soundtrackGain(timelineAt(p,6),audio,10),0);
  assert.deepEqual(desiredAudioTime(timelineAt(p,7),audio,10),{time:8,active:false});
  p.audio=audio;const before=fingerprint(p);p.audio={...audio,fadeOut:1};assert.notEqual(fingerprint(p),before);
});
function box(type,...data){const payload=Buffer.concat(data),header=Buffer.alloc(8);header.writeUInt32BE(payload.length+8);header.write(type,4);return Buffer.concat([header,payload]);}
test('export requires a structural MP4 audio track and rejects silent/video-only or malformed containers',async()=>{
  const hdlr=Buffer.alloc(12);hdlr.write('soun',8);
  await assertMp4Audio(new Blob([box('moov',box('trak',box('mdia',box('hdlr',hdlr))))]));
  await assert.rejects(assertMp4Audio(new Blob([box('mdat',Buffer.from('soun'))])),/no audio track/);
  await assert.rejects(assertMp4Audio(new Blob([Buffer.from('invalid')])),/no audio track/);
});
