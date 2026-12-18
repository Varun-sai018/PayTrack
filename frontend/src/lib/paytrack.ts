// PayTrack business rules and formatting, shared by the UI.
// The same limits are enforced again inside the database money functions.

export const TRANSFER_MIN = 1;
export const TRANSFER_MAX = 10000;
export const RECHARGE_MIN = 10;
export const RECHARGE_MAX = 2000;
export const TOPUP_MIN = 1;
export const UPI_SUFFIX = "@paytrack";
export const OPERATORS = ["JIO", "AIRTEL", "VI", "BSNL"] as const;
export type Operator = (typeof OPERATORS)[number];

export const BILLER_CATEGORIES = ["ELECTRICITY", "DTH", "BROADBAND"] as const;
export type BillerCategory = (typeof BILLER_CATEGORIES)[number];

export const BILLER_CATEGORY_LABELS: Record<BillerCategory, string> = {
  ELECTRICITY: "Electricity",
  DTH: "DTH",
  BROADBAND: "Broadband",
};

export const BILLER_PROVIDERS: Record<BillerCategory, readonly string[]> = {
  ELECTRICITY: ["Tata Power", "BESCOM", "MSEDCL", "BSES Rajdhani"],
  DTH: ["Tata Play", "Airtel Digital TV", "Dish TV", "Sun Direct"],
  BROADBAND: ["JioFiber", "Airtel Xstream", "ACT Fibernet", "BSNL Bharat Fiber"],
};

export const CATEGORY_LABELS = {
  FOOD: "Food",
  TRANSPORT: "Travel",
  HOUSING: "Housing",
  ENTERTAINMENT: "Entertainment",
  UTILITIES: "Bills & Recharges",
  HEALTHCARE: "Health",
  SHOPPING: "Shopping",
  EDUCATION: "Education",
  OTHER: "Others",
} as const;
export type Category = keyof typeof CATEGORY_LABELS;
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];

export function categoryLabel(category: string | null | undefined): string {
  if (!category) return "Others";
  return (CATEGORY_LABELS as Record<string, string>)[category] ?? category;
}

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === "") return "₹0.00";
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  if (Number.isNaN(num)) return "₹0.00";
  return inr.format(num);
}

export function upiFromPhone(phone: string | null | undefined): string | null {
  return phone ? `${phone}${UPI_SUFFIX}` : null;
}

/** Indian mobile number used for the UPI ID: 10 digits, starting 6–9. */
export function isValidIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone);
}

/** Each validator returns an error message, or null when the input is valid. */
export function validateTransfer(receiverUpiId: string, amount: number): string | null {
  if (!amount || Number.isNaN(amount) || amount < TRANSFER_MIN || amount > TRANSFER_MAX) {
    return "Amount must be between ₹1.00 and ₹10,000.00";
  }
  if (!receiverUpiId.trim().toLowerCase().endsWith(UPI_SUFFIX)) {
    return "UPI ID must end with @paytrack";
  }
  return null;
}

export function validateRecharge(mobile: string, amount: number): string | null {
  if (!amount || Number.isNaN(amount) || amount < RECHARGE_MIN || amount > RECHARGE_MAX) {
    return "Recharge amount must be between ₹10.00 and ₹2,000.00";
  }
  if (!/^\d{10}$/.test(mobile)) {
    return "Mobile number must be exactly 10 digits";
  }
  return null;
}

export function validateBillPay(billerCategory: string, providerName: string, consumerNumber: string, amount: number): string | null {
  if (!BILLER_CATEGORIES.includes(billerCategory as BillerCategory)) {
    return "Please select a valid biller category";
  }
  if (!providerName.trim()) {
    return "Provider name is required";
  }
  if (!/^[A-Za-z0-9-]{6,24}$/.test(consumerNumber.trim())) {
    return "Consumer number must be 6 to 24 letters, digits, or hyphens";
  }
  if (!amount || Number.isNaN(amount) || amount < RECHARGE_MIN || amount > TRANSFER_MAX) {
    return "Bill amount must be between ₹10.00 and ₹10,000.00";
  }
  return null;
}

