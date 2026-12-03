import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {detectMime,inspectImage,validateInput,EXPERIMENTAL_LIMITS} from '../scripts/media-processing-feasibility.mjs';
const root=new URL('./fixtures/media/',import.meta.url),read=n=>fs.readFileSync(new URL(n,root));
const manifest=JSON.parse(read('manifest.json'));
test('synthetic fixture inventory hashes and decoded identity are reproducible',async()=>{
 for(const row of manifest.fixtures){const b=read(row.file);assert.equal(b.length,row.bytes);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),row.sha256);if(row.format){const i=await inspectImage(b);assert.equal(i.format,row.format);assert.equal(i.width,row.width);assert.equal(i.height,row.height);assert.equal(i.frames,row.frames);}}
 assert(manifest.unavailable.some(x=>x.includes('C2PA')));
});
for(const [file,mime] of [['valid.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp']])test('real decode '+file,async()=>{assert.equal(detectMime(read(file)),mime);const i=await validateInput(read(file),mime);assert.equal(i.width,1200);assert.equal(i.height,800);});
for(const file of ['truncated.jpg','corrupt.png'])test('actual decode rejects '+file,async()=>assert.rejects(()=>validateInput(read(file),detectMime(read(file))),/decode_rejected/));
for(const file of ['disguised-html.jpg','disguised-svg.png'])test('content rejects disguised '+file,async()=>assert.rejects(()=>validateInput(read(file),'image/jpeg'),/unsupported_content/));
test('real PNG with JPEG extension is not trusted as JPEG',async()=>{assert.equal(detectMime(read('png-named-jpeg.jpg')),'image/png');await assert.rejects(()=>validateInput(read('png-named-jpeg.jpg'),'image/jpeg'),/mime_mismatch/);});
test('animated WebP is decoded as multiple frames and rejected',async()=>{assert.equal((await inspectImage(read('animated.webp'))).frames,2);await assert.rejects(()=>validateInput(read('animated.webp'),'image/webp'),/animation_rejected/);});
test('synthetic EXIF GPS device orientation and XMP IPTC are present in genuine JPEG',async()=>{const i=await validateInput(read('metadata-oriented.jpg'),'image/jpeg');assert.equal(i.orientation,6);assert.deepEqual(i.metadata,{exif:true,gps:true,xmp:true,iptc:true});});
for(const [file,reason] of [['oversized-pixels.png','pixel_limit'],['oversized-axis.png','axis_limit'],['extreme-aspect.png','aspect_limit']])test('experimental bounds reject '+file,async()=>assert.rejects(()=>validateInput(read(file),'image/png'),new RegExp(reason)));
test('actual buffer byte bound is enforced before decoding',async()=>assert.rejects(()=>validateInput(Buffer.concat([read('valid.jpg'),Buffer.alloc(EXPERIMENTAL_LIMITS.bytes+1)]),'image/jpeg'),/input_byte_limit/));

