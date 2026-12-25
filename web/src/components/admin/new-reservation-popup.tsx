"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing } from "lucide-react";
import { useOfflineSync } from "@/components/admin/offline-sync-provider";
import type { ReservationRecord } from "@/lib/reservations";
import { formatShortDate } from "@/lib/format";
import { formatTime12Hour } from "@/lib/reservations-shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const SEEN_KEY = "supplytrack_seen_csr_reservation_ids";

export function NewReservationPopup() {
  const router = useRouter();
  const { isDesktop, isOnline } = useOfflineSync();
  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const [incoming, setIncoming] = useState<ReservationRecord | null>(null);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(SEEN_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as number[];
        if (Array.isArray(parsed)) {
          seenIdsRef.current = new Set(parsed.filter((n) => Number.isFinite(n)));
        }
      }
    } catch {
      // Ignore storage errors
    }

    function persistSeen() {
      try {
        window.sessionStorage.setItem(
          SEEN_KEY,
          JSON.stringify(Array.from(seenIdsRef.current))
        );
      } catch {
        // Ignore storage errors
      }
    }

    async function checkIncoming() {
      if (
        document.visibilityState !== "visible" ||
        (isDesktop && !isOnline) ||
        (typeof navigator !== "undefined" && !navigator.onLine)
      ) {
        return;
      }

      try {
        const res = await fetch("/api/reservations", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          reservations?: ReservationRecord[];
        };
        if (!Array.isArray(data.reservations)) return;

        const actionable = data.reservations.filter(
          (r) =>
            r.status === "Pending CSR Review" || r.status === "Appealed"
        );

        if (!initializedRef.current) {
          initializedRef.current = true;
          for (const r of actionable) {
            seenIdsRef.current.add(r.id);
          }
          persistSeen();
          return;
        }

        const fresh = actionable.find((r) => !seenIdsRef.current.has(r.id));
        if (fresh) {
          for (const r of actionable) {
            seenIdsRef.current.add(r.id);
          }
          persistSeen();
          setIncoming(fresh);
        }
      } catch {
        // Ignore transient offline/poll errors
      }
    }

    void checkIncoming();
    const timer = window.setInterval(() => {
      void checkIncoming();
    }, 15000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isDesktop, isOnline]);

  if (!incoming) return null;

  return (
    <Dialog
      open={Boolean(incoming)}
      onOpenChange={(open) => {
        if (!open) setIncoming(null);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2 text-[#006CA7]">
            <BellRing className="h-5 w-5" />
            <DialogTitle>
              {incoming.status === "Appealed"
                ? "Reservation Appealed"
                : "New Reservation"}
            </DialogTitle>
          </div>
          <DialogDescription>
            {incoming.requester.full_name} ({incoming.request_type}) submitted{" "}
            <strong className="text-foreground">{incoming.code}</strong> for CSR
            review.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5 rounded-xl border border-border bg-surface-subtle p-3.5 text-xs text-muted-foreground">
          <p>
            <strong className="text-foreground">Request:</strong>{" "}
            {incoming.procedure?.procedure_name ??
              `Ad-Hoc Kit (${incoming.items.length} items)`}
          </p>
          <p>
            <strong className="text-foreground">Pickup:</strong>{" "}
            {formatShortDate(incoming.reserved_date)}, {incoming.time_slot}
          </p>
          {incoming.return_date ? (
            <p>
              <strong className="text-foreground">Target Return:</strong>{" "}
              {formatShortDate(incoming.return_date)}
              {incoming.return_time
                ? ` at ${formatTime12Hour(incoming.return_time)}`
                : ""}
            </p>
          ) : null}
          {incoming.class_section ? (
            <p>
              <strong className="text-foreground">Block:</strong>{" "}
              {incoming.class_section}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setIncoming(null)}
          >
            Dismiss
          </Button>
          <Button
            type="button"
            onClick={() => {
              setIncoming(null);
              router.push("/admin/reservations");
              router.refresh();
            }}
            className="bg-primary-action text-white hover:bg-primary-deep"
          >
            Review Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
