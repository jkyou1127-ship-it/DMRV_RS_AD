'use strict';

const { skillMap, skillFor, topCutoff, round } = require('./analysis');
const { createRng } = require('./rng');

const CATEGORIES = {
  growth: { title: '성과 올리기', desc: '점수 올리면 DJ POWER가 많이 오르는 곡' },
  challenge: { title: '한 단계 도전', desc: '한 레벨 위, 안 쳐 본 곡' },
  fill: { title: '안정권 미플레이', desc: '칠 만한데 안 쳐 본 곡' },
  maxcombo: { title: 'MAX COMBO 노리기', desc: '점수는 되는데 맥콤이 없는 곡' },
  perfect: { title: '퍼펙트 직전', desc: '99.5% 이상' },
};

/** 같은 점수대에서 순서를 섞어 매번 같은 목록만 나오지 않게 */
function jitter(rng, amount) {
  return (rng() - 0.5) * amount;
}

/**
 * @param {object[]} patterns attachRecords 결과 (record 포함)
 * @param {object} opts { buttons, dlcs, limit, seed, exclude }
 */
function recommend(patterns, opts = {}) {
  const buttons = opts.buttons && opts.buttons.length ? opts.buttons.map(Number) : [4, 5, 6, 8];
  const dlcSet = Array.isArray(opts.dlcs) ? new Set(opts.dlcs) : null;
  const limit = opts.limit || 8;
  const rng = createRng(opts.seed);
  const exclude = new Set(opts.exclude || []);

  const pool = patterns.filter(
    (p) => buttons.includes(p.button) && (!dlcSet || dlcSet.has(p.dlcCode || p.dlc)) && !exclude.has(p.id)
  );
  const records = pool.filter((p) => p.record).map((p) => ({ ...p.record, level: p.record.level ?? p.level }));
  const skills = skillMap(records);

  // 버튼별 TOP50 컷
  const cutoffs = {};
  for (const b of buttons) cutoffs[b] = topCutoff(records.filter((r) => r.button === b), 50);

  const out = { growth: [], challenge: [], fill: [], maxcombo: [], perfect: [] };

  for (const p of pool) {
    const sk = skillFor(skills, p.button, p.diff);
    const rec = p.record;
    if (!sk || sk.comfort === null) continue; // 해당 버튼/척도 기록이 없으면 추천 근거가 없다
    const { comfort, limit: lim } = sk;

    if (rec) {
      // 성과 올리기
      if (p.level >= comfort - 1 && p.level <= lim && rec.score < 99.8) {
        let gain;
        let reason;
        if (Number.isFinite(rec.djpower) && Number.isFinite(rec.maxDjpower) && rec.maxDjpower > 0) {
          const gap = Math.max(0, rec.maxDjpower - rec.djpower);
          const expected = rec.djpower + gap * 0.4; // 현실적인 향상치 추정
          const cut = cutoffs[p.button] ? cutoffs[p.button].cutoff : 0;
          gain = rec.djpower >= cut ? expected - rec.djpower : Math.max(0, expected - cut);
          reason = rec.djpower >= cut
            ? `TOP50 안, 최대 +${round(gap, 2)}`
            : `TOP50 컷 ${round(cut, 2)} 넘길 수 있음`;
        } else {
          gain = ((100 - rec.score) * p.level) / 10;
          reason = `올릴 여지 ${round(100 - rec.score, 2)}%`;
        }
        // 안정권에서 멀어질수록 실제로 점수를 올릴 가능성이 낮다
        const over = p.level - (comfort + 1);
        if (over > 0) gain *= 0.6 ** over;
        if (gain > 0) out.growth.push({ ...p, reason, score: gain + jitter(rng, 0.05) });
      }
      // 맥스 콤보
      if (!rec.maxCombo && rec.score >= 97 && p.level <= lim) {
        out.maxcombo.push({ ...p, reason: '맥콤 없음', score: rec.score + p.level + jitter(rng, 1) });
      }
      // 퍼펙트 직전
      if (rec.score >= 99.5 && rec.score < 100) {
        out.perfect.push({ ...p, reason: `퍼펙트까지 ${round(100 - rec.score, 2)}%`, score: rec.score + jitter(rng, 0.2) });
      }
    } else {
      if (p.level > comfort && p.level <= lim + 1) {
        out.challenge.push({ ...p, reason: `안정권 ${comfort} → ${p.level}`, score: -Math.abs(p.level - (comfort + 1)) + jitter(rng, 1.5) });
      } else if (p.level <= comfort && p.level >= comfort - 3) {
        out.fill.push({ ...p, reason: '안 쳐 본 곡', score: p.level + jitter(rng, 1.5) });
      }
    }
  }

  const result = [];
  for (const key of Object.keys(CATEGORIES)) {
    const items = out[key].sort((a, b) => b.score - a.score).slice(0, limit);
    result.push({ key, ...CATEGORIES[key], items });
  }
  return { categories: result, skills };
}

module.exports = { recommend, CATEGORIES };
