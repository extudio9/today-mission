/**
 * app.js — 오늘의 미션 멀티 가정 · 다자녀 자기주도 웹앱 (v2.1)
 * 5대 개선 포함:
 * 1) 첫 방문 온보딩 화면 분리 (+우리 집 만들기 / 기기 연결 코드 / 체험 예시)
 * 2) P2 미션 수정·삭제·요일(월~토) 체크박스 + 자녀 최소선/레벨 설정 수정
 * 3) P1 부모 코인 보정(보너스 +1 / 취소 행 -1) & 최근 코인 원장 10건
 * 4) K2 타이머 완료음(Web Audio API + 음소거 토글) & S1/K0 3초 기기 연결 코드
 * 5) 부모 PIN 분실 시 가정 코드/초기화 확인으로 재설정
 */
(function () {
  'use strict';

  const S = window.MissionStore;
  const RING_CIRCUMFERENCE = 2 * Math.PI * 112;
  const DAY_LIST = [
    { key: 'mon', label: '월' },
    { key: 'tue', label: '화' },
    { key: 'wed', label: '수' },
    { key: 'thu', label: '목' },
    { key: 'fri', label: '금' },
    { key: 'sat', label: '토' },
    { key: 'sun', label: '일' }
  ];
  let deferredInstallPrompt = null;

  let currentRoute = 'k0';
  let activeKidId = null;
  let activeParentHomeId = null;
  let p2KidId = null;
  let activeCardId = null;
  let timerInterval = null;
  let timerChimedForCard = null;

  let reviewTimerInterval = null;
  let reviewRemainingSec = 30 * 60;
  let reviewRunning = false;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function callKidName(name) {
    if (!name) return '';
    const ch = name.charCodeAt(name.length - 1);
    if (ch >= 0xAC00 && ch <= 0xD7A3) return (ch - 0xAC00) % 28 !== 0 ? `${name}아` : `${name}야`;
    return name;
  }

  function formatDaysKorean(daysStr) {
    const set = new Set(String(daysStr || '').split(',').map((s) => s.trim()));
    const labels = DAY_LIST.filter((d) => set.has(d.key)).map((d) => d.label);
    if (labels.length === 7) return '매일';
    if (labels.length === 6 && !set.has('sun')) return '월~토';
    return labels.join('·') || '요일 미선택';
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function getConfirmMode(hp) {
    if (hp && hp.confirmMode) return hp.confirmMode;
    if (hp && hp.requireParentConfirm === false) return 'off';
    return 'trust_hybrid';
  }

  function formatFocusDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m === 0) return `${r}초`;
    return r > 0 ? `${m}분 ${r}초` : `${m}분`;
  }

  function shareParentReviewNotice(kid, card) {
    const targetMin = Number(card.minutes) || 15;
    const focusStr = formatFocusDuration(card.elapsed_sec || 0);
    const text = `[오늘의 미션] ${kid.name}이(가) "${card.title}" 미션을 ${focusStr}(목표 ${targetMin}분) 진행하고 부모님 확인을 요청했어요!\n👉 https://extudio9.github.io/today-mission/`;
    if (navigator.share) {
      navigator.share({ title: '오늘의 미션 완료 확인 요청', text }).catch(() => {
        copyTextSafe(text);
        showToast('알림 문구를 복사했어요! 카톡/문자에 붙여넣어 보내세요');
      });
    } else {
      copyTextSafe(text);
      showToast('알림 문구를 복사했어요! 카톡/문자에 붙여넣어 보내세요');
    }
  }

  function openSpotParentApproveModal(home, kid, card) {
    const hp = S.getHomePref(home.id);
    const targetSec = Math.max(60, (Number(card.minutes) || 15) * 60);
    const elapsed = Number(card.elapsed_sec) || 0;
    const pct = Math.min(100, Math.round((elapsed / targetSec) * 100));
    const isShort = pct < 50;
    openModal(`
      <div style="text-align:center;">
        <div style="font-size:2.2rem;margin-bottom:6px;">🔐</div>
        <h2 style="margin:0 0 6px;font-size:1.15rem;">부모님 바로 확인</h2>
        <p class="muted" style="margin:0 0 12px;font-size:0.88rem;">
          <strong>${esc(card.title)}</strong><br/>
          실제 집중: <strong style="color:${isShort ? 'var(--danger)' : 'var(--ok)'};">${esc(formatFocusDuration(elapsed))}</strong> / 목표 ${card.minutes}분 (${pct}%)
          ${isShort ? '<br/><span style="color:var(--danger);font-weight:700;">⚠️ 목표 시간보다 일찍 끝냈어요</span>' : ''}
        </p>
        ${S.hasParentPin(home.id) ? `
          <div class="field" style="text-align:left;margin-bottom:12px;">
            <label>${esc(home.name)} 부모 PIN (4자리)</label>
            <input class="input" id="spot-pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="설정해 둔 4자리 PIN 입력" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            <button type="button" class="btn btn-outline" id="spot-reject">↩️ 다시 하기</button>
            <button type="button" class="btn btn-ok" id="spot-approve">✅ 확인 · +${card.coin_value}코인</button>
          </div>
        ` : S.isChildPairedDevice(home.id) ? `
          <p style="margin:0 0 12px;padding:10px 12px;border-radius:12px;background:#EEF2FF;color:#3730A3;font-size:0.84rem;line-height:1.5;">
            이 기기는 <strong>자녀 전용 기기</strong>로 연결되어 부모 PIN이 저장되지 않아요.<br/>
            현장 바로 확인 대신 <strong>확인 대기 제출</strong>을 누르면 보호자 기기에서 승인할 수 있어요.
          </p>
          <button type="button" class="btn btn-primary btn-full" id="spot-submit-review" style="margin-bottom:8px;">📨 확인 대기로 제출 (보호자 기기 승인)</button>
        ` : `
          <p style="margin:0 0 12px;padding:10px 12px;border-radius:12px;background:#FEF2F2;color:#991B1B;font-size:0.84rem;font-weight:700;">
            부모 PIN이 설정되지 않아 현장 바로 확인을 사용할 수 없어요.<br/>부모 기기에서 PIN을 먼저 설정해 주세요.
          </p>
        `}
        <button type="button" class="btn btn-outline btn-full" id="spot-cancel">닫기</button>
      </div>
    `);
    const pinInput = document.getElementById('spot-pin-input');
    function checkSpotPin() {
      if (!S.hasParentPin(home.id)) {
        showToast('부모 PIN이 설정되지 않아 확인할 수 없어요');
        return false;
      }
      const remLock = S.getPinLockRemainingSec(home.id);
      if (remLock > 0) {
        showToast(`잠시 후 다시 시도해 주세요 (${remLock}초 남음)`);
        return false;
      }
      const enteredVal = pinInput ? pinInput.value.trim() : '';
      if (!S.verifyParentPin(home.id, enteredVal)) {
        const failRes = S.recordPinFailure(home.id);
        if (failRes.lockedSec > 0) {
          closeModal();
          showToast(`PIN을 5회 틀려 ${failRes.lockedSec}초 동안 잠겼어요`);
        } else {
          showToast(`부모 PIN이 맞지 않아요 (${failRes.fails}/5)`);
          if (pinInput) { pinInput.value = ''; pinInput.focus(); }
        }
        return false;
      }
      S.resetPinFailures(home.id);
      return true;
    }
    document.getElementById('spot-cancel').addEventListener('click', closeModal);
    const submitRevBtn = document.getElementById('spot-submit-review');
    if (submitRevBtn) {
      submitRevBtn.addEventListener('click', () => {
        if (S.getStorageHealth().writeLocked) return showToast('저장소 보호 잠금 상태여서 제출할 수 없어요');
        if (card.status !== 'pending_review' && !S.submitCardForReview(card.id, Number(card.elapsed_sec) || 0)) return showToast('확인 대기로 제출하지 못했어요');
        if (!S.getStorageHealth().lastSaveOk) return showToast('제출 저장을 확인하지 못했어요. 저장 공간을 확인해 주세요');
        closeModal();
        showToast('확인 대기로 제출했어요! 보호자 기기에서 승인해 주세요 📨');
        renderK1();
      });
    }
    const approveBtn = document.getElementById('spot-approve');
    const rejectBtn = document.getElementById('spot-reject');
    if (approveBtn) {
      approveBtn.addEventListener('click', () => {
        if (!checkSpotPin()) return;
        closeModal();
        const res = S.approveCardReview(card.id);
        if (res && S.getStorageHealth().lastSaveOk) {
          const actualDelta = res.coin ? Number(res.coin.delta) : (Number(res.granted) || 0);
          openK3CompletionModal(kid, card.title, actualDelta, '부모님 확인 완료!', { cappedByLimit: Boolean(res.cappedByLimit), stampRecorded: Boolean(res.stampRecorded) });
        } else renderK1();
      });
    }
    if (rejectBtn) {
      rejectBtn.addEventListener('click', () => {
        if (!checkSpotPin()) return;
        closeModal();
        if (!S.rejectCardReview(card.id)) return showToast('저장하지 못했어요. 카드 상태를 다시 확인해 주세요.');
        if (S.getStorageHealth().lastSaveOk) showToast('미션을 다시 도전할 수 있게 돌려놓았어요');
        renderK1();
      });
    }
  }

  // Web Audio API 부드러운 타이머 완료 차임벨 (외부 오디오 파일 불필요)
  function playTimerDoneChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.16;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.6);
      });
    } catch (e) {}
  }

  // 격한 축하용 승전 팡파레 + 스파클 + 팝 효과음 (Web Audio API)
  function playVictoryFanfare() {
    try {
      if (navigator.vibrate) navigator.vibrate([60, 35, 80, 35, 140]);
    } catch (e) {}
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // 1) 힘찬 팡파레 멜로디 (C5 - E5 - G5 - C6! + G5 - C6! 웅장한 화음)
      const melody = [
        { f: 523.25, t: 0.00, d: 0.14, v: 0.22, type: 'triangle' },
        { f: 659.25, t: 0.11, d: 0.14, v: 0.22, type: 'triangle' },
        { f: 783.99, t: 0.22, d: 0.16, v: 0.24, type: 'triangle' },
        { f: 1046.50, t: 0.34, d: 0.34, v: 0.26, type: 'triangle' },
        { f: 783.99, t: 0.58, d: 0.14, v: 0.20, type: 'triangle' },
        { f: 1046.50, t: 0.70, d: 0.65, v: 0.28, type: 'triangle' },
        // 화음 받침 (C5 + E5 + G5)
        { f: 523.25, t: 0.70, d: 0.62, v: 0.14, type: 'sine' },
        { f: 659.25, t: 0.70, d: 0.62, v: 0.14, type: 'sine' },
        { f: 783.99, t: 0.70, d: 0.62, v: 0.14, type: 'sine' },
        // 반짝이 스파클 하이톤
        { f: 1318.51, t: 0.86, d: 0.25, v: 0.13, type: 'sine' },
        { f: 1567.98, t: 0.96, d: 0.30, v: 0.13, type: 'sine' },
        { f: 2093.00, t: 1.06, d: 0.40, v: 0.11, type: 'sine' }
      ];
      melody.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.f, now + n.t);
        gain.gain.setValueAtTime(0.001, now + n.t);
        gain.gain.exponentialRampToValueAtTime(n.v, now + n.t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.d + 0.05);
      });

      // 2) 폭죽 팡! 팝 노이즈 3연타
      [0.05, 0.36, 0.72].forEach((offset) => {
        const bufSize = Math.floor(ctx.sampleRate * 0.09);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.28));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.24, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
        src.connect(filter);
        filter.connect(g);
        g.connect(ctx.destination);
        src.start(now + offset);
      });
    } catch (e) {}
  }

  let celebRaf = null;
  let celebCanvas = null;
  let celebParticles = [];
  let celebWaveTimers = [];

  function spawnFireworkBurst(cx, cy, count) {
    const palette = ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899', '#8B5CF6', '#FACC15', '#22D3EE'];
    const shapes = ['rect', 'circle', 'star'];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 3.2 + Math.random() * 8.6;
      celebParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.6,
        size: 5 + Math.random() * 7,
        color: palette[Math.floor(Math.random() * palette.length)],
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.28,
        alpha: 1,
        decay: 0.009 + Math.random() * 0.011,
        gravity: 0.16 + Math.random() * 0.06
      });
    }
  }

  function triggerExtraCelebrationBurst() {
    if (!celebCanvas) startCelebrationFireworks();
    const w = window.innerWidth || 400;
    const h = window.innerHeight || 700;
    spawnFireworkBurst(w * (0.2 + Math.random() * 0.6), h * (0.2 + Math.random() * 0.35), 70);
    spawnFireworkBurst(w * (0.2 + Math.random() * 0.6), h * (0.25 + Math.random() * 0.35), 55);
  }

  function startCelebrationFireworks() {
    stopCelebration();
    const c = document.createElement('canvas');
    c.className = 'celebration-canvas';
    c.id = 'celebration-canvas';
    document.body.appendChild(c);
    celebCanvas = c;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    function resize() {
      c.width = Math.floor((window.innerWidth || 400) * dpr);
      c.height = Math.floor((window.innerHeight || 700) * dpr);
    }
    resize();

    const ctx = c.getContext('2d');
    const w = window.innerWidth || 400;
    const h = window.innerHeight || 700;

    // 3연속 대형 폭죽 웨이브!
    spawnFireworkBurst(w * 0.5, h * 0.32, 95);
    celebWaveTimers.push(setTimeout(() => spawnFireworkBurst(w * 0.22, h * 0.28, 75), 260));
    celebWaveTimers.push(setTimeout(() => spawnFireworkBurst(w * 0.78, h * 0.28, 75), 520));
    celebWaveTimers.push(setTimeout(() => spawnFireworkBurst(w * 0.5, h * 0.22, 85), 880));

    function drawStar(g, r) {
      g.beginPath();
      for (let i = 0; i < 5; i++) {
        const a1 = (i * 4 * Math.PI) / 5 - Math.PI / 2;
        const x = Math.cos(a1) * r;
        const y = Math.sin(a1) * r;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
    }

    function loop() {
      if (!celebCanvas) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, window.innerWidth || 400, window.innerHeight || 700);
      for (let i = celebParticles.length - 1; i >= 0; i--) {
        const p = celebParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.rot += p.vrot;
        p.alpha -= p.decay;
        if (p.alpha <= 0 || p.y > (window.innerHeight || 700) + 40) {
          celebParticles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'star') {
          drawStar(ctx, p.size * 0.85);
        } else {
          ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
        }
        ctx.restore();
      }
      ctx.restore();
      celebRaf = requestAnimationFrame(loop);
    }
    celebRaf = requestAnimationFrame(loop);
  }

  function stopCelebration() {
    celebWaveTimers.forEach((t) => clearTimeout(t));
    celebWaveTimers = [];
    if (celebRaf) {
      cancelAnimationFrame(celebRaf);
      celebRaf = null;
    }
    celebParticles = [];
    if (celebCanvas) {
      celebCanvas.remove();
      celebCanvas = null;
    }
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.classList.remove('celebration-mode');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  let _lastFocusedBeforeModal = null;
  let _modalFocusTrapHandler = null;

  function _getModalFocusableElements(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll(selector)).filter((el) => {
      if (!el) return false;
      if (el.hidden) return false;
      if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) return false;
      return true;
    });
  }

  function openModal(html) {
    const backdrop = document.getElementById('modal-backdrop');
    const card = document.getElementById('modal-card');
    if (!backdrop || !card) return;
    const prevActive = document.activeElement;
    if (prevActive && (!card.contains || !card.contains(prevActive))) {
      _lastFocusedBeforeModal = prevActive;
    }
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('tabindex', '-1');
    card.innerHTML = html;
    card.scrollTop = 0;
    backdrop.scrollTop = 0;
    backdrop.classList.add('show');

    const focusTarget = () => {
      const focusables = _getModalFocusableElements(card);
      const target = focusables.length > 0 ? focusables[0] : card;
      if (target && typeof target.focus === 'function') {
        try { target.focus({ preventScroll: false }); } catch (_) { try { target.focus(); } catch (__) {} }
      }
    };
    focusTarget();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (backdrop.classList.contains('show') && document.activeElement && card.contains && !card.contains(document.activeElement)) {
          focusTarget();
        }
      });
    }

    if (_modalFocusTrapHandler) {
      document.removeEventListener('keydown', _modalFocusTrapHandler, true);
    }
    _modalFocusTrapHandler = (ev) => {
      if (!backdrop.classList.contains('show')) return;
      if (ev.key === 'Escape' && !ev.isComposing) {
        ev.preventDefault();
        ev.stopPropagation();
        const cancel = card.querySelector('button[id$="-cancel"]:not(:disabled),button[id$="-close"]:not(:disabled)');
        if (cancel && cancel.getClientRects().length) cancel.click();
        else closeModal();
        return;
      }
      if (ev.key !== 'Tab') return;
      const focusables = _getModalFocusableElements(card);
      if (focusables.length === 0) {
        ev.preventDefault();
        if (typeof card.focus === 'function') card.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!card.contains || !card.contains(active)) {
        ev.preventDefault();
        (ev.shiftKey ? last : first).focus();
        return;
      }
      if (ev.shiftKey && (active === first || active === card)) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && active === last) {
        ev.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', _modalFocusTrapHandler, true);
  }

  function closeModal() {
    stopCelebration();
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.classList.remove('show');
    if (_modalFocusTrapHandler) {
      document.removeEventListener('keydown', _modalFocusTrapHandler, true);
      _modalFocusTrapHandler = null;
    }
    const prev = _lastFocusedBeforeModal;
    _lastFocusedBeforeModal = null;
    if (prev && typeof prev.focus === 'function' && (!('isConnected' in prev) || prev.isConnected)) {
      try { prev.focus(); } catch (_) {}
    }
  }

  function applyKidTheme(kid) {
    const root = document.documentElement;
    if (kid) {
      root.style.setProperty('--accent', kid.color || '#4F46E5');
      root.style.setProperty('--accent-soft', kid.color_soft || '#E0E7FF');
      document.body.classList.toggle('kid-young', Boolean(kid.is_young));
    } else {
      root.style.setProperty('--accent', '#4F46E5');
      root.style.setProperty('--accent-soft', '#E0E7FF');
      document.body.classList.remove('kid-young');
    }
  }

  let _wakeLockSentinel = null;
  async function requestWakeLock() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (_wakeLockSentinel && !_wakeLockSentinel.released) return;
    try {
      _wakeLockSentinel = await navigator.wakeLock.request('screen');
      _wakeLockSentinel.addEventListener('release', () => { _wakeLockSentinel = null; });
    } catch (_) { _wakeLockSentinel = null; }
  }
  async function releaseWakeLock() {
    if (!_wakeLockSentinel) return;
    try { await _wakeLockSentinel.release(); } catch (_) {}
    _wakeLockSentinel = null;
  }

  function clearTimerLoop() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    releaseWakeLock();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && currentRoute === 'k2' && activeCardId) {
      const c = S.getState().day_card.find((x) => x.id === activeCardId);
      if (c && c.status === 'running' && !c.paused_at) {
        requestWakeLock();
        renderK2();
      }
    }
  });

  // P1 (v2.7.17): Validate and restore kid context safely (respects lockedHomeId, deleted kids, and hidden kids)
  function isKidAccessibleOnDevice(kidId) {
    if (!kidId) return null;
    const kid = S.getKid(kidId);
    if (!kid) return null;
    const home = S.getHome(kid.home_id);
    if (!home) return null;
    const pref = S.getLocalPref();
    if (pref && pref.lockedHomeId && kid.home_id !== pref.lockedHomeId) return null;
    const visibleKids = S.getVisibleHomeKids(kid.home_id);
    if (!Array.isArray(visibleKids) || !visibleKids.some((k) => k && k.id === kid.id)) return null;
    return kid;
  }

  function resolveValidatedKidContext() {
    const activeValid = isKidAccessibleOnDevice(activeKidId);
    if (activeValid) return activeValid;
    const pref = S.getLocalPref();
    const lastValid = pref && pref.lastKidId ? isKidAccessibleOnDevice(pref.lastKidId) : null;
    if (lastValid) {
      activeKidId = lastValid.id;
      return lastValid;
    }
    activeKidId = null;
    return null;
  }

  function navigate(route) {
    clearTimerLoop();
    currentRoute = route;
    if (location.hash !== `#/${route}`) location.hash = `#/${route}`;
    render();
  }

  function showScreen(id) {
    const previous = document.querySelector('.screen.active');
    if (!previous || previous.id !== 'screen-' + id) {
      const shell = document.querySelector('.app-shell');
      if (shell) shell.scrollTop = 0;
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    }
    document.querySelectorAll('.screen').forEach((el) => {
      el.classList.toggle('active', el.id === `screen-${id}`);
    });
  }

  function renderCloudIcon(sync, calmMode) {
    if (sync.level === 'ok') return `<span class="cloud-badge ok" title="동기화 완료">☁ ✓</span>`;
    if (sync.level === 'local') return `<span class="cloud-badge local" title="이 기기에 저장됨">☁</span>`;
    if (calmMode || sync.level === 'pending') return `<span class="cloud-badge pending" title="아직 보내는 중">☁</span>`;
    return `<span class="cloud-badge pending" title="동기화 대기 ${sync.pending}건">☁ ${sync.pending}</span>`;
  }

  // ---- 상단 바 ----
  function renderTopbar() {
    const left = document.getElementById('topbar-left');
    const right = document.getElementById('topbar-right');
    const nav = document.getElementById('kid-nav');

    const isKidScreen = ['k1', 'k2', 'k4', 'k5', 'k6'].includes(currentRoute);
    const isParentScreen = ['p1', 'p2', 'p3', 'p4', 's1'].includes(currentRoute);

    nav.classList.toggle('show', ['k1', 'k4', 'k5', 'k6'].includes(currentRoute));
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.nav === currentRoute);
    });

    if (currentRoute === 'k0') {
      const pref = S.getLocalPref();
      const lockedHome = pref.lockedHomeId ? S.getHome(pref.lockedHomeId) : null;
      left.innerHTML = `<div class="topbar-meta"><span class="topbar-title">오늘의 미션</span><span class="topbar-sub">${lockedHome ? `${esc(lockedHome.name)} 전용 기기` : '우리 집 자기주도 학습'}</span></div>`;
      right.innerHTML = renderCloudIcon(S.getSyncStatus(pref.lockedHomeId || ''), false);
      return;
    }

    if (isKidScreen) {
      const kid = S.getKid(activeKidId);
      if (!kid) return;
      const cards = S.ensureTodayCards(kid.id);
      const remainMins = cards
        .filter((c) => c.status !== 'done' && c.status !== 'skipped')
        .reduce((sum, c) => sum + (Number(c.minutes) || 0), 0);
      left.innerHTML = `
        <button type="button" class="avatar-pill" id="btn-switch-profile" aria-label="처음 화면으로">
          <span class="avatar-emoji">${esc(kid.avatar)}</span>
          <span>${esc(kid.name)}</span>
        </button>
        <div class="topbar-meta">
          <span class="topbar-sub tabular">${(S.isSunday(new Date()) && cards.length === 0) ? '일요일 · 쉬는 날' : `오늘 ${cards.length}장 · 남은 ${remainMins}분`}</span>
        </div>
      `;
      right.innerHTML = renderCloudIcon(S.getSyncStatus(kid.home_id), true);
      document.getElementById('btn-switch-profile').addEventListener('click', () => navigate('k0'));
      return;
    }

    if (isParentScreen) {
      const home = S.getHome(activeParentHomeId);
      left.innerHTML = `
        <button type="button" class="avatar-pill" id="btn-parent-home">
          <span class="avatar-emoji" style="background:#E2E8F0">🔒</span>
          <span>${home ? `${esc(home.name)} 부모` : '부모 화면'}</span>
        </button>
      `;
      right.innerHTML = renderCloudIcon(S.getSyncStatus(activeParentHomeId), false);
      document.getElementById('btn-parent-home').addEventListener('click', () => {
        activeParentHomeId = null;
        navigate('k0');
      });
    }
  }

  // ---- K0: 첫 방문 온보딩 / 가정 & 자녀 선택 ----
  function renderK0() {
    applyKidTheme(null);
    const st = S.getState();
    const pref = S.getLocalPref();
    const lockedId = pref.lockedHomeId;
    const el = document.getElementById('screen-k0');

    // 1) 첫 방문자 (등록된 가정이 아직 없을 때)
    if (st.home.length === 0) {
      el.innerHTML = `
        <div class="panel" style="max-width:520px;margin:28px auto 0;text-align:center;padding:34px 24px;">
          <div style="font-size:3.2rem;margin-bottom:10px;">🏠</div>
          <h1 style="margin:0 0 8px;font-size:1.6rem;font-weight:900;">오늘의 미션 시작하기</h1>
          <p class="muted" style="margin:0 0 24px;">아이가 아바타를 한 번 누르면 오늘의 카드와 타이머가 열려요.<br/>부모 설정과 기록은 우리 집 전용으로 안전하게 분리돼요.</p>
          <button type="button" class="btn btn-primary btn-full" id="btn-welcome-create">+ 우리 집 만들기</button>
          <div class="spacer"></div>
          <button type="button" class="btn btn-outline btn-full" id="btn-welcome-pair">🔗 다른 기기 연결 코드 붙여넣기</button>
          <div class="divider"></div>
          <button type="button" class="btn btn-soft btn-sm" id="btn-welcome-demo">체험용 예시(현소채 3가정) 둘러보기</button>
        </div>
      `;
      document.getElementById('btn-welcome-create').addEventListener('click', openCreateHomeModal);
      document.getElementById('btn-welcome-pair').addEventListener('click', openPairImportModal);
      document.getElementById('btn-welcome-demo').addEventListener('click', () => {
        S.loadDemoHomes();
        showToast('체험용 예시 가정을 불러왔어요');
        renderK0();
      });
      return;
    }

    // 2) 기기가 특정 가정으로 고정된 경우
    if (lockedId && S.getHome(lockedId)) {
      const home = S.getHome(lockedId);
      const kids = S.getVisibleHomeKids(lockedId);
      const kidCards = kids.map((kid) => {
        const isLast = pref.lastKidId === kid.id;
        return `
          <button type="button" class="profile-card" data-kid-id="${esc(kid.id)}" style="border-color:${isLast ? esc(kid.color) : 'var(--line)'}">
            <div class="p-avatar" style="background:${esc(kid.color_soft)}">${esc(kid.avatar)}</div>
            <div class="p-info">
              <div class="p-name">${esc(kid.name)}</div>
              <div class="p-sub">${esc(kid.grade)} · 하루 ${kid.blocks_per_day}블록</div>
            </div>
            <span class="p-badge">${isLast ? '최근 사용' : esc(kid.grade)}</span>
          </button>
        `;
      }).join('');

      el.innerHTML = `
        <div class="k0-hero">
          <h1>${esc(home.name)} 오늘의 미션</h1>
          <p>자기 아바타를 한 번 누르면 오늘의 카드가 열려</p>
        </div>
        <div class="profile-grid" style="${kids.length === 1 ? 'grid-template-columns:1fr;max-width:420px;' : ''}">${kidCards}</div>
        <div class="parent-entry-wrap">
          <button type="button" class="parent-lock-btn" data-parent-home="${esc(home.id)}">
            <span>🔒</span><span>${esc(home.name)} 부모 화면</span>
          </button>
        </div>
      `;
    } else {
      // 3) 오픈 모드 (가정 카드 + 우리 집 만들기 + 연결 코드)
      const homeCards = st.home.map((home) => {
        const kids = S.getVisibleHomeKids(home.id);
        const kidButtons = kids.map((kid) => `
          <button type="button" class="profile-card" style="min-height:76px;padding:12px 14px;flex-direction:row;text-align:left;border-color:${pref.lastKidId === kid.id ? esc(kid.color) : 'var(--line)'}" data-kid-id="${esc(kid.id)}">
            <div class="p-avatar" style="width:46px;height:46px;font-size:24px;border-radius:14px;background:${esc(kid.color_soft)}">${esc(kid.avatar)}</div>
            <div class="p-info">
              <div class="p-name" style="font-size:1.05rem;">${esc(kid.name)}</div>
              <div class="p-sub">${esc(kid.grade)} · 하루 ${kid.blocks_per_day}블록</div>
            </div>
          </button>
        `).join('');

        return `
          <div class="panel" style="display:flex;flex-direction:column;gap:10px;padding:16px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong style="font-size:1.05rem;">🏠 ${esc(home.name)}</strong>
              <span class="badge">자녀 ${kids.length}명</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">${kidButtons}</div>
            <button type="button" class="parent-lock-btn" style="width:100%;justify-content:center;margin-top:auto;" data-parent-home="${esc(home.id)}">
              <span>🔒</span><span>${esc(home.name)} 부모 화면</span>
            </button>
          </div>
        `;
      }).join('');

      el.innerHTML = `
        <div class="k0-hero">
          <h1>오늘은 누가 할까?</h1>
          <p>각 가정의 부모 설정·미션·마켓·친구는 해당 가정에서만 볼 수 있어요</p>
        </div>
        <div class="profile-grid" style="max-width:980px;">${homeCards}</div>
        <div class="parent-entry-wrap" style="gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-create-home" style="padding:12px 24px;border-radius:999px;">+ 우리 집 만들기</button>
          <button type="button" class="btn btn-outline" id="btn-k0-pair" style="padding:12px 20px;border-radius:999px;">🔗 연결 코드 불러오기</button>
          ${S.hasDemoHomes() && S.hasRealHomes() ? `<button type="button" class="btn btn-outline btn-sm" id="btn-k0-clear-demo" style="padding:10px 16px;border-radius:999px;color:#64748b;">체험용 예시(현소채) 숨기기</button>` : ''}
        </div>
      `;

      document.getElementById('btn-create-home').addEventListener('click', openCreateHomeModal);
      document.getElementById('btn-k0-pair').addEventListener('click', openPairImportModal);
      const btnClearDemo = document.getElementById('btn-k0-clear-demo');
      if (btnClearDemo) {
        btnClearDemo.addEventListener('click', () => {
          if (!confirm('체험용 예시(채훈네·소예네·현욱네)를 목록에서 지울까요? 우리 집 기록은 그대로 유지됩니다.')) return;
          S.removeDemoHomes();
          showToast('체험용 예시를 정리했어요');
          renderK0();
        });
      }
    }

    el.querySelectorAll('[data-kid-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleSelectKid(btn.dataset.kidId));
    });
    el.querySelectorAll('[data-parent-home]').forEach((btn) => {
      btn.addEventListener('click', () => openParentPinGate(btn.dataset.parentHome));
    });
  }

  // ---- 새 기기 연결 코드 불러오기 모달 ----
  function openPairImportModal() {
    const existingPref = S.getLocalPref ? S.getLocalPref() : {};
    const existingHomes = (S.getState && S.getState().home) ? S.getState().home.filter((h) => h && !h.is_demo && !String(h.id || '').startsWith('demo_')) : [];
    const lockedHome = existingPref.lockedHomeId && S.getHome ? S.getHome(existingPref.lockedHomeId) : null;
    const hasExistingConn = Boolean(lockedHome || existingHomes.length > 0);
    const existingName = lockedHome ? lockedHome.name : (existingHomes[0] ? existingHomes[0].name : '기존 연결 가정');

    openModal(`
      <div style="text-align:left;">
        <h2 style="margin:0 0 6px;font-size:1.25rem;">🔗 기기 연결 코드 불러오기</h2>
        <p class="muted" style="margin:0 0 12px;">부모 기기의 <strong>S1 우리 집 설정</strong>에서 복사한 <strong>자녀 전용 기기 연결 코드</strong>(<code>TM2-...</code>)를 붙여넣으면 이 기기가 자녀 전용으로 연결돼요. (보호자 PIN·복구 정보는 포함되지 않으며, 부모 관리는 원 보호자 기기에서 진행합니다)</p>
        ${hasExistingConn ? `
          <div data-pair-existing-warning="true" style="margin:0 0 12px;padding:10px 12px;border-radius:12px;background:#FFFBEB;border:1.5px solid #FCD34D;color:#92400E;font-size:0.83rem;line-height:1.5;">
            <strong>⚠️ 기존 연결 변경 확인</strong><br/>
            이 기기에는 이미 <strong>${esc(existingName)}</strong> 연결 설정이 있어요. 새 연결 코드를 적용하면 이 기기의 연결 대상이 변경될 수 있어요.
            <label style="display:flex;align-items:flex-start;gap:8px;margin-top:8px;cursor:pointer;font-weight:700;color:#78350F;">
              <input type="checkbox" id="pair-replace-confirm" style="margin-top:3px;" />
              <span>기존 연결 변경 내용을 확인했으며 새 연결 코드를 적용할게요</span>
            </label>
          </div>
        ` : ''}
        <div class="field"><label>연결 코드</label><textarea class="textarea" id="pair-code-input" placeholder="TM2-... 코드를 여기에 붙여넣으세요"></textarea></div>
        <div id="pair-code-err" style="font-size:0.82rem;color:#DC2626;min-height:18px;margin:-4px 0 8px;"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="pair-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="pair-apply">불러오기</button>
        </div>
      </div>
    `);
    document.getElementById('pair-cancel').addEventListener('click', closeModal);
    document.getElementById('pair-apply').addEventListener('click', async () => {
      const errBox = document.getElementById('pair-code-err');
      if (errBox) errBox.textContent = '';
      if (hasExistingConn) {
        const chk = document.getElementById('pair-replace-confirm');
        if (!chk || !chk.checked) {
          const msg = '기존 연결 변경 확인 체크박스를 먼저 선택해 주세요.';
          if (errBox) errBox.textContent = msg;
          showToast(msg);
          return;
        }
      }
      const code = document.getElementById('pair-code-input').value.trim();
      if (!code) {
        const msg = '연결 코드를 입력해 주세요. 부모 기기에서 TM2-... 코드를 복사해 붙여넣어 주세요.';
        if (errBox) errBox.textContent = msg;
        showToast(msg);
        return;
      }
      try {
        const home = S.applyPairCode(code);
        closeModal();
        showToast(`${home.name} 설정을 불러왔어요!`);
        if (S.canSync(home.id)) {
          await S.sync(home.id);
        }
        renderK0();
      } catch (err) {
        const rawMsg = err && err.message ? String(err.message) : '';
        const isInternal = /SyntaxError|DOMException|atob|JSON|Unexpected|InvalidCharacterError/i.test(rawMsg);
        const friendly = (!rawMsg || isInternal)
          ? '연결 코드가 손상되었거나 올바르지 않아요. 부모 기기에서 연결 코드를 다시 복사해 정확히 입력해 주세요.'
          : rawMsg;
        if (errBox) errBox.textContent = friendly;
        showToast(friendly);
      }
    });
  }

  // ---- 새 가정 만들기 모달 ----
  // v2.7.21: 아이와 함께 첫 카드 정하기 (초기 가정 생성 & 형제 추가 공용)
  function setupFirstCards(prefix) {
    const by = (id) => document.getElementById(id);
    const submit = by(prefix + '-submit');
    const stage = by(prefix + '-stage');
    const form = by('modal-card');
    const box = document.createElement('section');
    const anchor = prefix === 'ch' ? by('ch-pin').closest('.field') : submit.parentElement;
    anchor.before(box);
    const label = submit.textContent;
    let plan = null;
    let busy = false;
    const button = (id, title, primary = false) =>
      '<button type="button" class="btn ' + (primary ? 'btn-primary' : 'btn-outline') + '" id="joint-' + id + '">' + title + '</button>';

    function summary() {
      box.className = 'joint19';
      box.innerHTML = plan
        ? '<strong>함께 정한 첫 카드</strong><p>' + esc(plan.cards.join(' · ')) + '</p><p>' + esc(plan.caption) + '</p>' + button('open', '다시 이야기하기')
        : '<strong>첫 카드는 아이가 먼저 골라요</strong><p>한 기기를 번갈아 보며 정해요. 보호자 최종 확인 전까지 저장되지 않아요.</p>' + button('open', '아이와 함께 정하기', true);
      if (prefix === 'ch') {
        for (const id of ['ch-pin', 'ch-recovery']) {
          const input = by(id);
          if (input) {
            input.closest('.field').hidden = !plan;
            input.disabled = !plan;
          }
        }
      }
      submit.disabled = !plan || busy;
      submit.textContent = plan ? '보호자 확인 · ' + label : '먼저 카드를 정해 주세요';
      const openBtn = by('joint-open');
      if (openBtn) openBtn.onclick = begin;
    }

    stage.addEventListener('change', () => { plan = null; summary(); });

    function begin() {
      const options = (S.STAGE_PRESETS[stage.value] || S.STAGE_PRESETS.elem_low).missions.map((x) => x.title);
      const cards = plan ? [...plan.cards] : [];
      let mins = plan?.mins || 10;
      const days = plan ? [...plan.days] : [];
      const names = ['월', '화', '수', '목', '금', '토', '일'];
      const keys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
      if (prefix === 'ch') {
        if (by('ch-pin')) by('ch-pin').value = '';
        if (by('ch-recovery')) by('ch-recovery').value = '';
      }
      const original = document.createDocumentFragment();
      while (form.firstChild) original.appendChild(form.firstChild);
      const panel = document.createElement('section');
      panel.className = 'joint19';
      form.appendChild(panel);

      function back() {
        form.replaceChildren(original);
        summary();
        const openBtn = by('joint-open');
        if (openBtn) openBtn.focus();
      }

      function paint(step) {
        const heading = ['내가 해 보고 싶은 건?', '얼마나, 어느 날에 할까?', '우리 약속, 이대로 좋을까?'][step];
        const caption = names.filter((x, i) => days.includes(keys[i])).join('·') + '요일 · 한 장 ' + mins + '분 · 하루 ' + (cards.length * mins) + '분';
        panel.innerHTML = '<small>' + ['아이 차례', '함께 정해요', '아이 차례'][step] + ' · ' + (step + 1) + '/3</small><h2 tabindex="-1">' + heading + '</h2>' +
          (step === 0
            ? '<p>하나만 골라도 좋아요. 마음에 안 들면 직접 적어 봐요.</p><div class="choices">' + Array.from(new Set(options.concat(cards))).map((x) => '<button type="button" aria-pressed="' + cards.includes(x) + '" data-idea="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div><label for="joint-title">내가 제안하기</label><input class="input" id="joint-title" maxlength="44" placeholder="예) 내가 고른 책 한 쪽 읽기">' + button('add', '내 제안 넣기') + '<p>선택한 카드 ' + cards.length + ' / 3장</p>' + button('next', '함께 분량 정하기', true)
            : step === 1
              ? '<p>부모님도 들어 보세요. “어느 정도면 기분 좋게 끝낼 수 있을까?”</p><strong>' + esc(cards.join(' · ')) + '</strong><p>한 장에 몇 분이면 좋을까요?</p><div class="choices">' + [5, 10, 15, 20, 25].map((t) => '<button type="button" data-min="' + t + '" aria-pressed="' + (mins === t) + '">' + t + '분</button>').join('') + '</div><p>하고 싶은 요일만 골라요. 나머지는 쉬어요.</p><div class="choices">' + names.map((n, i) => '<button type="button" data-day="' + keys[i] + '" aria-pressed="' + days.includes(keys[i]) + '">' + n + '</button>').join('') + '</div><p>하루 ' + (mins * cards.length) + '분 · 한 장에 1코인</p>' + button('next', '함께 읽어 보기', true) + button('prev', '카드 다시 고르기')
              : '<p>' + esc(cards.join(' · ')) + '</p><strong>' + esc(caption) + '</strong><p>한 장을 끝낼 때마다 1코인. 쉬는 날에는 안 해도 돼요.</p>' + button('next', '좋아요 · 보호자에게 넘기기', true) + button('prev', '다시 이야기하기')) +
          '<div role="status"></div>' + button('cancel', '지금은 그만하기');
        const say = (t) => { const st = panel.querySelector('[role=status]'); if (st) st.textContent = t; };
        const h2 = panel.querySelector('h2');
        if (h2) h2.focus();
        form.scrollTop = 0;
        const toggle = (list, v) => list.includes(v) ? list.splice(list.indexOf(v), 1) : list.push(v);
        function choose(x) {
          if (!x) return say('하고 싶은 일을 적어 주세요.');
          if (cards.length === 3 && !cards.includes(x)) return say('세 장까지 골라요. 하나를 빼고 다시 골라 봐요.');
          toggle(cards, x);
          paint(0);
        }
        panel.querySelectorAll('[data-idea]').forEach((b) => { b.onclick = () => choose(b.dataset.idea); });
        if (step === 0) {
          by('joint-add').onclick = () => {
            const v = by('joint-title').value.trim();
            if (cards.includes(v)) return say('이미 고른 카드예요.');
            choose(v);
          };
        }
        panel.querySelectorAll('[data-day]').forEach((b) => {
          b.onclick = () => {
            toggle(days, b.dataset.day);
            paint(1);
            const focusBtn = panel.querySelector('[data-day="' + b.dataset.day + '"]');
            if (focusBtn) focusBtn.focus();
          };
        });
        panel.querySelectorAll('[data-min]').forEach((b) => {
          b.onclick = () => {
            mins = +b.dataset.min;
            paint(1);
            const focusBtn = panel.querySelector('[data-min="' + mins + '"]');
            if (focusBtn) focusBtn.focus();
          };
        });
        by('joint-cancel').onclick = back;
        if (step) by('joint-prev').onclick = () => paint(step - 1);
        by('joint-next').onclick = () => {
          if (!step && by('joint-title').value.trim()) return say('적은 내용을 넣으려면 내 제안 넣기를 눌러 주세요.');
          if (!cards.length) return say('먼저 카드 한 장을 골라 주세요.');
          if (step === 1 && !days.length) return say('함께할 요일을 하나 이상 골라 주세요.');
          if (step < 2) return paint(step + 1);
          plan = { cards: [...cards], mins, days: [...days], caption };
          back();
        };
      }
      paint(0);
    }

    summary();
    return {
      take() {
        if (!plan || busy) return null;
        busy = true;
        submit.disabled = true;
        return plan;
      },
      release() {
        busy = false;
        submit.disabled = !plan;
      }
    };
  }

  // v2.7.21: 아바타 탭(#/k6) 내 보유 90일 아이템 착용/해제 드로어 (미보유·가격·구매 유도 배제)
  function ownedSeasonDrawer(el, kid) {
    el.querySelector('#owned-season')?.remove();
    const s = S.getKidSeason90State(kid.id);
    const cat = S.getSeason90Catalog();
    if (!cat || !s) return;
    const items = (cat.items || []).filter((x) => (s.ownedSkus || []).includes(x.sku));
    if (!items.length) return;
    const box = document.createElement('details');
    box.id = 'owned-season';
    box.className = 'joint19';
    box.innerHTML = '<summary>내 90일 아이템 · ' + items.length + '개</summary><div class="choices"></div>';
    for (const it of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.mySku = it.sku;
      const worn = Object.values(s.equipped || {}).includes(it.sku);
      btn.textContent = it.name + (worn ? ' · 해제' : ' · 착용');
      btn.setAttribute('aria-pressed', String(worn));
      btn.onclick = () => {
        if (activeKidId !== kid.id) return;
        const res = worn
          ? S.unequipSeason90Slot(kid.id, it.slot || 'prop')
          : S.equipSeason90Item(kid.id, it.sku);
        if (!res || !res.ok) return showToast('변경을 저장하지 못했어요');
        ownedSeasonDrawer(el, kid);
        const refreshed = el.querySelector('#owned-season');
        if (refreshed) refreshed.open = true;
        postKidToAvatarFrame();
      };
      box.querySelector('.choices').appendChild(btn);
    }
    el.prepend(box);
  }

  function openCreateHomeModal() {
    const stageOptions = Object.keys(S.STAGE_PRESETS).map((k) =>
      `<option value="${k}">${esc(S.STAGE_PRESETS[k].label)}</option>`
    ).join('');
    const colorOptions = S.THEME_PRESETS.map((c, idx) =>
      `<option value="${c.color}" ${idx === 2 ? 'selected' : ''}>${esc(c.name)}</option>`
    ).join('');

    openModal(`
      <div style="text-align:left;">
        <h2 style="margin:0 0 6px;font-size:1.3rem;">🏠 우리 집 만들기</h2>
        <p class="muted" style="margin:0 0 14px;">첫 번째 자녀를 등록하면 바로 시작할 수 있어요. 둘째·셋째는 부모 화면에서 언제든 추가할 수 있어요.</p>
        <div class="field"><label>우리 집 이름</label><input class="input" id="ch-home-name" placeholder="예: 민수네 / 지유·준서네" /></div>
        <div class="row-inline">
          <div class="field"><label>자녀 이름</label><input class="input" id="ch-kid-name" placeholder="예: 민수" /></div>
          <div class="field"><label>학년/단계</label><select class="select" id="ch-stage">${stageOptions}</select></div>
        </div>
        <div class="row-inline">
          <div class="field">
            <label>아바타</label>
            <select class="select" id="ch-avatar">
              <option value="🦁">🦁 사자</option><option value="🦊">🦊 여우</option><option value="🦉">🦉 부엉이</option>
              <option value="🐰">🐰 토끼</option><option value="🐻">🐻 곰</option><option value="🐧">🐧 펭귄</option>
              <option value="🐶">🐶 강아지</option><option value="🐱">🐱 고양이</option><option value="🐼">🐼 판다</option><option value="🚀">🚀 로켓</option>
            </select>
          </div>
          <div class="field"><label>테마 색</label><select class="select" id="ch-color">${colorOptions}</select></div>
        </div>
        <div class="field">
          <label>우리 집 부모 PIN (필수 · 4자리 숫자)</label>
          <input class="input" id="ch-pin" type="password" maxlength="4" inputmode="numeric" placeholder="보호자용 4자리 숫자 입력" />
        </div>
        <div class="field">
          <label>PIN 분실 시 복구 코드 (선택 · 가정 코드와 별도)</label>
          <input class="input" id="ch-recovery" type="password" placeholder="예: 보호자만 아는 단어/숫자 (설정 권장)" />
          <div class="muted" style="font-size:0.76rem;margin-top:4px;">브라우저 기반 부모 PIN은 일상적인 자녀 오작동 방지용이며, 서버급 보안을 보장하지 않습니다.</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px;">
          <button type="button" class="btn btn-outline" id="ch-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="ch-submit">만들기</button>
        </div>
      </div>
    `);

    const planCtrl = setupFirstCards('ch');
    document.getElementById('ch-cancel').addEventListener('click', closeModal);
    document.getElementById('ch-submit').addEventListener('click', () => {
      const childName = document.getElementById('ch-kid-name').value.trim();
      const homeName = document.getElementById('ch-home-name').value.trim() || `${childName}네`;
      const stage = document.getElementById('ch-stage').value;
      const avatar = document.getElementById('ch-avatar').value;
      const color = document.getElementById('ch-color').value;
      const pin = document.getElementById('ch-pin').value.trim();
      const recoveryCode = (document.getElementById('ch-recovery').value || '').trim();

      if (!childName) return showToast('자녀 이름을 입력해 주세요');
      if (!/^\d{4}$/.test(pin)) return showToast('부모 PIN(숫자 4자리)을 필수로 입력해 주세요');

      const joint = planCtrl.take();
      if (!joint) return;
      const created = S.createHome({ homeName, childName, stage, avatar, color, parentPin: pin, recoveryCode, joint });
      if (!created || !created.home || !created.kid) {
        planCtrl.release();
        showToast('저장에 실패해 가정을 만들지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.');
        return;
      }
      closeModal();
      if (S.getStorageHealth().lastSaveOk) showToast(`${created.home.name}가 만들어졌어요!`);
      renderK0();
    });
  }

  function handleSelectKid(kidId) {
    const kid = S.getKid(kidId);
    if (!kid) return;
    const pref = S.getLocalPref();
    if (pref.lastKidId && pref.lastKidId !== kidId) {
      openModal(`
        <div class="modal-emoji">${esc(kid.avatar)}</div>
        <h2 style="margin:0 0 8px;font-size:1.4rem;">${esc(kid.name)}이 맞아?</h2>
        <p class="muted" style="margin:0 0 20px;">다른 사람 기록과 섞이지 않게 한 번만 확인할게</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="modal-cancel">아니</button>
          <button type="button" class="btn btn-primary" style="background:${esc(kid.color)}" id="modal-confirm">응, 맞아</button>
        </div>
      `);
      document.getElementById('modal-cancel').addEventListener('click', closeModal);
      document.getElementById('modal-confirm').addEventListener('click', () => { closeModal(); enterKidHome(kidId); });
      return;
    }
    enterKidHome(kidId);
  }

  function enterKidHome(kidId) {
    activeKidId = kidId;
    S.updateLocalPref({ lastKidId: kidId });
    applyKidTheme(S.getKid(kidId));
    navigate('k1');
  }

  // ---- K1: 오늘 ----
  function renderK1() {
    const kid = S.getKid(activeKidId);
    if (!kid) return navigate('k0');
    const home = S.getHome(kid.home_id);
    if (!home) return navigate('k0');
    applyKidTheme(kid);

    const el = document.getElementById('screen-k1');
    const wk = S.ensureCurrentWeek(home.id);
    const homePref = S.getHomePref(home.id);
    const homeKids = S.getHomeKids(home.id);
    const weekTotal = S.getHomeWeekTotal(home.id, wk.week_id);
    const weekGoal = Math.max(1, Number(wk.goal) || 15);
    const weekPct = Math.min(100, Math.round((weekTotal / weekGoal) * 100));
    const gaugeTitle = homeKids.length > 1 ? `${home.name} 가족 합산` : `${home.name} 이번 주 목표`;

    const cards = S.ensureTodayCards(kid.id);
    if (S.isSunday(new Date()) && cards.length === 0) {
      el.innerHTML = `
        <div class="panel sunday-card">
          <div style="font-size:3rem;margin-bottom:10px;">🌿</div>
          <h2 style="margin:0 0 8px;">일요일은 쉬는 날이야</h2>
          <p class="muted" style="margin:0;">내일 월요일에 새 카드가 다시 깔려 (부모 설정에서 일요일 미션 추가 가능)</p>
        </div>
        <div class="spacer"></div>
        ${renderHomeGoalGaugeHtml(gaugeTitle, weekTotal, weekGoal, weekPct, wk.reward_text)}
      `;
      return;
    }
    const nextPlanned = cards.find((c) => c.status === 'planned' || c.status === 'running');
    const minDone = S.getTodayMinimumDone(kid.id);
    const myTodayCoins = S.getTodayCoins(kid.id);

    const cardsHtml = cards.map((card) => {
      const flipped = card.flipped || card.status !== 'planned';
      const linkedMission = S.getState().mission.find((m) => m.id === card.mission_id);
      const isOptionalMission = (card.required === false) || (linkedMission && linkedMission.required === false);
      const optionalBadgeHtml = isOptionalMission
        ? `<span class="badge" data-badge-optional="1" style="margin-left:6px;background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;font-size:0.72rem;padding:2px 7px;vertical-align:middle;">선택</span>`
        : '';
      const statusText =
        card.status === 'done' ? '끝남' :
        card.status === 'pending_review' ? `부모 확인 대기 ⏳ (${formatFocusDuration(card.elapsed_sec || 0)})` :
        card.status === 'running' ? '진행 중' :
        card.status === 'skipped' ? '오늘은 여기까지' :
        (() => {
          const gp = S.previewCardCoinGrant ? S.previewCardCoinGrant(card.id) : null;
          if (gp && gp.cappedByLimit) return `${card.minutes}분 · 예상 ${gp.expected}C (상한 반영)`;
          return `${card.minutes}분 · 코인 ${card.coin_value}`;
        })();

      return `
        <div class="flip-card ${flipped ? 'flipped' : ''} ${esc(card.status)}" data-card-id="${esc(card.id)}">
          <div class="flip-card-inner">
            ${!flipped
              ? `<button type="button" class="flip-face flip-back" data-action="flip" data-card-id="${esc(card.id)}" aria-label="오늘의 카드 뒤집기" style="border:none;width:100%;font:inherit;cursor:pointer;">
                   <div class="q-mark">?</div>
                   <div class="q-hint">눌러서 뒤집기</div>
                 </button>`
              : `<div class="flip-face flip-back" aria-hidden="true">
                   <div class="q-mark">?</div>
                   <div class="q-hint">눌러서 뒤집기</div>
                 </div>`
            }
            <div class="flip-face flip-front" ${!flipped ? 'aria-hidden="true"' : ''}>
              <div class="card-info">
                <div class="card-title">${esc(card.title)}${optionalBadgeHtml}</div>
                <div class="card-detail">${esc(card.detail || `${card.minutes}분 블록`)}</div>
                <span class="card-status-chip ${esc(card.status)}">${esc(statusText)}</span>
              </div>
              <div>
                ${!flipped
                  ? ''
                  : (card.status === 'done'
                    ? `<span style="font-size:1.6rem;">✅</span>`
                    : card.status === 'pending_review'
                      ? `<div style="display:flex;flex-direction:column;gap:5px;align-items:flex-end;">
                           <button type="button" class="btn btn-ok btn-sm" data-action="spot-approve" data-card-id="${esc(card.id)}">🔐 부모 확인</button>
                           <button type="button" class="btn btn-outline btn-sm" style="padding:4px 8px;font-size:0.75rem;" data-action="notify-parent" data-card-id="${esc(card.id)}">📲 알림 보내기</button>
                         </div>`
                      : card.status === 'skipped'
                        ? `<div style="display:flex;flex-direction:column;gap:5px;align-items:flex-end;">
                             <span class="muted" style="font-size:0.78rem;">다음에</span>
                             <button type="button" class="btn btn-outline btn-sm" data-action="reopen-skipped" data-card-id="${esc(card.id)}" style="padding:4px 9px;font-size:0.76rem;">다시 도전</button>
                           </div>`
                        : `<button type="button" class="btn btn-primary btn-sm" data-action="start" data-card-id="${esc(card.id)}">${card.status === 'running' ? '계속하기' : '시작하기'}</button>`)
                }
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const streakDays = S.getKidStreak(kid.id);
    const weekStamps = S.getKidWeekStamps(kid.id);
    const s90StateForBar = (typeof S.getKidSeason90State === 'function') ? S.getKidSeason90State(kid.id) : null;
    const isS90OptedIn = Boolean(s90StateForBar && s90StateForBar.optedIn);
    const weekAchievedCount = weekStamps.filter((stDay) => stDay.achieved).length;
    const weekGoalDays = (s90StateForBar && s90StateForBar.activePreset && s90StateForBar.activePreset.recognizedDaysGoal) || 3;
    const streakPillText = isS90OptedIn
      ? (weekAchievedCount > 0
          ? `🌟 이번 주 목표 ${weekAchievedCount}/${weekGoalDays}일 · 도장 누적`
          : `🌱 이번 주 첫 도장 시작 (쉬는 날도 괜찮아!)`)
      : (streakDays > 0 ? `🔥 ${streakDays}일 연속` : '🌱 오늘 시작!');
    const stampBarHtml = `
      <div class="week-stamp-bar">
        <div class="streak-pill">${streakPillText}</div>
        <div class="week-stamp-row">
          ${weekStamps.map((stDay) => `
            <div class="week-stamp ${stDay.achieved ? 'done' : ''} ${stDay.isToday ? 'today' : ''}" title="${stDay.label}요일">
              <span class="week-stamp-lbl">${stDay.label}</span>
              <span class="week-stamp-dot">${stDay.achieved ? '★' : '·'}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const praiseRecent = kid.praise_msg && (!kid.praise_at || (Date.now() - new Date(kid.praise_at).getTime() < 3 * 86400000));
    const praiseHtml = praiseRecent ? `
      <div style="margin-bottom:12px;padding:12px 16px;border-radius:18px;background:linear-gradient(135deg,#FEF3C7,#FFFBEB);border:1.5px solid #FCD34D;display:flex;align-items:center;gap:10px;box-shadow:0 4px 12px rgba(245,158,11,0.12);">
        <span style="font-size:1.4rem;">💌</span>
        <div style="flex:1;">
          <div style="font-size:0.74rem;font-weight:800;color:#B45309;">부모님의 응원 한마디</div>
          <div style="font-size:0.94rem;font-weight:800;color:#78350F;margin-top:2px;">${esc(kid.praise_msg)}</div>
        </div>
      </div>
    ` : '';

    el.innerHTML = `
      ${praiseHtml}
      ${stampBarHtml}
      <div class="kid-layout">
        <div>
          <div class="section-label">
            <span>오늘의 카드</span>
            <span class="tabular">오늘 내 코인 ${myTodayCoins}</span>
          </div>
          <div class="cards-stack">${cardsHtml || `<div class="panel"><p class="muted" style="margin:0;">오늘 잡힌 카드가 아직 없어. ${esc(home.name)} 부모 화면에서 미션을 추가할 수 있어.</p></div>`}</div>

          <div class="min-banner">
            <div class="min-banner-text">${kid.min_minutes}분만 해도 오늘은 살아 있는 날이야</div>
            <button type="button" class="btn btn-outline btn-sm" id="btn-min-done" ${minDone ? 'disabled style="opacity:0.55"' : ''}>
              ${minDone ? '오늘 출석 완료' : '최소선 · +1'}
            </button>
          </div>

          ${nextPlanned ? `
            <div class="spacer"></div>
            <button type="button" class="btn btn-primary btn-full" id="btn-quick-draw">카드 뽑기</button>
          ` : `
            <div class="spacer"></div>
            <button type="button" class="btn btn-soft btn-full" id="btn-go-board">내 보드 보러 가기</button>
          `}
        </div>

        <div>
          <div class="section-label"><span>${esc(home.name)} 이번 주</span><span class="tabular">${esc(S.getWeekRangeLabel(wk.week_id))}</span></div>
          ${renderHomeGoalGaugeHtml(gaugeTitle, weekTotal, weekGoal, weekPct, wk.reward_text)}
          ${homePref.showCampfire !== false ? renderCampfireHtml(home, kid, cards) : ''}
          <div class="spacer"></div>
          <div class="panel">
            <div style="font-weight:800;margin-bottom:6px;">힘든 날 최소선</div>
            <div class="muted">${esc(kid.min_label || `${kid.min_minutes}분`)}</div>
          </div>
        </div>
      </div>
    `;

    el.querySelectorAll('[data-action="flip"]').forEach((face) => {
      const doFlip = () => {
        pendingK1FocusCardId = face.dataset.cardId;
        S.updateCard(face.dataset.cardId, { flipped: true });
        renderK1();
      };
      face.addEventListener('click', doFlip);
      face.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          doFlip();
        }
      });
    });
    el.querySelectorAll('[data-action="start"]').forEach((btn) => {
      btn.addEventListener('click', () => startCardTimer(btn.dataset.cardId));
    });
    el.querySelectorAll('[data-action="reopen-skipped"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = S.reopenSkippedCard(btn.dataset.cardId);
        if (res && res.ok) {
          pendingK1FocusCardId = btn.dataset.cardId;
          showToast('다시 도전할 수 있게 카드를 열어두었어요!');
          renderK1();
        } else {
          showToast('오늘 쉬기로 한 카드만 다시 열 수 있어요');
        }
      });
    });
    if (pendingK1FocusCardId) {
      const focusTargetId = pendingK1FocusCardId;
      pendingK1FocusCardId = null;
      const startBtnToFocus = el.querySelector(`[data-action="start"][data-card-id="${focusTargetId}"]`);
      if (startBtnToFocus && typeof startBtnToFocus.focus === 'function') {
        try { startBtnToFocus.focus(); } catch (_) {}
      }
    }
    el.querySelectorAll('[data-action="spot-approve"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = S.getState().day_card.find((x) => x.id === btn.dataset.cardId);
        if (c) openSpotParentApproveModal(home, kid, c);
      });
    });
    el.querySelectorAll('[data-action="notify-parent"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = S.getState().day_card.find((x) => x.id === btn.dataset.cardId);
        if (c) shareParentReviewNotice(kid, c);
      });
    });
    const quickDraw = document.getElementById('btn-quick-draw');
    if (quickDraw && nextPlanned) {
      quickDraw.addEventListener('click', () => { S.updateCard(nextPlanned.id, { flipped: true }); startCardTimer(nextPlanned.id); });
    }
    const goBoard = document.getElementById('btn-go-board');
    if (goBoard) goBoard.addEventListener('click', () => navigate('k4'));
    const minBtn = document.getElementById('btn-min-done');
    if (minBtn && !minDone) {
      minBtn.addEventListener('click', () => {
        const res = S.completeMinimum(kid.id);
        if (res && !res.already && res.ok !== false) {
          const actualDelta = res.coin ? Number(res.coin.delta) : (Number(res.granted) || 0);
          openK3CompletionModal(kid, '최소선 출석', actualDelta, '오늘도 살아 있는 날이야', { cappedByLimit: Boolean(res.cappedByLimit), stampRecorded: Boolean(res.stampRecorded) });
        }
      });
    }
  }

  function renderCampfireHtml(home, kid, cards) {
    const now = new Date();
    const thisWeekStart = S.getWeekStartStr(now);
    const prevDate = new Date(now);
    prevDate.setDate(prevDate.getDate() - 7);
    const lastWeekStart = S.getWeekStartStr(prevDate);

    const thisCount = S.getWeekMissionCount(kid.id, thisWeekStart);
    const lastCount = S.getWeekMissionCount(kid.id, lastWeekStart);
    const thisDays = S.getActiveDaysInWeek(kid.id, thisWeekStart);
    const lastDays = S.getActiveDaysInWeek(kid.id, lastWeekStart);
    const diff = thisCount - lastCount;
    const msg = diff > 0
      ? `지난주보다 벌써 ${diff}개 더 해냈어! 멋지다! 🔥`
      : (thisCount > 0 ? '지난주 나에게 차근차근 다가가는 중이야! 🌱' : '오늘 첫 카드를 뒤집고 이번 주 기록을 시작해 보자!');

    return `
      <div class="spacer"></div>
      <div class="panel" style="background:linear-gradient(135deg,#F8FAFC,#EEF2FF);border-color:#C7D2FE;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <strong style="font-size:0.95rem;">📈 지난주 나 vs 이번 주 나</strong>
          <span class="badge">비교 없는 성장 기록</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <div style="background:#FFFFFF;border-radius:12px;padding:10px;text-align:center;border:1px solid #E2E8F0;">
            <div class="muted" style="font-size:0.78rem;">지난주 실천</div>
            <div style="font-size:1.15rem;font-weight:900;color:#64748B;">${lastCount}건 <span style="font-size:0.78rem;font-weight:700;">(${lastDays}일)</span></div>
          </div>
          <div style="background:#FFFFFF;border-radius:12px;padding:10px;text-align:center;border:1.5px solid #818CF8;">
            <div style="font-size:0.78rem;font-weight:700;color:#4F46E5;">이번 주 실천</div>
            <div style="font-size:1.15rem;font-weight:900;color:#4F46E5;">${thisCount}건 <span style="font-size:0.78rem;font-weight:700;">(${thisDays}일)</span></div>
          </div>
        </div>
        <div class="muted" style="font-size:0.84rem;font-weight:700;color:#3730A3;">${esc(msg)}</div>
        <div class="muted" style="font-size:0.74rem;margin-top:4px;">※ 주간 실천 = 완료·확인대기 미션 + 최소선 인정일 합산 (보유 코인과 별도 집계)</div>
      </div>
    `;
  }

  function renderHomeGoalGaugeHtml(title, total, goal, pct, rewardText) {
    const safeGoal = Math.max(1, Number(goal) || 1);
    const rawPct = Math.round((Number(total) / safeGoal) * 100);
    const barWidth = Math.min(100, Math.max(0, rawPct));
    const pctLabel = rawPct > 100 ? `${rawPct}% (목표 초과 달성!)` : `${rawPct}%`;
    return `
      <div class="family-gauge-box">
        <div class="gauge-head">
          <span class="gauge-title">${esc(title)}</span>
          <span class="gauge-num tabular">주간 실천 ${total} / ${safeGoal}건</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${barWidth}%"></div></div>
        <div class="gauge-sub">${esc(rewardText || '이번 주 우리 집 보상')} · ${pctLabel} · 완료·확인대기·최소선 합산</div>
      </div>
    `;
  }

  // ---- K2: 타이머 (+ 종료음 & 음소거 토글) ----
  function startCardTimer(cardId) {
    const card = S.getState().day_card.find((c) => c.id === cardId);
    if (!card) return;
    if (!card.started_at || card.status === 'planned') {
      S.updateCard(cardId, { flipped: true, status: 'running', started_at: new Date().toISOString(), paused_ms: 0, paused_at: '' });
    }
    activeCardId = cardId;
    timerChimedForCard = null;
    navigate('k2');
  }

  function getCardRemainingMs(card) {
    const durationMs = (Number(card.minutes) || 15) * 60 * 1000;
    if (!card.started_at) return durationMs;
    const startMs = new Date(card.started_at).getTime();
    const pausedMs = Number(card.paused_ms) || 0;
    const refNow = card.paused_at ? new Date(card.paused_at).getTime() : Date.now();
    return Math.max(0, durationMs - Math.max(0, refNow - startMs - pausedMs));
  }

  function formatMmSs(ms) {
    const totalSec = Math.ceil(ms / 1000);
    return `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
  }

  function renderK2() {
    const kid = S.getKid(activeKidId);
    const card = S.getState().day_card.find((c) => c.id === activeCardId);
    if (!kid || !card) return navigate('k1');
    applyKidTheme(kid);

    const hp = S.getHomePref(kid.home_id);
    const soundOn = hp.soundEnabled !== false;
    const el = document.getElementById('screen-k2');
    const isPaused = Boolean(card.paused_at);

    el.innerHTML = `
      <div class="timer-wrap">
        <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-sound-toggle">${soundOn ? '🔔 종료음 켜짐' : '🔇 음소거'}</button>
        </div>
        <h1 class="timer-mission-title">${esc(card.title)}</h1>
        <p class="timer-mission-detail">${esc(card.detail || `${card.minutes}분 집중`)}</p>

        <div class="timer-ring-box">
          <svg class="timer-ring-svg" viewBox="0 0 260 260" aria-hidden="true">
            <circle class="timer-ring-bg" cx="130" cy="130" r="112"></circle>
            <circle class="timer-ring-fg" id="timer-ring-fg" cx="130" cy="130" r="112"
              stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="0"></circle>
          </svg>
          <div class="timer-center">
            <div class="timer-digits tabular" id="timer-digits">00:00</div>
            <div class="timer-state-text" id="timer-state-text">${isPaused ? '잠깐 멈춤' : '진행 중'}</div>
          </div>
        </div>

        <p class="timer-note">앱을 닫아도 시간이 계속 흘러요 · 00:00이 되면 아래 버튼을 눌러 완료해요</p>
        <button type="button" class="btn btn-primary btn-full" id="btn-timer-done">다 했어 · +${(() => { const gp = S.previewCardCoinGrant ? S.previewCardCoinGrant(card.id) : null; return gp && gp.cappedByLimit ? `${gp.expected}C (상한)` : (card.coin_value || 1); })()}</button>
        <div class="timer-actions-sub">
          <button type="button" class="btn btn-outline" id="btn-timer-pause">${isPaused ? '다시 시작' : '잠깐 멈춤'}</button>
          <button type="button" class="btn btn-outline" id="btn-timer-stop">그만</button>
        </div>
      </div>
    `;

    document.getElementById('btn-sound-toggle').addEventListener('click', () => {
      const next = !soundOn;
      S.updateHomePref(kid.home_id, { soundEnabled: next });
      if (next) playTimerDoneChime();
      renderK2();
    });

    function tick() {
      const latest = S.getState().day_card.find((c) => c.id === activeCardId);
      if (!latest) return;
      const durationMs = (Number(latest.minutes) || 15) * 60 * 1000;
      const rem = getCardRemainingMs(latest);
      const digits = document.getElementById('timer-digits');
      const fg = document.getElementById('timer-ring-fg');
      const stText = document.getElementById('timer-state-text');
      if (digits) digits.textContent = formatMmSs(rem);
      if (fg) fg.style.strokeDashoffset = (Math.min(1, Math.max(0, 1 - rem / durationMs)) * RING_CIRCUMFERENCE).toFixed(2);
      if (stText) stText.textContent = rem <= 0 ? '목표 시간 달성! 아래 완료 버튼을 눌러줘' : (latest.paused_at ? '잠깐 멈춤' : '진행 중');
      const doneBtnEl = document.getElementById('btn-timer-done');
      if (doneBtnEl) doneBtnEl.classList.toggle('btn-ok', rem <= 0);

      if (rem <= 0 && !latest.paused_at && timerChimedForCard !== latest.id) {
        timerChimedForCard = latest.id;
        if (S.getHomePref(kid.home_id).soundEnabled !== false) playTimerDoneChime();
      }
    }

    tick();
    clearTimerLoop();
    if (!isPaused) requestWakeLock();
    timerInterval = setInterval(tick, 500);

    function finishCardNow(elapsedSec, forceReview) {
      clearTimerLoop();
      const home = S.getHome(kid.home_id);
      const mode = getConfirmMode(hp);
      const targetSec = Math.max(60, (Number(card.minutes) || 15) * 60);
      const pct = Math.min(100, Math.round((elapsedSec / targetSec) * 100));
      const needsReview = forceReview || mode === 'always' || (mode === 'trust_hybrid' && pct < 70);

      if (needsReview) {
        const submitted = S.submitCardForReview(card.id, elapsedSec);
        if (!submitted) return navigate('k1');
        openModal(`
          <div style="text-align:center;">
            <div style="font-size:2.5rem;margin-bottom:6px;">⏳</div>
            <h2 style="margin:0 0 6px;font-size:1.2rem;">부모님 확인 요청 완료!</h2>
            <p class="muted" style="margin:0 0 14px;font-size:0.9rem;">
              <strong>${esc(card.title)}</strong><br/>
              실제 집중 시간: <strong>${esc(formatFocusDuration(elapsedSec))}</strong> (${pct}%)<br/>
              ${(() => { const gp = S.previewCardCoinGrant ? S.previewCardCoinGrant(card.id) : null; if (gp && gp.cappedByLimit && gp.expected === 0) return '오늘/이번 주 계획 코인 상한에 도달해 추가 코인은 <strong>0C</strong>이지만 활동 도장은 기록돼요!'; if (gp && gp.cappedByLimit) return `상한을 반영해 부모님이 확인하면 <strong>+${gp.expected}코인</strong>이 적립돼요!`; return `부모님이 확인하면 <strong>+${card.coin_value}코인</strong>이 적립돼요!`; })()}
            </p>
            <div style="display:flex;flex-direction:column;gap:8px;">
              <button type="button" class="btn btn-primary btn-full" id="rev-notify">📲 부모님께 완료 알림 보내기 (카톡·문자)</button>
              <button type="button" class="btn btn-ok btn-full" id="rev-spot">🔐 부모님이 지금 바로 확인하기</button>
              <button type="button" class="btn btn-outline btn-full" id="rev-home">홈으로 돌아가기</button>
            </div>
          </div>
        `);
        document.getElementById('rev-notify').addEventListener('click', () => shareParentReviewNotice(kid, submitted));
        document.getElementById('rev-spot').addEventListener('click', () => { closeModal(); openSpotParentApproveModal(home, kid, submitted); });
        document.getElementById('rev-home').addEventListener('click', () => { closeModal(); navigate('k1'); });
        return;
      }
      const res = S.completeCard(card.id, elapsedSec);
      if (res) {
        const actualDelta = res.coin ? Number(res.coin.delta) : (Number(res.granted) || 0);
        openK3CompletionModal(kid, card.title, actualDelta, '스스로 해냈어! 👍', { cappedByLimit: Boolean(res.cappedByLimit), stampRecorded: Boolean(res.stampRecorded) });
      } else navigate('k1');
    }

    document.getElementById('btn-timer-done').addEventListener('click', () => {
      const latest = S.getState().day_card.find((c) => c.id === card.id) || card;
      const targetSec = Math.max(60, (Number(latest.minutes) || 15) * 60);
      const remMs = getCardRemainingMs(latest);
      const elapsedSec = Math.max(0, Math.floor((targetSec * 1000 - remMs) / 1000));
      const pct = Math.min(100, Math.round((elapsedSec / targetSec) * 100));
      const mode = getConfirmMode(hp);
      const isEarlyTrust = mode === 'trust_hybrid' && pct < 70;
      const isEarlyOther = mode !== 'trust_hybrid' && hp.confirmEarlyDone !== false && pct < 50;

      if (isEarlyTrust || isEarlyOther) {
        const remainStr = formatFocusDuration(Math.max(0, targetSec - elapsedSec));
        openModal(`
          <div style="text-align:center;">
            <div style="font-size:2.4rem;margin-bottom:6px;">⏱️</div>
            <h2 style="margin:0 0 8px;font-size:1.2rem;">벌써 다 했어?</h2>
            <p class="muted" style="margin:0 0 18px;">
              지금까지 <strong>${esc(formatFocusDuration(elapsedSec))}</strong>(${pct}%) 집중했고, <strong>${esc(remainStr)}</strong> 남았어요.<br/>
              ${isEarlyTrust
                ? '목표 시간의 70% 이상 채우면 바로 완료돼요.<br/>정말 다 끝냈다면 부모님께 자랑하고 확인을 받아볼까요?'
                : '실제 집중 시간이 부모님 화면에 그대로 기록됩니다.'}
            </p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" class="btn btn-outline" id="early-keep">계속 집중할래요</button>
              <button type="button" class="btn btn-primary" id="early-ok">${(isEarlyTrust || mode === 'always') ? '부모님께 확인 요청' : '네, 다 했어요!'}</button>
            </div>
          </div>
        `);
        document.getElementById('early-keep').addEventListener('click', () => { closeModal(); requestWakeLock(); });
        document.getElementById('early-ok').addEventListener('click', () => { closeModal(); finishCardNow(elapsedSec, isEarlyTrust); });
        return;
      }
      finishCardNow(elapsedSec, false);
    });

    document.getElementById('btn-timer-pause').addEventListener('click', () => {
      const latest = S.getState().day_card.find((c) => c.id === card.id);
      if (!latest) return;
      if (latest.paused_at) {
        const extra = Date.now() - new Date(latest.paused_at).getTime();
        S.updateCard(card.id, { paused_ms: (Number(latest.paused_ms) || 0) + extra, paused_at: '' });
      } else {
        S.updateCard(card.id, { paused_at: new Date().toISOString() });
      }
      renderK2();
    });

    document.getElementById('btn-timer-stop').addEventListener('click', () => {
      clearTimerLoop();
      openModal(`
        <div class="modal-emoji">🌙</div>
        <h2 style="margin:0 0 8px;">오늘은 여기까지 할까?</h2>
        <p class="muted" style="margin:0 0 20px;">나중에 다시 꺼내도 괜찮아</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="stop-back">계속하기</button>
          <button type="button" class="btn btn-dark" id="stop-yes">응, 여기까지</button>
        </div>
      `);
      document.getElementById('stop-back').addEventListener('click', () => { closeModal(); renderK2(); });
      document.getElementById('stop-yes').addEventListener('click', () => {
        S.updateCard(card.id, { status: 'skipped', paused_at: '', ended_at: new Date().toISOString() });
        closeModal();
        navigate('k1');
      });
    });
  }

  // ---- K3: 슈퍼 축하 모달 (폭죽 + 팡파레 + 응원 친구 단체 환호) ----
  function getCelebrationPeers(kid) {
    const home = S.getHome(kid.home_id);
    const st = S.getState();
    const peers = [];

    // 1) 부모가 등록한 동기부여 친구(해당 가정 전용) 최우선 등장
    const myHomeBuddies = (st.buddy || []).filter((b) => b.active && b.home_id === kid.home_id && (b.kid_id === 'all' || b.kid_id === kid.id));
    myHomeBuddies.forEach((b) => {
      peers.push({ emoji: b.avatar || '🌟', name: b.name, role: b.role || '친구', isBuddy: true });
    });

    // 2) 같은 집 형제·자매
    S.getHomeKids(kid.home_id).filter((k) => k.id !== kid.id).forEach((sib) => {
      peers.push({ emoji: sib.avatar, name: sib.name, role: sib.grade || '가족', isBuddy: false });
    });

    // 3) 현소채 체험 그룹 또래 또는 기본 또래 친구
    if (home && home.peer_group === 'hyunsoche') {
      const groupHomes = st.home.filter((h) => h.peer_group === 'hyunsoche' && h.id !== home.id).map((h) => h.id);
      st.kid.filter((k) => groupHomes.includes(k.home_id)).forEach((p) => {
        peers.push({ emoji: p.avatar, name: p.name, role: p.grade || '친구', isBuddy: false });
      });
    }
    if (peers.length === 0) {
      peers.push(
        { emoji: '🌟', name: '별이', role: '가상 응원 캐릭터', isBuddy: false },
        { emoji: '🦉', name: '부엉이 코치', role: '가상 응원 캐릭터', isBuddy: false }
      );
    }
    return peers.slice(0, 4);
  }

  function openK3CompletionModal(kid, title, coinGain, subtitle, opts) {
    const actualGain = Math.max(0, Math.round(Number(coinGain) || 0));
    const cappedByLimit = Boolean(opts && opts.cappedByLimit);
    const myWeekCoins = S.getWeekCoins(kid.id);
    const todayCards = S.ensureTodayCards(kid.id);
    const doneToday = todayCards.filter((c) => c.status === 'done').length;
    const totalToday = todayCards.length;
    const isAllClear = totalToday > 0 && doneToday >= totalToday;

    const headlines = isAllClear
      ? ['오늘 미션 완전 정복!! 👑', '우와아아!! 오늘 올클리어!! 🏆', '전설 탄생!! 전부 다 해냈어!! 🚀']
      : ['우와아아!! 진짜 멋져!! 🎉', '해냈다!! 최고야 최고!! 🏆', '대박!! 박수 짝짝짝!! 👏', '미션 클리어!! 불꽃 활약!! 🔥'];
    const headline = headlines[Math.floor(Math.random() * headlines.length)];

    const comboLabel = isAllClear
      ? `👑 오늘 ${doneToday}/${totalToday} 올클리어 달성!`
      : doneToday >= 2
        ? `⚡ 오늘 ${doneToday}연속 미션 성공!`
        : '🔥 오늘의 첫 불꽃 점화!';

    const buddyLinesPool = [
      '우와아!! 진짜 멋져!! 🙌',
      '짝짝짝!! 완전 최고야!! 👏',
      '대박!! 나도 박수쳐!! 🎉',
      '오늘의 주인공이야!! 🏆',
      '와!! 불꽃이 활활!! 🔥',
      '하이파이브 하자!! ✋',
      '진짜 대단해!! 엄지척!! 👍',
      '나도 힘 받아서 더 할래!! ⚡'
    ];

    const peers = getCelebrationPeers(kid);
    const firstBuddy = peers.find((p) => p.isBuddy) || peers[0];
    const friendsBanner = firstBuddy
      ? `🎊 ${callKidName(kid.name)}, ${firstBuddy.role} ${firstBuddy.name}도 두 팔 번쩍 들고 환호 중!!`
      : `🎊 ${callKidName(kid.name)}, 캠프파이어 친구들이 다 같이 환호하고 있어!!`;

    function buildFriendsHtml(offsetSeed) {
      return peers.map((p, idx) => {
        const line = buddyLinesPool[(offsetSeed + idx * 2) % buddyLinesPool.length];
        const delay = (idx * 0.14).toFixed(2);
        return `
          <div class="celeb-friend-card" style="animation-delay:${delay}s;">
            <div class="celeb-friend-bubble">${esc(line)}</div>
            <span class="celeb-friend-emoji">${esc(p.emoji)}</span>
            <div class="celeb-friend-name">${esc(p.name)}<span class="celeb-friend-role">${esc(p.role)}</span></div>
          </div>
        `;
      }).join('');
    }

    let cheerSeed = Math.floor(Math.random() * buddyLinesPool.length);
    const stickerNote = kid.board_mode === 'sticker20'
      ? '<p style="margin:10px 0 0;font-size:0.84rem;font-weight:700;color:#B45309;">⭐ 벽의 20칸 판에도 반짝 스티커 하나 크게 붙여보자!</p>'
      : '';

    openModal(`
      <div class="celeb-sunburst" aria-hidden="true"></div>
      <div class="celeb-inner">
        <div class="celeb-combo-pill">${esc(comboLabel)}</div>
        <div class="celeb-hero-stage" id="celeb-hero-tap" title="누르면 폭죽이 한 번 더 터져요!">
          <span class="celeb-side-spark">🎉</span>
          <div class="celeb-avatar-wrap">
            <span class="celeb-crown">👑</span>
            <span class="celeb-avatar-emoji">${esc(kid.avatar)}</span>
          </div>
          <span class="celeb-side-spark right">🏆</span>
        </div>
        <h2 class="celeb-headline">${esc(headline)}</h2>
        <p class="celeb-mission-sub">${esc(title)} · ${esc(subtitle)}!</p>
        ${actualGain > 0
          ? `<div class="celeb-coin-burst tabular"><svg style="width:15px;height:15px;vertical-align:-2px;display:inline-block" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fbbf24" stroke="#b45309" stroke-width="2"/><circle cx="12" cy="12" r="7" fill="#fde047"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" fill="#92400e">C</text></svg> +${actualGain} 코인 획득!${cappedByLimit ? ' (일일/주간 상한 적용)' : ''}</div>`
          : `<div class="s90-notice" style="margin:10px 0;background:#F8FAFC;border-color:#CBD5E1;color:#334155;">✅ <strong>미션 완료 · 활동 도장 기록됨</strong><br/>오늘/이번 주 계획 코인 상한에 도달해 추가 코인은 <strong>0C</strong>입니다.</div>`}
        <p class="muted tabular" style="margin:8px 0 0;font-weight:700;">보유 코인 <strong>${S.getCoinBalance(kid.id)}코인</strong> · 이번 주 실천 <strong>${myWeekCoins}건</strong></p>
        ${stickerNote}

        <div class="celeb-friends-stage">
          <div class="celeb-friends-banner">${esc(friendsBanner)}</div>
          <div class="celeb-friends-row" id="celeb-friends-row">
            ${buildFriendsHtml(cheerSeed)}
          </div>
          <button type="button" class="celeb-more-burst" id="btn-more-fireworks">🎆 폭죽 & 친구 환호 한 번 더 터뜨리기!</button>
        </div>

        <div class="spacer"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="k3-done">오늘은 여기까지</button>
          <button type="button" class="btn btn-primary" style="background:${esc(kid.color)}" id="k3-more">한 장 더 도전! 🚀</button>
        </div>
      </div>
    `);

    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.classList.add('celebration-mode');

    if (actualGain > 0) {
      startCelebrationFireworks();
      if (S.getHomePref(kid.home_id).soundEnabled !== false) playVictoryFanfare();
    }

    function replayBurst() {
      cheerSeed = (cheerSeed + 1) % buddyLinesPool.length;
      const row = document.getElementById('celeb-friends-row');
      if (row) row.innerHTML = buildFriendsHtml(cheerSeed);
      triggerExtraCelebrationBurst();
      if (S.getHomePref(kid.home_id).soundEnabled !== false) playVictoryFanfare();
    }

    const burstBtn = document.getElementById('btn-more-fireworks');
    if (burstBtn) burstBtn.addEventListener('click', replayBurst);
    const heroTap = document.getElementById('celeb-hero-tap');
    if (heroTap) heroTap.addEventListener('click', replayBurst);

    document.getElementById('k3-done').addEventListener('click', () => { closeModal(); navigate('k4'); });
    document.getElementById('k3-more').addEventListener('click', () => { closeModal(); navigate('k1'); });
  }

  // ---- K4: 내 보드 ----
  function renderK4() {
    const kid = S.getKid(activeKidId);
    if (!kid) return navigate('k0');
    const home = S.getHome(kid.home_id);
    applyKidTheme(kid);

    const wk = S.ensureCurrentWeek(home.id);
    const myBalance = S.getCoinBalance(kid.id);
    const myWeekPractice = S.getWeekMissionCount(kid.id, wk.week_id);
    const activeDays = S.getActiveDaysInWeek(kid.id, wk.week_id);
    const lvl = S.getKidLevel(kid.id);
    const homeTotal = S.getHomeWeekTotal(home.id, wk.week_id);
    const homeGoal = Math.max(1, Number(wk.goal) || 15);
    const homePct = Math.min(100, Math.round((homeTotal / homeGoal) * 100));
    const gaugeTitle = S.getHomeKids(home.id).length > 1 ? `${home.name} 가족 합산` : `${home.name} 이번 주 목표`;

    let boardInner = '';
    if (kid.board_mode === 'sticker20') {
      const filled = Math.min(20, myWeekPractice);
      const cells = Array.from({ length: 20 }, (_, i) => `<div class="sticker-cell ${i < filled ? 'filled' : ''}">${i < filled ? '⭐' : i + 1}</div>`).join('');
      boardInner = `
        <div class="panel">
          <div class="gauge-head">
            <span class="gauge-title">내 20칸 스티커 보드</span>
            <span class="gauge-num tabular">주간 실천 ${filled} / 20</span>
          </div>
          <div class="sticker-grid">${cells}</div>
        </div>
      `;
    } else {
      boardInner = `
        <div class="panel">
          <div class="gauge-head">
            <span class="gauge-title">이번 주 레벨 · ${esc(lvl.name)}</span>
            <span class="gauge-num tabular">${lvl.pct}%</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${lvl.pct}%"></div></div>
          <div class="level-steps">
            <div class="level-step ${lvl.pct >= 40 ? 'reached' : ''}">Lv.1<br/>40%</div>
            <div class="level-step ${lvl.pct >= 70 ? 'reached' : ''}">Lv.2<br/>70%</div>
            <div class="level-step ${lvl.pct >= 100 ? 'reached' : ''}">Lv.3<br/>100%</div>
          </div>
          <p class="muted tabular" style="margin:12px 0 0;">주간 실천 ${lvl.earned} / ${lvl.goal}건 (완료·확인대기·최소선 합산)</p>
        </div>
      `;
    }

    document.getElementById('screen-k4').innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-box"><div class="kpi-val tabular">${myBalance}</div><div class="kpi-lbl">보유 코인</div></div>
        <div class="kpi-box"><div class="kpi-val tabular">${myWeekPractice}건</div><div class="kpi-lbl">주간 실천</div></div>
        <div class="kpi-box"><div class="kpi-val tabular">${activeDays}일</div><div class="kpi-lbl">0분 아닌 날</div></div>
      </div>
      <p class="muted" style="font-size:0.76rem;margin:-4px 0 12px;text-align:center;">※ 주간 실천은 이번 주 완료·확인대기 미션과 최소선 인정일 합산이며, 보유 코인 원장과 별도 집계됩니다.</p>
      <div class="kid-layout">
        <div>${boardInner}</div>
        <div>${renderHomeGoalGaugeHtml(gaugeTitle, homeTotal, homeGoal, homePct, wk.reward_text)}</div>
      </div>
      <div id="k4-season90-root"></div>
    `;
    renderSeason90BoardInK4(kid);
  }

  let s90ShopFilter = 'all';
  let classicShopCategory = 'hats';
  let pendingMarketFocus = null;
  let pendingK1FocusCardId = null;

  function renderSeason90BoardInK4(kid) {
    const root = document.getElementById('k4-season90-root');
    if (!root || !kid) return;
    const cat = S.getSeason90Catalog();
    if (!cat) {
      root.innerHTML = `<div class="s90-card"><p class="muted" style="margin:0;font-size:0.84rem;">91일 성장판 데이터를 불러오는 중...</p></div>`;
      S.loadSeason90Catalog().then((loaded) => { if (loaded) renderSeason90BoardInK4(kid); });
      return;
    }
    const s90 = S.getKidSeason90State(kid.id);
    if (!s90.optedIn) {
      root.innerHTML = `
        <div class="s90-card">
          <div class="s90-head">
            <h3 class="s90-title">🗓️ 91일(13주) 자기주도 성장판</h3>
            <span class="badge">선택 시작</span>
          </div>
          <p class="muted" style="margin:0 0 10px;font-size:0.84rem;">
            기존 미션·코인·기록을 건드리지 않고, 오늘부터 91일 성장판과 무료 스타터 선물(첫 활동 · 서로 다른 3일 활동)을 시작할 수 있어요.
          </p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-s90-optin">🌱 오늘부터 91일 성장판 시작하기</button>
        </div>
      `;
      const optBtn = document.getElementById('btn-s90-optin');
      if (optBtn) {
        optBtn.addEventListener('click', () => {
          const r = S.optInSeason90(kid.id);
          if (r.ok) {
            showToast('🌱 91일 성장판이 시작되었어요! 첫 미션을 완료하면 무료 선물이 열려요.');
            renderSeason90BoardInK4(kid);
            postKidToAvatarFrame();
          } else {
            showToast('시작 저장에 실패했어요. 저장 공간을 확인해 주세요.');
          }
        });
      }
      return;
    }
    const starter = S.getStarterFreeStatus(kid.id);
    const todayStrNow = S.formatDateLocal(new Date());
    const stampDates = Object.keys(s90.stampsByDate || {}).filter((d) => !s90.startDate || d >= s90.startDate).sort();
    const stampCount = stampDates.length;
    const elapsedWeek = Math.max(1, Math.min(13, S.getSeason90ElapsedWeek(s90.startDate || todayStrNow, todayStrNow) || 1));
    const currentWeek = elapsedWeek;
    const weekItems = cat.items.filter((it) => it.week === currentWeek && it.kind === 'free_milestone');
    const themeName = (weekItems[0] && weekItems[0].theme) || '시작';
    const nextMilestone = cat.items.find((it) => it.kind === 'free_milestone' && !s90.claimedMilestones.includes(it.sku));
    const nextMilestoneDays = nextMilestone ? (nextMilestone.week === 1 ? 1 : (nextMilestone.week - 1) * 3) : 0;
    const nextMilestoneNeed = nextMilestone ? Math.max(0, nextMilestoneDays - stampCount) : 0;

    // Rest & return friendly encouragement (zero penalty)
    let restBannerHtml = '';
    if (stampDates.length > 0) {
      const lastDate = stampDates[stampDates.length - 1];
      const todayStr = S.formatDateLocal(new Date());
      const diffDays = Math.floor((Date.parse(todayStr + 'T12:00:00Z') - Date.parse(lastDate + 'T12:00:00Z')) / 86400000);
      if (diffDays >= 2) {
        restBannerHtml = `<div class="s90-notice" style="background:#ECFDF5;border-color:#A7F3D0;color:#065F46;">🌱 쉬었다가 다시 와도 괜찮아! 지금까지 모은 도장 <strong>${stampCount}개</strong>와 무료 성장 기록은 그대로 이어져요.</div>`;
      }
    }

    // Starter free-choice picker UI (1st completion & 3rd activity, guaranteed 1-time)
    const renderStarterBox = (info, title, desc) => {
      if (!info.eligible || info.claimed || !info.options.length) return '';
      const ownedAll = info.options.every((opt) => ownedSet.has(opt.sku));
      if (ownedAll) return '';
      return `
        <div class="s90-starter-box" data-starter-stage="${esc(info.stage)}">
          <div style="font-weight:900;font-size:0.92rem;color:#92400E;">🎁 ${esc(title)} (무료 1회 선택)</div>
          <div class="muted" style="font-size:0.8rem;margin-top:2px;">${esc(desc)}</div>
          <div class="s90-starter-choices">
            ${info.options.map((opt) => `
              <div class="s90-item" style="background:#FFFFFF;">
                <img src="./${esc(opt.asset)}" alt="${esc(opt.name)}" />
                <div class="s90-item-name">${esc(opt.name)}</div>
                <button type="button" class="btn btn-primary btn-sm" data-claim-starter="${esc(info.stage)}" data-starter-sku="${esc(opt.sku)}">무료 선택 · 착용</button>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    };

    const starterHtml =
      renderStarterBox(starter.firstCompletion, '첫 미션 완료 선물 도착!', '둘 중 마음에 드는 선물을 하나 골라 바로 착용해 보세요.') +
      renderStarterBox(starter.thirdActivity, '서로 다른 3일 활동 달성 선물 도착!', '3일 동안 꾸준히 찾아온 걸 축하해요! 하나를 골라 바로 착용해 보세요.');

    const milestoneStages = S.getFreeMilestoneChoiceStatus ? S.getFreeMilestoneChoiceStatus(kid.id) : [];
    const pendingMilestoneChoices = Array.isArray(milestoneStages) ? milestoneStages.filter((st) => st.eligible && !st.claimedSku && !st.allOptionsOwned && st.options && st.options.length > 0) : [];
    const milestoneChoiceHtml = pendingMilestoneChoices.slice(0, 2).map((ch) => `
      <div class="s90-starter-box" style="background:#EEF2FF;border-color:#C7D2FE;" data-ms-choice-week="${ch.week}">
        <div style="font-weight:900;font-size:0.92rem;color:#3730A3;">🏆 ${ch.week}주차 무료 성취 선물 선택 (${ch.options.length}종 중 1개 무료)</div>
        <div class="muted" style="font-size:0.8rem;margin-top:2px;">도장 ${ch.neededDays}일 달성! 원하는 성취 아이템을 직접 골라 바로 꾸며 보세요.</div>
        <div class="s90-starter-choices">
          ${ch.options.map((opt) => `
            <div class="s90-item" style="background:#FFFFFF;">
              <img src="./${esc(opt.asset)}" alt="${esc(opt.name)}" />
              <div class="s90-item-name">${esc(opt.name)}</div>
              <button type="button" class="btn btn-primary btn-sm" data-claim-ms-week="${ch.week}" data-claim-ms-sku="${esc(opt.sku)}">무료 선택 · 착용</button>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    const syncedFreeGuideHtml = S.canSync(kid.home_id)
      ? `<div class="s90-notice" style="background:#F0F9FF;border-color:#BAE6FD;color:#075985;margin-bottom:8px;">🌱 <strong>동기화 가정 무료 성장 안내:</strong> 유료 상점 결제는 다기기 안전을 위해 보류되지만, 스타터 선물 2종과 13주 단계별 무료 성취 선택(각 2~3종), 착용·해제·미리보기는 모두 정상 이용할 수 있어요.</div>`
      : '';

    // Equipped Season 90 items bar
    const eqSlots = Object.entries(s90.equipped || {}).map(([slot, sku]) => {
      const it = cat.items.find((x) => x.sku === sku);
      return it ? { slot, item: it } : null;
    }).filter(Boolean);

    const eqHtml = eqSlots.length > 0
      ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">${eqSlots.map(({ slot, item }) => `
          <div style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:12px;background:#EEF2FF;border:1px solid #C7D2FE;font-size:0.8rem;">
            <img src="./${esc(item.asset)}" alt="${esc(item.name)}" style="width:24px;height:24px;" />
            <strong>${esc(item.name)}</strong>
            <button type="button" class="btn btn-outline btn-sm" style="padding:2px 6px;font-size:0.72rem;" data-unequip-slot="${esc(slot)}">해제</button>
          </div>
        `).join('')}</div>`
      : `<p class="muted" style="margin:6px 0 0;font-size:0.8rem;">아직 착용 중인 90일 아이템이 없어요. 무료 선물을 고르거나 마켓에서 꾸며보세요!</p>`;

    // Family choice milestone note if enabled in active preset
    const fcHtml = (s90.activePreset && s90.activePreset.familyChoiceEnabled && Array.isArray(s90.activePreset.familyChoices))
      ? `<div style="margin-top:10px;padding:10px;border-radius:12px;background:#F8FAFC;border:1px solid #E2E8F0;font-size:0.8rem;">
          <strong>🏡 가족 선택 마일스톤 후보:</strong> ${s90.activePreset.familyChoices.map((c) => esc(c)).join(' · ')}
         </div>`
      : '';

    root.innerHTML = `
      <div class="s90-card">
        <div class="s90-head">
          <h3 class="s90-title">🗓️ 91일 성장판 · ${currentWeek}주차 (${esc(themeName)})</h3>
          <span class="badge ok">활동 도장 ${stampCount}일 · 무료 성취 ${s90.claimedMilestones.length}/13</span>
        </div>
        ${syncedFreeGuideHtml}
        ${restBannerHtml}
        ${starterHtml}
        ${milestoneChoiceHtml}
        <p class="muted" style="margin:0 0 8px;font-size:0.82rem;">
          ${nextMilestone
            ? `다음 무료 성취: <strong>${esc(nextMilestone.name)}</strong> (${nextMilestoneNeed > 0 ? `도장 ${nextMilestoneNeed}일 더 모으면 무료 해금` : '곧 해금'})`
            : '🎉 13주 무료 성취를 모두 달성했어요!'}
        </p>
        <div style="font-weight:800;font-size:0.84rem;margin-top:8px;">✨ 지금 착용 중인 90일 아이템</div>
        ${eqHtml}
        ${fcHtml}
      </div>
    `;

    root.querySelectorAll('[data-claim-starter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stage = btn.getAttribute('data-claim-starter');
        const sku = btn.getAttribute('data-starter-sku');
        const res = S.claimStarterFreeReward(kid.id, stage, sku, true);
        if (res.ok) {
          showToast(`🎁 ${res.item.name}을(를) 무료로 받고 착용했어요!`);
          renderSeason90BoardInK4(kid);
          postKidToAvatarFrame();
        } else {
          showToast('이미 선택했거나 받을 수 없는 선물이에요');
        }
      });
    });
    root.querySelectorAll('[data-claim-ms-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wkNum = Number(btn.getAttribute('data-claim-ms-week'));
        const sku = btn.getAttribute('data-claim-ms-sku');
        const res = S.claimFreeMilestoneChoice(kid.id, wkNum, sku, true);
        if (res.ok) {
          showToast(`🏆 ${wkNum}주차 무료 성취 '${res.item.name}'을(를) 받고 착용했어요!`);
          renderSeason90BoardInK4(kid);
          postKidToAvatarFrame();
        } else {
          showToast('이미 선택했거나 아직 해금되지 않은 선물이에요');
        }
      });
    });
    root.querySelectorAll('[data-unequip-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.getAttribute('data-unequip-slot');
        const res = S.unequipSeason90Slot(kid.id, slot);
        if (res.ok) {
          showToast('착용을 해제했어요');
          renderSeason90BoardInK4(kid);
          postKidToAvatarFrame();
        }
      });
    });
  }

  // ---- K5: 마켓 ----
  
  function postKidToAvatarFrame() {
    const frame = document.getElementById('avatar-studio-frame');
    if (!frame || !frame.contentWindow || !activeKidId) return;
    const kid = S.getKid(activeKidId);
    if (!kid) return;
    try {
      const targetOrigin = location.protocol.startsWith('http') ? location.origin : '*';
      frame.contentWindow.postMessage({
        type: 'TM_SYNC_KID',
        kidId: kid.id,
        homeId: kid.home_id,
        kidName: kid.name,
        isSyncedHome: S.canSync(kid.home_id),
        coins: S.getCoinBalance(kid.id),
        avatarState: S.parseAvatarState(kid.avatar_state)
      }, targetOrigin);
    } catch (_) {}
  }

  function sendAvatarSeason90Preview(slot, sku, name, clear) {
    const frame = document.getElementById('avatar-studio-frame');
    if (!frame || !frame.contentWindow) return;
    try {
      const targetOrigin = location.protocol.startsWith('http') ? location.origin : '*';
      frame.contentWindow.postMessage({
        type: 'TM_AVATAR_PREVIEW_SEASON90',
        slot: slot || '',
        sku: sku || '',
        name: name || '',
        clear: Boolean(clear)
      }, targetOrigin);
    } catch (_) {}
  }

  function renderK6() {
    const kid = resolveValidatedKidContext();
    if (!kid) { navigate('k0'); return; }
    applyKidTheme(kid);
    const el = document.getElementById('screen-k6');
    let frame = document.getElementById('avatar-studio-frame');
    if (!frame) {
      el.innerHTML = '<iframe id="avatar-studio-frame" class="avatar-embed-frame" src="./avatar.html?embed=1" title="2D 아바타 비밀기지"></iframe>';
      frame = document.getElementById('avatar-studio-frame');
      frame.addEventListener('load', () => postKidToAvatarFrame());
    }
    ownedSeasonDrawer(el, kid);
    if (!S.getSeason90Catalog()) {
      S.loadSeason90Catalog().then(cat => {
        if (!cat || currentRoute !== 'k6' || !el.isConnected || el.querySelector('#owned-season')) return;
        const current = resolveValidatedKidContext();
        if (current && current.id === kid.id) ownedSeasonDrawer(el, current);
      });
    }
    postKidToAvatarFrame();
  }

  window.addEventListener('message', (ev) => {
    if (location.protocol.startsWith('http') && ev.origin !== location.origin) return;
    const avFrame = document.getElementById('avatar-studio-frame');
    if (avFrame && avFrame.contentWindow && ev.source !== avFrame.contentWindow) return;
    const d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'TM_READY') {
      postKidToAvatarFrame();
    } else if (d.type === 'TM_AVATAR_STATE_SAVE' && d.kidId && d.avatarStateJson) {
      const saved = S.saveKidAvatarState(d.kidId, d.avatarStateJson, d.updatedAt, d.rev);
      if (saved && avFrame && avFrame.contentWindow) {
        const latestKid = S.getKid(d.kidId);
        const latestAv = latestKid ? S.parseAvatarState(latestKid.avatar_state) : null;
        try {
          const targetOrigin = location.protocol.startsWith('http') ? location.origin : '*';
          avFrame.contentWindow.postMessage({
            type: 'TM_AVATAR_STATE_ACK',
            kidId: d.kidId,
            rev: (latestAv && latestAv.avatar_rev) || 0,
            season90: (latestAv && latestAv.season90) || null
          }, targetOrigin);
        } catch (_) {}
      }
    } else if (d.type === 'TM_OPEN_MARKET_ITEM') {
      pendingMarketFocus = {
        section: String(d.section || 'classic'),
        category: String(d.category || 'hats'),
        itemId: String(d.itemId || ''),
        gacha: Boolean(d.gacha)
      };
      if (pendingMarketFocus.category) classicShopCategory = pendingMarketFocus.category;
      navigate('k5');
    } else if (d.type === 'TM_COIN_DELTA' && activeKidId) {
      // v2.7.17 (Pillar A): Block ALL coin spend/grant from Avatar Studio iframe — Market (#/k5) is the sole payment path
      showToast('꾸미기 아이템 구매와 뽑기는 마켓(#/k5)에서만 진행할 수 있어요');
      postKidToAvatarFrame();
      return;
    }
  });

  function renderK5() {
    const kid = S.getKid(activeKidId);
    if (!kid) return navigate('k0');
    const home = S.getHome(kid.home_id);
    applyKidTheme(kid);

    const el = document.getElementById('screen-k5');
    const hp = S.getHomePref(home.id);
    const marketOpen = S.isSaturday(new Date()) || Boolean(hp.marketTestMode);
    const myBalance = S.getCoinBalance(kid.id);
    const wk = S.ensureCurrentWeek(home.id);
    const usedCap = S.getWeeklyRewardRequestCount(kid.id);
    const cap = Number(wk.weekly_reward_cap) || 2;

    const k5ConnHtml = renderK5ConnectionStatusHtml(home.id);
    if (!marketOpen) {
      el.innerHTML = `${k5ConnHtml}<div class="panel market-lock-card"><div class="market-lock-icon">🛍️</div><h2 style="margin:0 0 8px;">가족 보상 마켓은 토요일에 열려</h2><p class="muted" style="margin:0 0 10px;">내 코인 <strong class="tabular">${myBalance}C</strong> · 아래 <strong>90일·클래식 상점</strong>은 평일에도 상시 이용!</p><button type="button" class="btn btn-soft" id="btn-back-today">오늘 카드로 가기</button></div><div id="k5-season90-shop"></div><div id="k5-classic-shop"></div>`;
      document.getElementById('btn-back-today').addEventListener('click', () => navigate('k1'));
      renderSeason90ShopInK5(kid);
      renderClassicStudioShopInK5(kid);
      bindK5JumpButtons();
      return;
    }

    const pendingRewardCost = S.getPendingRewardCoinCost ? S.getPendingRewardCoinCost(kid.id) : 0;
    const availableBalance = Math.max(0, myBalance - pendingRewardCost);
    const items = S.getState().reward.filter((r) =>
      r.home_id === home.id && !r.deleted && r.status !== 'deleted' && (!r.target_kid_id || r.target_kid_id === 'all' || r.target_kid_id === kid.id)
    );

    const cardsHtml = items.map((r) => {
      const canReq = r.status === 'open' && availableBalance >= Number(r.price) && usedCap < cap;
      let actionHtml = '';
      if (r.status === 'requested' && r.requested_by === kid.id) {
        const syncedHome = S.canSync(home.id);
        const pendingSync = syncedHome && typeof S.isRewardSyncPending === 'function' && S.isRewardSyncPending(home.id, r.id);
        if (syncedHome && pendingSync) {
          actionHtml = `<span class="badge warn" data-reward-delivery="offline_queued" title="온라인 복귀 시 부모 기기로 1건 자동 전송됩니다">📦 기기 저장 · 전송 대기</span>`;
        } else if (syncedHome) {
          actionHtml = `<span class="badge ok" data-reward-delivery="parent_received">📨 부모 수신 · 승인 대기</span>`;
        } else {
          actionHtml = `<span class="badge warn" data-reward-delivery="local_only">💾 기기 저장 · 부모 확인 대기</span>`;
        }
      }
      else if (r.status === 'approved' && r.requested_by === kid.id) actionHtml = `<span class="badge ok">승인됨</span>`;
      else if (r.status !== 'open') actionHtml = `<span class="badge">진행 중</span>`;
      else actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-req-id="${esc(r.id)}" ${canReq ? '' : 'disabled style="opacity:0.45"'}>신청</button>`;

      return `
        <div class="reward-card">
          <div>
            <div class="reward-name">${esc(r.name)}</div>
            <div class="reward-price tabular"><svg style="width:15px;height:15px;vertical-align:-2px;display:inline-block" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fbbf24" stroke="#b45309" stroke-width="2"/><circle cx="12" cy="12" r="7" fill="#fde047"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" fill="#92400e">C</text></svg> ${r.price}코인</div>
          </div>
          <div>${actionHtml}</div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      ${k5ConnHtml}
      <div class="panel" style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div>
          <div style="font-weight:900;font-size:1.15rem;">${esc(home.name)} 토요일 마켓</div>
          <div class="muted tabular">이번 주 신청 ${usedCap} / ${cap}건</div>
        </div>
        <div class="coin-pop" style="margin:0;"><svg style="width:15px;height:15px;vertical-align:-2px;display:inline-block" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fbbf24" stroke="#b45309" stroke-width="2"/><circle cx="12" cy="12" r="7" fill="#fde047"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" fill="#92400e">C</text></svg> ${myBalance}</div>
      </div>
      <div class="reward-grid">${cardsHtml || '<div class="panel"><p class="muted" style="margin:0;">아직 등록된 마켓 물건이 없어요.</p></div>'}</div>
    `;

    el.querySelectorAll('[data-req-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const reward = S.getState().reward.find((r) => r.id === btn.dataset.reqId && r.home_id === home.id);
        if (!reward) return;
        openModal(`
          <div class="modal-emoji">🎁</div>
          <h2 style="margin:0 0 8px;">${esc(reward.name)}</h2>
          <p class="muted" style="margin:0 0 20px;">${reward.price}코인으로 신청할까? 부모가 확인하면 확정돼</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" class="btn btn-outline" id="req-cancel">취소</button>
            <button type="button" class="btn btn-primary" id="req-confirm">신청하기</button>
          </div>
        `);
        document.getElementById('req-cancel').addEventListener('click', closeModal);
        const reqConfirmBtn = document.getElementById('req-confirm');
        reqConfirmBtn.addEventListener('click', () => {
          if (reqConfirmBtn.disabled) return;
          reqConfirmBtn.disabled = true;
          const res = S.requestReward(reward.id, kid.id);
          closeModal();
          if (res.ok) {
            if (res.deliveryState === 'offline_queued') {
              showToast('기기에 저장되었어요(전송 대기). 온라인 복귀 시 부모 기기로 1건만 자동 전송돼요');
            } else if (res.deliveryState === 'syncing') {
              showToast('부모 기기로 신청을 전송했어요. 동기화 완료 시 부모 수신으로 표시돼요');
            } else {
              showToast('기기에 신청이 저장되었어요. 부모 화면에서 확인해 주세요');
            }
          } else {
            showToast(res.reason || '신청할 수 없어');
          }
          renderK5();
        });
      });
    });

    let s90Root = document.getElementById('k5-season90-shop');
    if (!s90Root) {
      s90Root = document.createElement('div');
      s90Root.id = 'k5-season90-shop';
      document.getElementById('screen-k5').appendChild(s90Root);
    }
    let classicRoot = document.getElementById('k5-classic-shop');
    if (!classicRoot) {
      classicRoot = document.createElement('div');
      classicRoot.id = 'k5-classic-shop';
      document.getElementById('screen-k5').appendChild(classicRoot);
    }
    renderSeason90ShopInK5(kid);
    renderClassicStudioShopInK5(kid);
    bindK5JumpButtons();
  }

  function bindK5JumpButtons() {
    const jumpTo = (sectionId, headingId) => {
      const target = document.getElementById(headingId) || document.getElementById(sectionId);
      if (!target) return;
      try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {
        try { target.scrollIntoView(); } catch (_) {}
      }
      try { target.focus({ preventScroll: true }); } catch (_) {
        try { target.focus(); } catch (_) {}
      }
    };
    const btnS90 = document.getElementById('btn-jump-s90-shop');
    if (btnS90) btnS90.addEventListener('click', () => jumpTo('k5-season90-shop', 'k5-s90-shop-heading'));
    const btnClassic = document.getElementById('btn-jump-classic-shop');
    if (btnClassic) btnClassic.addEventListener('click', () => jumpTo('k5-classic-shop', 'k5-classic-shop-heading'));
  }

  function renderK5ConnectionStatusHtml(homeId) {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const isSynced = S.canSync(homeId);
    const qCount = typeof S.getQueueCount === 'function' ? S.getQueueCount(homeId) : 0;
    const saveBadge = `<span class="badge ok" data-k5-status="local-save">💾 기기 저장 정상</span>`;
    const syncBadge = isSynced
      ? (isOnline
          ? (qCount > 0 ? `<span class="badge warn" data-k5-status="sync-pending">⏳ 동기화 대기 ${qCount}건</span>` : `<span class="badge ok" data-k5-status="sync-ok">☁️ 시트 동기화 연결</span>`)
          : `<span class="badge warn" data-k5-status="sync-pending">📡 오프라인 · 동기화 대기${qCount > 0 ? ` (${qCount}건)` : ''}</span>`)
      : `<span class="badge" data-k5-status="local-only">${isOnline ? '📱 이 기기 전용' : '📡 오프라인 · 기기 저장'}</span>`;
    const payBadge = isSynced
      ? `<span class="badge warn" data-k5-status="purchase-restricted">🔒 구매 제한 (동기화 가정)</span>`
      : `<span class="badge ok" data-k5-status="purchase-open">🛍️ 유료 구매 가능</span>`;
    const desc = isSynced
      ? (isOnline
          ? '동기화 가정은 다기기 충돌 방지를 위해 유료 구매가 제한되며, 무료 성장판·보유 아이템 착용·미리보기는 정상 이용할 수 있어요.'
          : '현재 오프라인 상태예요. 보유 아이템 착용과 변경은 기기 저장 후 동기화 대기 상태로 보관되며, 동기화 가정 유료 구매는 제한됩니다.')
      : (isOnline
          ? '이 기기에 안전하게 저장되며, 90일 상점과 클래식 스튜디오 상점 모두 바로 구매할 수 있어요.'
          : '현재 오프라인 상태예요. 구매와 착용 내역은 이 기기에 안전하게 기기 저장됩니다.');
    return `
      <div class="panel" id="k5-conn-status" data-online="${isOnline ? '1' : '0'}" data-synced="${isSynced ? '1' : '0'}" style="margin-bottom:12px;padding:10px 12px;background:${isOnline ? '#F8FAFC' : '#FFFBEB'};border:1px solid ${isOnline ? '#E2E8F0' : '#FCD34D'};">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:4px;">
          ${saveBadge}
          ${syncBadge}
          ${payBadge}
        </div>
        <div class="muted" style="font-size:0.78rem;line-height:1.45;">${esc(desc)}</div>
        <div id="k5-shop-jump-bar" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-jump-s90-shop" style="min-height:44px;padding:6px 10px;font-size:0.78rem;">🛍️ 90일 상점</button>
          <button type="button" class="btn btn-soft btn-sm" id="btn-jump-classic-shop" style="min-height:44px;padding:6px 10px;font-size:0.78rem;">🎨 클래식 스튜디오 바로가기</button>
        </div>
      </div>
    `;
  }

  function renderClassicStudioShopInK5(kid) {
    const root = document.getElementById('k5-classic-shop');
    if (!root || !kid || typeof S.getClassicStudioCatalog !== 'function') return;
    const catMap = S.getClassicStudioCatalog();
    const av = S.getKidClassicStudioState(kid.id);
    const spendable = S.getCoinBalance(kid.id);
    const isSynced = S.canSync(kid.home_id);
    const tabs = [
      { id: 'hats', label: '옷·장식', ownedKey: 'ownedHats', equipKey: 'hatId' },
      { id: 'filters', label: '필터', ownedKey: 'ownedFilters', equipKey: 'filterId' },
      { id: 'auras', label: '오라', ownedKey: 'ownedAuras', equipKey: 'auraId' },
      { id: 'rooms', label: '비밀기지 배경', ownedKey: 'ownedRooms', equipKey: 'roomId' },
      { id: 'props', label: '비밀기지 소품', ownedKey: 'ownedProps', equipKey: 'placedProps', isMulti: true },
      { id: 'pets', label: '펫', ownedKey: 'ownedPets', equipKey: 'petId' },
      { id: 'gacha', label: '🎁 뽑기 (10C)' }
    ];
    if (!tabs.some((t) => t.id === classicShopCategory)) classicShopCategory = 'hats';
    const curTab = tabs.find((t) => t.id === classicShopCategory) || tabs[0];
    const focusInfo = pendingMarketFocus && pendingMarketFocus.section === 'classic' ? pendingMarketFocus : null;
    if (focusInfo) pendingMarketFocus = null;

    let bodyHtml = '';
    if (classicShopCategory === 'gacha') {
      const unownedCount = ['hats', 'filters', 'props', 'auras', 'pets'].reduce((sum, cKey) => {
        const metaTab = tabs.find((t) => t.id === cKey);
        const ownedArr = av[metaTab.ownedKey] || [];
        return sum + (catMap[cKey] || []).filter((x) => !ownedArr.includes(x.id)).length;
      }, 0);
      const canGacha = !isSynced && unownedCount > 0 && spendable >= 10;
      bodyHtml = `
        <div style="padding:14px;border-radius:14px;background:linear-gradient(135deg,#EEF2FF,#F8FAFC);border:1px solid #C7D2FE;text-align:center;">
          <div style="font-size:2rem;margin-bottom:6px;">🎁</div>
          <div style="font-weight:900;font-size:1rem;margin-bottom:4px;">클래식 스튜디오 미스터리 뽑기</div>
          <div class="muted" style="font-size:0.82rem;margin-bottom:10px;">
            아직 없는 옷·장식, 필터, 오라, 소품, 펫 중 1개를 랜덤으로 뽑아 바로 착용해요! (남은 미보유 ${unownedCount}종 · 1회 10C)
          </div>
          ${isSynced ? `<div class="s90-notice" style="text-align:left;margin-bottom:10px;">🔒 동기화 연결 가정에서는 유료 뽑기 결제가 제한됩니다.</div>` : ''}
          <button type="button" class="btn btn-primary" id="btn-k5-classic-gacha" ${canGacha ? '' : 'disabled'}>
            ${isSynced ? '동기화 가정 구매 제한' : (unownedCount === 0 ? '🏆 모든 아이템 수집 완료!' : (spendable >= 10 ? '🎁 10C로 뽑기' : `${10 - spendable}C 부족`))}
          </button>
        </div>
      `;
    } else {
      const items = catMap[classicShopCategory] || [];
      const ownedArr = av[curTab.ownedKey] || [];
      bodyHtml = `
        <div class="s90-grid">
          ${items.map((it) => {
            const owned = ownedArr.includes(it.id);
            const equipped = curTab.isMulti ? (av.placedProps || []).includes(it.id) : (av[curTab.equipKey] === it.id);
            const isHighlighted = Boolean(focusInfo && focusInfo.category === classicShopCategory && focusInfo.itemId === it.id);
            const thumbHtml = it.asset
              ? `<img src="./${esc(it.asset)}" alt="${esc(it.name)}" />`
              : `<div style="width:64px;height:64px;margin:0 auto 6px;border-radius:14px;background:#F1F5F9;display:flex;align-items:center;justify-content:center;font-size:2rem;">${esc(it.ico || '✨')}</div>`;
            return `
              <div class="s90-item ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''}" data-classic-card="${esc(it.id)}" style="${isHighlighted ? 'outline:2.5px solid #4F46E5;background:#EEF2FF;' : ''}">
                ${thumbHtml}
                <div class="s90-item-name">${esc(it.name)}</div>
                <div class="s90-item-meta">${it.price <= 0 ? '기본 제공' : `${it.price}C`} · ${esc(curTab.label)}</div>
                <div class="s90-item-actions">
                  ${owned
                    ? `<button type="button" class="btn ${equipped ? 'btn-outline' : 'btn-primary'} btn-sm" data-classic-equip="${esc(it.id)}" data-classic-cat="${esc(classicShopCategory)}">${equipped ? (curTab.isMulti ? '빼기' : '착용 중') : (curTab.isMulti ? '배치' : '착용')}</button>`
                    : `<button type="button" class="btn btn-dark btn-sm" data-classic-buy="${esc(it.id)}" data-classic-cat="${esc(classicShopCategory)}">${isSynced ? '제한됨' : `${it.price}C 구매`}</button>`}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    root.innerHTML = `
      <div class="s90-card" style="margin-top:14px;">
        <div class="s90-head">
          <h3 class="s90-title" id="k5-classic-shop-heading" tabindex="-1">🎨 클래식 스튜디오 상점 (옷·필터·오라·배경·소품·펫·뽑기)</h3>
          <span class="badge ok tabular">사용 가능 ${spendable}C</span>
        </div>
        <p class="muted" style="margin:0 0 10px;font-size:0.8rem;">
          아바타 기지(#/k6)에서는 미리보기와 보유 아이템 착용만 진행하며, 모든 유료 구매와 뽑기는 이곳 마켓(#/k5)에서 안전하게 결제돼요.
        </p>
        <div class="s90-tabs">
          ${tabs.map((t) => `<button type="button" class="s90-tab ${classicShopCategory === t.id ? 'active' : ''}" data-classic-tab="${esc(t.id)}">${esc(t.label)}</button>`).join('')}
        </div>
        ${bodyHtml}
      </div>
    `;

    root.querySelectorAll('[data-classic-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        classicShopCategory = btn.getAttribute('data-classic-tab');
        renderClassicStudioShopInK5(kid);
      });
    });
    root.querySelectorAll('[data-classic-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = S.equipClassicStudioItem(kid.id, btn.getAttribute('data-classic-cat'), btn.getAttribute('data-classic-equip'));
        if (res && res.ok) {
          showToast(`✨ '${res.item.name}' 적용 완료!`);
          renderClassicStudioShopInK5(kid);
          postKidToAvatarFrame();
        } else {
          showToast((res && res.message) || '적용할 수 없었어요');
        }
      });
    });
    const openClassicBuyModal = (cat, itemId) => {
      const item = (catMap[cat] || []).find((x) => x.id === itemId);
      if (!item) return;
      const curSpendable = S.getCoinBalance(kid.id);
      const canBuy = !isSynced && curSpendable >= item.price;
      const reqId = `req_classic_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let submitted = false;
      openModal(`
        <div style="text-align:center;">
          ${item.asset ? `<img src="./${esc(item.asset)}" alt="${esc(item.name)}" style="width:140px;height:140px;object-fit:contain;margin:0 auto 10px;display:block;border-radius:16px;background:#F8FAFC;padding:6px;border:1px solid #E2E8F0;" />` : `<div style="font-size:3rem;margin-bottom:8px;">${esc(item.ico || '✨')}</div>`}
          <h2 style="margin:0 0 6px;">${esc(item.name)}</h2>
          <p class="muted" style="margin:0 0 10px;">가격 <strong>${item.price}C</strong> · 사용 가능 잔액 <strong>${curSpendable}C</strong></p>
          ${isSynced ? `<div class="s90-notice" style="text-align:left;margin-bottom:10px;">🔒 동기화 연결 가정에서는 유료 구매가 제한됩니다. 보유 아이템 착용과 미리보기는 그대로 이용할 수 있어요.</div>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
            <button type="button" class="btn btn-outline" id="classic-buy-cancel">취소</button>
            <button type="button" class="btn btn-primary" id="classic-buy-confirm" ${canBuy ? '' : 'disabled'}>${isSynced ? '구매 제한됨' : (curSpendable >= item.price ? `${item.price}C로 구매` : `${item.price - curSpendable}C 부족`)}</button>
          </div>
        </div>
      `);
      document.getElementById('classic-buy-cancel').addEventListener('click', closeModal);
      document.getElementById('classic-buy-confirm').addEventListener('click', () => {
        if (submitted) return;
        submitted = true;
        const res = S.purchaseClassicStudioItem(kid.id, cat, item.id, { autoEquip: true, requestId: reqId });
        closeModal();
        if (res && res.ok) {
          postKidToAvatarFrame();
          showToast(`🎉 '${item.name}' 구매 및 착용 완료!`);
          renderK5();
        } else {
          showToast((res && res.message) || '구매를 완료할 수 없었어요');
        }
      });
    };
    root.querySelectorAll('[data-classic-buy]').forEach((btn) => {
      btn.addEventListener('click', () => openClassicBuyModal(btn.getAttribute('data-classic-cat'), btn.getAttribute('data-classic-buy')));
    });
    const gachaBtn = document.getElementById('btn-k5-classic-gacha');
    if (gachaBtn) {
      gachaBtn.addEventListener('click', () => {
        const reqId = `req_gacha_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        let submitted = false;
        openModal(`
          <div style="text-align:center;">
            <div style="font-size:2.6rem;margin-bottom:6px;">🎁</div>
            <h2 style="margin:0 0 6px;">클래식 미스터리 뽑기</h2>
            <p class="muted" style="margin:0 0 12px;">10C로 미보유 꾸미기 아이템 또는 펫 1개를 뽑을까요?</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button type="button" class="btn btn-outline" id="classic-gacha-cancel">취소</button>
              <button type="button" class="btn btn-primary" id="classic-gacha-confirm">10C로 뽑기</button>
            </div>
          </div>
        `);
        document.getElementById('classic-gacha-cancel').addEventListener('click', closeModal);
        document.getElementById('classic-gacha-confirm').addEventListener('click', () => {
          if (submitted) return;
          submitted = true;
          const res = S.rollClassicStudioGacha(kid.id, { requestId: reqId });
          closeModal();
          if (res && res.ok) {
            postKidToAvatarFrame();
            showToast(`🎁 대박! '${res.item.name}' 획득 & 바로 착용!`);
            renderK5();
          } else {
            showToast((res && res.message) || '뽑기를 완료할 수 없었어요');
          }
        });
      });
    }
    if (focusInfo && focusInfo.itemId && classicShopCategory !== 'gacha') {
      const targetCard = root.querySelector(`[data-classic-card="${focusInfo.itemId}"]`);
      if (targetCard && typeof targetCard.scrollIntoView === 'function') {
        try { targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
      }
    }
  }

  function renderSeason90ShopInK5(kid) {
    const root = document.getElementById('k5-season90-shop');
    if (!root || !kid) return;
    const cat = S.getSeason90Catalog();
    if (!cat) {
      root.innerHTML = `<div class="s90-card"><p class="muted" style="margin:0;">90일 상점 카탈로그를 불러오는 중...</p></div>`;
      S.loadSeason90Catalog().then((loaded) => { if (loaded) renderSeason90ShopInK5(kid); });
      return;
    }
    const s90 = S.getKidSeason90State(kid.id);
    const spendable = S.getCoinBalance(kid.id);
    const pendingCoins = S.getPendingCoins(kid.id);
    const isSynced = S.canSync(kid.home_id);
    const favItem = s90.favoriteSku ? cat.items.find((it) => it.sku === s90.favoriteSku) : null;
    const favEta = favItem ? S.getFavoriteGoalPaceEta(kid.id) : null;

    const filterItems = (items) => {
      if (s90ShopFilter === 'free') return items.filter((it) => it.freeUnlock || it.price === 0);
      if (s90ShopFilter === 'tier1') return items.filter((it) => it.price >= 6 && it.price <= 12);
      if (s90ShopFilter === 'mid') return items.filter((it) => it.price >= 15 && it.price <= 24);
      if (s90ShopFilter === 'tier2') return items.filter((it) => it.price >= 30 && it.price <= 48);
      if (s90ShopFilter === 'long') return items.filter((it) => it.price >= 72);
      return items;
    };
    const visibleItems = filterItems(cat.items);
    const equippedSet = new Set(Object.values(s90.equipped || {}));

    root.innerHTML = `
      <div class="s90-card">
        <div class="s90-head">
          <h3 class="s90-title" id="k5-s90-shop-heading" tabindex="-1">${isSynced ? '🛍️ 90일 아바타 상점 (동기화 가정: 유료 구매 보류 · 무료 보상 이용)' : '🛍️ 90일 아바타 상점 (상시 구매)'}</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge ok tabular">사용 가능 ${spendable}C</span>
            ${pendingCoins > 0 ? `<span class="badge warn tabular">확인 대기 ${pendingCoins}C</span>` : ''}
          </div>
        </div>
        ${isSynced ? `<div class="s90-notice">🔒 <strong>동기화 가정 안전 보류:</strong> 구글 시트 동기화가 연결된 가정에서는 다기기 동시 구매 충돌을 막기 위해 유료 상점 결제가 보류됩니다(잔액·소유권 안전 보존). 무료 성취·착용·목표 찜은 정상 이용 가능해요.</div>` : ''}
        ${favItem ? `<div style="margin-bottom:10px;padding:10px;border-radius:12px;background:#EEF2FF;border:1px solid #C7D2FE;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:0.82rem;">
          <span>⭐ <strong>찜한 목표:</strong> ${esc(favItem.name)} (${favItem.price}C · ${esc((favEta && favEta.label) || (isSynced && !favItem.freeUnlock ? '동기화 가정 유료 구매 보류 중' : (spendable >= favItem.price ? '지금 바로 교환할 수 있어요!' : `${favItem.price - spendable}C 남음`)))})</span>
          <button type="button" class="btn btn-outline btn-sm" id="btn-s90-clear-fav">찜 해제</button>
        </div>` : ''}
        <div class="s90-tabs">
          <button type="button" class="s90-tab ${s90ShopFilter === 'all' ? 'active' : ''}" data-s90-tab="all">전체 (${cat.items.length})</button>
          <button type="button" class="s90-tab ${s90ShopFilter === 'free' ? 'active' : ''}" data-s90-tab="free">무료·스타터</button>
          <button type="button" class="s90-tab ${s90ShopFilter === 'tier1' ? 'active' : ''}" data-s90-tab="tier1">6~12C</button>
          <button type="button" class="s90-tab ${s90ShopFilter === 'mid' ? 'active' : ''}" data-s90-tab="mid">18C 중급세트</button>
          <button type="button" class="s90-tab ${s90ShopFilter === 'tier2' ? 'active' : ''}" data-s90-tab="tier2">30~48C</button>
          <button type="button" class="s90-tab ${s90ShopFilter === 'long' ? 'active' : ''}" data-s90-tab="long">72~96C 장기목표</button>
        </div>
        <div class="s90-grid">
          ${visibleItems.map((it) => {
            const owned = s90.ownedSkus.includes(it.sku);
            const equipped = equippedSet.has(it.sku);
            const isFav = s90.favoriteSku === it.sku;
            return `
              <div class="s90-item ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''}">
                <img src="./${esc(it.asset)}" alt="${esc(it.name)}" />
                <div class="s90-item-name">${esc(it.name)}</div>
                <div class="s90-item-meta">${it.freeUnlock ? '무료 성취' : `${it.price}C`} · ${esc(it.theme)}</div>
                <div class="s90-item-actions">
                  ${owned
                    ? `<button type="button" class="btn ${equipped ? 'btn-outline' : 'btn-primary'} btn-sm" data-s90-equip="${esc(it.sku)}" data-s90-slot="${esc(it.slot || 'prop')}">${equipped ? '해제' : '착용'}</button>`
                    : (!it.freeUnlock
                      ? `<button type="button" class="btn btn-dark btn-sm" data-s90-preview="${esc(it.sku)}">미리보기</button>
                         <button type="button" class="btn btn-outline btn-sm" data-s90-fav="${esc(it.sku)}">${isFav ? '⭐찜됨' : '찜'}</button>`
                      : `<span class="badge">성장판 해금</span>`)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    const clearFavBtn = document.getElementById('btn-s90-clear-fav');
    if (clearFavBtn) {
      clearFavBtn.addEventListener('click', () => {
        S.setFavoriteSeason90Goal(kid.id, '');
        renderSeason90ShopInK5(kid);
      });
    }
    root.querySelectorAll('[data-s90-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s90ShopFilter = btn.getAttribute('data-s90-tab');
        renderSeason90ShopInK5(kid);
      });
    });
    root.querySelectorAll('[data-s90-fav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sku = btn.getAttribute('data-s90-fav');
        S.setFavoriteSeason90Goal(kid.id, s90.favoriteSku === sku ? '' : sku);
        renderSeason90ShopInK5(kid);
      });
    });
    root.querySelectorAll('[data-s90-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sku = btn.getAttribute('data-s90-equip');
        const slot = btn.getAttribute('data-s90-slot');
        if (equippedSet.has(sku)) S.unequipSeason90Slot(kid.id, slot);
        else S.equipSeason90Item(kid.id, sku);
        renderSeason90ShopInK5(kid);
        postKidToAvatarFrame();
      });
    });
    root.querySelectorAll('[data-s90-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sku = btn.getAttribute('data-s90-preview');
        const item = cat.items.find((x) => x.sku === sku);
        if (!item) return;
        const canBuy = !isSynced && spendable >= item.price;
        openModal(`
          <div style="text-align:center;">
            <div class="s90-market-tryon" id="s90-market-tryon-stage">
              <div class="s90-market-tryon-stage">
                <div class="s90-market-tryon-avatar" aria-label="${esc(kid.name)} 아바타">${esc(kid.avatar || '🌟')}</div>
                <img src="./${esc(item.asset)}" alt="${esc(item.name)}" id="s90-market-tryon-img" class="s90-market-tryon-item" />
              </div>
              <div class="s90-market-tryon-meta">
                <span id="s90-market-tryon-caption">✨ 마켓 안에서 '${esc(item.name)}' 미리 입어보기 중 (구매 전 체험)</span>
                <button type="button" class="btn btn-outline btn-sm" id="s90-market-tryon-toggle" aria-pressed="true">벗어보기</button>
              </div>
            </div>
            <h2 style="margin:0 0 6px;">${esc(item.name)}</h2>
            <p class="muted" style="margin:0 0 8px;">가격 <strong>${item.price}C</strong> · 사용 가능 잔액 <strong>${spendable}C</strong> · 슬롯 <strong>${esc(item.slot || 'prop')}</strong></p>
            ${isSynced ? `<div class="s90-notice" style="text-align:left;">동기화 연결 가정에서는 다기기 충돌 방지를 위해 유료 구매가 보류됩니다. 무료 보상·착용·목표 찜은 그대로 이용할 수 있어요.</div>` : ''}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
              <button type="button" class="btn btn-outline" id="s90-buy-cancel">취소</button>
              <button type="button" class="btn btn-primary" id="s90-buy-confirm" ${canBuy ? '' : 'disabled'}>${isSynced ? '동기화 보류됨' : (spendable >= item.price ? `${item.price}C로 구매` : `${item.price - spendable}C 부족`)}</button>
            </div>
          </div>
        `);
        const tryOnToggle = document.getElementById('s90-market-tryon-toggle');
        const tryOnImg = document.getElementById('s90-market-tryon-img');
        const tryOnCap = document.getElementById('s90-market-tryon-caption');
        if (tryOnToggle && tryOnImg && tryOnCap) {
          let wearingPreview = true;
          tryOnToggle.addEventListener('click', () => {
            wearingPreview = !wearingPreview;
            tryOnToggle.setAttribute('aria-pressed', String(wearingPreview));
            tryOnToggle.textContent = wearingPreview ? '벗어보기' : '다시 입어보기';
            tryOnImg.style.opacity = wearingPreview ? '1' : '0.18';
            tryOnImg.style.transform = wearingPreview ? 'scale(1)' : 'scale(0.88)';
            tryOnCap.textContent = wearingPreview
              ? `✨ 마켓 안에서 '${item.name}' 미리 입어보기 중 (구매 전 체험)`
              : `미리 입어보기를 잠시 벗었어요 (마켓 안에서 언제든 다시 입어볼 수 있어요)`;
          });
        }
        document.getElementById('s90-buy-cancel').addEventListener('click', () => {
          closeModal();
        });
        const s90ReqId = `req_s90_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        let s90Submitted = false;
        document.getElementById('s90-buy-confirm').addEventListener('click', () => {
          if (s90Submitted) return;
          s90Submitted = true;
          const res = S.purchaseSeason90Item(kid.id, item.sku, { autoEquip: true, requestId: s90ReqId });
          closeModal();
          if (res.ok) postKidToAvatarFrame();
          if (res.ok) {
            showToast(`🎉 ${item.name} 구매 및 착용 완료!`);
            renderK5();
          } else {
            showToast(res.message || '구매를 완료할 수 없었어요');
          }
        });
      });
    });
  }

  // ---- 가정별 독립 4자리 PIN 게이트 (+ 분실 재설정) ----
  function openParentPinGate(homeId) {
    const stHealth = S.getStorageHealth();
    if (stHealth.writeLocked) {
      openModal(`
        <div style="text-align:left;">
          <div class="modal-emoji" style="text-align:center;">🛡️</div>
          <h2 style="margin:0 0 8px;font-size:1.15rem;text-align:center;">저장소 보호 잠금 중이에요</h2>
          <p class="muted" style="margin:0 0 14px;font-size:0.88rem;line-height:1.55;">
            기기 저장소 읽기 실패 또는 데이터 손상이 감지되어 원본 보호 잠금 상태입니다.<br/>
            잠금 중에는 보호자 진입이나 PIN 전환을 진행할 수 없어요.<br/>
            ① 상단 배너에서 <strong>백업 내보내기</strong>로 원본을 보관하고 ② <strong>다시 읽기</strong>를 시도해 주세요. 자동 덮어쓰기는 실행되지 않습니다.
          </p>
          <button type="button" class="btn btn-primary btn-full" id="btn-storage-lock-close">확인</button>
        </div>
      `);
      document.getElementById('btn-storage-lock-close').addEventListener('click', closeModal);
      return;
    }
    const remSec = S.getPinLockRemainingSec(homeId);
    if (remSec > 0) {
      showToast(`잠시 후 다시 시도해 주세요 (${remSec}초 남음)`);
      return;
    }
    const home = S.getHome(homeId);
    if (!home) return;
    if (S.isChildPairedDevice(homeId)) {
      openModal(`
        <div style="text-align:left;">
          <div class="modal-emoji" style="text-align:center;">📱</div>
          <h2 style="margin:0 0 8px;font-size:1.15rem;text-align:center;">자녀 전용으로 연결된 기기예요</h2>
          <p class="muted" style="margin:0 0 14px;font-size:0.86rem;line-height:1.55;">
            보안을 위해 자녀 기기에는 <strong>${esc(home.name)}</strong>의 보호자 PIN과 복구 정보가 저장되지 않습니다.<br/>
            부모 설정, 미션·보상 승인, PIN 변경은 <strong>보호자 기기</strong>에서 진행해 주세요. 아이가 미션을 완료하면 '확인 대기'로 제출되어 보호자 기기에서 승인할 수 있어요.
          </p>
          <button type="button" class="btn btn-primary btn-full" id="btn-child-device-close">확인</button>
        </div>
      `);
      document.getElementById('btn-child-device-close').addEventListener('click', closeModal);
      return;
    }
    const hasPin = S.hasParentPin(homeId);
    const isSetup = !hasPin && S.canSetupParentPin(homeId);

    if (!hasPin && !isSetup) {
      if (S.needsLegacyPinMigration(homeId)) {
        openLegacyMigrationModal(home);
        return;
      }
      openModal(`
        <div style="text-align:left;">
          <div class="modal-emoji" style="text-align:center;">🛡️</div>
          <h2 style="margin:0 0 8px;font-size:1.15rem;text-align:center;">보호자 인증 정보가 필요해요</h2>
          <p class="muted" style="margin:0 0 14px;font-size:0.88rem;line-height:1.5;">
            이 기기에는 <strong>${esc(home.name)}</strong>의 보호자 PIN·복구 정보가 포함되어 있지 않아 임의로 새 PIN을 만들 수 없어요.<br/>
            자녀 전용 기기 연결 코드로는 부모 인증이 복원되지 않으므로, 미션 승인·설정 변경은 <strong>원 보호자 기기</strong>에서 직접 관리해 주세요.
          </p>
          <button type="button" class="btn btn-primary btn-full" id="btn-pin-blocked-close">확인</button>
        </div>
      `);
      document.getElementById('btn-pin-blocked-close').addEventListener('click', closeModal);
      return;
    }

    let entered = '';

    function draw() {
      const dots = [0, 1, 2, 3].map((i) => `<span class="pin-dot ${i < entered.length ? 'filled' : ''}"></span>`).join('');
      const keys = ['1','2','3','4','5','6','7','8','9','취소','0','지움']
        .map((k) => `<button type="button" class="pin-key" data-key="${k}">${k}</button>`).join('');

      openModal(`
        <div class="modal-emoji">🔒</div>
        <h2 style="margin:0 0 6px;">${esc(home.name)} 부모 ${isSetup ? 'PIN 만들기' : 'PIN 입력'}</h2>
        <p class="muted" style="margin:0;">${isSetup ? `${esc(home.name)} 전용 4자리 숫자를 정해주세요` : `${esc(home.name)} 부모 4자리 PIN을 눌러주세요`}</p>
        <div class="pin-display">${dots}</div>
        <div class="pin-pad">${keys}</div>
        ${!isSetup ? `<div style="margin-top:14px;"><button type="button" class="muted" id="btn-forgot-pin" style="text-decoration:underline;font-size:0.82rem;">PIN을 잊었나요?</button></div>` : ''}
        <p class="muted" style="margin:10px 0 0;font-size:0.74rem;">브라우저 기반 PIN은 일상적인 오작동 방지용이며 서버급 보안을 보장하지 않습니다.</p>
      `);

      const forgotBtn = document.getElementById('btn-forgot-pin');
      if (forgotBtn) {
        forgotBtn.addEventListener('click', () => openPinResetModal(home));
      }

      document.querySelectorAll('.pin-key').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.dataset.key;
          if (k === '취소') return closeModal();
          if (k === '지움') { entered = entered.slice(0, -1); return draw(); }
          if (entered.length < 4) { entered += k; draw(); }
          if (entered.length === 4) {
            setTimeout(() => {
              const lockNow = S.getPinLockRemainingSec(homeId);
              if (lockNow > 0) {
                closeModal();
                showToast(`잠시 후 다시 시도해 주세요 (${lockNow}초 남음)`);
                return;
              }
              if (isSetup) {
                const ok = S.setParentPin(homeId, entered);
                if (!ok) return;
                activeParentHomeId = homeId;
                p2KidId = (S.getVisibleHomeKids(homeId)[0] || {}).id || null;
                closeModal();
                showToast(`${home.name} 부모 PIN이 저장됐어요`);
                navigate('p1');
              } else if (S.verifyParentPin(homeId, entered)) {
                S.resetPinFailures(homeId);
                activeParentHomeId = homeId;
                p2KidId = (S.getVisibleHomeKids(homeId)[0] || {}).id || null;
                closeModal();
                navigate('p1');
              } else {
                entered = '';
                const failRes = S.recordPinFailure(homeId);
                if (failRes.lockedSec > 0) {
                  closeModal();
                  showToast(`PIN을 5회 틀려 ${failRes.lockedSec}초 동안 잠겼어요`);
                  return;
                }
                showToast(`PIN이 맞지 않아요 (${failRes.fails}/5)`);
                draw();
              }
            }, 120);
          }
        });
      });
    }

    draw();
  }

  function downloadTextFile(filename, text, mimeType) {
    const blob = new Blob([text], { type: mimeType || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openLegacyMigrationModal(home) {
    openModal(`
      <div style="text-align:left;">
        <div class="modal-emoji" style="text-align:center;">🛡️</div>
        <h2 style="margin:0 0 8px;font-size:1.15rem;text-align:center;">기존 로컬 가정 안전 백업 · PIN 전환</h2>
        <p class="muted" style="margin:0 0 12px;font-size:0.85rem;line-height:1.55;">
          <strong>${esc(home.name)}</strong>은 이전 버전(v2.6.0 이하)에서 PIN 없이 만든 로컬 가정입니다. <strong>기존 학습 기록은 모두 보존</strong>됩니다.<br/>
          이 가정에는 사전에 등록된 보호자 비밀(PIN·복구 코드)이 없어, 가정 이름 입력이나 같은 기기에서 내려받은 백업만으로는 기술적으로 보호자 본인 여부를 검증할 수 없습니다.
          아래 단계는 실수 방지 및 새 보호자 PIN·복구 코드 전환을 위한 안내 절차입니다.
        </p>
        <button type="button" class="btn btn-soft btn-full" id="btn-legacy-backup" style="margin-bottom:12px;">💾 기존 데이터 백업 다운로드 (JSON)</button>
        <div class="divider" style="margin:10px 0;"></div>
        <div class="field" style="margin-bottom:10px;">
          <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:0.83rem;line-height:1.45;color:var(--ink);">
            <input type="checkbox" id="legacy-confirm-check" style="margin-top:2px;" />
            <span>보호자 본인의 로컬 기기이며, 기존 기록을 유지한 채 부모 PIN과 복구 코드를 등록합니다.</span>
          </label>
        </div>
        <div class="field">
          <label>기존 가정 이름 확인 (정확히 입력: <strong>${esc(home.name)}</strong>)</label>
          <input class="input" id="legacy-home-name" placeholder="${esc(home.name)}" />
        </div>
        <div class="field">
          <label>새 부모 PIN (4자리 숫자)</label>
          <input class="input" id="legacy-new-pin" type="password" maxlength="4" inputmode="numeric" placeholder="4자리 숫자" />
        </div>
        <div class="field">
          <label>새 부모 PIN 한 번 더 입력</label>
          <input class="input" id="legacy-new-pin2" type="password" maxlength="4" inputmode="numeric" placeholder="4자리 숫자 재입력" />
        </div>
        <div class="field">
          <label>보호자 전용 복구 코드 (4자 이상 · PIN 분실 시 사용)</label>
          <input class="input" id="legacy-recovery" type="password" placeholder="예: 보호자만 아는 단어/숫자 4자 이상" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="btn-legacy-cancel">닫기</button>
          <button type="button" class="btn btn-primary" id="btn-legacy-migrate">PIN 등록 · 전환</button>
        </div>
        <p class="muted" style="margin:10px 0 0;font-size:0.74rem;">브라우저 기반 PIN은 일상적인 오작동 방지용이며 서버급 보안을 보장하지 않습니다.</p>
      </div>
    `);
    document.getElementById('btn-legacy-cancel').addEventListener('click', closeModal);
    document.getElementById('btn-legacy-backup').addEventListener('click', () => {
      try {
        const json = S.exportBackupJson(home.id);
        downloadTextFile(`today_mission_${home.name}_backup_${S.formatDateLocal(new Date())}.json`, json, 'application/json');
        showToast('기존 데이터를 안전하게 백업 파일로 저장했어요');
      } catch (_) {
        showToast('백업 파일을 만들지 못했어요');
      }
    });
    document.getElementById('btn-legacy-migrate').addEventListener('click', () => {
      const confirmed = document.getElementById('legacy-confirm-check').checked;
      const homeNameConfirm = document.getElementById('legacy-home-name').value.trim();
      const newPin = document.getElementById('legacy-new-pin').value.trim();
      const newPin2 = document.getElementById('legacy-new-pin2').value.trim();
      const recoveryCode = document.getElementById('legacy-recovery').value.trim();
      if (newPin !== newPin2) return showToast('새 부모 PIN 확인이 일치하지 않아요');
      const res = S.migrateLegacyLocalHomePin(home.id, { confirmed, homeNameConfirm, newPin, recoveryCode });
      if (!res.ok) {
        if (res.lockedSec > 0) closeModal();
        return showToast(res.message || '전환을 완료하지 못했어요');
      }
      activeParentHomeId = home.id;
      p2KidId = (S.getVisibleHomeKids(home.id)[0] || {}).id || null;
      closeModal();
      showToast(`${home.name} 부모 PIN과 복구 코드 등록을 완료했어요`);
      navigate('p1');
    });
  }

  function openPinResetModal(home) {
    const remSec = S.getPinLockRemainingSec(home.id);
    if (remSec > 0) {
      showToast(`잠시 후 다시 시도해 주세요 (${remSec}초 남음)`);
      return;
    }
    const recMethod = S.hasRecoveryMethod(home.id);
    if (recMethod.type === 'none') {
      const isPaired = recMethod.reason === 'paired_device';
      openModal(`
        <div style="text-align:left;">
          <h2 style="margin:0 0 8px;font-size:1.15rem;">🔐 ${esc(home.name)} 부모 PIN 복구 안내</h2>
          <p class="muted" style="margin:0 0 12px;font-size:0.86rem;line-height:1.55;">
            ${isPaired
              ? '이 기기는 <strong>기기 연결 코드로 합류한 자녀/보조 기기</strong>입니다. 보안상 가족 동기화 코드만으로는 부모 PIN을 재설정할 수 없어요.<br/>기존 보호자 기기에서 보호자 전용 복구 코드로 PIN을 변경해 주세요. 새 기기 연결 코드는 자녀 전용이며 보호자 권한을 부여하지 않습니다.'
              : '이 기기에는 미리 설정된 <strong>보호자 전용 복구 코드</strong>가 없어 보안상 앱 안에서 PIN을 바로 재설정할 수 없어요. (가족 동기화 코드는 동기화 전용이며 PIN 복구에 사용되지 않습니다.)<br/>기존 학습 기록은 안전하게 보존됩니다. 아래 버튼으로 먼저 <strong>현재 데이터를 백업(JSON)</strong>해 둔 뒤 복구 절차를 진행해 주세요.'}
          </p>
          ${!isPaired ? `<button type="button" class="btn btn-primary btn-full" id="reset-safe-backup" style="margin-bottom:8px;">💾 기존 데이터 백업 다운로드 (JSON)</button>` : ''}
          <button type="button" class="btn btn-outline btn-full" id="reset-cancel">닫기</button>
        </div>
      `);
      document.getElementById('reset-cancel').addEventListener('click', closeModal);
      const backupBtn = document.getElementById('reset-safe-backup');
      if (backupBtn) {
        backupBtn.addEventListener('click', () => {
          try {
            const json = S.exportBackupJson(home.id);
            downloadTextFile(`today_mission_${home.name}_backup_${S.formatDateLocal(new Date())}.json`, json, 'application/json');
            showToast('기존 데이터를 안전하게 백업 파일로 저장했어요');
          } catch (_) {
            showToast('백업 파일을 만들지 못했어요');
          }
        });
      }
      return;
    }

    openModal(`
      <div style="text-align:left;">
        <h2 style="margin:0 0 6px;font-size:1.2rem;">🔑 ${esc(home.name)} 부모 PIN 재설정</h2>
        <p class="muted" style="margin:0 0 14px;font-size:0.86rem;">
          부모 기기에 미리 설정해 둔 <strong>보호자 전용 복구 코드</strong>를 입력하면 새 PIN을 만들 수 있어요. (가족 동기화 코드와는 별도입니다)
        </p>
        <div class="field">
          <label>보호자 전용 복구 코드</label>
          <input class="input" id="reset-verify" type="password" placeholder="보호자 복구 코드 입력" />
        </div>
        <div class="field">
          <label>새 부모 PIN (4자리 숫자)</label>
          <input class="input" id="reset-new-pin" type="password" maxlength="4" inputmode="numeric" placeholder="새 4자리 숫자" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="reset-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="reset-confirm">PIN 변경</button>
        </div>
      </div>
    `);
    document.getElementById('reset-cancel').addEventListener('click', closeModal);
    document.getElementById('reset-confirm').addEventListener('click', () => {
      const lockNow = S.getPinLockRemainingSec(home.id);
      if (lockNow > 0) {
        closeModal();
        showToast(`잠시 후 다시 시도해 주세요 (${lockNow}초 남음)`);
        return;
      }
      const verify = document.getElementById('reset-verify').value.trim();
      const newPin = document.getElementById('reset-new-pin').value.trim();
      if (!S.verifyRecoveryCode(home.id, verify)) {
        const failRes = S.recordPinFailure(home.id);
        if (failRes.lockedSec > 0) {
          closeModal();
          showToast(`복구 확인을 5회 틀려 ${failRes.lockedSec}초 동안 잠겼어요`);
        } else {
          showToast(`보호자 전용 복구 코드가 맞지 않아요 (${failRes.fails}/5)`);
        }
        return;
      }
      if (!/^\d{4}$/.test(newPin)) return showToast('새 PIN은 숫자 4자리여야 해요');
      const ok = S.setParentPin(home.id, newPin);
      if (!ok) return;
      activeParentHomeId = home.id;
      p2KidId = (S.getVisibleHomeKids(home.id)[0] || {}).id || null;
      closeModal();
      showToast('새 부모 PIN으로 변경했어요');
      navigate('p1');
    });
  }

  function requireParentHome() {
    if (!activeParentHomeId || !S.getHome(activeParentHomeId) || S.isChildPairedDevice(activeParentHomeId)) { navigate('k0'); return null; }
    return S.getHome(activeParentHomeId);
  }

  function renderParentTabs(active) {
    const tabs = [
      { id: 'p1', label: 'P1 대시보드' },
      { id: 'p2', label: 'P2 자녀·미션·친구' },
      { id: 'p3', label: 'P3 마켓 승인' },
      { id: 'p4', label: 'P4 주간 리뷰' },
      { id: 's1', label: 'S1 우리 집 설정' }
    ];
    return `<div class="parent-tabs">${tabs.map((t) => `<button type="button" class="parent-tab ${t.id === active ? 'active' : ''}" data-ptab="${t.id}">${t.label}</button>`).join('')}</div>`;
  }

  function bindParentTabs(container) {
    container.querySelectorAll('[data-ptab]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.ptab));
    });
  }

  // ---- P1: 우리 집 대시보드 (+ 부모 코인 보정 & 최근 코인 기록 10건) ----
  let p1SelectedKidId = null;

  function renderP1() {
    const home = requireParentHome();
    if (!home) return;
    applyKidTheme(null);

    const el = document.getElementById('screen-p1');
    const wk = S.ensureCurrentWeek(home.id);
    const kids = S.getHomeKids(home.id);
    const homeTotal = S.getHomeWeekTotal(home.id, wk.week_id);
    const homeGoal = Math.max(1, Number(wk.goal) || 15);
    const homePct = Math.min(100, Math.round((homeTotal / homeGoal) * 100));
    const hp = S.getHomePref(home.id);
    const pendingRewards = S.getState().reward.filter((r) => r.home_id === home.id && r.status === 'requested').length;
    const pendingReviews = S.getState().day_card.filter((c) => c.home_id === home.id && c.status === 'pending_review');
    const pendingReviewsHtml = pendingReviews.length === 0 ? '' : `
      <div class="panel" style="margin-bottom:14px;border:2px solid #F59E0B;background:#FFFBEB;overflow-x:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
          <h3 style="margin:0;font-size:1.02rem;color:#92400E;">🔔 부모 확인 대기 미션 (${pendingReviews.length}건)</h3>
          <span class="badge warn">실제 집중 시간 검토</span>
        </div>
        ${S.getHiddenKidIds(home.id).length ? `<p class="muted" style="margin:0 0 8px;font-size:0.78rem;color:#92400E;">※ 이 기기에서 숨긴 자녀의 확인 대기 미션도 승인 누락 방지 및 가족 집계 보존을 위해 함께 표시됩니다.</p>` : ''}
        ${pendingReviews.map((c) => {
          const ck = S.getKid(c.kid_id);
          const targetSec = Math.max(60, (Number(c.minutes) || 15) * 60);
          const elapsed = Number(c.elapsed_sec) || 0;
          const pct = Math.min(100, Math.round((elapsed / targetSec) * 100));
          const shortWarn = pct < 50;
          const grantPv = S.previewCardReviewGrant(c.id);
          const expectedCoin = grantPv ? grantPv.expected : c.coin_value;
          const approveLabel = expectedCoin > 0
            ? (grantPv && grantPv.cappedByLimit ? `✅ 확인 (+${expectedCoin}C·일부상한)` : `✅ 확인 (+${expectedCoin}C)`)
            : '✅ 완료 인정 (+0C·상한 도달)';
          return `
            <div class="mission-edit-item" style="background:#FFFFFF;border-radius:12px;padding:10px 12px;margin-bottom:8px;border:1px solid ${shortWarn ? '#FCA5A5' : '#FDE68A'};display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
              <div style="flex:1 1 170px;min-width:0;overflow-wrap:anywhere;word-break:break-word;">
                <div style="font-weight:800;font-size:0.92rem;">${ck ? `${esc(ck.avatar)} ${esc(ck.name)}` : '자녀'} · ${esc(c.title)}</div>
                <div class="muted" style="font-size:0.81rem;">
                  실제 집중 <strong style="color:${shortWarn ? 'var(--danger)' : 'var(--ok)'};">${esc(formatFocusDuration(elapsed))}</strong> / 목표 ${c.minutes}분 (${pct}%)
                  ${shortWarn ? ' · <strong style="color:var(--danger);">⚠️ 조기 완료</strong>' : ' · 정상 집중'}
                  ${grantPv && grantPv.cappedByLimit ? ` · <span>예상 지급 +${expectedCoin}C (원래 ${grantPv.requested}C, 주간/일일 상한 반영)</span>` : ''}
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;flex:0 1 auto;max-width:100%;">
                <button type="button" class="btn btn-ok btn-sm" style="flex:1 1 auto;white-space:nowrap;" data-rev-approve="${esc(c.id)}">${approveLabel}</button>
                <button type="button" class="btn btn-outline btn-sm" style="flex:1 1 auto;white-space:nowrap;" data-rev-reject="${esc(c.id)}">↩️ 다시</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    let detailBlock = '';
    if (kids.length === 1) {
      const k = kids[0];
      const bal = S.getCoinBalance(k.id);
      const weekPractice = S.getWeekMissionCount(k.id, wk.week_id);
      const activeDays = S.getActiveDaysInWeek(k.id, wk.week_id);
      const lvl = S.getKidLevel(k.id);
      detailBlock = `
        <div class="divider"></div>
        <div class="kpi-strip" style="margin-bottom:6px;grid-template-columns:repeat(4,1fr);">
          <div class="kpi-box"><div class="kpi-val tabular" style="color:var(--parent)">${bal}</div><div class="kpi-lbl">보유 코인</div></div>
          <div class="kpi-box"><div class="kpi-val tabular" style="color:var(--parent)">${weekPractice}건</div><div class="kpi-lbl">주간 실천</div></div>
          <div class="kpi-box"><div class="kpi-val tabular" style="color:var(--parent)">${activeDays}일</div><div class="kpi-lbl">0분 아닌 날</div></div>
          <div class="kpi-box"><div class="kpi-val tabular" style="color:var(--parent)">Lv.${lvl.level}</div><div class="kpi-lbl">${esc(lvl.name)}</div></div>
        </div>
        <p class="muted" style="font-size:0.76rem;margin:0;">※ 주간 실천 = 완료·확인대기 미션 + 최소선 인정일 합산 (보유 코인 원장과 별도 집계)</p>
      `;
    } else {
      const rows = kids.map((k) => {
        const bal = S.getCoinBalance(k.id);
        const weekPractice = S.getWeekMissionCount(k.id, wk.week_id);
        const activeDays = S.getActiveDaysInWeek(k.id, wk.week_id);
        const lvl = S.getKidLevel(k.id);
        return `
          <div class="sibling-row">
            <div><strong>${esc(k.avatar)} ${esc(k.name)}</strong> <span class="muted">· ${esc(k.grade)}</span></div>
            <div class="tabular" style="font-size:0.86rem;display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
              <span>보유 ${bal}코인</span><span>주간 실천 ${weekPractice}건</span><span>${activeDays}일</span><span class="badge">Lv.${lvl.level}</span>
            </div>
          </div>
        `;
      }).join('');
      detailBlock = `<div class="spacer"></div><details class="sibling-fold"><summary>우리 집 자녀별 현황 (비교 방지 · 부모만)</summary><div class="muted" style="font-size:0.76rem;margin:6px 0 4px;">※ 주간 실천 = 완료·확인대기 미션 + 최소선 인정일 합산 (보유 코인 원장과 별도)</div>${rows}</details>`;
    }

    // 최근 코인 원장 10건
    const recentCoins = S.getState().coin
      .filter((c) => c.home_id === home.id)
      .slice(-10)
      .reverse();

    const kindLabels = { block: '카드 완료', minimum: '최소선', bonus: '보너스', cancel: '취소 보정', spend: '마켓 사용' };
    const coinLogHtml = recentCoins.length === 0
      ? `<p class="muted" style="margin:0;">아직 기록된 코인이 없어요.</p>`
      : recentCoins.map((c) => {
          const k = S.getKid(c.kid_id);
          const sign = Number(c.delta) > 0 ? `+${c.delta}` : String(c.delta);
          return `
            <div class="mission-edit-item">
              <div>
                <div style="font-weight:700;font-size:0.9rem;">${k ? `${esc(k.avatar)} ${esc(k.name)}` : '자녀'} · ${esc(c.note || kindLabels[c.kind] || c.kind)}</div>
                <div class="muted">${esc(S.formatDateTimeShort(c.created_at))} · ${esc(kindLabels[c.kind] || c.kind)}</div>
              </div>
              <span class="badge ${Number(c.delta) > 0 ? 'ok' : 'warn'} tabular">${sign}</span>
            </div>
          `;
        }).join('');

    el.innerHTML = `
      ${renderParentTabs('p1')}
      ${pendingReviewsHtml}
      <div class="parent-grid parent-grid-2">
        <div class="panel">
          <div class="gauge-head">
            <span class="gauge-title">🏠 ${esc(home.name)} (${esc(S.getWeekRangeLabel(wk.week_id))})</span>
            <span class="gauge-num tabular" style="color:var(--parent)">주간 실천 ${homeTotal} / ${homeGoal}건</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${homePct}%;background:var(--parent);"></div></div>
          <p class="muted" style="margin:10px 0 0;">우리 집 보상: ${esc(wk.reward_text)}</p>
          ${kids.length === 1 ? detailBlock : ''}
        </div>

        <div class="panel" style="display:flex;flex-direction:column;justify-content:center;gap:10px;">
          <button type="button" class="btn btn-dark btn-full" id="btn-p1-review">토요일 리뷰 시작 (30분)</button>
          <div class="muted" style="font-size:0.76rem;line-height:1.4;margin-top:-4px;">주간 돌아보기·보상 정산·다음 주 목표를 함께 진행해요. 빠른 단계 조정(그대로/가볍게/올리기)은 아래 자녀별 카드에서 바로 예약할 수 있어요.</div>
          <button type="button" class="btn btn-outline btn-full" id="btn-p1-market">우리 집 마켓 승인 ${pendingRewards}건</button>
          <button type="button" class="btn btn-outline btn-full" id="btn-p1-p2">자녀 추가 · 미션 · 친구 관리</button>
          <div style="padding:9px 12px;border-radius:12px;background:#F8FAFC;border:1px solid #E2E8F0;">
            <div style="font-size:0.78rem;font-weight:800;color:#475569;margin-bottom:5px;">🤝 미션 완료 확인 방식</div>
            <select class="select" id="sel-confirm-mode" style="padding:7px 10px;font-size:0.83rem;">
              <option value="trust_hybrid" ${getConfirmMode(hp) === 'trust_hybrid' ? 'selected' : ''}>🤝 신뢰 우선 (70%↑ 즉시 완료 · 조기 완료만 확인)</option>
              <option value="always" ${getConfirmMode(hp) === 'always' ? 'selected' : ''}>🛡️ 항상 부모 확인 후 코인 지급</option>
              <option value="off" ${getConfirmMode(hp) === 'off' ? 'selected' : ''}>🌱 완전 자율 (즉시 완료 · 집중 시간만 기록)</option>
            </select>
          </div>
        </div>
      </div>
      ${kids.length > 1 ? detailBlock : ''}

      <div class="spacer"></div>
      <div class="panel" id="p1-progress-panel"></div>

      <div class="spacer"></div>
      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:1.05rem;">💌 아이 홈에 한 줄 칭찬 보내기</h3>
        <p class="muted" style="margin:0 0 10px;font-size:0.85rem;">응원 메시지를 보내면 아이 홈 화면 상단에 반짝이는 배너로 떠요</p>
        <div class="row-inline" style="margin-bottom:8px;">
          <select class="select" id="praise-kid" style="max-width:150px;">${kids.map((k) => `<option value="${esc(k.id)}">${esc(k.avatar)} ${esc(k.name)}</option>`).join('')}</select>
          <input class="input" id="praise-input" placeholder="예: 스스로 끝까지 집중해서 정말 멋져! 👍" />
          <button type="button" class="btn btn-primary btn-sm" id="btn-send-praise">보내기</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="btn btn-outline btn-sm praise-quick" data-msg="오늘 스스로 시작해서 정말 멋졌어! 👍">👍 스스로 멋졌어</button>
          <button type="button" class="btn btn-outline btn-sm praise-quick" data-msg="끝까지 집중한 네가 최고야! ✨">✨ 끝까지 집중 최고</button>
          <button type="button" class="btn btn-outline btn-sm praise-quick" data-msg="약속을 지켜줘서 고마워, 사랑해! 💛">💛 약속 지켜줘서 고마워</button>
        </div>
      </div>

      <div class="spacer"></div>
      <div class="parent-grid parent-grid-2">
        <div class="panel">
          <h3 style="margin:0 0 8px;font-size:1.05rem;">부모 코인 보정 (기록 유지)</h3>
          <p class="muted" style="margin:0 0 12px;">실수로 누른 코인은 지우지 않고 취소 행(-1)을 추가해요</p>
          <div class="row-inline">
            <div class="field">
              <label>대상 자녀</label>
              <select class="select" id="adj-kid">${kids.map((k) => `<option value="${esc(k.id)}">${esc(k.avatar)} ${esc(k.name)}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label>사유 메모</label>
              <input class="input" id="adj-note" placeholder="예: 실수 취소 / 스스로 정리" />
            </div>
          </div>
          <div class="row-inline">
            <button type="button" class="btn btn-ok" id="btn-adj-bonus">+1 보너스</button>
            <button type="button" class="btn btn-warn" id="btn-adj-cancel">-1 취소 행</button>
          </div>
        </div>

        <div class="panel">
          <h3 style="margin:0 0 10px;font-size:1.05rem;">📊 주간 보호자 리포트 (예외 중심)</h3>
          <p class="muted" style="margin:0 0 10px;font-size:0.8rem;">매주 5분 이내 점검용 요약입니다. 반복 승인 없이 예외 사항만 확인하세요.</p>
          ${kids.map((k) => {
            const rep = S.getWeeklyParentReport(home.id, k.id);
            if (!rep) return '';
            return `
              <div class="s90-preset-row" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <div style="min-width:0;">
                    <div style="font-weight:800;font-size:0.88rem;">${esc(k.avatar)} ${esc(k.name)} · 활동 ${rep.activeDays}/${rep.goalDays}일 · 필수 목표 달성 ${rep.requiredGoalDays || 0}일/${rep.goalDays}일 · 이번 주 +${rep.weekCoins}C</div>
                    <div class="muted" style="font-size:0.78rem;">${rep.isProvisional ? `⏳ 진행 중 잠정(남은 예정일 ${rep.remainingScheduledDays}일) · ` : ''}${rep.pendingCount > 0 ? `확인 대기 ${rep.pendingCount}건 있음` : '예외 승인 없음'} · 추천 조정: <strong>${esc(rep.recommendationLabel || rep.recommendation)}</strong>${rep.pendingAdjustment ? ` · 🗓️ 다음 주(${esc(rep.pendingAdjustment.effectiveWeekStart)}) '${esc(rep.pendingAdjustment.choice)}' 예약됨` : ''}</div>
                  </div>
                  <span class="badge ${rep.hasException ? 'warn' : 'ok'}">${esc(rep.recommendationLabel || rep.recommendation)}</span>
                </div>
                <div class="muted" style="font-size:0.76rem;margin-bottom:6px;">
                  빠른 다음 주 단계 조정 · 대상: <strong>${esc(k.name)}</strong> · 적용 시점: <strong>다음 주 월요일</strong> (이번 주 진행 유지)
                  ${rep.pendingAdjustment ? ` · <strong style="color:#1D4ED8;">예약됨: ${esc(rep.pendingAdjustment.choice || '')} (${esc(rep.pendingAdjustment.effectiveWeekStart || '다음 주')})</strong>` : ''}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${rep.options.map((opt) => `<button type="button" class="btn ${opt === rep.recommendation ? 'btn-primary' : 'btn-outline'} btn-sm" data-weekly-adj-kid="${esc(k.id)}" data-weekly-adj-choice="${esc(opt)}">${esc(opt)}</button>`).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="panel">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">최근 코인 기록 (10건)</h3>
          ${coinLogHtml}
        </div>
      </div>
    `;

    bindParentTabs(el);
    document.getElementById('sel-confirm-mode').addEventListener('change', (e) => {
      const m = e.target.value;
      S.updateHomePref(home.id, { confirmMode: m, requireParentConfirm: m !== 'off' });
      const msg = m === 'trust_hybrid'
        ? '신뢰 우선 모드: 70% 이상 집중하면 즉시 완료돼요!'
        : (m === 'always' ? '항상 부모 확인 모드로 변경했어요' : '완전 자율 모드로 변경했어요');
      showToast(msg);
    });
    el.querySelectorAll('[data-rev-approve]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = S.approveCardReview(b.dataset.revApprove);
        if (res) {
          const d = res.coin ? Number(res.coin.delta) : (Number(res.granted) || 0);
          showToast(d > 0 ? `미션 완료를 확인하고 +${d}코인을 지급했어요! 🎉` : '미션 완료와 도장을 기록했어요 (일일/주간 코인 상한 도달: +0C)');
        }
        renderP1();
      });
    });
    el.querySelectorAll('[data-weekly-adj-choice]').forEach((b) => {
      b.addEventListener('click', () => {
        const kId = b.getAttribute('data-weekly-adj-kid');
        const choice = b.getAttribute('data-weekly-adj-choice');
        const pv = S.previewWeeklyAdjustment(home.id, kId, choice);
        if (!pv.ok) return showToast(pv.error || '조정 미리보기에 실패했어요');
        openModal(`
          <div>
            <h2 style="margin:0 0 8px;font-size:1.15rem;">📊 다음 주 계획 조정 예약 (${esc(pv.kidName)})</h2>
            <p style="margin:0 0 12px;font-size:0.9rem;">선택: <strong>${esc(pv.choice)}</strong> · 적용 시작: <strong>${esc(pv.effectiveWeekStart || '다음 주 월요일')}</strong> (이번 주 진행은 변경되지 않음)</p>
            ${pv.beforeWorkload && pv.afterWorkload ? `
            <div style="margin-bottom:10px;padding:8px 10px;border-radius:10px;background:#EFF6FF;border:1px solid #BFDBFE;font-size:0.8rem;color:#1E3A8A;">
              <div><strong>조정 전:</strong> 주 ${pv.beforeWorkload.goalDays}/${pv.beforeWorkload.scheduledDays}일 · 미션 ${pv.beforeWorkload.activeMissions}개 · 일 ${pv.beforeWorkload.dailyCoins}C / 주 최대 ${pv.beforeWorkload.weeklyCoins}C</div>
              <div><strong>조정 후:</strong> 주 ${pv.afterWorkload.goalDays}/${pv.afterWorkload.scheduledDays}일 · 미션 ${pv.afterWorkload.activeMissions}개 · 일 ${pv.afterWorkload.dailyCoins}C / 주 최대 ${pv.afterWorkload.weeklyCoins}C</div>
            </div>` : ''}
            <div class="s90-notice" style="background:#F8FAFC;border-color:#CBD5E1;color:#334155;">${esc(pv.summary)}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;">
              <button type="button" class="btn btn-outline" id="wk-adj-cancel">취소</button>
              <button type="button" class="btn btn-primary" id="wk-adj-confirm">다음 주부터 예약</button>
            </div>
          </div>
        `);
        document.getElementById('wk-adj-cancel').addEventListener('click', closeModal);
        document.getElementById('wk-adj-confirm').addEventListener('click', () => {
          const res = S.applyWeeklyAdjustment(home.id, kId, choice);
          closeModal();
          if (res.ok) {
            showToast(`🗓️ ${res.kidName} 다음 주(${res.effectiveWeekStart}) 계획을 '${res.choice}'(주 ${res.nextGoal}일)로 예약했어요!`);
            renderP1();
          } else {
            showToast(res.error || '적용에 실패했어요');
          }
        });
      });
    });
    el.querySelectorAll('[data-rev-reject]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!S.rejectCardReview(b.dataset.revReject)) return showToast('저장하지 못했어요. 카드 상태를 다시 확인해 주세요.');
        showToast('아이가 다시 도전할 수 있게 돌려놓았어요');
        renderP1();
      });
    });
    el.querySelectorAll('.praise-quick').forEach((b) => {
      b.addEventListener('click', () => {
        const inp = document.getElementById('praise-input');
        if (inp) inp.value = b.dataset.msg || '';
      });
    });
    document.getElementById('btn-send-praise').addEventListener('click', () => {
      const targetId = document.getElementById('praise-kid').value;
      const msg = document.getElementById('praise-input').value.trim();
      if (!msg) return showToast('칭찬 한마디를 입력해 주세요');
      S.setKidPraise(targetId, msg);
      document.getElementById('praise-input').value = '';
      showToast('아이 홈 화면에 응원 배너를 보냈어요! 💌');
    });
    document.getElementById('btn-p1-review').addEventListener('click', () => navigate('p4'));
    document.getElementById('btn-p1-market').addEventListener('click', () => navigate('p3'));
    document.getElementById('btn-p1-p2').addEventListener('click', () => navigate('p2'));

    document.getElementById('btn-adj-bonus').addEventListener('click', () => {
      const targetKid = document.getElementById('adj-kid').value;
      const note = document.getElementById('adj-note').value.trim();
      S.appendParentCoin(home.id, targetKid, 'bonus', 1, note || '부모 보너스');
      showToast('+1 보너스 코인을 기록했어요');
      renderP1();
    });

    document.getElementById('btn-adj-cancel').addEventListener('click', () => {
      const targetKid = document.getElementById('adj-kid').value;
      const note = document.getElementById('adj-note').value.trim();
      if (S.getCoinBalance(targetKid) <= 0) { showToast('현재 코인이 0이라 더 차감할 수 없어요'); return; }
      S.appendParentCoin(home.id, targetKid, 'cancel', -1, note || '실수 취소 보정');
      showToast('-1 취소 행을 추가했어요');
      renderP1();
    });

    // ---- 자녀 진행상황 수정 · 초기화 패널 ----
    const progHost = document.getElementById('p1-progress-panel');
    if (progHost && kids.length > 0) {
      if (!p1SelectedKidId || !kids.some((k) => k.id === p1SelectedKidId)) {
        p1SelectedKidId = kids[0].id;
      }
      const targetKid = kids.find((k) => k.id === p1SelectedKidId) || kids[0];
      const todayCards = S.ensureTodayCards(targetKid.id);
      const minDone = S.getTodayMinimumDone(targetKid.id);
      const curBal = S.getCoinBalance(targetKid.id);
      const statusMeta = {
        planned: { label: '예정', cls: '' },
        ready: { label: '예정', cls: '' },
        running: { label: '진행 중', cls: 'warn' },
        in_progress: { label: '진행 중', cls: 'warn' },
        pending_review: { label: '확인 대기', cls: 'warn' },
        skipped: { label: '건너뜀', cls: '' },
        done: { label: '완료', cls: 'ok' }
      };

      const cardsHtml = todayCards.length === 0
        ? `<p class="muted" style="margin:8px 0;">오늘 배정된 미션 카드가 없어요.</p>`
        : todayCards.map((c) => {
            const st = statusMeta[c.status] || statusMeta.planned;
            const mins = Math.floor((Number(c.elapsed_sec) || 0) / 60);
            const actionBtns = c.status === 'done'
              ? `<button type="button" class="btn btn-sm btn-outline" data-card-reset="${esc(c.id)}">되돌리기</button>`
              : (c.status === 'running' || c.status === 'in_progress')
                ? `<button type="button" class="btn btn-sm btn-ok" data-card-done="${esc(c.id)}">완료 처리</button>
                   <button type="button" class="btn btn-sm btn-outline" data-card-reset="${esc(c.id)}">초기화</button>`
                : `<button type="button" class="btn btn-sm btn-ok" data-card-done="${esc(c.id)}">완료 처리</button>`;
            return `
              <div class="mission-edit-item" style="gap:10px;flex-wrap:wrap;">
                <div style="flex:1;min-width:140px;">
                  <div style="font-weight:700;font-size:0.92rem;">${esc(c.title)}</div>
                  <div class="muted" style="font-size:0.8rem;">목표 ${esc(c.minutes)}분 · 코인 +${esc(c.coin_value || 1)}${mins > 0 ? ` · 누적 ${mins}분` : ''}</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="badge ${st.cls}">${st.label}</span>
                  ${actionBtns}
                </div>
              </div>
            `;
          }).join('');

      progHost.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <h3 style="margin:0;font-size:1.05rem;">자녀 진행상황 수정 · 초기화</h3>
            <p class="muted" style="margin:4px 0 0;font-size:0.84rem;">오늘 미션 완료/되돌리기, 보유 코인 직접 수정, 진행 초기화를 할 수 있어요</p>
          </div>
          ${kids.length > 1 ? `
            <select class="select" id="p1-prog-kid" style="width:auto;min-width:130px;">
              ${kids.map((k) => `<option value="${esc(k.id)}" ${k.id === targetKid.id ? 'selected' : ''}>${esc(k.avatar)} ${esc(k.name)}</option>`).join('')}
            </select>
          ` : `<span class="badge">${esc(targetKid.avatar)} ${esc(targetKid.name)}</span>`}
        </div>

        <div style="margin-bottom:12px;">
          <div style="font-weight:700;font-size:0.88rem;margin-bottom:6px;">오늘의 미션 카드 (완료 ${todayCards.filter((c) => c.status === 'done').length} · 확인대기 ${todayCards.filter((c) => c.status === 'pending_review').length} / 총 ${todayCards.length}건)</div>
          ${cardsHtml}
          <div class="mission-edit-item" style="margin-top:6px;">
            <div>
              <div style="font-weight:700;font-size:0.9rem;">최소선 (${esc(targetKid.min_minutes || 10)}분)</div>
              <div class="muted" style="font-size:0.8rem;">오늘 최소선 달성 여부</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="badge ${minDone ? 'ok' : ''}">${minDone ? '완료' : '미완료'}</span>
              ${minDone
                ? `<button type="button" class="btn btn-sm btn-outline" id="btn-p1-cancel-min">취소</button>`
                : `<button type="button" class="btn btn-sm btn-ok" id="btn-p1-done-min">완료 처리</button>`}
            </div>
          </div>
        </div>

        <div class="divider"></div>
        <div class="row-inline" style="align-items:flex-end;margin-bottom:12px;">
          <div class="field" style="margin-bottom:0;">
            <label>보유 코인 직접 설정 (현재 ${curBal}코인)</label>
            <input type="number" min="0" class="input" id="p1-set-coin-val" value="${curBal}" />
          </div>
          <button type="button" class="btn btn-dark" id="btn-p1-set-coin" style="white-space:nowrap;">코인 적용</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-warn btn-sm" id="btn-p1-reset-today">오늘 진행 초기화</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-p1-reset-all" style="color:#DC2626;border-color:#FCA5A5;">전체 진행 초기화</button>
          <label style="display:inline-flex;align-items:center;gap:5px;font-size:0.8rem;color:var(--muted);cursor:pointer;margin-left:auto;">
            <input type="checkbox" id="chk-p1-reset-avatar" />
            <span>전체 초기화 시 아바타 꾸미기도 초기화</span>
          </label>
        </div>
      `;

      const selKid = document.getElementById('p1-prog-kid');
      if (selKid) {
        selKid.addEventListener('change', () => {
          p1SelectedKidId = selKid.value;
          renderP1();
        });
      }

      progHost.querySelectorAll('[data-card-done]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = S.setCardStatusByParent(btn.getAttribute('data-card-done'), 'done', true);
          showToast(res ? '미션을 완료로 변경했어요' : '저장에 실패해 완료 처리하지 못했어요');
          renderP1();
        });
      });

      progHost.querySelectorAll('[data-card-reset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = S.setCardStatusByParent(btn.getAttribute('data-card-reset'), 'ready', true);
          showToast(res ? '미션을 대기 상태로 되돌렸어요' : '저장에 실패해 되돌리지 못했어요');
          renderP1();
        });
      });

      const btnCancelMin = document.getElementById('btn-p1-cancel-min');
      if (btnCancelMin) {
        btnCancelMin.addEventListener('click', () => {
          S.cancelTodayMinimum(targetKid.id);
          showToast('오늘 최소선 완료를 취소했어요');
          renderP1();
        });
      }

      const btnDoneMin = document.getElementById('btn-p1-done-min');
      if (btnDoneMin) {
        btnDoneMin.addEventListener('click', () => {
          S.completeMinimum(targetKid.id);
          showToast('오늘 최소선을 완료 처리했어요');
          renderP1();
        });
      }

      document.getElementById('btn-p1-set-coin').addEventListener('click', () => {
        const val = Number(document.getElementById('p1-set-coin-val').value);
        if (!Number.isFinite(val) || val < 0) {
          showToast('0 이상의 숫자를 입력해 주세요');
          return;
        }
        const res = S.setKidCoinBalance(targetKid.id, val);
        if (res && res.changed) showToast(`${targetKid.name} 코인을 ${res.balance}개로 맞췄어요`);
        else showToast('현재 코인과 같아요');
        renderP1();
      });

      document.getElementById('btn-p1-reset-today').addEventListener('click', () => {
        if (!confirm(`${targetKid.name}의 오늘 미션 진행과 오늘 적립 코인을 모두 초기화할까요?`)) return;
        S.resetKidTodayProgress(targetKid.id, { resetCoins: true });
        showToast(`${targetKid.name}의 오늘 진행상황을 초기화했어요`);
        renderP1();
      });

      document.getElementById('btn-p1-reset-all').addEventListener('click', () => {
        const resetAvatar = !!document.getElementById('chk-p1-reset-avatar').checked;
        const msg = `${targetKid.name}의 모든 미션 기록·코인 기록·마켓 신청을 초기화할까요?`
          + (resetAvatar ? '\n(아바타 꾸미기 기록도 함께 초기화됩니다)' : '')
          + '\n\n※ 자녀 프로필과 미션 목록 설정은 그대로 유지됩니다.';
        if (!confirm(msg)) return;
        S.resetKidAllProgress(targetKid.id, { resetAvatar });
        showToast(`${targetKid.name}의 전체 진행상황을 초기화했어요`);
        renderP1();
      });
    }
  }

  // ---- 요일 체크박스 UI 헬퍼 ----
  function renderDayCheckboxes(daysStr, prefix) {
    const activeSet = new Set(String(daysStr || 'mon,tue,wed,thu,fri,sat').split(',').map((s) => s.trim()));
    return `
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${DAY_LIST.map((d) => `
          <label style="display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border:1.5px solid var(--line);border-radius:10px;background:var(--bg);font-size:0.84rem;cursor:pointer;">
            <input type="checkbox" class="${prefix}-day" value="${d.key}" ${activeSet.has(d.key) ? 'checked' : ''} />
            <span>${d.label}</span>
          </label>
        `).join('')}
      </div>
    `;
  }

  function collectCheckedDays(rootEl, prefix) {
    const checked = Array.from(rootEl.querySelectorAll(`.${prefix}-day:checked`)).map((el) => el.value);
    return checked.length ? checked.join(',') : 'mon,tue,wed,thu,fri,sat';
  }

  // ---- P2: 자녀·미션(수정/삭제/요일)·최소선 수정·동기부여 인물 ----
  function renderP2() {
    const home = requireParentHome();
    if (!home) return;
    applyKidTheme(null);
    const el = document.getElementById('screen-p2');
    const st = S.getState();
    const wk = S.ensureCurrentWeek(home.id);
    const kids = S.getVisibleHomeKids(home.id);
    let kid = kids.find((k) => k.id === p2KidId) || kids[0];
    if (!kid) return;
    p2KidId = kid.id;

    const kidTabs = kids.map((k) => `
      <button type="button" class="btn btn-sm ${k.id === kid.id ? 'btn-dark' : 'btn-outline'}" data-p2-kid="${esc(k.id)}">${esc(k.avatar)} ${esc(k.name)}</button>
    `).join('');

    const missions = st.mission
      .filter((m) => m.home_id === home.id && m.kid_id === kid.id && !m.deleted)
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));

    const missionHtml = missions.map((m) => `
      <div class="mission-edit-item ${m.active ? '' : 'inactive'}">
        <div style="min-width:0;">
          <div style="font-weight:800;">${esc(m.title)}</div>
          <div class="muted">${m.minutes}분 · 코인 ${m.coin} · ${esc(formatDaysKorean(m.days))}</div>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;max-width:100%;">
          <button type="button" class="btn btn-outline btn-sm" data-edit-m="${esc(m.id)}">수정</button>
          <button type="button" class="btn btn-outline btn-sm" data-toggle-m="${esc(m.id)}">${m.active ? '끄기' : '켜기'}</button>
          <button type="button" class="btn btn-outline btn-sm" data-del-m="${esc(m.id)}" style="color:var(--danger);">삭제</button>
        </div>
      </div>
    `).join('');

    const myBuddies = (st.buddy || []).filter((b) => b.home_id === home.id);
    const buddyHtml = myBuddies.length === 0
      ? `<p class="muted" style="margin:0 0 12px;">아직 추가된 친구가 없어요. 이름을 넣으면 ${esc(home.name)} 자녀 화면에만 떠요.</p>`
      : myBuddies.map((b) => {
          const targetName = b.kid_id === 'all' ? `${home.name} 모두` : ((S.getKid(b.kid_id) || {}).name || '자녀');
          return `
            <div class="mission-edit-item ${b.active ? '' : 'inactive'}">
              <div>
                <div style="font-weight:800;">${esc(b.avatar || '🌟')} ${esc(b.name)} <span class="badge">${esc(b.role || '친구')}</span></div>
                <div class="muted">대상: ${esc(targetName)}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" data-toggle-b="${esc(b.id)}">${b.active ? '숨김' : '보임'}</button>
                <button type="button" class="btn btn-outline btn-sm" data-del-b="${esc(b.id)}">삭제</button>
              </div>
            </div>
          `;
        }).join('');

    el.innerHTML = `
      ${renderParentTabs('p2')}
      <div class="parent-grid parent-grid-2">
        <div class="panel">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">${kidTabs}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-soft btn-sm" id="btn-add-kid">+ 자녀 추가</button>${S.getHiddenKidIds(home.id).length ? `<button type="button" class="btn btn-outline btn-sm" id="btn-restore-kids">숨긴 자녀 다시 표시 (${S.getHiddenKidIds(home.id).length})</button>` : ""}</div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <span class="muted">${esc(kid.grade)} · 최소선 <strong>${kid.min_minutes}분</strong> (${esc(kid.min_label)})</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-outline btn-sm" id="btn-edit-kid">자녀·최소선 수정</button>
              ${kids.length > 1 ? `<button type="button" class="btn btn-outline btn-sm" id="btn-del-kid" style="color:var(--danger);border-color:#FECACA;">${S.canSync(home.id) ? "숨기기" : "삭제"}</button>` : ''}
            </div>
          </div>

          ${missionHtml || '<p class="muted">등록된 미션이 없어요. 아래에서 추가해 주세요.</p>'}
          <div class="divider"></div>
          <h3 style="margin:0 0 10px;font-size:1rem;">${esc(kid.name)} 새 미션 추가</h3>
          <div class="field"><label>미션 제목</label><input class="input" id="m-new-title" placeholder="예: 수학 5문제" /></div>
          <div class="field"><label>한 줄 설명</label><input class="input" id="m-new-detail" placeholder="예: 문제집 1세트" /></div>
          <div class="row-inline">
            <div class="field"><label>시간(분)</label><input class="input" id="m-new-min" type="number" min="5" max="120" value="15" /></div>
            <div class="field"><label>코인</label><input class="input" id="m-new-coin" type="number" min="1" max="5" value="1" /></div>
          </div>
          <div class="field"><label>요일 (학원 있는 날은 뺄 수 있어요)</label>${renderDayCheckboxes('mon,tue,wed,thu,fri,sat', 'mnew')}</div>
          <button type="button" class="btn btn-dark btn-full" id="btn-add-mission">미션 추가</button>
        </div>

        <div class="panel">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">${esc(home.name)} 이번 주 목표</h3>
          <div class="field"><label>주간 목표(주간 실천 건수 · 완료·확인대기·최소선 합산)</label><input class="input" id="wk-goal" type="number" min="5" max="200" value="${wk.goal}" /></div>
          <div class="field"><label>우리 집 주간 보상</label><input class="input" id="wk-reward" value="${esc(wk.reward_text)}" /></div>
          <div class="field"><label>자녀별 주간 마켓 신청 상한</label><input class="input" id="wk-cap" type="number" min="1" max="10" value="${wk.weekly_reward_cap || 2}" /></div>
          <button type="button" class="btn btn-primary btn-full" id="btn-save-week">이번 주 목표 저장</button>

          <div class="divider"></div>
          <h3 style="margin:0 0 6px;font-size:1.05rem;">동기부여 인물 (${esc(home.name)} 전용)</h3>
          <p class="muted" style="margin:0 0 12px;">"친구 ○○도 이만큼 했네"처럼 자녀 화면에 함께 보여줄 인물이에요</p>
          ${buddyHtml}
          <div class="row-inline">
            <div class="field"><label>이름</label><input class="input" id="b-new-name" placeholder="예: 지우" /></div>
            <div class="field">
              <label>호칭</label>
              <select class="select" id="b-new-role">
                <option value="친구">친구</option><option value="언니">언니</option>
                <option value="오빠">오빠</option><option value="형">형</option><option value="선배">선배</option>
              </select>
            </div>
          </div>
          <div class="row-inline">
            <div class="field">
              <label>보여줄 자녀</label>
              <select class="select" id="b-new-kid">
                <option value="all">${esc(home.name)} 모두</option>
                ${kids.map((k) => `<option value="${esc(k.id)}" ${k.id === kid.id ? 'selected' : ''}>${esc(k.name)}에게만</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>아바타</label>
              <select class="select" id="b-new-avatar">
                <option value="🐰">🐰 토끼</option><option value="🐻">🐻 곰</option><option value="🐧">🐧 펭귄</option>
                <option value="🐶">🐶 강아지</option><option value="🐱">🐱 고양이</option><option value="🐼">🐼 판다</option><option value="🌟">🌟 별</option>
              </select>
            </div>
          </div>
          <button type="button" class="btn btn-dark btn-full" id="btn-add-buddy">동기부여 인물 추가</button>
        </div>
      </div>
    `;

    bindParentTabs(el);

    el.querySelectorAll('[data-p2-kid]').forEach((b) => {
      b.addEventListener('click', () => { p2KidId = b.dataset.p2Kid; renderP2(); });
    });

    document.getElementById('btn-add-kid').addEventListener('click', () => openAddKidModal(home));
    const restoreKids = document.getElementById('btn-restore-kids');
    if (restoreKids) restoreKids.addEventListener('click', () => { if (S.restoreHiddenKids(home.id)) { showToast('숨긴 자녀를 다시 표시했어요'); renderP2(); } else showToast('복원 설정을 저장하지 못했어요'); });
    document.getElementById('btn-edit-kid').addEventListener('click', () => openEditKidModal(home, kid));

    const delKidBtn = document.getElementById('btn-del-kid');
    if (delKidBtn) {
      delKidBtn.addEventListener('click', () => {
        openModal(`
          <div class="modal-emoji">⚠️</div>
          <h2 style="margin:0 0 8px;">${esc(kid.name)} 프로필을 ${S.canSync(home.id) ? "숨길까요?" : "삭제할까요?"}</h2>
          <p class="muted" style="margin:0 0 20px;line-height:1.5;">${S.canSync(home.id) ? `${esc(kid.name)} 프로필을 <strong>이 기기의 프로필 선택과 미션 설정 목록에서만 숨겨요.</strong> 이 기기와 구글 시트의 학습 기록·코인·가족 집계·승인 대기는 보존돼요. 미션 설정에서 다시 표시할 수 있어요.` : `${esc(kid.name)}의 미션과 코인 기록이 이 기기에서 삭제돼요.`}</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" class="btn btn-outline" id="dk-cancel">취소</button>
            <button type="button" class="btn btn-dark" style="background:var(--danger);" id="dk-confirm">${S.canSync(home.id) ? "숨기기" : "삭제"}</button>
          </div>
        `);
        document.getElementById('dk-cancel').addEventListener('click', closeModal);
        document.getElementById('dk-confirm').addEventListener('click', () => {
          const res = S.deleteKidFromHome(home.id, kid.id);
          closeModal();
          if (res.ok) { p2KidId = (S.getVisibleHomeKids(home.id)[0] || {}).id || null; showToast(`${kid.name} 프로필을 ${res.hidden ? "숨겼어요" : "삭제했어요"}`); renderP2(); }
          else showToast(res.reason || '삭제할 수 없어요');
        });
      });
    }

    el.querySelectorAll('[data-edit-m]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = st.mission.find((x) => x.id === b.dataset.editM && x.home_id === home.id);
        if (m) openEditMissionModal(home, m);
      });
    });

    el.querySelectorAll('[data-toggle-m]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = st.mission.find((x) => x.id === b.dataset.toggleM && x.home_id === home.id);
        if (!m) return;
        m.active = !m.active; m.paused_by_weekly_adj = false; m.paused_by_weekly_adj_id = ''; m.updated_at = new Date().toISOString();
        S.save([{ table: 'mission', row: m }], home.id);
        renderP2();
      });
    });

    el.querySelectorAll('[data-del-m]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = st.mission.find((x) => x.id === b.dataset.delM && x.home_id === home.id && !x.deleted);
        if (!m) return;
        openModal(`
          <div style="text-align:left;">
            <h2 style="margin:0 0 8px;font-size:1.15rem;">🗑️ '${esc(m.title)}' 미션 삭제</h2>
            <p class="muted" style="margin:0 0 14px;font-size:0.86rem;line-height:1.5;">
              오늘 아직 시작하지 않은 <strong>대기 카드만 제거</strong>되며, 이미 진행 중이거나 확인 대기·완료된 학습 기록은 안전하게 보존됩니다.<br/>
              구글 시트 동기화 시에도 삭제 상태가 유지됩니다.
            </p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button type="button" class="btn btn-outline" id="del-m-cancel">취소</button>
              <button type="button" class="btn btn-primary" id="del-m-confirm" style="background:var(--danger);border-color:var(--danger);">삭제하기</button>
            </div>
          </div>
        `);
        document.getElementById('del-m-cancel').addEventListener('click', closeModal);
        document.getElementById('del-m-confirm').addEventListener('click', () => {
          closeModal();
          const ok = S.deleteMission(m.id, home.id);
          if (ok) showToast('미션을 삭제했어요 (진행·완료 기록은 보존됩니다)');
          renderP2();
        });
      });
    });

    document.getElementById('btn-add-mission').addEventListener('click', () => {
      const title = document.getElementById('m-new-title').value.trim();
      const detail = document.getElementById('m-new-detail').value.trim();
      const minutes = Number(document.getElementById('m-new-min').value) || 15;
      const coin = Number(document.getElementById('m-new-coin').value) || 1;
      const days = collectCheckedDays(el, 'mnew');
      if (!title) return showToast('미션 제목을 입력해 주세요');
      const newRow = {
        id: S.uid('m'), home_id: home.id, kid_id: kid.id,
        title, detail, minutes, coin, days,
        sort: missions.length + 1, active: true, updated_at: new Date().toISOString()
      };
      st.mission.push(newRow);
      S.save([{ table: 'mission', row: newRow }], home.id);
      showToast('새 미션이 추가됐어요');
      renderP2();
    });

    document.getElementById('btn-save-week').addEventListener('click', () => {
      wk.goal = Number(document.getElementById('wk-goal').value) || 15;
      wk.reward_text = document.getElementById('wk-reward').value.trim() || '우리 집 보상';
      wk.weekly_reward_cap = Number(document.getElementById('wk-cap').value) || 2;
      wk.updated_at = new Date().toISOString();
      S.save([{ table: 'week', row: wk }], home.id);
      showToast(`${home.name} 이번 주 목표를 저장했어요`);
    });

    el.querySelectorAll('[data-toggle-b]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = st.buddy.find((x) => x.id === btn.dataset.toggleB && x.home_id === home.id);
        if (!target) return;
        target.active = !target.active; target.updated_at = new Date().toISOString();
        S.save([{ table: 'buddy', row: target }], home.id);
        renderP2();
      });
    });

    el.querySelectorAll('[data-del-b]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = st.buddy.findIndex((x) => x.id === btn.dataset.delB && x.home_id === home.id);
        if (idx < 0) return;
        st.buddy.splice(idx, 1);
        S.save([], home.id);
        showToast('동기부여 인물을 삭제했어요');
        renderP2();
      });
    });

    document.getElementById('btn-add-buddy').addEventListener('click', () => {
      const name = document.getElementById('b-new-name').value.trim();
      const role = document.getElementById('b-new-role').value;
      const targetKidId = document.getElementById('b-new-kid').value;
      const avatar = document.getElementById('b-new-avatar').value;
      if (!name) return showToast('인물 이름을 입력해 주세요');
      const row = { id: S.uid('b'), home_id: home.id, kid_id: targetKidId, name, role, avatar, active: true, updated_at: new Date().toISOString() };
      st.buddy.push(row);
      S.save([{ table: 'buddy', row }], home.id);
      showToast(`${home.name} 캠프파이어에 ${role} ${name}을(를) 추가했어요`);
      renderP2();
    });
  }

  // ---- 미션 수정 모달 ----
  function openEditMissionModal(home, m) {
    openModal(`
      <div style="text-align:left;" id="edit-m-form">
        <h2 style="margin:0 0 12px;font-size:1.25rem;">✏️ 미션 수정</h2>
        <div class="field"><label>미션 제목</label><input class="input" id="em-title" value="${esc(m.title)}" /></div>
        <div class="field"><label>한 줄 설명</label><input class="input" id="em-detail" value="${esc(m.detail || '')}" /></div>
        <div class="row-inline">
          <div class="field"><label>시간(분)</label><input class="input" id="em-min" type="number" min="5" max="120" value="${m.minutes}" /></div>
          <div class="field"><label>코인</label><input class="input" id="em-coin" type="number" min="1" max="5" value="${m.coin}" /></div>
        </div>
        <div class="field"><label>요일</label>${renderDayCheckboxes(m.days, 'emday')}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
          <button type="button" class="btn btn-outline" id="em-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="em-save">저장</button>
        </div>
      </div>
    `);
    document.getElementById('em-cancel').addEventListener('click', closeModal);
    document.getElementById('em-save').addEventListener('click', () => {
      const title = document.getElementById('em-title').value.trim();
      if (!title) return showToast('미션 제목을 입력해 주세요');
      m.title = title;
      m.detail = document.getElementById('em-detail').value.trim();
      m.minutes = Number(document.getElementById('em-min').value) || 15;
      m.coin = Number(document.getElementById('em-coin').value) || 1;
      m.days = collectCheckedDays(document.getElementById('edit-m-form'), 'emday');
      m.updated_at = new Date().toISOString();
      S.save([{ table: 'mission', row: m }], home.id);
      closeModal();
      showToast('미션을 수정했어요');
      renderP2();
    });
  }

  // ---- 자녀·최소선·레벨 설정 수정 모달 ----
  function openEditKidModal(home, kid) {
    const lvls = Array.isArray(kid.level_names) ? kid.level_names : ['씨앗', '성장', '마스터'];
    openModal(`
      <div style="text-align:left;">
        <h2 style="margin:0 0 12px;font-size:1.25rem;">⚙️ ${esc(kid.name)} 설정 수정</h2>
        <div class="row-inline">
          <div class="field"><label>이름</label><input class="input" id="ek-name" value="${esc(kid.name)}" /></div>
          <div class="field"><label>학년</label><input class="input" id="ek-grade" value="${esc(kid.grade)}" /></div>
        </div>
        <div class="row-inline">
          <div class="field"><label>하루 목표 블록 수</label><input class="input" id="ek-blocks" type="number" min="1" max="10" value="${kid.blocks_per_day}" /></div>
          <div class="field"><label>최소선 시간(분)</label><input class="input" id="ek-min" type="number" min="5" max="60" value="${kid.min_minutes}" /></div>
        </div>
        <div class="field"><label>최소선 안내 문구</label><input class="input" id="ek-min-label" value="${esc(kid.min_label || '')}" /></div>
        <div class="field"><label>레벨 이름 3개 (쉼표로 구분)</label><input class="input" id="ek-levels" value="${esc(lvls.join(', '))}" /></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
          <button type="button" class="btn btn-outline" id="ek-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="ek-save">저장</button>
        </div>
      </div>
    `);
    document.getElementById('ek-cancel').addEventListener('click', closeModal);
    document.getElementById('ek-save').addEventListener('click', () => {
      const name = document.getElementById('ek-name').value.trim();
      if (!name) return showToast('이름을 입력해 주세요');
      kid.name = name;
      kid.grade = document.getElementById('ek-grade').value.trim() || kid.grade;
      kid.blocks_per_day = Number(document.getElementById('ek-blocks').value) || 3;
      kid.min_minutes = Number(document.getElementById('ek-min').value) || 10;
      kid.min_label = document.getElementById('ek-min-label').value.trim();
      const parsedLvls = document.getElementById('ek-levels').value.split(',').map((s) => s.trim()).filter(Boolean);
      if (parsedLvls.length >= 3) kid.level_names = parsedLvls.slice(0, 3);
      kid.updated_at = new Date().toISOString();
      S.save([{ table: 'kid', row: kid }], home.id);
      closeModal();
      showToast(`${kid.name} 설정을 저장했어요`);
      renderP2();
    });
  }

  function openAddKidModal(home) {
    const stageOptions = Object.keys(S.STAGE_PRESETS).map((k) => `<option value="${k}">${esc(S.STAGE_PRESETS[k].label)}</option>`).join('');
    const colorOptions = S.THEME_PRESETS.map((c, idx) => `<option value="${c.color}" ${idx === 1 ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

    openModal(`
      <div style="text-align:left;">
        <h2 style="margin:0 0 6px;font-size:1.3rem;">👶 ${esc(home.name)} 자녀 추가</h2>
        <p class="muted" style="margin:0 0 14px;">아이와 함께 첫 미션의 내용과 분량, 요일을 정해 주세요. 선택한 요일에 카드가 생겨요.</p>
        <div class="row-inline">
          <div class="field"><label>자녀 이름</label><input class="input" id="ak-name" placeholder="예: 준서" /></div>
          <div class="field"><label>학년 표기</label><input class="input" id="ak-grade" placeholder="예: 초2" /></div>
        </div>
        <div class="field"><label>단계 (보드·최소선 기준)</label><select class="select" id="ak-stage">${stageOptions}</select></div>
        <div class="row-inline">
          <div class="field">
            <label>아바타</label>
            <select class="select" id="ak-avatar">
              <option value="🐰">🐰 토끼</option><option value="🐻">🐻 곰</option><option value="🐧">🐧 펭귄</option>
              <option value="🦁">🦁 사자</option><option value="🦊">🦊 여우</option><option value="🦉">🦉 부엉이</option>
              <option value="🐶">🐶 강아지</option><option value="🐱">🐱 고양이</option><option value="🐼">🐼 판다</option>
            </select>
          </div>
          <div class="field"><label>테마 색</label><select class="select" id="ak-color">${colorOptions}</select></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px;">
          <button type="button" class="btn btn-outline" id="ak-cancel">취소</button>
          <button type="button" class="btn btn-primary" id="ak-submit">추가하기</button>
        </div>
      </div>
    `);
    const planCtrl = setupFirstCards('ak');
    document.getElementById('ak-cancel').addEventListener('click', closeModal);
    document.getElementById('ak-submit').addEventListener('click', () => {
      const name = document.getElementById('ak-name').value.trim();
      if (!name) return showToast('자녀 이름을 입력해 주세요');
      const joint = planCtrl.take();
      if (!joint) return;
      const createdKid = S.addKidToHome(home.id, {
        joint,
        name, grade: document.getElementById('ak-grade').value.trim(),
        stage: document.getElementById('ak-stage').value,
        avatar: document.getElementById('ak-avatar').value,
        color: document.getElementById('ak-color').value
      });
      if (!createdKid) {
        planCtrl.release();
        showToast('저장에 실패해 자녀를 추가하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.');
        return;
      }
      p2KidId = createdKid.id;
      closeModal();
      showToast(`${home.name}에 ${createdKid.name}을(를) 추가했어요`);
      renderP2();
    });
  }

  // ---- P3: 마켓 승인 ----
  function renderP3() {
    const home = requireParentHome();
    if (!home) return;
    applyKidTheme(null);
    const el = document.getElementById('screen-p3');
    const st = S.getState();
    const kids = S.getHomeKids(home.id);
    const myRewards = st.reward.filter((r) => r.home_id === home.id && !r.deleted && r.status !== 'deleted');
    const pending = myRewards.filter((r) => r.status === 'requested');
    const hp = S.getHomePref(home.id);

    const pendingHtml = pending.length === 0
      ? `<p class="muted" style="margin:0;">대기 중인 신청이 없어요</p>`
      : pending.map((r) => {
          const reqKid = S.getKid(r.requested_by);
          return `
            <div class="mission-edit-item">
              <div>
                <div style="font-weight:800;">${esc(r.name)} (${r.price}코인)</div>
                <div class="muted">${reqKid ? `${esc(reqKid.avatar)} ${esc(reqKid.name)}` : '자녀'} · ${esc(S.formatDateTimeShort(r.requested_at))}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-ok btn-sm" data-approve="${esc(r.id)}">승인</button>
                <button type="button" class="btn btn-outline btn-sm" data-hold="${esc(r.id)}">보류</button>
              </div>
            </div>
          `;
        }).join('');

    const catalogHtml = myRewards.map((r) => {
      const targetLbl = !r.target_kid_id || r.target_kid_id === 'all' ? '모두' : ((S.getKid(r.target_kid_id) || {}).name || '자녀');
      return `
        <div class="mission-edit-item">
          <div>
            <div style="font-weight:800;">${esc(r.name)} <span class="badge">${esc(targetLbl)}</span></div>
            <div class="muted tabular"><svg style="width:15px;height:15px;vertical-align:-2px;display:inline-block" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fbbf24" stroke="#b45309" stroke-width="2"/><circle cx="12" cy="12" r="7" fill="#fde047"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" fill="#92400e">C</text></svg> ${r.price}코인 · 상태: ${esc(r.status)}</div>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0;">
            ${r.status === 'approved' ? `<button type="button" class="btn btn-outline btn-sm" data-reset-r="${esc(r.id)}">다시 열기</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-edit-r="${esc(r.id)}">✏️</button>
            <button type="button" class="btn btn-outline btn-sm" style="color:var(--danger);" data-del-r="${esc(r.id)}">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      ${renderParentTabs('p3')}
      <div class="parent-grid parent-grid-2">
        <div class="panel">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">
            <h3 style="margin:0;font-size:1.05rem;">${esc(home.name)} 승인 대기</h3>
            <label style="font-size:0.8rem;display:flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" id="chk-market-test" ${hp.marketTestMode ? 'checked' : ''} />
              토요일 외 임시 열기
            </label>
          </div>
          ${pendingHtml}
        </div>

        <div class="panel">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">${esc(home.name)} 마켓 가격표</h3>
          ${catalogHtml}
          <div class="divider"></div>
          <div class="field"><label>새 물건 이름</label><input class="input" id="r-new-name" placeholder="예: 영화 선택권" /></div>
          <div class="row-inline">
            <div class="field"><label>가격(코인)</label><input class="input" id="r-new-price" type="number" min="1" max="50" value="5" /></div>
            <div class="field">
              <label>대상 자녀</label>
              <select class="select" id="r-new-target">
                <option value="all">${esc(home.name)} 모두</option>
                ${kids.map((k) => `<option value="${esc(k.id)}">${esc(k.name)} 전용</option>`).join('')}
              </select>
            </div>
          </div>
          <button type="button" class="btn btn-dark btn-full" id="btn-add-reward">우리 집 마켓에 추가</button>
        </div>
      </div>
    `;

    bindParentTabs(el);
    document.getElementById('chk-market-test').addEventListener('change', (e) => {
      S.updateHomePref(home.id, { marketTestMode: e.target.checked });
      showToast(e.target.checked ? '우리 집 마켓 임시 열림을 켰어요' : '토요일에만 열리도록 돌아왔어요');
    });
    el.querySelectorAll('[data-approve]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = S.approveReward(b.dataset.approve, home.id);
        if (!res || res.ok === false) {
          showToast((res && res.reason) || '승인을 저장하지 못했어요. 다시 시도해 주세요.');
          renderP3();
          return;
        }
        showToast('승인하고 코인 사용(spend) 행을 기록했어요');
        renderP3();
      });
    });
    el.querySelectorAll('[data-hold]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = S.holdReward(b.dataset.hold, home.id);
        if (!res || res.ok === false) {
          showToast((res && res.reason) || '반려(보류)를 저장하지 못했어요. 다시 시도해 주세요.');
          renderP3();
          return;
        }
        showToast('보류하고 다시 열린 상태로 돌렸어요');
        renderP3();
      });
    });
    el.querySelectorAll('[data-reset-r]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = S.resetRewardForNextWeek(b.dataset.resetR, home.id);
        if (!res || res.ok === false) {
          showToast((res && res.reason) || '다음 주 재오픈을 저장하지 못했어요. 다시 시도해 주세요.');
          renderP3();
          return;
        }
        showToast('다음 주 마켓에 다시 열었어요');
        renderP3();
      });
    });
    el.querySelectorAll('[data-edit-r]').forEach((b) => {
      b.addEventListener('click', () => {
        const rw = st.reward.find((x) => x.id === b.dataset.editR && x.home_id === home.id);
        if (!rw) return;
        openModal(`
          <h3 style="margin:0 0 12px;">보상 항목 수정</h3>
          <div class="field"><label>물건 이름</label><input class="input" id="er-name" value="${esc(rw.name)}" /></div>
          <div class="row-inline">
            <div class="field"><label>가격(코인)</label><input class="input" id="er-price" type="number" min="1" max="100" value="${rw.price}" /></div>
            <div class="field">
              <label>대상 자녀</label>
              <select class="select" id="er-target">
                <option value="all" ${(!rw.target_kid_id || rw.target_kid_id === 'all') ? 'selected' : ''}>${esc(home.name)} 모두</option>
                ${kids.map((k) => `<option value="${esc(k.id)}" ${rw.target_kid_id === k.id ? 'selected' : ''}>${esc(k.name)} 전용</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
            <button type="button" class="btn btn-outline" id="er-cancel">취소</button>
            <button type="button" class="btn btn-primary" id="er-save">저장</button>
          </div>
        `);
        document.getElementById('er-cancel').addEventListener('click', closeModal);
        document.getElementById('er-save').addEventListener('click', () => {
          S.updateReward(rw.id, home.id, {
            name: document.getElementById('er-name').value.trim(),
            price: Number(document.getElementById('er-price').value) || rw.price,
            target_kid_id: document.getElementById('er-target').value
          });
          closeModal();
          showToast('보상 항목을 수정했어요');
          renderP3();
        });
      });
    });
    el.querySelectorAll('[data-del-r]').forEach((b) => {
      b.addEventListener('click', () => {
        const rw = st.reward.find((x) => x.id === b.dataset.delR && x.home_id === home.id);
        if (!rw) return;
        openModal(`
          <div class="modal-emoji">🗑️</div>
          <h3 style="margin:0 0 8px;">"${esc(rw.name)}" 보상을 삭제할까요?</h3>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;">
            <button type="button" class="btn btn-outline" id="dr-cancel">취소</button>
            <button type="button" class="btn btn-dark" style="background:var(--danger);" id="dr-ok">삭제</button>
          </div>
        `);
        document.getElementById('dr-cancel').addEventListener('click', closeModal);
        document.getElementById('dr-ok').addEventListener('click', () => {
          S.deleteReward(rw.id, home.id);
          closeModal();
          showToast('보상 항목을 삭제했어요');
          renderP3();
        });
      });
    });
    document.getElementById('btn-add-reward').addEventListener('click', () => {
      const name = document.getElementById('r-new-name').value.trim();
      const price = Number(document.getElementById('r-new-price').value) || 5;
      const targetKidId = document.getElementById('r-new-target').value;
      if (!name) return showToast('물건 이름을 입력해 주세요');
      const newRow = {
        id: S.uid('r'), home_id: home.id, target_kid_id: targetKidId,
        name, price, status: 'open', requested_by: '', requested_at: '', approved_at: '', updated_at: new Date().toISOString()
      };
      st.reward.push(newRow);
      S.save([{ table: 'reward', row: newRow }], home.id);
      showToast(`${home.name} 마켓 가격표에 추가했어요`);
      renderP3();
    });
  }

  // ---- P4: 주간 리뷰 ----
  function renderP4() {
    const home = requireParentHome();
    if (!home) return;
    applyKidTheme(null);
    const el = document.getElementById('screen-p4');
    const st = S.getState();
    const wk = S.ensureCurrentWeek(home.id);
    const kids = S.getHomeKids(home.id);

    const cardsHtml = kids.map((kid) => {
      const existing = st.review.find((rv) => rv.home_id === home.id && rv.week_id === wk.week_id && rv.kid_id === kid.id) || { good: '', change: '', reward: '' };
      return `
        <div class="panel">
          <h3 style="margin:0 0 12px;">${esc(kid.avatar)} ${esc(kid.name)} <span class="muted">(${esc(kid.grade)})</span></h3>
          <div class="field"><label>잘한 것</label><textarea class="textarea" data-rv-kid="${esc(kid.id)}" data-rv-field="good" placeholder="이번 주 스스로 해낸 것">${esc(existing.good)}</textarea></div>
          <div class="field"><label>바꿀 것</label><textarea class="textarea" data-rv-kid="${esc(kid.id)}" data-rv-field="change" placeholder="다음 주 조정할 한 가지">${esc(existing.change)}</textarea></div>
          <div class="field"><label>고른 보상</label><input class="input" data-rv-kid="${esc(kid.id)}" data-rv-field="reward" value="${esc(existing.reward)}" placeholder="이번 주 고른 보상" /></div>
        </div>
      `;
    }).join('');

    const gridClass = kids.length >= 3 ? 'parent-grid-3' : kids.length === 2 ? 'parent-grid-2' : '';

    el.innerHTML = `
      ${renderParentTabs('p4')}
      <div class="review-timer-bar">
        <div>
          <div style="font-size:0.8rem;opacity:0.8;">${esc(home.name)} 토요일 주간 리뷰</div>
          <div class="tabular" id="rv-clock" style="font-size:1.7rem;font-weight:900;">${formatMmSs(reviewRemainingSec * 1000)}</div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-outline btn-sm" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.28);" id="btn-rv-toggle">${reviewRunning ? '잠깐 멈춤' : '타이머 시작'}</button>
          <button type="button" class="btn btn-outline btn-sm" style="background:transparent;color:#fff;border-color:rgba(255,255,255,0.28);" id="btn-rv-reset">초기화</button>
        </div>
      </div>

      <div class="parent-grid ${gridClass}">${cardsHtml}</div>
      <div class="spacer"></div>
      <button type="button" class="btn btn-dark btn-full" id="btn-save-review">${esc(home.name)} 리뷰 저장</button>
    `;

    bindParentTabs(el);
    document.getElementById('btn-rv-toggle').addEventListener('click', () => {
      if (reviewRunning) { reviewRunning = false; clearInterval(reviewTimerInterval); }
      else {
        reviewRunning = true;
        reviewTimerInterval = setInterval(() => {
          reviewRemainingSec = Math.max(0, reviewRemainingSec - 1);
          const clock = document.getElementById('rv-clock');
          if (clock) clock.textContent = formatMmSs(reviewRemainingSec * 1000);
          if (reviewRemainingSec === 0) { reviewRunning = false; clearInterval(reviewTimerInterval); }
        }, 1000);
      }
      renderP4();
    });
    document.getElementById('btn-rv-reset').addEventListener('click', () => { reviewRunning = false; clearInterval(reviewTimerInterval); reviewRemainingSec = 30 * 60; renderP4(); });
    document.getElementById('btn-save-review').addEventListener('click', () => {
      const changed = [];
      const nowIso = new Date().toISOString();
      kids.forEach((kid) => {
        const good = el.querySelector(`[data-rv-kid="${kid.id}"][data-rv-field="good"]`).value.trim();
        const change = el.querySelector(`[data-rv-kid="${kid.id}"][data-rv-field="change"]`).value.trim();
        const reward = el.querySelector(`[data-rv-kid="${kid.id}"][data-rv-field="reward"]`).value.trim();
        const id = `rv_${wk.week_id}_${kid.id}`;
        let row = st.review.find((r) => r.id === id);
        if (!row) { row = { id, home_id: home.id, week_id: wk.week_id, kid_id: kid.id, good, change, reward, updated_at: nowIso }; st.review.push(row); }
        else Object.assign(row, { good, change, reward, updated_at: nowIso });
        changed.push({ table: 'review', row });
      });
      S.save(changed, home.id);
      showToast(`${home.name} 주간 리뷰가 저장됐어요`);
    });
  }

  // ---- S1: 우리 집 설정 (+ 3초 기기 연결 코드 복사) ----
  function renderS1() {
    const home = requireParentHome();
    if (!home) return;
    applyKidTheme(null);
    const el = document.getElementById('screen-s1');
    const pref = S.getLocalPref();
    const hp = S.getHomePref(home.id);
    const sync = S.getSyncStatus(home.id);
    const isLockedToThisHome = pref.lockedHomeId === home.id;

    const statusBadge = sync.level === 'ok'
      ? `<span class="badge ok">정상</span>`
      : sync.level === 'warn'
        ? `<span class="badge danger">3일 이상 실패 · 백업 권장</span>`
        : sync.level === 'pending'
          ? `<span class="badge warn">전송 대기 ${sync.pending}건</span>`
          : `<span class="badge">이 기기만 저장 중</span>`;

    el.innerHTML = `
      ${renderParentTabs('s1')}
      <div class="parent-grid parent-grid-2">
        <div class="panel">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
            <h3 style="margin:0;font-size:1.05rem;">${esc(home.name)} 시트 동기화</h3>
            ${statusBadge}
          </div>
          <p class="muted" style="margin:0 0 14px;">
            마지막 동기화: <strong>${esc(S.formatDateTimeShort(sync.lastSyncAt))}</strong><br/>
            보내지 못한 기록: <strong class="tabular">${sync.pending}건</strong>
            ${sync.lastSyncError ? `<br/><span style="color:var(--danger)">최근 오류: ${esc(sync.lastSyncError)}</span>` : ''}
          </p>
          <div class="field"><label>${esc(home.name)} 전용 가정 코드</label><input class="input" id="s1-code" value="${esc(hp.familyCode)}" placeholder="우리 집 전용 짧은 열쇠" /></div>
          <div class="field"><label>${esc(home.name)} Apps Script 웹앱 주소 (https://)</label><input class="input" id="s1-url" value="${esc(hp.scriptUrl)}" placeholder="https://script.google.com/macros/s/.../exec" /></div>
          <div class="field"><label>이 기기 이름</label><input class="input" id="s1-device" value="${esc(hp.deviceName)}" placeholder="예: ${esc(home.name)} 패드" /></div>
          <div class="row-inline">
            <button type="button" class="btn btn-dark" id="btn-s1-save">설정 저장</button>
            <button type="button" class="btn btn-primary" id="btn-s1-sync">지금 동기화</button>
          </div>
          <div class="divider"></div>
          <h3 style="margin:0 0 6px;font-size:1rem;">새 자녀 기기 연결 (자녀 전용)</h3>
          <p class="muted" style="margin:0 0 10px;">긴 시트 주소를 손으로 치지 않고, 코드 한 번 복사로 <strong>자녀 전용 기기</strong>를 연결해요. (보호자 PIN·복구 정보는 포함되지 않으며, 자녀 기기에서는 부모 설정이나 PIN 재설정이 불가합니다)</p>
          <button type="button" class="btn btn-soft btn-full" id="btn-copy-pair">🔗 자녀 전용 기기 연결 코드 복사</button>
        </div>

        <div class="panel">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">${esc(home.name)} 기기 · 보안 · 백업</h3>
          <div class="field"><label>우리 집 이름</label><input class="input" id="s1-home-name" value="${esc(home.name)}" /></div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--ink);">
              <input type="checkbox" id="s1-lock-home" ${isLockedToThisHome ? 'checked' : ''} />
              이 기기를 <strong>${esc(home.name)} 전용</strong>으로 고정 (다른 가정 숨김)
            </label>
          </div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--ink);">
              <input type="checkbox" id="s1-campfire" ${hp.showCampfire !== false ? 'checked' : ''} />
              K1 오늘 화면에 지난주 대비 성장 비교 카드 표시
            </label>
          </div>
          <div class="field">
            <label>${esc(home.name)} 부모 PIN 변경 (4자리)</label>
            <input class="input" id="s1-pin" type="password" maxlength="4" inputmode="numeric" placeholder="새 4자리 숫자 (비우면 유지)" />
          </div>
          <div class="field">
            <label>보호자 전용 PIN 복구 코드 ${hp.fromPairCode ? '(부모 기기 전용)' : (hp.recoveryCodeHash ? '(설정됨)' : '(미설정 · 등록 권장)')}</label>
            <input class="input" id="s1-recovery" type="password" placeholder="${hp.fromPairCode ? '자녀/연결 기기에서는 설정 불가' : '새 복구 코드 입력 (비우면 유지)'}" ${hp.fromPairCode ? 'disabled' : ''} />
            <div class="muted" style="font-size:0.76rem;margin-top:4px;">가족 동기화 코드와 분리된 보호자 전용 복구 수단입니다. 부모 기기에서만 사용되며, 브라우저 기반 PIN은 일상적인 오작동 방지용입니다.</div>
          </div>
          <div class="divider"></div>
          <button type="button" class="btn btn-outline btn-full" id="btn-export-json">${esc(home.name)} 백업 내보내기 (JSON)</button>
          <div class="spacer"></div>
          <label class="btn btn-outline btn-full" style="cursor:pointer;">
            ${esc(home.name)} 백업 복구 가져오기 (JSON)
            <input type="file" id="input-import-json" accept="application/json" style="display:none;" />
          </label>
          <div class="spacer"></div>
          <div style="margin:16px 0 14px;padding:14px;border-radius:16px;background:#F8FAFC;border:1px solid #E2E8F0;">
            <div style="font-weight:800;font-size:0.95rem;margin-bottom:4px;">📣 앱 정보 · 업데이트 · 피드백</div>
            <p class="muted" style="margin:0 0 10px;font-size:0.84rem;">현재 버전 <strong>v2.7.21</strong> · 업데이트 내역 확인 및 의견 보내기</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <a href="./intro.html#changelog" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="text-decoration:none;flex:1;min-width:120px;text-align:center;">📋 업데이트 내역</a>
              <a href="./intro.html#feedback" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="text-decoration:none;flex:1;min-width:120px;text-align:center;">💬 피드백 보내기</a>
              <button type="button" class="btn btn-dark" id="btn-s1-install-pwa" style="display:${deferredInstallPrompt ? 'inline-flex' : 'none'};flex:1;min-width:140px;justify-content:center;">📲 홈 화면에 설치</button>
            </div>
          </div>
          <button type="button" class="btn btn-outline btn-full" id="btn-del-home" style="color:var(--danger);border-color:#FECACA;">이 기기에서 ${esc(home.name)} 삭제</button>
        </div>
      </div>

      <div class="panel" style="margin-top:16px;" id="s1-preset-panel">
        <div class="s90-head">
          <h3 style="margin:0;font-size:1.05rem;">🎯 90일 보상 프리셋 가져오기 · 다운로드 (보호자 전용)</h3>
          <span class="badge ok">최초 3분 설정</span>
        </div>
        <p class="muted" style="margin:0 0 12px;font-size:0.84rem;">연령·강도별 프리셋(6종)을 미리보기 후 안전하게 적용합니다. 기존 기록·코인·동기화·역할은 그대로 유지되며 저장 오류 시 자동 롤백됩니다.</p>
        <div class="row-inline" style="margin-bottom:10px;">
          <div class="field" style="margin:0;">
            <label>적용 대상 자녀</label>
            <select class="select" id="s1-preset-kid">${S.getHomeKids(home.id).map((k) => `<option value="${esc(k.id)}">${esc(k.avatar)} ${esc(k.name)}</option>`).join('')}</select>
          </div>
          <div class="field" style="margin:0;">
            <label>내장 프리셋 6종 선택</label>
            <select class="select" id="s1-preset-select">
              <option value="">프리셋 선택...</option>
              ${S.SEASON90_PRESET_MANIFEST.map((p) => `<option value="${esc(p.path)}">${esc(p.displayName)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <button type="button" class="btn btn-dark" id="btn-s1-preset-preview">미리보기 불러오기</button>
          <label class="btn btn-outline" style="cursor:pointer;">
            JSON 파일 가져오기 (.tm-preset.json)
            <input type="file" id="input-s1-preset-file" accept=".json,.tm-preset.json,application/json" style="display:none;" />
          </label>
          <a href="./intro.html#presets" target="_blank" rel="noopener noreferrer" class="btn btn-soft" style="text-decoration:none;">📥 6종 프리셋 다운로드 안내</a>
        </div>
        <div id="s1-preset-preview-box"></div>
      </div>
    `;

    bindParentTabs(el);
    bindS1PresetPanel(home);

    document.getElementById('btn-copy-pair').addEventListener('click', () => {
      try {
        const code = S.encodePairCode(home.id);
        copyTextSafe(code).then(() => showToast('연결 코드를 복사했어요! 새 자녀 기기에서 붙여넣으세요'));
        openModal(`
          <div style="text-align:left;">
            <h2 style="margin:0 0 6px;font-size:1.25rem;">🔗 ${esc(home.name)} 자녀 전용 기기 연결 코드</h2>
            <p class="muted" style="margin:0 0 10px;">새 자녀 기기에서 앱을 열고 <strong>연결 코드 불러오기</strong>에 아래 코드를 붙여넣으세요. (보호자 PIN·복구 정보는 포함되지 않으며, 부모 관리는 원 보호자 기기에서 진행합니다)</p>
            <textarea class="textarea" readonly id="pair-out-text" style="font-size:0.75rem;">${esc(code)}</textarea>
            <div class="spacer"></div>
            <button type="button" class="btn btn-primary btn-full" id="pair-out-close">확인</button>
          </div>
        `);
        document.getElementById('pair-out-close').addEventListener('click', closeModal);
      } catch (err) {
        showToast('연결 코드를 만들지 못했어요');
      }
    });

    document.getElementById('btn-s1-save').addEventListener('click', () => {
      const newHomeName = document.getElementById('s1-home-name').value.trim();
      const rawScriptUrl = document.getElementById('s1-url').value.trim();
      if (rawScriptUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/.test(rawScriptUrl)) {
        return showToast('Apps Script 웹앱 주소는 https://script.google.com/macros/s/.../exec 형식이어야 해요');
      }
      const homePatch = {
        familyCode: document.getElementById('s1-code').value.trim(),
        scriptUrl: rawScriptUrl,
        deviceName: document.getElementById('s1-device').value.trim() || `${newHomeName || home.name} 기기`,
        showCampfire: document.getElementById('s1-campfire').checked
      };
      const newPin = document.getElementById('s1-pin').value.trim();
      if (newPin && !/^\d{4}$/.test(newPin)) return showToast('PIN은 숫자 4자리여야 해요');
      const newRecovery = (document.getElementById('s1-recovery').value || '').trim();
      if (newRecovery && hp.fromPairCode) return showToast('보호자 복구 코드는 부모 기기에서만 변경할 수 있어요');
      if (S.getStorageHealth().writeLocked) return showToast('저장소 보호 잠금 상태입니다. 백업 또는 다시 읽기를 먼저 진행해 주세요');

      // Each write is independent; preserve all failures even if a later write succeeds.
      const failures = [];
      if (newHomeName && newHomeName !== home.name) {
        home.name = newHomeName; home.updated_at = new Date().toISOString();
        if (!S.save([{ table: 'home', row: home }], home.id)) failures.push('가정 이름');
      }
      S.updateHomePref(home.id, homePatch);
      if (!S.getStorageHealth().lastSaveOk) failures.push('기본 설정');
      if (newPin && !S.setParentPin(home.id, newPin)) failures.push('부모 PIN');
      if (newRecovery && !S.setRecoveryCode(home.id, newRecovery)) failures.push('보호자 복구 코드');

      const lockChecked = document.getElementById('s1-lock-home').checked;
      if (lockChecked !== (pref.lockedHomeId === home.id)) {
        S.updateLocalPref({ lockedHomeId: lockChecked ? home.id : '' });
        if (!S.getStorageHealth().lastSaveOk) failures.push('기기 고정');
      }

      if (failures.length) {
        // Do not rerender: failed PIN/recovery entries and all other typed fields must survive retry.
        return showToast(`${failures.join(', ')} 저장 중 오류가 발생했어요. 일부 변경은 저장되었을 수 있어요. 입력을 유지했으니 다시 확인해 주세요.`);
      }
      if (!S.getStorageHealth().lastSaveOk) return showToast('저장 상태를 확인하지 못했어요. 입력을 유지했으니 다시 확인해 주세요.');
      showToast(`${home.name} 설정을 저장했어요`);
      renderS1();
    });

    document.getElementById('btn-s1-sync').addEventListener('click', async () => {
      S.updateHomePref(home.id, {
        familyCode: document.getElementById('s1-code').value.trim(),
        scriptUrl: document.getElementById('s1-url').value.trim(),
        deviceName: document.getElementById('s1-device').value.trim() || `${home.name} 기기`
      });
      if (!S.canSync(home.id)) return showToast('가정 코드와 https:// 웹앱 주소를 먼저 입력해 주세요');
      showToast('동기화 확인 중...');
      const res = await S.sync(home.id);
      if (res.ok) showToast(`${home.name} 시트와 동기화를 마쳤어요`);
      else showToast('연결이 안 되어 이 기기에 안전하게 보관 중이에요');
      renderS1();
    });

    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([S.exportBackupJson(home.id)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${home.name}_backup_${S.formatDateLocal(new Date())}.json`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      showToast(`${home.name} 백업 파일을 내려받았어요`);
    });

    document.getElementById('input-import-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try { S.importBackupJson(String(reader.result), home.id); showToast(`${home.name} 백업 기록을 복구했어요`); renderS1(); }
        catch (err) { showToast(err && err.message ? err.message : '백업 파일을 읽지 못했어요'); }
      };
      reader.readAsText(file);
    });

    const btnS1Install = document.getElementById('btn-s1-install-pwa');
    if (btnS1Install) {
      btnS1Install.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        try { await deferredInstallPrompt.userChoice; } catch (e) {}
        deferredInstallPrompt = null;
        btnS1Install.style.display = 'none';
      });
    }

    document.getElementById('btn-del-home').addEventListener('click', () => {
      openModal(`
        <div class="modal-emoji">⚠️</div>
        <h2 style="margin:0 0 8px;">${esc(home.name)}을(를) 삭제할까요?</h2>
        <p class="muted" style="margin:0 0 20px;line-height:1.5;">${S.canSync(home.id) ? `<strong>이 기기에서만 ${esc(home.name)} 연결을 해제하고 목록에서 제거</strong>해요. 구글 시트에 저장된 가족 기록은 유지돼요. 아직 동기화되지 않은 기록이 있으면 연결 해제할 수 없어요.` : `이 기기에 저장된 ${esc(home.name)}의 모든 자녀·미션·기록이 삭제돼요.`}</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-outline" id="dh-cancel">취소</button>
          <button type="button" class="btn btn-dark" style="background:var(--danger);" id="dh-confirm">삭제</button>
        </div>
      `);
      document.getElementById('dh-cancel').addEventListener('click', closeModal);
      document.getElementById('dh-confirm').addEventListener('click', () => {
        const result = S.deleteHome(home.id);
        if (!result.ok) { closeModal(); showToast(result.reason || '삭제할 수 없어요'); return; }
        activeParentHomeId = null;
        closeModal();
        showToast(`${home.name}을(를) 삭제했어요`);
        navigate('k0');
      });
    });
  }

  function render() {
    if (['k1', 'k2', 'k4', 'k5', 'k6'].includes(currentRoute)) {
      const validKid = resolveValidatedKidContext();
      if (!validKid) {
        const k6El = document.getElementById('screen-k6');
        if (k6El && k6El.querySelector('#avatar-studio-frame')) k6El.innerHTML = '';
        currentRoute = 'k0';
        if (location.hash !== '#/k0') location.hash = '#/k0';
        showToast('자녀 프로필을 먼저 선택해 주세요');
      }
    }
    renderTopbar();
    showScreen(currentRoute);
    switch (currentRoute) {
      case 'k0': renderK0(); break;
      case 'k1': renderK1(); break;
      case 'k2': renderK2(); break;
      case 'k4': renderK4(); break;
      case 'k5': renderK5(); break;
      case 'k6': renderK6(); break;
      case 'p1': renderP1(); break;
      case 'p2': renderP2(); break;
      case 'p3': renderP3(); break;
      case 'p4': renderP4(); break;
      case 's1': renderS1(); break;
      default: currentRoute = 'k0'; showScreen('k0'); renderK0(); break;
    }
  }


  function bindS1PresetPanel(home) {
    const previewBox = document.getElementById('s1-preset-preview-box');
    const kidSel = document.getElementById('s1-preset-kid');
    const presetSel = document.getElementById('s1-preset-select');
    const btnLoad = document.getElementById('btn-s1-preset-preview');
    const fileInput = document.getElementById('input-s1-preset-file');
    if (!previewBox || !kidSel) return;

    let activePreviewToken = null;
    let previewReqGen = 0;
    function invalidatePresetPreview(reason) {
      previewReqGen += 1;
      activePreviewToken = null;
      previewBox.innerHTML = reason
        ? `<div class="s90-notice" style="background:#FFFBEB;border-color:#FDE68A;color:#92400E;">${esc(reason)}</div>`
        : '';
    }
    kidSel.addEventListener('change', () => invalidatePresetPreview('대상 자녀가 변경되어 미리보기를 초기화했어요. 다시 [미리보기]를 눌러 확인해 주세요.'));
    if (presetSel) {
      presetSel.addEventListener('change', () => invalidatePresetPreview('프리셋 선택이 변경되어 미리보기를 초기화했어요. 다시 [미리보기]를 눌러 확인해 주세요.'));
    }

    function renderPresetPreview(rawObj, sourcePath, expectedGen, selectedScheduleMode) {
      if (expectedGen !== undefined && expectedGen !== previewReqGen) return;
      const kidId = kidSel.value;
      const isLightPreset = Boolean(rawObj && (rawObj.loadTier === 'light' || String(rawObj.presetId || '').includes('light')));
      const schedMode = selectedScheduleMode || (isLightPreset ? '3d' : 'default');
      const scheduleDaysOverride = isLightPreset ? (schedMode === '5d' ? '5day' : '3day') : null;
      const pv = S.previewSeason90Preset(home.id, kidId, rawObj, { scheduleDaysOverride });
      if (!pv.ok) {
        activePreviewToken = null;
        previewBox.innerHTML = `<div class="s90-notice" style="background:#FEF2F2;border-color:#FECACA;color:#991B1B;"><strong>프리셋 검증 실패:</strong><br/>${pv.errors.map((e) => esc(e)).join('<br/>')}</div>`;
        return;
      }
      const token = `${previewReqGen}|${kidId}|${pv.presetId}|${sourcePath || 'file'}|${schedMode}`;
      activePreviewToken = token;
      const actionLabel = (act) => act === 'update_same_template'
        ? '기존 동일 템플릿 갱신 (중복 없음)'
        : (act === 'reactivate_same_template'
          ? '비활성화된 동일 템플릿 재활성화 (중복 생성 안 함)'
          : (act === 'conflict_same_title' ? '같은 제목 미션 발견 (자동 덮어쓰기 안 함)' : '새 미션으로 추가'));
      const badgeLabel = (act) => act === 'update_same_template' ? '갱신' : (act === 'reactivate_same_template' ? '재활성화' : '신규');
      const tk = pv.todayKeptSummary || { cardCount: 0, totalMinutes: 0 };
      const ndKeep = pv.nextDayKeepExisting || { totalCards: pv.items.length, totalMinutes: 0, requiredCount: 0, optionalCount: 0 };
      const ndSwitch = pv.nextDaySwitchRecommended || { totalCards: pv.items.length, totalMinutes: 0, requiredCount: 0, optionalCount: 0 };
      previewBox.innerHTML = `
        <div style="border:1px solid #CBD5E1;border-radius:14px;padding:12px;background:#F8FAFC;">
          <div id="s1-preset-preview-heading" tabindex="-1" style="font-weight:900;font-size:0.94rem;margin-bottom:6px;outline:none;">📋 미리보기 · 대상: ${esc(pv.kidName)} · ${esc(pv.displayName)}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;padding:8px 10px;border-radius:10px;background:#EEF2FF;border:1px solid #C7D2FE;font-size:0.78rem;color:#1E3A8A;">
            <span>적용 전 미리보기 (아직 저장되지 않음) · 기존 기록·코인 100% 보존 · 적용 시작일 <strong>${esc(pv.effectiveStartLabel || '')}</strong></span>
            <button type="button" class="btn btn-outline btn-sm" id="btn-s1-jump-apply" style="padding:4px 8px;font-size:0.74rem;white-space:nowrap;">⬇️ 아래 적용 버튼으로 이동</button>
          </div>
          <div data-preset-volume-compare="1" style="margin-bottom:10px;padding:9px 10px;border-radius:10px;background:#FFFFFF;border:1px solid #CBD5E1;font-size:0.79rem;line-height:1.5;color:#1E293B;">
            <div style="font-weight:800;margin-bottom:4px;">📊 실제 카드 수 미리 비교 (오늘 vs 다음 예정일 ${esc(pv.effectiveStartLabel || '')})</div>
            <div>• <strong>오늘 유지 카드:</strong> ${tk.cardCount}개${tk.cardCount > 0 ? ` (약 ${tk.totalMinutes}분 · 오늘 열린 카드는 그대로 유지)` : ' (오늘 열린 카드 없음)'}</div>
            <div>• <strong>추가(기존 유지):</strong> 다음 예정일 총 <strong>${ndKeep.totalCards}개</strong> (필수 ${ndKeep.requiredCount} · 선택 ${ndKeep.optionalCount} · 약 ${ndKeep.totalMinutes}분)</div>
            <div>• <strong>교체(추천 전환):</strong> 다음 예정일 총 <strong>${ndSwitch.totalCards}개</strong> (필수 ${ndSwitch.requiredCount} · 선택 ${ndSwitch.optionalCount} · 약 ${ndSwitch.totalMinutes}분 · 기존 미션만 비활성화)</div>
          </div>
          <div style="font-size:0.8rem;color:#334155;line-height:1.5;margin-bottom:10px;padding:8px 10px;border-radius:10px;background:#FFFFFF;border:1px solid #E2E8F0;">
            <div>🗓️ <strong>예정 요일:</strong> ${esc(pv.scheduledDayLabels || '')}</div>
            <div>🎯 <strong>인정 목표:</strong> ${esc(pv.missedDayPolicy || `주 ${pv.schedule.recognizedDaysGoal}일 인정`)}</div>
            <div>🪙 <strong>실제 보상 속도:</strong> ${esc(pv.coinSpeedSummary || `일 ${pv.budget.dailyPlannedCap}C · 주 ${pv.budget.weeklyPlannedCap}C`)}</div>
            <div>⭐ <strong>대표 찜 예상 기간:</strong> ${esc((pv.sampleGoalEta && pv.sampleGoalEta.label) || '')}</div>
            <div class="muted" style="margin-top:2px;">현재 활성 기존 미션 ${pv.preservedExistingCount}건</div>
          </div>
          ${pv.isSyncedHome ? `<div class="s90-notice" style="margin-bottom:10px;">🔒 <strong>동기화 가정 안내:</strong> ${esc(pv.syncPaidShopNotice)}</div>` : ''}
          ${isLightPreset ? `
          <div style="margin-bottom:10px;padding:8px 10px;border-radius:10px;background:#EFF6FF;border:1px solid #BFDBFE;font-size:0.8rem;">
            <div style="font-weight:800;margin-bottom:6px;">🗓️ 가벼운 리듬 주간 일정 선택</div>
            <label style="display:flex;align-items:center;gap:6px;margin-bottom:4px;cursor:pointer;">
              <input type="radio" name="s1-light-schedule" value="3d" ${schedMode === '3d' ? 'checked' : ''} />
              <span><strong>주 3일 기본</strong> (월·수·금 · 주 15C 기준)</span>
            </label>
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="radio" name="s1-light-schedule" value="5d" ${schedMode === '5d' ? 'checked' : ''} />
              <span><strong>주 5일 선택</strong> (월~금 · 주 최대 25C)</span>
            </label>
          </div>` : ''}
          <div style="margin-bottom:10px;padding:8px 10px;border-radius:10px;background:#FFFFFF;border:1px solid #E2E8F0;font-size:0.8rem;">
            <div style="font-weight:800;margin-bottom:6px;">기존 미션 처리 방식 선택</div>
            <label style="display:flex;align-items:center;gap:6px;margin-bottom:4px;cursor:pointer;">
              <input type="radio" name="s1-apply-mode" value="keep_existing" checked />
              <span>기존 미션 유지하고 추가 (과거 기록·코인 100% 보존)</span>
            </label>
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="radio" name="s1-apply-mode" value="switch_recommended" />
              <span>앞으로 계획만 추천으로 전환 (기존 미션은 비활성화, 과거 기록·코인 100% 보존)</span>
            </label>
          </div>
          ${pv.items.map((it) => `
            <div class="s90-preset-row">
              <div style="min-width:0;">
                <div style="font-weight:800;font-size:0.85rem;">${esc(it.incoming.title)} (${it.incoming.minutes}분 · +${it.incoming.coins}C)</div>
                <div class="muted" style="font-size:0.76rem;">${actionLabel(it.action)}</div>
              </div>
              ${it.action === 'conflict_same_title' ? `
                <select class="select" data-preset-choice="${esc(it.templateKey)}" style="max-width:200px;font-size:0.78rem;">
                  <option value="create_new" selected>새 미션으로 추가 (안전)</option>
                  ${it.canLinkExisting ? '<option value="link_existing">기존 활성 동일코인 미션 연결</option>' : ''}
                </select>
              ` : `<span class="badge ok">${badgeLabel(it.action)}</span>`}
            </div>
          `).join('')}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button type="button" class="btn btn-primary" id="btn-s1-preset-apply">${esc(pv.kidName)}에게 이 프리셋 적용하기</button>
            <button type="button" class="btn btn-outline" id="btn-s1-preset-cancel">취소</button>
          </div>
        </div>
      `;
      const pvHeading = document.getElementById('s1-preset-preview-heading');
      if (pvHeading && typeof pvHeading.focus === 'function') {
        try { pvHeading.focus({ preventScroll: false }); } catch (_) {}
      }
      const jumpApplyBtn = document.getElementById('btn-s1-jump-apply');
      if (jumpApplyBtn) {
        jumpApplyBtn.addEventListener('click', () => {
          const applyBtnEl = document.getElementById('btn-s1-preset-apply');
          if (applyBtnEl) {
            try { applyBtnEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
            try { applyBtnEl.focus(); } catch (_) {}
          }
        });
      }
      previewBox.querySelectorAll('input[name="s1-light-schedule"]').forEach((rad) => {
        rad.addEventListener('change', () => {
          renderPresetPreview(rawObj, sourcePath, previewReqGen, rad.value);
        });
      });
      document.getElementById('btn-s1-preset-cancel').addEventListener('click', () => invalidatePresetPreview(''));
      document.getElementById('btn-s1-preset-apply').addEventListener('click', () => {
        if (activePreviewToken !== token || kidSel.value !== kidId || (sourcePath && presetSel && presetSel.value !== sourcePath)) {
          invalidatePresetPreview('선택 항목이 변경되어 적용을 중단했어요. 다시 미리보기를 확인해 주세요.');
          return;
        }
        const choices = {};
        previewBox.querySelectorAll('[data-preset-choice]').forEach((sel) => {
          choices[sel.getAttribute('data-preset-choice')] = sel.value;
        });
        const modeEl = previewBox.querySelector('input[name="s1-apply-mode"]:checked');
        const applyMode = modeEl ? modeEl.value : 'keep_existing';
        const res = S.applySeason90Preset(home.id, kidId, rawObj, choices, { applyMode, scheduleDaysOverride });
        if (res.ok) {
          activePreviewToken = null;
          showToast(`🎯 ${pv.kidName}에게 ${res.displayName} 적용 완료!`);
          const startInfo = res.effectiveStartLabel ? ` · 실제 적용 시작일: ${res.effectiveStartLabel}` : '';
          const volInfo = res.expectedNextDayVolume
            ? ` · 다음 예정일 ${res.expectedNextDayVolume.totalCards}개(필수 ${res.expectedNextDayVolume.requiredCount}·선택 ${res.expectedNextDayVolume.optionalCount}, 약 ${res.expectedNextDayVolume.totalMinutes}분)`
            : '';
          const detailMsg = res.applyMode === 'switch_recommended'
            ? `프리셋 미션 ${res.appliedMissions}개 반영(재활성화 ${res.reactivatedCount || 0}건), 기존 미션 ${res.softDeactivatedCount}건 비활성화(과거 기록·코인 100% 보존)${startInfo}${volInfo}`
            : `프리셋 미션 ${res.appliedMissions}개 반영(재활성화 ${res.reactivatedCount || 0}건), 기존 미션 ${res.preservedExistingCount}건 보존${startInfo}${volInfo}`;
          previewBox.innerHTML = `<div class="s90-notice" style="background:#ECFDF5;border-color:#A7F3D0;color:#065F46;">✅ 적용 완료! (${esc(detailMsg)})</div>`;
        } else {
          showToast(res.error || '프리셋 적용 실패');
          previewBox.innerHTML = `<div class="s90-notice" style="background:#FEF2F2;border-color:#FECACA;color:#991B1B;">${esc(res.error || '프리셋 적용에 실패해 원래대로 되돌렸습니다.')}</div>`;
        }
      });
    }

    if (btnLoad && presetSel) {
      btnLoad.addEventListener('click', async () => {
        const path = presetSel.value;
        if (!path) return showToast('먼저 내장 프리셋을 선택해 주세요');
        const myGen = ++previewReqGen;
        const targetKidId = kidSel.value;
        activePreviewToken = null;
        previewBox.innerHTML = `<div class="s90-notice" style="background:#F8FAFC;border-color:#CBD5E1;color:#475569;">프리셋 미리보기를 불러오는 중...</div>`;
        try {
          const r = await fetch(path, { cache: 'no-cache' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const data = await r.json();
          if (myGen !== previewReqGen || kidSel.value !== targetKidId || presetSel.value !== path) return;
          renderPresetPreview(data, path, myGen);
        } catch (err) {
          if (myGen !== previewReqGen) return;
          showToast('프리셋 파일을 불러오지 못했어요');
          previewBox.innerHTML = '';
        }
      });
    }
    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const myGen = ++previewReqGen;
        const targetKidId = kidSel.value;
        const reader = new FileReader();
        reader.onload = () => {
          if (myGen !== previewReqGen || kidSel.value !== targetKidId) return;
          try { renderPresetPreview(JSON.parse(String(reader.result || '')), '', myGen); }
          catch (_) { showToast('올바른 JSON 파일이 아니에요'); }
        };
        reader.readAsText(file, 'utf-8');
        e.target.value = '';
      });
    }
  }

  function init() {
    S.load();
    S.loadSeason90Catalog().catch(() => {});
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const b = document.getElementById('btn-s1-install-pwa');
      if (b) b.style.display = 'inline-flex';
    });
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => navigate(tab.dataset.nav));
    });
    // Pinch zoom changes visual bounds without resizing the layout viewport.
    const viewport = window.visualViewport;
    if (viewport) {
      const syncBounds = () => {
        const style = document.documentElement.style;
        if (viewport.scale <= 1.01) {
          for (const prop of ['--view-left','--view-width','--view-bottom']) style.removeProperty(prop);
          return;
        }
        style.setProperty('--view-left', Math.max(0, viewport.offsetLeft) + 'px');
        style.setProperty('--view-width', Math.floor(viewport.width) + 'px');
        style.setProperty('--view-bottom', Math.floor(viewport.offsetTop + viewport.height) + 'px');
      };
      viewport.addEventListener('resize', syncBounds);
      viewport.addEventListener('scroll', syncBounds);
      syncBounds();
    }
    document.getElementById('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
    window.addEventListener('hashchange', () => {
      const next = (location.hash || '').replace(/^#\//, '');
      if (next && next !== currentRoute) { currentRoute = next; render(); }
    });
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      const hadController = !!navigator.serviceWorker.controller;
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || swReloading) return;
        swReloading = true;
        showToast('다음에 앱을 열면 새 버전을 사용할 수 있어요.');
      });
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        let lastSwCheck = Date.now();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && Date.now() - lastSwCheck > 15 * 60 * 1000) {
            lastSwCheck = Date.now();
            reg.update().catch(() => {});
          }
        });
      }).catch(() => {});
    }

    const pref = S.getLocalPref();
    const initialHash = (location.hash || '').replace(/^#\//, '');
    if (initialHash) {
      currentRoute = initialHash;
    } else if (pref.lockedHomeId && S.getHome(pref.lockedHomeId)) {
      const homeKids = S.getVisibleHomeKids(pref.lockedHomeId);
      if (homeKids.length === 1) { activeKidId = homeKids[0].id; currentRoute = 'k1'; }
      else currentRoute = 'k0';
    } else {
      currentRoute = 'k0';
    }

    render();

    window.addEventListener('beforeunload', (e) => {
      if (currentRoute === 'k2' && activeCardId) {
        const c = S.getState().day_card.find((x) => x.id === activeCardId);
        if (c && c.status === 'running' && !c.paused_at) {
          e.preventDefault();
          e.returnValue = '';
        }
      }
    });

    let lastRenderedDate = S.formatDateLocal(new Date());
    function checkDateRollover() {
      const nowDate = S.formatDateLocal(new Date());
      if (nowDate !== lastRenderedDate) {
        lastRenderedDate = nowDate;
        if (currentRoute === 'k2') {
          renderTopbar();
        } else if (['k1', 'k4', 'k5', 'p1', 'p2', 'p3', 'p4'].includes(currentRoute)) {
          render();
        }
      }
    }
    setInterval(checkDateRollover, 60000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkDateRollover();
        if (currentRoute === 'k2') renderK2();
      }
    });

    function renderStorageHealthBanner() {
      const h = S.getStorageHealth();
      let bar = document.getElementById('tm-storage-health-bar');
      const isCorruptOrTxLocked = Boolean(h.loadCorrupted || h.txRecoveryLocked);
      if (h.lastSaveOk && !isCorruptOrTxLocked && !h.loadReadFailed) {
        if (bar) bar.remove();
        return;
      }
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'tm-storage-health-bar';
        bar.style.cssText = 'position:sticky;top:0;z-index:999;background:#FEF2F2;border-bottom:2px solid #FCA5A5;color:#991B1B;padding:10px 14px;font-size:0.84rem;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;';
        document.body.prepend(bar);
      }
      const recInfo = isCorruptOrTxLocked && S.inspectCorruptedRecovery ? S.inspectCorruptedRecovery() : null;
      const canShowUnlock = Boolean(isCorruptOrTxLocked && recInfo && recInfo.canRecoverVerifiedState && !recInfo.validJournalNeedsRetry && !recInfo.isChildOnlyDevice);
      const canShowExport = Boolean(!h.loadReadFailed && isCorruptOrTxLocked && recInfo && recInfo.ok && recInfo.identityValid && recInfo.prefValid && !recInfo.isChildOnlyDevice);
      let recSummary = '';
      let recStateAttr = 'unknown';
      if (recInfo) {
        const lockNote = recInfo.pinLockRemainingSec > 0 ? ` · 복구 PIN 잠금 중 (${recInfo.pinLockRemainingSec}초 남음)` : '';
        if (!recInfo.identityValid || !recInfo.prefValid) {
          recStateAttr = 'identity_corrupted';
          recSummary = ' ([신원·설정 손상] 기기 신원·설정 데이터가 손상되어 보호자 확인을 할 수 없어 잠금 해제와 백업 내보내기가 차단되었어요 — 손상 데이터는 자동 초기화하지 않고 기기 로컬 저장소에 그대로 보존됩니다)';
        } else if (recInfo.validJournalNeedsRetry) {
          recStateAttr = 'valid_journal_retry';
          recSummary = ' (정상 복구 저널이 남아 있어요 — [다시 읽기]로 안전하게 이어서 복구해 주세요)';
        } else if (recInfo.isChildOnlyDevice) {
          recStateAttr = 'child_only_device';
          recSummary = ' ([자녀 전용 기기] 신원 손상이 아니라 보호자 권한이 없는 자녀 전용 기기이므로 잠금 해제와 백업 내보내기가 차단돼요 — 보호자 기기에서 복구해 주세요)';
        } else if (recInfo.canRecoverVerifiedState) {
          recStateAttr = 'recoverable_guardian';
          recSummary = ` (원본 상태·보호자 설정·원장 ${recInfo.summary.coinLedgerCount}건 정상 확인됨${recInfo.requiresGuardianPin ? ' · 보호자 PIN 확인 필요' : ''}${lockNote})`;
        } else {
          recStateAttr = 'state_corrupted_guardian';
          recSummary = ` (원본 상태 일부가 손상되어 자동 잠금 해제가 차단됨 — 보호자 인증 후 백업을 저장해 주세요${lockNote})`;
        }
      }
      bar.setAttribute('data-recovery-state', recStateAttr);
      bar.innerHTML = `
        <div style="font-weight:700;">⚠️ ${esc(h.lastError || '저장 오류가 발생했습니다. 변경 사항이 기기에 저장되지 않았을 수 있어요.')}${esc(recSummary)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${(h.loadReadFailed || isCorruptOrTxLocked) ? `<button type="button" class="btn btn-sm btn-outline" id="btn-storage-reload" style="background:#fff;border-color:#FCA5A5;color:#991B1B;">다시 읽기</button>` : ''}
          ${!isCorruptOrTxLocked && !h.loadReadFailed ? `<button type="button" class="btn btn-sm btn-outline" id="btn-storage-retry" style="background:#fff;border-color:#FCA5A5;color:#991B1B;">다시 저장</button>` : ''}
          ${canShowExport ? `<button type="button" class="btn btn-sm btn-primary" id="btn-storage-export" style="background:#DC2626;border-color:#DC2626;">1) 원본 백업 내보내기</button>` : ''}
          ${canShowUnlock ? `<button type="button" class="btn btn-sm btn-outline" id="btn-storage-unlock" style="background:#fff;border-color:#DC2626;color:#991B1B;font-weight:700;">${recInfo.requiresGuardianPin ? '2) 보호자 PIN 확인 후 복구' : '2) 검증된 상태 복구 및 잠금 해제'}</button>` : ''}
        </div>
      `;
      const reloadBtn = document.getElementById('btn-storage-reload');
      if (reloadBtn) {
        reloadBtn.addEventListener('click', () => {
          const ok = S.retryLoadLocal();
          renderStorageHealthBanner();
          if (ok) {
            showToast('저장소 데이터를 안전하게 다시 불러왔어요!');
            render();
          }
        });
      }
      const retryBtn = document.getElementById('btn-storage-retry');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          const ok = S.retrySaveLocal();
          renderStorageHealthBanner();
          if (ok) showToast('저장에 다시 성공했어요!');
        });
      }
      const expBtn = document.getElementById('btn-storage-export');
      if (expBtn) {
        expBtn.addEventListener('click', () => {
          const info = S.inspectCorruptedRecovery ? S.inspectCorruptedRecovery() : null;
          if (!info || !info.ok || !info.identityValid || !info.prefValid) {
            showToast('보호자·기기 신원 확인에 실패해 백업 내보내기가 차단되었어요. 로컬 원본은 그대로 보존됩니다.');
            return;
          }
          if (info.isChildOnlyDevice) {
            showToast('자녀 전용 기기에서는 원본 복구 백업을 내보낼 수 없어요.');
            return;
          }
          let pinVal = '';
          if (info.requiresGuardianPin) {
            if (info.pinLockRemainingSec > 0) {
              showToast(`보호자 PIN 시도 제한 중입니다 (${info.pinLockRemainingSec}초 후 재시도).`);
              return;
            }
            pinVal = (window.prompt('원본 복구 백업을 내보내려면 보호자 PIN 4자리를 입력해 주세요.') || '').trim();
            if (!pinVal) return;
          }
          const raw = S.exportRawCorruptedBackup(pinVal ? { pin: pinVal } : undefined);
          if (!raw) {
            showToast('보호자 PIN이 일치하지 않거나 현재 상태에서는 백업을 내보낼 수 없어요.');
            return;
          }
          downloadTextFile(`today_mission_recovery_backup_${S.formatDateLocal(new Date())}.json`, raw, 'application/json');
          let excluded = false;
          try { excluded = Boolean(JSON.parse(raw).txJournalExcluded); } catch (_) {}
          showToast(excluded
            ? '복구용 백업을 저장했어요 (비밀값 마스킹됨 · 파싱 불가 손상 저널 원문은 로컬에만 보존되고 내보내기에서 제외됨)'
            : '복구용 백업 파일을 저장했어요 (중첩 비밀값 포함 모두 마스킹됨)');
        });
      }
      const unlockBtn = document.getElementById('btn-storage-unlock');
      if (unlockBtn) {
        unlockBtn.addEventListener('click', () => {
          const info = S.inspectCorruptedRecovery ? S.inspectCorruptedRecovery() : null;
          if (!info || !info.canRecoverVerifiedState || info.validJournalNeedsRetry || info.isChildOnlyDevice) {
            showToast('현재 상태에서는 직접 잠금 해제를 진행할 수 없어요. [다시 읽기] 또는 원본 백업을 이용해 주세요.');
            return;
          }
          if (info.requiresGuardianPin) {
            let modal = document.getElementById('tm-recovery-pin-modal');
            if (modal) modal.remove();
            const initLockSec = Number(info.pinLockRemainingSec) || 0;
            modal = document.createElement('div');
            modal.id = 'tm-recovery-pin-modal';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,0.62);display:flex;align-items:safe center;justify-content:center;padding:16px;overflow-y:auto;';
            modal.innerHTML = `
              <div style="background:#fff;border-radius:16px;max-width:360px;width:100%;padding:20px;box-shadow:0 20px 40px rgba(0,0,0,0.25);color:#1E293B;margin:auto;">
                <div style="font-size:1.05rem;font-weight:800;margin-bottom:6px;">🔐 보호자 PIN 확인</div>
                <div style="font-size:0.84rem;color:#475569;line-height:1.45;margin-bottom:12px;">
                  손상된 복구 저널만 정리하고 원본 상태(가정 ${info.summary.homes}개 · 자녀 ${info.summary.kids}명 · 원장 ${info.summary.coinLedgerCount}건)를 그대로 복구합니다.${info.backupExported ? '' : '<br><strong style="color:#B91C1C;">먼저 [1) 원본 백업 내보내기]를 권장해요.</strong>'}
                </div>
                <input id="tm-recovery-pin-input" type="password" inputmode="numeric" autocomplete="off" placeholder="보호자 PIN 입력" ${initLockSec > 0 ? 'disabled' : ''} style="width:100%;box-sizing:border-box;padding:10px 12px;border:1.5px solid #CBD5E1;border-radius:10px;font-size:1rem;margin-bottom:8px;" />
                <div id="tm-recovery-pin-err" data-lock-remaining-sec="${initLockSec}" style="font-size:0.8rem;color:#DC2626;min-height:18px;margin-bottom:10px;">${initLockSec > 0 ? `보호자 PIN 시도 제한 중입니다 (${initLockSec}초 남음). 잠시 후 다시 시도해 주세요.` : ''}</div>
                <div style="display:flex;gap:8px;justify-content:flex-end;">
                  <button type="button" class="btn btn-sm btn-outline" id="tm-recovery-pin-cancel">취소</button>
                  <button type="button" class="btn btn-sm btn-primary" id="tm-recovery-pin-submit" ${initLockSec > 0 ? 'disabled' : ''} style="background:#DC2626;border-color:#DC2626;">PIN 확인 후 복구</button>
                </div>
              </div>`;
            document.body.appendChild(modal);
            const inp = document.getElementById('tm-recovery-pin-input');
            const errEl = document.getElementById('tm-recovery-pin-err');
            const submitBtn = document.getElementById('tm-recovery-pin-submit');
            if (inp && !inp.disabled) inp.focus();
            document.getElementById('tm-recovery-pin-cancel').addEventListener('click', () => modal.remove());
            submitBtn.addEventListener('click', () => {
              const curInfo = S.inspectCorruptedRecovery ? S.inspectCorruptedRecovery() : null;
              const curLockSec = curInfo ? (Number(curInfo.pinLockRemainingSec) || 0) : 0;
              if (curLockSec > 0) {
                if (errEl) {
                  errEl.setAttribute('data-lock-remaining-sec', String(curLockSec));
                  errEl.textContent = `보호자 PIN 시도 제한 중입니다 (${curLockSec}초 남음). 잠시 후 다시 시도해 주세요.`;
                }
                if (inp) inp.disabled = true;
                submitBtn.disabled = true;
                renderStorageHealthBanner();
                return;
              }
              const pinVal = inp ? inp.value.trim() : '';
              if (!pinVal) { if (errEl) errEl.textContent = '보호자 PIN을 입력해 주세요.'; return; }
              const ok = S.clearCorruptedLock({ pin: pinVal });
              if (ok) {
                modal.remove();
                renderStorageHealthBanner();
                showToast(`보호자 설정과 원장(${info.summary.coinLedgerCount}건)을 보존한 채 안전하게 복구했어요!`);
                render();
              } else {
                const afterInfo = S.inspectCorruptedRecovery ? S.inspectCorruptedRecovery() : null;
                const afterLockSec = afterInfo ? (Number(afterInfo.pinLockRemainingSec) || 0) : 0;
                if (afterLockSec > 0) {
                  if (errEl) {
                    errEl.setAttribute('data-lock-remaining-sec', String(afterLockSec));
                    errEl.textContent = `보호자 PIN 시도 횟수 초과로 잠금 중입니다 (${afterLockSec}초 남음). 잠시 후 다시 시도해 주세요.`;
                  }
                  if (inp) inp.disabled = true;
                  submitBtn.disabled = true;
                  renderStorageHealthBanner();
                } else if (errEl) {
                  errEl.textContent = '보호자 PIN이 일치하지 않아요. 다시 확인해 입력해 주세요.';
                }
              }
            });
            return;
          }
          if (!info.backupExported) {
            const proceedWithout = window.confirm('아직 원본 백업을 내보내지 않았습니다. 먼저 [1) 원본 백업 내보내기]를 권장합니다.\n그래도 검증된 원본 상태(보호자 설정·원장 보존)로 복구를 진행할까요?');
            if (!proceedWithout) return;
          } else {
            const okConfirm = window.confirm(`원본 백업 확인 완료. 손상된 복구 저널만 정리하고 검증된 원본 상태(가정 ${info.summary.homes}개 · 자녀 ${info.summary.kids}명 · 원장 ${info.summary.coinLedgerCount}건)를 그대로 복구할까요?`);
            if (!okConfirm) return;
          }
          const ok = S.clearCorruptedLock();
          renderStorageHealthBanner();
          if (ok) {
            showToast(`보호자 설정과 원장(${info.summary.coinLedgerCount}건)을 보존한 채 안전하게 복구했어요!`);
            render();
          } else {
            showToast('원본 검증 또는 잠금 해제에 실패했어요. 원본 백업을 먼저 저장해 주세요.');
          }
        });
      }
    }

    window.addEventListener('tm:storage-error', (ev) => {
      renderStorageHealthBanner();
      const msg = (ev && ev.detail && ev.detail.message) || '기기 저장 오류가 발생했어요! 백업 파일을 저장해 주세요';
      showToast(msg);
    });
    renderStorageHealthBanner();

    window.addEventListener('online', () => {
      const kid = activeKidId ? S.getKid(activeKidId) : null;
      const hid = (kid && kid.home_id) || activeParentHomeId || pref.lockedHomeId;
      if (currentRoute === 'k5') renderK5();
      renderTopbar();
      if (hid && S.canSync(hid)) S.sync(hid).then(() => { renderTopbar(); if (currentRoute === 'k5') renderK5(); }).catch(() => {});
    });
    window.addEventListener('offline', () => {
      renderTopbar();
      if (currentRoute === 'k5') renderK5();
    });

    const initKid = activeKidId ? S.getKid(activeKidId) : null;
    const initHome = (initKid && initKid.home_id) || pref.lockedHomeId;
    if (initHome && S.canSync(initHome)) {
      S.sync(initHome).then((r) => { if (r && r.ok) render(); }).catch(() => {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
