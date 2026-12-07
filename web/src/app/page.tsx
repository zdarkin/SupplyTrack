import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ShieldCheck, Smartphone, ClipboardList } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth/server";
import { getRoleHomePath } from "@/lib/auth/session";
import { CnhsSeal, HtuSeal } from "@/components/brand/seals";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function HomePage() {
  const user = await getAuthenticatedUser();
  if (user) {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <main className="min-h-screen bg-[#DCDFE4] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <Card className="overflow-hidden border-[#CBD5E1] bg-white shadow-sm">
          <div className="bg-[#006CA7] px-6 py-7 text-white sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8EC5EA]">
                  Holy Trinity University • College of Nursing &amp; Health Sciences
                </p>
                <h1 className="font-serif text-3xl font-bold tracking-tight text-white">
                  SupplyTrack Digital Logbook
                </h1>
                <p className="max-w-2xl text-sm text-[#E0F2FE]">
                  Central Supply Room equipment borrowing, curriculum procedure
                  bundling, and predictive stock data analysis.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <HtuSeal priority className="h-14 w-14" />
                <CnhsSeal priority className="h-14 w-14" />
              </div>
            </div>
          </div>

          <CardContent className="grid gap-5 p-6 sm:grid-cols-2 sm:p-8">
            <Card className="border-[#CBD5E1] bg-white shadow-none">
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
                    Borrowers &amp; Faculty
                  </Badge>
                </div>
                <CardTitle className="text-lg font-semibold text-[#18181B]">
                  Student &amp; Clinical Instructor Portal
                </CardTitle>
                <CardDescription className="text-sm text-[#52525B]">
                  Browse CNHS procedure bundles, submit equipment reservations,
                  endorse student requests, and display your counter QR code.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0070A8] px-4 text-sm font-medium text-white transition-colors hover:bg-[#005C8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                >
                  <span>Portal Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex h-10 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                >
                  Student Sign Up
                </Link>
              </CardContent>
            </Card>

            <Card className="border-[#CBD5E1] bg-white shadow-none">
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                    CSR Staff Desk
                  </Badge>
                </div>
                <CardTitle className="text-lg font-semibold text-[#18181B]">
                  CSR Custodian Workstation
                </CardTitle>
                <CardDescription className="text-sm text-[#52525B]">
                  Manage master apparatus inventory, active academic terms,
                  curriculum procedure bundles, faculty verification, and desk
                  releases.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-1">
                <Link
                  href="/admin/login"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0070A8] px-4 text-sm font-medium text-white transition-colors hover:bg-[#005C8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
                >
                  <ClipboardList className="h-4 w-4" />
                  <span>CSR Staff Log In</span>
                </Link>
              </CardContent>
            </Card>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
