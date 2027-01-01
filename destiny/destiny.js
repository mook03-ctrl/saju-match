/* ============================================================
 * 사주매치 · 「운명이 이끄는 여행」/「運命が導く旅」 페이지 (destiny.js v1)
 *  - /destiny/ : 내 사주를 넣으면 앞으로 12개월 중 인연의 기운이 가장 밝은 달 3개와,
 *    그 달에 가고 싶어지는 한국·일본 도시를 카드로 보여 준다.
 *  - 계산은 destiny-core.js, 도시 풀은 destiny-data.js, 카드 문안은 destiny-copy.js.
 *  - 결과는 URL에 사주 여덟 글자(p)만 담는다(생년월일·시각 원문은 담지 않는다).
 *  - 카드 이미지 저장(html2canvas) · 공유(웹 공유 API → 링크 복사, saju-share.js 재사용).
 * ============================================================ */

import {
  computeDestiny, paljaString, paljaFromString, paljaFromBirthInputs,
  currentYearMonth, EL_HAN, EL_KR_READ, EL_JA_READ, STEM_KR, STEM_JA, romanceGods
} from "./destiny-core.js?v=3";
import { CITIES } from "./destiny-data.js";
import { buildCardCopy } from "./destiny-copy.js?v=3";
import { shareElement, copyText, captureToCanvas } from "/saju-share.js?v=2";
import { logSajuSearch } from "/saju-search-log.js?v=1";

/* 이메일 1회용 로그인 링크로 돌아온 경우 — account.js 가 로그인을 완료한다 */
try { if (/[?&]oobCode=/.test(location.search)) import("/account.js?v=4").then((m) => m.resumeEmailSignInLink()).catch(() => {}); } catch (_) { /* ignore */ }

/* ---------- 1) 언어: ?lang= → localStorage(sajuSiteLang) → 브라우저 언어 ---------- */
const LANG_KEY = "sajuSiteLang";
function readLangParam() {
  try {
    if (/[?&]oobCode=/.test(location.search)) return ""; // 이메일 로그인 링크 복귀 때 Firebase가 붙인 lang은 무시
    return new URLSearchParams(location.search).get("lang") || "";
  } catch (_) { return ""; }
}
function detectLang() {
  const ql = readLangParam();
  if (ql === "ja" || ql === "ko") {
    try { localStorage.setItem(LANG_KEY, ql); } catch (_) { /* ignore */ }
    return ql;
  }
  let stored = "";
  try { stored = localStorage.getItem(LANG_KEY) || ""; } catch (_) { /* ignore */ }
  if (stored === "ja" || stored === "ko") return stored;
  const nav = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
  for (const l of nav) if (/^ja([-_]|$)/i.test(String(l))) return "ja";
  return "ko";
}
let LANG = detectLang();

