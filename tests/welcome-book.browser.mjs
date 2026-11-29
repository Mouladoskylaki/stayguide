// Full real-pdfmake checks inside the existing Chrome/Worker host regression harness.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createLocalDb} from '../node/db.mjs';
import {createTranslationStore} from '../src/translation-store.js';
import {BOOK_CATALOGS} from '../public/book-i18n.js';
import {bookFilename} from '../public/welcome-book.js';

const typical={property_name:'Aliki Garden House',welcome:'Welcome to Aliki Garden House. Open the courtyard shutters and settle in with a cup of mountain tea.\n\nThis fictional coastal home is made for slow breakfasts and long walks. The blue folder on the shelf has our favourite walking routes.',wifi_name:'Aliki-Guest-DEMO',wifi_password:'LemonGarden-DEMO!',checkin:'From 15:00. Please arrange your arrival time with your host before travelling. Private arrival instructions are shared separately.',checkout:'By 11:00. Wash the dishes, close the windows and switch off the air conditioning. Leave used towels in the bathroom basket.',rules:'Keep voices low in the courtyard after 22:00. Please smoke only outside and use the covered ashtray.\n\nBeach towels are striped; bathroom towels stay indoors. Tell us about any breakages so we can replace them.',appliances:'Coffee: fill the water tank, insert a paper filter and press the round button.\nHot water: allow a short warm-up before showering. Please leave the router connected.',parking:'Use the marked space beside the olive tree. The fictional village shuttle stops at the square; check its current timetable locally.',local_tips:'Start with the fictional Harbour Bakery for breakfast. For a quiet afternoon, follow the coastal path towards the old windmill.\nMarket mornings are a lovely time to explore the square.',emergency:'Fictional review example: confirm local emergency numbers and the nearest medical centre before sharing this guide. The first-aid kit is on the kitchen shelf.',contact:'Your fictional hosts: Anna and Nikos\nhello@example.com\nMessage us using the contact details in your reservation.',additional:'Recycling containers are beside the village square. Please separate glass and paper. Spare blankets are in the bedroom wardrobe.'};
const greek={property_name:'Το Σπίτι της Αλυκής',welcome:'Καλώς ήρθατε στο σπίτι μας. Ανοίξτε τα παντζούρια και απολαύστε την ησυχία της αυλής.\n\nΣτην κουζίνα θα βρείτε τσάι του βουνού και μέλι. Οι πληροφορίες είναι φανταστικές για έλεγχο του οδηγού.',wifi_name:'Αλυκή-DEMO',wifi_password:'LemonGarden-DEMO!',checkin:'Άφιξη από τις 15:00. Ενημερώστε μας για την ώρα άφιξής σας πριν ταξιδέψετε.',checkout:'Αναχώρηση έως τις 11:00. Κλείστε τα παράθυρα και σβήστε τα φώτα.',rules:'Παρακαλούμε σεβαστείτε την ησυχία μετά τις 22:00. Το κάπνισμα επιτρέπεται μόνο στην αυλή.',appliances:'Για τον καφέ, γεμίστε το δοχείο με νερό και πατήστε το στρογγυλό κουμπί.',parking:'Σταθμεύστε στη θέση δίπλα στην ελιά. Η πλατεία απέχει πέντε λεπτά με τα πόδια.',local_tips:'Δοκιμάστε τον φανταστικό φούρνο της πλατείας. Το απόγευμα περπατήστε προς τον παλιό ανεμόμυλο.',emergency:'Φανταστικό παράδειγμα: επιβεβαιώστε τα στοιχεία των υπηρεσιών έκτακτης ανάγκης πριν κοινοποιήσετε τον οδηγό.',contact:'Φανταστικοί οικοδεσπότες: Άννα και Νίκος\nhello@example.com',additional:'Οι κάδοι ανακύκλωσης βρίσκονται στην πλατεία. Ευχαριστούμε που φροντίζετε το σπίτι. Café € — Ἀθήνα α\u0301 Привет'};

