import "server-only";

import { createClient } from "@/lib/supabase/server";
import { isAppointmentUuid } from "@/lib/appointment-utils";
import { hospitalBookingDemoEnabled, hospitalBookingTestEnabled } from "@/lib/directory/demo-environment";
import { parseDirectoryMatches, parseDirectorySpecialties, type DirectorySpecialty, type DirectoryFilters, type DirectoryMatch } from "@/lib/directory/contracts";

export async function getDirectorySpecialties(client?: Awaited<ReturnType<typeof createClient>>): Promise<{ data: DirectorySpecialty[]; error: string | null }> {
  const supabase = client ?? await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { data: [], error: "Please sign in to browse the directory." };
  const { data, error } = await supabase.rpc("get_directory_specialties");
  const specialties = error ? null : parseDirectorySpecialties(data);
  if (specialties && hospitalBookingTestEnabled()) {
    const samples = await supabase.rpc("get_hospital_booking_demo_matches");
    const rows = samples.error ? null : parseDirectoryMatches(samples.data);
    if (!rows || rows.some(row => row.is_demo !== true)) return { data: [], error: "The specialty catalog is temporarily unavailable." };
    const unique = new Map(specialties.map(row => [row.id, row]));
    for (const row of rows) unique.set(row.specialty_id, { id: row.specialty_id, name_en: row.specialty_name_en, name_ne: row.specialty_name_ne });
    return { data: [...unique.values()], error: null };
  }
  return specialties ? { data: specialties, error: null } : { data: [], error: "The specialty catalog is temporarily unavailable." };
}

export async function getDirectoryMatches(filters: DirectoryFilters = {}, client?: Awaited<ReturnType<typeof createClient>>): Promise<{
  data: DirectoryMatch[];
  error: string | null;
}> {
  if ((filters.specialtyIds !== undefined && (!Array.isArray(filters.specialtyIds)
    || filters.specialtyIds.length > 20
    || filters.specialtyIds.some(id => typeof id !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(id))))
    || (filters.providerType !== undefined && !["doctor", "hospital", "clinic"].includes(filters.providerType))
    || (filters.providerId !== undefined && !isAppointmentUuid(filters.providerId))) {
    return { data: [], error: "Invalid directory filters." };
  }

  const supabase = client ?? await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { data: [], error: "Please sign in to browse the directory." };

  // Eligibility, account activity, expiry and sponsorship are decided once in
  // PostgreSQL using statement_timestamp(), never a caller-supplied timestamp.
  const { data, error } = await supabase.rpc("get_directory_matches", {
    requested_specialty_ids: filters.specialtyIds ?? null,
    requested_provider_type: filters.providerType ?? null,
    requested_provider_id: filters.providerId ?? null,
  });
  if (error) return { data: [], error: "The directory is temporarily unavailable." };
  const matches = parseDirectoryMatches(data);
  if (!matches) return { data: [], error: "The directory is temporarily unavailable." };
  if (hospitalBookingTestEnabled()) {
    const result = await supabase.rpc("get_hospital_booking_demo_matches");
    const samples = result.error ? null : parseDirectoryMatches(result.data);
    if (!samples || samples.some(row => row.is_demo !== true)) return { data: [], error: "The directory is temporarily unavailable." };
    matches.push(...samples.filter(row => (!filters.providerType || row.provider_type === filters.providerType)
      && (!filters.providerId || row.provider_id === filters.providerId)
      && (filters.specialtyIds === undefined || filters.specialtyIds.includes(row.specialty_id))));
  }
  return { data: matches, error: null };
}

/** Shared live eligibility, plus a separately gated fictional catalog only in local/verified TEST. */
export async function getHospitalBookingDirectory(): Promise<{ data: DirectoryMatch[]; error: string | null }> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { data: [], error: "Sign in to view hospitals." };
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("role, account_status, demo_mode_enabled").eq("id", user.id).maybeSingle();
  if (profileError || !profile || profile.account_status !== "active" || !["patient", "caregiver"].includes(profile.role)) {
    return { data: [], error: "Hospital booking is unavailable for this account." };
  }
  if (hospitalBookingTestEnabled()) return getDirectoryMatches({ providerType: "doctor" });
  if (profile.demo_mode_enabled) {
    if (!hospitalBookingTestEnabled() && !hospitalBookingDemoEnabled()) return { data: [], error: "Sample hospital booking is unavailable in this environment." };
    const { data, error } = await supabase.rpc("get_hospital_booking_demo_matches");
    const matches = error ? null : parseDirectoryMatches(data);
    return matches && matches.every(match => match.is_demo === true)
      ? { data: matches, error: null } : { data: [], error: "Hospitals could not be loaded. Please try again." };
  }
  return getDirectoryMatches({ providerType: "doctor" });
}
