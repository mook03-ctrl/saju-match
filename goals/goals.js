/* ============================================================
 * 사주매치 · 「2027 꼭 될 목표 잡기」/「2027年 叶いやすい目標」 (/goals/) — goals.js v3
 *  - 입력(이름·성별·생년월일·시간/모름) → buildGoals2027() → TOP 3 처방전 + WORST 3(개운법·8위 면죄부) + 10개 목표 카드.
 *  - 결과는 URL에 사주 글자(p)만 담는다(생년월일·시각 원문은 담지 않는다). ?lang=ko/ja.
 *  - 저장된 사주: Google 로그인(account.js) · 지난번 입력(localStorage) 재사용.
 * ============================================================ */

import {
  buildGoals2027, paljaFromBirth, paljaString, paljaFromString
} from "./goals-core.js?v=3";
import { copyText } from "/saju-share.js?v=1";
import { logSajuSearch } from "/saju-search-log.js?v=1";

const $ = (id) => document.getElementById(id);

/* ---------- 1) 언어 ---------- */
const LANG_KEY = "sajuSiteLang";
function readLangParam() {
  try { return new URLSearchParams(location.search).get("lang") || ""; } catch (_) { return ""; }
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

/* ---------- 2) 페이지 문구 ---------- */
const I18N = {
  ko: {
    pageTitle: "2027 꼭 될 목표 잡기 — 사주로 미리 보는 새해 목표 설계표 | 사주매치",
    pageDesc: "2027 丁未년, 내 사주로 미리 되는 목표부터 봅니다. 공부·자격증, 이직·부서이동, 사업, 주식·투자, 이사, 연애, 건강·체력 관리, 다이어트·몸매관리, 해외여행·유학, 취미·콘텐츠 만들기 10가지 새해 목표를 100점 기준으로 짚고 상반기·하반기 실행 시점까지 정해 드려요. 로그인 없이 무료.",
    kicker: "2027 丁未년 · 새해 목표 설계표",
    h1: "2027 꼭 될 목표 잡기",
    lead: "남들은 감으로 세우는데, 미리 되는 거 보고 고르는 건 솔직히 반칙입니다. 그래도 당신한테만 몰래 짜 주는 2027년 목표 설계표 — 10가지 새해 목표 가운데 뭐가 잘 될지, 언제 해야 할지 대신 정해 드려요.",
    heroSub: "로그인 없이 무료 · 10가지 목표 100점 기준 · 상반기·하반기 실행 시점까지",
    formTitle: "내 사주 넣기",
    savedLast: "지난번에 입력한 사주로 바로 보기",
    savedGoogle: "Google 로그인 정보로 바로 보기",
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
    submit: "2027 목표 설계표 받기",
    googleBtn: "Google로 로그인해 저장된 사주로 보기",
    loginOpening: "구글 로그인 창을 여는 중…",
    loginLoading: "저장된 사주를 불러오는 중…",
    loginNoSaved: "저장된 사주 정보가 없어요. 아래에 생년월일을 입력해 주세요.",
    loginFail: "구글 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
    inputNote: "생년월일과 시각은 이 브라우저 안에서 계산에만 쓰여요. 결과 링크에는 사주 여덟 글자만 담기고, 생년월일은 담기지 않아요.",
    errDob: "생년월일을 정확히 입력해 주세요.",
    errTime: "태어난 시간을 네 자리(예: 1430)로 입력하거나 ‘시간 모름’을 체크해 주세요.",
    errBirth: "사주를 계산하지 못했어요. 입력 내용을 다시 확인해 주세요.",
    resultKicker: "2027 丁未년 · 대신 짜 드린 목표 설계표",
    resultTitleName: (n) => `${n} 님의 2027 목표 3가지`,
    resultTitle: "나의 2027 목표 3가지",
    topTitle: "의지만 있으면 이룰 수 있는 목표 TOP 3",
    topSub: "대신 정해 드림",
    topLead: "2027년 당신의 공식 목표 3가지 — 사주로 미리 되는 것부터 보고 고른 순서예요. 운은 이미 받쳐 줬으니 의지만 얹으면 돼요.",
    topBoostNote: "운이 이미 받쳐 줌 · 의지만 있으면 OK",
    rankSuffix: "순위",
    worstTitle: "평소보다 노력이 더 필요한 목표 WORST 3",
    worstTag: "한 번 더 챙기기",
    worstLead: "점수 낮은 하위 3개예요. 걸리기 쉬운 함정을 피하고 개운법 한 줄을 얹으면 충분히 해 볼 만해요.",
    worstWhyLabel: "⚠ 왜 노력이 더 필요한가",
    boostLabel: "🍀 개운법",
    skipBadge: "🙅 올해는 그냥 하지 마세요",
    skipBoostLabel: "🍀 그래도 굳이 하겠다면 · 개운법",
    copyPlan: "📋 내 2027 목표 복사",
    copyNote: "복사해서 메모장이나 카톡에 붙여 넣어 두세요.",
    copiedPlan: "내 2027 목표를 복사했어요! 메모장이나 카톡에 붙여 넣어 두세요.",
    copyFail: "복사가 안 됐어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
    goalsTitle: "10가지 목표, 하나씩 보기",
    sortScore: "점수 높은 순",
    sortDefault: "기본 순서",
    scoreBasis: "100점 기준",
    scoreUnit: "점",
    h1Label: "상반기 1~6월",
    h2Label: "하반기 7~12월",
    h1Short: "상반기",
    h2Short: "하반기",
    sentenceLabel: "추천 목표 문장",
    trapLabel: "올해 피할 함정",
    disclaimer: "참고·오락용 · 투자·이직·부서이동 등 중요한 결정은 본인 판단으로",
    copyLink: "🔗 결과 링크 복사",
    copiedLink: "링크를 복사했어요. 친구에게 보내 보세요.",
    retry: "↺ 다시 하기",
    notesTitle: "이렇게 풀었어요",
    note1: "2027년 丁未(丁火·未土) 세운과 1~12월 월건(절기 기준)을 내 일간의 십성으로 놓고, 원국의 오행 분포·부족한 기운(용신)·지지의 합충형해·문창·학당·역마·도화를 함께 계산했어요.",
    note2: "상반기(1~6월)는 辛丑·壬寅·癸卯·甲辰·乙巳·丙午, 하반기(7~12월)는 丁未·戊申·己酉·庚戌·辛亥·壬子 월건으로 비교했어요. 1월은 입춘 전이라 전년도 丑月 월건을 따릅니다.",
    note3: "점수는 100점 기준이며 사주가 다르면 점수도 달라져요. 같은 사주·성별이면 늘 같은 결과가 나와요.",
    note4: "🍀 개운법은 내 사주에서 부족한 기운(용신)을 채우는 방향으로, 목표 성격에 맞춘 현실적인 행동 한 줄이에요.",
    relatedTitle: "다른 메뉴로 이어 보기",
    rel2027: "2027년 운세",
    rel2027Sub: "丁未년 한 해와 12달의 흐름",
    relLove: "운명의 상대 꼬시기 가이드",
    relLoveSub: "내 사주로 읽는 인연의 취향·진도",
    relManseryeok: "나의 만세력",
    relManseryeokSub: "원국표·대운·세운·월운까지 상세하게",
    relIlju: "나와 찰떡인 사주 TOP 5",
    relIljuSub: "내 사주와 가장 잘 맞는 5가지 유형",
    footHome: "사주매치 홈",
    foot2027: "2027년 운세",
    footJa: "日本語ページ",
    footPrivacy: "개인정보처리방침",
    footTerms: "이용약관"
  },
  ja: {
    pageTitle: "2027年 叶いやすい目標 — 四柱推命で先にわかる新年の目標設計表 | 四柱推命マッチ",
    pageDesc: "2027 丁未年、自分の四柱で叶いやすい目標を先に見ます。資格・勉強、転職・異動、起業、株式・投資、引っ越し、恋愛、健康・体力づくり、ダイエット・ボディメイク、海外旅行・留学、趣味・発信を始める。10個の新年目標を100点満点で診断し、上半期・下半期の動く時期まで決めます。ログイン不要・無料。",
    kicker: "2027 丁未年 · 新年の目標設計表",
    h1: "2027年 叶いやすい目標",
    lead: "みんなは勘で決めるのに、叶うかどうかを先に見てから選ぶのは、正直ちょっと反則です。それでもあなたにだけこっそり用意する2027年の目標設計表 — 10個の新年目標のうち、どれが叶いやすく、いつ動くといいかを代わりに決めます。",
    heroSub: "ログイン不要・無料 · 10個の目標を100点満点で · 上半期・下半期の時期まで",
    formTitle: "自分の四柱を入れる",
    savedLast: "前回入力した四柱ですぐ見る",
    savedGoogle: "Googleログインの情報ですぐ見る",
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
    submit: "2027年の目標設計表を受け取る",
    googleBtn: "Googleでログインして保存した四柱で見る",
    loginOpening: "Googleログインの窓を開いています…",
    loginLoading: "保存した四柱を読み込んでいます…",
    loginNoSaved: "保存された四柱がありません。下に生年月日を入力してください。",
    loginFail: "Googleログインに失敗しました。しばらくしてからもう一度お試しください。",
    inputNote: "生年月日と時刻はこのブラウザの中での計算にだけ使われます。結果のリンクには四柱の八文字だけが入り、生年月日は入りません。",
    errDob: "生年月日を正しく入力してください。",
    errTime: "生まれた時刻を4桁（例：1430）で入力するか、「時刻がわからない」にチェックしてください。",
    errBirth: "四柱を計算できませんでした。入力内容をもう一度確かめてください。",
    resultKicker: "2027 丁未年 · 代わりに組んだ目標設計表",
    resultTitleName: (n) => `${n}さんの2027年 目標3つ`,
    resultTitle: "私の2027年 目標3つ",
    topTitle: "意思があれば叶えやすい目標 TOP 3",
    topSub: "代わりに決めます",
    topLead: "2027年の公式目標3つ — 四柱で先に叶いやすさを見てから選んだ順番です。運はもう味方しているので、あとは意思を足すだけ。",
    topBoostNote: "運はもう味方 · あとは意思だけ",
    rankSuffix: "位",
    worstTitle: "いつもより努力が必要な目標 WORST 3",
    worstTag: "もうひと工夫",
    worstLead: "点数の低い下位3つです。引っかかりやすい落とし穴を避け、開運アクションをひとつ足せば十分狙えます。",
    worstWhyLabel: "⚠ なぜ努力が必要？",
    boostLabel: "🍀 開運アクション",
    skipBadge: "🙅 今年はやらなくてOK",
    skipBoostLabel: "🍀 それでもやるなら · 開運アクション",
    copyPlan: "📋 2027年の目標をコピー",
    copyNote: "コピーして、メモ帳やLINEに貼っておいてください。",
    copiedPlan: "2027年の目標をコピーしました。メモ帳やLINEに貼っておいてください。",
    copyFail: "コピーできませんでした。アドレス欄のURLを長押ししてコピーしてください。",
    goalsTitle: "10個の目標をひとつずつ",
    sortScore: "点数の高い順",
    sortDefault: "基本の順",
    scoreBasis: "100点満点",
    scoreUnit: "点",
    h1Label: "上半期 1〜6月",
    h2Label: "下半期 7〜12月",
    h1Short: "上半期",
    h2Short: "下半期",
    sentenceLabel: "おすすめ目標の一文",
    trapLabel: "今年の落とし穴",
    disclaimer: "参考・娯楽用 · 投資・転職・異動など大事な決断はご自身の判断で",
    copyLink: "🔗 結果リンクをコピー",
    copiedLink: "リンクをコピーしました。友だちに送ってみてください。",
    retry: "↺ もう一度",
    notesTitle: "このように読み解きました",
    note1: "2027年 丁未（丁火・未土）の年運と1〜12月の月建（節気基準）を自分の日干の十神に置き、命式の五行の偏り・足りない気（用神）・地支の合沖刑害・文昌・学堂・駅馬・桃花を合わせて計算しています。",
    note2: "上半期（1〜6月）は辛丑・壬寅・癸卯・甲辰・乙巳・丙午、下半期（7〜12月）は丁未・戊申・己酉・庚戌・辛亥・壬子の月建で比べました。1月は立春前なので前年の丑月の月建に従います。",
    note3: "点数は100点満点で、四柱が違えば点数も変わります。同じ四柱・性別ならいつも同じ結果になります。",
    note4: "🍀 開運アクションは、自分の四柱で足りない気（用神）を補う方向で、目標に合わせた現実的な一歩です。",
    relatedTitle: "ほかのメニューも見る",
    rel2027: "2027年の運勢",
    rel2027Sub: "丁未年の一年と12か月の流れ",
    relLove: "運命の人を落とす恋愛ガイド",
    relLoveSub: "四柱で読むご縁の好みと進め方",
    relManseryeok: "詳しい万年暦",
    relManseryeokSub: "命式表・大運・年運・月運まで詳しく",
    relIlju: "私と相性ぴったりの四柱 TOP 5",
    relIljuSub: "あなたの四柱と最も相性のいい5タイプ",
    footHome: "四柱推命マッチ トップ",
    foot2027: "2027年の運勢",
    footJa: "한국어 페이지",
    footPrivacy: "プライバシーポリシー",
    footTerms: "利用規約"
  }
};
const T = (k) => (I18N[LANG] && I18N[LANG][k] != null ? I18N[LANG][k] : (I18N.ko[k] != null ? I18N.ko[k] : ""));
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function show(el, on) { if (el) el.hidden = !on; }
let toastTimer = null;
function toast(msg) {
  const el = $("gl-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

/* ---------- 3) 상태 ---------- */
const LAST_KEY = "sajuGoals2027Last";
const SAJU_SESSION_KEY = "sajuMatchLastInput";
const state = {
  palja: null, gender: "male", name: "", dob: "", time: "", timeUnknown: false,
  result: null, saved: null, sort: "score"
};
let accountMod = null;

/* ---------- 4) 폼 ---------- */
function pad2(n) { return String(n).padStart(2, "0"); }

function setDayOptions() {
  const mSel = $("gl-dob-m"), dSel = $("gl-dob-d");
  if (!mSel || !dSel) return;
  const mLabel = LANG === "ja" ? "月" : "월";
  let mh = `<option value="">${mLabel}</option>`;
  for (let i = 1; i <= 12; i++) mh += `<option value="${i}">${i}${mLabel}</option>`;
  mSel.innerHTML = mh;
  syncDays();
}
function syncDays() {
  const yEl = $("gl-dob-y"), mSel = $("gl-dob-m"), dSel = $("gl-dob-d");
  if (!mSel || !dSel) return;
  const m = Number(mSel.value || 0), y = Number(yEl && yEl.value || 0);
  const max = m ? new Date(Date.UTC(y || 2024, m, 0)).getUTCDate() : 31;
  const cur = dSel.value;
  const dLabel = LANG === "ja" ? "日" : "일";
  let html = `<option value="">${dLabel}</option>`;
  for (let i = 1; i <= max; i++) html += `<option value="${i}">${i}${dLabel}</option>`;
  dSel.innerHTML = html;
  if (cur && Number(cur) <= max) dSel.value = cur;
}
function fillForm(prof) {
  if (!prof) return;
  const n = $("gl-name"); if (n && prof.name) n.value = prof.name;
  if (prof.gender === "female") { const f = $("gl-g-f"); if (f) f.checked = true; }
  else if (prof.gender === "male") { const m = $("gl-g-m"); if (m) m.checked = true; }
  const mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(prof.dob || ""));
  if (mm) {
    const y = $("gl-dob-y"), mo = $("gl-dob-m"), d = $("gl-dob-d");
    if (y) y.value = mm[1];
    if (mo) mo.value = String(Number(mm[2]));
    syncDays();
    if (d) d.value = String(Number(mm[3]));
  }
  const t = $("gl-time");
  if (t && prof.time) t.value = String(prof.time).replace(/:/g, "");
}
function prefillFromSession() {
  try {
    const raw = sessionStorage.getItem(SAJU_SESSION_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (!s || !s.dob) return;
    const y = $("gl-dob-y");
    if (y && y.value) return;
    fillForm({ name: s.name || "", gender: s.gender || "", dob: s.dob, time: s.time || "" });
  } catch (_) { /* ignore */ }
}
function setSavedBar(saved) {
  const bar = $("gl-saved");
  if (!bar) return;
  if (!saved || !saved.palja) { state.saved = null; bar.hidden = true; return; }
  state.saved = saved;
  const label = $("gl-saved-label");
  if (label) label.textContent = T(saved.source === "google" ? "savedGoogle" : "savedLast");
  const who = $("gl-saved-name");
  if (who) {
    who.textContent = saved.name
      ? (LANG === "ja" ? `${saved.name}さん` : `${saved.name} 님`)
      : (saved.source === "google" ? "Google" : (LANG === "ja" ? "前回のデータ" : "지난번 기록"));
  }
  const use = $("gl-saved-use");
  if (use) use.textContent = T("savedUse");
  bar.hidden = false;
}
function loadLastGuest() {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    const p = paljaFromString(d && d.palja);
    if (!p) return null;
    return {
      palja: p, gender: d.g === "f" ? "female" : "male", name: String(d.n || "").slice(0, 20),
      dob: d.dob || "", time: d.time || "", timeUnknown: !!d.timeUnknown, source: "last"
    };
  } catch (_) { return null; }
}

function readInput() {
  const y = String(($("gl-dob-y") && $("gl-dob-y").value) || "").replace(/\D/g, "");
  const mo = Number($("gl-dob-m") && $("gl-dob-m").value);
  const d = Number($("gl-dob-d") && $("gl-dob-d").value);
  const name = String(($("gl-name") && $("gl-name").value) || "").trim().slice(0, 20);
  const genderEl = document.querySelector('input[name="gl-gender"]:checked');
  const gender = genderEl && genderEl.value === "female" ? "female" : "male";
  const unknown = !!($("gl-time-unknown") && $("gl-time-unknown").checked);
  const timeRaw = String(($("gl-time") && $("gl-time").value) || "").trim();
  if (!/^(19|20)\d{2}$/.test(y) || !mo || mo < 1 || mo > 12 || !d || d < 1 || d > 31) return { error: T("errDob") };
  if (Number(y) > new Date().getFullYear()) return { error: T("errDob") };
  const dt = new Date(Date.UTC(Number(y), mo - 1, d));
  if (dt.getUTCFullYear() !== Number(y) || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return { error: T("errDob") };
  if (unknown) return { ok: true, dob: `${y}-${pad2(mo)}-${pad2(d)}`, time: "12:00", timeUnknown: true, name, gender };
  const digits = timeRaw.replace(/\D/g, "");
  let hh = NaN, mm = NaN;
  if (digits.length === 4) { hh = Number(digits.slice(0, 2)); mm = Number(digits.slice(2)); }
  else if (digits.length === 3) { hh = Number(digits.slice(0, 1)); mm = Number(digits.slice(1)); }
  else if (digits.length > 0 && digits.length <= 2) { hh = Number(digits); mm = 0; }
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59)) return { error: T("errTime") };
  return { ok: true, dob: `${y}-${pad2(mo)}-${pad2(d)}`, time: `${pad2(hh)}:${pad2(mm)}`, timeUnknown: false, name, gender };
}

function submitForm(e) {
  if (e) e.preventDefault();
  const errEl = $("gl-form-error");
  const inp = readInput();
  if (inp.error) { if (errEl) { errEl.textContent = inp.error; errEl.hidden = false; } return; }
  let palja = null;
  try { palja = paljaFromBirth(inp.dob, inp.time, { timeUnknown: inp.timeUnknown }); } catch (_) { palja = null; }
  if (!palja) { if (errEl) { errEl.textContent = T("errBirth"); errEl.hidden = false; } return; }
  if (errEl) errEl.hidden = true;
  state.palja = palja; state.gender = inp.gender; state.name = inp.name;
  state.dob = inp.dob; state.time = inp.time; state.timeUnknown = inp.timeUnknown;
  logSajuSearch({ name: inp.name, dob: inp.dob, time: inp.time, timeUnknown: inp.timeUnknown, gender: inp.gender, source: "goals", lang: LANG });
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({
      palja: paljaString(palja), dob: inp.dob, time: inp.time, timeUnknown: inp.timeUnknown,
      g: inp.gender === "female" ? "f" : "m", n: inp.name
    }));
  } catch (_) { /* ignore */ }
  runResult({ scroll: true });
}

