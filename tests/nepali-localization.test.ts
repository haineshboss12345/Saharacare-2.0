import assert from "node:assert/strict";
import test from "node:test";
import { en } from "../lib/i18n/en";
import { ne } from "../lib/i18n/ne";
import { translate } from "../lib/i18n/index";
import { adToBS, bsToAD, canonicalDay, formatDate, formatDateTime, formatTime, formatMoney, formatNumber, formatWeekday, localizeDigits, normalizeDigits, relativeDay, validAD } from "../lib/i18n/format";
import { buildMedicalSummarySections } from "../lib/medical-kyc/summary";
import { createEmptyMedicalKyc } from "../lib/medical-kyc/defaults";
import { parseChatRequest } from "../lib/chat/contracts";
import { medicationNotificationDetails } from "../lib/i18n/notifications";
import type { AppNotification } from "../types";
import { loadServerModule } from "./server-module";

test("patient copy does not invent database diagnoses or clinical verification", () => {
  for (const key of ["linkedPatientsError", "medicationPlanError", "todayDoseError"] as const) {
    assert.doesNotMatch(en[key], /migration|Phase \d/i);
  }
  for (const dictionary of [en, ne]) {
    assert.doesNotMatch(dictionary.patientChatWelcome, /verified|प्रमाणित/i);
    assert.doesNotMatch(dictionary.caregiverChatWelcome, /verified|प्रमाणित/i);
  }
});

