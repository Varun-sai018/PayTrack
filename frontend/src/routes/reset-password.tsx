import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { AuthShell } from "@/components/auth-shell";
import { Field, FormMessage } from "@/components/field";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { friendlyError, validatePassword } from "@/lib/paytrack";

type ResetSearch = { token?: string | undefined };

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): ResetSearch => {
    const out: ResetSearch = {};
    if (typeof search["token"] === "string" && search["token"].trim()) {
      out.token = search["token"].trim();
    }
    return out;
  },
  head: () => ({
    meta: [
      { title: "Choose a new password — PayTrack" },
      { name: "description", content: "Choose a new password for your PayTrack account." },
      { property: "og:title", content: "Choose a new password — PayTrack" },
      { property: "og:description", content: "Finish resetting your PayTrack password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!token) {
      setError("This reset link is missing a valid token.");
      return;
    }
    const pwError = validatePassword(password, confirm);
    if (pwError) {
      setError(pwError);
      return;
    }
    setLoading(true);
    try {
      await api.resetPassword(token, password);
      toast.success("Password updated. Please sign in with your new password.");
      await navigate({ to: "/login", replace: true });
    } catch (err) {
      setError(friendlyError(err, "This link is invalid or has expired."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Choose a new password" subtitle="Use at least 8 characters">
      {!token ? (
        <div className="space-y-4">
          <FormMessage tone="error">This link is invalid or has expired.</FormMessage>
          <Button asChild className="w-full">
            <Link to="/forgot-password">Send a new link</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <Field label="New Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required autoComplete="new-password" />
          <Field label="Confirm New Password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" required autoComplete="new-password" />
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Save password
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
