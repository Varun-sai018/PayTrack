import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { api, type OwedSplitShare, type SplitOverview } from "@/lib/api";
import { categoryLabel, formatINR, friendlyError } from "@/lib/paytrack";

export function SplitsPanel({
  splits,
  onCreateSplit,
  onPayShare,
}: {
  splits: SplitOverview;
  onCreateSplit: () => void;
  onPayShare: (share: OwedSplitShare) => void;
}) {
  const queryClient = useQueryClient();

  const decline = useMutation({
    mutationFn: (shareId: string) => api.declineSplitShare(shareId),
    onSuccess: async () => {
      toast.success("Split share declined");
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (err) => toast.error(friendlyError(err, "Failed to decline share")),
  });

  const hasAny = splits.owedByMe.length > 0 || splits.createdByMe.length > 0;

  return (
    <Card>
      <CardHeader className="mb-4 flex-wrap gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Split Bills &amp; Shared Expenses
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">Split any bill across @paytrack friends or settle what you owe in one click.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={onCreateSplit}>
          New split
        </Button>
      </CardHeader>

      {!hasAny ? (
        <div className="rounded-2xl border border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
          No active split bills yet. Click &ldquo;Split bill&rdquo; or the split icon on any expense to share costs.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">You owe</h4>
            {splits.owedByMe.length === 0 ? (
              <p className="rounded-xl bg-surface/60 px-4 py-3 text-xs text-muted-foreground">Nothing owed right now.</p>
            ) : (
              splits.owedByMe.map((share) => (
                <div key={share.shareId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{share.title}</p>
                    <p className="text-xs text-muted-foreground">
                      To <span className="font-mono text-foreground">{share.creatorUpiId}</span> · {categoryLabel(share.category)}
                    </p>
                    {share.settlementTxnRef && (
                      <p className="mt-0.5 font-mono text-[11px] text-success">Ref: {share.settlementTxnRef}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="num font-semibold text-foreground">{formatINR(share.shareAmount)}</span>
                    {share.status === "PENDING" ? (
                      <>
                        <Button size="sm" onClick={() => onPayShare(share)}>
                          Pay Share
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={decline.isPending}
                          onClick={() => decline.mutate(share.shareId)}
                        >
                          Decline
                        </Button>
                      </>
                    ) : (
                      <Badge variant={share.status === "PAID" ? "success" : "secondary"}>{share.status}</Badge>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Split bills you created</h4>
            {splits.createdByMe.length === 0 ? (
              <p className="rounded-xl bg-surface/60 px-4 py-3 text-xs text-muted-foreground">You haven&apos;t split any bills yet.</p>
            ) : (
              splits.createdByMe.map((split) => (
                <div key={split.id} className="space-y-2 rounded-xl border border-border p-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-foreground">{split.title}</p>
                    <span className="num font-semibold text-foreground">{formatINR(split.totalAmount)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {split.participants.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-2.5 py-1 text-xs"
                      >
                        <span className="font-mono text-foreground">{p.participantUpiId}</span>
                        <span className="num text-muted-foreground">{formatINR(p.shareAmount)}</span>
                        <Badge variant={p.status === "PAID" ? "success" : p.status === "DECLINED" ? "secondary" : "warning"}>
                          {p.status}
                        </Badge>
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
