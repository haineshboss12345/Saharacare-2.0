begin;

-- Off by default, and never enabled by a migration. The opt-in local seed is
-- the only supplied writer. No browser, admin UI or service-role table grants.
create table private.hospital_booking_demo_config (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
alter table private.hospital_booking_demo_config enable row level security;
revoke all on private.hospital_booking_demo_config from public,anon,authenticated,service_role;
insert into private.hospital_booking_demo_config(singleton,enabled) values(true,false);

create function private.get_hospital_booking_demo_matches()
returns table (
  provider_id uuid, provider_type text, doctor_profile_id uuid, display_name text,
  public_phone text, public_email text, public_address text,
  specialty_id text, specialty_name_en text, specialty_name_ne text,
  affiliation_id uuid, facility_id uuid, facility_name text,
  facility_phone text, facility_address text, fee_amount numeric, currency text,
  is_sponsored boolean, sponsorship_label_en text, sponsorship_label_ne text
)
language plpgsql volatile security definer set search_path='' as $$
declare cutoff timestamptz:=clock_timestamp();
begin
  if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role in('patient','caregiver')
    and p.account_status='active' and p.demo_mode_enabled)
    or not exists(select 1 from private.hospital_booking_demo_config c where c.singleton and c.enabled) then
    raise exception using errcode='42501',message='The isolated hospital demo is not enabled for this account.';
  end if;
  return query
  select p.id,p.provider_type,p.doctor_profile_id,p.display_name,p.public_phone,p.public_email,p.public_address,
    s.id,s.name_en,s.name_ne,a.id,f.id,f.display_name,f.public_phone,f.public_address,a.fee_amount,a.currency,
    false,null::text,null::text
  from private.directory_providers p
  join public.profiles doctor on doctor.id=p.doctor_profile_id and doctor.role='doctor' and doctor.account_status='active' and doctor.demo_mode_enabled
  join private.directory_affiliations a on a.doctor_provider_id=p.id and a.active and a.is_demo and a.approval_status='approved'
  join private.directory_providers f on f.id=a.facility_provider_id and f.provider_type in('hospital','clinic')
    and f.active and f.is_demo and f.approval_status='approved' and f.publication_status='published'
  join private.directory_affiliation_specialties afs on afs.affiliation_id=a.id
  join private.directory_specialties s on s.id=afs.specialty_id and s.active
  join private.directory_provider_specialties ps on ps.provider_id=p.id and ps.specialty_id=s.id
  join private.directory_provider_specialties fs on fs.provider_id=f.id and fs.specialty_id=s.id
  where p.provider_type='doctor' and p.active and p.is_demo and p.approval_status='approved' and p.publication_status='published'
    -- Demo entitlements remain pending: no pretend payment or licensure claim.
    and exists(select 1 from private.directory_entitlements e where e.provider_id=p.id and e.is_demo and e.plan='listing'
      and e.payment_status='pending' and e.starts_at<=cutoff and e.ends_at>cutoff)
    and exists(select 1 from private.directory_entitlements e where e.provider_id=f.id and e.is_demo and e.plan='listing'
      and e.payment_status='pending' and e.starts_at<=cutoff and e.ends_at>cutoff)
  order by f.display_name,p.display_name,s.id limit 200;
end;
$$;
revoke all on function private.get_hospital_booking_demo_matches() from public,anon,authenticated;
grant execute on function private.get_hospital_booking_demo_matches() to authenticated;
create function public.get_hospital_booking_demo_matches() returns jsonb
language sql volatile security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('is_demo',true)),'[]'::jsonb)
  from private.get_hospital_booking_demo_matches() m;
$$;
revoke all on function public.get_hospital_booking_demo_matches() from public,anon,authenticated;
grant execute on function public.get_hospital_booking_demo_matches() to authenticated;

-- Live eligibility remains entirely unchanged. Every booking lookup chooses
-- one mode based on the protected profile, never a submitted demo flag.
create function private.get_booking_directory_matches(requested_provider_id uuid,requested_affiliation_id uuid,requested_specialty_id text)
returns table (
  provider_id uuid, provider_type text, doctor_profile_id uuid, display_name text,
  public_phone text, public_email text, public_address text,
  specialty_id text, specialty_name_en text, specialty_name_ne text,
  affiliation_id uuid, facility_id uuid, facility_name text,
  facility_phone text, facility_address text, fee_amount numeric, currency text,
  is_sponsored boolean, sponsorship_label_en text, sponsorship_label_ne text
)
language plpgsql volatile security definer set search_path='' as $$
begin
  if exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.demo_mode_enabled) then
    return query select m.* from private.get_hospital_booking_demo_matches() m
      where m.provider_id=requested_provider_id and m.affiliation_id=requested_affiliation_id and m.specialty_id=requested_specialty_id;
  else
    return query select m.* from private.get_eligible_directory_matches(array[requested_specialty_id],'doctor',requested_provider_id) m
      where m.affiliation_id=requested_affiliation_id;
  end if;
