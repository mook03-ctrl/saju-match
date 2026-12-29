/* ============================================================
 * 사주매치 · 🌗 낮사밤사 (겉바속촉 · 낮사주 밤사주 반전 성향 점수) v1
 *  - 사주 원국(일간·십성·오행·신살·12신살·합충)에서 ‘낮(겉·사회)의 나’와 ‘밤(속·내밀한)의 나’를
 *    각각 점수(0~100)로 뽑고, 그 차이로 8가지 반전 유형을 결정한다.
 *  - 무작위가 아니다: 같은 사주 → 항상 같은 점수·같은 유형·같은 한마디.
 *  - 카드는 낮/밤 8개 지표(막대+숫자+쌍따옴표 한마디), 겉바삭·속촉촉·낮사주·밤사주 게이지,
 *    반전 헤드라인을 함께 보여 주고, ?card=<code> 링크로 친구가 내 카드를 보고 ‘나도 해 보기’로 이어진다.
 * ============================================================ */

import {
  EL_INDEX, ELEMENTS_KR, ELEMENT_HAN, YIN_YANG_STEM, JIJANGGAN, STEMS_ORDER, BRANCHES_ORDER,
  CHEONEUL_MAP, DOHWA_BRANCHES, DOHWA_BY_SAMHAP, HONGYEOM_BY_STEM, SINSAL12_START, SINSAL12_NAMES,
  GOEGANG_PILLARS, YANGIN_MAP, BAECKHO_PILLARS, YUKHAP_PAIRS, CHUNG_PAIRS, CHEONGAN_HAP,
  TEN_GODS_MAP, GEN_NEXT, CTRL_NEXT
} from "./saju-noble-data.js?v=8";
import {
  TENDENCY_TYPES, TRAIT_META, TRAIT_HOOKS, GOD_PHRASE, hookHash, pickHook
} from "./saju-hook-data.js?v=5";
import { computeStrength } from "./manseryeok/manseryeok-calc.js?v=5";

const EXACT_GODS = ["비견", "겁재", "식신", "상관", "편재", "정재", "편관", "정관", "편인", "정인"];
const GROUPS = ["비겁", "식상", "재성", "관성", "인성"];
const GROUP_OF = {
  비견: "비겁", 겁재: "비겁", 식신: "식상", 상관: "식상",
  편재: "재성", 정재: "재성", 편관: "관성", 정관: "관성", 편인: "인성", 정인: "인성"
};
const PILLARS = [
  { k: "y", s: "yS", b: "yB", day: true },
  { k: "m", s: "mS", b: "mB", day: true },
  { k: "d", s: "dS", b: "dB", day: false },
  { k: "h", s: "hS", b: "hB", day: false }
];

function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function clampScore(v) { return Math.max(5, Math.min(99, Math.round(v))); }
function groupTenGod(dmEl, otherEl) {
  if (!otherEl || EL_INDEX[dmEl] == null || EL_INDEX[otherEl] == null) return "";
  return TEN_GODS_MAP[(EL_INDEX[otherEl] - EL_INDEX[dmEl] + 5) % 5];
}
function exactTenGod(dayStem, char) {
  if (!dayStem || !char) return "";
  const tg = groupTenGod(ELEMENTS_KR[dayStem], ELEMENTS_KR[char]);
  if (!tg) return "";
  const same = YIN_YANG_STEM[dayStem] === YIN_YANG_STEM[char];
  if (tg === "재성") return same ? "편재" : "정재";
  if (tg === "관성") return same ? "편관" : "정관";
  if (tg === "인성") return same ? "편인" : "정인";
  if (tg === "식상") return same ? "식신" : "상관";
  if (tg === "비겁") return same ? "비견" : "겁재";
  return "";
}
function elementOfGroup(dayEl, group) {
  if (!dayEl || !group) return null;
  if (group === "비겁") return dayEl;
  if (group === "식상") return GEN_NEXT[dayEl];
  if (group === "재성") return CTRL_NEXT[dayEl];
  if (group === "관성") return Object.keys(CTRL_NEXT).find(e => CTRL_NEXT[e] === dayEl) || null;
  if (group === "인성") return Object.keys(GEN_NEXT).find(e => GEN_NEXT[e] === dayEl) || null;
  return null;
}
function pairCount(list, table) {
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (table.some(pr => (pr[0] === list[i] && pr[1] === list[j]) || (pr[0] === list[j] && pr[1] === list[i]))) n++;
    }
  }
  return n;
}
function stemHapCount(stems) {
  let n = 0;
  for (let i = 0; i < stems.length; i++) {
    for (let j = i + 1; j < stems.length; j++) {
      if (stems[i] && CHEONGAN_HAP[stems[i]] === stems[j]) n++;
    }
  }
  return n;
}
function buildShare(tally) {
  let total = 0;
  EXACT_GODS.forEach(g => { total += tally[g] || 0; });
  const groups = {}; GROUPS.forEach(g => { groups[g] = 0; });
  EXACT_GODS.forEach(g => { groups[GROUP_OF[g]] += (tally[g] || 0); });
  const t = total || 1;
  return {
    total: t,
    god: (g) => (tally[g] || 0) / t,
    grp: (g) => (groups[g] || 0) / t,
    topGod: () => {
      let best = EXACT_GODS[0], bv = -1;
      EXACT_GODS.forEach(g => { const v = tally[g] || 0; if (v > bv + 1e-9) { bv = v; best = g; } });
      return best;
    }
  };
}

