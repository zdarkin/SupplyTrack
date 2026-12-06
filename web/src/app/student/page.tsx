import { and, asc, eq, sql } from "drizzle-orm";
import { CalendarDays, CheckCircle2, ClipboardList, QrCode, ShieldAlert } from "lucide-react";
import {
  academicTerms,
  clinicalProcedures,
  db,
  procedureEquipment,
} from "@/db";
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

export default async function StudentPortalPage() {
  const user = await requirePageRole(["Nursing Student"]);

  const [activeTerm] = await db
    .select()
    .from(academicTerms)
    .where(eq(academicTerms.is_active, true))
    .limit(1);

  const studentLevel = user.year_level ?? 1;
  const currentTrimester = activeTerm?.trimester ?? 1;

  const matchingProcedures = await db
    .select({
      id: clinicalProcedures.id,
      procedure_name: clinicalProcedures.procedure_name,
      description: clinicalProcedures.description,
      target_year_level: clinicalProcedures.target_year_level,
      target_trimester: clinicalProcedures.target_trimester,
      item_count: sql<number>`COUNT(${procedureEquipment.id})`,
    })
    .from(clinicalProcedures)
    .leftJoin(
      procedureEquipment,
      eq(clinicalProcedures.id, procedureEquipment.procedure_id)
    )
    .where(
      and(
        eq(clinicalProcedures.target_year_level, studentLevel),
        eq(clinicalProcedures.target_trimester, currentTrimester)
      )
    )
    .groupBy(clinicalProcedures.id)
    .orderBy(asc(clinicalProcedures.procedure_name));

  return (
    <main className="min-h-screen bg-[#DCDFE4] sm:py-6">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-hidden bg-[#006CA7] sm:min-h-0 sm:rounded-3xl sm:border sm:border-[#005A8C]/20 sm:shadow-lg">
        {/* Student Mobile Header */}
        <header className="px-6 pt-7 pb-6 text-white">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8EC5EA]">
                HTU CNHS &bull; Nursing Student
              </p>
              <h1 className="mt-1.5 font-serif text-2xl font-bold leading-snug text-white">
                Hello, {user.full_name.split(" ")[0]}
              </h1>
              <p className="mt-1 text-xs text-[#E0F2FE] tabular-nums">
                {user.id_number} &bull; Level {studentLevel} ({user.department ?? "BS Nursing"})
              </p>
            </div>
            <HtuSeal className="h-14 w-14 shrink-0" />
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <Badge
              className={
                user.status === "Clearance Freeze"
                  ? "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                  : "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
              }
            >
              {user.status === "Clearance Freeze" ? (
                <>
                  <ShieldAlert className="mr-1 h-3.5 w-3.5" />
                  <span>Clearance Freeze</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                  <span>Clearance Good</span>
                </>
              )}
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
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#18181B]">
                  <ClipboardList className="h-4 w-4 text-[#006CA7]" />
                  <span>Level {studentLevel} Clinical Procedures</span>
                </CardTitle>
                <span className="text-xs font-medium text-[#52525B] tabular-nums">
                  {matchingProcedures.length} kits
                </span>
              </div>
              <CardDescription className="text-xs text-[#52525B]">
                Default curriculum procedures for Level {studentLevel}, Trimester{" "}
                {currentTrimester}. Full reservation &amp; QR checkout flows
                arrive in Slice 2.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-0">
              {matchingProcedures.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#52525B]">
                  No procedure bundles are mapped for Level {studentLevel},
                  Trimester {currentTrimester} yet.
                </p>
              ) : (
                matchingProcedures.map((proc) => (
                  <div
                    key={proc.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#18181B]">
                        {proc.procedure_name}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#52525B]">
                        {proc.description}
                      </p>
                    </div>
                    <Badge className="shrink-0 bg-[#E7F2F8] text-[#005C8A] tabular-nums hover:bg-[#E7F2F8]">
                      {Number(proc.item_count)} items
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-[#CBD5E1] bg-white shadow-sm">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E7F2F8] text-[#006CA7]">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#18181B]">
                  Student Counter QR &amp; Reservations
                </p>
                <p className="text-xs text-[#52525B]">
                  Borrower QR pass, CI selection, and ad-hoc equipment booking
                  will be enabled in Slice 2.
                </p>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}
