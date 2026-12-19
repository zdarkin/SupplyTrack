const CACHE_NAME = "supplytrack-csr-v6";
const NAVIGATION_TIMEOUT_MS = 2500;
const PRECACHE_URLS = [
  "/manifest.json",
  "/brand/htu-seal.png",
  "/brand/htu-seal-192.png",
  "/brand/htu-seal-512.png",
  "/brand/cnhs-seal.png",
];

// Preserve parentheses for Next.js App Router route groups like /(protected)/
const STATIC_ASSET_REGEX = /\/_next\/static\/[^"'\s<>\\]+/g;

function normalizePathUrl(url) {
  return `${url.origin}${url.pathname}`;
}

function normalizeRscUrl(url) {
  return `${url.origin}${url.pathname}?__sw_rsc=1`;
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/brand/") ||
    pathname === "/manifest.json" ||
    pathname === "/favicon.ico"
  );
}

function isRscRequest(request, url) {
  return (
    request.headers.get("RSC") === "1" ||
    url.searchParams.has("_rsc")
  );
}

function fetchWithTimeout(request, timeoutMs) {
  if (typeof AbortController === "undefined") {
    return fetch(request);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() =>
    clearTimeout(timer)
  );
}

async function cacheAssetsFromHtml(cache, htmlText) {
  const matches = htmlText.match(STATIC_ASSET_REGEX);
  if (!matches || matches.length === 0) return;

  const uniquePaths = Array.from(
    new Set(
      matches
        .map((raw) =>
          raw
            .replace(/\\u0026/g, "&")
            .replace(/&amp;/g, "&")
            .replace(/\\\//g, "/")
            .replace(/[),.;]+$/, "")
            .replace(/\/+$/, "")
        )
        .filter((p) => p.startsWith("/_next/static/") && p.includes("."))
    )
  );

  await Promise.all(
    uniquePaths.map(async (assetPath) => {
      try {
        const assetUrl = new URL(assetPath, self.location.origin).href;
        const existing = await cache.match(assetUrl, { ignoreVary: true });
        if (existing) return;
        const res = await fetch(assetUrl, { credentials: "same-origin" });
        if (res && res.ok && !res.redirected) {
          await cache.put(assetUrl, res.clone());
        }
      } catch {
        // Ignore individual asset warm failures so remaining chunks still cache
      }
    })
  );
}

async function warmOfflineShell(routes, assets) {
  const cache = await caches.open(CACHE_NAME);

  if (Array.isArray(assets)) {
    await Promise.all(
      assets.map(async (rawUrl) => {
        try {
          const parsed = new URL(rawUrl, self.location.origin);
          if (parsed.origin !== self.location.origin) return;
          if (!isStaticAssetPath(parsed.pathname)) return;
          const existing = await cache.match(parsed.href, { ignoreVary: true });
          if (existing) return;
          const res = await fetch(parsed.href, { credentials: "same-origin" });
          if (res && res.ok && !res.redirected) {
            await cache.put(parsed.href, res.clone());
          }
        } catch {
          // Ignore individual asset fetch failures
        }
      })
    );
  }

  if (Array.isArray(routes)) {
    for (const route of routes) {
      try {
        const target = new URL(route, self.location.origin);
        if (target.origin !== self.location.origin) continue;
        if (!target.pathname.startsWith("/admin")) continue;

        const res = await fetch(target.href, {
          credentials: "same-origin",
          headers: { Accept: "text/html" },
        });
        const contentType = res.headers.get("content-type") || "";
        if (
          res &&
          res.ok &&
          !res.redirected &&
          contentType.includes("text/html")
        ) {
          const copyForCache = res.clone();
          const htmlText = await res.text();
          await cache.put(normalizePathUrl(target), copyForCache);
          await cacheAssetsFromHtml(cache, htmlText);
        }
      } catch {
        // Skip route if offline or transiently unreachable
      }
    }
  }
}

