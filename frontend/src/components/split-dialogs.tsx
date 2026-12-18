import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

import { Field, FormMessage, NativeSelect } from "@/components/field";
import { MpinFieldSection, useCloseAfterSuccess, useInvalidateMoney } from "@/components/money-dialogs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { api, type OwedSplitShare } from "@/lib/api";
import { CATEGORIES, CATEGORY_LABELS, formatINR, friendlyError, validateMpin, type Category } from "@/lib/paytrack";
import { profileQuery } from "@/lib/queries";

export type SplitSeed = {
  expenseId?: number | undefined;
  title: string;
  totalAmount: number;
  category: Category;
};

type SplitRow = { upiId: string; amount: string };

export function SplitBillDialog({
  open,
  onOpenChange,
  seed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed?: SplitSeed | null;
}) {
  const invalidate = useInvalidateMoney();
  const [title, setTitle] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [category, setCategory] = useState<Category>("OTHER");
  const [equalSplit, setEqualSplit] = useState(true);
  const [includeCreator, setIncludeCreator] = useState(true);
  const [rows, setRows] = useState<SplitRow[]>([{ upiId: "", amount: "" }]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setTitle(seed?.title ?? "");
      setTotalAmount(seed ? String(seed.totalAmount) : "");
      setCategory(seed?.category ?? "OTHER");
      setEqualSplit(true);
      setIncludeCreator(true);
      setRows([{ upiId: "", amount: "" }]);
      setError("");
    }
  }, [open, seed]);

  const mutation = useMutation({
    mutationFn: async () => {
      const total = parseFloat(totalAmount);
      return api.createSplit({
        title: title.trim(),
        totalAmount: total,
        category,
        ...(seed?.expenseId ? { expenseId: seed.expenseId } : {}),
        includeCreatorInEqualSplit: includeCreator,
        participants: rows.map((r) => ({
          upiId: r.upiId.trim().toLowerCase(),
          ...(!equalSplit ? { amount: parseFloat(r.amount) } : {}),
        })),
      });
    },
    onSuccess: async () => {
      toast.success("Split bill created");
      onOpenChange(false);
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "Failed to create split bill")),
  });

  const parsedTotal = parseFloat(totalAmount);
  const divisor = includeCreator ? rows.length + 1 : rows.length;
  const previewShare = Number.isFinite(parsedTotal) && parsedTotal > 0 && divisor > 0 ? parsedTotal / divisor : 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!title.trim()) return setError("Split title is required");
    if (!parsedTotal || Number.isNaN(parsedTotal) || parsedTotal < 2) return setError("Total amount must be at least ₹2.00");
    for (const row of rows) {
      if (!row.upiId.trim().toLowerCase().endsWith("@paytrack")) {
        return setError("Every participant UPI ID must end with @paytrack");
      }
      if (!equalSplit) {
        const share = parseFloat(row.amount);
        if (!share || Number.isNaN(share) || share < 1) {
          return setError("Every custom share must be at least ₹1.00");
        }
      }
    }
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" aria-hidden="true" />
            Split Bill Across @paytrack
          </DialogTitle>
          <DialogDescription>Share a bill or expense; friends receive an actionable Pay Share request.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner, cab ride, Wi-Fi bill..." required />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Total Amount (₹)" type="number" step="0.01" min="2" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} placeholder="600.00" required />
            <div>
              <label htmlFor="split-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Category</label>
              <NativeSelect id="split-category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/60 px-3.5 py-2.5 text-xs">
            <label className="flex items-center gap-2 font-medium text-foreground">
              <Switch checked={equalSplit} onCheckedChange={setEqualSplit} aria-label="Split equally" />
              Split equally
            </label>
            {equalSplit && (
              <label className="flex items-center gap-2 text-muted-foreground">
                <Switch checked={includeCreator} onCheckedChange={setIncludeCreator} aria-label="Include my share" />
                Include my share ({divisor} people)
              </label>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-muted-foreground">Participants</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setRows([...rows, { upiId: "", amount: "" }])}>
                <Plus className="h-3.5 w-3.5" /> Add person
              </Button>
            </div>
            {rows.map((row, idx) => (
              <div key={idx} className="flex items-end gap-2">
                <div className="flex-1">
                  <Field
                    label={idx === 0 ? "UPI ID" : ""}
                    value={row.upiId}
                    onChange={(e) => {
                      const next = [...rows];
                      next[idx] = { ...row, upiId: e.target.value.toLowerCase() };
                      setRows(next);
                    }}
                    placeholder="alice.sharma@paytrack"
                    required
                  />
                </div>
                {!equalSplit && (
                  <div className="w-28">
                    <Field
                      label={idx === 0 ? "Share (₹)" : ""}
                      type="number"
                      step="0.01"
                      min="1"
                      value={row.amount}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...row, amount: e.target.value };
                        setRows(next);
                      }}
                      placeholder="150"
                      required
                    />
                  </div>
                )}
                {rows.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove participant"
                    onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          {equalSplit && previewShare > 0 && (
            <p className="rounded-xl bg-surface px-3.5 py-2 text-xs text-muted-foreground">
              Each participant pays <span className="num font-semibold text-foreground">{formatINR(previewShare)}</span>
            </p>
          )}

          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>Cancel</Button>
            <Button type="submit" className="flex-1" loading={mutation.isPending}>Create Split</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SettleSplitDialog({
  share,
  onOpenChange,
}: {
  share: OwedSplitShare | null;
  onOpenChange: (open: boolean) => void;
}) {
  const invalidate = useInvalidateMoney();
  const { data: profile } = useQuery(profileQuery);
  const [mpin, setMpin] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  useCloseAfterSuccess(success, onOpenChange, 1800);

  useEffect(() => {
    if (share) {
      setMpin("");
      setError("");
      setSuccess("");
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [share?.shareId]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!share) throw new Error("No share selected");
      const transfer = await api.transfer({
        receiverUpiId: share.creatorUpiId,
        amount: share.shareAmount,
        note: `Split settlement: ${share.title}`,
        category: share.category,
        mpin,
        idempotencyKey,
      });
      const txnRef = transfer?.txnRef || transfer?.txn_ref;
      if (!txnRef) throw new Error("Missing settlement transaction reference");
      return api.settleSplitShare(share.shareId, txnRef);
    },
    onSuccess: async () => {
      if (share) setSuccess(`Paid ${formatINR(share.shareAmount)} to ${share.creatorUpiId}!`);
      setMpin("");
      toast.success("Split share paid");
      await invalidate();
    },
    onError: (err) => setError(friendlyError(err, "Failed to pay split share")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (profile?.has_mpin) {
      const pinErr = validateMpin(mpin);
      if (pinErr) return setError(pinErr);
    }
    mutation.mutate();
  };

  return (
    <Dialog open={share !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Pay Split Share</DialogTitle>
          <DialogDescription>Transfer your owed share to settle this split bill.</DialogDescription>
        </DialogHeader>
        {share && (
          <form onSubmit={submit} className="space-y-4">
            <div className="rounded-xl border border-border bg-surface/60 p-4 text-sm">
              <p className="font-medium text-foreground">{share.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pay to <span className="font-mono text-foreground">{share.creatorUpiId}</span> ({share.creatorName})
              </p>
              <p className="num mt-2 font-display text-2xl font-semibold text-foreground">{formatINR(share.shareAmount)}</p>
            </div>

            <MpinFieldSection value={mpin} onChange={setMpin} onClose={() => onOpenChange(false)} />
            {success && <FormMessage tone="success">{success}</FormMessage>}
            {error && <FormMessage tone="error">{error}</FormMessage>}

            <div className="flex gap-3 pt-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" loading={mutation.isPending}>
                Pay {formatINR(share.shareAmount)}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
