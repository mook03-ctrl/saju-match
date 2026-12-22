/* ============================================================
 * 사주매치 · 「상세 만세력」 순수 계산 모듈 (manseryeok-calc.js v1)
 *  - lunar-javascript(Solar 전역)로 원국·대운·세운·월운을 세우고,
 *    십신·십이운성·신살·공망·납음·신강신약·용신(억부·조후·통관)·희신·기신을 계산한다.
 *  - 같은 입력 → 같은 답 (난수·현재 시각에 따라 값이 달라지지 않는다).
 *  - DOM·저장소와 무관한 순수 함수만 담는다(단위 테스트 대상).
 * ============================================================ */

import {
  STEMS, BRANCHES, ELEMENTS, ELEMENT_HAN, ELEMENT_HAN_JA,
  STEM_ELEMENT, BRANCH_ELEMENT, HIDDEN_STEMS,
  TEN_GOD_MAP, DI_SHI_MAP, DI_SHI_ORDER, NAYIN_30, SINSAL_INFO
} from "./manseryeok-data.js?v=5";

const GEN = { "목": "화", "화": "토", "토": "금", "금": "수", "수": "목" };
const CTRL = { "목": "토", "토": "수", "수": "화", "화": "금", "금": "목" };

const TG_JA = {
  "비견": "比肩", "겁재": "劫財", "식신": "食神", "상관": "傷官",
  "편재": "偏財", "정재": "正財", "편관": "偏官", "정관": "正官",
  "편인": "偏印", "정인": "正印", "일간": "日主"
};

const HAVE_FINAL = { "목": true, "화": false, "토": false, "금": true, "수": false };
const JOSA = {
  "을": ["을", "를"], "이": ["이", "가"], "은": ["은", "는"], "과": ["과", "와"], "로": ["으로", "로"]
};
function josa(el, form) { return HAVE_FINAL[el] ? JOSA[form][0] : JOSA[form][1]; }
function elKo(el) { return `${ELEMENT_HAN[el]}(${el})`; }
function elJa(el) { return ELEMENT_HAN_JA[el]; }
function iko(el) { return HAVE_FINAL[el] ? "이에요" : "예요"; } // 水예요 / 金이에요

export function elOfChar(char) {
  return STEM_ELEMENT[char] || BRANCH_ELEMENT[char] || "";
}
export function normalizeTenGod(raw) {
  const item = TEN_GOD_MAP[raw];
  if (item) return item;
  return { key: "", ko: "", ja: "" };
}
export function normalizeDiShi(raw) {
  const item = DI_SHI_MAP[raw];
  if (item) return item;
  const byKo = Object.values(DI_SHI_MAP).find((x) => x.key === raw);
  return byKo || { key: "", ko: "", ja: "" };
}
export function tenGodLabel(key, lang) {
  if (!key) return "";
  return lang === "ja" ? (TG_JA[key] || key) : key;
}

/* ---------- 1) 기본 명리 계산 (원국 8글자만으로) ---------- */
export function isYangStem(stem) {
  return STEMS.indexOf(stem) % 2 === 0;
}
export function relationOf(dayEl, otherEl) {
  const diff = (ELEMENTS.indexOf(otherEl) - ELEMENTS.indexOf(dayEl) + 5) % 5;
  return ["비겁", "식상", "재성", "관성", "인성"][diff];
}
export function relElement(dayEl, rel) {
  if (rel === "비겁") return dayEl;
  if (rel === "식상") return GEN[dayEl];
  if (rel === "재성") return CTRL[dayEl];
  if (rel === "인성") return Object.keys(GEN).find((e) => GEN[e] === dayEl);
  if (rel === "관성") return Object.keys(CTRL).find((e) => CTRL[e] === dayEl);
  return "";
}
export function tenGodOfStem(dayStem, otherStem) {
  if (!otherStem) return "";
  const rel = relationOf(STEM_ELEMENT[dayStem], STEM_ELEMENT[otherStem]);
  const same = isYangStem(dayStem) === isYangStem(otherStem);
  if (rel === "비겁") return same ? "비견" : "겁재";
  if (rel === "식상") return same ? "식신" : "상관";
  if (rel === "재성") return same ? "편재" : "정재";
  if (rel === "관성") return same ? "편관" : "정관";
  if (rel === "인성") return same ? "편인" : "정인";
  return "";
}
export function tenGodOfBranch(dayStem, branch) {
  const hs = HIDDEN_STEMS[branch];
  if (!hs) return "";
  return tenGodOfStem(dayStem, hs[0]);
}

const CHANGSHENG_OFFSET = { "甲": 1, "丙": 10, "戊": 10, "庚": 7, "壬": 4, "乙": 6, "丁": 9, "己": 9, "辛": 0, "癸": 3 };
export function diShiOf(dayStem, branch) {
  const b = BRANCHES.indexOf(branch);
  const off = CHANGSHENG_OFFSET[dayStem];
  if (b < 0 || off == null) return "";
  let idx = (off + (isYangStem(dayStem) ? b : -b)) % 12;
  if (idx < 0) idx += 12;
  return DI_SHI_ORDER[idx];
}