export function validateTopup(amount: number): string | null {
  if (!amount || Number.isNaN(amount) || amount < TOPUP_MIN) {
    return "Minimum top-up amount is ₹1.00";
  }
  return null;
}

export function validatePassword(password: string, confirm: string): string | null {
  if (password !== confirm) return "Passwords do not match";
  if (password.length < 8) return "Password must be at least 8 characters";
  return null;
}

export function validateMpin(mpin: string, confirm?: string): string | null {
  const trimmed = mpin.trim();
  if (!/^(\d{4}|\d{6})$/.test(trimmed)) {
    return "Wallet MPIN must be 4 or 6 digits";
  }
  if (confirm !== undefined && trimmed !== confirm.trim()) {
    return "Wallet MPIN values do not match";
  }
  return null;
}

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function friendlyError(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const msg = String((error as { message: unknown }).message);
    if (msg) return msg;
  }
  return fallback;
}

type TxnLike = {
  user_id: string;
  type: string;
  receiver_upi_id?: string | null | undefined;
  sender_upi_id?: string | null | undefined;
  operator?: string | null | undefined;
  mobile_number?: string | null | undefined;
  description?: string | null | undefined;
};

/** Money leaves the wallet when the signed-in user started the transaction. */
export function isDebitFor(txn: Pick<TxnLike, "user_id">, userId: string): boolean {
  return txn.user_id === userId;
}

export function txnCounterparty(txn: TxnLike, userId: string): string {
  if (!isDebitFor(txn, userId)) return txn.sender_upi_id ?? "PayTrack user";
  if (txn.type === "RECHARGE") return `${txn.operator ?? ""} • ${txn.mobile_number ?? ""}`.trim();
  if (txn.type === "BILL") return txn.description ?? "Utility bill";
  return txn.receiver_upi_id ?? txn.description ?? "Transfer";
}

export interface ParsedUpiQr {
  upiId: string;
  receiverName: string | null;
  amount: number | null;
  currency: string | null;
}

export function parseUpiQrPayload(raw: string): ParsedUpiQr | null {
  const trimmed = raw.trim();
  if (!/^upi:\/\/pay\?/i.test(trimmed)) return null;
  const qIdx = trimmed.indexOf("?");
  if (qIdx < 0) return null;
  const params = new URLSearchParams(trimmed.slice(qIdx + 1));
  const upiId = (params.get("pa") ?? "").trim().toLowerCase();
  if (!upiId) return null;
  const receiverName = params.get("pn")?.trim() || null;
  const amRaw = params.get("am")?.trim();
  let amount: number | null = null;
  if (amRaw) {
    const parsed = Number(amRaw);
    amount = Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  const currency = params.get("cu")?.trim().toUpperCase() || null;
  return { upiId, receiverName, amount, currency };
}

export function validateQrPay(qrPayload: string, amount?: number): string | null {
  const parsed = parseUpiQrPayload(qrPayload);
  if (!parsed) {
    return "Enter a valid UPI QR payload starting with upi://pay?pa=...";
  }
  if (!parsed.upiId.endsWith(UPI_SUFFIX)) {
    return "UPI ID must end with @paytrack";
  }
  if (parsed.currency !== "INR") {
    return "QR currency must be INR";
  }
  if (parsed.amount !== null) {
    if (Number.isNaN(parsed.amount) || parsed.amount < TRANSFER_MIN || parsed.amount > TRANSFER_MAX) {
      return "QR amount must be between ₹1.00 and ₹10,000.00";
    }
    if (amount !== undefined && !Number.isNaN(amount) && Math.abs(amount - parsed.amount) > 0.001) {
      return "Entered amount does not match the QR code amount";
    }
    return null;
  }
  if (amount === undefined || Number.isNaN(amount) || amount < TRANSFER_MIN || amount > TRANSFER_MAX) {
    return "Amount must be between ₹1.00 and ₹10,000.00";
  }
  return null;
}

export function formatMonthLabel(ym: string, withYear = false): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return ym;
  return new Date(year, monthIdx, 1).toLocaleDateString("en-IN", {
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}
