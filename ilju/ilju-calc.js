/* ============================================================
 * 사주매치 · 「나와 찰떡인 사주 TOP 5」 순수 계산 모듈 (ilju-calc.js v1)
 *  - 내 사주(일주 중심)와 60갑자 일주를 기존 compat-engine.js 의
 *    computeCompat(궁합 점수)으로 하나씩 비교해 TOP 5를 뽑는다.
 *  - 월별/일별 만세력 계산은 lunar-javascript(Solar) 전역을 그대로 쓴다.
 *  - DOM·저장소와 무관한 순수 함수만 담는다(단위 테스트 대상).
 * ============================================================ */

import {
  buildSajuSummaryFromInputs,
  computeCompat,
  ELEMENTS_KR,
  ELEMENT_HAN,
  CHEONGAN_HAP,
  YUKHAP,
  CHUNG,
  SAMHAP
} from "../compat-engine.js?v=6";
import { ILJU_LIST, ILJU_BY_HANJA, resolveIlju } from "./ilju-data.js";

export { ILJU_LIST, ILJU_BY_HANJA, resolveIlju };

const EL_KO = { "목": "목", "화": "화", "토": "토", "금": "금", "수": "수" };
const EL_JA = { "목": "木", "화": "火", "토": "土", "금": "金", "수": "水" };
/* 오행 이름 뒤에 붙는 목적격 조사 (목·금은 받침 있음 → 을, 화·토·수 → 를) */
const EL_EUL = { "목": "을", "화": "를", "토": "를", "금": "을", "수": "를" };

/* 일주(한자 두 글자)만으로 computeCompat 이 쓰는 요약을 만든다. */
export function iljuSummary(hanja) {
  const item = ILJU_BY_HANJA[hanja];
  if (!item) return null;
  return {
    dS: item.stem,
    dB: item.branch,
    dayMaster: item.stem,
    primaryElement: ELEMENTS_KR[item.stem],
    dayElement: ELEMENTS_KR[item.stem]
  };
}

/* 내 사주 계산 — 기존 홈/궁합과 같은 buildSajuSummaryFromInputs 를 그대로 쓴다.
 *  birthTime: "HH:MM", opts.timeUnknown 이면 시주 없이(정오 기준) 계산한다. */
export function mySummaryFromInputs(birthDate, birthTime, opts = {}) {
  const time = /^\d{2}:\d{2}$/.test(birthTime || "") ? birthTime : "12:00";
  const built = buildSajuSummaryFromInputs(birthDate, time, { timeUnknown: !!opts.timeUnknown });
  if (!built) return null;
  return built.summary;
}

/* 날짜(생년월일)만으로 그날의 일주(한자)를 구한다. 일주는 태어난 날짜만으로 정해진다. */
export function dayIljuFromDate(birthDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDate || ""));
  if (!m) return null;
  if (typeof Solar === "undefined") return null;
  try {
    const solar = Solar.fromYmdHms(Number(m[1]), Number(m[2]), Number(m[3]), 12, 0, 0);
    const bazi = solar.getLunar().getEightChar();
    const hanja = bazi.getDayGan() + bazi.getDayZhi();
    return ILJU_BY_HANJA[hanja] ? hanja : null;
  } catch (_) {
    return null;
  }
}

/* 한 일주와 내 사주를 비교한 점수 */
export function compatFor(mySummary, hanja) {
  const other = iljuSummary(hanja);
  if (!mySummary || !other) return null;
  return computeCompat(mySummary, other);
}