export function jiaziIndex(gan, zhi) {
  const s = STEMS.indexOf(gan), b = BRANCHES.indexOf(zhi);
  if (s < 0 || b < 0) return -1;
  for (let i = 0; i < 60; i++) if (i % 10 === s && i % 12 === b) return i;
  return -1;
}
export function naYinOf(gan, zhi) {
  const i = jiaziIndex(gan, zhi);
  if (i < 0) return { han: "", ko: "" };
  return NAYIN_30[Math.floor(i / 2)];
}
export function xunKongOf(gan, zhi) {
  const s = STEMS.indexOf(gan), b = BRANCHES.indexOf(zhi);
  if (s < 0 || b < 0) return [];
  const start = (b - s + 12) % 12;
  return [BRANCHES[(start + 10) % 12], BRANCHES[(start + 11) % 12]];
}

/* ---------- 2) 신살 ---------- */
const TWELVE_SINSAL = {
  "申子辰": [["geopsal", "巳"], ["jaesal", "午"], ["cheonsal", "未"], ["jisal", "申"], ["dohwa", "酉"], ["wolsal", "戌"], ["mangsin", "亥"], ["jangseong", "子"], ["banan", "丑"], ["yeokma", "寅"], ["yukhae", "卯"], ["hwagae", "辰"]],
  "寅午戌": [["geopsal", "亥"], ["jaesal", "子"], ["cheonsal", "丑"], ["jisal", "寅"], ["dohwa", "卯"], ["wolsal", "辰"], ["mangsin", "巳"], ["jangseong", "午"], ["banan", "未"], ["yeokma", "申"], ["yukhae", "酉"], ["hwagae", "戌"]],
  "巳酉丑": [["geopsal", "寅"], ["jaesal", "卯"], ["cheonsal", "辰"], ["jisal", "巳"], ["dohwa", "午"], ["wolsal", "未"], ["mangsin", "申"], ["jangseong", "酉"], ["banan", "戌"], ["yeokma", "亥"], ["yukhae", "子"], ["hwagae", "丑"]],
  "亥卯未": [["geopsal", "申"], ["jaesal", "酉"], ["cheonsal", "戌"], ["jisal", "亥"], ["dohwa", "子"], ["wolsal", "丑"], ["mangsin", "寅"], ["jangseong", "卯"], ["banan", "辰"], ["yeokma", "巳"], ["yukhae", "午"], ["hwagae", "未"]]
};
function triadGroup(branch) {
  if (["申", "子", "辰"].includes(branch)) return "申子辰";
  if (["寅", "午", "戌"].includes(branch)) return "寅午戌";
  if (["巳", "酉", "丑"].includes(branch)) return "巳酉丑";
  if (["亥", "卯", "未"].includes(branch)) return "亥卯未";
  return "";
}
const CHEONEUL = {
  "甲": ["丑", "未"], "戊": ["丑", "未"], "庚": ["丑", "未"],
  "乙": ["子", "申"], "己": ["子", "申"],
  "丙": ["亥", "酉"], "丁": ["亥", "酉"], "辛": ["寅", "午"],
  "壬": ["卯", "巳"], "癸": ["卯", "巳"]
};
const MUNCHANG = { "甲": "巳", "乙": "午", "丙": "申", "丁": "酉", "戊": "申", "己": "酉", "庚": "亥", "辛": "子", "壬": "寅", "癸": "卯" };
/* 紅艶殺 — 한국 통용표(일간→지지 1자): 甲乙午, 丙寅, 丁未, 戊己辰, 庚戌, 辛酉, 壬子, 癸申 */
const HONGYEOM = {
  "甲": ["午"], "乙": ["午"], "丙": ["寅"], "丁": ["未"], "戊": ["辰"],
  "己": ["辰"], "庚": ["戌"], "辛": ["酉"], "壬": ["子"], "癸": ["申"]
};
const YANGIN = { "甲": "卯", "丙": "午", "戊": "午", "庚": "酉", "壬": "子" };
const GOEGANG = ["戊戌", "庚戌", "庚辰", "壬辰"];
const WOLDEOK_STEM = { "寅午戌": "丙", "申子辰": "壬", "亥卯未": "甲", "巳酉丑": "庚" };
const CHEONDEOK = { "寅": "丁", "卯": "申", "辰": "壬", "巳": "辛", "午": "亥", "未": "甲", "申": "癸", "酉": "寅", "戌": "丙", "亥": "乙", "子": "巳", "丑": "庚" };
/* 기타신살 — 일간 기준 길신 */
const GEUMNYEO = { "甲": "辰", "乙": "巳", "丙": "未", "丁": "申", "戊": "未", "己": "申", "庚": "戌", "辛": "亥", "壬": "丑", "癸": "寅" };
const HAKDANG = { "甲": "亥", "乙": "午", "丙": "寅", "丁": "酉", "戊": "寅", "己": "酉", "庚": "巳", "辛": "子", "壬": "申", "癸": "卯" };
const MUNGOK = { "甲": "亥", "乙": "子", "丙": "寅", "丁": "卯", "戊": "寅", "己": "卯", "庚": "巳", "辛": "午", "壬": "申", "癸": "酉" };
const AMROK = { "甲": "亥", "乙": "戌", "丙": "申", "丁": "未", "戊": "申", "己": "未", "庚": "巳", "辛": "辰", "壬": "寅", "癸": "丑" };
/* 기타신살 — 간지·지지 글자 기준 */
const BAEKHO_GANJI = ["甲辰", "乙未", "丙戌", "丁丑", "戊辰", "壬戌", "癸丑"];
const HYEONCHIM_STEMS = ["甲", "辛"];
const HYEONCHIM_BRANCHES = ["卯", "午", "申"];
const CHEONMUN_BRANCHES = ["戌", "亥"];
/* 기타신살 — 원국 지지 두 글자의 짝 */
const GWIMUN_PAIRS = [["子", "酉"], ["丑", "午"], ["寅", "未"], ["卯", "申"], ["辰", "亥"], ["巳", "戌"]];
const WONJIN_PAIRS = [["子", "未"], ["丑", "午"], ["寅", "酉"], ["卯", "申"], ["辰", "亥"], ["巳", "戌"]];
const CHEONRA_PAIRS = [["戌", "亥"], ["辰", "巳"]];
/* 기타신살 — 년지·일지 기준 */
const GOSIN = { "子": "寅", "丑": "寅", "寅": "巳", "卯": "巳", "辰": "巳", "巳": "申", "午": "申", "未": "申", "申": "亥", "酉": "亥", "戌": "亥", "亥": "寅" };
const GWASUK = { "子": "戌", "丑": "戌", "寅": "丑", "卯": "丑", "辰": "丑", "巳": "辰", "午": "辰", "未": "辰", "申": "未", "酉": "未", "戌": "未", "亥": "戌" }; 

