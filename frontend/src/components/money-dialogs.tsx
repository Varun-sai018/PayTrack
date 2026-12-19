import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Camera, Check, Copy, Download, Keyboard, Lock, QrCode, Upload, Zap } from "lucide-react";
import { toast } from "sonner";

import { Field, FormMessage, NativeSelect } from "@/components/field";
import { QrCodeSvg } from "@/components/qr-code";
import { QrCameraScanner } from "@/components/qr-scanner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, type QrGenerateResult } from "@/lib/api";
import { decodeQrFromImageFile } from "@/lib/qr";
import {
  BILLER_CATEGORIES,
  BILLER_CATEGORY_LABELS,
  BILLER_PROVIDERS,
  CATEGORIES,
  CATEGORY_LABELS,
  OPERATORS,
  TRANSFER_MAX,
  TRANSFER_MIN,
  formatINR,
  friendlyError,
  parseUpiQrPayload,
  validateBillPay,
  validateMpin,
  validateQrPay,
  validateRecharge,
  validateTopup,
  validateTransfer,
  type BillerCategory,
  type Category,
  type Operator,
} from "@/lib/paytrack";
import { MONEY_QUERY_KEYS, profileQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

export function useInvalidateMoney() {
  const queryClient = useQueryClient();
  return () => Promise.all(MONEY_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey: [...queryKey] })));
}

export function useCloseAfterSuccess(success: string, onOpenChange: (open: boolean) => void, delay: number) {
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!success) return;
    const t = window.setTimeout(() => onOpenChangeRef.current(false), delay);
    return () => window.clearTimeout(t);
  }, [success, delay]);
}

const presetClass = "num flex-1 rounded-full border border-border bg-card px-2 py-2 text-xs font-medium text-foreground transition-colors hover:border-foreground";

export function MpinFieldSection({
  value,
  onChange,
  onClose,
}: {
  value: string;
  onChange: (next: string) => void;
  onClose: () => void;
}) {
  const { data: profile } = useQuery(profileQuery);
  const hasMpin = profile?.has_mpin ?? false;

  if (profile && !hasMpin) {
    return (
      <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-foreground">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium">
            <Lock className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            Wallet MPIN is not set yet
          </span>
          <Button variant="secondary" size="sm" asChild onClick={onClose}>
            <Link to="/settings">Set MPIN →</Link>
          </Button>
        </div>
        <p className="mt-1 text-muted-foreground">Configure a 4- or 6-digit PIN in Settings &gt; Security before sending money.</p>
      </div>
    );
  }

  return (
    <Field
      label="Wallet MPIN"
      type="password"
      inputMode="numeric"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      placeholder="4 or 6 digit PIN"
      required
    />
  );
}

