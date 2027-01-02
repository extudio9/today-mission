/**
 * store.js — 오늘의 미션 멀티 가정 · 다자녀 자기주도 저장·동기화·계산 모듈 (v2.1)
 * - 첫 방문자는 빈 온보딩 화면에서 '+ 우리 집 만들기' 또는 '체험용 예시 불러오기' 또는 '기기 연결 코드'로 시작
 * - Home(가정) 1 : N Kid(자녀), home_id 기준 완전 격리
 * - 부모 코인 보정(bonus/cancel append-only), 기기 연결 코드 인코딩/디코딩 포함
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'today_mission_state_v4';
  const QUEUE_KEY = 'today_mission_queue_v4';
  const LOCAL_PREF_KEY = 'today_mission_local_pref_v4';
  const TX_JOURNAL_KEY = 'today_mission_tx_journal_v1';

  const THEME_PRESETS = [
    { name: '해바라기', color: '#F59E0B', soft: '#FEF3C7' },
    { name: '민트숲', color: '#0D9488', soft: '#CCFBF1' },
    { name: '인디고', color: '#4F46E5', soft: '#E0E7FF' },
    { name: '코랄', color: '#E11D48', soft: '#FFE4E6' },
    { name: '스카이', color: '#0284C7', soft: '#E0F2FE' },
    { name: '포레스트', color: '#16A34A', soft: '#DCFCE7' }
  ];

  const STAGE_PRESETS = {
    elem_low: {
      label: '초등 저학년 (1~3)', grade: '초3', blocks_per_day: 3, min_minutes: 10,
      board_mode: 'sticker20', min_label: '수학 1문제 또는 읽기 10분',
      level_names: ['씨앗 탐험가', '별빛 도전자', '스티커 마스터'], is_young: true,
      missions: [
        { title: '수학 5문제', detail: '문제집 1쪽 또는 연산 연습', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '소리 내어 읽기', detail: '좋아하는 책 3쪽 읽기', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '영어 말하기', detail: '오늘의 문장 10분 연습', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat' }
      ]
    },
    elem_high: {
      label: '초등 고학년 (4~6)', grade: '초5', blocks_per_day: 4, min_minutes: 20,
      board_mode: 'levelbar', min_label: '단원 문제 1세트 또는 독서 20분',
      level_names: ['새싹 러너', '숲길 기록가', '주간 캡틴'], is_young: false,
      missions: [
        { title: '수학 개념·응용', detail: '오늘 단원 문제 1세트', minutes: 25, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '영어 문장 읽기', detail: '영어 지문 또는 원서 2쪽', minutes: 20, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '국어·사회·과학 정리', detail: '오늘 고른 과목 1단원 요약', minutes: 25, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '자유 독서', detail: '읽고 한 줄만 남기기', minutes: 20, coin: 1, days: 'mon,tue,wed,thu,fri,sat' }
      ]
    },
    middle_high: {
      label: '중·고등학생', grade: '중1', blocks_per_day: 4, min_minutes: 25,
      board_mode: 'levelbar', min_label: '핵심 과목 25분 또는 요약 1쪽',
      level_names: ['주니어 빌더', '시스템 설계자', '자기주도 마스터'], is_young: false,
      missions: [
        { title: '수학 집중 블록', detail: '핵심 유형 2세트 풀기', minutes: 40, coin: 1, days: 'mon,tue,wed,thu,fri' },
        { title: '영어 어휘·독해', detail: '단어 + 지문 1개 정리', minutes: 30, coin: 1, days: 'mon,tue,wed,thu,fri' },
        { title: '탐구·프로젝트', detail: '개인 관심 과제 집중', minutes: 40, coin: 1, days: 'mon,wed,fri,sat' },
        { title: '자유 독서 20분', detail: '하루 마무리 독서', minutes: 20, coin: 1, days: 'mon,tue,wed,thu,fri,sat' }
      ]
    },
    free: {
      label: '자유·성인', grade: '자유', blocks_per_day: 3, min_minutes: 15,
      board_mode: 'levelbar', min_label: '오늘 핵심 루틴 15분만 하기',
      level_names: ['스타터', '꾸준러', '루틴 마스터'], is_young: false,
      missions: [
        { title: '핵심 집중 1', detail: '가장 중요한 일 25분', minutes: 25, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '핵심 집중 2', detail: '공부·운동·작업 중 선택', minutes: 25, coin: 1, days: 'mon,tue,wed,thu,fri,sat' },
        { title: '독서·정리', detail: '하루 15분 기록', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat' }
      ]
    }
  };

  function pad2(n) { return String(n).padStart(2, '0'); }

  function formatDateLocal(d) {
    const dt = d instanceof Date ? d : new Date(d);
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function formatDateTimeShort(iso) {
    if (!iso) return '아직 없음';
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return '아직 없음';
    const today = formatDateLocal(new Date());
    const dateStr = formatDateLocal(dt);
    const timeStr = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
    if (dateStr === today) return `오늘 ${timeStr}`;
    return `${dt.getMonth() + 1}/${dt.getDate()} ${timeStr}`;
  }

  function parseDateLocal(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  function getWeekStartStr(dateObj) {
    const d = dateObj instanceof Date ? new Date(dateObj) : parseDateLocal(dateObj);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return formatDateLocal(d);
  }

  function getWeekRangeLabel(weekStartStr) {
    const start = parseDateLocal(weekStartStr);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return `${start.getMonth() + 1}.${start.getDate()} ~ ${end.getMonth() + 1}.${end.getDate()}`;
  }

  function getDayKey(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()];
  }

  function isSaturday(dateObj) { return (dateObj instanceof Date ? dateObj : new Date(dateObj)).getDay() === 6; }
  function isSunday(dateObj) { return (dateObj instanceof Date ? dateObj : new Date(dateObj)).getDay() === 0; }
  function uid(prefix) { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`; }

  const PIN_GUARD_KEY = 'today_mission_pin_guard_v1';
  const storageHealth = { loadCorrupted: false, loadReadFailed: false, txRecoveryLocked: false, corruptedKeys: [], rawBackup: '', rawBackups: { state: '', queue: '', pref: '' }, lastSaveOk: true, lastError: '' };

  function emitStorageError(type, message, key) {
    storageHealth.lastError = message || '저장소 오류가 발생했습니다.';
    try {
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('tm:storage-error', { detail: { type, key: key || '', message: storageHealth.lastError } }));
      }
    } catch (_) {}
  }

  // Pure-JS synchronous SHA-256 for local PIN / recovery code hashing (works in HTTP/HTTPS/file/Node)
  function sha256Hex(ascii) {
    function rightRotate(v, amt) { return (v >>> amt) | (v << (32 - amt)); }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = '';
    const words = [];
    const bytes = new TextEncoder().encode(String(ascii));
    const bitLen = bytes.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    const padded = new Uint8Array(bytes.length + 1);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const zeroLen = (56 - (padded.length % 64) + 64) % 64;
    const full = new Uint8Array(padded.length + zeroLen + 8);
    full.set(padded);
    const dv = new DataView(full.buffer);
    dv.setUint32(full.length - 8, Math.floor(bitLen / maxWord), false);
    dv.setUint32(full.length - 4, bitLen >>> 0, false);
    for (let i = 0; i < full.length; i += 4) words.push(dv.getUint32(i, false));
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, j += 16);
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + k[i]
          + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += ((b < 16) ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function hashSecret(homeId, secret) {
    const clean = String(secret || '').trim();
    if (!clean) return '';
    return 'sha256:' + sha256Hex(`tm_v261|${String(homeId || '')}|${clean}`);
  }

  function lsGet(key, fallback) {
    try { const raw = global.localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try { global.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  function createEmptyState() {
    return { home: [], kid: [], mission: [], day_card: [], coin: [], reward: [], week: [], review: [], buddy: [] };
  }

  function createDemoData() {
    const now = new Date();
    const weekStart = getWeekStartStr(now);
    const nowIso = now.toISOString();
    return {
      home: [
        { id: 'h_chaehoon', name: '채훈네', peer_group: 'hyunsoche', updated_at: nowIso },
        { id: 'h_soye', name: '소예네', peer_group: 'hyunsoche', updated_at: nowIso },
        { id: 'h_hyunwook', name: '현욱네', peer_group: 'hyunsoche', updated_at: nowIso }
      ],
      kid: [
        {
          id: 'k_chaehoon', home_id: 'h_chaehoon', name: '채훈', grade: '초3', avatar: '🦁',
          color: '#F59E0B', color_soft: '#FEF3C7', blocks_per_day: 3, min_minutes: 10,
          board_mode: 'sticker20', min_label: '수학 1문제 또는 읽기 10분',
          level_names: ['씨앗 탐험가', '별빛 도전자', '스티커 마스터'], is_young: true, updated_at: nowIso
        },
        {
          id: 'k_soye', home_id: 'h_soye', name: '소예', grade: '초5', avatar: '🦊',
          color: '#0D9488', color_soft: '#CCFBF1', blocks_per_day: 4, min_minutes: 25,
          board_mode: 'levelbar', min_label: '단원 문제 1세트 또는 독서 25분',
          level_names: ['새싹 러너', '숲길 기록가', '주간 캡틴'], is_young: false, updated_at: nowIso
        },
        {
          id: 'k_hyunwook', home_id: 'h_hyunwook', name: '현욱', grade: '중1', avatar: '🦉',
          color: '#4F46E5', color_soft: '#E0E7FF', blocks_per_day: 5, min_minutes: 20,
          board_mode: 'levelbar', min_label: '수학·영어 20분 또는 코드 한 줄',
          level_names: ['주니어 빌더', '시스템 설계자', '앱 메이커'], is_young: false, updated_at: nowIso
        }
      ],
      mission: [
        { id: 'm_ch_1', home_id: 'h_chaehoon', kid_id: 'k_chaehoon', title: '수학 5문제', detail: 'EBS 단추+ 또는 문제집 1쪽', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 1, active: true, updated_at: nowIso },
        { id: 'm_ch_2', home_id: 'h_chaehoon', kid_id: 'k_chaehoon', title: '소리 내어 읽기', detail: '좋아하는 책 3쪽 읽기', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 2, active: true, updated_at: nowIso },
        { id: 'm_ch_3', home_id: 'h_chaehoon', kid_id: 'k_chaehoon', title: 'AI 펭톡 영어', detail: '오늘 말하기 미션 1개', minutes: 15, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 3, active: true, updated_at: nowIso },
        { id: 'm_sy_1', home_id: 'h_soye', kid_id: 'k_soye', title: '수학 개념·응용', detail: 'EBS 단추+ 취약 단원 확인', minutes: 25, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 1, active: true, updated_at: nowIso },
        { id: 'm_sy_2', home_id: 'h_soye', kid_id: 'k_soye', title: '영어 문장 읽기', detail: 'AI 펭톡 또는 원서 2쪽', minutes: 20, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 2, active: true, updated_at: nowIso },
        { id: 'm_sy_3', home_id: 'h_soye', kid_id: 'k_soye', title: '국어·사회·과학 정리', detail: '오늘 고른 과목 1단원 요약', minutes: 25, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 3, active: true, updated_at: nowIso },
        { id: 'm_sy_4', home_id: 'h_soye', kid_id: 'k_soye', title: '자유 독서', detail: '기록 한 줄만 남기기', minutes: 20, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 4, active: true, updated_at: nowIso },
        { id: 'm_hw_1', home_id: 'h_hyunwook', kid_id: 'k_hyunwook', title: '중학 수학 40분', detail: '핵심 문제 2세트 풀기', minutes: 40, coin: 1, days: 'mon,tue,wed,thu,fri', sort: 1, active: true, updated_at: nowIso },
        { id: 'm_hw_2', home_id: 'h_hyunwook', kid_id: 'k_hyunwook', title: '영어 30분', detail: '어휘 + 독해 지문 1개', minutes: 30, coin: 1, days: 'mon,tue,wed,thu,fri', sort: 2, active: true, updated_at: nowIso },
        { id: 'm_hw_3', home_id: 'h_hyunwook', kid_id: 'k_hyunwook', title: '자유 독서 20분', detail: '취침 전이나 오전 마무리', minutes: 20, coin: 1, days: 'mon,tue,wed,thu,fri,sat', sort: 3, active: true, updated_at: nowIso },
        { id: 'm_hw_4', home_id: 'h_hyunwook', kid_id: 'k_hyunwook', title: '현소채 앱 개발 1', detail: '오늘 목표 기능 1개 구현', minutes: 60, coin: 1, days: 'mon,wed,fri,sat', sort: 4, active: true, updated_at: nowIso },
        { id: 'm_hw_5', home_id: 'h_hyunwook', kid_id: 'k_hyunwook', title: 'Roblox 좀비게임 개발', detail: '화·목 전용 개발 블록', minutes: 60, coin: 1, days: 'tue,thu', sort: 4, active: true, updated_at: nowIso }
      ],
      reward: [
        { id: 'r_ch_1', home_id: 'h_chaehoon', target_kid_id: 'all', name: '스티커 팩 1장', price: 3, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso },
        { id: 'r_ch_2', home_id: 'h_chaehoon', target_kid_id: 'all', name: '좋아하는 간식 고르기', price: 4, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso },
        { id: 'r_sy_1', home_id: 'h_soye', target_kid_id: 'all', name: '좋아하는 간식 고르기', price: 4, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso },
        { id: 'r_sy_2', home_id: 'h_soye', target_kid_id: 'all', name: '저녁 메뉴 선택권', price: 6, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso },
        { id: 'r_hw_1', home_id: 'h_hyunwook', target_kid_id: 'all', name: '게임 시간 30분 추가', price: 6, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso },
        { id: 'r_hw_2', home_id: 'h_hyunwook', target_kid_id: 'all', name: '개발·문구 소품 5천원권', price: 15, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso }
      ],
      week: [
        { id: `w_${weekStart}_h_chaehoon`, week_id: weekStart, home_id: 'h_chaehoon', start_date: weekStart, goal: 12, reward_text: '토요일 주말 나들이 · 간식', weekly_reward_cap: 2, updated_at: nowIso },
        { id: `w_${weekStart}_h_soye`, week_id: weekStart, home_id: 'h_soye', start_date: weekStart, goal: 16, reward_text: '토요일 저녁 영화 + 팝콘', weekly_reward_cap: 2, updated_at: nowIso },
        { id: `w_${weekStart}_h_hyunwook`, week_id: weekStart, home_id: 'h_hyunwook', start_date: weekStart, goal: 20, reward_text: '토요일 원하는 저녁 메뉴', weekly_reward_cap: 2, updated_at: nowIso }
      ]
    };
  }

  function createDefaultHomePref() {
    return {
      familyCode: '',
      scriptUrl: '',
      parentPin: '',
      parentPinHash: '',
      recoveryCodeHash: '',
      hasParentPin: false,
      pinSetupAllowed: false,
      fromPairCode: false,
      deviceRole: 'parent',
      hiddenKidIds: [],
      deviceName: '우리 집 기기',
      lastSyncAt: '',
      lastSyncError: '',
      syncFailSince: '',
      marketTestMode: false,
      showCampfire: true,
      soundEnabled: true
    };
  }

  function createDefaultLocalPref() {
    return { lockedHomeId: '', lastKidId: '', homes: {} };
  }

  let state = null;
  let queue = [];
  let localPref = null;
  let syncingMap = {};
  // Track failed writes so an auth-only save cannot clear unrelated storage errors.
  const failedWriteKeys = new Set();

  function _isPlainObj(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  // P0-1 (v2.7.4): Strict triplet validator distinguishing missing keys from explicit null
  // and verifying each non-null snapshot string parses to the expected root JSON structure.
  function _validateTripletSnapshot(triplet) {
    if (!_isPlainObj(triplet)) return false;
    const hasOwn = Object.prototype.hasOwnProperty;
    if (!hasOwn.call(triplet, 'state') || !hasOwn.call(triplet, 'queue') || !hasOwn.call(triplet, 'pref')) {
      return false;
    }
    const checkField = (val, kind) => {
      if (val === null) return true;
      if (typeof val !== 'string' || val.length === 0) return false;
      try {
        const parsed = JSON.parse(val);
        if (kind === 'state') return _isPlainObj(parsed) && Array.isArray(parsed.home);
        if (kind === 'queue') return Array.isArray(parsed);
        if (kind === 'pref') return _isPlainObj(parsed);
        return false;
      } catch (_) {
        return false;
      }
    };
    return checkField(triplet.state, 'state') && checkField(triplet.queue, 'queue') && checkField(triplet.pref, 'pref');
  }

  function _validateTxJournalObject(parsed) {
    if (!_isPlainObj(parsed)) return { valid: false, reason: 'not_object' };
    if (parsed.version !== undefined && parsed.version !== 1) return { valid: false, reason: 'invalid_version' };
    const phase = parsed.phase || parsed.status || '';
    if (typeof phase !== 'string' || !['preparing', 'committed', 'rolled_back', 'pending'].includes(phase)) {
      return { valid: false, reason: 'invalid_phase' };
    }
    if (parsed.version === 1) {
      if (typeof parsed.txId !== 'string' || !parsed.txId.trim()) return { valid: false, reason: 'invalid_txid' };
    } else if (parsed.txId !== undefined && typeof parsed.txId !== 'string') {
      return { valid: false, reason: 'invalid_txid' };
    }
    if (phase === 'committed') {
      if (typeof parsed.txId !== 'string' || !parsed.txId.trim()) return { valid: false, reason: 'committed_missing_txid' };
      if (parsed.prev !== undefined && !_validateTripletSnapshot(parsed.prev)) return { valid: false, reason: 'invalid_prev' };
      if (parsed.next !== undefined && !_validateTripletSnapshot(parsed.next)) return { valid: false, reason: 'invalid_next' };
      return { valid: true, phase };
    }
    if (phase === 'rolled_back') {
      if (!_validateTripletSnapshot(parsed.prev)) return { valid: false, reason: 'invalid_prev' };
      if (parsed.next !== undefined && !_validateTripletSnapshot(parsed.next)) return { valid: false, reason: 'invalid_next' };
      return { valid: true, phase };
    }
    // 'preparing' (current) or 'pending' (legacy)
    if (!_validateTripletSnapshot(parsed.prev)) return { valid: false, reason: 'invalid_prev' };
    if (parsed.version === 1 || parsed.next !== undefined) {
      if (!_validateTripletSnapshot(parsed.next)) return { valid: false, reason: 'invalid_next' };
    }
    return { valid: true, phase };
  }

  function _storageMatchesTriplet(triplet) {
    if (!_validateTripletSnapshot(triplet)) return false;
    try {
      const curS = global.localStorage.getItem(STORAGE_KEY);
      const curQ = global.localStorage.getItem(QUEUE_KEY);
      const curP = global.localStorage.getItem(LOCAL_PREF_KEY);
      return curS === triplet.state && curQ === triplet.queue && curP === triplet.pref;
    } catch (_) {
      return false;
    }
  }

  function _restoreTriplet(triplet) {
    if (!_validateTripletSnapshot(triplet)) return false;
    const restoreKey = (k, val) => {
      try {
        if (val === null) global.localStorage.removeItem(k);
        else global.localStorage.setItem(k, String(val));
        return true;
      } catch (_) { return false; }
    };
    const r1 = restoreKey(STORAGE_KEY, triplet.state);
    const r2 = restoreKey(QUEUE_KEY, triplet.queue);
    const r3 = restoreKey(LOCAL_PREF_KEY, triplet.pref);
    return r1 && r2 && r3;
  }

  function _lockCorruptedJournal(rawJ, msg) {
    storageHealth.txRecoveryLocked = true;
    storageHealth.loadCorrupted = true;
    storageHealth.rawCorruptedJournal = String(rawJ);
    if (storageHealth.rawBackups && typeof storageHealth.rawBackups === 'object') {
      storageHealth.rawBackups.journal = String(rawJ);
    }
    if (!storageHealth.corruptedKeys.includes(TX_JOURNAL_KEY)) {
      storageHealth.corruptedKeys.push(TX_JOURNAL_KEY);
    }
    storageHealth.lastSaveOk = false;
    emitStorageError('corrupted', msg || '저장 복구 저널이 손상되어 원본 보호 잠금 상태로 전환했습니다.', TX_JOURNAL_KEY);
  }

  function recoverPendingTxJournal() {
    let rawJ = null;
    try {
      rawJ = global.localStorage.getItem(TX_JOURNAL_KEY);
    } catch (_) {
      storageHealth.txRecoveryLocked = true;
      storageHealth.loadReadFailed = true;
      storageHealth.lastSaveOk = false;
      emitStorageError('read', '트랜잭션 저널을 읽지 못해 원본 보호 잠금 상태로 전환했습니다.', TX_JOURNAL_KEY);
      return { ok: false, status: 'read_failed' };
    }
    if (!rawJ) {
      storageHealth.txRecoveryLocked = false;
      return { ok: true, status: 'none' };
    }
    let parsed = null;
    try {
      parsed = JSON.parse(rawJ);
    } catch (_) {
      // Corrupted journal JSON: isolate raw backup without deleting journal or touching storage
      _lockCorruptedJournal(rawJ, '저장 복구 저널이 손상되어 원본 보호 잠금 상태로 전환했습니다.');
      return { ok: false, status: 'corrupted_journal' };
    }

    // P0-1 (v2.7.4): Structural schema validation BEFORE any restore or cleanup
    const jCheck = _validateTxJournalObject(parsed);
    if (!jCheck.valid) {
      _lockCorruptedJournal(rawJ, '저장 복구 저널 구조가 불완전하거나 손상되어 원본 보호 잠금 상태로 전환했습니다.');
      return { ok: false, status: 'corrupted_journal_schema', reason: jCheck.reason };
    }

    const phase = jCheck.phase;
    // Case 1: Commit already finalized OR all 3 keys already match validated next -> NEVER roll back!
    if (phase === 'committed' || (parsed.next && _storageMatchesTriplet(parsed.next))) {
      try { global.localStorage.removeItem(TX_JOURNAL_KEY); } catch (_) {}
      storageHealth.txRecoveryLocked = false;
      return { ok: true, status: 'committed_preserved' };
    }
    // Case 2: Already rolled back and disk matches validated prev -> clean up journal only
    if (phase === 'rolled_back' && _storageMatchesTriplet(parsed.prev)) {
      try { global.localStorage.removeItem(TX_JOURNAL_KEY); } catch (_) {}
      storageHealth.txRecoveryLocked = false;
      return { ok: true, status: 'rollback_cleaned' };
    }
    // Case 3: Interrupted partial write -> restore validated prev atomically before allowing any reads/writes
    const restored = _restoreTriplet(parsed.prev);
    if (restored) {
      try {
        global.localStorage.removeItem(TX_JOURNAL_KEY);
      } catch (_) {
        // If removeItem fails after successful restore, mark rolled_back so next load won't re-fail
        try {
          global.localStorage.setItem(TX_JOURNAL_KEY, JSON.stringify({
            version: 1, txId: parsed.txId || uid('tx'), phase: 'rolled_back', ts: Date.now(), prev: parsed.prev
          }));
        } catch (__) {}
      }
      storageHealth.txRecoveryLocked = false;
      return { ok: true, status: 'rolled_back' };
    }
    // Restore failed -> MUST keep journal intact and lock writes/reads/auth/sync!
    storageHealth.txRecoveryLocked = true;
    storageHealth.loadCorrupted = true;
    storageHealth.lastSaveOk = false;
    emitStorageError('quota', '이전 저장 복구에 실패해 원본 보호 잠금 상태로 전환했습니다. 저장 공간을 확보한 뒤 다시 읽기를 눌러 복구를 재시도해 주세요.', TX_JOURNAL_KEY);
    return { ok: false, status: 'recovery_failed_locked' };
  }

  function hasPendingTxJournal() {
    try {
      const rawJ = global.localStorage.getItem(TX_JOURNAL_KEY);
      if (!rawJ) return false;
      const parsed = JSON.parse(rawJ);
      const jCheck = _validateTxJournalObject(parsed);
      if (!jCheck.valid) return true;
      const phase = jCheck.phase;
      if (phase === 'committed') return false;
      if (phase === 'rolled_back' && _storageMatchesTriplet(parsed.prev)) return false;
      if (parsed.next && _storageMatchesTriplet(parsed.next)) return false;
      return true;
    } catch (_) {
      return true;
    }
  }

  function load() {
    storageHealth.loadCorrupted = false;
    storageHealth.loadReadFailed = false;
    storageHealth.txRecoveryLocked = false;
    storageHealth.corruptedKeys = [];
    storageHealth.rawBackup = '';
    storageHealth.rawCorruptedJournal = '';
    storageHealth.rawBackups = { state: '', queue: '', pref: '', journal: '' };
    storageHealth.lastSaveOk = true;
    storageHealth.lastError = '';
    failedWriteKeys.clear();

    // P0-1: Recover any interrupted multi-key disk transaction before reading keys
    const txRec = recoverPendingTxJournal();
    if (!txRec.ok) {
      // Do NOT read partial/unrecovered state into memory while recovery is locked
      state = createEmptyState();
      queue = [];
      localPref = createDefaultLocalPref();
      return state;
    }

    let rawStateStr = null;
    try { rawStateStr = global.localStorage.getItem(STORAGE_KEY); }
    catch (e) {
      storageHealth.loadReadFailed = true;
      storageHealth.lastSaveOk = false;
      emitStorageError('read', '기기 저장소를 읽지 못해 원본 보호 잠금 상태로 전환했습니다. 자동 저장을 중단했으니 다시 읽기를 시도해 주세요.', STORAGE_KEY);
    }

    let saved = null;
    if (!storageHealth.loadReadFailed && rawStateStr !== null && rawStateStr !== '') {
      storageHealth.rawBackups.state = rawStateStr;
      try {
        const parsed = JSON.parse(rawStateStr);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.home)) saved = parsed;
        else {
          storageHealth.loadCorrupted = true;
          storageHealth.corruptedKeys.push(STORAGE_KEY);
          storageHealth.rawBackup = rawStateStr;
          storageHealth.lastSaveOk = false;
          emitStorageError('corrupted', '저장된 데이터 형식이 손상되어 원본을 보존했습니다. 백업 내보내기 후 복구해 주세요.', STORAGE_KEY);
        }
      } catch (e) {
        storageHealth.loadCorrupted = true;
        storageHealth.corruptedKeys.push(STORAGE_KEY);
        storageHealth.rawBackup = rawStateStr;
        storageHealth.lastSaveOk = false;
        emitStorageError('corrupted', '저장된 데이터가 손상되어 원본을 보존했습니다. 백업 내보내기 후 복구해 주세요.', STORAGE_KEY);
      }
    }

    state = saved ? saved : createEmptyState();
    ['home', 'kid', 'mission', 'day_card', 'coin', 'reward', 'week', 'review', 'buddy'].forEach((t) => {
      if (!Array.isArray(state[t])) state[t] = [];
    });

    let rawQueueStr = null;
    try { rawQueueStr = global.localStorage.getItem(QUEUE_KEY); }
    catch (e) {
      storageHealth.loadReadFailed = true;
      storageHealth.lastSaveOk = false;
      emitStorageError('read', '동기화 대기열을 읽지 못해 원본 보호 잠금 상태로 전환했습니다. 다시 읽기를 시도해 주세요.', QUEUE_KEY);
    }
    if (!storageHealth.loadReadFailed && rawQueueStr !== null && rawQueueStr !== '') {
      storageHealth.rawBackups.queue = rawQueueStr;
      try {
        const parsedQ = JSON.parse(rawQueueStr);
        if (Array.isArray(parsedQ)) {
          queue = parsedQ;
        } else {
          queue = [];
          storageHealth.loadCorrupted = true;
          storageHealth.corruptedKeys.push(QUEUE_KEY);
          if (!storageHealth.rawBackup) storageHealth.rawBackup = rawQueueStr;
          storageHealth.lastSaveOk = false;
          emitStorageError('corrupted', '동기화 대기열 형식이 손상되어 원본 보호 잠금 상태로 전환했습니다. 백업 내보내기 후 복구해 주세요.', QUEUE_KEY);
        }
      } catch (e) {
        queue = [];
        storageHealth.loadCorrupted = true;
        storageHealth.corruptedKeys.push(QUEUE_KEY);
        if (!storageHealth.rawBackup) storageHealth.rawBackup = rawQueueStr;
        storageHealth.lastSaveOk = false;
        emitStorageError('corrupted', '동기화 대기열 데이터가 손상되어 원본 보호 잠금 상태로 전환했습니다. 백업 내보내기 후 복구해 주세요.', QUEUE_KEY);
      }
    } else {
      queue = [];
    }

    let rawPrefStr = null;
    try { rawPrefStr = global.localStorage.getItem(LOCAL_PREF_KEY); }
    catch (e) {
      storageHealth.loadReadFailed = true;
      storageHealth.lastSaveOk = false;
      emitStorageError('read', '기기 설정을 읽지 못해 원본 보호 잠금 상태로 전환했습니다. 다시 읽기를 시도해 주세요.', LOCAL_PREF_KEY);
    }
    let rawPref = null;
    if (!storageHealth.loadReadFailed && rawPrefStr !== null && rawPrefStr !== '') {
      storageHealth.rawBackups.pref = rawPrefStr;
      try {
        const parsedPref = JSON.parse(rawPrefStr);
        const validObj = parsedPref && typeof parsedPref === 'object' && !Array.isArray(parsedPref);
        const validHomes = validObj && (parsedPref.homes === undefined || (parsedPref.homes !== null && typeof parsedPref.homes === 'object' && !Array.isArray(parsedPref.homes)));
        if (validObj && validHomes) {
          rawPref = parsedPref;
        } else {
          storageHealth.loadCorrupted = true;
          storageHealth.corruptedKeys.push(LOCAL_PREF_KEY);
          if (!storageHealth.rawBackup) storageHealth.rawBackup = rawPrefStr;
          storageHealth.lastSaveOk = false;
          emitStorageError('corrupted', '기기 설정 형식이 손상되어 원본 보호 잠금 상태로 전환했습니다. 백업 내보내기 후 복구해 주세요.', LOCAL_PREF_KEY);
        }
      } catch (e) {
        storageHealth.loadCorrupted = true;
        storageHealth.corruptedKeys.push(LOCAL_PREF_KEY);
        if (!storageHealth.rawBackup) storageHealth.rawBackup = rawPrefStr;
        storageHealth.lastSaveOk = false;
        emitStorageError('corrupted', '기기 설정 데이터가 손상되어 원본 보호 잠금 상태로 전환했습니다. 백업 내보내기 후 복구해 주세요.', LOCAL_PREF_KEY);
      }
    }
    localPref = createDefaultLocalPref();
    let childAuthMigrated = false;
    if (rawPref) {
      localPref.lockedHomeId = rawPref.lockedHomeId || '';
      localPref.lastKidId = rawPref.lastKidId || '';
      if (rawPref.homes && typeof rawPref.homes === 'object') {
        Object.keys(rawPref.homes).forEach((hid) => {
          const mergedHp = Object.assign(createDefaultHomePref(), rawPref.homes[hid]);
          // Migrate legacy plaintext parentPin to parentPinHash without losing access
          if (mergedHp.parentPin && !mergedHp.parentPinHash) {
            mergedHp.parentPinHash = hashSecret(hid, mergedHp.parentPin);
            mergedHp.hasParentPin = true;
            mergedHp.parentPin = '';
          }
          if (mergedHp.parentPinHash) mergedHp.hasParentPin = true;
          // Explicit child roles cannot retain guardian verifier/recovery data.
          // Legacy paired devices with a verifier have no trustworthy parent/child distinction.
          if (mergedHp.deviceRole === 'child' || (mergedHp.fromPairCode && !mergedHp.parentPinHash && !mergedHp.parentPin)) {
            if (mergedHp.deviceRole !== 'child' || mergedHp.parentPin || mergedHp.parentPinHash || mergedHp.recoveryCodeHash ||
                !mergedHp.fromPairCode || mergedHp.pinSetupAllowed || !mergedHp.hasParentPin) {
              childAuthMigrated = true;
            }
            Object.assign(mergedHp, { parentPin: '', parentPinHash: '', recoveryCodeHash: '',
              hasParentPin: true, pinSetupAllowed: false, fromPairCode: true, deviceRole: 'child' });
          }
          localPref.homes[hid] = mergedHp;
        });
      }
    }

    if (!storageHealth.loadCorrupted && !storageHealth.loadReadFailed) {
      if (childAuthMigrated) saveAuthPref();
      state.home.forEach((h) => ensureCurrentWeek(h.id));
      saveLocalOnly();
      healNegativeCoinBalances();
    }
    return state;
  }

  function loadDemoHomes() {
    const demo = createDemoData();
    ['home', 'kid', 'mission', 'reward', 'week'].forEach((t) => {
      mergeRecords(t, demo[t], null);
    });
    demo.home.forEach((h) => {
      const hp = getHomePref(h.id);
      if (!hasParentPin(h.id) && !hp.fromPairCode) hp.pinSetupAllowed = true;
    });
    saveLocalOnly();
    return state.home;
  }

  function isStorageWriteLocked() {
    return Boolean(storageHealth.loadCorrupted || storageHealth.loadReadFailed || storageHealth.txRecoveryLocked || hasPendingTxJournal());
  }

  function saveLocalOnly() {
    if (storageHealth.txRecoveryLocked || hasPendingTxJournal()) {
      storageHealth.txRecoveryLocked = true;
      storageHealth.lastSaveOk = false;
      emitStorageError('corrupted', '완료되지 않은 복구 저널이 남아 있어 쓰기가 잠겼습니다. 다시 읽기를 눌러 복구를 먼저 완료해 주세요.', TX_JOURNAL_KEY);
      return false;
    }
    if (storageHealth.loadReadFailed) {
      storageHealth.lastSaveOk = false;
      emitStorageError('read', '저장소 읽기 오류로 원본 보호 잠금 중입니다. 상태·대기열·설정의 자동 쓰기가 차단되었으니 다시 읽기를 시도해 주세요.', STORAGE_KEY);
      return false;
    }
    if (storageHealth.loadCorrupted) {
      storageHealth.lastSaveOk = false;
      emitStorageError('corrupted', '손상된 원본 데이터를 보호하기 위해 자동 덮어쓰기를 중단했습니다. 백업을 내보낸 뒤 복구해 주세요.', STORAGE_KEY);
      return false;
    }

    let nextStateStr, nextQueueStr, nextPrefStr;
    try {
      nextStateStr = JSON.stringify(state);
      nextQueueStr = JSON.stringify(queue);
      nextPrefStr = JSON.stringify(localPref);
    } catch (_) {
      storageHealth.lastSaveOk = false;
      emitStorageError('quota', '데이터 직렬화에 실패해 저장을 중단했습니다.', STORAGE_KEY);
      return false;
    }

    let prevState = null, prevQueue = null, prevPref = null;
    try {
      prevState = global.localStorage.getItem(STORAGE_KEY);
      prevQueue = global.localStorage.getItem(QUEUE_KEY);
      prevPref = global.localStorage.getItem(LOCAL_PREF_KEY);
    } catch (_) {
      storageHealth.lastSaveOk = false;
      emitStorageError('read', '기존 저장 상태를 확인하지 못해 저장을 중단했습니다.', STORAGE_KEY);
      return false;
    }

    // No-op optimization when disk already matches exact strings
    if (prevState === nextStateStr && prevQueue === nextQueueStr && prevPref === nextPrefStr) {
      try { global.localStorage.removeItem(TX_JOURNAL_KEY); } catch (_) {}
      failedWriteKeys.clear();
      storageHealth.lastSaveOk = true;
      storageHealth.lastError = '';
      return true;
    }

    // P0-1: Write preparing journal with BOTH prev and next so commit vs partial crash is unambiguous
    const txId = uid('tx');
    const journalObj = {
      version: 1,
      txId,
      phase: 'preparing',
      ts: Date.now(),
      prev: { state: prevState, queue: prevQueue, pref: prevPref },
      next: { state: nextStateStr, queue: nextQueueStr, pref: nextPrefStr }
    };
    try {
      global.localStorage.setItem(TX_JOURNAL_KEY, JSON.stringify(journalObj));
    } catch (_) {
      failedWriteKeys.add(TX_JOURNAL_KEY);
      storageHealth.lastSaveOk = false;
      emitStorageError('quota', '기기 저장 공간이 부족해 안전한 원자 저장을 시작할 수 없었습니다. 기존 데이터는 보존되었습니다.', TX_JOURNAL_KEY);
      return false;
    }

    const writeRaw = (k, s) => {
      try { global.localStorage.setItem(k, s); return true; }
      catch (_) { return false; }
    };
    const restoreRaw = (k, prevVal) => {
      try {
        if (prevVal === null || prevVal === undefined) global.localStorage.removeItem(k);
        else global.localStorage.setItem(k, prevVal);
        return true;
      } catch (_) { return false; }
    };

    let ok1 = false, ok2 = false, ok3 = false;
    ok1 = writeRaw(STORAGE_KEY, nextStateStr);
    if (ok1) ok2 = writeRaw(QUEUE_KEY, nextQueueStr);
    if (ok1 && ok2) ok3 = writeRaw(LOCAL_PREF_KEY, nextPrefStr);

    const allOk = ok1 && ok2 && ok3;
    failedWriteKeys.clear();
    if (!ok1) failedWriteKeys.add(STORAGE_KEY);
    if (ok1 && !ok2) failedWriteKeys.add(QUEUE_KEY);
    if (ok1 && ok2 && !ok3) failedWriteKeys.add(LOCAL_PREF_KEY);

    if (allOk) {
      // Mark committed first, then remove journal. Even if removeItem fails, commit is durable & never rolled back!
      try {
        global.localStorage.setItem(TX_JOURNAL_KEY, JSON.stringify({ version: 1, txId, phase: 'committed', ts: Date.now() }));
      } catch (_) {}
      try { global.localStorage.removeItem(TX_JOURNAL_KEY); } catch (_) {}
      storageHealth.lastSaveOk = true;
      storageHealth.lastError = '';
      return true;
    }

    // Atomic rollback of any keys written before the failure
    let rollbackOk = true;
    if (ok3) rollbackOk = restoreRaw(LOCAL_PREF_KEY, prevPref) && rollbackOk;
    if (ok2) rollbackOk = restoreRaw(QUEUE_KEY, prevQueue) && rollbackOk;
    if (ok1) rollbackOk = restoreRaw(STORAGE_KEY, prevState) && rollbackOk;
    if (rollbackOk) {
      try {
        global.localStorage.removeItem(TX_JOURNAL_KEY);
      } catch (_) {
        try {
          global.localStorage.setItem(TX_JOURNAL_KEY, JSON.stringify({ version: 1, txId, phase: 'rolled_back', ts: Date.now(), prev: journalObj.prev }));
        } catch (__) {}
      }
    } else {
      // Rollback itself failed -> MUST keep TX_JOURNAL_KEY intact and lock all writes/auth/sync until recovered
      storageHealth.txRecoveryLocked = true;
      storageHealth.loadCorrupted = true;
    }

    storageHealth.lastSaveOk = false;
    const failedKey = !ok1 ? STORAGE_KEY : (!ok2 ? QUEUE_KEY : LOCAL_PREF_KEY);
    emitStorageError('quota', rollbackOk
      ? '기기 저장 공간이 부족하거나 저장이 차단되어 모든 변경 사항을 이전 상태로 안전하게 되돌렸습니다.'
      : '저장 및 롤백에 실패해 원본 보호 잠금 상태로 전환했습니다. 저장 공간 확보 후 다시 읽기를 시도해 주세요.', failedKey);
    return false;
  }

  // PIN and recovery fields live entirely in LOCAL_PREF_KEY. Commit them with
  // one atomic Storage.setItem instead of rewriting learning records or queue.
  // A successful preference write does not resolve earlier state/queue failures.
  function saveAuthPref() {
    if (isStorageWriteLocked()) return false;
    const ok = lsSet(LOCAL_PREF_KEY, localPref);
    if (!ok) {
      failedWriteKeys.add(LOCAL_PREF_KEY);
      storageHealth.lastSaveOk = false;
      emitStorageError('quota', '기기 저장 공간이 부족하거나 저장이 차단되어 변경 사항이 저장되지 않았습니다.', LOCAL_PREF_KEY);
      return false;
    }
    failedWriteKeys.delete(LOCAL_PREF_KEY);
    storageHealth.lastSaveOk = failedWriteKeys.size === 0;
    if (storageHealth.lastSaveOk) storageHealth.lastError = '';
    return true;
  }

  function getStorageHealth() {
    return {
      loadCorrupted: storageHealth.loadCorrupted,
      loadReadFailed: storageHealth.loadReadFailed,
      txRecoveryLocked: storageHealth.txRecoveryLocked,
      writeLocked: isStorageWriteLocked(),
      corruptedKeys: storageHealth.corruptedKeys.slice(),
      hasRawBackup: Boolean(storageHealth.rawBackup || storageHealth.rawCorruptedJournal || storageHealth.rawBackups.state || storageHealth.rawBackups.queue || storageHealth.rawBackups.pref),
      rawCorruptedJournal: storageHealth.rawCorruptedJournal || '',
      lastSaveOk: storageHealth.lastSaveOk,
      lastError: storageHealth.lastError
    };
  }

  function retryLoadLocal() {
    load();
    return !storageHealth.loadReadFailed && !storageHealth.loadCorrupted && !storageHealth.txRecoveryLocked;
  }
  function retryPendingTxRecovery() {
    return retryLoadLocal();
  }

  function retrySaveLocal() {
    if (isStorageWriteLocked()) return false;
    return saveLocalOnly();
  }

  function _isPlainObj(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function _redactPrefSecretsForBackup(rawPrefStr) {
    if (!rawPrefStr) return '';
    try {
      const pp = JSON.parse(rawPrefStr);
      if (!_isPlainObj(pp)) return '[REDACTED_NON_OBJECT_PREF]';
      if (_isPlainObj(pp.homes)) {
        Object.keys(pp.homes).forEach((hid) => {
          const hp = pp.homes[hid];
          if (!_isPlainObj(hp)) return;
          if (hp.parentPinHash) hp.parentPinHash = '[REDACTED]';
          if (hp.parentPin) hp.parentPin = '[REDACTED]';
          if (hp.recoveryCodeHash) hp.recoveryCodeHash = '[REDACTED]';
          if (hp.recoveryCode) hp.recoveryCode = '[REDACTED]';
        });
      }
      return JSON.stringify(pp);
    } catch (_) {
      return '[REDACTED_UNPARSEABLE_PREF]';
    }
  }

  function inspectCorruptedRecovery() {
    let rawState = null, rawQueue = null, rawPref = null, rawTx = null;
    try { rawState = global.localStorage.getItem(STORAGE_KEY); } catch (_) { return { ok: false, readFailed: true, canRecoverVerifiedState: false, identityValid: false }; }
    try { rawQueue = global.localStorage.getItem(QUEUE_KEY); } catch (_) { return { ok: false, readFailed: true, canRecoverVerifiedState: false, identityValid: false }; }
    try { rawPref = global.localStorage.getItem(LOCAL_PREF_KEY); } catch (_) { return { ok: false, readFailed: true, canRecoverVerifiedState: false, identityValid: false }; }
    try { rawTx = global.localStorage.getItem(TX_JOURNAL_KEY); } catch (_) { return { ok: false, readFailed: true, canRecoverVerifiedState: false, identityValid: false }; }

    let stateValid = false;
    let parsedState = null;
    let nonDemoHomeIds = [];
    let summary = { homes: 0, kids: 0, coinLedgerCount: 0, dayCardCount: 0 };
    if (rawState === null || rawState === '') {
      stateValid = true;
    } else {
      try {
        const ps = JSON.parse(rawState);
        if (_isPlainObj(ps) && Array.isArray(ps.home)) {
          stateValid = true;
          parsedState = ps;
          summary.homes = ps.home.length;
          summary.kids = Array.isArray(ps.kid) ? ps.kid.length : 0;
          summary.coinLedgerCount = Array.isArray(ps.coin) ? ps.coin.length : 0;
          summary.dayCardCount = Array.isArray(ps.day_card) ? ps.day_card.length : 0;
          nonDemoHomeIds = ps.home
            .filter((h) => _isPlainObj(h) && h.id && !h.is_demo && !String(h.id).startsWith('demo_'))
            .map((h) => String(h.id));
        }
      } catch (_) { stateValid = false; }
    }

    let queueValid = false;
    if (rawQueue === null || rawQueue === '') {
      queueValid = true;
    } else {
      try {
        const pq = JSON.parse(rawQueue);
        queueValid = Array.isArray(pq);
      } catch (_) { queueValid = false; }
    }

    let prefValid = false;
    let parsedPref = null;
    if (rawPref === null || rawPref === '') {
      prefValid = nonDemoHomeIds.length === 0;
    } else {
      try {
        const pp = JSON.parse(rawPref);
        if (_isPlainObj(pp)) {
          prefValid = true;
          parsedPref = pp;
        }
      } catch (_) { prefValid = false; }
    }

    // v2.7.8 P0: Fail-closed identity & schema validation across state.home <-> pref.homes
    let identityValid = true;
    let identityError = '';
    const guardianPinHomeIds = [];
    const childPairedHomeIds = [];
    const VALID_ROLES = new Set(['parent', 'child']);

    const validateHomePrefEntry = (hid, hp, requiredForStateHome) => {
      if (!_isPlainObj(hp)) {
        identityValid = false;
        identityError = identityError || `missing_or_invalid_home_pref:${hid}`;
        return;
      }
      if (hp.deviceRole !== undefined && hp.deviceRole !== '' && !VALID_ROLES.has(hp.deviceRole)) {
        identityValid = false;
        identityError = identityError || `unknown_device_role:${hid}`;
        return;
      }
      const hasVerifier = Boolean((hp.parentPinHash && String(hp.parentPinHash).trim()) || (hp.parentPin && String(hp.parentPin).trim()));
      if (hp.hasParentPin === true && !hasVerifier) {
        identityValid = false;
        identityError = identityError || `missing_pin_verifier:${hid}`;
        return;
      }
      const hasIdentityMarkers = (
        'deviceRole' in hp ||
        'fromPairCode' in hp ||
        'hasParentPin' in hp ||
        'parentPinHash' in hp ||
        'parentPin' in hp
      );
      if (requiredForStateHome && !hasIdentityMarkers) {
        identityValid = false;
        identityError = identityError || `stripped_home_identity:${hid}`;
        return;
      }
      const isChild = hp.deviceRole === 'child' || Boolean(hp.fromPairCode && !hasVerifier);
      if (isChild) {
        if (!childPairedHomeIds.includes(hid)) childPairedHomeIds.push(hid);
      } else if (hasVerifier) {
        if (!guardianPinHomeIds.includes(hid)) guardianPinHomeIds.push(hid);
      } else if (requiredForStateHome) {
        // Genuine legacy PIN-less local parent home only: not paired, not synced, not flagged hasParentPin, role parent/unset
        const isGenuineLegacyLocal = Boolean(
          !hp.fromPairCode &&
          !hp.hasParentPin &&
          !(hp.scriptUrl && String(hp.scriptUrl).trim()) &&
          (!hp.deviceRole || hp.deviceRole === 'parent') &&
          hasIdentityMarkers
        );
        if (!isGenuineLegacyLocal) {
          identityValid = false;
          identityError = identityError || `unverified_pinless_home:${hid}`;
        }
      }
    };

    if (nonDemoHomeIds.length > 0) {
      if (!parsedPref || !_isPlainObj(parsedPref.homes)) {
        identityValid = false;
        identityError = 'missing_pref_homes_map';
      } else {
        nonDemoHomeIds.forEach((hid) => {
          validateHomePrefEntry(hid, parsedPref.homes[hid], true);
        });
      }
    }
    if (parsedPref && parsedPref.homes !== undefined) {
      if (!_isPlainObj(parsedPref.homes)) {
        identityValid = false;
        identityError = identityError || 'invalid_pref_homes_schema';
      } else {
        Object.keys(parsedPref.homes).forEach((hid) => {
          if (!nonDemoHomeIds.includes(hid)) {
            validateHomePrefEntry(hid, parsedPref.homes[hid], false);
          }
        });
      }
    }

    const lockedHid = parsedPref && parsedPref.lockedHomeId ? String(parsedPref.lockedHomeId) : '';
    const lockedIsChild = Boolean(lockedHid && childPairedHomeIds.includes(lockedHid));
    const isChildOnlyDevice = Boolean(lockedIsChild || (childPairedHomeIds.length > 0 && guardianPinHomeIds.length === 0));
    const requiresGuardianPin = Boolean(!isChildOnlyDevice && guardianPinHomeIds.length > 0);
    const pinLockKey = guardianPinHomeIds[0] || 'recovery_global';
    const pinLockRemainingSec = requiresGuardianPin ? getPinLockRemainingSec(pinLockKey) : 0;

    let journalCorrupted = false;
    if (rawTx) {
      try {
        const pj = JSON.parse(rawTx);
        journalCorrupted = !_validateTxJournalObject(pj).valid;
      } catch (_) { journalCorrupted = true; }
    }
    const validJournalNeedsRetry = Boolean(rawTx && !journalCorrupted);

    const canRecoverVerifiedState = Boolean(stateValid && queueValid && prefValid && identityValid);
    return {
      ok: true,
      readFailed: false,
      journalPresent: Boolean(rawTx),
      journalCorrupted,
      validJournalNeedsRetry,
      stateValid,
      queueValid,
      prefValid,
      identityValid,
      identityError,
      canRecoverVerifiedState,
      requiresGuardianPin,
      isChildOnlyDevice,
      guardianPinHomeIds,
      pinLockRemainingSec,
      backupExported: Boolean(storageHealth.backupExported),
      summary
    };
  }

  function _verifyGuardianPinAgainstRawPref(rawPrefStr, enteredPin) {
    const clean = String(enteredPin || '').trim();
    if (!clean || !rawPrefStr) return false;
    try {
      const pp = JSON.parse(rawPrefStr);
      if (!pp || !_isPlainObj(pp.homes)) return false;
      const hids = Object.keys(pp.homes);
      for (let i = 0; i < hids.length; i++) {
        const hid = hids[i];
        const hp = pp.homes[hid];
        if (!_isPlainObj(hp)) continue;
        const hasVerifier = Boolean((hp.parentPinHash && String(hp.parentPinHash).trim()) || (hp.parentPin && String(hp.parentPin).trim()));
        const isChild = hp.deviceRole === 'child' || Boolean(hp.fromPairCode && !hasVerifier);
        if (isChild) continue;
        if (hp.parentPinHash && hp.parentPinHash === hashSecret(hid, clean)) return true;
        if (hp.parentPin && String(hp.parentPin) === clean) return true;
      }
    } catch (_) { return false; }
    return false;
  }

  const BACKUP_REDACT_MAX_DEPTH = 12;
  function _normalizeBackupSecretKey(k) {
    return String(k || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  const BACKUP_SECRET_KEYS = new Set([
    'parentpinhash', 'parentpin', 'parentpinsalt',
    'recoverycodehash', 'recoverycode', 'recoverycodesalt', 'recoveryhash',
    'pinhash', 'pinsalt',
    'synctoken', 'authtoken', 'accesstoken', 'refreshtoken',
    'idtoken', 'sessiontoken', 'bearertoken',
    'apikey', 'secretkey', 'privatekey', 'clientsecret',
    'password', 'passcode', 'authorization'
  ]);
  const BACKUP_SECRET_KEY_TOKEN_PATTERN =
    '(?:parent[\\s_-]*pin(?:[\\s_-]*(?:hash|salt))?|recovery[\\s_-]*(?:code(?:[\\s_-]*(?:hash|salt))?|hash)|pin[\\s_-]*(?:hash|salt)|(?:sync|auth|access|refresh|id|session|bearer)[\\s_-]*token|api[\\s_-]*key|secret[\\s_-]*key|private[\\s_-]*key|client[\\s_-]*secret|password|passcode|authorization)';
  const BACKUP_SECRET_KV_RE = new RegExp(
    '((?:["\']?\\b' + BACKUP_SECRET_KEY_TOKEN_PATTERN + '\\b["\']?)\\s*[:=]\\s*)(?:(Bearer\\s+)([^\\s,;\\]\\}"\'&]+)|(["\'])([^"\']*)\\4|([^\\s,;\\]\\}"\'&]+))',
    'gi'
  );
  const BACKUP_SECRET_TEXT_RE = new RegExp('\\b' + BACKUP_SECRET_KEY_TOKEN_PATTERN + '\\b', 'i');

  function _recordBackupExclusion(stats, reason) {
    if (!stats) return;
    stats.excludedCount = (stats.excludedCount || 0) + 1;
    if (!Array.isArray(stats.excludedReasons)) stats.excludedReasons = [];
    if (reason && stats.excludedReasons.indexOf(reason) === -1) {
      stats.excludedReasons.push(reason);
    }
  }

  function _redactPlaintextSecretsForBackup(str, stats) {
    let matchedKv = false;
    const redacted = String(str).replace(BACKUP_SECRET_KV_RE, (full, prefix, bearerPrefix, bearerVal, quote, quotedVal, bareVal) => {
      matchedKv = true;
      if (stats) stats.redactedCount = (stats.redactedCount || 0) + 1;
      if (bearerPrefix) return prefix + bearerPrefix + '[REDACTED]';
      if (quote) return prefix + quote + '[REDACTED]' + quote;
      return prefix + '[REDACTED]';
    });
    if (matchedKv) {
      // Verify no unredacted secret-like token remains outside already-redacted KV spans
      const remainder = redacted.replace(
        new RegExp('(?:["\']?\\b' + BACKUP_SECRET_KEY_TOKEN_PATTERN + '\\b["\']?)\\s*[:=]\\s*(?:Bearer\\s+)?["\']?\\[REDACTED\\]["\']?', 'gi'),
        ''
      );
      if (BACKUP_SECRET_TEXT_RE.test(remainder)) {
        _recordBackupExclusion(stats, 'unverified_secret_like_string');
        return '[EXCLUDED_UNVERIFIED_STRING]';
      }
      return redacted;
    }
    if (BACKUP_SECRET_TEXT_RE.test(redacted)) {
      _recordBackupExclusion(stats, 'unverified_secret_like_string');
      return '[EXCLUDED_UNVERIFIED_STRING]';
    }
    return redacted;
  }

  function _deepRedactSecretsForBackup(value, depth, stats, keyHint) {
    const d = depth || 0;
    const isPrefKey = Boolean(keyHint && /pref/i.test(String(keyHint)));
    if (value === null || value === undefined) return value;

    // v2.7.11 P0: Fail-closed when recursion depth exceeds verified limit; never emit raw unverified sub-values.
    if (d > BACKUP_REDACT_MAX_DEPTH) {
      _recordBackupExclusion(stats, 'max_depth_exceeded');
      return '[EXCLUDED_MAX_DEPTH]';
    }

    // Uniform string handling for root, object property values, AND array elements (including nested & multi-encoded JSON strings).
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const parsedNested = JSON.parse(value);
          return JSON.stringify(_deepRedactSecretsForBackup(parsedNested, d + 1, stats, ''));
        } catch (_) {
          _recordBackupExclusion(stats, isPrefKey ? 'unparseable_pref' : 'unparseable_json_string');
          return isPrefKey ? '[EXCLUDED_UNPARSEABLE_PREF]' : '[EXCLUDED_UNPARSEABLE_JSON]';
        }
      }
      // Handle double/triple JSON-stringified strings (e.g. ""{\"parent-pin\":\"...\"}"")
      if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
        try {
          const parsedStr = JSON.parse(value);
          if (typeof parsedStr === 'string') {
            return JSON.stringify(_deepRedactSecretsForBackup(parsedStr, d + 1, stats, keyHint));
          }
        } catch (_) {
          // Fall through to plaintext handling
        }
      }
      if (isPrefKey && trimmed.length > 0) {
        _recordBackupExclusion(stats, 'unparseable_pref');
        return '[EXCLUDED_UNPARSEABLE_PREF]';
      }
      return _redactPlaintextSecretsForBackup(value, stats);
    }

    if (Array.isArray(value)) {
      return value.map((item) => _deepRedactSecretsForBackup(item, d + 1, stats, ''));
    }

    if (typeof value === 'object') {
      const out = {};
      Object.keys(value).forEach((k) => {
        if (BACKUP_SECRET_KEYS.has(_normalizeBackupSecretKey(k))) {
          if (stats) stats.redactedCount = (stats.redactedCount || 0) + 1;
          out[k] = value[k] ? '[REDACTED]' : value[k];
          return;
        }
        out[k] = _deepRedactSecretsForBackup(value[k], d + 1, stats, k);
      });
      return out;
    }

    return value;
  }

  function exportRawCorruptedBackup(opts) {
    // v2.7.11 P0:
    // 1) Fail-closed on child-paired devices, healthy non-corrupted state, OR identity/pref verification failure.
    // 2) Enforce Guardian PIN (+ persistent rate limit) when PIN exists; never mutate localStorage on failure.
    // 3) Recursively redact all nested secrets across objects, array elements, and nested JSON-serialized strings.
    // 4) Never emit raw unverified sub-values (max depth exceeded or unparseable JSON/pref/txJournal); exclude safely and report exclusion flags/notice while keeping localStorage 100% byte-identical.
    const info = inspectCorruptedRecovery();
    if (!info || !info.ok || !info.identityValid || !info.prefValid) return '';
    if (info.isChildOnlyDevice) return '';
    if (localPref && _isPlainObj(localPref.homes)) {
      const anyChild = Object.keys(localPref.homes).some((hid) => isChildPairedDevice(hid));
      const anyGuardian = Object.keys(localPref.homes).some((hid) => !isChildPairedDevice(hid) && hasParentPin(hid));
      if (anyChild && !anyGuardian) return '';
    }
    const isCorruptedOrLocked = Boolean(
      isStorageWriteLocked() ||
      storageHealth.txRecoveryLocked ||
      storageHealth.loadCorrupted ||
      storageHealth.corruptedKeys.length > 0 ||
      info.journalPresent
    );
    if (!isCorruptedOrLocked) return '';

    let rawState = '', rawQueue = '', rawPref = '', rawTx = '';
    try { rawState = global.localStorage.getItem(STORAGE_KEY) || ''; } catch (_) {}
    try { rawQueue = global.localStorage.getItem(QUEUE_KEY) || ''; } catch (_) {}
    try { rawPref = global.localStorage.getItem(LOCAL_PREF_KEY) || ''; } catch (_) {}
    try { rawTx = global.localStorage.getItem(TX_JOURNAL_KEY) || ''; } catch (_) {}

    if (info.requiresGuardianPin) {
      const pinLockKey = info.guardianPinHomeIds[0] || 'recovery_global';
      if (getPinLockRemainingSec(pinLockKey) > 0) return '';
      const pin = (opts && typeof opts === 'object') ? opts.pin : (typeof opts === 'string' ? opts : '');
      if (!pin || !_verifyGuardianPinAgainstRawPref(rawPref, pin)) {
        if (pin) recordPinFailure(pinLockKey);
        return '';
      }
      resetPinFailures(pinLockKey);
    }

    storageHealth.backupExported = true;
    const redactStats = { redactedCount: 0, excludedCount: 0, excludedReasons: [] };
    let redactedPref = '';
    const prefSource = rawPref || storageHealth.rawBackups.pref || '';
    if (prefSource) {
      try {
        redactedPref = JSON.stringify(_deepRedactSecretsForBackup(JSON.parse(prefSource), 0, redactStats, ''));
      } catch (_) {
        _recordBackupExclusion(redactStats, 'unparseable_pref');
        redactedPref = '[EXCLUDED_UNPARSEABLE_PREF]';
      }
    }

    const txSource = rawTx || storageHealth.rawCorruptedJournal || '';
    let redactedTx = '';
    let txJournalExcluded = false;
    let txJournalNotice = '';
    if (txSource) {
      try {
        const parsedTx = JSON.parse(txSource);
        redactedTx = JSON.stringify(_deepRedactSecretsForBackup(parsedTx, 0, redactStats, ''));
      } catch (_) {
        _recordBackupExclusion(redactStats, 'unparseable_tx_journal');
        redactedTx = '';
        txJournalExcluded = true;
        txJournalNotice = '파싱할 수 없는 손상 저널 원문은 민감정보 보호를 위해 내보내기에서 제외되었으며, 기기 로컬 저장소에 원본 그대로 보존됩니다.';
      }
    }

    const unverifiedSubvaluesExcluded = redactStats.excludedCount > 0;
    const excludedSubvalueCount = redactStats.excludedCount;
    const excludedSubvalueReasons = redactStats.excludedReasons.slice();
    const excludedSubvalueNotice = unverifiedSubvaluesExcluded
      ? '깊이 제한 초과 또는 파싱 불가 등으로 민감정보 포함 여부를 완전히 검증할 수 없는 일부 하위 값은 보호를 위해 내보내기에서 제외되었으며, 기기 로컬 저장소 원본은 변경되지 않았습니다.'
      : '';
    if (!txJournalNotice && unverifiedSubvaluesExcluded) {
      txJournalNotice = excludedSubvalueNotice;
    }

    return JSON.stringify({
      exported_at: new Date().toISOString(),
      corruptedKeys: storageHealth.corruptedKeys.slice(),
      txRecoveryLocked: Boolean(storageHealth.txRecoveryLocked),
      secretsRedacted: true,
      unverifiedSubvaluesExcluded,
      excludedSubvalueCount,
      excludedSubvalueReasons,
      excludedSubvalueNotice,
      txJournalExcluded,
      txJournalNotice,
      raw: {
        state: (() => {
          const sSrc = rawState || storageHealth.rawBackups.state || '';
          if (!sSrc) return '';
          try { return JSON.stringify(_deepRedactSecretsForBackup(JSON.parse(sSrc), 0, redactStats, '')); }
          catch (_) { return _redactPlaintextSecretsForBackup(sSrc, redactStats); }
        })(),
        queue: (() => {
          const qSrc = rawQueue || storageHealth.rawBackups.queue || '';
          if (!qSrc) return '';
          try { return JSON.stringify(_deepRedactSecretsForBackup(JSON.parse(qSrc), 0, redactStats, '')); }
          catch (_) { return _redactPlaintextSecretsForBackup(qSrc, redactStats); }
        })(),
        pref: redactedPref,
        txJournal: redactedTx
      }
    }, null, 2);
  }

  function clearCorruptedLock(opts) {
    // v2.7.8 P0:
    // 1) Never overwrite intact state/queue/pref with empty memory.
    // 2) If TX_JOURNAL_KEY is a VALID recovery-failed journal, NEVER delete it directly; run retryPendingTxRecovery() instead.
    // 3) Fail-closed on any missing/stripped/unknown pref identity or schema defect.
    // 4) Block child-paired devices and enforce Guardian PIN + persistent rate-limit backoff.
    const info = inspectCorruptedRecovery();
    if (!info.ok || !info.canRecoverVerifiedState || !info.identityValid) {
      return false;
    }
    if (info.validJournalNeedsRetry) {
      return retryPendingTxRecovery();
    }
    if (info.isChildOnlyDevice) {
      return false;
    }
    if (info.requiresGuardianPin) {
      const pinLockKey = info.guardianPinHomeIds[0] || 'recovery_global';
      if (getPinLockRemainingSec(pinLockKey) > 0) {
        return false;
      }
      const pin = (opts && typeof opts === 'object') ? opts.pin : (typeof opts === 'string' ? opts : '');
      let rawPref = null;
      try { rawPref = global.localStorage.getItem(LOCAL_PREF_KEY); } catch (_) { return false; }
      if (!_verifyGuardianPinAgainstRawPref(rawPref, pin)) {
        recordPinFailure(pinLockKey);
        return false;
      }
      resetPinFailures(pinLockKey);
    }
    try {
      if (info.journalPresent) {
        global.localStorage.removeItem(TX_JOURNAL_KEY);
      }
    } catch (_) {
      return false;
    }
    load();
    return Boolean(!isStorageWriteLocked() && !storageHealth.txRecoveryLocked && !storageHealth.loadCorrupted);
  }

  // ---- Persistent PIN Auth & Rate-Limit Helpers (survives reload / new tab) ----
  function getPinGuardMap() {
    return lsGet(PIN_GUARD_KEY, {}) || {};
  }
  function savePinGuardMap(map) {
    lsSet(PIN_GUARD_KEY, map);
  }
  function getPinLockRemainingSec(homeId) {
    const key = String(homeId || 'global');
    const map = getPinGuardMap();
    const rec = map[key] || {};
    const until = Number(rec.lockUntil) || 0;
    if (Date.now() < until) return Math.ceil((until - Date.now()) / 1000);
    return 0;
  }
  function recordPinFailure(homeId) {
    const key = String(homeId || 'global');
    const map = getPinGuardMap();
    const rec = map[key] || { fails: 0, lockUntil: 0, lockCount: 0 };
    rec.fails = (Number(rec.fails) || 0) + 1;
    let lockedSec = 0;
    if (rec.fails >= 5) {
      rec.lockCount = (Number(rec.lockCount) || 0) + 1;
      lockedSec = Math.min(300, 30 * Math.pow(2, Math.min(3, rec.lockCount - 1)));
      rec.lockUntil = Date.now() + lockedSec * 1000;
      rec.fails = 0;
    }
    map[key] = rec;
    savePinGuardMap(map);
    return { fails: rec.fails, lockedSec };
  }
  function resetPinFailures(homeId) {
    const key = String(homeId || 'global');
    const map = getPinGuardMap();
    if (map[key]) {
      map[key] = { fails: 0, lockUntil: 0, lockCount: 0 };
      savePinGuardMap(map);
    }
  }
  function hasParentPin(homeId) {
    const hp = getHomePref(homeId);
    if (!hp || isChildPairedDevice(homeId)) return false;
    return Boolean(hp.parentPinHash || hp.parentPin);
  }
  function isChildPairedDevice(homeId) {
    const hp = getHomePref(homeId);
    if (!hp) return false;
    if (hp.deviceRole === 'child') return true;
    return Boolean(hp.fromPairCode && !hp.parentPinHash && !hp.parentPin);
  }
  function getHiddenKidIds(homeId) {
    const hp = getHomePref(homeId);
    return Array.isArray(hp && hp.hiddenKidIds) ? hp.hiddenKidIds.slice() : [];
  }
  function restoreHiddenKids(homeId) {
    if (isStorageWriteLocked()) return false;
    if (isChildPairedDevice(homeId)) return false;
    const hp = getHomePref(homeId);
    if (!hp) return false;
    const previous = hp.hiddenKidIds;
    hp.hiddenKidIds = [];
    if (!saveAuthPref()) { hp.hiddenKidIds = previous; return false; }
    return true;
  }
  function canSetupParentPin(homeId) {
    if (isStorageWriteLocked()) return false;
    const hp = getHomePref(homeId);
    if (!hp || isChildPairedDevice(homeId) || hasParentPin(homeId)) return false;
    // Paired or synced child devices must NEVER allow setting an arbitrary PIN
    if (hp.fromPairCode || hp.hasParentPin || (hp.scriptUrl && hp.scriptUrl.trim())) return false;
    return Boolean(hp.pinSetupAllowed);
  }
  function setParentPin(homeId, pin) {
    if (isStorageWriteLocked()) return false;
    const clean = String(pin || '').trim();
    if (!/^\d{4}$/.test(clean)) return false;
    const hp = getHomePref(homeId);
    if (!hp || isChildPairedDevice(homeId)) return false;
    const prev = {
      parentPinHash: hp.parentPinHash,
      parentPin: hp.parentPin,
      hasParentPin: hp.hasParentPin,
      pinSetupAllowed: hp.pinSetupAllowed
    };
    hp.parentPinHash = hashSecret(homeId, clean);
    hp.parentPin = '';
    hp.hasParentPin = true;
    hp.pinSetupAllowed = false;
    const savedOk = saveAuthPref();
    if (!savedOk) {
      hp.parentPinHash = prev.parentPinHash;
      hp.parentPin = prev.parentPin;
      hp.hasParentPin = prev.hasParentPin;
      hp.pinSetupAllowed = prev.pinSetupAllowed;
      return false;
    }
    resetPinFailures(homeId);
    return true;
  }
  function verifyParentPin(homeId, enteredPin) {
    const clean = String(enteredPin || '').trim();
    if (!clean) return false;
    const hp = getHomePref(homeId);
    if (!hp || isChildPairedDevice(homeId)) return false;
    if (hp.parentPinHash) {
      return hp.parentPinHash === hashSecret(homeId, clean);
    }
    if (hp.parentPin) {
      if (String(hp.parentPin) === clean) {
        hp.parentPinHash = hashSecret(homeId, clean);
        hp.parentPin = '';
        hp.hasParentPin = true;
        saveLocalOnly();
        return true;
      }
      return false;
    }
    return false;
  }
  function setRecoveryCode(homeId, code) {
    if (isStorageWriteLocked()) return false;
    const hp = getHomePref(homeId);
    if (!hp || hp.fromPairCode || isChildPairedDevice(homeId)) return false;
    const prevHash = hp.recoveryCodeHash;
    const clean = String(code || '').trim();
    hp.recoveryCodeHash = clean ? hashSecret(homeId, clean) : '';
    const savedOk = saveAuthPref();
    if (!savedOk) {
      hp.recoveryCodeHash = prevHash;
      return false;
    }
    return true;
  }
  function hasRecoveryMethod(homeId) {
    if (isStorageWriteLocked()) return { type: 'none', reason: 'storage_locked' };
    const hp = getHomePref(homeId);
    if (!hp) return { type: 'none', reason: 'missing_home' };
    // Child/paired devices MUST NEVER recover or reset parent PIN using sync/pairing secrets
    if (hp.fromPairCode || isChildPairedDevice(homeId)) return { type: 'none', reason: 'paired_device' };
    // Guardian recovery is strictly separated from familyCode (sync secret)
    if (hp.recoveryCodeHash) return { type: 'recovery_code' };
    return { type: 'none', reason: 'no_recovery_code' };
  }
  function verifyRecoveryCode(homeId, input) {
    if (isStorageWriteLocked()) return false;
    const clean = String(input || '').trim();
    if (!clean) return false;
    const hp = getHomePref(homeId);
    if (!hp || hp.fromPairCode || isChildPairedDevice(homeId)) return false;
    if (hp.recoveryCodeHash) return hp.recoveryCodeHash === hashSecret(homeId, clean);
    return false;
  }
  function needsLegacyPinMigration(homeId) {
    // NEVER treat fallback default prefs under storage read/corrupt lock as a real PIN-less legacy home
    if (isStorageWriteLocked()) return false;
    const home = getHome(homeId);
    if (!home) return false;
    const hp = getHomePref(homeId);
    if (!hp || isChildPairedDevice(homeId) || hasParentPin(homeId)) return false;
    // Paired or synced devices are NEVER eligible for legacy local migration
    if (hp.fromPairCode || hp.hasParentPin) return false;
    if (hp.scriptUrl && hp.scriptUrl.trim()) return false;
    if (hp.familyCode && hp.familyCode.trim()) return false;
    if (hp.pinSetupAllowed) return false;
    return true;
  }
  function migrateLegacyLocalHomePin(homeId, opts) {
    if (isStorageWriteLocked()) {
      return { ok: false, reason: 'storage_locked', message: '저장소 보호 잠금 상태에서는 PIN 전환을 진행할 수 없어요. 먼저 백업 또는 다시 읽기를 진행해 주세요.' };
    }
    if (!needsLegacyPinMigration(homeId)) {
      return { ok: false, reason: 'not_eligible', message: '기존 로컬 PIN 미설정 가정이 아니어서 마이그레이션할 수 없어요.' };
    }
    const remSec = getPinLockRemainingSec(homeId);
    if (remSec > 0) {
      return { ok: false, reason: 'locked', lockedSec: remSec, message: `잠시 후 다시 시도해 주세요 (${remSec}초 남음)` };
    }
    const home = getHome(homeId);
    const confirmed = Boolean(opts && opts.confirmed);
    const homeNameConfirm = String((opts && opts.homeNameConfirm) || '').trim();
    const newPin = String((opts && opts.newPin) || '').trim();
    const recoveryCode = String((opts && opts.recoveryCode) || '').trim();

    if (!confirmed) {
      return { ok: false, reason: 'not_confirmed', message: '보호자 본인 기기 확인에 체크해 주세요.' };
    }
    if (!homeNameConfirm || homeNameConfirm !== String(home.name || '').trim()) {
      const failRes = recordPinFailure(homeId);
      return {
        ok: false,
        reason: 'home_name_mismatch',
        fails: failRes.fails,
        lockedSec: failRes.lockedSec,
        message: failRes.lockedSec > 0
          ? `확인을 5회 틀려 ${failRes.lockedSec}초 동안 잠겼어요`
          : `가정 이름이 일치하지 않아요 (${failRes.fails}/5)`
      };
    }
    if (!/^\d{4}$/.test(newPin)) {
      return { ok: false, reason: 'invalid_pin', message: '새 부모 PIN은 숫자 4자리여야 해요.' };
    }
    if (recoveryCode.length < 4) {
      return { ok: false, reason: 'invalid_recovery', message: '보호자 복구 코드는 4자 이상으로 입력해 주세요.' };
    }
    const hp = getHomePref(homeId);
    const prevSnapshot = {
      parentPinHash: hp.parentPinHash,
      parentPin: hp.parentPin,
      recoveryCodeHash: hp.recoveryCodeHash,
      hasParentPin: hp.hasParentPin,
      pinSetupAllowed: hp.pinSetupAllowed,
      hasLegacyMigratedAt: Object.prototype.hasOwnProperty.call(hp, 'legacyPinMigratedAt'),
      legacyPinMigratedAt: hp.legacyPinMigratedAt
    };
    hp.parentPinHash = hashSecret(homeId, newPin);
    hp.parentPin = '';
    hp.recoveryCodeHash = hashSecret(homeId, recoveryCode);
    hp.hasParentPin = true;
    hp.pinSetupAllowed = false;
    hp.legacyPinMigratedAt = new Date().toISOString();
    const savedOk = saveAuthPref();
    if (!savedOk) {
      // Atomic rollback: keep memory state consistent so safe retry works once storage recovers
      hp.parentPinHash = prevSnapshot.parentPinHash;
      hp.parentPin = prevSnapshot.parentPin;
      hp.recoveryCodeHash = prevSnapshot.recoveryCodeHash;
      hp.hasParentPin = prevSnapshot.hasParentPin;
      hp.pinSetupAllowed = prevSnapshot.pinSetupAllowed;
      if (prevSnapshot.hasLegacyMigratedAt) hp.legacyPinMigratedAt = prevSnapshot.legacyPinMigratedAt;
      else delete hp.legacyPinMigratedAt;
      return { ok: false, reason: 'save_failed', message: '기기 저장에 실패해 마이그레이션을 완료하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.' };
    }
    resetPinFailures(homeId);
    return { ok: true };
  }

  function getState() { if (!state) load(); return state; }
  function getLocalPref() { if (!localPref) load(); return localPref; }

  function getHomePref(homeId) {
    const pref = getLocalPref();
    if (!pref.homes[homeId]) pref.homes[homeId] = createDefaultHomePref();
    return pref.homes[homeId];
  }

  const PROTECTED_HOME_PREF_KEYS = new Set([
    'deviceRole', 'fromPairCode', 'parentPinHash', 'parentPin',
    'hasParentPin', 'recoveryCodeHash', 'recoveryCode', 'pinSetupAllowed'
  ]);

  function updateLocalPref(patch) {
    const safePatch = {};
    if (patch && typeof patch === 'object') {
      Object.keys(patch).forEach((k) => {
        if (k === 'homes') return;
        safePatch[k] = patch[k];
      });
    }
    localPref = Object.assign(getLocalPref(), safePatch);
    saveLocalOnly();
    return localPref;
  }

  function _updateHomePrefInternal(homeId, patch) {
    const hp = getHomePref(homeId);
    if (patch && typeof patch === 'object') Object.assign(hp, patch);
    saveLocalOnly();
    return hp;
  }

  function updateHomePref(homeId, patch) {
    const hp = getHomePref(homeId);
    if (patch && typeof patch === 'object') {
      const safePatch = {};
      Object.keys(patch).forEach((k) => {
        if (PROTECTED_HOME_PREF_KEYS.has(k)) return;
        safePatch[k] = patch[k];
      });
      Object.assign(hp, safePatch);
    }
    saveLocalOnly();
    return hp;
  }

  function getHome(homeId) { return getState().home.find((h) => h.id === homeId) || null; }
  function getKid(kidId) { return getState().kid.find((k) => k.id === kidId) || null; }
  function getHomeKids(homeId) { return getState().kid.filter((k) => k.home_id === homeId); }
  function getVisibleHomeKids(homeId) {
    const hidden = new Set(getHiddenKidIds(homeId));
    return getHomeKids(homeId).filter((kid) => !hidden.has(kid.id));
  }

  let _internalAutomatedMissionSave = false;

  function clearMissionWeeklyAdjMeta(m) {
    if (!m || typeof m !== 'object') return;
    m.paused_by_weekly_adj = false;
    m.paused_by_weekly_adj_id = '';
    m.paused_by_weekly_adj_week = '';
    m.paused_by_weekly_adj_rank_ms = 0;
    m.paused_by_weekly_adj_at = '';
  }

  function save(changedRecords, homeId) {
    if (isStorageWriteLocked()) {
      return saveLocalOnly();
    }
    const effectiveChanged = Array.isArray(changedRecords) ? changedRecords.slice() : [];
    // P1 (v2.7.10): Track manual parent edits/toggles/deletions on missions so losing weekly-adj reconciliation never overrides parent intent
    if (!_internalAutomatedMissionSave && effectiveChanged.length) {
      const queuedKidIds = new Set(
        effectiveChanged.filter((e) => e && e.table === 'kid' && e.row && e.row.id).map((e) => e.row.id)
      );
      effectiveChanged.forEach((entry) => {
        if (!entry || entry.table !== 'mission' || !entry.row || !entry.row.id) return;
        const mRow = entry.row;
        clearMissionWeeklyAdjMeta(mRow);
        const liveM = state.mission.find((x) => x.id === mRow.id);
        if (liveM && liveM !== mRow) clearMissionWeeklyAdjMeta(liveM);
        const kidId = mRow.kid_id;
        if (!kidId) return;
        const kid = getKid(kidId);
        if (!kid) return;
        const s90 = getKidSeason90State(kidId);
        const hasS90Tracking = Boolean(
          s90 && (s90.optedIn || s90.activePreset || (s90.weeklyAdjEffects && Object.keys(s90.weeklyAdjEffects).length > 0))
        );
        const hasBoolRequired = typeof mRow.required === 'boolean';
        if (!hasS90Tracking && !hasBoolRequired) return;
        const editIso = String(mRow.updated_at || new Date().toISOString());
        if (hasS90Tracking) {
          if (!s90.manualMissionEdits || typeof s90.manualMissionEdits !== 'object') s90.manualMissionEdits = {};
          s90.manualMissionEdits[mRow.id] = {
            active: Boolean(mRow.active),
            deleted: Boolean(mRow.deleted),
            updatedAt: editIso
          };
        }
        if (hasBoolRequired) {
          if (!s90.missionRequiredMap || typeof s90.missionRequiredMap !== 'object') s90.missionRequiredMap = {};
          s90.missionRequiredMap[mRow.id] = {
            required: mRow.required,
            updatedAt: editIso
          };
        }
        writeKidSeason90StateInMemory(kidId, s90);
        if (!queuedKidIds.has(kidId)) {
          queuedKidIds.add(kidId);
          effectiveChanged.push({ table: 'kid', row: kid });
        }
      });
    }
    const prevQueueSnap = effectiveChanged.length
      ? JSON.parse(JSON.stringify(queue))
      : null;
    if (effectiveChanged.length) {
      effectiveChanged.forEach((entry) => {
        if (!entry || !entry.table || !entry.row || !entry.row.id) return;
        const hid = homeId || entry.row.home_id || (entry.table === 'home' ? entry.row.id : '');
        if (!hid) return;
        const idx = queue.findIndex((q) => q.home_id === hid && q.table === entry.table && q.row.id === entry.row.id);
        const queuedItem = {
          queue_id: uid('q'), home_id: hid, table: entry.table,
          row: JSON.parse(JSON.stringify(entry.row)), queued_at: new Date().toISOString()
        };
        if (idx >= 0 && entry.table !== 'coin') queue[idx] = queuedItem;
        else queue.push(queuedItem);
      });
    }
    const ok = saveLocalOnly();
    if (!ok && prevQueueSnap) {
      queue = prevQueueSnap;
    }
    if (ok && homeId && canSync(homeId)) {
      setTimeout(() => { sync(homeId).catch(() => {}); }, 150);
    }
    return ok;
  }

  function addKidToHome(homeId, opts) {
    if (isStorageWriteLocked()) return null;
    const stage = STAGE_PRESETS[opts.stage || 'elem_low'] || STAGE_PRESETS.elem_low;
    const theme = THEME_PRESETS.find((t) => t.color === opts.color) || THEME_PRESETS[0];
    const nowIso = new Date().toISOString();
    const kidId = uid('k');
    const snapKidLen = state.kid.length;
    const snapMissionLen = state.mission.length;
    const snapQueueLen = queue.length;
    const existingWk = state.week.find((w) => w.home_id === homeId && w.week_id === getWeekStartStr(new Date()));
    const snapWk = existingWk ? Object.assign({}, existingWk) : null;
    const snapWeekLen = state.week.length;

    const kidRow = {
      id: kidId, home_id: homeId,
      name: (opts.name || '아이').trim(),
      grade: (opts.grade || stage.grade).trim(),
      avatar: opts.avatar || '🌟',
      color: theme.color, color_soft: theme.soft,
      blocks_per_day: Number(opts.blocks_per_day) || stage.blocks_per_day,
      min_minutes: Number(opts.min_minutes) || stage.min_minutes,
      board_mode: opts.board_mode || stage.board_mode,
      min_label: (opts.min_label || stage.min_label).trim(),
      level_names: stage.level_names.slice(),
      is_young: stage.is_young, updated_at: nowIso
    };
    const joint = opts.joint && Array.isArray(opts.joint.cards) && opts.joint.cards.length ? opts.joint : null;
    const jointDays = joint && Array.isArray(joint.days) && joint.days.length ? joint.days : ['mon', 'tue', 'wed', 'thu', 'fri'];
    const jointMins = joint ? Math.max(5, Number(joint.mins) || 10) : 10;
    const initialMissions = joint
      ? joint.cards.map((title) => ({
          title: String(title || '').trim(),
          detail: '함께 정한 첫 카드',
          minutes: jointMins,
          coin: 1,
          days: jointDays.join(',')
        })).filter((m) => m.title)
      : stage.missions;
    if (joint && initialMissions.length) {
      kidRow.blocks_per_day = initialMissions.length;
      kidRow.min_minutes = Math.min(5, jointMins);
      kidRow.min_label = '내가 고른 일 5분만 해 보기';
    }
    state.kid.push(kidRow);

    const changed = [{ table: 'kid', row: kidRow }];
    initialMissions.forEach((m, idx) => {
      const mRow = {
        id: uid('m'), home_id: homeId, kid_id: kidId,
        title: m.title, detail: m.detail, minutes: m.minutes, coin: m.coin,
        days: m.days, sort: idx + 1, active: true, updated_at: nowIso
      };
      state.mission.push(mRow);
      changed.push({ table: 'mission', row: mRow });
    });

    const wk = ensureCurrentWeek(homeId);
    if (getHomeKids(homeId).length > 1) {
      wk.goal = (Number(wk.goal) || 12) + kidRow.blocks_per_day * (joint ? Math.min(4, jointDays.length) : 4);
      wk.updated_at = nowIso;
      changed.push({ table: 'week', row: wk });
    }

    let saved = false;
    _internalAutomatedMissionSave = true;
    try { saved = save(changed, homeId); } finally { _internalAutomatedMissionSave = false; }
    if (!saved) {
      state.kid.length = snapKidLen;
      state.mission.length = snapMissionLen;
      state.week.length = snapWeekLen;
      if (existingWk && snapWk) Object.assign(existingWk, snapWk);
      queue.length = snapQueueLen;
      return null;
    }
    return kidRow;
  }

  function createHome(opts) {
    if (isStorageWriteLocked()) return null;
    const snapHomeLen = state.home.length;
    const snapWeekLen = state.week.length;
    const snapRewardLen = state.reward.length;
    const snapKidLen = state.kid.length;
    const snapMissionLen = state.mission.length;
    const snapQueueLen = queue.length;

    const nowIso = new Date().toISOString();
    const homeId = uid('h');
    const childName = (opts.childName || '아이').trim();
    const homeName = (opts.homeName || `${childName}네`).trim();
    const homeRow = { id: homeId, name: homeName, peer_group: '', updated_at: nowIso };
    state.home.push(homeRow);

    const weekStart = getWeekStartStr(new Date());
    const stage = STAGE_PRESETS[opts.stage || 'elem_low'] || STAGE_PRESETS.elem_low;
    const joint = opts.joint && Array.isArray(opts.joint.cards) && opts.joint.cards.length ? opts.joint : null;
    const jointDaysLen = joint && Array.isArray(joint.days) && joint.days.length ? joint.days.length : 4;
    const wkRow = {
      id: `w_${weekStart}_${homeId}`, week_id: weekStart, home_id: homeId,
      start_date: weekStart, goal: joint ? joint.cards.length * Math.min(4, jointDaysLen) : stage.blocks_per_day * 4,
      reward_text: '주말 우리 집 가족 보상', weekly_reward_cap: 2, updated_at: nowIso
    };
    state.week.push(wkRow);

    const defaultRewards = [
      { name: '좋아하는 간식 고르기', price: 4 },
      { name: '게임·자유 시간 30분', price: 6 },
      { name: '저녁 메뉴 선택권', price: 8 }
    ].map((r) => {
      const row = {
        id: uid('r'), home_id: homeId, target_kid_id: 'all',
        name: r.name, price: r.price, status: 'open',
        requested_by: '', requested_at: '', approved_at: '', updated_at: nowIso
      };
      state.reward.push(row);
      return { table: 'reward', row };
    });

    const prefPatch = {
      deviceName: `${homeName} 기기`,
      deviceRole: 'parent',
      parentPin: '',
      hasParentPin: false,
      fromPairCode: false
    };
    const pinStr = String(opts.parentPin || '').trim();
    const recStr = String(opts.recoveryCode || '').trim();
    if (/^\d{4}$/.test(pinStr)) {
      prefPatch.parentPinHash = hashSecret(homeId, pinStr);
      prefPatch.hasParentPin = true;
      prefPatch.pinSetupAllowed = false;
    } else {
      prefPatch.parentPinHash = '';
      prefPatch.hasParentPin = false;
      prefPatch.pinSetupAllowed = true;
    }
    if (recStr) prefPatch.recoveryCodeHash = hashSecret(homeId, recStr);
    _updateHomePrefInternal(homeId, prefPatch);

    const okHome = save([{ table: 'home', row: homeRow }, { table: 'week', row: wkRow }, ...defaultRewards], homeId);
    const firstKid = okHome ? addKidToHome(homeId, {
      joint: opts.joint,
      name: childName, grade: opts.grade || stage.grade, stage: opts.stage || 'elem_low',
      avatar: opts.avatar || '🌟', color: opts.color || THEME_PRESETS[0].color
    }) : null;

    if (!okHome || !firstKid) {
      state.home.length = snapHomeLen;
      state.week.length = snapWeekLen;
      state.reward.length = snapRewardLen;
      state.kid.length = snapKidLen;
      state.mission.length = snapMissionLen;
      queue.length = snapQueueLen;
      if (localPref.homePrefs && localPref.homePrefs[homeId]) {
        delete localPref.homePrefs[homeId];
        try { saveAuthPref(); } catch (_) {}
      }
      return null;
    }

    return { home: homeRow, kid: firstKid };
  }

  function deleteKidFromHome(homeId, kidId) {
    if (isStorageWriteLocked()) return { ok: false, reason: '저장소 보호 중입니다.' };
    const visible = getVisibleHomeKids(homeId);
    if (!visible.some((k) => k.id === kidId) || visible.length <= 1) return { ok: false, reason: '가정에는 최소 1명의 표시된 자녀가 있어야 해요.' };
    if (canSync(homeId)) {
      // Visibility is local only: preserve every record and pending sync item.
      const hp = getHomePref(homeId);
      const previous = hp.hiddenKidIds;
      const previousLast = localPref.lastKidId;
      hp.hiddenKidIds = [...new Set([...getHiddenKidIds(homeId), kidId])];
      if (localPref.lastKidId === kidId) localPref.lastKidId = '';
      if (!saveAuthPref()) { hp.hiddenKidIds = previous; localPref.lastKidId = previousLast; return { ok: false, reason: '숨김 설정을 저장하지 못했어요.' }; }
      return { ok: true, hidden: true };
    }
    state.kid = state.kid.filter((k) => !(k.home_id === homeId && k.id === kidId));
    state.mission = state.mission.filter((m) => !(m.home_id === homeId && m.kid_id === kidId));
    state.day_card = state.day_card.filter((c) => !(c.home_id === homeId && c.kid_id === kidId));
    state.coin = state.coin.filter((c) => !(c.home_id === homeId && c.kid_id === kidId));
    state.review = state.review.filter((rv) => !(rv.home_id === homeId && rv.kid_id === kidId));
    state.buddy = state.buddy.filter((b) => !(b.home_id === homeId && b.kid_id === kidId));
    if (localPref.lastKidId === kidId) localPref.lastKidId = '';
    saveLocalOnly();
    return { ok: true };
  }

  function deleteHome(homeId) {
    if (isStorageWriteLocked()) return { ok: false, reason: '저장소 보호 중입니다.' };
    if (canSync(homeId) && queue.some((q) => q.home_id === homeId)) return { ok: false, reason: '아직 동기화되지 않은 기록이 있어요. 먼저 동기화해 주세요.' };
    state.home = state.home.filter((h) => h.id !== homeId);
    ['kid', 'mission', 'day_card', 'coin', 'reward', 'week', 'review', 'buddy'].forEach((t) => {
      state[t] = state[t].filter((r) => r.home_id !== homeId);
    });
    queue = queue.filter((q) => q.home_id !== homeId);
    delete localPref.homes[homeId];
    if (localPref.lockedHomeId === homeId) localPref.lockedHomeId = '';
    saveLocalOnly();
    return { ok: true };
  }

  // ---- 새 기기 3초 연결 코드 (UTF-8 안전 Base64) ----
  function encodePairCode(homeId) {
    const home = getHome(homeId);
    if (!home) throw new Error('가정을 찾을 수 없습니다.');
    const hp = getHomePref(homeId);
    const payload = {
      v: 3,
      role: 'child',
      home,
      kids: getHomeKids(homeId),
      missions: state.mission.filter((m) => m.home_id === homeId),
      rewards: state.reward.filter((r) => r.home_id === homeId),
      week: ensureCurrentWeek(homeId),
      buddies: (state.buddy || []).filter((b) => b.home_id === homeId),
      pref: {
        familyCode: hp.familyCode || '',
        scriptUrl: hp.scriptUrl || '',
        hasParentPin: Boolean(hp.parentPinHash || hp.parentPin || hp.hasParentPin),
        deviceRole: 'child',
        showCampfire: hp.showCampfire !== false
      }
    };
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return 'TM2-' + btoa(bin);
  }

  function applyPairCode(codeText) {
    const clean = String(codeText || '').trim();
    if (!clean.startsWith('TM2-')) {
      throw new Error('올바른 기기 연결 코드(TM2-...) 형식이 아니에요. 부모 기기에서 연결 코드를 다시 복사해 입력해 주세요.');
    }
    let payload = null;
    try {
      const bin = atob(clean.slice(4));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) {
      throw new Error('연결 코드가 손상되었거나 일부가 빠졌어요. 부모 기기에서 연결 코드를 다시 복사해 정확히 붙여넣어 주세요.');
    }
    if (!payload || !payload.home || typeof payload.home.id !== 'string' || !payload.home.id.trim()) {
      throw new Error('연결 코드 데이터가 손상되었어요. 부모 기기에서 새 연결 코드를 다시 복사해 입력해 주세요.');
    }
    if (payload.v !== 2 && payload.v !== 3) {
      throw new Error('지원하지 않는 연결 코드 버전이에요. 부모 기기에서 최신 연결 코드를 다시 복사해 입력해 주세요.');
    }
    const pairPref = payload.pref;
    if (!pairPref || typeof pairPref !== 'object' || Array.isArray(pairPref) ||
        typeof pairPref.familyCode !== 'string' || typeof pairPref.scriptUrl !== 'string') {
      throw new Error('연결 코드의 설정 데이터가 손상되었어요. 부모 기기에서 연결 코드를 다시 복사해 입력해 주세요.');
    }
    if ((payload.v === 3 && (payload.role !== 'child' || pairPref.deviceRole !== 'child')) ||
        (payload.v === 2 && ((payload.role !== undefined && payload.role !== 'child') ||
          (pairPref.deviceRole !== undefined && pairPref.deviceRole !== 'child')))) {
      throw new Error('지원하지 않는 기기 연결 역할입니다.');
    }
    if (isStorageWriteLocked()) throw new Error('저장소 보호 잠금 중에는 기기를 연결할 수 없어요.');

    const homeId = payload.home.id;
    // Never turn an existing local guardian or ambiguous legacy paired verifier into a child.
    const prefs = getLocalPref();
    const previousPref = prefs.homes[homeId];
    if ((getHome(homeId) || previousPref) && !isChildPairedDevice(homeId)) {
      throw new Error('이 기기에 이미 연결된 보호자 또는 기존 연결 가정입니다. 기존 설정과 PIN을 보호하기 위해 다시 연결하지 않았어요.');
    }
    // Persist the child role before importing any records. On pref write failure,
    // restore memory too; no verifier can be installed or records merged.
    prefs.homes[homeId] = Object.assign({}, previousPref || createDefaultHomePref(), {
      familyCode: pairPref.familyCode,
      scriptUrl: pairPref.scriptUrl,
      parentPin: '',
      parentPinHash: '',
      recoveryCodeHash: '',
      hasParentPin: true,
      pinSetupAllowed: false,
      fromPairCode: true,
      deviceRole: 'child',
      showCampfire: pairPref.showCampfire !== false,
      deviceName: `${payload.home.name} 자녀 기기`
    });
    if (!saveAuthPref()) {
      if (previousPref) prefs.homes[homeId] = previousPref;
      else delete prefs.homes[homeId];
      throw new Error('자녀 기기 설정을 저장하지 못했어요. 저장 공간을 확인하고 다시 연결해 주세요.');
    }
    mergeRecords('home', [payload.home], homeId);
    if (Array.isArray(payload.kids)) mergeRecords('kid', payload.kids, homeId);
    if (Array.isArray(payload.missions)) mergeRecords('mission', payload.missions, homeId);
    if (Array.isArray(payload.rewards)) mergeRecords('reward', payload.rewards, homeId);
    if (payload.week) mergeRecords('week', [payload.week], homeId);
    if (Array.isArray(payload.buddies)) mergeRecords('buddy', payload.buddies, homeId);

    if (!saveLocalOnly()) throw new Error('자녀 기기 역할은 저장됐지만 학습 기록 저장을 확인하지 못했어요. 저장 공간을 확인하고 다시 연결해 주세요.');
    return payload.home;
  }

  function canSync(homeId) {
    if (!homeId) return false;
    const hp = getHomePref(homeId);
    return Boolean(hp && hp.scriptUrl && hp.scriptUrl.startsWith('https://') && hp.familyCode && hp.familyCode.trim().length > 0);
  }

  function getSyncStatus(homeId) {
    const hp = homeId ? getHomePref(homeId) : createDefaultHomePref();
    const pending = homeId ? queue.filter((q) => q.home_id === homeId).length : queue.length;
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const configured = homeId ? canSync(homeId) : false;
    let level = 'ok';
    if (!configured) level = 'local';
    else if (!online || pending > 0) level = 'pending';
    if (hp.syncFailSince) {
      const days = (Date.now() - new Date(hp.syncFailSince).getTime()) / (1000 * 60 * 60 * 24);
      if (days >= 3) level = 'warn';
    }
    return {
      level, configured, online, pending,
      lastSyncAt: hp.lastSyncAt, lastSyncError: hp.lastSyncError,
      isSyncing: Boolean(syncingMap[homeId])
    };
  }

  function getQueueCount(homeId) {
    if (!Array.isArray(queue)) return 0;
    return homeId ? queue.filter((q) => q && q.home_id === homeId).length : queue.length;
  }

  const CARD_STATUS_RANK = { planned: 0, running: 1, skipped: 2, pending_review: 2.5, done: 3 };

  function mergeRecords(table, incomingRows, homeId) {
    if (!Array.isArray(incomingRows) || !incomingRows.length) return 0;
    if (!state[table]) state[table] = [];
    const list = state[table];
    let merged = 0;

    incomingRows.forEach((row) => {
      if (!row || !row.id) return;
      if (homeId) {
        const owner = table === 'home' ? row.id : row.home_id;
        if (owner !== homeId) return;

      }
      const idx = list.findIndex((x) => x.id === row.id);
      if (idx === -1) { list.push(row); merged++; return; }
      if (table === 'coin') return;
      const existing = list[idx];
      if (table === 'day_card') {
        const inTs = row.updated_at ? Date.parse(row.updated_at) || 0 : 0;
        const exTs = existing.updated_at ? Date.parse(existing.updated_at) || 0 : 0;
        const rankIn = CARD_STATUS_RANK[row.status] ?? 0;
        const rankEx = CARD_STATUS_RANK[existing.status] ?? 0;
        // P1 (v2.7.17): Never allow stale planned/running/skipped to revert done/pending_review;
        // always accept incoming done/pending_review over lower rank even under minor clock skew.
        if (rankEx >= 2.5 && rankIn < rankEx) {
          return;
        }
        if (rankIn >= 2.5 && rankIn > rankEx) {
          list[idx] = Object.assign({}, existing, row); merged++;
          return;
        }
        if (inTs > exTs) {
          list[idx] = Object.assign({}, existing, row); merged++;
        } else if (inTs === exTs && rankIn > rankEx) {
          list[idx] = Object.assign({}, existing, row); merged++;
        }
        return;
      }
      if (table === 'mission' || table === 'reward') {
        const inDel = row.deleted === true || row.deleted === 'TRUE' || row.deleted === 'true';
        const exDel = existing.deleted === true || existing.deleted === 'TRUE' || existing.deleted === 'true';
        const hasInDel = Object.prototype.hasOwnProperty.call(row, 'deleted');
        const inTs = row.updated_at ? Date.parse(row.updated_at) || 0 : 0;
        const exTs = existing.updated_at ? Date.parse(existing.updated_at) || 0 : 0;
        if (exDel && (!hasInDel || (!inDel && inTs <= exTs))) return;
        if (inTs > exTs || (inTs === exTs && inDel && !exDel) || (inTs === exTs && inDel === exDel)) {
          const nextRow = Object.assign({}, existing, row);
          nextRow.deleted = hasInDel ? inDel : exDel;
          if (table === 'mission') {
            if (nextRow.deleted) nextRow.active = false;
            if (nextRow.active || nextRow.deleted) {
              clearMissionWeeklyAdjMeta(nextRow);
            } else if (inTs > exTs && !Object.prototype.hasOwnProperty.call(row, 'paused_by_weekly_adj')) {
              // Incoming newer row (e.g. via Sheets) did not carry legacy local pause provenance; clear stale local flags
              clearMissionWeeklyAdjMeta(nextRow);
            }
          }
          list[idx] = nextRow;
          merged++;
        }
        return;
      }
      if (table === 'kid') {
        const newerIsIncoming = (row.updated_at || '') >= (existing.updated_at || '');
        const mergedKid = newerIsIncoming ? Object.assign({}, existing, row) : Object.assign({}, row, existing);
        const ledgerPurchased = getKidLedgerPurchasedSkus(existing.id || row.id);
        const mergedAv = mergeSeason90AvatarStates(existing.avatar_state, row.avatar_state, newerIsIncoming, ledgerPurchased);
        if (mergedAv !== null) mergedKid.avatar_state = mergedAv;
        if (newerIsIncoming || mergedAv !== existing.avatar_state) {
          list[idx] = mergedKid;
          merged++;
        }
        return;
      }
      if ((row.updated_at || '') >= (existing.updated_at || '')) {
        list[idx] = Object.assign({}, existing, row); merged++;
      }
    });
    if (table === 'kid' || table === 'mission') {
      reconcileWeeklyAdjustmentMissions(homeId);
    }
    if (table === 'kid' || table === 'mission' || table === 'day_card') {
      reconcileSyncedMetadata(homeId);
    }
    return merged;
  }

  function compareWeeklyAdjRank(a, b) {
    if (!a && !b) return 0;
    if (a && !b) return 1;
    if (!a && b) return -1;
    const aWeek = String(a.week || '');
    const bWeek = String(b.week || '');
    if (aWeek !== bWeek) return aWeek > bWeek ? 1 : -1;
    const aMs = Number(a.scheduledAtMs) || 0;
    const bMs = Number(b.scheduledAtMs) || 0;
    if (aMs !== bMs) return aMs > bMs ? 1 : -1;
    const aId = String(a.id || '');
    const bId = String(b.id || '');
    if (aId !== bId) return aId > bId ? 1 : -1;
    return 0;
  }

  // P1 (v2.7.10): Reconcile mission active state against the winning kid lastWeeklyAdjustment so a losing
  // '가볍게' pause on another device never leaves active missions dropped from 3 -> 2, while preserving
  // both-'가볍게' control groups and any subsequent manual parent edits or deletions.
  function reconcileWeeklyAdjustmentMissions(homeId) {
    const kids = Array.isArray(state.kid)
      ? (homeId ? state.kid.filter((k) => k && k.home_id === homeId) : state.kid)
      : [];
    let totalReverted = 0;
    kids.forEach((kid) => {
      if (!kid || !kid.id) return;
      const s90 = getKidSeason90State(kid.id);
      const winAdj = s90 && s90.activePreset && s90.activePreset.lastWeeklyAdjustment;
      if (!winAdj || typeof winAdj !== 'object' || !winAdj.effectiveWeekStart) return;
      const winRank = {
        week: String(winAdj.effectiveWeekStart || ''),
        scheduledAtMs: Number(winAdj.scheduledAtMs) || Date.parse(winAdj.scheduledAt || '') || 0,
        id: String(winAdj.id || '')
      };
      const effects = (s90.weeklyAdjEffects && typeof s90.weeklyAdjEffects === 'object') ? s90.weeklyAdjEffects : {};
      const manualEdits = (s90.manualMissionEdits && typeof s90.manualMissionEdits === 'object') ? s90.manualMissionEdits : {};
      const kidMissions = state.mission.filter((m) => m && m.kid_id === kid.id);
      let kidReverted = 0;

      kidMissions.forEach((m) => {
        if (m.deleted || m.active) return;
        let pId = '';
        let pRank = null;
        let pAt = '';

        // Provenance Check A: direct mission-row weekly-adjustment metadata
        if (m.paused_by_weekly_adj && m.paused_by_weekly_adj_id) {
          pId = String(m.paused_by_weekly_adj_id);
          const eff = effects[pId] || null;
          pRank = eff ? {
            week: String(eff.effectiveWeekStart || m.paused_by_weekly_adj_week || ''),
            scheduledAtMs: Number(eff.scheduledAtMs) || Number(m.paused_by_weekly_adj_rank_ms) || 0,
            id: pId
          } : {
            week: String(m.paused_by_weekly_adj_week || ''),
            scheduledAtMs: Number(m.paused_by_weekly_adj_rank_ms) || 0,
            id: pId
          };
          pAt = String(m.paused_by_weekly_adj_at || (eff && eff.appliedAt) || '');
        } else {
          // Provenance Check B: Sheets/Code.gs fallback via kid.avatar_state.season90.weeklyAdjEffects
          const mUpd = String(m.updated_at || '');
          const matchedEff = Object.values(effects).find((eff) => (
            eff && eff.action === 'pause' && eff.targetMissionId === m.id &&
            eff.appliedAt && mUpd && String(eff.appliedAt) === mUpd
          ));
          if (matchedEff) {
            pId = String(matchedEff.id || '');
            pRank = {
              week: String(matchedEff.effectiveWeekStart || ''),
              scheduledAtMs: Number(matchedEff.scheduledAtMs) || 0,
              id: pId
            };
            pAt = String(matchedEff.appliedAt || '');
          }
        }

        if (!pId || !pRank) return;
        if (pId === winRank.id) return;
        if (compareWeeklyAdjRank(winRank, pRank) <= 0) return;

        // Control group: if the winning adjustment ALSO chose '가볍게' targeting this exact mission, keep it paused
        if (winAdj.choice === '가볍게' && winAdj.targetMissionId && winAdj.targetMissionId === m.id) {
          m.paused_by_weekly_adj = true;
          m.paused_by_weekly_adj_id = winRank.id;
          m.paused_by_weekly_adj_week = winRank.week;
          m.paused_by_weekly_adj_rank_ms = winRank.scheduledAtMs;
          return;
        }

        // Preserve any subsequent manual parent edit or deletion
        const mTs = Date.parse(m.updated_at || '') || 0;
        const pAtTs = Date.parse(pAt || '') || 0;
        if (pAtTs > 0 && mTs > pAtTs) return;
        const man = manualEdits[m.id];
        if (man && (man.deleted || man.active === false)) {
          const manTs = Date.parse(man.updatedAt || '') || 0;
          if ((pAtTs > 0 && manTs >= pAtTs) || (pRank.scheduledAtMs > 0 && manTs >= pRank.scheduledAtMs)) {
            return;
          }
        }

        // Revert ONLY the losing weekly adjustment's pause effect deterministically
        m.active = true;
        clearMissionWeeklyAdjMeta(m);
        const baseTs = Math.max(mTs, Date.parse(winAdj.appliedAt || '') || 0);
        m.updated_at = baseTs > 0 ? new Date(baseTs + 1).toISOString() : new Date().toISOString();
        kidReverted++;
        totalReverted++;
      });

      if (kidReverted > 0 && s90.activePreset) {
        const activeReqCount = state.mission.filter((x) => x.kid_id === kid.id && x.active && !x.deleted && x.required).length;
        if (activeReqCount > 0) {
          const prevReq = Number(s90.activePreset.requiredMissionsPerDay) || activeReqCount;
          let nextReq = prevReq;
          if (winAdj.choice === '가볍게') {
            nextReq = Math.min(prevReq, activeReqCount);
          } else if (s90.activePreset.originalRequiredMissionsPerDay) {
            nextReq = Math.min(Number(s90.activePreset.originalRequiredMissionsPerDay), activeReqCount);
          } else if (prevReq < activeReqCount) {
            nextReq = activeReqCount;
          }
          if (nextReq !== prevReq) {
            s90.activePreset.requiredMissionsPerDay = nextReq;
            writeKidSeason90StateInMemory(kid.id, s90);
          }
        }
      }
    });
    return totalReverted;
  }

  function canonicalJsonForCompare(val) {
    if (val === null || val === undefined) return 'null';
    if (typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) return '[' + val.map((item) => canonicalJsonForCompare(item)).join(',') + ']';
    const keys = Object.keys(val).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJsonForCompare(val[k])).join(',') + '}';
  }

  function areAvatarStatesEquivalent(a, b) {
    if (String(a || '') === String(b || '')) return true;
    try {
      const pa = typeof a === 'string' ? (a ? JSON.parse(a) : null) : (a || null);
      const pb = typeof b === 'string' ? (b ? JSON.parse(b) : null) : (b || null);
      return canonicalJsonForCompare(pa) === canonicalJsonForCompare(pb);
    } catch (_) {
      return String(a || '') === String(b || '');
    }
  }

  function normalizeSheetBool(v) {
    return v === true || v === 'TRUE' || v === 'true';
  }

  function bumpIsoAfter(localIso, remoteIso) {
    const locMs = Date.parse(localIso || '') || 0;
    const remMs = Date.parse(remoteIso || '') || 0;
    const baseMs = Math.max(locMs, remMs);
    return baseMs > 0 ? new Date(baseMs + 1).toISOString() : new Date().toISOString();
  }

  // P1 (v2.7.17): Hydrate mission.required / day_card.required and explicit reopenSkippedCard transitions
  // from kid.avatar_state.season90 so Code.gs (8fa18cf) sync converges identically across devices A/B/C
  // without altering deployed Code.gs headers or CARD_RANK, and without ever reverting done/pending_review.
  function reconcileSyncedMetadata(homeId) {
    const kids = (Array.isArray(state.kid) ? state.kid : []).filter((k) => k && k.id && (!homeId || k.home_id === homeId));
    if (!kids.length) return 0;
    let touched = 0;
    kids.forEach((kid) => {
      const s90 = getKidSeason90State(kid.id);
      const reqMap = (s90 && s90.missionRequiredMap && typeof s90.missionRequiredMap === 'object') ? s90.missionRequiredMap : {};
      const reopenMap = (s90 && s90.reopenedCards && typeof s90.reopenedCards === 'object') ? s90.reopenedCards : {};
      const parentUndoMap = (s90 && s90.parentUndos && typeof s90.parentUndos === 'object') ? s90.parentUndos : {};

      const missionById = new Map();
      (Array.isArray(state.mission) ? state.mission : []).forEach((m) => {
        if (!m || !m.id || m.kid_id !== kid.id) return;
        missionById.set(m.id, m);
        const rec = reqMap[m.id];
        if (rec && typeof rec.required === 'boolean') {
          const recTs = Date.parse(rec.updatedAt || '') || 0;
          const mTs = Date.parse(m.updated_at || '') || 0;
          if (typeof m.required !== 'boolean' || (recTs > mTs && m.required !== rec.required)) {
            m.required = rec.required;
            touched++;
          }
        }
      });

      (Array.isArray(state.day_card) ? state.day_card : []).forEach((c) => {
        if (!c || !c.id || c.kid_id !== kid.id || c.deleted) return;
        if (typeof c.required !== 'boolean') {
          const linkedM = missionById.get(c.mission_id);
          const rec = reqMap[c.mission_id];
          if (linkedM && typeof linkedM.required === 'boolean') {
            c.required = linkedM.required;
            touched++;
          } else if (rec && typeof rec.required === 'boolean') {
            c.required = rec.required;
            touched++;
          }
        }
        // Only apply explicit reopen to cards currently 'skipped' (NEVER revert done/pending_review/running)
        if (c.status === 'skipped') {
          const rInfo = reopenMap[c.id];
          if (rInfo && rInfo.date === c.date && rInfo.reopenedAt) {
            const reopenTs = Date.parse(rInfo.reopenedAt) || 0;
            const cardTs = Date.parse(c.updated_at || '') || 0;
            if ((reopenTs > cardTs) || (reopenTs === cardTs && String(rInfo.reopenedAt) > String(c.updated_at || ''))) {
              c.status = 'planned';
              c.flipped = true;
              c.ended_at = '';
              c.paused_at = '';
              c.updated_at = rInfo.reopenedAt;
              touched++;
            }
          }
        }
        // P0 (v2.7.19): Apply explicit parent undo ONLY when linked to target completion timestamp & coin ledger
        // Stale planned cards NEVER have a valid parentUndo newer than done/pending_review, so they never overwrite completion.
        if (c.status === 'done' || c.status === 'pending_review') {
          let pu = parentUndoMap[c.id];
          // Older devices can strip parentUndos. Only a matching, fully reversed
          // latest award can establish a missing paid undo. Never infer from balance.
          if (!pu && c.status === 'done') {
            const awards = getCardEarnRows(kid.id, c.id);
            const last = awards[awards.length - 1];
            if (last && last.home_id === c.home_id && getNetCoinsForRef(kid.id, c.id) === 0) {
              const key = buildCardUndoCoinId(c.home_id, kid.id, c.date, last.id);
              const reversal = state.coin.find(row => row && row.id === key &&
                row.ref_id === c.id && row.home_id === c.home_id && row.kid_id === kid.id &&
                row.kind === 'cancel' && Number(row.delta) === -Number(last.delta));
              if (reversal && Date.parse(reversal.created_at) >= Date.parse(last.created_at)) {
                pu = {date:c.date, targetStatus:'planned', undoneAt:reversal.created_at, offsetCoinId:key};
              }
            }
          }
          if (pu && pu.date === c.date && pu.undoneAt) {
            const undoTs = Date.parse(pu.undoneAt) || 0;
            const doneTs = Math.max(Date.parse(c.ended_at || '') || 0, Date.parse(c.updated_at || '') || 0);
            const ledgerLinked = !pu.offsetCoinId || (Array.isArray(state.coin) && state.coin.some((co) => co && co.id === pu.offsetCoinId));
            const cardEarns = getCardEarnRows(kid.id, c.id);
            const latestEarn = cardEarns.length ? cardEarns[cardEarns.length - 1] : null;
            const roundMatches = !pu.targetEarnId || !latestEarn || (String(latestEarn.id) === String(pu.targetEarnId));
            const isNewer = (undoTs > doneTs) || (undoTs === doneTs && String(pu.undoneAt) > String(c.ended_at || c.updated_at || ''));
            if (isNewer && ledgerLinked && roundMatches) {
              if ((Date.parse(pu.reviewAt) || 0) > undoTs) {
                c.status = 'pending_review';
                c.flipped = true;
                c.ended_at = pu.reviewAt;
                c.paused_at = '';
                c.elapsed_sec = pu.reviewElapsed || 0;
                c.updated_at = pu.reviewAt;
              } else if (pu.targetStatus === 'running') {
                c.status = 'running';
                c.flipped = true;
                c.ended_at = '';
                c.paused_at = '';
                if (!c.started_at) c.started_at = pu.undoneAt;
                c.updated_at = pu.undoneAt;
              } else {
                c.status = 'planned';
                c.flipped = false;
                c.started_at = '';
                c.ended_at = '';
                c.paused_at = '';
                c.elapsed_sec = 0;
                c.updated_at = pu.undoneAt;
              }
              touched++;
            }
          }
        }
      });
    });
    return touched;
  }

  // Older clients normalize season90 but preserve other top-level avatar properties.
  // Keep a lossless compact copy in transport only. Never make synthetic coin rows.
  function encodeSyncAvatar(kid) {
    const av = parseAvatarState(kid.avatar_state);
    if (!av || !av.season90) return kid.avatar_state;
    const season = av.season90;
    const history = [];
    for (const [id, u] of Object.entries(season.parentUndos || {})) {
      const round = u.earnRound || 1;
      const earned = buildSeason90EventId('earn', kid.home_id, kid.id, u.date, round > 1 ? id + '_r' + round : id);
      const offset = buildCardUndoCoinId(kid.home_id, kid.id, u.date, earned);
      const time = str => str && Number.isFinite(Date.parse(str)) && new Date(str).toISOString() === str ? Date.parse(str) : str || '';
      history.push([id, u.date, u.targetStatus === 'running' ? 1 : 0, time(u.undoneAt), time(u.targetDoneAt),
        u.targetEarnId === earned ? round : u.targetEarnId || '', u.offsetCoinId === offset ? 1 : u.offsetCoinId || '', u.adjustCoin === false ? 0 : 1, ...(u.reviewAt ? [time(u.reviewAt),u.reviewElapsed] : [])]);
    }
    const req = season.missionRequiredMap || {}, retry = season.reopenedCards || {};
    if (!history.length && !Object.keys(req).length && !Object.keys(retry).length) return kid.avatar_state;
    const result = Object.assign({}, av, {missionSyncV1:[history,req,retry]});
    let json = JSON.stringify(result);
    if (json.length > 43000) {
      result.season90 = Object.assign({},season,{parentUndos:{}});
      json = JSON.stringify(result);
    }
    return json;
  }

  function decodeSyncAvatar(kid) {
    const av = parseAvatarState(kid.avatar_state);
    if (!av || !av.missionSyncV1) return;
    const [history,required,reopened] = av.missionSyncV1;
    if (!Array.isArray(history)) throw Error('Invalid mission history');
    const season = av.season90 || (av.season90 = {});
    const undos = new Map(Object.entries(season.parentUndos || {}));
    const iso = t => typeof t === 'number' ? new Date(t).toISOString() : t;
    for (const [id,date,running,when,done,award,offset,adjust,review,seconds] of history) {
      if (!id || !isValidLocalDateStr(date) || !Number.isFinite(Date.parse(iso(when)))) throw Error('Invalid mission decision');
      const current = undos.get(id);
      if (current && Date.parse(current.undoneAt) >= Date.parse(iso(when))) continue;
      const targetEarnId = typeof award === 'number'
        ? buildSeason90EventId('earn', kid.home_id, kid.id, date, award > 1 ? id + '_r' + award : id) : award;
      undos.set(id,{cardId:id,date,targetStatus:running?'running':'planned',undoneAt:iso(when),targetDoneAt:iso(done),
        targetEarnId,earnRound:targetEarnId ? parseCardEarnRound(targetEarnId) : 0,
        offsetCoinId:offset === 1 ? buildCardUndoCoinId(kid.home_id,kid.id,date,targetEarnId) : offset,adjustCoin:!!adjust,...(review ? {reviewAt:iso(review),reviewElapsed:seconds} : {})});
    }
    season.parentUndos = Object.fromEntries(undos);
    for (const [field,rows,key] of [['missionRequiredMap',required,'updatedAt'],['reopenedCards',reopened,'reopenedAt']]) {
      const merged = new Map(Object.entries(season[field] || {}));
      for (const [id,value] of Object.entries(rows || {})) {
        const existing = merged.get(id);
        if (!existing || Date.parse(value[key]) > (Date.parse(existing[key]) || 0)) merged.set(id,value);
      }
      season[field] = Object.fromEntries(merged);
    }
    delete av.missionSyncV1;
    kid.avatar_state = JSON.stringify(av);
  }

  async function sync(homeId) {
    if (isStorageWriteLocked()) return { ok: false, skipped: true, locked: true, status: getSyncStatus(homeId) };
    if (!homeId || !canSync(homeId) || syncingMap[homeId]) return { ok: false, skipped: true, status: getSyncStatus(homeId) };
    if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, offline: true, status: getSyncStatus(homeId) };

    syncingMap[homeId] = true;
    const hp = getHomePref(homeId);
    const url = hp.scriptUrl.trim();
    const code = hp.familyCode.trim();

    try {
      // P1 (v2.7.12): Pull-Merge-Push ensures offline/stale devices merge against live Code.gs state first
      // so a losing kid/mission row never overwrites a winning remote row before merging, and any post-merge
      // reconciled kid/mission state converges back onto Code.gs cleanly without changing Code.gs.
      const pullUrl = `${url}${url.includes('?') ? '&' : '?'}action=pull&home_id=${encodeURIComponent(homeId)}&code=${encodeURIComponent(code)}`;
      const pullRes = await fetch(pullUrl, { method: 'GET' });
      if (!pullRes.ok) throw new Error(`pull HTTP ${pullRes.status}`);
      const pullJson = await pullRes.json();
      if (!pullJson.ok) throw new Error(pullJson.error || 'pull failed');

      const remoteByTable = {};
      const syncTables = ['home', 'kid', 'mission', 'coin', 'day_card', 'reward', 'week', 'review', 'buddy'];
      if (pullJson.data && typeof pullJson.data === 'object') {
        syncTables.forEach((t) => {
          const rows = Array.isArray(pullJson.data[t]) ? pullJson.data[t] : [];
          const map = new Map();
          rows.forEach((r) => {
            if (!r || !r.id) return;
            const owner = t === 'home' ? r.id : r.home_id;
            if (homeId && owner !== homeId) return;
            if (t === 'kid') decodeSyncAvatar(r);
            map.set(r.id, r);
          });
          remoteByTable[t] = map;
          if (rows.length) mergeRecords(t, rows, homeId);
        });
        reconcileWeeklyAdjustmentMissions(homeId);
        reconcileSyncedMetadata(homeId);
      }

      const homeQueue = queue.filter((q) => q.home_id === homeId);
      const pushItems = [];
      const pushKeyIdx = new Map();
      const upsertPushItem = (table, row) => {
        if (!table || !row || !row.id) return;
        const cloned = JSON.parse(JSON.stringify(row));
        if (table === 'coin') {
          pushItems.push({ table, row: cloned });
          return;
        }
        const key = `${table}:${row.id}`;
        if (pushKeyIdx.has(key)) {
          pushItems[pushKeyIdx.get(key)] = { table, row: cloned };
        } else {
          pushKeyIdx.set(key, pushItems.length);
          pushItems.push({ table, row: cloned });
        }
      };

      // 1) Refresh queued items from post-merge local state so stale pre-pull snapshots are never pushed
      homeQueue.forEach((b) => {
        if (!b || !b.table || !b.row || !b.row.id) return;
        if (b.table === 'coin') {
          upsertPushItem(b.table, b.row);
          return;
        }
        const liveList = Array.isArray(state[b.table]) ? state[b.table] : [];
        const liveRow = liveList.find((x) => x && x.id === b.row.id);
        const targetRow = liveRow || b.row;
        const remMap = remoteByTable[b.table];
        const remRow = remMap ? remMap.get(targetRow.id) : null;
        if (b.table === 'kid' && remRow && !areAvatarStatesEquivalent(targetRow.avatar_state, remRow.avatar_state)) {
          if (String(targetRow.updated_at || '') <= String(remRow.updated_at || '')) {
            targetRow.updated_at = bumpIsoAfter(targetRow.updated_at, remRow.updated_at);
          }
        } else if (b.table === 'mission' && remRow) {
          const remActive = normalizeSheetBool(remRow.active);
          const remDeleted = normalizeSheetBool(remRow.deleted);
          if (Boolean(targetRow.active) !== remActive || Boolean(targetRow.deleted) !== remDeleted) {
            if (String(targetRow.updated_at || '') <= String(remRow.updated_at || '')) {
              targetRow.updated_at = bumpIsoAfter(targetRow.updated_at, remRow.updated_at);
            }
          }
        }
        upsertPushItem(b.table, targetRow);
      });

      // 2) Propagate post-merge converged kid/mission rows back to Code.gs whenever local merged state
      //    diverges from the server row (e.g. merged weeklyAdjEffects/winning goal or reconciled mission.active)
      const remKids = remoteByTable.kid || new Map();
      (Array.isArray(state.kid) ? state.kid : []).forEach((k) => {
        if (!k || !k.id || k.home_id !== homeId) return;
        const remK = remKids.get(k.id);
        if (!remK) return;
        if (!areAvatarStatesEquivalent(k.avatar_state, remK.avatar_state)) {
          if (String(k.updated_at || '') <= String(remK.updated_at || '')) {
            k.updated_at = bumpIsoAfter(k.updated_at, remK.updated_at);
          }
          upsertPushItem('kid', k);
        }
      });

      const remMissions = remoteByTable.mission || new Map();
      (Array.isArray(state.mission) ? state.mission : []).forEach((m) => {
        if (!m || !m.id || m.home_id !== homeId) return;
        const remM = remMissions.get(m.id);
        if (!remM) return;
        const remActive = normalizeSheetBool(remM.active);
        const remDeleted = normalizeSheetBool(remM.deleted);
        if (Boolean(m.active) !== remActive || Boolean(m.deleted) !== remDeleted) {
          if (String(m.updated_at || '') <= String(remM.updated_at || '')) {
            m.updated_at = bumpIsoAfter(m.updated_at, remM.updated_at);
          }
          upsertPushItem('mission', m);
        }
      });

      let syncServerTime = pullJson.serverTime || '';
      if (pushItems.length > 0) {
        for (const item of pushItems) {
          if (item.table !== 'kid') continue;
          item.row.avatar_state = encodeSyncAvatar(item.row);
          if (String(item.row.avatar_state || '').length > 49500) throw Error('기록이 동기화 용량을 초과했어요. 이 기기의 기록은 보관 중이에요.');
        }
        const pushRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'push', home_id: homeId, code,
            device: hp.deviceName || '우리 집 기기',
            items: pushItems
          })
        });
        if (!pushRes.ok) throw new Error(`push HTTP ${pushRes.status}`);
        const pushJson = await pushRes.json();
        if (!pushJson.ok) throw new Error(pushJson.error || 'push failed');
        if (pushJson.serverTime) syncServerTime = pushJson.serverTime;
        // A successful legacy POST can ignore a stale kid row. Verify decisions before dequeuing.
        const decisions = pushItems.filter(item => item.table === 'kid' && parseAvatarState(item.row.avatar_state)?.missionSyncV1);
        if (decisions.length) {
          const check = await fetch(pullUrl, {method:'GET',cache:'no-store'});
          const result = check.ok && await check.json();
          if (!result || !result.ok || !Array.isArray(result.data?.kid)) throw Error('저장 확인 대기 중');
          for (const {row} of decisions) {
            const saved = result.data.kid.find(k => k.home_id === homeId && k.id === row.id);
            if (!saved) throw Error('자녀 정보 저장 확인 대기 중');
            decodeSyncAvatar(saved);
            decodeSyncAvatar(row);
            const expected = parseAvatarState(row.avatar_state)?.season90 || {};
            const actual = parseAvatarState(saved.avatar_state)?.season90 || {};
            for (const [field,key] of [['parentUndos','undoneAt'],['missionRequiredMap','updatedAt'],['reopenedCards','reopenedAt']]) {
              for (const [id,entry] of Object.entries(expected[field] || {})) {
                const persisted = actual[field]?.[id];
                const missedReview = field === 'parentUndos' && entry.reviewAt &&
                  persisted?.undoneAt === entry.undoneAt && (Date.parse(persisted.reviewAt) || 0) < Date.parse(entry.reviewAt);
                if (missedReview || persisted == null || (Date.parse(persisted[key]) || 0) < (Date.parse(entry[key]) || 0))
                  throw Error('다른 기기의 변경과 겹쳐 다시 동기화할게요.');
              }
            }
          }
        }
        const sentIds = new Set(homeQueue.map((b) => b.queue_id));
        queue = queue.filter((q) => !sentIds.has(q.queue_id));
      }

      hp.lastSyncAt = syncServerTime || new Date().toISOString();
      hp.lastSyncError = '';
      hp.syncFailSince = '';
      if (!saveLocalOnly()) {
        const outstanding = new Set(queue.map(entry => entry.queue_id));
        queue = homeQueue.filter(entry => !outstanding.has(entry.queue_id)).concat(queue);
        throw Error('이 기기의 저장을 완료하지 못했어요. 다시 동기화해 주세요.');
      }
      syncingMap[homeId] = false;
      return { ok: true, status: getSyncStatus(homeId) };
    } catch (err) {
      hp.lastSyncError = String(err && err.message ? err.message : '동기화 실패');
      if (!hp.syncFailSince) hp.syncFailSince = new Date().toISOString();
      saveLocalOnly();
      syncingMap[homeId] = false;
      return { ok: false, error: hp.lastSyncError, status: getSyncStatus(homeId) };
    }
  }

  function ensureCurrentWeek(homeId) {
    const weekStart = getWeekStartStr(new Date());
    let wk = state.week.find((w) => w.week_id === weekStart && w.home_id === homeId);
    if (!wk) {
      const kids = getHomeKids(homeId);
      const sumBlocks = kids.reduce((s, k) => s + (Number(k.blocks_per_day) || 3), 0) || 3;
      wk = {
        id: `w_${weekStart}_${homeId}`, week_id: weekStart, home_id: homeId,
        start_date: weekStart, goal: sumBlocks * 4,
        reward_text: '주말 우리 집 보상', weekly_reward_cap: 2,
        updated_at: new Date().toISOString()
      };
      state.week.push(wk);
    }
    return wk;
  }

  function ensureTodayCards(kidId) {
    const kid = getKid(kidId);
    if (!kid) return [];
    const targetDt = new Date();
    const today = formatDateLocal(targetDt);
    const dayKey = getDayKey(targetDt);
    const nowIso = new Date().toISOString();
    // Apply any scheduled next-week adjustment when effectiveWeekStart has arrived
    applyPendingWeeklyAdjustmentsIfDue(kidId, today);
    reconcileSyncedMetadata(kid.home_id);

    // P1 (v2.7.5): Mid-day preset switch freezes today's existing day_card set until scheduleEffectiveDate
    const s90Freeze = getKidSeason90State(kidId);
    const existingTodayCards = state.day_card.filter((c) => c.kid_id === kidId && c.date === today && !c.deleted);
    if (
      s90Freeze && s90Freeze.activePreset &&
      isValidLocalDateStr(s90Freeze.activePreset.scheduleEffectiveDate) &&
      today < s90Freeze.activePreset.scheduleEffectiveDate &&
      existingTodayCards.length > 0
    ) {
      return existingTodayCards.sort((a, b) => (a.slot || 0) - (b.slot || 0));
    }

    // 오늘 요일에 활성화된 최신 부모 미션 템플릿 목록
    const templates = state.mission
      .filter((m) => m.kid_id === kidId && m.active && !m.deleted && String(m.days || '').split(',').map((s) => s.trim()).includes(dayKey))
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const tplMap = new Map(templates.map((m, idx) => [m.id, { m, slot: idx + 1 }]));

    const changed = [];
    let mutatedLocal = false;

    // 1) 삭제·비활성화·요일 제외된 미션의 'planned'(미진행) 카드는 오늘 목록에서 즉시 제거 (진행 중·완료 카드는 보존)
    for (let i = state.day_card.length - 1; i >= 0; i--) {
      const c = state.day_card[i];
      if (c.kid_id !== kidId || c.date !== today) continue;
      if (!tplMap.has(c.mission_id)) {
        if (c.status === 'planned') {
          state.day_card.splice(i, 1);
          mutatedLocal = true;
        }
      }
    }

    // 2) 기존 오늘 카드 중 수정된 미션(제목·설명·분·코인·순서) 즉시 동기화
    const existingByMission = new Map();
    state.day_card.forEach((c) => {
      if (c.kid_id !== kidId || c.date !== today) return;
      existingByMission.set(c.mission_id, c);
      const entry = tplMap.get(c.mission_id);
      if (!entry) return;
      const { m, slot } = entry;
      const nextMin = Number(m.minutes) || 15;
      const nextCoin = Number(m.coin != null ? m.coin : m.coin_value) || 1;
      const nextDetail = m.detail || '';
      const nextRequired = m.required !== false;
      if (c.status === 'planned') {
        if (c.title !== m.title || c.detail !== nextDetail || Number(c.minutes) !== nextMin || Number(c.coin_value) !== nextCoin || Number(c.slot) !== slot || (c.required !== false) !== nextRequired) {
          c.title = m.title;
          c.detail = nextDetail;
          c.minutes = nextMin;
          c.coin_value = nextCoin;
          c.slot = slot;
          c.required = nextRequired;
          c.updated_at = nowIso;
          changed.push({ table: 'day_card', row: c });
        }
      } else if (c.title !== m.title || c.detail !== nextDetail || Number(c.slot) !== slot || (c.required !== false) !== nextRequired) {
        c.title = m.title;
        c.detail = nextDetail;
        c.slot = slot;
        c.required = nextRequired;
        c.updated_at = nowIso;
        changed.push({ table: 'day_card', row: c });
      }
    });

    // 3) 새로 추가되거나 오늘 요일에 새로 켜진 미션 카드 즉시 생성
    templates.forEach((m, idx) => {
      if (existingByMission.has(m.id)) return;
      const row = {
        id: `dc_${today}_${kidId}_${m.id}`, home_id: kid.home_id, kid_id: kidId,
        date: today, slot: idx + 1, mission_id: m.id,
        title: m.title, detail: m.detail || '', minutes: Number(m.minutes) || 15, coin_value: Number(m.coin != null ? m.coin : m.coin_value) || 1,
        required: m.required !== false,
        status: 'planned', started_at: '', paused_ms: 0, paused_at: '', ended_at: '',
        flipped: false, updated_at: nowIso
      };
      state.day_card.push(row);
      changed.push({ table: 'day_card', row });
    });

    if (changed.length > 0) save(changed, kid.home_id);
    else if (mutatedLocal) saveLocalOnly();

    return state.day_card
      .filter((c) => c.kid_id === kidId && c.date === today)
      .sort((a, b) => (a.slot || 0) - (b.slot || 0));
  }

  // ---- 계산 함수 ----
  function getCoinBalance(kidId) {
    return getState().coin.filter((c) => c.kid_id === kidId).reduce((s, c) => s + (Number(c.delta) || 0), 0);
  }

  function getTodayCoins(kidId) {
    const today = formatDateLocal(new Date());
    return getState().coin
      .filter((c) => c.kid_id === kidId && c.kind !== 'spend' && formatDateLocal(c.created_at) === today)
      .reduce((s, c) => s + (Number(c.delta) || 0), 0);
  }

  function getWeekMissionCount(kidId, weekStartStr) {
    const start = weekStartStr || getWeekStartStr(new Date());
    const startDt = parseDateLocal(start).getTime();
    const endDt = startDt + 7 * 24 * 60 * 60 * 1000;
    const st = getState();
    const cardIds = new Set();
    const cardDays = new Set();
    st.day_card.forEach((c) => {
      if (c.kid_id !== kidId || (c.status !== 'done' && c.status !== 'pending_review') || !c.date || !c.id) return;
      const t = parseDateLocal(c.date).getTime();
      if (t >= startDt && t < endDt) { cardIds.add(c.id); cardDays.add(c.date); }
    });
    // Count minimum-only days once, without double-counting a mission day.
    const minDays = getMinimumDaysInWeek(kidId, startDt, endDt);
    let minCount = 0;
    minDays.forEach((day) => { if (!cardDays.has(day)) minCount += 1; });
    return cardIds.size + minCount;
  }

  function getMinimumDaysInWeek(kidId, startDt, endDt) {
    const days = new Set();
    getState().coin.forEach((c) => {
      if (c.kid_id !== kidId || c.kind !== 'minimum' || Number(c.delta) <= 0 || !c.ref_id) return;
      if (getNetCoinsForRef(kidId, c.ref_id) <= 0) return;
      const match = /^min_(\d{4}-\d{2}-\d{2})$/.exec(c.ref_id);
      const day = match ? match[1] : formatDateLocal(new Date(c.created_at));
      const t = parseDateLocal(day).getTime();
      if (t >= startDt && t < endDt) days.add(day);
    });
    // P1 (v2.7.5): Include 0C-capped minimum completion days so activity KPI is decoupled from coin payout
    const s90 = getKidSeason90State(kidId);
    if (s90 && s90.minDoneByDate) {
      Object.keys(s90.minDoneByDate).forEach((day) => {
        if (!s90.minDoneByDate[day] || !isValidLocalDateStr(day)) return;
        const t = parseDateLocal(day).getTime();
        if (t >= startDt && t < endDt) days.add(day);
      });
    }
    return days;
  }

  function getWeekCoins(kidId, weekStartStr) {
    return getWeekMissionCount(kidId, weekStartStr);
  }

  function getHomeWeekTotal(homeId, weekStartStr) {
    const kids = getHomeKids(homeId);
    return kids.reduce((sum, k) => sum + getWeekMissionCount(k.id, weekStartStr), 0);
  }

  function getActiveDaysInWeek(kidId, weekStartStr) {
    const start = weekStartStr || getWeekStartStr(new Date());
    const startDt = parseDateLocal(start).getTime();
    const endDt = startDt + 7 * 24 * 60 * 60 * 1000;
    const days = new Set();
    const st = getState();
    st.day_card.forEach((c) => {
      if (c.kid_id !== kidId) return;
      if (c.status !== 'done' && c.status !== 'pending_review') return;
      if (!c.date) return;
      const t = parseDateLocal(c.date).getTime();
      if (t >= startDt && t < endDt) days.add(c.date);
    });
    // A block coin is issued when approved, potentially in another week.
    // Use the dated card above, not the approval-time reward.
    getMinimumDaysInWeek(kidId, startDt, endDt).forEach((day) => days.add(day));
    return days.size;
  }

  function getKidLevel(kidId) {
    const kid = getKid(kidId);
    if (!kid) return { level: 0, name: '출발선', pct: 0, earned: 0, goal: 12 };
    const earned = getWeekCoins(kidId);
    const goal = Math.max(1, (Number(kid.blocks_per_day) || 3) * 4);
    const pct = Math.min(100, Math.round((earned / goal) * 100));
    let level = 0;
    if (pct >= 100) level = 3;
    else if (pct >= 70) level = 2;
    else if (pct >= 40) level = 1;
    const names = Array.isArray(kid.level_names) && kid.level_names.length >= 3 ? kid.level_names : ['씨앗', '성장', '마스터'];
    return { level, name: level === 0 ? '출발선' : names[level - 1], pct, earned, goal };
  }

  function getTodayMinimumDone(kidId) {
    const today = formatDateLocal(new Date());
    if (isMinimumDoneToday(kidId)) return true;
    return state.day_card.some((c) => c.kid_id === kidId && c.date === today && c.status === 'done');
  }

  function getPendingRewardCoinCost(kidId) {
    const kid = getKid(kidId);
    if (!kid) return 0;
    return getState().reward
      .filter((r) => r.home_id === kid.home_id && !r.deleted && r.status === 'requested' && r.requested_by === kidId)
      .reduce((sum, r) => sum + Math.max(0, Number(r.requested_coin || r.price) || 0), 0);
  }

  function getWeeklyRewardRequestCount(kidId) {
    const start = getWeekStartStr(new Date());
    const startDt = parseDateLocal(start).getTime();
    const endDt = startDt + 7 * 24 * 60 * 60 * 1000;
    const seen = new Set();
    let count = 0;
    getState().reward.forEach((r) => {
      if (r.requested_by === kidId && r.requested_at && (r.status === 'requested' || r.status === 'approved' || r.status === 'redeemed')) {
        const t = new Date(r.requested_at).getTime();
        if (t >= startDt && t < endDt) {
          const key = `${r.id}:${r.requested_at}`;
          if (!seen.has(key)) { seen.add(key); count++; }
        }
      }
      if (Array.isArray(r.request_history)) {
        r.request_history.forEach((h) => {
          if (!h || h.kid_id !== kidId || !h.requested_at) return;
          const t = new Date(h.requested_at).getTime();
          if (t >= startDt && t < endDt) {
            const key = `${r.id}:${h.requested_at}`;
            if (!seen.has(key)) { seen.add(key); count++; }
          }
        });
      }
    });
    return count;
  }

  function clampNegativeDelta(kidId, rawDelta) {
    const d = Math.trunc(Number(rawDelta) || 0);
    if (d >= 0) return d;
    const cur = getCoinBalance(kidId);
    if (cur <= 0) return 0;
    return -Math.min(cur, Math.abs(d));
  }

  function healNegativeCoinBalances() {
    if (!state || !Array.isArray(state.kid)) return false;
    let healed = false;
    state.kid.forEach((kid) => {
      const bal = getCoinBalance(kid.id);
      if (bal < 0) {
        const hp = getHomePref(kid.home_id);
        const row = {
          id: uid('coin'),
          home_id: kid.home_id,
          kid_id: kid.id,
          created_at: new Date().toISOString(),
          kind: 'bonus',
          delta: Math.abs(bal),
          ref_id: 'negative_balance_heal',
          note: `음수 코인 자동 보정 (${bal}→0)`,
          device: hp.deviceName || '우리 집 기기'
        };
        state.coin.push(row);
        save([{ table: 'coin', row }], kid.home_id);
        healed = true;
      }
    });
    return healed;
  }

  // 부모 코인 보정 (append-only: bonus +1 또는 cancel -1, 잔액 0 미만 차단)
  function appendParentCoin(homeId, kidId, kind, delta, note) {
    if (isStorageWriteLocked()) return null;
    if (isChildPairedDevice(homeId)) return null;
    const safeDelta = clampNegativeDelta(kidId, delta);
    if (!safeDelta) return null;
    const hp = getHomePref(homeId);
    const row = {
      id: uid('coin'),
      home_id: homeId,
      kid_id: kidId,
      created_at: new Date().toISOString(),
      kind: safeDelta < 0 ? 'cancel' : (kind === 'cancel' ? 'cancel' : 'bonus'),
      delta: safeDelta,
      ref_id: 'parent_adjust',
      note: (note || (safeDelta < 0 ? '부모 취소 보정' : '부모 보너스')).trim(),
      device: hp.deviceName || '부모 기기'
    };
    state.coin.push(row);
    save([{ table: 'coin', row }], homeId);
    return row;
  }

  function updateCard(cardId, patch) {
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card) return null;
    Object.assign(card, patch, { updated_at: new Date().toISOString() });
    save([{ table: 'day_card', row: card }], card.home_id);
    return card;
  }

  // v2.7.15 (Pillar B2): Re-challenge ONLY today's skipped card in-place (zero duplicate cards/logs/coins)
  function reopenSkippedCard(cardId) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const card = state.day_card.find((c) => c.id === cardId && !c.deleted);
    if (!card) return { ok: false, reason: 'card_not_found' };
    const today = formatDateLocal(new Date());
    if (card.date !== today) return { ok: false, reason: 'not_today_card' };
    if (card.status !== 'skipped') return { ok: false, reason: 'not_skipped_card', status: card.status };
    const kid = getKid(card.kid_id);
    const snap = Object.assign({}, card);
    const snapKidAv = kid ? kid.avatar_state : null;
    const snapKidUp = kid ? kid.updated_at : null;
    const snapQueueLen = queue.length;
    const reopenIso = bumpIsoAfter(new Date().toISOString(), snap.updated_at || '');
    card.status = 'planned';
    card.flipped = true;
    card.ended_at = '';
    card.paused_at = '';
    card.updated_at = reopenIso;
    const changedRows = [{ table: 'day_card', row: card }];
    if (kid) {
      const s90 = getKidSeason90State(kid.id);
      if (!s90.reopenedCards || typeof s90.reopenedCards !== 'object') s90.reopenedCards = {};
      s90.reopenedCards[card.id] = {
        date: card.date,
        reopenedAt: reopenIso,
        skippedAt: String(snap.updated_at || '')
      };
      writeKidSeason90StateInMemory(kid.id, s90);
      changedRows.push({ table: 'kid', row: kid });
    }
    const saved = save(changedRows, card.home_id);
    if (!saved) {
      Object.assign(card, snap);
      if (kid) {
        kid.avatar_state = snapKidAv;
        kid.updated_at = snapKidUp;
      }
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, card };
  }

  function getNetCoinsForRef(kidId, refId) {
    return state.coin
      .filter((c) => c.kid_id === kidId && c.ref_id === refId)
      .reduce((sum, c) => sum + (Number(c.delta) || 0), 0);
  }

  function parseCardEarnRound(coinId) {
    const m = /_r(\d+)$/.exec(String(coinId || ''));
    return m ? Number(m[1]) : 1;
  }

  function getCardEarnRows(kidId, cardId) {
    return (Array.isArray(state.coin) ? state.coin : [])
      .filter((c) => c && c.kid_id === kidId && c.ref_id === cardId && Number(c.delta) > 0)
      .sort((a, b) => {
        const rA = parseCardEarnRound(a.id);
        const rB = parseCardEarnRound(b.id);
        if (rA !== rB) return rA - rB;
        const tA = Date.parse(a.created_at || '') || 0;
        const tB = Date.parse(b.created_at || '') || 0;
        if (tA !== tB) return tA - tB;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
  }

  function buildCardUndoCoinId(homeId, kidId, cardDate, targetEarnId) {
    return buildSeason90EventId('undo', homeId, kidId, cardDate, targetEarnId);
  }

  function appendOffsetCoinRow(homeId, kidId, refId, delta, note, explicitId) {
    const safeDelta = clampNegativeDelta(kidId, delta);
    if (!safeDelta) return null;
    const rowId = explicitId ? String(explicitId).trim() : uid('coin');
    if (explicitId) {
      const existing = state.coin.find((c) => c && c.id === rowId);
      if (existing) return existing;
    }
    const hp = getHomePref(homeId);
    const row = {
      id: rowId,
      home_id: homeId,
      kid_id: kidId,
      created_at: new Date().toISOString(),
      kind: safeDelta < 0 ? 'cancel' : 'bonus',
      delta: safeDelta,
      ref_id: refId || 'parent_reset',
      note: (note || '부모 초기화 보정').trim(),
      device: hp.deviceName || '부모 기기'
    };
    state.coin.push(row);
    return row;
  }

  function submitCardForReview(cardId, elapsedSec) {
    if (isStorageWriteLocked()) return null;
    const card = state.day_card.find(c => c.id === cardId);
    if (!card || card.status === 'done') return null;
    if (card.status === 'pending_review') return card;
    const kid = getKid(card.kid_id);
    if (!kid) return null;
    const before = {...card}, previous = kid.avatar_state, prevUpdated = kid.updated_at;
    const av = parseAvatarState(previous) || {};
    const undo = av.season90?.parentUndos?.[cardId];
    const at = new Date(Math.max(Date.now(), (Date.parse(undo?.undoneAt) || 0) + 1)).toISOString();
    Object.assign(card,{status:'pending_review', flipped:true, ended_at:at, paused_at:'',
      elapsed_sec:Math.max(0, Math.round(Number(elapsedSec) || 0)), updated_at:at});
    const changed = [{table:'day_card',row:card}];
    if (undo) {
      // The legacy sheet still ranks a previous done row above a new submission.
      undo.reviewAt = at;
      undo.reviewElapsed = card.elapsed_sec;
      kid.avatar_state = JSON.stringify(av);
      kid.updated_at = at;
      changed.push({table:'kid',row:kid});
    }
    if (!save(changed,card.home_id)) {
      Object.assign(card,before);
      kid.avatar_state = previous;
      kid.updated_at = prevUpdated;
      return null;
    }
    return card;
  }

  const INTERNAL_PARENT_APPROVE_TOKEN = Symbol('tm_parent_approve');

  function previewCardReviewGrant(cardId) {
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card || card.status === 'done') return { ok: false, expected: 0, requested: 0, cappedByLimit: false };
    const requested = Math.round(Number(card.coin_value) || 0);
    if (requested <= 0) return { ok: false, expected: 0, requested: 0, cappedByLimit: false };
    const cardDate = String(card.date || formatDateLocal(new Date()));
    const netForCard = getNetCoinsForRef(card.kid_id, card.id);
    if (netForCard > 0) {
      return { ok: true, expected: 0, requested, cappedByLimit: false, alreadyGranted: true };
    }
    const s90Prev = getKidSeason90State(card.kid_id);
    const isPreSeasonPrev = Boolean(s90Prev.optedIn && s90Prev.startDate && cardDate < s90Prev.startDate);
    const allowed = isPreSeasonPrev ? requested : computeAllowedSeason90Earn(card.kid_id, cardDate, requested, 'block');
    return { ok: true, expected: allowed, requested, cappedByLimit: allowed < requested, preSeason: isPreSeasonPrev };
  }

  function approveCardReview(cardId) {
    if (isStorageWriteLocked()) return null;
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card || card.status !== 'pending_review') return null;
    if (isChildPairedDevice(card.home_id)) return null;
    return _completeCardInternal(cardId, undefined, INTERNAL_PARENT_APPROVE_TOKEN);
  }

  function rejectCardReview(cardId) {
    const card = state.day_card.find(c => c.id === cardId);
    if (!card || card.status !== 'pending_review' || isChildPairedDevice(card.home_id)) return null;
    return setCardStatusByParent(cardId, 'ready', false);
  }

  function updateReward(rewardId, homeId, patch) {
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId);
    if (!reward) return null;
    if (patch.name !== undefined) reward.name = String(patch.name).trim() || reward.name;
    // v2.7.8: Freeze reward price while a kid's request is pending approval
    if (patch.price !== undefined && reward.status !== 'requested') {
      reward.price = Math.max(1, Math.round(Number(patch.price) || 1));
    }
    if (patch.target_kid_id !== undefined) reward.target_kid_id = patch.target_kid_id || 'all';
    reward.updated_at = new Date().toISOString();
    save([{ table: 'reward', row: reward }], homeId);
    return reward;
  }

  function deleteMission(missionId, homeId) {
    const mission = state.mission.find((m) => m.id === missionId && m.home_id === homeId);
    if (!mission) return false;
    const nowIso = new Date().toISOString();
    mission.deleted = true;
    mission.active = false;
    clearMissionWeeklyAdjMeta(mission);
    mission.updated_at = nowIso;
    const today = formatDateLocal(new Date());
    for (let i = state.day_card.length - 1; i >= 0; i--) {
      const c = state.day_card[i];
      if (c.home_id === homeId && c.mission_id === missionId && c.date === today && c.status === 'planned') {
        state.day_card.splice(i, 1);
      }
    }
    return save([{ table: 'mission', row: mission }], homeId);
  }

  function deleteReward(rewardId, homeId) {
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId);
    if (!reward) return false;
    reward.deleted = true;
    reward.status = 'deleted';
    reward.updated_at = new Date().toISOString();
    return save([{ table: 'reward', row: reward }], homeId);
  }

  function setKidPraise(kidId, message) {
    const kid = getKid(kidId);
    if (!kid) return null;
    const nowIso = new Date().toISOString();
    kid.praise_msg = String(message || '').trim();
    kid.praise_at = kid.praise_msg ? nowIso : '';
    kid.updated_at = nowIso;
    save([{ table: 'kid', row: kid }], kid.home_id);
    return kid;
  }

  function _completeCardInternal(cardId, elapsedSec, approveToken) {
    if (isStorageWriteLocked()) return null;
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card || card.status === 'done') return null;
    const isParentApproval = approveToken === INTERNAL_PARENT_APPROVE_TOKEN;
    if (card.status === 'pending_review' && !isParentApproval) {
      // Direct completion cannot bypass pending_review on child devices
      if (isChildPairedDevice(card.home_id)) return null;
    }
    const kid = getKid(card.kid_id);
    if (!kid) return null;
    const todayStr = formatDateLocal(new Date());
    const cardDate = String(card.date || todayStr);
    if (!isValidLocalDateStr(cardDate)) return null;
    // Strict date boundary: direct completion must be actual today; parent approval allows verified original card.date <= today
    if (isParentApproval) {
      if (cardDate > todayStr) return null;
    } else {
      if (cardDate !== todayStr) return null;
    }
    const s90 = getKidSeason90State(card.kid_id);
    const isPreSeasonCard = Boolean(s90.optedIn && s90.startDate && cardDate < s90.startDate);
    if (isPreSeasonCard && !isParentApproval) return null;
    if (card.mission_id) {
      const mExists = state.mission.some((m) => m.id === card.mission_id && m.home_id === card.home_id);
      if (!mExists) return null;
    }
    const rawCoinVal = Number(card.coin_value);
    if (!Number.isFinite(rawCoinVal) || !Number.isInteger(rawCoinVal) || rawCoinVal <= 0) return null;
    const requestedCoins = rawCoinVal;

    const snapCard = Object.assign({}, card);
    const snapCoinLen = state.coin.length;
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;

    const activeUndo = s90 && s90.parentUndos && s90.parentUndos[card.id] ? s90.parentUndos[card.id] : null;
    const activeUndoMs = activeUndo && activeUndo.undoneAt ? (Date.parse(activeUndo.undoneAt) || 0) : 0;
    const nowMs = Math.max(Date.now(), activeUndoMs + 1, (Date.parse(activeUndo?.reviewAt) || 0) + 1);
    const nowIso = new Date(nowMs).toISOString();
    card.status = 'done'; card.flipped = true; card.ended_at = nowIso; card.paused_at = ''; card.updated_at = nowIso;
    if (elapsedSec !== undefined && elapsedSec !== null) {
      card.elapsed_sec = Math.max(0, Math.round(Number(elapsedSec) || 0));
    }
    const hp = getHomePref(card.home_id);
    const netForCard = getNetCoinsForRef(card.kid_id, card.id);
    const existingEarns = getCardEarnRows(card.kid_id, card.id);
    const maxEarnRound = existingEarns.reduce((mx, r) => Math.max(mx, parseCardEarnRound(r.id)), 0);
    const nextRound = existingEarns.length > 0 ? (maxEarnRound + 1) : 1;
    const earnKey = nextRound <= 1 ? card.id : `${card.id}_r${nextRound}`;
    const evId = buildSeason90EventId('earn', card.home_id, card.kid_id, cardDate, earnKey);
    const alreadyById = state.coin.some((c) => c.id === evId);
    let coinRow = null;
    let cappedByLimit = false;
    let granted = 0;

    if (netForCard <= 0 && !alreadyById) {
      const allowed = isPreSeasonCard ? requestedCoins : computeAllowedSeason90Earn(card.kid_id, cardDate, requestedCoins, 'block');
      if (allowed < requestedCoins) cappedByLimit = true;
      if (allowed > 0) {
        coinRow = {
          id: evId, home_id: card.home_id, kid_id: card.kid_id,
          created_at: nowIso, kind: 'block', delta: allowed,
          ref_id: card.id, note: card.title, device: hp.deviceName || '우리 집 기기',
          meta_date: cardDate
        };
        state.coin.push(coinRow);
        granted = allowed;
      }
    }

    const s90Changed = recordSeason90ActivityStamp(card.kid_id, cardDate, 'card');
    const changes = [{ table: 'day_card', row: card }];
    if (coinRow) changes.push({ table: 'coin', row: coinRow });
    if (s90Changed) changes.push({ table: 'kid', row: kid });

    const saved = save(changes, card.home_id);
    if (!saved) {
      Object.assign(card, snapCard);
      state.coin.length = snapCoinLen;
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return null;
    }
    return { card, coin: coinRow, granted, requested: requestedCoins, cappedByLimit, stampDate: cardDate, stampRecorded: s90Changed };
  }

  function completeCard(cardId, elapsedSec) {
    return _completeCardInternal(cardId, elapsedSec, null);
  }

  function isMinimumDoneToday(kidId) {
    const todayStr = formatDateLocal(new Date());
    const minRef = `min_${todayStr}`;
    if (getNetCoinsForRef(kidId, minRef) > 0) return true;
    const s90 = getKidSeason90State(kidId);
    return Boolean(s90.minDoneByDate && s90.minDoneByDate[todayStr]);
  }

  function completeMinimum(kidId) {
    if (isStorageWriteLocked()) return null;
    const kid = getKid(kidId);
    if (!kid) return null;
    const targetDate = formatDateLocal(new Date());
    const s90 = getKidSeason90State(kidId);
    if (s90.optedIn && s90.startDate && targetDate < s90.startDate) return { ok: false, reason: 'before_season_start' };

    const minRef = `min_${targetDate}`;
    const evId = buildSeason90EventId('min', kid.home_id, kidId, targetDate, minRef);
    const alreadyMinDone = getNetCoinsForRef(kidId, minRef) > 0 || state.coin.some((c) => c.id === evId) || Boolean(s90.minDoneByDate && s90.minDoneByDate[targetDate]);
    if (alreadyMinDone) {
      return { already: true, granted: 0, requested: 1, cappedByLimit: false };
    }
    const allowed = computeAllowedSeason90Earn(kidId, targetDate, 1, 'minimum');
    const snapCoinLen = state.coin.length;
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;

    const hp = getHomePref(kid.home_id);
    let row = null;
    let granted = 0;
    const changes = [];
    if (allowed > 0) {
      row = {
        id: evId, home_id: kid.home_id, kid_id: kidId,
        created_at: new Date().toISOString(), kind: 'minimum', delta: allowed,
        ref_id: minRef, note: `최소선 (${kid.min_minutes}분)`, device: hp.deviceName || '우리 집 기기',
        meta_date: targetDate
      };
      state.coin.push(row);
      changes.push({ table: 'coin', row });
      granted = allowed;
    }
    // Always persist today's minimum completion flag so 0C cap days don't re-trigger celebration or stay clickable
    if (!s90.minDoneByDate || typeof s90.minDoneByDate !== 'object') s90.minDoneByDate = {};
    s90.minDoneByDate[targetDate] = true;
    writeKidSeason90StateInMemory(kidId, s90);
    const s90Changed = recordSeason90ActivityStamp(kidId, targetDate, 'minimum');
    changes.push({ table: 'kid', row: kid });

    const saved = save(changes, kid.home_id);
    if (!saved) {
      state.coin.length = snapCoinLen;
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return null;
    }
    return { already: false, coin: row, granted, requested: 1, cappedByLimit: allowed === 0, stampDate: targetDate, stampRecorded: s90Changed };
  }

  // v2.7.15 (Pillar A): All paid studio purchases & gacha are unified in Market (#/k5) only
  const CLASSIC_STUDIO_CATALOG = {
    hats: [
      { id: 'none', name: '장식 없음', ico: '➖', price: 0 },
      { id: 'crown', name: '미니 로열 티아라', ico: '👑', price: 0 },
      { id: 'halo', name: '별빛 홀로 헤일로', ico: '😇', price: 10 },
      { id: 'catears', name: '네온 홀로 캣이어', ico: '🐱', price: 12 },
      { id: 'ribbon', name: '스타라이트 헤어핀', ico: '🎀', price: 10 },
      { id: 'wings_hair', name: '엔젤 미니 날개핀', ico: '🕊️', price: 12 },
      { id: 'devil_horns', name: '네온 데빌 혼', ico: '😈', price: 14 },
      { id: 'star_orbit', name: '코스믹 별자리 링', ico: '🌟', price: 16 },
      { id: 'cyber_visor', name: '홀로 사이버 고글', ico: '🥽', price: 14 }
    ],
    filters: [
      { id: 'original', name: '오리지널', ico: '🎨', price: 0 },
      { id: 'neon_cyber', name: '네온 사이버', ico: '💠', price: 0 },
      { id: 'pastel_dream', name: '파스텔 드림', ico: '🌸', price: 0 },
      { id: 'golden_hero', name: '골든 히어로', ico: '🌟', price: 0 },
      { id: 'midnight_violet', name: '미드나잇 퍼플', ico: '🔮', price: 8 },
      { id: 'sunset_warm', name: '노을 감성 필름', ico: '🌇', price: 8 },
      { id: 'emerald_aura', name: '에메랄드 민트', ico: '🍃', price: 8 },
      { id: 'crimson_blaze', name: '크림슨 블레이즈', ico: '🔥', price: 10 }
    ],
    auras: [
      { id: 'none', name: '오라 없음', ico: '⭕', price: 0 },
      { id: 'cyber_ring', name: '홀로그램 링', ico: '💠', price: 0 },
      { id: 'gold_burst', name: '골드 스타버스트', ico: '✨', price: 14 },
      { id: 'neon_wings', name: '네온 에너지 윙', ico: '⚡', price: 18 },
      { id: 'sakura_swirl', name: '벚꽃 소용돌이', ico: '🌸', price: 16 },
      { id: 'lightning_field', name: '번개 스파크 필드', ico: '🌩️', price: 18 },
      { id: 'galaxy_orbit', name: '은하수 행성 궤도', ico: '🪐', price: 20 },
      { id: 'heart_aura', name: '하트 버블 오라', ico: '💖', price: 14 },
      { id: 'frost_crystal', name: '아이스 크리스탈', ico: '❄️', price: 16 }
    ],
    rooms: [
      { id: 'loft', name: '노을 다락방', sub: '감성 로파이 스튜디오', ico: '🏠', price: 0, asset: 'assets/avatar/img_08.webp' },
      { id: 'cyber', name: '네온 사이버 아지트', sub: '하이테크 게이밍 베이스', ico: '🌆', price: 15, asset: 'assets/avatar/img_09.webp' },
      { id: 'star', name: '별빛 옥상 천문대', sub: '은하수 & 망원경 루프탑', ico: '🔭', price: 20, asset: 'assets/avatar/img_10.webp' },
      { id: 'blossom', name: '벚꽃 하늘 테라스', sub: '오션뷰 벚꽃 루프탑', ico: '🌸', price: 25, asset: 'assets/avatar/img_11.webp' }
    ],
    props: [
      { id: 'shelf', name: '네온 트로피 선반', desc: '왼쪽 벽 · LED 장식장', ico: '🏆', price: 0 },
      { id: 'frame', name: '별빛 감성 액자', desc: '오른쪽 벽 · 달빛 프레임', ico: '🖼️', price: 10 },
      { id: 'beanbag', name: '포근한 빈백 소파', desc: '왼쪽 바닥 · 별 쿠션', ico: '🛋️', price: 14 },
      { id: 'globe', name: '홀로그램 지구본', desc: '오른쪽 바닥 · 행성 스탠드', ico: '🌍', price: 12 },
      { id: 'garland', name: '별빛 페어리 전구', desc: '천장 상단 · 감성 조명', ico: '💡', price: 10 },
      { id: 'neon_sign', name: 'LEVEL UP 네온사인', desc: '왼쪽 상단 · 네온 간판', ico: '⚡', price: 15 },
      { id: 'speaker', name: '네온 비트 스피커', desc: '왼쪽 바닥 · 펄스 우퍼', ico: '🔊', price: 12 },
      { id: 'crystal_lamp', name: '달빛 크리스탈 램프', desc: '오른쪽 바닥 · 보름달 무드등', ico: '🌕', price: 14 }
    ],
    pets: [
      { id: 'star_fox', name: '별빛 아기 여우', desc: '콩콩 뛰는 별빛 파트너', ico: '🦊', price: 0, asset: 'assets/avatar/img_12.webp' },
      { id: 'cyber_cat', name: '사이버 네온 고양이', desc: '둥둥 떠다니는 냥이', ico: '🐱', price: 14, asset: 'assets/avatar/img_13.webp' },
      { id: 'cloud_pup', name: '구름 골든 강아지', desc: '꼬리 흔드는 활발 댕댕이', ico: '🐶', price: 14, asset: 'assets/avatar/img_14.webp' },
      { id: 'none', name: '펫 휴식 중', desc: '캐릭터만 단독 표시', ico: '💤', price: 0 }
    ]
  };
  const CLASSIC_CATEGORY_META = {
    hats: { label: '옷·장식', ownedKey: 'ownedHats', equipKey: 'hatId', defaults: ['none', 'crown', 'halo'] },
    filters: { label: '필터', ownedKey: 'ownedFilters', equipKey: 'filterId', defaults: ['original', 'neon_cyber', 'pastel_dream', 'golden_hero'] },
    auras: { label: '오라', ownedKey: 'ownedAuras', equipKey: 'auraId', defaults: ['none', 'cyber_ring'] },
    rooms: { label: '비밀기지 배경', ownedKey: 'ownedRooms', equipKey: 'roomId', defaults: ['loft'] },
    props: { label: '비밀기지 소품', ownedKey: 'ownedProps', equipKey: 'placedProps', defaults: ['shelf'], isMulti: true },
    pets: { label: '펫', ownedKey: 'ownedPets', equipKey: 'petId', defaults: ['star_fox', 'none'] }
  };
  const CLASSIC_GACHA_PRICE = 10;
  const _classicTxInFlight = new Set();

  function getClassicStudioCatalog() {
    return CLASSIC_STUDIO_CATALOG;
  }

  function _normalizeClassicAvatarState(rawAv) {
    const base = (rawAv && typeof rawAv === 'object' && !Array.isArray(rawAv)) ? Object.assign({}, rawAv) : {};
    Object.keys(CLASSIC_CATEGORY_META).forEach((cat) => {
      const m = CLASSIC_CATEGORY_META[cat];
      const arr = Array.isArray(base[m.ownedKey]) ? base[m.ownedKey].slice() : m.defaults.slice();
      m.defaults.forEach((dId) => { if (!arr.includes(dId)) arr.push(dId); });
      base[m.ownedKey] = Array.from(new Set(arr));
    });
    if (!Array.isArray(base.placedProps)) base.placedProps = ['shelf'];
    if (!base.hatId) base.hatId = 'none';
    if (!base.filterId) base.filterId = 'original';
    if (!base.auraId) base.auraId = 'cyber_ring';
    if (!base.roomId) base.roomId = 'loft';
    if (!base.petId) base.petId = 'star_fox';
    if (!Array.isArray(base.classicPurchaseHistory)) base.classicPurchaseHistory = [];
    if (!Array.isArray(base.processedRequestIds)) base.processedRequestIds = [];
    return base;
  }

  function getKidClassicStudioState(kidId) {
    const kid = getKid(kidId);
    const parsed = kid ? parseAvatarState(kid.avatar_state) : null;
    return _normalizeClassicAvatarState(parsed);
  }

  function equipClassicStudioItem(kidId, category, itemId) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const meta = CLASSIC_CATEGORY_META[category];
    const list = CLASSIC_STUDIO_CATALOG[category];
    if (!meta || !list) return { ok: false, reason: 'invalid_category' };
    const item = list.find((x) => x.id === itemId);
    if (!item) return { ok: false, reason: 'item_not_found' };
    const av = getKidClassicStudioState(kidId);
    if (!av[meta.ownedKey].includes(itemId)) {
      return { ok: false, reason: 'not_owned', message: '아직 보유하지 않은 아이템이에요.' };
    }
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    if (meta.isMulti) {
      if (av.placedProps.includes(itemId)) av.placedProps = av.placedProps.filter((x) => x !== itemId);
      else av.placedProps.push(itemId);
    } else {
      av[meta.equipKey] = itemId;
    }
    av.updatedAt = Date.now();
    av.avatar_rev = (Number(av.avatar_rev) || 0) + 1;
    kid.avatar_state = JSON.stringify(av);
    kid.updated_at = new Date().toISOString();
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, category, itemId, item, equipped: meta.isMulti ? av.placedProps.includes(itemId) : av[meta.equipKey] === itemId };
  }

  function purchaseClassicStudioItem(kidId, category, itemId, opts) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const meta = CLASSIC_CATEGORY_META[category];
    const list = CLASSIC_STUDIO_CATALOG[category];
    if (!meta || !list) return { ok: false, reason: 'invalid_category' };
    const item = list.find((x) => x.id === itemId);
    if (!item) return { ok: false, reason: 'item_not_found' };
    if (item.price <= 0) return { ok: false, reason: 'not_paid_item' };

    const reqId = (opts && opts.requestId) ? String(opts.requestId).trim() : '';
    const lockKey = `${kidId}:classic:${category}:${itemId}:${reqId || 'default'}`;
    if (_classicTxInFlight.has(lockKey)) {
      return { ok: false, duplicate: true, reason: 'in_flight', message: '이미 결제가 진행 중이에요.' };
    }
    _classicTxInFlight.add(lockKey);
    try {
      const av = getKidClassicStudioState(kidId);
      const evId = buildSeason90EventId('cbuy', kid.home_id, kidId, category, itemId);
      if (reqId && av.processedRequestIds.includes(reqId)) {
        return { ok: false, duplicate: true, reason: 'duplicate_request', message: '이미 처리된 구매 요청이에요.' };
      }
      if (av[meta.ownedKey].includes(itemId) || state.coin.some((c) => c.id === evId)) {
        return { ok: false, duplicate: true, reason: 'already_owned', message: '이미 보유한 아이템이에요.' };
      }
      if (canSync(kid.home_id)) {
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        return {
          ok: false, blocked: true,
          reason: isOffline ? 'offline_sync_purchase_blocked' : 'sync_atomic_purchase_unsupported',
          message: isOffline
            ? '오프라인 상태에서는 동기화 가정의 유료 구매를 확정할 수 없어요. 잔액과 소유권은 그대로 유지됩니다.'
            : '동기화 연결 가정에서는 다기기 동시 구매 충돌을 막기 위해 유료 구매가 차단됩니다. 보유 아이템 착용·미리보기는 그대로 사용할 수 있어요.'
        };
      }
      const balance = getCoinBalance(kidId);
      if (balance < item.price) {
        return { ok: false, reason: 'insufficient_balance', balance, price: item.price, message: `코인이 부족해요 (${item.price}C 필요, 현재 ${balance}C)` };
      }

      const snapCoinLen = state.coin.length;
      const snapAvatar = kid.avatar_state;
      const snapQueueLen = queue.length;
      const nowIso = new Date().toISOString();
      const hp = getHomePref(kid.home_id);
      const coinRow = {
        id: evId, home_id: kid.home_id, kid_id: kidId,
        created_at: nowIso, kind: 'classic_buy',
        delta: -item.price, ref_id: `classic:${category}:${itemId}`,
        note: `클래식 스튜디오: ${item.name}`, device: hp.deviceName || '우리 집 기기'
      };
      state.coin.push(coinRow);
      av[meta.ownedKey].push(itemId);
      if (!opts || opts.autoEquip !== false) {
        if (meta.isMulti) {
          if (!av.placedProps.includes(itemId)) av.placedProps.push(itemId);
        } else {
          av[meta.equipKey] = itemId;
        }
      }
      av.classicPurchaseHistory.push({
        requestId: reqId || evId,
        kind: 'item',
        category,
        itemId,
        name: item.name,
        price: item.price,
        at: nowIso
      });
      if (reqId) av.processedRequestIds.push(reqId);
      av.updatedAt = Date.now();
      av.avatar_rev = (Number(av.avatar_rev) || 0) + 1;
      kid.avatar_state = JSON.stringify(av);
      kid.updated_at = nowIso;

      const saved = save([{ table: 'coin', row: coinRow }, { table: 'kid', row: kid }], kid.home_id);
      if (!saved) {
        state.coin.length = snapCoinLen;
        kid.avatar_state = snapAvatar;
        queue.length = snapQueueLen;
        return { ok: false, reason: 'save_failed', rolledBack: true, message: '저장에 실패해 코인과 소유권을 원래대로 되돌렸어요.' };
      }
      return { ok: true, category, itemId, item, spent: item.price, balanceAfter: getCoinBalance(kidId), eventId: evId, requestId: reqId || evId };
    } finally {
      _classicTxInFlight.delete(lockKey);
    }
  }

  function rollClassicStudioGacha(kidId, opts) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const reqId = (opts && opts.requestId) ? String(opts.requestId).trim() : uid('gacha');
    const lockKey = `${kidId}:gacha:${reqId}`;
    if (_classicTxInFlight.has(lockKey)) {
      return { ok: false, duplicate: true, reason: 'in_flight', message: '뽑기가 이미 진행 중이에요.' };
    }
    _classicTxInFlight.add(lockKey);
    try {
      const av = getKidClassicStudioState(kidId);
      const evId = buildSeason90EventId('cgacha', kid.home_id, kidId, 'gacha', reqId);
      if (av.processedRequestIds.includes(reqId) || state.coin.some((c) => c.id === evId)) {
        return { ok: false, duplicate: true, reason: 'duplicate_request', message: '이미 처리된 뽑기 요청이에요.' };
      }
      const gachaCats = ['hats', 'filters', 'props', 'auras', 'pets'];
      const pool = [];
      gachaCats.forEach((cat) => {
        const meta = CLASSIC_CATEGORY_META[cat];
        CLASSIC_STUDIO_CATALOG[cat].forEach((item) => {
          if (!av[meta.ownedKey].includes(item.id)) pool.push({ category: cat, meta, item });
        });
      });
      if (!pool.length) {
        return { ok: false, reason: 'all_owned', message: '모든 꾸미기 아이템과 펫을 이미 다 모았어요!' };
      }
      if (canSync(kid.home_id)) {
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        return {
          ok: false, blocked: true,
          reason: isOffline ? 'offline_sync_purchase_blocked' : 'sync_atomic_purchase_unsupported',
          message: isOffline
            ? '오프라인 상태에서는 동기화 가정의 뽑기 결제를 확정할 수 없어요.'
            : '동기화 연결 가정에서는 다기기 충돌 방지를 위해 뽑기 결제가 차단됩니다.'
        };
      }
      const balance = getCoinBalance(kidId);
      if (balance < CLASSIC_GACHA_PRICE) {
        return { ok: false, reason: 'insufficient_balance', balance, price: CLASSIC_GACHA_PRICE, message: `뽑기에는 ${CLASSIC_GACHA_PRICE}C가 필요해요 (현재 ${balance}C)` };
      }

      const pickIdx = (opts && typeof opts.deterministicIndex === 'number')
        ? Math.abs(Math.trunc(opts.deterministicIndex)) % pool.length
        : Math.floor(Math.random() * pool.length);
      const pick = pool[pickIdx];

      const snapCoinLen = state.coin.length;
      const snapAvatar = kid.avatar_state;
      const snapQueueLen = queue.length;
      const nowIso = new Date().toISOString();
      const hp = getHomePref(kid.home_id);
      const coinRow = {
        id: evId, home_id: kid.home_id, kid_id: kidId,
        created_at: nowIso, kind: 'classic_gacha',
        delta: -CLASSIC_GACHA_PRICE, ref_id: `classic:gacha:${pick.category}:${pick.item.id}`,
        note: `클래식 미스터리 뽑기: ${pick.item.name}`, device: hp.deviceName || '우리 집 기기'
      };
      state.coin.push(coinRow);
      av[pick.meta.ownedKey].push(pick.item.id);
      if (pick.meta.isMulti) {
        if (!av.placedProps.includes(pick.item.id)) av.placedProps.push(pick.item.id);
      } else {
        av[pick.meta.equipKey] = pick.item.id;
      }
      av.classicPurchaseHistory.push({
        requestId: reqId,
        kind: 'gacha',
        category: pick.category,
        itemId: pick.item.id,
        name: pick.item.name,
        price: CLASSIC_GACHA_PRICE,
        at: nowIso
      });
      av.processedRequestIds.push(reqId);
      av.updatedAt = Date.now();
      av.avatar_rev = (Number(av.avatar_rev) || 0) + 1;
      kid.avatar_state = JSON.stringify(av);
      kid.updated_at = nowIso;

      const saved = save([{ table: 'coin', row: coinRow }, { table: 'kid', row: kid }], kid.home_id);
      if (!saved) {
        state.coin.length = snapCoinLen;
        kid.avatar_state = snapAvatar;
        queue.length = snapQueueLen;
        return { ok: false, reason: 'save_failed', rolledBack: true, message: '저장에 실패해 뽑기를 원래대로 되돌렸어요.' };
      }
      return { ok: true, category: pick.category, itemId: pick.item.id, item: pick.item, spent: CLASSIC_GACHA_PRICE, balanceAfter: getCoinBalance(kidId), eventId: evId, requestId: reqId };
    } finally {
      _classicTxInFlight.delete(lockKey);
    }
  }

  // v2.7.15 (Pillar A): Legacy studio direct coin spend is permanently blocked (Market #/k5 is the sole payment path)
  function spendLegacyAvatarCoin(kidId, amount, note) {
    const kid = getKid(kidId);
    if (kid && canSync(kid.home_id)) {
      return {
        ok: false,
        blocked: true,
        reason: 'sync_atomic_purchase_unsupported',
        message: '동기화 가정에서는 유료 구매가 차단되며, 모든 유료 구매는 마켓(#/k5)에서만 진행할 수 있어요.'
      };
    }
    return {
      ok: false,
      blocked: true,
      reason: 'market_only_purchase',
      message: '꾸미기 아이템 구매와 뽑기는 마켓(#/k5)에서만 진행할 수 있어요.'
    };
  }

  function restoreObjectInPlace(target, snap) {
    if (!target || !snap) return;
    Object.keys(target).forEach((k) => {
      if (!Object.prototype.hasOwnProperty.call(snap, k)) delete target[k];
    });
    Object.assign(target, snap);
  }

  function requestReward(rewardId, kidId) {
    if (isStorageWriteLocked()) {
      return {
        ok: false,
        reasonCode: 'storage_locked',
        reason: '저장소 보호 잠금 상태라 신청을 저장할 수 없어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: false,
        deliveryState: 'save_failed',
        queuedCount: 0
      };
    }
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: '프로필을 찾지 못했어요.' };
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === kid.home_id && !r.deleted && r.status !== 'deleted');
    if (!reward || reward.status !== 'open') return { ok: false, reason: '이미 신청되었거나 열려 있지 않아요.' };
    if (reward.target_kid_id && reward.target_kid_id !== 'all' && reward.target_kid_id !== kidId) {
      return { ok: false, reason: '다른 자녀 전용 물건이에요.' };
    }
    const price = Math.max(1, Math.round(Number(reward.price) || 1));
    const pendingCost = getPendingRewardCoinCost(kidId);
    const availableBalance = getCoinBalance(kidId) - pendingCost;
    if (availableBalance < price) {
      return { ok: false, reason: pendingCost > 0 ? `승인 대기 중인 보상(${pendingCost}C)을 빼면 코인이 조금 부족해.` : '코인이 아직 조금 부족해.' };
    }
    const wk = ensureCurrentWeek(kid.home_id);
    const cap = Number(wk.weekly_reward_cap) || 2;
    if (getWeeklyRewardRequestCount(kidId) >= cap) return { ok: false, reason: `이번 주 신청 상한(${cap}건)을 다 썼어.` };

    const rewardSnap = JSON.parse(JSON.stringify(reward));
    const nowIso = new Date().toISOString();
    reward.status = 'requested';
    reward.requested_by = kidId;
    reward.requested_at = nowIso;
    reward.requested_coin = price;
    reward.request_id = reward.request_id || uid('req');
    reward.updated_at = nowIso;
    const saved = save([{ table: 'reward', row: reward }], kid.home_id);
    if (!saved) {
      restoreObjectInPlace(reward, rewardSnap);
      return {
        ok: false,
        reasonCode: 'save_failed',
        reason: '기기에 신청을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 신청해 주세요.',
        rolledBack: true,
        deliveryState: 'save_failed',
        queuedCount: 0
      };
    }
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const syncedHome = canSync(kid.home_id);
    const queuedCount = queue.filter((q) => q.home_id === kid.home_id && q.table === 'reward' && q.row && q.row.id === reward.id).length;
    const deliveryState = syncedHome ? (isOnline ? 'syncing' : 'offline_queued') : 'local_only';
    return { ok: true, reward, deliveryState, queuedCount };
  }

  function isRewardSyncPending(homeId, rewardId) {
    if (!homeId || !rewardId || !canSync(homeId)) return false;
    return queue.some((q) => q && q.home_id === homeId && q.table === 'reward' && q.row && q.row.id === rewardId);
  }

  function approveReward(rewardId, homeId) {
    if (isStorageWriteLocked()) {
      return {
        ok: false,
        reasonCode: 'storage_locked',
        reason: '저장소 잠금 상태예요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: false
      };
    }
    if (isChildPairedDevice(homeId)) return { ok: false, reasonCode: 'child_device', reason: '자녀 전용 기기에서는 보상을 승인할 수 없어요.' };
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId && !r.deleted);
    if (!reward || reward.status !== 'requested') return { ok: false, reasonCode: 'not_requested', reason: '승인 대기 중인 보상이 아니에요.' };
    const price = Math.abs(Number(reward.requested_coin || reward.price) || 0);
    const curBal = getCoinBalance(reward.requested_by);
    if (curBal < price) {
      return { ok: false, reasonCode: 'insufficient_coins', reason: `현재 보유 코인(${curBal})이 가격(${price})보다 부족해 승인할 수 없어요.` };
    }
    const rewardSnap = JSON.parse(JSON.stringify(reward));
    const prevCoinLen = state.coin.length;
    const nowIso = new Date().toISOString();
    reward.status = 'approved'; reward.approved_at = nowIso; reward.updated_at = nowIso;
    const hp = getHomePref(homeId);
    const spendId = reward.request_id
      ? `coin_spend_${reward.id}_${reward.request_id}`
      : `coin_spend_${reward.id}_${Date.now().toString(36)}`;
    const existingSpend = state.coin.find((c) => c && c.id === spendId);
    const spendCoin = existingSpend || {
      id: spendId,
      home_id: homeId, kid_id: reward.requested_by, created_at: nowIso,
      kind: 'spend', delta: -price,
      ref_id: reward.id, note: `마켓: ${reward.name}`, device: hp.deviceName || '부모 기기'
    };
    const changedRows = [{ table: 'reward', row: reward }];
    if (!existingSpend) {
      state.coin.push(spendCoin);
      changedRows.push({ table: 'coin', row: spendCoin });
    }
    const saved = save(changedRows, homeId);
    if (!saved) {
      restoreObjectInPlace(reward, rewardSnap);
      state.coin.length = prevCoinLen;
      return {
        ok: false,
        reasonCode: 'save_failed',
        reason: '승인을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: true
      };
    }
    return { ok: true, reward, spendCoin };
  }

  function holdReward(rewardId, homeId) {
    if (isStorageWriteLocked()) {
      return {
        ok: false,
        reasonCode: 'storage_locked',
        reason: '저장소 잠금 상태예요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: false
      };
    }
    if (isChildPairedDevice(homeId)) return { ok: false, reasonCode: 'child_device', reason: '자녀 전용 기기에서는 보상을 보류할 수 없어요.' };
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId && !r.deleted);
    if (!reward) return { ok: false, reasonCode: 'not_found', reason: '보상 항목을 찾지 못했어요.' };
    if (reward.status !== 'requested') return { ok: false, reasonCode: 'not_requested', reason: '승인 대기 중인 보상이 아니에요.' };
    const rewardSnap = JSON.parse(JSON.stringify(reward));
    reward.status = 'open';
    reward.requested_by = '';
    reward.requested_at = '';
    reward.requested_coin = 0;
    reward.request_id = '';
    reward.updated_at = new Date().toISOString();
    const saved = save([{ table: 'reward', row: reward }], homeId);
    if (!saved) {
      restoreObjectInPlace(reward, rewardSnap);
      return {
        ok: false,
        reasonCode: 'save_failed',
        reason: '반려(보류)를 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: true
      };
    }
    return { ok: true, reward };
  }

  function resetRewardForNextWeek(rewardId, homeId) {
    if (isStorageWriteLocked()) {
      return {
        ok: false,
        reasonCode: 'storage_locked',
        reason: '저장소 잠금 상태예요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: false
      };
    }
    if (isChildPairedDevice(homeId)) return { ok: false, reasonCode: 'child_device', reason: '자녀 전용 기기에서는 보상을 다시 열 수 없어요.' };
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId && !r.deleted);
    if (!reward) return { ok: false, reasonCode: 'not_found', reason: '보상 항목을 찾지 못했어요.' };
    const rewardSnap = JSON.parse(JSON.stringify(reward));
    if (reward.requested_by && reward.requested_at && (reward.status === 'requested' || reward.status === 'approved' || reward.status === 'redeemed')) {
      if (!Array.isArray(reward.request_history)) reward.request_history = [];
      if (!reward.request_history.some((h) => h && h.kid_id === reward.requested_by && h.requested_at === reward.requested_at)) {
        reward.request_history.push({ kid_id: reward.requested_by, requested_at: reward.requested_at, status: reward.status });
      }
      if (reward.request_history.length > 20) reward.request_history = reward.request_history.slice(-20);
    }
    reward.status = 'open';
    reward.requested_by = '';
    reward.requested_at = '';
    reward.requested_coin = 0;
    reward.request_id = '';
    reward.approved_at = '';
    reward.updated_at = new Date().toISOString();
    const saved = save([{ table: 'reward', row: reward }], homeId);
    if (!saved) {
      restoreObjectInPlace(reward, rewardSnap);
      return {
        ok: false,
        reasonCode: 'save_failed',
        reason: '다음 주 재오픈을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
        rolledBack: true
      };
    }
    return { ok: true, reward };
  }


  function setCardStatusByParent(cardId, newStatus, adjustCoin) {
    if (isStorageWriteLocked()) return null;
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card) return null;
    if (isChildPairedDevice(card.home_id)) return null;
    const shouldAdjust = adjustCoin !== false;

    if (newStatus === 'done') {
      return completeCard(cardId);
    }

    const kid = getKid(card.kid_id);
    const snapCard = Object.assign({}, card);
    const snapCoinLen = state.coin.length;
    const snapAvatar = kid ? kid.avatar_state : undefined;
    const snapKidUpdated = kid ? kid.updated_at : undefined;
    const snapQueueLen = queue.length;

    const prevStatus = card.status;
    const wasDone = prevStatus === 'done';
    const wasPending = prevStatus === 'pending_review';
    const prevDoneMs = Math.max(Date.parse(card.ended_at || '') || 0, Date.parse(card.updated_at || '') || 0);
    const prevDoneAt = card.ended_at || card.updated_at || '';
    const nowIso = new Date(Math.max(Date.now(), prevDoneMs ? prevDoneMs + 1 : 0)).toISOString();

    const targetStatus = newStatus === 'ready' ? 'planned' : (newStatus === 'in_progress' ? 'running' : newStatus);
    if (targetStatus === 'planned') {
      card.status = 'planned';
      card.flipped = false;
      card.started_at = '';
      card.ended_at = '';
      card.paused_at = '';
      card.elapsed_sec = 0;
      card.updated_at = nowIso;
    } else if (targetStatus === 'running') {
      card.status = 'running';
      card.flipped = true;
      card.ended_at = '';
      card.paused_at = '';
      if (!card.started_at) card.started_at = nowIso;
      card.updated_at = nowIso;
    } else {
      return null;
    }

    const changed = [{ table: 'day_card', row: card }];
    const cardDate = card.date || formatDateLocal(new Date());
    const earnRows = getCardEarnRows(card.kid_id, card.id);
    const latestEarn = earnRows.length ? earnRows[earnRows.length - 1] : null;
    const targetEarnId = latestEarn ? String(latestEarn.id || '') : '';
    const earnRound = targetEarnId ? parseCardEarnRound(targetEarnId) : 0;
    let off = null;
    if (wasDone && shouldAdjust) {
      const net = getNetCoinsForRef(card.kid_id, card.id);
      if (net > 0) {
        const deterministicUndoId = targetEarnId
          ? buildCardUndoCoinId(card.home_id, card.kid_id, cardDate, targetEarnId)
          : '';
        const existedBefore = Boolean(deterministicUndoId && state.coin.some((c) => c && c.id === deterministicUndoId));
        off = appendOffsetCoinRow(card.home_id, card.kid_id, card.id, -net, `미션 되돌리기: ${card.title}`, deterministicUndoId || undefined);
        if (off && !existedBefore) changed.push({ table: 'coin', row: off });
      }
    }

    if ((wasDone || wasPending) && kid) {
      const av = parseAvatarState(kid.avatar_state) || {};
      const s90 = normalizeSeason90SubState(av.season90);
      if (!s90.parentUndos || typeof s90.parentUndos !== 'object') s90.parentUndos = {};
      s90.parentUndos[card.id] = {
        cardId: card.id,
        date: cardDate,
        targetStatus,
        undoneAt: nowIso,
        targetDoneAt: prevDoneAt,
        targetEarnId,
        earnRound,
        offsetCoinId: off ? off.id : '',
        adjustCoin: shouldAdjust
      };
      av.season90 = s90;
      kid.avatar_state = JSON.stringify(av);
      kid.updated_at = nowIso;
      changed.push({ table: 'kid', row: kid });
    }

    const saved = save(changed, card.home_id);
    if (!saved) {
      Object.assign(card, snapCard);
      state.coin.length = snapCoinLen;
      if (kid) {
        kid.avatar_state = snapAvatar;
        kid.updated_at = snapKidUpdated;
      }
      queue.length = snapQueueLen;
      return null;
    }
    return card;
  }

  function cancelTodayMinimum(kidId) {
    const kid = getKid(kidId);
    if (!kid) return false;
    const today = formatDateLocal(new Date());
    const minRef = `min_${today}`;
    const net = getNetCoinsForRef(kidId, minRef);
    if (net > 0) {
      const off = appendOffsetCoinRow(kid.home_id, kidId, minRef, -net, `최소선 취소 (${today})`);
      if (off) save([{ table: 'coin', row: off }], kid.home_id);
      return true;
    }
    return false;
  }

  function resetKidTodayProgress(kidId, opts) {
    const kid = getKid(kidId);
    if (!kid) return null;
    const resetCoins = !opts || opts.resetCoins !== false;
    const today = formatDateLocal(new Date());
    const nowIso = new Date().toISOString();
    const todayCards = state.day_card.filter((c) => c.kid_id === kidId && c.date === today);
    const changed = [];

    todayCards.forEach((card) => {
      card.status = 'planned';
      card.flipped = false;
      card.started_at = '';
      card.ended_at = '';
      card.paused_at = '';
      card.elapsed_sec = 0;
      card.updated_at = nowIso;
      changed.push({ table: 'day_card', row: card });
      if (resetCoins) {
        const net = getNetCoinsForRef(kidId, card.id);
        if (net > 0) {
          const off = appendOffsetCoinRow(kid.home_id, kidId, card.id, -net, `오늘 초기화: ${card.title}`);
          if (off) changed.push({ table: 'coin', row: off });
        }
      }
    });

    if (resetCoins) {
      const minRef = `min_${today}`;
      const minNet = getNetCoinsForRef(kidId, minRef);
      if (minNet > 0) {
        const off = appendOffsetCoinRow(kid.home_id, kidId, minRef, -minNet, `오늘 초기화: 최소선`);
        if (off) changed.push({ table: 'coin', row: off });
      }
    }

    if (changed.length) save(changed, kid.home_id);
    else saveLocalOnly();
    return { resetCards: todayCards.length };
  }

  function setKidCoinBalance(kidId, targetBalance, note) {
    const kid = getKid(kidId);
    if (!kid) return null;
    const target = Math.max(0, Math.round(Number(targetBalance) || 0));
    const current = getCoinBalance(kidId);
    const diff = target - current;
    if (diff === 0) return { changed: false, balance: current };
    const row = appendParentCoin(
      kid.home_id,
      kidId,
      diff > 0 ? 'bonus' : 'cancel',
      diff,
      (note || `부모 코인 직접 수정 (${current}→${target})`).trim()
    );
    return { changed: true, balance: target, row };
  }

  function resetKidAllProgress(kidId, opts) {
    const kid = getKid(kidId);
    if (!kid) return null;
    const resetAvatar = !!(opts && opts.resetAvatar);
    const nowIso = new Date().toISOString();
    const changed = [];

    // Sync-safe: revert all non-planned cards to planned with fresh updated_at
    state.day_card.forEach((card) => {
      if (card.kid_id === kidId && card.status !== 'planned') {
        card.status = 'planned';
        card.flipped = false;
        card.started_at = '';
        card.ended_at = '';
        card.paused_at = '';
        card.elapsed_sec = 0;
        card.updated_at = nowIso;
        changed.push({ table: 'day_card', row: card });
      }
    });

    // Sync-safe: offset total coin balance to 0 instead of deleting append-only ledger rows
    const totalBal = getCoinBalance(kidId);
    if (totalBal !== 0) {
      const off = appendOffsetCoinRow(kid.home_id, kidId, `reset_all_${nowIso}`, -totalBal, '전체 진행 초기화');
      if (off) changed.push({ table: 'coin', row: off });
    }

    state.reward.forEach((r) => {
      if (r.home_id === kid.home_id && r.requested_by === kidId) {
        r.status = 'open';
        r.requested_by = '';
        r.requested_at = '';
        r.approved_at = '';
        r.updated_at = nowIso;
        changed.push({ table: 'reward', row: r });
      }
    });

    if (resetAvatar) {
      kid.avatar_state = '';
      kid.updated_at = nowIso;
      changed.push({ table: 'kid', row: kid });
      try { localStorage.removeItem('today_mission_avatar_studio_v32_' + String(kidId)); } catch (_) {}
    }

    if (changed.length) save(changed, kid.home_id);
    else saveLocalOnly();
    ensureTodayCards(kidId);
    return { ok: true };
  }

  // ---- 크로스 기기 아바타 상태 동기화 ----
  function parseAvatarState(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  function saveKidAvatarState(kidId, avatarStateJson, incomingUpdatedAt, incomingRev) {
    if (isStorageWriteLocked()) return false;
    const kid = getKid(kidId);
    if (!kid || !avatarStateJson) return false;
    const rawStr = typeof avatarStateJson === 'string' ? avatarStateJson : JSON.stringify(avatarStateJson);
    if (rawStr.length > 45000) return false;
    const inc = parseAvatarState(rawStr);
    if (!inc || typeof inc !== 'object' || Array.isArray(inc)) return false;

    const cur = parseAvatarState(kid.avatar_state) || {};
    const curTs = Number(cur.updatedAt) || 0;
    const incTs = Number(incomingUpdatedAt != null ? incomingUpdatedAt : inc.updatedAt) || 0;
    const curRev = Number(cur.avatar_rev) || 0;
    const incRev = Number(incomingRev != null ? incomingRev : inc.avatar_rev) || 0;

    // Accept if rev strictly advances or timestamp strictly advances
    if (incRev < curRev) return false;
    if (incRev === curRev && incTs <= curTs) return false;

    // P0-4 & P1 (v2.7.5): ALWAYS preserve & merge season90 namespace so K6 avatar.html saves never wipe Season 90 state or revert activePreset/weeklyAdjustment
    const ledgerPurchased = getKidLedgerPurchasedSkus(kidId);
    const incForMerge = Object.assign({}, inc);
    // v2.7.15 (Pillar A): Preserve authoritative Market-granted classic ownership & purchase history; never allow Studio to self-grant paid items
    const curNormClassic = _normalizeClassicAvatarState(cur);
    Object.keys(CLASSIC_CATEGORY_META).forEach((cat) => {
      const m = CLASSIC_CATEGORY_META[cat];
      const freeIds = new Set(CLASSIC_STUDIO_CATALOG[cat].filter((x) => x.price <= 0).map((x) => x.id));
      m.defaults.forEach((dId) => freeIds.add(dId));
      const allowed = new Set([...curNormClassic[m.ownedKey], ...freeIds]);
      const mergedOwned = Array.from(new Set(curNormClassic[m.ownedKey].slice()));
      if (Array.isArray(incForMerge[m.ownedKey])) {
        incForMerge[m.ownedKey].forEach((id) => {
          if (allowed.has(id) && !mergedOwned.includes(id)) mergedOwned.push(id);
        });
      }
      incForMerge[m.ownedKey] = mergedOwned;
      if (m.isMulti) {
        if (Array.isArray(incForMerge.placedProps)) {
          incForMerge.placedProps = incForMerge.placedProps.filter((id) => mergedOwned.includes(id));
        }
      } else if (incForMerge[m.equipKey] && !mergedOwned.includes(incForMerge[m.equipKey])) {
        incForMerge[m.equipKey] = curNormClassic[m.equipKey];
      }
    });
    incForMerge.classicPurchaseHistory = curNormClassic.classicPurchaseHistory.slice();
    incForMerge.processedRequestIds = curNormClassic.processedRequestIds.slice();
    if (cur.season90 && incForMerge.season90 && typeof incForMerge.season90 === 'object') {
      const curS90Norm = normalizeSeason90SubState(cur.season90);
      const incS90Copy = Object.assign({}, incForMerge.season90);
      // General K6 avatar save must never overwrite parent-managed activePreset or resurrect retired weekly adjustment
      if (curS90Norm.activePreset) {
        const curApTs = getPresetUpdatedAtMs(curS90Norm.activePreset);
        const incApTs = getPresetUpdatedAtMs(incS90Copy.activePreset);
        if (!incS90Copy.activePreset || incApTs <= curApTs) {
          incS90Copy.activePreset = curS90Norm.activePreset;
        }
      }
      if (!incS90Copy.appliedWeeklyAdjustmentIds || incS90Copy.appliedWeeklyAdjustmentIds.length < curS90Norm.appliedWeeklyAdjustmentIds.length) {
        incS90Copy.appliedWeeklyAdjustmentIds = Array.from(new Set([...(curS90Norm.appliedWeeklyAdjustmentIds || []), ...(incS90Copy.appliedWeeklyAdjustmentIds || [])]));
      }
      if (curS90Norm.pendingWeeklyAdjustment === null && incS90Copy.pendingWeeklyAdjustment) {
        const pId = getWeeklyAdjustmentId(incS90Copy.pendingWeeklyAdjustment);
        if (pId && incS90Copy.appliedWeeklyAdjustmentIds.includes(pId)) {
          incS90Copy.pendingWeeklyAdjustment = null;
        }
      }
      incForMerge.season90 = incS90Copy;
    }
    let mergedStr = mergeSeason90AvatarStates(cur, incForMerge, true, ledgerPurchased);
    const mergedObj = parseAvatarState(mergedStr) || Object.assign({}, cur, inc);
    if (cur.season90 && !inc.season90) {
      mergedObj.season90 = normalizeSeason90SubState(cur.season90);
    }
    mergedObj.avatar_rev = Math.max(curRev, incRev) + 1;
    mergedObj.updatedAt = Math.max(curTs, incTs, Date.now());
    const finalJson = JSON.stringify(mergedObj);
    if (finalJson.length > 48000 && encodeSyncAvatar({...kid, avatar_state:finalJson}).length > 48000) return false;

    const snapAvatar = kid.avatar_state;
    const snapUpdated = kid.updated_at;
    kid.avatar_state = finalJson;
    kid.updated_at = new Date().toISOString();
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      kid.updated_at = snapUpdated;
      return false;
    }
    return true;
  }

  // ---- 연속 달성 스트릭 & 월~일 주간 도장판 ----
  function isKidDayAchieved(kidId, dateStr) {
    const doneCard = state.day_card.some((c) => c.kid_id === kidId && c.date === dateStr && c.status === 'done');
    if (doneCard) return true;
    if (getNetCoinsForRef(kidId, `min_${dateStr}`) > 0) return true;
    const s90 = getKidSeason90State(kidId);
    return Boolean(s90 && s90.minDoneByDate && s90.minDoneByDate[dateStr]);
  }

  function getKidStreak(kidId) {
    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    const todayStr = formatDateLocal(cursor);
    if (!isKidDayAchieved(kidId, todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    for (let i = 0; i < 365; i++) {
      const dStr = formatDateLocal(cursor);
      if (!isKidDayAchieved(kidId, dStr)) break;
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function getKidWeekStamps(kidId) {
    const labels = ['월', '화', '수', '목', '금', '토', '일'];
    const keys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const now = new Date();
    const todayStr = formatDateLocal(now);
    const dow = (now.getDay() + 6) % 7;
    const monday = new Date(now);
    monday.setHours(12, 0, 0, 0);
    monday.setDate(monday.getDate() - dow);

    return keys.map((dayKey, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateStr = formatDateLocal(d);
      const doneCount = state.day_card.filter((c) => c.kid_id === kidId && c.date === dateStr && c.status === 'done').length;
      const s90St = getKidSeason90State(kidId);
      const achieved = doneCount >= 1 || getNetCoinsForRef(kidId, `min_${dateStr}`) > 0 || Boolean(s90St && s90St.minDoneByDate && s90St.minDoneByDate[dateStr]);
      return { dayKey, label: labels[i], dateStr, isToday: dateStr === todayStr, doneCount, achieved };
    });
  }

  // ---- 체험용 예시(현소채 3가정) 원클릭 정리 ----
  const DEMO_HOME_IDS = ['h_chaehoon', 'h_soye', 'h_hyunwook'];
  function hasDemoHomes() {
    return state.home.some((h) => DEMO_HOME_IDS.includes(h.id));
  }
  function hasRealHomes() {
    return state.home.some((h) => !DEMO_HOME_IDS.includes(h.id));
  }
  function removeDemoHomes() {
    const demoSet = new Set(DEMO_HOME_IDS);
    ['kid', 'mission', 'day_card', 'coin', 'reward', 'week', 'review', 'buddy'].forEach((t) => {
      if (Array.isArray(state[t])) {
        state[t] = state[t].filter((r) => !demoSet.has(r.home_id));
      }
    });
    state.home = state.home.filter((h) => !demoSet.has(h.id));
    saveLocalOnly();
    return true;
  }

  function exportBackupJson(homeId) {
    const st = getState();
    const scoped = {
      home: st.home.filter((h) => h.id === homeId),
      kid: st.kid.filter((k) => k.home_id === homeId),
      mission: st.mission.filter((m) => m.home_id === homeId),
      day_card: st.day_card.filter((c) => c.home_id === homeId),
      coin: st.coin.filter((c) => c.home_id === homeId),
      reward: st.reward.filter((r) => r.home_id === homeId),
      week: st.week.filter((w) => w.home_id === homeId),
      review: st.review.filter((rv) => rv.home_id === homeId),
      buddy: (st.buddy || []).filter((b) => b.home_id === homeId)
    };
    const hp = getHomePref(homeId);
    return JSON.stringify({
      app: 'today-mission-pwa', version: '2.1-multi-home', home_id: homeId,
      exported_at: new Date().toISOString(), device: hp.deviceName || '우리 집 기기', data: scoped
    }, null, 2);
  }

  function importBackupJson(jsonText, homeId) {
    const parsed = JSON.parse(jsonText);
    const incoming = parsed && parsed.data ? parsed.data : parsed;
    if (!incoming || typeof incoming !== 'object') throw new Error('올바른 백업 JSON 형식이 아닙니다.');
    if (parsed && parsed.home_id && parsed.home_id !== homeId) throw new Error('다른 가정의 백업 파일은 가져올 수 없습니다.');
    ['home', 'kid', 'mission', 'day_card', 'coin', 'reward', 'week', 'review', 'buddy'].forEach((t) => {
      if (Array.isArray(incoming[t])) mergeRecords(t, incoming[t], homeId);
    });
    saveLocalOnly();
    return true;
  }


  // =========================================================================
  // Season 90 Self-Directed Reward System Engine (v2.7.1)
  // =========================================================================
  const INTERNAL_SERVER_PURCHASE_TOKEN = Symbol('season90_verified_server_purchase');
  const SEASON90_PRESET_MANIFEST = [
    { presetId: 'primary-low-standard', displayName: '초등 저학년 · 균형형 (주 5일 · 일 9C / 주 45C)', path: './presets/primary-low-standard.tm-preset.json' },
    { presetId: 'primary-low-light', displayName: '초등 저학년 · 가볍게 (주 3일 15C / 주 5일 선택 최대 25C)', path: './presets/primary-low-light.tm-preset.json' },
    { presetId: 'primary-high-standard', displayName: '초등 고학년 · 균형형 (주 5일 · 일 9C / 주 45C)', path: './presets/primary-high-standard.tm-preset.json' },
    { presetId: 'primary-high-light', displayName: '초등 고학년 · 가볍게 (주 3일 15C / 주 5일 선택 최대 25C)', path: './presets/primary-high-light.tm-preset.json' },
    { presetId: 'middle-standard', displayName: '중학생 · 균형형 (주 5일 · 일 9C / 주 45C)', path: './presets/middle-standard.tm-preset.json' },
    { presetId: 'middle-light', displayName: '중학생 · 가볍게 (주 3일 15C / 주 5일 선택 최대 25C)', path: './presets/middle-light.tm-preset.json' }
  ];

  let season90CatalogCache = null;

  function setSeason90Catalog(catalogObj) {
    if (catalogObj && Array.isArray(catalogObj.items)) {
      season90CatalogCache = catalogObj;
      return true;
    }
    return false;
  }

  function getSeason90Catalog() {
    return season90CatalogCache;
  }

  async function loadSeason90Catalog() {
    if (season90CatalogCache) return season90CatalogCache;
    if (typeof fetch !== 'function') return null;
    try {
      const res = await fetch('./catalog/season90_catalog.json', { cache: 'no-cache' });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && Array.isArray(data.items)) {
        season90CatalogCache = data;
        return data;
      }
    } catch (_) {}
    return null;
  }

  function encodeEventPart(val) {
    const s = encodeURIComponent(String(val == null ? '' : val));
    return `${s.length}:${s}`;
  }

  function buildSeason90EventId(prefix, homeId, kidId, dateOrScope, refId) {
    return `s90_${prefix}|${encodeEventPart(homeId)}|${encodeEventPart(kidId)}|${encodeEventPart(dateOrScope)}|${encodeEventPart(refId)}`;
  }

  function isValidLocalDateStr(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
    const parts = dateStr.split('-').map(Number);
    const y = parts[0], m = parts[1], d = parts[2];
    if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function getWeekStartForDateStr(dateStr) {
    const parts = dateStr.split('-').map(Number);
    const dt = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    return getWeekStartStr(dt);
  }

  function getKidLedgerPurchasedSkus(kidId) {
    if (!kidId || !state || !Array.isArray(state.coin)) return [];
    const set = new Set();
    state.coin.forEach((c) => {
      if (c && c.kid_id === kidId && c.kind === 'season90_buy' && Number(c.delta) < 0 && typeof c.ref_id === 'string' && c.ref_id.trim()) {
        set.add(c.ref_id.trim());
      }
    });
    return Array.from(set).sort();
  }

  function getWeeklyAdjustmentId(pend) {
    if (!pend || typeof pend !== 'object') return '';
    if (typeof pend.id === 'string' && pend.id.trim()) return pend.id.trim();
    const wk = String(pend.effectiveWeekStart || '');
    const ch = String(pend.choice || '');
    const ts = String(pend.scheduledAt || '');
    return (wk || ch || ts) ? `wadj_${wk}_${ch}_${ts}` : '';
  }

  function getPresetUpdatedAtMs(ap) {
    if (!ap || typeof ap !== 'object') return 0;
    if (Number.isFinite(Number(ap.updatedAtMs)) && Number(ap.updatedAtMs) > 0) return Number(ap.updatedAtMs);
    const iso = ap.updatedAt || (ap.lastWeeklyAdjustment && ap.lastWeeklyAdjustment.appliedAt) || ap.appliedAt || '';
    const parsed = iso ? Date.parse(iso) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function defaultSeason90SubState() {
    return {
      optedIn: false,
      startDate: '',
      ownedSkus: [],
      purchasedSkus: [],
      equipped: {},
      equippedMeta: {},
      favoriteSku: '',
      claimedMilestones: [],
      claimedStarterChoices: {},
      starterChoiceMeta: {},
      claimedMilestoneChoices: {},
      milestoneChoiceMeta: {},
      minDoneByDate: {},
      requiredGoalByDate: {},
      pendingWeeklyAdjustment: null,
      appliedWeeklyAdjustmentIds: [],
      weeklyAdjEffects: {},
      manualMissionEdits: {},
      missionRequiredMap: {},
      reopenedCards: {},
      parentUndos: {},
      stampsByDate: {},
      activePreset: null
    };
  }

  function normalizeSeason90SubState(raw) {
    const base = defaultSeason90SubState();
    if (!raw || typeof raw !== 'object') return base;
    if (typeof raw.startDate === 'string' && isValidLocalDateStr(raw.startDate)) base.startDate = raw.startDate;
    base.optedIn = raw.optedIn === true || Boolean(base.startDate) || Boolean(raw.activePreset);
    if (Array.isArray(raw.purchasedSkus)) {
      base.purchasedSkus = Array.from(new Set(raw.purchasedSkus.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))).sort();
    }
    if (Array.isArray(raw.ownedSkus)) {
      base.ownedSkus = Array.from(new Set([...raw.ownedSkus.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()), ...base.purchasedSkus])).sort();
    } else if (base.purchasedSkus.length > 0) {
      base.ownedSkus = base.purchasedSkus.slice();
    }
    if (raw.equipped && typeof raw.equipped === 'object' && !Array.isArray(raw.equipped)) {
      const eq = {};
      Object.keys(raw.equipped).forEach((slot) => {
        const sku = raw.equipped[slot];
        if (typeof sku === 'string' && sku.trim()) eq[slot] = sku.trim();
      });
      base.equipped = eq;
    }
    if (raw.equippedMeta && typeof raw.equippedMeta === 'object' && !Array.isArray(raw.equippedMeta)) {
      const em = {};
      Object.keys(raw.equippedMeta).forEach((slot) => {
        const entry = raw.equippedMeta[slot];
        if (entry && typeof entry === 'object') {
          const ts = Number(entry.updatedAt) || 0;
          const skuVal = entry.sku === null ? null : (typeof entry.sku === 'string' && entry.sku.trim() ? entry.sku.trim() : null);
          em[slot] = { sku: skuVal, updatedAt: ts };
        }
      });
      base.equippedMeta = em;
    }
    if (typeof raw.favoriteSku === 'string') base.favoriteSku = raw.favoriteSku.trim();
    if (Array.isArray(raw.claimedMilestones)) {
      base.claimedMilestones = Array.from(new Set(raw.claimedMilestones.filter((x) => typeof x === 'string' && x.trim()))).sort();
    }
    if (raw.claimedStarterChoices && typeof raw.claimedStarterChoices === 'object' && !Array.isArray(raw.claimedStarterChoices)) {
      const cs = {};
      ['first_completion', 'third_activity'].forEach((k) => {
        if (typeof raw.claimedStarterChoices[k] === 'string' && raw.claimedStarterChoices[k].trim()) {
          cs[k] = raw.claimedStarterChoices[k].trim();
        }
      });
      base.claimedStarterChoices = cs;
    }
    if (raw.starterChoiceMeta && typeof raw.starterChoiceMeta === 'object' && !Array.isArray(raw.starterChoiceMeta)) {
      const sm = {};
      ['first_completion', 'third_activity'].forEach((k) => {
        const entry = raw.starterChoiceMeta[k];
        if (entry && typeof entry === 'object' && typeof entry.sku === 'string' && entry.sku.trim()) {
          sm[k] = { sku: entry.sku.trim(), chosenAt: Number(entry.chosenAt) || 0 };
        }
      });
      base.starterChoiceMeta = sm;
    }
    if (raw.stampsByDate && typeof raw.stampsByDate === 'object' && !Array.isArray(raw.stampsByDate)) {
      const st = {};
      Object.keys(raw.stampsByDate).forEach((d) => {
        if (isValidLocalDateStr(d) && raw.stampsByDate[d]) st[d] = true;
      });
      base.stampsByDate = st;
    }
    if (raw.claimedMilestoneChoices && typeof raw.claimedMilestoneChoices === 'object' && !Array.isArray(raw.claimedMilestoneChoices)) {
      Object.keys(raw.claimedMilestoneChoices).forEach((k) => {
        if (typeof raw.claimedMilestoneChoices[k] === 'string' && raw.claimedMilestoneChoices[k].trim()) {
          base.claimedMilestoneChoices[k] = raw.claimedMilestoneChoices[k].trim();
        }
      });
    }
    if (raw.milestoneChoiceMeta && typeof raw.milestoneChoiceMeta === 'object' && !Array.isArray(raw.milestoneChoiceMeta)) {
      Object.keys(raw.milestoneChoiceMeta).forEach((k) => {
        const entry = raw.milestoneChoiceMeta[k];
        if (entry && typeof entry === 'object' && typeof entry.sku === 'string' && entry.sku.trim()) {
          base.milestoneChoiceMeta[k] = { sku: entry.sku.trim(), chosenAt: Number(entry.chosenAt) || 0 };
        }
      });
    }
    if (raw.minDoneByDate && typeof raw.minDoneByDate === 'object') {
      Object.keys(raw.minDoneByDate).forEach((d) => {
        if (isValidLocalDateStr(d) && raw.minDoneByDate[d]) base.minDoneByDate[d] = true;
      });
    }
    if (raw.requiredGoalByDate && typeof raw.requiredGoalByDate === 'object') {
      Object.keys(raw.requiredGoalByDate).forEach((d) => {
        if (isValidLocalDateStr(d) && raw.requiredGoalByDate[d]) base.requiredGoalByDate[d] = true;
      });
    }
    if (Array.isArray(raw.appliedWeeklyAdjustmentIds)) {
      base.appliedWeeklyAdjustmentIds = Array.from(new Set(raw.appliedWeeklyAdjustmentIds.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))).sort();
    }
    if (raw.weeklyAdjEffects && typeof raw.weeklyAdjEffects === 'object') {
      Object.keys(raw.weeklyAdjEffects).forEach((k) => {
        const e = raw.weeklyAdjEffects[k];
        if (!e || typeof e !== 'object') return;
        const eid = String(e.id || k || '').trim();
        if (!eid) return;
        base.weeklyAdjEffects[eid] = {
          id: eid,
          choice: String(e.choice || ''),
          effectiveWeekStart: String(e.effectiveWeekStart || ''),
          scheduledAtMs: Number(e.scheduledAtMs) || 0,
          targetMissionId: String(e.targetMissionId || ''),
          action: String(e.action || ''),
          appliedAt: String(e.appliedAt || '')
        };
      });
    }
    if (raw.manualMissionEdits && typeof raw.manualMissionEdits === 'object') {
      Object.keys(raw.manualMissionEdits).forEach((mid) => {
        const me = raw.manualMissionEdits[mid];
        if (!me || typeof me !== 'object' || !mid) return;
        base.manualMissionEdits[mid] = {
          active: Boolean(me.active),
          deleted: Boolean(me.deleted),
          updatedAt: String(me.updatedAt || '')
        };
      });
    }
    if (raw.missionRequiredMap && typeof raw.missionRequiredMap === 'object' && !Array.isArray(raw.missionRequiredMap)) {
      Object.keys(raw.missionRequiredMap).forEach((mid) => {
        const mr = raw.missionRequiredMap[mid];
        if (!mid) return;
        if (typeof mr === 'boolean') {
          base.missionRequiredMap[mid] = { required: mr, updatedAt: '' };
        } else if (mr && typeof mr === 'object' && typeof mr.required === 'boolean') {
          base.missionRequiredMap[mid] = {
            required: mr.required,
            updatedAt: String(mr.updatedAt || '')
          };
        }
      });
    }
    if (raw.reopenedCards && typeof raw.reopenedCards === 'object' && !Array.isArray(raw.reopenedCards)) {
      Object.keys(raw.reopenedCards).forEach((cid) => {
        const rc = raw.reopenedCards[cid];
        if (!cid || !rc || typeof rc !== 'object') return;
        const d = String(rc.date || '').trim();
        const rAt = String(rc.reopenedAt || '').trim();
        if (!isValidLocalDateStr(d) || !rAt) return;
        base.reopenedCards[cid] = {
          date: d,
          reopenedAt: rAt,
          skippedAt: String(rc.skippedAt || '')
        };
      });
    }
    if (raw.parentUndos && typeof raw.parentUndos === 'object' && !Array.isArray(raw.parentUndos)) {
      Object.keys(raw.parentUndos).forEach((cid) => {
        const pu = raw.parentUndos[cid];
        if (!cid || !pu || typeof pu !== 'object') return;
        const d = String(pu.date || '').trim();
        const uAt = String(pu.undoneAt || '').trim();
        if (!isValidLocalDateStr(d) || !uAt) return;
        base.parentUndos[cid] = {
          cardId: String(pu.cardId || cid),
          date: d,
          targetStatus: pu.targetStatus === 'running' ? 'running' : 'planned',
          undoneAt: uAt,
          targetDoneAt: String(pu.targetDoneAt || ''),
          targetEarnId: String(pu.targetEarnId || ''),
          earnRound: Number(pu.earnRound) || (pu.targetEarnId ? parseCardEarnRound(pu.targetEarnId) : 0),
          offsetCoinId: String(pu.offsetCoinId || ''),
          ...(pu.reviewAt ? {reviewAt:String(pu.reviewAt),reviewElapsed:Number(pu.reviewElapsed)||0} : {}),
          adjustCoin: pu.adjustCoin !== false
        };
      });
    }
    if (raw.pendingWeeklyAdjustment && typeof raw.pendingWeeklyAdjustment === 'object') {
      const pCopy = Object.assign({}, raw.pendingWeeklyAdjustment);
      const pId = getWeeklyAdjustmentId(pCopy);
      if (!pId || !base.appliedWeeklyAdjustmentIds.includes(pId)) {
        base.pendingWeeklyAdjustment = pCopy;
      }
    }
    if (raw.activePreset && typeof raw.activePreset === 'object' && !Array.isArray(raw.activePreset)) {
      base.activePreset = Object.assign({}, raw.activePreset);
    }
    return base;
  }

  function mergeSeason90AvatarStates(localAvStr, remoteAvStr, newerIsIncoming, extraPurchasedSkus) {
    let locObj = null, remObj = null;
    try { locObj = localAvStr ? (typeof localAvStr === 'string' ? JSON.parse(localAvStr) : localAvStr) : null; } catch (_) {}
    try { remObj = remoteAvStr ? (typeof remoteAvStr === 'string' ? JSON.parse(remoteAvStr) : remoteAvStr) : null; } catch (_) {}
    if (!locObj && !remObj) return null;
    const primary = newerIsIncoming ? (remObj || locObj || {}) : (locObj || remObj || {});
    const secondary = newerIsIncoming ? (locObj || {}) : (remObj || {});
    const merged = Object.assign({}, secondary, primary);

    if ((locObj && locObj.season90) || (remObj && remObj.season90)) {
      const sLoc = normalizeSeason90SubState(locObj && locObj.season90);
      const sRem = normalizeSeason90SubState(remObj && remObj.season90);
      const sPrimary = newerIsIncoming ? sRem : sLoc;
      const sSecondary = newerIsIncoming ? sLoc : sRem;

      // P0-3: Deterministic single-entitlement starter resolution (never union two starter SKUs for the same stage!)
      const starters = {};
      const starterMeta = {};
      const losingStarterSkus = new Set();
      ['first_completion', 'third_activity'].forEach((stage) => {
        const locSku = sLoc.claimedStarterChoices[stage] || '';
        const remSku = sRem.claimedStarterChoices[stage] || '';
        const locTs = (sLoc.starterChoiceMeta[stage] && sLoc.starterChoiceMeta[stage].chosenAt) || 0;
        const remTs = (sRem.starterChoiceMeta[stage] && sRem.starterChoiceMeta[stage].chosenAt) || 0;
        if (locSku && !remSku) {
          starters[stage] = locSku;
          starterMeta[stage] = { sku: locSku, chosenAt: locTs };
        } else if (!locSku && remSku) {
          starters[stage] = remSku;
          starterMeta[stage] = { sku: remSku, chosenAt: remTs };
        } else if (locSku && remSku) {
          if (locSku === remSku) {
            starters[stage] = locSku;
            starterMeta[stage] = { sku: locSku, chosenAt: Math.min(locTs || Infinity, remTs || Infinity) === Infinity ? 0 : Math.min(locTs || Infinity, remTs || Infinity) };
          } else {
            // Deterministic tie-breaker: earliest chosenAt wins; if equal/zero, lexicographically smaller SKU wins
            let winnerSku, winnerTs, loserSku;
            if (locTs > 0 && remTs > 0 && locTs !== remTs) {
              if (locTs < remTs) { winnerSku = locSku; winnerTs = locTs; loserSku = remSku; }
              else { winnerSku = remSku; winnerTs = remTs; loserSku = locSku; }
            } else if (locSku < remSku) {
              winnerSku = locSku; winnerTs = locTs; loserSku = remSku;
            } else {
              winnerSku = remSku; winnerTs = remTs; loserSku = locSku;
            }
            starters[stage] = winnerSku;
            starterMeta[stage] = { sku: winnerSku, chosenAt: winnerTs };
            losingStarterSkus.add(loserSku);
          }
        }
      });

      // P0-3 (v2.7.4): Deterministic single-entitlement merge for free milestone choices
      const milestoneChoices = {};
      const milestoneChoiceMeta = {};
      const losingChoiceSkus = new Set();
      const allStageKeys = new Set([
        ...Object.keys(sLoc.claimedMilestoneChoices || {}),
        ...Object.keys(sRem.claimedMilestoneChoices || {})
      ]);
      allStageKeys.forEach((stageKey) => {
        const locSku = (sLoc.claimedMilestoneChoices && sLoc.claimedMilestoneChoices[stageKey]) || '';
        const remSku = (sRem.claimedMilestoneChoices && sRem.claimedMilestoneChoices[stageKey]) || '';
        const locTs = (sLoc.milestoneChoiceMeta && sLoc.milestoneChoiceMeta[stageKey] && sLoc.milestoneChoiceMeta[stageKey].chosenAt) || 0;
        const remTs = (sRem.milestoneChoiceMeta && sRem.milestoneChoiceMeta[stageKey] && sRem.milestoneChoiceMeta[stageKey].chosenAt) || 0;
        if (locSku && !remSku) {
          milestoneChoices[stageKey] = locSku;
          milestoneChoiceMeta[stageKey] = { sku: locSku, chosenAt: locTs };
        } else if (!locSku && remSku) {
          milestoneChoices[stageKey] = remSku;
          milestoneChoiceMeta[stageKey] = { sku: remSku, chosenAt: remTs };
        } else if (locSku && remSku) {
          if (locSku === remSku) {
            milestoneChoices[stageKey] = locSku;
            const minTs = Math.min(locTs || Infinity, remTs || Infinity);
            milestoneChoiceMeta[stageKey] = { sku: locSku, chosenAt: minTs === Infinity ? 0 : minTs };
          } else {
            let winnerSku, winnerTs, loserSku;
            if (locTs > 0 && remTs > 0 && locTs !== remTs) {
              if (locTs < remTs) { winnerSku = locSku; winnerTs = locTs; loserSku = remSku; }
              else { winnerSku = remSku; winnerTs = remTs; loserSku = locSku; }
            } else if (locSku < remSku) {
              winnerSku = locSku; winnerTs = locTs; loserSku = remSku;
            } else {
              winnerSku = remSku; winnerTs = remTs; loserSku = locSku;
            }
            milestoneChoices[stageKey] = winnerSku;
            milestoneChoiceMeta[stageKey] = { sku: winnerSku, chosenAt: winnerTs };
            losingChoiceSkus.add(loserSku);
          }
        }
      });

      const milestones = Array.from(new Set([...sLoc.claimedMilestones, ...sRem.claimedMilestones])).sort();
      const purchasedSet = new Set([
        ...(sLoc.purchasedSkus || []),
        ...(sRem.purchasedSkus || []),
        ...(Array.isArray(extraPurchasedSkus) ? extraPurchasedSkus : [])
      ]);
      const winnerStarterSet = new Set(Object.values(starters).filter(Boolean));
      const winnerChoiceSet = new Set(Object.values(milestoneChoices).filter(Boolean));
      const autoMilestoneSet = new Set(milestones);
      const losingAllSkus = new Set();
      losingStarterSkus.forEach((lSku) => {
        if (!purchasedSet.has(lSku) && !winnerStarterSet.has(lSku) && !winnerChoiceSet.has(lSku) && !autoMilestoneSet.has(lSku)) {
          losingAllSkus.add(lSku);
        }
      });
      losingChoiceSkus.forEach((lSku) => {
        if (!purchasedSet.has(lSku) && !winnerStarterSet.has(lSku) && !winnerChoiceSet.has(lSku) && !autoMilestoneSet.has(lSku)) {
          losingAllSkus.add(lSku);
        }
      });

      const ownedSet = new Set([...sLoc.ownedSkus, ...sRem.ownedSkus]);
      losingAllSkus.forEach((lSku) => ownedSet.delete(lSku));
      purchasedSet.forEach((pSku) => ownedSet.add(pSku));
      winnerStarterSet.forEach((wSku) => ownedSet.add(wSku));
      winnerChoiceSet.forEach((wSku) => ownedSet.add(wSku));
      autoMilestoneSet.forEach((mSku) => ownedSet.add(mSku));
      const owned = Array.from(ownedSet).sort();
      const purchased = Array.from(purchasedSet).sort();

      // P0-3: Per-slot equippedMeta tombstones so unequip (sku: null) is NEVER resurrected by older state
      const allSlots = new Set([
        ...Object.keys(sLoc.equipped || {}),
        ...Object.keys(sRem.equipped || {}),
        ...Object.keys(sLoc.equippedMeta || {}),
        ...Object.keys(sRem.equippedMeta || {})
      ]);
      const mergedEquipped = {};
      const mergedEquippedMeta = {};
      allSlots.forEach((slot) => {
        const locM = sLoc.equippedMeta[slot] || (sLoc.equipped[slot] ? { sku: sLoc.equipped[slot], updatedAt: 0 } : null);
        const remM = sRem.equippedMeta[slot] || (sRem.equipped[slot] ? { sku: sRem.equipped[slot], updatedAt: 0 } : null);
        let chosen = null;
        if (locM && !remM) chosen = locM;
        else if (!locM && remM) chosen = remM;
        else if (locM && remM) {
          if (locM.updatedAt !== remM.updatedAt) {
            chosen = locM.updatedAt > remM.updatedAt ? locM : remM;
          } else {
            chosen = newerIsIncoming ? remM : locM;
          }
        }
        if (chosen) {
          if (chosen.sku && losingAllSkus.has(chosen.sku)) {
            mergedEquippedMeta[slot] = { sku: null, updatedAt: Math.max(chosen.updatedAt || 0, Date.now()) };
          } else {
            mergedEquippedMeta[slot] = { sku: chosen.sku, updatedAt: chosen.updatedAt || 0 };
            if (chosen.sku && ownedSet.has(chosen.sku)) {
              mergedEquipped[slot] = chosen.sku;
            }
          }
        }
      });

      const stamps = Object.assign({}, sLoc.stampsByDate, sRem.stampsByDate);
      const minDone = Object.assign({}, sLoc.minDoneByDate, sRem.minDoneByDate);
      const reqGoal = Object.assign({}, sLoc.requiredGoalByDate, sRem.requiredGoalByDate);
      const startDates = [sLoc.startDate, sRem.startDate].filter(isValidLocalDateStr).sort();

      // P1 (v2.7.8): Tombstone union + competitive pending loser retirement
      const appliedAdjSet = new Set([
        ...(sLoc.appliedWeeklyAdjustmentIds || []),
        ...(sRem.appliedWeeklyAdjustmentIds || [])
      ]);
      const pLoc = sLoc.pendingWeeklyAdjustment;
      const pRem = sRem.pendingWeeklyAdjustment;
      const pLocAlive = pLoc && !appliedAdjSet.has(getWeeklyAdjustmentId(pLoc)) ? pLoc : null;
      const pRemAlive = pRem && !appliedAdjSet.has(getWeeklyAdjustmentId(pRem)) ? pRem : null;
      let mergedPendingAdj = null;
      if (pLocAlive && !pRemAlive) mergedPendingAdj = pLocAlive;
      else if (!pLocAlive && pRemAlive) mergedPendingAdj = pRemAlive;
      else if (pLocAlive && pRemAlive) {
        const tLoc = Number(pLocAlive.scheduledAtMs) || Date.parse(pLocAlive.scheduledAt || '') || 0;
        const tRem = Number(pRemAlive.scheduledAtMs) || Date.parse(pRemAlive.scheduledAt || '') || 0;
        const idLoc = getWeeklyAdjustmentId(pLocAlive) || JSON.stringify(pLocAlive);
        const idRem = getWeeklyAdjustmentId(pRemAlive) || JSON.stringify(pRemAlive);
        let winnerIsRem = false;
        if (tLoc !== tRem) {
          winnerIsRem = tRem > tLoc;
        } else if (idLoc !== idRem) {
          winnerIsRem = idRem > idLoc;
        } else {
          winnerIsRem = Boolean(newerIsIncoming);
        }
        mergedPendingAdj = winnerIsRem ? pRemAlive : pLocAlive;
        const loserId = winnerIsRem ? getWeeklyAdjustmentId(pLocAlive) : getWeeklyAdjustmentId(pRemAlive);
        const winnerId = winnerIsRem ? getWeeklyAdjustmentId(pRemAlive) : getWeeklyAdjustmentId(pLocAlive);
        if (loserId && loserId !== winnerId) {
          appliedAdjSet.add(loserId);
        }
      }

      // P1 (v2.7.8): Reservation-rank precedence for activePreset (prevents late apply of older reservation A from overwriting newer B, and keeps AB===BA)
      const getAdjRank = (ap) => {
        const la = ap && ap.lastWeeklyAdjustment;
        if (!la || typeof la !== 'object') return null;
        return {
          week: String(la.effectiveWeekStart || ''),
          scheduledAtMs: Number(la.scheduledAtMs) || Date.parse(la.scheduledAt || '') || 0,
          id: String(la.id || '')
        };
      };
      let mergedActivePreset = null;
      if (sLoc.activePreset && !sRem.activePreset) mergedActivePreset = sLoc.activePreset;
      else if (!sLoc.activePreset && sRem.activePreset) mergedActivePreset = sRem.activePreset;
      else if (sLoc.activePreset && sRem.activePreset) {
        const rLoc = getAdjRank(sLoc.activePreset);
        const rRem = getAdjRank(sRem.activePreset);
        if (rLoc && rRem && (rLoc.week !== rRem.week || rLoc.scheduledAtMs !== rRem.scheduledAtMs || rLoc.id !== rRem.id)) {
          if (rLoc.week !== rRem.week) mergedActivePreset = rRem.week > rLoc.week ? sRem.activePreset : sLoc.activePreset;
          else if (rLoc.scheduledAtMs !== rRem.scheduledAtMs) mergedActivePreset = rRem.scheduledAtMs > rLoc.scheduledAtMs ? sRem.activePreset : sLoc.activePreset;
          else mergedActivePreset = rRem.id > rLoc.id ? sRem.activePreset : sLoc.activePreset;
        } else {
          const apLocTs = getPresetUpdatedAtMs(sLoc.activePreset);
          const apRemTs = getPresetUpdatedAtMs(sRem.activePreset);
          if (apLocTs !== apRemTs) mergedActivePreset = apRemTs > apLocTs ? sRem.activePreset : sLoc.activePreset;
          else {
            const kLoc = JSON.stringify([sLoc.activePreset.presetId || '', sLoc.activePreset.recognizedDaysGoal || 0, rLoc ? rLoc.id : '']);
            const kRem = JSON.stringify([sRem.activePreset.presetId || '', sRem.activePreset.recognizedDaysGoal || 0, rRem ? rRem.id : '']);
            if (kLoc !== kRem) mergedActivePreset = kRem > kLoc ? sRem.activePreset : sLoc.activePreset;
            else mergedActivePreset = newerIsIncoming ? sRem.activePreset : sLoc.activePreset;
          }
        }
      }
      const compareAdjRank = (a, b) => {
        if (!a && !b) return 0;
        if (a && !b) return 1;
        if (!a && b) return -1;
        if (a.week !== b.week) return a.week > b.week ? 1 : -1;
        if (a.scheduledAtMs !== b.scheduledAtMs) return a.scheduledAtMs > b.scheduledAtMs ? 1 : -1;
        if (a.id !== b.id) return a.id > b.id ? 1 : -1;
        return 0;
      };
      if (mergedActivePreset && mergedActivePreset.lastWeeklyAdjustment && mergedActivePreset.lastWeeklyAdjustment.id) {
        appliedAdjSet.add(String(mergedActivePreset.lastWeeklyAdjustment.id));
      }
      // P1 (v2.7.9): Compare applied lastWeeklyAdjustment vs pendingWeeklyAdjustment by (week, scheduledAtMs, id).
      // If an equal-or-newer reservation for the same (or later) week is already applied, retire stale pending so it never reverts next day.
      // Preserve genuinely newer pending for the same week and any future-week pending.
      if (mergedPendingAdj && mergedActivePreset && mergedActivePreset.lastWeeklyAdjustment) {
        const aRank = getAdjRank(mergedActivePreset);
        const pRank = {
          week: String(mergedPendingAdj.effectiveWeekStart || ''),
          scheduledAtMs: Number(mergedPendingAdj.scheduledAtMs) || Date.parse(mergedPendingAdj.scheduledAt || '') || 0,
          id: getWeeklyAdjustmentId(mergedPendingAdj) || ''
        };
        if (aRank && aRank.week && pRank.week && compareAdjRank(aRank, pRank) >= 0) {
          if (pRank.id) appliedAdjSet.add(pRank.id);
          mergedPendingAdj = null;
        }
      }

      const mergedWeeklyAdjEffects = {};
      const allEffIds = new Set([
        ...Object.keys(sLoc.weeklyAdjEffects || {}),
        ...Object.keys(sRem.weeklyAdjEffects || {})
      ]);
      Array.from(allEffIds).sort().forEach((eid) => {
        const eLoc = sLoc.weeklyAdjEffects && sLoc.weeklyAdjEffects[eid];
        const eRem = sRem.weeklyAdjEffects && sRem.weeklyAdjEffects[eid];
        if (eLoc && !eRem) mergedWeeklyAdjEffects[eid] = Object.assign({}, eLoc);
        else if (!eLoc && eRem) mergedWeeklyAdjEffects[eid] = Object.assign({}, eRem);
        else if (eLoc && eRem) {
          const tLoc = Date.parse(eLoc.appliedAt || '') || 0;
          const tRem = Date.parse(eRem.appliedAt || '') || 0;
          mergedWeeklyAdjEffects[eid] = Object.assign({}, tRem >= tLoc ? eRem : eLoc);
        }
      });

      const mergedManualMissionEdits = {};
      const allManIds = new Set([
        ...Object.keys(sLoc.manualMissionEdits || {}),
        ...Object.keys(sRem.manualMissionEdits || {})
      ]);
      Array.from(allManIds).sort().forEach((mid) => {
        const mLoc = sLoc.manualMissionEdits && sLoc.manualMissionEdits[mid];
        const mRem = sRem.manualMissionEdits && sRem.manualMissionEdits[mid];
        if (mLoc && !mRem) mergedManualMissionEdits[mid] = Object.assign({}, mLoc);
        else if (!mLoc && mRem) mergedManualMissionEdits[mid] = Object.assign({}, mRem);
        else if (mLoc && mRem) {
          const tLoc = Date.parse(mLoc.updatedAt || '') || 0;
          const tRem = Date.parse(mRem.updatedAt || '') || 0;
          if (tRem !== tLoc) mergedManualMissionEdits[mid] = Object.assign({}, tRem > tLoc ? mRem : mLoc);
          else if (mRem.deleted !== mLoc.deleted) mergedManualMissionEdits[mid] = Object.assign({}, mRem.deleted ? mRem : mLoc);
          else mergedManualMissionEdits[mid] = Object.assign({}, newerIsIncoming ? mRem : mLoc);
        }
      });

      const mergedMissionRequiredMap = {};
      const allReqMids = new Set([
        ...Object.keys(sLoc.missionRequiredMap || {}),
        ...Object.keys(sRem.missionRequiredMap || {})
      ]);
      Array.from(allReqMids).sort().forEach((mid) => {
        const rLoc = sLoc.missionRequiredMap && sLoc.missionRequiredMap[mid];
        const rRem = sRem.missionRequiredMap && sRem.missionRequiredMap[mid];
        if (rLoc && !rRem) mergedMissionRequiredMap[mid] = Object.assign({}, rLoc);
        else if (!rLoc && rRem) mergedMissionRequiredMap[mid] = Object.assign({}, rRem);
        else if (rLoc && rRem) {
          const tLoc = Date.parse(rLoc.updatedAt || '') || 0;
          const tRem = Date.parse(rRem.updatedAt || '') || 0;
          if (tRem !== tLoc) mergedMissionRequiredMap[mid] = Object.assign({}, tRem > tLoc ? rRem : rLoc);
          else mergedMissionRequiredMap[mid] = Object.assign({}, newerIsIncoming ? rRem : rLoc);
        }
      });

      const mergedReopenedCards = {};
      const allReopenCids = new Set([
        ...Object.keys(sLoc.reopenedCards || {}),
        ...Object.keys(sRem.reopenedCards || {})
      ]);
      Array.from(allReopenCids).sort().forEach((cid) => {
        const cLoc = sLoc.reopenedCards && sLoc.reopenedCards[cid];
        const cRem = sRem.reopenedCards && sRem.reopenedCards[cid];
        if (cLoc && !cRem) mergedReopenedCards[cid] = Object.assign({}, cLoc);
        else if (!cLoc && cRem) mergedReopenedCards[cid] = Object.assign({}, cRem);
        else if (cLoc && cRem) {
          const tLoc = Date.parse(cLoc.reopenedAt || '') || 0;
          const tRem = Date.parse(cRem.reopenedAt || '') || 0;
          if (tRem !== tLoc) mergedReopenedCards[cid] = Object.assign({}, tRem > tLoc ? cRem : cLoc);
          else mergedReopenedCards[cid] = Object.assign({}, newerIsIncoming ? cRem : cLoc);
        }
      });

      const mergedParentUndos = {};
      const allUndoCids = new Set([
        ...Object.keys(sLoc.parentUndos || {}),
        ...Object.keys(sRem.parentUndos || {})
      ]);
      Array.from(allUndoCids).sort().forEach((cid) => {
        const uLoc = sLoc.parentUndos && sLoc.parentUndos[cid];
        const uRem = sRem.parentUndos && sRem.parentUndos[cid];
        if (uLoc && !uRem) mergedParentUndos[cid] = Object.assign({}, uLoc);
        else if (!uLoc && uRem) mergedParentUndos[cid] = Object.assign({}, uRem);
        else if (uLoc && uRem) {
          const rLoc = Number(uLoc.earnRound) || (uLoc.targetEarnId ? parseCardEarnRound(uLoc.targetEarnId) : 0);
          const rRem = Number(uRem.earnRound) || (uRem.targetEarnId ? parseCardEarnRound(uRem.targetEarnId) : 0);
          const tLoc = Date.parse(uLoc.undoneAt || '') || 0;
          const tRem = Date.parse(uRem.undoneAt || '') || 0;
          if (rRem !== rLoc) mergedParentUndos[cid] = Object.assign({}, rRem > rLoc ? uRem : uLoc);
          else if (tRem !== tLoc) mergedParentUndos[cid] = Object.assign({}, tRem > tLoc ? uRem : uLoc);
          else if ((uRem.reviewAt || '') !== (uLoc.reviewAt || '')) {
            mergedParentUndos[cid] = Object.assign({}, (uRem.reviewAt || '') > (uLoc.reviewAt || '') ? uRem : uLoc);
          }
          else if ((uRem.offsetCoinId || '') !== (uLoc.offsetCoinId || '')) {
            mergedParentUndos[cid] = Object.assign({}, (uRem.offsetCoinId || '') > (uLoc.offsetCoinId || '') ? uRem : uLoc);
          } else {
            mergedParentUndos[cid] = Object.assign({}, newerIsIncoming ? uRem : uLoc);
          }
        }
      });

      merged.season90 = {
        optedIn: Boolean(sLoc.optedIn || sRem.optedIn),
        startDate: startDates[0] || '',
        ownedSkus: owned,
        purchasedSkus: purchased,
        equipped: mergedEquipped,
        equippedMeta: mergedEquippedMeta,
        favoriteSku: sPrimary.favoriteSku || sSecondary.favoriteSku || '',
        claimedMilestones: milestones,
        claimedStarterChoices: starters,
        starterChoiceMeta: starterMeta,
        claimedMilestoneChoices: milestoneChoices,
        milestoneChoiceMeta: milestoneChoiceMeta,
        minDoneByDate: minDone,
        requiredGoalByDate: reqGoal,
        pendingWeeklyAdjustment: mergedPendingAdj,
        appliedWeeklyAdjustmentIds: Array.from(appliedAdjSet).sort(),
        weeklyAdjEffects: mergedWeeklyAdjEffects,
        manualMissionEdits: mergedManualMissionEdits,
        missionRequiredMap: mergedMissionRequiredMap,
        reopenedCards: mergedReopenedCards,
        parentUndos: mergedParentUndos,
        stampsByDate: stamps,
        activePreset: mergedActivePreset
      };
    }
    return JSON.stringify(merged);
  }

  function getKidSeason90State(kidId) {
    const kid = getKid(kidId);
    if (!kid) return defaultSeason90SubState();
    const av = parseAvatarState(kid.avatar_state) || {};
    const s90 = normalizeSeason90SubState(av.season90);
    const ledgerPurchased = getKidLedgerPurchasedSkus(kidId);
    if (ledgerPurchased.length > 0) {
      const pSet = new Set([...s90.purchasedSkus, ...ledgerPurchased]);
      const oSet = new Set([...s90.ownedSkus, ...ledgerPurchased]);
      s90.purchasedSkus = Array.from(pSet).sort();
      s90.ownedSkus = Array.from(oSet).sort();
    }
    return s90;
  }

  function writeKidSeason90StateInMemory(kidId, s90) {
    const kid = getKid(kidId);
    if (!kid) return false;
    const av = parseAvatarState(kid.avatar_state) || {};
    av.season90 = normalizeSeason90SubState(s90);
    av.avatar_rev = (Number(av.avatar_rev) || 0) + 1;
    av.updatedAt = Math.max(Number(av.updatedAt) || 0, Date.now());
    kid.avatar_state = JSON.stringify(av);
    kid.updated_at = new Date().toISOString();
    return true;
  }

  // P1-1: Explicit opt-in for existing kids (never auto-start or retroactively count old cards)
  function optInSeason90(kidId, startDateOverride) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const startDate = (startDateOverride && isValidLocalDateStr(String(startDateOverride)))
      ? String(startDateOverride)
      : formatDateLocal(new Date());
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    const s90 = getKidSeason90State(kidId);
    s90.optedIn = true;
    if (!s90.startDate) s90.startDate = startDate;
    writeKidSeason90StateInMemory(kidId, s90);
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, optedIn: true, startDate: s90.startDate };
  }

  function getCoinDateStr(coinRow) {
    if (coinRow && typeof coinRow.meta_date === 'string' && isValidLocalDateStr(coinRow.meta_date)) {
      return coinRow.meta_date;
    }
    if (coinRow && typeof coinRow.ref_id === 'string' && coinRow.ref_id.startsWith('min_')) {
      const d = coinRow.ref_id.slice(4);
      if (isValidLocalDateStr(d)) return d;
    }
    if (coinRow && coinRow.ref_id) {
      const card = state.day_card.find((c) => c.id === coinRow.ref_id);
      if (card && isValidLocalDateStr(card.date)) return card.date;
    }
    if (coinRow && coinRow.created_at) {
      const dt = new Date(coinRow.created_at);
      if (!isNaN(dt.getTime())) return formatDateLocal(dt);
    }
    return '';
  }

  function getEarnedCoinsForDateByKind(kidId, dateStr, kind) {
    return state.coin
      .filter((c) => c.kid_id === kidId && c.kind === kind && Number(c.delta) > 0 && getCoinDateStr(c) === dateStr)
      .reduce((s, c) => s + (Number(c.delta) || 0), 0);
  }

  function getEarnedCoinsForWeekByKind(kidId, weekStartStr, kind) {
    return state.coin
      .filter((c) => {
        if (c.kid_id !== kidId || c.kind !== kind || Number(c.delta) <= 0) return false;
        const d = getCoinDateStr(c);
        return d && getWeekStartForDateStr(d) === weekStartStr;
      })
      .reduce((s, c) => s + (Number(c.delta) || 0), 0);
  }

  function getEarnedCoinsForDate(kidId, dateStr) {
    return getEarnedCoinsForDateByKind(kidId, dateStr, 'block') + getEarnedCoinsForDateByKind(kidId, dateStr, 'minimum');
  }

  function getEarnedCoinsForWeek(kidId, weekStartStr) {
    return getEarnedCoinsForWeekByKind(kidId, weekStartStr, 'block') + getEarnedCoinsForWeekByKind(kidId, weekStartStr, 'minimum');
  }

  // P0-2: Exact 9+1 / 45+5 planned vs minimum allowance (minimum uses separate +1/day, +5/week allowance)
  function computeAllowedSeason90Earn(kidId, dateStr, requestedDelta, kind) {
    const req = Math.round(Number(requestedDelta) || 0);
    if (req <= 0) return 0;
    const rewardKind = kind === 'minimum' ? 'minimum' : 'block';
    const weekStart = getWeekStartForDateStr(dateStr);

    if (rewardKind === 'minimum') {
      const minDailyUsed = getEarnedCoinsForDateByKind(kidId, dateStr, 'minimum');
      const allowedDay = Math.max(0, 1 - minDailyUsed);
      const s90Min = getKidSeason90State(kidId);
      // Legacy non-opted-in homes keep v2.6.7 +1C/day without 5/week cap
      if (!s90Min.optedIn) {
        return Math.max(0, Math.min(req, allowedDay));
      }
      const minWeekUsed = getEarnedCoinsForWeekByKind(kidId, weekStart, 'minimum');
      const allowedWeek = Math.max(0, 5 - minWeekUsed);
      return Math.max(0, Math.min(req, allowedDay, allowedWeek));
    }

    const s90 = getKidSeason90State(kidId);
    if (!s90.activePreset) return req;
    const dailyCap = Number(s90.activePreset.dailyPlannedCap);
    const weeklyCap = Number(s90.activePreset.weeklyPlannedCap);
    let allowed = req;
    if (Number.isFinite(dailyCap) && dailyCap > 0) {
      const dailyUsed = getEarnedCoinsForDateByKind(kidId, dateStr, 'block');
      allowed = Math.min(allowed, Math.max(0, dailyCap - dailyUsed));
    }
    if (Number.isFinite(weeklyCap) && weeklyCap > 0) {
      const weekUsed = getEarnedCoinsForWeekByKind(kidId, weekStart, 'block');
      allowed = Math.min(allowed, Math.max(0, weeklyCap - weekUsed));
    }
    return Math.max(0, allowed);
  }

  function getSeason90ElapsedWeek(startDateStr, refDateStr) {
    if (!isValidLocalDateStr(startDateStr) || !isValidLocalDateStr(refDateStr)) return 0;
    const d0 = parseDateLocal(startDateStr);
    const d1 = parseDateLocal(refDateStr);
    const diffDays = Math.floor((d1.getTime() - d0.getTime()) / 86400000);
    if (diffDays < 0) return 0;
    return Math.floor(diffDays / 7) + 1;
  }

  function getSeason90DayStatus(kidId, dateStr) {
    const d = isValidLocalDateStr(dateStr) ? dateStr : formatDateLocal(new Date());
    const s90 = getKidSeason90State(kidId);
    const doneCards = state.day_card.filter((c) => c.kid_id === kidId && c.date === d && c.status === 'done');
    const reqMissions = state.mission.filter((m) => m.kid_id === kidId && m.active && !m.deleted && m.required);
    const configuredReqTarget = (s90.activePreset && Number(s90.activePreset.requiredMissionsPerDay)) || 0;
    const reqTarget = reqMissions.length > 0
      ? (configuredReqTarget > 0 ? Math.min(configuredReqTarget, reqMissions.length) : Math.min(reqMissions.length, 2))
      : (configuredReqTarget > 0 ? configuredReqTarget : 1);
    const doneReqCount = doneCards.filter((c) => {
      const m = state.mission.find((x) => x.id === c.mission_id);
      return m ? Boolean(m.required) : true;
    }).length;
    const minDone = getNetCoinsForRef(kidId, `min_${d}`) > 0 || Boolean(s90.minDoneByDate && s90.minDoneByDate[d]);
    const requiredMet = doneReqCount >= reqTarget && reqTarget > 0;
    const isActivityDay = Boolean(s90.stampsByDate && s90.stampsByDate[d]) || doneCards.length > 0 || minDone;
    return {
      date: d,
      minDone,
      completedPlannedCount: doneCards.length,
      doneRequiredCount: doneReqCount,
      requiredTarget: reqTarget,
      requiredMet,
      isActivityDay
    };
  }

  function recordSeason90ActivityStamp(kidId, dateStr, sourceKind) {
    if (!isValidLocalDateStr(dateStr)) return false;
    const s90 = getKidSeason90State(kidId);
    // P1-1: Existing kids who never opted in do not silently start Season 90
    if (!s90.optedIn && !s90.startDate) return false;
    if (s90.startDate && dateStr < s90.startDate) return false;

    let changed = false;
    if (!s90.startDate) {
      s90.startDate = dateStr;
      changed = true;
    }
    const dayStatus = getSeason90DayStatus(kidId, dateStr);
    if (dayStatus.requiredMet && (!s90.requiredGoalByDate || !s90.requiredGoalByDate[dateStr])) {
      if (!s90.requiredGoalByDate) s90.requiredGoalByDate = {};
      s90.requiredGoalByDate[dateStr] = true;
      changed = true;
    }
    if (!s90.stampsByDate[dateStr]) {
      s90.stampsByDate[dateStr] = true;
      changed = true;
    }

    // P1-1: 13-week free milestones require BOTH elapsed calendar week AND cumulative active days
    const validStamps = Object.keys(s90.stampsByDate).filter((d) => d >= s90.startDate);
    const totalStamps = validStamps.length;
    const elapsedWeek = getSeason90ElapsedWeek(s90.startDate, dateStr);
    if (season90CatalogCache && Array.isArray(season90CatalogCache.items)) {
      const freeMilestones = season90CatalogCache.items
        .filter((it) => it.kind === 'free_milestone' && it.price === 0 && it.week >= 1 && it.week <= 13)
        .sort((a, b) => a.week - b.week);
      freeMilestones.forEach((m) => {
        const neededDays = m.week === 1 ? 1 : (m.week - 1) * 3;
        if (elapsedWeek >= m.week && totalStamps >= neededDays && !s90.claimedMilestones.includes(m.sku)) {
          s90.claimedMilestones.push(m.sku);
          if (!s90.ownedSkus.includes(m.sku)) s90.ownedSkus.push(m.sku);
          changed = true;
        }
      });
    }
    if (changed) writeKidSeason90StateInMemory(kidId, s90);
    return changed;
  }

  // Strict Season 90 reward grant API (identical validation & 9+1/45+5 caps)
  function grantSeason90Reward(kidId, params) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    if (!params || typeof params !== 'object') return { ok: false, reason: 'invalid_params' };

    const kind = params.kind === 'minimum' ? 'minimum' : 'block';
    const dateStr = String(params.date || '');
    if (!isValidLocalDateStr(dateStr)) return { ok: false, reason: 'invalid_date' };

    const s90 = getKidSeason90State(kidId);
    if (s90.optedIn && s90.startDate && dateStr < s90.startDate) {
      return { ok: false, reason: 'before_season_start' };
    }
    const todayStr = formatDateLocal(new Date());
    if (dateStr > todayStr) {
      return { ok: false, reason: 'future_date_rejected' };
    }
    if (kind === 'minimum' && dateStr !== todayStr) {
      return { ok: false, reason: 'today_only_minimum' };
    }

    const amount = Number(params.amount);
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
      return { ok: false, reason: 'invalid_amount' };
    }

    let refId = '';
    let note = '';
    if (kind === 'block') {
      const card = state.day_card.find((c) => c.id === params.cardId && c.kid_id === kidId && c.home_id === kid.home_id);
      if (!card) return { ok: false, reason: 'card_not_found' };
      if (card.status !== 'done') return { ok: false, reason: 'card_not_completed' };
      if (String(card.date) !== dateStr) return { ok: false, reason: 'card_date_mismatch' };
      if (card.mission_id) {
        const mExists = state.mission.some((m) => m.id === card.mission_id && m.home_id === kid.home_id);
        if (!mExists) return { ok: false, reason: 'mission_not_found' };
      }
      if (Number(card.coin_value) !== amount) return { ok: false, reason: 'amount_mismatch' };
      refId = card.id;
      note = card.title || '미션 완료';
    } else {
      if (amount !== 1) return { ok: false, reason: 'minimum_must_be_1' };
      refId = `min_${dateStr}`;
      note = `최소선 (${kid.min_minutes}분)`;
    }

    const evId = buildSeason90EventId(kind === 'minimum' ? 'min' : 'earn', kid.home_id, kidId, dateStr, refId);
    if (state.coin.some((c) => c.id === evId) || getNetCoinsForRef(kidId, refId) > 0) {
      return { ok: true, idempotent: true, granted: 0, eventId: evId };
    }

    const allowed = computeAllowedSeason90Earn(kidId, dateStr, amount, kind);
    if (kind === 'block') {
      const dailyCap = s90.activePreset ? Number(s90.activePreset.dailyPlannedCap) : (Number(params.dailyCap) || 0);
      const weeklyCap = s90.activePreset ? Number(s90.activePreset.weeklyPlannedCap) : (Number(params.weeklyCap) || 0);
      if (dailyCap > 0 && getEarnedCoinsForDateByKind(kidId, dateStr, 'block') + amount > dailyCap) {
        return { ok: false, reason: 'daily_cap_exceeded' };
      }
      if (weeklyCap > 0 && getEarnedCoinsForWeekByKind(kidId, getWeekStartForDateStr(dateStr), 'block') + amount > weeklyCap) {
        return { ok: false, reason: 'weekly_cap_exceeded' };
      }
    } else if (allowed < 1) {
      const minDailyUsed = getEarnedCoinsForDateByKind(kidId, dateStr, 'minimum');
      return { ok: false, reason: minDailyUsed >= 1 ? 'daily_cap_exceeded' : 'weekly_cap_exceeded' };
    }

    const snapCoinLen = state.coin.length;
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;

    const hp = getHomePref(kid.home_id);
    const coinRow = {
      id: evId, home_id: kid.home_id, kid_id: kidId,
      created_at: new Date().toISOString(), kind, delta: amount,
      ref_id: refId, note, device: hp.deviceName || '우리 집 기기',
      meta_date: dateStr
    };
    state.coin.push(coinRow);
    recordSeason90ActivityStamp(kidId, dateStr);

    const saved = save([{ table: 'coin', row: coinRow }, { table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      state.coin.length = snapCoinLen;
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, idempotent: false, granted: amount, eventId: evId, coin: coinRow };
  }

  function getPendingCoins(kidId) {
    return state.day_card
      .filter((c) => c.kid_id === kidId && c.status === 'pending_review')
      .reduce((s, c) => s + Math.max(0, Number(c.coin_value) || 0), 0);
  }

  // P1-1: Starter requires opt-in + 3 DISTINCT valid activity days after startDate
  function getStarterFreeStatus(kidId) {
    const kid = getKid(kidId);
    const s90 = getKidSeason90State(kidId);
    const distinctActiveDays = s90.optedIn
      ? Object.keys(s90.stampsByDate || {}).filter((d) => isValidLocalDateStr(d) && (!s90.startDate || d >= s90.startDate)).length
      : 0;
    const cat = season90CatalogCache;
    const optsMap = (cat && cat.starterChoiceOptions) || {
      first_completion: ['season90_st_hat', 'season90_st_badge'],
      third_activity: ['season90_st_scarf', 'season90_st_lamp']
    };
    const resolveOpts = (skus) => skus.map((sku) => (cat && cat.items ? cat.items.find((it) => it.sku === sku) : null)).filter(Boolean);
    return {
      kidId,
      optedIn: Boolean(s90.optedIn),
      startDate: s90.startDate || '',
      distinctActiveDays,
      totalActivities: distinctActiveDays,
      firstCompletion: {
        stage: 'first_completion',
        eligible: !!kid && !!s90.optedIn && distinctActiveDays >= 1,
        claimed: !!s90.claimedStarterChoices.first_completion,
        claimedSku: s90.claimedStarterChoices.first_completion || '',
        options: resolveOpts(optsMap.first_completion || [])
      },
      thirdActivity: {
        stage: 'third_activity',
        eligible: !!kid && !!s90.optedIn && distinctActiveDays >= 3,
        claimed: !!s90.claimedStarterChoices.third_activity,
        claimedSku: s90.claimedStarterChoices.third_activity || '',
        options: resolveOpts(optsMap.third_activity || [])
      }
    };
  }

  function claimStarterFreeReward(kidId, stage, chosenSku, autoEquip = true) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    if (stage !== 'first_completion' && stage !== 'third_activity') {
      return { ok: false, reason: 'invalid_stage' };
    }
    if (!season90CatalogCache || !Array.isArray(season90CatalogCache.items)) {
      return { ok: false, reason: 'catalog_not_loaded' };
    }
    const status = getStarterFreeStatus(kidId);
    const stInfo = stage === 'first_completion' ? status.firstCompletion : status.thirdActivity;
    if (!stInfo.eligible) return { ok: false, reason: 'not_eligible' };
    if (stInfo.claimed) return { ok: false, reason: 'already_claimed', claimedSku: stInfo.claimedSku };
    const validItem = stInfo.options.find((it) => it.sku === chosenSku);
    if (!validItem) return { ok: false, reason: 'invalid_starter_sku' };

    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    const s90 = getKidSeason90State(kidId);
    const nowMs = Date.now();
    s90.claimedStarterChoices[stage] = chosenSku;
    s90.starterChoiceMeta[stage] = { sku: chosenSku, chosenAt: nowMs };
    if (!s90.ownedSkus.includes(chosenSku)) s90.ownedSkus.push(chosenSku);
    if (autoEquip && validItem.slot) {
      s90.equipped[validItem.slot] = chosenSku;
      s90.equippedMeta[validItem.slot] = { sku: chosenSku, updatedAt: nowMs };
    }
    writeKidSeason90StateInMemory(kidId, s90);

    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, stage, sku: chosenSku, item: validItem, equipped: !!autoEquip };
  }

  function equipSeason90Item(kidId, sku) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    if (!season90CatalogCache) return { ok: false, reason: 'catalog_not_loaded' };
    const item = season90CatalogCache.items.find((it) => it.sku === sku);
    if (!item) return { ok: false, reason: 'sku_not_found' };
    const s90 = getKidSeason90State(kidId);
    if (!s90.ownedSkus.includes(sku)) return { ok: false, reason: 'not_owned' };

    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    const slot = item.slot || 'prop';
    s90.equipped[slot] = sku;
    s90.equippedMeta[slot] = { sku, updatedAt: Date.now() };
    writeKidSeason90StateInMemory(kidId, s90);
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, slot, sku };
  }

  function unequipSeason90Slot(kidId, slot) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    const s90 = getKidSeason90State(kidId);
    delete s90.equipped[slot];
    // P0-3: Write explicit null tombstone so older remote sync cannot resurrect unequipped slot
    s90.equippedMeta[slot] = { sku: null, updatedAt: Date.now() };
    writeKidSeason90StateInMemory(kidId, s90);
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, slot };
  }

  function setFavoriteSeason90Goal(kidId, sku) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const s90 = getKidSeason90State(kidId);
    if (sku && season90CatalogCache && !season90CatalogCache.items.some((it) => it.sku === sku)) {
      return { ok: false, reason: 'sku_not_found' };
    }
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    s90.favoriteSku = sku || '';
    writeKidSeason90StateInMemory(kidId, s90);
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, favoriteSku: s90.favoriteSku };
  }

  // P1-4: Non-pressuring recent-pace ETA for pinned favorite goal
  function getFavoriteGoalPaceEta(kidId, refDateOverride) {
    const s90 = getKidSeason90State(kidId);
    if (!s90.favoriteSku || !season90CatalogCache || !Array.isArray(season90CatalogCache.items)) return null;
    const item = season90CatalogCache.items.find((it) => it.sku === s90.favoriteSku);
    if (!item) return null;
    const kid = getKid(kidId);
    const isSynced = Boolean(kid && canSync(kid.home_id));
    const isPaid = !item.freeUnlock && Number(item.price || 0) > 0;
    const balance = getCoinBalance(kidId);
    const remaining = Math.max(0, Number(item.price || 0) - balance);
    if (isSynced && isPaid) {
      const syncLabel = remaining <= 0
        ? '목표 코인 달성! (동기화 가정은 유료 상점 구매 보류 중 · 무료 성장판 보상은 정상 이용)'
        : `동기화 가정 유료 구매 보류 중 · 목표 코인까지 ${remaining}C 남음`;
      return { sku: item.sku, name: item.name, price: item.price, balance, remaining, blockedBySync: true, label: syncLabel };
    }
    if (remaining <= 0) {
      return { sku: item.sku, name: item.name, price: item.price, balance, remaining: 0, blockedBySync: false, label: '지금 바로 교환할 수 있어요!' };
    }
    const refDt = (refDateOverride && isValidLocalDateStr(refDateOverride)) ? parseDateLocal(refDateOverride) : new Date();
    const refStr = formatDateLocal(refDt);
    const twoWeeksAgo = new Date(refDt.getTime() - 13 * 86400000);
    const minStr = formatDateLocal(twoWeeksAgo);
    const recentEarned = state.coin
      .filter((c) => c.kid_id === kidId && (c.kind === 'block' || c.kind === 'minimum') && Number(c.delta) > 0)
      .filter((c) => { const d = getCoinDateStr(c); return d >= minStr && d <= refStr; })
      .reduce((s, c) => s + Number(c.delta || 0), 0);
    const weeklyPace = recentEarned > 0 ? recentEarned / 2 : (s90.activePreset ? Math.max(5, Math.round(Number(s90.activePreset.weeklyPlannedCap || 15) * 0.6)) : 12);
    const estWeeks = Math.max(1, Math.ceil(remaining / Math.max(1, weeklyPace)));
    const label = estWeeks === 1
      ? `지금 페이스대로 천천히 모으면 다음 주쯤 (${remaining}C 남음)`
      : `지금 페이스대로 천천히 모으면 약 ${estWeeks}주쯤 (${remaining}C 남음)`;
    return { sku: item.sku, name: item.name, price: item.price, balance, remaining, weeklyPace: Math.round(weeklyPace * 10) / 10, estWeeks, label };
  }

  // P1-3: Free milestone choice packs (2-3 visual choices per stage, permanent ownership, works in synced & offline homes)
  // v2.7.4: Distinct decorative choice rewards per stage — zero overlap with starter_free or auto-owned free_milestone items
  const FREE_MILESTONE_CHOICE_STAGES = [
    { week: 1, title: '1주차 무료 꾸미기 선택', skus: ['season90_w01_a', 'season90_w01_b'] },
    { week: 2, title: '2주차 무료 꾸미기 선택', skus: ['season90_w02_a', 'season90_w02_b'] },
    { week: 4, title: '4주차 무료 꾸미기 선택', skus: ['season90_w04_a', 'season90_w04_b'] },
    { week: 6, title: '6주차 무료 꾸미기 선택', skus: ['season90_w06_a', 'season90_w06_b'] },
    { week: 8, title: '8주차 무료 꾸미기 선택', skus: ['season90_w08_a', 'season90_w08_b'] },
    { week: 10, title: '10주차 무료 꾸미기 선택', skus: ['season90_w10_a', 'season90_w10_b'] },
    { week: 13, title: '13주차 완주 무료 꾸미기 선택', skus: ['season90_w13_a', 'season90_w13_b', 'season90_w13_c'] }
  ];

  function getFreeMilestoneChoiceStatus(kidId) {
    const s90 = getKidSeason90State(kidId);
    const cat = season90CatalogCache;
    const todayStr = formatDateLocal(new Date());
    const validStamps = s90.optedIn ? Object.keys(s90.stampsByDate || {}).filter((d) => !s90.startDate || d >= s90.startDate).length : 0;
    const elapsedWeek = s90.optedIn && s90.startDate ? Math.max(1, getSeason90ElapsedWeek(s90.startDate, todayStr)) : 0;
    return FREE_MILESTONE_CHOICE_STAGES.map((st) => {
      const neededDays = st.week === 1 ? 1 : (st.week - 1) * 3;
      const eligible = Boolean(s90.optedIn && elapsedWeek >= st.week && validStamps >= neededDays);
      const claimedSku = (s90.claimedMilestoneChoices && s90.claimedMilestoneChoices['w' + st.week]) || '';
      const ownedSet = new Set([...(s90.ownedSkus || []), ...(s90.purchasedSkus || [])]);
      const allOptions = st.skus.map((sku) => (cat && cat.items ? cat.items.find((it) => it.sku === sku) : null)).filter(Boolean);
      const selectableOptions = allOptions.filter((it) => !ownedSet.has(it.sku));
      const options = selectableOptions.length > 0 ? selectableOptions : allOptions;
      return {
        week: st.week, title: st.title, neededDays, eligible,
        claimed: Boolean(claimedSku), claimedSku,
        options, allOptions, allOptionsOwned: selectableOptions.length === 0 && allOptions.length > 0
      };
    });
  }

  function claimFreeMilestoneChoice(kidId, week, chosenSku, autoEquip = true) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    const stages = getFreeMilestoneChoiceStatus(kidId);
    const st = stages.find((x) => x.week === Number(week));
    if (!st) return { ok: false, reason: 'invalid_stage' };
    if (!st.eligible) return { ok: false, reason: 'not_eligible' };
    if (st.claimed) return { ok: false, reason: 'already_claimed', claimedSku: st.claimedSku };
    const validItem = st.options.find((it) => it.sku === chosenSku);
    if (!validItem) {
      const wasOwnedOption = (st.allOptions || []).some((it) => it.sku === chosenSku);
      if (wasOwnedOption) return { ok: false, reason: 'already_owned_option', message: '이미 보유한 아이템이에요. 다른 무료 보상을 골라주세요.' };
      return { ok: false, reason: 'invalid_choice_sku' };
    }

    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;
    const s90 = getKidSeason90State(kidId);
    const nowMs = Date.now();
    if (!s90.claimedMilestoneChoices) s90.claimedMilestoneChoices = {};
    if (!s90.milestoneChoiceMeta) s90.milestoneChoiceMeta = {};
    s90.claimedMilestoneChoices['w' + st.week] = chosenSku;
    s90.milestoneChoiceMeta['w' + st.week] = { sku: chosenSku, chosenAt: nowMs };
    if (!s90.ownedSkus.includes(chosenSku)) s90.ownedSkus.push(chosenSku);
    if (autoEquip && validItem.slot) {
      s90.equipped[validItem.slot] = chosenSku;
      s90.equippedMeta[validItem.slot] = { sku: chosenSku, updatedAt: Date.now() };
    }
    writeKidSeason90StateInMemory(kidId, s90);
    const saved = save([{ table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, week: st.week, sku: chosenSku, item: validItem, equipped: Boolean(autoEquip) };
  }

  // P0-3: Production purchase API — strictly blocks synced homes with zero client-injectable serverAdapter
  function _executeSeason90Purchase(kidId, sku, opts, internalToken) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked' };
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: 'kid_not_found' };
    if (!season90CatalogCache || !Array.isArray(season90CatalogCache.items)) {
      return { ok: false, reason: 'catalog_not_loaded' };
    }
    const item = season90CatalogCache.items.find((it) => it.sku === sku);
    if (!item) return { ok: false, reason: 'sku_not_found' };
    if (item.freeUnlock || item.price <= 0) {
      return { ok: false, reason: 'not_paid_item' };
    }
    const s90 = getKidSeason90State(kidId);
    const reqId = (opts && opts.requestId) ? String(opts.requestId).trim() : '';
    const s90LockKey = `${kidId}:s90:${sku}:${reqId || 'default'}`;
    if (_classicTxInFlight.has(s90LockKey)) {
      return { ok: false, duplicate: true, reason: 'in_flight', message: '이미 결제가 진행 중이에요.' };
    }
    const evId = buildSeason90EventId('buy', kid.home_id, kidId, 'season90', sku);
    const avForReq = getKidClassicStudioState(kidId);
    if (reqId && avForReq.processedRequestIds.includes(reqId)) {
      return { ok: false, duplicate: true, reason: 'duplicate_request', message: '이미 처리된 구매 요청이에요.' };
    }
    if (s90.ownedSkus.includes(sku) || state.coin.some((c) => c.id === evId)) {
      return { ok: false, duplicate: true, reason: 'already_owned', message: '이미 보유한 아이템이에요.' };
    }

    const isSyncedHome = canSync(kid.home_id);
    if (isSyncedHome) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          ok: false, blocked: true, reason: 'offline_sync_purchase_blocked',
          message: '오프라인 상태에서는 동기화 가정의 유료 구매를 확정할 수 없어요. 잔액과 소유권은 그대로 유지됩니다.'
        };
      }
      if (internalToken !== INTERNAL_SERVER_PURCHASE_TOKEN) {
        return {
          ok: false, blocked: true, reason: 'sync_atomic_purchase_unsupported',
          message: '동기화 연결 가정에서는 다기기 동시 구매 충돌을 막기 위해 서버 원자 결제 확인이 없는 유료 구매가 차단됩니다. 무료 보상·목표 고정·착용은 그대로 사용할 수 있어요.'
        };
      }
    }

    const balance = getCoinBalance(kidId);
    if (balance < item.price) {
      return { ok: false, reason: 'insufficient_balance', balance, price: item.price };
    }

    const snapCoinLen = state.coin.length;
    const snapAvatar = kid.avatar_state;
    const snapQueueLen = queue.length;

    const hp = getHomePref(kid.home_id);
    const coinRow = {
      id: evId, home_id: kid.home_id, kid_id: kidId,
      created_at: new Date().toISOString(), kind: 'season90_buy',
      delta: -item.price, ref_id: sku,
      note: `90일 상점: ${item.name}`, device: hp.deviceName || '우리 집 기기'
    };
    state.coin.push(coinRow);
    if (!s90.purchasedSkus.includes(sku)) s90.purchasedSkus.push(sku);
    if (!s90.ownedSkus.includes(sku)) s90.ownedSkus.push(sku);
    if (s90.favoriteSku === sku) s90.favoriteSku = '';
    if (opts && opts.autoEquip && item.slot) {
      s90.equipped[item.slot] = sku;
      s90.equippedMeta[item.slot] = { sku, updatedAt: Date.now() };
    }
    writeKidSeason90StateInMemory(kidId, s90);
    if (reqId) {
      const avAfter = _normalizeClassicAvatarState(parseAvatarState(kid.avatar_state));
      if (!avAfter.processedRequestIds.includes(reqId)) avAfter.processedRequestIds.push(reqId);
      kid.avatar_state = JSON.stringify(avAfter);
    }

    const saved = save([{ table: 'coin', row: coinRow }, { table: 'kid', row: kid }], kid.home_id);
    if (!saved) {
      state.coin.length = snapCoinLen;
      kid.avatar_state = snapAvatar;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true };
    }
    return { ok: true, sku, item, spent: item.price, balanceAfter: getCoinBalance(kidId), eventId: evId, requestId: reqId || evId };
  }

  function purchaseSeason90Item(kidId, sku, opts) {
    // Production public API strictly forbids synced paid confirmation (no client-injectable adapter or receipt)
    return _executeSeason90Purchase(kidId, sku, opts, null);
  }

  // ---- Strict Whitelist Preset Validation, Preview Diff, Conflict Choice & Atomic Apply ----
  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  }

  function hasOnlyAllowedKeys(obj, allowedList) {
    const allowed = new Set(allowedList);
    const keys = Object.keys(obj);
    const extra = keys.filter((k) => !allowed.has(k));
    return { ok: extra.length === 0, extra };
  }

  function isFiniteInt(v) {
    return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v);
  }

  const SENSITIVE_KEY_PATTERN = /(pin|password|secret|token|recovery|scripturl|familycode|email|phone|ledger|balance|home_?id|kid_?id|childname)/i;
  const PII_OR_URL_VALUE_PATTERN = /(https?:\/\/|www\.|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4})/i;

  function scanForForbiddenValues(val, path) {
    if (typeof val === 'number' && !Number.isFinite(val)) {
      return `${path}: 유한하지 않은 숫자(NaN/Infinity)는 허용되지 않습니다.`;
    }
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        const err = scanForForbiddenValues(val[i], `${path}[${i}]`);
        if (err) return err;
      }
      return null;
    }
    if (val && typeof val === 'object') {
      if (!isPlainObject(val)) return `${path}: 허용되지 않은 객체 형식입니다.`;
      const keys = Object.keys(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (SENSITIVE_KEY_PATTERN.test(k)) {
          return `${path}.${k}: 민감하거나 허용되지 않은 필드입니다.`;
        }
        const err = scanForForbiddenValues(val[k], `${path}.${k}`);
        if (err) return err;
      }
    }
    return null;
  }

  function validateSeason90Preset(rawInput) {
    let raw = rawInput;
    if (typeof rawInput === 'string') {
      try { raw = JSON.parse(rawInput); } catch (_) {
        return { ok: false, errors: ['JSON 형식이 올바르지 않습니다.'] };
      }
    }
    const errors = [];
    if (!isPlainObject(raw)) return { ok: false, errors: ['프리셋 최상위는 JSON 객체여야 합니다.'] };

    const badValErr = scanForForbiddenValues(raw, 'root');
    if (badValErr) errors.push(badValErr);

    const topCheck = hasOnlyAllowedKeys(raw, ['format', 'schemaVersion', 'presetVersion', 'presetId', 'displayName', 'settings']);
    if (!topCheck.ok) errors.push(`허용되지 않은 최상위 필드: ${topCheck.extra.join(', ')}`);

    if (raw.format !== 'today-mission/reward-preset') errors.push('format은 today-mission/reward-preset 이어야 합니다.');
    if (raw.schemaVersion !== 1) errors.push('schemaVersion은 1이어야 합니다.');
    if (typeof raw.presetVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(raw.presetVersion)) errors.push('presetVersion 형식이 올바르지 않습니다.');
    if (typeof raw.presetId !== 'string' || !/^[a-z0-9-]{3,48}$/.test(raw.presetId)) errors.push('presetId 형식이 올바르지 않습니다.');
    if (typeof raw.displayName !== 'string' || raw.displayName.trim().length < 2 || raw.displayName.trim().length > 80) {
      errors.push('displayName은 2~80자 문자열이어야 합니다.');
    } else if (PII_OR_URL_VALUE_PATTERN.test(raw.displayName)) {
      errors.push('displayName에 연락처·이메일·웹 주소는 넣을 수 없습니다.');
    }

    const st = raw.settings;
    if (!isPlainObject(st)) {
      errors.push('settings 객체가 필요합니다.');
      return { ok: false, errors };
    }
    const stCheck = hasOnlyAllowedKeys(st, ['schedule', 'missions', 'budget', 'rewardPlan', 'parentReport']);
    if (!stCheck.ok) errors.push(`허용되지 않은 settings 필드: ${stCheck.extra.join(', ')}`);

    // schedule
    const sch = st.schedule;
    if (!isPlainObject(sch)) {
      errors.push('settings.schedule 객체가 필요합니다.');
    } else {
      const schCheck = hasOnlyAllowedKeys(sch, ['days', 'recognizedDaysGoal', 'requiredMissionsPerDay', 'allowRescheduleWithinWeek']);
      if (!schCheck.ok) errors.push(`허용되지 않은 schedule 필드: ${schCheck.extra.join(', ')}`);
      if (!Array.isArray(sch.days) || sch.days.length < 1 || sch.days.length > 7) {
        errors.push('schedule.days는 1~7개의 요일(1~7) 배열이어야 합니다.');
      } else {
        const daySet = new Set();
        sch.days.forEach((d) => {
          if (!isFiniteInt(d) || d < 1 || d > 7) errors.push(`유효하지 않은 요일 값: ${d}`);
          daySet.add(d);
        });
        if (daySet.size !== sch.days.length) errors.push('schedule.days에 중복 요일이 있습니다.');
        if (!isFiniteInt(sch.recognizedDaysGoal) || sch.recognizedDaysGoal < 1 || sch.recognizedDaysGoal > sch.days.length) {
          errors.push('recognizedDaysGoal은 1 이상 schedule.days 길이 이하여야 합니다.');
        }
      }
      if (!isFiniteInt(sch.requiredMissionsPerDay) || sch.requiredMissionsPerDay < 1 || sch.requiredMissionsPerDay > 8) {
        errors.push('requiredMissionsPerDay는 1~8 정수여야 합니다.');
      }
      if (typeof sch.allowRescheduleWithinWeek !== 'boolean') errors.push('allowRescheduleWithinWeek는 불리언이어야 합니다.');
    }

    // missions
    const missions = st.missions;
    let missionCoinSum = 0;
    let requiredMissionCount = 0;
    if (!Array.isArray(missions) || missions.length < 1 || missions.length > 8) {
      errors.push('settings.missions는 1~8개 배열이어야 합니다.');
    } else {
      const tplKeys = new Set();
      missions.forEach((m, idx) => {
        if (!isPlainObject(m)) { errors.push(`missions[${idx}]는 객체여야 합니다.`); return; }
        const mc = hasOnlyAllowedKeys(m, ['templateKey', 'title', 'minutes', 'coins', 'required', 'completionPolicy']);
        if (!mc.ok) errors.push(`missions[${idx}] 허용되지 않은 필드: ${mc.extra.join(', ')}`);
        if (typeof m.templateKey !== 'string' || !/^[a-zA-Z0-9_-]{2,40}$/.test(m.templateKey)) {
          errors.push(`missions[${idx}].templateKey 형식이 올바르지 않습니다.`);
        } else if (tplKeys.has(m.templateKey)) {
          errors.push(`중복된 templateKey: ${m.templateKey}`);
        } else {
          tplKeys.add(m.templateKey);
        }
        if (typeof m.title !== 'string' || m.title.trim().length < 1 || m.title.trim().length > 60) {
          errors.push(`missions[${idx}].title은 1~60자 문자열이어야 합니다.`);
        } else if (PII_OR_URL_VALUE_PATTERN.test(m.title)) {
          errors.push(`missions[${idx}].title에 연락처·이메일·웹 주소는 넣을 수 없습니다.`);
        }
        if (!isFiniteInt(m.minutes) || m.minutes < 1 || m.minutes > 120) {
          errors.push(`missions[${idx}].minutes는 1~120 정수여야 합니다.`);
        }
        if (!isFiniteInt(m.coins) || m.coins < 1 || m.coins > 20) {
          errors.push(`missions[${idx}].coins는 1~20 정수여야 합니다.`);
        } else {
          missionCoinSum += m.coins;
        }
        if (typeof m.required !== 'boolean') errors.push(`missions[${idx}].required는 불리언이어야 합니다.`);
        else if (m.required) requiredMissionCount++;
        if (!['inherit', 'self', 'parent'].includes(m.completionPolicy)) {
          errors.push(`missions[${idx}].completionPolicy는 inherit/self/parent 중 하나여야 합니다.`);
        }
      });
      if (sch && isFiniteInt(sch.requiredMissionsPerDay) && sch.requiredMissionsPerDay > requiredMissionCount) {
        errors.push(`requiredMissionsPerDay(${sch.requiredMissionsPerDay})가 필수 미션 수(${requiredMissionCount})보다 클 수 없습니다.`);
      }
    }

    // budget
    const bud = st.budget;
    if (!isPlainObject(bud)) {
      errors.push('settings.budget 객체가 필요합니다.');
    } else {
      const bc = hasOnlyAllowedKeys(bud, ['dailyPlannedCap', 'weeklyPlannedCap', 'moneyBudgetKRW']);
      if (!bc.ok) errors.push(`허용되지 않은 budget 필드: ${bc.extra.join(', ')}`);
      if (!isFiniteInt(bud.dailyPlannedCap) || bud.dailyPlannedCap < 1 || bud.dailyPlannedCap > 30) {
        errors.push('dailyPlannedCap은 1~30 정수여야 합니다.');
      } else if (missionCoinSum > bud.dailyPlannedCap) {
        errors.push(`미션 코인 합계(${missionCoinSum})가 dailyPlannedCap(${bud.dailyPlannedCap})을 초과합니다.`);
      }
      const dayLen = (sch && Array.isArray(sch.days) && sch.days.length > 0) ? sch.days.length : 7;
      const maxCapDays = (sch && sch.allowRescheduleWithinWeek) ? Math.min(7, Math.max(dayLen, 5)) : dayLen;
      if (!isFiniteInt(bud.weeklyPlannedCap) || bud.weeklyPlannedCap < (bud.dailyPlannedCap || 1) || bud.weeklyPlannedCap > (bud.dailyPlannedCap || 30) * maxCapDays) {
        errors.push('weeklyPlannedCap이 일일 상한 및 주간 활동 일수 범위를 벗어났습니다.');
      }
      if (!isFiniteInt(bud.moneyBudgetKRW) || bud.moneyBudgetKRW < 0 || bud.moneyBudgetKRW > 100000) {
        errors.push('moneyBudgetKRW는 0~100000 정수여야 합니다.');
      }
    }

    // rewardPlan
    const rp = st.rewardPlan;
    if (!isPlainObject(rp)) {
      errors.push('settings.rewardPlan 객체가 필요합니다.');
    } else {
      const rpc = hasOnlyAllowedKeys(rp, ['catalogRef', 'durationDays', 'allowAfterEnd', 'familyChoiceEnabled', 'familyChoices']);
      if (!rpc.ok) errors.push(`허용되지 않은 rewardPlan 필드: ${rpc.extra.join(', ')}`);
      if (rp.catalogRef !== 'season90-v1') errors.push('catalogRef는 season90-v1이어야 합니다.');
      if (!isFiniteInt(rp.durationDays) || rp.durationDays < 7 || rp.durationDays > 365) errors.push('durationDays는 7~365 정수여야 합니다.');
      if (typeof rp.allowAfterEnd !== 'boolean') errors.push('allowAfterEnd는 불리언이어야 합니다.');
      if (typeof rp.familyChoiceEnabled !== 'boolean') errors.push('familyChoiceEnabled는 불리언이어야 합니다.');
      if (!Array.isArray(rp.familyChoices) || rp.familyChoices.length < 1 || rp.familyChoices.length > 10) {
        errors.push('familyChoices는 1~10개 문자열 배열이어야 합니다.');
      } else {
        rp.familyChoices.forEach((fc, idx) => {
          if (typeof fc !== 'string' || fc.trim().length < 1 || fc.trim().length > 40) {
            errors.push(`familyChoices[${idx}]는 1~40자 문자열이어야 합니다.`);
          } else if (SENSITIVE_KEY_PATTERN.test(fc) || PII_OR_URL_VALUE_PATTERN.test(fc)) {
            errors.push(`familyChoices[${idx}]에 허용되지 않은 텍스트(연락처·URL 등)가 포함되어 있습니다.`);
          }
        });
      }
    }

    // parentReport
    const pr = st.parentReport;
    if (!isPlainObject(pr)) {
      errors.push('settings.parentReport 객체가 필요합니다.');
    } else {
      const prc = hasOnlyAllowedKeys(pr, ['cadence', 'reminders', 'approvalDefault']);
      if (!prc.ok) errors.push(`허용되지 않은 parentReport 필드: ${prc.extra.join(', ')}`);
      if (pr.cadence !== 'weekly') errors.push('parentReport.cadence는 weekly여야 합니다.');
      if (!['exceptionsOnly', 'none'].includes(pr.reminders)) errors.push('parentReport.reminders는 exceptionsOnly/none 중 하나여야 합니다.');
      if (!['inherit', 'parent', 'self'].includes(pr.approvalDefault)) errors.push('parentReport.approvalDefault는 inherit/parent/self 중 하나여야 합니다.');
    }

    return { ok: errors.length === 0, errors, preset: errors.length === 0 ? raw : null };
  }

  function mapPresetDaysToDayKeys(daysArr) {
    const map = { 1: 'mon', 2: 'tue', 3: 'wed', 4: 'thu', 5: 'fri', 6: 'sat', 7: 'sun' };
    return daysArr.map((d) => map[d]).filter(Boolean).join(',');
  }

  function normalizeMissionTitle(t) {
    return String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function getMissionCoinNum(m) {
    return Number(m && (m.coin != null ? m.coin : m.coin_value)) || 1;
  }

  function _resolvePresetScheduleOverride(preset, opts) {
    const isLight = Boolean(preset && (preset.loadTier === 'light' || String(preset.presetId || '').endsWith('-light')));
    const wants5Day = Boolean(
      isLight && opts && (
        opts.scheduleDaysOverride === '5day' ||
        opts.scheduleDaysOverride === '5d' ||
        (Array.isArray(opts.scheduleDaysOverride) && opts.scheduleDaysOverride.length >= 5)
      )
    );
    const baseDays = Array.isArray(preset.settings.schedule.days) ? preset.settings.schedule.days.slice() : [1, 2, 3, 4, 5];
    const effectiveDays = wants5Day ? [1, 2, 3, 4, 5] : baseDays;
    const dailyPlannedCap = Number(preset.settings.budget.dailyPlannedCap) || 5;
    const weeklyPlannedCap = wants5Day
      ? Math.max(Number(preset.settings.budget.weeklyPlannedCap) || 0, dailyPlannedCap * effectiveDays.length)
      : Number(preset.settings.budget.weeklyPlannedCap);
    const effectiveRecognizedDaysGoal = wants5Day
      ? Math.min(effectiveDays.length, Math.max(4, Number(preset.settings.schedule.recognizedDaysGoal || 2)))
      : Math.min(effectiveDays.length, Number(preset.settings.schedule.recognizedDaysGoal || 2));
    return { wants5Day, effectiveDays, dailyPlannedCap, weeklyPlannedCap, effectiveRecognizedDaysGoal };
  }

  function previewSeason90Preset(homeId, kidId, rawPreset, opts) {
    if (isStorageWriteLocked()) return { ok: false, errors: ['저장소가 잠겨 있어 프리셋을 미리볼 수 없습니다.'] };
    if (isChildPairedDevice(homeId)) return { ok: false, errors: ['자녀 전용 기기에서는 보호자 프리셋을 적용할 수 없습니다.'] };
    const kid = getKid(kidId);
    if (!kid || kid.home_id !== homeId) return { ok: false, errors: ['대상 자녀를 찾을 수 없습니다.'] };

    const check = validateSeason90Preset(rawPreset);
    if (!check.ok) return { ok: false, errors: check.errors };
    const preset = check.preset;
    const schedOv = _resolvePresetScheduleOverride(preset, opts);

    const existingMissions = state.mission.filter((m) => m.home_id === homeId && m.kid_id === kidId);
    const items = preset.settings.missions.map((pm) => {
      const byTemplate = existingMissions.find((em) => !em.deleted && em.active && em.template_key === pm.templateKey);
      if (byTemplate) {
        return {
          templateKey: pm.templateKey,
          incoming: pm,
          action: 'update_same_template',
          existingId: byTemplate.id,
          existingTitle: byTemplate.title,
          existingCoins: getMissionCoinNum(byTemplate),
          requiresChoice: false
        };
      }
      const inactiveByTemplate = existingMissions.find((em) => !em.deleted && !em.active && em.template_key === pm.templateKey);
      if (inactiveByTemplate) {
        return {
          templateKey: pm.templateKey,
          incoming: pm,
          action: 'reactivate_same_template',
          existingId: inactiveByTemplate.id,
          existingTitle: inactiveByTemplate.title,
          existingCoins: getMissionCoinNum(inactiveByTemplate),
          requiresChoice: false
        };
      }
      const normTitle = normalizeMissionTitle(pm.title);
      const sameTitleMatches = existingMissions.filter((em) => normalizeMissionTitle(em.title) === normTitle);
      if (sameTitleMatches.length > 0) {
        const activeSameCoin = sameTitleMatches.find((em) => !em.deleted && em.active && getMissionCoinNum(em) === pm.coins);
        const hasInactiveOrDiffCoin = sameTitleMatches.some((em) => em.deleted || !em.active || getMissionCoinNum(em) !== pm.coins);
        return {
          templateKey: pm.templateKey,
          incoming: pm,
          action: 'conflict_same_title',
          canLinkExisting: !!activeSameCoin,
          candidateExistingId: activeSameCoin ? activeSameCoin.id : null,
          hasInactiveOrDiffCoin,
          requiresChoice: true,
          defaultChoice: 'create_new'
        };
      }
      return {
        templateKey: pm.templateKey,
        incoming: pm,
        action: 'create_new',
        requiresChoice: false
      };
    });

    const preservedExistingCount = existingMissions.filter((em) => !em.deleted && em.active && !items.some((it) => it.existingId === em.id)).length;
    const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
    const scheduledDayLabels = schedOv.effectiveDays.map((d) => dayNames[d] || '').filter(Boolean).join('·') + ` (주 ${schedOv.effectiveDays.length}일)`;
    const isLight = Boolean(preset.loadTier === 'light' || String(preset.presetId || '').includes('light'));
    const coinSpeedSummary = isLight
      ? `일 최대 ${schedOv.dailyPlannedCap}C · 주 최대 ${schedOv.weeklyPlannedCap}C (${schedOv.wants5Day ? '주 5일 선택 적용' : '주 3일 기본 · 주 5일 선택 시 최대 25C'})`
      : `일 최대 ${schedOv.dailyPlannedCap}C · 주 최대 ${schedOv.weeklyPlannedCap}C`;
    const sampleWeeklySave = Math.max(5, Math.round(schedOv.weeklyPlannedCap * 0.6));
    const sampleGoalWeeks = Math.max(1, Math.ceil(72 / sampleWeeklySave));
    const isSyncedHome = canSync(homeId);
    const sampleGoalEta = {
      targetCoins: 72,
      weeklySaveAssumption: sampleWeeklySave,
      estWeeks: sampleGoalWeeks,
      label: isSyncedHome
        ? `72C 대표 찜 기준 코인 적립 약 ${sampleGoalWeeks}주 (단, 동기화 가정은 유료 상점 구매 보류 중 · 무료 13주 성장판 정상 이용)`
        : `72C 대표 찜 기준 약 ${sampleGoalWeeks}주 (주간 획득의 60% 저축 가정)`
    };
    const missedDayPolicy = `주 ${schedOv.effectiveDays.length}일 중 ${schedOv.effectiveRecognizedDaysGoal}일 인정 · 놓친 날 벌점 없음(다른 날 자율 보충 가능, 코인 상한·활동일 집계와 분리, 부모 개입 최소)`;

    // v2.7.15 (Pillar C): Compute exact today-kept vs next-scheduled-day volume for BOTH keep_existing & switch_recommended
    const todayStr = formatDateLocal(new Date());
    const todayExistingCards = state.day_card.filter((dc) => dc.home_id === homeId && dc.kid_id === kidId && dc.date === todayStr && !dc.deleted);
    const baseStartDt = parseDateLocal(todayStr);
    if (todayExistingCards.length > 0) baseStartDt.setDate(baseStartDt.getDate() + 1);
    const effectiveJsDays = new Set(schedOv.effectiveDays.map((d) => (Number(d) === 7 ? 0 : Number(d))));
    let effDt = new Date(baseStartDt.getTime());
    for (let i = 0; i < 14; i++) {
      if (effectiveJsDays.has(effDt.getDay())) break;
      effDt.setDate(effDt.getDate() + 1);
    }
    const effectiveStartDate = formatDateLocal(effDt);
    const effectiveStartWeekday = dayNames[effDt.getDay()] || '';
    const effectiveStartLabel = `${effectiveStartDate} (${effectiveStartWeekday})`;
    const effDayKey = getDayKey(effDt);

    const activeExistingMissions = existingMissions.filter((em) => !em.deleted && em.active);
    const existingMatchedIds = new Set(items.filter((it) => it.existingId).map((it) => it.existingId));
    const keptOtherMissions = activeExistingMissions.filter((em) => {
      if (existingMatchedIds.has(em.id)) return false;
      const dKeys = String(em.days || '').split(',').map((s) => s.trim()).filter(Boolean);
      return dKeys.includes(effDayKey);
    });
    const presetMissionsList = items.map((it) => ({
      title: it.incoming.title,
      minutes: Number(it.incoming.minutes) || 15,
      required: it.incoming.required !== false
    }));
    const summarizeList = (arr) => ({
      totalCards: arr.length,
      totalMinutes: arr.reduce((s, x) => s + (Number(x.minutes) || 0), 0),
      requiredCount: arr.filter((x) => x.required !== false).length,
      optionalCount: arr.filter((x) => x.required === false).length
    });
    const nextDaySwitchRecommended = Object.assign(
      { date: effectiveStartDate, weekday: effectiveStartWeekday, label: effectiveStartLabel, deactivatedCount: activeExistingMissions.filter((em) => !existingMatchedIds.has(em.id)).length },
      summarizeList(presetMissionsList)
    );
    const combinedKeepList = [
      ...keptOtherMissions.map((em) => ({ title: em.title, minutes: Number(em.minutes) || 15, required: em.required !== false })),
      ...presetMissionsList
    ];
    const nextDayKeepExisting = Object.assign(
      { date: effectiveStartDate, weekday: effectiveStartWeekday, label: effectiveStartLabel, keptExistingOnDayCount: keptOtherMissions.length },
      summarizeList(combinedKeepList)
    );
    const todayKeptSummary = {
      date: todayStr,
      cardCount: todayExistingCards.length,
      totalMinutes: todayExistingCards.reduce((s, c) => s + (Number(c.minutes) || 0), 0),
      requiredCount: todayExistingCards.filter((c) => c.required !== false).length,
      optionalCount: todayExistingCards.filter((c) => c.required === false).length
    };

    return {
      ok: true,
      homeId,
      kidId,
      kidName: kid.name,
      presetId: preset.presetId,
      displayName: preset.displayName,
      budget: Object.assign({}, preset.settings.budget, { weeklyPlannedCap: schedOv.weeklyPlannedCap }),
      schedule: Object.assign({}, preset.settings.schedule, { days: schedOv.effectiveDays, recognizedDaysGoal: schedOv.effectiveRecognizedDaysGoal }),
      scheduledDayLabels,
      coinSpeedSummary,
      missedDayPolicy,
      sampleGoalEta,
      isSyncedHome,
      syncPaidShopNotice: isSyncedHome ? '동기화 연결 가정은 다기기 충돌 방지를 위해 코인 유료 상점 구매가 현재 보류 중이며, 무료 13주 성장판과 무료 꾸미기 선택 보상은 정상 이용할 수 있어요.' : '',
      rewardPlan: preset.settings.rewardPlan,
      parentReport: preset.settings.parentReport,
      items,
      preservedExistingCount,
      effectiveStartDate,
      effectiveStartLabel,
      todayKeptSummary,
      nextDayKeepExisting,
      nextDaySwitchRecommended
    };
  }

  function applySeason90Preset(homeId, kidId, rawPreset, userChoices, opts) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked', error: '저장소 잠금 상태에서는 프리셋을 적용할 수 없습니다.' };
    if (isChildPairedDevice(homeId)) return { ok: false, reason: 'child_device_blocked', error: '자녀 전용 기기에서는 보호자 프리셋을 적용할 수 없습니다.' };
    const preview = previewSeason90Preset(homeId, kidId, rawPreset, opts);
    if (!preview.ok) return { ok: false, reason: 'validation_failed', errors: preview.errors, error: preview.errors.join(' ') };

    const preset = validateSeason90Preset(rawPreset).preset;
    const kid = getKid(kidId);
    const choices = (userChoices && typeof userChoices === 'object') ? userChoices : {};
    const applyMode = (opts && opts.applyMode === 'switch_recommended') ? 'switch_recommended' : 'keep_existing';

    // Full atomic snapshot BEFORE any mutation
    const snapMissions = JSON.parse(JSON.stringify(state.mission));
    const snapDayCards = JSON.parse(JSON.stringify(state.day_card));
    const snapWeeks = JSON.parse(JSON.stringify(state.week));
    const snapKids = JSON.parse(JSON.stringify(state.kid));
    const snapQueue = JSON.parse(JSON.stringify(queue));
    const snapLocalPref = JSON.parse(JSON.stringify(localPref));

    function rollbackAll(errMsg) {
      state.mission = snapMissions;
      state.day_card = snapDayCards;
      state.week = snapWeeks;
      state.kid = snapKids;
      queue = snapQueue;
      localPref = snapLocalPref;
      return {
        ok: false, rolledBack: true, reason: 'save_failed',
        error: errMsg || '저장에 실패해 변경 사항을 모두 원래대로 되돌렸어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.'
      };
    }

    try {
      const nowIso = new Date().toISOString();
      const schedOv = _resolvePresetScheduleOverride(preset, opts);
      const effectiveDays = schedOv.effectiveDays;
      const daysStr = mapPresetDaysToDayKeys(effectiveDays);
      const changed = [];
      const activePresetMissionIds = new Set();
      let sortCursor = state.mission.filter((m) => m.home_id === homeId && m.kid_id === kidId).length + 1;
      let reactivatedCount = 0;

      preview.items.forEach((it) => {
        const pm = it.incoming;
        if ((it.action === 'update_same_template' || it.action === 'reactivate_same_template') && it.existingId) {
          if (it.action === 'reactivate_same_template') reactivatedCount += 1;
          const target = state.mission.find((m) => m.id === it.existingId);
          if (target) {
            target.title = pm.title.trim();
            target.minutes = pm.minutes;
            target.coin = pm.coins; // P0-2: Canonical mission.coin schema
            target.days = daysStr;
            target.active = true;
            target.required = pm.required;
            target.completion_policy = pm.completionPolicy;
            target.updated_at = nowIso;
            activePresetMissionIds.add(target.id);
            changed.push({ table: 'mission', row: target });
          }
          return;
        }
        if (it.action === 'conflict_same_title') {
          const choice = choices[pm.templateKey] || 'create_new';
          if (choice === 'link_existing' && it.canLinkExisting && it.candidateExistingId) {
            const target = state.mission.find((m) => m.id === it.candidateExistingId && m.active && !m.deleted && getMissionCoinNum(m) === pm.coins);
            if (target) {
              target.template_key = pm.templateKey;
              target.minutes = pm.minutes;
              target.coin = pm.coins;
              target.days = daysStr;
              target.required = pm.required;
              target.completion_policy = pm.completionPolicy;
              target.updated_at = nowIso;
              activePresetMissionIds.add(target.id);
              changed.push({ table: 'mission', row: target });
              return;
            }
          }
        }
        const newRow = {
          id: uid('m'),
          home_id: homeId,
          kid_id: kidId,
          title: pm.title.trim(),
          detail: '',
          minutes: pm.minutes,
          coin: pm.coins, // P0-2: Canonical mission.coin schema
          days: daysStr,
          active: true,
          deleted: false,
          sort: sortCursor++,
          template_key: pm.templateKey,
          required: pm.required,
          completion_policy: pm.completionPolicy,
          updated_at: nowIso
        };
        state.mission.push(newRow);
        activePresetMissionIds.add(newRow.id);
        changed.push({ table: 'mission', row: newRow });
      });

      // P1-2: Soft-deactivate old active missions when user picks 'switch_recommended' (100% preserves history/coins)
      let softDeactivatedCount = 0;
      if (applyMode === 'switch_recommended') {
        state.mission.forEach((em) => {
          if (em.home_id === homeId && em.kid_id === kidId && !em.deleted && em.active && !activePresetMissionIds.has(em.id)) {
            em.active = false;
            em.updated_at = nowIso;
            softDeactivatedCount++;
            changed.push({ table: 'mission', row: em });
          }
        });
      }

      const s90 = getKidSeason90State(kidId);
      s90.optedIn = true;
      if (!s90.startDate) {
        s90.startDate = (opts && opts.startDate && isValidLocalDateStr(opts.startDate))
          ? opts.startDate
          : formatDateLocal(new Date());
      }
      const todayForFreeze = formatDateLocal(new Date());
      const todayExistingCount = state.day_card.filter(
        (dc) => dc.home_id === homeId && dc.kid_id === kidId && dc.date === todayForFreeze && !dc.deleted
      ).length;
      const nextDayDt = parseDateLocal(todayForFreeze);
      nextDayDt.setDate(nextDayDt.getDate() + 1);
      const tomorrowDateStr = formatDateLocal(nextDayDt);
      s90.activePreset = {
        presetId: preset.presetId,
        displayName: preset.displayName,
        days: effectiveDays.slice(),
        dailyPlannedCap: schedOv.dailyPlannedCap,
        weeklyPlannedCap: schedOv.weeklyPlannedCap,
        recognizedDaysGoal: schedOv.effectiveRecognizedDaysGoal,
        requiredMissionsPerDay: preset.settings.schedule.requiredMissionsPerDay,
        allowRescheduleWithinWeek: preset.settings.schedule.allowRescheduleWithinWeek,
        durationDays: preset.settings.rewardPlan.durationDays,
        allowAfterEnd: preset.settings.rewardPlan.allowAfterEnd,
        familyChoiceEnabled: preset.settings.rewardPlan.familyChoiceEnabled,
        familyChoices: preset.settings.rewardPlan.familyChoices.slice(),
        approvalDefault: preset.settings.parentReport.approvalDefault,
        reminders: preset.settings.parentReport.reminders,
        scheduleEffectiveDate: todayExistingCount > 0 ? tomorrowDateStr : todayForFreeze,
        appliedAt: nowIso,
        updatedAt: nowIso,
        updatedAtMs: Date.now()
      };
      if (!s90.missionRequiredMap || typeof s90.missionRequiredMap !== 'object') s90.missionRequiredMap = {};
      changed.forEach((entry) => {
        if (entry && entry.table === 'mission' && entry.row && entry.row.id && typeof entry.row.required === 'boolean') {
          s90.missionRequiredMap[entry.row.id] = {
            required: entry.row.required,
            updatedAt: String(entry.row.updated_at || nowIso)
          };
        }
      });
      writeKidSeason90StateInMemory(kidId, s90);
      changed.push({ table: 'kid', row: kid });

      let saved = false;
      _internalAutomatedMissionSave = true;
      try { saved = save(changed, homeId); } finally { _internalAutomatedMissionSave = false; }
      if (!saved) return rollbackAll();
      const todayKey = formatDateLocal(new Date());
      const preservedTodayCardCount = state.day_card.filter(
        (dc) => dc.home_id === homeId && dc.kid_id === kidId && dc.date === todayKey && !dc.deleted
      ).length;
      return {
        ok: true,
        rolledBack: false,
        applyMode,
        presetId: preset.presetId,
        displayName: preset.displayName,
        appliedMissions: preview.items.length,
        preservedExistingCount: applyMode === 'switch_recommended' ? 0 : preview.preservedExistingCount,
        preservedTodayCardCount,
        scheduleEffectiveFrom: preservedTodayCardCount > 0 ? 'next_scheduled_day' : 'today',
        effectiveStartDate: preview.effectiveStartDate,
        effectiveStartLabel: preview.effectiveStartLabel,
        expectedNextDayVolume: applyMode === 'switch_recommended' ? preview.nextDaySwitchRecommended : preview.nextDayKeepExisting,
        softDeactivatedCount, reactivatedCount
      };
    } catch (err) {
      return rollbackAll(`프리셋 적용 중 오류가 발생해 원래 상태로 되돌렸어요. (${err && err.message ? err.message : '알 수 없는 오류'})`);
    }
  }

  function getWeeklyParentReport(homeId, kidId) {
    const kid = getKid(kidId);
    if (!kid || kid.home_id !== homeId) return null;
    const todayDt = new Date();
    const todayStr = formatDateLocal(todayDt);
    applyPendingWeeklyAdjustmentsIfDue(kidId, todayStr);
    const wk = ensureCurrentWeek(homeId);
    const activeDays = getActiveDaysInWeek(kidId, wk.week_id);
    const s90 = getKidSeason90State(kidId);
    const scheduledDaysArr = (s90.activePreset && Array.isArray(s90.activePreset.days) && s90.activePreset.days.length)
      ? s90.activePreset.days : [1, 2, 3, 4, 5];
    const goalDays = (s90.activePreset && s90.activePreset.recognizedDaysGoal) || Math.min(4, scheduledDaysArr.length);
    const pendingCount = state.day_card.filter((c) => c.kid_id === kidId && c.status === 'pending_review').length;
    const weekCoins = getEarnedCoinsForWeek(kidId, wk.week_id);

    // Compute actual requiredGoalDays achieved in this week + remaining scheduled days (provisional status)
    const monStr = getWeekStartStr(todayDt);
    const monDt = parseDateLocal(monStr);
    let requiredGoalDays = 0;
    let remainingScheduledDays = 0;
    const reqMap = s90.requiredGoalByDate || {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(monDt.getTime() + i * 86400000);
      const ds = formatDateLocal(d);
      if (reqMap[ds]) requiredGoalDays++;
      const dow = d.getDay();
      if (scheduledDaysArr.includes(dow) && ds > todayStr) {
        remainingScheduledDays++;
      }
    }
    const todayIsScheduledAndIncomplete = scheduledDaysArr.includes(todayDt.getDay()) && !reqMap[todayStr];
    const isProvisional = remainingScheduledDays > 0 || todayIsScheduledAndIncomplete;
    const activeReqMissionCount = state.mission.filter((m) => m.home_id === homeId && m.kid_id === kidId && m.active && !m.deleted && m.required).length;
    const requiredTargetPerDay = (s90.activePreset && Number(s90.activePreset.requiredMissionsPerDay)) || activeReqMissionCount || 1;
    const recommendation = activeDays < Math.max(1, goalDays - 1)
      ? '가볍게'
      : (activeDays >= goalDays ? '목표 한 단계 올리기' : '그대로');
    const recommendationLabel = isProvisional ? `${recommendation} (잠정)` : recommendation;
    return {
      kidId,
      kidName: kid.name,
      weekId: wk.week_id,
      activeDays,
      requiredGoalDays,
      requiredTargetPerDay,
      goalDays,
      scheduledDaysCount: scheduledDaysArr.length,
      remainingScheduledDays,
      isProvisional,
      weekCoins,
      pendingCount,
      hasException: pendingCount > 0 || (!isProvisional && activeDays === 0),
      recommendation,
      recommendationLabel,
      pendingAdjustment: s90.pendingWeeklyAdjustment || null,
      lastAdjustment: (s90.activePreset && s90.activePreset.lastWeeklyAdjustment) || null,
      options: ['그대로', '가볍게', '목표 한 단계 올리기']
    };
  }

  function getNextMondayStr(refDate) {
    const dt = refDate ? new Date(refDate.getTime()) : new Date();
    const curMonStr = getWeekStartStr(dt);
    const curMon = parseDateLocal(curMonStr);
    curMon.setDate(curMon.getDate() + 7);
    return formatDateLocal(curMon);
  }

  function applyPendingWeeklyAdjustmentsIfDue(kidId, todayStr) {
    if (isStorageWriteLocked()) return false;
    const kid = getKid(kidId);
    if (!kid) return false;
    const s90 = getKidSeason90State(kidId);
    const pend = s90.pendingWeeklyAdjustment;
    if (!pend || !pend.effectiveWeekStart || todayStr < pend.effectiveWeekStart) return false;
    const pendId = getWeeklyAdjustmentId(pend);
    if (pendId && Array.isArray(s90.appliedWeeklyAdjustmentIds) && s90.appliedWeeklyAdjustmentIds.includes(pendId)) {
      s90.pendingWeeklyAdjustment = null;
      writeKidSeason90StateInMemory(kidId, s90);
      save([{ table: 'kid', row: kid }], kid.home_id);
      return false;
    }
    // P1 (v2.7.9): Re-verify pending rank against already-applied lastWeeklyAdjustment immediately before mutating preset/missions
    const existingLa = s90.activePreset && s90.activePreset.lastWeeklyAdjustment;
    if (existingLa && typeof existingLa === 'object' && existingLa.effectiveWeekStart) {
      const aWeek = String(existingLa.effectiveWeekStart || '');
      const aTs = Number(existingLa.scheduledAtMs) || Date.parse(existingLa.scheduledAt || '') || 0;
      const aId = String(existingLa.id || '');
      const pWeek = String(pend.effectiveWeekStart || '');
      const pTs = Number(pend.scheduledAtMs) || Date.parse(pend.scheduledAt || '') || 0;
      const pId = String(pendId || '');
      const cmp = (aWeek !== pWeek) ? (aWeek > pWeek ? 1 : -1)
        : (aTs !== pTs) ? (aTs > pTs ? 1 : -1)
        : (aId !== pId) ? (aId > pId ? 1 : -1) : 0;
      if (cmp >= 0) {
        if (!Array.isArray(s90.appliedWeeklyAdjustmentIds)) s90.appliedWeeklyAdjustmentIds = [];
        if (pId && !s90.appliedWeeklyAdjustmentIds.includes(pId)) s90.appliedWeeklyAdjustmentIds.push(pId);
        s90.pendingWeeklyAdjustment = null;
        writeKidSeason90StateInMemory(kidId, s90);
        save([{ table: 'kid', row: kid }], kid.home_id);
        return false;
      }
    }

    // P1 (v2.7.4): Full atomic snapshot BEFORE mutating mission/kid/queue
    const snapMissions = JSON.parse(JSON.stringify(state.mission));
    const snapAvatar = kid.avatar_state;
    const snapKidUpdatedAt = kid.updated_at;
    const snapQueue = JSON.parse(JSON.stringify(queue));

    if (!s90.activePreset) {
      s90.optedIn = true;
      if (!s90.startDate) s90.startDate = todayStr;
      s90.activePreset = {
        presetId: 'custom-weekly',
        displayName: '우리 집 주간 계획',
        days: [1, 2, 3, 4, 5],
        dailyPlannedCap: 9,
        weeklyPlannedCap: 45,
        recognizedDaysGoal: pend.toGoal || 4,
        requiredMissionsPerDay: 1,
        durationDays: 91,
        allowAfterEnd: true,
        familyChoiceEnabled: true,
        familyChoices: ['같이 보드게임 1판', '주말 공원 산책']
      };
    }
    const nowIso = new Date().toISOString();
    const changed = [];
    s90.activePreset.recognizedDaysGoal = pend.toGoal;
    const pendRankMs = Number(pend.scheduledAtMs) || Date.parse(pend.scheduledAt || '') || 0;
    if (!s90.weeklyAdjEffects || typeof s90.weeklyAdjEffects !== 'object') s90.weeklyAdjEffects = {};
    if (pend.choice === '가볍게' && pend.targetMissionId) {
      const m = state.mission.find((x) => x.id === pend.targetMissionId && x.kid_id === kidId && !x.deleted);
      if (m && m.active) {
        m.active = false;
        m.paused_by_weekly_adj = true;
        m.paused_by_weekly_adj_id = pendId;
        m.paused_by_weekly_adj_week = String(pend.effectiveWeekStart || '');
        m.paused_by_weekly_adj_rank_ms = pendRankMs;
        m.paused_by_weekly_adj_at = nowIso;
        m.updated_at = nowIso;
        changed.push({ table: 'mission', row: m });
        if (pendId) {
          s90.weeklyAdjEffects[pendId] = {
            id: pendId,
            choice: pend.choice,
            effectiveWeekStart: String(pend.effectiveWeekStart || ''),
            scheduledAtMs: pendRankMs,
            targetMissionId: m.id,
            action: 'pause',
            appliedAt: nowIso
          };
        }
      }
    } else if ((pend.choice === '목표 한 단계 올리기' || pend.choice === '아이 선택 도전') && pend.targetMissionId) {
      const m = state.mission.find((x) => x.id === pend.targetMissionId && x.kid_id === kidId && !x.deleted);
      if (m && !m.active) {
        m.active = true;
        clearMissionWeeklyAdjMeta(m);
        m.updated_at = nowIso;
        changed.push({ table: 'mission', row: m });
        if (pendId) {
          s90.weeklyAdjEffects[pendId] = {
            id: pendId,
            choice: pend.choice,
            effectiveWeekStart: String(pend.effectiveWeekStart || ''),
            scheduledAtMs: pendRankMs,
            targetMissionId: m.id,
            action: 'resume',
            appliedAt: nowIso
          };
        }
      }
    }
    // Sync requiredMissionsPerDay with actual active required missions
    const activeReqCount = state.mission.filter((x) => x.kid_id === kidId && x.active && !x.deleted && x.required).length;
    if (activeReqCount > 0) {
      if (pend.choice === '가볍게') {
        if (!s90.activePreset.originalRequiredMissionsPerDay) {
          s90.activePreset.originalRequiredMissionsPerDay = Number(s90.activePreset.requiredMissionsPerDay) || activeReqCount;
        }
        s90.activePreset.requiredMissionsPerDay = Math.min(Number(s90.activePreset.requiredMissionsPerDay) || activeReqCount, activeReqCount);
      } else if ((pend.choice === '목표 한 단계 올리기' || pend.choice === '아이 선택 도전') && s90.activePreset.originalRequiredMissionsPerDay) {
        s90.activePreset.requiredMissionsPerDay = Math.min(Number(s90.activePreset.originalRequiredMissionsPerDay), activeReqCount);
      }
    }
    s90.activePreset.lastWeeklyAdjustment = {
      id: pendId,
      choice: pend.choice,
      fromGoal: pend.fromGoal,
      toGoal: pend.toGoal,
      effectiveWeekStart: pend.effectiveWeekStart,
      targetMissionId: pend.targetMissionId || '',
      scheduledAt: pend.scheduledAt || '',
      scheduledAtMs: Number(pend.scheduledAtMs) || Date.parse(pend.scheduledAt || '') || 0,
      missionActionText: pend.missionActionText || '',
      appliedAt: nowIso
    };
    s90.activePreset.updatedAt = nowIso;
    s90.activePreset.updatedAtMs = Date.now();
    if (!Array.isArray(s90.appliedWeeklyAdjustmentIds)) s90.appliedWeeklyAdjustmentIds = [];
    if (pendId && !s90.appliedWeeklyAdjustmentIds.includes(pendId)) {
      s90.appliedWeeklyAdjustmentIds.push(pendId);
    }
    s90.pendingWeeklyAdjustment = null;
    writeKidSeason90StateInMemory(kidId, s90);
    changed.push({ table: 'kid', row: kid });
    let saved = false;
    _internalAutomatedMissionSave = true;
    try { saved = save(changed, kid.home_id); } finally { _internalAutomatedMissionSave = false; }
    if (!saved) {
      state.mission = snapMissions;
      kid.avatar_state = snapAvatar;
      kid.updated_at = snapKidUpdatedAt;
      queue = snapQueue;
      return false;
    }
    return true;
  }

  // P1 (v2.7.12): Identify weekly-adjustment paused missions across devices even when Code.gs strips paused_by_weekly_adj
  function isMissionPausedByWeeklyAdj(m, s90) {
    if (!m || m.deleted || m.active) return false;
    const manualEdits = (s90 && s90.manualMissionEdits && typeof s90.manualMissionEdits === 'object') ? s90.manualMissionEdits : {};
    const man = manualEdits[m.id];
    const mTs = Date.parse(m.updated_at || '') || 0;
    const hasManualDisableAtOrAfter = (refTs) => {
      if (!man || (man.active !== false && !man.deleted)) return false;
      const manTs = Date.parse(man.updatedAt || '') || 0;
      return refTs > 0 ? manTs >= refTs : true;
    };
    if (m.paused_by_weekly_adj) {
      const pAtTs = Date.parse(m.paused_by_weekly_adj_at || '') || 0;
      return !hasManualDisableAtOrAfter(pAtTs);
    }
    const effects = (s90 && s90.weeklyAdjEffects && typeof s90.weeklyAdjEffects === 'object') ? s90.weeklyAdjEffects : {};
    const mUpd = String(m.updated_at || '');
    const matchedPause = Object.values(effects).find((eff) => {
      if (!eff || eff.action !== 'pause' || eff.targetMissionId !== m.id) return false;
      const effAt = String(eff.appliedAt || '');
      const effTs = Date.parse(effAt) || 0;
      if ((effAt && mUpd && effAt === mUpd) || (effTs > 0 && mTs > 0 && mTs <= effTs)) {
        return !hasManualDisableAtOrAfter(effTs);
      }
      return false;
    });
    if (matchedPause) return true;
    const la = s90 && s90.activePreset && s90.activePreset.lastWeeklyAdjustment;
    if (la && la.choice === '가볍게' && la.targetMissionId === m.id) {
      const laAt = String(la.appliedAt || '');
      const laTs = Date.parse(laAt) || 0;
      if ((laAt && mUpd && laAt === mUpd) || (laTs > 0 && mTs > 0 && mTs <= laTs)) {
        return !hasManualDisableAtOrAfter(laTs);
      }
    }
    return false;
  }

  // P1-2: Next-week scheduled 3-button adjustment (never mutates current week; adjusts real mission load when due)
  function previewWeeklyAdjustment(homeId, kidId, rawChoice) {
    const kid = getKid(kidId);
    if (!kid || kid.home_id !== homeId) return { ok: false, error: '자녀 정보를 찾을 수 없어요.' };
    const choice = rawChoice === '아이 선택 도전' ? '목표 한 단계 올리기' : rawChoice;
    if (!['그대로', '가볍게', '목표 한 단계 올리기'].includes(choice)) {
      return { ok: false, error: '유효하지 않은 주간 조정 선택이에요.' };
    }
    const s90 = getKidSeason90State(kidId);
    const curGoal = (s90.activePreset && Number(s90.activePreset.recognizedDaysGoal)) || 4;
    const maxDays = (s90.activePreset && Array.isArray(s90.activePreset.days) && s90.activePreset.days.length) || 5;
    const dailyCap = (s90.activePreset && Number(s90.activePreset.dailyPlannedCap)) || 9;
    const weeklyCap = (s90.activePreset && Number(s90.activePreset.weeklyPlannedCap)) || (dailyCap * maxDays);
    const effectiveWeekStart = getNextMondayStr(new Date());
    const activeMissions = state.mission.filter((m) => m.home_id === homeId && m.kid_id === kidId && m.active && !m.deleted);
    const optionalActive = activeMissions.filter((m) => !m.required).sort((a, b) => (b.sort || 0) - (a.sort || 0));
    const pausedByAdj = state.mission
      .filter((m) => m.home_id === homeId && m.kid_id === kidId && isMissionPausedByWeeklyAdj(m, s90))
      .sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.id || '').localeCompare(String(b.id || '')));

    const beforeMissionCount = activeMissions.length;
    const beforeDailyCoins = Math.min(dailyCap, activeMissions.reduce((s, m) => s + getMissionCoinNum(m), 0));
    const beforeWeeklyCoins = Math.min(weeklyCap, beforeDailyCoins * maxDays);

    let nextGoal = curGoal;
    let targetMissionId = '';
    let missionActionText = '미션 구성 유지';
    let afterMissionCount = beforeMissionCount;
    let afterDailyCoins = beforeDailyCoins;

    if (choice === '가볍게') {
      nextGoal = Math.max(2, curGoal - 1);
      if (optionalActive.length > 0) {
        targetMissionId = optionalActive[0].id;
        missionActionText = `선택 미션 '${optionalActive[0].title}' 1개 일시 쉬기`;
        afterMissionCount = Math.max(1, beforeMissionCount - 1);
        afterDailyCoins = Math.min(dailyCap, Math.max(0, activeMissions.reduce((s, m) => s + (m.id === targetMissionId ? 0 : getMissionCoinNum(m)), 0)));
      } else if (activeMissions.length > 1) {
        const tm = activeMissions[activeMissions.length - 1];
        targetMissionId = tm.id;
        missionActionText = `미션 '${tm.title}' 1개 일시 쉬기`;
        afterMissionCount = Math.max(1, beforeMissionCount - 1);
        afterDailyCoins = Math.min(dailyCap, Math.max(0, activeMissions.reduce((s, m) => s + (m.id === targetMissionId ? 0 : getMissionCoinNum(m)), 0)));
      }
    } else if (choice === '목표 한 단계 올리기') {
      nextGoal = Math.min(maxDays, curGoal + 1);
      if (pausedByAdj.length > 0) {
        targetMissionId = pausedByAdj[0].id;
        missionActionText = `쉬던 미션 '${pausedByAdj[0].title}' 다시 켜기`;
        afterMissionCount = beforeMissionCount + 1;
        afterDailyCoins = Math.min(dailyCap, activeMissions.reduce((s, m) => s + getMissionCoinNum(m), 0) + getMissionCoinNum(pausedByAdj[0]));
      }
    }

    const afterWeeklyCoins = Math.min(weeklyCap, afterDailyCoins * maxDays);
    const beforeWorkload = { goalDays: curGoal, scheduledDays: maxDays, activeMissions: beforeMissionCount, dailyCoins: beforeDailyCoins, weeklyCoins: beforeWeeklyCoins };
    const afterWorkload = { goalDays: nextGoal, scheduledDays: maxDays, activeMissions: afterMissionCount, dailyCoins: afterDailyCoins, weeklyCoins: afterWeeklyCoins };

    let summary = '';
    if (choice === '그대로') {
      summary = `다음 주(${effectiveWeekStart}~)에도 현재 목표(주 ${curGoal}/${maxDays}일 · 일 ${beforeMissionCount}개 미션 · 일 ${beforeDailyCoins}C / 주 최대 ${beforeWeeklyCoins}C)를 그대로 유지해요. 이번 주 계획과 코인·기록은 변하지 않아요.`;
    } else if (choice === '가볍게') {
      const goalPart = nextGoal < curGoal ? `인정 목표를 주 ${curGoal}일 -> 주 ${nextGoal}일로 낮추고` : `인정 목표는 최소 기준(주 ${curGoal}일)을 유지하고`;
      summary = `이번 주는 그대로 유지하고, 다음 주(${effectiveWeekStart}~)부터 ${goalPart} [${missionActionText}]를 적용해요. (미션 ${beforeMissionCount}개 -> ${afterMissionCount}개 · 일 ${beforeDailyCoins}C -> ${afterDailyCoins}C · 주 최대 ${beforeWeeklyCoins}C -> ${afterWeeklyCoins}C)`;
    } else {
      if (nextGoal > curGoal) {
        summary = `이번 주는 그대로 유지하고, 다음 주(${effectiveWeekStart}~)부터 인정 목표를 주 ${curGoal}일 -> 주 ${nextGoal}일로 올려요 (${missionActionText} · 미션 ${beforeMissionCount}개 -> ${afterMissionCount}개 · 일 ${beforeDailyCoins}C -> ${afterDailyCoins}C · 주 최대 ${beforeWeeklyCoins}C -> ${afterWeeklyCoins}C).`;
      } else if (targetMissionId) {
        summary = `이번 주는 그대로 유지하고, 다음 주(${effectiveWeekStart}~)부터 인정 목표는 예정일 최대치(주 ${curGoal}/${maxDays}일)를 유지하면서 [${missionActionText}]를 적용해요. (미션 ${beforeMissionCount}개 -> ${afterMissionCount}개 · 일 ${beforeDailyCoins}C -> ${afterDailyCoins}C · 주 최대 ${beforeWeeklyCoins}C -> ${afterWeeklyCoins}C)`;
      } else {
        summary = `이미 예정 요일 최대치(주 ${curGoal}/${maxDays}일)와 전체 미션(${beforeMissionCount}개)이 활성 상태여서 다음 주(${effectiveWeekStart}~)도 현재 목표와 보상 속도(일 ${beforeDailyCoins}C / 주 최대 ${beforeWeeklyCoins}C)를 그대로 유지해요.`;
      }
    }
    return {
      ok: true, kidId, kidName: kid.name, choice, curGoal, nextGoal, effectiveWeekStart,
      targetMissionId, missionActionText, beforeWorkload, afterWorkload, summary
    };
  }

  function applyWeeklyAdjustment(homeId, kidId, choice) {
    if (isStorageWriteLocked()) return { ok: false, reason: 'storage_locked', error: '저장소 잠금 상태에서는 적용할 수 없어요.' };
    if (isChildPairedDevice(homeId)) return { ok: false, reason: 'child_device_blocked', error: '자녀 기기에서는 변경할 수 없어요.' };
    const pv = previewWeeklyAdjustment(homeId, kidId, choice);
    if (!pv.ok) return pv;
    const kid = getKid(kidId);
    const snapAvatar = kid.avatar_state;
    const snapKidUpdatedAt = kid.updated_at;
    const snapQueueLen = queue.length;
    const s90 = getKidSeason90State(kidId);
    // v2.7.7 P1: Tombstone any superseded pending adjustment ID so older devices cannot resurrect it
    if (s90.pendingWeeklyAdjustment && typeof s90.pendingWeeklyAdjustment === 'object') {
      const prevId = getWeeklyAdjustmentId(s90.pendingWeeklyAdjustment);
      if (prevId) {
        if (!Array.isArray(s90.appliedWeeklyAdjustmentIds)) s90.appliedWeeklyAdjustmentIds = [];
        if (!s90.appliedWeeklyAdjustmentIds.includes(prevId)) {
          s90.appliedWeeklyAdjustmentIds.push(prevId);
        }
      }
    }
    // Schedule for next week WITHOUT mutating current week's active missions or goal
    s90.pendingWeeklyAdjustment = {
      id: uid('wadj'),
      choice: pv.choice,
      fromGoal: pv.curGoal,
      toGoal: pv.nextGoal,
      effectiveWeekStart: pv.effectiveWeekStart,
      targetMissionId: pv.targetMissionId,
      missionActionText: pv.missionActionText,
      scheduledAt: new Date().toISOString(),
      scheduledAtMs: Date.now()
    };
    writeKidSeason90StateInMemory(kidId, s90);
    const saved = save([{ table: 'kid', row: kid }], homeId);
    if (!saved) {
      kid.avatar_state = snapAvatar;
      kid.updated_at = snapKidUpdatedAt;
      queue.length = snapQueueLen;
      return { ok: false, reason: 'save_failed', rolledBack: true, error: '저장에 실패해 원래대로 되돌렸어요.' };
    }
    return Object.assign({ ok: true, scheduled: true }, pv);
  }

  global.MissionStore = {
    THEME_PRESETS, STAGE_PRESETS,
    load, loadDemoHomes, save, sync, getState,
    getLocalPref, getHomePref, updateLocalPref, updateHomePref,
    getHome, getKid, getHomeKids, getVisibleHomeKids,
    createHome, addKidToHome, deleteKidFromHome, deleteHome,
    encodePairCode, applyPairCode,
    getSyncStatus, getQueueCount, canSync,
    formatDateLocal, formatDateTimeShort, getWeekStartStr, getWeekRangeLabel,
    isSaturday, isSunday, ensureCurrentWeek, ensureTodayCards, getTodayCards: ensureTodayCards,
    getCoinBalance, getTodayCoins, getWeekMissionCount, getWeekCoins, getHomeWeekTotal,
    getActiveDaysInWeek, getKidLevel, getTodayMinimumDone, getWeeklyRewardRequestCount, getPendingRewardCoinCost,
    appendParentCoin, updateCard, completeCard, completeMinimum,
    setCardStatusByParent, cancelTodayMinimum, resetKidTodayProgress, setKidCoinBalance, resetKidAllProgress,
    parseAvatarState, saveKidAvatarState, getKidStreak, getKidWeekStamps, hasDemoHomes, hasRealHomes, removeDemoHomes,
    requestReward,
    isRewardSyncPending, approveReward, holdReward, resetRewardForNextWeek,
    submitCardForReview, approveCardReview, rejectCardReview, deleteMission, updateReward, deleteReward, setKidPraise,
    exportBackupJson, importBackupJson, healNegativeCoinBalances,
    getStorageHealth, retryLoadLocal, retrySaveLocal, inspectCorruptedRecovery, exportRawCorruptedBackup, clearCorruptedLock,
    hasParentPin, isChildPairedDevice, getHiddenKidIds, restoreHiddenKids, canSetupParentPin, setParentPin, verifyParentPin,
    setRecoveryCode, hasRecoveryMethod, verifyRecoveryCode,
    needsLegacyPinMigration, migrateLegacyLocalHomePin,
    getPinLockRemainingSec, recordPinFailure, resetPinFailures, uid,
    SEASON90_PRESET_MANIFEST, setSeason90Catalog, getSeason90Catalog, loadSeason90Catalog,
    buildSeason90EventId, isValidLocalDateStr, getKidSeason90State, optInSeason90, getPendingCoins,
    computeAllowedSeason90Earn, getSeason90ElapsedWeek, getFavoriteGoalPaceEta,
    grantSeason90Reward, getStarterFreeStatus, claimStarterFreeReward,
    equipSeason90Item, unequipSeason90Slot, setFavoriteSeason90Goal,
    purchaseSeason90Item, spendLegacyAvatarCoin, getClassicStudioCatalog, getKidClassicStudioState, equipClassicStudioItem, purchaseClassicStudioItem, rollClassicStudioGacha, reopenSkippedCard, previewCardReviewGrant, isMinimumDoneToday, getSeason90DayStatus, getFreeMilestoneChoiceStatus, claimFreeMilestoneChoice, retryPendingTxRecovery,
    validateSeason90Preset, previewSeason90Preset, applySeason90Preset,
    getWeeklyParentReport, previewWeeklyAdjustment, applyWeeklyAdjustment,
    applyPendingWeeklyAdjustmentsIfDue, mergeSeason90AvatarStates, reconcileWeeklyAdjustmentMissions, reconcileSyncedMetadata,
    hasPendingTxJournal
  };
})(window);