/* ---------- 5) 결과 그리기 ---------- */
function renderResult() {
  const r = state.result;
  if (!r) return;
  const rt = $("gl-result-title");
  if (rt) rt.textContent = r.name ? T("resultTitleName")(r.name) : T("resultTitle");
  const ml = $("gl-me-line");
  if (ml) ml.textContent = r.meLine;
  const rk = $("gl-result-kicker");
  if (rk) rk.textContent = T("resultKicker");

  const ol = $("gl-top3-list");
  if (ol) {
    ol.innerHTML = r.top3.map((g, i) => (
      `<li class="gl-top3-item${i === 0 ? " is-first" : ""}">` +
        `<span class="gl-rank">${g.rank}${esc(T("rankSuffix"))}</span>` +
        `<span class="gl-top3-ico" aria-hidden="true">${g.icon}</span>` +
        `<div class="gl-top3-main">` +
          `<p class="gl-top3-line">${esc(g.chipLine)}</p>` +
          `<p class="gl-top3-meta">${esc(g.goalSentence)}</p>` +
          `<p class="gl-top3-note">🍀 ${esc(T("topBoostNote"))}</p>` +
        `</div>` +
        `<span class="gl-top3-score">${g.score}<small>${esc(T("scoreUnit"))}</small></span>` +
      `</li>`
    )).join("");
  }

  /* WORST 3 — 점수 정렬 하위 3개(8·9·10위). 10위엔 '올해는 그냥 하지 마세요' 딱지 */
  const wl = $("gl-worst3-list");
  if (wl) {
    const skipKey = r.skip ? r.skip.key : "";
    wl.innerHTML = r.worst3.map((g) => {
      const isSkip = g.key === skipKey;
      const boostLabel = isSkip ? T("skipBoostLabel") : T("boostLabel");
      return (
        `<li class="gl-worst3-item${isSkip ? " is-skip" : ""}" data-key="${esc(g.key)}">` +
          `<div class="gl-worst3-top">` +
            `<span class="gl-worst-rank">${g.rank}${esc(T("rankSuffix"))}</span>` +
            `<span class="gl-worst-ico" aria-hidden="true">${g.icon}</span>` +
            `<h4 class="gl-worst-name">${esc(g.title)}</h4>` +
            `<span class="gl-worst-score">${g.score}<small>${esc(T("scoreUnit"))}</small></span>` +
          `</div>` +
          `<p class="gl-worst-why"><b>${esc(T("worstWhyLabel"))}</b>${esc(g.trap)}</p>` +
          (isSkip
            ? `<div class="gl-skip"><span class="gl-skip-badge">${esc(T("skipBadge"))}</span><p class="gl-skip-line">${esc(g.skipLine)}</p></div>`
            : "") +
          `<p class="gl-worst-boost"><b>${esc(boostLabel)} · ${esc(g.boost.elLabel)}</b>${esc(g.boost.text)}</p>` +
        `</li>`
      );
    }).join("");
  }

  renderGoals();
}

