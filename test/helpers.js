'use strict';

// 테스트용 가짜 데이터. 곡 이름·점수는 모두 지어낸 값이고, 형식만 V-Archive 응답을 따른다.
const { createRng } = require('../src/core/rng');

function fakeSongsJson(n = 60) {
  const dlcs = [
    ['R', 'RESPECT'],
    ['P1', 'PORTABLE 1'],
    ['TR', 'TECHNIKA'],
  ];
  const out = [];
  for (let i = 1; i <= n; i++) {
    const [dlcCode, dlc] = dlcs[i % dlcs.length];
    const base = (i % 10) + 1;
    const patterns = {};
    for (const b of ['4B', '5B', '6B', '8B']) {
      patterns[b] = {
        NM: { level: base, floor: null, rating: null },
        HD: { level: Math.min(15, base + 2) },
        MX: { level: Math.min(15, base + 4) },
      };
      if (i % 3 === 0) patterns[b].SC = { level: Math.min(15, (i % 15) + 1), floor: 9.5 };
    }
    out.push({ title: i, name: `Song ${i}`, composer: `Composer ${i % 7}`, dlcCode, dlc, patterns });
  }
  return out;
}

/** 실력 Lv.8 정도의 사용자 기록 응답 (버튼 하나) */
function fakeButtonResponse(button, { skill = 8, seed = 1, songs = fakeSongsJson() } = {}) {
  const rng = createRng(seed);
  const records = [];
  for (const s of songs) {
    const pats = s.patterns[`${button}B`];
    for (const diff of ['NM', 'HD', 'MX', 'SC']) {
      const p = pats && pats[diff];
      if (!p || rng() < 0.35) continue;
      const level = p.level;
      const effective = diff === 'SC' ? level + 6 : level;
      if (effective > skill + 3) continue;
      const score = Math.max(70, Math.min(100, 100 - Math.max(0, effective - skill + 2) * 2.2 - rng() * 2));
      records.push({
        title: s.title,
        name: s.name,
        dlcCode: s.dlcCode,
        pattern: diff,
        level,
        floor: p.floor ?? null,
        score: score.toFixed(2),
        maxCombo: score > 98.5 ? 1 : 0,
        djpower: +(level * score / 100 * 2).toFixed(3),
        maxDjpower: level * 2,
        rating: null,
        updatedAt: '2026-12-10 12:00:00',
      });
    }
  }
  return { success: true, userNo: 123, nickname: 'tester', button, count: records.length, records };
}

function memoryStorage() {
  const data = {};
  return {
    data,
    read: (k) => (k in data ? JSON.parse(JSON.stringify(data[k])) : null),
    write: (k, v) => {
      data[k] = JSON.parse(JSON.stringify(v));
    },
  };
}

function fakeClient() {
  const songs = fakeSongsJson();
  const submitted = [];
  return {
    submitted,
    fetchSongs: async () => songs,
    fetchAllRecords: async () => {
      const { normalizeButtonRecords } = require('../src/core/records');
      const records = [4, 5, 6, 8].flatMap((b) => normalizeButtonRecords(fakeButtonResponse(b, { seed: b, songs }), b));
      return { records, errors: [], userNo: 123 };
    },
    submitScore: async (account, play) => {
      submitted.push({ account, play });
      return { success: true, update: true };
    },
  };
}

module.exports = { fakeSongsJson, fakeButtonResponse, memoryStorage, fakeClient };
