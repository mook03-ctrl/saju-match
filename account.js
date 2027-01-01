/* ============================================================
 * 사주매치 · Google 계정 연결 공통 모듈 (account.js v3)
 *  - 홈(#pair 궁합·내 사주 보기·외모 이상형)과 정적 글의 'Google로 로그인' 버튼이 함께 쓴다.
 *  - Firebase Auth(Google 원클릭 로그인) + 이미 저장된 내 사주 불러오기/저장.
 *      · 같은 기기: localStorage 'sajuMatchSavedProfile:{uid}' 에 이름·성별·생년월일·시간 저장
 *      · 다른 기기·재방문: Firestore match_private/{uid} (기존 매칭 비공개 문서: birthDate·birthTime)
 *        와 match_profiles/{uid} (있다면 nickname·gender) 에서 이어 불러온다.
 *  - Firestore 규칙(이메일 인증 회원 본인만 읽기/쓰기)에 맞춰 실패해도 localStorage 저장은 유지한다.
 *  - v2: 어느 페이지에서 Google 로그인해도 /admin/ '매칭 회원가입' 목록에 남도록
 *        match_users/{uid} 최소 기록(uid·email·emailVerified·createdAt·updatedAt)을 함께 동기화한다.
 *  - v3: GA4 로그인 전환 이벤트(trackLoginCta · login_cta_click / login_success)와
 *        로그아웃(signOutGoogle)을 추가. 비밀번호는 어디에도 입력·저장하지 않고 Google 공식 인증만 쓴다.
 *  - v4: ① 인앱 브라우저(인스타그램·페이스북·카카오톡 등) 감지 → Google 로그인 대신 외부 브라우저 안내 시트
 *          (login_inapp_blocked) ② 로그인 실패 계측 login_error · 상황별 에러 문구
 *          ③ 이메일 1회용 로그인 링크(Firebase Email Link · 비밀번호 없음) — 인앱에서도 바로 로그인
 *          (login_email_link_sent / login_success method: email_link). 비밀번호는 여전히 입력·저장하지 않는다.
 *  - v5: 사주매치 Android 앱(v1.0.5+)의 네이티브 Google 로그인(Credential Manager) 브리지.
 *          앱 WebView(__sajuNativeBridge.isNative && platform==='android')일 때만 signInWithGoogle() 이
 *          네이티브 계정 선택 결과(ID 토큰)를 window.__sajuAuthBridge.signInWithGoogleIdToken(idToken) 로 받아
 *          Firebase signInWithCredential 로 세션을 만든다. 웹 브라우저 동작은 한 글자도 바뀌지 않는다.
 *  - v6: 카카오 로그인 — 웹은 Kakao JS SDK authorize(리다이렉트 → code) → Worker(/auth/kakao) →
 *          Firebase signInWithCustomToken, 앱(Android v1.0.7+)은 __sajuNativeBridge.signInWithKakaoNative()
 *          → 카카오톡/카카오계정 로그인 → customToken → window.__sajuAuthBridge.signInWithKakaoCustomToken().
 * ============================================================ */

import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, setPersistence, browserLocalPersistence,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut,
  sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink,
  linkWithCredential, EmailAuthProvider, signInWithCredential, signInWithCustomToken
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp,
  collection, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBUqe-XAbE1XkUh0i511LJ82emllR1AAFQ",
  authDomain: "tellmescret.firebaseapp.com",
  projectId: "tellmescret",
  storageBucket: "tellmescret.firebasestorage.app",
  messagingSenderId: "373304860236",
  appId: "1:373304860236:web:f70646ad6e4c0f68361ee9"
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
try { auth.languageCode = "ko"; } catch (_) { /* ignore */ }

const PROFILE_PREFIX = "sajuMatchSavedProfile:";
let currentUser = null;
let redirectChecked = false;

function isValidDobStr(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return false;
  const [y, m, d] = str.split("-").map(Number);
  if (y < 1900 || y > new Date().getFullYear()) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function normalizeProfile(p) {
  if (!p || typeof p !== "object") return null;
  const name = String(p.name || "").trim().slice(0, 20);
  const gender = (p.gender === "female" || p.gender === "f" || p.gender === "여성") ? "female"
    : ((p.gender === "male" || p.gender === "m" || p.gender === "남성") ? "male" : "");
  const dob = isValidDobStr(p.dob) ? p.dob : "";
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time || "") ? p.time : "";
  return { name, gender, dob, time };
}
function isCompleteProfile(p) {
  return !!(p && p.name && p.gender && p.dob && p.time);
}

/* ---------- 기기 저장(localStorage) ---------- */
function readLocalProfile(uid) {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(PROFILE_PREFIX + uid);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.uid !== uid) return null;
    const p = normalizeProfile(data);
    return isCompleteProfile(p) ? p : null;
  } catch (_) { return null; }
}
function writeLocalProfile(uid, profile) {
  if (!uid) return;
  try {
    localStorage.setItem(PROFILE_PREFIX + uid, JSON.stringify({ uid, ...profile, savedAt: Date.now() }));
  } catch (_) { /* ignore */ }
}

/* ---------- 저장된 내 사주 불러오기 ---------- */
export async function loadSavedProfile(user) {
  if (!user || !user.uid) return null;
  let prof = readLocalProfile(user.uid) || { name: "", gender: "", dob: "", time: "" };

  // 1) Firestore match_private/{uid} — 생년월일·출생시간 (기존 매칭 비공개 문서와 같은 자리)
  if (!prof.dob || !prof.time) {
    try {
      const snap = await getDoc(doc(db, "match_private", user.uid));
      if (snap.exists()) {
        const d = snap.data() || {};
        if (!prof.dob && isValidDobStr(d.birthDate)) prof.dob = d.birthDate;
        if (!prof.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(d.birthTime || "")) prof.time = d.birthTime;
      }
    } catch (e) { console.warn("saved profile (private) load skipped:", e?.code || e); }
  }
  // 2) match_profiles/{uid} — 매칭 프로필이 있으면 닉네임·성별로 이름·성별 보강
  if (!prof.name || !prof.gender) {
    try {
      const snap = await getDoc(doc(db, "match_profiles", user.uid));
      if (snap.exists()) {
        const d = snap.data() || {};
        if (!prof.name && d.nickname) prof.name = String(d.nickname).slice(0, 20);
        if (!prof.gender && (d.gender === "male" || d.gender === "female")) prof.gender = d.gender;
      }
    } catch (e) { console.warn("saved profile (public) load skipped:", e?.code || e); }
  }
  // 3) 이름이 비어 있으면 Google 계정 이름
  if (!prof.name && user.displayName) prof.name = String(user.displayName).trim().slice(0, 20);

  prof = normalizeProfile(prof);
  const complete = isCompleteProfile(prof);
  if (complete) writeLocalProfile(user.uid, prof);
  return complete ? prof : null;
}

/* ---------- 내 사주 저장(Google 로그인 회원만) ---------- */
export async function saveSavedProfile(user, input) {
  if (!user || !user.uid) return false;
  const p = normalizeProfile(input);
  if (!isCompleteProfile(p)) return false;
  writeLocalProfile(user.uid, p);
  // Firestore match_private/{uid} 에 생년월일·출생시간 동기화 (기존 매칭 비공개 문서와 같은 형식)
  try {
    const ref = doc(db, "match_private", user.uid);
    let existing = null;
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) existing = snap.data() || {};
    } catch (_) { /* 읽기 실패 시 새로 쓴다 */ }
    await setDoc(ref, {
      uid: user.uid,
      birthDate: p.dob,
      birthTime: p.time,
      contacts: existing && existing.contacts ? existing.contacts : null,
      updatedAt: serverTimestamp()
    });
  } catch (e) { console.warn("saved profile firestore sync skipped:", e?.code || e); }
  return true;
}

/* ---------- 로그인 상태 ---------- */
export function getCurrentUser() { return currentUser; }

/* ---------- 회원가입 기록 match_users/{uid} ----------
 *  /matching/ 밖에서 Google 로그인해도 /admin/ '매칭 회원가입' 목록에 보이도록
 *  같은 형식(uid·email·emailVerified·createdAt·updatedAt)의 최소 기록만 남긴다.
 *  firestore.rules match_users.validSignupFields 와 같은 조건(이메일·인증 여부는 Auth 토큰 값과 일치,
 *  updatedAt·createdAt 은 serverTimestamp)을 그대로 따른다. 공개 프로필(match_profiles)에는 이메일을 넣지 않는다. */
const SIGNUP_SYNC_KEY = "sajuSignupRecordSynced:";
const signupSyncMem = new Set();

async function syncSignupRecord(user) {
  if (!user || !user.uid || !user.email) return false;
  if (signupSyncMem.has(user.uid)) return false;
  try {
    if (sessionStorage.getItem(SIGNUP_SYNC_KEY + user.uid) === "1") { signupSyncMem.add(user.uid); return false; }
  } catch (_) { /* ignore */ }
  try {
    let verified = !!user.emailVerified;
    try {
      let tr = await user.getIdTokenResult();
      let claim = !!(tr && tr.claims && tr.claims.email_verified === true);
      if (tr && tr.claims && tr.claims.email_verified !== user.emailVerified) {
        // 캐시된 토큰의 인증 클레임이 Auth 상태와 어긋나면 최신 토큰으로 맞춘다(규칙이 토큰 값을 요구)
        await user.getIdToken(true);
        tr = await user.getIdTokenResult();
        claim = !!(tr && tr.claims && tr.claims.email_verified === true);
      }
      verified = claim;
    } catch (_) { /* 토큰 확인 실패 시 user.emailVerified 사용 */ }

    const ref = doc(db, "match_users", user.uid);
    let snap = null;
    try { snap = await getDoc(ref); } catch (_) { snap = null; }
    if (!snap || !snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email,
        emailVerified: verified,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      const prev = snap.data() || {};
      if (prev.email !== user.email || prev.emailVerified !== verified) {
        await setDoc(ref, {
          uid: user.uid, email: user.email, emailVerified: verified, updatedAt: serverTimestamp()
        }, { merge: true });
      }
    }
    signupSyncMem.add(user.uid);
    try { sessionStorage.setItem(SIGNUP_SYNC_KEY + user.uid, "1"); } catch (_) { /* ignore */ }
    return true;
  } catch (e) {
    console.warn("signup record sync skipped:", e && e.code ? e.code : e);
    return false;
  }
}

/* ---------- GA4 로그인 전환 이벤트 ----------
 *  · 버튼 클릭:   gtag('event', 'login_cta_click', { location, page })
 *  · 로그인 성공: gtag('event', 'login_success',  { method: 'google', location })
 *  location 은 'home_login_box' · 'goals_soft_unlock' · 'adult_gate_secret' 처럼
 *  어느 유도 지점에서 로그인을 시작했는지 구분하는 값이다. */
const LOGIN_CTA_KEY = "sajuLoginCtaPending";
const LOGIN_CTA_TTL_MS = 10 * 60 * 1000;
let loginCtaMem = null;

function gtagLoginEvent(name, params) {
  try {
    if (typeof window !== "undefined" && typeof window.gtag === "function") window.gtag("event", name, params);
  } catch (_) { /* ignore */ }
}

/* 로그인 유도 버튼 클릭 — 클릭 이벤트를 보내고, 로그인 성공 시 location 을 되짚을 수 있게 남겨 둔다 */
export function trackLoginCta(locationId, page) {
  const loc = String(locationId || "google_login");
  const pg = String(page || (typeof location !== "undefined" ? location.pathname : "/"));
  loginCtaMem = { location: loc, page: pg, at: Date.now() };
  try { sessionStorage.setItem(LOGIN_CTA_KEY, JSON.stringify(loginCtaMem)); } catch (_) { /* ignore */ }
  gtagLoginEvent("login_cta_click", { location: loc, page: pg });
}

