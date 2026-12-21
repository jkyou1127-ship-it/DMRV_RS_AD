'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, globalShortcut, screen, shell, safeStorage, dialog, net } = require('electron');
const { Engine } = require('../core/engine');
const { createClient } = require('../core/varchive');
const { createFileStorage, createSecretStore } = require('./storage');
const capture = require('./capture');
const { createUpdater } = require('./updater');

let engine;
let secrets;
let mainWin = null;
let overlayWin = null;
let lastShownId = null; // 오버레이에 마지막으로 띄운 패턴 (캡처 인식 힌트)
let capturing = false;
let updater = null;

const RENDERER = path.join(__dirname, '..', 'renderer');
const PRELOAD = path.join(__dirname, 'preload.js');

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0d0f17',
    title: 'ADVICEMAX',
    autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWin.loadFile(path.join(RENDERER, 'app', 'index.html'));
  mainWin.on('closed', () => {
    mainWin = null;
    app.quit();
  });
}

function createOverlayWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 400;
  const height = 520;
  overlayWin = new BrowserWindow({
    width,
    height,
    x: workArea.x + workArea.width - width - 24,
    y: workArea.y + 24,
    frame: false,
    transparent: true,
    resizable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    hasShadow: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // 전체 창(테두리 없는 창) 모드의 게임 위에 뜨도록 가장 높은 레벨로
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile(path.join(RENDERER, 'overlay', 'index.html'));
  overlayWin.on('closed', () => {
    overlayWin = null;
  });
  applyOverlaySettings();
}

function applyOverlaySettings() {
  if (!overlayWin) return;
  const o = engine.settings.overlay;
  overlayWin.setOpacity(Math.min(1, Math.max(0.3, Number(o.opacity) || 0.92)));
  overlayWin.setIgnoreMouseEvents(!!o.clickThrough, { forward: true });
  send('overlay:settings', o);
}

function send(channel, payload) {
  if (channel === 'pick' && payload && payload.picks && payload.picks[0]) lastShownId = payload.picks[0].id;
  for (const w of [mainWin, overlayWin]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}

function showOverlay() {
  if (!overlayWin) createOverlayWindow();
  // 게임 포커스를 빼앗지 않도록 비활성 상태로 띄운다
  if (!overlayWin.isVisible()) overlayWin.showInactive();
}

function toggleOverlay() {
  if (!overlayWin) createOverlayWindow();
  if (overlayWin.isVisible()) overlayWin.hide();
  else overlayWin.showInactive();
  send('overlay:visible', overlayWin.isVisible());
}

function doRandom(filter) {
  const res = engine.random(filter);
  send('pick', { type: 'random', ...res });
  return res;
}

/** 결과 화면 캡처 → 인식 → (확실하면) 저장 · V-Archive 업로드. 캡처 파일은 인식 직후 삭제 */
async function doCapture() {
  if (capturing) return;
  capturing = true;
  const wasVisible = overlayWin && overlayWin.isVisible();
  try {
    // 오버레이가 결과 화면을 가리지 않게 잠깐 숨긴다
    if (wasVisible) overlayWin.hide();
    await new Promise((r) => setTimeout(r, 120));
    const text = await capture.captureAndRecognize(app.getPath('userData'), {
      onCaptured: () => {
        showOverlay();
        send('capture', { state: 'working' });
      },
    });
    const parsed = engine.parseCapture(text, lastShownId);
    const canUpload = !!(engine.settings.uploadByDefault && secrets.get() && engine.settings.userNo);
    if (parsed.confidence === 'high' && engine.settings.capture.autoSave) {
      const saved = await engine.recordPlay({ patternId: parsed.patternId, score: parsed.score, maxCombo: parsed.maxCombo, upload: canUpload, token: canUpload ? secrets.get() : null });
      send('capture', { state: 'saved', parsed, saved, uploaded: canUpload });
      send('state-changed');
    } else {
      send('capture', { state: 'confirm', parsed, upload: canUpload });
    }
  } catch (err) {
    showOverlay();
    send('capture', { state: 'error', message: err.message || String(err) });
  } finally {
    capturing = false;
  }
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const hk = engine.settings.hotkeys || {};
  const actions = {
    toggleOverlay: () => toggleOverlay(),
    random: () => {
      showOverlay();
      doRandom({ count: 1 });
    },
    recommend: () => {
      showOverlay();
      const pick = engine.nextRecommendation();
      send('pick', { type: 'recommend', picks: pick ? [pick] : [], candidateCount: pick ? 1 : 0 });
    },
    capture: () => doCapture(),
    clickThrough: () => {
      engine.saveSettings({ overlay: { clickThrough: !engine.settings.overlay.clickThrough } });
      applyOverlaySettings();
    },
  };
  const failed = [];
  for (const [name, fn] of Object.entries(actions)) {
    const accel = hk[name];
    if (!accel) continue;
    try {
      if (!globalShortcut.register(accel, fn)) failed.push(accel);
    } catch {
      failed.push(accel);
    }
  }
  return failed;
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

function registerIpc() {
  handle('state', () => ({ ...engine.state(), hasToken: !!secrets.get(), tokenEncrypted: !!secrets.encrypted() }));
  handle('syncSongs', async () => {
    const r = await engine.syncSongs();
    send('state-changed');
    return r;
  });
  handle('syncRecords', async (nickname) => {
    if (nickname !== undefined) engine.saveSettings({ nickname: String(nickname).trim() });
    const r = await engine.syncRecords();
    send('state-changed');
    return r;
  });
  handle('saveSettings', (patch) => {
    const s = engine.saveSettings(patch);
    if (patch && patch.overlay) applyOverlaySettings();
    let failedHotkeys = [];
    if (patch && patch.hotkeys) failedHotkeys = registerHotkeys();
    send('state-changed');
    return { settings: s, failedHotkeys };
  });
  handle('random', (filter) => doRandom(filter));
  handle('countCandidates', (filter) => engine.countCandidates(filter));
  handle('recommend', (opts) => engine.recommend(opts));
  handle('nextRecommendation', () => {
    const pick = engine.nextRecommendation();
    send('pick', { type: 'recommend', picks: pick ? [pick] : [], candidateCount: pick ? 1 : 0 });
    return pick;
  });
  handle('advice', (opts) => engine.advice(opts));
  handle('search', (q) => engine.searchPatterns(q));
  handle('getPattern', (id) => engine.getPattern(id));
  handle('toggleFavorite', (songId) => engine.toggleFavorite(songId));
  handle('setToken', (token) => {
    secrets.set(String(token || '').trim());
    return { hasToken: !!secrets.get(), encrypted: !!secrets.encrypted() };
  });
  // 자체 클라이언트: 로컬 저장 + (선택) V-Archive 등록
  handle('recordPlay', async ({ patternId, score, maxCombo, upload, memo }) => {
    const token = upload ? secrets.get() : null;
    if (upload && (!token || !engine.settings.userNo)) throw new Error('V-Archive 등록을 하려면 설정에서 userNo 와 토큰을 먼저 넣으세요 (로컬 저장만 하려면 체크를 끄세요)');
    const r = await engine.recordPlay({ patternId, score, maxCombo, upload: !!upload, token, memo });
    send('state-changed');
    return r;
  });
  handle('plays', (limit) => engine.plays(limit));
  // 자체 기록 → V-Archive 한꺼번에 보내기
  handle('pendingUploads', () => engine.pendingUploads());
  handle('uploadLocal', async (ids) => {
    const token = secrets.get();
    if (!token || !engine.settings.userNo) throw new Error('OPTION에서 V-Archive userNo와 토큰을 먼저 넣어 주세요');
    const r = await engine.uploadLocal({ ids: Array.isArray(ids) ? ids : null, token, onProgress: (done, total) => send('upload-progress', { done, total }) });
    send('state-changed');
    return r;
  });
  handle('exportLocal', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWin, {
      title: '자체 기록 내보내기',
      defaultPath: `advicemax-records-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    fs.writeFileSync(filePath, JSON.stringify(engine.exportLocal(), null, 1));
    return filePath;
  });
  handle('importLocal', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { title: '자체 기록 가져오기', filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (canceled || !filePaths.length) return null;
    const r = engine.importLocal(JSON.parse(fs.readFileSync(filePaths[0], 'utf8')));
    send('state-changed');
    return r;
  });
  handle('capture', () => doCapture());
  handle('update:status', () => updater.status());
  handle('update:check', () => updater.check());
  handle('update:install', () => updater.install());
  handle('showInOverlay', (patternId) => {
    const p = engine.getPattern(patternId);
    if (!p) throw new Error('패턴을 찾을 수 없습니다');
    showOverlay();
    send('pick', { type: 'manual', picks: [p], candidateCount: 1 });
    return true;
  });
  handle('overlay:toggle', () => toggleOverlay());
  handle('overlay:hide', () => overlayWin && overlayWin.hide());
  handle('overlay:openMain', () => {
    if (!mainWin) createMainWindow();
    mainWin.show();
    mainWin.focus();
  });
  handle('openVArchive', (nickname) => {
    const nick = nickname || engine.settings.nickname;
    return shell.openExternal(nick ? `https://v-archive.net/archive/${encodeURIComponent(nick)}` : 'https://v-archive.net');
  });
}

app.whenReady().then(async () => {
  // ADVICEMAX_DATA_DIR 로 저장 위치를 바꿀 수 있다 (포터블 사용 · 테스트용)
  const dataDir = process.env.ADVICEMAX_DATA_DIR || path.join(app.getPath('userData'), 'data');
  const storage = createFileStorage(dataDir);
  secrets = createSecretStore(dataDir, safeStorage);
  // Chromium 네트워크(시스템 프록시·인증서 사용)로 요청한다
  engine = new Engine({ client: createClient({ fetchImpl: (url, init) => net.fetch(url, init) }), storage });
  engine.load();

  registerIpc();
  createMainWindow();
  createOverlayWindow();
  const failed = registerHotkeys();
  if (failed.length) mainWin.webContents.once('did-finish-load', () => send('toast', `단축키 등록 실패: ${failed.join(', ')}`));

  // 앱 업데이트 (설치판에서만 동작)
  updater = createUpdater({ app, send, isEnabled: () => engine.settings.autoUpdate !== false });
  updater.start();

  if (engine.settings.autoSyncOnStart) {
    try {
      if (engine.songs.length === 0 || isOlderThan(engine.meta.songsUpdatedAt, 24)) await syncSongsQuietly();
      if (engine.settings.nickname) await engine.syncRecords();
      send('state-changed');
    } catch (err) {
      send('toast', `자동 동기화 실패: ${err.message}`);
    }
  }
  // 켜 둔 동안에도 6시간마다 곡 DB 를 확인한다 (새 DLC · 곡 추가 반영)
  setInterval(() => {
    if (engine.settings.autoSyncOnStart) syncSongsQuietly().catch(() => {});
  }, 6 * 3600 * 1000);
});

/** 곡 DB 갱신. 곡이 늘었으면 알려 준다 */
async function syncSongsQuietly() {
  const before = engine.songs.length;
  const r = await engine.syncSongs();
  if (before > 0 && r.songs > before) send('toast', `새 곡 ${r.songs - before}개가 추가됐습니다`);
  send('state-changed');
  return r;
}

function isOlderThan(iso, hours) {
  if (!iso) return true;
  return Date.now() - new Date(iso).getTime() > hours * 3600000;
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  capture.shutdown();
});
app.on('window-all-closed', () => app.quit());
