import { expect, test } from "@playwright/test";

const GATEWAY_URL = process.env.PAYTRACK_GATEWAY_URL || "http://localhost:8089";

function makeUser() {
  const ts = Date.now();
  const suffix = String(ts).slice(-9);
  return {
    fullName: `QR Analytics ${suffix.slice(-4)}`,
    email: `qa.qw.${ts}@paytrack.local`,
    phone: `8${suffix}`,
    password: "QuickWin@2026",
  };
}

test.describe("Quick Wins: My QR, Pay QR, and Expense Analytics", () => {
  test("My QR dialog, Pay QR validation & lookup, Wallet/Payments QR actions, and Expense Donut + Trend charts", async ({
    page,
    request,
  }) => {
    const user = makeUser();
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Register user via UI
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.getByLabel("Full Name").fill(user.fullName);
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Mobile Number").fill(user.phone);
    await page.getByLabel("Password", { exact: true }).fill(user.password);
    await page.getByLabel("Confirm Password").fill(user.password);

    const [regRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/register") && res.request().method() === "POST"),
      page.getByRole("button", { name: "Create account" }).click(),
    ]);
    expect(regRes.status()).toBe(200);
    const regJson = await regRes.json();
    const myUpi: string = regJson.data.upiId;
    expect(myUpi).toContain("@paytrack");

    await page.waitForURL(/\/dashboard/);

    // Grab JWT from localStorage for API verification
    const token = await page.evaluate(() => localStorage.getItem("paytrack_token") || "");
    expect(token).toBeTruthy();

    // 2. Dashboard -> Open "My QR" modal and test open-amount + fixed-amount QR generation
    const [openQrRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/transactions/qr/generate") && res.request().method() === "POST"),
      page.getByRole("button", { name: "My QR" }).click(),
    ]);
    expect(openQrRes.status()).toBe(200);
    const openQrJson = await openQrRes.json();
    expect(openQrJson.data.qrPayload).toContain(`upi://pay?pa=${myUpi}`);
    expect(openQrJson.data.qrPayload).toContain("cu=INR");

    const myQrDialog = page.getByRole("dialog");
    await expect(myQrDialog.getByRole("heading", { name: "My PayTrack QR" })).toBeVisible();
    const qrSvg = myQrDialog.getByRole("img", { name: `QR code for ${myUpi}` });
    await expect(qrSvg).toBeVisible();
    const qrBox = await qrSvg.boundingBox();
    expect(qrBox && qrBox.width).toBeGreaterThanOrEqual(150);

    // Set fixed amount ₹250
    await myQrDialog.getByLabel("Fixed amount (optional, ₹)").fill("250");
    const [fixedQrRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/transactions/qr/generate") && res.request().method() === "POST"),
      myQrDialog.getByRole("button", { name: "Set amount" }).click(),
    ]);
    expect(fixedQrRes.status()).toBe(200);
    const fixedQrJson = await fixedQrRes.json();
    const fixedPayload: string = fixedQrJson.data.qrPayload;
    expect(fixedPayload).toContain("am=250.00");
    await expect(myQrDialog.getByText("Fixed request: ₹250.00")).toBeVisible();

    // Screenshot My QR dialog for visual check
    await page.screenshot({ path: "test-results/quick-wins-my-qr.png" });

    // Clear back to open-amount QR
    const [clearQrRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/transactions/qr/generate") && res.request().method() === "POST"),
      myQrDialog.getByRole("button", { name: "Clear" }).click(),
    ]);
    expect(clearQrRes.status()).toBe(200);
    const clearQrJson = await clearQrRes.json();
    expect(clearQrJson.data.qrPayload).not.toContain("am=");

    await page.keyboard.press("Escape");
    await expect(myQrDialog).toBeHidden();

    // 3. Backend API negative/validation checks for fixed QrPayRequest + QrGenerateRequest
    const negGenerate = await request.post(`${GATEWAY_URL}/api/transactions/qr/generate`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { amount: -10 },
    });
    expect(negGenerate.status()).toBe(400);

    // Pre-KYC user calling valid fixed QR payload must NOT fail Bean Validation ("Invalid QR payload format") -> hits 403 KYC_NOT_APPROVED
    const preKycQrPay = await request.post(`${GATEWAY_URL}/api/transactions/qr/pay`, {
      headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": crypto.randomUUID() },
      data: { qrPayload: fixedPayload },
    });
    expect(preKycQrPay.status()).toBe(403);
    const preKycBody = await preKycQrPay.json();
    expect(preKycBody.errorCode).toBe("KYC_NOT_APPROVED");

    // 4. Wallet & Payments -> Open "Pay via QR" modal and test payload parsing + amount lock
    await page.goto("/wallet", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "My QR" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay QR" })).toBeVisible();

    await page.goto("/transactions", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Pay via QR" }).click();
    const payQrDialog = page.getByRole("dialog");
    await expect(payQrDialog.getByRole("heading", { name: "Pay via UPI QR" })).toBeVisible();

    const sampleQr = `upi://pay?pa=${myUpi}&pn=${user.fullName}&am=250.00&cu=INR`;
    const [lookupRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/users/lookup")),
      payQrDialog.getByLabel("QR Payload").fill(sampleQr),
    ]);
    expect(lookupRes.status()).toBe(200);
    await expect(payQrDialog.getByText(`${myUpi}`)).toBeVisible();
    const amtInput = payQrDialog.getByLabel("Amount (₹)");
    await expect(amtInput).toHaveValue("250.00");
    await expect(amtInput).toHaveAttribute("readonly", "");
    await expect(payQrDialog.getByText("Fixed by the QR code")).toBeVisible();
    await page.screenshot({ path: "test-results/quick-wins-pay-qr.png" });
    await page.keyboard.press("Escape");

    // 5. Expenses Analytics Dashboard: log expenses -> verify /summary, /summary/monthly, /summary/trend + Recharts charts
    await page.goto("/expenses", { waitUntil: "networkidle" });

    // Log 2 expenses so Donut + Trend charts both have non-zero real backend data
    for (const exp of [
      { category: "FOOD", amount: "450", description: "Team Lunch" },
      { category: "TRANSPORT", amount: "150", description: "Metro Pass" },
    ]) {
      await page.getByRole("button", { name: "Log expense" }).first().click();
      const dlg = page.getByRole("dialog");
      await dlg.locator("#expense-category").selectOption(exp.category);
      await dlg.getByLabel("Amount (₹)").fill(exp.amount);
      await dlg.getByLabel("Description").fill(exp.description);
      const [createRes, , monthlyRes, trendRes] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/api/expenses") && res.request().method() === "POST"),
        page.waitForResponse((res) => res.url().endsWith("/api/expenses/summary") && res.request().method() === "GET"),
        page.waitForResponse((res) => res.url().includes("/api/expenses/summary/monthly") && res.request().method() === "GET"),
        page.waitForResponse((res) => res.url().includes("/api/expenses/summary/trend") && res.request().method() === "GET"),
        dlg.getByRole("button", { name: "Save Expense" }).click(),
      ]);
      expect(createRes.status()).toBe(200);
      expect(monthlyRes.status()).toBe(200);
      expect(trendRes.status()).toBe(200);
    }

    await expect(page.getByText("Total spent")).toBeVisible();
    await expect(page.getByText("₹600.00").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Category breakdown" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Monthly trend" })).toBeVisible();
    await expect(page.getByLabel("Analytics month")).toBeVisible();
    await expect(page.getByText("75.0%")).toBeVisible();
    await expect(page.getByText("25.0%")).toBeVisible();

    // Verify Recharts Pie & Bar SVGs mounted cleanly with positive dimensions
    const chartSvgs = page.locator(".recharts-surface");
    await expect(chartSvgs).toHaveCount(2);
    const pieBox = await chartSvgs.nth(0).boundingBox();
    const barBox = await chartSvgs.nth(1).boundingBox();
    expect(pieBox && pieBox.width).toBeGreaterThan(100);
    expect(barBox && barBox.width).toBeGreaterThan(150);

    // Screenshot /expenses with live Recharts Donut + Trend charts
    await page.screenshot({ path: "test-results/quick-wins-expenses-charts.png", fullPage: true });

    // Clean up test account
    await request.delete(`${GATEWAY_URL}/api/auth/account`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(consoleErrors, `Unexpected browser console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });
});
