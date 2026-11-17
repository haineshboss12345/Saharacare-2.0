// Isolated real PostgreSQL functions/RLS. Auth and multi-session races are NOT covered.
import assert from 'node:assert/strict';
import { createHospitalBookingFixture } from './fixtures/hospital-booking-db.mjs';
const { db, seed, ids, date, uuid } = await createHospitalBookingFixture(process.argv[2]);
let checks = 0;
const owner = () => db.exec('reset role');
const actor = async id => { await owner(); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? '']); await db.exec('set role authenticated'); };
const check = async (label, fn) => { await fn(); console.log(`PASS ${++checks}: ${label}`); };
const rejects = async (fn, code) => { try { await fn(); assert.fail('Expected database denial'); } catch (error) { assert.equal(error.code, code, error.message); } };
let quote, start, request;
try {
  await check('seed twice preserves exactly two intended doctor/hospital pairs, fees and calendars', async () => {
    await db.exec(seed);
    const providers = (await db.query("select display_name,verification_status from private.directory_providers where id::text like 'eeeeeeee-1111-4000-8000-%' order by id")).rows;
    assert.equal(providers.length,4); assert.ok(providers.every(p => p.verification_status==='unverified'));
    assert.deepEqual(providers.map(p=>p.display_name), ['Dr. Aarav Demo','Dr. Priya Demo','Sahara Demo Bone & Joint Hospital','Sahara Demo Skin Hospital']);
    assert.equal((await db.query("select count(*)::int as n from private.directory_affiliations where is_demo")).rows[0].n,2);
    assert.equal((await db.query("select count(*)::int as n from public.doctor_availability_overrides where doctor_id in($1,$2)",[ids.ORTHOPEDIST,ids.DERMATOLOGIST])).rows[0].n,28);
    assert.equal((await db.query("select count(*)::int as n from private.directory_entitlements where is_demo and payment_status='paid'")).rows[0].n,0);
  });
  await check('non-demo and unauthenticated users cannot read or book demo; live directory stays unchanged', async () => {
    await actor(uuid(1));
    await rejects(()=>db.query('select public.get_hospital_booking_demo_matches()'),'42501');
    const live=(await db.query('select * from public.get_directory_matches(null,null,null)')).rows;
    assert.ok(live.length>0);assert.ok(live.every(row=>!row.display_name.includes('Demo')));
    await rejects(()=>db.query('select public.get_directory_booking_slots($1,$2,$3,$4,$5)', ['eeeeeeee-1111-4000-8000-000000000001','eeeeeeee-1111-4000-8000-000000000005','demo-orthopedics',date,uuid(1)]),'P0001');
    await actor(null);await rejects(()=>db.query('select public.get_hospital_booking_demo_matches()'),'42501');
  });
  await check('protected demo read gives two affiliations and actual Kathmandu availability/fee', async () => {
    await actor(ids.PATIENT);
    const rows=(await db.query('select public.get_hospital_booking_demo_matches() as rows')).rows[0].rows;
    assert.equal(rows.length,2);assert.ok(rows.every(row=>row.is_demo&&!row.is_sponsored));
    assert.deepEqual(rows.map(row=>Number(row.fee_amount)),[800,600]);
    const data=(await db.query('select public.get_directory_booking_slots($1,$2,$3,$4,$5) as value', [rows[0].provider_id,rows[0].affiliation_id,rows[0].specialty_id,date,ids.PATIENT])).rows[0].value;
    quote=data.quote;start=data.slots[0].starts_at;
    assert.equal(data.slots.length,6);assert.equal(quote.timeZone,'Asia/Kathmandu');assert.equal(quote.feeAmount,800);
    const {doctorId,...fields}=quote;request={...fields,confirmed:true,requestId:uuid(501)};
  });
  const book=(overrides={})=>db.query('select public.book_appointment($1,$2,$3,$4,$5,$6,$7::jsonb) as value', [overrides.patient??ids.PATIENT,quote.doctorId,overrides.start??start,quote.facilityName,'Regular checkup','Visit type: First visit (self-reported).',JSON.stringify(overrides.review??request)]).then(result=>result.rows[0].value);
  await check('explicit reviewed booking persists in existing appointments; retries reuse same ID', async () => {
    const first=await book();assert.equal(first.status,'requested');assert.equal(first.replayed,false);
    const replay=await book();assert.equal(replay.appointment_id,first.appointment_id);assert.equal(replay.replayed,true);
    await owner();const saved=(await db.query('select * from public.appointments where id=$1',[first.appointment_id])).rows[0];
    assert.equal(saved.doctor_id,ids.ORTHOPEDIST);assert.equal(saved.patient_id,ids.PATIENT);assert.equal(Number(saved.booked_fee_amount),800);
  });
  await check('conflicting retry, impersonated patient and changed fee are rejected', async () => {
    await actor(ids.PATIENT);
    await rejects(()=>book({review:{...request,requestId:uuid(502)}}),'23P01');
    await rejects(()=>book({patient:uuid(5),review:{...request,requestId:uuid(503)}}),'42501');
    await rejects(()=>book({review:{...request,requestId:uuid(504),feeAmount:1}}),'P0001');
  });
  await check('turning off demo closes all demo reads and new quotes; demo rows remain hidden from live', async () => {
    await owner();await db.exec('update private.hospital_booking_demo_config set enabled=false');
    await actor(ids.PATIENT);await rejects(()=>db.query('select public.get_hospital_booking_demo_matches()'),'42501');
    await rejects(()=>db.query('select public.get_directory_booking_slots($1,$2,$3,$4,$5)',[quote.providerId,quote.affiliationId,quote.specialtyId,date,ids.PATIENT]),'P0001');
    await actor(uuid(1));assert.ok((await db.query('select * from public.get_directory_matches(null,null,null)')).rows.every(row=>!row.display_name.includes('Demo')));
  });
  await check('private configuration and booking helpers have no public EXECUTE or table privileges', async () => {
    await owner();
    const grants=(await db.query("select p.proname from pg_proc p,lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.proname in('get_hospital_booking_demo_matches','get_booking_directory_matches','lock_directory_booking_match') and a.grantee=0 and a.privilege_type='EXECUTE'")).rows;
    assert.deepEqual(grants,[]);
    await actor(ids.PATIENT);await rejects(()=>db.query('select * from private.hospital_booking_demo_config'),'42501');
  });
  await check('verified TEST issuer permits ordinary patients without granting paid or verified status', async () => {
    await owner(); await db.exec("update private.hospital_booking_demo_config set enabled=true,test_project_ref='abcdefghijklmnopqrst',test_expires_at=now()+interval '1 day'");
    await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({iss:'https://abcdefghijklmnopqrst.supabase.co/auth/v1'})]);
    await actor(uuid(1));
    const rows=(await db.query('select public.get_hospital_booking_demo_matches() as rows')).rows[0].rows; assert.equal(rows.length,2);
    const data=(await db.query('select public.get_directory_booking_slots($1,$2,$3,$4,$5) as value',[rows[1].provider_id,rows[1].affiliation_id,rows[1].specialty_id,date,uuid(1)])).rows[0].value;
    const {doctorId,...fields}=data.quote;
    const saved=(await db.query('select public.book_appointment($1,$2,$3,$4,$5,$6,$7::jsonb) as value',[uuid(1),doctorId,data.slots[0].starts_at,data.quote.facilityName,'Sample test','Sample only',JSON.stringify({...fields,requestId:uuid(601),confirmed:true})])).rows[0].value;
    assert.equal((await db.query('select count(*)::int n from public.appointments where id=$1',[saved.appointment_id])).rows[0].n,1);
    await actor(doctorId);assert.equal((await db.query('select count(*)::int n from public.appointments where id=$1',[saved.appointment_id])).rows[0].n,1);
    await actor(uuid(5));assert.equal((await db.query('select count(*)::int n from public.appointments where id=$1',[saved.appointment_id])).rows[0].n,0);
  });
  await check('wrong/expired issuer cannot opt into samples with browser metadata; live eligibility remains separate', async () => {
    await owner();await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({iss:'https://production.example.com/auth/v1',user_metadata:{demo:true}})]);
    await actor(uuid(1));await rejects(()=>db.query('select public.get_hospital_booking_demo_matches()'),'42501');
    await owner();await db.exec("update private.hospital_booking_demo_config set test_expires_at=now()-interval '1 minute'");
    await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({iss:'https://abcdefghijklmnopqrst.supabase.co/auth/v1'})]);
    await actor(uuid(1));await rejects(()=>db.query('select public.get_hospital_booking_demo_matches()'),'42501');
    assert.ok((await db.query('select * from public.get_directory_matches(null,null,null)')).rows.every(row=>!row.display_name.includes('Demo')));
  });
  console.log(`${checks} hospital-booking SQL checks passed. Disposable Postgres only; real hosted tests run separately.`);
} finally { await db.close(); }