function readPendingCta() {
  if (loginCtaMem) return loginCtaMem;
  try {
    const raw = sessionStorage.getItem(LOGIN_CTA_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !p.location) return null;
    if (Date.now() - (Number(p.at) || 0) > LOGIN_CTA_TTL_MS) return null;
    return p;
  } catch (_) { return null; }
}
function clearPendingCta() {
  loginCtaMem = null;
  try { sessionStorage.removeItem(LOGIN_CTA_KEY); } catch (_) { /* ignore */ }
}

/* 로그인 성공 — 마지막으로 누른 유도 지점(location)을 함께 보낸다 */
export function trackLoginSuccess(locationId) {
  const p = readPendingCta();
  const loc = String(locationId || (p && p.location) || "google_login");
  gtagLoginEvent("login_success", { method: "google", location: loc });
  clearPendingCta();
}

/* 팝업·리다이렉트·복원 어느 경로로 로그인됐어도, 직전에 누른 유도 버튼이 있으면 login_success 1회 전송 */
let loginSuccessUid = null;
let emailLinkInProgress = false; // 이메일 링크 로그인은 completeEmailSignInLink 가 직접 login_success(method: email_link) 를 보낸다
function maybeTrackLoginSuccess(u) {
  if (emailLinkInProgress) return;
  if (!u || !u.uid) return;
  const p = readPendingCta();
  if (!p) return;
  if (loginSuccessUid === u.uid + "|" + p.at) return;
  loginSuccessUid = u.uid + "|" + p.at;
  trackLoginSuccess(p.location);
}

/* 이 모듈을 불러온 어느 페이지에서든 Google·카카오 로그인(팝업·리다이렉트·복원)이 끝나면 1회 동기화 */
onAuthStateChanged(auth, (u) => {
  if (!u) {
    try { if (hasMatchBadgeHost()) refreshMatchBadge(null); } catch (_) { /* ignore */ }
    try { notifyNativeAuth(null); } catch (_) { /* ignore */ }
    return;
  }
  syncSignupRecord(u);
  maybeTrackLoginSuccess(u);
  try { refreshMatchBadge(u); } catch (_) { /* ignore */ }
  try { notifyNativeAuth(u); } catch (_) { /* ignore */ }
});

/* 로그아웃 시 함께 비우는 임시·타인 조회 키 — 다른 사람 정보가 기기에 남지 않게 한다.
 *  · 로컬: 계정별 저장 사주(sajuMatchSavedProfile:*) + 페이지별 '지난번 입력' 사주
 *  · 세션: 홈·궁합·만세력 마지막 입력, 초안, 미리 채움, 비밀 해석 열람 기록 */
const LOOKUP_LOCAL_KEYS = ["sajuSeun2027Last", "sajuGoals2027Last", "sajuLoveGuideLast", "sajuDestinyLast"];
const LOOKUP_SESSION_KEYS = [
  "sajuMatchLastInput", "sajuMatchPairDraft", "sajuMatchPairPending", "sajuMatchPairGuest",
  "sajuManseryeokLast", "sajuMatchPrefill", "sajuAdultGatePending", "sajuNobleUnlocked:v1",
  "sajuSearchLogRecent_v1"
];
export function clearAccountLookupStorage() {
  try {
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(PROFILE_PREFIX) === 0) drop.push(k);
    }
    drop.forEach((k) => localStorage.removeItem(k));
    LOOKUP_LOCAL_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch (_) { /* ignore */ }
  try {
    LOOKUP_SESSION_KEYS.forEach((k) => sessionStorage.removeItem(k));
    const dropS = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.indexOf(SIGNUP_SYNC_KEY) === 0) dropS.push(k);
    }
    dropS.forEach((k) => sessionStorage.removeItem(k));
  } catch (_) { /* ignore */ }
}

/* Google 로그아웃 — 비밀번호를 따로 두지 않으므로 언제든 이 한 번으로 로그아웃된다 */
export async function signOutGoogle() {
  try {
    await signOut(auth);
    currentUser = null;
    clearAccountLookupStorage();
    return true;
  } catch (e) {
    console.warn("google sign-out skipped:", e?.code || e);
    return false;
  }
}

/* redirect 로그인 결과 확인 + 첫 로그인 상태 대기 */
export function initAccount() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (u) => { if (!settled) { settled = true; resolve(u || null); } };
    if (!redirectChecked) {
      redirectChecked = true;
      getRedirectResult(auth).then((res) => { if (res && res.user) syncSignupRecord(res.user); }).catch((e) => {
        console.warn("google redirect result skipped:", e?.code || e);
      });
    }
    onAuthStateChanged(auth, (u) => {
      currentUser = u || null;
      finish(currentUser);
    });
    setTimeout(() => finish(currentUser), 6000);
  });
}

/* 로그인 상태 변화 구독 */
export function onAccountChange(cb) {
  return onAuthStateChanged(auth, (u) => {
    currentUser = u || null;
    try { cb(currentUser); } catch (_) { /* ignore */ }
  });
}

/* ============================================================
 * v4-A) 인앱 브라우저 감지 · 외부 브라우저 안내 시트 · 이메일 1회용 로그인 링크
 *  - 인스타그램·페이스북·카카오톡·라인·네이버 등 앱 안 WebView 에서는 Google OAuth 가 정책상
 *    막혀(403 disallowed_useragent) 로그인이 끝나지 않는다. 그래서 인앱 UA 에서는 팝업을 열지 않고
 *    안내 시트를 띄운다: ① 외부 브라우저로 열기(Android intent:// · iOS x-safari-https://) + 링크 복사
 *    ② 이메일로 1회용 로그인 링크 받기(Firebase Email Link · 인앱에서도 바로 로그인).
 *  - 시트·모달 스타일은 이 모듈이 <style> 한 번만 주입한다(모든 페이지 공용 · 클래스는 saju-ia- 접두사).
 * ============================================================ */
const MAIL_FOR_SIGNIN_KEY = "sajuEmailForSignIn";
const MAIL_LINK_CTA_KEY = "sajuEmailLinkCta";
const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SAJU_IA_TEXT = {
  ko: {
    title: "앱 안에서는 Google 로그인이 막혀 있어요",
    leadWithApp: (app) => `${app} 앱 안 브라우저에서는 Google 로그인이 막혀 있어요.`,
    leadGeneric: "앱 안 브라우저(인앱 브라우저)에서는 Google 로그인이 막혀 있어요.",
    extTitle: "외부 브라우저로 열기",
    step1: "오른쪽 위 <b>⋯</b>(또는 <b>⋮</b>) 버튼을 눌러요.",
    step2: "<b>외부 브라우저로 열기</b>(브라우저에서 열기)를 눌러요.",
    step3: "열린 브라우저에서 다시 <b>Google 로그인</b>을 누르면 끝!",
    openBtn: "외부 브라우저로 열기",
    copyBtn: "링크 복사",
    copied: "링크를 복사했어요",
    copyFail: "링크를 복사하지 못했어요. 주소창의 주소를 복사해 주세요.",
    openNote: "버튼이 안 열리면 <b>⋯</b> 메뉴에서 ‘브라우저에서 열기’를 누르거나, 복사한 링크를 브라우저 주소창에 붙여넣어 주세요.",
    or: "또는",
    emailTitle: "이메일로 1회용 로그인 링크 받기",
    emailDesc: "앱을 나가지 않고 바로 로그인할 수 있어요. 아래 이메일로 보내 드리는 링크를 한 번 누르면 돼요.",
    emailLabel: "이메일 주소",
    emailPh: "name@example.com",
    emailBtn: "로그인 링크 받기",
    emailSending: "보내는 중…",
    emailSent: "로그인 링크를 보냈어요! 메일함에서 링크를 누르면 바로 로그인돼요. (스팸함도 확인해 주세요)",
    close: "닫기",
    altLink: "Google이 안 되나요? 이메일 링크로 로그인",
    altBtn: "이메일로 로그인 링크 받기",
    spamNote: "메일이 몇 분 안에 보이지 않으면 스팸함도 꼭 확인해 주세요.",
    altTitle: "이메일로 1회용 로그인 링크 받기",
    altDesc: "비밀번호 없이, 아래 이메일로 보내 드리는 1회용 로그인 링크를 누르면 바로 로그인돼요. 링크는 한 번만 쓸 수 있어요.",
    completeTitle: "이메일 주소 확인",
    completeDesc: "로그인 링크를 받은 이메일 주소를 입력하면 로그인이 완료돼요.",
    completeBtn: "로그인 완료",
    toastDone: "이메일 로그인 완료",
    errInvalidEmail: "이메일 주소 형식이 올바르지 않아요. 예: name@example.com",
    errMissingEmail: "이메일 주소를 입력해 주세요.",
    errInvalidCode: "로그인 링크가 올바르지 않거나 이미 사용됐어요. 링크를 다시 받아 주세요.",
    errExpiredCode: "로그인 링크가 만료됐어요. 링크를 다시 받아 주세요.",
    errNotAllowed: "이메일 로그인 링크 기능이 아직 준비 중이에요. 지금은 외부 브라우저에서 Google 로그인을 이용해 주세요.",
    errQuota: "지금은 로그인 메일을 보낼 수 없어요. 잠시 후 다시 시도해 주세요.",
    errNetwork: "네트워크 연결을 확인하고 다시 시도해 주세요.",
    errTooMany: "잠시 후 다시 시도해 주세요.",
    errDefault: "이메일 로그인 링크를 처리하지 못했어요. 잠시 후 다시 시도해 주세요."
  },
  ja: {
    title: "アプリ内ブラウザではGoogleログインができません",
    leadWithApp: (app) => `${app} のアプリ内ブラウザではGoogleログインがブロックされています。`,
    leadGeneric: "アプリ内ブラウザではGoogleログインがブロックされています。",
    extTitle: "外部ブラウザで開く",
    step1: "右上の <b>⋯</b>（または <b>⋮</b>）ボタンを押します。",
    step2: "<b>外部ブラウザで開く</b>（ブラウザで開く）を押します。",
    step3: "開いたブラウザでもう一度 <b>Googleでログイン</b> を押せば完了です。",
    openBtn: "外部ブラウザで開く",
    copyBtn: "リンクをコピー",
    copied: "リンクをコピーしました",
    copyFail: "リンクをコピーできませんでした。アドレスバーのURLをコピーしてください。",
    openNote: "ボタンで開かない場合は <b>⋯</b> メニューの「ブラウザで開く」を押すか、コピーしたリンクをブラウザのアドレスバーに貼り付けてください。",
    or: "または",
    emailTitle: "メールで1回限りのログインリンクを受け取る",
    emailDesc: "アプリを出ずにそのままログインできます。下のメールアドレスに届くリンクを1回押すだけです。",
    emailLabel: "メールアドレス",
    emailPh: "name@example.com",
    emailBtn: "ログインリンクを受け取る",
    emailSending: "送信中…",
    emailSent: "ログインリンクを送りました！メールのリンクを押すとすぐにログインできます。（迷惑メールフォルダもご確認ください）",
    close: "閉じる",
    altLink: "Googleでログインできない場合は？メールリンクでログイン",
    altBtn: "メールでログイン",
    spamNote: "数分たってもメールが届かない場合は、迷惑メールフォルダも必ずご確認ください。",
    altTitle: "メールで1回限りのログインリンクを受け取る",
    altDesc: "パスワードなしで、下のメールアドレスに届く1回限りのログインリンクを押すとログインできます。リンクは1回だけ使えます。",
    completeTitle: "メールアドレスの確認",
    completeDesc: "ログインリンクを受け取ったメールアドレスを入力するとログインが完了します。",
    completeBtn: "ログインを完了",
    toastDone: "メールでログインしました",
    errInvalidEmail: "メールアドレスの形式が正しくありません。例: name@example.com",
    errMissingEmail: "メールアドレスを入力してください。",
    errInvalidCode: "ログインリンクが正しくないか、すでに使われています。もう一度リンクを受け取ってください。",
    errExpiredCode: "ログインリンクの有効期限が切れました。もう一度リンクを受け取ってください。",
    errNotAllowed: "メールログインリンクはまだ準備中です。今は外部ブラウザでGoogleログインをご利用ください。",
    errQuota: "現在ログインメールを送信できません。しばらくしてからもう一度お試しください。",
    errNetwork: "ネットワーク接続を確認して、もう一度お試しください。",
    errTooMany: "しばらくしてからもう一度お試しください。",
    errDefault: "メールログインリンクを処理できませんでした。しばらくしてからもう一度お試しください。"
  }
};

