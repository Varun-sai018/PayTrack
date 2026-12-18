import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus, RefreshCw, Sparkles, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

import { Field, FormMessage, NativeSelect } from "@/components/field";
import { Amount, EmptyState, SpendingBar, categoryTone } from "@/components/activity";
import { BudgetsPanel } from "@/components/budgets-panel";
import { ExpenseCharts } from "@/components/expense-charts";
import { PageHeader, PageSkeleton, SectionLabel } from "@/components/page-header";
import { RulesDialog } from "@/components/rules-dialog";
import { SettleSplitDialog, SplitBillDialog, type SplitSeed } from "@/components/split-dialogs";
import { SplitsPanel } from "@/components/splits-panel";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, type OwedSplitShare } from "@/lib/api";
import { CATEGORIES, CATEGORY_LABELS, categoryLabel, formatDate, formatINR, friendlyError, type Category } from "@/lib/paytrack";
import {
  expenseBudgetsQuery,
  expenseMonthlySummaryQuery,
  expensesQuery,
  expenseSplitsQuery,
  expenseSummaryQuery,
  expenseTrendQuery,
  type Expense,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — PayTrack" },
      { name: "description", content: "Automatic spending categories and a manual expense tracker." },
      { property: "og:title", content: "Expenses — PayTrack" },
      { property: "og:description", content: "See where your money goes, by category." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(expensesQuery),
      context.queryClient.ensureQueryData(expenseSummaryQuery),
      context.queryClient.ensureQueryData(expenseMonthlySummaryQuery()),
      context.queryClient.ensureQueryData(expenseTrendQuery(6)),
      context.queryClient.ensureQueryData(expenseSplitsQuery),
      context.queryClient.ensureQueryData(expenseBudgetsQuery()),
    ]),
  pendingComponent: PageSkeleton,
  component: Expenses,
});

