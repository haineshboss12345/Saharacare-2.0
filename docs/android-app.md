# Native SaharaCare Android client

## Current status — 2026-11-18

**Standalone native TEST APK built and verified; not a Play-ready release.**

Delivered: `apps/mobile/artifacts/SaharaCare-preview-arm64-v8a.apk` — **25,966,272 bytes (24.76 MiB)**, Android 7/API 24+, ARM64 only, target API 36, package `app.saharacare.mobile.preview`, version `1.0.0-preview`. SHA-256: `b5208f3f0dc050635235dcd81257bbeec0c3596de097947589f3402657eb4d27` (adjacent `.sha256` file). Test-signed, not a Play upload key; non-debuggable with native interface/Hermes assets bundled, so no Metro/website-opening wrapper is needed. Data/sign-in still require internet. No device was attached, so actual installation, launch and phone interactions remain **NOT RUN**.

Copy the APK to an ARM64 Android phone, open it from the phone's file manager and allow installation from that source if Android prompts. Use existing TEST credentials; this preview has no native signup. This is the existing partial native client, not new feature parity: voice, medical sharing/PDF, push and other limitations below still apply. Native AI backend URL remains blank; the live eligible test directory has no listings. Do not use it for real clinical care or present it as a public release.

The user explicitly rejected a website wrapper. The earlier uncommitted TWA setup from this task was removed. `apps/mobile` is a separate Expo 58 / React Native 0.88 / React 19.3 / TypeScript application. Android `MainActivity` extends `ReactActivity`; screens use native views, not HTML, WebView, TWA or an external website. The JavaScript/Hermes bundle and UI are packaged with the binary; hosted JS updates are disabled. Native fonts follow Android's Devanagari support and text scaling. No change to the existing web UI, database or production deployment.

### Implemented source

- Existing-account sign-in/sign-out; active profile check; Android secure-storage session persistence and foreground token refresh.
- English/Nepali controls and preference; native safe-area/keyboard handling; readable wrapping buttons with 48–50 px minimum targets.
- Patient dashboard with compact medicine/appointment cards, dose action and compact shortcuts.
- Medication list/add/edit/activation, canonical weekday numbers and time validation, including Nepali input digits.
- Family linking requests, approval/removal and caregiver patient selection; linked-patient medication/appointment viewing.
- Four-step manual booking, optional typed AI specialty help, actual live eligible directory/slots/fee quote, explicit review, stable request ID, requested versus confirmed result, appointment list, cancellation and rescheduling.
- Doctor appointment viewing; in-app notification reads/mark-read.
- Optional public privacy/deletion links when configured. These are explicit policy links, not an implementation of a deletion workflow.

### Not implemented in native / release blockers

The web app retains these features, but the native port does **not** yet have: registration/recovery, medical KYC/PDF/report upload/private sharing, voice recording/transcription, full medication-assistant conversation, dose/adherence history, native background reminders/push, doctor availability/consultation tools, administration/listing management, promotion/demo screens or full stored-notification localization. It is not full feature parity, and no simulated replacement is presented as working. Microphone/camera/storage/location/overlay permissions are blocked until a native feature genuinely requires and implements them.

Physical Android rendering, TalkBack/large-font/narrow-screen navigation, actual native touch interactions, encrypted persistence on a device, expired-session/background behavior, a native booking to persistence, notification delivery, release signing and Play review are **NOT RUN**. Existing web integration results do not establish native equivalence.

## Existing backend, not a replacement

`src/api.ts` uses only the Supabase publishable/legacy anon key and signed-in user's JWT. Existing RLS and RPCs remain the permission boundary:

- `ensure_today_doses`, `evaluate_own_due_doses`, `mark_dose_as_taken`, `save_patient_medication`.
- `get_directory_specialties`, `get_directory_matches`, `get_directory_booking_slots`, `book_appointment`, `cancel_appointment`, `reschedule_appointment`, `get_available_appointment_slots`.
- RLS-scoped `profiles`, `medications`, `dose_records`, `caregiver_links`, `appointments`, `notifications`.

Medication ownership/appointment actor IDs, accepted caregiver authorization, paid eligibility, snapshots, schedule exceptions, duration, overlap exclusion and idempotency remain database-enforced. Actor audit fields are never supplied by the native form. Fees remain unknown when unknown; listing fees and consultation fees are not combined; no online payment is claimed. Times are UTC for persistence with explicit Nepal/facility time zones in display/review.