function computeSinsal(palja) {
  const slots = [
    { gan: palja.yS, zhi: palja.yB },
    { gan: palja.mS, zhi: palja.mB },
    { gan: palja.dS, zhi: palja.dB },
    { gan: palja.hS, zhi: palja.hB }
  ];
  const out = [[], [], [], []];
  const push = (i, key) => { if (key && !out[i].includes(key)) out[i].push(key); };

  // 12신살 — 일지 삼합 기준 (십이신살) · 귀격·성향 카드와 같은 기준(현대 한국 통용)
  const grp = triadGroup(palja.dB);
  if (grp) {
    const map = {};
    TWELVE_SINSAL[grp].forEach(([key, branch]) => { map[branch] = key; });
    slots.forEach((s, i) => { if (s.zhi) push(i, map[s.zhi]); });
  }
  const dayStem = palja.dS;
  slots.forEach((s, i) => {
    if (!s.zhi) return;
    // 기타신살 — 일간·글자 기준
    if ((CHEONEUL[dayStem] || []).includes(s.zhi)) push(i, "cheoneul");
    if (MUNCHANG[dayStem] === s.zhi) push(i, "munchang");
    if (MUNGOK[dayStem] === s.zhi) push(i, "mungok");
    if (HAKDANG[dayStem] === s.zhi) push(i, "hakdang");
    if (GEUMNYEO[dayStem] === s.zhi) push(i, "geumnyeo");
    if (AMROK[dayStem] === s.zhi) push(i, "amrok");
    if ((HONGYEOM[dayStem] || []).includes(s.zhi)) push(i, "hongyeom");
    if (YANGIN[dayStem] === s.zhi) push(i, "yangin");
    if (s.gan && GOEGANG.includes(s.gan + s.zhi)) push(i, "goegang");
    // 기타신살 — 간지·글자 모양 기준
    if (s.gan && BAEKHO_GANJI.includes(s.gan + s.zhi)) push(i, "baekho");
    if (HYEONCHIM_STEMS.includes(s.gan) || HYEONCHIM_BRANCHES.includes(s.zhi)) push(i, "hyeonchim");
    if (CHEONMUN_BRANCHES.includes(s.zhi)) push(i, "cheonmun");
  });
  // 월덕귀인 · 천덕귀인 · 천의성 — 월지 기준
  const mGroup = triadGroup(palja.mB);
  const wdStem = WOLDEOK_STEM[mGroup];
  if (wdStem) slots.forEach((s, i) => { if (s.gan === wdStem) push(i, "woldeok"); });
  const cd = CHEONDEOK[palja.mB];
  if (cd) {
    slots.forEach((s, i) => {
      if (STEMS.includes(cd) && s.gan === cd) push(i, "cheondeok");
      if (BRANCHES.includes(cd) && s.zhi === cd) push(i, "cheondeok");
    });
  }
  const mi = BRANCHES.indexOf(palja.mB);
  if (mi >= 0) {
    const cheonuiBranch = BRANCHES[(mi + 11) % 12]; // 월지 바로 앞 지지
    slots.forEach((s, i) => { if (s.zhi === cheonuiBranch) push(i, "cheonui"); });
  }
  // 고신살 · 과숙살 — 년지·일지 기준
  slots.forEach((s, i) => {
    if (!s.zhi) return;
    const bases = [palja.yB, palja.dB].filter(Boolean);
    bases.forEach((base) => {
      if (GOSIN[base] === s.zhi) push(i, "gosin");
      if (GWASUK[base] === s.zhi) push(i, "gwasuk");
    });
  });
  // 귀문관살 · 원진살 · 천라지망 — 원국 지지 두 글자의 짝
  const branches = slots.map((s) => s.zhi).filter(Boolean);
  const matchPairs = (branch, pairs) => {
    for (const [a, b] of pairs) {
      if ((branch === a && branches.includes(b)) || (branch === b && branches.includes(a))) return true;
    }
    return false;
  };
  slots.forEach((s, i) => {
    if (!s.zhi) return;
    if (matchPairs(s.zhi, GWIMUN_PAIRS)) push(i, "gwimun");
    if (matchPairs(s.zhi, WONJIN_PAIRS)) push(i, "wonjin");
    if (matchPairs(s.zhi, CHEONRA_PAIRS)) push(i, "cheonra");
  });
  // 표시 순서 고정(사전 순서) + 십이신살/기타신살 분리
  const order = Object.keys(SINSAL_INFO);
  return out.map((arr) => {
    const sorted = arr.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return {
      all: sorted,
      twelve: sorted.filter((k) => SINSAL_INFO[k] && SINSAL_INFO[k].group === "12"),
      etc: sorted.filter((k) => !SINSAL_INFO[k] || SINSAL_INFO[k].group !== "12")
    };
  });
}

