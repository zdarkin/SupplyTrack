"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { HtuSeal } from "@/components/brand/seals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });

      const data = (await response.json()) as {
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        setErrorMessage(data.error ?? "Unable to send reset link.");
        return;
      }

      setSuccessMessage(
        data.message ??
          "If an active account matches that email or ID, a reset link has been sent."
      );
      setIdentifier("");
    } catch {
      setErrorMessage("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-canvas sm:p-6">
      <div className="bg-st-brand flex min-h-screen w-full max-w-[440px] flex-col overflow-hidden sm:min-h-0 sm:rounded-3xl sm:border sm:border-border/30 sm:shadow-lg">
        <header className="px-6 pt-5 pb-6 text-white">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-xs font-medium text-[#E0F2FE] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to sign in</span>
          </Link>

          <div className="mt-2 flex items-start justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl font-bold leading-tight text-white">
                Reset
                <br />
                Password
              </h1>
              <p className="mt-2 text-sm text-[#D6EEFA]">
                Get a single-use reset link by email
              </p>
            </div>
            <HtuSeal priority className="h-16 w-16" />
          </div>
        </header>

        <section className="flex flex-1 flex-col rounded-t-[28px] bg-surface-canvas px-6 pt-6 pb-8">
          {errorMessage ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {successMessage ? (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-[#DCFCE7] px-3.5 py-3 text-sm text-[#166534]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="st-field space-y-1.5">
              <label
                htmlFor="forgot-identifier"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Registered Email or ID Number
              </label>
              <Input
                id="forgot-identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                spellCheck={false}
                required
                minLength={3}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g., name@htu.edu.ph or BSN-26-0101"
                className="h-11 rounded-xl border-[#CBD5E1] bg-white px-3.5 text-sm text-[#18181B]"
              />
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-12 w-full rounded-xl bg-[#0070A8] text-sm font-semibold text-white hover:bg-[#005C8A]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending link...</span>
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4" />
                  <span>Send Reset Link</span>
                </>
              )}
            </Button>
          </form>

          <p className="mt-5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-3 text-xs leading-relaxed text-[#52525B]">
            Lost access to your registered email? Visit the Central Supply Room
            counter so a CSR Custodian can reset your password or update your
            email address for you.
          </p>
        </section>
      </div>
    </main>
  );
}
