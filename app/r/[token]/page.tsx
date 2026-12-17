import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatKobo, asCurrency } from "@/lib/money";
import { typeMeta, effectiveStatus, type DocType } from "@/lib/documents/status";
import { StatusBadge } from "@/components/documents/StatusBadge";
import { Logo } from "@/components/branding/Logo";
import { ShieldCheckIcon } from "@/components/ui/icons";

export const metadata: Metadata = {
  title: "Verify a document · rela.",
  robots: { index: false, follow: false },
};

type PublicDoc = {
  type: DocType;
  number: string;
  issued_date: string;
  status: string;
  business: {
    name: string;
    logo_url: string | null;
    phone: string | null;
    email: string | null;
    address: string;
    tin?: string | null;
    cac?: string | null;
    registration_info?: string | null;
  };
  customer_name: string | null;
  currency: string;
  items: { name: string; description: string | null; quantity: number; unit_price_kobo: number; total_kobo: number }[];
  subtotal_kobo: number;
  discount_kobo: number;
  tax_kobo: number;
  delivery_kobo: number;
  total_kobo: number;
  amount_paid_kobo: number;
  balance_remaining_kobo: number;
  payment_instructions: string | null;
  payment_reference?: string | null;
  due_date: string | null;
  valid_until: string | null;
};

async function loadDocument(token: string): Promise<{ doc: PublicDoc; downloadUrl?: string; isTest?: boolean; isVoid?: boolean } | null> {
  if (!/^[a-z0-9_-]{6,64}$/i.test(token)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_document", { p_token: token });
  if (data) {
    return {
      doc: data as PublicDoc,
      isTest: false,
      isVoid: (data as any).status === "void" || (data as any).status === "cancelled",
    };
  }

  // Check api_receipts table for storefront receipts
  try {
    const { getServiceSupabase } = await import("@/lib/api/auth");
    const adminDb = getServiceSupabase();
    const { data: rec } = await adminDb
      .from("api_receipts")
      .select("*")
      .eq("public_token", token)
      .single();

    if (!rec) return null;

    let subtotalKobo = 0;
    const items = (rec.items || []).map((it: any) => {
      const lineTotal = Math.round((Number(it.quantity || 1) * Number(it.unit_price || 0)) * 100);
      subtotalKobo += lineTotal;
      const descParts = [];
      if (it.description) descParts.push(it.description);
      if (it.size) descParts.push(`Size: ${it.size}`);
      if (it.colour) descParts.push(`Colour: ${it.colour}`);
      return {
        name: it.name,
        description: descParts.length > 0 ? descParts.join(" · ") : null,
        quantity: Number(it.quantity || 1),
        unit_price_kobo: Math.round(Number(it.unit_price || 0) * 100),
        total_kobo: lineTotal,
      };
    });

    let deliveryKobo = 0;
    if (Array.isArray(rec.charges)) {
      for (const c of rec.charges) {
        deliveryKobo += Math.round(Number(c.amount || 0) * 100);
      }
    }

    const discountKobo = Math.round(Number(rec.discount || 0) * 100);
    const taxKobo = Math.round(Number(rec.tax || 0) * 100);
    const totalKobo = Math.round(Number(rec.total_amount || 0) * 100);

    const isVoid = rec.receipt_status === "void" || rec.payment_status === "void" || rec.payment_status === "cancelled";

    const mappedDoc: PublicDoc = {
      type: "receipt",
      number: rec.receipt_number,
      issued_date: (rec.purchase_date || rec.created_at).slice(0, 10),
      status: isVoid ? "void" : (rec.payment_status || "paid"),
      business: {
        name: rec.business_name,
        logo_url: null,
        phone: rec.business_phone,
        email: rec.business_email,
        address: rec.business_address || "Nigeria",
      },
      customer_name: rec.customer_name,
      currency: rec.currency || "NGN",
      items,
      subtotal_kobo: subtotalKobo,
      discount_kobo: discountKobo,
      tax_kobo: taxKobo,
      delivery_kobo: deliveryKobo,
      total_kobo: totalKobo,
      amount_paid_kobo: isVoid ? 0 : totalKobo,
      balance_remaining_kobo: 0,
      payment_instructions: rec.payment_reference ? `Payment Reference: ${rec.payment_reference}` : null,
      payment_reference: rec.payment_reference,
      due_date: null,
      valid_until: null,
    };

    const downloadUrl = `/v1/receipts/${rec.id}/pdf?token=${rec.download_token}`;
    return { doc: mappedDoc, downloadUrl, isTest: Boolean(rec.is_test), isVoid };
  } catch {
    return null;
  }
}

function maskCustomerName(name: string | null): string {
  if (!name || !name.trim()) return "Customer name withheld";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    if (parts[0].length <= 3) return parts[0];
    return parts[0].slice(0, 2) + "***";
  }
  const first = parts[0];
  const rest = parts.slice(1).map((p) => (p.length > 0 ? `${p[0]}***` : "")).filter(Boolean).join(" ");
  return `${first} ${rest}`;
}

