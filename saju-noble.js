/* ============================================================
 * 사주매치 · 사주 귀격(희소성) 엔진 + 심층/비밀 해석 + 잠금 해제 공통 모듈 (v2)
 *  - 홈(app.js) · 내 사주 보기·오늘 운세(#fortune) · 운명의 사랑 매칭(matching/matching.js)이 함께 불러 쓴다.
 *  - 격국(格局) · 납음오행(納音) · 귀인(貴人) · 12신살·특수 신살 → 귀격 등급·상위 %·원국 별칭
 *  - 3개 섹션(① 사주 귀격 등급 · ② 고전 세부 해석 · ③ 비밀 해석)을
 *    헤더 핵심 요약 + [펼쳐보기/접기] 버튼 아코디언으로 열고 닫는다.
 *  - SAJU_MONETIZATION.sections 로 버튼(섹션)별 독립 정책 ('free' | 'ad' | 'ad_preview' | 'paid')
 * ============================================================ */

import {
  ELEMENTS, ELEMENTS_KR, EL_INDEX, ELEMENT_HAN, ELEMENT_COLOR, GEN_NEXT, CTRL_NEXT, TEN_GODS_MAP,
  STEMS_ORDER, BRANCHES_ORDER, YIN_YANG_STEM, BRANCH_KO, JIJANGGAN, PILLAR_META,
  GYEOKGUK_INFO, GYEOKGUK_BASE, NAEUM_TABLE,
  GUIIN_INFO, CHEONEUL_MAP, TAEJUK_MAP, MUNCHANG_MAP, CHEONDEOK_MAP, WOLDOEK_MAP, GEUMYEO_MAP,
  SINSAL12_NAMES, SINSAL12_INFO, SINSAL12_START, DOHWA_BRANCHES, DOHWA_BY_SAMHAP, HONGYEOM_BY_STEM,
  BAECKHO_PILLARS, GOEGANG_PILLARS, YANGIN_MAP, SPECIAL_SINSAL_INFO, DOHWA_FLAVOR,
  YUKHAP_PAIRS, YUKHAP_EL, CHUNG_PAIRS, PA_PAIRS, HAE_PAIRS, SAMHAP_GROUPS, BANGHAP_GROUPS,
  CHEONGAN_HAP, CHEONGAN_HAP_EL, CHEONGAN_CHUNG,
  SEASON_JOHU, EL_SUPPLEMENT,
  EL_SEX_BASE, EL_SEX_TEASER, DB_PREF, DB_PREF_SHORT, EL_SKIN, DOHWA_SEX, HONGYEOM_SEX, SECRET_POINT, SECRET_CAUTION,
  ADVICE_MOVES
} from "./saju-noble-data.js?v=1";

/* ------------------------------------------------------------
 * 1) 수익화 설정 — 버튼(섹션)별 독립 정책 스위치
 *    SAJU_MONETIZATION.sections 의 각 값만 한 줄 바꾸면 그 버튼에만 잠금 정책이 적용됩니다.
 *      'free'       : [현재] 광고·결제 없이 버튼을 누르면 즉시 펼쳐짐
 *      'ad_preview' : 잠금 미리보기 → AdSense 보상형(adBreak) 우선 호출,
 *                     미승인·미응답 시 스폰서 안내(fallbackCountdownSec초) 후 해금
 *      'ad'         : 보상형 광고를 끝까지 시청(adViewed)해야만 해금 (광고 미승인이면 잠금 유지)
 *      'paid'       : 유료 결제(프리미엄 리포트 시트) 후 해금 — premiumPriceLabel · onPurchaseRequest 훅
 *    sections:
 *      noble          : ① 사주 귀격 등급
 *      classic        : ② 고전 세부 해석
 *      secret         : ③ 비밀 해석(성적 기질·연애 취향 / 상대 속궁합 심층)
 *      matchingCompat : 매칭 상대 상세 ① 궁합·외모/인기 비교
 *      matchingReport : 매칭 상대 상세 ⑤ 사주 궁합 리포트
 *      matchingAdvice : 매칭 상대 상세 ⑥ 관계 조언·대화 주제
 *      matchingProfile: 매칭 상대 상세 ⑦ 상대 프로필
 *      matchingMore   : 매칭 '추천 인연 더보기'
 * ------------------------------------------------------------ */
export const SAJU_MONETIZATION = {
  sections: {
    noble: "free",          // ① 사주 귀격 등급
    classic: "free",        // ② 고전 세부 해석
    secret: "free",         // ③ 비밀 해석(성적 기질·연애 취향 / 속궁합)
    matchingCompat: "free", // 매칭 상대 상세 ① 궁합·외모/인기 비교
    matchingReport: "free", // 매칭 상대 상세 ⑤ 사주 궁합 리포트
    matchingAdvice: "free", // 매칭 상대 상세 ⑥ 관계 조언·대화 주제
    matchingProfile: "free",// 매칭 상대 상세 ⑦ 상대 프로필
    matchingMore: "free"    // 매칭 추천 인연 더보기
  },
  showPaidUi: false,              // matching 열람권(충전) UI — sections.matchingMore==='paid' 이면 자동으로 true
  adsenseClient: "ca-pub-7863183620197765",
  unlockAdBreakType: "reward",
  unlockAdBreakName: "saju-noble-unlock",
  fallbackCountdownSec: 3,        // ad_preview: 광고 미준비 시 스폰서 안내(초)
  adResponseTimeoutMs: 8000,
  premiumPriceLabel: "1,900원",   // paid: 프리미엄 심층 리포트 가격 표시
  onPurchaseRequest: null         // paid: 결제창 연동 훅 (결제 성공 시 grantPremium() 호출)
};

const SECTION_MODES = ["free", "ad", "ad_preview", "paid"];
const SECTION_LABELS = {
  noble: "사주 귀격 등급",
  classic: "고전 세부 해석",
  secret: "비밀 성적 기질·속궁합 심층",
  matchingCompat: "궁합·외모·인기 비교",
  matchingReport: "사주 궁합 리포트",
  matchingAdvice: "관계 조언·대화 주제",
  matchingProfile: "상대 프로필",
  matchingMore: "추천 인연 더보기"
};

/* 섹션별 모드 조회 — 설정이 없거나 잘못된 값이면 'free'(오픈)로 안전하게 처리 */
export function getSectionMode(section) {
  const sections = SAJU_MONETIZATION.sections || {};
  const mode = sections[section];
  return SECTION_MODES.includes(mode) ? mode : "free";
}
export function isSectionFree(section) {
  return getSectionMode(section) === "free";
}
if (typeof window !== "undefined") window.SAJU_MONETIZATION = SAJU_MONETIZATION;
export const SHOW_PAID_UI = !!SAJU_MONETIZATION.showPaidUi || getSectionMode("matchingMore") === "paid";

/* ------------------------------------------------------------
 * 2) 세션 내 해금 상태 + 보상형 광고/스폰서 안내/유료 결제 시트
 * ------------------------------------------------------------ */
const UNLOCK_STORE_KEY = "sajuNobleUnlocked:v1";
let unlockedKeys = (() => {
  try {
    const arr = JSON.parse(sessionStorage.getItem(UNLOCK_STORE_KEY) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) { return new Set(); }
})();
function persistUnlocked() {
  try { sessionStorage.setItem(UNLOCK_STORE_KEY, JSON.stringify([...unlockedKeys])); } catch (_) { /* ignore */ }
}
/* 섹션별 해금 여부 — free 는 항상 열림, paid 는 프리미엄 결제 후 열림, 그 외는 세션 해금 키 */
export function isSectionUnlocked(section, key) {
  const mode = getSectionMode(section);
  if (mode === "free") return true;
  if (mode === "paid" && isPremiumActive()) return true;
  return !!(key && unlockedKeys.has(key));
}
export function isNobleUnlocked(key, section) {
  if (!key) return false;
  const sec = section || (key.includes(":") ? key.slice(key.lastIndexOf(":") + 1) : null);
  return isSectionUnlocked(sec, key);
}
export function markNobleUnlocked(key) {
  if (!key) return;
  unlockedKeys.add(key);
  persistUnlocked();
}
export function isPremiumActive() {
  try { return localStorage.getItem("sajuNoblePremium") === "1"; } catch (_) { return false; }
}
export function grantPremium() {
  try { localStorage.setItem("sajuNoblePremium", "1"); } catch (_) { /* ignore */ }
}

let overlayRoot = null;
let overlayCancel = null;

function ensureOverlay() {
  if (overlayRoot && overlayRoot.isConnected) return overlayRoot;
  overlayRoot = document.createElement("div");
  overlayRoot.id = "nob-overlay";
  overlayRoot.className = "nob-overlay hidden";
  document.body.appendChild(overlayRoot);
  return overlayRoot;
}
function showOverlay(html) {
  const root = ensureOverlay();
  root.className = "nob-overlay";
  root.innerHTML = `<div class="nob-modal-backdrop"><div class="nob-modal" role="dialog" aria-modal="true">${html}</div></div>`;
  return root;
}
function hideOverlay() {
  overlayCancel = null;
  if (overlayRoot) { overlayRoot.className = "nob-overlay hidden"; overlayRoot.innerHTML = ""; }
}

function playRewardAd(opts = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (v) => { if (settled) return; settled = true; clearTimeout(timer); resolve(v); };
    const adEnabled = opts.adEnabled !== false;
    const provider = opts.adProvider || "adsense_adbreak";
    const canAdBreak = adEnabled && provider === "adsense_adbreak" && typeof window.adBreak === "function";
    if (!canAdBreak) { finish(null); return; }
    try {
      window.adBreak({
        type: opts.adBreakType || SAJU_MONETIZATION.unlockAdBreakType,
        name: opts.adBreakName || SAJU_MONETIZATION.unlockAdBreakName,
        beforeAd: () => { clearTimeout(timer); },
        afterAd: () => {},
        beforeReward: (showAdFn) => {
          clearTimeout(timer);
          try { showAdFn(); } catch (_) { finish(null); }
        },
        adViewed: () => finish(true),
        adDismissed: () => finish(false),
        adBreakDone: (info) => {
          if (settled) return;
          const st = String((info && info.breakStatus) || "");
          if (st === "viewed") return finish(true);
          if (st === "dismissed") return finish(false);
          finish(null); // not-ready · unavailable · unfilled · network-error · timeout 등
        }
      });
      const timeout = Math.max(1000, Number(opts.timeoutMs) || SAJU_MONETIZATION.adResponseTimeoutMs || 8000);
      timer = setTimeout(() => { if (!settled) finish(null); }, timeout);
    } catch (_) { finish(null); }
  });
}

function openSponsorCountdown(opts = {}) {
  return new Promise((resolve) => {
    const sec = Math.max(1, Number(opts.fallbackSec) || SAJU_MONETIZATION.fallbackCountdownSec || 3);
    let remain = sec;
    let timer = null;
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      hideOverlay();
      resolve(!!ok);
    };
    const title = opts.title || "잠시만요";
    const heading = opts.heading || "심층 해석을 준비하고 있어요";
    const desc = opts.desc || "잠시만 기다리면 잠금이 풀려요.";
    showOverlay(`
      <div class="nob-modal-head"><h3>${escHtml(title)}</h3><button type="button" class="nob-modal-x" data-nob-cancel aria-label="닫기">✕</button></div>
      <div class="nob-sponsor">
        <div class="nob-spinner" aria-hidden="true"></div>
        <span class="nob-sponsor-badge">스폰서 안내</span>
        <h3>${escHtml(heading)}</h3>
        <p>${escHtml(desc)}</p>
        <div class="nob-progress"><span id="nob-progress-bar"></span></div>
        <p class="nob-count"><b id="nob-count-sec">${sec}</b>초 후 열려요</p>
      </div>
      <div class="nob-modal-actions"><button type="button" class="nob-btn-ghost" data-nob-cancel>나중에 보기</button></div>
    `);
    overlayCancel = () => done(false);
    const root = overlayRoot;
    root.querySelectorAll("[data-nob-cancel]").forEach(b => b.addEventListener("click", () => done(false)));
    const bar = root.querySelector("#nob-progress-bar");
    const secEl = root.querySelector("#nob-count-sec");
    const paint = () => {
      if (secEl) secEl.textContent = String(Math.max(0, remain));
      if (bar) bar.style.width = `${Math.round(((sec - Math.max(0, remain)) / sec) * 100)}%`;
    };
    paint();
    timer = setInterval(() => {
      remain -= 1;
      paint();
      if (remain <= 0) done(true);
    }, 1000);
  });
}

