/* ============================================================
 * 사주매치 · 「운명이 이끄는 여행」/「運命が導く旅」 계산 모듈 (destiny-core.js v1)
 *  - DOM·Firebase와 무관한 순수 계산만 담는다.
 *  - 원국: lunar-javascript(전역 Solar)로 사주 여덟 글자를 구하고,
 *    오행 분포·신강/신약·억부(抑扶) 용신·부족 오행을 잡는다.
 *    (신강 판정 규칙은 사이트 기존 규칙과 같다 — 비겁+인성이 전체 글자의 절반 이상)
 *  - 월운: 앞으로 12개월의 월간·월지(절기 기준)를 구하고, 월운과 원국의
 *    십신·천간합·육합·삼합·방합·충·도화·홍염·역마·천을귀인·오행 보충으로
 *    '인연운 지수'(0~99)를 매겨 가장 센 달 3개를 고른다.
 *  - 그 달 월운의 오행과 내 사주에 필요한 오행(용신·부족 오행)을 겹쳐
 *    장소 유형(水 바다·해안 / 木 숲·신사 / 火 밤이 화려한 도시 /
 *    土 전통 마을·산성 / 金 번화가·상업지구)을 정하고,
 *    계절과 나라 안배로 도시 풀에서 도시를 고른다.
 * ============================================================ */

import { computeStrength, computeYongsin } from "../manseryeok/manseryeok-calc.js?v=5";

export const ELS = ["목", "화", "토", "금", "수"];
export const EL_HAN = { 목: "木", 화: "火", 토: "土", 금: "金", 수: "水" };
export const EL_KR_READ = { 목: "목", 화: "화", 토: "토", 금: "금", 수: "수" };
export const EL_JA_READ = { 목: "もく", 화: "か", 토: "ど", 금: "こん", 수: "すい" };

const EL = {
  甲: "목", 乙: "목", 寅: "목", 卯: "목",
  丙: "화", 丁: "화", 巳: "화", 午: "화",
  戊: "토", 己: "토", 辰: "토", 戌: "토", 丑: "토", 未: "토",
  庚: "금", 辛: "금", 申: "금", 酉: "금",
  壬: "수", 癸: "수", 亥: "수", 子: "수"
};
const EL_INDEX = { 목: 0, 화: 1, 토: 2, 금: 3, 수: 4 };
const YY = {
  甲: "+", 乙: "-", 丙: "+", 丁: "-", 戊: "+", 己: "-", 庚: "+", 辛: "-", 壬: "+", 癸: "-",
  子: "-", 丑: "-", 寅: "+", 卯: "-", 辰: "+", 巳: "+", 午: "-", 未: "-", 申: "+", 酉: "-", 戌: "+", 亥: "+"
};
/* 생성·극·인성(나를 낳는 기운)·관성(나를 누르는 기운) */
const GEN = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" };
const CTRL = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" };
const MOTHER = { 목: "수", 화: "목", 토: "화", 금: "토", 수: "금" };
const CONTROLLER = { 목: "금", 화: "수", 토: "목", 금: "화", 수: "토" };

/* 지지 본기(정기) 천간 — app.js JIJANGGAN_HAN 의 마지막 글자와 같은 규칙 */
const BRANCH_MAIN = {
  子: "癸", 丑: "己", 寅: "甲", 卯: "乙", 辰: "戊", 巳: "丙",
  午: "丁", 未: "己", 申: "庚", 酉: "辛", 戌: "戊", 亥: "壬"
};

