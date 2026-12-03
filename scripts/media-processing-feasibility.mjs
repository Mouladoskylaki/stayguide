// Desktop-only offline experiment. Never imported by StayGuide application paths.
import {spawn} from 'node:child_process';
export const EXPERIMENTAL_LIMITS=Object.freeze({bytes:8*1024*1024,pixels:24_000_000,axis:8192,aspect:100});
export function detectMime(bytes){
 if(bytes.subarray(0,3).equals(Buffer.from([255,216,255])))return 'image/jpeg';
 if(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png';
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';
 return null;
}
const PROBE=String.raw`
import sys,json,io,warnings,resource,time
from PIL import Image
resource.setrlimit(resource.RLIMIT_CPU,(10,10))
resource.setrlimit(resource.RLIMIT_AS,(512*1024*1024,512*1024*1024))
Image.MAX_IMAGE_PIXELS=25_000_000
warnings.simplefilter('error',Image.DecompressionBombWarning)
try:
 raw=sys.stdin.buffer.read()
 with Image.open(io.BytesIO(raw)) as checked: checked.verify()
 with Image.open(io.BytesIO(raw)) as im:
  result={'format':im.format,'width':im.width,'height':im.height,'frames':getattr(im,'n_frames',1),'orientation':im.getexif().get(274,1),'metadata':{'exif':bool(im.getexif()),'gps':34853 in im.getexif(),'xmp':b'http://ns.adobe.com/xap/1.0/' in raw,'iptc':b'Photoshop 3.0' in raw}}
  im.load()
 with Image.open(io.BytesIO(raw)) as im: im.load()
 print(json.dumps(result))
except Exception: print(json.dumps({'error':'decode_rejected'}))
`;
function python(program,input,{timeoutMs=15_000,outputLimit=32*1024*1024}={}){
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15_000||!Number.isInteger(outputLimit)||outputLimit<1||outputLimit>32*1024*1024)throw new Error('invalid_resource_bound');
 return new Promise((resolve,reject)=>{
  const child=spawn('/usr/bin/python3',['-I','-c',program],{stdio:['pipe','pipe','pipe'],env:{PATH:'/usr/bin:/bin',PYTHONDONTWRITEBYTECODE:'1'}});
  let settled=false,failed=null,size=0;const chunks=[];
  const timer=setTimeout(()=>{failed='processor_timeout';child.kill('SIGKILL');finish(new Error(failed));},timeoutMs);
  function finish(error,value){if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value);}
  child.on('error',()=>finish(new Error('processor_unavailable_or_resource_limit')));
  child.stdin.on('error',()=>{failed='processor_input_failure';});
  child.stdout.on('data',data=>{size+=data.length;if(size>outputLimit){failed='processor_output_limit';child.kill('SIGKILL');finish(new Error(failed));}else chunks.push(data);});
  child.stderr.on('data',()=>{failed='processor_unexpected_stderr';});
  child.on('close',(code,signal)=>{
   if(failed||code!==0||signal)return finish(new Error(failed||'processor_unavailable_or_resource_limit'));
   let value;try{value=JSON.parse(Buffer.concat(chunks).toString());}catch{return finish(new Error('processor_invalid_report'));}
   if(!value||typeof value!=='object'||Array.isArray(value))return finish(new Error('processor_invalid_report'));
   if(value.error)return finish(new Error(value.error==='decode_rejected'?'decode_rejected':'processor_rejected'));
   finish(null,value);
  });
  child.stdin.end(input);
 });
}
export async function inspectImage(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length>EXPERIMENTAL_LIMITS.bytes)throw new Error('input_byte_limit');
 if(!detectMime(bytes))throw new Error('unsupported_content');
 return python(PROBE,bytes);
}
export async function validateInput(bytes,declaredMime){
 const actual=detectMime(bytes);
 if(!actual)throw new Error('unsupported_content');
 if(declaredMime!==actual)throw new Error('mime_mismatch');
 const info=await inspectImage(bytes);
 if(info.frames!==1)throw new Error('animation_rejected');
 if(info.width*info.height>EXPERIMENTAL_LIMITS.pixels)throw new Error('pixel_limit');
 if(Math.max(info.width,info.height)>EXPERIMENTAL_LIMITS.axis)throw new Error('axis_limit');
 if(Math.max(info.width/info.height,info.height/info.width)>EXPERIMENTAL_LIMITS.aspect)throw new Error('aspect_limit');
 return info;
}