function extractFeatures(palja) {
  const p = palja || {};
  const yS = p.yS || "", yB = p.yB || "", mS = p.mS || "", mB = p.mB || "";
  const dS = p.dS || "", dB = p.dB || "", hS = p.hS || "", hB = p.hB || "";
  if (!dS || !dB || !mS || !mB || !yS || !yB) return null;
  const dayEl = ELEMENTS_KR[dS];
  if (!dayEl) return null;

  const tallyExact = {}, tallyDay = {}, tallyNight = {};
  EXACT_GODS.forEach(g => { tallyExact[g] = 0; tallyDay[g] = 0; tallyNight[g] = 0; });
  const addTo = (tally, god, w) => { if (god && tally[god] != null) tally[god] += w; };

  const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  const hiddenEl = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  const stems = [yS, mS, dS, hS].filter(Boolean);
  const branches = [yB, mB, dB, hB].filter(Boolean);
  [...stems, ...branches].forEach(ch => { const e = ELEMENTS_KR[ch]; if (e) counts[e]++; });

  PILLARS.forEach(pm => {
    const s = p[pm.s], b = p[pm.b];
    if (!s && !b) return;
    const target = pm.day ? tallyDay : tallyNight;
    if (s) {
      const g = exactTenGod(dS, s);
      addTo(tallyExact, g, 1);
      addTo(target, g, 1);
    }
    if (b) {
      const hid = JIJANGGAN[b] || [];
      const wList = hid.length === 3 ? [0.25, 0.45, 1] : hid.length === 2 ? [0.45, 1] : [1];
      hid.forEach((hc, idx) => {
        const w = wList[idx] != null ? wList[idx] : 1;
        const g = exactTenGod(dS, hc);
        addTo(tallyExact, g, w);
        addTo(target, g, w);
        const e = ELEMENTS_KR[hc];
        if (e) hiddenEl[e] += w;
      });
    }
  });

  const share = buildShare(tallyExact);
  const dayShare = buildShare(tallyDay);
  const nightShare = buildShare(tallyNight);

  /* 오행 비율 */
  const el = (e) => (counts[e] || 0) / 8;
  const hiddenTotal = Object.values(hiddenEl).reduce((a, b) => a + b, 0) || 1;
  const hel = (e) => (hiddenEl[e] || 0) / hiddenTotal;

  /* 신살·합충 */
  const pillars = PILLARS.map(pm => (p[pm.s] || "") + (p[pm.b] || "")).filter(Boolean);
  const dohwaN = branches.filter(b => DOHWA_BRANCHES.includes(b)).length;
  const fromYear = DOHWA_BY_SAMHAP[yB] || "", fromDay = DOHWA_BY_SAMHAP[dB] || "";
  const dohwaHit = !!((fromYear && [mB, dB, hB].includes(fromYear)) || (fromDay && [yB, mB, hB].includes(fromDay)));
  const hongTarget = HONGYEOM_BY_STEM[dS] || "";
  const hongHit = !!hongTarget && branches.includes(hongTarget);
  const cheonHit = !!(CHEONEUL_MAP[dS] && CHEONEUL_MAP[dS].some(b => branches.includes(b)));
  const goegang = pillars.some(x => GOEGANG_PILLARS.includes(x));
  const baekho = pillars.some(x => BAECKHO_PILLARS.includes(x));
  const yangin = !!YANGIN_MAP[dS] && branches.includes(YANGIN_MAP[dS]);

  const salSet = new Set();
  // 12신살 — 일지 삼합 기준으로 통일(귀격 카드·만세력과 같은 기준)
  [dB].forEach(ref => {
    const start = SINSAL12_START[ref]; if (!start) return;
    const si = BRANCHES_ORDER.indexOf(start);
    branches.forEach(b => { const bi = BRANCHES_ORDER.indexOf(b); if (si >= 0 && bi >= 0) salSet.add(SINSAL12_NAMES[(bi - si + 12) % 12]); });
  });
  const hwagae = salSet.has("화개살");
  const yeokma = salSet.has("역마살");
  const jangseong = salSet.has("장성살");
  const banan = salSet.has("반안살");
  const cheongHapN = stemHapCount(stems);
  const yukHapN = pairCount(branches, YUKHAP_PAIRS);
  const chungN = pairCount(branches, CHUNG_PAIRS);
  const samhapN = [["申", "子", "辰"], ["寅", "午", "戌"], ["巳", "酉", "丑"], ["亥", "卯", "未"]].filter(g => g.filter(b => branches.includes(b)).length >= 2).length;

  const inEl = elementOfGroup(dayEl, "인성");
  // 신강·신약 — 상세 만세력·오늘의 운세와 같은 가중 판정(지장간 가중 · 월지 1.5배)
  let singang = (counts[dayEl] || 0) + (inEl ? (counts[inEl] || 0) : 0) >= 4;
  try { singang = computeStrength({ yS, yB, mS, mB, dS, dB, hS, hB }).label === "신강"; } catch (_) { /* 근사 유지 */ }
  const yinStem = YIN_YANG_STEM[dS] === "음";
  const yangStem = !yinStem;
  const storeChars = ["辰", "戌", "丑", "未"];
  const storeN = branches.filter(b => storeChars.includes(b)).length;

  const jaeN = share.grp("재성"), foodN = share.grp("식상");
  const foodSaengJae = jaeN >= 0.1 && foodN >= 0.1;
  const _ = null; // (keep structure explicit)
  void _;

  const topVisEl = [...Object.keys(counts)].sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
  const topHidEl = [...Object.keys(hiddenEl)].sort((a, b) => (hiddenEl[b] || 0) - (hiddenEl[a] || 0))[0];
  const dohwaPrivateN = [dB, hB].filter(b => DOHWA_BRANCHES.includes(b)).length;

  return {
    palja: { yS, yB, mS, mB, dS, dB, hS, hB },
    dS, dB, dayEl, stems, branches, counts, hiddenEl,
    share, dayShare, nightShare, el, hel,
    dohwaN, dohwaHit, dohwaPrivateN, hongHit, cheonHit, goegang, baekho, yangin,
    hwagae, yeokma, jangseong, banan, salSet,
    cheongHapN, yukHapN, chungN, samhapN,
    singang, yinStem, yangStem, storeN, foodSaengJae,
    topVisEl, topHidEl
  };
}

