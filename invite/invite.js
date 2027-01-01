/* ============================================================
 * 사주매치 · 「궁합 초대장」 / 「相性の招待状」 (invite.js v2)
 *  - 내 사주(로그인 저장 사주 또는 직접 입력)로 짧은 토큰 링크를 만들고,
 *    링크를 받은 사람이 생일(+시각, 몰라도 됨)만 넣고 확인하면
 *    두 사람의 궁합 카드가 양쪽에 열린다.
 *  - Firestore: compat_invites/{token}
 *      { v, token, alias, aliasKey, inviterCard, status:'pending'|'accepted',
 *        createdAt, inviteeCard, acceptedAt }
 *    · inviterCard / inviteeCard 는 생년월일 원문이 아니라 사주 요약 카드(팔자·오행 분포)만 담는다.
 *    · 상대(초대받은 사람)는 가입 없이 확인 가능. 결과 카드는 두 당사자(사주가 맞는 사람)만 볼 수 있다.
 *  - Firestore 가 막혀 있으면 URL 에 사주 카드를 담은 대체 링크(?d=…&r=…)로도 동작한다.
 *  - UK: 언어 전환은 sajuSiteLang · ?lang= · 브라우저 언어 순으로 판단.
 * ============================================================ */

import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import {
  initAccount, onAccountChange, getCurrentUser, signInWithGoogle, googleAuthErrorMessage, loadSavedProfile, trackLoginCta
} from "/account.js?v=4";
import {
  buildSajuSummaryFromInputs, computeCompat, buildReport,
  personalityScoreLabel, wealthScoreLabel, sexualScoreLabel, elementLineText, E_SYNERGY, ELEMENT_HAN, esc
} from "/compat-engine.js?v=8";
import { shareElement, copyText, prepareShareImage, captureToCanvas, canvasToShareFile } from "/saju-share.js?v=2";
import { logSajuSearch } from "/saju-search-log.js?v=1";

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

const COL = "compat_invites";
const SENT_KEY = "sajuMatchInviteSent";
const OPENED_KEY = "sajuMatchInviteOpened";
const TOKEN_RE = /^[A-Za-z0-9]{8,12}$/;
const TOKEN_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const EL_HEX = { "목": "var(--wood)", "화": "var(--fire)", "토": "var(--earth)", "금": "var(--metal)", "수": "var(--water)" };
const EL_CLASS = { "목": "el-wood", "화": "el-fire", "토": "el-earth", "금": "el-metal", "수": "el-water" };
const TEN_GOD_JA = { "비겁": "比劫", "식상": "食傷", "재성": "財星", "관성": "官星", "인성": "印星" };
const ORIGIN = (location.origin && /^https?:/.test(location.protocol)) ? location.origin : "https://saju-match.com";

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
      const p = new URLSearchParams(location.search); p.delete("lang");
      const s = p.toString();
      if (history.replaceState) history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash);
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
const LANG = detectLang();

/* ------------------------------------------------------------
 * 2) 문구 (한국어 / 日本語)
 * ------------------------------------------------------------ */
const ALIAS_KEYS = ["star", "moon", "sun", "breeze", "galaxy"];
const ALIAS_NAMES = {
  ko: { star: "별빛", moon: "달빛", sun: "햇살", breeze: "봄바람", galaxy: "은하수" },
  ja: { star: "星あかり", moon: "月あかり", sun: "日だまり", breeze: "春風", galaxy: "天の川" }
};

const QUOTES = {
  ko: {
    high: ["처음 마주한 순간부터, 어딘가 익숙했던 두 사람", "함께 있으면 마음이 편안해지는, 오래 볼수록 좋은 인연"],
    mid: ["서로의 빈자리를 환하게 채워 주는 인연", "조금씩 맞춰 가는 만큼 더 단단해지는 사이"],
    low: ["조금 다른 결이라 오히려 새롭게 빛나는 인연", "느리게 가도 오래 남는, 배울 것이 많은 인연"]
  },
  ja: {
    high: ["はじめて会った瞬間から、どこか懐かしかった二人", "一緒にいると心がほどける、長く続くほどいいご縁"],
    mid: ["お互いの足りないところを、明るく満たし合えるご縁", "少しずつ歩み寄るほど、強くなっていく関係"],
    low: ["少し違うからこそ、新しく輝けるご縁", "ゆっくりでも長く残る、学びの多いご縁"]
  }
};

