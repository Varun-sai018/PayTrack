import { expect, test, type Page } from "@playwright/test";

const BASE_URL = process.env.PAYTRACK_BASE_URL || "http://localhost:3000";
const GATEWAY_URL = process.env.PAYTRACK_GATEWAY_URL || "http://localhost:8089";

const ADMIN_EMAIL = process.env.PAYTRACK_ADMIN_EMAIL || "admin@paytrack.com";
const ADMIN_PASSWORD = process.env.PAYTRACK_ADMIN_PASSWORD || "";

const QA_USER_EMAIL = process.env.PAYTRACK_QA_USER_EMAIL || "qa.user.1555@paytrack.local";
const QA_USER_PASSWORD = process.env.PAYTRACK_QA_USER_PASSWORD || "QaUser@2026";
const QA_USER_MPIN = process.env.PAYTRACK_QA_USER_MPIN || "1234";
const RECEIVER_UPI = process.env.PAYTRACK_RECEIVER_UPI || "alice.sharma@paytrack";

function makeUniqueUser(prefix = "reg") {
  const ts = Date.now();
  const suffix = String(ts).slice(-9);
  return {
    fullName: `E2E ${prefix}${suffix.slice(-4)}`,
    email: `${prefix}.${ts}@paytrack.local`,
    phone: `7${suffix}`,
    password: "Playwright@2026",
    newPassword: "Playwright@2026New",
  };
}

function makeExpiredJwt(): string {
  const encode = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: "expired@paytrack.local",
    userId: "expired-user-id",
    role: "ROLE_CUSTOMER",
    kycStatus: "APPROVED",
    exp: Math.floor(Date.now() / 1000) - 3600,
  });
  return `${header}.${payload}.invalidsignature`;
}

async function signInViaUi(page: Page, email: string, password: string) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  const [loginRes] = await Promise.all([
    page.waitForResponse((res) => res.url().includes("/api/auth/login") && res.request().method() === "POST"),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
  expect(loginRes.status()).toBe(200);
  await page.waitForURL(/\/dashboard|\/admin/);
  await page
    .getByRole("button", { name: "Account menu" })
    .or(page.getByTitle("Sign Out"))
    .waitFor({ state: "visible" });
}

async function signOutViaUi(page: Page) {
  const consoleErrors: string[] = [];
  const stray401s: string[] = [];
  const onConsole = (msg: { type(): string; text(): string }) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  };
  const onResponse = (res: { status(): number; url(): string }) => {
    if (res.status() === 401) stray401s.push(`${res.status()} ${res.url()}`);
  };
  page.on("console", onConsole);
  page.on("response", onResponse);

  const accountBtn = page.getByRole("button", { name: "Account menu" });
  const adminSignOut = page.getByTitle("Sign Out");
  await accountBtn.or(adminSignOut).waitFor({ state: "visible" });
  if (await accountBtn.isVisible()) {
    await accountBtn.click();
    await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/logout")),
      page.getByRole("menuitem", { name: "Sign out" }).click(),
    ]);
  } else {
    // AdminShell sidebar sign out button
    await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/logout")),
      adminSignOut.click(),
    ]);
  }
  await page.waitForURL(/\/login/);
  page.off("console", onConsole);
  page.off("response", onResponse);

  expect(consoleErrors, `Unexpected console errors during logout: ${consoleErrors.join("; ")}`).toEqual([]);
  expect(stray401s, `Unexpected 401 responses during logout: ${stray401s.join("; ")}`).toEqual([]);
}

