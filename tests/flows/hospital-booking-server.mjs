// Explicit loopback fixture: real app UI/actions/RLS/Postgres; synthetic Auth,
// Next transport and Realtime. Never reads .env or connects to a hosted service.
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import loadTailwindConfig from 'tailwindcss/loadConfig.js';
import { createHospitalBookingFixture } from '../fixtures/hospital-booking-db.mjs';
import { localSupabaseAdapter } from '../fixtures/local-supabase-adapter.mjs';
import { loadServerModule } from '../server-module.ts';
if (!process.argv[2]) throw Error('Supply the installed PGlite runtime path.');
const { db, ids, uuid } = await createHospitalBookingFixture(process.argv[2]);
const metrics = { rpcs: [], diagnostics: 0, failSlotsOnce: false, failSlots: false };
const client = localSupabaseAdapter(db, ids.PATIENT, metrics);
const profile = { id: ids.PATIENT, full_name: 'Sahara Demo Patient', role: 'patient', email: null, avatar_url: null };
const mocks = { '@/lib/supabase/server': { createClient: async () => client }, '@/lib/auth': { requireProfile: async () => profile }, 'next/cache': { revalidatePath() {} }, 'test:console': { error() { metrics.diagnostics++; } } };
const env = { NODE_ENV: 'development', NEXT_PUBLIC_DEMO_MODE: 'true', HOSPITAL_BOOKING_DEMO: 'true' };
const actions = loadServerModule('app/actions/appointments.ts', mocks, env);
const directory = loadServerModule('lib/data/directory.ts', mocks, env);
const appointments = loadServerModule('lib/data/appointments.ts', mocks, env);
await db.exec(`select set_config('request.jwt.claim.sub','${ids.PATIENT}',false);set role authenticated`);
const names = ['getDirectoryBookingDatesAction', 'getDirectoryBookingSlotsAction', 'getAvailableAppointmentSlotsAction', 'bookAppointmentAction', 'rescheduleAppointmentAction', 'cancelAppointmentAction'];
const transport = `const call=async(name,args)=>{const r=await fetch('/fixture-actions/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});if(!r.ok)throw Error('Local fixture failed');return r.json()};\n`
  + names.map(name => `export const ${name}=(...args)=>call('${name}',${name.endsWith('AppointmentAction') ? '[args[0],[...args[1].entries()]]' : 'args'});`).join('\n');
