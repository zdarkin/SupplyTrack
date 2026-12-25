import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(desktopDir, "..");

const exe = path.join(
  desktopDir,
  "release",
  "win-unpacked",
  "SupplyTrack CSR Workstation.exe"
);
const standaloneDir = path.join(
  desktopDir,
  "release",
  "win-unpacked",
  "resources",
  "standalone"
);
const setupExe = path.join(desktopDir, "release", "SupplyTrack-CSR-Setup.exe");

if (!fs.existsSync(exe)) {
  throw new Error(`Packaged executable not found: ${exe}`);
}
if (!fs.existsSync(setupExe)) {
  throw new Error(`NSIS installer not found: ${setupExe}`);
}

const setupSizeMb = (fs.statSync(setupExe).size / (1024 * 1024)).toFixed(2);
console.log(`1/3 Installer verified: ${path.basename(setupExe)} (${setupSizeMb} MB)`);

console.log("2/3 Running web/src/lib/desktop-sqlite.test.ts on packaged Electron runtime...");
const testOut = execFileSync(
  exe,
  [
    path.join(repoRoot, "web", "node_modules", "tsx", "dist", "cli.mjs"),
    "--test",
    path.join(repoRoot, "web", "src", "lib", "desktop-sqlite.test.ts"),
  ],
  {
    cwd: path.join(repoRoot, "web"),
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    encoding: "utf8",
  }
);
console.log(testOut.trim());

console.log("3/3 Smoke testing packaged standalone/server.js offline (zero DATABASE_URL)...");
const tmpDb = path.join(os.tmpdir(), `supplytrack-smoke-${Date.now()}.db`);
const env = { ...process.env };
delete env.DATABASE_URL;
delete env.DIRECT_URL;
Object.assign(env, {
  ELECTRON_RUN_AS_NODE: "1",
  NODE_ENV: "production",
  HOSTNAME: "127.0.0.1",
  PORT: "43125",
  SUPPLYTRACK_DESKTOP: "1",
  SUPPLYTRACK_DB_PATH: tmpDb,
  SESSION_SECRET:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  REMOTE_API_BASE_URL: "http://127.0.0.1:1",
});

const proc = spawn(exe, [path.join(standaloneDir, "server.js")], {
  cwd: standaloneDir,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});

proc.stderr.on("data", (d) => process.stderr.write(`[server] ${d.toString()}`));

try {
  const start = Date.now();
  let healthJson = null;
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch("http://127.0.0.1:43125/api/desktop/health");
      if (r.ok) {
        healthJson = await r.json();
        console.log(
          `   /api/desktop/health 200 OK in ${Date.now() - start}ms:`,
          JSON.stringify(healthJson)
        );
        break;
      }
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!healthJson?.ok) {
    throw new Error("Packaged standalone server failed /api/desktop/health");
  }

  const t1 = Date.now();
  const loginRes = await fetch("http://127.0.0.1:43125/admin/login");
  console.log(`   /admin/login -> ${loginRes.status} in ${Date.now() - t1}ms`);
  if (loginRes.status !== 200) {
    throw new Error(`Expected 200 on /admin/login, got ${loginRes.status}`);
  }

  const t2 = Date.now();
  const adminRes = await fetch("http://127.0.0.1:43125/admin", {
    redirect: "manual",
  });
  console.log(
    `   /admin (unauth) -> ${adminRes.status} ${adminRes.headers.get("location")} in ${Date.now() - t2}ms`
  );
  if (adminRes.status !== 307) {
    throw new Error(`Expected 307 on unauth /admin, got ${adminRes.status}`);
  }

  if (!fs.existsSync(tmpDb)) {
    throw new Error("Expected SQLite local.db to be created");
  }
  console.log("   SQLite WAL database created successfully.");
  console.log("ALL PACKAGED ELECTRON SMOKE TESTS PASSED!");
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 400));
  for (const f of [tmpDb, `${tmpDb}-wal`, `${tmpDb}-shm`]) {
    try {
      fs.unlinkSync(f);
    } catch {
      // Ignore cleanup errors
    }
  }
}
