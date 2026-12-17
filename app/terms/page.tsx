import type { Metadata } from "next";
import { LegalShell } from "@/components/legal/LegalShell";

export const metadata: Metadata = {
  title: "Terms of Service · rela.",
  description: "The terms that apply when you use Rela to create and share business documents.",
};

export default function TermsPage() {
  return (
    <LegalShell title="Terms of Service" updated="18 November 2026">
      <p>
        These terms are a legally binding agreement between you (&ldquo;User&rdquo;, &ldquo;Merchant&rdquo;,
        or &ldquo;Agency Partner&rdquo;) and Rela (&ldquo;Rela&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;)
        governing your access to and use of the Rela website, application, and Developer APIs (the
        &ldquo;Service&rdquo;). By creating an account or using the Service, you accept these terms in full.
        If you do not accept them, do not use the Service.
      </p>

      <h2>1. The Service</h2>
      <p>
        Rela provides software for businesses, agencies, and freelancers to generate, manage, export, and track
        invoices, receipts, and quotations, convert quotations to invoices and invoices to receipts, and publish
        cryptographically mapped public verification links. Rela is an electronic document infrastructure tool,
        not a bank, financial institution, or payment settlement gateway.
      </p>

      <h2>2. Accounts and Identity Verification</h2>
      <ul>
        <li>You must provide accurate, current, and verifiable legal business and contact information.</li>
        <li>You are strictly responsible for maintaining credential security and for all actions taken under your account.</li>
        <li>You must be at least 18 years old and legally competent to enter into contracts under Nigerian law.</li>
        <li>Creating multiple accounts or using false identities to circumvent free-tier usage controls or suspensions is strictly prohibited.</li>
      </ul>

      <h2>3. Free Plan and Usage Limits</h2>
      <p>
        The Free tier provides five (5) documents per calendar month across all document types. When this limit is reached,
        new document generation pauses until the first day of the subsequent calendar month or until you upgrade to a paid
        tier. Historic documents remain accessible and shareable.
      </p>

      <h2>4. Paid Subscriptions</h2>
      <ul>
        <li>Starter plans are billed at ₦2,500/month (or other fee clearly shown at checkout).</li>
        <li>Payments are processed securely via Paystack. Rela does not store credit or debit card numbers.</li>
        <li>Subscriptions activate automatically upon confirmed webhook verification by our servers. Browser redirects alone do not activate paid access.</li>
        <li>Subscriptions renew automatically or according to the billing cycle selected during checkout. You may cancel at any time via your dashboard.</li>
        <li>Except as required by Nigerian consumer protection laws, fees paid are non-refundable once the billing period commences.</li>
      </ul>

      <h2>5. Agency Partner Program &amp; Prepaid Wallets</h2>
      <ul>
        <li>
          <strong>API &amp; Utility Billing:</strong> Qualified web development agencies and platforms may integrate our Storefront API to generate checkout receipts for client stores. Programmatic receipts are billed at an atomic rate of ₦50 per successfully issued live receipt.
        </li>
        <li>
          <strong>Nature of Prepaid Wallets:</strong> Funds deposited into an Agency Wallet represent prepaid utility credits exclusively redeemable for Rela software services. Agency wallets are <em>not</em> bank accounts, escrow accounts, or stored-value financial instruments, and do not accrue interest.
        </li>
        <li>
          <strong>Sandbox Keys:</strong> Test mode API keys (<code className="font-mono text-xs">rela_test_sec_</code>) are provided free of charge for staging and integration testing. Sandbox receipts carry an immutable watermark and cannot be used as legal accounting records.
        </li>
        <li>
          <strong>Rate Limits &amp; Security:</strong> API keys must be kept confidential. We reserve the right to apply rate limits, spending caps, or immediate suspensions if an API key exhibits anomalous traffic or potential abuse.
        </li>
      </ul>

      <h2>6. Strict Disclaimer: Proof of Payment &amp; Banking Transactions</h2>
      <p>
        <strong>Rela is not a bank, escrow agent, payment processor, or auditor.</strong> A document or receipt issued via
        Rela confirms only that an electronic record was generated through our systems matching the merchant&apos;s specified data.
        <strong>Issuance or verification of a receipt does NOT constitute independent confirmation that money settled into any bank account.</strong>
      </p>
      <p>
        Merchants are solely responsible for independently confirming bank transfer alerts in their official banking applications
        before delivering goods or rendering services. Rela disclaims all liability for unpaid balances, chargebacks, bounce transfers,
        or third-party scams.
      </p>

      <h2>7. Public Verification Pages &amp; Anti-Phishing</h2>
      <p>
        Documents carry a unique public verification URL. Anyone possessing this link may inspect the summary record.
        Users and recipients must always verify that the URL in the browser bar begins with our verified domains (<code className="font-mono text-xs">rela-ng.vercel.app/r/</code> or <code className="font-mono text-xs">rela.ng/r/</code>).
        Rela disclaims all liability for phishing websites, screenshots, or lookalike links created by malicious third parties.
      </p>

      <h2>8. Acceptable Use &amp; Zero-Tolerance Anti-Fraud Policy</h2>
      <p>
        Rela maintains a zero-tolerance policy against fraudulent activity. You strictly agree not to:
      </p>
      <ul>
        <li>Issue false, fictitious, or backdated receipts to deceive customers, banks, or regulatory authorities.</li>
        <li>Impersonate any registered company, trademarked brand, or government entity without legal authorization.</li>
        <li>Use Rela receipts to facilitate advanced fee fraud, fake bank transfer schemes, or criminal syndicates.</li>
        <li>Reverse engineer, scrape, probe, or compromise our software infrastructure or databases.</li>
        <li>Resell or redistribute the Service without authorization (except as permitted under the official Partner Program).</li>
      </ul>
      <p>
        <strong>Abuse Reporting &amp; Takedown SLA:</strong> Reports of fraudulent documents, impersonation, or abuse sent to{" "}
        <a href="mailto:abuse@rela.ng" className="text-ink font-medium underline">abuse@rela.ng</a> are reviewed by our trust and safety team within 24 hours. Verified violations result in immediate permanent account termination, revocation of all associated links, and full disclosure to law enforcement authorities (including the Economic and Financial Crimes Commission — EFCC — and the Nigeria Police Force).
      </p>

      <h2>9. Intellectual Property</h2>
      <p>
        All rights, title, and interest in Rela software, APIs, branding, and interfaces belong exclusively to Rela.
        Merchant trademarks and client logos remain the property of their respective owners.
      </p>

      <h2>10. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by applicable Nigerian law, Rela and its operators shall not be liable for any indirect,
        incidental, punitive, or consequential damages, including loss of profits, data, goodwill, or business interruption.
        Our total liability for any claim arising out of your use of the Service is limited to the greater of ₦10,000 or the total
        amount paid by you to Rela in the three (3) months preceding the incident.
      </p>

      <h2>11. Governing Law and Dispute Resolution</h2>
      <p>
        These Terms are governed by and construed in accordance with the laws of the Federal Republic of Nigeria.
        Any dispute, controversy, or claim arising out of or relating to this agreement shall be submitted to the courts
        of Lagos State, Nigeria.
      </p>
    </LegalShell>
  );
}
