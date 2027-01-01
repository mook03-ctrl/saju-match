/* ============================================================
 * 사주매치 · 「2027년, 내게 오는 한 해」 (/2027/) — seun2027.js v1
 *  - 입력 → 원국 계산(seun2027-core.js) → 1차 요약 → 광고 잠금 카드 → 상세(세운 만남·영역별 6장·한 문장·달별 1~12월).
 *  - 잠금 해제: 광고 슬롯(ins.adsbygoogle)의 실제 상태(data-ad-status="filled")가 렌더된 경우에만
 *    광고를 보여 주며 5초 뒤 연다. unfilled·error·광고 스크립트 없음이면 안내하고 바로 연다(예비 동작).
 *  - 저장된 사주: Google 로그인(account.js) · 지난번 입력(localStorage) 재사용.
 * ============================================================ */

import {
  buildSeun2027, paljaFromBirth, paljaString, paljaFromString
} from "./seun2027-core.js?v=5";
import { logSajuSearch } from "/saju-search-log.js?v=1";

const $ = (id) => document.getElementById(id);

/* 이메일 1회용 로그인 링크로 돌아온 경우 — account.js 가 로그인을 완료한다 */
try { if (/[?&]oobCode=/.test(location.search)) import("/account.js?v=7").then((m) => m.resumeEmailSignInLink()).catch(() => {}); } catch (_) { /* ignore */ }

/* ---------- 1) 언어 ---------- */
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