end;
$$;
revoke all on function private.get_booking_directory_matches(uuid,uuid,text) from public,anon,authenticated;

create or replace function private.lock_directory_booking_match(provider_id uuid,affiliation_id uuid,specialty_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare selected record; facility_zone text;
begin
  perform a.id from private.directory_affiliations a where a.id=affiliation_id for share;
  perform p.id from private.directory_providers p where p.id=provider_id or p.id=(select a.facility_provider_id from private.directory_affiliations a where a.id=affiliation_id) order by p.id for share;
  perform s.id from private.directory_specialties s where s.id=specialty_id for share;
  perform ps.provider_id from private.directory_provider_specialties ps where ps.specialty_id=specialty_id and ps.provider_id in(select p.id from private.directory_providers p where p.id=provider_id or p.id=(select a.facility_provider_id from private.directory_affiliations a where a.id=affiliation_id)) order by ps.provider_id for share;
  perform a.affiliation_id from private.directory_affiliation_specialties a where a.affiliation_id=affiliation_id and a.specialty_id=specialty_id for share;
  perform e.id from private.directory_entitlements e where e.provider_id=provider_id or e.provider_id=(select a.facility_provider_id from private.directory_affiliations a where a.id=affiliation_id) order by e.id for share;
  select m.* into selected from private.get_booking_directory_matches(provider_id,affiliation_id,specialty_id) m limit 1;
  if selected.provider_id is null then raise exception using errcode='P0001',message='The directory listing is no longer eligible. Review a current listing.'; end if;
  select p.booking_time_zone into facility_zone from private.directory_providers p where p.id=selected.facility_id;
  return jsonb_build_object('providerId',selected.provider_id,'doctorId',selected.doctor_profile_id,'providerName',selected.display_name,
    'affiliationId',selected.affiliation_id,'specialtyId',selected.specialty_id,'facilityId',selected.facility_id,
    'facilityName',selected.facility_name,'feeAmount',selected.fee_amount,'currency',selected.currency,'timeZone',facility_zone);
end;
$$;

create or replace function private.get_directory_booking_slots(provider_id uuid,affiliation_id uuid,specialty_id text,appointment_date date,requested_patient_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare actor_role text; subject_id uuid; selected record; quote jsonb; slots jsonb;
begin
  select p.role into actor_role from public.profiles p where p.id=(select auth.uid()) and p.account_status='active';
  subject_id:=case when actor_role='patient' then (select auth.uid()) else requested_patient_id end;
  if actor_role is null or actor_role not in('patient','caregiver') or not private.current_actor_can_manage_patient_appointments(subject_id) then
    raise exception using errcode='42501',message='You cannot book for this patient.'; end if;
  select m.* into selected from private.get_booking_directory_matches(provider_id,affiliation_id,specialty_id) m limit 1;
  if selected.provider_id is null then raise exception using errcode='P0001',message='The directory listing is no longer eligible.'; end if;
  select jsonb_build_object('providerId',selected.provider_id,'doctorId',selected.doctor_profile_id,'providerName',selected.display_name,
    'affiliationId',selected.affiliation_id,'specialtyId',selected.specialty_id,'facilityId',selected.facility_id,'facilityName',selected.facility_name,
    'feeAmount',selected.fee_amount,'currency',selected.currency,'timeZone',p.booking_time_zone) into quote
    from private.directory_providers p where p.id=selected.facility_id;
  select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) into slots from public.get_available_appointment_slots(selected.doctor_profile_id,appointment_date) s
    where not exists(select 1 from public.appointments a where a.patient_id=subject_id and a.status<>'cancelled'
      and a.starts_at<s.ends_at and a.ends_at>s.starts_at);
  return jsonb_build_object('quote',quote,'slots',slots);
end;
$$;
-- CREATE OR REPLACE preserves existing grants. Explicitly restate private boundaries.
revoke all on function private.lock_directory_booking_match(uuid,uuid,text) from public,anon,authenticated;
revoke all on function private.get_directory_booking_slots(uuid,uuid,text,date,uuid) from public,anon,authenticated;
grant execute on function private.get_directory_booking_slots(uuid,uuid,text,date,uuid) to authenticated;
commit;