function scoreTraits(f) {
  const { share, dayShare, nightShare, el, hel } = f;
  const S = (g) => share.god(g), G = (g) => share.grp(g);
  const DG = (g) => dayShare.grp(g), NG = (g) => nightShare.grp(g);
  const DS = (g) => dayShare.god(g), NS = (g) => nightShare.god(g);
  const num = (b) => (b ? 1 : 0);

  const outer = {}, inner = {};

  /* 1) 뒤끝 지수 */
  outer.grudge = 30 + 70 * S("상관") + 55 * S("편관") + 20 * el("금") + 10 * f.chungN + 12 * num(f.yangin);
  inner.grudge = 34 + 95 * S("편인") + 65 * S("정인") + 45 * S("편관") + 30 * el("수") + 12 * num(f.hwagae) + 8 * f.chungN + 8 * num(!f.singang) + 70 * NG("인성");

  /* 2) 걱정 과몰입 지수 */
  outer.worry = 32 + 60 * DG("인성") + 45 * S("정관") + 30 * S("편관") + 30 * el("수") + 10 * num(!f.singang);
  inner.worry = 36 + 95 * S("편인") + 65 * S("정인") + 45 * el("수") + 14 * num(f.hwagae) + 10 * f.chungN + 30 * S("편관") + 10 * num(f.yinStem) + 55 * NG("인성");

  /* 3) 애교 지수 */
  outer.aegyo = 32 + 85 * S("식신") + 60 * S("상관") + 12 * f.dohwaN + 16 * num(f.hongHit) + 45 * el("화") + 8 * num(f.yangStem) + 55 * DG("식상");
  inner.aegyo = 26 + 70 * S("식신") + 40 * S("상관") + 30 * f.dohwaPrivateN + 18 * num(f.hongHit) + 40 * el("수") + 35 * S("정인") + 10 * num(f.yinStem) + 55 * NG("식상");

  /* 4) 폭주 지수 */
  outer.wild = 28 + 85 * S("상관") + 65 * S("편관") + 24 * num(f.yangin) + 20 * num(f.goegang) + 45 * el("화") + 10 * f.chungN + 18 * num(f.yeokma) + 8 * num(f.yangStem);
  inner.wild = 30 + 95 * S("상관") + 70 * S("편관") + 28 * num(f.yangin) + 24 * num(f.goegang) + 20 * num(f.baekho) + 45 * el("화") + 12 * f.chungN + 18 * num(f.yeokma) + 65 * NG("비겁");

  /* 5) 돈 냄새 지수 */
  outer.money = 32 + 95 * S("편재") + 80 * S("정재") + 70 * DG("재성") + 22 * num(f.foodSaengJae) + 14 * f.storeN + 35 * el("토");
  inner.money = 30 + 80 * S("정재") + 90 * S("편재") + 70 * NG("재성") + 22 * f.storeN + 35 * el("토") + 40 * S("식신") - 25 * S("겁재") - 20 * S("비견");

  /* 6) 낯가림 지수 */
  outer.shy = 30 + 90 * S("정관") + 65 * S("편관") + 55 * el("금") + 65 * DG("인성") + 10 * num(f.yinStem) + 10 * num(!f.singang) - 30 * S("식신") - 4 * f.dohwaN;
  inner.shy = 26 + 90 * S("편인") + 60 * S("정관") + 45 * el("금") + 65 * NG("인성") + 10 * num(f.yinStem) - 35 * NG("식상") - 16 * num(f.hongHit) - 6 * f.dohwaN;

  /* 7) 잔머리 지수 */
  outer.clever = 32 + 90 * S("상관") + 60 * S("식신") + 45 * S("편인") + 10 * f.dohwaN + 24 * f.cheongHapN + 20 * f.yukHapN + 30 * el("수") + 6 * num(f.yinStem);
  inner.clever = 30 + 95 * S("편인") + 65 * S("상관") + 40 * S("식신") + 55 * el("수") + 26 * f.cheongHapN + 22 * f.yukHapN + 14 * f.samhapN + 12 * num(f.hwagae);

  /* 8) 일할 때만 진지 지수 */
  outer.serious = 30 + 90 * S("정관") + 65 * S("편관") + 75 * DG("관성") + 30 * S("재성") + 28 * el("토") + 10 * num(f.yangStem) + 10 * num(f.jangseong) + 8 * num(f.banan);
  inner.serious = 28 + 35 * S("정관") + 25 * S("편관") + 40 * NG("관성") + 20 * S("재성") - 35 * NG("식상") - 5 * f.dohwaN - 14 * num(f.hongHit) - 14 * num(f.yeokma) + 50 * NG("비겁") + 25 * el("화");

  /* 표준화 — 무작위 생년월일시 300건 실측 분포에서 원점수의 평균·표준편차를 잡아
   * 점수가 50점 부근에 퍼지도록(표준편차 15~18) 선형 변환한다. 같은 사주면 항상 같은 값. */
  const CAL = {
    grudge:  { o: [53.9, 52.1, 1.43], i: [82.4, 50.3, 0.91] },
    worry:   { o: [60.3, 52.0, 1.42], i: [86.0, 52.9, 0.94] },
    aegyo:   { o: [84.8, 47.7, 0.66], i: [80.8, 44.8, 0.64] },
    wild:    { o: [74.5, 51.2, 0.82], i: [93.9, 42.6, 0.66] },
    money:   { o: [87.5, 44.7, 0.51], i: [82.5, 46.6, 0.49] },
    shy:     { o: [66.4, 51.9, 0.93], i: [41.7, 50.1, 0.80] },
    clever:  { o: [86.0, 46.1, 0.60], i: [89.7, 45.5, 0.56] },
    serious: { o: [76.0, 50.4, 0.78], i: [39.1, 45.0, 1.02] }
  };
  const cal = (v, c) => clampScore(c[1] + (v - c[0]) * c[2]);
  const res = {};
  TRAIT_META.forEach(m => {
    const c = CAL[m.id];
    res[m.id] = { outer: cal(outer[m.id], c.o), inner: cal(inner[m.id], c.i) };
  });
  void S; void G; void DS; void NS; void hel;
  return res;
}

