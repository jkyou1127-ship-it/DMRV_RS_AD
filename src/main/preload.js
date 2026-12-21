'use strict';

const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (!res || !res.ok) throw new Error((res && res.error) || '알 수 없는 오류');
  return res.data;
}

const channels = [
  'state', 'syncSongs', 'syncRecords', 'saveSettings', 'random', 'countCandidates', 'recommend',
  'nextRecommendation', 'advice', 'search', 'getPattern', 'toggleFavorite', 'setToken', 'recordPlay', 'plays', 'pendingUploads', 'uploadLocal', 'exportLocal', 'importLocal',
  'showInOverlay', 'capture', 'overlay:toggle', 'overlay:hide', 'overlay:openMain', 'openVArchive', 'update:status', 'update:check', 'update:install',
];

const api = {};
for (const ch of channels) api[ch.replace(':', '_')] = (...args) => call(ch, ...args);

const events = ['update', 'upload-progress', 'capture', 'pick', 'state-changed', 'toast', 'overlay:settings', 'overlay:visible'];
api.on = (event, cb) => {
  if (!events.includes(event)) throw new Error(`unknown event ${event}`);
  const listener = (_e, payload) => cb(payload);
  ipcRenderer.on(event, listener);
  return () => ipcRenderer.removeListener(event, listener);
};

contextBridge.exposeInMainWorld('api', api);