/* ---------- 3) 원국 상세 ---------- */
export function describePalja(palja) {
  const clean = {
    yS: palja.yS || "", yB: palja.yB || "", mS: palja.mS || "", mB: palja.mB || "",
    dS: palja.dS || "", dB: palja.dB || "", hS: palja.hS || "", hB: palja.hB || ""
  };
  if (!clean.dS || !clean.dB) throw new Error("BAD_PALJA");
  const dayStem = clean.dS;
  const sinsalAll = computeSinsal(clean);
  const dayXunKong = xunKongOf(clean.dS, clean.dB);
  const keys = ["year", "month", "day", "time"];
  const raw = [
    [clean.yS, clean.yB], [clean.mS, clean.mB], [clean.dS, clean.dB], [clean.hS, clean.hB]
  ];
  const pillars = keys.map((key, idx) => {
    const [stem, branch] = raw[idx];
    if (!stem || !branch) {
      return { key, empty: true, stem: "", branch: "", stemEl: "", branchEl: "", stemTenGod: "", stemTenGodKey: "", hidden: [], branchTenGod: "", diShi: "", diShiKey: "", naYin: { han: "", ko: "" }, xunKong: [], isGongmang: false, sinsal: [], sinsal12: [], sinsalEtc: [] };
    }
    const hidden = HIDDEN_STEMS[branch].map((h) => ({
      char: h, el: elOfChar(h), tenGod: tenGodOfStem(dayStem, h)
    }));
    const stemTenGodKey = key === "day" ? "일간" : tenGodOfStem(dayStem, stem);
    const diShiKey = diShiOf(dayStem, branch);
    return {
      key, empty: false,
      stem, branch,
      stemEl: elOfChar(stem), branchEl: elOfChar(branch),
      stemTenGodKey, hidden,
      branchTenGod: hidden[0] ? hidden[0].tenGod : "",
      diShiKey,
      naYin: naYinOf(stem, branch),
      xunKong: xunKongOf(stem, branch),
      isGongmang: dayXunKong.includes(branch),
      sinsal: sinsalAll[idx].all,
      sinsal12: sinsalAll[idx].twelve,
      sinsalEtc: sinsalAll[idx].etc
    };
  });
  // 글자 수 기준 오행 개수(간단 분포)
  const charCounts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  [clean.yS, clean.mS, clean.dS, clean.hS].forEach((c) => { if (c) charCounts[elOfChar(c)]++; });
  [clean.yB, clean.mB, clean.dB, clean.hB].forEach((c) => { if (c) charCounts[elOfChar(c)]++; });
  return { pillars, dayXunKong, charCounts, dayStem };
}

/* ---------- 4) 신강·신약 ---------- */
export function computeStrength(palja) {
  const dayStem = palja.dS;
  const dayEl = elOfChar(dayStem);
  const resourceEl = relElement(dayEl, "인성");
  const peerEl = dayEl;
  const scores = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  /* 지장간 가중치 — 정기 1.0 · 중기 0.5 · 여기 0.3. HIDDEN_STEMS 는 [정기, 중기, 여기] 순이라
   * 3개(정기·중기·여기)는 [1.0, 0.5, 0.3], 2개(정기·여기 — 子·卯·酉)는 [1.0, 0.3], 1개면 [1.0]. */
  const HIDDEN_W_BY_LEN = { 1: [1.0], 2: [1.0, 0.3], 3: [1.0, 0.5, 0.3] };
  const addStem = (c, w) => { if (c && elOfChar(c)) scores[elOfChar(c)] += w; };
  const addBranch = (c, mult) => {
    if (!c || !HIDDEN_STEMS[c]) return;
    const hs = HIDDEN_STEMS[c];
    const ws = HIDDEN_W_BY_LEN[hs.length] || [1.0];
    hs.forEach((h, i) => { scores[elOfChar(h)] += ws[i] * mult; });
  };
  addStem(palja.yS, 1); addStem(palja.mS, 1); addStem(palja.dS, 1); addStem(palja.hS, 1);
  addBranch(palja.yB, 1); addBranch(palja.mB, 1.5); addBranch(palja.dB, 1); addBranch(palja.hB, 1);

  const rounded = {};
  ELEMENTS.forEach((e) => { rounded[e] = Math.round(scores[e] * 100) / 100; });
  const total = ELEMENTS.reduce((s, e) => s + scores[e], 0) || 1;
  const pcts = {};
  ELEMENTS.forEach((e) => { pcts[e] = Math.round((scores[e] / total) * 100); });
  const support = scores[dayEl] + scores[resourceEl];
  const ratio = support / total;
  const ratioPct = Math.round(ratio * 100);
  const label = ratio >= 0.5 ? "신강" : "신약";
  const monthEl = elOfChar(palja.mB);
  const monthRel = relationOf(dayEl, monthEl);
  const getsRyeong = monthEl === dayEl || monthEl === resourceEl;
  const nearBalanced = Math.abs(ratio - 0.5) < 0.05;

  let strongEl = ELEMENTS[0], weakEl = ELEMENTS[0];
  ELEMENTS.forEach((e) => {
    if (scores[e] > scores[strongEl]) strongEl = e;
    if (scores[e] < scores[weakEl]) weakEl = e;
  });
  const zeroEls = ELEMENTS.filter((e) => scores[e] === 0);

  const reasons = buildStrengthReasons({
    dayStem, dayEl, resourceEl, peerEl, ratioPct, label, nearBalanced,
    monthBranch: palja.mB, monthEl, monthRel, getsRyeong,
    strongEl, weakEl, zeroEls, pcts, supportPct: ratioPct,
    peerPct: Math.round((scores[peerEl] / total) * 100),
    resourcePct: Math.round((scores[resourceEl] / total) * 100)
  });

  return {
    label, labelKey: label === "신강" ? "strong" : "weak",
    ratio: Math.round(ratio * 1000) / 1000, ratioPct, nearBalanced,
    supportScore: Math.round(support * 100) / 100, totalScore: Math.round(total * 100) / 100,
    scores: rounded, pcts,
    dayEl, resourceEl, peerEl,
    monthEl, monthRel, getsRyeong, strongEl, weakEl, zeroEls,
    reasons
  };
}

