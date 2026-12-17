"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestPasswordReset, type AuthState } from "@/lib/auth/actions";
import { Field } from "@/components/ui/Field";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Alert } from "@/components/ui/Alert";

export function ResetForm({ initialError }: { initialError?: string }) {
  const [state, action] = useActionState<AuthState, FormData>(requestPasswordReset, null);

  if (state?.notice) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{state.notice}</Alert>
        <p className="text-[13.5px] leading-relaxed text-ink-2">
          The email contains your reset link and an 8-digit verification code. If it doesn&apos;t arrive in a
          few minutes, check your spam folder.
        </p>
        <div className="pt-2">
          <Link href="/reset-password/new" className="btn btn-primary w-full justify-center">
            Enter 8-digit code &amp; choose password →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      {!state?.error && initialError && <Alert tone="error">{initialError}</Alert>}
      <Field
        label="Email address"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@business.com"
        required
      />
      <SubmitButton pendingLabel="Sending the link…">Send reset link</SubmitButton>

      <div className="pt-2 text-center text-[13px]">
        <Link href="/reset-password/new" className="text-[var(--accent-text)] hover:underline">
          Already received a code? Enter code directly →
        </Link>
      </div>
    </form>
  );
}