`POST /api/mobile/booking-guidance` is an additive **backend** endpoint. `lib/mobile/auth.ts` verifies a bearer JWT with Supabase Auth and an active patient/caregiver profile, ignores browser cookies, and uses a publishable-key client with that user's Authorization header. It passes the scoped client into the existing `handleBookingGuidance` and directory helpers through optional parameters; browser callers retain the old default. Existing subject authorization, urgency precedence, schema validation, rate limit, real directory facts and `BOOKING_GUIDANCE_REVIEW_APPROVED` gate are reused. No Gemini/server key is in the native client. No wildcard CORS or new grants/migrations.

**AI requires a reachable HTTPS backend endpoint, not a website-opening UI.** This endpoint has not been deployed. The ignored native `.env.local` contains only the existing TEST project's public URL/key; AI origin is deliberately blank. The native directory uses live RPCs, not the fictional seed bypass. Real test queries returned **0 live specialties / 0 eligible doctor affiliations**, so slot selection and native booking persistence cannot yet be live-verified. Do not fix this by approving fictitious clinicians or bypassing payment/verification in production. Test seeding/eligibility changes need their own explicit environment-scoped task.

## Local preview and build

Run inside `apps/mobile` (separate lockfile; root remains Next.js):

```powershell
npm.cmd ci
npm.cmd start
```

Use a compatible Android Expo Go/development build and the terminal's QR/instructions for development. The delivered standalone preview APK already contains its own interface bundle and does not use Expo Go, a QR code or Metro at runtime. No emulator or physical device is attached here, so this preview has not been exercised on a phone.

