const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  /** @returns {Promise<{mode:string,label:string,fallback:boolean,accountsTxt:string,accountsTxtExists:boolean}>} */
  getLoginConfig: () => ipcRenderer.invoke('get-login-config'),
  /** 强制重新协议登录（不复用旧 session）。 */
  loginOne: (email) => ipcRenderer.invoke('login-one', email),
  refreshAll: () => ipcRenderer.invoke('refresh-all'),
  refreshOne: (email) => ipcRenderer.invoke('refresh-one', email),
  /** 使用账号下全部 available 邀请奖励（抵扣 Go 用量）。 */
  applyInviteRewards: (email) =>
    ipcRenderer.invoke('apply-invite-rewards', email),
  /** 用账号会话打开独立浏览器窗口访问 OpenCode。 */
  openAccountBrowser: (email) =>
    ipcRenderer.invoke('open-account-browser', email),
  copyKey: (email, keyId) => ipcRenderer.invoke('copy-key', email, keyId),
  /** 返回账号下全部 API Key（含完整 sk- 值），供 Keys 面板完整展示。 */
  getAccountKeys: (email) => ipcRenderer.invoke('get-account-keys', email),
  /**
   * @param {{provider?:'google'|'github',email?:string,login?:string,password:string,totpSecret?:string,otp?:string,note?:string}} account
   */
  addAccount: (account) => ipcRenderer.invoke('add-account', account),
  /**
   * 粘贴多行 `email----password` 批量协议登录。
   * @param {string} text
   */
  addAccountsBulk: (text) => ipcRenderer.invoke('add-accounts-bulk', text),
  /**
   * 粘贴多行 GitHub 卡密批量登录。
   * 支持 `login----password----totpSecret` 与 `email----password----emailPassword`。
   * @param {string} text
   */
  addGithubAccountsBulk: (text) =>
    ipcRenderer.invoke('add-github-accounts-bulk', text),
  /** 从 测试账号.txt 批量协议登录（默认 pure：Chrome mint + undici） */
  importAccountsTxt: () => ipcRenderer.invoke('import-accounts-txt'),
  /**
   * 手动导入 opencode auth cookie。
   * @param {{cookie:string, email?:string, note?:string}} input
   */
  importCookie: (input) => ipcRenderer.invoke('import-cookie', input),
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
