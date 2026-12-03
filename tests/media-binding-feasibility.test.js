import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {localOptions,ROOT} from '../scripts/media-binding-feasibility.mjs';
test('isolated Images options are local-only with fixed binding and no production configuration',()=>{
 const o=localOptions('synthetic-worker');assert.equal(o.host,'127.0.0.1');assert.equal(o.port,0);assert.equal(o.cf,false);assert.deepEqual(o.images,{binding:'IMAGES'});
 for(const field of ['remoteProxyConnectionString','vars','secrets','d1Databases','account_id','assets'])assert.equal(o[field],undefined);
});
test('standalone worker has no application/provider imports or external fetch path',async()=>{
 const s=await fs.readFile(ROOT+'/tests/fixtures/media-binding/worker.mjs','utf8');
 assert(!/\bimport\b|\bfetch\s*\(/.test(s.replace('async fetch(', 'async handle(').split('\n').slice(1).join('\n')));
 assert(s.includes('env.IMAGES.info(request.body)'));assert(s.includes('env.IMAGES.input(request.body)'));
});
import {inspectOutput} from '../scripts/media-binding-feasibility.mjs';
test('output inspection reports real metadata as a failed privacy criterion, never a fake pass',async()=>{
 const metadata=await fs.readFile(ROOT+'/tests/fixtures/media/metadata-oriented.jpg');
 assert.equal(inspectOutput(metadata).privacyCriterion,'FAIL_METADATA_PRESENT');
 const invalid=await fs.readFile(ROOT+'/tests/fixtures/media/corrupt.png');
 assert.equal(inspectOutput(invalid).privacyCriterion,'UNVERIFIED_INVALID_OR_UNSUPPORTED_JPEG');
 const valid=await fs.readFile(ROOT+'/tests/fixtures/media/valid.jpg');
 assert.equal(inspectOutput(valid).structure.width,1200);assert.equal(inspectOutput(valid).structure.height,800);
});
import {runMatrix,QA} from '../scripts/media-binding-feasibility.mjs';
import path from 'node:path';
test('SIMULATED transport failure disposes the acquired simulator and writes honest partial evidence',async()=>{
 await fs.mkdir(QA,{recursive:true});const before=new Set(await fs.readdir(QA));let disposed=0;
 try{
  await assert.rejects(()=>runMatrix({createSimulator:async()=>({simulator:{async dispatchFetch(){throw Error('SYNTHETIC_INTERNAL_FAILURE');}},outbound:()=>0,async dispose(){disposed++;}})}),/Local matrix incomplete/);
  assert.equal(disposed,1);
  const added=(await fs.readdir(QA)).filter(n=>!before.has(n));assert.equal(added.length,1);
  const report=JSON.parse(await fs.readFile(path.join(QA,added[0],'failure.json'),'utf8'));
  assert.equal(report.completed,false);assert.equal(report.failure,'matrix_incomplete_no_remote_fallback');assert.deepEqual(report.observations,[]);
  assert(!JSON.stringify(report).includes('SYNTHETIC_INTERNAL_FAILURE'));
  await assert.rejects(()=>fs.access(path.join(QA,added[0],'report.json')));
 }finally{
  for(const name of (await fs.readdir(QA)).filter(n=>!before.has(n)))await fs.rm(path.join(QA,name),{recursive:true,force:true});
 }
});
