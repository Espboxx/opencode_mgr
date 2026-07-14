const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  loginOne: (email) => ipcRenderer.invoke('login-one', email),
  refreshAll: () => ipcRenderer.invoke('refresh-all'),
  refreshOne: (email) => ipcRenderer.invoke('refresh-one', email),
  /** @param {{email?:string,password?:string}|undefined} account 有账密则协议自动登录，否则有头手动 */
  addAccount: (account) => ipcRenderer.invoke('add-account', account),
  /** 从 测试账号.txt 批量协议登录 */
  importAccountsTxt: () => ipcRenderer.invoke('import-accounts-txt'),
  loginProtocol: (email) => ipcRenderer.invoke('login-protocol', email),
  deleteOne: (email) => ipcRenderer.invoke('delete-one', email),
  setNote: (email, note) => ipcRenderer.invoke('set-note', email, note),
  onUpdate: (cb) => {
    const handler = (_e, record) => cb(record);
    ipcRenderer.on('update', handler);
    return () => ipcRenderer.removeListener('update', handler);
  },
  onUpdateAll: (cb) => {
    const handler = (_e, list) => cb(list);
    ipcRenderer.on('update-all', handler);
    return () => ipcRenderer.removeListener('update-all', handler);
  },
});
