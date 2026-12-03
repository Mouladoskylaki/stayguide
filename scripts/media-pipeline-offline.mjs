// Offline test entrypoint, no server, providers, credentials or application routes.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareMediaDerivatives,copyVerifiedMedia} from '../src/media-derivatives.js';
import {createMediaPublication} from '../src/media-publication.js';
import {createOfflineProcessor,createMemoryMediaBackend,inspectOfflinePixels} from '../tests/helpers/media-offline-processor.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const CASES=Object.freeze([['valid.jpg','image/jpeg'],['valid.png','image/png'],['valid.webp','image/webp'],['metadata-oriented.jpg','image/jpeg']]);
export async function runOfflinePipeline(){
 const cases=[];
 for(const [name,mime] of CASES){
  const raw=new Uint8Array(await fs.readFile(path.join(ROOT,'tests/fixtures/media',name)));
  let offset=0;
  const stream=new ReadableStream({pull(c){if(offset===raw.length){c.close();return;}const end=Math.min(raw.length,offset+8192);c.enqueue(raw.subarray(offset,end));offset=end;}});
  const adapter=createOfflineProcessor(),backend=createMemoryMediaBackend(),publication=createMediaPublication(backend);
  const prepared=await prepareMediaDerivatives(stream,{mime},adapter);
  if(!prepared.ok)throw Error('offline_pipeline_failed');
  const verified=copyVerifiedMedia(prepared.batch),context={ownerId:'owner-test',propertyId:'property-test',slot:'cover'};
  const initial=await publication.replace(context,{operationId:'initial',expectedRevision:0},prepared.batch);
  const duplicate=await publication.replace(context,{operationId:'initial',expectedRevision:0},prepared.batch);
  const replacement=await publication.replace(context,{operationId:'replace',expectedRevision:1},prepared.batch);
  const removed=await publication.remove(context,{operationId:'delete',expectedRevision:2});
  if(!initial.ok||duplicate.replayed!==true||!replacement.ok||!removed.ok||backend.blobs.size||backend.visibleKeys().length||adapter.counters.transforms!==1)throw Error('offline_lifecycle_failed');
  const {outputs,...identity}=verified;
  const oriented=name==='metadata-oriented.jpg'?await inspectOfflinePixels(outputs[0].bytes):null;
  cases.push({name,classification:'VERIFIED LOCAL PILLOW + SIMULATED PUBLICATION',...identity,counts:{...adapter.counters},lifecycle:{initialRevision:initial.revision,replacedRevision:replacement.revision,deletedRevision:removed.revision,duplicateReplayed:duplicate.replayed,remainingPrivateObjects:backend.blobs.size,visibleObjects:backend.visibleKeys().length},orientationPixels:oriented,outputs});
 }
 return {cases};
}
export async function writeOfflineEvidence(destination){
 const qa=path.join(ROOT,'.local/qa/sg-p30-media-pipeline-01');
 const target=path.resolve(destination);
 if(await fs.realpath(qa)!==qa||path.dirname(target)!==qa||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(path.basename(target)))throw Error('unsafe_evidence_path');
 // Exclusive directory creation; never overwrite existing evidence.
 await fs.mkdir(target,{mode:0o700});
 const result=await runOfflinePipeline();
 const report=[];
 for(let i=0;i<result.cases.length;i++){
  const {outputs,...entry}=result.cases[i];const summaries=[];
  for(const o of outputs){const file=`case-${i}-${o.target}.jpg`;await fs.writeFile(path.join(target,file),o.bytes,{flag:'wx',mode:0o600});const {bytes,...summary}=o;summaries.push({...summary,file,byteLength:bytes.length});}
  report.push({...entry,outputs:summaries});
 }
 const summary={classification:'OFFLINE ONLY',cases:report,c2pa:'UNVERIFIED',unknownMetadata:'UNVERIFIED',productionRuntime:'UNVERIFIED',independentDecode:'separate reopen/load using same Pillow library; not a different decoder engine'};
 await fs.writeFile(path.join(target,'report.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx',mode:0o600});return summary;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length!==2||args[0]!=='--out'){console.error('Usage: node scripts/media-pipeline-offline.mjs --out <new direct child of .local/qa/sg-p30-media-pipeline-01>');process.exitCode=2;}
 else try{const r=await writeOfflineEvidence(args[1]);console.log(JSON.stringify({ok:true,cases:r.cases.length,derivatives:r.cases.reduce((n,c)=>n+c.outputs.length,0),classification:r.classification,c2pa:r.c2pa,unknownMetadata:r.unknownMetadata}));}
 catch{console.error('Offline pipeline failed; no application publication performed.');process.exitCode=1;}
}
