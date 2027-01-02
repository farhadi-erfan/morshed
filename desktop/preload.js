// What the home page can ask of the desktop app: native folder pickers.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const desktop = {
  pickProject: () => ipcRenderer.invoke('pick-project'),
  pickFolder: (start) => ipcRenderer.invoke('pick-folder', start),
  // The Update button: which version the app is, and getting the newest (the app then opens again).
  version: () => ipcRenderer.invoke('app-version'),
  update: () => ipcRenderer.invoke('app-update'),
};
for (const name of ['morshedDesktop', 'rigkitDesktop']) contextBridge.exposeInMainWorld(name, desktop); // the second: pages from before the new name
