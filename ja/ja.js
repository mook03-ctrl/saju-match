/* ============================================================
 * 四柱推命マッチ · 日本語ページ共通モジュール (ja.js v2)
 *  1) 言語の記憶: 日本語ページを見たら「日本語」を選んだものとして保存する。
 *     (ルート / の自動振り分けは localStorage 'sajuSiteLang' を優先する)
 *  2) 「Googleでログイン」ボタン: signin-widget.js (account.js) の
 *     Googleログインをそのまま使い、完了したら韓国語トップの #pair を開く。
 *  - 既存の quick-nav.js は読み込まない (redirect 結果の二重処理を避けるため)。
 * ============================================================ */

const NEXT_URL = '/#pair';
const LANG_KEY = 'sajuSiteLang';

/* ---------- 言語の記憶 ---------- */
try {
  localStorage.setItem(LANG_KEY, 'ja');
  const q = new URLSearchParams(location.search);
  if (q.get('lang') === 'ja' && history.replaceState) {
    history.replaceState(null, '', location.pathname + location.hash);
  }
} catch (_) { /* ignore */ }

/* ---------- Google ログイン ---------- */
const JA_ERRORS = {
  'auth/popup-closed-by-user': 'Googleのログイン画面が閉じられたため、キャンセルされました。もう一度お試しください。',
  'auth/cancelled-popup-request': 'Googleのログイン画面が閉じられたため、キャンセルされました。もう一度お試しください。',
  'auth/unauthorized-domain': 'このアドレスではGoogleログインを使えません。saju-match.com の公式アドレスからもう一度お試しください。',
  'auth/network-request-failed': 'ネットワーク接続を確認して、もう一度お試しください。',
  'auth/operation-not-allowed': 'Googleログインがまだ設定されていません。',
  'auth/too-many-requests': 'しばらくしてからもう一度お試しください。'
};

function jaErrorMessage(err) {
  const code = (err && err.code) || '';
  return JA_ERRORS[code] || 'Googleログインに失敗しました。しばらくしてからもう一度お試しください。';
}

const buttons = document.querySelectorAll('[data-ja-google]');
buttons.forEach((btn) => {
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    const wrap = btn.closest('.ja-google-wrap');
    const msg = wrap ? wrap.querySelector('[data-ja-google-msg]') : null;
    const label = btn.querySelector('[data-ja-google-label]');
    btn.disabled = true;
    if (label) label.textContent = 'Googleのログイン画面を開いています…';
    if (msg) { msg.hidden = true; msg.textContent = ''; msg.classList.remove('is-error'); }
    let mod = null;
    try {
      mod = await import('/signin-widget.js?v=3');
      const user = await mod.startGoogleSignIn();
      if (!user) return; // 同じタブのリダイレクトで移動中
      if (msg) { msg.hidden = false; msg.textContent = 'ログインしました。相性ページへ移動します…'; }
      location.href = NEXT_URL;
    } catch (err) {
      if (msg) {
        msg.hidden = false;
        msg.classList.add('is-error');
        msg.textContent = jaErrorMessage(err);
      }
      if (label) label.textContent = 'Googleでログイン';
      btn.disabled = false;
    }
  });
});

/* 同じタブのリダイレクトから戻ってきた場合 */
(async () => {
  let pending = false;
  try { pending = sessionStorage.getItem('sajuGoogleRedirectPending') === '1'; } catch (_) { pending = false; }
  if (!pending) return;
  try {
    const mod = await import('/signin-widget.js?v=3');
    const user = await mod.resumeRedirect();
    try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (_) { /* ignore */ }
    if (user) location.replace(NEXT_URL);
  } catch (_) {
    try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (__) { /* ignore */ }
  }
})();