const INAPP_APP_LABEL = {
  ko: { instagram: "인스타그램", facebook: "페이스북·메신저", kakaotalk: "카카오톡", line: "라인", naver: "네이버", daum: "다음", tiktok: "틱톡", snapchat: "스냅챗", whatsapp: "왓츠앱", telegram: "텔레그램", x: "X", webview: "" },
  ja: { instagram: "Instagram", facebook: "Facebook・Messenger", kakaotalk: "KakaoTalk", line: "LINE", naver: "NAVER", daum: "Daum", tiktok: "TikTok", snapchat: "Snapchat", whatsapp: "WhatsApp", telegram: "Telegram", x: "X", webview: "" }
};

const INAPP_SHORT_MSG = {
  ko: "외부 브라우저(Chrome·Safari)에서 열고 있어요. 열리지 않으면 오른쪽 위 ⋯ → ‘브라우저에서 열기’를 눌러 주세요.",
  ja: "外部ブラウザ（Chrome・Safari）で開いています。開かない場合は右上の ⋯ →「ブラウザで開く」を押してください。"
};
const INAPP_HINT = {
  ko: "Google 버튼을 누르면 Chrome으로 열려요. 이메일 링크는 여기서 바로 로그인돼요.",
  ja: "Googleボタンを押すとChromeなどで開きます。メールリンクはこの画面ですぐログインできます。"
};

function uiLang() {
  try {
    if (typeof document !== "undefined") {
      const dl = String(document.documentElement.lang || "").toLowerCase();
      if (dl.indexOf("ja") === 0) return "ja";
    }
    if (typeof location !== "undefined" && /^\/ja(\/|$)/.test(location.pathname || "")) return "ja";
  } catch (_) { /* ignore */ }
  return "ko";
}
function escHtml(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* 인앱 브라우저 감지 — 앱 이름(영문 id) 또는 빈 문자열 */
export function detectInAppBrowser(userAgent) {
  const ua = String(userAgent || (typeof navigator !== "undefined" && navigator.userAgent) || "");
  if (!ua) return "";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua)) return "facebook";
  if (/KAKAOTALK/i.test(ua)) return "kakaotalk";
  if (/\bLine\//i.test(ua)) return "line";
  if (/TikTok|musical_ly|BytedanceWebview|ByteLocale/i.test(ua)) return "tiktok";
  if (/Snapchat/i.test(ua)) return "snapchat";
  if (/WhatsApp/i.test(ua)) return "whatsapp";
  if (/Telegram/i.test(ua)) return "telegram";
  if (/Twitter/i.test(ua)) return "x";
  if (/NAVER/i.test(ua)) return "naver";
  if (/DaumApps|Daum\b/i.test(ua)) return "daum";
  if (/;\s*wv\s*\)/i.test(ua)) return "webview";
  return "";
}
export function isInAppBrowser(userAgent) {
  return !!detectInAppBrowser(userAgent);
}
function inAppPlatform() {
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  return "other";
}

function loginContext(opts = {}) {
  const p = readPendingCta();
  return {
    location: String((opts && opts.location) || (p && p.location) || "google_login"),
    page: String((opts && opts.page) || (p && p.page) || (typeof location !== "undefined" ? location.pathname : "/"))
  };
}
function logLoginError(code, extra = {}) {
  const ctx = loginContext(extra);
  const app = detectInAppBrowser();
  gtagLoginEvent("login_error", {
    code: String(code || "auth/unknown"),
    location: ctx.location,
    page: ctx.page,
    inapp: !!app,
    ua_app: app || "none",
    method: extra.method || "google"
  });
}

/* 인앱 브라우저면 login_inapp_blocked 를 남기고 안내 시트를 띄운 뒤, 호출한 쪽이 throw 할 오류를 돌려준다.
 * 인앱이 아니면 null. (matching.js 처럼 자체 Google 로그인 흐름에서도 그대로 쓴다) */
/* 인앱 브라우저 안내 시트 대신: 버튼 한 번으로 지금 주소를 외부 브라우저(Chrome·Safari)에서 연다.
 *  - Android: intent:// (Chrome 패키지 지정 + 브라우저 없을 때 browser_fallback_url)
 *  - iOS: x-safari-https:// (WKWebView 에서 Safari 열기)
 *  - 1.4초 뒤에도 이 화면이면(열리지 않음) 짧은 토스트로 ⋯ 메뉴에서 여는 법을 알려 준다. */
export function launchExternalBrowser() {
  const links = buildExternalLinks();
  try {
    if (typeof window !== "undefined" && window.location) {
      window.location.href = links.primary;
    }
  } catch (_) { /* ignore */ }
  try {
    setTimeout(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        const lg = uiLang() === "ja" ? "ja" : "ko";
        showSajuIaToast(lg === "ja" ? "開かない場合は右上の ⋯ →「ブラウザで開く」を押してください。" : "열리지 않으면 오른쪽 위 ⋯ → ‘브라우저에서 열기’를 눌러 주세요.");
      }
    }, 1400);
  } catch (_) { /* ignore */ }
  return links;
}

export function getInAppBlockError(opts = {}) {
  const app = detectInAppBrowser();
  if (!app) return null;
  const ctx = loginContext(opts);
  gtagLoginEvent("login_inapp_blocked", {
    location: ctx.location,
    page: ctx.page,
    ua_app: app,
    platform: inAppPlatform()
  });
  gtagLoginEvent("login_error", {
    code: "auth/inapp-browser-blocked",
    location: ctx.location,
    page: ctx.page,
    inapp: true,
    ua_app: app,
    method: "google"
  });
  // 안내 시트를 띄우지 않고 그 자리에서 바로 외부 브라우저로 이동한다.
  launchExternalBrowser();
  const err = new Error("In-app browser blocks Google sign-in");
  err.code = "auth/inapp-browser-blocked";
  err.inapp = true;
  return err;
}

function buildExternalLinks() {
  const href = (typeof location !== "undefined" ? location.href : "https://saju-match.com/");
  let u = null;
  try { u = new URL(href); } catch (_) { u = null; }
  const platform = inAppPlatform();
  if (!u) return { primary: href, copyUrl: href, platform };
  const hostPath = u.host + u.pathname + u.search;
  const fullSecure = "https://" + hostPath + u.hash;
  let primary;
  if (platform === "android") {
    primary = "intent://" + hostPath + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(fullSecure) + ";end";
  } else if (platform === "ios") {
    primary = "x-safari-https://" + hostPath + u.hash;
  } else {
    primary = href;
  }
  return { primary, copyUrl: href, platform };
}

const SAJU_IA_STYLE_ID = "saju-ia-style";
function ensureSajuIaStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(SAJU_IA_STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = SAJU_IA_STYLE_ID;
  st.textContent = `
.saju-ia-backdrop{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.48);display:flex;align-items:flex-end;justify-content:center;-webkit-tap-highlight-color:transparent;animation:sajuIaFade .16s ease-out;}
.saju-ia-backdrop.saju-ia-center{align-items:center;padding:14px;}
.saju-ia-sheet{position:relative;width:100%;max-width:460px;max-height:calc(100dvh - 16px);overflow-y:auto;-webkit-overflow-scrolling:touch;background:#fff;color:#111827;border-radius:20px 20px 0 0;box-shadow:0 -10px 40px rgba(15,23,42,.2);padding:12px 18px 16px;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans KR','Noto Sans JP','Hiragino Sans',sans-serif;font-size:14px;line-height:1.55;text-align:left;word-break:keep-all;overflow-wrap:break-word;box-sizing:border-box;}
.saju-ia-backdrop.saju-ia-center .saju-ia-sheet{border-radius:20px;}
.saju-ia-sheet *{box-sizing:border-box;}
.saju-ia-handle{width:38px;height:4px;border-radius:99px;background:#e2e8f0;margin:0 auto 8px;}
.saju-ia-x{position:absolute;top:8px;right:8px;width:34px;height:34px;border:0;background:transparent;color:#94a3b8;font-size:24px;line-height:1;cursor:pointer;border-radius:99px;padding:0;font-family:inherit;}
.saju-ia-x:hover{background:#f1f5f9;color:#475569;}
.saju-ia-icon{width:38px;height:38px;border-radius:12px;background:#eef2ff;color:#3730a3;display:flex;align-items:center;justify-content:center;margin:2px 0 8px;}
.saju-ia-icon svg{width:20px;height:20px;display:block;}
.saju-ia-title{margin:0 28px 4px 0;font-family:inherit;font-size:17px;font-weight:700;line-height:1.35;letter-spacing:-0.01em;color:#0f172a;}
.saju-ia-lead{margin:0 0 10px;font-size:13px;line-height:1.55;color:#4b5563;}
.saju-ia-sec{margin:0;}
.saju-ia-sec-title{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#0f172a;margin:0 0 6px;}
.saju-ia-badge{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:99px;background:#0f172a;color:#fff;font-size:11px;font-weight:700;flex:0 0 auto;}
.saju-ia-steps{display:flex;flex-direction:column;gap:3px;margin:0 0 8px;}
.saju-ia-step{display:flex;align-items:flex-start;gap:7px;font-size:12.5px;line-height:1.5;color:#334155;}
.saju-ia-step b{color:#0f172a;font-weight:700;}
.saju-ia-num{display:inline-flex;align-items:center;justify-content:center;width:17px;height:17px;border-radius:99px;background:#f1f5f9;color:#475569;font-size:10.5px;font-weight:700;flex:0 0 auto;margin-top:1px;}
.saju-ia-btnrow{display:flex;gap:8px;}
.saju-ia-btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 12px;border-radius:12px;font-family:inherit;font-size:13.5px;font-weight:600;line-height:1.25;text-decoration:none;cursor:pointer;white-space:nowrap;border:1px solid transparent;-webkit-appearance:none;appearance:none;}
.saju-ia-btnrow .saju-ia-btn{flex:1 1 0;min-width:0;}
.saju-ia-btnrow .saju-ia-btn-ghost{flex:0 0 auto;min-width:86px;}
.saju-ia-btn-primary{background:#0f172a;color:#fff;border-color:#0f172a;}
.saju-ia-btn-primary:hover{background:#1e293b;}
.saju-ia-btn-primary[disabled]{opacity:.6;cursor:default;}
.saju-ia-btn-ghost{background:#fff;color:#334155;border-color:#cbd5e1;}
.saju-ia-btn-ghost:hover{background:#f8fafc;}
.saju-ia-btn-block{width:100%;margin-top:8px;}
.saju-ia-note{margin:8px 0 0;font-size:11px;line-height:1.5;color:#6b7280;}
.saju-ia-note b{color:#334155;}
.saju-ia-or{display:flex;align-items:center;gap:8px;margin:12px 0 10px;font-size:11.5px;color:#94a3b8;}
.saju-ia-or::before,.saju-ia-or::after{content:"";flex:1 1 0;height:1px;background:#e5e7eb;}
.saju-ia-sub{margin:0 0 8px;font-size:12px;line-height:1.5;color:#64748b;}
.saju-ia-form{margin:0;}
.saju-ia-input{display:block;width:100%;height:42px;border:1px solid #cbd5e1;border-radius:12px;padding:0 12px;font-family:inherit;font-size:16px;color:#111827;background:#fff;outline:none;-webkit-appearance:none;appearance:none;}
.saju-ia-input::placeholder{color:#94a3b8;}
.saju-ia-input:focus{border-color:#0f172a;box-shadow:0 0 0 3px rgba(15,23,42,.08);}
.saju-ia-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}
.saju-ia-msg{margin:8px 0 0;padding:8px 10px;border-radius:10px;font-size:12px;line-height:1.5;border:1px solid transparent;}
.saju-ia-msg.is-ok{color:#047857;background:#ecfdf5;border-color:#a7f3d0;}
.saju-ia-msg.is-error{color:#b91c1c;background:#fef2f2;border-color:#fecaca;}
.saju-ia-close{display:block;width:100%;margin:8px 0 0;padding:8px 0 2px;border:0;background:transparent;color:#6b7280;font-family:inherit;font-size:12.5px;font-weight:500;cursor:pointer;text-align:center;}
.saju-ia-close:hover{color:#334155;}
.saju-ia-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,12px);z-index:2147483001;max-width:calc(100vw - 32px);padding:10px 16px;border-radius:99px;background:#0f172a;color:#fff;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Noto Sans KR','Noto Sans JP',sans-serif;font-size:13px;font-weight:600;line-height:1.4;box-shadow:0 8px 24px rgba(15,23,42,.25);opacity:0;pointer-events:none;transition:opacity .2s ease,transform .2s ease;text-align:center;}
.saju-ia-toast.is-on{opacity:1;transform:translate(-50%,0);}
.saju-ia-spam{display:flex;align-items:flex-start;gap:6px;margin:8px 0 0;padding:9px 11px;border-radius:10px;background:#fffbeb;border:1px solid #fcd34d;color:#92400e;font-size:12.5px;font-weight:700;line-height:1.5;text-align:left;word-break:keep-all;overflow-wrap:break-word;}
.saju-ia-spam[hidden]{display:none;}
.saju-ia-spam-ico{flex:0 0 auto;line-height:1.4;}
.saju-email-alt{margin:2px 0 0;display:block;}
.saju-email-alt-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:46px;margin:0;padding:0.65rem 0.9rem;border:1.5px solid #94a3b8;border-radius:12px;background:#f8fafc;color:#0f172a;font-family:inherit;font-size:0.9rem;font-weight:700;line-height:1.3;text-align:center;text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent;box-sizing:border-box;transition:background-color .15s ease,border-color .15s ease;}
.saju-email-alt-btn:hover{background:#eef2f6;border-color:#64748b;}
.saju-email-alt-btn:active{background:#e2e8f0;}
.saju-email-alt-btn:focus-visible{outline:2px solid #0f172a;outline-offset:2px;}
.saju-email-alt-btn svg{width:19px;height:19px;flex:0 0 auto;display:block;}
.saju-email-alt-btn span{min-width:0;}
.saju-email-alt[hidden]{display:none;}
.saju-email-alt.is-inapp-primary .saju-email-alt-btn{background:#0f172a;border-color:#0f172a;color:#ffffff;box-shadow:0 4px 10px -4px rgba(15,23,42,.35);}
.saju-email-alt.is-inapp-primary .saju-email-alt-btn:hover{background:#1e293b;border-color:#1e293b;}
.saju-email-alt.is-inapp-primary .saju-email-alt-btn:active{background:#0f172a;}
.saju-inapp-hint{margin:0;font-size:12px;line-height:1.5;color:#64748b;text-align:center;word-break:keep-all;}
#google-login-box .saju-email-alt{margin:0;}
#google-login-box .saju-email-alt-btn{font-size:0.88rem;min-height:46px;border-radius:12px;}
.ja-google-wrap .saju-email-alt{margin:0;}
.ja-google-wrap .saju-email-alt-btn{font-size:0.96rem;min-height:52px;border-radius:14px;padding:0.85rem 1rem;}
.inv-login-box .saju-email-alt{margin:0.5rem 0 0;}
.inv-login-box .inv-btn-google{display:flex;width:100%;}
.inv-login-box .saju-email-alt-btn{font-size:0.82rem;min-height:44px;border-radius:10px;padding:0.5rem 0.9rem;}
.q-login-box .saju-email-alt{margin:0;}
.q-login-box .saju-email-alt-btn{font-size:0.9rem;min-height:46px;border-radius:12px;padding:0.6rem 0.9rem;}
#auth-card .saju-email-alt{margin:10px 0 0;}
#auth-card .saju-email-alt-btn{font-size:0.95rem;min-height:48px;border-radius:12px;padding:13px 14px;box-shadow:0 3px 8px -4px rgba(15,23,42,.18);}
@media(max-width:420px){.ja-google-wrap .saju-email-alt-btn{font-size:0.92rem;min-height:50px;padding:0.8rem 0.7rem;}}
@media(min-width:481px){.saju-ia-backdrop{align-items:center;padding:16px;}.saju-ia-sheet{border-radius:20px;padding:16px 22px 18px;}.saju-ia-handle{display:none;}}
@keyframes sajuIaFade{from{opacity:0;}to{opacity:1;}}
`;
  (document.head || document.documentElement).appendChild(st);
}