export const CHEONGAN_HAP = { 甲: "己", 己: "甲", 乙: "庚", 庚: "乙", 丙: "辛", 辛: "丙", 丁: "壬", 壬: "丁", 戊: "癸", 癸: "戊" };
export const CHEONGAN_CHUNG = { 甲: "庚", 庚: "甲", 乙: "辛", 辛: "乙", 丙: "壬", 壬: "丙", 丁: "癸", 癸: "丁" };
export const YUKHAP = { 子: "丑", 丑: "子", 寅: "亥", 亥: "寅", 卯: "戌", 戌: "卯", 辰: "酉", 酉: "辰", 巳: "申", 申: "巳", 午: "未", 未: "午" };
export const CHUNG = { 子: "午", 午: "子", 丑: "未", 未: "丑", 寅: "申", 申: "寅", 卯: "酉", 酉: "卯", 辰: "戌", 戌: "辰", 巳: "亥", 亥: "巳" };
const SAMHAP_GROUPS = [["申", "子", "辰"], ["亥", "卯", "未"], ["寅", "午", "戌"], ["巳", "酉", "丑"]];
const BANGHAP_GROUPS = [["寅", "卯", "辰"], ["巳", "午", "未"], ["申", "酉", "戌"], ["亥", "子", "丑"]];
const DOHWA_BY_BRANCH = { 子: "酉", 丑: "午", 寅: "卯", 卯: "子", 辰: "酉", 巳: "午", 午: "卯", 未: "子", 申: "酉", 酉: "午", 戌: "卯", 亥: "子" };
const HONGYEOM = { 甲: "午", 乙: "午", 丙: "寅", 丁: "未", 戊: "辰", 己: "辰", 庚: "戌", 辛: "酉", 壬: "子", 癸: "申" };
const YEOKMA = { 申: "寅", 子: "寅", 辰: "寅", 寅: "申", 午: "申", 戌: "申", 亥: "巳", 卯: "巳", 未: "巳", 巳: "亥", 酉: "亥", 丑: "亥" };
const CHEONEUL = {
  甲: ["丑", "未"], 戊: ["丑", "未"], 庚: ["丑", "未"], 乙: ["子", "申"], 己: ["子", "申"],
  丙: ["亥", "酉"], 丁: ["亥", "酉"], 辛: ["寅", "午"], 壬: ["卯", "巳"], 癸: ["卯", "巳"]
};

export const STEM_KR = { 甲: "갑", 乙: "을", 丙: "병", 丁: "정", 戊: "무", 己: "기", 庚: "경", 辛: "신", 壬: "임", 癸: "계" };
export const BRANCH_KR = { 子: "자", 丑: "축", 寅: "인", 卯: "묘", 辰: "진", 巳: "사", 午: "오", 未: "미", 申: "신", 酉: "유", 戌: "술", 亥: "해" };
/* 干支の音読み（例: 辛丑 = しんちゅう、癸卯 = きぼう） */
export const STEM_JA = { 甲: "こう", 乙: "おつ", 丙: "へい", 丁: "てい", 戊: "ぼ", 己: "き", 庚: "こう", 辛: "しん", 壬: "じん", 癸: "き" };
export const BRANCH_JA = { 子: "し", 丑: "ちゅう", 寅: "いん", 卯: "ぼう", 辰: "しん", 巳: "し", 午: "ご", 未: "び", 申: "しん", 酉: "ゆう", 戌: "じゅつ", 亥: "がい" };

export const ROMANCE_GODS_MALE = ["정재", "편재"];
export const ROMANCE_GODS_FEMALE = ["정관", "편관"];
export function romanceGods(gender) {
  return gender === "female" ? ROMANCE_GODS_FEMALE : ROMANCE_GODS_MALE;
}

