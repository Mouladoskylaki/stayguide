import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {admitMedia} from '../src/media-admission.js';
import {processAdmittedMedia} from '../src/media-admission-stream.js';
const read=n=>new Uint8Array(readFileSync(new URL('./fixtures/media/'+n,import.meta.url)));
for(const [file,mime] of [['valid.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp']]){
 test('deterministic bounded truncation and MIME mutation '+file,()=>{
  const b=read(file);assert.equal(admitMedia(b,{mime}).ok,true);
  for(const n of [1,2,7,12,31,Math.floor(b.length/2),b.length-2,b.length-1])assert.equal(admitMedia(b.subarray(0,n),{mime}).ok,false);
  for(const wrong of ['image/gif','image/svg+xml','text/html',mime+';x=1'])assert.equal(admitMedia(b,{mime:wrong}).code,'mime_mismatch');
 });
}
test('JPEG empty tables and zero quantization reject before decoder',()=>{
 const b=read('valid.jpg');let i=2;while(b[i+1]!==219)i+=2+(b[i+2]*256+b[i+3]);
 const zero=b.slice();zero[i+5]=0;assert.equal(admitMedia(zero,{mime:'image/jpeg'}).code,'malformed_container');
 const empty=new Uint8Array(b.length-65);empty.set(b.subarray(0,i));empty.set([255,219,0,2],i);empty.set(b.subarray(i+69),i+4);
 assert.equal(admitMedia(empty,{mime:'image/jpeg'}).ok,false);
});
test('metadata segment declared lengths cannot hide past bounds',()=>{
 const b=read('metadata-oriented.jpg');assert.equal(admitMedia(b,{mime:'image/jpeg'}).ok,true);
 for(const size of [0,1,65535]){const x=b.slice();x[4]=size>>>8;x[5]=size&255;assert.equal(admitMedia(x,{mime:'image/jpeg'}).ok,false);}
});
test('PNG seeded header mutations always reject CRC rather than throw',()=>{
 const b=read('valid.png');let seed=731;
 for(let k=0;k<64;k++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const x=b.slice();x[16+seed%13]^=1<<(seed%8);assert.equal(admitMedia(x,{mime:'image/png'}).code,'malformed_container');}
});
test('WebP hostile unsigned RIFF and chunk sizes reject',()=>{
 for(const offset of [4,16])for(const size of [0,1,0x7fffffff,0xffffffff]){const b=read('valid.webp');new DataView(b.buffer).setUint32(offset,size,true);assert.equal(admitMedia(b,{mime:'image/webp'}).ok,false);}
});
test('full decoding is explicitly not implied by structural admission',()=>{
 const b=read('valid.jpg');const scan=b.findIndex((v,i)=>v===255&&b[i+1]===218);assert(scan>0);
 const start=scan+2+b[scan+2]*256+b[scan+3];b.fill(1,start,b.length-2);
 const r=admitMedia(b,{mime:'image/jpeg'});assert.equal(r.ok,true);assert.equal(r.validation,'structure_only');
});
test('all historical hostile fixtures are stopped before injected processing',async()=>{
 let calls=0;
 for(const [name,mime] of [['animated.webp','image/webp'],['corrupt.png','image/png'],['truncated.jpg','image/jpeg'],['disguised-html.jpg','image/jpeg'],['disguised-svg.png','image/png'],['oversized-axis.png','image/png'],['oversized-pixels.png','image/png'],['extreme-aspect.png','image/png']]){
  const r=await processAdmittedMedia(new ReadableStream({start(c){c.enqueue(read(name));c.close();}}),{mime},()=>{calls++;});assert.equal(r.ok,false,name);
 }
 assert.equal(calls,0);
});
