import { requirePageRole } from "@/lib/auth/server";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  listReservationsFromSqlite,
  saveReservationsToSqlite,
} from "@/lib/desktop-sqlite";
import {
  computeCsrReservationCounts,
  listHydratedReservations,
  type ReservationRecord,
} from "@/lib/reservations";
import { ReservationsReview } from "@/components/admin/reservations-review";

export const dynamic = "force-dynamic";

export default async function AdminReservationsReviewPage() {
  const user = await requirePageRole(["CSR Custodian"]);

  if (isDesktopMode()) {
    const remote = await remoteApiFetch("/api/reservations", {
      timeoutMs: 4500,
    });
    if (remote.ok && remote.response.ok) {
      const data = (await remote.response.json().catch(() => null)) as {
        reservations?: ReservationRecord[];
      } | null;
      if (Array.isArray(data?.reservations)) {
        saveReservationsToSqlite(data.reservations);
        return (
          <ReservationsReview
            initialReservations={data.reservations}
            initialCounts={computeCsrReservationCounts(data.reservations)}
            initialOfflineMode={false}
          />
        );
      }
    }

    const cached = listReservationsFromSqlite();
    return (
      <ReservationsReview
        initialReservations={cached}
        initialCounts={computeCsrReservationCounts(cached)}
        initialOfflineMode={true}
      />
    );
  }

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
