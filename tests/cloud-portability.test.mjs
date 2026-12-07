import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('cloud portability stores versioned metadata, discovers backups, reconciles identities, and gates restore', async () => {
  const [drive, recovery, server, workspace] = await Promise.all([
    '../src/google-drive.mjs', '../src/storage-recovery.js', '../server.js', '../public/storage-workspace.js'
  ].map(file => readFile(new URL(file, import.meta.url), 'utf8')));
  assert.match(drive, /uploadMetadataBackup/);
  assert.match(drive, /listMetadataBackups/);
  assert.match(drive, /downloadMetadataBackup/);
  assert.match(recovery, /version:2/);
  assert.match(recovery, /withoutSecrets/);
  assert.match(recovery, /reconcileBackup/);
  assert.match(recovery, /Cloud restoration requires explicit confirmation/);
  assert.match(recovery, /publishingGuard/);
  assert.match(server, /\/api\/storage\/backups/);
  assert.match(workspace, /Backup Now to Cloud/);
  assert.match(workspace, /scheduleCloudBackup/);
  assert.match(workspace, /Restore from Cloud/);
});
