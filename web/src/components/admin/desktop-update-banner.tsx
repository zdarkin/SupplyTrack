"use client";

import React, { useEffect, useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  isDesktopClient,
  type DesktopUpdateState,
} from "@/lib/desktop-mode";

export function DesktopUpdateBanner() {
  const [updateState, setUpdateState] = useState<DesktopUpdateState | null>(
    null
  );
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!isDesktopClient()) return;
    const bridge = window.supplyTrackDesktop;
    if (!bridge?.getUpdateState || !bridge?.onUpdateChange) return;

    let active = true;
    void bridge.getUpdateState().then((initial) => {
      if (active) setUpdateState(initial);
    });

    const unsubscribe = bridge.onUpdateChange((next) => {
      if (active) setUpdateState(next);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (
    !updateState ||
    (updateState.status !== "downloading" &&
      updateState.status !== "downloaded")
  ) {
    return null;
  }

  const versionLabel = updateState.availableVersion
    ? ` (v${updateState.availableVersion})`
    : "";

  const handleRestart = async () => {
    const bridge = window.supplyTrackDesktop;
    if (!bridge?.installUpdate) return;
    setInstalling(true);
    try {
      await bridge.installUpdate();
    } catch {
      setInstalling(false);
    }
  };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#BAE6FD] bg-[#E7F2F8] px-4 py-2.5 text-sm text-[#005C8A] print:hidden"
    >
      <div className="flex items-center gap-2.5">
        {updateState.status === "downloaded" ? (
          <RefreshCw className="h-4 w-4 shrink-0" />
        ) : (
          <Download className="h-4 w-4 shrink-0" />
        )}
        <p className="font-medium">
          {updateState.status === "downloaded"
            ? `Update ready${versionLabel}. Restart to finish installing.`
            : `Downloading SupplyTrack update${versionLabel}...${
                typeof updateState.progressPercent === "number"
                  ? ` ${updateState.progressPercent}%`
                  : ""
              }`}
        </p>
      </div>

      {updateState.status === "downloaded" ? (
        <Button
          size="sm"
          onClick={handleRestart}
          disabled={installing}
          className="h-8 bg-[#0070A8] text-white hover:bg-[#005C8A]"
        >
          {installing ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              Restarting...
            </>
          ) : (
            "Restart to update"
          )}
        </Button>
      ) : null}
    </div>
  );
}
