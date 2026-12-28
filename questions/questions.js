/* ============================================================
 * 사주매치 · 「운명의 질문」/「運命の質問」 게시판 (questions.js v1)
 *  - 짧은 Q&A 게시판: 글(최대 150자) + 카테고리 5종 + 국적(국기) + 답글(최대 100자)
 *  - Google 로그인한 사람만 글·답글 작성. 글·답글 읽기는 누구나.
 *  - Firestore: qna_posts / qna_posts·replies / qna_profiles / qna_private /
 *               qna_limits / qna_reports (규칙과 같은 제한을 클라이언트에서도 검사)
 *  - 작성자 닉네임을 누르면 프로필 패널: '사주 공개'에 동의한 사람만 사주 결과 요약을 보여 주고
 *    (생년월일·연락처는 절대 표시하지 않음) '나와 궁합 보기'로 #pair 계산에 바로 이어 준다.
 *  - 글·답글 '내 언어로 번역해서 보기'(무료 Google 번역 엔드포인트 → 실패 시 MyMemory → Google 번역 링크)
 *  - UK: 언어 전환은 sajuSiteLang · ?lang= · 브라우저 언어 순으로 판단.
 * ============================================================ */

import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, deleteDoc, increment,
  query, where, limit, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { getAuth, signOut } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import {
  initAccount, onAccountChange, getCurrentUser, signInWithGoogle,
  googleAuthErrorMessage, loadSavedProfile, trackLoginCta
} from "/account.js?v=4";
import { buildSajuSummaryFromInputs, calcAppearancePopularity, computeCompat } from "/compat-engine.js?v=7";
import { evaluateNobleSaju, evaluateNobleFromSummary } from "/saju-noble.js?v=20";

/* ------------------------------------------------------------
 * 0) Firebase (account.js 와 같은 설정·같은 앱 인스턴스)
 * ------------------------------------------------------------ */
const firebaseConfig = {
  apiKey: "AIzaSyBUqe-XAbE1XkUh0i511LJ82emllR1AAFQ",
  authDomain: "tellmescret.firebaseapp.com",
  projectId: "tellmescret",
  storageBucket: "tellmescret.firebasestorage.app",
  messagingSenderId: "373304860236",
  appId: "1:373304860236:web:f70646ad6e4c0f68361ee9"
};
const fbApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(fbApp);
const auth = getAuth(fbApp);

const COL_POSTS = "qna_posts";
const COL_PROFILES = "qna_profiles";
const COL_PRIVATE = "qna_private";
const COL_LIMITS = "qna_limits";
const COL_REPORTS = "qna_reports";

const MAX_POST_LEN = 150;
const MAX_REPLY_LEN = 100;
const MAX_POST_PER_DAY = 3;
const MAX_REPLY_PER_DAY = 10;
const COOLDOWN_MS = 60 * 1000;
const HIDE_THRESHOLD_POST = 3;
const HIDE_THRESHOLD_REPLY = 3;
const LIST_LIMIT = 100;
const OFFICIAL_UID = "official";
const PAIR_GUEST_KEY = "sajuMatchPairGuest";

/* ------------------------------------------------------------
 * 0-b) URL 미리 채움 — 다른 페이지(예: /destiny/ '여행 동반자 찾기')에서
 *      /questions/?cat=travel&text=... 로 넘어오면 카테고리·본문을 채워 둔다.
 *      파라미터가 없으면 아무 일도 하지 않는다. (?lang= 처리보다 먼저 읽어 둔다)
 * ------------------------------------------------------------ */
const PREFILL = (() => {
  try {
    const q = new URLSearchParams(location.search);
    const cat = q.get("cat") || "";
    const text = String(q.get("text") || "").slice(0, MAX_POST_LEN);
    const okCat = ["saju", "match", "travel", "kr", "jp"].includes(cat);
    return { cat: okCat ? cat : "", text: text, applied: false };
  } catch (_) { return { cat: "", text: "", applied: false }; }
})();

/* ------------------------------------------------------------
 * 1) 언어 판단 — ?lang= → localStorage(sajuSiteLang) → 브라우저 언어
 * ------------------------------------------------------------ */
function detectLang() {
  let q = "";
  try { q = new URLSearchParams(location.search).get("lang") || ""; } catch (_) { q = ""; }
  if (/[?&]oobCode=/.test(location.search)) q = ""; // 이메일 로그인 링크 복귀 때 Firebase가 붙인 lang은 무시
  if (q === "ko" || q === "ja") {
    try { localStorage.setItem("sajuSiteLang", q); } catch (_) { /* ignore */ }
    try {
      if (history.replaceState) history.replaceState(null, "", location.pathname + location.hash);
    } catch (_) { /* ignore */ }
    return q;
  }
  let stored = "";
  try { stored = localStorage.getItem("sajuSiteLang") || ""; } catch (_) { /* ignore */ }
  if (stored === "ko" || stored === "ja") return stored;
  const nav = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
  for (let i = 0; i < nav.length; i++) {
    if (/^ja([-_]|$)/i.test(String(nav[i]))) return "ja";
  }
  return "ko";
}
let LANG = detectLang();

/* ------------------------------------------------------------
 * 2) 문구 (한국어 / 日本語)
 * ------------------------------------------------------------ */
const CATS = [
  { key: "saju",   emoji: "🔮", ko: "사주 질문",   ja: "四柱の質問" },
  { key: "match",  emoji: "💘", ko: "궁합·매칭",   ja: "相性・マッチング" },
  { key: "travel", emoji: "🧳", ko: "여행 동반자", ja: "旅行仲間" },
  { key: "kr",     emoji: "🇰🇷", ko: "한국 정보",  ja: "韓国の情報" },
  { key: "jp",     emoji: "🇯🇵", ko: "일본 정보",  ja: "日本の情報" }
];
const CAT_MAP = {};
CATS.forEach(c => { CAT_MAP[c.key] = c; });
const COUNTRIES = [
  { key: "kr", flag: "🇰🇷", ko: "한국", ja: "韓国" },
  { key: "jp", flag: "🇯🇵", ko: "일본", ja: "日本" },
  { key: "other", flag: "🌏", ko: "그 외", ja: "その他" }
];
const COUNTRY_MAP = {};
COUNTRIES.forEach(c => { COUNTRY_MAP[c.key] = c; });

