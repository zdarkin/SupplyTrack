import { eq } from "drizzle-orm";
import { CalendarDays, CheckCircle2, ClipboardCheck, QrCode } from "lucide-react";
import { academicTerms, db } from "@/db";
import { requirePageRole } from "@/lib/auth/server";
import { HtuSeal } from "@/components/brand/seals";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function ClinicalInstructorPortalPage() {
  const user = await requirePageRole(["Clinical Instructor"]);

  const [activeTerm] = await db
    .select()
    .from(academicTerms)
    .where(eq(academicTerms.is_active, true))
    .limit(1);

  return (
    <main className="min-h-screen bg-[#DCDFE4] sm:py-6">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-hidden bg-[#006CA7] sm:min-h-0 sm:rounded-3xl sm:border sm:border-[#005A8C]/20 sm:shadow-lg">
        {/* Clinical Instructor Mobile Header */}
        <header className="px-6 pt-7 pb-6 text-white">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8EC5EA]">
                HTU CNHS &bull; Clinical Instructor
              </p>
              <h1 className="mt-1.5 font-serif text-2xl font-bold leading-snug text-white">
                {user.full_name}
              </h1>
              <p className="mt-1 text-xs text-[#E0F2FE] tabular-nums">
                {user.id_number} &bull;{" "}
                {user.department ?? "College of Nursing and Health Sciences"}
              </p>
            </div>
            <HtuSeal className="h-14 w-14 shrink-0" />
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
              <span>Verified Faculty</span>
            </Badge>

            <SignOutButton
              redirectTo="/login"
              variant="outline"
              size="sm"
              className="h-8 border-white/30 bg-[#005A8C] text-white hover:bg-[#004C78] hover:text-white"
            />
          </div>
        </header>

        {/* Rounded Cool-Gray Content Sheet */}
        <section className="flex-1 space-y-4 rounded-t-[28px] bg-[#DCDFE4] px-5 pt-6 pb-8">
          <Card className="border-[#CBD5E1] bg-white shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                  <CalendarDays className="h-4 w-4 text-[#006CA7]" />
                  <span>Active Academic Term</span>
                </CardTitle>
                {activeTerm ? (
                  <Badge
                    className={
                      activeTerm.reservation_intake_open
                        ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                        : "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                    }
                  >
                    {activeTerm.reservation_intake_open
                      ? "Intake Open"
                      : "Intake Closed"}
                  </Badge>
                ) : null}
              </div>
              <CardDescription className="text-xs text-[#52525B] tabular-nums">
                {activeTerm
                  ? `AY ${activeTerm.school_year} • Trimester ${activeTerm.trimester} • CSR Hours ${activeTerm.operating_hours_start.slice(0, 5)}–${activeTerm.operating_hours_end.slice(0, 5)}`
                  : "No active academic term configured yet."}
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="border-[#CBD5E1] bg-white shadow-sm">
            <CardContent className="flex items-start gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#92400E]">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#18181B]">
                  Tier-1 Student Endorsement Queue
                </p>
                <p className="mt-0.5 text-xs text-[#52525B]">
                  Reviewing and endorsing student borrowing requests with
                  optional remarks will be enabled in Slice 2.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#CBD5E1] bg-white shadow-sm">
            <CardContent className="flex items-start gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#18181B]">
                  Class-Section Reservations &amp; Counter QR
                </p>
                <p className="mt-0.5 text-xs text-[#52525B]">
                  Direct CSR class equipment reservations and personal faculty
                  claim QR codes will be enabled in Slice 2.
                </p>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}