function buildStrengthReasons(d) {
  const { dayStem, dayEl, resourceEl, peerEl, ratioPct, label, nearBalanced,
    monthBranch, monthEl, monthRel, getsRyeong, strongEl, weakEl, zeroEls, pcts } = d;
  const isStrong = label === "신강";
  const dayName = `${dayStem}${ELEMENT_HAN[dayEl]}`;
  const dayNameJa = `${dayStem}${ELEMENT_HAN_JA[dayEl]}`;
  const relJa = { "비겁": "比劫", "식상": "食傷", "재성": "財星", "관성": "官星", "인성": "印星" }[monthRel] || monthRel;
  const nearKo = nearBalanced ? " (중화에 가까운결)" : "";
  const nearJa = nearBalanced ? "（中和に近い）" : "";

  const ko = [
    `일간 ${dayName}${josa(dayEl, "을")} 돕는 비겁(${peerEl})·인성(${resourceEl}) 기운이 ${ratioPct}% — 절반${isStrong ? "을 넘어 신강" : "에 못 미쳐 신약"}${nearKo}이에요.`,
    `월지 ${monthBranch}(${monthEl})는 ${monthRel} — ${getsRyeong ? "계절의 힘을 받는 득령(得令)이에요." : "계절의 힘은 일간을 누르는 쪽이라 득령은 아니에요."}`,
    zeroEls.length
      ? `가장 큰 기운은 ${elKo(strongEl)} ${pcts[strongEl]}%, ${zeroEls.map(elKo).join("·")}는 원국에 없어요.`
      : `가장 큰 기운은 ${elKo(strongEl)} ${pcts[strongEl]}%, 가장 작은 기운은 ${elKo(weakEl)} ${pcts[weakEl]}%예요.`
  ];
  const ja = [
    `日干の${dayNameJa}を助ける比劫（${peerEl === "목" ? "木" : ELEMENT_HAN[peerEl]}）・印星（${ELEMENT_HAN[resourceEl]}）の気が${ratioPct}% — 半分${isStrong ? "を超えて身強" : "に届かず身弱"}${nearJa}です。`,
    `月支の${monthBranch}（${ELEMENT_HAN[monthEl]}）は${relJa} — ${getsRyeong ? "季節の力を受ける得令です。" : "季節の力は日干を抑える側なので得令ではありません。"}`,
    zeroEls.length
      ? `最も大きい気は${elJa(strongEl)} ${pcts[strongEl]}%、${zeroEls.map(elJa).join("・")}は命式にありません。`
      : `最も大きい気は${elJa(strongEl)} ${pcts[strongEl]}%、最も小さい気は${elJa(weakEl)} ${pcts[weakEl]}%です。`
  ];
  return { ko, ja };
}

/* ---------- 5) 용신 — 억부(메인)·조후·통관 + 희신·기신 ---------- */
const SEASON_OF_BRANCH = {
  "寅": "spring", "卯": "spring", "辰": "spring",
  "巳": "summer", "午": "summer", "未": "summer",
  "申": "autumn", "酉": "autumn", "戌": "autumn",
  "亥": "winter", "子": "winter", "丑": "winter"
};
/* 궁통보감(窮通寶鑑) 조후용신 120칸 — 일간(10) × 월지(12, 寅~丑)의 1순위 천간.
 *  이전의 계절 4칸 고정표(봄→화, 여름→수, 가을→수, 겨울→화)를 대신한다. */
const JOHU_MONTHS = ["寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥", "子", "丑"];
const JOHU_120 = {
  "甲": ["丙", "庚", "庚", "癸", "癸", "癸", "庚", "庚", "庚", "庚", "丁", "丁"],
  "乙": ["丙", "丙", "癸", "癸", "癸", "癸", "丙", "癸", "癸", "丙", "丙", "丙"],
  "丙": ["壬", "壬", "壬", "壬", "壬", "壬", "壬", "壬", "甲", "甲", "壬", "壬"],
  "丁": ["甲", "庚", "甲", "甲", "壬", "甲", "甲", "甲", "甲", "甲", "甲", "甲"],
  "戊": ["丙", "丙", "甲", "甲", "壬", "癸", "丙", "丙", "甲", "甲", "丙", "丙"],
  "己": ["丙", "甲", "丙", "癸", "癸", "癸", "丙", "丙", "甲", "丙", "丙", "丙"],
  "庚": ["戊", "丁", "甲", "壬", "壬", "丁", "丁", "丁", "甲", "丁", "丁", "丙"],
  "辛": ["己", "壬", "壬", "壬", "壬", "壬", "壬", "壬", "壬", "壬", "丙", "丙"],
  "壬": ["庚", "戊", "甲", "壬", "癸", "辛", "戊", "甲", "甲", "戊", "戊", "丙"],
  "癸": ["辛", "庚", "丙", "辛", "庚", "庚", "丁", "辛", "辛", "庚", "丙", "丙"]
};
const JOHU_WHY = {
  "목": "기운의 뿌리를 내려 주는", "화": "찬 기운을 데워 주는", "토": "중심을 잡아 주는",
  "금": "메마름을 다스려 결을 세우는", "수": "뜨거움을 식혀 주는"
};
export function johuOf(dayStem, monthBranch) {
  const row = JOHU_120[dayStem];
  const idx = JOHU_MONTHS.indexOf(monthBranch);
  if (!row || idx < 0) return null;
  const char = row[idx];
  return { char, element: elOfChar(char) };
}
const REL_JA = { "비겁": "比劫", "식상": "食傷", "재성": "財星", "관성": "官星", "인성": "印星" };

