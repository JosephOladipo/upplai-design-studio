import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('FFmpeg Batch Reel normalizes a validated HTTP MP4 into the existing render asset contract',()=>{
  const client=fs.readFileSync('public/batch-reels.js','utf8'),server=fs.readFileSync('server.js','utf8');
  assert.doesNotMatch(client,/fetch\(data\.url\)/);assert.match(client,/response\.arrayBuffer\(\)/);assert.match(client,/new Blob\(\[bytes\],\{type:'video\/mp4'\}\)/);assert.match(client,/saveReelRenderAsset\(blob\)/);
  assert.match(server,/X-Upplai-Batch-Reel-Metadata/);assert.match(server,/Content-Type','video\/mp4'/);
});