const I18N = {
  ko: {
    pageTitle: "궁합 초대장 — 마음이 닿는 사람과의 인연 | 사주매치",
    pageDesc: "내 생일만 넣어 만드는 궁합 초대장. 링크를 받은 사람이 생일을 넣고 확인하는 순간, 두 사람만의 궁합 카드가 둘에게 열려요.",
    brand: "사주매치",
    kicker: "💌 궁합 초대장",
    h1: "마음이 닿는 사람에게, 궁합 초대장",
    lead: "내 생일만 알려 주면, 링크를 받은 그 사람이 자기 생일을 넣고 확인하는 순간 — 두 사람의 궁합 카드가 둘에게 열려요.",
    loading: "초대장을 여는 중…",
    createTitle: "초대장 만들기",
    createSub: "내 생일을 알려 주세요. 상대 화면에는 생년월일이 그대로 보이지 않고, 궁합에 필요한 사주 정보만 담겨요.",
    savedLabel: "Google에 저장된 내 사주",
    manualToggle: "다른 생일로 만들기",
    useSavedToggle: "저장된 내 사주 사용하기",
    loggedInSuffix: " 님 · Google 로그인됨",
    loggedInNoSaju: "Google에 저장된 사주가 아직 없어요. 아래에 생일을 넣고 시작하면 다음부터는 자동으로 채워져요.",
    loginBoxText: "Google로 로그인하면 저장된 사주로 한 번에 만들 수 있어요. (선택)",
    googleLogin: "Google로 로그인",
    googleLoggingIn: "Google 로그인 창을 여는 중…",
    dobLabel: "생년월일",
    monthPh: "월", monthUnit: "월", dayPh: "일", dayUnit: "일",
    timeLabel: "태어난 시각 (모르면 비워 두세요)",
    timeUnknown: "시간 모름",
    timeHint: "시간을 모르시면 비워 두셔도 괜찮아요. 연·월·일 세 기둥으로 봐 드려요.",
    aliasLabel: "초대장에 보일 이름 (선택)",
    aliasPh: "비워 두면 '별빛' 같은 익명 별칭으로 보여요",
    aliasHint: "본명이 아니어도 괜찮아요. 상대에게는 이 이름으로 초대장이 도착해요.",
    createSubmit: "초대장 링크 만들기",
    creating: "만드는 중…",
    privacyNote: "🔒 생년월일은 상대 화면에 그대로 보이지 않아요.",
    errDob: "생년월일을 정확히 입력해 주세요.",
    errTime: "태어난 시각을 정확히 입력하거나 '시간 모름'을 체크해 주세요.",
    errMancal: "사주를 계산하지 못했어요. 생년월일과 시각을 다시 확인해 주세요.",
    createdToast: "초대장 링크가 만들어졌어요 💌",
    sentTitle: "내가 보낸 초대장",
    sentPending: "확인 전",
    sentAccepted: "💌 확인 완료 — 카드 열림",
    sentFallback: "긴 링크(서버 없이)",
    sentNotFound: "링크를 찾을 수 없어요",
    sentCheckFail: "상태 확인 실패",
    sentOpen: "열기",
    howTitle: "이렇게 진행돼요",
    how1t: "① 생일 넣고 링크 만들기",
    how1d: "내 사주로 초대장 링크가 만들어져요. 길게 설명하지 않아도 돼요.",
    how2t: "② 문자·DM으로 링크 보내기",
    how2d: "복사한 링크를 그 사람에게 전하면 돼요.",
    how3t: "③ 상대가 생일만 넣고 확인",
    how3d: "둘 다 확인하면 궁합 카드가 둘에게 열려요. 상대는 가입 없이도 확인할 수 있어요.",
    linkTitle: "초대장 링크가 준비됐어요 💌",
    linkDesc: "이 링크를 상대에게 보내 보세요. 상대가 생일을 넣고 확인하면, 여기에서 궁합 카드가 열려요.",
    linkCopy: "링크 복사",
    copiedToast: "복사했어요!",
    copyFailToast: "복사하지 못했어요. 링크를 길게 눌러 복사해 주세요.",
    linkShare: "문자·DM 보내기",
    linkShareMsg: "💌 궁합 초대장이 도착했어요!\n생일만 넣으면 우리 궁합 카드가 열려요. 부담 없이 확인해 봐요.",
    linkFallbackNote: "서버에 연결되지 않아 사주 정보를 담은 긴 링크로 만들었어요. 그대로 보내시면 돼요. 상대가 확인한 뒤 '결과 링크'를 돌려보내면 카드가 열려요.",
    linkStatusPending: "아직 상대가 확인하지 않았어요. 확인하면 여기에서 궁합 카드가 열려요.",
    linkStatusRefresh: "🔄 확인 상태 새로고침",
    linkStatusOpened: "상대가 확인했어요! 궁합 카드를 여는 중…",
    statusStill: "아직 상대가 확인하지 않았어요.",
    statusCheckFail: "상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
    linkNew: "＋ 다른 초대장 만들기",
    inviteKicker: "💌 궁합 초대장이 도착했어요",
    inviteFromTpl: (label) => `${label}의 초대장이 도착했어요`,
    inviteTitle: "이 사람과의 인연을 볼까요?",
    inviteLead: "생일만 알려 주세요. 태어난 시각은 몰라도 괜찮아요. 확인하면 두 사람의 궁합 카드가 열려요.",
    invSavedUse: "저장된 내 사주로 채우기",
    invSavedFilled: "저장된 내 사주를 넣었어요",
    invSubmit: "우리의 인연 보기",
    inviting: "확인하는 중…",
    invNote: "🔒 내 생년월일은 상대에게 그대로 보이지 않아요. 가입 없이도 확인할 수 있어요.",
    defaultAlias: "별빛",
    meLabel: "나",
    otherLabel: "그대",
    bannerInvitee: "💌 인연이 확인됐어요 — 두 사람의 궁합 카드가 열렸어요",
    bannerInviteePending: "카드는 열렸어요. 아직 상대에게 전해지지 않았으니 '결과 링크 돌려보내기'로 알려 주세요",
    bannerInviter: "💌 상대가 확인했어요 — 두 사람의 궁합 카드가 열렸어요",
    bannerInviterReturn: "💌 상대가 보내온 결과 링크예요 — 두 사람의 궁합 카드가 열렸어요",
    icKicker: "💌 궁합 초대장",
    icBrand: "saju-match.com · 사주매치",
    scoreSentence: "성격·재물·은밀한 궁합을 합친 궁합 총점이에요.",
    axisPersonality: "성격 궁합",
    axisWealth: "재물 시너지",
    axisSexual: "은밀한 궁합",
    shareTitle: (n) => `궁합 초대장 · 궁합 ${n}% — 사주매치`,
    btnShare: "이 카드 공유하기",
    btnDownload: "이미지로 저장",
    shareToast: "카드를 공유했어요!",
    dlDone: "이미지를 저장했어요!",
    dlFail: "이미지 저장에 실패했어요. 화면을 캡처해서 저장해 보세요.",
    btnNotify: "확인했어요 — 상대에게 알려주기",
    notifyMsg: "궁합 초대장 확인했어요! 이제 우리 궁합 카드가 열려 있어요 💌",
    btnReturn: "결과 링크 돌려보내기",
    returnMsg: "궁합 초대장 확인했어요! 이 링크를 열면 우리 궁합 카드를 볼 수 있어요 💌",
    returnHint: "이 링크를 상대에게 보내면, 상대 화면에도 같은 궁합 카드가 열려요.",
    nextNew: "다른 사람에게도 초대장 보내기",
    nextPair: "나와 상대방 궁합 보기",
    nextMatch: "운명의 사랑 매칭",
    resultDisclaimer: "이 리포트는 사주·오행 풀이를 바탕으로 한 참고·재미 콘텐츠이며, 실제 관계의 결과를 보장하지 않아요.",
    lockedTitle: "이 초대장은 두 사람만 열 수 있어요",
    lockedDesc: "초대장을 보낸 분이거나, 생일을 넣어 확인한 분만 카드를 볼 수 있어요. 본인이라면 생일을 넣어 확인해 주세요.",
    lockedSubmit: "확인하기",
    lockedErr: "입력한 생일이 이 초대장의 두 사람과 맞지 않아요.",
    lockedCta: "나도 초대장 만들기",
    missingTitle: "초대장을 찾지 못했어요",
    missingDesc: "링크가 잘못되었거나 만료되었을 수 있어요. 새 초대장을 만들어 보세요.",
    missingLoad: "지금 서버에 연결하지 못했어요. 잠시 후 다시 열어 주세요.",
    missingCta: "💌 초대장 만들기",
    missingBack: "사주매치 홈",
    ctaText: "두 사람의 궁합이 궁금하다면, 사주매치에서 더 깊은 궁합과 인연도 무료로 확인해 보세요.",
    ctaPair: "💘 나와 상대방 궁합 보기",
    ctaMatch: "💞 운명의 사랑 매칭",
    ctaHome: "사주매치 홈",
    footPair: "무료 궁합",
    footQuestions: "운명의 질문",
    footPrivacy: "개인정보처리방침",
    footTerms: "이용약관",
    footNote: "궁합 초대장은 사주·오행 풀이를 바탕으로 한 참고·재미 콘텐츠이며, 전문 상담이나 실제 관계의 결과를 보장하지 않아요."
  },
  ja: {
    pageTitle: "相性の招待状 — 気になるあの人とのご縁 | 四柱推命マッチ",
    pageDesc: "生年月日を入れるだけで作れる相性の招待状。リンクを受け取った人が誕生日を入れて確認すると、二人だけの相性カードが開きます。Google登録なしで確認できます。",
    brand: "四柱推命マッチ",
    kicker: "💌 相性の招待状",
    h1: "気になるあの人へ、相性の招待状",
    lead: "自分の誕生日だけで招待状がつくれます。リンクを受け取った人が自分の誕生日を入れて確認した瞬間、二人だけの相性カードが開きます。",
    loading: "招待状を開いています…",
    createTitle: "招待状をつくる",
    createSub: "あなたの生年月日を教えてください。招待状には生年月日そのものは載らず、相性に必要な四柱の情報だけが入ります。",
    savedLabel: "Googleに保存中のあなたの四柱",
    manualToggle: "別の生年月日でつくる",
    useSavedToggle: "保存中の四柱を使う",
    loggedInSuffix: " さん・Googleログイン中",
    loggedInNoSaju: "Googleに保存された四柱はまだありません。下に生年月日を入れると、次回から自動で入ります。",
    loginBoxText: "Googleでログインすると、保存済みの四柱ですぐにつくれます。（任意）",
    googleLogin: "Googleでログイン",
    googleLoggingIn: "Googleログインを開いています…",
    dobLabel: "生年月日",
    monthPh: "月", monthUnit: "月", dayPh: "日", dayUnit: "日",
    timeLabel: "生まれた時刻（わからなければ空欄でOK）",
    timeUnknown: "時刻はわからない",
    timeHint: "時刻がわからなくても空欄のままで大丈夫です。年・月・日の三柱で読みます。",
    aliasLabel: "招待状に表示する名前（任意）",
    aliasPh: "空欄なら「星あかり」などの匿名ニックネームになります",
    aliasHint: "本名でなくて大丈夫です。お相手にはこの名前で届きます。",
    createSubmit: "招待状のリンクをつくる",
    creating: "つくっています…",
    privacyNote: "🔒 生年月日はお相手の画面にそのままは表示されません。",
    errDob: "生年月日を正しく入力してください。",
    errTime: "生まれた時刻を正しく入力するか、「時刻はわからない」にチェックを入れてください。",
    errMancal: "四柱を計算できませんでした。生年月日と時刻をもう一度確認してください。",
    createdToast: "招待状のリンクができました 💌",
    sentTitle: "送った招待状",
    sentPending: "確認待ち",
    sentAccepted: "💌 確認済み — カードが開きました",
    sentFallback: "長いリンク（サーバーなし）",
    sentNotFound: "リンクが見つかりません",
    sentCheckFail: "状態を確認できません",
    sentOpen: "開く",
    howTitle: "ご利用の流れ",
    how1t: "① 生年月日を入れてリンクをつくる",
    how1d: "あなたの四柱で相性の招待状をつくります。長い説明はいりません。",
    how2t: "② メッセージ・DMでリンクを送る",
    how2d: "コピーしたリンクをそのまま相手に送るだけ。",
    how3t: "③ お相手が誕生日を入れて確認",
    how3d: "二人分がそろうと相性カードが二人に開きます。お相手は登録なしで確認できます。",
    linkTitle: "招待状のリンクができました 💌",
    linkDesc: "このリンクをお相手に送ってください。お相手が誕生日を入れて確認すると、ここに二人の相性カードが開きます。",
    linkCopy: "リンクをコピー",
    copiedToast: "コピーしました！",
    copyFailToast: "コピーできませんでした。リンクを長押ししてコピーしてください。",
    linkShare: "メッセージ・DMで送る",
    linkShareMsg: "💌 相性の招待状が届きました。\n誕生日を入れるだけで、二人の相性カードが開きます。お気軽にどうぞ。",
    linkFallbackNote: "サーバーに接続できなかったため、四柱の情報を入れた長めのリンクでつくりました。そのまま送っていただいて大丈夫です。お相手が確認すると「結果リンク」を送り返せます。",
    linkStatusPending: "まだお相手は確認していません。確認されると、ここに相性カードが開きます。",
    linkStatusRefresh: "🔄 状態を更新",
    linkStatusOpened: "お相手が確認しました！相性カードを開いています…",
    statusStill: "まだ確認待ちです。",
    statusCheckFail: "状態を確認できませんでした。少し時間をおいてお試しください。",
    linkNew: "＋ 別の招待状をつくる",
    inviteKicker: "💌 相性の招待状が届きました",
    inviteFromTpl: (label) => `${label}からの招待状が届きました`,
    inviteTitle: "この人とのご縁を見てみますか？",
    inviteLead: "誕生日を入れるだけでOK。時刻がわからなくても大丈夫です。二人分がそろうと、ここに相性カードが開きます。",
    invSavedUse: "保存中の四柱で入れる",
    invSavedFilled: "保存中の四柱を入れました",
    invSubmit: "ご縁を見てみる",
    inviting: "確認しています…",
    invNote: "🔒 入力した生年月日はお相手にそのままは表示されません。Google登録なしでも確認できます。",
    defaultAlias: "星あかり",
    meLabel: "あなた",
    otherLabel: "お相手",
    bannerInvitee: "💌 ご縁が確認されました — 二人の相性カードが開きました",
    bannerInviteePending: "カードは開きました。まだ相手の画面に届いていないので、「結果リンクを送り返す」で教えてあげてください",
    bannerInviter: "💌 お相手が確認しました — 二人の相性カードが開きました",
    bannerInviterReturn: "💌 お相手から届いた結果リンクです — 二人の相性カードが開きました",
    icKicker: "💌 相性の招待状",
    icBrand: "saju-match.com · 四柱推命マッチ",
    scoreSentence: "性格・財運・親密さを合わせた総合スコアです。",
    axisPersonality: "性格の相性",
    axisWealth: "財運シナジー",
    axisSexual: "親密さの相性",
    shareTitle: (n) => `相性の招待状 · 相性 ${n}% — 四柱推命マッチ`,
    btnShare: "このカードをシェア",
    btnDownload: "画像として保存",
    shareToast: "カードをシェアしました！",
    dlDone: "画像を保存しました！",
    dlFail: "画像の保存に失敗しました。スクリーンショットで保存してみてください。",
    btnNotify: "「確認したよ」を相手に伝える",
    notifyMsg: "相性の招待状、確認したよ！これで二人の相性カードが開いてるよ 💌",
    btnReturn: "結果リンクを送り返す",
    returnMsg: "相性の招待状、確認したよ！このリンクを開くと二人の相性カードが見られるよ 💌",
    returnHint: "このリンクをお相手に送ると、お相手の画面にも同じ相性カードが開きます。",
    nextNew: "別の人にも招待状を送る",
    nextPair: "お相手との相性を見る",
    nextMatch: "運命の恋マッチング",
    resultDisclaimer: "このレポートは四柱・五行の解釈にもとづく参考・娯楽コンテンツで、実際の関係の結果を保証するものではありません。",
    lockedTitle: "この招待状は二人だけが開けます",
    lockedDesc: "招待状を送った人か、誕生日で確認した人だけがカードを見られます。ご本人なら誕生日を入れて確認してください。",
    lockedSubmit: "確認する",
    lockedErr: "入力された生年月日は、この招待状の二人と一致しませんでした。",
    lockedCta: "自分も招待状をつくる",
    missingTitle: "招待状が見つかりませんでした",
    missingDesc: "リンクが正しくないか、期限が切れた可能性があります。自分で新しい招待状をつくってみましょう。",
    missingLoad: "今サーバーに接続できませんでした。少し時間をおいてもう一度お試しください。",
    missingCta: "💌 招待状をつくる",
    missingBack: "四柱推命マッチ ホーム",
    ctaText: "二人の相性が気になったら、四柱推命マッチでもっと深い相性とご縁も無料で見てみましょう。",
    ctaPair: "💘 お相手との相性を見る",
    ctaMatch: "💞 運命の恋マッチング",
    ctaHome: "四柱推命マッチ ホーム",
    footPair: "無料相性",
    footQuestions: "運命の質問",
    footPrivacy: "プライバシーポリシー",
    footTerms: "利用規約",
    footNote: "相性の招待状は四柱・五行の解釈にもとづく参考・娯楽コンテンツで、専門的な相談や実際の関係の結果を保証するものではありません。"
  }
};
function T(k, ...args) {
  const v = I18N[LANG][k];
  if (typeof v === "function") return v(...args);
  return v == null ? k : v;
}

