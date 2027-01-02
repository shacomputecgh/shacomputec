// Electron desktop shell for SkulFlow by shacomputec.
// It serves the built app from a local 127.0.0.1 address, so the desktop app
// works offline with no extra plugins and the normal browser router works.
const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const distDir = path.join(__dirname, "..", "dist");
app.setAppUserModelId("com.shacomputec.sunriseschool");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

let mainWindow = null;
let server = null;

function startLocalServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      let urlPath = "/";
      try {
        urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      } catch {
        res.writeHead(400);
        res.end("Bad request");
        return;
      }
      if (urlPath === "/") urlPath = "/index.html";
      const filePath = path.normalize(path.join(distDir, urlPath));
      if (!filePath.startsWith(distDir)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      fs.readFile(filePath, (error, data) => {
        if (error) {
          // Unknown routes go to index.html so the app router can show its own page.
          fs.readFile(path.join(distDir, "index.html"), (fallbackError, html) => {
            if (fallbackError) {
              res.writeHead(404);
              res.end("Not found");
            } else {
              res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
              res.end(html);
            }
          });
          return;
        }
        res.writeHead(200, { "Content-Type": mime[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
        res.end(data);
      });
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    title: "SkulFlow by shacomputec",
    icon: path.join(distDir, "developer-icon.png"),
    backgroundColor: "#0e2038",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  // Use localhost, not a number address. The device allows fingerprint checks on localhost.
  mainWindow.loadURL(`http://localhost:${port}/`);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (!fs.existsSync(path.join(distDir, "index.html"))) {
      dialog.showErrorBox(
        "SkulFlow by shacomputec",
        "The app files are missing. Open a terminal in the project folder and run: bun run build"
      );
      app.quit();
      return;
    }
    try {
      const port = await startLocalServer();
      createWindow(port);
    } catch (error) {
      dialog.showErrorBox("SkulFlow by shacomputec", `The local app server could not start: ${error.message || error}`);
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    if (server) server.close();
    if (process.platform !== "darwin") app.quit();
  });
}
