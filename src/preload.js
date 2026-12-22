const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('disk', {
  online: (on) => ipcRenderer.invoke('online', on),
  list: () => ipcRenderer.invoke('list'),
  read: (name) => ipcRenderer.invoke('read', name),
  save: (name, data) => ipcRenderer.invoke('save', name, data),
  rename: (from, to) => ipcRenderer.invoke('rename', from, to),
  remove: (name) => ipcRenderer.invoke('remove', name),
  setAutoSave: (on) => ipcRenderer.invoke('auto-save', on),
  saveNow: () => ipcRenderer.invoke('save-now'),
  onDirty: (fn) => {
    const listener = (_e, dirty) => fn(dirty);
    ipcRenderer.on('dirty', listener);
    return () => ipcRenderer.removeListener('dirty', listener);
  },
  folder: () => ipcRenderer.invoke('folder'),
  ai: {
    status: () => ipcRenderer.invoke('ai-status'),
    connect: (id) => ipcRenderer.invoke('ai-connect', id),
    copy: () => ipcRenderer.invoke('ai-copy'),
  },
  onChanged: (fn) => {
    const listener = (_e, name) => fn(name);
    ipcRenderer.on('changed', listener);
    return () => ipcRenderer.removeListener('changed', listener);
  },
});
