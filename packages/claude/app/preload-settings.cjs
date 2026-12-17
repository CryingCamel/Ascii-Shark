'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settingsHost', {
  get() {
    return ipcRenderer.invoke('settings:get');
  },
  update(patch) {
    return ipcRenderer.invoke('settings:update', patch);
  },
  applyPreset(name) {
    return ipcRenderer.invoke('settings:preset', name);
  },
  close() {
    ipcRenderer.send('settings:close');
  },
  onChange(callback) {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('settings:changed', listener);
    return () => ipcRenderer.removeListener('settings:changed', listener);
  },
});
