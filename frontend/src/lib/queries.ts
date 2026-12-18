import { queryOptions } from "@tanstack/react-query";
import {
  api,
  type AdminUser,
  type CategoryRulesResponse,
  type Expense,
  type ExpenseSummary,
  type ExpenseTrend,
  type KycItem,
  type LedgerEntry,
  type MonthlyBudgetItem,
  type MonthlyExpenseSummary,
  type NotificationFeed,
  type NotificationItem,
  type NotificationPreferences,
  type OwedSplitShare,
  type Profile,
  type QrGenerateResult,
  type ServiceHealth,
  type SplitOverview,
  type Transaction,
  type TransactionSummary,
  type Wallet,
} from "./api";

export type {
  Profile,
  Wallet,
  LedgerEntry,
  Transaction,
  Expense,
  ExpenseSummary,
  MonthlyExpenseSummary,
  MonthlyBudgetItem,
  CategoryRulesResponse,
  ExpenseTrend,
  NotificationItem,
  NotificationFeed,
  NotificationPreferences,
  SplitOverview,
  OwedSplitShare,
  QrGenerateResult,
  AdminUser,
  KycItem,
  TransactionSummary,
  ServiceHealth,
};

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async (): Promise<Profile | null> => {
    return api.getCurrentUser();
  },
});

export const kycStatusQuery = queryOptions({
  queryKey: ["kyc-status"],
  queryFn: async (): Promise<{ kycStatus: string; remarks?: string } | null> => {
    try {
      return await api.getKycStatus();
    } catch {
      return null;
    }
  },
});

export const walletQuery = queryOptions({
  queryKey: ["wallet"],
  queryFn: async (): Promise<Wallet | null> => {
    return api.getWallet();
  },
});

export const ledgerQuery = queryOptions({
  queryKey: ["ledger"],
  queryFn: async (): Promise<LedgerEntry[]> => {
    return api.getStatement();
  },
});

export const transactionsQuery = (limit: number) =>
  queryOptions({
    queryKey: ["transactions", limit],
    queryFn: async (): Promise<{ rows: Transaction[]; total: number }> => {
      return api.getTransactions(limit);
    },
  });

export const expensesQuery = queryOptions({
  queryKey: ["expenses", "list"],
  queryFn: async (): Promise<Expense[]> => {
    return api.getExpenses({ size: 50 });
  },
});

export const expenseSummaryQuery = queryOptions({
  queryKey: ["expenses", "summary"],
  queryFn: async (): Promise<ExpenseSummary> => {
    return api.getExpenseSummary();
  },
});

export const expenseMonthlySummaryQuery = (month?: string) =>
  queryOptions({
    queryKey: ["expenses", "monthly", month ?? "current"],
    queryFn: async (): Promise<MonthlyExpenseSummary> => {
      return api.getMonthlyExpenseSummary(month);
    },
  });

export const expenseTrendQuery = (months = 6) =>
  queryOptions({
    queryKey: ["expenses", "trend", months],
    queryFn: async (): Promise<ExpenseTrend> => {
      return api.getExpenseTrend(months);
    },
  });

export const expenseSplitsQuery = queryOptions({
  queryKey: ["expenses", "splits"],
  queryFn: async (): Promise<SplitOverview> => {
    return api.getSplits();
  },
});

export const expenseBudgetsQuery = (month?: string) =>
  queryOptions({
    queryKey: ["expenses", "budgets", month ?? "current"],
    queryFn: async (): Promise<MonthlyBudgetItem[]> => {
      return api.getBudgets(month);
    },
  });

export const expenseRulesQuery = queryOptions({
  queryKey: ["expenses", "rules"],
  queryFn: async (): Promise<CategoryRulesResponse> => {
    return api.getCategoryRules();
  },
});

export const notificationsQuery = (limit = 25) =>
  queryOptions({
    queryKey: ["notifications", limit],
    queryFn: async (): Promise<NotificationFeed> => {
      return api.getNotifications(limit);
    },
    refetchInterval: 15000,
  });

export const notificationPreferencesQuery = queryOptions({
  queryKey: ["notifications", "preferences"],
  queryFn: async (): Promise<NotificationPreferences> => {
    return api.getNotificationPreferences();
  },
});

export const adminSummaryQuery = queryOptions({
  queryKey: ["admin-summary"],
  queryFn: async (): Promise<TransactionSummary> => {
    return api.getAdminTransactionSummary();
  },
});

export const adminUsersQuery = (status?: string) =>
  queryOptions({
    queryKey: ["admin-users", status],
    queryFn: async (): Promise<AdminUser[]> => {
      return api.getAdminUsers({ status });
    },
  });

export const adminKycQuery = (status?: string) =>
  queryOptions({
    queryKey: ["admin-kyc", status],
    queryFn: async (): Promise<KycItem[]> => {
      return api.getAdminKyc({ status });
    },
  });

export const adminTransactionsQuery = (filters?: { status?: string; type?: string }) =>
  queryOptions({
    queryKey: ["admin-transactions", filters?.status, filters?.type],
    queryFn: async (): Promise<{ rows: Transaction[]; total: number }> => {
      return api.getAdminAllTransactions(filters);
    },
  });

export const adminHealthQuery = queryOptions({
  queryKey: ["admin-health"],
  queryFn: async (): Promise<ServiceHealth[]> => {
    return api.checkServicesHealth();
  },
  refetchInterval: 15000, // live auto-refresh every 15s
});

/** Money moves touch the wallet, ledger, transactions and expenses at once. */
export const MONEY_QUERY_KEYS = [["wallet"], ["ledger"], ["transactions"], ["expenses"], ["notifications"]] as const;
