import { NextResponse } from "next/server";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  countPendingMutationsFromSqlite,
  getLastSyncedAtFromSqlite,
  initDesktopDb,
} from "@/lib/desktop-sqlite";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDesktopMode()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    initDesktopDb();
    const pending = countPendingMutationsFromSqlite();
    return NextResponse.json({
      ok: true,
      pendingCount: pending.total,
      queuedCount: pending.queued,
      conflictCount: pending.conflicts,
      lastSyncedAt: getLastSyncedAtFromSqlite(),
    });
  } catch (error) {
    console.error("Desktop health error:", error);
    return NextResponse.json(
      { ok: false, error: "Local database initialization failed." },
      { status: 500 }
    );
  }
}