/* ---------- 2) 페이지 문구 (한국어 / 日本語) ---------- */
const I18N = {
  ko: {
    pageTitle: "운명이 이끄는 여행 — 인연이 오는 달 × 여행지 | 사주 매치",
    pageDesc: "내 사주가 가장 밝게 빛나는 달과, 그 달에 가 보고 싶어지는 한국·일본 여행지. 앞으로 열두 달 중 인연의 기운이 가장 밝은 세 달과 도시를 골라 카드로 보여 드려요. 기본 결과는 가입비 없이 무료, Google 로그인하면 내 사주가 계정에 자동 저장돼요.",
    kicker: "四柱가 가리키는 달과 도시",
    h1: "운명이 이끄는 여행",
    lead: "내 사주가 가장 따뜻하게 빛나는 달, 그리고 그 달에 가닿으면 좋은 도시. 앞으로 열두 달 가운데 인연의 기운이 가장 밝은 세 달과, 그 달에 가 보고 싶어지는 도시를 사주로 골라 드려요.",
    heroSub: "가입비 없음 · Google 로그인 무료 · 결과 카드는 이미지로 저장하고 공유할 수 있어요",
    formTitle: "내 사주 넣기",
    savedGoogle: "Google 로그인 정보로 바로 보기",
    savedLast: "지난번에 입력한 사주로 바로 보기",
    savedUse: "바로 보기",
    nameLabel: "이름 (선택)",
    namePh: "이름 (선택)",
    genderLabel: "성별",
    male: "남성",
    female: "여성",
    dobLabel: "생년월일",
    timeLabel: "태어난 시간 (HHMM · 24시)",
    timePh: "예: 1430",
    timeUnknown: "시간 모름",
    submit: "운명의 달과 도시 찾기",
    googleBtn: "Google로 로그인해 저장된 사주로 보기",
    inputNote: "생년월일과 시각은 이 브라우저 안에서 계산에만 쓰여요. 결과 링크에는 사주 여덟 글자만 담기고, 생년월일은 담기지 않아요.",
    errDate: "생년월일을 정확히 입력해 주세요.",
    errTime: "태어난 시간을 4자리(예: 1430)로 입력하거나 ‘시간 모름’을 체크해 주세요.",
    errCalc: "만세력 계산을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
    resultKicker: "내 사주로 고른 세 달",
    resultTitleName: (n) => `${n} 님의 운명 가이드`,
    resultTitle: "나의 운명 가이드",
    meLine: (palja, dm, yong) => `내 사주 ${palja} · 일간 ${dm} · 필요한 기운 ${yong}`,
    tabRank: (r) => `${r}순위`,
    tabHint: "세 달 중 하나를 눌러 카드를 바꿔 볼 수 있어요.",
    actionCompanion: "🧳 여행 동반자 찾기",
    actionFlight: "✈️ 항공권 보기",
    actionSaveImg: "💾 이미지 저장",
    actionShare: "📤 공유하기",
    actionCopyLink: "🔗 결과 링크 복사",
    actionRetry: "↺ 다시 하기",
    originLabel: "항공권 출발지",
    flightNote: "‘항공권 보기’는 이 달로 날짜를 채운 스카이스캐너 검색으로 이어져요. 실제 항공권 가격은 스카이스캐너에서 확인해요.",
    shareNote: "‘공유하기’는 휴대폰 공유 창을 먼저 열고, 지원하지 않는 기기에서는 링크를 복사해요. 이미지로 올리고 싶다면 ‘이미지 저장’ 후 X·인스타그램 등에 올려 보세요.",
    detailSummary: "자세히 보기 — 이 달과 도시를 고른 사주 근거",
    aboutTitle: "어떻게 달과 도시를 고르나요",
    about1: "달 — 내 사주(일간)와 그 달의 월운이 만나는 십신·합·충·도화·역마를 전통 사주 규칙으로 비추어, 인연의 기운이 가장 밝은 세 달을 고릅니다.",
    about2: "도시 — 그 달의 오행과 내 사주에 필요한 오행(용신·부족 오행)을 겹쳐 장소 유형을 정합니다. 水는 바다·해안, 木은 숲·신사, 火는 밤이 화려한 도시, 土는 전통 마을·산성, 金은 번화가·상업지구.",
    about3: "계절과 나라 — 그 계절에 어울리는 한국과 일본의 도시 스무 곳 가운데, 세 달이 서로 다른 곳을 만나도록 안배합니다.",
    disclaimer: "사주 해석은 전통 상징 체계에 기반한 참고·재미용 콘텐츠이며, 여행과 인연을 단정하지 않아요. 마음이 가는 달과 도시를 고르는 작은 실마리로만 읽어 주세요.",
    relatedTitle: "다른 메뉴로 이어서 보기",
    relPair: "나와 상대방 궁합 보기", relPairSub: "두 사람 사주를 겹쳐 자세히 보기",
    relQuestions: "운명의 질문", relQuestionsSub: "여행 동반자를 찾는 짧은 Q&A 게시판",
    relMatching: "운명의 사랑 매칭", relMatchingSub: "사주 궁합 높은 인연을 카드로 만나 보기",
    relIlju: "나와 찰떡인 사주 TOP 5", relIljuSub: "내 사주와 가장 잘 맞는 5가지 사주 유형",
    footHome: "사주매치 홈", footJa: "日本語ページ", footPrivacy: "개인정보처리방침", footTerms: "이용약관", footQuestions: "운명의 질문",
    copiedLink: "링크를 복사했어요. 친구에게 보내 보세요.",
    copyFail: "복사가 안 됐어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
    imgSaving: "카드 이미지를 만드는 중…",
    imgSaved: "카드 이미지를 저장했어요.",
    imgFail: "이미지 저장이 안 돼요. 화면을 캡처해 주세요.",
    loginOpening: "Google 로그인 창을 여는 중…",
    loginLoading: "로그인했어요. 저장된 사주를 불러오는 중…",
    loginNoSaved: "저장된 사주 정보가 없어요. 아래에 생년월일을 입력해 주세요.",
    loginFail: "Google 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
    flightAria: "새 창에서 스카이스캐너 항공권 검색 열기",
    companionAria: "운명의 질문 게시판 여행 동반자 카테고리에 이 달과 도시를 적어 글쓰기",
    scoreTitle: "사주매치가 원국과 월운을 비추어 계산한 인연운 지수(100점 만점 기준의 참고값)"
  },
  ja: {
    pageTitle: "運命が導く旅 — ご縁の月 × 旅先 | 四柱推命マッチ",
    pageDesc: "あなたの四柱がいちばん明るく輝く月と、その月に旅したくなる日本・韓国の街。これから十二か月のうちご縁の気配がいちばん明るい三つの月と街を四柱から選んで、カードでお見せします。基本の結果は登録料なしで無料、Googleログインで自分の四柱がアカウントに自動保存されます。",
    kicker: "四柱が指し示す、月と街",
    h1: "運命が導く旅",
    lead: "あなたの四柱がもっともやわらかく輝く月と、その月に足を運びたい街。これから十二か月のうち、ご縁の気配がいちばん明るい三つの月と、その月に旅したくなる街を四柱から選んでお見せします。",
    heroSub: "登録料なし・Googleログインで無料 ／ カードは画像で保存してシェアできます",
    formTitle: "あなたの四柱を入れる",
    savedGoogle: "Googleログインの情報ですぐ見る",
    savedLast: "前回入力した四柱ですぐ見る",
    savedUse: "すぐ見る",
    nameLabel: "名前（任意）",
    namePh: "名前（任意）",
    genderLabel: "性別",
    male: "男性",
    female: "女性",
    dobLabel: "生年月日",
    timeLabel: "生まれた時刻（HHMM・24時間）",
    timePh: "例：1430",
    timeUnknown: "時刻がわからない",
    submit: "運命の月と街を探す",
    googleBtn: "Googleでログインして保存した四柱で見る",
    inputNote: "生年月日と時刻はこのブラウザの中だけで計算に使われます。結果リンクに載るのは四柱の八文字だけで、生年月日は載りません。",
    errDate: "生年月日を正しく入力してください。",
    errTime: "生まれた時刻を4桁（例：1430）で入力するか、「時刻がわからない」にチェックしてください。",
    errCalc: "暦の計算を読み込めませんでした。しばらくしてからもう一度お試しください。",
    resultKicker: "あなたの四柱から選んだ三つの月",
    resultTitleName: (n) => `${n}さんの運命ガイド`,
    resultTitle: "あなたの運命ガイド",
    meLine: (palja, dm, yong) => `あなたの四柱 ${palja} ・日干 ${dm} ・必要な気 ${yong}`,
    tabRank: (r) => `第${r}位`,
    tabHint: "三つの月から一つを選んでカードを切り替えられます。",
    actionCompanion: "🧳 旅行仲間を探す",
    actionFlight: "✈️ 航空券を見る",
    actionSaveImg: "💾 画像で保存",
    actionShare: "📤 シェアする",
    actionCopyLink: "🔗 結果リンクをコピー",
    actionRetry: "↺ もう一度",
    originLabel: "航空券の出発地",
    flightNote: "「航空券を見る」は、この月の日付を入れたSkyscanner検索につながります。実際の航空券の値段はSkyscannerでご確認ください。",
    shareNote: "「シェアする」はスマホの共有画面を先に開き、対応していない端末ではリンクをコピーします。画像で投稿したいときは「画像で保存」してからX・Instagramなどに載せてみてください。",
    detailSummary: "くわしく見る — この月と街を選んだ四柱の根拠",
    aboutTitle: "月と街の選び方",
    about1: "月 — あなたの四柱（日干）とその月の月運が出会う十神・合・沖・桃花・駅馬を、伝統的な四柱推命の規則で照らし合わせ、ご縁の気がいちばん明るい三つの月を選びます。",
    about2: "街 — その月の五行と、あなたの四柱に必要な五行（用神・不足の五行）を重ねて場所の型を決めます。水は海・海岸、木は森・神社、火は夜が華やぐ街、土は古い町並み・城、金は賑わう繁華街。",
    about3: "季節と国 — その季節に合う日本と韓国の二十の街から、三つの月がそれぞれ違う街になるように選びます。",
    disclaimer: "四柱推命の解釈は伝統的な象徴体系にもとづく参考・娯楽コンテンツで、旅やご縁を決めつけるものではありません。心が向く月と街を選ぶ小さな手がかりとしてお読みください。",
    relatedTitle: "ほかのメニューにもどる",
    relPair: "お相手との相性を見る", relPairSub: "二人の四柱を重ねてくわしく",
    relQuestions: "運命の質問", relQuestionsSub: "旅行仲間を探せる短いQ&A掲示板",
    relMatching: "運命の恋マッチング", relMatchingSub: "相性のいいご縁をカードで見る",
    relIlju: "私と相性ぴったりの四柱 TOP 5", relIljuSub: "あなたの四柱と最も相性のいい日柱5選",
    footHome: "四柱推命マッチ トップ", footJa: "한국어ページ", footPrivacy: "プライバシーポリシー", footTerms: "利用規約", footQuestions: "運命の質問",
    copiedLink: "リンクをコピーしました。友だちに送ってみてください。",
    copyFail: "コピーできませんでした。アドレス欄のURLを長押ししてコピーしてください。",
    imgSaving: "カード画像を作成中…",
    imgSaved: "カード画像を保存しました。",
    imgFail: "画像を保存できませんでした。画面のスクリーンショットをお使いください。",
    loginOpening: "Googleのログイン画面を開いています…",
    loginLoading: "ログインしました。保存した四柱を読み込んでいます…",
    loginNoSaved: "保存された四柱の情報がありません。下に生年月日を入力してください。",
    loginFail: "Googleログインに失敗しました。しばらくしてからもう一度お試しください。",
    flightAria: "新しいタブでSkyscannerの航空券検索を開く",
    companionAria: "運命の質問掲示板の旅行仲間カテゴリに、この月と街を書いて投稿する",
    scoreTitle: "四柱推命マッチが四柱と月運を照らし合わせて計算したご縁運指数（100点満点の参考値）"
  }
};
const T = (k) => (I18N[LANG] && I18N[LANG][k] != null ? I18N[LANG][k] : (I18N.ko[k] != null ? I18N.ko[k] : ""));

