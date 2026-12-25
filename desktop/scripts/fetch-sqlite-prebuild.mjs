import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");

const electronPkg = JSON.parse(
  fs.readFileSync(
    path.join(desktopDir, "node_modules", "electron", "package.json"),
    "utf8"
  )
);
const electronVersion = electronPkg.version;
const sqliteDir = path.join(desktopDir, "node_modules", "better-sqlite3");
const prebuildBin = path.join(
  desktopDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "prebuild-install.cmd" : "prebuild-install"
);

console.log(
  `Fetching prebuilt better-sqlite3 binary for Electron v${electronVersion} (${process.platform}/${process.arch})...`
);

execSync(
  `"${prebuildBin}" --runtime=electron --target=${electronVersion} --arch=${process.arch} --platform=${process.platform} --force`,
  {
    cwd: sqliteDir,
    stdio: "inherit",
  }
);

const addonPath = path.join(sqliteDir, "build", "Release", "better_sqlite3.node");
if (!fs.existsSync(addonPath)) {
  throw new Error(`Expected prebuilt addon at ${addonPath}`);
}

console.log("Verified Electron-ABI better_sqlite3.node at:", addonPath);
