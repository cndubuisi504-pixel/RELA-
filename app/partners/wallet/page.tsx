import { getAgencyWalletData, fundAgencyWalletAction, verifyWalletDeposit } from "@/lib/partners/actions";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { redirect } from "next/navigation";

export default async function AgencyWalletPage({
  searchParams,
}: {
  searchParams?: Promise<{ ref?: string; status?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  let returnBanner: { type: "success" | "error"; message: string } | null = null;

  if (params.ref) {
    const check = await verifyWalletDeposit(params.ref);
    if (check.success) {
      returnBanner = { type: "success", message: check.message || "Payment verified and wallet credited." };
    } else if (check.error && !check.error.includes("duplicate")) {
      returnBanner = { type: "error", message: check.error };
    }
  }

  const { wallet, transactions } = await getAgencyWalletData();
  const balanceNaira = Math.round(wallet.balanceKobo / 100);
  const receiptsRemaining = Math.floor(balanceNaira / 50);

  async function handleFunding(formData: FormData) {
    "use server";
    const amount = Number(formData.get("amount"));
    if (!amount || amount < 50) return;
    const res = await fundAgencyWalletAction(amount);
    if (res.authorizationUrl) {
      redirect(res.authorizationUrl);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-ink sm:text-[28px]">
          Wallet &amp; Billing
        </h1>
        <p className="mt-1 text-[13.5px] text-ink-3">
          Central agency balance. All client websites draw from this wallet at ₦50 per successfully issued receipt.
        </p>
      </div>

      {returnBanner && (
        <div
          className={[
            "rounded-xl border p-4 text-[13.5px] font-medium transition-all",
            returnBanner.type === "success"
              ? "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]"
              : "border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]",
          ].join(" ")}
        >
          {returnBanner.message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Wallet Balance Hero Card */}
        <section className="rounded-2xl border border-line bg-surface p-6 shadow-xs lg:col-span-1 h-fit space-y-6">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-ink-3">
              Available Balance
            </p>
            <p className="num mt-2 text-[38px] font-bold tracking-tight text-ink">
              ₦{balanceNaira.toLocaleString()}
            </p>
            <p className="mt-1 text-[13px] text-ink-3">
              ≈ <strong>{receiptsRemaining.toLocaleString()}</strong> receipts remaining
            </p>
          </div>

          <div className="border-t border-line pt-4">
            <h3 className="text-[14px] font-semibold text-ink">Fund Agency Wallet</h3>
            <p className="mt-1 text-[12px] text-ink-3">
              Secured by Paystack (Card, Bank Transfer, USSD). Minimum deposit is ₦50 (1 live receipt).
            </p>

            <form action={handleFunding} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-[11.5px] font-semibold uppercase tracking-wider text-ink-3">
                  Quick Select Amount
                </label>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {[50, 500, 2500, 10000, 50000].map((amt) => (
                    <button
                      key={amt}
                      type="submit"
                      name="amount"
                      value={amt}
                      className="flex flex-col items-center justify-center rounded-xl border border-line bg-surface-2 p-2 text-center hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]/20 transition-all cursor-pointer"
                    >
                      <span className="num text-[13px] font-semibold text-ink">
                        ₦{amt < 1000 ? amt : `${(amt / 1000).toFixed(0)}k`}
                      </span>
                      <span className="text-[10px] text-ink-3">
                        {amt === 50 ? "1 test rec." : `${(amt / 50).toLocaleString()} rec.`}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-1">
                <label htmlFor="custom_amount" className="mb-1 block text-[12px] font-medium text-ink">
                  Or enter any custom amount (₦)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-3 text-[14px]">
                      ₦
                    </span>
                    <input
                      id="custom_amount"
                      name="amount"
                      type="number"
                      min="50"
                      step="10"
                      placeholder="e.g. 50 or 500"
                      className="min-h-10 w-full rounded-xl border border-line bg-surface pl-8 pr-3 text-[14px] text-ink"
                    />
                  </div>
                  <SubmitButton pendingLabel="Redirecting…">
                    Deposit
                  </SubmitButton>
                </div>
                <p className="mt-1 text-[11px] text-ink-3">
                  Deposit any amount starting from ₦50 (₦50 covers 1 live receipt for easy testing).
                </p>
              </div>
            </form>
          </div>
        </section>

        {/* Transaction History Ledger */}
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="text-[16px] font-semibold text-ink">
              Transaction Ledger ({transactions.length})
            </h2>
            <span className="text-[12px] text-ink-3">Atomic ₦50 billing</span>
          </div>

          <div className="mt-4 overflow-x-auto">
            {transactions.length === 0 ? (
              <p className="py-12 text-center text-[13.5px] text-ink-3">
                No transactions recorded yet. Fund your wallet above to start issuing receipts.
              </p>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-line text-[11.5px] font-medium uppercase tracking-wider text-ink-3">
                    <th className="pb-3 font-medium">Type / Details</th>
                    <th className="pb-3 font-medium">Reference</th>
                    <th className="pb-3 font-medium">Amount</th>
                    <th className="pb-3 font-medium">Balance After</th>
                    <th className="pb-3 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-surface-2/40 transition-colors">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-ink">
                          {tx.type === "deposit"
                            ? "Wallet Deposit"
                            : tx.businessName
                            ? `Receipt: ${tx.businessName}`
                            : "Receipt Deduction"}
                        </p>
                        {tx.projectName && (
                          <p className="text-[11.5px] text-ink-3">{tx.projectName}</p>
                        )}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[11px] text-ink-3 truncate max-w-[120px]">
                        {tx.reference}
                      </td>
                      <td
                        className={[
                          "py-3 pr-3 num font-semibold",
                          tx.amountKobo > 0 ? "text-[var(--success)]" : "text-ink",
                        ].join(" ")}
                      >
                        {tx.amountKobo > 0 ? "+" : "−"}₦
                        {Math.abs(Math.round(tx.amountKobo / 100)).toLocaleString()}
                      </td>
                      <td className="py-3 pr-3 num font-medium text-ink-2">
                        ₦{Math.round(tx.balanceAfterKobo / 100).toLocaleString()}
                      </td>
                      <td className="py-3 text-[11.5px] text-ink-3 text-right whitespace-nowrap">
                        {new Date(tx.createdAt).toLocaleDateString("en-NG", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