function paidSheetItemsHtml(section) {
  const locked = (k) => getSectionMode(k) !== "free" || k === section;
  const items = [];
  if (locked("noble")) items.push(`<li><b>사주 귀격 등급</b> — 격국·납음·귀인·신살로 읽은 희소성 등급과 원국 별칭, 현실 조언</li>`);
  if (locked("classic")) items.push(`<li><b>고전 세부 해석</b> — 격국 성패 · 용신 작동 원리 · 납음오행 심화 · 귀인·12신살 발현 시기 · 합충형파해</li>`);
  if (locked("secret")) items.push(`<li><b>비밀 해석</b> — 타고난 성적 기질 · 끌리는 분위기와 스킨십 취향 · 주도와 반응의 온도 · 속궁합</li>`);
  if (locked("matchingCompat")) items.push(`<li><b>궁합·외모·인기 비교</b> — 상대의 외모·인기 등급과 나와 비교한 체감 포인트</li>`);
  if (locked("matchingReport")) items.push(`<li><b>사주 궁합 리포트</b> — 종합 궁합 점수 · 오행 밸런스 · 성격·재물·속궁합 해석</li>`);
  if (locked("matchingAdvice")) items.push(`<li><b>관계 조언·대화 주제</b> — 상대 성향 분석 · 관계 조언 · 첫 데이트 · 주의할 점</li>`);
  if (locked("matchingProfile")) items.push(`<li><b>상대 프로필</b> — 자기소개 · 가치관 · 데이트 스타일 · 관심사 · 사주 단자</li>`);
  if (locked("matchingMore")) items.push(`<li><b>추천 인연 더보기</b> — 궁합 점수가 높은 다음 인연을 이어서 보기</li>`);
  if (!items.length) items.push(`<li><b>프리미엄 리포트</b> — 잠긴 심층 해석 전체 열기</li>`);
  return items.join("");
}

function openPaidSheet(opts = {}) {
  const price = SAJU_MONETIZATION.premiumPriceLabel || "1,900원";
  const hook = typeof SAJU_MONETIZATION.onPurchaseRequest === "function";
  showOverlay(`
    <div class="nob-modal-head"><h3>프리미엄 심층 리포트</h3><button type="button" class="nob-modal-x" data-nob-close aria-label="닫기">✕</button></div>
    <div class="nob-paid">
      <p class="nob-paid-lead">잠긴 해석을 한 번에 열어 보세요.</p>
      <ul class="nob-paid-list">${paidSheetItemsHtml(opts.section)}</ul>
      <div class="nob-paid-price"><span>${escHtml(opts.paidTitle || "프리미엄 리포트")}</span><b>${escHtml(price)}</b></div>
      ${hook
        ? `<button type="button" class="nob-buy-btn" data-nob-buy>결제하고 바로 열기 · ${escHtml(price)}</button>`
        : `<button type="button" class="nob-buy-btn" disabled>결제 연동 준비 중</button>`}
      <p class="nob-paid-note">${hook ? "결제가 완료되면 잠긴 해석이 바로 열려요." : "지금은 결제 연동을 준비하고 있어요. 조금만 기다려 주세요."}</p>
    </div>
    <div class="nob-modal-actions"><button type="button" class="nob-btn-ghost" data-nob-close>닫기</button></div>
  `);
  const root = overlayRoot;
  const close = () => hideOverlay();
  overlayCancel = close;
  root.querySelectorAll("[data-nob-close]").forEach(b => b.addEventListener("click", close));
  const buy = root.querySelector("[data-nob-buy]");
  if (buy && hook) {
    buy.addEventListener("click", () => {
      try {
        const r = SAJU_MONETIZATION.onPurchaseRequest({ priceLabel: price, opts });
        if (r && typeof r.then === "function") r.catch(() => {});
      } catch (e) { console.warn("[noble] purchase hook failed:", e); }
    });
  }
}

/* 섹션별 게이트:
 *  free → 즉시 열림 / ad_preview·ad → 보상형 광고 우선, 미승인 시 스폰서 안내(ad_preview만 해금) / paid → 결제 시트 */
export async function requestNobleUnlock(section, key, opts = {}) {
  // 이전 시그니처(requestNobleUnlock(key, opts) · requestAdUnlock(null, opts))도 안전하게 처리
  if (section == null && key && typeof key === "object") { opts = key; key = null; section = opts.section; }
  else if (typeof section === "string" && key && typeof key === "object") {
    opts = key;
    const oldKey = section;
    section = opts.section || (oldKey.includes(":") ? oldKey.slice(oldKey.lastIndexOf(":") + 1) : oldKey);
    key = oldKey;
  }
  const mode = getSectionMode(section);
  if (mode === "free") { if (key) markNobleUnlocked(key); return { ok: true, via: "free" }; }
  if (key && unlockedKeys.has(key)) return { ok: true, via: "session" };
  if (mode === "paid") {
    if (isPremiumActive()) { if (key) markNobleUnlocked(key); return { ok: true, via: "premium" }; }
    openPaidSheet({ ...opts, section, paidTitle: opts.paidTitle || SECTION_LABELS[section] || "프리미엄 리포트" });
    return { ok: false, reason: "pay-required" };
  }
  if (opts.bypassAds) { if (key) markNobleUnlocked(key); return { ok: true, via: "bypass" }; }
  const ad = await playRewardAd(opts);
  if (ad === true) { if (key) markNobleUnlocked(key); return { ok: true, via: "ad" }; }
  if (ad === false) return { ok: false, reason: "ad-dismissed" };
  if (mode === "ad_preview") {
    const ok = await openSponsorCountdown(opts);
    if (ok) { if (key) markNobleUnlocked(key); return { ok: true, via: "preview" }; }
    return { ok: false, reason: "dismissed" };
  }
  return { ok: false, reason: "ad-unavailable" };
}
/* 단독 보상형 해금 별칭(이전 코드 호환) */
export const requestAdUnlock = requestNobleUnlock;

