import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readAdmittedMedia,processAdmittedMedia} from '../src/media-admission-stream.js';
const read=name=>new Uint8Array(fs.readFileSync(new URL('./fixtures/media/'+name,import.meta.url)));
function streamOf(bytes,step=4096,onCancel=()=>{}){let at=0;return new ReadableStream({pull(c){if(at>=bytes.length){c.close();return;}c.enqueue(bytes.subarray(at,at+step));at+=step;},cancel:onCancel});}
for(const [file,mime] of [['valid.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp']])test('real fixture stream admits exact bytes '+file,async()=>{
 const b=read(file),stream=streamOf(b);const r=await readAdmittedMedia(stream,{mime});assert.equal(r.ok,true);assert.deepEqual(r.bytes,b);assert.equal(r.facts.validation,'structure_only');assert.equal(stream.locked,false);
});
test('oversized chunk cancels reader and never invokes processor',async()=>{
 let calls=0,cancels=0;const stream=new ReadableStream({pull(c){c.enqueue(new Uint8Array(100));},cancel(){cancels++;}});
 const r=await processAdmittedMedia(stream,{mime:'image/jpeg',policy:{maxBytes:99}},()=>calls++);assert.deepEqual(r,{ok:false,code:'byte_limit'});assert.equal(calls,0);assert.equal(cancels,1);assert.equal(stream.locked,false);
});
test('cumulative byte bound rejects and exact stream length is admitted',async()=>{
 const b=read('valid.png');
 for(const [limit,ok] of [[b.length-1,false],[b.length,true],[b.length+1,true]]){const r=await readAdmittedMedia(streamOf(b,100),{mime:'image/png',policy:{maxBytes:limit}});assert.equal(r.ok,ok);if(!ok)assert.equal(r.code,'byte_limit');}
});
test('all rejected media candidates leave processor call count at zero',async()=>{
 let calls=0;
 for(const [file,mime] of [['animated.webp','image/webp'],['corrupt.png','image/png'],['disguised-svg.png','image/png'],['oversized-pixels.png','image/png'],['png-named-jpeg.jpg','image/jpeg']]){
  const r=await processAdmittedMedia(streamOf(read(file)),{mime},()=>calls++);assert.equal(r.ok,false,file);
 }
 assert.equal(calls,0);
});
test('read errors and invalid chunk types are sanitized',async()=>{
 let calls=0;
 const r=await processAdmittedMedia(new ReadableStream({pull(){throw Error('SYNTHETIC_PRIVATE_DETAIL');}}),{mime:'image/png'},()=>calls++);
 assert.deepEqual(r,{ok:false,code:'stream_read_failed'});assert.equal(calls,0);
 assert.deepEqual(await readAdmittedMedia(new ReadableStream({start(c){c.enqueue('not bytes');}}),{mime:'image/png'}),{ok:false,code:'invalid_chunk'});
});
test('abort before reading and during stalled read never dispatch processor',async()=>{
 for(const pre of [true,false]){
  const ac=new AbortController();let calls=0,cancels=0;const stream=new ReadableStream({pull(){return new Promise(()=>{});},cancel(){cancels++;}});
  if(pre)ac.abort();else setTimeout(()=>ac.abort(),10);
  const r=await processAdmittedMedia(stream,{mime:'image/png',signal:ac.signal},()=>calls++);assert.deepEqual(r,{ok:false,code:'stream_cancelled'});assert.equal(calls,0);assert.equal(cancels,1);assert.equal(stream.locked,false);
 }
});
test('stalled read is bounded even when underlying cancel never settles',async()=>{
 let calls=0;const stream=new ReadableStream({pull(){return new Promise(()=>{});},cancel(){return new Promise(()=>{});}});
 const r=await processAdmittedMedia(stream,{mime:'image/png',timeoutMs:10},()=>calls++);assert.deepEqual(r,{ok:false,code:'stream_timeout'});assert.equal(calls,0);assert.equal(stream.locked,false);
});
test('fragment and empty-chunk count bound prevents unbounded buffering',async()=>{
 let cancels=0;const s=new ReadableStream({pull(c){c.enqueue(new Uint8Array());},cancel(){cancels++;}});
 assert.deepEqual(await readAdmittedMedia(s,{mime:'image/png',maxChunks:2}),{ok:false,code:'stream_chunk_limit'});assert.equal(cancels,1);
});
test('injected processor receives admitted private copy and immutable facts once; result is SIMULATED',async()=>{
 let calls=0;const b=read('valid.jpg');const r=await processAdmittedMedia(streamOf(b),{mime:'image/jpeg'},(bytes,facts,{signal})=>{calls++;assert.notEqual(bytes,b);assert.deepEqual(bytes,b);assert(Object.isFrozen(facts));assert.equal(signal.aborted,false);return 'SIMULATED_PROCESSOR_RESULT';});
 assert.equal(calls,1);assert.equal(r.ok,true);assert.equal(r.value,'SIMULATED_PROCESSOR_RESULT');
});
test('producer mutation after consumption cannot change accumulated chunks',async()=>{
 const b=read('valid.png'),first=b.slice(0,20);let n=0;
 const s=new ReadableStream({pull(c){if(n++===0)c.enqueue(first);else{first.fill(0);c.enqueue(b.slice(20));c.close();}}},{highWaterMark:0});
 const r=await readAdmittedMedia(s,{mime:'image/png'});assert.equal(r.ok,true);assert.deepEqual(r.bytes,b);
});
test('processor errors sanitize and timeout requests cancellation without retries',async()=>{
 let calls=0;const b=read('valid.png');
 assert.deepEqual(await processAdmittedMedia(streamOf(b),{mime:'image/png'},()=>{throw Error('SECRET');}),{ok:false,code:'processor_failed'});
 let aborted=false;
 const r=await processAdmittedMedia(streamOf(b),{mime:'image/png',timeoutMs:20},(_,__,{signal})=>{calls++;signal.addEventListener('abort',()=>aborted=true);return new Promise(()=>{});});
 assert.deepEqual(r,{ok:false,code:'processor_timeout_uncertain'});assert.equal(calls,1);assert.equal(aborted,true);
});
test('locked/invalid streams and invalid resource options fail safely',async()=>{
 assert.equal((await readAdmittedMedia({},{})).code,'invalid_stream');
 const s=streamOf(read('valid.jpg'));const r=s.getReader();assert.equal((await readAdmittedMedia(s,{})).code,'invalid_stream');r.releaseLock();
 for(const options of [{timeoutMs:0},{maxChunks:Infinity},{unknown:true},{signal:{}}])assert.equal((await readAdmittedMedia(streamOf(new Uint8Array()),options)).code,'invalid_options');
});
