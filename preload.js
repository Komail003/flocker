const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  onArgs: (callback) => ipcRenderer.on("args", (event, data) => callback(data)),
  closeApp: () => ipcRenderer.send("app-close"),
});
