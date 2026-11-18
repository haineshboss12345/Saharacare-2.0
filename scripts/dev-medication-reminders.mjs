// Explicit local TEST dispatcher. Reuses the existing private cron endpoint;
// only opt-in browser subscriptions can receive notifications. No new delivery system.
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const project = 'hyhvcnpbuakwaxoyenyw';
if (process.argv[2] !== '--test-project' || process.argv[3] !== project
  || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname !== `${project}.supabase.co`
  || !process.env.CRON_SECRET) throw Error('Explicit TEST project and cron configuration required.');
const base = process.env.SAHARACARE_TEST_APP_URL || 'http://127.0.0.1:3001';
if (!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local server required.');
let running = false;
async function dispatch() {
  if (running) return;
  running = true;
  try {
    const response = await fetch(`${base}/api/cron/medication-reminders`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(55000) });
    console.log(JSON.stringify({ event: 'local_reminder_dispatch', status: response.status }));
  } catch { console.error('Local reminder dispatch unavailable; no secrets or patient data logged.'); }
  finally { running = false; }
}
void dispatch();
const timer = setInterval(() => void dispatch(), 60000);
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => { clearInterval(timer); process.exit(0); });
