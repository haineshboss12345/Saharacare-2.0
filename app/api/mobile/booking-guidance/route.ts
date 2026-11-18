import { authenticateMobile } from "@/lib/mobile/auth";
import { handleBookingGuidance } from "@/lib/chat/booking-guidance";
import { readBoundedJson, RequestBodyError } from "@/lib/request-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const supabase = await authenticateMobile(request);
    if (!supabase) return Response.json({ error: "denied" }, { status: 401, headers });
    const raw = await readBoundedJson(request, 12000);
    return handleBookingGuidance(request, raw, crypto.randomUUID(), supabase);
  } catch (error) {
    if (error instanceof RequestBodyError) return Response.json({ error: "invalid_request" }, { status: error.status, headers });
    // No JWT, symptoms, account identifiers or provider message in diagnostics.
    console.error("[saharacare-mobile]", { event: "booking_guidance_unavailable" });
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
