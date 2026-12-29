/* ============================================================
 * 사주매치 · 궁합 계산·해석 공통 엔진 (compat-engine.js v1)
 *  - /matching/ (matching.js)의 상대 상세 리포트 계산부와 같은 규칙을
 *    홈 '나와 상대방 궁합 보기(#pair)'에서도 똑같이 쓰기 위한 순수 계산 모듈.
 *  - 만세력 계산(buildSajuSummaryFromInputs) · 궁합 점수(computeCompat) ·
 *    사주 궁합 리포트(buildReport) · 인상·호감 분위기 비교(calcAppearancePopularity, charmDetailInnerHtml) ·
 *    성격/재물/은밀한 궁합 상세 해석(insightCardsHtml) · 오행 막대(elementBarsHtml).
 *  - DOM·Firebase·로그인 상태와 무관한 순수 함수만 담는다.
 * ============================================================ */

import {
  TEN_GOD_SEX, SEX_TAG, EL_OVER_SEX, TOUCH_LABEL, TOUCH_PAIR_SEX, EL_STAMINA,
  SEDUCE_TEMPO, SEDUCE_TG, SEDUCE_TOUCH, SEDUCE_EL
} from "./saju-noble-data.js?v=8";

function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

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
    // palja(시주 12시 원국)는 귀격 계산처럼 여덟 글자가 필요한 곳에만 쓰고, 외모·인기 계산은 charmPalja를 쓴다.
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

