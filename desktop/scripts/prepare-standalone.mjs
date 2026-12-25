import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pngToIco from "png-to-ico";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(desktopDir, "..");
const webDir = path.join(repoRoot, "web");
const standaloneOutDir = path.join(desktopDir, "resources", "standalone");

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      const target = fs.readlinkSync(srcPath);
      fs.symlinkSync(target, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

console.log("1/4 Building Next.js standalone server (ELECTRON_BUILD=1)...");
execSync("npm run build:electron", {
  cwd: webDir,
  stdio: "inherit",
  env: { ...process.env, ELECTRON_BUILD: "1" },
});

console.log("2/4 Copying Next.js standalone, static, and public assets...");
if (fs.existsSync(standaloneOutDir)) {
  fs.rmSync(standaloneOutDir, { recursive: true, force: true });
}
fs.mkdirSync(standaloneOutDir, { recursive: true });

const nextStandaloneDir = path.join(webDir, ".next", "standalone");
if (!fs.existsSync(path.join(nextStandaloneDir, "server.js"))) {
  throw new Error(`Expected ${path.join(nextStandaloneDir, "server.js")} after build.`);
}
copyDir(nextStandaloneDir, standaloneOutDir);

const staticSrc = path.join(webDir, ".next", "static");
const staticDest = path.join(standaloneOutDir, ".next", "static");
copyDir(staticSrc, staticDest);

const publicSrc = path.join(webDir, "public");
const publicDest = path.join(standaloneOutDir, "public");
copyDir(publicSrc, publicDest);

// Never package local .env files inside the desktop installer
for (const envName of [".env", ".env.local", ".env.production", ".env.development"]) {
  const leaked = path.join(standaloneOutDir, envName);
  if (fs.existsSync(leaked)) {
    fs.rmSync(leaked, { force: true });
  }
}

console.log("3/4 Copying Electron-rebuilt better-sqlite3 native module...");
const nativeDeps = ["better-sqlite3", "bindings", "file-uri-to-path"];
const standaloneNodeModules = path.join(standaloneOutDir, "node_modules");
fs.mkdirSync(standaloneNodeModules, { recursive: true });

for (const pkg of nativeDeps) {
  const srcPkg = path.join(desktopDir, "node_modules", pkg);
  if (!fs.existsSync(srcPkg)) {
    throw new Error(`Missing ${srcPkg}. Run npm install & npm run rebuild:native in desktop/.`);
  }
  const destPkg = path.join(standaloneNodeModules, pkg);
  if (fs.existsSync(destPkg)) {
    fs.rmSync(destPkg, { recursive: true, force: true });
  }
  copyDir(srcPkg, destPkg);
}

console.log("4/4 Generating Windows .ico icon from HTU seal...");
const iconPng = path.join(webDir, "public", "brand", "htu-seal-512.png");
const buildDir = path.join(desktopDir, "build");
fs.mkdirSync(buildDir, { recursive: true });
if (fs.existsSync(iconPng)) {
  const icoBuffer = await pngToIco(iconPng);
  fs.writeFileSync(path.join(buildDir, "icon.ico"), icoBuffer);
}

console.log("Standalone Electron bundle prepared at:", standaloneOutDir);
