-- Explicit LOCAL opt-in only. Never include in migrations or automatic seeds.
-- Auth UUID placeholders are supplied only by the local provisioning script.
begin;
create temporary table hospital_demo_ids(patient uuid,orthopedist uuid,dermatologist uuid) on commit drop;
insert into hospital_demo_ids values('__PATIENT_ID__','__ORTHOPEDIST_ID__','__DERMATOLOGIST_ID__');
do $$
begin
  if (select count(*) from public.profiles p join hospital_demo_ids d on p.id in(d.patient,d.orthopedist,d.dermatologist)
      where (p.id=d.patient and p.role='patient' and p.full_name='Sahara Demo Patient')
         or (p.id=d.orthopedist and p.role='doctor' and p.full_name='Dr. Aarav Demo')
         or (p.id=d.dermatologist and p.role='doctor' and p.full_name='Dr. Priya Demo')) <> 3 then
    raise exception 'Provision dedicated fictional accounts through local Supabase Auth first.';
  end if;
  if exists(select 1 from private.directory_providers where id::text like 'eeeeeeee-1111-4000-8000-%' and not is_demo)
    or exists(select 1 from private.directory_affiliations where id::text like 'eeeeeeee-1111-4000-8000-%' and not is_demo)
    or exists(select 1 from private.directory_entitlements where id::text like 'eeeeeeee-1111-4000-8000-%' and not is_demo) then
    raise exception 'Refusing to overwrite non-demo identities.';
  end if;
  if exists(select 1 from private.directory_providers p,hospital_demo_ids d
    where (p.id='eeeeeeee-1111-4000-8000-000000000001' and p.doctor_profile_id is distinct from d.orthopedist)
      or (p.id='eeeeeeee-1111-4000-8000-000000000002' and p.doctor_profile_id is distinct from d.dermatologist)) then
    raise exception 'Demo doctor identity collision.';
  end if;
  if exists(select 1 from private.directory_providers p where
    (p.id='eeeeeeee-1111-4000-8000-000000000003' and (p.display_name<>'Sahara Demo Bone & Joint Hospital' or p.provider_type<>'hospital'))
    or (p.id='eeeeeeee-1111-4000-8000-000000000004' and (p.display_name<>'Sahara Demo Skin Hospital' or p.provider_type<>'hospital')))
    or exists(select 1 from private.directory_affiliations a where
      (a.id='eeeeeeee-1111-4000-8000-000000000005' and (a.doctor_provider_id<>'eeeeeeee-1111-4000-8000-000000000001' or a.facility_provider_id<>'eeeeeeee-1111-4000-8000-000000000003'))
      or (a.id='eeeeeeee-1111-4000-8000-000000000006' and (a.doctor_provider_id<>'eeeeeeee-1111-4000-8000-000000000002' or a.facility_provider_id<>'eeeeeeee-1111-4000-8000-000000000004'))) then
    raise exception 'Refusing to adopt an unrelated demo hospital or affiliation.';
  end if;
end;
$$;
update public.profiles set demo_mode_enabled=true,account_status='active'
where id in(select patient from hospital_demo_ids union select orthopedist from hospital_demo_ids union select dermatologist from hospital_demo_ids);
select set_config('saharacare.directory_reason','Explicit local hospital booking demo; no clinical verification or payment',true);
insert into private.directory_specialties(id,name_en,name_ne) values
  ('demo-orthopedics','Orthopedics','हाडजोर्नी'),('demo-dermatology','Dermatology','चर्मरोग') on conflict(id) do nothing;
insert into private.directory_providers(id,provider_type,doctor_profile_id,display_name,active,approval_status,verification_status,is_demo,publication_status)
select 'eeeeeeee-1111-4000-8000-000000000001'::uuid,'doctor',orthopedist,'Dr. Aarav Demo',true,'approved','unverified',true,'published' from hospital_demo_ids
union all select 'eeeeeeee-1111-4000-8000-000000000002','doctor',dermatologist,'Dr. Priya Demo',true,'approved','unverified',true,'published' from hospital_demo_ids
union all select 'eeeeeeee-1111-4000-8000-000000000003','hospital',null,'Sahara Demo Bone & Joint Hospital',true,'approved','unverified',true,'published'
union all select 'eeeeeeee-1111-4000-8000-000000000004','hospital',null,'Sahara Demo Skin Hospital',true,'approved','unverified',true,'published'
on conflict(id) do nothing;
insert into private.directory_provider_specialties(provider_id,specialty_id) values
  ('eeeeeeee-1111-4000-8000-000000000001','demo-orthopedics'),('eeeeeeee-1111-4000-8000-000000000003','demo-orthopedics'),
  ('eeeeeeee-1111-4000-8000-000000000002','demo-dermatology'),('eeeeeeee-1111-4000-8000-000000000004','demo-dermatology') on conflict do nothing;
insert into private.directory_affiliations(id,doctor_provider_id,facility_provider_id,active,approval_status,is_demo,fee_amount,currency) values
  ('eeeeeeee-1111-4000-8000-000000000005','eeeeeeee-1111-4000-8000-000000000001','eeeeeeee-1111-4000-8000-000000000003',true,'approved',true,800,'NPR'),
  ('eeeeeeee-1111-4000-8000-000000000006','eeeeeeee-1111-4000-8000-000000000002','eeeeeeee-1111-4000-8000-000000000004',true,'approved',true,600,'NPR') on conflict do nothing;
insert into private.directory_affiliation_specialties(affiliation_id,specialty_id) values
  ('eeeeeeee-1111-4000-8000-000000000005','demo-orthopedics'),('eeeeeeee-1111-4000-8000-000000000006','demo-dermatology') on conflict do nothing;
insert into private.directory_entitlements(id,provider_id,plan,payment_status,starts_at,ends_at,is_demo,payment_reference,internal_notes)
select ('eeeeeeee-1111-4000-8000-'||lpad((10+n)::text,12,'0'))::uuid,
  ('eeeeeeee-1111-4000-8000-'||lpad(n::text,12,'0'))::uuid,'listing','pending',now()-interval '1 day',now()+interval '30 days',true,
  'LOCAL-HOSPITAL-BOOKING-DEMO-'||n,'Fictional permission only. No payment received; no clinical verification.'
from generate_series(1,4) n on conflict(id) do update set starts_at=excluded.starts_at,ends_at=excluded.ends_at
  where private.directory_entitlements.is_demo and private.directory_entitlements.payment_status='pending';
insert into public.doctor_availability_overrides(doctor_id,override_date,override_type,start_time,end_time)
select doctor_id,(statement_timestamp() at time zone 'Asia/Kathmandu')::date+day,'custom_hours','09:00'::time,'12:00'::time
from (select orthopedist as doctor_id from hospital_demo_ids union select dermatologist from hospital_demo_ids) doctors
cross join generate_series(1,14) days(day)
where not exists(select 1 from public.doctor_availability_overrides o where o.doctor_id=doctors.doctor_id
  and o.override_date=(statement_timestamp() at time zone 'Asia/Kathmandu')::date+day and o.override_type='custom_hours'
  and o.start_time='09:00'::time and o.end_time='12:00'::time) on conflict do nothing;
update private.hospital_booking_demo_config set enabled=true where singleton;
-- Small newly seeded catalogs do not reach auto-analyze thresholds. Without
-- fresh statistics the multi-join eligibility plan can time out in week reads.
analyze private.directory_specialties;
analyze private.directory_providers;
analyze private.directory_provider_specialties;
analyze private.directory_affiliations;
analyze private.directory_affiliation_specialties;
analyze private.directory_entitlements;
analyze public.doctor_availability_overrides;
commit;