const HEE_GI = {
  "관성": { hee: "재성", gi: "인성", heeWhy: { ko: "용신을 생해 주는 기운", ja: "用神を生む気" }, giWhy: { ko: "넘치는 쪽을 더 키우는 기운", ja: "あふれる側をさらに強める気" } },
  "식상": { hee: "재성", gi: "인성", heeWhy: { ko: "식상의 기운을 이어받는 기운", ja: "食傷の気を受け継ぐ気" }, giWhy: { ko: "넘치는 쪽을 더 키우는 기운", ja: "あふれる側をさらに強める気" } },
  "재성": { hee: "식상", gi: "비겁", heeWhy: { ko: "재성을 키워 주는 기운", ja: "財星を育てる気" }, giWhy: { ko: "재성을 나눠 먹는 기운", ja: "財星を分け合う気" } },
  "인성": { hee: "비겁", gi: "재성", heeWhy: { ko: "용신을 이어받아 힘을 보태는 기운", ja: "用神を受け継いで力を添える気" }, giWhy: { ko: "용신을 누르는 기운", ja: "用神を抑える気" } },
  "비겁": { hee: "인성", gi: "관성", heeWhy: { ko: "비겁을 낳아 주는 기운", ja: "比劫を生む気" }, giWhy: { ko: "비겁을 누르는 기운", ja: "比劫を抑える気" } }
};

