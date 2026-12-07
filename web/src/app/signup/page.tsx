"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { HtuSeal } from "@/components/brand/seals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function StudentSignupPage() {
  const router = useRouter();
  const [idNumber, setIdNumber] = useState("");
  const [yearLevel, setYearLevel] = useState("1");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!privacyConsent) {
      setErrorMessage("Please agree to the RA 10173 Data Privacy notice.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_number: idNumber,
          year_level: Number(yearLevel),
          full_name: fullName,
          email,
          password,
          privacy_consent: privacyConsent,
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setErrorMessage(
          data.error ?? "Unable to register your student account."
        );
        return;
      }

      router.push(data.redirectTo ?? "/student");
      router.refresh();
    } catch {
      setErrorMessage("Network error while registering. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#DCDFE4] sm:p-6">
      <div className="flex min-h-screen w-full max-w-[440px] flex-col overflow-hidden bg-[#006CA7] sm:min-h-0 sm:rounded-3xl sm:border sm:border-[#005A8C]/20 sm:shadow-lg">
        {/* HTU Clinical Blue Mobile Header */}
        <header className="px-6 pt-5 pb-6 text-white">
          <Link
            href="/login"
            aria-label="Back to log in"
            className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#E0F2FE] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Log In</span>
          </Link>

          <div className="mt-4 flex items-start justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl font-bold leading-tight text-white">
                Create Your
                <br />
                Account
              </h1>
              <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8EC5EA]">
                SUPPLYTRACK &bull; CNHS STUDENT PORTAL
              </p>
            </div>
            <HtuSeal priority className="h-16 w-16" />
          </div>
        </header>

        {/* Cool-Gray Form Sheet */}
        <section className="flex flex-1 flex-col rounded-t-[28px] bg-[#DCDFE4] px-6 pt-6 pb-8">
          {errorMessage ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="st-field space-y-1.5">
                <label
                  htmlFor="signup-student-id"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  Student ID
                </label>
                <Input
                  id="signup-student-id"
                  name="id_number"
                  type="text"
                  spellCheck={false}
                  autoCapitalize="characters"
                  enterKeyHint="next"
                  required
                  minLength={3}
                  maxLength={32}
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  placeholder="e.g., BSN-26-0103"
                  className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 text-sm text-[#18181B] tabular-nums"
                />
                <p className="st-error-msg text-xs font-medium text-[#991B1B]">
                  Enter a valid Student ID (3+ characters).
                </p>
              </div>

              <div className="st-field space-y-1.5">
                <label
                  htmlFor="signup-year-level"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  Year Level (1&ndash;4)
                </label>
                <select
                  id="signup-year-level"
                  name="year_level"
                  required
                  value={yearLevel}
                  onChange={(e) => setYearLevel(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B] focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#006CA7]/25"
                >
                  <option value="1">Level 1 (BSN I)</option>
                  <option value="2">Level 2 (BSN II)</option>
                  <option value="3">Level 3 (BSN III)</option>
                  <option value="4">Level 4 (BSN IV)</option>
                </select>
              </div>
            </div>

            <div className="st-field space-y-1.5">
              <label
                htmlFor="signup-full-name"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                Full Name
              </label>
              <Input
                id="signup-full-name"
                name="full_name"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 text-sm text-[#18181B]"
              />
              <p className="st-error-msg text-xs font-medium text-[#991B1B]">
                Enter your full name.
              </p>
            </div>

            <div className="st-field space-y-1.5">
              <label
                htmlFor="signup-email"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                HTU Email
              </label>
              <Input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@htu.edu.ph"
                className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 text-sm text-[#18181B]"
              />
              <p className="st-error-msg text-xs font-medium text-[#991B1B]">
                Enter a valid email address (e.g., name@htu.edu.ph).
              </p>
            </div>

            <div className="st-field space-y-1.5">
              <label
                htmlFor="signup-password"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                Password
              </label>
              <p id="signup-password-hint" className="text-xs text-[#3F4756]">
                Minimum 8 characters. Browser password suggestions are supported.
              </p>
              <div className="relative">
                <Input
                  id="signup-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  minLength={8}
                  maxLength={128}
                  aria-describedby="signup-password-hint"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a password (8+ characters)"
                  className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 pr-11 text-sm text-[#18181B]"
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

            <div className="rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-3">
              <label
                htmlFor="privacy-consent"
                className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[#3F4756]"
              >
                <input
                  id="privacy-consent"
                  name="privacy_consent"
                  type="checkbox"
                  required
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CBD5E1] accent-[#0070A8]"
                />
                <span>
                  I agree to RA 10173 data collection for CSR equipment
                  borrowing.
                </span>
              </label>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-12 w-full rounded-full bg-[#0070A8] text-base font-semibold text-white hover:bg-[#005C8A]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Creating Account...</span>
                </>
              ) : (
                "Create Student Account"
              )}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-[#3F4756]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#005C8A] hover:underline"
            >
              Log In
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