/* ------------------------------------------------------------
 * 3) 작은 도우미
 * ------------------------------------------------------------ */
function $(sel) { return document.querySelector(sel); }
function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function cssEsc(s) { try { return (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, "\\$&"); } catch (_) { return String(s); } }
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
function formatSentDate(ts) {
  const d = new Date(Number(ts) || Date.now());
  return LANG === "ja" ? `${d.getMonth() + 1}月${d.getDate()}日` : `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
function showErr(sel, msg) {
  const el = $(sel); if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
}
function hideErr(sel) { showErr(sel, ""); }

function aliasNameFor(alias, aliasKey) {
  const a = String(alias || "").trim();
  if (a) return a.slice(0, 20);
  const key = ALIAS_KEYS.includes(aliasKey) ? aliasKey : ALIAS_KEYS[0];
  return ALIAS_NAMES[LANG][key] || T("defaultAlias");
}
function aliasLabel(alias, aliasKey) {
  const base = aliasNameFor(alias, aliasKey);
  const suffix = LANG === "ja" ? "さん" : " 님";
  return /(님|さん)$/.test(base) ? base : base + suffix;
}
function pickAliasKey(token) {
  let h = 0;
  for (let i = 0; i < token.length; i++) h = (h * 31 + token.charCodeAt(i)) % 9973;
  return ALIAS_KEYS[h % ALIAS_KEYS.length];
}
function genToken(len = 10) {
  const buf = new Uint8Array(len);
  try { crypto.getRandomValues(buf); }
  catch (_) { for (let i = 0; i < len; i++) buf[i] = Math.floor(Math.random() * 256); }
  let out = "";
  for (let i = 0; i < len; i++) out += TOKEN_CHARS[buf[i] % TOKEN_CHARS.length];
  return out;
}
function inviteLink(token) { return `${ORIGIN}/invite/?t=${encodeURIComponent(token)}`; }
function offlineInviteLink(card, alias, aliasKey) {
  const q = new URLSearchParams();
  q.set("d", b64urlEncode(JSON.stringify(card)));
  if (alias) q.set("n", String(alias));
  if (aliasKey) q.set("k", String(aliasKey));
  return `${ORIGIN}/invite/?${q.toString()}`;
}

/* base64url (URL 에 사주 카드를 담는 대체 링크용) */
function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s) {
  let t = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  const bin = atob(t);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/* ------------------------------------------------------------
 * 4) 사주 카드 정규화 · 저장소
 * ------------------------------------------------------------ */
function sanitizeCard(c) {
  if (!c || typeof c !== "object") return null;
  const s = c.summary, p = c.palja;
  if (!s || typeof s !== "object" || !p || typeof p !== "object") return null;
  if (typeof s.primaryElement !== "string" || typeof s.dS !== "string" || typeof s.dB !== "string") return null;
  const ec = s.elementCounts || {};
  const counts = { "목": Number(ec["목"] || 0), "화": Number(ec["화"] || 0), "토": Number(ec["토"] || 0), "금": Number(ec["금"] || 0), "수": Number(ec["수"] || 0) };
  const cp = (c.charmPalja && typeof c.charmPalja === "object") ? c.charmPalja : p;
  const keys = ["yS", "yB", "mS", "mB", "dS", "dB", "hS", "hB"];
  const palja = {}, charmPalja = {};
  for (const k of keys) {
    if (typeof p[k] !== "string") return null;
    palja[k] = p[k].slice(0, 1);
    charmPalja[k] = typeof cp[k] === "string" ? cp[k].slice(0, 1) : "";
  }
  return {
    zodiac: String(c.zodiac || "").slice(0, 24),
    ageBand: String(c.ageBand || "").slice(0, 24),
    timeUnknown: !!c.timeUnknown,
    palja,
    charmPalja,
    summary: {
      primaryElement: s.primaryElement,
      dominantTenGod: String(s.dominantTenGod || "비겁"),
      dS: s.dS, dB: s.dB,
      dayMaster: String(s.dayMaster || s.dS),
      dayElement: String(s.dayElement || s.primaryElement),
      lackingElement: String(s.lackingElement || "토"),
      elementCounts: counts
    }
  };
}
function cardFromInputs(dob, time, timeUnknown) {
  try {
    const unk = !!(timeUnknown || !time);
    const info = buildSajuSummaryFromInputs(dob, unk ? "12:00" : time, { timeUnknown: unk });
    if (!info) return null;
    return sanitizeCard(info);
  } catch (e) {
    console.warn("saju card failed:", e && e.message || e);
    return null;
  }
}
function paljaKey(card) {
  const p = card && card.palja; if (!p) return "";
  return [p.yS, p.yB, p.mS, p.mB, p.dS, p.dB].join("");
}
function decodeCardParam(s) {
  if (!s) return null;
  try { return sanitizeCard(JSON.parse(b64urlDecode(s))); } catch (_) { return null; }
}

function readStore(key) {
  try {
    const o = JSON.parse(localStorage.getItem(key) || "{}");
    return (o && typeof o === "object" && !Array.isArray(o)) ? o : {};
  } catch (_) { return {}; }
}
function writeStore(key, o) { try { localStorage.setItem(key, JSON.stringify(o)); } catch (_) { /* ignore */ } }

function saveSentRecord(rec) {
  const m = readStore(SENT_KEY);
  const key = rec.token || ("d" + rec.createdAt);
  m[key] = rec;
  const keys = Object.keys(m).sort((a, b) => (Number(m[b].createdAt) || 0) - (Number(m[a].createdAt) || 0)).slice(0, 12);
  const out = {};
  keys.forEach(k => { out[k] = m[k]; });
  writeStore(SENT_KEY, out);
}
function recordOpened(token, card) {
  if (!token) return;
  const m = readStore(OPENED_KEY);
  m[token] = { card, ts: Date.now() };
  const keys = Object.keys(m).sort((a, b) => (Number(m[b].ts) || 0) - (Number(m[a].ts) || 0)).slice(0, 20);
  const out = {};
  keys.forEach(k => { out[k] = m[k]; });
  writeStore(OPENED_KEY, out);
}
function openedOf(token) {
  const m = readStore(OPENED_KEY);
  const o = m[token];
  if (!o || !o.card) return null;
  return { card: sanitizeCard(o.card), ts: o.ts || 0 };
}

/* ------------------------------------------------------------
 * 5) 화면·상태
 * ------------------------------------------------------------ */
let CURRENT_SCREEN = null;
let CURRENT_TOKEN = null;     // { token, status, alias, aliasKey, inviterCard, inviteeCard }
let CUR_INVITER = null;       // { token, alias, aliasKey, card }
let LINK_STATE = null;
let LOCK_STATE = null;
let LAST_RESULT = null;
let OFF = { inviter: null };
let manualMode = false;
let pollTimer = null;

function showScreen(name) {
  CURRENT_SCREEN = name;
  document.querySelectorAll(".inv-screen").forEach(sec => { sec.hidden = sec.id !== `inv-screen-${name}`; });
  const hero = document.querySelector(".inv-hero");
  if (hero) hero.hidden = name !== "create";
  if (name !== "link") stopPolling();
  if (name === "create") renderSentList();
  try { window.scrollTo(0, 0); } catch (_) { /* ignore */ }
}

let toastTimer = null;
function showToast(msg, ms = 2400) {
  const el = $("#inv-toast"); if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function setBtnBusy(btn, busy, busyText) {
  if (!btn) return;
  if (busy) {
    if (!btn.dataset.orig) btn.dataset.orig = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = busyText || "…";
  } else {
    btn.disabled = false;
    if (btn.dataset.orig) { btn.innerHTML = btn.dataset.orig; delete btn.dataset.orig; }
  }
}

/* ------------------------------------------------------------
 * 6) i18n — 정적 문구
 * ------------------------------------------------------------ */
function updateLangLinks() {
  let base = new URLSearchParams(location.search);
  base.delete("lang");
  document.querySelectorAll("[data-lang-link]").forEach(a => {
    const lang = a.getAttribute("data-lang-link");
    const p = new URLSearchParams(base);
    p.set("lang", lang);
    a.setAttribute("href", location.pathname + "?" + p.toString());
    if (lang === LANG) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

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
  const brand = $("#inv-brand");
  if (brand) {
    brand.innerHTML = `${esc(T("brand"))}<span>saju-match.com</span>`;
    brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
    brand.setAttribute("lang", LANG);
  }
  const homeHref = LANG === "ja" ? "/ja/" : "/";
  const ctaHome = $("#inv-cta-home"); if (ctaHome) ctaHome.setAttribute("href", homeHref);
  const missHome = $("#missing-home-btn"); if (missHome) missHome.setAttribute("href", homeHref);
  const qLink = $("#inv-foot-questions"); if (qLink) qLink.setAttribute("href", LANG === "ja" ? "/questions/?lang=ja" : "/questions/");
  const footJa = $("#inv-foot-ja");
  if (footJa) {
    footJa.setAttribute("href", LANG === "ja" ? "/" : "/ja/");
    footJa.setAttribute("hreflang", LANG === "ja" ? "ko" : "ja");
    footJa.setAttribute("lang", LANG === "ja" ? "ko" : "ja");
    footJa.textContent = LANG === "ja" ? "韓国語ページ" : "日本語ページ";
  }
  updateLangLinks();
}

/* ------------------------------------------------------------
 * 7) 계정 (선택) — Google 로그인 · 저장된 내 사주
 * ------------------------------------------------------------ */
let USER = null;
let SAVED = null;          // { name, gender, dob, time }
let authResolved = false;
let savedLoaded = false;
let savedReadyResolve;
const savedReady = new Promise(r => { savedReadyResolve = r; });

async function onAuth(u) {
  u = u || null;
  if (u && USER && USER.uid === u.uid && savedLoaded) return;
  USER = u;
  if (u) {
    savedLoaded = false;
    try { SAVED = await loadSavedProfile(u); } catch (_) { SAVED = null; }
    savedLoaded = true;
  } else {
    SAVED = null;
    savedLoaded = true;
  }
  if (!authResolved) { authResolved = true; savedReadyResolve(); }
  refreshAccountUI();
}
function waitAuth(ms = 1600) {
  return Promise.race([savedReady, new Promise(r => setTimeout(r, ms))]);
}
function whenSaved() {
  if (savedLoaded || !USER) return Promise.resolve();
  return new Promise(res => {
    let n = 0;
    const t = setInterval(() => {
      n += 50;
      if (savedLoaded || n >= 1800) { clearInterval(t); res(); }
    }, 50);
  });
}
function refreshAccountUI() {
  if (CURRENT_SCREEN === "create") renderCreateAccount();
  if (CURRENT_SCREEN === "invite") renderInviteSavedBar();
}
function googleLogo() {
  return '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
}
function savedInfoText(p) {
  const nm = (p && p.name) ? String(p.name).trim() : "";
  const suffix = nm ? (LANG === "ja" ? "さん" : " 님") : "";
  return `${nm}${suffix} · ${dobText(p.dob)} ${p.time}`;
}
async function googleLoginClick() {
  const btn = $("#create-google-btn");
  const msg = $("#create-google-msg");
  trackLoginCta("invite_google", location.pathname);
  if (btn) {
    btn.disabled = true;
    const sp = btn.querySelector("span");
    if (sp) sp.textContent = T("googleLoggingIn");
  }
  if (msg) { msg.hidden = true; msg.textContent = ""; }
  try {
    const u = await signInWithGoogle({});
    if (u) await onAuth(u);
  } catch (e) {
    if (msg) { msg.textContent = googleAuthErrorMessage(e); msg.hidden = false; }
  } finally {
    if (btn && document.body.contains(btn)) {
      btn.disabled = false;
      const sp = btn.querySelector("span");
      if (sp) sp.textContent = T("googleLogin");
    }
  }
}

function renderCreateAccount() {
  const bar = $("#create-account-bar"); if (!bar) return;
  if (USER) {
    const nm = String(USER.displayName || "").trim().slice(0, 20);
    bar.innerHTML = SAVED
      ? `<p class="inv-logged">${esc(nm)}${esc(T("loggedInSuffix"))}</p>`
      : `<p class="inv-logged">${esc(nm)}${esc(T("loggedInSuffix"))}<br>${esc(T("loggedInNoSaju"))}</p>`;
  } else {
    bar.innerHTML = `<div class="inv-login-box">
        <p>${esc(T("loginBoxText"))}</p>
        <button type="button" class="inv-btn-google" id="create-google-btn">${googleLogo()}<span>${esc(T("googleLogin"))}</span></button>
        <p class="inv-error" id="create-google-msg" hidden role="alert"></p>
      </div>`;
    const gb = $("#create-google-btn");
    if (gb) gb.addEventListener("click", googleLoginClick);
  }
  const savedBox = $("#create-saved-box");
  const fields = $("#create-fields");
  if (savedBox && fields) {
    if (USER && SAVED) {
      savedBox.hidden = false;
      const info = $("#create-saved-info"); if (info) info.textContent = savedInfoText(SAVED);
      const tg = $("#create-manual-toggle"); if (tg) tg.textContent = manualMode ? T("useSavedToggle") : T("manualToggle");
      fields.hidden = !manualMode;
    } else {
      savedBox.hidden = true;
      fields.hidden = false;
    }
  }
}

function renderInviteSavedBar() {
  const bar = $("#invite-saved-bar"); if (!bar) return;
  if (USER && SAVED) {
    bar.hidden = false;
    const info = $("#invite-saved-info"); if (info) info.textContent = savedInfoText(SAVED);
  } else {
    bar.hidden = true;
  }
}

/* ------------------------------------------------------------
 * 8) 생년월일 · 시각 입력칸
 * ------------------------------------------------------------ */
function initDobRow(prefix) {
  const y = $(`#${prefix}-dob-y`), m = $(`#${prefix}-dob-m`), d = $(`#${prefix}-dob-d`);
  if (!y || !m || !d) return;
  m.innerHTML = `<option value="">${esc(T("monthPh"))}</option>` +
    Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}${esc(T("monthUnit"))}</option>`).join("");
  const sync = () => {
    const yv = y.value.replace(/[^0-9]/g, "").slice(0, 4);
    if (y.value !== yv) y.value = yv;
    const mo = m.value;
    const maxD = daysInMonth(yv, mo);
    if (d.dataset.max !== String(maxD)) {
      const cur = d.value;
      let html = `<option value="">${esc(T("dayPh"))}</option>`;
      for (let i = 1; i <= maxD; i++) html += `<option value="${i}">${i}${esc(T("dayUnit"))}</option>`;
      d.innerHTML = html;
      d.dataset.max = String(maxD);
      d.value = (cur && Number(cur) <= maxD) ? cur : "";
    }
  };
  y.addEventListener("input", sync);
  y.addEventListener("change", sync);
  m.addEventListener("change", sync);
  sync();
}
function initTime(prefix) {
  const t = $(`#${prefix}-time`), c = $(`#${prefix}-time-unknown`);
  if (!t || !c) return;
  c.addEventListener("change", () => {
    t.disabled = c.checked;
    if (c.checked) t.value = "";
  });
  t.addEventListener("input", () => { if (t.value && c.checked) c.checked = false; });
}
function readDob(prefix) {
  const y = ($(`#${prefix}-dob-y`).value || "").replace(/[^0-9]/g, "").slice(0, 4);
  const m = $(`#${prefix}-dob-m`).value;
  const d = $(`#${prefix}-dob-d`).value;
  if (!/^\d{4}$/.test(y) || !m || !d) return "";
  const dob = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidDob(dob) ? dob : "";
}
function readTime(prefix) {
  const t = $(`#${prefix}-time`);
  const c = $(`#${prefix}-time-unknown`);
  // 체크되어 있으면 입력칸이 비활성(disabled) → value 접근 대신 상태로 판단
  if (c && c.checked) return { time: "", timeUnknown: true, invalid: false };
  const val = (t && !t.disabled ? t.value || "" : "").trim();
  if (!val) return { time: "", timeUnknown: true, invalid: false };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) return { time: "", timeUnknown: true, invalid: true };
  return { time: val, timeUnknown: false, invalid: false };
}
function setDob(prefix, dob) {
  const y = $(`#${prefix}-dob-y`), m = $(`#${prefix}-dob-m`), d = $(`#${prefix}-dob-d`);
  if (!y || !m || !d || !isValidDob(dob)) return;
  const [yy, mm, dd] = dob.split("-");
  y.value = yy;
  y.dispatchEvent(new Event("input", { bubbles: true }));
  m.value = String(Number(mm));
  m.dispatchEvent(new Event("change", { bubbles: true }));
  d.value = String(Number(dd));
  d.dispatchEvent(new Event("change", { bubbles: true }));
}
function resetPrefixForm(prefix) {
  ["dob-y", "dob-m", "dob-d", "time"].forEach(s => { const el = $(`#${prefix}-${s}`); if (el) el.value = ""; });
  const y = $(`#${prefix}-dob-y`); if (y) y.dispatchEvent(new Event("input", { bubbles: true }));
  const c = $(`#${prefix}-time-unknown`); if (c) c.checked = false;
  const t = $(`#${prefix}-time`); if (t) t.disabled = false;
}

