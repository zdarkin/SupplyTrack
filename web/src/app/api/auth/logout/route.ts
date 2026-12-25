import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth/server";
import {
  clearRemoteSessionCookie,
  remoteApiFetch,
} from "@/lib/desktop-bridge";
import { isDesktopMode } from "@/lib/desktop-mode";
import { clearCachedCustodianProfile } from "@/lib/desktop-sqlite";

export async function POST() {
  if (isDesktopMode()) {
    await remoteApiFetch("/api/auth/logout", {
      method: "POST",
      timeoutMs: 2500,
    }).catch(() => undefined);
    await clearRemoteSessionCookie();
    clearCachedCustodianProfile();
  }
  clearSessionCookie();
  return NextResponse.json({ ok: true });
}