const I18N = {
  ko: {
    pageTitle: "운명의 질문 — 사주매치",
    pageDesc: "짧은 질문 하나가 운명의 기록처럼 남는 Q&A 게시판. 사주 질문, 궁합·매칭, 여행 동반자, 한국 정보, 일본 정보를 두세 줄로 나누고 Google 로그인으로 답글을 달아 보세요.",
    brand: "사주매치",
    kicker: "운명의 메시지 기록",
    h1: "운명의 질문",
    lead: "두세 줄짜리 짧은 질문 하나가 운명의 기록처럼 남고, 답글로 인연이 이어지는 곳. 사주와 궁합, 여행 동반자, 한국과 일본의 이야기를 자유롭게 묻고 답해 보세요.",
    tag1: "🔮 사주·궁합·여행·한국·일본",
    tag2: "Google 로그인으로 참여",
    loginTitle: "운명의 질문에 참여해 보세요",
    loginDesc: "글과 답글은 Google 로그인한 분만 남길 수 있어요. 읽기는 누구나 자유롭게 볼 수 있어요.",
    googleLogin: "Google로 로그인",
    googleLoggingIn: "Google 로그인 창을 여는 중…",
    loggedInSuffix: "님 · Google 로그인됨",
    profileBtn: "내 프로필",
    logout: "로그아웃",
    composerTitle: "운명의 질문 남기기",
    composerPh: "두세 줄이면 충분해요. (최대 150자, 링크·연락처는 쓸 수 없어요)",
    submitPost: "질문 남기기",
    submitting: "올리는 중…",
    catLabel: "카테고리",
    filterAll: "전체",
    onlyCompat: "💘 나와 잘 맞는 사람만 보기",
    onlyCompatHint: "80% 이상",
    compatPill: (n) => `나와 궁합 ${n}%`,
    compatEmpty: "나와 80% 이상 맞는 글이 아직 없어요. 토글을 꾸면 전체 글을 볼 수 있어요.",
    emptyStrong: "첫 운명의 질문을 남겨 보세요",
    emptySpan: "아직 이 카테고리에는 질문이 없어요. 짧은 한 줄도 괜찮아요.",
    samplesTitle: "먼저 올라온 질문",
    samplesNote: "비슷한 고민이 있으면 편하게 남겨 보세요.",
    anonName: "익명",
    loading: "질문을 불러오는 중…",
    loadFail: "질문을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
    replyShow: (n) => `답글 ${n}개 보기`,
    replyHide: "답글 접기",
    replyNone: "아직 답글이 없어요. 첫 답글을 남겨 보세요.",
    replyPh: "짧은 답글 한마디 (최대 100자)",
    replySubmit: "답글 달기",
    replyNeedLogin: "답글을 달려면 Google 로그인이 필요해요.",
    replyNeedProfile: "프로필을 정하면 답글을 달 수 있어요.",
    replyCount: (n) => `답글 ${n}`,
    report: "신고",
    delete: "삭제",
    deleteConfirm: "이 질문을 삭제할까요? 삭제한 글은 되돌릴 수 없어요.",
    replyDeleteConfirm: "이 답글을 삭제할까요?",
    reportTitle: "신고하기",
    reportDesc: "확인 후 숨김 처리할 수 있어요. 같은 글은 한 번만 신고할 수 있어요.",
    reportSpam: "스팸·광고",
    reportAbuse: "불쾌한 말·괴롭힘",
    reportOther: "기타",
    reportSubmit: "신고 보내기",
    reportDone: "신고가 접수됐어요. 확인 후 처리할게요.",
    reportAlready: "이미 신고한 글이에요.",
    cancel: "취소",
    close: "닫기",
    translatedLabel: "번역",
    translateBtn: "🌐 한국어로 번역해서 보기",
    translating: "번역 중…",
    hideTranslation: "번역 숨기기",
    translateFail: "자동 번역이 잘 안 됐어요. Google 번역에서 열어 드릴게요.",
    translateNote: "자동 번역이라 원문과 조금 다를 수 있어요.",
    langNameKo: "한국어",
    langNameJa: "일본어",
    langNameOther: "다른 언어",
    country_kr: "한국", country_jp: "일본", country_other: "그 외",
    panelTitle: "작성자 프로필",
    panelLoading: "프로필을 불러오는 중…",
    panelNotFound: "프로필 정보를 찾을 수 없어요.",
    panelOpen: "사주 공개 중",
    panelClosed: "사주 비공개",
    panelPrivate: "이 분은 사주 공개에 동의하지 않았어요. 닉네임과 국적만 보여요.",
    samplePrivateNote: "사주 정보는 비공개예요. 닉네임과 국적, 짧은 소개만 보여요.",
    sampleProfileNote: "「먼저 올라온 질문」에 익명으로 먼저 올려 둔 글의 작성자예요.",
    sajuCardTitle: "사주 결과 요약",
    ilju: "일주",
    palja: "사주 팔자",
    pillarYear: "연주", pillarMonth: "월주", pillarDay: "일주", pillarTime: "시주",
    timeUnknownShort: "시간 모름",
    elementDist: "오행 분포",
    dayMaster: "일간",
    strongTenGod: "강한 십성",
    lackingElement: "부족한 오행",
    zodiacLabel: "띠",
    nobleLabel: "귀격 등급",
    lookLabel: "외모 등급",
    popLabel: "인기",
    charmTypeLabel: "매력 타입",
    oneLinerLabel: "성향 한 줄",
    measureCompat: "💘 나와 궁합 보기",
    measureCompatDesc: "이 분의 생년월일을 다시 입력하지 않아도 저장된 사주로 바로 궁합을 계산해요.",
    manseryeokBtn: "📜 만세력 보기",
    manseryeokDesc: "이 분의 사주로 만세력 페이지를 이어서 봐요.",
    pairLoginNeeded: "궁합을 보려면 Google 로그인이 필요해요. 로그인하면 바로 이어서 계산할게요.",
    pairLoginBtn: "Google로 로그인하고 궁합 보기",
    privacyNote: "생년월일과 연락처는 공개되지 않아요. 사주 결과 요약만 보여요.",
    profileTitleNew: "처음 한 번만 프로필을 정해 주세요",
    profileTitleEdit: "내 프로필",
    nickLabel: "닉네임",
    nickPh: "게시판에 보일 이름 (1~20자)",
    countryLabel: "국적 (국기로 표시돼요)",
    genderLabel: "성별 (선택 · 궁합·외모 표시에 쓰여요)",
    genderNone: "밝히지 않음",
    genderMale: "남성",
    genderFemale: "여성",
    sajuShareLabel: "사주 공개 — 내 닉네임을 누른 사람에게 사주 결과 요약 보여 주기",
    sajuShareHint: "생년월일·출생시각·연락처는 공개되지 않아요. 일주·오행·성향·궁합 같은 사주 결과 요약만 보이고, '나와 궁합 보기' 계산에도 그대로 쓰여요.",
    birthDateLabel: "생년월일",
    birthDatePh: "YYYY-MM-DD",
    birthTimeLabel: "태어난 시간",
    birthTimePh: "HH:MM",
    birthTimeUnknown: "시간 모름",
    birthReuseNote: "기존 프로필(매칭 등)에 저장된 생년월일·출생시각을 그대로 씁니다. 바꾸려면 아래에서 수정하세요.",
    sajuPreview: (ilju, el) => `미리 보기: ${ilju}일주 · 일간 ${el} — 저장하면 위 내용으로 사주 결과 요약이 만들어져요.`,
    save: "저장",
    saving: "저장 중…",
    profileSaved: "프로필을 저장했어요.",
    errNick: "닉네임을 1~20자로 입력해 주세요.",
    errCountry: "국적을 골라 주세요.",
    errBirth: "생년월일을 YYYY-MM-DD 형식으로 정확히 입력해 주세요.",
    errTime: "태어난 시간을 HH:MM 형식(24시간)으로 입력하거나 '시간 모름'을 체크해 주세요.",
    errNeedBirth: "사주를 공개하려면 생년월일이 필요해요.",
    errShort: "조금 더 적어 주세요. (2자 이상)",
    errLong: (max) => `최대 ${max}자까지 쓸 수 있어요.`,
    errLink: "링크(주소)는 쓸 수 없어요.",
    errContact: "이메일·전화번호 같은 연락처는 쓸 수 없어요.",
    errEmoji: "이모지는 6개까지 쓸 수 있어요.",
    errRepeat: "같은 글자를 너무 많이 반복했어요.",
    errLimitPost: "오늘은 질문을 3개까지 남길 수 있어요. 내일 다시 남겨 주세요.",
    errLimitReply: "오늘은 답글을 10개까지 달 수 있어요. 내일 다시 달아 주세요.",
    errCooldown: (s) => `방금 올리셨어요. ${s}초 뒤에 다시 시도해 주세요.`,
    errAuth: "Google 로그인이 필요해요.",
    errGeneric: "문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
    errPermission: "권한이 없어 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
    posted: "질문을 남겼어요.",
    replied: "답글을 달았어요.",
    deleted: "삭제했어요.",
    ctaText: "사주매치에서는 내 사주 보기·오늘의 운세·무료 궁합을 바로 무료로 확인할 수 있어요.",
    ctaHome: "사주매치 홈",
    ctaPair: "💘 무료 궁합 보기",
    footPair: "무료 궁합",
    footOtherLang: "日本語ページ",
    footPrivacy: "개인정보처리방침",
    footTerms: "이용약관",
    footNote: "운명의 질문은 사주·오행 풀이를 바탕으로 한 참고·교류 공간이며, 전문 상담이나 의료·법률 자문이 아니에요. 글과 답글의 내용은 작성자 본인의 의견입니다.",
    fate: {
      saju: ["오늘의 질문이 내일의 답이 되는 자리예요.", "타고난 여덟 글자에도 묻는 사람마다 다른 결이 있어요.", "같은 일주라도 계절 따라 빛이 달라요.", "운명은 묻는 만큼 조금 더 가까워집니다."],
      match: ["끌림에는 이유가, 오래감에는 노력이 있어요.", "합이 있으면 충도 있는 법, 결이 맞는 속도를 찾아보세요.", "궁합은 정답이 아니라 함께 걷는 지도예요.", "인연은 두 사람의 시간이 겹치는 곳에서 시작돼요."],
      travel: ["길은 누구와 걷느냐가 반쯤을 정해요.", "낯선 도시에서 첫 하루가 오래 기억에 남아요.", "좋은 동행은 작은 배려에서 시작돼요.", "지도에 없는 길도 함께면 이야기가 돼요."],
      kr: ["처음 오는 사람에게도 골목 하나는 열려 있어요.", "한국의 계절은 겉옷 한 겹이면 충분해요.", "작은 가게의 주인장이 동네 정보의 원천이에요.", "서울의 지하철 번호 하나면 반은 익숙해져요."],
      jp: ["일본의 길은 작은 표지판이 이끌어요.", "편의점 한 곳이 여행의 든든한 친구가 돼요.", "여름 축제의 북소리는 멀리서도 이끌려요.", "첫 골목에 대한 호기심이 그 도시의 문이 돼요."]
    },
    tenGod: { "비겁": "비겁(주관·독립심)", "식상": "식상(표현·아이디어)", "재성": "재성(현실·추진력)", "관성": "관성(책임·원칙)", "인성": "인성(수용·사색)" },
    elements: { "목": "목(木)", "화": "화(火)", "토": "토(土)", "금": "금(金)", "수": "수(水)" },
    elShort: { "목": "목", "화": "화", "토": "토", "금": "금", "수": "수" },
    zodiac: { "子": "쥐띠", "丑": "소띠", "寅": "호랑이띠", "卯": "토끼띠", "辰": "용띠", "巳": "뱀띠", "午": "말띠", "未": "양띠", "申": "원숭이띠", "酉": "닭띠", "戌": "개띠", "亥": "돼지띠" },
    elKeyword: { "목": "성장·기획·유연함", "화": "표현력·열정·활발함", "토": "안정·신뢰·포용력", "금": "결단력·완성도·절제", "수": "지혜·감성·깊이" },
    tgTitle: { "비겁": "주관이 뚜렷한 사람", "식상": "표현력이 좋은 사람", "재성": "현실 감각이 좋은 사람", "관성": "책임감 있는 사람", "인성": "포용력이 깊은 사람" },
    oneLinerSuffix: " 기운이 강한 편이에요."
  },
  ja: {
    pageTitle: "運命の質問 — 四柱推命マッチ",
    pageDesc: "短い質問が運命の記録のように残るQ&A掲示板。四柱の質問、相性・マッチング、旅行仲間、韓国の情報、日本の情報を二、三行で。Googleログインで返信できます。",
    brand: "四柱推命マッチ",
    kicker: "運命のメッセージの記録",
    h1: "運命の質問",
    lead: "二、三行の短い質問が運命の記録のように残り、返信でご縁がつながる場所。四柱や相性、旅仲間、韓国と日本の話を気軽に聞いたり答えたりしてみましょう。",
    tag1: "🔮 四柱・相性・旅・韓国・日本",
    tag2: "Googleログインで参加",
    loginTitle: "運命の質問に参加してみましょう",
    loginDesc: "質問と返信はGoogleログインした方だけが書けます。読むのはどなたでも自由です。",
    googleLogin: "Googleでログイン",
    googleLoggingIn: "Googleのログイン画面を開いています…",
    loggedInSuffix: "さん · Googleログイン中",
    profileBtn: "マイプロフィール",
    logout: "ログアウト",
    composerTitle: "運命の質問を書く",
    composerPh: "二、三行で十分です。（最大150文字・リンクや連絡先は書けません）",
    submitPost: "質問を投稿",
    submitting: "投稿中…",
    catLabel: "カテゴリー",
    filterAll: "すべて",
    onlyCompat: "💘 相性のいい人だけ見る",
    onlyCompatHint: "80%以上",
    compatPill: (n) => `相性 ${n}%`,
    compatEmpty: "80%以上合う投稿はまだありません。トグルを切ると全ての投稿を見られます。",
    emptyStrong: "最初の運命の質問を残してみましょう",
    emptySpan: "このカテゴリーにはまだ質問がありません。短いひとことも大歓迎です。",
    samplesTitle: "先に上がった質問",
    samplesNote: "似た悩みがあれば気軽に書いてみてください。",
    anonName: "匿名",
    loading: "質問を読み込んでいます…",
    loadFail: "質問を読み込めませんでした。しばらくしてからお試しください。",
    replyShow: (n) => `返信${n}件を見る`,
    replyHide: "返信を閉じる",
    replyNone: "まだ返信はありません。最初の返信を書いてみましょう。",
    replyPh: "短い返信ひとこと（最大100文字）",
    replySubmit: "返信する",
    replyNeedLogin: "返信するにはGoogleログインが必要です。",
    replyNeedProfile: "プロフィールを設定すると返信できます。",
    replyCount: (n) => `返信 ${n}`,
    report: "通報",
    delete: "削除",
    deleteConfirm: "この質問を削除しますか？削除すると元に戻せません。",
    replyDeleteConfirm: "この返信を削除しますか？",
    reportTitle: "通報する",
    reportDesc: "確認後、非表示にできます。同じ投稿への通報は1回までです。",
    reportSpam: "スパム・広告",
    reportAbuse: "不快な言葉・嫌がらせ",
    reportOther: "その他",
    reportSubmit: "通報を送る",
    reportDone: "通報を受け付けました。確認して対応します。",
    reportAlready: "すでに通報済みです。",
    cancel: "キャンセル",
    close: "閉じる",
    translatedLabel: "翻訳",
    translateBtn: "🌐 日本語に翻訳して読む",
    translating: "翻訳中…",
    hideTranslation: "翻訳を閉じる",
    translateFail: "自動翻訳ができませんでした。Google翻訳で開きます。",
    translateNote: "自動翻訳のため、原文と少し異なる場合があります。",
    langNameKo: "韓国語",
    langNameJa: "日本語",
    langNameOther: "その他の言語",
    country_kr: "韓国", country_jp: "日本", country_other: "その他",
    panelTitle: "投稿者のプロフィール",
    panelLoading: "プロフィールを読み込んでいます…",
    panelNotFound: "プロフィールが見つかりませんでした。",
    panelOpen: "四柱公開中",
    panelClosed: "四柱非公開",
    panelPrivate: "この方は四柱の公開に同意していません。ニックネームと国籍のみ表示しています。",
    samplePrivateNote: "四柱情報は非公開です。ニックネームと国籍、短い紹介だけを表示しています。",
    sampleProfileNote: "「先に上がった質問」に匿名で先に投稿された記事の書き手です。",
    sajuCardTitle: "四柱の結果まとめ",
    ilju: "日柱",
    palja: "四柱八字",
    pillarYear: "年柱", pillarMonth: "月柱", pillarDay: "日柱", pillarTime: "時柱",
    timeUnknownShort: "時間不明",
    elementDist: "五行のバランス",
    dayMaster: "日干",
    strongTenGod: "強い十神",
    lackingElement: "不足している五行",
    zodiacLabel: "十二支",
    nobleLabel: "貴格グレード",
    lookLabel: "外見グレード",
    popLabel: "人気",
    charmTypeLabel: "魅力タイプ",
    oneLinerLabel: "性格ひとこと",
    measureCompat: "💘 この人と相性を見る",
    measureCompatDesc: "相手の生年月日を入力し直さなくても、保存された四柱ですぐに相性を計算します。",
    manseryeokBtn: "📜 万年暦を見る",
    manseryeokDesc: "この人の四柱で万年暦ページを続けて見ます。",
    pairLoginNeeded: "相性を見るにはGoogleログインが必要です。ログインすると、そのまま計算を続けます。",
    pairLoginBtn: "Googleでログインして相性を見る",
    privacyNote: "生年月日や連絡先は公開されません。四柱の結果まとめだけが表示されます。",
    profileTitleNew: "最初に一度だけプロフィールを設定してください",
    profileTitleEdit: "マイプロフィール",
    nickLabel: "ニックネーム",
    nickPh: "掲示板に表示される名前（1〜20文字）",
    countryLabel: "国籍（国旗で表示されます）",
    genderLabel: "性別（任意・相性や外見の表示に使用）",
    genderNone: "回答しない",
    genderMale: "男性",
    genderFemale: "女性",
    sajuShareLabel: "四柱を公開 — ニックネームを押した人に四柱の結果まとめを表示する",
    sajuShareHint: "生年月日・出生時刻・連絡先は公開されません。日柱・五行・性格・相性などの四柱の結果まとめだけが表示され、「この人と相性を見る」の計算にもそのまま使われます。",
    birthDateLabel: "生年月日",
    birthDatePh: "YYYY-MM-DD",
    birthTimeLabel: "生まれた時刻",
    birthTimePh: "HH:MM",
    birthTimeUnknown: "時間不明",
    birthReuseNote: "既存のプロフィール（マッチングなど）に保存された生年月日・出生時刻をそのまま使います。変える場合は下で編集してください。",
    sajuPreview: (ilju, el) => `プレビュー: ${ilju}日柱 · 日干 ${el} — 保存すると、この内容で四柱の結果まとめが作られます。`,
    save: "保存",
    saving: "保存中…",
    profileSaved: "プロフィールを保存しました。",
    errNick: "ニックネームを1〜20文字で入力してください。",
    errCountry: "国籍を選んでください。",
    errBirth: "生年月日をYYYY-MM-DD形式で正しく入力してください。",
    errTime: "生まれた時刻をHH:MM形式（24時間）で入力するか、「時間不明」にチェックしてください。",
    errNeedBirth: "四柱を公開するには生年月日が必要です。",
    errShort: "もう少し書いてください。（2文字以上）",
    errLong: (max) => `最大${max}文字までです。`,
    errLink: "リンク（URL）は書けません。",
    errContact: "メール・電話番号などの連絡先は書けません。",
    errEmoji: "絵文字は6個までです。",
    errRepeat: "同じ文字の繰り返しが多すぎます。",
    errLimitPost: "今日の質問は3件までです。また明日お願いします。",
    errLimitReply: "今日の返信は10件までです。また明日お願いします。",
    errCooldown: (s) => `続けて書くには早すぎます。${s}秒後に再度お試しください。`,
    errAuth: "Googleログインが必要です。",
    errGeneric: "エラーが発生しました。しばらくしてからお試しください。",
    errPermission: "権限がなく保存できませんでした。しばらくしてからお試しください。",
    posted: "質問を投稿しました。",
    replied: "返信しました。",
    deleted: "削除しました。",
    ctaText: "四柱推命マッチでは、自分の四柱・今日の運勢・無料の相性をその場で確認できます。",
    ctaHome: "四柱推命マッチ ホーム",
    ctaPair: "💘 無料で相性を見る",
    footPair: "無料の相性",
    footOtherLang: "韓国語ページ",
    footPrivacy: "プライバシーポリシー",
    footTerms: "利用規約",
    footNote: "運命の質問は四柱・五行をもとにした参考・交流の場であり、専門的な相談や医療・法律の助言ではありません。質問と返信の内容は投稿者ご自身の意見です。",
    fate: {
      saju: ["今日の問いが、明日の答えになる場所です。", "生まれた八文字にも、響きは人によって変わります。", "同じ日柱でも、季節で光り方が違います。", "運命は、尋ねたぶんだけ少し近づきます。"],
      match: ["引き寄せには理由を、長く続く縁には歩み寄りを。", "合があれば冲もある。歩幅の合う距離を探してみましょう。", "相性は正解ではなく、二人で歩く地図です。", "ご縁は、二人の時間が重なるところから始まります。"],
      travel: ["道は、誰と歩くかで半分が決まります。", "見知らぬ街の初日は、長く記憶に残ります。", "良い旅仲間は、小さな思いやりから生まれます。", "地図にない道も、一緒なら物語になります。"],
      kr: ["初めての人にも、開いた路地が一つはあります。", "韓国の季節は、羽織り一枚で足ります。", "小さな店の店主が、街の情報の宝庫です。", "ソウルの地下鉄の路線番号一つで、半分は慣れます。"],
      jp: ["日本の道は、小さな標識が教えてくれます。", "コンビニ一つが、旅の頼もしい相棒になります。", "祭りの太鼓は、遠くからでも心を引き寄せます。", "路地への好奇心が、その街の扉になります。"]
    },
    tenGod: { "비겁": "比肩・劫財", "식상": "食神・傷官", "재성": "財星", "관성": "官星", "인성": "印星" },
    elements: { "목": "木", "화": "火", "토": "土", "금": "金", "수": "水" },
    elShort: { "목": "木", "화": "火", "토": "土", "금": "金", "수": "水" },
    zodiac: { "子": "ねずみ年", "丑": "うし年", "寅": "とら年", "卯": "うさぎ年", "辰": "たつ年", "巳": "へび年", "午": "うま年", "未": "ひつじ年", "申": "さる年", "酉": "とり年", "戌": "いぬ年", "亥": "いのしし年" },
    elKeyword: { "목": "成長・企画・柔軟さ", "화": "表現力・情熱・活発さ", "토": "安定・信頼・包容力", "금": "決断力・完成度・節制", "수": "知恵・感性・深さ" },
    tgTitle: { "비겁": "主体性の強い人", "식상": "表現力豊かな人", "재성": "現実感覚のある人", "관성": "責任感のある人", "인성": "包容力の深い人" },
    oneLinerSuffix: " の気が強い傾向です。",
    popGrades: { "최상": "最高", "높음": "高め", "보통 이상": "平均以上", "보통": "普通", "은은함": "控えめ" }
  }
};
function tgLabel(tg) { return (I18N[LANG].tenGod || {})[tg] || tg || ""; }
function T(key) { return I18N[LANG][key]; }
function oneLinerText(el, tg) {
  const d = I18N[LANG];
  return `${d.tgTitle[tg] || ""} · ${d.elKeyword[el] || ""}${d.oneLinerSuffix}`;
}

