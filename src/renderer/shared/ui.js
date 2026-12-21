/* 공용 렌더링 도우미 (앱 · 오버레이 공통) */
(function () {
  'use strict';

  const DIFF_NAME = { NM: 'NORMAL', HD: 'HARD', MX: 'MAXIMUM', SC: 'SC' };

  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'value') node.value = v;
      else if (k === 'checked') node.checked = !!v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function badge(p) {
    return h('span', { class: `badge diff-${p.diff}` }, `${p.button}B ${DIFF_NAME[p.diff] || p.diff} ${p.level}`);
  }

  /** 선곡 화면처럼 레벨 숫자가 크게 들어간 네모 */
  function levelBox(p) {
    return h('div', { class: `lv diff-${p.diff}` }, h('span', { class: 'lv-b' }, `${p.button}B ${p.diff}`), h('b', null, p.level));
  }

  function recordText(rec) {
    if (!rec) return '-';
    let t = `${rec.score.toFixed(2)}%`;
    if (rec.score >= 100) t += '  PERFECT';
    else if (rec.maxCombo) t += '  MC';
    return t;
  }

  /**
   * 목록 한 줄. 줄을 누르면 onclick (보통 오버레이에 띄우기)
   * @param {object} opts { onclick, extra: Node, note }
   */
  function patternRow(p, opts = {}) {
    const rec = p.record;
    const row = h('div', { class: `prow ${opts.onclick ? 'click' : ''}`, dataset: { id: p.id }, title: opts.onclick ? '누르면 오버레이에 띄웁니다' : null },
      levelBox(p),
      h('div', { class: 'pname' }, h('div', { class: 'n' }, p.name), h('div', { class: 'c' }, p.composer, h('span', { class: 'dlc' }, p.dlcName || p.dlc))),
      h('div', { class: 'pnote' }, opts.note ?? p.reason ?? ''),
      h('div', { class: `pscore ${rec ? '' : 'none'} ${rec && rec.score >= 100 ? 'pf' : rec && rec.maxCombo ? 'mc' : ''}` }, recordText(rec)),
      opts.extra || null
    );
    if (opts.onclick) row.addEventListener('click', (e) => {
      if (e.target.closest('input, button, label, select')) return;
      opts.onclick(p);
    });
    return row;
  }

  /** 뽑힌 곡 크게 (랜덤 결과 · 오버레이) */
  function resultPanel(p, opts = {}) {
    const rec = p.record;
    return h('div', { class: 'result pop' },
      h('div', { class: 'result-top' },
        levelBox(p),
        h('div', { class: 'result-name' },
          h('div', { class: 'n' }, p.name),
          h('div', { class: 'c' }, p.composer, h('span', { class: 'dlc' }, p.dlcName || p.dlc)))),
      h('div', { class: 'result-rec' },
        h('div', null, h('span', { class: 'k' }, 'BEST'), h('b', null, rec ? `${rec.score.toFixed(2)}%` : '-')),
        rec && Number.isFinite(rec.djpower) ? h('div', null, h('span', { class: 'k' }, 'DJ POWER'), h('b', null, rec.djpower)) : null,
        rec && (rec.maxCombo || rec.score >= 100) ? h('div', null, h('span', { class: 'k' }, 'CLEAR'), h('b', { class: 'ok' }, rec.score >= 100 ? 'PERFECT' : 'MC')) : null,
        p.advice && p.advice.target ? h('div', null, h('span', { class: 'k' }, 'NEXT'), h('b', null, `${p.advice.target}%`)) : null),
      p.reason ? h('div', { class: 'result-reason' }, p.reason) : null,
      opts.showAdvice !== false && p.advice && p.advice.lines.length
        ? h('div', { class: 'result-adv' }, p.advice.lines.filter((l) => !/→ 목표/.test(l)).join('. '))
        : null,
      opts.extra || null
    );
  }

  /** 예전 이름 호환 (작은 목록용) */
  function patternCard(p, opts = {}) {
    return patternRow(p, opts);
  }

  function toast(msg, kind) {
    let box = document.getElementById('toasts');
    if (!box) {
      box = h('div', { id: 'toasts' });
      document.body.append(box);
    }
    const t = h('div', { class: `toast ${kind || ''}` }, msg);
    box.append(t);
    setTimeout(() => t.remove(), 4000);
  }

  async function guard(fn, okMsg) {
    try {
      const r = await fn();
      if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg, 'ok');
      return r;
    } catch (e) {
      toast(e.message || String(e), 'err');
      return undefined;
    }
  }

  function fmtDate(iso) {
    if (!iso) return '없음';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
  }

  /** 점수 기록 폼 (자체 저장 + 선택적 V-Archive 등록) */
  function scoreForm(p, onSubmitted, opts = {}) {
    const score = h('input', { type: 'number', min: 0, max: 100, step: 0.01, placeholder: '0.00', class: 'score-input' });
    const mc = h('input', { type: 'checkbox' });
    const up = h('input', { type: 'checkbox', checked: !!opts.upload });
    const btn = h('button', { class: 'btn small primary' }, '저장');
    const submit = async () => {
      const v = parseFloat(score.value);
      if (!(v >= 0 && v <= 100)) return toast('점수를 0~100 사이로 입력하세요', 'err');
      btn.disabled = true;
      const r = await guard(() => window.api.recordPlay({ patternId: p.id, score: v, maxCombo: mc.checked, upload: up.checked }));
      btn.disabled = false;
      if (!r) return;
      const msg = (r.newBest ? '최고 기록 갱신. ' : '저장했습니다. ') + (up.checked ? (r.uploadError ? `V-Archive 업로드 실패: ${r.uploadError}` : 'V-Archive에도 올렸습니다') : '');
      toast(msg, r.uploadError ? 'err' : 'ok');
      score.value = '';
      mc.checked = false;
      if (onSubmitted) onSubmitted(r.pattern);
    };
    btn.addEventListener('click', submit);
    score.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    return h('div', { class: 'score-form' }, score, h('label', { class: 'check' }, mc, 'MC'), h('label', { class: 'check muted', title: '설정에서 userNo와 토큰을 넣어야 합니다' }, up, 'V-A'), btn);
  }

  window.UI = { h, badge, levelBox, patternRow, resultPanel, patternCard, recordText, toast, guard, fmtDate, scoreForm, DIFF_NAME };
})();
