const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('boards', {
  list: () => ipcRenderer.invoke('list'),
  read: (name) => ipcRenderer.invoke('read', name),
  save: (name, data) => ipcRenderer.invoke('save', name, data),
  folder: () => ipcRenderer.invoke('folder'),
  copyConnect: () => ipcRenderer.invoke('copy-connect'),
  onChanged: (fn) => {
    const listener = (_e, name) => fn(name);
    ipcRenderer.on('changed', listener);
    return () => ipcRenderer.removeListener('changed', listener);
  },
});
