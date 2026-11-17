// Real local Next page + fictional browser-only services. No auth or hosted writes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { en } from '../../lib/i18n/en.ts';
import { ne } from '../../lib/i18n/ne.ts';

const base = process.argv[2] || 'http://127.0.0.1:3010';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Only local test URLs allowed');
const profile = await mkdtemp(join(tmpdir(), 'saharacare-service-demo-'));
const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${profile}`], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
let id = 0, buffer = ''; const pending = new Map(), errors = [], serviceRequests = [];
browser.stdio[4].on('data', chunk => {
  buffer += chunk; let end;
  while ((end = buffer.indexOf('\0')) !== -1) {
    const raw = buffer.slice(0, end); buffer = buffer.slice(end + 1); if (!raw) continue;
    const message = JSON.parse(raw);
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
async function book(mode, time = '09:00') {
  await click(mode === 'video' ? 'serviceDemoVideo' : 'serviceDemoHospital');
  await until(`document.querySelector('input[name="demo-doctor"]')`);
  await evaluate(`document.querySelector('input[name="demo-doctor"]').click()`); await click('serviceDemoNext');
  await evaluate(`document.querySelector('input[name="demo-time"][value="${time}"]').click()`); await click('serviceDemoNext');
  assert.equal(await evaluate(`${buttonExpression('serviceDemoBook')}.disabled`), true, 'Explicit review consent required');
  await checkLayout(); await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click('serviceDemoBook');
}
try {
  for (const [width, lang] of [[320, 'en'], [375, 'en'], [390, 'en'], [320, 'ne'], [375, 'ne'], [390, 'ne'], [1366, 'en']]) {
    dict = lang === 'ne' ? ne : en;
    await send('Emulation.setDeviceMetricsOverride', { width, height: width > 900 ? 900 : 844, deviceScaleFactor: 1, mobile: width < 900 }, sessionId);
    await send('Page.navigate', { url: base + '/service-demo' }, sessionId);
    await until(`document.querySelector('main h1')`);
    await evaluate(`localStorage.setItem('saharacare-language',${JSON.stringify(lang)})`);
    await send('Page.reload', {}, sessionId); await until(`document.querySelector('main h1')?.textContent===${JSON.stringify(dict.serviceDemoTitle)}`);
    // Hydration can follow the first server render.
    await until(`document.documentElement.classList.contains('text-size-large')`);
    await evaluate('document.fonts.ready');
    await checkLayout();
    if (await evaluate(`!!document.querySelector('[data-promotion-banner]')`)) {
      await click('hospitalPromotionDismiss');
      assert.equal(await evaluate(`!!document.querySelector('[data-promotion-banner]')`), false);
    }
    assert.equal(await evaluate(`document.querySelectorAll('main button svg').length>=6`), true);
    await screenshot(`home-${width}-${lang}`);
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
    await click('serviceDemoHome'); await click('serviceDemoFollowup'); await click('serviceDemoFollowupRequest');
    await until(`document.body.textContent.includes(${JSON.stringify(dict.serviceDemoFollowupSent)})`);
    await click('serviceDemoHome'); await book('video', '16:00'); await click('serviceDemoConfirm'); await click('serviceDemoJoin');
    await click('serviceDemoStartCall'); await checkLayout(); await screenshot(`video-${width}-${lang}`); await click('serviceDemoFinish');
    await click('serviceDemoHome');
    await send('Page.reload', {}, sessionId); await until(`document.body?.textContent.includes(${JSON.stringify(dict.serviceDemoNone)})`);
    assert.equal(await evaluate(`document.querySelectorAll('[data-demo-booking]').length`), 0, 'Reload clears fictional data');
    console.log(`PASS ${width}px ${lang}: booking/review/confirmation/queue, wallet+voucher, reschedule/cancel/rebook, lab/download, follow-up, video, reload isolation and no overflow`);
  }
  await wait(500);
  const downloads = (await readdir(profile)).filter(name => name.endsWith('.txt'));
  assert.ok(downloads.length > 0);
  assert.ok((await readFile(join(profile, downloads[0]), 'utf8')).includes('NOT FOR CLINICAL USE'));
  assert.deepEqual(errors, []);
  assert.deepEqual(serviceRequests, [], 'No browser service integrations or API mutations invoked');
  console.log('PASS downloaded watermark, no runtime exceptions, no Supabase/payment/API requests; all service data is fictional');
} finally { await send('Browser.close'); }
