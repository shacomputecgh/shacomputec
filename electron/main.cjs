// Electron desktop shell for SkulFlow by shacomputec.
// It serves the built app from a local 127.0.0.1 address, so the desktop app
// works offline with no extra plugins and the normal browser router works.
const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require("electron");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const distDir = path.join(__dirname, "..", "dist");
const DEVELOPER_AUTH_URL = "https://shacomputec-skulflow.vercel.app/api/developer";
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

/** A stable device ID for this computer, used to bind each license to this device. */
function machineDeviceId() {
  let raw = "";
  if (process.platform === "win32") {
    try {
      const out = execFileSync("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"], {
        encoding: "utf8",
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
      const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (match && match[1].trim()) raw = match[1].trim();
    } catch {
      // Use the computer name if the registry value is not available.
    }
  }
  if (!raw) {
    try {
      raw = `${os.hostname()}|${os.userInfo().username}|${process.platform}`;
    } catch {
      raw = `${os.hostname()}|${process.platform}`;
    }
  }
  return `DEV-${crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16).toUpperCase()}`;
}

/** The installer writes the role the person chose to HKCU. Missing means School Administrator. */
function readInstallRole() {
  if (process.platform !== "win32") return "admin";
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Software\\Shacomputec\\SkulFlow", "/v", "InstallRole"], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const match = out.match(/InstallRole\s+REG_SZ\s+([^\r\n]+)/i);
    return match && match[1].trim().toLowerCase() === "developer" ? "developer" : "admin";
  } catch {
    return "admin";
  }
}

function devSessionPath() {
  return path.join(app.getPath("userData"), "install-choice.json");
}

function readDevSession() {
  try {
    const parsed = JSON.parse(fs.readFileSync(devSessionPath(), "utf8"));
    if (parsed && parsed.role === "developer" && typeof parsed.developerEmail === "string" && parsed.developerEmail.trim()) {
      return parsed;
    }
  } catch {
    // First start after installation.
  }
  return null;
}

function writeDevSession(email) {
  try {
    fs.mkdirSync(path.dirname(devSessionPath()), { recursive: true });
    fs.writeFileSync(
      devSessionPath(),
      JSON.stringify({ role: "developer", developerEmail: email, verifiedAt: new Date().toISOString() }),
      "utf8"
    );
  } catch {
    // The sign-in still works for this run.
  }
}

