'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeSongs, listDlcs } = require('../src/core/songs');
const { normalizeButtonRecords, indexRecords, attachRecords } = require('../src/core/records');
const { randomSelect, filterCandidates } = require('../src/core/random');
const { recommend } = require('../src/core/recommend');
const { analyze, patternAdvice } = require('../src/core/advice');
const { estimateSkill, skillMap } = require('../src/core/analysis');
const { createClient } = require('../src/core/varchive');
const { Engine } = require('../src/core/engine');
const { fakeSongsJson, fakeButtonResponse, memoryStorage, fakeClient } = require('./helpers');

function setup() {
  const raw = fakeSongsJson();
  const { songs, patterns } = normalizeSongs(raw);
  const records = [4, 5, 6, 8].flatMap((b) => normalizeButtonRecords(fakeButtonResponse(b, { seed: b, songs: raw }), b));
  const view = attachRecords(patterns, indexRecords(records));
  return { raw, songs, patterns, records, view };
}

test('songs.json 을 패턴 목록으로 편다', () => {
  const { songs, patterns } = setup();
  assert.equal(songs.length, 60);
  // 60곡 × 4버튼 × 3난이도 + SC(20곡 × 4버튼)
  assert.equal(patterns.length, 60 * 4 * 3 + 20 * 4);
  const p = patterns.find((x) => x.id === '3:4:SC');
  assert.equal(p.diff, 'SC');
  assert.equal(p.floor, 9.5);
  assert.equal(listDlcs(songs).length, 3);
});

test('잘못된 항목은 건너뛴다', () => {
  const { patterns } = normalizeSongs([null, { name: 'x' }, { title: 9, name: 'ok', patterns: { '7B': { NM: { level: 3 } }, '4B': { NM: { level: 0 }, HD: { level: '5' } } } }]);
  assert.deepEqual(patterns.map((p) => p.id), ['9:4:HD']);
});

test('기록 응답을 정규화한다 (문자열 점수, 0/1 맥콤)', () => {
  const recs = normalizeButtonRecords({ button: 4, records: [{ title: 1, pattern: 'mx', score: '98.55', maxCombo: 1, level: '9' }, { title: 2, pattern: 'XX', score: 1 }] });
  assert.equal(recs.length, 1);
  assert.deepEqual([recs[0].id, recs[0].score, recs[0].maxCombo, recs[0].level], ['1:4:MX', 98.55, true, 9]);
});

test('랜덤 선곡: 필터를 지키고 같은 곡을 두 번 뽑지 않는다', () => {
  const { view } = setup();
  const filter = { buttons: [5], diffs: ['HD', 'MX'], levelMin: 6, levelMax: 9, count: 10, excludeRecent: 0 };
  const { picks, candidateCount } = randomSelect(view, filter, { seed: 42 });
  assert.ok(candidateCount > 10);
  assert.equal(picks.length, 10);
  for (const p of picks) {
    assert.equal(p.button, 5);
    assert.ok(['HD', 'MX'].includes(p.diff));
    assert.ok(p.level >= 6 && p.level <= 9);
  }
  assert.equal(new Set(picks.map((p) => p.songId)).size, 10);
});

test('랜덤 선곡: 시드가 같으면 결과가 같다', () => {
  const { view } = setup();
  const a = randomSelect(view, { count: 3 }, { seed: 7 }).picks.map((p) => p.id);
  const b = randomSelect(view, { count: 3 }, { seed: 7 }).picks.map((p) => p.id);
  assert.deepEqual(a, b);
});

test('랜덤 선곡: 플레이 상태 · DLC · 최근 제외', () => {
  const { view } = setup();
  const unplayed = filterCandidates(view, { playState: 'unplayed', excludeRecent: 0 });
  assert.ok(unplayed.length > 0 && unplayed.every((p) => !p.record));
  const nmc = filterCandidates(view, { playState: 'notMaxCombo', excludeRecent: 0 });
  assert.ok(nmc.every((p) => !p.record || !p.record.maxCombo));
  const dlc = filterCandidates(view, { dlcs: ['TR'], excludeRecent: 0 });
  assert.ok(dlc.length > 0 && dlc.every((p) => p.dlcCode === 'TR'));
  const all = filterCandidates(view, { excludeRecent: 0 });
  const recentIds = all.slice(0, 5).map((p) => p.id);
  const without = filterCandidates(view, { excludeRecent: 5 }, recentIds);
  assert.equal(without.length, all.length - 5);
  const below = filterCandidates(view, { scoreBelow: 95, playState: 'played', excludeRecent: 0 });
  assert.ok(below.every((p) => p.record.score < 95));
});

