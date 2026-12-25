import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");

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

export default async function afterPack(context) {
  const srcNodeModules = path.join(
    desktopDir,
    "resources",
    "standalone",
    "node_modules"
  );
  const destNodeModules = path.join(
    context.appOutDir,
    "resources",
    "standalone",
    "node_modules"
  );

  if (!fs.existsSync(srcNodeModules)) {
    throw new Error(`Missing standalone node_modules at ${srcNodeModules}`);
  }

  console.log(
    `[afterPack] Copying standalone/node_modules -> ${destNodeModules}`
  );
  if (fs.existsSync(destNodeModules)) {
    fs.rmSync(destNodeModules, { recursive: true, force: true });
  }
  copyDir(srcNodeModules, destNodeModules);
}
