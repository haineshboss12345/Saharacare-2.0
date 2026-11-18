export type Language = "en" | "ne";
export type Profile = { id: string; full_name: string; role: "patient" | "caregiver" | "doctor" | "admin"; account_status: string };
export type Medication = { id: string; name: string; dosage: string; instructions: string | null; active: boolean; medication_schedules?: { scheduled_time: string; days_of_week: number[] }[] };
export type Dose = { id: string; scheduled_at: string; status: string; taken_at: string | null; medications: Medication };
export type Appointment = { id: string; patient_id: string; doctor_id: string; facility: string; purpose: string; starts_at: string; ends_at: string; status: string; booking_time_zone: string | null; booked_fee_amount: number | null; booked_currency: string | null; doctor: { full_name: string } | null; patient: { full_name: string } | null };
export type Specialty = { id: string; name_en: string; name_ne: string };
export type Provider = { provider_id: string; doctor_profile_id: string | null; display_name: string; specialty_id: string; specialty_name_en: string; specialty_name_ne: string; affiliation_id: string | null; facility_name: string | null; facility_id: string | null; fee_amount: number | null; currency: string | null; is_sponsored: boolean; sponsorship_label_en: string | null; sponsorship_label_ne: string | null; is_demo?: boolean };
export type Quote = { providerId: string; affiliationId: string; specialtyId: string; doctorId: string; facilityId: string; providerName: string; facilityName: string; feeAmount: number | null; currency: string | null; timeZone: string };
export type Slot = { starts_at: string; ends_at: string };

export function parseQuote(value: unknown): Quote {
  if (!value || typeof value !== "object") throw new Error("invalid_response");
  const row = value as Record<string, unknown>;
  for (const key of ["providerId", "affiliationId", "doctorId", "facilityId"]) {
    if (typeof row[key] !== "string" || !/^[0-9a-f-]{36}$/i.test(row[key] as string)) throw new Error("invalid_response");
  }
  if (typeof row.specialtyId !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(row.specialtyId)
    || typeof row.providerName !== "string" || !row.providerName || typeof row.facilityName !== "string" || !row.facilityName
    || typeof row.timeZone !== "string" || !row.timeZone
    || !(row.feeAmount === null || (typeof row.feeAmount === "number" && Number.isFinite(row.feeAmount) && row.feeAmount >= 0))
    || !(row.currency === null || (typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency)))
    || (row.feeAmount !== null && row.currency === null)) throw new Error("invalid_response");
  new Intl.DateTimeFormat("en", { timeZone: row.timeZone });
  return { providerId: String(row.providerId), affiliationId: String(row.affiliationId), specialtyId: row.specialtyId,
    doctorId: String(row.doctorId), facilityId: String(row.facilityId), providerName: row.providerName,
    facilityName: row.facilityName, feeAmount: row.feeAmount as number | null, currency: row.currency as string | null, timeZone: row.timeZone };
}
export function bookingReview(quote: Quote, requestId: string) {
  const { doctorId: _doctor, ...review } = quote;
  return { ...review, requestId, confirmed: true as const };
}
export function normalizeDigits(value: string) {
  return value.replace(/[०-९]/g, digit => String("०१२३४५६७८९".indexOf(digit)));
}
export function scheduleTimes(value: string) {
  const times = [...new Set(normalizeDigits(value).split(",").map(time => time.trim()))].sort();
  if (times.length < 1 || times.length > 8 || times.some(time => !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error("invalid_times");
  return times;
}
export function careDay(offset = 0, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (key: string) => parts.find(part => part.type === key)!.value;
  const date = new Date(Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day")) + offset));
  return date.toISOString().slice(0, 10);
}
export function nextDay(value: string) { return new Date(Date.parse(`${value}T00:00:00Z`) + 86400000).toISOString().slice(0, 10); }
export function doseWindow(now = new Date()) {
  // Canonical schedule/dose time zone remains the existing Nepal calendar day.
  const day = careDay(0, now);
  return { start: new Date(`${day}T00:00:00+05:45`).toISOString(), end: new Date(`${nextDay(day)}T00:00:00+05:45`).toISOString() };
}
export function displayInstant(value: string, language: Language, zone = "Asia/Kathmandu") {
  return new Intl.DateTimeFormat(language === "ne" ? "ne-NP-u-nu-deva" : "en-GB", { timeZone: zone, dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
