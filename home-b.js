/* ============================================================
   사주매치 · 홈 시안 B (2026-12-30) 동작 스크립트
   - 홈 화면(#input-section) 활성 상태에 맞춰 body.hb-home-active 를 켠다
     (하단 5탭 바 · 풀블리드 홈 스타일은 이 클래스로만 켜진다).
   - 하단 설정 탭 → 설정 바텀 시트(계정·언어·저장 기록)
   - 헤더 우상단 로그인 아이콘 → 로그인 모달(Google·카카오·이메일 / 로그인 상태면 내 계정·로그아웃) — app.js 가 연결
   - 하단 공유 탭 → Web Share API, 안 되면 링크 복사 + 토스트
   - '시간 모름' 체크 → 태어난 시간 입력칸 잠금/해제
   - 헤드라인 위 날짜를 오늘 날짜로
   ※ 사주 계산·화면 전환·로그인은 기존 app.js / account.js 그대로 사용한다.
   ============================================================ */
(function () {
    'use strict';

    function $(id) { return document.getElementById(id); }

    /* ── 1) 홈 활성 클래스 ─────────────────────────────────── */
    var inputSection = $('input-section');
    function syncHomeState() {
        var on = !!(inputSection && inputSection.classList.contains('active'));
        document.body.classList.toggle('hb-home-active', on);
    }
    if (inputSection) {
        try { new MutationObserver(syncHomeState).observe(inputSection, { attributes: true, attributeFilter: ['class'] }); } catch (_) { /* ignore */ }
    }
    syncHomeState();

    /* ── 2) 오늘 날짜 (12월 30일 수요일) ───────────────────── */
    (function setTodayDate() {
        var el = $('hb-today-date');
        if (!el) return;
        try {
            var d = new Date();
            var days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
            el.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + days[d.getDay()];
        } catch (_) { /* ignore */ }
    })();

    /* ── 3) 시간 모름 체크 ─────────────────────────────────── */
    var timeUnknown = $('user-time-unknown');
    var timeInput = $('user-time');
    function syncTimeUnknown() {
        if (!timeUnknown || !timeInput) return;
        var row = timeInput.closest ? timeInput.closest('.hb-time-row') : null;
        if (timeUnknown.checked) {
            timeInput.value = '';
            timeInput.disabled = true;
            timeInput.placeholder = '시간 모름';
            timeInput.removeAttribute('required');
            if (row) row.classList.add('is-unknown');
        } else {
            timeInput.disabled = false;
            timeInput.placeholder = '예: 1430';
            timeInput.setAttribute('required', '');
            if (row) row.classList.remove('is-unknown');
        }
    }
    if (timeUnknown) {
        timeUnknown.addEventListener('change', syncTimeUnknown);
        syncTimeUnknown();
    }

    /* ── 4) 토스트 ─────────────────────────────────────────── */
    var toastEl = null, toastTimer = null;
    function showToast(msg) {
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.className = 'hb-toast';
            toastEl.setAttribute('role', 'status');
            toastEl.setAttribute('aria-live', 'polite');
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.classList.add('is-show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 2200);
    }

    /* ── 5) 설정 바텀 시트 ────────────────────────────────── */
    var sheet = $('hb-sheet');
    var panel = sheet ? sheet.querySelector('.hb-sheet-panel') : null;
    var lastFocus = null;
    function openSheet() {
        if (!sheet) return;
        lastFocus = document.activeElement;
        sheet.classList.add('is-open');
        sheet.setAttribute('aria-hidden', 'false');
        document.body.classList.add('hb-sheet-open');
        if (panel) { try { panel.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
    }
    function closeSheet() {
        if (!sheet || !sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        sheet.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('hb-sheet-open');
        if (lastFocus && typeof lastFocus.focus === 'function') { try { lastFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
        lastFocus = null;
    }
    function isSheetOpen() { return !!(sheet && sheet.classList.contains('is-open')); }

    ['hb-tab-settings'].forEach(function (id) {
        var b = $(id);
        if (b) b.addEventListener('click', openSheet);
    });
    var closeBtn = $('hb-sheet-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSheet);
    if (sheet) {
        var scrim = sheet.querySelector('.hb-sheet-scrim');
        if (scrim) scrim.addEventListener('click', closeSheet);
    }
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' || e.key === 'Esc') closeSheet();
    });

    /* ── 6) 하단 5탭 — 홈 · 만세력 · 매칭(링크) · 공유 · 설정 ───── */
    var homeTab = $('hb-tab-home');
    if (homeTab) {
        homeTab.addEventListener('click', function () {
            try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { window.scrollTo(0, 0); }
        });
    }

    function fallbackCopy(text) {
        try {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.top = '-1000px';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, text.length);
            var ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return ok;
        } catch (_) { return false; }
    }
    function copyLink(url) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(url).then(function () { return true; }).catch(function () { return fallbackCopy(url); });
        }
        return Promise.resolve(fallbackCopy(url));
    }
    var shareTab = $('hb-tab-share');
    if (shareTab) {
        shareTab.addEventListener('click', function () {
            var url = location.origin + '/';
            var payload = { title: '사주매치 — 오늘의 흐름을 사주로', text: '생년월일과 태어난 시간으로 오늘의 운세·내 사주·궁합을 무료로 확인해 보세요.', url: url };
            if (navigator.share) {
                navigator.share(payload).then(function () {
                    showToast('공유 창을 열었어요');
                }).catch(function (err) {
                    if (err && err.name === 'AbortError') return;
                    copyLink(url).then(function (ok) { showToast(ok ? '링크를 복사했어요' : '주소창의 주소를 복사해 주세요'); });
                });
                return;
            }
            copyLink(url).then(function (ok) { showToast(ok ? '링크를 복사했어요' : '주소창의 주소를 복사해 주세요'); });
        });
    }

    /* ── 7) 저장 기록 — 이 브라우저의 최근 입력 지우기 ────── */
    var clearBtn = $('hb-clear-saved');
    if (clearBtn) {
        clearBtn.addEventListener('click', function () {
            var msg = $('hb-clear-status');
            var removed = false;
            try {
                removed = !!(sessionStorage.getItem('sajuMatchLastInput') || sessionStorage.getItem('sajuManseryeokLast'));
                sessionStorage.removeItem('sajuMatchLastInput');
                sessionStorage.removeItem('sajuManseryeokLast');
            } catch (_) { /* ignore */ }
            var nameEl = $('user-name');
            if (nameEl) nameEl.value = '';
            var yEl = $('user-dob-y'), mEl = $('user-dob-m'), dEl = $('user-dob-d');
            if (yEl) { yEl.value = ''; yEl.dispatchEvent(new Event('input', { bubbles: true })); }
            if (mEl) { mEl.value = ''; mEl.dispatchEvent(new Event('change', { bubbles: true })); }
            if (dEl) { dEl.value = ''; dEl.dispatchEvent(new Event('change', { bubbles: true })); }
            if (timeUnknown) { timeUnknown.checked = false; timeUnknown.dispatchEvent(new Event('change', { bubbles: true })); }
            if (timeInput) timeInput.value = '';
            document.querySelectorAll('#saju-form .is-need').forEach(function (el) { el.classList.remove('is-need'); });
            if (msg) {
                msg.textContent = removed ? '이 브라우저에 남아 있던 최근 입력을 지웠어요.' : '지울 최근 입력이 없어요. 입력칸을 비웠어요.';
                clearTimeout(msg._t);
                msg._t = setTimeout(function () { msg.textContent = ''; }, 4000);
            }
            showToast(removed ? '최근 입력을 지웠어요' : '입력칸을 비웠어요');
        });
    }
})();
