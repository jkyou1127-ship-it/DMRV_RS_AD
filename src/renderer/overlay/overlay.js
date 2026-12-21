/* 인게임 오버레이 */
(function () {
  'use strict';
  const { h, patternRow, resultPanel, levelBox, guard, scoreForm } = window.UI;
  const api = window.api;
  const body = document.getElementById('o-body');
  const foot = document.getElementById('o-foot');
  let settings = null;
  let last = null;
  let showing = false; // 카드(선곡/캡처 결과)가 떠 있으면 안내 화면으로 덮지 않는다

  function hint() {
    showing = false;
    const hk = (settings && settings.hotkeys) || {};
    const k = (s) => h('kbd', null, (s || '-').replace('CommandOrControl', 'Ctrl'));
    body.replaceChildren(
      h('div', { class: 'keys' },
        [[hk.capture, '결과 기록'], [hk.random, '랜덤'], [hk.recommend, '추천'], [hk.clickThrough, '클릭 통과'], [hk.toggleOverlay, '숨기기']]
          .map(([key, label]) => h('div', null, k(key), h('span', null, label)))
      )
    );
  }

  function renderMain(p, res) {
    const showAdvice = !settings || settings.overlay.showAdvice;
    const label = p.category || (res.type === 'random' ? 'RANDOM' : 'SELECT');
    const panel = resultPanel(p, {
      showAdvice,
      extra: scoreForm(p, (updated) => updated && render({ ...res, picks: [updated, ...res.picks.slice(1)] }), { upload: settings && settings.uploadByDefault }),
    });
    panel.prepend(h('div', { class: 'ptag' }, label));
    return panel;
  }

  function render(res) {
    last = res;
    showing = true;
    if (!res.picks || res.picks.length === 0) {
      body.replaceChildren(h('div', { class: 'hint' }, res.type === 'recommend' ? '추천할 패턴이 없습니다. 앱에서 V-Archive 기록을 불러오세요.' : '조건에 맞는 패턴이 없습니다. 앱에서 필터를 넓혀 주세요.'));
      foot.textContent = '';
      return;
    }
    const [first, ...rest] = res.picks;
    body.replaceChildren(renderMain(first, res));
    if (rest.length) body.append(h('div', { class: 'list' }, rest.map((p) => patternRow(p, { note: '' }))));
    foot.textContent = res.type === 'random' ? `${res.candidateCount}개 중에서` : '';
  }

  document.getElementById('o-random').addEventListener('click', () => guard(() => api.random({})));
  document.getElementById('o-reco').addEventListener('click', () => guard(() => api.nextRecommendation()));
  document.getElementById('o-main').addEventListener('click', () => guard(() => api.overlay_openMain()));
  document.getElementById('o-hide').addEventListener('click', () => guard(() => api.overlay_hide()));

  // ---------- 결과 화면 캡처 ----------
  const D = window.UI.DIFF_NAME;
  function captureView(ev) {
    last = null;
    showing = true;
    foot.textContent = '';
    if (ev.state === 'working') {
      body.replaceChildren(h('div', { class: 'hint' }, 'READING...'));
      return;
    }
    if (ev.state === 'error') {
      body.replaceChildren(h('div', { class: 'hint' }, `인식 실패: ${ev.message}`));
      return;
    }
    const r = ev.parsed;
    if (ev.state === 'saved') {
      const p = ev.saved.pattern;
      const up = ev.uploaded ? (ev.saved.uploadError ? `V-Archive 업로드 실패: ${ev.saved.uploadError}` : 'V-Archive 업로드 완료') : '로컬에 저장';
      body.replaceChildren(
        h('div', { class: 'result pop' },
          h('div', { class: 'ptag' }, ev.saved.newBest ? 'NEW RECORD' : 'SAVED'),
          h('div', { class: 'result-top' }, levelBox(p), h('div', { class: 'result-name' }, h('div', { class: 'n' }, p.name), h('div', { class: 'c' }, p.composer))),
          h('div', { class: 'result-rec' },
            h('div', null, h('span', { class: 'k' }, 'RATE'), h('b', null, `${r.score.toFixed(2)}%`)),
            r.maxCombo ? h('div', null, h('span', { class: 'k' }, 'CLEAR'), h('b', { class: 'ok' }, 'MC')) : null),
          h('div', { class: `small ${ev.saved.uploadError ? 'reason' : 'muted'}` }, up),
          h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: () => confirmForm({ ...ev, state: 'confirm' }) }, '고치기'))
        )
      );
      return;
    }
    confirmForm(ev);
  }

  /** 인식이 확실하지 않을 때: 값을 확인하고 저장 */
  function confirmForm(ev) {
    const r = ev.parsed;
    const songSel = h('select', { class: 'wide-sel' },
      r.candidates.length ? r.candidates.map((c) => h('option', { value: c.songId }, c.name)) : [h('option', { value: '' }, '곡을 찾지 못함')]);
    const patSel = h('select', null);
    const fillPatterns = async () => {
      const songId = songSel.value;
      const opts = String(songId) === String(r.songId) ? r.options : await guard(() => api.search(songSel.selectedOptions[0].textContent)).then((l) => (l || []).filter((p) => String(p.songId) === String(songId)));
      patSel.replaceChildren(...opts.map((o) => h('option', { value: o.id }, `${o.button}B ${D[o.diff]} ${o.level}`)));
      if (r.patternId) patSel.value = r.patternId;
      else {
        const guess = opts.find((o) => (!r.button || o.button === r.button) && (!r.diff || o.diff === r.diff));
        if (guess) patSel.value = guess.id;
      }
    };
    songSel.addEventListener('change', fillPatterns);
    fillPatterns();
    const score = h('input', { type: 'number', min: 0, max: 100, step: 0.01, class: 'score-input', value: r.score ?? '' });
    const mc = h('input', { type: 'checkbox', checked: r.maxCombo });
    const up = h('input', { type: 'checkbox', checked: !!ev.upload });
    const btn = h('button', { class: 'btn small primary' }, '저장');
    btn.addEventListener('click', async () => {
      const v = parseFloat(score.value);
      if (!patSel.value) return window.UI.toast('패턴을 골라 주세요', 'err');
      if (!(v >= 0 && v <= 100)) return window.UI.toast('점수를 확인해 주세요', 'err');
      btn.disabled = true;
      const saved = await guard(() => api.recordPlay({ patternId: patSel.value, score: v, maxCombo: mc.checked, upload: up.checked }));
      btn.disabled = false;
      if (saved) captureView({ state: 'saved', parsed: { ...r, score: v, maxCombo: mc.checked }, saved, uploaded: up.checked });
    });
    body.replaceChildren(
      h('div', { class: 'result col pop' },
        h('div', { class: 'ptag' }, r.confidence === 'high' ? 'CHECK' : 'CHECK  잘 안 읽혔습니다'),
        songSel, patSel,
        h('div', { class: 'score-form' }, score, h('label', { class: 'check' }, mc, 'MC'), h('label', { class: 'check muted' }, up, 'V-A')),
        h('div', { class: 'row gap' }, btn, h('button', { class: 'btn small', onclick: () => hint() }, '취소'))
      )
    );
  }

  api.on('capture', captureView);
  api.on('pick', render);
  api.on('overlay:settings', (o) => {
    if (settings) settings.overlay = o;
    document.body.classList.toggle('locked', !!o.clickThrough);
    if (last) render(last);
  });
  api.on('state-changed', async () => {
    const st = await guard(() => api.state());
    if (st) {
      settings = st.settings;
      window.Themes.apply(settings);
    }
    if (!showing) hint();
  });

  guard(() => api.state()).then((st) => {
    if (st) {
      settings = st.settings;
      window.Themes.apply(settings);
      document.body.classList.toggle('locked', !!settings.overlay.clickThrough);
    }
    hint();
  });
})();
