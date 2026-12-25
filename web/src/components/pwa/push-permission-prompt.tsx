"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { isDesktopClient } from "@/lib/desktop-mode";
import { Button } from "@/components/ui/button";

const DISMISS_KEY = "supplytrack_push_prompt_dismissed";

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeBrowserToPush(publicKey: string): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in window.navigator) ||
    !("PushManager" in window)
  ) {
    return false;
  }

  const registration = await window.navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
    });
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    return false;
  }

  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    }),
  });

  return response.ok;
}

export function PushPermissionPrompt() {
  const [visible, setVisible] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [enabling, setEnabling] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkEligibility() {
      if (isDesktopClient()) {
        return;
      }
      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        !("serviceWorker" in window.navigator) ||
        !("PushManager" in window)
      ) {
        return;
      }

      if (window.localStorage.getItem(DISMISS_KEY) === "1") {
        return;
      }

      if (window.Notification.permission !== "default") {
        return;
      }

      try {
        const res = await fetch("/api/push/subscribe");
        if (!res.ok) return;
        const data = (await res.json()) as {
          configured?: boolean;
          publicKey?: string | null;
          pushEnabled?: boolean;
        };
        if (active && data.configured && data.publicKey && data.pushEnabled !== false) {
          setPublicKey(data.publicKey);
          setVisible(true);
        }
      } catch {
        // Ignore offline/network errors
      }
    }

    checkEligibility();
    return () => {
      active = false;
    };
  }, []);

  async function handleEnable() {
    if (!publicKey) return;
    setEnabling(true);
    try {
      const permission = await window.Notification.requestPermission();
      if (permission === "granted") {
        await subscribeBrowserToPush(publicKey);
      }
      setVisible(false);
    } catch {
      setVisible(false);
    } finally {
      setEnabling(false);
    }
  }

  function handleDismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage error
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Enable push notifications"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-sm text-[#1E3A8A]"
    >
      <div className="flex items-start gap-2.5">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#006CA7]" />
        <p className="text-xs leading-relaxed text-[#1E3A8A] sm:text-sm">
          Turn on browser alerts to receive approval updates, pickup reminders,
          and due-soon warnings even when this tab is closed.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={enabling}
          onClick={handleEnable}
          className="h-8 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
        >
          {enabling ? "Enabling..." : "Enable Alerts"}
        </Button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss notification prompt"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#3F4756] hover:bg-[#DBEAFE]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
