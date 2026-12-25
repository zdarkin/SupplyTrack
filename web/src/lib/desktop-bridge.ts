import {
  getDesktopBridgeConfig,
  getRemoteApiBaseUrl,
  type DesktopStatus,
} from "@/lib/desktop-mode";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";

async function bridgeFetch(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<Response | null> {
  const cfg = getDesktopBridgeConfig();
  if (!cfg) return null;

  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${cfg.token}`);

  const timeoutMs = init?.timeoutMs ?? 4000;
  try {
    return await fetch(`${cfg.url}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return null;
  }
}

export function extractSessionCookieFromHeaders(headers: Headers): string | null {
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  const setCookies =
    typeof anyHeaders.getSetCookie === "function"
      ? anyHeaders.getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie")!]
        : [];

  for (const raw of setCookies) {
    const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`).exec(
      raw
    );
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

export async function saveRemoteSessionCookie(
  cookieValue: string
): Promise<boolean> {
  const res = await bridgeFetch("/remote-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cookie: cookieValue }),
  });
  return Boolean(res?.ok);
}

export async function getRemoteSessionCookie(): Promise<string | null> {
  const res = await bridgeFetch("/remote-session", { method: "GET" });
  if (!res || !res.ok) return null;
  const data = (await res.json().catch(() => null)) as {
    cookie?: string | null;
  } | null;
  return data?.cookie ?? null;
}

export async function clearRemoteSessionCookie(): Promise<void> {
  await bridgeFetch("/remote-session", { method: "DELETE" });
}

export async function getDesktopBridgeStatus(): Promise<DesktopStatus | null> {
  const res = await bridgeFetch("/status", { method: "GET", timeoutMs: 2000 });
  if (!res || !res.ok) return null;
  return (await res.json().catch(() => null)) as DesktopStatus | null;
}

export async function notifyDesktopQueueUpdated(): Promise<void> {
  await bridgeFetch("/queue-updated", { method: "POST", timeoutMs: 2000 });
}

export async function remoteApiFetch(
  path: string,
  init?: RequestInit & { timeoutMs?: number; cookieOverride?: string | null }
): Promise<
  | { ok: true; response: Response }
  | { ok: false; offline: boolean; error: string }
> {
  const remoteBase = getRemoteApiBaseUrl();
  const targetUrl = path.startsWith("http")
    ? path
    : `${remoteBase}${path.startsWith("/") ? path : `/${path}`}`;

  const remoteCookie =
    init?.cookieOverride !== undefined
      ? init.cookieOverride
      : await getRemoteSessionCookie();

  const headers = new Headers(init?.headers);
  if (remoteCookie) {
    headers.set("Cookie", `${SESSION_COOKIE_NAME}=${remoteCookie}`);
  }

  const timeoutMs = init?.timeoutMs ?? 4500;
  try {
    const response = await fetch(targetUrl, {
      ...init,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { ok: true, response };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      offline: true,
      error: isAbort
        ? "Connection to SupplyTrack server timed out."
        : "Unable to reach the SupplyTrack server.",
    };
  }
}
