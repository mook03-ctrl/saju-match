/* ============================================================
 * 사주매치 · 「2027년, 내게 오는 한 해」 계산·문장 모듈 (seun2027-core.js v1)
 *  - DOM·Firebase와 무관한 순수 계산만 담는다.
 *  - 2027년 세운(丁未)과 1~12월 월건(절기 기준)을 lunar-javascript(Solar)로 구하고,
 *    내 원국(연·월·일·시)의 십성·오행·합충형해로 연 단위 흐름·영역별 카드·달별 문장을 만든다.
 *  - 문장은 원국의 일간·오행 분포·지지 관계에 따라 달라진다.
 *  - 단정적 예언·불안 자극 없이 전통 상징을 완곡하게 풀어 쓴다.
 * ============================================================ */

import { computeStrength, computeYongsin } from "../manseryeok/manseryeok-calc.js?v=5";

export const ELS = ["목", "화", "토", "금", "수"];
export const EL_HAN = { 목: "木", 화: "火", 토: "土", 금: "金", 수: "水" };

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
const GEN = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" };
const CTRL = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" };
const MOTHER = { 목: "수", 화: "목", 토: "화", 금: "토", 수: "금" };
const CONTROLLER = { 목: "금", 화: "수", 토: "목", 금: "화", 수: "토" };

/* 지지 본기(정기) 천간 — app.js JIJANGGAN_HAN 의 마지막 글자와 같은 규칙 */
const BRANCH_MAIN = {
  子: "癸", 丑: "己", 寅: "甲", 卯: "乙", 辰: "戊", 巳: "丙",
  午: "丁", 未: "己", 申: "庚", 酉: "辛", 戌: "戊", 亥: "壬"
};
/* 지장간 — manseryeok-data.js HIDDEN_STEMS 와 같은 국내 통설(정기·중기·여기 순 = JIJANGGAN 역순) */
const HIDDEN = {
  子: ["癸", "壬"], 丑: ["己", "辛", "癸"], 寅: ["甲", "丙", "戊"], 卯: ["乙", "甲"],
  辰: ["戊", "癸", "乙"], 巳: ["丙", "庚", "戊"], 午: ["丁", "己", "丙"], 未: ["己", "乙", "丁"],
  申: ["庚", "壬", "戊"], 酉: ["辛", "庚"], 戌: ["戊", "丁", "辛"], 亥: ["壬", "甲", "戊"]
};

const YUKHAP = { 子: "丑", 丑: "子", 寅: "亥", 亥: "寅", 卯: "戌", 戌: "卯", 辰: "酉", 酉: "辰", 巳: "申", 申: "巳", 午: "未", 未: "午" };
const CHUNG = { 子: "午", 午: "子", 丑: "未", 未: "丑", 寅: "申", 申: "寅", 卯: "酉", 酉: "卯", 辰: "戌", 戌: "辰", 巳: "亥", 亥: "巳" };
const HAE = { 子: "未", 未: "子", 丑: "午", 午: "丑", 寅: "巳", 巳: "寅", 卯: "辰", 辰: "卯", 申: "亥", 亥: "申", 酉: "戌", 戌: "酉" };
const HYUNG_GROUPS = [["寅", "巳", "申"], ["丑", "戌", "未"], ["子", "卯"]];
const SAMHAP = { 수: ["申", "子", "辰"], 목: ["亥", "卯", "未"], 화: ["寅", "午", "戌"], 금: ["巳", "酉", "丑"] };

const TERM_BY_MONTH = ["小寒", "立春", "惊蛰", "清明", "立夏", "芒种", "小暑", "立秋", "白露", "寒露", "立冬", "大雪"];
export const TERM_KO = { 小寒: "소한", 立春: "입춘", 惊蛰: "경칩", 清明: "청명", 立夏: "입하", 芒种: "망종", 小暑: "소서", 立秋: "입추", 白露: "백로", 寒露: "한로", 立冬: "입동", 大雪: "대설" };
export const TERM_JA = { 小寒: "小寒", 立春: "立春", 惊蛰: "啓蟄", 清明: "清明", 立夏: "立夏", 芒种: "芒種", 小暑: "小暑", 立秋: "立秋", 白露: "白露", 寒露: "寒露", 立冬: "立冬", 大雪: "大雪" };

/* ---------- 0) 작은 도구 ---------- */
function getSolar() {
  const S = (typeof Solar !== "undefined") ? Solar : (typeof globalThis !== "undefined" ? globalThis.Solar : null);
  if (!S) throw new Error("lunar-javascript(Solar)를 불러오지 못했어요.");
  return S;
}
function fmt(str, vars) {
  return String(str == null ? "" : str).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
}
function L(o, lang) {
  if (o == null) return "";
  if (typeof o === "string") return o;
  return o[lang] != null ? o[lang] : (o.ko != null ? o.ko : "");
}
function elLabel(el, lang) {
  if (!el) return "";
  return lang === "ja" ? `${EL_HAN[el]}` : `${EL_HAN[el]}(${el})`;
}

/* ---------- 1) 십성 ---------- */
export function tenGodGroup(dayEl, otherEl) {
  if (!dayEl || !otherEl) return "";
  const diff = (EL_INDEX[otherEl] - EL_INDEX[dayEl] + 5) % 5;
  return ["비겁", "식상", "재성", "관성", "인성"][diff];
}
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
function groupOfGod(god) {
  if (god === "비견" || god === "겹재") return "비겁";
  if (god === "식신" || god === "상관") return "식상";
  if (god === "정재" || god === "편재") return "재성";
  if (god === "정관" || god === "편관") return "관성";
  if (god === "정인" || god === "편인") return "인성";
  return "";
}
/* 겹재 → 겁재 오타 방지: exactTenGod 는 '겁재'를 돌려준다 */
function exactTenGodFixed(dayStem, otherChar) {
  return exactTenGod(dayStem, otherChar);
}

/* 한국어 조사 자동 맞춤 — 십성 이름 뒤의 이/가·과/와·은/는·을/를·으로/로 를 받침에 맞게 고친다 */
const GOD_LABELS_KO = ["비견", "겁재", "식신", "상관", "편재", "정재", "편관", "정관", "편인", "정인"];
function kfix(s) {
  let out = String(s == null ? "" : s);
  for (const g of GOD_LABELS_KO) {
    const hasBatchim = (g.charCodeAt(g.length - 1) - 0xAC00) % 28 !== 0;
    const pairs = hasBatchim
      ? [["가", "이"], ["와", "과"], ["는", "은"], ["를", "을"], ["로", "으로"]]
      : [["이", "가"], ["과", "와"], ["은", "는"], ["을", "를"], ["으로", "로"]];
    for (const [from, to] of pairs) {
      out = out.split(g + from).join(g + to);
    }
  }
  return out;
}
function kfmt(str, lang, vars) {
  const s = fmt(str, vars);
  return lang === "ja" ? s : kfix(s);
}

/* ---------- 2) 2027년 세운(丁未)과 월건 ---------- */
export function getYearInfo2027() {
  const S = getSolar();
  const bz = S.fromYmdHms(2027, 6, 15, 12, 0, 0).getLunar().getEightChar();
  const gan = bz.getYearGan(), zhi = bz.getYearZhi();
  let lichun = null;
  try {
    const t = S.fromYmdHms(2027, 6, 15, 12, 0, 0).getLunar().getJieQiTable() || {};
    const s = t["立春"];
    if (s && typeof s.getYear === "function") {
      lichun = { y: s.getYear(), m: s.getMonth(), d: s.getDay(), hh: s.getHour(), mm: s.getMinute() };
    }
  } catch (_) { /* 입춘 시각은 없어도 계산에 지장 없음 */ }
  return { gan, zhi, pillar: gan + zhi, lichun };
}

/* 1월~12월의 대표 월건(그 달 15일 기준, 절기 경계는 그 달의 節入日로 기록) */
export function getMonthPillars2027() {
  const S = getSolar();
  let table = {};
  try { table = S.fromYmdHms(2027, 6, 15, 12, 0, 0).getLunar().getJieQiTable() || {}; } catch (_) { table = {}; }
  const out = [];
  for (let m = 1; m <= 12; m++) {
    const bz = S.fromYmdHms(2027, m, 15, 12, 0, 0).getLunar().getEightChar();
    const gan = bz.getMonthGan(), zhi = bz.getMonthZhi();
    const termZh = TERM_BY_MONTH[m - 1];
    let startDay = 1, startHour = 0, startMinute = 0;
    const ts = table[termZh];
    if (ts && typeof ts.getDay === "function") {
      startDay = ts.getDay(); startHour = ts.getHour(); startMinute = ts.getMinute();
    }
    out.push({ month: m, gan, zhi, pillar: gan + zhi, ganEl: EL[gan], zhiEl: EL[zhi], termZh, startDay, startHour, startMinute });
  }
  return out;
}

