/* ============================================================
 * 사주매치 · 「나와 찰떡인 사주 TOP 5」 페이지 (ilju.js v1)
 *  - /ilju/ : 내 사주를 넣으면 60갑자 일주 중 나와 찰떡인 사주 TOP 5 를 보여 주고,
 *    결과 링크 복사 · 카드 이미지 저장 · 친구 생일(날짜)로 일주·궁합 확인을 제공한다.
 *  - 계산은 ilju-calc.js(순수 모듈 · 기존 compat-engine.js 재사용)에 맡긴다.
 *  - 로그인: account.js / signin-widget.js(기존 Google 원클릭) 재사용, 저장된 사주는 읽기만 한다.
 * ============================================================ */

import { ELEMENTS_KR, ELEMENT_HAN } from "../compat-engine.js?v=6";
import {
  ILJU_LIST, ILJU_BY_HANJA, resolveIlju,
  iljuSummary, mySummaryFromInputs, compatFor, topIlju, rankAll,
  reasonFor, relationTags, nextDateForIlju, formatDate, checkFriendDate, dayIljuFromDate
} from "./ilju-calc.js?v=2";
import { logSajuSearch } from "/saju-search-log.js?v=1";

/* 이메일 1회용 로그인 링크로 돌아온 경우 — account.js 가 로그인을 완료한다 */
try { if (/[?&]oobCode=/.test(location.search)) import("/account.js?v=4").then((m) => m.resumeEmailSignInLink()).catch(() => {}); } catch (_) { /* ignore */ }

/* ---------- 1) 언어 ---------- */
const LANG_KEY = "sajuSiteLang";
function detectLang() {
  const q = new URLSearchParams(location.search);
  const ql = /[?&]oobCode=/.test(location.search) ? "" : q.get("lang"); // 이메일 로그인 링크 복귀 때 Firebase가 붙인 lang은 무시
  if (ql === "ja" || ql === "ko") {
    try { localStorage.setItem(LANG_KEY, ql); } catch (_) { /* ignore */ }
    return ql;
  }
  let stored = "";
  try { stored = localStorage.getItem(LANG_KEY) || ""; } catch (_) { /* ignore */ }
  if (stored === "ja" || stored === "ko") return stored;
  const nav = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
  for (const l of nav) if (/^(ja)([-_]|$)/i.test(String(l))) return "ja";
  return "ko";
}
let LANG = detectLang();

