// Fictional demo fixtures. Never use as clinical or billing data.
export const DEMO_ZONE = "Asia/Kathmandu";
export const DEMO_SPECIALTIES = ["general", "bones", "skin", "heart", "child", "women", "ent", "eyes", "neuro", "mental", "dental", "diabetes", "lungs", "digestive", "urology"] as const;
export type DemoSpecialty = typeof DEMO_SPECIALTIES[number];
export type DemoDoctor = { id: string; name: { en: string; ne: string }; specialty: DemoSpecialty; hospital: string; fee: number };
export const DEMO_DOCTORS = [
  { id: "demo-anita", name: { en: "Dr. Anita Demo", ne: "डा. अनिता डेमो" }, specialty: "general", hospital: "demo-river", fee: 600 },
  { id: "demo-bimal", name: { en: "Dr. Bimal Demo", ne: "डा. विमल डेमो" }, specialty: "bones", hospital: "demo-hill", fee: 800 },
  { id: "demo-chandra", name: { en: "Dr. Chandra Demo", ne: "डा. चन्द्र डेमो" }, specialty: "skin", hospital: "demo-river", fee: 700 },
  ...DEMO_SPECIALTIES.slice(3).map((specialty, index) => ({ id: `demo-specialist-${index + 4}`, name: { en: `Dr. Demo ${index + 4}`, ne: `डा. डेमो ${index + 4}` }, specialty, hospital: index % 2 ? "demo-hill" : "demo-river", fee: 600 + index % 3 * 100 })),
] satisfies DemoDoctor[];
export const DEMO_HOSPITALS = [
  { id: "demo-river", name: { en: "River Demo Hospital", ne: "रिभर डेमो अस्पताल" }, area: { en: "Sample Kathmandu area", ne: "नमुना काठमाडौं क्षेत्र" } },
  { id: "demo-hill", name: { en: "Hill Demo Clinic", ne: "हिल डेमो क्लिनिक" }, area: { en: "Sample Lalitpur area", ne: "नमुना ललितपुर क्षेत्र" } },
] as const;
export const DEMO_TIMES = ["09:00", "11:00", "14:00", "16:00"] as const;
export type DemoMethod = "hospital" | "esewa" | "khalti" | "ime" | "connectips" | "card" | "wallet";
export type DemoBooking = {
  id: string; requestId: string; doctorId: string; day: string; time: string;
  person: "self" | "family"; mode: "hospital" | "video";
  status: "requested" | "confirmed" | "completed" | "cancelled";
  token: number | null; queueAhead: number; completedAt: number | null;
};
export type DemoPayment = { bookingId: string; method: DemoMethod; amount: number; currency: "NPR"; refunded?: boolean };
export type DemoState = { bookings: DemoBooking[]; payments: DemoPayment[]; wallet: number };
export type DemoDraft = Pick<DemoBooking, "doctorId" | "day" | "time" | "person" | "mode"> & { instant?: boolean };
export function createDemoId() {
  // randomUUID requires a secure context; phone previews often use LAN HTTP.
  // This is a demo record ID, never an auth/session/access token.
  return globalThis.crypto?.randomUUID?.() ?? `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
export function instantDemoSlot(now = Date.now()) {
  const offset = 345 * 60000;
  const timestamp = (Math.floor((now + offset) / 1800000) + 1) * 1800000 - offset;
  return { day: demoDate(0, timestamp), time: new Intl.DateTimeFormat("en-GB", { timeZone: DEMO_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(timestamp)) };
}
export function initialDemoState(): DemoState { return { bookings: [], payments: [], wallet: 2000 }; }
export function demoDate(offset: number, now = Date.now()) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: DEMO_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
  const date = new Date(`${day}T12:00:00+05:45`);
  date.setUTCDate(date.getUTCDate() + offset);
  return new Intl.DateTimeFormat("en-CA", { timeZone: DEMO_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
export type DemoError = "invalid" | "conflict" | "voucher" | "balance" | "unavailable";
export type DemoResult = { state: DemoState; id?: string; error?: DemoError };
export function bookDemo(state: DemoState, draft: DemoDraft, requestId: string, now = Date.now(), editingId?: string): DemoResult {
  const existing = state.bookings.find(booking => booking.requestId === requestId);
  if (existing) return { state, id: existing.id };
  const slot = instantDemoSlot(now);
  const validSlot = draft.instant ? draft.mode === "video" && draft.day === slot.day && draft.time === slot.time
    : [demoDate(1, now), demoDate(2, now), demoDate(3, now)].includes(draft.day) && (DEMO_TIMES as readonly string[]).includes(draft.time);
  if (!requestId || !DEMO_DOCTORS.some(doctor => doctor.id === draft.doctorId) || !validSlot
    || !["self", "family"].includes(draft.person) || !["hospital", "video"].includes(draft.mode)) return { state, error: "invalid" };
  const editing = editingId ? state.bookings.find(booking => booking.id === editingId) : undefined;
  if (!editingId && state.bookings.length >= 100) return { state, error: "unavailable" };
  if (editingId && (!editing || !["requested", "confirmed"].includes(editing.status))) return { state, error: "unavailable" };
  if (editing && (editing.doctorId !== draft.doctorId || editing.person !== draft.person || editing.mode !== draft.mode)) return { state, error: "invalid" };
  if (state.bookings.some(booking => booking.id !== editingId && booking.status !== "cancelled"
    && booking.day === draft.day && booking.time === draft.time
    && (booking.doctorId === draft.doctorId || booking.person === draft.person))) return { state, error: "conflict" };
  const id = editingId ?? `demo-booking-${state.bookings.length + 1}`;
  const booking: DemoBooking = { doctorId: draft.doctorId, day: draft.day, time: draft.time, mode: draft.mode, person: draft.person, id, requestId, status: "requested", token: null, queueAhead: 3, completedAt: null };
  return { state: { ...state, bookings: editingId ? state.bookings.map(item => item.id === editingId ? booking : item) : [...state.bookings, booking] }, id };
}
export function changeDemoBooking(state: DemoState, id: string, action: "confirm" | "advance" | "complete" | "cancel", now = Date.now()): DemoState {
  const cancellable = state.bookings.some(booking => booking.id === id && ["requested", "confirmed"].includes(booking.status));
  const refund = action === "cancel" && cancellable ? state.payments.find(payment => payment.bookingId === id && !payment.refunded) : undefined;
  return { ...state, wallet: state.wallet + (refund?.method === "wallet" ? refund.amount : 0),
    payments: refund ? state.payments.map(payment => payment === refund ? { ...payment, refunded: true } : payment) : state.payments,
    bookings: state.bookings.map(booking => {
    if (booking.id !== id) return booking;
    if (action === "confirm" && booking.status === "requested") return { ...booking, status: "confirmed", token: state.bookings.indexOf(booking) + 101 };
    if (action === "advance" && booking.status === "confirmed") return { ...booking, queueAhead: Math.max(0, booking.queueAhead - 1) };
    if (action === "complete" && booking.status === "confirmed") return { ...booking, status: "completed", completedAt: now };
    if (action === "cancel" && ["requested", "confirmed"].includes(booking.status)) return { ...booking, status: "cancelled" };
    return booking;
  }) };
}
export function demoQuote(doctorId: string, voucher: string) {
  const doctor = DEMO_DOCTORS.find(item => item.id === doctorId);
  if (!doctor) return { error: "invalid" as const };
  const normalized = voucher.trim().toUpperCase();
  if (normalized && normalized !== "DEMO10") return { error: "voucher" as const };
  const discount = normalized ? doctor.fee / 10 : 0;
  return { subtotal: doctor.fee, discount, total: doctor.fee - discount, currency: "NPR" as const };
}
export function payDemo(state: DemoState, bookingId: string, method: DemoMethod, voucher: string): DemoResult {
  // Retry never debits the fictional wallet twice, even if the visit is later cancelled.
  if (state.payments.some(payment => payment.bookingId === bookingId)) return { state, id: bookingId };
  const booking = state.bookings.find(item => item.id === bookingId);
  if (!booking || !["requested", "confirmed", "completed"].includes(booking.status)) return { state, error: "unavailable" };
  if (!["hospital", "esewa", "khalti", "ime", "connectips", "card", "wallet"].includes(method)) return { state, error: "invalid" };
  if (method === "hospital") return { state, id: bookingId }; // Choice is not a successful payment.
  const quote = demoQuote(booking.doctorId, voucher);
  if (quote.error) return { state, error: quote.error };
  if (method === "wallet" && state.wallet < quote.total) return { state, error: "balance" };
  return { state: { ...state, wallet: state.wallet - (method === "wallet" ? quote.total : 0),
    payments: [...state.payments, { bookingId, method, amount: quote.total, currency: "NPR" }] }, id: bookingId };
}
export function demoFollowupAvailable(booking: DemoBooking, now = Date.now()) {
  return booking.status === "completed" && booking.completedAt !== null
    && now >= booking.completedAt && now < booking.completedAt + 7 * 24 * 60 * 60 * 1000;
}
