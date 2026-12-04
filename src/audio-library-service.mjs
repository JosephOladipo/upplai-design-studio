// One durable audio catalog for Audio Library, Single Reel, and Batch Reels.
// Metadata and blobs remain in the existing Calendar asset store.
import { listAudioLibraryAssets, writeAudioLibraryAsset, loadReelUploadAsset } from './calendar-assets.js';
import { createAudioLibrary } from './reel-music-library.mjs';

export const audioLibrary = createAudioLibrary({
  list: listAudioLibraryAssets,
  write: writeAudioLibraryAsset,
  load: loadReelUploadAsset
});
