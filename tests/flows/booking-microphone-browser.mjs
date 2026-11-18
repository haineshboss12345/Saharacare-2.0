// Real Next navigation and browser permission behavior, using real TEST Auth.
// A synthetic microphone device is provided, but permission is NOT auto-granted.
// No audio/transcript is uploaded or persisted; this test stops before ASR.
import assert from 'node:assert/strict';
import env from '@next/env';
import { spawn } from 'node:child_process';
import { mkdtemp,readFile,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { en } from '../../lib/i18n/en.ts';
env.loadEnvConfig(process.cwd(),true,{info(){},error(){}});
if(process.argv[2]!=='--test-project'||process.argv[3]!=='hyhvcnpbuakwaxoyenyw'||new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname!=='hyhvcnpbuakwaxoyenyw.supabase.co')throw Error('Verified TEST project required.');
const base=process.env.SAHARACARE_TEST_APP_URL||'http://127.0.0.1:3000';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local app only');
const password=(await readFile('.env.hospital-test-accounts.local','utf8')).match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)[1].trim();
const output=await mkdtemp(join(tmpdir(),'saharacare-microphone-'));
const browser=spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--use-fake-device-for-media-stream','--remote-debugging-pipe','--user-data-dir='+join(output,'chrome')],{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:true});
let seq=0,buffer='',stage='login',activePage;const pending=new Map(),report={checks:[]};
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('protocol_timeout'));},60000);pending.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
browser.stdio[4].on('data',chunk=>{buffer+=chunk;let at;while((at=buffer.indexOf('\0'))!==-1){const raw=buffer.slice(0,at);buffer=buffer.slice(at+1);if(!raw)continue;const msg=JSON.parse(raw),item=pending.get(msg.id);if(item){pending.delete(msg.id);clearTimeout(item.timer);msg.error?item.reject(Error('protocol_error')):item.resolve(msg.result);}}});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const evaluate=async(p,expression)=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},p.sessionId);if(result.exceptionDetails)throw Error('evaluation_failed');return result.result.value;};
async function until(p,expression){for(let i=0;i<240;i++){if(await evaluate(p,'Boolean('+expression+')').catch(()=>false))return;await wait(250);}throw Error('state_timeout');}
async function change(p,selector,value){await evaluate(p,`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);}
async function click(p,label){await until(p,`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()===${JSON.stringify(label)}&&!el.disabled&&Object.keys(el).some(k=>k.startsWith('__reactProps')))`);await evaluate(p,`[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)}).click()`);}
const policy=p=>evaluate(p,`({secure:window.isSecureContext,microphone:(document.permissionsPolicy||document.featurePolicy)?.allowsFeature('microphone'),sameDocument:window.__micDocument==='dashboard'})`);
try{
const {browserContextId}=await send('Target.createBrowserContext'),{targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}),p={sessionId};
await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
activePage=p;
await send('Page.navigate',{url:base+'/login'},sessionId);await until(p,`document.querySelector('input[type=email]')&&Object.keys(document.querySelector('input[type=email]')).some(k=>k.startsWith('__reactProps'))`);
stage='sign_in';await change(p,'input[type=email]','patient@hospital-booking-demo.example.invalid');await change(p,'input[type=password]',password);await evaluate(p,`document.querySelector('input[type=email]').form.requestSubmit()`);await until(p,`location.pathname==='/patient'`);
stage='dashboard_navigation';
await evaluate(p,`localStorage.setItem('saharacare-language','en')`);await send('Page.navigate',{url:base+'/patient'},sessionId);
await until(p,`document.querySelector('a[href="/patient/appointments"]')&&Object.keys(document.querySelector('a[href="/patient/appointments"]')).some(k=>k.startsWith('__reactProps'))`);
await evaluate(p,`window.__micDocument='dashboard'`);report.dashboard=await policy(p);
await evaluate(p,`document.querySelector('a[href="/patient/appointments"]').click()`);await until(p,`location.pathname==='/patient/appointments'&&document.querySelector('.hb-hospital-card')`);
report.afterClientNavigation=await policy(p);assert.equal(report.afterClientNavigation.sameDocument,true);
stage='permission';await evaluate(p,`location.hash='booking-helper'`);await until(p,`document.querySelector('#booking-helper details[open]')`);await click(p,en.voiceChoice);await evaluate(p,`document.querySelector('[data-booking-voice] input[type=checkbox]').click()`);
await evaluate(p,`window.__micCalls=0;window.__micError=null;window.__tracks=[];const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async(...args)=>{window.__micCalls++;try{const stream=await get(...args);window.__tracks.push(...stream.getTracks());return stream;}catch(error){window.__micError=error.name;throw error;}};`);
if(process.argv.includes('--expect-blocked')){
  assert.equal(report.dashboard.microphone,false);assert.equal(report.afterClientNavigation.microphone,false);
  await click(p,en.voiceRecord);await until(p,`window.__micError`);report.error=await evaluate(p,`window.__micError`);assert.equal(report.error,'NotAllowedError');
  await send('Page.reload',{},sessionId);await until(p,`document.querySelector('.hb-header')`);report.afterReload=await policy(p);assert.equal(report.afterReload.microphone,true);
  console.log('REPRODUCED: dashboard policy survives client navigation; Start calls getUserMedia -> NotAllowedError without a prompt; hard reload permits it.');
}else{
  assert.equal(report.dashboard.microphone,true);assert.equal(report.afterClientNavigation.microphone,true);
  const state=()=>evaluate(p,`navigator.permissions.query({name:'microphone'}).then(permission=>permission.state)`);
  assert.equal(await state(),'prompt');assert.equal(await evaluate(p,`window.__micCalls`),0);
  // A denied site permission cannot be programmatically overridden. Check the
  // real UI classification, then reset to ask and verify the user-click path.
  await send('Browser.setPermission',{permission:{name:'microphone'},setting:'denied',origin:base,browserContextId});
  await click(p,en.voiceRecord);await until(p,`window.__micError==='NotAllowedError'`);
  await until(p,`document.querySelector('[data-booking-voice] [role=alert]')?.textContent.includes(${JSON.stringify(en.voiceDenied)})`);
  assert.equal(await evaluate(p,`[...document.querySelectorAll('[data-booking-voice] button')].some(el=>el.textContent===${JSON.stringify(en.voiceReload)})`),true);
  report.deniedState=await state();assert.equal(report.deniedState,'denied');
  await send('Browser.setPermission',{permission:{name:'microphone'},setting:'prompt',origin:base,browserContextId});
  await click(p,en.voiceRecord);await until(p,`window.__micCalls===2`);assert.equal(await state(),'prompt');
  report.requestedState=await state();
  // Complete the browser-level request in automation, not an app permission bypass.
  await send('Browser.setPermission',{permission:{name:'microphone'},setting:'granted',origin:base,browserContextId});
  // Chromium may require a fresh click after its headless prompt is dismissed.
  await wait(500);
  if(!await evaluate(p,`window.__tracks.some(track=>track.readyState==='live')`)){
    const canClick=await evaluate(p,`[...document.querySelectorAll('[data-booking-voice] button')].some(el=>el.textContent===${JSON.stringify(en.voiceRecord)}&&!el.disabled)`);
    if(canClick)await click(p,en.voiceRecord);
  }
  await until(p,`window.__tracks.some(track=>track.readyState==='live')`);await until(p,`document.body.textContent.includes(${JSON.stringify(en.voiceStop)})`);
  report.recordingState=await state();assert.equal(report.recordingState,'granted');
  await click(p,en.voiceCancel);assert.equal(await evaluate(p,`window.__tracks.every(track=>track.readyState==='ended')`),true);
  report.checks.push('real client navigation retains mic eligibility; getUserMedia only after user click; denied/reset/granted states; recording/cancel releases device');
  console.log('PASS '+report.checks[0]);
}
}catch(error){console.error(JSON.stringify({stage,errorClass:error.name,actual:typeof error.actual==='boolean'||typeof error.actual==='string'?error.actual:undefined,expected:typeof error.expected==='boolean'||typeof error.expected==='string'?error.expected:undefined}));if(activePage)console.log(JSON.stringify(await evaluate(activePage,`({path:location.pathname,loginFields:!!document.querySelector('input[type=email]'),appointments:!!document.querySelector('.hb-header'),policy:(document.permissionsPolicy||document.featurePolicy)?.allowsFeature('microphone')})`).catch(()=>({unavailable:true}))));process.exitCode=1;}
finally{browser.kill();await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));console.log('Safe permission evidence: '+join(output,'report.json'));}
