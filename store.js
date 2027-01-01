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
  const storageHealth = { loadCorrupted: false, loadReadFailed: false, corruptedKeys: [], rawBackup: '', rawBackups: { state: '', queue: '', pref: '' }, lastSaveOk: true, lastError: '' };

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

  function load() {
    storageHealth.loadCorrupted = false;
    storageHealth.loadReadFailed = false;
    storageHealth.corruptedKeys = [];
    storageHealth.rawBackup = '';
    storageHealth.rawBackups = { state: '', queue: '', pref: '' };
    storageHealth.lastSaveOk = true;
    storageHealth.lastError = '';
    failedWriteKeys.clear();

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
    return Boolean(storageHealth.loadCorrupted || storageHealth.loadReadFailed);
  }

  function saveLocalOnly() {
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
    const ok1 = lsSet(STORAGE_KEY, state);
    const ok2 = lsSet(QUEUE_KEY, queue);
    const ok3 = lsSet(LOCAL_PREF_KEY, localPref);
    const allOk = ok1 && ok2 && ok3;
    failedWriteKeys.clear();
    if (!ok1) failedWriteKeys.add(STORAGE_KEY);
    if (!ok2) failedWriteKeys.add(QUEUE_KEY);
    if (!ok3) failedWriteKeys.add(LOCAL_PREF_KEY);
    storageHealth.lastSaveOk = allOk;
    if (!allOk) {
      emitStorageError('quota', '기기 저장 공간이 부족하거나 저장이 차단되어 변경 사항이 저장되지 않았습니다.', !ok1 ? STORAGE_KEY : (!ok2 ? QUEUE_KEY : LOCAL_PREF_KEY));
    } else {
      storageHealth.lastError = '';
    }
    return allOk;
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
      writeLocked: isStorageWriteLocked(),
      corruptedKeys: storageHealth.corruptedKeys.slice(),
      hasRawBackup: Boolean(storageHealth.rawBackup || storageHealth.rawBackups.state || storageHealth.rawBackups.queue || storageHealth.rawBackups.pref),
      lastSaveOk: storageHealth.lastSaveOk,
      lastError: storageHealth.lastError
    };
  }

  function retryLoadLocal() {
    load();
    return !storageHealth.loadReadFailed && !storageHealth.loadCorrupted;
  }

  function retrySaveLocal() {
    if (isStorageWriteLocked()) return false;
    return saveLocalOnly();
  }

  function exportRawCorruptedBackup() {
    if (storageHealth.corruptedKeys.length === 1 && storageHealth.corruptedKeys[0] === STORAGE_KEY) {
      return storageHealth.rawBackups.state || storageHealth.rawBackup || '';
    }
    if (storageHealth.corruptedKeys.length > 0) {
      return JSON.stringify({
        exported_at: new Date().toISOString(),
        corruptedKeys: storageHealth.corruptedKeys.slice(),
        raw: Object.assign({}, storageHealth.rawBackups)
      }, null, 2);
    }
    return storageHealth.rawBackup || '';
  }

  function clearCorruptedLock() {
    storageHealth.loadCorrupted = false;
    storageHealth.corruptedKeys = [];
    storageHealth.rawBackup = '';
    storageHealth.rawBackups = { state: '', queue: '', pref: '' };
    return saveLocalOnly();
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

  function updateLocalPref(patch) {
    localPref = Object.assign(getLocalPref(), patch);
    saveLocalOnly();
    return localPref;
  }

  function updateHomePref(homeId, patch) {
    const hp = getHomePref(homeId);
    Object.assign(hp, patch);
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

  function save(changedRecords, homeId) {
    if (isStorageWriteLocked()) {
      return saveLocalOnly();
    }
    if (Array.isArray(changedRecords) && changedRecords.length) {
      changedRecords.forEach((entry) => {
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
    if (ok && homeId && canSync(homeId)) {
      setTimeout(() => { sync(homeId).catch(() => {}); }, 150);
    }
    return ok;
  }

  function addKidToHome(homeId, opts) {
    const stage = STAGE_PRESETS[opts.stage || 'elem_low'] || STAGE_PRESETS.elem_low;
    const theme = THEME_PRESETS.find((t) => t.color === opts.color) || THEME_PRESETS[0];
    const nowIso = new Date().toISOString();
    const kidId = uid('k');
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
    state.kid.push(kidRow);

    const changed = [{ table: 'kid', row: kidRow }];
    stage.missions.forEach((m, idx) => {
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
      wk.goal = (Number(wk.goal) || 12) + kidRow.blocks_per_day * 4;
      wk.updated_at = nowIso;
      changed.push({ table: 'week', row: wk });
    }

    save(changed, homeId);
    return kidRow;
  }

  function createHome(opts) {
    const nowIso = new Date().toISOString();
    const homeId = uid('h');
    const childName = (opts.childName || '아이').trim();
    const homeName = (opts.homeName || `${childName}네`).trim();
    const homeRow = { id: homeId, name: homeName, peer_group: '', updated_at: nowIso };
    state.home.push(homeRow);

    const weekStart = getWeekStartStr(new Date());
    const stage = STAGE_PRESETS[opts.stage || 'elem_low'] || STAGE_PRESETS.elem_low;
    const wkRow = {
      id: `w_${weekStart}_${homeId}`, week_id: weekStart, home_id: homeId,
      start_date: weekStart, goal: stage.blocks_per_day * 4,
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
      parentPin: '',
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
    updateHomePref(homeId, prefPatch);

    save([{ table: 'home', row: homeRow }, { table: 'week', row: wkRow }, ...defaultRewards], homeId);

    const firstKid = addKidToHome(homeId, {
      name: childName, grade: opts.grade || stage.grade, stage: opts.stage || 'elem_low',
      avatar: opts.avatar || '🌟', color: opts.color || THEME_PRESETS[0].color
    });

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
    if (!clean.startsWith('TM2-')) throw new Error('올바른 기기 연결 코드가 아닙니다.');
    const bin = atob(clean.slice(4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload || !payload.home || typeof payload.home.id !== 'string' || !payload.home.id.trim()) throw new Error('연결 코드 데이터가 손상되었습니다.');
    if (payload.v !== 2 && payload.v !== 3) throw new Error('지원하지 않는 연결 코드 버전입니다.');
    const pairPref = payload.pref;
    if (!pairPref || typeof pairPref !== 'object' || Array.isArray(pairPref) ||
        typeof pairPref.familyCode !== 'string' || typeof pairPref.scriptUrl !== 'string') {
      throw new Error('연결 코드의 설정 데이터가 손상되었습니다.');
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
        if (inTs > exTs) {
          list[idx] = Object.assign({}, existing, row); merged++;
        } else if (inTs === exTs) {
          const rankIn = CARD_STATUS_RANK[row.status] ?? 0;
          const rankEx = CARD_STATUS_RANK[existing.status] ?? 0;
          if (rankIn > rankEx) { list[idx] = Object.assign({}, existing, row); merged++; }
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
          if (nextRow.deleted && table === 'mission') nextRow.active = false;
          list[idx] = nextRow;
          merged++;
        }
        return;
      }
      if ((row.updated_at || '') >= (existing.updated_at || '')) {
        list[idx] = Object.assign({}, existing, row); merged++;
      }
    });
    return merged;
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
      const homeQueue = queue.filter((q) => q.home_id === homeId);
      if (homeQueue.length > 0) {
        const pushRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'push', home_id: homeId, code,
            device: hp.deviceName || '우리 집 기기',
            items: homeQueue.map((b) => ({ table: b.table, row: b.row }))
          })
        });
        if (!pushRes.ok) throw new Error(`push HTTP ${pushRes.status}`);
        const pushJson = await pushRes.json();
        if (!pushJson.ok) throw new Error(pushJson.error || 'push failed');
        const sentIds = new Set(homeQueue.map((b) => b.queue_id));
        queue = queue.filter((q) => !sentIds.has(q.queue_id));
      }

      // Compatible full pull avoids missing slow-clock or offline-delayed records on both legacy and updated Apps Script
      const pullUrl = `${url}${url.includes('?') ? '&' : '?'}action=pull&home_id=${encodeURIComponent(homeId)}&code=${encodeURIComponent(code)}`;
      const pullRes = await fetch(pullUrl, { method: 'GET' });
      if (!pullRes.ok) throw new Error(`pull HTTP ${pullRes.status}`);
      const pullJson = await pullRes.json();
      if (!pullJson.ok) throw new Error(pullJson.error || 'pull failed');

      if (pullJson.data && typeof pullJson.data === 'object') {
        ['home', 'kid', 'mission', 'day_card', 'coin', 'reward', 'week', 'review', 'buddy'].forEach((t) => {
          if (Array.isArray(pullJson.data[t])) mergeRecords(t, pullJson.data[t], homeId);
        });
      }

      hp.lastSyncAt = pullJson.serverTime || new Date().toISOString();
      hp.lastSyncError = '';
      hp.syncFailSince = '';
      saveLocalOnly();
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
    const today = formatDateLocal(new Date());
    const dayKey = getDayKey(new Date());
    const nowIso = new Date().toISOString();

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
      const nextCoin = Number(m.coin) || 1;
      const nextDetail = m.detail || '';
      if (c.status === 'planned') {
        if (c.title !== m.title || c.detail !== nextDetail || Number(c.minutes) !== nextMin || Number(c.coin_value) !== nextCoin || Number(c.slot) !== slot) {
          c.title = m.title;
          c.detail = nextDetail;
          c.minutes = nextMin;
          c.coin_value = nextCoin;
          c.slot = slot;
          c.updated_at = nowIso;
          changed.push({ table: 'day_card', row: c });
        }
      } else if (c.title !== m.title || c.detail !== nextDetail || Number(c.slot) !== slot) {
        c.title = m.title;
        c.detail = nextDetail;
        c.slot = slot;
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
        title: m.title, detail: m.detail || '', minutes: Number(m.minutes) || 15, coin_value: Number(m.coin) || 1,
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
    if (getNetCoinsForRef(kidId, `min_${today}`) > 0) return true;
    return state.day_card.some((c) => c.kid_id === kidId && c.date === today && c.status === 'done');
  }

  function getWeeklyRewardRequestCount(kidId) {
    const start = getWeekStartStr(new Date());
    const startDt = parseDateLocal(start).getTime();
    const endDt = startDt + 7 * 24 * 60 * 60 * 1000;
    return getState().reward.filter((r) => {
      if (r.requested_by !== kidId || !r.requested_at) return false;
      const t = new Date(r.requested_at).getTime();
      return t >= startDt && t < endDt && (r.status === 'requested' || r.status === 'approved' || r.status === 'redeemed');
    }).length;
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

  function getNetCoinsForRef(kidId, refId) {
    return state.coin
      .filter((c) => c.kid_id === kidId && c.ref_id === refId)
      .reduce((sum, c) => sum + (Number(c.delta) || 0), 0);
  }

  function appendOffsetCoinRow(homeId, kidId, refId, delta, note) {
    const safeDelta = clampNegativeDelta(kidId, delta);
    if (!safeDelta) return null;
    const hp = getHomePref(homeId);
    const row = {
      id: uid('coin'),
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
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card || card.status === 'done') return null;
    const nowIso = new Date().toISOString();
    card.status = 'pending_review';
    card.flipped = true;
    card.ended_at = nowIso;
    card.paused_at = '';
    card.elapsed_sec = Math.max(0, Math.round(Number(elapsedSec) || 0));
    card.updated_at = nowIso;
    save([{ table: 'day_card', row: card }], card.home_id);
    return card;
  }

  function approveCardReview(cardId) {
    return completeCard(cardId);
  }

  function rejectCardReview(cardId) {
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card) return null;
    const nowIso = new Date().toISOString();
    card.status = 'planned';
    card.flipped = false;
    card.started_at = '';
    card.ended_at = '';
    card.paused_at = '';
    card.elapsed_sec = 0;
    card.updated_at = nowIso;
    save([{ table: 'day_card', row: card }], card.home_id);
    return card;
  }

  function updateReward(rewardId, homeId, patch) {
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId);
    if (!reward) return null;
    if (patch.name !== undefined) reward.name = String(patch.name).trim() || reward.name;
    if (patch.price !== undefined) reward.price = Math.max(1, Math.round(Number(patch.price) || 1));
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

  function completeCard(cardId, elapsedSec) {
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card || card.status === 'done') return null;
    const nowIso = new Date().toISOString();
    card.status = 'done'; card.flipped = true; card.ended_at = nowIso; card.paused_at = ''; card.updated_at = nowIso;
    if (elapsedSec !== undefined && elapsedSec !== null) {
      card.elapsed_sec = Math.max(0, Math.round(Number(elapsedSec) || 0));
    }
    const hp = getHomePref(card.home_id);
    const netForCard = getNetCoinsForRef(card.kid_id, card.id);
    if (netForCard <= 0) {
      const coinRow = {
        id: uid('coin'), home_id: card.home_id, kid_id: card.kid_id,
        created_at: nowIso, kind: 'block', delta: Number(card.coin_value) || 1,
        ref_id: card.id, note: card.title, device: hp.deviceName || '우리 집 기기'
      };
      state.coin.push(coinRow);
      save([{ table: 'day_card', row: card }, { table: 'coin', row: coinRow }], card.home_id);
      return { card, coin: coinRow };
    }
    save([{ table: 'day_card', row: card }], card.home_id);
    return { card, coin: null };
  }

  function completeMinimum(kidId) {
    const kid = getKid(kidId);
    if (!kid) return null;
    const today = formatDateLocal(new Date());
    const minRef = `min_${today}`;
    if (getNetCoinsForRef(kidId, minRef) > 0) return { already: true };
    const hp = getHomePref(kid.home_id);
    const row = {
      id: uid('coin'), home_id: kid.home_id, kid_id: kidId,
      created_at: new Date().toISOString(), kind: 'minimum', delta: 1,
      ref_id: minRef, note: `최소선 (${kid.min_minutes}분)`, device: hp.deviceName || '우리 집 기기'
    };
    state.coin.push(row);
    save([{ table: 'coin', row }], kid.home_id);
    return { already: false, coin: row };
  }

  function requestReward(rewardId, kidId) {
    const kid = getKid(kidId);
    if (!kid) return { ok: false, reason: '프로필을 찾지 못했어요.' };
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === kid.home_id);
    if (!reward || reward.status !== 'open') return { ok: false, reason: '이미 신청되었거나 열려 있지 않아요.' };
    if (reward.target_kid_id && reward.target_kid_id !== 'all' && reward.target_kid_id !== kidId) {
      return { ok: false, reason: '다른 자녀 전용 물건이에요.' };
    }
    if (getCoinBalance(kidId) < Number(reward.price)) return { ok: false, reason: '코인이 아직 조금 부족해.' };
    const wk = ensureCurrentWeek(kid.home_id);
    const cap = Number(wk.weekly_reward_cap) || 2;
    if (getWeeklyRewardRequestCount(kidId) >= cap) return { ok: false, reason: `이번 주 신청 상한(${cap}건)을 다 썼어.` };

    const nowIso = new Date().toISOString();
    reward.status = 'requested'; reward.requested_by = kidId; reward.requested_at = nowIso; reward.updated_at = nowIso;
    save([{ table: 'reward', row: reward }], kid.home_id);
    return { ok: true, reward };
  }

  function approveReward(rewardId, homeId) {
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId);
    if (!reward || reward.status !== 'requested') return { ok: false, reason: '승인 대기 중인 보상이 아니에요.' };
    const price = Math.abs(Number(reward.price) || 0);
    const curBal = getCoinBalance(reward.requested_by);
    if (curBal < price) {
      return { ok: false, reason: `현재 보유 코인(${curBal})이 가격(${price})보다 부족해 승인할 수 없어요.` };
    }
    const nowIso = new Date().toISOString();
    reward.status = 'approved'; reward.approved_at = nowIso; reward.updated_at = nowIso;
    const hp = getHomePref(homeId);
    const spendCoin = {
      id: `coin_spend_${reward.id}_${Date.now().toString(36)}`,
      home_id: homeId, kid_id: reward.requested_by, created_at: nowIso,
      kind: 'spend', delta: -price,
      ref_id: reward.id, note: `마켓: ${reward.name}`, device: hp.deviceName || '부모 기기'
    };
    state.coin.push(spendCoin);
    save([{ table: 'reward', row: reward }, { table: 'coin', row: spendCoin }], homeId);
    return { ok: true, reward };
  }

  function holdReward(rewardId, homeId) {
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId);
    if (!reward) return null;
    reward.status = 'open'; reward.requested_by = ''; reward.requested_at = ''; reward.updated_at = new Date().toISOString();
    save([{ table: 'reward', row: reward }], homeId);
    return reward;
  }

  function resetRewardForNextWeek(rewardId, homeId) {
    const reward = state.reward.find((r) => r.id === rewardId && r.home_id === homeId);
    if (!reward) return null;
    reward.status = 'open'; reward.requested_by = ''; reward.requested_at = ''; reward.approved_at = ''; reward.updated_at = new Date().toISOString();
    save([{ table: 'reward', row: reward }], homeId);
    return reward;
  }


  function setCardStatusByParent(cardId, newStatus, adjustCoin) {
    const card = state.day_card.find((c) => c.id === cardId);
    if (!card) return null;
    const shouldAdjust = adjustCoin !== false;
    const nowIso = new Date().toISOString();

    if (newStatus === 'done') {
      return completeCard(cardId);
    }

    const wasDone = card.status === 'done';
    const targetStatus = newStatus === 'ready' ? 'planned' : newStatus;
    if (targetStatus === 'planned') {
      card.status = 'planned';
      card.flipped = false;
      card.started_at = '';
      card.ended_at = '';
      card.paused_at = '';
      card.elapsed_sec = 0;
      card.updated_at = nowIso;
    } else if (targetStatus === 'running' || targetStatus === 'in_progress') {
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
    if (wasDone && shouldAdjust) {
      const net = getNetCoinsForRef(card.kid_id, card.id);
      if (net > 0) {
        const off = appendOffsetCoinRow(card.home_id, card.kid_id, card.id, -net, `미션 되돌리기: ${card.title}`);
        if (off) changed.push({ table: 'coin', row: off });
      }
    }
    save(changed, card.home_id);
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

  function saveKidAvatarState(kidId, avatarStateJson, incomingUpdatedAt) {
    const kid = getKid(kidId);
    if (!kid || !avatarStateJson || avatarStateJson.length > 45000) return false;
    const cur = parseAvatarState(kid.avatar_state);
    const curTs = Number(cur && cur.updatedAt) || 0;
    const incTs = Number(incomingUpdatedAt) || 0;
    if (incTs <= curTs) return false;
    kid.avatar_state = avatarStateJson;
    kid.updated_at = new Date().toISOString();
    save([{ table: 'kid', row: kid }], kid.home_id);
    return true;
  }

  // ---- 연속 달성 스트릭 & 월~일 주간 도장판 ----
  function isKidDayAchieved(kidId, dateStr) {
    const doneCard = state.day_card.some((c) => c.kid_id === kidId && c.date === dateStr && c.status === 'done');
    if (doneCard) return true;
    return getNetCoinsForRef(kidId, `min_${dateStr}`) > 0;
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
      const achieved = doneCount >= 1 || getNetCoinsForRef(kidId, `min_${dateStr}`) > 0;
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

  global.MissionStore = {
    THEME_PRESETS, STAGE_PRESETS,
    load, loadDemoHomes, save, sync, getState,
    getLocalPref, getHomePref, updateLocalPref, updateHomePref,
    getHome, getKid, getHomeKids, getVisibleHomeKids,
    createHome, addKidToHome, deleteKidFromHome, deleteHome,
    encodePairCode, applyPairCode,
    getSyncStatus, canSync,
    formatDateLocal, formatDateTimeShort, getWeekStartStr, getWeekRangeLabel,
    isSaturday, isSunday, ensureCurrentWeek, ensureTodayCards, getTodayCards: ensureTodayCards,
    getCoinBalance, getTodayCoins, getWeekMissionCount, getWeekCoins, getHomeWeekTotal,
    getActiveDaysInWeek, getKidLevel, getTodayMinimumDone, getWeeklyRewardRequestCount,
    appendParentCoin, updateCard, completeCard, completeMinimum,
    setCardStatusByParent, cancelTodayMinimum, resetKidTodayProgress, setKidCoinBalance, resetKidAllProgress,
    parseAvatarState, saveKidAvatarState, getKidStreak, getKidWeekStamps, hasDemoHomes, hasRealHomes, removeDemoHomes,
    requestReward, approveReward, holdReward, resetRewardForNextWeek,
    submitCardForReview, approveCardReview, rejectCardReview, deleteMission, updateReward, deleteReward, setKidPraise,
    exportBackupJson, importBackupJson, healNegativeCoinBalances,
    getStorageHealth, retryLoadLocal, retrySaveLocal, exportRawCorruptedBackup, clearCorruptedLock,
    hasParentPin, isChildPairedDevice, getHiddenKidIds, restoreHiddenKids, canSetupParentPin, setParentPin, verifyParentPin,
    setRecoveryCode, hasRecoveryMethod, verifyRecoveryCode,
    needsLegacyPinMigration, migrateLegacyLocalHomePin,
    getPinLockRemainingSec, recordPinFailure, resetPinFailures, uid
  };
})(window);
