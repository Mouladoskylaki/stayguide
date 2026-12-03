// No storage/auth provider selected. Every repository method is an injected,
// trusted server-side contract; claim/commit/settle MUST be atomic in a real adapter.
import {copyVerifiedMedia} from './media-derivatives.js';
const fail=code=>({ok:false,code});
function receipt(value){
 if(value?.ok!==true||!Number.isSafeInteger(value.revision)||value.revision<1||value.mediaId!==null&&!(typeof value.mediaId==='string'&&/^[a-f0-9]{64}$/.test(value.mediaId)))return null;
 return {ok:true,revision:value.revision,mediaId:value.mediaId};
}
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
function request(context,operation){
 return context&&Object.keys(context).length===3&&['ownerId','propertyId','slot'].every(k=>validId(context[k]))&&operation&&Object.keys(operation).length===2&&validId(operation.operationId)&&Number.isSafeInteger(operation.expectedRevision)&&operation.expectedRevision>=0;
}
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
export function createMediaPublication({repository,objects}){
 if(!repository||!['claim','commit','settle','read'].every(k=>typeof repository[k]==='function')||!objects||!['putPrivate','deletePrivate'].every(k=>typeof objects[k]==='function'))throw Error('invalid_media_backend');
 async function cleanup(settlement){
  // settle must fence pending publication before returning failed-operation keys.
  // Immutable keys are never reused; candidate deletion must never include refs.
  let pending=false;
  for(const key of settlement.cleanupKeys??[]){try{await objects.deletePrivate(key);}catch{pending=true;}}
  return pending;
 }
 async function execute(kind,context,operation,batch){
  if(!request(context,operation))return fail('invalid_publication_request');
  const media=kind==='replace'?copyVerifiedMedia(batch):null;
  if(kind==='replace'&&!media)return fail('unverified_media');
  // Snapshot caller-owned context before any await. Authentication is not supplied
  // by these strings: the future trusted repository must authorize atomically.
  context=Object.freeze({...context});operation=Object.freeze({...operation});
  let claimed=false;
  try{
   const identity=media?media.outputs.map(o=>[o.target,o.sha256]):null;
   const fingerprint=await digest(JSON.stringify([kind,operation.expectedRevision,media?.id??null,identity]));
   const namespace=crypto.randomUUID();
   const assets=media?.outputs.map(o=>({key:`media-${namespace}-${o.target}`,target:o.target,sha256:o.sha256,width:o.width,height:o.height,mime:o.mime}))??[];
   const claim=await repository.claim({...context,...operation,kind,fingerprint,assets,mediaId:media?.id??null});
   if(claim.state==='completed'){const known=receipt(claim.receipt);return known?{...known,replayed:true}:fail('publication_uncertain');}
   if(claim.state!=='claimed')return fail(({unauthorized:'unauthorized',conflict:'revision_conflict',busy:'operation_in_progress',failed:'operation_failed',mismatch:'operation_identity_conflict'})[claim.state]??'publication_unavailable');
   claimed=true;
   if(kind==='replace')for(let i=0;i<assets.length;i++)await objects.putPrivate(assets[i].key,new Uint8Array(media.outputs[i].bytes));
   // This is the only visibility transition. Must compare original owner,
   // expected revision and claim state atomically; never refresh expectations.
   await repository.commit({...context,...operation});
  }catch{
   // A rejected commit may have committed remotely. Never delete candidate objects
   // until the authoritative settlement confirms which association is current.
   if(!claimed)return fail('publication_uncertain');
  }
  try{
   const state=await repository.settle({...context,...operation});
   if(!['completed','failed'].includes(state.state))return fail('publication_uncertain');
   const cleanupPending=await cleanup(state);
   if(state.state==='completed'){const known=receipt(state.receipt);return known?{...known,cleanupPending}:fail('publication_uncertain');}
   return {...fail('publication_failed'),cleanupPending};
  }catch{return fail('publication_uncertain');}
 }
 return Object.freeze({
  replace:(context,operation,batch)=>execute('replace',context,operation,batch),
  remove:(context,operation)=>execute('delete',context,operation),
  async recover(context,operation){
   if(!request(context,operation))return fail('invalid_publication_request');
   try{
    const state=await repository.settle({...context,...operation});
    if(!['completed','failed'].includes(state.state))return fail('publication_uncertain');
    return {ok:true,state:state.state,cleanupPending:await cleanup(state)};
   }catch{return fail('publication_uncertain');}
  },
  async read(context){
   if(!context||Object.keys(context).length!==3||!['ownerId','propertyId','slot'].every(k=>validId(context[k])))return fail('invalid_publication_request');
   try{
    const state=await repository.read({...context});if(!state)return fail('unauthorized');
    return {ok:true,revision:state.revision,media:state.media?{id:state.media.id,outputs:state.media.assets.map(o=>({target:o.target,width:o.width,height:o.height,mime:o.mime,sha256:o.sha256}))}:null};
   }catch{return fail('publication_unavailable');}
  }
 });
}
