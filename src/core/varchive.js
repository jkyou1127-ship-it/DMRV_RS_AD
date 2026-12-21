'use strict';

/**
 * V-Archive (https://v-archive.net) 연동
 * 공개 API (안내: https://v-archive.net/info/manual/api)
 *  - 곡 DB:        GET  /db/songs.json
 *  - 버튼별 기록:   GET  /api/v2/archive/{닉네임}/button/{버튼}
 *  - DJ CLASS:     GET  /api/v2/archive/{닉네임}/djClass/{버튼}
 *  - 티어:          GET  /api/archive/{닉네임}/tier/{버튼}
 *  - 기록 등록:      POST /client/open/{userNo}/score  (Authorization: 계정 토큰)
 */

const { BUTTONS } = require('./constants');
const { normalizeButtonRecords } = require('./records');

const BASE = 'https://v-archive.net';
const TIMEOUT = 15000;

class VArchiveError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'VArchiveError';
    this.status = status;
    this.code = code;
  }
}

function createClient({ fetchImpl = globalThis.fetch, base = BASE, timeout = TIMEOUT } = {}) {
  async function request(path, init = {}) {
    let resp;
    try {
      resp = await fetchImpl(base + path, {
        ...init,
        headers: { Accept: 'application/json', ...(init.headers || {}) },
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeout) : undefined,
      });
    } catch (e) {
      throw new VArchiveError(`V-Archive 에 연결할 수 없습니다: ${e.message}`);
    }
    let body = null;
    try {
      body = await resp.json();
    } catch {
      body = null;
    }
    if (!resp.ok) {
      const msg = (body && (body.message || body.error)) || `HTTP ${resp.status}`;
      throw new VArchiveError(msg, { status: resp.status, code: body && body.errorCode });
    }
    return body;
  }

  const enc = (s) => encodeURIComponent(String(s).trim());

  return {
    async fetchSongs() {
      const data = await request('/db/songs.json');
      if (!Array.isArray(data)) throw new VArchiveError('곡 DB 형식이 예상과 다릅니다');
      return data;
    },

    async fetchButtonRecords(nickname, button) {
      const data = await request(`/api/v2/archive/${enc(nickname)}/button/${Number(button)}`);
      if (!data || data.success === false) {
        throw new VArchiveError((data && data.message) || '기록을 찾을 수 없습니다 (닉네임 확인 / V-Archive 공개 설정 확인)');
      }
      return { userNo: data.userNo ?? null, nickname: data.nickname ?? nickname, records: normalizeButtonRecords(data, button) };
    },

    /** 모든 버튼 기록 (실패한 버튼은 errors 로) */
    async fetchAllRecords(nickname, buttons = BUTTONS) {
      const results = await Promise.allSettled(buttons.map((b) => this.fetchButtonRecords(nickname, b)));
      const records = [];
      const errors = [];
      let userNo = null;
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') {
          records.push(...r.value.records);
          userNo = userNo ?? r.value.userNo;
        } else {
          errors.push({ button: buttons[i], message: r.reason.message });
        }
      });
      if (records.length === 0 && errors.length === buttons.length) {
        throw new VArchiveError(errors[0].message);
      }
      return { records, errors, userNo };
    },

    async fetchDjClass(nickname, button) {
      return request(`/api/v2/archive/${enc(nickname)}/djClass/${Number(button)}`);
    },

    async fetchTier(nickname, button) {
      return request(`/api/archive/${enc(nickname)}/tier/${Number(button)}`);
    },

    /**
     * 기록 등록 (V-Archive 계정의 userNo 와 토큰 필요)
     * @param {{userNo:number|string, token:string}} account
     * @param {{name:string, dlc:string, composer:string, button:number, pattern:string, score:number, maxCombo:boolean}} play
     */
    async submitScore(account, play) {
      if (!account || !account.userNo || !account.token) throw new VArchiveError('V-Archive 계정 정보(userNo, 토큰)가 필요합니다');
      const score = Number(play.score);
      if (!(score >= 0 && score <= 100)) throw new VArchiveError('점수는 0~100 사이여야 합니다');
      const body = {
        name: play.name,
        dlc: play.dlc,
        composer: play.composer,
        button: Number(play.button),
        pattern: play.pattern,
        score,
        maxCombo: play.maxCombo ? 1 : 0,
      };
      return request(`/client/open/${enc(account.userNo)}/score`, {
        method: 'POST',
        headers: { Authorization: account.token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    },
  };
}

module.exports = { createClient, VArchiveError, BASE };
