const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("studio", {
  call: (op, data) => ipcRenderer.invoke("story", op, data),
  onProgress: (fn) => ipcRenderer.on("progress", (_, text) => fn(text)),
});
