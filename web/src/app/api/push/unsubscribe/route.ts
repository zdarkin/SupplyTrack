import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, pushSubscriptions } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/server";

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(512),
});

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = unsubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid unsubscribe payload." },
      { status: 400 }
    );
  }

  try {
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.user_id, user.id),
          eq(pushSubscriptions.endpoint, parsed.data.endpoint)
        )
      );

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/push/unsubscribe error:", error);
    return NextResponse.json(
      { error: "Unable to remove push subscription." },
      { status: 500 }
    );
  }
}
