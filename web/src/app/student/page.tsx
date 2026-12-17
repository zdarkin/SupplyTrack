import { requirePageRole } from "@/lib/auth/server";
import { listHydratedBorrowings } from "@/lib/borrowings";
import { signBorrowerIdentityQrToken } from "@/lib/qr-hmac";
import { computeBorrowerQrCycleState } from "@/lib/qr-protocol";
import {
  getBorrowerCatalog,
  getLocalTodayIso,
  getLocalTomorrowIso,
  listHydratedReservations,
} from "@/lib/reservations";
import { StudentShell } from "@/components/student/student-shell";

export const dynamic = "force-dynamic";

export default async function StudentPortalPage() {
  const user = await requirePageRole(["Nursing Student"]);

  const [initialCatalog, initialReservations, initialBorrowings] =
    await Promise.all([
      getBorrowerCatalog(user, "default"),
      listHydratedReservations({
        role: "Nursing Student",
        userId: user.id,
      }),
      listHydratedBorrowings({ borrowerUserId: user.id }),
    ]);

  const cycle = computeBorrowerQrCycleState(initialBorrowings);
  const identityQrToken = signBorrowerIdentityQrToken(
    user.id_number,
    cycle.cycleNonce
  );

  return (
    <StudentShell
      user={user}
      identityQrToken={identityQrToken}
      initialQrPhase={cycle.phase}
      initialCatalog={initialCatalog}
      initialReservations={initialReservations}
      initialBorrowings={initialBorrowings}
      defaultTodayIso={getLocalTodayIso()}
      defaultTomorrowIso={getLocalTomorrowIso()}
    />
  );
}
