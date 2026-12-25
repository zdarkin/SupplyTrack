import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  session,
  shell,
  Tray,
} from "electron";
import { autoUpdater } from "electron-updater";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const DEFAULT_REMOTE_API_BASE_URL =
  "https://supplytrack-git-dev-supply-track.vercel.app";
const SESSION_COOKIE_NAME = "supplytrack_session";
const PROBE_INTERVAL_MS = 15_000;
const PROBE_TIMEOUT_MS = 3_000;
const SNAPSHOT_REFRESH_INTERVAL_MS = 60_000;
const FOCUS_SNAPSHOT_MIN_AGE_MS = 30_000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

interface DesktopConfigFile {
  remoteApiBaseUrl?: string;
  minimizeToTray?: boolean;
  hasShownTrayHint?: boolean;
}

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

// Keep all persisted desktop files cleanly in %APPDATA%\SupplyTrack
const appDataRoot = path.join(app.getPath("appData"), "SupplyTrack");
app.setPath("userData", appDataRoot);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let nextServerProc: ChildProcess | null = null;
let bridgeServer: http.Server | null = null;
let probeTimer: NodeJS.Timeout | null = null;
let updateTimer: NodeJS.Timeout | null = null;
let updateCheckInFlight = false;

let nextOrigin = "";
let bridgeUrl = "";
const bridgeToken = crypto.randomBytes(32).toString("hex");
let remoteApiBaseUrl = DEFAULT_REMOTE_API_BASE_URL;
let cachedRemoteCookie: string | null = null;
let hasDoneInitialOnlineSnapshot = false;
let lastSnapshotPullMs = 0;
let probeInFlight = false;
let minimizeToTray = true;
let hasShownTrayHint = false;

const statusState: DesktopStatus = {
  isDesktop: true,
  isOnline: false,
  isSyncing: false,
  requiresReauth: false,
  pendingCount: 0,
  conflictCount: 0,
  lastSyncedAt: null,
  lastCheckedAt: null,
};

const updateState: DesktopUpdateState = {
  status: "idle",
  currentVersion: app.getVersion(),
  availableVersion: null,
  progressPercent: null,
  errorMessage: null,
};

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function getSecretPath(filename: string): string {
  ensureDir(appDataRoot);
  return path.join(appDataRoot, filename);
}

function writeEncryptedSecret(filename: string, plaintext: string): void {
  const filePath = getSecretPath(filename);
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(plaintext);
    fs.writeFileSync(filePath, encrypted);
  } else {
    // Fallback only if OS keyring is unavailable
    fs.writeFileSync(filePath, Buffer.from(plaintext, "utf8"));
  }
}

function readEncryptedSecret(filename: string): string | null {
  const filePath = getSecretPath(filename);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath);
    if (raw.length === 0) return null;
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(raw);
    }
    return raw.toString("utf8");
  } catch {
    return null;
  }
}

function deleteEncryptedSecret(filename: string): void {
  const filePath = getSecretPath(filename);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore
    }
  }
}

function getOrCreateLocalSessionSecret(): string {
  const existing = readEncryptedSecret("local-secret.enc");
  if (existing && existing.length >= 32) {
    return existing;
  }
  const generated = crypto.randomBytes(32).toString("hex");
  writeEncryptedSecret("local-secret.enc", generated);
  return generated;
}

function readDesktopConfig(): DesktopConfigFile {
  const configPath = getSecretPath("config.json");
  if (!fs.existsSync(configPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(configPath, "utf8")) as DesktopConfigFile;
  } catch {
    return {};
  }
}

function saveDesktopConfig(patch: Partial<DesktopConfigFile>): void {
  const configPath = getSecretPath("config.json");
  const current = readDesktopConfig();
  const next: DesktopConfigFile = { ...current, ...patch };
  try {
    fs.writeFileSync(configPath, JSON.stringify(next, null, 2), "utf8");
  } catch {
    // Ignore config write failures
  }
}

function loadDesktopPreferences(): void {
  const cfg = readDesktopConfig();
  minimizeToTray =
    typeof cfg.minimizeToTray === "boolean" ? cfg.minimizeToTray : true;
  hasShownTrayHint = Boolean(cfg.hasShownTrayHint);
}

