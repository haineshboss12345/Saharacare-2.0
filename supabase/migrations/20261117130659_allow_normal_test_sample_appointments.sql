begin;
-- Keep the original isolation trigger and all booking/RLS checks. Only the
-- protected, issuer-bound TEST environment can mix an ordinary test patient
-- with a registered fictional sample doctor. This never grants live eligibility.
create or replace function private.enforce_directory_demo_booking()
returns trigger language plpgsql security definer set search_path='' as $$
declare patient_demo boolean; doctor_demo boolean; actor_demo boolean;
begin
  select demo_mode_enabled into patient_demo from public.profiles where id=new.patient_id;
  select demo_mode_enabled into doctor_demo from public.profiles where id=new.doctor_id;
  select demo_mode_enabled into actor_demo from public.profiles where id=(select auth.uid());
  if doctor_demo and exists(select 1 from private.directory_providers p where p.doctor_profile_id=new.doctor_id and p.is_demo)
    and private.can_use_hospital_samples() then return new; end if;
  if coalesce(patient_demo,false) <> coalesce(doctor_demo,false)
    or coalesce(patient_demo,false) <> coalesce(actor_demo,false)
  then raise exception using errcode='42501',message='Demo appointments must use isolated demo accounts.'; end if;
  return new;
end;
$$;
revoke all on function private.enforce_directory_demo_booking() from public,anon,authenticated,service_role;
commit;
