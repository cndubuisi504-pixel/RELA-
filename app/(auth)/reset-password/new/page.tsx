"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, AuthFooterLink } from "@/components/auth/AuthShell";
import { Field } from "@/components/ui/Field";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Alert } from "@/components/ui/Alert";

export default function NewPasswordPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [manualEmail, setManualEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    let mounted = true;

    async function initSession() {
      try {
        if (typeof window !== "undefined") {
          const hash = window.location.hash.replace(/^#/, "");
          const hashParams = new URLSearchParams(hash);
          const searchParams = new URLSearchParams(window.location.search);

          // Check if link reported an error (e.g. otp_expired)
          const errDesc = hashParams.get("error_description") || searchParams.get("error_description");
          if (errDesc && !searchParams.get("token_hash") && !hashParams.get("access_token")) {
            if (mounted) {
              setError(decodeURIComponent(errDesc.replace(/\+/g, " ")));
            }
          }

          // 1. Check if token_hash was passed in search params
          const tokenHash = searchParams.get("token_hash");
          if (tokenHash) {
            const { data, error: vErr } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: "recovery",
            });
            if (!vErr && data?.user && mounted) {
              setUserEmail(data.user.email ?? "your account");
              setLoading(false);
              return;
            }
          }

          // 2. Check if code was passed in search params (PKCE flow)
          const code = searchParams.get("code");
          if (code) {
            const { data, error: cErr } = await supabase.auth.exchangeCodeForSession(code);
            if (!cErr && data?.user && mounted) {
              setUserEmail(data.user.email ?? "your account");
              setLoading(false);
              return;
            }
          }

          // 3. Check if access_token was passed in hash (Implicit flow)
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          if (accessToken) {
            const { data, error: setErr } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken || "",
            });
            if (setErr) console.error("setSession error:", setErr);
            const user = data?.user || (await supabase.auth.getUser()).data?.user;
            if (mounted && user) {
              setUserEmail(user.email ?? "your account");
              setLoading(false);
              return;
            }
          }
        }

        // 4. Check active session in cookies
        const { data: { user } } = await supabase.auth.getUser();
        if (mounted && user) {
          setUserEmail(user.email ?? "your account");
          setLoading(false);
          return;
        }

        const { data: { session } } = await supabase.auth.getSession();
        if (mounted && session?.user) {
          setUserEmail(session.user.email ?? "your account");
          setLoading(false);
          return;
        }

        if (mounted) {
          setLoading(false);
        }
      } catch (err: any) {
        console.error("Init recovery error:", err);
        if (mounted) {
          setError(err?.message || "Failed to verify reset link.");
          setLoading(false);
        }
      }
    }

    initSession();

    return () => {
      mounted = false;
    };
  }, [supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }

    if (confirmPassword && password !== confirmPassword) {
      setError("Passwords do not match. Please ensure both passwords match.");
      return;
    }

    setSaving(true);

    try {
      // If user has no active session, verify via email + OTP code
      if (!userEmail) {
        const cleanEmail = manualEmail.trim().toLowerCase();
        const cleanOtp = otpCode.trim();

        if (!cleanEmail) {
          setError("Please enter the email address on your account.");
          setSaving(false);
          return;
        }
        if (!cleanOtp || cleanOtp.length < 6) {
          setError("Please enter the 8-digit verification code sent to your email.");
          setSaving(false);
          return;
        }

        const { data: otpData, error: otpErr } = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanOtp,
          type: "recovery",
        });

        if (otpErr || !otpData?.user) {
          setError(otpErr?.message || "Invalid or expired verification code. Please request a fresh reset link.");
          setSaving(false);
          return;
        }
      }

      const { error: updateErr } = await supabase.auth.updateUser({ password });

      if (updateErr) {
        setError(updateErr.message || "Could not update password. Please request a fresh reset link.");
        setSaving(false);
        return;
      }

      // Sign out to enforce clean login with newly minted password
      try {
        await supabase.auth.signOut();
      } catch {}

      router.push(
        "/login?notice=" +
          encodeURIComponent("Password updated successfully! Please sign in with your new password.")
      );
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred while saving your password.");
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <AuthShell title="Choose a new password" subtitle="Verifying your reset link…">
        <div className="flex justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
        </div>
      </AuthShell>
    );
  }

  if (!userEmail) {
    return (
      <AuthShell
        title="Set new password"
        subtitle="Enter your email and the 8-digit code from your reset email, or pick a new password."
        footer={<AuthFooterLink prompt="Remembered it?" href="/login" label="Back to log in" />}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="rounded-xl border border-line bg-surface-2 p-3 text-[12.5px] leading-relaxed text-ink-2">
            💡 If your email link was previewed or opened in another browser, enter your email and the <strong>8-digit code</strong> from your email to set your new password directly.
          </div>

          <Field
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@business.com"
            value={manualEmail}
            onChange={(e) => setManualEmail(e.target.value)}
            required
          />

          <Field
            label="8-digit code from email"
            name="otp"
            type="text"
            inputMode="numeric"
            placeholder="e.g. 53030370"
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value)}
            required
            hint="Check your inbox for the reset code."
          />

          <Field
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Field
            label="Confirm new password"
            name="confirm_password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            placeholder="Repeat your new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />

          <SubmitButton pending={saving} pendingLabel="Setting new password…">
            Save new password
          </SubmitButton>

          <div className="pt-2 text-center text-[13px]">
            <Link href="/reset-password" className="text-[var(--accent-text)] hover:underline">
              Need a fresh reset email? Request new code →
            </Link>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle={`Setting a new password for ${userEmail}. Pick something strong you'll remember.`}
      footer={<AuthFooterLink prompt="Changed your mind?" href="/login" label="Back to log in" />}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <Field
          label="Confirm new password"
          name="confirm_password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          placeholder="Repeat your new password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
        <SubmitButton pending={saving} pendingLabel="Saving new password…">
          Save new password
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