let sajuIaOpenPrev = null; // { overflow, onKey }
let sajuIaCloseFn = null;
function lockPageForSheet() {
  try {
    if (!sajuIaOpenPrev) {
      sajuIaOpenPrev = { overflow: document.body.style.overflow || "" };
      document.body.style.overflow = "hidden";
      sajuIaOpenPrev.onKey = (ev) => { if (ev.key === "Escape" && sajuIaCloseFn) sajuIaCloseFn(); };
      document.addEventListener("keydown", sajuIaOpenPrev.onKey);
    }
  } catch (_) { /* ignore */ }
}
function unlockPageForSheet() {
  try {
    if (sajuIaOpenPrev) {
      document.body.style.overflow = sajuIaOpenPrev.overflow || "";
      if (sajuIaOpenPrev.onKey) document.removeEventListener("keydown", sajuIaOpenPrev.onKey);
      sajuIaOpenPrev = null;
    }
  } catch (_) { /* ignore */ }
}
function removeAllSajuIaOverlays() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".saju-ia-backdrop").forEach((n) => n.remove());
  sajuIaCloseFn = null;
  unlockPageForSheet();
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) { /* fallback below */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { ta.setSelectionRange(0, ta.value.length); } catch (_) { /* ignore */ }
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (_) { return false; }
}

function showSajuIaMessage(el, text, kind) {
  if (!el) return;
  el.textContent = text || "";
  el.classList.toggle("is-ok", kind === "ok");
  el.classList.toggle("is-error", kind === "error");
  el.hidden = !text;
}

function showSajuIaToast(msg) {
  if (typeof document === "undefined" || !msg) return;
  ensureSajuIaStyles();
  let t = document.getElementById("saju-ia-toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "saju-ia-toast";
    t.className = "saju-ia-toast";
    t.setAttribute("role", "status");
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("is-on");
  clearTimeout(showSajuIaToast._t);
  showSajuIaToast._t = setTimeout(() => { t.classList.remove("is-on"); }, 3200);
}

const SAJU_IA_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.8" width="12" height="18.4" rx="2.6"/><path d="M12 18.2h.01"/><path d="M9.2 9.2l3-3 3 3"/><path d="M12.2 6.2v5.4"/></svg>';
const SAJU_MAIL_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M4 7.2l8 5.8 8-5.8"/></svg>';

/* 인앱 브라우저 안내 시트 — 외부 브라우저로 열기 + 이메일 1회용 로그인 링크 */
export function showInAppGuide(opts = {}) {
  if (typeof document === "undefined") return;
  removeAllSajuIaOverlays();
  ensureSajuIaStyles();
  const lang = opts.lang || uiLang();
  const T = SAJU_IA_TEXT[lang] || SAJU_IA_TEXT.ko;
  const appId = opts.app || detectInAppBrowser() || "webview";
  const labelMap = INAPP_APP_LABEL[lang] || INAPP_APP_LABEL.ko;
  const appLabel = labelMap[appId] || "";
  const links = buildExternalLinks();
  const ctx = loginContext({ location: opts.location, page: opts.page });

  const el = document.createElement("div");
  el.className = "saju-ia-backdrop";
  el.id = "saju-ia-sheet";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-labelledby", "saju-ia-title");
  el.dataset.inapp = appId;
  el.dataset.platform = links.platform;
  el.innerHTML = `
    <div class="saju-ia-sheet" role="document" tabindex="-1">
      <div class="saju-ia-handle" aria-hidden="true"></div>
      <button type="button" class="saju-ia-x" data-saju-ia-close aria-label="${escHtml(T.close)}">×</button>
      <div class="saju-ia-icon" aria-hidden="true">${SAJU_IA_ICON_SVG}</div>
      <h2 class="saju-ia-title" id="saju-ia-title">${escHtml(T.title)}</h2>
      <p class="saju-ia-lead">${escHtml(appLabel ? T.leadWithApp(appLabel) : T.leadGeneric)}</p>
      <div class="saju-ia-sec">
        <div class="saju-ia-sec-title"><span class="saju-ia-badge">1</span><span>${escHtml(T.extTitle)}</span></div>
        <div class="saju-ia-steps">
          <div class="saju-ia-step"><span class="saju-ia-num">1</span><span>${T.step1}</span></div>
          <div class="saju-ia-step"><span class="saju-ia-num">2</span><span>${T.step2}</span></div>
          <div class="saju-ia-step"><span class="saju-ia-num">3</span><span>${T.step3}</span></div>
        </div>
        <div class="saju-ia-btnrow">
          <a class="saju-ia-btn saju-ia-btn-primary" id="saju-ia-open" href="${escHtml(links.primary)}" rel="noopener">${escHtml(T.openBtn)}</a>
          <button type="button" class="saju-ia-btn saju-ia-btn-ghost" id="saju-ia-copy">${escHtml(T.copyBtn)}</button>
        </div>
        <p class="saju-ia-note" id="saju-ia-note">${T.openNote}</p>
      </div>
      <div class="saju-ia-or"><span>${escHtml(T.or)}</span></div>
      <div class="saju-ia-sec">
        <div class="saju-ia-sec-title"><span class="saju-ia-badge">2</span><span>${escHtml(T.emailTitle)}</span></div>
        <p class="saju-ia-sub">${escHtml(T.emailDesc)}</p>
        <form class="saju-ia-form" id="saju-ia-email-form" novalidate>
          <label class="saju-ia-sr" for="saju-ia-email">${escHtml(T.emailLabel)}</label>
          <input class="saju-ia-input" id="saju-ia-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="${escHtml(T.emailPh)}" aria-label="${escHtml(T.emailLabel)}">
          <button type="submit" class="saju-ia-btn saju-ia-btn-primary saju-ia-btn-block" id="saju-ia-send">${escHtml(T.emailBtn)}</button>
        </form>
        <p class="saju-ia-msg" id="saju-ia-msg" role="status" aria-live="polite" hidden></p>
        <p class="saju-ia-spam" id="saju-ia-spam" hidden><span class="saju-ia-spam-ico" aria-hidden="true">📮</span><span>${escHtml(T.spamNote)}</span></p>
      </div>
      <button type="button" class="saju-ia-close" data-saju-ia-close>${escHtml(T.close)}</button>
    </div>`;
  document.body.appendChild(el);

  sajuIaCloseFn = () => el.remove();
  el.addEventListener("click", (ev) => {
    if (ev.target === el) el.remove();
    const c = ev.target && ev.target.closest ? ev.target.closest("[data-saju-ia-close]") : null;
    if (c) el.remove();
  });

  const copyBtn = el.querySelector("#saju-ia-copy");
  const noteEl = el.querySelector("#saju-ia-note");
  if (copyBtn) copyBtn.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(links.copyUrl);
    copyBtn.textContent = ok ? T.copied : T.copyFail;
    if (noteEl && ok) noteEl.textContent = T.openNote;
    setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = T.copyBtn; }, 2200);
  });

  const form = el.querySelector("#saju-ia-email-form");
  const input = el.querySelector("#saju-ia-email");
  const sendBtn = el.querySelector("#saju-ia-send");
  const msgEl = el.querySelector("#saju-ia-msg");
  const spamEl = el.querySelector("#saju-ia-spam");
  if (form) form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (sendBtn && sendBtn.disabled) return;
    if (msgEl) showSajuIaMessage(msgEl, "", "");
    if (spamEl) spamEl.hidden = true;
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = T.emailSending; }
    try {
      await sendEmailSignInLink(input ? input.value : "", { lang, location: ctx.location, page: ctx.page });
      if (msgEl) showSajuIaMessage(msgEl, T.emailSent, "ok");
      if (spamEl) spamEl.hidden = false;
    } catch (e) {
      if (msgEl) showSajuIaMessage(msgEl, emailLinkErrorMessage(e, lang), "error");
    } finally {
      if (sendBtn && sendBtn.isConnected) { sendBtn.disabled = false; sendBtn.textContent = T.emailBtn; }
    }
  });
  try { const sheet = el.querySelector(".saju-ia-sheet"); if (sheet) sheet.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
}

