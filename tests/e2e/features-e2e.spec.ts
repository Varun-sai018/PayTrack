import { expect, test, type Page } from "@playwright/test";

const GATEWAY_URL = process.env.PAYTRACK_GATEWAY_URL || "http://localhost:8089";

function makeTestUser(tag: string) {
  const ts = Date.now() + Math.floor(Math.random() * 1000);
  const suffix = String(ts).slice(-9);
  return {
    fullName: `QA ${tag} ${suffix.slice(-4)}`,
    email: `qa.${tag.toLowerCase()}.${ts}@paytrack.local`,
    phone: `6${suffix}`,
    password: "FeatureTest@2026",
  };
}

async function registerUserViaUi(page: Page, user: ReturnType<typeof makeTestUser>) {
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
  await page.waitForURL(/\/dashboard/);

  const token = await page.evaluate(() => localStorage.getItem("paytrack_token") || "");
  expect(token).toBeTruthy();

  return {
    upiId: String(regJson.data.upiId),
    userId: String(regJson.data.userId),
    token,
  };
}

async function signOutViaUi(page: Page) {
  const accountBtn = page.getByRole("button", { name: "Account menu" });
  await accountBtn.waitFor({ state: "visible" });
  await accountBtn.click();
  await Promise.all([
    page.waitForResponse((res) => res.url().includes("/api/auth/logout")),
    page.getByRole("menuitem", { name: "Sign out" }).click(),
  ]);
  await page.waitForURL(/\/login/);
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
  await page.waitForURL(/\/dashboard/);
}

