import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCheck,
  Info,
  ShieldCheck,
  Sparkles,
  Split,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, type NotificationItem } from "@/lib/api";
import { notificationsQuery } from "@/lib/queries";
import { formatDate } from "@/lib/paytrack";
import { cn } from "@/lib/utils";

function notificationIcon(type: string, severity: string) {
  const upper = type.toUpperCase();
  if (upper.includes("SPLIT")) return <Split className="size-4 text-primary" />;
  if (upper.includes("BUDGET") || severity === "WARNING" || severity === "ERROR") {
    return <AlertTriangle className="size-4 text-amber-500" />;
  }
  if (upper.includes("KYC") || upper.includes("SECURITY") || upper.includes("MPIN") || upper.includes("PASSWORD")) {
    return <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />;
  }
  if (upper.includes("PAYMENT") || upper.includes("TOPUP")) {
    return <ArrowUpRight className="size-4 text-primary" />;
  }
  if (upper.includes("WELCOME")) {
    return <Sparkles className="size-4 text-primary" />;
  }
  return <Info className="size-4 text-muted-foreground" />;
}

export function NotificationsBell({ align = "start" }: { align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data } = useQuery({
    ...notificationsQuery(25),
    retry: false,
  });

  const unreadCount = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  const markRead = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const handleItemClick = (item: NotificationItem) => {
    if (!item.read && !markRead.isPending) {
      markRead.mutate(item.id);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
          data-testid="notifications-bell-btn"
          className="relative size-9 rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground"
        >
          <Bell className="size-4.5" />
          {unreadCount > 0 && (
            <span
              data-testid="notifications-unread-badge"
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-80 p-0 sm:w-96" sideOffset={8}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="font-display text-sm font-semibold text-foreground">Notifications</p>
            <p className="text-xs text-muted-foreground">
              {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? "" : "s"}` : "All caught up"}
            </p>
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-primary hover:text-primary"
              disabled={markAllRead.isPending}
              onClick={() => markAllRead.mutate()}
            >
              <CheckCheck className="size-3.5" />
              Mark all read
            </Button>
          )}
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-border" data-testid="notifications-list">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Bell className="mx-auto mb-2 size-6 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">No notifications yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Transfers, KYC status, budget alerts and split updates appear here.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleItemClick(item)}
                className={cn(
                  "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50",
                  !item.read && "bg-primary/5",
                )}
              >
                <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted/70">
                  {notificationIcon(item.type, item.severity)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className={cn("text-xs font-semibold text-foreground", !item.read && "text-primary")}>
                      {item.title}
                    </p>
                    {!item.read && (
                      <span
                        className="mt-1 size-2 shrink-0 rounded-full bg-primary"
                        aria-label="Unread"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{item.message}</p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground/80">
                    {formatDate(item.createdAt, true)}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="border-t border-border px-4 py-2 text-right">
          <Link
            to="/settings"
            onClick={() => setOpen(false)}
            className="text-xs font-medium text-primary hover:underline"
          >
            Notification settings
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