function renderGoals() {
  const r = state.result;
  if (!r) return;
  const list = state.sort === "default" ? r.goals : r.sorted;
  const topKeys = r.top3.map((g) => g.key);
  const worstKeys = r.worst3.map((g) => g.key);
  const skipKey = r.skip ? r.skip.key : "";
  const root = $("gl-goals");
  if (!root) return;
  root.innerHTML = list.map((g) => {
    const isWorst = worstKeys.includes(g.key);
    const isSkip = g.key === skipKey;
    const boostLabel = isSkip ? T("skipBoostLabel") : T("boostLabel");
    return (
      `<li class="gl-goal${topKeys.includes(g.key) ? " is-top" : ""}${isWorst ? " is-worst" : ""}${isSkip ? " is-skip" : ""}" data-key="${esc(g.key)}">` +
        `<div class="gl-goal-head">` +
          `<span class="gl-goal-ico" aria-hidden="true">${g.icon}</span>` +
          `<h4 class="gl-goal-title">${esc(g.title)}</h4>` +
          `<span class="gl-timing gl-timing-${esc(g.timing)}">${esc(g.timingLabel)}</span>` +
          `<span class="gl-score"><b>${g.score}</b><small>${esc(T("scoreUnit"))}</small></span>` +
        `</div>` +
        `<div class="gl-bar" role="img" aria-label="${esc(g.title)} ${g.score}${esc(T("scoreUnit"))}"><span style="width:${g.score}%"></span></div>` +
        `<p class="gl-score-note">${esc(T("scoreBasis"))}</p>` +
        `<p class="gl-reason">${esc(g.reason)}</p>` +
        `<div class="gl-half">` +
          `<div class="gl-half-labels">` +
            `<span class="is-h1">${esc(T("h1Label"))} <b>${g.h1}</b></span>` +
            `<span class="is-h2">${esc(T("h2Label"))} <b>${g.h2}</b></span>` +
          `</div>` +
          `<div class="gl-half-bar" aria-hidden="true">` +
            `<span class="gl-half-h1" style="width:${g.h1Share}%"></span>` +
            `<span class="gl-half-h2" style="width:${100 - g.h1Share}%"></span>` +
          `</div>` +
          `<ul class="gl-half-actions">` +
            `<li><i class="a-h1">${esc(T("h1Short"))}</i><span>${esc(g.h1Action)}</span></li>` +
            `<li><i class="a-h2">${esc(T("h2Short"))}</i><span>${esc(g.h2Action)}</span></li>` +
          `</ul>` +
        `</div>` +
        `<p class="gl-goal-sentence"><b>${esc(T("sentenceLabel"))}</b>${esc(g.goalSentence)}</p>` +
        `<p class="gl-trap"><b>${esc(T("trapLabel"))}</b>${esc(g.trap)}</p>` +
        (isSkip
          ? `<div class="gl-skip"><span class="gl-skip-badge">${esc(T("skipBadge"))}</span><p class="gl-skip-line">${esc(g.skipLine)}</p></div>`
          : "") +
        `<p class="gl-boost"><b>${esc(boostLabel)} · ${esc(g.boost.elLabel)}</b>${esc(g.boost.text)}</p>` +
      `</li>`
    );
  }).join("");
}

