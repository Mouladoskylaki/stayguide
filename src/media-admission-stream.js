import {admitMedia,resolveMediaPolicy} from './media-admission.js';
const fail=code=>({ok:false,code});
function settings(options){
 try{
  if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['mime','policy','signal','timeoutMs','maxChunks'].includes(k)))return fail('invalid_options');
  const policy=resolveMediaPolicy(options.policy);if(!policy.ok)return policy;
  const timeoutMs=options.timeoutMs??15000,maxChunks=options.maxChunks??4096;
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000||!Number.isInteger(maxChunks)||maxChunks<1||maxChunks>4096)return fail('invalid_options');
  if(options.signal!==undefined&&!(options.signal instanceof AbortSignal))return fail('invalid_options');
  return {ok:true,mime:options.mime,policy:policy.policy,signal:options.signal,timeoutMs,maxChunks};
 }catch{return fail('invalid_options');}
}
function cancelAndRelease(reader){
 const release=()=>{try{reader.releaseLock();}catch{}};
 // Awaiting an arbitrary underlying cancel promise could hang forever. Observe errors,
 // release after closed settles, and return a bounded failure to the caller.
 try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{}
 try{reader.closed.then(release,release);}catch{}
 release();
}
export async function readAdmittedMedia(stream,options={}){
 const s=settings(options);if(!s.ok)return s;
 let reader;
 try{if(!(stream instanceof ReadableStream))return fail('invalid_stream');reader=stream.getReader();}catch{return fail('invalid_stream');}
 let timer,abort,success=false,total=0,count=0;const chunks=[];
 let stop;const stopped=new Promise(resolve=>{stop=resolve;});
 try{
  abort=()=>stop(fail('stream_cancelled'));
  if(s.signal?.aborted)return fail('stream_cancelled');
  s.signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>stop(fail('stream_timeout')),s.timeoutMs);
  while(true){
   let next;
   try{next=await Promise.race([reader.read(),stopped]);}catch{return fail('stream_read_failed');}
   if(s.signal?.aborted)return fail('stream_cancelled');
   if(next?.ok===false)return next;
   if(next.done)break;
   if(++count>s.maxChunks)return fail('stream_chunk_limit');
   if(!(next.value instanceof Uint8Array))return fail('invalid_chunk');
   if(next.value.byteLength>s.policy.maxBytes-total)return fail('byte_limit');
   total+=next.value.byteLength;
   // Snapshot each chunk: later mutation by its producer cannot change admitted bytes.
   chunks.push(new Uint8Array(next.value));
  }
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const facts=admitMedia(bytes,{mime:s.mime,policy:s.policy});if(!facts.ok)return facts;
  success=true;return {ok:true,bytes,facts:Object.freeze(facts)};
 }catch{return fail('stream_read_failed');}
 finally{
  clearTimeout(timer);s.signal?.removeEventListener('abort',abort);chunks.length=0;
  if(success){try{reader.releaseLock();}catch{}}else cancelAndRelease(reader);
 }
}
export async function processAdmittedMedia(stream,options,processor){
 if(typeof processor!=='function')return fail('invalid_processor');
 const s=settings(options);if(!s.ok)return s;
 const input=await readAdmittedMedia(stream,options);if(!input.ok)return input;
 if(s.signal?.aborted)return fail('stream_cancelled');
 const controller=new AbortController();let timer,abort,stop;
 const stopped=new Promise(resolve=>{stop=resolve;});
 try{
  abort=()=>{controller.abort();stop(fail('processor_cancelled_uncertain'));};
  s.signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>{controller.abort();stop(fail('processor_timeout_uncertain'));},s.timeoutMs);
  // Processor execution is injected, at most once. A timeout does not prove that
  // downstream work stopped; publication fencing/reconciliation remain required.
  const work=Promise.resolve().then(()=>processor(input.bytes,input.facts,{signal:controller.signal})).then(value=>({ok:true,facts:input.facts,value}),()=>fail('processor_failed'));
  return await Promise.race([work,stopped]);
 }catch{return fail('processor_failed');}
 finally{clearTimeout(timer);s.signal?.removeEventListener('abort',abort);}
}
