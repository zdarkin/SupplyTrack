import { NextResponse } from "next/server";
import { getDesktopBridgeConfig, isDesktopMode } from "@/lib/desktop-mode";
import {
  countPendingMutationsFromSqlite,
  getLastSyncedAtFromSqlite,
} from "@/lib/desktop-sqlite";
import {
  pullRemoteSnapshotIntoSqlite,
  runDesktopSyncCycle,
} from "@/lib/desktop-sync";

function isAuthorizedBridgeCall(request: Request): boolean {
  const cfg = getDesktopBridgeConfig();
  if (!cfg) return false;
  const auth = request.headers.get("authorization") ?? "";
  return auth === `Bearer ${cfg.token}`;
}

export async function POST(request: Request) {
  if (!isDesktopMode() || !isAuthorizedBridgeCall(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    mode?: "sync" | "snapshot";
    pullSnapshotEvenIfEmpty?: boolean;
  };

  if (body.mode === "snapshot") {
    const snap = await pullRemoteSnapshotIntoSqlite();
    const pending = countPendingMutationsFromSqlite();
    return NextResponse.json({
      ok: snap.ok,
      offline: snap.offline ?? false,
      requiresReauth: snap.requiresReauth ?? false,
      pendingCount: pending.total,
      conflictCount: pending.conflicts,
      lastSyncedAt: getLastSyncedAtFromSqlite(),
      error: snap.error,
    });
  }

  const outcome = await runDesktopSyncCycle({
    pullSnapshotEvenIfEmpty: Boolean(body.pullSnapshotEvenIfEmpty),
  });
  const pending = countPendingMutationsFromSqlite();

  return NextResponse.json({
    ...outcome,
    pendingCount: pending.total,
    conflictCount: pending.conflicts,
    lastSyncedAt: getLastSyncedAtFromSqlite(),
  });
}