/* ---------- 3) 생년월일 → 원국 ---------- */
export function paljaFromBirth(dob, time, opts = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ""));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = /^(\d{2}):(\d{2})$/.exec(String(time || "12:00")) || [null, "12", "00"];
  const hh = Number(t[1]);
  const bz = getSolar().fromYmdHms(y, mo, d, hh, Number(t[2] || 0), 0).getLunar().getEightChar();
  const timeUnknown = !!(opts && opts.timeUnknown);
  return {
    yS: bz.getYearGan(), yB: bz.getYearZhi(),
    mS: bz.getMonthGan(), mB: bz.getMonthZhi(),
    dS: bz.getDayGan(), dB: bz.getDayZhi(),
    hS: timeUnknown ? "" : bz.getTimeGan(),
    hB: timeUnknown ? "" : bz.getTimeZhi()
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
  const stem = /^[甲乙丙丁戊己庚辛壬癸]$/, branch = /^[子丑寅卯辰巳午未申酉戌亥]$/;
  if (!stem.test(p.yS) || !branch.test(p.yB) || !stem.test(p.mS) || !branch.test(p.mB) || !stem.test(p.dS) || !branch.test(p.dB)) return null;
  if (p.hS && (!stem.test(p.hS) || !branch.test(p.hB))) return null;
  return p;
}

/* ---------- 4) 원국 분석 — 오행 분포·신강/신약·용신·부족 오행 ---------- */
export function analyzeNatal(palja) {
  const p = palja || {};
  const chars = [p.yS, p.yB, p.mS, p.mB, p.dS, p.dB, p.hS, p.hB].filter(Boolean);
  const counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  chars.forEach((ch) => { const el = EL[ch]; if (el) counts[el]++; });
  const total = chars.length || 8;
  const dayStem = p.dS;
  const dayEl = EL[dayStem];
  const inEl = MOTHER[dayEl], childEl = GEN[dayEl], jaeEl = CTRL[dayEl], gwanEl = CONTROLLER[dayEl];
  const mySide = counts[dayEl] + counts[inEl];
  /* 신강/신약 · 억부 용신 — 상세 만세력·오늘의 운세와 같은 가중 판정·용신 */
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
  const rankedEls = [...ELS].sort((a, b) => counts[a] - counts[b]);
  const weakestEl = rankedEls[0], strongestEl = rankedEls[rankedEls.length - 1];
  const lackingEls = ELS.filter((e) => counts[e] === 0);
  const needEls = [yongEl];
  lackingEls.forEach((e) => { if (!needEls.includes(e)) needEls.push(e); });
  if (needEls.length === 1) {
    const second = rankedEls.find((e) => e !== yongEl);
    if (second) needEls.push(second);
  }
  return {
    palja: { ...p }, chars, counts, total, dayStem, dayBranch: p.dB, dayEl,
    inEl, childEl, jaeEl, gwanEl, mySide, singang, yongEl, needEls, lackingEls, weakestEl, strongestEl, rankedEls
  };
}

/* ---------- 5) 합·충·형·해·반합 ---------- */
function samhapGroupOf(b) {
  for (const k in SAMHAP) if (SAMHAP[k].includes(b)) return k;
  return null;
}
function pairRel(a, b) {
  if (!a || !b) return null;
  if (a === b) return "겹침";
  if (YUKHAP[a] === b) return "육합";
  if (CHUNG[a] === b) return "충";
  if (HAE[a] === b) return "해";
  if (HYUNG_GROUPS.some((g) => g.includes(a) && g.includes(b))) return "형";
  return null;
}
function positionsOf(palja, lang) {
  const pos = [
    { key: "year", ko: "년지", ja: "年支", char: palja.yB },
    { key: "month", ko: "월지", ja: "月支", char: palja.mB },
    { key: "day", ko: "일지", ja: "日支", char: palja.dB },
    { key: "hour", ko: "시지", ja: "時支", char: palja.hB }
  ].filter((x) => x.char);
  return pos.map((x) => ({ ...x, label: lang === "ja" ? x.ja : x.ko }));
}

/* 세운 未土와 원국 지지의 관계 목록 */
function collectYearRelations(palja, yearZhi) {
  const positions = positionsOf(palja, "ko");
  const branches = positions.map((x) => x.char);
  const branchRels = [];
  positions.forEach((pos) => {
    let type = pairRel(yearZhi, pos.char);
    const grp = samhapGroupOf(yearZhi);
    if (!type && grp && pos.char !== yearZhi && SAMHAP[grp].includes(pos.char)) {
      const third = SAMHAP[grp].find((x) => x !== yearZhi && x !== pos.char);
      const hasThird = branches.includes(third);
      type = hasThird ? "삼합" : "반합";
    }
    if (type) branchRels.push({ type, key: pos.key, ko: pos.ko, ja: pos.ja, branch: pos.char });
  });
  if (branchRels.some((r) => r.type === "삼합")) {
    const pair = [...new Set(branchRels.filter((r) => r.type === "삼합" || r.type === "반합").map((r) => r.branch))];
    branchRels.forEach((r) => {
      if (r.type === "반합" || r.type === "삼합") { r.type = "삼합"; r.pair = pair; }
    });
  }
  const stemPos = [
    { key: "year", ko: "년간", ja: "年干", char: palja.yS },
    { key: "month", ko: "월간", ja: "月干", char: palja.mS },
    { key: "day", ko: "일간", ja: "日干", char: palja.dS },
    { key: "hour", ko: "시간", ja: "時干", char: palja.hS }
  ].filter((x) => x.char);
  const stemRels = [];
  stemPos.forEach((pos) => {
    if (pos.char === "壬") stemRels.push({ type: "합", key: pos.key, ko: pos.ko, ja: pos.ja, char: "壬" });
    else if (pos.char === "癸") stemRels.push({ type: "충", key: pos.key, ko: pos.ko, ja: pos.ja, char: "癸" });
  });
  return { branchRels, stemRels };
}

function pickRel(rels, pref, preferKey) {
  if (preferKey) {
    const onKey = rels.filter((r) => r.key === preferKey);
    for (const t of pref) { const h = onKey.find((r) => r.type === t); if (h) return h; }
  }
  for (const t of pref) { const h = rels.find((r) => r.type === t); if (h) return h; }
  return null;
}

/* 한 달 월지와 원국 지지의 관계 하나 */
function monthRelFor(zhi, positions) {
  const order = ["충", "해", "형", "겹침", "육합", "삼합", "반합"];
  const grp = samhapGroupOf(zhi);
  const found = [];
  positions.forEach((pos) => {
    const b = pos.char;
    let t = pairRel(zhi, b);
    if (!t && grp && b !== zhi && SAMHAP[grp].includes(b)) {
      const third = SAMHAP[grp].find((x) => x !== zhi && x !== b);
      const hasThird = positions.some((p) => p.char === third);
      t = hasThird ? "삼합" : "반합";
    }
    if (t) found.push({ type: t, key: pos.key, ko: pos.ko, ja: pos.ja, b, el: grp });
  });
  const samhapPair = found.filter((f) => f.type === "삼합").map((f) => f.b);
  for (const t of order) {
    const h = found.find((f) => f.type === t);
    if (h) {
      if (h.type === "삼합") h.pair = [...new Set(samhapPair)];
      else if (h.type === "반합") h.el = grp;
      return h;
    }
  }
  return null;
}

