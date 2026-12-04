// Exposes a minimal, explicit API to the renderer (contextIsolation is on).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jobz", {
  /** Opens the native folder picker. Resolves to the chosen absolute path, or null if cancelled. */
  pickFolder: () => ipcRenderer.invoke("jobz:pick-folder"),
});
