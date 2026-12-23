// Starts scripts/desktop-pack.cjs inside Electron's Node runtime.
// Usage: bun run desktop:build  (this runs "bun run build" first)
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
let electronPath = "";
try {
  electronPath = require(path.join(root, "node_modules", "electron"));
} catch {
  electronPath = "";
}

if (typeof electronPath !== "string" || !fs.existsSync(electronPath)) {
  console.error("Electron is missing. Run: bun install");
  console.error("If the file node_modules/electron/dist/electron.exe is still missing, run: bun node_modules/electron/install.js");
  process.exit(1);
}

const result = spawnSync(electronPath, [path.join(__dirname, "desktop-pack.cjs")], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
});
process.exit(result.status ?? 1);
