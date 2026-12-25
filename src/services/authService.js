import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { getSupabaseClient, isSupabaseConfigured, clearAuthSessionOnly } from "./supabaseClient";

export const ANDROID_AUTH_REDIRECT_URL =
  (import.meta.env.VITE_SUPABASE_ANDROID_REDIRECT_URL || "").trim() || "com.vault.expense://auth/callback";

function getRedirectUrl() {
  if (Capacitor.isNativePlatform()) {
    return ANDROID_AUTH_REDIRECT_URL;
  }
  const configured = (import.meta.env.VITE_SUPABASE_REDIRECT_URL || "").trim();
  if (configured) return configured;
  try {
    if (window.location?.origin && window.location.origin.startsWith("http")) {
      return window.location.origin;
    }
  } catch {}
  return undefined;
}

function mapAuthError(err) {
  if (!err) return "Authentication failed. Please try again.";
  const msg = String(err.message || err).toLowerCase();

  if (msg.includes("failed to fetch") || msg.includes("network") || msg.includes("offline")) {
    return "No internet connection. Your local Kharcha Book data remains available offline.";
  }
  if (msg.includes("invalid login credentials")) {
    return "Incorrect email or password.";
  }
  if (msg.includes("email not confirmed")) {
    return "Please verify your email address before signing in. You can resend the verification link below.";
  }
  if (msg.includes("user already registered") || msg.includes("already been registered")) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (msg.includes("password should be at least") || msg.includes("weak password")) {
    return "Password must be at least 8 characters long.";
  }
  if (msg.includes("rate limit") || msg.includes("too many requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  return err.message || "Authentication failed. Please try again.";
}

function ensureClient() {
  if (!isSupabaseConfigured) {
    throw new Error("Online account login is not configured yet for this build.");
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("Online account login is not available.");
  }
  return client;
}

function validateEmail(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new Error("Please enter a valid email address.");
  }
  return clean;
}

function validatePassword(password) {
  const val = String(password || "");
  if (val.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }
  return val;
}

export const authService = {
  isConfigured() {
    return isSupabaseConfigured;
  },

  async getSession() {
    if (!isSupabaseConfigured) return { session: null, user: null };
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.auth.getSession();
      if (error) {
        return { session: null, user: null, error: mapAuthError(error) };
      }
      return { session: data?.session || null, user: data?.session?.user || null };
    } catch (err) {
      return { session: null, user: null, error: mapAuthError(err) };
    }
  },

  subscribe(callback) {
    if (!isSupabaseConfigured) return () => {};
    try {
      const client = getSupabaseClient();
      const { data } = client.auth.onAuthStateChange((event, session) => {
        callback({ event, session: session || null, user: session?.user || null });
      });
      return () => {
        try {
          data?.subscription?.unsubscribe();
        } catch {}
      };
    } catch {
      return () => {};
    }
  },

  async signUp({ email, password, fullName }) {
    try {
      const client = ensureClient();
      const cleanEmail = validateEmail(email);
      const validPassword = validatePassword(password);
      const cleanName = String(fullName || "").trim().slice(0, 80);

      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password: validPassword,
        options: {
          data: { full_name: cleanName },
          emailRedirectTo: getRedirectUrl()
        }
      });
      if (error) return { success: false, error: mapAuthError(error) };

      const needsEmailVerification = Boolean(data?.user && !data?.session);
      return {
        success: true,
        user: data?.user || null,
        session: data?.session || null,
        needsEmailVerification,
        message: needsEmailVerification
          ? "Account created! Check your email to verify your address before signing in."
          : "Account created and signed in!"
      };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  },

  async signIn({ email, password }) {
    try {
      const client = ensureClient();
      const cleanEmail = validateEmail(email);
      if (!password) {
        return { success: false, error: "Please enter your password." };
      }

      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password: String(password)
      });
      if (error) return { success: false, error: mapAuthError(error) };

      return {
        success: true,
        user: data?.user || null,
        session: data?.session || null,
        message: "Signed in successfully!"
      };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  },

  async signInWithGoogle() {
    try {
      const client = ensureClient();
      const redirectTo = getRedirectUrl();
      const isNative = Capacitor.isNativePlatform();

      const { data, error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          skipBrowserRedirect: isNative,
          queryParams: {
            prompt: "select_account"
          }
        }
      });

      if (error) return { success: false, error: mapAuthError(error) };

      if (isNative) {
        if (!data?.url) {
          return { success: false, error: "Could not start Google sign-in." };
        }
        // Open in Chrome Custom Tab (Google blocks OAuth inside embedded WebViews)
        await Browser.open({ url: data.url, presentationStyle: "popover" });
        return {
          success: true,
          pending: true,
          message: "Complete Google sign-in in your browser..."
        };
      }

      // On web, Supabase automatically redirects the browser
      return { success: true, pending: true };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  },

  async handleOAuthCallback(rawUrl) {
    if (!rawUrl || !isSupabaseConfigured) return { handled: false };
    try {
      const parsed = new URL(rawUrl);
      const isAppAuthCallback =
        parsed.protocol === "com.vault.expense:" &&
        parsed.hostname === "auth" &&
        parsed.pathname.startsWith("/callback");
      if (!isAppAuthCallback) return { handled: false };

      // Close Chrome Custom Tab if open
      if (Capacitor.isNativePlatform()) {
        try {
          await Browser.close();
        } catch {}
      }

      const client = getSupabaseClient();
      const hashParams = new URLSearchParams(parsed.hash ? parsed.hash.slice(1) : "");
      const queryParams = parsed.searchParams;

      const errDesc = queryParams.get("error_description") || hashParams.get("error_description") || queryParams.get("error") || hashParams.get("error");
      if (errDesc) {
        return {
          handled: true,
          success: false,
          error: mapAuthError(decodeURIComponent(errDesc.replace(/\+/g, " ")))
        };
      }

      const code = queryParams.get("code");
      if (code) {
        const { data, error } = await client.auth.exchangeCodeForSession(code);
        if (error) return { handled: true, success: false, error: mapAuthError(error) };
        const isRecovery = queryParams.get("type") === "recovery" || hashParams.get("type") === "recovery";
        return {
          handled: true,
          success: true,
          isRecovery,
          user: data?.user || null,
          session: data?.session || null,
          message: isRecovery ? "Enter a new password." : "Signed in with Google!"
        };
      }

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      if (accessToken && refreshToken) {
        const { data, error } = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken
        });
        if (error) return { handled: true, success: false, error: mapAuthError(error) };
        const isRecovery = hashParams.get("type") === "recovery";
        return {
          handled: true,
          success: true,
          isRecovery,
          user: data?.user || null,
          session: data?.session || null,
          message: isRecovery ? "Enter a new password." : "Signed in with Google!"
        };
      }

      return { handled: true, success: false, error: "Sign-in response did not include a valid session." };
    } catch (err) {
      return { handled: true, success: false, error: mapAuthError(err) };
    }
  },

  async signOut() {
    try {
      if (isSupabaseConfigured) {
        const client = getSupabaseClient();
        await client.auth.signOut({ scope: "local" });
      }
      // Always remove ONLY the isolated auth session key; never touch financial data!
      clearAuthSessionOnly();
      return { success: true, message: "Signed out. Your local financial data was not modified." };
    } catch {
      clearAuthSessionOnly();
      return { success: true, message: "Signed out locally. Your financial data was not modified." };
    }
  },

  async sendPasswordReset(email) {
    try {
      const client = ensureClient();
      const cleanEmail = validateEmail(email);
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: getRedirectUrl()
      });
      if (error) return { success: false, error: mapAuthError(error) };
      return {
        success: true,
        message: "If an account exists for that email, a password reset link has been sent."
      };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  },

  async updatePassword(newPassword) {
    try {
      const client = ensureClient();
      const validPassword = validatePassword(newPassword);
      const { error } = await client.auth.updateUser({ password: validPassword });
      if (error) return { success: false, error: mapAuthError(error) };
      return { success: true, message: "Password updated successfully!" };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  },

  async resendVerificationEmail(email) {
    try {
      const client = ensureClient();
      const cleanEmail = validateEmail(email);
      const { error } = await client.auth.resend({
        type: "signup",
        email: cleanEmail,
        options: { emailRedirectTo: getRedirectUrl() }
      });
      if (error) return { success: false, error: mapAuthError(error) };
      return { success: true, message: "Verification email resent. Please check your inbox." };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  },

  async getProfile(userId) {
    if (!isSupabaseConfigured || !userId) return { profile: null };
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from("profiles")
        .select("id, full_name, email, updated_at")
        .eq("id", userId)
        .maybeSingle();
      if (error) return { profile: null, error: mapAuthError(error) };
      return { profile: data || null };
    } catch (err) {
      return { profile: null, error: mapAuthError(err) };
    }
  },

  async updateProfile({ user, fullName }) {
    try {
      const client = ensureClient();
      if (!user?.id) return { success: false, error: "Not signed in." };
      const cleanName = String(fullName || "").trim().slice(0, 80);
      if (!cleanName) return { success: false, error: "Please enter your name." };

      // Keep auth metadata in sync
      await client.auth.updateUser({ data: { full_name: cleanName } });

      // Upsert into RLS-protected profiles table (own record only)
      const { data, error } = await client
        .from("profiles")
        .upsert(
          {
            id: user.id,
            full_name: cleanName,
            email: user.email || "",
            updated_at: new Date().toISOString()
          },
          { onConflict: "id" }
        )
        .select("id, full_name, email, updated_at")
        .single();

      if (error) return { success: false, error: mapAuthError(error) };
      return { success: true, profile: data, message: "Online profile updated!" };
    } catch (err) {
      return { success: false, error: mapAuthError(err) };
    }
  }
};