test('필터 결과가 없으면 빈 목록', () => {
  const { view } = setup();
  const { picks, candidateCount } = randomSelect(view, { buttons: [4], levelMin: 15, levelMax: 15, diffs: ['NM'] });
  assert.equal(candidateCount, 0);
  assert.deepEqual(picks, []);
});

test('실력 추정', () => {
  const recs = [];
  for (const [lv, sc] of [[5, 99.5], [5, 99], [6, 98.5], [6, 97.5], [7, 96], [7, 95], [8, 91], [9, 85]]) recs.push({ level: lv, score: sc, maxCombo: false });
  const sk = estimateSkill(recs);
  assert.equal(sk.comfort, 6);
  assert.equal(sk.limit, 8);
  assert.equal(estimateSkill([]).comfort, null);
});

test('추천: 카테고리마다 근거를 지킨다', () => {
  const { view, records } = setup();
  const skills = skillMap(records);
  const { categories } = recommend(view, { seed: 1 });
  const by = Object.fromEntries(categories.map((c) => [c.key, c.items]));
  assert.ok(by.growth.length > 0, 'growth');
  assert.ok(by.challenge.length > 0, 'challenge');
  for (const p of by.challenge) {
    assert.equal(p.record, null);
    const sk = skills[`${p.button}:${p.diff === 'SC' ? 'SC' : 'NORMAL'}`];
    assert.ok(p.level > sk.comfort && p.level <= sk.limit + 1);
  }
  for (const p of by.maxcombo) assert.ok(p.record.score >= 97 && !p.record.maxCombo);
  for (const p of by.perfect) assert.ok(p.record.score >= 99.5 && p.record.score < 100);
  for (const c of categories) for (const p of c.items) assert.ok(p.reason);
});

test('기록이 없으면 추천도 비고, 어드바이스는 동기화를 안내한다', () => {
  const { patterns } = setup();
  const view = attachRecords(patterns, new Map());
  assert.ok(recommend(view).categories.every((c) => c.items.length === 0));
  const a = analyze(view);
  assert.equal(a.summary.played, 0);
  assert.match(a.tips[0].title, /기록이 없습니다/);
});

test('어드바이스: 실력 요약과 약점 레벨', () => {
  const { patterns } = setup();
  // Lv.7 만 유독 낮은 기록
  const recs = [];
  const pool = patterns.filter((p) => p.button === 4 && p.diff !== 'SC' && p.level >= 5 && p.level <= 9);
  for (const p of pool) {
    const score = p.level === 7 ? 93 : 99 - (p.level - 5) * 0.6;
    recs.push({ id: p.id, songId: p.songId, button: 4, diff: p.diff, level: p.level, score, maxCombo: false, updatedAt: '2026-12-20' });
  }
  const view = attachRecords(patterns, indexRecords(recs));
  const res = analyze(view, { buttons: [4], now: '2026-12-21' });
  assert.equal(res.skills['4:NORMAL'].practice.levelMin, res.skills['4:NORMAL'].comfort);
  const weak = res.tips.find((t) => /Lv\.7 이 상대적으로 약합니다/.test(t.title));
  assert.ok(weak, JSON.stringify(res.tips.map((t) => t.title)));
  assert.equal(weak.action.filter.levelMin, 7);
  assert.ok(!res.tips.some((t) => /2주 넘게/.test(t.title)));
  assert.ok(analyze(view, { buttons: [4], now: '2027-02-01' }).tips.some((t) => /2주 넘게/.test(t.title)));
});

test('패턴 어드바이스 (오버레이용)', () => {
  const skills = { '4:NORMAL': { comfort: 8, limit: 10 } };
  const a = patternAdvice({ button: 4, diff: 'MX', level: 11, record: { score: 96.2, maxCombo: false } }, skills);
  assert.equal(a.target, 97);
  assert.ok(a.lines.some((l) => l.includes('3레벨 높음')));
  const b = patternAdvice({ button: 4, diff: 'NM', level: 8, record: null }, skills);
  assert.ok(b.lines.some((l) => l.includes('첫 플레이')));
  const c = patternAdvice({ button: 4, diff: 'NM', level: 8, record: { score: 100, maxCombo: true } }, skills);
  assert.equal(c.target, null);
});