export function computeYongsin(palja, strength) {
  const dayEl = strength.dayEl;
  const { scores, pcts } = strength;
  const isStrong = strength.label === "신강";
  let rel = "";

  if (isStrong) {
    const wealth = relElement(dayEl, "재성");
    const power = relElement(dayEl, "관성");
    const output = relElement(dayEl, "식상");
    const order = scores[strength.resourceEl] > scores[strength.peerEl]
      ? ["재성", "관성", "식상"] : ["관성", "식상", "재성"];
    rel = order.find((r) => scores[relElement(dayEl, r)] > 0.05) || order[0];
    // 위 분기에서 쓰지 않은 변수 정리(오타 방지)
    void wealth; void power; void output;
  } else {
    const wealth = scores[relElement(dayEl, "재성")];
    const power = scores[relElement(dayEl, "관성")];
    const order = wealth > power ? ["비겁", "인성"] : ["인성", "비겁"];
    rel = order.find((r) => scores[relElement(dayEl, r)] > 0.05) || order[0];
  }
  const el = relElement(dayEl, rel);
  const rule = HEE_GI[rel];
  const heeEl = relElement(dayEl, rule.hee);
  const giEl = relElement(dayEl, rule.gi);

  // 억부용신 한 줄 이유
  const phraseKo = {
    "관성": "넘치는 기운을 눌러 주는", "식상": "넘치는 기운을 밖으로 흘려보내는", "재성": "넘치는 기운을 알맞게 쓰게 하는",
    "인성": "부족한 기운을 채워 주는", "비겁": "같은 편에서 힘을 보태는"
  }[rel];
  const phraseJa = {
    "관성": "あふれる気を抑える", "식상": "あふれる気を外へ流す", "재성": "あふれる気を活かして使う",
    "인성": "足りない気を補う", "비겁": "同じ側から力を添える"
  }[rel];
  const dayName = `${palja.dS}${ELEMENT_HAN[dayEl]}`;
  const dayNameJa = `${palja.dS}${ELEMENT_HAN_JA[dayEl]}`;
  const labelKo = isStrong ? "신강" : "신약";
  const labelJa = isStrong ? "身強" : "身弱";
  const eokbuReason = {
    ko: `일간 ${dayName}${josa(dayEl, "이")} ${labelKo}(${strength.ratioPct}%)해요. ${phraseKo} ${rel} ${elKo(el)}${josa(el, "을")} 용신으로 잡았어요.`,
    ja: `日干の${dayNameJa}は${labelJa}（${strength.ratioPct}%）。${phraseJa}${REL_JA[rel]}・${elJa(el)}を用神に取りました。`
  };
  const heeGiReason = {
    ko: `희신은 ${rule.hee} ${elKo(heeEl)} — ${rule.heeWhy.ko}, 기신은 ${rule.gi} ${elKo(giEl)} — ${rule.giWhy.ko}.`,
    ja: `喜神は${REL_JA[rule.hee]}・${elJa(heeEl)}（${rule.heeWhy.ja}）、忌神は${REL_JA[rule.gi]}・${elJa(giEl)}（${rule.giWhy.ja}）です。`
  };

  // 조후용신 — 궁통보감 120칸 표(일간 × 월지)의 1순위 천간
  const season = SEASON_OF_BRANCH[palja.mB] || "spring";
  const johuInfo = johuOf(palja.dS, palja.mB) || { char: "", element: "" };
  const johuEl = johuInfo.element || "";
  const johuChar = johuInfo.char || "";
  const seasonKo = { spring: "봄(寅卯辰)", summer: "여름(巳午未)", autumn: "가을(申酉戌)", winter: "겨울(亥子丑)" }[season];
  const seasonJa = { spring: "春（寅卯辰）", summer: "夏（巳午未）", autumn: "秋（申酉戌）", winter: "冬（亥子丑）" }[season];
  const johuWhyKo = JOHU_WHY[johuEl] || "계절 균형을 맞춰 주는";
  const johuWhyJa = {
    "목": "気の根を下ろす", "화": "冷えを温める", "토": "中心を整える",
    "금": "乾きを整え筋を通す", "수": "熱を冷ます"
  }[johuEl] || "季節のバランスを整える";
  const johuReason = johuChar ? {
    ko: `궁통보감 조후용신 표 기준으로 ${palja.dS}일간 ${palja.mB}월생은 ${johuChar}${elKo(johuEl)} — ${johuWhyKo} 기운을 조후용신으로 봐요.`,
    ja: `窮通宝鑑の調候用神表で ${palja.dS}日干・${palja.mB}月生まれは ${johuChar}${elJa(johuEl)} — ${johuWhyJa}気を調候用神と見ます。`
  } : {
    ko: `${seasonKo} 사주라 조후용신을 계산하지 못했어요.`,
    ja: `${seasonJa}生まれの調候用神を計算できませんでした。`
  };

  // 통관용신 — 두 오행이 맞서는 원국일 때
  const conflicts = [["목", "토"], ["토", "수"], ["수", "화"], ["화", "금"], ["금", "목"]];
  let best = null;
  conflicts.forEach(([ctrl, tgt]) => {
    const shareCtrl = scores[ctrl] / (strength.totalScore || 1);
    const shareTgt = scores[tgt] / (strength.totalScore || 1);
    if (shareCtrl >= 0.12 && shareTgt >= 0.12) {
      const sum = shareCtrl + shareTgt;
      if (!best || sum > best.sum) best = { ctrl, tgt, sum };
    }
  });
  let tonggwan = null;
  if (best) {
    const med = GEN[best.ctrl];
    tonggwan = {
      element: med,
      ctrlEl: best.ctrl,
      targetEl: best.tgt,
      reason: {
        ko: `원국에서 ${elKo(best.ctrl)}과 ${elKo(best.tgt)}${josa(best.tgt, "이")} 맞서요. ${elKo(best.ctrl)}${josa(best.ctrl, "이")} ${elKo(med)}${josa(med, "을")} 거쳐 ${elKo(best.tgt)}${josa(best.tgt, "로")} 이어지면 부딪힘이 부드럽게 풀려요 — 통관용신은 ${elKo(med)}${iko(med)}.`,
        ja: `命式で${elJa(best.ctrl)}と${elJa(best.tgt)}がぶつかっています。${elJa(best.ctrl)}が${elJa(med)}を通って${elJa(best.tgt)}へ流れると衝突がやわらぎます — 通関用神は${elJa(med)}です。`
      }
    };
  } else {
    tonggwan = {
      element: "", ctrlEl: "", targetEl: "", reason: {
        ko: "두 오행이 크게 맞서지 않아 통관용신은 따로 두지 않았어요.",
        ja: "五行が大きくぶつかっていないので、通関用神は別に置きません。"
      }
    };
  }

  return {
    eokbu: { relation: rel, element: el, reason: eokbuReason },
    johu: { element: johuEl, char: johuChar, season, inChartCount: strength ? ((strength.scores[johuEl] || 0) > 0 ? "has" : "none") : "", reason: johuReason },
    tonggwan,
    hee: { relation: rule.hee, element: heeEl },
    gi: { relation: rule.gi, element: giEl },
    heeGiReason
  };
}

/* ---------- 6) 대운·세운·월운 ---------- */
function luckTenGod(dayStem, gz) {
  return {
    gan: tenGodOfStem(dayStem, gz[0] || ""),
    zhi: tenGodOfBranch(dayStem, gz[1] || "")
  };
}

export function computeLuck(ec, dayStem, gender, birthYear) {
  const yun = ec.getYun(gender === "female" ? 0 : 1);
  const startSolar = yun.getStartSolar();
  const daYunRaw = yun.getDaYun(9).slice(1); // index 0 은 대운 시작 전
  const daYun = daYunRaw.map((dy) => {
    const gz = dy.getGanZhi();
    const tg = luckTenGod(dayStem, gz);
    const liuNian = dy.getLiuNian(10).map((ln) => {
      const lgz = ln.getGanZhi();
      const ltg = luckTenGod(dayStem, lgz);
      const months = ln.getLiuYue().map((lm, mi) => {
        const mgz = lm.getGanZhi();
        const mtg = luckTenGod(dayStem, mgz);
        return { month: mi + 1, gz: mgz, gan: mtg.gan, zhi: mtg.zhi };
      });
      return { year: ln.getYear(), age: ln.getAge(), gz: lgz, gan: ltg.gan, zhi: ltg.zhi, months };
    });
    return {
      gz, gan: tg.gan, zhi: tg.zhi,
      startAge: dy.getStartAge(), endAge: dy.getEndAge(),
      startYear: dy.getStartYear(), endYear: dy.getEndYear(),
      liuNian
    };
  });
  return {
    forward: yun.isForward(),
    start: {
      years: yun.getStartYear(), months: yun.getStartMonth(), days: yun.getStartDay(),
      hour: yun.getStartHour(),
      solarYmd: `${startSolar.getYear()}-${String(startSolar.getMonth()).padStart(2, "0")}-${String(startSolar.getDay()).padStart(2, "0")}`,
      solarY: startSolar.getYear(), solarM: startSolar.getMonth(), solarD: startSolar.getDay()
    },
    birthYear,
    daYun
  };
}

