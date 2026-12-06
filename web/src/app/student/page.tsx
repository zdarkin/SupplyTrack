import { requirePageRole } from "@/lib/auth/server";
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

  const [initialCatalog, initialReservations] = await Promise.all([
    getBorrowerCatalog(user, "default"),
    listHydratedReservations({
      role: "Nursing Student",
      userId: user.id,
    }),
  ]);

  return (
    <StudentShell
      user={user}
      initialCatalog={initialCatalog}
      initialReservations={initialReservations}
      defaultTodayIso={getLocalTodayIso()}
      defaultTomorrowIso={getLocalTomorrowIso()}
    />
  );
}
