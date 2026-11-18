import test from "node:test";
import assert from "node:assert/strict";
import { bookingReview, careDay, doseWindow, normalizeDigits, parseQuote, scheduleTimes } from "../src/contracts.ts";

const quote = { providerId: "11111111-1111-4111-8111-111111111111", affiliationId: "22222222-2222-4222-8222-222222222222", specialtyId: "general-medicine", doctorId: "33333333-3333-4333-8333-333333333333", facilityId: "44444444-4444-4444-8444-444444444444", providerName: "Fictional test doctor", facilityName: "Fictional test clinic", feeAmount: 0, currency: "NPR", timeZone: "Asia/Kathmandu" };
test("fee quote keeps zero and unknown distinct and strips unapproved fields", () => {
  assert.equal(parseQuote(quote).feeAmount, 0);
  assert.equal(parseQuote({ ...quote, feeAmount: null, currency: null }).feeAmount, null);
  assert.equal("created_by" in parseQuote({ ...quote, created_by: "forged" }), false);
  for (const invalid of [{ feeAmount: -1 }, { feeAmount: Number.NaN }, { currency: null }, { timeZone: "made-up-zone" }, { affiliationId: "made-up" }]) assert.throws(() => parseQuote({ ...quote, ...invalid }));
});
test("booking review has the existing exact eleven-field contract and stable retry ID", () => {
  const review = bookingReview(parseQuote(quote), "55555555-5555-4555-8555-555555555555");
  assert.equal(Object.keys(review).length, 11); assert.equal(review.confirmed, true); assert.equal("doctorId" in review, false);
  assert.deepEqual(review, bookingReview(parseQuote(quote), review.requestId));
  assert.equal("created_by" in review, false); assert.equal("created_by_role" in review, false);
});
test("medication timetable accepts Nepali digits without changing dose units", () => {
  assert.deepEqual(scheduleTimes("२०:००, ०८:००, 08:00"), ["08:00", "20:00"]);
  for (const value of ["", "24:00", "8:00", "08:60", "08:00," ]) assert.throws(() => scheduleTimes(value));
  assert.equal(normalizeDigits("५ mg"), "5 mg");
});
test("dose day uses Nepal midnight, not the device/UTC day", () => {
  assert.equal(careDay(0, new Date("2026-11-18T18:14:59Z")), "2026-11-18");
  assert.equal(careDay(0, new Date("2026-11-18T18:15:00Z")), "2026-11-19");
  assert.deepEqual(doseWindow(new Date("2026-11-18T18:15:00Z")), { start: "2026-11-18T18:15:00.000Z", end: "2026-11-19T18:15:00.000Z" });
  assert.equal(careDay(1, new Date("2026-12-31T12:00:00Z")), "2027-01-01");
});