/* ---------- 2) 페이지 문구 ---------- */
const I18N = {
  ko: {
    pageTitle: "2027년, 내게 오는 한 해 — 丁未년 한 해 운세·월별 흐름 | 사주 매치",
    pageDesc: "2027 丁未년, 내 사주와 어떻게 만나는지 한 해 흐름을 짚어 드려요. 금전·일·연애·건강·관계·이동 6가지 영역과 1~12월 달별 조언을 절기 기준 월건으로 풀어요. 기본 결과는 가입비 없이 무료, Google 로그인하면 내 2027 운세가 계정에 자동 저장돼요.",
    kicker: "2027 丁未년 · 한 해 운세",
    h1: "2027년, 내게 오는 한 해",
    lead: "2027년 丁未년 한 해만 콕 집어, 내 사주와 어떻게 만나는지 풀어 드려요. 한 해의 큰 흐름과 6가지 영역, 1월부터 12월까지 절기 기준 달별 흐름을 차례로 보여 드려요.",
    heroSub: "가입비 없음 · Google 로그인 무료 · 한 줄 요지부터 보고, 자세히는 짧은 광고 한 번 뒤에 열려요",
    goalsBannerKicker: "🎯 2027 꼭 될 목표 잡기",
    goalsBannerText: "미리 되는 것부터 보고 고르는 반칙 — 새해 목표 10가지, 상반기·하반기 실행 시점까지",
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
    submit: "2027년 운세 보기",
    googleBtn: "Google로 로그인해 저장된 사주로 보기",
    loginOpening: "구글 로그인 창을 여는 중…",
    loginLoading: "저장된 사주를 불러오는 중…",
    loginNoSaved: "저장된 사주 정보가 없어요. 아래에 생년월일을 입력해 주세요.",
    loginFail: "구글 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
    loginSavedNow: "Google 로그인 완료 — 내 2027 운세를 계정에 저장했어요.",
    saveKicker: "💞 Google 무료 로그인",
    saveTitle: "내 2027 운세 저장하고 달마다 다시 보기 + 무료 인연 매칭",
    saveBtn: "💞 Google 무료 로그인 → 내 2027 운세 저장 + 무료 인연 매칭",
    saveTrust: "🔒 비밀번호 입력·저장 없음 · Google 공식 인증만 사용",
    savedDone: "✅ 내 계정에 저장됨",
    savedMatching: "💞 무료 인연 매칭 보기 →",
    logout: "로그아웃",
    inputNote: "생년월일과 시각은 이 브라우저 안에서 계산에만 쓰여요. 결과 링크에는 사주 여덟 글자만 담기고, 생년월일은 담기지 않아요.",
    errDob: "생년월일을 정확히 입력해 주세요.",
    errTime: "태어난 시간을 네 자리(예: 1430)로 입력하거나 ‘시간 모름’을 체크해 주세요.",
    errBirth: "사주를 계산하지 못했어요. 입력 내용을 다시 확인해 주세요.",
    resultKicker: "2027 丁未년",
    resultTitle: "2027년, 내게 오는 한 해",
    gateKicker: "2027년 자세히 보기",
    gateDesc: "영역별 카드 6장의 설명과 1~12월 달별 흐름이 준비되어 있어요.",
    gateBtn: "광고 보고 2027년 자세히 보기",
    gateNote: "짧은 광고를 한 번 본 뒤 열려요. 지금 보여 줄 광고가 없으면 안내하고 바로 열어 드려요.",
    gateChecking: "광고를 확인하고 있어요…",
    gateNoAd: "지금은 표시할 광고가 없어 바로 열어 드려요.",
    gateUnlocking: "광고를 확인하는 중… {n}초",
    gateWatching: "광고를 본 뒤 자세히 열려요.",
    gateOpened: "2027년 상세를 열었어요.",
    meetingTitle: "2027 丁未년이 내 사주와 만나는 방식",
    meetHidden: "숨은 기운",
    meetRels: "내 원국과 만나는 자리",
    meetStrong: "강해지는 영역",
    meetCare: "차분히 챙길 영역",
    meetSeason: "태어난 계절로 보는 2027년",
    meetCheck: "내 사주로 확인하는 체크리스트",
    meetCheckSub: "사주 여덟 글자에 있는 글자와 오행을 기준으로 추려 보여 드려요.",
    sloganKicker: "2027년 내 일간의 한 마디",
    oneThingLabel: "이거 하나만",
    flowTitle: "2026 → 2027 → 2028, 이어지는 흐름",
    flowSub: "지난해를 돌아보고, 올해를 챙기고, 다음 해로 넘기는 한 줄이에요.",
    monthTurn: "전환",
    note4: "계절생은 태어난 달(월지) 기준으로 봄·여름·가을·겨울을 나눴고, 체크리스트는 사주 여덟 글자에 있는 글자·오행으로 판단했어요.",
    note5: "달별 흐름은 월건의 천간 십성과 지지 십성을 함께 놓고, 8~9월(申·酉월)은 전환 시점으로 따로 짚었어요.",
    catsTitle: "영역별로 보는 2027년",
    catsSubLocked: "잠금을 열면 카드마다 설명과 올해의 행동 한 가지가 펼쳐져요.",
    catsSubOpen: "영역마다 그 해의 흐름과 도움이 되는 행동 한 가지를 담았어요.",
    catLockedAria: "잠김",
    catActionLabel: "올해의 행동 한 가지",
    sentenceKicker: "한 해를 관통하는 한 문장",
    monthsTitle: "1월~12월, 달별 흐름",
    monthsSub: "절기(節氣) 기준 월건이에요. 달을 누르면 그 달의 한 줄 조언이 펼쳐져요. 달 초 며칠은 절입일 전까지 앞 달 월건에 속할 수 있어요.",
    notesTitle: "이렇게 풀었어요",
    note2: "1~12월은 각 달의 절기(小寒·立春·…·大雪) 입절일 기준 월건으로 구했어요.",
    note3: "丁火·未土가 내 일간과 어떤 십성으로 만나는지, 원국의 오행 분포·부족한 기운(용신)·지지의 합충형해를 함께 놓고 문장을 만들었어요. 사주가 다르면 내용도 달라져요.",
    disc1: "2027년 운세는 전통 사주 상징을 바탕으로 한 참고·재미용 풀이이며, 앞날을 단정하지 않아요.",
    disc2: "재물 이야기는 참고용 재미 콘텐츠이며 투자 권유가 아니에요.",
    disc3: "건강 이야기는 전통 상징에 기반한 참고이며 의료 조언이 아니에요.",
    relatedTitle: "다른 메뉴로 이어서 보기",
    rel1: "내 사주·만세력", rel1Sub: "원국표·대운·세운·내 사주 스토리텔링·내 사주 분석까지",
    rel2: "오늘의 운세", rel2Sub: "오늘 흐름과 재물·건강·이동운까지",
    rel3: "운명이 이끄는 여행", rel3Sub: "인연이 오는 달 × 여행지",
    rel4: "사주 기초 가이드", rel4Sub: "오행·십신·일주·재물·궁합 읽는 순서",
    relGoals: "2027 꼭 될 목표 잡기", relGoalsSub: "새해 목표 10가지 100점 기준 평가·실행 시점",
    footHome: "사주매치 홈", footJa: "日本語ページ", footPrivacy: "개인정보처리방침", footTerms: "이용약관"
  },
  ja: {
    pageTitle: "2027年、私に来る一年 — 丁未年の一年運勢・月別の流れ | 四柱推命マッチ",
    pageDesc: "2027 丁未年、自分の四柱とどう出会うか、一年の流れを読み解きます。お金・仕事・恋愛・健康・人間関係・移動の6つの領域と、1〜12月の節気基準の月別アドバイス。基本の結果は登録料なしで無料、Googleログインで2027年の運勢がアカウントに自動保存されます。",
    kicker: "2027 丁未年 · 一年の運勢",
    h1: "2027年、私に来る一年",
    lead: "2027年 丁未年の一年だけに絞って、自分の四柱とどう出会うかを読み解きます。一年の大きな流れと6つの領域、1月から12月までの節気基準の月別の流れを順にお見せします。",
    heroSub: "登録料なし · Googleログインで無料 · まずはひとこと要旨、詳しくは短い広告を一度見たあとに開きます",
    goalsBannerKicker: "🎯 2027年 叶いやすい目標",
    goalsBannerText: "叶うかどうかを先に見てから選ぶ反則 — 10個の新年目標と上半期・下半期の時期",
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
    timeLabel: "生まれた時刻（HHMM · 24時間）",
    timePh: "例：1430",
    timeUnknown: "時刻がわからない",
    submit: "2027年の運勢を見る",
    googleBtn: "Googleでログインして保存した四柱で見る",
    loginOpening: "Googleログインの窓を開いています…",
    loginLoading: "保存した四柱を読み込んでいます…",
    loginNoSaved: "保存された四柱がありません。下に生年月日を入力してください。",
    loginFail: "Googleログインに失敗しました。しばらくしてからもう一度お試しください。",
    loginSavedNow: "Googleログイン完了 — 2027年の運勢をアカウントに保存しました。",
    saveKicker: "💞 Googleで無料ログイン",
    saveTitle: "2027年の運勢を保存して毎月見直す ＋ 無料ご縁マッチング",
    saveBtn: "💞 Googleで無料ログイン → 2027年の運勢を保存 ＋ 無料ご縁マッチング",
    saveTrust: "🔒 パスワード入力・保存なし · Google公式認証のみ使用",
    savedDone: "✅ マイアカウントに保存済み",
    savedMatching: "💞 無料ご縁マッチングを見る →",
    logout: "ログアウト",
    inputNote: "生年月日と時刻はこのブラウザの中での計算にだけ使われます。結果のリンクには四柱の八文字だけが入り、生年月日は入りません。",
    errDob: "生年月日を正しく入力してください。",
    errTime: "生まれた時刻を4桁（例：1430）で入力するか、「時刻がわからない」にチェックしてください。",
    errBirth: "四柱を計算できませんでした。入力内容をもう一度確かめてください。",
    resultKicker: "2027 丁未年",
    resultTitle: "2027年、私に来る一年",
    gateKicker: "2027年の詳しい内容を見る",
    gateDesc: "6つの領域カードの解説と、1〜12月の月別の流れが用意されています。",
    gateBtn: "広告を見て2027年の詳しい内容を見る",
    gateNote: "短い広告を一度見たあとに開きます。いま表示できる広告がない場合は、案内してそのまま開きます。",
    gateChecking: "広告を確認しています…",
    gateNoAd: "いまは表示できる広告がないので、そのまま開きます。",
    gateUnlocking: "広告を確認中… {n}秒",
    gateWatching: "広告を見たあとに詳しい内容が開きます。",
    gateOpened: "2027年の詳しい内容を開きました。",
    meetingTitle: "2027 丁未年が自分の四柱と出会うしくみ",
    meetHidden: "隠れた気",
    meetRels: "自分の命式と出会う位置",
    meetStrong: "強まる領域",
    meetCare: "落ち着いて手当てしたい領域",
    meetSeason: "生まれた季節から見る2027年",
    meetCheck: "自分の命式で確かめるチェックリスト",
    meetCheckSub: "命式の八字にある文字と五行をもとに選んで表示しています。",
    sloganKicker: "2027年の自分の日干のひとこと",
    oneThingLabel: "これだけは",
    flowTitle: "2026 → 2027 → 2028、つながる流れ",
    flowSub: "昨年を振り返り、今年を整え、次の年へつなぐ一行です。",
    monthTurn: "転換",
    note4: "季節生まれは生まれた月（月支）を基準に春夏秋冬を分け、チェックリストは八字にある文字・五行で判断しました。",
    note5: "月別の流れは月建の天干十神と地支十神を合わせて見て、8〜9月（申・酉月）は転換の時期として別に触れています。",
    catsTitle: "領域別に見る2027年",
    catsSubLocked: "ロックを開くと、カードごとに解説と今年の行動が一つずつ広がります。",
    catsSubOpen: "領域ごとに、その年の流れと役に立つ行動を一つずつまとめました。",
    catLockedAria: "ロック中",
    catActionLabel: "今年の行動一つ",
    sentenceKicker: "一年を貫くひとこと",
    monthsTitle: "1月〜12月、月別の流れ",
    monthsSub: "節気（二十四節気）基準の月建です。月を押すとその月のひとことアドバイスが開きます。月の初めの数日は節入り前まで前の月の月建に入ります。",
    notesTitle: "このように読み解きました",
    note2: "1〜12月は、それぞれの月の節気（小寒・立春・…・大雪）の節入り日を基準にした月建で求めました。",
    note3: "丁火・未土が自分の日干とどの十神で出会うか、命式の五行の偏り・足りない気（用神）・地支の合沖刑害を重ねて文章を作っています。四柱が違えば内容も変わります。",
    disc1: "2027年の運勢は伝統的な四柱の象徴に基づく参考・娯楽としての読み解きで、未来を断定するものではありません。",
    disc2: "お金の話は参考のための娯楽コンテンツで、投資の勧誘ではありません。",
    disc3: "健康の話は伝統的な象徴に基づく参考で、医療上の助言ではありません。",
    relatedTitle: "ほかのメニューも見る",
    rel1: "詳しい万年暦", rel1Sub: "命式表・大運・年運・月運まで詳しく",
    rel2: "今日の運勢・四柱を見る", rel2Sub: "今日の流れと四柱の全体解説",
    rel3: "運命が導く旅", rel3Sub: "ご縁の月 × 旅先",
    rel4: "四柱の基礎ガイド", rel4Sub: "五行・十神・日柱・財・相性の読み方",
    relGoals: "2027年 叶いやすい目標", relGoalsSub: "10個の目標を100点満点で・動く時期まで",
    footHome: "四柱推命マッチ トップ", footJa: "한국어 페이지", footPrivacy: "プライバシーポリシー", footTerms: "利用規約"
  }
};
const T = (k) => (I18N[LANG] && I18N[LANG][k] != null ? I18N[LANG][k] : (I18N.ko[k] != null ? I18N.ko[k] : ""));
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function show(el, on) { if (el) el.hidden = !on; }

