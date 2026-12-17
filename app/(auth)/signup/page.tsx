import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = { title: "Start with Rela" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams?: Promise<{ plan?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const isStarter = params.plan?.toLowerCase() === "starter";

  return (
    <AuthShell
      title={isStarter ? "Start with Rela Starter" : "Create your Rela account"}
      subtitle={
        isStarter
          ? "Unlimited invoices, receipts & quotes for ₦2,500/month. No watermark."
          : "Five free documents every month. Free to start, no setup fee."
      }
      footer={
        <span>
          Already have an account?{" "}
          <a href="/login" className="inline-flex min-h-11 items-center font-medium text-[var(--accent-text)] hover:underline">
            Log in
          </a>
        </span>
      }
    >
      {isStarter && (
        <div className="mb-5 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-3.5 text-[12.5px] text-ink">
          <div className="flex items-center justify-between font-semibold">
            <span>Selected Plan: Starter</span>
            <span className="text-[var(--accent-text)]">₦2,500 / month</span>
          </div>
          <p className="mt-1 text-[11.5px] text-ink-3">
            Includes unlimited documents, custom branding, and WhatsApp &amp; PDF exports. Billed via Paystack.
          </p>
        </div>
      )}
      <SignupForm plan={params.plan} />
    </AuthShell>
  );
}
