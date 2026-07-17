const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  /** @returns {Promise<{mode:string,label:string,fallback:boolean,accountsTxt:string,accountsTxtExists:boolean}>} */
  getLoginConfig: () => ipcRenderer.invoke('get-login-config'),
  /** 优先复用有效 auth session；服务端确认失效后自动协议重登。 */
  loginOne: (email) => ipcRenderer.invoke('login-one', email),
  refreshAll: () => ipcRenderer.invoke('refresh-all'),
  refreshOne: (email) => ipcRenderer.invoke('refresh-one', email),
  /** @param {{email:string,password:string}} account 协议自动登录（pure/zero） */
  addAccount: (account) => ipcRenderer.invoke('add-account', account),
  /**
   * 粘贴多行 `email----password` 批量协议登录。
   * @param {string} text
   */
  addAccountsBulk: (text) => ipcRenderer.invoke('add-accounts-bulk', text),
  /** 从 测试账号.txt 批量协议登录（默认 pure：Chrome mint + undici） */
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
  onStatus: (cb) => {
    const handler = (_e, text) => cb(text);
    ipcRenderer.on('status', handler);
    return () => ipcRenderer.removeListener('status', handler);
  },
});
