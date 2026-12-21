'use strict';

/**
 * 앱 자동 업데이트 (GitHub Releases).
 * 시작할 때와 6시간마다 확인하고, 새 버전은 뒤에서 받아 둔다. 설치는 사용자가 누르거나 앱을 끌 때.
 */

const CHECK_EVERY = 6 * 3600 * 1000;

function createUpdater({ app, send, isEnabled }) {
  let autoUpdater = null;
  let status = { state: 'idle', version: app.getVersion() };
  let timer = null;

  const set = (patch) => {
    status = { ...status, ...patch };
    send('update', status);
  };

  function load() {
    if (autoUpdater) return autoUpdater;
    if (!app.isPackaged) return null; // 개발 중(npm start)에는 확인하지 않는다
    ({ autoUpdater } = require('electron-updater'));
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
    autoUpdater.on('update-not-available', () => set({ state: 'latest', checkedAt: new Date().toISOString() }));
    autoUpdater.on('update-available', (info) => set({ state: 'downloading', next: info.version, percent: 0 }));
    autoUpdater.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent) }));
    autoUpdater.on('update-downloaded', (info) => set({ state: 'ready', next: info.version }));
    autoUpdater.on('error', (err) => set({ state: 'error', message: err ? err.message : '알 수 없는 오류' }));
    return autoUpdater;
  }

  async function check() {
    const u = load();
    if (!u) {
      set({ state: 'dev' });
      return status;
    }
    try {
      await u.checkForUpdates();
    } catch (err) {
      set({ state: 'error', message: err.message });
    }
    return status;
  }

  function start() {
    if (isEnabled()) check();
    clearInterval(timer);
    timer = setInterval(() => isEnabled() && check(), CHECK_EVERY);
  }

  function install() {
    const u = load();
    if (!u || status.state !== 'ready') throw new Error('설치할 업데이트가 없습니다');
    u.quitAndInstall(false, true);
  }

  return { start, check, install, status: () => status };
}

module.exports = { createUpdater };
