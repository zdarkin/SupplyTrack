export const DEFAULT_REMOTE_API_BASE_URL =
  "https://supplytrack-git-dev-supply-track.vercel.app";

export interface DesktopStatus {
  isDesktop: true;
  isOnline: boolean;
  isSyncing: boolean;
  requiresReauth: boolean;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  lastCheckedAt: string | null;
}

export interface DesktopSyncResult {
  ok: boolean;
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  requiresReauth?: boolean;
  offline?: boolean;
  error?: string;
}

export interface DesktopUpdateState {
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

export interface SupplyTrackDesktopBridge {
  isDesktop: true;
  getStatus: () => Promise<DesktopStatus>;
  onStatusChange: (cb: (status: DesktopStatus) => void) => () => void;
  triggerSync: () => Promise<DesktopSyncResult>;
  refreshSnapshot: () => Promise<{ ok: boolean; error?: string }>;
  notifyBrowserOnline: () => void;
  getUpdateState?: () => Promise<DesktopUpdateState>;
  onUpdateChange?: (cb: (state: DesktopUpdateState) => void) => () => void;
  checkForUpdates?: () => Promise<DesktopUpdateState>;
  installUpdate?: () => Promise<{ ok: boolean }>;
  getPreferences?: () => Promise<{ minimizeToTray: boolean }>;
  setMinimizeToTray?: (enabled: boolean) => Promise<{ minimizeToTray: boolean }>;
}

declare global {
  interface Window {
    supplyTrackDesktop?: SupplyTrackDesktopBridge;
  }
}

export function isDesktopMode(): boolean {
  return (
    typeof process !== "undefined" &&
    process.env?.SUPPLYTRACK_DESKTOP === "1"
  );
}

export function isDesktopClient(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.supplyTrackDesktop?.isDesktop)
  );
}

export function getRemoteApiBaseUrl(): string {
  const configured =
    process.env.REMOTE_API_BASE_URL?.trim() ||
    process.env.SUPPLYTRACK_REMOTE_URL?.trim() ||
    DEFAULT_REMOTE_API_BASE_URL;
  return configured.replace(/\/+$/, "");
}

export function getDesktopBridgeConfig(): {
  url: string;
  token: string;
} | null {
  const url = process.env.SUPPLYTRACK_BRIDGE_URL?.trim();
  const token = process.env.SUPPLYTRACK_BRIDGE_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}
