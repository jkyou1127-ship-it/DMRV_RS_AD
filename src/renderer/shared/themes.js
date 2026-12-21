/* 테마: CSS 변수 묶음. 기본 테마 몇 개 + 사용자가 불러오는 테마 파일(JSON) */
(function () {
  'use strict';

  const KEYS = ['bg', 'panel', 'panel-2', 'line', 'text', 'muted', 'accent', 'accent-2', 'ok', 'warn', 'err', 'nm', 'hd', 'mx', 'sc', 'radius', 'overlay-bg'];

  const BUILTIN = {
    respect: {
      name: 'RESPECT (기본)',
      vars: { bg: '#050505', panel: '#101010', 'panel-2': '#181818', line: '#2a2a2a', text: '#f2f2f2', muted: '#8a8a8a', accent: '#00d2ff', 'accent-2': '#ffd400', ok: '#3ddc84', warn: '#ffb000', err: '#ff4d4d', nm: '#f5c000', hd: '#ff8a00', mx: '#ff3b3b', sc: '#b04dff', radius: '0px', 'overlay-bg': 'rgba(0,0,0,.86)' },
    },
    technika: {
      name: 'TECHNIKA',
      vars: { bg: '#07090c', panel: '#0f1318', 'panel-2': '#161c23', line: '#25303b', text: '#e9f1f7', muted: '#7f8d99', accent: '#ff7a00', 'accent-2': '#38e1ff', ok: '#3ddc84', warn: '#ffb000', err: '#ff4d4d', nm: '#f5c000', hd: '#ff8a00', mx: '#ff3b3b', sc: '#b04dff', radius: '0px', 'overlay-bg': 'rgba(5,8,12,.88)' },
    },
    clazziquai: {
      name: 'NIGHT',
      vars: { bg: '#0b0b12', panel: '#13131d', 'panel-2': '#1b1b28', line: '#2c2c3d', text: '#ececf4', muted: '#8b8ba3', accent: '#ff4fa3', 'accent-2': '#ffffff', ok: '#3ddc84', warn: '#ffb000', err: '#ff4d4d', nm: '#f5c000', hd: '#ff8a00', mx: '#ff3b3b', sc: '#b04dff', radius: '2px', 'overlay-bg': 'rgba(11,11,18,.88)' },
    },
    paper: {
      name: 'PAPER (밝은 테마)',
      vars: { bg: '#f4f4f1', panel: '#ffffff', 'panel-2': '#ececea', line: '#d5d5d0', text: '#141414', muted: '#6b6b66', accent: '#0077b6', 'accent-2': '#e0a800', ok: '#1a9c55', warn: '#c27c00', err: '#d62828', nm: '#e0a800', hd: '#e06d00', mx: '#d62828', sc: '#8a2be2', radius: '0px', 'overlay-bg': 'rgba(255,255,255,.92)' },
    },
  };

  const VALUE_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|\d{1,2}px)$/i;

  /** 테마 파일 검사: { name, vars: {키: 색} }. 모르는 키나 이상한 값은 버린다 */
  function sanitize(theme) {
    if (!theme || typeof theme !== 'object' || typeof theme.vars !== 'object') throw new Error('테마 파일 형식이 아닙니다 ({ "name": ..., "vars": { ... } })');
    const vars = {};
    for (const k of KEYS) {
      const v = theme.vars[k];
      if (typeof v === 'string' && VALUE_RE.test(v.trim())) vars[k] = v.trim();
    }
    if (Object.keys(vars).length === 0) throw new Error('적용할 수 있는 색이 없습니다');
    return { name: String(theme.name || '내 테마').slice(0, 40), vars: { ...BUILTIN.respect.vars, ...vars } };
  }

  function resolve(settings) {
    const id = (settings && settings.theme) || 'respect';
    if (id === 'custom' && settings.customTheme) {
      try {
        return sanitize(settings.customTheme);
      } catch {
        return BUILTIN.respect;
      }
    }
    return BUILTIN[id] || BUILTIN.respect;
  }

  function apply(settings) {
    const t = resolve(settings);
    const root = document.documentElement;
    for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(`--${k}`, v);
    root.dataset.theme = (settings && settings.theme) || 'respect';
    return t;
  }

  window.Themes = { BUILTIN, KEYS, sanitize, resolve, apply };
})();
