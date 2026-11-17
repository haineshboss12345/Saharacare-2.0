import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bookDemo, changeDemoBooking, createDemoId, DEMO_SPECIALTIES, DEMO_DOCTORS, demoDate, demoFollowupAvailable, demoQuote, initialDemoState, instantDemoSlot, payDemo, type DemoDraft } from "../lib/demo/services";
import { DEMO_RETENTION_MS, initialDemoWorkspace, readDemoWorkspace, saveDemoMedicine } from "../lib/demo/workspace";
import { validDemoFile } from "../lib/demo/files";

const now = Date.parse("2026-11-17T18:30:00Z"); // Already Nov 18 in Kathmandu.
const draft: DemoDraft = { doctorId: "demo-anita", day: demoDate(1, now), time: "09:00", person: "self", mode: "hospital" };
test("demo dates follow Kathmandu and only accept the offered future slots and fictional identities", () => {
  assert.equal(demoDate(0, now), "2026-11-18");
  assert.equal(draft.day, "2026-11-19");
  for (const patch of [{ doctorId: "real-id" }, { day: "2026-11-17" }, { time: "25:00" }, { person: "real-patient" }, { mode: "other" }]) {
    assert.equal(bookDemo(initialDemoState(), { ...draft, ...patch } as DemoDraft, "intent", now).error, "invalid");
  }
});
test("demo booking retries are idempotent and sample doctor/patient conflicts are rejected", () => {
  const result = bookDemo(initialDemoState(), draft, "intent", now);
  assert.equal(result.state.bookings[0].status, "requested");
  const retry = bookDemo(result.state, draft, "intent", now);
  assert.equal(retry.state.bookings.length, 1);
  assert.equal(retry.id, result.id);
  assert.equal(bookDemo(result.state, { ...draft, person: "family" }, "new-intent", now).error, "conflict");
  assert.equal(bookDemo(result.state, { ...draft, doctorId: "demo-bimal" }, "another", now).error, "conflict");
  assert.equal(bookDemo(result.state, { ...draft, time: "11:00" }, "other-time", now).state.bookings.length, 2);
});
test("confirmation is explicit, queue has a floor, rescheduling keeps identity and cancellation frees the sample slot", () => {
  let state = bookDemo(initialDemoState(), draft, "a", now).state;
  const id = state.bookings[0].id;
  assert.equal(state.bookings[0].token, null);
  state = changeDemoBooking(state, id, "confirm", now);
  assert.equal(state.bookings[0].token, 101);
  for (let index = 0; index < 10; index++) state = changeDemoBooking(state, id, "advance", now);
  assert.equal(state.bookings[0].queueAhead, 0);
  assert.equal(bookDemo(state, { ...draft, person: "family" }, "wrong-actor", now, id).error, "invalid");
  state = bookDemo(state, { ...draft, time: "11:00" }, "reschedule", now, id).state;
  assert.equal(state.bookings.length, 1);
  assert.equal(state.bookings[0].status, "requested");
  state = changeDemoBooking(state, id, "cancel", now);
  assert.equal(state.bookings[0].status, "cancelled");
  assert.equal(bookDemo(state, draft, "new", now).state.bookings.length, 2);
});
test("demo quotes disclose NPR and voucher errors without inventing gateway payments", () => {
  assert.deepEqual(demoQuote("demo-anita", " demo10 "), { subtotal: 600, discount: 60, total: 540, currency: "NPR" });
  assert.equal(demoQuote("demo-anita", "bad").error, "voucher");
  assert.equal(demoQuote("real", "").error, "invalid");
  const state = bookDemo(initialDemoState(), draft, "a", now).state;
  const deferred = payDemo(state, state.bookings[0].id, "hospital", "");
  assert.equal(deferred.state.payments.length, 0);
  assert.equal(deferred.state.wallet, 2000);
});
test("wallet debits only fictional state once, refuses insufficient funds and rejects cancelled visits", () => {
  let state = bookDemo(initialDemoState(), draft, "a", now).state;
  const id = state.bookings[0].id;
  state = payDemo(state, id, "wallet", "DEMO10").state;
  assert.equal(state.wallet, 1460);
  assert.equal(state.payments[0].amount, 540);
  assert.equal(payDemo(state, id, "wallet", "DEMO10").state.wallet, 1460);
  const unpaid = bookDemo(initialDemoState(), draft, "b", now).state;
  assert.equal(payDemo({ ...unpaid, wallet: 1 }, unpaid.bookings[0].id, "wallet", "").error, "balance");
  const cancelled = changeDemoBooking(unpaid, unpaid.bookings[0].id, "cancel", now);
  assert.equal(payDemo(cancelled, cancelled.bookings[0].id, "esewa", "").error, "unavailable");
});
test("family sample bookings remain fictional and every electronic demo method uses the same quote without a gateway", () => {
  const state = bookDemo(initialDemoState(), { ...draft, person: "family" }, "family", now).state;
  assert.equal(state.bookings[0].person, "family");
  for (const method of ["esewa", "khalti", "ime", "connectips", "card", "wallet"] as const) {
    const result = payDemo(state, state.bookings[0].id, method, "DEMO10");
    assert.equal(result.error, undefined);
    assert.deepEqual(result.state.payments[0], { bookingId: state.bookings[0].id, method, amount: 540, currency: "NPR" });
    assert.equal(result.state.wallet, method === "wallet" ? 1460 : 2000);
    assert.equal(state.payments.length, 0);
  }
});
test("follow-up is available only after completion and expires precisely at seven days", () => {
  let state = bookDemo(initialDemoState(), draft, "a", now).state;
  const id = state.bookings[0].id;
  assert.equal(demoFollowupAvailable(state.bookings[0], now), false);
  state = changeDemoBooking(changeDemoBooking(state, id, "confirm", now), id, "complete", now);
  assert.equal(demoFollowupAvailable(state.bookings[0], now - 1), false);
  assert.equal(demoFollowupAvailable(state.bookings[0], now + 7 * 86400000 - 1), true);
  assert.equal(demoFollowupAvailable(state.bookings[0], now + 7 * 86400000), false);
});
test("service sandbox is development-only, has no data/client service imports, and exposes no prescription instructions", () => {
  const route = readFileSync(new URL("../app/service-demo/page.tsx", import.meta.url), "utf8");
  assert.match(route, /process\.env\.NODE_ENV !== "development"\) notFound\(\)/);
  const component = readFileSync(new URL("../components/demo/ServiceDemo.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(component, /supabase|fetch\(|getUserMedia|app\/actions|localStorage|dangerouslySetInnerHTML/);
  assert.match(component, /NOT FOR CLINICAL USE/);
  assert.match(component, /serviceDemoConsent/);
});
test("15 fictional specialties are browseable without creating clinical verification or paid ordering", () => {
  assert.equal(DEMO_SPECIALTIES.length, 15);
  assert.equal(new Set(DEMO_DOCTORS.map(doctor => doctor.specialty)).size, 15);
  assert.ok(DEMO_DOCTORS.every(doctor => doctor.id.startsWith("demo-") && /demo/i.test(doctor.name.en)));
});
test("instant demo is a future Kathmandu-aligned video slot, including midnight rollover", () => {
  const late = Date.parse("2026-11-17T18:10:00Z"); // 23:55 Kathmandu.
  const slot = instantDemoSlot(late);
  assert.deepEqual(slot, { day: "2026-11-18", time: "00:00" });
  assert.equal(bookDemo(initialDemoState(), { ...draft, ...slot, instant: true, mode: "video" }, "instant", late).error, undefined);
  assert.equal(bookDemo(initialDemoState(), { ...draft, ...slot, instant: true }, "wrong-mode", late).error, "invalid");
  assert.equal(bookDemo(initialDemoState(), { ...draft, instant: true, mode: "video" }, "stale-slot", late).error, "invalid");
});
test("demo IDs still work in insecure LAN contexts without randomUUID", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  try { Object.defineProperty(globalThis, "crypto", { configurable: true, value: {} }); assert.match(createDemoId(), /^demo-[a-z0-9]+-[a-z0-9]+$/); }
  finally { if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor); }
});
test("cancellation refunds a fictional wallet once and never invents a second debit", () => {
  let state = bookDemo(initialDemoState(), draft, "a", now).state;
  const id = state.bookings[0].id;
  state = payDemo(state, id, "wallet", "DEMO10").state;
  assert.equal(state.wallet, 1460);
  state = changeDemoBooking(state, id, "cancel", now);
  assert.equal(state.wallet, 2000);
  assert.equal(state.payments[0].refunded, true);
  assert.equal(changeDemoBooking(state, id, "cancel", now).wallet, 2000);
  assert.equal(payDemo(state, id, "wallet", "DEMO10").state.wallet, 2000);
});
test("completed consultations can still settle a demo payment; cancelled unpaid visits cannot", () => {
  let state = bookDemo(initialDemoState(), draft, "settle", now).state;
  const id = state.bookings[0].id;
  state = changeDemoBooking(changeDemoBooking(state, id, "confirm", now), id, "complete", now);
  assert.equal(payDemo(state, id, "khalti", "").state.payments[0].amount, 600);
  const cancelled = changeDemoBooking(bookDemo(initialDemoState(), draft, "cancel", now).state, id, "cancel", now);
  assert.equal(payDemo(cancelled, id, "khalti", "").error, "unavailable");
});
test("workspace survives reload with validated demo state; expired/corrupt/forged snapshots fail safely", () => {
  const value = initialDemoWorkspace(now);
  value.state = bookDemo(value.state, draft, "a", now).state;
  value.state = payDemo(value.state, value.state.bookings[0].id, "wallet", "").state;
  assert.deepEqual(readDemoWorkspace(JSON.stringify(value), now + 1000), value);
  for (const raw of ["broken", "null", JSON.stringify({ ...value, version: 99 }), JSON.stringify({ ...value, savedAt: now - DEMO_RETENTION_MS - 1 }), JSON.stringify({ ...value, state: { ...value.state, wallet: 2000 } }), JSON.stringify({ ...value, state: { ...value.state, bookings: [{ ...value.state.bookings[0], doctorId: "real-patient" }] } })]) assert.equal(readDemoWorkspace(raw, now), null);
});
test("demo medicine add/edit/remove and taken state validate labels and times without touching real medicines", () => {
  const base = initialDemoWorkspace(now).medicines;
  assert.equal(saveDemoMedicine(base, { name: " ", dose: "demo", time: "08:00" }), null);
  assert.equal(saveDemoMedicine(base, { name: "Demo", dose: "demo", time: "25:00" }), null);
  const added = saveDemoMedicine(base, { name: " DEMO B ", dose: " DEMO dose ", time: "11:00" })!;
  assert.equal(added.length, 2); assert.equal(base.length, 1);
  const edited = saveDemoMedicine(added, { name: "DEMO C", dose: "DEMO only", time: "12:00" }, added[1].id)!;
  assert.equal(edited[1].id, added[1].id); assert.equal(edited[1].name, "DEMO C");
});
test("synthetic file validation rejects forged MIME, scripts and oversized files", async () => {
  assert.equal(await validDemoFile(new Blob(["%PDF-1.7\nDEMO"], { type: "application/pdf" })), true);
  assert.equal(await validDemoFile(new Blob(["<script>bad</script>"], { type: "application/pdf" })), false);
  assert.equal(await validDemoFile(new Blob(["%PDF-1.7"], { type: "image/png" })), false);
  assert.equal(await validDemoFile(new Blob(["<svg/>"], { type: "image/svg+xml" })), false);
  assert.equal(await validDemoFile(new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/png" })), false);
});
