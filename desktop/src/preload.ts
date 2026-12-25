import { contextBridge, ipcRenderer } from "electron";

interface DesktopStatus {
  isDesktop: true;
  isOnline: boolean;
  isSyncing: boolean;
  requiresReauth: boolean;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  lastCheckedAt: string | null;
}

interface DesktopUpdateState {
  status:
    | "idle"
    | "checking"
    | "available"
    | "downloading"
    | "downloaded"
    | "up-to-date"
    | "error";
  currentVersion: string;
  availableVersion: string | null;
  progressPercent: number | null;
  errorMessage: string | null;
}

contextBridge.exposeInMainWorld("supplyTrackDesktop", {
  isDesktop: true as const,
  getStatus: () => ipcRenderer.invoke("desktop:get-status"),
  onStatusChange: (cb: (status: DesktopStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: DesktopStatus) => {
      cb(status);
    };
    ipcRenderer.on("desktop:status", listener);
    return () => {
      ipcRenderer.removeListener("desktop:status", listener);
    };
  },
  triggerSync: () => ipcRenderer.invoke("desktop:trigger-sync"),
  refreshSnapshot: () => ipcRenderer.invoke("desktop:refresh-snapshot"),
  notifyBrowserOnline: () => {
    ipcRenderer.send("desktop:browser-online");
  },
  getUpdateState: () => ipcRenderer.invoke("desktop:get-update-state"),
  onUpdateChange: (cb: (state: DesktopUpdateState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: DesktopUpdateState
    ) => {
      cb(state);
    };
    ipcRenderer.on("desktop:update", listener);
    return () => {
      ipcRenderer.removeListener("desktop:update", listener);
    };
  },
  checkForUpdates: () => ipcRenderer.invoke("desktop:check-for-updates"),
  installUpdate: () => ipcRenderer.invoke("desktop:install-update"),
  getPreferences: () => ipcRenderer.invoke("desktop:get-preferences"),
  setMinimizeToTray: (enabled: boolean) =>
    ipcRenderer.invoke("desktop:set-minimize-to-tray", enabled),
});
