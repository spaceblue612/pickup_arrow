const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "arrowEditor",
  Object.freeze({
    profileStatus: () => ipcRenderer.invoke("editor:profileStatus"),
    inspectProfile: () => ipcRenderer.invoke("editor:inspectProfile"),
    applyProfile: hash => ipcRenderer.invoke("editor:applyProfile", hash),
    rollbackProfile: revision => ipcRenderer.invoke("editor:rollbackProfile", revision),
    generateProfile: targets => ipcRenderer.invoke("editor:generateProfile", targets),
    openLab: () => ipcRenderer.invoke("editor:openLab"),
    gameExportList: () => ipcRenderer.invoke("editor:gameExportList"),
    saveGameExportList: value => ipcRenderer.invoke("editor:saveGameExportList", value),
    publishGameExport: () => ipcRenderer.invoke("editor:publishGameExport"),
    bootstrap: () => ipcRenderer.invoke("editor:bootstrap"),
    rememberSelection: (stageId, candidateId) => ipcRenderer.invoke("editor:rememberSelection", stageId, candidateId),
    save: (document, expectedRevision) =>
      ipcRenderer.invoke("editor:save", document, expectedRevision),
    deleteCandidate: (stageId, candidateId, expected) => ipcRenderer.invoke("editor:deleteCandidate", stageId, candidateId, expected),
    recover: (recovery) => ipcRenderer.invoke("editor:recover", recovery),
    boardStats: stage => ipcRenderer.invoke("editor:boardStats", stage),
    core: (request) => ipcRenderer.invoke("editor:core", request),
    cancel: () => ipcRenderer.invoke("editor:cancel"),
    settings: (settings) => ipcRenderer.invoke("editor:settings", settings),
    importStage: () => ipcRenderer.invoke("editor:import"),
    exportStage: (stage) => ipcRenderer.invoke("editor:export", stage),
  }),
);