/* ---------- 3) 상태 ---------- */
const LAST_KEY = "sajuSeun2027Last";
const SAJU_SESSION_KEY = "sajuMatchLastInput";
const AD_WAIT_MS = 2500;
const AD_VIEW_SECONDS = 5;
const EL_JA_READ = { 목: "木", 화: "火", 토: "土", 금: "金", 수: "水" };

const state = {
  palja: null, gender: "male", name: "", dob: "", time: "", timeUnknown: false,
  saved: null, reading: null, unlocked: false
};
let adPushed = false;
let countdownTimer = null;
let loggedIn = false;   // Google 로그인 상태 — 로그인 시 저장 CTA 가 '✅ 내 계정에 저장됨' 으로 바뀐다
let loggedInUid = null;
let ctaBusy = false;

/* ---------- 4) 저장된 사주 · 입력 폼 ---------- */
function pad2(n) { return String(n).padStart(2, "0"); }

function setDayOptions() {
  const mSel = $("yr-dob-m"), dSel = $("yr-dob-d");
  if (!mSel || !dSel) return;
  const mLabel = LANG === "ja" ? "月" : "월", dLabel = LANG === "ja" ? "日" : "일";
  let mh = `<option value="">${mLabel}</option>`;
  for (let i = 1; i <= 12; i++) mh += `<option value="${i}">${i}${mLabel}</option>`;
  mSel.innerHTML = mh;
  syncDays();
}
function syncDays() {
  const mSel = $("yr-dob-m"), dSel = $("yr-dob-d");
  if (!mSel || !dSel) return;
  const dLabel = LANG === "ja" ? "日" : "일";
  const m = Number(mSel.value) || 1;
  const max = new Date(2024, m, 0).getDate();
  const cur = dSel.value;
  let dh = `<option value="">${dLabel}</option>`;
  for (let i = 1; i <= max; i++) dh += `<option value="${i}">${i}${dLabel}</option>`;
  dSel.innerHTML = dh;
  if (cur && Number(cur) <= max) dSel.value = cur;
}
function fillForm(prof) {
  if (!prof) return;
  const n = $("yr-name"); if (n && prof.name) n.value = prof.name;
  if (prof.gender === "female") { const f = $("yr-g-f"); if (f) f.checked = true; }
  else if (prof.gender === "male") { const m = $("yr-g-m"); if (m) m.checked = true; }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(prof.dob || ""));
  if (m) {
    const y = $("yr-dob-y"), mo = $("yr-dob-m"), d = $("yr-dob-d");
    if (y) y.value = m[1];
    if (mo) mo.value = String(Number(m[2]));
    syncDays();
    if (d) d.value = String(Number(m[3]));
  }
  const t = $("yr-time");
  if (t && prof.time) t.value = String(prof.time).replace(":", "");
}
function prefillFromSession() {
  try {
    const raw = sessionStorage.getItem(SAJU_SESSION_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (!s || !s.dob) return;
    const y = $("yr-dob-y");
    if (y && y.value) return; // 이미 입력 중이면 건드리지 않음
    fillForm({ name: s.name || "", gender: s.gender || "", dob: s.dob, time: s.time || "" });
  } catch (_) { /* ignore */ }
}
function setSavedBar(saved) {
  const bar = $("yr-saved");
  if (!bar) return;
  if (!saved || !saved.palja) { state.saved = null; bar.hidden = true; return; }
  state.saved = saved;
  const label = $("yr-saved-label");
  if (label) label.textContent = T(saved.source === "google" ? "savedGoogle" : "savedLast");
  const who = $("yr-saved-name");
  if (who) {
    who.textContent = saved.name
      ? (LANG === "ja" ? `${saved.name}さん` : `${saved.name} 님`)
      : (saved.source === "google" ? "Google" : (LANG === "ja" ? "前回のデータ" : "지난번 기록"));
  }
  const use = $("yr-saved-use");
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
  const y = String(($("yr-dob-y") && $("yr-dob-y").value) || "").replace(/\D/g, "");
  const mo = Number($("yr-dob-m") && $("yr-dob-m").value);
  const d = Number($("yr-dob-d") && $("yr-dob-d").value);
  const name = String(($("yr-name") && $("yr-name").value) || "").trim().slice(0, 20);
  const genderEl = document.querySelector('input[name="yr-gender"]:checked');
  const gender = genderEl && genderEl.value === "female" ? "female" : "male";
  const unknown = !!($("yr-time-unknown") && $("yr-time-unknown").checked);
  const timeRaw = String(($("yr-time") && $("yr-time").value) || "").trim();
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
  const errEl = $("yr-form-error");
  const inp = readInput();
  if (inp.error) { if (errEl) { errEl.textContent = inp.error; errEl.hidden = false; } return; }
  let palja = null;
  try { palja = paljaFromBirth(inp.dob, inp.time, { timeUnknown: inp.timeUnknown }); } catch (_) { palja = null; }
  if (!palja) { if (errEl) { errEl.textContent = T("errBirth"); errEl.hidden = false; } return; }
  if (errEl) errEl.hidden = true;
  state.palja = palja; state.gender = inp.gender; state.name = inp.name;
  state.dob = inp.dob; state.time = inp.time; state.timeUnknown = inp.timeUnknown;
  logSajuSearch({ name: inp.name, dob: inp.dob, time: inp.time, timeUnknown: inp.timeUnknown, gender: inp.gender, source: "2027", lang: LANG });
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({
      palja: paljaString(palja), dob: inp.dob, time: inp.time, timeUnknown: inp.timeUnknown,
      g: inp.gender === "female" ? "f" : "m", n: inp.name
    }));
  } catch (_) { /* ignore */ }
  runResult({ scroll: true });
}

