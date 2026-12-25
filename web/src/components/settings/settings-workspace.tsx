"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Monitor,
  Moon,
  Palette,
  Save,
  Shield,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { isDesktopClient } from "@/lib/desktop-mode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { subscribeBrowserToPush } from "@/components/pwa/push-permission-prompt";
import {
  useAppTheme,
  type AppTheme,
} from "@/components/theme/theme-provider";
import { getStatusBadgeClass } from "@/lib/status-colors";

export interface SettingsProfile {
  id: number;
  role: "CSR Custodian" | "Clinical Instructor" | "Nursing Student";
  id_number: string;
  full_name: string;
  email: string;
  year_level: number | null;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
  theme_preference: AppTheme;
  push_notifications_enabled: boolean;
  email_notifications_enabled: boolean;
  permissions_summary: string;
}

const THEME_OPTIONS: Array<{
  id: AppTheme;
  label: string;
  description: string;
  swatchClass: string;
  icon: React.ReactNode;
}> = [
  {
    id: "classic",
    label: "Classic",
    description: "Default solid HTU blue and crisp neutral surfaces.",
    swatchClass: "bg-[#006CA7]",
    icon: <Sun className="h-4 w-4" />,
  },
  {
    id: "dark",
    label: "Dark Mode",
    description: "Low-glare slate surfaces with high-contrast text.",
    swatchClass: "bg-slate-900",
    icon: <Moon className="h-4 w-4" />,
  },
  {
    id: "modern",
    label: "Modern",
    description: "Rich CNHS blue gradients with deeper surface contrast.",
    swatchClass: "bg-gradient-to-br from-[#0077B6] via-[#005A8D] to-[#003554]",
    icon: <Sparkles className="h-4 w-4" />,
  },
];

interface SettingsWorkspaceProps {
  initialProfile: SettingsProfile;
  backHref: string;
}

