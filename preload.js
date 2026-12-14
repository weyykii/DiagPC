const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('userdiag', {
  startScan: () => ipcRenderer.invoke('scan:start'),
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
  analyzeStorage: (drive) => ipcRenderer.invoke('storage:analyze', drive)
});
