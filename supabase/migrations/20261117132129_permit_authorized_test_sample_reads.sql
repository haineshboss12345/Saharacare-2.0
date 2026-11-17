begin;
-- A database-owner opt-in and signed Supabase JWT issuer must agree. Neither
-- URL parameters nor user-editable metadata can switch this environment on.
create function private.hospital_sample_test_environment() returns boolean
language sql volatile security definer set search_path='' as $$
  select exists(select 1 from private.hospital_booking_demo_config c
    where c.singleton and c.enabled and c.test_project_ref is not null and c.test_expires_at>clock_timestamp()
      and coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)->>'iss'
        ='https://'||c.test_project_ref||'.supabase.co/auth/v1');
$$;
revoke all on function private.hospital_sample_test_environment() from public,anon,authenticated,service_role;

-- Retain ALL existing permissive ownership and restrictive admin policies.
-- Extend only their demo-mode parity predicate, for registered sample doctors
-- in the protected TEST project. A doctor can cross parity toward a patient
-- only after an actual assigned appointment exists. Unrelated users still fail
-- the unchanged patient/assigned-doctor/accepted-caregiver ownership policies.
create or replace function private.directory_profile_in_same_mode(target_profile_id uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare actor public.profiles; target public.profiles;
begin
  select * into actor from public.profiles where id=(select auth.uid());
  select * into target from public.profiles where id=target_profile_id;
  if actor.id is null or target.id is null then return false; end if;
  if actor.demo_mode_enabled=target.demo_mode_enabled then return true; end if;
  if actor.account_status<>'active' or actor.role not in('patient','caregiver','doctor')
    or not private.hospital_sample_test_environment() then return false; end if;
  if target.role='doctor' and target.demo_mode_enabled
    and exists(select 1 from private.directory_providers p where p.doctor_profile_id=target.id and p.is_demo) then return true; end if;
  return actor.role='doctor' and actor.demo_mode_enabled
    and exists(select 1 from private.directory_providers p where p.doctor_profile_id=actor.id and p.is_demo)
    and exists(select 1 from public.appointments a where a.doctor_id=actor.id and a.patient_id=target.id);
end;
$$;
-- Existing RLS policies already execute this narrow boolean predicate.
revoke all on function private.directory_profile_in_same_mode(uuid) from public,anon,service_role;
grant execute on function private.directory_profile_in_same_mode(uuid) to authenticated;
commit;
