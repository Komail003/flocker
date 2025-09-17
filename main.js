const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const { exec } = require("child_process");

let action = null;
let targetFolder = null;
let win = null; // ✅ declare globally so it's accessible everywhere

// process.argv[0] = exe path, process.argv[1] = main.js, others = args
const args = process.argv.slice(1);

if (args.includes("-lock")) {
  action = "-lock";
  targetFolder = args[args.indexOf("-lock") + 1] || null;
} else if (args.includes("-unlock")) {
  action = "-unlock";
  targetFolder = args[args.indexOf("-unlock") + 1] || null;
}

function lockFolder(folder) {
  exec(`icacls "${folder}" /deny Everyone:(F) /T`, (err) => {
    if (err) console.error("Lock error:", err);
    else console.log("Locked:", folder);
  });
}

function unlockFolder(folder) {
  exec(`icacls "${folder}" /grant Everyone:(F) /T`, (err) => {
    if (err) console.error("Unlock error:", err);
    else console.log("Unlocked:", folder);
  });
}

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 500,
    height: 350,
    frame: false, // custom window
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
    },
  });

  win.loadFile("index.html");

  win.webContents.on("did-finish-load", () => {
    win.webContents.send("args", { action, folder: targetFolder });
  });

  // Run action immediately (headless mode)
  if (action && targetFolder) {
    if (action === "-lock") lockFolder(targetFolder);
    if (action === "-unlock") unlockFolder(targetFolder);
  }
});

ipcMain.on("app-close", () => {
  if (win) win.close();
});
