'use strict';

/** 시드 고정이 가능한 난수 (테스트 재현용). mulberry32 */
function createRng(seed) {
  if (seed === undefined || seed === null) return Math.random;
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 가중치 기반 비복원 추출 */
function weightedSample(items, weightOf, count, rng = Math.random) {
  const pool = items.map((item) => ({ item, w: Math.max(0, Number(weightOf(item)) || 0) }));
  const out = [];
  while (out.length < count && pool.length > 0) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let idx;
    if (total <= 0) {
      idx = Math.floor(rng() * pool.length);
    } else {
      let r = rng() * total;
      idx = pool.findIndex((p) => (r -= p.w) < 0);
      if (idx < 0) idx = pool.length - 1;
    }
    out.push(pool[idx].item);
    pool.splice(idx, 1);
  }
  return out;
}

module.exports = { createRng, weightedSample };
