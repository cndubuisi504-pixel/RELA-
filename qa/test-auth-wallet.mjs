import { chromium } from "playwright";

const base = process.env.QA_BASE_URL || "http://localhost:3000";

async function main() {
  console.log("=== RUNNING AUTH, PASSWORD EYE TOGGLE & WALLET TESTS ===");
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  // 1. Test Login Password Eye Toggle
  console.log("1. Testing login password eye toggle...");
  await page.goto(`${base}/login`);
  const pwdInput = page.locator('input[name="password"]');
  await pwdInput.fill("SecretPassword123");
  const eyeBtn = page.locator('button[aria-label="Show password"]');
  if (!(await eyeBtn.isVisible())) {
    throw new Error("Eye toggle button not visible on login page!");
  }
  let inputType = await pwdInput.getAttribute("type");
  if (inputType !== "password") throw new Error(`Expected password type, got ${inputType}`);

  await eyeBtn.click();
  inputType = await pwdInput.getAttribute("type");
  if (inputType !== "text") throw new Error(`Expected text type after eye click, got ${inputType}`);
  console.log("   ✓ Password revealed as text on click");

  const hideBtn = page.locator('button[aria-label="Hide password"]');
  await hideBtn.click();
  inputType = await pwdInput.getAttribute("type");
  if (inputType !== "password") throw new Error(`Expected password type after second click, got ${inputType}`);
  console.log("   ✓ Password concealed back to password on second click");

  // 2. Test Signup Password Eye Toggle
  console.log("2. Testing signup password eye toggle...");
  await page.goto(`${base}/signup`);
  const signupPwd = page.locator('input[name="password"]');
  await signupPwd.fill("StrongPass999");
  const signupEye = page.locator('button[aria-label="Show password"]');
  if (!(await signupEye.isVisible())) throw new Error("Eye button not visible on signup!");
  await signupEye.click();
  if ((await signupPwd.getAttribute("type")) !== "text") throw new Error("Signup password not revealed!");
  console.log("   ✓ Signup eye toggle works perfectly");

  // 3. Test Reset Password Page & Expired Link Message
  console.log("3. Testing reset password page...");
  await page.goto(`${base}/reset-password`);
  const emailField = page.locator('input[name="email"]');
  if (!(await emailField.isVisible())) throw new Error("Reset password email field missing!");

  // Test expired link landing
  await page.goto(`${base}/reset-password?error=expired`);
  const alertText = await page.locator("body").innerText();
  if (!alertText.includes("expired or has already been used")) {
    throw new Error("Reset password expired alert missing!");
  }
  console.log("   ✓ Expired reset link alert displays correctly");

  // 4. Test Login Success Notice Banner
  console.log("4. Testing login success notice banner...");
  await page.goto(`${base}/login?notice=${encodeURIComponent("Password updated successfully! Please sign in with your new password.")}`);
  const loginText = await page.locator("body").innerText();
  if (!loginText.includes("Password updated successfully")) {
    throw new Error("Login notice banner not rendered!");
  }
  console.log("   ✓ Login confirmation notice renders properly");

  // 5. Test Partners Wallet Funding Minimum is ₦50
  console.log("5. Testing partners wallet funding page...");
  // Log in as QA user to access partner wallet
  await page.goto(`${base}/login`);
  await page.locator('input[name="email"]').fill("qa.tester@rela.test");
  await page.locator('input[name="password"]').fill("QaTest12345");
  await page.getByRole("button", { name: /^log in$/i }).click();
  await page.waitForURL(/\/dashboard/);

  await page.goto(`${base}/partners/wallet`);
  if (page.url().includes("/partners/register")) {
    console.log("   Registering agency for QA user...");
    await page.locator('input[name="agency_name"]').fill("QA Partners Studio");
    await page.getByRole("button", { name: /register agency workspace/i }).click();
    await page.waitForURL(/\/partners\/dashboard/);
    await page.goto(`${base}/partners/wallet`);
  }

  const walletBody = await page.locator("body").innerText();
  if (!walletBody.includes("₦50") || !walletBody.includes("1 test rec.")) {
    throw new Error("₦50 quick preset button missing from wallet page!");
  }
  const customAmtInput = page.locator('input#custom_amount');
  const minVal = await customAmtInput.getAttribute("min");
  if (minVal !== "50") {
    throw new Error(`Expected custom amount min="50", got ${minVal}`);
  }
  console.log("   ✓ ₦50 minimum preset and custom input verified on wallet page");

  console.log("=== ALL TARGETED TESTS PASSED SUCCESSFULLY! ===");
  await browser.close();
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