export function TopupDialog({ open, onOpenChange }: DialogProps) {
  const invalidate = useInvalidateMoney();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useCloseAfterSuccess(success, onOpenChange, 2000);

  useEffect(() => {
    if (open) {
      setAmount("");
      setError("");
      setSuccess("");
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: async (value: number) => {
      return api.topup(value);
    },
    onSuccess: async (_data, value) => {
      setSuccess(`Successfully added ${formatINR(value)} to your wallet!`);
      setAmount("");
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "Failed to complete top-up")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const value = parseFloat(amount);
    const problem = validateTopup(value);
    if (problem) return setError(problem);
    mutation.mutate(value);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add money</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Amount (₹)" type="number" step="0.01" min="1.00" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500.00" required autoFocus />
          <div className="flex gap-2">
            {[100, 500, 1000, 2000].map((v) => (
              <button key={v} type="button" onClick={() => setAmount(String(v))} className={presetClass}>
                ₹{v}
              </button>
            ))}
          </div>
          <p className="rounded-xl bg-surface px-3.5 py-2.5 text-xs text-muted-foreground">Test mode — no real payment is taken. The amount is added straight to your wallet.</p>
          {success && <FormMessage tone="success">{success}</FormMessage>}
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" loading={mutation.isPending}>
              Add money
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TransferDialog({ open, onOpenChange }: DialogProps) {
  const invalidate = useInvalidateMoney();
  const { data: profile } = useQuery(profileQuery);
  const [form, setForm] = useState({ receiverUpiId: "", amount: "", note: "", category: "OTHER" as Category, mpin: "" });
  const [preview, setPreview] = useState<{ maskedName: string; kycApproved: boolean } | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  useCloseAfterSuccess(success, onOpenChange, 1800);

  useEffect(() => {
    if (open) {
      setForm({ receiverUpiId: "", amount: "", note: "", category: "OTHER", mpin: "" });
      setPreview(null);
      setError("");
      setSuccess("");
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [open]);

  const lookup = async () => {
    const upi = form.receiverUpiId.trim();
    if (!upi || !upi.includes("@paytrack")) {
      setPreview(null);
      return;
    }
    setLookupLoading(true);
    try {
      const match = await api.lookupUpi(upi);
      setLookupLoading(false);
      const maskedName = match?.maskedName || match?.masked_name;
      if (maskedName) {
        const kycStatus = match.kycStatus || match.kyc_status;
        setPreview({ maskedName, kycApproved: kycStatus === "APPROVED" });
        setError("");
      } else {
        setPreview(null);
        setError("User not found with this UPI ID");
      }
    } catch {
      setLookupLoading(false);
      setPreview(null);
      setError("User not found with this UPI ID");
    }
  };

  const mutation = useMutation({
    mutationFn: async (amount: number) => {
      return api.transfer({
        receiverUpiId: form.receiverUpiId.trim(),
        amount,
        note: form.note.trim(),
        category: form.category,
        mpin: form.mpin,
        idempotencyKey,
      });
    },
    onSuccess: async (data, amount) => {
      const ref = data?.txnRef || data?.txn_ref || "Success";
      setSuccess(`Payment of ${formatINR(amount)} sent successfully! (Ref: ${ref})`);
      setForm({ receiverUpiId: "", amount: "", note: "", category: "OTHER", mpin: "" });
      setPreview(null);
      setIdempotencyKey(crypto.randomUUID());
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "Transfer failed. Check your wallet balance.")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const amount = parseFloat(form.amount);
    const problem = validateTransfer(form.receiverUpiId, amount);
    if (problem) return setError(problem);
    if (profile?.has_mpin) {
      const pinErr = validateMpin(form.mpin);
      if (pinErr) return setError(pinErr);
    }
    mutation.mutate(amount);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send money</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Field
              label="To UPI ID"
              value={form.receiverUpiId}
              onChange={(e) => setForm({ ...form, receiverUpiId: e.target.value.toLowerCase() })}
              onBlur={() => void lookup()}
              placeholder="alice.sharma@paytrack"
              required
              autoFocus
            />
            {lookupLoading && <p className="mt-1 text-xs text-muted-foreground">Verifying recipient...</p>}
            {preview && preview.kycApproved && (
              <div className="mt-2 flex items-center justify-between rounded-xl bg-success/10 px-3.5 py-2.5 text-sm">
                <span className="text-muted-foreground">Paying</span>
                <span className="font-medium text-success">{preview.maskedName} ✓</span>
              </div>
            )}
            {preview && !preview.kycApproved && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium">Recipient KYC is pending — transfers cannot settle yet</p>
                  <p className="text-muted-foreground">Matched recipient: {preview.maskedName}</p>
                </div>
              </div>
            )}
          </div>
          <Field label="Amount (₹)" type="number" step="0.01" min="1.00" max="10000.00" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" required />
          <Field label="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Dinner, uber ride, rent..." />
          <div>
            <label htmlFor="transfer-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">
              Category
            </label>
            <NativeSelect id="transfer-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <MpinFieldSection value={form.mpin} onChange={(mpin) => setForm({ ...form, mpin })} onClose={() => onOpenChange(false)} />
          {success && <FormMessage tone="success">{success}</FormMessage>}
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" loading={mutation.isPending}>
              Pay now
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RechargeDialog({ open, onOpenChange }: DialogProps) {
  const invalidate = useInvalidateMoney();
  const { data: profile } = useQuery(profileQuery);
  const [form, setForm] = useState<{ mobileNumber: string; operator: Operator; amount: string; mpin: string }>({
    mobileNumber: "",
    operator: "JIO",
    amount: "",
    mpin: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  useCloseAfterSuccess(success, onOpenChange, 1800);

  useEffect(() => {
    if (open) {
      setForm({ mobileNumber: "", operator: "JIO", amount: "", mpin: "" });
      setError("");
      setSuccess("");
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: async (amount: number) => {
      return api.recharge({
        mobileNumber: form.mobileNumber,
        operator: form.operator,
        amount,
        mpin: form.mpin,
        idempotencyKey,
      });
    },
    onSuccess: async (_data, amount) => {
      setSuccess(`Recharge of ${formatINR(amount)} for ${form.mobileNumber} was successful!`);
      setForm({ mobileNumber: "", operator: "JIO", amount: "", mpin: "" });
      setIdempotencyKey(crypto.randomUUID());
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "Recharge failed. Please check your balance.")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const amount = parseFloat(form.amount);
    const problem = validateRecharge(form.mobileNumber, amount);
    if (problem) return setError(problem);
    if (profile?.has_mpin) {
      const pinErr = validateMpin(form.mpin);
      if (pinErr) return setError(pinErr);
    }
    mutation.mutate(amount);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mobile recharge</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Mobile number" type="tel" inputMode="numeric" value={form.mobileNumber} onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })} placeholder="9876543210" required autoFocus />
          <div>
            <p className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Operator</p>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Operator">
              {OPERATORS.map((op) => (
                <button
                  key={op}
                  type="button"
                  role="radio"
                  aria-checked={form.operator === op}
                  onClick={() => setForm({ ...form, operator: op })}
                  className={cn(
                    "rounded-xl border py-2.5 text-xs font-semibold transition-all",
                    form.operator === op ? "border-ink bg-ink text-ink-foreground" : "border-border bg-card text-foreground hover:border-border-strong",
                  )}
                >
                  {op}
                </button>
              ))}
            </div>
          </div>
          <Field label="Amount (₹)" type="number" step="1" min="10" max="2000" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="299" required />
          <div className="flex gap-2">
            {[199, 299, 499, 719].map((v) => (
              <button key={v} type="button" onClick={() => setForm({ ...form, amount: String(v) })} className={presetClass}>
                ₹{v}
              </button>
            ))}
          </div>
          <MpinFieldSection value={form.mpin} onChange={(mpin) => setForm({ ...form, mpin })} onClose={() => onOpenChange(false)} />
          {success && <FormMessage tone="success">{success}</FormMessage>}
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" loading={mutation.isPending}>
              Recharge
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MyQrDialog({ open, onOpenChange }: DialogProps) {
  const [fixedAmount, setFixedAmount] = useState("");
  const [qrData, setQrData] = useState<QrGenerateResult | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const svgWrapRef = useRef<HTMLDivElement | null>(null);

  const generateMutation = useMutation({
    mutationFn: async (amount: number | null) => api.generateQr(amount),
    onSuccess: (data) => {
      setQrData(data);
      setError("");
    },
    onError: (err) => setError(friendlyError(err, "Could not generate UPI QR code")),
  });

  useEffect(() => {
    if (open) {
      setFixedAmount("");
      setError("");
      setCopied(false);
      generateMutation.mutate(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const applyAmount = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmed = fixedAmount.trim();
    if (!trimmed) {
      generateMutation.mutate(null);
      return;
    }
    const amt = parseFloat(trimmed);
    if (!amt || Number.isNaN(amt) || amt < TRANSFER_MIN || amt > TRANSFER_MAX) {
      setError(`Amount must be between ₹${TRANSFER_MIN}.00 and ₹${TRANSFER_MAX.toLocaleString("en-IN")}.00`);
      return;
    }
    generateMutation.mutate(amt);
  };

  const resetOpenAmount = () => {
    setFixedAmount("");
    setError("");
    generateMutation.mutate(null);
  };

  const copyPayload = async () => {
    if (!qrData?.qrPayload) return;
    try {
      await navigator.clipboard.writeText(qrData.qrPayload);
      setCopied(true);
      toast.success("QR payment link copied");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy — select the QR link manually");
    }
  };

  const downloadSvg = () => {
    const svg = svgWrapRef.current?.querySelector("svg");
    if (!svg || !qrData) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${qrData.upiId || "paytrack"}-qr.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>My PayTrack QR</DialogTitle>
          <DialogDescription>Anyone on PayTrack can scan or paste this link to pay your wallet directly.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {qrData ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface/60 p-5 text-center">
              <div ref={svgWrapRef}>
                <QrCodeSvg value={qrData.qrPayload} size={196} label={`QR code for ${qrData.upiId}`} />
              </div>
              <div>
                <p className="font-semibold text-foreground">{qrData.receiverName}</p>
                <p className="font-mono text-xs text-muted-foreground">{qrData.upiId}</p>
                {qrData.amount !== null && (
                  <p className="num mt-1 inline-block rounded-full bg-highlight px-2.5 py-0.5 text-xs font-semibold text-highlight-foreground">
                    Fixed request: {formatINR(qrData.amount)}
                  </p>
                )}
              </div>
              <div className="w-full rounded-xl border border-border bg-card px-3 py-2 text-left font-mono text-[11px] break-all text-muted-foreground">
                {qrData.qrPayload}
              </div>
              <div className="flex w-full gap-2">
                <Button type="button" variant="secondary" size="sm" className="flex-1" onClick={() => void copyPayload()}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy QR link"}
                </Button>
                <Button type="button" variant="outline" size="sm" className="flex-1" onClick={downloadSvg}>
                  <Download className="h-3.5 w-3.5" /> Download SVG
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex h-52 items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
              {generateMutation.isPending ? "Generating QR code..." : "Unable to load QR code"}
            </div>
          )}

          <form onSubmit={applyAmount} className="space-y-3 border-t border-border pt-4">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Field
                  label="Fixed amount (optional, ₹)"
                  type="number"
                  step="0.01"
                  min="1.00"
                  max="10000.00"
                  value={fixedAmount}
                  onChange={(e) => setFixedAmount(e.target.value)}
                  placeholder="Any amount"
                />
              </div>
              <Button type="submit" size="default" loading={generateMutation.isPending}>
                Set amount
              </Button>
              {qrData?.amount !== null && (
                <Button type="button" variant="ghost" size="default" onClick={resetOpenAmount} disabled={generateMutation.isPending}>
                  Clear
                </Button>
              )}
            </div>
            {error && <FormMessage tone="error">{error}</FormMessage>}
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function QrPayDialog({ open, onOpenChange }: DialogProps) {
  const invalidate = useInvalidateMoney();
  const { data: profile } = useQuery(profileQuery);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<"camera" | "manual">("camera");
  const [scanWarning, setScanWarning] = useState("");
  const [uploadingQr, setUploadingQr] = useState(false);
  const [form, setForm] = useState({ qrPayload: "", amount: "", note: "", category: "OTHER" as Category, mpin: "" });
  const [verifiedReceiver, setVerifiedReceiver] = useState<string | null>(null);
  const [verifiedKycApproved, setVerifiedKycApproved] = useState(true);
  const [lookupError, setLookupError] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  useCloseAfterSuccess(success, onOpenChange, 1800);

  const parsed = useMemo(() => parseUpiQrPayload(form.qrPayload), [form.qrPayload]);
  const lockedAmount = parsed?.amount !== null && parsed?.amount !== undefined && !Number.isNaN(parsed.amount) ? parsed.amount : null;

  useEffect(() => {
    if (open) {
      setInputMode("camera");
      setScanWarning("");
      setForm({ qrPayload: "", amount: "", note: "", category: "OTHER", mpin: "" });
      setVerifiedReceiver(null);
      setVerifiedKycApproved(true);
      setLookupError("");
      setError("");
      setSuccess("");
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [open]);

  const handleScannedPayload = (rawPayload: string) => {
    const trimmed = rawPayload.trim();
    const detected = parseUpiQrPayload(trimmed);
    if (!detected || !detected.upiId.endsWith("@paytrack")) {
      setScanWarning("Scanned QR is not a PayTrack payment code (expected upi://pay?pa=...@paytrack).");
      return;
    }
    setScanWarning("");
    setError("");
    setForm((prev) => ({ ...prev, qrPayload: trimmed }));
    setInputMode("manual");
    toast.success("QR code scanned");
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(50);
    }
  };

  useEffect(() => {
    if (!parsed) {
      setVerifiedReceiver(null);
      setVerifiedKycApproved(true);
      setLookupError("");
      return;
    }
    if (lockedAmount !== null) {
      setForm((prev) => ({ ...prev, amount: lockedAmount.toFixed(2) }));
    }
    if (!parsed.upiId.endsWith("@paytrack")) {
      setVerifiedReceiver(null);
      return;
    }
    let cancelled = false;
    setLookupLoading(true);
    setLookupError("");
    api
      .lookupUpi(parsed.upiId)
      .then((match) => {
        if (cancelled) return;
        setLookupLoading(false);
        const name = match?.maskedName || match?.masked_name || parsed.receiverName;
        if (name) {
          const kycStatus = match?.kycStatus || match?.kyc_status;
          setVerifiedReceiver(name);
          setVerifiedKycApproved(!kycStatus || kycStatus === "APPROVED");
          setLookupError("");
        } else {
          setVerifiedReceiver(null);
          setLookupError("Receiver UPI ID not found");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLookupLoading(false);
        setVerifiedReceiver(null);
        setLookupError("Receiver UPI ID not found");
      });
    return () => {
      cancelled = true;
    };
  }, [parsed?.upiId, lockedAmount]);

  const mutation = useMutation({
    mutationFn: async (amount: number) =>
      api.payQr({
        qrPayload: form.qrPayload.trim(),
        amount,
        note: form.note.trim(),
        category: form.category,
        mpin: form.mpin,
        idempotencyKey,
      }),
    onSuccess: async (data, amount) => {
      const ref = data?.txnRef || data?.txn_ref || "Success";
      setSuccess(`QR payment of ${formatINR(amount)} completed! (Ref: ${ref})`);
      setForm({ qrPayload: "", amount: "", note: "", category: "OTHER", mpin: "" });
      setVerifiedReceiver(null);
      setIdempotencyKey(crypto.randomUUID());
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "QR payment failed. Check the QR payload and your balance.")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const effectiveAmount = lockedAmount !== null ? lockedAmount : parseFloat(form.amount);
    const problem = validateQrPay(form.qrPayload, effectiveAmount);
    if (problem) return setError(problem);
    if (profile?.has_mpin) {
      const pinErr = validateMpin(form.mpin);
      if (pinErr) return setError(pinErr);
    }
    mutation.mutate(effectiveAmount);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-4 w-4" aria-hidden="true" />
            Pay via UPI QR
          </DialogTitle>
          <DialogDescription>
            {inputMode === "camera"
              ? "Scan a PayTrack QR code using your camera or upload a QR image."
              : "Review the scanned PayTrack QR or paste/upload a QR payment link."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
          <button
            type="button"
            onClick={() => {
              setScanWarning("");
              setInputMode("camera");
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition",
              inputMode === "camera"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Scan Camera
          </button>
          <button
            type="button"
            onClick={() => setInputMode("manual")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition",
              inputMode === "manual"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            Paste / Upload
          </button>
        </div>

        {inputMode === "camera" ? (
          <QrCameraScanner
            active={open && inputMode === "camera"}
            onScan={handleScannedPayload}
            warning={scanWarning}
            onSwitchToManual={() => setInputMode("manual")}
          />
        ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="qr-payload-input" className="text-[13px] font-medium text-muted-foreground">
                QR Payload
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/*,.svg"
                  className="hidden"
                  aria-label="Upload QR code image"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setUploadingQr(true);
                    setError("");
                    try {
                      const decoded = await decodeQrFromImageFile(file);
                      handleScannedPayload(decoded);
                      const check = parseUpiQrPayload(decoded);
                      if (!check || !check.upiId.endsWith("@paytrack")) {
                        setError("Selected image is not a valid PayTrack QR code");
                      }
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not read QR from image");
                    } finally {
                      setUploadingQr(false);
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  loading={uploadingQr}
                  onClick={() => uploadInputRef.current?.click()}
                >
                  <Upload className="h-3 w-3" /> Upload image
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setScanWarning("");
                    setInputMode("camera");
                  }}
                >
                  <Camera className="h-3 w-3" /> {form.qrPayload ? "Rescan" : "Camera"}
                </Button>
              </div>
            </div>
            <Input
              id="qr-payload-input"
              value={form.qrPayload}
              onChange={(e) => setForm({ ...form, qrPayload: e.target.value })}
              placeholder="upi://pay?pa=alice.sharma@paytrack&pn=Alice Sharma&am=250.00&cu=INR"
              required
            />
            {lookupLoading && <p className="mt-1 text-xs text-muted-foreground">Verifying QR recipient...</p>}
            {parsed && verifiedReceiver && (
              <div
                className={cn(
                  "mt-2 flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm",
                  verifiedKycApproved ? "bg-success/10" : "border border-warning/30 bg-warning/10",
                )}
              >
                <div>
                  {verifiedKycApproved ? (
                    <p className="font-medium text-success">{verifiedReceiver} ✓</p>
                  ) : (
                    <p className="font-medium text-warning">
                      {verifiedReceiver} — Recipient KYC is pending — transfers cannot settle yet
                    </p>
                  )}
                  <p className="font-mono text-xs text-muted-foreground">{parsed.upiId}</p>
                </div>
                {lockedAmount !== null && <span className="num font-semibold text-foreground">{formatINR(lockedAmount)}</span>}
              </div>
            )}
            {lookupError && <p className="mt-1 text-xs text-destructive">{lookupError}</p>}
          </div>

          <Field
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="1.00"
            max="10000.00"
            value={lockedAmount !== null ? lockedAmount.toFixed(2) : form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            placeholder="0.00"
            readOnly={lockedAmount !== null}
            {...(lockedAmount !== null ? { hint: "Fixed by the QR code" } : {})}
            required
          />
          <Field label="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Coffee, lunch, bill split..." />
          <div>
            <label htmlFor="qr-pay-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">
              Category
            </label>
            <NativeSelect id="qr-pay-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <MpinFieldSection value={form.mpin} onChange={(mpin) => setForm({ ...form, mpin })} onClose={() => onOpenChange(false)} />

          {success && <FormMessage tone="success">{success}</FormMessage>}
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" loading={mutation.isPending}>
              Pay QR
            </Button>
          </div>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function BillPayDialog({ open, onOpenChange }: DialogProps) {
  const invalidate = useInvalidateMoney();
  const { data: profile } = useQuery(profileQuery);
  const [form, setForm] = useState<{
    billerCategory: BillerCategory;
    providerName: string;
    consumerNumber: string;
    amount: string;
    mpin: string;
  }>({
    billerCategory: "ELECTRICITY",
    providerName: BILLER_PROVIDERS.ELECTRICITY[0] ?? "Tata Power",
    consumerNumber: "",
    amount: "",
    mpin: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  useCloseAfterSuccess(success, onOpenChange, 1800);

  useEffect(() => {
    if (open) {
      setForm({
        billerCategory: "ELECTRICITY",
        providerName: BILLER_PROVIDERS.ELECTRICITY[0] ?? "Tata Power",
        consumerNumber: "",
        amount: "",
        mpin: "",
      });
      setError("");
      setSuccess("");
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: async (amount: number) =>
      api.payBill({
        billerCategory: form.billerCategory,
        providerName: form.providerName,
        consumerNumber: form.consumerNumber,
        amount,
        mpin: form.mpin,
        idempotencyKey,
      }),
    onSuccess: async (data, amount) => {
      const ref = data?.billerRef || data?.txnRef || "Paid";
      setSuccess(`Paid ${formatINR(amount)} to ${form.providerName} (${ref})!`);
      setForm({
        billerCategory: "ELECTRICITY",
        providerName: BILLER_PROVIDERS.ELECTRICITY[0] ?? "Tata Power",
        consumerNumber: "",
        amount: "",
        mpin: "",
      });
      setIdempotencyKey(crypto.randomUUID());
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "Bill payment failed. Check your balance and details.")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const amount = parseFloat(form.amount);
    const problem = validateBillPay(form.billerCategory, form.providerName, form.consumerNumber, amount);
    if (problem) return setError(problem);
    if (profile?.has_mpin) {
      const pinErr = validateMpin(form.mpin);
      if (pinErr) return setError(pinErr);
    }
    mutation.mutate(amount);
  };

  const providers = BILLER_PROVIDERS[form.billerCategory];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-4 w-4" aria-hidden="true" />
            Pay Utility Bill
          </DialogTitle>
          <DialogDescription>Settle electricity, DTH, or broadband bills directly from your wallet.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <p className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Bill Category</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bill Category">
              {BILLER_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="radio"
                  aria-checked={form.billerCategory === cat}
                  onClick={() =>
                    setForm({
                      ...form,
                      billerCategory: cat,
                      providerName: BILLER_PROVIDERS[cat][0] ?? "",
                    })
                  }
                  className={cn(
                    "rounded-xl border py-2 text-xs font-semibold transition-all",
                    form.billerCategory === cat ? "border-ink bg-ink text-ink-foreground" : "border-border bg-card text-foreground hover:border-border-strong",
                  )}
                >
                  {BILLER_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Field
              label="Provider"
              value={form.providerName}
              onChange={(e) => setForm({ ...form, providerName: e.target.value })}
              placeholder="Select or enter provider"
              required
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {providers.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setForm({ ...form, providerName: p })}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    form.providerName === p ? "border-foreground bg-surface text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <Field
            label="Consumer / Account Number"
            value={form.consumerNumber}
            onChange={(e) => setForm({ ...form, consumerNumber: e.target.value.toUpperCase() })}
            placeholder="e.g. TPWR982341"
            required
          />

          <Field
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="10"
            max="10000"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            placeholder="499.00"
            required
          />
          <div className="flex gap-2">
            {[499, 999, 1499, 2499].map((v) => (
              <button key={v} type="button" onClick={() => setForm({ ...form, amount: String(v) })} className={presetClass}>
                ₹{v}
              </button>
            ))}
          </div>

          <MpinFieldSection value={form.mpin} onChange={(mpin) => setForm({ ...form, mpin })} onClose={() => onOpenChange(false)} />
          {success && <FormMessage tone="success">{success}</FormMessage>}
          {error && <FormMessage tone="error">{error}</FormMessage>}

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" loading={mutation.isPending}>
              Pay Bill
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
