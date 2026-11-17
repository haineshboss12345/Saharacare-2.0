# Reference hospital booking implementation

Implemented 2026-11-17. Entry: `/patient/appointments`.

## Current integrated preview (supersedes the original local-only limits)

The explicitly owner-approved TEST project `hyhvcnpbuakwaxoyenyw` now contains both sample pairs below and their real Auth accounts/calendars. Four additive migrations and the repeatable seed were actually applied. Ordinary active test patients can book with `demo_mode_enabled=false`; fictional providers remain unverified with pending entitlements. Production/live eligibility remains strict. See the current section of [the handoff](saharacare-booking-handoff.md) for exact migrations, account access, private password-file location, gate expiry and real Auth/browser/Storage evidence.

Run `npm.cmd run dev -- --hostname 0.0.0.0 --port 3000`, sign in at <http://localhost:3000/login>, then choose Appointments from the normal patient homepage. Do **not** use `/service-demo` or port 4176 for the integrated application. Private report sharing, follow-up links and accepted-caregiver booking reuse the existing main routes. Online video/payment integrations are not configured; the main UI honestly says video unavailable/pay at hospital. No production deployment was performed.

The remaining sections preserve the original reference implementation and supplemental local fixture instructions. Statements about absent hosted/Auth verification describe that earlier milestone, not the completed TEST rollout.

## Scope and reuse

- Hospital → department → doctor → dates/time → first/returning visit → review → saved result.
- Uses the existing private partner directory, affiliations, specialty mappings, doctor calendar, `get_directory_booking_slots`, `book_appointment`, appointment details, cancellation and rescheduling.
- Homepage, global header, navigation, promotions and existing clinical routing are unchanged. The optional booking helper remains below the directory; existing `#booking-helper` links open it. An eligible provider chosen there enters the same flow at the time step.
- `HospitalBookingFlow.tsx` owns draft selections; `HospitalBookingCalendar.tsx` reads actual availability. No bookings are created by selecting a card. The existing direct-doctor request form remains available.
- Current patient accounts can book only for themselves. Existing caregivers can book for their accepted linked patient from that patient's page. There is no independent dependent or hospital-number model. Redundant one-patient selection is skipped, and no unverified number field or fake family-management action is added.
- First/returning visit is explicitly self-reported and saved as a bounded note in the existing appointment. No claim of hospital registration verification.
- Gregorian dates are formatted using the existing language and `Asia/Kathmandu` calendar configuration. No estimated BS conversion.
- All hospital artwork is a local, branded illustration; doctor avatars are neutral. No reference photos, ratings, locations or personal details were copied.
- Departments use a three-column grid at ordinary text sizes, adapt to two columns for the largest text setting, and give a single department more room so its name is not split awkwardly.

## Demo records

The opt-in seed creates exactly these two intended pairs and preserves unrelated records:

| Hospital | Doctor | Specialty | Fee |
|---|---|---|---|
| Sahara Demo Bone & Joint Hospital | Dr. Aarav Demo | Orthopedics | NPR 800 |
| Sahara Demo Skin Hospital | Dr. Priya Demo | Dermatology | NPR 600 |

Files:

- `supabase/migrations/20261117112647_enable_isolated_hospital_booking_demo.sql`
- `supabase/demo/hospital-booking.sql`
- `scripts/demo/hospital-booking-demo.mjs`

The migration creates no providers, patients or bookings and leaves its protected demo configuration disabled. The seed uses stable provider, affiliation and entitlement IDs. Auth users are provisioned through local Supabase Auth admin and reused only when their trusted demo marker matches. Rerunning the seed does not create duplicate records or reset bookings. It refreshes the demo entitlement period and adds the next 14 days of actual availability overrides.

Demo providers are `is_demo=true` and **unverified**. Demo listing entitlements remain **pending**, with explicit fictional notes; no clinical verification, payment or sponsorship is represented. The existing live directory eligibility function is unchanged and always excludes them. Booking lookups select one mode from the actor's protected profile and retain the original locking, overlap, fee, schedule and actor checks.

## Real local Supabase setup

This original `--local-demo` path requires Docker Desktop/Podman and the supported Supabase CLI on PATH. It only accepts `http://127.0.0.1:54321` and obtains its service key from local CLI status in memory. The separately explicit `--prepare-test --test-project hyhvcnpbuakwaxoyenyw` workflow is allowlisted to the owner-verified TEST project; it prepares reviewed SQL for that environment, never an arbitrary hosted target. It provisions supported Auth users but does not itself execute hosted seed SQL.

