import { createClient } from "@supabase/supabase-js";

// Dedicated storage key strictly isolated from local financial records (kharcha-book-data-v1)
export const AUTH_STORAGE_KEY = "kharcha-book-supabase-auth";

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

function isValidHttpsUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.hostname.includes("YOUR_PROJECT_REF");
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  isValidHttpsUrl(rawUrl) &&
  Boolean(rawAnonKey) &&
  !rawAnonKey.includes("YOUR_SUPABASE_");

let supabaseInstance = null;

/**
 * Isolated storage adapter that ONLY touches the dedicated auth session key.
 * Never clears or mutates kharcha-book-data-v1 or any other localStorage entry.
 */
const isolatedAuthStorage = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors cleanly so offline finance app keeps working
    }
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
};

/**
 * Returns the lazily created Supabase client, or null when not configured.
 * Uses ONLY the public publishable/anon key (never service_role).
 */
export function getSupabaseClient() {
  if (!isSupabaseConfigured) return null;
  if (supabaseInstance) return supabaseInstance;

  supabaseInstance = createClient(rawUrl, rawAnonKey, {
    auth: {
      storageKey: AUTH_STORAGE_KEY,
      storage: isolatedAuthStorage,
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  return supabaseInstance;
}

/**
 * Removes ONLY the isolated Supabase auth session key (safety helper on sign-out).
 */
export function clearAuthSessionOnly() {
  isolatedAuthStorage.removeItem(AUTH_STORAGE_KEY);
}