export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await loadDocument(token);

  if (!result) {
    return (
      <main id="main" className="flex min-h-dvh flex-col bg-canvas">
        <header className="container-x flex h-16 items-center">
          <Logo href="/" markSize={22} textClassName="text-[20px]" />
        </header>
        <div className="container-x flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[440px] rounded-[1.75rem] border border-line bg-surface p-6 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--warning-bg)] text-[var(--warning)]">
              <ShieldCheckIcon size={22} />
            </div>
            <h1 className="mt-4 text-[20px] font-medium text-ink">Document record not found</h1>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
              This document link may have been revoked, expired, or entered incorrectly.
              Always ask the merchant to re-issue the official link.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Link href="/" className="btn btn-primary btn-block text-[13px]">
                Return to Rela
              </Link>
              <a
                href="mailto:abuse@rela.ng?subject=Inquiry%20Regarding%20Invalid%20Receipt%20Link"
                className="text-[12px] text-ink-3 hover:underline pt-2"
              >
                Report potential impersonation or fraud →
              </a>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const { doc, downloadUrl, isTest, isVoid } = result;
  const meta = typeMeta[doc.type];
  const currency = asCurrency(doc.currency);

  return (
    <main id="main" className="min-h-dvh bg-canvas pb-16">
      {/* Official Domain & Anti-Phishing Advisory Bar */}
      <div className="border-b border-line bg-surface-2/80 px-4 py-2 text-center text-[11.5px] text-ink-2">
        <span className="font-semibold text-ink">🔒 Security Check:</span> Ensure the URL in your browser begins with{" "}
        <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink border border-line">
          rela-ng.vercel.app/r/
        </code>{" "}
        or{" "}
        <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink border border-line">
          rela.ng/r/
        </code>
        . Never accept screenshots as proof of payment.
      </div>

      <header className="container-x flex h-16 items-center justify-between">
        <Logo href="/" markSize={22} textClassName="text-[20px]" />
        {isVoid ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3 py-1.5 text-[11.5px] font-semibold text-red-700">
            <ShieldCheckIcon size={13} />
            Voided / Canceled
          </span>
        ) : isTest ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11.5px] font-bold uppercase tracking-wider text-amber-800">
            ⚠️ Simulated Sandbox Test
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--success)]">
            <ShieldCheckIcon size={13} />
            Issued via Rela · Merchant Record
          </span>
        )}
      </header>

      <div className="container-x pt-2">
        <article className="mx-auto max-w-[540px] overflow-hidden rounded-[1.5rem] border border-line bg-surface shadow-[var(--shadow-1)]">
          {/* Test Mode Prominent Warning Banner */}
          {isTest && (
            <div className="border-b-2 border-amber-400 bg-amber-100/90 px-5 py-3 text-[12px] font-semibold text-amber-950">
              <p className="font-bold uppercase tracking-wide">⚠️ SANDBOX / TEST MODE — NOT A REAL FINANCIAL RECORD</p>
              <p className="mt-0.5 font-normal text-amber-900 text-[11.5px]">
                This receipt was generated in a testing environment. No real funds were exchanged. Presenting this document as proof of an actual payment constitutes fraud.
              </p>
            </div>
          )}

          {/* Voided Document Warning */}
          {isVoid && (
            <div className="border-b-2 border-red-400 bg-red-100/90 px-5 py-3 text-[12px] font-semibold text-red-950">
              <p className="font-bold uppercase tracking-wide">⛔ VOIDED / CANCELED RECORD</p>
              <p className="mt-0.5 font-normal text-red-900 text-[11.5px]">
                This transaction has been voided or marked refunded by the issuer. This document is no longer valid.
              </p>
            </div>
          )}

          <header className="flex items-start justify-between gap-3 border-b border-line p-5">
            <div className="flex items-center gap-3">
              {doc.business.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={doc.business.logo_url} alt={`${doc.business.name} logo`} className="h-11 w-11 rounded-lg object-contain" />
              ) : (
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-2 text-[16px] font-medium text-cocoa dark:text-ink">
                  {doc.business.name[0]}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold leading-tight text-ink">{doc.business.name}</p>
                {doc.business.phone && (
                  <p className="num text-[11.5px] leading-tight text-ink-3">{doc.business.phone}</p>
                )}
                {doc.business.address && (
                  <p className="truncate text-[11px] text-ink-3">{doc.business.address}</p>
                )}
                {(doc.business.tin || doc.business.cac || doc.business.registration_info) && (
                  <p className="num text-[10.5px] font-medium text-ink-3 mt-0.5">
                    {doc.business.tin
                      ? `TIN: ${doc.business.tin}`
                      : doc.business.registration_info
                        ? `TIN/Reg: ${doc.business.registration_info}`
                        : ""}
                    {(doc.business.tin || doc.business.registration_info) && doc.business.cac ? " · " : ""}
                    {doc.business.cac ? `RC: ${doc.business.cac}` : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="eyebrow text-[9.5px]">{meta.label}</p>
              <p className="num mt-1 text-[11px] font-medium text-ink-3">{doc.number}</p>
            </div>
          </header>

          <div className="p-5">
            <div className="flex items-start justify-between gap-4 text-[12.5px]">
              <div>
                <p className="text-ink-3">{doc.customer_name ? "Customer" : "Issued to"}</p>
                <p className="mt-0.5 font-medium text-ink">
                  {maskCustomerName(doc.customer_name)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-ink-3">Issued Date</p>
                <p className="mt-0.5 text-ink font-medium">
                  {new Date(doc.issued_date).toLocaleDateString("en-NG", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
              </div>
            </div>

            <ul className="mt-4 divide-y divide-line border-y border-line">
              {doc.items.map((item, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-ink">{item.name}</p>
                    {item.description && (
                      <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">{item.description}</p>
                    )}
                    <p className="num mt-0.5 text-[11px] text-ink-3">
                      {Number(item.quantity)} × {formatKobo(item.unit_price_kobo, currency)}
                    </p>
                  </div>
                  <p className="num shrink-0 text-[13px] font-medium text-ink">{formatKobo(item.total_kobo, currency)}</p>
                </li>
              ))}
            </ul>

            <dl className="mt-3 space-y-1.5 text-[12.5px]">
              <div className="flex justify-between text-ink-2">
                <dt>Subtotal</dt>
                <dd className="num text-ink">{formatKobo(doc.subtotal_kobo, currency)}</dd>
              </div>
              {doc.discount_kobo > 0 && (
                <div className="flex justify-between text-ink-2">
                  <dt>Discount</dt>
                  <dd className="num text-ink">−{formatKobo(doc.discount_kobo, currency)}</dd>
                </div>
              )}
              {doc.tax_kobo > 0 && (
                <div className="flex justify-between text-ink-2">
                  <dt>VAT / Tax</dt>
                  <dd className="num text-ink">{formatKobo(doc.tax_kobo, currency)}</dd>
                </div>
              )}
              {doc.delivery_kobo > 0 && (
                <div className="flex justify-between text-ink-2">
                  <dt>Delivery</dt>
                  <dd className="num text-ink">{formatKobo(doc.delivery_kobo, currency)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-line pt-2">
                <dt className="text-[13.5px] font-semibold text-ink">Total</dt>
                <dd className="num text-[18px] font-bold text-ink">{formatKobo(doc.total_kobo, currency)}</dd>
              </div>
            </dl>

            {/* Payment Verification Status Badge */}
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-surface-2 p-3 border border-line">
              <div className="flex items-center gap-2">
                <StatusBadge status={effectiveStatus({
                  document_type: doc.type,
                  status: doc.status,
                  valid_until: doc.valid_until,
                  due_date: doc.due_date,
                  balance_remaining_kobo: doc.balance_remaining_kobo,
                })} />
                {doc.status === "paid" && (
                  <span className="text-[11.5px] text-ink-3">
                    {doc.payment_reference ? `Ref: ${doc.payment_reference}` : "Marked paid by merchant"}
                  </span>
                )}
              </div>

              {doc.status === "paid" ? (
                <span className="num text-[12px] font-medium text-emerald-800 dark:text-emerald-400">
                  Paid {formatKobo(doc.amount_paid_kobo, currency)}
                </span>
              ) : (
                <span className="num text-[12px] font-medium text-[var(--warning)]">
                  Balance {formatKobo(doc.balance_remaining_kobo, currency)}
                </span>
              )}
            </div>

            {doc.payment_instructions && doc.balance_remaining_kobo > 0 && (
              <div className="mt-3 rounded-xl border border-line bg-surface-2 p-3 text-[12px] leading-relaxed text-ink-2">
                <p className="font-medium text-ink">Payment Instructions</p>
                <p className="mt-0.5 whitespace-pre-line [overflow-wrap:anywhere]">{doc.payment_instructions}</p>
              </div>
            )}

            {downloadUrl && (
              <div className="mt-4">
                <a
                  href={downloadUrl}
                  className="btn btn-primary btn-block text-[13px] justify-center"
                  download
                >
                  Download PDF record
                </a>
              </div>
            )}

            {/* Essential Fraud Disclaimer */}
            <div className="mt-5 rounded-xl border border-line bg-surface-2/60 p-3.5 text-[11px] leading-relaxed text-ink-3">
              <p className="font-semibold text-ink-2">Notice Regarding Proof of Payment:</p>
              <p className="mt-1">
                Rela is an electronic document issuance software platform, not a bank, escrow service, or payment gateway. This page confirms that this document was generated through Rela and matches our official record. It does <strong>not</strong> constitute independent verification that funds have settled into the merchant&apos;s bank account. Always verify receipt of funds directly in your banking app before delivering goods or services.
              </p>
            </div>
          </div>
        </article>

        {/* Footer & Abuse Reporting */}
        <div className="mx-auto mt-6 max-w-[540px] flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left text-[11.5px] text-ink-3">
          <p>
            Issued by <strong className="text-ink">{doc.business.name}</strong> using{" "}
            <Link href="/" className="font-medium text-[var(--accent-text)] hover:underline">
              Rela
            </Link>
          </p>

          <a
            href={`mailto:abuse@rela.ng?subject=Report%20Suspicious%20Document%20${encodeURIComponent(doc.number)}&body=I%20am%20reporting%20document%20number%20${encodeURIComponent(doc.number)}%20(Token%3A%20${encodeURIComponent(token)})%20for%20potential%20fraud%20or%20impersonation.%0A%0AReason%20for%20report%3A%20`}
            className="text-[11.5px] font-medium text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1"
          >
            🚩 Report this document / Report fraud
          </a>
        </div>
      </div>
    </main>
  );
}
