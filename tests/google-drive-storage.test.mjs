import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Drive storage uses OAuth, restricted drive.file scope, encrypted server tokens and resumable uploads', async () => {
  const [drive, server, env] = await Promise.all(['../src/google-drive.mjs', '../server.js', '../.env.example'].map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  assert.match(drive, /auth\/drive\.file/);
  assert.match(drive, /aes-256-gcm/);
  assert.match(drive, /uploadType=resumable/);
  assert.match(drive, /permissionId/);
  assert.match(drive, /already connected/);
  assert.match(drive, /downloadMedia/);
  assert.match(drive, /GOOGLE_DRIVE_CLIENT_SECRET/);
  assert.match(server, /\/api\/storage\/drive\/oauth\/start/);
  assert.match(server, /\/api\/storage\/drive\/upload/);
  assert.match(server, /\/api\/storage\/drive\/connections\/:id\/details/);
  assert.match(env, /DRIVE_TOKEN_ENCRYPTION_KEY=/);
});