/* ---------- 5) 결과 그리기 ---------- */
function meLine(r) {
  const pal = r.natal.paljaStr;
  const el = r.natal.dayEl;
  if (LANG === "ja") {
    const who = r.name ? `${r.name}さん · ` : "";
    return `${who}命式 ${pal} · 日干 ${r.natal.dayStem}(${EL_JA_READ[el] || el})`;
  }
  const who = r.name ? `${r.name} 님 · ` : "";
  return `${who}사주 ${pal} · 일간 ${r.natal.dayStem}(${el})`;
}

function renderMeeting(r) {
  const m = r.meeting;
  const rels = m.relLines.map((s) => `<li>${esc(s)}</li>`).join("");
  const strong = m.strongAreas.map((s) => `<li>${esc(s)}</li>`).join("");
  const care = m.careAreas.map((s) => `<li>${esc(s)}</li>`).join("");
  const seasonHtml = m.season
    ? `<div class="yr-season" id="yr-season">` +
        `<p class="yr-meet-label">${esc(T("meetSeason"))}</p>` +
        `<p class="yr-season-title">${esc(m.season.title)}</p>` +
        `<p class="yr-season-text">${esc(m.season.text)}</p>` +
      `</div>`
    : "";
  const checks = (m.checklist || []).map((c) =>
    `<li class="yr-check-item"><span class="yr-check-tag">${esc(c.tag)}</span><span class="yr-check-text">${esc(c.text)}</span></li>`
  ).join("");
  const checkHtml = checks
    ? `<div class="yr-check" id="yr-checklist">` +
        `<p class="yr-meet-label">${esc(T("meetCheck"))}</p>` +
        `<p class="yr-meet-sub">${esc(T("meetCheckSub"))}</p>` +
        `<ul class="yr-check-list">${checks}</ul>` +
      `</div>`
    : "";
  $("yr-meeting-body").innerHTML =
    `<div class="yr-meet-table">` +
      `<div class="yr-meet-row"><b>${esc(m.stemText)}</b><span>${esc(m.stemDesc)}</span></div>` +
      `<div class="yr-meet-row"><b>${esc(m.branchText)}</b><span>${esc(m.branchDesc)}</span></div>` +
    `</div>` +
    `<p class="yr-meet-label">${esc(T("meetHidden"))}</p>` +
    `<p class="yr-meet-sub">${esc(m.hiddenLine)}</p>` +
    `<p class="yr-meet-label">${esc(T("meetRels"))}</p>` +
    `<ul class="yr-meet-rels">${rels}</ul>` +
    `<div class="yr-areas">` +
      `<div class="yr-areas-box is-strong"><h4>${esc(T("meetStrong"))}</h4><ul>${strong}</ul></div>` +
      `<div class="yr-areas-box"><h4>${esc(T("meetCare"))}</h4><ul>${care}</ul></div>` +
    `</div>` +
    seasonHtml +
    checkHtml;
}

