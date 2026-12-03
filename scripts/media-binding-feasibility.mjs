// Standalone LOCAL Images binding experiment. No production config or application imports.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const ROOT=fileURLToPath(new URL('..',import.meta.url));
export const QA=path.join(ROOT,'.local/qa/sg-p30-binding-feasibility-01');
export function localOptions(script){return {modules:true,script,compatibilityDate:'2026-11-10',host:'127.0.0.1',port:0,cf:false,images:{binding:'IMAGES'},logRequests:false};}
export async function createLocalSimulator(){
 const tools=path.join(ROOT,'.local/tooling/sg-p31-w2/node_modules');
 const {Miniflare,convertV4MiniflareOptions}=await import(path.join(tools,'miniflare/dist/src/index.js'));
 const script=await fs.readFile(path.join(ROOT,'tests/fixtures/media-binding/worker.mjs'),'utf8');
 let outbound=0;
 const options=localOptions(script);
 const simulator=new Miniflare(convertV4MiniflareOptions({...options,outboundService:()=>{outbound++;throw Error('External Worker egress prohibited');}}));
 return {simulator,outbound:()=>outbound,dispose:()=>simulator.dispose()};
}
export async function probeInfo(){
 const local=await createLocalSimulator();
 try{
  const body=await fs.readFile(path.join(ROOT,'tests/fixtures/media/valid.jpg'));
  const response=await local.simulator.dispatchFetch('http://127.0.0.1/info',{method:'POST',body});
  return {status:response.status,body:await response.text(),outbound:local.outbound()};
 }finally{await local.dispose();}
}

import {createHash} from 'node:crypto';
import {inspectImage,inspectJpeg} from './media-processing-feasibility.mjs';
export const MATRIX_FILES=Object.freeze(['valid.jpg','valid.png','valid.webp','metadata-oriented.jpg','animated.webp','truncated.jpg','corrupt.png','disguised-html.jpg','disguised-svg.png','oversized-pixels.png','oversized-axis.png','extreme-aspect.png','png-named-jpeg.jpg']);
const TRANSFORM_FILES=new Set(['valid.jpg','valid.png','valid.webp','metadata-oriented.jpg','animated.webp','truncated.jpg','corrupt.png','disguised-html.jpg','disguised-svg.png']);
export function inspectOutput(bytes){
 try{return {privacyCriterion:'PASS_TESTED_JPEG_MARKERS',structure:inspectJpeg(bytes)};}
 catch(e){return {privacyCriterion:e.message==='unexpected_metadata'?'FAIL_METADATA_PRESENT':'UNVERIFIED_INVALID_OR_UNSUPPORTED_JPEG',category:e.message};}
}
export async function runMatrix({createSimulator=createLocalSimulator}={}){
 await fs.mkdir(QA,{recursive:true});
 const dir=await fs.mkdtemp(path.join(QA,'host-matrix-'));
 const report={classification:'HOST-RUN LOCAL SIMULATOR; no production fidelity',directory:path.relative(ROOT,dir),observations:[],workerOutboundAttempts:0,limitations:['C2PA and HEIC unavailable','Pillow decoder inspection is desktop verification, not Cloudflare production behavior','No application upload limits or ownership integration'],completed:false};
 let local;
 try{
  // Read only allowlisted synthetic fixtures, never arbitrary command-line paths.
  const fixtures=new Map();
  for(const name of MATRIX_FILES){
   const b=await fs.readFile(path.join(ROOT,'tests/fixtures/media',name));
   if(b.length>8*1024*1024)throw Error('Synthetic fixture bound exceeded');fixtures.set(name,b);
  }
  local=await createSimulator();
  for(const [name,body] of fixtures){
   const r=await local.simulator.dispatchFetch('http://127.0.0.1/info',{method:'POST',body,signal:AbortSignal.timeout(6000)});
   const text=await r.text();if(text.length>10000)throw Error('Info output bound exceeded');
   let data;try{data=JSON.parse(text);}catch{data={category:'non_json_response'};}
   report.observations.push({file:name,operation:'info',status:r.status,data});
   if(!TRANSFORM_FILES.has(name))continue;
   const targets=name.startsWith('valid.')||name==='metadata-oriented.jpg'?[480,960,1600]:[480];
   for(const target of targets){
    const response=await local.simulator.dispatchFetch('http://127.0.0.1/transform?target='+target,{method:'POST',body,signal:AbortSignal.timeout(6000)});
    const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>2*1024*1024)throw Error('Transform output bound exceeded');
    const o={file:name,operation:'transform',target,status:response.status,contentType:response.headers.get('content-type'),bytes:bytes.length};
    if(response.status===200){
     const output=name.replace(/\./g,'-')+'-'+target+'.jpg';
     await fs.writeFile(path.join(dir,output),bytes,{flag:'wx',mode:0o600});
     Object.assign(o,{output,sha256:createHash('sha256').update(bytes).digest('hex'),...inspectOutput(bytes)});
     try{o.desktopDecoded=await inspectImage(bytes);}catch{o.desktopDecoded={category:'desktop_decode_rejected'};}
    }else o.category='local_binding_rejected';
    report.observations.push(o);
   }
  }
  report.workerOutboundAttempts=local.outbound();
  if(report.workerOutboundAttempts!==0)throw Error('Worker egress attempted');
  report.completed=true;
  await fs.writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  return {completed:true,observations:report.observations.length,workerOutboundAttempts:0,report:path.relative(ROOT,path.join(dir,'report.json')),note:'Execution completed; metadata/capability verdicts require report review'};
 }catch{
  // Preserve partial observations and output bytes honestly inside our own new QA directory.
  report.workerOutboundAttempts=local?.outbound()??0;report.failure='matrix_incomplete_no_remote_fallback';
  await fs.writeFile(path.join(dir,'failure.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  throw Error('Local matrix incomplete; inspect authorized QA failure report');
 }finally{if(local)await local.dispose();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 try{
  if(args.length===1&&args[0]==='--matrix')console.log(JSON.stringify(await runMatrix(),null,2));
  else if(args.length===0)console.log(JSON.stringify(await probeInfo(),null,2));
  else throw Error('Invalid arguments');
 }catch{console.error('Local Images experiment failed; no remote fallback attempted.');process.exitCode=1;}
}
