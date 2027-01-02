const { contextBridge, ipcRenderer } = require("electron");

function argValue(name) {
  const args = Array.isArray(process.argv) ? process.argv : [];
  const prefix = `--${name}=`;
  const hit = args.find((item) => typeof item === "string" && item.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : "";
}

// A small, safe bridge. The app itself does not need any Node access.
contextBridge.exposeInMainWorld("shacomputecDesktop", {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  installRole: argValue("skulflow-install-role"),
  developerEmail: argValue("skulflow-developer-email"),
  deviceId: argValue("skulflow-device-id"),
});

// Used only by the developer sign-in window at the first start after installation.
contextBridge.exposeInMainWorld("shacomputecSetup", {
  loginDeveloper: (email, password) => ipcRenderer.invoke("skulflow:developer-login", { email, password }),
});