test.describe("Milestones 1-4: MPIN, Bills, Splits, Budgets, Rules & Notifications", () => {
  test("End-to-end verification of Wallet MPIN, Bill Pay UI, Split Bills, Monthly Budgets (80%/100%), Rules & Notification Bell", async ({
    browser,
    request,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const errorsA: string[] = [];
    const errorsB: string[] = [];
    pageA.on("pageerror", (e) => errorsA.push(e.message));
    pageB.on("pageerror", (e) => errorsB.push(e.message));
    pageA.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("401") && !msg.text().includes("403")) {
        errorsA.push(msg.text());
      }
    });
    pageB.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("401") && !msg.text().includes("403")) {
        errorsB.push(msg.text());
      }
    });

    const userA = makeTestUser("Alpha");
    const userB = makeTestUser("Beta");
    let infoA = { upiId: "", userId: "", token: "" };
    let infoB = { upiId: "", userId: "", token: "" };

    try {
      // 1. Register User A & User B
      infoA = await registerUserViaUi(pageA, userA);
      infoB = await registerUserViaUi(pageB, userB);

      // 2. Notification Bell receives Welcome notification from RabbitMQ
      const bellA = pageA.getByRole("button", { name: /notifications/i });
      await expect(async () => {
        await pageA.reload({ waitUntil: "networkidle" });
        await expect(bellA).toHaveAttribute("aria-label", /unread/i);
      }).toPass({ timeout: 20_000 });

      // 3. Before MPIN is set: Pay Bills modal shows "Wallet MPIN not configured" + Set MPIN link
      await pageA.goto("/transactions", { waitUntil: "networkidle" });
      await pageA.getByRole("button", { name: "Pay bills" }).click();
      const preMpinBillDialog = pageA.getByRole("dialog");
      await expect(preMpinBillDialog.getByText(/Wallet MPIN is not set yet/i)).toBeVisible();
      await preMpinBillDialog.getByRole("link", { name: /Set MPIN/i }).click();
      await pageA.waitForURL(/\/settings/);

      // 4. Configure Wallet MPIN in Settings -> Security + verify validation & DB persistence
      await pageA.getByRole("tab", { name: "Security" }).click();
      await expect(pageA.getByText("Not set")).toBeVisible();

      // Negative API check: 5-digit PIN rejected with 400
      const badLenMpinRes = await request.put(`${GATEWAY_URL}/api/auth/mpin`, {
        headers: { Authorization: `Bearer ${infoA.token}` },
        data: { currentPassword: userA.password, mpin: "12345" },
      });
      expect(badLenMpinRes.status()).toBe(400);

      // Wrong password via UI rejected with 401
      await pageA.getByLabel("Account Password").fill("WrongPassword!9");
      await pageA.getByLabel("Wallet MPIN (4 or 6 digits)").fill("2580");
      await pageA.getByLabel("Confirm Wallet MPIN").fill("2580");
      const [badPwMpinRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/auth/mpin") && res.request().method() === "PUT"),
        pageA.getByRole("button", { name: "Set Wallet MPIN" }).click(),
      ]);
      expect(badPwMpinRes.status()).toBe(401);

      // Valid MPIN setup persists across reload
      await pageA.getByLabel("Account Password").fill(userA.password);
      const [goodMpinRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/auth/mpin") && res.request().method() === "PUT"),
        pageA.getByRole("button", { name: "Set Wallet MPIN" }).click(),
      ]);
      expect(goodMpinRes.status()).toBe(200);
      await expect(pageA.getByText("Wallet MPIN updated.")).toBeVisible();
      await expect(pageA.getByText("Configured")).toBeVisible();

      await pageA.reload({ waitUntil: "networkidle" });
      await pageA.getByRole("tab", { name: "Security" }).click();
      await expect(pageA.getByText("Configured")).toBeVisible();

      // 5. Bill Payment UI: category switching + provider selection + clean pre-KYC rejection
      await pageA.goto("/transactions", { waitUntil: "networkidle" });
      await pageA.getByRole("button", { name: "Pay bills" }).click();
      const billDialog = pageA.getByRole("dialog");
      await billDialog.getByRole("radio", { name: "DTH" }).click();
      await expect(billDialog.getByRole("button", { name: "Tata Play" })).toBeVisible();
      await billDialog.getByRole("radio", { name: "Broadband" }).click();
      await expect(billDialog.getByRole("button", { name: "JioFiber" })).toBeVisible();
      await billDialog.getByRole("radio", { name: "Electricity" }).click();
      await billDialog.getByRole("button", { name: "Tata Power" }).click();
      await billDialog.getByLabel("Consumer / Account Number").fill("TPWR982341");
      await billDialog.getByLabel("Amount (₹)").fill("499");
      await billDialog.getByLabel("Wallet MPIN").fill("2580");
      const [billRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/transactions/bills/pay") && res.request().method() === "POST"),
        billDialog.locator('button[type="submit"]').click(),
      ]);
      expect(billRes.status()).toBe(403);
      const billBody = await billRes.json();
      expect(billBody.errorCode).toBe("KYC_NOT_APPROVED");
      await expect(billDialog.getByText(/KYC/i)).toBeVisible();
      await pageA.keyboard.press("Escape");
      await expect(billDialog).toBeHidden();

      // 6. Monthly Budgets (80% WARNING & 100% EXCEEDED) + Notification Alert + Custom Rules UI
      await pageA.goto("/expenses", { waitUntil: "networkidle" });
      await pageA.getByRole("button", { name: /Set budget/i }).click();
      const budgetDialog = pageA.getByRole("dialog");
      await budgetDialog.locator("#budget-category").selectOption("FOOD");
      await budgetDialog.getByLabel("Monthly Limit (₹)").fill("1000");
      const [saveBudgetRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/expenses/budgets") && res.request().method() === "PUT"),
        budgetDialog.getByRole("button", { name: "Save Budget" }).click(),
      ]);
      expect(saveBudgetRes.status()).toBe(200);
      await expect(pageA.getByText("Monthly Category Budgets")).toBeVisible();

      // Log FOOD ₹850 -> hits 85% (WARNING)
      await pageA.getByRole("button", { name: "Log expense" }).first().click();
      let expDlg = pageA.getByRole("dialog");
      await expDlg.locator("#expense-category").selectOption("FOOD");
      await expDlg.getByLabel("Amount (₹)").fill("850");
      await expDlg.getByLabel("Description").fill("Team Lunch Bistro");
      await Promise.all([
        pageA.waitForResponse((res) => res.url().endsWith("/api/expenses") && res.request().method() === "POST"),
        expDlg.getByRole("button", { name: "Save Expense" }).click(),
      ]);
      await expect(pageA.getByText(/85(?:\.0)?%/)).toBeVisible();

      // Log FOOD ₹250 -> hits 110% (EXCEEDED)
      await pageA.getByRole("button", { name: "Log expense" }).first().click();
      expDlg = pageA.getByRole("dialog");
      await expDlg.locator("#expense-category").selectOption("FOOD");
      await expDlg.getByLabel("Amount (₹)").fill("250");
      await expDlg.getByLabel("Description").fill("Evening Coffee");
      await Promise.all([
        pageA.waitForResponse((res) => res.url().endsWith("/api/expenses") && res.request().method() === "POST"),
        expDlg.getByRole("button", { name: "Save Expense" }).click(),
      ]);
      await expect(pageA.getByText(/110(?:\.0)?%/)).toBeVisible();

      // Dashboard also shows budget progress card
      await pageA.goto("/dashboard", { waitUntil: "networkidle" });
      await expect(pageA.getByText(/Monthly Category Budgets|Monthly Budgets/i)).toBeVisible();
      await expect(pageA.getByText(/Exceeded/i)).toBeVisible();

      // Back to /expenses: Custom Auto-Categorization Rules CRUD
      await pageA.goto("/expenses", { waitUntil: "networkidle" });
      await pageA.getByRole("button", { name: /Rules/i }).click();
      const rulesDlg = pageA.getByRole("dialog");
      await rulesDlg.getByLabel("Note Keyword").fill("specialcafe");
      await rulesDlg.locator("#rule-category").selectOption("EDUCATION");
      const [createRuleRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().endsWith("/api/expenses/rules") && res.request().method() === "POST"),
        rulesDlg.getByRole("button", { name: "Add Rule" }).click(),
      ]);
      expect(createRuleRes.status()).toBe(200);
      await expect(rulesDlg.getByText(/specialcafe/i)).toBeVisible();

      // Reload & confirm rule persistence, then delete rule
      await pageA.reload({ waitUntil: "networkidle" });
      await pageA.getByRole("button", { name: /Rules/i }).click();
      const rulesDlg2 = pageA.getByRole("dialog");
      await expect(rulesDlg2.getByText(/specialcafe/i)).toBeVisible();
      const [delRuleRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/expenses/rules/") && res.request().method() === "DELETE"),
        rulesDlg2.getByRole("button", { name: /Delete rule specialcafe/i }).click(),
      ]);
      expect(delRuleRes.status()).toBe(200);
      await expect(rulesDlg2.getByText(/specialcafe/i)).toBeHidden();
      await pageA.keyboard.press("Escape");

      // 7. Split Bills across User A -> User B + RabbitMQ Notification + Decline Flow
      for (const split of [
        { title: "Team Dinner", total: "900" },
        { title: "Cab Ride", total: "200" },
      ]) {
        await pageA.getByRole("button", { name: /Split bill/i }).click();
        const splitDlg = pageA.getByRole("dialog");
        await splitDlg.getByLabel("Title").fill(split.title);
        await splitDlg.getByLabel("Total Amount (₹)").fill(split.total);
        await splitDlg.getByLabel("UPI ID").fill(infoB.upiId);
        const [createSplitRes] = await Promise.all([
          pageA.waitForResponse((res) => res.url().endsWith("/api/expenses/splits") && res.request().method() === "POST"),
          splitDlg.getByRole("button", { name: "Create Split" }).click(),
        ]);
        expect(createSplitRes.status()).toBe(200);
        await expect(splitDlg).toBeHidden({ timeout: 5000 });
      }
      await expect(pageA.getByText("Team Dinner")).toBeVisible();
      await expect(pageA.getByText("Cab Ride")).toBeVisible();

      // User B sees Split Notification in Bell & owes shares on /expenses
      const bellB = pageB.getByRole("button", { name: /notifications/i });
      await expect(async () => {
        await pageB.reload({ waitUntil: "networkidle" });
        await bellB.click();
        await expect(pageB.getByText(/Team Dinner/i).first()).toBeVisible();
      }).toPass({ timeout: 20_000 });
      await pageB.keyboard.press("Escape");

      await pageB.goto("/expenses", { waitUntil: "networkidle" });
      await expect(pageB.getByText("Team Dinner")).toBeVisible();
      await expect(pageB.getByText("Cab Ride")).toBeVisible();

      // User B declines "Cab Ride"
      const cabCard = pageB.locator("div", { hasText: "Cab Ride" }).filter({ has: pageB.getByRole("button", { name: "Decline" }) }).last();
      const [declineRes] = await Promise.all([
        pageB.waitForResponse((res) => res.url().includes("/decline") && res.request().method() === "POST"),
        cabCard.getByRole("button", { name: "Decline" }).click(),
      ]);
      expect(declineRes.status()).toBe(200);

      // User B opens "Pay share" modal on "Team Dinner" to verify UPI pre-fill + MPIN requirement
      const dinnerCard = pageB.locator("div", { hasText: "Team Dinner" }).filter({ has: pageB.getByRole("button", { name: /Pay share/i }) }).last();
      await dinnerCard.getByRole("button", { name: /Pay share/i }).click();
      const settleDlg = pageB.getByRole("dialog");
      await expect(settleDlg.getByRole("heading", { name: "Pay Split Share" })).toBeVisible();
      await expect(settleDlg.getByText(infoA.upiId)).toBeVisible();
      await expect(settleDlg.getByText(/₹450\.00/).first()).toBeVisible();
      await pageB.keyboard.press("Escape");

      // User A sees Cab Ride declined & receives notifications (Welcome, Budget Warning/Exceeded, Split Declined)
      await pageA.reload({ waitUntil: "networkidle" });
      await expect(pageA.getByText("DECLINED").first()).toBeVisible();

      await pageA.screenshot({ path: "test-results/features-expenses-full.png", fullPage: true });

      // 8. Notification Bell: verify real RabbitMQ events + Mark Read + Mark All Read
      await bellA.click();
      const listA = pageA.getByTestId("notifications-list");
      await expect(listA.getByText(/Welcome to PayTrack/i)).toBeVisible();
      await expect(listA.getByText(/Budget/i).first()).toBeVisible();

      // Click first notification to mark single item read
      const [markOneRes] = await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/read") && res.request().method() === "PUT"),
        listA.locator("button").first().click(),
      ]);
      expect(markOneRes.status()).toBe(200);

      // Mark all remaining notifications read
      const markAllBtn = pageA.getByRole("button", { name: "Mark all read" });
      if (await markAllBtn.isVisible()) {
        const [markAllRes] = await Promise.all([
          pageA.waitForResponse((res) => res.url().includes("/api/notifications/read-all") && res.request().method() === "PUT"),
          markAllBtn.click(),
        ]);
        expect(markAllRes.status()).toBe(200);
      }
      await expect(pageA.getByText("All caught up")).toBeVisible();
      await pageA.screenshot({ path: "test-results/features-notifications-bell.png" });
      await pageA.keyboard.press("Escape");

      // 9. Settings Preferences backed by notification-service DB survive Logout + Re-Login
      await pageA.goto("/settings", { waitUntil: "networkidle" });
      await pageA.getByRole("tab", { name: "Preferences" }).click();
      await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/notifications/preferences") && res.request().method() === "PUT"),
        pageA.getByRole("switch", { name: "Budget Alerts" }).click(),
      ]);
      await Promise.all([
        pageA.waitForResponse((res) => res.url().includes("/api/notifications/preferences") && res.request().method() === "PUT"),
        pageA.getByLabel("Default Currency").selectOption("EUR"),
      ]);

      await signOutViaUi(pageA);
      await signInViaUi(pageA, userA.email, userA.password);
      await pageA.goto("/settings", { waitUntil: "networkidle" });
      await pageA.getByRole("tab", { name: "Preferences" }).click();
      await expect(pageA.getByRole("switch", { name: "Budget Alerts" })).toHaveAttribute("aria-checked", "false");
      await expect(pageA.getByLabel("Default Currency")).toHaveValue("EUR");

      expect(errorsA, `Console/page errors for User A: ${errorsA.join("; ")}`).toEqual([]);
      expect(errorsB, `Console/page errors for User B: ${errorsB.join("; ")}`).toEqual([]);
    } finally {
      if (infoA.token) {
        await request.delete(`${GATEWAY_URL}/api/auth/account`, {
          headers: { Authorization: `Bearer ${infoA.token}` },
        }).catch(() => {});
      }
      if (infoB.token) {
        await request.delete(`${GATEWAY_URL}/api/auth/account`, {
          headers: { Authorization: `Bearer ${infoB.token}` },
        }).catch(() => {});
      }
      await contextA.close();
      await contextB.close();
    }
  });
});
