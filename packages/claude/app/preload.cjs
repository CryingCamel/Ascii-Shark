'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('oceanHost', {
  onState(callback) {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('ocean-state', listener);
    ipcRenderer.send('ocean-ready');
    return () => ipcRenderer.removeListener('ocean-state', listener);
  },
  onRipple(callback) {
    const listener = (_event, point) => callback(point);
    ipcRenderer.on('ocean-ripple', listener);
    return () => ipcRenderer.removeListener('ocean-ripple', listener);
  },
  report(data) {
    ipcRenderer.send('ocean-metrics', data);
  },
});