function emailLinkErrorMessage(e, lang) {
  const code = (e && e.code) || "";
  const T = SAJU_IA_TEXT[lang === "ja" ? "ja" : "ko"];
  switch (code) {
    case "auth/invalid-email": return T.errInvalidEmail;
    case "auth/missing-email": return T.errMissingEmail;
    case "auth/invalid-action-code": return T.errInvalidCode;
    case "auth/expired-action-code": return T.errExpiredCode;
    case "auth/operation-not-allowed": return T.errNotAllowed;
    case "auth/quota-exceeded": return T.errQuota;
    case "auth/network-request-failed": return T.errNetwork;
    case "auth/too-many-requests": return T.errTooMany;
    default: return T.errDefault;
  }
}

/* 이메일 1회용 로그인 링크 — 보낼 때의 돌아올 주소(actionCodeSettings) */
export function emailLinkActionCodeSettings() {
  const origin = (typeof location !== "undefined" && location.origin && /^https?:/.test(location.protocol)) ? location.origin : "https://saju-match.com";
  const path = (typeof location !== "undefined" ? location.pathname : "/") || "/";
  return { url: origin + path, handleCodeInApp: true };
}

/* 이메일로 1회용 로그인 링크 보내기 — 비밀번호 없음. 성공 시 login_email_link_sent · 실패 시 login_error(method: email_link) */
export async function sendEmailSignInLink(rawEmail, opts = {}) {
  const email = String(rawEmail || "").trim();
  const ctx = loginContext(opts);
  const app = detectInAppBrowser();
  const fail = (code) => {
    logLoginError(code, { method: "email_link", location: ctx.location, page: ctx.page });
    const err = new Error(code);
    err.code = code;
    err.method = "email_link";
    err.inapp = !!app;
    return err;
  };
  if (!email) throw fail("auth/missing-email");
  if (!MAIL_RE.test(email)) throw fail("auth/invalid-email");
  try { await setPersistence(auth, browserLocalPersistence); } catch (_) { /* ignore */ }
  const settings = emailLinkActionCodeSettings();
  try {
    await sendSignInLinkToEmail(auth, email, settings);
  } catch (e) {
    throw fail((e && e.code) || "auth/email-link-send-failed");
  }
  try {
    localStorage.setItem(MAIL_FOR_SIGNIN_KEY, email);
    localStorage.setItem(MAIL_LINK_CTA_KEY, JSON.stringify({ location: ctx.location, page: ctx.page, at: Date.now() }));
  } catch (_) { /* ignore */ }
  gtagLoginEvent("login_email_link_sent", {
    method: "email_link",
    location: ctx.location,
    page: ctx.page,
    inapp: !!app,
    ua_app: app || "none"
  });
  return { ok: true, email, url: settings.url };
}

function cleanEmailLinkUrl() {
  try {
    const u = new URL(location.href);
    const drop = new Set(["mode", "oobCode", "apiKey", "continueUrl"]);
    const kept = [];
    u.searchParams.forEach((v, k) => {
      if (drop.has(k)) return;
      if (k === "lang" && (v === "ko" || v === "en")) return; // Firebase Auth 가 붙인 lang
      kept.push([k, v]);
    });
    const sp = new URLSearchParams();
    kept.forEach(([k, v]) => sp.append(k, v));
    const qs = sp.toString();
    if (history && history.replaceState) history.replaceState(history.state, "", u.pathname + (qs ? "?" + qs : "") + u.hash);
  } catch (_) { /* ignore */ }
}

/* 이메일 링크로 돌아온 로그인 완료 — login_success(method: email_link) 1회 · URL 정리 */
export async function completeEmailSignInLink(rawEmail) {
  const email = String(rawEmail || "").trim();
  if (typeof location === "undefined") return null;
  let meta = null;
  try { meta = JSON.parse(localStorage.getItem(MAIL_LINK_CTA_KEY) || "null"); } catch (_) { meta = null; }
  const pending = readPendingCta();
  const loc = String((pending && pending.location) || (meta && meta.location) || "email_link");
  const pg = String((pending && pending.page) || (meta && meta.page) || location.pathname || "/");
  const href = location.href;
  emailLinkInProgress = true;
  try {
    if (!email) {
      const e0 = new Error("auth/missing-email"); e0.code = "auth/missing-email"; throw e0;
    }
    // 지금 이 브라우저가 익명 계정이면: 새 로그인이 아니라 같은 계정에 이메일 자격을 연결(여전 계정 그대로 유지)
    let baseUser = currentUser || auth.currentUser || null;
    if (!baseUser && typeof auth.authStateReady === "function") {
      try { await auth.authStateReady(); baseUser = auth.currentUser || null; } catch (_) { baseUser = null; }
    }
    let user = null;
    if (baseUser && baseUser.isAnonymous) {
      const linkCred = EmailAuthProvider.credentialWithLink(email, href);
      const res = await linkWithCredential(baseUser, linkCred);
      user = res && res.user;
    } else {
      const cred = await signInWithEmailLink(auth, email, href);
      user = cred && cred.user;
    }
    if (!user) {
      const e1 = new Error("auth/email-link-no-user"); e1.code = "auth/email-link-no-user"; throw e1;
    }
    currentUser = user;
    try { await user.getIdToken(true); } catch (_) { /* ignore */ }
    try {
      localStorage.removeItem(MAIL_FOR_SIGNIN_KEY);
      localStorage.removeItem(MAIL_LINK_CTA_KEY);
    } catch (_) { /* ignore */ }
    clearPendingCta();
    cleanEmailLinkUrl();
    gtagLoginEvent("login_success", { method: "email_link", location: loc });
    return user;
  } catch (e) {
    const code = (e && e.code) || "auth/email-link-failed";
    logLoginError(code, { method: "email_link", location: loc, page: pg });
    const err = new Error((e && e.message) || code);
    err.code = code;
    err.method = "email_link";
    err.inapp = !!detectInAppBrowser();
    throw err;
  } finally {
    emailLinkInProgress = false;
  }
}

/* 이메일 링크 모달 (보내기 / 링크로 돌아왔을 때 이메일 확인) */
function openEmailLinkModal(opts = {}) {
  if (typeof document === "undefined") return null;
  ensureSajuIaStyles();
  const prev = document.getElementById("saju-email-modal");
  if (prev) prev.remove();
  const lang = opts.lang || uiLang();
  const T = SAJU_IA_TEXT[lang] || SAJU_IA_TEXT.ko;
  const mode = opts.mode === "complete" ? "complete" : "send";
  const ctx = loginContext(opts);
  const el = document.createElement("div");
  el.className = "saju-ia-backdrop saju-ia-center";
  el.id = "saju-email-modal";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-labelledby", "saju-email-title");
  el.dataset.mode = mode;
  el.innerHTML = `
    <div class="saju-ia-sheet" role="document" tabindex="-1">
      <button type="button" class="saju-ia-x" data-saju-email-close aria-label="${escHtml(T.close)}">×</button>
      <div class="saju-ia-icon" aria-hidden="true">${SAJU_IA_ICON_SVG}</div>
      <h2 class="saju-ia-title" id="saju-email-title">${escHtml(mode === "complete" ? T.completeTitle : T.altTitle)}</h2>
      <p class="saju-ia-lead">${escHtml(mode === "complete" ? T.completeDesc : T.altDesc)}</p>
      <form class="saju-ia-form" id="saju-email-form" novalidate>
        <label class="saju-ia-sr" for="saju-email-input">${escHtml(T.emailLabel)}</label>
        <input class="saju-ia-input" id="saju-email-input" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="${escHtml(T.emailPh)}" aria-label="${escHtml(T.emailLabel)}" value="${escHtml(opts.email || "")}">
        <button type="submit" class="saju-ia-btn saju-ia-btn-primary saju-ia-btn-block" id="saju-email-send">${escHtml(mode === "complete" ? T.completeBtn : T.emailBtn)}</button>
      </form>
      <p class="saju-ia-msg" id="saju-email-msg" role="status" aria-live="polite" hidden></p>
      <p class="saju-ia-spam" id="saju-email-spam" hidden><span class="saju-ia-spam-ico" aria-hidden="true">📮</span><span>${escHtml(T.spamNote)}</span></p>
      <button type="button" class="saju-ia-close" data-saju-email-close>${escHtml(T.close)}</button>
    </div>`;
  document.body.appendChild(el);
  lockPageForSheet();

  const form = el.querySelector("#saju-email-form");
  const input = el.querySelector("#saju-email-input");
  const sendBtn = el.querySelector("#saju-email-send");
  const msgEl = el.querySelector("#saju-email-msg");
  const spamEl = el.querySelector("#saju-email-spam");
  let closed = false;
  let succeeded = false;
  const close = () => {
    if (closed) return;
    closed = true;
    el.remove();
    unlockPageForSheet();
    if (!succeeded && typeof opts.onClose === "function") { try { opts.onClose(); } catch (_) { /* ignore */ } }
  };
  sajuIaCloseFn = close;
  el.addEventListener("click", (ev) => {
    if (ev.target === el) close();
    const c = ev.target && ev.target.closest ? ev.target.closest("[data-saju-email-close]") : null;
    if (c) close();
  });
  if (msgEl && opts.errorMessage) showSajuIaMessage(msgEl, opts.errorMessage, "error");
  if (form) form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!sendBtn || sendBtn.disabled) return;
    if (msgEl) showSajuIaMessage(msgEl, "", "");
    if (spamEl) spamEl.hidden = true;
    sendBtn.disabled = true;
    sendBtn.textContent = T.emailSending;
    try {
      if (mode === "complete") {
        const user = await completeEmailSignInLink(input ? input.value : "");
        succeeded = true;
        close();
        showSajuIaToast(T.toastDone);
        if (typeof opts.onSuccess === "function") { try { opts.onSuccess(user); } catch (_) { /* ignore */ } }
      } else {
        await sendEmailSignInLink(input ? input.value : "", { lang, location: ctx.location, page: ctx.page });
        if (msgEl) showSajuIaMessage(msgEl, T.emailSent, "ok");
        if (spamEl) spamEl.hidden = false;
        if (sendBtn.isConnected) { sendBtn.disabled = false; sendBtn.textContent = T.emailBtn; }
      }
    } catch (e) {
      if (msgEl) showSajuIaMessage(msgEl, emailLinkErrorMessage(e, lang), "error");
      if (sendBtn.isConnected) { sendBtn.disabled = false; sendBtn.textContent = mode === "complete" ? T.completeBtn : T.emailBtn; }
    }
  });
  try { const sheet = el.querySelector(".saju-ia-sheet"); if (sheet) sheet.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
  return { el, close };
}

/* 일반 브라우저용 보조 옵션 — 'Google이 안 되나요? 이메일 링크로 로그인' */
export function openEmailLinkDialog(opts = {}) {
  return openEmailLinkModal({ mode: "send", lang: opts.lang || uiLang(), location: opts.location, page: opts.page });
}

/* 로그인 직후: 매칭 프로필이 아직 없으면 /matching/ 등록 화면으로 이어 준다.
 *  - 이미 프로필이 있으면(false) 조용히 원래 화면 유지 — 불필요한 리다이렉트 금지.
 *  - /matching/ 안, /ja/ 페이지, 프로필 확인 실패(unknown)면 이동하지 않는다. */
