/* ============================================================
 * 사주매치 · 오늘의 운세 계산 엔진 (saju-fortune-calc.js v1, 2026-12-22 개편)
 *  - 오늘 일진(천간·지지)의 십신을 둘 다 계산하고,
 *    내 원국의 오행 분포(과다·부족) · 용신·희신·기신 · 일진↔원국 합·충·형·해 · 시주 십신을
 *    아래 상수 가중치 표로 합산해 직장·연애·재물·건강 점수를 만든다.
 *  - 건강은 원국에 이미 과다(≥30%)한 오행이 오늘 또 들어오면 '과다 유입' 보정을 따로 건다
 *    (넘치는 오행의 용신·희신 가점을 막고, 과다 정도에 비례해 감점 · healthWarning 문구).
 *  - 난수 없음: 같은 입력이면 항상 같은 값. 원국·시주가 다르면 값이 달라진다.
 *  - 점수는 0~100으로 자른다(클램프). 종합은 네 영역 평균을 반올림.
 *  - 달의 황경은 Meeus 저정밀식(±0.2°)으로 계산한다(기존 선형 근사는 365일 중 48일 별자리 오차).
 *  - DOM·저장소와 무관한 순수 함수만 담는다(단위 검증 대상).
 * ============================================================ */

import { computeStrength, computeYongsin } from "./manseryeok/manseryeok-calc.js?v=5";

/* ---------- 0. 천간·지지 기본 상수 ---------- */
export const ELEMENTS_KR = {
    "甲": "목", "乙": "목", "寅": "목", "卯": "목",
    "丙": "화", "丁": "화", "巳": "화", "午": "화",
    "戊": "토", "己": "토", "辰": "토", "戌": "토", "丑": "토", "未": "토",
    "庚": "금", "辛": "금", "申": "금", "酉": "금",
    "壬": "수", "癸": "수", "亥": "수", "子": "수"
};
export const ELEMENT_HAN = { "목": "木", "화": "火", "토": "土", "금": "金", "수": "水" };
const EL_INDEX = { "목": 0, "화": 1, "토": 2, "금": 3, "수": 4 };
const EL_ORDER = ["목", "화", "토", "금", "수"];
const REL_GROUPS = ["비겁", "식상", "재성", "관성", "인성"];
const BRANCH_ORDER = "子丑寅卯辰巳午未申酉戌亥";
const YIN_YANG_ALL = {
    "甲": "+", "乙": "-", "丙": "+", "丁": "-", "戊": "+", "己": "-", "庚": "+", "辛": "-", "壬": "+", "癸": "-",
    "子": "-", "丑": "-", "寅": "+", "卯": "-", "辰": "+", "巳": "+", "午": "-", "未": "-", "申": "+", "酉": "-", "戌": "+", "亥": "+"
};

/* 일간 ↔ 대상 글자(천간 또는 지지)의 정확 십신 — app.js 의 getExactTenGod 과 같은 규칙(지지도 글자 자체의 음양·오행 기준) */
export function exactTenGod(dayStem, targetChar) {
    if (!targetChar || !ELEMENTS_KR[dayStem] || !ELEMENTS_KR[targetChar]) return "";
    const rel = REL_GROUPS[(EL_INDEX[ELEMENTS_KR[targetChar]] - EL_INDEX[ELEMENTS_KR[dayStem]] + 5) % 5];
    const same = YIN_YANG_ALL[dayStem] === YIN_YANG_ALL[targetChar];
    if (rel === "재성") return same ? "편재" : "정재";
    if (rel === "관성") return same ? "편관" : "정관";
    if (rel === "인성") return same ? "편인" : "정인";
    if (rel === "식상") return same ? "식신" : "상관";
    if (rel === "비겁") return same ? "비견" : "겁재";
    return "";
}

/* 일간 ↔ 대상 글자의 십신 무리(비겁·식상·재성·관성·인성) — 오행 관계만 본다 */
export function relationGroupOfEl(dayStem, el) {
    if (!dayStem || !ELEMENTS_KR[dayStem] || !(el in EL_INDEX)) return "";
    return REL_GROUPS[(EL_INDEX[el] - EL_INDEX[ELEMENTS_KR[dayStem]] + 5) % 5];
}
export function relationGroup(dayStem, targetChar) {
    if (!targetChar || !ELEMENTS_KR[dayStem] || !ELEMENTS_KR[targetChar]) return "";
    return relationGroupOfEl(dayStem, ELEMENTS_KR[targetChar]);
}

/* 보충 오행 고르기 — 용신 → 희신 → (둘 다 없거나 기신이면) 기신을 뺀 가장 얇은 오행.
 * 추천 코디·오행 컬러 카드·재물/건강/이동운 카드가 모두 이 한 규칙을 쓴다(기신은 색·방향으로 권하지 않는다).
 * pcts(원국 오행 비중%)를 넘기면 이미 과다(≥EXCESS_PCT)한 오행은 "보충"으로 권하지 않는다
 * (예: 용신 火가 원국에 42%로 넘치는 사주에 더 火를 보태는 색을 권하면 건강 경고와 어긋난다). */
export function pickSupplementEl({ yongEl, heeEl, giEl, counts, pcts } = {}) {
    const isExcess = (el) => !!(pcts && el && (pcts[el] || 0) >= EXCESS_PCT);
    if (yongEl && yongEl !== giEl && !isExcess(yongEl)) return yongEl;
    if (heeEl && heeEl !== giEl && !isExcess(heeEl)) return heeEl;
    if (pcts) {
        const byPct = EL_ORDER.slice().sort((a, b) => (pcts[a] || 0) - (pcts[b] || 0));
        const el = byPct.find(e => e !== giEl && !isExcess(e));
        if (el) return el;
    }
    if (counts) {
        const sorted = EL_ORDER.slice().sort((a, b) => (counts[a] || 0) - (counts[b] || 0));
        const el = sorted.find(e => e !== giEl);
        if (el) return el;
    }
    return EL_ORDER.find(e => e !== giEl) || "토";
}

/* ---------- 1. 달 황경(정확식) — Meeus 저정밀식(달의 지구중심 황도 황경, 오차 약 ±0.2°) ---------- */
const ZODIAC_SIGNS = [
    { sign: "양자리", elem: "불" }, { sign: "황소자리", elem: "흙" }, { sign: "쌍둥이자리", elem: "공기" },
    { sign: "게자리", elem: "물" }, { sign: "사자자리", elem: "불" }, { sign: "처녀자리", elem: "흙" },
    { sign: "천칭자리", elem: "공기" }, { sign: "전갈자리", elem: "물" }, { sign: "사수자리", elem: "불" },
    { sign: "염소자리", elem: "흙" }, { sign: "물병자리", elem: "공기" }, { sign: "물고기자리", elem: "물" }
];

