# Appointment voice input

Normal route: `/patient/appointments#booking-helper` → **Help me choose** → **Describe symptoms by voice / आवाजबाट लक्षण बताउनुहोस्**. This is an alternative input to the completed symptom-options method, not a new assistant, clinical router, directory or booking store.

## Contracts and implementation

- `BookingVoiceInput.tsx`: explicit Gemini-processing consent, browser microphone permission, actual recording status, 45-second limit, Stop/Cancel, editable transcript, explicit transcript confirmation and Find hospitals and doctors. Typed recovery stays available even when a microphone cannot be used. Leaving/backgrounding cancels the request and releases tracks; version guards reject stale results. No audio or transcript is persisted in browser storage.
- `POST /api/chat/transcribe`: same-origin request, existing `auth.getUser()`/profile/subject authorization, active account and existing five-minute rate limiter. Accepts only consented JSON `{ audio: <base64 PCM WAV>, consent: true, patientId: null }`. Responses are private/no-store. Raw upload is bounded to 2 MB; accepted audio is mono PCM16, 16 kHz, 0.25–45 seconds, at most 1,440,044 bytes. Server verifies the complete WAV header and sample-derived duration, not a client duration. Silence is rejected before Google. Client compressed capture is decoded and converted to that fixed format before upload.
- `lib/chat/voice-transcription.ts`: installed `@google/genai` **2.17.1**, shared server-only Google client, `models.generateContent()` with inline WAV and JSON schema. Configurable `GEMINI_AUDIO_MODEL`, default **gemini-3.5-flash-lite** (official model documentation lists audio input and structured output). Two bounded ASR attempts with delay; 25-second request timeout. The parser rejects unknown fields, oversized output, fabricated confidence and malformed JSON. It preserves Nepali/mixed English words, negation, age, timing and units; all output must be checked by the patient.
- The transcription endpoint never searches providers or creates bookings. It can surface the **existing** emergency warning-sign result immediately, without introducing new rules. After confirmation, `BookingGuidance.tsx` feeds the edited text through the existing `/api/chat` `booking_guidance/guide` endpoint with additive `inputMode: "voice"`. Requests without this field default to the existing text/options behavior. Existing Gemini schema validation maps only allowed specialty IDs; existing `getDirectoryMatches()` supplies real provider/facility/affiliation/fee data. Provider information, SQL and booking authority never come from the model.
- Voice is now single-pass: no post-transcript questionnaire; matching providers open directly. Text/options retain targeted clarification. Emergency precedence, no-match/error responses, production clinical-review gate and explicit review/booking actions remain intact. The same `AppointmentRequestForm`/`HospitalBookingFlow` uses real slots and saves requested/confirmed status from the existing RPC; recording or selecting a recommendation does not book.
- Permissions-Policy consistently allows **same-origin** microphone requests across document entry routes; camera/geolocation remain denied. Browser permission and explicit recording consent are still required. A route-only exception does not work with Next client navigation: the original dashboard/login document policy persists. Microphone capture requires **HTTPS or localhost**, not a phone's plain HTTP LAN address. Promotion UI is suppressed on this clinical appointment route so it cannot cover urgent guidance.

## Configuration and boundaries

Existing private `GEMINI_API_KEY`, Supabase URL/publishable key and Auth setup are reused. Optional server-only `GEMINI_AUDIO_MODEL=gemini-3.5-flash-lite`; confirmed-symptom mapping continues to use **GEMINI_MODEL**, not a new reasoning model. No new packages, database tables/migrations, signing secret, speech-output integration or feature-specific clinical policy are required. Do not set `BOOKING_GUIDANCE_REVIEW_APPROVED=true` without the existing qualified clinical review. Absence of warning keywords is not proof of safety.

Audio/transcripts are processed transiently by Next and Gemini; they are not written to Supabase/Storage/analytics/logs. Google account retention/terms still apply; this is **not** a zero-provider-retention claim. Consent is per recording in the current component/request, not a saved consent registry. The existing rate limiter is process-local; multi-instance deployment still needs reviewed shared spend controls/provider quotas as documented in the prior handoff.