/* ------------------------------------------------------------
 * 9) 라우팅
 * ------------------------------------------------------------ */
function route() {
  const q = new URLSearchParams(location.search);
  const token = q.get("t") || "";
  const r = q.get("r") || "";
  const d = q.get("d") || "";
  const n = q.get("n") || "";
  const k = q.get("k") || "";

  if (d) {
    const inviterCard = decodeCardParam(d);
    if (!inviterCard) { showMissing("notfound"); return; }
    const inviter = { token: "", alias: n.slice(0, 20), aliasKey: ALIAS_KEYS.includes(k) ? k : "", card: inviterCard };
    if (r) {
      const inviteeCard = decodeCardParam(r);
      if (inviteeCard) {
        OFF.inviter = inviter;
        CUR_INVITER = inviter;
        renderResult({ myCard: inviterCard, otherCard: inviteeCard, mode: "inviter", token: "", fallbackReturn: true });
        return;
      }
    }
    openOfflineInvite(inviter);
    return;
  }
  if (token) { openToken(token, r); return; }

  manualMode = false;
  showScreen("create");
  renderCreateAccount();
}

function showMissing(reason) {
  const el = $("#missing-detail");
  if (el && reason === "load") el.textContent = T("missingLoad");
  else if (el) el.textContent = T("missingDesc");
  showScreen("missing");
}