export function getMoonLongitude(date = new Date()) {
    const jd = date.getTime() / 86400000 + 2440587.5; // UTC 기준 율리우스일
    const T = (jd - 2451545.0) / 36525.0;
    const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T + Math.pow(T, 3) / 538841.0 - Math.pow(T, 4) / 65194000.0;
    const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + Math.pow(T, 3) / 545868.0 - Math.pow(T, 4) / 113065000.0;
    const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + Math.pow(T, 3) / 24490000.0;
    const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + Math.pow(T, 3) / 69699.0 - Math.pow(T, 4) / 14712000.0;
    const F = 93.2720950 + 483202.0175233 * T - 0.0036539 * T * T - Math.pow(T, 3) / 3526000.0 + Math.pow(T, 4) / 863310000.0;
    const r = Math.PI / 180;
    const lam = Lp
        + 6.288774 * Math.sin(r * Mp)
        + 1.274027 * Math.sin(r * (2 * D - Mp))
        + 0.658314 * Math.sin(r * (2 * D))
        + 0.213618 * Math.sin(r * (2 * Mp))
        - 0.185116 * Math.sin(r * M)
        - 0.114332 * Math.sin(r * (2 * F))
        + 0.058793 * Math.sin(r * (2 * D - 2 * Mp))
        + 0.057066 * Math.sin(r * (2 * D - M - Mp))
        + 0.053322 * Math.sin(r * (2 * D + Mp))
        + 0.045758 * Math.sin(r * (2 * D - M))
        - 0.040923 * Math.sin(r * (M - Mp))
        - 0.034720 * Math.sin(r * D)
        - 0.030383 * Math.sin(r * (M + Mp))
        + 0.015327 * Math.sin(r * (2 * D - 2 * F))
        - 0.012528 * Math.sin(r * (Mp + 2 * F))
        + 0.010980 * Math.sin(r * (Mp - 2 * F));
    return ((lam % 360) + 360) % 360;
}

export function getTransitMoonSign(date = new Date()) {
    const deg = getMoonLongitude(date);
    const signIndex = Math.floor(deg / 30) % 12;
    const z = ZODIAC_SIGNS[signIndex];
    return { sign: z.sign, elem: z.elem, deg: Math.round(deg * 100) / 100, signIndex };
}

/* ---------- 2. 점수 가중치 상수표 ----------
 * 모든 값은 사이트 자체 설계 규칙(전통 문헌의 고정 수치가 아님 — 참고용 해석).
 * 천간 기운은 0.4, 지지 기운은 0.6의 비중으로 섞는다(지지가 자리·뿌리의 기운이라 조금 더 크게).
 */
const STEM_SHARE = 0.4;
const BRANCH_SHARE = 0.6;

/* 2-1) 십신별 기본 점수표(4영역) — 기존 사이트 표를 그대로 쓴다.
 *      다만 영역마다 표의 평균이 달라(직장 77.0 vs 연애·재물 69.0, 건강 69.5)
 *      영역 평균을 70에 맞춰 쓰고, 공통 톤은 15%·영역별 편차는 45%만 반영해
 *      아래 원국·합충 가중치가 실제로 점수를 가르도록 한다. */
const TEN_GOD_BASE = {
    "비견": { work: 80, romance: 60, wealth: 50, health: 85 }, "겁재": { work: 75, romance: 50, wealth: 40, health: 60 },
    "식신": { work: 85, romance: 85, wealth: 80, health: 90 }, "상관": { work: 65, romance: 55, wealth: 70, health: 50 },
    "편재": { work: 80, romance: 85, wealth: 90, health: 65 }, "정재": { work: 85, romance: 80, wealth: 85, health: 80 },
    "편관": { work: 55, romance: 60, wealth: 50, health: 45 }, "정관": { work: 90, romance: 80, wealth: 75, health: 85 },
    "편인": { work: 75, romance: 55, wealth: 70, health: 55 }, "정인": { work: 80, romance: 80, wealth: 80, health: 80 }
};
/* 같은 표를 십신별 평균(그 십신이 전반적으로 밝은 날인지)만큼 빼고 편차만 남긴 표.
 * 예) 상관 행 평균 61.25 → work +3.75 · romance −6.25 · wealth +8.75 · health −11.25 (영역별 결).
 * 이렇게 편차만 쓰면 네 영역이 한 방향으로 붙어 움직이지 않아 영역 독립성이 올라간다. */
const TEN_GOD_CENTER = {};
Object.keys(TEN_GOD_BASE).forEach(tg => {
    const row = TEN_GOD_BASE[tg];
    const m = (row.work + row.romance + row.wealth + row.health) / 4;
    TEN_GOD_CENTER[tg] = { work: row.work - m, romance: row.romance - m, wealth: row.wealth - m, health: row.health - m };
});
const BASE_AREA_MEAN = { work: 77.0, romance: 69.0, wealth: 69.0, health: 69.5 };
const BASE_TARGET = 70;                 // 모든 영역의 기준선
const BASE_COMMON_SCALE = 0.15;         // 기본표의 공통 톤(십신이 전반적으로 밝은 날)은 15%만 반영
const BASE_DEVIATION_SCALE = 0.45;      // 기본표의 영역별 편차는 45% 반영
const DISPERSION_SCALE = 1.8;           // 최종 합산값(70 기준 편차)을 1.8배로 펼쳐 60·80 구간이 실제로 갈리게 한다

/* 2-2) 오늘 오는 오행이 용신·희신·기신·조후용신 중 무엇인지에 따른 가점/감점 (천간 0.4 · 지지 0.6 가중)
 *      예) 용신 金이 천간에 오면 직장 +1.2(3×0.4) · 건강 +2.0(5×0.4).
 *      기신 水 기운은 어느 영역에서도 깎인다. 조후용신(계절 보완)은 용·희·기와 겹치지 않을 때만 작게 더한다. */
const YONGSIN_FIT = { work: +3, romance: +2, wealth: +3, health: +5 };
const HEESIN_FIT = { work: +2, romance: +1, wealth: +3, health: +2 };
const GISIN_FIT = { work: -3, romance: -2, wealth: -4, health: -5 };
const JOHU_FIT = { work: +1, romance: +1, wealth: +1, health: +3 };

/* 2-3) 원국 오행 분포(가중 비중 %)에 따른 가점/감점 — 오늘 오는 오행이
 *      원국에 없거나 아주 얇으면(≤10%) 채워지는 가점, 이미 넘치면(≥30%) 더 받치는 감점. */
const DEFICIENT_FIT = { work: +1, romance: +2, wealth: +2, health: +4 };
const EXCESS_DRAIN = { work: -2, romance: -1, wealth: -3, health: -4 };
const DEFICIENT_PCT = 10;
const EXCESS_PCT = 30;

