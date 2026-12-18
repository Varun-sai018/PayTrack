import { useEffect } from "react";
import { createFileRoute, Outlet, redirect, useNavigate, useRouterState, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";

import { AppShell } from "@/components/app-shell";
import { clearAuth, getToken, getUser, isTokenExpired, UnauthorizedError } from "@/lib/api";

// Sessions live in the browser, so protected pages render client-side only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const token = getToken();
    const user = getUser();
    if (!token || !user || isTokenExpired(token)) {
      clearAuth();
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
    return { userId: user.userId };
  },
  pendingComponent: FullPageLoader,
  errorComponent: AuthenticatedErrorBoundary,
  component: AuthenticatedLayout,
});

function AuthenticatedErrorBoundary({ error, reset }: ErrorComponentProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isAuthErr =
    error instanceof UnauthorizedError ||
    (error instanceof Error &&
      /unauthorized|invalid jwt|authorization header missing|401/i.test(error.message));

  useEffect(() => {
    if (!isAuthErr) return;
    clearAuth();
    queryClient.clear();
    void navigate({ to: "/login", replace: true });
  }, [isAuthErr, navigate, queryClient]);

  if (isAuthErr) {
    return <FullPageLoader />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Something went wrong while loading this page."}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90"
          >
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

function AuthenticatedLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Admin section uses its own dedicated Admin Layout rather than the customer AppShell
  if (pathname.startsWith("/admin")) {
    return <Outlet />;
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-border border-t-foreground" aria-label="Loading" />
        <p className="text-sm text-muted-foreground">Loading PayTrack...</p>
      </div>
    </div>
  );
}