/* 십신(十神) 그룹 — 기존 app.js/compat-engine.js 와 같은 규칙 */
export function tenGodGroup(dayEl, otherEl) {
  if (!dayEl || !otherEl) return "";
  const diff = (EL_INDEX[otherEl] - EL_INDEX[dayEl] + 5) % 5;
  return ["비겁", "식상", "재성", "관성", "인성"][diff];
}
/* 정·편이 나뉜 정확한 십신 — 기존 app.js getExactTenGod 와 같은 규칙 */
export function exactTenGod(dayStem, otherChar) {
  if (!dayStem || !otherChar || !EL[dayStem] || !EL[otherChar]) return "";
  const tg = tenGodGroup(EL[dayStem], EL[otherChar]);
  const same = YY[dayStem] === YY[otherChar];
  if (tg === "재성") return same ? "편재" : "정재";
  if (tg === "관성") return same ? "편관" : "정관";
  if (tg === "인성") return same ? "편인" : "정인";
  if (tg === "식상") return same ? "식신" : "상관";
  if (tg === "비겁") return same ? "비견" : "겁재";
  return "";
}

function isSamhap(a, b) {
  return SAMHAP_GROUPS.some(g => g.includes(a) && g.includes(b));
}
function isBanghap(a, b) {
  return BANGHAP_GROUPS.some(g => g.includes(a) && g.includes(b));
}
function pad2(n) { return String(n).padStart(2, "0"); }
function isoUTC(d) { return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }

/* ------------------------------------------------------------
 * 1) 원국 분석 — 오행 분포 · 신강/신약 · 억부 용신 · 부족 오행
 * ------------------------------------------------------------ */
export function analyzePalja(palja, opts = {}) {
  const p = palja || {};
  const chars = [p.yS, p.yB, p.mS, p.mB, p.dS, p.dB, p.hS, p.hB].filter(Boolean);
  const counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  chars.forEach(ch => { const el = EL[ch]; if (el) counts[el]++; });
  const total = chars.length || 8;
  const dayStem = p.dS;
  const dayEl = EL[dayStem];
  const inEl = MOTHER[dayEl];         // 인성
  const childEl = GEN[dayEl];         // 식상
  const jaeEl = CTRL[dayEl];          // 재성
  const gwanEl = CONTROLLER[dayEl];   // 관성

  /* 신강/신약 · 억부 용신 — 상세 만세력·오늘의 운세와 같은 가중 판정·용신을 쓴다.
   *  (지장간 가중 · 월지 1.5배 강약 / 억부 용신) — 실패 시 글자 수 근사로 대체 */
  const mySide = counts[dayEl] + counts[inEl];
  let singang = mySide >= Math.ceil(total / 2);
  let yongEl = singang ? childEl : inEl;
  try {
    const st = computeStrength(p);
    const ys = computeYongsin(p, st);
    singang = st.label === "신강";
    yongEl = (ys && ys.eokbu && ys.eokbu.element) || yongEl;
  } catch (_) {
    const cands = singang ? [childEl, jaeEl, gwanEl] : [inEl, dayEl];
    yongEl = cands[0];
    for (const el of cands) if (counts[el] < counts[yongEl]) yongEl = el;
  }

  const rankedEls = [...ELS].sort((a, b) => counts[a] - counts[b]); // 안정 정렬: 동점이면 목화토금수 순
  const weakestEl = rankedEls[0];
  const strongestEl = rankedEls[rankedEls.length - 1];
  const lackingEls = ELS.filter(e => counts[e] === 0);
  const needEls = [yongEl];
  lackingEls.forEach(e => { if (!needEls.includes(e)) needEls.push(e); });
  if (needEls.length === 1) {
    const second = rankedEls.find(e => e !== yongEl);
    if (second) needEls.push(second);
  }

  /* 부족 오행에서 오는 반대쪽 균형 오행(희신에 가까운 것) */
  const secondEl = needEls[1] || rankedEls.find(e => e !== yongEl) || yongEl;

  return {
    palja: { ...p }, chars, counts, total,
    dayStem, dayBranch: p.dB, dayEl,
    inEl, childEl, jaeEl, gwanEl,
    mySide, singang,
    yongEl, secondEl, needEls, lackingEls, weakestEl, strongestEl,
    rankedEls
  };
}

