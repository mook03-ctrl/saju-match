/* ============================================================
 * 사주매치 · 「전생 인연 풀이」 페이지 (pastlife.js v1)
 *  - /pastlife/ : 두 사람의 이름(별명)과 생년월일만 넣으면
 *    전생에 어떤 사이였는지(주역할 · 인연의 결 · 지금 궁합)를 카드로 보여 준다.
 *  - 계산은 pastlife-calc.js(순수 모듈), 문구는 pastlife-data.js.
 *  - 같은 입력 → 늘 같은 답. 결과 링크(?a=토큰&b=토큰)로 다시 열면 같은 카드.
 *  - 생년월일은 토큰(1900년부터 지난 날수의 36진수)으로 바꿔 링크에 담는다.
 * ============================================================ */

import {
  ELEMENTS_KR, ELEMENT_HAN, isValidDate, dateToToken, dateFromToken,
  pastlifeResult, seedIndex
} from "./pastlife-calc.js?v=3";
import { ROLES, ROLE_CAST, BONDS, TIES, tieKeyFor, TEN_GOD_LABEL } from "./pastlife-data.js?v=2";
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
  for (const l of nav) if (/^ja([-_]|$)/i.test(String(l))) return "ja";
  return "ko";
}
let LANG = detectLang();

const I18N = {
  ko: {
    pageTitle: "전생 인연 풀이 — 전생에 우리는 어떤 사이였을까 | 사주 매치",
    kicker: "전생으로 거슬러 올라가는 인연",
    h1: "전생 인연 풀이",
    lead: "두 사람의 생년월일만 넣으면, 전생에 어떤 사이였는지 바로 풀어 드려요. 태어난 날의 두 글자(일주)만으로 보는 재미 카드 — 결과 링크로 친구에게 바로 이어 보세요.",
    heroSub: "가입비 없음 · Google 로그인 무료 · 결과 링크로 친구에게 바로 보여 주기",
    formTitle: "두 사람 생년월일 넣기",
    meTag: "나",
    youTag: "상대",
    meHint: "생년월일만 알면 돼요",
    youHint: "이름은 비워도 돼요",
    nameLabel: "이름 또는 별명",
    namePhMe: "예: 현묵 (비워도 돼요)",
    namePhYou: "예: 지현 (비워도 돼요)",
    dobLabel: "생년월일",
    submit: "전생 인연 풀이 보기",
    savedLabel: "Google 로그인 정보로 내 쪽 채우기",
    savedUse: "채우기",
    googleBtn: "Google로 로그인해 저장된 내 사주 채우기",
    inputNote: "입력한 생년월일은 이 브라우저 안에서 계산에만 쓰여요. 공유 링크에는 생년월일 원문 대신 짧은 코드와 이름만 담겨요.",
    errDateA: "내 생년월일을 정확히 입력해 주세요.",
    errDateB: "상대의 생년월일을 정확히 입력해 주세요.",
    loginOpening: "Google 로그인 창을 여는 중…",
    loginLoading: "로그인했어요. 저장된 내 사주를 불러오는 중…",
    loginNoSaved: "저장된 사주 정보가 없어요. 아래에 생년월일을 직접 입력해 주세요.",
    loginFail: "Google 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
    savedFilled: "저장된 내 사주로 내 쪽을 채웠어요. 상대 생년월일만 넣어 주세요.",
    shareBtn: "공유하기",
    copyLink: "링크 복사",
    saveImg: "이미지 저장",
    retry: "다시 하기",
    shareOpened: "공유 창을 열었어요.",
    copiedLink: "링크를 복사했어요. 친구에게 보내 보세요.",
    copiedText: "결과를 복사했어요.",
    copyFail: "복사가 안 됐어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
    imgSaving: "카드 이미지를 만드는 중…",
    imgSaved: "카드 이미지를 저장했어요.",
    imgFail: "이미지 저장이 안 돼요. 화면을 캡처해 주세요.",
    cardKicker: "전생 인연 풀이",
    cardLead: "전생의 우리는 —",
    evidenceLabel: "근거",
    roleLabel: "역할",
    roleMapAria: "전생 역할",
    nowLabel: "지금 궁합",
    cardLegend: "이 풀이는 두 사람의 일주(태어난 날의 두 글자)만으로 봐요. 같은 생일이면 언제나 같은 전생이 나와요.",
    defaultA: "나",
    defaultB: "상대",
    relatedTitle: "다른 메뉴로 이어서 보기",
    relPair: "나와 상대방 궁합 보기", relPairSub: "두 사람 사주를 겹쳐 자세히 보기",
    relIlju: "나와 찰떡인 사주 TOP 5", relIljuSub: "내 사주와 가장 잘 맞는 5가지 사주 유형 보기",
    relQuestions: "운명의 질문", relQuestionsSub: "사주·궁합·여행 짧은 Q&A 게시판",
    relMatching: "운명의 사랑 매칭", relMatchingSub: "궁합 높은 인연을 카드로 만나 보기",
    relDestiny: "운명이 이끄는 여행", relDestinySub: "인연이 오는 달과 그 달의 여행지 카드",
    relInvite: "궁합 초대장", relInviteSub: "생일만 넣고 확인하는 양방향 궁합 초대",
    aboutTitle: "전생 인연 풀이는 이렇게 봐요",
    aboutP1: "사주에서 태어난 날의 천간과 지지, 두 글자를 일주(日柱)라고 해요. 전생 인연 풀이는 두 사람의 일간(천간)이 어떤 십성 관계인지, 일지(지지)가 어떤 합·충·형으로 얽혀 있는지만으로 전생의 관계를 풀어요.",
    aboutL1: "일간 십성 — 재성은 스승과 제자, 관성은 군신·상사와 부하, 인성은 은인(어머니 같은), 식상은 가르쳐 준 제자, 비견·겁재는 쌍둥이 같은 동반자나 의형제 라이벌로 이어요. 두 사람 중 누가 어느 역할이었는지도 결과 카드에 나와요.",
    aboutL2: "일지 관계 — 육합은 부부·연인, 삼합은 한 배를 탄 동료, 충은 애증의 원수, 형은 서로 괴롭힌 인연, 그 밖에는 스쳐 지나간 인연이나 같은 배를 탄 객으로 이어요.",
    aboutL3: "같은 이름·생일을 넣으면 언제나 같은 결과가 나오고, 결과 링크를 다시 열어도 같은 카드가 보여요. 전생 관계는 태어난 날짜만으로 정해져 시각은 받지 않아요.",
    disclaimer: "전생 인연 풀이는 전통 상징 체계에 기반한 재미·공유용 콘텐츠예요. 사람이나 관계를 단정하지 않고, 실제 인연은 지금 서로의 마음으로 만들어 가는 거예요.",
    footHome: "사주매치 홈", footPrivacy: "개인정보처리방침", footTerms: "이용약관",
    monthPh: "월", dayPh: "일", monthUnit: "월", dayUnit: "일"
  },
  ja: {
    pageTitle: "前世のご縁 — 前世の二人はどんな間柄だった？ | 四柱推命マッチ",
    kicker: "前世へさかのぼるご縁",
    h1: "前世のご縁",
    lead: "二人の生年月日を入れるだけで、前世にどんな間柄だったかをすぐに読み解きます。生まれた日の二文字（日柱）だけで見るお楽しみカード — 結果リンクで友だちにそのまま見せられます。",
    heroSub: "登録料なし・Googleログインで無料 ／ 結果リンクで友だちにそのまま見せられる",
    formTitle: "二人の生年月日を入れる",
    meTag: "あなた",
    youTag: "お相手",
    meHint: "生年月日だけでOK",
    youHint: "名前は空欄でもOK",
    nameLabel: "名前またはニックネーム",
    namePhMe: "例：あなた（空欄でもOK）",
    namePhYou: "例：お相手（空欄でもOK）",
    dobLabel: "生年月日",
    submit: "前世のご縁を見る",
    savedLabel: "Googleログインの情報で自分の欄を埋める",
    savedUse: "埋める",
    googleBtn: "Googleでログインして保存した四柱で埋める",
    inputNote: "入力した生年月日はこのブラウザの中だけで計算に使われます。共有リンクに載るのは、生年月日の代わりの短いコードと名前だけです。",
    errDateA: "あなたの生年月日を正しく入力してください。",
    errDateB: "お相手の生年月日を正しく入力してください。",
    loginOpening: "Googleのログイン画面を開いています…",
    loginLoading: "ログインしました。保存した四柱を読み込んでいます…",
    loginNoSaved: "保存された四柱の情報がありません。下に生年月日を直接入力してください。",
    loginFail: "Googleログインに失敗しました。しばらくしてからもう一度お試しください。",
    savedFilled: "保存された四柱で自分の欄を埋めました。お相手の生年月日だけ入れてください。",
    shareBtn: "シェア",
    copyLink: "リンクをコピー",
    saveImg: "画像で保存",
    retry: "もう一度",
    shareOpened: "シェア画面を開きました。",
    copiedLink: "リンクをコピーしました。友だちに送ってみてください。",
    copiedText: "結果をコピーしました。",
    copyFail: "コピーできませんでした。アドレス欄のURLを長押ししてコピーしてください。",
    imgSaving: "カード画像を作成中…",
    imgSaved: "カード画像を保存しました。",
    imgFail: "画像を保存できませんでした。画面のスクリーンショットをお使いください。",
    cardKicker: "前世のご縁",
    cardLead: "前世の二人は —",
    evidenceLabel: "根拠",
    roleLabel: "役割",
    roleMapAria: "前世の役割",
    nowLabel: "今の相性",
    cardLegend: "この解釈は二人の日柱（生まれた日の二文字）だけで読みます。同じ誕生日なら、いつも同じ前世が現れます。",
    defaultA: "あなた",
    defaultB: "お相手",
    relatedTitle: "ほかのメニューにもどる",
    relPair: "お相手との相性を見る", relPairSub: "二人の四柱を重ねてくわしく",
    relIlju: "私と相性ぴったりの四柱 TOP 5", relIljuSub: "あなたの四柱と最も相性のいい日柱5選を見る",
    relQuestions: "運命の質問", relQuestionsSub: "四柱・相性・旅行の短いQ&A掲示板",
    relMatching: "運命の恋マッチング", relMatchingSub: "相性のいいご縁をカードで見る",
    relDestiny: "運命が導く旅", relDestinySub: "ご縁の月とその月に訪れたい街",
    relInvite: "相性の招待状", relInviteSub: "リンクを送るだけの両方向・ご縁占い",
    aboutTitle: "前世のご縁の読み方",
    aboutP1: "四柱推命では、生まれた日の十干と十二支の二文字を「日柱」と呼びます。前世のご縁は、二人の日干がどの通変星（十神）の関係か、日支がどの合・沖・刑で結ばれているかだけで読み解きます。",
    aboutL1: "日干の通変星 — 財星は師匠と弟子、官星は君主と臣下・上司と部下、印星は恩人（母のような）、食傷は教えを授けた弟子、比肩・劫財は双子のような相棒や義兄弟にしてライバルにつながります。二人のうち誰がどちらの役だったかも結果カードに表示されます。",
    aboutL2: "日支の関係 — 六合は夫婦・恋人、三合は同じ舟に乗る仲間、沖は愛憎の宿敵、刑は互いに困らせ合った間柄、それ以外はすれ違ったご縁や同じ舟に乗った旅人になります。",
    aboutL3: "同じ名前・誕生日でいつも同じ結果になり、結果リンクを開き直しても同じカードが表示されます。前世の関係は生まれた日付だけで決まるので、時刻は伺いません。",
    disclaimer: "前世のご縁は伝統的な象徴体系にもとづく娯楽・共有用のコンテンツです。人や関係を決めつけるものではなく、実際のご縁は今の二人の気持ちで育てていくものです。",
    footHome: "四柱推命マッチ トップ", footPrivacy: "プライバシーポリシー", footTerms: "利用規約",
    monthPh: "月", dayPh: "日", monthUnit: "月", dayUnit: "日"
  }
};
const T = (key) => (I18N[LANG] && I18N[LANG][key] != null ? I18N[LANG][key] : I18N.ko[key] || "");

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
  const el = $("pl-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* 한국어 조사 — 이름 끝 받침에 따라 은/는 · 이/가 · 을/를 · 과/와 · 아/야 */
function hasBatchim(word) {
  const w = String(word || "").trim();
  if (!w) return false;
  const code = w.charCodeAt(w.length - 1);
  if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 !== 0;
  return false;
}
const JOSA_PAIRS = { "는": ["는", "은"], "가": ["가", "이"], "를": ["를", "을"], "와": ["와", "과"], "야": ["야", "아"] };
function fillTpl(tpl, names, lang) {
  const s = String(tpl || "");
  if (lang === "ja") {
    return s.replace(/\{([ABYM])\}/g, (_, w) => names[w]);
  }
  return s.replace(/\{([ABYM])\}([는가를와야])?/g, (_, w, josa) => {
    const name = names[w];
    if (!josa) return name;
    const pair = JOSA_PAIRS[josa] || [josa, josa];
    return name + (hasBatchim(name) ? pair[1] : pair[0]);
  });
}

/* 날짜 입력값 검증 → "YYYY-MM-DD" */
function readDob(prefix) {
  const yEl = $(`pl-y-${prefix}`), mEl = $(`pl-m-${prefix}`), dEl = $(`pl-d-${prefix}`);
  if (!yEl || !mEl || !dEl) return "";
  const y = String(yEl.value || "").trim();
  const m = String(mEl.value || "").trim();
  const d = String(dEl.value || "").trim();
  if (!/^\d{4}$/.test(y) || !m || !d) return "";
  const dob = `${y}-${String(Number(m)).padStart(2, "0")}-${String(Number(d)).padStart(2, "0")}`;
  return isValidDate(dob) ? dob : "";
}
function buildDateOptions() {
  const mHtml = `<option value="">${esc(T("monthPh"))}</option>` +
    Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}${esc(T("monthUnit"))}</option>`).join("");
  document.querySelectorAll("select.pl-month").forEach((sel) => {
    const cur = sel.value;
    sel.innerHTML = mHtml;
    if (cur) sel.value = cur;
  });
  document.querySelectorAll("select.pl-day").forEach((sel) => {
    syncDays(sel);
  });
}
function syncDays(dEl) {
  if (!dEl) return;
  const prefix = dEl.getAttribute("data-prefix");
  const yEl = $(`pl-y-${prefix}`), mEl = $(`pl-m-${prefix}`);
  const m = Number((mEl && mEl.value) || 0);
  const y = Number((yEl && yEl.value) || 0);
  const max = m ? new Date(Date.UTC(y || 2024, m, 0)).getUTCDate() : 31;
  const cur = dEl.value;
  let html = `<option value="">${esc(T("dayPh"))}</option>`;
  for (let i = 1; i <= max; i++) html += `<option value="${i}">${i}${esc(T("dayUnit"))}</option>`;
  dEl.innerHTML = html;
  if (cur && Number(cur) <= max) dEl.value = cur;
}
function setDobInputs(prefix, dob) {
  const yEl = $(`pl-y-${prefix}`), mEl = $(`pl-m-${prefix}`), dEl = $(`pl-d-${prefix}`);
  if (!yEl || !mEl || !dEl || !dob) return;
  const [y, m, d] = dob.split("-");
  yEl.value = y;
  mEl.value = String(Number(m));
  syncDays(dEl);
  dEl.value = String(Number(d));
}

/* ---------- 3) 상태·URL ---------- */
const state = {
  result: null,
  aName: "",
  bName: "",
  aDob: "",
  bDob: "",
  userAction: false,
  hasUrlResult: false
};

function qParams() { return new URLSearchParams(location.search); }
function buildParams(dobs, names, lang) {
  const p = new URLSearchParams();
  p.set("a", dateToToken(dobs.a));
  p.set("b", dateToToken(dobs.b));
  if (names.a) p.set("na", names.a);
  if (names.b) p.set("nb", names.b);
  if (lang === "ja") p.set("lang", "ja");
  return p.toString();
}
function shareUrl() {
  if (!state.aDob || !state.bDob) return `${location.origin}/pastlife/`;
  return `${location.origin}/pastlife/?${buildParams({ a: state.aDob, b: state.bDob }, { a: state.aName, b: state.bName }, LANG)}`;
}
function syncUrl() {
  if (!state.aDob || !state.bDob) return;
  try {
    history.replaceState(null, "", `${location.pathname}?${buildParams({ a: state.aDob, b: state.bDob }, { a: state.aName, b: state.bName }, LANG)}`);
  } catch (_) { /* ignore */ }
}
function updateLangLinks() {
  document.querySelectorAll("[data-lang-link]").forEach((a) => {
    const l = a.getAttribute("data-lang-link");
    const p = new URLSearchParams();
    if (state.aDob && state.bDob) {
      p.set("a", dateToToken(state.aDob));
      p.set("b", dateToToken(state.bDob));
      if (state.aName) p.set("na", state.aName);
      if (state.bName) p.set("nb", state.bName);
    }
    p.set("lang", l);
    a.setAttribute("href", `${location.pathname}?${p.toString()}`);
    if (l === LANG) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

/* ---------- 4) i18n 적용 ---------- */
function resultDocTitle() {
  if (!state.result) return T("pageTitle");
  const roleTitle = (ROLES[state.result.roleKey] && ROLES[state.result.roleKey].title[LANG]) || "";
  if (LANG === "ja") return `前世の二人は${roleTitle} — 前世のご縁 | 四柱推命マッチ`;
  return `전생의 우리는 ${roleTitle} — 전생 인연 풀이 | 사주 매치`;
}
function applyI18n() {
  document.documentElement.lang = LANG;
  document.title = state.result ? resultDocTitle() : T("pageTitle");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.getAttribute("data-i18n");
    const v = T(k);
    if (v) el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n-ph"));
    if (v) el.setAttribute("placeholder", v);
  });
  const brand = $("pl-brand");
  if (brand) { brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/"); brand.setAttribute("lang", LANG); }
  const footHome = $("pl-foot-home");
  if (footHome) footHome.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
  const footJa = $("pl-foot-ja");
  if (footJa) {
    footJa.setAttribute("href", LANG === "ja" ? "/" : "/ja/");
    footJa.textContent = LANG === "ja" ? "한국어ページ" : "日本語ページ";
  }
  const qLinks = $("pl-link-questions");
  if (qLinks) qLinks.setAttribute("href", LANG === "ja" ? "/questions/?lang=ja" : "/questions/");
  const iLinks = $("pl-link-ilju");
  if (iLinks) iLinks.setAttribute("href", LANG === "ja" ? "/ilju/?lang=ja" : "/ilju/");
  const dLinks = $("pl-link-destiny");
  if (dLinks) dLinks.setAttribute("href", LANG === "ja" ? "/destiny/?lang=ja" : "/destiny/");
  const vLinks = $("pl-link-invite");
  if (vLinks) vLinks.setAttribute("href", LANG === "ja" ? "/invite/?lang=ja" : "/invite/");
  updateLangLinks();
}

/* ---------- 5) 결과 카드 렌더 ---------- */
function namesFor(result) {
  return {
    A: result.a.name || T("defaultA"),
    B: result.b.name || T("defaultB")
  };
}
function iljuSub(ilju) {
  const item = ilju.item;
  if (LANG === "ja") return item ? item.yomi : "";
  return item ? `${item.ko}일주` : "";
}
function pickFrom(arr, aHanja, bHanja, salt) {
  if (!Array.isArray(arr) || !arr.length) return "";
  return arr[seedIndex(aHanja, bHanja, salt, arr.length)];
}

/* 두 사람 중 누가 어느 역할이었는지 — 배지 글자와 근거 한 줄 */
function castFor(res) {
  const cast = res && res.cast;
  const def = cast && ROLE_CAST[res.roleKey];
  if (!cast || !def) return null;
  const label = (k) => {
    const o = def.labels && def.labels[k];
    return o ? (o[LANG] || o.ko) : "";
  };
  const names = namesFor(res);
  const ha = res.a.ilju.hanja, hb = res.b.ilju.hanja;
  const tg = res.tenGod;
  const SA = LANG === "ja" ? `${ha[0]}(${ELEMENT_HAN[tg.myEl] || tg.myEl})` : `${ha[0]}(${tg.myEl})`;
  const SB = LANG === "ja" ? `${hb[0]}(${ELEMENT_HAN[tg.otherEl] || tg.otherEl})` : `${hb[0]}(${tg.otherEl})`;
  const fill = { ...names, Y: tg.myYy === "양" ? names.A : names.B, M: tg.myYy === "음" ? names.A : names.B };
  const tpl = (def.reason && (def.reason[LANG] || def.reason.ko)) || "";
  const aLabel = label(cast.a), bLabel = label(cast.b);
  const same = !!(def.same || aLabel === bLabel);
  const reason = fillTpl(tpl, fill, LANG).replace(/\{SA\}/g, SA).replace(/\{SB\}/g, SB);
  return { aLabel, bLabel, same, reason };
}

function renderCard() {
  const card = $("pl-card");
  const res = state.result;
  if (!card || !res) return;
  const ha = res.a.ilju.hanja, hb = res.b.ilju.hanja;
  const names = namesFor(res);
  const role = ROLES[res.roleKey];
  const bond = BONDS[res.bondKey];
  const tg = res.tenGod;

  const roleTitle = role.title[LANG] || role.title.ko;
  const scene = pickFrom(role.scenes[LANG] || role.scenes.ko, ha, hb, `${res.roleKey}-scene`);
  const bondLine = pickFrom(bond.lines[LANG] || bond.lines.ko, ha, hb, `${res.bondKey}-line`);
  const punch = pickFrom(role.punches[LANG] || role.punches.ko, ha, hb, `${res.roleKey}-punch`);

  const line1 = fillTpl(scene, names, LANG);
  const line2 = fillTpl(bondLine, names, LANG);
  const line3 = fillTpl(punch, names, LANG);

  const tgLabel = TEN_GOD_LABEL[LANG] || TEN_GOD_LABEL.ko;
  const elA = LANG === "ja" ? (ELEMENT_HAN[tg.myEl] || tg.myEl) : tg.myEl;
  const elB = LANG === "ja" ? (ELEMENT_HAN[tg.otherEl] || tg.otherEl) : tg.otherEl;
  const evidence = LANG === "ja"
    ? `日干 ${ha[0]}(${elA}) → ${hb[0]}(${elB}) は${tgLabel[tg.category]}（${tgLabel[tg.exact]}）・日支 ${ha[1]}–${hb[1]} は${bond.evidence.ja}`
    : `일간 ${ha[0]}(${elA}) → ${hb[0]}(${elB}) = ${tgLabel[tg.category]}(${tgLabel[tg.exact]}) · 일지 ${ha[1]}–${hb[1]} = ${bond.evidence.ko}`;

  const cast = castFor(res);
  const castHtml = cast ? `
      <div class="pl-role-map" role="group" aria-label="${esc(T("roleMapAria"))}">
        <div class="pl-role-cell is-a"><span class="pl-role-from"><b class="pl-role-who">${esc(names.A)}</b><span class="pl-role-to" aria-hidden="true">→</span></span><span class="pl-role-what">${esc(cast.aLabel)}</span></div>
        <span class="pl-role-mid" aria-hidden="true">${cast.same ? "＝" : "⇄"}</span>
        <div class="pl-role-cell is-b"><span class="pl-role-from"><b class="pl-role-who">${esc(names.B)}</b><span class="pl-role-to" aria-hidden="true">→</span></span><span class="pl-role-what">${esc(cast.bLabel)}</span></div>
      </div>` : "";
  const castEvidenceHtml = cast ? `<span class="pl-evidence-role"><em>${esc(T("roleLabel"))}</em>${esc(cast.reason)}</span>` : "";

  const chipRole = LANG === "ja"
    ? `${TEN_GOD_LABEL.ja[tg.category]}・${tgLabel[tg.exact]}`
    : `${tgLabel[tg.category]} · ${tgLabel[tg.exact]}`;
  const chipBond = bond.chip[LANG] || bond.chip.ko;

  const score = res.compat ? res.compat.overall : null;
  const tieTpl = TIES[tieKeyFor(score == null ? 50 : score)][LANG] || TIES.mid.ko;
  const tieText = tieTpl.replace("{score}", String(score == null ? "-" : score));
  const tieParts = tieText.split(" — ");
  const tieHead = tieParts.shift();
  const tieBody = tieParts.join(" — ");

  card.innerHTML = `
    <div class="pl-card-top">
      <p class="pl-card-kicker">${esc(T("cardKicker"))}</p>
      <p class="pl-card-lead">${esc(T("cardLead"))}</p>
      <h2 class="pl-result-title">${esc(roleTitle)}</h2>
      ${castHtml}
      <p class="pl-card-names">
        <span class="pl-person-name"><b>${esc(names.A)}</b><span class="pl-ilju">${esc(ha)}<small>${esc(iljuSub(res.a.ilju))}</small></span></span>
        <span class="pl-name-x" aria-hidden="true">×</span>
        <span class="pl-person-name"><b>${esc(names.B)}</b><span class="pl-ilju">${esc(hb)}<small>${esc(iljuSub(res.b.ilju))}</small></span></span>
      </p>
      <div class="pl-chips">
        <span class="pl-chip is-role">${esc(chipRole)}</span>
        <span class="pl-chip is-bond">${esc(chipBond)}</span>
      </div>
    </div>
    <div class="pl-story">
      <p>${esc(line1)}</p>
      <p>${esc(line2)}</p>
      <p>${esc(line3)}</p>
    </div>
    <p class="pl-evidence"><b>${esc(T("evidenceLabel"))}</b><span class="pl-evidence-body"><span>${esc(evidence)}</span>${castEvidenceHtml}</span></p>
    <div class="pl-now">
      <p class="pl-now-head"><b>${esc(tieHead || T("nowLabel"))}</b></p>
      <p class="pl-now-text">${esc(tieBody)}</p>
    </div>
    <p class="pl-card-legend">${esc(T("cardLegend"))}</p>
    <p class="pl-card-url">saju-match.com/pastlife</p>`;
}

function resultText() {
  const res = state.result;
  if (!res) return "";
  const ha = res.a.ilju.hanja, hb = res.b.ilju.hanja;
  const names = namesFor(res);
  const role = ROLES[res.roleKey];
  const bond = BONDS[res.bondKey];
  const tg = res.tenGod;
  const tgLabel = TEN_GOD_LABEL[LANG] || TEN_GOD_LABEL.ko;
  const roleTitle = role.title[LANG] || role.title.ko;
  const cast = castFor(res);
  const scene = fillTpl(pickFrom(role.scenes[LANG] || role.scenes.ko, ha, hb, `${res.roleKey}-scene`), names, LANG);
  const bondLine = fillTpl(pickFrom(bond.lines[LANG] || bond.lines.ko, ha, hb, `${res.bondKey}-line`), names, LANG);
  const punch = fillTpl(pickFrom(role.punches[LANG] || role.punches.ko, ha, hb, `${res.roleKey}-punch`), names, LANG);
  const score = res.compat ? res.compat.overall : null;
  const tieText = (TIES[tieKeyFor(score == null ? 50 : score)][LANG] || TIES.mid.ko).replace("{score}", String(score == null ? "-" : score));
  const lines = [];
  lines.push(LANG === "ja"
    ? `🔮 前世の二人は — ${roleTitle}（${names.A} ${ha} × ${names.B} ${hb}）`
    : `🔮 전생의 우리는 — ${roleTitle} (${names.A} ${ha} × ${names.B} ${hb})`);
  if (cast) lines.push(LANG === "ja"
    ? `👤 役割: ${names.A} → ${cast.aLabel} ／ ${names.B} → ${cast.bLabel}`
    : `👤 역할: ${names.A} → ${cast.aLabel} · ${names.B} → ${cast.bLabel}`);
  lines.push("");
  lines.push(scene);
  lines.push(bondLine);
  lines.push(punch);
  lines.push("");
  lines.push(LANG === "ja"
    ? `根拠: 日干 ${ha[0]}→${hb[0]} は${tgLabel[tg.category]}（${tgLabel[tg.exact]}）・日支 ${bond.evidence.ja}`
    : `근거: 일간 ${ha[0]}→${hb[0]} = ${tgLabel[tg.category]}(${tgLabel[tg.exact]}) · 일지 ${bond.evidence.ko}`);
  if (cast) lines.push(`${T("roleLabel")}: ${cast.reason}`);
  lines.push(tieText);
  lines.push("");
  lines.push(shareUrl());
  return lines.join("\n");
}

function showResult({ scroll = true } = {}) {
  if (!state.result) return;
  renderCard();
  const sec = $("pl-result-section");
  show(sec, true);
  applyI18n();
  syncUrl();
  updateLangLinks();
  if (scroll && sec && sec.scrollIntoView) {
    try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { sec.scrollIntoView(); }
  }
}

/* ---------- 6) 폼 제출 ---------- */
function clearError() { show($("pl-form-error"), false); }
function submitForm() {
  clearError();
  const err = $("pl-form-error");
  const aDob = readDob("a");
  if (!aDob) { err.textContent = T("errDateA"); show(err, true); return; }
  const bDob = readDob("b");
  if (!bDob) { err.textContent = T("errDateB"); show(err, true); return; }
  const aName = ($("pl-name-a").value || "").trim().slice(0, 16);
  const bName = ($("pl-name-b").value || "").trim().slice(0, 16);
  const res = pastlifeResult({ name: aName, dob: aDob }, { name: bName, dob: bDob });
  if (!res) { err.textContent = T("errDateA"); show(err, true); return; }
  state.userAction = true;
  state.aDob = aDob; state.bDob = bDob;
  state.aName = aName; state.bName = bName;
  state.result = res;
  // 검색 히스토리 저장(공통 로거) — 전생 인연 풀이는 시각·성을 받지 않아 내 쪽 생년월일 1건만 남긴다
  logSajuSearch({ name: aName, dob: aDob, time: "", gender: "", source: "pastlife", lang: LANG });
  showResult({ scroll: true });
}

/* ---------- 7) 공유 · 이미지 저장 · 다시 하기 ---------- */
async function copyText(text, okMsg) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      toast(okMsg); return true;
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
    return ok;
  } catch (_) {
    toast(T("copyFail"));
    return false;
  }
}

function fileNameSafe(s) { return String(s || "").replace(/[\\/:*?"<>|]+/g, "").trim(); }
function cardFileName() {
  const base = `${state.aName || "me"}_${state.bName || "you"}_saju-match_pastlife`;
  return fileNameSafe(base).slice(0, 60) + ".png";
}
async function makeCardBlob() {
  const card = $("pl-card");
  if (!card || typeof html2canvas !== "function") return null;
  const canvas = await html2canvas(card, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
  return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

let savingImg = false;
async function saveImage() {
  if (savingImg) return;
  if (typeof html2canvas !== "function") { toast(T("imgFail")); return; }
  const btn = $("pl-save-img");
  savingImg = true;
  if (btn) btn.disabled = true;
  toast(T("imgSaving"));
  try {
    const blob = await makeCardBlob();
    if (!blob) throw new Error("no blob");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = cardFileName();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(T("imgSaved"));
  } catch (_) {
    toast(T("imgFail"));
  } finally {
    savingImg = false;
    if (btn) btn.disabled = false;
  }
}

let sharing = false;
async function shareNative() {
  if (sharing || !state.result) return;
  const btn = $("pl-share-btn");
  sharing = true;
  if (btn) btn.disabled = true;
  const text = resultText();
  const url = shareUrl();
  const title = state.result ? (LANG === "ja" ? "前世のご縁" : "전생 인연 풀이") : T("pageTitle");
  try {
    if (navigator.share) {
      // 모바일: 카드 이미지를 함께 Sharing Sheet 로 넘긴다 (가능할 때만)
      if (navigator.canShare && typeof html2canvas === "function") {
        try {
          const blob = await makeCardBlob();
          if (blob) {
            const file = new File([blob], cardFileName(), { type: "image/png" });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title, text });
              toast(T("shareOpened"));
              return;
            }
          }
        } catch (e) {
          if (e && e.name === "AbortError") return;
          /* 이미지 공유가 안 되면 아래 글자 공유로 넘어간다 */
        }
      }
      try {
        await navigator.share({ title, text, url });
        toast(T("shareOpened"));
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    // 데스크톱 등 네이티브 공유가 없으면 결과 글+링크 복사
    await copyText(text, T("copiedText"));
  } catch (_) {
    await copyText(text, T("copiedText"));
  } finally {
    sharing = false;
    if (btn) btn.disabled = false;
  }
}

function retry() {
  show($("pl-result-section"), false);
  state.result = null;
  state.aDob = ""; state.bDob = "";
  state.aName = ""; state.bName = "";
  try {
    history.replaceState(null, "", location.pathname + (LANG === "ja" ? "?lang=ja" : ""));
  } catch (_) { /* ignore */ }
  updateLangLinks();
  document.title = T("pageTitle");
  const card = $("pl-input-card");
  if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
  const y = $("pl-y-a");
  if (y) { try { y.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}

/* ---------- 8) Google 로그인(기존 account.js 재사용 · 보너스) ---------- */
let accountMod = null;
async function loadAccount() {
  if (accountMod) return accountMod;
  accountMod = await import("/account.js?v=4");
  return accountMod;
}
function setLoginMsg(msg, isError) {
  const el = $("pl-login-msg");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("is-error", !!isError);
  el.classList.toggle("hidden", !msg);
}
function fillMySideFromProfile(profile) {
  if (!profile) return false;
  if (profile.name && !$("pl-name-a").value) $("pl-name-a").value = String(profile.name).slice(0, 16);
  if (profile.dob && isValidDate(profile.dob) && !readDob("a")) setDobInputs("a", profile.dob);
  return !!(profile.dob && isValidDate(profile.dob));
}
async function useSavedProfile(user, { auto } = {}) {
  if (!user) return false;
  const mod = await loadAccount();
  let profile = null;
  try { profile = await mod.loadSavedProfile(user); } catch (_) { profile = null; }
  if (!profile || !profile.dob || !isValidDate(profile.dob)) return false;
  const bar = $("pl-saved");
  if (bar) {
    if ($("pl-saved-name")) $("pl-saved-name").textContent = profile.name || (LANG === "ja" ? "会員" : "회원");
    if ($("pl-saved-meta")) $("pl-saved-meta").textContent = `(${profile.dob})`;
    show(bar, true);
  }
  if (auto && !state.userAction && !state.hasUrlResult) {
    if (fillMySideFromProfile(profile)) toast(T("savedFilled"));
  }
  return true;
}
function initAuth() {
  const btn = $("pl-google-btn");
  if (btn) {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const label = $("pl-google-label");
      const old = label ? label.textContent : "";
      btn.disabled = true;
      if (label) label.textContent = T("loginOpening");
      setLoginMsg(T("loginOpening"), false);
      try {
        const sw = await import("/signin-widget.js?v=4");
        const user = await sw.startGoogleSignIn();
        if (!user) return; // 같은 탭 redirect 로 이동 중
        setLoginMsg(T("loginLoading"), false);
        const ok = await useSavedProfile(user, { auto: true });
        if (ok) setLoginMsg("", false);
        else setLoginMsg(T("loginNoSaved"), false);
      } catch (_) {
        setLoginMsg(T("loginFail"), true);
      } finally {
        btn.disabled = false;
        if (label) label.textContent = T("googleBtn") || old;
      }
    });
  }
  const savedUse = $("pl-saved-use");
  if (savedUse) {
    savedUse.addEventListener("click", async () => {
      try {
        const mod = await loadAccount();
        const user = mod.getCurrentUser();
        if (!user) return;
        const profile = await mod.loadSavedProfile(user);
        if (profile && fillMySideFromProfile(profile)) {
          toast(T("savedFilled"));
          const y = $("pl-y-b");
          if (y) { try { y.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
        }
      } catch (_) { /* ignore */ }
    });
  }
  loadAccount().then((mod) => {
    try {
      mod.onAccountChange((user) => {
        if (user) useSavedProfile(user, { auto: true }).catch(() => {});
      });
    } catch (_) { /* ignore */ }
  }).catch(() => { /* Firebase를 못 불러와도 로컬 계산은 그대로 동작 */ });
}

/* ---------- 9) 초기화 ---------- */
function init() {
  buildDateOptions();
  applyI18n();

  // 월·연도가 바뀌면 그 달의 일수에 맞춰 일 옵션 갱신
  ["a", "b"].forEach((prefix) => {
    const yE = $(`pl-y-${prefix}`), mE = $(`pl-m-${prefix}`), dE = $(`pl-d-${prefix}`);
    if (!yE || !mE || !dE) return;
    const upd = () => syncDays(dE);
    mE.addEventListener("change", upd);
    yE.addEventListener("input", upd);
  });

  const form = $("pl-form");
  if (form) form.addEventListener("submit", (e) => { e.preventDefault(); submitForm(); });

  if ($("pl-share-btn")) $("pl-share-btn").addEventListener("click", shareNative);
  if ($("pl-copy-link")) $("pl-copy-link").addEventListener("click", () => copyText(shareUrl(), T("copiedLink")));
  if ($("pl-save-img")) $("pl-save-img").addEventListener("click", saveImage);
  if ($("pl-retry")) $("pl-retry").addEventListener("click", retry);

  // 결과 링크(?a=토큰&b=토큰)로 다시 열면 같은 결과 — 이름이 있으면 이름까지 그대로.
  const q = qParams();
  const aDob = dateFromToken(q.get("a"));
  const bDob = dateFromToken(q.get("b"));
  if (aDob && bDob) {
    const aName = (q.get("na") || "").trim().slice(0, 16);
    const bName = (q.get("nb") || "").trim().slice(0, 16);
    const res = pastlifeResult({ name: aName, dob: aDob }, { name: bName, dob: bDob });
    if (res) {
      state.hasUrlResult = true;
      state.aDob = aDob; state.bDob = bDob;
      state.aName = aName; state.bName = bName;
      state.result = res;
      // 폼에도 채워 둔다 — 이름·날짜를 바꿔 다시 볼 수 있게
      if ($("pl-name-a")) $("pl-name-a").value = aName;
      if ($("pl-name-b")) $("pl-name-b").value = bName;
      setDobInputs("a", aDob);
      setDobInputs("b", bDob);
      showResult({ scroll: false });
    }
  }

  initAuth();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
