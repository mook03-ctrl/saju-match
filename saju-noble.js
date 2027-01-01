/* ============================================================
 * 사주매치 · 사주 귀격(희소성) 엔진 + 고전/비밀/재물 성향 참고 해석 + 잠금 해제 공통 모듈 (v3)
 *  - 홈(app.js) · 내 사주 보기·오늘 운세(#fortune) · 운명의 사랑 매칭(matching/matching.js)이 함께 불러 쓴다.
 *  - 격국(格局) · 납음오행(納音) · 귀인(貴人) · 12신살·특수 신살 → 귀격 등급·상위 %·원국 별칭
 *  - 4개 섹션(① 사주 귀격 등급 · ② 고전 세부 해석 · ③ 비밀 해석 · ④ 재물 성향·자산 유형 참고)을
 *    헤더 핵심 요약 + [펼쳐보기/접기] 버튼 아코디언으로 열고 닫는다.
 *  - SAJU_MONETIZATION.sections 로 버튼(섹션)별 독립 정책 ('free' | 'ad' | 'ad_preview' | 'paid')
 * ============================================================ */

import {
  ELEMENTS, ELEMENTS_KR, EL_INDEX, ELEMENT_HAN, GEN_NEXT, CTRL_NEXT, TEN_GODS_MAP,
  STEMS_ORDER, BRANCHES_ORDER, YIN_YANG_STEM, BRANCH_KO, JIJANGGAN, PILLAR_META,
  GYEOKGUK_INFO, GYEOKGUK_BASE, NAEUM_TABLE,
  GUIIN_INFO, CHEONEUL_MAP, TAEJUK_MAP, MUNCHANG_MAP, HAKDANG_MAP, CHEONDEOK_MAP, WOLDOEK_MAP, GEUMYEO_MAP,
  SINSAL12_NAMES, SINSAL12_INFO, SINSAL12_START, DOHWA_BRANCHES, DOHWA_BY_SAMHAP, HONGYEOM_BY_STEM,
  BAECKHO_PILLARS, GOEGANG_PILLARS, YANGIN_MAP, SPECIAL_SINSAL_INFO, DOHWA_FLAVOR,
  YUKHAP_PAIRS, YUKHAP_EL, CHUNG_PAIRS, PA_PAIRS, HAE_PAIRS, SAMHAP_GROUPS, BANGHAP_GROUPS,
  CHEONGAN_HAP, CHEONGAN_HAP_EL, CHEONGAN_CHUNG,
  EL_SUPPLEMENT,
  EL_SEX_BASE, EL_SEX_TEASER, DB_PREF, DB_PREF_SHORT, EL_SKIN, DOHWA_SEX, HONGYEOM_SEX, SECRET_POINT, SECRET_CAUTION,
  STEM_SEX, TEN_GOD_SEX, SEX_TAG, EL_OVER_SEX, GOD_EL_SEX, TOUCH_TYPE, TOUCH_LABEL, POWER_SEX, HANDLING_SEX,
  TEMPO_SEX, MOOD_SEX, STAGE_SEX, SINSAL_SEX, EL_STAMINA, EL_STAMINA_TIP,
  SECRET_AXIS_META, REACTION_SEX, EL_REACTION, DOHWA_REACT, SINSAL_REACT, CHUNG_REACT,
  POSE_SEX, TOUCH_POSE, RHYTHM_POSE, TURN_POINT, ENV_CHANGE,
  EL_PAIR_SEX, TG_PAIR_SEX, TOUCH_PAIR_SEX,
  SEDUCE_TEMPO, SEDUCE_TG, SEDUCE_TOUCH, SEDUCE_EL, SEDUCE_LEAD, SEDUCE_TALK, SEDUCE_AVOID,
  ADVICE_MOVES,
  WEALTH_TYPE_INFO, WEALTH_ASSET_DEFS, WEALTH_ILJIN, EL_SEASON, ELEMENT_STORE,
  NOBLE_STRUCTURE_INFO, NOBLE_COMBO_PM, NOBLE_CALIBRATION
} from "./saju-noble-data.js?v=8";
import { pickHook, NOBLE_GRADE_HOOKS, CLASSIC_HOOKS, WEALTH_HOOKS, SECRET_HOOKS } from "./saju-hook-data.js?v=5";
import { computeStrength, computeYongsin } from "./manseryeok/manseryeok-calc.js?v=5";
import { googleAuthErrorMessage } from "./account.js?v=4";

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
 *      secret         : ③ 비밀 해석(은밀한 끌림과 텐션 / 상대 친밀 궁합 심층)
 *      wealth         : ④ 재물 성향·자산 유형 참고 (홈·#fortune — 사주 원국 기반)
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
    secret: "free",         // ③ 비밀 해석(은밀한 끌림과 텐션 / 친밀 궁합)
    wealth: "free",         // ④ 재물 성향·자산 유형 참고 (홈·#fortune)
    story: "free",          // ⑤ 내 사주의 숙제 4~6번 더보기 (#fortune 스토리텔링 요약 — saju-story.js)
    loveGuideStep4: "free", // ⑥ 꼬시기 가이드 STEP 4 — 은밀한 진도 전략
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
  secret: "비밀 — 은밀한 끌림과 텐션·친밀 궁합 심층",
  wealth: "재물 성향·자산 유형 참고",
  story: "내 사주의 숙제 더보기",
  loveGuideStep4: "은밀한 진도 전략",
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
  if (locked("secret")) items.push(`<li><b>비밀 해석</b> — 타고난 은밀한 끌림과 텐션 · 끌리는 분위기와 스킨십 취향 · 주도와 반응의 온도 · 친밀 궁합</li>`);
  if (locked("wealth")) items.push(`<li><b>재물 성향·자산 유형 참고</b> — 타고난 재물 성향과 돈의 그릇 · 사주 성향과 겹쳐 보는 자산 유형 참고 · 투자 성향 참고 · 주의 패턴과 생활 습관 참고</li>`);
  if (locked("matchingCompat")) items.push(`<li><b>궁합·인상·호감 분위기 비교</b> — 상대의 인상·호감 분위기와 나와 비교한 체감 포인트</li>`);
  if (locked("matchingReport")) items.push(`<li><b>사주 궁합 리포트</b> — 종합 궁합 점수 · 오행 밸런스 · 성격·재물·은밀한 궁합 해석</li>`);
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
/* 강약·용신 — 상세 만세력(manseryeok-calc)과 같은 가중 신강·약 판정과 같은 용신을 쓴다.
 *  (지장간 가중 · 월지 1.5배 강약 / 억부 용신 · 궁통보감 120칸 조후용신) */
function strengthYongsinOf(palja) {
  if (!palja || !palja.dS || !palja.dB || !palja.mS || !palja.mB || !palja.yS || !palja.yB) return null;
  try {
    const st = computeStrength(palja);
    const ys = computeYongsin(palja, st);
    return { st, ys };
  } catch (_) { return null; }
}
/* 공개 요약(오행 분포만)용 근사 — 가중 없이 글자 수 분포로 같은 억부 규칙을 적용 */
function summaryStrengthYongsin(counts, dS) {
  const dayEl = ELEMENTS_KR[dS];
  if (!dayEl) return null;
  const inEl = elementOfTenGod(dayEl, "인성");
  const scores = {};
  ELEMENTS.forEach(e => { scores[e] = Number(counts[e] || 0); });
  const total = ELEMENTS.reduce((s, e) => s + scores[e], 0) || 1;
  const support = (scores[dayEl] || 0) + (inEl ? (scores[inEl] || 0) : 0);
  const ratio = support / total;
  const st = {
    dayEl, resourceEl: inEl, peerEl: dayEl, scores, pcts: {}, totalScore: total,
    label: ratio >= 0.5 ? "신강" : "신약", ratioPct: Math.round(ratio * 100)
  };
  ELEMENTS.forEach(e => { st.pcts[e] = Math.round((scores[e] / total) * 100); });
  try {
    const ys = computeYongsin({ dS, mB: "" }, st);
    ys.johu = { element: "", char: "", season: "", inChartCount: "", reason: { ko: "", ja: "" } };
    ys.tonggwan = { element: "", ctrlEl: "", targetEl: "", reason: { ko: "", ja: "" } };
    return { st, ys };
  } catch (_) { return { st, ys: null }; }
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
 * 3-2) 귀격 구조(上格 組合) · 조합 희소성(일주 × 주된 십성 무리)
 *  - 격국·오행 흐름에서 성립하는 명리학적 상격을 점수와 근거 문장으로 잡는다.
 *  - '일주 × 주된 십성 무리'는 천간 4자 + 지지 지장간 전체를 일간 기준 십성 무리로
 *    집계해 가장 많은 무리를 고른다(동률이면 비겁→식상→재성→관성→인성 순).
 *    이 조합이 1,000명 중 몇 명꼴인지는 무작위 표본 시뮬레이션 표(NOBLE_COMBO_PM)에서 읽는다.
 * ------------------------------------------------------------ */
const TG_GROUP_ORDER = ["비겁", "식상", "재성", "관성", "인성"];
function dominantTenGodGroup(palja) {
  const dayEl = ELEMENTS_KR[palja.dS];
  const tally = { 비겁: 0, 식상: 0, 재성: 0, 관성: 0, 인성: 0 };
  ["yS", "mS", "dS", "hS"].forEach(k => {
    const ch = palja[k]; if (!ch) return;
    const g = getTenGodGroup(dayEl, ELEMENTS_KR[ch]); if (g) tally[g]++;
  });
  ["yB", "mB", "dB", "hB"].forEach(k => {
    const ch = palja[k]; if (!ch) return;
    (JIJANGGAN[ch] || []).forEach(h => { const g = getTenGodGroup(dayEl, ELEMENTS_KR[h]); if (g) tally[g]++; });
  });
  let top = TG_GROUP_ORDER[0];
  TG_GROUP_ORDER.forEach(g => { if (tally[g] > tally[top]) top = g; });
  return { group: top, tally };
}
function comboRarity(palja, dom) {
  const pillar = palja.dS + palja.dB;
  const row = NOBLE_COMBO_PM && NOBLE_COMBO_PM[pillar];
  const idx = TG_GROUP_ORDER.indexOf(dom.group);
  const per1000 = row && idx >= 0 && row[idx] != null ? Number(row[idx]) : 0;
  return { pillar, group: dom.group, per1000 };
}
function structureOf(key, pts, detail) {
  const info = NOBLE_STRUCTURE_INFO[key] || {};
  return { key, name: key, han: info.han || "", desc: info.desc || "", short: info.short || "", pts, detail: detail || info.short || "" };
}
function detectStructures({ palja, counts, gk, dayEl, mw, mok }) {
  const out = [];
  if (!palja) return out;
  const inEl = elementOfTenGod(dayEl, "인성");
  const gwanEl = elementOfTenGod(dayEl, "관성");
  const foodEl = GEN_NEXT[dayEl];
  const jaeEl = CTRL_NEXT[dayEl];
  const singang = !!(gk.seongpae && gk.seongpae.singang);
  const stemEls = ["yS", "mS", "hS"].map(k => ELEMENTS_KR[palja[k]]).filter(Boolean);
  const inStem = ["yS", "mS", "hS"].map(k => palja[k]).find(ch => ELEMENTS_KR[ch] === inEl) || "";

  /* 관인상생 / 살인상생 — 격국이 관성이고 인성이 관성을 이어받아 일간을 생 */
  if ((gk.god === "정관" || gk.god === "편관") && inEl && (counts[inEl] || 0) >= 1) {
    const key = gk.god === "편관" ? "살인상생" : "관인상생";
    let pts = 6;
    const inExposed = stemEls.includes(inEl);
    if (inExposed) pts += 2;
    if ((counts[inEl] || 0) >= 2) pts += 1;
    const bothExposed = inExposed && !!gk.exposed;
    if (bothExposed) pts += 2;   // 官印雙全 — 관성과 인성이 모두 천간에 투출
    const flow = `${gk.god} ${gk.chosenStem}${ELEMENT_HAN[gwanEl] || ""} → 인성 ${inStem ? inStem + " " : ""}${ELEMENT_HAN[inEl] || ""} ${counts[inEl]}개 → 일간 ${palja.dS}${ELEMENT_HAN[dayEl] || ""}로 이어지는 상생${bothExposed ? " · 관성·인성 쌍전(官印雙全)" : ""}`;
    out.push(structureOf(key, pts, flow));
  }
  /* 식상생재 — 식상의 재능이 재성의 결실로 이어짐 (신약하면 힘을 반감) */
  if (foodEl && jaeEl && (counts[foodEl] || 0) >= 1 && (counts[jaeEl] || 0) >= 1) {
    let pts = 4;
    if ((counts[foodEl] || 0) >= 2) pts += 1;
    if ((counts[jaeEl] || 0) >= 2) pts += 1;
    if (!singang) pts = Math.max(2, pts - 2);
    out.push(structureOf("식상생재", pts, `식상 ${ELEMENT_HAN[foodEl]} ${counts[foodEl]}개 → 재성 ${ELEMENT_HAN[jaeEl]} ${counts[jaeEl]}개로 이어지는 흐름`));
  }
  /* 금수쌍청 — 금·수가 함께 맑게 흐름 (토가 과하게 섞이지 않을 것) */
  if (mw && mw.harmony && (counts["토"] || 0) <= 1) {
    out.push(structureOf("금수쌍청", mw.strong ? 5 : 3, `금(金) ${mw.a}개 · 수(水) ${mw.b}개가 맑게 어우러짐`));
  }
  /* 목화통명 — 일간이 목·화이고 목·화가 환하게 통함 (수 과다 아님) */
  if (mok && mok.harmony && (dayEl === "목" || dayEl === "화") && (counts["수"] || 0) <= 1) {
    out.push(structureOf("목화통명", mok.strong ? 5 : 3, `목(木) ${mok.a}개 · 화(火) ${mok.b}개가 환하게 통함`));
  }
  /* 일시동주(쌍자 구조) — 일주와 시주가 같은 기둥으로 겹침 (예: 甲子 · 甲子) */
  if (palja.dS === palja.hS && palja.dB === palja.hB) {
    out.push({ key: "일시동주", name: "일시동주", han: "日時同柱", desc: "일주와 시주가 같은 기둥으로 겹친 쌍자(雙字) 구조 — 같은 결이 삶의 뒤까지 이어짐", short: "일주와 시주가 같은 기둥", pts: 2, detail: `${palja.dS}${palja.dB} 일주·시주 동주(쌍자)` });
  }
  out.sort((a, b) => b.pts - a.pts);
  return out;
}
function detectStructuresSummary({ counts, gk, dayEl, mw, mok }) {
  const out = [];
  const inEl = elementOfTenGod(dayEl, "인성");
  const foodEl = GEN_NEXT[dayEl];
  const jaeEl = CTRL_NEXT[dayEl];
  if (gk.god === "관성" && inEl && (counts[inEl] || 0) >= 1) out.push(structureOf("관인상생", 5, `관성 → 인성 ${ELEMENT_HAN[inEl]} ${counts[inEl]}개 → 일간으로 이어지는 흐름`));
  if (foodEl && jaeEl && (counts[foodEl] || 0) >= 1 && (counts[jaeEl] || 0) >= 1) out.push(structureOf("식상생재", 4, `식상 ${ELEMENT_HAN[foodEl]} ${counts[foodEl]}개 → 재성 ${ELEMENT_HAN[jaeEl]} ${counts[jaeEl]}개`));
  if (mw && mw.harmony && (counts["토"] || 0) <= 1) out.push(structureOf("금수쌍청", mw.strong ? 4 : 2, `금(金) ${mw.a}개 · 수(水) ${mw.b}개`));
  if (mok && mok.harmony && (dayEl === "목" || dayEl === "화") && (counts["수"] || 0) <= 1) out.push(structureOf("목화통명", mok.strong ? 4 : 2, `목(木) ${mok.a}개 · 화(火) ${mok.b}개`));
  return out;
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
  const ws = strengthYongsinOf(palja);
  const seongpae = evaluateSeongpae(dayEl, counts, god, ws ? ws.st.label === "신강" : null);
  return {
    name, han: info.han, line: info.line, plain: info.plain, role: info.role, advice: info.advice,
    god, chosenStem: chosen, chosenHan: ELEMENT_HAN[groupEl] || "", basis, exposed: !!exposedAt, exposedAt,
    groupEl, groupCount, dayEl, seongpae, estimated: false
  };
}
function evaluateSeongpae(dayEl, counts, god, singangOverride) {
  const inEl = elementOfTenGod(dayEl, "인성");
  const mySide = (counts[dayEl] || 0) + (inEl ? (counts[inEl] || 0) : 0);
  // 강약은 상세 만세력과 같은 가중 판정(지장간 가중 · 월지 1.5배)을 쓴다. 없으면 글자 수 근사.
  const singang = typeof singangOverride === "boolean" ? singangOverride : mySide >= 4;
  const hungry = ["정관", "편관", "정재", "편재", "식신", "상관"].includes(god);
  if (hungry) {
    if (singang) return { singang, ok: true, label: "성(成)", text: "일간에 힘이 모여(신강) 격의 기운을 감당하는 성(成)의 구조예요. 격을 받쳐 줄 재성·식상·관성이 원국에 있어 역할이 또렷하게 드러나요." };
    return { singang, ok: false, label: "보완 필요", text: "격은 반듯하나 일간에 모인 힘이 적어(신약) 격을 감당할 인성·비겁의 도움이 필요해요. 배움과 조력자를 가까이 둘 때 격이 살아나요." };
  }
  if (god === "비견" || god === "겁재") {
    if (singang) return { singang, ok: false, label: "덜어 냄 필요", text: "일간의 기운이 넘처(신강) 힘이 겹치는 구조예요. 재성·관성으로 기운을 덜어내는 역할이 있어야 균형이 잡혀요." };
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
  pushGuiin(list, HAKDANG_MAP && HAKDANG_MAP[dS], "학당귀인", palja, false);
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
  check(HAKDANG_MAP && HAKDANG_MAP[dS], "학당귀인");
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
  /* 도화살 — 삼합 기준(년지 또는 일지가 속한 삼합의 沐浴 지지): 寅午戌→卯, 巳酉丑→午, 申子辰→酉, 亥卯未→子.
   * 王支(子·午·卯·酉)가 있다는 이유만으로 도화살이라 부르지 않는다(그것은 '도화지(가도화)'). */
  const dohwaPos = [];
  const fromYear = DOHWA_BY_SAMHAP[palja.yB] || "";
  const fromDay = DOHWA_BY_SAMHAP[palja.dB] || "";
  const hitYear = !!fromYear && [palja.mB, palja.dB, palja.hB].includes(fromYear);
  const hitDay = !!fromDay && [palja.yB, palja.mB, palja.hB].includes(fromDay);
  const addPos = (t) => { if (!t) return; PILLAR_META.forEach(p => { if (palja[p.b] === t && !dohwaPos.some(x => x.key === p.b)) dohwaPos.push({ key: p.b, name: p.name, short: p.short }); }); };
  if (hitYear) addPos(fromYear);
  if (hitDay) addPos(fromDay);
  if (dohwaPos.length) list.push({ name: "도화살", desc: SPECIAL_SINSAL_INFO["도화살"].desc, positions: dohwaPos, dohwaHit: true });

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
          out.push({ label: "지지 자형", html: `${pairTxt(A, B)} — <b>자형(自刑)</b>. 스스로를 몰아붙이는 완벽주의 — 지나치면 불면·소화기 예민함으로 올 수 있어요. 일정에 여백을 두세요.` });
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
        const hyeongNote = hasPair(YUKHAP_PAIRS, A.b, B.b) ? " 육합(巳申·寅亥)과 겹쳐 있어 끌림과 마찰이 함께 나타날 수 있어요."
          : isSangHyeong ? " 子卯는 형이면서 물이 나무를 살리는 생(生)도 겹쳐요." : "";
        out.push({ label: isSangHyeong ? "지지 상형" : "지지 형", html: `${pairTxt(A, B)} — <b>형(${A.b}${B.b}刑)</b>. 서로 다른 기운이 부딪히며 다듬어지는 자리 — 마찰·긴장·변화가 생기기 쉬워요. 형 이름만으로 길흉을 단정하지 않고(적천수 '형여천혜 동부동'), 감정의 앙금은 오래 두지 말고 계약·일정은 한 번 더 확인하는 습관으로 풀어 보세요.${hyeongNote}` });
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
    counts: { ...counts },
    weakestEl, strongestEl,
    /* 가중 강약·용신(만세력·오늘의 운세와 같은 기준) — 요약 모드에는 없으면 weakest로 대체 */
    singang: typeof o.singang === "boolean" ? o.singang : null,
    strengthLabel: o.strengthLabel || "", strengthRatioPct: o.strengthRatioPct || 0,
    yongEl: o.yongEl || weakestEl, yongRel: o.yongRel || "",
    johuEl: o.johuEl || "", johuChar: o.johuChar || "",
    tonggwanEl: o.tonggwanEl || "", heeEl: o.heeEl || "", giEl: o.giEl || ""
  };
}
/* 등급 — 무작위 표본 분포상 '상위 몇 %'에 따라 결정한다.
 *   특급 귀격 ≤1% · S ≤4% · A+ ≤10% · A ≤20% · B+ ≤40% · B 나머지 */
const GRADE_BY_PM = [
  { key: "특급", grade: "특급 귀격", maxPm: 10 },
  { key: "S", grade: "S", maxPm: 40 },
  { key: "A+", grade: "A+", maxPm: 100 },
  { key: "A", grade: "A", maxPm: 200 },
  { key: "B+", grade: "B+", maxPm: 400 },
  { key: "B", grade: "B", maxPm: 1000 }
];
/* 희소성 — 점수 이상을 받은 표본 비율을 1,000명 중 인원(per-mille)으로 읽는다.
 *   NOBLE_CALIBRATION 은 무작위 생년월일시 표본 시뮬레이션의 점수 분포표(사이트 데이터에 적재). */
function rankForScore(score, scope) {
  const cal = NOBLE_CALIBRATION || {};
  const arr = scope === "summary" ? (cal.summary || cal.full) : cal.full;
  let per1000;
  if (Array.isArray(arr) && arr.length) {
    const s = Math.max(0, Math.min(arr.length - 1, Math.round(score)));
    const v = Number(arr[s]);
    per1000 = Number.isFinite(v) ? Math.max(1, Math.min(1000, v)) : 1000;
  } else {
    // 캘리브레이션 표가 없을 때의 임시 추정 (배포 전에는 항상 표가 존재)
    per1000 = Math.max(1, Math.min(1000, 1000 - score * 10));
  }
  const topPct = Math.max(1, Math.min(100, Math.round(per1000 / 10)));
  const g = GRADE_BY_PM.find(x => per1000 <= x.maxPm) || GRADE_BY_PM[GRADE_BY_PM.length - 1];
  return { gradeKey: g.key, grade: g.grade, topPct, per1000 };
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
function buildFree({ gk, nap, guiin, twelve, special, features, counts, advices, structures }) {
  const tags = [];
  tags.push(`격국 ${gk.name}`);
  (structures || []).forEach(s => tags.push(s.name));
  tags.push(`납음 ${nap.day.name}`);
  guiin.slice(0, 2).forEach(g => tags.push(g.name));
  twelve.slice(0, 2).forEach(s => tags.push(s.name));
  special.slice(0, 3).forEach(s => tags.push(s.name));
  const plainLines = [
    { k: "격국 · 타고난 역할 유형", t: `${gk.name} — ${gk.line}` }
  ];
  if (structures && structures.length) {
    plainLines.push({ k: "귀격 구조 · 상격 조합", t: structures.map(s => `${s.name}(${s.han}) — ${s.detail}`).join(" / ") });
  }
  plainLines.push(
    { k: "납음 · 타고난 기운의 색", t: `일주 ${nap.day.name}(${nap.day.el}) — ${nap.day.desc}` },
    { k: "귀인 · 결정적 순간의 은인", t: guiin.length ? `${guiin.map(g => `${g.name}(${g.positions.map(p => p.short).join("·")})`).join(", ")} — ${guiin[0].desc}` : "뚜렷한 귀인살은 없지만, 조언을 구하는 습관이 귀인을 부릅니다." },
    { k: "12신살 · 인생 리듬의 별표", t: [...twelve.slice(0, 4).map(s => `${s.name}(${s.positions[0].short})`), ...special.slice(0, 3).map(s => s.name)].join(" · ") || "특별한 신살이 적어 담백하게 흐르는 편" }
  );
  return { tags, plainLines, advices };
}
function buildAdvices({ gk, guiin, twelve, special, features, counts, scope }) {
  const advices = [];
  advices.push(gk.advice);
  const weak = features.weakestEl;
  const weakN = counts[weak] || 0;
  if (weakN <= 1) {
    const giEl = features.giEl || "";
    if (giEl && weak === giEl) {
      /* 가장 옅은 오행이 기신(忌神)이면 "그 기운을 채우라"고 권하지 않는다 —
       * 용신 → 희신 → (기신을 뺀) 다음으로 얇은 오행 순으로 보충 자리를 잡는다(추천 코디·컬러 카드와 같은 규칙). */
      const order = [...ELEMENTS].sort((a, b) => (counts[a] || 0) - (counts[b] || 0));
      const boost = (features.yongEl && features.yongEl !== giEl) ? features.yongEl
        : (features.heeEl && features.heeEl !== giEl) ? features.heeEl
        : (order.find(e => e !== giEl) || weak);
      const role = boost === features.yongEl ? "용신" : boost === features.heeEl ? "희신" : "보충";
      const sp = EL_SUPPLEMENT[boost];
      advices.push(`${weak}(${ELEMENT_HAN[weak]}) 기운이 ${weakN}개로 가장 옅지만 이 사주에는 기신(忌神) 자리예요 — 그 기운을 채우기보다 ${role}인 ${boost}(${ELEMENT_HAN[boost]}) 기운을 생활 속 ${sp.color} 소품과 ${sp.habit} 루틴으로 보태 보세요.`);
    } else {
      const sp = EL_SUPPLEMENT[weak];
      advices.push(`${weak}(${ELEMENT_HAN[weak]}) 기운이 ${weakN}개로 옅어요 — 생활 속 ${sp.color} 소품과 ${sp.habit} 루틴으로 ${weak} 기운을 채우세요.`);
    }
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
  const { gk, nap, guiin, twelve, special, features, counts, dayEl, palja, structures } = parts;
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
    s1 += `강약 하나로 성패를 단정하지 않고, 격을 받쳐 주는 글자(상신)와 오행의 흐름을 함께 봐요. `;
    const gCount = gk.groupCount || 0;
    s1 += `격의 기운 ${gEl}(${gHan})은 원국에 ${gCount}개 — ${gCount >= 2 ? "격이 살아 있는 편이라 그 역할이 직업·관계에서 분명하게 드러나요." : "격의 뿌리가 얇아 한 분야를 깊게 파며 키워야 힘이 돼요."}`;
    if (structures && structures.length) {
      s1 += ` 이 원국은 ${structures.map(st => `<b>${st.name}</b>(${st.han})`).join(" · ")} 구조가 함께 성립해요 — ${structures[0].detail}.`;
    }
  } else {
    s1 = `공개된 요약 기준이라 월지의 정기·지장간을 모두 보지 못해 <b>${gk.name}</b> 계열로 읽었어요. ${gk.line} — ${gk.seongpae ? gk.seongpae.text : ""}`;
  }
  sections.push({ h: "격국 성패 — 타고난 역할의 그릇", b: s1 });

  /* 2) 용신 작동 원리 */
  let s2 = "";
  if (palja) {
    const jhEl = features.johuEl;
    const jhChar = features.johuChar || "";
    if (jhEl) {
      const jc = counts[jhEl] || 0;
      s2 += `이 사주는 ${mB}(${BRANCH_KO[mB]})월생 — 조후(調候)로는 궁통보감 조후용신 표에 따라 ${jhChar ? jhChar + "·" : ""}${jhEl}(${ELEMENT_HAN[jhEl]}) 기운을 함께 봐요. `;
      s2 += `원국에 ${jhEl} 기운이 ${jc}개 ${jc === 0 ? "없어 의식적으로 곁에 두면 좋아요. " : jc === 1 ? "은은하게 살아 있어요. " : "든든히 살아 있어요. "}`;
    }
    const yEl = features.yongEl || features.weakestEl;
    const yRel = features.yongRel ? ` ${features.yongRel}` : "";
    const sing = gk.seongpae ? gk.seongpae.singang : false;
    s2 += `일간은 ${sing ? "신강(힘이 모인 결)" : "신약(쓰임이 넓은 결)"}이라 억부(抑扶)로는 ${yEl}(${ELEMENT_HAN[yEl]}) 기운${yRel}이 ${sing ? "넘치는 기운을 덜어 주는" : "부족한 일간을 받쳐 주는"} 용신 자리예요. 강약은 좋고 나쁨이 아니라 기운이 모인 방향이에요. `;
    s2 += `용신은 사주에서 가장 약한 곳을 메우는 기운이라기보다, 구조의 불균형을 조절해 강점이 실제 성과로 이어지게 하는 핵심 기능이에요. ${yEl} 기운이 들어오는 해·달에는 흐름을 살려 결정을 앞당겨 보고, 반대로 ${features.strongestEl}(${ELEMENT_HAN[features.strongestEl]}) 기운이 과하게 겹치는 때는 한 박자 쉬어 가며 확인하는 게 좋아요.`;
  } else {
    s2 = `공개된 요약에는 월지가 없어 조후용신을 단정하기 어려워요. 원국에서 가장 옅은 ${features.weakestEl}(${ELEMENT_HAN[features.weakestEl]}) 기운을 어떻게 쓰는지가 지금 보이는 열쇠예요.`;
  }
  sections.push({ h: "용신 작동 원리 — 구조를 깨우는 핵심 기능", b: s2 });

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
    s4 += `<p class="nob-p-sub"><b>일지 ${features.dB} 기준 12신살</b> <small>(현대 한국 통용 기준)</small></p><ul class="nob-ul">` + twelve.map(s => {
      const p0 = s.positions[0];
      const m = p0 ? PILLAR_META.find(x => x.b === p0.key) : null;
      return `<li><b>${s.name}</b>(${s.positions.map(p => p.short).join("·")}) — ${s.desc}. ${m ? m.stageText : ""}</li>`;
    }).join("") + `</ul>`;
  }
  if (special.length) {
    s4 += `<p class="nob-p-sub"><b>특수 신살</b> <small>(도화살은 삼합 기준 · 신살은 보조 표지)</small></p><ul class="nob-ul">` + special.map(s => `<li><b>${s.name}</b>(${s.positions.map(p => p.short).join("·")}) — ${s.desc}</li>`).join("") + `</ul>`;
  }
  s4 += `<p class="nob-note">신살은 이름으로 길흉을 단정하는 자리가 아니라, 격국·오행을 바탕에 둔 보조 표지로 읽어요. 역마는 이동·확장, 도화·홍염은 매력과 과한 주목의 양면으로 봐요.</p>`;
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
/* ------------------------------------------------------------
 * 8-A) 비밀 해석 v2 — 성향 프로필 분석
 *  - 십성(정확 10/묶음 5) · 오행 분포 · 일지 12운성 · 신살을 밤의 축으로 번역한다.
 *    축: 주도/수용(lead) · 굵은형/세밀형(touch) · 즉흥/예열(tempo) · 장난/진중(mood) · 핸들링(handling)
 * ------------------------------------------------------------ */
const SEX_STAGES = ["장생", "목욕", "관대", "건록", "제왕", "쇠", "병", "사", "묘", "절", "태", "양"];
const SEX_STAGE_START = { "甲": "亥", "乙": "午", "丙": "寅", "丁": "酉", "戊": "寅", "己": "酉", "庚": "巳", "辛": "子", "壬": "申", "癸": "卯" };
const SEX_TG_EXACT = ["비견", "겁재", "식신", "상관", "편재", "정재", "편관", "정관", "편인", "정인"];
const SEX_TG_GROUP = { "비견": "비겁", "겁재": "비겁", "식신": "식상", "상관": "식상", "편재": "재성", "정재": "재성", "편관": "관성", "정관": "관성", "편인": "인성", "정인": "인성" };
const SEX_TG_ORDER = ["비겁", "식상", "재성", "관성", "인성"];
const SEX_ROLE_LABEL = { lead: "주도형", follow: "수용형", swap: "교대형" };

function sexStageOf(dS, dB) {
  const start = SEX_STAGE_START[dS];
  if (!start || !dB) return "";
  const si = BRANCHES_ORDER.indexOf(start), bi = BRANCHES_ORDER.indexOf(dB);
  if (si < 0 || bi < 0) return "";
  const idx = YIN_YANG_STEM[dS] === "양" ? (bi - si + 12) % 12 : (si - bi + 12) % 12;
  return SEX_STAGES[idx] || "";
}
function sexCountsOf(f) {
  if (f && f.counts && typeof f.counts["수"] === "number" && ELEMENTS.some(e => (f.counts[e] || 0) > 0)) return f.counts;
  const c = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  if (!f) return c;
  const put = (e, n) => { if (e != null && c[e] != null) c[e] = Math.max(c[e], Number(n) || 0); };
  put(f.dayEl, f.biCount);
  put(f.foodEl, f.foodCount);
  put(f.jaeEl, f.jaeCount);
  put(f.gwanEl, f.gwanCount);
  put(f.inEl, f.inCount);
  return c;
}
function sexPairKey(a, b, order) {
  const ia = order.indexOf(a), ib = order.indexOf(b);
  return ia <= ib ? `${a}|${b}` : `${b}|${a}`;
}

/* ------------------------------------------------------------
 * 8-A-2) 비밀 해석 v3 — 3축 게이지 (주도성 · 반응·리액션 · 새로운 시도)
 *  - 축 점수는 모두 0~100(보수적 6~96 클램프). 사주 원국의 일간 음양·십성·오행·12운성·신살·
 *    손길/점화/장난 결에서 결정적으로 산출한다.
 *  - 60↑ high, 40↓ low, 그 사이 mid (기존 주도 60/40 밴드와 동일). lead = 주도성 점수.
 * ------------------------------------------------------------ */
function clampAxis(v) { return Math.max(6, Math.min(96, Math.round(v))); }
function axisBandOf(score) { return score >= 60 ? "high" : score <= 40 ? "low" : "mid"; }
function initiativeAxisScore(f, p) {
  const g = p.byGroup;
  let s = 50;
  s += YIN_YANG_STEM[p.dS] === "양" ? 9 : -9;
  s += g["비겁"] >= 3 ? 9 : g["비겁"] === 2 ? 5 : g["비겁"] === 1 ? 1 : 0;
  s += g["재성"] >= 2 ? 7 : g["재성"] === 1 ? 3 : -3;
  s += g["식상"] >= 2 ? 5 : g["식상"] === 1 ? 2 : 0;
  s -= g["관성"] >= 2 ? 8 : g["관성"] === 1 ? 4 : 0;
  s -= g["인성"] >= 3 ? 6 : g["인성"] === 2 ? 4 : g["인성"] === 1 ? 2 : 0;
  s += ({ "제왕": 8, "건록": 5, "관대": 4, "쇠": 2, "사": 2, "목욕": 1, "장생": 1, "병": -3, "묘": -4, "절": -3, "태": -2, "양": -2 })[p.stage] || 0;
  if (p.spNames.includes("양인살") || p.spNames.includes("괴강살")) s += 4;
  if (p.spNames.includes("백호살")) s += 2;
  if (p.spNames.includes("화개살")) s -= 2;
  if ((f.dohwaBranches || []).includes("午")) s += 2;
  if ((f.hongyeomCount || 0) >= 1) s += 2;
  if (p.touch === "bold") s += 4;
  else if (p.touch === "detail") s -= 1;
  if (p.mood === "playful") s += 2;
  else if (p.mood === "earnest") s -= 1;
  if (p.tempo === "spontaneous") s += 2;
  return clampAxis(s);
}
function reactionAxisScore(f, p) {
  const g = p.byGroup, c = p.counts;
  let s = 50;
  s += g["식상"] >= 3 ? 12 : g["식상"] === 2 ? 8 : g["식상"] === 1 ? 4 : -2;
  if (p.godExact === "상관") s += 5;
  else if (p.godExact === "식신") s += 2;
  s += (c["화"] || 0) >= 3 ? 10 : (c["화"] || 0) === 2 ? 7 : (c["화"] || 0) === 1 ? 3 : -2;
  if (["丙", "丁"].includes(p.dS)) s += 4;
  else if (["庚", "辛"].includes(p.dS)) s -= 2;
  const dh = f.dohwaBranches || [];
  s += dh.length >= 2 ? 6 : dh.length === 1 ? 3 : -2;
  if (dh.includes("午")) s += 4;
  if (dh.includes("卯")) s += 2;
  if (dh.includes("子")) s += 1;
  if ((f.hongyeomCount || 0) >= 1) s += 4;
  s += ({ "목욕": 5, "제왕": 4, "관대": 3, "사": 3, "병": 2, "쇠": 1, "장생": 1, "건록": 1, "묘": -2, "절": -2, "태": -2, "양": -2 })[p.stage] || 0;
  if (g["인성"] >= 2) s -= 5;
  else if (g["인성"] === 1) s -= 2;
  if (g["관성"] >= 2) s -= 5;
  else if (g["관성"] === 1) s -= 2;
  if (p.spNames.includes("화개살")) s -= 3;
  if (p.spNames.includes("도화살")) s += 2;
  if (p.touch === "bold") s += 3;
  else if (p.touch === "detail") s -= 3;
  if (p.tempo === "spontaneous") s += 4;
  else if (p.tempo === "warmup") s -= 3;
  if (p.mood === "playful") s += 4;
  else if (p.mood === "earnest") s -= 4;
  return clampAxis(s);
}
function noveltyAxisScore(f, p) {
  const g = p.byGroup, c = p.counts;
  let s = 50;
  s += g["식상"] >= 3 ? 10 : g["식상"] === 2 ? 7 : g["식상"] === 1 ? 3 : -2;
  if (p.godExact === "상관") s += 6;
  else if (p.godExact === "식신") s += 3;
  if (p.godExact === "편인") s += 6;
  else if (p.godExact === "편재") s += 4;
  else if (p.godExact === "편관") s += 3;
  s += (c["수"] || 0) >= 3 ? 8 : (c["수"] || 0) === 2 ? 5 : (c["수"] || 0) === 1 ? 2 : 0;
  s += (c["화"] || 0) >= 2 ? 5 : (c["화"] || 0) === 1 ? 2 : 0;
  if ((c["목"] || 0) >= 2) s += 2;
  const dh = f.dohwaBranches || [];
  s += dh.length >= 2 ? 4 : dh.length === 1 ? 2 : 0;
  if (dh.includes("卯")) s += 3;
  if (dh.includes("午")) s += 3;
  if (dh.includes("子")) s += 1;
  if ((f.hongyeomCount || 0) >= 1) s += 2;
  if (p.spNames.includes("역마살")) s += 6;
  if (p.spNames.includes("화개살")) s += 5;
  s += ({ "장생": 5, "목욕": 4, "관대": 3, "태": 2, "양": 1, "제왕": 1, "사": 1, "건록": -1, "쇠": -2, "묘": -1, "절": -1 })[p.stage] || 0;
  if (g["관성"] >= 2) s -= 6;
  else if (g["관성"] === 1) s -= 2;
  if (g["인성"] >= 2) s -= 4;
  else if (g["인성"] === 1) s -= 1;
  if (["정관", "정재", "정인"].includes(p.godExact)) s -= 3;
  if (p.tempo === "spontaneous") s += 5;
  else if (p.tempo === "warmup") s -= 3;
  if (p.mood === "playful") s += 5;
  else if (p.mood === "earnest") s -= 4;
  if (p.touch === "bold") s += 2;
  if (["壬", "癸", "丙"].includes(p.dS)) s += 3;
  else if (["戊", "己"].includes(p.dS)) s -= 2;
  else if (p.dS === "辛") s -= 1;
  return clampAxis(s);
}
/* 축별로 실제 사주에서 읽어낸 근거(가점·감점 요인) 목록 — 게이지 한 줄 이유에 쓴다 */
function axisDriverList(f, p, axis) {
  const g = p.byGroup, c = p.counts;
  const pos = [], neg = [];
  const dh = f.dohwaBranches || [];
  const dhTxt = dh.length ? `도화 ${dh.map(b => BRANCH_KO[b] || b).join("·")}` : "";
  const st = p.stage || "";
  if (axis === "initiative") {
    if (YIN_YANG_STEM[p.dS] === "양") pos.push(`양간 ${p.dS}`); else neg.push(`음간 ${p.dS}`);
    if (g["비겁"] >= 2) pos.push(`비겁 ${g["비겁"]}개`);
    if (g["재성"] >= 2) pos.push(`재성 ${g["재성"]}개`);
    if (g["식상"] >= 2) pos.push(`식상 ${g["식상"]}개`);
    if (g["관성"] >= 2) neg.push(`관성 ${g["관성"]}개`);
    if (g["인성"] >= 2) neg.push(`인성 ${g["인성"]}개`);
    if (["제왕", "건록", "관대"].includes(st)) pos.push(`일지 ${st}`);
    if (["병", "묘", "절", "태", "양"].includes(st)) neg.push(`일지 ${st}`);
    if (p.spNames.includes("양인살")) pos.push("양인살");
    if (p.spNames.includes("괴강살")) pos.push("괴강살");
    if (p.spNames.includes("백호살")) pos.push("백호살");
    if (p.spNames.includes("화개살")) neg.push("화개살");
    if (dh.includes("午")) pos.push("도화 午");
    if ((f.hongyeomCount || 0) >= 1) pos.push("홍염살");
    if (p.touch === "bold") pos.push("굵은 손길"); else if (p.touch === "detail") neg.push("세밀한 손길");
    if (p.mood === "playful") pos.push("장난기"); else if (p.mood === "earnest") neg.push("진중함");
    if (p.tempo === "spontaneous") pos.push("빠른 점화"); else if (p.tempo === "warmup") neg.push("긴 예열");
  } else if (axis === "reaction") {
    if (g["식상"] >= 1) pos.push(`식상 ${g["식상"]}개`); else neg.push("식상 없음");
    if (p.godExact === "상관") pos.push("상관"); else if (p.godExact === "식신") pos.push("식신");
    if ((c["화"] || 0) >= 1) pos.push(`火 ${c["화"] || 0}개`); else neg.push("火 없음");
    if (["丙", "丁"].includes(p.dS)) pos.push(`일간 ${p.dS}`);
    if (g["인성"] >= 2) neg.push(`인성 ${g["인성"]}개`);
    if (g["관성"] >= 2) neg.push(`관성 ${g["관성"]}개`);
    if ((c["금"] || 0) >= 2) neg.push(`金 ${c["금"]}개`);
    if (p.spNames.includes("화개살")) neg.push("화개살");
    if (dhTxt) pos.push(dhTxt);
    if ((f.hongyeomCount || 0) >= 1) pos.push("홍염살");
    if (["목욕", "제왕", "관대", "사"].includes(st)) pos.push(`일지 ${st}`);
    if (["묘", "절", "태", "양"].includes(st)) neg.push(`일지 ${st}`);
    if (p.touch === "bold") pos.push("굵은 표현"); else if (p.touch === "detail") neg.push("세밀·절제");
    if (p.tempo === "spontaneous") pos.push("빠른 점화"); else if (p.tempo === "warmup") neg.push("긴 예열");
    if (p.mood === "playful") pos.push("장난기"); else if (p.mood === "earnest") neg.push("진중함");
  } else {
    if (g["식상"] >= 1) pos.push(`식상 ${g["식상"]}개`); else neg.push("식상 없음");
    if (p.godExact === "상관") pos.push("상관");
    if (p.godExact === "편인") pos.push("편인");
    if (p.godExact === "편재") pos.push("편재");
    if (p.godExact === "편관") pos.push("편관");
    if (["정관", "정재", "정인"].includes(p.godExact)) neg.push(p.godExact);
    if (g["관성"] >= 2) neg.push(`관성 ${g["관성"]}개`);
    if (g["인성"] >= 2) neg.push(`인성 ${g["인성"]}개`);
    if ((c["수"] || 0) >= 2) pos.push(`水 ${c["수"]}개`);
    if ((c["화"] || 0) >= 2) pos.push(`火 ${c["화"]}개`);
    if (p.spNames.includes("역마살")) pos.push("역마살");
    if (p.spNames.includes("화개살")) pos.push("화개살");
    if (dhTxt) pos.push(dhTxt);
    if (["장생", "목욕", "관대", "태"].includes(st)) pos.push(`일지 ${st}`);
    if (p.tempo === "spontaneous") pos.push("빠른 점화"); else if (p.tempo === "warmup") neg.push("긴 예열");
    if (p.mood === "playful") pos.push("장난기"); else if (p.mood === "earnest") neg.push("진중함");
  }
  return { pos, neg };
}
function axisWhyOf(axis, score, f, p) {
  const band = axisBandOf(score);
  const meta = SECRET_AXIS_META[axis] || {};
  const tail = (meta.tail && meta.tail[band]) || "";
  const d = axisDriverList(f, p, axis);
  const pos = d.pos.length ? d.pos : [`일간 ${p.dS}(${p.dayEl})`];
  const neg = d.neg.length ? d.neg : [`일지 ${p.stage || "중립"}`];
  let drv;
  if (band === "high") drv = pos.slice(0, 2).join(" · ");
  else if (band === "low") drv = neg.slice(0, 2).join(" · ");
  else drv = `${pos.slice(0, 2).join(" · ")} ↔ ${neg.slice(0, 2).join(" · ")}`;
  return `${drv} — ${tail}`;
}
function analyzeSecret(f, opts = {}) {
  if (!f) return null;
  const dS = f.dS || "";
  const dB = f.dB || "";
  const dayEl = f.dayEl || ELEMENTS_KR[dS] || "토";
  const counts = sexCountsOf(f);
  const palja = opts.palja || null;

  /* 정확 십성 집계 — 천간 4자 + 지지의 정기·중기 (원국 full 일 때만) */
  const exactTally = {};
  SEX_TG_EXACT.forEach(g => { exactTally[g] = 0; });
  const addChar = (ch) => { if (!ch) return; const g = getExactTenGod(dS, ch); if (g && exactTally[g] != null) exactTally[g]++; };
  if (palja) {
    ["yS", "mS", "dS", "hS"].forEach(k => addChar(palja[k]));
    ["yB", "mB", "dB", "hB"].forEach(k => {
      const jj = JIJANGGAN[palja[k]] || [];
      if (jj.length) addChar(jj[jj.length - 1]);
      if (jj.length >= 3) addChar(jj[1]);
    });
  } else if (dB) {
    const jj = JIJANGGAN[dB] || [];
    if (jj.length) addChar(jj[jj.length - 1]);
  }
  const byGroup = {
    "비겁": Number(f.biCount != null ? f.biCount : (counts[dayEl] || 0)),
    "식상": Number(f.foodCount != null ? f.foodCount : (counts[GEN_NEXT[dayEl]] || 0)),
    "재성": Number(f.jaeCount != null ? f.jaeCount : (counts[CTRL_NEXT[dayEl]] || 0)),
    "관성": Number(f.gwanCount != null ? f.gwanCount : 0),
    "인성": Number(f.inCount != null ? f.inCount : 0)
  };
  let godGroup = "비겁", gTop = -1;
  SEX_TG_ORDER.forEach(g => { if (byGroup[g] > gTop) { gTop = byGroup[g]; godGroup = g; } });
  /* 주된 묶음 안에서 가장 많이 드러난 정확 십성 (정인/편인 등)을 대표로 삼는다 */
  let godExact = "", exactN = 0;
  SEX_TG_EXACT.forEach(g => { if (SEX_TG_GROUP[g] === godGroup && exactTally[g] > exactN) { exactN = exactTally[g]; godExact = g; } });

  const sortedEls = [...ELEMENTS].sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
  const strongEl = sortedEls[0] || dayEl;
  const strongN = counts[strongEl] || 0;
  const weakEl = sortedEls[sortedEls.length - 1] || "";
  const weakN = counts[weakEl] || 0;
  const stage = sexStageOf(dS, dB);

  const spSet = new Set();
  (opts.special || []).forEach(s => { if (s && s.name) spSet.add(s.name); });
  (opts.twelve || []).forEach(s => { if (s && s.name) spSet.add(s.name); });
  const spNames = [...spSet];

  /* 굵은형 vs 세밀형 — 金·水·인성·정재 = 세밀 / 土·火·양간·겁재·편재·편관 = 굵음 */
  let detailPts = 0, boldPts = 0;
  const elPts = (e, v) => ((counts[e] || 0) >= 3 ? v + 1 : (counts[e] || 0) === 2 ? v : 0);
  detailPts += elPts("금", 2) + elPts("수", 2);
  if (byGroup["인성"] >= 2) detailPts += 2; else if (byGroup["인성"] === 1) detailPts += 1;
  if (["정재", "정인", "편인"].includes(godExact)) detailPts += 2;
  if (["辛", "癸", "乙", "丁"].includes(dS)) detailPts += 1;
  if (["목욕", "병", "묘", "장생"].includes(stage)) detailPts += 1;
  if ((f.dohwaBranches || []).some(b => b === "子" || b === "酉")) detailPts += 1;
  if ((f.hongyeomCount || 0) >= 1) detailPts += 1;
  boldPts += elPts("토", 2) + elPts("화", 2);
  if (YIN_YANG_STEM[dS] === "양") boldPts += 1;
  if (["겁재", "편재", "편관"].includes(godExact)) boldPts += 2;
  if (godGroup === "비겁" || godGroup === "재성") boldPts += 1;
  if (byGroup["비겁"] >= 2) boldPts += 1;
  if (["제왕", "건록", "관대"].includes(stage)) boldPts += 1;
  if ((f.dohwaBranches || []).includes("午")) boldPts += 1;
  if (spSet.has("양인살") || spSet.has("괴강살") || spSet.has("백호살")) boldPts += 2;
  const touch = detailPts >= boldPts + 2 ? "detail" : boldPts >= detailPts + 2 ? "bold" : "mixed";

  /* 즉흥(화·양간) vs 예열(수·토·인성·음간) */
  let spontPts = 0, warmPts = 0;
  if ((counts["화"] || 0) >= 2) spontPts += 1;
  if ((counts["화"] || 0) >= 3) spontPts += 1;
  if (YIN_YANG_STEM[dS] === "양") spontPts += 1;
  if (["편재", "편관", "겁재", "상관"].includes(godExact)) spontPts += 2;
  if (["제왕", "관대", "건록"].includes(stage)) spontPts += 1;
  if ((f.dohwaBranches || []).includes("午")) spontPts += 1;
  if (byGroup["식상"] >= 2) spontPts += 1;
  if ((counts["수"] || 0) >= 2) warmPts += 1;
  if ((counts["수"] || 0) >= 3) warmPts += 1;
  if ((counts["토"] || 0) >= 2) warmPts += 1;
  if (byGroup["인성"] >= 2) warmPts += 2; else if (byGroup["인성"] === 1) warmPts += 1;
  if (YIN_YANG_STEM[dS] === "음") warmPts += 1;
  if (["정관", "정인", "정재"].includes(godExact)) warmPts += 2;
  if (["목욕", "묘", "태", "양"].includes(stage)) warmPts += 1;
  const tempo = spontPts >= warmPts + 2 ? "spontaneous" : warmPts >= spontPts + 2 ? "warmup" : "mixed";

  /* 장난(상관·식상·도화 묘오) vs 진중(관성·인성·정관) */
  let playPts = 0, earnPts = 0;
  if (["상관", "식신", "편재", "겁재"].includes(godExact)) playPts += 2;
  if ((f.dohwaBranches || []).some(b => b === "卯" || b === "午")) playPts += 1;
  if ((f.hongyeomCount || 0) >= 1) playPts += 1;
  if (byGroup["식상"] >= 2) playPts += 1;
  if (byGroup["관성"] >= 2) earnPts += 2; else if (byGroup["관성"] === 1) earnPts += 1;
  if (byGroup["인성"] >= 2) earnPts += 1;
  if (["정관", "정인", "정재"].includes(godExact)) earnPts += 2;
  if (["戊", "己", "庚", "辛"].includes(dS)) earnPts += 1;
  const mood = playPts >= earnPts + 2 ? "playful" : earnPts >= playPts + 2 ? "earnest" : "adaptive";

  /* 3축 게이지 — 주도성(lead) · 반응·리액션 · 새로운 시도 */
  const axisBase = { dS, dayEl, counts, byGroup, godExact, godGroup, stage, spNames, touch, tempo, mood };
  const initScore = initiativeAxisScore(f, axisBase);
  const reactScore = reactionAxisScore(f, axisBase);
  const novScore = noveltyAxisScore(f, axisBase);
  const axes = {
    initiative: { score: initScore, band: axisBandOf(initScore), why: axisWhyOf("initiative", initScore, f, axisBase) },
    reaction: { score: reactScore, band: axisBandOf(reactScore), why: axisWhyOf("reaction", reactScore, f, axisBase) },
    novelty: { score: novScore, band: axisBandOf(novScore), why: axisWhyOf("novelty", novScore, f, axisBase) }
  };
  const lead = initScore;
  const leadKind = lead >= 60 ? "lead" : lead <= 40 ? "follow" : "swap";

  /* 핸들링 — 관성·양인·괴강·편관이면 강약 조절(control), 수용 성향이면 맡기기(surrender), 그 외 챙기기(care) */
  let handling = "care";
  if (byGroup["관성"] >= 2 || spSet.has("양인살") || spSet.has("괴강살") || godExact === "편관") handling = "control";
  else if (leadKind === "follow" || byGroup["인성"] >= 2 || byGroup["식상"] >= 2) handling = "surrender";

  return {
    v: 3, dS, dB, dayEl, counts, byGroup, exactTally, godExact, godGroup,
    godLine: TEN_GOD_SEX[godExact] || TEN_GOD_SEX[godGroup] || "",
    tag: SEX_TAG[godGroup] || "",
    sortedEls, strongEl, strongN, weakEl, weakN, stage, spNames,
    lead, leadKind, touch, tempo, mood, handling, axes
  };
}
function buildSecretSingle(f, opts = {}) {
  const dayEl = f.dayEl;
  const p = analyzeSecret(f, opts) || analyzeSecret(f, {});
  const dohwaText = f.dohwaBranches.length
    ? f.dohwaBranches.map(b => DOHWA_SEX[b]).filter(Boolean).join(" ")
    : "도화지(子·午·卯·酉)가 원국에 없어 자극적인 끌림보다 차분한 매력으로 스며드는 편이에요.";
  const hongText = f.hongyeomCount >= 1 ? HONGYEOM_SEX : "홍염살이 원국에 없어 첫눈보다 가까워질수록 진가가 드러나는 스타일이에요.";
  const dbEl = f.dbEl || dayEl;
  const dbDohwa = DOHWA_BRANCHES.includes(f.dB);
  const sec1 = `${EL_SEX_BASE[dayEl]} ${STEM_SEX[f.dS] || ""} ${dohwaText} ${hongText}`.replace(/\s+/g, " ").trim();

  const stageLine = (p.stage && STAGE_SEX[p.stage]) ? `일지 ${f.dB}(${BRANCH_KO[f.dB] || f.dB})의 12운성은 ${p.stage} — ${STAGE_SEX[p.stage]}` : "";
  const sinsalLines = ["역마살", "화개살", "양인살", "괴강살", "백호살"].filter(nm => p.spNames.includes(nm)).map(nm => SINSAL_SEX[nm]).filter(Boolean).join(" ");
  const sec2 = `일지 ${f.dB}(${BRANCH_KO[f.dB] || f.dB}·${dbEl}) — 배우자궁이자 친밀감의 자리예요. ${DB_PREF[dbEl] || ""} ${dbDohwa ? "일지에 도화가 자리해 가까운 관계일수록 끌림이 배가되고 스킨십의 온도가 빠르게 올라가요." : "일지에 도화가 없어 자극보다 편안함과 신뢰에서 애정이 깊어지는 편이에요."} ${stageLine} ${EL_SKIN[dayEl] || ""} ${sinsalLines}`.replace(/\s+/g, " ").trim();

  const lead = p.lead;
  const leadText = lead >= 60
    ? "주도형 — 먼저 분위기를 잡고 리드할 때 흥분이 커요. 다만 상대가 따라올 틈을 주는 '멈춤'이 리듬을 살려요."
    : lead <= 40
      ? "반응형 — 상대가 분위기를 이끌 때 긴장과 설렘이 커지고, 허락된 순간에 폭발하는 타입이에요."
      : "교대형 — 주도와 반응을 번갈아 가며 흐름을 주고받을 때 가장 깊게 몰입해요.";
  const sec3 = `일간 ${f.dS}(${YIN_YANG_STEM[f.dS]}간) 기준 주도 ${lead} : 반응 ${100 - lead}. ${leadText} ${POWER_SEX[p.leadKind]} ${HANDLING_SEX[p.handling]} ${TEMPO_SEX[p.tempo]} ${MOOD_SEX[p.mood]}`.replace(/\s+/g, " ").trim();

  const gel = (GOD_EL_SEX[p.godGroup] || {})[p.strongEl] || "";
  const overLines = p.sortedEls.filter(e => (p.counts[e] || 0) >= 2).slice(0, 2).map(e => EL_OVER_SEX[e]).filter(Boolean).join(" ");
  const sec4 = `주된 십성은 ${p.godExact ? `${p.godExact}(${p.godGroup})` : p.godGroup} — ${p.godLine} ${gel} ${overLines}`.replace(/\s+/g, " ").trim();

  const touchWhy = p.touch === "detail"
    ? "사주에 金·水와 인성·정재의 결이 살아 있어 미세한 것을 읽어 내는 감각이 좋아요."
    : p.touch === "bold"
      ? "사주에 土·火와 양간·겁재·편재·편관의 기세가 살아 있어 큰 스케일로 밀어붙이는 힘이 있어요."
      : "세밀한 결(金·水·인성)과 굵은 기세(土·火·양간)가 함께 있어 한쪽으로 치우치지 않아요.";
  const sec5 = `${TOUCH_TYPE[p.touch] || ""} ${touchWhy}`.replace(/\s+/g, " ").trim();

  const strongStam = p.sortedEls.filter(e => (p.counts[e] || 0) >= 1).slice(0, 2).map(e => EL_STAMINA[e]).filter(Boolean).join(" ");
  const weakNote = (p.weakN <= 1 && p.weakEl)
    ? `반면 ${p.weakEl}(${ELEMENT_HAN[p.weakEl]}) 기운이 ${p.weakN}개로 옅어요 — ${EL_STAMINA_TIP[p.weakEl]}`
    : "오행이 고루 받쳐 줘서 어느 하나에 기대지 않고 꾸준히 밤의 리듬을 이어 갈 수 있어요.";
  const sec6 = `밤의 강도는 체력에서 나와요. ${strongStam} ${weakNote}`.replace(/\s+/g, " ").trim();

  /* 둘만의 시간에서의 반응 — 리액션 축 점수 밴드 × 일간 오행 × 도화·신살·충 */
  const axes = p.axes || {};
  const rBand = (axes.reaction && axes.reaction.band) || "mid";
  const rEnds = (SECRET_AXIS_META.reaction && SECRET_AXIS_META.reaction.ends) || ["잔잔·절제형", "상황형", "큰 리액션·표현형"];
  const rLabel = rEnds[rBand === "high" ? 2 : rBand === "low" ? 0 : 1];
  const reactDohwaBranch = (f.dohwaBranches || []).find(b => DOHWA_REACT[b]);
  const reactSin = ["화개살", "홍염살", "역마살"].filter(nm => p.spNames.includes(nm)).map(nm => SINSAL_REACT[nm]).filter(Boolean).join(" ");
  let chungReact = "";
  if (opts.palja) {
    const brs = PILLAR_META.map(pm => opts.palja[pm.b]).filter(Boolean);
    const hits = [];
    for (let i = 0; i < brs.length; i++) {
      for (let k = i + 1; k < brs.length; k++) {
        if (hasPair(CHUNG_PAIRS, brs[i], brs[k])) {
          const t = `${brs[i]}${brs[k]}`;
          if (!hits.includes(t)) hits.push(t);
        }
      }
    }
    if (hits.length) chungReact = CHUNG_REACT.replace("{pairs}", hits.join("·"));
  }
  const secReact = `${REACTION_SEX[rBand] || ""} ${EL_REACTION[dayEl] || ""} ${reactDohwaBranch ? DOHWA_REACT[reactDohwaBranch] : ""} ${reactSin} ${chungReact}`.replace(/\s+/g, " ").trim();

  /* 선호하는 무드와 둘만의 리듬 — 주도성 밴드 × 손길의 결 × 점화 속도 × 새로운 시도 밴드 */
  const leadKind = p.leadKind;
  const poseKey = leadKind === "lead" ? "face" : leadKind === "follow" ? "hug" : "mixed";
  const nBand = (axes.novelty && axes.novelty.band) || "mid";
  const secPose = `${POSE_SEX[poseKey] || ""} ${TOUCH_POSE[p.touch] || ""} ${RHYTHM_POSE[p.tempo] || ""} ${TURN_POINT[leadKind] || ""} ${ENV_CHANGE[nBand] || ""}`.replace(/\s+/g, " ").trim();

  const sec7 = `${SECRET_POINT[dayEl] || ""} ${SECRET_CAUTION}`.replace(/\s+/g, " ").trim();
  const flavor = f.dohwaBranches.length ? f.dohwaBranches.map(b => BRANCH_KO[b]).join("·") : "없음";
  return {
    headline: `도화 ${flavor} · 홍염 ${f.hongyeomCount}개 · 일지 ${f.dB}(${dbEl}) · ${TOUCH_LABEL[p.touch] || ""}`,
    teaser: `도화 ${flavor} · 홍염 ${f.hongyeomCount}개 · 일지 ${f.dB}(${dbEl}) — ${EL_SEX_TEASER[dayEl]}`,
    lead,
    axes,
    profile: {
      v: 3, dS: p.dS, dB: p.dB, dayEl: p.dayEl, counts: p.counts, byGroup: p.byGroup,
      godExact: p.godExact, godGroup: p.godGroup, strongEl: p.strongEl, weakEl: p.weakEl, weakN: p.weakN,
      stage: p.stage, spNames: p.spNames, touch: p.touch, tempo: p.tempo, mood: p.mood,
      leadKind: p.leadKind, handling: p.handling, axes
    },
    sections: [
      { h: "타고난 은밀한 끌림과 텐션", b: sec1 },
      { h: "끌리는 분위기와 스킨십 취향", b: sec2 },
      { h: "주도와 반응의 온도", b: sec3 },
      { h: "둘만의 시간의 습관과 반응 — 십성 × 오행", b: sec4 },
      { h: "굵은 손길, 세밀한 손길", b: sec5 },
      { h: "체력과 밤의 강도", b: sec6 },
      { h: `둘만의 시간에서의 반응 — ${rLabel}`, b: secReact },
      { h: "선호하는 무드와 둘만의 리듬", b: secPose },
      { h: "은밀한 포인트 & 조심할 선", b: sec7 }
    ]
  };
}

/* ------------------------------------------------------------
 * 8-B) 재물 성향·자산 유형 참고 (wealth) — 사주 원국 기반 성향 분석
 *  - 십성(정재·편재·식신·상관·비견·겁재·인성·관성) · 오행 균형 · 용신 · 재고(辰戌丑未) · 합충 · 오늘의 일진(선택)
 *  - 4개 하위 카드: ① 타고난 재물 성향과 돈의 그릇 ② 자산 유형 참고 ③ 투자 성향과 자산 관리 참고 ④ 주의 패턴 & 생활 습관 참고 3
 * ------------------------------------------------------------ */
function wClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function wJosaIga(word) {
  const c = String(word || "").trim().slice(-1);
  if (!c) return "가";
  const code = c.charCodeAt(0);
  if (code < 0xAC00 || code > 0xD7A3) return "가";
  return (code - 0xAC00) % 28 > 0 ? "이" : "가";
}
function wRound5(v) { return Math.round(v / 5) * 5; }

function buildWealth(parts) {
  const { palja, counts, dayEl, gk, features, twelve, special, scope } = parts;
  const dS = features.dS;
  const isFull = !!palja && scope === "full" && !!palja.yS && !!palja.mS && !!palja.hS;

  /* 1) 십성 지도 (천간 4자 + 지지 정기 4자 = 8글자, 지장간의 숨은 재성·식상 별도 수집) */
  const tg = { "비견": 0, "겁재": 0, "식신": 0, "상관": 0, "편재": 0, "정재": 0, "편관": 0, "정관": 0, "편인": 0, "정인": 0 };
  const pillarGods = [];
  const hiddenJae = [];
  const hiddenFood = [];
  if (isFull) {
    PILLAR_META.forEach(p => {
      const sGod = getExactTenGod(dS, palja[p.s]);
      const hidden = JIJANGGAN[palja[p.b]] || [];
      const jeonggi = hidden[hidden.length - 1] || "";
      const bGod = getExactTenGod(dS, jeonggi);
      if (tg[sGod] != null) tg[sGod] += 1;
      if (tg[bGod] != null) tg[bGod] += 1;
      pillarGods.push({
        name: p.name, short: p.short,
        s: palja[p.s], sGod, sEl: ELEMENTS_KR[palja[p.s]],
        b: palja[p.b], bGod, bEl: ELEMENTS_KR[palja[p.b]]
      });
      hidden.forEach((hc, idx) => {
        if (idx === hidden.length - 1) return; // 정기는 위에서 이미 셈
        const hGod = getExactTenGod(dS, hc);
        if (hGod === "정재" || hGod === "편재") hiddenJae.push({ pillar: p.name, short: p.short, char: hc, god: hGod });
        if (hGod === "식신" || hGod === "상관") hiddenFood.push({ pillar: p.name, short: p.short, char: hc, god: hGod });
      });
    });
  } else {
    if (tg["비견"] != null) tg["비견"] += 1;
    if (features.dB) {
      const hidden = JIJANGGAN[features.dB] || [];
      const bGod = getExactTenGod(dS, hidden[hidden.length - 1] || "");
      if (tg[bGod] != null) tg[bGod] += 1;
    }
  }
  const g = {
    jeongjae: tg["정재"], pyeonjae: tg["편재"], jae: tg["정재"] + tg["편재"],
    sing: tg["식신"], sang: tg["상관"], food: tg["식신"] + tg["상관"],
    bi: tg["비견"] + tg["겁재"], gwan: tg["정관"] + tg["편관"], in: tg["정인"] + tg["편인"]
  };
  if (!isFull) {
    // 공개 요약(매칭) 기준 근사 — 화면에는 홈·#fortune 원국 기준만 노출된다
    g.jae = features.jaeCount || 0;
    g.food = features.foodCount || 0;
    g.gwan = features.gwanCount || 0;
    g.in = features.inCount || 0;
    g.bi = features.biCount || 0;
  }

  /* 2) 오행 균형 · 용신 · 조후 — 만세력·오늘의 운세와 같은 기준(억부 용신 · 궁통보감 120칸 조후) */
  const elSorted = [...ELEMENTS].sort((a, b) => (counts[a] || 0) - (counts[b] || 0));
  const yongEl = features.yongEl || features.weakestEl || elSorted[0];
  const yongRel = features.yongRel || "";
  const giEl = features.giEl || "";
  /* 두 번째로 얇은 오행 — 용신·기신은 뺀다(기신을 "채워 주는 자산"으로 권하지 않도록) */
  const secondEl = elSorted.find(e => e !== yongEl && e !== giEl) || elSorted.find(e => e !== yongEl) || yongEl;
  const jaeEl = CTRL_NEXT[dayEl];
  const foodEl = GEN_NEXT[dayEl];
  const inEl = elementOfTenGod(dayEl, "인성");
  const gwanEl = elementOfTenGod(dayEl, "관성");
  const mB = isFull ? palja.mB : "";
  const johuEl = mB && features.johuEl ? features.johuEl : "";
  const johuChar = johuEl ? (features.johuChar || "") : "";
  const johu = johuEl ? { el: johuEl, char: johuChar } : null;
  const johuNeed = johuEl && johuEl !== giEl && (counts[johuEl] || 0) <= 1 ? johuEl : "";
  const singang = typeof features.singang === "boolean" ? features.singang : !!(gk.seongpae && gk.seongpae.singang);

  /* 3) 재고(창고) — 辰戌丑未 · 재성의 庫 · 충·합 */
  const STORE_CHARS = ["辰", "戌", "丑", "未"];
  const jaeStoreBranches = jaeEl === "토" ? STORE_CHARS : [ELEMENT_STORE[jaeEl]].filter(Boolean);
  const storeHits = [];
  if (isFull) {
    PILLAR_META.forEach(p => {
      const b = palja[p.b];
      if (STORE_CHARS.includes(b)) storeHits.push({ b, pillar: p.name, short: p.short, isJaeStore: jaeStoreBranches.includes(b) });
    });
  } else if (features.dB && STORE_CHARS.includes(features.dB)) {
    storeHits.push({ b: features.dB, pillar: "일주", short: "일", isJaeStore: jaeStoreBranches.includes(features.dB) });
  }
  const storeCount = storeHits.length;
  const storeCountJae = storeHits.filter(s => s.isJaeStore).length;
  let storeOpen = null;
  let storeHap = null;
  if (isFull) {
    const brs = PILLAR_META.map(p => palja[p.b]);
    for (const s of storeHits) {
      const ch = CHUNG_PAIRS.find(pr => pr.includes(s.b));
      const other = ch ? (ch[0] === s.b ? ch[1] : ch[0]) : null;
      if (other && brs.includes(other)) { storeOpen = { b: s.b, other, pair: s.b + other }; break; }
    }
    for (const s of storeHits) {
      for (const pr of YUKHAP_PAIRS) {
        if (!pr.includes(s.b)) continue;
        const other = pr[0] === s.b ? pr[1] : pr[0];
        if (brs.includes(other)) { storeHap = { b: s.b, other, pair: s.b + other }; break; }
      }
      if (storeHap) break;
    }
  }

  /* 4) 재물 유형 — 정재형 / 편재형 / 정재·편재형 / 무재형 */
  let typeKey;
  if (g.jae === 0) typeKey = "무재형";
  else if (g.jeongjae >= 1 && g.pyeonjae >= 1) typeKey = "정재·편재형";
  else if (g.pyeonjae >= 1) typeKey = "편재형";
  else typeKey = "정재형";
  if (!isFull && g.jae > 0) typeKey = "정재형"; // 요약 근사
  const typeInfo = WEALTH_TYPE_INFO[typeKey] || WEALTH_TYPE_INFO["정재형"];
  const foodSaengJae = g.food >= 1 && g.jae >= 1;
  const jaeSaengGwan = g.jae >= 1 && g.gwan >= 1;

  /* 5) 돈의 그릇 점수 */
  let wScore = 50;
  wScore += Math.min(16, g.jae * 5);
  if (g.jeongjae >= 1) wScore += 4;
  if (g.pyeonjae >= 1) wScore += 4;
  if (foodSaengJae) wScore += 8;
  if (hiddenJae.length) wScore += 3;
  wScore += Math.min(12, storeCount * 5 + (storeCountJae > 0 ? 3 : 0));
  wScore += singang ? 4 : -2;
  if (g.bi >= 3) wScore -= 8; else if (g.bi >= 2) wScore -= 2;
  if (g.in >= 3) wScore -= 4;
  if (g.jae >= 3) wScore += 4;
  wScore = wClamp(Math.round(wScore), 18, 96);
  const wGrade = wScore >= 82 ? "넉넉한 저장형" : wScore >= 68 ? "단단한 성장형" : wScore >= 52 ? "균형 성장형" : wScore >= 38 ? "보완형" : "인공 창고 필요형";

  /* 6) 성향 참고 자산 유형 — 오행·십성·용신·재고로 점수화 */
  const tgCountOf = (t) => t === "인성" ? g.in : t === "관성" ? g.gwan : t === "식상" ? g.food : t === "비겁" ? g.bi : t === "재성" ? g.jae : (tg[t] || 0);
  const assets = WEALTH_ASSET_DEFS.map(def => {
    let sc = 0;
    const whyEl = [];
    const whyTg = [];
    if (def.el === yongEl) {
      sc += 32;
      whyEl.push(`${yongEl}(${ELEMENT_HAN[yongEl]}) 기운은 이 사주의 용신 자리 — 구조의 불균형을 조절해 강점이 성과로 이어지게 하는 핵심 기능이에요.`);
      if (yongEl === foodEl) whyEl.push(`식상(${yongEl}) 용신이 재성(${jaeEl})으로 흐르는 통로라 표현과 재능이 수익으로 이어져요.`);
      else if (yongEl === gwanEl) whyEl.push(`관성(${yongEl}) 용신이 살아나 명예·직급·신뢰로 이어져요.`);
      else if (yongEl === jaeEl) whyEl.push(`재성(${yongEl}) 용신이 살아나 현실 감각과 결실로 이어져요.`);
      else if (yongEl === inEl) whyEl.push(`인성(${yongEl}) 용신이 배움과 회복의 힘을 보태요.`);
      else if (yongEl === dayEl) whyEl.push(`비겁(${yongEl}) 용신이 같은 편에서 힘을 보태요.`);
    } else if (def.el === secondEl) {
      sc += 18;
      whyEl.push(`두 번째로 얇은 ${secondEl}(${ELEMENT_HAN[secondEl]}) 기운(${counts[secondEl] || 0}개)을 채워 주는 자산이라 균형이 잡혀요.`);
    }
    if (johuNeed && def.el === johuNeed) { sc += 10; whyEl.push(`${mB}(${BRANCH_KO[mB] || mB})월생 조후에 필요한 ${johuNeed} 기운과도 맞아요.`); }
    if (def.el === jaeEl && jaeEl !== giEl) { sc += 6; whyEl.push(`재성 오행 ${jaeEl}(${ELEMENT_HAN[jaeEl]}) 기운을 직접 살리는 자산이에요.`); }
    if (def.el === dayEl) sc += 4;
    def.tg.forEach(t => {
      const c = tgCountOf(t);
      if (c >= 1) {
        sc += 8 + Math.min(8, c * 3);
        whyTg.push(`일간 기준 ${t}${wJosaIga(t)} ${c}개 있어 ‘${def.traits[0]}’ 결이 잘 맞아요.`);
      }
    });
    if (storeCount > 0 && (def.traits.includes("저장") || def.traits.includes("장기"))) {
      sc += 8 + (storeCountJae > 0 ? 4 : 0);
      whyTg.push(`창고 ${storeCount}개로 묶어 둔 자산을 지키는 힘이 있어요.`);
    }
    if (typeKey === "정재형" && (def.traits.includes("현금흐름") || def.traits.includes("확정") || def.traits.includes("장기"))) sc += 6;
    if (typeKey === "편재형" && (def.traits.includes("성장") || def.traits.includes("변동") || def.traits.includes("분산") || def.traits.includes("실물"))) sc += 8;
    if (typeKey === "정재·편재형" && (def.traits.includes("현금흐름") || def.traits.includes("장기") || def.traits.includes("성장"))) sc += 5;
    if (typeKey === "무재형" && (def.traits.includes("장기잠금") || def.traits.includes("현금흐름") || def.traits.includes("분산"))) {
      sc += 8;
      whyTg.push("재성이 없어 돈이 머물 통로를 대신 만들어 줄 자산이에요.");
    }
    if (g.bi >= 2 && def.traits.includes("분산")) { sc += 8; whyTg.push(`비겁 ${g.bi}개의 경쟁심을 분산으로 다스려요.`); }
    if (g.bi >= 2 && def.id === "parking") { sc += 5; whyTg.push("충동 지출을 막아 줄 현금 분리 통장이에요."); }
    if (g.in >= 3 && (def.traits.includes("확정") || def.traits.includes("현금") || def.traits.includes("장기잠금"))) {
      sc += 8;
      whyTg.push(`인성 ${g.in}개의 생각 과잉을 실행으로 바꿔 줄 안정 자산이에요.`);
    }
    if (g.sang >= 1 && def.traits.includes("성장")) { sc += 6; whyTg.push(`상관 ${g.sang}개의 재주가 성장 자산과 만나요.`); }
    if (g.gwan >= 2 && (def.traits.includes("장기잠금") || def.traits.includes("확정"))) { sc += 6; whyTg.push(`관성 ${g.gwan}개의 규율이 절세·방어 자산과 맞아요.`); }
    if (singang) { if (def.traits.includes("성장")) sc += 5; }
    else if (def.traits.includes("방어") || def.traits.includes("확정") || def.traits.includes("현금")) sc += 8;
    if (g.pyeonjae >= 1 && (def.traits.includes("성장") || def.traits.includes("실물") || def.traits.includes("분산"))) sc += 6;
    if (g.jeongjae >= 1 && (def.traits.includes("현금흐름") || def.traits.includes("확정"))) sc += 6;
    const uniq = (arr) => { const out = []; arr.forEach(w => { if (w && !out.includes(w)) out.push(w); }); return out; };
    const e1 = uniq(whyEl), t1 = uniq(whyTg);
    const finalWhy = [];
    if (e1.length) finalWhy.push(e1[0]);
    if (t1.length) finalWhy.push(t1[0]);
    if (finalWhy.length < 2 && e1.length > 1) finalWhy.push(e1[1]);
    if (finalWhy.length < 2 && t1.length > 1) finalWhy.push(t1[1]);
    if (!finalWhy.length) finalWhy.push("사주 오행의 균형을 해치지 않는 무난한 선택이에요.");
    return { ...def, sc, why: finalWhy.slice(0, 2), fit: wClamp(Math.round(64 + sc * 0.36), 62, 97) };
  });
  assets.sort((a, b) => (b.sc - a.sc) || (WEALTH_ASSET_DEFS.findIndex(x => x.id === a.id) - WEALTH_ASSET_DEFS.findIndex(x => x.id === b.id)));
  const topAssets = assets.slice(0, 4);
  const topKw = topAssets.slice(0, 2).map(a => a.kw);

  /* 7) 네 개 하위 카드 문장 */
  /* ① 타고난 재물복과 돈의 그릇 */
  const domGods = Object.keys(tg).filter(k => tg[k] > 0).sort((a, b) => tg[b] - tg[a]).map(k => `${k} ${tg[k]}`);
  let s1 = `<div class="nob-w-kpi">
      <div class="nob-w-kpi-main">
        <span class="nob-w-kpi-han">${escHtml(typeInfo.han)}</span>
        <b class="nob-w-kpi-type">${escHtml(typeKey)}</b>
        <span class="nob-w-kpi-line">${escHtml(typeInfo.short)}</span>
      </div>
      <div class="nob-w-kpi-score"><small>돈의 그릇</small><b>${wScore}점</b><em>${escHtml(wGrade)}</em></div>
    </div>`;
  s1 += `<p class="nob-w-lead">${escHtml(typeInfo.line)}</p>`;
  if (isFull) {
    s1 += `<div class="nob-w-tg-grid" aria-label="원국 8글자 십성 지도">` + pillarGods.map(p => `
        <div class="nob-w-tg-col">
          <span class="nob-w-tg-name">${escHtml(p.short)}주</span>
          <span class="nob-w-tg-row"><b class="nob-tg-el ${NOBLE_EL_CLASS[p.sEl] || ""}">${escHtml(p.s)}</b><small>${escHtml(p.sGod)}</small></span>
          <span class="nob-w-tg-row"><b class="nob-tg-el ${NOBLE_EL_CLASS[p.bEl] || ""}">${escHtml(p.b)}</b><small>${escHtml(p.bGod)}</small></span>
        </div>`).join("") + `</div>`;
    s1 += `<p class="nob-w-tg-sum">십성 분포 — ${escHtml(domGods.join(" · ") || "—")}</p>`;
  }
  const s1b = [];
  s1b.push(`<b>${escHtml(typeKey)} 근거</b> — 정재 ${g.jeongjae}개 · 편재 ${g.pyeonjae}개${g.jae === 0 ? " (겉으로 드러난 재성이 없음)" : ""}. 일간 ${escHtml(dS)}(${escHtml(dayEl)}) 기준.`);
  if (hiddenJae.length) {
    s1b.push(`<b>지장간에 숨은 재성</b> — ${hiddenJae.map(h => `${h.pillar} ${h.char}(${h.god})`).join(" · ")}. 겉으로 드러나지 않아도 기회가 들어오는 숨은 통로예요.`);
  }
  if (foodSaengJae) s1b.push(`<b>식상생재(食傷生財) 구조</b> — 식상 ${g.food}개가 재성 ${g.jae}개를 낳아, 재능·콘텐츠·기획·기술이 돈으로 바뀌는 힘이 있어요.`);
  else if (g.food >= 1) s1b.push(`<b>식상 ${g.food}개 · 재성 ${g.jae}개</b> — 재능은 있으나 재성이 받쳐 주지 않아, 재능이 수익으로 이어지는 통로(계약·플랫폼·상품)를 의식적으로 만들어야 해요.`);
  else if (g.jae >= 1) s1b.push(`<b>식상이 옅은 구조</b> — 재능의 수익화보다 근로·계약·관리처럼 정해진 결실이 안정적이에요.`);
  if (storeCount > 0) {
    const stTxt = storeHits.map(s => `${s.pillar} ${s.b}${s.isJaeStore ? "(재고)" : ""}`).join(" · ");
    s1b.push(`<b>재물 창고 ${storeCount}개</b> — ${stTxt}. ${storeCountJae > 0 ? "재성의 庫가 원국에 있어 돈을 묶어 두는 저장력이 있어요." : "辰戌丑未 창고가 있어 저장력의 바탕은 있지만 재성의 庫는 아니어서, 저축의 그릇을 의식적으로 키워야 해요."}${storeOpen ? ` 다만 ${storeOpen.b}${storeOpen.other} 충으로 창고가 열리는 배열이라 큰 지출·투자 결정이 몰릴 때가 있어요.` : storeHap ? ` ${storeHap.b}${storeHap.other} 육합으로 묶여 저장력이 한층 단단해요.` : ""}`);
  } else {
    s1b.push(`<b>창고(辰戌丑未) 없음</b> — 돈이 들어와도 머무는 힘이 약한 구조예요. 자동이체·청약·연금처럼 손대기 어려운 ‘인공 창고’를 세워 두세요.`);
  }
  if (g.bi >= 2) s1b.push(`<b>비겁 ${g.bi}개</b> — 자존심과 경쟁심의 기운이 있어 사람·경쟁에 돈이 새는지 늘 점검해야 해요.`);
  if (g.in >= 3) s1b.push(`<b>인성 ${g.in}개</b> — 배움과 생각의 기운이 두터워 공부는 잘하지만 행동이 늦어지기 쉬워요. 결정을 자동이체 같은 규칙에 맡기세요.`);
  if (jaeSaengGwan) s1b.push(`<b>재생관(財生官)</b> — 재성 ${g.jae}개가 관성 ${g.gwan}개를 살려, 돈이 명예·직급·신뢰로 이어지는 구조예요.`);
  if (gk && gk.name) s1b.push(`<b>격국 ${gk.name}</b> — ${gk.line}`);
  s1b.push(`<b>용신</b> — ${yongEl}(${ELEMENT_HAN[yongEl]}) 기운${yongRel ? `(${yongRel})` : ""}이 ${singang ? "넘치는 기운을 덜어 주는" : "부족한 일간을 받쳐 주는"} 자리예요. 용신은 가장 약한 곳을 메우는 기운이라기보다, 구조의 불균형을 조절해 강점이 성과로 이어지는 통로를 여는 핵심 기능이에요.${johu ? ` ${mB}(${BRANCH_KO[mB] || mB})월생 조후로는 궁통보감 표 기준 ${johuChar ? johuChar + "·" : ""}${johuEl}(${ELEMENT_HAN[johuEl]}) 기운을 함께 봐요.` : ""}`);
  s1 += `<ul class="nob-ul nob-w-ul">${s1b.map(t => `<li>${t}</li>`).join("")}</ul>`;

  /* ② 사주 성향과 겹쳐 보는 자산 유형 참고 */
  const top1 = topAssets[0], top2 = topAssets[1];
  const assetLead = typeKey === "무재형"
    ? `재성이 없어 돈이 머물 통로를 만들어 줄 자산 유형을 성향 순으로 정리했어요 — 가장 먼저 보이는 유형은 <b>${escHtml(top1.name)}</b>.`
    : `용신 ${yongEl}(${ELEMENT_HAN[yongEl]}) 기운과 ${escHtml(typeKey)} 성향과 겹쳐 본 자산 유형 참고예요 — 가장 먼저 보이는 유형은 <b>${escHtml(top1.name)}</b>.`;
  let s2 = `<p class="nob-w-lead">${assetLead}</p>
    <ol class="nob-w-assets">` + topAssets.map((a, i) => `
      <li class="nob-w-asset${i === 0 ? " is-top" : ""}">
        <div class="nob-w-asset-head">
          <span class="nob-w-rank">${i + 1}번째 참고</span>
          <span class="nob-w-asset-name">${escHtml(a.name)}</span>
          <span class="nob-w-fit">성향 일치 ${a.fit}</span>
        </div>
        <p class="nob-w-asset-desc">${escHtml(a.desc)}</p>
        <p class="nob-w-asset-why"><b>사주 이유</b> ${escHtml(a.why.join(" "))}</p>
        <p class="nob-w-asset-how"><b>특징·활용 메모</b> ${escHtml(a.how)}</p>
      </li>`).join("") + `</ol>
    <p class="nob-w-disc">※ 이 내용은 사주 오행·십성 성향을 바탕으로 한 참고 정보이며, 실제 투자 권유·자문이 아니에요. 특정 상품의 매수·매도를 권하지 않으며, 투자 판단과 책임은 본인에게 있습니다.</p>`;

  /* ③ 투자 성향과 자산 관리 참고 */
  let drip = 50, split = 40, cashPose = 40;
  drip += typeKey === "정재형" ? 28 : typeKey === "정재·편재형" ? 20 : typeKey === "편재형" ? 0 : 12;
  drip += Math.min(10, g.gwan * 5) + Math.min(8, g.in * 2) + (foodSaengJae ? 4 : 0);
  split += typeKey === "편재형" ? 36 : typeKey === "정재·편재형" ? 22 : typeKey === "정재형" ? 6 : 4;
  split += Math.min(12, g.sang * 6) + (singang ? 10 : -8) + Math.min(8, g.food * 2);
  cashPose += (singang ? -8 : 12) + Math.min(15, g.in * 4) + (typeKey === "무재형" ? 10 : 0) + Math.min(10, g.bi * 4);
  drip = wClamp(Math.round(drip), 20, 95);
  split = wClamp(Math.round(split), 20, 95);
  cashPose = wClamp(Math.round(cashPose), 20, 95);
  const poseLabel = (v) => v >= 75 ? "높음" : v >= 55 ? "보통" : "낮음";
  const poses = [
    { key: "drip", name: "장기 적립식", v: drip, desc: "매달 같은 날 자동이체로 쌓기" },
    { key: "split", name: "분할 저점 매수", v: split, desc: "하락 구간을 나눠 들어가기" },
    { key: "cash", name: "현금 비중 유지", v: cashPose, desc: "파킹통장·단기 자산으로 대기" }
  ].sort((a, b) => b.v - a.v);
  const mainPose = poses[0];
  const poseSentence = mainPose.key === "drip"
    ? `기본 호흡은 <b>장기 적립식</b> — 매달 같은 금액을 기계적으로 쌓는 쪽이 가장 잘 맞아요. ${escHtml(typeInfo.invest)}`
    : mainPose.key === "split"
      ? `기본 호흡은 <b>분할 저점 매수</b> — 한 번에 넣지 말고 3~6회로 나눠 들어가세요. ${escHtml(typeInfo.invest)}`
      : `기본 호흡은 <b>현금 비중 유지</b> — 기회가 와도 현금 바구니가 없으면 못 잡아요. ${escHtml(typeInfo.invest)}`;

  let cashPct = 20 + (singang ? 0 : 10) + (g.bi >= 2 ? 5 : 0) + (g.in >= 3 ? 5 : 0) + (typeKey === "무재형" ? 5 : 0) - (singang && typeKey === "편재형" ? 5 : 0);
  cashPct = wRound5(wClamp(cashPct, 15, 40));
  let growthPct = 10 + (typeKey === "편재형" ? 10 : typeKey === "정재·편재형" ? 7 : 0) + (singang ? 5 : 0) + (g.sang >= 1 ? 3 : 0) + (g.food >= 2 ? 3 : 0) - (g.bi >= 3 ? 5 : 0);
  growthPct = wRound5(wClamp(growthPct, 5, 30));
  const corePct = 100 - cashPct - growthPct;

  const specialNames = (special || []).map(s => s.name);
  const hasYangin = specialNames.includes("양인살");
  const hasYeokma = specialNames.includes("역마살") || (twelve || []).some(t => t.name === "역마살");
  let lev = 35 + (singang ? 15 : -8) + Math.min(16, g.sang * 8) + Math.min(12, g.pyeonjae * 6) + (hasYangin ? 10 : 0) - Math.min(16, g.in * 4) - (g.bi >= 3 ? 8 : 0);
  let scalp = 35 + (singang ? 10 : -5) + Math.min(20, g.sang * 10) + Math.min(15, g.pyeonjae * 5) + (hasYeokma ? 8 : 0) + (hasYangin ? 8 : 0) - Math.min(16, g.in * 4) - Math.min(10, g.jeongjae * 5) - (g.bi >= 3 ? 6 : 0);
  lev = wClamp(Math.round(lev), 5, 95);
  scalp = wClamp(Math.round(scalp), 5, 95);
  const levLabel = lev >= 70 ? "제한적 가능" : lev >= 45 ? "주의" : "부적합";
  const scalpLabel = scalp >= 70 ? "제한적 가능" : scalp >= 45 ? "주의" : "부적합";
  const levText = lev >= 70
    ? "승부 기질이 있어 소액은 가능하지만, 전체의 10% 이내·손절선 문서화가 조건이에요."
    : lev >= 45
      ? "소액·제한적만 가능해요. 신용·미수는 반대매매 조건을 먼저 확인하고 한도를 지키세요."
      : "신용·미수·레버리지 ETF는 부적합해요. 빚 없는 범위에서만 굴리세요.";
  const scalpText = scalp >= 70
    ? "판단이 빠른 편이라 짧은 매매도 가능하지만, 승부욕이 앞서면 한도·쿨다운 규칙이 필수예요."
    : scalp >= 45
      ? "짧게 쳐도 손절선·매매 일지 없는 단타는 금물이에요."
      : "단타·스캘핑은 수수료와 감정 소모가 커요. 길게 들고 가는 쪽이 유리해요.";

  const flow = [];
  if (g.jae >= 1) flow.push({ k: "큰 돈이 드나드는 시기", t: `재성 ${jaeEl}(${ELEMENT_HAN[jaeEl]}) 기운은 ${EL_SEASON[jaeEl]}에 힘이 실려요 — 수입·계약·보너스가 이 시기에 몰리기 쉬워요.` });
  else {
    flow.push({ k: "돈이 드는 통로", t: "재성이 원국에 없어 특정 계절에 돈이 몰리기보다, 통로(월급·계약·부업)를 직접 만들어야 하는 구조예요." });
    flow.push({ k: "수익의 문이 열리는 시기", t: `식상 ${foodEl}(${ELEMENT_HAN[foodEl]}) 기운이 들어오는 ${EL_SEASON[foodEl]}에 아이디어·부업의 문이 열리고, 인성 ${inEl}(${ELEMENT_HAN[inEl]}) 기운이 겹치는 ${EL_SEASON[inEl]}에는 지출 점검이 필요해요.` });
  }
  if (g.jae >= 2) flow.push({ k: "여러 통로", t: `재성이 ${g.jae}개로 여러 통로가 있어 한 곳이 막혀도 다른 곳에서 들어오는 구조예요.` });
  if (storeCount > 0) flow.push({ k: "창고의 저장력", t: `창고(${storeHits.map(s => s.b).join("·")})가 있어 큰 돈이 한 번에 들어오면 묶어 둘 수 있어요.${storeOpen ? ` 다만 ${storeOpen.b}${storeOpen.other} 충이 창고를 열어 그 해·달에 큰 지출·투자 결정이 몰리기 쉬워요.` : storeHap ? ` ${storeHap.b}${storeHap.other} 합으로 창고가 단단히 닫혀 있어요.` : ""}` });
  else flow.push({ k: "창고 없음의 대비", t: "창고가 없어 큰 돈이 들어오면 그 달에 바로 나가기 쉬워요 — 들어온 날 절반을 파킹통장·연금저축으로 자동 이동하세요." });
  if (g.pyeonjae >= 1) flow.push({ k: "들고 나는 속도", t: "편재가 있어 기회가 눈에 보이는 순간 큰돈이 들어오지만 나가는 속도도 같은 것이 특징이에요." });
  if (hiddenJae.length) flow.push({ k: "숨은 기회", t: `지장간의 숨은 재성(${hiddenJae.slice(0, 2).map(h => `${h.short} ${h.char} ${h.god}`).join(" · ")})이 드러나는 해·달에 기회가 들어와요.` });

  let s3 = `<p class="nob-w-lead">${poseSentence}</p>
    <div class="nob-w-poses">` + poses.map(p => `
      <div class="nob-w-pose-row">
        <span class="nob-w-pose-name">${escHtml(p.name)}<small>${escHtml(p.desc)}</small></span>
        <span class="nob-w-pose-bar"><i style="width:${p.v}%"></i></span>
        <b class="nob-w-pose-val">${poseLabel(p.v)}</b>
      </div>`).join("") + `</div>
    <div class="nob-w-alloc">
      <span class="nob-w-alloc-chip"><small>코어</small><b>${corePct}%</b><em>지수·배당·채권</em></span>
      <span class="nob-w-alloc-chip"><small>위성</small><b>${growthPct}%</b><em>성장·테마</em></span>
      <span class="nob-w-alloc-chip"><small>현금</small><b>${cashPct}%</b><em>파킹·단기</em></span>
    </div>
    <p class="nob-w-alloc-note">예시 비중은 사주 성향을 참고로 보여 주는 예시일 뿐이며, 실제 비중은 소득·지출·투자 기간을 기준으로 본인이 정할 일입니다. 투자 권유가 아니에요.</p>
    <ul class="nob-ul nob-w-ul">
      <li><b>레버리지·신용 적합도 — ${levLabel}</b> · ${escHtml(levText)}</li>
      <li><b>단타·스윙 적합도 — ${scalpLabel}</b> · ${escHtml(scalpText)}</li>
      ${flow.map(f => `<li><b>${escHtml(f.k)}</b> — ${escHtml(f.t)}</li>`).join("")}
    </ul>`;

  /* ④ 재물 손실 주의 패턴 & 생활 습관 참고 3가지 */
  const leakCands = [];
  const pushLeak = (pts, title, text) => leakCands.push({ pts, title, text });
  if (g.bi >= 2) pushLeak(92, "비겁 탈재 — 사람과 경쟁에 돈이 샘", `비견·겁재가 ${g.bi}개로 힘이 있어 친구·동료와의 동업, 보증, ‘같이 하자’는 제안, 경쟁심에 따른 과시 소비로 돈이 새기 쉬워요. 돈 거래는 문서로, 보증은 거절이 기본값이에요.`);
  if (g.jae === 0) pushLeak(86, "무재(無財) — 돈이 머물 통로가 좁음", "겉으로 드러난 재성이 없어 수입과 지출이 같은 통장에서 오가기 쉬워요. 월급·계약 같은 정해진 통로를 넓히고, 통장 분리로 머물 자리를 만들어야 해요.");
  if (g.in >= 3) pushLeak(80, "생각 과잉·실행 지연 — 인성의 그늘", `인성이 ${g.in}개로 두터워 공부와 정보 수집만 하다 결정이 늦고, 유튜브·커뮤니티의 ‘확실한 정보’에 흔들리기 쉬워요. 소액 자동매수로 행동을 대신하게 하세요.`);
  pushLeak(g.sang >= 1 || g.pyeonjae >= 2 ? 84 + g.sang * 4 : 79, "충동 매매 — 알림과 분위기에 지갑이 열리는 순간",
    g.sang >= 1 || g.pyeonjae >= 2
      ? `상관 ${g.sang}개·편재 ${g.pyeonjae}개가 만나 ‘내가 알면 된다’는 확신이 단타·테마 추격으로 이어지기 쉬워요. 매수 전 24시간 규칙, 한 종목 10% 한도를 지키세요.`
      : "시세 알림·커뮤니티 글에 지갑이 열리기 쉬운 날이 있어요. 매수 전 24시간 규칙과 한 종목 10% 한도만 지켜도 큰 손실을 막아요.");
  pushLeak(g.gwan >= 1 ? 78 : 72, "과도한 보증·빚 — 책임이 재물을 압박함",
    g.gwan >= 1
      ? `관성(정관·편관)이 ${g.gwan}개 있어 책임과 신용이 곧 재물과 연결돼요. 빚·보증·명의 대여·카드 할부는 서명 전 하루 묵혀 확인하고, 부채 상환액을 수입의 30% 이내로 묶으세요.`
      : "관성이 옅어 규율의 틀이 약할 수 있어요. 보증·명의 대여·과한 할부는 서명 전 하루 묵혀 확인하고, 부채 상환액을 수입의 30% 이내로 묶으세요.");
  if (storeCount === 0) pushLeak(76, "창고 없음 — 들어온 돈이 곧장 나감", "원국에 辰戌丑未 창고가 없어 저장력이 약해요. 자동이체·청약·연금처럼 손대기 어려운 ‘인공 창고’를 세워 두세요.");
  if (storeOpen) pushLeak(82, "창고가 충으로 열리는 때 — 큰 지출·투자 결정이 몰림", `${storeOpen.b}${storeOpen.other} 충으로 창고가 열리는 배열이에요. 이사·큰 지출·투자 결정이 몰리기 쉬우니 미리 3분할·현금 바구니를 마련해 두세요.`);
  if (g.pyeonjae >= 2) pushLeak(75, "편재의 과속 — 한 곳에 몰아넣기", "편재의 큰 흐름을 좇다 한 종목·한 곳에 몰아넣기 쉬워요. 기회가 보여도 3분할 원칙을 지키세요.");
  leakCands.sort((a, b) => b.pts - a.pts);
  const leaks = leakCands.slice(0, 5);

  const routineCands = [];
  const pushRoutine = (pts, title, text) => routineCands.push({ pts, title, text });
  pushRoutine(96, "월급날 자동이체 습관 — ‘인공 창고’ 만들기", `재물 성향상 눈에 띄는 자산 유형은 ${top1.name}${top2 ? `, ${top2.name}` : ""} 쪽이에요. 월급이 들어오는 날 바로 자동이체로 묶어 두는 생활 습관을 참고로 적어 둘 수 있어요.`);
  pushRoutine((typeKey === "무재형" || storeCount === 0 || g.bi >= 2) ? 90 : 58, "통장 3분할 — 생활비 / 비상금 / 투자", "생활비 통장, 비상금 파킹통장(3~6개월치), 투자 계좌를 따로 두고 쓰는 통장에만 체크카드를 연결하세요.");
  pushRoutine((g.sang >= 1 || g.pyeonjae >= 1) ? 88 : 60, "매수 전 24시간 룰 + 월 1회 결산", "충동이 오르면 종목을 장바구니에만 담고 하루 뒤 다시 확인하세요. 매달 말일 30분, 수익률보다 ‘지킨 규칙’을 기록하면 돈이 새는 구멍이 보여요.");
  pushRoutine(((g.jae >= 1 && g.gwan >= 1) || g.in >= 3) ? 80 : 54, "연 1회 포트폴리오 점검 — 수수료·세제·리밸런싱", "1년에 한 번 ISA·연금저축 한도와 수수료·세금을 확인하고, 비중이 틀어진 자산만 되돌리세요.");
  pushRoutine(g.food >= 1 ? 84 : 40, "식상 재능 수익화 — 별도 수입 계좌", "좋아하는 콘텐츠·기술·기획을 매달 한 번씩 작게 시험하고, 부수입은 생활비와 섞지 말고 투자·저축 계좌로 보내세요.");
  pushRoutine(56, "큰돈은 3분할 입금 — 한 번에 넣지 않기", "목돈이 생기면 한 번에 넣지 말고 3~6개월로 나눠 넣으세요. 고점 매수를 피하고 마음도 편해져요.");
  routineCands.sort((a, b) => b.pts - a.pts);
  const routines = routineCands.slice(0, 3);

  const s4 = `<p class="nob-p-sub"><b>💸 돈이 새는 지점 — 주의 패턴</b></p>
    <ul class="nob-ul nob-w-leak">${leaks.map(l => `<li><b>${escHtml(l.title)}</b><br>${escHtml(l.text)}</li>`).join("")}</ul>
    <div class="nob-w-routine">
      <p class="nob-w-routine-head">🏦 재물 관리 생활 습관 참고 3가지</p>
      <ol class="nob-w-routine-list">${routines.map((r, i) => `<li><span class="nob-num">${i + 1}</span><span><b>${escHtml(r.title)}</b> ${escHtml(r.text)}</span></li>`).join("")}</ol>
    </div>`;

  const headline = `${typeKey} · 창고 ${storeCount}개 · ${topKw.join("·")}`;
  return {
    typeKey, typeHan: typeInfo.han, typeShort: typeInfo.short,
    score: wScore, grade: wGrade, singang, yongEl, secondEl, johuEl, johuNeed,
    counts: { ...g }, visibleJae: g.jae, hiddenJae, storeCount, storeCountJae, storeOpen, storeHap,
    topAssets: topAssets.map(a => ({ id: a.id, name: a.name, kw: a.kw, fit: a.fit })),
    topKw,
    headline,
    teaser: `${typeKey}(${typeInfo.han}) — ${typeInfo.short}. 성향상 눈에 띄는 자산 유형 ${top1.name}, 투자 성향 참고, 주의 패턴·생활 습관 참고 3가지를 펼쳐서 확인해 보세요.`,
    sections: [
      { h: "① 타고난 재물 성향과 돈의 그릇", b: s1 },
      { h: "② 사주 성향과 겹쳐 보는 자산 유형 참고", b: s2 },
      { h: "③ 투자 성향과 자산 관리 참고", b: s3 },
      { h: "④ 재물 손실 주의 패턴 & 생활 습관 참고 3가지", b: s4 }
    ]
  };
}

/* 나 vs 상대 친밀 궁합 심층 (매칭 상세 · #pair 비밀 섹션) */
function secretProfileOf(n) {
  if (!n || !n.features) return null;
  const p = n.secret && n.secret.profile;
  if (p) {
    const extra = [];
    (n.special || []).forEach(s => { if (s && s.name) extra.push(s.name); });
    (n.twelve || []).forEach(s => { if (s && s.name) extra.push(s.name); });
    const counts = p.counts || sexCountsOf(n.features);
    const sortedEls = p.sortedEls || [...ELEMENTS].sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
    return { ...p, counts, sortedEls, spNames: [...new Set([...(p.spNames || []), ...extra])] };
  }
  return analyzeSecret(n.features, { palja: null, special: n.special, twelve: n.twelve });
}

/* 유혹하는 법 — 대상의 취향(근거) → 행동 지침 5단계 (이름은 섹션 제목에만 쓴다) */
function buildSeduceSteps(p) {
  if (!p) return [];
  const tempo = SEDUCE_TEMPO[p.tempo] || SEDUCE_TEMPO.mixed;
  const tg = SEDUCE_TG[p.godExact] || SEDUCE_TG[p.godGroup] || SEDUCE_TG["인성"];
  const touch = SEDUCE_TOUCH[p.touch] || SEDUCE_TOUCH.mixed;
  const el = SEDUCE_EL[p.strongEl] || SEDUCE_EL["토"];
  const lead = SEDUCE_LEAD[p.leadKind] || SEDUCE_LEAD.swap;
  const talk = SEDUCE_TALK[p.mood] || SEDUCE_TALK.adaptive;
  const avoid = SEDUCE_AVOID[p.godGroup] || SEDUCE_AVOID["인성"];
  const sp = p.spNames || [];
  let spBonus = "";
  if (sp.includes("홍염살")) spBonus = " 홍염살이 있어 눈웃음과 다정한 말투에 특히 약하니, 웃으며 눈을 맞춰 주세요.";
  else if (sp.includes("화개살")) spBonus = " 화개살이 있어 은밀한 판타지와 예술적인 분위기에 약하니, 말로 장면을 은근히 그려 주세요.";
  else if (sp.includes("역마살")) spBonus = " 역마살이 있어 낯선 장소에서 설렘이 커지니, 새로운 공간으로 데려가 보세요.";
  else if (sp.includes("도화살")) spBonus = " 도화가 살아 있어 밀고 당기는 눈빛과 거리감에 약하니, 한 번은 시선을 피하듯 밀당해 보세요.";
  else if (sp.includes("양인살") || sp.includes("괴강살")) spBonus = " 양인·괴강의 기세가 있어 주도권과 합의된 역할극에 끌리니, 한계를 먼저 물어보고 이끌어 주세요.";
  return [
    { k: "① 첫 행동", t: `이 사람이 좋아하는 것 — ${tg.like}. ${tempo.line} 그래서 ${tg.how}` },
    { k: "② 데우는 속도", t: `이 사람이 편해하는 구도 — ${lead.like}. ${tempo.pace} 그래서 ${lead.how}` },
    { k: "③ 결정적 키워드", t: `이 사람이 약한 자극 — ${touch.like} · ${el.like}.${spBonus} 그래서 ${touch.how} ${el.how}` },
    { k: "④ 말 한마디", t: `이 사람이 좋아하는 말 — ${talk.like}. 그래서 ${talk.how}` },
    { k: "⑤ 조심할 선", t: `피해야 할 것 — ${avoid} 어떤 유혹이든 서로의 한계를 말로 확인한 합의 위에서 움직일 때 가장 짜릿해요.` }
  ];
}

/* 두 사람 체력·밤의 강도 — 오행의 水·火·木·金·土 근거 */
function staminaPairLine(mp, op) {
  const strongOf = (p) => p.sortedEls.filter(e => (p.counts[e] || 0) >= 2).slice(0, 2);
  const engine = (els) => els.includes("수") || els.includes("화");
  const mS = strongOf(mp), oS = strongOf(op);
  if (engine(mS) && engine(oS)) {
    const shared = mS.filter(e => oS.includes(e));
    return `${shared.length ? `${shared.join("·")} 기운이 둘 다 넉넉해` : "水·火 기운이 서로의 빈자리를 채워 줘서"} 밤이 길어도 쉽게 지치지 않는 지구력 커플이에요. 한쪽이 화력 담당이면 다른 쪽이 회복 담당을 맡아요.`;
  }
  if (engine(mS) || engine(oS)) {
    const els = engine(mS) ? mS : oS;
    return `${els.join("·")} 기운이 강한 쪽이 밤의 화력과 회복력을 받쳐 주고, 다른 쪽은 분위기와 감각으로 그것을 채우는 구도예요. 긴 밤보다 리듬을 나눠 쉬어 가는 게 잘 맞아요.`;
  }
  return "한쪽이 확 타오르는 화력형은 아니어도 서로의 오행을 나눠 채우며 적당한 템포로 오래 가는 조합이에요. 중간중간 물을 마시고 숨을 고르세요.";
}

function koNameJosa(rawName, withBatchim, withoutBatchim) {
  const s = String(rawName || "").trim();
  const c = s.slice(-1);
  if (!c) return withoutBatchim;
  const code = c.charCodeAt(0);
  if (code < 0xAC00 || code > 0xD7A3) return withoutBatchim;
  return (code - 0xAC00) % 28 > 0 ? withBatchim : withoutBatchim;
}
export function buildPairSecret(me, other, meta = {}) {
  const rawMy = meta.myName || "나", rawOther = meta.otherName || "상대";
  const myName = escHtml(rawMy);
  const otherName = escHtml(rawOther);
  const myGa = koNameJosa(rawMy, "이", "가"), otGa = koNameJosa(rawOther, "이", "가");
  const myNeun = koNameJosa(rawMy, "은", "는"), otNeun = koNameJosa(rawOther, "은", "는");
  if (!me || !me.features || !other || !other.features) return { headline: "", sections: [] };
  const mf = me.features, of = other.features;
  const mp = secretProfileOf(me), op = secretProfileOf(other);
  const myLead = (me.secret && typeof me.secret.lead === "number") ? me.secret.lead : (mp ? mp.lead : computeLead(mf));
  const otLead = (other.secret && typeof other.secret.lead === "number") ? other.secret.lead : (op ? op.lead : computeLead(of));
  const shortSex = (n, p) => {
    const f = n.features;
    const doBits = f.dohwaBranches.length ? ` 도화의 결: ${f.dohwaBranches.map(b => DOHWA_FLAVOR[b].short).filter(Boolean).join(", ")}.` : "";
    const tag = p ? ` 한 줄 요약 — ${SEX_ROLE_LABEL[p.leadKind] || ""} · ${TOUCH_LABEL[p.touch] || ""} · ${SEX_TAG[p.godGroup] || ""}.` : "";
    return `${EL_SEX_BASE[f.dayEl] || ""} ${STEM_SEX[f.dS] || ""} ${p && p.godLine ? p.godLine : ""}${doBits}${f.hongyeomCount >= 1 ? ` ${HONGYEOM_SEX}` : ""}${tag}`.replace(/\s+/g, " ").trim();
  };
  const sections = [
    { h: `${myName}의 은밀한 끌림과 텐션`, b: `${shortSex(me, mp)} 배우자궁(${mf.dB}·${mf.dbEl})은 ${DB_PREF[mf.dbEl] || ""} 주도 ${myLead} : 반응 ${100 - myLead}.` },
    { h: `${otherName} 님의 은밀한 끌림과 텐션`, b: `${shortSex(other, op)} 배우자궁(${of.dB}·${of.dbEl})은 ${DB_PREF[of.dbEl] || ""} 주도 ${otLead} : 반응 ${100 - otLead}.` }
  ];
  const steps = buildSeduceSteps(op);
  if (steps.length) {
    sections.push({
      h: `${otherName} 님을 유혹하는 법 — 취향으로 읽는 5단계`,
      b: `<ul class="nob-ul nob-seduce">${steps.map(x => `<li><b>${escHtml(x.k)}</b> — ${escHtml(x.t)}</li>`).join("")}</ul>`,
      html: true
    });
  }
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
  /* 일간 × 일간 */
  const elPairText = EL_PAIR_SEX[`${mf.dayEl}|${of.dayEl}`];
  if (elPairText) points.push(`<b>일간 ${mf.dS}(${mf.dayEl}) × ${of.dS}(${of.dayEl})</b> — ${elPairText}`);
  /* 십성 × 십성 · 손길의 결 */
  if (mp && op) {
    const tgKey = sexPairKey(mp.godGroup, op.godGroup, SEX_TG_ORDER);
    if (TG_PAIR_SEX[tgKey]) points.push(`<b>주된 십성 ${mp.godGroup} × ${op.godGroup}</b> — ${TG_PAIR_SEX[tgKey]}`);
    const touchKey = sexPairKey(mp.touch, op.touch, ["bold", "detail", "mixed"]);
    if (TOUCH_PAIR_SEX[touchKey]) points.push(`<b>손길의 결 ${TOUCH_LABEL[mp.touch]} × ${TOUCH_LABEL[op.touch]}</b> — ${TOUCH_PAIR_SEX[touchKey]}`);
  }
  /* 주도 성향 — 수치는 그대로 두고 구도를 설명한다 */
  let leadDyn = "";
  if (myLead >= 60 && otLead >= 60) leadDyn = "둘 다 주도형 — 번갈아 주도권을 쥐는 승부형이에요. 서로 지지 않고 밀어붙이다 한쪽이 잠깐 물러서는 순간이 오히려 더 뜨거워요.";
  else if (myLead <= 40 && otLead <= 40) leadDyn = "둘 다 수용형 — 서로 눈치를 보다가 한쪽이 용기를 내 이끌면 그때부터 깊어져요. 누가 먼저 분위기를 꺼내는지가 열쇠예요.";
  else if (myLead >= 60 && otLead <= 40) leadDyn = `${myName}${myGa} 쥐는 쪽, ${otherName}${otGa} 끌려가는 쪽 — 역할이 선명해 조화롭고, 합의된 신호만 지키면 서로의 몫이 분명한 조합이에요.`;
  else if (otLead >= 60 && myLead <= 40) leadDyn = `${otherName}${otGa} 쥐는 쪽, ${myName}${myGa} 끌려가는 쪽 — 역할이 선명해 조화롭고, 합의된 신호만 지키면 서로의 몫이 분명한 조합이에요.`;
  else if (myLead >= 60) leadDyn = `${myName}${myGa} 한 걸음 앞에서 리드하고 ${otherName}${otGa} 호흡을 맞추는 구도 — ${otherName}${otNeun} 끌려가면서도 은근한 만족을 느껴요.`;
  else if (otLead >= 60) leadDyn = `${otherName}${otGa} 한 걸음 앞에서 리드하고 ${myName}${myGa} 호흡을 맞추는 구도 — ${myName}${myNeun} 맡기는 쪽에서 설렘을 느껴요.`;
  else leadDyn = "주도권을 번갈아 쥐는 교대형 — 누가 쥘 때와 맡길 때의 온도 차이가 있어 지루할 틈이 없어요.";
  points.push(`<b>주도 성향</b> — ${myName} ${myLead} : ${100 - myLead} · ${otherName} ${otLead} : ${100 - otLead}. ${leadDyn}`);
  if (mf.foodEl === of.gwanEl && mf.foodEl && mf.foodCount >= 1 && of.gwanCount >= 1) points.push(`${myName}의 식상(${mf.foodEl})이 ${otherName}의 관성(${of.gwanEl})을 자극해요 — 표현이 상대의 규율을 부드럽게 풀어 주는 조합이에요.`);
  else if (of.foodEl === mf.gwanEl && of.foodEl && of.foodCount >= 1 && mf.gwanCount >= 1) points.push(`${otherName}의 식상(${of.foodEl})이 ${myName}의 관성(${mf.gwanEl})을 자극해요 — 상대의 표현이 내 절제를 녹여 주는 조합이에요.`);
  if (mp && op) points.push(`<b>체력과 밤의 강도</b> — ${staminaPairLine(mp, op)}`);
  sections.push({ h: "맞물리는 친밀 궁합 포인트", b: `<ul class="nob-ul">${points.map(p => `<li>${p}</li>`).join("")}</ul>`, html: true });
  const tips = [
    `분위기 — ${EL_SKIN[mf.dayEl] || ""} ${EL_SKIN[of.dayEl] || ""}`,
    "조율 — 서로의 '멈춤' 신호를 정해 두면 리듬이 깨지지 않아요. 한 단계씩, 확인하며.",
    "합의 — 어떤 역할극과 핸들링도 서로의 한계를 미리 말로 확인한 합의 위에서 움직일 때 가장 짜릿해요.",
    "오늘의 온도 — 컨디션이나 기분이 다를 때는 시작 전에 한마디로 맞춰 보세요."
  ];
  sections.push({ h: "분위기 · 리듬 · 조율 팁", b: `<ul class="nob-ul">${tips.map(p => `<li>${escHtml(p)}</li>`).join("")}</ul>`, html: true });
  return { headline: `${myName} · ${otherName} — 은밀한 끌림과 친밀 궁합 심층`, sections };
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

  // 점수 — ① 격국 ② 귀격 구조 ③ 귀인 ④ 오행 조화 ⑤ 신살 (등급·희소성은 이 점수의 실측 분포 위치)
  let A = GYEOKGUK_BASE[gk.name] != null ? GYEOKGUK_BASE[gk.name] : 18;
  if (scope === "summary") A += 2;
  else { if (gk.exposed) A += 5; A += (gk.seongpae && gk.seongpae.ok) ? 3 : 1; }
  A = Math.max(0, Math.min(30, Math.round(A)));

  const mw = (harmony && harmony.mw) || { harmony: false, strong: false };
  const mok = (harmony && harmony.mok) || { harmony: false, strong: false };
  const structures = scope === "full" && palja
    ? detectStructures({ palja, counts, gk, dayEl, mw, mok })
    : detectStructuresSummary({ counts, gk, dayEl, mw, mok });
  const S = Math.max(0, Math.min(24, Math.round(structures.reduce((t, s) => t + (s.pts || 0), 0))));

  let B = 0;
  (guiin || []).forEach(g => {
    const info = GUIIN_INFO[g.name]; if (!info) return;
    B += info.score;
    if (g.positions && g.positions.length >= 2) B += 2;
  });
  if (scope === "summary") B += 2;
  B = Math.max(0, Math.min(22, Math.round(B)));

  let C = 10;
  const maxCount = Math.max(...ELEMENTS.map(e => counts[e] || 0));
  const zeroCount = ELEMENTS.filter(e => (counts[e] || 0) === 0).length;
  if (zeroCount === 0) C += 3;
  else if (zeroCount === 1) C += 1;
  // 오행이 비어 있는 것은 결함 감점이 아니라 뚜렷한 개성의 결로 본다(현대 해석 기준).
  let chainPairs = 0;
  ELEMENTS.forEach(e => { const nx = GEN_NEXT[e]; if ((counts[e] || 0) >= 1 && (counts[nx] || 0) >= 1) chainPairs++; });
  C += Math.min(4, chainPairs);
  if (maxCount >= 5) C -= chainPairs >= 2 ? 0 : 1; // 한 오행으로 깊은 만큼 과열의 부담만 작게 반영
  if (scope === "full" && palja && features.johuEl) {
    C += (counts[features.johuEl] || 0) >= 1 ? 2 : 0;
  }
  if (nap && nap.day) {
    const nEl = nap.day.el;
    if (nEl === dayEl) C += 3;
    else if (GEN_NEXT[dayEl] === nEl || GEN_NEXT[nEl] === dayEl) C += 2;
    if ((counts[nEl] || 0) >= 2) C += 1;
  }
  C = Math.max(0, Math.min(26, Math.round(C)));

  let D = 5;
  (twelve || []).forEach(t => { const info = SINSAL12_INFO[t.name]; if (info) D += info.score; });
  (special || []).forEach(s => { const info = SPECIAL_SINSAL_INFO[s.name]; if (info) D += info.score; });
  const dohwaSp = (special || []).find(s => s.name === "도화살");
  if (dohwaSp && dohwaSp.positions) D += Math.min(2, Math.max(0, dohwaSp.positions.length - 1));
  if (scope === "summary") D += 4;
  D = Math.max(0, Math.min(22, Math.round(D)));

  // 조합 희소성 — 일주 × 주된 십성 무리가 1,000명 중 얼마나 드문 조합인지 (점수에 가산하지 않고 별도 표시)
  const dom = scope === "full" && palja ? dominantTenGodGroup(palja) : null;
  const combo = dom ? comboRarity(palja, dom) : null;

  const score = Math.max(10, Math.min(100, Math.round(A + S + B + C + D)));
  const gr = rankForScore(score, scope);
  const guiinNames = guiin.map(g => g.name);
  const al = pickAlias({ counts, dayEl, gk, guiinNames, features, harmony: { mw, mok } });
  const advices = buildAdvices({ gk, guiin, twelve, special, features, counts, scope });
  const free = buildFree({ gk, nap, guiin, twelve, special, features, counts, advices, structures });
  const classic = buildClassic({ gk, nap, guiin, twelve, special, features, counts, dayEl, palja, structures });
  const secret = buildSecretSingle(features, { palja, counts, twelve, special });
  const wealth = buildWealth({ palja, counts, dayEl, gk, features, twelve, special, scope });

  return {
    v: 2, scope,
    grade: gr.grade, gradeKey: gr.gradeKey, score, topPct: gr.topPct, per1000: gr.per1000,
    combo, structures,
    alias: al.alias, aliasSub: al.aliasSub,
    gk, nap, guiin, twelve, special, features, harmony: { mw, mok },
    coreKeys, coreRoles, coreCount: coreKeys.length,
    counts, dayEl, dayStem: features.dS, dB: features.dB, dbEl: features.dbEl,
    singang: !!(gk.seongpae && gk.seongpae.singang),
    free, classic, secret, wealth,
    breakdown: { gyeokguk: A, structure: S, guiin: B, harmony: C, sinsal: D }
  };
}

/* ------------------------------------------------------------
 * 10) 공개 함수 — 원국(전체) / 요약(근사)
 * ------------------------------------------------------------ */
export function evaluateNobleSaju(palja, opts = {}) {
  /* 시주(時柱)가 비어 있는 '시간 모름' 원국(여섯 글자)도 계산한다 — 있는 글자만으로 오행·십성·신살을 읽는다 */
  if (!palja || !palja.dS || !palja.dB || !palja.mS || !palja.mB || !palja.yS || !palja.yB) return null;
  const { counts, stemCounts, branchCounts } = countPalja(palja);
  const dayEl = ELEMENTS_KR[palja.dS];
  const branches = PILLAR_META.map(p => palja[p.b]);
  const dohwaList = branches.filter(b => DOHWA_BRANCHES.includes(b));
  const fromYear = DOHWA_BY_SAMHAP[palja.yB] || "";
  const fromDay = DOHWA_BY_SAMHAP[palja.dB] || "";
  const dohwaHit = !!((fromYear && [palja.mB, palja.dB, palja.hB].includes(fromYear)) || (fromDay && [palja.yB, palja.mB, palja.hB].includes(fromDay)));
  const hongTarget = HONGYEOM_BY_STEM[palja.dS] || "";
  const hongyeomCount = hongTarget ? branches.filter(b => b === hongTarget).length : 0;
  const ws = strengthYongsinOf(palja);
  const features = buildFeatures({
    scope: "full", counts, dayEl, dS: palja.dS, dB: palja.dB, dbEl: ELEMENTS_KR[palja.dB] || "",
    branches, monthEl: ELEMENTS_KR[palja.mB] || "",
    dohwaBranches: [...new Set(dohwaList)], dohwaCount: dohwaList.length, dohwaHit, hongTarget, hongyeomCount,
    singang: ws ? ws.st.label === "신강" : null,
    strengthLabel: ws ? ws.st.label : "", strengthRatioPct: ws ? ws.st.ratioPct : 0,
    yongEl: ws && ws.ys ? ws.ys.eokbu.element : undefined,
    yongRel: ws && ws.ys ? ws.ys.eokbu.relation : "",
    johuEl: ws && ws.ys ? ws.ys.johu.element : "", johuChar: ws && ws.ys ? (ws.ys.johu.char || "") : "",
    tonggwanEl: ws && ws.ys && ws.ys.tonggwan ? ws.ys.tonggwan.element : "",
    heeEl: ws && ws.ys ? ws.ys.hee.element : "", giEl: ws && ws.ys ? ws.ys.gi.element : ""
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
  const wsy = summaryStrengthYongsin(counts, dS);
  const singang = wsy ? wsy.st.label === "신강" : false;
  Object.assign(features, {
    singang, strengthLabel: wsy ? wsy.st.label : "", strengthRatioPct: wsy ? wsy.st.ratioPct : 0,
    yongEl: wsy && wsy.ys ? wsy.ys.eokbu.element : features.weakestEl,
    yongRel: wsy && wsy.ys ? wsy.ys.eokbu.relation : "",
    heeEl: wsy && wsy.ys ? wsy.ys.hee.element : "", giEl: wsy && wsy.ys ? wsy.ys.gi.element : ""
  });
  gk.dayEl = dayEl;
  gk.seongpae = { singang, ok: true, label: "요약 기준", text: "공개된 요약(일간·일지·오행 분포)만으로 읽은 근사치예요 — 원국 전체가 공개되면 격국 성패를 더 정확히 볼 수 있어요." };
  const dayPillar = dS + dB;
  const dayNap = naeumOf(dayPillar) || { pillar: dayPillar, name: "—", han: "", el: dayEl, desc: "납음 정보 없음" };
  const nap = { day: dayNap, year: null, relText: "", elText: naeumElRelation(dayEl, dayNap.el) };
  const guiin = detectGuiinSummary(dS, branches);
  const twelve = [];
  const special = [];
  // 공개 요약에는 년지·월지가 없어 삼합 도화살을 단정할 수 없다 — 왕지는 '도화지(가도화)'로만 표기
  if (dohwaBranches.length) special.push({ name: "도화지(가도화)", desc: SPECIAL_SINSAL_INFO["도화지(가도화)"].desc, positions: [{ key: dB, name: "일주", short: "일" }] });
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
  return `<span class="nob-sum-tok"><b class="nob-sum-grade">${escHtml(n.grade)}</b><span class="nob-sum-sep">·</span></span><span class="nob-sum-tok">상위 <b class="nob-sum-pct">${n.topPct}%</b><span class="nob-sum-sep">·</span></span><span class="nob-sum-tok nob-sum-alias">“${escHtml(n.alias)}”</span>`;
}

function maskHtml() {
  return `<div class="nob-mask" aria-hidden="true"><span>██████ ████ ██████ ███ ████</span><span>████ ███████ ████ ██ ███████</span><span>███████ ███ ████ █████</span></div>`;
}
function unlockBtnHtml(section, key, adultLocked) {
  if (adultLocked) {
    return `<button type="button" class="nob-unlock-btn nob-adult-btn" data-adult-unlock="${escHtml(section)}" data-adult-key="${escHtml(key || "")}">` +
      `<span class="nob-unlock-main">🔓 Google 무료 로그인으로 비밀 해석 바로 열기</span>` +
      `<span class="nob-unlock-sub">은밀한 끌림과 친밀 궁합 심층 — 로그인하면 바로 열려요 (+ 무료 인연 매칭)</span></button>` +
      `<p class="nob-adult-trust">🔒 비밀번호 입력·저장 없음 · Google 공식 인증만 사용</p>`;
  }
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

/* ------------------------------------------------------------
 * 11-B) 비밀 해석(은밀한 끌림·친밀 궁합) 로그인 게이트
 *  - SAJU_MONETIZATION.sections.secret 이 'free' 여도, 비로그인 상태에서는 비밀 해석 본문을 잠근다.
 *  - 잠금 카드·버튼을 누르면 곧바로 Google 로그인(account.js signInWithGoogle)이 열리고,
 *    로그인 성공(팝업·리다이렉트 복귀 포함) 후 방금 누른 아코디언을 자동으로 펼쳐 보여 준다.
 *  - 이미 로그인된 사용자에게는 이전과 똑같이 바로 열린다.
 *  - 로그인 상태 확인 함수는 페이지(app.js · pair.js · matching.js)가 setAdultGate 로 알려 준다.
 *  - setAdultGate 가 등록되지 않은 페이지에서는 안전하게 잠금(fail-closed)으로 처리한다.
 * ------------------------------------------------------------ */
let adultLoginCheck = null;   // () => boolean — 로그인돼 있으면 true
let adultLoginFn = null;      // async () => user|null — Google 로그인 실행(페이지의 account.js 호출)
const ADULT_PENDING_KEY = "sajuAdultGatePending";
const ADULT_PENDING_TTL_MS = 20 * 60 * 1000;

export function setAdultGate(opts = {}) {
  if (typeof opts.isLoggedIn === "function") adultLoginCheck = opts.isLoggedIn;
  if (typeof opts.login === "function") adultLoginFn = opts.login;
}
/* 이 섹션이 비밀 해석 로그인 게이트에 걸려 있는지
 *  - fail-closed: 게이트(setAdultGate)를 등록하지 않은 페이지에서는 잠금으로 처리한다.
 *  - 확인 함수가 예외를 내도 잠금 유지. 비밀 해석 섹션('secret')이 아니면 항상 false. */
export function isAdultGateLocked(section) {
  if (section !== "secret") return false;
  if (!adultLoginCheck) return true;
  try { return !adultLoginCheck(); } catch (_) { return true; }
}
function adultPendingPeek() {
  try {
    const raw = sessionStorage.getItem(ADULT_PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !p.section) return null;
    if (Date.now() - (Number(p.at) || 0) > ADULT_PENDING_TTL_MS) return null;
    return p;
  } catch (_) { return null; }
}
function adultPendingSet(section) {
  try { sessionStorage.setItem(ADULT_PENDING_KEY, JSON.stringify({ section: section || "secret", at: Date.now() })); } catch (_) { /* ignore */ }
}
function adultPendingTake() {
  const p = adultPendingPeek();
  try { sessionStorage.removeItem(ADULT_PENDING_KEY); } catch (_) { /* ignore */ }
  return p;
}

/* 비밀 해석 잠금 버튼(아코디언 카드) 클릭 — 설명만 띄우지 않고 곧바로 Google 로그인으로 이어 간다 */
async function adultUnlockClick(btn, section) {
  const sec = section || "secret";
  if (btn && btn.dataset) {
    if (btn.dataset.busy === "1") return;
    btn.dataset.busy = "1";
    btn.classList.add("is-loading");
  }
  adultPendingSet(sec);
  try {
    const user = adultLoginFn ? await adultLoginFn(sec) : null;
    if (user) {
      const pend = adultPendingTake();
      refreshNobleBlocks(pend ? pend.section : sec);
      showNobleToast("🔓 Google 로그인 완료 — 비밀 해석을 열었어요.");
    } else {
      // 팝업이 닫혔거나 같은 탭 리다이렉트로 이동 중 — 리다이렉트면 복귀 후 자동으로 열린다
      try { if (!sessionStorage.getItem("sajuGoogleRedirectPending")) adultPendingTake(); } catch (_) { /* ignore */ }
    }
  } catch (e) {
    adultPendingTake();
    showNobleToast(googleAuthErrorMessage ? googleAuthErrorMessage(e) : "Google 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.");
  } finally {
    if (btn && btn.dataset) { btn.dataset.busy = ""; btn.classList.remove("is-loading"); }
  }
}

/* ------------------------------------------------------------
 * 후킹 한마디(쌍따옴표) — hook_library 에서 사주 구조에 맞는 문구를 결정적으로 고른다
 * ------------------------------------------------------------ */
function _nobSeed(n, extra) {
  return `${(n && n.dayStem) || ""}${(n && n.dB) || ""}|${(n && n.score) || ""}|${extra || ""}`;
}
function nobleFreeQuote(n) {
  const arr = (NOBLE_GRADE_HOOKS && (NOBLE_GRADE_HOOKS[n.gradeKey] || NOBLE_GRADE_HOOKS.B)) || [];
  return pickHook(arr, _nobSeed(n, "free"));
}
function classicQuoteFor(n, heading, idx) {
  return pickHook((CLASSIC_HOOKS && CLASSIC_HOOKS[heading]) || [], _nobSeed(n, `classic|${idx}|${heading}`));
}
function secretQuoteFor(n, idx) {
  const arr = (SECRET_HOOKS && (SECRET_HOOKS[idx] || SECRET_HOOKS[0])) || [];
  return pickHook(arr, _nobSeed(n, `secret|${idx}`));
}
function wealthQuoteFor(n, idx) {
  const arr = (WEALTH_HOOKS && (WEALTH_HOOKS[idx] || WEALTH_HOOKS[0])) || [];
  return pickHook(arr, _nobSeed(n, `wealth|${idx}`));
}
function nobleShareMeta(id, n, ctx, prefix) {
  if (!n) return null;
  if (id === "noble") {
    return {
      title: `사주 귀격 등급 ${n.grade || ""}`.trim(), headline: nobleFreeQuote(n),
      metrics: `귀격 ${n.grade || "-"} · 상위 ${n.topPct || "-"}% · ${n.score || "-"}점 · “${n.alias || ""}”`,
      file: "saju-match-noble.png"
    };
  }
  if (id === "classic") {
    const head = classicQuoteFor(n, (n.classic && n.classic[0] && n.classic[0].h) || "", 0);
    const guiinTxt = (n.guiin || []).slice(0, 2).map(g => g.name).join("·") || "귀인 없음";
    return {
      title: "고전 세부 해석", headline: head,
      metrics: `격국 ${n.gk ? n.gk.name : "-"} · 납음 ${n.nap && n.nap.day ? n.nap.day.name : "-"} · 귀인 ${guiinTxt}`,
      file: "saju-match-classic.png"
    };
  }
  if (id === "secret") {
    const head = secretQuoteFor(n, 0);
    return {
      title: "비밀 해석", headline: head,
      metrics: `도화 ${(n.features && n.features.dohwaCount) || 0} · 홍염 ${(n.features && n.features.hongyeomCount) || 0} · 일지 ${n.dB || "-"}`,
      file: "saju-match-secret.png"
    };
  }
  if (id === "wealth" && n.wealth) {
    const w = n.wealth;
    const head = wealthQuoteFor(n, 0);
    return {
      title: "재물 성향·자산 유형 참고", headline: head,
      metrics: `${w.typeKey} · 재물 성향 ${w.score}점(${w.grade}) · 창고 ${w.storeCount}개 · 참고 유형 ${(w.topAssets && w.topAssets[0] && w.topAssets[0].name) || "-"}`,
      file: "saju-match-wealth.png"
    };
  }
  return null;
}

/* 오행 정통 색 타일 클래스 (목=초록 · 화=빨강 · 토=황토 · 금=흰색 · 수=검정) */
const NOBLE_EL_CLASS = { "목": "el-wood", "화": "el-fire", "토": "el-earth", "금": "el-metal", "수": "el-water" };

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
            <span class="nob-ch${sOn} ${NOBLE_EL_CLASS[ELEMENTS_KR[palja[p.s]]] || ""}">${palja[p.s]}</span>
            <span class="nob-ch${bOn} ${NOBLE_EL_CLASS[ELEMENTS_KR[palja[p.b]]] || ""}">${palja[p.b]}</span>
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
  const freeQuote = nobleFreeQuote(n);
  return `<div class="nob-free-body">
    ${freeQuote ? `<p class="nob-quote">“${escHtml(freeQuote)}”</p>` : ""}
    <div class="nob-grade-row">
      <div class="nob-grade-box">
        <span class="nob-grade">${escHtml(n.grade)}</span>
        <small>귀격 등급 · ${n.score}점</small>
      </div>
      <div class="nob-grade-meta">
        <div class="nob-top">상위 <b>${n.topPct}%</b> 희소성${n.per1000 ? `<span class="nob-top-per"> · 천 명 중 ${n.per1000}명</span>` : ""}</div>
        <div class="nob-alias">“${escHtml(n.alias)}”</div>
        <div class="nob-alias-sub">${escHtml(n.aliasSub || "")}</div>
        ${n.combo ? `<div class="nob-combo">같은 조합(일주 × 주된 십성 무리) <b>천 명 중 ${n.combo.per1000}명</b> · ${escHtml(n.combo.pillar)} 일주 × ${escHtml(n.combo.group)}</div>` : ""}
      </div>
    </div>
    ${tagHtml ? `<div class="nob-tags">${tagHtml}</div>` : ""}
    ${chart}
    ${coreLine}
    ${plainHtml ? `<ul class="nob-plain">${plainHtml}</ul>` : ""}
    ${advHtml ? `<div class="nob-advice"><h4>현실 조언 3</h4><ol>${advHtml}</ol></div>` : ""}
    <p class="nob-note">${isSummary
      ? "공개된 사주 요약(일간·일지·오행 분포)으로 계산한 근사치예요. 원국 전체가 공개되면 더 정확해져요."
      : "전통 명리의 격국·귀격 구조·납음·귀인·12신살을 사이트 규칙으로 계산한 참고용 콘텐츠예요. 희소성(%)은 무작위 생년월일시 표본의 점수 분포와 대조해 매긴 위치이고, 같은 사주라도 해석에 따라 달라질 수 있어요."}</p>
  </div>`;
}

function classicDetailHtml(n) {
  return (n.classic || []).map((s, idx) => `<div class="nob-sec"><h4>${escHtml(s.h)}</h4><p class="nob-quote small">“${escHtml(classicQuoteFor(n, s.h, idx))}”</p><div class="nob-sec-body">${s.b}</div></div>`).join("")
    + `<p class="nob-note">격국·용신·납음·귀인·신살·합충형파해를 전통 명리 규칙으로 풀어낸 참고용 콘텐츠예요.</p>`;
}

/* ④ 재물 성향·자산 유형 참고 — 헤더 요약 + 4개 하위 카드 본문 */
function wealthSummaryHtml(n, locked) {
  if (locked) return `<span class="nob-sum-muted">재물 성향 · 자산 유형 참고</span>`;
  const w = n && n.wealth;
  if (!w) return `<span class="nob-sum-muted">재물 성향 · 자산 유형 참고</span>`;
  return `<span class="nob-sum-tok"><b class="nob-w-sum-type">${escHtml(w.typeKey)}</b><span class="nob-sum-sep">·</span></span><span class="nob-sum-tok">창고 ${w.storeCount}개<span class="nob-sum-sep">·</span></span><span class="nob-sum-tok nob-w-sum-assets">${escHtml((w.topKw || []).join("·"))}</span>`;
}
function wealthTodayHtml(t) {
  const line = WEALTH_ILJIN[t.tenGod] || "오늘은 정해 둔 원칙만 지켜도 충분한 날이에요.";
  return `<div class="nob-w-today"><span class="nob-w-today-k">📅 오늘의 일진 재물 성향 한 줄</span><p><b>${escHtml(String(t.stem || "") + String(t.branch || ""))}일 · [${escHtml(t.tenGod || "")}]</b> ${escHtml(line)}</p></div>`;
}
function wealthBodyHtml(n, ctx) {
  const w = n && n.wealth;
  if (!w) return "";
  let html = `<div class="nob-wealth-body">`;
  if (ctx && ctx.today && ctx.today.tenGod) html += wealthTodayHtml(ctx.today);
  html += (w.sections || []).map((s, idx) => `<div class="nob-w-card"><h4>${escHtml(s.h)}</h4><p class="nob-quote small">“${escHtml(wealthQuoteFor(n, idx))}”</p><div class="nob-sec-body">${s.b}</div></div>`).join("");
  html += `<p class="nob-note">전통 명리의 십성·오행·용신·재고(辰戌丑未)를 사이트 규칙으로 풀어낸 참고 정보이며, 실제 투자 판단이나 금융 상품 가입의 근거가 될 수 없어요. 특정 상품의 매수·매도를 권하지 않아요.</p></div>`;
  return html;
}
/* 비밀 해석 3축 게이지 — 주도성 · 반응·리액션 · 새로운 시도 (밝은 카드 톤, 375/360px 대응) */
function secretAxisRowHtml(k, a) {
  const meta = (SECRET_AXIS_META && SECRET_AXIS_META[k]) || null;
  if (!meta || !a || typeof a.score !== "number") return "";
  const band = a.band || axisBandOf(a.score);
  const label = meta.ends[band === "high" ? 2 : band === "low" ? 0 : 1] || "";
  const pct = Math.max(0, Math.min(100, Math.round(a.score)));
  return `<div class="nob-axis nob-axis-${k}">
    <div class="nob-axis-top">
      <span class="nob-axis-name">${escHtml(meta.name)}</span>
      <span class="nob-axis-label">${escHtml(label)}</span>
      <span class="nob-axis-score"><b>${pct}</b><small>/100</small></span>
    </div>
    <div class="nob-axis-track" role="img" aria-label="${escHtml(meta.name)} ${pct}점, ${escHtml(label)}">
      <span class="nob-axis-fill" style="width:${pct}%"></span>
      <span class="nob-axis-dot" style="left:${pct}%"></span>
    </div>
    <div class="nob-axis-ends" aria-hidden="true"><span>${escHtml(meta.ends[0])}</span><span>${escHtml(meta.ends[1])}</span><span>${escHtml(meta.ends[2])}</span></div>
    <p class="nob-axis-why">${escHtml(a.why || "")}</p>
  </div>`;
}
function secretAxesHtml(sec) {
  const axes = sec && sec.axes;
  if (!axes) return "";
  const rows = ["initiative", "reaction", "novelty"].map(k => secretAxisRowHtml(k, axes[k])).join("");
  if (!rows) return "";
  return `<div class="nob-axes" role="group" aria-label="밤의 성향 3축 게이지">
    <div class="nob-axes-head"><span class="nob-axes-title">🌙 밤의 성향 3축</span><span class="nob-axes-sub">사주 원국에서 읽은 점수</span></div>
    ${rows}
  </div>`;
}

function secretDetailHtml(n, ctx) {
  if (ctx.pair && ctx.pair.me) {
    const ps = buildPairSecret(ctx.pair.me, n, { myName: ctx.pair.myName, otherName: ctx.pair.otherName });
    const secs = ps.sections.map((s, idx) => `<div class="nob-sec"><h4>${escHtml(s.h)}</h4><p class="nob-quote small">“${escHtml(secretQuoteFor(n, idx))}”</p><div class="nob-sec-body">${s.html ? s.b : escHtml(s.b)}</div></div>`).join("");
    return `<p class="nob-secret-headline">${escHtml(ps.headline)}</p>${secs}<p class="nob-note">사주 오행·도화·홍염·일지와 두 사람의 일지 관계를 근거로 풀어낸 재미 해석이며, 실제 관계를 단정하지 않아요.</p>`;
  }
  const sec = n.secret || { sections: [] };
  const gauge = secretAxesHtml(sec);
  const secs = (sec.sections || []).map((s, idx) => `<div class="nob-sec"><h4>${escHtml(s.h)}</h4><p class="nob-quote small">“${escHtml(secretQuoteFor(n, idx))}”</p><div class="nob-sec-body">${s.html ? s.b : escHtml(s.b)}</div></div>`).join("");
  return `<p class="nob-secret-headline">${escHtml(sec.headline || "")}</p>${gauge}${secs}<p class="nob-note">사주 오행·십성·도화·홍염·일지를 근거로 풀어낸 재미 해석이며, 실제 관계를 단정하지 않아요.</p>`;
}

function classicTeaserText(n) {
  const base = "격국 성패 · 용신 작동 원리 · 납음오행 심화 · 귀인·12신살 발현 시기 · 원국 합충형파해 — 고전 명리로 읽는 5개 장.";
  const hook = n.gk ? ` 첫 장 '격국 성패' 미리보기 — “${n.gk.name}, ${n.gk.exposed ? "천간에 또렷이 투간한" : "은근히 원국 안에 머문"} ${n.gk.seongpae ? n.gk.seongpae.label : ""} 구조…”` : "";
  return base + hook;
}
function secretTeaserText(n, ctx) {
  const isPair = !!(ctx.pair && ctx.pair.me);
  const base = (n.secret && n.secret.teaser) || "타고난 은밀한 끌림과 텐션·둘만의 시간의 습관과 반응·굵은 손길과 세밀한 손길·체력과 밤의 분위기·둘만의 시간의 반응과 무드까지 — 은밀한 9개 장.";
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
      kicker: isPair ? "상대 비밀 해석" : "비밀 해석",
      summary: "은밀한 끌림·취향·친밀 궁합",
      bodyHtml: (c) => secretDetailHtml(n, c),
      teaser: secretTeaserText(n, ctx),
      adultNote: "사주 오행·도화·홍염·일지를 근거로 한 재미 해석이며, 관계를 단정하지 않아요.",
      label: ctx.secretHeading || "비밀 해석 — 은밀한 끌림 · 연애 취향 · 친밀 궁합"
    });
  }
  if (ctx.showWealth && n && n.wealth) {
    specs.push({
      id: "wealth",
      section: "wealth",
      key: `${prefix}:wealth`,
      cardClass: "nob-card nob-acc-wealth",
      icon: "💰",
      kicker: "재물 성향 · 자산 유형 참고",
      summary: (locked) => wealthSummaryHtml(n, locked),
      bodyHtml: (c) => wealthBodyHtml(n, c),
      teaser: (n.wealth && n.wealth.teaser) || "재물 성향과 자산 유형 참고, 투자 성향, 주의 패턴·생활 습관 참고를 펼쳐서 확인해 보세요.",
      label: "💰 재물 성향 · 자산 유형 참고"
    });
  }
  return specs;
}

function buildAccordionHtml(spec, ctx, prefix, openMap, extraAttrs = "") {
  const id = spec.id || spec.section;
  const section = spec.section || id;
  const key = spec.key || `${prefix}:${id}`;
  const modeUnlocked = isSectionUnlocked(section, key);
  const adultLocked = modeUnlocked && isAdultGateLocked(section);
  const locked = !modeUnlocked || adultLocked;
  const open = !!openMap[id];
  let bodyHtml;
  if (locked) {
    if (adultLocked) {
      /* 비밀 해석 — 비로그인: 본문은 만들지 않고 잠금 안내 카드만 보여 준다 */
      bodyHtml = `<div class="nob-lock-body nob-adult-lock">
        <p class="nob-teaser">🔒 은밀한 끌림과 친밀 궁합 — Google 무료 로그인 후 바로 열람</p>
        ${maskHtml()}
        ${unlockBtnHtml(section, key, true)}
        <p class="nob-adult-note">${escHtml(spec.adultNote || "사주 오행·도화·홍염·일지를 근거로 한 재미 해석이며, 관계를 단정하지 않아요.")}</p>
      </div>`;
    } else {
      const teaser = typeof spec.teaser === "function" ? spec.teaser(ctx) : (spec.teaser || "잠긴 해석을 펼쳐서 확인해 보세요.");
      bodyHtml = `<div class="nob-lock-body">
        <p class="nob-teaser">${escHtml(teaser)}</p>
        ${maskHtml()}
        ${unlockBtnHtml(section, key)}
        ${spec.adultNote ? `<p class="nob-adult-note">${escHtml(spec.adultNote)}</p>` : ""}
      </div>`;
    }
  } else {
    bodyHtml = typeof spec.bodyHtml === "function" ? spec.bodyHtml(ctx, key) : (spec.bodyHtml || "");
  }
  const summaryHtml = typeof spec.summary === "function" ? spec.summary(locked, ctx) : (spec.summary || "");
  const kicker = typeof spec.kicker === "function" ? spec.kicker(ctx) : (spec.kicker || "");
  const icon = locked ? (spec.lockIcon || "🔒") : (spec.icon || "✨");
  const bodyId = nobUid(`nob-body-${id}`);
  const classes = ["nob-acc", `nob-acc-${id}`, spec.cardClass || "nob-card"];
  if (locked) classes.push("is-locked");
  if (adultLocked) classes.push("is-adult-locked");
  if (open) classes.push("is-open");

  /* 섹션 카드 하나만 캡처해 공유하는 버튼 — 쌍따옴표 헤드라인·점수 지표·사이트 주소가 카드 안에 함께 보인다 */
  let shareRowHtml = "";
  if (!locked) {
    const meta = nobleShareMeta(id, ctx.noble, ctx, prefix) || {
      title: kicker || spec.label || id, headline: "", metrics: "", file: `saju-match-${id}.png`
    };
    const shareUrl = ctx.shareUrl || "";
    const invite = id === "secret" ? "너의 밤 이야기는?" : "너는 몇 점?";
    const shareHead = meta.headline || spec.label || kicker;
    const shareText = `“${shareHead}” ${meta.title}${meta.metrics ? ` — ${meta.metrics}` : ""} · ${invite}`;
    shareRowHtml = `<p class="nob-share-brand">saju-match.com · 사주매치</p>` +
      `<div class="nob-share-row" data-html2canvas-ignore="true"><button type="button" class="sec-share-btn" data-share-btn` +
      ` data-share-title="${escHtml(meta.title)}" data-share-text="${escHtml(shareText)}" data-share-url="${escHtml(shareUrl)}"` +
      ` data-share-file="${escHtml(meta.file)}" data-share-bg="#fffdf9" data-share-cache="nob-${escHtml(prefix)}-${escHtml(id)}"><span class="sec-share-main">📤 이 섹션만 공유</span> <span class="sec-share-sub">“${escHtml(invite)}”</span></button></div>`;
  }
  return `<section class="${classes.join(" ")}" data-noble-acc="${escHtml(id)}" data-noble-card="${escHtml(id)}" data-share-scope="1" aria-label="${escHtml(spec.label || kicker)}"${extraAttrs}>
    <button type="button" class="nob-acc-head" data-noble-toggle="${escHtml(id)}" aria-expanded="${open ? "true" : "false"}" aria-controls="${bodyId}">
      <span class="nob-acc-icon" aria-hidden="true">${icon}</span>
      <span class="nob-acc-text">
        <span class="nob-acc-kicker">${escHtml(kicker)}${locked ? ` <span class="nob-acc-lockmark">잠금</span>` : ""}</span>
        <span class="nob-acc-summary">${summaryHtml}</span>
      </span>
      <span class="nob-acc-action"><span class="nob-acc-btn-txt" data-noble-toggle-label>${open ? "접기" : "펼쳐보기"}</span><span class="nob-acc-chev" aria-hidden="true">▾</span></span>
    </button>
    <div class="nob-acc-body" id="${bodyId}" aria-hidden="${open ? "false" : "true"}">
      <div class="nob-acc-clip"><div class="nob-acc-pad">${bodyHtml}${shareRowHtml}</div></div>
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
  if (section === "secret") return { ...base, heading: "비밀 해석을 준비하고 있어요", desc: "잠시만 기다리면 은밀한 끌림·친밀 궁합 심층 해석이 열려요." };
  if (section === "noble") return { ...base, heading: "사주 귀격 등급을 준비하고 있어요", desc: "잠시만 기다리면 귀격 등급과 원국 별칭이 열려요." };
  if (section === "wealth") return { ...base, heading: "재물 성향 참고를 준비하고 있어요", desc: "잠시만 기다리면 재물 성향과 자산 유형 참고가 열려요." };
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
      /* 비밀 해석 잠금 카드 — 펼침과 동시에 곧바로 Google 로그인으로 이어 간다 */
      if (willOpen && kind === "secret" && acc.classList.contains("is-adult-locked")) {
        adultUnlockClick(toggle, "secret");
      }
      return;
    }
    const adultBtn = e.target && e.target.closest ? e.target.closest("[data-adult-unlock]") : null;
    if (adultBtn) {
      adultUnlockClick(adultBtn, adultBtn.getAttribute("data-adult-unlock") || "secret");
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
  blockRegistryList.add(container);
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
  /* 비밀 해석을 누르다 Google 로그인을 마쳤다면(팝업·리다이렉트 복귀 무관) 자동으로 펼쳐 보여 준다 */
  if (!opts._fromAdultPending && !isAdultGateLocked("secret")) {
    const pend = adultPendingPeek();
    if (pend && container.querySelector('[data-noble-card="secret"]')) {
      adultPendingTake();
      if (ctx._open.secret !== true) {
        ctx._open.secret = true;
        return renderNobleBlock(container, ctx, { justUnlocked: "secret", _fromAdultPending: true });
      }
    }
  }
}

/* 로그인 상태가 바뀌었을 때(로그인 성공·로그아웃) 모든 렌더링 블록을 다시 그린다.
 *  openId 를 주면 그 아코디언을 펼친 상태로 다시 그린다(비밀 해석이면 팝 효과 + 그 자리로 스크롤). */
const blockRegistryList = new Set();
export function refreshNobleBlocks(openId) {
  for (const container of Array.from(blockRegistryList)) {
    if (!container.isConnected) { blockRegistryList.delete(container); continue; }
    const ctx = blockRegistry.get(container);
    if (!ctx) continue;
    if (openId) {
      if (!ctx._open || typeof ctx._open !== "object") ctx._open = {};
      ctx._open[openId] = true;
    }
    renderNobleBlock(container, ctx, openId ? { justUnlocked: openId } : {});
  }
}

/* 낮사밤사 카드의 '비밀 해석' 안내 링크·버튼에서 호출 — 지정한 아코디언(기본 secret)을 펼치고 그 자리로 스크롤한다.
 *  - 잠긴 비밀 해석(비로그인)은 펼쳐서 잠금 안내와 Google 로그인 버튼이 보이게만 한다(로그인 팝업은 직접 누를 때만).
 *  - 로그인 상태가 바뀌어 블록을 다시 그려도 펼친 상태가 유지되도록 ctx._open 도 함께 기록한다. */
export function openNobleSection(container, id = "secret", opts = {}) {
  if (!container) return false;
  const ctx = blockRegistry.get(container);
  if (ctx) {
    if (!ctx._open || typeof ctx._open !== "object") ctx._open = {};
    ctx._open[id] = true;
  }
  const card = container.querySelector(`[data-noble-card="${id}"]`);
  if (!card) return false;
  if (!card.classList.contains("is-open")) {
    card.classList.add("is-open");
    const toggle = card.querySelector(`[data-noble-toggle="${id}"]`);
    if (toggle) toggle.setAttribute("aria-expanded", "true");
    const body = card.querySelector(".nob-acc-body");
    if (body) body.setAttribute("aria-hidden", "false");
    const label = card.querySelector("[data-noble-toggle-label]");
    if (label) label.textContent = "접기";
  }
  card.classList.remove("nob-pop");
  void card.offsetWidth;
  card.classList.add("nob-pop");
  setTimeout(() => card.classList.remove("nob-pop"), 950);
  if (opts.scroll !== false) {
    /* 펼침 transition(grid-template-rows 0.3s)이 끝난 뒤 문서 높이로 다시 한 번 계산해 스크롤한다 —
     * 몸통이 펼쳐지는 중에 계산하면 페이지 끝에 걸려 중간까지만 내려가 멈춘다. */
    const doScroll = () => {
      try {
        const bar = document.getElementById("saju-quick-nav");
        const barBottom = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
        const top = card.getBoundingClientRect().top + (window.pageYOffset || 0) - barBottom - 10;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      } catch (_) {
        try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { /* ignore */ }
      }
    };
    doScroll();
    setTimeout(doScroll, 380);
  }
  return true;
}