/* 60갑자 전체 순위 — 점수 내림차순, 동점이면 인연(일지) → 성향(오행) → 현실 → 60갑자 순서. */
export function rankAll(mySummary) {
  if (!mySummary || !mySummary.dS || !mySummary.dB) return [];
  const rows = ILJU_LIST.map((item) => {
    const compat = computeCompat(mySummary, iljuSummary(item.hanja));
    return { ...item, compat };
  });
  rows.sort((a, b) =>
    b.compat.overall - a.compat.overall ||
    b.compat.sexual - a.compat.sexual ||
    b.compat.personality - a.compat.personality ||
    b.compat.wealth - a.compat.wealth ||
    a.idx - b.idx
  );
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

export function topIlju(mySummary, n = 5) {
  return rankAll(mySummary).slice(0, n);
}

/* 60갑자 안에서 그 일주가 몇 위인지 */
export function rankOf(mySummary, hanja) {
  const rows = rankAll(mySummary);
  return rows.find((r) => r.hanja === hanja) || null;
}

/* 관계 태그 — 점수 계산에는 넣지 않고, 이유 문장을 풀어 주는 데만 쓴다. */
export function relationTags(mySummary, hanja) {
  const item = ILJU_BY_HANJA[hanja];
  if (!mySummary || !item) return [];
  const my = { dS: mySummary.dS, dB: mySummary.dB };
  const tags = [];
  if (YUKHAP[my.dB] === item.branch) tags.push("yukhap");
  else if (CHUNG[my.dB] === item.branch) tags.push("chung");
  else if (SAMHAP.some((g) => g.includes(my.dB) && g.includes(item.branch))) tags.push("samhap");
  if (CHEONGAN_HAP[my.dS] === item.stem) tags.push("cheongan");
  if (my.dS === item.stem && my.dB === item.branch) tags.push("same");
  return tags;
}

/* "당신과 잘 맞는 이유" 한 줄 — 일지 관계 + 일간 오행 관계를 짧게 잇는다. */
export function reasonFor(mySummary, hanja) {
  const compat = compatFor(mySummary, hanja);
  const item = ILJU_BY_HANJA[hanja];
  if (!compat || !item) return { ko: "", ja: "" };
  const myEl = ELEMENTS_KR[mySummary.dS];
  const otherEl = ELEMENTS_KR[item.stem];
  const elKo = EL_KO[myEl] + "·" + EL_KO[otherEl];
  const elJa = EL_JA[myEl] + "・" + EL_JA[otherEl];

  let branchKo, branchJa;
  if (compat.sexual === 98) {
    branchKo = "일지가 육합 — 있을수록 가까워지는 인연";
    branchJa = "日支が六合 — 一緒にいるほど近づくご縁";
  } else if (compat.sexual === 85) {
    branchKo = "일지가 삼합 — 같은 방향을 보면 통하는 인연";
    branchJa = "日支が三合 — 同じ方角を向くと通じるご縁";
  } else if (compat.sexual === 40) {
    branchKo = "일지가 충 — 끌림과 부딪침이 함께 있는 인연";
    branchJa = "日支が沖 — 惹かれ合いとぶつかり合いが同居するご縁";
  } else {
    branchKo = "일지가 무난히 어울려 — 오래 편안한 인연";
    branchJa = "日支が穏やかに馴染む — 長く心地よいご縁";
  }

  let elLineKo, elLineJa;
  if (compat.personality === 90) {
    elLineKo = `상대의 ${otherEl} 기운이 내 ${myEl}${EL_EUL[myEl]} 살려 줘요`;
    elLineJa = `相手の${EL_JA[otherEl]}の気があなたの${EL_JA[myEl]}を生かす相生`;
  } else if (compat.personality === 85) {
    elLineKo = `내 ${myEl} 기운이 상대의 ${otherEl}${EL_EUL[otherEl]} 키워 줘요`;
    elLineJa = `あなたの${EL_JA[myEl]}の気が相手の${EL_JA[otherEl]}を育てる相生`;
  } else if (compat.personality === 70) {
    elLineKo = `같은 ${myEl} 기운끼리라 통하는 게 빨라요`;
    elLineJa = `同じ${EL_JA[myEl]}の気どうしで意が通じやすい`;
  } else if (compat.personality === 50) {
    elLineKo = `내 ${myEl} 기운이 상대의 ${otherEl}${EL_EUL[otherEl]} 이끌어요`;
    elLineJa = `あなたの${EL_JA[myEl]}の気が相手の${EL_JA[otherEl]}を導く関係`;
  } else {
    elLineKo = `상대의 ${otherEl} 기운이 나를 다잡아 줘요`;
    elLineJa = `相手の${EL_JA[otherEl]}の気があなたを律する関係`;
  }

  const tags = relationTags(mySummary, hanja);
  return {
    ko: `${branchKo} · ${elLineKo}`,
    ja: `${branchJa}・${elLineJa}`,
    elKo,
    elJa,
    tags
  };
}

/* 다가오는 그 일주 날짜 — "태어난 날의 간지가 이 일주"인 가장 가까운 날(오늘 포함 60일 안). */
export function nextDateForIlju(hanja, fromDate = new Date()) {
  if (typeof Solar === "undefined" || !ILJU_BY_HANJA[hanja]) return null;
  const base = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  for (let i = 0; i < 61; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    try {
      const gan = Solar.fromYmd(d.getFullYear(), d.getMonth() + 1, d.getDate()).getLunar().getDayInGanZhi();
      if (gan === hanja) return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), isToday: i === 0 };
    } catch (_) { /* ignore */ }
  }
  return null;
}

export function formatDate(dt, lang) {
  if (!dt) return "";
  return lang === "ja" ? `${dt.y}年${dt.m}月${dt.d}日` : `${dt.y}년 ${dt.m}월 ${dt.d}일`;
}

/* 상대(친구) 일주 확인용 — 날짜만으로 일주와 내 궁합·순위를 구한다. */
export function checkFriendDate(mySummary, birthDate) {
  const hanja = dayIljuFromDate(birthDate);
  if (!hanja) return null;
  const item = ILJU_BY_HANJA[hanja];
  const compat = compatFor(mySummary, hanja);
  const ranked = rankOf(mySummary, hanja);
  return {
    hanja,
    item,
    compat,
    rank: ranked ? ranked.rank : null,
    total: 60,
    inTop5: !!(ranked && ranked.rank <= 5),
    reason: reasonFor(mySummary, hanja)
  };
}

export { ELEMENT_HAN };
