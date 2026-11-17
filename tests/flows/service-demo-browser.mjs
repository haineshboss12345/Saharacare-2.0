// Real local Next page + fictional browser-only services. No auth or hosted writes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { en } from '../../lib/i18n/en.ts';
import { ne } from '../../lib/i18n/ne.ts';
import { PDFDocument } from 'pdf-lib';

const base = process.argv[2] || 'http://127.0.0.1:3010';
const extendedOnly = process.argv.includes('--extended-only');
const selectedVariant = process.argv.find(value => value.startsWith('--variant='))?.split('=')[1];
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Only local test URLs allowed');
const profile = await mkdtemp(join(tmpdir(), 'saharacare-service-demo-'));
const samplePath = join(profile, 'DEMO-report.png');
await writeFile(samplePath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQ0AAAAASUVORK5CYII=', 'base64'));
const pdf = await PDFDocument.create(); pdf.addPage([400, 300]).drawText('HACKATHON DEMO - NOT FOR CLINICAL USE', { x: 20, y: 240, size: 12 });
const pdfPath = join(profile, 'DEMO-report.pdf'); await writeFile(pdfPath, await pdf.save());
const invalidPath = join(profile, 'DEMO-invalid.pdf'); await writeFile(invalidPath, 'This is not a PDF.');
const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${profile}`], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
let id = 0, buffer = ''; const pending = new Map(), errors = [], serviceRequests = [], pdfDiagnostics = [];
browser.stdio[4].on('data', chunk => {
  buffer += chunk; let end;
  while ((end = buffer.indexOf('\0')) !== -1) {
    const raw = buffer.slice(0, end); buffer = buffer.slice(end + 1); if (!raw) continue;
    const message = JSON.parse(raw);
    if (message.method === 'Debugger.paused') {
      pdfDiagnostics.push({ description: message.params.data?.description, frames: message.params.callFrames.slice(0, 3).map(frame => frame.functionName) });
      void send('Debugger.resume', {}, sessionId);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (message.method === 'Network.requestWillBeSent' && /supabase\.co|\/api\/|esewa|khalti|connectips/.test(message.params.request.url)) serviceRequests.push(message.params.request.url);
    const item = pending.get(message.id);
    if (item) { pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(Error(JSON.stringify(message.error))) : item.resolve(message.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const key = ++id; const timer = setTimeout(() => { pending.delete(key); reject(Error(`CDP timeout: ${method}`)); }, 20000);
  pending.set(key, { resolve, reject, timer }); browser.stdio[3].write(JSON.stringify({ id: key, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
});
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Network.enable', {}, sessionId);
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(expression) { for (let attempt = 0; attempt < 160; attempt++) { if (await evaluate(`Boolean(${expression})`)) return; await wait(100); } throw Error(`Timed out: ${expression}`); }
let dict = en;
const buttonExpression = key => `[...document.querySelectorAll('button')].find(button => button.textContent.trim()===${JSON.stringify(dict[key])})`;
async function click(key) { const selector = buttonExpression(key); await until(`${selector} && !${selector}.disabled`); await evaluate(`${selector}.click()`); await wait(80); }
async function checkLayout() {
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'No horizontal overflow');
  assert.equal(await evaluate(`document.body.style.pointerEvents !== 'none' && !document.body.hasAttribute('data-scroll-locked')`), true, 'App is not blocked');
  assert.equal(await evaluate(`!!document.querySelector('[role=dialog]')`), false, 'No unsolicited dialog');
}
async function screenshot(name) { const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); const path = join(profile, name + '.png'); await writeFile(path, Buffer.from(shot.data, 'base64')); console.log('Screenshot: ' + path); }
async function choose(selector, value) {
  // Native setter is required for React controlled inputs.
  await evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set;setter.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`); await wait(50);
}
async function book(mode, time = '09:00', person = 'self') {
  await click(mode === 'video' ? 'serviceDemoVideo' : 'serviceDemoHospital');
  await until(`document.querySelector('input[name="demo-doctor"]')`);
  await evaluate(`document.querySelector('input[name="demo-doctor"]').click()`); await click('serviceDemoNext');
  if (person !== 'self') await choose('select', person);
  await evaluate(`document.querySelector('input[name="demo-time"][value="${time}"]').click()`); await click('serviceDemoNext');
  assert.equal(await evaluate(`${buttonExpression('serviceDemoBook')}.disabled`), true, 'Explicit review consent required');
  await checkLayout(); await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click('serviceDemoBook');
}
async function upload(path) {
  await until(`document.querySelector('input[type=file]') && !document.querySelector('input[type=file]').disabled`);
  const root = await send('DOM.getDocument', {}, sessionId);
  const input = await send('DOM.querySelector', { nodeId: root.root.nodeId, selector: 'input[type=file]' }, sessionId);
  await send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [path] }, sessionId);
}
if (process.argv.includes('--pdf-only')) {
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Page.navigate', { url: base + '/service-demo' }, sessionId); await until(`document.querySelector('[data-demo-ready="true"]')`);
    await click('serviceDemoReportsShortcut'); await until(`!document.querySelector('input[type=checkbox]').disabled`);
    await evaluate(`document.querySelector('input[type=checkbox]').click()`); await upload(pdfPath);
    await until(`document.querySelector('canvas')?.width > 0 && !document.querySelector('[role=alert]')`);
    if (await evaluate(`!!document.querySelector('[data-promotion-banner]')`)) await click('hospitalPromotionDismiss');
    await evaluate(`document.querySelector('canvas').scrollIntoView({behavior:'instant',block:'center'})`);
    await screenshot('pdf-rendered-page'); console.log('PASS actual uploaded PDF canvas rendered for visual review');
  } finally { await send('Browser.close'); }
  process.exit(0);
}
try {
  for (const [width, lang] of (extendedOnly ? [] : [[320, 'en'], [375, 'en'], [390, 'en'], [320, 'ne'], [375, 'ne'], [390, 'ne'], [1366, 'en']].filter(([width, lang]) => !selectedVariant || `${width}:${lang}` === selectedVariant))) {
    dict = lang === 'ne' ? ne : en;
    await send('Emulation.setDeviceMetricsOverride', { width, height: width > 900 ? 900 : 844, deviceScaleFactor: 1, mobile: width < 900 }, sessionId);
    await send('Page.navigate', { url: base + '/service-demo' }, sessionId);
    await until(`document.querySelector('main h1')`);
    await evaluate(`localStorage.setItem('saharacare-language',${JSON.stringify(lang)});sessionStorage.removeItem('saharacare-services-demo-v2')`);
    await send('Page.reload', {}, sessionId); await until(`document.querySelector('main h1')?.textContent===${JSON.stringify(dict.serviceDemoTitle)}`);
    // Hydration can follow the first server render.
    await until(`document.documentElement.classList.contains('text-size-large')`);
    await until(`document.querySelector('[data-demo-ready="true"]')`);
    await evaluate('document.fonts.ready');
    await checkLayout();
    if (await evaluate(`!!document.querySelector('[data-promotion-banner]')`)) {
      await click('hospitalPromotionDismiss');
      assert.equal(await evaluate(`!!document.querySelector('[data-promotion-banner]')`), false);
    }
    assert.equal(await evaluate(`document.querySelectorAll('main button svg').length>=6`), true);
    await screenshot(`home-${width}-${lang}`);
    await click('serviceDemoMedicineShortcut');
    await choose('form label:nth-of-type(1) input', 'DEMO medicine B'); await choose('form label:nth-of-type(2) input', 'DEMO dose'); await choose('input[type=time]', '12:00');
    await click('serviceDemoAddMedicine');
    assert.equal(await evaluate(`document.querySelectorAll('[data-demo-medicine]').length`), 2);
    await click('serviceDemoEdit'); await choose('form label:nth-of-type(1) input', 'DEMO edited'); await click('serviceDemoSaveMedicine'); await click('serviceDemoRemove');
    assert.equal(await evaluate(`document.querySelectorAll('[data-demo-medicine]').length`), 1);
    await click('serviceDemoTakeDose'); await click('serviceDemoHome');
    await book('hospital'); await click('serviceDemoConfirm');
    await until(`document.body.textContent.includes(${JSON.stringify(dict.serviceDemoToken.split('{token}')[0])})`);
    for (let count = 0; count < 3; count++) await click('serviceDemoAdvance');
    assert.equal(await evaluate(`document.body.textContent.includes(${JSON.stringify(dict.serviceDemoYourTurn)})`), true);
    await click('serviceDemoPayments');
    await choose('select', 'demo-booking-1');
    await evaluate(`(()=>{const input=document.querySelectorAll('select')[1];input.value='wallet';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.querySelector('input[maxlength="20"]')`);
    await choose('input[maxlength="20"]', 'BAD'); await click('serviceDemoReviewPayment');
    await until(`document.querySelector('[role=alert]')`);
    await choose('input[maxlength="20"]', 'DEMO10'); await click('serviceDemoReviewPayment');
    await checkLayout(); await click('serviceDemoPay'); await until(`document.body.textContent.includes(${JSON.stringify(dict.serviceDemoPaid)})`);
    await click('serviceDemoReceipt');
    await click('serviceDemoHome'); await click('serviceDemoReschedule');
    await evaluate(`document.querySelector('input[name="demo-time"][value="11:00"]').click()`); await click('serviceDemoNext');
    await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click('serviceDemoReschedule');
    assert.equal(await evaluate(`document.querySelectorAll('[data-demo-booking]').length`), 1);
    await click('serviceDemoCancel'); await click('serviceDemoRebook');
    await evaluate(`document.querySelector('input[name="demo-time"][value="14:00"]').click()`); await click('serviceDemoNext');
    await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click('serviceDemoBook');
    await click('serviceDemoConfirm'); await click('serviceDemoComplete');
    await click('serviceDemoReportsShortcut'); await click('serviceDemoLabAdvance'); await click('serviceDemoLabAdvance'); await click('serviceDemoDownload');
    await click('serviceDemoAddRecord'); await checkLayout(); await screenshot(`records-${width}-${lang}`);
    await until(`document.querySelector('input[type=file]') && !document.querySelector('input[type=checkbox]').disabled`);
    await evaluate(`document.querySelector('input[type=checkbox]').click()`);
    await until(`!document.querySelector('input[type=file]').disabled`);
    const root = await send('DOM.getDocument', {}, sessionId);
    const fileInput = await send('DOM.querySelector', { nodeId: root.root.nodeId, selector: 'input[type=file]' }, sessionId);
    await send('DOM.setFileInputFiles', { nodeId: fileInput.nodeId, files: [samplePath] }, sessionId);
    await until(`document.querySelector('img[alt="DEMO-report.png"]')?.naturalWidth > 0`);
    await click('serviceDemoHome'); await click('serviceDemoFollowup'); await click('serviceDemoFollowupRequest');
    await until(`document.body.textContent.includes(${JSON.stringify(dict.serviceDemoFollowupSent)})`);
    await click('serviceDemoReply');
    await until(`document.body.textContent.includes(${JSON.stringify(dict.serviceDemoFollowupReply)})`);
    await click('serviceDemoHome'); await book('video', '16:00'); await click('serviceDemoConfirm'); await click('serviceDemoJoin');
    await click('serviceDemoStartCall'); await checkLayout(); await screenshot(`video-${width}-${lang}`); await click('serviceDemoFinish');
    await click('serviceDemoHome');
    await send('Page.reload', {}, sessionId); await until(`document.querySelector('[data-demo-ready="true"]') && document.querySelectorAll('[data-demo-booking]').length===3`);
    assert.equal(await evaluate(`document.querySelectorAll('[data-demo-booking]').length`), 3, 'Reload preserves fictional data');
    await click('serviceDemoMedicineShortcut'); await until(`document.body.textContent.includes('DEMO medicine B')`);
    assert.equal(await evaluate(`!!${buttonExpression('serviceDemoUndoDose')}`), true);
    await click('serviceDemoHome'); await click('serviceDemoReportsShortcut');
    await click('serviceDemoViewFile'); await until(`document.querySelector('img[alt="DEMO-report.png"]')?.naturalWidth > 0`);
    await checkLayout();
    console.log(`PASS ${width}px ${lang}: medicine CRUD/taken, booking/queue, wallet+voucher/receipt/refund, reschedule/cancel/rebook, real synthetic-file upload/view/reload, lab, follow-up/reply, video and no overflow`);
  }
  // Focused missing boundaries, on the real local Next page and local browser stores.
  if (extendedOnly) {
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Page.navigate', { url: base + '/service-demo' }, sessionId); await until(`document.querySelector('[data-demo-ready="true"]')`);
  } else await click('serviceDemoHome');
  await evaluate(`[...document.querySelectorAll('button')].find(button=>button.textContent==='English').click()`);
  dict = en; await until(`document.documentElement.lang==='en'`);
  await evaluate('window.confirm=()=>true'); await click('serviceDemoReset');
  await until(`document.querySelectorAll('[data-demo-booking]').length===0`);
  await book('hospital', '09:00', 'family'); await click('serviceDemoConfirm'); await click('serviceDemoRunQueue');
  await until(`document.body.textContent.includes(${JSON.stringify(en.serviceDemoQueue.replace('{count}', '2'))})`); await click('serviceDemoPauseQueue');
  await click('serviceDemoComplete'); await click('serviceDemoPayments'); await choose('select', 'demo-booking-1');
  await evaluate(`(()=>{const select=document.querySelectorAll('select')[1];select.value='khalti';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('serviceDemoReviewPayment'); await click('serviceDemoPay'); await until(`document.body.textContent.includes(${JSON.stringify(en.serviceDemoPaid)})`);
  await click('serviceDemoHome'); await click('serviceDemoInstant');
  await evaluate(`document.querySelector('input[name="demo-doctor"]').click()`); await click('serviceDemoNext');
  await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click('serviceDemoBook');
  await click('serviceDemoStartCall');
  await until(`document.body.textContent.includes('00:01')`);
  await evaluate(`[...document.querySelectorAll('button')].find(button=>button.textContent===${JSON.stringify(en.serviceDemoCamera.replace('{state}', en.serviceDemoOff))}).click()`);
  assert.equal(await evaluate(`document.body.textContent.includes(${JSON.stringify(en.serviceDemoCamera.replace('{state}', en.serviceDemoOn))})`), true);
  await click('serviceDemoFinish'); await click('serviceDemoRunLab'); await until(`document.body.textContent.includes(${JSON.stringify(en.serviceDemoLabReady)})`); await click('serviceDemoDownload');
  await evaluate(`document.querySelector('input[type=checkbox]').click()`); await upload(invalidPath);
  await until(`document.querySelector('[role=alert]')?.textContent.includes(${JSON.stringify(en.serviceDemoFileError)})`);
  if (process.argv.includes('--debug-pdf')) { await send('Debugger.enable', {}, sessionId); await send('Debugger.setPauseOnExceptions', { state: 'all' }, sessionId); }
  await upload(pdfPath); await until(`document.querySelector('canvas')?.width > 0 && !document.querySelector('[role=alert]')`);
  if (process.argv.includes('--debug-pdf')) await send('Debugger.setPauseOnExceptions', { state: 'none' }, sessionId);
  await checkLayout(); await evaluate(`document.querySelector('canvas').scrollIntoView({behavior:'instant',block:'center'})`); await screenshot('pdf-preview-desktop');
  const oldWorkspace = await evaluate(`JSON.parse(sessionStorage.getItem('saharacare-services-demo-v2')).id`);
  await send('Page.reload', {}, sessionId); await until(`document.querySelector('[data-demo-ready="true"]')`);
  await click('serviceDemoReportsShortcut'); await click('serviceDemoViewFile'); await until(`document.querySelector('canvas')?.width > 0`);
  await evaluate('window.confirm=()=>true'); await click('serviceDemoReset'); await until(`document.querySelectorAll('[data-demo-booking]').length===0`);
  assert.equal(await evaluate(`new Promise((resolve,reject)=>{const request=indexedDB.open('saharacare-services-demo-files-v1',1);request.onsuccess=()=>{const db=request.result;const read=db.transaction('files').objectStore('files').getAll();read.onsuccess=()=>{resolve(!read.result.some(file=>file.workspace===${JSON.stringify(oldWorkspace)}));db.close()};read.onerror=reject};request.onerror=reject})`), true, 'Reset physically removes current workspace files');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'sessionStorage',{get(){throw Error('Storage denied')}})` }, sessionId);
  await send('Page.reload', {}, sessionId); await until(`document.body?.textContent.includes(${JSON.stringify(en.serviceDemoStorageWarning)})`);
  await book('hospital'); assert.equal(await evaluate(`document.querySelectorAll('[data-demo-booking]').length`), 1);
  console.log('PASS family booking, automatic queue/lab, post-consultation Khalti demo payment, instant visit/timer/camera, invalid upload, PDF canvas/reload, physical file reset, denied-storage recovery');
  await wait(500);
  const downloads = (await readdir(profile)).filter(name => name.endsWith('.txt'));
  assert.ok(downloads.length > 0);
  const downloadedText = await Promise.all(downloads.map(name => readFile(join(profile, name), 'utf8')));
  assert.ok(downloadedText.some(value => value.includes('NOT FOR CLINICAL USE')));
  assert.ok(downloadedText.filter(value => value.includes('"bookingId"')).every(value => value.includes('NOT A REAL PAYMENT')));
  assert.deepEqual(errors, []);
  assert.deepEqual(serviceRequests, [], 'No browser service integrations or API mutations invoked');
  console.log('PASS downloaded watermark, no runtime exceptions, no Supabase/payment/API requests; all service data is fictional');
} catch (error) {
  const diagnosis = await evaluate(`(()=>{let saved;try{saved=JSON.parse(sessionStorage.getItem('saharacare-services-demo-v2'))}catch{};return {renderedBookings:document.querySelectorAll('[data-demo-booking]').length,storedBookings:saved?.state?.bookings.map(b=>({status:b.status,time:b.time,token:b.token,completedAt:b.completedAt})),wallet:saved?.state?.wallet,payments:saved?.state?.payments,followups:saved?.followups,replies:saved?.replies,lab:saved?.lab,medicines:saved?.medicines,alerts:[...document.querySelectorAll('[role=alert],[role=status]')].map(el=>el.textContent)}})()`).catch(() => ({ unavailable: true }));
  console.log('Synthetic test-workspace diagnosis: ' + JSON.stringify(diagnosis)); console.log('PDF diagnostics: ' + JSON.stringify(pdfDiagnostics.slice(-8))); throw error;
} finally { await send('Browser.close'); }
