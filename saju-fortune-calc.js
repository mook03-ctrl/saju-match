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

import { computeStrength, computeYongsin, diShiOf, HIDDEN_STEMS } from "./manseryeok/manseryeok-calc.js?v=5";
import { CHEONEUL_MAP, TAEJUK_MAP, MUNCHANG_MAP, HAKDANG_MAP, DOHWA_BY_SAMHAP } from "./saju-noble-data.js?v=7";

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

/* 2-4-2) 천간 합·충(합거) — 2026-12-28 추가
 *  상호작용이 지지↔지지뿐이던 것을 천간↔천간까지 넓힌다(丁壬합·丁癸충 등).
 *  기저율이 43%로 높아(진단 보고서) 점수보다 설명을 우선하고, 점수 가중은
 *  '일간에 걸린 합·충'에만 아주 작게(합·충 각각 최대 1회, raw ±0.5 이내 → 최종 ±1점 안팎) 준다. */
const STEM_HAP_PAIRS = [["甲", "己", "토"], ["乙", "庚", "금"], ["丙", "辛", "수"], ["丁", "壬", "목"], ["戊", "癸", "화"]];
const STEM_CHUNG_PAIRS = [["甲", "庚"], ["乙", "辛"], ["丙", "壬"], ["丁", "癸"]];
function stemHapOf(a, b) {
    for (const [x, y, el] of STEM_HAP_PAIRS) if ((x === a && y === b) || (x === b && y === a)) return { pair: x + y, el };
    return null;
}
function stemChungOf(a, b) {
    for (const [x, y] of STEM_CHUNG_PAIRS) if ((x === a && y === b) || (x === b && y === a)) return { pair: x + y };
    return null;
}
const STEM_INTERACTION_POINTS = {
    hap: { work: +0.2, romance: +0.5, wealth: +0.1, health: 0 },
    chung: { work: -0.2, romance: -0.4, wealth: -0.2, health: -0.3 }
};
const STEM_INTERACTION_MAX = 1;

/* 2-4-3) 지지 합국(방합·삼합) 완성 — 원국 지지 + 활성 운(대운·세운·월운·일진) 지지를 합쳐 3글자 완성 감지.
 *  원국에 이미 완성된 합국은 오늘의 신호가 아니므로 제외한다. */
const BANGHAP_GROUPS_F = [
    { kind: "방합", name: "寅卯辰", branches: ["寅", "卯", "辰"], el: "목" },
    { kind: "방합", name: "巳午未", branches: ["巳", "午", "未"], el: "화" },
    { kind: "방합", name: "申酉戌", branches: ["申", "酉", "戌"], el: "금" },
    { kind: "방합", name: "亥子丑", branches: ["亥", "子", "丑"], el: "수" }
];
const SAMHAP_GROUPS_F = [
    { kind: "삼합", name: "寅午戌", branches: ["寅", "午", "戌"], el: "화" },
    { kind: "삼합", name: "申子辰", branches: ["申", "子", "辰"], el: "수" },
    { kind: "삼합", name: "巳酉丑", branches: ["巳", "酉", "丑"], el: "금" },
    { kind: "삼합", name: "亥卯未", branches: ["亥", "卯", "未"], el: "목" }
];
const COMPLETION_POINTS = {
    yong: { work: +0.8, romance: +0.4, wealth: +1.0, health: 0 },
    hee: { work: +0.5, romance: +0.3, wealth: +0.7, health: 0 },
    johu: { work: +0.3, romance: +0.2, wealth: +0.3, health: 0 },
    gi: { work: -0.8, romance: -0.8, wealth: -0.8, health: 0 },
    neutral: { work: 0, romance: 0, wealth: 0, health: 0 }
};

/* 2-4-4) 다층 운 결합 — 층 가중치·상한 (일진 = 1.0 기준의 보수적 가중)
 *  운↔운 상호작용(대운↔세운·세운↔월운·월운↔일진)과 층↔원국 지지를 한 종류당 최대 1회분 이내로 묶는다. */
const LAYER_LABEL = { daeun: "대운", seun: "세운", wolun: "월운" };
const LAYER_NATAL_WEIGHT = { daeun: 0.2, seun: 0.3, wolun: 0.3 };
const LAYER_BETWEEN_WEIGHT = 0.4;
const LAYER_INTERACTION_MAX = 1;
/* 건강 다층 과다 누적 — 49a3e6f 단일 기둥 보정은 유지하고, 활성 운의 과다 오행·겹침·합국 완성만 보수적으로 더한다. */
const HEALTH_LAYER_WEIGHT = { daeun: 0.25, seun: 0.4, wolun: 0.35 };
const HEALTH_MULTI_CAP = 6;          // raw 상한 → 최종 약 −11점
const HEALTH_EXCESS_OVERLAP = 1.5;   // 같은 과다 오행이 활성 기둥 2개 이상에 겹칠 때
const HEALTH_EXCESS_COMPLETION = 3;  // 과다 오행 합국(방합·삼합) 완성
const HEALTH_COMPLETION_CAP = 4;

