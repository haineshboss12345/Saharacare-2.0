import { createDemoId, DEMO_DOCTORS, DEMO_TIMES, initialDemoState, type DemoState } from "./services";

export const DEMO_WORKSPACE_KEY = "saharacare-services-demo-v2";
export const DEMO_RETENTION_MS = 8 * 60 * 60 * 1000;
export type DemoMedicine = { id: string; name: string; dose: string; time: string; takenOn: string | null };
export type DemoWorkspace = {
  version: 2; id: string; savedAt: number; state: DemoState; lab: number; pastRecord: boolean;
  followups: string[]; replies: string[]; payLater: string[]; medicines: DemoMedicine[];
};
export function initialDemoWorkspace(now = Date.now()): DemoWorkspace {
  return { version: 2, id: createDemoId(), savedAt: now, state: initialDemoState(), lab: 0, pastRecord: false, followups: [], replies: [], payLater: [], medicines: [
    { id: "demo-med-a", name: "DEMO medicine A", dose: "DEMO dose", time: DEMO_TIMES[0], takenOn: null },
  ] };
}
const text = (value: unknown, max: number) => typeof value === "string" && value.length > 0 && value.length <= max;
const time = (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
export function readDemoWorkspace(raw: string | null, now = Date.now()): DemoWorkspace | null {
  if (!raw || raw.length > 150000) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || value.version !== 2 || !text(value.id, 100) || !Number.isFinite(value.savedAt)
      || value.savedAt > now + 60000 || value.savedAt < now - DEMO_RETENTION_MS
      || !Number.isInteger(value.lab) || value.lab < 0 || value.lab > 2 || typeof value.pastRecord !== "boolean") return null;
    const state = value.state;
    if (!state || !Number.isInteger(state.wallet) || state.wallet < 0 || state.wallet > 2000 || !Array.isArray(state.bookings) || state.bookings.length > 100 || !Array.isArray(state.payments) || state.payments.length > 100) return null;
    const ids = new Set<string>();
    for (const booking of state.bookings) {
      if (!booking || !text(booking.id, 100) || ids.has(booking.id) || !text(booking.requestId, 100)
        || !DEMO_DOCTORS.some(doctor => doctor.id === booking.doctorId) || !date(booking.day) || !time(booking.time)
        || !["self", "family"].includes(booking.person) || !["hospital", "video"].includes(booking.mode)
        || !["requested", "confirmed", "cancelled", "completed"].includes(booking.status)
        || !(booking.token === null || Number.isInteger(booking.token) && booking.token >= 101)
        || !Number.isInteger(booking.queueAhead) || booking.queueAhead < 0 || booking.queueAhead > 3
        || !(booking.completedAt === null || Number.isFinite(booking.completedAt))
        || booking.status === "completed" && booking.completedAt === null) return null;
      ids.add(booking.id);
    }
    const paymentIds = new Set<string>();
    for (const payment of state.payments) {
      const booking = state.bookings.find((item: { id: string }) => item.id === payment?.bookingId);
      const doctor = DEMO_DOCTORS.find(item => item.id === booking?.doctorId);
      if (!payment || !doctor || paymentIds.has(payment.bookingId) || payment.currency !== "NPR"
        || !["esewa", "khalti", "ime", "connectips", "card", "wallet"].includes(payment.method)
        || ![doctor.fee, doctor.fee * 0.9].includes(payment.amount)
        || payment.refunded !== undefined && typeof payment.refunded !== "boolean") return null;
      paymentIds.add(payment.bookingId);
    }
    const walletSpent = state.payments.reduce((sum: number, payment: { method: string; refunded?: boolean; amount: number }) => sum + (payment.method === "wallet" && !payment.refunded ? payment.amount : 0), 0);
    if (state.wallet !== 2000 - walletSpent) return null;
    for (const key of ["followups", "replies", "payLater"]) if (!Array.isArray(value[key]) || value[key].length > 100 || !value[key].every((id: unknown) => typeof id === "string" && ids.has(id))) return null;
    if (!Array.isArray(value.medicines) || value.medicines.length > 30 || !value.medicines.every((medicine: DemoMedicine) => medicine && text(medicine.id, 100) && text(medicine.name, 60) && text(medicine.dose, 50) && time(medicine.time) && (medicine.takenOn === null || date(medicine.takenOn)))) return null;
    return value as DemoWorkspace; // Validated, demo-only; never used for live authority.
  } catch { return null; }
}
export function saveDemoMedicine(list: DemoMedicine[], draft: Pick<DemoMedicine, "name" | "dose" | "time">, editingId?: string) {
  const normalized = { name: draft.name.trim(), dose: draft.dose.trim(), time: draft.time };
  if (!text(normalized.name, 60) || !text(normalized.dose, 50) || !time(normalized.time) || (!editingId && list.length >= 30) || editingId && !list.some(item => item.id === editingId)) return null;
  const medicine = { ...normalized, id: editingId ?? createDemoId(), takenOn: null };
  return editingId ? list.map(item => item.id === editingId ? medicine : item) : [...list, medicine];
}
