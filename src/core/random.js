'use strict';

const { BUTTONS, DIFFS } = require('./constants');
const { createRng, weightedSample } = require('./rng');

const DEFAULT_FILTER = Object.freeze({
  buttons: [4, 5, 6, 8],
  diffs: ['NM', 'HD', 'MX', 'SC'],
  levelMin: 1,
  levelMax: 15,
  dlcs: null, // null = 전체, 배열 = 보유 DLC 코드
  playState: 'all', // all | unplayed | played | notMaxCombo | notPerfect
  scoreBelow: null, // 이 점수 미만인 기록만 (미플레이 포함 여부는 playState 로)
  excludeRecent: 10, // 최근 뽑힌 곡 N개 제외
  onePerSong: true, // 같은 곡의 여러 패턴이 동시에 뽑히지 않게
  weighting: 'uniform', // uniform | lowScore | unplayedFirst
  count: 1,
  query: '',
});

function normalizeFilter(f = {}) {
  const out = { ...DEFAULT_FILTER, ...f };
  out.buttons = (out.buttons || []).map(Number).filter((b) => BUTTONS.includes(b));
  out.diffs = (out.diffs || []).filter((d) => DIFFS.includes(d));
  out.levelMin = Math.max(1, Number(out.levelMin) || 1);
  out.levelMax = Math.min(15, Number(out.levelMax) || 15);
  if (out.levelMin > out.levelMax) [out.levelMin, out.levelMax] = [out.levelMax, out.levelMin];
  out.count = Math.max(1, Math.min(50, Number(out.count) || 1));
  out.excludeRecent = Math.max(0, Number(out.excludeRecent) || 0);
  return out;
}

/** 필터를 통과하는 후보 (패턴에는 record 가 붙어 있어야 함: attachRecords) */
function filterCandidates(patterns, filter, history = []) {
  const f = normalizeFilter(filter);
  const dlcSet = Array.isArray(f.dlcs) ? new Set(f.dlcs) : null;
  const recent = new Set(history.slice(0, f.excludeRecent));
  const q = String(f.query || '').trim().toLowerCase();
  return patterns.filter((p) => {
    if (!f.buttons.includes(p.button)) return false;
    if (!f.diffs.includes(p.diff)) return false;
    if (p.level < f.levelMin || p.level > f.levelMax) return false;
    if (dlcSet && !dlcSet.has(p.dlcCode || p.dlc)) return false;
    if (recent.has(p.id)) return false;
    if (q && !p.name.toLowerCase().includes(q) && !p.composer.toLowerCase().includes(q)) return false;
    const rec = p.record;
    switch (f.playState) {
      case 'unplayed':
        if (rec) return false;
        break;
      case 'played':
        if (!rec) return false;
        break;
      case 'notMaxCombo':
        if (rec && rec.maxCombo) return false;
        break;
      case 'notPerfect':
        if (rec && rec.score >= 100) return false;
        break;
      default:
        break;
    }
    if (f.scoreBelow !== null && f.scoreBelow !== undefined && f.scoreBelow !== '') {
      if (rec && rec.score >= Number(f.scoreBelow)) return false;
    }
    return true;
  });
}

function weightFor(mode) {
  switch (mode) {
    case 'lowScore':
      // 점수가 낮을수록 잘 뽑힘 (미플레이는 중간 가중치)
      return (p) => (p.record ? 1 + Math.max(0, 100 - p.record.score) : 4);
    case 'unplayedFirst':
      return (p) => (p.record ? 1 : 6);
    default:
      return () => 1;
  }
}

/**
 * 랜덤 선곡
 * @returns {{ picks: object[], candidateCount: number }}
 */
function randomSelect(patterns, filter, { history = [], seed } = {}) {
  const f = normalizeFilter(filter);
  const rng = createRng(seed);
  let candidates = filterCandidates(patterns, f, history);
  const candidateCount = candidates.length;
  const weight = weightFor(f.weighting);
  let picks;
  if (f.onePerSong) {
    // 곡 단위로 먼저 뽑고, 그 곡의 후보 패턴 중 하나를 고른다 (패턴 수가 많은 곡이 유리하지 않게)
    const bySong = new Map();
    for (const p of candidates) {
      if (!bySong.has(p.songId)) bySong.set(p.songId, []);
      bySong.get(p.songId).push(p);
    }
    const groups = [...bySong.values()];
    const songWeight = (g) => Math.max(...g.map(weight));
    picks = weightedSample(groups, songWeight, f.count, rng).map(
      (g) => weightedSample(g, weight, 1, rng)[0]
    );
  } else {
    picks = weightedSample(candidates, weight, f.count, rng);
  }
  candidates = null;
  return { picks, candidateCount };
}

module.exports = { DEFAULT_FILTER, normalizeFilter, filterCandidates, randomSelect };
