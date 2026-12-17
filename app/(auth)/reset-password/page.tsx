import type { Metadata } from "next";
import { AuthShell, AuthFooterLink } from "@/components/auth/AuthShell";
import { ResetForm } from "@/components/auth/ResetForm";

export const metadata: Metadata = { title: "Reset your password" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const errorMessage =
    params.error === "expired"
      ? "That password reset link has expired or has already been used. Please enter your email below to request a fresh link."
      : undefined;

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email on your account and we'll send a reset link."
      footer={<AuthFooterLink prompt="Remembered it?" href="/login" label="Back to log in" />}
    >
      <ResetForm initialError={errorMessage} />
    </AuthShell>
  );
}
