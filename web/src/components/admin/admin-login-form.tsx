"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { CnhsSeal, HtuSeal } from "@/components/brand/seals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AdminLoginFormProps {
  isDesktop: boolean;
}

export function AdminLoginForm({ isDesktop }: AdminLoginFormProps) {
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
          portal: "admin",
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          data.error ?? "Unable to sign in to the CSR workstation."
        );
        return;
      }

      const nextParam =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("next")
          : null;
      const safeNext =
        nextParam &&
        nextParam.startsWith("/admin") &&
        !nextParam.startsWith("//")
          ? nextParam
          : null;

      router.push(safeNext ?? data.redirectTo ?? "/admin");
      router.refresh();
    } catch {
      setErrorMessage("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Left HTU Clinical Blue Brand Panel */}
      <section className="bg-st-brand flex flex-col justify-between px-8 py-10 text-white lg:col-span-5 lg:px-12 lg:py-12">
        <div className="space-y-8">
          <div className="space-y-4">
            <p className="font-serif text-2xl font-bold tracking-tight text-white">
              SupplyTrack
            </p>
            <h1 className="font-serif text-4xl font-bold leading-tight text-white">
              Central Supply
              <br />
              Room desk
            </h1>
          </div>

          <div className="space-y-4">
            <HtuSeal priority className="h-20 w-20" />
            <p className="max-w-sm text-sm leading-relaxed text-[#E0F2FE]">
              Digital Logbook &amp; Stock Analytics System for Nursing
              Department Central Supply Room.
            </p>
          </div>
        </div>

        <p className="mt-10 text-xs font-medium text-[#D6EEFA]">
          Authorized CSR Custodian Workstation Only
        </p>
      </section>

      {/* Right Cool-Gray Workspace Canvas with Centered Card */}
      <section className="flex items-center justify-center bg-surface-canvas px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-[460px] rounded-2xl border border-border bg-card p-7 shadow-sm sm:p-10">
          <div className="flex flex-col items-center text-center">
            <CnhsSeal priority className="h-20 w-20" />
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#18181B]">
              Sign in to the desk
            </h2>
            <p className="mt-1.5 text-sm text-[#52525B]">
              Use your CSR Custodian credentials.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="st-field space-y-1.5">
              <label
                htmlFor="admin-identifier"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Staff ID / HTU Email
              </label>
              <Input
                id="admin-identifier"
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
                placeholder="e.g., CSR-2026-001 or csr.custodian@htu.edu.ph"
                aria-describedby="admin-identifier-error"
                className="h-11 rounded-lg border-[#CBD5E1] bg-white px-3.5 text-sm text-[#18181B]"
              />
              <p
                id="admin-identifier-error"
                className="st-error-msg items-center gap-1.5 text-xs font-medium text-[#991B1B]"
              >
                <span>Enter your Staff ID or HTU email address.</span>
              </p>
            </div>

            <div className="st-field space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="admin-password"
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
                  id="admin-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  aria-describedby="admin-password-error"
                  className="h-11 rounded-lg border-[#CBD5E1] bg-white px-3.5 pr-11 text-sm text-[#18181B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-[#52525B] hover:text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p
                id="admin-password-error"
                className="st-error-msg items-center gap-1.5 text-xs font-medium text-[#991B1B]"
              >
                <span>Password must be at least 8 characters.</span>
              </p>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="mt-2 h-11 w-full rounded-lg bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Sign in</span>
                </>
              )}
            </Button>
          </form>

          {!isDesktop ? (
            <div className="mt-6 space-y-2 border-t border-[#E2E8F0] pt-4 text-center text-xs text-[#52525B]">
              <p>
                Student or Clinical Instructor?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[#005C8A] hover:underline"
                >
                  Go to the student and instructor sign in
                </Link>
              </p>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