async function openToken(token, rParam) {
  if (!TOKEN_RE.test(token)) { showMissing("notfound"); return; }
  showScreen("loading");
  let snap;
  try {
    snap = await getDoc(doc(db, COL, token));
  } catch (e) {
    console.warn("invite load failed:", e && (e.code || e));
    showMissing("load");
    return;
  }
  if (!snap.exists()) { showMissing("notfound"); return; }
  const data = snap.data() || {};
  const inviterCard = sanitizeCard(data.inviterCard);
  if (!inviterCard) { showMissing("notfound"); return; }
  const state = {
    token,
    alias: typeof data.alias === "string" ? data.alias : "",
    aliasKey: typeof data.aliasKey === "string" ? data.aliasKey : "",
    inviterCard,
    inviteeCard: sanitizeCard(data.inviteeCard),
    status: data.status === "accepted" ? "accepted" : "pending"
  };
  CURRENT_TOKEN = state;

  await waitAuth(1500);
  await whenSaved();

  const sent = readStore(SENT_KEY)[token] || null;
  const savedCard = (SAVED && SAVED.dob && SAVED.time) ? cardFromInputs(SAVED.dob, SAVED.time, false) : null;
  const isSavedInviter = !!(savedCard && paljaKey(savedCard) === paljaKey(inviterCard));
  const isInviter = !!sent || isSavedInviter;
  const opened = openedOf(token);

  if (state.status === "accepted" && state.inviteeCard) {
    CUR_INVITER = { token, alias: state.alias, aliasKey: state.aliasKey, card: inviterCard };
    if (isInviter) {
      renderResult({ myCard: inviterCard, otherCard: state.inviteeCard, mode: "inviter", token });
      return;
    }
    if (opened && paljaKey(opened.card) === paljaKey(state.inviteeCard)) {
      renderResult({ myCard: opened.card, otherCard: inviterCard, mode: "invitee", token, savedOk: true });
      return;
    }
    if (savedCard && paljaKey(savedCard) === paljaKey(state.inviteeCard)) {
      recordOpened(token, savedCard);
      renderResult({ myCard: savedCard, otherCard: inviterCard, mode: "invitee", token, savedOk: true });
      return;
    }
    openLocked({ token, alias: state.alias, aliasKey: state.aliasKey, inviterCard, inviteeCard: state.inviteeCard });
    return;
  }

  // status === 'pending'
  if (isInviter) {
    if (rParam) {
      const rc = decodeCardParam(rParam);
      if (rc) {
        CUR_INVITER = { token, alias: state.alias, aliasKey: state.aliasKey, card: inviterCard };
        renderResult({ myCard: inviterCard, otherCard: rc, mode: "inviter", token, fallbackReturn: true });
        return;
      }
    }
    openLinkScreen({ token, alias: state.alias, aliasKey: state.aliasKey, card: inviterCard, link: inviteLink(token), fallback: false });
    return;
  }
  if (opened && opened.card) {
    // 이미 이 브라우저에서 확인을 마친 사람(서버 저장이 안 된 경우 등) — 결과를 다시 보여준다
    CUR_INVITER = { token, alias: state.alias, aliasKey: state.aliasKey, card: inviterCard };
    renderResult({ myCard: opened.card, otherCard: inviterCard, mode: "invitee", token, savedOk: false });
    return;
  }
  openInviteScreen(state);
}

/* ------------------------------------------------------------
 * 10) 초대 만들기
 * ------------------------------------------------------------ */
async function submitCreate(e) {
  e.preventDefault();
  hideErr("#create-error");
  let card = null;
  let logDob = "", logTime = "", logTimeUnknown = false, logGender = "", logName = "";
  const useSaved = !!(USER && SAVED && !manualMode);
  if (useSaved) {
    card = cardFromInputs(SAVED.dob, SAVED.time, false);
    logDob = SAVED.dob || ""; logTime = SAVED.time || ""; logGender = SAVED.gender || ""; logName = SAVED.name || "";
  } else {
    const dob = readDob("create");
    if (!dob) { showErr("#create-error", T("errDob")); return; }
    const tm = readTime("create");
    if (tm.invalid) { showErr("#create-error", T("errTime")); return; }
    card = cardFromInputs(dob, tm.time, tm.timeUnknown);
    logDob = dob; logTime = tm.time; logTimeUnknown = tm.timeUnknown;
  }
  if (!card) { showErr("#create-error", T("errMancal")); return; }

  const alias = ($("#create-alias").value || "").trim().slice(0, 20);
  // 검색 히스토리 저장(공통 로거) — 궁합 초대장 만들기(내 사주)
  logSajuSearch({ name: logName || alias, dob: logDob, time: logTime, timeUnknown: logTimeUnknown, gender: logGender, source: "invite", lang: LANG });
  const token = genToken();
  const aliasKey = alias ? "" : pickAliasKey(token);
  const btn = $("#create-submit");
  setBtnBusy(btn, true, T("creating"));

  let saved = false;
  try {
    await setDoc(doc(db, COL, token), {
      v: 1, token, alias, aliasKey, inviterCard: card, status: "pending", createdAt: serverTimestamp()
    });
    saved = true;
  } catch (err) {
    console.warn("invite create save failed:", err && (err.code || err));
    saved = false;
  }
  setBtnBusy(btn, false);

  const link = saved ? inviteLink(token) : offlineInviteLink(card, alias, aliasKey);
  saveSentRecord({ token: saved ? token : "", alias, aliasKey, card, createdAt: Date.now(), link, fallback: !saved });
  openLinkScreen({ token: saved ? token : "", alias, aliasKey, card, link, fallback: !saved });
  if (saved) showToast(T("createdToast"));
}

