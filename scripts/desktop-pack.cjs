// Runs electron-builder with Electron's own Node runtime.
// This is needed because Bun crashes electron-builder's error reporter,
// and the normal Node.js runtime is not installed on this computer.
process.noAsar = true;
const path = require("path");
const root = path.resolve(__dirname, "..");
const eb = require(path.join(root, "node_modules", "electron-builder"));

const opts = {
  projectDir: root,
  targets: eb.Platform.WINDOWS.createTarget(["nsis"], eb.Arch.x64),
  publish: "never",
};

eb.build(opts)
  .then((files) => {
    console.log("Desktop build done:");
    files.forEach((f) => console.log("  " + f));
  })
  .catch((err) => {
    console.error("Desktop build failed:", err && err.stack ? err.stack : err);
    process.exit(1);
  });