/* 2-4-5) 역할 분리 — 타이밍 신호 vs 배경·결 설명
 *  타이밍(기저율 낮고 사건 성격 뚜렷): 관성 출현·합/충, 도화살 진입, 지장간 개고 — 배지 + 아주 제한적 보조 가중
 *  배경 설명(점수 0): 귀인(천을·태극·문창·학당), 투간(운 천간이 원국 지장간에 숨은 글자), 12운성 */
const TIMING_POINTS = {
    관성: { work: +0.15, romance: +0.1, wealth: 0, health: -0.1 },
    관성합: { work: 0, romance: +0.25, wealth: 0, health: 0 },
    관성충: { work: -0.1, romance: -0.15, wealth: 0, health: -0.1 },
    도화: { work: 0, romance: +0.3, wealth: 0, health: 0 },
    개고: { work: 0, romance: +0.05, wealth: +0.1, health: 0 }
};
const TIMING_ADJ_CAP = 0.6;
const FOUR_STORE_BRANCHES = ["辰", "戌", "丑", "未"];
const STEM_AREA_TEXT = {
    hap: {
        work: (t) => `천간 ${t} — 일은 사람·문서와 묶여 정리되는 결`,
        romance: (t) => `천간 ${t} — 인연·관계로 묶이는 끌림`,
        wealth: (t) => `천간 ${t} — 계약·거래가 묶이는 결`,
        health: (t) => `천간 ${t} — 기운이 한쪽으로 쏠리지 않게 한 박자 쉬어 가세요`
    },
    chung: {
        work: (t) => `천간 ${t} — 일의 우선순위가 흔들리기 쉬움`,
        romance: (t) => `천간 ${t} — 말과 감정이 엇갈리기 쉬움`,
        wealth: (t) => `천간 ${t} — 지출·계약을 한 번 더 확인`,
        health: (t) => `천간 ${t} — 예민해지기 쉬우니 무리하지 마세요`
    }
};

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

function branchRelOf(a, b) {
    if (!a || !b) return null;
    if (inPairs(YUKHAP_PAIRS, a, b)) return "yukhap";
    if (inPairs(CHUNG_PAIRS, a, b)) return "chung";
    if (inPairs(HYEONG_PAIRS, a, b)) return "hyeong";
    if (inPairs(HAE_PAIRS, a, b)) return "hae";
    return null;
}
function round2(x) { return Math.round(x * 100) / 100; }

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

/* 과다 오행이 오늘 들어올 때 건강 탭에 붙이는 경고 문단. 없으면 null.
 *  layerParts·completions(선택)는 다층 운으로 과다 오행이 겹치거나 방합·삼합이 완성될 때 넘긴다.
 *  둘 다 비어 있으면 기존(49a3e6f) 문장과 100% 같다. */
