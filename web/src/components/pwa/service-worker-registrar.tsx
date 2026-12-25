"use client";

import { useEffect } from "react";
import { isDesktopClient } from "@/lib/desktop-mode";

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (isDesktopClient()) {
      return;
    }
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in window.navigator
    ) {
      window.navigator.serviceWorker
        .register("/sw.js")
        .catch((err) =>
          console.error("Service worker registration failed:", err)
        );
    }
  }, []);

  return null;
}
