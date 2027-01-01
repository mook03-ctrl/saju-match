/* 사주 매치 · 정적 글 페이지 공통 동작
   1) 상단 '← 이전' 버튼: 같은 사이트 안에 이전 화면이 있으면 그 화면으로,
      검색 결과 등 외부에서 바로 들어온 경우에는 사주 매치 홈(/)으로 이동한다.
   2) 목차·본문 안쪽 링크(#...)는 스크롤만 하고 브라우저 뒤로가기 기록을 쌓지 않는다.
      (목차를 누른 뒤 리턴을 눌렀을 때 글 안의 이전 목차로 가지 않고 이전 페이지로 돌아가도록.)
   3) 정적 글 하단에 'Google 로그인 한 번이면 다음부터 생년월일 입력 없이 바로 조회 +
      상대방 궁합 무료 열람' 안내와 원클릭 Google 로그인 버튼을 붙인다.
      (로그인 모듈 signin-widget.js 는 버튼을 누를 때만 불러와 글 읽기를 방해하지 않는다.) */
(function () {
  'use strict';

  var GOOGLE_LOGO = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  function cameFromSameSite() {
    try {
      if (!document.referrer) return false;
      return new URL(document.referrer).origin === location.origin;
    } catch (e) {
      return false;
    }
  }

  function goBackSmart() {
    if (cameFromSameSite() && history.length > 1) {
      history.back();
    } else {
      location.href = '/';
    }
  }

  /* 정적 글 하단 Google 로그인 유도 박스 */
  function injectLoginPromo() {
    if (!document.querySelector('article')) return false;
    if (document.querySelector('.qn-login-promo')) return true;
    var box = document.createElement('section');
    box.className = 'qn-login-promo';
    box.setAttribute('aria-label', 'Google 로그인 안내');
    box.innerHTML =
      '<span class="qlp-kicker">✨ 가입비 0원 · Google 로그인 무료</span>' +
      '<strong class="qlp-title">무료 인연 매칭 + 내 사주·2027 목표 자동 저장</strong>' +
      '<p class="qlp-desc">한 번만 눌러 두면 생년월일 다시 칠 필요 없이 <b>오늘 운세·낮사밤사·상대방 궁합·2027 목표</b>가 계정에 자동 저장되고, 나와 궁합 맞는 <b>운명의 사랑 매칭</b>을 무료로 시작할 수 있어요. 비회원도 직접 입력하면 내 사주·외모·이상형은 그대로 무료예요.</p>' +
      '<p class="qlp-trust" style="margin:0 0 0.5rem;font-size:0.68rem;font-weight:600;color:#64748b;line-height:1.5;">🔒 비밀번호 입력·저장 없음 · Google 공식 인증만 사용</p>' +
      '<button type="button" class="qn-login-btn" data-qn-google>' + GOOGLE_LOGO + '<span>Google로 무료 로그인</span></button>' +
      '<p class="qn-login-msg" data-qn-google-msg hidden role="status"></p>';
    var related = document.querySelector('.qn-related');
    if (related && related.parentNode) related.parentNode.insertBefore(box, related);
    else {
      var art = document.querySelector('article');
      if (art && art.parentNode) art.parentNode.insertBefore(box, art.nextSibling);
    }
    var btn = box.querySelector('[data-qn-google]');
    var msg = box.querySelector('[data-qn-google-msg]');
    btn.addEventListener('click', async function () {
      if (btn.disabled) return;
      var label = btn.querySelector('span');
      btn.disabled = true;
      if (label) label.textContent = '구글 로그인 창을 여는 중…';
      if (msg) { msg.hidden = true; msg.textContent = ''; }
      var mod = null;
      try {
        try { var acc = await import('/account.js?v=7'); acc.trackLoginCta('article_login_promo', location.pathname); } catch (_) { /* ignore */ }
        mod = await import('/signin-widget.js?v=4');
        var user = await mod.startGoogleSignIn();
        if (!user) return; // 같은 탭 redirect 로 이동 중
        // 로그인 완료 — 저장된 내 사주가 있으면 홈에서 #fortune 결과가 바로 열린다
        location.href = '/#fortune';
      } catch (err) {
        if (msg) {
          msg.hidden = false;
          msg.textContent = mod ? mod.googleAuthErrorMessage(err) : '구글 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.';
        }
        btn.disabled = false;
        if (label) label.textContent = 'Google로 무료 로그인';
      }
    });
    return true;
  }

  /* 같은 탭 redirect 로 돌아온 경우: 로그인 결과를 확인하고 저장된 사주가 있으면 홈 운세로 이동 */
  function resumeGoogleRedirect() {
    var pending = false;
    try { pending = sessionStorage.getItem('sajuGoogleRedirectPending') === '1'; } catch (e) { pending = false; }
    if (!pending) return;
    import('/signin-widget.js?v=4').then(function (mod) {
      return mod.resumeRedirect();
    }).then(function (user) {
      try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (e) { /* ignore */ }
      if (user) location.replace('/#fortune');
    }).catch(function () {
      try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (e) { /* ignore */ }
    });
  }

  /* 이메일 1회용 로그인 링크로 돌아온 경우: account.js 가 로그인을 완료한다 */
  function resumeEmailLink() {
    var hasLink = false;
    try { hasLink = /[?&]oobCode=/.test(location.search); } catch (e) { hasLink = false; }
    if (!hasLink) return;
    import('/account.js?v=7').then(function (mod) {
      return mod.resumeEmailSignInLink();
    }).catch(function () { /* ignore */ });
  }

  function init() {
    var backBtns = document.querySelectorAll('[data-qn-back]');
    for (var i = 0; i < backBtns.length; i++) {
      backBtns[i].addEventListener('click', function (e) {
        e.preventDefault();
        goBackSmart();
      });
    }

    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a) return;
      var href = a.getAttribute('href');
      if (!href || href.length < 2) return;
      var id;
      try { id = decodeURIComponent(href.slice(1)); } catch (err) { id = href.slice(1); }
      var target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try { history.replaceState(history.state, '', '#' + encodeURIComponent(id)); } catch (err2) { /* ignore */ }
    });

    injectLoginPromo();
    resumeEmailLink();
    resumeGoogleRedirect();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
