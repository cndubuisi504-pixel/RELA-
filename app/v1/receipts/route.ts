import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { validateApiKey, getServiceSupabase } from "@/lib/api/auth";
import { generateReceiptPdf } from "@/lib/api/receipt-pdf";

export const dynamic = "force-dynamic";

interface ReceiptItemInput {
  name: string;
  description?: string | null;
  size?: string | null;
  colour?: string | null;
  color?: string | null;
  quantity: number;
  unit_price: number;
}

interface ReceiptChargeInput {
  name: string;
  amount: number;
}

interface CreateReceiptRequestBody {
  reference?: string | null;
  customer?: {
    name?: string;
    email?: string | null;
    phone?: string | null;
  };
  business?: {
    name?: string;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    tin?: string | null;
  };
  items?: ReceiptItemInput[];
  delivery_fee?: number;
  charges?: ReceiptChargeInput[];
  discount?: number;
  tax?: number;
  total?: number;
  total_amount?: number;
  currency?: string;
  payment?: {
    method?: string | null;
    channel?: string | null;
    paid_at?: string | null;
  };
  payment_method?: string | null;
  payment_reference?: string | null;
  payment_status?: string | null;
  purchase_date?: string | null;
  order_number?: string | null;
}

/**
 * GET /v1/receipts?reference=...
 * Query receipts by reference or list recent receipts
 */
export async function GET(req: NextRequest) {
  const auth = await validateApiKey(req);
  if (!auth.authenticated) {
    return NextResponse.json(
      { error: { code: auth.error, message: auth.message } },
      { status: auth.status }
    );
  }

  const reference = req.nextUrl.searchParams.get("reference");
  if (!reference) {
    return NextResponse.json(
      { error: { code: "missing_query", message: "Query parameter 'reference' is required." } },
      { status: 400 }
    );
  }

  const supabase = getServiceSupabase();
  let query = supabase.from("api_receipts").select("*").eq("payment_reference", reference.trim());

  if (auth.keyId !== "master_env_key" && auth.businessId) {
    query = query.eq("business_id", auth.businessId);
  }

  const { data: receipt, error } = await query.maybeSingle();

  if (error || !receipt) {
    return NextResponse.json(
      { error: { code: "not_found", message: `Receipt with reference '${reference}' not found.` } },
      { status: 404 }
    );
  }

  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "rela-ng.vercel.app";
  const proto = req.headers.get("x-forwarded-proto") || "https";
  const origin = process.env.NEXT_PUBLIC_APP_URL || `${proto}://${host}`;

  const pdfUrl = `${origin}/v1/receipts/${receipt.id}/pdf?token=${receipt.download_token}`;

  return NextResponse.json({
    id: receipt.id,
    receipt_number: receipt.receipt_number,
    reference: receipt.payment_reference,
    status: receipt.receipt_status || "ready",
    customer: {
      name: receipt.customer_name,
      email: receipt.customer_email,
      phone: receipt.customer_phone,
    },
    items: receipt.items,
    charges: receipt.charges,
    discount: receipt.discount,
    tax: receipt.tax,
    total: receipt.total_amount,
    currency: receipt.currency,
    payment: {
      method: receipt.payment_method,
      reference: receipt.payment_reference,
      status: receipt.payment_status,
      paid_at: receipt.purchase_date,
    },
    verification_url: receipt.verification_url,
    pdf_url: pdfUrl,
    is_test: receipt.is_test,
    created_at: receipt.created_at,
  });
}

/**
 * POST /v1/receipts
 * Create a receipt with reference idempotency, test mode detection, and PDF generation
 */
