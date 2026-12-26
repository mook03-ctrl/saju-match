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
 * ============================================================ */

import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, setPersistence, browserLocalPersistence,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp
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
function maybeTrackLoginSuccess(u) {
  if (!u || !u.uid) return;
  const p = readPendingCta();
  if (!p) return;
  if (loginSuccessUid === u.uid + "|" + p.at) return;
  loginSuccessUid = u.uid + "|" + p.at;
  trackLoginSuccess(p.location);
}

/* 이 모듈을 불러온 어느 페이지에서든 Google 로그인(팝업·리다이렉트·복원)이 끝나면 1회 동기화 */
onAuthStateChanged(auth, (u) => {
  if (!u) return;
  syncSignupRecord(u);
  maybeTrackLoginSuccess(u);
});

/* Google 로그아웃 — 비밀번호를 따로 두지 않으므로 언제든 이 한 번으로 로그아웃된다 */
export async function signOutGoogle() {
  try {
    await signOut(auth);
    currentUser = null;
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

/* Google 간편 로그인 — 팝업 우선, 팝업이 막히면 같은 탭 redirect 로 이어 간다 */
export async function signInWithGoogle(opts = {}) {
  if (currentUser) return currentUser;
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
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      if (typeof opts.beforeRedirect === "function") { try { opts.beforeRedirect(); } catch (_) { /* ignore */ } }
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw e;
  }
}

export function googleAuthErrorMessage(e) {
  const code = e?.code || "";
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