/* 2-3-1) 건강 — 원국 '과다 오행 유입' 보정 (2026-12-28 추가)
 *  원국에서 이미 30% 이상(EXCESS_PCT)으로 넘치는 오행이 오늘 일진(또는 세운·월운)으로 또 들어오면,
 *  십신 기본표·용신 가점만으로는 '오늘 몸이 좋다'는 점수가 나와 버린다
 *  (예: 火 42% 원국에 丙午가 들어와 용신 火 가점 +5 · 비겁 health +2 ⇒ 건강 86, 과다 감점 −4는 묻힘).
 *  그래서 과다 오행이 다시 들어올 때는 건강 영역에서만 아래를 적용한다.
 *   ① 넘치는 오행의 용신·희신·조후 가점(fit)은 0으로 막는다 — 이미 넘치는 기운을 더 보태지 않는다.
 *      (기신 감점은 그대로 둔다.)
 *   ② 넘치는 오행의 십신 무리가 건강에 주는 '회복 가점'(비겁 +2, 인성 +5)도 0으로 막는다.
 *      (비겁=활력·인성=회복은 오행이 모자랄 때의 이야기다. 식상·재성·관성의 음수는 그대로 둔다.)
 *   ③ 과다 정도에 비례한 '과다 유입' 감점(overload)을 더한다.
 *      요소당 −(2 + 0.5 × (원국 비중% − 30)), 최대 −8. 천간 0.4 · 지지 0.6 가중.
 *      가중: 용신·희신·조후가 과다 → 1.0 (①로 가점을 막았으니 감점으로 분명히)
 *            어느 쪽도 아닌 오행이 과다 → 0.5 (EXCESS_DRAIN −4가 이미 절반은 반영)
 *            기신이 과다 → 0 (GISIN_FIT −5 · EXCESS_DRAIN −4로 이미 두 번 깎인다)
 *  직장·연애·재물은 기존 EXCESS_DRAIN(−2/−1/−3) 그대로 둔다. */
const EXCESS_OVERLOAD_BASE = 2;
const EXCESS_OVERLOAD_PER_PCT = 0.5;
const EXCESS_OVERLOAD_MAX = 8;
const EXCESS_OVERLOAD_WEIGHT = { yong: 1.0, hee: 1.0, johu: 1.0, neutral: 0.5, gi: 0 };

/* 2-3-2) 과다 오행별 건강 주의 문구 — 건강 탭 경고 한 단락에 쓴다.
 *  counter = 나를 극하는 오행(克我者) — 과다한 쪽에 눌려 마르기 쉬운 자리(火多水乾 등).
 *  "기운을 채우라"는 식의 오행 보충 권유는 넣지 않는다(기신이 겹칠 수 있어 생활 습관만 권한다). */
const EXCESS_HEALTH_WARN = {
    "목": {
        symptom: "신경이 곤두서고 눈이 뻑뻑해지거나 근육·관절이 뻣뻣해지기 쉬워요",
        counter: "금", counterPart: "폐·호흡기·피부",
        care: "카페인·음주를 줄이고 눈과 목을 자주 쉬게 하세요"
    },
    "화": {
        symptom: "심혈관·혈압이 오르고 염증·피부 트러블·수면 불안이 생기기 쉬워요",
        counter: "수", counterPart: "신장·귀",
        care: "늦은 밤 흥분과 카페인·매운 음식을 줄이고, 물을 충분히 마시고 일찍 잠자리에 드세요"
    },
    "토": {
        symptom: "속이 더부룩하거나 체하기 쉽고 피부·관절이 무겁게 느껴지기 쉬워요",
        counter: "목", counterPart: "간·근골격·눈",
        care: "과식·야식을 줄이고 식사를 규칙적으로 하며, 가볍게 걸어 소화를 돕고 일찍 잠자리에 드세요"
    },
    "금": {
        symptom: "기침·비염·피부 건조·변비가 생기기 쉬워요",
        counter: "화", counterPart: "심혈관·수면",
        care: "찬 바람을 피하고 물과 보습을 챙기며, 몸을 따뜻하게 하고 일찍 잠자리에 드세요"
    },
    "수": {
        symptom: "허리·무릎이 시리고 수면·청력이 흔들리며 붓기가 생기기 쉬워요",
        counter: "토", counterPart: "소화기",
        care: "몸을 따뜻하게 하고 밤늦은 수분·염분 과다를 줄이며, 허리를 덥게 하고 일찍 잠자리에 드세요"
    }
};

/* 2-4) 일진 지지 ↔ 원국 지지의 합·충·형·해 — 한 번 겹칠 때마다 아래 점수.
 *      같은 종류가 여러 기둥에 겹쳐도 최대 2회까지만 센다(INTERACTION_MAX).
 *      충: 일에는 변화·추진(+) / 관계·건강에는 흔들림(−) — 영역마다 방향이 다르다. */
const INTERACTION_POINTS = {
    yukhap: { work: +2, romance: +5, wealth: -1, health: 0 }, // 육합 — 관계가 묶여 안정, 재물은 묶이는 흐름
    chung: { work: +3, romance: -3, wealth: 0, health: -4 }, // 충 — 일에는 추진·변화, 관계·건강에는 흔들림
    hyeong: { work: 0, romance: -2, wealth: -2, health: -1 }, // 형 — 마찰·소모
    hae: { work: 0, romance: -2, wealth: 0, health: -1 }     // 해 — 은근한 어긋남
};
const INTERACTION_MAX = 2;
const INTERACTION_LABEL = { yukhap: "합", chung: "충", hyeong: "형", hae: "해" };

/* 2-4-1) 일진–원국 합·충·형·해를 본문·종합 조언 문구로 읽는 표.
 *  - 합: 육합으로 바뀐 오행(el)의 십신 무리(relationGroupOfEl)에 따라 흐름이 달라진다.
 *    (예: 丁日 子丑합 → 土 = 식상 → 관성의 압박이 식상으로 풀려 실무·문서로 차분히 정리되는 흐름)
 *  - 충·형·해: 영역별 부호는 위 INTERACTION_POINTS 와 같은 방향으로 쓴다. */
