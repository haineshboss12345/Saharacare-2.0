import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bookDemo, changeDemoBooking, demoDate, demoFollowupAvailable, demoQuote, initialDemoState, payDemo, type DemoDraft } from "../lib/demo/services";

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
  assert.doesNotMatch(component, /supabase|fetch\(|getUserMedia|app\/actions|localStorage|sessionStorage|dangerouslySetInnerHTML/);
  assert.match(component, /NOT FOR CLINICAL USE/);
  assert.match(component, /serviceDemoConsent/);
});
