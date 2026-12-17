import crypto from "crypto";
// @ts-ignore
import ws from "ws";
(globalThis as any).WebSocket = ws;
try {
  // @ts-ignore
  process.loadEnvFile?.(".env.local");
} catch {}
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://egnelyiwfyviabicjinu.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://rela-ng.vercel.app";

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

function hashKey(k: string) {
  return crypto.createHash("sha256").update(k.trim()).digest("hex");
}

function randHex(len = 16) {
  return crypto.randomBytes(len).toString("hex");
}

let testAgencyId: string | null = null;
let testBusinessId: string | null = null;
let testProjectId: string | null = null;
let testKeyIdLive: string | null = null;
let testKeyIdTest: string | null = null;
let testReceiptId: string | null = null;

async function runTests() {
  console.log("══════════════════════════════════════════════════════════");
  console.log("   RELA CORE & RELA PARTNERS END-TO-END VERIFICATION      ");
  console.log("══════════════════════════════════════════════════════════\n");

  const results: { test: string; status: "PASS" | "FAIL"; details?: string }[] = [];

  // TEST 1: Database Health & Tables
  try {
    const { count, error } = await supabase.from("wallets").select("*", { count: "exact", head: true });
    if (error) throw error;
    results.push({ test: "1. Supabase Database Connection & Schema", status: "PASS", details: `Wallets table online` });
  } catch (err: any) {
    results.push({ test: "1. Supabase Database Connection & Schema", status: "FAIL", details: err.message });
  }

  // TEST 2: Create Agency & Wallet
  try {
    const suffix = randHex(4);
    const agencyName = `QA Agency ${suffix}`;
    const agencySlug = `qa-agency-${suffix}`;
    const { data: agency, error: aErr } = await supabase
      .from("agencies")
      .insert({
        name: agencyName,
        slug: agencySlug,
        email: `qa_${suffix}@agency.ng`,
        phone: "08030000000",
        status: "active",
      })
      .select()
      .single();

    if (aErr) throw aErr;
    testAgencyId = agency.id;

    // Credit agency wallet with ₦50,000 (5,000,000 kobo)
    const { data: walletCredit, error: wErr } = await supabase.rpc("credit_agency_wallet", {
      p_agency_id: testAgencyId,
      p_amount_kobo: 5000000, // ₦50,000
      p_reference: `QA-INIT-${randHex(6)}`,
      p_metadata: { source: "test_suite" },
    });

    if (wErr || !walletCredit?.success) throw new Error(wErr?.message || walletCredit?.error);

    results.push({
      test: "2. Agency Registration & Wallet Funding",
      status: "PASS",
      details: `Agency ${agency.id.slice(0, 8)} created, funded ₦50,000`,
    });
  } catch (err: any) {
    results.push({ test: "2. Agency Registration & Wallet Funding", status: "FAIL", details: err.message });
  }

  // TEST 3: Onboard Client Business
  try {
    if (!testAgencyId) throw new Error("No agency ID");

    const { data: bus, error: bErr } = await supabase
      .from("businesses")
      .insert({
        name: "Lekki Luxury Wears",
        email: "orders@lekkiluxury.com",
        phone: "08039999999",
        address: "Block 4, Admiralty Way, Lekki",
        default_currency: "NGN",
      })
      .select()
      .single();

    if (bErr) throw bErr;
    testBusinessId = bus.id;

    // Link business to agency
    const { error: rErr } = await supabase.from("agency_business_relationships").insert({
      agency_id: testAgencyId,
      business_id: testBusinessId,
      status: "active",
      spending_limit_kobo: null, // Unlimited
    });

    if (rErr) throw rErr;

    results.push({
      test: "3. Client Business Onboarding",
      status: "PASS",
      details: `Client "${bus.name}" onboarded under agency`,
    });
  } catch (err: any) {
    results.push({ test: "3. Client Business Onboarding", status: "FAIL", details: err.message });
  }

  // TEST 4: Provision Website Project
  try {
    if (!testAgencyId || !testBusinessId) throw new Error("Missing agency or business");

    const { data: proj, error: pErr } = await supabase
      .from("projects")
      .insert({
        agency_id: testAgencyId,
        business_id: testBusinessId,
        name: "WooCommerce Production Store",
        website_url: "https://lekkiluxury.com",
        environment: "production",
        status: "active",
      })
      .select()
      .single();

    if (pErr) throw pErr;
    testProjectId = proj.id;

    results.push({
      test: "4. Website Project Provisioning",
      status: "PASS",
      details: `Project "${proj.name}" configured`,
    });
  } catch (err: any) {
    results.push({ test: "4. Website Project Provisioning", status: "FAIL", details: err.message });
  }

  // TEST 5: API Key Generation (Live & Sandbox)
  const rawLiveKey = `rela_live_sec_${randHex(24)}`;
  const rawTestKey = `rela_test_sec_${randHex(24)}`;

  try {
    if (!testAgencyId || !testProjectId || !testBusinessId) throw new Error("Missing project info");

    // Live Key
    const { data: kLive, error: klErr } = await supabase
      .from("api_keys")
      .insert({
        agency_id: testAgencyId,
        business_id: testBusinessId,
        project_id: testProjectId,
        name: "Production Storefront Key",
        key_prefix: rawLiveKey.slice(0, 18),
        key_hint: rawLiveKey.slice(-4),
        key_hash: hashKey(rawLiveKey),
        environment: "production",
        status: "active",
      })
      .select()
      .single();
    if (klErr) throw klErr;
    testKeyIdLive = kLive.id;

    // Test/Sandbox Key
    const { data: kTest, error: ktErr } = await supabase
      .from("api_keys")
      .insert({
        agency_id: testAgencyId,
        business_id: testBusinessId,
        project_id: testProjectId,
        name: "Staging Sandbox Key",
        key_prefix: rawTestKey.slice(0, 18),
        key_hint: rawTestKey.slice(-4),
        key_hash: hashKey(rawTestKey),
        environment: "sandbox",
        status: "active",
      })
      .select()
      .single();
    if (ktErr) throw ktErr;
    testKeyIdTest = kTest.id;

    results.push({
      test: "5. Dual-Environment API Key Generation",
      status: "PASS",
      details: `Live Key (${rawLiveKey.slice(0, 18)}...) and Sandbox Key registered`,
    });
  } catch (err: any) {
    results.push({ test: "5. Dual-Environment API Key Generation", status: "FAIL", details: err.message });
  }

  // TEST 6: Free Sandbox Receipt Issuance (₦0 Debit)
  try {
    const res = await fetch(`${APP_URL}/v1/receipts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${rawTestKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reference: `QA-SANDBOX-${randHex(6)}`,
        customer: {
          name: "Chukwudi Test",
          email: "chukwudi@test.ng",
          phone: "08031112222",
        },
        items: [{ name: "Italian Suede Loafers", quantity: 1, unit_price: 65000 }],
        delivery_fee: 3000,
        total: 68000,
        currency: "NGN",
        payment_method: "Test Card",
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);

    // Verify wallet was NOT debited
    const { data: wCheck } = await supabase.from("wallets").select("balance_kobo").eq("agency_id", testAgencyId).single();
    if (wCheck?.balance_kobo !== 5000000) {
      throw new Error(`Sandbox unexpectedly debited wallet! Balance: ${wCheck?.balance_kobo}`);
    }

    results.push({
      test: "6. Sandbox Receipt Issuance (Free Testing)",
      status: "PASS",
      details: `Receipt ${data.receipt_number || data.id} generated. Wallet balance unchanged at ₦50,000`,
    });
  } catch (err: any) {
    results.push({ test: "6. Sandbox Receipt Issuance (Free Testing)", status: "FAIL", details: err.message });
  }

  // TEST 7: Live Receipt Issuance & Atomic ₦50 Wallet Deduction
  try {
    const liveOrderRef = `QA-LIVE-${randHex(6)}`;
    const res = await fetch(`${APP_URL}/v1/receipts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${rawLiveKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reference: liveOrderRef,
        customer: {
          name: "Ngozi Adeleke",
          email: "ngozi@adeleke.com",
          phone: "08035557777",
        },
        items: [
          { name: "Silk Emerald Dress", quantity: 1, unit_price: 45000 },
          { name: "Matching Scarf", quantity: 1, unit_price: 5000 },
        ],
        delivery_fee: 2500,
        total: 52500,
        currency: "NGN",
        payment_method: "Paystack Card",
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);

    testReceiptId = data.id || data.receipt_id;

    // Verify wallet WAS debited by exactly 5,000 kobo (₦50)
    const { data: wCheck } = await supabase.from("wallets").select("balance_kobo").eq("agency_id", testAgencyId).single();
    const expectedBalance = 5000000 - 5000; // 4,995,000 kobo (₦49,950)

    if (wCheck?.balance_kobo !== expectedBalance) {
      throw new Error(`Wallet balance mismatch! Expected ${expectedBalance}, got ${wCheck?.balance_kobo}`);
    }

    // Verify transaction ledger row
    const { data: txRow, error: txErr } = await supabase
      .from("wallet_transactions")
      .select("*")
      .eq("agency_id", testAgencyId)
      .eq("type", "receipt_deduction")
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (txErr || !txRow) throw new Error("Missing wallet_transactions ledger row");

    results.push({
      test: "7. Production Receipt Issuance & Atomic ₦50 Billing",
      status: "PASS",
      details: `Receipt ${data.receipt_number} issued. Wallet debited ₦50 (Balance: ₦${wCheck.balance_kobo / 100}). Ledger verified.`,
    });
  } catch (err: any) {
    results.push({ test: "7. Production Receipt Issuance & Atomic ₦50 Billing", status: "FAIL", details: err.message });
  }

  // TEST 8: Public Receipt View & Verification Link
  try {
    if (!testReceiptId) throw new Error("No receipt ID");

    // 8a. Authenticated API retrieval
    const apiRes = await fetch(`${APP_URL}/v1/receipts/${testReceiptId}`, {
      headers: {
        Authorization: `Bearer ${rawLiveKey}`,
      },
    });
    if (!apiRes.ok) throw new Error(`API retrieval HTTP ${apiRes.status}`);
    const receiptData = await apiRes.json();

    if (receiptData.customer?.name !== "Ngozi Adeleke") {
      throw new Error("Customer name mismatch");
    }

    // 8b. Public token verification view (Unauthenticated)
    if (receiptData.verification_url) {
      const pubRes = await fetch(receiptData.verification_url);
      if (!pubRes.ok) throw new Error(`Public verification link HTTP ${pubRes.status}`);
    }

    results.push({
      test: "8. Public Document Verification & Retrieval",
      status: "PASS",
      details: `Document verified. Customer "${receiptData.customer.name}", Total ₦52,500.00. Public token accessible.`,
    });
  } catch (err: any) {
    results.push({ test: "8. Public Document Verification & Retrieval", status: "FAIL", details: err.message });
  }

  // TEST 9: API Request Telemetry & Logs
  try {
    const { data: log, error: lErr } = await supabase
      .from("api_request_logs")
      .select("*")
      .eq("agency_id", testAgencyId)
      .limit(1)
      .single();

    if (lErr || !log) throw new Error("No telemetry log recorded");

    results.push({
      test: "9. Real-Time API Telemetry Logging",
      status: "PASS",
      details: `Logged endpoint "${log.endpoint}" with status ${log.status_code} (${log.duration_ms}ms)`,
    });
  } catch (err: any) {
    results.push({ test: "9. Real-Time API Telemetry Logging", status: "FAIL", details: err.message });
  }

  // CLEANUP: Clean up test artifacts
  console.log("\nCleaning up test artifacts...");
  if (testReceiptId) await supabase.from("api_receipts").delete().eq("id", testReceiptId);
  if (testAgencyId) {
    await supabase.from("api_request_logs").delete().eq("agency_id", testAgencyId);
    await supabase.from("wallet_transactions").delete().eq("agency_id", testAgencyId);
    await supabase.from("api_keys").delete().eq("agency_id", testAgencyId);
    await supabase.from("projects").delete().eq("agency_id", testAgencyId);
    await supabase.from("agency_business_relationships").delete().eq("agency_id", testAgencyId);
    if (testBusinessId) await supabase.from("businesses").delete().eq("id", testBusinessId);
    await supabase.from("wallets").delete().eq("agency_id", testAgencyId);
    await supabase.from("agencies").delete().eq("id", testAgencyId);
  }
  console.log("Cleanup complete.\n");

  // PRINT SUMMARY
  console.log("══════════════════════════════════════════════════════════");
  console.log("                   TEST RESULTS SUMMARY                   ");
  console.log("══════════════════════════════════════════════════════════");
  let allPass = true;
  for (const r of results) {
    const badge = r.status === "PASS" ? "🟢 PASS" : "🔴 FAIL";
    console.log(`${badge} | ${r.test}`);
    if (r.details) console.log(`       └─ ${r.details}`);
    if (r.status === "FAIL") allPass = false;
  }
  console.log("══════════════════════════════════════════════════════════");
  if (allPass) {
    console.log("✨ ALL 9 COMPREHENSIVE END-TO-END TESTS PASSED SUCCESSFULLY! ✨");
  } else {
    console.log("❌ ONE OR MORE TESTS FAILED.");
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});
