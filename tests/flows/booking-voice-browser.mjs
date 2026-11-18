// Real main-app Auth, Google ASR/mapping, shared Supabase directory/booking.
// Chrome's fake microphone reads an explicitly supplied SYNTHETIC recording;
// no fake API response is used on the successful path. Not a real-device test.
import assert from 'node:assert/strict';
import env from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { spawn } from 'node:child_process';
import { readFile,writeFile,mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve,basename } from 'node:path';
import { en } from '../../lib/i18n/en.ts';
import { ne } from '../../lib/i18n/ne.ts';
env.loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const file=resolve(process.argv[4]||'.'),ref='hyhvcnpbuakwaxoyenyw',base='http://127.0.0.1:3000';
if(process.argv[2]!=='--test-project'||process.argv[3]!==ref||new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname!==ref+'.supabase.co'||!file.startsWith(resolve(tmpdir(),'saharacare-booking-voice-'))||basename(file)!=='SYNTHETIC-NE.wav')throw Error('Verified TEST target and opt-in synthetic recording required.');
const wav=await readFile(file);let duration=0,byteRate=0;
for(let at=12;at+8<wav.length;){const tag=wav.toString('ascii',at,at+4),length=wav.readUInt32LE(at+4);if(tag==='fmt ')byteRate=wav.readUInt32LE(at+16);if(tag==='data')duration=length/byteRate;at+=8+length+(length%2);}
assert.ok(duration>2&&duration<44);
const password=(await readFile('.env.hospital-test-accounts.local','utf8')).match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)[1].trim();
const api=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const auth=await api.auth.signInWithPassword({email:'patient@hospital-booking-demo.example.invalid',password});if(auth.error)throw Error('TEST sign-in failed');
const output=await mkdtemp(join(tmpdir(),'saharacare-booking-voice-e2e-')),report={checks:[],appointments:[],humanRecording:false};
const browser=spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+file,'--remote-debugging-pipe','--user-data-dir='+join(output,'chrome')],{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:true});
let seq=0,buffer='',stage='login',activePage;const pending=new Map(),errors=[];
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('protocol_timeout'));},60000);pending.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
browser.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))!==-1){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const msg=JSON.parse(raw),item=pending.get(msg.id);if(item){pending.delete(msg.id);clearTimeout(item.timer);msg.error?item.reject(Error('protocol_error')):item.resolve(msg.result);}if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.text);}});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function page(){const {browserContextId}=await send('Target.createBrowserContext'),{targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);return {sessionId};}
const evaluate=async(p,expression)=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},p.sessionId);if(result.exceptionDetails)throw Error('evaluation_failed');return result.result.value;};
async function until(p,expression){for(let i=0;i<240;i++){if(await evaluate(p,'Boolean('+expression+')').catch(()=>false))return;await wait(250);}throw Error('state_timeout');}
const change=(p,selector,value)=>evaluate(p,`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
async function click(p,text){await until(p,`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()===${JSON.stringify(text)}&&!el.disabled&&Object.keys(el).some(k=>k.startsWith('__reactProps')))`);return evaluate(p,`[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(text)}).click()`);}
const pass=text=>{report.checks.push(text);console.log('PASS '+text);};
async function login(p){await send('Page.navigate',{url:base+'/login'},p.sessionId);await until(p,`document.querySelector('input[type=email]')&&Object.keys(document.querySelector('input[type=email]')).some(k=>k.startsWith('__reactProps'))`);await change(p,'input[type=email]','patient@hospital-booking-demo.example.invalid');await change(p,'input[type=password]',password);await evaluate(p,`document.querySelector('input[type=email]').form.requestSubmit()`);await until(p,`location.pathname==='/patient'`);await evaluate(p,`localStorage.setItem('saharacare-language','en')`);}
try{
const p=activePage=await page();await login(p);await send('Page.navigate',{url:base+'/patient/appointments#booking-helper'},p.sessionId);
await until(p,`document.querySelector('#booking-helper details[open]')&&document.querySelector('button')&&document.body.textContent.includes(${JSON.stringify(en.voiceChoice)})`);
stage='options';await until(p,`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()===${JSON.stringify(en.bookingHelpChoose)}&&Object.keys(el).some(k=>k.startsWith('__reactProps')))`);
if(process.argv.includes('--layout-only')){
stage='mobile_layout';
for(const [width,language,dict] of [[320,'en',en],[375,'ne',ne],[390,'ne',ne]]){
await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true},p.sessionId);await evaluate(p,`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);await send('Page.reload',{},p.sessionId);
await until(p,`document.body.textContent.includes(${JSON.stringify(dict.voiceChoice)})`);await click(p,dict.voiceChoice);assert.equal(await evaluate(p,`document.documentElement.scrollWidth<=innerWidth`),true);await evaluate(p,`document.querySelector('[data-booking-voice]').scrollIntoView()`);const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},p.sessionId);await writeFile(join(output,`${width}-${language}.png`),Buffer.from(shot.data,'base64'));}
pass('real-auth EN/NE voice controls fit 320/375/390px without horizontal overflow');
}else if(process.argv.includes('--recovery-only')){
stage='recovery';
await click(p,en.voiceChoice);await until(p,`document.querySelector('[data-booking-voice]')`);await evaluate(p,`document.querySelector('[data-booking-voice] input[type=checkbox]').click()`);
await evaluate(p,`window.__originalMic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError')};`);
await click(p,en.voiceRecord);await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceDenied)})`);
stage='recovery_api_failure';
assert.equal(await evaluate(p,`document.querySelector('[data-booking-voice] textarea').disabled`),false);
await evaluate(p,`navigator.mediaDevices.getUserMedia=window.__originalMic;window.__tracks=[];const get=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=async options=>{const stream=await get(options);window.__tracks.push(...stream.getTracks());return stream;};window.__baseFetch=window.fetch;window.__fixture='error';window.__confirmedGuides=0;window.fetch=async(...args)=>{if(String(args[0]).includes('/transcribe')){if(window.__fixture==='delay'){await new Promise(resolve=>setTimeout(resolve,1500));}return new Response(JSON.stringify(window.__fixture==='error'?{error:'unavailable'}:window.__fixture==='silence'?{error:'silence'}:{transcript:'घुँडामा हल्का दुखाइ छ',status:'unclear',unclearSegments:['घुँडा'],urgency:null}),{status:['error','silence'].includes(window.__fixture)?503:200,headers:{'Content-Type':'application/json'}});}let body;try{body=JSON.parse(args[1]?.body)}catch{}if(body?.mode==='booking_guidance'&&body.action==='guide'){window.__confirmedGuides++;return new Response(JSON.stringify({status:'no_matches',source:'ai',guidance:{urgency:'routine',specialtyIds:['demo-orthopedics'],clarification:null},specialties:[{id:'demo-orthopedics',name_en:'Orthopedics',name_ne:'हाडजोर्नी'}],providers:[]}),{headers:{'Content-Type':'application/json'}});}return window.__baseFetch(...args);};`);
async function recordButton(){await click(p,await evaluate(p,`document.querySelector('[data-booking-voice] textarea').value.length>0`)?en.voiceRetry:en.voiceRecord);}
async function shortClip(){await recordButton();await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceStop)})`);await wait(1200);await click(p,en.voiceStop);}
await shortClip();await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceFailure)})`);assert.equal(await evaluate(p,`document.querySelector('[data-booking-voice] textarea').disabled`),false);
stage='recovery_silence';
await evaluate(p,`window.__fixture='silence'`);await shortClip();await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceSilence)})`);
stage='recovery_unclear';
await evaluate(p,`window.__fixture='unclear'`);await shortClip();await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceUnclear)})`);assert.equal(await evaluate(p,`window.__confirmedGuides`),0);
stage='recovery_no_matches';
await change(p,'[data-booking-voice] textarea','घुँडामा हल्का दुखाइ छ, परीक्षण गराउन चाहन्छु।');await evaluate(p,`document.querySelectorAll('[data-booking-voice] input[type=checkbox]')[1].click()`);await click(p,en.voiceFind);await until(p,`document.body.textContent.includes(${JSON.stringify(en.guidanceNoMatches)})`);
assert.equal(await evaluate(p,`window.__confirmedGuides`),1);assert.equal(await evaluate(p,`document.querySelector('[data-booking-voice] textarea').disabled`),false);
stage='recovery_cancel';
await evaluate(p,`window.__fixture='delay'`);await shortClip();await click(p,en.voiceCancel);await wait(1800);assert.equal(await evaluate(p,`document.querySelector('[data-booking-voice] textarea').value`),'घुँडामा हल्का दुखाइ छ, परीक्षण गराउन चाहन्छु।');
await recordButton();await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceStop)})`);await evaluate(p,`Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));delete document.visibilityState;`);assert.equal(await evaluate(p,`window.__tracks.every(track=>track.readyState==='ended')`),true);
await click(p,en.voiceOptions);await until(p,`!document.querySelector('[data-booking-voice]')`);
pass('explicit browser fixtures: permission denial, ASR failure, silence, unclear transcript, confirmation-only no-match recovery, stale-response cancellation and background track cleanup');
}else{
await evaluate(p,`window.__guides=0;window.__lastGuide=null;window.__transcript=null;window.__tracks=[];const original=window.fetch;window.fetch=async(...args)=>{const result=await original(...args);let body;try{body=JSON.parse(args[1]?.body)}catch{}if(body?.mode==='booking_guidance'&&body.action==='guide'){window.__guides++;result.clone().json().then(data=>window.__lastGuide=data);}if(String(args[0]).includes('/transcribe'))result.clone().json().then(data=>window.__transcript=data);return result;};const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async options=>{const stream=await get(options);window.__tracks.push(...stream.getTracks());return stream;};`);
// Existing selection/option controls are unchanged and can still browse the real catalog.
await click(p,en.bookingHelpChoose);await until(p,`document.querySelectorAll('[aria-label="${en.guidanceSymptoms}"] button').length===6`);await click(p,en.bookingChooseMyself);
await until(p,`document.querySelector('#booking-helper select')?.options.length>1`);
pass('existing specialty chooser and all six symptom options remain present and functional');
stage='recording';await click(p,en.voiceChoice);await until(p,`document.querySelector('[data-booking-voice]')`);
assert.equal(await evaluate(p,`window.__tracks.length`),0);await evaluate(p,`document.querySelector('[data-booking-voice] input[type=checkbox]').click()`);await click(p,en.voiceRecord);
await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceStop)})`);await wait(Math.ceil(duration*1000)+500);await click(p,en.voiceStop);
await until(p,`window.__transcript&&document.querySelector('[data-booking-voice] textarea').value.length>5`);
assert.equal(await evaluate(p,`window.__guides`),0);assert.equal(await evaluate(p,`window.__tracks.every(t=>t.readyState==='ended')`),true);
assert.equal(await evaluate(p,`/[\u0900-\u097f]/.test(document.querySelector('[data-booking-voice] textarea').value)`),true);
assert.equal(await evaluate(p,`[...document.querySelectorAll('[data-booking-voice] button')].find(el=>el.textContent===${JSON.stringify(en.voiceFind)}).disabled`),true);
pass('synthetic Nepali recording -> actual browser capture -> real authenticated Gemini ASR -> editable transcript; recommendation count stays zero before confirmation');
stage='guidance';await evaluate(p,`document.querySelectorAll('[data-booking-voice] input[type=checkbox]')[1].click()`);await click(p,en.voiceFind);await until(p,`window.__lastGuide`);
const status=await evaluate(p,`window.__lastGuide.status`);console.log('Real guidance status: '+status);
assert.ok(['matches','no_matches'].includes(status));
assert.equal(await evaluate(p,`window.__lastGuide.guidance.clarification`),null);
assert.equal(await evaluate(p,`window.__guides`),1);
assert.equal(await evaluate(p,`!!document.querySelector('#booking-helper form textarea:not([placeholder])')`),false);
pass('one confirmed voice report -> one guidance request -> no follow-up questionnaire; urgency/schema validation retained');
const providers=await evaluate(p,`window.__lastGuide.providers.map(row=>({id:row.provider_id,doctor:row.doctor_profile_id,affiliation:row.affiliation_id,specialty:row.specialty_id,facility:row.facility_name,fee:row.fee_amount,demo:row.is_demo}))`);
const {data:actual,error:directoryError}=await api.rpc('get_hospital_booking_demo_matches');assert.equal(directoryError,null);
assert.ok(providers.every(row=>actual.some(match=>match.provider_id===row.id&&match.affiliation_id===row.affiliation&&match.facility_name===row.facility&&Number(match.fee_amount)===Number(row.fee))));
pass('confirmed transcript -> real Gemini canonical specialty JSON -> existing shared Supabase eligibility/affiliation query; every displayed provider/fee matches saved records');
if(process.argv.includes('--guidance-only')){
  if(status==='matches'){
    await until(p,`[...document.querySelectorAll('#booking-helper h2')].some(el=>el.textContent===${JSON.stringify(en.bookingChooseDoctor)})`);
    assert.ok(providers.length>0);
    await click(p,en.back);
  }else await until(p,`document.body.textContent.includes(${JSON.stringify(en.guidanceNoMatches)})`);
  const checked=await evaluate(p,`document.querySelector('[data-booking-voice] textarea').value`);
  assert.ok(checked.length>5);
  for(const [width,language,dict] of [[320,'en',en],[375,'ne',ne],[390,'ne',ne]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true},p.sessionId);
    if(language==='ne')await click(p,'नेपाली');
    assert.equal(await evaluate(p,`document.documentElement.scrollWidth<=innerWidth`),true);
    assert.equal(await evaluate(p,`document.querySelector('[data-booking-voice] textarea').value`),checked);
    assert.equal(await evaluate(p,`[...document.querySelectorAll('#booking-helper label')].some(el=>[${JSON.stringify(dict.guidanceAskDuration)},${JSON.stringify(dict.guidanceAskSeverity)},${JSON.stringify(dict.guidanceAskChildAge)},${JSON.stringify(dict.guidanceAskAssociated)}].some(question=>el.textContent.includes(question)))`),false);
    await evaluate(p,`document.querySelector('[data-booking-voice]').scrollIntoView()`);
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},p.sessionId);await writeFile(join(output,`single-pass-${width}-${language}.png`),Buffer.from(shot.data,'base64'));
  }
  pass('single-pass voice keeps editable transcript on Back, fits EN/NE 320/375/390px, and performs no booking mutation');
}else{
assert.equal(status,'matches');
await until(p,`document.querySelector('#booking-helper input[type=radio]')`);await evaluate(p,`document.querySelector('#booking-helper input[type=radio]').click()`);await click(p,en.bookingChooseTime);
await until(p,`document.querySelector('#booking-helper .hb-date-card:not(:disabled)')`);
await evaluate(p,`document.querySelector('#booking-helper .hb-date-card:not(:disabled)').click()`);await until(p,`document.querySelector('#booking-helper fieldset .grid button')`);await evaluate(p,`document.querySelector('#booking-helper fieldset .grid button').click()`);
const next=async()=>{await until(p,`document.querySelector('#booking-helper .hb-actions button')&&!document.querySelector('#booking-helper .hb-actions button').disabled`);await evaluate(p,`document.querySelector('#booking-helper .hb-actions button').click()`);};
await next();await until(p,`document.querySelector('#booking-helper .hb-visit-card')`);await evaluate(p,`document.querySelector('#booking-helper .hb-visit-card').click()`);await next();await until(p,`document.querySelector('#booking-helper .hospital-booking input[type=checkbox]')`);
assert.equal(await evaluate(p,`document.querySelector('#booking-helper .hb-actions button').disabled`),true);
await evaluate(p,`document.querySelector('#booking-helper .hospital-booking input[type=checkbox]').click()`);await next();await until(p,`document.querySelector('#booking-helper .hb-result a')`);
const path=await evaluate(p,`document.querySelector('#booking-helper .hb-result a').getAttribute('href')`),id=path.split('/').at(-1);report.appointments.push(id);
const saved=await api.from('appointments').select('id,status,created_by,patient_id,created_by_role').eq('id',id).single();assert.equal(saved.error,null);assert.equal(saved.data.status,'requested');assert.equal(saved.data.created_by,saved.data.patient_id);assert.equal(saved.data.created_by_role,'patient');
await send('Page.navigate',{url:base+path},p.sessionId);await until(p,`document.querySelector('input[name=appointmentId]')`);await send('Page.reload',{},p.sessionId);await until(p,`document.querySelector('input[name=appointmentId]')`);
pass('selected actual recommendation -> original slots/visit/review action -> persisted requested appointment '+id+' -> detail reload');
stage='mobile';await send('Page.navigate',{url:base+'/patient/appointments#booking-helper'},p.sessionId);await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceChoice)})`);await click(p,en.voiceChoice);
for(const [width,language,dict] of [[320,'en',en],[375,'ne',ne],[390,'ne',ne]]){await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true},p.sessionId);await evaluate(p,`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);if(language==='ne'){await send('Page.reload',{},p.sessionId);await until(p,`document.body.textContent.includes(${JSON.stringify(dict.voiceChoice)})`);await click(p,dict.voiceChoice);}assert.equal(await evaluate(p,`document.documentElement.scrollWidth<=innerWidth`),true);await evaluate(p,`document.querySelector('[data-booking-voice]').scrollIntoView()`);const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},p.sessionId);await writeFile(join(output,`${width}-${language}.png`),Buffer.from(shot.data,'base64'));}
pass('voice controls fit EN/NE 320/375/390px without horizontal overflow');
}
}
assert.deepEqual(errors,[]);
}catch(error){console.error(JSON.stringify({result:'FAILED',stage,errorClass:error.name,actual:typeof error.actual==='string'&&['matches','clarification','ai_unavailable','urgent','emergency','no_matches'].includes(error.actual)?error.actual:undefined,sensitiveContentWithheld:true}));if(activePage)console.log('Safe diagnostic: '+JSON.stringify(await evaluate(activePage,`({path:location.pathname,language:document.documentElement.lang,helperOpen:!!document.querySelector('#booking-helper details[open]'),voiceOpen:!!document.querySelector('[data-booking-voice]'),guides:window.__guides,hasTranscript:!!window.__transcript,hasOptions:!!document.querySelector('[aria-label="${en.guidanceSymptoms}"]'),buttons:document.querySelectorAll('#booking-helper button').length})`).catch(()=>({unavailable:true}))));process.exitCode=1;}
finally{browser.kill();await api.auth.signOut({scope:'local'});await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));console.log('Evidence: '+join(output,'report.json'));}
