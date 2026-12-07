const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('api', {
  getCfg: () => ipc.invoke('cfg:get'), saveCfg: c => ipc.invoke('cfg:save', c),
  test: c => ipc.invoke('test', c), start: () => ipc.invoke('start'), stop: () => ipc.invoke('stop'),
  snapshot: () => ipc.invoke('snapshot'), ips: () => ipc.invoke('ips'),
  getAuto: () => ipc.invoke('auto:get'), setAuto: v => ipc.invoke('auto:set', v),
  onUpdate: f => ipc.on('update', (_, d) => f(d)), onLog: f => ipc.on('log', (_, l) => f(l))
});