import {processImage,inspectJpeg,runFeasibility} from '../scripts/media-processing-feasibility.mjs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const qa=fileURLToPath(new URL('../.local/qa/sg-p30-feasibility-01/',import.meta.url));
for(const file of ['valid.jpg','valid.png','valid.webp','metadata-oriented.jpg'])test('genuine resize/encode/independent structure '+file,async()=>{
 const result=await processImage(read(file),detectMime(read(file)));
 assert.equal(result.outputs.length,3);assert(result.peakRssKiB>0);assert(result.elapsedMs>0);assert(result.cpuSeconds>0);
 const rotated=file==='metadata-oriented.jpg';
 for(const o of result.outputs){
  const b=Buffer.from(o.data,'base64'),independent=inspectJpeg(b),decoded=await inspectImage(b);
  assert.equal(decoded.format,'JPEG');assert.equal(independent.width,decoded.width);assert.equal(independent.height,decoded.height);
  assert.equal(decoded.width,rotated?Math.round(Math.min(o.target,1200)*2/3):Math.min(o.target,1200));
  assert.equal(decoded.height,rotated?Math.min(o.target,1200):Math.round(Math.min(o.target,1200)*2/3));
  assert.deepEqual(decoded.metadata,{exif:false,gps:false,xmp:false,iptc:false});assert.equal(decoded.orientation,1);
  for(const text of ['SYNTHETIC CAMERA','SYNTHETIC-XMP','SYNTHETIC-AUTHOR'])assert(!b.includes(Buffer.from(text)));
  assert(!b.equals(read(file)));assert(o.bytes<=[80000,180000,350000][[480,960,1600].indexOf(o.target)]);
 }
});
test('independent JPEG parser rejects metadata, truncation and trailing bytes',()=>{
 assert.throws(()=>inspectJpeg(read('metadata-oriented.jpg')),/unexpected_metadata/);
 assert.throws(()=>inspectJpeg(read('truncated.jpg')),/invalid_jpeg/);
 assert.throws(()=>inspectJpeg(Buffer.concat([read('valid.jpg'),Buffer.from('trailing')])),/invalid_jpeg/);
});
test('invalid inputs never reach successful processing',async()=>{
 for(const f of ['truncated.jpg','corrupt.png','animated.webp','oversized-pixels.png','extreme-aspect.png'])await assert.rejects(()=>processImage(read(f),detectMime(read(f))));
});
test('actual output writes persist; injected write failure cleans only its own new directory',async()=>{
 const prefix='test-'+crypto.randomUUID(),ok=path.join(qa,prefix+'-ok'),fail=path.join(qa,prefix+'-fail');
 try{
  const report=await runFeasibility(fileURLToPath(new URL('valid.jpg',root)),ok);
  for(const o of report.outputs){const b=await fsp.readFile(path.join(ok,o.file));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),o.sha256);}
  await assert.rejects(()=>runFeasibility(fileURLToPath(new URL('valid.jpg',root)),ok),/output_write_failed_or_exists/);
  assert.equal((await fsp.readdir(ok)).length,4);
  await assert.rejects(()=>runFeasibility(fileURLToPath(new URL('valid.jpg',root)),fail,{simulateWriteFailure:true}),/output_write_failed_or_exists/);
  assert.equal(fs.existsSync(fail),false);
  await assert.rejects(()=>runFeasibility(fileURLToPath(new URL('valid.jpg',root)),path.join(qa,'..','escape')),/unsafe_output_path/);
 }finally{await fsp.rm(ok,{recursive:true,force:true});await fsp.rm(fail,{recursive:true,force:true});}
});

import {runOfflinePython} from '../scripts/media-processing-feasibility.mjs';
test('async transport requires real zero exit, one valid JSON result and no stderr',async()=>{
 assert.deepEqual(await runOfflinePython('print("{\\"ok\\":true}")',Buffer.alloc(0)),{ok:true});
 await assert.rejects(()=>runOfflinePython('import sys;print("{\\"ok\\":true}");sys.exit(7)',Buffer.alloc(0)),/processor_unavailable_or_resource_limit/);
 await assert.rejects(()=>runOfflinePython('print("not-json")',Buffer.alloc(0)),/processor_invalid_report/);
 await assert.rejects(()=>runOfflinePython('import sys;sys.stderr.write("SYNTHETIC_INTERNAL");print("{}")',Buffer.alloc(0)),e=>e.message==='processor_unexpected_stderr'&&!e.message.includes('SYNTHETIC_INTERNAL'));
});
test('async transport timeout/output cap reject rather than accepting partial output',async()=>{
 await assert.rejects(()=>runOfflinePython('import time;time.sleep(2);print("{}")',Buffer.alloc(0),{timeoutMs:100}),/processor_timeout/);
 await assert.rejects(()=>runOfflinePython('print("x"*4096)',Buffer.alloc(0),{outputLimit:100}),/processor_output_limit/);
 assert.throws(()=>runOfflinePython('print("{}")',Buffer.alloc(0),{timeoutMs:16000}),/invalid_resource_bound/);
});
