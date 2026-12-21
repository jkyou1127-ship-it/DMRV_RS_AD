'use strict';

const BUTTONS = [4, 5, 6, 8];
const DIFFS = ['NM', 'HD', 'MX', 'SC'];
const DIFF_NAMES = { NM: 'NORMAL', HD: 'HARD', MX: 'MAXIMUM', SC: 'SC' };

/** "4B" <-> 4 */
function buttonKey(button) {
  return `${Number(button)}B`;
}
function parseButton(value) {
  const n = parseInt(String(value).replace(/B$/i, ''), 10);
  return BUTTONS.includes(n) ? n : null;
}

/** NM/HD/MX 는 같은 레벨 척도, SC 는 별도 척도로 본다. */
function scaleOf(diff) {
  return diff === 'SC' ? 'SC' : 'NORMAL';
}

function patternId(songId, button, diff) {
  return `${songId}:${Number(button)}:${diff}`;
}

module.exports = { BUTTONS, DIFFS, DIFF_NAMES, buttonKey, parseButton, scaleOf, patternId };
