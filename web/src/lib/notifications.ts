import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, notifications, roles, users } from "@/db";
import {
  buildPushTitleForType,
  buildPushUrlForType,
  sendWebPushToUsers,
} from "@/lib/push";

export interface EmailDispatchPayload {
  to: string;
  recipientName: string;
  subject: string;
  body: string;
  reservationId?: number | null;
  notificationType: string;
}

export interface EmailProviderResult {
  delivered: boolean;
  provider: "resend" | "webhook" | "console-dev";
  error?: string;
}

export interface NotificationItemDto {
  id: number;
  user_id: number;
  reservation_id: number | null;
  notification_type: string;
  channel: "In-App" | "Email" | "Both";
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface CreateNotificationParams {
  user_id: number;
  reservation_id?: number | null;
  notification_type: string;
  channel?: "In-App" | "Email" | "Both";
  message: string;
  emailSubject?: string;
}

function buildEmailHtml(payload: EmailDispatchPayload): string {
  const escapedBody = payload.body
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #CBD5E1;border-radius:12px;overflow:hidden;background:#FFFFFF;">
      <div style="background:#006CA7;padding:16px 20px;color:#FFFFFF;">
        <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#8EC5EA;">HTU CNHS Central Supply Room</p>
        <h2 style="margin:4px 0 0;font-size:18px;">SupplyTrack Notification</h2>
      </div>
      <div style="padding:20px;color:#18181B;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 12px;">Hello ${payload.recipientName.replace(/</g, "&lt;")},</p>
        <p style="margin:0 0 16px;">${escapedBody}</p>
        <p style="margin:0;font-size:12px;color:#52525B;">Holy Trinity University • College of Nursing and Health Sciences</p>
      </div>
    </div>
  `.trim();
}

/**
 * Modular email notification hook. Dispatches via Resend (RESEND_API_KEY) or
 * EMAIL_WEBHOOK_URL when configured, or logs a structured dev event.
 */
export async function sendEmailNotification(
  payload: EmailDispatchPayload
): Promise<EmailProviderResult> {
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from:
            process.env.EMAIL_FROM?.trim() ||
            "SupplyTrack CNHS CSR <onboarding@resend.dev>",
          to: [payload.to],
          subject: payload.subject,
          text: payload.body,
          html: buildEmailHtml(payload),
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "");
        console.warn("[SupplyTrack Email Hook] Resend rejected request:", {
          status: response.status,
          to: payload.to,
          notificationType: payload.notificationType,
          detail: errorBody.slice(0, 300),
        });
        return {
          delivered: false,
          provider: "resend",
          error: `Resend returned HTTP ${response.status}`,
        };
      }

      console.info("[SupplyTrack Email Hook] Delivered via Resend:", {
        to: payload.to,
        notificationType: payload.notificationType,
        reservationId: payload.reservationId ?? null,
      });
      return { delivered: true, provider: "resend" };
    } catch (error) {
      console.error("[SupplyTrack Email Hook] Resend dispatch failed:", error);
      return {
        delivered: false,
        provider: "resend",
        error: error instanceof Error ? error.message : "Resend dispatch failed",
      };
    }
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    console.info("[SupplyTrack Email Hook]", {
      to: payload.to,
      recipientName: payload.recipientName,
      subject: payload.subject,
      notificationType: payload.notificationType,
      reservationId: payload.reservationId ?? null,
    });
    return { delivered: true, provider: "console-dev" };
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const apiKey = process.env.EMAIL_WEBHOOK_API_KEY?.trim();
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        delivered: false,
        provider: "webhook",
        error: `Email webhook returned HTTP ${response.status}`,
      };
    }

    return { delivered: true, provider: "webhook" };
  } catch (error) {
    console.error("[SupplyTrack Email Hook] Dispatch failed:", error);
    return {
      delivered: false,
      provider: "webhook",
      error: error instanceof Error ? error.message : "Email dispatch failed",
    };
  }
}

export async function getActiveCsrCustodians(): Promise<
  Array<{ id: number; full_name: string; email: string }>
> {
  return db
    .select({
      id: users.id,
      full_name: users.full_name,
      email: users.email,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(and(eq(roles.role_name, "CSR Custodian"), eq(users.status, "Active")));
}

export async function createNotification(
  params: CreateNotificationParams
): Promise<void> {
  await notifyUsers([params]);
}

export async function notifyUsers(
  paramsList: CreateNotificationParams[]
): Promise<void> {
  if (paramsList.length === 0) return;

  await db.insert(notifications).values(
    paramsList.map((item) => ({
      user_id: item.user_id,
      reservation_id: item.reservation_id ?? null,
      notification_type: item.notification_type,
      channel: item.channel ?? "Both",
      message: item.message,
      is_read: false,
    }))
  );

  const recipientRows = await db
    .select({
      id: users.id,
      full_name: users.full_name,
      email: users.email,
      email_notifications_enabled: users.email_notifications_enabled,
      push_notifications_enabled: users.push_notifications_enabled,
    })
    .from(users)
    .where(
      inArray(
        users.id,
        Array.from(new Set(paramsList.map((t) => t.user_id)))
      )
    );

  const recipientMap = new Map(recipientRows.map((u) => [u.id, u]));

  const emailTargets = paramsList.filter((item) => {
    const channel = item.channel ?? "Both";
    if (channel !== "Email" && channel !== "Both") return false;
    const recipient = recipientMap.get(item.user_id);
    return Boolean(recipient && recipient.email_notifications_enabled);
  });

  if (emailTargets.length > 0) {
    await Promise.all(
      emailTargets.map((item) => {
        const recipient = recipientMap.get(item.user_id);
        if (!recipient) return Promise.resolve();
        return sendEmailNotification({
          to: recipient.email,
          recipientName: recipient.full_name,
          subject: item.emailSubject ?? "SupplyTrack CNHS CSR Notification",
          body: item.message,
          reservationId: item.reservation_id ?? null,
          notificationType: item.notification_type,
        });
      })
    );
  }

  const pushTargets = paramsList.filter((item) => {
    const recipient = recipientMap.get(item.user_id);
    return Boolean(recipient && recipient.push_notifications_enabled);
  });

  if (pushTargets.length > 0) {
    await sendWebPushToUsers(
      pushTargets.map((item) => ({
        userId: item.user_id,
        title: buildPushTitleForType(item.notification_type),
        body: item.message,
        url: buildPushUrlForType(item.notification_type),
        tag: item.reservation_id
          ? `st-res-${item.reservation_id}-${item.notification_type}`
          : `st-${item.notification_type}-${item.user_id}`,
      }))
    ).catch((err) => {
      console.warn("[SupplyTrack Web Push] Dispatch error:", err);
    });
  }
}

export async function getUserNotifications(
  userId: number,
  limit = 50
): Promise<{ notifications: NotificationItemDto[]; unreadCount: number }> {
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.user_id, userId))
    .orderBy(desc(notifications.created_at), desc(notifications.id))
    .limit(limit);

  const [unreadRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(notifications)
    .where(
      and(eq(notifications.user_id, userId), eq(notifications.is_read, false))
    );

  return {
    notifications: rows.map((row) => ({
      id: row.id,
      user_id: row.user_id,
      reservation_id: row.reservation_id,
      notification_type: row.notification_type,
      channel: row.channel,
      message: row.message,
      is_read: row.is_read,
      created_at:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    })),
    unreadCount: Number(unreadRow?.count ?? 0),
  };
}

export async function markNotificationsRead(
  userId: number,
  options: { notificationId?: number; markAll?: boolean }
): Promise<number> {
  if (options.markAll) {
    await db
      .update(notifications)
      .set({ is_read: true })
      .where(
        and(eq(notifications.user_id, userId), eq(notifications.is_read, false))
      );
  } else if (options.notificationId) {
    await db
      .update(notifications)
      .set({ is_read: true })
      .where(
        and(
          eq(notifications.id, options.notificationId),
          eq(notifications.user_id, userId)
        )
      );
  }

  const [unreadRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(notifications)
    .where(
      and(eq(notifications.user_id, userId), eq(notifications.is_read, false))
    );

  return Number(unreadRow?.count ?? 0);
}