function AccessibleToggle({
  id,
  checked,
  disabled,
  label,
  description,
  icon,
  onChange,
}: {
  id: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  description: string;
  icon: React.ReactNode;
  onChange: (nextValue: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-subtle px-4 py-3.5">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 text-primary">{icon}</div>
        <div>
          <label
            htmlFor={id}
            className="block cursor-pointer text-sm font-semibold text-foreground"
          >
            {label}
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? "bg-primary-action" : "bg-slate-300 dark:bg-slate-600"
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsWorkspace({
  initialProfile,
  backHref,
}: SettingsWorkspaceProps) {
  const router = useRouter();
  const { theme: activeTheme, setTheme } = useAppTheme();
  const [profile, setProfile] = useState<SettingsProfile>(initialProfile);
  const [savingTheme, setSavingTheme] = useState<AppTheme | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [fullName, setFullName] = useState(initialProfile.full_name);
  const [idNumber, setIdNumber] = useState(initialProfile.id_number);
  const [email, setEmail] = useState(initialProfile.email);
  const [yearLevel, setYearLevel] = useState(
    initialProfile.year_level ? String(initialProfile.year_level) : "1"
  );
  const [department, setDepartment] = useState(initialProfile.department ?? "");
  const [pushEnabled, setPushEnabled] = useState(
    initialProfile.push_notifications_enabled
  );
  const [emailEnabled, setEmailEnabled] = useState(
    initialProfile.email_notifications_enabled
  );

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingNotifKey, setSavingNotifKey] = useState<"push" | "email" | null>(
    null
  );
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  const [savingTrayPref, setSavingTrayPref] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktopClient()) return;
    setIsDesktopApp(true);
    void window.supplyTrackDesktop
      ?.getPreferences?.()
      .then((prefs) => {
        if (prefs && typeof prefs.minimizeToTray === "boolean") {
          setMinimizeToTray(prefs.minimizeToTray);
        }
      })
      .catch(() => undefined);
  }, []);

  async function handleToggleMinimizeToTray(nextValue: boolean) {
    if (!window.supplyTrackDesktop?.setMinimizeToTray) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setSavingTrayPref(true);
    const previous = minimizeToTray;
    setMinimizeToTray(nextValue);
    try {
      const updated = await window.supplyTrackDesktop.setMinimizeToTray(nextValue);
      setMinimizeToTray(updated.minimizeToTray);
      setSuccessMessage(
        updated.minimizeToTray
          ? "Closing the window will minimize SupplyTrack to the system tray."
          : "Closing the window will exit SupplyTrack completely."
      );
    } catch {
      setMinimizeToTray(previous);
      setErrorMessage("Unable to update desktop tray preference.");
    } finally {
      setSavingTrayPref(false);
    }
  }

  const isStudent = profile.role === "Nursing Student";
  const statusBadgeClass = getStatusBadgeClass(
    profile.status === "Active"
      ? "approved"
      : profile.status === "Clearance Freeze"
        ? "danger"
        : "neutral"
  );

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setSavingProfile(true);

    try {
      const response = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          id_number: idNumber,
          email,
          ...(isStudent
            ? { year_level: Number(yearLevel) }
            : { department: department.trim() || null }),
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        profile?: SettingsProfile;
      };

      if (!response.ok || !data.profile) {
        setErrorMessage(data.error ?? "Unable to update profile.");
        return;
      }

      setProfile(data.profile);
      setFullName(data.profile.full_name);
      setIdNumber(data.profile.id_number);
      setEmail(data.profile.email);
      setYearLevel(
        data.profile.year_level ? String(data.profile.year_level) : "1"
      );
      setDepartment(data.profile.department ?? "");
      setSuccessMessage("Profile updated and synced with your session.");
      router.refresh();
    } catch {
      setErrorMessage("Network error while saving profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleToggleNotification(
    channel: "push" | "email",
    nextValue: boolean
  ) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setSavingNotifKey(channel);

    const previous = channel === "push" ? pushEnabled : emailEnabled;
    if (channel === "push") {
      setPushEnabled(nextValue);
    } else {
      setEmailEnabled(nextValue);
    }

    try {
      const response = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          channel === "push"
            ? { push_notifications_enabled: nextValue }
            : { email_notifications_enabled: nextValue }
        ),
      });

      const data = (await response.json()) as {
        error?: string;
        profile?: SettingsProfile;
      };

      if (!response.ok || !data.profile) {
        if (channel === "push") setPushEnabled(previous);
        else setEmailEnabled(previous);
        setErrorMessage(data.error ?? "Unable to update notification setting.");
        return;
      }

      setProfile(data.profile);

      if (channel === "push" && nextValue && typeof window !== "undefined") {
        try {
          if ("Notification" in window && "serviceWorker" in window.navigator) {
            const subRes = await fetch("/api/push/subscribe");
            if (subRes.ok) {
              const subInfo = (await subRes.json()) as {
                configured?: boolean;
                publicKey?: string | null;
              };
              if (subInfo.configured && subInfo.publicKey) {
                const permission =
                  window.Notification.permission === "granted"
                    ? "granted"
                    : await window.Notification.requestPermission();
                if (permission === "granted") {
                  await subscribeBrowserToPush(subInfo.publicKey);
                }
              }
            }
          }
        } catch {
          // Keep preference saved even if browser blocks prompt
        }
      }

      setSuccessMessage(
        channel === "push"
          ? `Push notifications ${nextValue ? "enabled" : "disabled"}.`
          : `Email notifications ${nextValue ? "enabled" : "disabled"}.`
      );
    } catch {
      if (channel === "push") setPushEnabled(previous);
      else setEmailEnabled(previous);
      setErrorMessage("Network error while saving notification setting.");
    } finally {
      setSavingNotifKey(null);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const response = await fetch("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        message?: string;
      };
      if (!response.ok) {
        setPasswordError(data.error ?? "Unable to change password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(data.message ?? "Your password has been changed.");
    } catch {
      setPasswordError("Network error while changing password.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSelectTheme(nextTheme: AppTheme) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setSavingTheme(nextTheme);
    try {
      await setTheme(nextTheme, { persistRemote: true });
      setProfile((prev) => ({ ...prev, theme_preference: nextTheme }));
      const label =
        THEME_OPTIONS.find((t) => t.id === nextTheme)?.label ?? nextTheme;
      setSuccessMessage(`Theme switched to ${label}.`);
    } catch {
      setErrorMessage("Unable to save theme preference.");
    } finally {
      setSavingTheme(null);
    }
  }

  return (
    <div className="min-h-screen bg-surface-canvas">
      <header className="bg-st-brand text-white shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href={backHref}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold leading-tight">
                Settings
              </h1>
              <p className="text-xs text-[#D6EEFA]">
                Manage your profile and alert preferences
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white">
            {profile.role}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-[#FEE2E2] px-4 py-3 text-sm text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {successMessage ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-[#DCFCE7] px-4 py-3 text-sm text-[#166534]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        ) : null}

        {/* Profile Form */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2 border-b border-border pb-3.5">
            <User className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Profile</h2>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-full-name"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Full Name
                </label>
                <Input
                  id="settings-full-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-10 border-[#CBD5E1] bg-white text-sm text-[#18181B]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-id-number"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  {isStudent ? "Student ID" : "Faculty / Staff ID"}
                </label>
                <Input
                  id="settings-id-number"
                  type="text"
                  required
                  minLength={3}
                  maxLength={32}
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  className="h-10 border-[#CBD5E1] bg-white text-sm text-[#18181B] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-email"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Email Address
                </label>
                <Input
                  id="settings-email"
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 border-[#CBD5E1] bg-white text-sm text-[#18181B]"
                />
              </div>

              {isStudent ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-year-level"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Year Level
                  </label>
                  <select
                    id="settings-year-level"
                    value={yearLevel}
                    onChange={(e) => setYearLevel(e.target.value)}
                    className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B] focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]/25"
                  >
                    <option value="1">Level 1 (BSN I)</option>
                    <option value="2">Level 2 (BSN II)</option>
                    <option value="3">Level 3 (BSN III)</option>
                    <option value="4">Level 4 (BSN IV)</option>
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-department"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Department
                  </label>
                  <Input
                    id="settings-department"
                    type="text"
                    maxLength={100}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g., College of Nursing"
                    className="h-10 border-[#CBD5E1] bg-white text-sm text-[#18181B]"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                disabled={savingProfile}
                className="h-10 bg-[#0070A8] px-5 text-sm font-semibold text-white hover:bg-[#005C8A]"
              >
                {savingProfile ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Save Changes</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>

        {/* Appearance / Theme Selector */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2 border-b border-border pb-3.5">
            <Palette className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Appearance</h2>
          </div>

          <div
            role="radiogroup"
            aria-label="Theme selector"
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            {THEME_OPTIONS.map((option) => {
              const selected = (activeTheme || profile.theme_preference) === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={savingTheme !== null}
                  onClick={() => handleSelectTheme(option.id)}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? "border-primary bg-primary-tint shadow-sm"
                      : "border-border bg-surface-subtle hover:border-primary/60"
                  }`}
                >
                  <div
                    className={`mb-2.5 flex h-10 w-full items-center justify-between rounded-lg px-3 text-white ${option.swatchClass}`}
                  >
                    {option.icon}
                    {selected ? (
                      <CheckCircle2 className="h-4 w-4 text-white" />
                    ) : null}
                  </div>
                  <p className="text-sm font-bold text-foreground">
                    {option.label}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {option.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Read-only Account Status & Permissions */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2 border-b border-border pb-3.5">
            <Shield className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">
              Account Access
            </h2>
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
              <dt className="text-xs font-semibold text-muted-foreground">
                Role
              </dt>
              <dd className="mt-1 text-sm font-bold text-foreground">
                {profile.role}
              </dd>
            </div>

            <div className="rounded-xl border border-border bg-surface-subtle p-3.5">
              <dt className="text-xs font-semibold text-muted-foreground">
                Clearance Status
              </dt>
              <dd className="mt-1">
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass}`}
                >
                  {profile.status}
                </span>
              </dd>
            </div>

            <div className="rounded-xl border border-border bg-surface-subtle p-3.5 sm:col-span-2">
              <dt className="text-xs font-semibold text-muted-foreground">
                Permissions
              </dt>
              <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {profile.permissions_summary}
              </dd>
            </div>
          </dl>
        </section>

        {/* Security / Change Password */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3.5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold text-foreground">
                Change Password
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Show</span>
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            {passwordError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-xs text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{passwordError}</span>
              </div>
            ) : null}

            {passwordSuccess ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-[#DCFCE7] px-3.5 py-2.5 text-xs text-[#166534]"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{passwordSuccess}</span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="settings-current-password"
                className="block text-xs font-semibold text-muted-foreground"
              >
                Current Password
              </label>
              <Input
                id="settings-current-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your current password"
                className="h-10"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-new-password"
                  className="block text-xs font-semibold text-muted-foreground"
                >
                  New Password
                </label>
                <Input
                  id="settings-new-password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="h-10"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-confirm-password"
                  className="block text-xs font-semibold text-muted-foreground"
                >
                  Confirm New Password
                </label>
                <Input
                  id="settings-confirm-password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="h-10"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                disabled={savingPassword}
                className="h-10 bg-primary-action px-5 text-sm font-semibold text-white hover:bg-primary-deep"
              >
                {savingPassword ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Updating...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    <span>Update Password</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>

        {/* Notifications (Push & Email ONLY — no in-app toggle) */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2 border-b border-border pb-3.5">
            <Bell className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">
              Notifications
            </h2>
          </div>

          <div className="mt-4 space-y-3">
            {!isDesktopApp ? (
              <AccessibleToggle
                id="toggle-push-notifications"
                checked={pushEnabled}
                disabled={savingNotifKey === "push"}
                label="Push notifications"
                description="Receive approval updates, pickup reminders, and due-soon warnings on this device."
                icon={<Bell className="h-4 w-4" />}
                onChange={(next) => handleToggleNotification("push", next)}
              />
            ) : null}

            <AccessibleToggle
              id="toggle-email-notifications"
              checked={emailEnabled}
              disabled={savingNotifKey === "email"}
              label="Email notifications"
              description="Receive approval updates, pickup reminders, and overdue alerts by email."
              icon={<Mail className="h-4 w-4" />}
              onChange={(next) => handleToggleNotification("email", next)}
            />
          </div>
        </section>

        {isDesktopApp ? (
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2 border-b border-border pb-3.5">
              <Monitor className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold text-foreground">
                Desktop Workstation
              </h2>
            </div>

            <div className="mt-4 space-y-3">
              <AccessibleToggle
                id="toggle-minimize-to-tray"
                checked={minimizeToTray}
                disabled={savingTrayPref}
                label="Close to system tray"
                description="Keep SupplyTrack running in the Windows system tray when you click the close button so offline syncing continues in the background."
                icon={<Monitor className="h-4 w-4" />}
                onChange={(next) => void handleToggleMinimizeToTray(next)}
              />
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
