'use strict';

const { normalizeSongs, listDlcs } = require('./songs');
const { mergeRecords, attachRecords } = require('./records');
const { randomSelect, filterCandidates, DEFAULT_FILTER } = require('./random');
const { recommend } = require('./recommend');
const { analyze, patternAdvice } = require('./advice');
const { skillMap } = require('./analysis');
const { parseResultText } = require('./ocr-parse');

const HISTORY_MAX = 200;
const PLAYS_MAX = 5000;

const DEFAULT_SETTINGS = Object.freeze({
  nickname: '',
  userNo: '',
  ownedDlcs: null, // null = 전체 보유로 간주
  filter: { ...DEFAULT_FILTER },
  overlay: { opacity: 0.92, clickThrough: false, showAdvice: true },
  hotkeys: {
    toggleOverlay: 'CommandOrControl+Alt+O',
    random: 'CommandOrControl+Alt+R',
    recommend: 'CommandOrControl+Alt+N',
    clickThrough: 'CommandOrControl+Alt+L',
    capture: 'Insert', // 결과 화면 캡처 → 기록 저장 (V-Archive 클라이언트와 같은 키)
  },
  capture: { autoSave: true }, // 인식이 확실하면 확인 없이 저장
  autoSyncOnStart: true, // 곡 DB · 기록 자동 갱신
  autoUpdate: true, // 앱 자동 업데이트
  theme: 'respect', // 기본 테마 id 또는 'custom'
  customTheme: null, // 불러온 테마 파일 { name, vars }
  uploadByDefault: false, // 점수 저장 시 V-Archive 에도 등록
});

/**
 * 앱 상태와 기능을 묶는다. 저장소(storage)와 V-Archive 클라이언트(client)는 주입받는다.
 * storage: { read(name) -> any|null, write(name, data) }
 */
class Engine {
  constructor({ client, storage }) {
    this.client = client;
    this.storage = storage;
    this.songs = [];
    this.patterns = [];
    this.records = [];
    this.recordMap = new Map();
    // 자체 기록 (V-Archive 없이도 동작). best: 패턴별 최고 기록, plays: 플레이 로그
    this.local = { best: [], plays: [] };
    this.view = []; // 기록이 붙은 패턴
    this.history = [];
    this.favorites = [];
    this.settings = clone(DEFAULT_SETTINGS);
    this.meta = { songsUpdatedAt: null, recordsUpdatedAt: null, recordErrors: [] };
    this.recoIndex = 0;
  }

  load() {
    const saved = this.storage.read('settings');
    if (saved) this.settings = mergeDeep(clone(DEFAULT_SETTINGS), saved);
    const songs = this.storage.read('songs');
    if (songs) this._setSongs(songs.raw, songs.updatedAt);
    const recs = this.storage.read('records');
    if (recs) this._setRecords(recs.records || [], recs.updatedAt, recs.nickname);
    const local = this.storage.read('local');
    if (local) this.local = { best: local.best || [], plays: local.plays || [] };
    this._rebuildRecords();
    this.history = this.storage.read('history') || [];
    this.favorites = this.storage.read('favorites') || [];
  }

  _setSongs(raw, updatedAt) {
    const { songs, patterns } = normalizeSongs(raw);
    this.songs = songs;
    this.patterns = patterns;
    this.meta.songsUpdatedAt = updatedAt || null;
    this._rebuild();
  }

  _setRecords(records, updatedAt, nickname) {
    this.records = records;
    this.meta.recordsUpdatedAt = updatedAt || null;
    this.meta.recordsNickname = nickname || null;
    this._rebuildRecords();
  }

  /** V-Archive 기록과 자체 기록을 합친다 (점수는 높은 쪽, MAX COMBO 는 어느 한쪽이라도) */
  _rebuildRecords() {
    this.recordMap = mergeRecords(this.records, this.local.best);
    this._rebuild();
  }