// Standalone desktop feasibility only: no Worker/provider imports, credentials or network.
const ENCODE=String.raw`
import sys,json,io,base64,time,resource
from PIL import Image,ImageOps
resource.setrlimit(resource.RLIMIT_CPU,(10,10))
resource.setrlimit(resource.RLIMIT_AS,(512*1024*1024,512*1024*1024))
Image.MAX_IMAGE_PIXELS=25_000_000
start=time.perf_counter()
try:
 raw=sys.stdin.buffer.read()
 with Image.open(io.BytesIO(raw)) as source:
  source.load()
  if getattr(source,'n_frames',1)!=1: raise ValueError()
  oriented=ImageOps.exif_transpose(source)
  if 'A' in oriented.getbands() or 'transparency' in oriented.info:
   rgba=oriented.convert('RGBA');rgb=Image.new('RGB',rgba.size,'white');rgb.paste(rgba,mask=rgba.getchannel('A'))
  else: rgb=oriented.convert('RGB')
  # Copy pixels into a fresh object. Do not copy source info, EXIF, ICC or comments.
  clean=Image.frombytes('RGB',rgb.size,rgb.tobytes())
  outputs=[]
  for target,cap in [(480,80000),(960,180000),(1600,350000)]:
   image=clean.copy();image.thumbnail((target,target),Image.Resampling.LANCZOS)
   dst=io.BytesIO();image.save(dst,format='JPEG',quality=80,optimize=True)
   data=dst.getvalue()
   if len(data)>cap: raise ValueError()
   outputs.append({'target':target,'width':image.width,'height':image.height,'bytes':len(data),'data':base64.b64encode(data).decode('ascii')})
 print(json.dumps({'outputs':outputs,'elapsedMs':(time.perf_counter()-start)*1000,'peakRssKiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,'cpuSeconds':resource.getrusage(resource.RUSAGE_SELF).ru_utime+resource.getrusage(resource.RUSAGE_SELF).ru_stime,'implementation':'desktop Pillow; not Cloudflare'}))
except Exception: print(json.dumps({'error':'processing_rejected'}))
`;