function gaugeScores(scores) {
  const o = (id) => scores[id].outer, i = (id) => scores[id].inner;
  const stretch = (v) => clampScore(50 + (v - 51) * 1.35);
  const raw = {
    crisp: 0.32 * o("shy") + 0.30 * o("serious") + 0.23 * (100 - o("aegyo")) + 0.15 * (100 - o("wild")),
    soft: 0.36 * i("aegyo") + 0.26 * i("worry") + 0.22 * i("grudge") + 0.16 * (100 - i("serious")),
    day: 0.28 * o("aegyo") + 0.26 * o("wild") + 0.24 * o("money") + 0.22 * o("serious"),
    night: 0.30 * i("grudge") + 0.30 * i("worry") + 0.20 * i("clever") + 0.20 * i("wild")
  };
  return { crisp: stretch(raw.crisp), soft: stretch(raw.soft), day: stretch(raw.day), night: stretch(raw.night) };
}

/* 8가지 반전 유형 점수 — 사주 구조에서 뽑은 낮·밤 점수의 조합으로 결정 */
function pickReversalType(sc) {
  const o = (id) => sc[id].outer, i = (id) => sc[id].inner;
  const gap = (id) => i(id) - o(id);
  const pos = (v) => Math.max(0, v);
  const arr = [
    /* 0 주간 팀장 · 야간 아기 */ 1.12 * (0.50 * ((o("serious") + o("money") + o("wild")) / 3) + 0.30 * i("aegyo") + 0.35 * pos(gap("aegyo")) + 0.15 * (100 - o("aegyo")) + (o("serious") >= 65 ? 6 : 0)),
    /* 1 주간 모범생 · 야간 폭주러 */ 1.16 * (0.50 * i("wild") + 0.22 * o("serious") + 0.15 * o("shy") + 0.40 * pos(gap("wild")) + 0.10 * (100 - o("wild")) - 0.15 * o("wild")),
    /* 2 주간 쿨러 · 야간 복기러 */ 1.08 * (0.55 * ((i("grudge") + i("worry")) / 2) + 0.45 * pos((gap("grudge") + gap("worry")) / 2) + 0.14 * (100 - o("worry")) + 0.12 * (100 - o("grudge"))),
    /* 3 주간 과장님 · 야간 엉뚱러 */ 1.00 * (0.42 * o("serious") + 0.32 * i("clever") + 0.20 * i("aegyo") + 0.32 * pos(gap("clever")) + 0.10 * (100 - o("clever"))),
    /* 4 주간 인싸 · 야간 낯가림 */ 0.97 * (0.42 * o("aegyo") + 0.45 * i("shy") + 0.45 * pos(gap("shy")) + 0.18 * o("wild")),
    /* 5 주간 얼음 · 야간 불꽃 */ 1.16 * (0.42 * o("shy") + 0.30 * i("aegyo") + 0.28 * i("wild") + 0.35 * pos(gap("aegyo")) + 0.30 * pos(gap("wild")) - 0.15 * o("aegyo")),
    /* 6 겉바속촉 */ 0.985 * (0.20 * (100 - o("aegyo")) + 0.38 * i("aegyo") + 0.22 * i("grudge") + 0.20 * i("worry") + 0.25 * pos(gap("aegyo")) + 0.12 * (100 - o("serious"))),
    /* 7 주간 평온 · 야간 야심 */ 0.95 * (0.45 * i("money") + 0.32 * i("clever") + 0.14 * (100 - o("money")) + 0.40 * pos(gap("money")) + 0.15 * (100 - o("wild")))
  ];
  let best = 0, bv = -Infinity;
  for (let k = 0; k < arr.length; k++) { if (arr[k] > bv + 1e-9) { bv = arr[k]; best = k; } }
  return { idx: best, all: arr };
}

