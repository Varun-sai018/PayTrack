import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Field, FormMessage, NativeSelect } from "@/components/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, type MonthlyBudgetItem } from "@/lib/api";
import { CATEGORIES, CATEGORY_LABELS, categoryLabel, formatINR, formatMonthLabel, friendlyError, type Category } from "@/lib/paytrack";
import { cn } from "@/lib/utils";

export function BudgetsPanel({
  budgets,
  month,
}: {
  budgets: MonthlyBudgetItem[];
  month: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("FOOD");
  const [limitAmount, setLimitAmount] = useState("");
  const [error, setError] = useState("");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["expenses"] });

  const save = useMutation({
    mutationFn: (limit: number) => api.upsertBudget({ category, limitAmount: limit, month }),
    onSuccess: async () => {
      toast.success("Monthly budget saved");
      setOpen(false);
      setLimitAmount("");
      setError("");
      await refresh();
    },
    onError: (err) => setError(friendlyError(err, "Failed to save budget")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteBudget(id),
    onSuccess: async () => {
      toast.success("Budget removed");
      await refresh();
    },
    onError: (err) => toast.error(friendlyError(err, "Failed to delete budget")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const val = parseFloat(limitAmount);
    if (!val || Number.isNaN(val) || val < 1) {
      return setError("Budget limit must be at least ₹1.00");
    }
    save.mutate(val);
  };

  return (
    <Card>
      <CardHeader className="mb-4 flex-wrap gap-3">
        <div>
          <CardTitle>Monthly Category Budgets</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Track monthly caps for {formatMonthLabel(month, true)}; alerts trigger at 80% and 100%.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setError("");
            setLimitAmount("");
            setOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Set budget
        </Button>
      </CardHeader>

      {budgets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
          No budgets set for {formatMonthLabel(month, true)}. Click &ldquo;Set budget&rdquo; to add category spending caps.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {budgets.map((b) => {
            const exceeded = b.alertLevel === "EXCEEDED" || b.percentUsed >= 100;
            const warning = !exceeded && (b.alertLevel === "WARNING" || b.percentUsed >= 80);
            const barWidth = Math.min(100, Math.max(2, b.percentUsed));
            return (
              <div key={b.id} className="space-y-2.5 rounded-2xl border border-border p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{categoryLabel(b.category)}</span>
                    {exceeded ? (
                      <Badge variant="destructive" className="gap-1">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" /> 100%+ Exceeded
                      </Badge>
                    ) : warning ? (
                      <Badge variant="warning" className="gap-1">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" /> 80%+ Warning
                      </Badge>
                    ) : (
                      <Badge variant="success">On track</Badge>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${categoryLabel(b.category)} budget`}
                    onClick={() => remove.mutate(b.id)}
                    className="rounded-full p-1.5 text-subtle-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      exceeded ? "bg-destructive" : warning ? "bg-warning" : "bg-success",
                    )}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="num">
                    <strong className="text-foreground">{formatINR(b.spentAmount)}</strong> of {formatINR(b.limitAmount)}
                  </span>
                  <span className="num font-medium">{b.percentUsed.toFixed(1)}%</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Set Monthly Budget</DialogTitle>
            <DialogDescription>Set a spending cap for {formatMonthLabel(month, true)}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label htmlFor="budget-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Category</label>
              <NativeSelect id="budget-category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </NativeSelect>
            </div>
            <Field
              label="Monthly Limit (₹)"
              type="number"
              step="0.01"
              min="1"
              value={limitAmount}
              onChange={(e) => setLimitAmount(e.target.value)}
              placeholder="5000.00"
              required
            />
            {error && <FormMessage tone="error">{error}</FormMessage>}
            <div className="flex gap-3 pt-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={() => setOpen(false)} disabled={save.isPending}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" loading={save.isPending}>
                Save Budget
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
