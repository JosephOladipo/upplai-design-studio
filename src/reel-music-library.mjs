export const reelMusicCategories = Object.freeze(['Trending','Upbeat','Corporate','Motivational','Chill','Cinematic','Technology']);
export const reelMusicLibrary = Object.freeze([]);

// Metadata only: audio files continue through the existing Reel upload asset path.
export function normalizeReelMusicTrack(track = {}) {
  if (!track || typeof track !== 'object') return null;
  const id = String(track.id || '').trim();
  const title = String(track.title || '').trim();
  if (!id || !title) return null;
  const category = reelMusicCategories.includes(track.category) ? track.category : 'Technology';
  const duration = Number(track.duration);
  return {
    id,
    title,
    artist: String(track.artist || track.source || '').trim(),
    source: String(track.source || '').trim(),
    category,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    previewUrl: String(track.previewUrl || track.previewRef || '').trim(),
    assetRef: String(track.assetRef || '').trim(),
    license: String(track.license || track.licenseSource || '').trim()
  };
}

export const audioLibraryCategories = Object.freeze(['Background Music', 'Voiceovers', 'Sound Effects']);
export const maxAudioBytes = 100 * 1024 * 1024;
const formats = { mp3:'audio/mpeg', wav:'audio/wav', m4a:'audio/mp4', aac:'audio/aac', ogg:'audio/ogg', webm:'audio/webm' };
export function validateAudioFile(file) {
  if (!(file instanceof Blob) || !file.size) throw new Error('Choose a non-empty audio file.');
  if (file.size > maxAudioBytes) throw new Error('Audio must be 100 MB or smaller.');
  const mime = formats[String(file.name || '').split('.').pop().toLowerCase()];
  if (!mime || (file.type && !file.type.startsWith('audio/') && file.type !== 'application/octet-stream')) throw new Error('Choose MP3, WAV, M4A, AAC, Ogg or WebM audio.');
  return mime;
}
export async function inspectAudioFile(file) {
  const mime = validateAudioFile(file), audio = document.createElement('audio');
  if (!audio.canPlayType(mime)) throw new Error('This browser cannot decode this format. Convert it to MP3 or WAV.');
  const url = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('Audio validation timed out. Try a shorter MP3 or WAV.')), 15000);
      const finish = error => { clearTimeout(timer); audio.onloadedmetadata = audio.onerror = null; error ? reject(error) : resolve(); };
      audio.onloadedmetadata = () => finish(); audio.onerror = () => finish(new Error('Audio is damaged or incompatible. Convert it to MP3 or WAV.'));
      audio.preload = 'metadata'; audio.src = url; audio.load();
    });
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) throw new Error('Audio has no playable duration. Convert it to MP3 or WAV.');
    return { duration: audio.duration, mime };
  } finally { audio.removeAttribute('src'); audio.load(); URL.revokeObjectURL(url); }
}
export function createAudioLibrary({ list, write, load, inspect = inspectAudioFile, uuid = () => crypto.randomUUID() }) {
  const catalog = async () => (await list()).filter(track => !track.deletedAt);
  const get = async id => { const track = (await catalog()).find(track => track.id === id); if (!track) throw new Error('Audio is no longer in the library. Choose another track.'); return track; };
  return {
    async list(query = '', category = '') { return (await catalog()).filter(track => (!category || track.category === category) && `${track.title} ${track.filename} ${track.category}`.toLowerCase().includes(query.toLowerCase())).sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); },
    async upload(file, category = audioLibraryCategories[0]) {
      validateAudioFile(file);
      const details = await inspect(file), token = uuid();
      const track = { id: `audio-library:${token}`, assetRef: `reel-upload:${token}`, title: file.name.slice(0,200), filename: file.name.slice(0,200), category: audioLibraryCategories.includes(category) ? category : audioLibraryCategories[0], duration: details.duration, mime: details.mime, size: file.size, createdAt: new Date().toISOString() };
      await write(track, file); return track;
    },
    async update(id, changes) { const track = await get(id), title = String(changes.title ?? track.title).trim().slice(0,200); if (!title) throw new Error('Enter an audio name.'); const updated = { ...track, title, category: audioLibraryCategories.includes(changes.category) ? changes.category : track.category }; await write(updated); return updated; },
    async file(id) { const track = await get(id), file = await load(track.assetRef); if (!file) throw new Error('Saved audio is missing. Upload it again, then choose it for your Reel.'); return file; },
    // Tombstone only: even externally saved Reel references remain valid.
    async remove(id) { const track = await get(id); await write({ ...track, deletedAt: new Date().toISOString() }); }
  };
}
