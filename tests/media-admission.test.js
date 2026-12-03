import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {identifyMedia} from '../src/media-admission.js';
const read=name=>new Uint8Array(fs.readFileSync(new URL('./fixtures/media/'+name,import.meta.url)));
for(const [file,mime,format] of [['valid.jpg','image/jpeg','jpeg'],['valid.png','image/png','png'],['valid.webp','image/webp','webp']])test('real fixture identification '+file,()=>{
 const bytes=read(file);assert.deepEqual(identifyMedia(bytes,mime),{ok:true,format,mime,byteLength:bytes.length});
 const offset=new Uint8Array(bytes.length+12);offset.set(bytes,7);assert.equal(identifyMedia(offset.subarray(7,7+bytes.length),mime).format,format);
});
test('content identification rejects unsupported, malformed signatures and mismatched MIME',()=>{
 for(const name of ['disguised-html.jpg','disguised-svg.png'])assert.deepEqual(identifyMedia(read(name),'image/jpeg'),{ok:false,code:'unsupported_type'});
 for(const bytes of [new Uint8Array(),new TextEncoder().encode('GIF89a'),new TextEncoder().encode('RIFF0000NOPE')])assert.equal(identifyMedia(bytes,'image/png').ok,false);
 assert.deepEqual(identifyMedia(read('png-named-jpeg.jpg'),'image/jpeg'),{ok:false,code:'mime_mismatch'});
 assert.equal(identifyMedia(read('valid.jpg'),'image/jpeg; charset=utf-8').ok,false);
 assert.deepEqual(identifyMedia({},'image/jpeg'),{ok:false,code:'invalid_bytes'});
});
import {inspectMediaStructure} from '../src/media-admission.js';
for(const [file,mime] of [['valid.jpg','image/jpeg'],['metadata-oriented.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp']])test('bounded structural admission '+file,()=>{
 const r=inspectMediaStructure(read(file),mime);assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.width,1200);assert.equal(r.height,800);assert.equal(r.validation,'structure_only');assert.equal(r.animated,false);
});
test('corruption, truncation, trailing content and animation reject',()=>{
 for(const [name,mime] of [['truncated.jpg','image/jpeg'],['corrupt.png','image/png'],['animated.webp','image/webp']])assert.equal(inspectMediaStructure(read(name),mime).ok,false,name);
 for(const [name,mime] of [['valid.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp']]){
  const b=read(name);for(const n of [0,1,7,12,Math.floor(b.length/2),b.length-1])assert.equal(inspectMediaStructure(b.subarray(0,n),mime).ok,false,name+':'+n);
  const tail=new Uint8Array(b.length+1);tail.set(b);assert.equal(inspectMediaStructure(tail,mime).ok,false);
 }
 assert.equal(inspectMediaStructure(read('animated.webp'),'image/webp').code,'animation_rejected');
});
const crc=(b)=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;};
function chunk(type,payload=new Uint8Array()){
 const b=new Uint8Array(payload.length+12),v=new DataView(b.buffer);v.setUint32(0,payload.length);b.set(new TextEncoder().encode(type),4);b.set(payload,8);v.setUint32(b.length-4,crc(b.subarray(4,b.length-4)));return b;
}
const join=(...arrays)=>{const b=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let i=0;for(const a of arrays){b.set(a,i);i+=a.length;}return b;};
test('PNG rejects bad CRC, hostile chunk lengths, APNG and unknown critical structures',()=>{
 const b=read('valid.png'),bad=b.slice();bad[20]^=1;assert.equal(inspectMediaStructure(bad,'image/png').code,'malformed_container');
 const huge=b.slice();huge.fill(255,8,12);assert.equal(inspectMediaStructure(huge,'image/png').ok,false);
 for(const type of ['acTL','fcTL','fdAT'])assert.equal(inspectMediaStructure(join(b.subarray(0,33),chunk(type,new Uint8Array(8)),b.subarray(33)),'image/png').code,'animation_rejected');
 assert.equal(inspectMediaStructure(join(b.subarray(0,33),chunk('ABCD'),b.subarray(33)),'image/png').code,'unsupported_structure');
});
test('JPEG rejects segment overrun, missing scan and unsupported coding',()=>{
 const b=read('valid.jpg'),bad=b.slice();bad[4]=255;bad[5]=255;assert.equal(inspectMediaStructure(bad,'image/jpeg').ok,false);
 assert.equal(inspectMediaStructure(new Uint8Array([255,216,255,217]),'image/jpeg').ok,false);
 const at=b.findIndex((v,i)=>v===255&&b[i+1]===192);assert(at>0);const progressive=b.slice();progressive[at+1]=194;assert.equal(inspectMediaStructure(progressive,'image/jpeg').code,'unsupported_structure');
});
test('WebP rejects RIFF/chunk lengths, unknown chunks and animation without relying on filename',()=>{
 const b=read('valid.webp'),bad=b.slice();bad[4]^=1;assert.equal(inspectMediaStructure(bad,'image/webp').ok,false);
 const big=b.slice();big.fill(255,16,20);assert.equal(inspectMediaStructure(big,'image/webp').ok,false);
 const unknown=b.slice();unknown.set(new TextEncoder().encode('ABCD'),12);assert.equal(inspectMediaStructure(unknown,'image/webp').code,'unsupported_structure');
 const vp8x=new Uint8Array(30);vp8x.set(new TextEncoder().encode('RIFF'),0);new DataView(vp8x.buffer).setUint32(4,22,true);vp8x.set(new TextEncoder().encode('WEBPVP8X'),8);new DataView(vp8x.buffer).setUint32(16,10,true);vp8x[20]=2;
 assert.equal(inspectMediaStructure(vp8x,'image/webp').code,'animation_rejected');
});

