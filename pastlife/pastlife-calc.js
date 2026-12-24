/* ============================================================
 * 사주매치 · 「전생 인연 풀이」 순수 계산 모듈 (pastlife-calc.js v1)
 *  - 두 사람의 생년월일 → 일주(일간·일지) → 전생 관계
 *     ① 일간끼리의 십성 관계 → 주역할(스승과 제자 · 군신/상사와 부하 · 은인 ·
 *        가르쳐 준 제자 · 쌍둥이 같은 동반자 · 의형제이자 라이벌)
 *     ② 일지끼리의 관계(육합·삼합·충·형·파·해·무관계) → 인연의 결
 *     ③ 현재 궁합(computeCompat) — "지금과 어떻게 이어지는지" 한 줄용 점수
 *  - 같은 입력이면 늘 같은 결과(랜덤 없음). DOM·저장소와 무관한 순수 함수만 담는다.
 *  - 일주 계산은 서기력 → 율리우스 적일(JDN) 공식으로 구하며
 *    사주매치의 만세력(lunar-javascript) 일주와 같은 값을 낸다(검증: 1983-10-03 = 甲子).
 * ============================================================ */

import {
  ELEMENTS_KR,
  ELEMENT_HAN,
  STEM_ATTR,
  GEN_NEXT,
  CTRL_NEXT,
  YUKHAP,
  CHUNG,
  SAMHAP,
  computeCompat
} from "../compat-engine.js?v=6";
import { ILJU_BY_HANJA } from "../ilju/ilju-data.js";

export { ELEMENTS_KR, ELEMENT_HAN, YUKHAP, CHUNG, SAMHAP };

export const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
export const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

/* ---------- 1) 생년월일 ↔ 일주 ---------- */

function parseYmd(dob) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob == null ? "" : dob).trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}
export function isValidDate(dob) { return !!parseYmd(dob); }

/* 서기력 날짜 → 율리우스 적일(정오 기준) */
function jdnFromYmd(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const y2 = y + 4800 - a;
  const m2 = m + 12 * a - 3;
  return d + Math.floor((153 * m2 + 2) / 5) + 365 * y2 + Math.floor(y2 / 4) - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045;
}

/* 그날의 60갑자 순번(0 = 甲子). JDN + 49 ≡ 60갑자 순번 (1983-10-03 → 甲子 = 0). */
export function dayIndexFromDate(dob) {
  const p = parseYmd(dob);
  if (!p) return null;
  return (((jdnFromYmd(p.y, p.m, p.d) + 49) % 60) + 60) % 60;
}

/* 날짜만으로 그날의 일주(일간·일지·한자·사전 항목)를 구한다. 시각은 쓰지 않는다. */
export function dayIljuFromDate(dob) {
  const idx = dayIndexFromDate(dob);
  if (idx == null) return null;
  const stem = STEMS[idx % 10];
  const branch = BRANCHES[idx % 12];
  const hanja = stem + branch;
  return { idx, hanja, stem, branch, item: ILJU_BY_HANJA[hanja] || null };
}

/* ---------- 2) URL 토큰 (생년월일 원문이 주소에 드러나지 않게) ----------
 * 1900-01-01부터 지난 날수를 36진수로 적는다. 약 3~4글자. 되돌리면 원래 날짜. */
const EPOCH_1900 = Date.UTC(1900, 0, 1);
export function dateToToken(dob) {
  const p = parseYmd(dob);
  if (!p) return "";
  const days = Math.round((Date.UTC(p.y, p.m - 1, p.d) - EPOCH_1900) / 86400000);
  return days.toString(36);
}
export function dateFromToken(token) {
  const t = String(token == null ? "" : token).trim().toLowerCase();
  if (!/^[0-9a-z]{1,5}$/.test(t)) return null;
  const days = parseInt(t, 36);
  if (!Number.isFinite(days) || days < 0 || days > 80000) return null;
  const dt = new Date(EPOCH_1900 + days * 86400000);
  const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
  const dob = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return parseYmd(dob) ? dob : null;
}

/* ---------- 3) 일간 십성 관계 → 전생의 주역할 ---------- */

/* 내 일간(myStem) 기준으로 상대 일간(otherStem)의 십성 */
export function tenGodOf(myStem, otherStem) {
  const a = STEM_ATTR[myStem], b = STEM_ATTR[otherStem];
  if (!a || !b) return null;
  const samePolar = a.yy === b.yy;
  let category, exact;
  if (a.el === b.el) { category = "비겁"; exact = samePolar ? "비견" : "겁재"; }
  else if (GEN_NEXT[a.el] === b.el) { category = "식상"; exact = samePolar ? "식신" : "상관"; }
  else if (CTRL_NEXT[a.el] === b.el) { category = "재성"; exact = samePolar ? "편재" : "정재"; }
  else if (CTRL_NEXT[b.el] === a.el) { category = "관성"; exact = samePolar ? "편관" : "정관"; }
  else { category = "인성"; exact = samePolar ? "편인" : "정인"; }
  return { category, exact, samePolar, myEl: a.el, otherEl: b.el, myYy: a.yy, otherYy: b.yy };
}

/* 십성 → 역할 키 (재성=스승과 제자 / 관성=군신·상사와 부하 / 인성=은인 /
 *  식상=가르쳐 준 제자 / 비견=쌍둥이 같은 동반자 / 겁재=의형제이자 라이벌) */
export function roleKeyOf(tenGod) {
  if (!tenGod) return null;
  if (tenGod.exact === "비견") return "bigyeon";
  if (tenGod.exact === "겁재") return "geomjae";
  if (tenGod.category === "재성") return "jaeseong";
  if (tenGod.category === "관성") return "gwanseong";
  if (tenGod.category === "인성") return "inseong";
  if (tenGod.category === "식상") return "siksang";
  return null;
}

