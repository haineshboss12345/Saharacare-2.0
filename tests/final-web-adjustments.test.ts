import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { consultationEstimate } from "../lib/directory/consultation-estimate";
test("NPR consultation estimate adds ten percent, preserves unknown/zero, and rounds in minor units", () => {
  assert.deepEqual(consultationEstimate(800, "NPR"), { base: 800, platform: 80, total: 880 });
  assert.deepEqual(consultationEstimate(600, "NPR"), { base: 600, platform: 60, total: 660 });
  assert.deepEqual(consultationEstimate(0, "NPR"), { base: 0, platform: 0, total: 0 });
  for (const value of [null, undefined, NaN, Infinity, -1]) assert.equal(consultationEstimate(value, "NPR"), null);
  assert.equal(consultationEstimate(800, null), null);
  assert.deepEqual(consultationEstimate(100, "JPY"), { base: 100, platform: 10, total: 110 });
});
test("requested sections move without deleting history, appointment controls or home quick actions", () => {
  const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const dashboard = source("components/patient/PatientDashboard.tsx");
  assert.doesNotMatch(dashboard, /<TodayDoseTimeline|<MedicationHistory/);
  assert.match(dashboard, /<PatientVisits/); assert.match(dashboard, /<QuickActionsCard/);
  assert.match(source("app/settings/medication-history/page.tsx"), /getOwnDoseAnalytics/);
  assert.match(source("components/patient/PatientVisits.tsx"), /<AppointmentCard/);
  assert.doesNotMatch(source("components/appointments/PatientAppointmentsView.tsx"), /bookingOtherDoctor|ContactsSection|<AppointmentCard/);
});

test("appointments no longer depend on the unused doctors query and home omits unused history props", () => {
  const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const page = source("app/patient/appointments/page.tsx");
  assert.doesNotMatch(page, /getDoctors|doctors\.error|doctors=/);
  assert.match(page, /getAppointments\(\)/);
  assert.match(page, /source\.directory_affiliation_id/);
  assert.match(page, /requireProfile\(\)/);
  assert.doesNotMatch(source("components/appointments/PatientAppointmentsView.tsx"), /appointments:|doctors:/);
  assert.doesNotMatch(source("app/patient/page.tsx"), /recentHistory=/);
  assert.match(source("app/patient/page.tsx"), /weeklyAdherence=\{analyticsResult\.data\.weekly\}/);
});
