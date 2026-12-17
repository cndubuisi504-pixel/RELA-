import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getServiceSupabase } from "@/lib/api/auth";

export default async function PartnersLandingPage() {
  const authSupabase = await createClient();
  const {
    data: { user },
  } = await authSupabase.auth.getUser();

  if (user) {
    const supabase = getServiceSupabase();
    const { data: member } = await supabase
      .from("agency_members")
      .select("agency_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (member) {
      redirect("/partners/dashboard");
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-16 sm:space-y-24 py-4 sm:py-8">
      {/* Hero Section */}
      <section className="text-center space-y-6 sm:space-y-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--primary)]/30 bg-[var(--primary-soft)]/40 px-3.5 py-1.5 text-[12px] font-semibold text-[var(--primary)] tracking-wide">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--primary)] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--primary)]" />
          </span>
          Rela for Web &amp; E-commerce Agencies
        </div>

        <div className="space-y-4">
          <h1 className="text-[32px] sm:text-[46px] md:text-[56px] font-bold tracking-tight text-ink leading-[1.14]">
            Receipt infrastructure built for{" "}
            <span className="text-[var(--primary)]">web agencies</span>
          </h1>

          <p className="mx-auto max-w-2xl text-[15px] sm:text-[17px] md:text-[18px] leading-relaxed text-ink-2">
            Connect all your client storefronts to one central agency wallet. Issue tamper-proof, branded PDF and online receipts for <strong>₦50/receipt</strong>—with zero monthly subscriptions for your clients.
          </p>
        </div>

        {/* Action Buttons - Stacked on Mobile, Inline on Desktop */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2 max-w-md mx-auto sm:max-w-none">
          <Link
            href="/partners/register"
            className="btn btn-primary h-12 sm:h-11 px-6 text-[15px] font-semibold shadow-sm flex items-center justify-center gap-2"
          >
            Register Agency Workspace →
          </Link>
          <Link
            href="/partners/docs"
            className="btn btn-ghost h-12 sm:h-11 px-6 text-[14.5px] font-medium flex items-center justify-center gap-2"
          >
            Explore API Docs &amp; SDK
          </Link>
        </div>

        {/* Mobile-Friendly Proof Bar */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4 pt-4 max-w-lg mx-auto text-center border-t border-line/60">
          <div className="p-2 sm:p-3">
            <p className="num text-[18px] sm:text-[22px] font-bold text-ink">₦50</p>
            <p className="text-[11px] sm:text-[12px] text-ink-3">per issued receipt</p>
          </div>
          <div className="p-2 sm:p-3 border-x border-line/60">
            <p className="num text-[18px] sm:text-[22px] font-bold text-ink">₦0</p>
            <p className="text-[11px] sm:text-[12px] text-ink-3">client monthly fee</p>
          </div>
          <div className="p-2 sm:p-3">
            <p className="num text-[18px] sm:text-[22px] font-bold text-ink">Free</p>
            <p className="text-[11px] sm:text-[12px] text-ink-3">sandbox testing</p>
          </div>
        </div>
      </section>

      {/* Visual Product & Code Preview Card */}
      <section className="rounded-2xl sm:rounded-3xl border border-line bg-surface p-4 sm:p-8 shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8 items-center">
          {/* Code Side */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">
                1. Call from client checkout
              </span>
              <span className="rounded bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-ink-2">
                POST /v1/receipts
              </span>
            </div>

            <pre className="overflow-x-auto rounded-xl bg-ink p-3.5 sm:p-4 font-mono text-[11.5px] sm:text-[12.5px] leading-relaxed text-surface no-scrollbar">
              <code>{`curl -X POST https://rela-ng.vercel.app/v1/receipts \\
  -H "Authorization: Bearer rela_live_sec_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "reference": "ORD_98241",
    "customer": {
      "name": "Amaka Eze",
      "email": "amaka@example.com"
    },
    "items": [
      { "name": "Linen Wrap Dress", "quantity": 1, "unit_price": 35000 }
    ],
    "delivery_fee": 2500,
    "total": 37500,
    "currency": "NGN"
  }'`}</code>
            </pre>
          </div>

          {/* Resulting Receipt Mockup Side */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">
                2. Instant Verifiable Document
              </span>
              <span className="text-[11px] font-medium text-[var(--success)] flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                ₦50 deducted from wallet
              </span>
            </div>

            <div className="rounded-xl border border-line bg-surface-2/60 p-4 sm:p-5 space-y-3 text-[13px]">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <p className="font-semibold text-ink">Bella Naturals Lagos</p>
                  <p className="font-mono text-[11px] text-ink-3">REL-20261118-0042</p>
                </div>
                <span className="rounded-full bg-[var(--success-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                  PAID
                </span>
              </div>

              <div className="flex items-center justify-between py-1 text-ink-2">
                <span>Customer: Amaka Eze</span>
                <span className="font-mono text-[11.5px]">Paystack Card</span>
              </div>

              <div className="flex items-center justify-between border-t border-line pt-2 font-semibold text-ink">
                <span>Total Paid</span>
                <span className="num text-[16px]">₦37,500.00</span>
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] text-ink-3">
                <span>✓ QR Code Verification</span>
                <span className="text-[var(--primary)] font-medium">View Online &amp; PDF</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Agency Workflow */}
      <section className="space-y-6 sm:space-y-8">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--primary)]">
            How It Works
          </span>
          <h2 className="text-[24px] sm:text-[32px] font-bold tracking-tight text-ink">
            Effortless setup for busy agencies
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-3 shadow-xs">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[14px] font-bold text-[var(--primary)]">
              01
            </span>
            <h3 className="text-[16px] font-semibold text-ink">Top Up Central Wallet</h3>
            <p className="text-[13.5px] leading-relaxed text-ink-3">
              Deposit funds once via Paystack (presets or any custom amount from ₦50). All client websites draw from this single balance.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-3 shadow-xs">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[14px] font-bold text-[var(--primary)]">
              02
            </span>
            <h3 className="text-[16px] font-semibold text-ink">Onboard Client Websites</h3>
            <p className="text-[13.5px] leading-relaxed text-ink-3">
              Provision website projects and API keys. Configure optional spending caps so no client exceeds their allocation.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-3 shadow-xs">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[14px] font-bold text-[var(--primary)]">
              03
            </span>
            <h3 className="text-[16px] font-semibold text-ink">Checkouts Issue Receipts</h3>
            <p className="text-[13.5px] leading-relaxed text-ink-3">
              Your client's customers get instant branded PDF receipts and public verification URLs on every completed sale.
            </p>
          </div>
        </div>
      </section>

      {/* Feature Grid: Clean & Modern */}
      <section className="space-y-6 sm:space-y-8">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--primary)]">
            Agency Advantages
          </span>
          <h2 className="text-[24px] sm:text-[32px] font-bold tracking-tight text-ink">
            Everything your agency needs to scale
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[16px]">
                🏢
              </span>
              <h3 className="text-[15.5px] font-semibold text-ink">Independent Client Profiles</h3>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-3">
              Each client keeps their own isolated legal identity, tax info, custom logo, and permanent verifiable history. If a client ever parts ways, their records remain intact.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[16px]">
                🛡️
              </span>
              <h3 className="text-[15.5px] font-semibold text-ink">Granular Spending Caps</h3>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-3">
              Set per-client spending limits in Naira. Prevent rogue API loops or high-volume client stores from accidentally draining your central wallet.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[16px]">
                ⚡
              </span>
              <h3 className="text-[15.5px] font-semibold text-ink">Atomic ₦50 Wallet Billing</h3>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-3">
              No failed invoices or confusing monthly subscriptions. Receipts are billed at exactly ₦50 per document with ACID database idempotency.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[16px]">
                🧪
              </span>
              <h3 className="text-[15.5px] font-semibold text-ink">Free Sandbox Testing</h3>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-3">
              Test your WooCommerce webhooks, Node.js scripts, and custom PHP checkout flows in a 100% free sandbox environment before switching to live production keys.
            </p>
          </div>
        </div>
      </section>

      {/* Economics / Pricing Comparison Card */}
      <section className="rounded-2xl sm:rounded-3xl border border-line bg-surface p-6 sm:p-10 shadow-xs">
        <div className="max-w-2xl mx-auto text-center space-y-6">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--primary)]">
            Pricing Economics
          </span>
          <h2 className="text-[26px] sm:text-[34px] font-bold tracking-tight text-ink">
            No monthly subscription barrier for clients
          </h2>
          <p className="text-[14.5px] sm:text-[16px] text-ink-2 leading-relaxed">
            Standard software models force clients to pay ₦10,000+ monthly just to send automated receipts. Rela Partners eliminates that friction completely:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left pt-2">
            <div className="rounded-xl border border-line/80 bg-surface-2/40 p-4 space-y-2">
              <p className="text-[12px] font-semibold text-ink-3 uppercase">Traditional SaaS Model</p>
              <p className="text-[18px] font-bold text-ink">₦10k–₦25k / mo per client</p>
              <ul className="text-[12.5px] text-ink-3 space-y-1">
                <li>✕ High client onboarding friction</li>
                <li>✕ Clients churn or cancel subscriptions</li>
                <li>✕ Manual billing hassles for agency</li>
              </ul>
            </div>

            <div className="rounded-xl border-2 border-[var(--primary)] bg-[var(--primary-soft)]/20 p-4 space-y-2">
              <p className="text-[12px] font-bold text-[var(--primary)] uppercase">Rela Partners Model</p>
              <p className="text-[18px] font-bold text-ink">₦50 per issued receipt</p>
              <ul className="text-[12.5px] text-ink-2 space-y-1">
                <li>✓ ₦0 monthly subscription for clients</li>
                <li>✓ Prepay once from agency central wallet</li>
                <li>✓ Bill clients as part of your web maintenance</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="rounded-2xl sm:rounded-3xl border border-[var(--primary)]/30 bg-gradient-to-b from-[var(--primary-soft)]/40 to-transparent p-6 sm:p-12 text-center space-y-5">
        <h2 className="text-[24px] sm:text-[36px] font-bold tracking-tight text-ink">
          Ready to equip your client websites?
        </h2>
        <p className="mx-auto max-w-lg text-[14.5px] sm:text-[16px] text-ink-2">
          Create your agency workspace in under 60 seconds. Start building with free sandbox keys immediately.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2 max-w-sm mx-auto sm:max-w-none">
          <Link
            href="/partners/register"
            className="btn btn-primary h-12 sm:h-11 px-8 text-[15px] font-semibold flex items-center justify-center gap-2"
          >
            Create Agency Workspace →
          </Link>
          <Link
            href="/partners/login"
            className="btn btn-ghost h-12 sm:h-11 px-6 text-[14px] flex items-center justify-center gap-2"
          >
            Existing Partner? Sign in
          </Link>
        </div>
      </section>
    </div>
  );
}
