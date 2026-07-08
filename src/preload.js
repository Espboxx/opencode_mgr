const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  loginOne: (email) => ipcRenderer.invoke('login-one', email),
  refreshAll: () => ipcRenderer.invoke('refresh-all'),
  refreshOne: (email) => ipcRenderer.invoke('refresh-one', email),
  addAccount: () => ipcRenderer.invoke('add-account'),
  deleteOne: (email) => ipcRenderer.invoke('delete-one', email),
  setNote: (email, note) => ipcRenderer.invoke('set-note', email, note),
  onUpdate: (cb) => {
    const handler = (_e, record) => cb(record);
    ipcRenderer.on('update', handler);
    return () => ipcRenderer.removeListener('update', handler);
  },
});
