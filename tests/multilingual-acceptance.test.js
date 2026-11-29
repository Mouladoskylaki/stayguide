// Engineering routing only: ephemeral synthetic strings, never a linguistic corpus or quality score.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {handleRequest} from '../src/worker.js';
import {createLocalDb} from '../node/db.mjs';
import {createTranslationStore} from '../src/translation-store.js';
import {HOST_CATALOGS,HOST_LANGUAGES} from '../public/host-i18n.js';
import {GUEST_CATALOGS,GUEST_LANGUAGES} from '../src/guest-i18n.js';
import {BOOK_CATALOGS} from '../public/book-i18n.js';
import {prepareVerifiedBook} from '../public/book-content.js';
import {bookSnapshot,bookDefinition} from '../public/welcome-book.js';
const locales=['el-GR','en-GB','de-DE','fr-FR','it-IT','es-ES'];
const origin='https://offline.invalid';
test('all three catalog surfaces map exactly the six approved locales and preserve placeholder multiplicity',()=>{
 for(const catalogs of [HOST_CATALOGS,GUEST_CATALOGS,BOOK_CATALOGS]){
  assert.deepEqual(Object.keys(catalogs).sort(),[...locales].sort());
  const en=catalogs['en-GB'];
  for(const c of Object.values(catalogs)){
   assert.deepEqual(Object.keys(c).sort(),Object.keys(en).sort());
   for(const [k,v] of Object.entries(c)){assert.equal(typeof v,'string');assert(v.trim());assert.deepEqual((v.match(/\{\w+\}/g)||[]).sort(),(en[k].match(/\{\w+\}/g)||[]).sort());}
  }
 }
 assert.deepEqual(HOST_LANGUAGES,GUEST_LANGUAGES);
});
for(const source of locales)for(const target of locales)test('offline routing '+source+' → '+target,async t=>{
 const dir=fs.mkdtempSync('.local/qa/sg-p31-w8a-routing-');t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=dir+'/disposable.json',db=createLocalDb(file),store=createTranslationStore(db);let calls=0;
 const provider={mode:'openai',enabled:true,async translate(payload){calls++;assert.equal(payload.sourceLanguage,source);assert.equal(payload.targetLanguage,target);assert.deepEqual(Object.keys(payload.fields),['welcome']);assert(!JSON.stringify(payload).includes('Synthetic WiFi'));
  return {fields:{welcome:'Saved synthetic output. 112.'},usage:{inputTokens:100,outputTokens:40,reasoningTokens:0,estimatedNano:30000,conservativeNano:33000}};}};
 const env={DB:db,TRANSLATION_OFFLINE_TEST:true,TRANSLATION_PROVIDER:provider};
 const request=(path,method='GET',body,token)=>handleRequest(new Request(origin+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined}),env);
 const owner=await (await request('/api/guides','POST',{property_name:'Synthetic routing house',welcome:'Saved original. 112.',rules:'Original rules.',wifi_name:'Synthetic WiFi',wifi_password:'Synthetic WiFi password'})).json(),base='/api/guides/'+owner.id;
 const meta=await (await request(base+'/translation-sources/welcome','GET',undefined,owner.token)).json();
 const declared=await request(base+'/translation-sources/welcome','PATCH',{sourceLanguage:source,expectedSourceVersion:meta.sourceVersion},owner.token);assert.equal(declared.status,200);const version=(await declared.json()).sourceVersion;
 const body={section:'welcome',sourceLanguage:source,targetLanguage:target,expectedSourceVersion:version};
 assert.equal((await request(base+'/translations','POST',body,'wrong')).status,401);assert.equal(calls,0);
 let generated=await request(base+'/translations','POST',body,owner.token);assert.equal(generated.status,200);generated=await generated.json();
 let expected='Saved original. 112.';
 if(source!==target){
  assert.equal(calls,1);assert.equal(generated.providerMode,'openai');
  const correction=await request(base+'/translations','PATCH',{section:'welcome',targetLanguage:target,fields:{welcome:'Manually corrected synthetic output. 112.'},expected:generated.correction},owner.token);assert.equal(correction.status,200);expected='Manually corrected synthetic output. 112.';
  const saved=await (await request(base+'/translations?section=welcome&lang='+target,'GET',undefined,owner.token)).json();assert.equal(saved.origin,'manual');
  assert.equal((await request(base+'/translations','POST',body,owner.token)).status,200);assert.equal(calls,1);
 }else assert.equal(calls,0);
 // Mixed known source and missing target, with an undeclared original section too.
 await store.setLanguage(owner.id,'rules',source==='el-GR'?'fr-FR':'el-GR');
 const before=fs.readFileSync(file);let writes=0,bindings=0,bookReads=0;
 const readEnv={DB:{prepare(sql){if(!sql.startsWith('SELECT ')){writes++;throw Error('Read-only boundary');}return db.prepare(sql);}}};
 for(const key of ['TRANSLATION_PROVIDER','TRANSLATION_LIVE_ENABLED','OPENAI_API_KEY'])Object.defineProperty(readEnv,key,{get(){bindings++;throw Error('Forbidden binding');}});
 const html=await (await handleRequest(new Request(origin+'/g/'+owner.id+'?lang='+target),readEnv)).text();assert(html.includes(expected));assert(html.includes('Original rules.'));assert(html.includes('<html lang="'+target+'">'));assert(!html.includes(owner.token));assert(!html.includes('translationId'));
 for(const size of ['A4','A5']){
  const result=await prepareVerifiedBook({id:owner.id,token:owner.token,origin,language:target,size},{snapshot:bookSnapshot,generate:async(snapshot,paper)=>{const definition=bookDefinition(snapshot,paper,'<svg/>');assert.equal(definition.pageSize,size);assert.equal(definition.info.title,BOOK_CATALOGS[target].title);assert(snapshot.sections.some(s=>s.fields.some(f=>f.text===expected)));return {blob:new Blob(['offline definition only'])};},isCurrent:()=>true,ownerTokens:[owner.token],fetcher:(path,options)=>{bookReads++;return handleRequest(new Request(origin+path,options),readEnv);}});assert(result);
 }
 assert.equal(bookReads,4);assert.equal(writes,0);assert.equal(bindings,0);assert.deepEqual(fs.readFileSync(file),before);assert.equal(calls,source===target?0:1);
 // Same source content edit fences the saved correction and old export identity.
 const oldBook=await handleRequest(new Request(origin+base+'/book-content?lang='+target,{headers:{Authorization:'Bearer '+owner.token}}),readEnv);
 const g=await (await request(base,'GET',undefined,owner.token)).json();assert.equal((await handleRequest(new Request(origin+base,{method:'PATCH',headers:{Authorization:'Bearer '+owner.token,'Content-Type':'application/json','If-Match':'"'+g.revision+'"'},body:JSON.stringify({welcome:'Changed original. 112.'})}),{DB:db})).status,200);
 assert.equal((await handleRequest(new Request(origin+base+'/book-content?lang='+target,{headers:{Authorization:'Bearer '+owner.token,'If-Match':oldBook.headers.get('ETag')}}),readEnv)).status,412);
 const after=await (await handleRequest(new Request(origin+'/g/'+owner.id+'?lang='+target),readEnv)).text();assert(after.includes('Changed original. 112.'));assert(!after.includes('Manually corrected synthetic output.'));assert.equal(calls,source===target?0:1);
});
