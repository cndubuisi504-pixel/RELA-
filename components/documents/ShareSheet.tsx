"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckIcon, CloseIcon, PrintIcon, WhatsAppIcon } from "@/components/ui/icons";

type Props = {
  documentNumber: string;
  label: string; // "Receipt" | "Invoice" | "Quotation"
  publicUrl: string;
  printUrl: string; // /documents/[id]/print — last-resort phone print flow
  customerPhone?: string | null;
  customerName?: string | null;
  businessName?: string | null;
  totalFormatted?: string | null;
};

type Note = { tone: "ok" | "info" | "error"; text: string } | null;

function normalizeWhatsAppPhone(phone?: string | null): string {
  if (!phone) return "";
  let digits = phone.replace(/\D/g, "");
  // Nigerian local phone format: 080... -> 23480...
  if (digits.startsWith("0") && digits.length === 11) {
    digits = "234" + digits.slice(1);
  }
  return digits;
}

export function ShareSheet({
  documentNumber,
  label,
  publicUrl,
  printUrl,
  customerPhone,
  customerName,
  businessName,
  totalFormatted,
}: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    setCopied(false);
    setNote(null);
  }, []);

  // WhatsApp pre-filled greeting text
  const bizTitle = businessName || "our business";
  const greeting = customerName ? `Hello ${customerName},` : "Hello,";
  const amountPart = totalFormatted ? ` for ${totalFormatted}` : "";
  const waText = `${greeting}\n\nHere is your official ${label.toLowerCase()} (${documentNumber}) from ${bizTitle}${amountPart}.\n\nYou can view, verify and download your PDF document here:\n${publicUrl}\n\nThank you!`;

  const cleanPhone = normalizeWhatsAppPhone(customerPhone);
  const whatsAppUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waText)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`;

  /* PDF from the hidden in-page print sheet */
  async function buildPdf(): Promise<File> {
    const html2pdf = (await import("html2pdf.js")).default;
    const host = document.getElementById("pdf-capture-root");
    if (!host) throw new Error("capture-target-missing");

    const prevClass = host.className;
    const veil = document.createElement("div");
    veil.className = "pdf-capture-veil";
    veil.innerHTML = `<div class="pdf-capture-spinner" role="status">Generating your PDF…</div>`;
    try {
      host.removeAttribute("aria-hidden");
      host.className = "pdf-capture-host";
      host.style.display = "block";
      host.appendChild(veil);

      try {
        await Promise.race([
          (document as Document & { fonts?: FontFaceSet }).fonts?.ready ?? Promise.resolve(),
          new Promise((r) => setTimeout(r, 1500)),
        ]);
      } catch {
        /* fonts API unavailable — capture anyway */
      }
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))),
      );

      const target = host.querySelector<HTMLElement>(".print-sheet");
      if (!target) throw new Error("print-sheet-missing");

      const blob: Blob = await html2pdf()
        .set({
          margin: 10,
          filename: `${documentNumber}.pdf`,
          image: { type: "jpeg", quality: 0.94 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: "#ffffff",
            windowWidth: 794,
            logging: false,
          },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        })
        .from(target)
        .outputPdf("blob");
      return new File([blob], `${documentNumber}.pdf`, { type: "application/pdf" });
    } finally {
      veil.remove();
      host.className = prevClass || "hidden";
      host.style.display = "none";
      host.setAttribute("aria-hidden", "true");
    }
  }

  /**
   * Directly shares the real .PDF file to WhatsApp via Web Share API Level 2.
   * If on a phone, WhatsApp receives the actual PDF file attachment box (not just text).
   */
  async function sharePdfFile() {
    if (busy) return;
    setBusy(true);
    setNote(null);

    try {
      const file = await buildPdf();

      // Check if browser supports sharing actual files (iOS Safari 15+, Android Chrome)
      if (
        typeof navigator !== "undefined" &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: `${label} ${documentNumber}.pdf`,
          text: `Official ${label.toLowerCase()} ${documentNumber} from ${businessName || "us"}. Verified link: ${publicUrl}`,
        });
        setNote({
          tone: "ok",
          text: "PDF document sent directly through phone share menu!",
        });
        return;
      }

      // Desktop or unsupported browser fallback:
      // Download PDF to computer and launch WhatsApp Web
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);

      window.open(whatsAppUrl, "_blank", "noopener,noreferrer");
      setNote({
        tone: "info",
        text: `Downloaded ${file.name} to your device & opened WhatsApp. You can now drag/attach the PDF directly into your chat!`,
      });
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setNote({
          tone: "error",
          text: "Could not share PDF directly. Use Download PDF or send the verification link.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function savePdfOnly() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const file = await buildPdf();
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNote({
        tone: "ok",
        text: `PDF saved to downloads — tap “Open WhatsApp”, then attach the PDF with the 📎 button in the chat.`,
      });
    } catch {
      setNote({
        tone: "error",
        text: "Direct PDF capture had an issue. Use the print link below to save as PDF.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = publicUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setNote({
      tone: "ok",
      text: "Link copied to clipboard! Paste it into WhatsApp or Instagram DM.",
    });
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-primary"
        aria-haspopup="dialog"
        aria-label={`Share ${label}`}
      >
        <WhatsAppIcon size={17} />
        Share {label}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Share ${label}`}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(18,20,23,0.55)] p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="w-full max-w-[460px] rounded-t-[22px] border border-line bg-surface p-5 pb-7 shadow-[var(--shadow-2)] sm:rounded-[22px] sm:pb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[17px] font-semibold text-ink">
                  Share {label} {documentNumber}
                </p>
                <p className="mt-0.5 text-[12.5px] text-ink-3">
                  Attach as an official PDF document or send the verification link.
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full text-ink-3 hover:bg-[var(--key-bg)] hover:text-ink"
              >
                <CloseIcon size={17} />
              </button>
            </div>

            <div className="mt-5 space-y-2.5">
              {/* Option 1: Direct File Sharing to WhatsApp */}
              <button
                type="button"
                onClick={sharePdfFile}
                disabled={busy}
                className="btn w-full justify-start gap-3 border border-emerald-600/30 bg-[#25D366] px-4 py-3 text-white hover:bg-[#20ba59] transition-colors shadow-xs cursor-pointer"
              >
                <WhatsAppIcon size={20} />
                <span className="flex flex-col items-start text-left">
                  <span className="text-[14.5px] font-semibold">
                    {busy ? "Generating PDF document…" : "Share PDF File to WhatsApp 📎"}
                  </span>
                  <span className="text-[11px] font-normal opacity-95">
                    Attaches the actual PDF document file directly into WhatsApp
                  </span>
                </span>
              </button>

              {/* Option 2: 1-Tap WhatsApp Link & Pre-filled Text */}
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={close}
                className="btn btn-ghost w-full justify-start gap-3 border border-line bg-surface-2/60 px-4 py-2.5 text-ink hover:bg-surface-2"
              >
                <LinkIconGlyph />
                <span className="flex flex-col items-start text-left">
                  <span className="text-[14px] font-medium">
                    {cleanPhone ? `Send WhatsApp Message (${customerPhone})` : "Send WhatsApp Message & Link"}
                  </span>
                  <span className="text-[11px] text-ink-3">
                    Opens WhatsApp chat with pre-written message &amp; live link
                  </span>
                </span>
              </a>

              {/* Option 3: Download PDF file locally */}
              <button
                type="button"
                onClick={savePdfOnly}
                disabled={busy}
                className="btn btn-ghost w-full justify-start gap-3 border border-line px-4 py-2.5 text-ink hover:bg-surface-2"
              >
                <PrintIcon size={18} />
                <span className="flex flex-col items-start text-left">
                  <span className="text-[14px] font-medium">
                    {busy ? "Generating PDF…" : "Save PDF"}
                  </span>
                  <span className="text-[11px] text-ink-3">
                    Save document to your phone or computer
                  </span>
                </span>
              </button>

              {/* Option 4: Copy link */}
              <button
                type="button"
                onClick={copyLink}
                className="btn btn-ghost w-full justify-start gap-3 px-4 py-2.5 text-ink hover:bg-surface-2"
              >
                {copied ? <CheckIcon size={17} strokeWidth={3} className="text-emerald-600" /> : <CopyIconGlyph />}
                <span className="flex flex-col items-start text-left">
                  <span className="text-[14px] font-medium">
                    {copied ? "Copied to clipboard!" : "Copy public link"}
                  </span>
                  <span className="text-[11px] text-ink-3">
                    Share link anywhere for customer to verify &amp; print
                  </span>
                </span>
              </button>
            </div>

            <p className="mt-4 text-center text-[11.5px] text-ink-3">
              Need a thermal or A4 printout?{" "}
              <Link href={printUrl} onClick={close} className="text-[var(--accent-text)] underline underline-offset-2">
                open the print page
              </Link>
            </p>

            {note && (
              <p
                role="status"
                className={[
                  "mt-3 rounded-xl border px-3.5 py-2.5 text-[12px] leading-relaxed",
                  note.tone === "ok" &&
                    "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]",
                  note.tone === "info" && "border-line bg-[var(--key-bg)] text-ink-2",
                  note.tone === "error" &&
                    "border-[var(--danger-border,#f2c1c1)] bg-[var(--danger-bg,#fdeeee)] text-[var(--danger,#b3261e)]",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {note.text}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function LinkIconGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function CopyIconGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}
