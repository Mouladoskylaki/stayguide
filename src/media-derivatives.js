// Provider-neutral orchestration. Trusted adapters only; never an upload endpoint.
import {readAdmittedMedia} from './media-admission-stream.js';
import {admitMedia} from './media-admission.js';
export const DERIVATIVE_TARGETS=Object.freeze([480,960,1600]);
export const DERIVATIVE_CAPS=Object.freeze([80000,180000,350000]);
const verified=new WeakMap();
const failures=new WeakMap();
const failure=code=>{const error={};failures.set(error,code);return error;};
const reject=code=>{throw failure(code);};
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
// JPEG structure is checked separately. Reject every metadata carrier except a
// thumbnail-free, fixed-size JFIF APP0. No claim about secrets visible in pixels.
export function inspectDerivativeMetadata(bytes){
 try{
  const facts=admitMedia(bytes,{mime:'image/jpeg'});if(!facts.ok)return {ok:false,code:'invalid_derivative'};
  let i=2;
  while(i<bytes.length){
   if(bytes[i++]!==255)return {ok:false,code:'invalid_derivative'};
   while(bytes[i]===255)i++;
   const marker=bytes[i++];if(marker===218)break;
   const n=bytes[i]*256+bytes[i+1],s=i+2;
   if(marker===254||marker>=225&&marker<=239)return {ok:false,code:'output_metadata_rejected'};
   if(marker===224&&(n!==16||![74,70,73,70,0].every((v,k)=>bytes[s+k]===v)||bytes[s+12]||bytes[s+13]))return {ok:false,code:'output_metadata_rejected'};
   i+=n;
  }
  return {ok:true,exif:'PASS',gps:'PASS',xmp:'PASS',iptc:'PASS',c2pa:'UNVERIFIED',unknownMetadata:'UNVERIFIED',scope:'recognized JPEG metadata carriers absent; C2PA provenance not certified'};
 }catch{return {ok:false,code:'invalid_derivative'};}
}
function validInspection(info){
 return info?.decoded===true&&info.frames===1&&Number.isInteger(info.width)&&info.width>0&&Number.isInteger(info.height)&&info.height>0;
}
// Returned batches are opaque capabilities, backed by private byte snapshots.
// A forged DTO, mutated public summary or mock boolean cannot become a batch.
export function copyVerifiedMedia(batch){
 const value=verified.get(batch);if(!value)return null;
 return {id:value.id,source:{...value.source},outputs:value.outputs.map(o=>({...o,privacy:{...o.privacy},bytes:new Uint8Array(o.bytes)}))};
}
export async function prepareMediaDerivatives(stream,options,adapter){
 let timer,abort,externalSignal;const controller=new AbortController();let stop;
 const stopped=new Promise((_,rejectPromise)=>{stop=rejectPromise;});
 const fail=code=>stop(failure(code));
 try{
  if(!options||Object.keys(options).some(k=>!['mime','signal','timeoutMs'].includes(k)))reject('invalid_options');
  const timeout=options.timeoutMs??15000;
  if(!Number.isInteger(timeout)||timeout<1||timeout>15000||options.signal!==undefined&&!(options.signal instanceof AbortSignal))reject('invalid_options');
  if(!adapter||!['inspectInput','transform','inspectOutput'].every(k=>typeof adapter[k]==='function'))reject('invalid_processor');
  externalSignal=options.signal;
  if(externalSignal?.aborted)return {ok:false,code:'pipeline_cancelled',possibleProcessing:false};
  let dispatched=false;
  abort=()=>{controller.abort();fail(dispatched?'pipeline_cancelled_uncertain':'pipeline_cancelled');};
  options.signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>{controller.abort();fail(dispatched?'pipeline_timeout_uncertain':'pipeline_timeout');},timeout);
  const call=fn=>Promise.race([Promise.resolve().then(()=>{if(controller.signal.aborted)reject('pipeline_cancelled_uncertain');return fn();}),stopped]);
  const input=await call(()=>readAdmittedMedia(stream,{mime:options.mime,signal:controller.signal,timeoutMs:timeout}));
  if(!input.ok)reject(input.code);
  if(controller.signal.aborted)reject('pipeline_cancelled');
  dispatched=true;
  const source=await call(()=>adapter.inspectInput(new Uint8Array(input.bytes),{signal:controller.signal}));
  if(!validInspection(source)||source.format!==({jpeg:'JPEG',png:'PNG',webp:'WEBP'}[input.facts.format])||source.width!==input.facts.width||source.height!==input.facts.height||!Number.isInteger(source.orientation)||source.orientation<1||source.orientation>8)reject('input_decode_rejected');
  const swapped=source.orientation>=5,w=swapped?source.height:source.width,h=swapped?source.width:source.height;
  const plan=Object.freeze(DERIVATIVE_TARGETS.map((target,i)=>Object.freeze({target,maxBytes:DERIVATIVE_CAPS[i],mime:'image/jpeg',maxWidth:Math.min(target,w),maxHeight:Math.min(target,h),orientation:'apply_exif_then_strip',fit:'contain',upscale:false})));
  const generated=await call(()=>adapter.transform(new Uint8Array(input.bytes),plan,{signal:controller.signal}));
  if(!Array.isArray(generated)||generated.length!==3)reject('invalid_derivatives');
  const outputs=[];
  for(let i=0;i<3;i++){
   const o=generated[i],target=DERIVATIVE_TARGETS[i],cap=DERIVATIVE_CAPS[i];
   if(o?.target!==target||o.mime!=='image/jpeg')reject('invalid_derivatives');
   let bytes;
   if(o.bytes instanceof Uint8Array){if(o.bytes.byteLength>cap)reject('derivative_byte_limit');bytes=new Uint8Array(o.bytes);}
   else if(o.bytes instanceof ReadableStream){
    const read=await call(()=>readAdmittedMedia(o.bytes,{mime:'image/jpeg',signal:controller.signal,timeoutMs:timeout,policy:{maxBytes:cap}}));
    if(!read.ok)reject('invalid_derivative');bytes=read.bytes;
   }else reject('invalid_derivative');
   const facts=admitMedia(bytes,{mime:'image/jpeg',policy:{maxBytes:cap}});
   const ratio=Math.min(1,target/Math.max(w,h));
   if(!facts.ok||facts.width>w||facts.height>h||Math.max(facts.width,facts.height)!==Math.min(target,Math.max(w,h))||Math.abs(facts.width-w*ratio)>1||Math.abs(facts.height-h*ratio)>1)reject('derivative_dimensions_rejected');
   const privacy=inspectDerivativeMetadata(bytes);if(!privacy.ok)reject(privacy.code);
   const decoded=await call(()=>adapter.inspectOutput(new Uint8Array(bytes),{signal:controller.signal}));
   if(!validInspection(decoded)||decoded.format!=='JPEG'||decoded.orientation!==1||decoded.width!==facts.width||decoded.height!==facts.height)reject('output_decode_rejected');
   if(controller.signal.aborted)reject('pipeline_cancelled_uncertain');
   outputs.push({target,mime:'image/jpeg',width:facts.width,height:facts.height,sha256:await call(()=>hash(bytes)),privacy,bytes});
  }
  if(controller.signal.aborted)reject('pipeline_cancelled_uncertain');
  const id=await call(()=>hash(input.bytes));
  const batch=Object.freeze({id,derivatives:3,scope:'verified local contract; provider trust required'});
  verified.set(batch,{id,source:{width:w,height:h,orientationApplied:source.orientation},outputs});
  return {ok:true,batch};
 }catch(error){
  const code=failures.get(error)??'processor_failed';
  return {ok:false,code,possibleProcessing:code.endsWith('_uncertain')||code==='processor_failed'};
 }finally{clearTimeout(timer);externalSignal?.removeEventListener('abort',abort);}
}
