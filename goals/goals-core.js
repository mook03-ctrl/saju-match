/* ============================================================
 * 사주매치 · 「2027 꼭 될 목표 잡기」/「2027年 叶いやすい目標」 계산 모듈 (goals-core.js v2)
 *  - DOM·저장소와 무관한 순수 계산. 같은 사주·성별·언어 → 늘 같은 결과.
 *  - 2027 丁未년 세운 + 2027년 1~12월 월건(절기 기준)을 원국의 십성·오행·용신·합충형해·
 *    문창·학당·역마·도화와 겹쳐 8가지 새해 목표의 100점 기준 점수와 상반기/하반기 실행 시점을 낸다.
 *  - 상반기 = 1~6월 월건(辛丑·壬寅·癸卯·甲辰·乙巳·丙午), 하반기 = 7~12월 월건(丁未·戊申·己酉·庚戌·辛亥·壬子).
 *  - 원국 계산은 2027 페이지의 seun2027-core(analyzeNatal·getMonthPillars2027)를 그대로 재사용한다.
 * ============================================================ */

import {
  analyzeNatal, paljaFromBirth, paljaString, paljaFromString, exactTenGod, getMonthPillars2027
} from "../2027/seun2027-core.js?v=3";

/* ---------- 0) 오행·십성 기본 상수 ---------- */
const EL = {
  甲: "목", 乙: "목", 寅: "목", 卯: "목",
  丙: "화", 丁: "화", 巳: "화", 午: "화",
  戊: "토", 己: "토", 辰: "토", 戌: "토", 丑: "토", 未: "토",
  庚: "금", 辛: "금", 申: "금", 酉: "금",
  壬: "수", 癸: "수", 亥: "수", 子: "수"
};
const GEN = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" };        /* 식상 */
const CTRL = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" };       /* 재성 */
const MOTHER = { 목: "수", 화: "목", 토: "화", 금: "토", 수: "금" };     /* 인성 */
const CONTROLLER = { 목: "금", 화: "수", 토: "목", 금: "화", 수: "토" }; /* 관성 */

const BRANCH_MAIN = {
  子: "癸", 丑: "己", 寅: "甲", 卯: "乙", 辰: "戊", 巳: "丙",
  午: "丁", 未: "己", 申: "庚", 酉: "辛", 戌: "戊", 亥: "壬"
};
const YUKHAP = { 子: "丑", 丑: "子", 寅: "亥", 亥: "寅", 卯: "戌", 戌: "卯", 辰: "酉", 酉: "辰", 巳: "申", 申: "巳", 午: "未", 未: "午" };
const CHUNG = { 子: "午", 午: "子", 丑: "未", 未: "丑", 寅: "申", 申: "寅", 卯: "酉", 酉: "卯", 辰: "戌", 戌: "辰", 巳: "亥", 亥: "巳" };
const HAE = { 子: "未", 未: "子", 丑: "午", 午: "丑", 寅: "巳", 巳: "寅", 卯: "辰", 辰: "卯", 申: "亥", 亥: "申", 酉: "戌", 戌: "酉" };
const HYUNG_GROUPS = [["寅", "巳", "申"], ["丑", "戌", "未"], ["子", "卯"]];
const SAMHAP_BR = { 수: ["申", "子", "辰"], 화: ["寅", "午", "戌"], 목: ["亥", "卯", "未"], 금: ["巳", "酉", "丑"] };
const SAMHAP_EL = { 申: "수", 子: "수", 辰: "수", 寅: "화", 午: "화", 戌: "화", 亥: "목", 卯: "목", 未: "목", 巳: "금", 酉: "금", 丑: "금" };

/* 신살 기준표 — 사이트의 saju-noble-data 와 같은 국내 통설 */
const MUNCHANG = { 甲: "巳", 乙: "午", 丙: "申", 丁: "酉", 戊: "申", 己: "酉", 庚: "亥", 辛: "子", 壬: "寅", 癸: "卯" };
const HAKDANG = { 甲: "亥", 乙: "午", 丙: "寅", 丁: "酉", 戊: "寅", 己: "酉", 庚: "巳", 辛: "子", 壬: "申", 癸: "卯" };
const YEOKMA_BY_GROUP = { 수: "寅", 화: "申", 금: "亥", 목: "巳" };  /* 申子辰→寅 · 寅午戌→申 · 巳酉丑→亥 · 亥卯未→巳 */
const DOHWA_BY_GROUP = { 수: "酉", 화: "卯", 금: "午", 목: "子" };   /* 申子辰→酉 · 寅午戌→卯 · 巳酉丑→午 · 亥卯未→子 */