function Expenses() {
  const queryClient = useQueryClient();
  const { data: all } = useSuspenseQuery(expensesQuery);
  const { data: overallSummary } = useSuspenseQuery(expenseSummaryQuery);
  const { data: trend } = useSuspenseQuery(expenseTrendQuery(6));
  const { data: splits } = useSuspenseQuery(expenseSplitsQuery);
  const { data: initialMonthly } = useSuspenseQuery(expenseMonthlySummaryQuery());
  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonthly.month);
  const { data: monthly = initialMonthly } = useQuery({
    ...expenseMonthlySummaryQuery(selectedMonth),
    placeholderData: keepPreviousData,
  });
  const { data: budgets = [] } = useQuery({
    ...expenseBudgetsQuery(selectedMonth),
    placeholderData: keepPreviousData,
  });
  const [category, setCategory] = useState<"" | Category>("");
  const [showCreate, setShowCreate] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitSeed, setSplitSeed] = useState<SplitSeed | null>(null);
  const [settlingShare, setSettlingShare] = useState<OwedSplitShare | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [newCategory, setNewCategory] = useState<Category>("OTHER");
  const [editingManual, setEditingManual] = useState<Expense | null>(null);
  const [editForm, setEditForm] = useState<{ category: Category; amount: string; description: string }>({
    category: "FOOD",
    amount: "",
    description: "",
  });
  const [editError, setEditError] = useState("");
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [form, setForm] = useState<{ category: Category; amount: string; description: string }>({ category: "FOOD", amount: "", description: "" });
  const [formError, setFormError] = useState("");
  const [createIdempotencyKey, setCreateIdempotencyKey] = useState(() => crypto.randomUUID());
  const createLockRef = useRef(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["expenses"] });
  const expenses = category ? all.filter((e) => e.category === category) : all;

  const summary = useMemo(() => {
    const entries = Object.entries(overallSummary.categoryTotals)
      .filter(([, amt]) => Number(amt) > 0)
      .map(([cat, amt]) => [cat as Category, Number(amt)] as [Category, number]);
    const top = [...entries].sort((a, b) => b[1] - a[1])[0];
    return {
      total: overallSummary.totalExpenses,
      count: overallSummary.totalCount,
      entries,
      top: top ? categoryLabel(top[0]) : "—",
    };
  }, [overallSummary]);

  const create = useMutation({
    mutationFn: async (input: { category: Category; amount: number; description: string; idempotencyKey: string }) => {
      await api.createExpense(input);
    },
    onSuccess: async () => {
      createLockRef.current = false;
      setShowCreate(false);
      setForm({ category: "FOOD", amount: "", description: "" });
      setCreateIdempotencyKey(crypto.randomUUID());
      await refresh();
    },
    onError: (err) => {
      createLockRef.current = false;
      setFormError(friendlyError(err, "Failed to create expense"));
    },
  });

  const recategorise = useMutation({
    mutationFn: async ({ txnRef, value }: { txnRef: string; value: Category }) => {
      return api.recategorizeExpense(txnRef, value);
    },
    onSuccess: async () => {
      setEditing(null);
      toast.success("Expense category updated");
      await refresh();
    },
    onError: (err) => toast.error(friendlyError(err, "Failed to update category")),
  });

  const updateManual = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: { category: Category; amount: number; description: string } }) => {
      return api.updateExpense(id, input);
    },
    onSuccess: async () => {
      setEditingManual(null);
      setEditError("");
      toast.success("Expense updated");
      await refresh();
    },
    onError: (err) => setEditError(friendlyError(err, "Failed to update expense")),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await api.deleteExpense(id);
    },
    onSuccess: async () => {
      setDeleting(null);
      await refresh();
    },
    onError: (err) => toast.error(friendlyError(err, "Failed to delete expense")),
  });

  const submitCreate = (e: FormEvent) => {
    e.preventDefault();
    if (createLockRef.current || create.isPending) return;
    setFormError("");
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) return setFormError("Please enter a valid amount");
    if (!form.description.trim()) return setFormError("Description is required");
    createLockRef.current = true;
    create.mutate({
      category: form.category,
      amount,
      description: form.description.trim(),
      idempotencyKey: createIdempotencyKey,
    });
  };

  const submitEditManual = (e: FormEvent) => {
    e.preventDefault();
    if (!editingManual) return;
    setEditError("");
    const amount = parseFloat(editForm.amount);
    if (!amount || amount <= 0) return setEditError("Please enter a valid amount");
    if (!editForm.description.trim()) return setEditError("Description is required");
    updateManual.mutate({
      id: editingManual.id,
      input: { category: editForm.category, amount, description: editForm.description.trim() },
    });
  };

  const sortedEntries = [...summary.entries].sort((a, b) => b[1] - a[1]);

  const openCreate = () => {
    createLockRef.current = false;
    setFormError("");
    setCreateIdempotencyKey(crypto.randomUUID());
    setShowCreate(true);
  };

  return (
    <div className="animate-fade-in space-y-8">
      <PageHeader
        title="Spending"
        description="Payments are sorted into categories automatically. Log cash spends yourself."
        actions={
          <>
            <Button variant="secondary" onClick={() => setRulesOpen(true)}>
              <Sparkles /> Rules
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setSplitSeed(null);
                setSplitOpen(true);
              }}
            >
              <Users /> Split bill
            </Button>
            <Button onClick={openCreate}>
              <Plus /> Log expense
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <SectionLabel>Total spent</SectionLabel>
            <p className="num mt-2 font-display text-4xl font-semibold tracking-tight text-foreground">{formatINR(summary.total)}</p>
          </div>
          <div className="flex gap-8 text-sm">
            <div>
              <SectionLabel>Entries</SectionLabel>
              <p className="num mt-1.5 text-lg font-medium text-foreground">{summary.count}</p>
            </div>
            <div>
              <SectionLabel>Top category</SectionLabel>
              <p className="mt-1.5 text-lg font-medium text-foreground">{summary.top}</p>
            </div>
          </div>
        </div>
        <div className="mt-6">
          <SpendingBar entries={sortedEntries} total={summary.total} />
        </div>
        {sortedEntries.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
            <FilterChip active={category === ""} onClick={() => setCategory("")}>
              All
            </FilterChip>
            {sortedEntries.map(([cat, amt]) => (
              <FilterChip key={cat} active={category === cat} onClick={() => setCategory(category === cat ? "" : cat)}>
                <span className={cn("h-2 w-2 rounded-full", categoryTone(cat))} aria-hidden="true" />
                {categoryLabel(cat)}
                <span className="num text-muted-foreground group-aria-pressed:text-ink-muted">{formatINR(amt)}</span>
              </FilterChip>
            ))}
          </div>
        )}
      </Card>

      <ExpenseCharts
        monthly={monthly}
        trend={trend}
        selectedMonth={selectedMonth}
        onSelectMonth={setSelectedMonth}
        activeCategory={category}
        onSelectCategory={setCategory}
      />

      <BudgetsPanel budgets={budgets} month={selectedMonth} />

      <SplitsPanel
        splits={splits}
        onCreateSplit={() => {
          setSplitSeed(null);
          setSplitOpen(true);
        }}
        onPayShare={(share) => setSettlingShare(share)}
      />

      <Card className="p-0">
        <CardHeader className="mb-0 px-6 pb-4 pt-6">
          <CardTitle>{category ? categoryLabel(category) : "All expenses"}</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => void refresh()}>
            <RefreshCw /> Refresh
          </Button>
        </CardHeader>
        {expenses.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState
              title="No expenses here"
              text="Payments you make are added automatically, or log one yourself."
              action={<Button size="sm" onClick={openCreate}>Log expense</Button>}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-y border-border bg-surface/60 text-xs text-muted-foreground">
                  <th className="px-6 py-2.5 font-medium">Details</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Category</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Date</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-6 py-2.5 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="transition-colors hover:bg-surface/50">
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface">
                          <span className={cn("h-2.5 w-2.5 rounded-full", categoryTone(exp.category))} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{exp.description || "Expense"}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {exp.source === "MANUAL" ? "Logged by you" : "From a payment"}
                            {exp.txn_ref ? <span className="font-mono"> · {exp.txn_ref}</span> : null}
                            <span className="sm:hidden"> · {categoryLabel(exp.category)}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3.5 sm:table-cell">
                      {exp.txn_ref ? (
                        <button
                          onClick={() => {
                            setEditing(exp);
                            setNewCategory((exp.category as Category) || "OTHER");
                          }}
                          title="Change category"
                          aria-label={`Change category (now ${categoryLabel(exp.category)})`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-border"
                        >
                          {categoryLabel(exp.category)}
                          <Pencil className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                        </button>
                      ) : (
                        <Badge>{categoryLabel(exp.category)}</Badge>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3.5 text-muted-foreground md:table-cell">{formatDate(exp.created_at)}</td>
                    <td className="px-4 py-3.5 text-right">
                      <Amount value={exp.amount} sign="-" />
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        {Number(exp.amount) >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSplitSeed({
                                expenseId: Number(exp.id) || undefined,
                                title: exp.description || "Shared expense",
                                totalAmount: Number(exp.amount),
                                category: (exp.category as Category) || "OTHER",
                              });
                              setSplitOpen(true);
                            }}
                            title="Split expense"
                            aria-label="Split expense"
                            className="rounded-full p-2 text-subtle-foreground transition-colors hover:bg-surface hover:text-foreground"
                          >
                            <Users className="h-4 w-4" />
                          </button>
                        )}
                        {exp.source === "MANUAL" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditError("");
                                setEditingManual(exp);
                                setEditForm({
                                  category: (exp.category as Category) || "OTHER",
                                  amount: String(exp.amount),
                                  description: exp.description || "",
                                });
                              }}
                              aria-label="Edit expense"
                              className="rounded-full p-2 text-subtle-foreground transition-colors hover:bg-surface hover:text-foreground"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleting(exp)}
                              aria-label="Delete expense"
                              className="rounded-full p-2 text-subtle-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : (
                          <span className="px-1 text-xs text-subtle-foreground">Auto</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={showCreate}
        onOpenChange={(open) => {
          if (!open) createLockRef.current = false;
          setShowCreate(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log an expense</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitCreate} className="space-y-4">
            <div>
              <label htmlFor="expense-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Category</label>
              <NativeSelect id="expense-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </NativeSelect>
            </div>
            <Field label="Amount (₹)" type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" required />
            <Field label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Groceries at local market" required />
            {formError && <FormMessage tone="error">{formError}</FormMessage>}
            <div className="flex gap-3 pt-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={() => setShowCreate(false)} disabled={create.isPending}>Cancel</Button>
              <Button type="submit" className="flex-1" loading={create.isPending}>Save Expense</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Change category</DialogTitle>
            <DialogDescription>
              Update category for transaction <span className="font-mono">{editing?.txn_ref}</span>
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editing?.txn_ref) recategorise.mutate({ txnRef: editing.txn_ref, value: newCategory });
            }}
            className="space-y-4"
          >
            <NativeSelect aria-label="New category" value={newCategory} onChange={(e) => setNewCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
              ))}
            </NativeSelect>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={() => setEditing(null)} disabled={recategorise.isPending}>Cancel</Button>
              <Button type="submit" className="flex-1" loading={recategorise.isPending}>Update</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editingManual !== null} onOpenChange={(open) => !open && setEditingManual(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit expense</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitEditManual} className="space-y-4">
            <div>
              <label htmlFor="edit-expense-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Category</label>
              <NativeSelect id="edit-expense-category" value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value as Category })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </NativeSelect>
            </div>
            <Field label="Amount (₹)" type="number" step="0.01" min="0.01" value={editForm.amount} onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })} placeholder="0.00" required />
            <Field label="Description" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} placeholder="e.g. Groceries at local market" required />
            {editError && <FormMessage tone="error">{editError}</FormMessage>}
            <div className="flex gap-3 pt-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={() => setEditingManual(null)} disabled={updateManual.isPending}>Cancel</Button>
              <Button type="submit" className="flex-1" loading={updateManual.isPending}>Save Changes</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.description}" ({formatINR(deleting?.amount)}) will be removed. Payment expenses are tracked automatically and can't be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SplitBillDialog open={splitOpen} onOpenChange={setSplitOpen} seed={splitSeed} />
      <SettleSplitDialog share={settlingShare} onOpenChange={(open) => !open && setSettlingShare(null)} />
      <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "group inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active ? "border-ink bg-ink text-ink-foreground" : "border-border bg-card text-foreground hover:border-border-strong",
      )}
    >
      {children}
    </button>
  );
}
