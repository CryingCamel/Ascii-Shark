'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dockHost', {
  onState(callback) {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('dock:state', listener);
    ipcRenderer.send('dock:ready');
    return () => ipcRenderer.removeListener('dock:state', listener);
  },
  openSettings() {
    ipcRenderer.send('dock:toggle-settings');
  },
  toggleOcean() {
    ipcRenderer.send('dock:toggle-ocean');
  },
});
