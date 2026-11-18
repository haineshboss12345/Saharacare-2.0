// REAL Auth + Next pages/actions + hosted Postgres/Storage, explicitly TEST only.
// Never log passwords, JWTs, service keys, medical content or complete responses.
import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { en } from '../../lib/i18n/en.ts';
import { ne } from '../../lib/i18n/ne.ts';

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = process.argv[3], base = process.env.SAHARACARE_TEST_APP_URL || 'http://localhost:3000';
if (process.argv[2] !== '--test-project' || ref !== 'hyhvcnpbuakwaxoyenyw'
  || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname !== `${ref}.supabase.co`
  || !['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Explicit verified TEST project and local app required.');
const password = (await readFile('.env.hospital-test-accounts.local', 'utf8')).match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)?.[1].trim();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const must = (result, stage) => { if (result.error) throw Error(`${stage}:${result.error.code || result.status || 'request_failed'}`); return result.data; };
const accounts = {}, report = { project: ref, app: base, runId: randomUUID(), checks: [], appointments: [] };
const output = await mkdtemp(join(tmpdir(), 'saharacare-real-hospital-'));
const pass = name => { report.checks.push(name); console.log('PASS ' + name); };
const date = offset => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu', year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date(Date.now()+offset*86400000));
let browser, stage = 'auth', activePage, diagnose;
try {
  for (const name of ['patient','orthopedist','dermatologist','other_patient','caregiver','other_caregiver','other_doctor']) {
    const session = client(), email = `${name}@hospital-booking-demo.example.invalid`;
    const auth = must(await session.auth.signInWithPassword({ email, password }), 'sign_in');
    const user = must(await session.auth.getUser(), 'verified_user').user;
    assert.equal(auth.user.id, user.id);
    assert.equal(user.app_metadata.saharacare_demo, 'local-hospital-booking-v1');
    accounts[name] = { session, id: user.id, email };
  }
  const patient = accounts.patient, other = accounts.other_patient;
  assert.equal(must(await patient.session.from('profiles').select('demo_mode_enabled').eq('id',patient.id).single(),'normal_patient').demo_mode_enabled,false);
  const matches = must(await patient.session.rpc('get_hospital_booking_demo_matches'), 'sample_catalog');
  assert.equal(matches.length, 2); assert.ok(matches.every(row => row.is_demo && !row.is_sponsored));
  assert.deepEqual(matches.map(row=>Number(row.fee_amount)).sort((a,b)=>a-b),[600,800]);
  const live = must(await patient.session.rpc('get_directory_matches', { requested_specialty_ids:null,requested_provider_type:null,requested_provider_id:null }), 'live_catalog');
  assert.ok(live.every(row => !matches.some(sample=>sample.provider_id===row.provider_id)));
  pass('seven real Auth sign-ins; normal patient reads both seeded pairs; live eligibility excludes samples');

  const argsFor = (who, match, slot, requestId = randomUUID()) => ({ appointment_patient_id: who.id, appointment_doctor_id: match.doctor_profile_id,
    appointment_starts_at: slot, appointment_facility: match.facility_name, appointment_purpose:'Regular checkup',appointment_note:null,
    booking_review:{ requestId,confirmed:true,providerId:match.provider_id,affiliationId:match.affiliation_id,specialtyId:match.specialty_id,
      facilityId:match.facility_id,providerName:match.display_name,facilityName:match.facility_name,feeAmount:Number(match.fee_amount),currency:match.currency,timeZone:'Asia/Kathmandu' } });
  const slotsFor = async (who, match, day) => must(await who.session.rpc('get_directory_booking_slots', { provider_id:match.provider_id,affiliation_id:match.affiliation_id,specialty_id:match.specialty_id,appointment_date:day,requested_patient_id:who.id }), 'slots');
  if(!process.argv.some(arg=>arg.startsWith('--manage-only=')||arg.startsWith('--cancel-check='))) {
  const quote = await slotsFor(patient,matches[0],date(4)); assert.ok(quote.slots.length);
  if(!process.argv.includes('--ui-only')) {
  stage='concurrent_slot_race';
  const conflictStart = quote.slots[0].starts_at;
  const race = await Promise.all([patient.session.rpc('book_appointment',argsFor(patient,matches[0],conflictStart)),other.session.rpc('book_appointment',argsFor(other,matches[0],conflictStart))]);
  console.log('Race response codes: '+JSON.stringify(race.map(row=>row.error?.code??'saved')));
  for(const row of race)if(row.error?.code==='42501')console.log('Permission diagnostic: '+(/^(permission denied for (?:schema|function|table) [a-z_.]+|[A-Za-z ]+[.!]?)$/i.test(row.error.message)?row.error.message:'permission_error'));
  assert.equal(race.filter(row=>!row.error).length,1);
  const winner = race.findIndex(row=>!row.error), raceId = race[winner].data.appointment_id;
  report.appointments.push(raceId); must(await [patient,other][winner].session.rpc('cancel_appointment',{target_appointment_id:raceId}),'race_cancel');
  stage='concurrent_retry';
  const retryArgs = argsFor(patient,matches[0],(await slotsFor(patient,matches[0],date(5))).slots[0].starts_at);
  const retried = await Promise.all([patient.session.rpc('book_appointment',retryArgs),patient.session.rpc('book_appointment',retryArgs)]);
  console.log('Retry response codes: '+JSON.stringify(retried.map(row=>row.error?.code??'saved')));
  assert.ok(retried.every(row=>!row.error));assert.equal(retried[0].data.appointment_id,retried[1].data.appointment_id);
  report.appointments.push(retried[0].data.appointment_id); must(await patient.session.rpc('cancel_appointment',{target_appointment_id:retried[0].data.appointment_id}),'retry_cancel');
  stage='permission_boundary';
  const wrongFee = argsFor(patient,matches[0],conflictStart);wrongFee.booking_review.feeAmount++;
  assert.ok((await patient.session.rpc('book_appointment',wrongFee)).error);
  assert.ok((await client().rpc('book_appointment',retryArgs)).error);
  const forbidden = argsFor(patient,matches[0],conflictStart);forbidden.appointment_patient_id=other.id;
  assert.ok((await patient.session.rpc('book_appointment',forbidden)).error);
  pass('independent hosted same-slot race: one save; concurrent retry: same ID; fee tamper, impersonation and anon denied');
  }
  }

  stage = 'browser';
  browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-pipe',`--user-data-dir=${join(output,'chrome')}`],{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:true});
  let seq=0,buffer='',acceptDialogs=false;const pending=new Map(),runtimeErrors=[];
  browser.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))!==-1){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const msg=JSON.parse(raw);
    if(msg.method==='Runtime.exceptionThrown')runtimeErrors.push(msg.params.exceptionDetails.text);
    if(msg.method==='Network.requestWillBeSent' && msg.params.request.method==='POST' && msg.params.request.url.startsWith(base+'/patient/appointments/')) {
      const headers=msg.params.request.headers,origin=headers.Origin??headers.origin;
      const safe={origin:origin===base||origin==='null'?origin:'other_or_missing',enhancedAction:!!(headers['Next-Action']??headers['next-action'])};
      report.actionRequests??=[];report.actionRequests.push(safe);console.log('Safe action request: '+JSON.stringify(safe));
    }
    if(msg.method==='Page.javascriptDialogOpening'&&acceptDialogs)void send('Page.handleJavaScriptDialog',{accept:true},msg.sessionId);
    const p=pending.get(msg.id);if(p){pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(Error('browser_protocol_error')):p.resolve(msg.result);}}});
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('browser_timeout:'+method));},60000);pending.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function page() { const {browserContextId}=await send('Target.createBrowserContext');const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);await send('Network.enable',{},sessionId);return {sessionId,browserContextId}; }
  const evaluate=async (p,expression)=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},p.sessionId);if(result.exceptionDetails)throw Error('browser_evaluation_failed');return result.result.value;};
  async function until(p,expression) { for(let attempt=0;attempt<220;attempt++){try{if(await evaluate(p,`Boolean(${expression})`))return;}catch{}await wait(200);}throw Error('page_state_timeout'); }
  const change=(p,selector,value)=>evaluate(p,`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(input.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  async function login(p,who,destination) { await send('Page.navigate',{url:base+'/login'},p.sessionId);await until(p,`document.querySelector('input[type=email]') && Object.keys(document.querySelector('input[type=email]')).some(key=>key.startsWith('__reactProps'))`);await change(p,'input[type=email]',who.email);await change(p,'input[type=password]',password);await evaluate(p,`document.querySelector('input[type=email]').form.requestSubmit()`);await until(p,`location.pathname===${JSON.stringify(destination)} && document.getElementById('main-content')`); }
  const p=activePage=await page();await login(p,patient,'/patient');
  diagnose=()=>evaluate(p,`({path:location.pathname,hospitals:document.querySelectorAll('.hb-hospital-card').length,departments:document.querySelectorAll('.hb-department').length,doctors:document.querySelectorAll('.hb-doctor-card').length,step:document.querySelector('.hb-header p')?.textContent,dates:document.querySelectorAll('.hb-date-card').length,hasAlerts:!!document.querySelector('[role=alert]'),hydrated:!!document.querySelector('.hb-search input')&&Object.keys(document.querySelector('.hb-search input')).some(key=>key.startsWith('__reactProps'))})`);
  assert.equal(await evaluate(p,`!!document.querySelector('a[href="/patient/appointments"]')`),true);
  assert.equal(await evaluate(p,`!!document.querySelector('a[href="/service-demo"]')`),false);
  assert.deepEqual(await evaluate(p,`[...document.querySelector('nav.fixed').querySelectorAll('a')].map(link=>link.getAttribute('href'))`),['/patient','/patient/medicines','/patient/appointments','/patient/medical-information','/patient/profile']);
  pass('real Next patient login and unchanged homepage appointment navigation; no separate-demo entry');
  const cancellationId=process.argv.find(arg=>arg.startsWith('--cancel-check='))?.split('=')[1];
  if(process.argv.includes('--production-check')) {
    stage='production_sample_exclusion';
    await send('Page.navigate',{url:base+'/patient/appointments'},p.sessionId);
    await until(p,`document.body.textContent.includes(${JSON.stringify(en.hbNoHospitals)})`);
    assert.equal(await evaluate(p,`document.querySelectorAll('.hb-hospital-card').length`),0);
    // Saved TEST appointments must remain readable; only new directory results are excluded.
    assert.equal(await evaluate(p,`document.querySelector('.hospital-booking').textContent.includes(${JSON.stringify(matches[0].display_name)})`),false);
    const helper=await evaluate(p,`fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'booking_guidance',action:'browse',specialtyId:${JSON.stringify(matches[0].specialty_id)}})}).then(response=>response.json())`);
    assert.equal(helper.providers.length,0);
    // Next's streamed notFound can retain HTTP 200; verify rendered denial, not just the transport code.
    await send('Page.navigate',{url:base+'/service-demo'},p.sessionId);
    await until(p,`document.body.textContent.includes('404')`);
    assert.equal(await evaluate(p,`!!document.querySelector('[data-demo-ready]')`),false);
    pass('real authenticated local production runtime excludes sample directory/helper results and disables the separate development sandbox');
  } else if(process.argv.includes('--layout-only')) {
    const selectedCases=process.argv.find(arg=>arg.startsWith('--layout-cases='))?.split('=')[1].split(',');
    const layouts=[[320,'en'],[375,'en'],[390,'en'],[320,'ne'],[375,'ne'],[390,'ne']].filter(([width,language])=>!selectedCases||selectedCases.includes(`${width}:${language}`));
    for(const [index,[width,language]] of layouts.entries()) {
      stage=`live_layout_${width}_${language}`;
      await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true},p.sessionId);
      await evaluate(p,`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);
      await send('Page.navigate',{url:base+'/patient/appointments'},p.sessionId);
      await until(p,`document.querySelector('.hb-search input') && document.documentElement.lang===${JSON.stringify(language)} && Object.keys(document.querySelector('.hb-search input')).some(key=>key.startsWith('__reactProps'))`);
      const snapshot=async(step)=>{
        assert.equal(await evaluate(p,`document.documentElement.scrollWidth<=innerWidth`),true);
        const dimensions=await evaluate(p,`[...document.querySelectorAll('.hospital-booking button,.hospital-booking input[type=search],.hospital-booking select')].filter(el=>el.getClientRects().length).map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height}))`);
        assert.ok(dimensions.every(rect=>rect.w>=43.5&&rect.h>=43.5));
        const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},p.sessionId);await writeFile(join(output,`booking-${width}-${language}-${step}.png`),Buffer.from(shot.data,'base64'));
      };
      const advance=async(step)=>{await until(p,`document.querySelector('.hb-actions button')&&!document.querySelector('.hb-actions button').disabled`);await evaluate(p,`document.querySelector('.hb-actions button').click()`);await until(p,`document.querySelector('.hb-header p')?.textContent.replace(/[०-९]/g,digit=>String("०१२३४५६७८९".indexOf(digit))).includes(${JSON.stringify(String(step))})`);};
      await snapshot(1);await evaluate(p,`[...document.querySelectorAll('.hb-hospital-card')].find(el=>el.textContent.includes(${JSON.stringify(matches[index%2].facility_name)})).click()`);await advance(2);
      await snapshot(2);await evaluate(p,`document.querySelector('.hb-department').click()`);await advance(3);
      await snapshot(3);await evaluate(p,`document.querySelector('.hb-doctor-card').click()`);await advance(4);
      await until(p,`document.querySelector('.hb-date-card:not(:disabled)')`);await evaluate(p,`document.querySelector('.hb-date-card:not(:disabled)').click()`);await until(p,`document.querySelector('fieldset .grid button')`);
      await snapshot(4);await evaluate(p,`document.querySelector('fieldset .grid button').click()`);await advance(5);
      await snapshot(5);await evaluate(p,`document.querySelector('.hb-visit-card').click()`);await advance(6);await snapshot(6);
      assert.equal(await evaluate(p,`document.querySelector('.hb-actions button').disabled`),true);
      pass(`${width}px ${language}: all six real-auth booking screens fit without overflow; visible buttons/inputs retain 44px targets; review does not auto-book`);
    }
  } else if(cancellationId) {
    stage='native_cancel_check';
    const cancelLanguage=process.argv.includes('--cancel-language=ne')?'ne':'en',labels=cancelLanguage==='ne'?ne:en;
    await evaluate(p,`localStorage.setItem('saharacare-language',${JSON.stringify(cancelLanguage)})`);
    assert.match(cancellationId,/^[a-f0-9-]{36}$/);
    const row=must(await patient.session.from('appointments').select('patient_id,doctor_id,status').eq('id',cancellationId).single(),'cancel_owner');
    assert.equal(row.patient_id,patient.id);assert.ok(matches.some(match=>match.doctor_profile_id===row.doctor_id));assert.equal(row.status,'requested');
    await send('Page.navigate',{url:base+'/patient/appointments/'+cancellationId},p.sessionId);
    await until(p,`document.querySelector('input[name=appointmentId]')`);
    await until(p,`document.documentElement.lang===${JSON.stringify(cancelLanguage)}&&[...document.querySelectorAll('button')].some(button=>button.textContent.trim()===${JSON.stringify(labels.cancelAppointment)}&&Object.keys(button).some(key=>key.startsWith('__reactProps')))`);
    acceptDialogs=true;await evaluate(p,`[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(labels.cancelAppointment)}).click()`);
    await until(p,`document.body.textContent.includes(${JSON.stringify(labels.appointmentCancelled)}) || [...document.querySelectorAll('span')].some(el=>el.textContent.trim()===${JSON.stringify(labels.statusCancelled)})`);acceptDialogs=false;
    assert.equal(must(await patient.session.from('appointments').select('status,cancelled_by').eq('id',cancellationId).single(),'cancel_persisted').cancelled_by,patient.id);
    pass('real early-page native cancellation persists actor and cancelled status');
  } else if(process.argv.includes('--conflict-check')) {
    stage='shared_helper_catalog';
    await send('Page.navigate',{url:base+'/patient/appointments'},p.sessionId);
    await until(p,`document.querySelector('.hb-search input') && Object.keys(document.querySelector('.hb-search input')).some(key=>key.startsWith('__reactProps'))`);
    const browse=await evaluate(p,`fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'booking_guidance',action:'browse',specialtyId:${JSON.stringify(matches[0].specialty_id)}})}).then(response=>response.json())`);
    assert.equal(browse.status,'matches');assert.equal(browse.source,'manual');assert.ok(browse.providers.some(row=>row.provider_id===matches[0].provider_id&&row.is_demo));
    const urgent=await evaluate(p,`fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'booking_guidance',action:'guide',symptoms:'Crushing chest pain and trouble breathing',chip:'chest'})}).then(response=>response.json())`);
    assert.equal(urgent.status,'emergency');assert.deepEqual(urgent.providers,[]);
    pass('real optional helper API uses the shared sample catalog; emergency guidance precedes provider promotion');
    stage='browser_stale_conflict';
    const advance=async()=>{await until(p,`document.querySelector('.hb-actions button')&&!document.querySelector('.hb-actions button').disabled`);await evaluate(p,`document.querySelector('.hb-actions button').click()`);};
    for(const selector of ['.hb-hospital-card','.hb-department','.hb-doctor-card']) {await until(p,`document.querySelector(${JSON.stringify(selector)})`);await evaluate(p,`document.querySelector(${JSON.stringify(selector)}).click()`);await advance();}
    await until(p,`document.querySelector('#hospital-booking-week')`);await change(p,'#hospital-booking-week',date(10));
    await until(p,`document.querySelector('.hb-date-card:not(:disabled)')`);await evaluate(p,`document.querySelector('.hb-date-card:not(:disabled)').click()`);
    await until(p,`document.querySelector('fieldset .grid button')`);await evaluate(p,`document.querySelector('fieldset .grid button').click()`);await advance();
    await until(p,`document.querySelector('.hb-visit-card')`);await evaluate(p,`document.querySelector('.hb-visit-card').click()`);await advance();
    await evaluate(p,`document.querySelector('.hospital-booking input[type=checkbox]').click()`);await until(p,`!document.querySelector('.hb-actions button').disabled`);
    const fields=Object.fromEntries(await evaluate(p,`[...new FormData(document.querySelector('.hb-body')).entries()]`));
    const match=matches.find(row=>row.doctor_profile_id===fields.doctorId);assert.ok(match);
    const competing=must(await other.session.rpc('book_appointment',argsFor(other,match,fields.startsAt)),'competing_save');report.appointments.push(competing.appointment_id);
    try {
      await evaluate(p,`document.querySelector('.hb-body').requestSubmit()`);
      await until(p,`document.querySelector('.hospital-booking [role=alert]')?.textContent.includes(${JSON.stringify(en.bookingConflict)}) && document.querySelector('.hb-header p')?.textContent.includes('4')`);
      await until(p,`document.querySelector('fieldset .grid button')`);
      assert.equal(await evaluate(p,`document.querySelector('input[name=startsAt]').value`),'');
      const slots=await slotsFor(patient,match,date(10));assert.ok(!slots.slots.some(slot=>Date.parse(slot.starts_at)===Date.parse(fields.startsAt)));
      assert.equal(await evaluate(p,`document.querySelector('.hb-actions button').disabled`),true);
      assert.equal(await evaluate(p,`!!document.querySelector('.hb-result')`),false);
      pass('real competing session invalidates review; main UI shows conflict, clears selection, refreshes actual slots and cannot show success');
    } finally {must(await other.session.rpc('cancel_appointment',{target_appointment_id:competing.appointment_id}),'conflict_cleanup');}
  } else {
  const next=async()=>{await until(p,`document.querySelector('.hb-actions button') && !document.querySelector('.hb-actions button').disabled`);await evaluate(p,`document.querySelector('.hb-actions button').click()`);};
  const at=step=>until(p,`document.querySelector('.hb-header p')?.textContent.replace(/[०-९]/g,digit=>String("०१२३४५६७८९".indexOf(digit))).includes(${JSON.stringify(String(step))})`);
  const kept=[];
  const managementIds=process.argv.find(arg=>arg.startsWith('--manage-only='))?.split('=')[1].split(',');
  if(managementIds) {
    assert.equal(managementIds.length,2);
    for(const id of managementIds) {
      assert.match(id,/^[a-f0-9-]{36}$/);
      const saved=must(await patient.session.from('appointments').select('id,patient_id,doctor_id,starts_at,status').eq('id',id).single(),'management_owner');
      assert.equal(saved.patient_id,patient.id);assert.equal(saved.status,'requested');
      const match=matches.find(row=>row.doctor_profile_id===saved.doctor_id);assert.ok(match);
      kept.push({...saved,path:'/patient/appointments/'+id,match});
    }
  } else for(const [index,[width,language]] of [[320,'en'],[375,'en'],[390,'en'],[320,'ne'],[375,'ne'],[390,'ne']].filter(([width,language])=>!process.argv.some(arg=>arg.startsWith('--booking-cases='))||process.argv.find(arg=>arg.startsWith('--booking-cases=')).split('=')[1].split(',').includes(`${width}:${language}`)).entries()) {
    stage=`patient_flow_${width}_${language}`;
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true},p.sessionId);
    await evaluate(p,`localStorage.setItem('saharacare-language',${JSON.stringify(language)})`);
    await send('Page.navigate',{url:base+'/patient/appointments'},p.sessionId);await until(p,`document.querySelectorAll('.hb-hospital-card').length===2 && document.documentElement.lang===${JSON.stringify(language)}`);
    await until(p,`Object.keys(document.querySelector('.hb-search input')).some(key=>key.startsWith('__reactProps'))`);
    const hospitalName=matches[index%2].facility_name;
    await change(p,'.hb-search input','no-such-hospital');await until(p,`!document.querySelector('.hb-hospital-card')`);await change(p,'.hb-search input','');await until(p,`document.querySelectorAll('.hb-hospital-card').length===2`);
    await evaluate(p,`[...document.querySelectorAll('.hb-hospital-card')].find(button=>button.textContent.includes(${JSON.stringify(hospitalName)})).click()`);await next();await at(2);
    assert.equal(await evaluate(p,`document.querySelectorAll('.hb-department').length`),1);
    await evaluate(p,`document.querySelector('.hb-department').click()`);await next();await at(3);
    assert.equal(await evaluate(p,`document.querySelectorAll('.hb-doctor-card').length`),1);
    await evaluate(p,`document.querySelector('.hb-doctor-card').click()`);await next();await at(4);
    await until(p,`document.querySelector('.hb-date-card:not(:disabled)')`);await evaluate(p,`document.querySelector('.hb-date-card:not(:disabled)').click()`);
    await until(p,`document.querySelector('fieldset .grid button')`);await evaluate(p,`document.querySelector('fieldset .grid button').click()`);await next();await at(5);
    await evaluate(p,`document.querySelector('.hb-visit-card').click()`);await next();await at(6);
    assert.equal(await evaluate(p,`document.querySelector('.hb-actions button').disabled`),true);
    await evaluate(p,`document.querySelector('.hospital-booking input[type=checkbox]').click()`);await until(p,`!document.querySelector('.hb-actions button').disabled`);
    const fields=await evaluate(p,`[...new FormData(document.querySelector('.hb-body')).entries()]`);
    await evaluate(p,`document.querySelector('.hb-body').requestSubmit();document.querySelector('.hb-body').requestSubmit()`);await until(p,`document.querySelector('.hb-result a')`);
    const path=await evaluate(p,`document.querySelector('.hb-result a').getAttribute('href')`),id=path.split('/').at(-1);
    report.appointments.push(id);const saved=must(await patient.session.from('appointments').select('id,patient_id,doctor_id,created_by,created_by_role,status,booked_fee_amount,booked_currency,starts_at').eq('id',id).single(),'saved_row');
    assert.equal(saved.patient_id,patient.id);assert.equal(saved.created_by,patient.id);assert.equal(saved.created_by_role,'patient');assert.equal(saved.status,'requested');assert.equal(Number(saved.booked_fee_amount),Number(matches[index%2].fee_amount));
    const submitted=Object.fromEntries(fields),args={appointment_patient_id:patient.id,appointment_doctor_id:submitted.doctorId,appointment_starts_at:submitted.startsAt,appointment_facility:submitted.facility,appointment_purpose:submitted.purpose,appointment_note:submitted.note.trim()||null,booking_review:JSON.parse(submitted.bookingReview)};
    assert.equal(must(await patient.session.rpc('book_appointment',args),'browser_retry').appointment_id,id);
    await send('Page.navigate',{url:base+path},p.sessionId);await until(p,`document.body.textContent.includes(${JSON.stringify(hospitalName)}) && document.querySelector('input[name=appointmentId]')`);
    await send('Page.reload',{},p.sessionId);await until(p,`document.body.textContent.includes(${JSON.stringify(hospitalName)}) && document.querySelector('input[name=appointmentId]')`);
    assert.equal(await evaluate(p,`document.documentElement.scrollWidth<=innerWidth`),true);
    if(index<2)kept.push({...saved,path,match:matches[index%2]});else if(index===2) {
      const labels=language==='ne'?ne:en;
      acceptDialogs=true;await until(p,`[...document.querySelectorAll('button')].some(button=>button.textContent.trim()===${JSON.stringify(labels.cancelAppointment)}&&Object.keys(button).some(key=>key.startsWith('__reactProps')))`);await evaluate(p,`[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(labels.cancelAppointment)}).click()`);acceptDialogs=false;
      // Revalidation can unmount management and display the persisted status pill instead of its toast.
      await until(p,`document.body.textContent.includes(${JSON.stringify(labels.appointmentCancelled)}) || [...document.querySelectorAll('span')].some(el=>el.textContent.trim()===${JSON.stringify(labels.statusCancelled)})`);
      assert.equal(must(await patient.session.from('appointments').select('status,cancelled_by').eq('id',id).single(),'ui_cancelled').cancelled_by,patient.id);
    } else must(await patient.session.rpc('cancel_appointment',{target_appointment_id:id}),'cancel_extra');
    const shot=await send('Page.captureScreenshot',{format:'png'},p.sessionId);await writeFile(join(output,`real-${width}-${language}.png`),Buffer.from(shot.data,'base64'));
    pass(`${width}px ${language}: main hospital/department/doctor/time/review -> real server action -> Supabase row ${id} -> detail reload; no overflow`);
  }
  const saved=kept[0];
  await evaluate(p,`localStorage.setItem('saharacare-language','en')`);
  if(!process.argv.includes('--reschedule-only')){
  stage='idor';
  for(const who of [other,accounts.other_caregiver,accounts.other_doctor]) {
    assert.deepEqual(must(await who.session.from('appointments').select('id').eq('id',saved.id),'unrelated_read'),[]);
    assert.ok((await who.session.rpc('cancel_appointment',{target_appointment_id:saved.id})).error);
  }
  const caregiverArgs=argsFor(patient,saved.match,(await slotsFor(patient,saved.match,date(6))).slots[0].starts_at);
  assert.ok((await accounts.other_caregiver.session.rpc('book_appointment',caregiverArgs)).error);
  const careBooked=must(await accounts.caregiver.session.rpc('book_appointment',caregiverArgs),'accepted_caregiver_booking');report.appointments.push(careBooked.appointment_id);
  const careRow=must(await accounts.caregiver.session.from('appointments').select('created_by,created_by_role,patient_id').eq('id',careBooked.appointment_id).single(),'caregiver_saved');assert.equal(careRow.created_by,accounts.caregiver.id);assert.equal(careRow.created_by_role,'caregiver');assert.equal(careRow.patient_id,patient.id);
  must(await accounts.caregiver.session.rpc('cancel_appointment',{target_appointment_id:careBooked.appointment_id}),'care_cancel');
  pass('real JWT/RLS: unrelated patient/doctor/caregiver denied; accepted caregiver saved own audited booking for linked patient');
  stage='caregiver_browser';
  const carePage=await page();await login(carePage,accounts.caregiver,'/caregiver');
  const code=must(await patient.session.from('profiles').select('linking_code').eq('id',patient.id).single(),'patient_link_code').linking_code;
  const carePath='/caregiver/patient/'+encodeURIComponent(code);
  await send('Page.navigate',{url:base+carePath},carePage.sessionId);await until(carePage,`document.querySelectorAll('.hb-hospital-card').length===2`);
  const cnext=async()=>{await until(carePage,`document.querySelector('.hb-actions button')&&!document.querySelector('.hb-actions button').disabled`);await evaluate(carePage,`document.querySelector('.hb-actions button').click()`);};
  for(const selector of ['.hb-hospital-card','.hb-department','.hb-doctor-card']) { await until(carePage,`document.querySelector(${JSON.stringify(selector)})`);await evaluate(carePage,`document.querySelector(${JSON.stringify(selector)}).click()`);await cnext(); }
  await until(carePage,`document.querySelector('.hb-date-card:not(:disabled)')`);await evaluate(carePage,`document.querySelector('.hb-date-card:not(:disabled)').click()`);await until(carePage,`document.querySelector('fieldset .grid button')`);await evaluate(carePage,`document.querySelector('fieldset .grid button').click()`);
  const careStart=await evaluate(carePage,`document.querySelector('input[name=startsAt]').value`);await cnext();await until(carePage,`document.querySelector('.hb-visit-card')`);await evaluate(carePage,`document.querySelector('.hb-visit-card').click()`);await cnext();await evaluate(carePage,`document.querySelector('.hospital-booking input[type=checkbox]').click()`);await cnext();await until(carePage,`document.querySelector('.hb-result a')`);
  assert.equal(await evaluate(carePage,`document.querySelector('.hb-result a').getAttribute('href')`),carePath);
  const careSaved=must(await accounts.caregiver.session.from('appointments').select('id,created_by_role').eq('created_by',accounts.caregiver.id).eq('starts_at',careStart).eq('status','requested').single(),'care_ui_row');report.appointments.push(careSaved.id);assert.equal(careSaved.created_by_role,'caregiver');
  must(await accounts.caregiver.session.rpc('cancel_appointment',{target_appointment_id:careSaved.id}),'care_ui_cancel');
  await send('Page.navigate',{url:base+carePath},carePage.sessionId);await until(carePage,`document.querySelector('.hb-hospital-card')`);
  pass('real caregiver browser completed linked-patient hospital booking and valid linking-code return route');
  const fresh=await page();await login(fresh,patient,'/patient');await send('Page.navigate',{url:base+saved.path},fresh.sessionId);await until(fresh,`document.body.textContent.includes(${JSON.stringify(saved.match.facility_name)})`);
  pass('fresh authenticated browser session reads saved appointment');
  stage='sharing';
  const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQ0AAAAASUVORK5CYII=';
  const share=await evaluate(p,`(async()=>{const bytes=Uint8Array.from(atob('${image}'),c=>c.charCodeAt(0));const form=new FormData();form.append('documents',new File([bytes],'SAHARA-FICTIONAL-REPORT.png',{type:'image/png'}));const r=await fetch('/api/appointments/${saved.id}/medical-share',{method:'POST',body:form});const data=await r.json();return {status:r.status,ok:data.ok,share:data.share}})()`);
  assert.equal(share.ok,true,`medical_share_http_${share.status}`);
  const docPage=await page();const assigned=saved.doctor_id===accounts.orthopedist.id?accounts.orthopedist:accounts.dermatologist;
  await login(docPage,assigned,'/doctor');await until(docPage,`document.querySelector('a[href="/doctor/appointments/${saved.id}"]')`);
  await send('Page.navigate',{url:base+`/doctor/appointments/${saved.id}`},docPage.sessionId);await until(docPage,`document.body.textContent.includes('SAHARA-FICTIONAL-REPORT.png')`);
  pass('patient uploaded a real private Storage sample report; assigned doctor dashboard/detail reads it');
  const filePath=`/api/medical-shares/${share.share.id}/files/${share.share.files[0].id}/view`;
  assert.equal(await evaluate(docPage,`fetch(${JSON.stringify(filePath)}).then(response=>response.status)`),200);
  const unrelatedDoc=await page();await login(unrelatedDoc,accounts.other_doctor,'/doctor');
  assert.ok([403,404].includes(await evaluate(unrelatedDoc,`fetch(${JSON.stringify(filePath)}).then(response=>response.status)`)));
  pass('actual private file bytes authorized for assigned doctor and denied to unrelated doctor');
  }
  stage='reschedule';
  await send('Page.navigate',{url:base+saved.path},p.sessionId);await until(p,`document.querySelector('input[name=appointmentId]')`);await evaluate(p,`[...document.querySelectorAll('button')].find(button=>button.textContent==='English').click()`);await until(p,`document.documentElement.lang==='en'`);
  await until(p,`[...document.querySelectorAll('button')].some(button=>button.textContent.trim()===${JSON.stringify(en.reschedule)}&&Object.keys(button).some(key=>key.startsWith('__reactProps')))`);
  stage='reschedule_open';await evaluate(p,`[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(en.reschedule)}).click()`);await until(p,`document.querySelector('input[type=date]')`);
  stage='reschedule_slots';await change(p,'input[type=date]',date(7));await until(p,`document.querySelector('input[name$="available-slot"]')`);await evaluate(p,`document.querySelector('input[name$="available-slot"]').click()`);
  stage='reschedule_submit';const replacement=await evaluate(p,`document.querySelector('input[name$="available-slot"]:checked').value`);await evaluate(p,`document.querySelector('input[type=date]').closest('form').requestSubmit()`);await until(p,`document.body.textContent.includes(${JSON.stringify(en.appointmentRescheduled)})`);
  assert.equal(Date.parse(must(await patient.session.from('appointments').select('starts_at').eq('id',saved.id).single(),'rescheduled_read').starts_at),Date.parse(replacement));
  await send('Page.navigate',{url:base+'/patient/appointments?followup='+saved.id},p.sessionId);await until(p,`document.querySelector('.hb-date-card')`);
  assert.equal(await evaluate(p,`document.body.textContent.includes(${JSON.stringify(saved.match.display_name)})`),true);
  await send('Page.navigate',{url:base+'/patient/reports'},p.sessionId);await until(p,`document.querySelector('a[href="${saved.path}"]')`);
  pass('reschedule persists; main follow-up link reuses the saved doctor and current slots; appointment-files route links private sharing');
  assert.deepEqual(runtimeErrors,[]);
  report.kept = kept.map(row=>({id:row.id,doctor:row.match.display_name,hospital:row.match.facility_name,fee:Number(row.match.fee_amount)}));
  }
  await send('Browser.close');browser=null;
} catch(error) {
  console.error(`FAIL ${stage}: ${/^[a-z_]+:[A-Z0-9_]+$/.test(error.message)?error.message:'verification stopped; credentials and medical content withheld'}`);
  console.error(JSON.stringify({errorClass:error.name,code:error.code??null,operator:error.operator??null,actual:typeof error.actual==='number'||typeof error.actual==='boolean'?error.actual:undefined,expected:typeof error.expected==='number'||typeof error.expected==='boolean'?error.expected:undefined}));
  if(diagnose)console.error('Safe UI diagnostic: '+JSON.stringify(await diagnose().catch(()=>({unavailable:true}))));
  process.exitCode=1;
} finally {
  if(browser)browser.kill();
  for(const who of Object.values(accounts))await who.session.auth.signOut({scope:'local'}).catch(()=>{});
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));console.log('Test-only evidence: '+join(output,'report.json'));
}
