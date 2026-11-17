begin;

-- This migration never enables samples or names a hosted project. Only a trusted
-- test seed may set these internal values after explicitly verifying its target.
alter table private.hospital_booking_demo_config
  add column test_project_ref text check(test_project_ref ~ '^[a-z0-9]{20}$'),
  add column test_expires_at timestamptz,
  add constraint hospital_sample_environment_check check(
    (test_project_ref is null and test_expires_at is null)
    or (test_project_ref is not null and test_expires_at is not null));

create function private.can_use_hospital_samples() returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare config private.hospital_booking_demo_config; actor public.profiles; issuer text;
begin
  select * into config from private.hospital_booking_demo_config where singleton for share;
  select * into actor from public.profiles where id=(select auth.uid());
  if not coalesce(config.enabled,false) or actor.id is null or actor.account_status<>'active'
    or actor.role not in('patient','caregiver') then return false; end if;
  -- Backwards-compatible isolated local fixtures. No ordinary patient is
  -- admitted here, and no browser-submitted demo flag is consulted.
  if config.test_project_ref is null then return actor.demo_mode_enabled; end if;
  issuer:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)->>'iss';
  return coalesce(config.test_expires_at>clock_timestamp()
    and issuer='https://'||config.test_project_ref||'.supabase.co/auth/v1',false);
end;
$$;
revoke all on function private.can_use_hospital_samples() from public,anon,authenticated,service_role;

create or replace function private.get_hospital_booking_demo_matches()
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
  if not private.can_use_hospital_samples() then
    raise exception using errcode='42501',message='Hospital samples are not enabled for this environment.';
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
    and exists(select 1 from private.directory_entitlements e where e.provider_id=p.id and e.is_demo and e.plan='listing'
      and e.payment_status='pending' and e.starts_at<=cutoff and e.ends_at>cutoff)
    and exists(select 1 from private.directory_entitlements e where e.provider_id=f.id and e.is_demo and e.plan='listing'
      and e.payment_status='pending' and e.starts_at<=cutoff and e.ends_at>cutoff)
  order by f.display_name,p.display_name,s.id limit 200;
end;
$$;

create or replace function private.get_booking_directory_matches(requested_provider_id uuid,requested_affiliation_id uuid,requested_specialty_id text)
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
  if exists(select 1 from private.directory_providers p where p.id=requested_provider_id and p.is_demo) then
    if private.can_use_hospital_samples() then
      return query select m.* from private.get_hospital_booking_demo_matches() m
        where m.provider_id=requested_provider_id and m.affiliation_id=requested_affiliation_id and m.specialty_id=requested_specialty_id;
    end if;
  elsif not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.demo_mode_enabled) then
    return query select m.* from private.get_eligible_directory_matches(array[requested_specialty_id],'doctor',requested_provider_id) m
      where m.affiliation_id=requested_affiliation_id;
  end if;
end;
$$;

-- Protect the older six-argument/direct booking path too. Existing ownership,
-- actor auditing, slot/calendar checks, exclusions and RLS are not changed.
create function private.check_sample_appointment_environment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from private.directory_providers p where p.doctor_profile_id=new.doctor_id and p.is_demo)
    and not private.can_use_hospital_samples() then
    raise exception using errcode='42501',message='Sample appointments require the configured test environment.';
  end if;
  return new;
end;
$$;
revoke all on function private.check_sample_appointment_environment() from public,anon,authenticated,service_role;
create trigger b_sample_appointment_environment before insert or update of doctor_id,patient_id,starts_at on public.appointments
for each row execute function private.check_sample_appointment_environment();

-- No new table grants; the existing invoker RPC reaches only the authorized DTO.
revoke all on private.hospital_booking_demo_config from public,anon,authenticated,service_role;
revoke all on function private.get_booking_directory_matches(uuid,uuid,text) from public,anon,authenticated,service_role;
commit;