function runResult({ scroll = false } = {}) {
  if (!state.palja) return;
  let r = null;
  try {
    r = buildGoals2027({ palja: state.palja, gender: state.gender, name: state.name, lang: LANG });
  } catch (e) {
    console.warn("goals calc failed:", e && (e.message || e));
    r = null;
  }
  if (!r) {
    const err = $("gl-form-error");
    if (err) { err.textContent = T("errBirth"); err.hidden = false; }
    return;
  }
  state.result = r;
  renderResult();
  show($("gl-result"), true);
  syncUrl();
  updateLangLinks();
  if (scroll) {
    const sec = $("gl-result");
    if (sec && sec.scrollIntoView) { try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { sec.scrollIntoView(); } }
  }
}

/* ---------- 6) 정렬 토글 · 복사 ---------- */
function setSort(mode) {
  state.sort = mode === "default" ? "default" : "score";
  const a = $("gl-sort-score"), b = $("gl-sort-default");
  if (a) { a.classList.toggle("is-on", state.sort === "score"); a.setAttribute("aria-pressed", state.sort === "score" ? "true" : "false"); }
  if (b) { b.classList.toggle("is-on", state.sort === "default"); b.setAttribute("aria-pressed", state.sort === "default" ? "true" : "false"); }
  renderGoals();
}

