import { listAudioLibraryAssets, writeAudioLibraryAsset, loadReelUploadAsset } from '/src/calendar-assets.js';
import { createAudioLibrary, audioLibraryCategories } from '/src/reel-music-library.mjs';
export const audioLibrary = createAudioLibrary({ list: listAudioLibraryAssets, write: writeAudioLibraryAsset, load: loadReelUploadAsset });
const q = id => document.getElementById(id);
let previewUrl = '', revision = 0;
const status = message => { q('audio-library-status').textContent = message; };
function stopPreview() { const audio=q('audio-library-preview'); audio.pause(); audio.removeAttribute('src'); audio.load(); if(previewUrl) URL.revokeObjectURL(previewUrl); previewUrl=''; audio.hidden=true; }
async function act(work) { try { await work(); } catch(error) { status(error.message); } }
async function refresh() {
  const current=++revision, tracks=await audioLibrary.list(q('audio-library-search').value,q('audio-library-filter').value);
  if(current!==revision)return;
  const rows=tracks.map(track=>{
    const row=document.createElement('article');row.className='audio-library-row';
    const title=document.createElement('strong');title.textContent=track.title;
    const info=document.createElement('p');info.className='hint';info.textContent=`${track.category} · ${track.duration.toFixed(1)}s · ${(track.size/1048576).toFixed(1)} MB`;
    const actions=document.createElement('div');actions.className='audio-library-actions';
    const button=(label,work)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>act(work);actions.append(b);};
    button('Preview',async()=>{const file=await audioLibrary.file(track.id);stopPreview();previewUrl=URL.createObjectURL(file);const audio=q('audio-library-preview');audio.src=previewUrl;audio.hidden=false;document.dispatchEvent(new CustomEvent('audio-library:preview'));await audio.play();});
    button('Use in Reel',async()=>{await audioLibrary.file(track.id);stopPreview();document.dispatchEvent(new CustomEvent('audio-library:select',{detail:track}));});
    button('Rename',async()=>{const title=prompt('Audio name',track.title);if(title===null)return;await audioLibrary.update(track.id,{title});await refresh();status('Audio renamed.');});
    const category=document.createElement('select');category.setAttribute('aria-label',`Category for ${track.title}`);for(const value of audioLibraryCategories)category.add(new Option(value,value));category.value=track.category;category.onchange=()=>act(async()=>{await audioLibrary.update(track.id,{category:category.value});await refresh();});actions.append(category);
    button('Download',async()=>{const file=await audioLibrary.file(track.id),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=track.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
    button('Delete',async()=>{if(!confirm(`Delete “${track.title}” from the Audio Library?\n\nIts stored audio will be retained so saved Reels continue to work. This does not free storage.`))return;stopPreview();await audioLibrary.remove(track.id);await refresh();status('Removed from library. Audio retained for saved Reels.');});
    row.append(title,info,actions);return row;
  });
  if(!rows.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No audio found. Upload an audio file to build your library.';rows.push(empty);}
  q('audio-library-list').replaceChildren(...rows);
}
q('audio-library-upload').onchange=()=>act(async()=>{
  const input=q('audio-library-upload'),file=input.files[0];if(!file)return;input.disabled=true;status('Validating and saving audio…');
  try{await audioLibrary.upload(file,q('audio-library-category').value);await refresh();status('Audio saved. Choose Use in Reel to add it.');navigator.storage?.persist?.().catch(()=>{});}finally{input.disabled=false;input.value='';}
});
q('audio-library-search').oninput=()=>act(refresh);q('audio-library-filter').onchange=()=>act(refresh);
document.addEventListener('workspace:changed',event=>{if(event.detail.workspace==='audio'){window.scrollTo({top:0,behavior:'instant'});act(refresh);}else stopPreview();});
document.addEventListener('audio-library:updated',()=>act(refresh));
window.addEventListener('pagehide',stopPreview);
act(refresh);
