import {FIELDS} from './guide-content.js';
const locales=['el-GR','en-GB','de-DE','fr-FR','it-IT','es-ES'];
const fields=FIELDS.flatMap(s=>s.fields.map(([key])=>key));
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export class BookSnapshotError extends Error {constructor(changed=false){super('Book snapshot unavailable');this.changed=changed;}}
// This module only reads saved content. No provider, generation route or browser storage.
export async function readBookSnapshot({id,token,origin,language=null,etag,fetcher=fetch}){
 if(!/^[a-f0-9]{16}$/.test(id)||!token||language!==null&&!locales.includes(language))throw new BookSnapshotError();
 const destination=new URL('/g/'+id,origin).href;
 const path='/api/guides/'+id+'/book-content'+(language?'?lang='+language:'');
 let response,data;
 try{
  response=await fetcher(path,{headers:{Authorization:'Bearer '+token,...(etag?{'If-Match':etag}:{})},credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(response.status!==200)throw new BookSnapshotError([409,412].includes(response.status));
  data=await response.json();
 }catch(error){if(error instanceof BookSnapshotError)throw error;throw new BookSnapshotError();}
 const tag=response.headers.get('ETag');
 if(!exact(data,['guide','language','fieldLanguages','fallbackSections','guideUrl','snapshotId'])||!exact(data.guide,fields)||!exact(data.fieldLanguages,fields)||data.language!==language||data.guideUrl!==destination||typeof data.snapshotId!=='string'||!/^[a-f0-9]{64}$/.test(data.snapshotId)||tag!=='"'+data.snapshotId+'"')throw new BookSnapshotError();
 if(etag&&etag!==tag)throw new BookSnapshotError(true);
 if(!fields.every(k=>typeof data.guide[k]==='string'&&typeof data.fieldLanguages[k]==='string'&&(data.fieldLanguages[k]===''||/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(data.fieldLanguages[k])))||!Array.isArray(data.fallbackSections)||new Set(data.fallbackSections).size!==data.fallbackSections.length||!data.fallbackSections.every(id=>FIELDS.some(s=>s.id===id&&id!=='wifi'&&s.fields.some(([key])=>key!=='property_name'&&data.guide[key].trim())))||language===null&&data.fallbackSections.length)throw new BookSnapshotError();
 for(const key of ['property_name','wifi_name','wifi_password'])if(data.fieldLanguages[key]!=='')throw new BookSnapshotError();
 return {data,etag:tag};
}
export async function prepareVerifiedBook(context,{snapshot,generate,isCurrent,ownerTokens=[],fetcher=fetch}){
 const first=await readBookSnapshot({...context,fetcher});if(!isCurrent())return null;
 if(ownerTokens.some(token=>token&&Object.values(first.data.guide).some(value=>value.includes(token))))throw new BookSnapshotError();
 const printable=snapshot(first.data.guide,first.data.guideUrl,first.data);
 const result=await generate(printable,context.size,isCurrent);if(!result||!isCurrent())return null;
 const final=await readBookSnapshot({...context,etag:first.etag,fetcher});
 if(!isCurrent())return null;
 // Same ETag must describe the same DTO too; don't accept contradictory payloads.
 if(JSON.stringify(final.data)!==JSON.stringify(first.data))throw new BookSnapshotError(true);
 return {...result,snapshot:printable};
}