/* ------------------------------------------------------------
 * 11) 링크 화면 (초대한 사람)
 * ------------------------------------------------------------ */
function openLinkScreen({ token, alias, aliasKey, card, link, fallback }) {
  LINK_STATE = { token, alias, aliasKey, card, link, fallback };
  const input = $("#link-input"); if (input) input.value = link;
  const fb = $("#link-fallback-note"); if (fb) fb.hidden = !fallback;
  const sb = $("#link-status-box"); if (sb) sb.hidden = !!fallback;
  const st = $("#link-status-text");
  if (st && token) { st.textContent = T("linkStatusPending"); st.classList.remove("is-accepted"); }
  const desc = $("#link-desc");
  if (desc) desc.textContent = T("linkDesc");
  showScreen("link");
  if (token) startPolling();
}
function startPolling() {
  stopPolling();
  if (!LINK_STATE || !LINK_STATE.token) return;
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible" && CURRENT_SCREEN === "link") checkLinkStatus(false);
  }, 15000);
}
function stopPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}
async function checkLinkStatus(manual) {
  const st = LINK_STATE;
  if (!st || !st.token) { if (manual) showToast(T("statusStill")); return; }
  const txt = $("#link-status-text");
  try {
    const snap = await getDoc(doc(db, COL, st.token));
    if (!snap.exists()) { if (manual) showToast(T("statusStill")); return; }
    const d = snap.data() || {};
    const invCard = sanitizeCard(d.inviterCard) || st.card;
    const invCardee = sanitizeCard(d.inviteeCard);
    if (d.status === "accepted" && invCardee) {
      if (txt) { txt.textContent = T("linkStatusOpened"); txt.classList.add("is-accepted"); }
      CURRENT_TOKEN = { token: st.token, status: "accepted", alias: st.alias, aliasKey: st.aliasKey, inviterCard: invCard, inviteeCard: invCardee };
      stopPolling();
      renderResult({ myCard: invCard, otherCard: invCardee, mode: "inviter", token: st.token });
      return;
    }
    if (manual) showToast(T("statusStill"));
  } catch (err) {
    console.warn("status check failed:", err && (err.code || err));
    if (manual) showToast(T("statusCheckFail"));
  }
}

/* ------------------------------------------------------------
 * 12) 초대받은 사람 화면
 * ------------------------------------------------------------ */
function openOfflineInvite(inviter) {
  OFF.inviter = inviter;
  openInviteScreen({ token: "", alias: inviter.alias, aliasKey: inviter.aliasKey, inviterCard: inviter.card });
}
function openInviteScreen(state) {
  CUR_INVITER = { token: state.token || "", alias: state.alias || "", aliasKey: state.aliasKey || "", card: state.inviterCard };
  const from = $("#invite-from");
  if (from) from.textContent = T("inviteFromTpl", aliasLabel(CUR_INVITER.alias, CUR_INVITER.aliasKey));
  hideErr("#invite-error");
  renderInviteSavedBar();
  showScreen("invite");
}

async function submitInvite(e) {
  e.preventDefault();
  const st = CUR_INVITER;
  if (!st) return;
  hideErr("#invite-error");
  const dob = readDob("inv");
  if (!dob) { showErr("#invite-error", T("errDob")); return; }
  const tm = readTime("inv");
  if (tm.invalid) { showErr("#invite-error", T("errTime")); return; }
  const card = cardFromInputs(dob, tm.time, tm.timeUnknown);
  if (!card) { showErr("#invite-error", T("errMancal")); return; }

  // 검색 히스토리 저장(공통 로거) — 궁합 초대장을 받은 사람이 내 사주 조회
  logSajuSearch({ name: "", dob, time: tm.time, timeUnknown: tm.timeUnknown, gender: "", source: "invite", lang: LANG });

  const btn = $("#invite-submit");
  setBtnBusy(btn, true, T("inviting"));

  let savedOk = false;
  if (st.token) {
    try {
      await updateDoc(doc(db, COL, st.token), { status: "accepted", inviteeCard: card, acceptedAt: serverTimestamp() });
      savedOk = true;
      if (CURRENT_TOKEN && CURRENT_TOKEN.token === st.token) CURRENT_TOKEN.status = "accepted";
    } catch (err) {
      console.warn("invite accept save failed:", err && (err.code || err));
      savedOk = false;
    }
    recordOpened(st.token, card);
  } else {
    OFF.invitee = card;
  }
  setBtnBusy(btn, false);
  renderResult({ myCard: card, otherCard: st.card, mode: "invitee", token: st.token || "", savedOk });
}

/* ------------------------------------------------------------
 * 13) 결과 카드
 * ------------------------------------------------------------ */
function jaAxisLine(kind, n) {
  if (kind === "p") return n >= 85 ? "すぐ通じ合える性格の相性" : n >= 70 ? "歩み寄ってゆける相性" : n >= 55 ? "努力で近づける相性" : "違いを理解し合える相性";
  if (kind === "w") return n >= 85 ? "財運シナジーの大きい構造" : n >= 75 ? "二人で育てると息づく財運" : n >= 65 ? "無理なく整えていける財運" : "続けて管理すると良くなる財運";
  return n >= 95 ? "六合クラスの最高の引き合い" : n >= 80 ? "テンポの合う心地よい引き合い" : n >= 65 ? "ゆっくり深まっていく親密さ" : "すり合わせで育つドキドキ";
}
function jaElementLine(my, other) {
  const el = other.primaryElement, dS = other.dS;
  const j = ELEMENT_HAN[el] || el;
  if (el === my.lackingElement) return `日主 ${dS}（${j}）— あなたに足りない${j}の気を満たしてくれる`;
  const syn = (E_SYNERGY[my.primaryElement] && E_SYNERGY[my.primaryElement][el]) || 50;
  if (syn >= 85) return `日主 ${dS}（${j}）— あなたの力を後押しする${j}の気`;
  if (syn <= 50) return `日主 ${dS}（${j}）— 少し違う響きだから、学び合える`;
  if (el === my.primaryElement) return `日主 ${dS}（${j}）— 同じ${j}どうし、通じ合える`;
  return `日主 ${dS}（${j}）— バランスよく寄り添っていける`;
}
function balanceLine(my, other, otherName) {
  const myLack = my.lackingElement || "토", theirLack = other.lackingElement || "목";
  const n = Number((other.elementCounts || {})[myLack] || 0);
  const m = Number((my.elementCounts || {})[theirLack] || 0);
  const h1 = ELEMENT_HAN[myLack] || myLack, h2 = ELEMENT_HAN[theirLack] || theirLack;
  const who = otherName || T("otherLabel");
  if (LANG === "ja") {
    let out;
    if (n >= 2) out = `あなたに足りない${h1}の気を、${who}は${n}個もっています。重なると何より心強いご縁です。`;
    else if (n === 1) out = `あなたに足りない${h1}の気を、${who}は1個もっています。お互いの欠けをそっと満たし合えるご縁です。`;
    else out = "違う気をもつ者どうし。重なれば新しい彩りが生まれるご縁です。";
    out += m >= 1 ? ` ${who}に足りない${h2}の気も、あなたが${m}個もっていて自然に補い合えます。` : ` ${who}に足りない${h2}の気は、二人で一緒に育てていきましょう。`;
    return out;
  }
  let out;
  if (n >= 2) out = `내게 부족한 ${myLack}(${h1}) 기운이 ${who}에게 ${n}개 있어요. 함께하면 더없이 든든한 인연이에요.`;
  else if (n === 1) out = `내게 부족한 ${myLack}(${h1}) 기운이 ${who}에게 1개 있어요. 서로의 빈자리를 고이 채워 주는 인연이에요.`;
  else out = "서로 다른 기운을 가진 만큼, 함께하면 새로운 결이 피어나는 인연이에요.";
  out += m >= 1 ? ` ${who}에게 부족한 ${theirLack}(${h2}) 기운도 내가 ${m}개 지니고 있어 서로를 채워 줄 수 있어요.` : ` ${who}에게 부족한 ${theirLack}(${h2}) 기운은 함께 천천히 채워 가면 좋아요.`;
  return out;
}
function gradeText(overall) {
  if (LANG === "ja") {
    return overall >= 85 ? "天の配剤のようなご縁" : overall >= 75 ? "お互いに良い気を渡せる関係" : overall >= 65 ? "重ねるほど深まるご縁" : "違うからこそ学び合えるご縁";
  }
  return overall >= 85 ? "천생연분 같은 인연" : overall >= 75 ? "서로에게 좋은 기운이 되는 사이" : overall >= 65 ? "함께할수록 깊어지는 인연" : "다르기에 배울 점이 많은 인연";
}
function buildReturnLink(token, inviterCard, inviterAlias, inviterAliasKey, inviteeCard) {
  const q = new URLSearchParams();
  if (token) q.set("t", token);
  else {
    q.set("d", b64urlEncode(JSON.stringify(inviterCard)));
    if (inviterAlias) q.set("n", String(inviterAlias));
    if (inviterAliasKey) q.set("k", String(inviterAliasKey));
  }
  q.set("r", b64urlEncode(JSON.stringify(inviteeCard)));
  return `${ORIGIN}/invite/?${q.toString()}`;
}

