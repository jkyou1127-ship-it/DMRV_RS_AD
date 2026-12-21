'use strict';

const { DIFFS, parseButton, patternId } = require('./constants');

/**
 * V-Archive songs.json (https://v-archive.net/db/songs.json) 을 패턴 단위 목록으로 편다.
 * 곡 항목: { title(곡 번호), name, composer, dlcCode, dlc, patterns: { "4B": { "NM": { level, floor, rating } } } }
 * 형식이 조금 달라도 동작하도록 방어적으로 읽는다.
 */
function normalizeSongs(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.songs) ? raw.songs : [];
  const songs = [];
  const patterns = [];
  for (const s of list) {
    if (!s || s.title === undefined || s.title === null) continue;
    const song = {
      id: s.title,
      name: String(s.name ?? ''),
      composer: String(s.composer ?? ''),
      dlcCode: String(s.dlcCode ?? ''),
      dlc: String(s.dlc ?? s.dlcCode ?? ''),
    };
    songs.push(song);
    const pats = s.patterns || {};
    for (const bKey of Object.keys(pats)) {
      const button = parseButton(bKey);
      if (!button) continue;
      const byDiff = pats[bKey] || {};
      for (const diff of DIFFS) {
        const p = byDiff[diff];
        if (!p) continue;
        const level = Number(p.level);
        if (!Number.isFinite(level) || level <= 0) continue;
        const floor = p.floor !== undefined && p.floor !== null && p.floor !== '' ? Number(p.floor) : null;
        patterns.push({
          id: patternId(song.id, button, diff),
          songId: song.id,
          name: song.name,
          composer: song.composer,
          dlcCode: song.dlcCode,
          dlc: song.dlc,
          button,
          diff,
          level,
          floor: Number.isFinite(floor) ? floor : null,
        });
      }
    }
  }
  return { songs, patterns };
}

/** DLC 목록 (코드, 이름, 곡 수) */
function listDlcs(songs) {
  const map = new Map();
  for (const s of songs) {
    const key = s.dlcCode || s.dlc;
    if (!key) continue;
    const cur = map.get(key) || { code: key, name: s.dlc || key, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { normalizeSongs, listDlcs };