const I18N = {
  ko: {
    pageTitle: "나와 찰떡인 사주 TOP 5 — 내 사주와 가장 잘 맞는 일주 | 사주 매치",
    kicker: "四柱로 찾는 나와 찰떡인 사주",
    h1: "나와 찰떡인 사주 TOP 5",
    lead: "사주에서 ‘나’를 뜻하는 두 글자, 일주(日柱). 60갑자 일주 가운데 내 사주와 가장 찰떡처럼 잘 맞는 다섯을 골라 궁합 점수와 잘 맞는 이유까지 보여 드려요.",
    heroSub: "가입비 없음 · Google 로그인 무료 · 결과 링크로 친구에게 바로 보여 주기",
    formTitle: "내 사주 넣기",
    savedLabel: "Google 로그인 정보로 바로 보기",
    savedUse: "바로 보기",
    nameLabel: "이름",
    namePh: "이름 (선택)",
    genderLabel: "성별",
    male: "남성",
    female: "여성",
    dobLabel: "생년월일",
    timeLabel: "태어난 시간 (HHMM · 24시)",
    timePh: "예: 1430",
    timeUnknown: "시간 모름",
    submit: "나와 찰떡인 사주 TOP 5 보기",
    googleBtn: "Google로 로그인해 저장된 사주로 보기",
    inputNote: "입력한 생년월일은 이 브라우저 안에서 계산에만 쓰여요. 공유 링크에는 내 일주(두 글자)와 이름만 담겨요.",
    copyLink: "링크 복사", copyText: "결과 복사", saveImg: "이미지 저장", retry: "다시 하기",
    friendTitle: "친구 생일 넣어 보기",
    friendLead: "일주는 태어난 날짜만으로 정해져요. 생년월일만 넣으면 그 사람의 일주와 나와의 궁합 점수를 바로 보여 드려요.",
    friendBtn: "그 사람 일주 · 궁합 보기",
    relatedTitle: "다른 메뉴로 이어서 보기",
    relPastlife: "전생 인연 풀이", relPastlifeSub: "두 사람 생일로 전생에 어떤 사이였는지 보기",
    relPair: "나와 상대방 궁합 보기", relPairSub: "두 사람 사주를 겹쳐 자세히 보기",
    relQuestions: "운명의 질문", relQuestionsSub: "사주·궁합·여행 짧은 Q&A 게시판",
    relMatching: "운명의 사랑 매칭", relMatchingSub: "궁합 높은 인연을 카드로 만나 보기",
    aboutTitle: "일주로 나와 찰떡인 사주를 보는 법",
    aboutP1: "사주 여덟 글자 가운데 태어난 날의 천간과 지지, 두 글자를 일주(日柱)라고 합니다. 60갑자(甲子~癸亥)가 60일마다 한 바퀴 돌기 때문에, 사람의 일주는 60가지 중 하나로 정해집니다.",
    aboutL1: "일간은 그 사람의 본질과 성향을, 일지는 마음이 머무는 자리와 사람을 대하는 결을 보여 줍니다.",
    aboutL2: "점수는 사주매치의 궁합 계산과 같은 방식으로, 내 사주와 60갑자 일주를 하나씩 비교해 성향(일간 오행) · 인연(일지 합충) · 현실(생활 궁합)을 평균 낸 값이에요.",
    aboutL3: "일주는 태어난 날짜만으로 정해지므로, 상대의 생년월일만 알아도 그 사람의 일주와 궁합을 확인할 수 있어요.",
    disclaimer: "사주 해석은 전통 상징 체계에 기반한 참고·재미용 콘텐츠이며, 사람이나 인연을 단정하지 않습니다. 실제 관계는 서로의 마음과 노력으로 만들어 가는 거예요.",
    footHome: "사주매치 홈", footPrivacy: "개인정보처리방침", footTerms: "이용약관",
    errDate: "생년월일을 정확히 입력해 주세요.",
    errTime: "태어난 시간을 4자리(예: 1430)로 입력하거나 ‘시간 모름’을 체크해 주세요.",
    errFriendDate: "친구의 생년월일을 정확히 입력해 주세요.",
    errCalc: "만세력 계산을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
    loginOpening: "Google 로그인 창을 여는 중…",
    loginLoading: "로그인했어요. 저장된 사주를 불러오는 중…",
    loginNoSaved: "저장된 사주 정보가 없어요. 아래에 생년월일을 입력해 주세요.",
    loginFail: "Google 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
    copiedLink: "링크를 복사했어요. 친구에게 보내 보세요.",
    copiedText: "결과를 복사했어요.",
    copyFail: "복사가 안 됐어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
    imgSaving: "카드 이미지를 만드는 중…",
    imgSaved: "카드 이미지를 저장했어요.",
    imgFail: "이미지 저장이 안 돼요. 화면을 캡처해 주세요.",
    cardKicker: "나와 찰떡인 사주 TOP 5",
    reasonLabel: "잘 맞는 이유",
    cardLegend: "점수는 사주매치 궁합 계산으로 60갑자 일주를 하나씩 비교한 값이에요 (성향 · 인연 · 현실 평균).",
    friendNoRank: "나와의 궁합"
  },
  ja: {
    pageTitle: "私と相性ぴったりの四柱 TOP 5 — あなたの四柱と最も相性のいい日柱5選 | 四柱推命マッチ",
    kicker: "四柱推命で見る、相性ぴったりの日柱",
    h1: "私と相性ぴったりの四柱 TOP 5",
    lead: "四柱推命で「自分」を表すのは、生まれた日の干支「日柱」。六十干支の日柱の中から、あなたの四柱と最も相性のいいものを5つ選んで、スコアと相性の理由とともにお見せします。",
    heroSub: "登録料なし・Googleログインで無料 ／ 結果リンクで友だちにそのまま見せられる",
    formTitle: "あなたの四柱を入れる",
    savedLabel: "Googleログインの情報ですぐ見る",
    savedUse: "すぐ見る",
    nameLabel: "名前",
    namePh: "名前（任意）",
    genderLabel: "性別",
    male: "男性",
    female: "女性",
    dobLabel: "生年月日",
    timeLabel: "生まれた時刻（HHMM・24時間）",
    timePh: "例：1430",
    timeUnknown: "時刻がわからない",
    submit: "相性ぴったりの四柱 TOP 5を見る",
    googleBtn: "Googleでログインして保存した四柱で見る",
    inputNote: "入力した生年月日はこのブラウザの中だけで計算に使われます。共有リンクに載るのはあなたの日柱（二文字）と名前だけです。",
    copyLink: "リンクをコピー", copyText: "結果をコピー", saveImg: "画像で保存", retry: "もう一度",
    friendTitle: "友だちの誕生日で試す",
    friendLead: "日柱は生まれた日付だけで決まります。誕生日を入れるだけで、その人の日柱とあなたとの相性スコアをすぐにお見せします。",
    friendBtn: "その人の日柱・相性を見る",
    relatedTitle: "ほかのメニューにもどる",
    relPastlife: "前世のご縁", relPastlifeSub: "二人の誕生日で前世の間柄を見る",
    relPair: "お相手との相性を見る", relPairSub: "二人の四柱を重ねてくわしく",
    relQuestions: "運命の質問", relQuestionsSub: "四柱・相性・旅行の短いQ&A掲示板",
    relMatching: "運命の恋マッチング", relMatchingSub: "相性のいいご縁をカードで見る",
    aboutTitle: "日柱で相性ぴったりの四柱を見るしくみ",
    aboutP1: "四柱の八文字のうち、生まれた日の十干と十二支の二文字を「日柱」と呼びます。六十干支（甲子〜癸亥）が60日ごとに一巡するので、人の日柱は60種類のどれかに決まります。",
    aboutL1: "日干はその人の本質と性質を、日支は心のよりどころと人との関わり方を表します。",
    aboutL2: "スコアは四柱推命マッチの相性計算と同じ方式で、あなたの四柱と六十干支の日柱を一つずつ比べて、性質（日干の五行）・ご縁（日支の合沖）・現実（暮らしの相性）を平均した値です。",
    aboutL3: "日柱は生まれた日付だけで決まるので、相手の生年月日だけわかればその人の日柱と相性を確認できます。",
    disclaimer: "四柱推命・占いは伝統的な解釈にもとづく参考・娯楽のコンテンツで、人やご縁を決めつけるものではありません。実際の関係はお互いの気持ちと努力で育んでいくものです。",
    footHome: "四柱推命マッチ トップ", footPrivacy: "プライバシーポリシー", footTerms: "利用規約",
    errDate: "生年月日を正しく入力してください。",
    errTime: "生まれた時刻を4桁（例：1430）で入力するか、「時刻がわからない」にチェックしてください。",
    errFriendDate: "友だちの生年月日を正しく入力してください。",
    errCalc: "暦の計算を読み込めませんでした。しばらくしてからもう一度お試しください。",
    loginOpening: "Googleのログイン画面を開いています…",
    loginLoading: "ログインしました。保存した四柱を読み込んでいます…",
    loginNoSaved: "保存された四柱の情報がありません。下に生年月日を入力してください。",
    loginFail: "Googleログインに失敗しました。しばらくしてからもう一度お試しください。",
    copiedLink: "リンクをコピーしました。友だちに送ってみてください。",
    copiedText: "結果をコピーしました。",
    copyFail: "コピーできませんでした。アドレス欄のURLを長押ししてコピーしてください。",
    imgSaving: "カード画像を作成中…",
    imgSaved: "カード画像を保存しました。",
    imgFail: "画像を保存できませんでした。画面のスクリーンショットをお使いください。",
    cardKicker: "私と相性ぴったりの四柱 TOP 5",
    reasonLabel: "相性の理由",
    cardLegend: "スコアは四柱推命マッチの相性計算で六十干支の日柱を一つずつ比べた値です（性質・ご縁・現実の平均）。",
    friendNoRank: "あなたとの相性"
  }
};
const T = (key) => (I18N[LANG] && I18N[LANG][key] != null ? I18N[LANG][key] : I18N.ko[key] || "");

