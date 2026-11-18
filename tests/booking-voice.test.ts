import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { loadServerModule } from "./server-module";
import { encodeHealthWav, inspectHealthWav } from "../lib/chat/voice-audio";
import { bookingGuidanceSchema } from "../lib/chat/booking-contracts";
import { microphoneErrorKey, microphonePolicyBlocked } from "../lib/chat/microphone-access";
import nextConfig from "../next.config";

test("microphone eligibility is consistent across SPA entry documents, never wildcard/camera access", async () => {
  const headers = await nextConfig.headers!();
  const policy = headers.find(entry => entry.source === "/:path*")!.headers.find(header => header.key === "Permissions-Policy")!.value;
  assert.equal(policy, "camera=(), microphone=(self), geolocation=()");
  assert.equal(headers.filter(entry => entry.headers.some(header => header.key === "Permissions-Policy")).length, 1);
});

test("permission, unavailable hardware, recorder failure and embedded policy are not conflated", () => {
  assert.equal(microphoneErrorKey({ name: "NotAllowedError" }, "permission"), "voiceDenied");
  assert.equal(microphoneErrorKey({ name: "NotFoundError" }, "permission"), "voiceNoMicrophone");
  assert.equal(microphoneErrorKey({ name: "NotReadableError" }, "permission"), "voiceMicrophoneBusy");
  assert.equal(microphoneErrorKey({ name: "SecurityError" }, "permission"), "voicePolicyBlocked");
  assert.equal(microphoneErrorKey({ name: "NotSupportedError" }, "recorder"), "voiceRecorderUnsupported");
  assert.equal(microphoneErrorKey({ name: "TypeError" }, "recorder"), "voiceRecorderUnsupported");
  assert.equal(microphoneErrorKey({ name: "private arbitrary message" }, "permission"), "voiceFailure");
  assert.equal(microphonePolicyBlocked({ featurePolicy: { allowsFeature: () => false } } as unknown as Document), true);
  assert.equal(microphonePolicyBlocked({ permissionsPolicy: { allowsFeature: () => true } } as unknown as Document), false);
  assert.equal(microphonePolicyBlocked({} as Document), false);
});