function resolveRemoteApiBaseUrl(): string {
  const envOverride =
    process.env.REMOTE_API_BASE_URL?.trim() ||
    process.env.SUPPLYTRACK_REMOTE_URL?.trim();
  if (envOverride) {
    return envOverride.replace(/\/+$/, "");
  }

  const cfg = readDesktopConfig();
  if (cfg.remoteApiBaseUrl && /^https?:\/\//i.test(cfg.remoteApiBaseUrl)) {
    return cfg.remoteApiBaseUrl.trim().replace(/\/+$/, "");
  }

  return DEFAULT_REMOTE_API_BASE_URL;
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (!address || typeof address === "string") {
        srv.close(() => reject(new Error("Could not allocate loopback port.")));
        return;
      }
      const port = address.port;
      srv.close(() => resolve(port));
    });
  });
}

function broadcastStatus(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("desktop:status", { ...statusState });
  }
  updateTrayTooltip();
}

function broadcastUpdateState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("desktop:update", { ...updateState });
  }
}

function configureAutoUpdater(): void {
  if (!app.isPackaged) {
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    updateState.status = "checking";
    updateState.errorMessage = null;
    broadcastUpdateState();
  });

  autoUpdater.on("update-available", (info) => {
    updateState.status = "available";
    updateState.availableVersion = info.version;
    updateState.progressPercent = 0;
    updateState.errorMessage = null;
    broadcastUpdateState();
  });

  autoUpdater.on("download-progress", (progress) => {
    updateState.status = "downloading";
    updateState.progressPercent = Math.max(
      0,
      Math.min(100, Math.round(progress.percent))
    );
    broadcastUpdateState();
  });

  autoUpdater.on("update-downloaded", (info) => {
    updateState.status = "downloaded";
    updateState.availableVersion = info.version;
    updateState.progressPercent = 100;
    updateState.errorMessage = null;
    broadcastUpdateState();
  });

  autoUpdater.on("update-not-available", () => {
    updateState.status = "up-to-date";
    updateState.availableVersion = null;
    updateState.progressPercent = null;
    updateState.errorMessage = null;
    broadcastUpdateState();
  });

  autoUpdater.on("error", (err) => {
    updateState.status = "error";
    updateState.errorMessage = err?.message || "Could not check for updates.";
    broadcastUpdateState();
  });
}

async function checkForAppUpdates(): Promise<DesktopUpdateState> {
  if (!app.isPackaged || updateCheckInFlight) {
    return { ...updateState };
  }
  updateCheckInFlight = true;
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    updateState.status = "error";
    updateState.errorMessage =
      err instanceof Error ? err.message : "Could not check for updates.";
    broadcastUpdateState();
  } finally {
    updateCheckInFlight = false;
  }
  return { ...updateState };
}

