/* ============================================================
 * 사주매치 · 실제 가입자 매칭 (v1.0, 2026-12-18)
 *  - Firebase Auth(이메일/비밀번호 + 이메일 인증) + Cloud Firestore
 *  - 기존 사이트(saju-match.com)의 만세력 계산 로직·궁합 계산 로직 재사용
 *  - 결제(PG) 연동 전 1차 버전:
 *      · 가입(이메일 인증) 무료 열람권 1장 (규칙으로 1회 제한)
 *      · 목록·요청·수락·연락처 교환 무료
 *      · 상대 상세 프로필 + 궁합 상세 리포트만 열람권 1장 (30일 재열람 무료)
 *      · 유료 충전(첫 결제 5장 1,500원 / 정가 5장 2,900원)은 "곧 오픈" 안내만 표시
 * ============================================================ */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, setPersistence, browserLocalPersistence,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  sendEmailVerification, sendPasswordResetEmail, reload
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, addDoc, deleteDoc,
  query, where, limit, serverTimestamp, Timestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
try { auth.languageCode = "ko"; } catch (_) { /* ignore */ }

const CONSENT_VERSION = "2026-12-18";
const PREFILL_KEY = "sajuMatchPrefill";
const PREFILL_TTL_MS = 12 * 60 * 60 * 1000;
const LIST_LIMIT = 24;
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

function buildSajuSummaryFromInputs(birthDate, birthTime) {
  const dateParts = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? birthDate.split("-").map(Number) : null;
  const timeParts = /^\d{2}:\d{2}$/.test(birthTime) ? birthTime.split(":").map(Number) : null;
  if (!dateParts || !timeParts) return null;
  const [year, month, day] = dateParts;
  const [hour] = timeParts;
  const saju = computeSaju(year, month, day, hour);
  const lackingElement = [...ELEMENTS].sort((a, b) => saju.counts[a] - saju.counts[b])[0];
  return {
    zodiac: ZODIAC_BY_BRANCH[saju.palja.yB] || "띠 정보 없음",
    ageBand: ageBandFromBirthDate(birthDate),
    summary: {
      primaryElement: saju.primaryElement,
      dominantTenGod: saju.dominantTenGod,
      dS: saju.palja.dS,
      dB: saju.palja.dB,
      dayMaster: saju.palja.dS,
      dayElement: saju.primaryElement,
      lackingElement: lackingElement,
      elementCounts: { ...saju.counts }
    }
  };
}

/* 궁합 계산 — 기존 app.js calculateFourCompatibilities 와 같은 공식 */
const E_SYNERGY = {
  "목": { "수": 90, "화": 85, "목": 70, "토": 50, "금": 40 },
  "화": { "목": 90, "토": 85, "화": 70, "금": 50, "수": 40 },
  "토": { "화": 90, "금": 85, "토": 70, "수": 50, "목": 40 },
  "금": { "토": 90, "수": 85, "금": 70, "목": 50, "화": 40 },
  "수": { "금": 90, "목": 85, "수": 70, "화": 50, "토": 40 }
};
const YUKHAP = { "子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯", "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午" };
const CHUNG = { "子": "午", "午": "子", "丑": "未", "未": "丑", "寅": "申", "申": "寅", "卯": "酉", "酉": "卯", "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳" };
const SAMHAP = [["亥", "卯", "未"], ["寅", "午", "戌"], ["巳", "酉", "丑"], ["申", "子", "辰"]];