import {admitMedia,resolveMediaPolicy,EXPERIMENTAL_MEDIA_POLICY} from '../src/media-admission.js';
function pngDimensions(w,h){const b=read('valid.png'),ihdr=b.slice(16,29),v=new DataView(ihdr.buffer);v.setUint32(0,w);v.setUint32(4,h);return join(b.subarray(0,8),chunk('IHDR',ihdr),b.subarray(33));}
test('experimental defaults and policy validation fail closed',()=>{
 assert.deepEqual(EXPERIMENTAL_MEDIA_POLICY,{maxBytes:8388608,maxPixels:24000000,maxAxis:8192,maxAspect:100});
 for(const policy of [null,[],{maxBytes:Infinity},{maxBytes:8388609},{maxPixels:0},{maxAxis:1.5},{maxAspect:NaN},{unknown:1}])assert.equal(resolveMediaPolicy(policy).code,'invalid_policy');
 assert.equal(admitMedia(read('valid.jpg'),{mime:'image/jpeg',oops:true}).code,'invalid_options');
 assert.equal(admitMedia(new Proxy(new Uint8Array(),{}),{mime:'image/png'}).ok,false);
});
test('byte-size just-below, exact and above configurable bound',()=>{
 const b=read('valid.jpg');for(const maxBytes of [b.length,b.length+1])assert.equal(admitMedia(b,{mime:'image/jpeg',policy:{maxBytes}}).ok,true);
 assert.equal(admitMedia(b,{mime:'image/jpeg',policy:{maxBytes:b.length-1}}).code,'byte_limit');
 assert.equal(admitMedia(new Uint8Array(8388609),{mime:'image/jpeg'}).code,'byte_limit');
});
test('real PNG dimensions and pixel limits at default boundaries; compressed pixels remain unverified',()=>{
 for(const [w,h,ok,code] of [[5999,4000,true],[6000,4000,true],[6001,4000,false,'pixel_limit'],[8191,10,true],[8192,10,true],[8193,10,false,'axis_limit']]){
  const r=admitMedia(pngDimensions(w,h),{mime:'image/png',policy:{maxAspect:1000}});assert.equal(r.ok,ok,w+'x'+h);if(!ok)assert.equal(r.code,code);
 }
 assert.equal(admitMedia(pngDimensions(0,1),{mime:'image/png'}).code,'malformed_container');
 assert.equal(admitMedia(pngDimensions(2147483647,2147483647),{mime:'image/png'}).code,'pixel_limit');
});
test('experimental aspect ratio just-below, exact and above',()=>{
 for(const [w,ok] of [[999,true],[1000,true],[1001,false]]){const r=admitMedia(pngDimensions(w,10),{mime:'image/png'});assert.equal(r.ok,ok);if(!ok)assert.equal(r.code,'aspect_limit');}
});
test('all successful facts contain no raw bytes/metadata and all failures have stable sanitized codes',()=>{
 const r=admitMedia(read('metadata-oriented.jpg'),{mime:'image/jpeg'});assert.equal(r.ok,true);assert.equal(r.width,1200);assert.equal(r.height,800);assert.equal(r.pixelCount,960000);
 assert.deepEqual(Object.keys(r).sort(),['ok','format','mime','byteLength','width','height','animated','validation','pixelCount'].sort());
 assert(!JSON.stringify(r).includes('SYNTHETIC'));
 for(const [file,mime,code] of [['animated.webp','image/webp','animation_rejected'],['oversized-pixels.png','image/png','pixel_limit'],['oversized-axis.png','image/png','axis_limit'],['extreme-aspect.png','image/png','aspect_limit'],['png-named-jpeg.jpg','image/jpeg','mime_mismatch']])assert.deepEqual(admitMedia(read(file),{mime}),{ok:false,code});
});

// Integration audit cases use real containers with in-memory adversarial chunks.
test('exported entry points sanitize hostile byte objects',()=>{
 const hostile=new Proxy(new Uint8Array(),{});
 assert.deepEqual(identifyMedia(hostile,'image/png'),{ok:false,code:'invalid_bytes'});
 assert.equal(inspectMediaStructure(hostile,'image/png').ok,false);
});
test('PNG rejects malformed fixed ancillary lengths and ordering',()=>{
 const b=read('valid.png');
 for(const [type,size] of [['cHRM',32],['gAMA',4],['sRGB',1],['pHYs',9],['tIME',7]]){
  for(const n of [size-1,size+1])assert.equal(inspectMediaStructure(join(b.subarray(0,33),chunk(type,new Uint8Array(n)),b.subarray(33)),'image/png').code,'malformed_container');
 }
 const gamma=new Uint8Array([0,0,177,143]);
 assert.equal(inspectMediaStructure(join(b.subarray(0,33),chunk('gAMA',gamma),b.subarray(33)),'image/png').ok,true);
 assert.equal(inspectMediaStructure(join(b.subarray(0,b.length-12),chunk('gAMA',gamma),b.subarray(b.length-12)),'image/png').ok,false);
});
test('parser structural part count is bounded',()=>{
 const b=read('valid.png'),comments=Array.from({length:4096},()=>chunk('tEXt',new Uint8Array([97,0])));
 assert.equal(inspectMediaStructure(join(b.subarray(0,33),...comments,b.subarray(33)),'image/png').code,'structure_limit');
});
