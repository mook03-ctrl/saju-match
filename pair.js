/* ============================================================
 * 사주매치 · 나와 상대방 궁합 보기 (#pair) — pair.js v2
 *  - 내 사주(홈 입력값 / sessionStorage / Google 저장 사주) + 상대방 사주(이름·성별·생년월일·태어난 시간)
 *  - 내 정보 입력창은 항상 열어 두고, 저장된 로그인 사주가 있으면 자동으로 채워 주며
 *    '기존 로그인 정보로 채우기' 버튼으로 언제든 저장된 사주로 되돌린다(바로 수정 가능).
 *  - 궁합 분석 결과는 Google 로그인 회원만 열람(비로그인은 구글 로그인 유도 게이트 → 로그인 후 자동으로 결과 열림)
 *  - 결과는 /matching/ 상대 상세와 같은 항목·같은 계산 엔진(compat-engine.js + saju-noble.js):
 *      ✨ 궁합·인상·호감 분위기 비교 / 👑 사주 귀격 등급 / 📜 고전 세부 해석 / 🌙 비밀 해석(은밀한 끌림·친밀 궁합 심층)
 *      📊 사주 궁합 리포트(천간·지지 합충·오행 보완) / 💡 관계 조언·대화 주제·주의 포인트
 *    각 항목은 초기 접힘 아코디언이며 SAJU_MONETIZATION.sections(matchingCompat/matchingReport/matchingAdvice)를 따른다.
 * ============================================================ */

import {
  getCurrentUser, onAccountChange, signInWithGoogle, googleAuthErrorMessage, saveSavedProfile, trackLoginCta
} from "./account.js?v=4";
import {
  buildSajuSummaryFromInputs, computeCompat, buildReport, calcAppearancePopularity,
  charmDetailInnerHtml, matchReportBodyHtml, matchAdviceBodyHtml, elementBarsHtml,
  elementLineHtml, esc, computeCompatTimeline
} from "./compat-engine.js?v=8";
import { evaluateNobleSaju, makeNobleSpecs, renderNobleBlock, refreshNobleBlocks } from "./saju-noble.js?v=22";
import { evaluateTendency, pairTendencyHtml, tendencyShareUrl } from "./saju-tendency.js?v=11";
import { prepareShareImage } from "./saju-share.js?v=1";
import { pickHook, PAIR_HOOKS } from "./saju-hook-data.js?v=5";
import { logSajuSearch } from "./saju-search-log.js?v=1";

/* 검색 히스토리 기록용 언어(홈 페이지는 sajuSiteLang 저장값으로 판단) */
function pairLogLang() {
  try { return localStorage.getItem("sajuSiteLang") === "ja" ? "ja" : "ko"; } catch (_) { return "ko"; }
}

const LAST_INPUT_KEY = "sajuMatchLastInput";
const DRAFT_KEY = "sajuMatchPairDraft";
const PENDING_KEY = "sajuMatchPairPending";
const GUEST_KEY = "sajuMatchPairGuest";

