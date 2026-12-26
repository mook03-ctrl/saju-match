/* 정적 글의 'Google로 로그인' 버튼용 얇은 래퍼 (signin-widget.js v3)
 *  - account.js 의 Google 로그인을 그대로 쓴다(팝업 우선, 막히면 같은 탭 redirect).
 *  - redirect 로 돌아온 경우 getRedirectResult 로 결과를 확인한다. */
import { getApps } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getAuth, getRedirectResult } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import { signInWithGoogle, googleAuthErrorMessage } from "./account.js?v=3";

export async function startGoogleSignIn() {
  const user = await signInWithGoogle({
    beforeRedirect: () => {
      try { sessionStorage.setItem("sajuGoogleRedirectPending", "1"); } catch (_) { /* ignore */ }
    }
  });
  if (user) {
    try { sessionStorage.removeItem("sajuGoogleRedirectPending"); } catch (_) { /* ignore */ }
  }
  return user;
}

export async function resumeRedirect() {
  try {
    const app = getApps()[0];
    if (!app) return null;
    const auth = getAuth(app);
    const res = await getRedirectResult(auth);
    return (res && res.user) ? res.user : null;
  } catch (e) {
    console.warn("google redirect result skipped:", e?.code || e);
    return null;
  }
}

export { googleAuthErrorMessage };