test('V-Archive 클라이언트: URL · 헤더 · 오류 처리', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/button/6')) return { ok: true, status: 200, json: async () => ({ success: false, message: 'no' }) };
    if (url.includes('/score')) return { ok: false, status: 401, json: async () => ({ success: false, errorCode: 21, message: '토큰 오류' }) };
    return { ok: true, status: 200, json: async () => fakeButtonResponse(4) };
  };
  const c = createClient({ fetchImpl });
  const r = await c.fetchAllRecords('닉 네임', [4, 6]);
  assert.equal(calls[0].url, 'https://v-archive.net/api/v2/archive/%EB%8B%89%20%EB%84%A4%EC%9E%84/button/4');
  assert.ok(r.records.length > 0);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].button, 6);
  assert.equal(r.userNo, 123);

  await assert.rejects(
    c.submitScore({ userNo: 5, token: 'tok' }, { name: 'A', dlc: 'R', composer: 'B', button: 4, pattern: 'SC', score: 99.1, maxCombo: true }),
    (e) => e.status === 401 && e.code === 21
  );
  const post = calls.at(-1);
  assert.equal(post.url, 'https://v-archive.net/client/open/5/score');
  assert.equal(post.init.method, 'POST');
  assert.equal(post.init.headers.Authorization, 'tok');
  assert.deepEqual(JSON.parse(post.init.body), { name: 'A', dlc: 'R', composer: 'B', button: 4, pattern: 'SC', score: 99.1, maxCombo: 1 });
  await assert.rejects(c.submitScore({ userNo: 5, token: 't' }, { score: 101 }), /0~100/);
  await assert.rejects(c.submitScore({}, { score: 50 }), /계정 정보/);
});

test('엔진: 동기화 → 랜덤 → 추천 → 기록 등록 → 재시작 후 복원', async () => {
  const storage = memoryStorage();
  const client = fakeClient();
  const e = new Engine({ client, storage });
  e.load();
  await e.syncSongs();
  e.saveSettings({ nickname: 'tester' });
  const sync = await e.syncRecords();
  assert.ok(sync.records > 0);
  assert.equal(e.settings.userNo, '123');

  const r = e.random({ count: 2 }, { seed: 3 });
  assert.equal(r.picks.length, 2);
  assert.ok(r.picks[0].advice.lines.length > 0);
  assert.deepEqual(e.history.slice(0, 2), r.picks.map((p) => p.id));

  const reco = e.nextRecommendation();
  assert.ok(reco && reco.category);
  assert.ok(e.recommend().length === 5);

  // 보유 DLC 설정이 랜덤에 반영
  e.saveSettings({ ownedDlcs: ['R'] });
  assert.ok(e.random({ count: 5, excludeRecent: 0 }).picks.every((p) => p.dlcCode === 'R'));
  e.saveSettings({ ownedDlcs: null });
  assert.equal(e.settings.ownedDlcs, null);

  const target = e.view.find((p) => !p.record);
  await e.submitScore({ patternId: target.id, score: 97.5, maxCombo: true, token: 'tok' });
  assert.equal(client.submitted[0].play.pattern, target.diff);
  assert.equal(e.getPattern(target.id).record.score, 97.5);

  assert.equal(e.toggleFavorite(target.songId), true);

  const e2 = new Engine({ client, storage });
  e2.load();
  assert.equal(e2.getPattern(target.id).record.score, 97.5);
  assert.equal(e2.settings.nickname, 'tester');
  assert.ok(e2.favorites.includes(target.songId));
  assert.equal(e2.state().counts.songs, 60);
});