export async function routeAfterLogin(user, opts = {}) {
  if (typeof window === "undefined" || !window.location) return false;
  if (!user || !user.uid || !user.emailVerified) return false;
  try {
    const p = String(window.location.pathname || "");
    if (/^\/matching(\/|$)/.test(p)) return false;
    if (/^\/ja(\/|$)/.test(p)) return false;
  } catch (_) { /* ignore */ }
  let hasProfile = null;
  try {
    const snap = await getDoc(doc(db, "match_profiles", user.uid));
    hasProfile = snap.exists();
  } catch (_) { hasProfile = null; }
  if (hasProfile !== false) return false;
  const from = opts.from === "google_login" ? "google_login" : "email_link";
  try {
    window.location.href = "/matching/?from=" + from;
    return true;
  } catch (_) { return false; }
}

/* 이메일 링크로 돌아왔을 때: 저장된 이메일이 있으면 바로 완료, 없으면 1회 입력 모달 */
let emailLinkCheckPromise = null;
export function resumeEmailSignInLink() {
  if (emailLinkCheckPromise) return emailLinkCheckPromise;
  emailLinkCheckPromise = (async () => {
    if (typeof window === "undefined" || !window.location) return null;
    let href = "";
    try { href = window.location.href; } catch (_) { return null; }
    let isLink = false;
    try { isLink = isSignInWithEmailLink(auth, href); } catch (_) { isLink = false; }
    if (!isLink) return null;
    const lang = uiLang();
    let savedEmail = "";
    try { savedEmail = String(localStorage.getItem(MAIL_FOR_SIGNIN_KEY) || "").trim(); } catch (_) { savedEmail = ""; }
    if (savedEmail && MAIL_RE.test(savedEmail)) {
      try {
        const user = await completeEmailSignInLink(savedEmail);
        if (user) {
          showSajuIaToast(SAJU_IA_TEXT[lang].toastDone);
          try { await routeAfterLogin(user, { from: "email_link" }); } catch (_) { /* ignore */ }
        }
        return user;
      } catch (e) {
        const ctl = openEmailLinkModal({ mode: "complete", lang, email: savedEmail, errorMessage: emailLinkErrorMessage(e, lang) });
        return ctl ? null : null;
      }
    }
    // 이 기기에 저장된 이메일이 없으면(다른 기기·다른 브라우저에서 링크를 연 경우) 한 번만 이메일을 물어본다
    return await new Promise((resolve) => {
      let settled = false;
      const done = (u) => { if (!settled) { settled = true; resolve(u || null); } };
      const ctl = openEmailLinkModal({
        mode: "complete", lang, email: "",
        onSuccess: async (u) => {
          try { if (u) await routeAfterLogin(u, { from: "email_link" }); } catch (_) { /* ignore */ }
          done(u);
        },
        onClose: () => done(null)
      });
      if (!ctl) done(null);
    });
  })();
  return emailLinkCheckPromise;
}

/* 일반 브라우저 로그인 박스 아래에 작은 보조 링크('Google이 안 되나요? 이메일 링크로 로그인')를 붙인다 */
const EMAIL_ALT_TARGETS = [
  { box: "#google-login-box", btn: "#google-login-btn", loc: "home_email_link" },
  { box: ".ja-google-wrap", btn: ".ja-btn-google", loc: "ja_email_link" },
  { box: ".inv-login-box", btn: ".inv-btn-google", loc: "invite_email_link" },
  { box: ".q-login-box", btn: ".q-btn-google", loc: "questions_email_link" },
  { box: "#auth-card", btn: "#btn-google-signin", loc: "matching_email_link" }
];
function decorateEmailAltLinks() {
  if (typeof document === "undefined" || !document.body) return;
  const lang = uiLang();
  const T = SAJU_IA_TEXT[lang] || SAJU_IA_TEXT.ko;
  EMAIL_ALT_TARGETS.forEach((t) => {
    document.querySelectorAll(t.box).forEach((box) => {
      if (!box.querySelector(t.btn)) return;
      if (box.querySelector(".ja-email-alt")) return; // /ja/ 는 ja.js 가 같은 버튼을 직접 그린다(중복 방지)
      let alt = box.querySelector(":scope > .saju-email-alt, :scope > * > .saju-email-alt");
      if (!alt) {
        const inApp = !!detectInAppBrowser();
        alt = document.createElement("p");
        alt.className = "saju-email-alt";
        alt.classList.toggle("is-inapp-primary", inApp);
        alt.setAttribute("data-saju-email-alt", t.loc);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "saju-email-alt-btn";
        b.innerHTML = SAJU_MAIL_ICON_SVG + '<span class="saju-email-alt-label"></span>';
        const lbl = b.querySelector(".saju-email-alt-label");
        if (lbl) lbl.textContent = T.altBtn || T.altLink;
        b.addEventListener("click", () => { openEmailLinkDialog({ lang: uiLang(), location: t.loc, page: location.pathname }); });
        alt.appendChild(b);
        const btn = box.querySelector(t.btn);
        if (btn && btn.parentNode) {
          // 인앱 브라우저: 이메일 링크를 첫 번째(주 버튼)로 올린다. 일반 브라우저: Google 아래 보조 버튼.
          if (inApp) btn.insertAdjacentElement("beforebegin", alt);
          else btn.insertAdjacentElement("afterend", alt);
          if (inApp && !box.querySelector(":scope > .saju-inapp-hint")) {
            const hint = document.createElement("p");
            hint.className = "saju-inapp-hint";
            hint.textContent = INAPP_HINT[lang] || INAPP_HINT.ko;
            btn.insertAdjacentElement("afterend", hint);
          }
          const sync = () => { alt.hidden = !!(btn.classList.contains("hidden") || btn.hidden); };
          sync();
          try { new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ["class", "hidden", "style"] }); } catch (_) { /* ignore */ }
        }
      }
    });
  });
}
let emailAltObserver = null;
function startEmailAltDecorator() {
  if (typeof document === "undefined" || !document.body) return;
  ensureSajuIaStyles();
  decorateEmailAltLinks();
  if (emailAltObserver) return;
  let tmr = null;
  emailAltObserver = new MutationObserver(() => {
    if (tmr) return;
    tmr = setTimeout(() => { tmr = null; try { decorateEmailAltLinks(); } catch (_) { /* ignore */ } }, 180);
  });
  try { emailAltObserver.observe(document.body, { childList: true, subtree: true }); } catch (_) { /* ignore */ }
}

/* Google 간편 로그인 — 팝업 우선, 팝업이 막히면 같은 탭 redirect 로 이어 간다.
 *  · 인앱 브라우저면 팝업 대신 안내 시트(외부 브라우저 열기 + 이메일 로그인 링크)를 띄우고 auth/inapp-browser-blocked 를 throw.
 *  · 실패(취소 포함)는 login_error 로 남긴다. */
export async function signInWithGoogle(opts = {}) {
  if (currentUser) return currentUser;
  /* v5: 사주매치 Android 앱(v1.0.5+) — 웹뷰 안에서도 Google 정책 차단 없이 네이티브 계정 선택으로 로그인.
     (웹 브라우저에는 __sajuNativeBridge 가 없어 이 분기를 타지 않는다 · iOS 앱도 platform 이 android 가 아니라 기존 흐름 유지) */
  const nb = (typeof window !== "undefined") ? window.__sajuNativeBridge : null;
  if (nb && nb.isNative === true && nb.platform === "android" && typeof nb.signInWithGoogleNative === "function") {
    try {
      const res = await nb.signInWithGoogleNative({ location: opts.location || "", page: opts.page || "" });
      if (res && res.ok) {
        const u = res.user || auth.currentUser || { uid: res.uid || "", email: res.email || "", displayName: res.displayName || "" };
        currentUser = u;
        return u;
      }
      const ne = new Error((res && res.message) || "Google sign-in failed");
      ne.code = (res && res.code) || "auth/native-failed";
      throw ne;
    } catch (e) {
      const code = (e && e.code) || "auth/native-failed";
      if (!e.code) { try { e.code = code; } catch (_) { /* ignore */ } }
      logLoginError(code, { method: "google_native", location: opts.location, page: opts.page });
      throw e;
    }
  }
  const blocked = getInAppBlockError({ location: opts.location, page: opts.page });
  if (blocked) throw blocked;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try { await setPersistence(auth, browserLocalPersistence); } catch (_) { /* ignore */ }
  try {
    const cred = await signInWithPopup(auth, provider);
    currentUser = cred.user;
    try { await cred.user.getIdToken(true); } catch (_) { /* ignore */ }
    syncSignupRecord(cred.user); // 매칭 회원가입 기록(match_users) — 관리자 페이지 목록용 최소 기록
    return cred.user;
  } catch (e) {
    const code = e?.code || "";
    logLoginError(code || "auth/unknown", { method: "google", location: opts.location, page: opts.page });
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      if (typeof opts.beforeRedirect === "function") { try { opts.beforeRedirect(); } catch (_) { /* ignore */ } }
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw e;
  }
}

/* v5: 앱 네이티브(Credential Manager) Google 로그인 실패 코드별 한글 안내 */
const NATIVE_LOGIN_ERRORS = {
  "auth/native-cancelled": "Google 로그인을 취소했어요.",
  "auth/native-no_credential": "이 기기의 Google 계정을 찾지 못했어요. 계정을 추가하거나 외부 브라우저에서 로그인해 주세요.",
  "auth/native-unsupported": "이 기기에서는 앱 안 Google 로그인을 지원하지 않아요. 외부 브라우저에서 로그인해 주세요.",
  "auth/native-interrupted": "Google 로그인이 중간에 끊겼어요. 다시 시도해 주세요.",
  "auth/native-play_services": "Google Play 서비스를 최신으로 업데이트한 뒤 다시 시도해 주세요.",
  "auth/native-token_error": "Google 로그인 정보를 읽지 못했어요. 다시 시도해 주세요.",
  "auth/native-auth_bridge_missing": "로그인 처리 모듈을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.",
  "auth/native-timeout": "Google 로그인 응답이 없어요. 다시 시도해 주세요.",
  "auth/native-unavailable": "앱 안 Google 로그인을 시작하지 못했어요. 외부 브라우저에서 로그인해 주세요.",
  "auth/native-not_native": "앱에서만 사용할 수 있는 로그인이에요."
};

export function googleAuthErrorMessage(e) {
  const code = e?.code || "";
  const lang = uiLang();
  // v5: 앱 네이티브 로그인 실패는 인앱 브라우저 안내(UA 에 ; wv 포함)로 덮지 않고 코드별 문구를 그대로 보여 준다
  if (NATIVE_LOGIN_ERRORS[code]) return NATIVE_LOGIN_ERRORS[code];
  if (code === "auth/native-failed") return (e && e.message) || "구글 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.";
  // 인앱 브라우저에서는 Google 로그인이 어떤 코드로 실패하든 외부 브라우저·이메일 링크 안내로 이어 준다
  if (code === "auth/inapp-browser-blocked" || (e && e.inapp) || isInAppBrowser()) {
    return INAPP_SHORT_MSG[lang] || INAPP_SHORT_MSG.ko;
  }
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "구글 로그인 창이 닫혀서 취소됐어요. 다시 시도해 주세요.";
    case "auth/unauthorized-domain":
      return "이 주소에서는 구글 로그인을 쓸 수 없어요. saju-match.com 공식 주소에서 다시 시도해 주세요.";
    case "auth/network-request-failed":
      return "네트워크 연결을 확인하고 다시 시도해 주세요.";
    case "auth/operation-not-allowed":
      return "구글 로그인이 아직 설정되지 않았어요.";
    case "auth/too-many-requests":
      return "잠시 후 다시 시도해 주세요.";
    default:
      return "구글 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.";
  }
}

/* v5(앱 v1.0.5) — Android 앱 네이티브 Credential Manager 가 준 Google ID 토큰을 Firebase 세션으로 교환한다.
 *  · 앱 브리지(native-bridge.js)의 _onGoogleIdToken(token) → window.__sajuAuthBridge.signInWithGoogleIdToken(token)
 *  · 성공/실패를 예외 없이 결과 객체로 돌려준다: { ok:true, uid, email, displayName, user } | { ok:false, code, message } */
