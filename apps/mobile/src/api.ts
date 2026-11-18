import { supabase } from "./supabase";
import { bookingReview, doseWindow, parseQuote, type Appointment, type Dose, type Medication, type Profile, type Provider, type Quote, type Slot, type Specialty } from "./contracts";
import { timedFetch } from "./network";

export class CareError extends Error {
  constructor(public code: string) { super(code); }
}
function client() { if (!supabase) throw new CareError("configuration"); return supabase; }
function checked<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) throw new CareError(["23P01", "23505"].includes(result.error.code ?? "") ? "conflict" : result.error.code === "P0001" ? "stale" : result.error.code === "42501" ? "denied" : "unavailable");
  return result.data;
}
export async function loadProfile(): Promise<Profile> {
  const db = client();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user) throw new CareError("sign_in");
  const profile = checked(await db.from("profiles").select("id,full_name,role,account_status").eq("id", user.id).single()) as Profile;
  if (!profile || profile.account_status !== "active") throw new CareError("denied");
  return profile;
}
export async function medications(patientId: string) {
  return checked(await client().from("medications").select("id,name,dosage,instructions,active,medication_schedules(scheduled_time,days_of_week)").eq("patient_id", patientId).order("created_at")) as Medication[];
}
export async function doses(patientId: string, own: boolean) {
  if (own) {
    checked(await client().rpc("ensure_today_doses"));
    checked(await client().rpc("evaluate_own_due_doses"));
  }
  const { start, end } = doseWindow();
  return checked(await client().from("dose_records").select("id,scheduled_at,status,taken_at,medications(id,name,dosage,instructions)").eq("patient_id", patientId).gte("scheduled_at", start).lt("scheduled_at", end).order("scheduled_at")) as unknown as Dose[];
}
export async function takeDose(id: string) { return checked(await client().rpc("mark_dose_as_taken", { target_dose_id: id })); }
export async function saveMedicine(input: { id?: string; name: string; dosage: string; instructions: string; times: string[]; days: number[] }) {
  return checked(await client().rpc("save_patient_medication", {
    medication_id: input.id ?? null, medication_name: input.name.trim(), medication_dosage: input.dosage.trim(),
    medication_instructions: input.instructions.trim(), medication_active: true,
    scheduled_times: input.times, schedule_days: input.days,
  }));
}
export async function setMedicineActive(id: string, active: boolean) {
  const profile = await loadProfile();
  if (profile.role !== "patient") throw new CareError("denied");
  const rows = checked(await client().from("medications").update({ active }).eq("id", id).eq("patient_id", profile.id).select("id"));
  if (!rows?.length) throw new CareError("denied");
}
export async function appointments(profile: Profile, patientId?: string) {
  let query = client().from("appointments").select("id,patient_id,doctor_id,facility,purpose,starts_at,ends_at,status,booking_time_zone,booked_fee_amount,booked_currency,doctor:profiles!appointments_doctor_id_fkey(full_name),patient:profiles!appointments_patient_id_fkey(full_name)").order("starts_at");
  if (profile.role === "doctor") query = query.eq("doctor_id", profile.id);
  else if (profile.role === "patient") query = query.eq("patient_id", profile.id);
  else if (profile.role === "caregiver" && patientId) query = query.eq("patient_id", patientId);
  else throw new CareError("denied");
  return checked(await query) as unknown as Appointment[];
}
export async function cancelAppointment(id: string) { return checked(await client().rpc("cancel_appointment", { target_appointment_id: id })); }
export async function specialties() { return checked(await client().rpc("get_directory_specialties")) as Specialty[]; }
export async function providers(specialtyId: string) {
  const rows = checked(await client().rpc("get_directory_matches", { requested_specialty_ids: [specialtyId], requested_provider_type: "doctor", requested_provider_id: null })) as Provider[];
  if (!Array.isArray(rows) || rows.some(row => row.is_demo === true || row.specialty_id !== specialtyId)) throw new CareError("invalid_response");
  return rows;
}
export async function available(provider: Provider, day: string, patientId: string) {
  const result = checked(await client().rpc("get_directory_booking_slots", { provider_id: provider.provider_id, affiliation_id: provider.affiliation_id, specialty_id: provider.specialty_id, appointment_date: day, requested_patient_id: patientId }));
  const quote = parseQuote(result?.quote);
  if (!Array.isArray(result?.slots) || result.slots.some((slot: Slot) => !Number.isFinite(Date.parse(slot.starts_at)) || !Number.isFinite(Date.parse(slot.ends_at)))) throw new CareError("invalid_response");
  return { quote, slots: (result.slots as Slot[]).filter(slot => Date.parse(slot.starts_at) > Date.now()) };
}
export async function book(quote: Quote, slot: Slot, patientId: string, purpose: string, requestId: string) {
  // DB rechecks auth.uid(), active role, accepted caregiver link, eligibility, fee,
  // slot/exception/duration, conflicts and request ID inside the existing transaction.
  const result = checked(await client().rpc("book_appointment", {
    appointment_patient_id: patientId, appointment_doctor_id: quote.doctorId,
    appointment_starts_at: slot.starts_at, appointment_facility: quote.facilityName,
    appointment_purpose: purpose.trim(), appointment_note: null,
    booking_review: bookingReview(quote, requestId),
  }));
  if (!result || typeof result.appointment_id !== "string" || !["requested", "confirmed"].includes(result.status)) throw new CareError("invalid_response");
  return result as { appointment_id: string; status: "requested" | "confirmed"; replayed?: boolean };
}
export async function links(profile: Profile) {
  const column = profile.role === "patient" ? "patient_id" : "caregiver_id";
  return checked(await client().from("caregiver_links").select("id,patient_id,caregiver_id,status").eq(column, profile.id)) as { id: string; patient_id: string; caregiver_id: string; status: string }[];
}
export async function publicNames(ids: string[]) {
  if (!ids.length) return [];
  return checked(await client().from("profiles").select("id,full_name").in("id", ids)) as { id: string; full_name: string }[];
}
export async function requestLink(code: string) { return checked(await client().rpc("request_caregiver_link", { patient_code: code.trim().toUpperCase() })); }
export async function approveLink(id: string, patientId: string) {
  const rows = checked(await client().from("caregiver_links").update({ status: "accepted" }).eq("id", id).eq("patient_id", patientId).eq("status", "pending").select("id"));
  if (!rows?.length) throw new CareError("denied");
}
export async function notifications(id: string) {
  return checked(await client().from("notifications").select("id,title,message,read,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(50)) as { id: string; title: string; message: string; read: boolean; created_at: string }[];
}
export async function markRead(id: string, userId: string) {
  checked(await client().from("notifications").update({ read: true }).eq("id", id).eq("user_id", userId));
}
export async function linkingCode(id: string) {
  return checked(await client().from("profiles").select("linking_code").eq("id", id).single())?.linking_code as string | null;
}
export async function removeLink(id: string) { checked(await client().from("caregiver_links").delete().eq("id", id)); }
export async function replacementSlots(appointment: Appointment, day: string) {
  return checked(await client().rpc("get_available_appointment_slots", { target_doctor_id: appointment.doctor_id, appointment_date: day })) as Slot[];
}
export async function reschedule(id: string, startsAt: string) { return checked(await client().rpc("reschedule_appointment", { target_appointment_id: id, replacement_starts_at: startsAt })); }
export async function guide(symptoms: string, patientId: string, signal?: AbortSignal) {
  const origin = process.env.EXPO_PUBLIC_API_URL;
  if (!origin || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)) throw new CareError("api_configuration");
  const { data: { session } } = await client().auth.getSession();
  if (!session) throw new CareError("sign_in");
  const response = await timedFetch(`${origin}/api/mobile/booking-guidance`, {
    method: "POST", headers: { "Authorization": `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "booking_guidance", action: "guide", inputMode: "text", symptoms, patientId }),
    signal,
  }, 30000);
  const result = await response.json();
  if (result?.status === "emergency" || result?.status === "urgent") return result as { status: string; providers: Provider[] };
  if (!response.ok || !Array.isArray(result.providers)) throw new CareError(result?.status === "review_required" ? "review_required" : "unavailable");
  return result as { status: string; providers: Provider[] };
}