test('자체 클라이언트: V-Archive 없이 기록 저장 → 추천/어드바이스에 반영 → 재시작 복원', async () => {
  const storage = memoryStorage();
  const client = fakeClient();
  const e = new Engine({ client, storage });
  e.load();
  await e.syncSongs(); // 닉네임/토큰 없이 곡 DB 만
  assert.equal(e.state().counts.records, 0);

  const pats = e.view.filter((p) => p.button === 4 && p.diff !== 'SC' && p.level <= 7).slice(0, 12);
  for (const p of pats) {
    const r = await e.recordPlay({ patternId: p.id, score: 99 - p.level * 0.3, maxCombo: p.level < 4 });
    assert.equal(r.newBest, true);
    assert.equal(r.uploaded, null);
  }
  assert.equal(client.submitted.length, 0, 'upload 를 켜지 않으면 V-Archive 에 보내지 않는다');

  // 낮은 점수를 다시 넣어도 최고 기록은 유지, 로그는 쌓인다
  const r2 = await e.recordPlay({ patternId: pats[0].id, score: 50, maxCombo: false });
  assert.equal(r2.newBest, false);
  assert.ok(e.getPattern(pats[0].id).record.score > 90);
  assert.equal(e.plays().length, pats.length + 1);
  assert.equal(e.plays()[0].score, 50);
  assert.equal(e.getPattern(pats[0].id).record.source, 'local');

  assert.ok(e.advice({ buttons: [4] }).summary.played >= 12);
  await assert.rejects(e.recordPlay({ patternId: pats[0].id, score: 120 }), /0~100/);

  const e2 = new Engine({ client, storage });
  e2.load();
  assert.equal(e2.state().counts.local, pats.length);
  assert.equal(e2.state().counts.plays, pats.length + 1);
});

test('자체 기록과 V-Archive 기록 합치기 · 업로드 실패해도 로컬은 저장', async () => {
  const storage = memoryStorage();
  const client = fakeClient();
  const e = new Engine({ client, storage });
  e.load();
  await e.syncSongs();
  e.saveSettings({ nickname: 'tester' });
  await e.syncRecords();
  const played = e.view.find((p) => p.record && p.record.score < 95 && !p.record.maxCombo);
  const before = played.record.score;
  // 더 낮은 점수 + 맥콤: 점수는 V-Archive 값 유지, MC 는 반영, DJ POWER 유지
  await e.recordPlay({ patternId: played.id, score: before - 1, maxCombo: true });
  const merged = e.getPattern(played.id).record;
  assert.equal(merged.score, before);
  assert.equal(merged.maxCombo, true);
  assert.ok(Number.isFinite(merged.djpower));

  client.submitScore = async () => { throw new Error('토큰 오류'); };
  const r = await e.recordPlay({ patternId: played.id, score: 99.9, maxCombo: true, upload: true, token: 'x' });
  assert.equal(r.uploadError, '토큰 오류');
  assert.equal(e.getPattern(played.id).record.score, 99.9);

  // 내보내기 → 새 엔진에 가져오기 (중복 로그는 한 번만)
  const dump = e.exportLocal();
  const e3 = new Engine({ client: fakeClient(), storage: memoryStorage() });
  e3.load();
  await e3.syncSongs();
  assert.deepEqual(e3.importLocal(dump), { best: 1, plays: 2 });
  assert.deepEqual(e3.importLocal(dump), { best: 1, plays: 2 });
  assert.equal(e3.getPattern(played.id).record.score, 99.9);
  assert.throws(() => e3.importLocal({ foo: 1 }), /기록 파일이 아닙니다/);
});

const { parseResultText, parseRate, parseButton, parseDiff } = require('../src/core/ocr-parse');