  _rebuild() {
    // 기록의 곡 이름/레벨이 곡 DB 에 없을 수 있으니 곡 DB 정보를 기준으로 붙인다
    this.view = attachRecords(this.patterns, this.recordMap);
    this.skills = skillMap(this.view.filter((p) => p.record).map((p) => ({ ...p.record, level: p.level })));
  }

  async syncSongs() {
    const raw = await this.client.fetchSongs();
    const updatedAt = new Date().toISOString();
    this.storage.write('songs', { raw, updatedAt });
    this._setSongs(raw, updatedAt);
    return { songs: this.songs.length, patterns: this.patterns.length };
  }

  async syncRecords(nickname = this.settings.nickname) {
    if (!nickname) throw new Error('V-Archive 닉네임을 먼저 설정하세요');
    const { records, errors, userNo } = await this.client.fetchAllRecords(nickname);
    const updatedAt = new Date().toISOString();
    this.storage.write('records', { nickname, records, updatedAt });
    this._setRecords(records, updatedAt, nickname);
    this.meta.recordErrors = errors;
    if (userNo && !this.settings.userNo) this.saveSettings({ userNo: String(userNo) });
    return { records: records.length, errors };
  }

  saveSettings(patch) {
    // 객체는 깊게 합치고, 배열/널은 통째로 교체한다
    this.settings = mergeDeep(this.settings, patch || {});
    this.storage.write('settings', this.settings);
    return this.settings;
  }

  _withOwned(filter) {
    const f = { ...this.settings.filter, ...(filter || {}) };
    if (f.dlcs === undefined || f.dlcs === null) f.dlcs = this.settings.ownedDlcs;
    return f;
  }

  random(filter, { seed, remember = true } = {}) {
    const f = this._withOwned(filter);
    const { picks, candidateCount } = randomSelect(this.view, f, { history: this.history, seed });
    const withAdvice = picks.map((p) => this.decorate(p));
    if (remember) this.remember(picks.map((p) => p.id));
    return { picks: withAdvice, candidateCount, filter: f };
  }

  countCandidates(filter) {
    return filterCandidates(this.view, this._withOwned(filter), this.history).length;
  }

  remember(ids) {
    this.history = [...ids, ...this.history.filter((h) => !ids.includes(h))].slice(0, HISTORY_MAX);
    this.storage.write('history', this.history);
  }

  recommend(opts = {}) {
    return recommend(this.view, { dlcs: this.settings.ownedDlcs, ...opts }).categories.map((c) => ({
      ...c,
      items: c.items.map((p) => this.decorate(p)),
    }));
  }

  /** 오버레이용: 추천 목록을 하나씩 순환 */
  nextRecommendation(opts = {}) {
    const flat = [];
    const cats = recommend(this.view, { dlcs: this.settings.ownedDlcs, limit: 5, ...opts }).categories;
    const longest = Math.max(0, ...cats.map((c) => c.items.length));
    for (let i = 0; i < longest; i++) {
      for (const c of cats) if (c.items[i]) flat.push({ ...c.items[i], category: c.title });
    }
    if (flat.length === 0) return null;
    const pick = flat[this.recoIndex % flat.length];
    this.recoIndex += 1;
    return this.decorate(pick);
  }

  advice(opts = {}) {
    return analyze(this.view, { dlcs: this.settings.ownedDlcs, ...opts });
  }

  decorate(p) {
    const full = this.view.find((v) => v.id === p.id) || p;
    return {
      ...full,
      reason: p.reason,
      category: p.category,
      favorite: this.favorites.includes(full.songId),
      advice: patternAdvice(full, this.skills),
    };
  }

  getPattern(id) {
    const p = this.view.find((v) => v.id === id);
    return p ? this.decorate(p) : null;
  }