async function refreshHealthCounts(): Promise<void> {
  if (!nextOrigin) return;
  try {
    const res = await fetch(`${nextOrigin}/api/desktop/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      pendingCount?: number;
      conflictCount?: number;
      lastSyncedAt?: string | null;
    };
    if (typeof data.pendingCount === "number") {
      statusState.pendingCount = data.pendingCount;
    }
    if (typeof data.conflictCount === "number") {
      statusState.conflictCount = data.conflictCount;
    }
    if (data.lastSyncedAt !== undefined) {
      statusState.lastSyncedAt = data.lastSyncedAt;
    }
  } catch {
    // Ignore transient health errors
  }
}

async function callNextSyncCycle(body: {
  mode: "sync" | "snapshot";
  pullSnapshotEvenIfEmpty?: boolean;
}): Promise<{
  ok: boolean;
  offline?: boolean;
  requiresReauth?: boolean;
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  pendingCount?: number;
  lastSyncedAt?: string | null;
  error?: string;
}> {
  statusState.isSyncing = true;
  broadcastStatus();
  try {
    const res = await fetch(`${nextOrigin}/api/desktop/sync-cycle`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      offline?: boolean;
      requiresReauth?: boolean;
      syncedCount?: number;
      conflictCount?: number;
      failedCount?: number;
      pendingCount?: number;
      lastSyncedAt?: string | null;
      error?: string;
    };

    if (typeof data.pendingCount === "number") {
      statusState.pendingCount = data.pendingCount;
    }
    if (typeof data.conflictCount === "number") {
      statusState.conflictCount = data.conflictCount;
    }
    if (data.lastSyncedAt !== undefined) {
      statusState.lastSyncedAt = data.lastSyncedAt;
    }
    if (data.requiresReauth) {
      statusState.requiresReauth = true;
    }
    if (data.offline) {
      statusState.isOnline = false;
    }

    return {
      ok: Boolean(data.ok),
      offline: Boolean(data.offline),
      requiresReauth: Boolean(data.requiresReauth),
      syncedCount: data.syncedCount ?? 0,
      conflictCount: data.conflictCount ?? 0,
      failedCount: data.failedCount ?? 0,
      pendingCount: data.pendingCount,
      lastSyncedAt: data.lastSyncedAt,
      error: data.error,
    };
  } catch {
    return {
      ok: false,
      offline: true,
      syncedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      error: "Unable to complete sync cycle.",
    };
  } finally {
    statusState.isSyncing = false;
    broadcastStatus();
  }
}

async function probeRemoteAndAutoSync(forceSnapshot = false): Promise<void> {
  if (probeInFlight || !nextOrigin) return;
  probeInFlight = true;
  try {
    await refreshHealthCounts();

    const headers: Record<string, string> = {};
    if (cachedRemoteCookie) {
      headers.Cookie = `${SESSION_COOKIE_NAME}=${cachedRemoteCookie}`;
    }

    const res = await fetch(`${remoteApiBaseUrl}/api/auth/me`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });

    statusState.lastCheckedAt = new Date().toISOString();

    if (res.status === 200) {
      statusState.isOnline = true;
      statusState.requiresReauth = false;
      broadcastStatus();

      const nowMs = Date.now();
      const periodicRefreshDue =
        statusState.pendingCount === 0 &&
        nowMs - lastSnapshotPullMs >= SNAPSHOT_REFRESH_INTERVAL_MS;
      const shouldPull =
        forceSnapshot ||
        !hasDoneInitialOnlineSnapshot ||
        statusState.pendingCount > 0 ||
        periodicRefreshDue;
      if (shouldPull) {
        const result = await callNextSyncCycle({
          mode: "sync",
          pullSnapshotEvenIfEmpty:
            forceSnapshot || !hasDoneInitialOnlineSnapshot || periodicRefreshDue,
        });
        if (result.ok) {
          hasDoneInitialOnlineSnapshot = true;
          lastSnapshotPullMs = Date.now();
        }
      }
      return;
    }

    if (res.status === 401) {
      statusState.isOnline = true;
      // Only prompt re-auth if we actually had a saved remote session or pending actions
      statusState.requiresReauth = Boolean(
        cachedRemoteCookie || statusState.pendingCount > 0
      );
      broadcastStatus();
      return;
    }

    // Other HTTP responses still indicate server reachability
    statusState.isOnline = res.status < 500;
    broadcastStatus();
  } catch {
    statusState.isOnline = false;
    statusState.lastCheckedAt = new Date().toISOString();
    broadcastStatus();
  } finally {
    probeInFlight = false;
  }
}

function readRequestBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function startLocalBridgeServer(): Promise<string> {
  const port = await findFreePort();

  bridgeServer = http.createServer(async (req, res) => {
    const authHeader = req.headers.authorization ?? "";
    if (authHeader !== `Bearer ${bridgeToken}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    const urlObj = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const pathname = urlObj.pathname;

    try {
      if (pathname === "/remote-session") {
        if (req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ cookie: cachedRemoteCookie }));
          return;
        }
        if (req.method === "POST") {
          const bodyBuf = await readRequestBody(req);
          const parsed = JSON.parse(bodyBuf.toString("utf8") || "{}") as {
            cookie?: string;
          };
          if (typeof parsed.cookie === "string" && parsed.cookie.length > 0) {
            cachedRemoteCookie = parsed.cookie;
            writeEncryptedSecret("remote-session.enc", parsed.cookie);
            statusState.requiresReauth = false;
            statusState.isOnline = true;
            hasDoneInitialOnlineSnapshot = false;
            broadcastStatus();
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (req.method === "DELETE") {
          cachedRemoteCookie = null;
          deleteEncryptedSecret("remote-session.enc");
          statusState.requiresReauth = false;
          broadcastStatus();
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
      }

      if (pathname === "/status" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(statusState));
        return;
      }

      if (pathname === "/queue-updated" && req.method === "POST") {
        await refreshHealthCounts();
        broadcastStatus();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname.startsWith("/proxy/")) {
        const remotePath = pathname.slice("/proxy".length) + urlObj.search;
        const targetUrl = `${remoteApiBaseUrl}${remotePath}`;
        const forwardHeaders: Record<string, string> = {};
        if (cachedRemoteCookie) {
          forwardHeaders.Cookie = `${SESSION_COOKIE_NAME}=${cachedRemoteCookie}`;
        }
        if (req.headers["content-type"]) {
          forwardHeaders["Content-Type"] = String(req.headers["content-type"]);
        }
        if (req.headers.accept) {
          forwardHeaders.Accept = String(req.headers.accept);
        }

        const hasBody = req.method !== "GET" && req.method !== "HEAD";
        const bodyBuf = hasBody ? await readRequestBody(req) : undefined;

        try {
          const upstream = await fetch(targetUrl, {
            method: req.method,
            headers: forwardHeaders,
            body: bodyBuf && bodyBuf.length > 0 ? new Uint8Array(bodyBuf) : undefined,
            cache: "no-store",
            signal: AbortSignal.timeout(10_000),
          });

          if (upstream.status === 401 && cachedRemoteCookie) {
            statusState.requiresReauth = true;
            broadcastStatus();
          }

          const outHeaders: Record<string, string> = {};
          const ct = upstream.headers.get("content-type");
          if (ct) outHeaders["Content-Type"] = ct;
          const cd = upstream.headers.get("content-disposition");
          if (cd) outHeaders["Content-Disposition"] = cd;

          const arrayBuf = await upstream.arrayBuffer();
          res.writeHead(upstream.status, outHeaders);
          res.end(Buffer.from(arrayBuf));
        } catch {
          statusState.isOnline = false;
          broadcastStatus();
          res.writeHead(503, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error:
                "You are offline. Connect to the internet to use this feature.",
              offline: true,
            })
          );
        }
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
    } catch (err) {
      console.error("Bridge server error:", err);
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Internal bridge error" }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    bridgeServer!.once("error", reject);
    bridgeServer!.listen(port, "127.0.0.1", () => resolve());
  });

  return `http://127.0.0.1:${port}`;
}

function resolveStandaloneDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "standalone");
  }
  return path.resolve(__dirname, "..", "resources", "standalone");
}

async function startNextStandaloneServer(): Promise<string> {
  const standaloneDir = resolveStandaloneDir();
  const serverJsPath = path.join(standaloneDir, "server.js");

  if (!fs.existsSync(serverJsPath)) {
    throw new Error(
      `Bundled Next.js standalone server not found at ${serverJsPath}. Run "npm run prepare:standalone" first.`
    );
  }

  const port = await findFreePort();
  const localSecret = getOrCreateLocalSessionSecret();
  const dbPath = path.join(appDataRoot, "local.db");

  // Explicitly strip DATABASE_URL so the Electron runtime never reads TiDB credentials
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.DATABASE_URL;
  delete childEnv.DIRECT_URL;

  Object.assign(childEnv, {
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    SUPPLYTRACK_DESKTOP: "1",
    SUPPLYTRACK_DB_PATH: dbPath,
    SESSION_SECRET: localSecret,
    REMOTE_API_BASE_URL: remoteApiBaseUrl,
    SUPPLYTRACK_BRIDGE_URL: bridgeUrl,
    SUPPLYTRACK_BRIDGE_TOKEN: bridgeToken,
  });

  nextServerProc = spawn(process.execPath, [serverJsPath], {
    cwd: standaloneDir,
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  nextServerProc.stdout?.on("data", (d: Buffer) => {
    process.stdout.write(`[next] ${d.toString()}`);
  });
  nextServerProc.stderr?.on("data", (d: Buffer) => {
    process.stderr.write(`[next] ${d.toString()}`);
  });

  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20_000;

  while (Date.now() < deadline) {
    if (nextServerProc.exitCode !== null) {
      throw new Error(
        `Local SupplyTrack server exited unexpectedly (code ${nextServerProc.exitCode}).`
      );
    }
    try {
      const res = await fetch(`${origin}/api/desktop/health`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        return origin;
      }
    } catch {
      // Wait for server startup
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  throw new Error("Timed out waiting for local SupplyTrack server to start.");
}

function stopChildServer(): void {
  if (probeTimer) {
    clearInterval(probeTimer);
    probeTimer = null;
  }
  if (updateTimer) {
    clearInterval(updateTimer);
    updateTimer = null;
  }
  if (nextServerProc && !nextServerProc.killed) {
    try {
      nextServerProc.kill();
    } catch {
      // Ignore
    }
    nextServerProc = null;
  }
  if (bridgeServer) {
    try {
      bridgeServer.close();
    } catch {
      // Ignore
    }
    bridgeServer = null;
  }
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function updateTrayTooltip(): void {
  if (!tray || tray.isDestroyed()) return;
  let tooltip = "SupplyTrack CSR Workstation";
  if (!statusState.isOnline) {
    tooltip =
      statusState.pendingCount > 0
        ? `SupplyTrack CSR Workstation (Offline · ${statusState.pendingCount} waiting)`
        : "SupplyTrack CSR Workstation (Offline)";
  } else if (statusState.isSyncing) {
    tooltip = "SupplyTrack CSR Workstation (Syncing...)";
  } else if (statusState.pendingCount > 0) {
    tooltip = `SupplyTrack CSR Workstation (${statusState.pendingCount} waiting to sync)`;
  }
  tray.setToolTip(tooltip);
}

function rebuildTrayContextMenu(): void {
  if (!tray || tray.isDestroyed()) return;
  const menu = Menu.buildFromTemplate([
    {
      label: "Open SupplyTrack",
      click: () => {
        showMainWindow();
      },
    },
    {
      label: "Sync Now",
      click: () => {
        void probeRemoteAndAutoSync(true);
      },
    },
    {
      label: "Check for Updates",
      enabled: app.isPackaged,
      click: () => {
        showMainWindow();
        void checkForAppUpdates();
      },
    },
    { type: "separator" },
    {
      label: "Close to System Tray",
      type: "checkbox",
      checked: minimizeToTray,
      click: (menuItem) => {
        minimizeToTray = Boolean(menuItem.checked);
        saveDesktopConfig({ minimizeToTray });
        rebuildTrayContextMenu();
      },
    },
    { type: "separator" },
    {
      label: "Quit SupplyTrack",
      click: () => {
        isQuitting = true;
        stopChildServer();
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createSystemTray(): void {
  if (tray && !tray.isDestroyed()) return;

  const icoCandidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "icon.ico"),
        path.join(
          process.resourcesPath,
          "standalone",
          "public",
          "brand",
          "htu-seal-512.png"
        ),
      ]
    : [
        path.resolve(__dirname, "..", "build", "icon.ico"),
        path.resolve(
          __dirname,
          "..",
          "..",
          "web",
          "public",
          "brand",
          "htu-seal-512.png"
        ),
      ];

  const iconPath = icoCandidates.find((p) => fs.existsSync(p));
  let trayImage = iconPath
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty();
  if (iconPath?.endsWith(".png") && !trayImage.isEmpty()) {
    trayImage = trayImage.resize({ width: 16, height: 16 });
  }

  tray = new Tray(trayImage);
  updateTrayTooltip();
  rebuildTrayContextMenu();

  tray.on("click", () => {
    showMainWindow();
  });
  tray.on("double-click", () => {
    showMainWindow();
  });
}

function createMainWindow(): void {
  const iconCandidate = app.isPackaged
    ? path.join(process.resourcesPath, "standalone", "public", "brand", "htu-seal-512.png")
    : path.resolve(__dirname, "..", "..", "web", "public", "brand", "htu-seal-512.png");

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: "SupplyTrack — HTU CNHS CSR Workstation",
    icon: fs.existsSync(iconCandidate) ? iconCandidate : undefined,
    backgroundColor: "#DCDFE4",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(nextOrigin)) {
      return { action: "allow" };
    }
    void shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("focus", () => {
    const stale = Date.now() - lastSnapshotPullMs >= FOCUS_SNAPSHOT_MIN_AGE_MS;
    void probeRemoteAndAutoSync(stale);
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
      if (!hasShownTrayHint && tray && !tray.isDestroyed()) {
        hasShownTrayHint = true;
        saveDesktopConfig({ hasShownTrayHint: true });
        try {
          tray.displayBalloon({
            title: "SupplyTrack is still running",
            content:
              "SupplyTrack has been minimized to the system tray. Click the tray icon to reopen or right-click to quit.",
            iconType: "info",
          });
        } catch {
          // Ignore on platforms where displayBalloon is unsupported
        }
      }
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`${nextOrigin}/admin`);
}

function configurePermissions(): void {
  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      const url = webContents.getURL();
      if (
        permission === "media" &&
        nextOrigin &&
        url.startsWith(nextOrigin)
      ) {
        callback(true);
        return;
      }
      callback(false);
    }
  );

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin) => {
      if (
        permission === "media" &&
        nextOrigin &&
        requestingOrigin === nextOrigin
      ) {
        return true;
      }
      return false;
    }
  );
}

function registerIpcHandlers(): void {
  ipcMain.handle("desktop:get-status", async () => {
    await refreshHealthCounts();
    return { ...statusState };
  });

  ipcMain.handle("desktop:trigger-sync", async () => {
    return callNextSyncCycle({ mode: "sync", pullSnapshotEvenIfEmpty: false });
  });

  ipcMain.handle("desktop:refresh-snapshot", async () => {
    const result = await callNextSyncCycle({ mode: "snapshot" });
    return { ok: result.ok, error: result.error };
  });

  ipcMain.on("desktop:browser-online", () => {
    void probeRemoteAndAutoSync(false);
  });

  ipcMain.handle("desktop:get-update-state", () => {
    return { ...updateState };
  });

  ipcMain.handle("desktop:check-for-updates", async () => {
    return checkForAppUpdates();
  });

  ipcMain.handle("desktop:install-update", () => {
    if (!app.isPackaged || updateState.status !== "downloaded") {
      return { ok: false };
    }
    isQuitting = true;
    // Stop bundled standalone server before NSIS replaces resources/standalone
    stopChildServer();
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
    return { ok: true };
  });

  ipcMain.handle("desktop:get-preferences", () => {
    return { minimizeToTray };
  });

  ipcMain.handle(
    "desktop:set-minimize-to-tray",
    (_event, enabled: boolean) => {
      minimizeToTray = Boolean(enabled);
      saveDesktopConfig({ minimizeToTray });
      rebuildTrayContextMenu();
      return { minimizeToTray };
    }
  );
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    try {
      loadDesktopPreferences();
      remoteApiBaseUrl = resolveRemoteApiBaseUrl();
      cachedRemoteCookie = readEncryptedSecret("remote-session.enc");
      bridgeUrl = await startLocalBridgeServer();
      nextOrigin = await startNextStandaloneServer();

      configurePermissions();
      registerIpcHandlers();
      configureAutoUpdater();
      createSystemTray();
      createMainWindow();

      void probeRemoteAndAutoSync(false);
      probeTimer = setInterval(() => {
        void probeRemoteAndAutoSync(false);
      }, PROBE_INTERVAL_MS);

      if (app.isPackaged) {
        setTimeout(() => {
          void checkForAppUpdates();
        }, 5_000);
        updateTimer = setInterval(() => {
          void checkForAppUpdates();
        }, UPDATE_CHECK_INTERVAL_MS);
      }
    } catch (error) {
      console.error("Failed to launch SupplyTrack Desktop:", error);
      dialog.showErrorBox(
        "SupplyTrack Startup Error",
        error instanceof Error
          ? error.message
          : "Unable to start the SupplyTrack CSR Workstation."
      );
      stopChildServer();
      app.quit();
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
    stopChildServer();
  });

  app.on("window-all-closed", () => {
    if (isQuitting || !minimizeToTray) {
      stopChildServer();
      app.quit();
    }
  });
}
