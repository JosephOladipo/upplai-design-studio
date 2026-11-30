import { normalizeVisualPreferences } from '/src/artwork-policy.mjs';
import { setupInstructionEditor, instructionText } from '/src/instruction-limits.js';
// Brand Kit UI: browser-local load, validation, save, reset and logo previews.
import {
  loadBrandKit, loadBrandProfiles, createBrandProfile, selectBrandProfile,
  saveBrandKit,
  resetBrandKit,
  validateBrandKit,
  validateLogoFile,
  normalizeBrandColor
} from '/src/brand-kit.js';
import { refreshBrand } from '/src/brand.js';

const form = document.getElementById('brand-kit-form');
const saveButton = document.getElementById('save-brand-kit');
const resetButton = document.getElementById('reset-brand-kit');
const status = document.getElementById('brand-kit-status');
const fields = {
  brandName: document.getElementById('brandName'),
  aiInstruction: document.getElementById('brandAiInstruction'),
  heading: document.getElementById('brandHeadingFont'),
  body: document.getElementById('brandBodyFont')
};
const colorFields = Object.fromEntries(['primary', 'secondary', 'accent', 'dark', 'light'].map(key => [key, {
  picker: document.getElementById(`brand${key[0].toUpperCase()}${key.slice(1)}Color`),
  hex: document.getElementById(`brand${key[0].toUpperCase()}${key.slice(1)}Hex`)
}]));
const logoFields = {
  primary: document.getElementById('brandPrimaryLogo'),
  white: document.getElementById('brandWhiteLogo'),
  dark: document.getElementById('brandDarkLogo'),
  icon: document.getElementById('brandIconLogo')
};
const profileTools=document.createElement('section');profileTools.className='brand-profile-tools';
profileTools.innerHTML='<label for="brand-profile-select">Active brand profile</label><select id="brand-profile-select"></select><button id="brand-profile-create" type="button">+ Create Brand</button><p class="hint">Each brand keeps its own identity, logos and visual preferences. Save changes here; switching brands also saves the current form.</p>';
form.prepend(profileTools);
const preferenceControls=document.createElement('section');preferenceControls.className='brand-visual-preferences';
preferenceControls.innerHTML=`<h3>Brand visual direction</h3><label>Visual treatment<select id="brand-visual-policy"><option value="brand-guided">Brand Guided</option><option value="bright-luminous">Bright &amp; Luminous</option><option value="dark-premium">Dark &amp; Premium</option><option value="creative-freedom">Creative Freedom</option><option value="custom">Custom</option></select></label><label>Mandatory brightness preference<select id="brand-brightness"><option value="any">No fixed brightness</option><option value="light">Light</option><option value="dark">Dark</option></select></label><label>Optional canvas / matte color<input id="brand-canvas-color" maxlength="7" placeholder="Leave empty to preserve generated pixels"></label><label>Custom background and style instructions<textarea id="brand-visual-instructions" rows="8" maxlength="50000"></textarea></label><label>Preferred styles (comma separated)<input id="brand-preferred-styles" placeholder="e.g. photographic, luxury, 3D"></label><label>Restricted styles (comma separated)<input id="brand-restricted-styles" placeholder="e.g. cartoon, illustration"></label><label>Logo asset preference<select id="brand-logo-preference"><option value="native">Use the selected brand's real logo</option><option value="text">Use brand-name text</option><option value="none">No logo asset</option></select></label><label>Logo default<select id="brand-logo-visibility"><option value="visible">Visible</option><option value="hidden">Hidden</option></select></label><label>Default logo placement<select id="brand-logo-placement"><option value="auto">Auto</option><option value="top-left">Top Left</option><option value="top-center">Top Center</option><option value="top-right">Top Right</option><option value="bottom-left">Bottom Left</option><option value="bottom-center">Bottom Center</option><option value="bottom-right">Bottom Right</option></select></label><p class="hint">The real logo is a native overlay. Per-post Calendar overrides inherit these defaults when set to Use Brand Default.</p>`;
profileTools.after(preferenceControls);
const preferenceField=id=>document.getElementById(id);
const profileSelect=preferenceField('brand-profile-select');
function refreshProfiles(){const record=loadBrandProfiles();profileSelect.replaceChildren(...record.profiles.map(profile=>new Option(profile.brandName,profile.brandId)));profileSelect.value=record.activeId;}
let logos = { ...loadBrandKit().logos };
let pendingLogoReads = [];

const normalizeHex = normalizeBrandColor;


function showStatus(message) { status.textContent = message; }
function setColor(key, value) {
  const normalized = normalizeHex(value);
  if (!normalized) return false;
  colorFields[key].picker.value = normalized;
  colorFields[key].hex.value = normalized;
  return true;
}

for (const [key, control] of Object.entries(colorFields)) {
  control.picker.addEventListener('input', () => setColor(key, control.picker.value));
  control.hex.addEventListener('input', () => {
    const normalized = normalizeHex(control.hex.value);
    if (normalized) setColor(key, normalized);
  });
  control.hex.addEventListener('change', () => {
    if (!setColor(key, control.hex.value)) {
      control.hex.value = control.picker.value.toUpperCase();
      showStatus('Enter a six-digit HEX color, for example #50C4F8.');
    }
  });
}

function refreshLogoPreview(key) {
  let image = document.getElementById(`brand-logo-preview-${key}`);
  if (!image) {
    const wrap = document.createElement('div');
    wrap.className = 'brand-logo-preview';
    image = document.createElement('img');
    image.id = `brand-logo-preview-${key}`;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = 'Clear';
    clear.addEventListener('click', () => {
      logos[key] = '';
      logoFields[key].value = '';
      refreshLogoPreview(key);
    });
    wrap.append(image, clear);
    logoFields[key].insertAdjacentElement('afterend', wrap);
  }
  image.src = logos[key] || '';
  image.hidden = !logos[key];
  image.nextElementSibling.hidden = !logos[key];
}

