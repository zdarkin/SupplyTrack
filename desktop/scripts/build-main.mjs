import esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

await esbuild.build({
  entryPoints: [
    path.join(rootDir, "src", "main.ts"),
    path.join(rootDir, "src", "preload.ts"),
  ],
  outdir: path.join(rootDir, "dist"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  sourcemap: false,
});

console.log("Built desktop/dist/main.js and desktop/dist/preload.js");
