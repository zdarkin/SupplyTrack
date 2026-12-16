"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCheck,
  Loader2,
  Mail,
  RefreshCw,
} from "lucide-react";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import type { NotificationItemDto } from "@/lib/notifications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const REFRESH_NOTIFICATIONS_EVENT = "supplytrack:refresh-notifications";

export function dispatchNotificationRefresh(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(REFRESH_NOTIFICATIONS_EVENT));
  }
}

interface NotificationBellProps {
  variant?: "on-blue" | "on-white";
}

function formatNotificationTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(dt);
}

function getChannelLabel(channel: NotificationItemDto["channel"]): string {
  if (channel === "Both") return "In-App & Email";
  return channel;
}

export function NotificationBell({
  variant = "on-white",
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItemDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const data = (await response.json()) as {
        notifications?: NotificationItemDto[];
        unreadCount?: number;
        error?: string;
      };
      if (!response.ok || !data.notifications) {
        throw new UserFacingError(
          data.error ?? "Unable to load notifications right now."
        );
      }
      setItems(data.notifications);
      setUnreadCount(data.unreadCount ?? 0);
    } catch (err) {
      setError(
        getSafeErrorMessage(err, "Unable to load notifications right now.")
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();

    const interval = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        void loadNotifications();
      }
    }, 15000);

    const handleRefreshEvent = () => {
      void loadNotifications();
    };
    window.addEventListener(REFRESH_NOTIFICATIONS_EVENT, handleRefreshEvent);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener(
        REFRESH_NOTIFICATIONS_EVENT,
        handleRefreshEvent
      );
    };
  }, [loadNotifications]);

  async function markOneRead(notificationId: number) {
    setItems((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notification_id: notificationId }),
      });
      const data = (await res.json()) as { unreadCount?: number };
      if (res.ok && typeof data.unreadCount === "number") {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      void loadNotifications();
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mark_all: true }),
      });
      const data = (await res.json()) as { unreadCount?: number };
      if (res.ok) {
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnreadCount(data.unreadCount ?? 0);
      }
    } finally {
      setMarkingAll(false);
    }
  }

  const triggerClass =
    variant === "on-blue"
      ? "relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/25 bg-[#005A8C] text-white transition-colors hover:bg-[#004C78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      : "relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#3F4756] transition-colors hover:bg-[#F4F4F5] hover:text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]";

  return (
    <>
      <span className="relative inline-flex shrink-0">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            void loadNotifications();
          }}
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : "Notifications"
          }
          className={triggerClass}
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
        </button>
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold leading-4 text-white tabular-nums shadow-sm"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </span>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 border-l border-[#CBD5E1] bg-[#F8FAFC] p-0 sm:max-w-md"
        >
          <SheetHeader className="border-b border-[#CBD5E1] bg-white px-5 py-4">
            <div className="flex items-center justify-between gap-2 pr-8">
              <div>
                <SheetTitle className="font-serif text-lg font-bold text-[#18181B]">
                  Notifications
                </SheetTitle>
                <SheetDescription className="text-xs text-[#52525B] tabular-nums">
                  {unreadCount > 0
                    ? `${unreadCount} unread alert${unreadCount === 1 ? "" : "s"}`
                    : "All alerts caught up"}
                </SheetDescription>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadNotifications()}
                  disabled={loading}
                  aria-label="Refresh notifications"
                  className="min-h-10 min-w-10 border-[#CBD5E1] bg-white px-2.5 text-xs text-[#3F4756]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </Button>
                {unreadCount > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void markAllRead()}
                    disabled={markingAll}
                    className="min-h-10 border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#005C8A]"
                  >
                    {markingAll ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Mark all read</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </SheetHeader>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
              >
                {error}
              </div>
            ) : null}

            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#52525B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#006CA7]" />
                <span>Loading notifications...</span>
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-6 text-center">
                <Bell
                  className="mx-auto h-6 w-6 text-[#52525B]"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-semibold text-[#18181B]">
                  No notifications yet
                </p>
                <p className="mt-1 text-xs text-[#52525B]">
                  Updates from reservation submissions, CI endorsements, and CSR
                  approvals appear here automatically.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const resCode = item.reservation_id
                  ? `#RES-${String(item.reservation_id).padStart(4, "0")}`
                  : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!item.is_read) {
                        void markOneRead(item.id);
                      }
                    }}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7] ${
                      item.is_read
                        ? "border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]"
                        : "border-[#006CA7]/35 bg-[#E7F2F8]/70 hover:bg-[#E7F2F8]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!item.is_read ? (
                          <span
                            aria-label="Unread"
                            className="h-2 w-2 rounded-full bg-[#0070A8]"
                          />
                        ) : null}
                        {resCode ? (
                          <Badge className="bg-[#E7F2F8] text-[#005C8A] tabular-nums hover:bg-[#E7F2F8]">
                            {resCode}
                          </Badge>
                        ) : null}
                        <Badge className="border border-[#E2E8F0] bg-white text-[#52525B] hover:bg-white">
                          <Mail className="h-3 w-3" aria-hidden="true" />
                          <span>{getChannelLabel(item.channel)}</span>
                        </Badge>
                      </div>
                      <span className="text-[11px] font-medium text-[#52525B] tabular-nums">
                        {formatNotificationTime(item.created_at)}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#18181B]">
                      {item.message}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
