// Desktop test tooling only. Never imported by Worker application code.
import {processImage,inspectImage} from '../../scripts/media-processing-feasibility.mjs';
export function createOfflineProcessor(){
 const counters={inputDecodes:0,transforms:0,outputDecodes:0};
 return {counters,
  async inspectInput(bytes,{signal}){if(signal.aborted)throw Error('cancelled');counters.inputDecodes++;return {...await inspectImage(Buffer.from(bytes)),decoded:true};},
  async transform(bytes,plan,{signal}){
   if(signal.aborted)throw Error('cancelled');counters.transforms++;
   if(plan.length!==3||plan.some((p,i)=>p.target!==[480,960,1600][i]))throw Error('invalid_plan');
   const mime=bytes[0]===255?'image/jpeg':bytes[0]===137?'image/png':'image/webp';
   const result=await processImage(Buffer.from(bytes),mime);
   if(signal.aborted)throw Error('cancelled');
   return result.outputs.map(o=>({target:o.target,mime:'image/jpeg',bytes:new Uint8Array(Buffer.from(o.data,'base64'))}));
  },
  async inspectOutput(bytes,{signal}){if(signal.aborted)throw Error('cancelled');counters.outputDecodes++;return {...await inspectImage(Buffer.from(bytes)),decoded:true};}
 };
}

import {runOfflinePython} from '../../scripts/media-processing-feasibility.mjs';
export async function inspectOfflinePixels(bytes){
 return runOfflinePython(String.raw`
import io,sys,json,resource
from PIL import Image,ImageStat
resource.setrlimit(resource.RLIMIT_CPU,(5,5))
resource.setrlimit(resource.RLIMIT_AS,(512*1024*1024,512*1024*1024))
try:
 with Image.open(io.BytesIO(sys.stdin.buffer.read())) as im:
  im.load(); im=im.convert('RGB');w,h=im.size
  boxes=[(0,0,w//2,h//2),(w//2,0,w,h//2),(0,h//2,w//2,h),(w//2,h//2,w,h)]
  colors=[ImageStat.Stat(im.crop(box)).median for box in boxes]
 print(json.dumps({'width':w,'height':h,'quadrantMedian':colors}))
except Exception:print(json.dumps({'error':'decode_rejected'}))
`,Buffer.from(bytes));
}

// Disposable prototype backend: synchronous Map operations simulate atomic CAS.
// This is not a D1/R2 adapter, distributed lock, durable journal or auth system.
export function createMemoryMediaBackend(){
 let owner='owner-test';const slots=new Map(),operations=new Map(),blobs=new Map();
 const faults={putAt:0,putAfterWrite:false,delete:false,commitAfter:false,settle:false,beforePut:null};let puts=0;
 const allowed=r=>r.ownerId===owner&&r.propertyId==='property-test';
 const slot=r=>{if(!slots.has(r.slot))slots.set(r.slot,{revision:0,media:null,pending:null});return slots.get(r.slot);};
 const opkey=r=>[r.ownerId,r.propertyId,r.slot,r.operationId].join('|');
 const repository={
  async claim(r){
   if(!allowed(r))return {state:'unauthorized'};
   const old=operations.get(opkey(r));
   if(old){if(old.request.fingerprint!==r.fingerprint)return {state:'mismatch'};return {state:old.state==='pending'?'busy':old.state,receipt:old.receipt};}
   const s=slot(r);if(s.revision!==r.expectedRevision)return {state:'conflict'};if(s.pending)return {state:'busy'};
   operations.set(opkey(r),{request:structuredClone(r),state:'pending',retired:[],receipt:null});s.pending=opkey(r);return {state:'claimed'};
  },
  async commit(r){
   const op=operations.get(opkey(r)),s=slot(r);
   if(!allowed(r)||!op||op.state!=='pending'||s.pending!==opkey(r)||s.revision!==r.expectedRevision)return false;
   op.retired=s.media?.assets.map(o=>o.key)??[];
   s.media=op.request.kind==='replace'?{id:op.request.mediaId,assets:structuredClone(op.request.assets)}:null;
   s.revision++;s.pending=null;op.state='completed';op.receipt={ok:true,revision:s.revision,mediaId:s.media?.id??null};
   if(faults.commitAfter)throw Error('synthetic commit acknowledgement lost');return true;
  },
  async settle(r){
   if(faults.settle)throw Error('synthetic sensitive repository error');
   const op=operations.get(opkey(r));if(!op||op.request.expectedRevision!==r.expectedRevision)return {state:'unknown'};
   const s=slot(r);
   if(op.state==='pending'){op.state='failed';if(s.pending===opkey(r))s.pending=null;}
   // Completed/failed operations retain immutable cleanup identities. Repeated
   // recovery is safe even if an uncertain private write finishes later.
   const candidates=op.state==='completed'?op.retired:op.request.assets.map(o=>o.key);
   const refs=new Set([...slots.values()].flatMap(s=>s.media?.assets.map(o=>o.key)??[]));
   return {state:op.state,receipt:op.receipt,cleanupKeys:candidates.filter(k=>!refs.has(k))};
  },
  async read(r){return allowed(r)?structuredClone(slot(r)):null;}
 };
 const objects={
  async putPrivate(key,bytes){
   const n=++puts;if(faults.beforePut)await faults.beforePut(key,n);
   if(faults.putAt===n&&!faults.putAfterWrite)throw Error('synthetic storage write failure');
   blobs.set(key,new Uint8Array(bytes));if(faults.putAt===n)throw Error('synthetic uncertain private write');
  },
  async deletePrivate(key){if(faults.delete)throw Error('synthetic cleanup failure');blobs.delete(key);}
 };
 return {repository,objects,faults,blobs,operations,setOwner(value){owner=value;},get puts(){return puts;},visibleKeys(){return [...slots.values()].flatMap(s=>s.media?.assets.map(o=>o.key)??[]);}};
}

export async function makeSmallSyntheticImage(){
 const result=await runOfflinePython(String.raw`
import io,json,base64
from PIL import Image
b=io.BytesIO();Image.new('RGB',(8,5),'navy').save(b,format='PNG')
print(json.dumps({'data':base64.b64encode(b.getvalue()).decode('ascii')}))
`,Buffer.alloc(0));
 return new Uint8Array(Buffer.from(result.data,'base64'));
}