Existing test/live isolation is unchanged: project `hyhvcnpbuakwaxoyenyw` was owner-confirmed TEST. The two DB-backed sample pairs may appear there only through the current server/DB gates, with visible fictional/unverified labels. They are not made verified or paid by voice processing. Production uses existing strict eligibility. This feature does not insert providers or entitlements.

## Verification and manual acceptance

Automated suite: `npm.cmd test`; typecheck/lint/build use existing scripts. `tests/booking-voice.test.ts` covers consent/Auth/subject denial, limits, silence, strict PCM parsing, invalid/unclear ASR, safe errors and confirmation→existing-pipeline wiring. Existing guidance/booking tests still cover urgency, fabricated IDs, prompt injection, affiliations and atomic booking.

Opt-in integration verification (uses Google quota, fictional content only):

```text
node scripts/demo/booking-voice-sample.mjs --synthetic-test-audio
node --no-warnings --experimental-strip-types --loader ./tests/alias-loader.mjs tests/flows/booking-voice-browser.mjs --test-project hyhvcnpbuakwaxoyenyw <generated-SYNTHETIC-NE.wav>
```

The first command creates a clearly synthetic Nepali recording in OS temp using Google's speech API solely as a QA input generator; TTS is **not** part of the application feature. The browser test uses this file as Chrome's microphone input and otherwise real Auth, Gemini transcription/mapping, Supabase lookup and existing booking. Synthetic audio is not evidence of human pronunciation/recognition or physical-device permissions.

Manual acceptance still needs a human speaker: on HTTPS/localhost, record a short **fictional** Nepali symptom description with mixed English terms. Verify actual words, negation/timing, edit/confirm, no recommendations before confirmation, clarification when unclear, matches/fees, explicit booking/reload, permission-denied recovery, Cancel/background cleanup and both phone platforms. Do not send real identifying or medical data for testing. The user's latest reply arrived as **text**, not an attached recording, so it cannot count as a human audio test.

No deployment, production mutation, push or merge is authorized by this task.

## Single-pass voice recommendations — 2026-11-18

The user requested removal of the extra questions after voice input. Flow: Record → check/edit/confirm transcript → existing Gemini guidance → actual eligible providers. The model's voice-specific schema requires `clarification: null`; malformed output fails closed. `booking-safety.ts` shares existing non-diagnosis/urgency/injection rules between the text and voice prompts; no symptom keyword rules changed. `booking-guidance.ts` preserves emergency/urgent precedence, Auth, rate limiting and production clinical-review gating. Uncertainty stays `uncertain`, never becomes a routine/safe assessment: the server can show **only** configured eligible General Medicine with the existing visible uncertainty warning. If none exists, return honest `no_matches`, not an unrelated/sponsored substitute. Service failure remains an error, not a guessed recommendation. The single-pass/uncertainty experience also requires qualified review before production approval; it is not clinically validated by these tests.

`BookingGuidance.tsx` sends and preserves `inputMode` for retry, opens matches without a Show doctors detour, and keeps `BookingVoiceInput.tsx` mounted while navigating so Back retains the editable transcript. No matches/errors keep voice editing available. Use existing symptom options calls `onUseOptions` to restore the original options flow; manual browsing stays available. Explicit transcript checking and final booking confirmation are not removed. No booking, API key, model selection, table, migration or dependency changes.

Actual integration PASS with real TEST Auth, existing synthetic Nepali recording, real Google ASR, **one** real Gemini guidance call, real matching Supabase providers/fees, no clarification, preserved Back transcript and EN/NE 320/375/390px controls. Evidence: OS temp `saharacare-booking-voice-e2e-wkt87J/report.json` (`appointments: []`). Run the existing browser script with `--guidance-only` to stop before booking; the unflagged full-booking test still requires explicit opt-in and creates a test appointment. Recovery fixtures also PASS (`saharacare-booking-voice-e2e-qA8j4h`): denial, ASR error, silence, unclear transcript confirmation, no-match/edit recovery, stale reply cancellation and background cleanup. No human/physical-device or clinical-validation claim. Unit tests cover voice/text compatibility, one-pass schema, uncertainty boundaries, malformed/invented IDs, urgency, authorization and review gates.

