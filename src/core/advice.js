'use strict';

const { skillMap, skillFor, topCutoff, round } = require('./analysis');
const { BUTTONS, scaleOf } = require('./constants');

/**
 * 전체 기록 기반 어드바이스 (아웃게임)
 * @param {object[]} patterns attachRecords 결과
 * @param {object} opts { buttons, dlcs, now }
 * @returns {{ tips: object[], skills: object, summary: object }}
 */
function analyze(patterns, opts = {}) {
  const buttons = opts.buttons && opts.buttons.length ? opts.buttons.map(Number) : BUTTONS;
  const dlcSet = Array.isArray(opts.dlcs) ? new Set(opts.dlcs) : null;
  const now = opts.now ? new Date(opts.now) : new Date();
  const pool = patterns.filter((p) => buttons.includes(p.button) && (!dlcSet || dlcSet.has(p.dlcCode || p.dlc)));
  const records = pool.filter((p) => p.record).map((p) => ({ ...p.record, level: p.record.level ?? p.level, name: p.name }));
  const skills = skillMap(records);
  const tips = [];

  if (records.length === 0) {
    tips.push({
      level: 'info',
      title: 'V-Archive 기록이 없습니다',
      detail: '설정에서 V-Archive 닉네임을 넣고 기록을 불러오면 실력 분석과 맞춤 추천을 받을 수 있습니다.',
    });
    return { tips, skills, summary: { played: 0, total: pool.length } };
  }

  // 1) 버튼별 실력 요약
  for (const b of buttons) {
    for (const scale of ['NORMAL', 'SC']) {
      const sk = skills[`${b}:${scale}`];
      if (!sk || sk.comfort === null) continue;
      const label = `${b}B ${scale === 'SC' ? 'SC' : 'NM~MX'}`;
      tips.push({
        level: 'info',
        title: `${label}: 안정권 Lv.${sk.comfort} / 도전 상한 Lv.${sk.limit}`,
        detail: `기록 ${sk.played}개 기준. Lv.${sk.comfort}~${sk.limit + 1} 구간이 실력이 가장 빨리 느는 구간입니다.`,
        action: { type: 'random', filter: { buttons: [b], diffs: scale === 'SC' ? ['SC'] : ['NM', 'HD', 'MX'], levelMin: sk.comfort, levelMax: sk.limit + 1 } },
      });

      // 2) 약한 레벨 찾기: 이웃 레벨 평균보다 1%p 이상 낮은 레벨
      const st = sk.stats.filter((s) => s.count >= 3);
      for (let i = 0; i < st.length; i++) {
        const cur = st[i];
        const neighbors = [st[i - 1], st[i + 1]].filter(Boolean);
        if (neighbors.length === 0 || cur.level > sk.limit) continue;
        const higher = neighbors.filter((n) => n.level > cur.level);
        const expect = neighbors.reduce((s, n) => s + n.avg, 0) / neighbors.length;
        const weakVsHigher = higher.some((n) => n.avg - cur.avg >= 0.5);
        if (expect - cur.avg >= 1 || weakVsHigher) {
          tips.push({
            level: 'warn',
            title: `${label} Lv.${cur.level} 이 상대적으로 약합니다`,
            detail: `Lv.${cur.level} 평균 ${cur.avg}% (주변 레벨 평균 ${round(expect, 2)}%). 특정 패턴 유형(롱노트, 트릴, 사이드 등)이 약점일 수 있으니 이 레벨의 낮은 기록부터 다시 쳐 보세요.`,
            action: { type: 'random', filter: { buttons: [b], diffs: scale === 'SC' ? ['SC'] : ['NM', 'HD', 'MX'], levelMin: cur.level, levelMax: cur.level, playState: 'played', weighting: 'lowScore' } },
          });
        }
      }

      // 3) 콤보 안정성
      const comfortStat = sk.stats.find((s) => s.level === sk.comfort);
      if (comfortStat && comfortStat.count >= 3 && comfortStat.maxComboRate < 0.3) {
        tips.push({
          level: 'warn',
          title: `${label} 안정권(Lv.${sk.comfort})의 맥스 콤보 비율이 ${Math.round(comfortStat.maxComboRate * 100)}% 입니다`,
          detail: '점수는 나오는데 콤보가 끊기는 편입니다. 배속을 0.25~0.5 낮추거나, 끊기는 구간을 프리스타일로 연습해 보세요.',
          action: { type: 'random', filter: { buttons: [b], levelMin: sk.comfort, levelMax: sk.comfort, playState: 'notMaxCombo', diffs: scale === 'SC' ? ['SC'] : ['NM', 'HD', 'MX'] } },
        });
      }
    }
  }

  // 4) 97~99% 정체 구간 -> 판정 싱크 점검
  const plateau = records.filter((r) => r.score >= 97 && r.score < 99);
  if (records.length >= 20 && plateau.length / records.length >= 0.45) {
    tips.push({
      level: 'tip',
      title: `기록의 ${Math.round((plateau.length / records.length) * 100)}% 가 97~99% 구간에 몰려 있습니다`,
      detail: '정확도 정체 구간입니다. 게임 설정의 판정 싱크(오프셋)를 다시 맞추고, 쉬운 곡에서 MAX 100% 비율을 확인해 보세요.',
    });
  }

  // 5) 너무 쉬운 곡 위주인지
  const lowShare = records.filter((r) => {
    const sk = skillFor(skills, r.button, r.diff);
    return sk && sk.comfort !== null && r.level <= sk.comfort - 3;
  }).length;
  if (records.length >= 30 && lowShare / records.length > 0.6) {
    tips.push({
      level: 'tip',
      title: '쉬운 패턴 위주로 플레이하고 있습니다',
      detail: '기록의 대부분이 안정권보다 3레벨 이상 낮습니다. 추천 탭의 "한 단계 도전" 을 섞어 보세요.',
    });
  }

  // 6) 버튼 편중
  const perButton = buttons.map((b) => ({ b, n: records.filter((r) => r.button === b).length }));
  const maxN = Math.max(...perButton.map((x) => x.n));
  for (const x of perButton) {
    if (maxN >= 30 && x.n < maxN * 0.15) {
      tips.push({
        level: 'tip',
        title: `${x.b}B 기록이 적습니다 (${x.n}개)`,
        detail: `${x.b}B 는 손 배치 감각이 달라서 가끔 섞어 주면 다른 버튼 실력에도 도움이 됩니다.`,
        action: { type: 'random', filter: { buttons: [x.b], levelMin: 1, levelMax: 8, playState: 'unplayed' } },
      });
    }
  }

  // 7) DJ POWER TOP50 컷
  for (const b of buttons) {
    const recs = records.filter((r) => r.button === b);
    const cut = topCutoff(recs, 50);
    if (cut.size >= 50) {
      const near = recs.filter((r) => Number.isFinite(r.djpower) && Number.isFinite(r.maxDjpower) && r.djpower < cut.cutoff && r.maxDjpower > cut.cutoff).length;
      tips.push({
        level: 'info',
        title: `${b}B TOP50 합계 ${cut.sum} · 컷 ${round(cut.cutoff, 2)}`,
        detail: `TOP50 밖이지만 점수를 올리면 컷을 넘을 수 있는 기록이 ${near}개 있습니다. 추천 탭의 "성과 올리기" 를 확인하세요.`,
      });
    }
  }

  // 8) 최근 활동
  const dated = records.map((r) => (r.updatedAt ? new Date(r.updatedAt) : null)).filter((d) => d && !Number.isNaN(d.getTime()));
  if (dated.length) {
    const recent = dated.filter((d) => now - d <= 14 * 86400000).length;
    tips.push({
      level: 'info',
      title: `최근 2주간 갱신한 기록 ${recent}개`,
      detail: recent === 0 ? '최근 갱신이 없습니다. 감을 되찾을 땐 안정권보다 1~2레벨 낮은 곡으로 워밍업하세요.' : '꾸준히 갱신 중입니다.',
    });
  }

  const unplayed = pool.filter((p) => !p.record).length;
  return {
    tips,
    skills,
    summary: {
      played: records.length,
      total: pool.length,
      unplayed,
      maxCombo: records.filter((r) => r.maxCombo).length,
      perfect: records.filter((r) => r.score >= 100).length,
      avg: round(records.reduce((s, r) => s + r.score, 0) / records.length, 2),
    },
  };
}