const GOD_JA = { 비견: "比肩", 겁재: "劫財", 식신: "食神", 상관: "傷官", 편재: "偏財", 정재: "正財", 편관: "偏官", 정관: "正官", 편인: "偏印", 정인: "正印" };
/* 십성 이름 뒤에 붙는 쉬운 풀이 — 어려운 한자 대신 한 단어 */
const GOD_HINT = {
  ko: { 비견: "내 힘", 겁재: "추진·경쟁", 식신: "꾸준한 생산", 상관: "표현·재능", 편재: "큰 돈·활동", 정재: "차곡차곡 돈", 편관: "도전·직책", 정관: "자리·책임", 편인: "탐구", 정인: "배움·문서" },
  ja: { 비견: "自分の力", 겁재: "推進・競争", 식신: "こつこつ生産", 상관: "表現・才能", 편재: "大きなお金・活動", 정재: "堅実なお金", 편관: "挑戦・役職", 정관: "立場・責任", 편인: "探究", 정인: "学び・書類" }
};
const EL_READ = {
  ko: { 목: "木(나무)", 화: "火(불)", 토: "土(흙)", 금: "金(쇠)", 수: "水(물)" },
  ja: { 목: "木", 화: "火", 토: "土", 금: "金", 수: "水" }
};
const REL_OBJ = {
  ko: { 육합: "육합(六合)을", 삼합: "삼합(三合)을", 반합: "반합(半合)을", 충: "충(沖)을", 해: "해(害)를", 형: "형(刑)을", 겹침: "겹침을" },
  ja: { 육합: "六合を", 삼합: "三合を", 반합: "半合を", 충: "沖を", 해: "害を", 형: "刑を", 겹침: "重なりを" }
};

const GOAL_ORDER = ["study", "job", "biz", "invest", "move", "love", "health", "diet"];