const HAP_GROUP_FLOW = {
    "비겁": "동료·경쟁의 힘으로 묶여 추진력이 붙는 흐름",
    "식상": "실무·문서로 차분히 정리되는 흐름",
    "재성": "결실·현실 감각으로 자리 잡는 흐름",
    "관성": "책임과 규율이 분명해지는 흐름",
    "인성": "배움과 회복의 바탕이 채워지는 흐름"
};
const INTERACTION_AREA_TEXT = {
    yukhap: {
        work: "일은 사람과 문서에 묶여 차분히 정리되며 추진력이 붙어요.",
        romance: "관계는 합으로 묶여 한층 가까워지고 안정되는 끌림이 있어요.",
        wealth: "돈은 묶여 들어오는 결이라 약속된 지출을 한 번 확인하면 좋아요.",
        health: ""
    },
    chung: {
        work: "일에는 변화·추진의 힘이 실려 새 일을 밀어붙이기 좋아요.",
        romance: "관계는 말과 약속에서 부딪히기 쉬우니 한 박자 쉬어 가세요.",
        wealth: "",
        health: "컨디션이 흔들리기 쉬우니 무리한 일정을 줄이고 휴식을 챙기세요."
    },
    hyeong: {
        work: "",
        romance: "관계에 마찰이 생기기 쉬우니 말을 한 번 더 골라서 하세요.",
        wealth: "재물은 소모가 생기기 쉬우니 계약·지출은 문서로 확인하세요.",
        health: "몸이 예민해지기 쉬우니 무리하지 말고 페이스를 낮추세요."
    },
    hae: {
        work: "",
        romance: "관계가 은근히 어긋나기 쉬우니 약속과 말을 한 번 더 확인하세요.",
        wealth: "",
        health: "자잘한 피로가 쌓이기 쉬우니 휴식을 챙기세요."
    }
};
const YUKHAP_PAIRS = [["子", "丑"], ["寅", "亥"], ["卯", "戌"], ["辰", "酉"], ["巳", "申"], ["午", "未"]];
/* 육합이 묶여 바뀌는 오행 — 사주매치 공통 표(saju-noble-data YUKHAP_EL)와 같은 값 */
const YUKHAP_TO_EL = { "子丑": "토", "寅亥": "목", "卯戌": "화", "辰酉": "금", "巳申": "수", "午未": "토" };
const CHUNG_PAIRS = [["子", "午"], ["丑", "未"], ["寅", "申"], ["卯", "酉"], ["辰", "戌"], ["巳", "亥"]];
const HYEONG_PAIRS = [
    ["寅", "巳"], ["巳", "申"], ["寅", "申"], // 삼형
    ["丑", "戌"], ["戌", "未"], ["丑", "未"], // 삼형
    ["子", "卯"],                             // 상형
    ["辰", "辰"], ["午", "午"], ["酉", "酉"], ["亥", "亥"] // 자형
];
const HAE_PAIRS = [["子", "未"], ["丑", "午"], ["寅", "巳"], ["卯", "辰"], ["申", "亥"], ["酉", "戌"]];

/* 2-5) 오늘 오는 십신 무리가 영역별로 직접 닿는 가점/감점 (천간 0.4 · 지지 0.6)
 *      예) 관성 기운이 오면 직장에 +·건강에 −, 식상 기운이 오면 연애·재물에 +·건강에 −. */
const AREA_RELATION_BONUS = {
    "비겁": { work: -2, romance: -3, wealth: -3, health: +2 },   // 자기 기운·경쟁 — 몸은 오르나 관계·재물은 나눠 쓰는 날
    "식상": { work: -1, romance: +2, wealth: +1, health: -2 },   // 표현·생산 — 관계에 좋고 체력은 빠짐
    "재성": { work: +2, romance: 0, wealth: +5, health: -1 },    // 결실·현실 — 재물에 가장 크게 닿음
    "관성": { work: +2, romance: -1, wealth: -1, health: -5 },   // 책임·명예 — 일은 오르나 건강은 눌림
    "인성": { work: 0, romance: +3, wealth: 0, health: +5 }      // 배움·회복 — 건강과 관계를 받쳐 줌
};

/* 2-6) 시주(태어난 시각) 십신 무리 — 시주는 '안쪽 기저' 기운이라 상시 가중치로 더한다.
 *      시 천간·시 지지 각각 절반(0.5)씩. 시각이 다르면 시주가 달라져 결과도 달라진다. */
const HOUR_GROUP_POINTS = {
    "비겁": { work: +1, romance: -1, wealth: -2, health: +2 },
    "식상": { work: +1, romance: +2, wealth: +1, health: -1 },
    "재성": { work: 0, romance: +1, wealth: +3, health: 0 },
    "관성": { work: +3, romance: 0, wealth: -1, health: -2 },
    "인성": { work: +1, romance: 0, wealth: 0, health: +2 }
};
const HOUR_STEM_SHARE = 0.5;
const HOUR_BRANCH_SHARE = 0.5;

/* ---------- 3. 추천 코디(용신·희신 기준, 기신 색 회피) ----------
 *  - 주 색은 용신 오행, 포인트는 희신 오행. 기신 오행 색은 권하지 않는다.
 *  - 각 오행 문구에는 다른 오행의 색 이름(예: 금에 '블랙')을 넣지 않아
 *    기신이 어떤 오행이어도 색이 겹쳐 권해지는 일이 없게 했다. */
export const OUTFIT_BY_ELEMENT = {
    "목": {
        color: "그린 톤", style: "자연스럽고 편안한 코튼 소재",
        work: "신뢰감을 주는 그린 톤 셔츠나 블라우스",
        romance: "생기를 더하는 싱그러운 그린 포인트 액세서리나 니트",
        wealth: "금전운을 꽉 잡아주는 나무 소재의 포인트 아이템(팔찌 등)",
        health: "혈액순환을 돕는 넉넉하고 편안한 에코룩"
    },
    "화": {
        color: "레드/핑크 톤", style: "화려하고 포인트가 있는 스타일",
        work: "열정을 보여주는 레드 계열의 넥타이나 스카프 포인트",
        romance: "시선을 사로잡는 화사한 핑크·피치 톤의 상의",
        wealth: "재물을 끌어당기는 로즈골드 톤의 액세서리",
        health: "활동성을 높여 주는 통기성 좋은 밝은 색상의 스포티룩"
    },
    "토": {
        color: "옐로우/브라운 톤", style: "안정적이고 부드러운 웜톤 룩",
        work: "차분함과 전문성을 강조하는 베이지 톤의 셋업 수트",
        romance: "따뜻하고 포근한 인상을 주는 브라운·오트밀 컬러의 니트",
        wealth: "금전의 안정감을 주는 두께감 있는 가죽 지갑이나 벨트",
        health: "몸을 따뜻하게 보호해 주는 겹쳐 입기 좋은 웜톤 카디건"
    },
    "금": {
        color: "화이트/실버 톤", style: "깔끔하고 세련된 미니멀 룩",
        work: "결단력을 보여주는 군더더기 없는 화이트 셔츠와 그레이 슬랙스",
        romance: "이성적인 매력을 돋보이게 하는 화이트·실버 톤의 재킷",
        wealth: "결실을 맺게 도와주는 실버·플래티넘 소재의 시계나 반지",
        health: "위생적이고 활동이 편한 화이트 계열의 깔끔한 애슬레저룩"
    },
    "수": {
        color: "블랙/네이비 톤", style: "유연하고 시크한 흐름의 실루엣",
        work: "깊이 있는 통찰력을 암시하는 네이비·블랙 정장",
        romance: "신비로운 매력을 어필하는 블랙·네이비 톤의 부드러운 실루엣",
        wealth: "새로운 수익원을 유연하게 흡수하는 네이비 톤 액세서리",
        health: "몸을 조이지 않고 부드럽게 감싸는 네이비 계열 루즈핏 코디"
    }
};

