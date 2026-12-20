/* 사주 매치 · 정적 글 페이지 공통 동작
   1) 상단 '← 이전' 버튼: 같은 사이트 안에 이전 화면이 있으면 그 화면으로,
      검색 결과 등 외부에서 바로 들어온 경우에는 사주 매치 홈(/)으로 이동한다.
   2) 목차·본문 안쪽 링크(#...)는 스크롤만 하고 브라우저 뒤로가기 기록을 쌓지 않는다.
      (목차를 누른 뒤 리턴을 눌렀을 때 글 안의 이전 목차로 가지 않고 이전 페이지로 돌아가도록.) */
(function () {
  'use strict';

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
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