function traitSide(id, o, i) {
  const mx = Math.max(o, i);
  if (mx <= 32) return "low";
  const d = i - o;
  if (d >= 8) return "innerHigh";
  if (d <= -8) return "outerHigh";
  if (mx >= 70) return d >= 0 ? "innerHigh" : "outerHigh";
  return "even";
}

function buildTendencyObject({ palja, scores, typeIdx, dayGod, nightGod, topVisEl, topHidEl }) {
  const type = TENDENCY_TYPES[typeIdx] || TENDENCY_TYPES[0];
  const traitList = TRAIT_META.map(m => {
    const s = scores[m.id] || { outer: 50, inner: 50 };
    const d = s.inner - s.outer;
    const side = traitSide(m.id, s.outer, s.inner);
    const seed = `${palja.dS}${palja.dB}|${m.id}|${s.outer}|${s.inner}`;
    const quip = pickHook((TRAIT_HOOKS[m.id] || {})[side] || [], seed);
    return {
      id: m.id, label: m.label, emoji: m.emoji, outer: s.outer, inner: s.inner,
      gap: d, side, quip
    };
  });
  const byId = {}; traitList.forEach(t => { byId[t.id] = t; });
  const rawScores = {}; traitList.forEach(t => { rawScores[t.id] = { outer: t.outer, inner: t.inner }; });
  const gauges = gaugeScores(rawScores);
  const headline = type.headline;
  const headlineQuip = type.quip;
  const extra = pickHook(type.extras, `${palja.dS}${palja.dB}|${type.key}|${gauges.night}`);
  const dayLine = `${dayGod}(${GOD_PHRASE[dayGod] || "타고난 결"})`;
  const nightLine = `${nightGod}(${GOD_PHRASE[nightGod] || "숨은 결"})`;
  const basis = `낮 자리(년·월)엔 ${dayLine}, 밤 자리(일·시)엔 ${nightLine} — 겉 기운은 ${topVisEl || "-"}, 속 기운은 ${topHidEl || "-"}이라 ‘${headline}’ 반전이 나왔어요.`;
  const typeShort = type.short;
  const t = {
    v: 1, type, typeIdx: type.idx, headline, headlineQuip, extra, headlineSub: `“${extra}”`,
    traits: traitList, byId, gauges, basis,
    palja: palja ? { dS: palja.dS, dB: palja.dB } : null,
    dayStem: palja.dS, dayBranch: palja.dB, dayGod, nightGod, topVisEl, topHidEl,
    gaugeText: `겉바삭 ${gauges.crisp}% · 속촉촉 ${gauges.soft}% / 낮사주 ${gauges.day}% · 밤사주 ${gauges.night}%`,
    typeShort
  };
  t.shareLine = `🌗 낮사밤사 — ${type.emoji} ${typeShort}\n“${headline}”\n${t.gaugeText}`;
  t.cardText = `${t.shareLine}\n👉 너는 무슨 반전형?`;
  return t;
}

