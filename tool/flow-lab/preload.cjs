const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "flowLab",
  Object.freeze({
    command: (name, input) => ipcRenderer.invoke("flow:command", name, input),
    progress: (callback) =>
      ipcRenderer.on("flow:progress", (_event, value) => callback(value)),
  }),
);
