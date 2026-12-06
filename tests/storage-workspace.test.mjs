import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Storage workspace exposes account isolation and never offers destructive cleanup', async () => {
  const [html, navigation, workspace] = await Promise.all(['../public/index.html', '../public/navigation.js', '../public/storage-workspace.js'].map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  assert.match(html, /id="nav-storage"/);
  assert.match(html, /id="section-storage"/);
  assert.match(navigation, /'storage'/);
  assert.match(workspace, /drive-connections/);
  assert.match(workspace, /listSyncQueue/);
  assert.match(workspace, /storage-default-account/);
  assert.match(workspace, /storage-image-account/);
  assert.match(workspace, /available/);
  assert.doesNotMatch(workspace, /deleteCalendarAsset|removeCalendarAsset|clear\(/);
});