/* ---------- 4. 개운법 뒤 문장 — 십신별로 조사·어미가 맞는 완성 문장 ----------
 *  기존에는 health 문장의 첫 단어를 그대로 끼워 넣어 "활동력이 측면이" 같은 비문이 나왔다. */
export const REMEDY_NOTES = {
    "비견": "활동량이 커지기 쉬우니 중간중간 쉬어 가세요.",
    "겁재": "에너지 소모가 크니 한 번에 다 쓰지 말고 나눠 쓰세요.",
    "식신": "컨디션이 좋은 편이니 규칙적인 한 끼를 챙기세요.",
    "상관": "감정 기복과 말실수가 부각되기 쉬우니 한 박자 쉬어 말하세요.",
    "편재": "외출과 이동이 잦아지기 쉬우니 체력과 수분을 챙기세요.",
    "정재": "생활 리듬이 안정을 찾는 날이니 평소 루틴을 지켜 보세요.",
    "편관": "스트레스가 고개를 들기 쉬우니 짧게라도 몸을 풀어 주세요.",
    "정관": "몸과 마음의 균형이 잡히는 날이니 그 리듬을 이어 가세요.",
    "편인": "생각과 잡념이 많아지기 쉬우니 잠들기 전 화면을 멀리해 보세요.",
    "정인": "회복이 잘 되는 날이니 무리하지 말고 충분히 쉬어 가세요."
};

/* ---------- 5. 내부 도우미 ---------- */
const AREAS = ["work", "romance", "wealth", "health"];

function clampScore(x) {
    const v = Math.round(x);
    if (v < 0) return 0;
    if (v > 100) return 100;
    return v;
}

export function scoreBand(score) {
    if (score >= 80) return "high";
    if (score >= 60) return "mid";
    return "low";
}

function inPairs(pairs, a, b) {
    return pairs.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
}

function canonicalPair(a, b) {
    return BRANCH_ORDER.indexOf(a) <= BRANCH_ORDER.indexOf(b) ? a + b : b + a;
}

/* 오행 하나가 오늘 들어올 때 내 원국 기준으로 어떤 결인지 */
function elementFitOf(el, ctx) {
    if (!el) return { kind: "neutral", weights: null };
    if (ctx.yongEl && el === ctx.yongEl) return { kind: "yong", weights: YONGSIN_FIT };
    if (ctx.heeEl && el === ctx.heeEl) return { kind: "hee", weights: HEESIN_FIT };
    if (ctx.giEl && el === ctx.giEl) return { kind: "gi", weights: GISIN_FIT };
    if (ctx.johuEl && el === ctx.johuEl) return { kind: "johu", weights: JOHU_FIT };
    return { kind: "neutral", weights: null };
}

/* 원국에서 과다(≥EXCESS_PCT)한 오행이 오늘 들어올 때의 건강 감점(요소당 · 천간 0.4 / 지지 0.6 가중 전 값).
 * 과다가 아니면 0. 과다하면 과다 정도에 비례하되 관계(용신·희신·조후/기신/중립)에 따라 가중을 다르게 준다. */
export function excessOverloadOf(el, ctx) {
    if (!el || !ctx || !ctx.pcts) return 0;
    const pct = ctx.pcts[el];
    if (pct === undefined || pct < EXCESS_PCT) return 0;
    const role = (ctx.yongEl && el === ctx.yongEl) ? "yong"
        : (ctx.heeEl && el === ctx.heeEl) ? "hee"
        : (ctx.giEl && el === ctx.giEl) ? "gi"
        : (ctx.johuEl && el === ctx.johuEl) ? "johu"
        : "neutral";
    const w = EXCESS_OVERLOAD_WEIGHT[role] || 0;
    if (!w) return 0;
    const mag = Math.min(EXCESS_OVERLOAD_MAX, EXCESS_OVERLOAD_BASE + EXCESS_OVERLOAD_PER_PCT * (pct - EXCESS_PCT));
    return -Math.round(mag * w * 100) / 100;
}

/* 과다 오행이 오늘 들어올 때 건강 탭에 붙이는 경고 문단. 없으면 null. */
export function buildHealthExcessWarning({ pcts, excess, stemEl, branchEl, stemChar, branchChar, yongEl, heeEl, giEl, johuEl }) {
    if (!excess || !excess.length || !pcts) return null;
    const items = [];
    EL_ORDER.filter(e => excess.includes(e)).forEach(el => {
        const parts = [];
        if (stemEl === el) parts.push(stemChar);
        if (branchEl === el) parts.push(branchChar);
        if (!parts.length) return;
        const pct = pcts[el] || 0;
        const role = (yongEl && el === yongEl) ? "yong"
            : (heeEl && el === heeEl) ? "hee"
            : (giEl && el === giEl) ? "gi"
            : (johuEl && el === johuEl) ? "johu"
            : "neutral";
        items.push({ el, han: ELEMENT_HAN[el], pct, role, parts, weight: EXCESS_OVERLOAD_WEIGHT[role] || 0 });
    });
    if (!items.length) return null;
    const names = items.map(i => `${i.el}(${i.han})`).join("·");
    const natalList = items.map(i => `${i.han} ${i.pct}%`).join("·");
    const todayList = items.map(i => `${i.parts.join("·")}의 ${i.han}`).join(", ");
    const roleLine = items.map(i => {
        if (i.role === "yong") return `용신으로 잡힌 ${i.han}도 이 사주엔 이미 ${i.pct}%로 넘쳐 있어서, 더 보태면 오히려 몸이 버거워져요.`;
        if (i.role === "hee") return `희신인 ${i.han}도 이미 ${i.pct}%로 넘쳐 있어서, 더 보태면 오히려 부담돼요.`;
        if (i.role === "johu") return `조후로 쓰는 ${i.han}도 이미 ${i.pct}%로 넘쳐 있어서, 더 보태면 오히려 부담돼요.`;
        if (i.role === "gi") return `기신(忌神)인 ${i.han}${josaSuffix(i.el, "이", "가")} 이미 ${i.pct}%로 넘쳐요.`;
        return `원국 비중이 큰 ${i.han}${josaSuffix(i.el, "이", "가")}라 더해지면 넘치는 쪽이 더 커져요.`;
    }).join(" ");
    const symptomLine = items.map(i => {
        const w = EXCESS_HEALTH_WARN[i.el];
        if (!w) return "";
        return `${i.han}${josaSuffix(i.el, "이", "가")} 넘치면 ${w.symptom} — 상극으로 ${ELEMENT_HAN[w.counter]}(${w.counter})의 자리인 ${w.counterPart}도 함께 지치기 쉬워요.`;
    }).filter(Boolean).join(" ");
    const primary = items.slice().sort((a, b) => b.weight - a.weight || b.pct - a.pct)[0];
    const careLine = (EXCESS_HEALTH_WARN[primary.el] || {}).care || "무리한 일정을 줄이고 충분히 쉬세요";
    const text = `원국에 이미 ${natalList}로 넘치는데, 오늘 ${todayList}${josaSuffix(items[items.length - 1].el, "이", "가")} 또 들어와요. ${roleLine} ${symptomLine} 오늘은 ${careLine}.`;
    return {
        level: "high",
        title: `⚠️ ${names} 과다 주의`,
        elements: items.map(i => ({ el: i.el, han: i.han, pct: i.pct, role: i.role, parts: i.parts })),
        text
    };
}