test('결과 화면 OCR 해석', () => {
  const { songs, patterns } = normalizeSongs([
    { title: 0, name: '비상 ~Stay With Me~', composer: 'Mycin.T', dlcCode: 'R', dlc: 'RESPECT', patterns: { '4B': { NM: { level: 4 }, SC: { level: 5 } }, '6B': { HD: { level: 10 } } } },
    { title: 8, name: 'BlackCat', composer: 'Bexter', dlcCode: 'R', dlc: 'RESPECT', patterns: { '5B': { SC: { level: 7 } } } },
    { title: 9, name: 'Black Swan', composer: 'x', dlcCode: 'R', dlc: 'RESPECT', patterns: { '5B': { SC: { level: 9 } } } },
  ]);
  const db = { songs, patterns };
  const text = 'RESULT\nBlackCat\nBexter\n5B  SC  Lv.7\n99.37 %\nMAX 100% 812\nMAX 90% 12\nBREAK 0\nMAX COMBO 1024\nSCORE 312,456';
  const r = parseResultText(text, db);
  assert.equal(r.patternId, '8:5:SC');
  assert.equal(r.score, 99.37);
  assert.equal(r.maxCombo, true);
  assert.equal(r.confidence, 'high');

  // 한글 곡명 · BREAK 있음 · OCR 잡음
  const r2 = parseResultText('비상 ~Stay With Me~\nMycin.T\n4B NORMAL\n96,52%\nBREAK 3', db);
  assert.equal(r2.patternId, '0:4:NM');
  assert.equal(r2.score, 96.52);
  assert.equal(r2.maxCombo, false);

  // 곡명이 흐릿하면 low, 힌트(오버레이에 띄운 곡)로 보정
  const blurry = 'Blak Ca\n5B SC\n98.10%\nBREAK 1';
  assert.equal(parseResultText(blurry, db).confidence, 'low');
  const r3 = parseResultText(blurry, db, { hintPatternId: '8:5:SC' });
  assert.equal(r3.patternId, '8:5:SC');

  // 버튼/난이도 못 읽으면 패턴 없음 → low
  const r4 = parseResultText('BlackCat\n99.00%', db);
  assert.equal(r4.patternId, null);
  assert.equal(r4.confidence, 'low');
  assert.equal(r4.songId, 8);

  // 화면에 다른 버튼 글자가 섞여도 "6B MAXIMUM" 줄을 우선
  const noisy = parseResultText('버튼 48 5B 6B 88\n  BlackCat\nBexter\n5B SC\n99.37%\nBREAK 0', db);
  assert.equal(noisy.patternId, '8:5:SC');
  assert.equal(noisy.confidence, 'high');
  const sub = parseResultText('xx Black Swan\n5B SC\n90.00%', db);
  assert.equal(sub.name, 'Black Swan');

  assert.equal(parseResultText('BlackCat\n58 SC\n97.00%', db).patternId, '8:5:SC');
  assert.equal(parseRate('MAX 100% 500\nMAX 90% 3\n 97.05%'), 97.05);
  assert.equal(parseButton('8 BUTTONS'), 8);
  assert.equal(parseButton('SCORE 4567'), null);
  assert.equal(parseDiff('MAX 100%\nMAXIMUM'), 'MX');
  assert.equal(parseDiff('SCORE 1234'), null);
});

test('엔진: 캡처 해석은 저장 후보 패턴을 함께 준다', async () => {
  const e = new Engine({ client: fakeClient(), storage: memoryStorage() });
  e.load();
  await e.syncSongs();
  const r = e.parseCapture('메뉴 Song 12\n4B HARD\n97.50%\nBREAK 2');
  assert.equal(r.confidence, 'high');
  assert.equal(r.patternId, '12:4:HD');
  assert.equal(r.pattern.name, 'Song 12');
  assert.ok(r.options.length >= 12);
  assert.equal(e.settings.hotkeys.capture, 'Insert');
});

test('자체 기록 → V-Archive 한꺼번에 보내기', async () => {
  const client = fakeClient();
  const e = new Engine({ client, storage: memoryStorage() });
  e.load();
  await e.syncSongs();
  e.saveSettings({ nickname: 'tester', userNo: '123' });
  await e.syncRecords();
  const va = e.view.find((p) => p.record && p.record.score < 95);
  const fresh = e.view.filter((p) => !p.record).slice(0, 2);
  await e.recordPlay({ patternId: va.id, score: va.record.score - 2 }); // V-Archive 가 더 높음 → 안 보냄
  await e.recordPlay({ patternId: fresh[0].id, score: 91.5, maxCombo: true });
  await e.recordPlay({ patternId: fresh[1].id, score: 88 });
  const pend = e.pendingUploads();
  assert.deepEqual(pend.map((x) => x.id).sort(), fresh.map((p) => p.id).sort());

  const r = await e.uploadLocal({ ids: [fresh[0].id], token: 't', delayMs: 0 });
  assert.deepEqual([r.sent, r.total], [1, 1]);
  assert.equal(client.submitted.at(-1).play.score, 91.5);
  assert.deepEqual(e.pendingUploads().map((x) => x.id), [fresh[1].id]);

  // 토큰 오류면 멈춘다
  await e.recordPlay({ patternId: e.view.filter((p) => !p.record)[0].id, score: 70 });
  client.submitScore = async () => { const err = new Error('토큰 오류'); err.status = 401; throw err; };
  const r2 = await e.uploadLocal({ token: 'bad', delayMs: 0 });
  assert.equal(r2.sent, 0);
  assert.equal(r2.failed.length, 1);
  assert.equal(r2.total, 2);
});
