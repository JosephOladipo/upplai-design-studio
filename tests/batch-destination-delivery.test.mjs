import test from 'node:test';
import assert from 'node:assert/strict';
import {createBatch,publishReadyBatch} from '../src/batch-production.mjs';
test('two accounts on one platform retain independent receipts',async()=>{
 const rows=[{id:'a',inputFingerprint:'v1'}];
 const batch=createBatch(rows,['a'],{platforms:['instagram']});
 Object.assign(batch.items[0],{state:'ready',captions:{instagram:{state:'ready',text:'Caption'}},variants:{instagram:{state:'ready'}},destinations:[{id:'buffer:a:1',platform:'instagram'},{id:'zernio:b:2',platform:'instagram'}]});
 const calls=[];const snapshots=[];
 const first=await publishReadyBatch(batch,rows,{publish:async(r,p,i,d)=>{calls.push(d.id);if(d.id.startsWith('zernio'))throw Error('offline');return {scheduled:true};}},{onProgress:b=>snapshots.push(JSON.parse(JSON.stringify(b)))});
 assert.equal(first.items[0].state,'partially-published');
 assert.ok(snapshots.some(b=>b.items[0].published['buffer:a:1']?.success));
 const next=await publishReadyBatch(first,rows,{publish:async(r,p,i,d)=>{calls.push(d.id);return {scheduled:true};}});
 assert.deepEqual(calls,['buffer:a:1','zernio:b:2','zernio:b:2']);assert.equal(next.items[0].state,'scheduled');
});