/* 원국·용신 요약(다른 화면에서도 같은 기준을 쓰도록 export) */
export function getYongsinInfo(palja) {
    let strength = null, yongsin = null;
    try { strength = computeStrength(palja); } catch (_) { strength = null; }
    try { yongsin = strength ? computeYongsin(palja, strength) : null; } catch (_) { yongsin = null; }
    const yongEl = yongsin && yongsin.eokbu ? yongsin.eokbu.element : "";
    const heeEl = yongsin && yongsin.hee ? yongsin.hee.element : "";
    const giEl = yongsin && yongsin.gi ? yongsin.gi.element : "";
    const johuEl = yongsin && yongsin.johu ? yongsin.johu.element : "";
    return { strength, yongsin, yongEl, heeEl, giEl, johuEl };
}

/* ---------- 5-1. 일진–원국 합·충·형·해 해석 문구 ----------
 *  interactions.details(from computeTodayFortune)를 받아
 *  - summary: 종합 탭에 보여 줄 한두 문장
 *  - advice : 💡 종합 조언 끝에 잇는 한 문장
 *  - areas  : 직장·연애·재물·건강 탭 본문에 덧붙일 영역별 한 문장
 *  을 만든다. 합은 육합이 바뀌는 오행의 십신 무리로 풀이하고, 충·형·해는 영역별 부호
 *  (INTERACTION_POINTS)와 같은 방향으로 쓴다. */
/* 한국어 조사 선택 — 마지막 글자에 받침이 있으면 withBatchim(은/이), 없으면 withoutBatchim(는/가) */
function josaSuffix(word, withBatchim, withoutBatchim) {
    const ch = word ? word.charCodeAt(word.length - 1) : 0;
    const has = ch >= 0xAC00 && ch <= 0xD7A3 && ((ch - 0xAC00) % 28) > 0;
    return has ? withBatchim : withoutBatchim;
}
function korJosa(word, withBatchim, withoutBatchim) {
    return word + josaSuffix(word, withBatchim, withoutBatchim);
}

function buildInteractionNotes(details, ctx) {
    const empty = { summary: "", advice: "", areas: { work: "", romance: "", wealth: "", health: "" } };
    if (!details || !details.length) return empty;
    const { dayStem, todayBranch, branchRel, todayBranchEl, yongEl, heeEl, giEl } = ctx;
    const typeOrder = ["yukhap", "chung", "hyeong", "hae"];
    const summaries = [];
    const advices = [];
    const areaParts = { work: [], romance: [], wealth: [], health: [] };

    typeOrder.forEach(type => {
        const ds = details.filter(d => d.type === type);
        if (!ds.length) return;
        const byPair = {};
        ds.forEach(d => { (byPair[d.pair] = byPair[d.pair] || []).push(d.pos); });
        const pairDescs = Object.keys(byPair).map(pair => {
            const positions = byPair[pair];
            const natal = pair[0] === todayBranch ? pair[1] : pair[0];
            return {
                pair, natal,
                posText: [...new Set(positions)].join("·"),
                cnt: positions.length > 1 ? ` ${positions.length}회` : "",
                count: positions.length
            };
        });
        const label = INTERACTION_LABEL[type];
        const left = pairDescs.map(p => `원국 ${p.posText} ${p.natal}`).join(", ");
        const right = pairDescs.map(p => `${p.pair}${label}${p.cnt}`).join("·");
        const headLeft = `일진 ${todayBranch} ↔ ${left}`;
        const head = `${headLeft} · ${right}`;
        const headOf = korJosa(`${headLeft}의 ${right}`, "이", "가");

        if (type === "yukhap") {
            const p0 = pairDescs[0];
            const el = YUKHAP_TO_EL[p0.pair] || "";
            const grp = relationGroupOfEl(dayStem, el);
            const flow = HAP_GROUP_FLOW[grp] || "두 기운이 서로 묶여 안정되는 흐름";
            const role = el && el === yongEl ? "용신" : el && el === heeEl ? "희신" : el && el === giEl ? "기신" : "";
            const lead = branchRel ? (branchRel === grp ? `${branchRel} 기운이 ` : `${branchRel}의 기운이 `) : "";
            const elTxt = el ? `${grp && branchRel !== grp ? `${grp} ` : ""}${el}(${ELEMENT_HAN[el]})${josaSuffix(el, "으로", "로")} ` : "";
            summaries.push(`${head}(${el ? `육합, ${ELEMENT_HAN[el]}` : "육합"}) — ${lead}${elTxt}묶여 ${flow}이 만들어집니다.${role && el ? ` 합으로 바뀐 ${korJosa(el, "은", "는")} ${role} 자리이기도 해요.` : ""}`);
            advices.push(`또한 ${headOf} ${flow}으로 이어집니다.`);
        } else if (type === "chung") {
            const natalList = pairDescs.map(p => `${p.natal}(${ELEMENTS_KR[p.natal]})`).join("·");
            summaries.push(`${head} — 일진 ${todayBranch}(${todayBranchEl})와 원국 ${natalList} 기운이 서로 부딪혀요. 일에는 변화·추진의 힘이 되지만 관계·건강에는 흔들림이 될 수 있어요.`);
            advices.push(`또한 ${headOf} 일의 추진력은 키우지만 관계와 건강은 한 박자 쉬어 가라는 신호를 보냅니다.`);
        } else if (type === "hyeong") {
            summaries.push(`${head} — 서로 다른 기운이 부딪히며 다듬어지는 자리라 마찰·소모가 생기기 쉬워요. 계약·약속은 말보다 문서로 남기고, 감정의 앙금은 오래 두지 마세요.`);
            advices.push(`또한 ${headOf} 마찰·소모를 만들기 쉬우니 말과 약속을 한 번 더 확인하는 편이 좋습니다.`);
        } else {
            summaries.push(`${head} — 은근히 어긋나기 쉬운 자리라 말과 약속을 한 번 더 확인하는 게 좋아요.`);
            advices.push(`또한 ${headOf} 은근한 어긋남을 만들기 쉬우니 말과 약속을 한 번 더 확인하세요.`);
        }

        const areaRef = pairDescs.map(p => `${p.pair}${label}${p.cnt}`).join("·");
        AREAS.forEach(area => {
            const t = INTERACTION_AREA_TEXT[type][area];
            if (t) areaParts[area].push(`${areaRef} — ${t}`);
        });
    });

    return {
        summary: summaries.join(" "),
        advice: advices.join(" "),
        areas: {
            work: areaParts.work.join(" "),
            romance: areaParts.romance.join(" "),
            wealth: areaParts.wealth.join(" "),
            health: areaParts.health.join(" ")
        }
    };
}