const TAG_LABEL = {
  ko: { yukhap: "일지 육합", samhap: "일지 삼합", chung: "일지 충", cheongan: "일간 천간합", same: "나와 같은 일주" },
  ja: { yukhap: "日支六合", samhap: "日支三合", chung: "日支沖", cheongan: "日干の干合", same: "あなたと同じ日柱" }
};

/* ---------- 2) 유틸 ---------- */
const $ = (id) => document.getElementById(id);
function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function show(el, on) { if (el) el.classList.toggle("hidden", !on); }
let toastTimer = null;
function toast(msg) {
  const el = $("ilju-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* 날짜 입력값 검증 → "YYYY-MM-DD" */
function readDob(yEl, mEl, dEl) {
  const y = String(yEl.value || "").trim();
  const m = String(mEl.value || "").trim();
  const d = String(dEl.value || "").trim();
  if (!/^\d{4}$/.test(y) || !m || !d) return "";
  const yy = Number(y), mm = Number(m), dd = Number(d);
  if (yy < 1900 || yy > new Date().getFullYear()) return "";
  const dt = new Date(Date.UTC(yy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return "";
  return `${String(yy).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}
/* "1430" / "14:30" / "930" → "14:30" */
function readTime(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  let mm;
  if ((mm = /^(\d{1,2}):(\d{2})$/.exec(s))) {
    const h = Number(mm[1]), mi = Number(mm[2]);
    if (h > 23 || mi > 59) return "";
    return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
  }
  const digits = s.replace(/[^\d]/g, "");
  if (digits.length < 3 || digits.length > 4) return "";
  const p = digits.padStart(4, "0");
  const h = Number(p.slice(0, 2)), mi = Number(p.slice(2));
  if (h > 23 || mi > 59) return "";
  return `${p.slice(0, 2)}:${p.slice(2)}`;
}
function setDayOptions() {
  document.querySelectorAll("select.dob-day").forEach((sel) => {
    if (sel.options.length > 1) return;
    let html = '<option value="">일</option>';
    for (let i = 1; i <= 31; i++) html += `<option value="${i}">${i}일</option>`;
    sel.innerHTML = html;
  });
}
function syncDays(yEl, mEl, dEl) {
  const m = Number(mEl.value || 0);
  const y = Number(yEl.value || 0);
  const max = m ? new Date(Date.UTC(y || 2024, m, 0)).getUTCDate() : 31;
  const cur = dEl.value;
  let html = '<option value="">일</option>';
  for (let i = 1; i <= max; i++) html += `<option value="${i}">${i}일</option>`;
  dEl.innerHTML = html;
  if (cur && Number(cur) <= max) dEl.value = cur;
}

/* ---------- 3) 상태·URL ---------- */
const state = {
  myHanja: "",
  mySummary: null,
  myName: "",
  myDob: "",
  autoRan: false,
  userAction: false,
  hasUrlMe: false
};

function paramMe() {
  const q = new URLSearchParams(location.search);
  return q.get("me") || q.get("ilju") || "";
}
function paramName() {
  return (new URLSearchParams(location.search).get("n") || "").slice(0, 20);
}
function buildParams(hanja, name, lang) {
  const p = new URLSearchParams();
  p.set("me", hanja);
  if (name) p.set("n", name);
  if (lang === "ja") p.set("lang", "ja");
  return p.toString();
}
function shareUrl() {
  return `${location.origin}/ilju/?${buildParams(state.myHanja, state.myName, LANG)}`;
}
function syncUrl() {
  if (!state.myHanja) return;
  try {
    history.replaceState(null, "", `${location.pathname}?${buildParams(state.myHanja, state.myName, LANG)}`);
  } catch (_) { /* ignore */ }
}
function updateLangLinks() {
  document.querySelectorAll("[data-lang-link]").forEach((a) => {
    const l = a.getAttribute("data-lang-link");
    const p = new URLSearchParams();
    if (state.myHanja) { p.set("me", state.myHanja); if (state.myName) p.set("n", state.myName); }
    p.set("lang", l);
    a.setAttribute("href", `${location.pathname}?${p.toString()}`);
    if (l === LANG) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

/* ---------- 4) i18n 적용 ---------- */
function applyI18n() {
  document.documentElement.lang = LANG;
  document.title = state.myHanja ? resultDocTitle() : T("pageTitle");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.getAttribute("data-i18n");
    const v = T(k);
    if (v) el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n-ph"));
    if (v) el.setAttribute("placeholder", v);
  });
  const brand = $("ilju-brand");
  if (brand) brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
  if (brand) brand.setAttribute("lang", LANG);
  const footHome = $("ilju-foot-home");
  if (footHome) footHome.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
  const footJa = $("ilju-foot-ja");
  if (footJa) {
    footJa.setAttribute("href", LANG === "ja" ? "/" : "/ja/");
    footJa.textContent = LANG === "ja" ? "한국어ページ" : "日本語ページ";
  }
  const qLinks = $("ilju-link-questions");
  if (qLinks) qLinks.setAttribute("href", LANG === "ja" ? "/questions/?lang=ja" : "/questions/");
  const pLinks = $("ilju-link-pastlife");
  if (pLinks) pLinks.setAttribute("href", LANG === "ja" ? "/pastlife/?lang=ja" : "/pastlife/");
  const footPl = $("ilju-foot-pastlife");
  if (footPl) footPl.setAttribute("href", LANG === "ja" ? "/pastlife/?lang=ja" : "/pastlife/");
  updateLangLinks();
}

/* ---------- 5) 결과 카드 렌더 ---------- */
function resultTitle() {
  const n = state.myName;
  if (LANG === "ja") return n ? `${n}さんの相性ぴったりの四柱 TOP 5` : "私と相性ぴったりの四柱 TOP 5";
  return n ? `${n} 님의 찰떡 사주 TOP 5` : "나와 찰떡인 사주 TOP 5";
}
function resultDocTitle() {
  const n = state.myName;
  if (LANG === "ja") return n ? `${n}さんの相性ぴったりの四柱 TOP 5 | 四柱推命マッチ` : "私と相性ぴったりの四柱 TOP 5 | 四柱推命マッチ";
  return n ? `${n} 님의 찰떡 사주 TOP 5 | 사주 매치` : "나와 찰떡인 사주 TOP 5 | 사주 매치";
}
function iljuSub(item) {
  if (LANG === "ja") return `${item.hanja}日柱（${item.yomi}）`;
  return `${item.hanja}日柱 · ${item.ko}일주`;
}
function rankLabel(n) { return LANG === "ja" ? `第${n}位` : `${n}위`; }
function meLine(mySummary) {
  const item = ILJU_BY_HANJA[mySummary.dS + mySummary.dB];
  const el = ELEMENTS_KR[mySummary.dS];
  if (LANG === "ja") {
    return `あなたの日柱 <b>${item.hanja}日柱</b>（${item.yomi}）・日干 ${ELEMENT_HAN[el] || el}`;
  }
  return `내 일주 <b>${item.hanja}日柱</b> · ${item.ko}일주 · 일간 ${el}(${ELEMENT_HAN[el] || ""})`;
}
function birthLine(hanja) {
  const dt = nextDateForIlju(hanja);
  const dateStr = dt ? formatDate(dt, LANG) : "";
  if (LANG === "ja") {
    if (!dt) return `<b>生まれた日の干支が ${hanja}</b> の人`;
    return dt.isToday
      ? `<b>生まれた日の干支が ${hanja}</b> の人 · 今日（${dateStr}）が ${hanja}日`
      : `<b>生まれた日の干支が ${hanja}</b> の人 · 次に ${hanja}日になるのは ${dateStr}`;
  }
  if (!dt) return `<b>태어난 날의 간지가 ${hanja}</b>인 사람`;
  return dt.isToday
    ? `<b>태어난 날의 간지가 ${hanja}</b>인 사람 · 오늘(${dateStr})이 ${hanja}日`
    : `<b>태어난 날의 간지가 ${hanja}</b>인 사람 · 다가오는 ${hanja}日은 ${dateStr}`;
}
function breakdown(c) {
  if (LANG === "ja") return `性質 ${c.personality} ・ ご縁 ${c.sexual} ・ 現実 ${c.wealth}`;
  return `성향 ${c.personality} · 인연 ${c.sexual} · 현실 ${c.wealth}`;
}

function renderCard() {
  const card = $("ilju-card");
  if (!card || !state.mySummary) return;
  const rows = topIlju(state.mySummary, 5);
  const itemsHtml = rows.map((row, i) => {
    const tx = row.text[LANG] || row.text.ko;
    const reason = reasonFor(state.mySummary, row.hanja);
    const tags = relationTags(state.mySummary, row.hanja);
    const tagLabel = TAG_LABEL[LANG] || TAG_LABEL.ko;
    const keysHtml = tx.k.map((k) => `<span class="ilju-key">#${esc(k)}</span>`).join("")
      + tags.map((tg) => `<span class="ilju-key is-special">${esc(tagLabel[tg] || tg)}</span>`).join("");
    return `<li class="ilju-item${i === 0 ? " is-first" : ""}">
      <div class="ilju-item-head">
        <span class="ilju-rank">${esc(rankLabel(i + 1))}</span>
        <span class="ilju-name"><span class="ilju-hanja">${esc(row.hanja)}</span><span class="ilju-sub">${esc(iljuSub(row))}</span></span>
        <span class="ilju-score"><b>${row.compat.overall}</b><small>%</small></span>
      </div>
      <p class="ilju-item-title">${esc(tx.t)}</p>
      <p class="ilju-item-desc">${esc(tx.d)}</p>
      <div class="ilju-keys">${keysHtml}</div>
      <p class="ilju-reason"><b>${esc(T("reasonLabel"))}</b>${esc(reason[LANG] || reason.ko)}</p>
      <p class="ilju-birth">${birthLine(row.hanja)}</p>
      <p class="ilju-breakdown">${esc(breakdown(row.compat))}</p>
    </li>`;
  }).join("");

  card.innerHTML = `
    <div class="ilju-card-top">
      <p class="ilju-card-kicker">${esc(T("cardKicker"))}</p>
      <h2 class="ilju-result-title">${esc(resultTitle())}</h2>
      <p class="ilju-card-me">${meLine(state.mySummary)}</p>
    </div>
    <ol class="ilju-top5">${itemsHtml}</ol>
    <p class="ilju-card-legend">${esc(T("cardLegend"))}</p>
    <p class="ilju-card-url">saju-match.com/ilju</p>`;
}

function resultText() {
  const rows = topIlju(state.mySummary, 5);
  const lines = [];
  lines.push(`💘 ${resultTitle()}`);
  const meItem = ILJU_BY_HANJA[state.myHanja];
  lines.push(LANG === "ja"
    ? `あなたの日柱: ${meItem.hanja}日柱（${meItem.yomi}）`
    : `내 일주: ${meItem.hanja}日柱 · ${meItem.ko}일주`);
  lines.push("");
  rows.forEach((row, i) => {
    const tx = row.text[LANG] || row.text.ko;
    const reason = reasonFor(state.mySummary, row.hanja);
    lines.push(`${i + 1}. ${row.hanja} (${LANG === "ja" ? row.yomi : row.ko + "일주"}) — ${row.compat.overall}%`);
    lines.push(`   ${tx.t} · ${tx.k.join(" / ")}`);
    lines.push(`   ${reason[LANG] || reason.ko}`);
  });
  lines.push("");
  lines.push(shareUrl());
  return lines.join("\n");
}

function showResult({ scroll = true } = {}) {
  if (!state.myHanja || !state.mySummary) return;
  renderCard();
  const sec = $("ilju-result-section");
  show(sec, true);
  applyI18n();
  syncUrl();
  updateLangLinks();
  if (scroll && sec && sec.scrollIntoView) {
    try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { sec.scrollIntoView(); }
  }
}

function setMy(hanja, name) {
  const item = resolveIlju(hanja);
  if (!item) return false;
  state.myHanja = item.hanja;
  state.mySummary = iljuSummary(item.hanja);
  state.myName = String(name || "").slice(0, 20);
  return true;
}

/* ---------- 6) 내 사주 폼 ---------- */
function fillForm(p) {
  if (!p) return;
  if ($("ilju-name")) $("ilju-name").value = p.name || "";
  if (p.gender === "female") $("ilju-g-f").checked = true; else $("ilju-g-m").checked = true;
  if (p.dob) {
    const [y, m, d] = p.dob.split("-");
    $("ilju-dob-y").value = y;
    $("ilju-dob-m").value = String(Number(m));
    syncDays($("ilju-dob-y"), $("ilju-dob-m"), $("ilju-dob-d"));
    $("ilju-dob-d").value = String(Number(d));
  }
  if (p.time) $("ilju-time").value = p.time.replace(":", "");
}

function submitMine() {
  const err = $("ilju-form-error");
  show(err, false);
  const dob = readDob($("ilju-dob-y"), $("ilju-dob-m"), $("ilju-dob-d"));
  if (!dob) { err.textContent = T("errDate"); show(err, true); return; }
  const unknown = $("ilju-time-unknown").checked;
  let time = readTime($("ilju-time").value);
  if (!unknown && !time) { err.textContent = T("errTime"); show(err, true); return; }
  if (unknown || !time) time = "12:00";
  let summary = null;
  try { summary = mySummaryFromInputs(dob, time, { timeUnknown: unknown }); } catch (_) { summary = null; }
  if (!summary) { err.textContent = T("errCalc"); show(err, true); return; }
  const hanja = summary.dS + summary.dB;
  const name = ($("ilju-name").value || "").trim().slice(0, 20);
  const gEl = document.querySelector('input[name="ilju-gender"]:checked');
  const gender = gEl && gEl.value === "female" ? "female" : "male";
  state.userAction = true;
  state.myDob = dob;
  setMy(hanja, name);
  // 검색 히스토리 저장(공통 로거) — 내 사주로 찰떡 일주 TOP 5 조회
  logSajuSearch({ name, dob, time, timeUnknown: unknown, gender, source: "ilju", lang: LANG });
  showResult({ scroll: true });
}

/* ---------- 7) 친구 생일 확인 ---------- */
function resetFriend() {
  show($("ilju-friend-result"), false);
  $("ilju-friend-result").innerHTML = "";
  show($("ilju-friend-error"), false);
}
function submitFriend() {
  const err = $("ilju-friend-error");
  show(err, false);
  const dob = readDob($("ilju-f-y"), $("ilju-f-m"), $("ilju-f-d"));
  if (!dob) { err.textContent = T("errFriendDate"); show(err, true); return; }
  const res = checkFriendDate(state.mySummary, dob);
  const box = $("ilju-friend-result");
  if (!res) { err.textContent = T("errFriendDate"); show(err, true); return; }
  // 검색 히스토리 저장(공통 로거) — 친구 생일로 일주·궁합 확인(날짜만 받으므로 시각·성별은 비움)
  logSajuSearch({ name: "", dob, time: "", gender: "", source: "ilju", lang: LANG });
  const tx = res.item.text[LANG] || res.item.text.ko;
  const tagLabel = TAG_LABEL[LANG] || TAG_LABEL.ko;
  const pct = Math.max(1, Math.ceil((res.rank / res.total) * 100));
  const [y, m, d] = dob.split("-").map(Number);
  const bday = LANG === "ja" ? `${y}年${m}月${d}日生まれ` : `${y}년 ${m}월 ${d}일생`;
  const rankLine = LANG === "ja"
    ? `${T("friendNoRank")} <b>${res.compat.overall}%</b> ・ 60日柱中 <b>第${res.rank}位</b>（上位${pct}%）`
    : `${T("friendNoRank")} <b>${res.compat.overall}%</b> · 60개 일주 중 <b>${res.rank}위</b> (상위 ${pct}%)`;
  const tags = relationTags(state.mySummary, res.hanja);
  const keysHtml = tx.k.map((k) => `<span class="ilju-key">#${esc(k)}</span>`).join("")
    + tags.map((tg) => `<span class="ilju-key is-special">${esc(tagLabel[tg] || tg)}</span>`).join("");
  box.innerHTML = `
    <p class="ilju-friend-bday">${esc(bday)}</p>
    <div class="ilju-friend-head">
      <span class="ilju-name"><span class="ilju-hanja">${esc(res.hanja)}</span><span class="ilju-sub">${esc(iljuSub(res.item))}</span></span>
      <span class="ilju-score"><b>${res.compat.overall}</b><small>%</small></span>
    </div>
    <p class="ilju-item-title">${esc(tx.t)}</p>
    <p class="ilju-item-desc">${esc(tx.d)}</p>
    <div class="ilju-keys">${keysHtml}</div>
    <p class="ilju-friend-rank">${rankLine}</p>
    ${res.inTop5 ? `<p class="ilju-friend-badge">${LANG === "ja" ? "相性ぴったりの四柱 TOP 5に入っています！" : "내 찰떡 사주 TOP 5 안에 들어요!"}</p>` : ""}
    <p class="ilju-reason"><b>${esc(T("reasonLabel"))}</b>${esc(res.reason[LANG] || res.reason.ko)}</p>
    <p class="ilju-friend-note">${LANG === "ja"
      ? `生まれ日の干支が ${res.hanja} の日がこの日柱。${esc(breakdown(res.compat))}`
      : `태어난 날의 간지가 ${res.hanja}인 생일 · ${esc(breakdown(res.compat))}`}</p>`;
  show(box, true);
  if (box.scrollIntoView) { try { box.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (_) { /* ignore */ } }
}

/* ---------- 8) 공유 ---------- */
async function copyText(text, okMsg) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      toast(okMsg); return;
    }
  } catch (_) { /* fallback */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.left = "-9999px"; ta.style.top = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    toast(ok ? okMsg : T("copyFail"));
  } catch (_) {
    toast(T("copyFail"));
  }
}