function computeCompat(my, other) {
  if (!my || !other || !my.dS || !other.dS || !my.dB || !other.dB) return null;
  const personality = (E_SYNERGY[my.primaryElement] && E_SYNERGY[my.primaryElement][other.primaryElement]) || 50;
  const p1 = my.dS.charCodeAt(0);
  const p2 = other.dS.charCodeAt(0);
  const wealth = 60 + ((p1 * p2) % 36);
  let sexual = 50;
  const myDb = my.dB;
  const pDb = other.dB;
  if (YUKHAP[myDb] === pDb) sexual = 98;
  else if (CHUNG[myDb] === pDb) sexual = 40;
  else {
    let isSamhap = false;
    SAMHAP.forEach(group => { if (group.includes(myDb) && group.includes(pDb)) isSamhap = true; });
    if (isSamhap) sexual = 85;
    else sexual = 65 + ((myDb.charCodeAt(0) + pDb.charCodeAt(0)) % 25);
  }
  const overall = Math.round((personality + wealth + sexual) / 3);
  return { overall, personality, wealth, sexual };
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
 *   · 실제 회원이 아닌 가상의 예시다. 카드·리포트에 "샘플 체험" 배지와 안내를 표시한다.
 *   · 생년월일·출생시각으로 실제 사주(오행)를 계산해 computeCompat·buildReport 로 궁합을 계산한다.
 * ------------------------------------------------------------ */
const SAMPLE_NOTICE = "실제 회원이 아닌 예시 프로필입니다";
const SAMPLE_DEFAULT_ME = { dob: "1992-04-18", time: "09:30" };
const SAMPLE_PARTNERS_FEMALE = [
  {
    id: "sample-f1", gender: "female", dob: "1992-05-01", time: "04:30",
    nickname: "하늘결",
    region: { sido: "서울특별시", district: "마포구" },
    jobField: "디자인·콘텐츠",
    introShort: "주말엔 전시 보고 조용한 카페에서 책 읽는 걸 좋아해요.",
    tags: { interests: ["전시", "카페 투어", "독서"] },
    detail: {
      interests: ["전시", "카페 투어", "독서", "산책", "사진"],
      values: ["솔직함", "서로의 시간 존중", "안정"],
      datingStyle: "주말 낮 데이트 · 전시 · 산책",
      introLong: "그래픽 디자이너로 일하고 있어요. 주말마다 새로운 전시를 한 곳씩 보러 다니고, 마음에 드는 카페를 찾으면 오래 다니는 편이에요. 대화할 때는 솔직하게, 서로의 시간을 존중하는 관계를 좋아해요.",
      sajuNote: "표현은 차분한 편이지만 좋아하는 것에는 솔직하게 말해요."
    }
  },
  {
    id: "sample-f2", gender: "female", dob: "1994-03-18", time: "16:45",
    nickname: "다온",
    region: { sido: "경기도", district: "성남시 분당구" },
    jobField: "미디어·마케팅",
    introShort: "콘텐츠 만드는 일을 하고, 퇴근 후엔 한강 산책을 즐겨요.",
    tags: { interests: ["산책", "러닝", "영화"] },
    detail: {
      interests: ["산책", "러닝", "영화", "맛집", "음악"],
      values: ["표현력", "유머", "꾸준함"],
      datingStyle: "가벼운 저녁 산책 · 영화 · 동네 맛집",
      introLong: "브랜드 콘텐츠를 기획하는 일을 하고 있어요. 사람 이야기 듣는 걸 좋아하고, 퇴근하면 한강을 걸으며 하루를 정리해요. 유머가 통하는 편안한 관계를 원해요.",
      sajuNote: "생각이 많지만 마음먹으면 먼저 다가가는 편이에요."
    }
  },
  {
    id: "sample-f3", gender: "female", dob: "1996-10-26", time: "10:25",
    nickname: "소담",
    region: { sido: "부산광역시", district: "해운대구" },
    jobField: "의료·바이오",
    introShort: "바다 가까이 살아요. 주말엔 서점과 바닷길 산책을 좋아해요.",
    tags: { interests: ["서점", "바다 산책", "요가"] },
    detail: {
      interests: ["서점", "바다 산책", "요가", "베이킹", "사진"],
      values: ["다정함", "경계 존중", "건강"],
      datingStyle: "조용한 카페 · 바닷길 드라이브",
      introLong: "부산에서 병원 행정 일을 하고 있어요. 주말에는 동네 서점에 들러 책 한 권을 고르고, 바닷길을 천천히 걸어요. 차분하지만 표현은 분명하게 하는 편이에요.",
      sajuNote: "분위기를 잘 읽고, 좋아하는 사람에게는 다정한 편이에요."
    }
  }
];
const SAMPLE_PARTNERS_MALE = [
  {
    id: "sample-m1", gender: "male", dob: "1991-06-11", time: "02:55",
    nickname: "시온",
    region: { sido: "서울특별시", district: "강남구" },
    jobField: "IT·개발",
    introShort: "개발자로 일해요. 주말엔 러닝과 커피 원두 탐방을 즐겨요.",
    tags: { interests: ["러닝", "커피", "가전"] },
    detail: {
      interests: ["러닝", "커피", "가전", "캠핑", "독서"],
      values: ["성실함", "솔직함", "유머"],
      datingStyle: "아침 러닝 · 커피 산책 · 캠핑",
      introLong: "앱을 만드는 개발자예요. 아침에 30분씩 뛰고, 주말에는 동네 카페 원두를 골라 보는 걸 좋아해요. 약속을 잘 지키고, 솔직하게 이야기하는 관계를 원해요.",
      sajuNote: "결정을 미루지 않고 생각을 말로 잘 표현해요."
    }
  },
  {
    id: "sample-m2", gender: "male", dob: "1993-10-02", time: "03:00",
    nickname: "도윤",
    region: { sido: "경기도", district: "수원시 영통구" },
    jobField: "제조·엔지니어링",
    introShort: "제조 엔지니어로 일하고, 주말엔 드라이브와 사진을 즐겨요.",
    tags: { interests: ["드라이브", "사진", "맛집"] },
    detail: {
      interests: ["드라이브", "사진", "맛집", "전시", "등산"],
      values: ["책임감", "안정", "배려"],
      datingStyle: "주말 드라이브 · 사진 찍기 · 맛집 탐방",
      introLong: "수원에서 제조 엔지니어로 일하고 있어요. 주말에는 카메라 들고 드라이브하거나 산에 오르는 걸 좋아해요. 묵묵히 챙겨 주는 편이지만 표현을 아끼지는 않으려고 노력해요.",
      sajuNote: "한번 마음을 열면 오래 가는 편이에요."
    }
  },
  {
    id: "sample-m3", gender: "male", dob: "1989-04-04", time: "02:20",
    nickname: "한결",
    region: { sido: "대구광역시", district: "수성구" },
    jobField: "금융·회계",
    introShort: "은행에서 일해요. 주말엔 테니스, 독서, 맛집 다니기를 좋아하죠.",
    tags: { interests: ["테니스", "독서", "맛집"] },
    detail: {
      interests: ["테니스", "독서", "맛집", "와인", "여행"],
      values: ["주관", "솔직함", "예의"],
      datingStyle: "저녁 식사 · 와인 한 잔 · 주말 여행",
      introLong: "대구에서 은행원으로 일하고 있어요. 주말에는 테니스를 치거나 책을 읽고, 괜찮은 식당을 찾아다녀요. 주관이 뚜렷하지만 상대 이야기를 귀 기울여 듣는 편이에요.",
      sajuNote: "표현이 직설적인 대신 뒤끝은 없어요."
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
const REPORT_REASONS = [
  ["fake", "허위 프로필 · 타인 명의 도용"],
  ["fraud", "금전 요구 · 투자 권유 · 사기"],
  ["harassment", "욕설 · 괴롭힘 · 반복 연락"],
  ["sexual", "성적 불쾌감 · 음란한 내용"],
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
    body: "나는 아래 정보를 이메일 인증을 마치고 매칭 프로필 공개에 동의한 다른 이용자에게 공개하는 것에 동의합니다. (철회: 내 프로필 > 비공개 전환 한 번으로 즉시 철회되며, 그때부터 목록에 보이지 않습니다.)\n\n• 공개 항목(기본): 닉네임, 성별, 띠, 연령대(5세 단위), 거주 지역(시·구 단위), 직업군, 한 줄 소개, 관심사 태그(최대 3개), 일간·오행 요약, 나의 사주와 상대 사주로 계산한 궁합 점수\n• 선택 공개: 거주 지역·직업군은 비워 두면 공개되지 않습니다.\n• 기본 비공개(누구에게도 보이지 않음): 실명, 정확한 생년월일, 출생 시각, 이메일 주소, 전화번호, 연락 수단의 값\n• 공개 목적: 매칭 목록·상대 추천·궁합 점수 계산. 상세 프로필(자기소개 전문·가치관·상세 궁합 리포트)은 열람권을 사용한 이용자에게 공개됩니다.\n• 거부·철회 권리: 동의하지 않거나 철회할 수 있으며, 이 경우 매칭 목록에 노출되지 않고 새로운 매칭 요청을 받거나 보낼 수 없습니다."
  },
  {
    key: "contact", required: true, title: "(필수) 수락 시 연락처 공개 동의",
    sub: "매칭 요청을 수락하면 내가 지정한 연락 수단이 그 상대에게만 공개돼요.",
    body: "나는 내가 매칭 요청을 수락하거나 상대가 내 요청을 수락한 경우, 내가 지정한 연락 수단(카카오톡 ID / 인스타그램 ID / 전화번호 / 이메일 중 선택)이 그 상대에게만 공개되는 것에 동의합니다.\n\n• 나는 상대에게 공개할 연락 수단과 값을 직접 입력하며, 언제든지 변경하거나 삭제할 수 있습니다.\n• 매칭 요청을 수락하기 전에는 연락처가 상대에게 보이지 않습니다.\n• 내가 비공개로 전환하거나 상대를 차단하면 그 상대는 내 연락처를 더 볼 수 없습니다.\n• 상대가 지정한 연락 수단은 내가 상대의 요청을 수락(또는 상대가 내 요청을 수락)한 경우에만 나에게 공개됩니다.\n• 다른 사람에게서 받은 연락처를 외부에 공유·유출하거나 영리 목적으로 사용하지 않겠습니다."
  },
  {
    key: "adult", required: true, title: "(필수) 만 19세 이상이며 타인 정보를 도용하지 않았습니다",
    sub: "욕설·금전 요구·반복 연락 등 운영 원칙을 지킵니다.",
    body: "본인은 만 19세 이상이며, 입력한 정보가 본인의 정보(또는 정당한 권한이 있는 정보)임을 확인합니다. 타인의 신분·연락처를 도용하거나 허위 정보를 입력하지 않겠으며, 아래 운영 원칙을 지키겠습니다.\n\n• 성적 수치심을 주는 표현, 욕설·위협, 반복적인 연락, 금전 요구·투자 권유(사기)를 하지 않습니다.\n• 수락 전에는 상대의 연락처를 요구하지 않으며, 매칭 요청 메시지에 전화번호·SNS ID 등 연락처를 적지 않습니다.\n• 위반 시 프로필 숨김·이용 정지·관련 기록 삭제 등의 조치를 받을 수 있습니다."
  },
  {
    key: "marketing", required: false, title: "(선택) 이메일 알림 받기",
    sub: "새 매칭 요청 도착, 인연 추천. 거부해도 이용에 불리한 점이 없어요.",
    body: "새 매칭 요청 도착, 내 열람권 만료 안내, 새로 등록된 인연 추천을 이메일로 받겠습니다.\n\n• 이 동의는 선택이며, 거부하거나 언제든지 해지할 수 있습니다. 거부해도 매칭 서비스 이용에는 불리한 점이 없습니다.\n• 광고성 정보는 이 동의와 별도로 받는 것에 동의해야 하며, 지금은 광고성 문자·메일을 보내지 않습니다."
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
  formGender: "",
  formContactType: "kakao",
  prefill: null,       // 외모 이상형 찾기에서 sessionStorage 로 넘어온 성별·생년월일·시간
  sampleMine: null,    // 샘플 궁합을 계산할 내 사주 입력 { dob, time, gender, source: prefill|manual|default }
  sampleGender: "male",
  sampleOrigin: "auth", // 샘플 상세를 연 화면: auth | verify | list
  sampleUid: null,
  profileEditing: false,
  filterElement: "",
  filterRegion: "",
  lastAuthKey: null,
  verificationSentAt: 0
};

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
    if (data.gender === "male" || data.gender === "female") out.gender = data.gender;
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
  const showTabs = !!(S.user && S.user.emailVerified && S.myProfile && ["list", "detail", "requests", "contact", "profile", "sampleDetail"].includes(S.screen));
  if (tabbar) tabbar.classList.toggle("hidden", !showTabs);
  const active = (S.screen === "detail" || S.screen === "sampleDetail") ? "list" : (S.screen === "contact" ? "requests" : S.screen);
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
    uid, type: "signup_grant", amount: 1, balanceAfter: 1, reason: "이메일 인증 가입 무료 1장", relatedId: null, createdAt: serverTimestamp()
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
    headline: headerScoreLabel(compat.overall),
    sentence: `성격·재물·속궁합을 내 사주(${my.dS}·${my.primaryElement})와 비교했어요.`,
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
          <span class="badge badge-ok">✓ 이메일 인증</span>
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
        <div><span>속궁합</span><b>${compat.sexual}</b></div>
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
function renderAuth() {
  S.screen = "auth";
  syncChrome();
  const mode = S.authMode;
  const notice = S.authNotice
    ? `<div class="note note-ok mt10"><span>✓</span><span>${esc(S.authNotice)}</span></div>` : "";
  const signupBlock = mode === "signup" ? `
      <div class="field">
        <label for="auth-pw2">비밀번호 확인</label>
        <input class="input" id="auth-pw2" type="password" autocomplete="new-password" required placeholder="한 번 더 입력해 주세요">
      </div>
      <label class="check-item mt10" style="border-top:1px solid #f1f5f9; padding-top:10px;">
        <input type="checkbox" class="cb" id="auth-adult">
        <span class="txt"><b>만 19세 이상이며, 입력한 정보가 본인의 정보입니다.</b><small>타인의 신분·연락처를 도용하지 않으며, 매칭 운영 원칙에 동의합니다.</small></span>
      </label>
      <details class="consent-details">
        <summary>매칭 이용 원칙 및 개인정보 안내 보기</summary>
        <div class="consent-body">${esc(CONSENTS[0].body.split("\n\n")[0])}\n\n매칭 기능은 만 19세 이상만 이용할 수 있어요. 이메일 인증을 마치면 무료 열람권 1장이 지급됩니다. 공개에 동의한 분만 목록에 보이며, 연락처는 서로 수락했을 때만 공개돼요. 자세한 내용은 개인정보처리방침·이용약관을 확인해 주세요.</div>
      </details>` : `
      <p class="hint mt10" style="text-align:right;"><button type="button" class="link-btn" data-action="forgot-password">비밀번호를 잊으셨나요?</button></p>`;

  screenEl.innerHTML = `
    <h1>실제 가입자와,<br>사주로 이어지는 인연</h1>
    <p class="lead">지금의 사주 풀이·궁합 결과는 그대로 무료예요. 매칭은 <b>이메일 인증을 마친 실제 가입자</b>끼리만 이뤄져요.</p>
    ${S.prefill ? `<div class="note note-ok mt10"><span>✨</span><span><b>외모 이상형 찾기에서 넘어온 정보가 있어요.</b> 로그인·이메일 인증을 마치면 프로필 등록 화면에 성별·생년월일·태어난 시간이 자동으로 채워지고, 아래 샘플 궁합도 내 사주 기준으로 계산돼요.</span></div>` : ""}

    <div class="chips mt10">
      <span class="badge badge-soft">사주 풀이 무료</span>
      <span class="badge badge-soft">오늘의 운세 무료</span>
      <span class="badge badge-soft">매칭 시작 무료</span>
    </div>

    ${samplePreviewHtml()}

    <div class="section-title" id="auth-title">회원가입 · 로그인</div>
    ${notice}

    <div class="card" id="auth-card">
      <div class="seg">
        <button type="button" class="seg-btn ${mode === "login" ? "on" : ""}" data-action="auth-mode" data-mode="login">로그인</button>
        <button type="button" class="seg-btn ${mode === "signup" ? "on" : ""}" data-action="auth-mode" data-mode="signup">회원가입</button>
      </div>
      <form id="auth-form" class="mt6" novalidate>
        <div class="field" style="margin-top:10px;">
          <label for="auth-email">이메일</label>
          <input class="input" id="auth-email" type="email" autocomplete="email" required placeholder="example@email.com" value="${esc(S.authEmail || "")}">
        </div>
        <div class="field">
          <label for="auth-pw">비밀번호 ${mode === "signup" ? '<span class="opt">8자 이상</span>' : ""}</label>
          <input class="input" id="auth-pw" type="password" autocomplete="${mode === "signup" ? "new-password" : "current-password"}" required minlength="8" placeholder="8자 이상 입력해 주세요">
        </div>
        ${signupBlock}
        <div id="auth-error" class="form-error hidden"></div>
        <button type="submit" class="btn mt14" id="auth-submit">${mode === "signup" ? "가입하고 인증 메일 받기" : "로그인"}</button>
      </form>
    </div>

    <div class="note note-soft mt14">
      <span>🎁</span>
      <span>이메일 인증을 마치면 <b>첫 열람권 1장</b>을 무료로 드려요. 첫 1명의 상세 궁합 리포트를 무료로 볼 수 있어요.</span>
    </div>
    <div class="note note-lock mt10">
      <span>🔒</span>
      <span>공개에 동의한 분만 목록에 보이며, <b>연락처는 서로 매칭 요청을 수락했을 때만</b> 공개돼요.</span>
    </div>

    <p class="hint center mt14">기존 사주 풀이·오늘의 운세·금융 계산기는 <a href="/">홈</a>에서 로그인 없이 무료로 이용할 수 있어요.<br><a href="/privacy/">개인정보처리방침</a> · <a href="/terms/">이용약관</a> · <a href="/contact/">문의</a></p>
  `;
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
      <ul class="advice-list">
        <li>메일이 보이지 않으면 <b>스팸함</b>도 확인해 주세요.</li>
        <li>인증을 마치면 <b>가입 무료 열람권 1장</b>이 지급돼요.</li>
        <li>인증 전에는 매칭 프로필 등록·목록 열람을 할 수 없어요.</li>
      </ul>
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

function profileFieldsHtml(opts) {
  const { mode, profile, details, priv } = opts;
  const isEdit = mode === "edit";
  const prefill = (!isEdit && S.prefill) ? S.prefill : null;
  const nick = profile?.nickname || "";
  const gender = isEdit ? (profile?.gender || "") : (S.formGender || prefill?.gender || "");
  const dob = priv?.birthDate || (prefill?.dob || "");
  const tob = priv?.birthTime || (prefill?.time || "");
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
        <input class="input" id="pf-nick" type="text" maxlength="12" value="${esc(nick)}" placeholder="2~12자 (실명 대신 닉네임)">
        <p class="hint mt6">실명 대신 닉네임으로 표시돼요. 2~12자.</p>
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
        <input class="input" id="pf-contact-value" type="text" maxlength="100" value="${esc(contactValue)}" placeholder="예) winterwood_k">
      </div>
      <div class="note note-soft mt10">
        <span>🔒</span>
        <span><b>매칭 요청을 서로 수락했을 때만</b> 상대에게 보여요. 수락 전에는 누구에게도 보이지 않아요. 지금 비워 두고 나중에 '내 프로필'에서 등록해도 돼요.</span>
      </div>
    </div>`;
}

/* ------------------------------------------------------------
 * 화면: 매칭 프로필 등록 + 공개 동의
 * ------------------------------------------------------------ */
function renderRegister() {
  S.screen = "register";
  S.profileEditing = false;
  if (S.prefill && !S.formGender) S.formGender = S.prefill.gender || "";
  if (!S.formGender) S.formGender = "";
  if (!S.formContactType) S.formContactType = "kakao";
  syncChrome();
  const prefillNote = S.prefill
    ? `<div class="note note-ok mt10"><span>✨</span><span><b>외모 이상형 찾기에서 입력한 정보를 자동으로 채웠어요.</b> 성별·생년월일·태어난 시간을 확인하고, <b>닉네임</b>(상대에게 보여 줄 이름)만 새로 정해 주세요. 실명 대신 닉네임을 권해요.</span></div>`
    : "";

  const consentHtml = CONSENTS.map(c => `
    <label class="check-item">
      <input type="checkbox" class="cb" id="c-${c.key}">
      <span class="txt"><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></span>
    </label>
    <details class="consent-details">
      <summary>내용 보기</summary>
      <div class="consent-body">${esc(c.body)}</div>
    </details>`).join("");

  screenEl.innerHTML = `
    <h1>어떤 정보를 공개할까요?</h1>
    <p class="lead"><b>공개에 동의한 분만</b> 매칭 목록에 보여요. 내 프로필이 있어야 다른 분도 나를 찾을 수 있어요.</p>
    ${prefillNote}

    <div class="section-title">상대에게 이렇게 보여요</div>
    <div class="card plain preview-card">
      <div class="pcard-top">
        <div class="avatar el-earth" id="pv-avatar">?</div>
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name" id="pv-nick">닉네임</span>
            <span class="badge badge-ok">✓ 이메일 인증</span>
          </div>
          <div class="pcard-meta" id="pv-meta">성별 · 띠 · 연령대</div>
        </div>
      </div>
      <div class="element-line" id="pv-element"><span class="el-dot" style="background:var(--earth)"></span>생년월일·태어난 시간을 넣으면 사주 요약이 계산돼요.</div>
      <div class="chips mt10" id="pv-tags"><span class="chip">#관심사</span></div>
      <p class="hint mt10" id="pv-intro" style="color:var(--text-light);">"한 줄 소개가 여기에 보여요."</p>
    </div>

    <div class="section-title">프로필 입력</div>
    <form id="register-form" novalidate>
      ${profileFieldsHtml({ mode: "register", profile: null, details: null, priv: null })}

      <div class="note note-lock mt14">
        <span>🔒</span>
        <span><b>누구에게도 공개되지 않아요</b><br>실명(받지 않음) · 정확한 생년월일 · 태어난 시간 · 이메일 · 전화번호 · 연락 수단의 값</span>
      </div>

      <div class="section-title">동의 (필수 4 · 선택 1)</div>
      <div class="card">
        ${consentHtml}
        <p class="hint mt10">동의를 거부해도 기존 사주 풀이·오늘의 운세는 지금처럼 무료로 이용할 수 있어요. 공개 동의는 '내 프로필 > 비공개 전환' 한 번으로 언제든 철회할 수 있어요.</p>
      </div>

      <div id="register-error" class="form-error hidden"></div>

      <button type="submit" class="btn mt14" id="register-submit">동의하고 매칭 시작하기</button>
      <p class="hint center mt6">공개 설정은 <b>내 프로필</b>에서 언제든 바꾸거나 비공개로 전환할 수 있어요.</p>
    </form>

    <div class="note note-soft mt14">
      <span>🎁</span>
      <span>등록을 마치면 <b>가입 무료 열람권 1장</b>이 지급돼요. 첫 1명의 상세 프로필과 사주 궁합 리포트를 무료로 열람할 수 있어요.</span>
    </div>
  `;
  bindPreviewInputs();
  bindDobField();
}

function readProfileForm() {
  const get = id => (document.getElementById(id)?.value || "").trim();
  const nick = get("pf-nick");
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
  return { nick, gender, dob, tob, sido, district, job, introShort, interests, values, datingStyle, introLong, sajuNote, contactType, contactValue };
}

function validateProfileForm(v, mode) {
  if (v.nick.length < 2 || v.nick.length > 12) return "닉네임은 2~12자로 입력해 주세요.";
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
  try {
    // 1) 동의 기록 먼저 커밋(규칙에서 공개 동의를 확인)
    await setDoc(doc(db, "match_consents", uid), docs.consent);
    // 2) 프로필·상세·비공개·(무료 열람권이 없으면) 가입 무료 1장을 한 배치로
    const batch = writeBatch(db);
    batch.set(doc(db, "match_profiles", uid), docs.profile);
    batch.set(doc(db, "match_details", uid), docs.details);
    batch.set(doc(db, "match_private", uid), docs.priv);
    if (!S.myCredit) addSignupCreditToBatch(batch, uid);
    await batch.commit();
    await loadMyData();
    showToast("매칭 프로필이 공개됐어요 · 가입 무료 열람권 1장이 지급됐어요", 3200);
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
    if (btn) { btn.disabled = false; btn.textContent = "동의하고 매칭 시작하기"; }
  }
}

/* ------------------------------------------------------------
 * 등록 화면 미리보기 갱신
 * ------------------------------------------------------------ */
function bindPreviewInputs() {
  const ids = ["pf-nick", "pf-dob", "pf-time", "pf-sido", "pf-district", "pf-job", "pf-intro-short", "pf-interests"];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", updateRegPreview);
      el.addEventListener("change", updateRegPreview);
    }
  });
  updateRegPreview();
}
function updateRegPreview() {
  const pvNick = document.getElementById("pv-nick");
  if (!pvNick) return;
  const v = readProfileForm();
  pvNick.textContent = v.nick || "닉네임";
  const parts = [];
  if (v.gender) parts.push(v.gender === "male" ? "남성" : "여성");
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
      }
    } catch (e) { /* ignore preview errors */ }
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
    const q = query(
      collection(db, "match_profiles"),
      where("visibility", "==", "public"),
      where("status", "==", "active"),
      where("gender", "==", targetGender),
      limit(LIST_LIMIT)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    S.candidates = [];
    snap.forEach(d => {
      const p = { id: d.id, ...d.data() };
      if (!p.uid || p.uid === S.user.uid) return;
      if (S.blocks.has(p.uid)) return;
      const compat = computeCompat(S.myProfile.sajuSummary, p.sajuSummary);
      if (!compat) return;
      S.profiles[p.uid] = p;
      S.candidates.push({ profile: p, compat });
    });
    S.candidates.sort((a, b) => {
      if (b.compat.overall !== a.compat.overall) return b.compat.overall - a.compat.overall;
      return (toMs(b.profile.lastActiveAt) || 0) - (toMs(a.profile.lastActiveAt) || 0);
    });
    // 받은 요청 배너용 요청자 프로필 (실패해도 무시)
    await Promise.all(pendingReceived().map(r => ensureProfile(r.fromUid)));
    paintList();
  } catch (e) {
    console.error("list load failed:", e);
    let msg = "목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
    if (e?.code === "permission-denied") msg = "목록을 불러올 권한이 없어요. 이메일 인증·프로필 공개 상태를 확인해 주세요.";
    screenEl.innerHTML = `
      <h1>목록을 불러오지 못했어요</h1>
      <div class="note note-warn mt14"><span>⚠️</span><span>${esc(msg)}</span></div>
      <button type="button" class="btn mt14" data-action="go-tab" data-tab="list">다시 시도</button>`;
  }
}

function paintList() {
  if (S.screen !== "list") return;
  syncChrome();
  const all = S.candidates || [];
  const balance = S.myCredit?.balance ?? 0;
  const received = pendingReceived().sort((a, b) => (toMs(b.createdAt) || 0) - (toMs(a.createdAt) || 0));
  const sentPendingCount = pendingSent().length;

  const elementsPresent = [...new Set(all.map(c => c.profile.sajuSummary?.primaryElement).filter(Boolean))];
  const regionsPresent = [...new Set(all.map(c => c.profile.region ? regionText(c.profile.region) : "").filter(Boolean))];

  const filtered = all.filter(c => {
    if (S.filterElement && c.profile.sajuSummary?.primaryElement !== S.filterElement) return false;
    if (S.filterRegion && regionText(c.profile.region || {}) !== S.filterRegion) return false;
    return true;
  });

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

  const cardsHtml = filtered.map(c => {
    const p = c.profile;
    const uid = p.uid;
    const compat = c.compat;
    const valid = viewIsValid(uid);
    const req = requestBetween(uid);
    const isBlocked = S.blocks.has(uid);
    let reqBadges = "";
    let reqNote = "";
    let extraBtn = "";
    if (req) {
      if (req.status === "pending" && req.fromUid === uid) {
        reqBadges = `<span class="badge badge-warn">나에게 요청</span>`;
        reqNote = `<div class="note note-warn mt10" style="padding:8px 10px;"><span>💌</span><span><b>이 분이 나에게 매칭 요청을 보냈어요.</b> 수락 여부는 '요청' 탭에서 정할 수 있어요.</span></div>`;
      } else if (req.status === "pending" && req.fromUid === S.user.uid) {
        reqBadges = `<span class="badge badge-soft">요청 보냄</span>`;
      } else if (req.status === "accepted") {
        reqBadges = `<span class="badge badge-ok">연락처 교환 가능</span>`;
        extraBtn = `<button type="button" class="btn btn-soft mt10" data-action="open-contact" data-id="${esc(req.id)}">연락처 교환 보기</button>`;
      }
    }
    const tags = (p.tags?.interests || []).slice(0, 3);
    const viewUntilText = valid ? `30일 내 무료 재열람 (~${fmtKst(S.views[uid].reViewUntil, false)})` : "";
    let btnLabel;
    if (valid) btnLabel = `다시 보기 <span class="sub">· 무료</span>`;
    else if (balance > 0) btnLabel = (S.myCredit?.lifetimeUsed || 0) === 0
      ? `무료로 열람하기 <span class="sub">· 첫 열람권 1장</span>`
      : `상세 보기 <span class="sub">· 열람권 1장</span>`;
    else btnLabel = `상세 보기 <span class="sub">· 열람권 필요</span>`;
    const activeBadge = (() => {
      const ms = toMs(p.lastActiveAt);
      if (ms && Date.now() - ms < 3 * 86400000) return `<span class="badge badge-soft">${esc(relTime(p.lastActiveAt))} 활동</span>`;
      return "";
    })();
    return `
      <article class="card" data-uid="${esc(uid)}">
        ${pcardTopHtml(p, { badges: activeBadge + reqBadges })}
        ${scoreRowHtml(compat)}
        ${elementLineHtml(S.myProfile.sajuSummary, p.sajuSummary)}
        ${tags.length ? `<div class="chips mt10">${tags.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
        ${p.introShort ? `<p class="hint mt10" style="color:var(--text-light);">"${esc(p.introShort)}"</p>` : ""}
        ${reqNote}
        <div class="locked-row">
          <span>🔒</span>
          <span class="sk"><span class="bar" style="display:block; width:100%;"></span><span class="bar" style="display:block;"></span></span>
          <span class="lock-label">상세 리포트 · 사주 단자</span>
        </div>
        ${extraBtn}
        <button type="button" class="btn ${valid ? "btn-ghost" : ""} mt10" data-action="open-detail" data-uid="${esc(uid)}">${btnLabel}</button>
        ${valid ? `<p class="hint center mt6">${esc(viewUntilText)}</p>` : ""}
      </article>`;
  }).join("");

  screenEl.innerHTML = `
    <div class="credit-bar">
      <div>
        <div class="k">내 열람권</div>
        <div class="v">${balance}장 <small>${balance > 0 ? ((S.myCredit?.lifetimeUsed || 0) === 0 ? "첫 1명 무료" : "") : "충전 곧 오픈"}</small></div>
      </div>
      <button type="button" class="pill" data-action="go-tab" data-tab="requests">💌 받은 요청 ${received.length}건 · 보낸 요청 ${sentPendingCount}건</button>
    </div>

    <h1 class="mt18">오늘 나와 잘 맞는 인연</h1>
    <p class="lead">공개에 동의한 <b>이메일 인증 가입자</b>만 보여요. 연락처는 서로 수락할 때만 공개돼요.</p>

    ${receivedBanner}

    <div class="filter-row">
      <div class="filter-cell">
        <label class="filter-label" for="f-element">오행</label>
        <select class="select" id="f-element">
          <option value="">전체</option>
          ${elementsPresent.map(el => `<option value="${el}" ${S.filterElement === el ? "selected" : ""}>${el}(${ELEMENT_HAN[el]})</option>`).join("")}
        </select>
      </div>
      <div class="filter-cell">
        <label class="filter-label" for="f-region">지역</label>
        <select class="select" id="f-region">
          <option value="">전체</option>
          ${regionsPresent.map(r => `<option value="${esc(r)}" ${S.filterRegion === r ? "selected" : ""}>${esc(r)}</option>`).join("")}
        </select>
      </div>
      <div class="filter-cell">
        <label class="filter-label" for="f-sort">정렬</label>
        <select class="select" id="f-sort" disabled><option>잘 맞는 순</option></select>
      </div>
    </div>

    <div class="section-title">추천 인연 <span class="cnt">${filtered.length}명</span></div>

    ${filtered.length ? cardsHtml : (all.length ? `
      <div class="empty-box">
        <span class="big">🌱</span>
        선택한 조건에 맞는 인연이 없어요. 필터를 바꿔 보세요.
      </div>` : `
      <div class="empty-box">
        <span class="big">🌱</span>
        <b>아직 공개 등록된 상대가 없어요</b><br>
        프로필을 공개해 두시면 새 회원이 들어올 때 목록에 노출됩니다.
      </div>
      <button type="button" class="btn mt10" data-action="open-sample-best">샘플 리포트 무료로 보기 <span class="sub">· 내 사주 기준</span></button>
      ${samplePreviewHtml({ member: true })}`)}

    ${all.length ? `<p class="hint center mt10">아직 상대가 적다면 <button type="button" class="link-btn" data-action="open-sample-best">샘플 궁합 리포트</button>를 먼저 볼 수 있어요.</p>` : ""}

    <p class="hint center mt14">목록의 점수는 내 사주와 비교한 참고용 궁합이에요.<br>연락처는 서로 요청을 수락하기 전에는 보이지 않아요.</p>

    <div class="section-title">열람권 안내</div>
    <div class="card plain">
      <p class="hint">가입(이메일 인증) 시 <b>무료 1장</b>이 지급돼요. 같은 상대는 <b>30일 동안 다시 봐도 차감되지 않아요.</b> 요청·수락·연락처 교환은 무료예요.</p>
      ${pricingCardsHtml()}
      <div class="note note-warn mt10"><span>💳</span><span><b>유료 충전은 곧 오픈해요.</b> 지금은 가입 무료 1장으로 1명 열람할 수 있어요. 결제 연동 후 충전이 열려요.</span></div>
    </div>

    <p class="hint center mt14">본 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;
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

function detailHeaderCardHtml(target, compat) {
  return `
    <div class="card mt10">
      <div class="pcard-top">
        ${avatarHtml(target.sajuSummary?.primaryElement, "avatar-lg")}
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name" style="font-size:1.15rem;">${esc(target.nickname)}</span>
            <span class="badge badge-ok">✓ 이메일 인증</span>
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
  const confirmCard = canAfford ? `
      <div class="card mt14" style="border-color:var(--accent); box-shadow:0 18px 40px -18px rgba(15,23,42,.45);">
        <h2 class="center">열람권 1장을 사용할까요?</h2>
        <p class="hint center mt6">'${esc(target.nickname)}' 님의 <b>상세 프로필</b>과 <b>사주 궁합 리포트</b>를 열어요.</p>
        <div class="credit-bar light mt14">
          <div><div class="k">사용 전</div><div class="v">열람권 ${balance}장</div></div>
          <div style="color:var(--text-soft);">→</div>
          <div style="text-align:right;"><div class="k">사용 후</div><div class="v">${balance - 1}장</div></div>
        </div>
        <ul class="advice-list mt14">
          <li>이미 본 상대는 <b>30일 동안 다시 봐도 차감되지 않아요.</b></li>
          <li>요청·수락·거절은 <b>열람권을 쓰지 않아요.</b></li>
          <li>연락처는 상대가 매칭 요청을 <b>수락한 뒤에만</b> 열려요.</li>
        </ul>
        <div class="btn-row mt14">
          <button type="button" class="btn btn-ghost" data-action="go-tab" data-tab="list">취소</button>
          <button type="button" class="btn" style="flex:2;" data-action="spend-credit" data-uid="${esc(target.uid)}">열람하기 · 1장</button>
        </div>
      </div>` : `
      <div class="card mt14">
        <h2>열람권이 부족해요</h2>
        <p class="hint mt6">가입 무료 1장을 이미 사용했어요. 같은 상대는 <b>30일 동안 다시 봐도 차감되지 않아요.</b></p>
        ${pricingCardsHtml()}
        <div class="note note-warn mt10"><span>💳</span><span><b>유료 충전은 곧 오픈해요.</b> 지금은 가입 무료 1장으로 1명 열람할 수 있어요. 결제 연동 후 충전이 열려요.</span></div>
        <button type="button" class="btn mt14" disabled>충전 곧 오픈</button>
        <button type="button" class="btn btn-ghost mt10" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>
      </div>`;

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="go-tab" data-tab="list">← 목록</button>
      <span class="state-flag">열람 전 · 미리보기</span>
    </div>
    ${detailHeaderCardHtml(target, compat)}

    <div class="card mt14">
      <h3>열람권으로 열리는 내용</h3>
      <ul class="advice-list mt10">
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
    return `<div class="ebar-row"><span class="ebar-label" style="color:${ELEMENT_COLOR[e]}">${e}</span><span class="ebar-bg"><span class="ebar-fill" style="width:${w}%; background:${ELEMENT_COLOR[e]};"></span></span><span class="ebar-num">${n}</span></div>`;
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
      <div class="note note-warn mt10"><span>💌</span><span><b>${esc(target.nickname)} 님이 나에게 매칭 요청을 보냈어요.</b> 수락하면 서로의 연락처가 열려요. (수락·거절은 무료)</span></div>
      <div class="btn-row mt10">
        <button type="button" class="btn btn-ghost" data-action="request-decline" data-id="${esc(req.id)}">거절</button>
        <button type="button" class="btn" style="flex:2;" data-action="request-accept" data-id="${esc(req.id)}">수락하고 연락처 교환</button>
      </div>`;
  } else if (elig.ok) {
    actionHtml = `<button type="button" class="btn mt10" data-action="request-open" data-uid="${esc(target.uid)}">매칭 요청 보내기 <span class="sub">· 무료</span></button>`;
  } else {
    actionHtml = `<div class="note note-soft mt10"><span>ℹ️</span><span>${esc(elig.reason)}</span></div>`;
  }

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="go-tab" data-tab="list">← 목록</button>
      <span class="state-flag after">${justSpent ? "열람 완료" : "30일 내 재열람 무료"}</span>
    </div>

    ${justSpent ? `<div class="toast mt10"><span>✓</span><span>열람권 1장을 사용했어요 · 남은 열람권 ${balance}장</span></div>` : `<div class="note note-soft mt10"><span>♻️</span><span>이미 본 상대라 <b>다시 보기는 무료</b>예요. (~${esc(fmtKst(S.views[target.uid]?.reViewUntil, false))}까지)</span></div>`}

    ${detailHeaderCardHtml(target, report.compat)}

    <div class="section-title">사주 궁합 리포트</div>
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
        <div class="stat-box"><span>속궁합</span><b>${report.compat.sexual}</b></div>
      </div>
    </div>

    <div class="section-title">왜 잘 맞을까요 — 오행 밸런스</div>
    <div class="card">
      <div class="two-bars">
        ${elementBarsHtml(`나 · ${S.myProfile.nickname}`, S.myProfile.sajuSummary.elementCounts, true)}
        ${elementBarsHtml(target.nickname, target.sajuSummary.elementCounts, false)}
      </div>
      <hr class="card-divider">
      <p style="font-size:0.8rem; line-height:1.65; color:var(--text-light);">${report.balance}</p>
    </div>

    <div class="section-title">상대 성향 분석</div>
    <div class="card">
      <h3>${esc(report.personaTitle)}</h3>
      <p class="hint mt6" style="font-size:0.79rem; color:var(--text-light); line-height:1.65;">${esc(report.personaText)}</p>
      <div class="chips mt10">${report.personaChips.map(k => `<span class="chip">${esc(k)}</span>`).join("")}</div>
    </div>

    <div class="section-title">관계 조언</div>
    <div class="card">
      <ul class="advice-list">
        ${report.advice.map(a => `<li><b>${esc(a.label)}</b> — ${esc(a.text)}</li>`).join("")}
      </ul>
    </div>

    <div class="section-title">대화 주제 · 첫 데이트</div>
    <div class="card">
      <div class="topic-list">
        ${report.topics.map((t, i) => `<div class="topic-item"><span class="num">${i + 1}</span><span>${esc(t)}</span></div>`).join("")}
      </div>
      <div class="note note-soft mt10"><span>☕</span><span><b>첫 데이트 제안</b> — ${esc(report.dateTip)}</span></div>
    </div>

    <div class="section-title">주의할 점</div>
    <div class="card">
      <ul class="advice-list">
        ${report.cautions.map(c => `<li>${esc(c)}</li>`).join("")}
      </ul>
    </div>

    <div class="section-title">${esc(target.nickname)} 님이 공개한 정보</div>
    <div class="card">
      <h3 style="font-size:0.82rem;">자기소개</h3>
      <p class="hint mt6 pre-wrap" style="font-size:0.79rem; color:var(--text-light); line-height:1.65;">${esc(detail.introLong || "아직 자기소개를 작성하지 않았어요.")}</p>
      ${(detail.values && detail.values.length) ? `<hr class="card-divider"><h3 style="font-size:0.82rem;">가치관</h3><div class="chips mt6">${detail.values.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}
      ${detail.datingStyle ? `<h3 class="mt14" style="font-size:0.82rem;">데이트 스타일</h3><p class="hint mt6" style="font-size:0.79rem; color:var(--text-light);">${esc(detail.datingStyle)}</p>` : ""}
      ${(detail.interests && detail.interests.length) ? `<h3 class="mt14" style="font-size:0.82rem;">관심사</h3><div class="chips mt6">${detail.interests.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
      ${detail.sajuNote ? `<h3 class="mt14" style="font-size:0.82rem;">사주 단자</h3><p class="hint mt6" style="font-size:0.79rem; color:var(--text-light);">"${esc(detail.sajuNote)}"</p>` : ""}
    </div>

    <div class="note note-lock mt14">
      <span>🔒</span>
      <span><b>연락 수단(카카오톡 ID 등)은 상대가 매칭 요청을 수락하면 공개돼요.</b><br>열람권으로 연락처를 살 수는 없어요. 서로 수락해야 열려요.</span>
    </div>

    ${actionHtml}

    <div class="btn-row mt14">
      <button type="button" class="btn btn-ghost btn-sm" data-action="report-open" data-uid="${esc(target.uid)}" data-request-id="">신고</button>
      <button type="button" class="btn btn-outline-danger btn-sm" data-action="block-user" data-uid="${esc(target.uid)}" data-after="list">차단</button>
    </div>
    <button type="button" class="btn btn-ghost mt10" data-action="go-tab" data-tab="list">목록으로 돌아가기</button>

    <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;
}

async function spendAndOpenDetail(uid) {
  const balance = S.myCredit?.balance ?? 0;
  if (balance < 1) { showToast("열람권이 부족해요"); await renderDetail(uid); return; }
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
    showToast(`열람권 1장을 사용했어요 · 남은 열람권 ${S.myCredit?.balance ?? 0}장`);
    await renderDetail(uid, { justSpent: true });
  } catch (e) {
    console.error("spend credit failed:", e);
    if (e?.code === "permission-denied") showToast("열람권을 사용할 수 없어요 (권한 또는 잔액을 확인해 주세요)");
    else showToast("열람권을 사용하지 못했어요. 잠시 후 다시 시도해 주세요.");
    await renderDetail(uid);
  }
}

/* ------------------------------------------------------------
 * 샘플 체험 (로그인·이메일 인증 전 미리보기)
 * ------------------------------------------------------------ */
function initSampleMine() {
  const p = S.prefill;
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(p.dob || "")) {
    S.sampleMine = { dob: p.dob, time: p.time || "", gender: p.gender || "", source: "prefill" };
  } else {
    S.sampleMine = { dob: SAMPLE_DEFAULT_ME.dob, time: SAMPLE_DEFAULT_ME.time, gender: (p && p.gender) || "", source: "default" };
  }
  S.sampleGender = (S.sampleMine.gender === "female") ? "female" : "male";
}

function buildSampleProfiles(basisGender) {
  // 내 성별의 반대쪽 샘플 상대를 보여 준다. 성별을 모르면 여성 샘플을 기본으로 보여 준다.
  const g = basisGender === "female" ? "male" : "female";
  if (SAMPLE_CACHE[g]) return SAMPLE_CACHE[g];
  const src = g === "female" ? SAMPLE_PARTNERS_FEMALE : SAMPLE_PARTNERS_MALE;
  const list = [];
  src.forEach(sp => {
    try {
      const s = buildSajuSummaryFromInputs(sp.dob, sp.time);
      if (!s || !s.summary) return;
      list.push({
        uid: sp.id, isSample: true, nickname: sp.nickname, gender: sp.gender,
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
  if (S.user && S.user.emailVerified && S.myProfile?.sajuSummary) {
    const s = S.myProfile.sajuSummary;
    return {
      summary: s,
      gender: S.myProfile.gender || "",
      source: "profile",
      badge: "내 사주 기준",
      basisText: `내 프로필의 사주(일간 ${s.dS}·${s.primaryElement}, 부족한 ${s.lackingElement}) 기준으로 계산했어요.`
    };
  }
  const mine = S.sampleMine;
  if (!mine || !/^\d{4}-\d{2}-\d{2}$/.test(mine.dob || "")) return null;
  let built;
  try { built = buildSajuSummaryFromInputs(mine.dob, mine.time || "12:00"); } catch (e) { built = null; }
  if (!built || !built.summary) return null;
  const s = built.summary;
  const meDesc = `일간 ${s.dS}·${s.primaryElement}, 부족한 ${s.lackingElement}`;
  if (mine.source === "default") {
    return {
      summary: s,
      gender: mine.gender || "",
      source: "default",
      badge: "기본 예시 사주",
      basisText: `지금은 기본 예시 사주(${SAMPLE_DEFAULT_ME.dob} ${SAMPLE_DEFAULT_ME.time}생 · ${meDesc}) 기준이에요. 내 생년월일을 넣으면 내 사주로 다시 계산해 드려요.`
    };
  }
  const noTime = mine.time ? "" : " 태어난 시간을 비워 두어 낮 12시 기준이에요.";
  return {
    summary: s,
    gender: mine.gender || "",
    source: mine.source || "manual",
    badge: "내 사주 기준",
    basisText: mine.source === "prefill"
      ? `외모 이상형 찾기에서 입력한 내 생년월일 기준으로 계산했어요. (${meDesc})${noTime}`
      : `입력한 내 생년월일 기준으로 계산했어요. (${meDesc})${noTime}`
  };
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
  const gender = S.sampleGender === "female" ? "female" : "male";
  S.sampleMine = { dob, time, gender, source: "manual" };
  S.formGender = gender;
  if (S.user && !S.user.emailVerified) renderVerify(); else renderAuth();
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

function samplePreviewHtml(opts = {}) {
  const member = !!opts.member;
  const basis = getSampleBasis();
  if (!basis) return "";
  const profiles = buildSampleProfiles(basis.gender);
  const items = profiles
    .map(p => ({ profile: p, compat: computeCompat(basis.summary, p.sajuSummary) }))
    .filter(x => x.compat)
    .sort((a, b) => b.compat.overall - a.compat.overall);
  if (!items.length) return "";

  const cards = items.map((c, i) => {
    const p = c.profile;
    const compat = c.compat;
    const tags = (p.tags?.interests || []).slice(0, 3);
    const first = i === 0;
    let actionBtn;
    if (first) {
      actionBtn = `<button type="button" class="btn mt10 sample-cta" data-action="open-sample" data-uid="${esc(p.uid)}">샘플 궁합 리포트 무료로 보기 <span class="sub">· 열람권 없이 전체 공개</span></button>`;
    } else if (member) {
      actionBtn = `<button type="button" class="btn btn-ghost mt10 sample-cta" data-action="open-sample" data-uid="${esc(p.uid)}">샘플 리포트 보기 <span class="sub">· 무료</span></button>`;
    } else {
      actionBtn = `<button type="button" class="btn btn-ghost mt10 sample-cta" data-action="sample-signup">회원가입·이메일 인증 후 실제 매칭 시작하기</button>`;
    }
    return `
      <article class="card sample-card mt10${first ? " featured" : ""}" data-sample-uid="${esc(p.uid)}">
        <div class="pcard-top">
          ${avatarHtml(p.sajuSummary?.primaryElement)}
          <div class="pcard-id">
            <div class="pcard-name-row">
              <span class="pcard-name">${esc(p.nickname)}</span>
              <span class="badge badge-sample">샘플 체험</span>
              ${first ? `<span class="badge badge-soft">무료 리포트</span>` : ""}
            </div>
            <div class="pcard-meta">${esc(profileMetaLine(p))}</div>
          </div>
        </div>
        ${scoreRowHtml(compat)}
        ${elementLineHtml(basis.summary, p.sajuSummary)}
        ${tags.length ? `<div class="chips mt10">${tags.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
        <p class="hint mt10 sample-card-intro">"${esc(p.introShort)}"</p>
        <p class="sample-disclaimer">${SAMPLE_NOTICE}</p>
        ${first ? "" : `<div class="locked-row">
          <span>🔒</span>
          <span class="sk"><span class="bar" style="display:block; width:100%;"></span><span class="bar" style="display:block;"></span></span>
          <span class="lock-label">상세 리포트 · 사주 단자</span>
        </div>`}
        ${actionBtn}
      </article>`;
  }).join("");

  return `
    <section id="sample-preview" class="sample-section" aria-label="실제 매칭 미리보기 샘플 체험">
      <div class="section-title">실제 매칭 미리보기 <span class="cnt">샘플 체험</span></div>
      <div class="note note-sample">
        <span>🧪</span>
        <span><b>샘플 체험</b> — 실제 회원이 아닌 예시 프로필입니다. ${member ? "실제 회원이 등록되기 전에도 목록과 궁합 리포트가 어떻게 보이는지 보여 드리는 예시예요." : "가입 전에 매칭 카드와 궁합 리포트가 어떻게 보이는지 먼저 확인해 보세요."}</span>
      </div>
      <div class="sample-basis-row mt10">
        <span class="badge ${basis.source === "default" ? "badge-warn" : "badge-ok"}">${esc(basis.badge)}</span>
        <span class="hint">${esc(basis.basisText)}</span>
      </div>
      ${cards}
      ${member ? "" : sampleQuickInputHtml(basis)}
    </section>`;
}

function sampleDetailHeaderHtml(target, compat, basis) {
  return `
    <div class="card mt10 sample-card featured">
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
    .filter(x => x.c)
    .sort((a, b) => b.c.overall - a.c.overall);
  const hit = sorted.find(x => x.p.uid === uid) || sorted[0];
  if (!hit) { renderAuth(); return; }
  const target = hit.p;
  const compat = hit.c;
  const report = buildReport(basis.summary, target.sajuSummary, target, target.detail);
  if (!report) { renderAuth(); return; }

  S.screen = "sampleDetail";
  S.sampleUid = target.uid;
  syncChrome();

  const member = !!(S.user && S.user.emailVerified && S.myProfile);
  const detail = target.detail || {};
  const myNick = member ? (S.myProfile.nickname || "나") : "나";
  const isDefault = basis.source === "default";
  const barMe = elementBarsHtml(member ? ("나 · " + myNick) : "나", basis.summary.elementCounts, true);
  const barOther = elementBarsHtml(target.nickname, target.sajuSummary.elementCounts, false);

  const bottomCta = member ? `
      <div class="note note-soft mt14"><span>🌱</span><span>아직 공개 등록된 상대가 없어도 <b>프로필을 공개해 두시면 새 회원이 들어올 때 목록에 노출됩니다.</b></span></div>
      <button type="button" class="btn mt10" data-action="sample-back">목록으로 돌아가기</button>` : `
      <button type="button" class="btn mt14 sample-cta" data-action="sample-signup">회원가입·이메일 인증 후 실제 매칭 시작하기</button>
      <p class="hint center mt6">가입(이메일 인증) 시 <b>무료 열람권 1장</b>으로 실제 공개 프로필 1명의 상세 리포트를 볼 수 있어요.</p>
      <button type="button" class="btn btn-ghost mt10" data-action="sample-back">← 샘플 목록으로</button>`;

  screenEl.innerHTML = `
    <div class="card-head" style="margin-bottom:0;">
      <button type="button" class="link-btn" data-action="sample-back">← 샘플 목록</button>
      <span class="state-flag sample">샘플 체험 · 무료</span>
    </div>

    <div class="note note-sample mt10">
      <span>🧪</span>
      <span><b>샘플 체험</b> — 실제 회원이 아닌 예시 프로필입니다. ${member ? "실제 회원이 등록되었을 때 보이는 궁합 리포트의 예시예요." : "회원가입 전에 매칭 목록과 궁합 리포트가 어떻게 보이는지 미리 보여 드리는 예시예요."}</span>
    </div>

    <div class="sample-basis-row mt10">
      <span class="badge ${isDefault ? "badge-warn" : "badge-ok"}">${esc(basis.badge)}</span>
      <span class="hint">${esc(basis.basisText)}</span>
    </div>
    ${isDefault ? `<button type="button" class="btn btn-ghost btn-sm mt10" data-action="sample-recalc">내 생년월일로 다시 계산하기</button>` : ""}

    ${sampleDetailHeaderHtml(target, compat, basis)}

    <div class="section-title">사주 궁합 리포트</div>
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
        <div class="stat-box"><span>속궁합</span><b>${report.compat.sexual}</b></div>
      </div>
    </div>

    <div class="section-title">왜 잘 맞을까요 — 오행 밸런스</div>
    <div class="card">
      <div class="two-bars">
        ${barMe}
        ${barOther}
      </div>
      <hr class="card-divider">
      <p style="font-size:0.8rem; line-height:1.65; color:var(--text-light);">${report.balance}</p>
    </div>

    <div class="section-title">상대 성향 분석</div>
    <div class="card">
      <h3>${esc(report.personaTitle)}</h3>
      <p class="hint mt6" style="font-size:0.79rem; color:var(--text-light); line-height:1.65;">${esc(report.personaText)}</p>
      <div class="chips mt10">${report.personaChips.map(k => `<span class="chip">${esc(k)}</span>`).join("")}</div>
    </div>

    <div class="section-title">관계 조언</div>
    <div class="card">
      <ul class="advice-list">
        ${report.advice.map(a => `<li><b>${esc(a.label)}</b> — ${esc(a.text)}</li>`).join("")}
      </ul>
    </div>

    <div class="section-title">대화 주제 · 첫 데이트</div>
    <div class="card">
      <div class="topic-list">
        ${report.topics.map((t, i) => `<div class="topic-item"><span class="num">${i + 1}</span><span>${esc(t)}</span></div>`).join("")}
      </div>
      <div class="note note-soft mt10"><span>☕</span><span><b>첫 데이트 제안</b> — ${esc(report.dateTip)}</span></div>
    </div>

    <div class="section-title">주의할 점</div>
    <div class="card">
      <ul class="advice-list">
        ${report.cautions.map(c => `<li>${esc(c)}</li>`).join("")}
      </ul>
    </div>

    <div class="section-title">${esc(target.nickname)} 님의 예시 프로필</div>
    <div class="card">
      <h3 style="font-size:0.82rem;">예시 자기소개</h3>
      <p class="hint mt6 pre-wrap" style="font-size:0.79rem; color:var(--text-light); line-height:1.65;">${esc(detail.introLong || "예시 자기소개입니다.")}</p>
      ${(detail.values && detail.values.length) ? `<hr class="card-divider"><h3 style="font-size:0.82rem;">가치관</h3><div class="chips mt6">${detail.values.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}
      ${detail.datingStyle ? `<h3 class="mt14" style="font-size:0.82rem;">데이트 스타일</h3><p class="hint mt6" style="font-size:0.79rem; color:var(--text-light);">${esc(detail.datingStyle)}</p>` : ""}
      ${(detail.interests && detail.interests.length) ? `<h3 class="mt14" style="font-size:0.82rem;">관심사</h3><div class="chips mt6">${detail.interests.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
      ${detail.sajuNote ? `<h3 class="mt14" style="font-size:0.82rem;">사주 단자</h3><p class="hint mt6" style="font-size:0.79rem; color:var(--text-light);">"${esc(detail.sajuNote)}"</p>` : ""}
    </div>

    <div class="note note-lock mt14">
      <span>🔒</span>
      <span><b>연락 수단(카카오톡 ID 등)은 서로 매칭 요청을 수락하면 공개돼요.</b><br>샘플에는 연락처가 없으며, 실제 회원도 서로 수락하기 전에는 연락처를 볼 수 없어요.</span>
    </div>

    ${bottomCta}

    <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 만남과 관계의 결과를 보장하지 않아요.</p>
  `;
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
        ${comp ? elementLineHtml(S.myProfile.sajuSummary, p.sajuSummary, `궁합 ${comp.overall}% · 성격 ${comp.personality} · 재물 ${comp.wealth} · 속궁합 ${comp.sexual}`) : ""}
        <div class="bubble">${esc(r.message || "")}</div>
        <div class="note note-soft mt10"><span>🔒</span><span><b>수락하면</b> 서로가 지정한 연락 수단이 양쪽에 공개돼요. 수락 전에는 연락처가 보이지 않아요.</span></div>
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
        <p class="hint mt10">상대가 수락하면 <b>이 화면에서 연락처가 열려요.</b> 거절하면 30일 동안 다시 요청할 수 없어요.</p>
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
        ${isSender ? `<div class="note note-ok mt10"><span>🎉</span><span><b>${esc(p?.nickname || "상대")} 님이 요청을 수락했어요.</b> 연락처 교환 화면에서 상대의 연락 수단을 확인하고, 내 연락처도 공개해 주세요.</span></div>` : `<div class="note note-soft mt10"><span>🔓</span><span>수락한 인연이에요. 연락처가 열렸어요.</span></div>`}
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
    <p class="lead">요청 보내기·수락·거절은 <b>열람권을 쓰지 않아요.</b> 서로 수락하면 연락처가 열려요.</p>

    ${emptyAll ? `<div class="empty-box mt14"><span class="big">💌</span>아직 주고받은 매칭 요청이 없어요.<br>목록에서 마음에 드는 인연에게 가볍게 인사를 보내 보세요.</div>` : ""}

    ${received.length ? `<div class="section-title">받은 요청 <span class="cnt">${received.length}건</span></div>${receivedHtml}` : ""}
    ${sent.length ? `<div class="section-title">보낸 요청 <span class="cnt">${sent.length}건</span></div>${sentHtml}` : ""}
    ${accepted.length ? `<div class="section-title">연락처가 열린 인연 <span class="cnt">${accepted.length}건</span></div>${acceptedHtml}` : ""}

    <p class="hint center mt14">요청은 하루 ${DAILY_REQUEST_LIMIT}명까지 보낼 수 있어요. 거절한 상대에게는 30일 동안 다시 요청할 수 없어요.</p>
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
      <p class="hint mt6">상대가 공개하기로 한 연락 수단만 보여요. 다른 연락처는 요청하지 말아 주세요.</p>`;
  } else {
    otherShareHtml = `
      <div class="note note-warn mt10"><span>⏳</span><span><b>${esc(otherName)} 님이 아직 연락처를 공개하지 않았어요.</b> 상대가 연락처를 공개하면 여기에 보여요.${isSender ? " 상대가 수락했으니 아래에서 내 연락처를 먼저 공개할 수 있어요." : ""}</span></div>`;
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
      <p class="hint mt6">이 요청을 수락한 상대에게만 보여요. '내 프로필'에서 언제든 바꾸거나 비공개로 전환할 수 있어요.</p>
      <button type="button" class="btn btn-ghost btn-sm mt10" data-action="go-tab" data-tab="profile">내 프로필에서 변경</button>`;
  } else {
    myShareHtml = `
      <div class="note note-warn mt10"><span>🔒</span><span>내 연락처가 아직 상대에게 공개되지 않았어요.${myContact ? "" : " '내 프로필'에서 수락 시 공개할 연락 수단을 먼저 등록해 주세요."}</span></div>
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
        <li><b>금전 요구는 사기일 수 있어요.</b> 투자 권유·대출·계좌 이체·선물 요구는 거절하고 바로 신고해 주세요.</li>
        <li>첫 만남은 <b>낮·공개된 장소</b>에서, 가고 오는 길은 아는 사람에게 알려 주세요.</li>
        <li>상대의 연락처를 외부에 공유하거나 영리 목적으로 쓰지 말아 주세요.</li>
      </ul>
      <div class="btn-row mt14">
        <button type="button" class="btn btn-outline-danger" data-action="report-open" data-uid="${esc(otherUid)}" data-request-id="${esc(reqId)}">신고하기</button>
        <button type="button" class="btn btn-outline-danger" data-action="block-user" data-uid="${esc(otherUid)}" data-after="requests">차단하기</button>
      </div>
      <p class="hint center mt6">차단하면 서로 목록·요청·연락처 화면이 보이지 않아요.</p>
    </div>

    <div class="note note-soft mt14">
      <span>📌</span>
      <span>이 화면은 <b>요청 &gt; 연락처가 열린 인연</b>에서 다시 볼 수 있어요. 연락처는 양쪽 모두에게만 공개돼요.</span>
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

  screenEl.innerHTML = `
    <h1>내 프로필</h1>
    <p class="lead">${isPublic ? "공개 중이에요. 이메일 인증을 마친 다른 가입자의 목록에 보여요." : "비공개 상태예요. 목록에 보이지 않고 다른 분의 프로필도 볼 수 없어요."}</p>

    <div class="card plain preview-card mt14">
      <div class="pcard-top">
        ${avatarHtml(p.sajuSummary?.primaryElement, "avatar-sm")}
        <div class="pcard-id">
          <div class="pcard-name-row">
            <span class="pcard-name">${esc(p.nickname)}</span>
            <span class="badge badge-ok">✓ 이메일 인증</span>
            <span class="badge ${isPublic ? "badge-ok" : "badge-warn"}">${isPublic ? "공개 중" : "비공개"}</span>
          </div>
          <div class="pcard-meta">${esc(profileMetaLine(p))}</div>
        </div>
      </div>
      ${elementLineHtml(p.sajuSummary, p.sajuSummary, `일간 ${p.sajuSummary?.dS}·${p.sajuSummary?.primaryElement} · 부족한 오행 ${p.sajuSummary?.lackingElement}`)}
      ${(p.tags?.interests?.length) ? `<div class="chips mt10">${p.tags.interests.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</div>` : ""}
      ${p.introShort ? `<p class="hint mt10" style="color:var(--text-light);">"${esc(p.introShort)}"</p>` : ""}
    </div>

    ${isPublic
      ? `<button type="button" class="btn btn-outline-danger mt10" data-action="confirm-private">비공개로 전환</button>
         <p class="hint center mt6">비공개로 전환하면 목록에서 바로 사라지고 공개 동의가 철회돼요.</p>`
      : `<div class="note note-warn mt10"><span>🔒</span><span>비공개 상태예요. 다시 공개하면 목록에 나타나고 요청을 주고받을 수 있어요.</span></div>
         <button type="button" class="btn mt10" data-action="confirm-public">다시 공개하기</button>`}

    <div class="section-title">내 열람권</div>
    <div class="credit-bar">
      <div>
        <div class="k">잔여 열람권</div>
        <div class="v">${balance}장 <small>지급 ${granted} · 사용 ${used}</small></div>
      </div>
      <span class="pill">유료 충전 곧 오픈</span>
    </div>
    <div class="card plain mt10">
      <p class="hint">가입(이메일 인증) 시 <b>무료 1장</b>이 지급돼요. 상세 프로필 + 사주 궁합 리포트 1명 열람에 1장, 같은 상대는 30일 재열람 무료예요.</p>
      ${pricingCardsHtml()}
      <div class="note note-warn mt10"><span>💳</span><span><b>유료 충전은 곧 오픈해요.</b> 지금은 가입 무료 1장으로 1명 열람할 수 있어요. 결제 연동 후 충전이 열려요.</span></div>
      <button type="button" class="btn mt10" disabled>충전 곧 오픈</button>
    </div>

    <div class="section-title">열람권 사용 내역</div>
    <div class="card">
      ${ledgerHtml}
    </div>

    <div class="section-title">공개 동의 · 계정 정보</div>
    <div class="card">
      <div class="check-item" style="padding-top:0; cursor:default;">
        <span class="txt"><b>이메일</b><small>${esc(S.user.email || "")} · 인증 완료</small></span>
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

    ${S.blocks.size ? `<div class="section-title">차단 목록</div><div class="card">${blocksHtml}</div>` : ""}

    <div class="section-title">계정</div>
    <div class="card">
      <div class="btn-row">
        <button type="button" class="btn btn-ghost" data-action="logout">로그아웃</button>
        <button type="button" class="btn btn-outline-danger" data-action="confirm-delete-profile">프로필 삭제</button>
      </div>
      <p class="hint mt10">프로필 삭제 시 목록·상세·비공개 정보가 삭제되고 동의 기록·열람권·계정은 남아요. 계정 탈퇴는 <a href="/contact/">문의</a>로 요청해 주세요.</p>
    </div>

    <p class="hint center mt14"><a href="/privacy/">개인정보처리방침</a> · <a href="/terms/">이용약관</a> · <a href="/contact/">문의</a></p>
  `;
  if (S.profileEditing) { bindEditPreviewCounters(); bindDobField(); }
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
      updatedAt: serverTimestamp()
    });
    // 이미 수락된 인연의 연락처 교환 화면에도 바뀐 내 연락 수단을 바로 반영
    const acceptedMine = S.requests.filter(r => r.status === "accepted" && (r.fromUid === uid || r.toUid === uid));
    for (const r of acceptedMine) {
      const shareRef = doc(db, "match_requests", r.id, "contact_shares", uid);
      if (contacts) batch.set(shareRef, { type: contacts.type, value: contacts.value, updatedAt: serverTimestamp() });
      else batch.delete(shareRef);
    }
    await batch.commit();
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
    <p class="hint"><b>${esc(p.nickname)}</b> 님에게 한 줄 인사를 보내요. 요청·수락은 <b>무료</b>예요.</p>
    <form id="request-form" data-uid="${esc(uid)}" novalidate>
      <div class="field" style="margin-top:8px;">
        <label for="req-msg">한 줄 인사 <span class="opt">(200자 이내)</span></label>
        <textarea class="textarea" id="req-msg" maxlength="200" placeholder="예) 안녕하세요, 프로필 잘 봤어요. 사주 얘기 재미있게 나눌 수 있을 것 같아요."></textarea>
        <div class="char-count"><span id="req-count">0</span> / 200</div>
      </div>
      <div class="note note-warn mt10"><span>⚠️</span><span><b>전화번호·SNS ID 등 연락처를 적으면 요청이 보내지지 않아요.</b> 연락처는 수락 후에 서로 교환해요.</span></div>
      <div class="credit-bar light mt10">
        <div><div class="k">오늘 남은 요청</div><div class="v">${remaining} / ${DAILY_REQUEST_LIMIT}명</div></div>
        <span class="badge badge-soft">요청은 무료 · 차감 없음</span>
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
    showToast("요청을 보냈어요 · 수락·거절은 무료예요");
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
      <div class="note note-warn mt10"><span>🔒</span><span><b>수락하면</b> 내가 지정한 연락 수단이 상대에게 공개돼요. 수락 전에 '내 프로필'에서 공개할 연락 수단(카카오톡 ID 등)을 먼저 등록해 주세요.</span></div>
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
    <p class="hint">다시 공개하면 내 프로필이 매칭 목록에 보이고, 이메일 인증을 마친 다른 가입자가 궁합 점수를 볼 수 있어요.</p>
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
    <div class="note note-warn mt10"><span>🗑</span><span>목록·상세 프로필과 비공개 정보(생년월일·연락 수단)가 삭제돼요. 계정과 동의 기록·열람권은 남아요. 다시 등록할 수 있어요.</span></div>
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
async function handleUser(user) {
  S.user = user || null;
  if (!user) {
    S.myProfile = null; S.myPrivate = null; S.myDetails = null; S.myConsents = null; S.myCredit = null;
    S.views = {}; S.blocks = new Set(); S.requests = []; S.ledger = []; S.profiles = {}; S.candidates = null;
    S.profileEditing = false;
    if (new URLSearchParams(location.search).get("verified") === "1") {
      S.authNotice = "이메일 인증이 완료됐어요. 로그인해 주세요.";
      history.replaceState(null, "", BASE_PATH);
    }
    renderAuth();
    return;
  }
  if (!user.emailVerified) { renderVerify(); return; }

  // 다른 기기·탭에서 인증을 마친 경우 캐시된 ID 토큰의 email_verified 클레임이 아직 false 일 수 있다.
  // Firestore 규칙(isVerified)이 새 토큰을 보도록 클레임을 확인하고 필요하면 강제로 갱신한다.
  try {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult?.claims?.email_verified !== true) {
      await user.getIdToken(true);
    }
  } catch (e) {
    console.warn("id token refresh check failed:", e);
  }

  const hadVerifiedParam = new URLSearchParams(location.search).get("verified") === "1";
  if (hadVerifiedParam) {
    history.replaceState(null, "", BASE_PATH);
    showToast("이메일 인증이 완료됐어요!");
  }

  screenEl.innerHTML = loadingHtml("내 정보를 불러오는 중이에요…");
  S.screen = "loading";
  syncChrome();
  try {
    await loadMyData();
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
}

let lastAuthKey = null;

onAuthStateChanged(auth, async (user) => {
  try {
    if (user && !user.emailVerified && new URLSearchParams(location.search).get("verified") === "1") {
      await reload(user);
      if (user.emailVerified) await user.getIdToken(true);
    }
  } catch (e) { console.warn("reload check failed:", e); }
  const key = user ? `${user.uid}:${user.emailVerified}` : "anon";
  if (key === lastAuthKey) return;
  lastAuthKey = key;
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
    if (e.target === el) closeModal();
    return;
  }
  if (action === "modal-close") { closeModal(); return; }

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
    case "auth-mode": {
      S.authMode = el.dataset.mode === "signup" ? "signup" : "login";
      S.authNotice = "";
      renderAuth();
      return;
    }
    case "forgot-password": { await forgotPassword(); return; }
    case "resend-verification": { await resendVerification(); return; }
    case "check-verification": { await checkVerification(); return; }
    case "gender-select": {
      S.formGender = el.dataset.value;
      document.querySelectorAll('[data-action="gender-select"]').forEach(b => b.classList.toggle("on", b.dataset.value === S.formGender));
      if (S.screen === "register") updateRegPreview();
      return;
    }
    case "contact-type-select": {
      S.formContactType = el.dataset.value;
      document.querySelectorAll('[data-action="contact-type-select"]').forEach(b => b.classList.toggle("on", b.dataset.value === S.formContactType));
      const lbl = document.querySelector('#pf-contact-value')?.previousElementSibling;
      const label = document.querySelector('label[for="pf-contact-value"]');
      if (label) label.innerHTML = `${esc(CONTACT_KIND_LABEL[S.formContactType] || "연락 수단")} 값`;
      return;
    }
    case "go-tab": { goTab(el.dataset.tab); return; }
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
    case "open-sample-best": {
      const basis = getSampleBasis();
      if (!basis) return;
      const list = buildSampleProfiles(basis.gender)
        .map(p => ({ p, c: computeCompat(basis.summary, p.sajuSummary) }))
        .filter(x => x.c)
        .sort((a, b) => b.c.overall - a.c.overall);
      if (!list.length) return;
      const prev = S.screen;
      S.sampleOrigin = prev === "list" ? "list" : (prev === "verify" ? "verify" : "auth");
      renderSampleDetail(list[0].p.uid);
      window.scrollTo(0, 0);
      return;
    }
    case "sample-back": {
      if (S.user && !S.user.emailVerified) { renderVerify(); window.scrollTo(0, 0); return; }
      if (S.user && S.user.emailVerified && S.myProfile) { renderList(); window.scrollTo(0, 0); return; }
      renderAuth();
      window.scrollTo(0, 0);
      if (S.sampleOrigin === "auth") {
        setTimeout(() => { const sp = document.getElementById("sample-preview"); if (sp) sp.scrollIntoView({ block: "start" }); }, 30);
      }
      return;
    }
    case "sample-signup": {
      if (S.user && !S.user.emailVerified) { renderVerify(); window.scrollTo(0, 0); return; }
      if (S.user && S.user.emailVerified && S.myProfile) { renderList(); window.scrollTo(0, 0); return; }
      S.authMode = "signup";
      S.authNotice = "";
      renderAuth();
      setTimeout(() => {
        const card = document.getElementById("auth-card");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 40);
      return;
    }
    case "sample-recalc": {
      if (S.user && !S.user.emailVerified) renderVerify(); else renderAuth();
      setTimeout(() => {
        const d = document.querySelector("details.sample-quick");
        if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "center" }); }
        const y = document.getElementById("sp-dob-y");
        if (y) y.focus({ preventScroll: true });
      }, 40);
      return;
    }
    case "sample-gender": {
      const g = el.dataset.value === "female" ? "female" : "male";
      S.sampleGender = g;
      document.querySelectorAll('[data-action="sample-gender"]').forEach(b => b.classList.toggle("on", b.dataset.value === g));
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
  if (e.key === "Escape" && modalRoot.innerHTML) closeModal();
});

/* 초기 로딩 화면 */
S.prefill = readMatchingPrefill();
if (S.prefill && S.prefill.gender) S.formGender = S.prefill.gender;
initSampleMine();
syncChrome();
