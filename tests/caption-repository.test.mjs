import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTION_REPOSITORY_KEY, captionFingerprint, captionSourceIdentity,
  saveCaption, resolveCaption, recoverCaptions, loadCaptionRepository, recoveredCaptions, approveRecoveredCaption
} from '../src/caption-repository.js';

const memory = () => {
  const values = new Map();
  return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
};

test('caption repository isolates five platform captions and destination overrides', () => {
  const store = memory(), identity = captionSourceIdentity({ calendarId: 'post-a' });
  const version = captionFingerprint({ headline: 'A', supportingCopy: 'B', cta: 'C', style: 'premium-editorial' });
  for (const platform of ['facebook', 'instagram', 'linkedin', 'tiktok', 'x']) {
    saveCaption({ identity, fingerprint: version, platform, text: `${platform} caption`, source: 'manual' }, store);
  }
  saveCaption({ identity, fingerprint: version, platform: 'linkedin', destination: 'buffer-2:linkedin-a', text: 'Account-specific LinkedIn', source: 'manual' }, store);
  assert.equal(resolveCaption({ identity, fingerprint: version, platform: 'facebook' }, store).text, 'facebook caption');
  assert.equal(resolveCaption({ identity, fingerprint: version, platform: 'linkedin' }, store).text, 'linkedin caption');
  assert.equal(resolveCaption({ identity, fingerprint: version, platform: 'linkedin', destination: 'buffer-2:linkedin-a' }, store).text, 'Account-specific LinkedIn');
  assert.equal(Object.keys(loadCaptionRepository(store).records).length, 1);
  assert.ok(store.getItem(CAPTION_REPOSITORY_KEY));
});

test('caption repository never leaks between sources or content versions', () => {
  const store = memory(), version = captionFingerprint({ headline: 'Same headline' });
  saveCaption({ identity: 'calendar:one', fingerprint: version, platform: 'instagram', text: 'One', source: 'manual' }, store);
  assert.equal(resolveCaption({ identity: 'calendar:two', fingerprint: version, platform: 'instagram' }, store), null);
  assert.equal(resolveCaption({ identity: 'calendar:one', fingerprint: captionFingerprint({ headline: 'Changed' }), platform: 'instagram' }, store), null);
});

test('recovery restores legacy captions as unapproved without replacing an approved manual caption', () => {
  const store = memory(), identity = 'calendar:one', version = 'v1';
  saveCaption({ identity, fingerprint: version, platform: 'facebook', text: 'Keep this manual edit', source: 'manual', approved: true }, store);
  const result = recoverCaptions([{ calendarId: 'one', version, captions: { facebook: { text: 'Old caption' }, instagram: { text: 'Recovered caption' } } }], store);
  assert.equal(result.recovered, 1);
  assert.equal(result.conflicts, 1);
  assert.equal(resolveCaption({ identity, fingerprint: version, platform: 'facebook' }, store).text, 'Keep this manual edit');
  assert.equal(resolveCaption({ identity, fingerprint: version, platform: 'instagram' }, store), null, 'unapproved recovered captions cannot publish automatically');
  assert.equal(recoveredCaptions(store).length, 1);
  approveRecoveredCaption(recoveredCaptions(store)[0], store);
  assert.equal(resolveCaption({ identity, fingerprint: version, platform: 'instagram' }, store).text, 'Recovered caption');
  const rerun = recoverCaptions([{ calendarId: 'one', version, captions: { instagram: { text: 'Recovered caption' } } }], store);
  assert.equal(rerun.recovered, 0, 'recovery is idempotent after approval');
});
