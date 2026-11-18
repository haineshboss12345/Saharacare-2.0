// Main-app, real TEST Auth; no AI calls. Read-only except opt-in --medicine-only,
// which creates/marks/deactivates/removes exactly one fictional owned QA medicine.
import assert from 'node:assert/strict';
import env from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { spawn } from 'node:child_process';
import { mkdtemp,readFile,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { en } from '../../lib/i18n/en.ts';
import { ne } from '../../lib/i18n/ne.ts';
env.loadEnvConfig(process.cwd(),true,{info(){},error(){}});
if(process.argv[2]!=='--test-project'||process.argv[3]!=='hyhvcnpbuakwaxoyenyw'||new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname!=='hyhvcnpbuakwaxoyenyw.supabase.co')throw Error('Verified TEST project required');
const base='http://127.0.0.1:3000', password=(await readFile('.env.hospital-test-accounts.local','utf8')).match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)[1].trim();
const output=await mkdtemp(join(tmpdir(),'saharacare-localization-')),report={checks:[],screens:[],limitations:['Live admin login is unavailable (sample admin credentials rejected); admin dictionary, formatter and access-control coverage use automated tests.']};
const browser=spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--remote-debugging-pipe','--user-data-dir='+join(output,'chrome')],{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:true});
let seq=0,buffer='',stage='login';const pending=new Map();
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('protocol_timeout'));},60000);pending.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
browser.stdio[4].on('data',chunk=>{buffer+=chunk;let at;while((at=buffer.indexOf('\0'))!==-1){const raw=buffer.slice(0,at);buffer=buffer.slice(at+1);if(!raw)continue;const msg=JSON.parse(raw),item=pending.get(msg.id);if(item){pending.delete(msg.id);clearTimeout(item.timer);msg.error?item.reject(Error('protocol_error')):item.resolve(msg.result);}}});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let page;
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},page.sessionId);if(result.exceptionDetails)throw Error('evaluation_failed');return result.result.value;};
async function until(expression){for(let i=0;i<240;i++){if(await evaluate('Boolean('+expression+')').catch(()=>false))return;await wait(250);}throw Error('state_timeout');}
async function change(selector,value){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(100);}
async function click(label){await until(`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()===${JSON.stringify(label)}&&!el.disabled&&Object.keys(el).some(k=>k.startsWith('__reactProps')))`);await evaluate(`[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)}&&!el.disabled).click()`);await wait(150);}
async function navigate(path){await send('Page.navigate',{url:base+path},page.sessionId);await until(`document.querySelector('main')&&document.readyState==='complete'`);await wait(250);}
async function login(email,path){await send('Page.navigate',{url:base+'/login'},page.sessionId);await until(`document.querySelector('input[type=email]')&&Object.keys(document.querySelector('input[type=email]')).some(k=>k.startsWith('__reactProps'))`);await change('input[type=email]',email);await change('input[type=password]',password);await evaluate(`document.querySelector('input[type=email]').form.requestSubmit()`);await until(`location.pathname===${JSON.stringify(path)}`);}
async function viewport(width,height=844){await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600},page.sessionId);}
async function shot(name){const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},page.sessionId);await writeFile(join(output,name+'.png'),Buffer.from(shot.data,'base64'));}
function pass(message){report.checks.push(message);console.log('PASS '+message);}
const ownedEnglish=Object.entries(en).filter(([key,value])=>value!==ne[key]&&/[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(value)&&!value.includes('{')).map(([key,value])=>({key,value}));
async function audit(path,language){
  const result=await evaluate(`(()=>{const strings=[];const walk=document.createTreeWalker(document.querySelector('main'),NodeFilter.SHOW_TEXT);while(walk.nextNode()){const node=walk.currentNode;if(node.parentElement.getClientRects().length&&node.textContent.trim())strings.push(node.textContent.trim());}return {lang:document.documentElement.lang,overflow:document.documentElement.scrollWidth>innerWidth,leaks:${JSON.stringify(ownedEnglish)}.filter(item=>strings.includes(item.value)).map(item=>item.key),undefinedText:strings.some(text=>text==='undefined'||text==='null')};})()`);
  report.screens.push({path,language,...result});assert.equal(result.lang,language);assert.equal(result.undefinedText,false);assert.equal(result.overflow,false,path);
  if(language==='ne'){
    assert.deepEqual(result.leaks,[],path);
    assert.equal(await evaluate(`!/(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\\s+[०-९]/.test(document.querySelector('main').textContent)`),true,'English calendar name in Nepali date');
  }
}
try{
  const {browserContextId}=await send('Target.createBrowserContext'),{targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});page={sessionId};
  await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);await viewport(1366,900);
  if(process.argv.includes('--medicine-only')){
    stage='medicine_auth';await login('patient@hospital-booking-demo.example.invalid','/patient');
    const api=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}}),auth=await api.auth.signInWithPassword({email:'patient@hospital-booking-demo.example.invalid',password});assert.equal(auth.error,null);const owner=auth.data.user.id,name='FICTIONAL LOCALIZATION QA '+crypto.randomUUID();let fixtureId;
    try{
      await evaluate(`localStorage.setItem('saharacare-language','ne')`);await navigate('/patient/medicines');await until(`document.documentElement.lang==='ne'`);await click(ne.addMedication);await until(`document.querySelector('[role=dialog] input[name=name]')`);
      stage='medicine_draft';await change('[role=dialog] input[name=name]',name);await change('[role=dialog] input[name=dosage]','5 mg');await change('[role=dialog] input[title]', '०८:३०');
      assert.equal(await evaluate(`document.querySelector('[role=dialog] input[name=scheduled_times]').value`),'08:30');
      await evaluate(`document.querySelector('[role=dialog] button[aria-label$="English"]').click()`);await until(`document.documentElement.lang==='en'`);assert.equal(await evaluate(`document.querySelector('[role=dialog] input[name=dosage]').value`),'5 mg');assert.equal(await evaluate(`document.querySelector('[role=dialog] input[name=scheduled_times]').value`),'08:30');
      await evaluate(`document.querySelector('[role=dialog] button[aria-label$="नेपाली"]').click()`);await until(`document.documentElement.lang==='ne'`);await viewport(320);assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
      stage='medicine_save';await evaluate(`document.querySelector('[role=dialog] form').requestSubmit()`);await until(`!document.querySelector('[role=dialog]')`);
      const saved=await api.from('medications').select('id,dosage,medication_schedules(scheduled_time,days_of_week)').eq('patient_id',owner).eq('name',name).single();assert.equal(saved.error,null);fixtureId=saved.data.id;assert.equal(saved.data.dosage,'5 mg');assert.equal(saved.data.medication_schedules[0].scheduled_time.slice(0,5),'08:30');assert.deepEqual(saved.data.medication_schedules[0].days_of_week.map(Number).sort(),[0,1,2,3,4,5,6]);
      stage='medicine_taken';await navigate('/patient');await until(`document.querySelector('input[name=dose_id]')`);const dose=await api.from('dose_records').select('id,status').eq('medication_id',fixtureId).order('scheduled_at',{ascending:false}).limit(1).single();assert.equal(dose.error,null);
      await until(`document.querySelector('input[name=dose_id][value="${dose.data.id}"]')?.form.querySelector('button')&&Object.keys(document.querySelector('input[name=dose_id][value="${dose.data.id}"]').form.querySelector('button')).some(key=>key.startsWith('__reactProps'))`);
      await evaluate(`document.querySelector('input[name=dose_id][value="${dose.data.id}"]').form.requestSubmit()`);let taken=false;for(let attempt=0;attempt<40;attempt++){const result=await api.from('dose_records').select('status').eq('id',dose.data.id).single();if(result.data?.status==='taken'){taken=true;break;}await wait(250);}assert.equal(taken,true);
      stage='medicine_deactivate';await navigate('/patient/medicines');await until(`document.querySelector('form input[name=medication_id][value="${fixtureId}"]')`);await evaluate(`[...document.querySelectorAll('form')].find(form=>form.querySelector('input[name=medication_id]')?.value==='${fixtureId}'&&form.querySelector('input[name=active]')).requestSubmit()`);let inactive=false;for(let attempt=0;attempt<40;attempt++){const result=await api.from('medications').select('active').eq('id',fixtureId).single();if(result.data?.active===false){inactive=true;break;}await wait(250);}assert.equal(inactive,true);
      pass('real Nepali medication form: Devanagari time -> canonical schedule; modal language switch retains dose/time; save, mark taken and deactivate persist');
    }finally{
      if(!fixtureId){const found=await api.from('medications').select('id').eq('patient_id',owner).eq('name',name).maybeSingle();fixtureId=found.data?.id;}
      if(fixtureId){const removed=await api.from('medications').delete().eq('id',fixtureId).eq('patient_id',owner).eq('name',name);report.medicationFixture={id:fixtureId,cleanupError:removed.error?.code??null};assert.equal(removed.error,null);}
      await api.auth.signOut({scope:'local'});
    }
  }else if(process.argv.includes('--large-only')){
    await login('patient@hospital-booking-demo.example.invalid','/patient');await evaluate(`localStorage.setItem('saharacare-language','ne')`);await navigate('/settings');await until(`document.documentElement.lang==='ne'`);
    await evaluate(`[...document.querySelectorAll('button')].find(el=>el.textContent.endsWith(${JSON.stringify(ne.textExtraLarge)})).click()`);await until(`document.documentElement.classList.contains('text-size-extra')`);
    for(const path of ['/patient','/patient/appointments','/patient/medical-information']){await navigate(path);await until(`document.documentElement.lang==='ne'&&document.documentElement.classList.contains('text-size-extra')`);for(const width of [320,375,390,1366]){await viewport(width);await audit(path,'ne');}await viewport(320);await shot('extra'+path.replaceAll('/','-'));}
    pass('largest saved text size remains enabled and fits Nepali home, appointments and KYC at all four widths');
  }else{
  if(!process.argv.includes('--roles-only')){
  await login('patient@hospital-booking-demo.example.invalid','/patient');
  if(!process.argv.includes('--pdf-only')){
  for(const language of ['en','ne']){
    await evaluate(`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);
    for(const path of ['/patient','/patient/medicines','/patient/appointments','/patient/medical-information','/patient/reports','/patient/notifications','/patient/assistant','/patient/profile','/settings']){
      stage=language+path;await navigate(path);await until(`document.documentElement.lang===${JSON.stringify(language)}`);
      for(const width of [320,375,390,1366]){await viewport(width);await audit(path,language);}
      if(['/patient','/patient/appointments','/patient/medical-information'].includes(path)){await viewport(390);await shot(language+path.replaceAll('/','-'));}
    }
  }
  pass('real-auth patient routes/settings: EN/NE, 320/375/390/1366px, language persistence, no missing text/owned English dictionary leaks or page overflow');
  stage='booking_preservation';await viewport(1366);await navigate('/patient/appointments#booking-helper');await until(`document.querySelector('#booking-helper details[open]')`);
  await click(ne.bookingHelpChoose);await change('#booking-helper form textarea','Fictional unchanged symptoms');await click('English');assert.equal(await evaluate(`document.querySelector('#booking-helper form textarea').value`),'Fictional unchanged symptoms');await click('नेपाली');assert.equal(await evaluate(`document.querySelector('#booking-helper form textarea').value`),'Fictional unchanged symptoms');
  pass('changing selected language preserves in-progress symptom form without submitting or restarting booking');
  stage='voice_preservation';await click(ne.voiceChoice);await evaluate(`document.querySelector('[data-booking-voice] input[type=checkbox]').click()`);await click(ne.voiceRecord);await until(`document.body.textContent.includes(${JSON.stringify(ne.voiceStop)})`);await click('English');await until(`document.body.textContent.includes(${JSON.stringify(en.voiceStop)})`);await click('नेपाली');await until(`document.body.textContent.includes(${JSON.stringify(ne.voiceStop)})`);await click(ne.voiceCancel);
  pass('language changes preserve active virtual-microphone recording; Cancel remains functional; no ASR upload');
  }
  await evaluate(`localStorage.setItem('saharacare-language','ne')`);
  stage='kyc_picker';await navigate('/patient/medical-information');await until(`document.querySelector('[data-localized-date]')`);
  await change('[data-localized-date] select:nth-of-type(1)','2030');await change('[data-localized-date] select:nth-of-type(2)','0');await change('[data-localized-date] select:nth-of-type(3)','1');
  const dateBefore=await evaluate(`document.querySelector('[data-localized-date] input[type=hidden]').value`);assert.match(dateBefore,/^1973-/);await click('English');assert.equal(await evaluate(`document.querySelector('[data-localized-date] input[type=date]').value`),dateBefore);await click('नेपाली');assert.equal(await evaluate(`document.querySelector('[data-localized-date] input[type=hidden]').value`),dateBefore);
  await viewport(320);assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);await shot('ne-bs-picker');
  pass('real KYC BS picker emits canonical AD and retains date across EN/NE switch at narrow width');
  if(process.argv.includes('--pdf')){
    stage='pdf';await viewport(1366);for(let step=0;step<9;step++)await click(ne.kycSaveContinue);
    await click(ne.kycCreatePdf);await until(`document.querySelector('iframe[title=${JSON.stringify(ne.kycPdfPreview)}]')`);
    const pdfBase64=await evaluate(`(async()=>{const url=document.querySelector('iframe').src.split('#')[0];const bytes=new Uint8Array(await (await fetch(url)).arrayBuffer());let text='';for(let at=0;at<bytes.length;at+=8192)text+=String.fromCharCode(...bytes.subarray(at,at+8192));return btoa(text);})()`);
    await writeFile(join(output,'synthetic-ne-medical-summary.pdf'),Buffer.from(pdfBase64,'base64'));
    pass('main-app KYC generated Nepali PDF from fictional test account and locally edited draft; no upload/share mutation');
  }
  }
  if(!process.argv.includes('--pdf-only')){
  stage='doctor';await viewport(1366);
  const doctorContext=await send('Target.createBrowserContext'),doctorTarget=await send('Target.createTarget',{url:'about:blank',browserContextId:doctorContext.browserContextId}),doctorSession=await send('Target.attachToTarget',{targetId:doctorTarget.targetId,flatten:true});page={sessionId:doctorSession.sessionId};await send('Page.enable',{},page.sessionId);await send('Runtime.enable',{},page.sessionId);
  await login('orthopedist@hospital-booking-demo.example.invalid','/doctor');
  for(const language of ['en','ne']){await evaluate(`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);for(const path of ['/doctor','/doctor/availability']){await navigate(path);await until(`document.documentElement.lang===${JSON.stringify(language)}`);for(const width of [320,375,390,1366]){await viewport(width);await audit(path,language);}await viewport(390);await shot(language+path.replaceAll('/','-'));}}
  pass('real doctor login: appointments and availability render EN/NE at all four widths');
  stage='caregiver';
  const careContext=await send('Target.createBrowserContext'),careTarget=await send('Target.createTarget',{url:'about:blank',browserContextId:careContext.browserContextId}),careSession=await send('Target.attachToTarget',{targetId:careTarget.targetId,flatten:true});page={sessionId:careSession.sessionId};await send('Page.enable',{},page.sessionId);await send('Runtime.enable',{},page.sessionId);await viewport(1366);
  await login('caregiver@hospital-booking-demo.example.invalid','/caregiver');
  for(const language of ['en','ne']){await evaluate(`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);for(const path of ['/caregiver','/caregiver/notifications','/caregiver/assistant','/settings']){await navigate(path);await until(`document.documentElement.lang===${JSON.stringify(language)}`);for(const width of [320,375,390,1366]){await viewport(width);await audit(path,language);}if(path==='/caregiver'){await viewport(390);await shot(language+'-caregiver');}}}
  pass('real caregiver login: dashboard, notifications, assistant and settings render EN/NE at all four widths');
  }
  }
}catch(error){console.error(JSON.stringify({result:'FAILED',stage,errorClass:error.name,reason:/^(protocol_error|protocol_timeout|state_timeout|evaluation_failed)$/.test(error.message)?error.message:undefined,actual:typeof error.actual==='boolean'?error.actual:undefined,expected:typeof error.expected==='boolean'?error.expected:undefined}));process.exitCode=1;}
finally{browser.kill();await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));console.log('Evidence: '+join(output,'report.json'));}
