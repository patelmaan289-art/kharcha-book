import React, { useEffect, useState } from "react";
import * as Icons from "lucide-react";
import { authService } from "../services/authService";

export default function AuthSection({ sessionUser, recoveryMode, onClearRecovery, notify }) {
  const configured = authService.isConfigured();
  const [mode, setMode] = useState("login"); // login | register | forgot | reset
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [profileName, setProfileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [unverifiedEmail, setUnverifiedEmail] = useState("");

  useEffect(() => {
    if (recoveryMode) {
      setMode("reset");
      setError("");
      setInfo("Enter a new password for your account.");
    }
  }, [recoveryMode]);

  useEffect(() => {
    let active = true;
    if (sessionUser?.id) {
      const metaName = sessionUser.user_metadata?.full_name || "";
      setProfileName(metaName);
      authService.getProfile(sessionUser.id).then(({ profile }) => {
        if (active && profile?.full_name) {
          setProfileName(profile.full_name);
        }
      });
    } else {
      setProfileName("");
    }
    return () => {
      active = false;
    };
  }, [sessionUser?.id]);

  const resetMessages = () => {
    setError("");
    setInfo("");
  };

  const handleLogin = async e => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    const res = await authService.signIn({ email, password });
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      if ((res.error || "").toLowerCase().includes("verify your email")) {
        setUnverifiedEmail(email.trim());
      }
      return;
    }
    setPassword("");
    setUnverifiedEmail("");
    notify?.(res.message);
  };

  const handleRegister = async e => {
    e.preventDefault();
    resetMessages();
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const res = await authService.signUp({ email, password, fullName });
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setPassword("");
    setConfirmPassword("");
    if (res.needsEmailVerification) {
      setUnverifiedEmail(email.trim());
      setInfo(res.message);
      setMode("login");
    } else {
      notify?.(res.message);
    }
  };

  const handleForgot = async e => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    const res = await authService.sendPasswordReset(email);
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setInfo(res.message);
  };

  const handlePasswordReset = async e => {
    e.preventDefault();
    resetMessages();
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const res = await authService.updatePassword(password);
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setPassword("");
    setConfirmPassword("");
    setInfo(res.message);
    notify?.(res.message);
    onClearRecovery?.();
    setMode("login");
  };

  const handleResendVerification = async () => {
    const target = unverifiedEmail || email.trim();
    if (!target) {
      setError("Enter your email address first.");
      return;
    }
    resetMessages();
    setLoading(true);
    const res = await authService.resendVerificationEmail(target);
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setInfo(res.message);
  };

  const handleSaveProfile = async e => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    const res = await authService.updateProfile({ user: sessionUser, fullName: profileName });
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setInfo(res.message);
    notify?.(res.message);
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setLoading(true);
    const res = await authService.signInWithGoogle();
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    if (res.message) {
      setInfo(res.message);
    }
  };

  const handleLogout = async () => {
    resetMessages();
    setLoading(true);
    const res = await authService.signOut();
    setLoading(false);
    notify?.(res.message);
  };

  const emailVerified = Boolean(sessionUser?.email_confirmed_at || sessionUser?.confirmed_at);

  return (
    <div className="card">
      <div className="cardhead">
        <div>
          <h3>Online Account (Optional)</h3>
          <small>
            Sign in only if you want an online Kharcha Book account. Financial transactions stay 100% local on this device.
          </small>
        </div>
        <span className={`badge-tag ${sessionUser ? "income" : "active"}`}>
          {sessionUser ? "SIGNED IN" : configured ? "OPTIONAL" : "OFFLINE ONLY"}
        </span>
      </div>

      {!configured ? (
        <div className="kb-status-box muted">
          <Icons.WifiOff size={16} />
          <span>
            Online authentication is not configured for this build yet. Add <code>VITE_SUPABASE_URL</code> and{" "}
            <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env</code> and rebuild to enable login/registration.
          </span>
        </div>
      ) : mode === "reset" && sessionUser ? (
        <form onSubmit={handlePasswordReset} className="kb-stack-form">
          <div className="field">
            <span>New Password</span>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              minLength={8}
              required
            />
          </div>
          <div className="field">
            <span>Confirm New Password</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              minLength={8}
              required
            />
          </div>
          {error && <div className="kb-status-box error">{error}</div>}
          {info && <div className="kb-status-box success">{info}</div>}
          <div className="kb-btn-row">
            <button type="submit" className="primary" disabled={loading}>
              {loading ? "Updating..." : "Update Password"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={loading}
              onClick={() => {
                onClearRecovery?.();
                setMode("login");
                resetMessages();
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : sessionUser ? (
        <div className="kb-stack-form">
          <div className="kb-account-summary">
            <div>
              <b>{sessionUser.email}</b>
              <small>
                Status: {emailVerified ? "Email Verified" : "Verification Pending"}
              </small>
            </div>
            <span className={`badge-tag ${emailVerified ? "income" : "due"}`}>
              {emailVerified ? "VERIFIED" : "UNVERIFIED"}
            </span>
          </div>

          {!emailVerified && (
            <button
              type="button"
              className="secondary"
              disabled={loading}
              onClick={() => authService.resendVerificationEmail(sessionUser.email).then(r => {
                if (r.success) setInfo(r.message);
                else setError(r.error);
              })}
            >
              <Icons.MailCheck size={16} /> Resend Verification Email
            </button>
          )}

          <form onSubmit={handleSaveProfile} className="kb-stack-form">
            <div className="field">
              <span>Account Profile Name</span>
              <input
                type="text"
                value={profileName}
                onChange={e => setProfileName(e.target.value)}
                placeholder="Your display name"
                maxLength={80}
              />
            </div>
            {error && <div className="kb-status-box error">{error}</div>}
            {info && <div className="kb-status-box success">{info}</div>}
            <div className="kb-btn-row">
              <button type="submit" className="primary" disabled={loading}>
                {loading ? "Saving..." : "Save Profile"}
              </button>
              <button type="button" className="secondary" disabled={loading} onClick={handleLogout}>
                <Icons.LogOut size={16} /> Logout
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="kb-stack-form">
          <div className="chips" style={{ margin: 0 }}>
            {[
              ["login", "Sign In"],
              ["register", "Register"],
              ["forgot", "Forgot Password"]
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={mode === id ? "chip active" : "chip"}
                onClick={() => {
                  setMode(id);
                  resetMessages();
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {(mode === "login" || mode === "register") && (
            <>
              <button
                type="button"
                className="kb-google-btn"
                disabled={loading}
                onClick={handleGoogleSignIn}
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
                  <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/>
                  <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
                  <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
                </svg>
                <span>{loading ? "Connecting..." : "Continue with Google"}</span>
              </button>

              <div className="kb-auth-divider">
                <span>or with email</span>
              </div>
            </>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegister} className="kb-stack-form">
              <div className="field">
                <span>Full Name</span>
                <input
                  type="text"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="Your name"
                  maxLength={80}
                  required
                />
              </div>
              <div className="field">
                <span>Email Address</span>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>
              <div className="formgrid">
                <div className="field">
                  <span>Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Min 8 chars"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div className="field">
                  <span>Confirm Password</span>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>
              {error && <div className="kb-status-box error">{error}</div>}
              {info && <div className="kb-status-box success">{info}</div>}
              <button type="submit" className="primary" disabled={loading}>
                <Icons.UserPlus size={16} /> {loading ? "Creating account..." : "Create Account"}
              </button>
            </form>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="kb-stack-form">
              <div className="field">
                <span>Email Address</span>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>
              <div className="field">
                <span>Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Your password"
                  autoComplete="current-password"
                  required
                />
              </div>
              {error && <div className="kb-status-box error">{error}</div>}
              {info && <div className="kb-status-box success">{info}</div>}
              <div className="kb-btn-row">
                <button type="submit" className="primary" disabled={loading}>
                  <Icons.LogIn size={16} /> {loading ? "Signing in..." : "Sign In"}
                </button>
                {unverifiedEmail && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={loading}
                    onClick={handleResendVerification}
                  >
                    Resend Verification
                  </button>
                )}
              </div>
            </form>
          )}

          {mode === "forgot" && (
            <form onSubmit={handleForgot} className="kb-stack-form">
              <div className="field">
                <span>Account Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>
              {error && <div className="kb-status-box error">{error}</div>}
              {info && <div className="kb-status-box success">{info}</div>}
              <button type="submit" className="primary" disabled={loading}>
                <Icons.Mail size={16} /> {loading ? "Sending..." : "Send Password Reset Link"}
              </button>
            </form>
          )}
        </div>
      )}

      <p className="privacy" style={{ marginBottom: 0 }}>
        🔒 <b>Transactions stay local.</b> Online login only stores your account profile in Supabase with Row Level Security. Signing out never deletes local data.
      </p>
    </div>
  );
}
