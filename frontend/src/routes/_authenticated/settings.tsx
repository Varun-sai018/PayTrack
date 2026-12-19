import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Check, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Field, FormMessage, NativeSelect } from "@/components/field";
import { KycSection } from "@/components/kyc-section";
import { PageHeader, PageSkeleton } from "@/components/page-header";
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
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, type NotificationPreferences } from "@/lib/api";
import { friendlyError, isValidIndianMobile, validateMpin, validatePassword } from "@/lib/paytrack";
import { notificationPreferencesQuery, profileQuery } from "@/lib/queries";

type NotificationKey = "transactionAlerts" | "budgetAlerts" | "budgetEmailAlerts" | "splitAlerts" | "securityAlerts";

const DEFAULT_PREFERENCES: NotificationPreferences = {
  transactionAlerts: true,
  budgetAlerts: true,
  budgetEmailAlerts: true,
  splitAlerts: true,
  securityAlerts: true,
  currency: "INR",
};

const NOTIFICATION_ITEMS: { key: NotificationKey; title: string; desc: string }[] = [
  { key: "transactionAlerts", title: "Transaction Alerts", desc: "Transfers, QR payments, recharges and bills" },
  { key: "budgetAlerts", title: "Budget Alerts", desc: "In-app reminders at your category threshold (default 85%) and 100%" },
  { key: "budgetEmailAlerts", title: "Budget Email Reminders", desc: "Email reminder when spending hits your category threshold (default 85%) or 100%" },
  { key: "splitAlerts", title: "Split Bill Alerts", desc: "New shared bills and split settlements" },
  { key: "securityAlerts", title: "Security & KYC Alerts", desc: "KYC updates, password resets and Wallet MPIN changes" },
];

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — PayTrack" },
      { name: "description", content: "Manage your PayTrack profile, password and preferences." },
      { property: "og:title", content: "Settings — PayTrack" },
      { property: "og:description", content: "Profile, security and notification preferences." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(profileQuery),
      context.queryClient.ensureQueryData(notificationPreferencesQuery).catch(() => null),
    ]);
  },
  pendingComponent: PageSkeleton,
  component: SettingsPage,
});