/* ---------- 1) 목표별 문구·메타 (한국어 · 日本語) ---------- */
const GOAL_META = {
  study: {
    icon: "📚",
    title: { ko: "공부·자격증", ja: "資格・勉強" },
    area: { ko: "배움·자격", ja: "学び・資格" },
    chipVerb: { ko: "한 과목 따기", ja: "1科目合格する" },
    sentenceTail: { ko: "자격증 1개 따기", ja: "資格を1つ取る" },
    halfAction: {
      h1: { ko: "기본서 1회독 시작", ja: "基本書を1周読み始める" },
      h2: { ko: "모의고사·실전 응시", ja: "模試・本番の受験" }
    },
    trap: {
      ko: "강의만 사 모으고 응시는 미루기 — 마감일부터 달력에 박기",
      ja: "教材を買い集めて受験を先延ばし — まず締切をカレンダーに書く"
    }
  },
  job: {
    icon: "💼",
    title: { ko: "이직·부서이동", ja: "転職・異動" },
    area: { ko: "이직·부서이동", ja: "転職・異動" },
    chipVerb: { ko: "도전하기", ja: "挑戦する" },
    sentenceTail: { ko: "이직·부서이동으로 자리 옮기기", ja: "転職・異動で環境を変える" },
    halfAction: {
      h1: { ko: "이력서·희망 부서 정리", ja: "履歴書・希望部署を整理する" },
      h2: { ko: "지원·면접·부서이동으로 자리 옮기기", ja: "応募・面接・社内異動で環境を変える" }
    },
    trap: {
      ko: "빈손 퇴사 — 오퍼·새 자리 확정 전에 사표부터 덮지 않기",
      ja: "無職での退職 — 内定・異動先が決まる前に退職届を出さない"
    }
  },
  biz: {
    icon: "🚀",
    title: { ko: "사업", ja: "起業・ビジネス" },
    area: { ko: "사업·돈벌이", ja: "起業・ビジネス" },
    chipVerb: { ko: "작게 시작하기", ja: "小さく始める" },
    sentenceTail: { ko: "작은 사업·부업으로 매출 내기", ja: "小さな起業・副業で売上を出す" },
    halfAction: {
      h1: { ko: "아이템 검증·작은 테스트", ja: "アイデア検証と小さなテスト" },
      h2: { ko: "고객·매출 늘리기", ja: "顧客と売上を伸ばす" }
    },
    trap: {
      ko: "동업·보증 — 출자·보증은 말이 아니라 문서로",
      ja: "共同出資・保証 — 口約束ではなく書面で"
    }
  },
  invest: {
    icon: "📈",
    title: { ko: "주식·투자", ja: "株式・投資" },
    area: { ko: "재테크", ja: "資産運用" },
    chipVerb: { ko: "적립 시작하기", ja: "積立を始める" },
    sentenceTail: { ko: "적립식 투자 세팅하고 유지하기", ja: "積立投資を整えて続ける" },
    halfAction: {
      h1: { ko: "계좌 점검·분산 적립 시작", ja: "口座点検と分散積立を始める" },
      h2: { ko: "수익 실현·리밸런싱", ja: "利益確定とリバランス" }
    },
    trap: {
      ko: "빚내서 몰빵 — 수익 나도 새는 지출부터 막기",
      ja: "借金で一点集中 — 利益が出ても漏れる出費から抑える"
    }
  },
  move: {
    icon: "🏠",
    title: { ko: "이사", ja: "引っ越し" },
    area: { ko: "이사·자리 이동", ja: "引っ越し・住まい" },
    chipVerb: { ko: "새 자리 잡기", ja: "新しい住まいへ" },
    sentenceTail: { ko: "집 계약하고 새 집으로 옮기기", ja: "住まいを契約して引っ越す" },
    halfAction: {
      h1: { ko: "집 알아보기·계약 준비", ja: "住まい探しと契約準備" },
      h2: { ko: "실제 이사·정착", ja: "実際の引っ越しと定着" }
    },
    trap: {
      ko: "급한 계약 — 등기·특약 확인 전에 도장 찍지 않기",
      ja: "慌てて契約 — 登記と特約を確認する前に印を押さない"
    }
  },
  love: {
    icon: "💗",
    title: { ko: "연애", ja: "恋愛" },
    area: { ko: "인연", ja: "ご縁" },
    chipVerb: { ko: "새 인연 만나기", ja: "新しいご縁に出会う" },
    sentenceTail: { ko: "새 인연 만나 관계 이어 가기", ja: "新しいご縁と出会いを育てる" },
    halfAction: {
      h1: { ko: "새 인연 만남 늘리기", ja: "新しい出会いを増やす" },
      h2: { ko: "관계 깊이 다지기", ja: "関係を深める" }
    },
    trap: {
      ko: "연락만 오가는 애매한 사이 — 직접 만나서 확인하기",
      ja: "連絡だけの曖昧な関係 — 会って確かめる"
    }
  },
  health: {
    icon: "🏃",
    title: { ko: "운동", ja: "運動・体力" },
    area: { ko: "체력·운동", ja: "運動・体力" },
    chipVerb: { ko: "루틴 잡기", ja: "運動習慣をつくる" },
    sentenceTail: { ko: "주 3회 운동 루틴 잡기", ja: "週3回の運動習慣を身につける" },
    halfAction: {
      h1: { ko: "주 3회 운동 루틴 만들기", ja: "週3回の運動習慣づくり" },
      h2: { ko: "강도 올려 체력 키우기", ja: "強度を上げて体力づくり" }
    },
    trap: {
      ko: "첫 주 과훈련 — 3주 루틴 전엔 무게 욕심내지 않기",
      ja: "最初の週のオーバーワーク — 3週間続くまでは欲張らない"
    }
  },
  diet: {
    icon: "🥗",
    title: { ko: "다이어트", ja: "ダイエット" },
    area: { ko: "식이·감량", ja: "食事・減量" },
    chipVerb: { ko: "감량 루틴 잡기", ja: "減量の習慣をつくる" },
    sentenceTail: { ko: "식단 잡고 3kg 감량하기", ja: "食事を整えて3kg減らす" },
    halfAction: {
      h1: { ko: "식단·식습관 정리", ja: "食事メニューと習慣を整える" },
      h2: { ko: "운동 병행해 감량 마무리", ja: "運動を並行して減量を仕上げる" }
    },
    trap: {
      ko: "단기 굶기 — 요요로 돌아오니 주 0.5kg 이하로 줄이기",
      ja: "短期の絶食 — リバウンドするので週0.5kg以下で"
    }
  }
};

const TIMING_LABEL = {
  h1: { ko: "상반기 집중", ja: "上半期集中" },
  h2: { ko: "하반기 집중", ja: "下半期集中" },
  year: { ko: "연중 꾸준", ja: "年中コツコツ" },
  prepare: { ko: "준비·신중", ja: "準備・慎重" }
};
const WHEN_ADVERB = {
  h1: { ko: "상반기에", ja: "上半期に" },
  h2: { ko: "하반기에", ja: "下半期に" },
  year: { ko: "연중 꾸준히", ja: "年中コツコツ" },
  prepare: { ko: "천천히", ja: "ゆっくり" }
};