/* ---------- 6) 십성 데이터 ---------- */
const GOD_META = {
  비견: {
    ko: { label: "비견", han: "比肩", area: "나·자립", strength: "내 페이스대로 밀고 나가는 힘", care: "고집이 세져 주변의 말이 작게 들리기 쉬워요", action: "큰 결정 전에 한 사람에게 먼저 의논하기", meet: "나와 같은 기운이 나란히 서는 자리 — 내 페이스와 주관이 또렷해지는 힘이에요." },
    ja: { label: "比肩", han: "比肩", area: "自分・自立", strength: "自分のペースで押し進める力", care: "こだわりが強くなり、周りの声が小さく聞こえやすい", action: "大きな決断の前に、一人に相談してみる", meet: "自分と同じ気が並び立つ位置 — 自分のペースと主体性がはっきりする力です。" }
  },
  겁재: {
    ko: { label: "겁재", han: "劫財", area: "경쟁·동료", strength: "새 판을 열고 함께 밀어붙이는 추진력", care: "속도에 비해 지출이 커지거나 마음이 급해지기 쉬워요", action: "큰 지출·약속은 하루 재고한 뒤 결정하기", meet: "나와 같은 기운이지만 음양이 달라, 경쟁 속에서 추진력이 살아나는 자리예요." },
    ja: { label: "劫財", han: "劫財", area: "競争・仲間", strength: "新しい場を開き、一緒に押し進める推進力", care: "勢いに比べて出費が増えたり、気が急ぎやすくなりやすい", action: "大きな出費や約束は一晩置いて決める", meet: "自分と同じ気ですが陰陽が違い、競争の中で推進力が生まれる位置です。" }
  },
  식신: {
    ko: { label: "식신", han: "食神", area: "표현·생산", strength: "꾸준히 만들어 내고 즐기는 여유", care: "편안함에 기대어 해야 할 일을 미루기 쉬워요", action: "작은 결과물 하나를 정해 매주 조금씩 완성하기", meet: "내가 낳은 기운 가운데 음양이 같은 쪽 — 꾸준히 만들어 내고 즐기는 힘이에요." },
    ja: { label: "食神", han: "食神", area: "表現・生産", strength: "こつこつ作り出し、楽しむ余裕", care: "居心地のよさに甘えて、やるべきことを先延ばしにしやすい", action: "小さな成果物を一つ決めて、毎週少しずつ仕上げる", meet: "自分が生んだ気のうち陰陽が同じ側 — こつこつ作り出して楽しむ力です。" }
  },
  상관: {
    ko: { label: "상관", han: "傷官", area: "표현·변화", strength: "생각과 말을 재치 있게 밖으로 표현하는 힘", care: "말이 앞서거나 세부를 거칠게 넘기기 쉬워요", action: "말로 한 것은 글로 한 번 더 정리하기", meet: "내가 낳은 기운 가운데 음양이 다른 쪽 — 생각과 말을 재치 있게 밖으로 드러내는 힘이에요." },
    ja: { label: "傷官", han: "傷官", area: "表現・変化", strength: "考えと言葉を機知に富んで外へ表す力", care: "言葉が先走ったり、細部を粗く済ませやすくなりやすい", action: "口にしたことは文章でもう一度整理する", meet: "自分が生んだ気のうち陰陽が違う側 — 考えと言葉を機知に富んで外へ表す力です。" }
  },
  편재: {
    ko: { label: "편재", han: "偏財", area: "기회·활동", strength: "넓게 기회를 보고 움직이는 활동력", care: "벌이는 넓은데 관리가 느슨해지기 쉬워요", action: "들어오고 나가는 돈을 한 장부에 적기", meet: "내가 다스리는 기운 가운데 음양이 같은 쪽 — 넓게 기회를 보고 움직이는 활동력이에요." },
    ja: { label: "偏財", han: "偏財", area: "機会・活動", strength: "広く機会を見て動く活動力", care: "広げるのは得意でも、管理がゆるくなりやすい", action: "入ってくるお金と出ていくお金を一つの帳簿に書く", meet: "自分が治める気のうち陰陽が同じ側 — 広く機会を見て動く活動力です。" }
  },
  정재: {
    ko: { label: "정재", han: "正財", area: "재물·관리", strength: "현실을 차곡차곡 챙기고 관리하는 힘", care: "성과에 매여 여유를 잃기 쉬워요", action: "올해 목표를 숫자 하나로 정해 매달 확인하기", meet: "내가 다스리는 기운 가운데 음양이 다른 쪽 — 현실을 차곡차곡 챙기고 관리하는 힘이에요." },
    ja: { label: "正財", han: "正財", area: "財産・管理", strength: "現実をコツコツ整えて管理する力", care: "成果に気を取られて余裕を失いやすい", action: "今年の目標を一つの数字で決め、毎月確かめる", meet: "自分が治める気のうち陰陽が違う側 — 現実をコツコツ整えて管理する力です。" }
  },
  편관: {
    ko: { label: "편관", han: "偏官", area: "도전·직책", strength: "어려운 일도 맡아 해내는 단단한 책임감", care: "긴장을 오래 품어 마음이 지치기 쉬워요", action: "일과 쉼의 경계를 시간표로 나눠 두기", meet: "나를 누르는 기운 가운데 음양이 같은 쪽 — 어려운 일도 맡아 해내는 단단한 책임감이에요." },
    ja: { label: "偏官", han: "偏官", area: "挑戦・役職", strength: "難しい仕事も引き受けてやり遂げる確かな責任感", care: "緊張を長く抱えて、心が疲れやすい", action: "仕事と休みの境目を時間割で区切っておく", meet: "自分を抑える気のうち陰陽が同じ側 — 難しい仕事も引き受けてやり遂げる責任感です。" }
  },
  정관: {
    ko: { label: "정관", han: "正官", area: "책임·명예", strength: "규칙과 질서 속에서 신뢰를 쌓는 힘", care: "기대에 맞추느라 스스로를 옥죄기 쉬워요", action: "올해 지킬 기준 세 가지를 적어 두기", meet: "나를 누르는 기운 가운데 음양이 다른 쪽 — 규칙과 질서 속에서 신뢰를 쌓는 힘이에요." },
    ja: { label: "正官", han: "正官", area: "責任・名誉", strength: "決まりと秩序の中で信頼を積み上げる力", care: "期待に応えようと自分を追い込みやすい", action: "今年守る基準を三つ書き留めておく", meet: "自分を抑える気のうち陰陽が違う側 — 決まりと秩序の中で信頼を積み上げる力です。" }
  },
  편인: {
    ko: { label: "편인", han: "偏印", area: "공부·탐구", strength: "남다른 관점으로 깊이 파고드는 힘", care: "생각이 길어져 행동이 늦어지기 쉬워요", action: "떠오른 계획 하나를 오늘 작은 행동으로 옮기기", meet: "나를 낳아 주는 기운 가운데 음양이 같은 쪽 — 남다른 시선으로 깊이 파고드는 힘이에요." },
    ja: { label: "偏印", han: "偏印", area: "学び・探究", strength: "人と違う視点で深く掘り下げる力", care: "考えが長引いて、行動が遅くなりやすい", action: "浮かんだ計画を一つ、今日小さな行動に移す", meet: "自分を生み育てる気のうち陰陽が同じ側 — 違った目線で深く掘り下げる力です。" }
  },
  정인: {
    ko: { label: "정인", han: "正印", area: "배움·돌봄", strength: "배움과 문서, 주변의 도움으로 자라는 힘", care: "기다리다 때를 놓치기 쉬워요", action: "배운 것을 일주일에 한 번 정리해 기록하기", meet: "나를 낳아 주는 기운 가운데 음양이 다른 쪽 — 배움과 문서, 주변의 도움으로 자라는 힘이에요." },
    ja: { label: "正印", han: "正印", area: "学び・思いやり", strength: "学びや書類、周りの助けによって伸びる力", care: "待っているうちに機会を逃しやすい", action: "学んだことを週に一度まとめて記録する", meet: "自分を生み育てる気のうち陰陽が違う側 — 学びや書類、周りの助けで伸びる力です。" }
  }
};

/* 연 단위 흐름 — 丁火가 未土를 낳아 십성이 다음 단계로 이어지는 5가지 결 */
const THEME = {
  "비겁>식상": {
    title: { ko: "힘이 표현과 결실로 나아가는 해", ja: "力が表現と実りへ向かう年" },
    hookTail: { ko: "모은 힘이 표현과 새 시도로 터져 나와요.", ja: "ためた力が、表現と新しい挑戦になってあふれ出ます。" },
    sentence: { ko: "안에서 모은 힘을 밖으로 꺼내는 한 해 — 작은 시도가 다음 문을 열어요.", ja: "内にためた力を外へ出す一年 — 小さな挑戦が次の扉を開きます。" },
    area: { ko: "힘이 표현과 결실로 나아가는 결", ja: "力が表現と実りへ向かう流れ" }
  },
  "식상>재성": {
    title: { ko: "재능이 소득이 되는 해", ja: "才能が収入に変わる年" },
    hookTail: { ko: "밖으로 꺼낸 재능이 차곡차곡 소득이 되어요.", ja: "外に出した才能が、コツコツと収入になっていきます。" },
    sentence: { ko: "표현과 재능을 현실의 그릇에 담는 한 해 — 꾸준히 남긴 기록이 2027년의 가장 큰 자산이 돼요.", ja: "表現と才能を現実の器に注ぐ一年 — コツコツ残した記録が2027年の最大の財産になります。" },
    area: { ko: "재능이 소득으로 이어지는 결", ja: "才能が収入へつながる流れ" }
  },
  "재성>관성": {
    title: { ko: "성과가 자리로 이어지는 해", ja: "成果が立場につながる年" },
    hookTail: { ko: "쌓은 성과가 자리와 신뢰로 이어져요.", ja: "積み上げた成果が、立場と信頼につながります。" },
    sentence: { ko: "쌓은 성과를 신뢰와 자리로 바꾸는 한 해 — 맡은 일에 이름을 남길수록 길이 열려요.", ja: "積み上げた成果を信頼と立場に変える一年 — 任された仕事に名を残すほど道が開けます。" },
    area: { ko: "성과가 자리와 신뢰로 이어지는 결", ja: "成果が立場と信頼へつながる流れ" }
  },
  "관성>인성": {
    title: { ko: "책임이 배움과 성장으로 이어지는 해", ja: "責任が学びと成長につながる年" },
    hookTail: { ko: "맡은 책임이 배움과 성장으로 이어져요.", ja: "引き受けた責任が、学びと成長につながります。" },
    sentence: { ko: "맡은 책임을 배움과 성장으로 바꾸는 한 해 — 배우고 정리한 만큼 단단해져요.", ja: "任された責任を学びと成長に変える一年 — 学んで整理した分だけ強くなれます。" },
    area: { ko: "책임이 배움으로 이어지는 결", ja: "責任が学びへつながる流れ" }
  },
  "인성>비겁": {
    title: { ko: "받은 힘이 내 편이 되는 해", ja: "受けた力が自分の味方になる年" },
    hookTail: { ko: "받은 도움이 내 힘으로 차올라요.", ja: "受けた助けが、自分の力として満ちてきます。" },
    sentence: { ko: "받은 도움을 내 힘으로 바꾸는 한 해 — 배운 것을 직접 해 보며 나의 것으로 만들어요.", ja: "受けた助けを自分の力に変える一年 — 学んだことを実際にやってみて、自分のものにしていきます。" },
    area: { ko: "받은 도움이 내 힘으로 차오르는 결", ja: "受けた助けが自分の力へ変わる流れ" }
  }
};
const GROUP_NEXT = { 비겁: "식상", 식상: "재성", 재성: "관성", 관성: "인성", 인성: "비겁" };
function themeKeyOf(group1, group2) {
  if (THEME[`${group1}>${group2}`]) return `${group1}>${group2}`;
  if (GROUP_NEXT[group1] === group2) return `${group1}>${group2}`;
  return "식상>재성";
}
function themeBadge(g1, g2, group1, group2, lang) {
  const l1 = GOD_META[g1] ? GOD_META[g1][lang].label : g1;
  const l2 = GOD_META[g2] ? GOD_META[g2][lang].label : g2;
  const ko = lang !== "ja";
  if (group1 === "식상" && group2 === "재성") {
    if (ko) return g1 === "상관" ? "상관생재(傷官生財)" : "식신생재(食神生財)";
    return g1 === "상관" ? "傷官生財" : "食神生財";
  }
  if (group1 === "재성" && group2 === "관성") return ko ? "재생관(財生官)" : "財生官";
  if (group1 === "관성" && group2 === "인성") {
    if (g1 === "편관") return ko ? "살인상생(殺印相生)" : "殺印相生";
    return ko ? "관인상생(官印相生)" : "官印相生";
  }
  return `${l1} → ${l2}`;
}

