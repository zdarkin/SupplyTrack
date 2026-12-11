import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth/server";
import { getRoleHomePath } from "@/lib/auth/session";
import { CnhsSeal, HtuSeal } from "@/components/brand/seals";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7] focus-visible:ring-offset-2";

export default async function HomePage() {
  const user = await getAuthenticatedUser();
  if (user) {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <main className="min-h-screen bg-[#DCDFE4] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white">
        <header className="flex items-center justify-between gap-6 bg-[#006CA7] px-6 py-7 text-white sm:px-8">
          <div className="min-w-0">
            <p className="text-sm text-[#8EC5EA]">
              Holy Trinity University, College of Nursing and Health Sciences
            </p>
            <h1 className="mt-1 font-serif text-3xl font-bold leading-tight">
              SupplyTrack
            </h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[#E0F2FE]">
              Borrow Central Supply Room equipment for your clinical
              procedures, and track what is on the shelf.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <HtuSeal priority className="h-14 w-14" />
            <CnhsSeal priority className="h-14 w-14" />
          </div>
        </header>

        <section className="px-6 py-8 sm:px-8">
          <h2 className="text-lg font-semibold text-[#18181B]">
            Students and Clinical Instructors
          </h2>
          <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-[#52525B]">
            Pick a procedure kit, reserve it for your lab date, and show your
            QR pass at the counter. Instructors endorse student requests here
            too.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href="/login"
              className={`inline-flex h-11 items-center rounded-xl bg-[#0070A8] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#005C8A] ${focusRing}`}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className={`inline-flex h-11 items-center rounded-xl border border-[#CBD5E1] bg-white px-5 text-sm font-semibold text-[#18181B] transition-colors hover:bg-[#F4F4F5] ${focusRing}`}
            >
              Create a student account
            </Link>
          </div>
        </section>

        <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4 text-sm text-[#52525B] sm:px-8">
          Working the supply room counter?{" "}
          <Link
            href="/admin/login"
            className={`rounded font-semibold text-[#005C8A] underline-offset-4 hover:underline ${focusRing}`}
          >
            CSR Custodian sign in
          </Link>
        </footer>
      </div>
    </main>
  );
}
