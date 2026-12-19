import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, pushSubscriptions, users } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/server";
import { getVapidPublicKey } from "@/lib/push";

const subscribeSchema = z.object({
  endpoint: z.string().url().max(512),
  keys: z.object({
    p256dh: z.string().min(10).max(255),
    auth: z.string().min(6).max(255),
  }),
});

export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const publicKey = getVapidPublicKey();
  const url = new URL(request.url);
  const endpoint = url.searchParams.get("endpoint")?.trim() || null;

  const [prefRow] = await db
    .select({
      push_notifications_enabled: users.push_notifications_enabled,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  let subscribed = false;
  if (endpoint) {
    const [existing] = await db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.user_id, user.id),
          eq(pushSubscriptions.endpoint, endpoint)
        )
      )
      .limit(1);
    subscribed = Boolean(existing);
  } else {
    const [anySub] = await db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.user_id, user.id))
      .limit(1);
    subscribed = Boolean(anySub);
  }

  return NextResponse.json({
    configured: Boolean(publicKey),
    publicKey,
    subscribed,
    pushEnabled: Boolean(prefRow?.push_notifications_enabled ?? true),
  });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid push subscription payload." },
      { status: 400 }
    );
  }

  const userAgent = request.headers.get("user-agent")?.slice(0, 255) ?? null;
  const { endpoint, keys } = parsed.data;

  try {
    const [existing] = await db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint))
      .limit(1);

    if (existing) {
      await db
        .update(pushSubscriptions)
        .set({
          user_id: user.id,
          p256dh: keys.p256dh,
          auth: keys.auth,
          user_agent: userAgent,
          updated_at: new Date(),
        })
        .where(eq(pushSubscriptions.id, existing.id));
    } else {
      await db.insert(pushSubscriptions).values({
        user_id: user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: userAgent,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/push/subscribe error:", error);
    return NextResponse.json(
      { error: "Unable to save push subscription." },
      { status: 500 }
    );
  }
}