/* ---------- 7) 태양시 보정 ---------- */
export function adjustSolarTime(birthDate, birthTime, birthplace) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDate || ""));
  const t = /^(\d{2}):(\d{2})$/.exec(String(birthTime || ""));
  if (!m || !t) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const hh = Number(t[1]), mi = Number(t[2]);
  const offsetMin = birthplace === "kr" ? -30 : 0;
  const dt = new Date(Date.UTC(y, mo - 1, d, hh, mi) + offsetMin * 60000);
  const adj = {
    y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(),
    hh: dt.getUTCHours(), mi: dt.getUTCMinutes(),
    offsetMin,
    changedDate: dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d
  };
  return adj;
}

/* ---------- 8) 전체 만세력 계산 ---------- */
export function computeManseryeok(input) {
  const mode = input.mode === "card" ? "card" : "input";
  const name = String(input.name || "").trim().slice(0, 20);
  const gender = input.gender === "female" ? "female" : "male";
  const timeUnknown = !!input.timeUnknown;

  if (mode === "card") {
    const card = input.palja || {};
    const src = Object.assign({}, card);
    if (timeUnknown) { src.hS = ""; src.hB = ""; }
    const palja = {
      yS: src.yS || "", yB: src.yB || "", mS: src.mS || "", mB: src.mB || "",
      dS: src.dS || "", dB: src.dB || "", hS: timeUnknown ? "" : (src.hS || ""), hB: timeUnknown ? "" : (src.hB || "")
    };
    const desc = describePalja(palja);
    const strength = computeStrength(palja);
    const yongsin = computeYongsin(palja, strength);
    return {
      meta: {
        mode: "card", name, gender, timeUnknown,
        birthDate: "", birthTime: "",
        solar: { on: false, applied: false, birthplace: "", offsetMin: 0, adjusted: null }
      },
      palja, pillars: desc.pillars, dayXunKong: desc.dayXunKong, charCounts: desc.charCounts,
      elementScores: strength.scores, elementPcts: strength.pcts,
      strength, yongsin, luck: null
    };
  }

  // 직접 입력 모드
  if (typeof Solar === "undefined") throw new Error("NO_SOLAR");
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(input.birthDate || ""));
  const tm = /^(\d{2}):(\d{2})$/.exec(String(input.birthTime || ""));
  if (!dm || !tm) throw new Error("BAD_INPUT");
  const y = Number(dm[1]), mo = Number(dm[2]), d = Number(dm[3]);
  const hh = timeUnknown ? 12 : Number(tm[1]);
  const mi = timeUnknown ? 0 : Number(tm[2]);
  const solarOn = !!input.solarOn && !timeUnknown;
  const birthplace = input.birthplace === "jp" ? "jp" : "kr";

  let useY = y, useM = mo, useD = d, useH = hh, useMin = mi;
  let solarMeta = { on: !!input.solarOn, applied: false, birthplace, offsetMin: 0, adjusted: null };
  if (solarOn) {
    const adj = adjustSolarTime(input.birthDate, `${String(hh).padStart(2, "0")}:${String(mi).padStart(2, "0")}`, birthplace);
    useY = adj.y; useM = adj.m; useD = adj.d; useH = adj.hh; useMin = adj.mi;
    solarMeta = {
      on: true, applied: birthplace === "kr", birthplace, offsetMin: adj.offsetMin,
      adjusted: {
        y: adj.y, m: adj.m, d: adj.d, hh: adj.hh, mi: adj.mi, changedDate: adj.changedDate
      }
    };
  }

  const solar = Solar.fromYmdHms(useY, useM, useD, useH, useMin, 0);
  const lunar = solar.getLunar();
  const ec = lunar.getEightChar();
  const palja = {
    yS: ec.getYearGan(), yB: ec.getYearZhi(),
    mS: ec.getMonthGan(), mB: ec.getMonthZhi(),
    dS: ec.getDayGan(), dB: ec.getDayZhi(),
    hS: timeUnknown ? "" : ec.getTimeGan(), hB: timeUnknown ? "" : ec.getTimeZhi()
  };

  const desc = describePalja(palja);
  const strength = computeStrength(palja);
  const yongsin = computeYongsin(palja, strength);
  const luck = computeLuck(ec, palja.dS, gender, y);

  return {
    meta: {
      mode: "input", name, gender, timeUnknown,
      birthDate: `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      birthTime: `${String(hh).padStart(2, "0")}:${String(mi).padStart(2, "0")}`,
      solar: solarMeta
    },
    palja, pillars: desc.pillars, dayXunKong: desc.dayXunKong, charCounts: desc.charCounts,
    elementScores: strength.scores, elementPcts: strength.pcts,
    strength, yongsin, luck
  };
}

/* 공통 상수 재노출(테스트·UI용) */
export { ELEMENTS, ELEMENT_HAN, ELEMENT_HAN_JA, SINSAL_INFO, TEN_GOD_MAP, DI_SHI_MAP, STEMS, BRANCHES, HIDDEN_STEMS };
