import { requirePageRole } from "@/lib/auth/server";
import { remoteApiFetch } from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  computeCsrReservationCounts,
  listHydratedReservations,
  type ReservationRecord,
} from "@/lib/reservations";
import { DesktopOfflineNotice } from "@/components/admin/desktop-offline-notice";
import { ReservationsReview } from "@/components/admin/reservations-review";

export const dynamic = "force-dynamic";

export default async function AdminReservationsReviewPage() {
  const user = await requirePageRole(["CSR Custodian"]);

  if (isDesktopMode()) {
    const remote = await remoteApiFetch("/api/reservations", {
      timeoutMs: 5000,
    });
    if (!remote.ok || !remote.response.ok) {
      return <DesktopOfflineNotice sectionName="Reservations" />;
    }
    const data = (await remote.response.json().catch(() => null)) as {
      reservations?: ReservationRecord[];
    } | null;
    if (!Array.isArray(data?.reservations)) {
      return <DesktopOfflineNotice sectionName="Reservations" />;
    }
    return (
      <ReservationsReview
        initialReservations={data.reservations}
        initialCounts={computeCsrReservationCounts(data.reservations)}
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