/* ---------- 3.5) 역할 배분 — 두 사람 중 누가 어느 쪽이었는지 ----------
 * 비대칭 관계(십성 생극 방향):
 *   재성(A가 B를 극)   → A = 스승(master), B = 제자(disciple)
 *   식상(A가 B를 생)   → A = 가르친 스승(teacher), B = 배운 제자(learner)
 *   관성(B가 A를 극)   → B = 군주·상사(ruler), A = 신하·부하(subject)
 *   인성(B가 A를 생)   → B = 은인(benefactor), A = 은혜 받은 쪽(recipient)
 * 대칭 관계:
 *   비견(같은 오행·같은 음양) → 둘 다 쌍둥이 동반자(twin)
 *   겁재(같은 오행·다른 음양) → 양간 = 먼저 덤비는 쪽(challenger), 음간 = 받아치는 쪽(responder)
 *     — 각자 일간의 음양으로 정하므로 A·B 순서를 바꿔도 사람별 역할이 그대로 따라간다. */
export function roleCastOf(aStem, bStem) {
  const tg = tenGodOf(aStem, bStem);
  const roleKey = roleKeyOf(tg);
  if (!roleKey) return null;
  if (roleKey === "jaeseong") return { roleKey, same: false, a: "master", b: "disciple" };
  if (roleKey === "siksang") return { roleKey, same: false, a: "teacher", b: "learner" };
  if (roleKey === "gwanseong") return { roleKey, same: false, a: "subject", b: "ruler" };
  if (roleKey === "inseong") return { roleKey, same: false, a: "recipient", b: "benefactor" };
  if (roleKey === "bigyeon") return { roleKey, same: true, a: "twin", b: "twin" };
  if (roleKey === "geomjae") {
    return {
      roleKey,
      same: false,
      a: tg.myYy === "양" ? "challenger" : "responder",
      b: tg.otherYy === "양" ? "challenger" : "responder"
    };
  }
  return null;
}

/* ---------- 4) 일지 관계 → 인연의 결 ---------- */

/* 형(刑): 삼형(寅巳申·丑戌未)의 두 글자, 상형(子卯), 자형(辰辰·午午·酉酉·亥亥) */
const HYEONG_PAIRS = new Set([
  "寅巳", "巳寅", "巳申", "申巳", "寅申", "申寅",
  "丑戌", "戌丑", "戌未", "未戌", "丑未", "未丑",
  "子卯", "卯子"
]);
const SELF_HYEONG = new Set(["辰", "午", "酉", "亥"]);
/* 파(破) · 해(害) — 육합·충·형에 걸리지 않은 나머지 조합만 기본 결로 쓴다 */
const PA_PAIRS = new Set(["子酉", "酉子", "卯午", "午卯", "辰丑", "丑辰", "未戌", "戌未", "寅亥", "亥寅", "巳申", "申巳"]);
const HAE_PAIRS = new Set(["子未", "未子", "丑午", "午丑", "寅巳", "巳寅", "卯辰", "辰卯", "申亥", "亥申", "酉戌", "戌酉"]);

/* 우선순위: 육합 → 삼합 → 충 → 형 → 파 → 해 → 무관계 */
export function branchRelation(bA, bB) {
  if (!bA || !bB) return null;
  if (YUKHAP[bA] === bB) return "yukhap";
  if (bA !== bB && SAMHAP.some((g) => g.includes(bA) && g.includes(bB))) return "samhap";
  if (CHUNG[bA] === bB) return "chung";
  if (HYEONG_PAIRS.has(bA + bB) || (bA === bB && SELF_HYEONG.has(bA))) return "hyeong";
  if (PA_PAIRS.has(bA + bB)) return "pa";
  if (HAE_PAIRS.has(bA + bB)) return "hae";
  return "none";
}

/* ---------- 5) 현재 궁합 · 결과 묶음 ---------- */

/* 일주만으로 기존 궁합 계산(computeCompat)이 쓰는 요약을 만든다. */
export function iljuSummary(ilju) {
  const stem = ilju && ilju.stem, branch = ilju && ilju.branch;
  if (!stem || !branch) return null;
  return {
    dS: stem,
    dB: branch,
    dayMaster: stem,
    primaryElement: ELEMENTS_KR[stem],
    dayElement: ELEMENTS_KR[stem]
  };
}

export function compatBetween(a, b) {
  const sa = iljuSummary(a), sb = iljuSummary(b);
  if (!sa || !sb) return null;
  return computeCompat(sa, sb);
}

/* 문자열 결정 해시(같은 입력 → 항상 같은 순번) */
export function seedIndex(aKey, bKey, salt, mod) {
  if (!mod || mod < 1) return 0;
  let h = 2166136261;
  const s = `${aKey}|${bKey}|${salt}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % mod;
}

/* 두 사람(이름·생년월일) → 전생 풀이 결과(결정적) */
export function pastlifeResult(a, b) {
  if (!a || !b) return null;
  const ia = dayIljuFromDate(a.dob);
  const ib = dayIljuFromDate(b.dob);
  if (!ia || !ib) return null;
  const tenGod = tenGodOf(ia.stem, ib.stem);
  const roleKey = roleKeyOf(tenGod);
  const cast = roleCastOf(ia.stem, ib.stem);
  const bondKey = branchRelation(ia.branch, ib.branch);
  const compat = compatBetween(ia, ib);
  return {
    a: { name: String(a.name || "").trim().slice(0, 16), dob: a.dob, ilju: ia, summary: iljuSummary(ia) },
    b: { name: String(b.name || "").trim().slice(0, 16), dob: b.dob, ilju: ib, summary: iljuSummary(ib) },
    tenGod,
    roleKey,
    cast,
    bondKey,
    compat
  };
}
