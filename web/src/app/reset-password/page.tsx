"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";
import { HtuSeal } from "@/components/brand/seals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!token) {
      setErrorMessage("Missing reset token. Please request a new reset link.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword }),
      });

      const data = (await response.json()) as {
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        setErrorMessage(data.error ?? "Unable to reset password.");
        return;
      }

      setDone(true);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="flex flex-1 flex-col rounded-t-[28px] bg-surface-canvas px-6 pt-6 pb-8">
      {!token ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] px-3.5 py-3 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            This reset link is incomplete. Please request a new one from{" "}
            <Link href="/forgot-password" className="font-semibold underline">
              Forgot password
            </Link>
            .
          </span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {done ? (
        <div className="space-y-4">
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-[#DCFCE7] px-3.5 py-3 text-sm text-[#166534]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your password has been updated. This reset link cannot be used
              again.
            </span>
          </div>
          <Button
            asChild
            className="h-12 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
          >
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="st-field space-y-1.5">
            <label
              htmlFor="reset-password"
              className="block text-xs font-semibold text-[#3F4756]"
            >
              New Password
            </label>
            <div className="relative">
              <Input
                id="reset-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 pr-11 text-sm text-[#18181B]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3.5 text-[#52525B] hover:text-[#18181B]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="st-field space-y-1.5">
            <label
              htmlFor="reset-confirm-password"
              className="block text-xs font-semibold text-[#3F4756]"
            >
              Confirm New Password
            </label>
            <Input
              id="reset-confirm-password"
              name="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 text-sm text-[#18181B]"
            />
          </div>

          <Button
            type="submit"
            disabled={submitting || !token}
            className="h-12 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Updating...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                <span>Save New Password</span>
              </>
            )}
          </Button>
        </form>
      )}
    </section>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-canvas sm:p-6">
      <div className="bg-st-brand flex min-h-screen w-full max-w-[440px] flex-col overflow-hidden sm:min-h-0 sm:rounded-3xl sm:border sm:border-border/30 sm:shadow-lg">
        <header className="px-6 pt-5 pb-6 text-white">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-xs font-medium text-[#E0F2FE] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to sign in</span>
          </Link>

          <div className="mt-2 flex items-start justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl font-bold leading-tight text-white">
                Set New
                <br />
                Password
              </h1>
              <p className="mt-2 text-sm text-[#D6EEFA]">
                Choose a strong password (8+ characters)
              </p>
            </div>
            <HtuSeal priority className="h-16 w-16" />
          </div>
        </header>

        <Suspense
          fallback={
            <section className="rounded-t-[28px] bg-[#DCDFE4] px-6 py-10 text-center text-sm text-[#52525B]">
              Loading reset form...
            </section>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
