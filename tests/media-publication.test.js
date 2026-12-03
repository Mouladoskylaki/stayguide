import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareMediaDerivatives} from '../src/media-derivatives.js';
import {createMediaPublication} from '../src/media-publication.js';
import {createMemoryMediaBackend,createOfflineProcessor} from './helpers/media-offline-processor.mjs';
const context=()=>({ownerId:'owner-test',propertyId:'property-test',slot:'cover'});
const op=(id,rev)=>({operationId:id,expectedRevision:rev});
let batch;
async function verified(){if(!batch){const b=new Uint8Array(readFileSync(new URL('./fixtures/media/valid.jpg',import.meta.url)));const r=await prepareMediaDerivatives(new ReadableStream({start(c){c.enqueue(b);c.close();}}),{mime:'image/jpeg'},createOfflineProcessor());assert.equal(r.ok,true);batch=r.batch;}return batch;}
const backend=()=>{const b=createMemoryMediaBackend();return {b,p:createMediaPublication(b)};};
test('verified replace/delete, revision, safe projection and immutable keys',async()=>{
 const {b,p}=backend(),v=await verified();assert.equal((await p.replace(context(),op('one',0),v)).revision,1);const old=b.visibleKeys();assert.equal(old.length,3);
 const view=await p.read(context());assert.equal(view.media.outputs.length,3);assert(!JSON.stringify(view).includes('key'));assert(!JSON.stringify(view).includes('owner'));
 assert.equal((await p.replace(context(),op('two',1),v)).revision,2);assert(old.every(k=>!b.blobs.has(k)));
 assert.equal((await p.remove(context(),op('three',2))).revision,3);assert.equal(b.blobs.size,0);assert.equal((await p.read(context())).media,null);
});
test('forged batch and unauthorized identity never stage objects',async()=>{
 const {b,p}=backend();assert.equal((await p.replace(context(),op('one',0),{})).code,'unverified_media');
 assert.equal((await p.replace({...context(),ownerId:'other'},op('two',0),await verified())).code,'unauthorized');
 assert.equal((await p.read({...context(),propertyId:'other'})).code,'unauthorized');assert.equal(b.puts,0);
});
test('stale revision, invalid expectation and mismatched idempotency reject',async()=>{
 const {b,p}=backend(),v=await verified();await p.replace(context(),op('one',0),v);
 assert.equal((await p.replace(context(),op('two',0),v)).code,'revision_conflict');
 assert.equal((await p.replace(context(),{operationId:'bad'},v)).code,'invalid_publication_request');
 assert.equal((await p.remove(context(),op('one',0))).code,'operation_identity_conflict');assert.equal(b.puts,3);
});
test('duplicate completed request returns receipt without reprocessing or writes',async()=>{
 const {b,p}=backend(),v=await verified();const first=await p.replace(context(),op('one',0),v),again=await p.replace(context(),op('one',0),v);assert.equal(again.replayed,true);assert.equal(first.revision,again.revision);assert.equal(b.puts,3);
});
test('partial private write failure keeps old publication and cleans all staged keys',async()=>{
 const {b,p}=backend(),v=await verified();await p.replace(context(),op('one',0),v);const old=b.visibleKeys();b.faults.putAt=5;b.faults.putAfterWrite=true;
 const r=await p.replace(context(),op('two',1),v);assert.equal(r.code,'publication_failed');assert.deepEqual(b.visibleKeys(),old);assert.equal(b.blobs.size,3);
 assert.equal((await p.replace(context(),op('two',1),v)).code,'operation_failed');assert.equal(b.puts,5);
});
test('cleanup failure is retained for explicit idempotent recovery',async()=>{
 const {b,p}=backend(),v=await verified();await p.replace(context(),op('one',0),v);b.faults.delete=true;
 const r=await p.replace(context(),op('two',1),v);assert(r.ok);assert(r.cleanupPending);assert.equal(b.blobs.size,6);assert.equal(b.visibleKeys().length,3);
 b.faults.delete=false;assert.equal((await p.recover(context(),op('two',1))).cleanupPending,false);assert.equal(b.blobs.size,3);
});
test('ambiguous commit acknowledgement preserves newly attached objects',async()=>{
 const {b,p}=backend();b.faults.commitAfter=true;const r=await p.replace(context(),op('one',0),await verified());assert(r.ok);assert.equal(b.blobs.size,3);assert.equal(b.visibleKeys().length,3);
});
test('unavailable settlement reports uncertainty without deleting possibly published media',async()=>{
 const {b,p}=backend();b.faults.commitAfter=true;b.faults.settle=true;
 const r=await p.replace(context(),op('one',0),await verified());assert.equal(r.code,'publication_uncertain');assert.equal(b.blobs.size,3);
 b.faults.settle=false;assert.equal((await p.recover(context(),op('one',0))).state,'completed');assert.equal(b.blobs.size,3);
});
test('overlapping replace/delete have one claim winner and no orphan visibility',async()=>{
 const {b,p}=backend(),v=await verified();let release,arrive;const at=new Promise(r=>arrive=r),gate=new Promise(r=>release=r);
 b.faults.beforePut=async()=>{arrive();await gate;};const first=p.replace(context(),op('one',0),v);await at;
 assert.equal((await p.remove(context(),op('two',0))).code,'operation_in_progress');assert.equal((await p.replace(context(),op('three',0),v)).code,'operation_in_progress');assert.equal(b.visibleKeys().length,0);
 release();assert((await first).ok);assert.equal(b.visibleKeys().length,3);
});
test('owner change during processing fences late attachment and cleans private writes',async()=>{
 const {b,p}=backend();b.faults.beforePut=async()=>b.setOwner('new-owner');const r=await p.replace(context(),op('one',0),await verified());assert.equal(r.code,'publication_failed');assert.equal(b.visibleKeys().length,0);assert.equal(b.blobs.size,0);
});
test('explicit recovery fences an interrupted pending operation; late private writes stay invisible',async()=>{
 const {b,p}=backend(),v=await verified();let release,arrive;const at=new Promise(r=>arrive=r),gate=new Promise(r=>release=r);
 b.faults.beforePut=async()=>{arrive();await gate;};const first=p.replace(context(),op('one',0),v);await at;
 assert.equal((await p.recover(context(),op('one',0))).state,'failed');release();assert.equal((await first).code,'publication_failed');assert.equal(b.visibleKeys().length,0);assert.equal(b.blobs.size,0);
});
test('backend receipt projects only allowed fields and malformed receipts fail closed',async()=>{
 const {b,p}=backend(),v=await verified();await p.replace(context(),op('one',0),v);
 const original=b.repository.claim;
 b.repository.claim=async()=>({state:'completed',receipt:{ok:true,revision:1,mediaId:'a'.repeat(64),private:'SYNTHETIC_PRIVATE_DETAIL'}});
 const replay=await p.replace(context(),op('one',0),v);assert.equal(JSON.stringify(replay).includes('PRIVATE'),false);
 b.repository.claim=async()=>({state:'completed',receipt:{ok:true,revision:'bad',mediaId:null}});
 assert.equal((await p.replace(context(),op('one',0),v)).code,'publication_uncertain');b.repository.claim=original;
});
