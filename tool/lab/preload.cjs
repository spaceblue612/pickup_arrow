const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "lab",
  Object.freeze({
    round: (id, roundId) => ipcRenderer.invoke("lab:round", id, roundId),
    load: () => ipcRenderer.invoke("lab:load"),
    openFlowLab: () => ipcRenderer.invoke("lab:openFlowLab"),
    command: (name, payload) =>
      ipcRenderer.invoke("lab:command", name, payload),
    codexStatus: (executable) =>
      ipcRenderer.invoke("lab:codexStatus", executable),
    checkConnection: () => ipcRenderer.invoke("lab:checkConnection"),
    connections: (action, input) =>
      ipcRenderer.invoke("lab:connections", action, input),
    exportProfile: (id) => ipcRenderer.invoke("lab:export", id),
  }),
);