/** Ask for the developer email and password saved in the system. Wrong details deny access. */
function promptDeveloperLogin() {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 540,
      height: 600,
      resizable: false,
      minimizable: false,
      maximizable: false,
      title: "Developer sign in - SkulFlow by shacomputec",
      backgroundColor: "#0e2038",
      icon: path.join(distDir, "developer-icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.setMenuBarVisibility(false);
    let verified = false;
    let verifiedEmail = "";

    ipcMain.removeHandler("skulflow:developer-login");
    ipcMain.handle("skulflow:developer-login", async (_event, payload) => {
      const email = String(payload?.email || "").trim();
      const password = String(payload?.password || "");
      if (!email || !password) return { ok: false, error: "Enter the developer email and password." };
      try {
        const response = await fetch(DEVELOPER_AUTH_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ kind: "auth", action: "login", email, password }),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || !data.ok) {
          return { ok: false, error: (data && data.error) || "Access denied. The email or password is not correct." };
        }
        verified = true;
        verifiedEmail = String(data.email || email).trim().toLowerCase();
        setTimeout(() => {
          if (!win.isDestroyed()) win.close();
        }, 700);
        return { ok: true, email: verifiedEmail };
      } catch {
        return { ok: false, error: "Cannot reach the server. Check your internet connection and try again." };
      }
    });

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Developer sign in</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:28px 30px;background:#0e2038;color:#eef4ff;font-family:Segoe UI,Arial,sans-serif}
  .brand{display:flex;align-items:center;gap:12px;margin-bottom:18px}
  .mark{width:42px;height:42px;border-radius:11px;background:#d3a52c;color:#0e2038;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:21px}
  h1{font-size:20px;margin:0}
  .sub{color:#a9bdd8;font-size:13px;margin:2px 0 0}
  p{color:#c5d3e6;font-size:13.5px;line-height:1.5}
  label{display:block;font-size:13px;font-weight:600;margin:12px 0 5px}
  input{width:100%;padding:11px 12px;border-radius:8px;border:1px solid #35506f;background:#152b47;color:#fff;font-size:14px;outline:none}
  input:focus{border-color:#d3a52c}
  button{width:100%;margin-top:18px;padding:12px;border:0;border-radius:8px;background:#d3a52c;color:#0e2038;font-weight:700;font-size:15px;cursor:pointer}
  button:disabled{opacity:.65;cursor:default}
  #msg{min-height:20px;margin-top:12px;font-size:13px;font-weight:600;color:#ffb4b4}
</style></head>
<body>
  <div class="brand"><div class="mark">S</div><div><h1>SkulFlow</h1><div class="sub">by shacomputec - Developer installation</div></div></div>
  <p>You chose <strong>Developer</strong> in the installer. Enter the developer email and password saved in the system. Wrong details deny access. If no account exists yet, register it first in the Developer Console on the website.</p>
  <form id="f">
    <label for="email">Developer email</label>
    <input id="email" type="email" autocomplete="username" placeholder="developer@example.com" autofocus>
    <label for="password">Password</label>
    <input id="password" type="password" autocomplete="current-password" placeholder="Developer password">
    <button id="go" type="submit">Sign in as developer</button>
    <div id="msg" role="alert"></div>
  </form>
  <script>
    var form = document.getElementById("f");
    var email = document.getElementById("email");
    var password = document.getElementById("password");
    var msg = document.getElementById("msg");
    var go = document.getElementById("go");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      msg.style.color = "#ffb4b4";
      msg.textContent = "";
      if (!email.value.trim() || !password.value) {
        msg.textContent = "Enter the developer email and password.";
        return;
      }
      go.disabled = true;
      go.textContent = "Checking...";
      var res = await window.shacomputecSetup.loginDeveloper(email.value.trim(), password.value);
      if (!res || !res.ok) {
        msg.textContent = (res && res.error) || "Access denied. The email or password is not correct.";
        go.disabled = false;
        go.textContent = "Sign in as developer";
        return;
      }
      msg.style.color = "#b9f6ca";
      msg.textContent = "Access granted. Opening the system...";
      go.textContent = "Access granted";
    });
  </script>
</body></html>`;
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    win.on("closed", () => {
      ipcMain.removeHandler("skulflow:developer-login");
      resolve(
        verified
          ? { ok: true, email: verifiedEmail }
          : { ok: false, error: "Access denied. This installation needs the developer email and password saved in the system." }
      );
    });
  });
}

function injectDesktopConfig(html, role, developerEmail, deviceId) {
  const value = JSON.stringify({ role, email: developerEmail, deviceId }).replace(/</g, "\\u003c");
  const tag = `<script>window.__skulflowDesktopConfig=${value};</script>`;
  return html.includes("</head>") ? html.replace("</head>", `${tag}</head>`) : `${tag}${html}`;
}

function startLocalServer(role, developerEmail, deviceId) {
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
      const sendIndex = () => {
        fs.readFile(path.join(distDir, "index.html"), (fallbackError, html) => {
          if (fallbackError) {
            res.writeHead(404);
            res.end("Not found");
          } else {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            res.end(injectDesktopConfig(String(html), role, developerEmail, deviceId));
          }
        });
      };
      fs.readFile(filePath, (error, data) => {
        if (error) {
          // Unknown routes go to index.html so the app router can show its own page.
          sendIndex();
          return;
        }
        if (path.basename(filePath).toLowerCase() === "index.html") {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(injectDesktopConfig(String(data), role, developerEmail, deviceId));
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

function createWindow(port, role, developerEmail, deviceId) {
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
      additionalArguments: [
        `--skulflow-install-role=${role}`,
        `--skulflow-developer-email=${developerEmail || ""}`,
        `--skulflow-device-id=${deviceId || ""}`,
      ],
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
    // Installer choice: School Administrator needs no credentials. Developer needs the saved credentials.
    const role = readInstallRole();
    let developerEmail = "";
    if (role === "developer") {
      const saved = readDevSession();
      if (saved) {
        developerEmail = saved.developerEmail;
      } else {
        const login = await promptDeveloperLogin();
        if (!login.ok) {
          dialog.showErrorBox("Access denied", login.error || "Developer credentials are required for this installation.");
          app.quit();
          return;
        }
        developerEmail = login.email || "";
        writeDevSession(developerEmail);
      }
    }
    try {
      const deviceId = machineDeviceId();
      const port = await startLocalServer(role, developerEmail, deviceId);
      createWindow(port, role, developerEmail, deviceId);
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
