import * as webpush from "web-push";
import { and, eq, inArray } from "drizzle-orm";
import { db, pushSubscriptions, users } from "@/db";

export interface WebPushPayload {
  userId: number;
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface PushDispatchResult {
  sent: number;
  pruned: number;
  skipped: boolean;
}

let vapidConfigured = false;
let vapidAttempted = false;

export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function ensureVapidConfigured(): boolean {
  if (vapidAttempted) return vapidConfigured;
  vapidAttempted = true;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:csr@htu.edu.ph";

  if (!publicKey || !privateKey) {
    console.info(
      "[SupplyTrack Web Push] VAPID keys not configured; skipping push dispatch."
    );
    vapidConfigured = false;
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
  } catch (error) {
    console.error("[SupplyTrack Web Push] Invalid VAPID configuration:", error);
    vapidConfigured = false;
  }

  return vapidConfigured;
}

export async function sendWebPushToUsers(
  payloads: WebPushPayload[]
): Promise<PushDispatchResult> {
  if (payloads.length === 0) {
    return { sent: 0, pruned: 0, skipped: true };
  }

  if (!ensureVapidConfigured()) {
    return { sent: 0, pruned: 0, skipped: true };
  }

  const targetUserIds = Array.from(new Set(payloads.map((p) => p.userId)));
  const rows = await db
    .select({
      id: pushSubscriptions.id,
      user_id: pushSubscriptions.user_id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .innerJoin(users, eq(pushSubscriptions.user_id, users.id))
    .where(
      and(
        inArray(pushSubscriptions.user_id, targetUserIds),
        eq(users.push_notifications_enabled, true),
        eq(users.status, "Active")
      )
    );

  if (rows.length === 0) {
    return { sent: 0, pruned: 0, skipped: false };
  }

  const subsByUser = new Map<number, typeof rows>();
  for (const row of rows) {
    const existing = subsByUser.get(row.user_id) ?? [];
    existing.push(row);
    subsByUser.set(row.user_id, existing);
  }

  let sent = 0;
  const expiredIds = new Set<number>();

  await Promise.allSettled(
    payloads.flatMap((payload) => {
      const userSubs = subsByUser.get(payload.userId) ?? [];
      const bodyJson = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/",
        tag: payload.tag ?? `supplytrack-${payload.userId}`,
      });

      return userSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            bodyJson
          );
          sent += 1;
        } catch (err) {
          const statusCode =
            err && typeof err === "object" && "statusCode" in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : null;
          if (statusCode === 404 || statusCode === 410) {
            expiredIds.add(sub.id);
          } else {
            console.warn("[SupplyTrack Web Push] Delivery failed:", {
              subscriptionId: sub.id,
              statusCode,
            });
          }
        }
      });
    })
  );

  if (expiredIds.size > 0) {
    await db
      .delete(pushSubscriptions)
      .where(inArray(pushSubscriptions.id, Array.from(expiredIds)))
      .catch((err) => {
        console.warn("[SupplyTrack Web Push] Failed to prune expired subs:", err);
      });
  }

  return { sent, pruned: expiredIds.size, skipped: false };
}

export function buildPushTitleForType(notificationType: string): string {
  switch (notificationType) {
    case "RESERVATION_SUBMITTED":
      return "New Request";
    case "CI_ENDORSED":
      return "CI Approved Request";
    case "CI_DECLINED":
      return "CI Declined Request";
    case "CSR_APPROVED":
      return "Request Approved";
    case "CSR_DECLINED":
      return "Request Declined";
    case "CSR_CANCELLED_APPROVED":
      return "Approved Request Cancelled";
    case "RESERVATION_EXPIRED":
      return "Reservation Expired";
    case "RESERVATION_APPEALED":
      return "Request Appealed";
    case "PICKUP_REMINDER":
      return "Pickup Reminder";
    case "DUE_SOON_WARNING":
      return "Return Due Soon";
    case "OVERDUE_ALERT":
      return "Overdue Alert";
    case "CRON_MORNING_BRIEFING":
      return "Morning Briefing";
    case "CRON_EOD_SUMMARY":
      return "Daily Summary";
    default:
      return "SupplyTrack";
  }
}

export function buildPushUrlForType(notificationType: string): string {
  switch (notificationType) {
    case "CRON_MORNING_BRIEFING":
    case "CRON_EOD_SUMMARY":
      return "/admin/reservations";
    case "DUE_SOON_WARNING":
    case "OVERDUE_ALERT":
      return "/student";
    default:
      return "/";
  }
}
