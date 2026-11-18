import type { TranslationKey } from "@/lib/i18n";

type FeaturePolicy = { allowsFeature(feature: string): boolean };
export function microphonePolicyBlocked(page: Document): boolean {
  const policies = page as Document & { permissionsPolicy?: FeaturePolicy; featurePolicy?: FeaturePolicy };
  try { return (policies.permissionsPolicy ?? policies.featurePolicy)?.allowsFeature("microphone") === false; }
  catch { return false; } // Unsupported introspection must not prevent the real request.
}

/** Classify only standard names, not arbitrary exception messages/device names. */
export function microphoneErrorKey(error: unknown, stage: "permission" | "recorder"): TranslationKey {
  const name = error && typeof error === "object" && "name" in error ? error.name : "";
  if (stage === "recorder") return name === "NotSupportedError" || name === "TypeError" ? "voiceRecorderUnsupported" : "voiceFailure";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") return "voiceDenied";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "voiceNoMicrophone";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return "voiceMicrophoneBusy";
  if (name === "SecurityError") return "voicePolicyBlocked";
  if (name === "OverconstrainedError") return "voiceNoMicrophone";
  return "voiceFailure";
}
