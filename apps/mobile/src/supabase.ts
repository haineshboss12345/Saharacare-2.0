import "react-native-url-polyfill/auto";
import { createClient, processLock } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { createSecureStorage } from "./secure-storage";
import { timedFetch } from "./network";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && /^https:\/\//.test(url) && key && !url.includes("your-project"));
// Build-time values are public. Never copy the server secret/service-role key.
export const supabase = configured ? createClient(url!, key!, {
  auth: {
    storage: createSecureStorage(SecureStore, Crypto.randomUUID),
    autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, lock: processLock,
  },
  global: { fetch: timedFetch },
}) : null;