/* 출발지 선택지 */
const ORIGINS = {
  ko: [
    { v: "icn", l: "인천(ICN)" }, { v: "sel", l: "서울·김포(SEL)" }, { v: "pus", l: "부산(PUS)" },
    { v: "cju", l: "제주(CJU)" }, { v: "tae", l: "대구(TAE)" }, { v: "osa", l: "오사카(OSA)" }, { v: "tyo", l: "도쿄(TYO)" }
  ],
  ja: [
    { v: "tyo", l: "東京(TYO)" }, { v: "osa", l: "大阪(OSA)" }, { v: "ngo", l: "名古屋(NGO)" },
    { v: "fuk", l: "福岡(FUK)" }, { v: "cts", l: "札幌(CTS)" }, { v: "sel", l: "ソウル(SEL)" }, { v: "icn", l: "仁川(ICN)" }
  ]
};
const ORIGIN_KEY = "sajuDestinyOrigin";

/* ---------- 3) 유틸 ---------- */
const $ = (id) => document.getElementById(id);
function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function show(el, on) {
  if (!el) return;
  el.classList.toggle("hidden", !on);
  try { el.hidden = !on; } catch (_) { /* ignore */ }
}
let toastTimer = null;
function toast(msg) {
  const el = $("dg-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}
function pad2(n) { return String(n).padStart(2, "0"); }
function nowYM() { return currentYearMonth(new Date()); }

/* ---------- 4) 상태 ---------- */
const state = {
  palja: null, gender: "male", name: "", baseYM: "",
  result: null, activeRank: 1, copy: null,
  saved: null /* {palja, gender, name, source: "google"|"last"} */
};

/* URL: ?p=<사주 여덟 글자>&g=m|f&n=<이름>&from=YYYY-MM  (생년월일·시각은 담지 않는다) */
function buildParams({ withLang = false, p = state.palja, g = state.gender, n = state.name, from = state.baseYM } = {}) {
  const q = new URLSearchParams();
  if (p) {
    q.set("p", paljaString(p));
    q.set("g", g === "female" ? "f" : "m");
    if (n) q.set("n", String(n).slice(0, 20));
    q.set("from", from || nowYM());
  }
  if (withLang) q.set("lang", LANG);
  return q.toString();
}
function shareUrl() {
  return `${location.origin}/destiny/?${buildParams({ withLang: LANG === "ja" })}`;
}
function syncUrl() {
  if (!state.palja) return;
  try { history.replaceState(null, "", `${location.pathname}?${buildParams({ withLang: false })}`); } catch (_) { /* ignore */ }
}
function updateLangLinks() {
  document.querySelectorAll("[data-lang-link]").forEach((a) => {
    const l = a.getAttribute("data-lang-link");
    const q = new URLSearchParams();
    if (state.palja) {
      q.set("p", paljaString(state.palja));
      q.set("g", state.gender === "female" ? "f" : "m");
      if (state.name) q.set("n", state.name);
      q.set("from", state.baseYM || nowYM());
    }
    q.set("lang", l);
    a.setAttribute("href", `${location.pathname}?${q.toString()}`);
    if (l === LANG) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

/* ---------- 5) 폼 ---------- */
function setDayOptions() {
  const mSel = $("dg-dob-m"), dSel = $("dg-dob-d");
  if (!mSel || !dSel) return;
  const mLabel = LANG === "ja" ? "月" : "월", dLabel = LANG === "ja" ? "日" : "일";
  let mh = `<option value="">${mLabel}</option>`;
  for (let i = 1; i <= 12; i++) mh += `<option value="${i}">${i}${mLabel}</option>`;
  mSel.innerHTML = mh;
  syncDays();
}
function syncDays() {
  const yEl = $("dg-dob-y"), mSel = $("dg-dob-m"), dSel = $("dg-dob-d");
  if (!mSel || !dSel) return;
  const m = Number(mSel.value || 0), y = Number(yEl.value || 0);
  const max = m ? new Date(Date.UTC(y || 2024, m, 0)).getUTCDate() : 31;
  const cur = dSel.value;
  const dLabel = LANG === "ja" ? "日" : "일";
  let html = `<option value="">${dLabel}</option>`;
  for (let i = 1; i <= max; i++) html += `<option value="${i}">${i}${dLabel}</option>`;
  dSel.innerHTML = html;
  if (cur && Number(cur) <= max) dSel.value = cur;
}
function readDob() {
  const y = String($("dg-dob-y").value || "").trim(), m = String($("dg-dob-m").value || "").trim(), d = String($("dg-dob-d").value || "").trim();
  if (!/^\d{4}$/.test(y) || !m || !d) return "";
  const yy = Number(y), mm = Number(m), dd = Number(d);
  if (yy < 1900 || yy > new Date().getFullYear()) return "";
  const dt = new Date(Date.UTC(yy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return "";
  return `${yy}-${pad2(mm)}-${pad2(dd)}`;
}
function readTime(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  let mm;
  if ((mm = /^(\d{1,2}):(\d{2})$/.exec(s))) {
    const h = Number(mm[1]), mi = Number(mm[2]);
    if (h > 23 || mi > 59) return "";
    return `${pad2(h)}:${pad2(mi)}`;
  }
  const digits = s.replace(/[^\d]/g, "");
  if (digits.length < 3 || digits.length > 4) return "";
  const p = digits.padStart(4, "0");
  const h = Number(p.slice(0, 2)), mi = Number(p.slice(2));
  if (h > 23 || mi > 59) return "";
  return `${p.slice(0, 2)}:${p.slice(2)}`;
}
function setFormFromProfile(p) {
  if (!p) return;
  if ($("dg-name")) $("dg-name").value = p.name || "";
  if (p.gender === "female") $("dg-g-f").checked = true; else $("dg-g-m").checked = true;
  if (p.dob) {
    const [y, m, d] = p.dob.split("-");
    $("dg-dob-y").value = y;
    $("dg-dob-m").value = String(Number(m));
    syncDays();
    $("dg-dob-d").value = String(Number(d));
  }
  if (p.time) $("dg-time").value = p.time.replace(":", "");
}

function submitForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  const err = $("dg-form-error");
  show(err, false);
  const dob = readDob();
  if (!dob) { err.textContent = T("errDate"); show(err, true); return; }
  const unknown = !!($("dg-time-unknown") && $("dg-time-unknown").checked);
  let time = readTime($("dg-time").value);
  if (!unknown && !time) { err.textContent = T("errTime"); show(err, true); return; }
  if (unknown || !time) time = "12:00";
  let palja = null;
  try { palja = paljaFromBirthInputs(dob, time, { timeUnknown: unknown }); } catch (_) { palja = null; }
  if (!palja) { err.textContent = T("errCalc"); show(err, true); return; }
  state.palja = palja;
  state.gender = ($("dg-g-f") && $("dg-g-f").checked) ? "female" : "male";
  state.name = ($("dg-name").value || "").trim().slice(0, 20);
  state.baseYM = nowYM();
  state.activeRank = 1;
  logSajuSearch({ name: state.name, dob, time, timeUnknown: unknown, gender: state.gender, source: "destiny", lang: LANG });
  try { localStorage.setItem("sajuDestinyLast", JSON.stringify({ palja: paljaString(palja), g: state.gender === "female" ? "f" : "m", n: state.name })); } catch (_) { /* ignore */ }
  runResult({ scroll: true });
}

/* ---------- 6) 결과 계산·렌더 ---------- */
function runResult({ scroll = false } = {}) {
  if (!state.palja) return;
  try {
    state.result = computeDestiny({ palja: state.palja, gender: state.gender, baseYM: state.baseYM || nowYM(), cities: CITIES });
  } catch (e) {
    console.warn("destiny calc failed:", e);
    const err = $("dg-form-error");
    if (err) { err.textContent = T("errCalc"); show(err, true); }
    return;
  }
  if (!state.result || !state.result.top || !state.result.top.length) return;
  state.activeRank = Math.min(Math.max(1, state.activeRank || 1), state.result.top.length);
  renderResult();
  show($("dg-result"), true);
  syncUrl();
  updateLangLinks();
  applyI18n();
  if (scroll) {
    const sec = $("dg-result");
    if (sec && sec.scrollIntoView) { try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { sec.scrollIntoView(); } }
  }
}

function meLine() {
  const n = state.result.natal;
  const dm = `${n.dayStem}(${LANG === "ja" ? STEM_JA[n.dayStem] : STEM_KR[n.dayStem]})${EL_HAN[n.dayEl]}`;
  const yong = (n.needEls || []).map(e => `${EL_HAN[e]}(${LANG === "ja" ? EL_JA_READ[e] : EL_KR_READ[e]})`).join(" · ");
  return T("meLine")(paljaTokens(n.palja).join(" "), dm, yong);
}
function paljaTokens(p) {
  return [p.yS + p.yB, p.mS + p.mB, p.dS + p.dB, p.hS ? p.hS + p.hB : ""].filter(Boolean);
}

function renderResult() {
  const rt = $("dg-result-title");
  if (rt) rt.textContent = state.name ? T("resultTitleName")(state.name) : T("resultTitle");
  const ml = $("dg-me-line");
  if (ml) ml.textContent = meLine();
  renderTabs();
  renderCard();
}

function renderTabs() {
  const tabs = $("dg-tabs");
  if (!tabs) return;
  tabs.innerHTML = state.result.top.map((m, i) => {
    const on = (i + 1) === state.activeRank;
    const monthTitle = LANG === "ja" ? `${m.year}年${m.month}月` : `${m.year}년 ${m.month}월`;
    return `<button type="button" class="dg-tab${on ? " is-active" : ""}" role="tab" aria-selected="${on ? "true" : "false"}" data-rank="${i + 1}">
      <span class="dg-tab-rank">${esc(T("tabRank")(i + 1))}</span>
      <span class="dg-tab-month">${esc(monthTitle)}</span>
      <span class="dg-tab-city">${esc(m.city.name[LANG])}</span>
      <span class="dg-tab-score">${esc(LANG === "ja" ? "ご縁運" : "인연운")} ${m.score}</span>
    </button>`;
  }).join("");
  tabs.querySelectorAll("[data-rank]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.activeRank = Number(btn.getAttribute("data-rank")) || 1;
      renderTabs();
      renderCard();
    });
  });
}

function renderCard() {
  const m = state.result.top[state.activeRank - 1];
  if (!m) return;
  const ctx = {
    month: m, city: m.city, venueEl: m.venueEl, venueHit: m.venueHit, seasonHit: m.seasonHit,
    natal: state.result.natal, gender: state.gender, romanceGods: romanceGods(state.gender)
  };
  const c = buildCardCopy(LANG, ctx);
  state.copy = c;
  const shot = $("dg-card-shot");
  shot.className = `dg-card-shot dg-type-${c.type} ${c.venueClass}`;
  shot.innerHTML = `
    <div class="dg-card-head">
      <span class="dg-card-kicker">${esc(c.kicker)}</span>
      <span class="dg-card-score" title="${esc(T("scoreTitle"))}">${esc(c.scoreBadge)}</span>
    </div>
    <div class="dg-month-block">
      <p class="dg-month-title">${esc(c.monthTitle)}</p>
      <p class="dg-month-sub">${esc(c.monthSub)}</p>
      <p class="dg-month-range">${esc(c.range)}</p>
    </div>
    <div class="dg-city-block">
      <span class="dg-venue-icon" aria-hidden="true">${c.venueIcon}</span>
      <div class="dg-city-text">
        <p class="dg-city-name">${esc(c.cityName)}${c.cityHanja && LANG === "ko" ? `<small>${esc(c.cityHanja)}</small>` : ""}</p>
        <p class="dg-city-meta">${esc(c.cityMeta)}</p>
      </div>
    </div>
    <p class="dg-city-tagline">“${esc(c.cityTagline)}”</p>
    <div class="dg-lines">
      <p class="dg-line dg-line-reason">${esc(c.lines[0])}</p>
      <p class="dg-line dg-line-romance">${esc(c.lines[1])}</p>
      <p class="dg-line dg-line-close">${esc(c.lines[2])}</p>
    </div>
    <div class="dg-city-why">
      <span class="dg-why-label">${esc(LANG === "ja" ? "なぜこの街か" : "왜 이 도시일까")}</span>
      <p>${esc(c.cityLine)}</p>
    </div>
    <div class="dg-goal">
      <span class="dg-goal-label">${esc(c.goalLabel)}</span>
      <p class="dg-goal-text">${esc(c.goal)}</p>
    </div>
    <div class="dg-places">
      <p class="dg-section-label">${esc(c.placesLabel)}</p>
      <ol class="dg-place-list">
        ${c.places.map((p, i) => `<li><span class="dg-place-num" aria-hidden="true">${i + 1}</span><span class="dg-place-body"><b>${esc(p.name)}</b><small>${esc(p.note)}</small></span></li>`).join("")}
      </ol>
    </div>
    <div class="dg-keywords">
      <p class="dg-section-label">${esc(c.keywordsLabel)}</p>
      <div class="dg-key-list">${c.keywords.map(k => `<span class="dg-key">#${esc(k)}</span>`).join("")}</div>
    </div>
    <div class="dg-card-foot">
      <span class="dg-foot-site">${esc(c.cardFooter.site)}</span>
      <span class="dg-foot-titles"><span lang="ko">${esc(c.cardFooter.ko)}</span><span aria-hidden="true"> · </span><span lang="ja">${esc(c.cardFooter.ja)}</span></span>
    </div>`;

  /* 버튼 연결: 여행 동반자 찾기(/questions/ 여행 동반자 + 글 미리 채움) · 항공권(스카이스캐너) */
  const comp = $("dg-companion");
  if (comp) {
    const q = new URLSearchParams();
    q.set("lang", LANG);
    q.set("cat", "travel");
    q.set("text", c.prefillText);
    comp.setAttribute("href", `/questions/?${q.toString()}`);
    comp.setAttribute("aria-label", T("companionAria"));
  }
  updateFlightLink();

  /* 상세 근거 */
  const det = $("dg-detail-body");
  if (det) {
    const d = c.detail;
    det.innerHTML = `
      <dl class="dg-detail-rows">
        ${d.rows.map(r => `<div><dt>${esc(r.k)}</dt><dd>${esc(r.v)}</dd></div>`).join("")}
      </dl>
      <div class="dg-detail-factors">
        <p class="dg-detail-label">${esc(d.factorLabel)}</p>
        <ul>${d.factors.map(f => `<li><span>${esc(f.label)}</span><b>${esc(f.pts)}</b></li>`).join("")}</ul>
        <p class="dg-detail-total">${esc(d.total)}</p>
      </div>
      <p class="dg-detail-note">${esc(d.note)}</p>`;
    const sum = $("dg-detail-summary");
    if (sum) sum.textContent = T("detailSummary");
  }

  /* 대표 달이 바뀌면 자세히 보기는 접어 둔다 */
  const dEl = $("dg-detail");
  if (dEl) dEl.open = false;

  /* 이미지·공유 파일 이름 */
  state.fileName = `saju-match-destiny-${m.year}-${pad2(m.month)}-${m.city.id}.png`;
}

/* ---------- 7) 항공권 링크 (스카이스캐너 · 도시·달 날짜 채움) ---------- */
function currentOrigin() {
  let saved = "";
  try { saved = localStorage.getItem(ORIGIN_KEY) || ""; } catch (_) { /* ignore */ }
  const list = ORIGINS[LANG] || ORIGINS.ko;
  if (saved && list.some(o => o.v === saved)) return saved;
  return LANG === "ja" ? "tyo" : "icn";
}
function buildFlightUrl(m) {
  const city = m.city;
  let from = currentOrigin();
  let dest = city.airport || "sel";
  if (from === dest) {
    /* 출발지와 같은 공항이면 가까운 다른 관문 공항으로 안내 */
    const alt = dest === "sel" || dest === "icn" ? (LANG === "ja" ? "kix" : "pus") : (dest === "tyo" || dest === "osa" ? (dest === "tyo" ? "osa" : "tyo") : "icn");
    from = alt;
  }
  const tld = LANG === "ja" ? "co.jp" : "co.kr";
  const yymm = String(m.year).slice(2) + pad2(m.month);
  return `https://www.skyscanner.${tld}/transport/flights/${from}/${dest}/?adultsv2=1&cabinclass=economy&rtn=1&oym=${yymm}&iym=${yymm}`;
}
function updateFlightLink() {
  const a = $("dg-flight");
  if (!a) return;
  const m = state.result && state.result.top[state.activeRank - 1];
  if (!m) return;
  a.setAttribute("href", buildFlightUrl(m));
  a.setAttribute("target", "_blank");
  a.setAttribute("rel", "noopener noreferrer");
  a.setAttribute("aria-label", T("flightAria"));
}
function renderOriginSelect() {
  const sel = $("dg-origin");
  if (!sel) return;
  const list = ORIGINS[LANG] || ORIGINS.ko;
  const cur = currentOrigin();
  sel.innerHTML = list.map(o => `<option value="${o.v}"${o.v === cur ? " selected" : ""}>${esc(o.l)}</option>`).join("");
  sel.onchange = () => {
    try { localStorage.setItem(ORIGIN_KEY, sel.value); } catch (_) { /* ignore */ }
    updateFlightLink();
  };
}

/* ---------- 8) 이미지 저장 · 공유 · 링크 복사 ---------- */
const SHOT_BG = "#fffdf9";
function cardTextForShare() {
  const c = state.copy;
  if (!c) return "";
  return `${c.shareText}\n${shareUrl()}`;
}
async function saveImage() {
  const shot = $("dg-card-shot");
  if (!shot) return;
  toast(T("imgSaving"));
  try {
    if (typeof html2canvas === "undefined") throw new Error("html2canvas missing");
    const canvas = await captureToCanvas(shot, SHOT_BG);
    const blob = await new Promise((resolve) => canvas.toBlob(b => resolve(b), "image/png"));
    if (!blob) throw new Error("toBlob failed");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = state.fileName || "saju-match-destiny.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } }, 4000);
    toast(T("imgSaved"));
  } catch (e) {
    console.warn("destiny image save failed:", e && e.message || e);
    toast(T("imgFail"));
  }
}
async function shareCard(btn) {
  const shot = $("dg-card-shot");
  const c = state.copy;
  if (!shot || !c) return;
  const m = state.result.top[state.activeRank - 1];
  await shareElement({
    element: shot,
    filename: state.fileName || "saju-match-destiny.png",
    title: c.monthTitle + " · " + c.cityName + (LANG === "ja" ? " — 運命が導く旅" : " — 운명이 이끄는 여행"),
    text: cardTextForShare(),
    button: btn,
    backgroundColor: SHOT_BG,
    url: shareUrl()
  }).catch(() => {});
  /* saju-share.js 버튼 문구가 한국어로 바뀌므로 잠시 뒤 원래 문구로 되돌린다 */
  if (btn) {
    const label = T("actionShare");
    setTimeout(() => { try { btn.innerHTML = label; } catch (_) { /* ignore */ } }, 2100);
  }
}
async function copyResultLink() {
  const ok = await copyText(shareUrl());
  toast(ok ? T("copiedLink") : T("copyFail"));
}

/* ---------- 9) Google 로그인 (account.js · signin-widget.js 재사용 · 저장된 사주는 읽기만) ---------- */
let accountMod = null;
async function getAccount() {
  if (accountMod) return accountMod;
  accountMod = await import("/account.js?v=4");
  return accountMod;
}
function paljaFromProfile(prof) {
  if (!prof || !prof.dob || !prof.time) return null;
  try { return paljaFromBirthInputs(prof.dob, prof.time, { timeUnknown: false }); } catch (_) { return null; }
}
function setSavedBar(palja, gender, name, source) {
  const bar = $("dg-saved");
  if (!bar) return;
  if (!palja) { show(bar, false); state.saved = null; return; }
  state.saved = { palja, gender: gender === "female" ? "female" : "male", name: name || "", source };
  const label = bar.querySelector(".dg-saved-label");
  if (label) label.textContent = T(source === "google" ? "savedGoogle" : "savedLast");
  const who = $("dg-saved-name");
  if (who) who.textContent = name ? `${name}${LANG === "ja" ? "さん" : " 님"}` : (source === "google" ? "Google" : (LANG === "ja" ? "前回のデータ" : "지난번 기록"));
  const use = $("dg-saved-use");
  if (use) use.textContent = T("savedUse");
  show(bar, true);
}
async function onSignedIn(user) {
  const mod = await getAccount();
  let prof = null;
  try { prof = await mod.loadSavedProfile(user); } catch (_) { prof = null; }
  if (prof && prof.dob && prof.time) {
    const p = paljaFromProfile(prof);
    if (p) {
      setFormFromProfile(prof);
      setSavedBar(p, prof.gender === "female" ? "female" : "male", prof.name, "google");
      state.palja = p;
      state.gender = prof.gender === "female" ? "female" : "male";
      state.name = String(prof.name || "").slice(0, 20);
      state.baseYM = nowYM();
      state.activeRank = 1;
      runResult({ scroll: false });
      const msg = $("dg-login-msg");
      if (msg) { show(msg, false); }
      return;
    }
  }
  const msg = $("dg-login-msg");
  if (msg) { msg.textContent = T("loginNoSaved"); show(msg, true); }
}
async function initLogin() {
  try {
    const mod = await getAccount();
    try {
      const sw = await import("/signin-widget.js?v=4");
      sw.resumeRedirect().then(u => { if (u) onSignedIn(u); }).catch(() => {});
    } catch (_) { /* ignore */ }
    mod.onAccountChange((u) => { if (u) onSignedIn(u); });
    mod.initAccount().then(u => { if (u) onSignedIn(u); }).catch(() => {});
    const btn = $("dg-google-btn");
    if (btn) {
      btn.addEventListener("click", async () => {
        const msg = $("dg-login-msg");
        if (msg) { msg.textContent = T("loginOpening"); show(msg, true); }
        try {
          const sw = await import("/signin-widget.js?v=4");
          const u = await sw.startGoogleSignIn();
          if (u) {
            if (msg) { msg.textContent = T("loginLoading"); show(msg, true); }
            await onSignedIn(u);
          } else if (msg) { show(msg, false); }
        } catch (e) {
          if (msg) { msg.textContent = T("loginFail"); show(msg, true); }
        }
      });
    }
  } catch (e) {
    console.warn("destiny login init skipped:", e && (e.message || e));
  }
}

/* ---------- 10) i18n 적용 ---------- */
function applyI18n() {
  document.documentElement.lang = LANG;
  document.title = T("pageTitle");
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute("content", T("pageDesc"));
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n"));
    if (v) el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n-ph"));
    if (v) el.setAttribute("placeholder", v);
  });
  /* 성별·시간 라벨처럼 label 자체가 아니라 안쪽 span에 문구가 있는 경우도 data-i18n으로 처리됨 */
  const brand = $("dg-brand");
  if (brand) { brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/"); brand.setAttribute("lang", LANG); }
  const setHref = (id, href, text) => {
    const el = $(id);
    if (!el) return;
    el.setAttribute("href", href);
    if (text != null) el.textContent = text;
  };
  setHref("dg-foot-home", LANG === "ja" ? "/ja/" : "/", T("footHome"));
  setHref("dg-foot-ja", LANG === "ja" ? "/?lang=ko" : "/ja/?lang=ja", T("footJa"));
  setHref("dg-foot-questions", LANG === "ja" ? "/questions/?lang=ja" : "/questions/", T("footQuestions"));
  setHref("dg-foot-privacy", LANG === "ja" ? "/privacy/" : "/privacy/", T("footPrivacy"));
  setHref("dg-foot-terms", "/terms/", T("footTerms"));
  setHref("dg-rel-pair", "/#pair");
  setHref("dg-rel-questions", LANG === "ja" ? "/questions/?lang=ja" : "/questions/");
  setHref("dg-rel-matching", "/matching/");
  setHref("dg-rel-ilju", LANG === "ja" ? "/ilju/?lang=ja" : "/ilju/");
  /* 결과 영역 문구 */
  if (state.result) {
    const rt = $("dg-result-title");
    if (rt) rt.textContent = state.name ? T("resultTitleName")(state.name) : T("resultTitle");
    const ml = $("dg-me-line");
    if (ml) ml.textContent = meLine();
    renderTabs();
    renderCard();
  }
  if (state.saved) setSavedBar(state.saved.palja, state.saved.gender, state.saved.name, state.saved.source);
  renderOriginSelect();
  updateLangLinks();
}

/* ---------- 11) 시작 ---------- */
function parseInitialUrl() {
  const q = new URLSearchParams(location.search);
  const p = paljaFromString(q.get("p") || "");
  if (!p) return false;
  state.palja = p;
  state.gender = q.get("g") === "f" ? "female" : "male";
  state.name = String(q.get("n") || "").slice(0, 20);
  const from = q.get("from") || "";
  state.baseYM = /^\d{4}-(0[1-9]|1[0-2])$/.test(from) ? from : nowYM();
  state.activeRank = 1;
  return true;
}
function loadLastGuest() {
  try {
    const raw = localStorage.getItem("sajuDestinyLast");
    if (!raw) return null;
    const d = JSON.parse(raw);
    const p = paljaFromString(d && d.palja);
    if (!p) return null;
    return { palja: p, gender: d.g === "f" ? "female" : "male", name: String(d.n || "").slice(0, 20) };
  } catch (_) { return null; }
}

function init() {
  setDayOptions();
  applyI18n();

  const form = $("dg-form");
  if (form) form.addEventListener("submit", submitForm);
  const yEl = $("dg-dob-y"), mSel = $("dg-dob-m");
  if (yEl) yEl.addEventListener("input", () => { yEl.value = yEl.value.replace(/[^\d]/g, "").slice(0, 4); syncDays(); });
  if (mSel) mSel.addEventListener("change", syncDays);
  const unk = $("dg-time-unknown");
  if (unk) unk.addEventListener("change", () => {
    const t = $("dg-time");
    if (t) { t.disabled = !!unk.checked; if (unk.checked) t.value = ""; }
  });

  const tabs = $("dg-tabs");
  if (tabs) { /* 탭은 renderTabs에서 개별 바인딩 */ }

  const saveBtn = $("dg-save-img");
  if (saveBtn) saveBtn.addEventListener("click", saveImage);
  const shareBtn = $("dg-share");
  if (shareBtn) shareBtn.addEventListener("click", () => shareCard(shareBtn));
  const copyBtn = $("dg-copy-link");
  if (copyBtn) copyBtn.addEventListener("click", copyResultLink);
  const retry = $("dg-retry");
  if (retry) retry.addEventListener("click", () => {
    const card = $("dg-form-card");
    if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
    const n = $("dg-name"); if (n) setTimeout(() => { try { n.focus({ preventScroll: true }); } catch (_) {} }, 420);
  });
  const savedUse = $("dg-saved-use");
  if (savedUse) savedUse.addEventListener("click", () => {
    if (!state.saved) return;
    state.palja = state.saved.palja;
    state.gender = state.saved.gender;
    state.name = state.saved.name;
    state.baseYM = nowYM();
    state.activeRank = 1;
    runResult({ scroll: true });
  });

  if (parseInitialUrl()) {
    runResult({ scroll: false });
  } else {
    const last = loadLastGuest();
    if (last) setSavedBar(last.palja, last.gender, last.name, "last");
  }
  initLogin();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