export async function POST(req: NextRequest) {
  // 1. Authenticate request via API Key
  const auth = await validateApiKey(req);
  if (!auth.authenticated) {
    return NextResponse.json(
      { error: { code: auth.error, message: auth.message } },
      { status: auth.status }
    );
  }

  // 2. Parse request JSON
  let body: CreateReceiptRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_json", message: "Request body must be valid JSON." } },
      { status: 400 }
    );
  }

  // 3. Extract reference and enforce idempotency
  const reference = (body.reference || body.payment_reference || body.order_number)?.trim();
  const supabase = getServiceSupabase();
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "rela-ng.vercel.app";
  const proto = req.headers.get("x-forwarded-proto") || "https";
  const origin = process.env.NEXT_PUBLIC_APP_URL || `${proto}://${host}`;

  // Sanitize helper to prevent script injection and enforce reasonable bounds
  const sanitizeStr = (val: any, maxLen = 120): string => {
    if (!val || typeof val !== "string") return "";
    return val
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
      .replace(/<[^>]+>/g, "")
      .trim()
      .slice(0, maxLen);
  };

  // 4. Validate required customer and items fields
  if (!body.customer || typeof body.customer !== "object" || !body.customer.name?.trim()) {
    return NextResponse.json(
      { error: { code: "missing_fields", message: "Missing required field: customer.name" } },
      { status: 422 }
    );
  }

  const sanitizedCustomerName = sanitizeStr(body.customer.name, 120);
  if (!sanitizedCustomerName) {
    return NextResponse.json(
      { error: { code: "invalid_fields", message: "customer.name cannot be empty or invalid." } },
      { status: 422 }
    );
  }

  if (reference) {
    if (reference.length > 100) {
      return NextResponse.json(
        { error: { code: "invalid_reference", message: "Reference exceeds maximum length of 100 characters." } },
        { status: 422 }
      );
    }

    // Check if receipt already exists with this reference for this tenant
    let existingQuery = supabase
      .from("api_receipts")
      .select("*")
      .eq("payment_reference", reference);

    if (auth.agencyId) {
      existingQuery = existingQuery.eq("agency_id", auth.agencyId);
    } else if (auth.keyId && auth.keyId !== "master_env_key") {
      existingQuery = existingQuery.eq("api_key_id", auth.keyId);
    }

    const { data: existing } = await existingQuery.maybeSingle();

    if (existing) {
      // Check for payload conflict: if declared total or customer name differs, return 409 Conflict
      const reqTotal = body.total !== undefined ? Number(body.total) : (body.total_amount !== undefined ? Number(body.total_amount) : null);
      const existingTotal = Number(existing.total_amount);

      if (reqTotal !== null && Math.abs(reqTotal - existingTotal) > 0.05) {
        return NextResponse.json(
          {
            error: {
              code: "idempotency_conflict",
              message: `A receipt already exists for reference '${reference}' with total amount ₦${existingTotal.toLocaleString()}, but this request specified ₦${reqTotal.toLocaleString()}. Reuse of an existing reference with different payment totals is prohibited.`,
            },
          },
          { status: 409 }
        );
      }

      // Idempotency: return existing receipt safely
      const existingPdfUrl = `${origin}/v1/receipts/${existing.id}/pdf?token=${existing.download_token}`;
      return NextResponse.json(
        {
          id: existing.id,
          receipt_number: existing.receipt_number,
          status: existing.receipt_status || "ready",
          verification_url: existing.verification_url,
          pdf_url: existingPdfUrl,
          pdf_download_url: existingPdfUrl,
          created_at: existing.created_at,
          idempotent_reissue: true,
        },
        { status: 200 }
      );
    }
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json(
      { error: { code: "missing_fields", message: "items must be a non-empty array." } },
      { status: 422 }
    );
  }

  // 5. Validate items, delivery, discount, and total
  let itemsSum = 0;
  for (let i = 0; i < body.items.length; i++) {
    const item = body.items[i];
    if (!item.name?.trim()) {
      return NextResponse.json(
        { error: { code: "missing_fields", message: `items[${i}].name is required.` } },
        { status: 422 }
      );
    }
    const qty = Number(item.quantity);
    const unitPrice = Number(item.unit_price);
    if (isNaN(qty) || qty <= 0 || isNaN(unitPrice) || unitPrice < 0) {
      return NextResponse.json(
        { error: { code: "invalid_amounts", message: `Invalid quantity or unit_price for item '${item.name}'.` } },
        { status: 422 }
      );
    }
    itemsSum += qty * unitPrice;
  }

  let deliveryAmount = 0;
  if (body.delivery_fee !== undefined) {
    deliveryAmount = Number(body.delivery_fee);
  } else if (Array.isArray(body.charges)) {
    for (const c of body.charges) {
      deliveryAmount += Number(c.amount || 0);
    }
  }

  if (isNaN(deliveryAmount) || deliveryAmount < 0) {
    return NextResponse.json(
      { error: { code: "invalid_amounts", message: "delivery_fee must be non-negative." } },
      { status: 422 }
    );
  }

  const discount = Number(body.discount || 0);
  if (isNaN(discount) || discount < 0) {
    return NextResponse.json(
      { error: { code: "invalid_amounts", message: "discount must be non-negative." } },
      { status: 422 }
    );
  }

  const tax = Number(body.tax || 0);
  const calculatedTotal = Math.round((itemsSum + deliveryAmount - discount + tax) * 100) / 100;

  const declaredTotal = body.total !== undefined ? Number(body.total) : (body.total_amount !== undefined ? Number(body.total_amount) : undefined);

  if (declaredTotal !== undefined) {
    if (Math.abs(declaredTotal - calculatedTotal) > 0.05) {
      return NextResponse.json(
        {
          error: {
            code: "invalid_total",
            message: "total must equal sum(items) + delivery_fee (or charges) - discount + tax",
          },
        },
        { status: 422 }
      );
    }
  }

  const finalTotal = declaredTotal !== undefined ? declaredTotal : calculatedTotal;

  // 6. Generate secure identifiers
  const receiptId = `rec_${crypto.randomBytes(12).toString("hex")}`;
  const downloadToken = crypto.randomBytes(20).toString("hex");
  const publicToken = crypto.randomBytes(16).toString("hex");

  // Determine current date & cryptographically unique receipt number: REL-YYYYMMDD-XXXXXX
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ""); // YYYYMMDD
  const purchaseDate = body.payment?.paid_at || body.purchase_date || now.toISOString();

  const randomSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const receiptNumber = `REL-${dateStr}-${randomSuffix}`;

  const verificationUrl = `${origin}/r/${publicToken}`;
  const pdfUrl = `${origin}/v1/receipts/${receiptId}/pdf?token=${downloadToken}`;
  const currency = (body.currency || "NGN").toUpperCase();

  const businessName = body.business?.name?.trim() || auth.name || "Merchant Store";

  const sanitizedItems = body.items.map((it) => ({
    name: it.name.trim(),
    description: it.description?.trim() || null,
    size: it.size?.trim() || null,
    colour: (it.colour || it.color)?.trim() || null,
    quantity: Number(it.quantity),
    unit_price: Number(it.unit_price),
    total: Number(it.quantity) * Number(it.unit_price),
  }));

  const sanitizedCharges = Array.isArray(body.charges) && body.charges.length > 0
    ? body.charges
    : (deliveryAmount > 0 ? [{ name: "Delivery Fee", amount: deliveryAmount }] : []);

  // 7. Generate PDF synchronously
  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await generateReceiptPdf({
      receiptId,
      receiptNumber,
      orderNumber: reference || null,
      business: {
        name: businessName,
        address: body.business?.address?.trim() || null,
        phone: body.business?.phone?.trim() || null,
        email: body.business?.email?.trim() || null,
        tin: body.business?.tin?.trim() || null,
      },
      customer: {
        name: body.customer.name.trim(),
        email: body.customer.email?.trim() || null,
        phone: body.customer.phone?.trim() || null,
      },
      items: sanitizedItems,
      charges: sanitizedCharges,
      deliveryFee: deliveryAmount,
      discount,
      tax,
      currency,
      total: finalTotal,
      paymentMethod: body.payment?.method || body.payment_method || "card",
      paymentChannel: body.payment?.channel || null,
      paymentReference: reference || null,
      paymentStatus: body.payment_status || "paid",
      purchaseDate,
      verificationUrl,
      isTest: auth.isTest,
    });
  } catch (pdfErr) {
    console.error("PDF generation failure:", pdfErr);
    return NextResponse.json(
      { error: { code: "pdf_generation_failed", message: "Failed to generate receipt PDF." } },
      { status: 500 }
    );
  }

  const pdfBase64 = Buffer.from(pdfBytes).toString("base64");

  // 7b. If partner project key on production, execute atomic ₦50 wallet deduction
  if (auth.isPartnerKey && !auth.isTest && auth.agencyId) {
    const { data: debitRes, error: debitErr } = await supabase.rpc("debit_agency_wallet_for_receipt", {
      p_agency_id: auth.agencyId,
      p_project_id: auth.projectId,
      p_business_id: auth.businessId,
      p_amount_kobo: 5000, // ₦50
      p_reference: reference || `REC-${receiptId}`,
      p_idempotency_key: reference
        ? `agency_${auth.agencyId}_ref_${reference}`
        : `agency_${auth.agencyId}_rec_${receiptId}`,
    });

    if (debitErr || (debitRes && !debitRes.success)) {
      const errCode = debitRes?.error || "wallet_debit_failed";
      const status =
        errCode === "insufficient_funds" || errCode === "client_spending_limit_exceeded"
          ? 402
          : 400;

      const userMessage =
        errCode === "insufficient_funds"
          ? "Your agency prepaid wallet has insufficient balance (₦50 required per live receipt). Please top up your wallet at https://rela-ng.vercel.app/partners/wallet to resume receipt generation."
          : (debitRes?.message || "Failed to process receipt billing.");

      return NextResponse.json(
        {
          error: {
            code: errCode,
            message: userMessage,
            topup_url: "https://rela-ng.vercel.app/partners/wallet",
            details: debitRes,
          },
        },
        { status }
      );
    }
  }

  // 8. Persist to api_receipts
  const { error: insertError } = await supabase.from("api_receipts").insert({
    id: receiptId,
    api_key_id: auth.keyId === "master_env_key" ? null : auth.keyId,
    agency_id: auth.agencyId ?? null,
    project_id: auth.projectId ?? null,
    receipt_number: receiptNumber,
    order_number: reference || null,
    business_name: sanitizeStr(businessName, 120),
    business_address: body.business?.address ? sanitizeStr(body.business.address, 200) : null,
    business_phone: body.business?.phone ? sanitizeStr(body.business.phone, 30) : null,
    business_email: body.business?.email ? sanitizeStr(body.business.email, 120) : null,
    customer_name: sanitizedCustomerName,
    customer_email: body.customer.email ? sanitizeStr(body.customer.email, 120) : null,
    customer_phone: body.customer.phone ? sanitizeStr(body.customer.phone, 30) : null,
    items: sanitizedItems,
    charges: sanitizedCharges,
    discount,
    tax,
    total_amount: finalTotal,
    currency,
    payment_method: body.payment?.method || body.payment_method || "card",
    payment_reference: reference || null,
    payment_status: body.payment_status || "paid",
    purchase_date: purchaseDate,
    verification_url: verificationUrl,
    public_token: publicToken,
    download_token: downloadToken,
    pdf_base64: pdfBase64,
    is_test: auth.isTest,
    receipt_status: "ready",
  });

  if (insertError) {
    console.error("Database persistence error:", insertError);
    // Reverse wallet deduction if it was charged
    if (auth.isPartnerKey && !auth.isTest && auth.agencyId) {
      try {
        await supabase.rpc("credit_agency_wallet", {
          p_agency_id: auth.agencyId,
          p_amount_kobo: 5000,
          p_reference: `REVERSAL-${receiptId}`,
          p_metadata: { reason: "receipt_insert_failed", receipt_id: receiptId },
        });
      } catch (revErr) {
        console.error("Failed to reverse wallet deduction:", revErr);
      }
    }
    return NextResponse.json(
      { error: { code: "database_error", message: "Failed to save receipt record." } },
      { status: 500 }
    );
  }

  // Asynchronously log to api_request_logs if partner key
  if (auth.isPartnerKey && auth.agencyId) {
    supabase
      .from("api_request_logs")
      .insert({
        agency_id: auth.agencyId,
        project_id: auth.projectId,
        business_id: auth.businessId,
        api_key_id: auth.keyId,
        endpoint: "/v1/receipts",
        method: "POST",
        status_code: 201,
        duration_ms: Date.now() - now.getTime(),
        response_summary: { receipt_id: receiptId, receipt_number: receiptNumber },
      })
      .then(() => {}, () => {});
  }

  // 9. Return exact response format specified (including both pdf_url and pdf_download_url)
  return NextResponse.json(
    {
      id: receiptId,
      receipt_number: receiptNumber,
      status: "ready",
      verification_url: verificationUrl,
      pdf_url: pdfUrl,
      pdf_download_url: pdfUrl,
      created_at: now.toISOString(),
    },
    { status: 201 }
  );
}
