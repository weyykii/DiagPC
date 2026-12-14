const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('userdiag', {
  startScan: settings => ipcRenderer.invoke('scan:start', settings),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  benchmark: key => ipcRenderer.invoke('benchmark:run', key),
  readScan: id => ipcRenderer.invoke('history:read', id),
  deleteScan: id => ipcRenderer.invoke('history:delete', id),
  getSections: () => ipcRenderer.invoke('scan:sections'),
  onScanProgress: (cb) => {
    const listener = (_e, progress) => cb(progress);
    ipcRenderer.on('scan:progress', listener);
    return () => ipcRenderer.removeListener('scan:progress', listener);
  },
  getHistory: () => ipcRenderer.invoke('history:get'),
  getOptimizationStates: () => ipcRenderer.invoke('optimize:states'),
  runOptimization: (name) => ipcRenderer.invoke('optimize:run', name),
  exportReport: (payload) => ipcRenderer.invoke('report:export', payload),
  openReport: (filePath) => ipcRenderer.invoke('report:open', filePath),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  getVersion: () => ipcRenderer.invoke('app:version'),
  publishReport: (payload) => ipcRenderer.invoke('share:publish', payload),
  copyShareLink: (url) => ipcRenderer.invoke('share:copyLink', url),
  copyText: (text) => ipcRenderer.invoke('share:copyText', text),
  getQrCode: (payload) => ipcRenderer.invoke('share:qrcode', payload),
  analyzeStorage: () => ipcRenderer.invoke('storage:analyze')
});
