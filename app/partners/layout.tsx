import Link from "next/link";
import { requireAgency } from "@/lib/partners/actions";
import { Logo } from "@/components/branding/Logo";
import { AgencyNav } from "@/components/partners/AgencyNav";

export const metadata = {
  title: "Rela Partners · Developer & Agency Portal",
  description: "Automated receipt infrastructure for web development agencies and their clients.",
};

export default async function PartnersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let agencyData: Awaited<ReturnType<typeof requireAgency>> | null = null;
  try {
    agencyData = await requireAgency();
  } catch {
    // unauthenticated or no agency
  }

  const walletBalanceNaira = agencyData
    ? Math.round(agencyData.wallet.balanceKobo / 100)
    : 0;

  const isLowBalance =
    agencyData &&
    agencyData.wallet.balanceKobo <= agencyData.agency.lowBalanceThresholdKobo;

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-ink flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="container-x flex h-14 sm:h-16 items-center justify-between gap-3">
          {/* Left: Brand + Partner Tag */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link
              href={agencyData ? "/partners/dashboard" : "/partners"}
              className="flex items-center gap-2 shrink-0 group"
            >
              <Logo markSize={22} textClassName="text-[18px] sm:text-[20px]" />
              <span className="rounded bg-[var(--primary)] px-1.5 py-0.5 text-[9.5px] sm:text-[10px] font-bold tracking-wider text-[var(--primary-ink)] uppercase">
                Partners
              </span>
            </Link>

            {agencyData && (
              <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11.5px] font-medium text-ink-2 truncate max-w-[180px]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)] shrink-0" />
                <span className="truncate">{agencyData.agency.name}</span>
              </span>
            )}
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {agencyData ? (
              <>
                {/* Live Wallet Balance Pill */}
                <Link
                  href="/partners/wallet"
                  className={[
                    "flex items-center gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-3 py-1 sm:py-1.5 text-[12px] sm:text-[12.5px] font-medium transition-colors min-h-[36px]",
                    isLowBalance
                      ? "border-[var(--danger,#e11d48)] bg-[var(--danger,#e11d48)]/10 text-[var(--danger,#e11d48)]"
                      : "border-line bg-surface hover:border-[var(--border-strong)] text-ink",
                  ].join(" ")}
                  title="Agency central wallet"
                >
                  <span className="text-xs sm:text-sm">⚡</span>
                  <span className="num font-semibold">
                    ₦{walletBalanceNaira.toLocaleString()}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-ink-3">Wallet</span>
                  <span className="rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--primary-ink)] shrink-0">
                    + Fund
                  </span>
                </Link>

                <Link
                  href="/dashboard"
                  className="hidden md:inline-flex text-[12px] text-ink-3 hover:text-ink transition-colors"
                >
                  Rela Business →
                </Link>
              </>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  href="/partners/login"
                  className="rounded-lg px-2.5 py-1.5 text-[12.5px] sm:text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/partners/register"
                  className="btn btn-primary btn-sm px-3 py-1.5 text-[12.5px] sm:text-[13px] font-semibold"
                >
                  <span className="sm:hidden">Register</span>
                  <span className="hidden sm:inline">Register Agency</span>
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Navigation Tabs (if agency logged in) */}
        {agencyData && <AgencyNav />}
      </header>

      {/* Main Content */}
      <main className="container-x flex-1 py-6 sm:py-8 md:py-10">{children}</main>
    </div>
  );
}
