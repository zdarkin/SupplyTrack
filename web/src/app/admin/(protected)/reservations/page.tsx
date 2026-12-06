import { requirePageRole } from "@/lib/auth/server";
import {
  computeCsrReservationCounts,
  listHydratedReservations,
} from "@/lib/reservations";
import { ReservationsReview } from "@/components/admin/reservations-review";

export const dynamic = "force-dynamic";

export default async function AdminReservationsReviewPage() {
  const user = await requirePageRole(["CSR Custodian"]);

  const initialReservations = await listHydratedReservations({
    role: "CSR Custodian",
    userId: user.id,
  });
  const initialCounts = computeCsrReservationCounts(initialReservations);

  return (
    <ReservationsReview
      initialReservations={initialReservations}
      initialCounts={initialCounts}
    />
  );
}
