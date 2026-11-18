import { Buffer } from "node:buffer";
import { createClient } from "@/lib/supabase/server";
import { ChatAccessError, getAuthenticatedChatActor, resolveChatSubject } from "@/lib/chat/context";
import { checkChatRateLimit } from "@/lib/chat/rate-limit";
import { safeAIProviderDiagnostic } from "@/lib/chat/gemini-adapter";
import { getBookingUrgencyFloor } from "@/lib/chat/booking-safety";
import { transcribeBookingAudio } from "@/lib/chat/voice-transcription";
import { inspectHealthWav, MAX_AUDIO_BYTES } from "@/lib/chat/voice-audio";
import { isSameOriginMutation } from "@/lib/notifications/subscription";
import { readBoundedJson, RequestBodyError } from "@/lib/request-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return json({ error: "denied" }, 403);
  try {
    const supabase = await createClient(), actor = await getAuthenticatedChatActor(supabase);
    const { data: profile, error } = await supabase.from("profiles").select("account_status").eq("id", actor.id).maybeSingle();
    if (error || profile?.account_status !== "active") return json({ error: "denied" }, 403);
    if (!checkChatRateLimit(actor.id + ":booking-audio").allowed) return json({ error: "rate_limited" }, 429);
    const raw = await readBoundedJson(request, 2_000_000);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return json({ error: "invalid_audio" }, 400);
    const input = raw as Record<string, unknown>;
    if (Object.keys(input).some(key => !["audio", "consent", "patientId"].includes(key)) || input.consent !== true
      || typeof input.audio !== "string" || input.audio.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.audio) || (input.patientId != null && typeof input.patientId !== "string")) return json({ error: "invalid_audio" }, 400);
    await resolveChatSubject(supabase, actor, input.patientId as string | null ?? null);
    const bytes = Buffer.from(input.audio, "base64");
    const details = inspectHealthWav(bytes);
    if (details.silent) return json({ error: "silence" }, 422);
    const transcript = await transcribeBookingAudio(bytes, request.signal);
    if (request.signal.aborted) return json({ error: "cancelled" }, 499);
    if (transcript.status === "silence") return json({ error: "silence" }, 422);
    // Reuse existing warning signs immediately; no routine recommendation until
    // the edited transcript is explicitly submitted through existing guidance.
    const floor = getBookingUrgencyFloor(transcript.transcript, null);
    return json({ ...transcript, urgency: floor?.urgency ?? null });
  } catch (error) {
    if (error instanceof ChatAccessError) return json({ error: "denied" }, error.status);
    if (error instanceof RequestBodyError) return json({ error: "invalid_audio" }, error.status);
    if (error instanceof Error && error.message === "audio_invalid") return json({ error: "invalid_audio" }, 400);
    console.error("[saharacare-booking-voice]", { event: "transcription_failed", ...safeAIProviderDiagnostic(error, "request") });
    return json({ error: "unavailable" }, 503);
  }
}