/* 공개: 사주 원국(8글자)으로 낮사밤사 반전 성향 계산 */
export function evaluateTendency(palja) {
  try {
    const f = extractFeatures(palja);
    if (!f) return null;
    const scores = scoreTraits(f);
    const tt = pickReversalType(scores);
    const dayGod = f.dayShare.topGod();
    const nightGod = f.nightShare.topGod();
    const t = buildTendencyObject({
      palja: f.palja, scores, typeIdx: tt.idx,
      dayGod, nightGod, topVisEl: f.topVisEl, topHidEl: f.topHidEl
    });
    t.reversalScores = tt.all;
    return t;
  } catch (e) {
    if (typeof console !== "undefined") console.warn("[tendency] evaluate failed:", e && e.message || e);
    return null;
  }
}

/* ---------- 짧은 공유 코드 (?card=) — 생년월일 없이 점수·유형만 담는다 ---------- */
const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function bytesToCode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] & 255, b1 = i + 1 < bytes.length ? bytes[i + 1] & 255 : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] & 255 : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64URL[(n >> 18) & 63] + B64URL[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64URL[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64URL[n & 63];
  }
  return out;
}
function codeToBytes(code) {
  const clean = String(code || "").replace(/[^A-Za-z0-9\-_]/g, "");
  if (!clean || clean.length % 4 === 1) return null;
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64URL.indexOf(clean[i]), c1 = B64URL.indexOf(clean[i + 1]);
    const c2 = i + 2 < clean.length ? B64URL.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64URL.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) return null;
    const n = (c0 << 18) | (c1 << 12) | ((c2 >= 0 ? c2 : 0) << 6) | (c3 >= 0 ? c3 : 0);
    out.push((n >> 16) & 255);
    if (c2 >= 0) out.push((n >> 8) & 255);
    if (c3 >= 0) out.push(n & 255);
  }
  return out;
}

export function encodeTendencyCode(t) {
  if (!t || !t.byId || !t.type) return "";
  const bytes = [1];
  TRAIT_META.forEach(m => bytes.push(Math.max(0, Math.min(100, Math.round(t.byId[m.id].outer)))));
  TRAIT_META.forEach(m => bytes.push(Math.max(0, Math.min(100, Math.round(t.byId[m.id].inner)))));
  bytes.push(t.typeIdx & 255);
  bytes.push(Math.max(0, STEMS_ORDER.indexOf(t.dayStem)));
  bytes.push(Math.max(0, BRANCHES_ORDER.indexOf(t.dayBranch)));
  bytes.push(Math.max(0, EXACT_GODS.indexOf(t.dayGod)));
  bytes.push(Math.max(0, EXACT_GODS.indexOf(t.nightGod)));
  bytes.push(Math.max(0, ["목", "화", "토", "금", "수"].indexOf(t.topVisEl)));
  bytes.push(Math.max(0, ["목", "화", "토", "금", "수"].indexOf(t.topHidEl)));
  return bytesToCode(bytes);
}

export function decodeTendencyCode(code) {
  try {
    const bytes = codeToBytes(code);
    if (!bytes || bytes.length !== 24 || bytes[0] !== 1) return null;
    const scores = {};
    TRAIT_META.forEach((m, i) => { scores[m.id] = { outer: Math.min(100, bytes[1 + i]), inner: Math.min(100, bytes[9 + i]) }; });
    const typeIdx = bytes[17];
    const dSIdx = bytes[18], dBIdx = bytes[19], dayGodIdx = bytes[20], nightGodIdx = bytes[21];
    const visIdx = bytes[22], hidIdx = bytes[23];
    if (typeIdx > 7 || dSIdx > 9 || dBIdx > 11 || dayGodIdx > 9 || nightGodIdx > 9 || visIdx > 4 || hidIdx > 4) return null;
    const els = ["목", "화", "토", "금", "수"];
    const t = buildTendencyObject({
      palja: { dS: STEMS_ORDER[dSIdx], dB: BRANCHES_ORDER[dBIdx], mS: "", mB: "" },
      scores, typeIdx,
      dayGod: EXACT_GODS[dayGodIdx], nightGod: EXACT_GODS[nightGodIdx],
      topVisEl: els[visIdx], topHidEl: els[hidIdx]
    });
    t.isShared = true;
    return t;
  } catch (e) {
    return null;
  }
}

export function tendencyCodeOf(t) { return encodeTendencyCode(t); }

export function tendencyShareUrl(t) {
  const origin = (typeof location !== "undefined" && location.origin && /^https?:/.test(location.protocol)) ? location.origin : "https://saju-match.com";
  const code = encodeTendencyCode(t);
  return `${origin}/?card=${code}`;
}

/* ---------- 카드 렌더링 ---------- */
const cardRegistry = new Map();

export function registerTendencyCard(key, t, opts) {
  cardRegistry.set(key, { t, opts: opts || {} });
}
export function getTendencyCard(key) {
  return cardRegistry.get(key) || null;
}

function barRowHtml(tag, cls, value) {
  const w = Math.max(2, Math.min(100, value));
  return `<div class="tend-bar-row"><span class="tend-bar-tag ${cls}">${tag}</span><span class="tend-bar"><i class="${cls}" style="width:${w}%"></i></span><b class="tend-bar-num">${value}</b></div>`;
}

