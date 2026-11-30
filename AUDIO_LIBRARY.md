# Audio & Sound Library

The Audio Library is available in the sidebar and mobile More menu. In Reel Builder, use **Add Audio / Choose from Library**, or choose music mode and upload a file. Reel uploads are automatically added to the reusable catalog.

## Architecture and behavior

- Reuses `upplai-design-studio-assets` IndexedDB and its existing `calendar-results` store. Files use the existing `reel-upload:` references. Separate `audio-library:` records contain metadata only. Initial binary and metadata writes commit atomically.
- Project metadata remains under the existing `upplai-reel-project` localStorage key. Choosing a library track reuses its asset reference without copying or re-uploading the file.
- Accepts MP3, WAV, M4A, AAC, Ogg and WebM audio up to 100 MB, subject to browser decoding support. Checks filename/type, size, playable metadata and duration before persistence. Invalid or unavailable media produces an actionable message.
- Categories: Background Music, Voiceovers, Sound Effects. Supports search, category filtering, preview, rename, recategorization, original-file download and confirmed removal.
- Deletion hides the catalog entry with a persisted tombstone. Its binary remains available to saved or externally held Reel references. Confirmation explicitly explains that removal does not reclaim storage.
- Soundtrack source offset, trim end (0 means full file), volume, fade in and fade out use the shared Reel media mixer for both timeline preview and rendering. Invalid/empty trim ranges block playback and export.
- Export retains the existing H.264/AAC MediaRecorder pipeline. It verifies a live recording audio track and a structural `moov/trak/mdia/hdlr` audio handler in the MP4. Browser coverage additionally decodes the actual output audio and measures nonzero signal energy.
- The server exposes the previously blocked music module through its existing browser-module allowlist. No new upload/backend storage service is introduced.

## Files changed for this task

| Area | Files |
| --- | --- |
| Library persistence and operations | `src/calendar-assets.js`, `src/reel-music-library.mjs` |
| Audio timeline, mixer, export verification | `src/reel-timeline.js`, `src/reel-media.js`, `src/reel-renderer.js` |
| Library screen and Reel integration | `public/audio-library.js` (new), `public/reels.js`, `public/index.html` |
| Navigation and layout | `public/navigation.js`, `public/ux.js`, `public/styles.css` |
| Module serving | `server.js` |
| Tests | `tests/audio-library.test.mjs` (new), `tests/audio-library-browser.test.mjs` (new), `tests/reel-api.test.mjs`, `tests/reel-workspace-polish.test.mjs` |

The navigation/layout fixes also resolve an existing nested-node disclosure initialization exception, the mobile Create workspace ignoring its hidden state, and the desktop setup card overlapping the timeline. Existing Calendar, Carousel, HTML and server working-tree edits were preserved. `src/reel-project.mjs` requires no change: its existing reference format and project structure remain valid, with added settings normalized by the timeline module.

## Validation

Full suite: **299 passed, 0 failed, 0 skipped**, including the real Edge browser test.

The browser test covers corrupt upload rejection, WAV upload, persistence/retrieval, playback preview, rename/category/search, download, reuse of the same stored asset in a Reel, reload recovery, preview timing, MP4 export with audible decoded samples, cancelled and confirmed removal, surviving saved references, missing-asset errors, no browser runtime exceptions, and responsive layouts at 390/768/1440 pixels. Unit tests cover MP3/WAV/M4A type variants, file size limits, storage errors, trim/fade timing, render invalidation, and MP4 audio container validation. Existing Reel/API, Calendar, Carousel, design and publishing tests also pass.

Run `npm test` for portable tests. To include browser coverage, install Playwright or set `UPPLAI_PLAYWRIGHT_MODULE` to its module directory. The browser test defaults to installed Microsoft Edge; `UPPLAI_BROWSER_CHANNEL` can select another installed Playwright browser channel. If Playwright cannot be resolved, the browser test reports an explicit skip.

Validation here used PowerShell:

```powershell
$env:UPPLAI_PLAYWRIGHT_MODULE='C:/Users/DELL/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
node --test tests/*.test.mjs
```

## Remaining limits

Storage is persistent within this browser profile and origin, as with existing Reel/Calendar media; it is not a cloud library or cross-device backup. The app requests persistent browser storage, but clearing site data still removes media. Deleted library audio is deliberately retained to protect Reel references. Export requires a browser supporting H.264/AAC MP4 recording; individual audio format support depends on its decoder. The existing one-soundtrack Reel model is preserved.

No commits or pushes were made.