  searchPatterns(query, limit = 30) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    return this.view
      .filter((p) => p.name.toLowerCase().includes(q) || p.composer.toLowerCase().includes(q))
      .slice(0, limit)
      .map((p) => this.decorate(p));
  }

  toggleFavorite(songId) {
    const id = String(songId);
    const has = this.favorites.map(String).includes(id);
    this.favorites = has ? this.favorites.filter((f) => String(f) !== id) : [...this.favorites, songId];
    this.storage.write('favorites', this.favorites);
    return !has;
  }

  /**
   * 플레이 결과 기록 (자체 클라이언트). 항상 로컬에 저장하고, upload 면 V-Archive 에도 등록한다.
   * @returns {{ local: object, newBest: boolean, uploaded: object|null, uploadError: string|null }}
   */
  async recordPlay({ patternId, score, maxCombo, upload = false, token = null, memo = '' }) {
    const p = this.view.find((v) => v.id === patternId);
    if (!p) throw new Error('패턴을 찾을 수 없습니다');
    const s = Number(score);
    if (!(s >= 0 && s <= 100)) throw new Error('점수는 0~100 사이여야 합니다');
    const prev = this.recordMap.get(patternId) || null;
    const at = new Date().toISOString();

    const play = { id: patternId, songId: p.songId, name: p.name, button: p.button, diff: p.diff, level: p.level, score: s, maxCombo: !!maxCombo, at };
    if (memo) play.memo = String(memo).slice(0, 200);
    this.local.plays = [play, ...this.local.plays].slice(0, PLAYS_MAX);

    const oldBest = this.local.best.find((r) => r.id === patternId);
    const best = {
      id: patternId, songId: p.songId, name: p.name, button: p.button, diff: p.diff, level: p.level, floor: p.floor,
      score: Math.max(s, oldBest ? oldBest.score : 0),
      maxCombo: !!maxCombo || !!(oldBest && oldBest.maxCombo),
      djpower: null, maxDjpower: null, rating: null,
      updatedAt: at, source: 'local',
    };
    this.local.best = [...this.local.best.filter((r) => r.id !== patternId), best];
    this.storage.write('local', this.local);
    this._rebuildRecords();

    const newBest = !prev || s > prev.score || (!!maxCombo && !prev.maxCombo);
    let uploaded = null;
    let uploadError = null;
    if (upload) {
      try {
        const song = this.songs.find((x) => x.id === p.songId);
        uploaded = await this.client.submitScore(
          { userNo: this.settings.userNo, token },
          { name: song.name, dlc: song.dlc, composer: song.composer, button: p.button, pattern: p.diff, score: s, maxCombo }
        );
        const cur = this.local.best.find((r) => r.id === patternId);
        if (cur) {
          cur.uploaded = { score: s, maxCombo: !!maxCombo, at: new Date().toISOString() };
          this.storage.write('local', this.local);
        }
      } catch (e) {
        uploadError = e.message; // 로컬 저장은 이미 끝났으므로 실패만 알린다
      }
    }
    return { local: best, newBest, uploaded, uploadError, pattern: this.getPattern(patternId) };
  }

  /** 이전 이름 호환: V-Archive 등록 + 로컬 저장 */
  async submitScore({ patternId, score, maxCombo, token }) {
    const r = await this.recordPlay({ patternId, score, maxCombo, upload: true, token });
    if (r.uploadError) throw new Error(r.uploadError);
    return r.uploaded;
  }

  /** 결과 화면 OCR 텍스트 해석 */
  parseCapture(text, hintPatternId) {
    const r = parseResultText(text, { songs: this.songs, patterns: this.patterns }, { hintPatternId });
    const options = r.songId !== null
      ? this.view.filter((p) => p.songId === r.songId).map((p) => ({ id: p.id, button: p.button, diff: p.diff, level: p.level }))
      : [];
    return { ...r, options, rawText: String(text || '').slice(0, 2000), pattern: r.patternId ? this.getPattern(r.patternId) : null };
  }

  /**
   * V-Archive 로 보낼 만한 자체 기록: V-Archive 에 없거나, 점수가 더 높거나, MAX COMBO 가 새로 생긴 것
   * (이미 같은 값으로 올린 기록은 뺀다)
   */
  pendingUploads() {
    const va = new Map(this.records.map((r) => [r.id, r]));
    const out = [];
    for (const r of this.local.best) {
      const v = va.get(r.id);
      const better = !v || r.score > v.score || (r.maxCombo && !v.maxCombo);
      const sent = r.uploaded && r.uploaded.score >= r.score && (!r.maxCombo || r.uploaded.maxCombo);
      if (!better || sent) continue;
      const p = this.view.find((x) => x.id === r.id);
      if (!p) continue;
      out.push({ id: r.id, name: p.name, button: p.button, diff: p.diff, level: p.level, score: r.score, maxCombo: r.maxCombo, vaScore: v ? v.score : null, vaMaxCombo: v ? v.maxCombo : false });
    }
    return out.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  }

  /**
   * 자체 기록을 V-Archive 로 한꺼번에 보낸다 (순서대로, 사이에 잠깐 쉼)
   * @param {string[]|null} ids null 이면 보낼 만한 기록 전부
   */
  async uploadLocal({ ids = null, token, delayMs = 300, onProgress } = {}) {
    const pending = this.pendingUploads();
    const list = ids ? pending.filter((x) => ids.includes(x.id)) : pending;
    const results = [];
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      const p = this.view.find((v) => v.id === x.id);
      const song = this.songs.find((v) => v.id === p.songId);
      try {
        await this.client.submitScore(
          { userNo: this.settings.userNo, token },
          { name: song.name, dlc: song.dlc, composer: song.composer, button: p.button, pattern: p.diff, score: x.score, maxCombo: x.maxCombo }
        );
        const best = this.local.best.find((r) => r.id === x.id);
        if (best) best.uploaded = { score: x.score, maxCombo: x.maxCombo, at: new Date().toISOString() };
        results.push({ id: x.id, ok: true });
      } catch (e) {
        results.push({ id: x.id, ok: false, error: e.message });
        // 토큰이 틀리면 나머지도 다 실패하니 멈춘다
        if (e.status === 401 || e.status === 403) break;
      }
      if (onProgress) onProgress(i + 1, list.length);
      if (delayMs && i < list.length - 1) await new Promise((r) => setTimeout(r, delayMs));
    }
    this.storage.write('local', this.local);
    return { sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok), total: list.length };
  }

  plays(limit = 100) {
    return this.local.plays.slice(0, limit);
  }

  exportLocal() {
    return { app: 'ADVICEMAX', version: 1, exportedAt: new Date().toISOString(), ...this.local };
  }

  importLocal(data) {
    if (!data || !Array.isArray(data.best)) throw new Error('ADVICEMAX 기록 파일이 아닙니다');
    const byId = new Map(this.local.best.map((r) => [r.id, r]));
    for (const r of data.best) {
      if (!r || !r.id || !Number.isFinite(Number(r.score))) continue;
      const cur = byId.get(r.id);
      byId.set(r.id, cur ? { ...cur, score: Math.max(cur.score, Number(r.score)), maxCombo: cur.maxCombo || !!r.maxCombo } : { ...r, score: Number(r.score), source: 'local' });
    }
    const seen = new Set(this.local.plays.map((x) => `${x.id}|${x.at}`));
    const plays = [...this.local.plays, ...(data.plays || []).filter((x) => x && x.id && !seen.has(`${x.id}|${x.at}`))]
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, PLAYS_MAX);
    this.local = { best: [...byId.values()], plays };
    this.storage.write('local', this.local);
    this._rebuildRecords();
    return { best: this.local.best.length, plays: plays.length };
  }

  state() {
    return {
      settings: this.settings,
      meta: this.meta,
      counts: { songs: this.songs.length, patterns: this.patterns.length, records: this.recordMap.size, varchive: this.records.length, local: this.local.best.length, plays: this.local.plays.length },
      dlcs: listDlcs(this.songs),
      favorites: this.favorites,
      history: this.history.slice(0, 30).map((id) => this.getPattern(id)).filter(Boolean),
    };
  }
}

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

function mergeDeep(target, src) {
  for (const [k, v] of Object.entries(src || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      target[k] = mergeDeep({ ...target[k] }, v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

module.exports = { Engine, DEFAULT_SETTINGS };
