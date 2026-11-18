import { createClient } from "@supabase/supabase-js";

/** Native requests use a verified user JWT, never web cookies or a service key. */
export function mobileBearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (!authorization || authorization.length > 10000) return null;
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(authorization);
  return match?.[1] ?? null;
}

export async function authenticateMobile(request: Request) {
  const token = mobileBearerToken(request);
  if (!token) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("mobile_auth_configuration");
  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  // getUser contacts Supabase Auth; decoding unverified JWT claims is insufficient.
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return null;
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("id,role,account_status").eq("id", user.id).maybeSingle();
  if (profileError || !profile || profile.account_status !== "active" || !["patient", "caregiver"].includes(profile.role)) return null;
  return supabase;
}