```text
node --no-warnings --experimental-strip-types --loader ./tests/alias-loader.mjs tests/flows/booking-voice-browser.mjs --test-project hyhvcnpbuakwaxoyenyw <generated-SYNTHETIC-NE.wav> --guidance-only
```

## Microphone permission regression — 2026-11-18

Reproduced with real test-account sign-in and Chrome: dashboard document had `microphone=()`. Navigating with the existing Appointments link retained that document's policy; Start called `getUserMedia` but received `NotAllowedError` without a permission prompt. A hard reload of Appointments loaded the former route exception and allowed capture. Before-fix evidence: OS temp `saharacare-microphone-TfrAd4/report.json`.

Fix: `next.config.ts` now uses `microphone=(self)` consistently, not a route-only exception. `BookingVoiceInput.tsx` requests `{ audio: true, video: false }` directly from Start, without preselecting a device. `lib/chat/microphone-access.ts` distinguishes policy blocking, saved permission denial, missing/busy hardware and recorder failures. English/Nepali messages and a full-page Reload action replace the misleading catch-all permission error. No API key, backend, clinical, directory, booking or database rules changed.

**Existing open tabs need one full reload** to load the new document policy. Click Start recording and allow microphone access. If the browser has saved Block or OS/embedded-host access is denied, the site cannot override it: change that permission or use the local URL directly in Chrome/Edge. On phones use HTTPS; plain HTTP to a laptop LAN IP is not a secure recording context. Typed input remains available.

Permission-only regression (no ASR upload/booking/paid AI calls):

```text
node --no-warnings --experimental-strip-types --loader ./tests/alias-loader.mjs tests/flows/booking-microphone-browser.mjs --test-project hyhvcnpbuakwaxoyenyw
```

PASS with real Auth and client-side dashboard navigation; no microphone call before Start, policy permits the request, denied permission displays recovery, reset reaches `prompt`, granted permission starts MediaRecorder, Cancel stops all device tracks. Chrome used a virtual device and CDP-controlled permission decisions, **not** automatic fake-UI grants. Evidence: OS temp `saharacare-microphone-48q1mX/report.json`. This verifies the application's browser boundary, not a human seeing/accepting a native permission bubble or this user's physical microphone/embedded browser. Unit regression covers policy consistency and distinct hardware/permission/recorder errors.

## Official compatibility references

- [Google audio input guide](https://ai.google.dev/gemini-api/docs/audio): inline audio and WAV support; this app uses a much smaller 45-second limit than the provider maximum.
- [Gemini 3.5 Flash-Lite model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite): audio input, text output, structured JSON capability. The pinned SDK's `models.generateContent`, `responseJsonSchema`, `abortSignal` and `httpOptions.retryOptions` were checked locally; the actual configured key successfully processed the synthetic Nepali integration recording.
- [Google structured outputs](https://ai.google.dev/gemini-api/docs/structured-output): JSON shape does not prove clinical correctness. Existing runtime enum/specialty validation and clinical policy are retained.

## Checks actually performed in this task

- 160 project tests PASS; typecheck PASS; lint PASS (only the existing Next lint deprecation notice). Final production build result is recorded in the handoff.
- Actual Google ASR and mapping through the signed-in main page PASS with synthetic Nepali audio, not mock API responses. Corresponding sample doctor/hospital/fee/affiliation checked against real Supabase RPC results; saved requested appointment and reload verified. Sample state remains explicitly fictional/unverified, not a real clinical credential.
- Browser recovery fixtures PASS: denied microphone, ASR failure, silence, unclear transcript requiring confirmation, no-match/edit recovery, cancelled delayed reply ignored, and backgrounded microphone released (`saharacare-booking-voice-e2e-3jIgNP/report.json` in OS temp). These are deliberate error fixtures, not live-provider success evidence.
- EN/NE 320/375/390px real-auth layout checks PASS (`saharacare-booking-voice-e2e-MUzexh`), screenshots visually inspected.
- Actual anonymous `/api/chat/transcribe` request returned 401. The original options JSX and clinical-safety/backend-routing files remain unchanged; only a new alternative input and confirmed-text handoff were added.
