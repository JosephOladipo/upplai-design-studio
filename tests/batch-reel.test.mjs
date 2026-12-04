import test from 'node:test';
import assert from 'node:assert/strict';
import { createBatchReelProject, assignAudio, removeAudio, setAudioSettings, rotateAudio, duplicateVariant, effectiveAudio, audioUsage, queueRender, completeRender, renderQueued, loadBatchReel, saveBatchReel, setApproval } from '../src/batch-reel.mjs';

const designs = Array.from({ length: 10 }, (_, index) => ({ id: `design-${index + 1}`, name: `Design ${index + 1}`, folderId: index < 5 ? 'a' : 'b' }));
test('audio can be reused, selectively replaced, explicitly removed, and independently configured', () => {
  let project = createBatchReelProject(designs);
  project = assignAudio(project, project.variants.slice(0, 3).map(v => v.id), 'audio:one');
  assert.equal(audioUsage(project)['audio:one'], 3);
  project = assignAudio(project, project.variants.slice(0, 2).map(v => v.id), 'audio:two');
  assert.equal(effectiveAudio(project, project.variants[2]).assetId, 'audio:one');
  project = setAudioSettings(project, [project.variants[0].id], { startOffset: 6, volume: .3 });
  assert.equal(project.variants[0].audio.settings.startOffset, 6); assert.equal(project.variants[1].audio.settings.startOffset, 0);
  project = removeAudio(project, [project.variants[0].id]); assert.equal(project.variants[0].audio.kind, 'none');
});
test('rotations and explicit variants preserve stable source identities', () => {
  let project = createBatchReelProject(designs); const ids = project.variants.slice(0, 4).map(v => v.id);
  project = rotateAudio(project, ids, ['audio:a', 'audio:b']);
  assert.deepEqual(project.variants.slice(0, 4).map(v => v.audio.assetId), ['audio:a', 'audio:b', 'audio:a', 'audio:b']);
  project = duplicateVariant(project, ids[0], { audio: { kind: 'asset', assetId: 'audio:c' } });
  assert.equal(project.variants.at(-1).sourceDesignId, 'design-1'); assert.equal(project.variants.at(-1).audio.assetId, 'audio:c'); assert.notEqual(project.variants.at(-1).id, ids[0]);
});
test('queued renders snapshot settings and isolate unavailable audio failures', async () => {
  let project = createBatchReelProject(designs.slice(0, 2)); project = assignAudio(project, [project.variants[0].id], 'audio:missing');
  project = queueRender(project, project.variants[0].id); project = queueRender(project, project.variants[1].id);
  project = await renderQueued(project, async snapshot => `mp4:${snapshot.variantId}`, async id => id !== 'audio:missing');
  assert.equal(project.variants[0].render.state, 'failed'); assert.equal(project.variants[1].render.state, 'completed');
});
test('batch reel persistence uses IDs rather than row indexes', () => {
  const data = new Map(); const storage = { getItem:key => data.get(key) || null, setItem:(key, value) => data.set(key, value) };
  const project = saveBatchReel(createBatchReelProject(designs), storage); const restored = loadBatchReel(storage);
  assert.equal(restored.variants[4].sourceDesignId, project.variants[4].sourceDesignId);
});
test('completed output metadata persists independently for every variant', () => {
  let project=createBatchReelProject(designs.slice(0,2)); project=queueRender(project,project.variants[0].id);
  project=completeRender(project,project.variants[0].id,{outputRef:'reel-render:one',width:1080,height:1920,duration:1,mimeType:'video/mp4'});
  assert.equal(project.variants[0].render.outputRef,'reel-render:one'); assert.equal(project.variants[1].render.outputRef,'');
});
test('Calendar source references, captions, and reel approval survive persistence', () => {
  const data = new Map(); const storage = { getItem:key => data.get(key) || null, setItem:(key, value) => data.set(key, value) };
  let project = createBatchReelProject([{ id: 'calendar-a', name: 'Calendar A', resultRef: 'calendar-result:calendar-a', caption: 'Keep this approved caption.' }]);
  project = completeRender(project, project.variants[0].id, { outputRef: 'reel-render:a', width: 1080, height: 1920, duration: 8 });
  project = setApproval(project, [project.variants[0].id]); project = saveBatchReel(project, storage);
  const restored = loadBatchReel(storage).variants[0];
  assert.equal(restored.sourceResultRef, 'calendar-result:calendar-a'); assert.equal(restored.sourceCaption, 'Keep this approved caption.'); assert.equal(restored.approved, true);
});
