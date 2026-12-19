"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { CnhsSeal, HtuSeal } from "@/components/brand/seals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function PortalLoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          portal: "portal",
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setErrorMessage(data.error ?? "Invalid ID/email or password.");
        return;
      }

      const nextParam =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("next")
          : null;
      const safeNext =
        nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
          ? nextParam
          : null;

      router.push(safeNext ?? data.redirectTo ?? "/student");
      router.refresh();
    } catch {
      setErrorMessage("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-canvas sm:p-6">
      <div className="bg-st-brand flex min-h-screen w-full max-w-[440px] flex-col overflow-hidden sm:min-h-0 sm:rounded-3xl sm:border sm:border-border/30 sm:shadow-lg">
        {/* HTU Clinical Blue Mobile Header */}
        <header className="px-6 pt-8 pb-7 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-serif text-lg font-bold text-[#D6EEFA]">
                SupplyTrack
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-white">
                Sign in to
                <br />
                Your Account
              </h1>
              <p className="mt-3 text-sm text-[#D6EEFA]">
                For CNHS students and Clinical Instructors
              </p>
            </div>
            <HtuSeal priority className="mt-2 h-16 w-16" />
          </div>
        </header>

        {/* Cool-Gray Rounded Sheet */}
        <section className="flex flex-1 flex-col rounded-t-[28px] bg-surface-canvas px-6 pt-6 pb-8">
          <div className="flex justify-center">
            <CnhsSeal priority className="h-24 w-24" />
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="st-field space-y-1.5">
              <label
                htmlFor="portal-identifier"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Student / Faculty ID or HTU Email
              </label>
              <Input
                id="portal-identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                enterKeyHint="next"
                required
                minLength={3}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter your ID number or HTU email"
                className="h-12 rounded-xl border-[#CBD5E1] bg-white px-4 text-sm text-[#18181B]"
              />
              <p className="st-error-msg text-xs font-medium text-[#991B1B]">
                Enter your Student ID, Faculty ID, or HTU email.
              </p>
            </div>

            <div className="st-field space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="portal-password"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-[#005C8A] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Input
                  id="portal-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-12 rounded-xl border-[#CBD5E1] bg-white px-4 pr-11 text-sm text-[#18181B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex items-center px-3.5 text-[#52525B] hover:text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="st-error-msg text-xs font-medium text-[#991B1B]">
                Password must be at least 8 characters.
              </p>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="mt-2 h-12 w-full rounded-xl bg-[#0070A8] text-base font-semibold text-white hover:bg-[#005C8A]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                "Sign in"
              )}
            </Button>
          </form>

          <div className="mt-4 space-y-1 text-center text-sm text-[#3F4756]">
            <p>
              Don&apos;t have an account?{" "}
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center font-semibold text-[#005C8A] hover:underline"
              >
                Create an account
              </Link>
            </p>
            <div className="border-t border-[#CBD5E1] pt-1 text-xs">
              <Link
                href="/admin/login"
                className="inline-flex min-h-11 items-center font-medium text-[#3F4756] hover:text-[#005C8A] hover:underline"
              >
                CSR Custodian sign in
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
