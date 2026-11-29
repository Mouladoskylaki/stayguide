// W8A diagnostics, not WCAG certification; synthetic profiles and injected fake provider only.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createLocalDb} from '../node/db.mjs';
import {createTranslationStore} from '../src/translation-store.js';
import {HOST_CATALOGS} from '../public/host-i18n.js';
import {bookFilename} from '../public/welcome-book.js';
export async function checkMultilingualAcceptance({artifacts,evaluate,command,navigate,waitFor,screenshot,setOfflineGeneration,setDialogAcceptance,generationCount}){
 const locales=['el-GR','en-GB','de-DE','fr-FR','it-IT','es-ES'],report={method:'Chrome DOM/AX/keyboard diagnostics; no screen reader or formal WCAG evaluation',flows:[],diagnostics:[],limits:[]};
 const select=(id,value)=>evaluate(`{const n=document.querySelector('#${id}');n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('change',{bubbles:true}));}`);
 const type=(id,value)=>evaluate(`{const n=document.querySelector('#${id}');n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('input',{bubbles:true}));}`);
 const key=async(key,code,vk,text)=>{for(const phase of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type:phase,key,code,windowsVirtualKeyCode:vk,...(phase==='keyDown'&&text?{text}:{})});};
 async function audit(surface,locale,width){
  await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  const diagnostic=await evaluate(`(()=>{
   const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden]');
   const scope=document.querySelector('dialog[open]')||document;
   const controls=[...scope.querySelectorAll('button,input,select,textarea,a[href],summary')].filter(visible).filter(e=>!e.matches(':disabled'));
   const named=e=>e.getAttribute('aria-label')||[...(e.labels||[])].map(l=>l.textContent).join(' ')||(e.getAttribute('aria-labelledby')||'').split(/\\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ')||e.textContent||e.getAttribute('title');
   const unnamed=controls.filter(e=>!String(named(e)||'').trim()).map(e=>({tag:e.tagName,id:e.id}));
   const small=controls.map(e=>{const n=e.matches('input[type=radio],input[type=checkbox]')&&e.labels?.[0]?e.labels[0]:e,b=n.getBoundingClientRect();return {id:e.id,tag:e.tagName,width:Math.round(b.width),height:Math.round(b.height)};}).filter(x=>x.width<24||x.height<24);
   const ids=[...document.querySelectorAll('[id]')].map(e=>e.id),broken=[...document.querySelectorAll('[aria-labelledby],[aria-describedby]')].filter(visible).flatMap(e=>['aria-labelledby','aria-describedby'].flatMap(a=>(e.getAttribute(a)||'').split(/\\s+/).filter(Boolean).filter(id=>!document.getElementById(id)).map(id=>({id:e.id,attribute:a,target:id}))));
   const dialog=document.querySelector('dialog[open]'),drawer=document.querySelector('.drawer-scroll');
   return {lang:document.documentElement.lang,overflow:document.documentElement.scrollWidth>innerWidth,dialogOverflow:!!dialog&&dialog.scrollWidth>dialog.clientWidth,drawerOverflow:!!drawer&&visible(drawer)&&drawer.scrollWidth>drawer.clientWidth,unnamed,duplicateIds:ids.filter((id,i)=>ids.indexOf(id)!==i),brokenReferences:broken,smallTargetCandidates:small,statusRegions:[...scope.querySelectorAll('[role=status],[role=alert],[aria-live]')].map(e=>({id:e.id,role:e.getAttribute('role'),live:e.getAttribute('aria-live')}))};
  })()`);
  const ax=await command('Accessibility.getFullAXTree');diagnostic.axNodeCount=ax.result?.nodes?.length??0;
  diagnostic.axUnnamedControls=(ax.result?.nodes||[]).filter(n=>!n.ignored&&['button','combobox','textbox','checkbox','radio'].includes(n.role?.value)&&!String(n.name?.value||'').trim()).map(n=>({role:n.role.value}));
  report.diagnostics.push({surface,locale,width,...diagnostic});
  assert.equal(diagnostic.overflow,false,surface+' page reflow');assert.equal(diagnostic.dialogOverflow,false,surface+' dialog reflow');assert.equal(diagnostic.drawerOverflow,false,surface+' drawer reflow');
  // Findings are recorded, never silently fixed by an audit.
  await screenshot('w8a-'+surface+'-'+locale+'-'+width,width,900,surface==='book'?'#book-form':surface==='correction'?'#translation-correction':'.guest-language');
 }
 try{
  await navigate('/app.html');
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  for(const [index,locale] of locales.entries()){
   const db=createLocalDb(),store=createTranslationStore(db),beforePosts=generationCount();let calls=0;
   const provider={mode:'openai',enabled:true,async translate(p){calls++;assert.equal(p.targetLanguage,locale);return {fields:{welcome:'Offline synthetic result. 112.'},usage:{inputTokens:100,outputTokens:40,reasoningTokens:0,estimatedNano:30000,conservativeNano:33000}};}};
   setOfflineGeneration(null,db);setDialogAcceptance(true);
   await evaluate("localStorage.setItem('stayguide-demo-properties','[]');localStorage.removeItem('stayguide-demo-active')");
   await navigate('/app.html');await waitFor("document.querySelector('#host-language').options.length===6");await select('host-language',locale);
   const name='W8A '+locale,source=locales[(index+1)%6];
   await type('first-name',name);await evaluate("document.querySelector('#create-form').requestSubmit()");await waitFor(`document.querySelector('#property-heading').textContent===${JSON.stringify(name)}`);
   await evaluate("document.querySelector('[data-section=welcome]').click()");await type('edit-welcome','Original saved. 112.');await evaluate("document.querySelector('#section-form').requestSubmit()");await waitFor("document.querySelector('#editor-drawer').hidden");
   await evaluate("document.querySelector('[data-section=rules]').click()");await type('edit-rules','Original missing-target rules.');await evaluate("document.querySelector('#section-form').requestSubmit()");await waitFor("document.querySelector('#editor-drawer').hidden");
   const id=await evaluate("new URL(document.querySelector('#view-link').href).pathname.split('/').pop()");await store.setLanguage(id,'rules',locale==='el-GR'?'de-DE':'el-GR');
   await evaluate("document.querySelector('[data-section=welcome]').click();document.querySelector('#section-translations').open=true");await waitFor("!document.querySelector('#translation-source').disabled");await select('translation-source',source);await evaluate("document.querySelector('#save-source-language').click()");await waitFor("!document.querySelector('#translation-source').disabled");await select('translation-target',locale);await waitFor("!document.querySelector('#translation-target').disabled");
   assert(await evaluate("document.querySelector('#generate-translation').hidden"),'Normal dashboard generation disabled');assert.equal(calls,0);
   setOfflineGeneration(provider,db);await evaluate("document.querySelector('#refresh-translations').click()");await waitFor("!document.querySelector('#generate-translation').hidden&&!document.querySelector('#generate-translation').disabled");
   await evaluate("document.querySelector('#generate-translation').focus()");await key('Enter','Enter',13,'\r');await waitFor(`document.querySelector('#translation-generation-status').textContent===${JSON.stringify(HOST_CATALOGS[locale]['Test translation saved and verified.'])}`);assert.equal(calls,1);
   await evaluate("document.querySelector('#edit-translation').focus()");await key('Enter','Enter',13,'\r');await waitFor("document.activeElement.id==='correct-welcome'");
   await type('correct-welcome','Manual synthetic correction. 112.');
   for(const width of [320,390,768,1440])await audit('correction',locale,width);
   await evaluate("document.querySelector('#correct-welcome').focus()");await key('Tab','Tab',9);assert.equal(await evaluate('document.activeElement.id'),'save-correction');
   const focusStyle=await evaluate("({visible:document.activeElement.matches(':focus-visible'),outline:getComputedStyle(document.activeElement).outlineStyle,width:getComputedStyle(document.activeElement).outlineWidth})");report.flows.push({locale,source,nativeKeyboardFocus:focusStyle});
   await key('Enter','Enter',13,'\r');await waitFor(`document.querySelector('#correction-status').textContent===${JSON.stringify(HOST_CATALOGS[locale]['Correction saved and verified. Your original text is unchanged.'])}`);assert.equal(await evaluate('document.activeElement.id'),'edit-translation');
   await evaluate("document.querySelector('#close-drawer').click();document.querySelector('#open-qr').click()");
   await select('book-language',locale);
   for(const width of [320,390,768,1440])await audit('book',locale,width);
   for(const size of ['A4','A5']){
    await evaluate(`document.querySelector('input[value=${size}]').checked=true;document.querySelector('input[value=${size}]').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#download-book').click()`);
    await waitFor(`!document.querySelector('#book-controls').disabled&&document.querySelector('#book-status').textContent.includes('${size}')`);
    const file=path.join(artifacts,'downloads',bookFilename(name,size,locale));let bytes;for(let i=0;i<100;i++){try{bytes=await fs.readFile(file);if(bytes.subarray(0,5).toString()==='%PDF-'&&bytes.subarray(-1024).toString().trimEnd().endsWith('%%EOF'))break;}catch{}await new Promise(r=>setTimeout(r,30));}assert.equal(bytes?.subarray(0,5).toString(),'%PDF-');assert(bytes.subarray(-1024).toString().trimEnd().endsWith('%%EOF'),'download completed before inspection');
   }
   assert.equal(calls,1);assert.equal(generationCount()-beforePosts,1);
   await evaluate("document.querySelector('#close-qr').click()");
   await command('Emulation.setScriptExecutionDisabled',{value:true});await navigate('/g/'+id+'?lang='+locale);await waitFor("document.querySelector('#guest-language')!==null");
   assert(await evaluate("document.body.textContent.includes('Manual synthetic correction. 112.')&&document.body.textContent.includes('Original missing-target rules.')&&!!document.querySelector('.guest-fallback')"));
   for(const width of [320,390,768,1440])await audit('guest',locale,width);
   await evaluate("document.querySelector('#guest-language').focus()");await key('Tab','Tab',9);assert.equal(await evaluate('document.activeElement.tagName'),'BUTTON');
   assert.equal(calls,1);assert.equal(generationCount()-beforePosts,1);
   await command('Emulation.setScriptExecutionDisabled',{value:false});
   report.flows.at(-1).result='PASS';report.flows.at(-1).fakeProviderCalls=calls;report.flows.at(-1).pdfDownloads=2;report.flows.at(-1).guestNoJS=true;
  }
  // Attempt actual desktop zoom shortcut; report observed ratio, never call pinch scale browser zoom.
  await command('Emulation.clearDeviceMetricsOverride');const before=await evaluate('devicePixelRatio');
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'+',code:'Equal',windowsVirtualKeyCode:187,modifiers:2,text:'+'});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'+',code:'Equal',windowsVirtualKeyCode:187,modifiers:2});
  const after=await evaluate('devicePixelRatio');report.zoom={method:'headless Ctrl+Plus attempt',before,after,achieved200Percent:after>=before*2};
  if(!report.zoom.achieved200Percent)report.limits.push('Actual 200% browser zoom not established; 320/390/768/1440 reflow is separate evidence.');
  report.limits.push('DOM/AX checks do not establish spoken announcements, VoiceOver/TalkBack, full contrast coverage, target-spacing exceptions, PDF tags/reading order or WCAG 2.2 AA conformance.');
  await fs.writeFile(path.join(artifacts,'w8a-accessibility.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PASS: W8A six complete locale UI flows, source declaration, default-off/fake generation, native-keyboard correction, twelve A4/A5 downloads and saved-only no-JS guest views; 72 responsive DOM/AX audit snapshots. Findings/zoom limits recorded separately.');
 }finally{setDialogAcceptance(false);setOfflineGeneration(null,null);await command('Emulation.setScriptExecutionDisabled',{value:false});await command('Emulation.setEmulatedMedia',{features:[]});}
}
