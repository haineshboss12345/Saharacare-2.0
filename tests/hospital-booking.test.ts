import assert from "node:assert/strict";
import test from "node:test";
import { bookingHospitals, hospitalDepartments, matchesBookingSearch, bookingDateWindow, visitNote } from "../lib/directory/hospital-booking";
import { parseDirectoryMatches, type DirectoryMatch } from "../lib/directory/contracts";
import { loadServerModule } from "./server-module";
import { patientMobileNavigation, patientNavigation } from "../constants/navigation";
// @ts-expect-error The local-only CLI is executable JavaScript, tested with a fake Auth admin.
import { provisionHospitalDemoUsers } from "../scripts/demo/hospital-booking-demo.mjs";

const match: DirectoryMatch = { provider_id: "11111111-1111-4111-8111-111111111111", provider_type: "doctor", doctor_profile_id: "22222222-2222-4222-8222-222222222222", display_name: "Dr. Aarav Demo", public_phone: null, public_email: null, public_address: null, specialty_id: "demo-orthopedics", specialty_name_en: "Orthopedics", specialty_name_ne: "हाडजोर्नी", affiliation_id: "33333333-3333-4333-8333-333333333333", facility_id: "44444444-4444-4444-8444-444444444444", facility_name: "Sahara Demo Bone & Joint Hospital", facility_phone: null, facility_address: null, fee_amount: 800, currency: "NPR", is_sponsored: false, sponsorship_label_en: null, sponsorship_label_ne: null, is_demo: true };

test("integrated files preserve all original patient mobile destinations, including Profile", () => {
  assert.deepEqual(patientMobileNavigation.map(item => item.href), ["/patient", "/patient/medicines", "/patient/appointments", "/patient/medical-information", "/patient/profile"]);
  assert.ok(patientNavigation.some(item => item.href === "/patient/reports"));
});
test("hospital aggregation derives counts from eligible unique affiliations without inventing departments", () => {
  const hospitals = bookingHospitals([match, match, { ...match, provider_type: "hospital", doctor_profile_id: null }]);
  assert.equal(hospitals.length, 1); assert.equal(hospitals[0].doctors.length, 1);
  assert.deepEqual(hospitalDepartments(hospitals[0]), [{ id: "demo-orthopedics", name_en: "Orthopedics", name_ne: "हाडजोर्नी", count: 1 }]);
  assert.deepEqual(bookingHospitals([{ ...match, affiliation_id: null }]), []);
  assert.equal(matchesBookingSearch("bone sahara", hospitals[0].name), true);
  assert.equal(matchesBookingSearch("हाडजोर्नी", match.specialty_name_ne), true);
  assert.equal(matchesBookingSearch("unknown", hospitals[0].name), false);
});
test("real dates cross month boundaries accurately without fabricated BS conversion", () => {
  assert.deepEqual(bookingDateWindow("2026-11-29", 4), ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepEqual(bookingDateWindow("2026-02-30"), []);
  assert.deepEqual(bookingDateWindow("invalid"), []);
  assert.deepEqual(bookingDateWindow("2026-11-17", 100), []);
  assert.equal(visitNote("returning", " Question "), "Visit type: Returning patient (self-reported).\nQuestion");
});
test("demo flag remains explicit in public DTO; unknown metadata is not exposed", () => {
  const parsed = parseDirectoryMatches([{ ...match, private_notes: "secret" }]);
  assert.equal(parsed?.[0].is_demo, true); assert.equal(Object.hasOwn(parsed![0], "private_notes"), false);
  assert.equal(parseDirectoryMatches([{ ...match, is_demo: "true" }]), null);
});
test("demo environment needs both flags and development or preview, never production", () => {
  const allowed = (environment: Record<string, string>) => (loadServerModule("lib/directory/demo-environment.ts", {}, environment).hospitalBookingDemoEnabled as () => boolean)();
  assert.equal(allowed({ NODE_ENV: "development", HOSPITAL_BOOKING_DEMO: "true", NEXT_PUBLIC_DEMO_MODE: "true" }), true);
  assert.equal(allowed({ NODE_ENV: "production", VERCEL_ENV: "preview", HOSPITAL_BOOKING_DEMO: "true", NEXT_PUBLIC_DEMO_MODE: "true" }), true);
  assert.equal(allowed({ NODE_ENV: "production", VERCEL_ENV: "production", HOSPITAL_BOOKING_DEMO: "true", NEXT_PUBLIC_DEMO_MODE: "true" }), false);
  assert.equal(allowed({ NODE_ENV: "development", HOSPITAL_BOOKING_DEMO: "true" }), false);
});
test("local Auth provisioning creates exactly two demo doctors and reuses them safely", async () => {
  const users: Array<Record<string, unknown>> = [];
  const admin = {
    listUsers: async () => ({ data: { users }, error: null }),
    createUser: async (input: Record<string, unknown>) => { const user = { ...input, id: `00000000-0000-4000-8000-${String(users.length + 1).padStart(12, "0")}` }; users.push(user); return { data: { user }, error: null }; },
  };
  const first = await provisionHospitalDemoUsers(admin, "local-test-password");
  assert.deepEqual(await provisionHospitalDemoUsers(admin, "unused-password"), first);
  assert.equal(users.length, 3);
  assert.equal(users.filter(user => (user.user_metadata as { role: string }).role === "doctor").length, 2);
  users[0].app_metadata = {};
  await assert.rejects(provisionHospitalDemoUsers(admin, "local-test-password"), /unrelated/);
  assert.equal(users.length, 3);
});

test("ordinary test-patient samples require a server flag, exact project binding and non-production runtime", () => {
  const allowed = (environment: Record<string,string>) => (loadServerModule("lib/directory/demo-environment.ts", {}, environment).hospitalBookingTestEnabled as () => boolean)();
  const environment = { NODE_ENV:"development", HOSPITAL_BOOKING_DEMO:"true", HOSPITAL_BOOKING_TEST_PROJECT_REF:"abcdefghijklmnopqrst", NEXT_PUBLIC_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co" };
  assert.equal(allowed(environment),true);
  const patches: Record<string,string>[] = [{HOSPITAL_BOOKING_DEMO:"false"},{HOSPITAL_BOOKING_TEST_PROJECT_REF:"otherprojectabcdefgh"},{NEXT_PUBLIC_SUPABASE_URL:"https://production.example.com"},{VERCEL_ENV:"production"},{NODE_ENV:"production"}];
  for (const patch of patches) assert.equal(allowed({...environment,...patch}),false);
  assert.equal(allowed({...environment,NODE_ENV:"production",VERCEL_ENV:"preview"}),true);
});