function fileNameSafe(s) { return String(s || "").replace(/[\\/:*?"<>|]+/g, "").trim(); }

async function saveImage() {
  const card = $("ilju-card");
  const btn = $("ilju-save-img");
  if (!card) return;
  if (typeof html2canvas !== "function") { toast(T("imgFail")); return; }
  if (btn) btn.disabled = true;
  toast(T("imgSaving"));
  try {
    const canvas = await html2canvas(card, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("no blob");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileNameSafe((state.myName ? state.myName + "_" : "") + "saju-match_ilju_top5") + ".png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(T("imgSaved"));
  } catch (_) {
    toast(T("imgFail"));
  } finally {
    if (btn) btn.disabled = false;
  }
}

function retry() {
  show($("ilju-result-section"), false);
  resetFriend();
  state.myHanja = "";
  state.mySummary = null;
  state.myName = "";
  try {
    const url = location.pathname + (LANG === "ja" ? "?lang=ja" : "");
    history.replaceState(null, "", url);
  } catch (_) { /* ignore */ }
  updateLangLinks();
  document.title = T("pageTitle");
  const card = $("ilju-input-card");
  if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
  const y = $("ilju-dob-y");
  if (y) { try { y.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}

/* ---------- 9) Google 로그인(기존 account.js 재사용) ---------- */
let accountMod = null;
async function loadAccount() {
  if (accountMod) return accountMod;
  accountMod = await import("/account.js?v=4");
  return accountMod;
}
function setLoginMsg(msg, isError) {
  const el = $("ilju-login-msg");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("is-error", !!isError);
  el.classList.toggle("hidden", !msg);
}
async function useSavedProfile(user, { auto } = {}) {
  if (!user) return false;
  const mod = await loadAccount();
  let profile = null;
  try { profile = await mod.loadSavedProfile(user); } catch (_) { profile = null; }
  if (!profile || !profile.dob || !profile.time) return false;
  const bar = $("ilju-saved");
  if (bar) {
    if ($("ilju-saved-name")) $("ilju-saved-name").textContent = profile.name || (LANG === "ja" ? "会員" : "회원");
    if ($("ilju-saved-meta")) $("ilju-saved-meta").textContent = `(${profile.dob} ${profile.time})`;
    show(bar, true);
  }
  if (auto && !state.userAction && !state.hasUrlMe) {
    fillForm(profile);
    let summary = null;
    try { summary = mySummaryFromInputs(profile.dob, profile.time); } catch (_) { summary = null; }
    if (summary) {
      state.autoRan = true;
      state.myDob = profile.dob;
      setMy(summary.dS + summary.dB, profile.name || "");
      showResult({ scroll: false });
      return true;
    }
  }
  return true;
}
function initAuth() {
  const btn = $("ilju-google-btn");
  if (btn) {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const label = $("ilju-google-label");
      const old = label ? label.textContent : "";
      btn.disabled = true;
      if (label) label.textContent = T("loginOpening");
      setLoginMsg(T("loginOpening"), false);
      try {
        const sw = await import("/signin-widget.js?v=4");
        const user = await sw.startGoogleSignIn();
        if (!user) { // 같은 탭 redirect 로 이동 중
          return;
        }
        setLoginMsg(T("loginLoading"), false);
        const ok = await useSavedProfile(user, { auto: true });
        if (ok) setLoginMsg("", false);
        else setLoginMsg(T("loginNoSaved"), false);
      } catch (e) {
        setLoginMsg(T("loginFail"), true);
      } finally {
        btn.disabled = false;
        if (label) label.textContent = T("googleBtn") || old;
      }
    });
  }
  const savedUse = $("ilju-saved-use");
  if (savedUse) {
    savedUse.addEventListener("click", async () => {
      try {
        const mod = await loadAccount();
        const user = mod.getCurrentUser();
        if (user) {
          const profile = await mod.loadSavedProfile(user);
          if (profile) {
            fillForm(profile);
            let summary = null;
            try { summary = mySummaryFromInputs(profile.dob, profile.time); } catch (_) { summary = null; }
            if (summary) { state.userAction = true; state.myDob = profile.dob; setMy(summary.dS + summary.dB, profile.name || ""); showResult({ scroll: true }); }
          }
        }
      } catch (_) { /* ignore */ }
    });
  }
  // 이미 로그인돼 있고 저장된 사주가 있으면 생년월일 없이 바로 보여 준다.
  loadAccount().then((mod) => {
    try {
      mod.onAccountChange((user) => {
        if (user) useSavedProfile(user, { auto: true }).catch(() => {});
      });
    } catch (_) { /* ignore */ }
  }).catch(() => { /* Firebase를 못 불러와도 로컬 계산은 그대로 동작 */ });
}

/* ---------- 10) 초기화 ---------- */
function init() {
  setDayOptions();
  applyI18n();

  // 생일 월 바뀌면 그 달의 일수에 맞춰 일 옵션 갱신
  [["ilju-dob-y", "ilju-dob-m", "ilju-dob-d"], ["ilju-f-y", "ilju-f-m", "ilju-f-d"]].forEach(([y, m, d]) => {
    const yE = $(y), mE = $(m), dE = $(d);
    if (!yE || !mE || !dE) return;
    const upd = () => syncDays(yE, mE, dE);
    mE.addEventListener("change", upd);
    yE.addEventListener("input", upd);
  });

  // 내 사주 폼
  const form = $("ilju-form");
  if (form) form.addEventListener("submit", (e) => { e.preventDefault(); submitMine(); });
  const unk = $("ilju-time-unknown");
  if (unk) unk.addEventListener("change", () => {
    const t = $("ilju-time");
    if (t) { t.disabled = unk.checked; if (unk.checked) t.value = ""; }
  });

  // 친구 생일 폼
  const ff = $("ilju-friend-form");
  if (ff) ff.addEventListener("submit", (e) => { e.preventDefault(); submitFriend(); });

  // 공유 버튼
  if ($("ilju-copy-link")) $("ilju-copy-link").addEventListener("click", () => copyText(shareUrl(), T("copiedLink")));
  if ($("ilju-copy-text")) $("ilju-copy-text").addEventListener("click", () => copyText(resultText(), T("copiedText")));
  if ($("ilju-save-img")) $("ilju-save-img").addEventListener("click", saveImage);
  if ($("ilju-retry")) $("ilju-retry").addEventListener("click", retry);

  // URL 에 결과가 있으면(?me=甲子) 바로 그 결과를 다시 연다.
  const meRaw = paramMe();
  if (meRaw) {
    const item = resolveIlju(decodeURIComponent(meRaw));
    if (item) {
      state.hasUrlMe = true;
      setMy(item.hanja, paramName());
      showResult({ scroll: false });
    }
  }

  initAuth();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