/* 관계 문장 — 세운 未土가 원국과 만나는 자리 (categorías 공통) */
const REL_TIE = {
  충: {
    ko: "원국 {pos}의 {b}와 未土가 沖을 이뤄 — 오던 흐름이 한 번 뒤집히며 자리를 바꾸기 쉬우니, 서두르지 않고 흐름을 보며 움직이면 좋아요.",
    ja: "命式の{pos}「{b}」と未土が沖をなし — これまでの流れが一度ひっくり返って場所を移しやすいので、急がず流れを見ながら動くとよいでしょう。"
  },
  해: {
    ko: "원국 {pos}의 {b}와 未土가 害를 이뤄 — 가까운 사이일수록 서운함을 삼키지 말고 말로 한 번 더 확인해 보세요.",
    ja: "命式の{pos}「{b}」と未土が害をなし — 近い間柄ほどわだかまりをため込まず、言葉でもう一度確かめてみてください。"
  },
  형: {
    ko: "원국 {pos}의 {b}와 未土가 刑을 이뤄 — 서로 기대는 만큼 조율이 필요한 자리예요. 작은 약속부터 맞춰 가면 풀려요.",
    ja: "命式の{pos}「{b}」と未土が刑をなし — 互いに寄りかかる分だけ調整が必要な位置です。小さな約束から合わせていくとほどけます。"
  },
  육합: {
    ko: "원국 {pos}의 {b}와 未土가 六合을 이뤄 — 사람과 일이 부드럽게 맞물리는 자리예요.",
    ja: "命式の{pos}「{b}」と未土が六合をなし — 人と仕事がやわらかくかみ合う位置です。"
  },
  반합: {
    ko: "원국 {pos}의 {b}와 未土가 半合을 이뤄 — 木 기운이 모여 생각과 계획이 자라는 자리예요.",
    ja: "命式の{pos}「{b}」と未土が半合をなし — 木の気が集まり、考えや計画が育つ位置です。"
  },
  삼합: {
    ko: "원국의 {b1}·{b2}와 未土가 三合을 이뤄 — 木 기운이 한데 모여 크게 자라는 자리예요.",
    ja: "命式の{b1}・{b2}と未土が三合をなし — 木の気が一つに集まり、大きく育つ位置です。"
  },
  겹침: {
    ko: "원국 {pos}의 {b}와 세운 未土가 겹쳐 — 같은 결이 한 번 더 힘을 받는 자리예요.",
    ja: "命式の{pos}「{b}」と今年の未土が重なり — 同じ性質がもう一度強まる位置です。"
  },
  none: {
    ko: "원국의 지지와 未土 사이에 큰 合·沖은 없어 — 세운의 결이 잔잔하게 얹히는 편이에요.",
    ja: "命式の地支と未土の間に大きな合・沖はなく — 今年の流れは穏やかに重なる方です。"
  }
};
const STEM_TIE = {
  합: {
    ko: "원국 {pos}의 壬과 丁이 干合을 이뤄 — 사람과 인연이 매듭지어지는 자리예요.",
    ja: "命式の{pos}「壬」と丁が干合をなし — 人とのご縁が結ばれる位置です。"
  },
  충: {
    ko: "원국 {pos}의 癸와 丁이 沖을 이뤄 — 생각과 현실이 맞부딪히며 방향을 다시 잡기 쉬운 자리예요.",
    ja: "命式の{pos}「癸」と丁が沖をなし — 考えと現実がぶつかり、方向を選び直しやすい位置です。"
  }
};
const REL_NONE = {
  ko: "원국의 여덟 글자와 未土 사이에 큰 合·沖은 없어 — 세운의 결이 잔잔하게 얹히는 편이에요.",
  ja: "命式の八文字と未土の間に大きな合・沖はなく — 今年の流れは穏やかに重なる方です。"
};
const REL_SHORT = {
  해: { ko: "원국 {pos}의 {b}와 害 — 서운함은 그때그때 말로 풀기", ja: "命式の{pos}「{b}」と害 — わだかまりはその都度言葉で解く" },
  충: { ko: "원국 {pos}의 {b}와 沖 — 변화가 와도 한 박자 두고 움직이기", ja: "命式の{pos}「{b}」と沖 — 変化が来ても一拍おいて動く" },
  형: { ko: "원국 {pos}의 {b}와 刑 — 약속과 역할을 먼저 맞춰 두기", ja: "命式の{pos}「{b}」と刑 — 約束と役割を先に合わせておく" }
};
const MONTH_REL = {
  충: { ko: "원국 {pos}의 {b}와 沖이라 흐름이 한 번 바뀌며 자리를 옮기기 쉬워요.", ja: "命式の{pos}「{b}」と沖 — 流れが一度変わり、場所を移しやすいでしょう。" },
  해: { ko: "원국 {pos}의 {b}와 害 — 서운함은 쌓기 전에 말로 풀어 보세요.", ja: "命式の{pos}「{b}」と害 — わだかまりはため込まず、言葉で解いてみてください。" },
  형: { ko: "원국 {pos}의 {b}와 刑 — 서로 맞춰 가는 조율이 필요해요.", ja: "命式の{pos}「{b}」と刑 — 互いに合わせる調整が必要です。" },
  육합: { ko: "원국 {pos}의 {b}와 六合 — 사람과 일이 부드럽게 엮여요.", ja: "命式の{pos}「{b}」と六合 — 人と仕事がやわらかく結びつきます。" },
  반합: { ko: "원국 {pos}의 {b}와 半合 — {el} 기운이 모여요.", ja: "命式の{pos}「{b}」と半合 — {el}の気が集まります。" },
  삼합: { ko: "원국 {b1}·{b2}와 三合 — {el} 기운이 크게 모여요.", ja: "命式の{b1}・{b2}と三合 — {el}の気が大きく集まります。" },
  겹침: { ko: "원국 {pos}의 {b}와 겹쳐 같은 결이 한 번 더 힘을 받아요.", ja: "命式の{pos}「{b}」と重なり、同じ性質がもう一度強まります。" }
};