export function paljaString(palja) {
  const p = palja || {};
  return [p.yS, p.yB, p.mS, p.mB, p.dS, p.dB, p.hS, p.hB].filter(Boolean).join("");
}
export function paljaFromString(str) {
  const s = String(str || "").trim();
  if (!/^[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]{6}([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]{2})?$/.test(s)) return null;
  const p = { yS: s[0], yB: s[1], mS: s[2], mB: s[3], dS: s[4], dB: s[5], hS: "", hB: "" };
  if (s.length === 8) { p.hS = s[6]; p.hB = s[7]; }
  /* 천간 자리에는 천간, 지지 자리에는 지지가 와야 한다 */
  const stem = /^[甲乙丙丁戊己庚辛壬癸]$/, branch = /^[子丑寅卯辰巳午未申酉戌亥]$/;
  if (!stem.test(p.yS) || !branch.test(p.yB) || !stem.test(p.mS) || !branch.test(p.mB) || !stem.test(p.dS) || !branch.test(p.dB)) return null;
  if (p.hS && (!stem.test(p.hS) || !branch.test(p.hB))) return null;
  return p;
}

/* ------------------------------------------------------------
 * 2) 월운 — 앞으로 12개월의 월주(절기 기준) · 시작/끝 날짜
 *    lunar-javascript 전역 Solar 사용 (EightChar.getMonthGan/getMonthZhi)
 * ------------------------------------------------------------ */
function getSolar() {
  const S = (typeof Solar !== "undefined") ? Solar : (typeof globalThis !== "undefined" ? globalThis.Solar : null);
  if (!S) throw new Error("lunar-javascript(Solar)를 불러오지 못했어요.");
  return S;
}
function monthPillarAt(y, m, d, hour = 23) {
  /* 절입(節入) 시각이 하루 안에 있으므로, 그날 23시 기준으로 월주를 읽어 경계 날짜를 맞춘다 */
  const bz = getSolar().fromYmdHms(y, m, d, hour, 0, 0).getLunar().getEightChar();
  return { gan: bz.getMonthGan(), zhi: bz.getMonthZhi() };
}

/* 생년월일(YYYY-MM-DD) + 시각(HH:MM) → 사주 여덟 글자 (기존 compat-engine.computeSaju 와 같은 규칙)
 *  - timeUnknown 이면 시주는 비운다(여섯 글자). 이때 시각은 정오(12:00)로 계산한다. */