function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: remotePrefs } = useQuery({
    ...notificationPreferencesQuery,
    retry: false,
  });
  const [form, setForm] = useState({ fullName: profile?.full_name ?? "", phone: profile?.phone ?? "" });
  const [profileError, setProfileError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwSaved, setPwSaved] = useState(false);
  const [mpinForm, setMpinForm] = useState({ currentPassword: "", pin: "", confirm: "" });
  const [mpinError, setMpinError] = useState("");
  const [mpinSaved, setMpinSaved] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => remotePrefs ?? DEFAULT_PREFERENCES);
  const prefsRef = useRef<NotificationPreferences>(remotePrefs ?? DEFAULT_PREFERENCES);
  const saveChainRef = useRef<Promise<NotificationPreferences | void>>(Promise.resolve());

  useEffect(() => {
    setForm({ fullName: profile?.full_name ?? "", phone: profile?.phone ?? "" });
  }, [profile?.id, profile?.full_name, profile?.phone]);

  useEffect(() => {
    if (remotePrefs) {
      prefsRef.current = remotePrefs;
      setPrefs(remotePrefs);
    }
  }, [remotePrefs]);

  const savePreferences = useMutation({
    mutationFn: (nextPrefs: NotificationPreferences) => {
      const chained = saveChainRef.current.then(() => api.updateNotificationPreferences(nextPrefs));
      saveChainRef.current = chained.catch(() => undefined);
      return chained;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["notifications", "preferences"], updated);
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success("Preferences saved");
    },
    onError: (err) => {
      toast.error(friendlyError(err, "Could not save preferences."));
      if (remotePrefs) {
        prefsRef.current = remotePrefs;
        setPrefs(remotePrefs);
      }
    },
  });

  const updatePrefs = (updater: (prev: NotificationPreferences) => NotificationPreferences) => {
    const nextPrefs = updater(prefsRef.current);
    prefsRef.current = nextPrefs;
    setPrefs(nextPrefs);
    savePreferences.mutate(nextPrefs);
  };

  const saveProfile = useMutation({
    mutationFn: async () => {
      return api.updateProfile({
        fullName: form.fullName.trim(),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      });
    },
    onSuccess: async () => {
      setSaved(true);
      toast.success("Profile updated");
      window.setTimeout(() => setSaved(false), 3000);
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => setProfileError(friendlyError(err, "Couldn't save your profile")),
  });

  const changePassword = useMutation({
    mutationFn: async () => {
      return api.changePassword({
        currentPassword: pw.current,
        newPassword: pw.next,
      });
    },
    onSuccess: () => {
      setPw({ current: "", next: "", confirm: "" });
      setPwSaved(true);
      toast.success("Password updated");
      window.setTimeout(() => setPwSaved(false), 3000);
    },
    onError: (err) => setPwError(friendlyError(err, "Couldn't update your password")),
  });

  const saveMpin = useMutation({
    mutationFn: async () => {
      return api.setMpin({
        currentPassword: mpinForm.currentPassword,
        mpin: mpinForm.pin.trim(),
      });
    },
    onSuccess: async () => {
      setMpinForm({ currentPassword: "", pin: "", confirm: "" });
      setMpinSaved(true);
      toast.success("Wallet MPIN saved");
      window.setTimeout(() => setMpinSaved(false), 3000);
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => setMpinError(friendlyError(err, "Couldn't save your Wallet MPIN")),
  });

  const deleteAccount = useMutation({
    mutationFn: async () => {
      await queryClient.cancelQueries();
      return api.deleteAccount();
    },
    onSuccess: async () => {
      setConfirmDeleteOpen(false);
      toast.success("Your account has been deactivated.");
      await navigate({ to: "/login", replace: true });
      queryClient.clear();
    },
    onError: (err) => {
      setConfirmDeleteOpen(false);
      toast.error(friendlyError(err, "Could not deactivate your account"));
    },
  });

  const submitProfile = (e: FormEvent) => {
    e.preventDefault();
    setProfileError("");
    setSaved(false);
    if (!form.fullName.trim()) return setProfileError("Full name is required");
    if (form.phone.trim() && !isValidIndianMobile(form.phone.trim())) {
      return setProfileError("Please enter a valid 10-digit Indian mobile number (starts with 6-9)");
    }
    saveProfile.mutate();
  };

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    setPwError("");
    setPwSaved(false);
    if (!pw.current) return setPwError("Current password is required");
    const problem = validatePassword(pw.next, pw.confirm);
    if (problem) return setPwError(problem.replace("Passwords", "New passwords").replace("Password", "New password"));
    changePassword.mutate();
  };

  const submitMpin = (e: FormEvent) => {
    e.preventDefault();
    setMpinError("");
    setMpinSaved(false);
    if (!mpinForm.currentPassword) return setMpinError("Account password is required to update Wallet MPIN");
    const problem = validateMpin(mpinForm.pin, mpinForm.confirm);
    if (problem) return setMpinError(problem);
    saveMpin.mutate();
  };

  const initial = (profile?.full_name?.charAt(0) || profile?.email?.charAt(0) || "U").toUpperCase();

  return (
    <div className="max-w-3xl animate-fade-in space-y-6">
      <PageHeader title="Settings" description="Your profile, password and preferences." />

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="kyc" className="flex items-center gap-1.5">
            KYC Verification
            {profile?.kyc_status !== "APPROVED" && <span className="h-2 w-2 rounded-full bg-warning" />}
          </TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="preferences">Preferences</TabsTrigger>
        </TabsList>
        <Card className="p-0">
          <TabsContent value="profile" className="m-0 p-6 sm:p-8">
            <form onSubmit={submitProfile} className="space-y-6">
              <div className="flex items-center gap-6">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-highlight">
                  <span className="font-display text-2xl font-semibold text-highlight-foreground">{initial}</span>
                </div>
                <div>
                  <h2 className="font-display text-xl font-semibold text-foreground">{profile?.full_name || "User"}</h2>
                  <p className="text-sm text-muted-foreground">{profile?.email}</p>
                  <p className="mt-1 text-xs text-subtle-foreground">
                    Member since {new Date(profile?.created_at ?? Date.now()).toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                  </p>
                </div>
              </div>

              <div className="space-y-4 border-t border-border pt-6">
                <h3 className="font-display text-base font-semibold text-foreground">Personal Information</h3>
                <Field label="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="John Doe" required />
                <Field label="Email" type="email" value={profile?.email ?? ""} disabled hint="Email cannot be changed. Contact support if needed." readOnly />
                <Field
                  label="Mobile Number"
                  type="tel"
                  inputMode="numeric"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="9876543210"
                  hint={profile?.upi_id ? `Your UPI ID: ${profile.upi_id}` : "10-digit Indian mobile number (starts with 6–9)"}
                />
                {profileError && <FormMessage tone="error">{profileError}</FormMessage>}
                <div className="flex gap-3 pt-4">
                  <Button type="submit" loading={saveProfile.isPending}>Save Changes</Button>
                  {saved && (
                    <span className="flex items-center text-sm text-success">
                      <Check className="mr-1 h-4 w-4" aria-hidden="true" /> Saved!
                    </span>
                  )}
                </div>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="kyc" className="m-0 p-6 sm:p-8">
            <KycSection profile={profile} />
          </TabsContent>

          <TabsContent value="security" className="m-0 space-y-8 p-6 sm:p-8">
            <div>
              <h3 className="mb-4 font-display text-base font-semibold text-foreground">Change Password</h3>
              <form onSubmit={submitPassword} className="space-y-4">
                <Field label="Current Password" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} placeholder="••••••••" required autoComplete="current-password" />
                <Field label="New Password" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} placeholder="••••••••" required hint="At least 8 characters" autoComplete="new-password" />
                <Field label="Confirm New Password" type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} placeholder="••••••••" required autoComplete="new-password" />
                {pwError && <FormMessage tone="error">{pwError}</FormMessage>}
                {pwSaved && <FormMessage tone="success">Password updated.</FormMessage>}
                <Button type="submit" loading={changePassword.isPending}>Update Password</Button>
              </form>
            </div>

            <div className="border-t border-border pt-8">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-foreground">Wallet MPIN</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Required before every UPI transfer, QR payment, mobile recharge, and bill payment.
                  </p>
                </div>
                <Badge variant={profile?.has_mpin ? "success" : "warning"}>
                  {profile?.has_mpin ? "Configured" : "Not set"}
                </Badge>
              </div>
              <form onSubmit={submitMpin} className="space-y-4">
                <Field
                  label="Account Password"
                  type="password"
                  value={mpinForm.currentPassword}
                  onChange={(e) => setMpinForm({ ...mpinForm, currentPassword: e.target.value })}
                  placeholder="••••••••"
                  required
                  autoComplete="current-password"
                />
                <Field
                  label="Wallet MPIN (4 or 6 digits)"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={mpinForm.pin}
                  onChange={(e) => setMpinForm({ ...mpinForm, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  placeholder="••••"
                  required
                  hint="5 failed attempts lock wallet payments for 15 minutes"
                />
                <Field
                  label="Confirm Wallet MPIN"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={mpinForm.confirm}
                  onChange={(e) => setMpinForm({ ...mpinForm, confirm: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  placeholder="••••"
                  required
                />
                {mpinError && <FormMessage tone="error">{mpinError}</FormMessage>}
                {mpinSaved && <FormMessage tone="success">Wallet MPIN updated.</FormMessage>}
                <Button type="submit" loading={saveMpin.isPending}>
                  {profile?.has_mpin ? "Update Wallet MPIN" : "Set Wallet MPIN"}
                </Button>
              </form>
            </div>

            <div className="border-t border-border pt-8">
              <h3 className="mb-4 font-display text-base font-semibold text-foreground">Active Sessions</h3>
              <div className="overflow-hidden rounded-xl border border-border">
                <div className="flex items-center justify-between border-b border-border p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success/12">
                      <ShieldCheck className="h-5 w-5 text-success" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Current Session</p>
                      <p className="text-xs text-muted-foreground">This device • Active now</p>
                    </div>
                  </div>
                  <Badge variant="success">Current</Badge>
                </div>
                <div className="p-4 text-center text-sm text-muted-foreground">No other active sessions</div>
              </div>
            </div>

            <div className="border-t border-border pt-8">
              <h3 className="mb-4 font-display text-base font-semibold text-foreground">Danger Zone</h3>
              <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-foreground">Delete Account</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Deactivate your account and sign out across all devices. This action cannot be undone.
                    </p>
                  </div>
                  <Button variant="destructive" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
                    Delete Account
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="preferences" className="m-0 space-y-8 p-6 sm:p-8">
            <div>
              <h3 className="mb-4 font-display text-base font-semibold text-foreground">Notifications</h3>
              <div className="overflow-hidden rounded-xl border border-border">
                {NOTIFICATION_ITEMS.map((n, i) => (
                  <div key={n.key} className={`flex items-center justify-between p-4 ${i > 0 ? "border-t border-border" : ""}`}>
                    <div>
                      <p className="font-medium text-foreground">{n.title}</p>
                      <p className="text-sm text-muted-foreground">{n.desc}</p>
                    </div>
                    <Switch
                      checked={Boolean(prefs[n.key] ?? true)}
                      onCheckedChange={(checked) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          [n.key]: checked,
                        }))
                      }
                      aria-label={n.title}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-8">
              <h3 className="mb-4 font-display text-base font-semibold text-foreground">Currency</h3>
              <div className="rounded-xl border border-border p-4">
                <label htmlFor="currency" className="mb-3 block text-sm font-medium text-foreground">Default Currency</label>
                <NativeSelect
                  id="currency"
                  value={prefs.currency}
                  onChange={(e) => {
                    const nextCurrency = e.target.value;
                    updatePrefs((prev) => ({ ...prev, currency: nextCurrency }));
                  }}
                >
                  <option value="INR">INR - Indian Rupee (₹)</option>
                  <option value="USD">USD - US Dollar ($)</option>
                  <option value="EUR">EUR - Euro (€)</option>
                  <option value="GBP">GBP - British Pound (£)</option>
                  <option value="JPY">JPY - Japanese Yen (¥)</option>
                </NativeSelect>
              </div>
            </div>
          </TabsContent>
        </Card>
      </Tabs>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate your account?</AlertDialogTitle>
            <AlertDialogDescription>
              Your account ({profile?.email}) will be permanently deactivated and all active sessions will be revoked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteAccount.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteAccount.isPending}
              onClick={(e) => {
                e.preventDefault();
                deleteAccount.mutate();
              }}
            >
              {deleteAccount.isPending ? "Deactivating..." : "Deactivate Account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
