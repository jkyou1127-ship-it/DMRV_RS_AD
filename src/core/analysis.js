'use strict';

const { scaleOf } = require('./constants');

/** 레벨별 통계 */
function levelStats(records) {
  const by = new Map();
  for (const r of records) {
    if (!Number.isFinite(r.level)) continue;
    const s = by.get(r.level) || { level: r.level, count: 0, sum: 0, maxCombo: 0, perfect: 0, over99: 0, under95: 0, min: 101 };
    s.count += 1;
    s.sum += r.score;
    if (r.maxCombo) s.maxCombo += 1;
    if (r.score >= 100) s.perfect += 1;
    if (r.score >= 99) s.over99 += 1;
    if (r.score < 95) s.under95 += 1;
    s.min = Math.min(s.min, r.score);
    by.set(r.level, s);
  }
  return [...by.values()]
    .map((s) => ({
      level: s.level,
      count: s.count,
      avg: round(s.sum / s.count, 2),
      min: round(s.min, 2),
      maxComboRate: round(s.maxCombo / s.count, 3),
      perfect: s.perfect,
      over99: s.over99,
      under95: s.under95,
    }))
    .sort((a, b) => a.level - b.level);
}

function round(n, d) {
  const k = 10 ** d;
  return Math.round(n * k) / k;
}

/**
 * 실력 추정 (버튼 · 척도별)
 *  comfort: 평균 97% 이상을 꾸준히 내는 가장 높은 레벨
 *  limit:   평균 90% 이상을 내는 가장 높은 레벨 (도전 상한)
 */
function estimateSkill(records) {
  const stats = levelStats(records);
  if (stats.length === 0) return { comfort: null, limit: null, stats, played: 0 };
  const enough = (s) => s.count >= 2 || stats.length <= 2;
  let comfort = null;
  let limit = null;
  for (const s of stats) {
    if (enough(s) && s.avg >= 97) comfort = s.level;
    if (s.avg >= 90) limit = s.level;
  }
  const minLevel = stats[0].level;
  if (comfort === null) comfort = Math.max(1, (limit ?? minLevel) - 1);
  if (limit === null) limit = comfort;
  if (limit < comfort) limit = comfort;
  return { comfort, limit, stats, played: records.length };
}

/** 버튼 × 척도(NORMAL/SC) 별 실력 */
function skillMap(records) {
  const groups = new Map();
  for (const r of records) {
    const key = `${r.button}:${scaleOf(r.diff)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = {};
  for (const [key, recs] of groups) out[key] = estimateSkill(recs);
  return out;
}

function skillFor(skills, button, diff) {
  return skills[`${button}:${scaleOf(diff)}`] || null;
}

/** DJ POWER 상위 N 컷 (V-Archive 의 TOP50 기준과 비슷하게) */
function topCutoff(records, n = 50) {
  const powers = records.map((r) => r.djpower).filter((v) => Number.isFinite(v)).sort((a, b) => b - a);
  if (powers.length < n) return { cutoff: 0, sum: round(powers.reduce((a, b) => a + b, 0), 3), size: powers.length };
  return { cutoff: powers[n - 1], sum: round(powers.slice(0, n).reduce((a, b) => a + b, 0), 3), size: n };
}

module.exports = { levelStats, estimateSkill, skillMap, skillFor, topCutoff, round };