/* 영역별 문장에 들어가는 '무엇에 힘이 실리는지' 말 */
const DOMAIN = {
  money: { ko: "재물의 흐름", ja: "お金の流れ" },
  work: { ko: "일의 흐름", ja: "仕事の流れ" },
  love: { ko: "인연의 흐름", ja: "ご縁の流れ" },
  health: { ko: "몸과 마음의 리듬", ja: "心と体のリズム" },
  relation: { ko: "가족과 가까운 사람과의 관계", ja: "家族や近い人との関係" },
  move: { ko: "자리를 옮기는 일", ja: "移動や旅の場面" }
};
const EL_TIE = {
  both: {
    ko: "올해의 火·土는 내 사주에 모자랐던 기운과 딱 맞아, {domain}에 힘이 한층 살아나요.",
    ja: "今年の火・土は、命式に足りなかった気とぴったり合い、{domain}に力が一層わいてきます。"
  },
  one: {
    ko: "올해 들어오는 {els}가 내게 필요한 기운과 맞닿아, {domain}에 힘을 보태 줘요.",
    ja: "今年入ってくる{els}が、自分に必要な気と重なり、{domain}を支えてくれます。"
  },
  heavy: {
    ko: "다만 火·土가 내 사주에 이미 넉넉한 편이라, {domain}에서는 더하기보다 덜어 내고 정리할 때 잘 풀려요.",
    ja: "ただし火・土はすでに命式に十分ある方なので、{domain}では足すより減らして整えるとよく運びます。"
  },
  light: {
    ko: "올해의 火·土는 내게 꼭 필요하던 기운은 아니지만, {domain}에 새로운 자극과 시야를 더해 줘요.",
    ja: "今年の火・土は必ずしも必要な気ではありませんが、{domain}に新しい刺激と視野を加えてくれます。"
  }
};

