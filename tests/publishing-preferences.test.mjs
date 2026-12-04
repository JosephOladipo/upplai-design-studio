import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublishingPreferences, savePublishingPreferences, resolvePublishingConnection } from '../src/publishing-preferences.js';
const memory=()=>{const map=new Map();return{getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value)}};
test('publishing preferences persist safe defaults and resolve in precedence order',()=>{const store=memory();const saved=savePublishingPreferences({global:'zernio-1',platforms:{instagram:'zernio-2'}},store);assert.equal(loadPublishingPreferences(store).global,'zernio-1');assert.equal(resolvePublishingConnection({platform:'instagram',preferences:saved}),'zernio-2');assert.equal(resolvePublishingConnection({post:'buffer-2',platform:'instagram',preferences:saved}),'buffer-2');assert.equal(resolvePublishingConnection({explicit:'buffer-1',post:'buffer-2',platform:'instagram',preferences:saved}),'buffer-1');});
