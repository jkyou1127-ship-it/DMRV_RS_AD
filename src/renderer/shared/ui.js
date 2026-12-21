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

  function recordText(rec) {
    if (!rec) return '기록 없음';
    const parts = [`${rec.score.toFixed(2)}%`];
    if (rec.score >= 100) parts.push('PERFECT');
    else if (rec.maxCombo) parts.push('MAX COMBO');
    if (Number.isFinite(rec.djpower)) parts.push(`DJP ${rec.djpower}`);
    if (rec.source === 'local') parts.push('자체 기록');
    return parts.join(' · ');
  }

  /**
   * @param {object} p 패턴 (advice, record 포함)
   * @param {object} opts { actions: [{label, onclick, primary}], compact, showAdvice }
   */
  function patternCard(p, opts = {}) {
    const actions = (opts.actions || []).map((a) =>
      h('button', { class: a.primary ? 'btn primary small' : 'btn small', onclick: () => a.onclick(p), title: a.title || null }, a.label)
    );
    return h(
      'div',
      { class: `card pattern ${opts.compact ? 'compact' : ''}`, dataset: { id: p.id } },
      h('div', { class: 'row space' }, badge(p), p.category ? h('span', { class: 'tag' }, p.category) : null),
      h('div', { class: 'song-name', title: p.name }, p.favorite ? '★ ' : '', p.name),
      h('div', { class: 'muted small' }, p.composer, p.dlc ? ` · ${p.dlc}` : ''),
      h('div', { class: `record ${p.record ? '' : 'none'}` }, recordText(p.record)),
      p.reason ? h('div', { class: 'reason' }, p.reason) : null,
      opts.showAdvice !== false && p.advice
        ? h('ul', { class: 'advice' }, p.advice.lines.map((l) => h('li', null, l)))
        : null,
      actions.length ? h('div', { class: 'row gap actions' }, actions) : null
    );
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
    const score = h('input', { type: 'number', min: 0, max: 100, step: 0.01, placeholder: '점수 %', class: 'score-input' });
    const mc = h('input', { type: 'checkbox' });
    const up = h('input', { type: 'checkbox', checked: !!opts.upload });
    const btn = h('button', { class: 'btn small primary' }, '기록 저장');
    const submit = async () => {
      const v = parseFloat(score.value);
      if (!(v >= 0 && v <= 100)) return toast('점수를 0~100 사이로 입력하세요', 'err');
      btn.disabled = true;
      const r = await guard(() => window.api.recordPlay({ patternId: p.id, score: v, maxCombo: mc.checked, upload: up.checked }));
      btn.disabled = false;
      if (!r) return;
      const msg = (r.newBest ? '🎉 최고 기록 갱신! ' : '기록 저장됨. ') + (up.checked ? (r.uploadError ? `V-Archive 등록 실패: ${r.uploadError}` : 'V-Archive 등록 완료') : '');
      toast(msg, r.uploadError ? 'err' : 'ok');
      score.value = '';
      mc.checked = false;
      if (onSubmitted) onSubmitted(r.pattern);
    };
    btn.addEventListener('click', submit);
    score.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    return h('div', { class: 'row gap score-form' }, score, h('label', { class: 'check' }, mc, 'MAX COMBO'), h('label', { class: 'check small muted', title: '설정에서 userNo·토큰 필요' }, up, 'V-Archive'), btn);
  }

  window.UI = { h, badge, patternCard, recordText, toast, guard, fmtDate, scoreForm, DIFF_NAME };
})();