function buildParams({ withLang = false } = {}) {
  const q = new URLSearchParams();
  if (state.palja) {
    q.set("p", paljaString(state.palja));
    q.set("g", state.gender === "female" ? "f" : "m");
    if (state.name) q.set("n", state.name);
  }
  if (withLang) q.set("lang", LANG);
  return q.toString();
}
function shareUrl() {
  return `${location.origin}/goals/?${buildParams({ withLang: LANG === "ja" })}`;
}
function syncUrl() {
  if (!state.palja) return;
  try { history.replaceState(null, "", `${location.pathname}?${buildParams({ withLang: LANG === "ja" })}`); } catch (_) { /* ignore */ }
}
async function copyPlan() {
  if (!state.result) return;
  const text = `${state.result.declaration}\n${shareUrl()}`;
  const ok = await copyText(text);
  toast(ok ? T("copiedPlan") : T("copyFail"));
}
async function copyResultLink() {
  const ok = await copyText(shareUrl());
  toast(ok ? T("copiedLink") : T("copyFail"));
}

/* ---------- 7) Google 로그인 · 저장된 사주 ---------- */
async function getAccount() {
  if (accountMod) return accountMod;
  accountMod = await import("/account.js?v=2");
  return accountMod;
}
function paljaFromProfile(prof) {
  if (!prof || !prof.dob || !prof.time) return null;
  try { return paljaFromBirth(prof.dob, prof.time, { timeUnknown: false }); } catch (_) { return null; }
}
async function onSignedIn(user) {
  const mod = await getAccount();
  let prof = null;
  try { prof = await mod.loadSavedProfile(user); } catch (_) { prof = null; }
  if (prof && prof.dob && prof.time) {
    const p = paljaFromProfile(prof);
    if (p) {
      fillForm(prof);
      const gender = prof.gender === "female" ? "female" : "male";
      setSavedBar({ palja: p, gender, name: prof.name || "", dob: prof.dob, time: prof.time, timeUnknown: false, source: "google" });
      state.palja = p; state.gender = gender; state.name = String(prof.name || "").slice(0, 20);
      state.dob = prof.dob; state.time = prof.time; state.timeUnknown = false;
      runResult({ scroll: false });
      const msg = $("gl-login-msg"); if (msg) msg.hidden = true;
      return;
    }
  }
  const msg = $("gl-login-msg");
  if (msg) { msg.textContent = T("loginNoSaved"); msg.hidden = false; }
}
async function initLogin() {
  try {
    const mod = await getAccount();
    try {
      const sw = await import("/signin-widget.js?v=2");
      sw.resumeRedirect().then((u) => { if (u) onSignedIn(u); }).catch(() => {});
    } catch (_) { /* ignore */ }
    mod.onAccountChange((u) => { if (u) onSignedIn(u); });
    mod.initAccount().then((u) => { if (u) onSignedIn(u); }).catch(() => {});
    const btn = $("gl-google-btn");
    if (btn) {
      btn.addEventListener("click", async () => {
        const msg = $("gl-login-msg");
        if (msg) { msg.textContent = T("loginOpening"); msg.hidden = false; }
        try {
          const sw = await import("/signin-widget.js?v=2");
          const u = await sw.startGoogleSignIn();
          if (u) {
            if (msg) { msg.textContent = T("loginLoading"); msg.hidden = false; }
            await onSignedIn(u);
          } else if (msg) {
            msg.hidden = true;
          }
        } catch (_) {
          if (msg) { msg.textContent = T("loginFail"); msg.hidden = false; }
        }
      });
    }
  } catch (e) {
    console.warn("goals login init skipped:", e && (e.message || e));
  }
}

