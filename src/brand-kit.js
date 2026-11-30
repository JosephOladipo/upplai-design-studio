import { normalizeVisualPreferences } from './artwork-policy.mjs';
import { instructionText, AI_INSTRUCTION_LIMIT } from './instruction-limits.js';
// Phase 8 — Brand Kit
// Central brand configuration used by all design methods.

const STORAGE_KEY = 'upplai-design-studio-brand-kit';
export const LOGO_MAX_BYTES = 350 * 1024;
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function normalizeBrandColor(value) {
  const match = typeof value === 'string' && value.trim().match(/^#?([0-9a-f]{6})$/i);
  return match ? '#' + match[1].toUpperCase() : '';
}

export function validateLogoFile(file) {
  if (!file || !LOGO_TYPES.includes(file.type)) return 'Choose a PNG, JPG, or WebP logo.';
  if (file.size > LOGO_MAX_BYTES) return 'Logo files must be 350 KB or smaller.';
  return '';
}

export const defaultBrandKit = {
  brandName: 'Upplai',

  aiInstruction: 'Create artwork using the Upplai brand identity. Prioritize Upplai blue tones (#50C4F8, #2BB7F7, #0AABF1) as the dominant brand colors. Maintain a clean, modern, premium AI and career-tech aesthetic with strong visual hierarchy, professional composition, generous spacing, and high readability. Supporting neutral colors such as white, black, dark navy, and subtle gray may be used where appropriate. Avoid unrelated dominant colors unless specifically requested. Keep every artwork visually recognizable as part of the same Upplai brand family.',

  logos: {    primary: '/assets/upplai-logo.png',
    white: '',
    dark: '',
    icon: ''
  },

  colors: {
    primary: '#50C4F8',
    secondary: '#2BB7F7',
    accent: '#E24C8E',
    dark: '#101D30',
    light: '#FFFFFF'
  },

  fonts: {
    heading: 'Inter',
    body: 'Inter'
  }
};


export const BRAND_PROFILES_KEY = 'upplai-design-studio-brand-profiles:v1';
const DEFAULT_BRAND_ID = 'brand-upplai';
const clone = value => JSON.parse(JSON.stringify(value));
export function neutralBrandKit(name = 'New Brand') {
  return { brandName:name, aiInstruction:'', logos:{primary:'',white:'',dark:'',icon:''}, colors:{primary:'#64748B',secondary:'#334155',accent:'#A3A3A3',dark:'#111827',light:'#F8FAFC'}, fonts:{heading:'Arial',body:'Arial'}, visualPreferences:normalizeVisualPreferences() };
}
function normalizeProfile(value, id) {
  const base = id === DEFAULT_BRAND_ID ? clone(defaultBrandKit) : neutralBrandKit(value?.brandName);
  return { ...base, ...value, brandId:id, logos:{...base.logos,...value?.logos}, colors:{...base.colors,...value?.colors}, fonts:{...base.fonts,...value?.fonts}, visualPreferences:normalizeVisualPreferences(value?.visualPreferences) };
}
export function loadBrandProfiles(storage = globalThis.localStorage) {
  try {
    const record = JSON.parse(storage?.getItem(BRAND_PROFILES_KEY) || 'null');
    if (record?.version === 1 && Array.isArray(record.profiles) && record.profiles.length) {
      const profiles = record.profiles.map(value => normalizeProfile(value, value.brandId));
      return {version:1, activeId:profiles.some(value => value.brandId === record.activeId) ? record.activeId : profiles[0].brandId, profiles};
    }
  } catch { /* Legacy records remain available; reads do not rewrite source text. */ }
  let legacy;try { legacy=JSON.parse(storage?.getItem(STORAGE_KEY) || 'null'); } catch {}
  return {version:1,activeId:DEFAULT_BRAND_ID,profiles:[normalizeProfile(legacy || defaultBrandKit,DEFAULT_BRAND_ID)]};
}
function persistProfiles(record, storage = globalThis.localStorage) {
  storage.setItem(BRAND_PROFILES_KEY,JSON.stringify(record));
  // Compatibility cache only. The atomic profile record is authoritative.
  try { storage.setItem(STORAGE_KEY,JSON.stringify(record.profiles.find(value => value.brandId === record.activeId))); } catch {}
  return record;
}
export function loadBrandKit(storage = globalThis.localStorage) {
  const record=loadBrandProfiles(storage);return clone(record.profiles.find(value => value.brandId === record.activeId));
}
export function saveBrandKit(brandKit, storage = globalThis.localStorage) {
  instructionText(brandKit.aiInstruction ?? '', 'Brand AI Instructions');
  const record=loadBrandProfiles(storage), id=brandKit.brandId || record.activeId;
  const profile=normalizeProfile(brandKit,id);
  if (!validateBrandKit(profile)) throw new Error('Complete the brand name, palette, typography and visual preferences before saving.');
  const index=record.profiles.findIndex(value => value.brandId === id);
  if(index<0)record.profiles.push(profile);else record.profiles[index]=profile;
  persistProfiles({...record,activeId:id},storage);return clone(profile);
}
export function createBrandProfile(name, storage = globalThis.localStorage) {
  const title=String(name || '').trim();if(!title || title.length>80)throw new Error('Enter a brand name of up to 80 characters.');
  const record=loadBrandProfiles(storage);if(record.profiles.length>=50)throw new Error('This browser supports up to 50 brand profiles.');
  const profile=normalizeProfile(neutralBrandKit(title),`brand-${crypto.randomUUID()}`);
  persistProfiles({...record,activeId:profile.brandId,profiles:[...record.profiles,profile]},storage);return clone(profile);
}
export function selectBrandProfile(id, storage = globalThis.localStorage) {
  const record=loadBrandProfiles(storage);if(!record.profiles.some(value => value.brandId === id))throw new Error('This brand profile is unavailable.');
  persistProfiles({...record,activeId:id},storage);return loadBrandKit(storage);
}
export function resetBrandKit(storage = globalThis.localStorage) {
  const record=loadBrandProfiles(storage), id=record.activeId;
  const fresh=normalizeProfile(id===DEFAULT_BRAND_ID ? defaultBrandKit : neutralBrandKit(record.profiles.find(value=>value.brandId===id).brandName),id);
  persistProfiles({...record,profiles:record.profiles.map(value=>value.brandId===id?fresh:value)},storage);
  // Preserve the existing reset API's legacy-cache behavior.
  storage.removeItem(STORAGE_KEY);return clone(fresh);
}

export function updateBrandKit(changes) {
  const current =
    loadBrandKit();

  const updated = {
    ...current,
    ...changes,

    logos: {
      ...current.logos,
      ...(changes.logos || {})
    },

    colors: {
      ...current.colors,
      ...(changes.colors || {})
    },

    fonts: {
      ...current.fonts,
      ...(changes.fonts || {})
    }
  };

  saveBrandKit(updated);

  return updated;
}


export function validateBrandKit(brandKit) {
  if (
    !brandKit ||
    typeof brandKit !== 'object'
  ) {
    return false;
  }

  if (
    typeof brandKit.brandName !== 'string' ||
    !brandKit.brandName.trim() || brandKit.brandName.length > 80
  ) {
    return false;
  }

  if (typeof (brandKit.aiInstruction ?? '') !== 'string' || (brandKit.aiInstruction || '').length > AI_INSTRUCTION_LIMIT) return false;

  const requiredColors = [
    'primary',
    'secondary',
    'accent',
    'dark',
    'light'
  ];

  for (const key of requiredColors) {
    if (
      !/^#[0-9a-f]{6}$/i.test(
        brandKit.colors?.[key] || ''
      )
    ) {
      return false;
    }
  }

  try { normalizeVisualPreferences(brandKit.visualPreferences); } catch { return false; }
  return true;
}