1. Start the local stack with `supabase start`.
2. Apply the repository migrations in order using `supabase migration up --local`. Do not reset existing data.
3. Configure a development-only environment to use that local stack's API URL and publishable/secret keys. Keep all keys private and out of version control.
4. Enable both local flags:

   ```dotenv
   NEXT_PUBLIC_DEMO_MODE=true
   HOSPITAL_BOOKING_DEMO=true
   ```

5. Set `DEMO_SUPABASE_URL=http://127.0.0.1:54321` and supply `DEMO_ACCOUNT_PASSWORD` privately (at least 12 characters). Run:

   ```text
   node scripts/demo/hospital-booking-demo.mjs --local-demo
   ```

6. Run `npm run dev`. Sign in at `/login` as `patient@hospital-booking-demo.example.invalid` using your supplied password; open `/patient/appointments`.

The two doctor accounts use `orthopedist@hospital-booking-demo.example.invalid` and `dermatologist@hospital-booking-demo.example.invalid`. They use the supplied password and the existing doctor dashboard. No booking is pre-created.

This original local profile mode permits the demo only in development or an explicitly configured isolated preview, requires both flags, and rejects `VERCEL_ENV=production`. Disable the flags to hide the demo in the app. The protected DB flag can also be disabled by a trusted database administrator without deleting any records. The integrated follow-up added an expiring, signed-issuer-bound TEST mode for normal test patients and actually applied the migration/seed to the verified TEST project (see above).

## Runnable browser/SQL preview

`tests/flows/hospital-booking-server.mjs` serves the actual components, existing app shell, real server actions and PostgreSQL functions against a disposable PGlite database. It is a test fixture, not another application booking store. Data survives page reloads in that running process and disappears when the fixture stops. Supabase Auth/JWT, Next HTTP transport and Realtime are simulated; the notice identifies this boundary.

```text
node --no-warnings --experimental-strip-types --loader ./tests/alias-loader.mjs tests/flows/hospital-booking-server.mjs <installed-pglite-dist-index.js>
node --experimental-strip-types tests/flows/hospital-booking-browser.mjs
```

The preview binds only to `http://127.0.0.1:4176/patient/appointments`; no sign-in required. An existing separately installed PGlite runtime is required. It is not added to application dependencies. Run a successful `npm run build` first to supply existing local font assets. The fixture never reads `.env.local`, accepts hosted targets, or accesses real patient data.

## Verification and limits

- `npm test`: 152 tests passed, including grouping, actual doctor counts, multilingual search, date boundaries, explicit demo flags and repeatable Auth provisioning with a fake admin.
- `npm run typecheck`, `npm run lint`, `npm run build`: passed. Next lint emits its existing deprecation notice.
- `tests/directory-booking-postgres.mjs`: 16 checks with the new migration applied, covering live quote/fee checks, authorization, patient impersonation, unrelated caregivers, overlapping ranges, duplicate intents, cancellation/rescheduling and demo/live boundaries.
- `tests/hospital-booking-postgres.mjs`: 7 additional real SQL checks covering the new two-pair seed, repeatability, unverified/pending demo state, authoritative fees/calendar, reviewed booking/replay, conflict/tamper rejection, protected mode disablement and grants.
- Browser tests run the real UI/actions/SQL for English and Nepali at 320, 375, 390 and 1280 px with the largest existing text setting. They check both hospital pairs, hospital/doctor searches, a single actual department, selected states, explicit progression, preserved Back selections, duplicate submission/replay, saved status and detail reload, conflict and changed-fee recovery, changed-hospital invalidation, optional provider entry, touch targets and horizontal overflow.
- Browser checks also simulate a complete availability outage followed by retry recovery, then verify an empty future week cannot advance.
- Screenshots are compared with the supplied references for card composition, centered/back headers, hospital/doctor context, date tiles and bottom actions. Mobile headings/context were reduced after visual inspection. No phone status bars or advertisements are recreated.
- Local Supabase status fails because neither Docker nor Podman is installed on PATH. Therefore actual local Auth-admin provisioning, Supabase HTTP/JWT integration, all-migration stack replay and database advisors could not run here.
- PGlite serializes transactions. The tests exercise real constraints and duplicate intent behavior but do **not** prove independent-session concurrent race behavior. Run the same-slot, overlapping-slot and retry races using two independently authenticated sessions in a disposable full Supabase stack before release.
- No deployment, hosted database mutation, new promotional UI, PR or production entitlement change was performed.
