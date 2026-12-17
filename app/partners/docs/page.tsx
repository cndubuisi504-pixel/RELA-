export default function AgencyDocsPage() {
  const curlExample = `curl -X POST https://rela-ng.vercel.app/v1/receipts \\
  -H "Authorization: Bearer rela_live_sec_your_secret_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "reference": "ORD_948291038",
    "customer": {
      "name": "Chidinma Nwosu",
      "email": "chidinma@email.com",
      "phone": "08031234567"
    },
    "items": [
      {
        "name": "Silk Floral Wrap Dress",
        "description": "Size M, Emerald Green",
        "quantity": 1,
        "unit_price": 45000
      }
    ],
    "delivery_fee": 3000,
    "discount": 0,
    "tax": 0,
    "total": 48000,
    "currency": "NGN",
    "payment_method": "Card / Paystack",
    "business": {
      "name": "Chidinma Luxury Fashion",
      "address": "Victoria Island, Lagos",
      "phone": "08031234567",
      "tin": "12345678-0001"
    }
  }'`;

  const nodeExample = `import fetch from "node-fetch";

const res = await fetch("https://rela-ng.vercel.app/v1/receipts", {
  method: "POST",
  headers: {
    "Authorization": \`Bearer \${process.env.RELA_PROJECT_SECRET_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    reference: order.id,
    customer: {
      name: order.customer_name,
      email: order.customer_email,
      phone: order.customer_phone,
    },
    items: order.items.map(item => ({
      name: item.title,
      description: item.variant || null,
      quantity: item.qty,
      unit_price: item.price,
    })),
    delivery_fee: order.shipping_fee,
    discount: order.discount_total || 0,
    tax: order.tax_total || 0,
    total: order.total_amount,
    currency: "NGN",
    payment_method: "Paystack",
    business: {
      name: order.store_name,
      tin: order.store_tin || undefined,
    },
  }),
});

const data = await res.json();
console.log("Verifiable receipt URL:", data.verification_url);
console.log("PDF download URL:", data.pdf_url);`;

  const phpExample = `<?php
$payload = [
    'reference' => $order_id,
    'customer' => [
        'name' => $customer_name,
        'email' => $customer_email,
        'phone' => $customer_phone,
    ],
    'items' => $items,
    'delivery_fee' => $shipping_total,
    'discount' => $discount_amount ?? 0,
    'tax' => $tax_amount ?? 0,
    'total' => $order_total,
    'currency' => 'NGN',
    'payment_method' => 'Debit Card',
    'business' => [
        'name' => 'Storefront Trading Name',
        'tin' => '12345678-0001'
    ]
];

$ch = curl_init('https://rela-ng.vercel.app/v1/receipts');
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Authorization: Bearer ' . getenv('RELA_PROJECT_SECRET_KEY'),
    'Content-Type: application/json'
]);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);

$response = curl_exec($ch);
$result = json_decode($response, true);
curl_close($ch);

// Attach $result['pdf_url'] to customer confirmation email!
?>`;

  const sampleSuccessResponse = `{
  "id": "rec_06bc66a4ff592078652d5069",
  "receipt_number": "REL-20261125-7E0F02",
  "status": "ready",
  "verification_url": "https://rela-ng.vercel.app/r/a4e00508cb5fc3bc7f8a707a01d67bc8",
  "pdf_url": "https://rela-ng.vercel.app/v1/receipts/rec_06bc66a4ff592078652d5069/pdf?token=0b6140e6...",
  "pdf_download_url": "https://rela-ng.vercel.app/v1/receipts/rec_06bc66a4ff592078652d5069/pdf?token=0b6140e6...",
  "created_at": "2026-11-25T08:00:00.000Z"
}`;

  const sampleInsufficientFundsResponse = `{
  "error": {
    "code": "insufficient_funds",
    "message": "Your agency prepaid wallet has insufficient balance (₦50 required per live receipt). Please top up your wallet at https://rela-ng.vercel.app/partners/wallet to resume receipt generation.",
    "topup_url": "https://rela-ng.vercel.app/partners/wallet"
  }
}`;

  const fieldsReference = [
    { field: "reference", type: "string", required: "Recommended", description: "Storefront order or transaction reference (e.g. ORD_948291038). Also accepts alias 'order_number' or 'payment_reference'. Enforces idempotency." },
    { field: "customer", type: "object", required: "Required", description: "Customer recipient metadata." },
    { field: "customer.name", type: "string", required: "Required", description: "Customer full name." },
    { field: "customer.email", type: "string", required: "Optional", description: "Customer email address." },
    { field: "customer.phone", type: "string", required: "Optional", description: "Customer phone number (e.g. 08031234567)." },
    { field: "items", type: "array", required: "Required", description: "Array of purchased goods or services (min 1 item)." },
    { field: "items[].name", type: "string", required: "Required", description: "Item title or merchandise name." },
    { field: "items[].description", type: "string", required: "Optional", description: "Item description or variation." },
    { field: "items[].quantity", type: "number", required: "Required", description: "Item quantity (> 0)." },
    { field: "items[].unit_price", type: "number", required: "Required", description: "Price per unit in standard major units (>= 0)." },
    { field: "items[].size", type: "string", required: "Optional", description: "Merchandise size (e.g. S, M, L, XL, 42)." },
    { field: "items[].colour", type: "string", required: "Optional", description: "Merchandise colour or shade (also accepts `color`)." },
    { field: "delivery_fee", type: "number", required: "Optional", description: "Delivery or shipping fee. Also accepts alias 'charges: [{ name, amount }]'." },
    { field: "discount", type: "number", required: "Optional", description: "Total discount applied to the purchase (>= 0, default 0)." },
    { field: "tax", type: "number", required: "Optional", description: "Applicable sales tax or VAT (>= 0, default 0)." },
    { field: "total", type: "number", required: "Optional", description: "Total amount. Checked against sum(items) + delivery - discount + tax. Also accepts alias 'total_amount'." },
    { field: "currency", type: "string", required: "Optional", description: "Currency code (default 'NGN'). Supports NGN, USD, GBP, EUR." },
    { field: "payment_method", type: "string", required: "Optional", description: "e.g. 'Paystack', 'bank_transfer', 'card', 'pos', 'cash'." },
    { field: "business", type: "object", required: "Optional", description: "Override storefront business profile (defaults to provisioned project profile)." },
    { field: "business.name", type: "string", required: "Optional", description: "Storefront business name." },
    { field: "business.tin", type: "string", required: "Optional", description: "Taxpayer Identification Number (TIN) or CAC registration." },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-12">
      <div>
        <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--primary)]">
          Developer Guide
        </span>
        <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-ink sm:text-[34px]">
          Website Integration &amp; API Reference
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
          How to integrate automated receipt generation into your clients&apos; custom stores, Shopify backends, and WooCommerce websites.
        </p>
      </div>

      {/* 1. Workflow */}
      <section className="rounded-2xl border border-line bg-surface p-6 shadow-xs space-y-4">
        <h2 className="text-[18px] font-semibold text-ink">1. How Rela Partners Billing Works</h2>
        <p className="text-[14px] leading-relaxed text-ink-2">
          Every website project provisioned in Rela Partners has unique API credentials (<code className="rounded bg-surface-2 px-1.5 py-0.5 text-[12px] font-mono text-ink">rela_live_sec_...</code> or <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[12px] font-mono text-ink">rela_test_sec_...</code>).
        </p>
        <ul className="list-inside list-disc space-y-2 text-[13.5px] text-ink-2">
          <li>
            <strong>Sandbox Keys (<code className="font-mono text-xs">rela_test_sec_</code>)</strong>: 100% free. Generates real verifiable test receipts and downloadable test PDFs with watermark. Zero wallet deductions.
          </li>
          <li>
            <strong>Production Keys (<code className="font-mono text-xs">rela_live_sec_</code>)</strong>: Atomically deducts <strong>₦50</strong> from your central agency wallet upon successful receipt generation.
          </li>
          <li>
            <strong>Idempotency Guaranteed</strong>: Sending the same order <code className="font-mono text-xs">reference</code> multiple times will never double-charge your wallet. It safely returns the existing receipt record.
          </li>
        </ul>
      </section>

      {/* 2. Generating Receipts */}
      <section className="rounded-2xl border border-line bg-surface p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-semibold text-ink">2. Create &amp; Issue Receipt</h2>
          <span className="rounded-md bg-[var(--success-bg)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--success)]">
            POST /v1/receipts
          </span>
        </div>

        <p className="text-[13.5px] text-ink-2">
          Trigger this endpoint after your client&apos;s checkout confirms payment (e.g. from a Paystack or Flutterwave webhook).
        </p>

        {/* cURL Example */}
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">cURL Request</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-[var(--invert-bg)] p-4 text-[12px] leading-relaxed text-[var(--invert-text)] font-mono">
            <code>{curlExample}</code>
          </pre>
        </div>

        {/* Node.js Example */}
        <div className="pt-2">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Node.js / TypeScript</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-[var(--invert-bg)] p-4 text-[12px] leading-relaxed text-[var(--invert-text)] font-mono">
            <code>{nodeExample}</code>
          </pre>
        </div>

        {/* PHP Example */}
        <div className="pt-2">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">PHP / WooCommerce</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-[var(--invert-bg)] p-4 text-[12px] leading-relaxed text-[var(--invert-text)] font-mono">
            <code>{phpExample}</code>
          </pre>
        </div>

        {/* Canonical Response */}
        <div className="pt-2">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Success Response (201 Created)</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-surface-2 p-4 text-[12px] leading-relaxed text-ink font-mono border border-line">
            <code>{sampleSuccessResponse}</code>
          </pre>
        </div>
      </section>

      {/* 3. Accepted Schema Fields */}
      <section className="rounded-2xl border border-line bg-surface p-6 shadow-xs space-y-4">
        <h2 className="text-[18px] font-semibold text-ink">3. Canonical Request Fields</h2>
        <p className="text-[13.5px] text-ink-2">
          Complete schema reference for <code className="font-mono text-xs text-ink">POST /v1/receipts</code>.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line bg-surface-2 text-[11.5px] font-medium uppercase tracking-wider text-ink-3">
                <th className="px-3 py-2.5">Field</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Requirement</th>
                <th className="px-3 py-2.5">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {fieldsReference.map((f) => (
                <tr key={f.field} className="hover:bg-surface-2/40">
                  <td className="px-3 py-2.5 font-mono text-ink font-medium">{f.field}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-ink-3">{f.type}</td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">{f.required}</td>
                  <td className="px-3 py-2.5 text-ink-2">{f.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Backward Compatibility & Aliases Callout */}
        <div className="mt-4 rounded-xl border border-line bg-surface-2 p-4 text-[13px] text-ink-2 space-y-2">
          <p className="font-semibold text-ink">Supported Aliases &amp; Backward Compatibility</p>
          <p className="text-[12.5px] leading-relaxed">
            To prevent breaking legacy storefronts or custom payloads, the API seamlessly maps the following field aliases:
          </p>
          <ul className="list-inside list-disc text-[12.5px] space-y-1">
            <li><code className="font-mono text-ink">order_number</code> / <code className="font-mono text-ink">payment_reference</code> → Automatically maps to canonical <code className="font-mono text-ink">reference</code> for idempotency.</li>
            <li><code className="font-mono text-ink">charges: [{`{ name, amount }`}]</code> → Automatically maps to canonical <code className="font-mono text-ink">delivery_fee</code> (charges sum is checked in total).</li>
            <li><code className="font-mono text-ink">total_amount</code> → Automatically maps to canonical <code className="font-mono text-ink">total</code>.</li>
            <li><code className="font-mono text-ink">items[].color</code> → Automatically maps to canonical <code className="font-mono text-ink">items[].colour</code>.</li>
            <li><code className="font-mono text-ink">pdf_download_url</code> &amp; <code className="font-mono text-ink">pdf_url</code> → Both capability URLs are returned in every response.</li>
          </ul>
        </div>
      </section>

      {/* 4. Handling Error Responses */}
      <section className="rounded-2xl border border-line bg-surface p-6 shadow-xs space-y-4">
        <h2 className="text-[18px] font-semibold text-ink">4. HTTP Status Codes &amp; Error Handling</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11.5px] font-medium uppercase tracking-wider text-ink-3">
                <th className="pb-2.5">Code</th>
                <th className="pb-2.5">Error Key</th>
                <th className="pb-2.5">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              <tr>
                <td className="py-2.5 font-mono font-bold text-[var(--success)]">201 Created</td>
                <td className="py-2.5 font-mono text-xs">success</td>
                <td className="py-2.5 text-ink-2">Receipt created. Returns verification URL and PDF download URL.</td>
              </tr>
              <tr>
                <td className="py-2.5 font-mono font-bold text-[var(--warning,#b45309)]">402 Payment Required</td>
                <td className="py-2.5 font-mono text-xs text-[var(--danger,#e11d48)]">insufficient_funds</td>
                <td className="py-2.5 text-ink-2">Agency wallet balance is below ₦50. Fund wallet in dashboard to resume receipt generation.</td>
              </tr>
              <tr>
                <td className="py-2.5 font-mono font-bold text-[var(--warning,#b45309)]">402 Payment Required</td>
                <td className="py-2.5 font-mono text-xs text-[var(--danger,#e11d48)]">client_spending_limit_exceeded</td>
                <td className="py-2.5 text-ink-2">Client reached its allocated spending cap. Increase limit in Clients tab.</td>
              </tr>
              <tr>
                <td className="py-2.5 font-mono font-bold text-[var(--warning,#b45309)]">409 Conflict</td>
                <td className="py-2.5 font-mono text-xs text-[var(--danger,#e11d48)]">idempotency_conflict</td>
                <td className="py-2.5 text-ink-2">Payment reference already exists with a different total amount or customer name.</td>
              </tr>
              <tr>
                <td className="py-2.5 font-mono font-bold text-ink-3">401 Unauthorized</td>
                <td className="py-2.5 font-mono text-xs">invalid_key</td>
                <td className="py-2.5 text-ink-2">Secret key is invalid or revoked. Check API Keys tab.</td>
              </tr>
              <tr>
                <td className="py-2.5 font-mono font-bold text-ink-3">422 Unprocessable</td>
                <td className="py-2.5 font-mono text-xs">missing_fields / invalid_amounts</td>
                <td className="py-2.5 text-ink-2">Missing customer.name, empty items, or mismatched totals.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="pt-2">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3">Example 402 Error Response</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-surface-2 p-4 text-[12px] leading-relaxed text-ink font-mono border border-line">
            <code>{sampleInsufficientFundsResponse}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}