for (const [key, input] of Object.entries(logoFields)) {
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    const error = validateLogoFile(file);
    if (error) { showStatus(error); input.value = ''; return; }
    const task = new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => { logos[key] = reader.result; refreshLogoPreview(key); resolve(); };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    pendingLogoReads.push(task);
    task.catch(() => showStatus('Logo could not be read.'));
  });
}

function fillForm(brandKit) {
  fields.brandName.value = brandKit.brandName;
  fields.aiInstruction.value = brandKit.aiInstruction || '';
  for (const key of Object.keys(colorFields)) setColor(key, brandKit.colors[key]);
  fields.heading.value = brandKit.fonts.heading;
  fields.body.value = brandKit.fonts.body;
  const preferences=normalizeVisualPreferences(brandKit.visualPreferences);
  for(const [id,value] of Object.entries({'brand-visual-policy':preferences.backgroundPolicy,'brand-brightness':preferences.brightnessPreference,'brand-canvas-color':preferences.backgroundColor,'brand-visual-instructions':preferences.backgroundInstructions,'brand-preferred-styles':preferences.preferredStyles.join(', '),'brand-restricted-styles':preferences.restrictedStyles.join(', '),'brand-logo-preference':preferences.logoPreference,'brand-logo-visibility':preferences.logoVisibility,'brand-logo-placement':preferences.logoPlacement}))preferenceField(id).value=value;
}
function readColors() {
  const colors = {};
  for (const key of Object.keys(colorFields)) {
    const value = normalizeHex(colorFields[key].hex.value);
    if (!value) return null;
    setColor(key, value);
    colors[key] = value;
  }
  return colors;
}

function readForm() {
  const colors = readColors();
  if (!colors) return null;
  return {
    ...loadBrandKit(),
    brandName: fields.brandName.value.trim(),
aiInstruction: fields.aiInstruction.value,
colors,
    visualPreferences: normalizeVisualPreferences({backgroundPolicy:preferenceField('brand-visual-policy').value,brightnessPreference:preferenceField('brand-brightness').value,backgroundColor:preferenceField('brand-canvas-color').value,backgroundInstructions:preferenceField('brand-visual-instructions').value,preferredStyles:preferenceField('brand-preferred-styles').value.split(',').map(value=>value.trim()).filter(Boolean),restrictedStyles:preferenceField('brand-restricted-styles').value.split(',').map(value=>value.trim()).filter(Boolean),logoPreference:preferenceField('brand-logo-preference').value,logoVisibility:preferenceField('brand-logo-visibility').value,logoPlacement:preferenceField('brand-logo-placement').value}),
    logos: { ...logos },
    fonts: { heading: fields.heading.value, body: fields.body.value }
  };
}

saveButton.addEventListener('click', async () => {
  await Promise.all(pendingLogoReads);
  try { instructionText(fields.aiInstruction.value, 'Brand AI Instructions'); } catch(error) { showStatus(error.message); return; }
  let brandKit;try { brandKit=readForm(); } catch(error) { showStatus(error.message);return; }
  if (!brandKit) { showStatus('Enter valid six-digit HEX values before saving.'); return; }
  if (!validateBrandKit(brandKit)) { showStatus('Please complete the required Brand Kit fields.'); return; }
  try { saveBrandKit(brandKit); } catch { showStatus('Brand Kit could not be saved. Browser storage may be full or blocked. Your text is still in the editor; free storage and try Save again.'); return; }
  logos = { ...brandKit.logos };
  refreshBrand();refreshProfiles();
  showStatus(`${brandKit.brandName} Brand Kit saved in this browser.`);
});

resetButton.addEventListener('click', () => {
  const brandKit = resetBrandKit();
  logos = { ...brandKit.logos };
  form.reset();
  fillForm(brandKit);
  Object.keys(logoFields).forEach(refreshLogoPreview);
  refreshBrand();
  refreshProfiles();showStatus(`${brandKit.brandName} profile defaults restored. Other brands are unchanged.`);
});

const savedBrandKit = loadBrandKit();
fillForm(savedBrandKit);
logos = { ...savedBrandKit.logos };
Object.keys(logoFields).forEach(refreshLogoPreview);
showStatus(`${savedBrandKit.brandName} Brand Kit loaded.`);



setupInstructionEditor(fields.aiInstruction);

setupInstructionEditor(preferenceField('brand-visual-instructions'));
refreshProfiles();
function displayProfile(profile){logos={...profile.logos};form.reset();fillForm(profile);Object.keys(logoFields).forEach(refreshLogoPreview);refreshProfiles();refreshBrand();showStatus(`${profile.brandName} brand profile active.`);}
async function saveBeforeSwitch(){await Promise.all(pendingLogoReads);const profile=readForm();if(!profile)throw new Error('Correct the current brand colors before switching.');saveBrandKit(profile);pendingLogoReads=[];}
profileSelect.addEventListener('change',async()=>{const id=profileSelect.value;try{await saveBeforeSwitch();displayProfile(selectBrandProfile(id));}catch(error){refreshProfiles();showStatus(`Brand switch stopped: ${error.message}. Current edits are still in the form.`);}});
preferenceField('brand-profile-create').addEventListener('click',async()=>{const name=prompt('New brand name:');if(!name)return;try{await saveBeforeSwitch();displayProfile(createBrandProfile(name));}catch(error){showStatus(`Brand could not be created: ${error.message}`);}});