function renderFlow(r) {
  const root = $("yr-flow-list");
  if (!root || !Array.isArray(r.timeline)) return;
  root.innerHTML = r.timeline.map((t) =>
    `<li class="yr-flow-item${t.year === 2027 ? " is-current" : ""}" data-year="${t.year}">` +
      `<div class="yr-flow-head">` +
        `<span class="yr-flow-year">${esc(t.year)}</span>` +
        `<span class="yr-flow-pillar">${esc(t.pillar)}</span>` +
        `<span class="yr-flow-role">${esc(t.role)}</span>` +
      `</div>` +
      `<p class="yr-flow-text">${esc(t.text)}</p>` +
    `</li>`
  ).join("");
}

function renderCategories(r, unlocked) {
  const root = $("yr-cats");
  if (!root) return;
  root.innerHTML = r.categories.map((c) =>
    `<li class="yr-cat${unlocked ? "" : " is-locked"}" data-cat="${esc(c.key)}">` +
      `<div class="yr-cat-head">` +
        `<span class="yr-cat-ico" aria-hidden="true">${c.icon}</span>` +
        `<h3 class="yr-cat-title">${esc(c.title)}</h3>` +
        `<span class="yr-cat-lock" data-cat-lock aria-label="${esc(T("catLockedAria"))}"${unlocked ? " hidden" : ""}>🔒</span>` +
      `</div>` +
      `<p class="yr-cat-line">${esc(c.summary)}</p>` +
      `<div class="yr-cat-more"${unlocked ? "" : " hidden"}>` +
        `<div class="yr-cat-body">${c.body.map((p) => `<p>${esc(p)}</p>`).join("")}</div>` +
        `<p class="yr-cat-action"><b>${esc(T("catActionLabel"))}</b>${esc(c.action)}</p>` +
        (c.note ? `<p class="yr-cat-note">${esc(c.note)}</p>` : "") +
      `</div>` +
    `</li>`
  ).join("");
}

function monthTermText(m) {
  if (LANG === "ja") return `${m.month}月${m.startDay}日 ${m.termJa}から ${m.pillar}月`;
  return `${m.month}월 ${m.startDay}일 ${m.termKo}부터 ${m.pillar}月`;
}
function renderMonths(r) {
  const root = $("yr-months");
  if (!root) return;
  const suffix = LANG === "ja" ? "月" : "월";
  root.innerHTML = r.months.map((m) =>
    `<details class="yr-month${m.isTurn ? " is-turn" : ""}" data-month="${m.month}">` +
      `<summary>` +
        `<span class="yr-month-no">${m.month}${suffix}</span>` +
        `<span class="yr-month-pillar">${esc(m.pillar)}</span>` +
        (m.keyword ? `<span class="yr-month-keyword">${esc(m.keyword)}</span>` : "") +
        (m.isTurn ? `<span class="yr-month-turn">${esc(T("monthTurn"))}</span>` : "") +
        `<span class="yr-month-gods">${esc(m.ganGodLabel)} · ${esc(m.zhiGodLabel)}</span>` +
        `<span class="yr-month-mark" aria-hidden="true"></span>` +
      `</summary>` +
      `<div class="yr-month-body">` +
        `<p class="yr-month-term">${esc(monthTermText(m))}</p>` +
        (m.transition ? `<p class="yr-month-transition">${esc(m.transition)}</p>` : "") +
        (m.stemLine ? `<p class="yr-month-stem">${esc(m.stemLine)}</p>` : "") +
        `<p class="yr-month-line">${esc(m.line)}</p>` +
        (m.note ? `<p class="yr-month-note">${esc(m.note)}</p>` : "") +
      `</div>` +
    `</details>`
  ).join("");
}