async function signInWithGoogleIdToken(idToken) {
  if (!idToken || typeof idToken !== "string") {
    const err = new Error("Google ID token is missing");
    err.code = "auth/missing-google-id-token";
    throw err;
  }
  try { await setPersistence(auth, browserLocalPersistence); } catch (_) { /* ignore */ }
  const credential = GoogleAuthProvider.credential(idToken);
  const cred = await signInWithCredential(auth, credential);
  currentUser = cred.user;
  try { await cred.user.getIdToken(true); } catch (_) { /* ignore */ }
  syncSignupRecord(cred.user); // 매칭 회원가입 기록(match_users) — 관리자 페이지 목록용 최소 기록
  return cred.user;
}

/* ============================================================
 * v6) 카카오 로그인 — Kakao JS SDK(웹) · 앱 네이티브 브리지(Android v1.0.7+)
 *  - 카카오 앱 '사주매치'(앱 ID 1721526)의 공개 클라이언트 키만 쓴다(비밀값 아님 · 앱 키는 공개 값).
 *      · JavaScript 키  : 웹 Kakao JS SDK 초기화(Kakao.init)
 *      · REST API 키    : Worker 가 인가 code → 토큰 교환에 사용(Worker 서버 쪽)
 *      · 네이티브 앱 키 : Android 앱 SDK 전용(앱 코드에만 있음 · 여기서는 안내용 상수)
 *  - 공통 마무리: Worker POST /auth/kakao → { ok, customToken, uid:"kakao:<회원번호>", profile } →
 *      Firebase signInWithCustomToken → onAuthStateChanged 로 앱 전체 UI 갱신.
 *      카카오는 이메일을 주지 않으므로(비즈 앱 전환 전) 회원 식별은 커스텀 토큰 uid "kakao:<회원번호>" 이다.
 *  - 웹: Kakao.Auth.authorize({ redirectUri, state: 'saju:<돌아올 경로>' }) 로 같은 탭을 카카오 로그인 화면으로
 *      보내고, https://saju-match.com/…?code=…&state=… 로 돌아오면 resumeKakaoRedirectSignIn() 이 마무리한다.
 *  - 앱: __sajuNativeBridge.signInWithKakaoNative() → 네이티브 카카오 SDK 로그인 → 네이티브가 Worker 로
 *      accessToken 전달 → _onKakaoCustomToken(customToken) → signInWithKakaoCustomToken() (Firebase 로그인 완료).
 * ============================================================ */
export const KAKAO_APP_ID = "1721526";
export const KAKAO_JS_KEY = "c3402e1ab09e8b16e9e058f0f4ef42ea";
export const KAKAO_REST_API_KEY = "1248909fb3eee84629476943b0da24ba";
export const KAKAO_NATIVE_APP_KEY = "fc6b437ec578c28e282116a71aa53545";
export const KAKAO_AUTH_WORKER_URL = "https://saju-kakao-auth.mook03.workers.dev/auth/kakao";
const KAKAO_JS_SDK_URL = "https://t1.kakaocdn.net/kakao_js_sdk/2.8.0/kakao.min.js";
const KAKAO_REDIRECT_URIS = ["https://saju-match.com/", "https://saju-match.com/matching/"];
const KAKAO_STATE_PREFIX = "saju:";
const KAKAO_PENDING_KEY = "sajuKakaoLoginPending";
const KAKAO_ERROR_KEY = "sajuKakaoLoginError";
const KAKAO_ERROR_TTL_MS = 5 * 60 * 1000;

let kakaoSdkPromise = null;
function loadKakaoSdk() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.Kakao && window.Kakao.Auth && typeof window.Kakao.Auth.authorize === "function") {
    try { if (typeof window.Kakao.init === "function" && typeof window.Kakao.isInitialized === "function" && !window.Kakao.isInitialized()) window.Kakao.init(KAKAO_JS_KEY); } catch (_) { /* ignore */ }
    return Promise.resolve(window.Kakao);
  }
  if (kakaoSdkPromise) return kakaoSdkPromise;
  kakaoSdkPromise = new Promise((resolve, reject) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      if (!ok) { kakaoSdkPromise = null; reject(new Error("Kakao JS SDK load failed")); return; }
      try {
        if (window.Kakao && typeof window.Kakao.init === "function" && !(typeof window.Kakao.isInitialized === "function" && window.Kakao.isInitialized())) {
          window.Kakao.init(KAKAO_JS_KEY);
        }
        resolve(window.Kakao);
      } catch (e) { kakaoSdkPromise = null; reject(e); }
    };
    try {
      const s = document.createElement("script");
      s.src = KAKAO_JS_SDK_URL;
      s.async = true;
      s.setAttribute("data-saju-kakao-sdk", "1");
      s.onload = () => done(true);
      s.onerror = () => done(false);
      (document.head || document.documentElement).appendChild(s);
      setTimeout(() => done(!!(window.Kakao && window.Kakao.Auth)), 8000);
    } catch (e) { kakaoSdkPromise = null; reject(e); }
  });
  return kakaoSdkPromise;
}

/* 카카오 로그인 리다이렉트 URI — 등록된 두 주소(https://saju-match.com/, /matching/)만 쓴다 */
function kakaoRedirectUri() {
  let path = "/";
  try { path = String(location.pathname || "/"); } catch (_) { /* ignore */ }
  return /^\/matching(\/|$)/.test(path) ? KAKAO_REDIRECT_URIS[1] : KAKAO_REDIRECT_URIS[0];
}

/* Worker POST /auth/kakao — { code, redirectUri } 또는 { accessToken } → { ok, customToken, uid, profile } */
async function postKakaoAuth(payload) {
  let res;
  try {
    res = await fetch(KAKAO_AUTH_WORKER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {})
    });
  } catch (_) {
    const err = new Error("Kakao auth worker unreachable");
    err.code = "auth/kakao-network";
    throw err;
  }
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok || !data || data.ok !== true || typeof data.customToken !== "string" || !data.customToken) {
    const reason = (data && typeof data.error === "string" && data.error) || ("http_" + res.status);
    const err = new Error("Kakao auth failed: " + reason);
    err.code = "auth/kakao-" + String(reason).replace(/[^a-zA-Z0-9_]+/g, "_");
    err.status = res.status;
    err.reason = reason;
    throw err;
  }
  return data;
}

/* Firebase 커스텀 토큰 로그인 완료(공통) — 웹 리다이렉트 복귀·앱 네이티브 브리지 둘 다 이 함수를 쓴다 */
async function signInWithCustomTokenSession(customToken) {
  if (!customToken || typeof customToken !== "string") {
    const err = new Error("Kakao custom token is missing");
    err.code = "auth/missing-kakao-custom-token";
    throw err;
  }
  try { await setPersistence(auth, browserLocalPersistence); } catch (_) { /* ignore */ }
  const cred = await signInWithCustomToken(auth, customToken);
  currentUser = cred.user;
  try { await cred.user.getIdToken(true); } catch (_) { /* ignore */ }
  return cred.user;
}