function showNobleToast(msg) {
  let t = document.getElementById("nob-toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "nob-toast";
    t.className = "nob-toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showNobleToast._t);
  showNobleToast._t = setTimeout(() => t.classList.remove("show"), 2600);
}

/* ------------------------------------------------------------
 * 3) 명리 계산 유틸
 * ------------------------------------------------------------ */
function escHtml(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function getTenGodGroup(dmEl, otherEl) {
  if (!otherEl || EL_INDEX[dmEl] == null || EL_INDEX[otherEl] == null) return "";
  return TEN_GODS_MAP[(EL_INDEX[otherEl] - EL_INDEX[dmEl] + 5) % 5];
}
function getExactTenGod(dayStem, targetChar) {
  if (!targetChar) return "";
  const tg = getTenGodGroup(ELEMENTS_KR[dayStem], ELEMENTS_KR[targetChar]);
  if (!tg) return "";
  const same = YIN_YANG_STEM[dayStem] === YIN_YANG_STEM[targetChar];
  if (tg === "재성") return same ? "편재" : "정재";
  if (tg === "관성") return same ? "편관" : "정관";
  if (tg === "인성") return same ? "편인" : "정인";
  if (tg === "식상") return same ? "식신" : "상관";
  if (tg === "비겁") return same ? "비견" : "겁재";
  return tg;
}
function elementOfTenGod(dayEl, god) {
  if (!dayEl) return null;
  if (god === "비겁") return dayEl;
  if (god === "식상") return GEN_NEXT[dayEl];
  if (god === "재성") return CTRL_NEXT[dayEl];
  if (god === "관성") return Object.keys(CTRL_NEXT).find(e => CTRL_NEXT[e] === dayEl) || null;
  if (god === "인성") return Object.keys(GEN_NEXT).find(e => GEN_NEXT[e] === dayEl) || null;
  return null;
}
function countPalja(palja) {
  const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  const stemCounts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  const branchCounts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  Object.values(palja).forEach(ch => { const el = ELEMENTS_KR[ch]; if (el) counts[el]++; });
  PILLAR_META.forEach(p => {
    const se = ELEMENTS_KR[palja[p.s]]; if (se) stemCounts[se]++;
    const be = ELEMENTS_KR[palja[p.b]]; if (be) branchCounts[be]++;
  });
  return { counts, stemCounts, branchCounts };
}
function pairHarmonyInfo(counts, stemCounts, branchCounts, e1, e2) {
  const a = Math.max(0, Number(counts[e1] || 0));
  const b = Math.max(0, Number(counts[e2] || 0));
  const sum = a + b;
  const present = a >= 1 && b >= 1;
  const hasSplit = !!(stemCounts && branchCounts);
  let splitOk = true;
  if (hasSplit) splitOk = ((stemCounts[e1] || 0) + (stemCounts[e2] || 0) >= 1) && ((branchCounts[e1] || 0) + (branchCounts[e2] || 0) >= 1);
  const harmony = present && sum >= 3 && splitOk;
  const strong = harmony && (Math.min(a, b) >= 2 || sum >= 4);
  return { a, b, sum, present, harmony, strong, hasSplit };
}

/* ------------------------------------------------------------
 * 4) 격국(格局)
 * ------------------------------------------------------------ */
function computeGyeokguk(palja, counts) {
  const mB = palja.mB;
  const dayEl = ELEMENTS_KR[palja.dS];
  const hidden = JIJANGGAN[mB] || [];
  const jeonggi = hidden[hidden.length - 1] || "";
  const otherStems = [palja.yS, palja.mS, palja.hS].filter(Boolean);
  let chosen = jeonggi;
  let basis = "정기";
  let exposedAt = null;
  if (otherStems.includes(jeonggi)) {
    exposedAt = ["yS", "mS", "hS"].find(k => palja[k] === jeonggi) || null;
  } else {
    for (let i = hidden.length - 2; i >= 0; i--) {
      const st = hidden[i];
      if (otherStems.includes(st)) {
        chosen = st;
        basis = i === 0 ? "여기" : "중기";
        exposedAt = ["yS", "mS", "hS"].find(k => palja[k] === st) || null;
        break;
      }
    }
  }
  const god = getExactTenGod(palja.dS, chosen) || "비견";
  let name;
  if (god === "비견") name = "건록격";
  else if (god === "겁재") name = YIN_YANG_STEM[palja.dS] === "양" ? "양인격" : "월겁격";
  else name = god + "격";
  const info = GYEOKGUK_INFO[name] || GYEOKGUK_INFO["정관격"];
  const groupEl = ELEMENTS_KR[chosen] || dayEl;
  const groupCount = counts[groupEl] || 0;
  const seongpae = evaluateSeongpae(dayEl, counts, god);
  return {
    name, han: info.han, line: info.line, plain: info.plain, role: info.role, advice: info.advice,
    god, chosenStem: chosen, chosenHan: ELEMENT_HAN[groupEl] || "", basis, exposed: !!exposedAt, exposedAt,
    groupEl, groupCount, dayEl, seongpae, estimated: false
  };
}
function evaluateSeongpae(dayEl, counts, god) {
  const inEl = elementOfTenGod(dayEl, "인성");
  const mySide = (counts[dayEl] || 0) + (inEl ? (counts[inEl] || 0) : 0);
  const singang = mySide >= 4;
  const hungry = ["정관", "편관", "정재", "편재", "식신", "상관"].includes(god);
  if (hungry) {
    if (singang) return { singang, ok: true, label: "성(成)", text: "일간에 힘이 있어(신강) 격의 기운을 감당하는 성(成)의 구조예요. 격을 받쳐 줄 재성·식상·관성이 원국에 있어 역할이 또렷하게 드러나요." };
    return { singang, ok: false, label: "보완 필요", text: "격은 반듯하나 일간의 힘이 약해(신약) 격을 감당할 인성·비겁의 도움이 필요해요. 배움과 조력자를 가까이 둘 때 격이 살아나요." };
  }
  if (god === "비견" || god === "겁재") {
    if (singang) return { singang, ok: false, label: "덜어 냄 필요", text: "일간의 기운이 넘쳐(신강) 힘이 겹치는 구조예요. 재성·관성으로 기운을 덜어내는 역할이 있어야 균형이 잡혀요." };
    return { singang, ok: true, label: "성(成)", text: "일간이 유연해(신약) 스스로 일어서는 격의 기운을 잘 받아들이는 구조예요. 재성·식상으로 결실을 만들 때 빛나요." };
  }
  if (!singang) return { singang, ok: true, label: "성(成)", text: "일간이 유연해(신약) 인성의 도움을 잘 받아들이는 성(成)의 구조예요. 배움과 귀인의 도움이 곧 힘이 돼요." };
  return { singang, ok: false, label: "중화 필요", text: "일간이 강해(신강) 인성이 더해지면 넘칠 수 있어요. 식상·재성으로 표현하고 결실 맺는 역할이 균형을 잡아 줘요." };
}
function summaryGyeokguk(tg, dS) {
  let name;
  if (tg === "비겁") name = YIN_YANG_STEM[dS] === "양" ? "건록격" : "월겁격";
  else if (tg === "관성") name = "관성격";
  else if (tg === "재성") name = "재성격";
  else if (tg === "인성") name = "인성격";
  else name = "식상격";
  const info = GYEOKGUK_INFO[name];
  return {
    name, han: info.han, line: info.line, plain: info.plain, role: info.role, advice: info.advice,
    god: tg, chosenStem: "", chosenHan: "", basis: "", exposed: false, exposedAt: null,
    groupEl: "", groupCount: 0, dayEl: "", seongpae: null, estimated: true
  };
}

/* ------------------------------------------------------------
 * 5) 납음오행(納音五行)
 * ------------------------------------------------------------ */
function naeumOf(pillar) {
  if (!pillar || pillar.length < 2) return null;
  const s = STEMS_ORDER.indexOf(pillar[0]);
  const b = BRANCHES_ORDER.indexOf(pillar[1]);
  if (s < 0 || b < 0) return null;
  let k = -1;
  for (let i = 0; i < 60; i++) { if (i % 10 === s && i % 12 === b) { k = i; break; } }
  if (k < 0) return null;
  const row = NAEUM_TABLE[Math.floor(k / 2)];
  return { pillar, name: row[0], han: row[1], el: row[2], desc: row[3] };
}
function naeumRelation(day, year) {
  if (!year) return "";
  const d = day.el, y = year.el;
  if (d === y) return `일주와 년주의 납음이 모두 ${d}(${ELEMENT_HAN[d]})이라 타고난 색이 한결같이 이어져요.`;
  if (GEN_NEXT[y] === d) return `년주 ${y} 기운이 일주 ${d} 기운을 살리는 상생(년→일)이라 초년의 바탕이 나를 키워 줘요.`;
  if (GEN_NEXT[d] === y) return `일주 ${d} 기운이 년주 ${y} 기운으로 이어지는 상생(일→년)이라 내가 가문과 주변을 밝히는 쪽이에요.`;
  return `일주 ${d} 기운과 년주 ${y} 기운이 서로 누르는 상극 관계 — 다른 결을 오가며 절제와 균형을 배우는 조합이에요.`;
}
function naeumElRelation(dayEl, nEl) {
  if (!nEl) return "";
  if (dayEl === nEl) return `일간 ${dayEl}과 일주 납음 ${nEl}이 같은 기운이라 타고난 본색이 선명하고 자기 결이 뚜렷해요.`;
  if (GEN_NEXT[dayEl] === nEl) return `일간 ${dayEl}이 납음 ${nEl}을 생(生)하는 흐름 — 내 기운이 바탕을 키워 주어 주변의 도움이 자연스럽게 붙어요.`;
  if (GEN_NEXT[nEl] === dayEl) return `납음 ${nEl}이 일간 ${dayEl}을 생(生)하는 흐름 — 타고난 바탕이 나를 받쳐 주어 회복이 빠른 편이에요.`;
  if (CTRL_NEXT[dayEl] === nEl) return `일간 ${dayEl}이 납음 ${nEl}을 누르는 흐름 — 내가 바탕을 다스려 결실을 만들어요.`;
  return `납음 ${nEl}이 일간 ${dayEl}을 누르는 흐름 — 절제와 균형을 배우며 성숙해지는 조합이에요.`;
}
function computeNaeum(palja, dayEl) {
  const day = naeumOf(palja.dS + palja.dB);
  const year = naeumOf(palja.yS + palja.yB);
  const safeDay = day || { pillar: palja.dS + palja.dB, name: "—", han: "", el: dayEl, desc: "납음 정보 없음" };
  return { day: safeDay, year: year || null, relText: naeumRelation(safeDay, year), elText: naeumElRelation(dayEl, safeDay.el) };
}

/* ------------------------------------------------------------
 * 6) 귀인 · 12신살 · 특수 신살 · 합충형파해
 * ------------------------------------------------------------ */
function positionsOfBranch(palja, target) {
  const out = [];
  PILLAR_META.forEach(p => { if (palja[p.b] === target) out.push({ key: p.b, name: p.name, short: p.short }); });
  return out;
}
function positionsOfChar(palja, target) {
  const out = [];
  PILLAR_META.forEach(p => {
    if (palja[p.s] === target) out.push({ key: p.s, name: p.name, short: p.short });
    if (palja[p.b] === target) out.push({ key: p.b, name: p.name, short: p.short });
  });
  return out;
}
function pushGuiin(list, targets, name, palja, useAllChars) {
  if (!targets || !targets.length) return;
  const positions = [];
  targets.forEach(t => {
    const ps = useAllChars ? positionsOfChar(palja, t) : positionsOfBranch(palja, t);
    ps.forEach(x => { if (!positions.some(y => y.key === x.key)) positions.push(x); });
  });
  if (positions.length) {
    const info = GUIIN_INFO[name];
    list.push({ name, han: info.han, desc: info.desc, positions });
  }
}
function detectGuiin(palja) {
  const dS = palja.dS, mB = palja.mB;
  const list = [];
  pushGuiin(list, CHEONEUL_MAP[dS], "천을귀인", palja, false);
  pushGuiin(list, TAEJUK_MAP[dS], "태극귀인", palja, false);
  pushGuiin(list, MUNCHANG_MAP[dS], "문창귀인", palja, false);
  pushGuiin(list, GEUMYEO_MAP[dS], "금여록", palja, false);
  pushGuiin(list, CHEONDEOK_MAP[mB] ? [CHEONDEOK_MAP[mB]] : [], "천덕귀인", palja, true);
  pushGuiin(list, WOLDOEK_MAP[mB] ? [WOLDOEK_MAP[mB]] : [], "월덕귀인", palja, true);
  list.sort((a, b) => (GUIIN_INFO[b.name].score - GUIIN_INFO[a.name].score));
  return list;
}
function detectGuiinSummary(dS, branches) {
  const list = [];
  const check = (targets, name) => {
    if (!targets || !targets.length) return;
    const pos = [];
    targets.forEach(t => { if (branches.includes(t)) pos.push({ key: "dB", name: "일주", short: "일" }); });
    if (pos.length) { const info = GUIIN_INFO[name]; list.push({ name, han: info.han, desc: info.desc, positions: pos }); }
  };
  check(CHEONEUL_MAP[dS], "천을귀인");
  check(TAEJUK_MAP[dS], "태극귀인");
  check(MUNCHANG_MAP[dS], "문창귀인");
  check(GEUMYEO_MAP[dS], "금여록");
  list.sort((a, b) => (GUIIN_INFO[b.name].score - GUIIN_INFO[a.name].score));
  return list;
}
function detectTwelve(palja) {
  const start = SINSAL12_START[palja.dB];
  if (!start) return [];
  const startIdx = BRANCHES_ORDER.indexOf(start);
  const hits = [];
  PILLAR_META.forEach(p => {
    const idx = BRANCHES_ORDER.indexOf(palja[p.b]);
    if (idx < 0) return;
    const name = SINSAL12_NAMES[(idx - startIdx + 12) % 12];
    let hit = hits.find(h => h.name === name);
    if (!hit) { hit = { name, desc: SINSAL12_INFO[name].desc, positions: [], ref: "일지 기준" }; hits.push(hit); }
    hit.positions.push({ key: p.b, name: p.name, short: p.short });
  });
  hits.sort((a, b) => (SINSAL12_INFO[b.name].score - SINSAL12_INFO[a.name].score));
  return hits;
}
function detectSpecial(palja) {
  const list = [];
  const dohwaPos = [];
  PILLAR_META.forEach(p => { if (DOHWA_BRANCHES.includes(palja[p.b])) dohwaPos.push({ key: p.b, name: p.name, short: p.short }); });
  const fromYear = DOHWA_BY_SAMHAP[palja.yB] || "";
  const fromDay = DOHWA_BY_SAMHAP[palja.dB] || "";
  const hitYear = !!fromYear && [palja.mB, palja.dB, palja.hB].includes(fromYear);
  const hitDay = !!fromDay && [palja.yB, palja.mB, palja.hB].includes(fromDay);
  const addPos = (t) => { if (!t) return; PILLAR_META.forEach(p => { if (palja[p.b] === t && !dohwaPos.some(x => x.key === p.b)) dohwaPos.push({ key: p.b, name: p.name, short: p.short }); }); };
  if (hitYear) addPos(fromYear);
  if (hitDay) addPos(fromDay);
  if (dohwaPos.length) list.push({ name: "도화살", desc: SPECIAL_SINSAL_INFO["도화살"].desc, positions: dohwaPos, dohwaHit: !!(hitYear || hitDay) });

  const hongT = HONGYEOM_BY_STEM[palja.dS];
  const hongPos = [];
  if (hongT) PILLAR_META.forEach(p => { if (palja[p.b] === hongT) hongPos.push({ key: p.b, name: p.name, short: p.short }); });
  if (hongPos.length) list.push({ name: "홍염살", desc: SPECIAL_SINSAL_INFO["홍염살"].desc, positions: hongPos });

  const yangT = YANGIN_MAP[palja.dS];
  const yangPos = [];
  if (yangT) PILLAR_META.forEach(p => { if (palja[p.b] === yangT) yangPos.push({ key: p.b, name: p.name, short: p.short }); });
  if (yangPos.length) list.push({ name: "양인살", desc: SPECIAL_SINSAL_INFO["양인살"].desc, positions: yangPos });

  const baeckhoPos = [], goegangPos = [];
  PILLAR_META.forEach(p => {
    const gz = palja[p.s] + palja[p.b];
    if (BAECKHO_PILLARS.includes(gz)) baeckhoPos.push({ key: p.k, name: p.name, short: p.short, gz });
    if (GOEGANG_PILLARS.includes(gz)) goegangPos.push({ key: p.k, name: p.name, short: p.short, gz });
  });
  if (baeckhoPos.length) list.push({ name: "백호살", desc: SPECIAL_SINSAL_INFO["백호살"].desc, positions: baeckhoPos });
  if (goegangPos.length) list.push({ name: "괴강살", desc: SPECIAL_SINSAL_INFO["괴강살"].desc, positions: goegangPos });
  return list;
}
function hasPair(list, a, b) {
  return list.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
}
function computeInteractions(palja) {
  const out = [];
  const bItems = PILLAR_META.map(p => ({ key: p.b, b: palja[p.b], name: p.name, short: p.short }));
  const sItems = PILLAR_META.map(p => ({ key: p.s, s: palja[p.s], name: p.name, short: p.short }));
  const pairTxt = (A, B) => `${A.name} ${A.b} ↔ ${B.name} ${B.b}`;
  for (let i = 0; i < bItems.length; i++) {
    for (let k = i + 1; k < bItems.length; k++) {
      const A = bItems[i], B = bItems[k];
      if (A.b === B.b) {
        if (["辰", "午", "酉", "亥"].includes(A.b)) {
          out.push({ label: "지지 자형", html: `${pairTxt(A, B)} — <b>자형(自刑)</b>. 스스로를 몰아붙이는 완벽주의·불면·소화기 예민함이 생기기 쉬워요. 일정에 여백을 두세요.` });
        }
        continue;
      }
      if (hasPair(YUKHAP_PAIRS, A.b, B.b)) {
        const el = YUKHAP_EL[`${A.b}${B.b}`] || YUKHAP_EL[`${B.b}${A.b}`] || "";
        out.push({ label: "지지 육합", html: `${pairTxt(A, B)} — <b>육합(${A.b}${B.b}合${el})</b>. 가까운 사람과 단단히 묶이는 합으로 배우자·동업·가족과의 유대가 좋아요. 다만 기대는 만큼 재정·약속은 분명히 하세요.` });
      }
      if (hasPair(CHUNG_PAIRS, A.b, B.b)) {
        out.push({ label: "지지 충", html: `${pairTxt(A, B)} — <b>충(${A.b}${B.b}沖)</b>. 정면으로 부딪히는 배열로 변화·이동·관계의 전환이 잦고 기회와 시험을 함께 몰고 와요. 큰 결정은 한 번 더 확인하세요.` });
      }
      const hyeongGroup = [["寅", "巳", "申"], ["丑", "戌", "未"]].find(g => g.includes(A.b) && g.includes(B.b));
      const isSangHyeong = hasPair([["子", "卯"]], A.b, B.b);
      if (hyeongGroup || isSangHyeong) {
        out.push({ label: isSangHyeong ? "지지 상형" : "지지 형", html: `${pairTxt(A, B)} — <b>형(${A.b}${B.b}刑)</b>. 신경 쓰이는 마찰·수술·법적 문제 같은 매듭이 생기기 쉬워요. 감정의 앙금을 오래 두지 말고 정기 검진을 챙기세요.` });
      }
      if (hasPair(PA_PAIRS, A.b, B.b)) {
        out.push({ label: "지지 파", html: `${pairTxt(A, B)} — <b>파(${A.b}${B.b}破)</b>. 중간에 깨지거나 방향이 바뀌기 쉬운 결이에요. 계약·약속은 말보다 문서로 남기세요.` });
      }
      if (hasPair(HAE_PAIRS, A.b, B.b)) {
        out.push({ label: "지지 해", html: `${pairTxt(A, B)} — <b>해(${A.b}${B.b}害)</b>. 은근한 오해와 피로가 쌓이기 쉬워요. 마음에 담아 두지 말고 말로 풀어내세요.` });
      }
    }
  }
  SAMHAP_GROUPS.forEach(g => {
    if (g.b.every(b => bItems.some(x => x.b === b))) {
      out.push({ label: "삼합", html: `원국에 ${g.b.join("·")} <b>삼합 ${g.el}局</b>이 성립해요 — 같은 계절 기운이 모여 ${g.el} 기운이 그릇을 이루는 강한 합이에요. 이 기운을 일·활동의 방향으로 쓰면 큰 힘이 돼요.` });
    }
  });
  BANGHAP_GROUPS.forEach(g => {
    if (g.b.every(b => bItems.some(x => x.b === b))) {
      out.push({ label: "방합", html: `원국에 ${g.b.join("·")} <b>방합 ${g.el}局</b>이 성립해요 — 같은 계절의 기운이 한 방향으로 모여 ${g.el} 기운이 매우 강해요. 장점을 살리되 과하면 고집으로 굳지 않게 하세요.` });
    }
  });
  for (let i = 0; i < sItems.length; i++) {
    for (let k = i + 1; k < sItems.length; k++) {
      const A = sItems[i], B = sItems[k];
      if (CHEONGAN_HAP[A.s] === B.s) {
        const el = CHEONGAN_HAP_EL[`${A.s}${B.s}`] || CHEONGAN_HAP_EL[`${B.s}${A.s}`] || "";
        out.push({ label: "천간합", html: `${A.name} ${A.s} ↔ ${B.name} ${B.s} — <b>천간합(${A.s}${B.s}合${el})</b>. 두 역할이 하나로 묶여 ${el} 기운으로 수렴해요 — 사람과의 관계에서 합이 잘 통해요.` });
      } else if (CHEONGAN_CHUNG[A.s] === B.s) {
        out.push({ label: "천간충", html: `${A.name} ${A.s} ↔ ${B.name} ${B.s} — <b>천간충(${A.s}${B.s}沖)</b>. 생각과 말의 방향이 부딪히는 자리예요. 젊은 시기의 이동·전직 에너지로 쓰면 좋아요.` });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------
 * 7) 특징(features) · 점수 · 등급 · 원국 별칭
 * ------------------------------------------------------------ */
function buildFeatures(o) {
  const counts = o.counts;
  const dayEl = o.dayEl;
  const foodEl = GEN_NEXT[dayEl];
  const gwanEl = elementOfTenGod(dayEl, "관성");
  const jaeEl = CTRL_NEXT[dayEl];
  const inEl = elementOfTenGod(dayEl, "인성");
  const weakestEl = [...ELEMENTS].sort((a, b) => (counts[a] || 0) - (counts[b] || 0))[0];
  const strongestEl = [...ELEMENTS].sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
  return {
    scope: o.scope, dayEl, dS: o.dS, dB: o.dB, dbEl: o.dbEl || ELEMENTS_KR[o.dB] || "",
    branches: o.branches || [], monthEl: o.monthEl || "",
    dohwaCount: o.dohwaCount || 0, dohwaBranches: o.dohwaBranches || [], dohwaHit: !!o.dohwaHit,
    hongTarget: o.hongTarget || "", hongyeomCount: o.hongyeomCount || 0,
    foodEl, foodCount: counts[foodEl] || 0,
    gwanEl, gwanCount: gwanEl ? (counts[gwanEl] || 0) : 0,
    jaeEl, jaeCount: counts[jaeEl] || 0,
    inEl, inCount: inEl ? (counts[inEl] || 0) : 0,
    biCount: counts[dayEl] || 0,
    weakestEl, strongestEl
  };
}
const GRADE_TABLE = [
  { key: "특급", grade: "특급 귀격", min: 86, max: 101, topLo: 1, topHi: 3 },
  { key: "S", grade: "S", min: 77, max: 86, topLo: 4, topHi: 9 },
  { key: "A+", grade: "A+", min: 68, max: 77, topLo: 10, topHi: 18 },
  { key: "A", grade: "A", min: 59, max: 68, topLo: 19, topHi: 30 },
  { key: "B+", grade: "B+", min: 50, max: 59, topLo: 31, topHi: 45 },
  { key: "B", grade: "B", min: 0, max: 50, topLo: 46, topHi: 65 }
];
function gradeFor(score) {
  const g = GRADE_TABLE.find(x => score >= x.min && score < x.max) || GRADE_TABLE[GRADE_TABLE.length - 1];
  const span = Math.max(1, g.max - g.min);
  const frac = Math.min(1, Math.max(0, (score - g.min) / span));
  const topPct = Math.round(g.topHi - (g.topHi - g.topLo) * frac);
  return { gradeKey: g.key, grade: g.grade, topPct: Math.max(g.topLo, Math.min(g.topHi, topPct)) };
}
function pickAlias({ counts, dayEl, gk, guiinNames, features, harmony }) {
  const cands = [];
  const add = (alias, sub, pts) => cands.push({ alias, sub, pts });
  const mw = harmony.mw || {}; const mok = harmony.mok || {};
  if (mw.harmony) add("맑은 금수쌍청", `금(金)과 수(水)가 맑게 어우러진 — ${mw.strong ? "선명하게 빛나는 " : ""}청순·세련의 원국`, 40 + (mw.strong ? 10 : 0));
  if (mok.harmony) add("환한 목화통명", "목(木)과 화(火)가 환하게 트인 — 지성과 화사함이 함께 빛나는 원국", 38 + (mok.strong ? 10 : 0));
  if ((counts["수"] || 0) >= 3 && ((counts["수"] || 0) >= 4 || dayEl === "수")) add("깊은 밤의 잠룡", "수(水) 기운이 깊게 고인 — 때를 기다렸다 크게 오르는 잠룡", 36 + (counts["수"] || 0) * 2);
  if ((counts["목"] || 0) >= 3 && dayEl === "목") add("하늘로 오르는 청목", "목(木) 기운이 곧게 뻗은 — 멈추지 않고 자라는 청목", 34 + (counts["목"] || 0) * 2);
  if ((counts["화"] || 0) >= 3) add("한낮의 불꽃", "화(火) 기운이 환하게 타오르는 — 주변을 밝히는 불꽃", 33 + (counts["화"] || 0) * 2);
  if ((counts["금"] || 0) >= 3) add("벼려 낸 보검", "금(金) 기운이 단단히 벼려진 — 결단의 보검", 33 + (counts["금"] || 0) * 2);
  if ((counts["토"] || 0) >= 3) add("우직한 대지", "토(土) 기운이 넉넉히 쌓인 — 흔들리지 않는 대지", 32 + (counts["토"] || 0) * 2);
  if (guiinNames.includes("천을귀인") && guiinNames.length >= 2) add("옥을 품은 귀인", "천을귀인을 비롯한 귀인이 원국에 함께한 — 귀인의 손이 닿는 원국", 35 + guiinNames.length * 2);
  if (features.dohwaCount >= 2 || (features.dohwaCount >= 1 && features.hongyeomCount >= 1)) add("꽃처럼 번지는 도화", "도화와 홍염이 어우러진 — 사람을 끄는 빛이 번지는 원국", 31 + features.dohwaCount * 3 + features.hongyeomCount * 2);
  if ((counts["금"] || 0) >= 2 && (counts["수"] || 0) >= 2) add("서리 내린 물가", "금(金)이 수(水)를 살찌우는 — 맑고 차분한 물가", 30 + (counts["금"] || 0) * (counts["수"] || 0));
  if ((counts["목"] || 0) >= 2 && (counts["화"] || 0) >= 2) add("봄날의 청룡", "목(木)이 화(火)를 밀어 올리는 — 봄볕처럼 뻗는 원국", 30 + (counts["목"] || 0) * (counts["화"] || 0));
  const gkAlias = {
    "정관격": "청렴한 옥의 정관", "편관격": "폭풍을 가르는 장수", "정재격": "곳간을 채우는 살림꾼",
    "편재격": "큰 물을 가르는 사공", "정인격": "글을 품은 스승", "편인격": "달빛 아래의 현자",
    "식신격": "복을 나르는 복덩이", "상관격": "판을 뒤집는 재담가", "건록격": "스스로 선 자수성가",
    "양인격": "칼을 품은 리더", "월겁격": "함께 크는 동지",
    "관성격": "청렴한 옥의 정관", "재성격": "곳간을 채우는 살림꾼", "인성격": "글을 품은 스승",
    "식상격": "복을 나르는 복덩이", "비겁격": "스스로 선 자수성가"
  };
  add(gkAlias[gk.name] || "제 갈 길을 아는 원국", `${gk.name}의 결을 타고난 — ${gk.line}`, 20);
  cands.sort((a, b) => b.pts - a.pts);
  return { alias: cands[0].alias, aliasSub: cands[0].sub };
}

/* ------------------------------------------------------------
 * 8) 무료 기본 층 · 고전 세부 해석 · 비밀 해석 문장 생성
 * ------------------------------------------------------------ */
function buildFree({ gk, nap, guiin, twelve, special, features, counts, advices }) {
  const tags = [];
  tags.push(`격국 ${gk.name}`);
  tags.push(`납음 ${nap.day.name}`);
  guiin.slice(0, 2).forEach(g => tags.push(g.name));
  twelve.slice(0, 2).forEach(s => tags.push(s.name));
  special.slice(0, 3).forEach(s => tags.push(s.name));
  const plainLines = [
    { k: "격국 · 타고난 역할 유형", t: `${gk.name} — ${gk.line}` },
    { k: "납음 · 타고난 기운의 색", t: `일주 ${nap.day.name}(${nap.day.el}) — ${nap.day.desc}` },
    { k: "귀인 · 결정적 순간의 은인", t: guiin.length ? `${guiin.map(g => `${g.name}(${g.positions.map(p => p.short).join("·")})`).join(", ")} — ${guiin[0].desc}` : "뚜렷한 귀인살은 없지만, 조언을 구하는 습관이 귀인을 부릅니다." },
    { k: "12신살 · 인생 리듬의 별표", t: [...twelve.slice(0, 4).map(s => `${s.name}(${s.positions[0].short})`), ...special.slice(0, 3).map(s => s.name)].join(" · ") || "특별한 신살이 적어 담백하게 흐르는 편" }
  ];
  return { tags, plainLines, advices };
}
function buildAdvices({ gk, guiin, twelve, special, features, counts, scope }) {
  const advices = [];
  advices.push(gk.advice);
  const weak = features.weakestEl;
  const weakN = counts[weak] || 0;
  if (weakN <= 1) {
    const sp = EL_SUPPLEMENT[weak];
    advices.push(`${weak}(${ELEMENT_HAN[weak]}) 기운이 ${weakN}개로 옅어요 — 생활 속 ${sp.color} 소품과 ${sp.habit} 루틴으로 ${weak} 기운을 채우세요.`);
  } else {
    advices.push(`오행이 비교적 고른 편이에요 — 가장 강한 ${features.strongestEl}(${ELEMENT_HAN[features.strongestEl]}) 기운을 발산할 활동(일·운동·취미) 하나를 꾸준히 가지세요.`);
  }
  const has = (nm) => guiin.some(g => g.name === nm) || twelve.some(t => t.name === nm) || special.some(s => s.name === nm);
  let adv3 = "";
  for (const nm of ["천을귀인", "장성살", "화개살", "역마살", "도화살", "홍염살"]) {
    if (has(nm)) { adv3 = ADVICE_MOVES[nm]; break; }
  }
  if (!adv3) adv3 = "큰 결정은 오전에, 지출과 계약은 하루 묵혀 확인하는 습관이 사주를 가장 단단하게 지켜 줍니다.";
  advices.push(adv3);
  return advices.slice(0, 3);
}

function buildClassic(parts) {
  const { gk, nap, guiin, twelve, special, features, counts, dayEl, palja } = parts;
  const sections = [];
  const mB = palja ? palja.mB : "";

  /* 1) 격국 성패 */
  let s1 = "";
  if (palja) {
    const gEl = ELEMENTS_KR[gk.chosenStem] || gk.groupEl;
    const gHan = ELEMENT_HAN[gEl] || "";
    const exMeta = gk.exposedAt ? PILLAR_META.find(p => p.s === gk.exposedAt) : null;
    s1 += `월지 ${mB}(${BRANCH_KO[mB]})의 ${gk.basis} ${gk.chosenStem}${gHan} — `;
    s1 += gk.exposed
      ? `${exMeta ? exMeta.name : "천간"}에 투간(透干)해 격이 또렷하게 섰어요. `
      : `천간에 드러나지 않아 격의 힘이 원국 안에 은근히 머물러요. 천간으로 드러나는 때 사회적 성취가 커져요. `;
    s1 += `일간 ${palja.dS}(${dayEl}) 기준으로 이 글자는 ${gk.god}에 해당해 <b>${gk.name}(${gk.han})</b>을 이뤄요. `;
    s1 += `${gk.seongpae.text} `;
    const gCount = gk.groupCount || 0;
    s1 += `격의 기운 ${gEl}(${gHan})은 원국에 ${gCount}개 — ${gCount >= 2 ? "격이 살아 있는 편이라 그 역할이 직업·관계에서 분명하게 드러나요." : "격의 뿌리가 얇아 한 분야를 깊게 파며 키워야 힘이 돼요."}`;
  } else {
    s1 = `공개된 요약 기준이라 월지의 정기·지장간을 모두 보지 못해 <b>${gk.name}</b> 계열로 읽었어요. ${gk.line} — ${gk.seongpae ? gk.seongpae.text : ""}`;
  }
  sections.push({ h: "격국 성패 — 타고난 역할의 그릇", b: s1 });

  /* 2) 용신 작동 원리 */
  let s2 = "";
  if (palja) {
    const season = SEASON_JOHU[mB] || { el: features.weakestEl, why: "원국의 균형을 잡아 주는" };
    const jc = counts[season.el] || 0;
    s2 += `이 사주는 ${mB}(${BRANCH_KO[mB]})월생 — 조후(調候)로는 ${season.el}(${ELEMENT_HAN[season.el]}) 기운이 ${season.why} 역할을 해요. `;
    s2 += `원국에 ${season.el} 기운이 ${jc}개 ${jc === 0 ? "없어 의식적으로 채워 줄 때 운이 트여요. " : jc === 1 ? "은은하게 살아 있어 결정적일 때 힘을 내요. " : "든든히 살아 있어 회복이 빠르고 귀인의 도움도 따라요. "}`;
    const weak = features.weakestEl;
    const sing = gk.seongpae ? gk.seongpae.singang : false;
    s2 += `일간은 ${sing ? "신강(에너지 강함)" : "신약(에너지 유연함)"}이라 억부(抑扶)로는 ${weak}(${ELEMENT_HAN[weak]}) 기운이 ${sing ? "넘치는 기운을 덜어 주는" : "부족한 일간을 받쳐 주는"} 용신 자리예요. `;
    s2 += `용신이란 사주에서 가장 약한 곳을 메워 균형을 잡아 주는 열쇠 기운이에요. ${weak} 기운이 들어오는 해·달에는 막혔던 일이 풀리고, 반대로 ${features.strongestEl}(${ELEMENT_HAN[features.strongestEl]}) 기운이 과하게 겹치는 때는 결정을 미루는 게 좋아요.`;
  } else {
    s2 = `공개된 요약에는 월지가 없어 조후용신을 단정하기 어려워요. 원국에서 가장 옅은 ${features.weakestEl}(${ELEMENT_HAN[features.weakestEl]}) 기운을 보충하는 것이 지금 보이는 열쇠예요.`;
  }
  sections.push({ h: "용신 작동 원리 — 균형의 열쇠", b: s2 });

  /* 3) 납음오행 심화 */
  let s3 = `일주 ${nap.day.pillar}의 납음은 <b>${nap.day.name}(${nap.day.han}) ${nap.day.el}</b> — ${nap.day.desc}. 나이 들어서까지 실어 가는 타고난 결이에요. `;
  if (nap.year) {
    s3 += `년주 ${nap.year.pillar}의 납음은 <b>${nap.year.name}(${nap.year.han}) ${nap.year.el}</b> — ${nap.year.desc}. 초년·가문의 바탕을 보여 주지요. `;
    s3 += `${nap.relText} `;
  } else {
    s3 += `년주는 공개 요약에 없어 일주 납음만 풀었어요. `;
  }
  s3 += `${nap.elText} `;
  const nCount = counts[nap.day.el] || 0;
  s3 += `원국에 ${nap.day.el}(${ELEMENT_HAN[nap.day.el]}) 기운이 ${nCount}개 — ${nCount >= 2 ? "납음의 빛이 원국에서 살아 있어 그 색이 진하게 드러나요." : "납음의 빛이 옅어 의식적으로 그 오행을 채울 때 납음의 복이 살아나요."}`;
  sections.push({ h: "납음오행 심화 — 타고난 기운의 색", b: s3 });

  /* 4) 귀인 · 12신살 발현 시기 */
  let s4 = "";
  if (guiin.length) {
    s4 += `<ul class="nob-ul">` + guiin.map(g => {
      const posTxt = g.positions.map(p => {
        const m = PILLAR_META.find(x => x.b === p.key || x.s === p.key);
        return `${p.name}${m ? `(${m.stage})` : ""}`;
      }).join(", ");
      const stageNote = g.positions.map(p => {
        const m = PILLAR_META.find(x => x.b === p.key || x.s === p.key);
        return m ? m.stageText : "";
      }).filter(Boolean)[0] || "";
      return `<li><b>${g.name}(${g.han})</b> — ${g.desc}. ${posTxt}에 자리해요. ${stageNote}</li>`;
    }).join("") + `</ul>`;
  } else {
    s4 += `<p>뚜렷한 귀인살은 원국에 없어요. 다만 귀인은 대운·연운에서도 들어오니, 결정적 순간에 주변의 조언을 구하는 습관이 귀인을 부릅니다.</p>`;
  }
  if (twelve.length) {
    s4 += `<p class="nob-p-sub"><b>일지 ${features.dB} 기준 12신살</b></p><ul class="nob-ul">` + twelve.map(s => {
      const p0 = s.positions[0];
      const m = p0 ? PILLAR_META.find(x => x.b === p0.key) : null;
      return `<li><b>${s.name}</b>(${s.positions.map(p => p.short).join("·")}) — ${s.desc}. ${m ? m.stageText : ""}</li>`;
    }).join("") + `</ul>`;
  }
  if (special.length) {
    s4 += `<p class="nob-p-sub"><b>특수 신살</b></p><ul class="nob-ul">` + special.map(s => `<li><b>${s.name}</b>(${s.positions.map(p => p.short).join("·")}) — ${s.desc}</li>`).join("") + `</ul>`;
  }
  sections.push({ h: "귀인 · 12신살 발현 시기", b: s4 });

  /* 5) 합·충·형·파·해 */
  if (palja) {
    const inter = computeInteractions(palja);
    const s5 = inter.length
      ? `<ul class="nob-ul">` + inter.map(x => `<li><b>${x.label}</b> — ${x.html}</li>`).join("") + `</ul>`
      : `<p>원국에 두드러진 합·충·형·파·해가 없어 기복이 적고 자기 페이스를 지키기 쉬운 담백한 구조예요.</p>`;
    sections.push({ h: "원국 내 합 · 충 · 형 · 파 · 해 세부", b: s5 });
  } else {
    sections.push({ h: "원국 내 합 · 충 · 형 · 파 · 해 세부", b: `<p>공개된 요약에는 월지·시주가 없어 전체 합·충을 세밀하게 보기는 어려워요. 일지 관계는 상세 궁합 리포트에서 이어서 확인하세요.</p>` });
  }
  return sections;
}

function computeLead(f) {
  let lead = 50;
  lead += (YIN_YANG_STEM[f.dS] === "양") ? 10 : -10;
  lead += (f.biCount >= 2 ? 8 : f.biCount === 1 ? 3 : 0);
  lead += (f.jaeCount >= 2 ? 8 : f.jaeCount === 1 ? 3 : -2);
  lead += (f.foodCount >= 2 ? 5 : f.foodCount === 1 ? 2 : 0);
  lead -= (f.gwanCount >= 2 ? 10 : f.gwanCount === 1 ? 4 : 0);
  lead -= (f.inCount >= 2 ? 6 : f.inCount === 1 ? 2 : 0);
  return Math.max(20, Math.min(80, Math.round(lead / 5) * 5));
}
function buildSecretSingle(f) {
  const dayEl = f.dayEl;
  const dohwaText = f.dohwaBranches.length
    ? f.dohwaBranches.map(b => DOHWA_SEX[b]).filter(Boolean).join(" ")
    : "도화지(子·午·卯·酉)가 원국에 없어 자극적인 끌림보다 차분한 매력으로 스며드는 편이에요.";
  const hongText = f.hongyeomCount >= 1 ? HONGYEOM_SEX : "홍염살이 원국에 없어 첫눈보다 가까워질수록 진가가 드러나는 스타일이에요.";
  const temper = [];
  if (f.foodCount >= 2) temper.push("식상이 살아 있어 표현·스킨십·분위기 연출에 능하고 상대의 반응을 즐기는 표현형이에요.");
  if (f.gwanCount >= 2) temper.push("관성 기운이 있어 절제와 규율, 허락된 틀 안에서의 긴장에 끌리는 면이 있어요.");
  if (f.jaeCount >= 2) temper.push("재성이 있어 주도권을 잡고 챙기는 역할에서 흥분을 느껴요.");
  if (f.biCount >= 2) temper.push("비겁이 있어 자존심과 주도권을 중시하고 서로 밀고 당기는 기싸움에 설레요.");
  if (f.inCount >= 2) temper.push("인성이 있어 분위기·감정의 여운과 상대의 배려에서 깊은 만족을 느껴요.");
  const temperText = temper.slice(0, 2).join(" ") || "오행이 고르게 섞여 있어 그날의 분위기와 상대에 따라 온도가 유연하게 바뀌는 타입이에요.";
  const dbEl = f.dbEl || dayEl;
  const dbDohwa = DOHWA_BRANCHES.includes(f.dB);
  const sec1 = `${EL_SEX_BASE[dayEl]} ${dohwaText} ${hongText} ${temperText}`;
  const sec2 = `일지 ${f.dB}(${BRANCH_KO[f.dB] || f.dB}·${dbEl}) — 배우자궁이자 친밀감의 자리예요. ${DB_PREF[dbEl] || ""} ${dbDohwa ? "일지에 도화가 자리해 가까운 관계일수록 끌림이 배가되고 스킨십의 온도가 빠르게 올라가요." : "일지에 도화가 없어 자극보다 편안함과 신뢰에서 애정이 깊어지는 편이에요."} ${EL_SKIN[dayEl] || ""}`;
  const lead = computeLead(f);
  const leadText = lead >= 60
    ? "주도형 — 먼저 분위기를 잡고 리드할 때 흥분이 커요. 다만 상대가 따라올 틈을 주는 '멈춤'이 리듬을 살려요."
    : lead <= 40
      ? "반응형 — 상대가 분위기를 이끌 때 긴장과 설렘이 커지고, 허락된 순간에 폭발하는 타입이에요."
      : "교대형 — 주도와 반응을 번갈아 가며 흐름을 주고받을 때 가장 깊게 몰입해요.";
  const sec3 = `일간 ${f.dS}(${YIN_YANG_STEM[f.dS]}간) 기준 주도 ${lead} : 반응 ${100 - lead}. ${leadText}`;
  const sec4 = `${SECRET_POINT[dayEl] || ""} ${SECRET_CAUTION}`;
  const flavor = f.dohwaBranches.length ? f.dohwaBranches.map(b => BRANCH_KO[b]).join("·") : "없음";
  return {
    headline: `도화 ${flavor} · 홍염 ${f.hongyeomCount}개 · 일지 ${f.dB}(${dbEl})`,
    teaser: `도화 ${flavor} · 홍염 ${f.hongyeomCount}개 · 일지 ${f.dB}(${dbEl}) — ${EL_SEX_TEASER[dayEl]}`,
    lead,
    sections: [
      { h: "타고난 성적 기질", b: sec1 },
      { h: "끌리는 분위기와 스킨십 취향", b: sec2 },
      { h: "주도와 반응의 온도", b: sec3 },
      { h: "은밀한 포인트 & 조심할 선", b: sec4 }
    ]
  };
}

/* 나 vs 상대 속궁합 심층 (매칭 상세 비밀 섹션) */
export function buildPairSecret(me, other, meta = {}) {
  const myName = escHtml(meta.myName || "나");
  const otherName = escHtml(meta.otherName || "상대");
  if (!me || !me.features || !other || !other.features) return { headline: "", sections: [] };
  const mf = me.features, of = other.features;
  const myLead = (me.secret && typeof me.secret.lead === "number") ? me.secret.lead : computeLead(mf);
  const otLead = (other.secret && typeof other.secret.lead === "number") ? other.secret.lead : computeLead(of);
  const shortSex = (n) => {
    const f = n.features;
    const doBits = f.dohwaBranches.length ? ` 도화의 결: ${f.dohwaBranches.map(b => DOHWA_FLAVOR[b].short).filter(Boolean).join(", ")}.` : "";
    return `${EL_SEX_BASE[f.dayEl] || ""}${doBits}${f.hongyeomCount >= 1 ? ` ${HONGYEOM_SEX}` : ""}`;
  };
  const sections = [
    { h: `${myName}의 성적 기질`, b: `${shortSex(me)} 배우자궁(${mf.dB}·${mf.dbEl})은 ${DB_PREF[mf.dbEl] || ""} 주도 ${myLead} : 반응 ${100 - myLead}.` },
    { h: `${otherName} 님의 성적 기질`, b: `${shortSex(other)} 배우자궁(${of.dB}·${of.dbEl})은 ${DB_PREF[of.dbEl] || ""} 주도 ${otLead} : 반응 ${100 - otLead}.` }
  ];
  const points = [];
  const b1 = mf.dB, b2 = of.dB;
  const yuk = YUKHAP_EL[`${b1}${b2}`] || YUKHAP_EL[`${b2}${b1}`];
  const sam = SAMHAP_GROUPS.find(g => g.b.includes(b1) && g.b.includes(b2));
  const bang = BANGHAP_GROUPS.find(g => g.b.includes(b1) && g.b.includes(b2));
  const chung = hasPair(CHUNG_PAIRS, b1, b2);
  if (yuk) points.push(`<b>일지 육합(${b1}${b2}合${yuk})</b> — 말없이도 호흡이 맞는 대표적인 밀착 배열. 스킨십·표현의 온도가 빠르게 올라가고 가까울수록 서로가 편해져요.`);
  else if (sam) points.push(`<b>일지 삼합(${sam.el}局)</b> — 같은 계절 기운으로 남몰래 리듬이 맞아 설명하지 않아도 통하는 친밀감이 있어요.`);
  else if (bang) points.push(`<b>일지 방합(${bang.el}局)</b> — 편안한 동지형 친밀감. 함께 있는 시간이 길수록 신뢰가 깊어지고 안정된 온도가 유지돼요.`);
  else if (chung) points.push(`<b>일지 충(${b1}${b2}沖)</b> — 강한 끌림과 부딪힘이 공존해요. 정반대의 자극이 크지만 리듬 조율(속도·표현·시간)이 열쇠예요.`);
  else if (mf.dbEl && of.dbEl) {
    const rel = mf.dbEl === of.dbEl ? "같은 오행"
      : GEN_NEXT[mf.dbEl] === of.dbEl ? `${mf.dbEl}→${of.dbEl} 상생`
        : GEN_NEXT[of.dbEl] === mf.dbEl ? `${of.dbEl}→${mf.dbEl} 상생`
          : CTRL_NEXT[mf.dbEl] === of.dbEl ? `${mf.dbEl}→${of.dbEl} 상극` : `${of.dbEl}→${mf.dbEl} 상극`;
    points.push(`일지 ${b1}(${mf.dbEl}) ↔ ${b2}(${of.dbEl}) — ${rel}. 서로의 감정을 말로 확인해 주는 만큼 친밀감의 온도가 안정적으로 올라가요.`);
  }
  const mDo = mf.dohwaBranches || [], oDo = of.dohwaBranches || [];
  if (mDo.length && oDo.length) {
    const all = [...new Set([...mDo, ...oDo])].map(b => DOHWA_FLAVOR[b] && DOHWA_FLAVOR[b].short).filter(Boolean).join(", ");
    points.push(`두 사람 모두 도화지(子·午·卯·酉)가 있어 서로의 매력에 끌리는 힘이 배가돼요 — ${all}. 거리감이 사라지는 순간이 빠를 수 있으니 서로의 속도를 확인하며 나아가세요.`);
  } else if (oDo.length) {
    points.push(`${otherName}의 도화(${oDo.map(b => DOHWA_FLAVOR[b] && DOHWA_FLAVOR[b].short).filter(Boolean).join(", ")})가 먼저 시선을 끌고, ${myName}의 차분한 기운이 그 열기를 안정시켜요.`);
  } else if (mDo.length) {
    points.push(`${myName}의 도화(${mDo.map(b => DOHWA_FLAVOR[b] && DOHWA_FLAVOR[b].short).filter(Boolean).join(", ")})가 분위기를 띄우고, ${otherName}의 기운이 그것을 깊게 받아 줘요.`);
  }
  if (mf.hongyeomCount >= 1 || of.hongyeomCount >= 1) {
    points.push(`${mf.hongyeomCount >= 1 ? myName : otherName}의 홍염살 — 가까이 있을수록 무장해제되는 눈웃음·말투·다정함이 관계의 온도를 은근히 올려요.`);
  }
  const bothLead = myLead >= otLead
    ? `${myName}가 한 걸음 앞에서 리드하고 ${otherName}가 호흡을 맞추는 구도`
    : `${otherName}가 한 걸음 앞에서 리드하고 ${myName}가 호흡을 맞추는 구도`;
  points.push(`주도 성향 — ${myName} ${myLead} : ${100 - myLead} · ${otherName} ${otLead} : ${100 - otLead}. ${bothLead}가 자연스러워요.`);
  if (mf.foodEl === of.gwanEl && mf.foodEl) points.push(`${myName}의 식상(${mf.foodEl})이 ${otherName}의 관성(${of.gwanEl})을 자극해요 — 표현이 상대의 규율을 부드럽게 풀어 주는 조합이에요.`);
  else if (of.foodEl === mf.gwanEl && of.foodEl) points.push(`${otherName}의 식상(${of.foodEl})이 ${myName}의 관성(${mf.gwanEl})을 자극해요 — 상대의 표현이 내 절제를 녹여 주는 조합이에요.`);
  sections.push({ h: "맞물리는 속궁합 포인트", b: `<ul class="nob-ul">${points.map(p => `<li>${p}</li>`).join("")}</ul>`, html: true });
  const tips = [
    `분위기 — ${EL_SKIN[mf.dayEl] || ""} ${EL_SKIN[of.dayEl] || ""}`,
    "조율 — 서로의 '멈춤' 신호를 정해 두면 리듬이 깨지지 않아요. 한 단계씩, 확인하며."
  ];
  sections.push({ h: "분위기 · 리듬 · 조율 팁", b: `<ul class="nob-ul">${tips.map(p => `<li>${escHtml(p)}</li>`).join("")}</ul>`, html: true });
  return { headline: `${myName} · ${otherName} — 성적 기질과 속궁합 심층`, sections };
}

/* ------------------------------------------------------------
 * 9) 최종 조립 (full / summary 공통)
 * ------------------------------------------------------------ */
function finalizeNoble(parts) {
  const { scope, palja, counts, dayEl, gk, nap, guiin, twelve, special, features, harmony } = parts;
  // 핵심 글자
  const roleList = [];
  const addRole = (key, role) => {
    if (!key) return;
    let r = roleList.find(x => x.key === key);
    if (!r) { r = { key, roles: [] }; roleList.push(r); }
    if (!r.roles.includes(role)) r.roles.push(role);
  };
  addRole("dS", "일간(나)");
  if (scope === "full") {
    addRole("mB", "월지(격국 자리)");
    if (gk.exposedAt) addRole(gk.exposedAt, "격국 투간");
  }
  addRole("dB", "일지(배우자궁)");
  guiin.forEach(g => g.positions.forEach(p => addRole(p.key, g.name)));
  const dohwa = special.find(s => s.name === "도화살");
  if (dohwa) dohwa.positions.forEach(p => addRole(p.key, "도화"));
  const priorityKeys = [];
  const pushKey = (k) => { if (k && !priorityKeys.includes(k)) priorityKeys.push(k); };
  pushKey("dS"); pushKey("mB"); pushKey(gk.exposedAt); pushKey("dB");
  guiin.forEach(g => g.positions.forEach(p => pushKey(p.key)));
  if (dohwa) dohwa.positions.forEach(p => pushKey(p.key));
  const coreKeys = priorityKeys.slice(0, 5);
  const coreRoles = coreKeys.map(k => ({ key: k, roles: (roleList.find(r => r.key === k) || { roles: [] }).roles }));

  // 점수
  let A = GYEOKGUK_BASE[gk.name] != null ? GYEOKGUK_BASE[gk.name] : 18;
  if (scope === "summary") A += 2;
  else { if (gk.exposed) A += 5; A += (gk.seongpae && gk.seongpae.ok) ? 3 : 1; }
  A = Math.max(0, Math.min(30, Math.round(A)));

  let B = 0;
  (guiin || []).forEach(g => { const info = GUIIN_INFO[g.name]; if (info) B += info.score; });
  if (scope === "summary") B += 4;
  B = Math.max(0, Math.min(22, Math.round(B)));

  let C = 8;
  const maxCount = Math.max(...ELEMENTS.map(e => counts[e] || 0));
  const zeroCount = ELEMENTS.filter(e => (counts[e] || 0) === 0).length;
  if (maxCount >= 5) C -= 6; else if (maxCount === 4) C -= 3;
  if (zeroCount === 0) C += 4; else if (zeroCount === 1) C += 2; else if (zeroCount === 2) C -= 1; else C -= 4;
  const mw = (harmony && harmony.mw) || { harmony: false, strong: false };
  const mok = (harmony && harmony.mok) || { harmony: false, strong: false };
  if (mw.harmony) C += mw.strong ? 5 : 3;
  if (mok.harmony) C += mok.strong ? 5 : 3;
  if (nap && nap.day) {
    const nEl = nap.day.el;
    if (nEl === dayEl) C += 3;
    else if (GEN_NEXT[dayEl] === nEl || GEN_NEXT[nEl] === dayEl) C += 2;
    if ((counts[nEl] || 0) >= 2) C += 2;
  }
  C = Math.max(0, Math.min(26, Math.round(C)));

  let D = 8;
  (twelve || []).forEach(t => { const info = SINSAL12_INFO[t.name]; if (info) D += info.score; });
  (special || []).forEach(s => { const info = SPECIAL_SINSAL_INFO[s.name]; if (info) D += info.score; });
  if (scope === "summary") D += 6;
  D = Math.max(0, Math.min(22, Math.round(D)));

  const score = Math.max(10, Math.min(100, Math.round(A + B + C + D)));
  const gr = gradeFor(score);
  const guiinNames = guiin.map(g => g.name);
  const al = pickAlias({ counts, dayEl, gk, guiinNames, features, harmony: { mw, mok } });
  const advices = buildAdvices({ gk, guiin, twelve, special, features, counts, scope });
  const free = buildFree({ gk, nap, guiin, twelve, special, features, counts, advices });
  const classic = buildClassic({ gk, nap, guiin, twelve, special, features, counts, dayEl, palja });
  const secret = buildSecretSingle(features);

  return {
    v: 1, scope,
    grade: gr.grade, gradeKey: gr.gradeKey, score, topPct: gr.topPct,
    alias: al.alias, aliasSub: al.aliasSub,
    gk, nap, guiin, twelve, special, features, harmony: { mw, mok },
    coreKeys, coreRoles, coreCount: coreKeys.length,
    counts, dayEl, dayStem: features.dS, dB: features.dB, dbEl: features.dbEl,
    singang: !!(gk.seongpae && gk.seongpae.singang),
    free, classic, secret, breakdown: { gyeokguk: A, guiin: B, harmony: C, sinsal: D }
  };
}

/* ------------------------------------------------------------
 * 10) 공개 함수 — 원국(전체) / 요약(근사)
 * ------------------------------------------------------------ */
export function evaluateNobleSaju(palja, opts = {}) {
  if (!palja || !palja.dS || !palja.dB || !palja.mS || !palja.mB || !palja.yS || !palja.yB || !palja.hS || !palja.hB) return null;
  const { counts, stemCounts, branchCounts } = countPalja(palja);
  const dayEl = ELEMENTS_KR[palja.dS];
  const branches = PILLAR_META.map(p => palja[p.b]);
  const dohwaList = branches.filter(b => DOHWA_BRANCHES.includes(b));
  const fromYear = DOHWA_BY_SAMHAP[palja.yB] || "";
  const fromDay = DOHWA_BY_SAMHAP[palja.dB] || "";
  const dohwaHit = !!((fromYear && [palja.mB, palja.dB, palja.hB].includes(fromYear)) || (fromDay && [palja.yB, palja.mB, palja.hB].includes(fromDay)));
  const hongTarget = HONGYEOM_BY_STEM[palja.dS] || "";
  const hongyeomCount = hongTarget ? branches.filter(b => b === hongTarget).length : 0;
  const features = buildFeatures({
    scope: "full", counts, dayEl, dS: palja.dS, dB: palja.dB, dbEl: ELEMENTS_KR[palja.dB] || "",
    branches, monthEl: ELEMENTS_KR[palja.mB] || "",
    dohwaBranches: [...new Set(dohwaList)], dohwaCount: dohwaList.length, dohwaHit, hongTarget, hongyeomCount
  });
  const gk = computeGyeokguk(palja, counts);
  const nap = computeNaeum(palja, dayEl);
  const guiin = detectGuiin(palja);
  const twelve = detectTwelve(palja);
  const special = detectSpecial(palja);
  const harmony = {
    mw: pairHarmonyInfo(counts, stemCounts, branchCounts, "금", "수"),
    mok: pairHarmonyInfo(counts, stemCounts, branchCounts, "목", "화")
  };
  return finalizeNoble({ scope: "full", palja, counts, dayEl, gk, nap, guiin, twelve, special, features, harmony });
}

export function evaluateNobleFromSummary(summary, opts = {}) {
  if (!summary || !summary.dS) return null;
  const dS = summary.dS, dB = summary.dB || "";
  const dayEl = ELEMENTS_KR[dS] || summary.primaryElement || "토";
  const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  const src = summary.elementCounts || {};
  ELEMENTS.forEach(e => { counts[e] = Math.max(0, Number(src[e] || 0)); });
  const branches = dB ? [dB] : [];
  const dohwaBranches = branches.filter(b => DOHWA_BRANCHES.includes(b));
  const hongTarget = HONGYEOM_BY_STEM[dS] || "";
  const hongyeomCount = (hongTarget && branches.includes(hongTarget)) ? 1 : 0;
  const features = buildFeatures({
    scope: "summary", counts, dayEl, dS, dB, dbEl: ELEMENTS_KR[dB] || "",
    branches, monthEl: "", dohwaBranches, dohwaCount: dohwaBranches.length, dohwaHit: false, hongTarget, hongyeomCount
  });
  const tg = summary.dominantTenGod || "비겁";
  const gk = summaryGyeokguk(tg, dS);
  const inEl = elementOfTenGod(dayEl, "인성");
  const mySide = (counts[dayEl] || 0) + (inEl ? (counts[inEl] || 0) : 0);
  const singang = mySide >= 4;
  gk.dayEl = dayEl;
  gk.seongpae = { singang, ok: true, label: "요약 기준", text: "공개된 요약(일간·일지·오행 분포)만으로 읽은 근사치예요 — 원국 전체가 공개되면 격국 성패를 더 정확히 볼 수 있어요." };
  const dayPillar = dS + dB;
  const dayNap = naeumOf(dayPillar) || { pillar: dayPillar, name: "—", han: "", el: dayEl, desc: "납음 정보 없음" };
  const nap = { day: dayNap, year: null, relText: "", elText: naeumElRelation(dayEl, dayNap.el) };
  const guiin = detectGuiinSummary(dS, branches);
  const twelve = [];
  const special = [];
  if (dohwaBranches.length) special.push({ name: "도화살", desc: SPECIAL_SINSAL_INFO["도화살"].desc, positions: [{ key: dB, name: "일주", short: "일" }] });
  if (hongyeomCount) special.push({ name: "홍염살", desc: SPECIAL_SINSAL_INFO["홍염살"].desc, positions: [{ key: dB, name: "일주", short: "일" }] });
  const harmony = {
    mw: pairHarmonyInfo(counts, null, null, "금", "수"),
    mok: pairHarmonyInfo(counts, null, null, "목", "화")
  };
  return finalizeNoble({ scope: "summary", palja: null, counts, dayEl, gk, nap, guiin, twelve, special, features, harmony });
}

/* ------------------------------------------------------------
 * 11) 화면 렌더링 — 밝은 카드 UI + 헤더 핵심 요약 + [펼쳐보기/접기] 아코디언
 *  - ① 사주 귀격 등급 ② 고전 세부 해석 ③ 비밀 해석 (+ 매칭 상세 섹션) 공통
 *  - 잠금 상태는 SAJU_MONETIZATION.sections 의 해당 섹션 모드가 'free'가 아닐 때만 적용
 * ------------------------------------------------------------ */
let nobUidSeq = 0;
function nobUid(prefix) { nobUidSeq += 1; return `${prefix}-${nobUidSeq}`; }

/* 내 사주 귀격 단독 카드(매칭 목록·프로필)를 잠금 해제 후 다시 그리기 위한 보관소 */
const standaloneNobleRegistry = new Map();

function cleanKicker(title) {
  return String(title || "").replace(/^[^\w가-힣]+/, "").trim();
}
function nobleSummaryHtml(n, locked) {
  if (locked) return `<span class="nob-sum-muted">귀격 등급 · 희소성 · 원국 별칭</span>`;
  return `<b class="nob-sum-grade">${escHtml(n.grade)}</b><span class="nob-sum-sep">·</span>상위 <b class="nob-sum-pct">${n.topPct}%</b><span class="nob-sum-sep">·</span><span class="nob-sum-alias">“${escHtml(n.alias)}”</span>`;
}

function maskHtml() {
  return `<div class="nob-mask" aria-hidden="true"><span>██████ ████ ██████ ███ ████</span><span>████ ███████ ████ ██ ███████</span><span>███████ ███ ████ █████</span></div>`;
}
function unlockBtnHtml(section, key) {
  const mode = getSectionMode(section);
  let main, sub;
  if (mode === "paid") {
    main = `💳 프리미엄 리포트 구매 · ${SAJU_MONETIZATION.premiumPriceLabel}`;
    sub = "결제하면 이 해석이 열려요";
  } else if (mode === "ad") {
    main = "🔓 광고 보고 잠금 해제";
    sub = "보상형 광고를 끝까지 보면 열려요";
  } else {
    main = "🔓 광고 보고 잠금 해제";
    sub = `${SAJU_MONETIZATION.fallbackCountdownSec}초 스폰서 안내 후 열려요 · 세션 동안 유지`;
  }
  return `<button type="button" class="nob-unlock-btn" data-noble-unlock="${escHtml(section)}" data-noble-key="${escHtml(key || "")}"><span class="nob-unlock-main">${escHtml(main)}</span><span class="nob-unlock-sub">${escHtml(sub)}</span></button>`;
}

function nobleFreeBodyHtml(n, opts = {}) {
  if (!n || !n.grade) return "";
  const palja = opts.palja || null;
  const tags = (n.free && n.free.tags) || [];
  const plainLines = (n.free && n.free.plainLines) || [];
  const advices = (n.free && n.free.advices) || [];
  const isSummary = n.scope === "summary";
  let chart = "";
  if (palja && palja.dS) {
    const coreSet = new Set(n.coreKeys || []);
    const cells = PILLAR_META.map(p => {
      const sOn = coreSet.has(p.s) ? " on" : "";
      const bOn = coreSet.has(p.b) ? " on" : "";
      return `<div class="nob-pillar">
          <span class="nob-pillar-name">${p.name}</span>
          <div class="nob-chars">
            <span class="nob-ch${sOn}" style="color:${ELEMENT_COLOR[ELEMENTS_KR[palja[p.s]]]}">${palja[p.s]}</span>
            <span class="nob-ch${bOn}" style="color:${ELEMENT_COLOR[ELEMENTS_KR[palja[p.b]]]}">${palja[p.b]}</span>
          </div>
        </div>`;
    }).join("");
    chart = `<div class="nob-grid" aria-label="원국 8글자 가운데 핵심 글자 강조">${cells}</div>`;
  }
  const rolesTxt = (n.coreRoles || []).map(r => r.roles[0]).filter(Boolean).join(" · ");
  const coreLine = isSummary
    ? `<p class="nob-core-line">공개 요약 기준 — 일간 ${escHtml(n.dayStem || "")}(${escHtml(n.dayEl || "")}) · 일지 ${escHtml(n.dB || "")}(${escHtml(n.dbEl || "")}) 중심으로 작용</p>`
    : `<p class="nob-core-line">8글자 중 <b>${n.coreCount || 0}글자</b>가 핵심으로 작용${rolesTxt ? ` — ${escHtml(rolesTxt)}` : ""}</p>`;
  const tagHtml = tags.map(t => `<span class="nob-tag">${escHtml(t)}</span>`).join("");
  const plainHtml = plainLines.map(l => `<li><b>${escHtml(l.k)}</b><span>${escHtml(l.t)}</span></li>`).join("");
  const advHtml = advices.map((a, i) => `<li><span class="nob-num">${i + 1}</span><span>${escHtml(a)}</span></li>`).join("");
  return `<div class="nob-free-body">
    <div class="nob-grade-row">
      <div class="nob-grade-box">
        <span class="nob-grade">${escHtml(n.grade)}</span>
        <small>귀격 등급 · ${n.score}점</small>
      </div>
      <div class="nob-grade-meta">
        <div class="nob-top">상위 <b>${n.topPct}%</b> 희소성</div>
        <div class="nob-alias">“${escHtml(n.alias)}”</div>
        <div class="nob-alias-sub">${escHtml(n.aliasSub || "")}</div>
      </div>
    </div>
    ${tagHtml ? `<div class="nob-tags">${tagHtml}</div>` : ""}
    ${chart}
    ${coreLine}
    ${plainHtml ? `<ul class="nob-plain">${plainHtml}</ul>` : ""}
    ${advHtml ? `<div class="nob-advice"><h4>현실 조언 3</h4><ol>${advHtml}</ol></div>` : ""}
    <p class="nob-note">${isSummary
      ? "공개된 사주 요약(일간·일지·오행 분포)으로 계산한 근사치예요. 원국 전체가 공개되면 더 정확해져요."
      : "전통 명리의 격국·납음·귀인·12신살을 사이트 규칙으로 계산한 참고용 콘텐츠예요. 같은 사주라도 해석에 따라 달라질 수 있어요."}</p>
  </div>`;
}

function classicDetailHtml(n) {
  return (n.classic || []).map(s => `<div class="nob-sec"><h4>${escHtml(s.h)}</h4><div class="nob-sec-body">${s.b}</div></div>`).join("")
    + `<p class="nob-note">격국·용신·납음·귀인·신살·합충형파해를 전통 명리 규칙으로 풀어낸 참고용 콘텐츠예요.</p>`;
}
function secretDetailHtml(n, ctx) {
  if (ctx.pair && ctx.pair.me) {
    const ps = buildPairSecret(ctx.pair.me, n, { myName: ctx.pair.myName, otherName: ctx.pair.otherName });
    const secs = ps.sections.map(s => `<div class="nob-sec"><h4>${escHtml(s.h)}</h4><div class="nob-sec-body">${s.html ? s.b : escHtml(s.b)}</div></div>`).join("");
    return `<p class="nob-secret-headline">${escHtml(ps.headline)}</p>${secs}<p class="nob-note">19세 이상 성인 참고 콘텐츠 — 사주 오행·도화·홍염·일지와 두 사람의 일지 관계를 근거로 풀어낸 재미 해석이며, 실제 관계를 단정하지 않아요.</p>`;
  }
  const sec = n.secret || { sections: [] };
  const secs = (sec.sections || []).map(s => `<div class="nob-sec"><h4>${escHtml(s.h)}</h4><div class="nob-sec-body">${escHtml(s.b)}</div></div>`).join("");
  return `<p class="nob-secret-headline">${escHtml(sec.headline || "")}</p>${secs}<p class="nob-note">19세 이상 성인 참고 콘텐츠 — 사주 오행·도화·홍염·일지를 근거로 풀어낸 재미 해석이며, 실제 관계를 단정하지 않아요.</p>`;
}

function classicTeaserText(n) {
  const base = "격국 성패 · 용신 작동 원리 · 납음오행 심화 · 귀인·12신살 발현 시기 · 원국 합충형파해 — 고전 명리로 읽는 5개 장.";
  const hook = n.gk ? ` 첫 장 '격국 성패' 미리보기 — “${n.gk.name}, ${n.gk.exposed ? "천간에 또렷이 투간한" : "은근히 원국 안에 머문"} ${n.gk.seongpae ? n.gk.seongpae.label : ""} 구조…”` : "";
  return base + hook;
}
function secretTeaserText(n, ctx) {
  const isPair = !!(ctx.pair && ctx.pair.me);
  const base = (n.secret && n.secret.teaser) || "타고난 끌림의 온도와 스킨십 취향, 주도·반응 비율까지 — 은밀한 4개 장.";
  if (!isPair || !ctx.secretHeading) return base;
  return `${ctx.secretHeading} — ${base}`;
}

/* 표준 3개 섹션 스펙 — 홈·내 사주 보기·오늘 운세·매칭이 공통으로 쓴다 */
export function makeNobleSpecs(ctx) {
  const n = ctx.noble;
  const prefix = ctx.keyPrefix || "home";
  const specs = [];
  if (ctx.showFree !== false && n) {
    specs.push({
      id: "noble",
      section: "noble",
      key: `${prefix}:noble`,
      cardClass: "nob-free",
      icon: "👑",
      kicker: cleanKicker(ctx.freeTitle || "사주 귀격(희소성) 등급"),
      summary: (locked) => nobleSummaryHtml(n, locked),
      bodyHtml: (c) => nobleFreeBodyHtml(n, { palja: c.palja || null }),
      teaser: "격국·납음·귀인·신살로 읽은 사주 귀격 등급과 상위 %, 원국 별칭, 현실 조언 3가지를 펼쳐서 확인해 보세요.",
      label: ctx.freeTitle || "사주 귀격(희소성) 등급"
    });
  }
  if (ctx.showClassic !== false) {
    specs.push({
      id: "classic",
      section: "classic",
      key: `${prefix}:classic`,
      cardClass: "nob-card",
      icon: "📜",
      kicker: "고전 세부 해석",
      summary: "격국·용신·납음·귀인·합충",
      bodyHtml: () => classicDetailHtml(n),
      teaser: classicTeaserText(n),
      label: "고전 세부 해석"
    });
  }
  if (ctx.showSecret !== false) {
    const isPair = !!(ctx.pair && ctx.pair.me);
    specs.push({
      id: "secret",
      section: "secret",
      key: `${prefix}:secret`,
      cardClass: "nob-card",
      icon: "🌙",
      lockIcon: "🔒",
      kicker: isPair ? "상대 비밀 해석 · 19+" : "비밀 해석 · 19+",
      summary: "성적 기질·취향·속궁합",
      bodyHtml: (c) => secretDetailHtml(n, c),
      teaser: secretTeaserText(n, ctx),
      adultNote: "19세 이상 성인을 위한 참고 콘텐츠예요. 사주 오행·도화·홍염·일지를 근거로 한 재미 해석이며, 관계를 단정하지 않아요.",
      label: ctx.secretHeading || "비밀 해석 — 성적 기질 · 연애 취향 · 속궁합"
    });
  }
  return specs;
}

function buildAccordionHtml(spec, ctx, prefix, openMap, extraAttrs = "") {
  const id = spec.id || spec.section;
  const section = spec.section || id;
  const key = spec.key || `${prefix}:${id}`;
  const locked = !isSectionUnlocked(section, key);
  const open = !!openMap[id];
  let bodyHtml;
  if (locked) {
    const teaser = typeof spec.teaser === "function" ? spec.teaser(ctx) : (spec.teaser || "잠긴 해석을 펼쳐서 확인해 보세요.");
    bodyHtml = `<div class="nob-lock-body">
        <p class="nob-teaser">${escHtml(teaser)}</p>
        ${maskHtml()}
        ${unlockBtnHtml(section, key)}
        ${spec.adultNote ? `<p class="nob-adult-note">${escHtml(spec.adultNote)}</p>` : ""}
      </div>`;
  } else {
    bodyHtml = typeof spec.bodyHtml === "function" ? spec.bodyHtml(ctx, key) : (spec.bodyHtml || "");
  }
  const summaryHtml = typeof spec.summary === "function" ? spec.summary(locked, ctx) : (spec.summary || "");
  const kicker = typeof spec.kicker === "function" ? spec.kicker(ctx) : (spec.kicker || "");
  const icon = locked ? (spec.lockIcon || "🔒") : (spec.icon || "✨");
  const bodyId = nobUid(`nob-body-${id}`);
  const classes = ["nob-acc", `nob-acc-${id}`, spec.cardClass || "nob-card"];
  if (locked) classes.push("is-locked");
  if (open) classes.push("is-open");
  return `<section class="${classes.join(" ")}" data-noble-acc="${escHtml(id)}" data-noble-card="${escHtml(id)}" aria-label="${escHtml(spec.label || kicker)}"${extraAttrs}>
    <button type="button" class="nob-acc-head" data-noble-toggle="${escHtml(id)}" aria-expanded="${open ? "true" : "false"}" aria-controls="${bodyId}">
      <span class="nob-acc-icon" aria-hidden="true">${icon}</span>
      <span class="nob-acc-text">
        <span class="nob-acc-kicker">${escHtml(kicker)}${locked ? ` <span class="nob-acc-lockmark">잠금</span>` : ""}</span>
        <span class="nob-acc-summary">${summaryHtml}</span>
      </span>
      <span class="nob-acc-action"><span class="nob-acc-btn-txt" data-noble-toggle-label>${open ? "접기" : "펼쳐보기"}</span><span class="nob-acc-chev" aria-hidden="true">▾</span></span>
    </button>
    <div class="nob-acc-body" id="${bodyId}" aria-hidden="${open ? "false" : "true"}">
      <div class="nob-acc-clip"><div class="nob-acc-pad">${bodyHtml}</div></div>
    </div>
  </section>`;
}

function standaloneNobleCardHtml(n, opts, kind) {
  bindNobleEvents();
  const id = nobUid(kind === "me" ? "nob-me" : "nob-free");
  standaloneNobleRegistry.set(id, { kind, n, opts });
  const ctx = {
    keyPrefix: opts.keyPrefix || "me",
    noble: n,
    palja: opts.palja || null,
    freeTitle: opts.title || (kind === "me" ? "👑 내 사주 귀격(희소성) 등급" : "👑 사주 귀격(희소성) 등급"),
    showClassic: false,
    showSecret: false
  };
  const spec = makeNobleSpecs(ctx)[0];
  if (!spec) return "";
  return buildAccordionHtml(spec, ctx, ctx.keyPrefix, { noble: !!opts.open }, ` data-noble-standalone="${escHtml(id)}"`);
}

export function nobleFreeCardHtml(n, opts = {}) {
  if (!n || !n.grade) return "";
  return standaloneNobleCardHtml(n, opts, "free");
}
export function nobleMeCardHtml(n, opts = {}) {
  if (!n || !n.grade) return "";
  const card = standaloneNobleCardHtml(n, opts, "me");
  return `<div class="nob-me-wrap">${card}</div>`;
}

export function nobleMiniHtml(n) {
  if (!n || !n.grade) return "";
  return `<div class="nob-mini" aria-label="사주 귀격 ${escHtml(n.grade)} · 상위 ${n.topPct}%">
      <span class="nob-mini-badge">👑 ${escHtml(n.grade)}</span>
      <span class="nob-mini-alias">${escHtml(n.alias)}</span>
      <span class="nob-mini-top">상위 ${n.topPct}%</span>
    </div>`;
}

const blockRegistry = new WeakMap();
let nobleEventsBound = false;

function unlockOptsFor(ctx, section) {
  const base = {
    adBreakType: SAJU_MONETIZATION.unlockAdBreakType,
    adBreakName: SAJU_MONETIZATION.unlockAdBreakName,
    timeoutMs: SAJU_MONETIZATION.adResponseTimeoutMs,
    fallbackSec: SAJU_MONETIZATION.fallbackCountdownSec,
    title: "잠시만요",
    paidTitle: SECTION_LABELS[section] || "프리미엄 리포트"
  };
  if (section === "classic") return { ...base, heading: "고전 세부 해석을 준비하고 있어요", desc: "잠시만 기다리면 격국·용신·납음·신살 심층 풀이가 열려요." };
  if (section === "secret") return { ...base, heading: "비밀 해석을 준비하고 있어요", desc: "잠시만 기다리면 성적 기질·속궁합 심층 해석이 열려요." };
  if (section === "noble") return { ...base, heading: "사주 귀격 등급을 준비하고 있어요", desc: "잠시만 기다리면 귀격 등급과 원국 별칭이 열려요." };
  return { ...base, heading: "해석을 준비하고 있어요", desc: "잠시만 기다리면 잠긴 내용이 열려요." };
}

function bindNobleEvents() {
  if (nobleEventsBound || typeof document === "undefined") return;
  nobleEventsBound = true;
  document.addEventListener("click", async (e) => {
    const toggle = e.target && e.target.closest ? e.target.closest("[data-noble-toggle]") : null;
    if (toggle) {
      const acc = toggle.closest("[data-noble-acc]");
      if (!acc) return;
      const kind = toggle.getAttribute("data-noble-toggle");
      const willOpen = !acc.classList.contains("is-open");
      acc.classList.toggle("is-open", willOpen);
      toggle.setAttribute("aria-expanded", String(willOpen));
      const body = acc.querySelector(".nob-acc-body");
      if (body) body.setAttribute("aria-hidden", String(!willOpen));
      const label = acc.querySelector("[data-noble-toggle-label]");
      if (label) label.textContent = willOpen ? "접기" : "펼쳐보기";
      const block = toggle.closest("[data-noble-block]");
      const ctx = block ? blockRegistry.get(block) : null;
      if (ctx) { if (!ctx._open) ctx._open = {}; ctx._open[kind] = willOpen; }
      return;
    }
    const btn = e.target && e.target.closest ? e.target.closest("[data-noble-unlock]") : null;
    if (btn) {
      const block = btn.closest("[data-noble-block]");
      const ctx = block ? blockRegistry.get(block) : null;
      const section = btn.dataset.nobleUnlock;
      const key = btn.dataset.nobleKey || (ctx ? `${ctx.keyPrefix || "home"}:${section}` : null);
      if (btn.dataset.busy === "1") return;
      btn.dataset.busy = "1";
      btn.classList.add("is-loading");
      const res = await requestNobleUnlock(section, key, unlockOptsFor(ctx, section));
      btn.dataset.busy = "";
      btn.classList.remove("is-loading");
      if (res.ok) {
        if (block && ctx) {
          renderNobleBlock(block, ctx, { justUnlocked: section });
        } else {
          const holder = btn.closest("[data-noble-standalone]");
          if (holder) {
            const entry = standaloneNobleRegistry.get(holder.getAttribute("data-noble-standalone"));
            if (entry) holder.outerHTML = standaloneNobleCardHtml(entry.n, { ...entry.opts, open: true }, entry.kind);
          }
        }
      } else if (res.reason === "ad-unavailable") {
        showNobleToast("지금은 광고를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.");
      } else if (res.reason === "ad-dismissed") {
        showNobleToast("광고를 끝까지 보면 잠금이 풀려요.");
      }
      return;
    }
    if (overlayRoot && overlayRoot.className.indexOf("hidden") < 0) {
      if (e.target && e.target.classList && e.target.classList.contains("nob-modal-backdrop")) {
        if (typeof overlayCancel === "function") overlayCancel();
        else hideOverlay();
      }
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && overlayRoot && overlayRoot.className.indexOf("hidden") < 0) {
      if (typeof overlayCancel === "function") overlayCancel();
      else hideOverlay();
    }
  });
}

export function renderNobleBlock(container, ctx, opts = {}) {
  if (!container || !ctx || !ctx.noble || !ctx.noble.grade) return;
  bindNobleEvents();
  const prefix = ctx.keyPrefix || "home";
  container.setAttribute("data-noble-block", prefix);
  container.classList.add("nob-block");
  blockRegistry.set(container, ctx);
  if (!ctx._open || typeof ctx._open !== "object") ctx._open = {};
  if (opts.justUnlocked) ctx._open[opts.justUnlocked] = true;
  const specs = Array.isArray(ctx.specs) && ctx.specs.length ? ctx.specs : makeNobleSpecs(ctx);
  let html = `<div class="nob-stack">`;
  for (const spec of specs) html += buildAccordionHtml(spec, ctx, prefix, ctx._open);
  html += `</div>`;
  container.innerHTML = html;
  if (opts.justUnlocked) {
    const card = container.querySelector(`[data-noble-card="${opts.justUnlocked}"]`);
    if (card) {
      card.classList.add("nob-pop");
      setTimeout(() => card.classList.remove("nob-pop"), 900);
      try { card.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (_) { /* ignore */ }
    }
  }
}
