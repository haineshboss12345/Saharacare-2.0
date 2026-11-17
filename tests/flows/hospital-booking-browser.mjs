import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const base = 'http://127.0.0.1:4176';
const screenshots = await mkdtemp(join(tmpdir(), 'saharacare-reference-booking-qa-'));
const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-pipe',`--user-data-dir=${screenshots}`], { stdio:['ignore','ignore','pipe','pipe','pipe'], windowsHide:true });
let id=0, buffer=''; const pending=new Map(); const errors=[];
browser.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))!==-1){const part=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!part)continue;const data=JSON.parse(part);if(data.id&&pending.has(data.id)){const task=pending.get(data.id);pending.delete(data.id);data.error?task.reject(Error(JSON.stringify(data.error))):task.resolve(data.result);}if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.text);}});
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const messageId=++id;pending.set(messageId,{resolve,reject});browser.stdio[3].write(JSON.stringify({id:messageId,method,params,...(sessionId?{sessionId}:{})})+'\0');});
const {targetId}=await send('Target.createTarget',{url:'about:blank'});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
const evaluate=async expression=>{const response=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);if(response.exceptionDetails)throw Error(response.exceptionDetails.exception?.description||response.exceptionDetails.text);return response.result.value;};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async expression=>{for(let attempt=0;attempt<80;attempt++){if(await evaluate(`Boolean(${expression})`))return;await delay(80);}throw Error('Timed out: '+expression);};
const state=()=>fetch(base+'/fixture-state').then(r=>r.json());
const next=async()=>{await until(`document.querySelector('.hb-actions button:not(:disabled)')`);await evaluate(`document.querySelector('.hb-actions button').click()`);await delay(30);};
const back=async()=>{await evaluate(`document.querySelector('.hb-back').click()`);await delay(40);};
const change=(selector,value)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const checkStep=number=>until(`document.querySelector('.hb-header p')?.textContent.includes('${number}')`);
async function visual(name,capture=false) {
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,`${name}: horizontal overflow`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.hospital-booking button,.hospital-booking input:not([type=hidden]):not([type=checkbox]),.hb-back')].filter(e=>e.checkVisibility()&&e.getBoundingClientRect().height<44).map(e=>({tag:e.tagName,height:e.getBoundingClientRect().height}))`),[],`${name}: touch targets`);
  if(capture){await evaluate(`document.querySelector('.hospital-booking').scrollIntoView({block:'start',behavior:'instant'});window.scrollBy({top:-76,behavior:'instant'});document.fonts.ready`);await delay(60);const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sessionId);await writeFile(join(screenshots,name+'.png'),Buffer.from(shot.data,'base64'));}
}
async function open(width,language='en',extra='') {
  await send('Emulation.setDeviceMetricsOverride',{width,height:width>=1024?960:880,deviceScaleFactor:1,mobile:width<1024},sessionId);
  await send('Page.navigate',{url:base+'/patient/appointments?lang='+language+'&size=extra'+extra},sessionId);
  await until(`document.querySelectorAll('.hb-hospital-card').length===2`);
}
async function reachReview(index=0) {
  await evaluate(`document.querySelectorAll('.hb-hospital-card')[${index}].click()`);await next();await checkStep(2);
  await evaluate(`document.querySelector('.hb-department').click()`);await next();await checkStep(3);
  await evaluate(`document.querySelector('.hb-doctor-card').click()`);await next();await checkStep(4);
  await until(`document.querySelector('.hb-date-card:not(:disabled)')`);await evaluate(`document.querySelector('.hb-date-card:not(:disabled)').click()`);
  await until(`document.querySelector('fieldset .grid button')`);await evaluate(`document.querySelector('fieldset .grid button').click()`);await next();await checkStep(5);
  await evaluate(`document.querySelector('.hb-visit-card').click()`);await next();await checkStep(6);
}
try {
  let runs=0;
  for(const language of ['en','ne'])for(const width of [320,375,390,1280]) {
    await fetch(base+'/fixture-reset');await open(width,language);
    const capture=width===390;
    await visual(`${language}-${width}-hospitals`,capture);
    await change('.hb-search input','not-a-hospital');await until(`document.querySelectorAll('.hb-hospital-card').length===0`);await change('.hb-search input','');await until(`document.querySelectorAll('.hb-hospital-card').length===2`);
    const index=width===375?1:0;
    await evaluate(`document.querySelectorAll('.hb-hospital-card')[${index}].click()`);await checkStep(1);assert.equal((await state()).appointments.length,0);
    await next();await checkStep(2);assert.equal(await evaluate(`document.querySelectorAll('.hb-department').length`),1);await visual(`${language}-${width}-departments`,capture);
    await evaluate(`document.querySelector('.hb-department').click()`);await next();await checkStep(3);
    assert.equal(await evaluate(`document.querySelectorAll('.hb-doctor-card').length`),1);
    await change('.hb-search input','no-doctor');await until(`!document.querySelector('.hb-doctor-card')`);await change('.hb-search input','');await until(`document.querySelector('.hb-doctor-card')`);
    await evaluate(`document.querySelector('.hb-doctor-card').click()`);await visual(`${language}-${width}-doctors`,capture);
    await back();await checkStep(2);assert.equal(await evaluate(`document.querySelector('.hb-department').getAttribute('aria-pressed')`),'true');await next();await checkStep(3);
    assert.equal(await evaluate(`document.querySelector('.hb-doctor-card').getAttribute('aria-pressed')`),'true');await next();await checkStep(4);
    await until(`document.querySelector('.hb-date-card:not(:disabled)')`);await evaluate(`document.querySelector('.hb-date-card:not(:disabled)').click()`);
    await until(`document.querySelector('fieldset .grid button')`);await evaluate(`document.querySelector('fieldset .grid button').click()`);await visual(`${language}-${width}-time`,capture);
    const chosen=await evaluate(`document.querySelector('input[name=startsAt]').value`);await next();await checkStep(5);await visual(`${language}-${width}-visit`,capture);
    assert.equal(await evaluate(`document.querySelector('.hb-actions button').disabled`),true);
    await evaluate(`document.querySelectorAll('.hb-visit-card')[1].click()`);await checkStep(5);await next();await checkStep(6);
    assert.equal(await evaluate(`document.querySelector('.hb-actions button').disabled`),true);assert.equal((await state()).appointments.length,0);
    await back();await checkStep(5);assert.equal(await evaluate(`document.querySelectorAll('.hb-visit-card')[1].getAttribute('aria-pressed')`),'true');await back();await checkStep(4);
    await until(`document.querySelector('fieldset .grid button[aria-pressed=true]')`);assert.equal(await evaluate(`document.querySelector('input[name=startsAt]').value`),chosen);
    await next();await checkStep(5);await next();await checkStep(6);await visual(`${language}-${width}-review`,capture);
    await evaluate(`document.querySelector('.hospital-booking input[type=checkbox]').click()`);await until(`!document.querySelector('.hb-actions button').disabled`);
    await evaluate(`window.bookingForm=[...new FormData(document.querySelector('.hb-body')).entries()];document.querySelector('.hb-body').requestSubmit();document.querySelector('.hb-body').requestSubmit()`);
    await until(`document.querySelector('.hb-result')`);await visual(`${language}-${width}-result`,capture);
    const saved=(await state()).appointments;assert.equal(saved.length,1);assert.equal(saved[0].status,'requested');assert.equal(saved[0].booked_fee_amount,index?600:800);assert.ok(saved[0].note.includes('Returning patient'));
    const replay=await evaluate(`fetch('/fixture-actions/bookAppointmentAction',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{status:'idle',message:''},window.bookingForm])}).then(r=>r.json())`);
    assert.equal(replay.appointmentId,saved[0].id);assert.equal((await state()).appointments.length,1);
    await evaluate(`document.querySelector('.hb-result a').click()`);await until(`location.pathname.endsWith('${saved[0].id}') && document.querySelector('input[name=appointmentId]')`);
    await send('Page.reload',{},sessionId);await until(`document.querySelector('input[name=appointmentId]')`);assert.equal((await state()).appointments[0].id,saved[0].id);
    console.log(`PASS ${language} ${width}px: full flow, searches, Back/selection preservation, explicit review, persisted ${index?'skin':'bone'} booking, double submit/replay, detail reload, 44px controls, no overflow`);runs++;
  }
  await fetch(base+'/fixture-reset');await open(390);await reachReview();
  const chosen=await evaluate(`document.querySelector('input[name=startsAt]').value`);
  await fetch(base+'/fixture-conflict?start='+encodeURIComponent(chosen));
  await evaluate(`document.querySelector('.hospital-booking input[type=checkbox]').click()`);await next();await until(`document.querySelector('.hospital-booking [role=alert]')`);await checkStep(4);
  await until(`document.querySelector('fieldset .grid button')`);assert.equal(await evaluate(`document.querySelector('input[name=startsAt]').value`),'');
  assert.equal((await state()).appointments.length,0);await visual('en-conflict',true);console.log('PASS concurrent-state conflict: refused save, returned to time, cleared stale slot, refreshed availability (sequential fixture simulation)');
  await fetch(base+'/fixture-reset');await open(390);await reachReview();await fetch(base+'/fixture-fee-change');
  await evaluate(`document.querySelector('.hospital-booking input[type=checkbox]').click()`);await next();await until(`document.querySelector('.hospital-booking [role=alert]')`);await checkStep(4);assert.equal((await state()).appointments.length,0);console.log('PASS stale fee: rejected old quote, no booking, current dates refreshed');
  await fetch(base+'/fixture-reset');await open(390);await reachReview();await back();await back();await back();await back();await back();await checkStep(1);
  await evaluate(`document.querySelectorAll('.hb-hospital-card')[1].click()`);await next();await checkStep(2);assert.equal(await evaluate(`document.querySelector('.hb-department').getAttribute('aria-pressed')`),'false');assert.equal(await evaluate(`document.querySelector('input[name=startsAt]').value`),'');console.log('PASS hospital change clears specialty, doctor, time and visit selections');
  await send('Page.navigate',{url:base+'/patient/appointments?lang=en&entry=provider'},sessionId);await until(`document.querySelector('.hb-header p')?.textContent.includes('4')`);assert.equal(await evaluate(`document.querySelectorAll('.hb-hospital-card').length`),0);console.log('PASS eligible provider entry starts at dates without repeating hospital/department/doctor');
  await fetch(base+'/fixture-slots-down');await send('Page.reload',{},sessionId);await until(`document.querySelector('.hospital-booking [role=alert]')`);
  await fetch(base+'/fixture-slots-up');await evaluate(`document.querySelector('.hospital-booking [role=alert] button').click()`);await until(`document.querySelector('.hb-date-card:not(:disabled)')`);
  const today=await evaluate(`document.querySelector('#hospital-booking-week').value`);
  const emptyDate=new Date(Date.parse(today+'T12:00:00+05:45')+21*86400000).toISOString().slice(0,10);
  await change('#hospital-booking-week',emptyDate);await until(`document.querySelectorAll('.hb-date-card:disabled').length===7`);assert.equal(await evaluate(`document.querySelector('.hb-actions button').disabled`),true);await visual('en-empty-calendar',true);
  console.log('PASS availability outage -> retry recovery; empty future week prevents progression');
  assert.deepEqual(errors,[]);console.log(`Completed ${runs} responsive EN/NE flows. Screenshots: ${screenshots}`);
} finally { browser.kill(); }
