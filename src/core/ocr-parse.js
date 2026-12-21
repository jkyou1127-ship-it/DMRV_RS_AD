'use strict';

/**
 * 결과 화면 OCR 텍스트 → 곡 · 버튼 · 난이도 · 점수(정확도) · 맥스 콤보
 * OCR 결과는 흔들리므로 규칙을 느슨하게 잡고, 확실하지 않으면 confidence 를 'low' 로 돌려준다.
 */

const DIFF_WORDS = [
  ['MAXIMUM', 'MX'],
  ['NORMAL', 'NM'],
  ['HARD', 'HD'],
  ['SC', 'SC'],
];

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^0-9a-z\u3131-\u318e\uac00-\ud7a3\u3040-\u30ff\u4e00-\u9fff]/g, '');
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function similarity(a, b) {
  if (!a || !b) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

/** 정확도: 소수점 있는 0~100 % 값 중 판정 줄(MAX 100% 등)이 아닌 것 */
function parseRate(text) {
  const found = [];
  const re = /(\d{1,3})\s*[.,·]\s*(\d{1,4})\s*%/g;
  let m;
  while ((m = re.exec(text))) {
    const v = parseFloat(`${m[1]}.${m[2]}`);
    if (v >= 0 && v <= 100) found.push(Math.round(v * 100) / 100);
  }
  if (found.length === 0) return null;
  // 결과 화면에서 가장 크게 쓰이는 값이 정확도. 여러 개면 첫 값 (보통 위에 있음)
  return found[0];
}

function parseBreak(text) {
  const m = /BREAK\D{0,4}(\d{1,5})/i.exec(text);
  return m ? parseInt(m[1], 10) : null;
}

/** "6B MAXIMUM" 처럼 버튼과 난이도가 붙어 있는 줄이 가장 믿을 만하다 */
function parseMode(text) {
  // OCR 이 B 를 8 로 읽는 경우가 많다 ("6B" → "68")
  const m = /(?:^|[^0-9])([4568])\s*(?:B|8|BUTTONS?)\W{0,4}(NORMAL|HARD|MAXIMUM|SC)(?![A-Z])/i.exec(text);
  if (!m) return null;
  const map = { NORMAL: 'NM', HARD: 'HD', MAXIMUM: 'MX', SC: 'SC' };
  return { button: Number(m[1]), diff: map[m[2].toUpperCase()] };
}

function parseButton(text) {
  const m = /(?:^|[^0-9])([4568])\s*(?:B|BUTTONS?|BTN)(?![a-z])/i.exec(text);
  return m ? Number(m[1]) : null;
}

function parseDiff(text) {
  const up = text.toUpperCase();
  for (const [word, code] of DIFF_WORDS) {
    const re = code === 'SC' ? /(?:^|[^A-Z])SC(?:[^A-Z]|$)/ : new RegExp(`(?:^|[^A-Z])${word}(?:[^A-Z]|$)`);
    if (re.test(up)) return code;
  }
  return null;
}

/**
 * 곡 이름 후보 찾기. 줄 단위 유사도 + 본문 안에 곡 이름이 그대로 들어 있는지.
 * @returns {{song: object, sim: number}[]} 유사도 높은 순
 */
function matchSongs(text, songs, limit = 5) {
  const lines = text.split(/\r?\n/).map(normalize).filter((l) => l.length >= 1);
  const whole = normalize(text);
  const scored = [];
  for (const s of songs) {
    const n = normalize(s.name);
    if (!n) continue;
    let sim = 0;
    for (const l of lines) {
      sim = Math.max(sim, similarity(n, l));
      // 줄 안에 이름이 들어 있으면 (OCR 이 옆 글자를 붙여 읽은 경우). 줄에서 차지하는 비율만큼만 인정
      if (n.length >= 3 && l.includes(n)) sim = Math.max(sim, 0.6 + 0.3 * (n.length / l.length));
    }
    // 이름이 여러 줄로 나뉘어 읽힌 긴 곡명
    if (n.length >= 8 && whole.includes(n)) sim = Math.max(sim, 0.88);
    if (sim > 0.45) scored.push({ song: s, sim });
  }
  // "Song 2" 와 "Song 23" 처럼 짧은 이름이 긴 이름에 포함되면, 긴 쪽도 잘 맞을 때 짧은 쪽을 낮춘다
  for (const c of scored) {
    const cn = normalize(c.song.name);
    if (scored.some((d) => d !== c && d.sim >= c.sim - 0.05 && normalize(d.song.name).length > cn.length && normalize(d.song.name).includes(cn))) c.sim -= 0.15;
  }
  return scored.sort((a, b) => b.sim - a.sim || b.song.name.length - a.song.name.length).slice(0, limit);
}

/**
 * @param {string} text OCR 결과
 * @param {{songs: object[], patterns: object[]}} db 곡 DB (normalizeSongs 결과)
 * @param {{hintPatternId?: string}} opts 오버레이에 떠 있던 곡이 있으면 힌트로 쓴다
 */
function parseResultText(text, db, opts = {}) {
  const raw = String(text || '');
  const score = parseRate(raw);
  const breakCount = parseBreak(raw);
  const perfectPlay = /PERFECT\s*PLAY/i.test(raw);
  const maxCombo = perfectPlay || breakCount === 0 || (breakCount === null && /MAX\s*COMBO\s*!/i.test(raw));
  const mode = parseMode(raw);
  let button = mode ? mode.button : parseButton(raw);
  let diff = mode ? mode.diff : parseDiff(raw);

  let candidates = matchSongs(raw, db.songs);
  const hint = opts.hintPatternId ? db.patterns.find((p) => p.id === opts.hintPatternId) : null;
  if (hint) {
    const c = candidates.find((x) => x.song.id === hint.songId);
    if (c) c.sim = Math.min(1, c.sim + 0.15);
    else if (candidates.length === 0) candidates.push({ song: db.songs.find((s) => s.id === hint.songId), sim: 0.5 });
    candidates.sort((a, b) => b.sim - a.sim);
    if (button === null && candidates[0] && candidates[0].song.id === hint.songId) button = hint.button;
    if (diff === null && candidates[0] && candidates[0].song.id === hint.songId) diff = hint.diff;
  }

  const best = candidates[0] || null;
  const second = candidates[1] || null;
  let pattern = null;
  if (best && button && diff) pattern = db.patterns.find((p) => p.songId === best.song.id && p.button === button && p.diff === diff) || null;

  const clearWinner = best && (best.sim >= 0.97 || !second || best.sim - second.sim >= 0.1);
  const confidence = pattern && score !== null && best.sim >= 0.8 && clearWinner ? 'high' : 'low';

  return {
    patternId: pattern ? pattern.id : null,
    songId: best ? best.song.id : null,
    name: best ? best.song.name : null,
    button,
    diff,
    score,
    maxCombo,
    breakCount,
    confidence,
    candidates: candidates.map((c) => ({ songId: c.song.id, name: c.song.name, sim: Math.round(c.sim * 100) / 100 })),
  };
}

module.exports = { parseResultText, matchSongs, parseRate, parseBreak, parseMode, parseButton, parseDiff, normalize, similarity };
