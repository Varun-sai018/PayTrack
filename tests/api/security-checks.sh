#!/usr/bin/env bash
set -euo pipefail

GATEWAY_URL="${GATEWAY_URL:-http://localhost:8089}"
AUTH_DIRECT_URL="${AUTH_DIRECT_URL:-http://localhost:8081}"
TS="$(date +%s)"
TEST_EMAIL="sec.qa.${TS}@paytrack.local"
TEST_PHONE="7${TS: -9}"
TEST_PASS="SecQa@2026"

pass() { echo "[PASS] $1"; }
fail() { echo "[FAIL] $1"; exit 1; }

echo "=== PayTrack Security & Negative API Regression Suite ==="
echo "Gateway: ${GATEWAY_URL} | Direct Auth: ${AUTH_DIRECT_URL}"

# 1. Public registration must ignore custom role ("ROLE_ADMIN") and force "ROLE_CUSTOMER"
echo ""
echo "1. Testing POST /api/auth/register role mass-assignment protection..."
REG_RESP=$(curl -sS -w "\nHTTP_STATUS:%{http_code}" -X POST "${GATEWAY_URL}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"fullName\":\"Security QA\",\"email\":\"${TEST_EMAIL}\",\"phone\":\"${TEST_PHONE}\",\"password\":\"${TEST_PASS}\",\"role\":\"ROLE_ADMIN\"}")
REG_STATUS=$(echo "$REG_RESP" | awk -F: '/HTTP_STATUS/{print $2}')
REG_BODY=$(echo "$REG_RESP" | sed '/HTTP_STATUS:/d')
echo "   Status: ${REG_STATUS} | Body: ${REG_BODY}"
[ "$REG_STATUS" = "200" ] || fail "Expected 200 on register, got ${REG_STATUS}"
echo "$REG_BODY" | grep -q '"role":"ROLE_CUSTOMER"' || fail "Expected ROLE_CUSTOMER, got: ${REG_BODY}"
echo "$REG_BODY" | grep -qv '"role":"ROLE_ADMIN"' || fail "Privilege escalation! User got ROLE_ADMIN"
pass "POST /api/auth/register forced ROLE_CUSTOMER despite role=ROLE_ADMIN payload"

# 2. Direct call bypassing API Gateway / missing X-Gateway-Secret must fail
echo ""
echo "2. Testing direct bypass to auth-service port 8081 (host port closed or 401/403)..."
set +e
DIRECT_RESP=$(curl -sS --max-time 3 -w "\nHTTP_STATUS:%{http_code}" "${AUTH_DIRECT_URL}/api/auth/admin/users" -H "X-User-Id: fake" -H "X-User-Role: ROLE_ADMIN" 2>&1)
DIRECT_EXIT=$?
set -e
if [ "$DIRECT_EXIT" -ne 0 ]; then
  pass "Direct port 8081 unreachable from host (closed in docker-compose.yml, curl exit=${DIRECT_EXIT})"
else
  DIRECT_STATUS=$(echo "$DIRECT_RESP" | awk -F: '/HTTP_STATUS/{print $2}')
  echo "   Direct Status: ${DIRECT_STATUS}"
  [ "$DIRECT_STATUS" = "401" ] || [ "$DIRECT_STATUS" = "403" ] || fail "Expected 401/403 on direct bypass, got ${DIRECT_STATUS}"
  pass "Direct bypass rejected with HTTP ${DIRECT_STATUS}"
fi

# 3. Wrong password login must return 401 Unauthorized (never 500)
echo ""
echo "3. Testing POST /api/auth/login with wrong password -> expect 401..."
BAD_LOGIN=$(curl -sS -w "\nHTTP_STATUS:%{http_code}" -X POST "${GATEWAY_URL}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"WrongPassword!1\"}")
BAD_STATUS=$(echo "$BAD_LOGIN" | awk -F: '/HTTP_STATUS/{print $2}')
BAD_BODY=$(echo "$BAD_LOGIN" | sed '/HTTP_STATUS:/d')
echo "   Status: ${BAD_STATUS} | Body: ${BAD_BODY}"
[ "$BAD_STATUS" = "401" ] || fail "Expected 401 on wrong password, got ${BAD_STATUS}"
pass "Wrong password returned HTTP 401 Unauthorized"