/* ---------- 8) i18n ---------- */
function updateLangLinks() {
  document.querySelectorAll("[data-lang-link]").forEach((a) => {
    const l = a.getAttribute("data-lang-link");
    const q = new URLSearchParams();
    if (state.palja) {
      q.set("p", paljaString(state.palja));
      q.set("g", state.gender === "female" ? "f" : "m");
      if (state.name) q.set("n", state.name);
    }
    q.set("lang", l);
    a.setAttribute("href", `${location.pathname}?${q.toString()}`);
    if (l === LANG) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}
function applyI18n() {
  document.documentElement.lang = LANG;
  document.title = T("pageTitle");
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute("content", T("pageDesc"));
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n"));
    if (typeof v === "string" && v) el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n-ph"));
    if (typeof v === "string" && v) el.setAttribute("placeholder", v);
  });
  const setHref = (id, href, text) => {
    const el = $(id);
    if (!el) return;
    el.setAttribute("href", href);
    if (text != null) el.textContent = text;
  };
  const brand = $("gl-brand");
  if (brand) { brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/"); brand.setAttribute("lang", LANG); }
  setHref("gl-foot-home", LANG === "ja" ? "/ja/" : "/", T("footHome"));
  setHref("gl-foot-2027", LANG === "ja" ? "/2027/?lang=ja" : "/2027/", T("foot2027"));
  setHref("gl-foot-ja", LANG === "ja" ? "/?lang=ko" : "/ja/?lang=ja", T("footJa"));
  setHref("gl-foot-privacy", "/privacy/", T("footPrivacy"));
  setHref("gl-foot-terms", "/terms/", T("footTerms"));
  setHref("gl-rel-2027", LANG === "ja" ? "/2027/?lang=ja" : "/2027/");
  setHref("gl-rel-loveguide", LANG === "ja" ? "/love-guide/?lang=ja" : "/love-guide/");
  setHref("gl-rel-manseryeok", LANG === "ja" ? "/manseryeok/?lang=ja" : "/manseryeok/");
  setHref("gl-rel-ilju", LANG === "ja" ? "/ilju/?lang=ja" : "/ilju/");
  if (state.saved) setSavedBar(state.saved);
  if (state.result) renderResult();
  updateLangLinks();
}

/* ---------- 9) 시작 ---------- */
function parseInitialUrl() {
  try {
    const q = new URLSearchParams(location.search);
    const p = paljaFromString(q.get("p") || "");
    if (!p) return false;
    state.palja = p;
    state.gender = q.get("g") === "f" ? "female" : "male";
    state.name = String(q.get("n") || "").slice(0, 20);
    return true;
  } catch (_) { return false; }
}
function init() {
  setDayOptions();
  applyI18n();

  const form = $("gl-form");
  if (form) form.addEventListener("submit", submitForm);
  const yEl = $("gl-dob-y"), mSel = $("gl-dob-m");
  if (yEl) yEl.addEventListener("input", () => { yEl.value = yEl.value.replace(/[^\d]/g, "").slice(0, 4); syncDays(); });
  if (mSel) mSel.addEventListener("change", syncDays);
  const unk = $("gl-time-unknown");
  if (unk) unk.addEventListener("change", () => {
    const t = $("gl-time");
    if (t) { t.disabled = !!unk.checked; if (unk.checked) t.value = ""; }
  });

  const savedUse = $("gl-saved-use");
  if (savedUse) savedUse.addEventListener("click", () => {
    if (!state.saved) return;
    state.palja = state.saved.palja;
    state.gender = state.saved.gender;
    state.name = state.saved.name;
    state.dob = state.saved.dob || ""; state.time = state.saved.time || ""; state.timeUnknown = !!state.saved.timeUnknown;
    logSajuSearch({ name: state.name, dob: state.dob, time: state.time, timeUnknown: state.timeUnknown, gender: state.gender, source: "goals", lang: LANG });
    runResult({ scroll: true });
  });
  const sortScore = $("gl-sort-score"), sortDefault = $("gl-sort-default");
  if (sortScore) sortScore.addEventListener("click", () => setSort("score"));
  if (sortDefault) sortDefault.addEventListener("click", () => setSort("default"));
  const copyPlanBtn = $("gl-copy-plan");
  if (copyPlanBtn) copyPlanBtn.addEventListener("click", copyPlan);
  const copyLinkBtn = $("gl-copy-link");
  if (copyLinkBtn) copyLinkBtn.addEventListener("click", copyResultLink);
  const retry = $("gl-retry");
  if (retry) retry.addEventListener("click", () => {
    const card = $("gl-form-card");
    if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
  });

  const last = loadLastGuest();
  if (last) setSavedBar(last);
  prefillFromSession();

  if (parseInitialUrl()) {
    runResult({ scroll: false });
  }
  initLogin();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