/* ---------- 6. 오늘의 운세 계산 ---------- */
export function computeTodayFortune({ palja, todayStem, todayBranch, now = new Date() }) {
    if (!palja || !palja.dS || !palja.dB) return null;
    const dayStem = palja.dS;
    const stemTenGod = exactTenGod(dayStem, todayStem) || "비견";
    const branchTenGod = exactTenGod(dayStem, todayBranch) || "비견";
    const tenGodLabel = stemTenGod === branchTenGod ? stemTenGod : `${stemTenGod}·${branchTenGod}`;

    const { strength, yongEl, heeEl, giEl, johuEl } = getYongsinInfo(palja);
    const pcts = (strength && strength.pcts) || { "목": 20, "화": 20, "토": 20, "금": 20, "수": 20 };
    const deficient = EL_ORDER.filter(e => pcts[e] <= DEFICIENT_PCT);
    const excess = EL_ORDER.filter(e => pcts[e] >= EXCESS_PCT);

    const todayStemEl = ELEMENTS_KR[todayStem];
    const todayBranchEl = ELEMENTS_KR[todayBranch];
    const stemFit = elementFitOf(todayStemEl, { yongEl, heeEl, giEl, johuEl });
    const branchFit = elementFitOf(todayBranchEl, { yongEl, heeEl, giEl, johuEl });
    const stemRel = relationGroup(dayStem, todayStem);
    const branchRel = relationGroup(dayStem, todayBranch);

    /* 과다 오행 유입 보정 (건강 전용 · 2-3-1) — 원국 30%↑ 오행이 오늘 천간·지지에 또 오는지 */
    const stemExcess = excess.includes(todayStemEl);
    const branchExcess = excess.includes(todayBranchEl);
    const excessCtx = { pcts, yongEl, heeEl, giEl, johuEl };
    const stemOverload = excessOverloadOf(todayStemEl, excessCtx);
    const branchOverload = excessOverloadOf(todayBranchEl, excessCtx);

    /* 일진 지지 ↔ 원국 네 지지의 합·충·형·해 */
    const rawCounts = { yukhap: 0, chung: 0, hyeong: 0, hae: 0 };
    const details = [];
    const natalBranches = [["년지", palja.yB], ["월지", palja.mB], ["일지", palja.dB], ["시지", palja.hB]];
    natalBranches.forEach(([pos, nb]) => {
        if (!nb || !todayBranch) return;
        let type = null;
        if (inPairs(YUKHAP_PAIRS, todayBranch, nb)) type = "yukhap";
        else if (inPairs(CHUNG_PAIRS, todayBranch, nb)) type = "chung";
        else if (inPairs(HYEONG_PAIRS, todayBranch, nb)) type = "hyeong";
        else if (inPairs(HAE_PAIRS, todayBranch, nb)) type = "hae";
        if (type) {
            rawCounts[type] += 1;
            details.push({ type, label: INTERACTION_LABEL[type], pair: canonicalPair(todayBranch, nb), pos });
        }
    });
    const capped = {};
    Object.keys(rawCounts).forEach(t => { capped[t] = Math.min(rawCounts[t], INTERACTION_MAX); });

    /* 시주(태어난 시각) 반영 */
    const hasHour = !!(palja.hS && palja.hB);
    const hourStemTenGod = hasHour ? (exactTenGod(dayStem, palja.hS) || "비견") : "";
    const hourBranchTenGod = hasHour ? (exactTenGod(dayStem, palja.hB) || "비견") : "";
    const hourStemGroup = hasHour ? relationGroup(dayStem, palja.hS) : "";
    const hourBranchGroup = hasHour ? relationGroup(dayStem, palja.hB) : "";

    /* 영역별 합산 */
    const breakdown = {};
    const scores = {};
    AREAS.forEach(area => {
        const stemBase = (TEN_GOD_BASE[stemTenGod] || TEN_GOD_BASE["비견"])[area];
        const branchBase = (TEN_GOD_BASE[branchTenGod] || TEN_GOD_BASE["비견"])[area];
        const mix = STEM_SHARE * stemBase + BRANCH_SHARE * branchBase;
        const stemC = (TEN_GOD_CENTER[stemTenGod] || TEN_GOD_CENTER["비견"])[area];
        const branchC = (TEN_GOD_CENTER[branchTenGod] || TEN_GOD_CENTER["비견"])[area];
        const mixCentered = STEM_SHARE * stemC + BRANCH_SHARE * branchC;
        const base = BASE_TARGET
            + BASE_COMMON_SCALE * (mix - BASE_AREA_MEAN[area])
            + BASE_DEVIATION_SCALE * mixCentered;

        /* 건강: 과다 오행이 다시 들어오면 그 오행의 용신·희신·조후 가점과 비겁·인성의 '회복 가점'을 0으로 막고
         * 과다 정도에 비례한 overload 감점을 더한다. 다른 영역은 기존 가감점 그대로다. */
        let stemFitPts = stemFit.weights ? stemFit.weights[area] : 0;
        let branchFitPts = branchFit.weights ? branchFit.weights[area] : 0;
        let stemRelPts = (AREA_RELATION_BONUS[stemRel] && AREA_RELATION_BONUS[stemRel][area]) || 0;
        let branchRelPts = (AREA_RELATION_BONUS[branchRel] && AREA_RELATION_BONUS[branchRel][area]) || 0;
        let overload = 0;
        if (area === "health") {
            overload = STEM_SHARE * stemOverload + BRANCH_SHARE * branchOverload;
            if (stemExcess) { if (stemFitPts > 0) stemFitPts = 0; if (stemRelPts > 0) stemRelPts = 0; }
            if (branchExcess) { if (branchFitPts > 0) branchFitPts = 0; if (branchRelPts > 0) branchRelPts = 0; }
        }

        const fit = STEM_SHARE * stemFitPts + BRANCH_SHARE * branchFitPts;

        const abundance =
            (deficient.includes(todayStemEl) ? STEM_SHARE * DEFICIENT_FIT[area] : 0)
            + (deficient.includes(todayBranchEl) ? BRANCH_SHARE * DEFICIENT_FIT[area] : 0)
            + (excess.includes(todayStemEl) ? STEM_SHARE * EXCESS_DRAIN[area] : 0)
            + (excess.includes(todayBranchEl) ? BRANCH_SHARE * EXCESS_DRAIN[area] : 0);

        const interaction = Object.keys(capped).reduce((s, t) => s + capped[t] * INTERACTION_POINTS[t][area], 0);

        const relation = STEM_SHARE * stemRelPts + BRANCH_SHARE * branchRelPts;

        const hour = hasHour
            ? HOUR_STEM_SHARE * (HOUR_GROUP_POINTS[hourStemGroup] ? HOUR_GROUP_POINTS[hourStemGroup][area] : 0)
              + HOUR_BRANCH_SHARE * (HOUR_GROUP_POINTS[hourBranchGroup] ? HOUR_GROUP_POINTS[hourBranchGroup][area] : 0)
            : 0;

        const raw = base + fit + abundance + overload + interaction + relation + hour;
        const expanded = BASE_TARGET + DISPERSION_SCALE * (raw - BASE_TARGET);
        scores[area] = clampScore(expanded);
        breakdown[area] = {
            base: Math.round(base * 100) / 100, fit: Math.round(fit * 100) / 100,
            abundance: Math.round(abundance * 100) / 100, overload: Math.round(overload * 100) / 100,
            interaction: Math.round(interaction * 100) / 100,
            relation: Math.round(relation * 100) / 100, hour: Math.round(hour * 100) / 100,
            raw: Math.round(raw * 100) / 100, expanded: Math.round(expanded * 100) / 100, score: scores[area]
        };
    });
    scores.overall = clampScore((scores.work + scores.romance + scores.wealth + scores.health) / 4);

    /* 코디 — 용신 우선, 기신 색 회피 (pickSupplementEl 한 규칙).
     * 원국에 이미 과다(≥30%)한 오행은 용신·희신이라도 색으로 더하지 않는다(건강 과다 주의와 같은 결). */
    const outfitEl = pickSupplementEl({ yongEl, heeEl, giEl, pcts });
    const accentEl = (heeEl && heeEl !== outfitEl && heeEl !== giEl && !excess.includes(heeEl)) ? heeEl : "";
    const outfitEntry = OUTFIT_BY_ELEMENT[outfitEl];
    const outfitRole = outfitEl === yongEl ? "용신" : outfitEl === heeEl ? "희신" : "보충 오행";
    const yongExcess = !!yongEl && excess.includes(yongEl) && outfitEl !== yongEl;
    const outfitReason = `${outfitRole} ${ELEMENT_HAN[outfitEl]}(${outfitEl}) 기운을 보태는 색으로 골랐어요`
        + (yongExcess ? ` · 용신 ${ELEMENT_HAN[yongEl]}(${yongEl})는 원국에 ${pcts[yongEl]}%로 넘쳐 색으로 더하지 않았어요` : "")
        + (accentEl ? ` · 포인트는 희신 ${ELEMENT_HAN[accentEl]}(${accentEl})` : "")
        + (giEl ? ` · 기신 ${ELEMENT_HAN[giEl]}(${giEl}) 색은 피했어요` : "") + ".";
    const outfit = {
        element: outfitEl,
        color: outfitEntry.color,
        style: outfitEntry.style,
        accentElement: accentEl,
        reason: outfitReason,
        advice: {
            work: outfitEntry.work, romance: outfitEntry.romance,
            wealth: outfitEntry.wealth, health: outfitEntry.health
        }
    };

    const moon = getTransitMoonSign(now);

    /* 근거 한 줄 */
    const detailGroups = {};
    details.forEach(d => {
        const key = `${d.pair}${d.label}`;
        detailGroups[key] = (detailGroups[key] || 0) + 1;
    });
    const detailText = Object.keys(detailGroups).map(k => `${k} ${detailGroups[k]}회`).join("·");
    const natalBits = [];
    if (excess.length) natalBits.push(`${excess.join("·")} 과다`);
    if (deficient.length) natalBits.push(`${deficient.join("·")} 부족`);
    const basisParts = [
        `천간 ${todayStem}(${stemTenGod})·지지 ${todayBranch}(${branchTenGod})`,
        yongEl ? `용신 ${ELEMENT_HAN[yongEl]}·희신 ${ELEMENT_HAN[heeEl] || "-"}·기신 ${ELEMENT_HAN[giEl] || "-"}` : null,
        natalBits.length ? `원국 ${natalBits.join(", ")}` : "원국 오행 고른 편",
        detailText ? `일진–원국 ${detailText}` : "일진–원국 합충 없음",
        hasHour ? `시주 ${palja.hS}${palja.hB}(${hourStemTenGod}·${hourBranchTenGod})` : null,
        `달 ${moon.sign} ${moon.deg.toFixed(1)}°`
    ].filter(Boolean);
    const basisLine = "근거: " + basisParts.join(" · ");

    /* 일진–원국 합·충·형·해 해석 문구 (본문·종합 조언용) */
    const interactionNotes = buildInteractionNotes(details, {
        dayStem, todayBranch, branchRel,
        todayBranchEl, yongEl, heeEl, giEl
    });

    /* 개운법 뒤 문장 (지지 십신이 60%라 대표로 쓴다) */
    const remedyNote = `오늘은 천간 ${todayStem}(${stemTenGod})·지지 ${todayBranch}(${branchTenGod})의 기운이 함께해 `
        + (REMEDY_NOTES[branchTenGod] || REMEDY_NOTES["비견"]);

    /* 과다 오행 유입 주의 — 건강 탭 경고 한 단락 (없으면 null) */
    const healthWarning = buildHealthExcessWarning({
        pcts, excess, stemEl: todayStemEl, branchEl: todayBranchEl,
        stemChar: todayStem, branchChar: todayBranch,
        yongEl, heeEl, giEl, johuEl
    });

    return {
        todayStem, todayBranch, todayPillar: `${todayStem}${todayBranch}`,
        stemTenGod, branchTenGod, tenGodLabel,
        moon,
        strength: strength ? { label: strength.label, ratioPct: strength.ratioPct, pcts } : null,
        yongsin: { yongEl, heeEl, giEl, johuEl },
        natal: { pcts, deficient, excess },
        interactions: { counts: rawCounts, capped, details },
        interactionNotes,
        hour: { hasHour, pillar: hasHour ? `${palja.hS}${palja.hB}` : "", stemTenGod: hourStemTenGod, branchTenGod: hourBranchTenGod, stemGroup: hourStemGroup, branchGroup: hourBranchGroup },
        scores, breakdown, healthWarning,
        outfit, basisLine, remedyNote
    };
}