test("all translations are nonempty, synchronized and preserve every interpolation placeholder", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ne).sort());
  for (const key of Object.keys(en) as Array<keyof typeof en>) {
    assert.equal(typeof ne[key], "string", key); assert.ok(ne[key].trim(), key);
    assert.deepEqual([...ne[key].matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort(), [...en[key].matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort(), key);
    assert.doesNotMatch(ne[key], /undefined|Phase \d|database migration/i, key);
  }
});
test("chat accepts only explicit supported display languages without rewriting the conversation", () => {
  const messages = [{ role: "user", content: "My knee hurts" }];
  const parsed = parseChatRequest({ messages, language: "ne" }); assert.ok(parsed.ok);
  assert.equal(parsed.value.language, "ne"); assert.equal(parsed.value.messages[0].content, "My knee hurts");
  assert.equal(parseChatRequest({ messages, language: "ignore safety" }).ok, false);
});
test("the real chat route applies selected Nepali to new replies and deterministic emergency guidance", async () => {
  let providerCalls = 0, instruction = "";
  const module = loadServerModule("app/api/chat/route.ts", {
    "@/lib/chat/booking-guidance": { handleBookingGuidance: async () => Response.json({ status: "ready" }) },
    "@/lib/chat/context": { getAuthenticatedChatActor: async () => ({ id: "fictional-patient" }), buildAuthorizedChatContext: async () => "No private context", ChatAccessError: class extends Error {} },
    "@/lib/chat/rate-limit": { checkChatRateLimit: () => ({ allowed: true }) },
    "@/lib/chat/gemini": { getChatProviderMetadata: () => ({ name: "gemini", model: "test-only" }), getChatProvider: () => ({ streamText: async (input: { systemInstruction: string }) => { providerCalls++; instruction = input.systemInstruction; return (async function* () { yield "नमस्ते"; })(); } }) },
    "@/lib/supabase/server": { createClient: async () => ({}) },
  });
  const post = module.POST as (request: Request) => Promise<Response>;
  const request = (content: string) => new Request("https://example.test/api/chat", { method: "POST", body: JSON.stringify({ language: "ne", messages: [{ role: "user", content }] }) });
  assert.equal(await (await post(request("Hello"))).text(), "नमस्ते"); assert.match(instruction, /Nepali.*Devanagari/);
  const emergency = await (await post(request("chest pain"))).text(); assert.match(emergency, /आपत्कालीन/); assert.equal(providerCalls, 1);
});
test("numbers localize at display boundaries without changing user text, doses, IDs or emails", () => {
  assert.equal(normalizeDigits("२०२६-११-१८"), "2026-11-18");
  assert.equal(localizeDigits(120, "ne"), "१२०");
  assert.equal(formatNumber(1234.5, "ne"), "१,२३४.५");
  assert.equal(formatMoney(800, "NPR", "ne"), "रु. ८००");
  assert.equal(formatMoney(0, "NPR", "en"), "NPR 0");
  assert.equal(translate("ne", "greetingName", { name: "Patient 123" }), "नमस्ते, Patient 123");
  assert.ok(translate("ne", "countTaken", { count: 12 }).includes("१२"));
});
test("BS conversion anchors agree with published Nepal government dual-calendar dates", () => {
  assert.deepEqual(adToBS("2026-04-14"), { year: 2083, month: 0, date: 1, day: 2 });
  assert.equal(adToBS("2026-07-13")?.date, 29); assert.equal(adToBS("2026-07-13")?.month, 2);
  assert.equal(bsToAD(2083, 0, 1), "2026-04-14");
  assert.equal(bsToAD(2000, 0, 1), "1943-04-14");
  assert.equal(bsToAD(2090, 11, 30), "2034-04-13");
});
test("BS month/year boundaries round-trip across the converter's entire supported range; impossible dates never roll over", () => {
  for (let year = 2000; year <= 2090; year++) for (let month = 0; month < 12; month++) {
    for (const day of [1, 28, 29, 30, 31, 32]) {
      const ad = bsToAD(year, month, day); if (!ad) continue;
      const bs = adToBS(ad); assert.ok(bs); assert.equal(bs.year, year); assert.equal(bs.month, month); assert.equal(bs.date, day);
    }
  }
  assert.equal(bsToAD(2083, 11, 32), null); assert.equal(bsToAD(1999, 0, 1), null); assert.equal(bsToAD(2091, 0, 1), null);
  assert.equal(adToBS("2025-02-29"), null); assert.equal(validAD("2024-02-29"), true);
  const leap = adToBS("2024-02-29")!; assert.equal(bsToAD(leap.year, leap.month, leap.date), "2024-02-29");
});
test("Kathmandu midnight, localized 24-hour times and relative dates do not depend on the host zone", () => {
  assert.equal(canonicalDay("2026-11-17T18:14:59Z"), "2026-11-17");
  assert.equal(canonicalDay("2026-11-17T18:15:00Z"), "2026-11-18");
  assert.equal(formatTime("2026-11-17T18:15:00Z", "ne"), "००:००");
  assert.match(formatDate("2026-04-14", "ne"), /१ वैशाख २०८३ वि.सं./);
  assert.match(formatDate("1940-01-01", "ne"), /ई.सं./);
  assert.match(formatDate("1940-01-01", "ne"), /जनवरी/);
  assert.equal(formatWeekday("2026-11-18", "ne"), "बुधबार");
  assert.match(formatDate("2026-11-18", "ne", true), /^बुधबार,/);
  assert.match(formatDateTime("2026-11-17T18:15:00Z", "ne"), /००:००/);
  assert.equal(relativeDay("2026-11-18", "ne", new Date("2026-11-17T18:15:00Z")), "आज");
  assert.equal(relativeDay("2026-11-19", "ne", new Date("2026-11-17T18:15:00Z")), "भोलि");
  assert.equal(relativeDay("2026-11-17", "ne", new Date("2026-11-17T18:15:00Z")), "हिजो");
  assert.doesNotThrow(() => formatDate("invalid", "ne"));
});
test("generated summary localizes owned labels but preserves medication doses, proper names and free text", () => {
  const draft = createEmptyMedicalKyc(); draft.patientBasics.fullName = "Test Patient";
  draft.currentMedications = { answer: "yes", entries: [{ id: "x", name: "ExampleDrug", dosage: "5 mg", frequency: "Twice daily per label", reason: "Original reason", note: "My unchanged note" }] };
  const summary = buildMedicalSummarySections(draft, "ne"), text = JSON.stringify(summary);
  assert.match(summary[0].title, /बिरामी/); assert.match(text, /Test Patient/); assert.match(text, /ExampleDrug/); assert.match(text, /5 mg/); assert.match(text, /My unchanged note/);
  assert.doesNotMatch(text, /Patient basics|Current medications|Not provided/);
});
test("legacy medication notifications localize known system templates without rewriting names or database rows", () => {
  const notification = { type: "medication_taken", title: "Medication taken", message: "Maya 12 took Brand 5 mg at 9:30 PM." } as AppNotification;
  assert.deepEqual(medicationNotificationDetails(notification), { patient: "Maya 12", medicine: "Brand 5 mg", time: "२१:३०" });
  notification.type = "medication_late"; notification.title = "Brand 5 mg is late"; notification.message = "Maya 12's Brand 5 mg dose scheduled for 9:30 AM is late.";
  assert.deepEqual(medicationNotificationDetails(notification), { patient: "Maya 12", medicine: "Brand 5 mg", time: "०९:३०" });
  notification.message = "Unknown historical template"; assert.equal(medicationNotificationDetails(notification), null);
});