/* ------------------------------------------------------------
 * 3) 먼저 올라온 질문 (정적 데이터 — 익명 닉네임으로 표시)
 * ------------------------------------------------------------ */
const SAMPLES = [
  { id: "sample-saju-ko", category: "saju", lang: "ko", nickname: "겨울손님", country: "kr",
    text: "태어난 시간을 모르면 사주를 어디까지 읽을 수 있나요? 있어도 좋고 없어도 괜찮은지 궁금해요.",
    replies: [{ lang: "ko", nickname: "밤하늘", country: "kr", text: "시간을 모르면 시주를 빼고 년·월·일 삼주로 봐요. 대운의 흐름이 조금 달라질 뿐, 성향과 오행은 충분히 읽혀요." }] },
  { id: "sample-match-ko", category: "match", lang: "ko", nickname: "새벽별", country: "kr",
    text: "궁합 점수가 낮게 나와도 오래가는 커플이 있나요? 점수 말고 뭘 더 봐야 할지 궁금해요.",
    replies: [{ lang: "ko", nickname: "한강바람", country: "kr", text: "점수는 참고용이에요. 서로의 표현 방식과 갈등을 풀어 가는 속도가 더 중요하다고 봐요." }] },
  { id: "sample-travel-ko", category: "travel", lang: "ko", nickname: "주말여행자", country: "kr",
    text: "이번 겨울에 서울에 가려는데 같이 다닐 여행 동반자 있으면 좋겠어요. 사진 찍는 걸 좋아해요.",
    replies: [{ lang: "ko", nickname: "성수산책", country: "kr", text: "주말에 성수동·한강 코스 추천해요. 사진 찍기 좋은 카페도 많아요." }] },
  { id: "sample-travel-ja", category: "travel", lang: "ja", nickname: "旅の途中", country: "jp",
    text: "今冬ソウルに行く予定です。一緒に回る旅仲間がいたら嬉しいです。写真を撮るのが好きです。",
    replies: [{ lang: "ja", nickname: "ソウルっ子", country: "jp", text: "週末なら聖水（ソンス）や漢江の散歩コースがおすすめです。" }] }
];

/* 먼저 올라온 질문 · 답글 작성자 — 닉네임을 눌렀을 때 보여 줄 가벼운 소개.
 * 실제 회원의 생년월일·사주 데이터는 없고, 사주 정보는 비공개로 표시한다. */
const SAMPLE_PROFILES = {
  "겨울손님": { country: "kr", intro: {
    ko: "사주를 막 배우기 시작했어요. 태어난 시간을 몰라도 괜찮은지 궁금해요.",
    ja: "四柱を学び始めたばかり。生まれた時間がわからなくても大丈夫か知りたいです。" } },
  "새벽별": { country: "kr", intro: {
    ko: "궁합 점수를 어떻게 받아들일지 고민이 많아요.",
    ja: "相性の点数をどう受け止めればいいか、よく考えています。" } },
  "주말여행자": { country: "kr", intro: {
    ko: "서울 겨울 여행을 준비 중이에요. 사진 찍는 걸 좋아하고 주말에 같이 다닐 동행을 찾아요.",
    ja: "冬のソウル旅行を計画中。写真が好きで、週末に一緒に歩く旅仲間を探しています。" } },
  "旅の途中": { country: "jp", intro: {
    ko: "겨울 서울 여행을 준비 중이에요. 사진 찍는 걸 좋아하고 같이 돌아다닐 여행 친구를 찾아요.",
    ja: "冬のソウル旅行を計画中。写真を撮るのが好きで、一緒に回る旅仲間を探しています。" } },
  "밤하늘": { country: "kr", intro: {
    ko: "사주를 오래 읽어 온 편이에요. 태어난 시간이 없어도 읽는 법을 알려 드리고 싶어요.",
    ja: "四柱を長く読んできました。生まれた時間がなくても読めることを伝えたいです。" } },
  "한강바람": { country: "kr", intro: {
    ko: "궁합보다 서로 대화하는 방식이 더 중요하다고 생각해요.",
    ja: "相性の点数より、互いの話し方の方が大切だと思っています。" } },
  "성수산책": { country: "kr", intro: {
    ko: "서울 주말 산책 코스와 카페를 자주 다녀요.",
    ja: "ソウルの週末散歩コースやカフェによく行きます。" } },
  "ソウルっ子": { country: "jp", intro: {
    ko: "서울의 주말 나들이 코스를 잘 알아요.",
    ja: "ソウルの週末おでかけコースをよく知っています。" } }
};

/* ------------------------------------------------------------
 * 4) 상태
 * ------------------------------------------------------------ */
let USER = null;
let PROFILE = null;          // qna_profiles/{uid} (내 프로필)
let MY_SUMMARY = null;       // 내 사주 요약(궁합 배지 계산용 — 내 프로필 사주가 있을 때만)
let ONLY_COMPAT = false;     // '나와 잘 맞는 사람만 보기' 토글
let MY_PRIVATE = null;       // qna_private/{uid} (생년월일·출생시각, 본인만)
let SAVED_SAJU = null;       // 기존 사용자 프로필(매칭 등)에 저장된 내 사주 {name,gender,dob,time}
let MY_LIMITS = null;        // qna_limits/{uid}
let POSTS = [];
let FILTER = "all";
let LIST_LOADED = false;
let pendingPair = null;      // 로그인 전 '나와 궁합 보기'를 눌러 둔 프로필
let authBusy = false;

const profileCache = new Map();     // uid -> data|null
const profilePromises = new Map();
const repliesCache = new Map();      // postId -> [{id, ...}]
const expanded = new Set();          // postId
const transCache = new Map();        // key -> translated text
const transOpen = new Set();         // key open
const replyDrafts = new Map();       // postId -> text

const OFFICIAL_PROFILE = { uid: OFFICIAL_UID, nickname: "", country: "", shareSaju: false, isOfficial: true };

/* ------------------------------------------------------------
 * 5) 작은 도우미
 * ------------------------------------------------------------ */
