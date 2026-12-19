export interface User {
  id?: number;
  userId: string;
  email: string;
  fullName: string;
  phone?: string;
  upiId?: string;
  role: string;
  kycStatus: string;
  accountStatus?: string;
  active?: boolean;
  hasMpin?: boolean;
}

export interface Profile {
  id: string;
  full_name?: string | null | undefined;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  upi_id?: string | null | undefined;
  kyc_status?: string | null | undefined;
  role?: string | null | undefined;
  has_mpin?: boolean | undefined;
  created_at?: string | null | undefined;
}

export interface AdminUser {
  id?: number | string;
  userId: string;
  email: string;
  fullName: string;
  phone?: string;
  upiId?: string;
  role: string;
  kycStatus: string;
  accountStatus?: string;
  active?: boolean;
  createdAt?: string;
}

export interface KycItem {
  id: string;
  userId: string;
  docType: "AADHAAR" | "PAN" | "VOTER_ID" | string;
  docLast4: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  remarks?: string;
  reviewedBy?: string;
  submittedAt?: string;
  reviewedAt?: string;
  createdAt?: string;
}

export interface TransactionSummary {
  date?: string;
  totalTransactions: number;
  totalVolume: number;
  countByType: Record<string, number>;
  volumeByType: Record<string, number>;
  recentTransactions: Transaction[];
}

export interface ServiceHealth {
  name: string;
  key: string;
  endpoint: string;
  status: "UP" | "DOWN";
  latencyMs: number;
  lastChecked: string;
  error?: string;
}

export interface Wallet {
  id: string;
  user_id: string;
  balance: number;
  currency: string;
  status: string;
  created_at?: string;
  updated_at?: string;
}

export interface LedgerEntry {
  id: string;
  wallet_id?: string | undefined;
  reference_id?: string | null | undefined;
  type: string;
  entry_type: "CREDIT" | "DEBIT";
  amount: number;
  balance_after: number;
  description?: string | undefined;
  created_at: string;
}

export interface Transaction {
  id: string;
  txn_ref?: string | null | undefined;
  user_id: string;
  receiver_user_id?: string | null | undefined;
  receiver_upi_id?: string | null | undefined;
  sender_upi_id?: string | null | undefined;
  operator?: string | null | undefined;
  mobile_number?: string | null | undefined;
  type: string;
  status: string;
  amount: number;
  description?: string | null | undefined;
  category?: string | null | undefined;
  requested_category?: string | null | undefined;
  created_at: string;
}

export interface Expense {
  id: string;
  user_id?: string;
  amount: number;
  category: string;
  description?: string;
  source?: string;
  txn_ref?: string;
  created_at: string;
}

export interface QrGenerateResult {
  qrPayload: string;
  upiId: string;
  receiverName: string;
  amount: number | null;
}

export interface ExpenseSummary {
  totalExpenses: number;
  totalCount: number;
  categoryTotals: Record<string, number>;
}

export interface MonthlyCategoryBreakdown {
  amount: number;
  percent: number;
}

export interface MonthlyExpenseSummary {
  month: string;
  total: number;
  byCategory: Record<string, MonthlyCategoryBreakdown>;
}

export interface MonthlyTrendPoint {
  month: string;
  total: number;
}

export interface ExpenseTrend {
  trends: MonthlyTrendPoint[];
}

export interface SplitParticipantShare {
  id: string;
  splitId: string;
  participantUserId: string;
  participantUpiId: string;
  participantName: string;
  shareAmount: number;
  status: "PENDING" | "PAID" | "DECLINED" | string;
  settlementTxnRef?: string | null;
  settledAt?: string | null;
}

export interface ExpenseSplit {
  id: string;
  expenseId?: number | null;
  creatorUserId: string;
  creatorUpiId: string;
  creatorName: string;
  title: string;
  category: string;
  totalAmount: number;
  createdAt: string;
  participants: SplitParticipantShare[];
}

export interface OwedSplitShare {
  shareId: string;
  splitId: string;
  title: string;
  category: string;
  totalAmount: number;
  shareAmount: number;
  creatorUpiId: string;
  creatorName: string;
  status: "PENDING" | "PAID" | "DECLINED" | string;
  settlementTxnRef?: string | null;
  settledAt?: string | null;
  createdAt: string;
}