test.describe("Area 2: User Regression Suite", () => {
  test("UPI consistency, Settings persistence, Forgot Password, and Auth edge cases", async ({ page }) => {
    const user = makeUniqueUser("e2e");

    // 1. Register user and verify backend-assigned UPI ID on Dashboard and Wallet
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
    const backendUpiId: string = regJson.data.upiId;
    expect(backendUpiId).toBeTruthy();
    expect(backendUpiId).not.toBe(`${user.phone}@paytrack`);

    await page.waitForURL(/\/dashboard/);
    await expect(page.getByRole("button", { name: `Copy UPI ID ${backendUpiId}` })).toBeVisible();

    await page.goto("/wallet", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: `Copy UPI ID ${backendUpiId}` })).toBeVisible();

    // 2. Settings persistence: Profile + Preferences + Password change
    await page.goto("/settings", { waitUntil: "networkidle" });
    const updatedName = `${user.fullName} Updated`;
    await page.getByLabel("Full Name").fill(updatedName);
    const [profileRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/profile") && res.request().method() === "PUT"),
      page.getByRole("button", { name: "Save Changes" }).click(),
    ]);
    expect(profileRes.status()).toBe(200);

    // Preferences persistence (now synced with notification-service DB)
    await page.getByRole("tab", { name: "Preferences" }).click();
    const txnSwitch = page.getByRole("switch", { name: "Transaction Alerts" });
    await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/notifications/preferences") && res.request().method() === "PUT"),
      txnSwitch.click(),
    ]);
    await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/notifications/preferences") && res.request().method() === "PUT"),
      page.getByLabel("Default Currency").selectOption("USD"),
    ]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByLabel("Full Name")).toHaveValue(updatedName);
    await page.getByRole("tab", { name: "Preferences" }).click();
    await expect(page.getByRole("switch", { name: "Transaction Alerts" })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByLabel("Default Currency")).toHaveValue("USD");

    // Password change (wrong password 401 keeps session alive -> retry with right password 200)
    await page.getByRole("tab", { name: "Security" }).click();
    await page.getByLabel("Current Password").fill("WrongCurrent1");
    await page.getByLabel("New Password", { exact: true }).fill(user.newPassword);
    await page.getByLabel("Confirm New Password").fill(user.newPassword);
    const [badPwRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/password") && res.request().method() === "PUT"),
      page.getByRole("button", { name: "Update Password" }).click(),
    ]);
    expect(badPwRes.status()).toBe(401);

    await page.getByLabel("Current Password").fill(user.password);
    const [goodPwRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/password") && res.request().method() === "PUT"),
      page.getByRole("button", { name: "Update Password" }).click(),
    ]);
    expect(goodPwRes.status()).toBe(200);
    await expect(page.getByText("Password updated.")).toBeVisible();

    // 3. Clean logout with zero 401/console errors + login with new password
    await signOutViaUi(page);
    await signInViaUi(page, user.email, user.newPassword);
    await signOutViaUi(page);

    // 4. Forgot password link & real POST /api/auth/forgot-password
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await page.waitForURL(/\/forgot-password/);
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await page.getByLabel("Email").fill(user.email);
    const [forgotRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/forgot-password") && res.request().method() === "POST"),
      page.getByRole("button", { name: "Send link" }).click(),
    ]);
    expect(forgotRes.status()).toBe(200);
    await expect(page.getByText(/If an account exists for/i)).toBeVisible();

    // 5. Expired JWT edge case: inject expired token -> visit "/" -> clean redirect to /login without Error Boundary
    await page.evaluate(
      ({ token, email }) => {
        localStorage.setItem("paytrack_token", token);
        localStorage.setItem("paytrack_refresh_token", "expired-refresh");
        localStorage.setItem(
          "paytrack_user",
          JSON.stringify({ userId: "expired-user-id", email, fullName: "Expired User", role: "ROLE_CUSTOMER", kycStatus: "APPROVED" })
        );
      },
      { token: makeExpiredJwt(), email: user.email }
    );

    await page.goto("/");
    await page.waitForURL(/\/login/);
    await expect(page.getByText("This page didn't load")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
});

