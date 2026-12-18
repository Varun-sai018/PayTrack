param(
    [string]$GatewayUrl = "http://localhost:8089",
    [string]$AuthDirectUrl = "http://localhost:8081"
)

$ErrorActionPreference = "Stop"

function Invoke-CurlJson {
    param(
        [string]$Method,
        [string]$Url,
        [hashtable]$Headers = @{},
        [string]$Body = ""
    )
    $tmp = [System.IO.Path]::GetTempFileName()
    $bodyTmp = [System.IO.Path]::GetTempFileName()
    try {
        $argsList = @("-sS", "-o", $tmp, "-w", "%{http_code}", "-X", $Method, $Url)
        foreach ($k in $Headers.Keys) {
            $argsList += @("-H", "${k}: $($Headers[$k])")
        }
        if ($Body -ne "") {
            [System.IO.File]::WriteAllText($bodyTmp, $Body, [System.Text.UTF8Encoding]::new($false))
            $argsList += @("-H", "Content-Type: application/json", "--data-binary", "@$bodyTmp")
        }
        $status = (& curl.exe @argsList).Trim()
        $content = Get-Content -Raw -Path $tmp -ErrorAction SilentlyContinue
        return @{ Status = [int]$status; Body = $content }
    } finally {
        Remove-Item -Path $tmp, $bodyTmp -ErrorAction SilentlyContinue
    }
}

$epoch = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$email = "sec.qa.$epoch@paytrack.local"
$phone = "7" + ($epoch.ToString().Substring($epoch.ToString().Length - 9))
$password = "SecQa@2026"

Write-Host "=== PayTrack Security & Negative API Regression Suite ==="
Write-Host "Gateway: $GatewayUrl | Direct Auth: $AuthDirectUrl"

# 1. Public registration ignores custom role=ROLE_ADMIN
$regBody = @{ fullName = "Security QA"; email = $email; phone = $phone; password = $password; role = "ROLE_ADMIN" } | ConvertTo-Json -Compress
$reg = Invoke-CurlJson -Method "POST" -Url "$GatewayUrl/api/auth/register" -Body $regBody
if ($reg.Status -ne 200) { throw "Register failed: HTTP $($reg.Status) $($reg.Body)" }
$regJson = $reg.Body | ConvertFrom-Json
if ($regJson.data.role -ne "ROLE_CUSTOMER") { throw "Expected ROLE_CUSTOMER, got $($regJson.data.role)" }
Write-Host "[PASS] 1. POST /api/auth/register forced ROLE_CUSTOMER despite role=ROLE_ADMIN"

# 2. Direct call to port 8081 bypassing Gateway
$directBlocked = $false
try {
    $directTmp = [System.IO.Path]::GetTempFileName()
    $directStatus = (& curl.exe -sS --max-time 3 -o $directTmp -w "%{http_code}" "$AuthDirectUrl/api/auth/admin/users" -H "X-User-Id: fake" -H "X-User-Role: ROLE_ADMIN" 2>$null)
    $exit = $LASTEXITCODE
    Remove-Item $directTmp -ErrorAction SilentlyContinue
    if ($exit -ne 0) {
        $directBlocked = $true
        Write-Host "[PASS] 2. Direct port 8081 closed/unreachable from host (curl exit=$exit)"
    } elseif ($directStatus -eq "401" -or $directStatus -eq "403") {
        $directBlocked = $true
        Write-Host "[PASS] 2. Direct bypass rejected with HTTP $directStatus"
    }
} catch {
    $directBlocked = $true
    Write-Host "[PASS] 2. Direct port 8081 unreachable from host"
}
if (-not $directBlocked) { throw "Direct bypass to 8081 was not blocked!" }

# 3. Wrong password returns 401 (never 500)
$badLoginBody = @{ email = $email; password = "WrongPassword!1" } | ConvertTo-Json -Compress
$badLogin = Invoke-CurlJson -Method "POST" -Url "$GatewayUrl/api/auth/login" -Body $badLoginBody
if ($badLogin.Status -ne 401) { throw "Expected HTTP 401 on bad login, got $($badLogin.Status): $($badLogin.Body)" }
Write-Host "[PASS] 3. POST /api/auth/login with wrong password returned HTTP 401"

# 4. Login as customer
$loginBody = @{ email = $email; password = $password } | ConvertTo-Json -Compress
$login = Invoke-CurlJson -Method "POST" -Url "$GatewayUrl/api/auth/login" -Body $loginBody
if ($login.Status -ne 200) { throw "Valid login failed: HTTP $($login.Status)" }
$token = ($login.Body | ConvertFrom-Json).data.accessToken
if ([string]::IsNullOrWhiteSpace($token)) { throw "Missing accessToken" }
Write-Host "[PASS] 4. Logged in as ROLE_CUSTOMER"

# 5. Customer calling /api/auth/admin/users with spoofed X-User-Role -> 403
$adminResp = Invoke-CurlJson -Method "GET" -Url "$GatewayUrl/api/auth/admin/users" -Headers @{
    "Authorization" = "Bearer $token"
    "X-User-Role" = "ROLE_ADMIN"
}
if ($adminResp.Status -ne 403) { throw "Expected HTTP 403 on admin route for customer, got $($adminResp.Status): $($adminResp.Body)" }
Write-Host "[PASS] 5. Admin endpoint rejected ROLE_CUSTOMER (even with spoofed X-User-Role) with HTTP 403"

# 6. Pre-KYC wallet top-up -> 403 KYC_NOT_APPROVED
$topupResp = Invoke-CurlJson -Method "POST" -Url "$GatewayUrl/api/wallets/topup/orders" -Headers @{
    "Authorization" = "Bearer $token"
} -Body '{"amount":500}'
if ($topupResp.Status -ne 403) { throw "Expected HTTP 403 on pre-KYC top-up, got $($topupResp.Status): $($topupResp.Body)" }
$topupJson = $topupResp.Body | ConvertFrom-Json
if ($topupJson.errorCode -ne "KYC_NOT_APPROVED") { throw "Expected errorCode KYC_NOT_APPROVED, got $($topupJson.errorCode)" }
Write-Host "[PASS] 6. Pre-KYC top-up rejected with HTTP 403 KYC_NOT_APPROVED"

# 7. Cleanup disposable user
$delResp = Invoke-CurlJson -Method "DELETE" -Url "$GatewayUrl/api/auth/account" -Headers @{
    "Authorization" = "Bearer $token"
}
if ($delResp.Status -ne 200) { throw "Cleanup failed: HTTP $($delResp.Status)" }
Write-Host "[PASS] 7. Disposable test user deactivated cleanly (HTTP 200)"

Write-Host "`nALL SECURITY & NEGATIVE API TESTS PASSED."