function gateStatus(msg) {
  const el = $("yr-gate-status");
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ""; return; }
  el.textContent = msg;
  el.hidden = false;
}
function resetGate() {
  state.unlocked = false;
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  const gate = $("yr-gate");
  if (gate) gate.hidden = false;
  const btn = $("yr-gate-btn");
  if (btn) { btn.disabled = false; btn.textContent = T("gateBtn"); }
  gateStatus("");
  const un = $("yr-unlock-note"); if (un) { un.hidden = true; un.textContent = ""; }
  ["yr-meeting", "yr-flow", "yr-sentence", "yr-months-section"].forEach((id) => { const el = $(id); if (el) el.hidden = true; });
  const sub = $("yr-cats-sub"); if (sub) sub.textContent = T("catsSubLocked");
}

function runResult(opts = {}) {
  if (!state.palja) return;
  resetGate();
  let r = null;
  try {
    r = buildSeun2027({ palja: state.palja, gender: state.gender, name: state.name, lang: LANG });
  } catch (err) {
    console.warn("seun2027 build skipped:", err && (err.message || err));
    const errEl = $("yr-form-error");
    if (errEl) { errEl.textContent = T("errBirth"); errEl.hidden = false; }
    return;
  }
  state.reading = r;
  $("yr-result-kicker").textContent = T("resultKicker");
  $("yr-result-title").textContent = T("resultTitle");
  $("yr-theme-badge").textContent = r.badge;
  $("yr-slogan").textContent = r.slogan || "";
  $("yr-slogan-sub").textContent = r.sloganSub || "";
  const sHook = $("yr-slogan-hook");
  if (sHook) sHook.textContent = r.sloganHook || "";
  const otBox = $("yr-onething");
  if (otBox) {
    const otText = $("yr-onething-text");
    if (otText) otText.textContent = r.oneThing || "";
    otBox.hidden = !r.oneThing;
  }
  $("yr-hook").textContent = r.hook;
  $("yr-me-line").textContent = meLine(r);
  renderMeeting(r);
  renderFlow(r);
  renderCategories(r, false);
  $("yr-sentence-text").textContent = r.sentence;
  renderMonths(r);
  $("yr-result").hidden = false;
  updateLangLinks();
  // 결과가 화면에 보이게 된 뒤 광고 슬롯을 한 번 요청한다
  setTimeout(initAdSlot, 300);
  renderSaveCta();
  if (opts.scroll) {
    try { $("yr-result").scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { try { $("yr-result").scrollIntoView(); } catch (__) {} }
  }
}

/* 결과 직후 자동 저장 + 무료 인연 매칭 배너 (로그인 시 '✅ 내 계정에 저장됨') */
function renderSaveCta() {
  const box = $("yr-save-cta");
  if (!box) return;
  if (!state.reading) { box.hidden = true; return; }
  if (loggedIn) {
    box.innerHTML =
      `<p class="sl-cta-done"><span>${esc(T("savedDone"))}</span><a href="/matching/">${esc(T("savedMatching"))}</a>` +
      `<button type="button" class="sl-logout" data-yr-logout>${esc(T("logout"))}</button></p>`;
  } else {
    box.innerHTML =
      `<p class="sl-cta-kicker">${esc(T("saveKicker"))}</p>` +
      `<p class="sl-cta-title">${esc(T("saveTitle"))}</p>` +
      `<button type="button" class="sl-cta-btn" id="yr-save-cta-btn">${esc(T("saveBtn"))}</button>` +
      `<p class="sl-cta-trust">${esc(T("saveTrust"))}</p>`;
  }
  box.hidden = false;
}

/* ---------- 6) 광고 잠금 ---------- */
function adEl() { return $("yr-ad"); }
function adStatus() {
  const ins = adEl();
  if (!ins) return "none";
  const st = ins.getAttribute("data-ad-status");
  if (st === "filled") return "filled";
  if (st === "unfilled") return "unfilled";
  if (st === "error") return "error";
  return "pending";
}
function initAdSlot() {
  const ins = adEl();
  if (!ins) return;
  if (adPushed || ins.getAttribute("data-adsbygoogle-status")) return;
  adPushed = true;
  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch (err) {
    console.warn("yr ad push skipped:", err && (err.message || err));
  }
}
/* 광고 슬롯이 상태를 정할 때까지 잠깐 기다린다. 상태가 끝내 없으면 none(광고 없음) */
function waitForAdDecision(maxMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      const s = adStatus();
      if (s !== "pending") return resolve(s);
      if (Date.now() - started >= maxMs) return resolve("none");
      setTimeout(tick, 150);
    };
    tick();
  });
}
function unlockDetail(opts = {}) {
  if (state.unlocked) return;
  state.unlocked = true;
  const gate = $("yr-gate");
  if (gate) gate.hidden = true;
  const meet = $("yr-meeting"); if (meet) meet.hidden = false;
  const flow = $("yr-flow"); if (flow) flow.hidden = false;
  const sent = $("yr-sentence"); if (sent) sent.hidden = false;
  const mon = $("yr-months-section"); if (mon) mon.hidden = false;
  document.querySelectorAll("#yr-cats .yr-cat").forEach((li) => {
    li.classList.remove("is-locked");
    const lock = li.querySelector("[data-cat-lock]"); if (lock) lock.hidden = true;
    const more = li.querySelector(".yr-cat-more"); if (more) more.hidden = false;
  });
  const sub = $("yr-cats-sub"); if (sub) sub.textContent = T("catsSubOpen");
  if (meet) {
    if (!meet.hasAttribute("tabindex")) meet.setAttribute("tabindex", "-1");
    try { meet.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
  }
}
function startAdViewCountdown() {
  const btn = $("yr-gate-btn");
  let left = AD_VIEW_SECONDS;
  if (btn) { btn.disabled = true; btn.textContent = T("gateUnlocking").replace("{n}", left); }
  gateStatus(T("gateWatching"));
  countdownTimer = setInterval(() => {
    left -= 1;
    if (left > 0) {
      if (btn) btn.textContent = T("gateUnlocking").replace("{n}", left);
      return;
    }
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
    if (btn) { btn.disabled = false; btn.textContent = T("gateBtn"); }
    gateStatus(T("gateOpened"));
    unlockDetail({ fromAd: true });
  }, 1000);
}
async function onGateClick() {
  if (state.unlocked) return;
  const btn = $("yr-gate-btn");
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  let s = adStatus();
  if (s === "pending") {
    gateStatus(T("gateChecking"));
    s = await waitForAdDecision(AD_WAIT_MS);
  }
  // 광고가 실제로 렌더된 상태(filled)일 때만 잠금을 유지하고, 광고를 보여 주며 카운트다운 뒤 연다.
  if (s === "filled") {
    startAdViewCountdown();
    return;
  }
  // unfilled · error · 광고 없음(none) → 막히지 않게 안내하고 바로 연다(예비 동작)
  gateStatus(T("gateNoAd"));
  const un = $("yr-unlock-note");
  if (un) { un.textContent = T("gateNoAd"); un.hidden = false; }
  btn.disabled = false;
  unlockDetail({ fromAd: false });
}

/* ---------- 7) Google 로그인 · 저장된 사주 ---------- */
let accountMod = null;
async function getAccount() {
  if (accountMod) return accountMod;
  accountMod = await import("/account.js?v=7");
  return accountMod;
}
async function onSignedIn(user, opts = {}) {
  const mod = await getAccount();
  const sameUser = loggedIn && loggedInUid === user.uid;
  loggedIn = true;
  loggedInUid = user.uid;
  let prof = null;
  try { prof = await mod.loadSavedProfile(user); } catch (_) { prof = null; }
  if (prof && prof.dob && prof.time) {
    let p = null;
    try { p = paljaFromBirth(prof.dob, prof.time, { timeUnknown: false }); } catch (_) { p = null; }
    if (p) {
      fillForm(prof);
      const gender = prof.gender === "female" ? "female" : "male";
      setSavedBar({ palja: p, gender, name: prof.name || "", dob: prof.dob, time: prof.time, timeUnknown: false, source: "google" });
      state.palja = p; state.gender = gender; state.name = String(prof.name || "").slice(0, 20);
      state.dob = prof.dob; state.time = prof.time; state.timeUnknown = false;
      runResult({ scroll: false });
      const msg = $("yr-login-msg"); if (msg) msg.hidden = true;
      return;
    }
  }
  /* 저장된 사주가 없는 새 회원 — '저장' CTA(로그인 → 내 2027 운세 저장)를 직접 눌러 로그인한 경우에만 현재 입력을 계정에 저장한다.
   *  자동 로그인 반영·'저장된 사주로 보기' 버튼·다른 사람 사주를 보고 있을 때의 로그인에서는 저장하지 않는다(덮어쓰기 방지). */
  let savedNow = false;
  if (opts.allowSave && state.palja && state.dob && state.time && !state.timeUnknown) {
    try {
      savedNow = await mod.saveSavedProfile(user, { name: state.name, gender: state.gender, dob: state.dob, time: state.time });
    } catch (_) { savedNow = false; }
    if (savedNow) {
      setSavedBar({ palja: state.palja, gender: state.gender, name: state.name, dob: state.dob, time: state.time, timeUnknown: false, source: "google" });
    }
  }
  renderSaveCta();
  const msg = $("yr-login-msg");
  if (msg) {
    if (savedNow) { msg.textContent = T("loginSavedNow"); msg.hidden = false; }
    else if (!sameUser) { msg.textContent = T("loginNoSaved"); msg.hidden = false; }
    else msg.hidden = true;
  }
}
function onSignedOut() {
  loggedIn = false;
  loggedInUid = null;
  if (state.saved && state.saved.source === "google") {
    const last = loadLastGuest();
    if (last) setSavedBar(last);
    else { state.saved = null; const bar = $("yr-saved"); if (bar) bar.hidden = true; }
  }
  renderSaveCta();
  const msg = $("yr-login-msg"); if (msg) msg.hidden = true;
}

/* 로그인 유도 버튼 공통 — GA4 login_cta_click 전송 후 Google 로그인 */
async function yrGoogleLogin(loc, msgEl, opts = {}) {
  const mod = await getAccount();
  try { mod.trackLoginCta(loc, location.pathname); } catch (_) { /* ignore */ }
  if (msgEl) { msgEl.textContent = T("loginOpening"); msgEl.hidden = false; }
  const sw = await import("/signin-widget.js?v=4");
  const u = await sw.startGoogleSignIn();
  if (u) {
    if (msgEl) { msgEl.textContent = T("loginLoading"); msgEl.hidden = false; }
    await onSignedIn(u, opts);
  } else if (msgEl) msgEl.hidden = true;
  return u;
}

async function initLogin() {
  try {
    const mod = await getAccount();
    try {
      const sw = await import("/signin-widget.js?v=4");
      sw.resumeRedirect().then((u) => { if (u) onSignedIn(u); }).catch(() => {});
    } catch (_) { /* ignore */ }
    mod.onAccountChange((u) => { if (u) onSignedIn(u); else onSignedOut(); });
    mod.initAccount().then((u) => { if (u) onSignedIn(u); }).catch(() => {});
    const btn = $("yr-google-btn");
    if (btn) {
      btn.addEventListener("click", async () => {
        const msg = $("yr-login-msg");
        try { await yrGoogleLogin("seun2027_form_google_btn", msg); }
        catch (_) { if (msg) { msg.textContent = T("loginFail"); msg.hidden = false; } }
      });
    }
    /* 저장 CTA · 로그아웃 */
    document.addEventListener("click", async (e) => {
      const t = e.target && e.target.closest ? e.target : null;
      if (!t || !t.closest) return;
      const msg = $("yr-login-msg");
      if (t.closest("#yr-save-cta-btn")) {
        if (ctaBusy) return;
        ctaBusy = true;
        const b = $("yr-save-cta-btn"); if (b) b.disabled = true;
        try { await yrGoogleLogin("seun2027_save_cta", msg, { allowSave: true }); }
        catch (_) { if (msg) { msg.textContent = T("loginFail"); msg.hidden = false; } }
        finally { ctaBusy = false; const b2 = $("yr-save-cta-btn"); if (b2) b2.disabled = false; }
        return;
      }
      if (t.closest("[data-yr-logout]")) {
        e.preventDefault();
        try { const m = await getAccount(); await m.signOutGoogle(); } catch (_) { /* ignore */ }
      }
    });
  } catch (e) {
    console.warn("yr login init skipped:", e && (e.message || e));
  }
}

/* ---------- 8) i18n 적용 ---------- */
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
    if (v) el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n-ph"));
    if (v) el.setAttribute("placeholder", v);
  });
  const setHref = (id, href, text) => {
    const el = $(id);
    if (!el) return;
    el.setAttribute("href", href);
    if (text != null) el.textContent = text;
  };
  const brand = $("yr-brand");
  if (brand) { brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/"); brand.setAttribute("lang", LANG); }
  setHref("yr-foot-home", LANG === "ja" ? "/ja/" : "/", T("footHome"));
  setHref("yr-foot-ja", LANG === "ja" ? "/?lang=ko" : "/ja/?lang=ja", T("footJa"));
  setHref("yr-foot-privacy", "/privacy/", T("footPrivacy"));
  setHref("yr-foot-terms", "/terms/", T("footTerms"));
  setHref("yr-rel-manseryeok", LANG === "ja" ? "/manseryeok/?lang=ja" : "/manseryeok/");
  setHref("yr-goals-banner", LANG === "ja" ? "/goals/?lang=ja" : "/goals/");
  setHref("yr-rel-goals", LANG === "ja" ? "/goals/?lang=ja" : "/goals/");
  setHref("yr-rel-fortune", "/#fortune");
  setHref("yr-rel-destiny", LANG === "ja" ? "/destiny/?lang=ja" : "/destiny/");
  setHref("yr-rel-saju", LANG === "ja" ? "/saju/?lang=ja" : "/saju/");
  if (state.saved) setSavedBar(state.saved);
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

  const form = $("yr-form");
  if (form) form.addEventListener("submit", submitForm);
  const yEl = $("yr-dob-y"), mSel = $("yr-dob-m");
  if (yEl) yEl.addEventListener("input", () => { yEl.value = yEl.value.replace(/[^\d]/g, "").slice(0, 4); });
  if (mSel) mSel.addEventListener("change", syncDays);
  const unk = $("yr-time-unknown");
  if (unk) unk.addEventListener("change", () => {
    const t = $("yr-time");
    if (t) { t.disabled = !!unk.checked; if (unk.checked) t.value = ""; }
  });
  const savedUse = $("yr-saved-use");
  if (savedUse) savedUse.addEventListener("click", () => {
    if (!state.saved) return;
    state.palja = state.saved.palja;
    state.gender = state.saved.gender;
    state.name = state.saved.name;
    state.dob = state.saved.dob || ""; state.time = state.saved.time || ""; state.timeUnknown = !!state.saved.timeUnknown;
    logSajuSearch({ name: state.name, dob: state.dob, time: state.time, timeUnknown: state.timeUnknown, gender: state.gender, source: "2027", lang: LANG });
    runResult({ scroll: true });
  });
  const gateBtn = $("yr-gate-btn");
  if (gateBtn) gateBtn.addEventListener("click", onGateClick);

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