test.describe("Area 3 & 4: Admin Portal + Post-KYC User & RabbitMQ E2E", () => {
  test.skip(!ADMIN_PASSWORD, "Set PAYTRACK_ADMIN_PASSWORD env var (or reset admin@paytrack.com via SQL seed) to run Admin & Post-KYC tests");

  test("Admin overview, health ping, KYC approval, user suspend/activate, transaction audit, and Post-KYC user + RabbitMQ flows", async ({
    page,
    request,
  }) => {
    // Prepare a disposable user for safe Suspend/Activate governance test
    const govUser = makeUniqueUser("gov");
    const govReg = await request.post(`${GATEWAY_URL}/api/auth/register`, {
      data: { fullName: govUser.fullName, email: govUser.email, phone: govUser.phone, password: govUser.password },
    });
    expect(govReg.status()).toBe(200);

    // 1. Admin sign-in & System Overview / Health check
    await signInViaUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto("/admin", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Platform Operations & Metrics" })).toBeVisible();
    await expect(page.getByText("Total Platform Volume")).toBeVisible();

    await page.getByRole("button", { name: /Services Health/i }).click();
    await expect(page.getByText("Microservices Live Health Diagnostics")).toBeVisible();
    await page.getByRole("button", { name: /Ping Now/i }).click();
    await expect(page.getByText("Auth Service")).toBeVisible();
    await expect(page.getByText("Wallet Service")).toBeVisible();
    await expect(page.getByText("Transaction Service")).toBeVisible();
    await expect(page.getByText("Expense Service")).toBeVisible();

    // 2. Approve KYC for qa.user.1555@paytrack.local in KYC Queue (or verify if already APPROVED)
    const [usersRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/admin/users") && res.status() === 200),
      page.getByRole("button", { name: /Sync Live Data/i }).click(),
    ]);
    const usersJson = await usersRes.json();
    const qaUser = (usersJson.data || []).find((u: { email: string }) => u.email === QA_USER_EMAIL);
    expect(qaUser, `Expected ${QA_USER_EMAIL} to exist`).toBeTruthy();

    await page.getByRole("button", { name: /KYC Queue/i }).click();
    await expect(page.getByText("KYC Document Verification Queue")).toBeVisible();
    await page.getByRole("button", { name: "PENDING", exact: true }).click();
    const pendingKycRow = page.locator("tr", { hasText: qaUser.userId });
    if (await pendingKycRow.isVisible().catch(() => false)) {
      const [reviewRes] = await Promise.all([
        page.waitForResponse((res) => res.url().includes("/api/auth/admin/kyc/") && res.url().includes("/review")),
        pendingKycRow.getByRole("button", { name: "Approve" }).click(),
      ]);
      expect(reviewRes.status()).toBe(200);
    }

    // 3. User Governance: Suspend & Re-Activate disposable user (verify no 500 + badge toggle)
    await page.getByRole("button", { name: /User Governance/i }).click();
    await page.getByPlaceholder("Search name, email, phone...").fill(govUser.email);
    const govRow = page.locator("tr", { hasText: govUser.email });
    await expect(govRow).toBeVisible();

    const [suspendRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/status?status=SUSPENDED")),
      govRow.getByRole("button", { name: "Suspend" }).click(),
    ]);
    expect(suspendRes.status()).toBe(200);
    await expect(govRow.getByText("SUSPENDED")).toBeVisible();
    await expect(govRow.getByRole("button", { name: "Activate" })).toBeVisible();

    const [activateRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/status?status=ACTIVE")),
      govRow.getByRole("button", { name: "Activate" }).click(),
    ]);
    expect(activateRes.status()).toBe(200);
    await expect(govRow.getByText("ACTIVE")).toBeVisible();

    // Verify re-activated user can log in again, then deactivate to keep DB clean
    const govLogin = await request.post(`${GATEWAY_URL}/api/auth/login`, {
      data: { email: govUser.email, password: govUser.password },
    });
    expect(govLogin.status()).toBe(200);
    const govToken = (await govLogin.json()).data.accessToken;
    await request.delete(`${GATEWAY_URL}/api/auth/account`, {
      headers: { Authorization: `Bearer ${govToken}` },
    });

    await signOutViaUi(page);

    // 4. Area 4: Post-KYC User & RabbitMQ Flows as qa.user.1555@paytrack.local
    await signInViaUi(page, QA_USER_EMAIL, QA_USER_PASSWORD);

    // 4a. Top up ₹500 and confirm dialog auto-closes cleanly
    await page.goto("/wallet", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add money" }).click();
    const topupDialog = page.getByRole("dialog");
    await topupDialog.getByRole("button", { name: "₹500" }).click();
    const [verifyRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/wallets/topup/verify")),
      topupDialog.getByRole("button", { name: "Add money" }).click(),
    ]);
    expect(verifyRes.status()).toBe(200);
    await expect(topupDialog.getByText(/Successfully added ₹500\.00/i)).toBeVisible();
    await expect(topupDialog).toBeHidden({ timeout: 5000 });

    // Ensure Wallet MPIN is configured before P2P & Recharge (strict MPIN enforcement)
    await page.goto("/settings", { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Security" }).click();
    await page.getByLabel("Account Password").fill(QA_USER_PASSWORD);
    await page.getByLabel("Wallet MPIN (4 or 6 digits)").fill(QA_USER_MPIN);
    await page.getByLabel("Confirm Wallet MPIN").fill(QA_USER_MPIN);
    const [mpinRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/auth/mpin") && res.request().method() === "PUT"),
      page.getByRole("button", { name: /Wallet MPIN/i }).click(),
    ]);
    expect(mpinRes.status()).toBe(200);

    // 4b. P2P transfer ₹50 to alice.sharma@paytrack
    await page.goto("/transactions", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Send money" }).click();
    const transferDialog = page.getByRole("dialog");
    await transferDialog.getByLabel("To UPI ID").fill(RECEIVER_UPI);
    await transferDialog.getByLabel("To UPI ID").blur();
    await expect(transferDialog.getByText(/Paying .* ✓/)).toBeVisible();
    await transferDialog.getByLabel("Amount (₹)").fill("50");
    await transferDialog.getByLabel("Note (optional)").fill("E2E P2P Lunch");
    await transferDialog.getByLabel("Category").selectOption("FOOD");
    await transferDialog.getByLabel("Wallet MPIN").fill(QA_USER_MPIN);
    const [transferRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/transactions/transfer")),
      transferDialog.getByRole("button", { name: "Pay now" }).click(),
    ]);
    expect(transferRes.status()).toBe(201);
    const transferJson = await transferRes.json();
    const p2pTxnRef: string = transferJson.data.txnRef;
    expect(p2pTxnRef).toBeTruthy();
    await expect(transferDialog).toBeHidden({ timeout: 5000 });

    // 4c. Mobile Recharge ₹199 (9876543210, JIO)
    await page.getByRole("button", { name: "Recharge" }).click();
    const rechargeDialog = page.getByRole("dialog");
    await rechargeDialog.getByLabel("Mobile number").fill("9876543210");
    await rechargeDialog.getByRole("radio", { name: "JIO" }).click();
    await rechargeDialog.getByLabel("Amount (₹)").fill("199");
    await rechargeDialog.getByLabel("Wallet MPIN").fill(QA_USER_MPIN);
    const [rechargeRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/transactions/recharge")),
      rechargeDialog.getByRole("button", { name: "Recharge" }).click(),
    ]);
    expect(rechargeRes.status()).toBe(201);
    const rechargeJson = await rechargeRes.json();
    expect(rechargeJson.data.status).toBe("COMPLETED");
    await expect(rechargeDialog).toBeHidden({ timeout: 5000 });

    // 4d. Verify RabbitMQ auto-created expenses on /expenses + recategorize + F5 persistence
    await page.goto("/expenses", { waitUntil: "networkidle" });
    await expect(async () => {
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect(page.getByText(p2pTxnRef)).toBeVisible();
    }).toPass({ timeout: 15_000 });

    const paymentRow = page.locator("tr", { hasText: p2pTxnRef });
    await paymentRow.getByRole("button", { name: /Change category/i }).click();
    const catDialog = page.getByRole("dialog");
    await catDialog.getByLabel("New category").selectOption("SHOPPING");
    const [recatRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes(`/api/expenses/txn/${p2pTxnRef}/category`)),
      catDialog.getByRole("button", { name: "Update" }).click(),
    ]);
    expect(recatRes.status()).toBe(200);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("tr", { hasText: p2pTxnRef })).toContainText("Shopping");
    await signOutViaUi(page);

    // 5. Re-check Admin All Transactions Audit for senderUpiId + Type/Status filters
    await signInViaUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto("/admin", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /All Transactions/i }).click();
    await page.getByPlaceholder("Search txn ref, UPI...").fill(p2pTxnRef);
    const auditRow = page.locator("tr", { hasText: p2pTxnRef });
    await expect(auditRow).toBeVisible();
    await expect(auditRow.locator("td").nth(2)).not.toHaveText("Wallet");
    await expect(auditRow.locator("td").nth(2)).toContainText("@paytrack");
    await expect(auditRow).toContainText("COMPLETED");

    // Verify Type & Status filters match backend values
    const selects = page.locator("select");
    await selects.nth(0).selectOption("P2P");
    await selects.nth(1).selectOption("COMPLETED");
    await expect(auditRow).toBeVisible();

    await signOutViaUi(page);
  });
});
