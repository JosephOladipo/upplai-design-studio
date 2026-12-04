import test from 'node:test';
import assert from 'node:assert/strict';
import { getZernioConnections, listZernioAccounts, createZernioPost, normalizeZernioDestinations, zernioReceipt, zernioRequest, zernioDiagnostic } from '../src/zernio.mjs';

const env = { ZERNIO_ENABLED:'true', ZERNIO_API_KEY_1:'one', ZERNIO_ACCOUNT_1_LABEL:'Zernio 1', ZERNIO_API_BASE_URL:'https://zernio.com/api', ZERNIO_REQUEST_TIMEOUT_MS:'30000' };
test('Zernio connections are independently configured without exposing keys', () => {
  const connections=getZernioConnections(env); assert.equal(connections.length,1); assert.equal(connections[0].id,'zernio-1'); assert.equal(connections[0].name,'Zernio 1'); assert.equal(getZernioConnections({ ZERNIO_ENABLED:'false', ZERNIO_API_KEY_1:'one' }).length,0);
});
test('Zernio account discovery uses v1 and normalizes Twitter to x', async () => {
  const connection=getZernioConnections(env)[0]; const accounts=await listZernioAccounts(connection,{fetcher:async(url,init)=>{ assert.equal(url,'https://zernio.com/api/v1/accounts'); assert.equal(init.headers.authorization,'Bearer one'); return new Response(JSON.stringify({accounts:[{_id:'account-1',platform:'twitter',username:'upplai'}]}),{status:200}); }}); assert.deepEqual(accounts[0],{id:'account-1',provider:'zernio',connectionId:'zernio-1',connectionName:'Zernio 1',providerAccountId:'account-1',profileId:null,service:'x',platform:'x',name:'upplai',username:'upplai',avatarUrl:'',status:'connected',capabilities:[]});
});
test('Zernio publishing sends documented v1 request fields and idempotency header', async () => {
  const connection=getZernioConnections(env)[0]; await createZernioPost(connection,{content:'Hello',destinations:[{platform:'x',providerAccountId:'account-1'}],mediaItems:[{type:'image',url:'https://cdn.example/image.png'}],requestId:'request-1',fetcher:async(url,init)=>{ assert.equal(url,'https://zernio.com/api/v1/posts'); assert.equal(init.headers.authorization,'Bearer one'); assert.equal(init.headers['idempotency-key'],'request-1'); assert.deepEqual(JSON.parse(init.body),{content:'Hello',platforms:[{platform:'twitter',accountId:'account-1'}],mediaItems:[{type:'image',url:'https://cdn.example/image.png'}],publishNow:true}); return new Response(JSON.stringify({post:{_id:'post-1',status:'published'}}),{status:201}); }});
});
test('Zernio request normalization preserves account IDs and rejects only missing platform data upstream', () => {
  assert.deepEqual(normalizeZernioDestinations([{ providerAccountId:'actual-account-id-1', platform:'linkedin' }, { accountId:'actual-account-id-2', service:'twitter' }]), [
    { providerAccountId:'actual-account-id-1', platform:'linkedin' },
    { providerAccountId:'actual-account-id-2', platform:'x' }
  ]);
  assert.deepEqual(normalizeZernioDestinations([{ providerAccountId:'actual-account-id-1' }]), [{ providerAccountId:'actual-account-id-1', platform:'' }]);
});
test('Zernio receipt never claims delivery without a provider post identifier', () => {
  assert.deepEqual(zernioReceipt({ post:{ _id:'post-1', status:'published' } }), { accepted:true, postId:'post-1', providerStatus:'published', deliveryStatus:'published' });
  assert.deepEqual(zernioReceipt({ post:{ id:'post-2', status:'queued' } }, { scheduledFor:'2030-01-01T10:00:00.000Z' }), { accepted:true, postId:'post-2', providerStatus:'queued', deliveryStatus:'scheduled' });
  assert.deepEqual(zernioReceipt({ status:'accepted' }), { accepted:false, postId:null, providerStatus:'accepted', deliveryStatus:'unknown' });
});
test('Zernio diagnostics distinguish provider rejection, invalid response, and a network failure', async () => {
  const connection=getZernioConnections(env)[0];
  await assert.rejects(zernioRequest(connection,'/posts',{method:'POST',body:{content:'x'},fetcher:async()=>new Response(JSON.stringify({error:{message:'Invalid media URL'}}),{status:400,headers:{'x-request-id':'provider-1'}})}), error => {
    assert.equal(error.code,'REQUEST_FAILED'); assert.deepEqual(zernioDiagnostic(error), { method:'POST',path:'/v1/posts',durationMs:error.diagnostic.durationMs,upstreamStatus:400,upstreamRequestId:'provider-1',responseBody:'{"error":{"message":"Invalid media URL"}}',errorName:null,networkCode:null,networkMessage:null,parseError:null }); return true;
  });
  await assert.rejects(zernioRequest(connection,'/posts',{method:'POST',body:{content:'x'},fetcher:async()=>new Response('<html>upstream gateway</html>',{status:200})}), error => {
    assert.equal(error.code,'INVALID_RESPONSE'); assert.equal(zernioDiagnostic(error).parseError,'invalid-json'); assert.equal(zernioDiagnostic(error).upstreamStatus,200); return true;
  });
  await assert.rejects(zernioRequest(connection,'/posts',{method:'POST',body:{content:'x'},fetcher:async()=>{ const error=new TypeError('fetch failed'); error.cause={code:'ECONNRESET',message:'socket hang up'}; throw error; }}), error => {
    assert.equal(error.code,'NETWORK_ERROR'); const diagnostic=zernioDiagnostic(error); assert.equal(diagnostic.networkCode,'ECONNRESET'); assert.equal(diagnostic.networkMessage,'socket hang up'); assert.equal(diagnostic.path,'/v1/posts'); return true;
  });
});
