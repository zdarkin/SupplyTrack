// SupplyTrack Browser Service Worker (Web Push notifications only).
// Offline mode is exclusively supported by the SupplyTrack CSR Desktop App (Electron + SQLite).

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // Clean up any legacy offline caches from earlier PWA versions
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("supplytrack-"))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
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
          title:
            typeof parsed.title === "string" && parsed.title
              ? parsed.title
              : payload.title,
          body:
            typeof parsed.body === "string" && parsed.body
              ? parsed.body
              : payload.body,
          url:
            typeof parsed.url === "string" && parsed.url
              ? parsed.url
              : payload.url,
          tag:
            typeof parsed.tag === "string" && parsed.tag
              ? parsed.tag
              : payload.tag,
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