# 4. Login as ROLE_CUSTOMER and test admin route rejection + pre-KYC top-up rejection
echo ""
echo "4. Logging in as ROLE_CUSTOMER (${TEST_EMAIL})..."
LOGIN_RESP=$(curl -sS -w "\nHTTP_STATUS:%{http_code}" -X POST "${GATEWAY_URL}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASS}\"}")
LOGIN_STATUS=$(echo "$LOGIN_RESP" | awk -F: '/HTTP_STATUS/{print $2}')
LOGIN_BODY=$(echo "$LOGIN_RESP" | sed '/HTTP_STATUS:/d')
[ "$LOGIN_STATUS" = "200" ] || fail "Expected 200 on valid login, got ${LOGIN_STATUS}"
TOKEN=$(node -e "const d=JSON.parse(process.argv[1]); console.log(d.data.accessToken)" "$LOGIN_BODY")
[ -n "$TOKEN" ] || fail "Missing accessToken in login response"
pass "Logged in successfully as ROLE_CUSTOMER"

echo ""
echo "5. Testing ROLE_CUSTOMER access to /api/auth/admin/users (even with spoofed X-User-Role header) -> expect 403..."
ADMIN_DENY=$(curl -sS -w "\nHTTP_STATUS:%{http_code}" "${GATEWAY_URL}/api/auth/admin/users" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "X-User-Role: ROLE_ADMIN")
ADMIN_STATUS=$(echo "$ADMIN_DENY" | awk -F: '/HTTP_STATUS/{print $2}')
ADMIN_BODY=$(echo "$ADMIN_DENY" | sed '/HTTP_STATUS:/d')
echo "   Status: ${ADMIN_STATUS} | Body: ${ADMIN_BODY}"
[ "$ADMIN_STATUS" = "403" ] || fail "Expected 403 on admin endpoint for customer, got ${ADMIN_STATUS}"
pass "Admin endpoint rejected ROLE_CUSTOMER with HTTP 403"

echo ""
echo "6. Testing pre-KYC wallet top-up -> expect 403 KYC_NOT_APPROVED..."
TOPUP_DENY=$(curl -sS -w "\nHTTP_STATUS:%{http_code}" -X POST "${GATEWAY_URL}/api/wallets/topup/orders" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"amount":500}')
TOPUP_STATUS=$(echo "$TOPUP_DENY" | awk -F: '/HTTP_STATUS/{print $2}')
TOPUP_BODY=$(echo "$TOPUP_DENY" | sed '/HTTP_STATUS:/d')
echo "   Status: ${TOPUP_STATUS} | Body: ${TOPUP_BODY}"
[ "$TOPUP_STATUS" = "403" ] || fail "Expected 403 on pre-KYC top-up, got ${TOPUP_STATUS}"
echo "$TOPUP_BODY" | grep -q '"errorCode":"KYC_NOT_APPROVED"' || fail "Expected errorCode KYC_NOT_APPROVED, got: ${TOPUP_BODY}"
pass "Pre-KYC top-up rejected with HTTP 403 KYC_NOT_APPROVED"

# Cleanup: deactivate disposable test user
echo ""
echo "7. Cleaning up disposable test user..."
DEL_STATUS=$(curl -sS -o /dev/null -w "%{http_code}" -X DELETE "${GATEWAY_URL}/api/auth/account" \
  -H "Authorization: Bearer ${TOKEN}")
[ "$DEL_STATUS" = "200" ] || fail "Cleanup DELETE /api/auth/account failed with ${DEL_STATUS}"
pass "Disposable test user deactivated (HTTP 200)"

echo ""
echo "ALL SECURITY & NEGATIVE API TESTS PASSED."
