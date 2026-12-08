// One destination choice for every artwork handoff. It carries only metadata
// and durable references; it never renders, deletes, or regenerates media.
export function chooseReelDestination(detail = {}) {
  return new Promise(resolve => {
    const dialog=document.createElement('dialog');dialog.className='reel-destination-dialog';
    dialog.innerHTML='<form method="dialog"><h2>Send to Reel Generator</h2><p class="hint">Choose a workspace. This only prepares source media; it does not render a video.</p><menu><button value="single">Single Reel Generator</button><button value="batch">Batch Reel Generator</button><button value="cancel">Cancel</button></menu></form>';
    document.body.append(dialog);dialog.addEventListener('close',()=>{const destination=dialog.returnValue||'cancel';dialog.remove();if(destination==='cancel')return resolve({destination});document.dispatchEvent(new CustomEvent('reel:destination',{detail:{...detail,destination}}));resolve({destination});});dialog.showModal();
  });
}
