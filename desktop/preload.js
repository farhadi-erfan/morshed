// What the home page can ask of the desktop app: native folder pickers.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const desktop = {
  pickProject: () => ipcRenderer.invoke('pick-project'),
  pickFolder: (start) => ipcRenderer.invoke('pick-folder', start),
};
for (const name of ['morshedDesktop', 'rigkitDesktop']) contextBridge.exposeInMainWorld(name, desktop); // the second: pages from before the new name
