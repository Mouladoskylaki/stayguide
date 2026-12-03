import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runOfflinePipeline,writeOfflineEvidence} from '../scripts/media-pipeline-offline.mjs';
import {prepareMediaDerivatives,copyVerifiedMedia} from '../src/media-derivatives.js';
import {admitMedia} from '../src/media-admission.js';
import {createMediaPublication} from '../src/media-publication.js';
import {createOfflineProcessor,createMemoryMediaBackend,makeSmallSyntheticImage} from './helpers/media-offline-processor.mjs';
const read=n=>new Uint8Array(readFileSync(new URL('./fixtures/media/'+n,import.meta.url)));
const stream=b=>new ReadableStream({start(c){c.enqueue(b);c.close();}});
const context={ownerId:'owner-test',propertyId:'property-test',slot:'cover'};
test('complete real four-fixture vertical slice, replacement, duplicate and delete',async()=>{
 const r=await runOfflinePipeline();assert.equal(r.cases.length,4);
 for(const c of r.cases){assert.equal(c.outputs.length,3);assert.equal(c.counts.transforms,1);assert.equal(c.counts.outputDecodes,3);assert.equal(c.lifecycle.deletedRevision,3);assert.equal(c.lifecycle.remainingPrivateObjects,0);assert.equal(c.lifecycle.visibleObjects,0);}
});
test('real tiny synthetic image produces three non-upscaled derivatives',async()=>{
 const raw=await makeSmallSyntheticImage(),r=await prepareMediaDerivatives(stream(raw),{mime:'image/png'},createOfflineProcessor());assert.equal(r.ok,true,JSON.stringify(r));
 for(const o of copyVerifiedMedia(r.batch).outputs){assert.equal(o.width,8);assert.equal(o.height,5);}
});
test('malformed compressed PNG may pass structure but actual decoder blocks publication',async()=>{
 const b=read('valid.png');let at=8;
 while(String.fromCharCode(...b.subarray(at+4,at+8))!=='IDAT')at+=12+new DataView(b.buffer).getUint32(at);
 const n=new DataView(b.buffer).getUint32(at);b.fill(255,at+10,at+8+n);
 let crc=0xffffffff;for(const value of b.subarray(at+4,at+8+n)){crc^=value;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
 new DataView(b.buffer).setUint32(at+8+n,(crc^0xffffffff)>>>0);
 assert.equal(admitMedia(b,{mime:'image/png'}).ok,true);
 const a=createOfflineProcessor(),r=await prepareMediaDerivatives(stream(b),{mime:'image/png'},a);assert.equal(r.ok,false);assert.equal(a.counters.transforms,0);
 const backend=createMemoryMediaBackend(),p=createMediaPublication(backend);assert.equal((await p.replace(context,{operationId:'bad',expectedRevision:0},r.batch)).code,'unverified_media');assert.equal(backend.puts,0);
});
test('rejected input, failed processor and invalid output cannot cross publication gate',async()=>{
 for(const mode of ['input','processor','output']){
  const backend=createMemoryMediaBackend(),p=createMediaPublication(backend),a=createOfflineProcessor();
  if(mode==='processor')a.transform=async()=>{throw Error('synthetic sensitive failure');};
  if(mode==='output')a.transform=async()=>[{target:480,mime:'image/jpeg',bytes:new Uint8Array()}];
  const r=await prepareMediaDerivatives(stream(read(mode==='input'?'animated.webp':'valid.jpg')),{mime:mode==='input'?'image/webp':'image/jpeg'},a);
  assert.equal(r.ok,false);assert.equal((await p.replace(context,{operationId:'blocked',expectedRevision:0},r.batch)).code,'unverified_media');assert.equal(backend.visibleKeys().length,0);assert.equal(backend.puts,0);
 }
});
test('timeout and pre-cancelled pipeline never publish even if processor resolves late',async()=>{
 let finish,arrive;const at=new Promise(r=>arrive=r),a=createOfflineProcessor();a.inspectInput=()=>{arrive();return new Promise(r=>finish=r);};
 const pending=prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg',timeoutMs:20},a);await at;
 const r=await pending;assert.equal(r.code,'pipeline_timeout_uncertain');finish({decoded:true,frames:1,format:'JPEG',width:1200,height:800,orientation:1});await new Promise(r=>setImmediate(r));assert.equal(a.counters.transforms,0);
 const controller=new AbortController();controller.abort();const cancelled=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg',signal:controller.signal},a);assert.equal(cancelled.code,'pipeline_cancelled');
 const backend=createMemoryMediaBackend(),p=createMediaPublication(backend);assert.equal((await p.replace(context,{operationId:'bad',expectedRevision:0},r.batch)).ok,false);assert.equal(backend.puts,0);
});
test('offline evidence writer rejects external destinations without writing',async()=>{
 await assert.rejects(writeOfflineEvidence('/tmp/not-approved'),/unsafe_evidence_path/);
});
