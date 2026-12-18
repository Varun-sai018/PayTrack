import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Field, FormMessage, NativeSelect } from "@/components/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { CATEGORIES, CATEGORY_LABELS, categoryLabel, friendlyError, type Category } from "@/lib/paytrack";
import { expenseRulesQuery } from "@/lib/queries";

export function RulesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ ...expenseRulesQuery, enabled: open });
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<Category>("FOOD");
  const [error, setError] = useState("");

  const create = useMutation({
    mutationFn: () => api.createCategoryRule({ keyword: keyword.trim(), category }),
    onSuccess: async () => {
      setKeyword("");
      setError("");
      toast.success("Auto-categorization rule saved");
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (err) => setError(friendlyError(err, "Failed to save category rule")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCategoryRule(id),
    onSuccess: async () => {
      toast.success("Custom rule deleted");
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (err) => toast.error(friendlyError(err, "Failed to delete rule")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!keyword.trim()) return setError("Keyword is required");
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Auto-Categorization Rules
          </DialogTitle>
          <DialogDescription>
            Automatically tag incoming payment expenses when the note contains your keyword (checked before built-in rules).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-border bg-surface/50 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_170px]">
            <Field
              label="Note Keyword"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="e.g. zomato, metro, bigbasket"
              required
            />
            <div>
              <label htmlFor="rule-category" className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Category</label>
              <NativeSelect id="rule-category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <Button type="submit" size="sm" loading={create.isPending}>
            Add Rule
          </Button>
        </form>

        <div className="max-h-72 space-y-4 overflow-y-auto pr-1">
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your custom rules</h4>
            {!data || data.customRules.length === 0 ? (
              <p className="text-xs text-muted-foreground">No custom rules yet.</p>
            ) : (
              <div className="space-y-2">
                {data.customRules.map((rule) => (
                  <div key={rule.id} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-foreground">&ldquo;{rule.keyword}&rdquo;</span>
                      <span className="text-xs text-muted-foreground">→</span>
                      <Badge>{categoryLabel(rule.category)}</Badge>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete rule ${rule.keyword}`}
                      onClick={() => remove.mutate(rule.id)}
                      className="rounded-full p-1 text-subtle-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {data && data.systemRules.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Built-in PayTrack rules</h4>
              <div className="flex flex-wrap gap-1.5">
                {data.systemRules.slice(0, 18).map((rule) => (
                  <span key={rule.id} className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-muted-foreground">
                    {rule.keyword} → {categoryLabel(rule.category)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