function renderResult({ myCard, otherCard, mode, token, savedOk, fallbackReturn }) {
  const m = sanitizeCard(myCard), o = sanitizeCard(otherCard);
  if (!m || !o) { showToast(T("errMancal")); return; }
  const compat = computeCompat(m.summary, o.summary);
  const report = compat ? buildReport(m.summary, o.summary, { nickname: "other", gender: "" }, null) : null;
  if (!compat || !report) { showToast(T("errMancal")); return; }

  const myName = T("meLabel");
  const otherName = mode === "invitee" ? aliasLabel(CUR_INVITER && CUR_INVITER.alias, CUR_INVITER && CUR_INVITER.aliasKey) : T("otherLabel");
  const band = compat.overall >= 80 ? "high" : compat.overall >= 65 ? "mid" : "low";
  const pool = QUOTES[LANG][band];
  const h = (m.summary.dS.charCodeAt(0) + o.summary.dS.charCodeAt(0) + compat.overall) % pool.length;
  const quote = pool[h];
  const grade = gradeText(compat.overall);

  const pLine = LANG === "ja" ? jaAxisLine("p", compat.personality) : personalityScoreLabel(compat.personality);
  const wLine = LANG === "ja" ? jaAxisLine("w", compat.wealth) : wealthScoreLabel(compat.wealth);
  const sLine = LANG === "ja" ? jaAxisLine("s", compat.sexual) : sexualScoreLabel(compat.sexual);
  const elLine = LANG === "ja" ? jaElementLine(m.summary, o.summary) : elementLineText(m.summary, o.summary);
  const bal = balanceLine(m.summary, o.summary, otherName);

  let persona;
  if (LANG === "ja") {
    persona = `${otherName}の四柱は 日主 ${o.summary.dS}（${ELEMENT_HAN[o.summary.primaryElement] || ""}）・${TEN_GOD_JA[o.summary.dominantTenGod] || ""} が強めのタイプ。`;
  } else {
    const chips = (report.personaChips || []).slice(0, 3).join(" · ");
    persona = `${otherName}의 사주는 ${report.personaTitle}${chips ? " — " + chips : ""}.`;
  }

  const pendingServer = mode === "invitee" && (token ? (savedOk === false || !CURRENT_TOKEN || CURRENT_TOKEN.status !== "accepted") : true);
  let banner;
  if (mode === "invitee") banner = pendingServer ? T("bannerInviteePending") : T("bannerInvitee");
  else banner = fallbackReturn ? T("bannerInviterReturn") : T("bannerInviter");

  const dotColor = EL_HEX[o.summary.primaryElement] || EL_HEX["토"];
  const cardHtml = `
    <div class="invite-card" id="invite-card">
      <header class="ic-head">
        <span class="ic-kicker">${esc(T("icKicker"))}</span>
        <h2 class="ic-title">${esc(myName)} <span class="ic-heart">♥</span> ${esc(otherName)}</h2>
        <p class="ic-quote">“${esc(quote)}”</p>
      </header>
      <div class="ic-score">
        <div class="ic-ring" style="--p:${compat.overall};"><span class="ic-ring-in">${compat.overall}<small>%</small></span></div>
        <div class="ic-score-txt">
          <b class="ic-grade">${esc(grade)}</b>
          <span class="ic-sentence">${esc(T("scoreSentence"))}</span>
        </div>
      </div>
      <div class="ic-axes">
        <div class="ic-axis"><span class="a-name">${esc(T("axisPersonality"))}</span><b class="a-score">${compat.personality}</b><span class="a-line">${esc(pLine)}</span></div>
        <div class="ic-axis"><span class="a-name">${esc(T("axisWealth"))}</span><b class="a-score">${compat.wealth}</b><span class="a-line">${esc(wLine)}</span></div>
        <div class="ic-axis"><span class="a-name">${esc(T("axisSexual"))}</span><b class="a-score">${compat.sexual}</b><span class="a-line">${esc(sLine)}</span></div>
      </div>
      <p class="ic-element"><span class="ic-dot ${EL_CLASS[o.summary.primaryElement] || "el-earth"}" style="background:${dotColor}"></span><span>${esc(elLine)}</span></p>
      <div class="ic-why">
        <p>${esc(bal)}</p>
        <p class="ic-persona">${esc(persona)}</p>
      </div>
      <p class="ic-brand">${esc(T("icBrand"))}</p>
    </div>`;

  const acts = [];
  acts.push(`<div class="inv-btn-row">
      <button type="button" class="inv-btn inv-btn-primary" data-act="share">📤 ${esc(T("btnShare"))}</button>
      <button type="button" class="inv-btn inv-btn-soft" data-act="download">🖼 ${esc(T("btnDownload"))}</button>
    </div>`);
  if (mode === "invitee" && token) {
    acts.push(`<button type="button" class="inv-btn inv-btn-ghost inv-btn-block" data-act="notify">💌 ${esc(T("btnNotify"))}</button>`);
  }
  if (pendingServer) {
    acts.push(`<button type="button" class="inv-btn inv-btn-primary inv-btn-block" data-act="return">📨 ${esc(T("btnReturn"))}</button>`);
    acts.push(`<p class="inv-hint" style="text-align:center">${esc(T("returnHint"))}</p>`);
  }
  acts.push(`<button type="button" class="inv-btn inv-btn-ghost inv-btn-block" data-act="new">💌 ${esc(T("nextNew"))}</button>`);

  const root = $("#result-root");
  root.innerHTML = `
    ${cardHtml}
    <div class="inv-result-actions">${acts.join("")}</div>
    <p class="inv-disclaimer">${esc(T("resultDisclaimer"))}</p>`;

  const shareText = LANG === "ja"
    ? `「${quote}」 ${myName} × ${otherName} 相性 ${compat.overall}% — 四柱推命マッチ 相性の招待状`
    : `“${quote}” ${myName} × ${otherName} 궁합 ${compat.overall}% — 사주매치 궁합 초대장`;

  let returnLink = "";
  let notifyLink = token ? inviteLink(token) : "";
  if (mode === "invitee" && CUR_INVITER) {
    returnLink = buildReturnLink(CUR_INVITER.token || "", CUR_INVITER.card, CUR_INVITER.alias, CUR_INVITER.aliasKey, m);
    if (!notifyLink) notifyLink = ORIGIN + "/invite/";
  }

  LAST_RESULT = { myName, otherName, compat, quote, shareText, token, mode, returnLink, notifyLink };

  const bannerEl = $("#result-banner");
  if (bannerEl) bannerEl.textContent = banner;
  showScreen("result");

  prepareShareImage("invite-card", {
    element: $("#invite-card"),
    filename: "saju-match-invite-card.png",
    backgroundColor: "#fffdf9",
    delay: 900
  });
}

async function downloadCardImage() {
  const el = $("#invite-card");
  if (!el) return;
  try {
    const canvas = await captureToCanvas(el, "#fffdf9");
    const file = await canvasToShareFile(canvas, "saju-match-invite-card.png");
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = "saju-match-invite-card.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } }, 5000);
    showToast(T("dlDone"));
  } catch (e) {
    console.warn("download failed:", e && (e.message || e));
    showToast(T("dlFail"));
  }
}