Copy `.env.example` to `.env.local` only if configuring a new checkout. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the intended environment. Never copy the entire root `.env.local`, a service/secret key, Gemini key or signing credentials. Set `EXPO_PUBLIC_API_URL` to the backend HTTPS origin when the new endpoint is deployed. Set the privacy/deletion URL variables only to real published resources. All `EXPO_PUBLIC_*` values are extractable from the APK.

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run check
npm.cmd run export:android
npm.cmd run preflight
powershell.exe -NoProfile -File scripts/android-native.ps1 -GenerateOnly
powershell.exe -NoProfile -File scripts/android-native.ps1
```

With explicit user approval to install tools and accept SDK terms, Android Studio Rabbit 2 / 2026.2.2 Patch 1 was installed portably at `D:/SaharaCareAndroidTools/android-studio`. The official ZIP SHA-256 was verified before extraction. Its bundled JetBrains Java 25.0.4, Gradle 9.4.1, SDK package `platforms;android-37.0`, Build Tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1 are installed; Android SDK licenses were accepted as authorized. SDK: `D:/SaharaCareAndroidTools/sdk`; build caches: `D:/SaharaCareAndroidTools/gradle-cache`. System-wide Java/PATH settings were not changed. The compiler targets API 36 and min API 24. `preflight` passes when the helper scopes these paths to its process.

The helper compiles an isolated native-only copy under **`D:/scapk/<run-id>`**, not the Unicode/OneDrive source path, and uses two workers/in-process Kotlin compilation to contain memory usage. `-GenerateOnly` retains the temporary ASCII-drive mapping approach for generation only. A SUBST drive was insufficient for compilation: codegen mixed Z: and canonical C: roots. The first long D: staging path then failed Ninja's 260-character limit. The final short path plus **`CMAKE_OBJECT_PATH_MAX=240`** hashes long object names; 128 was too small for the generated object directory and was corrected. These fixes are preserved in `android-native.ps1` and `plugins/android-security.cjs`, with regression tests. Do not change Windows-wide long-path registry settings or hand-edit generated project files.

The dedicated `preview` variant is non-debuggable, bundles JS/assets, appends `.preview` to the package ID and uses the template's Android debug certificate **only for local testing**. Production signing is unchanged/unconfigured. The helper builds `assemblePreview`, verifies it with `verify-apk.ps1` and copies the APK to `apps/mobile/artifacts`. The successful retained build is `D:/scapk/b4729616/android` (can be opened with the installed Android Studio; its `local.properties` points to the D: SDK). It completed **315 tasks, 271 executed / 44 up-to-date**, in 4m53s on the successful cached retry. Prior failed build copies/downloads were retained; no user source/data was reset or deleted.

`eas.json` also defines an internal `preview` APK and `production` AAB. An owner-controlled Expo account/project and signing setup are needed for EAS. No account was created, no project linked, no sources uploaded and no cloud build/submission started. Follow [Expo build setup](https://docs.expo.dev/build/setup/) and [APK builds](https://docs.expo.dev/build-reference/apk/). Confirm provisional package ID `app.saharacare.mobile` before the first Play upload; it is permanent after publication. Do not reuse a debug keystore for a public release. Play signing/upload-key handling and version codes remain owner tasks.

## Play publication prerequisites

Do not describe this preview as medically validated or ready for public patients. Complete native parity, qualified clinical/linguistic review, data-processing/retention/security review (including existing dependency-audit issues and process-local AI rate limiter), actual Android end-to-end testing and release signing first.

The owner must provide the developer identity/account, permanent package ID, real privacy policy and functioning account/data-deletion request process, app support contact, screenshots/store listing, content rating, ads/sponsorship disclosures, review access and accurate Data safety/Health apps declarations. No fake support email/privacy page, regulated approval or zero-retention claim was invented.

Official requirements checked 2026-11-18:

- New phone apps/updates require target API **36+** from August 31, 2026: [target API policy](https://support.google.com/googleplay/android-developer/answer/11926878).
- Health features require appropriate disclosures/privacy policy and the Health apps declaration: [Health Content and Services](https://support.google.com/googleplay/android-developer/answer/16679511). AI clinical review remains necessary; payment cannot influence urgency/specialty.
- Account creation requires in-app and external account/data-deletion request paths: [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111). Policy-link buttons alone do not fulfill this.
- Applicable newer personal developer accounts need at least **12 opted-in testers for 14 continuous days**, followed by a production-access application: [testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).
- Play receives a signed **AAB**, not the test APK: [Expo Android submission](https://docs.expo.dev/submit/android/). Google approval cannot be guaranteed.

## Actual checks

- PASS root TypeScript, lint, **180/180 tests**, production Next build with the additive native API.
- PASS native TypeScript, **12/12** tests (previous eight fee/review/time/digit/session cases plus native preview isolation, plugin idempotency/path-limit repair, unsupported-template failure and manifest protections).
- PASS Expo version-compatibility check; Android/Hermes export (~2.3 MB, 670 modules), including public TEST configuration. This is not an APK/AAB.
- PASS native Android project generation and **standalone `assemblePreview` APK compilation**, `ReactActivity`/native screens rather than a website container. Expo includes its optional SDK DOM module, but this app does not use it to render the interface.
- PASS APK v2 signature (`apksigner`); certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, test-only. PASS manifest identity, API 24/36, ARM64 and non-debuggable flag. PASS bundled interface/native runtime, ZIP 16 KB alignment and **all ARM64 ELF LOAD segment 16 KB alignment** static checks. PASS comparison against configured server credential values in bundled JavaScript (no values printed); delivered-file SHA-256 matches verified build.
- Final manifest has INTERNET, SDK SecureStore's biometric/fingerprint capabilities and its own signature-protected dynamic-receiver permission. It has no camera, microphone, location, external-storage or overlay permission. Cleartext and backup are disabled. No biometric prompt is requested by this app's current session adapter. Actual 16 KB-device runtime/phone behavior is still not established by static alignment checks.
- PASS `node tests/flows/native-api-smoke.mjs --test-project hyhvcnpbuakwaxoyenyw`: real fictional TEST patient/caregiver/doctor sign-ins; missing/invalid JWT denial; patient catalog response without cookies; unrelated-patient/caregiver/doctor AI denial; active profiles and RLS-scoped appointment reads; live/demo isolation with **zero** eligible live providers. No booking/medical-data/schema changes; only temporary Auth sessions, locally signed out afterward.
- APK compilation and static verification **PASS**. AAB production signing/submission, actual device interactions and native booking persistence **NOT RUN**. No phone attached (`adb devices` empty); virtualization unavailable, so no emulator test claimed. Full native parity, configured AI hosting, eligible directory data, privacy/deletion/clinical review and known dependency advisories remain release blockers.
- Native production-dependency audit reports **27 findings (25 high, 2 moderate)**, predominantly transitive build-tool chains through `picomatch` ReDoS ([GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)) plus `minimatch` glob amplification. The current registry's newest `picomatch` is 4.0.7 and still falls in the reported vulnerable range. npm's suggested forced Expo 50 downgrade is not an appropriate compatible fix; none was applied. No app feature accepts user glob patterns, but that does not make the audit a pass. A patched compatible dependency/toolchain review is another release blocker; do not run `npm audit fix --force` blindly.
