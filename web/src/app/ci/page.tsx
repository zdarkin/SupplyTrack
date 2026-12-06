import { requirePageRole } from "@/lib/auth/server";
import { listHydratedBorrowings } from "@/lib/borrowings";
import {
  getBorrowerCatalog,
  getLocalTodayIso,
  getLocalTomorrowIso,
  listHydratedReservations,
} from "@/lib/reservations";
import { CiShell } from "@/components/ci/ci-shell";

export const dynamic = "force-dynamic";

export default async function ClinicalInstructorPortalPage() {
  const user = await requirePageRole(["Clinical Instructor"]);

  const [initialCatalog, initialReservations, initialBorrowings] =
    await Promise.all([
      getBorrowerCatalog(user, "all"),
      listHydratedReservations({
        role: "Clinical Instructor",
        userId: user.id,
      }),
      listHydratedBorrowings({ borrowerUserId: user.id }),
    ]);

  return (
    <CiShell
      user={user}
      initialCatalog={initialCatalog}
      initialReservations={initialReservations}
      initialBorrowings={initialBorrowings}
      defaultTodayIso={getLocalTodayIso()}
      defaultTomorrowIso={getLocalTomorrowIso()}
    />
  );
}
