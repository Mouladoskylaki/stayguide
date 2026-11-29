import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FIELDS} from '../public/guide-content.js';
import {BOOK_CATALOGS} from '../public/book-i18n.js';
import {readBookSnapshot,prepareVerifiedBook,BookSnapshotError} from '../public/book-content.js';
import {bookSnapshot,bookDefinition,bookFilename} from '../public/welcome-book.js';
import {createLocalDb} from '../node/db.mjs';
import {handleRequest} from '../src/worker.js';
const id='0123456789abcdef',origin='https://offline.invalid',token='SYNTHETIC-OWNER',tag='"'+'a'.repeat(64)+'"';
const keys=FIELDS.flatMap(s=>s.fields.map(([k])=>k));
const dto=()=>({guide:Object.fromEntries(keys.map(k=>[k,k==='property_name'?'Saved House':k==='welcome'?'Saved manual welcome.':''])),language:null,fieldLanguages:Object.fromEntries(keys.map(k=>[k,''])),fallbackSections:[],guideUrl:origin+'/g/'+id,snapshotId:'a'.repeat(64)});
const response=(data=dto(),etag=tag)=>Response.json(data,{headers:{ETag:etag}});
const context={id,origin,token,language:null,size:'A4'};
function options(fetcher,extra={}){return {snapshot:bookSnapshot,generate:async()=>({blob:new Blob(['synthetic'])}),isCurrent:()=>true,fetcher,...extra};}
test('strict client authenticates initial and exact conditional final GET, uses saved data only',async()=>{
 const calls=[];const output=await prepareVerifiedBook(context,options(async(path,init)=>{calls.push({path,init});return response();}));
 assert.equal(output.snapshot.name,'Saved House');assert.equal(calls.length,2);assert.equal(calls[0].init.headers.Authorization,'Bearer '+token);assert.equal(calls[1].init.headers['If-Match'],tag);assert(!calls[0].path.includes(token));assert.equal(calls[0].init.cache,'no-store');
});
for(const language of Object.keys(BOOK_CATALOGS))test('catalog, projected content and filename '+language,async()=>{
 const data=dto();data.language=language;data.guide.checkin='Arrival 15:00';data.guide.checkout='Departure 11:00';data.fallbackSections=['arrival'];
 const out=await prepareVerifiedBook({...context,language},options(async path=>{assert(path.endsWith('?lang='+language));return response(data);}));
 const c=BOOK_CATALOGS[language],definition=bookDefinition(out.snapshot,'A5','<svg/>');
 assert.equal(definition.info.title,c.title);assert.equal(definition.language,language);assert.equal(out.snapshot.sections[1].fields.length,2);assert(definition.content.some(n=>n.text===c.fallback));assert.equal(out.snapshot.sections[1].original,true);assert(bookFilename('House','A4',language).endsWith(language+'-a4.pdf'));
 assert.deepEqual(Object.keys(c),Object.keys(BOOK_CATALOGS['en-GB']));assert(Object.values(c).every(v=>typeof v==='string'&&!/[{}]/.test(v)));
});
for(const status of [401,403,409,412,503])for(const phase of [1,2])test('HTTP '+status+' at read '+phase+' never returns downloadable output',async()=>{
 let calls=0,generations=0;
 await assert.rejects(prepareVerifiedBook(context,options(async()=>++calls===phase?new Response('',{status}):response(),{generate:async()=>{generations++;return {blob:new Blob()};}})),BookSnapshotError);
 assert.equal(calls,phase);assert.equal(generations,phase-1);
});
const mutations={extra:d=>d.token='secret',missing:d=>delete d.guide.welcome,wrongField:d=>d.guide.welcome={},wrongId:d=>d.guideUrl=origin+'/g/aaaaaaaaaaaaaaaa',query:d=>d.guideUrl+='?lang=de-DE',foreign:d=>d.guideUrl='https://evil.invalid/g/'+id,language:d=>d.language='de-DE',unknown:d=>d.fieldLanguages.welcome='not a language',wifi:d=>d.fieldLanguages.wifi_name='de-DE',fallback:d=>d.fallbackSections=['wifi'],snapshot:d=>d.snapshotId='b'.repeat(64)};
for(const [name,mutate] of Object.entries(mutations))for(const phase of [1,2])test('malformed '+name+' at read '+phase+' fails closed',async()=>{
 let calls=0;await assert.rejects(prepareVerifiedBook(context,options(async()=>{const d=dto();if(++calls===phase)mutate(d);return response(d);})),BookSnapshotError);assert.equal(calls,phase);
});
for(const etag of ['W/'+tag,'*',tag+', '+tag,'a'.repeat(64),'"bad"',null])test('rejects invalid ETag '+String(etag),async()=>{await assert.rejects(readBookSnapshot({...context,fetcher:async()=>response(dto(),etag)}),BookSnapshotError);});
for(const phase of [1,2])test('network failure at read '+phase+' has no retry or private error',async()=>{
 let n=0;await assert.rejects(prepareVerifiedBook(context,options(async()=>{if(++n===phase)throw Error('PRIVATE DATABASE DETAIL');return response();})),e=>e instanceof BookSnapshotError&&!e.message.includes('PRIVATE'));assert.equal(n,phase);
});
test('contradictory DTO with unchanged identity cannot download',async()=>{let n=0;await assert.rejects(prepareVerifiedBook(context,options(async()=>{const d=dto();if(++n===2)d.guide.welcome='Different';return response(d);})),BookSnapshotError);});
test('owner token in final printable Wi-Fi value is blocked before generation',async()=>{let generated=0;await assert.rejects(prepareVerifiedBook(context,options(async()=>{const d=dto();d.guide.wifi_password=token;return response(d);},{ownerTokens:[token],generate:async()=>{generated++;}})),BookSnapshotError);assert.equal(generated,0);});
for(const text of ['Unsupported 😀','Door code: PRIVATE-SYNTHETIC'])test('projected saved text retains glyph/privacy rejection',async()=>{await assert.rejects(prepareVerifiedBook(context,options(async()=>{const d=dto();d.guide.welcome=text;return response(d);})));});
for(const point of ['after-first','after-build','after-final'])test('stale export '+point+' produces no output',async()=>{
 let current=true,n=0;const out=await prepareVerifiedBook(context,options(async()=>{n++;if(point==='after-first'&&n===1||point==='after-final'&&n===2)current=false;return response();},{isCurrent:()=>current,generate:async()=>{if(point==='after-build')current=false;return {blob:new Blob()};}}));assert.equal(out,null);
});
test('actual worker rejects changed saved content between Blob and final read without writes from export',async()=>{
 const db=createLocalDb(),created=await (await handleRequest(new Request(origin+'/api/guides',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({property_name:'Fixture',welcome:'Old source'})}),{DB:db})).json();
 const c={...context,id:created.id,token:created.token};let gets=0;
 const fetcher=(path,init)=>{gets++;return handleRequest(new Request(origin+path,init),{DB:db});};
 await assert.rejects(prepareVerifiedBook(c,options(fetcher,{generate:async()=>{
 const r=await (await handleRequest(new Request(origin+'/api/guides/'+created.id,{headers:{Authorization:'Bearer '+created.token}}),{DB:db})).json();
 assert.equal((await handleRequest(new Request(origin+'/api/guides/'+created.id,{method:'PATCH',headers:{Authorization:'Bearer '+created.token,'Content-Type':'application/json','If-Match':'"'+r.revision+'"'},body:JSON.stringify({welcome:'New saved source'})}),{DB:db})).status,200);return {blob:new Blob()};}})),e=>e instanceof BookSnapshotError&&e.changed);assert.equal(gets,2);
});
test('successful real endpoint export executes SELECT-only reads without provider bindings or reservations',async()=>{
 const db=createLocalDb(),created=await (await handleRequest(new Request(origin+'/api/guides',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({property_name:'Read-only fixture',welcome:'Saved text'})}),{DB:db})).json();
 let writes=0,bindings=0,requests=0;
 const env={DB:{prepare(sql){if(!sql.startsWith('SELECT ')){writes++;throw Error('Export write forbidden');}return db.prepare(sql);}}};
 for(const key of ['OPENAI_API_KEY','TRANSLATION_PROVIDER','TRANSLATION_LIVE_ENABLED'])Object.defineProperty(env,key,{get(){bindings++;throw Error('Forbidden binding');}});
 const out=await prepareVerifiedBook({...context,id:created.id,token:created.token},options((path,init)=>{requests++;return handleRequest(new Request(origin+path,init),env);}));
 assert.equal(out.snapshot.name,'Read-only fixture');assert.equal(requests,2);assert.equal(writes,0);assert.equal(bindings,0);
});
test('changed valid final identity returned with 200 is still a changed-content failure',async()=>{
 let reads=0;await assert.rejects(prepareVerifiedBook(context,options(async()=>{const d=dto();if(++reads===2)d.snapshotId='b'.repeat(64);return response(d,'"'+d.snapshotId+'"');})),e=>e instanceof BookSnapshotError&&e.changed);assert.equal(reads,2);
});