export function paljaFromBirthInputs(dob, time, opts = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ""));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = /^(\d{2}):(\d{2})$/.exec(String(time || "12:00")) || [null, "12", "00"];
  const hh = Number(t[1]);
  const bz = getSolar().fromYmdHms(y, mo, d, hh, 0, 0).getLunar().getEightChar();
  const timeUnknown = !!(opts && opts.timeUnknown);
  return {
    yS: bz.getYearGan(), yB: bz.getYearZhi(),
    mS: bz.getMonthGan(), mB: bz.getMonthZhi(),
    dS: bz.getDayGan(), dB: bz.getDayZhi(),
    hS: timeUnknown ? "" : bz.getTimeGan(),
    hB: timeUnknown ? "" : bz.getTimeZhi()
  };
}
export function seasonOfBranch(zhi) {
  if ("寅卯辰".includes(zhi)) return "spring";
  if ("巳午未".includes(zhi)) return "summer";
  if ("申酉戌".includes(zhi)) return "autumn";
  return "winter";
}
export function currentYearMonth(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

/* baseYM("YYYY-MM") 달의 월주부터 12개월(그 달 포함) */
export function monthPillars(baseYM) {
  const mm = /^(\d{4})-(\d{2})$/.exec(String(baseYM || ""));
  if (!mm) return [];
  const by = Number(mm[1]), bm = Number(mm[2]);
  const out = [];
  for (let i = 0; i < 12; i++) {
    const anchor = new Date(Date.UTC(by, bm - 1 + i, 10));
    const y = anchor.getUTCFullYear(), mo = anchor.getUTCMonth() + 1;
    const pil = monthPillarAt(y, mo, 10);
    let start = new Date(anchor.getTime());
    let end = new Date(anchor.getTime());
    for (let k = 0; k < 34; k++) {
      const prev = new Date(start.getTime() - 86400000);
      const q = monthPillarAt(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate());
      if (q.gan === pil.gan && q.zhi === pil.zhi) start = prev; else break;
    }
    for (let k = 0; k < 34; k++) {
      const next = new Date(end.getTime() + 86400000);
      const q = monthPillarAt(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
      if (q.gan === pil.gan && q.zhi === pil.zhi) end = next; else break;
    }
    out.push({
      index: i,
      ym: `${y}-${pad2(mo)}`,
      year: y, month: mo,
      gan: pil.gan, zhi: pil.zhi, pillar: pil.gan + pil.zhi,
      ganEl: EL[pil.gan], zhiEl: EL[pil.zhi],
      season: seasonOfBranch(pil.zhi),
      start: isoUTC(start), end: isoUTC(end)
    });
  }
  return out;
}

/* ------------------------------------------------------------
 * 3) 한 달의 인연운 점수
 * ------------------------------------------------------------ */
const NEXT_KEYS = {
  /* 인연의 별(남: 재성 / 여: 관성)을 월간·월지가 품으면 크게 더한다 */
  ganRomance: { 정재: 26, 편재: 23, 정관: 26, 편관: 23 },
  zhiRomance: { 정재: 20, 편재: 17, 정관: 20, 편관: 17 },
  ganOther: { 식신: 13, 상관: 15, 정인: 8, 편인: 7, 정관: 9, 편관: 8, 정재: 8, 편재: 7, 비견: 4, 겁재: 4 },
  zhiOther: { 식신: 9, 상관: 11, 정인: 6, 편인: 5, 정관: 7, 편관: 6, 정재: 6, 편재: 5, 비견: 3, 겁재: 3 }
};

export function scoreMonth(natal, m, gender) {
  const dayStem = natal.dayStem, dayEl = natal.dayEl, dB = natal.dayBranch;
  const p = natal.palja || {};
  const rGods = romanceGods(gender);
  const factors = [];

  /* ① 월간(천간) 십신 */
  const gGan = exactTenGod(dayStem, m.gan);
  if (rGods.includes(gGan)) factors.push({ key: "ganStar", pts: NEXT_KEYS.ganRomance[gGan] || 24, god: gGan, pos: "gan", kind: "romance" });
  else factors.push({ key: "ganGod", pts: NEXT_KEYS.ganOther[gGan] ?? 4, god: gGan, pos: "gan", kind: "god" });

  /* ② 월지 본기 십신 */
  const mainStem = BRANCH_MAIN[m.zhi];
  const gZhi = exactTenGod(dayStem, mainStem);
  if (rGods.includes(gZhi)) factors.push({ key: "zhiStar", pts: NEXT_KEYS.zhiRomance[gZhi] || 18, god: gZhi, pos: "zhi", kind: "romance", stem: mainStem });
  else factors.push({ key: "zhiGod", pts: NEXT_KEYS.zhiOther[gZhi] ?? 3, god: gZhi, pos: "zhi", kind: "god", stem: mainStem });

  /* ③ 오행 보충 — 월지(11) · 월간(8), 용신이면 +2 */
  [["zhiEl", m.zhiEl, 11], ["ganEl", m.ganEl, 8]].forEach(([k, el, w]) => {
    if (el === natal.yongEl) factors.push({ key: "yong", pts: w + 2, el, pos: k === "zhiEl" ? "zhi" : "gan", kind: "el" });
    else if (natal.needEls.includes(el)) factors.push({ key: "need", pts: w - 2, el, pos: k === "zhiEl" ? "zhi" : "gan", kind: "el" });
  });

  /* ④ 합 · 충 */
  if (CHEONGAN_HAP[dayStem] === m.gan) factors.push({ key: "call", pts: 16, pair: dayStem + m.gan, kind: "hap" });
  else if (CHEONGAN_CHUNG[dayStem] === m.gan) factors.push({ key: "ganChung", pts: -6, pair: dayStem + m.gan, kind: "chung" });

  if (YUKHAP[dB] === m.zhi) factors.push({ key: "heart", pts: 18, pair: dB + m.zhi, kind: "hap" });
  else if (CHUNG[dB] === m.zhi) factors.push({ key: "branchChung", pts: -12, pair: dB + m.zhi, kind: "chung" });
  else if (isSamhap(dB, m.zhi)) factors.push({ key: "triple", pts: 10, pair: dB + m.zhi, kind: "hap" });
  else if (isBanghap(dB, m.zhi)) factors.push({ key: "bang", pts: 8, pair: dB + m.zhi, kind: "hap" });

  /* 다른 지지(연·월·시)와의 육합 — 최대 2개까지 */
  let otherHapPts = 0, otherHapCount = 0;
  [p.yB, p.mB, p.hB].forEach(b => {
    if (!b || otherHapCount >= 2) return;
    if (YUKHAP[b] === m.zhi) { otherHapPts += 4; otherHapCount++; }
  });
  if (otherHapPts) factors.push({ key: "otherHap", pts: otherHapPts, kind: "hap" });

  /* ⑤ 도화 · 홍염 · 역마 · 천을귀인 */
  if (DOHWA_BY_BRANCH[dB] === m.zhi) factors.push({ key: "spark", pts: 8, kind: "charm" });
  if (HONGYEOM[dayStem] === m.zhi) factors.push({ key: "spark2", pts: 6, kind: "charm" });
  if (YEOKMA[p.yB] === m.zhi || YEOKMA[dB] === m.zhi) factors.push({ key: "journey", pts: 6, kind: "travel" });
  if ((CHEONEUL[dayStem] || []).includes(m.zhi)) factors.push({ key: "noble", pts: 5, kind: "noble" });

  const sum = factors.reduce((a, f) => a + f.pts, 0);
  const score = Math.max(1, Math.min(99, Math.round(30 + sum)));

  /* 대표 유형 — 카드 문안과 '운명이 남긴 한 줄'을 고르는 기준 */
  const has = (k) => factors.some(f => f.key === k && f.pts > 0);
  const childEl = natal.childEl;
  let mainType = "calm";
  if (has("call")) mainType = "call";
  else if (has("heart")) mainType = "heart";
  else if (has("ganStar") || has("zhiStar")) mainType = "star";
  else if (has("spark") || has("spark2")) mainType = "spark";
  else if (factors.some(f => (f.key === "ganGod" || f.key === "zhiGod") && (f.god === "식신" || f.god === "상관")) || m.ganEl === childEl || m.zhiEl === childEl) mainType = "bloom";
  else if (has("journey")) mainType = "journey";
  else if (has("yong") || has("need")) mainType = "fill";

  const romanceHit = !!(has("ganStar") || has("zhiStar"));
  return { ...m, ganGod: gGan, zhiGod: gZhi, factors, sum, score, mainType, romanceHit };
}

/* ------------------------------------------------------------
 * 4) 장소 유형 — 그 달 월운 오행 × 내게 필요한 오행
 * ------------------------------------------------------------ */
export function venueElementFor(natal, month) {
  const need = natal.needEls || [];
  /* 1) 월지의 오행이 내게 필요한 오행과 겹치면 → 그 오행의 장소 유형
   * 2) 월간의 오행이 겹치면 → 그 오행
   * 3) 겹치지 않으면 → 용신 오행의 장소 유형 */
  if (need.includes(month.zhiEl)) return { el: month.zhiEl, hit: "zhi", monthEl: month.zhiEl };
  if (need.includes(month.ganEl)) return { el: month.ganEl, hit: "gan", monthEl: month.ganEl };
  return { el: natal.yongEl, hit: "yong", monthEl: month.zhiEl };
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function pickCityForMonth(natal, month, cities, usedIds, usedCountries) {
  const v = venueElementFor(natal, month);
  const venueEl = v.el;
  const unused = cities.filter(c => !usedIds.has(c.id));
  let pool = unused.filter(c => c.el === venueEl);
  let mode = "primary";
  if (!pool.length) { pool = unused.filter(c => (c.tags || []).includes(venueEl)); mode = "tag"; }
  if (!pool.length) { pool = unused.slice(); mode = "any"; }
  if (!pool.length) { pool = cities.filter(c => c.el === venueEl); mode = "reuse"; }
  if (!pool.length) pool = cities.slice();

  const scored = pool.map(c => {
    const seasonHit = (c.seasons || []).includes(month.season);
    let s = mode === "primary" ? 100 : mode === "tag" ? 55 : mode === "any" ? 25 : 40;
    if (seasonHit) s += 30;
    if (!usedCountries.includes(c.country)) s += 12;
    s += hashStr(month.pillar + "|" + c.id) % 11; /* 결정적 안배(난수 아님) */
    return { c, s, seasonHit };
  });
  scored.sort((a, b) => b.s - a.s || cities.indexOf(a.c) - cities.indexOf(b.c));
  const best = scored[0];
  return { city: best.c, venueEl, venueHit: v.hit, seasonHit: best.seasonHit, matchMode: mode };
}

/* ------------------------------------------------------------
 * 5) 12개월 점수 → 인연운이 가장 센 달 3개 + 도시 배정
 * ------------------------------------------------------------ */
export function computeDestiny({ palja, gender = "male", baseYM, cities }) {
  const natal = analyzePalja(palja, { timeUnknown: !(palja && palja.hS) });
  const months = monthPillars(baseYM);
  const scored = months.map(m => scoreMonth(natal, m, gender));
  const sorted = scored.slice().sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.romanceHit !== a.romanceHit) return (b.romanceHit ? 1 : 0) - (a.romanceHit ? 1 : 0);
    return a.index - b.index;
  });
  const usedIds = new Set(), usedCountries = [];
  const top = sorted.slice(0, 3).map((m, i) => {
    const pick = pickCityForMonth(natal, m, cities, usedIds, usedCountries);
    usedIds.add(pick.city.id);
    usedCountries.push(pick.city.country);
    return { ...m, rank: i + 1, city: pick.city, venueEl: pick.venueEl, venueHit: pick.venueHit, seasonHit: pick.seasonHit, matchMode: pick.matchMode };
  });
  return { natal, months: scored, ranked: sorted, top, usedCountries };
}

/* 점수 구성 한 칸 설명용 라벨 (상세 근거 접기 영역에서만 사용) */
export function factorLabel(f) {
  switch (f.key) {
    case "ganStar": return "월간 인연의 별 " + f.god;
    case "zhiStar": return "월지 인연의 별 " + f.god;
    case "ganGod": return "월간 " + f.god;
    case "zhiGod": return "월지 " + f.god;
    case "yong": return "용신 오행 보충(" + EL_HAN[f.el] + ")";
    case "need": return "부족 오행 보충(" + EL_HAN[f.el] + ")";
    case "call": return "천간합(" + f.pair + ")";
    case "ganChung": return "천간충(" + f.pair + ")";
    case "heart": return "일지 육합(" + f.pair + ")";
    case "branchChung": return "일지 충(" + f.pair + ")";
    case "triple": return "일지 삼합(" + f.pair + ")";
    case "bang": return "일지 방합(" + f.pair + ")";
    case "otherHap": return "다른 지지 육합";
    case "spark": return "도화";
    case "spark2": return "홍염";
    case "journey": return "역마(여행의 별)";
    case "noble": return "천을귀인";
    default: return f.key;
  }
}
