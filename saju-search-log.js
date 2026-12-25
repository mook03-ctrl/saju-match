/* ============================================================
 * 사주매치 · 사주 검색 히스토리 공통 로거 (saju-search-log.js v1)
 *  - 모든 사주 입력 페이지(홈의 외모·이상형 / 오늘의 운세 / 낮사밤사 / 궁합, /goals/, /love-guide/,
 *    /pastlife/, /2027/, /manseryeok/, /destiny/, /ilju/, /invite/)가 같은 형식으로
 *    Firestore saju_searches 컬렉션에 한 줄을 남긴다.
 *  - 화면을 절대 막지 않는다: 호출 즉시 반환(fire-and-forget)하고, 실패해도 조용히 무시한다.
 *  - 중복 방지: 같은 탭에서 같은 source|dob|time|gender 가 30초 안에 다시 불리면
 *    (더블클릭·자동 재계산·뒤로가기 복원) 한 번만 저장한다(sessionStorage + 메모리).
 *  - Firebase는 처음 필요할 때만 동적으로 불러오고, 이미 초기화된 앱(app.js·account.js 등)을
 *    그대로 재사용한다(getApps().length ? getApps()[0] : initializeApp(firebaseConfig)).
 *  - saju_searches 규칙은 기존 그대로(allow create: if true) — 규칙 수정은 필요 없다.
 *  - 저장 필드: name, dob, time(미상이면 "모름"), gender, source, lang('ko'|'ja'), timestamp
 *    (+ 선택: primaryElement, dominantTenGod)
 * ============================================================ */

const firebaseConfig = {
  apiKey: "AIzaSyBUqe-XAbE1XkUh0i511LJ82emllR1AAFQ",
  authDomain: "tellmescret.firebaseapp.com",
  projectId: "tellmescret",
  storageBucket: "tellmescret.firebasestorage.app",
  messagingSenderId: "373304860236",
  appId: "1:373304860236:web:f70646ad6e4c0f68361ee9"
};

const DEDUPE_KEY = "sajuSearchLogRecent_v1";
const DEDUPE_MS = 30000;
const memRecent = Object.create(null);
let fbPromise = null;

function recentMap() {
  const out = Object.create(null);
  try {
    const raw = sessionStorage.getItem(DEDUPE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const k of Object.keys(parsed)) out[k] = Number(parsed[k]) || 0;
      }
    }
  } catch (_) { /* sessionStorage를 못 쓰는 환경: 메모리만 사용 */ }
  for (const k of Object.keys(memRecent)) {
    if (!out[k] || memRecent[k] > out[k]) out[k] = memRecent[k];
  }
  return out;
}

function wasLoggedRecently(key, now) {
  const prev = recentMap()[key] || 0;
  return prev > 0 && (now - prev) < DEDUPE_MS;
}

function markLogged(key, now) {
  memRecent[key] = now;
  try {
    const out = recentMap();
    for (const k of Object.keys(out)) {
      if ((now - out[k]) >= DEDUPE_MS * 4) delete out[k];
    }
    out[key] = now;
    sessionStorage.setItem(DEDUPE_KEY, JSON.stringify(out));
  } catch (_) { /* ignore */ }
}

/* Firebase 앱·Firestore는 처음 기록할 때 한 번만 불러온다(CDN 로드 실패가 페이지 계산을 막지 않도록). */
function loadFirestore() {
  if (!fbPromise) {
    fbPromise = Promise.all([
      import("https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js")
    ]).then(([appMod, fsMod]) => {
      const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(firebaseConfig);
      return {
        db: fsMod.getFirestore(app),
        addDoc: fsMod.addDoc,
        collection: fsMod.collection,
        serverTimestamp: fsMod.serverTimestamp
      };
    }).catch((err) => {
      fbPromise = null;
      throw err;
    });
  }
  return fbPromise;
}

/*
 * logSajuSearch({ name, dob, time, gender, source, lang, primaryElement, dominantTenGod, timeUnknown })
 *  - dob(YYYY-MM-DD)가 없으면 저장하지 않는다.
 *  - timeUnknown === true 이면 time은 "모름"으로 저장한다.
 *  - 반환값: 저장했으면 true, 중복·실패 등으로 건너뛰면 false (Promise, 절대 reject하지 않음)
 */
export function logSajuSearch(input) {
  try {
    const o = input || {};
    const dob = String(o.dob || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return Promise.resolve(false);
    const time = o.timeUnknown ? "모름" : String(o.time || "").trim();
    const gender = (o.gender === "male" || o.gender === "female") ? o.gender : "";
    const source = String(o.source || "").trim().slice(0, 40) || "unknown";
    const lang = o.lang === "ja" ? "ja" : "ko";
    const name = String(o.name || "").trim().slice(0, 20);

    const dedupeKey = [source, dob, time, gender].join("|");
    const now = Date.now();
    if (wasLoggedRecently(dedupeKey, now)) return Promise.resolve(false);
    markLogged(dedupeKey, now);

    const doc = { name, dob, time, gender, source, lang };
    if (o.primaryElement) doc.primaryElement = String(o.primaryElement).slice(0, 2);
    if (o.dominantTenGod) doc.dominantTenGod = String(o.dominantTenGod).slice(0, 4);

    return loadFirestore().then((fb) => {
      doc.timestamp = fb.serverTimestamp();
      return fb.addDoc(fb.collection(fb.db, "saju_searches"), doc).then(() => true);
    }).catch(() => false);
  } catch (_) {
    return Promise.resolve(false);
  }
}
