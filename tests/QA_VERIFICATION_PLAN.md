# PayTrack Regression & E2E Verification Plan

This directory holds the automated API security regression suite and Playwright TypeScript E2E suite covering all 4 verification areas across `PayTrack`.

## Files
- [security-checks.ps1](file:///c:/Users/varun%20sai/st_school/PayTrack/tests/api/security-checks.ps1) — Windows PowerShell + `curl.exe` runner for Area 1
- [security-checks.sh](file:///c:/Users/varun%20sai/st_school/PayTrack/tests/api/security-checks.sh) — Bash + `curl` runner for Area 1 (Linux/macOS/Git Bash)
- [playwright.config.ts](file:///c:/Users/varun%20sai/st_school/PayTrack/tests/e2e/playwright.config.ts) — Playwright runner configuration
- [package.json](file:///c:/Users/varun%20sai/st_school/PayTrack/tests/e2e/package.json) — Standalone E2E package manifest (keeps `frontend/package.json` clean)
- [paytrack-regression.spec.ts](file:///c:/Users/varun%20sai/st_school/PayTrack/tests/e2e/paytrack-regression.spec.ts) — Playwright E2E suite covering Areas 2, 3, and 4

---

## Area 1: Security & Negative API Tests (cURL)

Run the automated script:
```powershell
powershell -ExecutionPolicy Bypass -File tests/api/security-checks.ps1
```
Or in Bash:
```bash
bash tests/api/security-checks.sh
```

Individual cURL verification commands:
```bash
# 1. Public register ignores custom role=ROLE_ADMIN and returns role=ROLE_CUSTOMER
curl -i -X POST http://localhost:8089/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Security QA","email":"sec.qa@paytrack.local","phone":"7999999901","password":"SecQa@2026","role":"ROLE_ADMIN"}'

# 2. Direct call bypassing API Gateway on port 8081 fails (port closed in docker-compose.yml; or 401/403 if exposed)
curl -i --max-time 3 http://localhost:8081/api/auth/admin/users \
  -H "X-User-Id: spoofed" -H "X-User-Role: ROLE_ADMIN"

# 3. Wrong password returns 401 Unauthorized (never 500)
curl -i -X POST http://localhost:8089/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"sec.qa@paytrack.local","password":"WrongPassword!1"}'

# 4. Login as ROLE_CUSTOMER and capture accessToken
TOKEN=$(curl -sS -X POST http://localhost:8089/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"sec.qa@paytrack.local","password":"SecQa@2026"}' | node -e "const fs=require('fs');console.log(JSON.parse(fs.readFileSync(0,'utf8')).data.accessToken)")

# 5. Customer calling admin endpoint (even with spoofed X-User-Role) -> 403
curl -i http://localhost:8089/api/auth/admin/users \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "X-User-Role: ROLE_ADMIN"

# 6. Pre-KYC wallet top-up -> 403 KYC_NOT_APPROVED
curl -i -X POST http://localhost:8089/api/wallets/topup/orders \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"amount":500}'
```

---

## Area 3 Prerequisite: Admin Credentials (`admin@paytrack.com`)

If `admin@paytrack.com` credentials are unknown in your local environment, generate a BCrypt hash (`$2a$10$...`) and upsert/reset `admin@paytrack.com` in `paytrack-mysql-auth`:

```bash
# Generate BCrypt hash for your chosen QA admin password (replace ChangeMeAdmin@2026)
ADMIN_HASH=$(docker run --rm httpd:alpine htpasswd -nbBC 10 "" "ChangeMeAdmin@2026" | cut -d: -f2 | sed 's/^\$2y/\$2a/')

# Create or reset admin@paytrack.com in paytrack_auth.users
docker exec -i paytrack-mysql-auth mysql -upaytrack -ppaytrack123 paytrack_auth -e "
INSERT INTO users (
  user_id, email, password, full_name, role, phone, upi_id,
  kyc_status, account_status, active, created_at, updated_at
) VALUES (
  UUID(), 'admin@paytrack.com', '${ADMIN_HASH}', 'System Administrator', 'ROLE_ADMIN',
  '9999999999', 'system.administrator@paytrack', 'APPROVED', 'ACTIVE', 1, NOW(), NOW()
)
ON DUPLICATE KEY UPDATE
  password = '${ADMIN_HASH}',
  role = 'ROLE_ADMIN',
  kyc_status = 'APPROVED',
  account_status = 'ACTIVE',
  active = 1,
  updated_at = NOW();"
```

---

## Areas 2, 3 & 4: Playwright TypeScript E2E Suite

Install Playwright once inside `tests/e2e` (isolated from `frontend/package.json`) and execute:

```bash
cd tests/e2e
npm install
npx playwright install chromium

# Run Area 2 only (no admin password needed)
npx playwright test --grep "Area 2"

# Run full Areas 2, 3 & 4 (with Admin + Post-KYC + RabbitMQ tests)
PAYTRACK_ADMIN_PASSWORD="ChangeMeAdmin@2026" npx playwright test
```

PowerShell equivalent for full run:
```powershell
cd tests/e2e
$env:PAYTRACK_ADMIN_PASSWORD = "ChangeMeAdmin@2026"
npx playwright test
```

Verify zero `Duplicate entry` SQL errors in `paytrack-wallet` logs after Area 2/4 registration & top-up:
```powershell
docker logs --since 10m paytrack-wallet | Select-String -Pattern "Duplicate entry|PageImpl"
```

---

## Final Sign-Off Checklist

| Area | Check ID | Scenario | Expected Result | Status |
|---|---|---|---|---|
| **1. Security** | SEC-01 | `POST /api/auth/register` with `"role":"ROLE_ADMIN"` | Creates `ROLE_CUSTOMER` only | Verified Live (`security-checks.ps1`) |
| **1. Security** | SEC-02 | Direct call to `8081` bypassing Gateway | Port unreachable / `401` | Verified Live (`security-checks.ps1`) |
| **1. Security** | SEC-03 | `POST /api/auth/login` with wrong password | `401 Unauthorized` (not `500`) | Verified Live (`security-checks.ps1`) |
| **1. Security** | SEC-04 | `ROLE_CUSTOMER` -> `/api/auth/admin/users` | `403 Forbidden` | Verified Live (`security-checks.ps1`) |
| **1. Security** | SEC-05 | Pre-KYC `POST /api/wallets/topup/orders` | `403 KYC_NOT_APPROVED` | Verified Live (`security-checks.ps1`) |
| **2. Regression** | REG-01 | Dashboard & Wallet UPI display | Matches backend `<name>@paytrack` | Verified Live (`paytrack-regression.spec.ts`) |
| **2. Regression** | REG-02 | Settings Profile, Password & Preferences reload | All persist; new password logs in | Verified Live (`paytrack-regression.spec.ts`) |
| **2. Regression** | REG-03 | Login `Forgot password?` -> `/forgot-password` | Calls `POST /api/auth/forgot-password` (`200`) | Verified Live (`paytrack-regression.spec.ts`) |
| **2. Regression** | REG-04 | Expired JWT on `/` & clean Logout | Redirects to `/login`, 0 `401`s/errors | Verified Live (`paytrack-regression.spec.ts`) |
| **3. Admin** | ADM-01 | Overview KPIs & `Services Health` (`Ping Now`) | All 4 microservices `UP` | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **3. Admin** | ADM-02 | Approve `qa.user.1555@paytrack.local` KYC | KYC transitions to `APPROVED` | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **3. Admin** | ADM-03 | User Governance `Suspend` & `Activate` | HTTP `200`, no `500`, badge toggles | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **3. Admin** | ADM-04 | Transactions Audit `senderUpiId` + Type/Status filter | `senderUpiId` shown; `P2P`/`COMPLETED` filter works | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **4. Post-KYC** | USR-01 | Top-up `₹500` after KYC approval | Auto-closes dialog; no SQL duplicate errors | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **4. Post-KYC** | USR-02 | P2P transfer `₹50` to `alice.sharma@paytrack` | `201 Created`, double-entry updated | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **4. Post-KYC** | USR-03 | Mobile recharge `9876543210`, `JIO`, `₹199` | `201 Created`, status `COMPLETED` | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
| **4. Post-KYC** | USR-04 | RabbitMQ auto-expense + recategorize + `F5` | Payment expenses appear; category persists | Scripted (requires `PAYTRACK_ADMIN_PASSWORD`) |