export function tendencyCardHtml(t, opts = {}) {
  if (!t || !t.type) return "";
  const key = opts.key || "card";
  const variant = opts.variant || "full";
  const isFriend = variant === "friend";
  const showShare = opts.showShare !== false && !isFriend;
  const url = opts.url || tendencyShareUrl(t);
  const g = t.gauges;
  const type = t.type;

  const gaugesHtml = `
    <div class="tend-gauges" aria-label="겉바삭·속촉촉·낮사주·밤사주 점수">
      <div class="tend-gauge g-crisp"><span>겉바삭</span><b>${g.crisp}%</b><i><em style="width:${g.crisp}%"></em></i></div>
      <div class="tend-gauge g-soft"><span>속촉촉</span><b>${g.soft}%</b><i><em style="width:${g.soft}%"></em></i></div>
      <div class="tend-gauge g-day"><span>낮사주</span><b>${g.day}%</b><i><em style="width:${g.day}%"></em></i></div>
      <div class="tend-gauge g-night"><span>밤사주</span><b>${g.night}%</b><i><em style="width:${g.night}%"></em></i></div>
    </div>
    <p class="tend-axis-note">겉사주=남들이 보는 나 · 속사주=가까운 사람만 아는 나 / 낮사주=사회 속의 나 · 밤사주=아무도 모르는 밤의 나</p>`;

  const traitHtml = t.traits.map(tr => {
    const d = tr.gap;
    const gapTxt = d > 0 ? `밤 +${d}` : d < 0 ? `낮 +${-d}` : "반반";
    const gapCls = Math.abs(d) >= 15 ? "big" : Math.abs(d) >= 6 ? "mid" : "small";
    return `<li class="tend-trait" data-trait="${esc(tr.id)}">
      <div class="tend-trait-head"><span class="tend-trait-name"><span aria-hidden="true">${tr.emoji}</span> ${esc(tr.label)}</span><span class="tend-gap ${gapCls}">${esc(gapTxt)}</span></div>
      <p class="tend-trait-quip">“${esc(tr.quip)}”</p>
      ${barRowHtml("낮", "day", tr.outer)}
      ${barRowHtml("밤", "night", tr.inner)}
    </li>`;
  }).join("");

  const brand = isFriend
    ? `<div class="tend-top"><span class="tend-brand">🌗 낮사밤사</span><span class="tend-brand-sub">친구가 보내온 반전 성향 카드</span></div>`
    : `<div class="tend-top"><span class="tend-brand">🌗 낮사밤사</span><span class="tend-brand-sub">낮과 밤이 딴 사람 · 사주 반전형 성향 점수</span></div>`;

  const invite = opts.invite || "너는 무슨 반전형?";
  const shareText = `${t.shareLine}\n👉 ${invite}`;

  const friendCta = isFriend
    ? `<div class="tend-friend-cta">
        <p class="tend-friend-line">“${esc(type.headline)}” — 너는 어떤 반전형이야?</p>
        <a class="tend-cta-btn" href="/#tendency" data-tend-self="1"><span class="tend-cta-main">나도 내 낮사밤사 보기 →</span><span class="tend-cta-sub">“나는 몇 점?”</span></a>
        <p class="tend-friend-sub">이름·생년월일·태어난 시간만 넣으면 바로 내 반전형이 나와요. 기본 결과 무료 · Google 로그인하면 자동 저장 + 무료 인연 매칭.</p>
      </div>`
    : "";

  const actions = showShare
    ? `<div class="tend-actions" data-html2canvas-ignore="true">
        <button type="button" class="tend-share-btn sec-share-btn" id="tend-share-${esc(key)}"
          data-share-btn
          data-share-target="#tend-card-${esc(key)}"
          data-share-title="낮사밤사 — ${esc(type.headline)}"
          data-share-text="${esc(shareText)}"
          data-share-url="${esc(url)}"
          data-share-file="saju-match-namsa.png"
          data-share-bg="#fffdf9"
          data-share-cache="tend-${esc(key)}"><span class="tend-share-main">📤 친구에게 공유하기</span><span class="tend-share-sub">“${esc(invite)}”</span></button>
        <button type="button" class="tend-copy-btn" data-copy-btn data-copy-text="${esc(shareText + "\n" + url)}">🔗 링크만 복사</button>
      </div>`
    : "";

  const ownCta = (variant === "standalone" && opts.standaloneLinks !== false)
    ? `<div class="tend-standalone-links">
        <a class="tend-link-btn" href="/#fortune" data-saju-nav="fortune">☀️ 오늘 운세·내 사주 보기 전체 보기</a>
        <a class="tend-link-btn" href="/#appearance" data-saju-nav="appearance">🔮 사주 외모·이상형 보기</a>
      </div>`
    : "";

  /* 🌙 비밀 해석 연결 — 문구 안의 '아래 비밀 해석'과 바로 아래 '비밀 해석 바로 보기' 버튼 모두
   *    같은 화면 카드 아래 비밀 해석 아코디언으로 이어진다(app.js 가 [data-tend-secret] 클릭을 처리).
   *    공유 이미지에는 문구만 남기고 버튼은 data-html2canvas-ignore 로 뺀다. */
  const secretNote = (!isFriend && opts.showSecretNote !== false)
    ? `<p class="tend-secret-note">🌙 더 은밀한 밤사주 이야기는 <button type="button" class="tend-secret-inline" data-tend-secret="1">아래 비밀 해석</button>에서 이어져요.</p>
    <button type="button" class="tend-secret-cta" data-tend-secret="1" data-html2canvas-ignore="true">
      <span class="tend-secret-cta-text"><span class="tend-secret-cta-main">🌙 비밀 해석 바로 보기</span><span class="tend-secret-cta-sub">은밀한 끌림 · 친밀 궁합 심층</span></span>
      <span class="tend-secret-cta-arrow" aria-hidden="true">→</span>
    </button>`
    : "";

  const guestName = opts.name ? `<p class="tend-name">${esc(opts.name)} 님의 낮사밤사</p>` : "";

  return `<article class="tend-card${isFriend ? " is-friend" : ""}" id="tend-card-${esc(key)}" data-tend-card="${esc(key)}" data-share-scope="1" aria-label="낮사밤사 반전 성향 카드 — ${esc(type.headline)}">
    ${brand}
    ${guestName}
    <h3 class="tend-headline">“${esc(type.headline)}”</h3>
    <p class="tend-type-line"><span class="tend-type-chip">${type.emoji} ${esc(type.short)}</span><span class="tend-type-extra">“${esc(t.extra)}”</span></p>
    <p class="tend-quip">“${esc(t.headlineQuip)}”</p>
    ${gaugesHtml}
    <ul class="tend-traits" aria-label="낮과 밤 성향 지표">${traitHtml}</ul>
    <p class="tend-basis"><span class="tend-basis-k">🔎 사주 근거</span> ${esc(t.basis)}</p>
    ${secretNote}
    ${friendCta}
    ${ownCta}
    ${actions}
    <p class="tend-foot">saju-match.com · 같은 사주면 점수도 늘 같아요 · 링크에는 생년월일이 담기지 않아요</p>
  </article>`;
}