async function sharePlain(text, url) {
  try {
    if (navigator.share) {
      await navigator.share({ title: T("icKicker"), text, url });
      return true;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return false;
  }
  const ok = await copyText(url ? `${text}\n${url}` : text);
  showToast(ok ? T("copiedToast") : T("copyFailToast"));
  return ok;
}

function goCreate() {
  try { history.replaceState(null, "", location.pathname); } catch (_) { /* ignore */ }
  updateLangLinks();
  manualMode = false;
  CURRENT_TOKEN = null;
  CUR_INVITER = null;
  LINK_STATE = null;
  LAST_RESULT = null;
  showScreen("create");
  renderCreateAccount();
}

/* ------------------------------------------------------------
 * 14) 두 사람만 열 수 있는 확인 화면
 * ------------------------------------------------------------ */
function openLocked({ token, alias, aliasKey, inviterCard, inviteeCard }) {
  LOCK_STATE = { token, alias, aliasKey, inviterCard, inviteeCard };
  hideErr("#lock-error");
  showScreen("locked");
}
function submitLock(e) {
  e.preventDefault();
  const st = LOCK_STATE;
  if (!st) return;
  hideErr("#lock-error");
  const dob = readDob("lock");
  if (!dob) { showErr("#lock-error", T("errDob")); return; }
  const tm = readTime("lock");
  if (tm.invalid) { showErr("#lock-error", T("errTime")); return; }
  const card = cardFromInputs(dob, tm.time, tm.timeUnknown);
  if (!card) { showErr("#lock-error", T("errMancal")); return; }
  // 검색 히스토리 저장(공통 로거) — 궁합 초대장 확인 화면에서 내 사주 조회
  logSajuSearch({ name: "", dob, time: tm.time, timeUnknown: tm.timeUnknown, gender: "", source: "invite", lang: LANG });
  const key = paljaKey(card);
  const isInviter = key === paljaKey(st.inviterCard);
  const isInvitee = st.inviteeCard && key === paljaKey(st.inviteeCard);
  if (isInviter) {
    const sent = readStore(SENT_KEY);
    if (!sent[st.token]) {
      sent[st.token] = { token: st.token, alias: st.alias || "", aliasKey: st.aliasKey || "", card: st.inviterCard, createdAt: Date.now(), link: inviteLink(st.token) };
      writeStore(SENT_KEY, sent);
    }
    CURRENT_TOKEN = { token: st.token, status: "accepted", alias: st.alias || "", aliasKey: st.aliasKey || "", inviterCard: st.inviterCard, inviteeCard: st.inviteeCard };
    renderResult({ myCard: st.inviterCard, otherCard: st.inviteeCard, mode: "inviter", token: st.token });
  } else if (isInvitee) {
    recordOpened(st.token, card);
    CUR_INVITER = { token: st.token, alias: st.alias || "", aliasKey: st.aliasKey || "", card: st.inviterCard };
    CURRENT_TOKEN = { token: st.token, status: "accepted", alias: st.alias || "", aliasKey: st.aliasKey || "", inviterCard: st.inviterCard, inviteeCard: st.inviteeCard };
    renderResult({ myCard: card, otherCard: st.inviterCard, mode: "invitee", token: st.token, savedOk: true });
  } else {
    showErr("#lock-error", T("lockedErr"));
  }
}

/* ------------------------------------------------------------
 * 15) 내가 보낸 초대장 목록
 * ------------------------------------------------------------ */
async function renderSentList() {
  const wrap = $("#sent-wrap"), list = $("#sent-list");
  if (!wrap || !list) return;
  const m = readStore(SENT_KEY);
  const keys = Object.keys(m).sort((a, b) => (Number(m[b].createdAt) || 0) - (Number(m[a].createdAt) || 0)).slice(0, 8);
  if (!keys.length) { wrap.hidden = true; list.innerHTML = ""; return; }
  wrap.hidden = false;
  list.innerHTML = keys.map(k => {
    const r = m[k];
    const label = aliasLabel(r.alias, r.aliasKey);
    return `<div class="inv-sent-item" data-sent-key="${esc(k)}">
      <div class="inv-sent-main">
        <span class="inv-sent-name">${esc(label)}</span>
        <span class="inv-sent-meta">${esc(formatSentDate(r.createdAt))} · <span class="inv-sent-status" data-sent-status="${esc(k)}">…</span></span>
      </div>
      <button type="button" class="inv-sent-open" data-sent-open="${esc(k)}">${esc(T("sentOpen"))}</button>
    </div>`;
  }).join("");

  keys.forEach(async (k) => {
    const r = m[k];
    const el = list.querySelector(`[data-sent-status="${cssEsc(k)}"]`);
    if (!el) return;
    const item = el.closest(".inv-sent-item");
    if (!r.token || r.fallback) {
      el.textContent = r.fallback ? T("sentFallback") : T("sentPending");
      if (item) item.setAttribute("data-sent-state", r.fallback ? "fallback" : "pending");
      return;
    }
    try {
      const snap = await getDoc(doc(db, COL, r.token));
      if (!snap.exists()) { el.textContent = T("sentNotFound"); return; }
      const d = snap.data() || {};
      if (d.status === "accepted") {
        el.textContent = T("sentAccepted");
        el.classList.add("is-accepted");
        if (item) item.setAttribute("data-sent-state", "accepted");
      } else {
        el.textContent = T("sentPending");
        if (item) item.setAttribute("data-sent-state", "pending");
      }
    } catch (_) {
      el.textContent = T("sentCheckFail");
    }
  });
}

/* ------------------------------------------------------------
 * 16) 이벤트 연결
 * ------------------------------------------------------------ */
function wireEvents() {
  const createForm = $("#create-form");
  if (createForm) createForm.addEventListener("submit", submitCreate);

  const inviteForm = $("#invite-form");
  if (inviteForm) inviteForm.addEventListener("submit", submitInvite);

  const lockForm = $("#lock-form");
  if (lockForm) lockForm.addEventListener("submit", submitLock);

  const manualToggle = $("#create-manual-toggle");
  if (manualToggle) {
    manualToggle.addEventListener("click", () => {
      manualMode = !manualMode;
      renderCreateAccount();
    });
  }

  const inviteSavedUse = $("#invite-saved-use");
  if (inviteSavedUse) {
    inviteSavedUse.addEventListener("click", () => {
      if (!SAVED) return;
      setDob("inv", SAVED.dob);
      const t = $("#inv-time"), c = $("#inv-time-unknown");
      if (t) { t.disabled = false; t.value = SAVED.time || ""; }
      if (c) c.checked = false;
      showToast(T("invSavedFilled"));
    });
  }

  const linkCopy = $("#link-copy-btn");
  if (linkCopy) {
    linkCopy.addEventListener("click", async () => {
      if (!LINK_STATE) return;
      const ok = await copyText(LINK_STATE.link);
      showToast(ok ? T("copiedToast") : T("copyFailToast"));
    });
  }
  const linkShare = $("#link-share-btn");
  if (linkShare) {
    linkShare.addEventListener("click", () => {
      if (!LINK_STATE) return;
      sharePlain(T("linkShareMsg"), LINK_STATE.link);
    });
  }
  const linkRefresh = $("#link-refresh-btn");
  if (linkRefresh) linkRefresh.addEventListener("click", () => checkLinkStatus(true));
  const linkNew = $("#link-new-btn");
  if (linkNew) linkNew.addEventListener("click", goCreate);

  const resultRoot = $("#result-root");
  if (resultRoot) {
    resultRoot.addEventListener("click", async (e) => {
      const t = e.target;
      const btn = (t && t.closest) ? t.closest("[data-act]") : null;
      if (!btn || !LAST_RESULT) return;
      const act = btn.getAttribute("data-act");
      const R = LAST_RESULT;
      if (act === "share") {
        if (btn.dataset.busy === "1") return;
        btn.dataset.busy = "1";
        try {
          const el = $("#invite-card");
          if (!el) return;
          const ok = await shareElement({
            element: el,
            filename: "saju-match-invite-card.png",
            title: T("shareTitle", R.compat.overall),
            text: R.shareText,
            button: btn,
            backgroundColor: "#fffdf9",
            cacheKey: "invite-card",
            url: ORIGIN + "/invite/"
          });
          if (ok) showToast(T("shareToast"));
        } finally {
          btn.dataset.busy = "";
        }
      } else if (act === "download") {
        if (btn.dataset.busy === "1") return;
        btn.dataset.busy = "1";
        try { await downloadCardImage(); } finally { btn.dataset.busy = ""; }
      } else if (act === "notify") {
        await sharePlain(T("notifyMsg"), R.notifyLink || ORIGIN + "/invite/");
      } else if (act === "return") {
        await sharePlain(T("returnMsg"), R.returnLink || "");
      } else if (act === "new") {
        goCreate();
      }
    });
  }

  const sentList = $("#sent-list");
  if (sentList) {
    sentList.addEventListener("click", (e) => {
      const t = e.target;
      const b = (t && t.closest) ? t.closest("[data-sent-open]") : null;
      if (!b) return;
      const k = b.getAttribute("data-sent-open");
      const rec = readStore(SENT_KEY)[k];
      if (!rec) return;
      const item = b.closest(".inv-sent-item");
      const state = item && item.getAttribute("data-sent-state");
      const card = sanitizeCard(rec.card);
      if (!card) return;
      if (rec.token && state === "accepted") {
        location.href = location.pathname + "?t=" + encodeURIComponent(rec.token);
        return;
      }
      if (rec.token) {
        CURRENT_TOKEN = null;
        openLinkScreen({ token: rec.token, alias: rec.alias || "", aliasKey: rec.aliasKey || "", card, link: rec.link || inviteLink(rec.token), fallback: false });
        checkLinkStatus(false);
      } else {
        openLinkScreen({ token: "", alias: rec.alias || "", aliasKey: rec.aliasKey || "", card, link: rec.link, fallback: true });
      }
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && CURRENT_SCREEN === "link") checkLinkStatus(false);
  });
}

/* ------------------------------------------------------------
 * 17) 시작
 * ------------------------------------------------------------ */
function init() {
  applyStaticI18n();
  initDobRow("create");
  initDobRow("inv");
  initDobRow("lock");
  initTime("create");
  initTime("inv");
  initTime("lock");
  wireEvents();

  initAccount().then(u => { if (!authResolved) onAuth(u); }).catch(() => {
    if (!authResolved) { authResolved = true; savedReadyResolve(); }
  });
  onAccountChange(u => { onAuth(u); });

  route();
}

init();
