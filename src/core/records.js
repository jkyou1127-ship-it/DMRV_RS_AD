'use strict';

const { parseButton, patternId, DIFFS } = require('./constants');

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace('%', ''));
  return Number.isFinite(n) ? n : null;
}

function bool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v > 0;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true';
  return false;
}

/**
 * V-Archive 버튼별 기록 응답을 정규화한다.
 * GET https://v-archive.net/api/v2/archive/{닉네임}/button/{버튼}
 *  -> { success, userNo, nickname, button, count, records: [ { title, name, dlcCode, pattern, level, floor,
 *       maxRating, score, maxCombo, rating, djpower, maxDjpower, updatedAt } ] }
 */
function normalizeButtonRecords(resp, fallbackButton) {
  const button = parseButton(resp && resp.button) || parseButton(fallbackButton);
  const rows = (resp && (resp.records || resp.floors)) || [];
  const out = [];
  for (const r of rows) {
    if (!r) continue;
    const diff = String(r.pattern || '').toUpperCase();
    if (!DIFFS.includes(diff)) continue;
    const score = num(r.score);
    if (score === null) continue;
    const b = parseButton(r.button) || button;
    if (!b) continue;
    out.push({
      id: patternId(r.title, b, diff),
      songId: r.title,
      name: r.name ? String(r.name) : '',
      button: b,
      diff,
      level: num(r.level),
      floor: num(r.floor),
      score,
      maxCombo: bool(r.maxCombo),
      djpower: num(r.djpower),
      maxDjpower: num(r.maxDjpower),
      rating: num(r.rating),
      updatedAt: r.updatedAt ? String(r.updatedAt) : null,
    });
  }
  return out;
}

/** 기록 목록 -> Map(패턴 id -> 기록) */
function indexRecords(records) {
  const map = new Map();
  for (const r of records || []) {
    const prev = map.get(r.id);
    if (!prev || r.score > prev.score) map.set(r.id, r);
  }
  return map;
}

/** V-Archive 기록과 자체 기록 합치기: 점수는 높은 쪽, MAX COMBO 는 OR, DJ POWER 는 V-Archive 값 유지 */
function mergeRecords(primary, extra) {
  const map = indexRecords(primary);
  for (const r of extra || []) {
    const cur = map.get(r.id);
    if (!cur) {
      map.set(r.id, r);
      continue;
    }
    const merged = { ...cur, maxCombo: cur.maxCombo || !!r.maxCombo };
    if (r.score > cur.score) {
      merged.score = r.score;
      merged.updatedAt = r.updatedAt || cur.updatedAt;
      merged.source = 'local';
    }
    map.set(r.id, merged);
  }
  return map;
}

function isPerfect(rec) {
  return !!rec && rec.score >= 100;
}

/** 곡 패턴에 사용자의 기록을 붙인다 */
function attachRecords(patterns, recordMap) {
  return patterns.map((p) => {
    const rec = recordMap.get(p.id) || null;
    return rec ? { ...p, record: rec } : { ...p, record: null };
  });
}

module.exports = { normalizeButtonRecords, indexRecords, mergeRecords, attachRecords, isPerfect, num };
