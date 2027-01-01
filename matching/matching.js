/* ============================================================
 * 사주매치 · 운명의 사랑 매칭 (v1.5, 2026-12-20 — 사주 인상·호감 분위기: 도화살 핵심 축 + 가감점, 매력 타입·선천/후천·체감 매력)
 *  - Firebase Auth(Google 원클릭 간편 로그인 우선 + 기존 이메일/비밀번호 로그인·가입) + Cloud Firestore
 *  - 기존 사이트(saju-match.com)의 만세력 계산 로직·궁합 계산 로직 재사용
 *  - 결제(PG) 연동 전 1차 버전:
 *      · 가입(간편 로그인·이메일 인증) 무료 열람권 1장 (규칙으로 1회 제한)
 *      · 목록·요청·수락·연락처 교환 무료
 *      · 상대 상세 프로필 + 궁합 상세 리포트만 열람권 1장 (30일 재열람 무료)
 *      · 유료 충전(첫 결제 5장 1,500원 / 정가 5장 2,900원)은 "곧 오픈" 안내만 표시
 * ============================================================ */

import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, setPersistence, browserLocalPersistence,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  sendEmailVerification, sendPasswordResetEmail, reload,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  signInAnonymously, linkWithPopup, linkWithRedirect
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, addDoc, deleteDoc,
  query, where, limit, startAfter, serverTimestamp, Timestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import {
  SAJU_MONETIZATION, SHOW_PAID_UI, getSectionMode, isNobleUnlocked,
  evaluateNobleSaju, evaluateNobleFromSummary,
  renderNobleBlock, nobleFreeCardHtml, nobleMiniHtml, nobleMeCardHtml,
  requestNobleUnlock, makeNobleSpecs, setAdultGate, refreshNobleBlocks
} from "../saju-noble.js?v=23";
import {
  TEN_GOD_SEX, SEX_TAG, EL_OVER_SEX, TOUCH_LABEL, TOUCH_PAIR_SEX, EL_STAMINA,
  SEDUCE_TEMPO, SEDUCE_TG, SEDUCE_TOUCH, SEDUCE_EL
} from "../saju-noble-data.js?v=8";
import { initShareActions } from "../saju-share.js?v=2";
import {
  isInAppBrowser, getInAppBlockError, trackLoginCta as trackSharedLoginCta,
  googleAuthErrorMessage as sharedGoogleAuthErrorMessage, openEmailLinkDialog,
  signInWithKakao, kakaoAuthErrorMessage, consumeKakaoRedirectError
} from "../account.js?v=7";

/* ------------------------------------------------------------
 * Firebase 설정 (기존 app.js / admin/index.html 과 동일한 tellmescret)
 * ------------------------------------------------------------ */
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

const CONSENT_VERSION = "2026-12-18";
const PREFILL_KEY = "sajuMatchPrefill";
const PREFILL_TTL_MS = 12 * 60 * 60 * 1000;
const LIST_LIMIT = 24;
// 매칭 목록 조회: firestore.rules 상 목록 쿼리 limit ≤ 30 이므로 30개씩 커서 페이지네이션으로
// 공개·활성 이성 회원 전체를 읽은 뒤 궁합 점수 상위 LIST_LIMIT명만 남긴다(안전 상한 600명 / 20페이지).
const LIST_FETCH_PAGE_SIZE = 30;
const LIST_FETCH_MAX_PAGES = 20;
const LIST_FETCH_MAX_DOCS = 600;
// 매칭 목록 자동 갱신: 회원이 늘고 매칭이 진행되면 목록이 저절로 최신 상태가 되도록 주기적으로 조용히 다시 불러온다.
const LIST_AUTO_REFRESH_MS = 60 * 1000;
let listAutoRefreshTimer = null;
let listAutoRefreshBusy = false;
const DAILY_REQUEST_LIMIT = 5;
const PENDING_REQUEST_LIMIT = 10;
const REQUEST_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const REVIEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const REJECT_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
const BASE_PATH = (() => {
  const p = location.pathname;
  if (p.endsWith("/")) return p;
  return p.replace(/[^/]*$/, "");
})();
const VERIFY_CONTINUE_URL = `${location.origin}${BASE_PATH}?verified=1`;

/* ------------------------------------------------------------
 * '추천 인연 더보기' — 광고 시청 후 다음 후보 잠금 해제
 *  · 추천 덱은 궁합 점수(overall) 높은 순으로 initialCount명만 먼저 보여 주고,
 *    덱 끝의 '더보기' 카드를 누르면 광고(AdSense Ad Placement API 보상형 adBreak)를
 *    재생한 뒤 batchSize명을 이어서 연다.
 *  · AdSense 승인 전이거나 광고가 응답하지 않으면 같은 버튼이 fallbackCountdownSec초
 *    스폰서 안내 모달을 보여 주고 이어서 열어 준다(사용자가 바로 흐름을 체험).
 *  · 전체 후보 수는 화면에 노출하지 않는다(인디케이터는 현재 열린 배치 기준).
 * ------------------------------------------------------------ */
const AD_MORE_CONFIG = {
  enabled: true,                       // false 면 광고 없이 바로 다음 후보를 연다(테스트용)
  provider: "adsense_adbreak",         // 'adsense_adbreak' | 'none'
  adsenseClient: "ca-pub-7863183620197765",
  adBreakType: "reward",               // AdSense Ad Placement API — 보상형(reward)
  adBreakName: "matching-more-candidates",
  initialCount: 10,                    // 처음 노출하는 상위 인연 수(궁합 점수 내림차순)
  batchSize: 5,                        // '더보기' 1회로 열리는 다음 후보 수
  fallbackCountdownSec: 3,             // 광고 미준비 시 스폰서 안내 카운트다운(초)
  adResponseTimeoutMs: 8000            // adBreak 응답 대기 상한(ms) — 넘기면 안내 모달로 전환
};

/* ------------------------------------------------------------
 * 사주 데이터 상수 (기존 app.js 와 동일 규칙)
 * ------------------------------------------------------------ */
const ELEMENTS = ["목", "화", "토", "금", "수"];
const ELEMENTS_KR = {
  "甲": "목", "乙": "목", "寅": "목", "卯": "목",
  "丙": "화", "丁": "화", "巳": "화", "午": "화",
  "戊": "토", "己": "토", "辰": "토", "戌": "토", "丑": "토", "未": "토",
  "庚": "금", "辛": "금", "申": "금", "酉": "금",
  "壬": "수", "癸": "수", "亥": "수", "子": "수"
};
const EL_INDEX = { "목": 0, "화": 1, "토": 2, "금": 3, "수": 4 };
const TEN_GODS_MAP = ["비겁", "식상", "재성", "관성", "인성"];
const ELEMENT_HAN = { "목": "木", "화": "火", "토": "土", "금": "金", "수": "水" };
const ELEMENT_COLOR = { "목": "var(--wood)", "화": "var(--fire)", "토": "var(--earth)", "금": "var(--metal)", "수": "var(--water)" };
const ELEMENT_CLASS = { "목": "el-wood", "화": "el-fire", "토": "el-earth", "금": "el-metal", "수": "el-water" };
/* 일간 오행별 닉네임 자동 색깔 접두사 — 오방색 기준 (목=푸른·화=붉은·토=노란·금=하얀·수=검은) */
const OHENG_NICK_COLOR = { "목": "푸른", "화": "붉은", "토": "노란", "금": "하얀", "수": "검은" };
const OHENG_COLOR_WORDS = ["푸른", "파란", "초록", "붉은", "빨간", "노란", "하얀", "검은"];
const NICK_COLOR_PLACEHOLDER = "오행 색깔";
const ZODIAC_BY_BRANCH = {
  "子": "쥐띠", "丑": "소띠", "寅": "호랑이띠", "卯": "토끼띠",
  "辰": "용띠", "巳": "뱀띠", "午": "말띠", "未": "양띠",
  "申": "원숭이띠", "酉": "닭띠", "戌": "개띠", "亥": "돼지띠"
};

function getTenGod(dmEl, otherEl) {
  if (!otherEl) return "";
  const diff = (EL_INDEX[otherEl] - EL_INDEX[dmEl] + 5) % 5;
  return TEN_GODS_MAP[diff];
}

/* 기존 app.js 의 calculateSaju 중 매칭에 필요한 부분(팔자·오행 분포·일간·격국)만 사용 */
function computeSaju(year, month, day, hour) {
  if (typeof Solar === "undefined") throw new Error("만세력 라이브러리를 불러오지 못했어요.");
  const solar = Solar.fromYmdHms(year, month, day, hour, 0, 0);
  const baZi = solar.getLunar().getEightChar();
  const palja = {
    yS: baZi.getYearGan(), yB: baZi.getYearZhi(),
    mS: baZi.getMonthGan(), mB: baZi.getMonthZhi(),
    dS: baZi.getDayGan(), dB: baZi.getDayZhi(),
    hS: baZi.getTimeGan(), hB: baZi.getTimeZhi()
  };
  const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  Object.values(palja).forEach(ch => {
    const el = ELEMENTS_KR[ch];
    if (el) counts[el]++;
  });
  const primaryElement = ELEMENTS_KR[palja.dS];
  const mBranchElement = ELEMENTS_KR[palja.mB];
  const dominantTenGod = getTenGod(primaryElement, mBranchElement) || "비겁";
  return { palja, counts, primaryElement, dominantTenGod };
}

function buildSajuSummaryFromInputs(birthDate, birthTime, opts = {}) {
  const dateParts = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? birthDate.split("-").map(Number) : null;
  const timeParts = /^\d{2}:\d{2}$/.test(birthTime) ? birthTime.split(":").map(Number) : null;
  if (!dateParts || !timeParts) return null;
  const [year, month, day] = dateParts;
  const [hour] = timeParts;
  const saju = computeSaju(year, month, day, hour);
  const timeUnknown = !!(opts && opts.timeUnknown);
  const palja = { ...saju.palja };
  let charmPalja = palja;
  let counts = saju.counts;
  if (timeUnknown) {
    // 시간 미상: 시주는 비우고(삼주) 분포도 년·월·일 6글자로 다시 센다.
    // palja(시주 12시 원국)는 귀격 계산처럼 여덟 글자가 필요한 곳에만 쓰고, 인상·호감 계산은 charmPalja를 쓴다.
    charmPalja = { ...palja, hS: "", hB: "" };
    counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
    Object.values(charmPalja).forEach(ch => { const el = ELEMENTS_KR[ch]; if (el) counts[el]++; });
  }
  const lackingElement = [...ELEMENTS].sort((a, b) => counts[a] - counts[b])[0];
  return {
    zodiac: ZODIAC_BY_BRANCH[saju.palja.yB] || "띠 정보 없음",
    ageBand: ageBandFromBirthDate(birthDate),
    timeUnknown: timeUnknown,
    palja: { ...palja },
    charmPalja: { ...charmPalja },
    summary: {
      primaryElement: saju.primaryElement,
      dominantTenGod: saju.dominantTenGod,
      dS: saju.palja.dS,
      dB: saju.palja.dB,
      dayMaster: saju.palja.dS,
      dayElement: saju.primaryElement,
      lackingElement: lackingElement,
      elementCounts: { ...counts }
    }
  };
}

/* 궁합 계산 — compat-engine.js 와 같은 규칙(대칭 E_SYNERGY · 충·합 고정점수 폐기 · 코드값 해시 제거) */
const E_SYNERGY = {
  "목": { "목": 70, "화": 88, "토": 50, "금": 50, "수": 88 },
  "화": { "목": 88, "화": 70, "토": 88, "금": 50, "수": 50 },
  "토": { "목": 50, "화": 88, "토": 70, "금": 88, "수": 50 },
  "금": { "목": 50, "화": 50, "토": 88, "금": 70, "수": 88 },
  "수": { "목": 88, "화": 50, "토": 50, "금": 88, "수": 70 }
};
const YUKHAP = { "子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯", "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午" };
const CHUNG = { "子": "午", "午": "子", "丑": "未", "未": "丑", "寅": "申", "申": "寅", "卯": "酉", "酉": "卯", "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳" };
const SAMHAP = [["亥", "卯", "未"], ["寅", "午", "戌"], ["巳", "酉", "丑"], ["申", "子", "辰"]];

/* ------------------------------------------------------------
 * 사주 해석용 천간·지지 속성 (성격·재물·은밀한 궁합 상세 해석에 사용)
 * ------------------------------------------------------------ */
const STEM_ATTR = {
  "甲": { el: "목", yy: "양" }, "乙": { el: "목", yy: "음" },
  "丙": { el: "화", yy: "양" }, "丁": { el: "화", yy: "음" },
  "戊": { el: "토", yy: "양" }, "己": { el: "토", yy: "음" },
  "庚": { el: "금", yy: "양" }, "辛": { el: "금", yy: "음" },
  "壬": { el: "수", yy: "양" }, "癸": { el: "수", yy: "음" }
};
const BRANCH_ATTR = {
  "子": { el: "수", yy: "양", dohwa: true }, "丑": { el: "토", yy: "음" },
  "寅": { el: "목", yy: "양" }, "卯": { el: "목", yy: "음", dohwa: true },
  "辰": { el: "토", yy: "양" }, "巳": { el: "화", yy: "음" },
  "午": { el: "화", yy: "양", dohwa: true }, "未": { el: "토", yy: "음" },
  "申": { el: "금", yy: "양" }, "酉": { el: "금", yy: "음", dohwa: true },
  "戌": { el: "토", yy: "양" }, "亥": { el: "수", yy: "음" }
};
const CHEONGAN_HAP = { "甲": "己", "己": "甲", "乙": "庚", "庚": "乙", "丙": "辛", "辛": "丙", "丁": "壬", "壬": "丁", "戊": "癸", "癸": "戊" };
const CHEONGAN_HAP_EL = { "甲己": "토", "乙庚": "금", "丙辛": "수", "丁壬": "목", "戊癸": "화" };
const CHEONGAN_CHUNG = { "甲": "庚", "庚": "甲", "乙": "辛", "辛": "乙", "丙": "壬", "壬": "丙", "丁": "癸", "癸": "丁" };
const GEN_NEXT = { "목": "화", "화": "토", "토": "금", "금": "수", "수": "목" };
const CTRL_NEXT = { "목": "토", "토": "수", "수": "화", "화": "금", "금": "목" };
const YUKHAP_EL = { "子丑": "토", "丑子": "토", "寅亥": "목", "亥寅": "목", "卯戌": "화", "戌卯": "화", "辰酉": "금", "酉辰": "금", "巳申": "수", "申巳": "수", "午未": "토", "未午": "토" };
const BANGHAP_GROUPS = [
  { el: "목", branches: ["寅", "卯", "辰"] },
  { el: "화", branches: ["巳", "午", "未"] },
  { el: "금", branches: ["申", "酉", "戌"] },
  { el: "수", branches: ["亥", "子", "丑"] }
];
const SAMHAP_GROUPS = [
  { el: "목", branches: ["亥", "卯", "未"] },
  { el: "화", branches: ["寅", "午", "戌"] },
  { el: "금", branches: ["巳", "酉", "丑"] },
  { el: "수", branches: ["申", "子", "辰"] }
];
const TEN_GOD_SHORT = {
  "비겁": "주관·독립심", "식상": "표현·아이디어", "재성": "현실·추진력", "관성": "책임·원칙", "인성": "수용·사색"
};

/* ------------------------------------------------------------
 * 예상 외모 이미지 매핑 (저장소 assets/appearance_types 의 실제 파일만 사용)
 *  - 기존 app.js 외모 이상형 결과와 같은 규칙
 *    경로: /assets/appearance_types/{여성|남성}/{일간오행}_{강한십성}_{vibe}/{파일}
 *    vibe: 식상·재성이 강하면 charm, 그 외에는 noble
 *    파일: 폴더에 실제로 있는 파일을 face1.png → face1.jpg → face.png → face.jpg 순으로 선택
 * ------------------------------------------------------------ */
const APPEARANCE_DIR = "/assets/appearance_types";
const APPEARANCE_FILES = {
  female: {
    "목_비겁_charm": "face1.png", "목_비겁_noble": "face_card.jpg", "목_식상_charm": "face1.png", "목_식상_noble": "face1.png", "목_재성_charm": "face_card.jpg",
    "목_재성_noble": "face1.png", "목_관성_charm": "face1.png", "목_관성_noble": "face1.png", "목_인성_charm": "face1.png", "목_인성_noble": "face1.png",
    "화_비겁_charm": "face1.png", "화_비겁_noble": "face1.png", "화_식상_charm": "face_card.jpg", "화_식상_noble": "face1.png", "화_재성_charm": "face_card.jpg",
    "화_재성_noble": "face1.png", "화_관성_charm": "face1.png", "화_관성_noble": "face1.png", "화_인성_charm": "face_card.jpg", "화_인성_noble": "face_card.jpg",
    "토_비겁_charm": "face1.png", "토_비겁_noble": "face1.png", "토_식상_charm": "face_card.jpg", "토_식상_noble": "face1.png", "토_재성_charm": "face1.png",
    "토_재성_noble": "face1.png", "토_관성_charm": "face1.png", "토_관성_noble": "face1.png", "토_인성_charm": "face1.png", "토_인성_noble": "face1.png",
    "금_비겁_charm": "face1.png", "금_비겁_noble": "face_card.jpg", "금_식상_charm": "face_card.jpg", "금_식상_noble": "face.png", "금_재성_charm": "face1.png",
    "금_재성_noble": "face1.png", "금_관성_charm": "face1.png", "금_관성_noble": "face_card.jpg", "금_인성_charm": "face1.png", "금_인성_noble": "face1.png",
    "수_비겁_charm": "face1.png", "수_비겁_noble": "face1.png", "수_식상_charm": "face1.png", "수_식상_noble": "face1.png", "수_재성_charm": "face1.png",
    "수_재성_noble": "face1.png", "수_관성_charm": "face1.png", "수_관성_noble": "face1.png", "수_인성_charm": "face1.png", "수_인성_noble": "face_card.jpg"
  },
  male: {
    "목_비겁_charm": "face1.png", "목_비겁_noble": "face_card.jpg", "목_식상_charm": "face_card.jpg", "목_식상_noble": "face1.png", "목_재성_charm": "face1.png",
    "목_재성_noble": "face1.png", "목_관성_charm": "face1.png", "목_관성_noble": "face1.png", "목_인성_charm": "face1.png", "목_인성_noble": "face1.png",
    "화_비겁_charm": "face1.png", "화_비겁_noble": "face1.png", "화_식상_charm": "face_card.jpg", "화_식상_noble": "face1.png", "화_재성_charm": "face_card.jpg",
    "화_재성_noble": "face1.png", "화_관성_charm": "face1.png", "화_관성_noble": "face1.png", "화_인성_charm": "face1.png", "화_인성_noble": "face_card.jpg",
    "토_비겁_charm": "face1.png", "토_비겁_noble": "face_card.jpg", "토_식상_charm": "face1.png", "토_식상_noble": "face1.png", "토_재성_charm": "face1.png",
    "토_재성_noble": "face1.png", "토_관성_charm": "face1.png", "토_관성_noble": "face1.png", "토_인성_charm": "face1.png", "토_인성_noble": "face1.png",
    "금_비겁_charm": "face1.png", "금_비겁_noble": "face_card.jpg", "금_식상_charm": "face1.png", "금_식상_noble": "face1.png", "금_재성_charm": "face_card.jpg",
    "금_재성_noble": "face1.png", "금_관성_charm": "face1.png", "금_관성_noble": "face1.png", "금_인성_charm": "face1.png", "금_인성_noble": "face_card.jpg",
    "수_비겁_charm": "face1.png", "수_비겁_noble": "face_card.jpg", "수_식상_charm": "face1.png", "수_식상_noble": "face1.png", "수_재성_charm": "face_card.jpg",
    "수_재성_noble": "face.jpg", "수_관성_charm": "face1.png", "수_관성_noble": "face_card.jpg", "수_인성_charm": "face1.png", "수_인성_noble": "face_card.jpg"
  }
};
function appearanceSrc(sajuSummary, gender) {
  const el = sajuSummary && sajuSummary.primaryElement;
  const tg = sajuSummary && sajuSummary.dominantTenGod;
  if (!ELEMENTS.includes(el) || !TEN_GODS_MAP.includes(tg)) return "";
  const gKey = gender === "female" ? "female" : "male";
  const gKr = gender === "female" ? "여성" : "남성";
  const vibe = (tg === "식상" || tg === "재성") ? "charm" : "noble";
  const file = (APPEARANCE_FILES[gKey] || {})[`${el}_${tg}_${vibe}`];
  if (!file) return "";
  return `${APPEARANCE_DIR}/${encodeURIComponent(gKr)}/${encodeURIComponent(`${el}_${tg}_${vibe}`)}/${file}`;
}
function appearanceFigureHtml(sajuSummary, gender, nickname, opts = {}) {
  const src = opts.src || appearanceSrc(sajuSummary, gender);
  const cls = opts.cls ? ` ${opts.cls}` : "";
  if (!src) {
    return `<div class="face-wrap face-fallback${cls}"><span class="face-fallback-mark">${esc(ELEMENT_HAN[sajuSummary && sajuSummary.primaryElement] || "緣")}</span></div>`;
  }
  return `<div class="face-wrap${cls}">
      <img class="face-img" src="${esc(src)}" alt="${esc(nickname || "상대")} 님의 사주 오행 기반 예상 외모 이미지" loading="eager" decoding="async" draggable="false">
      <span class="face-note">사주 기반 예상 외모</span>
    </div>`;
}
/* 샘플 프로필은 명시적 image 가 있으면 그 이미지를 우선 사용한다 (기존 에셋 파일 경로만 사용) */
function sampleFigureHtml(p, opts = {}) {
  return appearanceFigureHtml(p.sajuSummary, p.gender, p.nickname, { ...opts, src: p.imageSrc || "" });
}
function normGender(v) {
  const s = String(v || "").trim().toLowerCase();
  if (s === "male" || s === "m" || s === "남성" || s === "남") return "male";
  if (s === "female" || s === "f" || s === "여성" || s === "여") return "female";
  return "";
}

/* compat-engine.js computeCompat 와 동일 규칙 — 순서를 바꿔도 같은 점수(대칭), 해시 없음 */
const WANG_BRANCHES = ["子", "午", "卯", "酉"];
const PA_BRANCH_SET = new Set(["子酉", "酉子", "丑辰", "辰丑", "寅亥", "亥寅", "卯午", "午卯", "巳申", "申巳", "未戌", "戌未"]);
const HAE_BRANCH_SET = new Set(["子未", "未子", "丑午", "午丑", "寅巳", "巳寅", "卯辰", "辰卯", "申亥", "亥申", "酉戌", "戌酉"]);
function computeCompat(my, other) {
  if (!my || !other || !my.dS || !other.dS || !my.dB || !other.dB) return null;
  const clampPct = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number.isFinite(v) ? v : 50)));
  const el1 = my.primaryElement, el2 = other.primaryElement;
  const s1 = my.dS, s2 = other.dS, b1 = my.dB, b2 = other.dB;

  /* 1) 성격 궁합 — 일간 오행 관계(대칭) + 천간합·천간충·비화 음양 */
  let personality = (E_SYNERGY[el1] && E_SYNERGY[el1][el2]) || 55;
  if (CHEONGAN_HAP[s1] === s2) personality += 22;         // 천간합 — 오행은 상극이어도 서로 묶여 채워 주는 짝
  else if (CHEONGAN_CHUNG[s1] === s2) personality -= 6;   // 천간충 — 말의 온도가 달라 조율이 필요한 자리
  if (el1 === el2) {
    const yy1 = (STEM_ATTR[s1] || {}).yy, yy2 = (STEM_ATTR[s2] || {}).yy;
    personality += yy1 !== yy2 ? 4 : -2;                   // 비화 — 음양이 다르면 서로 받쳐 주고, 같으면 주도권 조율
  }
  personality = clampPct(personality, 30, 96);

  /* 2) 재물 시너지 — 일간 오행의 재성·식상 관계와 원국 오행 분포(각자 재성 개수) */
  const c1 = my.elementCounts || {}, c2 = other.elementCounts || {};
  const hasC1 = Object.keys(c1).length > 0, hasC2 = Object.keys(c2).length > 0;
  const cnt = (c, e) => Number(c && e && c[e] ? c[e] : 0);
  const wEl1 = CTRL_NEXT[el1], wEl2 = CTRL_NEXT[el2], fEl1 = GEN_NEXT[el1], fEl2 = GEN_NEXT[el2];
  let wealth = 62;
  if (el1 === el2) wealth += 4;
  if (CTRL_NEXT[el1] === el2 || CTRL_NEXT[el2] === el1) wealth += 14;   // 상대 일간이 내 재성 — 재물 감각이 살아나는 짝
  else if (GEN_NEXT[el1] === el2 || GEN_NEXT[el2] === el1) wealth += 8; // 식상생재로 이어지는 흐름
  if (hasC2 && cnt(c2, wEl1) >= 2) wealth += 5;
  if (hasC1 && cnt(c1, wEl2) >= 2) wealth += 5;
  if (hasC1 && hasC2) {
    const a = cnt(c1, wEl1) + cnt(c1, fEl1) >= 3;
    const b = cnt(c2, wEl2) + cnt(c2, fEl2) >= 3;
    if (a && b) wealth += 4; else if (!a && !b) wealth -= 3;
  }
  wealth = clampPct(wealth, 35, 95);

  /* 3) 은밀한 궁합 — 일지의 합·충·방합·오행 관계(대칭) */
  const b1el = (BRANCH_ATTR[b1] || {}).el || ELEMENTS_KR[b1] || "", b2el = (BRANCH_ATTR[b2] || {}).el || ELEMENTS_KR[b2] || "";
  const yukhap = YUKHAP[b1] === b2;
  const chung = CHUNG[b1] === b2;
  const sam = SAMHAP_GROUPS.find(g => g.branches.includes(b1) && g.branches.includes(b2));
  const bang = BANGHAP_GROUPS.find(g => g.branches.includes(b1) && g.branches.includes(b2));
  let sexual = 66;
  if (b1 === b2) {
    sexual = 68;
  } else if (yukhap) {
    const rough = (b1 === "巳" && b2 === "申") || (b1 === "申" && b2 === "巳") || (b1 === "寅" && b2 === "亥") || (b1 === "亥" && b2 === "寅");
    sexual = rough ? 84 : 92;
  } else if (sam && (WANG_BRANCHES.includes(b1) || WANG_BRANCHES.includes(b2))) {
    sexual = 88;
  } else if (bang) {
    sexual = 80;
  } else if (sam) {
    sexual = 72;
  } else if (chung) {
    const fourStore = (b1 === "辰" && b2 === "戌") || (b1 === "戌" && b2 === "辰") || (b1 === "丑" && b2 === "未") || (b1 === "未" && b2 === "丑");
    if (fourStore) sexual = 70;
    else if (WANG_BRANCHES.includes(b1) && WANG_BRANCHES.includes(b2)) sexual = 56;
    else sexual = 60;
  } else {
    const rel = b1el === b2el ? "same" : (GEN_NEXT[b1el] === b2el || GEN_NEXT[b2el] === b1el ? "gen" : "ctl");
    const yyDiff = ((BRANCH_ATTR[b1] || {}).yy || "") !== ((BRANCH_ATTR[b2] || {}).yy || "");
    sexual = 66 + (rel === "same" ? 2 : rel === "gen" ? 6 : -4) + (yyDiff ? 4 : 0);
    if (PA_BRANCH_SET.has(b1 + b2)) sexual -= 4;
    if (HAE_BRANCH_SET.has(b1 + b2)) sexual -= 3;
  }
  sexual = clampPct(sexual, 40, 96);

  const overall = clampPct((personality + wealth + sexual) / 3, 20, 99);
  return { overall, personality, wealth, sexual };
}

/* ------------------------------------------------------------
 * 사주 기반 인상·호감 분위기 — 도화살 핵심 축 + 나머지 가감점 (2026-12-20, v4)
 *  - 절대 평가: 도화 기운(원국 지지의 子·午·卯·酉 개수, 일지·월지 도화, 삼합 도화)을
 *    가장 큰 비중의 핵심 기본 점수로 삼고, 금수쌍청(金水雙淸)·목화통명(木火通明) 조화,
 *    식상(食神·傷官) 발달, 홍염살(눈웃음·말투·다정함), 월지 첫인상·일지 조화는 가점(+),
 *    오행 편중·결핍은 결함이 아니라 개성의 결로 보고 감점하지 않는다(과잉의 부담만 아주 작게).
 *    도화는 삼합 기준 도화살과 도화지(子·午·卯·酉, 가도화)를 구분해 표기한다.
 *  - v4(연예인 사주 표본 캘리브레이션): 도화 개수 하나로 갈리던 낙차를 줄이고
 *    일간별 타고난 미감(辛金 등)·천을귀인·일간 통근·일지 육합·화개살·지지 합·식상 투출·
 *    재관(財官) 인기·홍염살 가중을 가감점으로 반영한다.
 *  - 시간 미상(삼주)은 시주를 비우고 도화를 지지 수에 비례해 환산해 시주가 있는 사주와
 *    같은 눈금에서 비교한다(낮 12시를 넣어 午 도화를 얹지 않는다).
 *  - 단독 금(金) 가산점은 두지 않는다 — 금은 오직 수(水)와 함께
 *    맑게 조화를 이루는 금수쌍청일 때만 반영한다.
 *  - 절대 등급과 별도로 매력 타입 라벨(청순·세련형(금수쌍청), 화사·지성형(목화통명),
 *    도화 아우라형(자·오·묘·유), 눈웃음·다정형(홍염+식상), 일간 결형, 단정·안정형)을 병기하고,
 *    타고난 인상(금수쌍청·목화통명·월지 첫인상·일간·천을귀인)과 표현·인기 매력(도화·홍염·식상·재관)을
 *    나눠 보여 준다.
 *  - 샘플·내 사주 입력처럼 원국 글자가 있으면 그 원국으로,
 *    후보 풀(charmSignals)은 미리 뽑아 둔 신호로, 실제 회원 공개 요약은
 *    sajuSummary(일간·일지·오행 분포)만으로 계산한다.
 * ------------------------------------------------------------ */
const DOHWA_BRANCHES = ["子", "午", "卯", "酉"]; // 도화지(왕지)
const DOHWA_BY_SAMHAP = {
  "寅": "卯", "午": "卯", "戌": "卯",
  "申": "酉", "子": "酉", "辰": "酉",
  "巳": "午", "酉": "午", "丑": "午",
  "亥": "子", "卯": "子", "未": "子"
};
/* 일간 기준 홍염살 지지 (전통 명리 기준) */
const HONGYEOM_BY_STEM = { "甲": "午", "乙": "午", "丙": "寅", "丁": "未", "戊": "辰", "己": "辰", "庚": "戌", "辛": "酉", "壬": "子", "癸": "申" };
/* 일간 기준 천을귀인(天乙貴人) 지지 — 귀티·단정한 인상 */
const CHEONEUL_BY_STEM = {
  "甲": ["丑", "未"], "戊": ["丑", "未"], "庚": ["丑", "未"],
  "乙": ["子", "申"], "己": ["子", "申"],
  "丙": ["亥", "酉"], "丁": ["亥", "酉"],
  "辛": ["寅", "午"],
  "壬": ["卯", "巳"], "癸": ["卯", "巳"]
};
/* 일간별 타고난 미감 — 보석(금)·불꽃(화)·물(수)·나무(목)·흙(토) 결 (가중치는 CHARM_W.dm) */
const DAY_MASTER_CHARM = {
  "辛": { tag: "일간 辛金·세련청순", type: "세련·청순형(辛金)", desc: "보석 같은 辛金 일간 — 피부가 고르고 이목구비가 정돈된 세련·청순한 결" },
  "庚": { tag: "일간 庚金·선명입체", type: "선명·입체형(庚金)", desc: "쇠를 벼린 庚金 일간 — 선이 선명하고 입체적인 결" },
  "丁": { tag: "일간 丁火·섬세매혹", type: "섬세·매혹형(丁火)", desc: "촛불 같은 丁火 일간 — 눈빛에 섬세한 매혹이 배어 있는 결" },
  "丙": { tag: "일간 丙火·화사시선", type: "화사·시선형(丙火)", desc: "태양 같은 丙火 일간 — 밝고 화사해 시선을 먼저 끄는 결" },
  "乙": { tag: "일간 乙木·부드러움", type: "부드러운 선형(乙木)", desc: "풀잎 같은 乙木 일간 — 부드럽고 섬세한 선의 결" },
  "甲": { tag: "일간 甲木·시원골격", type: "시원 골격형(甲木)", desc: "큰 나무 甲木 일간 — 시원한 골격과 기개가 느껴지는 결" },
  "壬": { tag: "일간 壬水·맑은기상", type: "맑은 기상형(壬水)", desc: "큰 물 壬水 일간 — 시원하고 맑은 기상의 결" },
  "癸": { tag: "일간 癸水·맑은신비", type: "맑은 신비형(癸水)", desc: "이슬비 癸水 일간 — 맑고 신비로운 분위기의 결" },
  "己": { tag: "일간 己土·동글친화", type: "동글 친화형(己土)", desc: "밭흙 己土 일간 — 동글고 친근한 인상의 결" },
  "戊": { tag: "일간 戊土·중후안정", type: "중후 안정형(戊土)", desc: "산흙 戊土 일간 — 묵직하고 안정된 기품의 결" }
};
/* 일지 육합(六合) — 인연·조화의 매력 */
const CHARM_YUKHAP = {
  "子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯",
  "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午"
};
/* 일간을 극하는 관성 오행 — 재관(財官) 발달로 보는 이성·대중 인기 */
const CHARM_GWAN_EL = { "목": "금", "화": "수", "토": "목", "금": "화", "수": "토" };
/* 삼합 도화 기준 화개살(華蓋) 지지 — 예술·신비 기운 */
const HWAGAE_BY_SAMHAP = {
  "寅": "戌", "午": "戌", "戌": "戌",
  "申": "辰", "子": "辰", "辰": "辰",
  "巳": "丑", "酉": "丑", "丑": "丑",
  "亥": "未", "卯": "未", "未": "未"
};
/* 지지 합(삼합·방합) 그룹 — 기운이 뭉쳐 존재감이 커진다 */
const CHARM_HAP_GROUPS = [
  ["寅", "午", "戌"], ["申", "子", "辰"], ["巳", "酉", "丑"], ["亥", "卯", "未"],
  ["寅", "卯", "辰"], ["巳", "午", "未"], ["申", "酉", "戌"], ["亥", "子", "丑"]
];
/* 가중치 모음 — 도화 핵심 점수(core)가 가장 큰 비중이며, 나머지는 가감점으로 더한다.
 * 2026-12-20 정확도 튜닝(v4): 연예인 사주 표본(20명) 캘리브레이션 + 일반인 대조군(무작위 500명) 분포 유지 */
const CHARM_W = {
  core: [[45, 45], [53, 54], [59, 60], [65, 66], [70, 71]],
  dayPos: [3, 3], monthPos: [2, 2], hitPos: [2, 2],
  flavor: { "子": [1, 2], "午": [1, 3], "卯": [2, 2], "酉": [3, 1] },
  mwH: [2, 2], mwS: [4, 3], mokH: [2, 2], mokS: [4, 3],
  food: [[0, 0], [1, 1], [2, 3], [4, 5]], foodExposed: [0, 1],
  hong: [[0, 0], [4, 6], [7, 11]],
  monthAdj: { "목": [1, 1], "화": [1, 1], "토": [1, 1], "금": [1, 1], "수": [1, 1] },
  dayHarmony: [2, 1],
  cheon: [1, 0], dayHap: [4, 3], roots: [3, 2], social2: [2, 3], social3: [2, 5],
  hwagae: [2, 1], hap: [1, 1],
  dm: { "辛": [8, 4], "庚": [1, 1], "丁": [2, 3], "丙": [1, 3], "乙": [2, 2], "甲": [1, 1], "壬": [1, 2], "癸": [1, 2], "己": [2, 2], "戊": [0, 1] },
  noSupport: [-2, -2]
};
const BRANCH_KO = { "子": "자", "丑": "축", "寅": "인", "卯": "묘", "辰": "진", "巳": "사", "午": "오", "未": "미", "申": "신", "酉": "유", "戌": "술", "亥": "해" };
/* 도화 글자별 결 — 子 맑고 요염 · 午 화려·강렬 · 卯 귀엽고 풋풋 · 酉 세련·도도 */
const DOHWA_FLAVOR = {
  "子": { desc: "맑고 요염한 분위기", tag: "자(맑고 요염)" },
  "午": { desc: "화려하고 강렬한 매력", tag: "오(화려·강렬)" },
  "卯": { desc: "귀엽고 풋풋한 느낌", tag: "묘(귀엽고 풋풋)" },
  "酉": { desc: "세련되고 도도한 느낌", tag: "유(세련·도도)" }
};
/* 월지(태어난 달) 오행별 첫인상·사회적 분위기 키워드 */
const MONTH_FIRST_IMPRESSION = {
  "목": { short: "싱그럽고 유연", desc: "봄의 나무 기운처럼 싱그럽고 유연한 첫인상 — 성장하는 활기가 겉으로 풍겨요." },
  "화": { short: "밝고 화사", desc: "여름 불 기운처럼 밝고 화사한 첫인상 — 분위기를 환하게 밝혀요." },
  "토": { short: "묵직하고 안정", desc: "환절기 흙 기운처럼 묵직하고 안정된 첫인상 — 신뢰감이 먼저 와요." },
  "금": { short: "단정하고 세련", desc: "가을 쇠 기운처럼 단정하고 세련된 첫인상 — 깔끔한 인상을 줘요." },
  "수": { short: "맑고 지적", desc: "겨울 물 기운처럼 맑고 지적인 첫인상 — 조용히 분위기를 끌어요." }
};
const CHARM_APPEARANCE_GRADES = [
  { min: 90, grade: "S" }, { min: 82, grade: "A+" }, { min: 75, grade: "A" },
  { min: 68, grade: "B+" }, { min: 60, grade: "B" }, { min: 0, grade: "C+" }
];
const CHARM_POPULARITY_GRADES = [
  { min: 88, label: "최상" }, { min: 78, label: "높음" }, { min: 68, label: "보통 이상" },
  { min: 58, label: "보통" }, { min: 0, label: "은은함" }
];
function branchJosa(b, withBatchim, withoutBatchim) {
  const k = BRANCH_KO[b] || "";
  const last = k ? k.charCodeAt(k.length - 1) : 0;
  const hasBatchim = last >= 0xac00 && last <= 0xd7a3 && ((last - 0xac00) % 28) !== 0;
  return hasBatchim ? withBatchim : withoutBatchim;
}
function koJosa(word, withBatchim, withoutBatchim) {
  const k = word || "";
  const last = k ? k.charCodeAt(k.length - 1) : 0;
  const hasBatchim = last >= 0xac00 && last <= 0xd7a3 && ((last - 0xac00) % 28) !== 0;
  return hasBatchim ? withBatchim : withoutBatchim;
}
/* 오행 두 글자 조화 판정 — 분포(개수)와 천간·지지 배치를 함께 본다 */
function pairHarmonyInfo(counts, stemCounts, branchCounts, e1, e2) {
  const a = Math.max(0, Number(counts[e1] || 0));
  const b = Math.max(0, Number(counts[e2] || 0));
  const sum = a + b;
  const hasSplit = !!(stemCounts && branchCounts);
  let splitOk = true;
  if (hasSplit) {
    splitOk = ((Number(stemCounts[e1] || 0) + Number(stemCounts[e2] || 0)) >= 1)
      && ((Number(branchCounts[e1] || 0) + Number(branchCounts[e2] || 0)) >= 1);
  }
  const present = a >= 1 && b >= 1;
  const harmony = present && sum >= 3 && splitOk;
  const strong = harmony && (Math.min(a, b) >= 2 || sum >= 4);
  return { a, b, sum, present, harmony, strong, hasSplit, splitOk };
}
/* 원국(palja) · 사전 신호(signals) · 공개 요약(sajuSummary) 어디서든 같은 형태의 신호를 만든다 */
function deriveCharmSignals(s, palja, signals) {
  const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  const srcCounts = s.elementCounts || {};
  ELEMENTS.forEach(e => { counts[e] = Math.max(0, Number(srcCounts[e] || 0)); });
  const dS = s.dS || s.dayMaster || "";
  const dB = s.dB || "";
  const dayEl = ELEMENTS.includes(s.dayElement) ? s.dayElement
    : (ELEMENTS.includes(s.primaryElement) ? s.primaryElement : (ELEMENTS_KR[dS] || ""));
  const tg = s.dominantTenGod || "";
  const hongTarget = HONGYEOM_BY_STEM[dS] || "";
  const out = {
    scope: "summary", counts, dS, dB, dayEl, tg, hongTarget,
    dohwaCount: 0, dohwaHit: false, dohwaBranches: [],
    dayDohwa: DOHWA_BRANCHES.includes(dB), monthDohwa: false,
    hongyeomCount: 0, monthElement: "",
    stemCounts: null, branchCounts: null, hasStemSplit: false,
    dbEl: ELEMENTS_KR[dB] || "",
    cheonCount: 0, cheonBranches: [], dayHap: false, hasHour: null,
    hwagaeHit: false, hapHit: false, branchN: 0
  };
  if (palja) {
    out.scope = "full";
    const branches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(b => typeof b === "string" && b.length === 1);
    const stems = [palja.yS, palja.mS, palja.dS, palja.hS].filter(x => typeof x === "string" && x.length === 1);
    const uniq = [];
    branches.forEach(b => { if (DOHWA_BRANCHES.includes(b) && !uniq.includes(b)) uniq.push(b); });
    out.dohwaBranches = uniq;
    out.dohwaCount = branches.filter(b => DOHWA_BRANCHES.includes(b)).length;
    const fromYear = DOHWA_BY_SAMHAP[palja.yB] || "";
    const fromDay = DOHWA_BY_SAMHAP[palja.dB] || "";
    out.dohwaHit = (!!fromYear && [palja.mB, palja.dB, palja.hB].includes(fromYear))
      || (!!fromDay && [palja.yB, palja.mB, palja.hB].includes(fromDay));
    out.hongyeomCount = hongTarget ? branches.filter(b => b === hongTarget).length : 0;
    out.cheonBranches = (CHEONEUL_BY_STEM[dS] || []).filter(b => branches.includes(b));
    out.cheonCount = out.cheonBranches.length;
    out.dayHap = !!(CHARM_YUKHAP[dB] && [palja.yB, palja.mB].includes(CHARM_YUKHAP[dB]));
    out.hasHour = !!(palja.hS && palja.hB);
    const hwTargets = [HWAGAE_BY_SAMHAP[palja.yB], HWAGAE_BY_SAMHAP[palja.dB]].filter(Boolean);
    out.branchN = branches.length;
    out.hwagaeHit = hwTargets.some(tg => branches.includes(tg));
    out.hapHit = CHARM_HAP_GROUPS.some(g => branches.filter(b => g.includes(b)).length >= 2);
    out.monthElement = ELEMENTS_KR[palja.mB] || "";
    out.monthDohwa = DOHWA_BRANCHES.includes(palja.mB);
    out.dayDohwa = DOHWA_BRANCHES.includes(palja.dB);
    const sc = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
    const bc = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
    stems.forEach(ch => { const e = ELEMENTS_KR[ch]; if (e) sc[e]++; });
    branches.forEach(ch => { const e = ELEMENTS_KR[ch]; if (e) bc[e]++; });
    out.stemCounts = sc;
    out.branchCounts = bc;
    out.hasStemSplit = stems.length > 0 && branches.length > 0;
  } else if (signals && typeof signals.dohwaCount === "number") {
    out.scope = "signal";
    out.dohwaCount = Math.max(0, Number(signals.dohwaCount) || 0);
    out.dohwaHit = !!signals.dohwaHit;
    out.hongyeomCount = Math.max(0, Number(signals.hongyeomCount) || 0);
    out.cheonCount = Math.max(0, Number(signals.cheonCount) || 0);
    out.dayHap = !!signals.dayHap;
    out.hwagaeHit = !!signals.hwagaeHit;
    out.hapHit = !!signals.hapHit;
    out.hasHour = true; // 후보 풀 신호는 실제 출생 시각이 있는 원국에서 뽑았다
    out.branchN = 4;
    if (Array.isArray(signals.dohwaBranches)) {
      out.dohwaBranches = [];
      signals.dohwaBranches.forEach(b => {
        if (DOHWA_BRANCHES.includes(b) && !out.dohwaBranches.includes(b)) out.dohwaBranches.push(b);
      });
    }
    out.monthElement = ELEMENTS.includes(signals.monthElement) ? signals.monthElement : "";
    out.monthDohwa = !!signals.monthDohwa;
    if (typeof signals.dayDohwa === "boolean") out.dayDohwa = signals.dayDohwa;
    if (signals.stemCounts && signals.branchCounts) {
      out.stemCounts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
      out.branchCounts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
      ELEMENTS.forEach(e => {
        out.stemCounts[e] = Math.max(0, Number(signals.stemCounts[e] || 0));
        out.branchCounts[e] = Math.max(0, Number(signals.branchCounts[e] || 0));
      });
      out.hasStemSplit = true;
    }
  } else {
    out.dohwaCount = out.dayDohwa ? 1 : 0;
    out.dohwaBranches = out.dayDohwa ? [dB] : [];
    out.hongyeomCount = (hongTarget && dB === hongTarget) ? 1 : 0;
  }
  out.dohwaCount = Math.max(0, Math.min(4, Math.round(out.dohwaCount)));
  return out;
}
function calcAppearancePopularity(sajuSummary, opts = {}) {
  const s = sajuSummary || {};
  if (!s.dS && !s.dayMaster) return null;
  const palja = opts.palja && opts.palja.dS ? opts.palja : null;
  const sig = deriveCharmSignals(s, palja, opts.signals || null);
  const counts = sig.counts;
  const dS = sig.dS, dB = sig.dB, dayEl = sig.dayEl, tg = sig.tg;
  const hongTarget = sig.hongTarget;
  const dohwaCount = sig.dohwaCount;
  const dohwaHit = sig.dohwaHit;
  const dohwaBranches = sig.dohwaBranches;
  const hongyeomCount = sig.hongyeomCount;
  const monthElement = sig.monthElement;
  const metalCount = counts["금"] || 0;
  const waterCount = counts["수"] || 0;
  const fireCount = counts["화"] || 0;
  const cheonCount = sig.cheonCount || 0;
  const cheonBranches = sig.cheonBranches || [];
  const dayHap = !!sig.dayHap;
  const dmCharm = DAY_MASTER_CHARM[dS] || null;
  const foodEl = dayEl ? (GEN_NEXT[dayEl] || "") : "";
  const foodStemCount = (foodEl && sig.stemCounts) ? (Number(sig.stemCounts[foodEl]) || 0) : 0;
  const roots = (dayEl && sig.branchCounts) ? (Number(sig.branchCounts[dayEl]) || 0) : 0;
  const wealthEl = dayEl ? (CTRL_NEXT[dayEl] || "") : "";
  const powerEl = dayEl ? (CHARM_GWAN_EL[dayEl] || "") : "";
  const wealthCount = wealthEl ? (counts[wealthEl] || 0) : 0;
  const powerCount = powerEl ? (counts[powerEl] || 0) : 0;
  const socialTop = Math.max(wealthCount, powerCount);

  // ── 핵심 축: 도화 기운 (가장 큰 비중) ──
  // 시간 미상(삼주)은 지지가 3개라 도화가 나올 기회가 4분의 3이므로, 도화 밀도(개수÷지지 수×4)로 환산해
  // 시주가 있는 사주와 같은 눈금에서 비교한다.
  let dohwaRate = dohwaCount;
  if (sig.hasHour === false && sig.branchN > 0) dohwaRate = Math.min(4, dohwaCount * 4 / sig.branchN);
  const rateIdx = Math.min(4, Math.floor(dohwaRate));
  const rateFrac = Math.min(1, dohwaRate - rateIdx);
  const coreA = CHARM_W.core[rateIdx], coreB = CHARM_W.core[Math.min(4, rateIdx + 1)];
  let look = coreA[0] + (coreB[0] - coreA[0]) * rateFrac;
  let pop = coreA[1] + (coreB[1] - coreA[1]) * rateFrac;
  if (sig.dayDohwa) { look += CHARM_W.dayPos[0]; pop += CHARM_W.dayPos[1]; }
  if (sig.monthDohwa) { look += CHARM_W.monthPos[0]; pop += CHARM_W.monthPos[1]; }
  if (dohwaHit) { look += CHARM_W.hitPos[0]; pop += CHARM_W.hitPos[1]; }
  dohwaBranches.forEach(b => {
    const f = CHARM_W.flavor[b];
    if (f) { look += f[0]; pop += f[1]; }
  });

  // ── 가점(+): 금수쌍청 · 목화통명 ──
  const mw = pairHarmonyInfo(counts, sig.stemCounts, sig.branchCounts, "금", "수");
  const mok = pairHarmonyInfo(counts, sig.stemCounts, sig.branchCounts, "목", "화");
  if (mw.harmony) { look += mw.strong ? CHARM_W.mwS[0] : CHARM_W.mwH[0]; pop += mw.strong ? CHARM_W.mwS[1] : CHARM_W.mwH[1]; }
  if (mok.harmony) { look += mok.strong ? CHARM_W.mokS[0] : CHARM_W.mokH[0]; pop += mok.strong ? CHARM_W.mokS[1] : CHARM_W.mokH[1]; }

  // ── 가점(+): 식상(食神·傷官) 발달 ──
  const foodCount = foodEl ? (counts[foodEl] || 0) : 0;
  let foodLevel = 0; // 2: 발달 · 1: 살아 있음 · 0.5: 은은 · 0: 없음
  if (foodCount >= 3 || (tg === "식상" && foodCount >= 2)) foodLevel = 2;
  else if (foodCount === 2 || tg === "식상") foodLevel = 1;
  else if (foodCount === 1) foodLevel = 0.5;
  const foodIdx = foodLevel === 2 ? 3 : (foodLevel === 1 ? 2 : (foodLevel === 0.5 ? 1 : 0));
  look += CHARM_W.food[foodIdx][0]; pop += CHARM_W.food[foodIdx][1];
  // 식상 투출 — 천간에 식상 오행이 드러나 표현력이 겉으로 보인다
  const foodExposed = foodStemCount >= 1;
  if (foodExposed) { look += CHARM_W.foodExposed[0]; pop += CHARM_W.foodExposed[1]; }

  // ── 가점(+): 홍염살 (눈웃음·말투·다정함) ──
  const hongIdx = hongyeomCount >= 2 ? 2 : (hongyeomCount === 1 ? 1 : 0);
  look += CHARM_W.hong[hongIdx][0]; pop += CHARM_W.hong[hongIdx][1];

  // ── 가점(+): 월지 첫인상 · 일지 조화 ──
  if (monthElement && CHARM_W.monthAdj[monthElement]) {
    look += CHARM_W.monthAdj[monthElement][0]; pop += CHARM_W.monthAdj[monthElement][1];
  }
  const dayHarmony = !!(sig.dbEl && dayEl && (sig.dbEl === dayEl || GEN_NEXT[sig.dbEl] === dayEl));
  if (dayHarmony) { look += CHARM_W.dayHarmony[0]; pop += CHARM_W.dayHarmony[1]; }

  // ── 가점(+): 타고난 인상 — 천을귀인 · 일간별 미감 · 일간 통근 · 일지 육합 ──
  const hwagaeHit = !!sig.hwagaeHit;
  const hapHit = !!sig.hapHit;
  if (cheonCount >= 1) { look += CHARM_W.cheon[0]; pop += CHARM_W.cheon[1]; }
  const dmW = (CHARM_W.dm && CHARM_W.dm[dS]) || null;
  if (dmW) { look += dmW[0]; pop += dmW[1]; }
  if (roots >= 1) { look += CHARM_W.roots[0]; pop += CHARM_W.roots[1]; }
  if (dayHap) { look += CHARM_W.dayHap[0]; pop += CHARM_W.dayHap[1]; }
  if (hwagaeHit) { look += CHARM_W.hwagae[0]; pop += CHARM_W.hwagae[1]; }
  if (hapHit) { look += CHARM_W.hap[0]; pop += CHARM_W.hap[1]; }

  // ── 가점(+): 재관(財官) — 이성·대중의 주목을 받는 인기 ──
  if (socialTop >= 3) { look += CHARM_W.social3[0]; pop += CHARM_W.social3[1]; }
  else if (socialTop >= 2) { look += CHARM_W.social2[0]; pop += CHARM_W.social2[1]; }

  // ── 감점(-): 오행 편중·결핍, 조화 부재 ──
  const minusNotes = [];
  const maxCount = Math.max(...ELEMENTS.map(e => counts[e] || 0));
  const zeroCount = ELEMENTS.filter(e => (counts[e] || 0) === 0).length;
  // 치우침·결핍 — 편중은 결함이 아니라 뚜렷한 개성·전문성의 결로 본다. 과잉의 부담만 아주 작게 반영.
  if (maxCount >= 5) {
    look -= 1; pop -= 1;
    const dom = ELEMENTS.find(e => (counts[e] || 0) === maxCount);
    minusNotes.push(`${dom}(${ELEMENT_HAN[dom]}) ${maxCount}개로 한 방향이 깊은 결(과열만 살펴요)`);
  } else if (maxCount === 4) {
    const dom = ELEMENTS.find(e => (counts[e] || 0) === maxCount);
    minusNotes.push(`${dom}(${ELEMENT_HAN[dom]}) ${maxCount}개로 뚜렷한 개성의 결`);
  }
  if (zeroCount >= 3) { minusNotes.push(`오행 ${zeroCount}개가 비어 있는 대비가 뚜렷한 구조`); }
  else if (zeroCount === 2 && maxCount <= 2) { minusNotes.push("오행 2개가 비어 있는 담백한 구조"); }
  const noSupport = !mw.harmony && !mok.harmony && foodLevel === 0 && hongyeomCount === 0 && cheonCount === 0 && socialTop < 2;
  if (noSupport) { look += CHARM_W.noSupport[0]; pop += CHARM_W.noSupport[1]; minusNotes.push("뚜렷한 조화·표현 요소가 적은 담백한 구조"); }

  look = Math.max(40, Math.min(98, Math.round(look)));
  pop = Math.max(40, Math.min(98, Math.round(pop)));
  const lookGrade = (CHARM_APPEARANCE_GRADES.find(g => look >= g.min) || CHARM_APPEARANCE_GRADES[CHARM_APPEARANCE_GRADES.length - 1]).grade;
  const popGrade = (CHARM_POPULARITY_GRADES.find(g => pop >= g.min) || CHARM_POPULARITY_GRADES[CHARM_POPULARITY_GRADES.length - 1]).label;
  const topOf = (score) => Math.max(3, Math.min(70, 100 - score));

  // ── 매력 타입 라벨 (절대 등급과 함께 병기) ──
  const flavorKo = dohwaBranches.map(b => BRANCH_KO[b]).join("·") || (BRANCH_KO[dB] || "");
  const types = [];
  if (mw.harmony) types.push("청순·세련형(금수쌍청)");
  if (mok.harmony) types.push("화사·지성형(목화통명)");
  if (dohwaCount >= 1) types.push(`도화 아우라형(${flavorKo})`);
  if (hongyeomCount >= 1 && foodLevel >= 1) types.push("눈웃음·다정형(홍염+식상)");
  else if (hongyeomCount >= 1) types.push("눈웃음·다정형(홍염)");
  else if (foodLevel >= 2) types.push("스타일리시형(식상)");
  if (dmCharm) types.push(dmCharm.type);
  if (!types.length) types.push("단정·안정형(균형)");

  // ── 선천 인상 vs 표현·인기 매력 구분 ──
  const innateBits = [];
  if (mw.harmony) innateBits.push(`금수쌍청${mw.strong ? " 강" : ""}·청순세련`);
  if (mok.harmony) innateBits.push(`목화통명${mok.strong ? " 강" : ""}·화사지성`);
  if (monthElement && MONTH_FIRST_IMPRESSION[monthElement]) innateBits.push(`월지 ${monthElement}·${MONTH_FIRST_IMPRESSION[monthElement].short}`);
  if (dmCharm) innateBits.push(dmCharm.tag);
  if (cheonCount >= 1) innateBits.push("천을귀인·귀티");
  if (roots >= 1) innateBits.push("일간 통근·존재감");
  if (dayHap) innateBits.push("일지 육합·인연");
  if (hwagaeHit) innateBits.push("화개·예술기운");
  if (hapHit) innateBits.push("지지 합·존재감");
  if (!innateBits.length) innateBits.push("뚜렷한 조화 없음(담백한 인상)");
  const acquiredBits = [];
  if (dohwaCount >= 1) {
    const doBits = [];
    if (sig.dayDohwa) doBits.push("일지");
    if (sig.monthDohwa) doBits.push("월지");
    if (dohwaHit) doBits.push("삼합");
    acquiredBits.push(`도화 ${flavorKo}${doBits.length ? "(" + doBits.join("·") + ")" : ""}`);
  }
  if (hongyeomCount >= 1) acquiredBits.push(`홍염살${hongyeomCount >= 2 ? " 강" : ""}`);
  if (foodLevel >= 1) acquiredBits.push("식상 발달");
  if (foodExposed) acquiredBits.push("식상 투출");
  if (socialTop >= 2) acquiredBits.push("재관 인기");
  if (!acquiredBits.length) acquiredBits.push("표현 매력 은은");
  const innateText = innateBits.join(" · ");
  const acquiredText = acquiredBits.join(" · ");

  // ── 근거 태그(칩) ── (도화 → 조화·일간·홍염 → 나머지 순으로 앞에 보이게)
  const tags = [];
  if (dohwaCount >= 1) {
    const extras = [];
    if (sig.dayDohwa) extras.push("일지");
    if (sig.monthDohwa) extras.push("월지");
    if (dohwaHit) extras.push("삼합");
    // 도화살(삼합 기준)과 도화지(가도화, 子·午·卯·酉)를 구분해 표기한다.
    const baseTag = dohwaHit
      ? (dohwaCount >= 2 ? "도화살(삼합)·도화지 강함" : "도화살(삼합)")
      : (dohwaCount >= 2 ? "도화지(가도화) 강함" : "도화지(가도화)");
    tags.push(extras.length ? `${baseTag}(${extras.join("·")})` : baseTag);
    dohwaBranches.forEach(b => { if (DOHWA_FLAVOR[b]) tags.push(`도화 ${DOHWA_FLAVOR[b].tag}`); });
  }
  if (mw.harmony) tags.push(mw.strong ? "금수쌍청 강함" : "금수쌍청");
  if (mok.harmony) tags.push(mok.strong ? "목화통명 강함" : "목화통명");
  if (dmCharm) tags.push(dmCharm.tag);
  if (hongyeomCount >= 1) tags.push(hongyeomCount >= 2 ? "홍염살 강함" : "홍염살");
  if (foodLevel >= 1) tags.push("식상 발달");
  if (foodExposed) tags.push("식상 투출");
  if (cheonCount >= 1) tags.push("천을귀인");
  if (roots >= 1) tags.push("일간 통근");
  if (dayHap) tags.push("일지 육합");
  if (hwagaeHit) tags.push("화개살");
  if (hapHit) tags.push("지지 합");
  if (socialTop >= 2) tags.push("재관 인기");
  if (monthElement && MONTH_FIRST_IMPRESSION[monthElement]) tags.push(`월지 ${monthElement}·${MONTH_FIRST_IMPRESSION[monthElement].short}`);
  if (!tags.length) tags.push("차분한 기운");
  const headlineTags = [tags[0]];
  const altTag = tags.find(t => t !== tags[0] && !t.startsWith("도화 "));
  if (altTag) headlineTags.push(altTag);

  // ── 상세 근거 문장 (타고난 인상 · 표현·인기 매력 구분) ──
  const reasons = [];
  if (sig.scope === "summary") {
    reasons.push({ k: "기준", t: "공개된 사주 요약(일간·일지·오행 분포)으로 계산했어요. 월지·천간·지지 전체가 반영되면 더 정확해져요." });
  } else if (sig.hasHour === false) {
    reasons.push({ k: "기준", t: "태어난 시간이 없어 년·월·일 삼주(年·月·日)로 계산했어요. 지지가 3개뿐이라 도화는 지지 수에 비례해 환산했고, 시주(時柱)가 반영되면 더 정확해져요." });
  }
  // 도화살 — 핵심 축 (표현·인기 매력)
  if (sig.scope === "summary") {
    if (dohwaCount >= 1) {
      reasons.push({ k: "표현·인기 · 도화지(가도화)", t: `일지 ${dB}(${BRANCH_KO[dB] || dB})가 도화지(子·午·卯·酉)에 해당해요. ${DOHWA_FLAVOR[dB] ? DOHWA_FLAVOR[dB].desc + "로 " : ""}시선을 끄는 도화지 기운이 은은하게 드러나는 구조예요. 주목이 커지는 만큼 과한 관심·오해도 함께 살펴요.` });
    } else {
      reasons.push({ k: "표현·인기 · 도화지(가도화)", t: `일지 ${dB}(${BRANCH_KO[dB] || dB})${branchJosa(dB, "은", "는")} 도화지(子·午·卯·酉)가 아니에요. 도화 기운이 없으면 화려하게 시선을 끌기보다 차분한 매력으로 다가가는 편이에요.` });
    }
  } else if (dohwaCount >= 1) {
    const flavorLines = dohwaBranches.map(b => `${BRANCH_KO[b]}(${b}) — ${DOHWA_FLAVOR[b].desc}`).join(", ");
    const posParts = [];
    if (sig.dayDohwa) posParts.push("일지(배우자 궁)에 자리해 가까운 사람을 끄는 힘이 특히 강해요.");
    if (sig.monthDohwa) posParts.push("월지 도화라 첫인상부터 시선을 끌어요.");
    const dohwaLabel = dohwaHit ? "도화살(삼합)" : "도화지(가도화)";
    reasons.push({ k: `표현·인기 · ${dohwaLabel}`, t: `원국 지지에 도화지(子·午·卯·酉)가 ${dohwaCount}개${dohwaHit ? " 있고, 년지·일지 기준 삼합 도화살도 성립해요" : " 있어요"}. ${dohwaHit ? "도화살(삼합 기준)은" : "도화지(가도화)는"} 이 평가의 핵심 축 — 시선을 끄는 매력이자 표현력이지만, 주목이 커지는 만큼 과한 관심·오해도 함께 살펴요.${flavorLines ? ` 글자별 결은 ${flavorLines}.` : ""}${posParts.length ? ` ${posParts.join(" ")}` : ""}` });
  } else {
      reasons.push({ k: "표현·인기 · 도화지(가도화)", t: "원국에 도화지(子·午·卯·酉)가 없어 도화 점수는 기본 수준이에요. 대신 아래 가감점(금수쌍청·목화통명, 식상, 홍염살, 일간·천을귀인·월지 첫인상)이 인상과 인기를 갈라요." });
  }
  // 금수쌍청 · 목화통명 (타고난 인상)
  if (mw.harmony) {
    reasons.push({ k: "타고난 인상 · 금수쌍청", t: `원국에 금(金) ${mw.a}개와 수(水) ${mw.b}개가 ${sig.hasStemSplit ? "천간·지지에 고루 " : ""}있어 금수쌍청(金水雙淸)을 이뤄요. 피부가 희고 이목구비가 수려한 청순·세련형 미인으로 ${mw.strong ? "가점이 크게 " : "가점이 "}더해져요.` });
  }
  if (mok.harmony) {
    reasons.push({ k: "타고난 인상 · 목화통명", t: `원국에 목(木) ${mok.a}개와 화(火) ${mok.b}개가 ${sig.hasStemSplit ? "천간·지지에 고루 " : ""}있어 목화통명(木火通明)을 이뤄요. 이목구비가 시원하고 화사하며 똑똑해 보이는 미인으로 ${mok.strong ? "가점이 크게 " : "가점이 "}더해져요.` });
  }
  if (!mw.harmony && !mok.harmony) {
    reasons.push({ k: "타고난 인상 · 조화", t: "금수쌍청(金水雙淸)·목화통명(木火通明) 조화는 뚜렷하지 않아요. 금(金)은 수(水)와 함께 맑게 어울릴 때만 반영하고, 홀로 있을 때는 점수에 넣지 않아요." });
  }
  // 식상 (표현·인기 매력)
  if (foodEl) {
    if (foodLevel >= 1) {
      reasons.push({ k: "표현·인기 · 식상", t: `일간 ${dayEl}(${ELEMENT_HAN[dayEl]})${koJosa(dayEl, "이", "가")} 생하는 ${foodEl}(${ELEMENT_HAN[foodEl]}) 기운이 식상으로 원국에 ${foodCount}개${tg === "식상" ? "이고 월지 식상이 중심을 잡아요" : ""}.${foodExposed ? " 천간에 식상이 투출해 표현력이 겉으로 드러나요." : ""} 식상은 자신을 밖으로 드러내는 기운이라 패션·헤어·메이크업 감각, 표정·눈빛·목소리·애교 같은 표현력과 스타일링이 뛰어나 실제 이목구비 이상으로 훨씬 매력적으로 보여요.` });
    } else if (foodLevel === 0.5) {
      reasons.push({ k: "표현·인기 · 식상", t: `일간 ${dayEl}(${ELEMENT_HAN[dayEl]})${koJosa(dayEl, "이", "가")} 생하는 ${foodEl}(${ELEMENT_HAN[foodEl]}) 기운(식상)이 원국에 1개로 은은하게 있어요. 꾸밈 감각과 표현력이 가볍게 가점돼요.` });
    } else {
      reasons.push({ k: "표현·인기 · 식상", t: `일간 ${dayEl}(${ELEMENT_HAN[dayEl]})${koJosa(dayEl, "이", "가")} 생하는 ${foodEl}(${ELEMENT_HAN[foodEl]}) 기운(식상)이 원국에 없어요. 식상이 약하면 꾸밈보다 본연의 인상으로 승부하는 편이에요.` });
    }
  }
  // 홍염살 (표현·인기 매력)
  if (hongyeomCount >= 1) {
    reasons.push({ k: "표현·인기 · 홍염살", t: `일간 ${dS}의 홍염지 ${hongTarget}(${BRANCH_KO[hongTarget] || hongTarget})${branchJosa(hongTarget, "이", "가")} 원국에 ${hongyeomCount >= 2 ? `${hongyeomCount}개 ` : ""}있어요. 도화가 '모두가 쳐다보는 아우라'라면 홍염은 눈웃음·말투·특유의 다정함으로 상대를 녹이는 매력 — 가까이 있을수록 인기를 끌지만, 과한 친밀감은 오해로 번질 수 있어 속도 조절이 좋아요.` });
  } else {
    reasons.push({ k: "표현·인기 · 홍염살", t: `일간 ${dS}의 홍염지 ${hongTarget}(${BRANCH_KO[hongTarget] || hongTarget})${branchJosa(hongTarget, "은", "는")} 원국에 없어요. 홍염살은 눈웃음·말투·다정함으로 상대를 녹이는 매력이라, 없으면 인기는 도화와 식상 표현력에서 나와요.` });
  }
  // 일간별 타고난 미감 (타고난 인상)
  if (dmCharm) {
    reasons.push({ k: `타고난 인상 · 일간 ${dS}(${dayEl})`, t: `일간이 ${dS}(${ELEMENT_HAN[dayEl]}) — ${dmCharm.desc}이 타고난 인상 가점으로 반영돼요.` });
  }
  // 천을귀인 (타고난 인상)
  if (cheonCount >= 1) {
    const cb = cheonBranches.map(b => `${b}(${BRANCH_KO[b] || b})`).join("·");
    reasons.push({ k: "타고난 인상 · 천을귀인", t: `일간 ${dS}의 천을귀인 지지 ${(CHEONEUL_BY_STEM[dS] || []).join("·")} 중 ${cb}${branchJosa(cheonBranches[cheonBranches.length - 1], "이", "가")} 원국에 있어요. 천을귀인은 귀하고 단정한 기품·인상을 주는 길신으로 가점돼요.` });
  }
  // 일간 통근 · 일지 육합 (타고난 인상)
  if (roots >= 1) {
    reasons.push({ k: "타고난 인상 · 일간 통근", t: `일간 ${dS}(${ELEMENT_HAN[dayEl]})와 같은 ${dayEl} 기운이 지지에 ${roots}개 있어 일간이 뿌리를 내렸어요. 자기 기운이 서린 존재감이 인상에 실려 가점돼요.` });
  }
  if (dayHap) {
    reasons.push({ k: "타고난 인상 · 일지 육합", t: `일지 ${dB}(${BRANCH_KO[dB] || dB})${branchJosa(dB, "이", "가")} 다른 지지와 육합(六合)을 이뤄요. 일지 육합은 인연과 조화의 매력으로 가까운 사람에게 호감을 주는 구조라 가점돼요.` });
  }
  // 화개살 · 지지 합 (타고난 인상)
  if (hwagaeHit) {
    reasons.push({ k: "타고난 인상 · 화개살", t: "년지·일지 삼합 기준 화개살(華蓋) 지지가 원국에 있어요. 화개는 예술·신비로운 분위기와 독특한 매혹을 주는 기운으로 인상에 가점돼요." });
  }
  if (hapHit) {
    reasons.push({ k: "타고난 인상 · 지지 합", t: "원국 지지에 삼합·방합(半合 포함)이 이뤄져 기운이 한곳에 뭉쳐 있어요. 기세가 모인 사주는 존재감이 또렷해 인상에 가점돼요." });
  }
  // 재관 인기 (표현·인기 매력)
  if (socialTop >= 2) {
    const parts = [];
    if (wealthCount >= powerCount) parts.push(`재성 ${wealthCount}개`);
    if (powerCount >= 2) parts.push(`관성 ${powerCount}개`);
    reasons.push({ k: "표현·인기 · 재관(財官)", t: `일간 ${dayEl}(${ELEMENT_HAN[dayEl]}) 기준으로 ${parts.join("·")}로 기운이 발달해 있어요. 재성·관성은 이성과 대중의 주목을 받는 기운이라 인기 점수에 가점돼요.` });
  }
  // 월지 첫인상 · 일지(배우자 궁) (타고난 인상)
  const mImp = monthElement ? MONTH_FIRST_IMPRESSION[monthElement] : null;
  if (mImp) {
    reasons.push({ k: "타고난 인상 · 월지", t: `태어난 달의 월지 오행이 ${monthElement}(${ELEMENT_HAN[monthElement]}) — ${mImp.desc} 월지는 겉으로 풍기는 첫인상과 사회적 분위기에 큰 영향을 주어 가점돼요.` });
  } else if (sig.scope === "summary") {
    reasons.push({ k: "타고난 인상 · 월지", t: "월지 정보가 없어 첫인상은 오행 분포와 일지 기준으로만 반영했어요." });
  }
  if (sig.dbEl) {
    reasons.push({ k: "타고난 인상 · 일지(배우자 궁)", t: `일지 ${dB}(${BRANCH_KO[dB] || dB})${branchJosa(dB, "은", "는")} 배우자 궁이자 생활의 자리예요. 일지의 ${sig.dbEl}(${ELEMENT_HAN[sig.dbEl]}) 오행이 ${dayHarmony ? `일간 ${dayEl}(${ELEMENT_HAN[dayEl]})${koJosa(dayEl, "을", "를")} 받쳐 주는 조화로 가까운 사람에게 편안하고 든든한 매력을 보여요.` : `자리해 친밀한 관계에서 ${MONTH_FIRST_IMPRESSION[sig.dbEl].short} 느낌이 드러나요.`}` });
  }
  if (minusNotes.length) {
    reasons.push({ k: "오행의 결", t: `${minusNotes.join(", ")} — 치우침은 결함이 아니라 뚜렷한 개성의 결로 보고, 감점은 거의 두지 않았어요.` });
  }

  const lackingElement = ELEMENTS.includes(s.lackingElement) ? s.lackingElement
    : ELEMENTS.slice().sort((a, b) => (counts[a] || 0) - (counts[b] || 0))[0];

  return {
    look, pop, lookGrade, popGrade,
    lookTop: topOf(look), popTop: topOf(pop),
    scope: sig.scope, dohwaCount, dohwaHit, hongyeomCount, hongTarget,
    dohwaBranches, dayDohwa: sig.dayDohwa, monthDohwa: sig.monthDohwa,
    monthElement, foodElement: foodEl, foodCount, foodLevel,
    metalCount, waterCount, fireCount, lackingElement,
    pairMetalWater: mw, pairWoodFire: mok, dayHarmony, minusNotes,
    dohwaRate, cheonCount, dayHap, hwagaeHit, hapHit, roots, socialTop,
    types, typeLabel: types.slice(0, 2).join(" · "),
    innateText, acquiredText, innateBits, acquiredBits,
    tags, reasons, headline: headlineTags.join(" · ")
  };
}

function charmForProfile(p) {
  if (!p || !p.sajuSummary) return null;
  return calcAppearancePopularity(p.sajuSummary, { palja: p.charmPalja || p.palja || null, signals: p.charmSignals || null });
}
function charmChipsHtml(charm, opts = {}) {
  if (!charm) return "";
  const cls = opts.cls ? ` ${opts.cls}` : "";
  return `<div class="charm-row${cls}" aria-label="사주 인상 ${esc(charm.headline || "")} · 호감 ${esc(charm.popGrade)}">
      <span class="charm-chip charm-look">✨ 인상 <b>${esc(charm.headline || "—")}</b></span>
      <span class="charm-chip charm-pop">💫 호감 <b>${esc(charm.popGrade)}</b></span>
    </div>`;
}
/* 절대 외모·인기 등급 — 예전 표기(외모 S/A+… · 점수 · 상위 %) 복원 (계산식은 그대로: 도화살 핵심 + 가감점) */
function charmGradeChipsHtml(charm, opts = {}) {
  if (!charm) return "";
  const cls = opts.cls ? ` ${opts.cls}` : "";
  return `<div class="charm-grade-row${cls}" aria-label="사주 외모 등급 ${esc(charm.lookGrade)} ${charm.look}점 상위 ${charm.lookTop}% · 인기 ${esc(charm.popGrade)} ${charm.pop}점 상위 ${charm.popTop}%">
      <span class="charm-chip charm-look charm-grade-chip">✨ 외모 <b>${esc(charm.lookGrade)}</b><span class="charm-top"> · ${charm.look}점 · 상위 ${charm.lookTop}%</span></span>
      <span class="charm-chip charm-pop charm-grade-chip">💫 인기 <b>${esc(charm.popGrade)}</b><span class="charm-top"> · ${charm.pop}점 · 상위 ${charm.popTop}%</span></span>
    </div>`;
}
/* 스와이프 카드: 귀격 미니 배지(👑 B · 별칭 · 상위 %) 오른쪽에 외모 등급 칩을 나란히 */
function deckGradeRowHtml(p) {
  const noble = nobleMiniHtml(nobleForProfile(p));
  const charm = charmForProfile(p);
  if (!charm) return noble;
  const lookChip = `<span class="charm-chip charm-look charm-grade-chip deck-look-chip" aria-label="사주 외모 등급 ${esc(charm.lookGrade)} · ${charm.look}점 · 상위 ${charm.lookTop}%"><span class="deck-look-main">✨ 외모 <b>${esc(charm.lookGrade)}</b></span><span class="deck-look-sub">상위 ${charm.lookTop}%</span></span>`;
  return `<div class="deck-grade-row">${noble}${lookChip}</div>`;
}
function myPaljaFromBirth(charmOnly = false) {
  const d = S.myPrivate?.birthDate || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const hasTime = /^\d{2}:\d{2}$/.test(S.myPrivate?.birthTime || "");
  const t = hasTime ? S.myPrivate.birthTime : "12:00";
  try {
    const info = buildSajuSummaryFromInputs(d, t, { timeUnknown: !hasTime });
    if (!info) return null;
    return charmOnly ? (info.charmPalja || info.palja || null) : (info.palja || null);
  } catch (_) { return null; }
}
function myCharmResult(basis) {
  if (S.user && isMemberVerified(S.user) && S.myProfile?.sajuSummary) {
    return calcAppearancePopularity(S.myProfile.sajuSummary, { palja: myPaljaFromBirth(true) });
  }
  if (basis && basis.summary) {
    return calcAppearancePopularity(basis.summary, { palja: basis.charmPalja || basis.palja || null });
  }
  return null;
}
function myCharmCardHtml(basis) {
  const c = myCharmResult(basis);
  if (!c) return "";
  const tags = c.tags.slice(0, 5).map(t => `<span class="chip charm-tag">${esc(t)}</span>`).join("");
  const typeChips = c.types.slice(0, 3).map(t => `<span class="chip charm-type">${esc(t)}</span>`).join("");
  return `
    <div class="card plain charm-me-card mt10" id="my-charm-card">
      <div class="charm-me-head"><span class="charm-me-title">✨ 내 사주 인상 · 호감 분위기</span><span class="charm-me-sub">도화살 핵심 · 금수쌍청·목화통명 · 식상 · 홍염 · 일간·천을귀인 · 월지</span></div>
      <div class="charm-grid">
        <div class="charm-box look"><span>내 인상 분위기</span><b>${esc(c.types[0] || c.headline || "—")}</b><small>${esc(c.headline || "")}</small></div>
        <div class="charm-box pop"><span>내 호감 분위기</span><b>${esc(c.popGrade)}</b><small>표현·인기 매력 참고</small></div>
      </div>
      ${charmGradeChipsHtml(c)}
      ${typeChips ? `<div class="charm-types"><span class="charm-types-label">매력 타입</span>${typeChips}</div>` : ""}
      ${tags ? `<div class="chips mt8">${tags}</div>` : ""}
      <p class="hint mt6">사주 원국에서 읽은 근거: <b>${esc(c.headline)}</b></p>
    </div>`;
}
/* ------------------------------------------------------------
 * 사주 귀격(희소성) 등급 — ../saju-noble.js 공통 엔진
 *  - 샘플: palja(원국 8글자) 있음 → 전체 원국 평가
 *  - 풀(pool): partner-saju-pool.json 의 미리 계산한 noble 사용
 *  - 실제 회원: 프로필에 공개된 sajuSummary 만 있어 요약 기준 근사 평가
 *  - 내 사주: 비공개 생년월일·시간으로 원국을 다시 계산해 전체 평가
 * ------------------------------------------------------------ */
function nobleForProfile(p) {
  if (!p) return null;
  if (p.noble && p.noble.grade) return p.noble;
  if (p.palja && p.palja.mB) { try { const n = evaluateNobleSaju(p.palja); if (n) return n; } catch (_) { /* ignore */ } }
  return evaluateNobleFromSummary(p.sajuSummary);
}
function nobleForBasis(basis) {
  if (S.user && isMemberVerified(S.user) && S.myProfile?.sajuSummary) {
    const palja = myPaljaFromBirth();
    if (palja) { try { const n = evaluateNobleSaju(palja); if (n) return n; } catch (_) { /* ignore */ } }
    return evaluateNobleFromSummary(S.myProfile.sajuSummary);
  }
  if (basis && basis.palja) { try { const n = evaluateNobleSaju(basis.palja); if (n) return n; } catch (_) { /* ignore */ } }
  return basis ? evaluateNobleFromSummary(basis.summary) : null;
}
function myNoblePalja(basis) {
  if (S.user && isMemberVerified(S.user) && S.myProfile) return myPaljaFromBirth();
  return basis && basis.palja ? basis.palja : null;
}
function myNobleHtml(basis) {
  const n = nobleForBasis(basis || getSampleBasis());
  if (!n) return "";
  return nobleMeCardHtml(n, { palja: myNoblePalja(basis || getSampleBasis()) });
}
/* 매칭 상세 아코디언 스펙 본문들 — 궁합 리포트·관계 조언·프로필 */
function matchReportBodyHtml(report, barMe, barOther) {
  if (!report) return "";
  return `
    <div class="match-acc-body">
      <div class="match-sub">사주 궁합 리포트</div>
      <div class="card">
        <div class="pcard-top" style="justify-content:flex-start; gap:12px;">
          <div class="ring" style="--p:${report.compat.overall};"><span class="ring-in">${report.compat.overall}<small>%</small></span></div>
          <div style="flex:1; min-width:0;">
            <h2>${esc(report.headline)}</h2>
            <p class="hint mt6">${esc(report.sentence)}</p>
          </div>
        </div>
        <div class="stat-grid mt14">
          <div class="stat-box main"><span>종합 궁합</span><b>${report.compat.overall}%</b></div>
          <div class="stat-box"><span>성격 궁합</span><b>${report.compat.personality}</b></div>
          <div class="stat-box"><span>재물 시너지</span><b>${report.compat.wealth}</b></div>
          <div class="stat-box"><span>은밀한 궁합</span><b>${report.compat.sexual}</b></div>
        </div>
      </div>
      <div class="match-sub">왜 잘 맞을까요 — 오행 밸런스</div>
      <div class="card">
        <div class="two-bars">${barMe}${barOther}</div>
        <hr class="card-divider">
        <p style="font-size:0.8rem; line-height:1.65; color:var(--text-light);">${report.balance}</p>
      </div>
      <div class="match-sub">성격·재물·은밀한 궁합 사주 해석</div>
      ${insightCardsHtml(report)}
    </div>`;
}

function matchAdviceBodyHtml(report) {
  if (!report) return "";
  return `
    <div class="match-acc-body">
      <div class="match-sub">상대 성향 분석</div>
      <div class="card">
        <h3>${esc(report.personaTitle)}</h3>
        <p class="hint mt6" style="font-size:0.79rem; color:var(--text-light); line-height:1.65;">${esc(report.personaText)}</p>
        <div class="chips mt10">${report.personaChips.map(k => `<span class="chip">${esc(k)}</span>`).join("")}</div>
      </div>
      <div class="match-sub">관계 조언</div>
      <div class="card">
        <ul class="advice-list">${report.advice.map(a => `<li><b>${esc(a.label)}</b> — ${esc(a.text)}</li>`).join("")}</ul>
      </div>
      <div class="match-sub">대화 주제 · 첫 데이트</div>
      <div class="card">
        <div class="topic-list">${report.topics.map((t, i) => `<div class="topic-item"><span class="num">${i + 1}</span><span>${esc(t)}</span></div>`).join("")}</div>
        <div class="note note-soft mt10"><span>☕</span><span><b>첫 데이트 제안</b> — ${esc(report.dateTip)}</span></div>
      </div>
      <div class="match-sub">주의할 점</div>
      <div class="card">
        <ul class="advice-list">${report.cautions.map(c => `<li>${esc(c)}</li>`).join("")}</ul>
      </div>
    </div>`;
}

function matchProfileBodyHtml(detail, opts = {}) {
  const d = detail || {};
  const introLabel = opts.introLabel || "자기소개";
  const fallback = opts.fallback || "아직 자기소개를 작성하지 않았어요.";
  const valuesLabel = opts.valuesLabel || "가치관";
  return `
    <div class="match-acc-body">
      <h3 style="font-size:0.82rem;">${esc(introLabel)}</h3>
      <p class="hint mt6 pre-wrap" style="font-size:0.79rem; color:var(--text-light); line-height:1.65;">${esc(d.introLong || fallback)}</p>
      ${(d.values && d.values.length) ? `<hr class="card-divider"><h3 style="font-size:0.82rem;">${esc(valuesLabel)}</h3><div class="chips mt6">${d.values.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}
      ${d.datingStyle ? `<h3 class="mt14" style="font-size:0.82rem;">데이트 스타일</h3><p class="hint mt6" style="font-size:0.79rem; color:var(--text-light);">${esc(d.datingStyle)}</p>` : ""}
      ${(d.interests && d.interests.length) ? `<h3 class="mt14" style="font-size:0.82rem;">관심사</h3><div class="chips mt6">${d.interests.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
      ${d.sajuNote ? `<h3 class="mt14" style="font-size:0.82rem;">사주 단자</h3><p class="hint mt6" style="font-size:0.79rem; color:var(--text-light);">"${esc(d.sajuNote)}"</p>` : ""}
    </div>`;
}

/* 매칭 상세: 요약 카드 아래에 ①~⑦ 아코디언(모두 초기 접힘 · 섹션별 정책 SAJU_MONETIZATION.sections) */
function mountNobleDetail(containerId, { target, targetNoble, myNoble, myName, keyPrefix = "match", myCharm = null, report = null, barMe = "", barOther = "", profileHtml = "" }) {
  const el = document.getElementById(containerId);
  if (!el || !targetNoble) return;
  const pair = (myNoble && target) ? { me: myNoble, myName: myName || "나", otherName: target.nickname || "상대" } : null;
  const ctx = {
    keyPrefix,
    noble: targetNoble,
    palja: target && target.palja ? target.palja : null,
    name: target ? target.nickname : "",
    freeTitle: target ? `👑 ${target.nickname} 님의 사주 귀격(희소성) 등급` : "👑 사주 귀격(희소성) 등급",
    secretHeading: "상대 비밀 해석(은밀한 끌림·친밀 궁합 심층) & 추가 정보 보기",
    shareUrl: location.origin + location.pathname + (location.hash && location.hash !== "#list" ? location.hash : ""),
    showClassic: true,
    showSecret: true,
    pair
  };
  const specs = [];
  const charmInner = myCharm ? charmDetailInnerHtml(target, myCharm) : "";
  if (charmInner) {
    specs.push({
      id: "compat",
      section: "matchingCompat",
      key: `${keyPrefix}:compat`,
      cardClass: "nob-card nob-acc-compat",
      icon: "✨",
      kicker: "궁합 · 외모 등급·인상·호감 비교",
      summary: "외모 등급 · 점수 · 상위 %와 나와의 체감 비교",
      teaser: "상대의 외모 등급·점수·상위 %와 인상·호감 분위기, 매력 타입, 나와 비교했을 때의 체감 포인트를 펼쳐서 확인해 보세요.",
      label: "궁합·외모 등급·인상·호감 비교",
      bodyHtml: `<div class="match-acc-body">${charmInner}</div>`
    });
  }
  specs.push(...makeNobleSpecs(ctx));
  if (report) {
    specs.push({
      id: "report",
      section: "matchingReport",
      key: `${keyPrefix}:report`,
      cardClass: "nob-card nob-acc-report",
      icon: "📊",
      kicker: "사주 궁합 리포트",
      summary: "오행 밸런스 · 성격·재물·은밀한 궁합 해석",
      teaser: "종합 궁합 점수와 오행 밸런스, 성격·재물·은밀한 궁합 해석을 펼쳐서 확인해 보세요.",
      label: "사주 궁합 리포트",
      bodyHtml: matchReportBodyHtml(report, barMe, barOther)
    });
    specs.push({
      id: "advice",
      section: "matchingAdvice",
      key: `${keyPrefix}:advice`,
      cardClass: "nob-card nob-acc-advice",
      icon: "💡",
      kicker: "관계 조언 · 대화 주제",
      summary: "성향 분석 · 관계 조언 · 주의할 점",
      teaser: "상대 성향 분석과 관계 조언, 첫 데이트 대화 주제, 주의할 점을 펼쳐서 확인해 보세요.",
      label: "관계 조언 · 대화 주제",
      bodyHtml: matchAdviceBodyHtml(report)
    });
  }
  if (profileHtml) {
    specs.push({
      id: "profile",
      section: "matchingProfile",
      key: `${keyPrefix}:profile`,
      cardClass: "nob-card nob-acc-profile",
      icon: "👤",
      kicker: "상대 프로필",
      summary: "자기소개 · 가치관 · 관심사 · 사주 단자",
      teaser: "자기소개 전문과 가치관, 데이트 스타일, 관심사, 사주 단자를 펼쳐서 확인해 보세요.",
      label: "상대 프로필",
      bodyHtml: profileHtml
    });
  }
  ctx.specs = specs;
  renderNobleBlock(el, ctx);
}

/* 상세 비교표 — 나 vs 상대: 절대 외모·인기 등급(점수·상위 %)과 타고난 인상·표현·인기 매력을 나눠 보여 준다 */
function charmVsBlockHtml(who, charm, cls) {
  return `
        <div class="charm-vs-row ${cls}"><span class="charm-vs-who">${esc(who)}</span><span class="charm-vs-cell">외모 <b>${esc(charm.lookGrade)}</b><small>${charm.look}점 · 상위 ${charm.lookTop}%</small></span><span class="charm-vs-cell">인기 <b>${esc(charm.popGrade)}</b><small>${charm.pop}점 · 상위 ${charm.popTop}%</small></span></div>
        <div class="charm-vs-sub ${cls}">
          <div class="cs-line"><b>타고난 인상</b> ${esc(charm.innateText)}</div>
          <div class="cs-line"><b>표현·인기 매력</b> ${esc(charm.acquiredText)}</div>
        </div>`;
}
/* 내 사주 기준 체감 매력 — 상대의 기운이 내 부족 오행을 채워 줄 때 한 줄로 짚어 준다 (절대 등급은 그대로) */
function charmFitHtml(myCharm, targetSummary, targetCharm) {
  if (!myCharm || !targetSummary || !targetCharm) return "";
  const lacking = myCharm.lackingElement;
  if (!lacking || !ELEMENT_HAN[lacking]) return "";
  const counts = targetSummary.elementCounts || {};
  const n = Math.max(0, Number(counts[lacking] || 0));
  const strongFill = n >= 2 || targetSummary.primaryElement === lacking || targetSummary.dayElement === lacking;
  const han = ELEMENT_HAN[lacking];
  if (strongFill) {
    const bonus = Math.min(5, 2 + n);
    return `<p class="charm-fit mt8">💡 <b>내 사주 기준 체감 매력</b> — 상대 원국에 ${esc(lacking)}(${esc(han)}) ${n}개가 있어, 내 사주에 부족한 ${esc(lacking)}(${esc(han)}) 오행을 채워 줘요. 그래서 상대의 ${esc(targetCharm.headline || "")} 인상·${esc(targetCharm.popGrade)} 호감이 내 기준에서 더 크게 와닿아요. <span class="charm-fit-b">상성 포인트 · 체감 보정 +${bonus}</span></p>`;
  }
  return `<p class="charm-fit mt8">💡 <b>내 사주 기준 체감 매력</b> — 내 사주에 부족한 ${esc(lacking)}(${esc(han)}) 오행은 상대 원국에 ${n}개로 옅어요. 체감 보정보다는 상대 고유의 ${esc(targetCharm.headline || "")} 인상·${esc(targetCharm.popGrade)} 호감을 그대로 봐 주세요.</p>`;
}
function charmDetailInnerHtml(target, myCharm) {
  const c = charmForProfile(target);
  if (!c) return "";
  const tags = c.tags.slice(0, 6).map(t => `<span class="chip charm-tag">${esc(t)}</span>`).join("");
  const typeChips = c.types.slice(0, 3).map(t => `<span class="chip charm-type">${esc(t)}</span>`).join("");
  const reasons = c.reasons.slice(0, 12).map(r => `<li><b>${esc(r.k)}</b> — ${esc(r.t)}</li>`).join("");
  const vs = myCharm ? `
      <div class="charm-vs mt10">${charmVsBlockHtml("나", myCharm, "me")}${charmVsBlockHtml("상대", c, "other")}
      </div>` : "";
  const fit = charmFitHtml(myCharm, target.sajuSummary, c);
  return `
      <div class="charm-grid">
        <div class="charm-box look"><span>외모 분위기</span><b>${esc(c.types[0] || c.headline || "—")}</b><small>${esc(c.headline || "")}</small></div>
        <div class="charm-box pop"><span>호감 분위기</span><b>${esc(c.popGrade)}</b><small>표현·인기 매력 참고</small></div>
      </div>
      ${charmGradeChipsHtml(c)}
      ${typeChips ? `<div class="charm-types"><span class="charm-types-label">매력 타입</span>${typeChips}</div>` : ""}
      ${tags ? `<div class="chips mt8">${tags}</div>` : ""}
      ${vs}
      ${fit}
      <ul class="advice-list mt10">${reasons}</ul>
      <p class="hint mt10">도화지(子·午·卯·酉, 가도화) 기운을 핵심 축으로 두고 삼합 도화살·금수쌍청·목화통명 조화·식상 발달·홍염살·일간별 미감·천을귀인·일간 통근·일지 육합·화개살·지지 합·재관 인기·월지 첫인상·오행의 결을 함께 봐요. 오행의 치우침은 개성으로 보고 감점하지 않아요. 참고용 재미 콘텐츠이고, 태어난 시간을 모르면 년·월·일 삼주로 계산해 도화는 지지 수에 비례해 환산해요.</p>`;
}
function charmDetailSectionHtml(target, myCharm) {
  const inner = charmDetailInnerHtml(target, myCharm);
  if (!inner) return "";
  return `
    <div class="section-title">사주 외모 등급 · 인상·호감 분위기</div>
    <div class="card charm-card">${inner}
    </div>`;
}
/* ------------------------------------------------------------
 * 상대 성향·관계 조언 문장 사전 (사주 풀이 참고용, 결정적 문장)
 * ------------------------------------------------------------ */
const ELEMENT_PERSONA = {
  "목": { name: "나무", desc: "성장과 기획의 기운이 강해요. 새로운 것을 시작하고 키워 내는 데 재능이 있고, 유연하게 적응하면서도 속에 뚜렷한 기준이 있어요.", keywords: ["성장", "기획", "유연함"] },
  "화": { name: "불", desc: "표현과 열정의 기운이 강해요. 감정을 솔직하게 드러내고 분위기를 밝게 만드는 편이에요. 시작이 빠르고 사람 사이의 온기를 중요하게 여겨요.", keywords: ["표현력", "열정", "활발함"] },
  "토": { name: "흙", desc: "안정과 신뢰의 기운이 강해요. 중심이 단단하고 주변을 챙기는 편이에요. 급하게 서두르기보다 꾸준히 쌓아 가는 스타일이에요.", keywords: ["안정", "신뢰", "포용력"] },
  "금": { name: "쇠", desc: "결단과 완성의 기운이 강해요. 기준이 분명하고 맡은 일을 깔끔하게 마무리해요. 감정 표현은 절제되어 있지만 한번 마음을 열면 오래 가요.", keywords: ["결단력", "완성도", "절제"] },
  "수": { name: "물", desc: "지혜와 감성의 기운이 강해요. 생각이 깊고 분위기를 읽는 눈이 있어요. 겉은 부드럽지만 속은 쉽게 흔들리지 않아요.", keywords: ["지혜", "감성", "깊이"] }
};
const TENGOD_PERSONA = {
  "비겁": { title: "주관이 뚜렷한 사람", desc: "주관이 뚜렷하고 주도적인 편이에요. 친구 같은 편안함이 있고 결정을 미루지 않아요. 감정 표현은 직설적이지만 뒤끝은 없는 편이에요.", keywords: ["주도적", "솔직함", "독립심"], first: "상대가 주도권을 잡는 걸 편해해요. 내가 좋아하는 것을 솔직하게 말해 주면 빨리 가까워져요." },
  "식상": { title: "표현력이 좋은 사람", desc: "표현력이 좋고 아이디어가 많은 편이에요. 분위기를 즐겁게 만들고 좋아하는 것에는 에너지를 아끼지 않아요. 자유로운 관계를 편해해요.", keywords: ["표현력", "아이디어", "유쾌함"], first: "상대는 즐거운 대화에서 마음이 열려요. 가벼운 웃음과 관심사 이야기로 시작해 보세요." },
  "재성": { title: "현실 감각이 좋은 사람", desc: "현실 감각이 좋고 챙길 것은 챙기는 편이에요. 관계에서도 실질적인 배려를 잘하고 약속을 중요하게 여겨요. 좋아하는 사람에게는 아끼지 않아요.", keywords: ["현실감각", "배려", "약속"], first: "상대는 진심 어린 배려와 작은 약속을 기억해요. 무리한 부담보다 편안한 만남을 제안해 보세요." },
  "관성": { title: "책임감 있는 사람", desc: "책임감과 예의를 중요하게 여기는 편이에요. 자기 기준이 분명하고 안정된 관계를 선호해요. 표현은 차분하지만 믿음직한 스타일이에요.", keywords: ["책임감", "예의", "안정"], first: "상대는 예의와 매너를 중요하게 여겨요. 차분하고 편안한 분위기에서 대화를 시작해 보세요." },
  "인성": { title: "포용력이 깊은 사람", desc: "포용력이 있고 배려심이 깊은 편이에요. 이야기를 잘 들어 주고 편안함을 주는 사람이에요. 생각이 많아 결정이 늦어질 때가 있어요.", keywords: ["포용력", "배려심", "편안함"], first: "상대는 이야기를 잘 들어 주는 편이에요. 서두르지 말고 편안한 주제부터 나눠 보세요." }
};
const STEM_PHRASE = {
  "甲": "큰 나무처럼 곧고 리더십 있는", "乙": "덩굴처럼 유연하고 섬세한",
  "丙": "태양처럼 밝고 열정적인", "丁": "촛불처럼 따뜻하고 집중력 있는",
  "戊": "산처럼 묵직하고 신뢰감 있는", "己": "대지처럼 포용력 있는",
  "庚": "칼처럼 단호하고 결단력 있는", "辛": "보석처럼 섬세하고 완성도 높은",
  "壬": "바다처럼 넓고 스케일 큰", "癸": "이슬비처럼 섬세하고 감성적인"
};
const ELEMENT_LONG_ADVICE = {
  "목": "상대의 성장 속도를 존중하고, 계획을 함께 세워 주세요. 자유를 주는 만큼 신뢰도 깊어져요.",
  "화": "표현을 아끼지 말고 감정을 솔직하게 확인해 주세요. 작은 칭찬이 관계의 온도를 오래 유지해요.",
  "토": "꾸준한 연락과 작은 약속을 지키는 게 큰 힘이 돼요. 안정감을 주는 사람 곁에 오래 머물러요.",
  "금": "상대는 말보다 행동을 믿어요. 묵묵히 챙겨 주는 마음을 꾸준히 보여 주세요.",
  "수": "상대의 생각을 재촉하지 말고 조용히 들어 주는 시간을 가져 보세요. 깊은 대화에서 마음이 이어져요."
};
const ELEMENT_DATE_TIP = {
  "목": "주말 낮, 공원 산책이나 식물원·전시 코스 + 조용한 카페. 저녁 약속보다 부담이 적어요.",
  "화": "분위기 좋은 식당이나 전시·공연 같이 가기 좋은 곳. 밝고 활기 있는 낮 약속을 추천해요.",
  "토": "동네의 오래된 맛집이나 조용한 카페에서 천천히 이야기 나누기. 익숙하고 편안한 장소가 잘 맞아요.",
  "금": "깔끔하고 분위기 있는 레스토랑이나 미술관·전시. 계획 있는 저녁 약속도 좋아요.",
  "수": "비 오는 날 어울리는 조용한 카페·서점, 또는 물가 산책. 여유 있는 낮 약속이 잘 맞아요."
};
const DEFAULT_TOPICS = [
  "주말에 함께 가 보고 싶은 곳 — 서로의 '아끼는 장소' 하나씩 말해 보기",
  "올해 꼭 해 보고 싶은 일 한 가지씩 이야기하기",
  "어릴 적 좋아했던 것 — 지금도 남아 있는 취미 이야기"
];

/* ------------------------------------------------------------
 * 샘플 체험 — 로그인·이메일 인증 전에 보여 주는 예시 프로필
 *   · 실제 회원이 아닌 가상의 예시다. 카드·리포트에 "샘플 체험" 배지와 사주 기반 이미지 안내 한 줄을 표시한다.
 *   · 생년월일·출생시각으로 실제 사주(오행)를 계산해 computeCompat·buildReport 로 궁합을 계산한다.
 * ------------------------------------------------------------ */
const SAJU_IMAGE_NOTE = "이 이미지는 사주 오행을 바탕으로 만든 예상 외모예요";
const SAMPLE_DEFAULT_ME = { dob: "1992-04-18", time: "09:30" };
const SAMPLE_PARTNERS_FEMALE = [
  {
    id: "sample-f6", gender: "female", dob: "1996-07-08", time: "06:30",
    nickname: "붉은 태양",
    region: { sido: "경기도", district: "수원시 영통구" },
    jobField: "IT·개발",
    introShort: "앱 만드는 개발자예요. 주말엔 러닝 크루와 전시를 즐겨요.",
    tags: { interests: ["러닝", "전시", "보드게임"] },
    detail: {
      interests: ["러닝", "전시", "보드게임", "캠핑", "사진"],
      values: ["솔직함", "자유", "성장"],
      datingStyle: "활기 있는 낮 데이트 · 전시 · 러닝",
      introLong: "스타트업에서 앱을 만들고 있어요. 생각나는 아이디어는 바로 말로 표현하는 편이고, 주말에는 러닝 크루에서 뛰거나 전시를 보러 가요. 겉은 밝고 활발하지만 속으로는 진지한 이야기도 좋아해요. 솔직하게 표현하는 관계를 원해요.",
      sajuNote: "밝고 표현력이 좋아요. 기분이 좋으면 티가 확 나는 편이에요."
    }
  },
  {
    id: "sample-f1", gender: "female", dob: "1991-03-08", time: "18:30",
    nickname: "붉은 촛불",
    region: { sido: "서울특별시", district: "마포구" },
    jobField: "디자인·콘텐츠",
    introShort: "주말엔 전시 보고 조용한 카페에서 책 읽는 걸 좋아해요.",
    tags: { interests: ["전시", "카페 투어", "독서"] },
    detail: {
      interests: ["전시", "카페 투어", "독서", "산책", "사진"],
      values: ["솔직함", "서로의 시간 존중", "안정"],
      datingStyle: "주말 낮 데이트 · 전시 · 산책",
      introLong: "그래픽 디자이너로 일하고 있어요. 주말마다 새로운 전시를 한 곳씩 보러 다니고, 마음에 드는 카페를 찾으면 오래 다니는 편이에요. 대화할 때는 솔직하게, 서로의 시간을 존중하는 관계를 좋아해요.",
      sajuNote: "생각이 깊고 배려심이 많지만, 마음이 편한 사람에게는 솔직하게 표현해요."
    }
  },
  {
    id: "sample-f2", gender: "female", dob: "1991-05-22", time: "10:30",
    image: "/assets/appearance_types/여성/화_인성_charm/face_card.jpg",
    nickname: "검은 바다",
    region: { sido: "경기도", district: "성남시 분당구" },
    jobField: "미디어·마케팅",
    introShort: "콘텐츠 만드는 일을 하고, 퇴근 후엔 한강 산책을 즐겨요.",
    tags: { interests: ["산책", "러닝", "영화"] },
    detail: {
      interests: ["산책", "러닝", "영화", "맛집", "음악"],
      values: ["표현력", "현실감각", "꾸준함"],
      datingStyle: "가벼운 저녁 산책 · 영화 · 동네 맛집",
      introLong: "브랜드 콘텐츠를 기획하는 일을 하고 있어요. 사람 이야기 듣는 걸 좋아하고, 퇴근하면 한강을 걸으며 하루를 정리해요. 현실 감각이 좋아 챙길 것은 챙기는 편이고, 유머가 통하는 편안한 관계를 원해요.",
      sajuNote: "현실 감각이 좋고, 챙길 것은 챙기는 편이에요."
    }
  },
  {
    id: "sample-f3", gender: "female", dob: "1991-03-26", time: "18:30",
    nickname: "푸른 덩굴",
    region: { sido: "부산광역시", district: "해운대구" },
    jobField: "의료·바이오",
    introShort: "바다 가까이 살아요. 주말엔 서점과 바닷길 산책을 좋아해요.",
    tags: { interests: ["서점", "바다 산책", "요가"] },
    detail: {
      interests: ["서점", "바다 산책", "요가", "베이킹", "사진"],
      values: ["다정함", "경계 존중", "건강"],
      datingStyle: "조용한 카페 · 바닷길 드라이브",
      introLong: "부산에서 병원 행정 일을 하고 있어요. 주말에는 동네 서점에 들러 책 한 권을 고르고, 바닷길을 천천히 걸어요. 주관이 뚜렷하지만 좋아하는 사람에게는 한없이 다정해지는 편이에요.",
      sajuNote: "주관이 뚜렷하지만, 좋아하는 사람 앞에서는 한없이 다정해져요."
    }
  },
  {
    id: "sample-f4", gender: "female", dob: "1996-07-03", time: "10:30",
    nickname: "하얀 수정",
    region: { sido: "서울특별시", district: "강남구" },
    jobField: "금융·회계",
    introShort: "숫자 다루는 일을 해요. 주말엔 미술관과 조용한 식당을 찾아가요.",
    tags: { interests: ["미술관", "와인", "필라테스"] },
    detail: {
      interests: ["미술관", "와인", "필라테스", "재즈", "여행"],
      values: ["예의", "책임감", "계획"],
      datingStyle: "분위기 있는 저녁 식사 · 전시",
      introLong: "회계법인에서 일하고 있어요. 맡은 일은 깔끔하게 마무리하는 편이고, 주말에는 미술관이나 조용한 식당을 찾아다녀요. 겉으로는 차분해 보여도 가까운 사람에게는 장난스러운 면이 있어요. 예의와 책임감을 중요하게 여기는 관계를 원해요.",
      sajuNote: "기준이 분명하고 약속을 잘 지켜요. 한번 마음을 열면 오래 가요."
    }
  },
  {
    id: "sample-f5", gender: "female", dob: "1991-08-26", time: "14:30",
    image: "/assets/appearance_types/여성/금_식상_charm/face_card.jpg",
    nickname: "노란 바위",
    region: { sido: "대전광역시", district: "서구" },
    jobField: "공공·행정",
    introShort: "동네 맛집을 정리해 두는 게 취미예요. 천천히 오래 가는 사람이 좋아요.",
    tags: { interests: ["맛집", "베이킹", "등산"] },
    detail: {
      interests: ["맛집", "베이킹", "등산", "정원 가꾸기", "드라마"],
      values: ["안정", "신뢰", "배려"],
      datingStyle: "동네 맛집 · 조용한 카페 · 주말 등산",
      introLong: "공공기관에서 일하고 있어요. 급하게 서두르기보다 꾸준히 쌓아 가는 스타일이에요. 주말에는 동네 맛집을 찾아가거나 집에서 빵을 구워 이웃과 나눠 먹어요. 표현력이 좋아 함께 있으면 편안하고 재미있는 편이에요.",
      sajuNote: "표현력이 좋고 주변을 챙기는 편이에요. 안정된 관계를 오래 이어 가요."
    }
  }
];

const SAMPLE_PARTNERS_MALE = [
  {
    id: "sample-m1", gender: "male", dob: "1992-02-08", time: "18:30",
    nickname: "푸른 나무",
    region: { sido: "서울특별시", district: "강남구" },
    jobField: "IT·개발",
    introShort: "개발자로 일해요. 주말엔 러닝과 커피 원두 탐방을 즐겨요.",
    tags: { interests: ["러닝", "커피", "가전"] },
    detail: {
      interests: ["러닝", "커피", "가전", "캠핑", "독서"],
      values: ["성실함", "솔직함", "유머"],
      datingStyle: "아침 러닝 · 커피 산책 · 캠핑",
      introLong: "앱을 만드는 개발자예요. 아침에 30분씩 뛰고, 주말에는 동네 카페 원두를 골라 보는 걸 좋아해요. 주관이 뚜렷하고 결정을 미루지 않는 편이라, 마음에 드는 사람에게는 먼저 다가가는 편이에요.",
      sajuNote: "주관이 뚜렷하고 친구 같은 편안함이 있어요."
    }
  },
  {
    id: "sample-m2", gender: "male", dob: "1994-09-08", time: "06:30",
    nickname: "붉은 여우",
    region: { sido: "경기도", district: "수원시 영통구" },
    jobField: "제조·엔지니어링",
    introShort: "제조 엔지니어로 일하고, 주말엔 드라이브와 사진을 즐겨요.",
    tags: { interests: ["드라이브", "사진", "맛집"] },
    detail: {
      interests: ["드라이브", "사진", "맛집", "전시", "등산"],
      values: ["책임감", "안정", "배려"],
      datingStyle: "주말 드라이브 · 사진 찍기 · 맛집 탐방",
      introLong: "수원에서 제조 엔지니어로 일하고 있어요. 주말에는 카메라 들고 드라이브하거나 산에 오르는 걸 좋아해요. 현실 감각이 좋아 챙길 것은 챙기는 편이고, 묵묵히 챙겨 주는 편이지만 표현을 아끼지는 않으려고 노력해요.",
      sajuNote: "현실 감각이 좋고 챙길 것은 챙기는 편이에요."
    }
  },
  {
    id: "sample-m3", gender: "male", dob: "1990-07-26", time: "06:30",
    nickname: "검은 강물",
    region: { sido: "대구광역시", district: "수성구" },
    jobField: "금융·회계",
    introShort: "은행에서 일해요. 주말엔 테니스, 독서, 맛집 다니기를 좋아하죠.",
    tags: { interests: ["테니스", "독서", "맛집"] },
    detail: {
      interests: ["테니스", "독서", "맛집", "와인", "여행"],
      values: ["주관", "예의", "책임감"],
      datingStyle: "저녁 식사 · 와인 한 잔 · 주말 여행",
      introLong: "대구에서 은행원으로 일하고 있어요. 주말에는 테니스를 치거나 책을 읽고, 괜찮은 식당을 찾아다녀요. 책임감과 예의를 중요하게 여기고 표현은 차분한 편이지만, 상대 이야기를 귀 기울여 듣는 편이에요.",
      sajuNote: "책임감과 예의를 중요하게 여기고, 표현은 차분한 편이에요."
    }
  },
  {
    id: "sample-m4", gender: "male", dob: "1990-04-26", time: "18:30",
    nickname: "하얀 서리",
    region: { sido: "서울특별시", district: "송파구" },
    jobField: "디자인·콘텐츠",
    introShort: "브랜드 디자인을 해요. 주말엔 서점과 조용한 카페를 찾아가요.",
    tags: { interests: ["서점", "카페 투어", "필름 카메라"] },
    detail: {
      interests: ["서점", "카페 투어", "필름 카메라", "재즈", "산책"],
      values: ["섬세함", "배려", "솔직함"],
      datingStyle: "조용한 카페 · 서점 데이트 · 산책",
      introLong: "브랜드 디자인 스튜디오에서 일하고 있어요. 이야기를 잘 들어 주는 편이고, 마음에 드는 카페를 찾으면 오래 다녀요. 생각이 많아 결정이 늦어질 때가 있지만, 한번 정한 것은 끝까지 챙기는 편이에요.",
      sajuNote: "포용력이 있고 이야기를 잘 들어 줘요. 표현은 조금 느긋한 편이에요."
    }
  },
  {
    id: "sample-m5", gender: "male", dob: "1992-07-12", time: "06:30",
    nickname: "노란 언덕",
    region: { sido: "경기도", district: "고양시 일산동구" },
    jobField: "교육·연구",
    introShort: "중학교에서 과학을 가르쳐요. 주말엔 자전거와 등산을 즐겨요.",
    tags: { interests: ["자전거", "등산", "보드게임"] },
    detail: {
      interests: ["자전거", "등산", "보드게임", "독서", "음악"],
      values: ["신뢰", "꾸준함", "유머"],
      datingStyle: "주말 등산 · 동네 맛집 · 보드게임",
      introLong: "중학교에서 과학을 가르치고 있어요. 중심이 단단하고 주변을 챙기는 편이에요. 주말에는 자전거를 타고 한강까지 나가거나 가까운 산에 올라요. 좋아하는 사람에게는 표현이 직설적인 대신 뒤끝이 없어요.",
      sajuNote: "솔직하고 뒤끝이 없어요. 함께 있으면 든든한 편이에요."
    }
  },
  {
    id: "sample-m6", gender: "male", dob: "1996-07-08", time: "06:30",
    nickname: "붉은 노을",
    region: { sido: "서울특별시", district: "용산구" },
    jobField: "영업·서비스",
    introShort: "브랜드 세일즈를 해요. 사람 만나는 게 좋아서 주말에도 약속이 많아요.",
    tags: { interests: ["전시", "맛집", "러닝"] },
    detail: {
      interests: ["전시", "맛집", "러닝", "음악 페스티벌", "여행"],
      values: ["표현력", "유머", "자유"],
      datingStyle: "활기 있는 저녁 약속 · 전시 · 러닝",
      introLong: "브랜드 영업을 하고 있어요. 분위기를 밝게 만드는 걸 좋아하고, 좋아하는 것에는 에너지를 아끼지 않아요. 말이 직설적일 때가 있지만 뒤끝은 없어서 금방 풀려요. 함께 웃을 수 있는 관계를 원해요.",
      sajuNote: "표현력이 좋고 분위기를 즐겁게 만들지만, 화가 나면 티가 확 나요."
    }
  }
];
const SAMPLE_CACHE = {};

/* ------------------------------------------------------------
 * UI 상수
 * ------------------------------------------------------------ */
const SIDO_LIST = [
  ["서울특별시", "서울"], ["부산광역시", "부산"], ["대구광역시", "대구"], ["인천광역시", "인천"],
  ["광주광역시", "광주"], ["대전광역시", "대전"], ["울산광역시", "울산"], ["세종특별자치시", "세종"],
  ["경기도", "경기"], ["강원특별자치도", "강원"], ["충청북도", "충북"], ["충청남도", "충남"],
  ["전북특별자치도", "전북"], ["전라남도", "전남"], ["경상북도", "경북"], ["경상남도", "경남"],
  ["제주특별자치도", "제주"]
];
const JOB_FIELDS = ["IT·개발", "디자인·콘텐츠", "금융·회계", "의료·바이오", "교육·연구", "제조·엔지니어링", "영업·서비스", "미디어·마케팅", "공공·행정", "기타"];
const CONTACT_KIND_LABEL = { kakao: "카카오톡 ID", instagram: "인스타그램 ID", phone: "전화번호", email: "이메일" };
const CONTACT_KINDS = ["kakao", "instagram", "phone", "email"];
/* 연락 수단 종류별 입력 예시·도움말 — 카카오 ID(카카오톡 ID)는 카카오 로그인으로 자동으로 가져올 수 없어(친구 검색용 ID 미제공) 직접 입력 */
const CONTACT_KIND_PLACEHOLDER = {
  kakao: "카카오톡 ID (예: my_kakao)",
  instagram: "인스타그램 ID (예: my_insta)",
  phone: "전화번호 (예: 010-1234-5678)",
  email: "이메일 (예: name@example.com)"
};
const CONTACT_KIND_HINT = {
  kakao: "카카오 로그인은 친구 검색용 카카오톡 ID를 자동으로 가져올 수 없어 직접 입력이 필요해요.",
  instagram: "@ 없이 인스타그램 아이디만 적어 주세요.",
  phone: "010-0000-0000 형식으로 적어 주세요.",
  email: "연락받을 이메일 주소를 적어 주세요."
};
const REPORT_REASONS = [
  ["fake", "허위 프로필 · 타인 명의 도용"],
  ["fraud", "금전 요구 · 투자 권유 · 사기"],
  ["harassment", "욕설 · 괴롭힘 · 반복 연락"],
  ["sexual", "불쾌한 내용 · 부적절한 표현"],
  ["spam", "영업 · 홍보 · 스팸"],
  ["other", "기타"]
];
const CONSENTS = [
  {
    key: "privacy", required: true, title: "(필수) 개인정보 수집·이용 동의",
    sub: "이메일·사주 입력값·프로필·활동 기록을 매칭 서비스 제공에 이용",
    body: "사주매치(이하 \"사이트\")는 실제 가입자 간 매칭 서비스 제공을 위해 아래 정보를 수집·이용합니다.\n\n• 수집 항목: 이메일 주소, 비밀번호, 닉네임, 성별, 생년월일, 태어난 시간, 거주 지역(시·구 단위, 선택), 직업군(선택), 자기소개·관심사·가치관 태그(선택), 수락 시 공개할 연락 수단(선택), 만 19세 이상 여부\n• 이용 목적: 본인 인증 및 계정 관리, 사주 명식 계산과 궁합 점수·상세 리포트 제공, 매칭 목록 노출, 매칭 요청·수락 전달, 신고·제재 등 서비스 안전 운영, 고객 문의 대응\n• 보유·이용 기간: 회원 탈퇴 또는 동의 철회 시까지. 다만 관계 법령에 따라 보관해야 하는 기록은 해당 법령이 정한 기간 동안 보관합니다.\n• 동의를 거부할 권리: 동의를 거부할 수 있으나, 이 경우 매칭 서비스를 이용할 수 없습니다. 기존의 무료 사주 풀이·오늘의 운세 등은 동의 없이 지금처럼 이용할 수 있습니다."
  },
  {
    key: "public", required: true, title: "(필수) 매칭 프로필 공개(다른 가입자에게 제공) 동의",
    sub: "이메일 인증을 마친 다른 가입자의 목록에 내 프로필이 보이고 궁합 점수가 계산돼요.",
    body: "나는 아래 정보를 이메일 인증을 마치고 매칭 프로필 공개에 동의한 다른 이용자에게 공개하는 것에 동의합니다. (철회: 내 프로필 > 비공개 전환 한 번으로 즉시 철회되며, 그때부터 목록에 보이지 않습니다.)\n\n• 공개 항목(기본): 닉네임, 성별, 띠, 연령대(5세 단위), 거주 지역(시·구 단위), 직업군, 한 줄 소개, 관심사 태그(최대 3개), 일간·오행 요약, 나의 사주와 상대 사주로 계산한 궁합 점수\n• 선택 공개: 거주 지역·직업군은 비워 두면 공개되지 않습니다.\n• 기본 비공개(누구에게도 보이지 않음): 실명, 정확한 생년월일, 출생 시각, 이메일 주소, 전화번호, 연락 수단의 값\n• 공개 목적: 매칭 목록·상대 추천·궁합 점수 계산. 상세 프로필(자기소개 전문·가치관·상세 궁합 리포트)은 이메일 인증을 마친 이용자에게 공개됩니다.\n• 거부·철회 권리: 동의하지 않거나 철회할 수 있으며, 이 경우 매칭 목록에 노출되지 않고 새로운 매칭 요청을 받거나 보낼 수 없습니다."
  },
  {
    key: "contact", required: true, title: "(필수) 수락 시 연락처 공개 동의",
    sub: "매칭 요청을 수락하면 내가 지정한 연락 수단이 그 상대에게만 공개돼요.",
    body: "나는 내가 매칭 요청을 수락하거나 상대가 내 요청을 수락한 경우, 내가 지정한 연락 수단(카카오톡 ID / 인스타그램 ID / 전화번호 / 이메일 중 선택)이 그 상대에게만 공개되는 것에 동의합니다.\n\n• 나는 상대에게 공개할 연락 수단과 값을 직접 입력하며, 언제든지 변경하거나 삭제할 수 있습니다.\n• 매칭 요청을 수락하기 전에는 연락처가 상대에게 보이지 않습니다.\n• 내가 비공개로 전환하거나 상대를 차단하면 그 상대는 내 연락처를 더 볼 수 없습니다.\n• 상대가 지정한 연락 수단은 내가 상대의 요청을 수락(또는 상대가 내 요청을 수락)한 경우에만 나에게 공개됩니다.\n• 다른 사람에게서 받은 연락처를 외부에 공유·유출하거나 영리 목적으로 사용하지 않겠습니다."
  },
  {
    key: "adult", required: true, title: "(필수) 만 19세 이상이며 타인 정보를 도용하지 않았습니다",
    sub: "욕설·금전 요구·반복 연락 등 운영 원칙을 지킵니다.",
    body: "본인은 만 19세 이상이며, 입력한 정보가 본인의 정보(또는 정당한 권한이 있는 정보)임을 확인합니다. 타인의 신분·연락처를 도용하거나 허위 정보를 입력하지 않겠으며, 아래 운영 원칙을 지키겠습니다.\n\n• 성희롱·불쾌감을 주는 표현, 욕설·위협, 반복적인 연락, 금전 요구·투자 권유(사기)를 하지 않습니다.\n• 수락 전에는 상대의 연락처를 요구하지 않으며, 매칭 요청 메시지에 전화번호·SNS ID 등 연락처를 적지 않습니다.\n• 위반 시 프로필 숨김·이용 정지·관련 기록 삭제 등의 조치를 받을 수 있습니다."
  },
  {
    key: "marketing", required: false, title: "(선택) 이메일 알림 받기",
    sub: "새 매칭 요청 도착, 인연 추천. 거부해도 이용에 불리한 점이 없어요.",
    body: "새 매칭 요청 도착, 새로 등록된 인연 추천을 이메일로 받겠습니다.\n\n• 이 동의는 선택이며, 거부하거나 언제든지 해지할 수 있습니다. 거부해도 매칭 서비스 이용에는 불리한 점이 없습니다.\n• 광고성 정보는 이 동의와 별도로 받는 것에 동의해야 하며, 지금은 광고성 문자·메일을 보내지 않습니다."
  }
];

/* ------------------------------------------------------------
 * 전역 상태
 * ------------------------------------------------------------ */
const S = {
  user: null,
  myProfile: null,
  myPrivate: null,
  myDetails: null,
  myConsents: null,
  myCredit: null,
  views: {},       // targetUid -> view data
  blocks: new Set(),
  requests: [],
  ledger: [],
  profiles: {},    // uid -> public profile (cache)
  candidates: null,
  screen: "loading",
  targetUid: null,
  requestId: null,
  authMode: "login",
  authEmail: "",
  authNotice: "",
  authEmailOpen: false,      // 하단 접이식 이메일 로그인·가입 폼 펼침 상태
  googleAuthError: "",       // Google 간편 로그인 오류 문구
  kakaoAuthError: "",        // 카카오 로그인 오류 문구
  formGender: "",
  formContactType: "kakao",
  authClaims: null,        // ID 토큰 커스텀 클레임(provider·kakao_id·nickname 등) — 카카오 로그인 연결 시 자동 반영용 메타
  authProvider: "",        // kakao | google | email | anonymous — match_private 에 기록(본인·관리자만 읽기)
  kakaoUserId: "",         // 카카오 회원번호(숫자) — 친구 검색용 카카오톡 ID와는 다른 값(자동으로 kakaoId 에 채우지 않는다)
  prefill: null,       // 외모 이상형 찾기에서 sessionStorage 로 넘어온 성별·생년월일·시간
  sampleMine: null,    // 샘플 궁합을 계산할 내 사주 입력 { dob, time, gender, source: prefill|manual|default }
  sampleGender: "male",
  sampleOrigin: "auth", // 샘플 상세를 연 화면: auth | verify | list
  sampleUid: null,
  poolUid: null,     // 사주단자 기반 미인증 후보 상세
  listDeckIndex: 0,
  sampleDeckIndex: 0,
  moreVisible: { sample: AD_MORE_CONFIG.initialCount, list: AD_MORE_CONFIG.initialCount }, // 덱별 현재 열린 후보 수
  moreAdInFlight: false,
  moreAdCancel: null, // 스폰서 안내 모달을 닫을 때 실행할 취소 핸들러
  profileEditing: false,
  filterElement: "",
  filterRegion: "",
  lastAuthKey: null,
  verificationSentAt: 0,
  regPrefill: null,       // 등록 화면 미리 채움(계정 저장분·직전 입력): {gender, dob, time}
  regNick: "",            // 등록 화면 닉네임 이름 부분(오행 색깔 앞글자 없이). 자동 추천으로 미리 채운다
  regNickTouched: false,  // 사용자가 닉네임을 직접 고쳤으면 자동 추천으로 덮어쓰지 않는다
  loginNotice: "",        // 로그인 직후 등록 화면으로 넘어왔을 때 보여 줄 안내
  lastUid: null
};

/* 카카오 로그인 리다이렉트에서 돌아왔을 때 실패했으면 그 문구를 오류 영역에 보여 준다(account.js 가 5분짜리로 남긴 것) */
try {
  const ke = consumeKakaoRedirectError();
  if (ke) S.kakaoAuthError = kakaoAuthErrorMessage(ke);
} catch (_) { /* ignore */ }

/* ------------------------------------------------------------
 * 화면 히스토리 · 뒤로가기(휴대폰 리턴) 라우팅
 *  - 화면을 옮길 때마다 history.pushState 로 기록한다.
 *  - 브라우저/휴대폰 리턴을 누르면 직전 화면(상세 → 목록 → 이전 페이지)으로 돌아간다.
 *  - 검색 결과에서 바로 들어온 경우처럼 사이트 안 이전 화면이 없으면
 *    상단의 '홈으로'/브랜드 링크가 사주 매치 홈(/)으로 안내한다.
 * ------------------------------------------------------------ */
const SM_ROUTES = { auth: "", verify: "#verify", register: "#register", list: "#list", requests: "#requests", profile: "#profile" };
let smStack = [];
let smPos = -1;
let smSuppressPush = false;
let smForceReplace = false;
let smBootRoute = smParseRoute(location.hash);
let smBootApplied = false;

function smParseRoute(hash) {
  const h = String(hash || "").replace(/^#/, "");
  if (!h) return null;
  if (h === "auth" || h === "verify" || h === "register" || h === "list" || h === "requests" || h === "profile") {
    return { screen: h };
  }
  if (h.startsWith("d=") || h.startsWith("s=") || h.startsWith("p=") || h.startsWith("c=")) {
    const map = { d: "detail", s: "sampleDetail", p: "poolDetail", c: "contact" };
    let key = h.slice(2);
    try { key = decodeURIComponent(key); } catch (_) { /* keep raw */ }
    return { screen: map[h.charAt(0)], key };
  }
  return null;
}

function smRouteStringOf(r) {
  if (!r) return "";
  switch (r.screen) {
    case "auth": return "";
    case "verify": return "#verify";
    case "register": return "#register";
    case "list": return "#list";
    case "requests": return "#requests";
    case "profile": return "#profile";
    case "detail": return "#d=" + encodeURIComponent(r.key || "");
    case "sampleDetail": return "#s=" + encodeURIComponent(r.key || "");
    case "poolDetail": return "#p=" + encodeURIComponent(r.key || "");
    case "contact": return "#c=" + encodeURIComponent(r.key || "");
    default: return "";
  }
}

function smRouteOfScreen() {
  switch (S.screen) {
    case "auth": return "";
    case "verify": return "#verify";
    case "register": return "#register";
    case "list": return "#list";
    case "requests": return "#requests";
    case "profile": return "#profile";
    case "detail": return S.targetUid ? "#d=" + encodeURIComponent(S.targetUid) : "#list";
    case "sampleDetail": return S.sampleUid ? "#s=" + encodeURIComponent(S.sampleUid) : "";
    case "poolDetail": return S.poolUid ? "#p=" + encodeURIComponent(S.poolUid) : "#list";
    case "contact": return S.requestId ? "#c=" + encodeURIComponent(S.requestId) : "#requests";
    default: return null;
  }
}

function smReplaceNext() { smForceReplace = true; }

function smSyncHistory() {
  const route = smRouteOfScreen();
  if (route === null) return; // 로딩 화면 등은 기록하지 않는다
  const currentHash = location.hash || "";
  if (smSuppressPush) {
    // popstate·최초 딥링크 복원 중: 현재 항목의 주소만 실제 화면에 맞춘다
    if (smStack.length <= smPos || smPos < 0) {
      smStack = [route]; smPos = 0;
    } else {
      smStack[smPos] = route;
      smStack.length = smPos + 1;
    }
    if (currentHash !== route) {
      try { history.replaceState({ ...(history.state || {}), smIdx: smPos, smRoute: route }, "", BASE_PATH + route); } catch (_) { /* ignore */ }
    }
    return;
  }
  // 최초 화면: 지금 보고 있는 화면으로 히스토리 항목을 정리
  if (smPos < 0) {
    smForceReplace = false;
    let initRoute = route;
    if (smBootRoute && !smBootApplied) {
      const bootStr = smRouteStringOf(smBootRoute);
      if (bootStr !== route) initRoute = bootStr;
    }
    smStack = [initRoute]; smPos = 0;
    try { history.replaceState({ ...(history.state || {}), smIdx: 0, smRoute: initRoute }, "", BASE_PATH + initRoute); } catch (_) { /* ignore */ }
    if (smBootRoute && !smBootApplied) {
      smBootApplied = true;
      const boot = smBootRoute; smBootRoute = null;
      if (smRouteStringOf(boot) !== route) setTimeout(() => { smRenderBoot(boot); }, 0);
    }
    return;
  }
  if (smForceReplace) {
    smForceReplace = false;
    smStack[smPos] = route;
    smStack.length = smPos + 1;
    try { history.replaceState({ ...(history.state || {}), smIdx: smPos, smRoute: route }, "", BASE_PATH + route); } catch (_) { /* ignore */ }
    return;
  }
  if (smStack[smPos] === route) {
    // 같은 화면을 다시 그린 경우: 기록은 그대로 두고 주소만 맞춘다
    if (currentHash !== route) {
      try { history.replaceState({ ...(history.state || {}), smIdx: smPos, smRoute: route }, "", BASE_PATH + route); } catch (_) { /* ignore */ }
    }
    return;
  }
  smStack = smStack.slice(0, smPos + 1);
  smStack.push(route);
  smPos = smStack.length - 1;
  try { history.pushState({ smIdx: smPos, smRoute: route }, "", BASE_PATH + route); }
  catch (_) { try { location.hash = route; } catch (__) { /* ignore */ } }
}

function smDefaultScreen() {
  if (!S.user) { renderAuth(); return; }
  if (!isMemberVerified(S.user)) { renderVerify(); return; }
  if (S.myProfile) { renderList(); return; }
  renderRegister();
}

async function smRenderForRoute(r) {
  const member = !!(S.user && isMemberVerified(S.user) && S.myProfile);
  if (!r) { smDefaultScreen(); return; }
  switch (r.screen) {
    case "auth": renderAuth(); return;
    case "verify": if (S.user) renderVerify(); else renderAuth(); return;
    case "sampleDetail": renderSampleDetail(r.key); return;
    case "register": if (S.user && isMemberVerified(S.user)) renderRegister(); else smDefaultScreen(); return;
    case "list": if (member) await renderList(); else smDefaultScreen(); return;
    case "requests": if (member) await renderRequests(); else smDefaultScreen(); return;
    case "profile": if (member) renderProfile(); else smDefaultScreen(); return;
    case "detail": if (member && r.key) await renderDetail(r.key); else smDefaultScreen(); return;
    case "poolDetail": if (member && r.key) renderPoolDetail(r.key); else smDefaultScreen(); return;
    case "contact": if (member && r.key) await renderContact(r.key); else smDefaultScreen(); return;
    default: smDefaultScreen();
  }
}

async function smRenderBoot(r) {
  smSuppressPush = true;
  try { await smRenderForRoute(r); }
  catch (e) { console.warn("boot route failed:", e); try { smDefaultScreen(); } catch (_) { /* ignore */ } }
  finally { smSuppressPush = false; }
}

async function smHandlePopState() {
  const st = history.state;
  const routeStr = st && typeof st.smRoute === "string" ? st.smRoute : (location.hash || "");
  if (st && typeof st.smIdx === "number") smPos = st.smIdx;
  smSuppressPush = true;
  try {
    await smRenderForRoute(smParseRoute(routeStr));
  } catch (e) {
    console.warn("popstate render failed:", e);
    try { smDefaultScreen(); } catch (_) { /* ignore */ }
  } finally {
    smSuppressPush = false;
  }
}

function smOnHashChange() {
  const st = history.state;
  if (st && typeof st.smRoute === "string" && st.smRoute === (location.hash || "")) return; // popstate에서 처리
  smHandlePopState();
}

function smTabRoute(tab) {
  if (tab === "list") return "#list";
  if (tab === "requests") return "#requests";
  if (tab === "profile") return "#profile";
  return "";
}
function goTabBack(tab) {
  const prev = smPos > 0 ? smStack[smPos - 1] : null;
  if (prev !== null && prev === smTabRoute(tab)) { history.back(); return; }
  goTab(tab);
}

window.addEventListener("popstate", smHandlePopState);
window.addEventListener("hashchange", smOnHashChange);

/* ------------------------------------------------------------
 * 유틸
 * ------------------------------------------------------------ */
const screenEl = document.getElementById("screen");
const modalRoot = document.getElementById("modal-root");
const toastRoot = document.getElementById("toast-root");

function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function toMs(ts) {
  try {
    if (ts == null) return null;
    if (typeof ts.toMillis === "function") return ts.toMillis();
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    if (ts instanceof Date) return ts.getTime();
    if (typeof ts === "object" && typeof ts.seconds === "number") return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6);
    if (typeof ts === "number") return ts;
    if (typeof ts === "string") { const n = Date.parse(ts); return Number.isFinite(n) ? n : null; }
  } catch (_) { /* ignore */ }
  return null;
}
function kstParts(ms) {
  const d = new Date(ms + 9 * 3600 * 1000);
  const p = n => String(n).padStart(2, "0");
  return {
    y: d.getUTCFullYear(), mo: p(d.getUTCMonth() + 1), d: p(d.getUTCDate()),
    h: p(d.getUTCHours()), mi: p(d.getUTCMinutes())
  };
}
function fmtKst(ts, withTime = true) {
  const ms = toMs(ts);
  if (ms == null) return "";
  const k = kstParts(ms);
  return withTime ? `${k.y}-${k.mo}-${k.d} ${k.h}:${k.mi}` : `${k.y}.${k.mo}.${k.d}`;
}
function relTime(ts) {
  const ms = toMs(ts);
  if (ms == null) return "";
  const diff = Date.now() - ms;
  if (diff < 60 * 1000) return "방금 전";
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)}분 전`;
  if (diff < 24 * 3600 * 1000) return `${Math.floor(diff / 3600000)}시간 전`;
  if (diff < 48 * 3600 * 1000) return "어제";
  return `${Math.floor(diff / 86400000)}일 전`;
}
function kstDayKey(ms) {
  const k = kstParts(ms);
  return `${k.y}-${k.mo}-${k.d}`;
}
function calcAge(birthDateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr || "")) return -1;
  const [y, m, d] = birthDateStr.split("-").map(Number);
  const test = new Date(Date.UTC(y, m - 1, d));
  if (test.getUTCFullYear() !== y || test.getUTCMonth() !== m - 1 || test.getUTCDate() !== d) return -1;
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const ty = now.getUTCFullYear(), tm = now.getUTCMonth() + 1, td = now.getUTCDate();
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age--;
  return age;
}
function ageBandFromBirthDate(birthDateStr) {
  const age = calcAge(birthDateStr);
  if (age < 0) return "";
  if (age < 19) return "";
  if (age === 19) return "10대 후반";
  if (age <= 24) return "20대 초반";
  if (age <= 29) return "20대 후반";
  if (age <= 34) return "30대 초반";
  if (age <= 39) return "30대 후반";
  if (age <= 44) return "40대 초반";
  if (age <= 49) return "40대 후반";
  if (age <= 54) return "50대 초반";
  if (age <= 59) return "50대 후반";
  return "60대 이상";
}
function regionShort(sido) {
  const hit = SIDO_LIST.find(s => s[0] === sido);
  return hit ? hit[1] : (sido || "");
}
function regionText(region) {
  if (!region || !region.district) return "";
  return `${regionShort(region.sido)} ${region.district}`;
}
function profileMetaLine(p) {
  if (!p) return "";
  const parts = [];
  if (p.gender) parts.push(p.gender === "male" ? "남성" : "여성");
  if (p.zodiac) parts.push(p.zodiac);
  if (p.ageBand) parts.push(p.ageBand);
  if (p.region && p.region.district) parts.push(regionText(p.region));
  if (p.jobField) parts.push(p.jobField);
  return parts.join(" · ");
}
/* 외모 이상형 찾기 결과에서 넘어온 입력값(sessionStorage) — URL 에 민감정보를 남기지 않는다 */
function readMatchingPrefill() {
  try {
    const raw = sessionStorage.getItem(PREFILL_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    if (data.ts && Date.now() - Number(data.ts) > PREFILL_TTL_MS) {
      sessionStorage.removeItem(PREFILL_KEY);
      return null;
    }
    const out = {};
    const pg = normGender(data.gender);
    if (pg) out.gender = pg;
    if (/^\d{4}-\d{2}-\d{2}$/.test(data.dob || "")) {
      if (calcAge(data.dob) < 19) {
        sessionStorage.removeItem(PREFILL_KEY);
        return null;
      }
      out.dob = data.dob;
    }
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time || "")) out.time = data.time;
    if (!out.gender && !out.dob && !out.time) {
      sessionStorage.removeItem(PREFILL_KEY);
      return null;
    }
    return out;
  } catch (e) {
    return null;
  }
}
function clearMatchingPrefill() {
  S.prefill = null;
  try { sessionStorage.removeItem(PREFILL_KEY); } catch (e) { /* ignore */ }
}
function parseTagInput(str, max) {
  const seen = new Set();
  const out = [];
  String(str || "").split(",").forEach(raw => {
    const t = raw.replace(/^#/, "").trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    out.push(t);
  });
  return out.slice(0, max);
}
function showToast(msg, ms = 2600) {
  if (!toastRoot) return;
  const el = document.createElement("div");
  el.className = "toast-item";
  el.textContent = msg;
  toastRoot.appendChild(el);
  setTimeout(() => { el.remove(); }, ms);
}
function loadingHtml(text) {
  return `<div class="loading-box"><div class="spinner"></div>${esc(text || "불러오는 중이에요…")}</div>`;
}
function openModal(html) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
}
function closeModal() { modalRoot.innerHTML = ""; }
function setFormError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

/* ------------------------------------------------------------
 * 상단바·하단 탭 동기화
 * ------------------------------------------------------------ */
function otherUidOfRequest(r) {
  const me = S.user?.uid;
  return r.fromUid === me ? r.toUid : r.fromUid;
}
function pendingReceived() {
  return S.requests.filter(r => r.toUid === S.user?.uid && r.status === "pending" && !S.blocks.has(otherUidOfRequest(r)));
}
function pendingSent() {
  return S.requests.filter(r => r.fromUid === S.user?.uid && r.status === "pending" && !S.blocks.has(otherUidOfRequest(r)));
}
function acceptedRequests() {
  return S.requests.filter(r => r.status === "accepted" && !S.blocks.has(otherUidOfRequest(r)));
}
function syncChrome() {
  const right = document.getElementById("topbar-right");
  if (right) {
    if (S.user) {
      const who = S.user.email || "";
      right.innerHTML = `<span class="who">${esc(who)}</span><button type="button" class="link-btn" data-action="logout">로그아웃</button>`;
    } else {
      right.innerHTML = `<a class="link-btn" href="/">홈으로</a>`;
    }
  }
  const tabbar = document.getElementById("tabbar");
  const showTabs = !!(S.user && isMemberVerified(S.user) && S.myProfile && ["list", "detail", "requests", "contact", "profile", "sampleDetail", "poolDetail"].includes(S.screen));
  if (tabbar) tabbar.classList.toggle("hidden", !showTabs);
  const active = (S.screen === "detail" || S.screen === "sampleDetail" || S.screen === "poolDetail") ? "list" : (S.screen === "contact" ? "requests" : S.screen);
  ["list", "requests", "profile"].forEach(t => {
    const b = document.getElementById("tab-" + t);
    if (b) b.classList.toggle("on", active === t);
  });
  const badge = document.getElementById("tab-requests-badge");
  if (badge) {
    const n = pendingReceived().length + pendingSent().length;
    badge.textContent = n > 9 ? "9+" : String(n);
    badge.classList.toggle("hidden", !S.user || n === 0);
  }
  // 하단 5탭 '매칭' 알림 배지(웹 홈 5탭·앱 네이티브 5탭 공통) — 내가 받은 대기 중 요청 수를 그대로 알린다
  try {
    if (typeof window.__sajuMatchBadgeNotify === "function") {
      if (!S.user) window.__sajuMatchBadgeNotify(0);
      else if (isMemberVerified(S.user) && S.myProfile) window.__sajuMatchBadgeNotify(pendingReceived().length);
    }
  } catch (_) { /* ignore */ }
  smSyncHistory();
  syncListAutoRefresh();
}

/* ------------------------------------------------------------
 * Firebase 데이터 로드
 * ------------------------------------------------------------ */
async function loadMyData() {
  const uid = S.user.uid;
  const [profSnap, privSnap, detSnap, conSnap, credSnap, viewsSnap, blocksSnap, reqSnap, ledgerSnap] = await Promise.all([
    getDoc(doc(db, "match_profiles", uid)),
    getDoc(doc(db, "match_private", uid)),
    getDoc(doc(db, "match_details", uid)),
    getDoc(doc(db, "match_consents", uid)),
    getDoc(doc(db, "match_credits", uid)),
    getDocs(query(collection(db, "match_views"), where("viewer", "==", uid))),
    getDocs(query(collection(db, "match_blocks"), where("blocker", "==", uid))),
    getDocs(query(collection(db, "match_requests"), where("members", "array-contains", uid))),
    getDocs(query(collection(db, "match_credit_ledger"), where("uid", "==", uid)))
  ]);
  S.myProfile = profSnap.exists() ? { id: profSnap.id, ...profSnap.data() } : null;
  S.myPrivate = privSnap.exists() ? { id: privSnap.id, ...privSnap.data() } : null;
  S.myDetails = detSnap.exists() ? { id: detSnap.id, ...detSnap.data() } : null;
  S.myConsents = conSnap.exists() ? { id: conSnap.id, ...conSnap.data() } : null;
  S.myCredit = credSnap.exists() ? { id: credSnap.id, ...credSnap.data() } : null;
  S.views = {};
  viewsSnap.forEach(d => { const v = d.data(); S.views[v.target] = { id: d.id, ...v }; });
  S.blocks = new Set();
  blocksSnap.forEach(d => S.blocks.add(d.data().blocked));
  S.requests = [];
  reqSnap.forEach(d => S.requests.push({ id: d.id, ...d.data() }));
  S.ledger = [];
  ledgerSnap.forEach(d => S.ledger.push({ id: d.id, ...d.data() }));
  S.ledger.sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0));

  // 프로필이 있는데 무료 열람권이 아직 없다면(가입 지급 누락) 한 번 지급 시도
  if (S.myProfile && !S.myCredit) {
    try { await grantSignupCredit(); await reloadCreditOnly(); } catch (e) { console.warn("signup credit grant skipped:", e?.code || e); }
  }
}

async function reloadCreditOnly() {
  const uid = S.user.uid;
  const cred = await getDoc(doc(db, "match_credits", uid));
  S.myCredit = cred.exists() ? { id: cred.id, ...cred.data() } : null;
  const led = await getDocs(query(collection(db, "match_credit_ledger"), where("uid", "==", uid)));
  S.ledger = [];
  led.forEach(d => S.ledger.push({ id: d.id, ...d.data() }));
  S.ledger.sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0));
}

function addSignupCreditToBatch(batch, uid) {
  batch.set(doc(db, "match_credits", uid), {
    uid, balance: 1, lifetimeGranted: 1, lifetimeUsed: 0, freeGrantUsed: true, updatedAt: serverTimestamp()
  });
  batch.set(doc(db, "match_credit_ledger", `${uid}_signup`), {
    uid, type: "signup_grant", amount: 1, balanceAfter: 1, reason: "가입 무료 1장", relatedId: null, createdAt: serverTimestamp()
  });
}

async function grantSignupCredit() {
  const uid = S.user.uid;
  const batch = writeBatch(db);
  addSignupCreditToBatch(batch, uid);
  await batch.commit();
}

async function fetchProfileFresh(uid) {
  try {
    const snap = await getDoc(doc(db, "match_profiles", uid));
    if (snap.exists()) {
      const p = { id: snap.id, ...snap.data() };
      S.profiles[uid] = p;
      return p;
    }
  } catch (e) {
    console.warn("profile fetch failed:", uid, e?.code || e);
  }
  return null;
}
async function ensureProfile(uid) {
  if (S.profiles[uid]) return S.profiles[uid];
  return fetchProfileFresh(uid);
}
function viewIsValid(uid) {
  const v = S.views[uid];
  if (!v) return false;
  const until = toMs(v.reViewUntil);
  return until != null && until > Date.now();
}
function requestBetween(uid) {
  const me = S.user?.uid;
  if (!me) return null;
  const list = S.requests.filter(r => (r.fromUid === me && r.toUid === uid) || (r.fromUid === uid && r.toUid === me));
  list.sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0));
  return list[0] || null;
}
function countTodaySent() {
  const me = S.user?.uid;
  const today = kstDayKey(Date.now());
  return S.requests.filter(r => r.fromUid === me && kstDayKey(toMs(r.createdAt) || 0) === today).length;
}
function requestEligibility(uid) {
  const me = S.user?.uid;
  if (!S.myProfile || S.myProfile.visibility !== "public") return { ok: false, reason: "내 프로필이 비공개 상태예요. 공개로 전환해야 요청을 보낼 수 있어요." };
  if (S.blocks.has(uid)) return { ok: false, reason: "차단한 상대에게는 요청을 보낼 수 없어요." };
  const reqs = S.requests.filter(r => (r.fromUid === me && r.toUid === uid) || (r.fromUid === uid && r.toUid === me));
  const pending = reqs.find(r => r.status === "pending");
  if (pending) {
    return { ok: false, reason: pending.fromUid === me ? "이미 요청을 보냈어요. 상대의 답을 기다리는 중이에요." : "이미 이 분이 나에게 요청을 보냈어요. 요청 탭에서 수락해 보세요." };
  }
  const accepted = reqs.find(r => r.status === "accepted");
  if (accepted) return { ok: false, reason: "이미 수락된 인연이에요. 연락처 교환 화면에서 확인해 주세요." };
  const declined = reqs.filter(r => r.status === "declined" && r.fromUid === me)
    .sort((a, b) => (toMs(b.respondedAt) || 0) - (toMs(a.respondedAt) || 0))[0];
  if (declined && (Date.now() - (toMs(declined.respondedAt) || 0)) < REJECT_COOLDOWN_MS) {
    return { ok: false, reason: "거절한 상대에게는 30일 동안 다시 요청할 수 없어요." };
  }
  if (countTodaySent() >= DAILY_REQUEST_LIMIT) {
    return { ok: false, reason: `오늘 보낼 수 있는 요청(${DAILY_REQUEST_LIMIT}명)을 모두 썼어요. 내일 다시 보낼 수 있어요.` };
  }
  if (pendingSent().length >= PENDING_REQUEST_LIMIT) {
    return { ok: false, reason: `대기 중인 요청이 ${PENDING_REQUEST_LIMIT}건을 넘었어요. 답을 받은 뒤 다시 보내 주세요.` };
  }
  return { ok: true, reason: "" };
}
function containsContactInfo(text) {
  const t = String(text || "");
  if (/(?:0\d{1,2}[-.\s]?)\d{3,4}[-.\s]?\d{4}/.test(t)) return "전화번호";
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(t)) return "이메일";
  if (/(https?:\/\/|www\.)\S+/i.test(t)) return "링크";
  if (/(카톡|카카오톡?\s?(id|아이디)|인스타(그램)?\s?(id|아이디)|텔레그램|위챗|오픈\s?채팅)/i.test(t)) return "SNS ID";
  if (/(^|\s)@[A-Za-z0-9_.]{3,}/.test(t)) return "SNS ID";
  return null;
}

/* ------------------------------------------------------------
 * 궁합·리포트 문장 생성
 * ------------------------------------------------------------ */
function headerScoreLabel(overall) {
  if (overall >= 85) return "잘 맞는 인연이에요";
  if (overall >= 75) return "서로에게 좋은 자극이 돼요";
  if (overall >= 65) return "노력하면 깊어지는 인연이에요";
  return "조금 다른 결이지만 배울 점이 있어요";
}
function elJosa(el, withBatchim, withoutBatchim) {
  return (el === "목" || el === "금") ? withBatchim : withoutBatchim;
}
function elementLineText(my, other) {
  if (!my || !other) return "";
  const el = other.primaryElement;
  const dS = other.dS;
  const han = ELEMENT_HAN[el] || el;
  if (el === my.lackingElement) return `일간 ${dS}·${el} — 내게 부족한 ${el}(${han})${elJosa(el, "을", "를")} 채워 줘요`;
  const syn = (E_SYNERGY[my.primaryElement] && E_SYNERGY[my.primaryElement][el]) || 50;
  if (syn >= 85) return `일간 ${dS}·${el} — 나에게 힘이 되는 ${el}(${han}) 기운이에요`;
  if (syn <= 50) return `일간 ${dS}·${el} — 조금 다른 결이라 서로 배울 점이 있어요`;
  if (el === my.primaryElement) return `일간 ${dS}·${el} — 같은 ${el}(${han})끼리 통하는 편이에요`;
  return `일간 ${dS}·${el} — 무난하게 균형을 맞춰 가는 결이에요`;
}
/* ------------------------------------------------------------
 * 성격·재물·은밀한 궁합 사주 해석 (상세 리포트 전용)
 *  - 두 사람의 일간·일지·오행 분포·부족 오행을 실제 계산값으로 사용해 문장을 동적으로 만든다.
 * ------------------------------------------------------------ */
function stemLabel(s) {
  const a = STEM_ATTR[s];
  return a ? `${s}(${a.yy}${a.el})` : esc(s || "");
}
function branchLabel(b) {
  const a = BRANCH_ATTR[b];
  return a ? `${b}(${a.el})` : esc(b || "");
}
function tenGodElementFor(dmEl, god) {
  for (const e of ELEMENTS) { if (getTenGod(dmEl, e) === god) return e; }
  return null;
}
function personalityScoreLabel(n) {
  if (n >= 85) return "쉽게 통하는 성격 궁합이에요";
  if (n >= 70) return "잘 맞춰 가는 성격 궁합이에요";
  if (n >= 55) return "노력으로 가까워지는 성격 궁합이에요";
  return "다른 결을 이해해 가는 성격 궁합이에요";
}
function wealthScoreLabel(n) {
  if (n >= 85) return "재물 시너지가 큰 구조예요";
  if (n >= 75) return "함께 굴리면 살아나는 재물이에요";
  if (n >= 65) return "무난하게 맞춰 가는 재물이에요";
  return "꾸준히 관리하면 좋아지는 재물이에요";
}
function sexualScoreLabel(n) {
  if (n >= 90) return "육합급 최고의 끌림이에요";
  if (n >= 80) return "에너지 호흡이 잘 맞는 끌림이에요";
  if (n >= 65) return "천천히 깊어지는 친밀감이에요";
  return "조율이 필요한 팽팽한 긴장이에요";
}
function wealthFlowStyle(s) {
  const dm = s.primaryElement || "토";
  const c = s.elementCounts || {};
  const wEl = tenGodElementFor(dm, "재성"), fEl = tenGodElementFor(dm, "식상");
  const w = Number(c[wEl] || 0), f = Number(c[fEl] || 0);
  const tg = s.dominantTenGod || "비겁";
  if (w + f >= 4) return { key: "spend", label: "벌고 쓰는 활동형" };
  if (w + f >= 3 || ["식상", "재성"].includes(tg)) return { key: "active", label: "벌어서 굴리는 추진형" };
  if (["인성", "관성"].includes(tg)) return { key: "save", label: "모으고 지키는 축적형" };
  return { key: "balance", label: "들어온 만큼 균형 있게 쓰는 안정형" };
}

function buildPersonalityInsight(my, other, compat) {
  const s1 = my.dS || "", s2 = other.dS || "";
  const el1 = my.primaryElement || (STEM_ATTR[s1] && STEM_ATTR[s1].el) || "토";
  const el2 = other.primaryElement || (STEM_ATTR[s2] && STEM_ATTR[s2].el) || "토";
  const a1 = STEM_ATTR[s1] || { yy: "양", el: el1 };
  const a2 = STEM_ATTR[s2] || { yy: "양", el: el2 };
  const h1 = ELEMENT_HAN[el1], h2 = ELEMENT_HAN[el2];
  const L1 = stemLabel(s1), L2 = stemLabel(s2);
  let title = "", basis = "", body = "";

  if (CHEONGAN_HAP[s1] === s2) {
    const hapEl = CHEONGAN_HAP_EL[`${s1}${s2}`] || CHEONGAN_HAP_EL[`${s2}${s1}`] || "";
    const hh = ELEMENT_HAN[hapEl] || "";
    title = "천간합 — 서로에게 없는 결을 끌어당겨 채워 줘요";
    basis = `일간 ${L1} ↔ ${L2} · 천간합 ${s1}${s2}合${hh}`;
    const yyPart = a1.yy !== a2.yy
      ? `<b>${a1.yy}간과 ${a2.yy}간</b>이 짝을 이룬 음양 균형도 좋아요 — 한쪽이 앞서 나가도 다른 쪽이 부드럽게 받쳐 줘요.`
      : `두 사람 모두 ${a1.yy}간이라 기세는 비슷하지만, 합이 이를 눌러 주어 주도권 다툼이 크게 번지지 않아요.`;
    body = `일간 ${L1}${elJosa(el1, "과", "와")} ${L2}${elJosa(el2, "은", "는")} 천간합(<b>${s1}${s2}合${hh}</b>)을 이루는 짝이에요. 원래 <b>${el1}(${h1})</b>과 <b>${el2}(${h2})</b>라는 서로 다른 기운인데, 합으로 묶이면서 <b>${hapEl}(${hh}) 기운</b>으로 수렴하는 구조예요. 그래서 상대에게 없는 결을 내가 자연스럽게 채워 주고, 말이 잘 통하며 함께 있을 때 서로의 성격 장점이 살아나요. 다만 합에도 마땅한 합과 그렇지 않은 합이 있어(합유의불의), 묶인 만큼 서로의 속도와 경계는 확인하는 게 좋아요. ${yyPart}`;
  } else if (el1 === el2) {
    if (a1.yy !== a2.yy) {
      title = "비화 — 같은 오행의 음양 배합, 편하게 통하는 성격";
      basis = `일간 ${L1} ↔ ${L2} · 비화(같은 ${el1}) · ${a1.yy}간·${a2.yy}간`;
      body = `일간 ${L1}${elJosa(el1, "과", "와")} ${L2}${elJosa(el2, "은", "는")} 같은 <b>${el1}(${h1})</b> 기운을 나눠 쓰는 비화 관계예요. 같은 오행이라 생각의 결과 취향이 닮아 대화의 리듬이 잘 맞아요. <b>${a1.yy}간과 ${a2.yy}간</b>이 서로 다른 음양으로 짝을 이뤄, 한쪽은 밀고 한쪽은 받쳐 주는 균형이 자연스럽게 잡혀요. 서로를 경쟁자보다 동지처럼 느끼기 쉬운 성격 궁합이에요.`;
    } else {
      title = "비화 — 같은 오행 같은 음양, 통하지만 주도권은 번갈아";
      basis = `일간 ${L1} ↔ ${L2} · 비화(같은 ${el1}) · 둘 다 ${a1.yy}간`;
      body = `일간 ${L1}${elJosa(el1, "과", "와")} ${L2} 모두 <b>${a1.yy}${el1}</b>이라 기세가 서로 비슷해요. 취향과 생각의 속도가 닮아 처음부터 편하게 통하는 편이에요. 다만 둘 다 ${a1.yy}간이라 자기 뜻을 꺾지 않으려는 힘이 비슷해서, 의견이 갈리면 한 번은 내가 양보하고 한 번은 상대에게 맡기는 번갈아 리듬이 중요해요.`;
    }
  } else if (GEN_NEXT[el1] === el2) {
    title = "상생 — 내가 상대를 키워 주는 방향, 내가 먼저 열면 잘 통해요";
    basis = `일간 ${L1} ↔ ${L2} · 상생 ${el1}生${el2}`;
    body = `내 일간 ${L1}${elJosa(el1, "이", "가")} 상대 일간 ${L2}${elJosa(el2, "을", "를")} 생(生)하는 <b>${el1}(${h1}) → ${el2}(${h2}) 상생 구조</b>예요. 내 기운이 상대를 키워 주는 방향이라, 대화에서도 내 말과 표현이 상대의 생각을 풀어 주는 역할을 해요. 내가 먼저 분위기를 띄우고 마음을 열면 상대가 편하게 반응해요. 다만 내가 주는 쪽에만 머물지 말고, 상대가 어떤 방식으로 나를 채워 주는지도 살펴 주세요.`;
  } else if (GEN_NEXT[el2] === el1) {
    title = "상생 — 상대가 나를 키워 주는 방향, 편하게 기댈 수 있는 결";
    basis = `일간 ${L1} ↔ ${L2} · 상생 ${el2}生${el1}`;
    body = `상대 일간 ${L2}${elJosa(el2, "이", "가")} 내 일간 ${L1}${elJosa(el1, "을", "를")} 생(生)하는 <b>${el2}(${h2}) → ${el1}(${h1}) 상생 구조</b>예요. 상대의 기운이 내게 힘을 보태 주는 방향이라, 상대와 이야기하면 생각이 정리되고 마음이 안정되는 편이에요. 상대는 나를 챙기려는 마음이 커서, 그 고마움을 표현해 주면 성격 궁합이 더 깊어져요.`;
  } else if (CTRL_NEXT[el1] === el2) {
    title = "상극 조화 — 내가 상대를 다스리는 방향, 기준이 서로를 다듬어요";
    basis = `일간 ${L1} ↔ ${L2} · 상극 ${el1}剋${el2}`;
    body = `내 일간 ${L1}${elJosa(el1, "이", "가")} 상대 일간 ${L2}${elJosa(el2, "을", "를")} 극(剋)하는 <b>${el1}(${h1}) → ${el2}(${h2}) 상극 구조</b>예요. 내 기준과 추진력이 상대의 결을 다듬어 주는 방향이에요. 다만 상극은 조율 없이 두면 부담으로 느껴질 수 있어서, 내가 주도하되 상대의 속도를 존중하고 결정은 함께 확인하는 습관이 중요해요. 그렇게만 하면 서로 부족한 점을 단단하게 보완하는 관계가 돼요.`;
  } else if (CTRL_NEXT[el2] === el1) {
    title = "상극 조화 — 상대가 나를 다스리는 방향, 자극이되 배울 점이 많아요";
    basis = `일간 ${L1} ↔ ${L2} · 상극 ${el2}剋${el1}`;
    body = `상대 일간 ${L2}${elJosa(el2, "이", "가")} 내 일간 ${L1}${elJosa(el1, "을", "를")} 극(剋)하는 <b>${el2}(${h2}) → ${el1}(${h1}) 상극 구조</b>예요. 상대의 단단한 기준과 추진력이 내게는 부담이나 자극으로 먼저 다가올 수 있어요. 다만 이 방향은 내게 없는 결을 배우게 하는 힘이 있어요. 고집이 올라오는 순간에는 한 발 물러서 상대의 방식을 하나 배운다는 마음으로 다가가면, 다른 어떤 관계보다 성장하는 사이가 돼요.`;
  } else {
    title = "서로 다른 결 — 알고 보면 배울 점이 많은 성격";
    basis = `일간 ${L1} ↔ ${L2}`;
    body = `일간 ${L1}${elJosa(el1, "과", "와")} ${L2}의 오행 관계는 무난한 균형을 이루는 편이에요. 서로 다른 결을 가진 만큼 상대에게서 내게 없는 방식을 배워 갈 수 있어요.`;
  }
  if (CHEONGAN_CHUNG[s1] === s2) {
    body += ` 참고로 두 일간은 천간충(${s1}${s2}沖)이기도 해서, 말의 온도가 달라 오해가 생기면 그 자리에서 확인하는 편이 좋아요.`;
  }
  const t1 = my.dominantTenGod || "비겁", t2 = other.dominantTenGod || "비겁";
  const tgLine = t1 === t2
    ? `두 사람 모두 <b>${t1}(${TEN_GOD_SHORT[t1] || ""})</b>이 강한 편이라 생각의 방향이 비슷하지만, 같은 방식으로 부딪힐 때는 한 명이 먼저 반응 방식을 바꿔 보는 게 좋아요.`
    : `상대는 <b>${t2}(${TEN_GOD_SHORT[t2] || ""})</b>이 강하고 나는 <b>${t1}(${TEN_GOD_SHORT[t1] || ""})</b>이 강해요 — 서로에게 없는 역할을 맡아 주는 구조라, 상대의 강점을 인정할수록 소통이 편해져요.`;
  const scoreLine = `성격 궁합은 <b>${compat.personality}%</b>로, ${personalityScoreLabel(compat.personality)}.`;
  return { key: "personality", label: "성격 궁합", score: compat.personality, title, basis, body: `${body} ${tgLine} ${scoreLine}` };
}

function buildWealthInsight(my, other, compat) {
  const el1 = my.primaryElement || "토", el2 = other.primaryElement || "토";
  const h1 = ELEMENT_HAN[el1], h2 = ELEMENT_HAN[el2];
  const c1 = my.elementCounts || {}, c2 = other.elementCounts || {};
  const wEl1 = tenGodElementFor(el1, "재성"), fEl1 = tenGodElementFor(el1, "식상");
  const wEl2 = tenGodElementFor(el2, "재성"), fEl2 = tenGodElementFor(el2, "식상");
  const wN1 = Number(c1[wEl1] || 0), fN1 = Number(c1[fEl1] || 0);
  const wN2 = Number(c2[wEl2] || 0), fN2 = Number(c2[fEl2] || 0);
  const lack1 = my.lackingElement || "화", lack2 = other.lackingElement || "목";
  const lack1In2 = Number(c2[lack1] || 0), lack2In1 = Number(c1[lack2] || 0);
  const s1 = my.dS || "", s2 = other.dS || "";
  const L1 = stemLabel(s1), L2 = stemLabel(s2);
  const hW1 = ELEMENT_HAN[wEl1] || wEl1, hW2 = ELEMENT_HAN[wEl2] || wEl2;
  const hF1 = ELEMENT_HAN[fEl1] || fEl1, hF2 = ELEMENT_HAN[fEl2] || fEl2;
  const hL1 = ELEMENT_HAN[lack1] || lack1, hL2 = ELEMENT_HAN[lack2] || lack2;

  let title = "", body = "";
  if (el1 === el2) {
    title = `두 일간이 같은 ${el1} — 재성 오행(${wEl1})을 함께 봐요`;
    body = `두 사람의 일간이 같은 <b>${el1}(${h1})</b>이라 재성 오행이 둘 다 <b>${wEl1}(${hW1})</b>로 겹쳐요. 돈을 버는 방식과 쓰는 기준이 비슷해 서로 설명이 필요 없어요. 다만 좋아하는 지출처도 비슷해 함께 쓰면 새는 돈이 커질 수 있으니, 공동 지출 한도나 저축 비율을 정해 두면 좋아요.`;
  } else if (CTRL_NEXT[el1] === el2) {
    title = "상대 일간이 내 재성(財星) — 함께할수록 재물 감각이 살아나요";
    body = `재성(財星)은 내가 극해서 다스리는, 곧 내 손으로 관리하는 재물의 기운이에요. 상대 일간 ${L2}${elJosa(el2, "이", "가")} 바로 내 <b>${el1}(${h1})</b>${elJosa(el1, "이", "가")} 극하는 <b>${el2}(${h2})</b>라, 내게 재성 기운이 사람으로 들어온 구조예요. 함께 살림을 꾸리거나 돈 이야기를 나누면 내 현실 감각이 살아나고, 수입을 키운다는 동기가 생겨요.`;
  } else if (CTRL_NEXT[el2] === el1) {
    title = "내 일간이 상대의 재성(財星) — 내가 상대의 재물 흐름을 밀어 줘요";
    body = `상대에게 <b>${el1}(${h1})</b>은 재성, 곧 상대가 관리하고 키우는 재물의 기운이에요. 내 일간 ${L1}${elJosa(el1, "이", "가")} 그 자리에 있어서, 상대는 나와 함께할 때 돈을 벌고 굴리는 현실 감각이 살아나요. 내가 아이디어와 추진력을 내고 상대가 살림을 챙기는 식의 역할 분담이 잘 맞아요.`;
  } else if (GEN_NEXT[el1] === el2) {
    title = "상대 일간이 내 식상(食傷) — 내 아이디어가 상대를 통해 재물로 이어져요";
    body = `식상(食傷)은 내가 만들고 표현해 내는 기운이고, 재성은 그 결과가 돈으로 바뀌는 자리예요. 상대 일간 ${L2}${elJosa(el2, "이", "가")} 내 식상에 해당해, 내가 낸 아이디어나 표현이 상대에게 닿으면서 구체적인 수입의 기회로 번지기 쉬워요. 상대는 그것을 현실로 옮기는 역할을 잘해요.`;
  } else if (GEN_NEXT[el2] === el1) {
    title = "상대가 꺼낸 재물 아이디어를 내가 현실로 만들어요";
    body = `상대에게 <b>${el1}(${h1})</b>은 식상(표현·아이디어), 내게는 인성(수용·사색)에 해당하는 자리예요. 상대가 먼저 아이디어를 꺼내면 내가 그것을 검토하고 현실적인 틀로 다듬어요. 배움과 표현이 오가는 구조라, 함께 공부하거나 작은 사업을 도모할 때 재물 흐름이 자연스럽게 이어져요.`;
  } else {
    title = "서로 다른 오행이 만드는 재물 흐름 — 역할을 나누면 좋아요";
    body = `두 사람의 일간 오행이 서로 다른 결을 이루며 재물을 바라보는 관점도 조금씩 달라요. 한쪽은 버는 힘, 다른 쪽은 지키는 힘을 맡으면 재물 흐름이 안정돼요.`;
  }

  const statLine = `원국을 보면 내 재성은 <b>${wEl1}(${hW1}) ${wN1}개</b>·식상은 <b>${fEl1}(${hF1}) ${fN1}개</b>이고, 상대는 재성 <b>${wEl2}(${hW2}) ${wN2}개</b>·식상 <b>${fEl2}(${hF2}) ${fN2}개</b>예요.`;
  const power = wN1 + fN1 + wN2 + fN2;
  let strengthLine;
  if (power >= 5) strengthLine = `두 사람의 재성·식상이 합쳐 <b>${power}개</b>라, 재물을 만들고 굴리는 기운이 서로 만나 시너지가 커요.`;
  else if (power >= 3) strengthLine = `재성·식상이 합쳐 <b>${power}개</b>로, 한쪽이 재물을 만들면 다른 쪽이 관리해 주는 흐름이 잘 맞아요.`;
  else strengthLine = `재성·식상이 합쳐 <b>${power}개</b>로 많지는 않지만, 부족한 부분은 서로의 다른 오행을 채워 주며 보완할 수 있어요.`;

  let compLine = "";
  if (lack1In2 >= 1) {
    compLine = `내게 가장 부족한 <b>${lack1}(${hL1})</b>${elJosa(lack1, "이", "가")} 상대 원국에 <b>${lack1In2}개</b> 있어요. `;
    if (lack1 === wEl1) compLine += `마침 그 ${lack1}${elJosa(lack1, "이", "가")} 내 재성 자리라, 상대가 내 재물의 빈자리를 직접 채워 주는 구조예요.`;
    else if (lack1 === fEl1) compLine += `그 ${lack1}${elJosa(lack1, "이", "가")} 내 식상 자리라, 상대가 내 표현과 재물 아이디어의 부족한 기운을 보태 줘요.`;
    else compLine += `상대의 ${lack1} 기운이 내 사주의 빈칸을 채워 오행 균형을 도와줘요.`;
  } else {
    compLine = `내게 부족한 ${lack1}(${hL1})${elJosa(lack1, "은", "는")} 상대에게도 많지 않아 오행으로 직접 채워지진 않지만, 서로 다른 강점으로 보완할 수 있어요.`;
  }
  if (lack2In1 >= 1) {
    compLine += ` 반대로 상대에게 부족한 <b>${lack2}(${hL2})</b>${elJosa(lack2, "은", "는")} 내게 <b>${lack2In1}개</b> 있어요`;
    compLine += (lack2 === wEl2) ? ` — 상대의 재성 자리를 내가 채워 주는 구조라, 내가 상대의 재물운을 밀어 주는 쪽이에요.` : `.`;
  }

  const st1 = wealthFlowStyle(my), st2 = wealthFlowStyle(other);
  let styleLine;
  if (st1.key === st2.key) {
    if (st1.key === "save") styleLine = `두 사람 모두 ${st1.label}이라 새는 돈 없이 차곡차곡 모아요. 다만 기회가 왔을 때 함께 지나치게 망설이지 않도록 투자·지출 기준을 미리 정해 두면 좋아요.`;
    else if (st1.key === "balance") styleLine = `두 사람 모두 ${st1.label}이라 쓰고 모으는 균형이 비슷해요. 큰 지출만 함께 확인하면 안정적으로 굴러가요.`;
    else styleLine = `두 사람 모두 ${st1.label}이라 기회를 잡는 속도는 빠르지만 지출도 함께 커질 수 있어요. 월급날 가장 먼저 고정 저축을 떼어 두는 규칙이 재물을 지켜 줘요.`;
  } else {
    const save = st1.key === "save" ? st1 : (st2.key === "save" ? st2 : null);
    if (save) {
      const act = st1 === save ? st2 : st1;
      styleLine = `한쪽은 ${act.label}, 다른 쪽은 ${save.label}이라 서로의 빈틈을 채워요 — 활동적인 쪽이 흐름을 만들고 축적형이 새는 돈을 막아 주는 분업이 잘 맞아요.`;
    } else {
      styleLine = `한쪽은 ${st1.label}, 다른 쪽은 ${st2.label}이라 벌어들이는 속도와 쓰는 리듬이 달라요. 큰 지출은 함께 정하는 규칙을 두면 재물이 안정돼요.`;
    }
  }
  const scoreLine = `재물 궁합은 <b>${compat.wealth}%</b>로, ${wealthScoreLabel(compat.wealth)}.`;
  const basis = `재성 ${wEl1}(${hW1}) ${wN1}개 ↔ ${wEl2}(${hW2}) ${wN2}개 · 식상 ${fEl1} ${fN1}개 ↔ ${fEl2} ${fN2}개 · 부족 ${lack1}/${lack2}`;
  return { key: "wealth", label: "재물 궁합", score: compat.wealth, title, basis, body: `${body} ${statLine} ${strengthLine} ${compLine} ${styleLine} ${scoreLine}`.replace(/\s+/g, " ") };
}

function sexualFirstSent(t) {
  const s = String(t || "");
  const i = s.indexOf(". ");
  return i >= 0 ? s.slice(0, i + 1) : s;
}
/* 궁합 리포트의 은밀한 궁합 카드용 — 요약(일간·일지·오행 분포·주된 십성)으로 밤의 성향을 근사한다 */
function sexualMiniProfile(s) {
  const dS = s.dS || "";
  const st = STEM_ATTR[dS] || { el: s.primaryElement || "토", yy: "양" };
  const el = s.primaryElement || st.el || "토";
  const counts = s.elementCounts || {};
  const g = {
    "비겁": Number(counts[el] || 0),
    "식상": Number(counts[GEN_NEXT[el]] || 0),
    "재성": Number(counts[CTRL_NEXT[el]] || 0),
    "관성": Number(counts[tenGodElementFor(el, "관성")] || 0),
    "인성": Number(counts[tenGodElementFor(el, "인성")] || 0)
  };
  const order = ["비겁", "식상", "재성", "관성", "인성"];
  let group = order[0], top = -1;
  order.forEach(k => { if (g[k] > top) { top = g[k]; group = k; } });
  if (s.dominantTenGod && g[s.dominantTenGod] != null && g[s.dominantTenGod] >= top) group = s.dominantTenGod;
  const sorted = [...ELEMENTS].sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
  const strongEl = sorted[0] || el;

  let detailPts = 0, boldPts = 0;
  const cp = (e, v) => ((counts[e] || 0) >= 3 ? v + 1 : (counts[e] || 0) === 2 ? v : 0);
  detailPts += cp("금", 2) + cp("수", 2) + (g["인성"] >= 2 ? 2 : g["인성"] === 1 ? 1 : 0);
  boldPts += cp("토", 2) + cp("화", 2) + (st.yy === "양" ? 1 : 0) + ((group === "비겁" || group === "재성") ? 1 : 0);
  const touch = detailPts >= boldPts + 2 ? "detail" : boldPts >= detailPts + 2 ? "bold" : "mixed";

  let fastPts = 0, slowPts = 0;
  if ((counts["화"] || 0) >= 2) fastPts += 1;
  if ((counts["화"] || 0) >= 3) fastPts += 1;
  if (st.yy === "양") fastPts += 1;
  if (g["식상"] >= 2) fastPts += 1;
  if ((counts["수"] || 0) >= 2) slowPts += 1;
  if ((counts["수"] || 0) >= 3) slowPts += 1;
  if ((counts["토"] || 0) >= 2) slowPts += 1;
  if (g["인성"] >= 2) slowPts += 2; else if (g["인성"] === 1) slowPts += 1;
  if (st.yy === "음") slowPts += 1;
  const tempo = fastPts >= slowPts + 2 ? "spontaneous" : slowPts >= fastPts + 2 ? "warmup" : "mixed";
  const leadPts = (st.yy === "양" ? 1 : 0) + (g["비겁"] >= 2 ? 1 : 0) + (g["재성"] >= 2 ? 1 : 0);
  const followPts = (st.yy === "음" ? 1 : 0) + (g["관성"] >= 2 ? 1 : 0) + (g["인성"] >= 2 ? 1 : 0);
  const leadKind = leadPts >= followPts + 1 ? "lead" : followPts >= leadPts + 1 ? "follow" : "swap";
  return { el, g, group, strongEl, touch, tempo, leadKind };
}

function buildSexualInsight(my, other, compat) {
  const b1 = my.dB || "", b2 = other.dB || "";
  const bi1 = BRANCH_ATTR[b1] || { el: ELEMENTS_KR[b1] || "토", yy: "양" };
  const bi2 = BRANCH_ATTR[b2] || { el: ELEMENTS_KR[b2] || "토", yy: "양" };
  const s1 = my.dS || "", s2 = other.dS || "";
  const a1 = STEM_ATTR[s1] || { yy: "양" }, a2 = STEM_ATTR[s2] || { yy: "양" };
  const el1 = bi1.el, el2 = bi2.el;
  const B1 = branchLabel(b1), B2 = branchLabel(b2);

  let dohwaLine = "";
  if (bi1.dohwa && bi2.dohwa) dohwaLine = `두 사람의 일지가 모두 <b>도화지(子午卯酉)</b>에 들어, 서로의 매력에 끌리는 힘이 한층 배가되는 배열이에요.`;
  else if (bi1.dohwa) dohwaLine = `내 일지 ${B1}${elJosa(el1, "이", "가")} <b>도화지(子午卯酉)</b>에 들어, 스쳐도 눈길이 머무는 매력이 관계의 온도를 올려 줘요.`;
  else if (bi2.dohwa) dohwaLine = `상대 일지 ${B2}${elJosa(el2, "이", "가")} <b>도화지(子午卯酉)</b>에 들어, 은근한 매력과 감정 교류의 기운이 끌림을 살려 줘요.`;

  const yyBits = [];
  if (a1.yy !== a2.yy) yyBits.push(`일간 ${s1}(${a1.yy}간)과 ${s2}(${a2.yy}간)의 음양이 서로 달라 끌림의 방향이 자연스러워요`);
  else yyBits.push(`일간이 둘 다 ${a1.yy}간이라 기세가 비슷해 주도권을 번갈아 가져가는 조율이 필요해요`);
  if (bi1.yy !== bi2.yy) yyBits.push(`일지도 ${bi1.yy}지·${bi2.yy}지로 음양이 맞아 서로의 리듬을 채워 줘요`);
  else yyBits.push(`일지는 둘 다 ${bi1.yy}지라 표현 방식이 비슷한 편이에요`);
  const yyLine = yyBits.join(". ") + ".";

  let title = "", body = "", relLabel = "";
  const yuk = YUKHAP_EL[`${b1}${b2}`];
  const sam = SAMHAP_GROUPS.find(g => g.branches.includes(b1) && g.branches.includes(b2));
  const bang = BANGHAP_GROUPS.find(g => g.branches.includes(b1) && g.branches.includes(b2));
  const isWang = (x) => ["子", "午", "卯", "酉"].includes(x);
  const samWithWang = !!(sam && b1 !== b2 && (isWang(b1) || isWang(b2)));
  const doesRoughYuk = (b1 === "巳" && b2 === "申") || (b1 === "申" && b2 === "巳") || (b1 === "寅" && b2 === "亥") || (b1 === "亥" && b2 === "寅");
  const fourStoreChung = (b1 === "辰" && b2 === "戌") || (b1 === "戌" && b2 === "辰") || (b1 === "丑" && b2 === "未") || (b1 === "未" && b2 === "丑");
  const isChung = CHUNG[b1] === b2;

  if (b1 === b2) {
    relLabel = `일지 ${B1} ↔ ${B2} · 같은 지지`;
    title = `일지 겹침(${b1}) — 같은 결끼리 편하게 통하는 사이`;
    body = `두 사람의 일지가 같은 <b>${b1}</b>이에요. 같은 결끼리라 서로의 리듬을 설명하지 않아도 통하고, 함께 있을 때 편안함이 먼저 들어요. 다만 같은 곳에서 부딪히면 같은 방식으로 물러서지 않으려는 힘도 함께 커지니, 한 번은 양보하고 한 번은 맡기는 번갈아 리듬이 좋아요. ${dohwaLine} ${yyLine}`;
  } else if (yuk) {
    const hh = ELEMENT_HAN[yuk] || "";
    relLabel = `일지 ${B1} ↔ ${B2} · 육합 ${b1}${b2}合${hh}`;
    title = doesRoughYuk
      ? `일지 육합(${b1}${b2}合${hh}) — 끌림과 부딪힘이 함께 겹친 합`
      : `일지 육합(${b1}${b2}合${hh}) — 말없이도 리듬이 맞는 밀착 궁합`;
    body = `일지(日支)는 배우자궁이자 친밀감·은밀한 궁합을 보는 자리예요. 내 일지 ${B1}${elJosa(el1, "과", "와")} 상대 일지 ${B2}${elJosa(el2, "이", "가")} <b>육합(${b1}${b2}合${hh})</b>을 이뤄 두 기운이 서로 묶이는 구조예요. 합에는 마땅한 합과 그렇지 않은 합이 있어(적천수 '합유의불의'), 합이 되면 말없이도 리듬이 맞고 스킨십·표현의 온도가 빠르게 올라가요.${doesRoughYuk ? ` 다만 ${b1}${b2}는 육합이면서 ${(b1 === "巳" || b1 === "申") ? "형(三刑)·파(破)" : "파(破)"}도 겹쳐 끌림이 큰 만큼 부딪힘도 함께 다스려야 해요.` : ""} 합으로 묶이는 만큼 서로의 경계와 속도도 함께 확인하면 좋아요. ${dohwaLine} ${yyLine}`;
  } else if (samWithWang) {
    relLabel = `일지 ${B1} ↔ ${B2} · 반합 ${sam.el}局`;
    title = `일지 반합(${sam.el}局) — 旺支(子午卯酉)를 낀 생왕의 합, 에너지 호흡이 잘 맞아요`;
    body = `일지 ${B1}${elJosa(el1, "과", "와")} ${B2}${elJosa(el2, "이", "가")} <b>${sam.branches.join("·")} 삼합의 ${sam.el}局</b>에서 旺支(子午卯酉)를 낀 두 글자, 곧 반합을 이룬 관계예요. 같은 계절의 기운을 나눠 쓰는 배열이라 성향의 방향이 맞고, 친밀감에서도 굳이 설명하지 않아도 통해요. ${sam.el} 기운이 모이면서 서로의 에너지를 자연스럽게 끌어올리는 편이에요. ${dohwaLine} ${yyLine}`;
  } else if (bang) {
    relLabel = `일지 ${B1} ↔ ${B2} · 방합 ${bang.el}局`;
    title = `일지 방합(${bang.el}局) — 같은 계절 기운, 편안한 동지형 친밀감`;
    body = `일지 ${B1}${elJosa(el1, "과", "와")} ${B2}${elJosa(el2, "은", "는")} 같은 <b>${bang.branches.join("·")} 방합의 ${bang.el}局</b> 계절 기운을 나눠요. 삼합처럼 강하게 타오르기보다는 편안하고 안정된 동지 같은 친밀감이 쌓이는 배열이에요. 함께 있는 시간이 길수록 익숙함과 믿음이 깊어지고, 일상의 리듬을 맞추기 쉬워요. ${dohwaLine} ${yyLine}`;
  } else if (sam) {
    relLabel = `일지 ${B1} ↔ ${B2} · 같은 ${sam.el}局 계절 기운(생지·고지)`;
    title = `일지 ${sam.el}局의 생지·고지 — 旺支 없이도 계절 결이 통하는 사이`;
    body = `일지 ${B1}${elJosa(el1, "과", "와")} ${B2}${elJosa(el2, "은", "는")} 같은 <b>${sam.branches.join("·")} ${sam.el}局</b>에 속하지만 旺支(子午卯酉)가 없어 반합이라 부르기보다는 같은 계절 기운이 통하는 결로 봐요. 큰 합으로 타오르기보다는 은근히 닮은 리듬이 쌓이는 친밀감이에요. ${dohwaLine} ${yyLine}`;
  } else if (isChung) {
    relLabel = `일지 ${B1} ↔ ${B2} · 충 ${b1}${b2}沖`;
    title = fourStoreChung ? `일지 충(${b1}${b2}沖) — 창고를 열어 쓰는 四庫 충` : `일지 충(${b1}${b2}沖) — 강한 끌림과 부딪힘이 함께 있는 관계`;
    const chungNote = fourStoreChung
      ? "辰戌·丑未는 四庫 충이라 저장해 둔 것을 꺼내 쓰는 자리로, 오히려 환기와 기회가 돼요."
      : ((isWang(b1) && isWang(b2)) ? "子午·卯酉는 팽팽한 긴장의 충이에요." : "寅申·巳亥는 생활 리듬의 변화가 큰 충이에요.");
    body = `일지 ${B1}${elJosa(el1, "과", "와")} ${B2}${elJosa(el2, "이", "가")} 정면으로 <b>충(${b1}${b2}沖)</b>하는 배열이에요. 서로 다른 기운이 부딪히는 만큼 끌림 자체는 강하지만, 생활 리듬·표현 방식·취향이 정반대여서 크고 작은 마찰이 생기기 쉬워요. 충에는 길흉이 있어 일률적으로 나쁘게 보지 않아요 — ${chungNote} 은밀한 궁합 점수는 '안 맞는다'기보다 '에너지의 방향이 반대라 조율이 필요하다'는 뜻이에요. 화가 올라올 때 결론을 미루고 하루 뒤에 다시 이야기하는 습관이 이 관계의 친밀감을 살려요. ${dohwaLine} ${yyLine}`;
  } else {
    let relText = "", relKind = "";
    if (el1 === el2) { relText = `같은 <b>${el1}</b> 기운끼리라 결이 비슷해 편안하게 끌리는 배열`; relKind = "비화"; }
    else if (GEN_NEXT[el1] === el2) { relText = `내 ${el1} 기운이 상대의 ${el2} 기운을 살리는 <b>${el1}생${el2}</b> 배열`; relKind = "상생"; }
    else if (GEN_NEXT[el2] === el1) { relText = `상대의 ${el2} 기운이 내 ${el1} 기운을 채워 주는 <b>${el2}생${el1}</b> 배열`; relKind = "상생"; }
    else if (CTRL_NEXT[el1] === el2) { relText = `내 ${el1} 기운이 상대의 ${el2} 기운을 다스리는 <b>${el1}극${el2}</b> 배열`; relKind = "상극"; }
    else { relText = `상대의 ${el2} 기운이 내 ${el1} 기운을 다스리는 <b>${el2}극${el1}</b> 배열`; relKind = "상극"; }
    const pair = `${el1}|${el2}`;
    let extra = "";
    if ((pair === "수|화" || pair === "화|수")) extra = ` 특히 <b>수화(水火)</b>가 서로 끌어당기는 기운이라, 정반대의 매력이 팽팽한 긴장으로 다가와요.`;
    else if (pair === "목|화" || pair === "화|목") extra = ` 특히 <b>목화(木火)</b>가 만나 활활 타오르는 기운이라, 감정 표현이 자연스럽게 뜨거워져요.`;
    relLabel = `일지 ${B1} ↔ ${B2} · ${el1}·${el2} ${relKind}`;
    if (el1 === el2) title = `일지 오행이 같은 ${el1} — 결이 비슷해 편안하게 끌려요`;
    else if (relKind === "상생") title = `일지 ${el1}·${el2} 상생 — 감정이 자연스럽게 번지는 흐름`;
    else title = `일지 ${el1}·${el2} 상극 — 긴장이 끌림으로 바뀌는 결`;
    body = `일지(日支)는 배우자궁이자 친밀감·은밀한 궁합을 보는 자리예요. 내 일지 ${B1}${elJosa(el1, "과", "와")} 상대 일지 ${B2}${elJosa(el2, "은", "는")} ${relText}이에요.${extra} ${dohwaLine} ${yyLine} 서로의 감정을 말로 확인해 주는 만큼 친밀감의 온도가 안정적으로 올라가요.`;
  }
  /* 밤의 성향 — 십성·오행·손길의 결·주도/수용·체력으로 상대를 상상하게 한다 */
  const p1 = sexualMiniProfile(my), p2 = sexualMiniProfile(other);
  const touchKey = p1.touch <= p2.touch ? `${p1.touch}|${p2.touch}` : `${p2.touch}|${p1.touch}`;
  const sceneLine = `둘만의 시간에 나는 ${SEX_TAG[p1.group]}이고, 상대는 ${SEX_TAG[p2.group]}이에요. 손길의 결은 나 ${TOUCH_LABEL[p1.touch]}, 상대 ${TOUCH_LABEL[p2.touch]}이에요. ${TOUCH_PAIR_SEX[touchKey] || ""} 밤의 강도는 나 — ${sexualFirstSent(EL_STAMINA[p1.strongEl])} 상대 — ${sexualFirstSent(EL_STAMINA[p2.strongEl])}`;
  const sedTempo = SEDUCE_TEMPO[p2.tempo] || SEDUCE_TEMPO.mixed;
  const sedTg = SEDUCE_TG[p2.group] || SEDUCE_TG["인성"];
  const sedTouch = SEDUCE_TOUCH[p2.touch] || SEDUCE_TOUCH.mixed;
  const sedEl = SEDUCE_EL[p2.strongEl] || SEDUCE_EL["토"];
  const seduceLine = `유혹하는 법 — 상대는 ${sedTempo.line} 이 사람이 좋아하는 것: ${sedTg.like}. ${sedTg.how} 결정적 키워드는 ${sedTouch.like} · ${sedEl.like} — ${sedTouch.how}`;
  const scoreLine = `은밀한 궁합은 <b>${compat.sexual}%</b>로, ${sexualScoreLabel(compat.sexual)}.`;
  return { key: "sexual", label: "은밀한 궁합", score: compat.sexual, title, basis: relLabel, body: `${body} ${sceneLine} ${seduceLine} ${scoreLine}`.replace(/\s+/g, " ") };
}

function buildSajuInsights(my, other, compat) {
  if (!my || !other || !compat) return null;
  return {
    personality: buildPersonalityInsight(my, other, compat),
    wealth: buildWealthInsight(my, other, compat),
    sexual: buildSexualInsight(my, other, compat)
  };
}

function insightCardsHtml(report) {
  const ins = report && report.insights;
  if (!ins) return "";
  const order = ["personality", "wealth", "sexual"];
  const icons = { personality: "💬", wealth: "💰", sexual: "💞" };
  return `<div class="insight-list">` + order.map(k => {
    const it = ins[k];
    if (!it) return "";
    return `
      <article class="card insight-card" data-insight="${k}">
        <div class="insight-head">
          <span class="insight-tag">${icons[k]} ${esc(it.label)}</span>
          <span class="insight-score">${Number(it.score) || 0}<small>%</small></span>
        </div>
        <h3 class="insight-title">${esc(it.title)}</h3>
        <div class="insight-basis"><span class="basis-k">사주 근거</span> ${esc(it.basis)}</div>
        <p class="insight-body">${it.body}</p>
      </article>`;
  }).join("") + `</div>`;
}

/* ------------------------------------------------------------
 * 틴더형 카드 덱 — 좌우 스와이프·화살표·페이지 인디케이터
 * ------------------------------------------------------------ */
const DECK_DOT_WINDOW = 10;
function deckDotHtml(deckId, i, idx) {
  return `<button type="button" class="deck-dot${i === idx ? " on" : ""}" data-action="deck-dot" data-deck="${esc(deckId)}" data-index="${i}" data-deck-dot aria-label="${i + 1}번째 후보 보기"${i === idx ? ' aria-current="true"' : ""}></button>`;
}
/* 후보가 많아도 점이 두 줄로 넘치지 않도록, 최대 10개 점만 현재 위치 주변으로 보여 준다 */
function deckDotsHtml(deckId, total, idx) {
  if (total <= DECK_DOT_WINDOW) {
    let all = "";
    for (let i = 0; i < total; i++) all += deckDotHtml(deckId, i, idx);
    return all;
  }
  const start = Math.max(0, Math.min(total - DECK_DOT_WINDOW, idx - Math.floor(DECK_DOT_WINDOW / 2)));
  let html = start > 0 ? `<span class="deck-dot-more" aria-hidden="true">…</span>` : "";
  for (let i = start; i < start + DECK_DOT_WINDOW; i++) html += deckDotHtml(deckId, i, idx);
  if (start + DECK_DOT_WINDOW < total) html += `<span class="deck-dot-more" aria-hidden="true">…</span>`;
  return html;
}
/* cards = 후보 카드(인디케이터 'n / 총'에 세는 카드), extras = 덱 끝의 '더보기'·안내 카드(세지 않음) */
function deckHtml(opts) {
  const { id, cards, index, hint, segs } = opts;
  const extras = opts.extras || [];
  const allCards = [...cards, ...extras];
  const allSegs = [...(segs || []), ...(opts.extraSegs || [])];
  const counted = cards.length;
  const total = allCards.length;
  if (!total) return "";
  const idx = Math.max(0, Math.min(total - 1, index || 0));
  const curShown = Math.min(idx + 1, counted);
  const dots = deckDotsHtml(id, counted, idx);
  const seg = allSegs[idx] || "";
  return `
    <div class="deck" data-deck-id="${esc(id)}" data-deck-count="${total}" data-deck-counted="${counted}" data-deck-index="${idx}" data-deck-label="${curShown} / ${counted}">
      <div class="deck-viewport" data-deck-viewport>
        <div class="deck-track" data-deck-track style="transform: translate3d(-${idx * 100}%, 0, 0)">
          ${allCards.map((c, i) => `<div class="deck-slide"${allSegs[i] ? ` data-seg="${esc(allSegs[i])}"` : ""}>${c}</div>`).join("")}
        </div>
      </div>
      <div class="deck-nav">
        <button type="button" class="deck-arrow" data-action="deck-prev" data-deck="${esc(id)}" aria-label="이전 후보"${idx <= 0 ? " disabled" : ""}>‹</button>
        <div class="deck-meter">
          <div class="deck-count"><b data-deck-cur>${curShown}</b> / <span data-deck-total>${counted}</span><span class="deck-seg${seg ? "" : " hidden"}" data-deck-seg>${esc(seg)}</span></div>
          <div class="deck-dots">${dots}</div>
        </div>
        <button type="button" class="deck-arrow" data-action="deck-next" data-deck="${esc(id)}" aria-label="다음 후보"${idx >= total - 1 ? " disabled" : ""}>›</button>
      </div>
      <p class="deck-hint">${esc(hint || "좌우로 밀거나 화살표를 눌러 다음 인연을 넘겨 보세요")}</p>
    </div>`;
}
function deckStateKey(deckId) {
  return deckId === "list" ? "listDeckIndex" : "sampleDeckIndex";
}
function deckGo(deckId, target) {
  const deck = document.querySelector(`.deck[data-deck-id="${deckId}"]`);
  if (!deck) return;
  const count = Number(deck.dataset.deckCount || 0);
  const counted = Number(deck.dataset.deckCounted || count);
  if (!count) return;
  const idx = Math.max(0, Math.min(count - 1, target));
  S[deckStateKey(deckId)] = idx;
  deck.dataset.deckIndex = String(idx);
  const curShown = Math.min(idx + 1, counted);
  deck.dataset.deckLabel = `${curShown} / ${counted}`;
  const track = deck.querySelector("[data-deck-track]");
  if (track) {
    track.classList.remove("dragging");
    track.style.transform = `translate3d(-${idx * 100}%, 0, 0)`;
  }
  const cur = deck.querySelector("[data-deck-cur]");
  if (cur) cur.textContent = String(curShown);
  const dotsEl = deck.querySelector(".deck-dots");
  if (dotsEl) dotsEl.innerHTML = deckDotsHtml(deckId, counted, idx);
  const segEl = deck.querySelector("[data-deck-seg]");
  if (segEl) {
    const slide = deck.querySelectorAll(".deck-slide")[idx];
    const seg = slide && slide.dataset.seg ? slide.dataset.seg : "";
    segEl.textContent = seg;
    segEl.classList.toggle("hidden", !seg);
  }
  const prev = deck.querySelector('[data-action="deck-prev"]');
  const next = deck.querySelector('[data-action="deck-next"]');
  if (prev) prev.disabled = idx <= 0;
  if (next) next.disabled = idx >= count - 1;
}
const deckDragState = { cur: null, suppressClickUntil: 0 };
function bindDeckGestures() {
  document.addEventListener("pointerdown", (e) => {
    const vp = e.target.closest("[data-deck-viewport]");
    if (!vp) return;
    if (e.target.closest("button, a, input, select, textarea")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const deck = vp.closest(".deck");
    if (!deck) return;
    // 이미지 네이티브 드래그·텍스트 선택을 막아 포인터 이벤트가 취소되지 않게 한다
    if (e.cancelable) e.preventDefault();
    deckDragState.cur = {
      vp, deck, id: deck.dataset.deckId, track: vp.querySelector("[data-deck-track]"),
      startX: e.clientX, startY: e.clientY, dx: 0, axis: null, pointerId: e.pointerId, moved: false
    };
  });
  document.addEventListener("pointermove", (e) => {
    const d = deckDragState.cur;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
    if (!d.axis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      d.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      if (d.axis === "x") {
        try { d.vp.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        d.track.classList.add("dragging");
      }
    }
    if (d.axis !== "x") return;
    d.dx = dx;
    if (Math.abs(dx) > 8) d.moved = true;
    const idx = Number(d.deck.dataset.deckIndex || 0);
    d.track.style.transform = `translate3d(calc(${-idx * 100}% + ${dx}px), 0, 0)`;
  });
  const endDrag = (e) => {
    const d = deckDragState.cur;
    if (!d || (e && e.pointerId !== d.pointerId)) return;
    deckDragState.cur = null;
    if (d.axis !== "x") return;
    d.track.classList.remove("dragging");
    const idx = Number(d.deck.dataset.deckIndex || 0);
    const w = d.vp.getBoundingClientRect().width || 320;
    const threshold = Math.min(64, Math.max(36, w * 0.16));
    if (d.dx <= -threshold) deckGo(d.id, idx + 1);
    else if (d.dx >= threshold) deckGo(d.id, idx - 1);
    else d.track.style.transform = `translate3d(-${idx * 100}%, 0, 0)`;
    if (d.moved) deckDragState.suppressClickUntil = Date.now() + 260;
  };
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);
  document.addEventListener("click", (e) => {
    if (Date.now() < deckDragState.suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

function buildReport(my, other, otherProfile, detail) {
  const compat = computeCompat(my, other);
  if (!compat) return null;
  const el = other.primaryElement;
  const elInfo = ELEMENT_PERSONA[el] || ELEMENT_PERSONA["토"];
  const tg = TENGOD_PERSONA[other.dominantTenGod] || TENGOD_PERSONA["비겁"];
  const stem = STEM_PHRASE[other.dS] || "";

  const myCounts = my.elementCounts || {};
  const oCounts = other.elementCounts || {};
  const myLack = my.lackingElement || "화";
  const theirLack = other.lackingElement || "목";
  const myLackInOther = Number(oCounts[myLack] || 0);
  const theirLackInMe = Number(myCounts[theirLack] || 0);

  let balance;
  if (myLackInOther >= 2) {
    balance = `내게 부족한 <b>${myLack}(${ELEMENT_HAN[myLack]})</b>${elJosa(myLack, "이", "가")} 상대에게는 ${myLackInOther}개 있어요. ${elInfo.name} 기운이 불씨를 키워 주듯, 내게 부족한 기운을 든든하게 채워 줄 수 있어요.`;
  } else if (myLackInOther === 1) {
    balance = `내게 부족한 <b>${myLack}(${ELEMENT_HAN[myLack]})</b>${elJosa(myLack, "이", "가")} 상대에게 1개 있어요. 상대의 ${el} 기운이 내 부족한 부분을 조금씩 채워 주는 관계예요.`;
  } else {
    balance = `상대에게도 내게 부족한 <b>${myLack}(${ELEMENT_HAN[myLack]})</b>${elJosa(myLack, "은", "는")} 많지 않아요. 대신 서로 다른 기운을 가진 만큼, 상대에게서 새로운 결을 배워 갈 수 있어요.`;
  }
  if (theirLackInMe >= 1) {
    balance += ` 반대로 상대에게 부족한 <b>${theirLack}(${ELEMENT_HAN[theirLack]})</b>${elJosa(theirLack, "은", "는")} 내가 ${theirLackInMe}개 가지고 있어서, 서로 부족한 기운을 주고받는 구조예요.`;
  } else {
    balance += ` 상대에게 부족한 ${theirLack}${elJosa(theirLack, "은", "는")} 내게도 많지 않지만, 함께 다른 기운을 채워 나가면 균형이 잡혀요.`;
  }

  const personaText = `${stem} 기운이 있는 사람이에요. ${elInfo.desc} ${tg.desc}`;
  const personaChips = [...new Set([...elInfo.keywords, ...tg.keywords])].slice(0, 4);

  const advice = [
    { label: "처음 만날 때", text: tg.first },
    { label: "오래 갈 때", text: ELEMENT_LONG_ADVICE[el] || ELEMENT_LONG_ADVICE["토"] },
    {
      label: "부딪힐 때",
      text: CHUNG[my.dB] === other.dB
        ? "일지가 서로 충 관계예요. 화가 올라올 때 결론을 미루고 하루 뒤에 다시 이야기하면 훨씬 부드러워져요."
        : "감정이 올라올 때는 감정을 결론으로 만들지 말고, '나는 ~라고 느꼈어'처럼 내 감정으로 말해 주세요."
    }
  ];

  const interests = (detail && Array.isArray(detail.interests) ? detail.interests : []).filter(Boolean);
  const topics = [];
  if (interests.length) {
    topics.push(`${interests[0]} 좋아하신다고 해서 — 최근에 가장 좋았던 ${interests[0]} 순간 이야기 나누기`);
    if (interests[1]) topics.push(`${interests[1]} 취향 이야기 — 좋아하는 ${interests[1]} 한 가지씩 추천해 주기`);
  }
  while (topics.length < 3) topics.push(DEFAULT_TOPICS[topics.length]);

  const cautions = [];
  if (CHUNG[my.dB] === other.dB || compat.sexual <= 45) {
    cautions.push("일지가 서로 충이라 생활 리듬이나 표현 방식이 정반대일 수 있어요. 서운함을 쌓아 두지 말고 그때그때 확인하는 연습이 필요해요.");
  }
  if (compat.personality <= 50) {
    cautions.push("오행 기운이 서로 상극에 가까워요. 고집이 올라올 때는 한 발 물러서 상대의 방식을 하나 배운다는 마음으로 다가가 보세요.");
  }
  if (["비겁", "관성"].includes(other.dominantTenGod)) {
    cautions.push("상대는 표현이 직설적인 편일 수 있어요. 기분이 상했으면 눈치 보지 말고 그 자리에서 솔직하게 말하는 편이 오해가 적어요.");
  } else if (["식상", "재성"].includes(other.dominantTenGod)) {
    cautions.push("상대는 감정을 행동으로 보여 주는 편이에요. 말보다 작은 행동의 의미를 잘 읽어 주세요.");
  } else {
    cautions.push("생각이 많아 결정이 늦어질 때가 있어요. 상대의 속도를 재촉하지 말고 기다려 주세요.");
  }
  if (cautions.length < 2) {
    cautions.push("바쁜 시기에는 연락이 뜸해질 수 있어요. 연락 빈도로 마음을 재지 말아 주세요.");
  }
  cautions.push("사주 궁합은 참고용 재미 콘텐츠예요. 실제 관계는 대화와 노력으로 만들어 가는 거예요.");

  return {
    compat,
    insights: buildSajuInsights(my, other, compat),
    headline: headerScoreLabel(compat.overall),
    sentence: `성격·재물·은밀한 궁합을 내 사주(${my.dS}·${my.primaryElement})와 비교했어요.`,
    personaTitle: `일간 ${other.dS}(${ELEMENT_HAN[el]}) · ${other.dominantTenGod}이 강한 사람`,
    personaSub: tg.title,
    personaText,
    personaChips,
    balance,
    advice,
    topics,
    dateTip: ELEMENT_DATE_TIP[el] || ELEMENT_DATE_TIP["토"],
    cautions: cautions.slice(0, 3),
    elementLine: elementLineText(my, other)
  };
}

/* ------------------------------------------------------------
 * 공통 HTML 조각
 * ------------------------------------------------------------ */
function avatarHtml(el, cls = "") {
  const e = ELEMENTS.includes(el) ? el : "토";
  return `<div class="avatar ${cls} ${ELEMENT_CLASS[e]}">${ELEMENT_HAN[e]}</div>`;
}
function pcardTopHtml(p, opts = {}) {
  const cls = opts.small ? "avatar-sm" : "";
  const nameStyle = opts.small ? ' style="font-size:0.92rem;"' : "";
  const badges = opts.badges || "";
  return `
    <div class="pcard-top">
      ${avatarHtml(p.sajuSummary?.primaryElement, cls)}
      <div class="pcard-id">
        <div class="pcard-name-row">
          <span class="pcard-name"${nameStyle}>${esc(p.nickname || "이름 없음")}</span>
          <span class="badge badge-ok">✓ 인증 완료</span>
          ${badges}
        </div>
        <div class="pcard-meta">${esc(profileMetaLine(p))}</div>
      </div>
    </div>`;
}
function scoreRowHtml(compat) {
  if (!compat) return "";
  return `
    <div class="score-row">
      <div class="ring" style="--p:${compat.overall};"><span class="ring-in">${compat.overall}<small>%</small></span></div>
      <div class="score-axes">
        <div><span>성격</span><b>${compat.personality}</b></div>
        <div><span>재물</span><b>${compat.wealth}</b></div>
        <div><span>은밀한 궁합</span><b>${compat.sexual}</b></div>
      </div>
    </div>`;
}
function elementLineHtml(mySummaries, otherSummary, overrideText) {
  const text = overrideText || elementLineText(mySummaries, otherSummary);
  if (!text) return "";
  const el = otherSummary?.primaryElement || "토";
  return `<div class="element-line"><span class="el-dot" style="background:${ELEMENT_COLOR[el] || ELEMENT_COLOR["토"]}"></span>${esc(text)}</div>`;
}
function pricingCardsHtml() {
  return `
    <div class="price-grid">
      <div class="price-card primary">
        <div class="tagline">첫 결제 체험팩</div>
        <div class="amount">5장 1,500원</div>
        <div class="per">1장당 300원 · 계정당 1회 한정</div>
      </div>
      <div class="price-card">
        <div class="tagline">정가</div>
        <div class="amount">5장 2,900원</div>
        <div class="per">1장당 580원 · 재구매</div>
      </div>
    </div>`;
}
function ledgerTypeLabel(type) {
  switch (type) {
    case "signup_grant": return "가입 무료 1장";
    case "view_spend": return "상세 열람 사용";
    case "purchase": return "열람권 충전";
    case "refund": return "환급";
    case "admin_adjust": return "운영 조정";
    default: return type || "";
  }
}

/* ------------------------------------------------------------
 * 화면: 인증(로그인/회원가입)
 * ------------------------------------------------------------ */
function googleLogoHtml() {
  return `<svg class="g-ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>`;
}

/* 카카오 로고(말풍선) — 카카오 로그인 버튼》(#FEE500) 안에 검은 기장으로 */
function kakaoLogoHtml() {
  return `<svg class="k-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#191919" d="M12 3C6.48 3 2 6.58 2 11c0 2.78 1.86 5.23 4.65 6.69-.2.72-.75 2.66-.86 3.07-.14.5.19.49.4.36.17-.11 2.51-1.7 3.54-2.4.72.1 1.47.16 2.27.16 5.52 0 10-3.58 10-8S17.52 3 12 3z"/></svg>`;
}

function renderAuth() {
  S.screen = "auth";
  syncChrome();
  const notice = S.authNotice
    ? `<div class="note note-ok mt10"><span>✓</span><span>${esc(S.authNotice)}</span></div>` : "";
  const googleError = S.googleAuthError
    ? `<div class="form-error" id="google-auth-error" role="alert">${esc(S.googleAuthError)}</div>`
    : `<div class="form-error hidden" id="google-auth-error" role="alert"></div>`;
  const kakaoError = S.kakaoAuthError
    ? `<div class="form-error" id="kakao-auth-error" role="alert">${esc(S.kakaoAuthError)}</div>`
    : `<div class="form-error hidden" id="kakao-auth-error" role="alert"></div>`;

  screenEl.innerHTML = `
    <h1>내 사주에 딱 맞는<br>인연을 만나 보세요</h1>
    <p class="lead">내 사주에 맞는 인연을 카드로 미리 만나 보세요. 로그인 한 번이면 가입까지 끝나고 바로 닉네임 화면으로 이어져요.</p>
    ${S.prefill ? `<div class="note note-ok mt10"><span>✨</span><span><b>외모 이상형 찾기에서 넘어왔어요.</b> 로그인하면 성별·생년월일·태어난 시간이 자동으로 채워져요.</span></div>` : ""}

    ${samplePreviewHtml()}

    <div class="section-title" id="auth-title">간편 로그인</div>
    ${notice}

    <div class="card" id="auth-card">
      <p class="social-lead"><b>비밀번호 없이</b> 카카오·Google 또는 이메일 링크, 편한 방법으로 로그인하면 가입까지 한 번에 돼요.</p>
      <button type="button" class="btn btn-kakao" data-action="kakao-signin" id="btn-kakao-signin">
        ${kakaoLogoHtml()}
        <span class="k-login-label">카카오 로그인</span>
      </button>
      ${kakaoError}
      <button type="button" class="btn btn-google mt10" data-action="google-signin" id="btn-google-signin">
        ${googleLogoHtml()}
        <span class="g-login-label">Google로 계속하기</span>
      </button>
      ${googleError}
      <p class="hint center social-sub">처음이면 가입이 자동으로 돼요. 다음 화면에서 닉네임만 확인하면 끝!</p>

      <details class="auth-email-details" id="auth-email-details"${S.authEmailOpen ? " open" : ""}>
        <summary>비밀번호로 로그인</summary>
        <form id="auth-form" class="mt6" novalidate>
          <div class="field" style="margin-top:10px;">
            <label for="auth-email">이메일</label>
            <input class="input" id="auth-email" type="email" autocomplete="email" required placeholder="example@email.com" value="${esc(S.authEmail || "")}">
          </div>
          <div class="field">
            <label for="auth-pw">비밀번호</label>
            <input class="input" id="auth-pw" type="password" autocomplete="current-password" required minlength="8" placeholder="8자 이상 입력해 주세요">
          </div>
          <p class="hint mt10" style="text-align:right;"><button type="button" class="link-btn" data-action="forgot-password">비밀번호를 잊으셨나요?</button></p>
          <div id="auth-error" class="form-error hidden"></div>
          <button type="submit" class="btn btn-ghost mt14" id="auth-submit">로그인</button>
        </form>
      </details>
      <div class="divider-or mt14" aria-hidden="true"><span>또는</span></div>
      <button type="button" class="btn btn-ghost mt10" data-action="anon-signin" id="btn-anon-start">로그인 없이 익명으로 바로 시작하기</button>
      <p class="hint center mt6">닉네임과 사주만 넣으면 바로 시작돼요. 나중에 '내 프로필'에서 Google·이메일로 계정을 연결할 수 있어요.</p>
    </div>

    <div class="note note-soft mt14">
      <span>🎁</span>
      <span>간편 로그인을 마치면 마음에 드는 인연의 사주 궁합 리포트를 바로 열어 볼 수 있어요.</span>
    </div>

    <p class="hint center mt14">사주 풀이·오늘의 운세는 <a href="/">홈</a>에서 무료로 볼 수 있어요.<br><a href="/privacy/">개인정보처리방침</a> · <a href="/terms/">이용약관</a> · <a href="/contact/">문의</a></p>
  `;
  const emailDetails = document.getElementById("auth-email-details");
  if (emailDetails) emailDetails.addEventListener("toggle", () => { S.authEmailOpen = emailDetails.open; });
  bindSampleDobField();
}

/* ------------------------------------------------------------
 * 화면: 이메일 인증 대기
 * ------------------------------------------------------------ */
function renderVerify() {
  S.screen = "verify";
  syncChrome();
  const email = S.user?.email || "";
  screenEl.innerHTML = `
    <h1>이메일 인증을 마쳐 주세요</h1>
    <p class="lead"><b>${esc(email)}</b> 주소로 인증 메일을 보냈어요. 메일 안의 <b>인증 링크</b>를 누른 뒤 아래 <b>인증 확인</b>을 눌러 주세요.</p>

    <div class="card mt14">
      <p class="hint">메일이 보이지 않으면 스팸함도 확인해 주세요.</p>
      <div class="btn-row mt14">
        <button type="button" class="btn btn-ghost" data-action="resend-verification" id="btn-resend">인증 메일 다시 보내기</button>
        <button type="button" class="btn" data-action="check-verification" id="btn-check-verify">인증 확인</button>
      </div>
      <div id="verify-msg" class="hint center mt10"></div>
    </div>

    <p class="hint center mt14">이메일 주소를 잘못 입력했나요? <button type="button" class="link-btn" data-action="logout">로그아웃하고 다시 가입하기</button></p>

    ${samplePreviewHtml()}
  `;
  bindSampleDobField();
}

/* ------------------------------------------------------------
 * 프로필 입력 폼 (등록/수정 공용)
 * ------------------------------------------------------------ */
function optionList(items, selected, placeholder) {
  let html = placeholder != null ? `<option value="">${esc(placeholder)}</option>` : "";
  items.forEach(it => {
    const val = Array.isArray(it) ? it[0] : it;
    const label = Array.isArray(it) ? it[0] : it;
    html += `<option value="${esc(val)}" ${String(selected || "") === String(val) ? "selected" : ""}>${esc(label)}</option>`;
  });
  return html;
}

/* ------------------------------------------------------------
 * 생년월일 입력: 연도 4자리 직접 입력 + 월·일 선택
 * - 기존 <input type="date"> 는 모바일에서 연도를 화살표로만 바꿀 수 있어 불편했다.
 * - 기존 코드 호환을 위해 YYYY-MM-DD 값은 hidden input(#pf-dob)에 그대로 동기화한다.
 * ------------------------------------------------------------ */
function dobDaysInMonth(year, month) {
  const m = Number(month);
  if (!m) return 31;
  const y = /^\d{4}$/.test(year || "") ? Number(year) : 2000; // 연도 미입력 시 윤년 기준(2월 29일까지)
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function dobFieldHtml(dob, disabled) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob || "");
  const y = m ? m[1] : "";
  const mo = m ? String(Number(m[2])) : "";
  const d = m ? String(Number(m[3])) : "";
  const maxD = dobDaysInMonth(y, mo);
  let months = `<option value="">월</option>`;
  for (let i = 1; i <= 12; i++) months += `<option value="${i}" ${mo === String(i) ? "selected" : ""}>${i}월</option>`;
  let days = `<option value="">일</option>`;
  for (let i = 1; i <= maxD; i++) days += `<option value="${i}" ${d === String(i) ? "selected" : ""}>${i}일</option>`;
  const dis = disabled ? "disabled" : "";
  return `
    <div class="dob-row" role="group" aria-label="생년월일">
      <input class="input dob-year" id="pf-dob-y" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="bday-year" placeholder="YYYY" aria-label="출생 연도 4자리" value="${esc(y)}" ${dis}>
      <select class="select dob-month" id="pf-dob-m" aria-label="출생 월" ${dis}>${months}</select>
      <select class="select dob-day" id="pf-dob-d" aria-label="출생 일" data-max="${maxD}" ${dis}>${days}</select>
    </div>
    <input type="hidden" id="pf-dob" value="${esc(dob)}">`;
}
function bindDobField() {
  const yEl = document.getElementById("pf-dob-y");
  const mEl = document.getElementById("pf-dob-m");
  const dEl = document.getElementById("pf-dob-d");
  const hidden = document.getElementById("pf-dob");
  if (!yEl || !mEl || !dEl || !hidden || yEl.dataset.dobBound) return;
  yEl.dataset.dobBound = "1";
  const sync = () => {
    const y = yEl.value.replace(/[^0-9]/g, "").slice(0, 4);
    if (yEl.value !== y) yEl.value = y;
    const mo = mEl.value;
    const maxD = dobDaysInMonth(y, mo);
    if (dEl.dataset.max !== String(maxD)) {
      const cur = dEl.value;
      let html = `<option value="">일</option>`;
      for (let i = 1; i <= maxD; i++) html += `<option value="${i}">${i}일</option>`;
      dEl.innerHTML = html;
      dEl.dataset.max = String(maxD);
      dEl.value = (cur && Number(cur) <= maxD) ? cur : (cur ? String(maxD) : "");
    }
    const d = dEl.value;
    hidden.value = (/^\d{4}$/.test(y) && mo && d)
      ? `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`
      : "";
    if (typeof updateRegPreview === "function") updateRegPreview();
  };
  yEl.addEventListener("input", sync);
  yEl.addEventListener("change", sync);
  mEl.addEventListener("change", sync);
  dEl.addEventListener("change", sync);
  sync();
}

/* ------------------------------------------------------------
 * 닉네임 자동 색깔 접두사 — 내 사주 일간 오행으로 정한다
 *  - 생년월일(YYYY-MM-DD)이 완성되면 일간 오행을 계산해 색깔을 정한다.
 *  - 태어난 시간이 있으면 그 시각으로(23시 이후 일주 경계 반영), 없으면 정오 기준으로 계산한다.
 *  - 입력 칸에는 색깔 뒤 이름만 넣고, 저장은 "{색깔} {이름}" 형태로 한다.
 * ------------------------------------------------------------ */
function ohengElementFromDob(dob, tob) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || "")) return "";
  const year = Number(dob.slice(0, 4));
  if (year < 1900 || year > new Date().getFullYear()) return "";
  const tm = /^(\d{2}):(\d{2})$/.exec(tob || "");
  const hour = tm ? Math.min(23, Math.max(0, Number(tm[1]))) : 12;
  try {
    const [y, m, d] = dob.split("-").map(Number);
    const saju = computeSaju(y, m, d, hour);
    return ELEMENTS.includes(saju.primaryElement) ? saju.primaryElement : "";
  } catch (_) {
    return "";
  }
}
function stripNickColorPrefix(text) {
  let s = String(text || "").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 4; i++) {
    const m = new RegExp(`^(${OHENG_COLOR_WORDS.join("|")})\\s*`).exec(s);
    if (!m) break;
    s = s.slice(m[0].length).trim();
  }
  return s;
}
function composeOhengNickname(color, name) {
  const clean = stripNickColorPrefix(name);
  if (!clean) return "";
  return color ? `${color} ${clean}` : clean;
}
function readNickColorElement() {
  const dob = document.getElementById("pf-dob")?.value || "";
  const tob = document.getElementById("pf-time")?.value || "";
  const fromDob = ohengElementFromDob(dob, tob);
  if (fromDob) return fromDob;
  const fallback = S.profileEditing ? (S.myProfile?.sajuSummary?.primaryElement || "") : "";
  return ELEMENTS.includes(fallback) ? fallback : "";
}
/* ------------------------------------------------------------
 * 등록 화면 자동 채움 — 로그인만 하면 바로 "확인" 한 번으로 시작할 수 있게
 *  · 닉네임: 일간 오행 색깔(기존 규칙) + 자연물·동물 명사 자동 추천(사용자가 바꿀 수 있음)
 *  · 성별·생년월일·태어난 시간: 직전 입력(외모 이상형 prefill · 홈 마지막 입력 · 계정 저장분 · match_private)
 * ------------------------------------------------------------ */
const NICK_AUTO_WORDS = ["나무", "여우", "달", "구름", "별", "바다", "숲", "꽃", "바람", "호수", "사슴", "고양이", "토끼", "학", "산", "강", "다람쥐", "올빼미", "노을", "이슬"];
function autoNickWordForUser(uid) {
  const s = String(uid || "saju-match");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return NICK_AUTO_WORDS[h % NICK_AUTO_WORDS.length];
}
function readSavedAccountProfileLocal(uid) {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem("sajuMatchSavedProfile:" + uid);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object") return null;
    return {
      gender: (d.gender === "male" || d.gender === "female") ? d.gender : "",
      dob: /^\d{4}-\d{2}-\d{2}$/.test(d.dob || "") ? d.dob : "",
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || "") ? d.time : ""
    };
  } catch (_) { return null; }
}
function readHomeLastInputLocal() {
  try {
    const raw = sessionStorage.getItem("sajuMatchLastInput");
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object") return null;
    return {
      gender: (d.gender === "male" || d.gender === "female") ? d.gender : "",
      dob: /^\d{4}-\d{2}-\d{2}$/.test(d.dob || "") ? d.dob : "",
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || "") ? d.time : ""
    };
  } catch (_) { return null; }
}
function resolveRegisterPrefill() {
  const uid = S.user?.uid || "";
  const pre = S.prefill || {};
  const saved = readSavedAccountProfileLocal(uid) || {};
  const last = readHomeLastInputLocal() || {};
  const priv = S.myPrivate || {};
  const gender = [S.formGender, pre.gender, saved.gender, last.gender].find(g => g === "male" || g === "female") || "";
  const dob = [pre.dob, saved.dob, priv.birthDate, last.dob].find(d => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && calcAge(d) >= 19) || "";
  const time = [pre.time, saved.time, priv.birthTime, last.time].find(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || "")) || "";
  return { gender, dob, time };
}
function prepareRegisterDefaults() {
  if (!S.regPrefill) S.regPrefill = resolveRegisterPrefill();
  if (!S.formGender && S.regPrefill.gender) S.formGender = S.regPrefill.gender;
  if (!S.regNick && !S.regNickTouched) S.regNick = autoNickWordForUser(S.user?.uid);
}

function readNickDraft() {
  const input = document.getElementById("pf-nick");
  const raw = (input?.value || "").trim();
  const el = readNickColorElement();
  const color = el ? OHENG_NICK_COLOR[el] : "";
  const name = stripNickColorPrefix(raw);
  const finalNick = composeOhengNickname(color, name);
  return { raw, el, color, name, finalNick };
}
function updateNickFields() {
  const input = document.getElementById("pf-nick");
  if (!input) return null;
  const d = readNickDraft();
  const prefixEl = document.getElementById("pf-nick-prefix");
  if (prefixEl) {
    prefixEl.textContent = d.color || NICK_COLOR_PLACEHOLDER;
    prefixEl.dataset.element = d.el || "";
    prefixEl.style.setProperty("--nick-color", d.el ? ELEMENT_COLOR[d.el] : "");
    prefixEl.classList.toggle("ready", !!d.color);
  }
  const previewEl = document.getElementById("pf-nick-preview");
  if (previewEl) {
    previewEl.textContent = d.color
      ? (d.name ? `${d.color} ${d.name}` : `${d.color} ○○`)
      : (d.name ? `${NICK_COLOR_PLACEHOLDER} ${d.name}` : `${NICK_COLOR_PLACEHOLDER} ○○`);
    previewEl.classList.toggle("ready", !!d.color && !!d.name);
  }
  const pvNick = document.getElementById("pv-nick");
  if (pvNick) pvNick.textContent = d.finalNick || "닉네임";
  const cleanHint = document.getElementById("pf-nick-clean-hint");
  if (cleanHint) cleanHint.classList.toggle("hidden", !(d.raw && d.raw !== d.name));
  return d;
}

function profileFieldsHtml(opts) {
  const { mode, profile, details, priv } = opts;
  const isEdit = mode === "edit";
  const prefill = (!isEdit && S.prefill) ? S.prefill : null;
  const auto = (!isEdit && S.regPrefill) ? S.regPrefill : null;
  const rawNick = profile?.nickname || "";
  const nickName = isEdit ? stripNickColorPrefix(rawNick) : (S.regNick || "");
  const gender = isEdit ? (profile?.gender || "") : (S.formGender || prefill?.gender || auto?.gender || "");
  const dob = priv?.birthDate || (prefill?.dob || auto?.dob || "");
  const tob = priv?.birthTime || (prefill?.time || auto?.time || "");
  const sido = profile?.region?.sido || "";
  const district = profile?.region?.district || "";
  const job = profile?.jobField || "";
  const introShort = profile?.introShort || "";
  const publicInterests = profile?.tags?.interests || [];
  const interests = (details?.interests?.length ? details.interests : publicInterests).join(", ");
  const values = (details?.values || []).join(", ");
  const datingStyle = details?.datingStyle || "";
  const introLong = details?.introLong || "";
  const sajuNote = details?.sajuNote || "";
  const contactType = isEdit ? (priv?.contacts?.type || "kakao") : (S.formContactType || "kakao");
  const contactValue = priv?.contacts?.value || "";
  const contactTypeBtns = CONTACT_KINDS.map(k =>
    `<button type="button" class="seg-btn ${contactType === k ? "on" : ""}" data-action="contact-type-select" data-value="${k}">${esc(CONTACT_KIND_LABEL[k])}</button>`
  ).join("");

  return `
    <div class="card">
      <div class="field" style="margin-top:0;">
        <label for="pf-nick">닉네임 <span class="req">*</span> <span class="opt">상대에게 보여 줄 이름</span></label>
        <div class="note note-soft nick-auto-note" id="pf-nick-notice">
          <span>🎨</span>
          <span><b>내 사주 일간 오행에 따라 닉네임 앞에 색깔이 자동으로 붙어요.</b><br>색깔 뒤에 이름만 입력해 주세요. (목=푸른 · 화=붉은 · 토=노란 · 금=하얀 · 수=검은)</span>
        </div>
        <div class="nick-input-row">
          <span class="nick-prefix" id="pf-nick-prefix" data-element="" aria-live="polite">${NICK_COLOR_PLACEHOLDER}</span>
          <input class="input" id="pf-nick" type="text" maxlength="9" value="${esc(nickName)}" placeholder="색깔 뒤 이름 (예: 여우)" autocomplete="nickname" aria-label="닉네임 색깔 뒤 이름">
        </div>
        <p class="hint mt6">최종 닉네임 미리보기: <b id="pf-nick-preview">${NICK_COLOR_PLACEHOLDER} ○○</b></p>
        <p class="hint mt6 hidden" id="pf-nick-clean-hint">앞의 색깔은 자동으로 한 번만 붙어요. 이름만 입력해도 돼요.</p>
        <p class="hint mt6">실명 대신 닉네임으로 표시돼요. 색깔을 포함해 2~12자(이름 1~9자).</p>
      </div>

      <div class="field">
        <span class="lbl">성별 <span class="req">*</span></span>
        <div class="seg">
          <button type="button" class="seg-btn ${gender === "male" ? "on" : ""}" data-action="gender-select" data-value="male">남성</button>
          <button type="button" class="seg-btn ${gender === "female" ? "on" : ""}" data-action="gender-select" data-value="female">여성</button>
        </div>
        ${isEdit ? `<p class="hint mt6">성별은 등록 후 바꿀 수 없어요.</p>` : ""}
      </div>

      <div class="field">
        <label for="pf-dob-y">생년월일 <span class="req">*</span></label>
        ${dobFieldHtml(dob, isEdit)}
        <p class="hint mt6">연도는 숫자 4자리로 바로 입력하고, 월·일은 목록에서 골라 주세요.</p>
      </div>
      <div class="field">
        <label for="pf-time">태어난 시간 <span class="req">*</span></label>
        <input class="input" id="pf-time" type="time" value="${esc(tob)}" ${isEdit ? "disabled" : ""}>
      </div>
      <p class="hint mt6">사주 명식 계산에만 쓰여요. <b>상대에게는 띠·연령대만</b> 보여요.${isEdit ? " (생년월일·시간은 등록 후 바꿀 수 없어요)" : ""}</p>

      <div class="field">
        <span class="lbl">거주 지역 <span class="opt">(선택 · 구 단위 · 비워 두면 비공개)</span></span>
        <div class="row2">
          <select class="select" id="pf-sido" aria-label="시·도">${optionList(SIDO_LIST.map(s => s[0]), sido, "선택 안 함")}</select>
          <input class="input" id="pf-district" type="text" maxlength="16" value="${esc(district)}" placeholder="예: 마포구">
        </div>
      </div>

      <div class="field">
        <label for="pf-job">직업군 <span class="opt">(대분류만 · 비워 두면 비공개)</span></label>
        <select class="select" id="pf-job">${optionList(JOB_FIELDS, job, "선택 안 함")}</select>
        <p class="hint mt6">회사 이름은 받지 않아요.</p>
      </div>
    </div>

    <div class="section-title">자기소개</div>
    <div class="card">
      <div class="field" style="margin-top:0;">
        <label for="pf-intro-short">한 줄 소개 <span class="opt">(목록에 보여요 · 60자 이내)</span></label>
        <input class="input" id="pf-intro-short" type="text" maxlength="60" value="${esc(introShort)}" placeholder="예) 주말엔 조용한 카페에서 책 읽는 걸 좋아해요.">
        <div class="char-count"><span id="pf-intro-short-count">${introShort.length}</span> / 60</div>
      </div>

      <div class="field">
        <label for="pf-interests">관심사 <span class="opt">(쉼표로 구분 · 최대 10개, 목록에는 앞 3개만)</span></label>
        <input class="input" id="pf-interests" type="text" value="${esc(interests)}" placeholder="예) 커피, 산책, 전시, 독서">
        <p class="hint mt6">한 개당 20자 이내. 예: #커피 #산책 #전시</p>
      </div>

      <div class="field">
        <label for="pf-values">가치관 <span class="opt">(쉼표로 구분 · 최대 5개 · 상세에서만 공개)</span></label>
        <input class="input" id="pf-values" type="text" value="${esc(values)}" placeholder="예) 안정, 솔직함, 서로의 시간 존중">
      </div>

      <div class="field">
        <label for="pf-dating">데이트 스타일 <span class="opt">(40자 이내 · 상세에서만 공개)</span></label>
        <input class="input" id="pf-dating" type="text" maxlength="40" value="${esc(datingStyle)}" placeholder="예) 주말 낮 데이트 · 전시 · 산책">
      </div>

      <div class="field">
        <label for="pf-intro-long">자기소개 전문 <span class="opt">(500자 이내 · 상세에서만 공개)</span></label>
        <textarea class="textarea" id="pf-intro-long" maxlength="500" placeholder="좋아하는 것, 평소 생활, 어떤 관계를 원하는지 편하게 적어 주세요.">${esc(introLong)}</textarea>
        <div class="char-count"><span id="pf-intro-long-count">${introLong.length}</span> / 500</div>
      </div>

      <div class="field">
        <label for="pf-saju-note">사주 단자 한마디 <span class="opt">(선택 · 200자 이내 · 상세에서만 공개)</span></label>
        <textarea class="textarea" id="pf-saju-note" maxlength="200" placeholder="예) 표현이 직설적인 편이지만 뒤끝은 없어요.">${esc(sajuNote)}</textarea>
        <div class="char-count"><span id="pf-saju-note-count">${sajuNote.length}</span> / 200</div>
      </div>
    </div>

    <div class="section-title">수락 시 공개할 연락 수단</div>
    <div class="card">
      <div class="seg-4">
        ${contactTypeBtns}
      </div>
      <div class="field">
        <label for="pf-contact-value">${esc(CONTACT_KIND_LABEL[contactType] || "연락 수단")} 값</label>
        <input class="input" id="pf-contact-value" type="text" maxlength="100" value="${esc(contactValue)}" placeholder="${esc(CONTACT_KIND_PLACEHOLDER[contactType] || "예) winterwood_k")}" autocomplete="off">
        <p class="hint mt6" id="pf-contact-hint">${esc(CONTACT_KIND_HINT[contactType] || "")}</p>
      </div>
      <div class="note note-soft mt10">
        <span>🔒</span>
        <span>연락처는 <b>서로 수락했을 때만</b> 공개돼요. 나중에 등록해도 돼요.</span>
      </div>
    </div>`;
}

/* ------------------------------------------------------------
 * 화면: 매칭 프로필 등록 + 공개 동의
 * ------------------------------------------------------------ */
function renderRegister() {
  S.screen = "register";
  S.profileEditing = false;
  prepareRegisterDefaults();
  if (!S.formContactType) S.formContactType = "kakao";
  syncChrome();
  const prefillNote = S.prefill
    ? `<div class="note note-ok mt10"><span>✨</span><span><b>외모 이상형 찾기 정보를 채워 뒀어요.</b> 확인하고 <b>닉네임</b>만 정해 주세요.</span></div>`
    : "";
  const loginNote = S.loginNotice
    ? `<div class="note note-ok mt10"><span>✓</span><span>${esc(S.loginNotice)}</span></div>`
    : "";
  const autoNote = !prefillNote && S.regPrefill && (S.regPrefill.gender || S.regPrefill.dob || S.regPrefill.time)
    ? `<div class="note note-soft mt10"><span>📝</span><span>전에 입력해 둔 사주 정보를 채워 뒀어요. 닉네임도 자동으로 정해 드렸어요 — 마음에 들면 그대로 <b>확인</b>만 눌러 주세요.</span></div>`
    : "";

  const consentHtml = CONSENTS.map(c => `
    <label class="check-item">
      <input type="checkbox" class="cb" id="c-${c.key}"${c.required ? " checked" : ""}>
      <span class="txt"><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></span>
    </label>
    <details class="consent-details">
      <summary>내용 보기</summary>
      <div class="consent-body">${esc(c.body)}</div>
    </details>`).join("");

  screenEl.innerHTML = `
    <h1>어떤 정보를 공개할까요?</h1>
    <p class="lead">프로필을 등록하면 내 사주에 맞는 인연이 목록에 보여요.</p>
    ${loginNote}
    ${prefillNote}
    ${autoNote}

    <div class="section-title">상대에게 이렇게 보여요</div>
    <div class="card plain preview-card">
      <div class="pcard-top">
        <div class="avatar el-earth" id="pv-avatar">?</div>
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name" id="pv-nick">닉네임</span>
            <span class="badge badge-ok">✓ 인증 완료</span>
          </div>
          <div class="pcard-meta" id="pv-meta">성별 · 띠 · 연령대</div>
        </div>
      </div>
      <div class="element-line" id="pv-element"><span class="el-dot" style="background:var(--earth)"></span>생년월일·태어난 시간을 넣으면 사주 요약이 계산돼요.</div>
      <div id="pv-charm"></div>
      <div class="chips mt10" id="pv-tags"><span class="chip">#관심사</span></div>
      <p class="hint mt10" id="pv-intro" style="color:var(--text-light);">"한 줄 소개가 여기에 보여요."</p>
    </div>

    <div class="section-title">프로필 입력</div>
    <form id="register-form" novalidate>
      ${profileFieldsHtml({ mode: "register", profile: null, details: null, priv: null })}

      <div class="note note-lock mt14">
        <span>🔒</span>
        <span>실명·정확한 생년월일·연락처는 공개되지 않아요.</span>
      </div>

      <div class="section-title">동의 (필수 4 · 선택 1)</div>
      <p class="hint" id="consent-auto-note">필수 동의 4가지는 확인한 것으로 체크되어 있어요. 원하지 않는 항목은 체크를 해제할 수 있어요.</p>
      <div class="card">
        ${consentHtml}
        <p class="hint mt10">공개 동의는 '내 프로필'에서 언제든 철회할 수 있어요.</p>
      </div>

      <div id="register-error" class="form-error hidden"></div>

      <button type="submit" class="btn mt14" id="register-submit">확인하고 매칭 시작하기</button>
    </form>

    <div class="note note-soft mt14">
      <span>🎁</span>
      <span>등록을 마치면 실제 멤버들과의 사주 궁합을 볼 수 있어요.</span>
    </div>
  `;
  bindPreviewInputs();
  bindDobField();
  bindNickField();
}

function readProfileForm() {
  const get = id => (document.getElementById(id)?.value || "").trim();
  const nickDraft = readNickDraft();
  const nick = nickDraft.finalNick;
  const nickName = nickDraft.name;
  const nickColor = nickDraft.color;
  const nickColorElement = nickDraft.el;
  const gender = S.formGender;
  const dob = get("pf-dob");
  const tob = get("pf-time");
  const sido = get("pf-sido");
  const district = get("pf-district");
  const job = get("pf-job");
  const introShort = get("pf-intro-short");
  const interests = parseTagInput(get("pf-interests"), 10);
  const values = parseTagInput(get("pf-values"), 5);
  const datingStyle = get("pf-dating");
  const introLong = get("pf-intro-long");
  const sajuNote = get("pf-saju-note");
  const contactType = S.formContactType || "kakao";
  const contactValue = get("pf-contact-value");
  return { nick, nickName, nickColor, nickColorElement, gender, dob, tob, sido, district, job, introShort, interests, values, datingStyle, introLong, sajuNote, contactType, contactValue };
}

function validateProfileForm(v, mode) {
  if (!v.nickName) return "색깔 뒤에 이름을 입력해 주세요.";
  if (v.nickName.length > 9) return "닉네임 이름은 9자 이내로 입력해 주세요. (색깔 포함 12자)";
  if (v.nick.length < 2 || v.nick.length > 12) return "닉네임은 색깔을 포함해 2~12자로 입력해 주세요.";
  if (!["male", "female"].includes(v.gender)) return "성별을 선택해 주세요.";
  if (mode !== "edit") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dob)) return "생년월일을 정확히 입력해 주세요.";
    const birthYear = Number(v.dob.slice(0, 4));
    if (birthYear < 1900 || birthYear > new Date().getFullYear()) return "생년월일을 정확히 입력해 주세요.";
    const age = calcAge(v.dob);
    if (age < 0) return "생년월일을 정확히 입력해 주세요.";
    if (age < 19) return "매칭은 만 19세 이상만 이용할 수 있어요.";
    if (!/^\d{2}:\d{2}$/.test(v.tob)) return "태어난 시간을 입력해 주세요. (24시간제)";
    const [hh, mm] = v.tob.split(":").map(Number);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return "태어난 시간을 정확히 입력해 주세요.";
  }
  if (v.district && !v.sido) return "거주 지역을 공개하려면 시·도를 함께 선택해 주세요.";
  if (v.district && v.district.length > 16) return "거주 지역(구 단위)은 16자 이내로 입력해 주세요.";
  if (v.introShort.length > 60) return "한 줄 소개는 60자 이내로 입력해 주세요.";
  if (v.interests.some(t => t.length > 20)) return "관심사 태그는 한 개당 20자 이내로 입력해 주세요.";
  if (v.values.some(t => t.length > 20)) return "가치관 태그는 한 개당 20자 이내로 입력해 주세요.";
  if (v.datingStyle.length > 40) return "데이트 스타일은 40자 이내로 입력해 주세요.";
  if (v.introLong.length > 500) return "자기소개 전문은 500자 이내로 입력해 주세요.";
  if (v.sajuNote.length > 200) return "사주 단자 한마디는 200자 이내로 입력해 주세요.";
  if (v.contactValue && v.contactValue.length > 100) return "연락 수단 값은 100자 이내로 입력해 주세요.";
  if (v.contactValue && !CONTACT_KINDS.includes(v.contactType)) return "연락 수단 종류를 선택해 주세요.";
  return "";
}

/* ------------------------------------------------------------
 * 로그인 방식 메타 — 카카오 로그인 연결 시 자동 반영을 위한 자리
 *  - 카카오 로그인(커스텀 토큰)은 친구 검색용 카카오톡 ID를 제공하지 않는다.
 *    받을 수 있는 것은 카카오 회원번호(kakao_id, 숫자)·닉네임·프로필 사진뿐이므로
 *    kakaoUserId/authProvider 만 기록하고, 카카오톡 ID(kakaoId·contacts.value)는 절대 자동으로 채우지 않는다.
 *  - 기존 Google·이메일·익명 로그인에는 authProvider 만 기록한다.
 * ------------------------------------------------------------ */
function resolveAuthProvider(user, claims) {
  if (!user) return "";
  const c = claims || {};
  if (c.provider === "kakao" || String(user.uid || "").indexOf("kakao:") === 0) return "kakao";
  if (user.isAnonymous) return "anonymous";
  const ids = (user.providerData || []).map(p => p && p.providerId).filter(Boolean);
  if (ids.indexOf("google.com") >= 0) return "google";
  if (ids.indexOf("password") >= 0) return "email";
  if (ids.indexOf("kakao.com") >= 0) return "kakao";
  return user.email ? "email" : "";
}
function resolveKakaoUserId(user, claims) {
  const c = claims || {};
  const uid = String((user && user.uid) || "");
  const raw = (c.kakao_id != null) ? String(c.kakao_id) : (uid.indexOf("kakao:") === 0 ? uid.slice(6) : "");
  return raw.replace(/[^0-9]/g, "").slice(0, 32);
}
function syncAuthMeta(user) {
  S.authProvider = resolveAuthProvider(user, S.authClaims);
  S.kakaoUserId = S.authProvider === "kakao" ? resolveKakaoUserId(user, S.authClaims) : "";
}
/* match_private 에 함께 저장할 메타(규칙 화이트리스트와 동일) — 없으면 아예 넣지 않는다(하위 호환) */
function privateContactMeta(contacts) {
  const meta = {};
  if (S.authProvider) meta.authProvider = S.authProvider;
  if (S.authProvider === "kakao" && S.kakaoUserId) meta.kakaoUserId = S.kakaoUserId;
  if (contacts && contacts.type === "kakao" && contacts.value) meta.kakaoId = contacts.value;
  return meta;
}
function stripPrivateMeta(priv) {
  if (!priv) return priv;
  const out = { ...priv };
  delete out.kakaoId; delete out.authProvider; delete out.kakaoUserId;
  return out;
}
function buildProfileDocsFromForm(v, sajuInfo) {
  const region = v.district && v.sido ? { sido: v.sido, district: v.district } : null;
  const jobField = v.job ? v.job : null;
  const contacts = v.contactValue ? { type: v.contactType, value: v.contactValue } : null;
  return {
    region, jobField, contacts,
    consent: {
      uid: S.user.uid,
      termsVersion: CONSENT_VERSION,
      privacyVersion: CONSENT_VERSION,
      publicProfile: { agreed: true, version: CONSENT_VERSION, at: serverTimestamp() },
      contactReveal: { agreed: true, version: CONSENT_VERSION, at: serverTimestamp() },
      adultConfirmed: true,
      marketing: { agreed: !!document.getElementById("c-marketing")?.checked, at: serverTimestamp() },
      updatedAt: serverTimestamp()
    },
    profile: {
      uid: S.user.uid,
      nickname: v.nick,
      gender: v.gender,
      zodiac: sajuInfo.zodiac,
      ageBand: sajuInfo.ageBand,
      region,
      jobField,
      introShort: v.introShort,
      tags: { interests: v.interests.slice(0, 3) },
      sajuSummary: sajuInfo.summary,
      contactKinds: contacts ? [contacts.type] : [],
      visibility: "public",
      status: "active",
      reportCount: 0,
      publishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastActiveAt: serverTimestamp()
    },
    details: {
      uid: S.user.uid,
      introLong: v.introLong,
      interests: v.interests,
      values: v.values,
      datingStyle: v.datingStyle,
      sajuNote: v.sajuNote,
      updatedAt: serverTimestamp()
    },
    priv: {
      uid: S.user.uid,
      birthDate: v.dob,
      birthTime: v.tob,
      contacts,
      ...privateContactMeta(contacts),
      updatedAt: serverTimestamp()
    }
  };
}

async function submitRegister(e) {
  e.preventDefault();
  const btn = document.getElementById("register-submit");
  setFormError("register-error", "");
  const v = readProfileForm();
  const err = validateProfileForm(v, "register");
  if (err) { setFormError("register-error", err); return; }
  const requiredKeys = ["privacy", "public", "contact", "adult"];
  const missing = requiredKeys.filter(k => !document.getElementById("c-" + k)?.checked);
  if (missing.length) { setFormError("register-error", "필수 동의 항목 4가지를 모두 체크해 주세요."); return; }

  let sajuInfo;
  try {
    sajuInfo = buildSajuSummaryFromInputs(v.dob, v.tob);
    if (!sajuInfo) throw new Error("no saju");
  } catch (e2) {
    console.error("saju calculation failed:", e2);
    setFormError("register-error", "사주 계산 중 문제가 생겼어요. 생년월일·태어난 시간을 확인해 주세요.");
    return;
  }

  const docs = buildProfileDocsFromForm(v, sajuInfo);
  const uid = S.user.uid;
  if (btn) { btn.disabled = true; btn.textContent = "저장 중..."; }
  const commitRegisterBatch = async (privDoc) => {
    const batch = writeBatch(db);
    batch.set(doc(db, "match_profiles", uid), docs.profile);
    batch.set(doc(db, "match_details", uid), docs.details);
    batch.set(doc(db, "match_private", uid), privDoc);
    if (!S.myCredit) addSignupCreditToBatch(batch, uid);
    await batch.commit();
  };
  try {
    // 1) 동의 기록 먼저 커밋(규칙에서 공개 동의를 확인)
    await setDoc(doc(db, "match_consents", uid), docs.consent);
    // 2) 프로필·상세·비공개·(무료 열람권이 없으면) 가입 무료 1장을 한 배치로
    try {
      await commitRegisterBatch(docs.priv);
    } catch (metaErr) {
      // 규칙이 아직 kakaoId/authProvider/kakaoUserId 를 허용하지 않는 환경이면 메타 없이 기존 형식으로 저장(하위 호환)
      const hasMeta = docs.priv && ("kakaoId" in docs.priv || "authProvider" in docs.priv || "kakaoUserId" in docs.priv);
      if (metaErr?.code !== "permission-denied" || !hasMeta) throw metaErr;
      console.warn("register meta fields rejected — retry without meta:", metaErr?.code);
      await commitRegisterBatch(stripPrivateMeta(docs.priv));
    }
    await loadMyData();
    S.regPrefill = null; S.regNick = ""; S.regNickTouched = false; S.loginNotice = "";
    showToast("매칭 프로필이 공개됐어요 · 이제 인연을 만나 보세요", 3200);
    clearMatchingPrefill();
    S.formGender = "";
    await renderList();
  } catch (e3) {
    console.error("register failed:", e3);
    const code = e3?.code || "";
    let msg = "저장에 실패했어요. 잠시 후 다시 시도해 주세요.";
    if (code === "permission-denied") msg = "저장 권한이 거부됐어요. 잠시 후 다시 시도하거나 문의해 주세요.";
    else if (code === "already-exists") msg = "이미 등록된 정보가 있어요. 새로고침 후 다시 시도해 주세요.";
    setFormError("register-error", msg);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "확인하고 매칭 시작하기"; }
  }
}

/* ------------------------------------------------------------
 * 등록 화면 미리보기 갱신
 * ------------------------------------------------------------ */
function bindPreviewInputs() {
  const ids = ["pf-dob", "pf-time", "pf-sido", "pf-district", "pf-job", "pf-intro-short", "pf-interests"];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", updateRegPreview);
      el.addEventListener("change", updateRegPreview);
    }
  });
  updateRegPreview();
}
function bindNickField() {
  const el = document.getElementById("pf-nick");
  if (!el || el.dataset.nickBound) return;
  el.dataset.nickBound = "1";
  const remember = () => { S.regNick = el.value.trim(); S.regNickTouched = true; updateRegPreview(); };
  el.addEventListener("input", remember);
  el.addEventListener("change", remember);
  updateRegPreview();
}
function updateRegPreview() {
  const nickDraft = updateNickFields();
  const pvNick = document.getElementById("pv-nick");
  if (!pvNick) return;
  const v = readProfileForm();
  pvNick.textContent = v.nick || (nickDraft?.name ? `${NICK_COLOR_PLACEHOLDER} ${nickDraft.name}` : "닉네임");
  const parts = [];
  if (v.gender) parts.push(v.gender === "male" ? "남성" : "여성");
  let previewCharm = null;
  if (v.dob && v.tob) {
    try {
      const info = buildSajuSummaryFromInputs(v.dob, v.tob);
      if (info) {
        if (info.zodiac) parts.push(info.zodiac);
        if (info.ageBand) parts.push(info.ageBand);
        const pvAvatar = document.getElementById("pv-avatar");
        const el = info.summary.primaryElement;
        if (pvAvatar) {
          pvAvatar.className = `avatar ${ELEMENT_CLASS[el]}`;
          pvAvatar.textContent = ELEMENT_HAN[el];
        }
        const pvElement = document.getElementById("pv-element");
        if (pvElement) {
          const lacking = info.summary.lackingElement;
          pvElement.innerHTML = `<span class="el-dot" style="background:${ELEMENT_COLOR[el]}"></span>일간 ${esc(info.summary.dS)}·${el}(${ELEMENT_HAN[el]}) · ${esc(lacking)}(${ELEMENT_HAN[lacking]})이 가장 적어요`;
        }
        previewCharm = calcAppearancePopularity(info.summary, { palja: info.palja });
      }
    } catch (e) { /* ignore preview errors */ }
  }
  const pvCharm = document.getElementById("pv-charm");
  if (pvCharm) {
    pvCharm.innerHTML = previewCharm
      ? `<div class="charm-row"><span class="charm-chip charm-look">✨ 인상 <b>${esc(previewCharm.headline || "—")}</b></span><span class="charm-chip charm-pop">💫 호감 <b>${esc(previewCharm.popGrade)}</b></span></div>
         <p class="hint mt6" style="color:var(--text-light);">사주 근거: ${esc(previewCharm.headline)}</p>`
      : "";
  }
  if (v.sido && v.district) parts.push(`${regionShort(v.sido)} ${v.district}`);
  if (v.job) parts.push(v.job);
  const pvMeta = document.getElementById("pv-meta");
  if (pvMeta) pvMeta.textContent = parts.join(" · ") || "성별 · 띠 · 연령대";
  const pvIntro = document.getElementById("pv-intro");
  if (pvIntro) pvIntro.textContent = `"${v.introShort || "한 줄 소개가 여기에 보여요."}"`;
  const pvTags = document.getElementById("pv-tags");
  if (pvTags) {
    const tags = v.interests.slice(0, 3);
    pvTags.innerHTML = tags.length ? tags.map(t => `<span class="chip">#${esc(t)}</span>`).join("") : `<span class="chip">#관심사</span>`;
  }
}

/* ------------------------------------------------------------
 * 화면: 매칭 목록
 * ------------------------------------------------------------ */
async function renderList() {
  if (!S.myProfile) { renderRegister(); return; }
  S.screen = "list";
  syncChrome();
  if (S.myProfile.visibility !== "public") {
    screenEl.innerHTML = `
      <h1>내 프로필이 비공개예요</h1>
      <p class="lead">지금은 매칭 목록에 보이지 않고, 다른 분의 프로필도 볼 수 없어요.</p>
      <div class="card mt14">
        <p class="hint">다시 공개하면 목록에 나타나고 매칭 요청을 주고받을 수 있어요.</p>
        <button type="button" class="btn mt14" data-action="go-tab" data-tab="profile">내 프로필에서 다시 공개하기</button>
      </div>`;
    return;
  }
  screenEl.innerHTML = loadingHtml("오늘 나와 잘 맞는 인연을 찾는 중이에요…");
  try {
    const targetGender = S.myProfile.gender === "male" ? "female" : "male";
    // 궁합 점수는 클라이언트에서 계산하는 값이라 Firestore orderBy로 정렬할 수 없다.
    // limit(24)로 일부만 받으면 문서 ID 순 임의의 24명 중에서만 정렬되어 궁합 높은 회원이 누락될 수 있으므로,
    // 공개·활성 이성 회원 전체를 페이지(limit 30 + startAfter)로 읽어 궁합을 계산한 뒤 상위 LIST_LIMIT명만 유지한다.
    const fetched = await fetchAllListProfiles(targetGender);
    const now = Date.now();
    S.candidates = collectListCandidates(fetched);
    // 목록을 새로 불러오면 추천 덱을 상위 10명부터 다시 보여 준다(광고 해금 상태 초기화).
    S.listDeckIndex = 0;
    S.moreVisible.list = AD_MORE_CONFIG.initialCount;
    // 받은 요청 배너용 요청자 프로필 (실패해도 무시)
    await Promise.all(pendingReceived().map(r => ensureProfile(r.fromUid)));
    paintList();
  } catch (e) {
    console.error("list load failed:", e);
    let msg = "목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
    if (e?.code === "permission-denied") msg = "목록을 불러올 권한이 없어요. 로그인 인증·프로필 공개 상태를 확인해 주세요.";
    screenEl.innerHTML = `
      <h1>목록을 불러오지 못했어요</h1>
      <div class="note note-warn mt14"><span>⚠️</span><span>${esc(msg)}</span></div>
      <button type="button" class="btn mt14" data-action="go-tab" data-tab="list">다시 시도</button>`;
  }
}

/* 받아 온 프로필 문서들로 매칭 후보를 계산·정렬하고 궁합 상위 LIST_LIMIT명만 남긴다.
 *  - 본인·차단 상대·궁합 계산 불가 프로필은 건너뛰고, 전체 후보 중 점수(overall) 내림차순,
 *    동점이면 최근 활동순으로 정렬한 뒤 상위 24명만 유지한다.
 *  - 통과한 프로필은 S.profiles 캐시에 최신 내용으로 갱신한다. */
function collectListCandidates(fetched) {
  const list = [];
  (fetched || []).forEach(d => {
    const p = { ...d };
    if (!p.uid || p.uid === S.user.uid) return;
    if (S.blocks.has(p.uid)) return;
    const compat = computeCompat(S.myProfile.sajuSummary, p.sajuSummary);
    if (!compat) return;
    S.profiles[p.uid] = p;
    list.push({ profile: p, compat });
  });
  list.sort((a, b) => {
    if (b.compat.overall !== a.compat.overall) return b.compat.overall - a.compat.overall;
    return (toMs(b.profile.lastActiveAt) || 0) - (toMs(a.profile.lastActiveAt) || 0);
  });
  if (list.length > LIST_LIMIT) list.length = LIST_LIMIT;
  return list;
}

/* 목록 화면의 현재 상태(후보 순위·점수·활동시각 + 요청 목록)를 비교하기 위한 서명 문자열 */
function listStateSignature(candidates, requests) {
  const c = (candidates || [])
    .map(x => `${x.profile.uid}:${x.compat.overall}:${toMs(x.profile.lastActiveAt) || 0}`)
    .join(",");
  const r = (requests || [])
    .map(x => `${x.id}:${x.status}:${x.fromUid}:${x.toUid}`)
    .sort()
    .join(",");
  return `${c}||${r}`;
}

/* 매칭 목록 화면에 머무는 동안 60초마다 + 탭이 다시 보일 때/창에 포커스될 때 조용히 다시 불러온다.
 *  - 목록 화면을 벗어나면 syncChrome() 이 stopListAutoRefresh() 를 호출해 타이머·이벤트를 정리한다. */
function syncListAutoRefresh() {
  const eligible = S.screen === "list" && !!S.user && !!S.myProfile && S.myProfile.visibility === "public";
  if (eligible) startListAutoRefresh();
  else stopListAutoRefresh();
}
function onListAutoVisible() {
  if (!document.hidden) refreshListCandidatesQuietly();
}
function onListAutoFocus() {
  refreshListCandidatesQuietly();
}
function startListAutoRefresh() {
  if (listAutoRefreshTimer) return;
  listAutoRefreshTimer = setInterval(() => {
    if (!document.hidden) refreshListCandidatesQuietly();
  }, LIST_AUTO_REFRESH_MS);
  document.addEventListener("visibilitychange", onListAutoVisible);
  window.addEventListener("focus", onListAutoFocus);
}
function stopListAutoRefresh() {
  if (listAutoRefreshTimer) { clearInterval(listAutoRefreshTimer); listAutoRefreshTimer = null; }
  document.removeEventListener("visibilitychange", onListAutoVisible);
  window.removeEventListener("focus", onListAutoFocus);
}

/* 조용한 목록 갱신: 후보(상위 24명)와 요청 목록을 다시 읽고, 실제로 바뀐 경우에만 화면을 다시 그린다.
 *  - 바뀌지 않았으면 아무것도 그리지 않아 깜박임이 없다.
 *  - 다시 그릴 때는 현재 스크롤 위치와 덱 인덱스(S.listDeckIndex)·더보기 해금 상태(S.moreVisible.list)를 유지한다. */
async function refreshListCandidatesQuietly() {
  if (listAutoRefreshBusy) return;
  if (S.screen !== "list") { stopListAutoRefresh(); return; }
  if (!S.user || !S.myProfile || S.myProfile.visibility !== "public") return;
  const uid = S.user.uid;
  const targetGender = S.myProfile.gender === "male" ? "female" : "male";
  listAutoRefreshBusy = true;
  try {
    const [fetched, reqSnap] = await Promise.all([
      fetchAllListProfiles(targetGender),
      getDocs(query(collection(db, "match_requests"), where("members", "array-contains", uid)))
    ]);
    if (S.screen !== "list" || !S.user || S.user.uid !== uid) return;
    const nextCandidates = collectListCandidates(fetched);
    const nextRequests = [];
    reqSnap.forEach(d => nextRequests.push({ id: d.id, ...d.data() }));
    const before = listStateSignature(S.candidates, S.requests);
    const after = listStateSignature(nextCandidates, nextRequests);
    if (before === after) return;
    S.candidates = nextCandidates;
    S.requests = nextRequests;
    // 받은 요청 배너용 요청자 프로필 (실패해도 무시)
    await Promise.all(pendingReceived().map(r => ensureProfile(r.fromUid))).catch(() => {});
    if (S.screen !== "list") return;
    const sx = window.scrollX || 0;
    const sy = window.scrollY || 0;
    paintList();
    if (window.scrollX !== sx || window.scrollY !== sy) window.scrollTo(sx, sy);
  } catch (e) {
    console.warn("list auto-refresh skipped:", e?.code || e);
  } finally {
    listAutoRefreshBusy = false;
  }
}

/* 매칭 목록용 공개·활성 이성 회원 전체 조회.
 *  - 모든 페이지에 동일한 세 where 조건(visibility=public, status=active, gender=대상)을 걸고
 *    firestore.rules 제약(limit ≤ 30)에 맞춰 limit(30) + startAfter(마지막 문서) 커서로 순회한다.
 *  - 한 페이지가 30개 미만이면 끝, 안전 상한은 20페이지 / 600명. */
async function fetchAllListProfiles(targetGender) {
  const out = [];
  let cursor = null;
  for (let page = 0; page < LIST_FETCH_MAX_PAGES && out.length < LIST_FETCH_MAX_DOCS; page++) {
    const constraints = [
      where("visibility", "==", "public"),
      where("status", "==", "active"),
      where("gender", "==", targetGender)
    ];
    if (cursor) constraints.push(startAfter(cursor));
    constraints.push(limit(LIST_FETCH_PAGE_SIZE));
    const snap = await getDocs(query(collection(db, "match_profiles"), ...constraints));
    snap.forEach(d => {
      if (out.length < LIST_FETCH_MAX_DOCS) out.push({ id: d.id, ...d.data() });
    });
    if (snap.docs.length < LIST_FETCH_PAGE_SIZE) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return out;
}

function listDeckCardHtml(c, idx) {
  const p = c.profile;
  const uid = p.uid;
  const compat = c.compat;
  const valid = viewIsValid(uid);
  const req = requestBetween(uid);
  const balance = S.myCredit?.balance ?? 0;
  let reqBadges = "";
  let reqNote = "";
  let extraBtn = "";
  if (req) {
    if (req.status === "pending" && req.fromUid === uid) {
      reqBadges = `<span class="badge badge-warn">💌 나에게 요청</span>`;
      reqNote = `<div class="note note-warn mt10" style="padding:8px 10px;"><span>💌</span><span><b>이 분이 나에게 매칭 요청을 보냈어요.</b></span></div>`;
    } else if (req.status === "pending" && req.fromUid === S.user.uid) {
      reqBadges = `<span class="badge badge-soft">요청 보냄</span>`;
    } else if (req.status === "accepted") {
      reqBadges = `<span class="badge badge-ok">연락처 교환 가능</span>`;
      extraBtn = `<button type="button" class="btn btn-soft mt10" data-action="open-contact" data-id="${esc(req.id)}">연락처 교환 보기</button>`;
    }
  }
  const activeBadge = (() => {
    const ms = toMs(p.lastActiveAt);
    if (ms && Date.now() - ms < 3 * 86400000) return `<span class="badge badge-soft">${esc(relTime(p.lastActiveAt))} 활동</span>`;
    return "";
  })();
  let costSub;
  if (!SHOW_PAID_UI) costSub = valid ? "다시 보기 · 무료" : "무료로 보기";
  else if (valid) costSub = "다시 보기 · 무료";
  else if (balance > 0) costSub = ((S.myCredit?.lifetimeUsed || 0) === 0) ? "첫 열람권 1장 무료" : "열람권 1장 사용";
  else costSub = "열람권 필요 · 충전 곧 오픈";
  return `
    <article class="card deck-card member-card" data-uid="${esc(uid)}">
      ${appearanceFigureHtml(p.sajuSummary, p.gender, p.nickname, { eager: idx === 0 })}
      <div class="deck-card-head">
        <span class="pcard-name deck-name">${esc(p.nickname || "이름 없음")}</span>
        <span class="badge badge-ok">✓ 인증 완료</span>
        ${activeBadge}${reqBadges}
      </div>
      ${charmChipsHtml(charmForProfile(p))}
      ${deckGradeRowHtml(p)}
      <div class="deck-scores" aria-label="궁합 요약">
        <div class="ds-cell main"><span>전체</span><b>${compat.overall}<small>%</small></b></div>
        <div class="ds-cell"><span>성격</span><b>${compat.personality}<small>%</small></b></div>
        <div class="ds-cell"><span>재물</span><b>${compat.wealth}<small>%</small></b></div>
        <div class="ds-cell"><span>은밀한 궁합</span><b>${compat.sexual}<small>%</small></b></div>
      </div>
      ${reqNote}
      <div class="locked-row deck-locked">
        <span>🔒</span>
        <span class="sk"><span class="bar" style="display:block; width:100%;"></span><span class="bar" style="display:block;"></span></span>
        <span class="lock-label">상세 정보 잠금</span>
      </div>
      <p class="hint deck-lock-hint">자기소개 전문·지역·직업군·가치관·관심사·사주 단자·상세 해석은 열람 후에 보여요.</p>
      ${extraBtn}
      <button type="button" class="btn mt10 deck-cta" data-action="open-detail" data-uid="${esc(uid)}">상세 정보·궁합 해석 열람하기 <span class="sub">· ${esc(costSub)}</span></button>
      ${valid ? `<p class="hint center mt6">30일 내 무료 재열람 (~${esc(fmtKst(S.views[uid].reViewUntil, false))})</p>` : (SHOW_PAID_UI ? `<p class="hint center mt6">인증 완료 · 열람권 ${balance}장 보유</p>` : `<p class="hint center mt6">인증 완료</p>`)}
    </article>`;
}

function paintList() {
  if (S.screen !== "list") return;
  syncChrome();
  const all = S.candidates || [];
  const balance = S.myCredit?.balance ?? 0;
  const received = pendingReceived().sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0));
  const sentPendingCount = pendingSent().length;

  let receivedBanner = "";
  if (received.length) {
    const r = received[0];
    const rp = S.profiles[r.fromUid];
    const comp = rp ? computeCompat(S.myProfile.sajuSummary, rp.sajuSummary) : null;
    receivedBanner = `
      <button type="button" class="card plain mt14" data-action="go-tab" data-tab="requests" style="display:flex; align-items:center; gap:10px; text-align:left; background:#fffbeb; border-color:#fde68a; width:100%; cursor:pointer;">
        <span style="font-size:1.2rem;">💌</span>
        <span style="flex:1; min-width:0;">
          <b style="font-size:0.84rem; display:block;">받은 매칭 요청 ${received.length}건</b>
          <span class="tiny" style="display:block;">${esc(rp?.nickname || "상대")} 님${comp ? ` · 궁합 ${comp.overall}%` : ""} · 확인·수락은 무료</span>
        </span>
        <span class="badge badge-dark">확인</span>
      </button>`;
  }

  const creditBar = SHOW_PAID_UI ? `
    <div class="credit-bar">
      <div>
        <div class="k">내 열람권</div>
        <div class="v">${balance}장 <small>${balance > 0 ? ((S.myCredit?.lifetimeUsed || 0) === 0 ? "첫 1명 무료" : "") : "충전 곧 오픈"}</small></div>
      </div>
      <button type="button" class="pill" data-action="go-tab" data-tab="requests">💌 받은 요청 ${received.length}건 · 보낸 요청 ${sentPendingCount}건</button>
    </div>` : `<div style="display:flex; justify-content:flex-end;"><button type="button" class="pill" data-action="go-tab" data-tab="requests">💌 받은 요청 ${received.length}건 · 보낸 요청 ${sentPendingCount}건</button></div>`;

  const creditGuide = SHOW_PAID_UI ? `
    <div class="section-title">열람권</div>
    <div class="card plain">
      <p class="hint">가입하면 <b>1장 무료</b> · 상세 궁합 리포트 1명 열람에 1장 · 같은 상대는 30일 무료 재열람</p>
    </div>` : "";

  // ── 통합 스와이프 덱: 샘플 + 실제 공개 회원(있을 때만) + 미인증 후보를 궁합 점수(overall) 내림차순으로 합쳐 상위 10명만 먼저 보여 준다 ──
  const basis = getSampleBasis();
  const deck = buildListDeckHtml(basis);
  const countNote = deck ? "궁합 높은 순 TOP 10 · 좌우로 넘겨 보세요" : "";

  screenEl.innerHTML = `
    ${creditBar}
    <h1 class="mt18">오늘 나와 잘 맞는 인연</h1>
    <p class="lead">궁합 점수가 높은 인연부터 차례대로 보여 드려요. 마음에 드는 인연을 찾아 보세요.</p>
    ${myCharmCardHtml(basis)}
    ${myNobleHtml(basis)}
    ${receivedBanner}
    <div class="section-title">오늘의 추천 인연 <span class="cnt">${countNote}</span></div>
    ${deck || `<div class="empty-box"><span class="big">💞</span>지금 보여 드릴 인연을 준비하고 있어요. 잠시 후 다시 확인해 주세요.</div>`}
    <div class="note note-lock mt10">
      <span>🔒</span>
      <span>카드를 누르면 상세 프로필과 사주 궁합 해석을 볼 수 있어요.</span>
    </div>
    <p class="hint center mt10">샘플 궁합 리포트가 궁금하면 <button type="button" class="link-btn" data-action="open-sample-best">샘플 궁합 리포트 무료로 보기</button></p>
    ${creditGuide}
    <p class="hint center mt14">목록의 점수는 내 사주와 비교한 참고용 궁합이에요.</p>`;
}

/* ------------------------------------------------------------
 * 화면: 상세 (열람 전 확인 / 열람 후 상세 리포트)
 * ------------------------------------------------------------ */
async function renderDetail(uid, opts = {}) {
  if (!uid) { renderList(); return; }
  S.screen = "detail";
  S.targetUid = uid;
  syncChrome();
  screenEl.innerHTML = loadingHtml("프로필을 불러오는 중이에요…");

  const target = await fetchProfileFresh(uid);
  if (!target) {
    screenEl.innerHTML = `
      <h1>볼 수 없는 프로필이에요</h1>
      <p class="lead">비공개로 전환됐거나 차단된 상대일 수 있어요.</p>
      <button type="button" class="btn btn-ghost mt14" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>`;
    return;
  }

  let view = null;
  try {
    const vs = await getDoc(doc(db, "match_views", `${S.user.uid}_${uid}`));
    if (vs.exists()) { view = { id: vs.id, ...vs.data() }; S.views[uid] = view; }
  } catch (e) { console.warn("view fetch failed:", e?.code || e); }
  const canView = view && (toMs(view.reViewUntil) || 0) > Date.now();
  const compat = computeCompat(S.myProfile.sajuSummary, target.sajuSummary);

  if (!canView) {
    paintDetailPreView(target, compat);
    return;
  }

  // 열람 후: 상세 문서 읽기 (30일 유효한 열람 기록이 있어야 규칙에서 허용)
  let detail = null;
  try {
    const ds = await getDoc(doc(db, "match_details", uid));
    if (ds.exists()) detail = ds.data();
  } catch (e) {
    console.warn("detail fetch failed:", e?.code || e);
  }
  if (!detail) {
    screenEl.innerHTML = `
      <h1>상세 정보를 불러올 수 없어요</h1>
      <p class="lead">상대가 비공개로 전환했거나, 내 프로필이 비공개 상태일 수 있어요.</p>
      <button type="button" class="btn btn-ghost mt14" data-action="go-tab" data-tab="profile">내 프로필 확인</button>
      <button type="button" class="btn mt10" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>`;
    return;
  }
  paintDetailFull(target, detail, compat, opts);
}

function detailHeaderCardHtml(target, compat, headline = "") {
  return `
    <div class="card mt10">
      ${appearanceFigureHtml(target.sajuSummary, target.gender, target.nickname, { cls: "face-detail", eager: true })}
      ${headline ? `<p class="detail-headline">${esc(headline)}</p>` : ""}
      <div class="pcard-top">
        ${avatarHtml(target.sajuSummary?.primaryElement, "avatar-lg")}
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name" style="font-size:1.15rem;">${esc(target.nickname)}</span>
            <span class="badge badge-ok">✓ 인증 완료</span>
          </div>
          <div class="pcard-meta">${esc(profileMetaLine(target))}</div>
          <div class="element-line" style="margin-top:4px;"><span class="el-dot" style="background:${ELEMENT_COLOR[target.sajuSummary?.primaryElement] || "var(--earth)"}"></span>일간 ${esc(target.sajuSummary?.dS || "")}·${esc(target.sajuSummary?.primaryElement || "")} · ${esc(target.sajuSummary?.dominantTenGod || "")}이 강한 편</div>
        </div>
      </div>
      ${scoreRowHtml(compat)}
      ${elementLineHtml(S.myProfile.sajuSummary, target.sajuSummary)}
    </div>`;
}

function paintDetailPreView(target, compat) {
  const balance = S.myCredit?.balance ?? 0;
  const canAfford = balance > 0;
  const paidConfirm = canAfford ? `
      <div class="card mt14" style="border-color:var(--accent); box-shadow:0 18px 40px -18px rgba(15,23,42,.45);">
        <h2 class="center">열람권 1장을 사용할까요?</h2>
        <p class="hint center mt6">'${esc(target.nickname)}' 님의 <b>상세 프로필</b>과 <b>사주 궁합 리포트</b>를 열어요.</p>
        <div class="credit-bar light mt14">
          <div><div class="k">사용 전</div><div class="v">열람권 ${balance}장</div></div>
          <div style="color:var(--text-soft);">→</div>
          <div style="text-align:right;"><div class="k">사용 후</div><div class="v">${balance - 1}장</div></div>
        </div>
        <p class="hint center mt10">같은 상대는 30일 동안 무료로 다시 볼 수 있어요.</p>
        <div class="btn-row mt14">
          <button type="button" class="btn btn-ghost" data-action="go-tab" data-tab="list">취소</button>
          <button type="button" class="btn" style="flex:2;" data-action="spend-credit" data-uid="${esc(target.uid)}">열람하기 · 1장</button>
        </div>
      </div>` : `
      <div class="card mt14">
        <h2>열람권을 다 썼어요</h2>
        <p class="hint mt6">추가 열람권 충전은 곧 열려요. 같은 상대는 30일 동안 무료로 다시 볼 수 있어요.</p>
        <button type="button" class="btn mt14" disabled>충전 곧 오픈</button>
        <button type="button" class="btn btn-ghost mt10" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>
      </div>`;
  const confirmCard = SHOW_PAID_UI ? paidConfirm : (canAfford ? `
      <div class="card mt14" style="border-color:var(--accent); box-shadow:0 18px 40px -18px rgba(15,23,42,.45);">
        <h2 class="center">사주 궁합 리포트를 열어 볼까요?</h2>
        <p class="hint center mt6">'${esc(target.nickname)}' 님의 <b>상세 프로필</b>과 <b>사주 궁합 리포트</b>를 확인해요.</p>
        <div class="btn-row mt14">
          <button type="button" class="btn btn-ghost" data-action="go-tab" data-tab="list">취소</button>
          <button type="button" class="btn" style="flex:2;" data-action="spend-credit" data-uid="${esc(target.uid)}">무료로 보기</button>
        </div>
      </div>` : `
      <div class="card mt14">
        <h2>지금은 여기까지예요</h2>
        <p class="hint mt6">새 인연이 등록되면 다시 확인해 보세요. 같은 상대의 리포트는 30일 동안 무료로 다시 볼 수 있어요.</p>
        <button type="button" class="btn btn-ghost mt10" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>
      </div>`);

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="go-tab" data-tab="list">← 목록</button>
      <span class="state-flag">열람 전 · 미리보기</span>
    </div>
    ${detailHeaderCardHtml(target, compat, compat ? headerScoreLabel(compat.overall) : "")}

    <div class="card mt14">
      <h3>궁합 리포트에서 볼 수 있는 내용</h3>
      <ul class="advice-list mt10">
        <li><b>성격·재물·은밀한 궁합 사주 해석</b> — 일간 관계·재성/식상 보완·일지 관계를 근거로 각 항목이 왜 잘 맞는지 풀이</li>
        <li><b>사주 궁합 상세 리포트</b> — 오행 밸런스, 상대 성향 분석, 관계 조언, 대화 주제, 주의할 점</li>
        <li><b>상대 상세 프로필</b> — 자기소개 전문, 가치관, 데이트 스타일, 관심사 전체, 사주 단자</li>
      </ul>
      <div class="locked-row">
        <span>🔒</span>
        <span class="sk"><span class="bar" style="display:block; width:100%;"></span><span class="bar" style="display:block;"></span></span>
        <span class="lock-label">상세 리포트 · 사주 단자</span>
      </div>
    </div>

    ${confirmCard}

    <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;
}

function elementBarsHtml(label, counts, dim) {
  const safe = counts || {};
  const max = Math.max(4, ...ELEMENTS.map(e => Number(safe[e] || 0)));
  const rows = ELEMENTS.map(e => {
    const n = Number(safe[e] || 0);
    const w = Math.round((n / max) * 100);
    return `<div class="ebar-row"><span class="ebar-label ${ELEMENT_CLASS[e]}">${e}</span><span class="ebar-bg"><span class="ebar-fill${e === "금" ? " is-metal" : ""}" style="width:${w}%; background:${ELEMENT_COLOR[e]};"></span></span><span class="ebar-num">${n}</span></div>`;
  }).join("");
  return `<div class="${dim ? "ebar-me" : ""}"><div class="bar-head">${esc(label)}</div>${rows}</div>`;
}

function paintDetailFull(target, detail, compat, opts) {
  const report = buildReport(S.myProfile.sajuSummary, target.sajuSummary, target, detail);
  if (!report) { paintDetailPreView(target, compat || {}); return; }
  const justSpent = !!opts.justSpent;
  const balance = S.myCredit?.balance ?? 0;
  const req = requestBetween(target.uid);
  const elig = requestEligibility(target.uid);

  let actionHtml = "";
  if (req && req.status === "accepted") {
    actionHtml = `
      <div class="note note-ok mt10"><span>🎉</span><span><b>서로 수락한 인연이에요.</b> 연락처 교환 화면에서 서로의 연락 수단을 확인할 수 있어요.</span></div>
      <button type="button" class="btn mt10" data-action="open-contact" data-id="${esc(req.id)}">연락처 교환 보기</button>`;
  } else if (req && req.status === "pending" && req.fromUid === S.user.uid) {
    actionHtml = `
      <div class="note note-soft mt10"><span>💌</span><span><b>요청을 보냈어요.</b> ${esc(relTime(req.createdAt))} 보냄 · 상대가 수락하면 이 화면에서 연락처가 열려요.</span></div>
      <div class="btn-row mt10">
        <button type="button" class="btn btn-ghost" data-action="request-withdraw" data-id="${esc(req.id)}">요청 취소</button>
        <button type="button" class="btn" disabled>수락 대기 중</button>
      </div>`;
  } else if (req && req.status === "pending" && req.fromUid === target.uid) {
    actionHtml = `
      <div class="note note-warn mt10"><span>💌</span><span><b>${esc(target.nickname)} 님이 나에게 매칭 요청을 보냈어요.</b> 수락하면 연락처가 열려요.</span></div>
      <div class="btn-row mt10">
        <button type="button" class="btn btn-ghost" data-action="request-decline" data-id="${esc(req.id)}">거절</button>
        <button type="button" class="btn" style="flex:2;" data-action="request-accept" data-id="${esc(req.id)}">수락하고 연락처 교환</button>
      </div>`;
  } else if (elig.ok) {
    actionHtml = `<button type="button" class="btn mt10" data-action="request-open" data-uid="${esc(target.uid)}">매칭 요청 보내기 <span class="sub">· 무료</span></button>`;
  } else {
    actionHtml = `<div class="note note-soft mt10"><span>ℹ️</span><span>${esc(elig.reason)}</span></div>`;
  }

  const myNick = S.myProfile?.nickname || "나";
  const barMe = elementBarsHtml(`나 · ${myNick}`, S.myProfile.sajuSummary.elementCounts, true);
  const barOther = elementBarsHtml(target.nickname, target.sajuSummary.elementCounts, false);

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="go-tab" data-tab="list">← 목록</button>
      <span class="state-flag after">${justSpent ? "열람 완료" : "30일 내 재열람 무료"}</span>
    </div>

    ${justSpent ? (SHOW_PAID_UI ? `<div class="toast mt10"><span>✓</span><span>열람권 1장을 사용했어요 · 남은 열람권 ${balance}장</span></div>` : `<div class="toast mt10"><span>✓</span><span>사주 궁합 리포트를 열었어요</span></div>`) : `<div class="note note-soft mt10"><span>♻️</span><span>이미 본 상대라 <b>다시 보기는 무료</b>예요. (~${esc(fmtKst(S.views[target.uid]?.reViewUntil, false))}까지)</span></div>`}

    ${detailHeaderCardHtml(target, report.compat, report.headline)}

    <!-- 상세 정보는 모두 초기 접힘 상태의 버튼형 아코디언(①~⑦) — 버튼을 눌러 하나씩 펼쳐 본다 -->
    <div id="noble-detail" class="noble-detail-block"></div>

    <div class="note note-lock mt14">
      <span>🔒</span>
      <span>연락처는 서로 매칭 요청을 수락하면 열려요.</span>
    </div>

    ${actionHtml}

    <div class="btn-row mt14">
      <button type="button" class="btn btn-ghost btn-sm" data-action="report-open" data-uid="${esc(target.uid)}" data-request-id="">신고</button>
      <button type="button" class="btn btn-outline-danger btn-sm" data-action="block-user" data-uid="${esc(target.uid)}" data-after="list">차단</button>
    </div>
    <button type="button" class="btn btn-ghost mt10" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>

    <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;

  mountNobleDetail("noble-detail", {
    target,
    targetNoble: nobleForProfile(target),
    myNoble: nobleForBasis(getSampleBasis()),
    myName: myNick,
    myCharm: myCharmResult(),
    report,
    barMe,
    barOther,
    profileHtml: matchProfileBodyHtml(detail, { introLabel: "자기소개", fallback: "아직 자기소개를 작성하지 않았어요." })
  });
}

async function spendAndOpenDetail(uid) {
  const balance = S.myCredit?.balance ?? 0;
  if (balance < 1) { showToast(SHOW_PAID_UI ? "열람권이 부족해요" : "지금은 이 리포트를 열 수 없어요"); await renderDetail(uid); return; }
  const btn = document.querySelector('[data-action="spend-credit"]');
  if (btn) { btn.disabled = true; btn.textContent = "열람하는 중..."; }
  try {
    const target = S.profiles[uid] || await fetchProfileFresh(uid);
    const nickname = target?.nickname || "상대";
    const viewId = `${S.user.uid}_${uid}`;
    const batch = writeBatch(db);
    batch.update(doc(db, "match_credits", S.user.uid), {
      balance: balance - 1,
      lifetimeUsed: (S.myCredit?.lifetimeUsed || 0) + 1,
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, "match_views", viewId), {
      viewer: S.user.uid,
      target: uid,
      firstViewedAt: serverTimestamp(),
      reViewUntil: Timestamp.fromMillis(Date.now() + REVIEW_WINDOW_MS),
      creditsSpent: 1
    });
    batch.set(doc(db, "match_credit_ledger", `${S.user.uid}_spend1`), {
      uid: S.user.uid,
      type: "view_spend",
      amount: -1,
      balanceAfter: balance - 1,
      reason: `상세 열람 · ${nickname}`.slice(0, 60),
      relatedId: viewId,
      createdAt: serverTimestamp()
    });
    await batch.commit();
    await loadMyData();
    showToast(SHOW_PAID_UI ? `열람권 1장을 사용했어요 · 남은 열람권 ${S.myCredit?.balance ?? 0}장` : "사주 궁합 리포트를 열었어요");
    await renderDetail(uid, { justSpent: true });
  } catch (e) {
    console.error("spend credit failed:", e);
    if (e?.code === "permission-denied") showToast(SHOW_PAID_UI ? "열람권을 사용할 수 없어요 (권한 또는 잔액을 확인해 주세요)" : "리포트를 열지 못했어요. 잠시 후 다시 시도해 주세요.");
    else showToast(SHOW_PAID_UI ? "열람권을 사용하지 못했어요. 잠시 후 다시 시도해 주세요." : "리포트를 열지 못했어요. 잠시 후 다시 시도해 주세요.");
    await renderDetail(uid);
  }
}

/* ------------------------------------------------------------
 * 샘플 체험 (로그인·이메일 인증 전 미리보기)
 * ------------------------------------------------------------ */
function initSampleMine() {
  const p = S.prefill;
  const pg = normGender(p && p.gender);
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(p.dob || "")) {
    S.sampleMine = { dob: p.dob, time: p.time || "", gender: pg, source: "prefill" };
  } else {
    S.sampleMine = { dob: SAMPLE_DEFAULT_ME.dob, time: SAMPLE_DEFAULT_ME.time, gender: pg, source: "default" };
  }
  S.sampleGender = pg === "female" ? "female" : "male";
}

function buildSampleProfiles(basisGender) {
  // 내 성별의 반대쪽 샘플 상대를 보여 준다. 성별을 모르면 남성으로 간주해 여성 샘플을 기본으로 보여 준다.
  const g = normGender(basisGender) === "female" ? "male" : "female";
  if (SAMPLE_CACHE[g]) return SAMPLE_CACHE[g];
  const src = g === "female" ? SAMPLE_PARTNERS_FEMALE : SAMPLE_PARTNERS_MALE;
  const list = [];
  src.forEach(sp => {
    try {
      const s = buildSajuSummaryFromInputs(sp.dob, sp.time);
      if (!s || !s.summary) return;
      list.push({
        uid: sp.id, isSample: true, nickname: sp.nickname, gender: sp.gender,
        imageSrc: sp.image ? encodeURI(sp.image) : "",
        palja: s.palja || null,
        zodiac: s.zodiac, ageBand: s.ageBand,
        region: sp.region, jobField: sp.jobField,
        introShort: sp.introShort, tags: sp.tags,
        sajuSummary: s.summary, detail: sp.detail
      });
    } catch (e) {
      console.warn("sample profile build failed:", sp.id, e?.message || e);
    }
  });
  if (list.length) SAMPLE_CACHE[g] = list;
  return list;
}

function getSampleBasis() {
  if (S.user && isMemberVerified(S.user) && S.myProfile?.sajuSummary) {
    const s = S.myProfile.sajuSummary;
    return {
      summary: s,
      palja: myPaljaFromBirth(),
      charmPalja: myPaljaFromBirth(true),
      gender: normGender(S.myProfile.gender),
      source: "profile",
      badge: "내 사주 기준",
      basisText: `내 프로필의 사주(일간 ${s.dS}·${s.primaryElement}, 부족한 ${s.lackingElement}) 기준으로 계산했어요.`
    };
  }
  const mine = S.sampleMine;
  if (!mine || !/^\d{4}-\d{2}-\d{2}$/.test(mine.dob || "")) return null;
  let built;
  try { built = buildSajuSummaryFromInputs(mine.dob, mine.time || "12:00", { timeUnknown: !mine.time }); } catch (e) { built = null; }
  if (!built || !built.summary) return null;
  const s = built.summary;
  const meDesc = `일간 ${s.dS}·${s.primaryElement}, 부족한 ${s.lackingElement}`;
  if (mine.source === "default") {
    return {
      summary: s,
      palja: built.palja || null,
      gender: normGender(mine.gender),
      source: "default",
      badge: "기본 예시 사주",
      basisText: `지금은 기본 예시 사주(${SAMPLE_DEFAULT_ME.dob} ${SAMPLE_DEFAULT_ME.time}생 · ${meDesc}) 기준이에요. 내 생년월일을 넣으면 내 사주로 다시 계산해 드려요.`
    };
  }
  const noTime = mine.time ? "" : " 태어난 시간이 없어 년·월·일 삼주 기준이에요.";
  return {
    summary: s,
    palja: built.palja || null,
    charmPalja: built.charmPalja || built.palja || null,
    gender: normGender(mine.gender),
    source: mine.source || "manual",
    badge: "내 사주 기준",
    basisText: mine.source === "prefill"
      ? `외모 이상형 찾기에서 입력한 내 생년월일 기준으로 계산했어요. (${meDesc})${noTime}`
      : `입력한 내 생년월일 기준으로 계산했어요. (${meDesc})${noTime}`
  };
}

/* ------------------------------------------------------------
 * 사주단자 기반 미인증 후보 (partner-saju-pool.json)
 *  - 기존 saju_partners 42건을 익명화한 정적 풀(가명 닉네임·꾸민 프로필 + 실제 사주 요약)
 *  - 이메일 인증 전 후보라 매칭 요청 불가 · 열람권 차감 없음(match_* 문서를 건드리지 않음)
 *  - 후보 카드에서는 예상 외모 이미지·닉네임·배지·궁합 %만, 상세는 무료 참고용 해석
 * ------------------------------------------------------------ */
/* 유료 매칭(열람권·충전) UI 스위치 — ../saju-noble.js 의 SAJU_MONETIZATION.sections 를 따른다.
 *  (섹션별 'free' | 'ad_preview' | 'ad' | 'paid' — 한 줄로 전환) */
const POOL_VERSION = 7;
const POOL_URL = new URL(`partner-saju-pool.json?v=${POOL_VERSION}`, import.meta.url).href;
const POOL = { loaded: false, profiles: [] };
let poolLoadPromise = null;
function ensurePoolLoaded() {
  if (POOL.loaded) return Promise.resolve(POOL.profiles);
  if (!poolLoadPromise) {
    poolLoadPromise = fetch(POOL_URL)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(json => {
        const list = Array.isArray(json && json.profiles) ? json.profiles : [];
        POOL.profiles = list.filter(p => p && p.uid && p.nickname && p.sajuSummary && p.detail);
        POOL.loaded = true;
        return POOL.profiles;
      })
      .catch(e => {
        console.warn("partner saju pool load failed:", (e && e.message) || e);
        poolLoadPromise = null;
        return [];
      });
  }
  return poolLoadPromise;
}
const POOL_BADGE = "실제 멤버";
function poolOppositeGender(basisGender) {
  return normGender(basisGender) === "female" ? "male" : "female";
}

/* ------------------------------------------------------------
 * 추천 후보 모델 — 샘플·실제 멤버·사주단자 후보를 한 덱으로 합쳐 궁합 점수 내림차순 정렬
 *  · kind: 'member'(이메일 인증 공개 회원) | 'pool'(사주단자 기반 실제 멤버) | 'sample'(샘플 체험)
 *  · 동점이면 실제 멤버(member → pool → sample) 우선, 그다음은 원래 순서(안정 정렬)
 *  · 전체 후보 수는 화면에 노출하지 않는다.
 * ------------------------------------------------------------ */
const CANDIDATE_TIE_PRIORITY = { member: 0, pool: 1, sample: 2 };
function sortCompatCandidates(list) {
  return list
    .map((it, i) => ({ it, i }))
    .sort((a, b) => {
      const d = (b.it.compat?.overall ?? 0) - (a.it.compat?.overall ?? 0);
      if (d) return d;
      const p = (CANDIDATE_TIE_PRIORITY[a.it.kind] ?? 9) - (CANDIDATE_TIE_PRIORITY[b.it.kind] ?? 9);
      if (p) return p;
      return a.i - b.i;
    })
    .map(x => x.it);
}

/* 한 덱에 노출하는 샘플 체험 후보는 궁합 점수 상위 3명까지.
 *  나머지 자리는 실제 멤버(인증 회원)·사주단자 후보(pool)로 채운다. */
const SAMPLE_DECK_MAX = 3;

/* 샘플 + 사주단자 후보(미인증·비로그인 화면과 회원 목록에 공통으로 섞는 후보)를 궁합 높은 순으로
 *  · 샘플은 먼저 궁합 점수 상위 SAMPLE_DECK_MAX명으로 컷한 뒤 실제 후보들과 합쳐 점수순으로 정렬한다.
 *  · 실제 후보가 부족해도 샘플을 3명 초과로 다시 늘리지 않는다. */
function sampleDeckModel(basis) {
  if (!basis) return { items: [], samples: [], pools: [] };
  const rankedSamples = sortCompatCandidates(
    buildSampleProfiles(basis.gender)
      .map(p => ({ kind: "sample", profile: p, compat: computeCompat(basis.summary, p.sajuSummary) }))
      .filter(x => x.compat)
  );
  const samples = rankedSamples.slice(0, SAMPLE_DECK_MAX);
  const g = poolOppositeGender(basis.gender);
  const pools = (POOL.loaded ? POOL.profiles : [])
    .filter(p => p.gender === g)
    .map(p => ({ kind: "pool", profile: p, compat: computeCompat(basis.summary, p.sajuSummary) }))
    .filter(x => x.compat);
  return { items: sortCompatCandidates([...samples, ...pools]), samples, pools };
}

/* 회원 목록 덱: 이메일 인증 회원 + 샘플·사주단자 후보를 합쳐 궁합 높은 순 */
function listDeckModel(basis) {
  const real = (S.candidates || []).map(c => ({ kind: "member", profile: c.profile, compat: c.compat }));
  const samplePool = basis ? sampleDeckModel(basis).items : [];
  return sortCompatCandidates([...real, ...samplePool]);
}

function moreVisibleCount(deckId) {
  const initial = Math.max(1, Number(AD_MORE_CONFIG.initialCount) || 10);
  const v = Number(S.moreVisible && S.moreVisible[deckId]);
  return Number.isFinite(v) && v > 0 ? Math.max(initial, v) : initial;
}
function deckCandidateTotal(deckId) {
  const basis = getSampleBasis();
  if (deckId === "list") return listDeckModel(basis).length;
  if (!basis) return 0;
  return sampleDeckModel(basis).items.length;
}
function clampDeckIndex(idx, totalSlides) {
  return Math.max(0, Math.min(Math.max(0, totalSlides - 1), Number(idx) || 0));
}
function resetSampleDeckProgress() {
  S.sampleDeckIndex = 0;
  if (S.moreVisible) S.moreVisible.sample = AD_MORE_CONFIG.initialCount;
}
function replaceDeckInPlace(deckId, html) {
  const prev = document.querySelector(`#screen .deck[data-deck-id="${deckId}"]`);
  if (!prev || !html) return false;
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const next = holder.firstElementChild;
  if (!next) return false;
  prev.replaceWith(next);
  return true;
}
function findPoolProfile(uid) {
  return POOL.profiles.find(p => p.uid === uid) || null;
}

function sampleDobFieldHtml(dob) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob || "");
  const y = m ? m[1] : "";
  const mo = m ? String(Number(m[2])) : "";
  const d = m ? String(Number(m[3])) : "";
  const maxD = dobDaysInMonth(y, mo);
  let months = `<option value="">월</option>`;
  for (let i = 1; i <= 12; i++) months += `<option value="${i}" ${mo === String(i) ? "selected" : ""}>${i}월</option>`;
  let days = `<option value="">일</option>`;
  for (let i = 1; i <= maxD; i++) days += `<option value="${i}" ${d === String(i) ? "selected" : ""}>${i}일</option>`;
  return `
    <div class="dob-row" role="group" aria-label="내 생년월일">
      <input class="input dob-year" id="sp-dob-y" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="bday-year" placeholder="YYYY" aria-label="출생 연도 4자리" value="${esc(y)}">
      <select class="select dob-month" id="sp-dob-m" aria-label="출생 월">${months}</select>
      <select class="select dob-day" id="sp-dob-d" aria-label="출생 일" data-max="${maxD}">${days}</select>
    </div>
    <input type="hidden" id="sp-dob" value="${esc(dob)}">`;
}

function bindSampleDobField() {
  const yEl = document.getElementById("sp-dob-y");
  const mEl = document.getElementById("sp-dob-m");
  const dEl = document.getElementById("sp-dob-d");
  const hidden = document.getElementById("sp-dob");
  if (!yEl || !mEl || !dEl || !hidden || yEl.dataset.dobBound) return;
  yEl.dataset.dobBound = "1";
  const sync = () => {
    const y = yEl.value.replace(/[^0-9]/g, "").slice(0, 4);
    if (yEl.value !== y) yEl.value = y;
    const mo = mEl.value;
    const maxD = dobDaysInMonth(y, mo);
    if (dEl.dataset.max !== String(maxD)) {
      const cur = dEl.value;
      let html = `<option value="">일</option>`;
      for (let i = 1; i <= maxD; i++) html += `<option value="${i}">${i}일</option>`;
      dEl.innerHTML = html;
      dEl.dataset.max = String(maxD);
      dEl.value = (cur && Number(cur) <= maxD) ? cur : (cur ? String(maxD) : "");
    }
    const d = dEl.value;
    hidden.value = (/^\d{4}$/.test(y) && mo && d)
      ? `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`
      : "";
  };
  yEl.addEventListener("input", sync);
  yEl.addEventListener("change", sync);
  mEl.addEventListener("change", sync);
  dEl.addEventListener("change", sync);
  sync();
}

async function submitSampleMine(e) {
  e.preventDefault();
  const dob = document.getElementById("sp-dob")?.value || "";
  const timeRaw = document.getElementById("sp-time")?.value || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) { setFormError("sp-error", "생년월일을 연도·월·일 모두 골라 주세요."); return; }
  const [y, m, d] = dob.split("-").map(Number);
  const chk = new Date(Date.UTC(y, m - 1, d));
  if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) {
    setFormError("sp-error", "올바른 생년월일을 입력해 주세요."); return;
  }
  if (y < 1920 || y > new Date().getFullYear()) { setFormError("sp-error", "생년월일을 다시 확인해 주세요."); return; }
  if (calcAge(dob) < 19) { setFormError("sp-error", "매칭은 만 19세 이상만 이용할 수 있어요. 생년월일을 확인해 주세요."); return; }
  let time = "";
  if (timeRaw) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeRaw)) { setFormError("sp-error", "태어난 시간을 다시 확인해 주세요."); return; }
    time = timeRaw;
  }
  setFormError("sp-error", "");
  const gender = normGender(S.sampleGender) === "female" ? "female" : "male";
  S.sampleMine = { dob, time, gender, source: "manual" };
  resetSampleDeckProgress();
  S.formGender = gender;
  if (S.user && !isMemberVerified(S.user)) renderVerify(); else renderAuth();
  showToast(time ? "내 사주 기준으로 다시 계산했어요" : "태어난 시간은 낮 12시 기준으로 계산했어요");
  setTimeout(() => {
    const el = document.getElementById("sample-preview");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 30);
}

function sampleQuickInputHtml(basis) {
  const mine = S.sampleMine || {};
  const isDefault = basis.source === "default";
  const g = S.sampleGender === "female" ? "female" : "male";
  return `
    <details class="card plain sample-quick mt10"${isDefault ? " open" : ""}>
      <summary>내 생년월일로 직접 계산해 보기</summary>
      <form id="sp-form" class="mt10" novalidate>
        <p class="hint">생년월일과 태어난 시간을 넣으면 <b>내 사주 기준</b>으로 샘플 궁합을 계산해 드려요. 입력값은 저장·전송되지 않아요.</p>
        <div class="field">
          <label for="sp-dob-y">내 생년월일</label>
          ${sampleDobFieldHtml(isDefault ? "" : (mine.dob || ""))}
        </div>
        <div class="row2">
          <div class="field">
            <label for="sp-time">태어난 시간 <span class="opt">(모르면 비워 두세요)</span></label>
            <input class="input" id="sp-time" type="time" value="${esc(isDefault ? "" : (mine.time || ""))}">
          </div>
          <div class="field">
            <span class="lbl">내 성별 <span class="opt">(샘플 상대)</span></span>
            <div class="seg">
              <button type="button" class="seg-btn ${g === "male" ? "on" : ""}" data-action="sample-gender" data-value="male">남성</button>
              <button type="button" class="seg-btn ${g === "female" ? "on" : ""}" data-action="sample-gender" data-value="female">여성</button>
            </div>
          </div>
        </div>
        <div id="sp-error" class="form-error hidden"></div>
        <button type="submit" class="btn btn-soft mt10">내 사주로 다시 계산</button>
      </form>
    </details>`;
}

/* 샘플 후보(정의된 순서) — 무료 샘플 궁합 리포트 바로 가기 등에 사용. 추천 덱 정렬은 sampleDeckModel 이 담당한다. */
function sampleDeckItems(basis) {
  if (!basis) return [];
  return buildSampleProfiles(basis.gender)
    .map(p => ({ profile: p, compat: computeCompat(basis.summary, p.sajuSummary) }))
    .filter(x => x.compat);
}

function sampleDeckCardHtml(item, basis, idx) {
  const p = item.profile;
  const compat = item.compat;
  return `
    <article class="card deck-card sample-card" data-sample-uid="${esc(p.uid)}">
      ${sampleFigureHtml(p, { eager: idx === 0 })}
      <p class="image-saju-note">${SAJU_IMAGE_NOTE}</p>
      <div class="deck-card-head">
        <span class="pcard-name deck-name">${esc(p.nickname)}</span>
        <span class="badge badge-sample">샘플 체험</span>
      </div>
      ${charmChipsHtml(charmForProfile(p))}
      ${deckGradeRowHtml(p)}
      <div class="deck-scores" aria-label="궁합 요약">
        <div class="ds-cell main"><span>전체</span><b>${compat.overall}<small>%</small></b></div>
        <div class="ds-cell"><span>성격</span><b>${compat.personality}<small>%</small></b></div>
        <div class="ds-cell"><span>재물</span><b>${compat.wealth}<small>%</small></b></div>
        <div class="ds-cell"><span>은밀한 궁합</span><b>${compat.sexual}<small>%</small></b></div>
      </div>
      <div class="locked-row deck-locked">
        <span>🔒</span>
        <span class="sk"><span class="bar" style="display:block; width:100%;"></span><span class="bar" style="display:block;"></span></span>
        <span class="lock-label">상세 정보 잠금</span>
      </div>
      <p class="hint deck-lock-hint">자기소개 전문·지역·직업군·가치관·관심사·사주 단자·상세 해석은 아래 버튼을 누르면 보여요.</p>
      <button type="button" class="btn mt10 deck-cta" data-action="open-sample" data-uid="${esc(p.uid)}">상세 정보·궁합 해석 열람하기 <span class="sub">· 샘플 무료 체험</span></button>
    </article>`;
}

/* 미인증 후보 카드 — 예상 외모 이미지·궁합 %만 노출, 상세는 무료 참고용(열람권 차감 없음) */
function poolDeckCardHtml(item, basis, idx) {
  const p = item.profile;
  const compat = item.compat;
  return `
    <article class="card deck-card pool-card" data-pool-uid="${esc(p.uid)}">
      ${appearanceFigureHtml(p.sajuSummary, p.gender, p.nickname, { eager: idx === 0 })}
      <p class="image-saju-note">${SAJU_IMAGE_NOTE}</p>
      <div class="deck-card-head">
        <span class="pcard-name deck-name">${esc(p.nickname)}</span>
        <span class="badge badge-pool">${esc(POOL_BADGE)}</span>
      </div>
      ${charmChipsHtml(charmForProfile(p))}
      ${deckGradeRowHtml(p)}
      <div class="deck-scores" aria-label="궁합 요약">
        <div class="ds-cell main"><span>전체</span><b>${compat.overall}<small>%</small></b></div>
        <div class="ds-cell"><span>성격</span><b>${compat.personality}<small>%</small></b></div>
        <div class="ds-cell"><span>재물</span><b>${compat.wealth}<small>%</small></b></div>
        <div class="ds-cell"><span>은밀한 궁합</span><b>${compat.sexual}<small>%</small></b></div>
      </div>
      <div class="locked-row deck-locked">
        <span>🔒</span>
        <span class="sk"><span class="bar" style="display:block; width:100%;"></span><span class="bar" style="display:block;"></span></span>
        <span class="lock-label">상세 정보 잠금</span>
      </div>
      <p class="hint deck-lock-hint">자기소개 전문·지역·직업군·가치관·관심사·사주 단자·상세 해석은 아래 버튼을 누르면 보여요.</p>
      <button type="button" class="btn mt10 deck-cta" data-action="open-pool" data-uid="${esc(p.uid)}">상세 정보·궁합 해석 보기 <span class="sub">· 무료</span></button>
    </article>`;
}
/* 덱 끝 '더보기' 카드 — 섹션별 정책(SAJU_MONETIZATION.sections.matchingMore)을 따른다.
 *  - 'free'(현재): 버튼을 누르면 광고 없이 바로 다음 인연이 열린다.
 *  - 'ad'/'ad_preview'/'paid': 잠금 안내 문구와 광고·결제 게이트를 보여 준다. */
function moreCandidatesCardHtml(deckId) {
  const key = `more:${deckId}`;
  const mode = getSectionMode("matchingMore");
  const locked = !isNobleUnlocked(key, "matchingMore");
  let hint, sub, note;
  if (!locked) {
    hint = "궁합 점수가 높은 다음 인연을 이어서 보여 드려요.";
    sub = mode === "free" ? "무료 · 다음 인연 열기" : "다음 인연 열기";
    note = "누르면 바로 다음 인연이 열려요.";
  } else if (mode === "paid") {
    hint = "궁합 점수가 높은 다음 인연을 이어서 보여 드려요.";
    sub = `프리미엄으로 열기 · ${SAJU_MONETIZATION.premiumPriceLabel || ""}`.trim();
    note = "결제가 완료되면 다음 인연이 이어서 열려요.";
  } else {
    hint = "궁합 점수가 높은 다음 인연을 이어서 보여 드려요.<br>짧은 광고를 보고 더 만나 보세요.";
    sub = "광고 보기 · 다음 인연 열기";
    note = "광고가 준비 중이면 잠시 안내 화면 뒤에 열려요.";
  }
  return `
    <article class="card deck-card more-card" data-more-card="${esc(deckId)}">
      <div class="more-ico" aria-hidden="true">✨</div>
      <span class="badge badge-more">궁합 좋은 인연 더보기</span>
      <h3>더 많은 인연이 기다리고 있어요</h3>
      <p class="hint">${hint}</p>
      <button type="button" class="btn mt10 deck-cta" data-action="more-unlock" data-deck="${esc(deckId)}">
        <span>추천 인연 더보기</span>
        <span class="sub">${esc(sub)}</span>
      </button>
      <p class="hint more-note">${esc(note)}</p>
    </article>`;
}

/* 비로그인·미인증: 덱 마지막 안내 카드 (실제 인원 수는 표시하지 않는다) */
function guestSampleGateCardHtml() {
  const verifying = !!(S.user && !isMemberVerified(S.user));
  const btnLabel = verifying ? "인증 마저 하고 더 알아보기" : "간편 로그인하고 매칭 시작하기";
  return `
    <article class="card deck-card sample-gate-card" data-sample-gate="1">
      <div class="gate-ico">🔒</div>
      <span class="badge badge-sample">간편 로그인 · 무료 가입</span>
      <h3>간편 로그인하고 매칭 시작하기</h3>
      <p class="hint">Google 계정으로 한 번만 누르면 비밀번호 없이 바로 시작돼요.</p>
      <button type="button" class="btn mt10 deck-cta" data-action="sample-signup">${esc(btnLabel)}</button>
    </article>`;
}

/* ── 추천 덱 구성: 궁합 높은 순 상위 N명 + [더보기] + [안내] ── */
function sampleDeckPayload(basis, opts = {}) {
  const member = !!opts.member;
  const model = sampleDeckModel(basis);
  const total = model.items.length;
  const visible = Math.min(total, moreVisibleCount("sample"));
  const shown = model.items.slice(0, visible);
  const cards = shown.map((it, i) => it.kind === "sample" ? sampleDeckCardHtml(it, basis, i) : poolDeckCardHtml(it, basis, i));
  const segs = shown.map(it => it.kind === "sample" ? "샘플 체험" : POOL_BADGE);
  const extras = [], extraSegs = [];
  if (total > visible) { extras.push(moreCandidatesCardHtml("sample")); extraSegs.push("더보기"); }
  if (!member) { extras.push(guestSampleGateCardHtml()); extraSegs.push("회원가입 안내"); }
  return { cards, segs, extras, extraSegs, visible, total };
}
function listDeckPayload(basis) {
  const items = listDeckModel(basis);
  const total = items.length;
  const visible = Math.min(total, moreVisibleCount("list"));
  const shown = items.slice(0, visible);
  const cards = shown.map((it, i) => it.kind === "member"
    ? listDeckCardHtml(it, i)
    : (it.kind === "sample" ? sampleDeckCardHtml(it, basis, i) : poolDeckCardHtml(it, basis, i)));
  const segs = shown.map(it => it.kind === "member" ? "인증 회원" : (it.kind === "sample" ? "샘플 체험" : POOL_BADGE));
  const extras = [], extraSegs = [];
  if (total > visible) { extras.push(moreCandidatesCardHtml("list")); extraSegs.push("더보기"); }
  return { cards, segs, extras, extraSegs, visible, total };
}
function buildSampleDeckHtml(member, basis) {
  if (!basis) return "";
  const payload = sampleDeckPayload(basis, { member });
  const slides = payload.cards.length + payload.extras.length;
  if (!slides) return "";
  const idx = clampDeckIndex(S.sampleDeckIndex, slides);
  return deckHtml({ id: "sample", cards: payload.cards, segs: payload.segs, extras: payload.extras, extraSegs: payload.extraSegs, index: idx, hint: "좌우로 밀거나 화살표를 눌러 넘겨 보세요" });
}
function buildListDeckHtml(basis) {
  const payload = listDeckPayload(basis);
  const slides = payload.cards.length + payload.extras.length;
  if (!slides) return "";
  const idx = clampDeckIndex(S.listDeckIndex, slides);
  return deckHtml({ id: "list", cards: payload.cards, segs: payload.segs, extras: payload.extras, extraSegs: payload.extraSegs, index: idx, hint: "좌우로 밀거나 화살표를 눌러 넘겨 보세요" });
}

function samplePreviewHtml(opts = {}) {
  const member = !!opts.member;
  const basis = getSampleBasis();
  if (!basis) return "";
  const deck = buildSampleDeckHtml(member, basis);
  if (!deck) return "";
  return `
    <section id="sample-preview" class="sample-section" aria-label="오늘의 추천 인연 사주 궁합">
      <div class="section-title">오늘의 추천 인연 <span class="cnt">궁합 높은 순 TOP 10</span></div>
      <div class="sample-basis-row mt10">
        <span class="badge ${basis.source === "default" ? "badge-warn" : "badge-ok"}">${esc(basis.badge)}</span>
        <span class="hint">${esc(basis.basisText)}</span>
      </div>
      ${myCharmCardHtml(basis)}
      ${myNobleHtml(basis)}
      ${deck}
      <div class="note note-lock mt10 sample-real-note">
        <span>🔒</span>
        <span><b>실제 멤버</b>의 사주 궁합 해석은 무료로 볼 수 있어요. 간편 로그인을 마치면 상세 리포트와 매칭 요청이 열려요. 샘플은 인증 없이 체험할 수 있어요.</span>
      </div>
      ${member ? "" : sampleQuickInputHtml(basis)}
    </section>`;
}

/* 성별 토글·더보기 해금 등으로 기준/배치가 바뀌면 화면 전체를 다시 그리지 않고 덱만 즉시 다시 그린다 */
function refreshSampleDeckInPlace() {
  const basis = getSampleBasis();
  if (!basis) return false;
  const html = buildSampleDeckHtml(false, basis);
  return replaceDeckInPlace("sample", html);
}
function refreshDeckInPlace(deckId) {
  if (deckId === "list") {
    const html = buildListDeckHtml(getSampleBasis());
    return replaceDeckInPlace("list", html);
  }
  return refreshSampleDeckInPlace();
}

/* ------------------------------------------------------------
 * '더보기' 광고 해금 — requestMoreCandidatesAdUnlock
 *  1) AdSense Ad Placement API(보상형 adBreak)가 준비돼 있으면 광고를 재생하고
 *     adViewed 일 때만 다음 후보(batchSize명)를 연다.
 *  2) adBreak 가 없거나(미승인·스크립트 차단) not-ready/unfilled 등으로 광고가
 *     뜨지 않으면 스폰서 안내 모달(fallbackCountdownSec초) 뒤에 연다.
 *  3) 사용자가 광고·안내를 닫으면 해금하지 않는다.
 * ------------------------------------------------------------ */
function grantMoreCandidates(deckId) {
  const total = deckCandidateTotal(deckId);
  const cur = moreVisibleCount(deckId);
  const step = Math.max(1, Number(AD_MORE_CONFIG.batchSize) || 5);
  const next = Math.min(total, cur + step);
  if (next <= cur) return false;
  S.moreVisible[deckId] = next;
  return true;
}

/* '더보기' 해금 — saju-noble.js 의 공통 해금 모듈(requestNobleUnlock)을 섹션별 정책으로 쓴다.
 *  - SAJU_MONETIZATION.sections.matchingMore: 'free'(현재) → 광고 없이 바로 /
 *    'ad_preview' → adBreak 보상형 우선 + 미승인·미응답 시 짧은 스폰서 안내 후 해금 /
 *    'ad' → 보상형 광고 시청(adViewed) 시에만 해금 / 'paid' → 프리미엄 결제 후 해금
 *  - 사용자가 광고·안내를 닫으면 해금하지 않는다.
 */
async function requestMoreCandidatesAdUnlock(deckId) {
  if (deckId !== "sample" && deckId !== "list") return { unlocked: false, reason: "unknown-deck" };
  if (S.moreAdInFlight) return { unlocked: false, reason: "busy" };
  if (moreVisibleCount(deckId) >= deckCandidateTotal(deckId)) {
    showToast("궁합이 높은 인연을 모두 봤어요");
    return { unlocked: false, reason: "exhausted" };
  }
  S.moreAdInFlight = true;
  try {
    const res = await requestNobleUnlock("matchingMore", `more:${deckId}`, {
      adEnabled: AD_MORE_CONFIG.enabled,
      adProvider: AD_MORE_CONFIG.provider,
      adBreakType: AD_MORE_CONFIG.adBreakType,
      adBreakName: AD_MORE_CONFIG.adBreakName,
      timeoutMs: AD_MORE_CONFIG.adResponseTimeoutMs,
      fallbackSec: AD_MORE_CONFIG.fallbackCountdownSec,
      title: "잠시만요",
      heading: "다음 인연을 준비하고 있어요",
      desc: "잠시만 기다리면 궁합이 높은 다음 인연이 이어서 열려요.",
      paidTitle: "추천 인연 더보기"
    });
    if (!res.ok) {
      if (res.reason === "ad-unavailable") showToast("지금은 광고를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.");
      else if (res.reason === "ad-dismissed") showToast("광고를 끝까지 보면 다음 인연이 열려요.");
      return { unlocked: false, reason: res.reason || "ad-dismissed" };
    }
    const ok = grantMoreCandidates(deckId);
    if (ok) {
      refreshDeckInPlace(deckId);
      showToast("궁합이 높은 다음 인연이 열렸어요");
    } else {
      showToast("궁합이 높은 인연을 모두 봤어요");
    }
    const why = (res.via === "free" || res.via === "bypass") ? "bypass" : (res.via === "premium" ? "premium" : "ad-viewed");
    return { unlocked: ok, reason: ok ? why : "exhausted" };
  } finally {
    S.moreAdInFlight = false;
  }
}

function sampleDetailHeaderHtml(target, compat, basis, headline = "") {
  return `
    <div class="card mt10 sample-card featured">
      ${sampleFigureHtml(target, { cls: "face-detail", eager: true })}
      <p class="image-saju-note">${SAJU_IMAGE_NOTE}</p>
      ${headline ? `<p class="detail-headline">${esc(headline)}</p>` : ""}
      <div class="pcard-top">
        ${avatarHtml(target.sajuSummary?.primaryElement, "avatar-lg")}
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name" style="font-size:1.15rem;">${esc(target.nickname)}</span>
            <span class="badge badge-sample">샘플 체험</span>
          </div>
          <div class="pcard-meta">${esc(profileMetaLine(target))}</div>
          <div class="element-line" style="margin-top:4px;"><span class="el-dot" style="background:${ELEMENT_COLOR[target.sajuSummary?.primaryElement] || "var(--earth)"};"></span>일간 ${esc(target.sajuSummary?.dS || "")}·${esc(target.sajuSummary?.primaryElement || "")} · ${esc(target.sajuSummary?.dominantTenGod || "")}이 강한 편</div>
        </div>
      </div>
      ${scoreRowHtml(compat)}
      ${elementLineHtml(basis.summary, target.sajuSummary)}
    </div>`;
}

function renderSampleDetail(uid) {
  const basis = getSampleBasis();
  if (!basis) { renderAuth(); return; }
  const profiles = buildSampleProfiles(basis.gender);
  const sorted = profiles
    .map(p => ({ p, c: computeCompat(basis.summary, p.sajuSummary) }))
    .filter(x => x.c);
  const hit = sorted.find(x => x.p.uid === uid) || sorted[0];
  if (!hit) { renderAuth(); return; }
  const target = hit.p;
  const compat = hit.c;
  const report = buildReport(basis.summary, target.sajuSummary, target, target.detail);
  if (!report) { renderAuth(); return; }

  S.screen = "sampleDetail";
  S.sampleUid = target.uid;
  syncChrome();

  const member = !!(S.user && isMemberVerified(S.user) && S.myProfile);
  const detail = target.detail || {};
  const myNick = member ? (S.myProfile.nickname || "나") : "나";
  const isDefault = basis.source === "default";
  const barMe = elementBarsHtml(member ? ("나 · " + myNick) : "나", basis.summary.elementCounts, true);
  const barOther = elementBarsHtml(target.nickname, target.sajuSummary.elementCounts, false);

  const bottomCta = member ? `
      <button type="button" class="btn mt10" data-action="sample-back">목록으로 돌아가기</button>` : `
      <button type="button" class="btn mt14 sample-cta" data-action="sample-signup">간편 로그인 후 실제 매칭 시작하기</button>
      <p class="hint center mt6">가입하면 실제 멤버와의 사주 궁합 리포트를 무료로 볼 수 있어요.</p>
      <button type="button" class="btn btn-ghost mt10" data-action="sample-back">← 샘플 목록으로</button>`;

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="sample-back">← 샘플 목록</button>
      <span class="state-flag sample">샘플 체험 · 무료</span>
    </div>

    <div class="sample-basis-row mt10">
      <span class="badge ${isDefault ? "badge-warn" : "badge-ok"}">${esc(basis.badge)}</span>
      <span class="hint">${esc(basis.basisText)}</span>
    </div>
    ${isDefault ? `<button type="button" class="btn btn-ghost btn-sm mt10" data-action="sample-recalc">내 생년월일로 다시 계산하기</button>` : ""}

    ${sampleDetailHeaderHtml(target, compat, basis, report.headline)}

    <!-- 상세 정보는 모두 초기 접힘 상태의 버튼형 아코디언(①~⑦) — 버튼을 눌러 하나씩 펼쳐 본다 -->
    <div id="noble-detail" class="noble-detail-block"></div>

    <div class="note note-lock mt14">
      <span>🔒</span>
      <span>연락처는 서로 매칭 요청을 수락하면 열려요.</span>
    </div>

    ${bottomCta}

    <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;

  mountNobleDetail("noble-detail", {
    target,
    targetNoble: nobleForProfile(target),
    myNoble: nobleForBasis(basis),
    myName: myNick,
    myCharm: myCharmResult(basis),
    report,
    barMe,
    barOther,
    profileHtml: matchProfileBodyHtml(detail, { introLabel: "예시 자기소개", fallback: "예시 자기소개입니다." })
  });
}

/* ------------------------------------------------------------
 * 화면: 사주단자 기반 미인증 후보 상세 (무료 참고용 · 매칭 요청 불가)
 *  - 열람권 차감 없음: match_credits / match_views 문서를 건드리지 않는다.
 *  - 연락처 항목은 "미인증 (매칭 요청 불가)" 으로 표시하고 매칭 요청 버튼은 비활성.
 * ------------------------------------------------------------ */
function poolDetailHeaderHtml(target, compat, basis, headline = "") {
  const s = target.sajuSummary || {};
  return `
    <div class="card mt10 pool-card featured">
      ${appearanceFigureHtml(target.sajuSummary, target.gender, target.nickname, { cls: "face-detail", eager: true })}
      <p class="image-saju-note">${SAJU_IMAGE_NOTE}</p>
      ${headline ? `<p class="detail-headline">${esc(headline)}</p>` : ""}
      <div class="pcard-top">
        ${avatarHtml(s.primaryElement, "avatar-lg")}
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name" style="font-size:1.15rem;">${esc(target.nickname)}</span>
            <span class="badge badge-pool">${esc(POOL_BADGE)}</span>
          </div>
          <div class="pcard-meta">${esc(profileMetaLine(target))}</div>
          <div class="element-line" style="margin-top:4px;"><span class="el-dot" style="background:${ELEMENT_COLOR[s.primaryElement] || "var(--earth)"}"></span>일간 ${esc(s.dS || "")}·${esc(s.primaryElement || "")} · ${esc(s.dominantTenGod || "")}이 강한 편</div>
        </div>
      </div>
      ${scoreRowHtml(compat)}
      ${elementLineHtml(basis.summary, target.sajuSummary)}
    </div>`;
}

function renderPoolDetail(uid) {
  const basis = getSampleBasis();
  const target = findPoolProfile(uid);
  if (!basis || !target) {
    showToast("후보 정보를 찾을 수 없어요");
    if (S.user && isMemberVerified(S.user) && S.myProfile) renderList();
    else if (S.user && !isMemberVerified(S.user)) renderVerify();
    else renderAuth();
    return;
  }
  const compat = computeCompat(basis.summary, target.sajuSummary);
  const report = compat ? buildReport(basis.summary, target.sajuSummary, target, target.detail) : null;
  if (!report) { renderAuth(); return; }

  S.screen = "poolDetail";
  S.poolUid = target.uid;
  syncChrome();

  const member = !!(S.user && isMemberVerified(S.user) && S.myProfile);
  const detail = target.detail || {};
  const myNick = member ? (S.myProfile.nickname || "나") : "나";
  const isDefault = basis.source === "default";
  const barMe = elementBarsHtml(member ? ("나 · " + myNick) : "나", basis.summary.elementCounts, true);
  const barOther = elementBarsHtml(target.nickname, target.sajuSummary.elementCounts, false);

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="pool-back">← 목록</button>
      <span class="state-flag pool">실제 멤버 · 무료 궁합</span>
    </div>

    <div class="sample-basis-row mt10">
      <span class="badge ${isDefault ? "badge-warn" : "badge-ok"}">${esc(basis.badge)}</span>
      <span class="hint">${esc(basis.basisText)}</span>
    </div>
    ${isDefault ? `<button type="button" class="btn btn-ghost btn-sm mt10" data-action="sample-recalc">내 생년월일로 다시 계산하기</button>` : ""}

    ${poolDetailHeaderHtml(target, report.compat, basis, report.headline)}

    <!-- 상세 정보는 모두 초기 접힘 상태의 버튼형 아코디언(①~⑦) — 버튼을 눌러 하나씩 펼쳐 본다 -->
    <div id="noble-detail" class="noble-detail-block"></div>

    <div class="section-title">연락처 · 매칭 요청</div>
    <div class="card pool-contact">
      <div class="pool-contact-row">
        <span class="pool-contact-ico" aria-hidden="true">🔒</span>
        <div class="pool-contact-body">
          <span class="pool-contact-label">연락처</span>
          <span class="pool-contact-state">미인증 (매칭 요청 불가)</span>
          <span class="hint">아직 인증 전인 멤버라 연락처는 없어요.</span>
        </div>
      </div>
      <button type="button" class="btn pool-request-disabled mt10" disabled>매칭 요청 보내기 <span class="sub">· 요청 불가</span></button>
    </div>

    <div class="note note-lock mt14">
      <span>🔒</span>
      <span>지금은 매칭 요청을 보낼 수 없어요. 사주 궁합 해석은 무료로 볼 수 있어요.</span>
    </div>
    <button type="button" class="btn mt10" data-action="pool-back">목록으로 돌아가기</button>
    ${member ? "" : `<button type="button" class="btn btn-soft mt10" data-action="sample-signup">간편 로그인 후 실제 회원과 매칭하기</button>`}

    <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;

  mountNobleDetail("noble-detail", {
    target,
    targetNoble: nobleForProfile(target),
    myNoble: nobleForBasis(basis),
    myName: myNick,
    myCharm: myCharmResult(basis),
    report,
    barMe,
    barOther,
    profileHtml: matchProfileBodyHtml(detail, { introLabel: "자기소개", fallback: "소개가 아직 없어요." })
  });
}

/* ------------------------------------------------------------
 * 화면: 요청 · 수락
 * ------------------------------------------------------------ */
async function renderRequests() {
  if (!S.myProfile) { renderRegister(); return; }
  S.screen = "requests";
  syncChrome();
  screenEl.innerHTML = loadingHtml("요청을 불러오는 중이에요…");
  try {
    await loadMyData();
    const uids = new Set();
    S.requests.forEach(r => uids.add(r.fromUid === S.user.uid ? r.toUid : r.fromUid));
    await Promise.all([...uids].map(u => ensureProfile(u)));
    paintRequests();
  } catch (e) {
    console.error("requests load failed:", e);
    screenEl.innerHTML = `<h1>요청을 불러오지 못했어요</h1><div class="note note-warn mt14"><span>⚠️</span><span>잠시 후 다시 시도해 주세요.</span></div><button type="button" class="btn mt14" data-action="go-tab" data-tab="requests">다시 시도</button>`;
  }
}

function paintRequests() {
  if (S.screen !== "requests") return;
  syncChrome();
  const me = S.user.uid;
  const sortDesc = (a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0);
  const visible = S.requests.filter(r => !S.blocks.has(otherUidOfRequest(r)));
  const received = visible.filter(r => r.toUid === me && r.status === "pending").sort(sortDesc);
  const sent = visible.filter(r => r.fromUid === me && r.status === "pending").sort(sortDesc);
  const accepted = visible.filter(r => r.status === "accepted").sort((a, b) => (toMs(b.respondedAt) || 0) - (toMs(a.respondedAt) || 0));

  const receivedHtml = received.map(r => {
    const p = S.profiles[r.fromUid];
    if (!p) return `
      <article class="card">
        <p class="hint">요청자 프로필을 불러올 수 없어요 (비공개·차단 상태일 수 있어요).</p>
        <div class="btn-row mt10">
          <button type="button" class="btn btn-ghost" data-action="request-decline" data-id="${esc(r.id)}">거절</button>
        </div>
      </article>`;
    const comp = computeCompat(S.myProfile.sajuSummary, p.sajuSummary);
    return `
      <article class="card">
        ${pcardTopHtml(p, { badges: `<span class="badge badge-soft">${esc(relTime(r.createdAt))}</span>` })}
        ${comp ? elementLineHtml(S.myProfile.sajuSummary, p.sajuSummary, `궁합 ${comp.overall}% · 성격 ${comp.personality} · 재물 ${comp.wealth} · 은밀한 궁합 ${comp.sexual}`) : ""}
        <div class="bubble">${esc(r.message || "")}</div>
        <div class="btn-row mt10">
          <button type="button" class="btn btn-ghost" data-action="request-decline" data-id="${esc(r.id)}">거절</button>
          <button type="button" class="btn" style="flex:2;" data-action="request-accept" data-id="${esc(r.id)}">수락하고 연락처 교환</button>
        </div>
        <p class="hint center mt6">
          <button type="button" class="link-btn" data-action="open-detail" data-uid="${esc(p.uid)}">프로필 상세 보기</button> ·
          <button type="button" class="link-btn" data-action="block-user" data-uid="${esc(p.uid)}" data-after="requests">차단</button> ·
          <button type="button" class="link-btn" data-action="report-open" data-uid="${esc(p.uid)}" data-request-id="${esc(r.id)}">신고</button>
        </p>
      </article>`;
  }).join("");

  const sentHtml = sent.map(r => {
    const p = S.profiles[r.toUid];
    const comp = p ? computeCompat(S.myProfile.sajuSummary, p.sajuSummary) : null;
    return `
      <article class="card plain">
        <div class="pcard-top">
          ${p ? avatarHtml(p.sajuSummary?.primaryElement, "avatar-sm") : `<div class="avatar avatar-sm el-metal">?</div>`}
          <div class="pcard-id">
            <div class="pcard-name-row">
              <span class="pcard-name" style="font-size:0.92rem;">${esc(p?.nickname || "상대")}</span>
              <span class="badge badge-warn">수락 대기 중</span>
            </div>
            <div class="pcard-meta">${comp ? `궁합 ${comp.overall}% · ` : ""}${esc(relTime(r.createdAt))} 보냄</div>
          </div>
          <button type="button" class="btn btn-ghost btn-xs" data-action="request-withdraw" data-id="${esc(r.id)}">요청 취소</button>
        </div>
        ${r.message ? `<div class="request-msg">"${esc(r.message)}"</div>` : ""}
        <p class="hint mt10">상대가 수락하면 <b>연락처가 열려요.</b></p>
      </article>`;
  }).join("");

  const acceptedHtml = accepted.map(r => {
    const otherUid = r.fromUid === me ? r.toUid : r.fromUid;
    const p = S.profiles[otherUid];
    const comp = p ? computeCompat(S.myProfile.sajuSummary, p.sajuSummary) : null;
    const isSender = r.fromUid === me;
    return `
      <article class="card">
        <div class="pcard-top">
          ${p ? avatarHtml(p.sajuSummary?.primaryElement, "") : `<div class="avatar el-metal">?</div>`}
          <div class="pcard-id">
            <div class="pcard-name-row">
              <span class="pcard-name" style="font-size:0.95rem;">${esc(p?.nickname || "상대")}</span>
              <span class="badge badge-ok">✓ 수락됨</span>
            </div>
            <div class="pcard-meta">${esc(p ? profileMetaLine(p) : "")}${p && comp ? ` · 궁합 ${comp.overall}%` : ""}</div>
          </div>
        </div>
        ${isSender ? `<div class="note note-ok mt10"><span>🎉</span><span><b>${esc(p?.nickname || "상대")} 님이 요청을 수락했어요.</b> 이제 연락처를 주고받을 수 있어요.</span></div>` : `<div class="note note-soft mt10"><span>🔓</span><span>수락한 인연이에요. 연락처가 열렸어요.</span></div>`}
        <button type="button" class="btn mt10" data-action="open-contact" data-id="${esc(r.id)}">연락처 교환 보기</button>
        <p class="hint center mt6">
          <button type="button" class="link-btn" data-action="block-user" data-uid="${esc(otherUid)}" data-after="requests">차단</button> ·
          <button type="button" class="link-btn" data-action="report-open" data-uid="${esc(otherUid)}" data-request-id="${esc(r.id)}">신고</button>
        </p>
      </article>`;
  }).join("");

  const emptyAll = !received.length && !sent.length && !accepted.length;

  screenEl.innerHTML = `
    <h1>매칭 요청 · 수락</h1>
    <p class="lead">서로 수락하면 연락처가 열려요. 요청은 무료예요.</p>

    ${emptyAll ? `<div class="empty-box mt14"><span class="big">💌</span>아직 주고받은 매칭 요청이 없어요.<br>목록에서 마음에 드는 인연에게 가볍게 인사를 보내 보세요.</div>` : ""}

    ${received.length ? `<div class="section-title">받은 요청 <span class="cnt">${received.length}건</span></div>${receivedHtml}` : ""}
    ${sent.length ? `<div class="section-title">보낸 요청 <span class="cnt">${sent.length}건</span></div>${sentHtml}` : ""}
    ${accepted.length ? `<div class="section-title">연락처가 열린 인연 <span class="cnt">${accepted.length}건</span></div>${acceptedHtml}` : ""}

    <p class="hint center mt14">요청은 하루 ${DAILY_REQUEST_LIMIT}명까지 보낼 수 있어요.</p>
    <button type="button" class="btn btn-ghost mt10" data-action="go-tab" data-tab="list">다른 인연 보러 가기</button>
  `;
}

/* ------------------------------------------------------------
 * 화면: 연락처 교환 (수락 후)
 * ------------------------------------------------------------ */
async function renderContact(reqId) {
  if (!reqId) { renderRequests(); return; }
  S.screen = "contact";
  S.requestId = reqId;
  syncChrome();
  screenEl.innerHTML = loadingHtml("연락처를 불러오는 중이에요…");

  let req = S.requests.find(r => r.id === reqId);
  if (!req) {
    try { const rs = await getDoc(doc(db, "match_requests", reqId)); if (rs.exists()) req = { id: rs.id, ...rs.data() }; } catch (e) { console.warn(e); }
  }
  if (!req || req.status !== "accepted") {
    screenEl.innerHTML = `
      <h1>연락처 교환 화면을 열 수 없어요</h1>
      <p class="lead">요청이 아직 수락되지 않았거나 취소됐어요.</p>
      <button type="button" class="btn btn-ghost mt14" data-action="go-tab" data-tab="requests">요청 목록으로 돌아가기</button>`;
    return;
  }
  const me = S.user.uid;
  const otherUid = req.fromUid === me ? req.toUid : req.fromUid;
  const other = await ensureProfile(otherUid);
  let otherShare = null, myShare = null;
  try { const os = await getDoc(doc(db, "match_requests", reqId, "contact_shares", otherUid)); if (os.exists()) otherShare = os.data(); } catch (e) { console.warn("other share:", e?.code || e); }
  try { const ms = await getDoc(doc(db, "match_requests", reqId, "contact_shares", me)); if (ms.exists()) myShare = ms.data(); } catch (e) { console.warn("my share:", e?.code || e); }

  if (S.blocks.has(otherUid)) {
    screenEl.innerHTML = `
      <h1>차단한 상대의 연락처 화면이에요</h1>
      <p class="lead">차단을 해제하면 다시 볼 수 있어요.</p>
      <button type="button" class="btn btn-ghost mt14" data-action="go-tab" data-tab="profile">내 프로필에서 차단 해제</button>`;
    return;
  }

  const otherName = other?.nickname || "상대";
  const compat = other ? computeCompat(S.myProfile.sajuSummary, other.sajuSummary) : null;
  const isSender = req.fromUid === me;
  const myContact = S.myPrivate?.contacts;

  let otherShareHtml;
  if (otherShare && otherShare.value) {
    otherShareHtml = `
      <div class="contact-box">
        <div>
          <div class="k">${esc(CONTACT_KIND_LABEL[otherShare.type] || otherShare.type)}</div>
          <div class="v">${esc(otherShare.value)}</div>
        </div>
        <button type="button" class="btn btn-sm" data-action="copy-text" data-copy="${esc(otherShare.value)}">복사</button>
      </div>
`;
  } else {
    otherShareHtml = `
      <div class="note note-warn mt10"><span>⏳</span><span><b>${esc(otherName)} 님이 아직 연락처를 공개하지 않았어요.</b>${isSender ? " 내 연락처를 먼저 공개해 보세요." : ""}</span></div>`;
  }

  let myShareHtml;
  if (myShare && myShare.value) {
    myShareHtml = `
      <div class="contact-box" style="margin-top:0;">
        <div>
          <div class="k">${esc(CONTACT_KIND_LABEL[myShare.type] || myShare.type)}</div>
          <div class="v">${esc(myShare.value)}</div>
        </div>
        <span class="badge badge-ok">공개됨</span>
      </div>
      <p class="hint mt6">내 프로필에서 언제든 바꿀 수 있어요.</p>
      <button type="button" class="btn btn-ghost btn-sm mt10" data-action="go-tab" data-tab="profile">내 프로필에서 변경</button>`;
  } else {
    myShareHtml = `
      <div class="note note-warn mt10"><span>🔒</span><span>내 연락처를 아직 공개하지 않았어요.${myContact ? "" : " '내 프로필'에서 연락 수단을 먼저 등록해 주세요."}</span></div>
      ${myContact ? `<div class="muted-box mt10"><b>${esc(CONTACT_KIND_LABEL[myContact.type] || myContact.type)}</b> · ${esc(myContact.value)}</div>
      <button type="button" class="btn mt10" data-action="contact-share" data-id="${esc(reqId)}">내 연락처 공개하기</button>` : ``}
      <button type="button" class="btn btn-ghost btn-sm mt10" data-action="go-tab" data-tab="profile">내 프로필에서 연락 수단 등록</button>`;
  }

  const firstMsg = `"안녕하세요! 궁합이 ${compat?.overall ?? "-"}%래요 :) ${other?.region?.district ? regionShort(other.region.sido) + " " + other.region.district + " 쪽" : "프로필"} 잘 봤어요. 주말에 시간 괜찮으실 때 편하게 이야기 나눠요."`;

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="go-tab" data-tab="requests">← 요청</button>
      <span class="state-flag after">수락 완료 · 연락처 교환</span>
    </div>

    <div class="note note-ok mt10" style="padding:12px 14px;">
      <span style="font-size:1.1rem;">🎉</span>
      <span><b>${isSender ? `${esc(otherName)} 님이 요청을 수락했어요.` : `${esc(otherName)} 님과 매칭 요청을 서로 수락했어요.`}</b><br>양쪽이 수락했으니 연락처가 열렸어요.</span>
    </div>

    <div class="section-title">${esc(otherName)} 님이 공개한 연락 수단</div>
    <div class="card">
      ${other ? pcardTopHtml(other, { badges: compat ? `<span class="badge badge-soft">궁합 ${compat.overall}%</span>` : "" }) : `<p class="hint">상대 프로필을 불러오지 못했어요.</p>`}
      ${otherShareHtml}
    </div>

    <div class="section-title">내가 공개한 연락 수단</div>
    <div class="card">
      ${myShareHtml}
    </div>

    <div class="section-title">첫 메시지, 이렇게 시작해 보세요</div>
    <div class="card soft" style="background:#f8fafc; border:1px solid var(--line);">
      <div class="bubble" style="margin-top:0; background:#fff;">${esc(firstMsg)}</div>
      <p class="hint mt10">궁합 리포트에서 본 <b>관심사나 대화 주제</b>로 가볍게 시작하면 자연스러워요.</p>
    </div>

    <div class="section-title">안전하게 만나려면</div>
    <div class="card">
      <ul class="advice-list">
        <li>금전 요구는 거절하고 바로 신고해 주세요.</li>
        <li>첫 만남은 낮·공개된 장소에서 만나세요.</li>
      </ul>
      <div class="btn-row mt14">
        <button type="button" class="btn btn-outline-danger" data-action="report-open" data-uid="${esc(otherUid)}" data-request-id="${esc(reqId)}">신고하기</button>
        <button type="button" class="btn btn-outline-danger" data-action="block-user" data-uid="${esc(otherUid)}" data-after="requests">차단하기</button>
      </div>
    </div>

    <button type="button" class="btn btn-ghost mt14" data-action="go-tab" data-tab="list">다른 인연 보러 가기</button>
  `;
}

/* ------------------------------------------------------------
 * 화면: 내 프로필
 * ------------------------------------------------------------ */
function renderProfile() {
  if (!S.myProfile) { renderRegister(); return; }
  S.screen = "profile";
  syncChrome();
  const p = S.myProfile;
  const isPublic = p.visibility === "public";
  const balance = S.myCredit?.balance ?? 0;
  const granted = S.myCredit?.lifetimeGranted ?? 0;
  const used = S.myCredit?.lifetimeUsed ?? 0;
  const contact = S.myPrivate?.contacts;
  const interests = S.myDetails?.interests || p.tags?.interests || [];
  const values = S.myDetails?.values || [];
  const linkAccountHtml = S.user?.isAnonymous ? `
    <div class="section-title">계정 연결</div>
    <div class="card" id="link-account-card">
      <div class="note note-warn"><span>🔗</span><span>지금은 <b>익명 계정</b>이에요. 이메일 링크나 Google을 연결하면 다른 기기에서도 이 프로필을 이어서 쓸 수 있어요. (프로필·열람권은 그대로 유지돼요)</span></div>
      <button type="button" class="btn btn-google mt10" data-action="profile-link-google" id="btn-link-google">
        ${googleLogoHtml()}
        <span>Google 계정 연결하기</span>
      </button>
      <div class="divider-or mt10" aria-hidden="true"><span>또는</span></div>
      <button type="button" class="btn btn-ghost mt10" data-action="profile-link-email" id="btn-link-email">이메일 링크로 계정 연결하기</button>
    </div>` : "";

  const ledgerHtml = S.ledger.length
    ? S.ledger.map(l => `
        <div class="check-item" style="cursor:default;">
          <span class="txt"><b>${esc(ledgerTypeLabel(l.type))}</b><small>${esc(l.reason || "")} · ${esc(fmtKst(l.createdAt))}</small></span>
          <span class="badge ${l.amount > 0 ? "badge-ok" : "badge-soft"}">${l.amount > 0 ? "+" : ""}${l.amount}장</span>
        </div>`).join("")
    : `<p class="hint">아직 열람권 사용 내역이 없어요.</p>`;

  const blocksHtml = S.blocks.size
    ? [...S.blocks].map(uid => `
        <div class="check-item" style="cursor:default;">
          <span class="txt"><b>차단한 사용자</b><small>UID 끝 ${esc(uid.slice(-4))}</small></span>
          <button type="button" class="btn btn-ghost btn-xs" data-action="unblock-user" data-uid="${esc(uid)}">차단 해제</button>
        </div>`).join("")
    : "";

  const editHtml = S.profileEditing ? `
      <div class="section-title">프로필 수정</div>
      <form id="profile-form" novalidate>
        ${profileFieldsHtml({ mode: "edit", profile: p, details: S.myDetails, priv: S.myPrivate })}
        <div id="profile-error" class="form-error hidden"></div>
        <div class="btn-row mt14">
          <button type="button" class="btn btn-ghost" data-action="profile-edit-cancel">취소</button>
          <button type="submit" class="btn" style="flex:2;" id="profile-save-btn">저장</button>
        </div>
        <p class="hint center mt6">수정한 내용은 저장하면 바로 상대에게 보여요.</p>
      </form>` : `
      <button type="button" class="btn btn-ghost mt14" data-action="profile-edit-open">프로필 수정</button>`;

  const paidSectionHtml = SHOW_PAID_UI ? `
    <div class="section-title">내 열람권</div>
    <div class="credit-bar">
      <div>
        <div class="k">잔여 열람권</div>
        <div class="v">${balance}장 <small>지급 ${granted} · 사용 ${used}</small></div>
      </div>
      <span class="pill">유료 충전 곧 오픈</span>
    </div>
    <div class="card plain mt10">
      <p class="hint">가입(간편 로그인) 시 <b>무료 1장</b>이 지급돼요. 상세 프로필 + 사주 궁합 리포트 1명 열람에 1장, 같은 상대는 30일 재열람 무료예요.</p>
      ${pricingCardsHtml()}
      <div class="note note-warn mt10"><span>💳</span><span><b>유료 충전은 곧 오픈해요.</b> 지금은 가입 무료 1장으로 1명 열람할 수 있어요. 결제 연동 후 충전이 열려요.</span></div>
      <button type="button" class="btn mt10" disabled>충전 곧 오픈</button>
    </div>

    <div class="section-title">열람권 사용 내역</div>
    <div class="card">
      ${ledgerHtml}
    </div>
  ` : "";

  screenEl.innerHTML = `
    <h1>내 프로필</h1>
    <p class="lead">${isPublic ? "내 프로필이 인연들에게 보이고 있어요." : "지금은 프로필이 비공개예요."}</p>

    <div class="card plain preview-card mt14">
      <div class="pcard-top">
        ${avatarHtml(p.sajuSummary?.primaryElement, "avatar-sm")}
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name">${esc(p.nickname)}</span>
            ${S.user?.isAnonymous ? `<span class="badge badge-warn">익명 계정</span>` : `<span class="badge badge-ok">✓ 인증 완료</span>`}
            <span class="badge ${isPublic ? "badge-ok" : "badge-warn"}">${isPublic ? "공개 중" : "비공개"}</span>
          </div>
          <div class="pcard-meta">${esc(profileMetaLine(p))}</div>
        </div>
      </div>
      ${elementLineHtml(p.sajuSummary, p.sajuSummary, `일간 ${p.sajuSummary?.dS}·${p.sajuSummary?.primaryElement} · 부족한 오행 ${p.sajuSummary?.lackingElement}`)}
      ${(p.tags?.interests?.length) ? `<div class="chips mt10">${p.tags.interests.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
      ${p.introShort ? `<p class="hint mt10" style="color:var(--text-light);">"${esc(p.introShort)}"</p>` : ""}
    </div>

    ${myCharmCardHtml()}
    ${myNobleHtml()}

    ${isPublic
      ? `<button type="button" class="btn btn-outline-danger mt10" data-action="confirm-private">비공개로 전환</button>
         <p class="hint center mt6">목록에서 바로 숨겨져요.</p>`
      : `<div class="note note-warn mt10"><span>🔒</span><span>다시 공개하면 목록에 보여요.</span></div>
         <button type="button" class="btn mt10" data-action="confirm-public">다시 공개하기</button>`}

    ${paidSectionHtml}

    <div class="section-title">공개 동의 · 계정 정보</div>
    <div class="card">
      <div class="check-item" style="padding-top:0; cursor:default;">
        <span class="txt"><b>${S.user?.isAnonymous ? "계정" : "이메일"}</b><small>${S.user?.isAnonymous ? "익명 계정 (아직 연결하지 않음)" : `${esc(S.user.email || "")} · 인증 완료`}</small></span>
      </div>
      <div class="check-item" style="cursor:default;">
        <span class="txt"><b>약관 동의 버전</b><small>${esc(S.myConsents?.termsVersion || CONSENT_VERSION)} · 공개 동의 ${S.myConsents?.publicProfile?.agreed ? "동의" : "철회"} · 수락 시 연락처 공개 ${S.myConsents?.contactReveal?.agreed ? "동의" : "철회"}</small></span>
      </div>
      <div class="check-item" style="cursor:default;">
        <span class="txt"><b>수락 시 공개할 연락 수단</b><small>${contact ? `${esc(CONTACT_KIND_LABEL[contact.type] || contact.type)} · ${esc(contact.value)} (서로 수락 후에만 공개)` : "아직 등록하지 않았어요 (프로필 수정에서 등록)"}</small></span>
      </div>
      <div class="check-item" style="cursor:default;">
        <span class="txt"><b>생년월일 · 태어난 시간</b><small>${esc(S.myPrivate?.birthDate || "")} ${esc(S.myPrivate?.birthTime || "")} · 본인만 확인 (누구에게도 비공개)</small></span>
      </div>
      ${values.length ? `<div class="check-item" style="cursor:default;"><span class="txt"><b>가치관</b><small>${esc(values.join(", "))}</small></span></div>` : ""}
      ${interests.length ? `<div class="check-item" style="cursor:default;"><span class="txt"><b>관심사 (전체)</b><small>${esc(interests.join(", "))}</small></span></div>` : ""}
    </div>

    ${editHtml}

    ${linkAccountHtml}

    ${S.blocks.size ? `<div class="section-title">차단 목록</div><div class="card">${blocksHtml}</div>` : ""}

    <div class="section-title">계정</div>
    <div class="card">
      <div class="btn-row">
        <button type="button" class="btn btn-ghost" data-action="logout">로그아웃</button>
        <button type="button" class="btn btn-outline-danger" data-action="confirm-delete-profile">프로필 삭제</button>
      </div>
      <p class="hint mt10">프로필을 삭제하면 목록에서 사라져요. 계정 탈퇴는 <a href="/contact/">문의</a>로 요청해 주세요.</p>
    </div>

    <p class="hint center mt14"><a href="/privacy/">개인정보처리방침</a> · <a href="/terms/">이용약관</a> · <a href="/contact/">문의</a></p>
  `;
  if (S.profileEditing) { bindEditPreviewCounters(); bindDobField(); bindNickField(); }
}

function bindEditPreviewCounters() {
  ["pf-intro-short", "pf-intro-long", "pf-saju-note"].forEach(id => {
    const el = document.getElementById(id);
    const cnt = document.getElementById(id + "-count");
    if (el && cnt) {
      const update = () => { cnt.textContent = String(el.value.length); };
      el.addEventListener("input", update);
      update();
    }
  });
}

async function submitProfileEdit(e) {
  e.preventDefault();
  setFormError("profile-error", "");
  const v = readProfileForm();
  const err = validateProfileForm(v, "edit");
  if (err) { setFormError("profile-error", err); return; }
  const btn = document.getElementById("profile-save-btn");
  if (btn) { btn.disabled = true; btn.textContent = "저장 중..."; }
  try {
    const uid = S.user.uid;
    const region = v.district && v.sido ? { sido: v.sido, district: v.district } : null;
    const jobField = v.job ? v.job : null;
    const contacts = v.contactValue ? { type: v.contactType, value: v.contactValue } : null;
    const meta = privateContactMeta(contacts);
    const buildEditBatch = (withMeta) => {
      const batch = writeBatch(db);
      batch.update(doc(db, "match_profiles", uid), {
        nickname: v.nick,
        region,
        jobField,
        introShort: v.introShort,
        tags: { interests: v.interests.slice(0, 3) },
        contactKinds: contacts ? [contacts.type] : [],
        updatedAt: serverTimestamp(),
        lastActiveAt: serverTimestamp()
      });
      batch.set(doc(db, "match_details", uid), {
        uid,
        introLong: v.introLong,
        interests: v.interests,
        values: v.values,
        datingStyle: v.datingStyle,
        sajuNote: v.sajuNote,
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, "match_private", uid), {
        uid,
        birthDate: S.myPrivate?.birthDate || "",
        birthTime: S.myPrivate?.birthTime || "",
        contacts,
        ...(withMeta ? meta : {}),
        updatedAt: serverTimestamp()
      });
      // 이미 수락된 인연의 연락처 교환 화면에도 바뀐 내 연락 수단을 바로 반영
      const acceptedMine = S.requests.filter(r => r.status === "accepted" && (r.fromUid === uid || r.toUid === uid));
      for (const r of acceptedMine) {
        const shareRef = doc(db, "match_requests", r.id, "contact_shares", uid);
        if (contacts) batch.set(shareRef, { type: contacts.type, value: contacts.value, updatedAt: serverTimestamp() });
        else batch.delete(shareRef);
      }
      return batch;
    };
    try {
      await buildEditBatch(true).commit();
    } catch (metaErr) {
      const hasMeta = "kakaoId" in meta || "authProvider" in meta || "kakaoUserId" in meta;
      if (metaErr?.code !== "permission-denied" || !hasMeta) throw metaErr;
      console.warn("profile meta fields rejected — retry without meta:", metaErr?.code);
      await buildEditBatch(false).commit();
    }
    await loadMyData();
    S.profileEditing = false;
    showToast("프로필을 저장했어요");
    renderProfile();
  } catch (e2) {
    console.error("profile save failed:", e2);
    setFormError("profile-error", e2?.code === "permission-denied" ? "저장 권한이 거부됐어요. 잠시 후 다시 시도해 주세요." : "저장에 실패했어요. 잠시 후 다시 시도해 주세요.");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "저장"; }
  }
}

/* ------------------------------------------------------------
 * 동작: 열람권 · 요청 · 수락 · 차단 · 신고 · 비공개
 * ------------------------------------------------------------ */
function openRequestModal(uid) {
  const p = S.profiles[uid];
  if (!p) { showToast("상대 프로필을 불러올 수 없어요"); return; }
  const elig = requestEligibility(uid);
  const remaining = Math.max(0, DAILY_REQUEST_LIMIT - countTodaySent());
  if (!elig.ok) {
    openModal(`
      <div class="modal-head"><h2>매칭 요청</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
      <div class="note note-warn mt10"><span>ℹ️</span><span>${esc(elig.reason)}</span></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="modal-close">닫기</button></div>`);
    return;
  }
  openModal(`
    <div class="modal-head"><h2>매칭 요청 보내기</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
    <p class="hint"><b>${esc(p.nickname)}</b> 님에게 한 줄 인사를 보내요.</p>
    <form id="request-form" data-uid="${esc(uid)}" novalidate>
      <div class="field" style="margin-top:8px;">
        <label for="req-msg">한 줄 인사 <span class="opt">(200자 이내)</span></label>
        <textarea class="textarea" id="req-msg" maxlength="200" placeholder="예) 안녕하세요, 프로필 잘 봤어요. 사주 얘기 재미있게 나눌 수 있을 것 같아요."></textarea>
        <div class="char-count"><span id="req-count">0</span> / 200</div>
      </div>
      <div class="note note-warn mt10"><span>⚠️</span><span>전화번호·SNS ID 등 연락처를 적으면 요청이 보내지지 않아요.</span></div>
      <div class="credit-bar light mt10">
        <div><div class="k">오늘 남은 요청</div><div class="v">${remaining} / ${DAILY_REQUEST_LIMIT}명</div></div>
        <span class="badge badge-soft">무료</span>
      </div>
      <div id="req-error" class="form-error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-action="modal-close">취소</button>
        <button type="submit" class="btn" style="flex:2;">요청 보내기 · 무료</button>
      </div>
    </form>`);
}

async function submitRequest(e) {
  e.preventDefault();
  setFormError("req-error", "");
  const form = e.target;
  const uid = form.dataset.uid;
  const msgEl = document.getElementById("req-msg");
  const message = (msgEl?.value || "").trim();
  const submitBtn = form.querySelector('button[type="submit"]');
  if (!message) { setFormError("req-error", "한 줄 인사를 입력해 주세요."); return; }
  if (message.length > 200) { setFormError("req-error", "200자 이내로 입력해 주세요."); return; }
  const contactKind = containsContactInfo(message);
  if (contactKind) { setFormError("req-error", `메시지에 ${contactKind}로 보이는 내용이 있어요. 연락처는 수락 후에 교환해요.`); return; }
  try {
    // 최신 요청 목록으로 한 번 더 확인(다른 탭·기기에서 보낸 요청 포함)
    await loadMyData();
    const elig = requestEligibility(uid);
    if (!elig.ok) { setFormError("req-error", elig.reason); return; }
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "보내는 중..."; }
    await addDoc(collection(db, "match_requests"), {
      fromUid: S.user.uid,
      toUid: uid,
      members: [S.user.uid, uid],
      message,
      status: "pending",
      createdAt: serverTimestamp(),
      respondedAt: null,
      expiresAt: Timestamp.fromMillis(Date.now() + REQUEST_TTL_MS)
    });
    closeModal();
    await loadMyData();
    showToast("요청을 보냈어요");
    if (S.screen === "detail" && S.targetUid === uid) await renderDetail(uid);
    else if (S.screen === "requests") paintRequests();
    else if (S.screen === "list") paintList();
  } catch (e2) {
    console.error("request send failed:", e2);
    setFormError("req-error", e2?.code === "permission-denied" ? "요청을 보낼 수 없어요. 프로필 공개 상태와 차단 여부를 확인해 주세요." : "요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "요청 보내기 · 무료"; }
  }
}

async function acceptRequest(reqId) {
  const req = S.requests.find(r => r.id === reqId);
  if (!req) return;
  if (!S.myProfile || S.myProfile.visibility !== "public") {
    openModal(`<div class="modal-head"><h2>수락할 수 없어요</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
      <div class="note note-warn mt10"><span>ℹ️</span><span>내 프로필이 비공개 상태예요. 수락하려면 프로필을 다시 공개해 주세요.</span></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="modal-close">닫기</button><button type="button" class="btn" style="flex:2;" data-action="go-tab" data-tab="profile">내 프로필로 가기</button></div>`);
    return;
  }
  const contact = S.myPrivate?.contacts;
  if (!contact || !contact.type || !contact.value) {
    openModal(`<div class="modal-head"><h2>연락 수단을 먼저 등록해 주세요</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
      <div class="note note-warn mt10"><span>🔒</span><span><b>수락하면</b> 내 연락 수단이 상대에게 공개돼요. '내 프로필'에서 먼저 등록해 주세요.</span></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-action="modal-close">닫기</button><button type="button" class="btn" style="flex:2;" data-action="go-profile-contact">연락 수단 등록하러 가기</button></div>`);
    return;
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "match_requests", reqId), { status: "accepted", respondedAt: serverTimestamp() });
    batch.set(doc(db, "match_requests", reqId, "contact_shares", S.user.uid), {
      type: contact.type, value: contact.value, updatedAt: serverTimestamp()
    });
    await batch.commit();
    await loadMyData();
    showToast("수락했어요 · 연락처가 공개됐어요");
    await renderContact(reqId);
  } catch (e) {
    console.error("accept failed:", e);
    showToast(e?.code === "permission-denied" ? "수락할 수 없어요. 차단 여부·프로필 상태를 확인해 주세요." : "수락하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

async function declineRequest(reqId) {
  try {
    await updateDoc(doc(db, "match_requests", reqId), { status: "declined", respondedAt: serverTimestamp() });
    await loadMyData();
    showToast("요청을 거절했어요");
    if (S.screen === "detail") await renderDetail(S.targetUid);
    else { await renderRequests(); }
  } catch (e) {
    console.error("decline failed:", e);
    showToast("거절하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

async function withdrawRequest(reqId) {
  try {
    await updateDoc(doc(db, "match_requests", reqId), { status: "withdrawn", respondedAt: serverTimestamp() });
    await loadMyData();
    showToast("요청을 취소했어요");
    if (S.screen === "detail") await renderDetail(S.targetUid);
    else paintRequests();
  } catch (e) {
    console.error("withdraw failed:", e);
    showToast("요청을 취소하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

async function shareMyContact(reqId) {
  const contact = S.myPrivate?.contacts;
  if (!contact || !contact.value) { showToast("먼저 내 프로필에서 연락 수단을 등록해 주세요"); return; }
  try {
    await setDoc(doc(db, "match_requests", reqId, "contact_shares", S.user.uid), {
      type: contact.type, value: contact.value, updatedAt: serverTimestamp()
    });
    showToast("내 연락처를 공개했어요");
    await renderContact(reqId);
  } catch (e) {
    console.error("share contact failed:", e);
    showToast("연락처를 공개하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

function confirmBlock(targetUid, after) {
  const p = S.profiles[targetUid];
  const name = p?.nickname || "이 사용자";
  openModal(`
    <div class="modal-head"><h2>${esc(name)} 님을 차단할까요?</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
    <div class="note note-warn mt10"><span>🚫</span><span>차단하면 <b>서로 목록·요청·연락처 화면이 보이지 않아요.</b> 보내던 요청은 취소돼요. '내 프로필'에서 언제든 차단을 해제할 수 있어요.</span></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" data-action="modal-close">취소</button>
      <button type="button" class="btn btn-outline-danger" style="flex:2; background:var(--danger); color:#fff;" data-action="do-block" data-uid="${esc(targetUid)}" data-after="${esc(after || "list")}">차단하기</button>
    </div>`);
}

async function doBlock(targetUid, after) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "match_blocks", `${S.user.uid}_${targetUid}`), {
      blocker: S.user.uid, blocked: targetUid, createdAt: serverTimestamp()
    });
    for (const r of S.requests) {
      if (r.fromUid === S.user.uid && r.toUid === targetUid && r.status === "pending") {
        batch.update(doc(db, "match_requests", r.id), { status: "withdrawn", respondedAt: serverTimestamp() });
      }
    }
    await batch.commit();
    closeModal();
    await loadMyData();
    showToast("차단했어요");
    if (after === "requests") await renderRequests();
    else await renderList();
  } catch (e) {
    console.error("block failed:", e);
    showToast("차단하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

async function unblockUser(uid) {
  try {
    await deleteDoc(doc(db, "match_blocks", `${S.user.uid}_${uid}`));
    await loadMyData();
    showToast("차단을 해제했어요");
    renderProfile();
  } catch (e) {
    console.error("unblock failed:", e);
    showToast("차단을 해제하지 못했어요.");
  }
}

function openReportModal(targetUid, requestId) {
  const p = S.profiles[targetUid];
  const name = p?.nickname || "이 사용자";
  openModal(`
    <div class="modal-head"><h2>${esc(name)} 님 신고하기</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
    <p class="hint">신고 내용은 운영자만 확인해요. 허위·보복 신고는 처리되지 않아요.</p>
    <form id="report-form" data-uid="${esc(targetUid)}" data-request-id="${esc(requestId || "")}" novalidate>
      <div class="field" style="margin-top:10px;">
        <label for="report-reason">신고 사유</label>
        <select class="select" id="report-reason">
          ${REPORT_REASONS.map(r => `<option value="${r[0]}">${esc(r[1])}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="report-detail">상황 설명 <span class="opt">(선택 · 500자 이내)</span></label>
        <textarea class="textarea" id="report-detail" maxlength="500" placeholder="어떤 일이 있었는지 간단히 적어 주세요."></textarea>
        <div class="char-count"><span id="report-count">0</span> / 500</div>
      </div>
      <div id="report-error" class="form-error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-action="modal-close">취소</button>
        <button type="submit" class="btn btn-outline-danger" style="flex:2;">신고 접수</button>
      </div>
    </form>`);
}

async function submitReport(e) {
  e.preventDefault();
  setFormError("report-error", "");
  const form = e.target;
  const targetUid = form.dataset.uid;
  const requestId = form.dataset.requestId || null;
  const reason = document.getElementById("report-reason")?.value || "other";
  const detail = (document.getElementById("report-detail")?.value || "").trim();
  if (detail.length > 500) { setFormError("report-error", "500자 이내로 입력해 주세요."); return; }
  try {
    await addDoc(collection(db, "match_reports"), {
      reporter: S.user.uid,
      target: targetUid,
      reason,
      detail,
      requestId: requestId || null,
      status: "open",
      createdAt: serverTimestamp()
    });
    closeModal();
    showToast("신고가 접수됐어요. 운영 확인 후 조치할게요");
  } catch (e2) {
    console.error("report failed:", e2);
    setFormError("report-error", "신고를 접수하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

function confirmPrivate() {
  openModal(`
    <div class="modal-head"><h2>비공개로 전환할까요?</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
    <div class="note note-warn mt10"><span>🔒</span><span>비공개로 전환하면 <b>즉시 목록에서 사라지고</b> 공개 동의가 철회돼요. 새 요청을 주고받을 수 없고, 상대가 보던 내 상세 정보도 잠겨요.</span></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" data-action="modal-close">취소</button>
      <button type="button" class="btn btn-outline-danger" style="flex:2; background:var(--danger); color:#fff;" data-action="do-private">비공개로 전환</button>
    </div>`);
}

async function doPrivate() {
  try {
    const uid = S.user.uid;
    const batch = writeBatch(db);
    batch.update(doc(db, "match_profiles", uid), { visibility: "private", updatedAt: serverTimestamp(), lastActiveAt: serverTimestamp() });
    batch.update(doc(db, "match_consents", uid), {
      publicProfile: { agreed: false, version: CONSENT_VERSION, at: serverTimestamp() },
      updatedAt: serverTimestamp()
    });
    // 내가 보낸 대기 중 요청은 취소
    for (const r of S.requests) {
      if (r.fromUid === uid && r.status === "pending") {
        batch.update(doc(db, "match_requests", r.id), { status: "withdrawn", respondedAt: serverTimestamp() });
      }
    }
    await batch.commit();
    closeModal();
    await loadMyData();
    showToast("비공개로 전환했어요. 목록에서 사라졌어요");
    renderProfile();
  } catch (e) {
    console.error("private failed:", e);
    showToast("비공개로 전환하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

function confirmPublic() {
  openModal(`
    <div class="modal-head"><h2>다시 공개할까요?</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
    <p class="hint">다시 공개하면 내 프로필이 매칭 목록에 보이고, 인증을 마친 다른 가입자가 궁합 점수를 볼 수 있어요.</p>
    <label class="check-item mt10" style="border-top:1px solid #f1f5f9; padding-top:10px;">
      <input type="checkbox" class="cb" id="republic-consent">
      <span class="txt"><b>(필수) 매칭 프로필 공개에 다시 동의합니다</b><small>공개 항목: 닉네임·성별·띠·연령대·지역(구)·직업군·한 줄 소개·관심사(3개)·일간/오행 요약·궁합 점수. 실명·생년월일·시간·이메일·연락처는 비공개로 유지돼요.</small></span>
    </label>
    <div id="republic-error" class="form-error hidden"></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" data-action="modal-close">취소</button>
      <button type="button" class="btn" style="flex:2;" data-action="do-public">다시 공개하기</button>
    </div>`);
}

async function doPublic() {
  if (!document.getElementById("republic-consent")?.checked) {
    setFormError("republic-error", "공개 동의에 체크해 주세요.");
    return;
  }
  try {
    const uid = S.user.uid;
    await updateDoc(doc(db, "match_consents", uid), {
      publicProfile: { agreed: true, version: CONSENT_VERSION, at: serverTimestamp() },
      updatedAt: serverTimestamp()
    });
    await updateDoc(doc(db, "match_profiles", uid), { visibility: "public", updatedAt: serverTimestamp(), lastActiveAt: serverTimestamp() });
    closeModal();
    await loadMyData();
    showToast("프로필을 다시 공개했어요");
    await renderList();
  } catch (e) {
    console.error("public failed:", e);
    setFormError("republic-error", "다시 공개하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

function confirmDeleteProfile() {
  openModal(`
    <div class="modal-head"><h2>프로필을 삭제할까요?</h2><button type="button" class="modal-close" data-action="modal-close">✕</button></div>
    <div class="note note-warn mt10"><span>🗑</span><span>목록·상세 프로필과 비공개 정보(생년월일·연락 수단)가 삭제돼요. 다시 등록할 수 있어요.</span></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" data-action="modal-close">취소</button>
      <button type="button" class="btn btn-outline-danger" style="flex:2; background:var(--danger); color:#fff;" data-action="do-delete-profile">프로필 삭제</button>
    </div>`);
}

async function doDeleteProfile() {
  try {
    const uid = S.user.uid;
    const batch = writeBatch(db);
    batch.delete(doc(db, "match_profiles", uid));
    batch.delete(doc(db, "match_details", uid));
    batch.delete(doc(db, "match_private", uid));
    await batch.commit();
    closeModal();
    await loadMyData();
    S.profileEditing = false;
    showToast("프로필을 삭제했어요");
    renderRegister();
  } catch (e) {
    console.error("delete profile failed:", e);
    showToast("프로필을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

async function copyText(value) {
  const text = String(value || "");
  if (!text) return;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast("복사했어요");
  } catch (e) {
    showToast("복사하지 못했어요. 길게 눌러 복사해 주세요.");
  }
}

/* ------------------------------------------------------------
 * 인증 동작
 * ------------------------------------------------------------ */
function authErrorMessage(code) {
  switch (code) {
    case "auth/email-already-in-use": return "이미 가입된 이메일이에요. 로그인하거나 비밀번호를 재설정해 주세요.";
    case "auth/invalid-email": return "이메일 형식이 올바르지 않아요.";
    case "auth/weak-password": return "비밀번호는 8자 이상으로 정해 주세요.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found": return "이메일 또는 비밀번호가 올바르지 않아요.";
    case "auth/too-many-requests": return "시도가 너무 많아요. 잠시 후 다시 시도해 주세요.";
    case "auth/network-request-failed": return "네트워크 연결을 확인해 주세요.";
    case "auth/operation-not-allowed": return "이메일 로그인이 아직 설정되지 않았어요. (Firebase Console 설정 필요)";
    case "auth/unauthorized-domain": return "이 도메인은 Firebase 승인 도메인에 없어요. (관리자 설정 필요)";
    default: return "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
  }
}

/* ------------------------------------------------------------
 * Google 원클릭 간편 로그인
 *  - 팝업(signInWithPopup) 우선, 팝업이 막히는 환경(모바일 인앱 브라우저 등)은
 *    전체 페이지 이동(signInWithRedirect)으로 자동 전환한다.
 *  - Google 계정은 이메일 인증이 완료된 것으로 Firebase가 처리하므로(email_verified=true)
 *    가입 즉시 매칭 프로필 등록 화면으로 이어지고, match_users/{uid}에도 기록된다.
 * ------------------------------------------------------------ */
let googleSignInBusy = false;

function setGoogleAuthError(message) {
  S.googleAuthError = message || "";
  const el = document.getElementById("google-auth-error");
  if (el) {
    el.textContent = S.googleAuthError;
    el.classList.toggle("hidden", !S.googleAuthError);
  }
}

function googleAuthErrorMessage(code) {
  // 앱 네이티브(v1.0.5+) Google 로그인 실패 코드 — account.js 의 코드별 한글 안내를 그대로 쓴다
  if (String(code || "").indexOf("auth/native-") === 0) return sharedGoogleAuthErrorMessage({ code });
  // 인앱 브라우저(인스타그램·카카오톡 등): Google OAuth 가 막힌다 → account.js 안내 문구로 분기
  if (code === "auth/inapp-browser-blocked" || isInAppBrowser()) {
    return sharedGoogleAuthErrorMessage({ code: code || "auth/inapp-browser-blocked", inapp: true });
  }
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "";
    case "auth/account-exists-with-different-credential":
      return "이미 이메일로 가입된 주소예요. 아래 '이메일로 로그인 · 가입하기'에서 같은 이메일로 로그인해 주세요.";
    case "auth/unauthorized-domain":
      return "이 도메인은 Firebase 승인 도메인에 없어요. (관리자 설정 필요)";
    case "auth/network-request-failed":
      return "네트워크 연결을 확인해 주세요.";
    case "auth/operation-not-allowed":
      return "Google 로그인이 아직 설정되지 않았어요. (Firebase Console 설정 필요)";
    case "auth/too-many-requests":
      return "시도가 너무 많아요. 잠시 후 다시 시도해 주세요.";
    case "auth/popup-blocked":
      return "팝업이 차단돼 있어요. 브라우저 설정에서 팝업을 허용하거나, 아래 '이메일로 로그인 · 가입하기'를 이용해 주세요.";
    case "auth/operation-not-supported-in-this-environment":
      return "이 브라우저에서는 Google 팝업 로그인을 쓸 수 없어요. Chrome·Safari 같은 브라우저에서 열어 주세요.";
    default:
      return "Google 로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.";
  }
}

function newGoogleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

function logMatchingLoginError(code) {
  const c = String(code || "auth/unknown");
  if (c === "auth/inapp-browser-blocked") return; // account.js getInAppBlockError 가 이미 기록
  try {
    if (typeof window.gtag === "function") {
      window.gtag("event", "login_error", {
        code: c, location: "matching_google", page: location.pathname,
        inapp: isInAppBrowser(), method: "google"
      });
    }
  } catch (_) { /* ignore */ }
}

function handleGoogleAuthFailure(e) {
  const code0 = e?.code || "";
  console.warn("google sign-in failed:", code0, e);
  logMatchingLoginError(code0);
  if (code0 === "auth/popup-closed-by-user" || code0 === "auth/cancelled-popup-request") return; // 사용자가 닫음
  if (code0 === "auth/native-cancelled") return; // 앱 네이티브 계정 선택 취소 — 오류 문구 없음
  const code = code0;
  S.googleAuthError = googleAuthErrorMessage(code);
  if (code === "auth/account-exists-with-different-credential") {
    // 같은 이메일의 기존 이메일 계정 사용자: 이메일 로그인 폼을 펼치고 주소를 채워 준다.
    S.authEmail = e?.customData?.email || S.authEmail || "";
    S.authMode = "login";
    S.authEmailOpen = true;
    S.authNotice = "";
  }
  if (S.screen === "auth") {
    renderAuth();
    if (S.authEmailOpen) setTimeout(() => { const pw = document.getElementById("auth-pw"); if (pw) pw.focus({ preventScroll: true }); }, 40);
  }
}

async function signInWithGoogle() {
  if (googleSignInBusy) return;
  googleSignInBusy = true;
  setGoogleAuthError("");
  S.authNotice = "";
  const btn = document.getElementById("btn-google-signin");
  const label = btn?.querySelector(".g-login-label");
  if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
  if (label) label.textContent = "Google 계정 확인 중…";
  let signedInUser = null;
  try {
    // 계측(계정 공통 sessionStorage 호환): login_cta_click + sajuLoginCtaPending → 로그인 성공 시 login_success
    trackSharedLoginCta("matching_google", location.pathname);
    // 앱(Android v1.0.5+ WebView): 네이티브 Google 계정 선택(Credential Manager) → ID 토큰 →
    //   페이지의 window.__sajuAuthBridge.signInWithGoogleIdToken(account.js) 이 Firebase 로그인을 마친다.
    const nb = (typeof window !== "undefined") ? window.__sajuNativeBridge : null;
    if (nb && nb.isNative === true && nb.platform === "android" && typeof nb.signInWithGoogleNative === "function") {
      const res = await nb.signInWithGoogleNative({ location: "matching_google", page: location.pathname });
      if (res && res.ok) {
        signedInUser = res.user || auth.currentUser || null;
        return signedInUser;
      }
      const ne = new Error((res && res.message) || "Google sign-in failed");
      ne.code = (res && res.code) || "auth/native-failed";
      throw ne;
    }
    // 인앱 브라우저면 팝업을 열지 않고 안내 시트(외부 브라우저 열기 + 이메일 로그인 링크) 표시
    const inAppErr = getInAppBlockError({ location: "matching_google", page: location.pathname });
    if (inAppErr) throw inAppErr;
    await setPersistence(auth, browserLocalPersistence);
    const cred = await signInWithPopup(auth, newGoogleProvider());
    const user = cred?.user;
    if (user) {
      try { await user.getIdToken(true); } catch (_) { /* onAuthStateChanged에서 처리 */ }
      signedInUser = user;
    }
  } catch (e) {
    const code = e?.code || "";
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      // 팝업이 막히는 환경: 리다이렉트 방식으로 계속
      try {
        try { sessionStorage.setItem(GOOGLE_REDIRECT_MARK, "1"); } catch (_) { /* ignore */ }
        await signInWithRedirect(auth, newGoogleProvider());
        return signedInUser;
      } catch (e2) {
        handleGoogleAuthFailure(e2);
      }
    } else {
      handleGoogleAuthFailure(e);
    }
  } finally {
    googleSignInBusy = false;
    if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    if (label) label.textContent = "Google로 계속하기";
  }
  return signedInUser;
}

/* ------------------------------------------------------------
 * 카카오 로그인
 *  - 앱(Android v1.0.7+ WebView): 네이티브 카카오 SDK 로그인 → Worker(/auth/kakao) → Firebase 커스텀 토큰 로그인.
 *  - 웹: Kakao JS SDK authorize 로 같은 탭 이동 → 돌아오면 account.js 가 로그인을 마치고
 *        ?from=kakao_login 으로 이 화면에 돌아온다(handleUser 가 '카카오 로그인 완료' 안내).
 * ------------------------------------------------------------ */
let kakaoSignInBusy = false;

function setKakaoAuthError(message) {
  S.kakaoAuthError = message || "";
  const el = document.getElementById("kakao-auth-error");
  if (el) {
    el.textContent = S.kakaoAuthError;
    el.classList.toggle("hidden", !S.kakaoAuthError);
  }
}

async function signInWithKakaoMatching() {
  if (kakaoSignInBusy) return;
  kakaoSignInBusy = true;
  setGoogleAuthError("");
  setKakaoAuthError("");
  S.authNotice = "";
  const btn = document.getElementById("btn-kakao-signin");
  const label = btn?.querySelector(".k-login-label");
  if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
  if (label) label.textContent = "카카오 로그인 확인 중…";
  let signedInUser = null;
  try {
    trackSharedLoginCta("matching_kakao", location.pathname);
    const u = await signInWithKakao({ location: "matching_kakao", page: location.pathname });
    if (u) {
      signedInUser = u;
      try { await u.getIdToken(true); } catch (_) { /* onAuthStateChanged에서 처리 */ }
    }
  } catch (e) {
    const code = e?.code || "auth/kakao-failed";
    console.warn("kakao sign-in failed:", code, e);
    if (code !== "auth/kakao-native-cancelled") {
      try {
        if (typeof window.gtag === "function") {
          window.gtag("event", "login_error", { code, location: "matching_kakao", page: location.pathname, method: "kakao" });
        }
      } catch (_) { /* ignore */ }
      S.kakaoAuthError = kakaoAuthErrorMessage(e);
      if (S.screen === "auth") renderAuth();
    }
  } finally {
    kakaoSignInBusy = false;
    const b = document.getElementById("btn-kakao-signin");
    if (b) { b.disabled = false; b.removeAttribute("aria-busy"); }
    const l = b?.querySelector(".k-login-label");
    if (l) l.textContent = "카카오 로그인";
  }
  return signedInUser;
}

/* 로그인 없이 익명으로 바로 시작 — 가입 절차 없이 프로필 등록까지 이어 간다.
 *  나중에 '내 프로필'에서 Google·이메일을 연결하면 같은 uid 를 그대로 이어받는다. */
async function signInAnonymousStart() {
  setGoogleAuthError("");
  S.authNotice = "";
  const btn = document.getElementById("btn-anon-start");
  if (btn) { btn.disabled = true; btn.textContent = "익명으로 시작하는 중…"; }
  try {
    trackSharedLoginCta("matching_anon", location.pathname);
    await setPersistence(auth, browserLocalPersistence);
    S.loginNotice = "익명으로 시작했어요! 닉네임은 자동으로 채워 뒀어요. 확인만 누르면 바로 시작돼요.";
    await signInAnonymously(auth);
    // onAuthStateChanged → handleUser → 프로필이 없으면 renderRegister
  } catch (e) {
    const code = e?.code || "";
    console.warn("anonymous sign-in failed:", code, e);
    const msg = code === "auth/operation-not-allowed"
      ? "익명 시작이 아직 준비 중이에요. 잠시 후 다시 시도해 주세요."
      : code === "auth/network-request-failed" ? "네트워크 연결을 확인해 주세요."
      : "익명으로 시작하지 못했어요. 잠시 후 다시 시도해 주세요.";
    S.googleAuthError = msg;
    if (S.screen === "auth") renderAuth();
  } finally {
    const b = document.getElementById("btn-anon-start");
    if (b) { b.disabled = false; b.textContent = "로그인 없이 익명으로 바로 시작하기"; }
  }
}

/* 익명 계정에 Google 계정 연결(linkWithPopup → 막히면 linkWithRedirect). uid 유지. */
async function linkGoogleToAccount() {
  const user = auth.currentUser || S.user;
  if (!user || !user.isAnonymous) return;
  const btn = document.getElementById("btn-link-google");
  if (btn) btn.disabled = true;
  const label = btn?.querySelector("span");
  if (label) label.textContent = "Google 계정 확인 중…";
  try {
    const inAppErr = getInAppBlockError({ location: "matching_profile_link_google", page: location.pathname });
    if (inAppErr) throw inAppErr;
    await setPersistence(auth, browserLocalPersistence);
    const provider = newGoogleProvider();
    try {
      await linkWithPopup(user, provider);
    } catch (e) {
      const c = e?.code || "";
      if (c === "auth/popup-blocked" || c === "auth/operation-not-supported-in-this-environment") {
        await linkWithRedirect(user, provider);
        return;
      }
      throw e;
    }
    try { await user.reload(); } catch (_) { /* ignore */ }
    try { await user.getIdToken(true); } catch (_) { /* ignore */ }
    const u2 = auth.currentUser || user;
    lastAuthKey = u2 ? `${u2.uid}:${u2.emailVerified ? "v" : "n"}:${u2.isAnonymous ? "anon" : "user"}` : null;
    showToast("Google 계정을 연결했어요 · 이제 다른 기기에서도 이어서 쓸 수 있어요", 3200);
    await handleUser(u2);
  } catch (e) {
    const code = e?.code || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
    console.warn("link google failed:", code, e);
    let msg = "Google 계정을 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
    if (code === "auth/credential-already-in-use") msg = "이미 다른 계정에 연결된 Google 계정이에요. 다른 Google 계정으로 다시 시도해 주세요.";
    else if (code === "auth/provider-already-linked") msg = "이미 연결된 계정이에요.";
    else if (code === "auth/email-already-in-use") msg = "이 이메일로 이미 가입된 계정이 있어요.";
    else if (code === "auth/inapp-browser-blocked" || isInAppBrowser()) msg = sharedGoogleAuthErrorMessage({ code: code || "auth/inapp-browser-blocked", inapp: true });
    showToast(msg, 3400);
  } finally {
    const b = document.getElementById("btn-link-google");
    if (b) { b.disabled = false; const l = b.querySelector("span"); if (l) l.textContent = "Google 계정 연결하기"; }
  }
}

/* 리다이렉트 로그인에서 돌아왔을 때의 결과 처리 (오류 안내용) */
(async () => {
  try {
    const res = await getRedirectResult(auth);
    if (res && res.user) {
      try { await res.user.getIdToken(true); } catch (_) { /* ignore */ }
    }
  } catch (e) {
    handleGoogleAuthFailure(e);
  } finally {
    try { sessionStorage.removeItem(GOOGLE_REDIRECT_MARK); } catch (_) { /* ignore */ }
  }
})();

async function submitAuth(e) {
  e.preventDefault();
  setFormError("auth-error", "");
  const email = (document.getElementById("auth-email")?.value || "").trim();
  const pw = document.getElementById("auth-pw")?.value || "";
  const pw2 = document.getElementById("auth-pw2")?.value || "";
  const mode = S.authMode;
  S.authEmail = email;
  if (!email) { setFormError("auth-error", "이메일을 입력해 주세요."); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setFormError("auth-error", "이메일 형식이 올바르지 않아요."); return; }
  if (pw.length < 8) { setFormError("auth-error", "비밀번호는 8자 이상으로 정해 주세요."); return; }
  if (mode === "signup") {
    if (pw !== pw2) { setFormError("auth-error", "비밀번호 확인이 일치하지 않아요."); return; }
    if (!document.getElementById("auth-adult")?.checked) { setFormError("auth-error", "만 19세 이상 확인에 체크해 주세요."); return; }
  }
  const btn = document.getElementById("auth-submit");
  if (btn) { btn.disabled = true; btn.textContent = "처리 중..."; }
  try {
    if (mode === "signup") {
      const cred = await createUserWithEmailAndPassword(auth, email, pw);
      const user = cred.user;
      S.verificationSentAt = Date.now();
      await syncSignupRecord(user); // 회원가입 기록(이메일·인증 여부·가입일시) — 관리자 페이지용
      try {
        await sendEmailVerification(user, { url: VERIFY_CONTINUE_URL, handleCodeInApp: false });
      } catch (e2) {
        console.warn("verification email send failed:", e2);
        showToast("인증 메일을 보내지 못했어요. 아래 '인증 메일 다시 보내기'를 눌러 주세요.", 3500);
      }
      lastAuthKey = `${user.uid}:false`;
      S.authNotice = "";
      renderVerify();
    } else {
      await signInWithEmailAndPassword(auth, email, pw);
      // onAuthStateChanged 가 화면을 전환
    }
  } catch (e3) {
    console.error("auth failed:", e3);
    setFormError("auth-error", authErrorMessage(e3?.code || ""));
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = mode === "signup" ? "가입하고 인증 메일 받기" : "로그인"; }
  }
}

async function resendVerification() {
  const user = auth.currentUser;
  if (!user) { renderAuth(); return; }
  const btn = document.getElementById("btn-resend");
  const msg = document.getElementById("verify-msg");
  const remain = 60000 - (Date.now() - S.verificationSentAt);
  if (remain > 0) { if (msg) msg.textContent = `${Math.ceil(remain / 1000)}초 뒤에 다시 시도해 주세요.`; return; }
  if (btn) { btn.disabled = true; btn.textContent = "보내는 중..."; }
  try {
    await sendEmailVerification(user, { url: VERIFY_CONTINUE_URL, handleCodeInApp: false });
    S.verificationSentAt = Date.now();
    if (msg) msg.textContent = "인증 메일을 다시 보냈어요. 스팸함도 확인해 주세요.";
    showToast("인증 메일을 다시 보냈어요");
    setTimeout(() => { if (btn) { btn.disabled = false; btn.textContent = "인증 메일 다시 보내기"; } }, 60000);
  } catch (e) {
    console.error("resend failed:", e);
    if (msg) msg.textContent = authErrorMessage(e?.code || "");
    if (btn) { btn.disabled = false; btn.textContent = "인증 메일 다시 보내기"; }
  }
}

async function checkVerification() {
  const user = auth.currentUser;
  if (!user) { renderAuth(); return; }
  const btn = document.getElementById("btn-check-verify");
  const msg = document.getElementById("verify-msg");
  if (btn) { btn.disabled = true; btn.textContent = "확인 중..."; }
  try {
    await reload(user);
    if (user.emailVerified) {
      await user.getIdToken(true);
      lastAuthKey = `${user.uid}:true`;
      showToast("이메일 인증이 완료됐어요!");
      await handleUser(user);
    } else {
      if (msg) msg.textContent = "아직 인증이 확인되지 않았어요. 메일의 인증 링크를 누른 뒤 다시 확인해 주세요.";
    }
  } catch (e) {
    console.error("verify check failed:", e);
    if (msg) msg.textContent = authErrorMessage(e?.code || "");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "인증 확인"; }
  }
}

async function forgotPassword() {
  const email = (document.getElementById("auth-email")?.value || S.authEmail || "").trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    S.authEmail = email;
    renderAuth();
    setFormError("auth-error", "비밀번호를 재설정할 이메일을 먼저 입력해 주세요.");
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    S.authNotice = `${email} 주소로 비밀번호 재설정 메일을 보냈어요.`;
    renderAuth();
  } catch (e) {
    setFormError("auth-error", authErrorMessage(e?.code || ""));
  }
}

/* ------------------------------------------------------------
 * 인증 상태 처리
 * ------------------------------------------------------------ */
/* 회원가입 기록 match_users/{uid}
 *  - 관리자 페이지(/admin/)의 '매칭 회원가입' 목록에서 이메일·인증 여부·가입일시를 보여 주기 위한 최소 기록.
 *  - 이메일은 공개 프로필(match_profiles)에 넣지 않고, 본인·관리자만 읽는 이 문서에만 둔다.
 *  - 규칙이 이메일·인증 여부를 Auth 토큰 값과 일치하도록 강제한다. */
async function syncSignupRecord(user) {
  if (!user || !user.uid || !user.email) return;
  try {
    let verified = !!user.emailVerified;
    try {
      const tr = await user.getIdTokenResult();
      verified = tr?.claims?.email_verified === true;
    } catch (_) { /* 토큰 확인 실패 시 user.emailVerified 사용 */ }
    const ref = doc(db, "match_users", user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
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
  } catch (e) {
    console.warn("signup record sync skipped:", e?.code || e);
  }
}

/* 매칭 회원 자격: 이메일 인증을 마쳤거나, 로그인 없이 시작한 익명 계정, 또는 카카오 로그인(커스텀 토큰 uid kakao:<회원번호>) */
function isKakaoProviderUser(user) {
  return !!(user && String(user.uid || "").indexOf("kakao:") === 0);
}
function isMemberVerified(user = S.user) {
  return !!(user && (user.emailVerified || user.isAnonymous || isKakaoProviderUser(user)));
}

async function handleUser(user) {
  S.user = user || null;
  if (!user) {
    S.myProfile = null; S.myPrivate = null; S.myDetails = null; S.myConsents = null; S.myCredit = null;
    S.views = {}; S.blocks = new Set(); S.requests = []; S.ledger = []; S.profiles = {}; S.candidates = null;
    S.profileEditing = false;
    S.regPrefill = null; S.regNick = ""; S.regNickTouched = false; S.loginNotice = ""; S.lastUid = null;
    S.authClaims = null; S.authProvider = ""; S.kakaoUserId = "";
    if (new URLSearchParams(location.search).get("verified") === "1") {
      S.authNotice = "이메일 인증이 완료됐어요. 로그인해 주세요.";
      history.replaceState(history.state, "", BASE_PATH);
    }
    await ensurePoolLoaded();
    renderAuth();
    return;
  }
  // 카카오 로그인(커스텀 토큰 uid kakao:<회원번호>)은 먼저 ID 토큰의 커스텀 클레임(provider·kakao_id)을 읽어 둔다.
  if (isKakaoProviderUser(user) && !S.authClaims) {
    try { const tr = await user.getIdTokenResult(); S.authClaims = tr?.claims || null; } catch (_) { /* ignore */ }
  }
  syncAuthMeta(user);
  if (!isMemberVerified(user)) { await syncSignupRecord(user); await ensurePoolLoaded(); renderVerify(); return; }

  // 다른 기기·탭에서 인증을 마친 경우 캐시된 ID 토큰의 email_verified 클레임이 아직 false 일 수 있다.
  // Firestore 규칙(isVerified)이 새 토큰을 보도록 클레임을 확인하고 필요하면 강제로 갱신한다.
  try {
    const tokenResult = await user.getIdTokenResult();
    S.authClaims = tokenResult?.claims || S.authClaims;
    if (!user.isAnonymous && !isKakaoProviderUser(user) && tokenResult?.claims?.email_verified !== true) {
      await user.getIdToken(true);
    }
  } catch (e) {
    console.warn("id token refresh check failed:", e);
  }
  syncAuthMeta(user);

  await syncSignupRecord(user); // 인증 완료 반영

  const hadVerifiedParam = new URLSearchParams(location.search).get("verified") === "1";
  if (hadVerifiedParam) {
    history.replaceState(history.state, "", BASE_PATH);
    showToast("이메일 인증이 완료됐어요!");
  }
  // 로그인 직후 이리로 넘어온 경우(?from=email_link · google_login) 등록 화면에서 안내를 보여 준다
  if (!S.loginNotice) {
    try {
      const q = new URLSearchParams(location.search);
      const fromParam = q.get("from");
      if (fromParam === "email_link" || fromParam === "google_login" || fromParam === "anonymous" || fromParam === "kakao_login") {
        const how = fromParam === "email_link" ? "이메일 로그인" : (fromParam === "google_login" ? "Google 로그인" : (fromParam === "kakao_login" ? "카카오 로그인" : "익명 시작"));
        S.loginNotice = `${how} 완료! 닉네임은 자동으로 채워 뒀어요. 확인만 누르면 바로 시작돼요.`;
        q.delete("from");
        const qs = q.toString();
        history.replaceState(history.state, "", BASE_PATH + (qs ? "?" + qs : "") + location.hash);
      }
    } catch (_) { /* ignore */ }
    if (!S.loginNotice && S.authProvider === "kakao") {
      S.loginNotice = "카카오 로그인 완료! 닉네임은 자동으로 채워 뒀어요. 확인만 누르면 바로 시작돼요.";
    }
  }
  // 사용자가 바뀌면 등록 화면 자동 채움 상태를 새로 잡는다
  if (user.uid !== S.lastUid) {
    S.lastUid = user.uid;
    S.regPrefill = null; S.regNick = ""; S.regNickTouched = false;
    S.formGender = (S.prefill && S.prefill.gender) ? S.prefill.gender : "";
  }

  screenEl.innerHTML = loadingHtml("내 정보를 불러오는 중이에요…");
  S.screen = "loading";
  syncChrome();
  try {
    await Promise.all([ensurePoolLoaded(), loadMyData()]);
  } catch (e) {
    console.error("load my data failed:", e);
    screenEl.innerHTML = `<h1>정보를 불러오지 못했어요</h1><div class="note note-warn mt14"><span>⚠️</span><span>잠시 후 다시 시도해 주세요.</span></div><button type="button" class="btn mt14" data-action="reload-app">다시 시도</button>`;
    return;
  }
  if (S.myProfile) {
    if (S.prefill) clearMatchingPrefill();
    await renderList();
  } else {
    renderRegister();
  }
  await resumeAdultReturnRoute();
}

/* ------------------------------------------------------------
 * 비밀 해석 로그인 게이트 연결 (saju-noble.js · 2026-12-27)
 *  - 예시·미인증 후보 상세의 「비밀 해석」 아코디언은 로그인(이메일 인증) 전에는 잠금.
 *  - 잠금 카드를 누르면 Google 로그인 팝업(signInWithGoogle)을 열고,
 *    완료되면 보고 있던 상세 화면으로 돌아와 그 아코디언을 자동으로 펼친다.
 * ------------------------------------------------------------ */
const ADULT_RETURN_KEY = "sajuMatchAdultReturn";
const ADULT_RETURN_TTL_MS = 20 * 60 * 1000;
const GOOGLE_REDIRECT_MARK = "sajuMatchGoogleRedirect";

function rememberAdultReturnRoute() {
  const route = smRouteOfScreen();
  if (!route || !/^#(s|p|d)=/.test(route)) return;
  try { sessionStorage.setItem(ADULT_RETURN_KEY, JSON.stringify({ route, at: Date.now() })); } catch (_) { /* ignore */ }
}

async function resumeAdultReturnRoute() {
  let ret = null;
  try {
    const raw = sessionStorage.getItem(ADULT_RETURN_KEY);
    if (raw) { sessionStorage.removeItem(ADULT_RETURN_KEY); ret = JSON.parse(raw); }
  } catch (_) { ret = null; }
  if (!ret || !ret.route || (Date.now() - (Number(ret.at) || 0)) > ADULT_RETURN_TTL_MS) return;
  if (!(S.user && isMemberVerified(S.user) && S.myProfile)) return;
  const r = smParseRoute(ret.route);
  if (!r || !r.key) return;
  smSuppressPush = true;
  try {
    if (r.screen === "sampleDetail") renderSampleDetail(r.key);
    else if (r.screen === "poolDetail") renderPoolDetail(r.key);
    else if (r.screen === "detail") await renderDetail(r.key);
    else return;
  } catch (e) {
    console.warn("adult gate return failed:", e?.code || e);
    return;
  } finally {
    smSuppressPush = false;
  }
  try { refreshNobleBlocks("secret"); } catch (_) { /* ignore */ }
  showToast("🔓 Google 로그인 완료 — 비밀 해석을 열었어요.");
}

setAdultGate({
  isLoggedIn: () => !!(S.user && isMemberVerified(S.user)),
  login: async () => {
    rememberAdultReturnRoute();
    let user = null;
    try { user = await signInWithGoogle(); } catch (_) { user = null; }
    if (!user || !user.emailVerified) {
      // 팝업을 닫았거나 실패한 경우 — 전체 페이지 이동(리다이렉트)으로 넘어가는 중이 아니면 돌아올 화면 표시를 지운다.
      let redirecting = false;
      try { redirecting = !!sessionStorage.getItem(GOOGLE_REDIRECT_MARK); } catch (_) { /* ignore */ }
      if (!redirecting) { try { sessionStorage.removeItem(ADULT_RETURN_KEY); } catch (_) { /* ignore */ } }
      return null;
    }
    return user;
  }
});

let lastAuthKey = null;

onAuthStateChanged(auth, async (user) => {
  try {
    if (user && !user.isAnonymous && !user.emailVerified && new URLSearchParams(location.search).get("verified") === "1") {
      await reload(user);
      if (user.emailVerified) await user.getIdToken(true);
    }
  } catch (e) { console.warn("reload check failed:", e); }
  const key = user ? `${user.uid}:${user.emailVerified ? "v" : "n"}:${user.isAnonymous ? "anon" : "user"}` : "anon";
  if (key === lastAuthKey) return;
  lastAuthKey = key;
  smReplaceNext(); // 로그인·로그아웃으로 화면이 바뀔 때는 새 기록을 쌓지 않고 현재 항목을 바꾼다
  await handleUser(user);
});

/* ------------------------------------------------------------
 * 이벤트 위임
 * ------------------------------------------------------------ */
function goTab(tab) {
  closeModal();
  S.profileEditing = false;
  if (tab === "list") { renderList(); return; }
  if (tab === "requests") { renderRequests(); return; }
  if (tab === "profile") { renderProfile(); return; }
}

document.addEventListener("click", async (e) => {
  const tabBtn = e.target.closest("#tabbar button[data-tab]");
  if (tabBtn) { goTab(tabBtn.dataset.tab); return; }

  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;

  if (action === "modal-backdrop") {
    if (e.target === el) {
      if (typeof S.moreAdCancel === "function") { S.moreAdCancel(false); return; }
      closeModal();
    }
    return;
  }
  if (action === "modal-close") {
    if (typeof S.moreAdCancel === "function") { S.moreAdCancel(false); return; }
    closeModal();
    return;
  }

  switch (action) {
    case "logout": {
      closeModal();
      try { await signOut(auth); } catch (e2) { console.warn(e2); }
      return;
    }
    case "reload-app": {
      try { await loadMyData(); if (!S.myProfile) renderRegister(); else await renderList(); } catch (_) { location.reload(); }
      return;
    }
    case "google-signin": { await signInWithGoogle(); return; }
    case "kakao-signin": { await signInWithKakaoMatching(); return; }
    case "anon-signin": { await signInAnonymousStart(); return; }
    case "profile-link-google": { await linkGoogleToAccount(); return; }
    case "profile-link-email": {
      try { trackSharedLoginCta("profile_link_email", location.pathname); } catch (_) { /* ignore */ }
      openEmailLinkDialog({ lang: "ko", location: "profile_link_email", page: location.pathname });
      return;
    }
    case "auth-mode": {
      S.authMode = el.dataset.mode === "signup" ? "signup" : "login";
      S.authNotice = "";
      S.authEmailOpen = true;
      renderAuth();
      return;
    }
    case "forgot-password": { await forgotPassword(); return; }
    case "resend-verification": { await resendVerification(); return; }
    case "check-verification": { await checkVerification(); return; }
    case "gender-select": {
      const g = normGender(el.dataset.value) === "female" ? "female" : "male";
      S.formGender = g;
      document.querySelectorAll('[data-action="gender-select"]').forEach(b => b.classList.toggle("on", b.dataset.value === S.formGender));
      // 프로필이 아직 없는 상태(로그인 전·인증 대기·등록 전)에는 폼에서 고른 성별을 샘플 기준에도 즉시 반영한다.
      if (!(S.user && isMemberVerified(S.user) && S.myProfile)) {
        if (!S.sampleMine) S.sampleMine = { dob: SAMPLE_DEFAULT_ME.dob, time: SAMPLE_DEFAULT_ME.time, gender: g, source: "default" };
        S.sampleMine.gender = g;
        S.sampleGender = g;
        resetSampleDeckProgress();
        refreshSampleDeckInPlace();
      }
      if (S.screen === "register") updateRegPreview();
      return;
    }
    case "contact-type-select": {
      S.formContactType = el.dataset.value;
      document.querySelectorAll('[data-action="contact-type-select"]').forEach(b => b.classList.toggle("on", b.dataset.value === S.formContactType));
      const label = document.querySelector('label[for="pf-contact-value"]');
      if (label) label.innerHTML = `${esc(CONTACT_KIND_LABEL[S.formContactType] || "연락 수단")} 값`;
      const input = document.getElementById("pf-contact-value");
      if (input) input.placeholder = CONTACT_KIND_PLACEHOLDER[S.formContactType] || "예) winterwood_k";
      const hint = document.getElementById("pf-contact-hint");
      if (hint) hint.textContent = CONTACT_KIND_HINT[S.formContactType] || "";
      return;
    }
    case "go-tab": { goTabBack(el.dataset.tab); return; }
    case "deck-prev": {
      const d = document.querySelector(`.deck[data-deck-id="${el.dataset.deck}"]`);
      if (d) deckGo(el.dataset.deck, Number(d.dataset.deckIndex || 0) - 1);
      return;
    }
    case "deck-next": {
      const d = document.querySelector(`.deck[data-deck-id="${el.dataset.deck}"]`);
      if (d) deckGo(el.dataset.deck, Number(d.dataset.deckIndex || 0) + 1);
      return;
    }
    case "deck-dot": {
      deckGo(el.dataset.deck, Number(el.dataset.index || 0));
      return;
    }
    case "more-unlock": {
      await requestMoreCandidatesAdUnlock(el.dataset.deck || "sample");
      return;
    }
    case "more-ad-cancel": {
      if (typeof S.moreAdCancel === "function") S.moreAdCancel(false);
      else closeModal();
      return;
    }
    case "go-profile-contact": {
      closeModal();
      S.profileEditing = true;
      S.formGender = S.myProfile?.gender || "";
      S.formContactType = S.myPrivate?.contacts?.type || "kakao";
      renderProfile();
      setTimeout(() => {
        const target = document.getElementById("pf-contact-value");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
        else screenEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
      return;
    }
    case "open-detail": { await renderDetail(el.dataset.uid); return; }
    case "open-sample": {
      const prev = S.screen;
      S.sampleOrigin = prev === "list" ? "list" : (prev === "verify" ? "verify" : "auth");
      renderSampleDetail(el.dataset.uid);
      window.scrollTo(0, 0);
      return;
    }
    case "open-pool": {
      renderPoolDetail(el.dataset.uid);
      window.scrollTo(0, 0);
      return;
    }
    case "pool-back": {
      const prevPool = smPos > 0 ? smStack[smPos - 1] : null;
      if (prevPool !== null && ["#list", "#verify", ""].includes(prevPool)) { history.back(); return; }
      if (S.user && isMemberVerified(S.user) && S.myProfile) {
        await renderList();
        window.scrollTo(0, 0);
        setTimeout(() => { const d = document.querySelector('#screen .deck[data-deck-id="list"]'); if (d) d.scrollIntoView({ block: "start" }); }, 40);
        return;
      }
      if (S.user && !isMemberVerified(S.user)) renderVerify(); else renderAuth();
      window.scrollTo(0, 0);
      setTimeout(() => { const sp = document.getElementById("sample-preview"); if (sp) sp.scrollIntoView({ block: "start" }); }, 30);
      return;
    }
    case "open-sample-best": {
      const basis = getSampleBasis();
      if (!basis) return;
      const list = sampleDeckItems(basis)
        .slice()
        .sort((a, b) => (b.compat.overall - a.compat.overall) || String(a.profile.uid).localeCompare(String(b.profile.uid)));
      if (!list.length) return;
      const prev = S.screen;
      S.sampleOrigin = prev === "list" ? "list" : (prev === "verify" ? "verify" : "auth");
      renderSampleDetail(list[0].profile.uid);
      window.scrollTo(0, 0);
      return;
    }
    case "sample-back": {
      const prevSample = smPos > 0 ? smStack[smPos - 1] : null;
      if (prevSample !== null && ["#list", "#verify", ""].includes(prevSample)) { history.back(); return; }
      if (S.user && !isMemberVerified(S.user)) { renderVerify(); window.scrollTo(0, 0); return; }
      if (S.user && isMemberVerified(S.user) && S.myProfile) { renderList(); window.scrollTo(0, 0); return; }
      renderAuth();
      window.scrollTo(0, 0);
      if (S.sampleOrigin === "auth") {
        setTimeout(() => { const sp = document.getElementById("sample-preview"); if (sp) sp.scrollIntoView({ block: "start" }); }, 30);
      }
      return;
    }
    case "sample-signup": {
      if (S.user && !isMemberVerified(S.user)) { renderVerify(); window.scrollTo(0, 0); return; }
      if (S.user && isMemberVerified(S.user) && S.myProfile) { renderList(); window.scrollTo(0, 0); return; }
      S.authMode = "signup";
      S.authNotice = "";
      S.googleAuthError = "";
      S.kakaoAuthError = "";
      renderAuth();
      setTimeout(() => {
        const card = document.getElementById("auth-card");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 40);
      return;
    }
    case "sample-recalc": {
      if (S.user && !isMemberVerified(S.user)) renderVerify(); else renderAuth();
      setTimeout(() => {
        const d = document.querySelector("details.sample-quick");
        if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "center" }); }
        const y = document.getElementById("sp-dob-y");
        if (y) y.focus({ preventScroll: true });
      }, 40);
      return;
    }
    case "sample-gender": {
      const g = normGender(el.dataset.value) === "female" ? "female" : "male";
      S.sampleGender = g;
      S.formGender = g;
      if (!S.sampleMine) S.sampleMine = { dob: SAMPLE_DEFAULT_ME.dob, time: SAMPLE_DEFAULT_ME.time, gender: g, source: "default" };
      S.sampleMine.gender = g;
      resetSampleDeckProgress();
      document.querySelectorAll('[data-action="sample-gender"]').forEach(b => b.classList.toggle("on", b.dataset.value === g));
      refreshSampleDeckInPlace();
      return;
    }
    case "spend-credit": { await spendAndOpenDetail(el.dataset.uid); return; }
    case "request-open": { openRequestModal(el.dataset.uid); return; }
    case "request-accept": {
      el.disabled = true;
      await acceptRequest(el.dataset.id);
      el.disabled = false;
      return;
    }
    case "request-decline": { el.disabled = true; await declineRequest(el.dataset.id); el.disabled = false; return; }
    case "request-withdraw": { el.disabled = true; await withdrawRequest(el.dataset.id); el.disabled = false; return; }
    case "open-contact": { await renderContact(el.dataset.id); return; }
    case "contact-share": { el.disabled = true; await shareMyContact(el.dataset.id); el.disabled = false; return; }
    case "copy-text": { await copyText(el.dataset.copy); return; }
    case "block-user": { confirmBlock(el.dataset.uid, el.dataset.after); return; }
    case "do-block": { el.disabled = true; await doBlock(el.dataset.uid, el.dataset.after); el.disabled = false; return; }
    case "unblock-user": { el.disabled = true; await unblockUser(el.dataset.uid); el.disabled = false; return; }
    case "report-open": { openReportModal(el.dataset.uid, el.dataset.requestId); return; }
    case "confirm-private": { confirmPrivate(); return; }
    case "do-private": { el.disabled = true; await doPrivate(); el.disabled = false; return; }
    case "confirm-public": { confirmPublic(); return; }
    case "do-public": { el.disabled = true; await doPublic(); el.disabled = false; return; }
    case "confirm-delete-profile": { confirmDeleteProfile(); return; }
    case "do-delete-profile": { el.disabled = true; await doDeleteProfile(); el.disabled = false; return; }
    case "profile-edit-open": {
      S.profileEditing = true;
      S.formGender = S.myProfile?.gender || "";
      S.formContactType = S.myPrivate?.contacts?.type || "kakao";
      renderProfile();
      return;
    }
    case "profile-edit-cancel": { S.profileEditing = false; renderProfile(); return; }
    default: return;
  }
});

document.addEventListener("submit", async (e) => {
  const form = e.target;
  if (!form || !form.id) return;
  switch (form.id) {
    case "auth-form": await submitAuth(e); break;
    case "sp-form": await submitSampleMine(e); break;
    case "register-form": await submitRegister(e); break;
    case "profile-form": await submitProfileEdit(e); break;
    case "request-form": await submitRequest(e); break;
    case "report-form": await submitReport(e); break;
    default: break;
  }
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === "req-msg") { const c = document.getElementById("req-count"); if (c) c.textContent = String(t.value.length); }
  if (t.id === "report-detail") { const c = document.getElementById("report-count"); if (c) c.textContent = String(t.value.length); }
  if (t.id === "pf-intro-short") { const c = document.getElementById("pf-intro-short-count"); if (c) c.textContent = String(t.value.length); }
  if (t.id === "pf-intro-long") { const c = document.getElementById("pf-intro-long-count"); if (c) c.textContent = String(t.value.length); }
  if (t.id === "pf-saju-note") { const c = document.getElementById("pf-saju-note-count"); if (c) c.textContent = String(t.value.length); }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === "f-element") { S.filterElement = t.value; paintList(); }
  else if (t.id === "f-region") { S.filterRegion = t.value; paintList(); }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modalRoot.innerHTML) {
    if (typeof S.moreAdCancel === "function") S.moreAdCancel(false);
    else closeModal();
    return;
  }
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
  const deck = document.querySelector("#screen .deck");
  if (!deck) return;
  const cur = Number(deck.dataset.deckIndex || 0);
  e.preventDefault();
  deckGo(deck.dataset.deckId, cur + (e.key === "ArrowRight" ? 1 : -1));
});

bindDeckGestures();
initShareActions();

/* 초기 로딩 화면 */
S.prefill = readMatchingPrefill();
if (S.prefill && S.prefill.gender) S.formGender = S.prefill.gender;
initSampleMine();
syncChrome();
