// Read-only real TEST Auth: layout moves, photos, fees and contact labels.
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
const base='http://127.0.0.1:3001', password=(await readFile('.env.hospital-test-accounts.local','utf8')).match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)[1].trim();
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
  await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
  await login('patient@hospital-booking-demo.example.invalid','/patient');
  for(const language of ['en','ne']){
    await evaluate(`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);
    for(const path of ['/patient','/patient/appointments','/settings','/settings/medication-history']){
      stage=path;await navigate(path);await until(`document.documentElement.lang===${JSON.stringify(language)}`);
      for(const width of [320,390,1366]){await viewport(width);assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false); }
      if(path==='/patient'){assert.equal(await evaluate('Boolean(document.querySelector("#today-schedule"))'),false);assert.equal(await evaluate('Boolean(document.querySelector("#appointments"))'),true);}
      if(path==='/patient/appointments'){assert.equal(await evaluate('document.querySelector("main").textContent.includes('+JSON.stringify(en.bookingOtherDoctor)+')'),false);assert.ok(await evaluate('document.querySelectorAll("img[src*=reference]").length>=2'));}
      if(path==='/patient/appointments'){
        await until(`[...document.querySelectorAll('img[src*=reference]')].filter(img=>img.getClientRects().length).every(img=>img.complete&&img.naturalWidth>0)`);
        await shot(language+'-hospital-photos');
        await evaluate(`document.querySelector('.hb-hospital-card').click()`);await click(language==='en'?en.continue:ne.continue);
        await until(`document.querySelector('.hb-department')`);await evaluate(`document.querySelector('.hb-department').click()`);await click(language==='en'?en.continue:ne.continue);
        await until(`document.querySelector('[data-fee-estimate]')`);
        assert.equal(await evaluate(`document.querySelector('main').textContent.includes(${JSON.stringify(language==='en'?'Phone':'फोन')})`),true);
        assert.equal(await evaluate(`document.querySelector('main').textContent.includes(${JSON.stringify(language==='en'?'Email':'इमेल')})`),true);
        await viewport(390);assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
        await shot(language+'-doctor-fee-contact');
      }
      await shot(language+path.replaceAll('/','-'));
    }
    pass(language+' real patient home/appointments/settings/history at 320/390/1366 without page overflow');
  }
}catch(error){console.error(JSON.stringify({result:'FAILED',stage,errorClass:error.name,reason:error.message==='state_timeout'?error.message:undefined}));process.exitCode=1;}
finally{browser.kill();await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));console.log('Evidence: '+join(output,'report.json'));}
