/* 데스크톱 앱 (아웃게임) */
(function () {
  'use strict';
  const { h, patternRow, resultPanel, toast, guard, fmtDate, scoreForm } = window.UI;
  const api = window.api;
  const $ = (id) => document.getElementById(id);

  let state = null;
  let filter = null;
  const recoButtons = new Set([4, 5, 6, 8]);
  const adviceButtons = new Set([4, 5, 6, 8]);

  // ---------- 탭 ----------
  document.querySelectorAll('.nav').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.nav').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${b.dataset.tab}`));
      if (b.dataset.tab === 'recommend') loadReco();
      if (b.dataset.tab === 'advice') loadAdvice();
      if (b.dataset.tab === 'plays') {
        loadPlays();
        loadPending();
      }
    })
  );

  function toggleGroup(container, values, selected, onChange, label = (v) => v) {
    container.replaceChildren(
      ...values.map((v) => {
        const btn = h('button', { class: selected.has(v) ? 'on' : '', dataset: { v } }, label(v));
        btn.addEventListener('click', () => {
          if (selected.has(v)) {
            if (selected.size > 1) selected.delete(v);
          } else selected.add(v);
          btn.classList.toggle('on', selected.has(v));
          onChange();
        });
        return btn;
      })
    );
  }

  // 줄을 누르면 오버레이에 띄운다
  const toOverlay = (p) => guard(() => api.showInOverlay(p.id), `${p.name} 오버레이에 띄움`);

  function emptyBox(msg) {
    return h('div', { class: 'empty' }, msg);
  }

  // ---------- 랜덤 ----------
  function readFilter() {
    return {
      ...filter,
      levelMin: Number($('f-lmin').value) || 1,
      levelMax: Number($('f-lmax').value) || 15,
      playState: $('f-play').value,
      scoreBelow: $('f-below').value === '' ? null : Number($('f-below').value),
      weighting: $('f-weight').value,
      count: Number($('f-count').value) || 1,
      excludeRecent: Number($('f-recent').value) || 0,
      onePerSong: $('f-onesong').checked,
      query: $('f-query').value,
    };
  }

  function renderFilter() {
    const btnSet = new Set(filter.buttons);
    const diffSet = new Set(filter.diffs);
    const sync = () => {
      filter.buttons = [...btnSet].sort();
      filter.diffs = ['NM', 'HD', 'MX', 'SC'].filter((d) => diffSet.has(d));
      onFilterChange();
    };
    toggleGroup($('f-buttons'), [4, 5, 6, 8], btnSet, sync, (v) => `${v}B`);
    toggleGroup($('f-diffs'), ['NM', 'HD', 'MX', 'SC'], diffSet, sync);
    $('f-lmin').value = filter.levelMin;
    $('f-lmax').value = filter.levelMax;
    $('f-play').value = filter.playState;
    $('f-below').value = filter.scoreBelow ?? '';
    $('f-weight').value = filter.weighting;
    $('f-count').value = filter.count;
    $('f-recent').value = filter.excludeRecent;
    $('f-onesong').checked = filter.onePerSong;
    $('f-query').value = filter.query || '';
    $('f-lquick').replaceChildren(
      ...[[1, 5], [6, 9], [10, 12], [13, 15], [1, 15]].map(([a, b]) =>
        h('button', { class: 'btn', onclick: () => { $('f-lmin').value = a; $('f-lmax').value = b; onFilterChange(); } }, a === b ? `${a}` : `${a}-${b}`)
      )
    );
  }

  let saveTimer = null;
  async function updateCount() {
    const n = await guard(() => api.countCandidates(readFilter()));
    if (n !== undefined) $('cand-count').textContent = `${n}개 중에서`;
  }
  async function onFilterChange() {
    filter = readFilter();
    await updateCount();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.saveSettings({ filter }), 400);
  }
  ['f-lmin', 'f-lmax', 'f-play', 'f-below', 'f-weight', 'f-count', 'f-recent', 'f-onesong', 'f-query'].forEach((id) =>
    $(id).addEventListener('input', onFilterChange)
  );

  $('btn-random').addEventListener('click', () => guard(() => api.random(readFilter())));

  function renderPicks(res) {
    const box = $('random-result');
    if (!res.picks.length) {
      box.replaceChildren(emptyBox(state && state.counts.songs === 0 ? '곡 목록이 없습니다. OPTION에서 곡 DB 갱신을 눌러 주세요.' : '조건에 맞는 곡이 없습니다.'));
      return;
    }
    const acts = (p) => h('div', { class: 'acts' },
      h('button', { class: 'btn small primary', onclick: () => toOverlay(p) }, '오버레이에 띄우기'),
      h('button', { class: 'btn small', onclick: () => guard(() => api.toggleFavorite(p.songId)).then((on) => on !== undefined && toast(on ? '즐겨찾기에 넣었습니다' : '즐겨찾기에서 뺐습니다')) }, '즐겨찾기'));
    const [first, ...rest] = res.picks;
    box.replaceChildren(resultPanel(first, { extra: acts(first) }));
    if (rest.length) box.append(h('div', { class: 'list' }, rest.map((p) => patternRow(p, { onclick: toOverlay }))));
  }

  function renderHistory() {
    const box = $('history');
    const list = (state && state.history) || [];
    box.replaceChildren(...(list.length ? list.slice(0, 15).map((p) => patternRow(p, { onclick: toOverlay, note: '' })) : [emptyBox('-')]));
  }

  // ---------- 추천 ----------
  async function loadReco() {
    const box = $('reco');
    const cats = await guard(() => api.recommend({ buttons: [...recoButtons] }));
    if (!cats) return;
    if (cats.every((c) => c.items.length === 0)) {
      box.replaceChildren(emptyBox(state && state.counts.records ? '추천할 곡이 없습니다.' : '기록이 있어야 추천할 수 있습니다. V-Archive 기록을 불러오거나 INPUT에서 점수를 넣어 주세요.'));
      return;
    }
    box.replaceChildren(
      ...cats.filter((c) => c.items.length).map((c) =>
        h('div', { class: 'reco-cat' },
          h('div', { class: 'sect' }, c.title, h('span', null, c.desc)),
          h('div', { class: 'list' }, c.items.map((p) => patternRow(p, { onclick: toOverlay })))
        )
      )
    );
  }
  $('btn-reco').addEventListener('click', loadReco);

  // ---------- 어드바이스 ----------
  async function loadAdvice() {
    const res = await guard(() => api.advice({ buttons: [...adviceButtons] }));
    if (!res) return;
    const s = res.summary;
    const stat = (v, label) => h('div', null, h('b', null, v ?? '-'), h('span', null, label));
    $('advice-summary').replaceChildren(
      stat(`${s.played}/${s.total}`, 'PLAYED'),
      stat(s.avg !== undefined ? `${s.avg}%` : '-', 'AVERAGE'),
      stat(s.maxCombo ?? '-', 'MAX COMBO'),
      stat(s.perfect ?? '-', 'PERFECT')
    );
    const cell = (b, scale) => {
      const sk = res.skills[`${b}:${scale}`];
      if (!sk || sk.comfort === null) return h('div', { class: 'sk none' }, '-');
      return h('button', { class: 'sk', title: `기록 ${sk.played}개`, onclick: () => applyAction({ type: 'random', filter: sk.practice }) }, h('b', null, sk.comfort), h('span', null, `/ ${sk.limit}`));
    };
    const btns = [...adviceButtons].sort();
    $('advice-skill').replaceChildren(
      h('div'), ...btns.map((b) => h('div', { class: 'skh' }, `${b}B`)),
      h('div', { class: 'skh' }, 'NM-MX'), ...btns.map((b) => cell(b, 'NORMAL')),
      h('div', { class: 'skh' }, 'SC'), ...btns.map((b) => cell(b, 'SC'))
    );
    $('advice-skill').style.gridTemplateColumns = `70px repeat(${btns.length}, 90px)`;
    $('advice-tips').replaceChildren(
      ...res.tips.map((t) =>
        h('div', { class: `tipline ${t.level}` },
          h('i'),
          h('div', null, h('div', { class: 't' }, t.title), h('div', { class: 'd' }, t.detail)),
          t.action ? h('button', { class: 'link', onclick: () => applyAction(t.action) }, '이 조건으로 뽑기') : h('span')
        )
      )
    );
    const tables = [];
    for (const [key, sk] of Object.entries(res.skills).sort()) {
      if (!sk.stats.length) continue;
      const [b, scale] = key.split(':');
      tables.push(
        h('div', null,
          h('div', { class: 'lvhead' }, `${b}B ${scale === 'SC' ? 'SC' : 'NM-MX'}`, h('span', null, `안정권 ${sk.comfort}  상한 ${sk.limit}`)),
          h('table', { class: 'lvtable' },
            h('tr', null, h('th', null, 'LV'), h('th', null, 'PLAY'), h('th', null, 'AVG'), h('th', null, ''), h('th', null, 'MC'), h('th', null, 'PF')),
            sk.stats.map((r) =>
              h('tr', { class: r.level === sk.comfort ? 'comfort' : r.level === sk.limit ? 'limit' : '' },
                h('td', null, r.level),
                h('td', null, r.count),
                h('td', null, r.avg.toFixed(2)),
                h('td', null, h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(0, (r.avg - 80) * 5)}%` }))),
                h('td', null, `${Math.round(r.maxComboRate * 100)}%`),
                h('td', null, r.perfect)
              )
            )
          )
        )
      );
    }
    $('advice-levels').replaceChildren(...(tables.length ? tables : [emptyBox('기록이 없습니다')]));
  }
  $('btn-advice').addEventListener('click', loadAdvice);

  function applyAction(action) {
    if (action.type !== 'random') return;
    filter = { ...filter, playState: 'all', weighting: 'uniform', diffs: ['NM', 'HD', 'MX', 'SC'], scoreBelow: null, query: '', ...action.filter };
    renderFilter();
    onFilterChange();
    document.querySelector('.nav[data-tab=random]').click();
    guard(() => api.random(filter));
  }

  // ---------- 검색 ----------
  let searchTimer = null;
  $('s-query').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 200);
  });
  async function runSearch() {
    const q = $('s-query').value;
    const list = await guard(() => api.search(q));
    if (!list) return;
    const box = $('search-result');
    if (!q.trim()) return box.replaceChildren();
    box.replaceChildren(
      ...(list.length
        ? list.map((p) => {
            return patternRow(p, { note: '', extra: scoreForm(p, () => runSearch(), { upload: state && state.settings.uploadByDefault }) });
          })
        : [emptyBox('검색 결과가 없습니다')])
    );
  }

  // ---------- 자체 기록 ----------
  async function loadPlays() {
    const plays = await guard(() => api.plays(300));
    if (!plays || !state) return;
    const c = state.counts;
    const stat = (v, label) => h('div', null, h('b', null, v), h('span', null, label));
    $('plays-summary').replaceChildren(stat(c.plays, 'PLAYS'), stat(c.local, 'ADVICEMAX'), stat(c.varchive, 'V-ARCHIVE'), stat(c.records, 'TOTAL'));
    const D = window.UI.DIFF_NAME;
    $('plays-table').replaceChildren(
      h('tr', null, h('th', null, 'SONG'), h('th', null, 'PATTERN'), h('th', null, 'RATE'), h('th', null, 'MC'), h('th', null, 'DATE')),
      ...(plays.length
        ? plays.map((x) => h('tr', null, h('td', null, x.name), h('td', null, `${x.button}B ${D[x.diff]} ${x.level}`), h('td', null, x.score.toFixed(2)), h('td', null, x.maxCombo ? 'O' : ''), h('td', null, fmtDate(x.at))))
        : [h('tr', null, h('td', { colspan: 5, class: 'muted' }, '아직 없습니다. 결과 화면에서 Insert를 누르거나 INPUT에서 넣어 주세요.'))])
    );
  }
  // ---------- V-Archive 로 보내기 ----------
  async function loadPending() {
    const list = await guard(() => api.pendingUploads());
    if (!list) return;
    $('up-info').textContent = list.length ? `${list.length}개` : '';
    $('btn-up-sel').disabled = $('btn-up-all').disabled = list.length === 0;
    $('up-list').replaceChildren(
      ...(list.length
        ? list.map((x) => {
            const cb = h('input', { type: 'checkbox', checked: true, dataset: { id: x.id } });
            const note = x.vaScore === null ? 'V-Archive에 없음' : `V-Archive ${x.vaScore.toFixed(2)}%${x.vaMaxCombo ? ' MC' : ''}`;
            return patternRow({ ...x, composer: '', dlc: '', record: { score: x.score, maxCombo: x.maxCombo } }, { note, extra: h('label', { class: 'check' }, cb) });
          })
        : [emptyBox('보낼 기록이 없습니다. V-Archive보다 높은 기록만 여기 나옵니다.')])
    );
  }
  async function upload(ids) {
    $('btn-up-sel').disabled = $('btn-up-all').disabled = true;
    const r = await guard(() => api.uploadLocal(ids));
    if (r) toast(r.failed.length ? `${r.sent}개 보냄, ${r.failed.length}개 실패: ${r.failed[0].error}` : `${r.sent}개를 V-Archive에 보냈습니다`, r.failed.length ? 'err' : 'ok');
    loadPending();
  }
  $('btn-up-all').addEventListener('click', () => upload(null));
  $('btn-up-sel').addEventListener('click', () => {
    const ids = [...document.querySelectorAll('#up-list input:checked')].map((i) => i.dataset.id);
    if (!ids.length) return toast('보낼 기록을 골라 주세요', 'err');
    upload(ids);
  });
  api.on('upload-progress', ({ done, total }) => ($('up-info').textContent = `보내는 중 ${done}/${total}`));

  $('btn-export').addEventListener('click', () => guard(() => api.exportLocal(), (f) => (f ? `저장했습니다: ${f}` : '취소했습니다')));
  $('btn-import').addEventListener('click', async () => {
    const r = await guard(() => api.importLocal(), (x) => (x ? `가져왔습니다 (패턴 ${x.best}개, 로그 ${x.plays}개)` : '취소했습니다'));
    if (r) loadPlays();
  });

  // ---------- 설정 ----------
  function setIfIdle(id, value) {
    const el = $(id);
    if (document.activeElement !== el) el.value = value;
  }
  $('set-nick').addEventListener('change', () => {
    const nickname = $('set-nick').value.trim();
    if (nickname !== (state.settings.nickname || '')) guard(() => api.saveSettings({ nickname }));
  });

  function renderSettings() {
    const s = state.settings;
    // 입력 중인 칸은 덮어쓰지 않는다.
    setIfIdle('set-nick', s.nickname || '');
    setIfIdle('set-userno', s.userNo || '');
    $('sync-info').textContent = `곡 DB: ${state.counts.songs}곡 / ${state.counts.patterns}패턴 (갱신 ${fmtDate(state.meta.songsUpdatedAt)}) · 기록: ${state.counts.records}개 (갱신 ${fmtDate(state.meta.recordsUpdatedAt)})` +
      (state.meta.recordErrors && state.meta.recordErrors.length ? ` · 실패: ${state.meta.recordErrors.map((e) => `${e.button}B`).join(', ')}` : '');
    $('token-info').textContent = state.hasToken ? `토큰 저장됨${state.tokenEncrypted ? ' (암호화)' : ' (OS 암호화 불가 · 평문 저장)'}` : '토큰 없음';

    const owned = s.ownedDlcs;
    $('dlc-all').checked = owned === null;
    $('dlc-list').replaceChildren(
      ...state.dlcs.map((d) =>
        h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: owned === null || owned.includes(d.code), disabled: owned === null, dataset: { code: d.code }, onchange: saveDlcs }),
          `${d.name} (${d.count})`)
      )
    );
    if (!state.dlcs.length) $('dlc-list').append(h('span', { class: 'muted small' }, '곡 DB를 먼저 불러오세요'));

    $('set-opacity').value = s.overlay.opacity;
    $('set-click').checked = s.overlay.clickThrough;
    $('set-adv').checked = s.overlay.showAdvice;
    $('set-autosync').checked = s.autoSyncOnStart;
    $('set-autoupdate').checked = s.autoUpdate !== false;
    $('set-upload').checked = !!s.uploadByDefault;
    $('set-cap-auto').checked = !!(s.capture && s.capture.autoSave);

    const names = { capture: '결과 화면 기록', toggleOverlay: '오버레이 표시/숨김', random: '랜덤 선곡', recommend: '다음 추천', clickThrough: '클릭 통과 전환' };
    $('hotkeys').replaceChildren(
      ...Object.entries(names).flatMap(([k, label]) => [h('span', null, label), h('input', { type: 'text', value: s.hotkeys[k] || '', dataset: { hk: k } })])
    );
    $('hk-random').textContent = s.hotkeys.random ? `게임 중 ${s.hotkeys.random.replace('CommandOrControl', 'Ctrl')}` : '';
  }

  function renderThemes() {
    const s = state.settings;
    const opts = Object.entries(window.Themes.BUILTIN).map(([id, t]) => h('option', { value: id }, t.name));
    if (s.customTheme) opts.push(h('option', { value: 'custom' }, `${s.customTheme.name} (불러온 테마)`));
    $('set-theme').replaceChildren(...opts);
    $('set-theme').value = s.theme === 'custom' && !s.customTheme ? 'respect' : s.theme || 'respect';
    window.Themes.apply(s);
  }
  $('set-theme').addEventListener('change', () => guard(() => api.saveSettings({ theme: $('set-theme').value })));
  $('btn-theme-import').addEventListener('click', () => $('theme-file').click());
  $('theme-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    await guard(async () => {
      const theme = window.Themes.sanitize(JSON.parse(await f.text()));
      await api.saveSettings({ theme: 'custom', customTheme: theme });
      return theme;
    }, (t) => `테마 "${t.name}" 적용`);
  });
  $('btn-theme-export').addEventListener('click', () => {
    const t = window.Themes.resolve(state.settings);
    const blob = new Blob([JSON.stringify({ name: t.name, vars: t.vars }, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'advicemax-theme.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  function saveDlcs() {
    const all = $('dlc-all').checked;
    const codes = [...document.querySelectorAll('#dlc-list input:checked')].map((i) => i.dataset.code);
    guard(() => api.saveSettings({ ownedDlcs: all ? null : codes }));
  }
  $('dlc-all').addEventListener('change', saveDlcs);

  $('btn-sync-records').addEventListener('click', async (e) => {
    e.target.disabled = true;
    await guard(() => api.syncRecords($('set-nick').value), (r) => `기록 ${r.records}개를 불러왔습니다` + (r.errors.length ? ` (${r.errors.length}개 버튼 실패)` : ''));
    e.target.disabled = false;
  });
  $('btn-sync-songs').addEventListener('click', async (e) => {
    e.target.disabled = true;
    await guard(() => api.syncSongs(), (r) => `곡 ${r.songs}개 / 패턴 ${r.patterns}개`);
    e.target.disabled = false;
  });
  $('btn-open-va').addEventListener('click', () => guard(() => api.openVArchive($('set-nick').value)));
  $('btn-save-account').addEventListener('click', async () => {
    await guard(() => api.saveSettings({ userNo: $('set-userno').value.trim() }));
    if ($('set-token').value) await guard(() => api.setToken($('set-token').value), '계정 정보를 저장했습니다');
    $('set-token').value = '';
    refresh();
  });
  $('btn-clear-token').addEventListener('click', async () => {
    await guard(() => api.setToken(''), '토큰을 삭제했습니다');
    refresh();
  });
  const saveOverlay = () =>
    guard(() => api.saveSettings({ overlay: { opacity: Number($('set-opacity').value), clickThrough: $('set-click').checked, showAdvice: $('set-adv').checked } }));
  ['set-opacity', 'set-click', 'set-adv'].forEach((id) => $(id).addEventListener('change', saveOverlay));
  $('set-cap-auto').addEventListener('change', () => guard(() => api.saveSettings({ capture: { autoSave: $('set-cap-auto').checked } })));
  $('btn-capture-test').addEventListener('click', () => guard(() => api.capture()));
  $('set-upload').addEventListener('change', () => guard(() => api.saveSettings({ uploadByDefault: $('set-upload').checked })));
  $('set-autosync').addEventListener('change', () => guard(() => api.saveSettings({ autoSyncOnStart: $('set-autosync').checked })));
  $('btn-save-hk').addEventListener('click', async () => {
    const hotkeys = {};
    document.querySelectorAll('[data-hk]').forEach((i) => (hotkeys[i.dataset.hk] = i.value.trim()));
    const r = await guard(() => api.saveSettings({ hotkeys }));
    if (r) toast(r.failedHotkeys.length ? `등록 실패: ${r.failedHotkeys.join(', ')}` : '단축키를 저장했습니다', r.failedHotkeys.length ? 'err' : 'ok');
  });

  // ---------- 업데이트 ----------
  function renderUpdate(u) {
    if (!u) return;
    $('up-ver').textContent = `v${u.version}`;
    const text = {
      idle: '', dev: '개발 실행 중이라 확인하지 않습니다', checking: '확인 중...', latest: '최신 버전',
      downloading: `v${u.next || ''} 받는 중 ${u.percent ?? 0}%`, ready: `v${u.next} 준비됨`, error: `확인 실패: ${u.message || ''}`,
    }[u.state] || '';
    $('up-state').textContent = text;
    $('btn-up-install').hidden = u.state !== 'ready';
  }
  api.on('update', (u) => {
    renderUpdate(u);
    if (u.state === 'ready') toast(`새 버전 v${u.next}을 받았습니다. OPTION에서 재시작하면 설치됩니다`, 'ok');
  });
  $('btn-up-check').addEventListener('click', () => guard(() => api.update_check()).then(renderUpdate));
  $('btn-up-install').addEventListener('click', () => guard(() => api.update_install()));
  $('set-autoupdate').addEventListener('change', () => guard(() => api.saveSettings({ autoUpdate: $('set-autoupdate').checked })));
  guard(() => api.update_status()).then(renderUpdate);

  $('btn-overlay').addEventListener('click', () => guard(() => api.overlay_toggle()));

  // ---------- 상태 ----------
  async function refresh() {
    state = await guard(() => api.state());
    if (!state) return;
    if (!filter) {
      filter = { ...state.settings.filter };
      renderFilter();
    }
    // 여기서 설정을 저장하면 state-changed 가 다시 와서 계속 돈다. 개수만 갱신한다.
    updateCount();
    renderSettings();
    renderThemes();
    renderHistory();
    $('status').replaceChildren();
    $('status').append(
      h('div', null, h('b', null, state.settings.nickname || 'GUEST')),
      h('div', null, `${state.counts.songs}곡  기록 ${state.counts.records}`)
    );
    if (state.counts.songs === 0) $('random-result').replaceChildren(emptyBox('곡 목록이 없습니다. OPTION에서 곡 DB 갱신을 눌러 주세요.'));
  }

  toggleGroup($('r-buttons'), [4, 5, 6, 8], recoButtons, loadReco, (v) => `${v}B`);
  toggleGroup($('a-buttons'), [4, 5, 6, 8], adviceButtons, loadAdvice, (v) => `${v}B`);

  api.on('pick', (res) => {
    renderPicks(res);
    refresh();
  });
  api.on('state-changed', refresh);
  api.on('toast', (m) => toast(m, 'err'));

  refresh();
})();
