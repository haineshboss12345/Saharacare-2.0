import assert from "node:assert/strict";
import test from "node:test";
import { loadServerModule } from "./server-module";

function authHarness() {
  const config = { valid: true, active: true, role: "patient", profileError: false };
  const calls: { token?: string; options?: Record<string, unknown>; profileId?: string; clients: number } = { clients: 0 };
  const client = {
    auth: { getUser: async (token: string) => { calls.token = token; return { data: { user: config.valid ? { id: "verified-user" } : null }, error: config.valid ? null : { message: "PRIVATE" } }; } },
    from: () => {
      const query = { select: () => query, eq: (_key: string, value: string) => { calls.profileId = value; return query; }, maybeSingle: async () => ({ data: { id: "verified-user", role: config.role, account_status: config.active ? "active" : "inactive" }, error: config.profileError ? {} : null }) };
      return query;
    },
  };
  const module = loadServerModule("lib/mobile/auth.ts", {
    "@supabase/supabase-js": { createClient: (_url: string, _key: string, options: Record<string, unknown>) => { calls.options = options; calls.clients++; return client; } },
  }, { NEXT_PUBLIC_SUPABASE_URL: "https://synthetic-test.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "synthetic-public-key" });
  return { config, calls, client, authenticate: module.authenticateMobile as (request: Request) => Promise<unknown>, token: module.mobileBearerToken as (request: Request) => string | null };
}
const request = (authorization?: string) => new Request("https://synthetic.test/api/mobile/booking-guidance", { headers: authorization ? { authorization, cookie: "forged-session" } : { cookie: "forged-session" } });
test("native API ignores cookies and rejects absent/malformed/oversized bearer credentials", async () => {
  const h = authHarness();
  for (const value of [undefined, "Basic abc", "Bearer abc", "Bearer a.b.c extra", `Bearer ${"a".repeat(10001)}.b.c`]) assert.equal(await h.authenticate(request(value)), null);
  assert.equal(h.calls.clients, 0);
});
test("native API verifies bearer with Auth then derives profile ID from that user", async () => {
  const h = authHarness(); assert.equal(await h.authenticate(request("Bearer a.b.c")), h.client);
  assert.equal(h.calls.token, "a.b.c"); assert.equal(h.calls.profileId, "verified-user");
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.options)), { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }, global: { headers: { Authorization: "Bearer a.b.c" } } });
});
test("native AI boundary rejects invalid JWT, inactive/unsupported roles and profile errors", async () => {
  for (const invalid of [{ valid: false }, { active: false }, { role: "doctor" }, { role: "admin" }, { profileError: true }]) {
    const h = authHarness(); Object.assign(h.config, invalid); assert.equal(await h.authenticate(request("Bearer a.b.c")), null);
  }
  const h = authHarness(); h.config.role = "caregiver"; assert.equal(await h.authenticate(request("Bearer a.b.c")), h.client);
});
test("native guidance route authenticates before parsing and passes verified client to existing safety pipeline", async () => {
  let signedIn = false, parsed = 0, invoked = 0;
  const client = { marker: "verified-session" };
  const module = loadServerModule("app/api/mobile/booking-guidance/route.ts", {
    "@/lib/mobile/auth": { authenticateMobile: async () => signedIn ? client : null },
    "@/lib/request-body": { readBoundedJson: async (_request: Request, limit: number) => { assert.equal(limit, 12000); parsed++; return { mode: "booking_guidance" }; }, RequestBodyError: class extends Error {} },
    "@/lib/chat/booking-guidance": { handleBookingGuidance: async (_request: Request, _payload: unknown, _id: string, scopedClient: unknown) => { assert.equal(scopedClient, client); invoked++; return Response.json({ status: "emergency", providers: [] }); } },
  });
  const post = module.POST as (req: Request) => Promise<Response>;
  assert.equal((await post(request())).status, 401); assert.equal(parsed, 0); assert.equal(invoked, 0);
  signedIn = true; const response = await post(request("Bearer a.b.c")); assert.equal((await response.json()).status, "emergency"); assert.equal(invoked, 1);
});
test("native booking uses the existing transactional RPC and never supplies actor audit fields", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const module = loadServerModule("apps/mobile/src/api.ts", {
    "./supabase": { supabase: { rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return { data: { appointment_id: "saved-appointment", status: "requested" }, error: null }; } } },
    "./network": { timedFetch: () => { throw new Error("Unexpected external call"); } },
  });
  const book = module.book as (...args: unknown[]) => Promise<{ status: string }>;
  const quote = { providerId: "provider", affiliationId: "affiliation", doctorId: "doctor", facilityId: "facility", specialtyId: "general-medicine", providerName: "Fictional doctor", facilityName: "Fictional facility", feeAmount: 800, currency: "NPR", timeZone: "Asia/Kathmandu" };
  const slot = { starts_at: "2027-01-01T08:00:00Z", ends_at: "2027-01-01T08:30:00Z" };
  assert.equal((await book(quote, slot, "patient", "Test visit", "retry-id")).status, "requested");
  await book(quote, slot, "patient", "Test visit", "retry-id");
  assert.equal(calls[0].name, "book_appointment"); assert.deepEqual(calls[0], calls[1]);
  assert.equal("created_by" in calls[0].args, false); assert.equal("created_by_role" in calls[0].args, false);
  assert.equal((calls[0].args.booking_review as Record<string, unknown>).requestId, "retry-id");
});
