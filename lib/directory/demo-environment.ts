// Server-only configuration. Never infer permission from browser parameters.
export function hospitalBookingDemoEnabled() {
  return process.env.VERCEL_ENV !== "production"
    && (process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview")
    && process.env.HOSPITAL_BOOKING_DEMO === "true"
    && process.env.NEXT_PUBLIC_DEMO_MODE === "true";
}

/** Server-side explicit binding to a verified hosted TEST project, not a client flag. */
export function hospitalBookingTestEnabled() {
  if (process.env.VERCEL_ENV === "production" || !(process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview")
    || process.env.HOSPITAL_BOOKING_DEMO !== "true" || !/^[a-z0-9]{20}$/.test(process.env.HOSPITAL_BOOKING_TEST_PROJECT_REF ?? "")) return false;
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname === `${process.env.HOSPITAL_BOOKING_TEST_PROJECT_REF}.supabase.co`; }
  catch { return false; }
}
