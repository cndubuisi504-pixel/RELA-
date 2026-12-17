"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { site } from "@/lib/site";
import { safeRedirectPath } from "@/lib/auth/redirect";

export type AuthState = {
  error?: string;
  notice?: string;
  values?: { email?: string; fullName?: string };
} | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const fullName = clean(formData.get("full_name"));
  const email = clean(formData.get("email")).toLowerCase();
  const password = clean(formData.get("password"));

  const values = { email, fullName };

  if (fullName.length < 2) return { error: "Enter your name so we can address you properly.", values };
  if (!EMAIL_RE.test(email)) return { error: "That email address doesn’t look right.", values };
  if (password.length < 8) return { error: "Use at least 8 characters for your password.", values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${site.url}/auth/callback`,
    },
  });

  if (error) {
    if (error.message.toLowerCase().includes("already")) {
      return { error: "An account with that email already exists. Try logging in instead.", values };
    }
    if (error.message.toLowerCase().includes("rate")) {
      return { error: "Too many attempts. Please wait a minute and try again.", values };
    }
    return { error: "We couldn’t create your account. Check your connection and try again.", values };
  }

  const plan = clean(formData.get("plan")).toLowerCase();
  const setupUrl = plan === "starter" ? "/setup/business?plan=starter" : "/setup/business";

  // If auto-confirm is active but signUp didn't attach session cookies, log in directly.
  if (!data.session) {
    const { data: loginData } = await supabase.auth.signInWithPassword({ email, password });
    if (loginData?.session) {
      redirect(setupUrl);
    }
    return {
      notice: `Almost there. We sent a confirmation link to ${email} — open it to finish setting up.`,
    };
  }

  redirect(setupUrl);
}

export async function logIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = clean(formData.get("email")).toLowerCase();
  const password = clean(formData.get("password"));
  const next = clean(formData.get("next")) || "/dashboard";

  const values = { email };

  if (!EMAIL_RE.test(email) || !password) {
    return { error: "Enter your email and password.", values };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.message.toLowerCase().includes("invalid")) {
      return { error: "That email and password don’t match. Check them and try again.", values };
    }
    if (error.message.toLowerCase().includes("confirm")) {
      return { error: "Confirm your email first — check your inbox for the link we sent.", values };
    }
    return { error: "We couldn’t sign you in just now. Check your connection and retry.", values };
  }

  redirect(safeRedirectPath(next, "/dashboard"));
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = clean(formData.get("email")).toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "Enter the email address on your account." };

  const supabase = await createClient();
  let origin = process.env.NEXT_PUBLIC_APP_URL || "https://rela-ng.vercel.app";
  try {
    const reqHeaders = await headers();
    const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
    if (host) {
      const proto = reqHeaders.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
      origin = `${proto}://${host}`;
    }
  } catch {}

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password/new`,
  });

  if (error) {
    console.error("resetPasswordForEmail error:", error);
    return { error: error.message };
  }

  return {
    notice: "A reset link has been sent to your email. Please check your inbox and spam folder.",
  };
}

export async function updatePassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = clean(formData.get("password"));
  if (password.length < 8) return { error: "Use at least 8 characters for your new password." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your reset link has expired. Request a new one." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "We couldn’t update your password. Request a fresh link and try again." };

  redirect("/login?reset=1");
}