function $(id) { return document.getElementById(id); }
function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}
function catName(key) {
  const c = CAT_MAP[key];
  if (!c) return key;
  return LANG === "ja" ? c.ja : c.ko;
}
function countryName(key) {
  const c = COUNTRY_MAP[key];
  if (!c) return "";
  return LANG === "ja" ? c.ja : c.ko;
}
function flagOf(key) { return (COUNTRY_MAP[key] && COUNTRY_MAP[key].flag) || "🌏"; }
function langChipText(lang) {
  if (lang === "ko") return "🇰🇷 " + T("langNameKo");
  if (lang === "ja") return "🇯🇵 " + T("langNameJa");
  return "🌐 " + T("langNameOther");
}
function kstToday() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
function fmtDate(ts) {
  try {
    const d = ts && typeof ts.toDate === "function" ? ts.toDate() : (ts instanceof Date ? ts : null);
    if (!d) return "";
    const k = new Date(d.getTime() + 9 * 3600 * 1000);
    const y = k.getUTCFullYear();
    const m = String(k.getUTCMonth() + 1).padStart(2, "0");
    const day = String(k.getUTCDate()).padStart(2, "0");
    return `${y}.${m}.${day}`;
  } catch (_) { return ""; }
}
function tsMillis(ts) {
  try {
    if (ts && typeof ts.toMillis === "function") return ts.toMillis();
    if (ts instanceof Date) return ts.getTime();
    return 0;
  } catch (_) { return 0; }
}
function fateLineFor(post) {
  const pool = (I18N[LANG].fate && I18N[LANG].fate[post.category]) || I18N[LANG].fate.saju;
  const seed = String(post.id || post.text || "");
  return pool[hashStr(seed + post.category) % pool.length];
}
function detectTextLang(text) {
  const s = String(text || "");
  if (/[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/.test(s)) return "ko";
  if (/[\u3040-\u30FF]/.test(s)) return "ja";
  if (/[\u4E00-\u9FFF]/.test(s)) return "ja";
  return "other";
}
function isMine(post) { return !!(USER && post && post.uid === USER.uid); }

/* 내 사주 요약 — 프로필 사주 카드 → 게시판 비밀 생년월일(qna_private) → 기존 저장 사주 순 */
function computeMySummary() {
  try {
    if (PROFILE && PROFILE.sajuCard && PROFILE.sajuCard.summary) return PROFILE.sajuCard.summary;
    if (MY_PRIVATE && MY_PRIVATE.birthDate) {
      const unk = !!MY_PRIVATE.timeUnknown || !MY_PRIVATE.birthTime;
      const info = buildSajuSummaryFromInputs(MY_PRIVATE.birthDate, unk ? "12:00" : MY_PRIVATE.birthTime, { timeUnknown: unk });
      if (info) return info.summary;
    }
    if (SAVED_SAJU && SAVED_SAJU.dob && SAVED_SAJU.time) {
      const info = buildSajuSummaryFromInputs(SAVED_SAJU.dob, SAVED_SAJU.time);
      if (info) return info.summary;
    }
  } catch (_) { /* ignore */ }
  return null;
}
function refreshMySummary() { MY_SUMMARY = computeMySummary(); }

/* 글쓴이 공개 사주와 내 사주 궁합(%) — 같은 compat-engine 의 computeCompat 재사용 */
function compatFor(post) {
  if (!MY_SUMMARY || !post) return null;
  if (USER && post.uid === USER.uid) return null;
  const prof = profileOf(post.uid);
  const other = prof && prof.shareSaju && prof.sajuCard && prof.sajuCard.summary;
  if (!other) return null;
  try {
    const c = computeCompat(MY_SUMMARY, other);
    return c && typeof c.overall === "number" ? c.overall : null;
  } catch (_) { return null; }
}

let toastTimer = null;
function showToast(msg, ms = 2400) {
  const el = $("q-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

/* ------------------------------------------------------------
 * 6) 정적 i18n 적용
 * ------------------------------------------------------------ */
function applyStaticI18n() {
  document.documentElement.lang = LANG;
  document.title = T("pageTitle");
  const md = document.querySelector('meta[name="description"]');
  if (md) md.setAttribute("content", T("pageDesc"));

  document.querySelectorAll("[data-i18n]").forEach(el => {
    const k = el.getAttribute("data-i18n");
    const v = I18N[LANG][k];
    if (typeof v === "string") el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach(el => {
    const k = el.getAttribute("data-i18n-ph");
    const v = I18N[LANG][k];
    if (typeof v === "string") el.setAttribute("placeholder", v);
  });
  const brand = $("q-brand");
  if (brand) {
    brand.innerHTML = `${esc(T("brand"))}<span>saju-match.com</span>`;
    brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
    brand.setAttribute("lang", LANG);
  }
  document.querySelectorAll("[data-lang-link]").forEach(a => {
    if (a.getAttribute("data-lang-link") === LANG) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const ctaHome = $("q-cta-home");
  if (ctaHome) ctaHome.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
  const ctaPair = $("q-cta-pair");
  if (ctaPair) ctaPair.textContent = T("ctaPair");
  const footJa = $("q-foot-ja");
  if (footJa) {
    footJa.setAttribute("href", LANG === "ja" ? "/" : "/ja/");
    footJa.setAttribute("hreflang", LANG === "ja" ? "ko" : "ja");
    footJa.setAttribute("lang", LANG === "ja" ? "ko" : "ja");
    footJa.textContent = T("footOtherLang");
  }
  const pr = $("q-foot-privacy"); if (pr) pr.textContent = T("footPrivacy");
  const tr = $("q-foot-terms"); if (tr) tr.textContent = T("footTerms");
  const fp = $("q-foot-pair"); if (fp) fp.textContent = T("footPair");
  const cmp = document.querySelector(".q-composer-head h2");
  if (cmp) cmp.textContent = T("composerTitle");
  const pbtn = $("q-me-profile"); if (pbtn) pbtn.setAttribute("aria-label", T("profileBtn"));
  const sbtn = $("q-post-submit"); if (sbtn && !sbtn.disabled) sbtn.textContent = T("submitPost");
  const ta = $("q-post-text"); if (ta) ta.setAttribute("placeholder", T("composerPh"));
  const sampH = $("q-samples-title"); if (sampH) sampH.textContent = T("samplesTitle");
  const sampN = document.querySelector(".q-samples-note"); if (sampN) sampN.textContent = T("samplesNote");
  const ctaP = document.querySelector(".q-cta > p"); if (ctaP) ctaP.textContent = T("ctaText");
}

/* ------------------------------------------------------------
 * 7) 인증 상태
 * ------------------------------------------------------------ */
function googleLogo() {
  return '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
}

async function onAuth(u) {
  const prevUid = USER && USER.uid;
  USER = u || null;
  if (!USER) {
    PROFILE = null; MY_PRIVATE = null; MY_LIMITS = null; SAVED_SAJU = null; MY_SUMMARY = null;
    renderAccount();
    renderComposer();
    renderList();
    renderSamples();
    return;
  }
  if (prevUid !== USER.uid) {
    PROFILE = null; MY_PRIVATE = null; MY_LIMITS = null; SAVED_SAJU = null;
    const [profSnap, privSnap] = await Promise.all([
      getDoc(doc(db, COL_PROFILES, USER.uid)).catch(() => null),
      getDoc(doc(db, COL_PRIVATE, USER.uid)).catch(() => null)
    ]).catch(() => [null, null]);
    if (!USER || !USER.uid) return;
    if (profSnap && profSnap.exists()) {
      PROFILE = Object.assign({ uid: USER.uid }, profSnap.data());
      profileCache.set(USER.uid, PROFILE);
    }
    if (privSnap && privSnap.exists()) {
      MY_PRIVATE = privSnap.data() || null;
    }
    // 생년월일을 게시판에서 다시 받지 않기 위해, 기존 사용자 프로필(로컬 저장·match_private·match_profiles)의
    // 내 사주(생년월일·출생시각·성별)를 그대로 불러와 둔다.
    if (!MY_PRIVATE || !MY_PRIVATE.birthDate) {
      try {
        const saved = await loadSavedProfile(USER);
        if (saved && saved.dob && saved.time) SAVED_SAJU = saved;
      } catch (_) { SAVED_SAJU = null; }
    }
    refreshMySummary();
  }
  renderAccount();
  renderComposer();
  renderList();
  renderSamples();
  if (pendingPair) {
    const p = pendingPair;
    pendingPair = null;
    startPair(p);
  }
}

function renderAccount() {
  const box = $("q-account");
  if (!box) return;
  if (!USER) {
    box.innerHTML = `
      <div class="q-login-box">
        <strong>${esc(T("loginTitle"))}</strong>
        <p>${esc(T("loginDesc"))}</p>
        <button type="button" class="q-btn-google" id="q-google-btn">${googleLogo()}<span>${esc(T("googleLogin"))}</span></button>
        <p class="q-error" id="q-google-msg" hidden role="alert"></p>
      </div>`;
    const btn = $("q-google-btn");
    if (btn) btn.addEventListener("click", googleLoginClick);
    return;
  }
  const p = PROFILE;
  const nick = p?.nickname || (USER.displayName || "회원");
  const flag = p ? flagOf(p.country) : "🌏";
  box.innerHTML = `
    <div class="q-account-row">
      <span class="q-account-who">
        <button type="button" id="q-account-me" class="q-author q-account-me" aria-label="${esc(nick)} — ${esc(T("profileBtn"))}">
          <span class="q-flag" aria-hidden="true">${flag}</span>
          <span class="q-nick">${esc(nick)}</span>
          <span class="q-chev" aria-hidden="true">▸</span>
        </button>
        <small>${esc(T("loggedInSuffix"))}</small>
      </span>
      <span class="q-account-btns">
        <button type="button" class="q-btn-ghost q-btn-sm" id="q-logout-btn">${esc(T("logout"))}</button>
      </span>
    </div>`;
  const pb = $("q-account-me");
  if (pb) pb.addEventListener("click", () => openProfileModal());
  const lb = $("q-logout-btn");
  if (lb) lb.addEventListener("click", () => { try { signOut(auth); } catch (_) { /* ignore */ } });
}

async function googleLoginClick(e, msgId) {
  if (authBusy) return;
  authBusy = true;
  const btn = e && e.currentTarget ? e.currentTarget : null;
  const msg = $(msgId || "q-google-msg");
  const label = btn ? btn.querySelector("span") : null;
  trackLoginCta("questions_google", location.pathname);
  if (btn) btn.disabled = true;
  if (label) label.textContent = T("googleLoggingIn");
  if (msg) { msg.hidden = true; msg.textContent = ""; }
  try {
    const u = await signInWithGoogle();
    if (!u) return; // 같은 탭 redirect 로 이동 중
  } catch (err) {
    const text = googleErrorMessage(err);
    if (msg) { msg.hidden = false; msg.textContent = text; }
  } finally {
    authBusy = false;
    if (btn && document.body.contains(btn)) btn.disabled = false;
    if (label && document.body.contains(label)) label.textContent = T("googleLogin");
  }
}
function googleErrorMessage(err) {
  const base = googleAuthErrorMessage(err) || "";
  if (LANG === "ko") return base;
  const code = (err && err.code) || "";
  const JA = {
    "auth/inapp-browser-blocked": "アプリ内ブラウザではGoogleログインができません。右上の ⋯ →「外部ブラウザで開く」から開くか、メールの1回限りのログインリンクを受け取ってください。",
    "auth/popup-closed-by-user": "Googleのログイン画面が閉じられたため、キャンセルされました。もう一度お試しください。",
    "auth/cancelled-popup-request": "Googleのログイン画面が閉じられたため、キャンセルされました。もう一度お試しください。",
    "auth/unauthorized-domain": "このアドレスではGoogleログインを使えません。saju-match.com の公式アドレスからお試しください。",
    "auth/network-request-failed": "ネットワーク接続を確認して、もう一度お試しください。",
    "auth/too-many-requests": "しばらくしてからもう一度お試しください。"
  };
  return JA[code] || "Googleログインに失敗しました。しばらくしてからもう一度お試しください。";
}

/* ------------------------------------------------------------
 * 8) 글쓰기 (작성 영역)
 * ------------------------------------------------------------ */
let selectedCat = PREFILL.cat || "saju"; /* URL 미리 채움(?cat=)이 있으면 그 카테고리로 시작 */

function renderComposer() {
  const sec = $("q-composer");
  if (!sec) return;
  if (!USER) { sec.hidden = true; return; }
  sec.hidden = false;
  const form = $("q-composer-form");
  const p = PROFILE;
  // 내 정보 표시
  const flag = $("q-me-flag"); if (flag) flag.textContent = p ? flagOf(p.country) : "🌏";
  const nick = $("q-me-nick"); if (nick) nick.textContent = p?.nickname || (USER.displayName || "회원");
  const pbtn = $("q-me-profile"); if (pbtn) pbtn.setAttribute("aria-label", `${nick ? nick.textContent : ""} — ${T("profileBtn")}`);

  if (!p) {
    // 프로필이 아직 없으면 작성 폼 대신 프로필 설정 안내
    form.innerHTML = `
      <p class="q-note" style="margin-bottom:0.5rem;">${esc(T("profileTitleNew"))}</p>
      <button type="button" class="q-btn-primary q-btn-block" id="q-composer-setup">${esc(T("profileBtn"))}</button>`;
    const sb = $("q-composer-setup");
    if (sb) sb.addEventListener("click", () => openProfileModal());
    return;
  }

  form.innerHTML = `
    <div class="q-cat-select" id="q-cat-select" role="radiogroup" aria-label="${esc(T("catLabel"))}"></div>
    <div class="q-text-wrap">
      <textarea id="q-post-text" class="q-textarea" maxlength="${MAX_POST_LEN}" rows="3" placeholder="${esc(T("composerPh"))}" aria-label="${esc(T("composerTitle"))}"></textarea>
      <div class="q-composer-foot">
        <span id="q-post-counter" class="q-counter">0/${MAX_POST_LEN}</span>
        <span id="q-post-lang" class="q-lang-hint" hidden></span>
      </div>
    </div>
    <p id="q-post-error" class="q-error" role="alert" hidden></p>
    <button type="button" id="q-post-submit" class="q-btn-primary q-btn-block">${esc(T("submitPost"))}</button>`;

  const sel = $("q-cat-select");
  sel.innerHTML = CATS.map(c => `
    <button type="button" class="q-cat-opt" role="radio" data-cat="${c.key}" aria-checked="${c.key === selectedCat}">
      <span aria-hidden="true">${c.emoji}</span><span>${esc(LANG === "ja" ? c.ja : c.ko)}</span>
    </button>`).join("");
  sel.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    selectedCat = b.getAttribute("data-cat");
    sel.querySelectorAll("[data-cat]").forEach(x => x.setAttribute("aria-checked", x === b ? "true" : "false"));
  });
  const ta = $("q-post-text");
  ta.addEventListener("input", () => {
    const t = ta.value;
    const c = $("q-post-counter");
    c.textContent = `${t.length}/${MAX_POST_LEN}`;
    c.classList.toggle("is-near", t.length >= MAX_POST_LEN - 20 && t.length <= MAX_POST_LEN);
    c.classList.toggle("is-over", t.length > MAX_POST_LEN);
    const lh = $("q-post-lang");
    const det = t.trim() ? detectTextLang(t) : "";
    if (det) {
      lh.hidden = false;
      lh.textContent = langChipText(det);
    } else lh.hidden = true;
    const err = $("q-post-error"); if (err) err.hidden = true;
  });
  $("q-post-submit").addEventListener("click", submitPost);
  /* URL 미리 채움(?text=)이 있으면 로그인 후 작성 칸이 처음 보일 때 한 번만 채우고 그 자리로 안내 */
  if (ta && PREFILL.text && !PREFILL.applied) {
    PREFILL.applied = true;
    ta.value = PREFILL.text;
    ta.dispatchEvent(new Event("input"));
    setTimeout(() => { try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { try { sec.scrollIntoView(); } catch (_) { /* ignore */ } } }, 120);
  }
}

/* ------------------------------------------------------------
 * 9) 입력 검증 (링크·연락처·이모지 도배 차단)
 * ------------------------------------------------------------ */
const RE_URL = /(https?:\/\/|www\.|(?:^|[\s(])(?:[a-z0-9-]+\.)+(?:com|net|org|kr|jp|co|io|me|app|xyz|shop|info|biz|link|ly|cc|tv|to)(?:[\s/)]|$))/i;
const RE_EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const RE_PHONE = /(?:\+?\d{1,3}[-\s.]?)?(?:0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}|\d{7,})/;
const RE_EMOJI = /(?:\p{Extended_Pictographic}|[\uD83C-\uDBFF][\uDC00-\uDFFF])/gu;
const RE_REPEAT = /(.)\1{9,}/;

function validateUserText(raw, max) {
  const text = String(raw || "").replace(/[ \t]+$/gm, "").trim();
  if (text.length < 2) return { err: T("errShort") };
  if (text.length > max) return { err: T("errLong")(max) };
  if (RE_URL.test(text)) return { err: T("errLink") };
  if (RE_EMAIL.test(text)) return { err: T("errContact") };
  if (RE_PHONE.test(text)) return { err: T("errContact") };
  const emojis = (text.match(RE_EMOJI) || []).length;
  if (emojis > 6) return { err: T("errEmoji") };
  if (RE_REPEAT.test(text)) return { err: T("errRepeat") };
  if (text.length > 0 && /^\p{Extended_Pictographic}+$/u.test(text) && emojis > 2) return { err: T("errEmoji") };
  return { text };
}

/* ------------------------------------------------------------
 * 10) 한도(qna_limits) · 일일 상한·쿨다운
 * ------------------------------------------------------------ */
function nextLimitsDoc(prev, kind, today) {
  const sameDay = !!(prev && prev.day === today);
  const basePost = sameDay ? (Number(prev.postCount) || 0) : 0;
  const baseReply = sameDay ? (Number(prev.replyCount) || 0) : 0;
  const doc = {
    uid: USER.uid,
    day: today,
    postCount: basePost + (kind === "post" ? 1 : 0),
    replyCount: baseReply + (kind === "reply" ? 1 : 0),
    lastPostAt: kind === "post" ? serverTimestamp() : (prev && sameDay ? (prev.lastPostAt || null) : (prev ? prev.lastPostAt || null : null)),
    lastReplyAt: kind === "reply" ? serverTimestamp() : (prev ? (prev.lastReplyAt || null) : null),
    updatedAt: serverTimestamp()
  };
  // 다른 날이면 반대쪽 마지막 시각은 유지하지 않고 그대로 둔다(쿨다운은 항상 검사)
  return doc;
}
async function readMyLimits() {
  if (!USER) return null;
  try {
    const snap = await getDoc(doc(db, COL_LIMITS, USER.uid));
    MY_LIMITS = snap.exists() ? (snap.data() || null) : null;
  } catch (_) { MY_LIMITS = null; }
  return MY_LIMITS;
}
function checkRate(prev, kind) {
  const today = kstToday();
  const sameDay = !!(prev && prev.day === today);
  if (kind === "post" && sameDay && (Number(prev.postCount) || 0) >= MAX_POST_PER_DAY) return T("errLimitPost");
  if (kind === "reply" && sameDay && (Number(prev.replyCount) || 0) >= MAX_REPLY_PER_DAY) return T("errLimitReply");
  const lastKey = kind === "post" ? "lastPostAt" : "lastReplyAt";
  const lastMs = prev ? tsMillis(prev[lastKey]) : 0;
  if (lastMs > 0) {
    const diff = Date.now() - lastMs;
    if (diff >= 0 && diff < COOLDOWN_MS) {
      return T("errCooldown")(Math.max(1, Math.ceil((COOLDOWN_MS - diff) / 1000)));
    }
  }
  return "";
}
function fireErrMsg(e) {
  const code = (e && e.code) || "";
  if (code === "permission-denied") return T("errPermission");
  if (code === "unauthenticated") return T("errAuth");
  return T("errGeneric");
}

/* ------------------------------------------------------------
 * 11) 질문 목록 불러오기 · 렌더링
 * ------------------------------------------------------------ */
async function loadPosts() {
  const status = $("q-status");
  if (!LIST_LOADED && status) status.textContent = T("loading");
  try {
    const snap = await getDocs(query(collection(db, COL_POSTS), where("status", "==", "visible"), limit(LIST_LIMIT)));
    const rows = [];
    snap.forEach(d => { rows.push(Object.assign({ id: d.id }, d.data())); });
    rows.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
    POSTS = rows;
    LIST_LOADED = true;
    const uids = [...new Set(POSTS.map(p => p.uid).filter(u => u && u !== OFFICIAL_UID))];
    await Promise.all(uids.map(u => getProfile(u)));
    if (status) status.textContent = "";
  } catch (e) {
    console.warn("qna load failed:", e && (e.code || e));
    if (status) status.textContent = T("loadFail");
  }
  renderList();
  renderFilters();
  renderSamples();
}

function visiblePosts() {
  let rows = FILTER === "all" ? POSTS : POSTS.filter(p => p.category === FILTER);
  if (ONLY_COMPAT && MY_SUMMARY) {
    rows = rows.filter(p => { const c = compatFor(p); return c != null && c >= 80; });
  }
  return rows;
}
function visibleSamples() {
  if (FILTER === "all") return SAMPLES;
  return SAMPLES.filter(p => p.category === FILTER);
}

function renderFilters() {
  const nav = $("q-filters");
  if (!nav) return;
  const counts = { all: POSTS.length };
  CATS.forEach(c => { counts[c.key] = POSTS.filter(p => p.category === c.key).length; });
  let html = `<button type="button" class="q-filter-chip" data-filter="all" aria-pressed="${FILTER === "all"}">${esc(T("filterAll"))} <span class="q-count">${counts.all}</span></button>`;
  html += CATS.map(c => `
    <button type="button" class="q-filter-chip" data-filter="${c.key}" aria-pressed="${FILTER === c.key}">
      <span aria-hidden="true">${c.emoji}</span><span>${esc(LANG === "ja" ? c.ja : c.ko)}</span> <span class="q-count">${counts[c.key]}</span>
    </button>`).join("");
  nav.innerHTML = html;
  nav.onclick = (e) => {
    const b = e.target.closest("[data-filter]");
    if (!b) return;
    FILTER = b.getAttribute("data-filter");
    renderFilters();
    renderList();
    renderSamples();
  };
  renderCompatBar();
}

/* '잘 맞는 사람만 보기' 토글 — 내 사주가 있는 로그인 사용자에게만 보인다 */
function renderCompatBar() {
  const bar = $("q-compat-bar");
  if (!bar) return;
  const show = !!(USER && MY_SUMMARY && POSTS.some(p => compatFor(p) != null));
  bar.hidden = !show;
  if (!show) { bar.innerHTML = ""; return; }
  bar.innerHTML = `
    <label class="q-compat-toggle">
      <input type="checkbox" id="q-only-compat" ${ONLY_COMPAT ? "checked" : ""}>
      <span>${esc(T("onlyCompat"))}</span>
      <small>${esc(T("onlyCompatHint"))}</small>
    </label>`;
  const cb = $("q-only-compat");
  if (cb) cb.addEventListener("change", () => {
    ONLY_COMPAT = cb.checked;
    renderList();
    renderSamples();
  });
}

function profileOf(uid) {
  if (!uid) return null;
  if (uid === OFFICIAL_UID) return OFFICIAL_PROFILE;
  return profileCache.get(uid) || null;
}

function authorButtonHtml(uid, fallbackNick, fallbackCountry, isSample) {
  if (isSample || uid === OFFICIAL_UID) {
    const nick = fallbackNick || T("anonName");
    const country = fallbackCountry || "other";
    if (isSample) {
      return `<button type="button" class="q-author" data-open-sample-profile="${esc(nick)}" aria-label="${esc(nick)} — ${esc(T("panelTitle"))}">
      <span class="q-flag" aria-hidden="true">${flagOf(country)}</span><span class="q-nick">${esc(nick)}</span><span class="q-chev" aria-hidden="true">▸</span>
    </button>`;
    }
    return `<span class="q-author is-static"><span class="q-flag" aria-hidden="true">${flagOf(country)}</span><span class="q-nick">${esc(nick)}</span></span>`;
  }
  const prof = profileOf(uid);
  const nick = (prof && prof.nickname) || fallbackNick || "회원";
  const country = (prof && prof.country) || fallbackCountry || "other";
  return `<button type="button" class="q-author" data-open-profile="${esc(uid)}" aria-label="${esc(nick)} — ${esc(T("panelTitle"))}">
      <span class="q-flag" aria-hidden="true">${flagOf(country)}</span><span class="q-nick">${esc(nick)}</span><span class="q-chev" aria-hidden="true">▸</span>
    </button>`;
}

function compatPillHtml(post, isSample) {
  if (isSample) return "";
  const n = compatFor(post);
  if (n == null) return "";
  return `<span class="q-compat-pill${n >= 80 ? " is-high" : ""}" title="${esc(T("compatPill")(n))}">💘 ${esc(T("compatPill")(n))}</span>`;
}

function postCardHtml(post, opts = {}) {
  const isSample = !!opts.sample;
  const pid = post.id;
  const cat = CAT_MAP[post.category] || CAT_MAP.saju;
  const text = post.text || "";
  const trKey = `${pid}`;
  const repliesCount = isSample ? (post.replies || []).length : (Number(post.replyCount) || 0);
  const isOpen = expanded.has(pid);
  const dateStr = isSample ? "" : fmtDate(post.createdAt);
  const prof = profileOf(post.uid);
  const country = (prof && prof.country) || post.country || "other";
  const showTranslate = post.lang !== LANG;
  const actions = [];

  actions.push(`<button type="button" class="q-act-btn q-act-reply" data-replies="${esc(pid)}" aria-expanded="${isOpen}">💬 ${esc(isOpen ? T("replyHide") : T("replyShow")(repliesCount))}</button>`);
  if (showTranslate) {
    const open = transOpen.has(trKey);
    actions.push(`<button type="button" class="q-act-btn" data-translate="${esc(pid)}" aria-expanded="${open}">${open ? esc(T("hideTranslation")) : esc(T("translateBtn"))}</button>`);
  }
  if (!isSample && USER && !isMine(post)) {
    actions.push(`<button type="button" class="q-act-btn" data-report="post:${esc(pid)}">🚩 ${esc(T("report"))}</button>`);
  }
  if (!isSample && isMine(post)) {
    actions.push(`<button type="button" class="q-act-btn is-danger" data-delete-post="${esc(pid)}">🗑 ${esc(T("delete"))}</button>`);
  }

  return `
  <article class="q-post cat-${esc(post.category || "saju")}${isSample ? " is-sample" : ""}" data-post="${esc(pid)}" data-cat="${esc(post.category || "")}">
    <div class="q-post-head">
      ${authorButtonHtml(post.uid, post.nickname, country, isSample)}
      <span class="q-cat-chip"><span aria-hidden="true">${cat.emoji}</span><span>${esc(LANG === "ja" ? cat.ja : cat.ko)}</span></span>
      <span class="q-lang-chip">${esc(langChipText(post.lang || detectTextLang(text)))}</span>
      ${compatPillHtml(post, isSample)}
    </div>
    ${dateStr ? `<div class="q-date">${esc(dateStr)}</div>` : ""}
    <span class="q-fate">${esc(fateLineFor(post))}</span>
    <p class="q-text">${esc(text)}</p>
    <div class="q-translation" data-tr-box="${esc(trKey)}" ${transOpen.has(trKey) ? "" : "hidden"}></div>
    <div class="q-actions">${actions.join("")}</div>
    <section class="q-replies" data-replies-box="${esc(pid)}" ${isOpen ? "" : "hidden"} aria-label="답글"></section>
  </article>`;
}

function renderList() {
  const list = $("q-list");
  if (!list) return;
  const rows = visiblePosts();
  if (!rows.length) {
    const msg = (ONLY_COMPAT && MY_SUMMARY && POSTS.length) ? T("compatEmpty") : T("emptySpan");
    const head = (ONLY_COMPAT && MY_SUMMARY && POSTS.length) ? T("emptyStrong") : T("emptyStrong");
    list.innerHTML = `<div class="q-empty"><strong>${esc(head)}</strong><span>${esc(msg)}</span></div>`;
  } else {
    list.innerHTML = rows.map(p => postCardHtml(p)).join("");
  }
  // 열려 있던 답글 영역 복원
  expanded.forEach(pid => {
    if (!document.querySelector(`[data-post="${cssEsc(pid)}"]`)) return;
    const box = document.querySelector(`[data-replies-box="${cssEsc(pid)}"]`);
    if (box && repliesCache.has(pid)) renderReplies(pid);
  });
  // 열려 있던 번역 영역 복원
  transOpen.forEach(key => {
    const box = document.querySelector(`[data-tr-box="${cssEsc(key)}"]`);
    if (box && transCache.has(key)) paintTranslation(key);
  });
  renderCompatBar();
}

function renderSamples() {
  const wrap = $("q-samples-wrap");
  const box = $("q-samples");
  if (!wrap || !box) return;
  const rows = visibleSamples();
  if (!rows.length) { wrap.hidden = true; box.innerHTML = ""; return; }
  wrap.hidden = false;
  box.innerHTML = rows.map(p => postCardHtml(p, { sample: true })).join("");
  rows.forEach(p => { if (expanded.has(p.id)) renderReplies(p.id); });
}

function cssEsc(s) {
  try { return (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, "\\$&"); }
  catch (_) { return String(s); }
}

/* ------------------------------------------------------------
 * 12) 답글
 * ------------------------------------------------------------ */
async function getProfile(uid, opts = {}) {
  if (!uid) return null;
  if (uid === OFFICIAL_UID) return OFFICIAL_PROFILE;
  if (!opts.force && profileCache.has(uid)) return profileCache.get(uid);
  if (!opts.force && profilePromises.has(uid)) return profilePromises.get(uid);
  const p = getDoc(doc(db, COL_PROFILES, uid))
    .then(s => (s.exists() ? Object.assign({ uid }, s.data()) : null))
    .catch(() => null);
  profilePromises.set(uid, p);
  const data = await p;
  profileCache.set(uid, data);
  profilePromises.delete(uid);
  return data;
}

async function loadReplies(pid) {
  if (repliesCache.has(pid)) return repliesCache.get(pid);
  const snap = await getDocs(query(collection(db, COL_POSTS, pid, "replies"), where("status", "==", "visible"), limit(100)));
  const rows = [];
  snap.forEach(d => rows.push(Object.assign({ id: d.id }, d.data())));
  rows.sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
  const uids = [...new Set(rows.map(r => r.uid).filter(u => u && u !== OFFICIAL_UID))];
  await Promise.all(uids.map(u => getProfile(u)));
  repliesCache.set(pid, rows);
  return rows;
}

function replyItemHtml(pid, r, isSample) {
  const prof = profileOf(r.uid);
  const country = (prof && prof.country) || r.country || "other";
  const trKey = `${pid}:${r.id}`;
  const showTranslate = r.lang !== LANG;
  const acts = [];
  if (showTranslate) acts.push(`<button type="button" class="q-act-btn" data-translate="${esc(trKey)}" aria-expanded="${transOpen.has(trKey)}">${transOpen.has(trKey) ? esc(T("hideTranslation")) : esc(T("translateBtn"))}</button>`);
  if (!isSample && USER && r.uid !== USER.uid) acts.push(`<button type="button" class="q-act-btn" data-report="reply:${esc(pid)}:${esc(r.id)}">🚩 ${esc(T("report"))}</button>`);
  if (!isSample && USER && r.uid === USER.uid) acts.push(`<button type="button" class="q-act-btn is-danger" data-delete-reply="${esc(pid)}:${esc(r.id)}">🗑 ${esc(T("delete"))}</button>`);
  return `
    <div class="q-reply" data-reply="${esc(r.id)}">
      <div class="q-reply-head">
        ${authorButtonHtml(r.uid, r.nickname, country, !!isSample)}
        <span class="q-lang-chip">${esc(langChipText(r.lang || detectTextLang(r.text || "")))}</span>
        ${isSample ? "" : `<span class="q-date">${esc(fmtDate(r.createdAt))}</span>`}
      </div>
      <p class="q-reply-text">${esc(r.text || "")}</p>
      <div class="q-translation" data-tr-box="${esc(trKey)}" ${transOpen.has(trKey) ? "" : "hidden"}></div>
      ${acts.length ? `<div class="q-reply-meta">${acts.join("")}</div>` : ""}
    </div>`;
}

function replyComposerHtml(pid) {
  if (!USER) return `<p class="q-replies-empty">${esc(T("replyNeedLogin"))}</p>`;
  if (!PROFILE) return `<p class="q-replies-empty">${esc(T("replyNeedProfile"))}</p><button type="button" class="q-btn-primary q-btn-sm" data-open-profile-modal="1">${esc(T("profileBtn"))}</button>`;
  const draft = replyDrafts.get(pid) || "";
  return `
    <div class="q-reply-composer">
      <textarea class="q-textarea" data-reply-input="${esc(pid)}" maxlength="${MAX_REPLY_LEN}" rows="2" placeholder="${esc(T("replyPh"))}" aria-label="${esc(T("replyPh"))}">${esc(draft)}</textarea>
      <div class="q-composer-foot">
        <span class="q-counter" data-reply-counter="${esc(pid)}">${draft.length}/${MAX_REPLY_LEN}</span>
        <button type="button" class="q-btn-primary q-btn-sm" data-reply-submit="${esc(pid)}">${esc(T("replySubmit"))}</button>
      </div>
      <p class="q-error" data-reply-error="${esc(pid)}" role="alert" hidden></p>
    </div>`;
}

function renderReplies(pid) {
  const box = document.querySelector(`[data-replies-box="${cssEsc(pid)}"]`);
  if (!box) return;
  const sample = SAMPLES.find(s => s.id === pid);
  if (sample) {
    const items = (sample.replies || []).map((r, i) => replyItemHtml(pid, { id: `${pid}-r${i}`, uid: OFFICIAL_UID, nickname: r.nickname, country: r.country, text: r.text, lang: r.lang, createdAt: null }, true)).join("");
    box.innerHTML = items || `<p class="q-replies-empty">${esc(T("replyNone"))}</p>`;
    return;
  }
  const rows = repliesCache.get(pid);
  if (!rows) {
    box.innerHTML = `<p class="q-replies-loading">${esc(T("loading"))}</p>`;
    loadReplies(pid).then(() => {
      if (expanded.has(pid)) renderReplies(pid);
    }).catch(() => {
      box.innerHTML = `<p class="q-replies-empty">${esc(T("loadFail"))}</p>`;
    });
    return;
  }
  const items = rows.map(r => replyItemHtml(pid, r, false)).join("");
  box.innerHTML = (items || `<p class="q-replies-empty">${esc(T("replyNone"))}</p>`) + replyComposerHtml(pid);
  // 열려 있던 번역 복원
  transOpen.forEach(key => {
    if (key.startsWith(pid + ":") && transCache.has(key)) paintTranslation(key);
  });
  const ta = box.querySelector(`[data-reply-input]`);
  if (ta) {
    ta.addEventListener("input", () => {
      const v = ta.value;
      replyDrafts.set(pid, v);
      const c = box.querySelector(`[data-reply-counter="${cssEsc(pid)}"]`);
      if (c) c.textContent = `${v.length}/${MAX_REPLY_LEN}`;
      const err = box.querySelector(`[data-reply-error="${cssEsc(pid)}"]`);
      if (err) err.hidden = true;
    });
  }
}

async function toggleReplies(pid) {
  if (expanded.has(pid)) {
    expanded.delete(pid);
  } else {
    expanded.add(pid);
  }
  const isOpen = expanded.has(pid);
  document.querySelectorAll(`[data-replies="${cssEsc(pid)}"]`).forEach(btn => {
    btn.setAttribute("aria-expanded", String(isOpen));
    const post = POSTS.find(p => p.id === pid);
    const sample = SAMPLES.find(s => s.id === pid);
    const n = sample ? (sample.replies || []).length : (Number(post?.replyCount) || 0);
    btn.innerHTML = `💬 ${esc(isOpen ? T("replyHide") : T("replyShow")(n))}`;
  });
  const box = document.querySelector(`[data-replies-box="${cssEsc(pid)}"]`);
  if (box) box.hidden = !isOpen;
  if (isOpen) renderReplies(pid);
}

/* ------------------------------------------------------------
 * 13) 글·답글 쓰기 · 삭제 · 신고
 * ------------------------------------------------------------ */
async function submitPost() {
  const ta = $("q-post-text");
  const errEl = $("q-post-error");
  const btn = $("q-post-submit");
  if (!ta || !USER) return;
  errEl.hidden = true;
  if (!PROFILE) { openProfileModal(); return; }
  const v = validateUserText(ta.value, MAX_POST_LEN);
  if (v.err) { errEl.textContent = v.err; errEl.hidden = false; return; }

  const prev = await readMyLimits();
  const rateErr = checkRate(prev, "post");
  if (rateErr) { errEl.textContent = rateErr; errEl.hidden = false; return; }

  if (btn) { btn.disabled = true; btn.textContent = T("submitting"); }
  try {
    const today = kstToday();
    const batch = writeBatch(db);
    const ref = doc(collection(db, COL_POSTS));
    batch.set(ref, {
      uid: USER.uid,
      nickname: PROFILE.nickname,
      country: PROFILE.country,
      category: selectedCat,
      text: v.text,
      lang: detectTextLang(v.text),
      status: "visible",
      reportCount: 0,
      replyCount: 0,
      isSample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, COL_LIMITS, USER.uid), nextLimitsDoc(prev, "post", today));
    await batch.commit();
    ta.value = "";
    const c = $("q-post-counter"); if (c) c.textContent = `0/${MAX_POST_LEN}`;
    MY_LIMITS = null;
    showToast(T("posted"));
    await loadPosts();
  } catch (e) {
    console.warn("qna post failed:", e && (e.code || e));
    errEl.textContent = fireErrMsg(e);
    errEl.hidden = false;
  } finally {
    if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = T("submitPost"); }
  }
}

async function submitReply(pid) {
  if (!USER) return;
  const box = document.querySelector(`[data-replies-box="${cssEsc(pid)}"]`);
  if (!box) return;
  const ta = box.querySelector(`[data-reply-input]`);
  const errEl = box.querySelector(`[data-reply-error="${cssEsc(pid)}"]`);
  const btn = box.querySelector(`[data-reply-submit="${cssEsc(pid)}"]`);
  if (!ta) return;
  if (errEl) errEl.hidden = true;
  if (!PROFILE) { openProfileModal(); return; }
  const v = validateUserText(ta.value, MAX_REPLY_LEN);
  if (v.err) { if (errEl) { errEl.textContent = v.err; errEl.hidden = false; } return; }

  const prev = await readMyLimits();
  const rateErr = checkRate(prev, "reply");
  if (rateErr) { if (errEl) { errEl.textContent = rateErr; errEl.hidden = false; } return; }

  if (btn) { btn.disabled = true; btn.textContent = T("submitting"); }
  try {
    const today = kstToday();
    const batch = writeBatch(db);
    const replyRef = doc(collection(db, COL_POSTS, pid, "replies"));
    batch.set(replyRef, {
      uid: USER.uid,
      nickname: PROFILE.nickname,
      country: PROFILE.country,
      text: v.text,
      lang: detectTextLang(v.text),
      status: "visible",
      reportCount: 0,
      postId: pid,
      createdAt: serverTimestamp()
    });
    batch.update(doc(db, COL_POSTS, pid), { replyCount: incrementAmount(1), updatedAt: serverTimestamp() });
    batch.set(doc(db, COL_LIMITS, USER.uid), nextLimitsDoc(prev, "reply", today));
    await batch.commit();
    replyDrafts.delete(pid);
    MY_LIMITS = null;
    const post = POSTS.find(p => p.id === pid);
    if (post) post.replyCount = (Number(post.replyCount) || 0) + 1;
    repliesCache.delete(pid);
    showToast(T("replied"));
    const b = document.querySelector(`[data-replies="${cssEsc(pid)}"]`);
    if (b) {
      const n = post ? post.replyCount : 0;
      b.setAttribute("aria-expanded", "true");
      b.innerHTML = `💬 ${esc(T("replyHide"))}`;
    }
    const rb = document.querySelector(`[data-replies-box="${cssEsc(pid)}"]`);
    if (rb) { rb.hidden = false; expanded.add(pid); renderReplies(pid); }
  } catch (e) {
    console.warn("qna reply failed:", e && (e.code || e));
    if (errEl) { errEl.textContent = fireErrMsg(e); errEl.hidden = false; }
  } finally {
    const b2 = document.querySelector(`[data-reply-submit="${cssEsc(pid)}"]`);
    if (b2) { b2.disabled = false; b2.textContent = T("replySubmit"); }
  }
}

function incrementAmount(n) { return increment(n); }

async function deletePost(pid) {
  const post = POSTS.find(p => p.id === pid);
  if (!post || !isMine(post)) return;
  if (!window.confirm(T("deleteConfirm"))) return;
  try {
    // 내 글에 달린 공개 답글도 함께 정리(부모 글 작성자도 답글 삭제 가능하도록 규칙 허용)
    let replyDocs = [];
    try {
      const snap = await getDocs(query(collection(db, COL_POSTS, pid, "replies"), where("status", "==", "visible"), limit(400)));
      snap.forEach(d => replyDocs.push(d.ref));
    } catch (_) { replyDocs = []; }
    const batch = writeBatch(db);
    replyDocs.forEach(r => batch.delete(r));
    batch.delete(doc(db, COL_POSTS, pid));
    try {
      await batch.commit();
    } catch (e) {
      // 답글 삭제에 실패하면 본문 글만이라도 삭제
      console.warn("qna post delete batch fallback:", e && (e.code || e));
      await deleteDoc(doc(db, COL_POSTS, pid));
    }
    POSTS = POSTS.filter(p => p.id !== pid);
    expanded.delete(pid);
    repliesCache.delete(pid);
    showToast(T("deleted"));
    renderList();
    renderFilters();
  } catch (e) {
    console.warn("qna delete failed:", e && (e.code || e));
    showToast(fireErrMsg(e), 3000);
  }
}

async function deleteReply(pid, rid) {
  if (!USER) return;
  if (!window.confirm(T("replyDeleteConfirm"))) return;
  try {
    await deleteDoc(doc(db, COL_POSTS, pid, "replies", rid));
    repliesCache.delete(pid);
    const post = POSTS.find(p => p.id === pid);
    if (post) post.replyCount = Math.max(0, (Number(post.replyCount) || 0) - 1);
    renderReplies(pid);
    const b = document.querySelector(`[data-replies="${cssEsc(pid)}"]`);
    if (b) {
      const n = post ? post.replyCount : 0;
      b.innerHTML = `💬 ${esc(T("replyHide"))}`;
      b.setAttribute("aria-expanded", "true");
    }
    showToast(T("deleted"));
  } catch (e) {
    console.warn("qna reply delete failed:", e && (e.code || e));
    showToast(fireErrMsg(e), 3000);
  }
}

/* ------------------------------------------------------------
 * 14) 신고
 * ------------------------------------------------------------ */
function openReportModal(type, pid, rid) {
  if (!USER) return;
  if (!PROFILE) { openProfileModal(); return; }
  const key = type === "post" ? `${pid}_${USER.uid}` : `${pid}_r_${rid}_${USER.uid}`;
  openModal(`
    <div class="q-modal-head">
      <h2 class="q-modal-title" id="q-modal-title">${esc(T("reportTitle"))}</h2>
      <button type="button" class="q-modal-close" data-q-close aria-label="${esc(T("close"))}">✕</button>
    </div>
    <p class="q-note">${esc(T("reportDesc"))}</p>
    <div class="q-report-reasons" role="radiogroup" aria-label="${esc(T("reportTitle"))}">
      <label class="q-report-reason"><input type="radio" name="q-rep-reason" value="spam" checked><span>${esc(T("reportSpam"))}</span></label>
      <label class="q-report-reason"><input type="radio" name="q-rep-reason" value="abuse"><span>${esc(T("reportAbuse"))}</span></label>
      <label class="q-report-reason"><input type="radio" name="q-rep-reason" value="other"><span>${esc(T("reportOther"))}</span></label>
    </div>
    <p class="q-error" id="q-report-error" hidden role="alert"></p>
    <div class="q-modal-actions">
      <button type="button" class="q-btn-ghost" data-q-close>${esc(T("cancel"))}</button>
      <button type="button" class="q-btn-primary" id="q-report-submit">${esc(T("reportSubmit"))}</button>
    </div>
  `);
  const btn = $("q-report-submit");
  if (btn) btn.addEventListener("click", () => submitReport(type, pid, rid, key));
}

async function submitReport(type, pid, rid, reportId) {
  const errEl = $("q-report-error");
  const btn = $("q-report-submit");
  if (errEl) errEl.hidden = true;
  const reason = (document.querySelector('input[name="q-rep-reason"]:checked') || {}).value || "other";
  if (btn) btn.disabled = true;
  try {
    const batch = writeBatch(db);
    if (type === "post") {
      const post = POSTS.find(p => p.id === pid);
      if (!post) throw new Error("post missing");
      const newCount = (Number(post.reportCount) || 0) + 1;
      batch.set(doc(db, COL_REPORTS, reportId), {
        type: "post", postId: pid, replyId: null, reporter: USER.uid, reason, status: "open", createdAt: serverTimestamp()
      });
      const patch = { reportCount: newCount };
      if (newCount >= HIDE_THRESHOLD_POST) patch.status = "hidden";
      batch.update(doc(db, COL_POSTS, pid), patch);
    } else {
      const rows = repliesCache.get(pid) || [];
      const rep = rows.find(r => r.id === rid);
      const newCount = (Number(rep?.reportCount) || 0) + 1;
      batch.set(doc(db, COL_REPORTS, reportId), {
        type: "reply", postId: pid, replyId: rid, reporter: USER.uid, reason, status: "open", createdAt: serverTimestamp()
      });
      const patch = { reportCount: newCount };
      if (newCount >= HIDE_THRESHOLD_REPLY) patch.status = "hidden";
      batch.update(doc(db, COL_POSTS, pid, "replies", rid), patch);
    }
    await batch.commit();
    closeModal();
    showToast(T("reportDone"));
    if (type === "post") {
      const post = POSTS.find(p => p.id === pid);
      if (post) {
        post.reportCount = (Number(post.reportCount) || 0) + 1;
        if (post.reportCount >= HIDE_THRESHOLD_POST) {
          POSTS = POSTS.filter(p => p.id !== pid);
          renderList(); renderFilters();
        }
      }
    } else {
      repliesCache.delete(pid);
      if (expanded.has(pid)) renderReplies(pid);
    }
  } catch (e) {
    const code = (e && e.code) || "";
    const msg = code === "already-exists" ? T("reportAlready") : fireErrMsg(e);
    if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
  } finally {
    if (btn && document.body.contains(btn)) btn.disabled = false;
  }
}

/* ------------------------------------------------------------
 * 15) 번역 (내 언어로 번역해서 보기)
 * ------------------------------------------------------------ */
function trSourceLang(key) {
  if (key.includes(":")) {
    const [pid, rid] = key.split(":");
    const sample = SAMPLES.find(s => s.id === pid);
    if (sample) return sample.lang;
    const post = POSTS.find(p => p.id === pid);
    const r = (repliesCache.get(pid) || []).find(x => x.id === rid);
    return (r && r.lang) || (post && post.lang) || "auto";
  }
  const sample = SAMPLES.find(s => s.id === key);
  if (sample) return sample.lang;
  const post = POSTS.find(p => p.id === key);
  return (post && post.lang) || "auto";
}
function trText(key) {
  if (key.includes(":")) {
    const [pid, rid] = key.split(":");
    const sample = SAMPLES.find(s => s.id === pid);
    if (sample) {
      const idx = Number(String(rid).replace(/\D+/g, ""));
      const r = (sample.replies || [])[idx];
      return r ? r.text : "";
    }
    const r = (repliesCache.get(pid) || []).find(x => x.id === rid);
    return r ? r.text : "";
  }
  const sample = SAMPLES.find(s => s.id === key);
  if (sample) return sample.text;
  const post = POSTS.find(p => p.id === key);
  return post ? post.text : "";
}

async function translateText(text, srcLang, target) {
  const cacheKey = `${target}|${text}`;
  if (transCache.has(cacheKey)) return transCache.get(cacheKey);
  // 1) Google 번역 무료 엔드포인트 (dict-chrome-ex: 키 불필요, CORS 허용)
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
    const r = await fetch(url);
    if (r.ok) {
      const j = await r.json();
      const out = Array.isArray(j) && Array.isArray(j[0])
        ? j[0].map(seg => (seg && seg[0]) || "").join("").trim()
        : "";
      if (out && out !== text) {
        transCache.set(cacheKey, out);
        return out;
      }
    }
  } catch (_) { /* 다음 경로 */ }
  // 2) MyMemory (무료, 키 불필요)
  try {
    const sl = (srcLang && srcLang !== "auto" && srcLang !== "other") ? srcLang : (detectTextLang(text) === "other" ? "en" : detectTextLang(text));
    const tl = target === "ja" ? "ja" : "ko";
    if (sl !== tl) {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`;
      const r = await fetch(url);
      if (r.ok) {
        const j = await r.json();
        const out = j && j.responseData && j.responseData.translatedText ? String(j.responseData.translatedText).trim() : "";
        if (out && j.quotaFinished === false && out !== text) {
          transCache.set(cacheKey, out);
          return out;
        }
      }
    }
  } catch (_) { /* 다음 경로 */ }
  return null;
}

function paintTranslation(key) {
  const box = document.querySelector(`[data-tr-box="${cssEsc(key)}"]`);
  if (!box) return;
  if (!transOpen.has(key)) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  const cacheKey = `${LANG}|${trText(key)}`;
  const out = transCache.get(cacheKey);
  if (!out) { box.innerHTML = `<span class="q-tr-label">🌐 ${esc(T("translatedLabel"))} · ${esc(T("translating"))}</span>`; return; }
  box.innerHTML = `
    <span class="q-tr-label">🌐 ${esc(T("translatedLabel"))} · ${esc(LANG === "ja" ? T("langNameJa") : T("langNameKo"))}</span>
    <p>${esc(out)}</p>
    <p class="q-tr-note">${esc(T("translateNote"))}</p>`;
}

async function toggleTranslate(key) {
  if (transOpen.has(key)) {
    transOpen.delete(key);
  } else {
    transOpen.add(key);
  }
  const open = transOpen.has(key);
  document.querySelectorAll(`[data-translate="${cssEsc(key)}"]`).forEach(btn => {
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? T("hideTranslation") : T("translateBtn");
  });
  const box = document.querySelector(`[data-tr-box="${cssEsc(key)}"]`);
  if (!open) { if (box) { box.hidden = true; box.innerHTML = ""; } return; }
  if (box) { box.hidden = false; box.innerHTML = `<span class="q-tr-label">🌐 ${esc(T("translatedLabel"))} · ${esc(T("translating"))}</span>`; }
  const text = trText(key);
  if (!text) return;
  const cacheKey = `${LANG}|${text}`;
  let out = transCache.get(cacheKey);
  if (!out) out = await translateText(text, trSourceLang(key), LANG);
  if (!transOpen.has(key)) return; // 그사이 닫힘
  if (out) {
    transCache.set(cacheKey, out);
    paintTranslation(key);
  } else {
    // 3) 최후: Google 번역 페이지로 새 탭에서 열기
    showToast(T("translateFail"), 3200);
    const url = `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(LANG)}&text=${encodeURIComponent(text)}&op=translate`;
    try { window.open(url, "_blank", "noopener"); } catch (_) { /* ignore */ }
    transOpen.delete(key);
    if (box) { box.hidden = true; box.innerHTML = ""; }
    document.querySelectorAll(`[data-translate="${cssEsc(key)}"]`).forEach(btn => {
      btn.setAttribute("aria-expanded", "false");
      btn.textContent = T("translateBtn");
    });
  }
}

/* ------------------------------------------------------------
 * 16) 모달
 * ------------------------------------------------------------ */
function openModal(innerHtml) {
  const root = $("q-modal-root");
  if (!root) return;
  root.innerHTML = `<div class="q-modal-backdrop" data-q-close></div><div class="q-modal" role="dialog" aria-modal="true" aria-labelledby="q-modal-title">${innerHtml}</div>`;
  root.querySelectorAll("[data-q-close]").forEach(x => x.addEventListener("click", closeModal));
  document.body.style.overflow = "hidden";
  const closeBtn = root.querySelector(".q-modal-close");
  if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}
function closeModal() {
  const root = $("q-modal-root");
  if (!root) return;
  root.innerHTML = "";
  document.body.style.overflow = "";
  pendingPair = null;
}

/* ------------------------------------------------------------
 * 17) 프로필 패널 (작성자 닉네임 클릭)
 * ------------------------------------------------------------ */
const BRANCH_MAP_FOR_ZODIAC = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

function sajuCardHtml(card) {
  if (!card || !card.summary || !card.palja) return "";
  const s = card.summary;
  const palja = card.palja;
  const charmPalja = card.charmPalja || palja;
  const counts = s.elementCounts || {};
  const maxCount = Math.max(1, ...["목", "화", "토", "금", "수"].map(e => Number(counts[e]) || 0));
  const elClass = { "목": "el-wood", "화": "el-fire", "토": "el-earth", "금": "el-metal", "수": "el-water" };
  const elColor = { "목": "var(--wood)", "화": "var(--fire)", "토": "var(--earth)", "금": "var(--metal)", "수": "var(--water)" };
  const bars = ["목", "화", "토", "금", "수"].map(e => {
    const n = Number(counts[e]) || 0;
    const w = Math.round((n / maxCount) * 100);
    return `<div class="q-el-row">
      <span class="q-el-name ${elClass[e]}">${esc(I18N[LANG].elShort[e])}</span>
      <span class="q-el-bg"><span class="q-el-fill${e === "금" ? " is-metal" : ""}" style="width:${w}%; background:${elColor[e]};"></span></span>
      <span class="q-el-num">${n}</span>
    </div>`;
  }).join("");

  const dS = palja.dS || s.dS || "";
  const dB = palja.dB || s.dB || "";
  const ilju = `${dS}${dB}`;
  const pillars = [
    { label: T("pillarYear"), v: `${palja.yS || ""}${palja.yB || ""}` },
    { label: T("pillarMonth"), v: `${palja.mS || ""}${palja.mB || ""}` },
    { label: T("pillarDay"), v: `${palja.dS || ""}${palja.dB || ""}` },
    { label: card.timeUnknown ? T("pillarTime") : T("pillarTime"), v: card.timeUnknown ? "" : `${palja.hS || ""}${palja.hB || ""}` }
  ].map(p => p.v
    ? `<div class="q-pillar"><small>${esc(p.label)}</small><b>${esc(p.v)}</b></div>`
    : `<div class="q-pillar is-unknown"><small>${esc(p.label)}</small><b>${esc(T("timeUnknownShort"))}</b></div>`
  ).join("");

  let noble = null;
  try {
    noble = (palja.hS && palja.hB) ? evaluateNobleSaju(palja) : null;
    if (!noble) noble = evaluateNobleFromSummary(s);
  } catch (_) { noble = null; }
  let charm = null;
  try { charm = calcAppearancePopularity(s, { palja: charmPalja }); } catch (_) { charm = null; }

  const dayEl = s.dayElement || s.primaryElement || "";
  const tg = s.dominantTenGod || "";
  const zodiacKey = (palja.yB || "");
  const zodiacText = (I18N[LANG].zodiac || {})[zodiacKey] || "";
  const facts = [];
  facts.push({ k: T("dayMaster"), v: `${dS} · ${I18N[LANG].elements[dayEl] || dayEl}` });
  facts.push({ k: T("strongTenGod"), v: tgLabel(tg) });
  facts.push({ k: T("lackingElement"), v: I18N[LANG].elements[s.lackingElement] || s.lackingElement || "-" });
  if (zodiacText) facts.push({ k: T("zodiacLabel"), v: zodiacText });
  if (noble && noble.grade) facts.push({ k: T("nobleLabel"), v: `${noble.grade} · ${noble.score ?? ""}${LANG === "ko" ? "점" : "点"}` });
  if (charm) {
    facts.push({ k: T("lookLabel"), v: `${charm.lookGrade} (${charm.look})` });
    const popText = LANG === "ja" ? ((I18N.ja.popGrades || {})[charm.popGrade] || charm.popGrade) : charm.popGrade;
    facts.push({ k: T("popLabel"), v: `${popText} (${charm.pop})` });
    if (LANG === "ko" && charm.typeLabel) facts.push({ k: T("charmTypeLabel"), v: charm.typeLabel });
  }
  const factsHtml = facts.map(f => `<div class="q-fact"><small>${esc(f.k)}</small><b>${esc(f.v)}</b></div>`).join("");
  const oneLiner = oneLinerText(dayEl, tg);

  return `
    <div class="q-saju-card">
      <div class="q-saju-top">
        <span class="q-saju-ilju">${esc(ilju)}<small>${esc(T("ilju"))}</small></span>
        <span class="q-saju-tags">
          <span class="q-saju-tag">${esc(I18N[LANG].elements[dayEl] || dayEl)}</span>
          ${zodiacText ? `<span class="q-saju-tag">${esc(zodiacText)}</span>` : ""}
          ${card.timeUnknown ? `<span class="q-saju-tag">${esc(T("timeUnknownShort"))}</span>` : ""}
        </span>
      </div>
      <div class="q-palja-grid" aria-label="${esc(T("palja"))}">${pillars}</div>
      <div class="q-el-bars" aria-label="${esc(T("elementDist"))}">${bars}</div>
      <div class="q-saju-facts">${factsHtml}</div>
      <p class="q-saju-oneliner"><b>${esc(T("oneLinerLabel"))}</b> · ${esc(oneLiner)}</p>
    </div>`;
}

async function openProfilePanel(uid) {
  openModal(`
    <div class="q-modal-head">
      <h2 class="q-modal-title" id="q-modal-title">${esc(T("panelTitle"))}</h2>
      <button type="button" class="q-modal-close" data-q-close aria-label="${esc(T("close"))}">✕</button>
    </div>
    <p class="q-note" id="q-panel-body">${esc(T("panelLoading"))}</p>
  `);
  const prof = await getProfile(uid, { force: true });
  const body = $("q-panel-body");
  if (!body || !$("q-modal-root").querySelector(".q-modal")) return; // 이미 닫힘
  if (!prof) { body.textContent = T("panelNotFound"); return; }

  const country = prof.country || "other";
  const shareOk = !!(prof.shareSaju && prof.sajuCard && prof.sajuCard.summary && prof.sajuCard.palja);
  const html = `
    <div class="q-panel-who">
      <span class="q-panel-flag" aria-hidden="true">${flagOf(country)}</span>
      <span>
        <span class="q-panel-name">${esc(prof.nickname || "회원")}</span>
        <span class="q-panel-country">${esc(countryName(country))}</span>
      </span>
      <span class="q-panel-badge ${shareOk ? "is-open" : "is-closed"}">${esc(shareOk ? T("panelOpen") : T("panelClosed"))}</span>
    </div>
    ${shareOk ? `
      ${sajuCardHtml(prof.sajuCard)}
      <p class="q-privacy-note">🔒 ${esc(T("privacyNote"))}</p>
      <div class="q-panel-actions">
        <button type="button" class="q-btn-primary q-btn-block" id="q-pair-btn">${esc(T("measureCompat"))}</button>
        <p class="q-note">${esc(T("measureCompatDesc"))}</p>
        <div id="q-pair-login-zone"></div>
        <a class="q-btn-outline q-btn-block" id="q-manseryeok-link" href="/manseryeok/?u=${encodeURIComponent(prof.uid)}">${esc(T("manseryeokBtn"))}</a>
        <p class="q-note">${esc(T("manseryeokDesc"))}</p>
      </div>
    ` : `<div class="q-panel-private">${esc(T("panelPrivate"))}</div>`}
  `;
  body.outerHTML = html; // p → div 영역 교체
  const pairBtn = $("q-pair-btn");
  // 「만세력 보기」 — /manseryeok/?u=<uid> 규약. 만세력 페이지가 생기면 그 uid로 qna_profiles/{uid}의
  // 공개 sajuCard(팔자·오행 — 생년월일 아님)를 그대로 읽어 쓸 수 있다. 같은 탭에서 바로 쓸 수 있게 sessionStorage에도 넘긴다.
  const manLink = $("q-manseryeok-link");
  if (manLink) {
    manLink.addEventListener("click", () => {
      try {
        sessionStorage.setItem("sajuManseryeokTarget", JSON.stringify({
          uid: prof.uid, nickname: prof.nickname || "", country: prof.country || "", sajuCard: prof.sajuCard || null, ts: Date.now()
        }));
      } catch (_) { /* ignore */ }
    });
  }
  if (pairBtn) {
    pairBtn.addEventListener("click", async () => {
      if (!USER) {
        const zone = $("q-pair-login-zone");
        if (zone) {
          zone.innerHTML = `
            <p class="q-note" style="margin:0 0 0.4rem;">${esc(T("pairLoginNeeded"))}</p>
            <button type="button" class="q-btn-google" id="q-pair-login-btn">${googleLogo()}<span>${esc(T("pairLoginBtn"))}</span></button>
            <p class="q-error" id="q-pair-login-msg" hidden role="alert"></p>`;
          $("q-pair-login-btn").addEventListener("click", (ev) => {
            pendingPair = prof;
            googleLoginClick(ev, "q-pair-login-msg");
          });
        }
        return;
      }
      startPair(prof);
    });
  }
}

/* 먼저 올라온 질문 작성자 프로필 — 같은 모달 스타일의 가벼운 소개 패널 (사주·궁합 버튼 없음) */
function openSampleProfilePanel(nick) {
  const sp = SAMPLE_PROFILES[nick];
  if (!sp) return;
  const intro = sp.intro ? (sp.intro[LANG] || sp.intro.ko) : "";
  openModal(`
    <div class="q-modal-head">
      <h2 class="q-modal-title" id="q-modal-title">${esc(T("panelTitle"))}</h2>
      <button type="button" class="q-modal-close" data-q-close aria-label="${esc(T("close"))}">✕</button>
    </div>
    <div class="q-panel-who">
      <span class="q-panel-flag" aria-hidden="true">${flagOf(sp.country)}</span>
      <span>
        <span class="q-panel-name">${esc(nick)}</span>
        <span class="q-panel-country">${esc(countryName(sp.country))}</span>
      </span>
      <span class="q-panel-badge is-closed">${esc(T("panelClosed"))}</span>
    </div>
    ${intro ? `<p class="q-panel-intro">${esc(intro)}</p>` : ""}
    <div class="q-panel-private">${esc(T("samplePrivateNote"))}</div>
    <p class="q-privacy-note">${esc(T("sampleProfileNote"))}</p>
  `);
}

/* ------------------------------------------------------------
 * 18) '나와 궁합 보기' → /#pair (상대 생년월일 재입력 없이 계산)
 * ------------------------------------------------------------ */
async function startPair(prof) {
  const card = prof && prof.shareSaju ? prof.sajuCard : null;
  if (!card || !card.summary || !card.palja) return;
  const partner = {
    name: prof.nickname || "상대",
    gender: prof.gender === "male" || prof.gender === "female" ? prof.gender : "",
    sajuProfile: {
      zodiac: card.zodiac || "",
      ageBand: card.ageBand || "",
      timeUnknown: !!card.timeUnknown,
      palja: card.palja,
      charmPalja: card.charmPalja || card.palja,
      summary: card.summary
    }
  };
  let me = null;
  try {
    const saved = await loadSavedProfile(USER);
    if (saved && saved.dob && saved.time && saved.gender) {
      me = { name: saved.name || (USER.displayName || "나"), gender: saved.gender === "female" ? "female" : "male", dob: saved.dob, time: saved.time };
    }
  } catch (_) { me = null; }
  if (!partner.gender) partner.gender = (me && me.gender === "female") ? "male" : "female";
  const payload = { partner, me, auto: !!me, ts: Date.now() };
  try { sessionStorage.setItem(PAIR_GUEST_KEY, JSON.stringify(payload)); } catch (_) { /* ignore */ }
  closeModal();
  location.href = "/#pair";
}

/* ------------------------------------------------------------
 * 19) 프로필 설정/편집 모달
 * ------------------------------------------------------------ */
function isValidDobStr(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return false;
  const [y, m, d] = str.split("-").map(Number);
  if (y < 1900 || y > new Date().getFullYear()) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function isValidTimeStr(t) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t || "");
}
function suggestNickname() {
  const dn = (USER && USER.displayName) || "";
  const first = dn.trim().split(/\s+/)[0] || "";
  if (first) return first.slice(0, 20);
  const mail = (USER && USER.email) || "";
  return mail.split("@")[0].slice(0, 20) || "회원";
}

async function openProfileModal() {
  if (!USER) return;
  const editing = !!PROFILE;
  // 생년월일 프리필: qna_private → (없으면) 기존 사용자 프로필 저장 사주(매칭 등)를 그대로
  let dob = MY_PRIVATE?.birthDate || "";
  let time = MY_PRIVATE?.birthTime || "";
  let timeUnknown = !!MY_PRIVATE?.timeUnknown;
  let savedGender = "";
  let fromSaved = false;
  if (!dob && SAVED_SAJU) {
    dob = SAVED_SAJU.dob || "";
    time = SAVED_SAJU.time || "";
    savedGender = SAVED_SAJU.gender || "";
    fromSaved = !!dob;
  }
  if (!dob) {
    try {
      const saved = await loadSavedProfile(USER);
      if (saved) {
        if (saved.dob) { dob = saved.dob; fromSaved = true; }
        if (saved.time) time = saved.time;
        if (saved.gender) savedGender = saved.gender;
      }
    } catch (_) { /* ignore */ }
  }
  const nick = PROFILE?.nickname || suggestNickname();
  const country = PROFILE?.country || (LANG === "ja" ? "jp" : "kr");
  const gender = PROFILE?.gender || savedGender || "";
  const share = PROFILE ? !!PROFILE.shareSaju : !!dob;

  openModal(`
    <div class="q-modal-head">
      <h2 class="q-modal-title" id="q-modal-title">${esc(editing ? T("profileTitleEdit") : T("profileTitleNew"))}</h2>
      <button type="button" class="q-modal-close" data-q-close aria-label="${esc(T("close"))}">✕</button>
    </div>
    <div class="q-form-row">
      <label for="qp-nick">${esc(T("nickLabel"))}</label>
      <input id="qp-nick" class="q-input" type="text" maxlength="20" placeholder="${esc(T("nickPh"))}" value="${esc(nick)}" autocomplete="nickname">
    </div>
    <div class="q-form-row">
      <span class="q-form-label">${esc(T("countryLabel"))}</span>
      <div class="q-radio-row" role="radiogroup" aria-label="${esc(T("countryLabel"))}">
        ${COUNTRIES.map(c => `<label class="q-radio-chip"><input type="radio" name="qp-country" value="${c.key}" ${country === c.key ? "checked" : ""}><span>${c.flag} ${esc(LANG === "ja" ? c.ja : c.ko)}</span></label>`).join("")}
      </div>
    </div>
    <div class="q-form-row">
      <label for="qp-gender">${esc(T("genderLabel"))}</label>
      <select id="qp-gender" class="q-select">
        <option value="" ${gender ? "" : "selected"}>${esc(T("genderNone"))}</option>
        <option value="female" ${gender === "female" ? "selected" : ""}>${esc(T("genderFemale"))}</option>
        <option value="male" ${gender === "male" ? "selected" : ""}>${esc(T("genderMale"))}</option>
      </select>
    </div>
    <div class="q-form-row">
      <label class="q-check-row" for="qp-share">
        <input type="checkbox" id="qp-share" ${share ? "checked" : ""}>
        <span>${esc(T("sajuShareLabel"))}</span>
      </label>
      <p class="q-note">${esc(T("sajuShareHint"))}</p>
      <div class="q-birth-box" id="qp-birth" ${share ? "" : "hidden"}>
        <p class="q-note" id="qp-birth-src" ${fromSaved ? "" : "hidden"} style="margin:0 0 0.4rem;">${esc(T("birthReuseNote"))}</p>
        <div class="q-birth-row">
          <div class="q-form-row">
            <label for="qp-dob">${esc(T("birthDateLabel"))}</label>
            <input id="qp-dob" class="q-input" type="text" inputmode="numeric" maxlength="10" placeholder="${esc(T("birthDatePh"))}" value="${esc(dob)}" autocomplete="bday">
          </div>
          <div class="q-form-row">
            <label for="qp-time">${esc(T("birthTimeLabel"))}</label>
            <input id="qp-time" class="q-input" type="text" inputmode="numeric" maxlength="5" placeholder="${esc(T("birthTimePh"))}" value="${esc(time)}" ${timeUnknown ? "disabled" : ""}>
            <label class="q-inline-check" for="qp-time-unknown"><input type="checkbox" id="qp-time-unknown" ${timeUnknown ? "checked" : ""}><span>${esc(T("birthTimeUnknown"))}</span></label>
          </div>
        </div>
        <p class="q-note" id="qp-preview"></p>
      </div>
    </div>
    <p class="q-error" id="qp-error" hidden role="alert"></p>
    <div class="q-modal-actions">
      <button type="button" class="q-btn-ghost" data-q-close>${esc(T("cancel"))}</button>
      <button type="button" class="q-btn-primary" id="qp-save">${esc(T("save"))}</button>
    </div>
  `);

  const shareEl = $("qp-share");
  const birthBox = $("qp-birth");
  const dobEl = $("qp-dob");
  const timeEl = $("qp-time");
  const unkEl = $("qp-time-unknown");
  const previewEl = $("qp-preview");

  const maskDob = () => {
    let v = dobEl.value.replace(/[^0-9]/g, "").slice(0, 8);
    if (v.length > 4) v = v.slice(0, 4) + "-" + v.slice(4);
    if (v.length > 7) v = v.slice(0, 7) + "-" + v.slice(7, 9);
    dobEl.value = v;
  };
  const maskTime = () => {
    let v = timeEl.value.replace(/[^0-9]/g, "").slice(0, 4);
    if (v.length > 2) v = v.slice(0, 2) + ":" + v.slice(2);
    timeEl.value = v;
  };
  function updatePreview() {
    if (!shareEl.checked) { previewEl.textContent = ""; return; }
    const d = dobEl.value.trim();
    if (!isValidDobStr(d)) { previewEl.textContent = T("birthDatePh") + " · " + T("birthTimePh"); return; }
    const unk = unkEl.checked;
    const tm = unk ? "12:00" : timeEl.value.trim();
    if (!unk && !isValidTimeStr(tm)) { previewEl.textContent = T("birthTimePh"); return; }
    try {
      const info = buildSajuSummaryFromInputs(d, tm, { timeUnknown: unk });
      if (!info) { previewEl.textContent = ""; return; }
      const ilju = `${info.summary.dS}${info.summary.dB}`;
      const pv = I18N[LANG].sajuPreview;
      previewEl.textContent = (typeof pv === "function" ? pv(ilju, I18N[LANG].elements[info.summary.primaryElement] || info.summary.primaryElement) : "");
    } catch (_) { previewEl.textContent = ""; }
  }
  shareEl.addEventListener("change", () => { birthBox.hidden = !shareEl.checked; updatePreview(); });
  const birthSrc = $("qp-birth-src");
  dobEl.addEventListener("input", () => { maskDob(); if (birthSrc) birthSrc.hidden = true; updatePreview(); });
  timeEl.addEventListener("input", () => { maskTime(); if (birthSrc) birthSrc.hidden = true; updatePreview(); });
  unkEl.addEventListener("change", () => { timeEl.disabled = unkEl.checked; if (unkEl.checked) timeEl.value = ""; if (birthSrc) birthSrc.hidden = true; updatePreview(); });
  updatePreview();

  $("qp-save").addEventListener("click", saveProfileModal);
}

async function saveProfileModal() {
  const errEl = $("qp-error");
  const btn = $("qp-save");
  errEl.hidden = true;
  const nickname = ($("qp-nick").value || "").trim().slice(0, 20);
  const countryEl = document.querySelector('input[name="qp-country"]:checked');
  const country = countryEl ? countryEl.value : "";
  const gender = $("qp-gender").value || "";
  const share = !!$("qp-share").checked;
  const dob = ($("qp-dob").value || "").trim();
  const unk = !!$("qp-time-unknown").checked;
  const time = ($("qp-time").value || "").trim();

  const showErr = (m) => { errEl.textContent = m; errEl.hidden = false; };
  if (!nickname) return showErr(T("errNick"));
  if (!["kr", "jp", "other"].includes(country)) return showErr(T("errCountry"));
  const hasDob = isValidDobStr(dob);
  const hasTime = !unk && isValidTimeStr(time);
  if (dob && !hasDob) return showErr(T("errBirth"));
  if (!unk && time && !isValidTimeStr(time)) return showErr(T("errTime"));

  let sajuCard = null;
  if (share) {
    if (!hasDob) return showErr(T("errBirth"));
    if (!unk && !hasTime) return showErr(T("errTime"));
    const tm = unk ? "12:00" : time;
    try {
      const info = buildSajuSummaryFromInputs(dob, tm, { timeUnknown: unk });
      if (!info) throw new Error("no saju");
      sajuCard = {
        palja: info.palja,
        charmPalja: info.charmPalja || info.palja,
        summary: info.summary,
        zodiac: info.zodiac || "",
        ageBand: info.ageBand || "",
        timeUnknown: !!info.timeUnknown
      };
    } catch (e) {
      console.warn("qna saju calc failed:", e);
      return showErr(T("errGeneric"));
    }
  }

  if (btn) { btn.disabled = true; btn.textContent = T("saving"); }
  try {
    const uid = USER.uid;
    const profileDoc = {
      uid, nickname, country,
      gender: (gender === "male" || gender === "female") ? gender : "",
      shareSaju: share,
      sajuCard: sajuCard,
      updatedAt: serverTimestamp()
    };
    const privDoc = {
      uid,
      birthDate: hasDob ? dob : "",
      birthTime: hasTime ? time : "",
      timeUnknown: !!unk,
      updatedAt: serverTimestamp()
    };
    const batch = writeBatch(db);
    batch.set(doc(db, COL_PROFILES, uid), profileDoc);
    batch.set(doc(db, COL_PRIVATE, uid), privDoc);
    await batch.commit();
    PROFILE = Object.assign({}, profileDoc, { updatedAt: null });
    MY_PRIVATE = { uid, birthDate: privDoc.birthDate, birthTime: privDoc.birthTime, timeUnknown: privDoc.timeUnknown };
    profileCache.set(uid, PROFILE);
    refreshMySummary();
    closeModal();
    showToast(T("profileSaved"));
    renderAccount();
    renderComposer();
    renderList();
    renderSamples();
  } catch (e) {
    console.warn("qna profile save failed:", e && (e.code || e));
    showErr(e && e.code === "permission-denied" ? T("errPermission") : T("errGeneric"));
  } finally {
    if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = T("save"); }
  }
}

/* ------------------------------------------------------------
 * 20) 이벤트 위임 (목록 카드 전체)
 * ------------------------------------------------------------ */
function onRootClick(e) {
  const t = e.target;
  if (!(t instanceof Element)) return;
  const openSampleProf = t.closest("[data-open-sample-profile]");
  if (openSampleProf) { openSampleProfilePanel(openSampleProf.getAttribute("data-open-sample-profile")); return; }
  const openProf = t.closest("[data-open-profile]");
  if (openProf) {
    const pUid = openProf.getAttribute("data-open-profile");
    if (USER && pUid === USER.uid) openProfileModal(); else openProfilePanel(pUid);
    return;
  }
  const repliesBtn = t.closest("[data-replies]");
  if (repliesBtn) { toggleReplies(repliesBtn.getAttribute("data-replies")); return; }
  const trBtn = t.closest("[data-translate]");
  if (trBtn) { toggleTranslate(trBtn.getAttribute("data-translate")); return; }
  const repBtn = t.closest("[data-report]");
  if (repBtn) {
    const val = repBtn.getAttribute("data-report") || "";
    const parts = val.split(":");
    if (parts[0] === "post") openReportModal("post", parts[1], null);
    else if (parts[0] === "reply") openReportModal("reply", parts[1], parts[2]);
    return;
  }
  const delPost = t.closest("[data-delete-post]");
  if (delPost) { deletePost(delPost.getAttribute("data-delete-post")); return; }
  const delReply = t.closest("[data-delete-reply]");
  if (delReply) {
    const parts = (delReply.getAttribute("data-delete-reply") || "").split(":");
    deleteReply(parts[0], parts[1]);
    return;
  }
  const replySubmit = t.closest("[data-reply-submit]");
  if (replySubmit) { submitReply(replySubmit.getAttribute("data-reply-submit")); return; }
  const openProfModal = t.closest("[data-open-profile-modal]");
  if (openProfModal) { openProfileModal(); return; }
}

/* ------------------------------------------------------------
 * 21) 시작
 * ------------------------------------------------------------ */
function init() {
  applyStaticI18n();
  renderAccount();
  renderComposer();
  renderFilters();
  renderSamples();
  document.addEventListener("click", onRootClick);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("q-modal-root") && $("q-modal-root").innerHTML) closeModal();
  });
  initAccount().then(u => { if (!USER) onAuth(u); }).catch(() => {});
  onAccountChange((u) => { onAuth(u); });
  loadPosts();
}

init();