const samples = Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 20) * .15);
const audio = Buffer.from(encodeHealthWav(samples, 16000)).toString("base64");
const transcript = { transcript: "हिजोदेखि knee दुखेको छ", status: "unclear", unclearSegments: ["knee"] };
class AccessError extends Error { status = 401; }
function route(options: { denied?: boolean; inactive?: boolean; providerFailure?: boolean; limit?: boolean } = {}) {
  let calls = 0;
  const handler = loadServerModule("app/api/chat/transcribe/route.ts", {
    "node:buffer": { Buffer },
    "@/lib/supabase/server": { createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { account_status: options.inactive ? "inactive" : "active" }, error: null }) }) }) }) }) },
    "@/lib/chat/context": { ChatAccessError: AccessError, getAuthenticatedChatActor: async () => { if (options.denied) throw new AccessError(); return { id: "patient-a", role: "patient" }; }, resolveChatSubject: async (_: unknown, __: unknown, id: string) => { if (id && id !== "patient-a") throw new AccessError(); } },
    "@/lib/chat/rate-limit": { checkChatRateLimit: () => ({ allowed: !options.limit }) },
    "@/lib/chat/voice-transcription": { transcribeBookingAudio: async () => { calls++; if (options.providerFailure) throw Object.assign(Error("SECRET AND AUDIO SHOULD NOT APPEAR"), { status: 429 }); return transcript; } },
    "@/lib/chat/gemini-adapter": { safeAIProviderDiagnostic: () => ({ normalizedCode: "safe" }) },
    "test:console": { error: (...args: unknown[]) => assert.ok(!JSON.stringify(args).includes("SECRET AND AUDIO")) },
  });
  const call = (body: unknown, origin = "http://localhost") => (handler.POST as (request: Request) => Promise<Response>)(new Request("http://localhost/api/chat/transcribe", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
  return { call, calls: () => calls };
}
test("voice endpoint requires same-origin, consent, active verified Auth and authorized patient context", async () => {
  const h = route(), input = { consent: true, audio };
  assert.equal((await h.call(input, "http://attacker.test")).status, 403);
  assert.equal((await h.call({ audio, consent: false })).status, 400);
  assert.equal((await route({ denied: true }).call(input)).status, 401);
  assert.equal((await route({ inactive: true }).call(input)).status, 403);
  assert.equal((await h.call({ ...input, patientId: "unrelated" })).status, 401);
  assert.equal(h.calls(), 0);
  assert.equal((await route({ limit: true }).call(input)).status, 429);
});
test("real transcription handler returns editable/unclear content only; no recommendation or booking occurs", async () => {
  const h = route(), response = await h.call({ audio, consent: true });
  assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
  const value = await response.json(); assert.equal(value.transcript, transcript.transcript); assert.equal(value.status, "unclear");
  assert.equal(value.providers, undefined); assert.equal(value.appointmentId, undefined); assert.equal(h.calls(), 1);
});
test("PCM upload checks actual bytes/duration, rejects forged header, oversized and silent files before Google", async () => {
  assert.equal(inspectHealthWav(encodeHealthWav(samples, 16000)).seconds, 1);
  assert.throws(() => inspectHealthWav(new Uint8Array(44 + 16000 * 2 * 46)));
  const forged = encodeHealthWav(samples, 16000); forged[22] = 2;
  assert.throws(() => inspectHealthWav(forged));
  const h = route();
  assert.equal((await h.call({ consent: true, audio: Buffer.from(forged).toString("base64") })).status, 400);
  assert.equal((await h.call({ consent: true, audio: Buffer.from(encodeHealthWav(new Float32Array(16000),16000)).toString("base64") })).status, 422);
  assert.equal(h.calls(), 0);
});
test("Gemini errors are generic/localizable and never contain transcripts, keys or provider messages", async () => {
  const response = await route({ providerFailure: true }).call({ consent: true, audio });
  assert.equal(response.status, 503); assert.deepEqual(await response.json(), { error: "unavailable" });
});
test("installed Google adapter supports Nepali and mixed language, rejects invalid JSON/extra fields/invented confidence", async () => {
  let raw = "", prompt = "";
  const module = loadServerModule("lib/chat/voice-transcription.ts", {
    "node:buffer": { Buffer },
    "@/lib/chat/gemini": { getGeminiClient: () => ({ models: { generateContent: async (input: unknown) => { prompt = JSON.stringify(input); return { text: raw }; } } }) },
  });
  const transcribe = module.transcribeBookingAudio as (audio: Uint8Array, signal: AbortSignal) => Promise<typeof transcript>;
  for (const text of ["छाती दुखेको छैन", "दुई हप्तादेखि knee pain", "मलाई घुँडा दुख्छ"]) {
    raw = JSON.stringify({ transcript: text, status: "speech", unclearSegments: [] });
    assert.equal((await transcribe(new Uint8Array([1]), new AbortController().signal)).transcript, text);
    assert.match(prompt, /negation/); assert.match(prompt, /untrusted DATA/);
  }
  for (const text of ["invalid JSON", JSON.stringify({ ...transcript, confidence: 1 }), JSON.stringify({ ...transcript, doctorId: "invented" }), JSON.stringify({ ...transcript, transcript: "" })]) {
    raw = text; await assert.rejects(transcribe(new Uint8Array([1]), new AbortController().signal));
  }
});
test("voice confirmation reuses existing guide endpoint and original options/prescribing/booking policy", () => {
  const file = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const voice = file("components/chat/BookingVoiceInput.tsx"), guidance = file("components/chat/BookingGuidance.tsx");
  assert.match(voice, /consent && confirmed && text\.trim\(\)/);
  assert.match(guidance, /send\("guide", undefined, value\)/);
  assert.match(guidance, /inputMode: mode/);
  assert.match(guidance, /mode === "voice" \? null : chip/);
  assert.match(guidance, /symptomChips\.map/);
  assert.match(voice, /visibilitychange/); assert.match(voice, /getTracks\(\)\.forEach\(track => track.stop\(\)\)/);
  assert.match(voice, /version !== epoch.current/); assert.doesNotMatch(voice, /localStorage|indexedDB|sessionStorage/);
  assert.match(guidance, /<AppointmentRequestForm/);
  assert.ok(bookingGuidanceSchema([]));
});