export async function checkWelcomeBook({db,setOfflineGeneration,origin,artifacts,command,evaluate,navigate,screenshot,waitFor}){
 const directory=path.join(artifacts,'book');await fs.mkdir(directory,{recursive:true});
 await navigate('/app.html');await waitFor("document.querySelector('#property-heading').textContent==='Sea View Villa'");
 assert.ok(await evaluate("!performance.getEntriesByType('resource').some(r=>/pdfmake|noto-sans|welcome-book|pdf-font-coverage/.test(r.name))"),'PDF assets absent on normal dashboard startup');
 await evaluate("document.querySelector('#open-qr').click()");
 assert.ok(await evaluate("!performance.getEntriesByType('resource').some(r=>/pdfmake|noto-sans/.test(r.name))"),'Opening workspace does not load library/fonts');
 const coldBefore=await evaluate('performance.memory?.usedJSHeapSize??null');
 const coldStarted=Date.now();await evaluate("document.querySelector('#download-book').click()");
 await waitFor("document.querySelector('#book-status').textContent.includes('ready')");
 const cold={uiElapsedMs:Date.now()-coldStarted,heapBefore:coldBefore,heapAfter:await evaluate('performance.memory?.usedJSHeapSize??null'),resources:await evaluate("performance.getEntriesByType('resource').filter(r=>/vendor|welcome-book|pdf-font-coverage/.test(r.name)).map(r=>({path:new URL(r.name).pathname,transferSize:r.transferSize,encodedBodySize:r.encodedBodySize,duration:r.duration}))")};
 await navigate('/app.html');await waitFor("document.querySelector('#property-heading').textContent==='Sea View Villa'");await evaluate("document.querySelector('#open-qr').click()");
 // Block the actual lazy font asset once, then verify failure and retry in the real UI.
 await command('Network.setBlockedURLs',{urls:['*/vendor/noto-sans-2.015.js']});
 await evaluate("document.querySelector('#download-book').click();document.querySelector('#download-book').click()");
 await waitFor("!document.querySelector('#book-error').hidden && !document.querySelector('#book-controls').disabled");
 assert.ok(await evaluate("document.querySelector('#book-error').textContent.includes('retry')"));
 await command('Network.setBlockedURLs',{urls:[]});
 await evaluate("document.querySelector('#download-book').click()");
 await waitFor("document.querySelector('#book-status').textContent.includes('ready')");
 const download=path.join(artifacts,'downloads',bookFilename('Sea View Villa','A4'));
 for(let i=0;i<100;i++){try{await fs.access(download);break;}catch{await new Promise(r=>setTimeout(r,30));}}
 assert.equal((await fs.readFile(download)).subarray(0,5).toString(),'%PDF-');
 await fs.copyFile(download,path.join(directory,'ui-download-a4.pdf'));
 // Radio controls are reachable with native keyboard; selecting A5 changes actual output.
 await evaluate("document.querySelector('input[value=A5]').focus()");
 for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,...(type==='keyDown'?{text:' '}:{})});
 assert.ok(await evaluate("document.querySelector('input[value=A5]').checked"));
 await evaluate("document.querySelector('#download-book').click()");await waitFor("document.querySelector('#book-status').textContent.includes('A5 PDF')");
 const a5=path.join(artifacts,'downloads',bookFilename('Sea View Villa','A5'));
 for(let i=0;i<100;i++){try{await fs.access(a5);break;}catch{await new Promise(r=>setTimeout(r,30));}}
 await fs.copyFile(a5,path.join(directory,'ui-download-a5.pdf'));
 for(const width of [1440,390,320]){
   await command('Emulation.setDeviceMetricsOverride',{width,height:width===1440?1000:844,deviceScaleFactor:1,mobile:false});
   await evaluate("document.querySelector('.book-panel').scrollIntoView({block:'center',behavior:'instant'})");
   assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.querySelector('#qr-workspace').scrollWidth<=document.querySelector('#qr-workspace').clientWidth && document.querySelector('#download-book').getBoundingClientRect().width>=44"));
   await screenshot('book-workspace-'+width,width,width===1440?1000:844);
 }
 for(const locale of Object.keys(BOOK_CATALOGS))for(const width of [1440,390,320]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:width===1440?1000:900,deviceScaleFactor:1,mobile:false});
  await evaluate(`document.querySelector('[data-host-language]').value=${JSON.stringify(locale)};document.querySelector('[data-host-language]').dispatchEvent(new Event('change'));document.querySelector('#book-language').value='de-DE';document.querySelector('#book-language').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.book-panel').scrollIntoView({block:'center',behavior:'instant'})`);
  assert(await evaluate("document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#qr-workspace').scrollWidth<=document.querySelector('#qr-workspace').clientWidth&&document.querySelector('#book-language').value==='de-DE'"));
  await screenshot('book-'+locale+'-'+width,width,width===1440?1000:900);
 }
 await evaluate("document.querySelector('[data-host-language]').value='en-GB';document.querySelector('[data-host-language]').dispatchEvent(new Event('change'));document.querySelector('#book-language').value='';document.querySelector('#book-language').dispatchEvent(new Event('change',{bubbles:true}))");
 // Final verification failures must never reach the actual download anchor.
 await evaluate("window.bookNativeClick=HTMLAnchorElement.prototype.click;window.bookDownloads=0;HTMLAnchorElement.prototype.click=function(){if(this.download)bookDownloads++;return bookNativeClick.call(this)}");
 for(const failure of [412,409,503,401,403,'malformed','network']){
  await evaluate(`window.bookReadFetch=fetch;window.bookFinals=0;window.fetch=async(u,o)=>{if(String(u).includes('/book-content')&&o?.headers?.['If-Match']){bookFinals++;if(${JSON.stringify(failure)}==='network')throw Error('Synthetic transport failure');if(${JSON.stringify(failure)}==='malformed'){const r=await bookReadFetch(u,o),d=await r.json();return Response.json({...d,guideUrl:'https://invalid.example/'},{headers:{ETag:r.headers.get('ETag')}});}return new Response('',{status:${typeof failure==='number'?failure:503}});}return bookReadFetch(u,o)};document.querySelector('#download-book').click()`);
  await waitFor("!document.querySelector('#book-error').hidden&&!document.querySelector('#book-controls').disabled");
  assert.equal(await evaluate('bookDownloads'),0);assert.equal(await evaluate('bookFinals'),1);
  if(failure===412||failure===409)assert(await evaluate("document.querySelector('#book-error').textContent.includes('Review the latest')"));
  await evaluate('window.fetch=bookReadFetch');
 }
 for(const choice of ['language','size']){
  await evaluate("window.bookHeldFetch=fetch;window.bookRelease=null;window.fetch=async(u,o)=>{if(String(u).endsWith('/qr.svg'))await new Promise(r=>bookRelease=r);return bookHeldFetch(u,o)};document.querySelector('#download-book').click()");
  await waitFor('!!window.bookRelease');
  await evaluate(choice==='language'?"document.querySelector('#book-language').value='fr-FR';document.querySelector('#book-language').dispatchEvent(new Event('change',{bubbles:true}))":"document.querySelector('input[value=A4]').checked=true;document.querySelector('input[value=A4]').dispatchEvent(new Event('change',{bubbles:true}))");
  await evaluate('bookRelease();window.fetch=bookHeldFetch');await new Promise(r=>setTimeout(r,100));assert.equal(await evaluate('bookDownloads'),0);
  await evaluate("document.querySelector('#book-language').value='';document.querySelector('#book-language').dispatchEvent(new Event('change',{bubbles:true}))");
 }
 await evaluate('HTMLAnchorElement.prototype.click=bookNativeClick');
 await evaluate("document.querySelector('[data-host-language]').value='fr-FR';document.querySelector('[data-host-language]').dispatchEvent(new Event('change'));document.querySelector('#book-language').value='de-DE';document.querySelector('input[value=A5]').checked=true;document.querySelector('#book-language').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#download-book').click()");
 await waitFor("!document.querySelector('#book-controls').disabled&&document.querySelector('#book-status').textContent.includes('A5')");
 const germanDownload=path.join(artifacts,'downloads',bookFilename('Sea View Villa','A5','de-DE'));
 for(let i=0;i<100;i++){try{await fs.access(germanDownload);break;}catch{await new Promise(r=>setTimeout(r,30));}}
 await fs.copyFile(germanDownload,path.join(directory,'ui-download-de-DE-a5.pdf'));
 await evaluate("document.querySelector('[data-host-language]').value='en-GB';document.querySelector('[data-host-language]').dispatchEvent(new Event('change'));document.querySelector('#book-language').value='';document.querySelector('#book-language').dispatchEvent(new Event('change',{bubbles:true}))");
 // Hold canonical QR response; close and switch while generation is in flight.
 await evaluate("window.bookOriginalFetch=fetch;window.bookRelease=null;window.fetch=async(u,o)=>{if(String(u).endsWith('/qr.svg'))await new Promise(r=>window.bookRelease=r);return bookOriginalFetch(u,o)};document.querySelector('#download-book').click()");
 await waitFor('!!window.bookRelease');
 await evaluate("document.querySelector('#close-qr').click();document.querySelectorAll('.property-tab')[0].click()");
 await waitFor("document.querySelector('#save-status').textContent==='All changes saved' && document.querySelector('#property-heading').textContent!=='Sea View Villa'");
 await evaluate("window.bookRelease();window.fetch=window.bookOriginalFetch");
 await new Promise(r=>setTimeout(r,250));
 assert.ok(await evaluate("document.querySelector('#book-status').textContent==='' && !document.querySelector('#book-controls').disabled"),'No stale success in different property');
 await evaluate("document.querySelectorAll('.property-tab')[1].click()");await waitFor("document.querySelector('#property-heading').textContent==='Sea View Villa'");
 // Actual module + canonical route on synthetic saved fixtures, without modifying host localStorage.
 const fixtures=[{id:'welcome-a4',size:'A4',model:typical},{id:'welcome-a5',size:'A5',model:typical},{id:'greek-content',size:'A5',model:greek},{id:'minimal-a4',size:'A4',model:{property_name:'The Quiet Room'}},{id:'minimal-a5',size:'A5',model:{property_name:'The Quiet Room'}},{id:'maximum-name-a4',size:'A4',model:{...typical,property_name:'Θ'.repeat(80)}},{id:'maximum-name-a5',size:'A5',model:{...typical,property_name:'Θ'.repeat(80)}},{id:'long-a4',size:'A4',model:{...typical,additional:Array.from({length:60},(_,i)=>`Route${String(i+1).padStart(3,'0')} Walk beside the olive grove. Ακολουθήστε το μονοπάτι προς την πλατεία.`).join(' ')}},{id:'long-a5',size:'A5',model:{...typical,additional:Array.from({length:60},(_,i)=>`Route${String(i+1).padStart(3,'0')} Walk beside the olive grove. Ακολουθήστε το μονοπάτι προς την πλατεία.`).join('\n')}}];
 // Keep API field limits: long paragraphs span pages within the 2,000-character saved-field bound.
 for(const f of fixtures)if(f.id.startsWith('long-'))f.model.additional=f.model.additional.slice(0,1950)+'\nEND-MARKER';
 const limits={welcome:1500,wifi_name:100,wifi_password:150,checkin:800,checkout:800,rules:2000,appliances:2000,parking:1000,local_tips:2000,emergency:1000,contact:1000,additional:2000};
 const extreme={property_name:'Θ'.repeat(80),...Object.fromEntries(Object.entries(limits).map(([key,max])=>[key,('Saved '+key+' details. Καλώς ήρθατε.\n').repeat(max).slice(0,max-11)+' END-'+key]))};
 // Keep exact schema maxima even for varying sentinel lengths.
 for(const [key,max] of Object.entries(limits))extreme[key]=extreme[key].slice(0,max);
 fixtures.push({id:'extreme-a4',size:'A4',model:extreme},{id:'extreme-a5',size:'A5',model:extreme});
 fixtures.push({id:'wide-name-a4',size:'A4',model:{...typical,property_name:'W'.repeat(80)}},{id:'wide-name-a5',size:'A5',model:{...typical,property_name:'W'.repeat(80)}});
 const multilingual={
  'el-GR':'Καλώς ήρθατε. Η χειροκίνητη διόρθωση έχει αποθηκευτεί.',
  'en-GB':'Welcome. The manual correction has been saved.',
  'de-DE':'Willkommen. Die manuelle Korrektur wurde gespeichert.',
  'fr-FR':'Bienvenue. La correction manuelle a été enregistrée.',
  'it-IT':'Benvenuti. La correzione manuale è stata salvata.',
  'es-ES':'Bienvenidos. La corrección manual se ha guardado.'
 };
 for(const language of Object.keys(BOOK_CATALOGS))for(const size of ['A4','A5'])for(const kind of ['minimal','typical','long','multiline','diacritic']){
  let model=kind==='minimal'?{property_name:'The Quiet Room'}:{...typical};
  if(kind==='long')model={...model,property_name:'W'.repeat(80),additional:('A long saved paragraph. Café Αθήνα. '.repeat(55)).slice(0,1900)+' END-MARKER'};
  if(kind==='multiline')model.additional='First saved line.\n\nSecond saved line.\nThird saved line.';
  if(kind==='diacritic')model.additional='Café, Straße, cœur, déjà vu, più, perché, información, pingüino, Άφιξη, ΐ, Ἀθήνα, α\u0301. END-ACCENTS';
  fixtures.push({id:'matrix-'+language+'-'+size.toLowerCase()+'-'+kind,size,language,kind,model});
 }
 const results=[];
 for(const f of fixtures){
  const fixtureDb=createLocalDb();setOfflineGeneration(null,fixtureDb);
  const created=await evaluate(`fetch('/api/guides',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(f.model)})}).then(r=>{if(!r.ok)throw Error('fixture create failed');return r.json()})`);
  // Synthetic saved real-provenance/manual fixture; no provider is constructed.
  if(['typical','multiline'].includes(f.kind)){
   const store=createTranslationStore(fixtureDb);await store.setLanguage(created.id,'welcome',f.language==='en-GB'?'el-GR':'en-GB');
   const source=await store.source(created.id,'welcome'),claim='w7b-'+f.id,translated=JSON.stringify({welcome:f.kind==='typical'?multilingual[f.language]:multilingual[f.language].split('. ')[0]+'.'});
   assert(await store.claim({...source,claim_id:claim,target_language:f.language,model:'gpt-6-luna',prompt_version:'hospitality-v1',provider_mode:'openai',created_ms:Date.now(),lease_until:Date.now()+60000,reservation_nano:660000}));
   assert(await store.publish(claim,translated,Date.now()));
   const cached=await store.cached(created.id,'welcome',f.language,'gpt-6-luna','hospitality-v1','openai');
   if(f.kind==='typical')assert(await store.correct({translationId:claim,translatedText:translated,sourceVersion:source.source_version,guideId:created.id,section:'welcome',targetLanguage:f.language,model:cached.model,promptVersion:cached.prompt_version,sourceLanguage:source.source_language,previousText:translated}));
  }
  const result=await evaluate(`(async()=>{
    const tools=await import('/welcome-book.js');let projected,projectionOptions;
    const before=performance.memory?.usedJSHeapSize??null,start=performance.now();
    const output=await tools.prepareVerifiedBook({id:${JSON.stringify(created.id)},token:${JSON.stringify(created.token)},origin:location.origin,language:${JSON.stringify(f.language||null)},size:${JSON.stringify(f.size)}},{snapshot:(model,url,options)=>{projected=model;projectionOptions=options;return tools.bookSnapshot(model,url,options);},generate:tools.generateBook,isCurrent:()=>true,ownerTokens:[${JSON.stringify(created.token)}]});
    const bytes=new Uint8Array(await output.blob.arrayBuffer());let s='';for(const v of bytes)s+=String.fromCharCode(v);
    return {base64:btoa(s),model:projected,fallbackSections:projectionOptions.fallbackSections,destination:output.snapshot.destination,elapsedMs:performance.now()-start,generationMs:output.elapsedMs,bytes:bytes.length,heapBefore:before,heapAfter:performance.memory?.usedJSHeapSize??null};
  })()`);
  await fs.writeFile(path.join(directory,f.id+'.pdf'),Buffer.from(result.base64,'base64'));delete result.base64;
  results.push({...f,...result});
 }
 // Repeated warm export measurements on identical saved text.
 const warm=[];
 for(let i=0;i<3;i++)warm.push(await evaluate(`(async()=>{const t=await import('/welcome-book.js');const snapshot=t.bookSnapshot(${JSON.stringify(typical)},${JSON.stringify(results.at(-1).destination)});const r=await t.generateBook(snapshot,'A4');return {ms:r.elapsedMs,bytes:r.blob.size};})()`));
 const resources=await evaluate("performance.getEntriesByType('resource').filter(r=>/vendor|welcome-book|pdf-font-coverage/.test(r.name)).map(r=>({path:new URL(r.name).pathname,transferSize:r.transferSize,encodedBodySize:r.encodedBodySize,duration:r.duration}))");
 await fs.writeFile(path.join(directory,'fixtures.json'),JSON.stringify(results,null,2));
 await fs.writeFile(path.join(directory,'performance.json'),JSON.stringify({userAgent:await evaluate('navigator.userAgent'),cold,resources,warm,measurements:results.map(({id,bytes,elapsedMs,generationMs,heapBefore,heapAfter})=>({id,bytes,elapsedMs,generationMs,heapBefore,heapAfter}))},null,2));
 setOfflineGeneration(null,null);
 // Rejection feedback does not expose content or generate a document.
 await evaluate("document.querySelector('#open-qr').click()");
 await evaluate("window.bookFetch=fetch;window.fetch=async(u,o)=>String(u).endsWith('/qr.svg')?new Response('failure',{status:503}):bookFetch(u,o);document.querySelector('#download-book').click()");
 await waitFor("!document.querySelector('#book-error').hidden");await evaluate("window.fetch=window.bookFetch;document.querySelector('#download-book').click()");await waitFor("document.querySelector('#book-status').textContent.includes('ready')");
 await evaluate("document.querySelector('#close-qr').click()");
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 console.log('PASS: SG-P22 actual A4/A5 UI downloads, lazy assets, font/QR failure retry, duplicate guard, stale close/property switch, keyboard and 1440/390/320 workspace; 73 real fixture PDFs (60 multilingual matrix + 13 original) and three warm repeats generated.');
}
