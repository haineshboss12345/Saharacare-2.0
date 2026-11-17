import { createClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLocalDemoTarget } from './directory-demo.mjs';

export const hospitalDemoAccounts = [
  ['PATIENT', 'patient', 'Sahara Demo Patient'],
  ['ORTHOPEDIST', 'doctor', 'Dr. Aarav Demo'],
  ['DERMATOLOGIST', 'doctor', 'Dr. Priya Demo'],
];
export async function provisionHospitalDemoUsers(admin, password, accounts = hospitalDemoAccounts) {
  const users = [];
  for (let page = 1; page <= 100; page++) {
    const result = await admin.listUsers({ page, perPage: 100 });
    if (result.error) throw Error('Could not inspect local demo accounts.');
    users.push(...result.data.users);
    if (result.data.users.length < 100) break;
    if (page === 100) throw Error('Unexpectedly large local account list.');
  }
  const email = key => `${key.toLowerCase()}@hospital-booking-demo.example.invalid`;
  for (const [key] of accounts) {
    const existing = users.find(user => user.email === email(key));
    if (existing && existing.app_metadata?.saharacare_demo !== 'local-hospital-booking-v1') throw Error('Demo email belongs to an unrelated account.');
  }
  const ids = {};
  for (const [key, role, full_name] of accounts) {
    let user = users.find(user => user.email === email(key));
    if (!user) {
      const result = await admin.createUser({ email: email(key), password, email_confirm: true,
        user_metadata: { role, full_name }, app_metadata: { saharacare_demo: 'local-hospital-booking-v1' } });
      if (result.error || !result.data.user) throw Error('Local Auth provisioning failed; retry safely.');
      user = result.data.user;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)) throw Error('Invalid Auth UUID.');
    ids[key] = user.id;
  }
  return ids;
}
async function main() {
  if (process.argv[2] === '--prepare-test') {
    const nextEnv = (await import('@next/env')).default;
    nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
    const ref = process.argv[4];
    // This target was expressly confirmed TEST by the owner. Never infer a new
    // project's classification just from its name or a command-line flag.
    if (process.argv[3] !== '--test-project' || ref !== 'hyhvcnpbuakwaxoyenyw'
      || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname !== `${ref}.supabase.co`) throw Error('Explicitly authorized test-project target required.');
    const credentialFile = resolve('.env.hospital-test-accounts.local');
    const credentials = await readFile(credentialFile, 'utf8');
    const password = process.env.DEMO_ACCOUNT_PASSWORD || credentials.match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)?.[1]?.trim();
    if (!password || password.length < 20) throw Error('A private sample-account password is required; never print it.');
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const accounts = [...hospitalDemoAccounts, ['OTHER_PATIENT','patient','Sahara Unrelated Sample Patient'], ['CAREGIVER','caregiver','Sahara Linked Sample Caregiver'], ['OTHER_CAREGIVER','caregiver','Sahara Unrelated Sample Caregiver'], ['OTHER_DOCTOR','doctor','Sahara Unrelated Sample Doctor']];
    const ids = await provisionHospitalDemoUsers(client.auth.admin, password, accounts);
    let sql = (await readFile(new URL('../../supabase/demo/hospital-booking.sql', import.meta.url), 'utf8')).replaceAll('\r', '');
    for (const [key, id] of Object.entries(ids)) sql = sql.replaceAll(`__${key}_ID__`, id);
    if ((sql.match(/^begin;$/gm) ?? []).length !== 1 || (sql.match(/^commit;$/gm) ?? []).length !== 1) throw Error('Unexpected seed transaction boundaries.');
    sql = sql.replace(/^begin;$/m, '').replace(/^commit;$/m, '');
    sql = `begin;\n${sql}\n
      update public.profiles set demo_mode_enabled=false where id='${ids.PATIENT}';
      update public.profiles set demo_mode_enabled=true where id='${ids.OTHER_DOCTOR}';
      update private.hospital_booking_demo_config set test_project_ref='${ref}',test_expires_at=now()+interval '30 days',enabled=true where singleton;
      insert into public.caregiver_links(id,patient_id,caregiver_id,status)
        values('eeeeeeee-1111-4000-8000-000000000031','${ids.PATIENT}','${ids.CAREGIVER}','accepted')
        on conflict(patient_id,caregiver_id) do nothing;
      commit;`;
    const workdir = await mkdtemp(join(tmpdir(), 'saharacare-hosted-hospital-seed-'));
    const file = join(workdir, 'seed.sql'); await writeFile(file, sql);
    console.log(JSON.stringify({ project: ref, ids, sqlFile: file, credentialFile, note: 'Auth accounts ready; apply this reviewed seed to the verified TEST project only. No passwords or keys are logged.' }));
    return;
  }
  validateLocalDemoTarget(process.env.DEMO_SUPABASE_URL, process.env.DEMO_ACCOUNT_PASSWORD,
    process.argv.length === 3 && process.argv[2] === '--local-demo');
  const cli = process.env.SUPABASE_CLI || 'supabase';
  const status = spawnSync(cli, ['status', '--output', 'json'], { encoding: 'utf8', windowsHide: true });
  if (status.error || status.status !== 0) throw Error('Start the isolated local Supabase stack first.');
  const local = JSON.parse(status.stdout);
  if (local.API_URL !== 'http://127.0.0.1:54321' || !local.SERVICE_ROLE_KEY) throw Error('Local target cannot be verified.');
  const client = createClient(local.API_URL, local.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ids = await provisionHospitalDemoUsers(client.auth.admin, process.env.DEMO_ACCOUNT_PASSWORD);
  let sql = await readFile(new URL('../../supabase/demo/hospital-booking.sql', import.meta.url), 'utf8');
  for (const [key, id] of Object.entries(ids)) sql = sql.replaceAll(`__${key}_ID__`, id);
  const workdir = await mkdtemp(join(tmpdir(), 'saharacare-hospital-seed-'));
  const file = join(workdir, 'seed.sql');
  await writeFile(file, sql);
  const seeded = spawnSync(cli, ['db', 'query', '--local', '--file', file], { encoding: 'utf8', windowsHide: true });
  if (seeded.error || seeded.status !== 0) throw Error('Local seed failed. Check ordered migrations; dedicated Auth users are safe to reuse.');
  console.log('Two fictional hospital/doctor pairs ready. Sign in as patient@hospital-booking-demo.example.invalid with your supplied password. No real credentials, payment or hosted data changed.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