export function buildHealthExcessWarning({ pcts, excess, stemEl, branchEl, stemChar, branchChar, yongEl, heeEl, giEl, johuEl, layerParts = [], completions = [] }) {
    if (!excess || !excess.length || !pcts) return null;
    const items = [];
    EL_ORDER.filter(e => excess.includes(e)).forEach(el => {
        const parts = [];
        if (stemEl === el) parts.push(stemChar);
        if (branchEl === el) parts.push(branchChar);
        const lp = (layerParts || []).filter(p => p.el === el);
        const comp = (completions || []).filter(c => c.el === el);
        if (!parts.length && !lp.length && !comp.length) return;
        const layerGroups = [];
        lp.forEach(p => {
            let g = layerGroups.find(x => x.label === p.label);
            if (!g) { g = { label: p.label, chars: [] }; layerGroups.push(g); }
            if (!g.chars.includes(p.char)) g.chars.push(p.char);
        });
        const pct = pcts[el] || 0;
        const role = (yongEl && el === yongEl) ? "yong"
            : (heeEl && el === heeEl) ? "hee"
            : (giEl && el === giEl) ? "gi"
            : (johuEl && el === johuEl) ? "johu"
            : "neutral";
        items.push({ el, han: ELEMENT_HAN[el], pct, role, parts, layerGroups, completions: comp, weight: EXCESS_OVERLOAD_WEIGHT[role] || 0 });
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

    const hasLayerReason = (layerParts && layerParts.length) || (completions && completions.length);
    let text;
    if (!hasLayerReason) {
        text = `원국에 이미 ${natalList}로 넘치는데, 오늘 ${todayList}${josaSuffix(items[items.length - 1].el, "이", "가")} 또 들어와요. ${roleLine} ${symptomLine} 오늘은 ${careLine}.`;
    } else {
        const clauses = items.map(i => {
            const todayBit = i.parts.length ? `오늘 ${i.parts.join("·")}의 ${i.han}` : "";
            const layerBits = i.layerGroups.map(g => `${g.label} ${g.chars.join("·")}의 ${i.han}`);
            const compBits = i.completions.map(c => `${c.name} ${c.kind === "방합" ? "방합" : "삼합"}`);
            const lead = [todayBit, ...layerBits].filter(Boolean);
            if (compBits.length) {
                const compTxt = compBits.join("·");
                if (lead.length) return `${lead.join(" + ")}에 ${compTxt}까지 겹쳐 ${i.han}${josaSuffix(i.el, "이", "가")} 한데 모여요`;
                return `${compTxt}${josaSuffix(compTxt, "으로", "로")} ${i.han}${josaSuffix(i.el, "이", "가")} 한데 모여요`;
            }
            if (lead.length >= 2) return `${lead[0]}에 ${lead.slice(1).join("·")}가 더해져요`;
            if (lead.length === 1) return `${lead[0]}가 더해져요`;
            return "";
        }).filter(Boolean);
        text = `원국에 이미 ${natalList}로 넘치는데, ${clauses.join(". ")}. ${roleLine} ${symptomLine} 오늘은 ${careLine}.`;
    }
    return {
        level: "high",
        title: `⚠️ ${names} 과다 주의`,
        elements: items.map(i => ({ el: i.el, han: i.han, pct: i.pct, role: i.role, parts: i.parts,
            layerParts: i.layerGroups.map(g => ({ label: g.label, chars: g.chars })),
            completions: i.completions.map(c => ({ name: c.name, kind: c.kind })) })),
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

function buildInteractionNotes(details, ctx, stemDetails = []) {
    const empty = { summary: "", advice: "", areas: { work: "", romance: "", wealth: "", health: "" } };
    const stems = Array.isArray(stemDetails) ? stemDetails : [];
    if ((!details || !details.length) && !stems.length) return empty;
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

    /* 천간 합·충 설명 — 설명 우선(예: 丁壬합·丁癸충). 점수는 일간에 걸린 경우만 호출부에서 아주 작게 반영.
     *  종합 문장은 일간에 걸린 것을 우선으로 최대 3묶음, 영역 탭은 최대 2종류만 넣어 과잉 노출을 막는다. */
    if (stems.length) {
        const stemGroups = {};
        stems.forEach(s => {
            const key = s.scope === "natal"
                ? `${s.type}|${s.pair}|natal|${s.transitLabel}|${s.transitStem}|${s.natalStem}`
                : `${s.type}|${s.pair}|orbit|${s.leftLabel}|${s.leftStem}|${s.rightLabel}|${s.rightStem}`;
            (stemGroups[key] = stemGroups[key] || []).push(s);
        });
        const stemGroupList = Object.keys(stemGroups).map(k => stemGroups[k]).sort((a, b) => {
            const ad = a.some(x => x.onDayStem) ? 0 : 1, bd = b.some(x => x.onDayStem) ? 0 : 1;
            if (ad !== bd) return ad - bd;
            return a[0].type === "hap" ? -1 : 1;
        });
        const MAX_STEM_NOTE_GROUPS = 3;
        stemGroupList.slice(0, MAX_STEM_NOTE_GROUPS).forEach(list => {
            const s0 = list[0];
            const tag = s0.type === "hap" ? `${s0.pair}합${s0.hapEl ? `(${ELEMENT_HAN[s0.hapEl]})` : ""}` : `${s0.pair}충`;
            if (s0.scope === "natal") {
                const positions = [...new Set(list.map(x => x.natalPos))].join("·");
                const head = `천간 ${s0.transitLabel} ${s0.transitStem} ↔ 원국 ${positions} ${s0.natalStem}의 ${tag}`;
                if (s0.type === "hap") {
                    summaries.push(`${head} — 천간이 합으로 묶여 사람·관계·일의 우선순위가 한쪽으로 끌리는 결이에요.${s0.onDayStem ? " 일간에 걸린 합이라 인연·계약 쪽 끌림이 특히 또렷해요." : ""}`);
                    advices.push(`또한 ${head}으로 사람·관계 쪽 결이 묶입니다.`);
                } else {
                    summaries.push(`${head} — 천간이 서로 부딪혀 생각과 말이 엇갈리기 쉬운 자리예요.${s0.onDayStem ? " 일간에 걸린 충이라 결정을 한 박자 쉬어 가세요." : ""}`);
                    advices.push(`또한 ${head}으로 생각과 말이 엇갈리기 쉬우니 한 박자 쉬어 가세요.`);
                }
            } else {
                const head = `천간 ${s0.leftLabel} ${s0.leftStem} ↔ ${s0.rightLabel} ${s0.rightStem}의 ${tag}`;
                summaries.push(`${head} — 운끼리 천간이 ${s0.type === "hap" ? "합으로 묶여 그달의 흐름이 묶이는 결" : "부딪혀 흔들리기 쉬운 자리"}이에요.`);
                advices.push(`또한 ${head}도 함께 봐 주세요.`);
            }
        });
        const areaTags = [...new Set(stemGroupList.slice(0, 2).map(list => {
            const s0 = list[0];
            return s0.type === "hap" ? `${s0.pair}합` : `${s0.pair}충`;
        }))];
        AREAS.forEach(area => {
            areaTags.forEach(tag => {
                const fn = STEM_AREA_TEXT[tag.endsWith("합") ? "hap" : "chung"][area];
                if (fn) areaParts[area].push(fn(tag));
            });
        });
    }

    return {
        summary: summaries.join(" "),
        advice: advices.join(" "),
        areas: {
            work: [...new Set(areaParts.work)].join(" "),
            romance: [...new Set(areaParts.romance)].join(" "),
            wealth: [...new Set(areaParts.wealth)].join(" "),
            health: [...new Set(areaParts.health)].join(" ")
        }
    };
}

/* ---------- 6. 오늘의 운세 계산 ----------
 *  layers(선택): { daeun, seun, wolun } — 각각 { stem, branch } 또는 null.
 *  생략하면 기존과 똑같이 일진 단일 기둥만으로 계산한다(하위 호환). */
export function computeTodayFortune({ palja, todayStem, todayBranch, now = new Date(), layers = null }) {
    if (!palja || !palja.dS || !palja.dB) return null;
    const dayStem = palja.dS;

    /* 다층 운 — 대운·세운·월운(있을 때만). 없으면 빈 배열 → 단일 기둥 동작. */
    const activeLayers = [];
    if (layers && typeof layers === "object") {
        [["daeun", layers.daeun || layers.daYun], ["seun", layers.seun || layers.seYun], ["wolun", layers.wolun || layers.wolYun]].forEach(([key, L]) => {
            if (L && L.stem && L.branch && ELEMENTS_KR[L.stem] && ELEMENTS_KR[L.branch]) {
                activeLayers.push({ key, label: LAYER_LABEL[key], stem: L.stem, branch: L.branch, pillar: `${L.stem}${L.branch}` });
            }
        });
    }
    const hasLayers = activeLayers.length > 0;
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

    /* ---------- 6-1. 다층 운 결합(선택 layers) ---------- */
    const natalBranchesList = natalBranches.filter(([, b]) => b);
    const natalStemsList = [["년간", palja.yS], ["월간", palja.mS], ["일간", palja.dS], ["시간", palja.hS]].filter(([, s]) => s);

    /* ① 천간 합·충 — 일진·활성 운 천간 ↔ 원국 천간, 그리고 운↔운 천간 */
    const stemDetails = [];
    const transitStems = [{ key: "today", label: "일진", stem: todayStem }, ...activeLayers];
    transitStems.forEach(T => {
        natalStemsList.forEach(([pos, ns]) => {
            const hap = stemHapOf(T.stem, ns);
            const chung = hap ? null : stemChungOf(T.stem, ns);
            if (hap) stemDetails.push({ type: "hap", pair: hap.pair, hapEl: hap.el, scope: "natal", transitKey: T.key, transitLabel: T.label, transitStem: T.stem, natalPos: pos, natalStem: ns, onDayStem: pos === "일간" });
            else if (chung) stemDetails.push({ type: "chung", pair: chung.pair, hapEl: "", scope: "natal", transitKey: T.key, transitLabel: T.label, transitStem: T.stem, natalPos: pos, natalStem: ns, onDayStem: pos === "일간" });
        });
    });
    if (hasLayers) {
        const orbitStems = [...activeLayers, { key: "today", label: "일진", stem: todayStem }];
        for (let i = 0; i < orbitStems.length - 1; i++) {
            const a = orbitStems[i], b = orbitStems[i + 1];
            const hap = stemHapOf(a.stem, b.stem);
            const chung = hap ? null : stemChungOf(a.stem, b.stem);
            if (hap) stemDetails.push({ type: "hap", pair: hap.pair, hapEl: hap.el, scope: "orbit", leftKey: a.key, leftLabel: a.label, leftStem: a.stem, rightKey: b.key, rightLabel: b.label, rightStem: b.stem });
            else if (chung) stemDetails.push({ type: "chung", pair: chung.pair, hapEl: "", scope: "orbit", leftKey: a.key, leftLabel: a.label, leftStem: a.stem, rightKey: b.key, rightLabel: b.label, rightStem: b.stem });
        }
    }

    /* ② 층↔원국 지지, ③ 운↔운 지지(대운↔세운·세운↔월운·월운↔일진) — 활성 층을 순서대로 이은 인접 쌍 */
    const layerNatalDetails = [];
    const layerBetweenDetails = [];
    const layerWeightByType = { yukhap: 0, chung: 0, hyeong: 0, hae: 0 };
    if (hasLayers) {
        activeLayers.forEach(L => {
            natalBranchesList.forEach(([pos, nb]) => {
                const type = branchRelOf(L.branch, nb);
                if (!type) return;
                layerNatalDetails.push({ layerKey: L.key, layerLabel: L.label, layerBranch: L.branch, natalPos: pos, natalBranch: nb, type, label: INTERACTION_LABEL[type], pair: canonicalPair(L.branch, nb) });
                layerWeightByType[type] += (LAYER_NATAL_WEIGHT[L.key] || 0.25);
            });
        });
        const orbitBranches = [...activeLayers, { key: "today", label: "일진", branch: todayBranch }];
        for (let i = 0; i < orbitBranches.length - 1; i++) {
            const a = orbitBranches[i], b = orbitBranches[i + 1];
            const type = branchRelOf(a.branch, b.branch);
            if (!type) continue;
            layerBetweenDetails.push({ leftKey: a.key, leftLabel: a.label, leftBranch: a.branch, rightKey: b.key, rightLabel: b.label, rightBranch: b.branch, type, label: INTERACTION_LABEL[type], pair: canonicalPair(a.branch, b.branch) });
            layerWeightByType[type] += LAYER_BETWEEN_WEIGHT;
        }
    }
    const cappedLayerWeights = {};
    Object.keys(layerWeightByType).forEach(t => { cappedLayerWeights[t] = Math.min(LAYER_INTERACTION_MAX, round2(layerWeightByType[t])); });

    /* ④ 방합·삼합 3글자 완성 — 원국 지지 + 활성 운(대운·세운·월운·일진) 지지 */
    const allBranchSources = [
        ...natalBranchesList.map(([pos, b]) => ({ source: "natal", label: pos, branch: b })),
        ...activeLayers.map(L => ({ source: L.key, label: L.label, branch: L.branch })),
        { source: "today", label: "일진", branch: todayBranch }
    ];
    const groupComplete = (g, sources) => g.branches.every(br => sources.some(s => s.branch === br));
    const natalOnlySources = natalBranchesList.map(([, b]) => ({ branch: b }));
    const completions = [];
    [...BANGHAP_GROUPS_F, ...SAMHAP_GROUPS_F].forEach(g => {
        if (groupComplete(g, natalOnlySources)) return;
        if (!groupComplete(g, allBranchSources)) return;
        const contributors = g.branches.map(br => allBranchSources.find(s => s.branch === br));
        completions.push({
            kind: g.kind, name: g.name, el: g.el, han: ELEMENT_HAN[g.el], branches: g.branches.slice(),
            contributors: contributors.map(c => ({ source: c.source, label: c.label, branch: c.branch }))
        });
    });

    /* ⑤ 건강 다층 과다 누적 — 49a3e6f 단일 기둥 보정은 그대로 두고, 층·겹침·합국 완성만 보수적으로 더한다. */
    const excessLayerParts = [];
    let layerHealthMagnitude = 0;
    if (hasLayers) {
        activeLayers.forEach(L => {
            const sEl = ELEMENTS_KR[L.stem], bEl = ELEMENTS_KR[L.branch];
            const pOver = 0.4 * excessOverloadOf(sEl, excessCtx) + 0.6 * excessOverloadOf(bEl, excessCtx);
            if (pOver < 0) layerHealthMagnitude += -(HEALTH_LAYER_WEIGHT[L.key] || 0.25) * pOver;
            if (excess.includes(sEl)) excessLayerParts.push({ label: L.label, char: L.stem, el: sEl });
            if (excess.includes(bEl)) excessLayerParts.push({ label: L.label, char: L.branch, el: bEl });
        });
        /* 같은 과다 오행이 일진 포함 2개 이상 활성 기둥에 겹칠 때 */
        const pillarEls = [{ label: "일진", els: [todayStemEl, todayBranchEl] }, ...activeLayers.map(L => ({ label: L.label, els: [ELEMENTS_KR[L.stem], ELEMENTS_KR[L.branch]] }))];
        EL_ORDER.forEach(el => {
            if (!excess.includes(el)) return;
            if (pillarEls.filter(p => p.els.includes(el)).length >= 2) layerHealthMagnitude += HEALTH_EXCESS_OVERLAP;
        });
    }
    const excessCompletions = completions.filter(c => excess.includes(c.el));
    layerHealthMagnitude += Math.min(HEALTH_COMPLETION_CAP, HEALTH_EXCESS_COMPLETION * excessCompletions.length);
    const layerHealthOverload = -Math.min(HEALTH_MULTI_CAP, layerHealthMagnitude);

    /* ⑥ 타이밍 신호(관성·도화·개고) — 배지 + 아주 제한적 보조 가중 / ⑦ 배경·결 설명(귀인·투간·12운성) — 점수 0 */
    const transitPillars = [{ key: "today", label: "일진", stem: todayStem, branch: todayBranch, pillar: `${todayStem}${todayBranch}` }, ...activeLayers];
    const timingItems = [];
    const addTiming = (item) => {
        const k = item.dedupeKey || `${item.type}|${item.short}`;
        if (timingItems.some(x => (x.dedupeKey || `${x.type}|${x.short}`) === k)) return;
        timingItems.push({ ...item, dedupeKey: k });
    };
    const dohwaSet = new Set();
    [palja.yB, palja.dB].forEach(b => { const d = DOHWA_BY_SAMHAP[b]; if (d) dohwaSet.add(d); });
    transitPillars.forEach(T => {
        const sGod = exactTenGod(dayStem, T.stem);
        const bGod = exactTenGod(dayStem, T.branch);
        const sGroup = relationGroup(dayStem, T.stem);
        const bGroup = relationGroup(dayStem, T.branch);
        if (sGroup === "관성") {
            const hapS = stemHapOf(T.stem, dayStem);
            const chungS = hapS ? null : stemChungOf(T.stem, dayStem);
            if (hapS) {
                addTiming({ type: "관성", kind: "관성합", short: `관성 ${T.label} ${T.stem}(${sGod})·${hapS.pair}합`, text: `관성(${sGod}) ${T.label} ${T.stem}이 일간 ${dayStem}과 ${hapS.pair}합 — 인연·책임이 들어오는 신호` });
            } else if (chungS) {
                addTiming({ type: "관성", kind: "관성충", short: `관성 ${T.label} ${T.stem}(${sGod})·${chungS.pair}충`, text: `관성(${sGod}) ${T.label} ${T.stem}이 일간 ${dayStem}과 ${chungS.pair}충 — 책임·관계의 압박이 흔들리는 신호` });
            } else {
                addTiming({ type: "관성", kind: "관성", short: `관성 ${T.label} ${T.stem}(${sGod})`, text: `관성(${sGod}) ${T.label} ${T.stem} 출현` });
            }
        }
        if (bGroup === "관성") addTiming({ type: "관성", kind: "관성", short: `관성 ${T.label} ${T.branch}(${bGod})`, text: `관성(${bGod}) ${T.label} 지지 ${T.branch} 출현` });
        if (dohwaSet.has(T.branch)) {
            addTiming({ type: "도화", kind: "도화", dedupeKey: `도화|${T.branch}`, short: `도화살 ${T.branch}(${T.label})`, text: `도화살 ${T.branch} — ${T.label} ${T.pillar}에 도화 기운이 들어와 사람·관계 쪽 시선이 쏠리기 쉬워요` });
        }
    });
    /* 지장간 개고 — 辰戌丑未 충·형으로 숨은 글자 열림 (일진↔원국·층↔원국·운↔운) */
    const openedStores = [];
    const considerOpening = (pairStr, type, label, trigger) => {
        if (type !== "chung" && type !== "hyeong") return;
        const chars = [pairStr[0], pairStr[1]].filter((c, i, arr) => FOUR_STORE_BRANCHES.includes(c) && arr.indexOf(c) === i);
        if (!chars.length) return;
        const key = `${pairStr}|${type}`;
        if (openedStores.some(x => x.key === key)) return;
        openedStores.push({ key, pair: pairStr, label, trigger, opened: chars.map(b => ({ branch: b, chars: (HIDDEN_STEMS[b] || []).slice() })) });
    };
    details.forEach(d => considerOpening(d.pair, d.type, d.label, `일진 ↔ 원국 ${d.pos}`));
    layerNatalDetails.forEach(d => considerOpening(d.pair, d.type, d.label, `${d.layerLabel} ↔ 원국 ${d.natalPos}`));
    layerBetweenDetails.forEach(d => considerOpening(d.pair, d.type, d.label, `${d.leftLabel} ↔ ${d.rightLabel}`));
    openedStores.slice(0, 2).forEach(o => {
        const opens = o.opened.map(x => `${x.branch} 속 ${x.chars.join("·")}`);
        addTiming({ type: "개고", kind: "개고", short: `지장간 개고 ${o.pair}${o.label}(${o.opened.map(x => x.branch).join("·")})`, text: `지장간 개고 — ${o.trigger}의 ${o.pair}${o.label}으로 숨은 글자(${opens.join(", ")})가 열려요` });
    });
    /* 역할 순서: 관성 → 도화 → 개고 */
    const timingOrder = { "관성": 0, "도화": 1, "개고": 2 };
    timingItems.sort((a, b) => (timingOrder[a.type] - timingOrder[b.type]));

    /* 배경·결 설명(점수 0) — 투간·귀인·12운성 */
    const backgroundItems = [];
    const tugan = [];
    transitPillars.forEach(T => {
        const hitPos = natalBranchesList.filter(([, nb]) => (HIDDEN_STEMS[nb] || []).includes(T.stem)).map(([pos]) => pos);
        if (hitPos.length) tugan.push({ label: T.label, stem: T.stem, positions: hitPos });
    });
    if (tugan.length) {
        backgroundItems.push({ type: "투간", short: `투간 ${tugan.map(t => `${t.label} ${t.stem}`).join(" · ")}`, text: `투간 — 운 천간이 원국 지지의 지장간에 숨은 글자로 드러나고 있어요 (${tugan.map(t => `${t.label} ${t.stem} → ${t.positions.join("·")} 속`).join(", ")})` });
    }
    const guiinDefs = [
        { name: "천을귀인", short: "천을", map: CHEONEUL_MAP },
        { name: "태극귀인", short: "태극", map: TAEJUK_MAP },
        { name: "문창귀인", short: "문창", map: MUNCHANG_MAP },
        { name: "학당귀인", short: "학당", map: HAKDANG_MAP }
    ];
    const guiinHits = [];
    guiinDefs.forEach(def => {
        const targets = def.map[dayStem] || [];
        const hits = transitPillars.filter(T => targets.includes(T.branch)).map(T => T.label);
        if (hits.length) guiinHits.push({ name: def.short, hits: [...new Set(hits)] });
    });
    if (guiinHits.length) {
        /* 같은 자리(예: 대운 酉)에서 여러 귀인이 겹치면 묶어 짧게 */
        const byHit = {};
        guiinHits.forEach(g => { const k = g.hits.join("·"); (byHit[k] = byHit[k] || []).push(g.name); });
        const giinShort = `귀인 ${Object.keys(byHit).map(k => `${byHit[k].join("·")}(${k})`).join(" · ")}`;
        backgroundItems.push({ type: "귀인", short: giinShort, text: "귀인 — 운 지지에 일간 기준 천을·태극·문창·학당의 자리가 들어와요" });
    }
    const diShiBits = transitPillars.map(T => ({ label: T.label, stage: diShiOf(dayStem, T.branch) })).filter(x => x.stage).map(x => `${x.label} ${x.stage}`);
    if (diShiBits.length) {
        backgroundItems.push({ type: "12운성", short: `12운성 ${diShiBits.join(" · ")}`, text: "12운성 — 운 지지가 일간의 12운성에서 어느 자리에 닿는지" });
    }

    /* 층 상호작용·합국·천간합충·타이밍 보조 가중 — 영역별(raw) */
    const layerInteractionByArea = {};
    AREAS.forEach(area => {
        layerInteractionByArea[area] = Object.keys(cappedLayerWeights).reduce((s, t) => s + cappedLayerWeights[t] * INTERACTION_POINTS[t][area], 0);
    });
    const completionByArea = {};
    AREAS.forEach(area => {
        completionByArea[area] = completions.reduce((s, c) => {
            const kind = elementFitOf(c.el, { yongEl, heeEl, giEl, johuEl }).kind;
            return s + ((COMPLETION_POINTS[kind] || COMPLETION_POINTS.neutral)[area] || 0);
        }, 0);
    });
    const stemDayPairs = { hap: new Set(), chung: new Set() };
    stemDetails.forEach(s => { if (s.onDayStem) stemDayPairs[s.type].add(`${s.transitStem}>${s.natalStem}`); });
    const stemCounts = { hap: Math.min(STEM_INTERACTION_MAX, stemDayPairs.hap.size), chung: Math.min(STEM_INTERACTION_MAX, stemDayPairs.chung.size) };
    const stemByArea = {};
    AREAS.forEach(area => { stemByArea[area] = stemCounts.hap * STEM_INTERACTION_POINTS.hap[area] + stemCounts.chung * STEM_INTERACTION_POINTS.chung[area]; });
    const timingByArea = {};
    AREAS.forEach(area => {
        let v = 0;
        /* 타이밍 보조 가중은 다층 운(layers)과 함께 쓸 때만 — layers 없는 단일 기둥 호출은 기존 점수를 그대로 둔다(하위 호환). */
        if (hasLayers) timingItems.forEach(it => {
            const pts = TIMING_POINTS[it.kind] || TIMING_POINTS[it.type];
            if (pts) v += pts[area] || 0;
        });
        timingByArea[area] = Math.max(-TIMING_ADJ_CAP, Math.min(TIMING_ADJ_CAP, v));
    });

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

        const layerInteraction = layerInteractionByArea[area];
        const completionScore = completionByArea[area];
        const stemInteraction = stemByArea[area];
        const timingScore = timingByArea[area];
        const layerOverload = area === "health" ? layerHealthOverload : 0;

        const raw = base + fit + abundance + overload + interaction + relation + hour
            + layerInteraction + completionScore + stemInteraction + timingScore + layerOverload;
        const expanded = BASE_TARGET + DISPERSION_SCALE * (raw - BASE_TARGET);
        scores[area] = clampScore(expanded);
        breakdown[area] = {
            base: Math.round(base * 100) / 100, fit: Math.round(fit * 100) / 100,
            abundance: Math.round(abundance * 100) / 100, overload: Math.round(overload * 100) / 100,
            interaction: Math.round(interaction * 100) / 100,
            relation: Math.round(relation * 100) / 100, hour: Math.round(hour * 100) / 100,
            layerInteraction: round2(layerInteraction), completion: round2(completionScore),
            stemInteraction: round2(stemInteraction), timing: round2(timingScore), layerOverload: round2(layerOverload),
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
        hasLayers ? `다층 운 ${activeLayers.map(L => `${L.label} ${L.pillar}`).join("·")}` : null,
        hasHour ? `시주 ${palja.hS}${palja.hB}(${hourStemTenGod}·${hourBranchTenGod})` : null,
        `달 ${moon.sign} ${moon.deg.toFixed(1)}°`
    ].filter(Boolean);
    const basisLine = "근거: " + basisParts.join(" · ");

    /* 일진–원국 합·충·형·해 + 천간 합·충 해석 문구 (본문·종합 조언용) */
    const interactionNotes = buildInteractionNotes(details, {
        dayStem, todayBranch, branchRel,
        todayBranchEl, yongEl, heeEl, giEl
    }, stemDetails);

    /* 개운법 뒤 문장 (지지 십신이 60%라 대표로 쓴다) */
    const remedyNote = `오늘은 천간 ${todayStem}(${stemTenGod})·지지 ${todayBranch}(${branchTenGod})의 기운이 함께해 `
        + (REMEDY_NOTES[branchTenGod] || REMEDY_NOTES["비견"]);

    /* 과다 오행 유입 주의 — 건강 탭 경고 한 단락 (없으면 null). 다층 운의 과다 겹침·합국 완성도 함께. */
    const healthWarning = buildHealthExcessWarning({
        pcts, excess, stemEl: todayStemEl, branchEl: todayBranchEl,
        stemChar: todayStem, branchChar: todayBranch,
        yongEl, heeEl, giEl, johuEl,
        layerParts: excessLayerParts, completions: excessCompletions
    });

    /* 겹쳐 보는 운 흐름 — 활성 층이 있을 때만 UI 요약 반환.
     *  UI 흐름 줄은 합국(방합·삼합) + 운↔운 충합만 1~2줄로 (천간·층↔원국 상세는 데이터와 종합 탭 문장에 담는다). */
    let layersSummary = null;
    if (hasLayers) {
        const flowLines = [];
        if (completions.length) {
            flowLines.push(`합국: ${completions.map(c => `${c.kind} ${c.name} ${c.han}`).join(" · ")}`);
        }
        if (layerBetweenDetails.length) {
            flowLines.push(`운↔운: ${layerBetweenDetails.map(d => `${d.leftLabel} ${d.leftBranch}↔${d.rightLabel} ${d.rightBranch} ${d.label}`).join(" · ")}`);
        }
        const pillarLine = [...activeLayers.map(L => `${L.label} ${L.pillar}`), `일진 ${todayStem}${todayBranch}`].join(" · ");
        layersSummary = {
            active: activeLayers.map(L => ({ key: L.key, label: L.label, stem: L.stem, branch: L.branch, pillar: L.pillar })),
            pillarLine,
            natalInteractions: layerNatalDetails,
            between: layerBetweenDetails,
            stemInteractions: stemDetails,
            completions,
            weights: cappedLayerWeights,
            healthOverload: round2(layerHealthOverload),
            flowLines
        };
    }

    return {
        todayStem, todayBranch, todayPillar: `${todayStem}${todayBranch}`,
        stemTenGod, branchTenGod, tenGodLabel,
        moon,
        strength: strength ? { label: strength.label, ratioPct: strength.ratioPct, pcts } : null,
        yongsin: { yongEl, heeEl, giEl, johuEl },
        natal: { pcts, deficient, excess },
        interactions: { counts: rawCounts, capped, details, stem: stemDetails, layerNatal: layerNatalDetails, layerBetween: layerBetweenDetails },
        interactionNotes,
        hour: { hasHour, pillar: hasHour ? `${palja.hS}${palja.hB}` : "", stemTenGod: hourStemTenGod, branchTenGod: hourBranchTenGod, stemGroup: hourStemGroup, branchGroup: hourBranchGroup },
        scores, breakdown, healthWarning,
        layers: layersSummary,
        timingSignals: { items: timingItems, line: timingItems.map(i => i.short).join(" · ") },
        backgroundNotes: { items: backgroundItems, line: backgroundItems.map(i => i.short).join(" · ") },
        outfit, basisLine, remedyNote
    };
}
