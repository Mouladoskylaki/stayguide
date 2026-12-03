import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareMediaDerivatives,copyVerifiedMedia,inspectDerivativeMetadata} from '../src/media-derivatives.js';
import {createOfflineProcessor} from './helpers/media-offline-processor.mjs';
const read=n=>new Uint8Array(readFileSync(new URL('./fixtures/media/'+n,import.meta.url)));
const stream=b=>new ReadableStream({start(c){c.enqueue(b);c.close();}});
for(const [file,mime] of [['valid.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp'],['metadata-oriented.jpg','image/jpeg']])test('real local derivative processing and independent reopen '+file,async()=>{
 const adapter=createOfflineProcessor(),r=await prepareMediaDerivatives(stream(read(file)),{mime},adapter);assert.equal(r.ok,true,JSON.stringify(r));
 const saved=copyVerifiedMedia(r.batch);assert.deepEqual(saved.outputs.map(o=>o.target),[480,960,1600]);
 assert.deepEqual(adapter.counters,{inputDecodes:1,transforms:1,outputDecodes:3});
 assert.equal(saved.source.width,file==='metadata-oriented.jpg'?800:1200);
 for(const o of saved.outputs){assert.equal(inspectDerivativeMetadata(o.bytes).ok,true);assert.equal(o.privacy.exif,'PASS');assert.equal(o.privacy.c2pa,'UNVERIFIED');assert(o.sha256.length===64);}
 saved.outputs[0].bytes.fill(0);assert.equal(copyVerifiedMedia(r.batch).outputs[0].bytes[0],255);
 assert.equal(copyVerifiedMedia({id:r.batch.id}),null);
});
test('admission failure performs no decode or transform',async()=>{
 const a=createOfflineProcessor();const r=await prepareMediaDerivatives(stream(read('animated.webp')),{mime:'image/webp'},a);assert.equal(r.ok,false);assert.equal(a.counters.inputDecodes,0);
});
test('processor failures are sanitized and produce no verified batch',async()=>{
 const a=createOfflineProcessor();a.transform=async()=>{throw Error('synthetic sensitive internal');};
 const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},a);assert.deepEqual(r,{ok:false,code:'processor_failed',possibleProcessing:true});
});
test('timeout or cancellation does not expose a late verified batch',async()=>{
 for(const cancel of [false,true]){
  const a=createOfflineProcessor(),controller=new AbortController();let calls=0;
  a.inspectInput=()=>{calls++;if(cancel)controller.abort();return new Promise(()=>{});};
  const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg',signal:controller.signal,timeoutMs:20},a);
  assert.equal(r.ok,false);assert.equal(r.code,cancel?'pipeline_cancelled_uncertain':'pipeline_timeout_uncertain');assert.equal(calls,1);assert.equal(r.possibleProcessing,true);
 }
});
test('invalid options fail closed without throwing during cleanup',async()=>{
 for(const options of [null,{}, {mime:'image/jpeg',signal:{}},{mime:'image/jpeg',timeoutMs:0},{mime:'image/jpeg',unexpected:true}]){
  const r=await prepareMediaDerivatives(stream(read('valid.jpg')),options,{});assert.equal(r.ok,false);
 }
});
import {inspectOfflinePixels} from './helpers/media-offline-processor.mjs';
import {inspectImage} from '../scripts/media-processing-feasibility.mjs';
let baselineOutputs;
async function actualOutputs(){
 if(!baselineOutputs){const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},createOfflineProcessor());assert.equal(r.ok,true);baselineOutputs=copyVerifiedMedia(r.batch).outputs;}
 return baselineOutputs.map(o=>({...o,bytes:o.bytes.slice()}));
}
function adapterWithOutputs(outputs){const a=createOfflineProcessor();a.transform=async()=>outputs;return a;}
function insertApp(bytes,marker,payload){const b=new Uint8Array(bytes.length+payload.length+4);b.set(bytes.subarray(0,2));b.set([255,marker,(payload.length+2)>>>8,(payload.length+2)&255],2);b.set(payload,6);b.set(bytes.subarray(2),6+payload.length);return b;}
test('actual synthetic EXIF/GPS/XMP/IPTC presence and removal, orientation pixels',async()=>{
 const raw=read('metadata-oriented.jpg'),input=await inspectImage(Buffer.from(raw));
 assert.deepEqual(input.metadata,{exif:true,gps:true,xmp:true,iptc:true});assert.equal(input.orientation,6);
 const r=await prepareMediaDerivatives(stream(raw),{mime:'image/jpeg'},createOfflineProcessor());assert.equal(r.ok,true);
 for(const o of copyVerifiedMedia(r.batch).outputs){
  const decoded=await inspectImage(Buffer.from(o.bytes));assert.deepEqual(decoded.metadata,{exif:false,gps:false,xmp:false,iptc:false});assert.equal(decoded.orientation,1);
  const p=await inspectOfflinePixels(o.bytes);assert.equal(p.width*3,p.height*2);
  const [blue,red,yellow,green]=p.quadrantMedian;
  assert(blue[2]>200&&blue[0]<50);assert(red[0]>200&&red[1]<50);assert(yellow[0]>200&&yellow[1]>200);assert(green[1]>80&&green[0]<50);
 }
});
test('actual generated derivatives with injected metadata cannot be published',async()=>{
 for(const [marker,text] of [[225,'Exif\0\0SYNTHETIC'],[225,'http://ns.adobe.com/xap/1.0/\0SYNTHETIC'],[237,'Photoshop 3.0\0SYNTHETIC'],[235,'SYNTHETIC UNKNOWN'],[254,'SYNTHETIC COMMENT']]){
  const outputs=await actualOutputs();outputs[0].bytes=insertApp(outputs[0].bytes,marker,new TextEncoder().encode(text));
  assert.equal(inspectDerivativeMetadata(outputs[0].bytes).code,'output_metadata_rejected');
  const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},adapterWithOutputs(outputs));assert.equal(r.code,'output_metadata_rejected');assert.equal(r.batch,undefined);
 }
});
test('oversize, wrong type, wrong targets and wrong output dimensions fail closed',async()=>{
 for(const mutate of [o=>{o[0].bytes=new Uint8Array(80001);},o=>{o[0].mime='image/png';},o=>{o[0].target=960;},o=>{o[0].bytes=o[2].bytes;},o=>{o.pop();}]){
  const outputs=await actualOutputs();mutate(outputs);const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},adapterWithOutputs(outputs));assert.equal(r.ok,false);assert.equal(r.batch,undefined);
 }
});
test('derivative stream is byte bounded and fully validated',async()=>{
 const outputs=await actualOutputs();const b=outputs[0].bytes;outputs[0].bytes=stream(b);
 const good=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},adapterWithOutputs(outputs));assert.equal(good.ok,true);
 const bad=await actualOutputs();let cancelled=false;bad[0].bytes=new ReadableStream({start(c){c.enqueue(new Uint8Array(80001));},cancel(){cancelled=true;}});
 const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},adapterWithOutputs(bad));assert.equal(r.ok,false);assert(cancelled);
});
test('independent decode refusal prevents verified output even with valid JPEG structure',async()=>{
 const a=createOfflineProcessor();a.inspectOutput=async()=>({decoded:false,format:'JPEG',frames:1,width:480,height:320,orientation:1});
 const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},a);assert.equal(r.code,'output_decode_rejected');assert.equal(r.batch,undefined);
});
test('recognized APP0 JFIF extension payloads are refused',async()=>{
 const outputs=await actualOutputs();outputs[0].bytes=insertApp(outputs[0].bytes,224,new Uint8Array(15));
 assert.equal(inspectDerivativeMetadata(outputs[0].bytes).code,'output_metadata_rejected');
});
test('provider-thrown error code cannot spoof sanitized pipeline failures',async()=>{
 const a=createOfflineProcessor();a.inspectInput=async()=>{throw {mediaCode:'SYNTHETIC_PRIVATE_DETAIL'};};
 const r=await prepareMediaDerivatives(stream(read('valid.jpg')),{mime:'image/jpeg'},a);
 assert.deepEqual(r,{ok:false,code:'processor_failed',possibleProcessing:true});
});
