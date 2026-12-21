/* 인게임 오버레이 */
(function () {
  'use strict';
  const { h, patternCard, badge, recordText, guard, scoreForm } = window.UI;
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
      h('div', { class: 'hint' },
        h('div', null, k(hk.capture), ' 결과 화면 기록'),
        h('div', null, k(hk.random), ' 랜덤 선곡'),
        h('div', null, k(hk.recommend), ' 다음 추천'),
        h('div', null, k(hk.clickThrough), ' 클릭 통과 전환'),
        h('div', null, k(hk.toggleOverlay), ' 오버레이 숨기기')
      )
    );
  }

  function renderMain(p, res) {
    const showAdvice = !settings || settings.overlay.showAdvice;
    const main = h('div', { class: 'card pattern pop' },
      h('div', { class: 'row space' }, badge(p), p.category ? h('span', { class: 'tag' }, p.category) : h('span', { class: 'tag' }, res.type === 'random' ? '랜덤' : '선택')),
      h('div', { class: 'big-name' }, p.name),
      h('div', { class: 'muted small' }, p.composer, p.dlc ? ` · ${p.dlc}` : ''),
      h('div', { class: `record ${p.record ? '' : 'none'}` }, recordText(p.record)),
      p.reason ? h('div', { class: 'reason' }, p.reason) : null,
      showAdvice && p.advice ? h('ul', { class: 'advice' }, p.advice.lines.map((l) => h('li', null, l))) : null,
      scoreForm(p, (updated) => updated && render({ ...res, picks: [updated, ...res.picks.slice(1)] }), { upload: settings && settings.uploadByDefault })
    );
    return main;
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
    if (rest.length) body.append(h('div', { class: 'more' }, rest.map((p) => patternCard(p, { compact: true, showAdvice: false }))));
    foot.textContent = res.type === 'random' ? `후보 ${res.candidateCount}개` : '';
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
      body.replaceChildren(h('div', { class: 'hint' }, '결과 화면 인식 중...'));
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
        h('div', { class: 'card pattern pop' },
          h('div', { class: 'row space' }, badge(p), h('span', { class: 'tag' }, ev.saved.newBest ? '최고 기록' : '저장됨')),
          h('div', { class: 'big-name' }, p.name),
          h('div', { class: 'record' }, `${r.score.toFixed(2)}%${r.maxCombo ? ' · MAX COMBO' : ''}`),
          h('div', { class: `small ${ev.saved.uploadError ? 'reason' : 'muted'}` }, up),
          h('div', { class: 'row gap actions' }, h('button', { class: 'btn small', onclick: () => confirmForm({ ...ev, state: 'confirm' }) }, '수정'))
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
      h('div', { class: 'card col pop' },
        h('div', { class: 'row space' }, h('b', null, '인식 결과 확인'), h('span', { class: 'muted small' }, r.confidence === 'high' ? '' : '확실하지 않음')),
        songSel, patSel,
        h('div', { class: 'row gap' }, score, h('label', { class: 'check' }, mc, 'MAX COMBO'), h('label', { class: 'check small muted' }, up, 'V-Archive')),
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