export interface SplitOverview {
  createdByMe: ExpenseSplit[];
  owedByMe: OwedSplitShare[];
}

export interface MonthlyBudgetItem {
  id: string;
  category: string;
  month: string;
  limitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  percentUsed: number;
  alertThresholdPercent: number;
  alertLevel: "OK" | "WARNING" | "EXCEEDED" | string;
}

export interface CategoryRuleItem {
  id: string;
  keyword: string;
  category: string;
  matchOn: string;
  priority: number;
  custom: boolean;
}

export interface CategoryRulesResponse {
  customRules: CategoryRuleItem[];
  systemRules: CategoryRuleItem[];
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  referenceId?: string | null;
  severity: "INFO" | "SUCCESS" | "WARNING" | "ERROR" | string;
  read: boolean;
  createdAt: string;
}

export interface NotificationFeed {
  unreadCount: number;
  items: NotificationItem[];
}

export interface NotificationPreferences {
  transactionAlerts: boolean;
  budgetAlerts: boolean;
  budgetEmailAlerts?: boolean;
  splitAlerts: boolean;
  securityAlerts: boolean;
  currency: "INR" | "USD" | "EUR" | "GBP" | "JPY" | string;
}

const TOKEN_KEY = "paytrack_token";
const REFRESH_TOKEN_KEY = "paytrack_refresh_token";
const USER_KEY = "paytrack_user";
const API_BASE_URL = (import.meta.env["VITE_API_BASE_URL"] || "").trim().replace(/\/+$/, "");

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export class UnauthorizedError extends Error {
  constructor(message = "Session expired. Please sign in again.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return true;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

function getTokenKycClaim(token: string | null): string | null {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { kycStatus?: string };
    return payload.kycStatus ?? null;
  } catch {
    return null;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getUser(): User | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function isAuthenticated(): boolean {
  return Boolean(getToken() && getUser());
}

export function setAuth(accessToken: string, refreshToken: string, user: User) {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = buildApiUrl(path);
  const res = await fetch(url, { ...options, headers });

  if (res.status === 204) {
    return null as T;
  }

  let body: any = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!res.ok) {
    const errorMsg =
      (body && typeof body === "object" && (body.message || body.error || (body.data && JSON.stringify(body.data)))) ||
      `Request failed with status ${res.status}`;
    const errorCode = body && typeof body === "object" ? String(body.errorCode || "") : "";
    const isGatewayJwtRejection =
      typeof errorMsg === "string" &&
      /jwt|authorization header|missing token|expired token/i.test(errorMsg);
    const isCredentialCheck =
      errorCode === "INVALID_MPIN" ||
      path.startsWith("/api/auth/login") ||
      path.startsWith("/api/auth/password") ||
      (path.startsWith("/api/auth/mpin") && !isGatewayJwtRejection);
    if (res.status === 401 && !isCredentialCheck) {
      if (typeof window !== "undefined") {
        clearAuth();
      }
      throw new UnauthorizedError(errorMsg);
    }
    throw new Error(errorMsg);
  }

  if (body && typeof body === "object" && "success" in body) {
    if (body.success === false) {
      throw new Error(body.message || "Operation failed");
    }
    return (body.data !== undefined ? body.data : body) as T;
  }

  return body as T;
}

export const api = {
  async register(req: { fullName: string; email: string; phone: string; password: string }) {
    await apiFetch("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: req.fullName,
        email: req.email,
        phone: req.phone,
        password: req.password,
      }),
    });
    // Instant login after registration for seamless user experience
    return api.login({ email: req.email, password: req.password });
  },

  async login(req: { email: string; password: string }) {
    const data = await apiFetch<any>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(req),
    });
    setAuth(data.accessToken, data.refreshToken, data.user);
    return data;
  },

  async logout() {
    const refreshToken = getRefreshToken();
    const token = getToken();
    try {
      if (refreshToken) {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }
        await fetch(buildApiUrl("/api/auth/logout"), {
          method: "POST",
          headers,
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch {
      // Ignore network errors during logout cleanup
    } finally {
      clearAuth();
    }
  },

  async forgotPassword(email: string) {
    return apiFetch<any>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string) {
    return apiFetch<any>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  },

  async updateProfile(input: { fullName: string; phone?: string }) {
    const data = await apiFetch<User>("/api/auth/profile", {
      method: "PUT",
      body: JSON.stringify(input),
    });
    const current = getUser();
    if (data && typeof window !== "undefined") {
      const updatedUser: User = { ...(current || {}), ...data };
      localStorage.setItem(USER_KEY, JSON.stringify(updatedUser));
    }
    return data;
  },

  async changePassword(input: { currentPassword: string; newPassword: string }) {
    return apiFetch<any>("/api/auth/password", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async setMpin(input: { currentPassword: string; mpin: string }) {
    const data = await apiFetch<User>("/api/auth/mpin", {
      method: "PUT",
      body: JSON.stringify(input),
    });
    const current = getUser();
    if (data && typeof window !== "undefined") {
      const updatedUser: User = { ...(current || {}), ...data, hasMpin: Boolean(data.hasMpin ?? true) };
      localStorage.setItem(USER_KEY, JSON.stringify(updatedUser));
    }
    return data;
  },

  async deleteAccount() {
    try {
      return await apiFetch<any>("/api/auth/account", {
        method: "DELETE",
      });
    } finally {
      clearAuth();
    }
  },

  async getCurrentUser(): Promise<Profile | null> {
    const user = getUser();
    if (!user) return null;
    try {
      const data = await apiFetch<any>("/api/auth/me");
      if (data) {
        // Automatically refresh JWT if backend KYC status progressed since the token was issued
        const currentToken = getToken();
        const refreshToken = getRefreshToken();
        const tokenKyc = getTokenKycClaim(currentToken);
        if (refreshToken && data.kycStatus && tokenKyc && tokenKyc !== data.kycStatus) {
          try {
            const refreshRes = await fetch(buildApiUrl("/api/auth/refresh"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ refreshToken }),
            });
            if (refreshRes.ok) {
              const refreshJson = await refreshRes.json().catch(() => null);
              const nextAccessToken = refreshJson?.data?.accessToken || refreshJson?.accessToken;
              if (nextAccessToken && typeof window !== "undefined") {
                localStorage.setItem(TOKEN_KEY, nextAccessToken);
              }
            }
          } catch {
            // Non-fatal: next explicit refresh or login will update claims
          }
        }
        const updatedUser: User = { ...user, ...data };
        if (typeof window !== "undefined") {
          localStorage.setItem(USER_KEY, JSON.stringify(updatedUser));
        }
        return {
          id: data.userId || String(data.id || user.userId),
          full_name: data.fullName || user.fullName,
          email: data.email || user.email,
          phone: data.phone || user.phone,
          upi_id: data.upiId || user.upiId,
          kyc_status: data.kycStatus || user.kycStatus,
          role: data.role || user.role,
          has_mpin: Boolean(data.hasMpin ?? data.has_mpin ?? user.hasMpin ?? false),
          created_at: data.createdAt,
        };
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        throw err;
      }
      // Fallback to locally stored user profile on transient errors
    }
    return {
      id: user.userId,
      full_name: user.fullName,
      email: user.email,
      phone: user.phone ?? null,
      upi_id: user.upiId ?? null,
      kyc_status: user.kycStatus,
      role: user.role,
      has_mpin: Boolean(user.hasMpin ?? false),
      created_at: null,
    };
  },

  async lookupUpi(upiId: string) {
    return apiFetch<any>(`/api/auth/users/lookup?upiId=${encodeURIComponent(upiId)}`);
  },

  async getWallet(): Promise<Wallet | null> {
    const data = await apiFetch<any>("/api/wallets/me");
    if (!data) return null;
    return {
      id: String(data.id),
      user_id: data.userId,
      balance: Number(data.balance ?? 0),
      currency: data.currency || "INR",
      status: "ACTIVE",
      created_at: data.createdAt,
      updated_at: data.updatedAt,
    };
  },

  async getStatement(): Promise<LedgerEntry[]> {
    const data = await apiFetch<any>("/api/wallets/me/statement");
    const list = Array.isArray(data) ? data : data?.content || [];
    return list.map((e: any) => ({
      id: String(e.id || e.reference_id || Math.random()),
      wallet_id: e.walletId || "",
      type: e.type || "TRANSFER",
      entry_type: e.type === "CREDIT" || e.entryType === "CREDIT" ? "CREDIT" : "DEBIT",
      amount: Number(e.amount),
      balance_after: Number(e.balanceAfter ?? e.balance_after ?? 0),
      description: e.description || e.txnRef || "Wallet entry",
      created_at: e.createdAt || e.created_at || new Date().toISOString(),
    }));
  },

  async topup(amount: number) {
    // Step 1: Create topup order
    const order = await apiFetch<any>("/api/wallets/topup/orders", {
      method: "POST",
      body: JSON.stringify({ amount }),
    });

    // Step 2: Process sandbox payment
    const payment = await apiFetch<any>("/api/gateway-sandbox/pay", {
      method: "POST",
      body: JSON.stringify({
        orderId: order.orderId,
        method: "UPI",
        instrument: "success@paytrack",
      }),
    });

    // Step 3: Verify topup and credit wallet
    return apiFetch<any>("/api/wallets/topup/verify", {
      method: "POST",
      body: JSON.stringify({
        orderId: order.orderId,
        paymentId: payment.paymentId,
        signature: payment.signature,
      }),
    });
  },

  async generateQr(amount?: number | null): Promise<QrGenerateResult> {
    const body = amount !== undefined && amount !== null ? { amount } : {};
    const data = await apiFetch<any>("/api/transactions/qr/generate", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return {
      qrPayload: data?.qrPayload || "",
      upiId: data?.upiId || "",
      receiverName: data?.receiverName || "",
      amount: data?.amount !== undefined && data?.amount !== null ? Number(data.amount) : null,
    };
  },

  async payQr(params: {
    qrPayload: string;
    amount?: number;
    note?: string;
    category?: string;
    mpin?: string;
    idempotencyKey?: string;
  }) {
    const key = params.idempotencyKey || (typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()));
    return apiFetch<any>("/api/transactions/qr/pay", {
      method: "POST",
      headers: {
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        qrPayload: params.qrPayload.trim(),
        ...(params.amount !== undefined && !Number.isNaN(params.amount) ? { amount: params.amount } : {}),
        note: params.note || "",
        category: params.category || "OTHER",
        ...(params.mpin !== undefined ? { mpin: params.mpin.trim() } : {}),
      }),
    });
  },

  async transfer(params: {
    receiverUpiId: string;
    amount: number;
    note?: string;
    category?: string;
    mpin?: string;
    idempotencyKey?: string;
  }) {
    const key = params.idempotencyKey || (typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()));
    return apiFetch<any>("/api/transactions/transfer", {
      method: "POST",
      headers: {
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        receiverUpiId: params.receiverUpiId,
        amount: params.amount,
        note: params.note || "",
        category: params.category || "OTHER",
        ...(params.mpin !== undefined ? { mpin: params.mpin.trim() } : {}),
      }),
    });
  },

  async recharge(params: {
    mobileNumber: string;
    operator: string;
    amount: number;
    category?: string;
    mpin?: string;
    idempotencyKey?: string;
  }) {
    const key = params.idempotencyKey || (typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()));
    return apiFetch<any>("/api/transactions/recharge", {
      method: "POST",
      headers: {
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        mobileNumber: params.mobileNumber,
        operator: params.operator,
        amount: params.amount,
        category: params.category || "UTILITIES",
        ...(params.mpin !== undefined ? { mpin: params.mpin.trim() } : {}),
      }),
    });
  },

  async payBill(params: {
    billerCategory: string;
    providerName: string;
    consumerNumber: string;
    amount: number;
    category?: string;
    mpin?: string;
    idempotencyKey?: string;
  }) {
    const key = params.idempotencyKey || (typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()));
    return apiFetch<any>("/api/transactions/bills/pay", {
      method: "POST",
      headers: {
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        billerCategory: params.billerCategory,
        providerName: params.providerName.trim(),
        consumerNumber: params.consumerNumber.trim(),
        amount: params.amount,
        category: params.category || "UTILITIES",
        ...(params.mpin !== undefined ? { mpin: params.mpin.trim() } : {}),
      }),
    });
  },

  async getTransactions(limit = 20): Promise<{ rows: Transaction[]; total: number }> {
    const data = await apiFetch<any>(`/api/transactions?page=0&size=${limit}`);
    const items = Array.isArray(data) ? data : data?.content || [];
    const rows: Transaction[] = items.map((t: any) => ({
      id: String(t.id),
      txn_ref: t.txnRef || t.txn_ref,
      user_id: t.userId || t.user_id,
      receiver_user_id: t.receiverUserId || t.receiver_user_id || null,
      receiver_upi_id: t.receiverUpiId || t.receiver_upi_id || null,
      sender_upi_id: t.senderUpiId || t.sender_upi_id || null,
      operator: t.operator || null,
      mobile_number: t.mobileNumber || t.mobile_number || null,
      type: t.type,
      status: t.status,
      amount: Number(t.amount),
      description: t.description ?? null,
      category: t.requestedCategory || t.category || "OTHER",
      requested_category: t.requestedCategory || t.category || "OTHER",
      created_at: t.timestamp || t.createdAt || t.created_at || new Date().toISOString(),
    }));
    return { rows, total: rows.length };
  },

  async getExpenses(params?: { month?: string | undefined; category?: string | undefined; size?: number | undefined }): Promise<Expense[]> {
    const query = new URLSearchParams();
    query.set("size", String(params?.size ?? 50));
    if (params?.month) query.set("month", params.month);
    if (params?.category) query.set("category", params.category);
    const data = await apiFetch<any>(`/api/expenses?${query.toString()}`);
    const items = Array.isArray(data) ? data : data?.content || [];
    return items.map((e: any) => ({
      id: String(e.id),
      user_id: e.userId || e.user_id,
      amount: Number(e.amount),
      category: e.category,
      description: e.description,
      source: e.source || "PAYMENT",
      txn_ref: e.txnRef || e.txn_ref,
      created_at: e.timestamp || e.createdAt || e.created_at || new Date().toISOString(),
    }));
  },

  async getExpenseSummary(): Promise<ExpenseSummary> {
    const data = await apiFetch<any>("/api/expenses/summary");
    const categoryTotals: Record<string, number> = {};
    if (data?.categoryTotals && typeof data.categoryTotals === "object") {
      for (const [k, v] of Object.entries(data.categoryTotals)) {
        categoryTotals[k] = Number(v ?? 0);
      }
    }
    return {
      totalExpenses: Number(data?.totalExpenses ?? 0),
      totalCount: Number(data?.totalCount ?? 0),
      categoryTotals,
    };
  },

  async getMonthlyExpenseSummary(month?: string): Promise<MonthlyExpenseSummary> {
    const url = month ? `/api/expenses/summary/monthly?month=${encodeURIComponent(month)}` : "/api/expenses/summary/monthly";
    const data = await apiFetch<any>(url);
    const byCategory: Record<string, MonthlyCategoryBreakdown> = {};
    if (data?.byCategory && typeof data.byCategory === "object") {
      for (const [k, v] of Object.entries<any>(data.byCategory)) {
        byCategory[k] = {
          amount: Number(v?.amount ?? 0),
          percent: Number(v?.percent ?? 0),
        };
      }
    }
    return {
      month: data?.month || month || new Date().toISOString().slice(0, 7),
      total: Number(data?.total ?? 0),
      byCategory,
    };
  },

  async getExpenseTrend(months = 6): Promise<ExpenseTrend> {
    const data = await apiFetch<any>(`/api/expenses/summary/trend?months=${months}`);
    const trends: MonthlyTrendPoint[] = Array.isArray(data?.trends)
      ? data.trends.map((item: any) => ({
          month: String(item?.month ?? ""),
          total: Number(item?.total ?? 0),
        }))
      : [];
    return { trends };
  },

  async createExpense(input: {
    category: string;
    amount: number;
    description: string;
    idempotencyKey?: string;
  }): Promise<Expense> {
    return apiFetch<any>("/api/expenses", {
      method: "POST",
      ...(input.idempotencyKey ? { headers: { "Idempotency-Key": input.idempotencyKey } } : {}),
      body: JSON.stringify({
        category: input.category,
        amount: input.amount,
        description: input.description,
      }),
    });
  },

  async updateExpense(id: string | number, input: { category: string; amount: number; description: string }): Promise<Expense> {
    return apiFetch<any>(`/api/expenses/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async recategorizeExpense(txnRef: string, category: string): Promise<Expense> {
    return apiFetch<any>(`/api/expenses/txn/${encodeURIComponent(txnRef)}/category`, {
      method: "PUT",
      body: JSON.stringify({ category }),
    });
  },

  async deleteExpense(id: string | number) {
    return apiFetch<any>(`/api/expenses/${id}`, {
      method: "DELETE",
    });
  },

  async getSplits(): Promise<SplitOverview> {
    const data = await apiFetch<any>("/api/expenses/splits");
    return {
      createdByMe: Array.isArray(data?.createdByMe) ? data.createdByMe : [],
      owedByMe: Array.isArray(data?.owedByMe) ? data.owedByMe : [],
    };
  },

  async createSplit(input: {
    title: string;
    totalAmount: number;
    category: string;
    expenseId?: number;
    includeCreatorInEqualSplit: boolean;
    participants: { upiId: string; amount?: number }[];
  }): Promise<ExpenseSplit> {
    return apiFetch<ExpenseSplit>("/api/expenses/splits", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async settleSplitShare(shareId: string, txnRef: string): Promise<OwedSplitShare> {
    return apiFetch<OwedSplitShare>(`/api/expenses/splits/shares/${encodeURIComponent(shareId)}/settle`, {
      method: "POST",
      body: JSON.stringify({ txnRef }),
    });
  },

  async declineSplitShare(shareId: string): Promise<OwedSplitShare> {
    return apiFetch<OwedSplitShare>(`/api/expenses/splits/shares/${encodeURIComponent(shareId)}/decline`, {
      method: "POST",
    });
  },

  async getBudgets(month?: string): Promise<MonthlyBudgetItem[]> {
    const url = month ? `/api/expenses/budgets?month=${encodeURIComponent(month)}` : "/api/expenses/budgets";
    const data = await apiFetch<any[]>(url);
    return Array.isArray(data)
      ? data.map((b) => ({
          id: String(b.id),
          category: String(b.category),
          month: String(b.month),
          limitAmount: Number(b.limitAmount ?? 0),
          spentAmount: Number(b.spentAmount ?? 0),
          remainingAmount: Number(b.remainingAmount ?? 0),
          percentUsed: Number(b.percentUsed ?? 0),
          alertThresholdPercent: Number(b.alertThresholdPercent ?? 85),
          alertLevel: b.alertLevel || "OK",
        }))
      : [];
  },

  async upsertBudget(input: {
    category: string;
    limitAmount: number;
    alertThresholdPercent?: number;
    month?: string;
  }): Promise<MonthlyBudgetItem> {
    return apiFetch<MonthlyBudgetItem>("/api/expenses/budgets", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async deleteBudget(id: string) {
    return apiFetch<any>(`/api/expenses/budgets/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async getCategoryRules(): Promise<CategoryRulesResponse> {
    const data = await apiFetch<any>("/api/expenses/rules");
    return {
      customRules: Array.isArray(data?.customRules) ? data.customRules : [],
      systemRules: Array.isArray(data?.systemRules) ? data.systemRules : [],
    };
  },

  async createCategoryRule(input: { keyword: string; category: string; priority?: number }): Promise<CategoryRuleItem> {
    return apiFetch<CategoryRuleItem>("/api/expenses/rules", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async deleteCategoryRule(id: string) {
    return apiFetch<any>(`/api/expenses/rules/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async getNotifications(limit = 25): Promise<NotificationFeed> {
    const data = await apiFetch<any>(`/api/notifications?limit=${limit}`);
    return {
      unreadCount: Number(data?.unreadCount ?? 0),
      items: Array.isArray(data?.items)
        ? data.items.map((n: any) => ({
            id: String(n.id),
            type: String(n.type ?? "INFO"),
            title: String(n.title ?? "Notification"),
            message: String(n.message ?? ""),
            referenceId: n.referenceId ?? null,
            severity: String(n.severity ?? "INFO"),
            read: Boolean(n.read),
            createdAt: n.createdAt || new Date().toISOString(),
          }))
        : [],
    };
  },

  async markNotificationRead(id: string): Promise<NotificationItem> {
    return apiFetch<NotificationItem>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: "PUT",
    });
  },

  async markAllNotificationsRead(): Promise<number> {
    return apiFetch<number>("/api/notifications/read-all", {
      method: "PUT",
    });
  },

  async getNotificationPreferences(): Promise<NotificationPreferences> {
    const data = await apiFetch<any>("/api/notifications/preferences");
    return {
      transactionAlerts: data?.transactionAlerts ?? true,
      budgetAlerts: data?.budgetAlerts ?? true,
      budgetEmailAlerts: data?.budgetEmailAlerts ?? true,
      splitAlerts: data?.splitAlerts ?? true,
      securityAlerts: data?.securityAlerts ?? true,
      currency: data?.currency || "INR",
    };
  },

  async updateNotificationPreferences(input: NotificationPreferences): Promise<NotificationPreferences> {
    return apiFetch<NotificationPreferences>("/api/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async submitKyc(docType: string, docNumber: string) {
    return apiFetch<any>("/api/auth/kyc", {
      method: "POST",
      body: JSON.stringify({ docType, docNumber }),
    });
  },

  async getKycStatus(): Promise<{ kycStatus: string; remarks?: string }> {
    return apiFetch<any>("/api/auth/kyc/status");
  },

  // Admin APIs
  async getAdminUsers(params?: { page?: number | undefined; size?: number | undefined; status?: string | undefined }): Promise<AdminUser[]> {
    const page = params?.page ?? 0;
    const size = params?.size ?? 200;
    let url = `/api/auth/admin/users?page=${page}&size=${size}`;
    if (params?.status) {
      url += `&status=${encodeURIComponent(params.status)}`;
    }
    const data = await apiFetch<any>(url);
    const list = Array.isArray(data) ? data : data?.content || [];
    return list.map((u: any) => ({
      id: u.id || u.userId,
      userId: u.userId,
      email: u.email,
      fullName: u.fullName || u.full_name || "Unknown",
      phone: u.phone,
      upiId: u.upiId || u.upi_id,
      role: u.role || "ROLE_CUSTOMER",
      kycStatus: u.kycStatus || "NOT_SUBMITTED",
      accountStatus: u.accountStatus || (u.active !== false ? "ACTIVE" : "SUSPENDED"),
      active: u.accountStatus ? u.accountStatus === "ACTIVE" : (u.active ?? true),
      createdAt: u.createdAt || u.created_at,
    }));
  },

  async updateUserStatus(userId: string, status: "ACTIVE" | "SUSPENDED" | "LOCKED" | string) {
    return apiFetch<any>(`/api/auth/admin/users/${userId}/status?status=${encodeURIComponent(status)}`, {
      method: "PUT",
    });
  },

  async updateUserKyc(userId: string, status: "APPROVED" | "REJECTED" | "PENDING" | string) {
    return apiFetch<any>(`/api/auth/admin/users/${userId}/kyc?status=${encodeURIComponent(status)}`, {
      method: "PUT",
    });
  },

  async getAdminKyc(params?: { page?: number | undefined; size?: number | undefined; status?: string | undefined }): Promise<KycItem[]> {
    const page = params?.page ?? 0;
    const size = params?.size ?? 50;
    let url = `/api/auth/admin/kyc?page=${page}&size=${size}`;
    if (params?.status) {
      url += `&status=${encodeURIComponent(params.status)}`;
    }
    const data = await apiFetch<any>(url);
    const list = Array.isArray(data) ? data : data?.content || [];
    return list.map((k: any) => ({
      id: k.id,
      userId: k.userId,
      docType: k.docType,
      docLast4: k.docLast4,
      status: k.status,
      remarks: k.remarks,
      reviewedBy: k.reviewedBy,
      submittedAt: k.submittedAt || k.createdAt,
      reviewedAt: k.reviewedAt,
      createdAt: k.createdAt,
    }));
  },

  async reviewKyc(kycId: string, decision: "APPROVED" | "REJECTED", remarks?: string) {
    let url = `/api/auth/admin/kyc/${kycId}/review?decision=${encodeURIComponent(decision)}`;
    if (remarks) {
      url += `&remarks=${encodeURIComponent(remarks)}`;
    }
    return apiFetch<any>(url, {
      method: "PUT",
    });
  },

  async getAdminTransactionSummary(from?: string, to?: string): Promise<TransactionSummary> {
    let url = "/api/transactions/admin/summary";
    const queryParts: string[] = [];
    if (from) queryParts.push(`from=${encodeURIComponent(from)}`);
    if (to) queryParts.push(`to=${encodeURIComponent(to)}`);
    if (queryParts.length > 0) {
      url += `?${queryParts.join("&")}`;
    }
    const data = await apiFetch<any>(url);
    const recent = Array.isArray(data?.recentTransactions)
      ? data.recentTransactions.map((t: any) => ({
          id: String(t.id),
          txn_ref: t.txnRef || t.txn_ref,
          user_id: t.userId || t.user_id,
          receiver_user_id: t.receiverUserId || t.receiver_user_id,
          receiver_upi_id: t.receiverUpiId || t.receiver_upi_id,
          sender_upi_id: t.senderUpiId || t.sender_upi_id,
          type: t.type,
          status: t.status,
          amount: Number(t.amount),
          description: t.description,
          category: t.requestedCategory || t.category || "OTHER",
          created_at: t.timestamp || t.createdAt || t.created_at || new Date().toISOString(),
        }))
      : [];

    return {
      date: data?.date,
      totalTransactions: Number(data?.totalTransactions ?? 0),
      totalVolume: Number(data?.totalVolume ?? 0),
      countByType: data?.countByType || {},
      volumeByType: data?.volumeByType || {},
      recentTransactions: recent,
    };
  },

  async getAdminAllTransactions(params?: {
    page?: number;
    size?: number;
    status?: string;
    type?: string;
    from?: string;
    to?: string;
  }): Promise<{ rows: Transaction[]; total: number }> {
    const page = params?.page ?? 0;
    const size = params?.size ?? 100;
    const q: string[] = [`page=${page}`, `size=${size}`];
    if (params?.status) q.push(`status=${encodeURIComponent(params.status)}`);
    if (params?.type) q.push(`type=${encodeURIComponent(params.type)}`);
    if (params?.from) q.push(`from=${encodeURIComponent(params.from)}`);
    if (params?.to) q.push(`to=${encodeURIComponent(params.to)}`);

    const data = await apiFetch<any>(`/api/transactions/admin/all?${q.join("&")}`);
    const items = Array.isArray(data) ? data : data?.content || [];
    const rows: Transaction[] = items.map((t: any) => ({
      id: String(t.id),
      txn_ref: t.txnRef || t.txn_ref,
      user_id: t.userId || t.user_id,
      receiver_user_id: t.receiverUserId || t.receiver_user_id || null,
      receiver_upi_id: t.receiverUpiId || t.receiver_upi_id || null,
      sender_upi_id: t.senderUpiId || t.sender_upi_id || null,
      operator: t.operator || null,
      mobile_number: t.mobileNumber || t.mobile_number || null,
      type: t.type,
      status: t.status,
      amount: Number(t.amount),
      description: t.description ?? null,
      category: t.requestedCategory || t.category || "OTHER",
      requested_category: t.requestedCategory || t.category || "OTHER",
      created_at: t.timestamp || t.createdAt || t.created_at || new Date().toISOString(),
    }));
    return { rows, total: rows.length };
  },

  async checkServicesHealth(): Promise<ServiceHealth[]> {
    const services = [
      { name: "Auth Service", key: "auth", path: "/api/auth/admin/users?page=0&size=1" },
      { name: "Transaction Service", key: "transaction", path: "/api/transactions/admin/summary" },
      { name: "Wallet Service", key: "wallet", path: "/api/wallets/me" },
      { name: "Expense Service", key: "expense", path: "/api/expenses" },
      { name: "Notification Service", key: "notification", path: "/api/notifications?limit=1" },
    ];

    const results = await Promise.all(
      services.map(async (svc) => {
        const start = performance.now();
        try {
          await apiFetch(svc.path);
          const latencyMs = Math.round(performance.now() - start);
          return {
            name: svc.name,
            key: svc.key,
            endpoint: svc.path,
            status: "UP" as const,
            latencyMs,
            lastChecked: new Date().toISOString(),
          };
        } catch (err: any) {
          const latencyMs = Math.round(performance.now() - start);
          // If wallet returns 404 WALLET_NOT_FOUND or valid API error, service is responsive and UP
          const isAlive =
            err?.message &&
            (err.message.includes("Wallet not found") ||
              err.message.includes("WALLET_NOT_FOUND") ||
              err.message.includes("404"));
          return {
            name: svc.name,
            key: svc.key,
            endpoint: svc.path,
            status: (isAlive ? "UP" : "DOWN") as "UP" | "DOWN",
            latencyMs,
            lastChecked: new Date().toISOString(),
            error: isAlive ? undefined : err?.message || "Service unreachable",
          };
        }
      })
    );

    return results;
  },
};