const GOOGLE_LOGO = `<svg class="pg-g-logo" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

let HOST = {
  showScreen: () => {},
  goHome: () => {},
  onMyProfileSaved: () => {},
  getSavedProfile: () => null
};
let pending = null;
let gateBusy = false;
let running = false;
let pairTimelineCtx = null;

/* ---------- 📅 관계 시간축 (두 사주 겹침) — 연도 선택 가능 ---------- */
function pairTimelineYears() {
  const cur = new Date().getFullYear();
  const out = [];
  for (let d = -6; d <= 2; d++) out.push(cur + d);
  return out;
}
function pairTimelineYearOptions(selected) {
  return pairTimelineYears().map(y => `<option value="${y}"${y === selected ? " selected" : ""}>${y}년</option>`).join("");
}
function pairTimelineBodyHtml(tl) {
  if (!tl || !Array.isArray(tl.months)) {
    return `<p class="pair-timeline-note">관계 흐름을 계산하지 못했어요.</p>`;
  }
  const rows = tl.months.map(m => `
    <li class="pair-timeline-row">
      <div class="pair-timeline-month"><b>${m.month}월</b><span>${esc(m.monthPillar)}</span></div>
      <div class="pair-timeline-detail">
        <span class="pair-timeline-badge is-${m.tone}">${esc(m.signal)}</span>
        <span class="pair-timeline-evidence">${esc(m.line)}</span>
      </div>
    </li>`).join("");
  return `<div class="pair-timeline-yearline">${tl.year}년 세운 <b>${esc(tl.yearPillar)}</b> · 두 사주를 겹쳐 본 월별 흐름</div>
    <ul class="pair-timeline-list">${rows}</ul>
    <p class="pair-timeline-note">${esc(tl.note || "")}</p>`;
}
function paintPairTimeline(year) {
  const body = $("pair-timeline-body");
  if (!body || !pairTimelineCtx) return;
  const tl = computeCompatTimeline(pairTimelineCtx.a, pairTimelineCtx.b, year, undefined, {
    nameA: pairTimelineCtx.nameA, nameB: pairTimelineCtx.nameB
  });
  body.innerHTML = pairTimelineBodyHtml(tl);
}

/* ---------- 작은 도우미 ---------- */
function $(id) { return document.getElementById(id); }
function daysInMonth(y, m) {
  if (!m) return 31;
  const mo = Number(m);
  if (mo === 2) {
    const yy = Number(y);
    const leap = yy && ((yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(mo) ? 30 : 31;
}
function isValidDob(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return false;
  const [y, m, d] = str.split("-").map(Number);
  if (y < 1900 || y > new Date().getFullYear()) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function dobText(dob) { return String(dob || "").replace(/-/g, "."); }
function genderKo(g) { return g === "female" ? "여성" : "남성"; }
function timeText(t, unknown) { return unknown ? "시간 모름" : String(t || ""); }

function initDobRow(yId, mId, dId, hiddenId) {
  const yEl = $(yId), mEl = $(mId), dEl = $(dId), hidden = $(hiddenId);
  if (!yEl || !mEl || !dEl || !hidden) return;
  const sync = () => {
    const y = yEl.value.replace(/[^0-9]/g, "").slice(0, 4);
    if (yEl.value !== y) yEl.value = y;
    const mo = mEl.value;
    const maxD = daysInMonth(y, mo);
    if (dEl.dataset.max !== String(maxD)) {
      const cur = dEl.value;
      let html = '<option value="">일</option>';
      for (let i = 1; i <= maxD; i++) html += `<option value="${i}">${i}일</option>`;
      dEl.innerHTML = html;
      dEl.dataset.max = String(maxD);
      dEl.value = (cur && Number(cur) <= maxD) ? cur : (cur ? String(maxD) : "");
    }
    const d = dEl.value;
    hidden.value = (/^\d{4}$/.test(y) && mo && d) ? `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}` : "";
  };
  yEl.addEventListener("input", sync);
  yEl.addEventListener("change", sync);
  mEl.addEventListener("change", sync);
  dEl.addEventListener("change", sync);
  sync();
  return sync;
}
function setDobRow(yId, mId, dId, hiddenId, dob) {
  const yEl = $(yId), mEl = $(mId), dEl = $(dId), hidden = $(hiddenId);
  if (!yEl || !mEl || !dEl || !hidden) return;
  const [y, m, d] = isValidDob(dob) ? dob.split("-") : ["", "", ""];
  yEl.value = y || "";
  yEl.dispatchEvent(new Event("input", { bubbles: true }));
  mEl.value = m ? String(Number(m)) : "";
  mEl.dispatchEvent(new Event("change", { bubbles: true }));
  dEl.value = d ? String(Number(d)) : "";
  dEl.dispatchEvent(new Event("change", { bubbles: true }));
  hidden.value = isValidDob(dob) ? dob : "";
}
function readDob(yId, mId, dId, hiddenId) { return ($(hiddenId)?.value || "").trim(); }
function setGenderRadio(name, value) {
  const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
}
function getGenderRadio(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : "";
}
function initTimeMask(id) {
  const el = $(id);
  if (!el) return;
  el.addEventListener("input", (e) => {
    let val = e.target.value.replace(/[^0-9]/g, "");
    if (val.length > 2) val = val.substring(0, 2) + ":" + val.substring(2, 4);
    e.target.value = val;
  });
}

/* ---------- 저장된 값 읽기 ---------- */
function readLastInput() {
  try {
    const raw = sessionStorage.getItem(LAST_INPUT_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !isValidDob(s.dob) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time || "")) return null;
    if (s.gender !== "male" && s.gender !== "female") return null;
    return { name: String(s.name || "").trim(), gender: s.gender, dob: s.dob, time: s.time };
  } catch (_) { return null; }
}
function readHomeForm() {
  const name = ($("user-name")?.value || "").trim();
  const gender = getGenderRadio("gender") || "";
  const dob = $("user-dob")?.value || "";
  const timeRaw = ($("user-time")?.value || "").replace(/[^0-9]/g, "");
  const time = /^\d{4}$/.test(timeRaw)
    ? timeRaw.substring(0, 2) + ":" + timeRaw.substring(2, 4) : "";
  const blank = !name && !isValidDob(dob) && !time;
  return { name, gender: blank ? "" : gender, dob: isValidDob(dob) ? dob : "", time };
}
function readDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d && typeof d === "object" ? d : null;
  } catch (_) { return null; }
}
function writeDraft(data) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch (_) { /* ignore */ }
}
function writeLastInput(me) {
  try { sessionStorage.setItem(LAST_INPUT_KEY, JSON.stringify(me)); } catch (_) { /* ignore */ }
}

/* ---------- '운명의 질문' 게시판에서 넘어온 사주 요약(게스트 상대) ----------
 *  - 글쓴이의 생년월일·출생시각은 공개하지 않고, 공개된 사주 요약(팔자·오행 분포)으로만 궁합을 계산한다.
 *  - { partner:{name,gender,sajuProfile}, me:{...}|null, auto:boolean, ts } */
function readGuest() {
  try {
    const raw = sessionStorage.getItem(GUEST_KEY);
    if (!raw) return null;
    const g = JSON.parse(raw);
    if (!g || !g.partner || !g.partner.sajuProfile) return null;
    const sp = g.partner.sajuProfile;
    if (!sp.summary || !sp.palja || !sp.palja.dS) return null;
    if (Date.now() - (g.ts || 0) > 24 * 3600 * 1000) { sessionStorage.removeItem(GUEST_KEY); return null; }
    return g;
  } catch (_) { return null; }
}
function clearGuest() { try { sessionStorage.removeItem(GUEST_KEY); } catch (_) { /* ignore */ } }
function activeGuestPartner() {
  const g = readGuest();
  if (g && g.partner && g.partner.sajuProfile) return g.partner;
  const d = readDraft();
  if (d && d.partner && d.partner.sajuProfile && d.partner.sajuProfile.summary) return d.partner;
  return null;
}
function setPartnerGuestUI(on) {
  const dg = $("pair-partner-dob-group");
  const tg = $("pair-partner-time-group");
  const gb = $("pair-partner-guest-box");
  if (dg) dg.classList.toggle("hidden", on);
  if (tg) tg.classList.toggle("hidden", on);
  if (gb) gb.classList.toggle("hidden", !on);
  const nameEl = $("pair-partner-name");
  if (nameEl) nameEl.readOnly = on;
}

/* ---------- 입력 폼 채우기 ---------- */
function openPairInput() {
  fillPairForm();
  hideGate();
  const err = $("pair-form-error");
  if (err) err.classList.add("hidden");
  HOST.showScreen("pair-section");
}

function renderPairSavedBar(saved) {
  const bar = $("pair-me-saved");
  if (!bar) return;
  const hasSaved = !!(saved && saved.dob && saved.time);
  bar.classList.toggle("hidden", !hasSaved);
  if (hasSaved) {
    $("pair-me-saved-name").textContent = saved.name || "회원";
    $("pair-me-saved-dob").textContent = `${dobText(saved.dob)} ${saved.time}`;
  }
}

function fillPairForm(opts = {}) {
  const draft = readDraft();
  const home = readHomeForm();
  const last = readLastInput();
  const saved = HOST.getSavedProfile();

  const me = pickMe({ home, draft, last, saved, useSaved: !!opts.useSaved });
  const partner = (draft && draft.partner) ? draft.partner : {};

  // 내 정보 입력창은 항상 열어 두고, 저장된 사주가 있으면 자동으로 채워 준다 (바로 수정 가능)
  $("pair-me-name").value = me.name || "";
  setGenderRadio("pair-me-gender", me.gender === "female" ? "female" : "male");
  setDobRow("pair-me-dob-y", "pair-me-dob-m", "pair-me-dob-d", "pair-me-dob", me.dob || "");
  $("pair-me-time").value = me.time || "";
  renderPairSavedBar(saved);
  const meFields = $("pair-me-fields");
  if (meFields) meFields.classList.remove("hidden");

  // 상대방 정보 — 게시판에서 넘어온 사주 요약(게스트)이 있으면 그 정보로, 없으면 초안·입력값으로
  const gp = activeGuestPartner();
  const pSrc = gp || partner;
  $("pair-partner-name").value = pSrc.name || "";
  setGenderRadio("pair-partner-gender", pSrc.gender === "male" ? "male" : (pSrc.gender || (me.gender === "female" ? "male" : "female")));
  setDobRow("pair-partner-dob-y", "pair-partner-dob-m", "pair-partner-dob-d", "pair-partner-dob", pSrc.dob || "");
  $("pair-partner-time").value = pSrc.time || "";
  const unk = !!pSrc.timeUnknown;
  $("pair-partner-time-unknown").checked = unk;
  $("pair-partner-time").disabled = unk;
  setPartnerGuestUI(!!gp);
}

function pickMe({ home, draft, last, saved, useSaved }) {
  const dm = draft && draft.me ? draft.me : null;
  const savedOk = !!(saved && isValidDob(saved.dob) && /^([01]\d|2[0-3]):[0-5]\d$/.test(saved.time || ""));
  if (useSaved && savedOk) {
    return {
      name: String(saved.name || "").trim(),
      gender: saved.gender === "female" ? "female" : "male",
      dob: saved.dob,
      time: saved.time
    };
  }
  const out = { name: "", gender: "", dob: "", time: "" };
  // 로그인 회원은 기존 로그인 정보(saved)를 우선 자동 채움. 궁합 화면에서 수정한 내 정보 초안(dm)이 있으면 그것을 먼저.
  const srcs = savedOk ? [dm, saved, home, last] : [home, dm, last];
  for (const s of srcs) {
    if (!s) continue;
    if (!out.name && s.name) out.name = String(s.name).trim();
    if (!out.gender && (s.gender === "male" || s.gender === "female")) out.gender = s.gender;
    if (!out.dob && isValidDob(s.dob)) out.dob = s.dob;
    if (!out.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time || "")) out.time = s.time;
  }
  return out;
}

/* ---------- 입력값 검증 ---------- */
function readPairForm() {
  const me = {
    name: ($("pair-me-name")?.value || "").trim(),
    gender: getGenderRadio("pair-me-gender") || "",
    dob: readDob("pair-me-dob-y", "pair-me-dob-m", "pair-me-dob-d", "pair-me-dob"),
    time: ($("pair-me-time")?.value || "").replace(/[^0-9]/g, "")
  };
  const partnerUnknown = !!$("pair-partner-time-unknown")?.checked;
  const partner = {
    name: ($("pair-partner-name")?.value || "").trim(),
    gender: getGenderRadio("pair-partner-gender") || "",
    dob: readDob("pair-partner-dob-y", "pair-partner-dob-m", "pair-partner-dob-d", "pair-partner-dob"),
    time: partnerUnknown ? "12:00" : ($("pair-partner-time")?.value || "").replace(/[^0-9]/g, ""),
    timeUnknown: partnerUnknown
  };
  // 게시판 사주 요약으로 계산하는 상대: 생년월일 입력 없이 공개 요약을 그대로 쓴다
  const gp = activeGuestPartner();
  if (gp && gp.sajuProfile) {
    partner.name = partner.name || gp.name || "상대";
    partner.gender = partner.gender || gp.gender || "";
    partner.dob = "";
    partner.time = "";
    partner.timeUnknown = !!gp.sajuProfile.timeUnknown;
    partner.sajuProfile = gp.sajuProfile;
  }
  const fail = (msg) => { showPairError(msg); return null; };
  if (!me.name) return fail("내 이름을 입력해 주세요.");
  if (me.gender !== "male" && me.gender !== "female") return fail("내 성별을 선택해 주세요.");
  if (!isValidDob(me.dob)) return fail("내 생년월일(YYYY/MM/DD)을 정확히 입력해 주세요.");
  if (!/^\d{4}$/.test(me.time)) return fail("내 태어난 시간을 24시간 형식(HHMM, 예: 1430)으로 입력해 주세요.");
  const mh = Number(me.time.slice(0, 2)), mm = Number(me.time.slice(2, 4));
  if (mh > 23 || mm > 59) return fail("내 태어난 시간을 24시간 형식(HHMM)으로 정확히 입력해 주세요.");
  if (!partner.name) return fail("상대방 이름(별칭)을 입력해 주세요.");
  if (partner.gender !== "male" && partner.gender !== "female") return fail("상대방 성별을 선택해 주세요.");
  if (!partner.sajuProfile) {
    if (!isValidDob(partner.dob)) return fail("상대방 생년월일(YYYY/MM/DD)을 정확히 입력해 주세요.");
    if (!partner.timeUnknown && !/^\d{4}$/.test(partner.time)) return fail("상대방 태어난 시간을 입력하거나 '시간 모름'을 체크해 주세요.");
    if (!partner.timeUnknown) {
      const ph = Number(partner.time.slice(0, 2)), pm = Number(partner.time.slice(2, 4));
      if (ph > 23 || pm > 59) return fail("상대방 태어난 시간을 24시간 형식(HHMM)으로 정확히 입력해 주세요.");
    }
  }
  const clean = (t) => t.substring(0, 2) + ":" + t.substring(2, 4);
  me.time = clean(me.time);
  if (!partner.sajuProfile && !partner.timeUnknown) partner.time = clean(partner.time);
  return { me, partner };
}
function showPairError(msg) {
  const el = $("pair-form-error");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) { /* ignore */ }
}

/* ---------- Google 로그인 게이트 ---------- */
function gateHtml() {
  return `
    <div class="pg-backdrop" data-pair-gate="close"></div>
    <div class="pg-card" role="document">
      <button type="button" class="pg-close" data-pair-gate="close" aria-label="닫기">✕</button>
      <span class="pg-kicker">🔓 Google 로그인 한 번으로 무료 확인</span>
      <h2 class="pg-title" id="pair-gate-title">구글 로그인하면 궁합 결과가 바로 열려요</h2>
      <p class="pg-desc">나와 상대방의 <b>상세 궁합·은밀한 궁합·조언</b>을 무료로 확인하세요. 로그인하면 방금 입력한 정보 그대로 결과가 자동으로 열려요.</p>
      <ul class="pg-points">
        <li>✨ 궁합 총점과 성격·재물·은밀한 궁합</li>
        <li>🔮 인상·호감 분위기 비교, 조언·주의 포인트</li>
        <li>🌙 비밀 해석(은밀한 끌림·친밀 궁합 심층)</li>
        <li>💞 로그인하면 무료 인연 매칭도 바로 시작</li>
      </ul>
      <button type="button" class="pg-google" data-pair-gate="google">${GOOGLE_LOGO}<span>Google 무료 로그인</span></button>
      <p class="pg-trust">🔒 비밀번호 입력·저장 없음 · Google 공식 인증만 사용</p>
      <p class="pg-error hidden" id="pair-gate-error" role="alert"></p>
      <p class="pg-note">입력한 상대방 정보는 저장하지 않아요 · Google 계정은 결과 확인과 다음부터 생년월일 입력 생략에만 쓰여요.</p>
    </div>`;
}
function openGate() {
  const root = $("pair-gate-root");
  if (!root) return;
  root.innerHTML = gateHtml();
  root.classList.remove("hidden");
  document.body.classList.add("pair-gate-open");
  const btn = root.querySelector('[data-pair-gate="google"]');
  if (btn) { try { btn.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ data: pending, ts: Date.now() }));
  } catch (_) { /* ignore */ }
}
function hideGate() {
  const root = $("pair-gate-root");
  if (root) { root.classList.add("hidden"); root.innerHTML = ""; }
  document.body.classList.remove("pair-gate-open");
}
function closeGateCancel() {
  hideGate();
  pending = null;
  try { sessionStorage.removeItem(PENDING_KEY); } catch (_) { /* ignore */ }
  clearGuest();
}
function gateError(msg) {
  const el = $("pair-gate-error");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}
async function gateGoogleClick() {
  if (gateBusy) return;
  gateBusy = true;
  const btn = document.querySelector('#pair-gate-root [data-pair-gate="google"]');
  const label = btn ? btn.querySelector("span") : null;
  if (btn) btn.disabled = true;
  if (label) label.textContent = "구글 로그인 창을 여는 중…";
  gateError("");
  trackLoginCta("pair_gate_google", "/#pair");
  try {
    const u = await signInWithGoogle({
      beforeRedirect: () => { try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ data: pending, ts: Date.now() })); } catch (_) { /* ignore */ } }
    });
    if (!u) return; // 같은 탭 redirect 로 이동 중
    await consumePendingAfterLogin(u);
  } catch (e) {
    gateError(googleAuthErrorMessage(e));
  } finally {
    gateBusy = false;
    if (btn && document.body.contains(btn)) btn.disabled = false;
    if (label && document.body.contains(label)) label.textContent = "Google 무료 로그인";
  }
}
function readPending() {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !p.data || !p.data.me || !p.data.partner) return null;
    if (Date.now() - (p.ts || 0) > 30 * 60 * 1000) { sessionStorage.removeItem(PENDING_KEY); return null; }
    return p.data;
  } catch (_) { return null; }
}
async function consumePendingAfterLogin(user) {
  if (!user || !user.uid) return;
  const data = pending || readPending();
  if (!data) { hideGate(); return; }
  pending = null;
  try { sessionStorage.removeItem(PENDING_KEY); } catch (_) { /* ignore */ }
  hideGate();
  // 내 정보는 Google 회원 저장 사주로 자동 저장·연동 (다음부터 생년월일 입력 생략)
  try {
    await saveSavedProfile(user, data.me);
    HOST.onMyProfileSaved(data.me, user);
  } catch (_) { /* 저장 실패해도 결과는 연다 */ }
  runPairAnalysis(data);
}

/* ---------- 결과 계산·렌더 ---------- */
function mountPairAccordions(elId, { myNoble, targetNoble, myName, otherName, target, myCharm, report, barMe, barOther }) {
  const el = $(elId);
  if (!el || !targetNoble) return;
  const ctx = {
    keyPrefix: "pair",
    noble: targetNoble,
    palja: target.palja || null,
    name: target.nickname,
    shareUrl: location.origin + "/#pair",
    freeTitle: `👑 ${target.nickname} 님의 사주 귀격(희소성) 등급`,
    secretHeading: "상대 비밀 해석(은밀한 끌림·친밀 궁합 심층) & 추가 정보 보기",
    showClassic: true,
    showSecret: true,
    pair: { me: myNoble, myName: myName || "나", otherName: otherName || "상대" }
  };
  const specs = [];
  const charmInner = charmDetailInnerHtml(target, myCharm);
  if (charmInner) {
    specs.push({
      id: "compat",
      section: "matchingCompat",
      key: "pair:compat",
      cardClass: "nob-card nob-acc-compat",
      icon: "✨",
      kicker: "궁합 · 인상·호감 분위기 비교",
      summary: "인상·호감 분위기와 체감 비교",
      teaser: "상대의 인상·호감 분위기와 매력 타입, 나와 비교했을 때의 체감 포인트를 펼쳐서 확인해 보세요.",
      label: "궁합·인상·호감 분위기 비교",
      bodyHtml: `<div class="match-acc-body">${charmInner}</div>`
    });
  }
  specs.push(...makeNobleSpecs(ctx));
  if (report) {
    specs.push({
      id: "report",
      section: "matchingReport",
      key: "pair:report",
      cardClass: "nob-card nob-acc-report",
      icon: "📊",
      kicker: "사주 궁합 리포트",
      summary: "오행 밸런스 · 성격·재물·은밀한 궁합",
      teaser: "종합 궁합 점수와 오행 밸런스, 성격·재물·은밀한 궁합 해석을 펼쳐서 확인해 보세요.",
      label: "사주 궁합 리포트",
      bodyHtml: matchReportBodyHtml(report, barMe, barOther)
    });
    specs.push({
      id: "advice",
      section: "matchingAdvice",
      key: "pair:advice",
      cardClass: "nob-card nob-acc-advice",
      icon: "💡",
      kicker: "관계 조언 · 대화 주제",
      summary: "성향 분석 · 관계 조언 · 주의할 점",
      teaser: "상대 성향 분석과 관계 조언, 첫 데이트 대화 주제, 주의할 점을 펼쳐서 확인해 보세요.",
      label: "관계 조언 · 대화 주제",
      bodyHtml: matchAdviceBodyHtml(report)
    });
  }
  ctx.specs = specs;
  renderNobleBlock(el, ctx);
}

function runPairAnalysis(data) {
  renderPairResult(data);
}

/* 입력값(data)으로 궁합 결과 화면을 계산·렌더링한다.
 *  - 구글 로그인 게이트(비회원 차단·로그인 후 자동 열기)는 이 함수를 호출하는 쪽(pair-form 제출·로그인 콜백)에서 처리한다. */
export function renderPairResult(data) {
  if (running) return false;
  running = true;
  try {
    const err = $("pair-form-error");
    if (err) err.classList.add("hidden");
    writeDraft(data);
    writeLastInput(data.me);

    const my = buildSajuSummaryFromInputs(data.me.dob, data.me.time);
    // 상대방 '시간 모름'은 낮 12시를 넣어 시주를 만들지 않고, 년·월·일 삼주로 계산한다.
    // '운명의 질문' 게시판에서 넘어온 경우: 생년월일을 묻지 않고 공개된 사주 요약으로 계산한다.
    const guestDp = (data.partner && data.partner.sajuProfile && data.partner.sajuProfile.summary
      && data.partner.sajuProfile.palja && data.partner.sajuProfile.palja.dS) ? data.partner.sajuProfile : null;
    const partner = guestDp
      ? { zodiac: guestDp.zodiac || "", ageBand: guestDp.ageBand || "", timeUnknown: !!guestDp.timeUnknown, palja: guestDp.palja, charmPalja: guestDp.charmPalja || guestDp.palja, summary: guestDp.summary }
      : buildSajuSummaryFromInputs(data.partner.dob, data.partner.time, { timeUnknown: !!data.partner.timeUnknown });
    if (!my || !partner) { showPairError("생년월일·태어난 시간을 확인해 주세요."); HOST.showScreen("pair-section"); return false; }
    const compat = computeCompat(my.summary, partner.summary);
    const target = {
      nickname: data.partner.name,
      gender: data.partner.gender,
      sajuSummary: partner.summary,
      palja: partner.palja,
      charmPalja: partner.charmPalja || partner.palja
    };
    const report = compat ? buildReport(my.summary, partner.summary, target, null) : null;
    if (!compat || !report) { showPairError("궁합을 계산하지 못했어요. 입력값을 확인해 주세요."); HOST.showScreen("pair-section"); return false; }

    // 검색 히스토리 저장(공통 로거 · saju-search-log.js) — 나와 상대방 궁합 조회(내 정보 1건)
    logSajuSearch({
      name: data.me.name, dob: data.me.dob, time: data.me.time, gender: data.me.gender,
      source: "pair", lang: pairLogLang(),
      primaryElement: my.summary && my.summary.primaryElement,
      dominantTenGod: my.summary && my.summary.dominantTenGod
    });

    const myNoble = evaluateNobleSaju(my.palja);
    const targetNoble = evaluateNobleSaju(partner.palja);
    const myCharm = calcAppearancePopularity(my.summary, { palja: my.charmPalja || my.palja });
    const barMe = elementBarsHtml(`나 · ${data.me.name}`, my.summary.elementCounts, true);
    const barOther = elementBarsHtml(data.partner.name, partner.summary.elementCounts, false);

    const body = $("pair-result-body");
    if (!body) return;
    const myTend = evaluateTendency(my.palja);
    const otherTend = evaluateTendency(partner.palja);
    const pairHook = pickHook(
      PAIR_HOOKS[compat.overall >= 80 ? "high" : compat.overall >= 60 ? "mid" : "low"],
      `${my.summary && my.summary.dS}${partner.summary && partner.summary.dS}|${compat.overall}`
    );
    const pairShareUrl = location.origin + "/#pair";
    const pairShareText = `“${pairHook}” ${data.me.name} × ${data.partner.name} 궁합 총점 ${compat.overall}점 — 너는 몇 %?`;
    const pairTendHtml = (myTend && otherTend) ? pairTendencyHtml(myTend, otherTend, {
      myName: data.me.name, otherName: data.partner.name, url: pairShareUrl, invite: "우리 반전형은?"
    }) : "";
    body.innerHTML = `
      <div class="card pair-summary-card" id="pair-summary-card" data-share-scope="1">
        <p class="nob-quote">“${esc(pairHook)}”</p>
        <div class="pair-vs-head">
          <div class="pair-person me">
            <span class="pair-pill">나</span>
            <b>${esc(data.me.name)}</b>
            <small>${esc(genderKo(data.me.gender))} · ${esc(dobText(data.me.dob))} ${esc(timeText(data.me.time, false))}</small>
          </div>
          <span class="pair-heart" aria-hidden="true">💘</span>
          <div class="pair-person other">
            <span class="pair-pill">상대</span>
            <b>${esc(data.partner.name)}</b>
            <small>${esc(genderKo(data.partner.gender))} · ${guestDp ? "사주 요약으로 계산" : esc(dobText(data.partner.dob)) + " " + esc(timeText(data.partner.time, data.partner.timeUnknown))}</small>
          </div>
        </div>
        <div class="pair-score-row">
          <div class="ring" style="--p:${compat.overall};"><span class="ring-in">${compat.overall}<small>%</small></span></div>
          <div class="pair-score-text">
            <div class="pair-grade">궁합 총점 <b>${compat.overall}점</b> · ${esc(report.headline)}</div>
            <p class="hint mt6">${esc(report.sentence)}</p>
          </div>
        </div>
        <div class="score-axes pair-axes">
          <div><span>성격 궁합</span><b>${compat.personality}</b></div>
          <div><span>재물 시너지</span><b>${compat.wealth}</b></div>
          <div><span>은밀한 궁합</span><b>${compat.sexual}</b></div>
        </div>
        ${elementLineHtml(my.summary, partner.summary)}
        <p class="hint mt10">아래 버튼을 눌러 <b>인상·호감 분위기 비교 · 귀격 등급 · 고전 세부 해석 · 비밀 해석(친밀 궁합) · 궁합 리포트 · 조언</b>을 항목별로 펼쳐 보세요.</p>
        <p class="share-card-brand">saju-match.com · 사주매치</p>
        <div class="sec-share-row" data-html2canvas-ignore="true">
          <button type="button" class="sec-share-btn" data-share-btn data-share-target="#pair-summary-card"
            data-share-title="궁합 총점 ${compat.overall}점 — 사주 매치"
            data-share-text="${esc(pairShareText)}"
            data-share-url="${esc(pairShareUrl)}"
            data-share-file="saju-match-pair-summary.png"
            data-share-bg="#ffffff"
            data-share-cache="pair-summary"><span class="sec-share-main">📤 이 궁합 카드만 공유</span><span class="sec-share-sub">“너는 몇 %?”</span></button>
        </div>
      </div>
      ${pairTendHtml ? `<div id="tendency-card-pair-wrap" class="tendency-wrap">${pairTendHtml}</div>` : ""}
      <div id="pair-noble-detail" class="noble-detail-block"></div>
      <div class="card pair-timeline-card" id="pair-timeline-card">
        <div class="pair-timeline-head">
          <div class="pair-timeline-title">📅 올해·다가오는 관계 흐름 <small>두 사주 겹침</small></div>
          <select id="pair-timeline-year" class="pair-timeline-year" aria-label="관계 흐름 연도 선택">${pairTimelineYearOptions(new Date().getFullYear())}</select>
        </div>
        <div id="pair-timeline-body"></div>
      </div>
      <div class="pair-result-actions">
        <button type="button" class="btn btn-ghost" data-pair-action="edit">← 입력 수정하기</button>
        <a class="btn" href="/matching/">운명의 사랑 매칭 보기</a>
        <button type="button" class="btn share-cta" data-share-btn data-share-target="#pair-summary-card"
          data-share-title="궁합 총점 ${compat.overall}점 — 사주 매치"
          data-share-text="${esc(pairShareText)}"
          data-share-url="${esc(pairShareUrl)}"
          data-share-file="saju-match-pair-summary.png"
          data-share-bg="#ffffff"
          data-share-cache="pair-summary"><span class="pair-share-main">📤 친구에게 궁합 공유하기</span><span class="pair-share-sub">“너는 몇 %?”</span></button>
      </div>
      <p class="hint center mt14">이 리포트는 사주·오행 풀이를 바탕으로 한 참고용 콘텐츠이며, 실제 관계의 결과를 보장하지 않아요.</p>`;

    mountPairAccordions("pair-noble-detail", {
      myNoble, targetNoble,
      myName: data.me.name, otherName: data.partner.name,
      target, myCharm, report, barMe, barOther
    });

    // 📅 관계 시간축 — 두 사주를 겹쳐 본 월별 타이밍 흐름(기본 현재 연도)
    pairTimelineCtx = {
      a: my.palja, b: partner.palja,
      nameA: data.me.name, nameB: data.partner.name,
      year: new Date().getFullYear()
    };
    const timelineSel = $("pair-timeline-year");
    if (timelineSel) {
      timelineSel.value = String(pairTimelineCtx.year);
      timelineSel.addEventListener("change", () => paintPairTimeline(Number(timelineSel.value)));
    }
    paintPairTimeline(pairTimelineCtx.year);

    const backBtn = $("pair-result-back-btn");
    if (backBtn) backBtn.setAttribute("aria-label", "궁합 입력으로 돌아가기");
    HOST.showScreen("pair-result-section");
    window.scrollTo(0, 0);
    prepareShareImage("pair-summary", {
      element: $("pair-summary-card"),
      filename: "saju-match-pair-summary.png",
      backgroundColor: "#ffffff",
      delay: 1300
    });

    // Google 로그인 회원이면 입력한 내 정보를 '저장된 내 사주'로 자동 저장
    const u = getCurrentUser();
    if (u) {
      saveSavedProfile(u, data.me).then(() => { try { HOST.onMyProfileSaved(data.me, u); } catch (_) { /* ignore */ } }).catch(() => {});
    }
    // 게시판에서 넘어온 1회용 사주 요약 표시는 계산이 끝나면 지운다(초안에는 남아 '입력 수정하기'에서도 유지)
    if (guestDp) clearGuest();
    return true;
  } catch (e) {
    console.error("pair analysis failed:", e);
    showPairError("궁합 계산 중 문제가 생겼어요. 생년월일·태어난 시간을 확인해 주세요.");
    HOST.showScreen("pair-section");
    return false;
  } finally {
    running = false;
  }
}

/* ---------- 화면 전환·이벤트 ---------- */
function backToPairInput() {
  openPairInput();
  window.scrollTo(0, 0);
}

export function initPairCompat(host) {
  HOST = Object.assign(HOST, host || {});
  initDobRow("pair-me-dob-y", "pair-me-dob-m", "pair-me-dob-d", "pair-me-dob");
  initDobRow("pair-partner-dob-y", "pair-partner-dob-m", "pair-partner-dob-d", "pair-partner-dob");
  initTimeMask("pair-me-time");
  initTimeMask("pair-partner-time");

  const form = $("pair-form");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const data = readPairForm();
      if (!data) return;
      pending = data;
      const u = getCurrentUser();
      if (!u) {
        // 비회원: 결과를 바로 보여 주지 않고 구글 로그인 유도 게이트를 띄운다
        openGate();
        return;
      }
      try { sessionStorage.removeItem(PENDING_KEY); } catch (_) { /* ignore */ }
      runPairAnalysis(data);
    });
  }
  const fillBtn = $("pair-me-fill-btn");
  if (fillBtn) {
    fillBtn.addEventListener("click", () => {
      if (!HOST.getSavedProfile()) return;
      fillPairForm({ useSaved: true });
    });
  }
  const unk = $("pair-partner-time-unknown");
  if (unk) {
    unk.addEventListener("change", () => {
      const t = $("pair-partner-time");
      if (!t) return;
      t.disabled = unk.checked;
      if (unk.checked) t.value = "";
      else try { t.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    });
  }
  const inputBack = $("pair-input-back-btn");
  if (inputBack) inputBack.addEventListener("click", () => HOST.goHome());
  const resultBack = $("pair-result-back-btn");
  if (resultBack) resultBack.addEventListener("click", backToPairInput);

  const root = $("pair-gate-root");
  if (root) {
    root.addEventListener("click", (e) => {
      const t = e.target && e.target.closest ? e.target.closest("[data-pair-gate]") : null;
      if (!t) return;
      const act = t.getAttribute("data-pair-gate");
      if (act === "close") closeGateCancel();
      else if (act === "google") gateGoogleClick();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && root && !root.classList.contains("hidden")) closeGateCancel();
  });
  document.addEventListener("click", (e) => {
    const act = e.target && e.target.closest ? e.target.closest("[data-pair-action]") : null;
    if (!act) return;
    if (act.getAttribute("data-pair-action") === "edit") backToPairInput();
  });

  // '다른 사람으로 계산하기' — 게시판 사주 요약 모드를 끄고 직접 입력으로 돌아간다
  const guestClear = $("pair-partner-guest-clear");
  if (guestClear) guestClear.addEventListener("click", () => {
    clearGuest();
    const d = readDraft();
    if (d) writeDraft({ me: d.me || null, partner: {} });
    hideGate();
    pending = null;
    openPairInput();
  });

  // '운명의 질문' 게시판에서 넘어온 게스트(사주 요약) — 저장된 내 사주가 있으면 로그인 직후 바로 결과를 연다
  let guestStarted = false;
  function tryStartGuest(u) {
    if (guestStarted) return false;
    const g = readGuest();
    if (!g || !g.auto || !g.me || !g.partner || !g.partner.sajuProfile) return false;
    guestStarted = true;
    pending = { me: g.me, partner: g.partner };
    if (u) {
      consumePendingAfterLogin(u);
      return true;
    }
    try { HOST.showScreen("pair-section"); } catch (_) { /* ignore */ }
    openGate(); // 비로그인: 로그인 게이트 → 로그인 후 consumePendingAfterLogin 으로 이어짐
    return true;
  }

  // 로그인 완료(팝업·redirect 결과 포함) → 대기 중인 궁합 입력이 있으면 즉시 결과 열기
  onAccountChange((u) => {
    if (tryStartGuest(u)) return;
    if (u && (pending || readPending())) {
      consumePendingAfterLogin(u);
    }
    try { refreshNobleBlocks(); } catch (_) { /* ignore */ }
  });
}

export function openPairView() { openPairInput(); }
export function refreshPairFormIfOpen() {
  const sec = $("pair-section");
  if (!sec || !sec.classList.contains("active")) return;
  const hasTyped = !!((($("pair-me-name")?.value) || "").trim() || ($("pair-me-dob")?.value || "") || (($("pair-me-time")?.value) || "").trim());
  if (!hasTyped) { fillPairForm(); return; }
  // 이미 입력 중인 값은 건드리지 않고 '기존 로그인 정보로 채우기' 바만 갱신
  renderPairSavedBar(HOST.getSavedProfile());
}