/* ---------- 7) 영역별 카테고리 6장 ---------- */
const CAT_TITLES = {
  money: { icon: "💰", ko: "금전·재물", ja: "お金・財運" },
  work: { icon: "💼", ko: "일·직업", ja: "仕事・キャリア" },
  love: { icon: "💗", ko: "연애·결혼", ja: "恋愛・結婚" },
  health: { icon: "🌿", ko: "건강", ja: "健康" },
  relation: { icon: "🤝", ko: "관계·가족", ja: "人間関係・家族" },
  move: { icon: "🧭", ko: "이동·여행", ja: "移動・旅行" }
};
const CAT_TEXT = {
  money: {
    flow: {
      summary: { ko: "말과 재능이 소득으로 이어지고, 들어온 돈을 챙기는 감각이 살아나는 해", ja: "言葉や才能が収入につながり、入ってきたお金を育てる感覚が目覚める年" },
      line: { ko: "丁火 {g1}에서 未土 {g2}로 흐르며, 꺼내 보인 재능과 아이디어에 현실의 값이 붙는 흐름이에요.", ja: "丁火の{g1}から未土の{g2}へ流れ、外に出した才能やアイデアに現実の値がついていく流れです。" },
      action: { ko: "올해 들어오는 수입·지출을 한 장부에 적고, 달마다 마지막 날에 숫자로 확인하기", ja: "今年の収入と支出を一つの家計簿に書き、毎月末に数字で確かめる" }
    },
    direct: {
      summary: { ko: "재물의 문이 넓게 열리고, 기회를 어떻게 고르느냐에 따라 그릇이 달라지는 해", ja: "お金の扉が広く開き、機会の選び方しだいで器が変わる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 재성과 관성으로 나란히 들어와, 돈과 자리가 서로를 밀어 주는 흐름이에요.", ja: "丁火の{g1}と未土の{g2}が財星と官星として並び入り、お金と立場が互いを押し上げる流れです。" },
      action: { ko: "올해 꼭 지킬 돈의 목표 하나를 숫자로 정하고, 분기마다 한 번 점검하기", ja: "今年守りたいお金の目標を一つ、数字で決めて四半期ごとに点検する" }
    },
    spend: {
      summary: { ko: "벌이는 만큼 나가는 지출이 함께 커지기 쉬워, 그릇을 정해 두면 좋은 해", ja: "稼ぐ分だけ出ていくお金も増えやすいので、器を決めておくとよい年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 들어와 활동과 씀씀이가 함께 늘기 쉬운 해예요.", ja: "丁火の{g1}と未土の{g2}が入り、活動と出費が一緒に増えやすい年です。" },
      action: { ko: "고정 지출과 즉흥 지출을 나눠 적고, 큰 지출은 하루 뒤에 다시 결정하기", ja: "固定費と衝動的な出費を分けて書き、大きな出費は一日置いて決め直す" }
    },
    duty: {
      summary: { ko: "자리와 책임이 먼저 서고, 재물은 그 뒤를 따라오는 해", ja: "立場と責任が先に立ち、お金はその後からついてくる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 책임과 배움의 자리로 들어와, 맡은 일이 소득의 바탕이 되는 해예요.", ja: "丁火の{g1}と未土の{g2}が責任と学びの位置に入り、任された仕事が収入の土台になる年です。" },
      action: { ko: "올해 남길 실적 하나를 정해 기록이나 문서로 남기기", ja: "今年残したい実績を一つ決めて、記録や書類に残す" }
    },
    prepare: {
      summary: { ko: "배움과 준비에 씀이 먼저이고, 수익은 천천히 따라오는 해", ja: "学びと準備に使うお金が先に立ち、収入はゆっくり後からついてくる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 들어와, 학업이나 준비에 시간을 들이는 만큼 뒤에 결실이 따라오는 해예요.", ja: "丁火の{g1}と未土の{g2}が入り、学びや準備に時間をかけた分だけ後から実りがついてくる年です。" },
      action: { ko: "올해 배우고 싶은 것 하나를 정해 매달 정해진 금액을 따로 떼어 두기", ja: "今年学びたいことを一つ決めて、毎月決まった額をそのために分けておく" }
    }
  },
  work: {
    output: {
      summary: { ko: "내 생각과 재능을 업무로 드러내는 해 — 표현이 곧 실적이 돼요", ja: "自分の考えと才能を仕事で表す年 — 表現がそのまま実績になります" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 식상의 자리로 들어와, 아이디어를 말과 글로 꺼내 보일수록 일이 풀리는 해예요.", ja: "丁火の{g1}と未土の{g2}が食傷の位置に入り、アイデアを言葉や文章にして示すほど仕事が進む年です。" },
      action: { ko: "올해 맡고 싶은 일 하나를 골라 상반기 안에 작은 결과물로 남기기", ja: "今年やってみたい仕事を一つ選び、上半期のうちに小さな成果物として残す" }
    },
    wealth: {
      summary: { ko: "성과가 숫자로 드러나고 실무 감각이 빛나는 해", ja: "成果が数字として表れ、実務の感覚が光る年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 재성의 자리로 들어와, 맡은 일의 결과가 눈에 보이는 숫자로 드러나는 해예요.", ja: "丁火の{g1}と未土の{g2}が財星の位置に入り、任された仕事の結果が目に見える数字になる年です。" },
      action: { ko: "분기별 목표 하나를 숫자로 정해 매달 진척을 적기", ja: "四半期ごとの目標を一つ数字で決め、毎月の進み具合を書き留める" }
    },
    duty: {
      summary: { ko: "맡은 자리와 책임이 또렷해지고 신뢰가 쌓이는 해", ja: "任された立場と責任がはっきりし、信頼が積み上がる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 관성의 자리로 들어와, 규칙과 책임을 챙길수록 자리가 단단해지는 해예요.", ja: "丁火の{g1}と未土の{g2}が官星の位置に入り、決まりと責任を大切にするほど立場がしっかりする年です。" },
      action: { ko: "올해 지킬 업무 기준 세 가지를 적어 책상이나 메모에 붙여 두기", ja: "今年守りたい仕事の基準を三つ書き、机やメモに貼っておく" }
    },
    study: {
      summary: { ko: "배움과 문서, 자격의 결실이 쌓이는 해", ja: "学びや書類、資格の実りが積み上がる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 인성의 자리로 들어와, 배우는 일이 곧 경력의 바탕이 되는 해예요.", ja: "丁火の{g1}と未土の{g2}が印星の位置に入り、学ぶことがそのまま経歴の土台になる年です。" },
      action: { ko: "올해 마무리할 공부나 자격 하나를 정해 일정표에 넣기", ja: "今年やり切る勉強や資格を一つ決めて、予定表に書き込む" }
    },
    peer: {
      summary: { ko: "동료와 나란히 서거나 새 역할을 도맡는 해", ja: "仲間と肩を並べたり、新しい役割を任されたりする年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 비겁의 자리로 들어와, 팀 안에서 내 역할이 또렷해지고 함께 움직이는 일이 늘어요.", ja: "丁火の{g1}と未土の{g2}が比劫の位置に入り、チームの中で自分の役割がはっきりして、一緒に動くことが増える年です。" },
      action: { ko: "팀에서 맡을 역할 하나를 먼저 말로 꺼내 분담을 정하기", ja: "チームで担いたい役割を一つ、先に言葉にして分担を決める" }
    }
  },
  love: {
    star: {
      summary: { ko: "인연의 기운이 또렷해지는 해 — 한 사람과의 깊이가 더해지는 흐름", ja: "ご縁の気がはっきりしてくる年 — 一人との深さが増していく流れ" },
      line: { ko: "丁火 {g1}과 未土 {g2} 가운데 인연을 뜻하는 {star}이 들어와, 마음이 향하는 자리가 분명해지는 해예요.", ja: "丁火の{g1}と未土の{g2}のうち、ご縁を表す{star}が入り、心が向く先がはっきりする年です。" },
      action: { ko: "마음이 가는 사람에게는 짧은 안부를 일주일에 한 번 꾸준히 건네기", ja: "気になる人には、短い挨拶を週に一度、こつこつ送ってみる" }
    },
    rival: {
      summary: { ko: "내 자리를 지키려는 마음이 앞서기 쉬워, 비교보다 대화가 중요한 해", ja: "自分の位置を守りたい気持ちが先立ちやすいので、比べるより対話が大切な年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 비겁으로 들어와, 가까운 사이에서도 서로의 자리를 의식하며 신경전이 생기기 쉬운 해예요.", ja: "丁火の{g1}と未土の{g2}が比劫として入り、近い間柄でも互いの位置を気にして張り合いになりやすい年です。" },
      action: { ko: "기분이 상한 일은 그날 안에 “나는 이렇게 느꼈어”라고 한 번만 말해 두기", ja: "気に障ったことはその日のうちに「私はこう感じた」と一度だけ伝えておく" }
    },
    express: {
      summary: { ko: "표현이 마음을 여는 해 — 먼저 다가가는 쪽이 인연을 부르는 흐름", ja: "表現が心を開く年 — 先に歩み寄る方がご縁を呼ぶ流れ" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 식상으로 들어와, 마음을 말과 행동으로 드러낼수록 인연이 가까워지는 해예요.", ja: "丁火の{g1}と未土の{g2}が食傷として入り、気持ちを言葉と行動で表すほどご縁が近づく年です。" },
      action: { ko: "좋다고 느낀 순간을 한 줄 메시지로 남겨 보내 보기", ja: "いいと感じた瞬間を、一言のメッセージにして送ってみる" }
    },
    inner: {
      summary: { ko: "마음이 안으로 깊어지는 해 — 서두르기보다 오래 보며 알아 가는 흐름", ja: "心が内へ深まる年 — 急がず、長く見ながら知っていく流れ" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 인성으로 들어와, 마음이 깊어지고 상대를 천천히 알아 가게 되는 해예요.", ja: "丁火の{g1}と未土の{g2}が印星として入り、気持ちが深まり、相手をゆっくり知っていく年です。" },
      action: { ko: "궁금한 것을 질문 세 개로 정해, 대화에서 하나씩 물어보기", ja: "知りたいことを質問三つにまとめ、会話の中で一つずつ聞いてみる" }
    },
    steady: {
      summary: { ko: "관계의 속도가 정돈되며, 한 사람을 더 오래 들여다보게 되는 해", ja: "関係のペースが整い、一人をより長く見つめるようになる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 들어와, 관계의 속도보다 방향을 살피게 되는 해예요.", ja: "丁火の{g1}と未土の{g2}が入り、関係の速さより向かう先を見つめる年です。" },
      action: { ko: "소중한 사람과 올해 함께 하고 싶은 일 하나를 정해 달력에 표시하기", ja: "大切な人と今年一緒にしたいことを一つ決めて、カレンダーに印をつける" }
    }
  },
  health: {
    boost: {
      summary: { ko: "모자랐던 기운이 차오르며 컨디션의 바탕이 올라오는 해", ja: "足りなかった気が満ちてきて、体調の土台が上がる年" },
      line: { ko: "따뜻한 火·土가 들어와 기력의 바탕이 올라가고, 아침을 여는 힘이 한결 가벼워지는 해예요.", ja: "温かい火・土が入り、気力の土台が上がって、朝を迎える力が少し軽くなる年です。" },
      action: { ko: "잠드는 시간을 30분 앞당겨 일주일 지켜 보기", ja: "寝る時間を30分早めて、一週間続けてみる" }
    },
    support: {
      summary: { ko: "필요한 기운 한 갈래가 채워지며 몸의 리듬이 잡히는 해", ja: "必要な気が一筋満ちて、体のリズムが整う年" },
      line: { ko: "올해 들어오는 {els}가 생활의 리듬을 받쳐 주어, 컨디션을 정돈하기 좋은 해예요.", ja: "今年入ってくる{els}が生活のリズムを支えてくれ、体調を整えやすい年です。" },
      action: { ko: "아침 물 한 잔과 가벼운 산책을 하루 10분씩 붙여 보기", ja: "朝の水一杯と軽い散歩を、一日10分ずつ取り入れてみる" }
    },
    release: {
      summary: { ko: "열기와 부담이 쌓이지 않게, 덜어 내고 쉬어 가는 리듬이 필요한 해", ja: "熱と負担が積もらないよう、減らして休むリズムが必要な年" },
      line: { ko: "올해 丁未의 火·土가 더해져 활동량이 늘고, 몸과 마음이 타기 쉬운 해예요.", ja: "今年の丁未の火・土が加わり、活動量が増えて心身がこもりやすい年です。" },
      action: { ko: "저녁 9시 이후 화면 보는 시간을 30분 줄이고 일찍 눕기", ja: "夜9時以降の画面を見る時間を30分減らし、早めに横になる" }
    },
    balance: {
      summary: { ko: "결이 다른 기운이 들어와 몸과 마음의 균형을 새로 맞추는 해", ja: "違う性質の気が入り、心と体のバランスを新しく整える年" },
      line: { ko: "생활의 속도와 체력을 새로 조율해 보게 되는 해 — 무리한 일정보다 규칙적인 리듬이 잘 맞아요.", ja: "生活の速さと体力を新しく調整してみる年 — 無理な予定より、きまったリズムがよく合います。" },
      action: { ko: "하루 물 섭취와 수면 시간을 일주일 동안 기록해 보기", ja: "一日の水分と睡眠時間を一週間記録してみる" }
    }
  },
  relation: {
    care: {
      summary: { ko: "가족과 윗사람의 돌봄이 오가는 해 — 받은 마음을 오래 간직하게 되는 흐름", ja: "家族や目上の人との助け合いが行き交う年 — 受けた心を長く大切にする流れ" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 인성으로 들어와, 부모·가족·스승 같은 윗사람과의 연결이 깊어지는 해예요.", ja: "丁火の{g1}と未土の{g2}が印星として入り、親や家族、師のような目上の人とのつながりが深まる年です。" },
      action: { ko: "한 달에 한 번은 부모님이나 오래된 은사에게 안부 전화 드리기", ja: "月に一度は、両親や長くお世話になった先生に電話をしてみる" }
    },
    peer: {
      summary: { ko: "형제·동료와 어깨를 나란히 하며 내 자리를 다지는 해", ja: "兄弟や仲間と肩を並べ、自分の居場所を固める年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 비겁으로 들어와, 형제·친구·동료와의 거리가 가까워지고 내 몫을 나누는 일이 생기는 해예요.", ja: "丁火の{g1}と未土の{g2}が比劫として入り、兄弟や友人、同僚との距離が近くなり、自分の分を分かち合うことが生まれる年です。" },
      action: { ko: "가까운 사람과 밥 한 끼 약속을 먼저 잡아 보기", ja: "近しい人との食事の約束を、自分から先に取り付けてみる" }
    },
    express: {
      summary: { ko: "가족과 가까운 사람에게 마음을 말로 전하기 좋은 해", ja: "家族や近しい人に、気持ちを言葉で伝えやすい年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 식상으로 들어와, 가족과 가까운 사람에게 내 생각과 마음을 표현할수록 사이가 부드러워지는 해예요.", ja: "丁火の{g1}と未土の{g2}が食傷として入り、家族や近しい人に考えや気持ちを表すほど、関係がやわらかくなる年です。" },
      action: { ko: "고맙다고 생각한 일을 한 사람에게 오늘 한 번 말해 보기", ja: "ありがたいと思ったことを、今日一人に一度だけ言葉で伝えてみる" }
    },
    daily: {
      summary: { ko: "생활 속 씀씀이와 돌봄이 가족 사이의 중심이 되는 해", ja: "暮らしのやりくりと思いやりが、家族の中心になる年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 재성으로 들어와, 가족의 생활과 살림, 씀씀이를 함께 챙기게 되는 해예요.", ja: "丁火の{g1}と未土の{g2}が財星として入り、家族の暮らしや家計、やりくりを一緒に見ていく年です。" },
      action: { ko: "가족과 이번 달 생활 계획을 15분만 함께 맞춰 보기", ja: "家族と今月の生活計画を15分だけ一緒にすり合わせてみる" }
    },
    duty: {
      summary: { ko: "가족 안에서 맡은 역할과 책임이 또렷해지는 해", ja: "家族の中で担う役割と責任がはっきりする年" },
      line: { ko: "丁火 {g1}과 未土 {g2}이 관성으로 들어와, 가족 안에서 맡은 역할을 단단히 해내게 되는 해예요.", ja: "丁火の{g1}と未土の{g2}が官星として入り、家族の中で担う役割をしっかり果たす年です。" },
      action: { ko: "집안에서 내가 맡을 일 하나를 정해 가족에게 말해 두기", ja: "家の中で自分が担うことを一つ決めて、家族に伝えておく" }
    }
  },
  move: {
    active: {
      summary: { ko: "자리를 옮기는 일이 자연스럽게 생기는 해 — 짧은 이동과 새 환경이 기분을 살려요", ja: "場所を移すことが自然に生まれる年 — 短い移動と新しい環境が気分を立て直します" },
      line: { ko: "丁未년의 未土가 원국과 沖·害·刑을 이루어, 출장·이사·여행처럼 자리를 옮기는 일이 자연스럽게 생기는 해예요.", ja: "丁未年の未土が命式と沖・害・刑をなし、出張や引っ越し、旅のように場所を移すことが自然に生まれる年です。" },
      action: { ko: "상반기 안에 짧게라도 다녀올 곳 한 군데를 미리 정해 두기", ja: "上半期のうちに、短くても訪ねたい場所を一か所決めておく" }
    },
    join: {
      summary: { ko: "사람을 따라, 인연을 따라 움직이는 여행이 잘 맞는 해", ja: "人を追い、ご縁を追って動く旅がよく合う年" },
      line: { ko: "丁未년의 未土가 원국과 合을 이루어, 좋아하는 사람과 함께 떠나는 여행이 유난히 잘 맞는 해예요.", ja: "丁未年の未土が命式と合をなし、好きな人と一緒に出かける旅が特にしっくりくる年です。" },
      action: { ko: "함께 떠나고 싶은 사람 한 명을 정해 가고 싶은 곳을 물어보기", ja: "一緒に行きたい人を一人決めて、行きたい場所を聞いてみる" }
    },
    star: {
      summary: { ko: "역마의 기운이 들어와 움직일수록 운이 트이는 해", ja: "驛馬の気が入り、動くほど運が開ける年" },
      line: { ko: "원국에 巳가 있어 未年의 역마 기운이 살아나요. 낯선 곳으로 나설수록 기분과 흐름이 열리는 해예요.", ja: "命式に巳があるため、未年の驛馬の気が目覚めます。見慣れない場所へ出かけるほど、気分と流れが開ける年です。" },
      action: { ko: "올해 꼭 가 보고 싶은 낯선 도시 하나를 정해 날짜를 적어 두기", ja: "今年どうしても行ってみたい知らない街を一つ選び、日付を書き留めておく" }
    },
    calm: {
      summary: { ko: "가까운 곳에서 기분 전환하는 짧은 여행이 잘 맞는 해", ja: "近場で気分転換する短い旅がよく合う年" },
      line: { ko: "원국의 지지와 未土 사이에 큰 沖·合이 없어, 무리한 원정보다 가까운 곳에서 쉬어 가는 여행이 잘 맞는 해예요.", ja: "命式の地支と未土の間に大きな沖・合がなく、無理な遠出より近場で休む旅がよく合う年です。" },
      action: { ko: "주말에 다녀올 수 있는 가까운 곳 세 군데를 적어 두기", ja: "週末に行ける近場を三か所、書き出しておく" }
    }
  }
};
const CAT_NOTES = {
  money: { ko: "이 내용은 참고용 재미 콘텐츠이며 투자 권유가 아니에요.", ja: "この内容は参考のための娯楽コンテンツで、投資の勧誘ではありません。" },
  health: { ko: "이 내용은 전통 상징에 기반한 참고이며 의료 조언이 아니에요.", ja: "この内容は伝統的な象徴に基づく参考で、医療上の助言ではありません。" }
};

/* 달별 한 줄 조언 — 월지의 십성(월건의 기운)에 따른 기본 문장 */
const MONTH_ADVICE = {
  비견: { ko: "내 페이스대로 밀어붙이되, 주변 의견 한 번은 들어 보세요.", ja: "自分のペースを大切にしつつ、周りの意見にも一度耳を傾けて。" },
  겁재: { ko: "경쟁과 지출이 함께 늘기 쉬우니 속도를 한 템포 늦추세요.", ja: "競争と出費が増えやすいので、一拍ゆっくり進めて。" },
  식신: { ko: "꾸준히 만들어 낸 것이 편안한 결실로 돌아와요.", ja: "コツコツ作り続けたものが、穏やかな実りとなって返ってきます。" },
  상관: { ko: "생각과 말이 살아나는 달 — 말로 한 것은 글로 한 번 더 남겨 두세요.", ja: "発想と言葉が生きる月 — 口にしたことは文章でもう一度残しておいて。" },
  편재: { ko: "기회가 넓게 보이는 달 — 다 잡기보다 하나를 골라 보세요.", ja: "チャンスが広く見える月 — 全部つかむより、一つを選んでみて。" },
  정재: { ko: "차곡차곡 챙기면 숫자가 남는 달 — 장부를 한 번 정리해 보세요.", ja: "コツコツ整えると数字が残る月 — 家計簿を一度整理してみて。" },
  편관: { ko: "바쁜 일이 몰릴 수 있으니 쉬는 시간을 먼저 정해 두세요.", ja: "忙しい用事が重なりやすいので、休む時間を先に決めておいて。" },
  정관: { ko: "기준과 예의를 챙기면 일이 차분히 정돈돼요.", ja: "基準と礼を大切にすると、物事が落ち着いて整います。" },
  편인: { ko: "생각이 깊어지는 달 — 떠오른 아이디어 하나를 기록해 두세요.", ja: "考えが深まる月 — 浮かんだアイデアを一つ書き留めておいて。" },
  정인: { ko: "배움과 문서, 주변의 도움을 받기 좋은 달이에요.", ja: "学びや書類、周りの助けを受け取りやすい月です。" }
};

/* ---------- 8) 세운이 원국과 만나는 방식 ---------- */
function elementEval(natal) {
  const yearEls = ["화", "토"]; // 丁火 · 未土
  const hits = yearEls.filter((el) => natal.needEls.includes(el));
  const yearCount = natal.counts["화"] + natal.counts["토"];
  let state;
  if (hits.length >= 2) state = "both";
  else if (hits.length === 1) state = "one";
  else state = yearCount >= 4 ? "heavy" : "light";
  return { hits, yearCount, state };
}
function relVars(rel, lang) {
  const isJa = lang === "ja";
  return {
    pos: isJa ? rel.ja : rel.ko,
    b: rel.branch != null ? rel.branch : rel.b || "",
    b1: rel.pair && rel.pair[0] ? rel.pair[0] : "",
    b2: rel.pair && rel.pair[1] ? rel.pair[1] : "",
    el: elLabel(rel.el || "목", lang)
  };
}
function relTieText(rel, lang) {
  if (!rel) return L(REL_TIE.none, lang);
  const tpl = REL_TIE[rel.type] || REL_TIE.none;
  return kfmt(L(tpl, lang), lang, relVars(rel, lang));
}

/* ---------- 9) 달별 ---------- */
function buildMonths(natal, palja, lang) {
  const positions = positionsOf(palja, lang);
  const mp = getMonthPillars2027();
  return mp.map((m) => {
    const ganGod = exactTenGodFixed(natal.dayStem, m.gan);
    const zhiGod = exactTenGodFixed(natal.dayStem, BRANCH_MAIN[m.zhi]);
    const rel = monthRelFor(m.zhi, positions);
    let relText = "";
    if (rel) {
      const vars = relVars(rel, lang);
      vars.el = elLabel(rel.el || samhapGroupOf(m.zhi) || "목", lang);
      relText = kfmt(L(MONTH_REL[rel.type], lang), lang, vars);
    }
    const advice = L(MONTH_ADVICE[zhiGod] || MONTH_ADVICE[ganGod] || { ko: "", ja: "" }, lang);
    return {
      month: m.month, gan: m.gan, zhi: m.zhi, pillar: m.pillar,
      ganGod, zhiGod,
      ganGodLabel: GOD_META[ganGod] ? L(GOD_META[ganGod], lang).label : ganGod,
      zhiGodLabel: GOD_META[zhiGod] ? L(GOD_META[zhiGod], lang).label : zhiGod,
      termKo: TERM_KO[m.termZh] || "", termJa: TERM_JA[m.termZh] || "",
      startDay: m.startDay,
      line: relText ? `${advice} ${relText}`.trim() : advice
    };
  });
}

/* ---------- 10) 메인 ---------- */
export function buildSeun2027(opts = {}) {
  const palja = opts.palja;
  const lang = opts.lang === "ja" ? "ja" : "ko";
  const gender = opts.gender === "female" ? "female" : "male";
  if (!palja || !palja.dS) throw new Error("원국이 없어요.");
  const natal = analyzeNatal(palja);
  const year = getYearInfo2027();
  const yearZhi = year.zhi; // 未
  const g1 = exactTenGodFixed(natal.dayStem, year.gan);            // 丁火의 십성
  const g2 = exactTenGodFixed(natal.dayStem, BRANCH_MAIN[yearZhi]); // 未土 본기 己의 십성
  const group1 = groupOfGod(g1), group2 = groupOfGod(g2);
  const m1 = L(GOD_META[g1], lang), m2 = L(GOD_META[g2], lang);
  const key = themeKeyOf(group1, group2);
  const theme = L(THEME[key].title, lang);
  const tkey = THEME[key] ? key : "식상>재성";
  const rels = collectYearRelations(palja, yearZhi);
  const ev = elementEval(natal);
  const elsText = ev.hits.length ? ev.hits.map((el) => elLabel(el, lang)).join(lang === "ja" ? "・" : "·") : "";

  const hookRaw = lang === "ja"
    ? `丁火の${m1.label}から未土の${m2.label}へ流れる年 — ${L(THEME[tkey].hookTail, lang)}`
    : `丁火 ${m1.label}에서 未土 ${m2.label}로 흐르는 해 — ${L(THEME[tkey].hookTail, lang)}`;
  const hook = lang === "ja" ? hookRaw : kfix(hookRaw);

  /* 원국 지지 관계 문장들 — 같은 관계가 겹치면 한 번만 보여 준다 */
  const relLines = [];
  const seenText = new Set();
  const seenBranch = new Set();
  const pushRel = (txt) => {
    if (!txt || seenText.has(txt)) return;
    seenText.add(txt);
    relLines.push(txt);
  };
  rels.branchRels.forEach((r) => {
    const k = `${r.type}:${r.branch}`;
    if (seenBranch.has(k)) return;
    seenBranch.add(k);
    pushRel(relTieText(r, lang));
  });
  rels.stemRels.forEach((r) => {
    pushRel(kfmt(L(STEM_TIE[r.type], lang), lang, { pos: lang === "ja" ? r.ja : r.ko }));
  });
  if (!relLines.length) relLines.push(L(REL_NONE, lang));

  /* 숨은 지장간 — 화면에는 여기→중기→정기 순(만세력 페이지와 같은 표기) */
  const hiddenDisp = [...HIDDEN[yearZhi]].reverse();
  const hiddenGods = hiddenDisp.map((ch) => {
    const g = exactTenGodFixed(natal.dayStem, ch);
    return `${ch}(${GOD_META[g] ? L(GOD_META[g], lang).label : g})`;
  });

  const hiddenLine = lang === "ja"
    ? `未の中には ${hiddenDisp.join("・")} が隠れていて — 十神では ${hiddenGods.join("・")} として働きます。`
    : `未 속에는 ${hiddenDisp.join("·")}이 숨어 있어 — 십성으로 ${hiddenGods.join("·")}로 함께 들어와요.`;

  /* 강해지는 영역 · 차분히 챙길 영역 */
  const strongAreas = [
    `${m1.area} — ${m1.strength}`,
    `${m2.area} — ${m2.strength}`,
    L(THEME[tkey].area, lang)
  ];
  const careAreas = [m1.care, m2.care];
  const badRel = rels.branchRels.find((r) => ["해", "충", "형"].includes(r.type));
  if (badRel) {
    careAreas.push(kfmt(L(REL_SHORT[badRel.type], lang), lang, { pos: lang === "ja" ? badRel.ja : badRel.ko, b: badRel.branch }));
  } else if (ev.state === "heavy") {
    careAreas.push(lang === "ja" ? "火・土が重なりやすいので、減らして休む余白を先に確保する" : "火·土가 더해지기 쉬우니, 덜어 내고 쉬어 갈 여백을 먼저 챙기기");
  }

  /* 영역별 카테고리 */
  const gs = [group1, group2];
  const domain = (k) => L(DOMAIN[k], lang);
  const elTieText = (k, overrideState) => {
    const st = overrideState || ev.state;
    const tpl = EL_TIE[st] || EL_TIE.light;
    return kfmt(L(tpl, lang), lang, { domain: domain(k), els: elsText });
  };
  const catBody = (k, sig, pref, preferKey) => {
    const t = CAT_TEXT[k][sig];
    const rel = pickRel(rels.branchRels, pref, preferKey);
    const line1 = kfmt(L(t.line, lang), lang, { g1: m1.label, g2: m2.label, star: lang === "ja" ? (gender === "female" ? "官星" : "財星") : (gender === "female" ? "관성" : "재성") });
    return {
      summary: L(t.summary, lang),
      body: [line1, relTieText(rel, lang), elTieText(k)],
      action: L(t.action, lang)
    };
  };
  const makeCat = (k, sig, pref, preferKey, extra) => {
    const b = catBody(k, sig, pref, preferKey);
    return {
      key: k,
      icon: CAT_TITLES[k].icon,
      title: CAT_TITLES[k][lang],
      summary: b.summary,
      body: b.body,
      action: b.action,
      note: CAT_NOTES[k] ? L(CAT_NOTES[k], lang) : ""
    };
  };

  /* 금전·재물 */
  const moneySig = (gs.includes("재성"))
    ? (group1 === "식상" && group2 === "재성" ? "flow" : "direct")
    : (gs.includes("비겁") ? "spend" : (gs.includes("식상") ? "create" : (gs.includes("관성") ? "duty" : "prepare")));
  const moneyKey = CAT_TEXT.money[moneySig] ? moneySig : "prepare";

  /* 일·직업 : 식상 → 재성 → 관성 → 인성 → 비겁 */
  const workSig = gs.includes("식상") ? "output" : gs.includes("재성") ? "wealth" : gs.includes("관성") ? "duty" : gs.includes("인성") ? "study" : "peer";

  /* 연애·결혼 : 인연의 별(남=재성 / 여=관성) → 비겁 → 식상 → 인성 → 그 밖 */
  const loveStarGroup = gender === "female" ? "관성" : "재성";
  const loveSig = gs.includes(loveStarGroup) ? "star" : gs.includes("비겁") ? "rival" : gs.includes("식상") ? "express" : gs.includes("인성") ? "inner" : "steady";

  /* 건강 : 필요한 기운 충족 정도 */
  const healthSig = ev.state === "both" ? "boost" : ev.state === "one" ? "support" : ev.state === "heavy" ? "release" : "balance";
  const healthBody = catBody("health", healthSig, ["형", "충", "해", "겹침", "육합", "반합"], null);
  if (healthSig === "support") {
    healthBody.body[0] = kfmt(L(CAT_TEXT.health.support.line, lang), lang, { els: elsText });
  }

  /* 관계·가족 : 인성 → 비겁 → 식상 → 재성 → 관성 */
  const relationSig = gs.includes("인성") ? "care" : gs.includes("비겁") ? "peer" : gs.includes("식상") ? "express" : gs.includes("재성") ? "daily" : "duty";

  /* 이동·여행 : 역마(巳) → 움직임(충·해·형) → 합 → 잔잔 */
  const natalBranches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(Boolean);
  const hasMoveStar = natalBranches.includes("巳");
  const hasActive = rels.branchRels.some((r) => ["충", "해", "형"].includes(r.type));
  const hasJoin = rels.branchRels.some((r) => ["육합", "반합", "삼합"].includes(r.type));
  const moveSig = hasMoveStar ? "star" : hasActive ? "active" : hasJoin ? "join" : "calm";

  const categories = [
    makeCat("money", moneyKey, ["충", "해", "형", "육합", "반합", "삼합", "겹침"], null),
    makeCat("work", workSig, ["삼합", "반합", "육합", "충", "형", "해", "겹침"], null),
    makeCat("love", loveSig, ["해", "충", "형", "육합", "반합", "삼합", "겹침"], "day"),
    { key: "health", icon: CAT_TITLES.health.icon, title: CAT_TITLES.health[lang], summary: healthBody.summary, body: healthBody.body, action: healthBody.action, note: L(CAT_NOTES.health, lang) },
    makeCat("relation", relationSig, ["해", "형", "충", "육합", "반합", "삼합", "겹침"], null),
    makeCat("move", moveSig, ["충", "해", "형", "반합", "육합", "삼합", "겹침"], null)
  ];

  const months = buildMonths(natal, palja, lang);

  return {
    lang, gender, name: String(opts.name || "").slice(0, 20),
    year: { ...year, ganHan: EL_HAN[EL[year.gan]], zhiHan: EL_HAN[EL[year.zhi]] },
    natal: {
      dayStem: natal.dayStem, dayEl: natal.dayEl, dayBranch: natal.dayBranch,
      counts: natal.counts, singang: natal.singang, yongEl: natal.yongEl, needEls: natal.needEls,
      paljaStr: paljaString(palja)
    },
    god1: g1, god2: g2, group1, group2,
    themeKey: tkey, theme, badge: themeBadge(g1, g2, group1, group2, lang), hook,
    elementState: ev.state, elementHits: ev.hits,
    meeting: {
      stemText: `丁火 → ${m1.label}(${m1.han})`,
      stemDesc: m1.meet,
      branchText: lang === "ja" ? `未土（本気 己土）→ ${m2.label}(${m2.han})` : `未土(본기 己土) → ${m2.label}(${m2.han})`,
      branchDesc: m2.meet,
      hiddenLine,
      relLines,
      strongAreas,
      careAreas
    },
    categories,
    sentence: L(THEME[tkey].sentence, lang),
    months
  };
}

/* 페이지 밖에서도 검증할 수 있게 내보낸다 */
export const __internals = { GOD_META, THEME, CAT_TEXT, exactTenGod: exactTenGodFixed, groupOfGod, pairRel, monthRelFor, positionsOf };