/* 카카오 로그인 실패 코드별 한글 안내 */
export function kakaoAuthErrorMessage(e) {
  const code = String((e && e.code) || "");
  const msg = (e && e.message) || "";
  if (code === "auth/kakao-native-cancelled" || code === "auth/native-cancelled") return "카카오 로그인을 취소했어요.";
  if (code === "auth/kakao-native-timeout") return "카카오 로그인 응답이 없어요. 다시 시도해 주세요.";
  if (code === "auth/kakao-native-auth_bridge_missing") return "로그인 처리 모듈을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.";
  if (code === "auth/kakao-native-unavailable" || code === "auth/kakao-native-unsupported") return "이 기기에서는 앱 안 카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.";
  if (code === "auth/kakao-network") return "네트워크 연결을 확인하고 다시 시도해 주세요.";
  if (code === "auth/kakao-sdk-load" || code === "auth/kakao-authorize") return "카카오 로그인 화면을 열지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.";
  if (code === "auth/kakao-invalid_kakao_token" || code === "auth/kakao-kakao_code_exchange_failed") return "카카오 로그인 확인에 실패했어요. 다시 시도해 주세요.";
  if (code === "auth/kakao-invalid_redirect_uri") return "지금 주소에서는 카카오 로그인을 쓸 수 없어요. saju-match.com 공식 주소에서 다시 시도해 주세요.";
  if (code === "auth/kakao-server_not_configured" || code === "auth/kakao-token_sign_failed") return "카카오 로그인이 아직 준비 중이에요. 잠시 후 다시 시도해 주세요.";
  if (code === "auth/kakao-kakao_unreachable") return "카카오 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
  if (/^auth\/kakao-native-/.test(code) && msg) return msg;
  return "카카오 로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

/* 카카오 로그인 — 앱(Android v1.0.7+)은 네이티브, 웹은 Kakao JS SDK 리다이렉트. */
export async function signInWithKakao(opts = {}) {
  if (currentUser) return currentUser;
  const nb = (typeof window !== "undefined") ? window.__sajuNativeBridge : null;
  if (nb && nb.isNative === true && nb.platform === "android" && typeof nb.signInWithKakaoNative === "function") {
    try {
      const res = await nb.signInWithKakaoNative({ location: opts.location || "", page: opts.page || "" });
      if (res && res.ok) {
        const u = res.user || auth.currentUser || { uid: res.uid || "", email: "", displayName: res.displayName || "" };
        currentUser = u;
        return u;
      }
      const ne = new Error((res && res.message) || "Kakao sign-in failed");
      ne.code = (res && res.code) || "auth/kakao-native-failed";
      throw ne;
    } catch (e) {
      const code = (e && e.code) || "auth/kakao-native-failed";
      if (!e.code) { try { e.code = code; } catch (_) { /* ignore */ } }
      logLoginError(code, { method: "kakao_native", location: opts.location, page: opts.page });
      throw e;
    }
  }
  // 웹 브라우저: Kakao JS SDK authorize 로 같은 탭 이동 → 돌아오면 resumeKakaoRedirectSignIn() 이 마무리
  try {
    await loadKakaoSdk();
  } catch (_) {
    const err = new Error("Kakao JS SDK load failed");
    err.code = "auth/kakao-sdk-load";
    logLoginError(err.code, { method: "kakao", location: opts.location, page: opts.page });
    throw err;
  }
  const redirectUri = kakaoRedirectUri();
  let returnTo = "/";
  try { returnTo = String(location.pathname || "/") + String(location.search || "") + String(location.hash || ""); } catch (_) { /* ignore */ }
  try {
    sessionStorage.setItem(KAKAO_PENDING_KEY, JSON.stringify({ at: Date.now(), redirectUri, returnTo, location: opts.location || "" }));
  } catch (_) { /* ignore */ }
  try {
    window.Kakao.Auth.authorize({ redirectUri, state: KAKAO_STATE_PREFIX + encodeURIComponent(returnTo) });
  } catch (_) {
    const err = new Error("Kakao authorize failed");
    err.code = "auth/kakao-authorize";
    logLoginError(err.code, { method: "kakao", location: opts.location, page: opts.page });
    throw err;
  }
  return null; // 카카오 로그인 화면으로 이동 중
}

/* 돌아올 경로에 매칭용 from=kakao_login 을 붙인다(매칭 등록 화면의 '카카오 로그인 완료' 안내). 실패 시엔 떼어 낸다. */
function kakaoReturnUrlWithFrom(returnTo, withFrom) {
  try {
    const u = new URL(returnTo, "https://saju-match.com");
    if (/^\/matching(\/|$)/.test(u.pathname)) {
      if (withFrom && !u.searchParams.get("from")) u.searchParams.set("from", "kakao_login");
      if (!withFrom && u.searchParams.get("from") === "kakao_login") u.searchParams.delete("from");
    }
    return u.pathname + (u.search || "") + (u.hash || "");
  } catch (_) { return returnTo; }
}

const KAKAO_RESUME_KEY = "sajuKakaoResumeInFlight";
let kakaoResumePromise = null;
/* 카카오 로그인 리다이렉트 복귀 처리 — URL 의 code·state(saju:…) 가 있으면 Worker → Firebase 로그인을 마치고 원래 경로로 돌아간다. */
export function resumeKakaoRedirectSignIn() {
  if (kakaoResumePromise) return kakaoResumePromise;
  kakaoResumePromise = (async () => {
    if (typeof window === "undefined" || !window.location) return null;
    let code = "", state = "";
    try {
      const sp = new URLSearchParams(window.location.search || "");
      code = sp.get("code") || "";
      state = sp.get("state") || "";
    } catch (_) { return null; }
    if (!code || state.indexOf(KAKAO_STATE_PREFIX) !== 0) return null;
    let pending = null;
    try { pending = JSON.parse(sessionStorage.getItem(KAKAO_PENDING_KEY) || "null"); } catch (_) { pending = null; }
    const redirectUri = (pending && KAKAO_REDIRECT_URIS.indexOf(pending.redirectUri) >= 0) ? pending.redirectUri : kakaoRedirectUri();
    let returnTo = "";
    try { returnTo = decodeURIComponent(state.slice(KAKAO_STATE_PREFIX.length)); } catch (_) { returnTo = ""; }
    if (!returnTo || returnTo.charAt(0) !== "/" || returnTo.indexOf("//") === 0) returnTo = redirectUri;
    const okUrl = kakaoReturnUrlWithFrom(returnTo, true);
    try {
      const data = await postKakaoAuth({ code, redirectUri });
      await signInWithCustomTokenSession(data.customToken);
      try { sessionStorage.removeItem(KAKAO_PENDING_KEY); sessionStorage.removeItem(KAKAO_ERROR_KEY); } catch (_) { /* ignore */ }
      window.location.replace(okUrl);
      return data;
    } catch (e) {
      const ec = (e && e.code) || "auth/kakao-failed";
      if (ec !== "auth/missing-kakao-custom-token") {
        logLoginError(ec, { method: "kakao", location: (pending && pending.location) || "kakao_redirect", page: (typeof location !== "undefined" ? location.pathname : "/") });
      }
      try { sessionStorage.removeItem(KAKAO_PENDING_KEY); } catch (_) { /* ignore */ }
      try { sessionStorage.setItem(KAKAO_ERROR_KEY, JSON.stringify({ code: ec, at: Date.now() })); } catch (_) { /* ignore */ }
      try { window.location.replace(kakaoReturnUrlWithFrom(returnTo, false)); } catch (_) { /* ignore */ }
      return null;
    }
  })();
  return kakaoResumePromise;
}

/* 리다이렉트로 돌아온 카카오 로그인 실패를 화면에 알린다 — /matching/ 은 자체 오류 영역에 표시하고, 다른 페이지는 토스트 */
function showPendingKakaoError() {
  try {
    const raw = sessionStorage.getItem(KAKAO_ERROR_KEY);
    if (!raw) return false;
    let path = "/";
    try { path = String(location.pathname || "/"); } catch (_) { /* ignore */ }
    if (/^\/matching(\/|$)/.test(path)) return true; // matching.js 가 읽어 오류 영역에 표시
    sessionStorage.removeItem(KAKAO_ERROR_KEY);
    const info = JSON.parse(raw) || {};
    if (Date.now() - (Number(info.at) || 0) > KAKAO_ERROR_TTL_MS) return false;
    showSajuIaToast(kakaoAuthErrorMessage({ code: info.code || "" }));
    return true;
  } catch (_) { return false; }
}
/* 매칭 페이지(matching.js)가 꺼내 쓰는 최근 카카오 로그인 오류(5분 이내, 한 번 꺼내면 지워진다) */
export function consumeKakaoRedirectError() {
  try {
    const raw = sessionStorage.getItem(KAKAO_ERROR_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KAKAO_ERROR_KEY);
    const info = JSON.parse(raw) || {};
    if (Date.now() - (Number(info.at) || 0) > KAKAO_ERROR_TTL_MS) return null;
    return { code: info.code || "" };
  } catch (_) { return null; }
}

/* ============================================================
 * v6-b) 하단 5탭 '매칭' 알림 배지 · 앱 로그인 상태 공유 · ?login= / ?logout= 빠른 실행
 *  - 배지: 로그인 상태일 때만 내가 받은 대기 중(pending) 매칭 요청 수를 센다.
 *      · firestore.rules 의 본인 참여 목록 쿼리(members array-contains 내 uid)만 사용 — 규칙 밖 접근 없음.
 *      · 웹: [data-match-badge] 요소(홈 하단 5탭의 '매칭' 탭) · 앱: __sajuNativeBridge.setMatchBadge(n) (네이티브 5탭 바).
 *      · 매칭 페이지(matching.js)가 요청 목록을 새로 읽을 때마다 window.__sajuMatchBadgeNotify(n) 으로 즉시 맞춘다.
 *  - 앱 상태 공유: 로그인/로그아웃 때 __sajuNativeBridge.setAuthState({uid,name,email,provider} | null) →
 *      앱 시작 화면(로컬 셸)의 우상단 로그인 아이콘이 '내 계정·로그아웃'을 보여 줄 수 있다.
 *  - 빠른 실행: 앱 시작 화면 로그인 아이콘에서 넘어온 /?login=google|kakao|email · /?logout=1 을 한 번 처리한다.
 * ============================================================ */
let matchBadgeSeq = 0;
let matchBadgeLast = 0;
export function setMatchBadge(count) {
  const c = Math.max(0, Math.min(999, Number(count) || 0));
  matchBadgeLast = c;
  try {
    const nb = (typeof window !== "undefined") ? window.__sajuNativeBridge : null;
    if (nb && typeof nb.setMatchBadge === "function") nb.setMatchBadge(c);
  } catch (_) { /* ignore */ }
  try {
    document.querySelectorAll("[data-match-badge]").forEach((el) => {
      el.textContent = c > 99 ? "99+" : String(c);
      el.hidden = !(c > 0);
      el.classList.toggle("is-on", c > 0);
    });
    document.querySelectorAll("[data-match-tab]").forEach((el) => el.classList.toggle("has-badge", c > 0));
  } catch (_) { /* ignore */ }
  return c;
}
export function getMatchBadge() { return matchBadgeLast; }

function hasMatchBadgeHost() {
  try {
    const nb = (typeof window !== "undefined") ? window.__sajuNativeBridge : null;
    if (nb && typeof nb.setMatchBadge === "function") return true;
    return !!document.querySelector("[data-match-badge]");
  } catch (_) { return false; }
}

/* 내가 받은 '대기 중(pending)' 매칭 요청 수 → 배지 갱신 */
export async function refreshMatchBadge(user) {
  const u = user || currentUser;
  if (!hasMatchBadgeHost()) return matchBadgeLast;
  if (!u || !u.uid) return setMatchBadge(0);
  const seq = ++matchBadgeSeq;
  try {
    const snap = await getDocs(query(collection(db, "match_requests"), where("members", "array-contains", u.uid)));
    if (seq !== matchBadgeSeq) return matchBadgeLast;
    if (!currentUser || currentUser.uid !== u.uid) return matchBadgeLast;
    let n = 0;
    snap.forEach((d) => {
      const r = (d && d.data && d.data()) || {};
      if (r.toUid === u.uid && r.status === "pending") n += 1;
    });
    return setMatchBadge(n);
  } catch (e) {
    console.warn("match badge refresh skipped:", (e && e.code) || e);
    return matchBadgeLast;
  }
}

/* 앱 네이티브 브리지(v1.0.7+)에 로그인 상태를 알린다 — 앱 시작 화면 우상단 로그인 아이콘용 */
function notifyNativeAuth(u) {
  const nb = (typeof window !== "undefined") ? window.__sajuNativeBridge : null;
  if (!nb || typeof nb.setAuthState !== "function") return;
  if (!u || !u.uid) { nb.setAuthState(null); return; }
  let provider = "google";
  const uid = String(u.uid || "");
  if (uid.indexOf("kakao:") === 0) provider = "kakao";
  else if (u.isAnonymous) provider = "anonymous";
  else if ((u.providerData || []).some((p) => p && p.providerId === "password")) provider = "email";
  nb.setAuthState({ uid: uid, name: u.displayName || "", email: u.email || "", provider: provider });
}

/* 앱 시작 화면에서 넘어온 빠른 로그인/로그아웃 요청 처리 (?login=google|kakao|email · ?logout=1) */
function runQuickAuthAction(u) {
  let sp;
  try { sp = new URLSearchParams(location.search || ""); } catch (_) { return; }
  const want = sp.get("login");
  const wantLogout = sp.get("logout");
  if (!want && !wantLogout) return;
  try {
    sp.delete(wantLogout ? "logout" : "login");
    const qs = sp.toString();
    history.replaceState(history.state, "", String(location.pathname || "/") + (qs ? "?" + qs : "") + String(location.hash || ""));
  } catch (_) { /* ignore */ }
  if (wantLogout) { signOutGoogle().catch(() => {}); return; }
  if (u) return;
  if (want === "google") { signInWithGoogle({ location: "quick_login_google" }).catch(() => {}); }
  else if (want === "kakao") { signInWithKakao({ location: "quick_login_kakao" }).catch(() => {}); }
  else if (want === "email") { openEmailLinkDialog({ location: "quick_login_email", page: location.pathname }); }
}

if (typeof window !== "undefined") {
  try { window.__sajuMatchBadgeNotify = function (n) { return setMatchBadge(n); }; } catch (_) { /* ignore */ }
  try {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && currentUser && hasMatchBadgeHost()) refreshMatchBadge(currentUser);
    });
  } catch (_) { /* ignore */ }
}

if (typeof window !== "undefined") {
  try {
    window.__sajuAuthBridge = Object.assign(window.__sajuAuthBridge || {}, {
      signInWithGoogleIdToken: async function (idToken) { 
        try {
          const user = await signInWithGoogleIdToken(idToken);
          return { ok: true, uid: user.uid, email: user.email || "", displayName: user.displayName || "", user };
        } catch (e) {
          const code = (e && e.code) || "auth/unknown";
          let message = "";
          try { message = googleAuthErrorMessage(e); } catch (_) { /* ignore */ }
          try { logLoginError(code, { method: "google_native", location: "native_app", page: typeof location !== "undefined" ? location.pathname : "/" }); } catch (_) { /* ignore */ }
          return { ok: false, code, message };
        }
      },
      /* 앱(v1.0.7+) 네이티브 카카오 로그인 결과(Worker 가 발급한 Firebase 커스텀 토큰) → Firebase 로그인 완료 */
      signInWithKakaoCustomToken: async function (customToken) {
        try {
          const user = await signInWithCustomTokenSession(customToken);
          return { ok: true, uid: user.uid, email: user.email || "", displayName: user.displayName || "", user };
        } catch (e) {
          const code = (e && e.code) || "auth/kakao-unknown";
          let message = "";
          try { message = kakaoAuthErrorMessage(e); } catch (_) { /* ignore */ }
          try { logLoginError(code, { method: "kakao_native", location: "native_app", page: typeof location !== "undefined" ? location.pathname : "/" }); } catch (_) { /* ignore */ }
          return { ok: false, code, message };
        }
      }
    });
  } catch (_) { /* ignore */ }
}

/* 모듈을 불러오는 모든 페이지에서: 이메일 로그인 링크로 돌아왔으면 자동 완료 + 보조 링크 장식 + 카카오 리다이렉트 복귀 */
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const boot = () => {
    try { resumeEmailSignInLink(); } catch (_) { /* ignore */ }
    try { resumeKakaoRedirectSignIn(); } catch (_) { /* ignore */ }
    try { showPendingKakaoError(); } catch (_) { /* ignore */ }
    try { startEmailAltDecorator(); } catch (_) { /* ignore */ }
    try { initAccount().then((u) => { try { runQuickAuthAction(u); } catch (_) { /* ignore */ } }); } catch (_) { /* ignore */ }
  };
  if (document.body) setTimeout(boot, 0);
  else document.addEventListener("DOMContentLoaded", boot, { once: true });
}