/**
 * 한 패턴에 대한 짧은 조언 (인게임 오버레이용)
 */
function patternAdvice(pattern, skills) {
  const rec = pattern.record;
  const sk = skillFor(skills || {}, pattern.button, pattern.diff);
  const lines = [];
  let target = null;

  if (!sk || sk.comfort === null) {
    lines.push('이 버튼/난이도의 기록이 없어 실력 비교는 생략합니다.');
  } else {
    const diff = pattern.level - sk.comfort;
    if (diff >= 2 && rec && rec.score >= 97) lines.push(`안정권보다 ${diff}레벨 높지만 이미 잘 치는 패턴 · 강점 곡`);
    else if (diff >= 2) lines.push(`안정권(Lv.${sk.comfort})보다 ${diff}레벨 높음 · 클리어와 패턴 파악이 우선`);
    else if (diff === 1) lines.push(`안정권 +1 · 실력이 가장 잘 느는 난이도`);
    else if (diff >= -1) lines.push('안정권 · 정확도와 콤보를 노려볼 만함');
    else lines.push('쉬운 패턴 · 판정 감 잡기 / 퍼펙트 노리기');
    if (pattern.level > sk.limit + 1 && !(rec && rec.score >= 97)) lines.push('도전 상한을 넘는 패턴 · 배속을 조금 낮춰 보세요');
  }

  if (rec) {
    if (rec.score >= 100) {
      lines.push('이미 퍼펙트! 다른 곡도 쳐 보세요');
    } else {
      const steps = [90, 95, 97, 98, 99, 99.5, 100];
      target = steps.find((s) => s > rec.score) ?? 100;
      lines.push(`현재 ${rec.score}%${rec.maxCombo ? ' · MAX COMBO' : ''} → 목표 ${target}%`);
      if (!rec.maxCombo && rec.score >= 97) lines.push('점수는 충분 · 이번엔 맥스 콤보를 노려보세요');
    }
  } else {
    lines.push('첫 플레이 · 일단 끝까지 살아남기');
  }
  return { lines, target, scale: scaleOf(pattern.diff) };
}

module.exports = { analyze, patternAdvice };
