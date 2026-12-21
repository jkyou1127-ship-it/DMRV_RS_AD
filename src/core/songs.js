'use strict';

const { DIFFS, parseButton, patternId } = require('./constants');

/**
 * 화면에 보일 DLC 이름. V-Archive 는 콜라보 곡을 전부 'COLLABORATION' 으로 주고,
 * PLI1~4 는 'PLI' 로 묶고, VL5 는 'V LIBERTY 4' 로 잘못 주므로 코드로 이름을 정한다.
 * V-Archive 에 기록을 올릴 때는 원래 값(dlc)을 그대로 쓴다.
 */
const DLC_NAMES = {
  R: 'RESPECT', RV: 'RESPECT V', P1: 'PORTABLE 1', P2: 'PORTABLE 2', P3: 'PORTABLE 3',
  T1: 'TECHNIKA 1', T2: 'TECHNIKA 2', T3: 'TECHNIKA 3', TQ: 'TECHNIKA T&Q', TR: 'TRILOGY',
  CE: 'CLAZZIQUAI EDITION', BS: 'BLACK SQUARE', ES: 'EMOTIONAL S.', CP: 'CLEAR PASS',
  VE: 'V EXTENSION', VE2: 'V EXTENSION 2', VE3: 'V EXTENSION 3', VE4: 'V EXTENSION 4', VE5: 'V EXTENSION 5',
  VL: 'V LIBERTY', VL2: 'V LIBERTY 2', VL3: 'V LIBERTY 3', VL4: 'V LIBERTY 4', VL5: 'V LIBERTY 5',
  VS1: 'V STAGE', PLI1: 'PLI 1', PLI2: 'PLI 2', PLI3: 'PLI 3', PLI4: 'PLI 4',
  ARC: 'Arcaea', BA: 'Blue Archive', CHU: 'CHUNITHM', CY: 'Cytus', DM: 'Deemo',
  DNF: 'Dungeon & Fighter', ESTI: 'ESTi', EZ2: 'EZ2ON', FAL: 'Falcom', GC: 'GROOVE COASTER',
  GF: "Girls' Frontline", GG: 'GUILTY GEAR', MAP: 'MapleStory', MD: 'Muse Dash', NXN: 'NEXON',
  OGK: 'O.N.G.E.K.I.', TEK: 'TEKKEN',
};

function dlcName(code, raw) {
  if (DLC_NAMES[code]) return DLC_NAMES[code];
  // 모르는 새 콜라보 DLC 는 'COLLABORATION' 대신 코드를 붙여 서로 구분되게 한다.
  if (raw && /^collab/i.test(raw) && code) return `${raw} ${code}`;
  return raw || code;
}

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
    song.dlcName = dlcName(song.dlcCode, String(s.dlc ?? ''));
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
          dlcName: song.dlcName,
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
    const cur = map.get(key) || { code: key, name: s.dlcName || s.dlc || key, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { normalizeSongs, listDlcs, dlcName, DLC_NAMES };