export function setTendencyCard(container, t, opts = {}) {
  const el = typeof container === "string" ? (typeof document !== "undefined" ? document.querySelector(container) : null) : container;
  if (!el || !t) return null;
  const key = opts.key || el.id || "card";
  el.innerHTML = tendencyCardHtml(t, { ...opts, key });
  registerTendencyCard(key, t, opts);
  return el.querySelector(`#tend-card-${key}`) || el.firstElementChild;
}

/* 친구 비교용 두 사람 요약 카드 (궁합 화면) */
export function pairTendencyHtml(myT, otherT, meta = {}) {
  if (!myT || !otherT) return "";
  const mk = (label, t, who) => `<div class="tend-duel-side">
      <span class="tend-duel-who">${esc(label)} · ${esc(who)}</span>
      <b class="tend-duel-type">${t.type.emoji} ${esc(t.type.short)}</b>
      <p class="tend-duel-headline">“${esc(t.type.headline)}”</p>
      <div class="tend-duel-bars">
        <span>낮 ${t.gauges.day}%</span><span>밤 ${t.gauges.night}%</span><span>겉바삭 ${t.gauges.crisp}%</span><span>속촉촉 ${t.gauges.soft}%</span>
      </div>
    </div>`;
  const text = `🌗 우리 둘의 낮사밤사 — 나: ${myT.type.short}(${myT.type.headline}) / ${meta.otherName || "상대"}: ${otherT.type.short}(${otherT.type.headline}) · ${meta.invite || "너희 반전형은?"}`;
  return `<article class="tend-duel-card" id="tend-card-pair" data-share-scope="1" aria-label="우리 둘의 낮사밤사 반전 대결">
    <div class="tend-top"><span class="tend-brand">🌗 우리 둘의 낮사밤사</span><span class="tend-brand-sub">낮과 밤 반전 대결</span></div>
    <div class="tend-duel-grid">
      ${mk("나", myT, meta.myName || "")}
      ${mk("상대", otherT, meta.otherName || "")}
    </div>
    <div class="tend-actions" data-html2canvas-ignore="true">
      <button type="button" class="tend-share-btn sec-share-btn"
        data-share-btn data-share-target="#tend-card-pair"
        data-share-title="우리 둘의 낮사밤사 — ${esc(myT.type.short)} vs ${esc(otherT.type.short)}"
        data-share-text="${esc(text)}"
        data-share-url="${esc(meta.url || "")}"
        data-share-file="saju-match-pair-tendency.png"
        data-share-bg="#fffdf9"><span class="tend-share-main">📤 우리 반전형 공유하기</span></button>
    </div>
  </article>`;
}
