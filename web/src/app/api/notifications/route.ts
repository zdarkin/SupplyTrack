import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/server";
import { getUserNotifications, markNotificationsRead } from "@/lib/notifications";
import {
  getFirstValidationMessage,
  markNotificationsReadSchema,
} from "@/lib/validations";

export async function GET() {
  const auth = await requireRole([
    "Nursing Student",
    "Clinical Instructor",
    "CSR Custodian",
  ]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const result = await getUserNotifications(auth.user.id);
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/notifications error:", error);
    return NextResponse.json(
      { error: "Unable to load notifications." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireRole([
    "Nursing Student",
    "Clinical Instructor",
    "CSR Custodian",
  ]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = markNotificationsReadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Select a notification to mark as read."
          ),
        },
        { status: 400 }
      );
    }

    const unreadCount = await markNotificationsRead(auth.user.id, {
      notificationId: parsed.data.notification_id,
      markAll: parsed.data.mark_all,
    });

    return NextResponse.json({ ok: true, unreadCount });
  } catch (error) {
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json(
      { error: "Unable to update notification status." },
      { status: 500 }
    );
  }
}
