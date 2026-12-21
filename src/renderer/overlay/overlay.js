/* 인게임 오버레이 */
(function () {
  'use strict';
  const { h, patternCard, badge, recordText, guard, scoreForm } = window.UI;
  const api = window.api;
  const body = document.getElementById('o-body');
  const foot = document.getElementById('o-foot');
  let settings = null;
  let last = null;

  function hint() {
    const hk = (settings && settings.hotkeys) || {};
    const k = (s) => h('kbd', null, (s || '-').replace('CommandOrControl', 'Ctrl'));
    body.replaceChildren(
      h('div', { class: 'hint' },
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
      h('div', { class: 'big-name' }, p.favorite ? '★ ' : '', p.name),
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
    if (!res.picks || res.picks.length === 0) {
      body.replaceChildren(h('div', { class: 'hint' }, res.type === 'recommend' ? '추천할 패턴이 없습니다. 앱에서 V-Archive 기록을 불러오세요.' : '조건에 맞는 패턴이 없습니다. 앱에서 필터를 넓혀 주세요.'));
      foot.textContent = '';
      return;
    }
    const [first, ...rest] = res.picks;
    body.replaceChildren(renderMain(first, res));
    if (rest.length) body.append(h('div', { class: 'more' }, rest.map((p) => patternCard(p, { compact: true, showAdvice: false }))));
    foot.textContent = res.type === 'random' ? `후보 ${res.candidateCount}개 중에서 뽑았습니다` : '';
  }

  document.getElementById('o-random').addEventListener('click', () => guard(() => api.random({})));
  document.getElementById('o-reco').addEventListener('click', () => guard(() => api.nextRecommendation()));
  document.getElementById('o-main').addEventListener('click', () => guard(() => api.overlay_openMain()));
  document.getElementById('o-hide').addEventListener('click', () => guard(() => api.overlay_hide()));

  api.on('pick', render);
  api.on('overlay:settings', (o) => {
    if (settings) settings.overlay = o;
    document.body.classList.toggle('locked', !!o.clickThrough);
    if (last) render(last);
  });
  api.on('state-changed', async () => {
    const st = await guard(() => api.state());
    if (st) settings = st.settings;
    if (!last) hint();
  });

  guard(() => api.state()).then((st) => {
    if (st) {
      settings = st.settings;
      document.body.classList.toggle('locked', !!settings.overlay.clickThrough);
    }
    hint();
  });
})();