function buildOfflineFallbackHtml(pathname) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SupplyTrack Offline Mode</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #DCDFE4; color: #18181B; display: grid; place-items: center; min-height: 100vh; padding: 16px; }
    .card { max-width: 440px; width: 100%; background: #fff; border: 1px solid #CBD5E1; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
    .hdr { background: #006CA7; color: #fff; padding: 20px 24px; }
    .hdr h1 { margin: 0; font-size: 20px; }
    .hdr p { margin: 6px 0 0; font-size: 13px; color: #D6EEFA; }
    .body { padding: 20px 24px; font-size: 14px; line-height: 1.5; color: #3F4756; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
    a, button { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 14px; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer; }
    .primary { background: #0070A8; color: #fff; border: none; }
    .secondary { background: #fff; color: #005C8A; border: 1px solid #CBD5E1; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>SupplyTrack Offline Mode</h1>
      <p>This screen (${pathname}) is not cached yet on this device.</p>
    </div>
    <div class="body">
      <p>Open one of the cached CSR Counter screens below to continue recording checkouts and returns offline, or reconnect to load this page.</p>
      <div class="actions">
        <a class="primary" href="/admin/checkout">Scan &amp; Checkout</a>
        <a class="secondary" href="/admin/returns">Return Inspection</a>
        <a class="secondary" href="/admin/sync">Sync Queue</a>
        <button class="secondary" type="button" onclick="window.location.reload()">Retry</button>
      </div>
    </div>
  </div>
</body>
</html>`,
    {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(url).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("supplytrack-csr-") && key !== CACHE_NAME
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "WARM_OFFLINE_SHELL") {
    event.waitUntil(warmOfflineShell(data.routes, data.assets));
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "SupplyTrack",
    body: "You have a new update from the Central Supply Room.",
    url: "/",
    tag: "supplytrack-alert",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
          body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
          url: typeof parsed.url === "string" && parsed.url ? parsed.url : payload.url,
          tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/brand/htu-seal-192.png",
      badge: "/brand/htu-seal-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const absoluteTarget = new URL(targetUrl, self.location.origin).href;
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client && client.url !== absoluteTarget) {
              client.navigate(absoluteTarget).catch(() => undefined);
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(absoluteTarget);
        }
        return undefined;
      })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache API calls
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // Cache-first for static Next.js chunks, fonts, icons, and brand assets
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        if (cached) {
          return cached;
        }
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok && !networkResponse.redirected) {
            event.waitUntil(cache.put(request, networkResponse.clone()));
          }
          return networkResponse;
        } catch {
          return new Response("", { status: 504, statusText: "Offline" });
        }
      })
    );
    return;
  }

  // Next.js App Router RSC payload requests (soft <Link> navigations under /admin)
  if (url.pathname.startsWith("/admin") && isRscRequest(request, url)) {
    const rscCacheKey = normalizeRscUrl(url);
    event.respondWith(
      fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS)
        .then((networkResponse) => {
          const contentType =
            networkResponse.headers.get("content-type") || "";
          if (
            networkResponse &&
            networkResponse.ok &&
            !networkResponse.redirected &&
            contentType.includes("text/x-component")
          ) {
            const copy = networkResponse.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(rscCacheKey, copy))
            );
          }
          return networkResponse;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cachedRsc = await cache.match(rscCacheKey, { ignoreVary: true });
          if (cachedRsc) {
            return cachedRsc;
          }
          // Returning 503 causes Next.js App Router to fall back to a hard
          // navigation, which immediately hits our warm-cached HTML below.
          return new Response("", { status: 503, statusText: "Offline" });
        })
    );
    return;
  }

  // Full HTML document navigations (page refresh / PWA launch / direct URL)
  if (request.mode === "navigate") {
    const cleanPathKey = normalizePathUrl(url);
    event.respondWith(
      fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS)
        .then((networkResponse) => {
          const contentType =
            networkResponse.headers.get("content-type") || "";
          if (
            url.pathname.startsWith("/admin") &&
            networkResponse &&
            networkResponse.ok &&
            !networkResponse.redirected &&
            contentType.includes("text/html")
          ) {
            const copyForCache = networkResponse.clone();
            const copyForScan = networkResponse.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then(async (cache) => {
                await cache.put(cleanPathKey, copyForCache);
                const html = await copyForScan.text();
                await cacheAssetsFromHtml(cache, html);
              })
            );
          }
          return networkResponse;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const exact = await cache.match(cleanPathKey, { ignoreVary: true });
          if (exact) return exact;

          const withQuery = await cache.match(request, { ignoreVary: true });
          if (withQuery) return withQuery;

          // Fall back to cached CSR counter pages (covers root `/` and uncached routes)
          for (const fallbackRoute of [
            "/admin",
            "/admin/checkout",
            "/admin/returns",
            "/admin/sync",
          ]) {
            const fallback = await cache.match(
              `${url.origin}${fallbackRoute}`,
              { ignoreVary: true }
            );
            if (fallback) return fallback;
          }

          return buildOfflineFallbackHtml(url.pathname);
        })
    );
  }
});
