const { contextBridge } = require("electron");

// A small, safe bridge. The app itself does not need any Node access.
contextBridge.exposeInMainWorld("shacomputecDesktop", {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
});
