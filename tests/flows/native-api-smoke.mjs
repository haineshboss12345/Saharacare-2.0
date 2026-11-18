// Read-only integration smoke using existing fictional TEST accounts. No booking,
// medication, schema, production or privilege mutations; no raw responses logged.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = 'hyhvcnpbuakwaxoyenyw';
const base = process.env.SAHARACARE_TEST_APP_URL || 'http://127.0.0.1:3001';
if (process.argv[2] !== '--test-project' || process.argv[3] !== ref
  || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname !== `${ref}.supabase.co`
  || !['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw Error('Explicit TEST project and local API required.');
const password = (await readFile('.env.hospital-test-accounts.local', 'utf8')).match(/^SAHARACARE_SAMPLE_PASSWORD=(.+)$/m)?.[1].trim();
if (!password) throw Error('Existing TEST credentials are missing.');
const clients = [];
let stage = 'anonymous_denials';
async function signIn(name) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await db.auth.signInWithPassword({ email: `${name}@hospital-booking-demo.example.invalid`, password });
  if (result.error) throw Error('TEST sign-in failed. Credentials were not printed.');
  clients.push(db);
  return { db, token: result.data.session.access_token, id: result.data.user.id };
}
async function call(token, input = {}) {
  const response = await fetch(`${base}/api/mobile/booking-guidance`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ mode: 'booking_guidance', action: 'specialties', ...input }), signal: AbortSignal.timeout(30000) });
  const body = await response.json();
  return { status: response.status, body, cache: response.headers.get('cache-control') };
}
try {
  assert.equal((await call()).status, 401);
  assert.equal((await call('a.b.c')).status, 401);
  console.log('PASS native endpoint denies missing and invalid JWTs');
  stage = 'test_sign_in';
  const patient = await signIn('patient'), caregiver = await signIn('caregiver'), unrelated = await signIn('other_patient'), doctor = await signIn('orthopedist');
  stage = 'patient_native_catalog';
  const catalog = await call(patient.token);
  assert.equal(catalog.status, 200); assert.ok(['ready','catalog_empty'].includes(catalog.body.status)); assert.ok(Array.isArray(catalog.body.specialties)); assert.match(catalog.cache, /no-store/);
  console.log(`PASS real patient JWT reaches shared catalog/safety pipeline without web cookies (${catalog.body.specialties.length} live specialties)`);
  stage = 'cross_user_denials';
  assert.equal((await call(patient.token, { patientId: unrelated.id })).status, 403);
  assert.equal((await call(caregiver.token, { patientId: unrelated.id })).status, 403);
  assert.equal((await call(doctor.token)).status, 401);
  console.log('PASS patient cross-user, unrelated caregiver and doctor AI authorization denied');
  stage = 'authorized_appointment_reads';
  for (const account of [patient, caregiver, doctor]) {
    const roleResult = await account.db.from('profiles').select('role,account_status').eq('id', account.id).single();
    assert.equal(roleResult.error, null); assert.equal(roleResult.data.account_status, 'active');
    const filter = account === doctor ? 'doctor_id' : 'patient_id';
    const subject = account === caregiver ? patient.id : account.id;
    const appointments = await account.db.from('appointments').select('id,status').eq(filter, subject).limit(5);
    assert.equal(appointments.error, null);
  }
  console.log('PASS native-equivalent active profiles and RLS-scoped appointment reads with real patient/caregiver/doctor sessions');
  stage = 'live_directory_isolation';
  const live = await patient.db.rpc('get_directory_matches', { requested_specialty_ids: null, requested_provider_type: 'doctor', requested_provider_id: null });
  assert.equal(live.error, null); assert.ok(live.data.every(row => row.is_demo !== true));
  console.log(`PASS live directory isolation (${live.data.length} eligible doctor affiliations; no seeds/entitlements modified)`);
} catch (error) {
  console.error('FAIL native TEST integration:', stage, error?.code || error?.name || 'unknown', typeof error.actual === 'number' ? { actualStatus: error.actual, expectedStatus: error.expected } : {}); process.exitCode = 1;
} finally {
  await Promise.all(clients.map(db => db.auth.signOut({ scope: 'local' })));
}