/* ---------- 2) 작은 도구 ---------- */
function groupOf(god) {
  if (god === "비견" || god === "겁재") return "비겁";
  if (god === "식신" || god === "상관") return "식상";
  if (god === "정재" || god === "편재") return "재성";
  if (god === "정관" || god === "편관") return "관성";
  if (god === "정인" || god === "편인") return "인성";
  return "";
}
function triGroup(branch) { return SAMHAP_EL[branch] || null; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function round1(v) { return Math.round(v * 10) / 10; }
function hasBatchim(s) {
  const t = String(s || "").trim();
  if (!t) return false;
  const c = t.charCodeAt(t.length - 1);
  return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0;
}
/* "{word}을/를" 처럼 받침에 맞춰 조사를 고른다 */
function josa(word, pair) {
  const [a, b] = pair.split("/");
  return word + (hasBatchim(word) ? a : b);
}

function branchRel(a, b, all) {
  if (!a || !b) return null;
  if (a === b) return "겹침";
  if (YUKHAP[a] === b) return "육합";
  if (CHUNG[a] === b) return "충";
  if (HAE[a] === b) return "해";
  if (HYUNG_GROUPS.some((g) => g.includes(a) && g.includes(b))) return "형";
  const ga = triGroup(a);
  if (ga && ga === triGroup(b)) {
    const third = SAMHAP_BR[ga].find((x) => x !== a && x !== b);
    return (all || []).includes(third) ? "삼합" : "반합";
  }
  return null;
}

const BASE_REL = { 육합: 3, 삼합: 2.5, 반합: 1.8, 충: 0.8, 해: -1.2, 형: -1.2, 겹침: 0.5 };

/* ---------- 3) 목표별 명리 프로필 ---------- */
function profileOf(key, gender, natal) {
  const d = natal.dayEl;
  const inEl = MOTHER[d], childEl = GEN[d], jaeEl = CTRL[d], gwanEl = CONTROLLER[d];
  switch (key) {
    case "study":
      return { w: { 인성: 1.0, 관성: 0.5, 식상: 0.15, 비겁: 0.05, 재성: -0.25 }, keyEl: inEl, relW: { ...BASE_REL, 충: -0.8, 해: -1.2 }, sinsal: ["study"], heat: false };
    case "job":
      return { w: { 관성: 1.0, 식상: 0.55, 인성: 0.35, 재성: 0.2, 비겁: -0.15 }, keyEl: gwanEl, relW: { ...BASE_REL, 충: 3.5, 형: 1.5, 해: 1.0, 육합: 2.2, 반합: 1.5 }, sinsal: ["yeokma"], heat: false };
    case "biz":
      return { w: { 재성: 0.9, 식상: 0.85, 비겁: 0.35, 관성: 0.1, 인성: -0.3 }, keyEl: jaeEl, relW: { ...BASE_REL, 충: 0.5, 해: -0.5, 형: -1, 육합: 2.5, 반합: 2 }, sinsal: [], heat: false };
    case "invest":
      return { w: { 재성: 1.0, 식상: 0.55, 비겁: -0.75, 인성: -0.2, 관성: -0.15 }, keyEl: jaeEl, relW: { ...BASE_REL, 충: -1, 해: -1.5, 형: -1.5, 육합: 2, 반합: 1.5 }, sinsal: [], heat: false };
    case "move":
      return { w: { 인성: 0.55, 재성: 0.35, 관성: 0.2, 식상: 0.1, 비겁: 0.05 }, keyEl: inEl, relW: { ...BASE_REL, 충: 4, 형: 2, 해: 0.5, 육합: 2.2, 반합: 1.6, 겹침: 0.3 }, sinsal: ["yeokma"], heat: false };
    case "love": {
      const w = gender === "female"
        ? { 관성: 1.0, 식상: 0.5, 인성: 0.15, 비겁: -0.45, 재성: 0.1 }
        : { 재성: 1.0, 식상: 0.5, 인성: 0.15, 비겁: -0.45, 관성: 0.1 };
      return { w, keyEl: gender === "female" ? gwanEl : jaeEl, relW: { ...BASE_REL, 육합: 4, 반합: 1.5, 충: -2.5, 해: -2.5, 형: -1.5 }, sinsal: ["dohwa"], heat: false };
    }
    case "health":
      return { w: { 비겁: 0.9, 관성: 0.45, 식상: 0.3, 재성: 0, 인성: -0.2 }, keyEl: d, relW: { ...BASE_REL, 충: 1.5, 형: 0.5, 해: -1, 육합: 1.5, 반합: 1.5 }, sinsal: [], heat: true };
    case "diet":
      return { w: { 식상: 0.9, 관성: 0.45, 비겁: 0.3, 재성: -0.25, 인성: -0.4 }, keyEl: childEl, relW: { ...BASE_REL, 충: 0.8 }, sinsal: [], heat: true };
  }
  return null;
}

/* ---------- 4) 관계 점수 (세운 未 또는 월지가 원국 지지와 만나는 방식) ---------- */
function relationPoints(ctx, branch, relW) {
  let pts = 0;
  const details = [];
  [["yB", 0.45], ["mB", 0.45], ["dB", 1], ["hB", 0.45]].forEach(([pos, factor]) => {
    const b = ctx.palja[pos];
    if (!b) return;
    const rel = branchRel(branch, b, ctx.natalBranches);
    if (!rel) return;
    const w = relW[rel] != null ? relW[rel] : 0;
    pts += w * factor;
    details.push({ pos, b, rel, w, factor });
  });
  return { pts, details };
}

/* ---------- 5) 핵심 이유 한 줄 ---------- */
function godsText(ctx, lang, which) {
  const pick = which === "strong"
    ? [ctx.g1, ctx.g2].filter((g, i) => (i === 0 ? ctx.w1 : ctx.w2) >= 0.7)
    : which === "mid"
      ? [ctx.g1, ctx.g2, ctx.g3].filter((g, i) => (i === 0 ? ctx.w1 : i === 1 ? ctx.w2 : ctx.w3) >= 0.3)
      : [ctx.g1, ctx.g2];
  const list = pick.length ? pick : [ctx.g1, ctx.g2];
  const seen = [];
  list.forEach((g) => {
    if (!g || seen.includes(g)) return;
    seen.push(g);
  });
  const hint = GOD_HINT[lang] || GOD_HINT.ko;
  return seen.map((g) => {
    const name = lang === "ja" ? (GOD_JA[g] || g) : g;
    return hint[g] ? `${name}(${hint[g]})` : name;
  }).join(lang === "ja" ? "・" : "·");
}

function buildReason(ctx, prof, w, lang) {
  const isJa = lang === "ja";
  const area = GOAL_META[ctx.key].area[lang];
  const best = Math.max(w[ctx.grp1] || 0, w[ctx.grp2] || 0);
  let lead;
  if (best >= 0.7) {
    const g = godsText(ctx, lang, "strong");
    lead = isJa
      ? `2027年 丁未の${g}の気が${area}にそのまま力を貸します`
      : `2027년 丁未의 ${g} 기운이 ${area}에 그대로 힘을 실어요`;
  } else if (best >= 0.3) {
    const g = godsText(ctx, lang, "mid");
    lead = isJa
      ? `2027年の気が${area}を後押しします（${g}の流れ）`
      : `2027년 기운이 ${josa(area, "을/를")} 곁에서 받쳐 줘요 (${g} 흐름)`;
  } else {
    const g = godsText(ctx, lang, "low");
    lead = isJa
      ? `2027年の気は${area}より別のほうへ（丁未は${g}の流れ）`
      : `2027년 기운은 ${area}보다 다른 쪽에 쏠려요 (丁未는 ${g} 흐름)`;
  }

  /* 근거 하나 고르기 — 일지 관계 → 필요한 기운 → 신살 → 과다 기운 순 */
  const items = [];
  const dayRel = ctx.seunRel.details.find((d) => d.pos === "dB");
  if (dayRel) {
    const rw = prof.relW[dayRel.rel];
    if (rw != null && Math.abs(rw) >= 1.0) {
      const moving = ["충", "해", "형"].includes(dayRel.rel);
      if (rw > 0 && !moving) {
        items.push({
          pri: 5 + rw * 0.05,
          text: isJa
            ? `未が日支と${REL_OBJ.ja[dayRel.rel]}なし、人と物事がよく結びつきます`
            : `未가 일지와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 사람과 일이 잘 붙어요`
        });
      } else if (rw > 0 && moving) {
        items.push({
          pri: 4.9,
          text: isJa
            ? `未が日支と${REL_OBJ.ja[dayRel.rel]}なし、動きが出やすい流れです`
            : `未가 일지와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 움직임이 잘 붙어요`
        });
      } else {
        items.push({
          pri: 4.4,
          text: isJa
            ? `ただし未が日支と${REL_OBJ.ja[dayRel.rel]}なし、身近なところから確かめて`
            : `단, 未가 일지와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 가까운 곳부터 한 번 더 챙겨요`
        });
      }
    }
  }
  const hits = ctx.yearEls.filter((el) => ctx.needEls.includes(el));
  if (hits.length) {
    const els = hits.map((el) => EL_READ[lang][el]).join(isJa ? "・" : "·");
    items.push({
      pri: 3.6,
      text: isJa ? `足りなかった${els}の気を補う年` : `모자랐던 ${els} 기운을 채워 주는 해`
    });
  } else if (ctx.counts[prof.keyEl] >= 3) {
    items.push({
      pri: 3.3,
      text: isJa ? `${EL_READ[lang][prof.keyEl]}の気が強めなので、増やすより減らすほうが吉` : `${EL_READ[lang][prof.keyEl]} 기운이 이미 많아 더하기보다 덜어 내는 쪽이 잘 풀려요`
    });
  }
  if (prof.sinsal.includes("study") && (ctx.natalBranches.includes(ctx.munchang) || ctx.natalBranches.includes(ctx.hakdang))) {
    items.push({
      pri: 3.2,
      text: isJa ? "生まれ持つ文昌・学堂で学びの筋がいいほう" : "타고난 문창·학당으로 공부 결이 좋은 편"
    });
  }
  if (prof.sinsal.includes("dohwa") && ctx.natalBranches.includes(ctx.dohwa)) {
    items.push({
      pri: 3.2,
      text: isJa ? "生まれ持つ桃花で人目を引きやすいほう" : "타고난 도화로 눈에 띄기 쉬운 편"
    });
  }
  if (prof.sinsal.includes("yeokma") && ctx.natalBranches.includes(ctx.yeokma)) {
    items.push({
      pri: 3.2,
      text: isJa ? "生まれ持つ駅馬で動きがよくつながるほう" : "타고난 역마로 움직임이 잘 붙는 편"
    });
  }
  if (prof.heat && (ctx.counts["화"] + ctx.counts["토"]) >= 4) {
    items.push({
      pri: 3.3,
      text: isJa ? "ただし火・土が強めなので、減らして休むのが吉" : "다만 火·土가 넘쳐 덜어 내고 쉬어 가야 해요"
    });
  }
  items.sort((a, b) => b.pri - a.pri);
  const ev = items.length ? items[0].text : (isJa ? "命式と大きくぶつからず穏やかに流れるほう" : "원국과 크게 부딪히지 않고 잔잔히 흐르는 편");
  return `${lead} — ${ev}`;
}

/* ---------- 6) 달 표기 ---------- */
function monthRange(list, lang) {
  const ms = [...new Set(list)].sort((a, b) => a - b);
  if (!ms.length) return "";
  const unit = lang === "ja" ? "月" : "월";
  if (ms.length === 1) return `${ms[0]}${unit}`;
  if (ms.length === 2 && ms[1] - ms[0] === 1) return lang === "ja" ? `${ms[0]}〜${ms[1]}月` : `${ms[0]}~${ms[1]}월`;
  return ms.map((m) => `${m}${unit}`).join(lang === "ja" ? "・" : "·");
}

/* ---------- 7) 목표 하나 점수 계산 ---------- */
const MULT_HALF = 3.4;

function scoreGoal(key, ctx, lang) {
  const prof = profileOf(key, ctx.gender, ctx.natal);
  const meta = GOAL_META[key];
  const w = prof.w;
  const isJa = lang === "ja";

  /* 연 단위 보정 — 2027 丁未(丁·未 본기 己·未 중기 乙) */
  let yearAdj = 0;
  yearAdj += (w[ctx.grp1] || 0) * 6;
  yearAdj += (w[ctx.grp2] || 0) * 6;
  yearAdj += (w[ctx.grp3] || 0) * 2;
  for (const el of ctx.yearEls) {
    if (ctx.needEls.includes(el)) yearAdj += el === prof.keyEl ? 4 : 2;
    else if (el === prof.keyEl && ctx.counts[el] >= 3) yearAdj -= 3;
  }
  if (prof.heat && (ctx.counts["화"] + ctx.counts["토"]) >= 4) yearAdj -= 5;
  yearAdj += ctx.seunRel.pts;
  if (prof.sinsal.includes("study")) {
    if (ctx.natalBranches.includes(ctx.munchang)) yearAdj += 3;
    if (ctx.natalBranches.includes(ctx.hakdang)) yearAdj += 2;
  }
  if (prof.sinsal.includes("yeokma") && ctx.natalBranches.includes(ctx.yeokma)) yearAdj += 2;
  if (prof.sinsal.includes("dohwa") && ctx.natalBranches.includes(ctx.dohwa)) yearAdj += 3;

  /* 월별 적합도 — 상반기 1~6월 / 하반기 7~12월 */
  const fits = ctx.months.map((m) => {
    let e = 0;
    e += (w[m.ganGroup] || 0) * 2.4;
    e += (w[m.zhiGroup] || 0) * 3.0;
    const zel = m.zhiEl;
    if (ctx.needEls.includes(zel)) e += zel === prof.keyEl ? 1.8 : 0.7;
    if (zel === prof.keyEl && ctx.counts[zel] >= 3) e -= 1.0;
    const rel = relationPoints(ctx, m.zhi, prof.relW);
    e += rel.pts;
    if (prof.sinsal.includes("study")) {
      if (m.zhi === ctx.munchang) e += 2.5;
      if (m.zhi === ctx.hakdang) e += 1.5;
    }
    if (prof.sinsal.includes("yeokma") && m.zhi === ctx.yeokma) e += 2.0;
    if (prof.sinsal.includes("dohwa") && m.zhi === ctx.dohwa) e += 2.5;
    return { month: m.month, pillar: m.pillar, fit: e };
  });
  const h1Fits = fits.filter((f) => f.month <= 6);
  const h2Fits = fits.filter((f) => f.month >= 7);
  const avg = (arr) => arr.reduce((s, f) => s + f.fit, 0) / (arr.length || 1);
  const mean1 = avg(h1Fits), mean2 = avg(h2Fits);
  const core = 50 + yearAdj;
  const h1 = clamp(Math.round(core + mean1 * MULT_HALF), 12, 96);
  const h2 = clamp(Math.round(core + mean2 * MULT_HALF), 12, 96);
  const score = clamp(Math.round(core + ((mean1 + mean2) / 2) * MULT_HALF), 12, 96);

  /* 타이밍 태그 */
  let timing;
  if (score < 55) timing = "prepare";
  else if (h1 - h2 >= 5) timing = "h1";
  else if (h2 - h1 >= 5) timing = "h2";
  else timing = "year";

  const topOf = (arr, n) => [...arr].sort((a, b) => b.fit - a.fit || a.month - b.month).slice(0, n).sort((a, b) => a.month - b.month);
  const bestH1 = topOf(h1Fits, 1)[0];
  const bestH2 = topOf(h2Fits, 1)[0];
  const focusMonths = timing === "h1" ? topOf(h1Fits, 2)
    : timing === "h2" ? topOf(h2Fits, 2)
    : timing === "prepare" ? topOf(fits, 1)
    : topOf(fits, 2);
  const rangeLabel = monthRange(focusMonths.map((f) => f.month), lang);

  /* 추천 목표 문장 · 반기별 액션 */
  const tail = meta.sentenceTail[lang];
  let goalSentence;
  if (timing === "prepare") {
    goalSentence = isJa
      ? `${rangeLabel}は軽く準備だけ — ${tail}`
      : `${rangeLabel}에 준비만 가볍게 — ${tail}`;
  } else {
    goalSentence = isJa ? `${rangeLabel}に${tail}` : `${rangeLabel}에 ${tail}`;
  }
  const h1Action = isJa
    ? `${bestH1.month}月、${meta.halfAction.h1.ja}`
    : `${bestH1.month}월, ${meta.halfAction.h1.ko}`;
  const h2Action = isJa
    ? `${bestH2.month}月、${meta.halfAction.h2.ja}`
    : `${bestH2.month}월, ${meta.halfAction.h2.ko}`;

  const reason = buildReason(ctx, prof, w, lang);
  const share1 = Math.round((h1 / (h1 + h2)) * 100);

  const chipLine = isJa
    ? `${WHEN_ADVERB[timing].ja}【${meta.title.ja}】${meta.chipVerb.ja}`
    : `${WHEN_ADVERB[timing].ko} [${meta.title.ko}] ${meta.chipVerb.ko}`;

  return {
    key,
    icon: meta.icon,
    title: meta.title[lang],
    score,
    h1, h2,
    h1Share: share1,
    timing,
    timingLabel: TIMING_LABEL[timing][lang],
    reason,
    goalSentence,
    trap: meta.trap[lang],
    h1Action, h2Action,
    bestMonths: { h1: bestH1.month, h2: bestH2.month, focus: focusMonths.map((f) => f.month) },
    chipLine
  };
}

/* ---------- 8) 메인 ---------- */
export function buildGoals2027(opts = {}) {
  const palja = opts.palja;
  const lang = opts.lang === "ja" ? "ja" : "ko";
  const gender = opts.gender === "female" ? "female" : "male";
  const name = String(opts.name || "").slice(0, 20).trim();
  if (!palja || !palja.dS) throw new Error("원국이 없어요.");
  const isJa = lang === "ja";
  const natal = analyzeNatal(palja);

  const g1 = exactTenGod(natal.dayStem, "丁");                 /* 세운 천간 丁 */
  const g2 = exactTenGod(natal.dayStem, BRANCH_MAIN["未"]);    /* 未 본기 己 */
  const g3 = exactTenGod(natal.dayStem, "乙");                 /* 未 중기 乙 */
  const grp1 = groupOf(g1), grp2 = groupOf(g2), grp3 = groupOf(g3);

  const natalBranches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(Boolean);
  const dayGroup = triGroup(palja.dB) || "수";

  const months = getMonthPillars2027().map((m) => {
    const ganGod = exactTenGod(natal.dayStem, m.gan);
    const zhiGod = exactTenGod(natal.dayStem, BRANCH_MAIN[m.zhi]);
    return {
      month: m.month, gan: m.gan, zhi: m.zhi, pillar: m.pillar,
      ganGod, zhiGod, ganGroup: groupOf(ganGod), zhiGroup: groupOf(zhiGod),
      zhiEl: EL[m.zhi], ganEl: EL[m.gan]
    };
  });

  const baseCtx = {
    palja, gender, natal, g1, g2, g3, grp1, grp2, grp3,
    w1: 0, w2: 0, w3: 0,
    natalBranches, months,
    needEls: natal.needEls, counts: natal.counts,
    yearEls: ["화", "토"],
    munchang: MUNCHANG[natal.dayStem], hakdang: HAKDANG[natal.dayStem],
    yeokma: YEOKMA_BY_GROUP[dayGroup], dohwa: DOHWA_BY_GROUP[dayGroup]
  };

  const goals = GOAL_ORDER.map((key) => {
    const prof = profileOf(key, gender, natal);
    const w = prof.w;
    const ctx = {
      ...baseCtx, key, w,
      w1: w[grp1] || 0, w2: w[grp2] || 0, w3: w[grp3] || 0,
      seunRel: relationPoints(baseCtx, "未", prof.relW)
    };
    return scoreGoal(key, ctx, lang);
  });

  const sorted = [...goals].sort((a, b) => b.score - a.score || GOAL_ORDER.indexOf(a.key) - GOAL_ORDER.indexOf(b.key));
  const top3 = sorted.slice(0, 3).map((g, i) => ({ ...g, rank: i + 1 }));
  const caution = sorted[sorted.length - 1];

  const meLine = isJa
    ? `${name ? name + "さん · " : ""}四柱 ${paljaString(palja)} · 日干 ${natal.dayStem}（${EL_READ.ja[natal.dayEl]}）`
    : `${name ? name + " 님 · " : ""}사주 ${paljaString(palja)} · 일간 ${natal.dayStem}(${natal.dayEl})`;

  const declareLines = top3.map((g) => isJa
    ? `${g.rank}位 · ${g.chipLine}（${g.score}点・${g.timingLabel}）`
    : `${g.rank}순위 · ${g.chipLine} (${g.score}점 · ${g.timingLabel})`);
  const declaration = isJa
    ? [
        `${name ? name + "さんの" : ""}2027年 目標 — 四柱で先に見る反則プラン`,
        ...declareLines,
        `今年の注意: ${caution.title} — ${caution.trap}`
      ].join("\n")
    : [
        `${name ? name + " 님의 " : ""}2027 목표 — 사주로 미리 보는 반칙 설계`,
        ...declareLines,
        `올해 조심: ${caution.title} — ${caution.trap}`
      ].join("\n");

  return {
    lang, gender, name,
    meLine,
    natal: {
      paljaStr: paljaString(palja), dayStem: natal.dayStem, dayEl: natal.dayEl,
      counts: natal.counts, singang: natal.singang, yongEl: natal.yongEl, needEls: natal.needEls
    },
    seun: { pillar: "丁未", g1, g2, g3, grp1, grp2, grp3 },
    months,
    goals,
    sorted,
    top3,
    caution: { key: caution.key, icon: caution.icon, title: caution.title, trap: caution.trap, score: caution.score },
    declaration
  };
}

/* 페이지 밖에서도 검증할 수 있게 내보낸다 */
export { paljaFromBirth, paljaString, paljaFromString };
export const __internals = { GOAL_META, TIMING_LABEL, GOAL_ORDER, profileOf, branchRel, groupOf, MUNCHANG, HAKDANG, YEOKMA_BY_GROUP, DOHWA_BY_GROUP, round1 };