/* 궁합 계산 — 두 사람의 일간 오행(성격)·일간 관계(재물)·일지 관계(은밀한 궁합)로 점수를 낸다.
 *  - E_SYNERGY 는 방향에 따라 달랐던 값을(상생 90/85, 상극 50/40) 대칭으로 통일해
 *    ‘내 사주’가 누구냐에 따라 점수가 달라지지 않게 했다.
 *  - 충·합은 고정 최하/최고점이 아니라 겹 형·파·四庫충 같은 결을 반영하고,
 *    명리 근거가 없는 코드값 해시는 쓰지 않는다. */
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
const WANG_BRANCHES = ["子", "午", "卯", "酉"];
const PA_BRANCH_SET = new Set(["子酉", "酉子", "丑辰", "辰丑", "寅亥", "亥寅", "卯午", "午卯", "巳申", "申巳", "未戌", "戌未"]);
const HAE_BRANCH_SET = new Set(["子未", "未子", "丑午", "午丑", "寅巳", "巳寅", "卯辰", "辰卯", "申亥", "亥申", "酉戌", "戌酉"]);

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
  if (el1 === el2) wealth += 4;                                         // 같은 재성 오행을 공유
  if (CTRL_NEXT[el1] === el2 || CTRL_NEXT[el2] === el1) wealth += 14;   // 상대 일간이 내 재성(내가 극하는 오행) — 재물 감각이 살아나는 짝
  else if (GEN_NEXT[el1] === el2 || GEN_NEXT[el2] === el1) wealth += 8; // 식상생재로 이어지는 흐름
  if (hasC2 && cnt(c2, wEl1) >= 2) wealth += 5;                         // 상대 원국에 내 재성 오행이 살아 있음
  if (hasC1 && cnt(c1, wEl2) >= 2) wealth += 5;
  if (hasC1 && hasC2) {
    const a = cnt(c1, wEl1) + cnt(c1, fEl1) >= 3;
    const b = cnt(c2, wEl2) + cnt(c2, fEl2) >= 3;
    if (a && b) wealth += 4; else if (!a && !b) wealth -= 3;            // 둘 다 재성·식상이 얇을 때만 약한 보완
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
    sexual = 68;                                                       // 같은 지지 — 같은 결끼리 편하게 통하는 편
  } else if (yukhap) {
    // 육합 — 巳申(겸 형·파)·寅亥(겸 파)는 합이면서 부딪힘도 겹쳐 한 단계 낮춘다(合有宜不宜)
    const rough = (b1 === "巳" && b2 === "申") || (b1 === "申" && b2 === "巳") || (b1 === "寅" && b2 === "亥") || (b1 === "亥" && b2 === "寅");
    sexual = rough ? 84 : 92;
  } else if (sam && (WANG_BRANCHES.includes(b1) || WANG_BRANCHES.includes(b2))) {
    // 旺支(子午卯酉)를 사이에 둔 생왕의 반합 — 삼합의 힘을 나눠 쓰는 짝
    sexual = 88;
  } else if (bang) {
    sexual = 80;                                                       // 방합(같은 계절 두 글자) — 편안한 동지형
  } else if (sam) {
    sexual = 72;                                                       // 生支·庫支 쌍 — 旺支가 없어 반합은 아니지만 같은 계절 기운이 통하는 결
  } else if (chung) {
    // 충 — 변화·전환이라 길흉을 일률적으로 정하지 않는다. 四庫충은 창고를 여는 자리로 높게, 旺支충은 팽팽한 긴장, 生支충은 변화로 읽는다.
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
 * 궁합·관계 시간축 (2026-12-28 추가)
 *  - 기존 computeCompat·buildReport(두 원국의 정적 궁합)는 그대로 두고,
 *    해당 연도의 세운·월운이 A의 일지(배우자궁)·일간 / B의 일지·일간에 만드는
 *    합·충·형·해·천간합을 각각 계산해 '두 사주를 겹쳐 봤을 때의 타이밍 흐름'을 돌려준다.
 *  - 예언이 아니다. 월운 직접 작용을 우선하고 세운은 배경으로 함께 적는다.
 * ------------------------------------------------------------ */
const TIMELINE_BRANCH_ORDER = "子丑寅卯辰巳午未申酉戌亥";
const TIMELINE_STEM_ORDER = "甲乙丙丁戊己庚辛壬癸";
const TIMELINE_HYEONG_PAIRS = [["寅", "巳"], ["巳", "申"], ["寅", "申"], ["丑", "戌"], ["戌", "未"], ["丑", "未"], ["子", "卯"], ["辰", "辰"], ["午", "午"], ["酉", "酉"], ["亥", "亥"]];
const TIMELINE_SIGNALS = {
  calm: { label: "안정", tone: "calm" },
  bond: { label: "끌림·합", tone: "bond" },
  shake: { label: "변화·흔들림", tone: "shake" },
  caution: { label: "주의·충형", tone: "caution" }
};
function timelinePairByOrder(a, b, order) {
  return order.indexOf(a) <= order.indexOf(b) ? a + b : b + a;
}
function timelineChartOf(x) {
  if (!x) return null;
  if (x.palja && x.palja.dS && x.palja.dB) return { palja: x.palja, dS: x.palja.dS, dB: x.palja.dB };
  if (x.dS && x.dB) return { palja: x, dS: x.dS, dB: x.dB };
  if (x.summary && x.summary.dS && x.summary.dB) return { palja: { dS: x.summary.dS, dB: x.summary.dB }, dS: x.summary.dS, dB: x.summary.dB };
  return null;
}
function timelineSolar() {
  return (typeof Solar !== "undefined") ? Solar : (typeof globalThis !== "undefined" ? globalThis.Solar : null);
}
function timelineYearPillar(year) {
  const S = timelineSolar();
  const ec = S.fromYmdHms(year, 6, 15, 12, 0, 0).getLunar().getEightChar();
  const gan = ec.getYearGan(), zhi = ec.getYearZhi();
  return { stem: gan, branch: zhi, pillar: gan + zhi };
}
function timelineMonthPillars(year) {
  const S = timelineSolar();
  const out = [];
  for (let m = 1; m <= 12; m++) {
    const ec = S.fromYmdHms(year, m, 15, 12, 0, 0).getLunar().getEightChar();
    const gan = ec.getMonthGan(), zhi = ec.getMonthZhi();
    out.push({ month: m, stem: gan, branch: zhi, pillar: gan + zhi });
  }
  return out;
}
function timelineTenGod(dS, ch) {
  if (!dS || !ch || !ELEMENTS_KR[dS] || !ELEMENTS_KR[ch]) return "";
  const grp = getTenGod(ELEMENTS_KR[dS], ELEMENTS_KR[ch]);
  const same = (STEM_ATTR[dS] || {}).yy === (STEM_ATTR[ch] || {}).yy;
  if (grp === "관성") return same ? "편관" : "정관";
  if (grp === "재성") return same ? "편재" : "정재";
  if (grp === "인성") return same ? "편인" : "정인";
  if (grp === "식상") return same ? "식신" : "상관";
  if (grp === "비겁") return same ? "비견" : "겁재";
  return "";
}
function timelineBranchRel(a, b) {
  if (!a || !b) return null;
  if (a === b) {
    if (TIMELINE_HYEONG_PAIRS.some(pr => pr[0] === a && pr[1] === b)) return { type: "hyeong", pair: a + b, label: "형" };
    return null;
  }
  if (YUKHAP[a] === b) return { type: "yukhap", pair: timelinePairByOrder(a, b, TIMELINE_BRANCH_ORDER), label: "육합" };
  if (CHUNG[a] === b) return { type: "chung", pair: timelinePairByOrder(a, b, TIMELINE_BRANCH_ORDER), label: "충" };
  if (TIMELINE_HYEONG_PAIRS.some(pr => (pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a))) return { type: "hyeong", pair: timelinePairByOrder(a, b, TIMELINE_BRANCH_ORDER), label: "형" };
  if (HAE_BRANCH_SET.has(a + b)) return { type: "hae", pair: timelinePairByOrder(a, b, TIMELINE_BRANCH_ORDER), label: "해" };
  return null;
}
/* 한 사람의 일간·일지에 한 기둥(세운 또는 월운)이 만드는 작용 */
function timelineHitsFor(chart, pillar, level, who, whoName) {
  const hits = [];
  const pillLabel = level === "year" ? "세운" : "월운";
  if (!chart || !pillar) return hits;
  if (CHEONGAN_HAP[chart.dS] === pillar.stem) {
    hits.push({ who, whoName, level, pillarLabel: pillLabel, target: "일간", natal: chart.dS, transit: pillar.stem,
      type: "stemHap", pair: timelinePairByOrder(chart.dS, pillar.stem, TIMELINE_STEM_ORDER), label: "합", god: timelineTenGod(chart.dS, pillar.stem) });
  } else if (CHEONGAN_CHUNG[chart.dS] === pillar.stem) {
    hits.push({ who, whoName, level, pillarLabel: pillLabel, target: "일간", natal: chart.dS, transit: pillar.stem,
      type: "stemChung", pair: timelinePairByOrder(chart.dS, pillar.stem, TIMELINE_STEM_ORDER), label: "충", god: timelineTenGod(chart.dS, pillar.stem) });
  }
  const rel = timelineBranchRel(chart.dB, pillar.branch);
  if (rel) {
    hits.push({ who, whoName, level, pillarLabel: pillLabel, target: "일지", natal: chart.dB, transit: pillar.branch,
      type: rel.type, pair: rel.pair, label: rel.label, god: "" });
  }
  return hits;
}
function timelineGroupHits(hits) {
  const map = {};
  hits.forEach(h => {
    const key = `${h.who}|${h.target}|${h.type}|${h.pair}`;
    if (!map[key]) map[key] = { ...h, levels: [h.level], pillarLabels: [h.pillarLabel], transits: [h.transit] };
    else {
      const g = map[key];
      if (!g.levels.includes(h.level)) g.levels.push(h.level);
      if (!g.pillarLabels.includes(h.pillarLabel)) g.pillarLabels.push(h.pillarLabel);
      if (!g.transits.includes(h.transit)) g.transits.push(h.transit);
      if (!g.god && h.god) g.god = h.god;
    }
  });
  return Object.keys(map).map(k => map[k]);
}
function timelineHitText(g) {
  const pl = (g.pillarLabels || [g.pillarLabel]).slice().sort((a, b) => (a === "세운" ? -1 : 1)).join("·");
  const tr = (g.transits || [g.transit]).join("·");
  const who = g.whoName;
  const god = g.god ? `(${g.god})` : "";
  if (g.target === "일간") {
    if (g.type === "stemHap") return `${who}의 일간 ${g.natal}이 ${pl} ${tr}${god}과 ${g.pair}합 — 끌림·결속의 천간합`;
    return `${who}의 일간 ${g.natal}이 ${pl} ${tr}${god}과 ${g.pair}충 — 말과 생각이 엇갈리기 쉬운 자리`;
  }
  if (g.type === "chung") return `${who}의 일지 ${g.natal}이 ${pl} ${tr}와 ${g.pair}충 — 배우자궁이 정면으로 흔들리는 달`;
  if (g.type === "hyeong") return `${who}의 일지 ${g.natal}이 ${pl} ${tr}와 ${g.pair}형 — 배우자궁에 마찰·변화의 결`;
  if (g.type === "hae") return `${who}의 일지 ${g.natal}이 ${pl} ${tr}와 ${g.pair}해 — 은근한 어긋남이 생기기 쉬운 자리`;
  if (g.type === "yukhap") return `${who}의 일지 ${g.natal}이 ${pl} ${tr}와 ${g.pair}육합 — 관계가 묶여 가까워지는 결`;
  return "";
}
function timelineClassify(monthHits, yearHits) {
  const shakeTypes = ["chung", "hyeong"];
  const mShake = monthHits.filter(h => h.target === "일지" && shakeTypes.includes(h.type));
  const mSoft = monthHits.filter(h => h.target === "일지" && h.type === "hae");
  const yShake = yearHits.filter(h => h.target === "일지" && shakeTypes.includes(h.type));
  const mStemChung = monthHits.filter(h => h.target === "일간" && h.type === "stemChung");
  const mBond = monthHits.filter(h => (h.target === "일지" && h.type === "yukhap") || (h.target === "일간" && h.type === "stemHap"));
  const yBond = yearHits.filter(h => (h.target === "일지" && h.type === "yukhap") || (h.target === "일간" && h.type === "stemHap"));
  const shakeWho = new Set(mShake.map(h => h.who));
  if (shakeWho.size >= 2) return "caution";
  if (mShake.some(h => yShake.some(yh => yh.who === h.who))) return "caution";
  if (mShake.some(h => mStemChung.some(sh => sh.who === h.who))) return "caution";
  if (mShake.length || mSoft.length) return "shake";
  if (mBond.length) return "bond";
  if (yShake.length) return "shake";
  if (yBond.length) return "bond";
  return "calm";
}
function timelineMonthEntry(A, B, nameA, nameB, year, yearPillar, monthPillar) {
  const monthHits = [
    ...timelineHitsFor(A, monthPillar, "month", "A", nameA),
    ...timelineHitsFor(B, monthPillar, "month", "B", nameB)
  ];
  const yearHits = [
    ...timelineHitsFor(A, yearPillar, "year", "A", nameA),
    ...timelineHitsFor(B, yearPillar, "year", "B", nameB)
  ];
  const signalKey = timelineClassify(monthHits, yearHits);
  const grouped = timelineGroupHits([...monthHits, ...yearHits]);
  const rank = (g) => {
    if (signalKey === "bond") {
      if (g.type === "stemHap") return 0;
      if (g.type === "yukhap") return 1;
      if (g.type === "chung" || g.type === "hyeong") return 2;
      if (g.type === "hae") return 3;
      return 4;
    }
    if (g.type === "chung" || g.type === "hyeong") return g.target === "일지" ? 0 : 2;
    if (g.type === "hae") return 1;
    if (g.type === "yukhap") return 3;
    if (g.type === "stemChung") return 2;
    return 4;
  };
  grouped.sort((a, b) => (rank(a) - rank(b)) || ((b.levels.includes("month") ? 1 : 0) - (a.levels.includes("month") ? 1 : 0)));
  const evidenceItems = grouped.map(g => {
    const monthLevel = g.levels.includes("month");
    const baseText = timelineHitText(g);
    return {
      who: g.who, whoName: g.whoName, target: g.target, type: g.type, pair: g.pair,
      natal: g.natal, transits: g.transits, pillarLabels: g.pillarLabels, levels: g.levels, monthLevel,
      text: baseText, line: monthLevel ? baseText : `세운 배경 — ${baseText}`
    };
  }).filter(x => x.line);
  const evidence = evidenceItems.map(x => x.line);
  const sig = TIMELINE_SIGNALS[signalKey];
  const fallback = `${monthPillar.pillar} — 뚜렷한 충·합 없이 무난한 달`;
  return {
    year, month: monthPillar.month, label: `${monthPillar.month}월`,
    yearPillar: yearPillar.pillar, monthPillar: monthPillar.pillar,
    signal: sig.label, signalKey, tone: sig.tone,
    evidence, evidenceItems,
    line: evidence[0] || fallback
  };
}
/* computeCompatTimeline(chartA, chartB, targetYear, targetMonth, opts)
 *  - chartA/chartB: palja({dS,dB,...}) 또는 buildSajuSummaryFromInputs 결과({palja, summary}) 모두 허용.
 *  - targetMonth(1~12)를 넘기면 그달 항목을 기본으로 돌려주고(months 배열·yearPillar 포함),
 *    생략하면 그 해 12개월 배열을 months로 돌려준다. */
function computeCompatTimeline(chartA, chartB, targetYear, targetMonth, opts = {}) {
  const A = timelineChartOf(chartA), B = timelineChartOf(chartB);
  if (!A || !B) return null;
  if (!timelineSolar()) return null;
  const y = Math.max(1900, Math.min(2100, Number(targetYear) || new Date().getFullYear()));
  const nameA = (opts && opts.nameA) || "A";
  const nameB = (opts && opts.nameB) || "B";
  const yearPillar = timelineYearPillar(y);
  const prevYearPillar = timelineYearPillar(y - 1);
  const monthPillars = timelineMonthPillars(y);
  /* 1월은 입춘 전이라 세운이 전해년 기둥(예: 2017-01 → 丙申년 辛丑월)이다. */
  const months = monthPillars.map(mp => timelineMonthEntry(A, B, nameA, nameB, y, mp.month === 1 ? prevYearPillar : yearPillar, mp));
  const base = {
    year: y, yearPillar: yearPillar.pillar, names: { a: nameA, b: nameB },
    note: "두 사람의 사주를 겹쳐 본 타이밍 흐름이에요. 한쪽 사주만으로 미래를 단정하지 않아요.",
    months
  };
  const tm = Number(targetMonth);
  if (tm >= 1 && tm <= 12) return { ...base, ...months[tm - 1] };
  return base;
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
 *  - 분위기 등급과 별도로 매력 타입 라벨(청순·세련형(금수쌍청), 화사·지성형(목화통명),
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

  // ── 치우침·결핍 — 현대 해석 기준: 오행 편중은 결함이 아니라 뚜렷한 개성·전문성의 결로 본다.
  //    과잉의 부담만 아주 작게 반영하고, 결핍은 감점하지 않는다.
  const minusNotes = [];
  const maxCount = Math.max(...ELEMENTS.map(e => counts[e] || 0));
  const zeroCount = ELEMENTS.filter(e => (counts[e] || 0) === 0).length;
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
  // 도화살(삼합 기준) · 도화지(가도화) — 핵심 축 (표현·인기 매력)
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

/* 상세 비교표 — 나 vs 상대: 인상 분위기와 타고난 인상·표현·호감 매력을 나눠 보여 준다 */
function charmVsBlockHtml(who, charm, cls) {
  return `
        <div class="charm-vs-row ${cls}"><span class="charm-vs-who">${esc(who)}</span><span class="charm-vs-cell">인상 <b>${esc(charm.headline || "—")}</b></span><span class="charm-vs-cell">호감 <b>${esc(charm.popGrade)}</b></span></div>
        <div class="charm-vs-sub ${cls}">
          <div class="cs-line"><b>타고난 인상</b> ${esc(charm.innateText)}</div>
          <div class="cs-line"><b>표현·인기 매력</b> ${esc(charm.acquiredText)}</div>
        </div>`;
}
/* 내 사주 기준 체감 매력 — 상대의 기운이 내 부족 오행을 채워 줄 때 한 줄로 짚어 준다 */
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
        <div class="charm-box look"><span>인상 분위기</span><b>${esc(c.types[0] || c.headline || "—")}</b><small>${esc(c.headline || "")}</small></div>
        <div class="charm-box pop"><span>호감 분위기</span><b>${esc(c.popGrade)}</b><small>표현·인기 매력 참고</small></div>
      </div>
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
    <div class="section-title">사주 인상 · 호감 분위기</div>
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

function avatarHtml(el, cls = "") {
  const e = ELEMENTS.includes(el) ? el : "토";
  return `<div class="avatar ${cls} ${ELEMENT_CLASS[e]}">${ELEMENT_HAN[e]}</div>`;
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

export {
  esc,
  getTenGod,
  computeSaju,
  buildSajuSummaryFromInputs,
  appearanceSrc,
  appearanceFigureHtml,
  sampleFigureHtml,
  normGender,
  computeCompat,
  branchJosa,
  koJosa,
  pairHarmonyInfo,
  deriveCharmSignals,
  calcAppearancePopularity,
  charmForProfile,
  charmChipsHtml,
  matchReportBodyHtml,
  matchAdviceBodyHtml,
  charmVsBlockHtml,
  charmFitHtml,
  charmDetailInnerHtml,
  charmDetailSectionHtml,
  calcAge,
  ageBandFromBirthDate,
  headerScoreLabel,
  elJosa,
  elementLineText,
  stemLabel,
  branchLabel,
  tenGodElementFor,
  personalityScoreLabel,
  wealthScoreLabel,
  sexualScoreLabel,
  wealthFlowStyle,
  buildPersonalityInsight,
  buildWealthInsight,
  buildSexualInsight,
  buildSajuInsights,
  insightCardsHtml,
  buildReport,
  computeCompatTimeline,
  avatarHtml,
  scoreRowHtml,
  elementLineHtml,
  elementBarsHtml,
  ELEMENTS,
  ELEMENTS_KR,
  EL_INDEX,
  TEN_GODS_MAP,
  ELEMENT_HAN,
  ELEMENT_COLOR,
  ELEMENT_CLASS,
  OHENG_NICK_COLOR,
  OHENG_COLOR_WORDS,
  NICK_COLOR_PLACEHOLDER,
  ZODIAC_BY_BRANCH,
  E_SYNERGY,
  YUKHAP,
  CHUNG,
  SAMHAP,
  STEM_ATTR,
  BRANCH_ATTR,
  CHEONGAN_HAP,
  CHEONGAN_HAP_EL,
  CHEONGAN_CHUNG,
  GEN_NEXT,
  CTRL_NEXT,
  YUKHAP_EL,
  BANGHAP_GROUPS,
  SAMHAP_GROUPS,
  TEN_GOD_SHORT,
  APPEARANCE_DIR,
  APPEARANCE_FILES,
  DOHWA_BRANCHES,
  DOHWA_BY_SAMHAP,
  HONGYEOM_BY_STEM,
  BRANCH_KO,
  DOHWA_FLAVOR,
  MONTH_FIRST_IMPRESSION,
  CHARM_APPEARANCE_GRADES,
  CHARM_POPULARITY_GRADES,
  CHEONEUL_BY_STEM,
  DAY_MASTER_CHARM,
  CHARM_YUKHAP,
  CHARM_GWAN_EL,
  HWAGAE_BY_SAMHAP,
  CHARM_HAP_GROUPS,
  CHARM_W,
  ELEMENT_PERSONA,
  TENGOD_PERSONA,
  STEM_PHRASE,
  ELEMENT_LONG_ADVICE,
  ELEMENT_DATE_TIP,
  DEFAULT_TOPICS
};