const compiled = await build({ entryPoints: [resolve('tests/flows/hospital-booking-preview.tsx')], write: false, bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' }, plugins: [{ name: 'local-fixture-boundaries', setup(builder) {
  const paths = /^(@\/app\/actions\/(appointments|hospital-booking)|next\/(link|image|navigation)|@\/components\/contacts\/ContactsSection|@\/components\/realtime\/NotificationRealtime|@\/lib\/supabase\/client)$/;
  builder.onResolve({ filter: paths }, args => ({ path: args.path, namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => {
    let contents = transport;
    if (args.path === 'next/link') contents = "import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{...props,href},children)}";
    if (args.path === 'next/image') contents = "import React from 'react';export default function Image({priority,fill,...props}){return React.createElement('img',props)}";
    if (args.path === 'next/navigation') contents = "export const usePathname=()=>location.pathname;export const useRouter=()=>({replace:path=>location.assign(path),refresh:()=>location.reload()})";
    if (args.path.endsWith('NotificationRealtime')) contents = 'export function NotificationRealtime(){return null}';
    if (args.path.endsWith('ContactsSection')) contents = 'export function ContactsSection(){return null}';
    if (args.path.endsWith('supabase/client')) contents = 'export function createClient(){return {auth:{signOut:async()=>({error:null})}}}';
    if (args.path.endsWith('hospital-booking')) contents = "export const getHospitalBookingDirectoryAction=()=>fetch('/fixture-directory').then(r=>r.json())";
    return { contents, loader: 'jsx', resolveDir: process.cwd() };
  });
} }] });
const config = loadTailwindConfig(resolve('tailwind.config.ts'));
const css = await postcss([tailwindcss({ ...config, content: [...config.content, './tests/flows/**/*.tsx'] })]).process(await readFile('app/globals.css', 'utf8'), { from: resolve('app/globals.css') });
const built = (await Promise.all((await readdir('.next/static/css')).filter(file => file.endsWith('.css')).map(file => readFile(resolve('.next/static/css', file), 'utf8')))).join('\n');
const faces = built.match(/@font-face\{[^}]+\}/g)?.join('\n') ?? '';
const variables = [...built.matchAll(/--font-(?:sans|devanagari):[^;}]+/g)].map(match => match[0]).join(';');
const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SaharaCare — Local hospital booking preview</title><link rel="stylesheet" href="/app.css"><script defer src="/app.js"></script></head><body><div id="root"></div></body></html>';
let queue = Promise.resolve();
const serial = operation => { const job = queue.then(operation); queue = job.catch(() => {}); return job; };
async function handle(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1:4176');
  const json = (data, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/app.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(compiled.outputFiles[0].contents); return; }
  if (url.pathname === '/app.css') { res.setHeader('Content-Type', 'text/css'); res.end(faces + '\n' + css.css + '\n:root{' + variables + '}'); return; }
  if (url.pathname === '/images/hospital-booking-placeholder.svg') { res.setHeader('Content-Type', 'image/svg+xml'); res.end(await readFile('public/images/hospital-booking-placeholder.svg')); return; }
  if (/^\/_next\/static\/media\/[a-z0-9.-]+\.woff2$/.test(url.pathname)) { res.setHeader('Content-Type', 'font/woff2'); res.end(await readFile(resolve('.next/static/media', url.pathname.split('/').at(-1)))); return; }
  if (url.pathname === '/fixture-directory') { json(await directory.getHospitalBookingDirectory()); return; }
  if (url.pathname === '/fixture-state') {
    const [visits, matches] = await Promise.all([appointments.getAppointments(), directory.getHospitalBookingDirectory()]);
    if (visits.error || matches.error) throw Error('Fixture read failed');
    json({ profile, appointments: visits.data, matches: matches.data, metrics }); return;
  }
  if (url.pathname === '/fixture-reset') {
    await db.exec(`reset role;delete from private.appointment_booking_requests;delete from public.appointments;update private.directory_affiliations set fee_amount=800 where id='eeeeeeee-1111-4000-8000-000000000005';select set_config('request.jwt.claim.sub','${ids.PATIENT}',false);set role authenticated`);
    metrics.rpcs = []; metrics.failSlotsOnce = false; metrics.failSlots = false; json({ reset: true }); return;
  }
  if (url.pathname === '/fixture-conflict') {
    const slot = url.searchParams.get('start');
    if (!slot || !Number.isFinite(Date.parse(slot))) return json({}, 400);
    await db.exec('reset role');
    await db.query('insert into public.profiles(id,role,account_status,full_name,demo_mode_enabled) values($1,$2,$3,$4,true) on conflict(id) do nothing', [uuid(44), 'patient', 'active', 'Other Demo Patient']);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uuid(44)]);
    await db.exec('set role authenticated');
    await db.query('select public.book_appointment($1,$2,$3,$4,$5,$6)', [uuid(44), ids.ORTHOPEDIST, slot, 'Sahara Demo Bone & Joint Hospital', 'Test conflict', null]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [ids.PATIENT]);
    json({ occupied: true }); return;
  }
  if (url.pathname === '/fixture-fee-change') { await db.exec("reset role;update private.directory_affiliations set fee_amount=850 where id='eeeeeeee-1111-4000-8000-000000000005';set role authenticated"); json({ changed: true }); return; }
  if (url.pathname === '/fixture-slot-error') { metrics.failSlotsOnce = true; json({ armed: true }); return; }
  if (url.pathname === '/fixture-slots-down' || url.pathname === '/fixture-slots-up') { metrics.failSlots = url.pathname.endsWith('down'); json({ failed: metrics.failSlots }); return; }
  if (url.pathname.startsWith('/fixture-actions/')) {
    if (req.method !== 'POST') return json({}, 405);
    const name = url.pathname.split('/').at(-1);
    if (!names.includes(name)) return json({}, 404);
    let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 30000) throw Error('Body too large'); }
    const args = JSON.parse(body);
    if (name.endsWith('AppointmentAction')) { const form = new FormData(); for (const [key, value] of args[1]) form.set(key, value); args[1] = form; }
    json(await actions[name](...args)); return;
  }
  if (url.pathname === '/api/chat') return json({ error: 'AI is outside this fixture. No model called.' }, 503);
  res.setHeader('Content-Type', 'text/html'); res.end(html);
}
const server = createServer((req, res) => { void serial(() => handle(req, res)).catch(error => { console.error('Local fixture failed:', error.code ?? error.name); res.writeHead(500); res.end('Disposable fixture failed.'); }); });
server.listen(4176, '127.0.0.1', () => console.log('Local SQL hospital preview: http://127.0.0.1:4176/patient/appointments — synthetic Auth/transport, no hosted changes.'));
process.on('SIGINT', () => server.close(() => { void db.close().finally(() => process.exit()); }));