// Independent structural inspection, not an independent JPEG entropy decoder.
// Output contract permits only JFIF APP0; all EXIF/XMP/IPTC/ICC/C2PA APPn and COM reject.
export function inspectJpeg(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<4||bytes[0]!==255||bytes[1]!==216)throw new Error('invalid_jpeg');
 let i=2,width,height,sawScan=false,ended=false;const markers=[];
 while(i<bytes.length){
  if(bytes[i++]!==255)throw new Error('invalid_jpeg');
  while(bytes[i]===255)i++;
  const marker=bytes[i++];markers.push(marker);
  if(marker===217){ended=true;break;}
  if(marker===0||marker===216||marker===1||marker>=208&&marker<=215)throw new Error('invalid_jpeg');
  if(i+2>bytes.length)throw new Error('invalid_jpeg');
  const len=bytes.readUInt16BE(i);if(len<2||i+len>bytes.length)throw new Error('invalid_jpeg');
  if(marker===254||marker>=225&&marker<=239)throw new Error('unexpected_metadata');
  if(marker===224&&!bytes.subarray(i+2,i+7).equals(Buffer.from('JFIF\0')))throw new Error('unexpected_metadata');
  if(marker===192||marker===194){if(len<8)throw new Error('invalid_jpeg');height=bytes.readUInt16BE(i+3);width=bytes.readUInt16BE(i+5);}
  i+=len;
  if(marker===218){
   sawScan=true;
   while(i<bytes.length){
    if(bytes[i]!==255){i++;continue;}
    if(bytes[i+1]===0||bytes[i+1]>=208&&bytes[i+1]<=215){i+=2;continue;}
    break;
   }
  }
 }
 if(!ended||i!==bytes.length||!sawScan||!width||!height)throw new Error('invalid_jpeg');
 return {width,height,markers,metadata:'no APP1–APP15 or COM segments; JFIF only'};
}
export async function processImage(bytes,declaredMime){
 const info=await validateInput(bytes,declaredMime);
 const start=performance.now(),result=await python(ENCODE,bytes);
 if(!Array.isArray(result.outputs)||result.outputs.length!==3||!Number.isFinite(result.elapsedMs)||!Number.isFinite(result.peakRssKiB)||!Number.isFinite(result.cpuSeconds))throw new Error('processor_invalid_report');
 for(const [index,o] of result.outputs.entries()){
  const target=[480,960,1600][index],cap=[80000,180000,350000][index];
  if(o.target!==target||typeof o.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(o.data))throw new Error('processor_invalid_report');
  const data=Buffer.from(o.data,'base64'),independent=inspectJpeg(data);
  const swapped=[5,6,7,8].includes(info.orientation),w=swapped?info.height:info.width,h=swapped?info.width:info.height;
  if(o.bytes!==data.length||data.length>cap||independent.width!==o.width||independent.height!==o.height||o.width>w||o.height>h||Math.max(o.width,o.height)>target||Math.abs(o.width/o.height-w/h)>Math.max(1/o.height,w/(h*o.height)))throw new Error('output_contract_rejected');
  if(data.equals(bytes))throw new Error('source_passthrough_rejected');
 }
 return {...result,wallMs:performance.now()-start,input:info};
}

import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const REPO=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
export async function runFeasibility(inputPath,outputPath,{simulateWriteFailure=false}={}){
 const fixtureRoot=await fs.realpath(path.join(REPO,'tests/fixtures/media'));
 const source=path.resolve(inputPath),target=path.resolve(outputPath);
 if((await fs.lstat(source)).isSymbolicLink()||!(await fs.realpath(source)).startsWith(fixtureRoot+path.sep))throw new Error('unsafe_input_path');
 const qa=await fs.realpath(path.join(REPO,'.local/qa/sg-p30-feasibility-01'));
 // A single new directory directly under the pre-existing QA root avoids ancestor symlinks.
 if(path.dirname(target)!==qa||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(path.basename(target)))throw new Error('unsafe_output_path');
 const handle=await fs.open(source,'r');let bytes;
 try{const st=await handle.stat();if(!st.isFile()||st.size>EXPERIMENTAL_LIMITS.bytes)throw new Error('input_byte_limit');bytes=await handle.readFile();}finally{await handle.close();}
 const result=await processImage(bytes,detectMime(bytes));
 let created=false;
 try{
  await fs.mkdir(target,{mode:0o700});created=true;
  const outputs=[];
  for(const o of result.outputs){
   const b=Buffer.from(o.data,'base64'),file=`${o.target}.jpg`;
   await fs.writeFile(path.join(target,file),b,{flag:'wx',mode:0o600});
   if(simulateWriteFailure)throw new Error('simulated_write_failure');
   const {data,...summary}=o;outputs.push({...summary,file,sha256:createHash('sha256').update(b).digest('hex')});
  }
  const {outputs:encoded,...measurements}=result;
  const report={classification:'VERIFIED LOCALLY; desktop only',...measurements,outputs};
  await fs.writeFile(path.join(target,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  return report;
 }catch{if(created)await fs.rm(target,{recursive:true,force:true});throw new Error('output_write_failed_or_exists');}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length!==4||args[0]!=='--input'||args[2]!=='--out'){
  console.log('Offline desktop experiment: --input <synthetic fixture> --out <new direct QA child directory>');
  if(args.length)process.exitCode=2;
 }else try{console.log(JSON.stringify(await runFeasibility(args[1],args[3]),null,2));}
 catch{console.error('Offline media feasibility failed; no output published.');process.exitCode=1;}
}

// Testable bounded transport; program strings are trusted local code, never request input.
export {python as runOfflinePython};
