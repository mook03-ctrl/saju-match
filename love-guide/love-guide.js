/* ============================================================
 * 사주매치 · 「운명의 상대 꼬시기 가이드」/「運命の人を落とす恋愛ガイド」 페이지 (love-guide.js v9)
 *  - 입력(이름·성별·생년월일·시간/모름) → buildLoveGuide() → 네 단계 카드 + 좋아하는 것들 + 요약 카드.
 *  - 계산은 destiny-core(사주 여덟 글자) · saju-noble(evaluateNobleSaju) · love-guide-core 재사용.
 *  - 결과는 URL에 사주 글자(p)만 담는다(생년월일·시각 원문은 담지 않는다). ?lang=ko/ja.
 *  - 카드 이미지 저장(html2canvas) · 공유(웹 공유 API → 링크 복사, saju-share.js 재사용).
 * ============================================================ */

import { paljaFromBirthInputs, paljaString, paljaFromString } from "../destiny/destiny-core.js?v=3";
import { buildLoveGuide } from "./love-guide-core.js?v=10";
import { getSectionMode, isSectionUnlocked, requestNobleUnlock } from "../saju-noble.js?v=23";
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
    pageTitle: "운명의 상대 꼬시기 가이드 — 내 사주로 읽는 인연의 취향·진도·은밀한 전략 | 사주매치",
    pageDesc: "내 사주만 넣으면 운명의 상대의 성향·결정적 시그널·첫 연락·단계별 진도·은밀한 전략까지 카드로. 1~3단계는 가입비 없이 무료, 4단계 은밀한 진도 전략은 Google 로그인으로 무료로 열려요.",
    kicker: "내 사주에 적힌 그 사람",
    h1: "운명의 상대 꼬시기 가이드",
    lead: "내 사주 여덟 글자로 ‘운명의 상대’를 읽어요. 어떤 사람인지, 어떤 순간 잡아야 하는지, 첫 연락부터 마지막 은밀한 전략까지 한눈에.",
    heroSub: "가입비 없음 · Google 로그인 무료 · 결과 링크 공유 · 2027 신년운세 연결",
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
    submit: "꼬시기 가이드 보기",
    googleBtn: "Google로 로그인해 저장된 사주로 보기",
    inputNote: "생년월일·시각은 이 브라우저 안에서 계산에만 쓰여요. 결과 링크에는 사주 글자만 담겨요.",
    errDate: "생년월일을 정확히 입력해 주세요.",
    errTime: "태어난 시간을 4자리(예: 1430)로 입력하거나 ‘시간 모름’을 체크해 주세요.",
    errCalc: "만세력 계산을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
    resultKicker: "내 사주로 읽은 운명의 상대",
    resultTitleName: (n) => `${n} 님의 꼬시기 가이드`,
    resultTitle: "나의 꼬시기 가이드",
    meLine: (palja, dm, star, palace) => `내 사주 ${palja} · 일간 ${dm} · 인연의 별 ${star} · 배우자궁 ${palace}`,
    starLabel: (label, el) => `인연의 별 — ${label} · ${el} 기운`,
    step1Title: "당신의 인연은 이런 사람",
    step1Sub: "인연의 별과 배우자궁(일지)으로 읽은 그 사람",
    whoNature: "성향",
    whoLook: "겉모습·분위기",
    whoJob: "직업 결",
    whoLove: "연애 스타일",
    whoPalace: "배우자궁(일지)",
    whoSin: "인연의 색 — 사주에 함께 놓인 신살",
    likesTitle: "그 사람이 좋아하는 것들",
    likesSub: "취미부터 선물·돈·표현까지 — 짧고 굵게",
    likeHobby: "취미·데이트 취향",
    likeStyle: "연애 스타일 (밀당·고백)",
    likeGift: "선물",
    likeMoney: "돈·쓰는 결",
    likeDesire: "좋아하는 표현 (드러내는 욕구)",
    likePlace: "좋아하는 장소·분위기",
    likeContact: "연락 스타일",
    likeFood: "음식·술자리",
    likeAvoid: "이런 건 싫어해요",
    step2Title: "첫 연락·첫 만남에서 먹히는 말과 방식",
    step2Sub: "마음을 여는 말과 접근법, 그리고 피할 것",
    talkFirstMsg: "첫 연락 예시 문구",
    copyMsg: "복사",
    copiedMsg: "문구를 복사했어요. 그대로 보내 보세요.",
    talkContact: "연락할 때",
    talkFirstMeet: "첫 만남 — 장소와 방식",
    talkTalk: "마음을 여는 말",
    talkAvoid: "피해야 할 것",
    step3Title: "단계별 진도 — 첫 연락에서 손이 닿는 순간까지",
    step3Sub: "각 단계마다 ‘다음으로 가도 되는 신호’ 한 줄",
    stepLabels: ["첫 연락", "첫 만남", "마음이 열리는 타이밍", "손이 닿는 순간"],
    stepSignal: "다음 신호",
    step4Title: "마지막 — 은밀한 진도 전략",
    step4Sub: "밤의 온도·경계·좋아하는 방식 — 은유로만 읽는 은밀한 참고",
    step4Teaser: "밤에 마음을 여는 순간 — 은밀한 3가지 신호",
    step4Open: "🔒 은밀한 진도 전략 펼쳐 보기",
    step4Close: "접기",
    step4AdOpen: "🔓 광고 보고 은밀한 진도 전략 펼쳐 보기",
    step4Loading: "여는 중…",
    step4AdDismissed: "광고를 끝까지 보면 잠금이 풀려요.",
    step4AdUnavailable: "지금은 광고를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.",
    step4LockBtn: "🔓 Google 로그인으로 공략 4단계 무료 해제",
    step4LockNote: "🌙 은밀한 진도 전략 · Google 무료 로그인 후 바로 열람 (+ 무료 인연 매칭)",
    loginTrust: "🔒 비밀번호 입력·저장 없음 · Google 공식 인증만 사용",
    saveKicker: "💞 Google 무료 로그인",
    saveTitle: "이 가이드 저장 + 무료 인연 매칭",
    saveBtn: "💞 Google 무료 로그인 → 내 결과 저장 + 무료 인연 매칭 바로 시작",
    saveTrust: "🔒 비밀번호 입력·저장 없음 · Google 공식 인증만 사용",
    savedDone: "✅ 내 계정에 저장됨",
    savedMatching: "💞 무료 인연 매칭 보기 →",
    logout: "로그아웃",
    loginSavedNow: "Google 로그인 완료 — 내 사주를 계정에 저장했어요.",
    axisInit: "주도성",
    axisReact: "반응·리액션",
    axisNov: "새로운 시도",
    secTemp: "🌙 밤의 온도",
    secBoundary: "🧭 경계",
    secWay: "💫 좋아하는 방식",
    secScene: "🕯 분위기 한 조각",
    secWhisper: "💬 결정적 한마디",
    secCaution: "🛡 조심할 선",
    secNote: "사주 상징으로 풀어낸 은밀한 재미 해석이에요. 모든 것은 말로 확인한 합의 위에서.",
    shareCardLabel: "이미지로 저장·공유할 요약 카드",
    cardTitleName: (n) => `${n} 님의 그 사람`,
    cardTitle: "나의 그 사람",
    cardBadge: "사주매치",
    cardLineLike: "좋아하는 것",
    cardLineMsg: "첫 연락",
    cardLineNight: "밤의 온도",
    cardFootSite: "사주매치 · 운명의 상대 꼬시기 가이드",
    actionSaveImg: "💾 이미지 저장",
    actionShare: "📤 공유하기",
    actionCopyLink: "🔗 결과 링크 복사",
    actionRetry: "↺ 다시 하기",
    shareNote: "‘공유하기’는 휴대폰 공유 창을 열고, 안 되면 링크를 복사해요.",
    hookKicker: "2027 丁未년 · 신년운세",
    hookLine: "2027년, 당신의 사주에 이미 한 사람이 적혀 있습니다",
    hookSub: "그 사람과의 인연이 움직이는 달 — 2027 丁未년 한 해와 12달의 흐름.",
    hookBtn: "2027년 운세 보기 →",
    detailSummary: "자세히 보기 — 사주 근거",
    relatedTitle: "다른 메뉴로 이어 보기",
    rel2027: "2027년 운세",
    rel2027Sub: "丁未년 한 해와 12달의 흐름",
    relMatching: "운명의 사랑 매칭",
    relMatchingSub: "사주 궁합 높은 인연을 카드로",
    relIlju: "나와 찰떡인 사주 TOP 5",
    relIljuSub: "내 사주와 가장 잘 맞는 5가지 유형",
    relDestiny: "운명이 이끄는 여행",
    relDestinySub: "인연이 오는 달과 도시",
    aboutTitle: "읽는 법 · 면책 안내",
    about1: "남성은 재성(정재·편재), 여성은 관성(정관·편관)을 인연의 별로 보고, 일지(배우자궁)의 오행·십성·12운성을 겹쳐 읽어요.",
    about2: "결정적 시그널·좋아하는 것·첫 연락은 인연의 별의 결과 오행, 도화·홍염·역마·화개 같은 신살로 만들어요.",
    about3: "마지막 은밀한 전략은 사이트의 ‘비밀 해석’과 같은 상징 체계를 따르되, 노골적인 표현 없이 은유로만 풀었어요.",
    disclaimer: "사주 해석은 전통 상징 기반 참고·재미 콘텐츠이며, 특정 사람이나 관계를 단정하지 않아요.",
    footHome: "사주매치 홈",
    footQuestions: "운명의 질문",
    footJa: "日本語ページ",
    footPrivacy: "개인정보처리방침",
    footTerms: "이용약관",
    copiedLink: "링크를 복사했어요. 친구에게 보내 보세요.",
    copyFail: "복사가 안 됐어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
    imgSaving: "카드 이미지를 만드는 중…",
    imgSaved: "카드 이미지를 저장했어요.",
    imgFail: "이미지 저장이 안 돼요. 화면을 캡처해 주세요.",
    loginOpening: "Google 로그인 창을 여는 중…",
    loginLoading: "로그인했어요. 저장된 사주를 불러오는 중…",
    loginNoSaved: "저장된 사주 정보가 없어요. 아래에 생년월일을 입력해 주세요.",
    loginFail: "Google 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
    shareHeadName: (n) => `${n} 님의 운명의 상대 꼬시기 가이드`,
    shareHead: "나의 운명의 상대 꼬시기 가이드",
    shareTitle: "운명의 상대 꼬시기 가이드 — 사주매치"
  },
  ja: {
    pageTitle: "運命の人を落とす恋愛ガイド — 四柱で読むご縁の好み・進め方・密やかな作戦 | 四柱推命マッチ",
    pageDesc: "生年月日と時刻を入れるだけで、運命の人の性格・決め手のサイン・最初の連絡・段階ごとの進め方・密やかな作戦までカードで。1〜3ステップは登録料なしで無料、4ステップの密やかな作戦はGoogleログインで無料で開きます。",
    kicker: "自分の四柱に書かれたあの人",
    h1: "運命の人を落とす恋愛ガイド",
    lead: "自分の四柱八字から「運命の人」を読み解きます。どんな人で、どの瞬間に離さないでおくべきか、最初の連絡から最後の密やかな作戦まで一気に。",
    heroSub: "登録料なし · Googleログインで無料 ／ 結果リンクでシェア ／ 2027年の運勢へ",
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
    submit: "恋愛ガイドを見る",
    googleBtn: "Googleでログインして保存した四柱で見る",
    inputNote: "生年月日と時刻はこのブラウザ内の計算にだけ使われます。結果リンクには四柱の文字だけが入ります。",
    errDate: "生年月日を正しく入力してください。",
    errTime: "生まれた時刻を4桁（例：1430）で入力するか、「時刻がわからない」にチェックしてください。",
    errCalc: "暦の計算を読み込めませんでした。しばらくしてからもう一度お試しください。",
    resultKicker: "自分の四柱から読んだ運命の人",
    resultTitleName: (n) => `${n}さんの恋愛ガイド`,
    resultTitle: "私の恋愛ガイド",
    meLine: (palja, dm, star, palace) => `自分の四柱 ${palja} ・日干 ${dm} ・ご縁の星 ${star} ・配偶者宮 ${palace}`,
    starLabel: (label, el) => `ご縁の星 — ${label}・${el} の気`,
    step1Title: "あなたのご縁はこんな人",
    step1Sub: "ご縁の星と配偶者宮（日支）から読むあの人",
    whoNature: "性格",
    whoLook: "外見・雰囲気",
    whoJob: "仕事の傾向",
    whoLove: "恋愛スタイル",
    whoPalace: "配偶者宮（日支）",
    whoSin: "ご縁の色 — 命式に重なる神殺",
    likesTitle: "あの人が好きなもの",
    likesSub: "趣味から贈り物・お金・表現まで — 短くくっきり",
    likeHobby: "趣味・デートの好み",
    likeStyle: "恋愛スタイル（駆け引き・告白）",
    likeGift: "贈り物",
    likeMoney: "お金・使い方",
    likeDesire: "好きな表現（表に出す欲求）",
    likePlace: "好きな場所・雰囲気",
    likeContact: "連絡のスタイル",
    likeFood: "食べ物・お酒の席",
    likeAvoid: "こういうのは苦手",
    step2Title: "最初の連絡・初デートに効く言葉とやり方",
    step2Sub: "心を開く言葉とアプローチ、避けたいこと",
    talkFirstMsg: "最初の連絡の例文",
    copyMsg: "コピー",
    copiedMsg: "文例をコピーしました。そのまま送ってみてください。",
    talkContact: "連絡するとき",
    talkFirstMeet: "初デート — 場所と進め方",
    talkTalk: "心を開く言葉",
    talkAvoid: "避けたいこと",
    step3Title: "段階ごとの進め方 — 最初の連絡から手が触れる瞬間まで",
    step3Sub: "各段階に「次へ進んでいい合図」をひと言",
    stepLabels: ["最初の連絡", "初デート", "心が開くタイミング", "手が触れる瞬間"],
    stepSignal: "次の合図",
    step4Title: "最後 — 密やかな進め方の作戦",
    step4Sub: "夜の温度・境界・好きなやり方 — 比喩だけで読む密やかな参考",
    step4Teaser: "夜に心を開く瞬間 — 秘密の3つのサイン",
    step4Open: "🔒 秘密のステップを開いて見る",
    step4Close: "閉じる",
    step4AdOpen: "🔓 広告を見て秘密のステップを開く",
    step4Loading: "準備中…",
    step4AdDismissed: "広告を最後まで見るとロックが解除されます。",
    step4AdUnavailable: "今は広告を読み込めません。しばらくしてからもう一度お試しください。",
    step4LockBtn: "🔓 Googleログインで作戦ステップ4を無料解除",
    step4LockNote: "🌙 密やかな作戦 · Googleログインですぐ閲覧（＋ 無料ご縁マッチング）",
    loginTrust: "🔒 パスワード入力・保存なし · Google公式認証のみ使用",
    saveKicker: "💞 Googleで無料ログイン",
    saveTitle: "このガイドを保存 ＋ 無料ご縁マッチング",
    saveBtn: "💞 Googleで無料ログイン → 結果を保存 ＋ 無料ご縁マッチング",
    saveTrust: "🔒 パスワード入力・保存なし · Google公式認証のみ使用",
    savedDone: "✅ マイアカウントに保存済み",
    savedMatching: "💞 無料ご縁マッチングを見る →",
    logout: "ログアウト",
    loginSavedNow: "Googleログイン完了 — 自分の四柱をアカウントに保存しました。",
    axisInit: "主導性",
    axisReact: "反応・リアクション",
    axisNov: "新しい試み",
    secTemp: "🌙 夜の温度",
    secBoundary: "🧭 境界",
    secWay: "💫 好きなやり方",
    secScene: "🕯 雰囲気のひと匙",
    secWhisper: "💬 決め手のひと言",
    secCaution: "🛡 気をつけたい一線",
    secNote: "四柱の象徴で読む娯楽の参考コンテンツで、実際の関係を決めつけるものではありません。すべては言葉で確かめた合意の上で。",
    shareCardLabel: "画像で保存・シェアするまとめカード",
    cardTitleName: (n) => `${n}さんのあの人`,
    cardTitle: "私のあの人",
    cardBadge: "四柱推命マッチ",
    cardLineLike: "好きなもの",
    cardLineMsg: "最初の連絡",
    cardLineNight: "夜の温度",
    cardFootSite: "四柱推命マッチ · 運命の人を落とす恋愛ガイド",
    actionSaveImg: "💾 画像で保存",
    actionShare: "📤 シェアする",
    actionCopyLink: "🔗 結果リンクをコピー",
    actionRetry: "↺ もう一度",
    shareNote: "「シェアする」はスマホの共有画面を開き、対応していない端末ではリンクをコピーします。",
    hookKicker: "2027 丁未年・新年の運勢",
    hookLine: "2027年、あなたの四柱にはもう一人が書かれています",
    hookSub: "その人とのご縁が動く月 — 2027 丁未年の一年と12か月の流れ。",
    hookBtn: "2027年の運勢を見る →",
    detailSummary: "くわしく見る — 四柱の根拠",
    relatedTitle: "ほかのメニューも見る",
    rel2027: "2027年の運勢",
    rel2027Sub: "丁未年の一年と12か月の流れ",
    relMatching: "運命の恋マッチング",
    relMatchingSub: "相性のいいご縁をカードで",
    relIlju: "私と相性ぴったりの四柱 TOP 5",
    relIljuSub: "あなたの四柱と最も相性のいい5タイプ",
    relDestiny: "運命が導く旅",
    relDestinySub: "ご縁の月と街",
    aboutTitle: "読み方・免責",
    about1: "男性は財星（正財・偏財）、女性は官星（正官・偏官）をご縁の星とし、日支（配偶者宮）の五行・十神・十二運星を重ねて読みます。",
    about2: "決め手のサイン・好きなもの・最初の連絡は、ご縁の星の結と五行、桃花・紅艶・駅馬・華蓋などの神殺から作ります。",
    about3: "最後の密やかな作戦はサイトの「秘密の解釈」と同じ象徴体系に従い、露骨な表現は使わず比喩だけでまとめています。",
    disclaimer: "四柱推命の解釈は伝統的な象徴体系にもとづく参考・娯楽コンテンツで、特定の人の性格や関係を決めつけるものではありません。",
    footHome: "四柱推命マッチ トップ",
    footQuestions: "運命の質問",
    footJa: "한국어ページ",
    footPrivacy: "プライバシーポリシー",
    footTerms: "利用規約",
    copiedLink: "リンクをコピーしました。友だちに送ってみてください。",
    copyFail: "コピーできませんでした。アドレス欄のURLを長押ししてコピーしてください。",
    imgSaving: "カード画像を作成中…",
    imgSaved: "カード画像を保存しました。",
    imgFail: "画像を保存できませんでした。画面のスクリーンショットをお使いください。",
    loginOpening: "Googleのログイン画面を開いています…",
    loginLoading: "ログインしました。保存した四柱を読み込んでいます…",
    loginNoSaved: "保存された四柱の情報がありません。下に生年月日を入力してください。",
    loginFail: "Googleログインに失敗しました。しばらくしてからもう一度お試しください。",
    shareHeadName: (n) => `${n}さんの運命の人を落とす恋愛ガイド`,
    shareHead: "私の運命の人を落とす恋愛ガイド",
    shareTitle: "運命の人を落とす恋愛ガイド — 四柱推命マッチ"
  }
};
const T = (k) => (I18N[LANG] && I18N[LANG][k] != null ? I18N[LANG][k] : (I18N.ko[k] != null ? I18N.ko[k] : ""));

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
  const el = $("lg-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}
function pad2(n) { return String(n).padStart(2, "0"); }

/* 표시용: 오행 한글 읽기 · 신살 일본어 이름 */
const EL_KO_READ = { "목": "목", "화": "화", "토": "토", "금": "금", "수": "수" };
const SINSAL_JA = {
  "도화살": "桃花", "홍염살": "紅艶殺", "역마살": "駅馬殺", "화개살": "華蓋殺",
  "양인살": "羊刃殺", "괴강살": "魁罡殺", "백호살": "白虎殺", "천을귀인": "天乙貴人",
  "문창귀인": "文昌貴人", "학당귀인": "学堂貴人", "장성살": "将星殺", "반안살": "攀鞍殺"
};
const LIKE_META = [
  { id: "hobby", ico: "🎯", k: "likeHobby" },
  { id: "style", ico: "💕", k: "likeStyle" },
  { id: "gift", ico: "🎁", k: "likeGift" },
  { id: "money", ico: "💰", k: "likeMoney" },
  { id: "desire", ico: "🗣️", k: "likeDesire" },
  { id: "place", ico: "🏠", k: "likePlace" },
  { id: "contact", ico: "📱", k: "likeContact" },
  { id: "food", ico: "🍽️", k: "likeFood" },
  { id: "avoid", ico: "🚫", k: "likeAvoid" }
];

/* ---------- 4) 상태 ---------- */
const LAST_KEY = "sajuLoveGuideLast";
const state = {
  palja: null, gender: "male", name: "",
  dob: "", time: "", timeUnknown: false,
  result: null,
  saved: null /* { palja, gender, name, source } */
};
let loggedIn = false;     // Google 로그인 상태 — 비로그인일 때만 4단계를 블러로 가린다
let loggedInUid = null;
let step4WantOpen = false; // 4단계 잠금 해제 버튼으로 로그인 중 — 로그인 후 렌더에서도 펼쳐 둔다

/* STEP 4 — 은밀한 진도 전략: 기본 접힘 + SAJU_MONETIZATION.sections.loveGuideStep4 게이트 */
const STEP4_SECTION = "loveGuideStep4";
const STEP4_KEY = "love-guide:step4";
let step4Open = false;
let step4Busy = false;
function step4Locked() {
  return getSectionMode(STEP4_SECTION) !== "free" && !isSectionUnlocked(STEP4_SECTION, STEP4_KEY);
}
function step4SoftLocked() {
  return !loggedIn;
}
function updateStep4Ui() {
  const article = $("lg-step-secret");
  const teaser = $("lg-step4-teaser");
  const body = $("lg-step4-body");
  const btn = $("lg-step4-toggle");
  const lock = $("lg-step4-lock");
  if (!article || !body || !btn) return;
  const softLocked = step4Open && step4SoftLocked();
  article.classList.toggle("is-open", step4Open);
  body.classList.toggle("is-locked", softLocked);
  if (lock) lock.hidden = !softLocked;
  if (teaser) teaser.hidden = step4Open;
  body.hidden = !step4Open;
  btn.setAttribute("aria-expanded", step4Open ? "true" : "false");
  btn.disabled = step4Busy;
  btn.classList.toggle("is-loading", step4Busy);
  btn.textContent = step4Busy ? T("step4Loading") : (step4Open ? T("step4Close") : (step4Locked() ? T("step4AdOpen") : T("step4Open")));
}
function trackStep4(eventName, via) {
  try {
    if (typeof window.gtag !== "function") return;
    window.gtag("event", eventName, {
      page_lang: LANG,
      gate_mode: getSectionMode(STEP4_SECTION),
      unlock_via: via || ""
    });
  } catch (_) { /* ignore */ }
}
async function toggleStep4() {
  if (step4Busy) return;
  if (step4Open) {
    step4Open = false;
    updateStep4Ui();
    trackStep4("love_guide_step4_close", "toggle");
    return;
  }
  if (step4Locked()) {
    step4Busy = true;
    updateStep4Ui();
    let res = null;
    try {
      res = await requestNobleUnlock(STEP4_SECTION, STEP4_KEY, {
        title: LANG === "ja" ? "秘密のステップ" : "은밀한 진도 전략",
        heading: LANG === "ja" ? "秘密のステップを準備しています" : "은밀한 진도 전략을 준비하고 있어요",
        desc: LANG === "ja" ? "少し待つと鍵が開きます。" : "잠시만 기다리면 잠금이 풀려요.",
        fallbackSec: 3,
        timeoutMs: 8000
      });
    } catch (_) { res = null; }
    step4Busy = false;
    if (res && res.ok) {
      step4Open = true;
      updateStep4Ui();
      trackStep4("love_guide_step4_open", res.via || "gate");
    } else {
      updateStep4Ui();
      if (res && res.reason === "ad-dismissed") toast(T("step4AdDismissed"));
      else if (res && res.reason === "ad-unavailable") toast(T("step4AdUnavailable"));
    }
    return;
  }
  step4Open = true;
  updateStep4Ui();
  trackStep4("love_guide_step4_open", "free");
}

/* URL: ?p=<사주 글자 6~8>&g=m|f&n=<이름>  (생년월일·시각은 담지 않는다) */
function buildParams({ withLang = false, p = state.palja, g = state.gender, n = state.name } = {}) {
  const q = new URLSearchParams();
  if (p) {
    q.set("p", paljaString(p));
    q.set("g", g === "female" ? "f" : "m");
    if (n) q.set("n", String(n).slice(0, 20));
  }
  if (withLang) q.set("lang", LANG);
  return q.toString();
}
function shareUrl() {
  return `${location.origin}/love-guide/?${buildParams({ withLang: LANG === "ja" })}`;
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
    }
    q.set("lang", l);
    a.setAttribute("href", `${location.pathname}?${q.toString()}`);
    if (l === LANG) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

/* ---------- 5) 폼 ---------- */
function setDayOptions() {
  const mSel = $("lg-dob-m"), dSel = $("lg-dob-d");
  if (!mSel || !dSel) return;
  const mLabel = LANG === "ja" ? "月" : "월";
  let mh = `<option value="">${mLabel}</option>`;
  for (let i = 1; i <= 12; i++) mh += `<option value="${i}">${i}${mLabel}</option>`;
  mSel.innerHTML = mh;
  syncDays();
}
function syncDays() {
  const yEl = $("lg-dob-y"), mSel = $("lg-dob-m"), dSel = $("lg-dob-d");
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
  const y = String($("lg-dob-y").value || "").trim(), m = String($("lg-dob-m").value || "").trim(), d = String($("lg-dob-d").value || "").trim();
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
  if ($("lg-name")) $("lg-name").value = p.name || "";
  if (p.gender === "female") $("lg-g-f").checked = true; else $("lg-g-m").checked = true;
  if (p.dob) {
    const parts = p.dob.split("-");
    $("lg-dob-y").value = parts[0];
    $("lg-dob-m").value = String(Number(parts[1]));
    syncDays();
    $("lg-dob-d").value = String(Number(parts[2]));
  }
  if (p.time) $("lg-time").value = p.time.replace(":", "");
}

function submitForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  const err = $("lg-form-error");
  show(err, false);
  const dob = readDob();
  if (!dob) { err.textContent = T("errDate"); show(err, true); return; }
  const unknown = !!($("lg-time-unknown") && $("lg-time-unknown").checked);
  let time = readTime($("lg-time").value);
  if (!unknown && !time) { err.textContent = T("errTime"); show(err, true); return; }
  if (unknown || !time) time = "12:00";
  let palja = null;
  try { palja = paljaFromBirthInputs(dob, time, { timeUnknown: unknown }); } catch (_) { palja = null; }
  if (!palja) { err.textContent = T("errCalc"); show(err, true); return; }
  state.palja = palja;
  state.gender = ($("lg-g-f") && $("lg-g-f").checked) ? "female" : "male";
  state.name = ($("lg-name").value || "").trim().slice(0, 20);
  logSajuSearch({ name: state.name, dob, time, timeUnknown: unknown, gender: state.gender, source: "love-guide", lang: LANG });
  state.dob = dob; state.time = time; state.timeUnknown = unknown;
  step4Open = false; step4WantOpen = false;
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ palja: paljaString(palja), g: state.gender === "female" ? "f" : "m", n: state.name })); } catch (_) { /* ignore */ }
  runResult({ scroll: true });
}

/* ---------- 6) 결과 계산·렌더 ---------- */
function runResult({ scroll = false } = {}) {
  if (!state.palja) return;
  let r = null;
  try {
    r = buildLoveGuide({ palja: state.palja, gender: state.gender, name: state.name, lang: LANG });
  } catch (e) {
    console.warn("love-guide calc failed:", e);
    r = null;
  }
  if (!r) {
    const err = $("lg-form-error");
    if (err) { err.textContent = T("errCalc"); show(err, true); }
    return;
  }
  state.result = r;
  renderResult();
  show($("lg-result"), true);
  syncUrl();
  updateLangLinks();
  applyI18n();
  if (scroll) {
    const sec = $("lg-result");
    if (sec && sec.scrollIntoView) { try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { sec.scrollIntoView(); } }
  }
}

function meLineOf(r) {
  const isJa = LANG === "ja";
  const paljaText = r.me.tokens.join(" ") + (r.me.timeUnknown ? (isJa ? "（時柱不明）" : " (시주 모름)") : "");
  const dm = isJa ? `${r.me.dS}（${r.me.dayHan}）` : `${r.me.dS}(${r.me.dayHan})`;
  const star = `${r.star.label} · ${r.star.han}`;
  const palace = isJa ? `${r.palace.branch}（${r.palace.han}）` : `${r.palace.branch}(${r.palace.han})`;
  return T("meLine")(paljaText, dm, star, palace);
}

function renderResult() {
  const r = state.result;
  if (!r) return;
  const rt = $("lg-result-title");
  if (rt) rt.textContent = r.name ? T("resultTitleName")(r.name) : T("resultTitle");
  const ml = $("lg-me-line");
  if (ml) ml.textContent = meLineOf(r);
  const sl = $("lg-star-label");
  if (sl) sl.textContent = T("starLabel")(r.star.label, LANG === "ja" ? r.star.han : `${r.star.han}(${EL_KO_READ[r.star.el]})`);
  const se = $("lg-star-el");
  if (se) se.textContent = r.star.elTitle;
  const stg = $("lg-star-tagline");
  if (stg) stg.textContent = r.star.tagline;

  /* STEP 1 */
  const setText = (id, v) => { const el = $(id); if (el) el.textContent = v || ""; };
  setText("lg-who-nature", r.who.nature);
  setText("lg-who-look", r.who.look);
  setText("lg-who-job", r.who.job);
  setText("lg-who-love", r.who.love);
  setText("lg-who-palace", r.who.palace);
  const ex = $("lg-who-extra");
  if (ex) { ex.textContent = r.who.elExtra || ""; ex.hidden = !r.who.elExtra; }
  setText("lg-who-star-note", r.who.starNote);

  const sinWrap = $("lg-sin-wrap"), sinChips = $("lg-sin-chips");
  if (sinWrap && sinChips) {
    if (r.sinKeys.length) {
      sinChips.innerHTML = r.sinKeys.map((k, i) => {
        const nm = LANG === "ja" ? (SINSAL_JA[k] || k) : k;
        return `<div class="lg-sin-item"><span class="lg-sin-name">${esc(nm)}</span><span class="lg-sin-text">${esc(r.sinLines[i] || "")}</span></div>`;
      }).join("");
      sinWrap.hidden = false;
    } else {
      sinChips.innerHTML = "";
      sinWrap.hidden = true;
    }
  }

  /* 한눈에 보는 인연 단서 — 잘 맞는 띠·몇월생·일주 글자 */
  const clues = r.clues;
  if (clues) {
    setText("lg-clues-title", clues.title);
    setText("lg-clues-sub", clues.sub);
    setText("lg-clue-zodiac-label", clues.zodiac.label);
    setText("lg-clue-zodiac-why", clues.zodiac.why);
    const zc = $("lg-clue-zodiac-chips");
    if (zc) zc.innerHTML = clues.zodiac.items.map((z) =>
      `<span class="lg-clue-chip"><b>${esc(z.label)}</b><i>${esc(z.years)}</i></span>`).join("");
    setText("lg-clue-month-label", clues.month.label);
    setText("lg-clue-month-season", clues.month.season);
    setText("lg-clue-month-months", clues.month.months);
    setText("lg-clue-month-why", clues.month.why);
    setText("lg-clue-ilju-label", clues.ilju.label);
    const iljuCharsEl = $("lg-clue-ilju-chars");
    if (iljuCharsEl) iljuCharsEl.innerHTML = clues.ilju.chars.map((c) => `<span class="lg-clue-char">${esc(c.text)}</span>`).join("");
    setText("lg-clue-ilju-why", clues.ilju.why);
    const clueLink = $("lg-clue-ilju-link");
    if (clueLink) {
      clueLink.textContent = clues.ilju.link;
      clueLink.setAttribute("href", LANG === "ja" ? "/manseryeok/?lang=ja" : "/manseryeok/");
    }
  }

  /* STEP 1.5 — 그 사람이 좋아하는 것들 */
  const likesGrid = $("lg-likes-grid");
  if (likesGrid) {
    likesGrid.innerHTML = LIKE_META.map((m) => {
      const item = r.likes.filter((x) => x.id === m.id)[0];
      if (!item) return "";
      const wide = (m.id === "hobby" || m.id === "avoid") ? " lg-like-wide" : "";
      return `<div class="lg-like-card${wide}"><div class="lg-like-head"><span class="lg-like-ico" aria-hidden="true">${m.ico}</span><span class="lg-like-title">${esc(T(m.k))}</span></div><p>${esc(item.text)}</p></div>`;
    }).join("");
  }

  /* 💘 이런 사람이면 당장 잡으셔야 돼요 */
  const grabList = $("lg-grab-list");
  if (grabList && r.grab) {
    setText("lg-grab-title", r.grab.title);
    setText("lg-grab-sub", r.grab.sub);
    setText("lg-grab-tip-label", r.grab.tipLabel);
    setText("lg-grab-tip", r.grab.tip);
    grabList.innerHTML = r.grab.items.map((g) =>
      `<li class="lg-grab-item"><span class="lg-grab-check" aria-hidden="true">✓</span><div class="lg-grab-body"><span class="lg-grab-cat">${esc(g.label)}</span><p class="lg-grab-sig">${esc(g.signal)}</p><p class="lg-grab-why">${esc(g.why)}</p></div></li>`
    ).join("");
  }

  /* STEP 2 */
  setText("lg-talk-firstmsg", r.talk.firstMsg);
  setText("lg-talk-contact", r.talk.contact);
  setText("lg-talk-firstmeet", r.talk.firstMeet);
  setText("lg-talk-talk", r.talk.talk);
  setText("lg-talk-avoid", r.talk.avoid);
  const copyBtn = $("lg-copy-msg");
  if (copyBtn) copyBtn.textContent = T("copyMsg");

  /* STEP 3 — 타임라인 */
  const stepsEl = $("lg-steps");
  if (stepsEl) {
    const labels = T("stepLabels");
    stepsEl.innerHTML = r.steps.map((s, i) => `
      <li class="lg-tl-item">
        <span class="lg-tl-num" aria-hidden="true">${i + 1}</span>
        <div class="lg-tl-body">
          <h4 class="lg-tl-title">${esc(labels[i] || "")}</h4>
          <p class="lg-tl-text">${esc(s.text)}</p>
          <p class="lg-tl-signal"><b>${esc(T("stepSignal"))}</b>${esc(s.signal)}</p>
        </div>
      </li>`).join("");
  }

  /* STEP 4 — 은밀한 진도 전략 */
  const axesEl = $("lg-axes");
  if (axesEl) {
    const aKey = { initiative: "axisInit", reaction: "axisReact", novelty: "axisNov" };
    axesEl.innerHTML = r.secret.axes.map((a) =>
      `<div class="lg-axis"><span class="lg-axis-k">${esc(T(aKey[a.id] || a.id))}</span><span class="lg-axis-v">${esc(a.text)}</span></div>`
    ).join("");
  }
  setText("lg-sec-temp", r.secret.temp);
  setText("lg-sec-boundary", r.secret.boundary);
  setText("lg-sec-way", r.secret.way);
  setText("lg-sec-scene", r.secret.scene);
  setText("lg-sec-whisper", r.secret.whisper);
  setText("lg-sec-caution", r.secret.caution);
  step4Open = step4Open || step4WantOpen;
  step4WantOpen = false;
  step4Busy = false;
  updateStep4Ui();
  renderSaveCta();

  /* 요약 카드(이미지 저장) */
  renderShareCard(r);

  /* 2027 훅 링크 */
  const hook = $("lg-hook");
  if (hook) hook.setAttribute("href", LANG === "ja" ? "/2027/?lang=ja" : "/2027/");

  /* 자세히 보기 */
  const det = $("lg-detail-body");
  if (det) {
    det.innerHTML = `<dl class="lg-detail-rows">${r.detail.rows.map((x) => `<div><dt>${esc(x.k)}</dt><dd>${esc(x.v)}</dd></div>`).join("")}</dl><p class="lg-detail-note">${esc(r.detail.note)}</p>`;
  }
  const detEl = $("lg-detail");
  if (detEl) detEl.open = false;
}

function renderShareCard(r) {
  const shot = $("lg-card-shot");
  if (!shot) return;
  const title = r.name ? T("cardTitleName")(r.name) : T("cardTitle");
  shot.innerHTML = `
    <div class="lg-card-top">
      <span class="lg-card-kicker">${esc(r.share.kicker)}</span>
      <span class="lg-card-badge">${esc(T("cardBadge"))}</span>
    </div>
    <h3 class="lg-card-title">${esc(title)}</h3>
    <p class="lg-card-star">${esc(r.share.starLine)}</p>
    <p class="lg-card-element">${esc(r.share.elementLine)}</p>
    <div class="lg-card-lines">
      <p class="lg-card-line"><b>${esc(T("cardLineLike"))}</b> — ${esc(r.likes.length ? r.likes[0].text : "")}</p>
      <p class="lg-card-line"><b>${esc(T("cardLineMsg"))}</b> — ${esc(r.talk.firstMsg)}</p>
      <p class="lg-card-line"><b>${esc(T("cardLineNight"))}</b> — ${esc(r.secret.temp)}</p>
    </div>
    <div class="lg-card-keys">${(r.share.keys || []).map((k) => `<span class="lg-card-key">#${esc(k)}</span>`).join("")}</div>
    <div class="lg-card-foot">
      <span class="lg-foot-site">${esc(T("cardFootSite"))}</span>
      <span class="lg-foot-titles">${esc(r.share.footer)}</span>
    </div>`;
}

/* ---------- 7) 이미지 저장 · 공유 · 링크 복사 ---------- */
const SHOT_BG = "#fffdf9";
function shareTextOf() {
  const r = state.result;
  if (!r) return shareUrl();
  const head = r.name ? T("shareHeadName")(r.name) : T("shareHead");
  return `${head}\n${r.share.starLine}\n${r.share.elementLine}\n\n${r.share.lines.join("\n")}\n\n${shareUrl()}`;
}
async function saveImage() {
  const shot = $("lg-card-shot");
  if (!shot) return;
  toast(T("imgSaving"));
  try {
    if (typeof html2canvas === "undefined") throw new Error("html2canvas missing");
    shot.classList.add("is-capturing"); /* 캐처 시 카드 그림자(보라 번짐) 제거 */
    let canvas = null;
    try { canvas = await captureToCanvas(shot, SHOT_BG); } finally { shot.classList.remove("is-capturing"); }
    const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
    if (!blob) throw new Error("toBlob failed");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "saju-match-love-guide.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } }, 4000);
    toast(T("imgSaved"));
  } catch (e) {
    console.warn("love-guide image save failed:", e && e.message || e);
    toast(T("imgFail"));
  }
}
async function shareCard(btn) {
  const shot = $("lg-card-shot");
  const r = state.result;
  if (!shot || !r) return;
  shot.classList.add("is-capturing"); /* 캐처 시 카드 그림자(보라 번짐) 제거 */
  try {
    await shareElement({
      element: shot,
      filename: "saju-match-love-guide.png",
      title: T("shareTitle"),
      text: shareTextOf(),
      button: btn,
      backgroundColor: SHOT_BG,
      url: shareUrl()
    }).catch(() => {});
  } finally {
    shot.classList.remove("is-capturing");
  }
  if (btn) {
    const label = T("actionShare");
    setTimeout(() => { try { btn.innerHTML = label; } catch (_) { /* ignore */ } }, 2100);
  }
}
async function copyResultLink() {
  const ok = await copyText(shareUrl());
  toast(ok ? T("copiedLink") : T("copyFail"));
}
async function copyFirstMsg() {
  const r = state.result;
  if (!r) return;
  const ok = await copyText(r.talk.firstMsg);
  toast(ok ? T("copiedMsg") : T("copyFail"));
}

/* ---------- 8) Google 로그인 (account.js · signin-widget.js 재사용 · 저장된 사주는 읽기만) ---------- */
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
  const bar = $("lg-saved");
  if (!bar) return;
  if (!palja) { show(bar, false); state.saved = null; return; }
  state.saved = { palja, gender: gender === "female" ? "female" : "male", name: name || "", source };
  const label = $("lg-saved-label");
  if (label) label.textContent = T(source === "google" ? "savedGoogle" : "savedLast");
  const who = $("lg-saved-name");
  if (who) who.textContent = name ? `${name}${LANG === "ja" ? "さん" : " 님"}` : (source === "google" ? "Google" : (LANG === "ja" ? "前回のデータ" : "지난번 기록"));
  const use = $("lg-saved-use");
  if (use) use.textContent = T("savedUse");
  show(bar, true);
}
/* 결과 직후 자동 저장 + 무료 인연 매칭 배너 (로그인 시 '✅ 내 계정에 저장됨') */
function renderSaveCta() {
  const box = $("lg-save-cta");
  if (!box) return;
  if (!state.result) { show(box, false); return; }
  if (loggedIn) {
    box.innerHTML =
      `<p class="sl-cta-done"><span>${esc(T("savedDone"))}</span><a href="/matching/">${esc(T("savedMatching"))}</a>` +
      `<button type="button" class="sl-logout" data-lg-logout>${esc(T("logout"))}</button></p>`;
  } else {
    box.innerHTML =
      `<p class="sl-cta-kicker">${esc(T("saveKicker"))}</p>` +
      `<p class="sl-cta-title">${esc(T("saveTitle"))}</p>` +
      `<button type="button" class="sl-cta-btn" id="lg-save-cta-btn">${esc(T("saveBtn"))}</button>` +
      `<p class="sl-cta-trust">${esc(T("saveTrust"))}</p>`;
  }
  show(box, true);
}

async function onSignedIn(user, opts = {}) {
  const mod = await getAccount();
  const sameUser = loggedIn && loggedInUid === user.uid;
  loggedIn = true;
  loggedInUid = user.uid;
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
      state.dob = prof.dob; state.time = prof.time; state.timeUnknown = false;
      runResult({ scroll: false });
      const msg = $("lg-login-msg");
      if (msg) show(msg, false);
      return;
    }
  }
  /* 저장된 사주가 없는 새 회원 — '저장' CTA(로그인 → 내 사주 저장)를 직접 눌러 로그인한 경우에만 현재 입력을 계정에 저장한다.
   *  자동 로그인 반영·'저장된 사주로 보기' 버튼·4단계 잠금 해제 로그인에서는 저장하지 않는다(다른 사람 사주로 덮어쓰기 방지). */
  let savedNow = false;
  if (opts.allowSave && state.result && state.dob && state.time && !state.timeUnknown) {
    try {
      savedNow = await mod.saveSavedProfile(user, { name: state.name, gender: state.gender, dob: state.dob, time: state.time });
    } catch (_) { savedNow = false; }
    if (savedNow && state.palja) setSavedBar(state.palja, state.gender, state.name, "google");
  }
  updateStep4Ui();
  renderSaveCta();
  const msg = $("lg-login-msg");
  if (msg) {
    if (savedNow) { msg.textContent = T("loginSavedNow"); show(msg, true); }
    else if (!sameUser) { msg.textContent = T("loginNoSaved"); show(msg, true); }
    else show(msg, false);
  }
}
function onSignedOut() {
  loggedIn = false;
  loggedInUid = null;
  if (state.saved && state.saved.source === "google") {
    const last = loadLastGuest();
    if (last) setSavedBar(last.palja, last.gender, last.name, "last");
    else { state.saved = null; show($("lg-saved"), false); }
  }
  if (state.result) { updateStep4Ui(); renderSaveCta(); }
  const msg = $("lg-login-msg"); if (msg) show(msg, false);
}

/* 로그인 유도 버튼 공통 — GA4 login_cta_click 전송 후 Google 로그인(팝업·필요 시 같은 탭 redirect) */
async function loveGoogleLogin(loc, msgEl, opts = {}) {
  const mod = await getAccount();
  try { mod.trackLoginCta(loc, location.pathname); } catch (_) { /* ignore */ }
  if (msgEl) { msgEl.textContent = T("loginOpening"); show(msgEl, true); }
  const sw = await import("/signin-widget.js?v=4");
  const u = await sw.startGoogleSignIn();
  if (u) {
    if (msgEl) { msgEl.textContent = T("loginLoading"); show(msgEl, true); }
    await onSignedIn(u, opts);
  } else if (msgEl) show(msgEl, false);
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
    const btn = $("lg-google-btn");
    if (btn) {
      btn.addEventListener("click", async () => {
        const msg = $("lg-login-msg");
        try { await loveGoogleLogin("love_form_google_btn", msg); }
        catch (e) { if (msg) { msg.textContent = T("loginFail"); show(msg, true); } }
      });
    }
    /* STEP 4 잠금 해제 · 저장 CTA · 로그아웃 */
    document.addEventListener("click", async (e) => {
      const t = e.target && e.target.closest ? e.target : null;
      if (!t || !t.closest) return;
      const msg = $("lg-login-msg");
      const unlock = t.closest("#lg-step4-unlock");
      if (unlock) {
        if (unlock.disabled) return;
        unlock.disabled = true;
        step4WantOpen = true;
        step4Open = true;
        try { await loveGoogleLogin("love_guide_step4_unlock", msg); }
        catch (_) { if (msg) { msg.textContent = T("loginFail"); show(msg, true); } }
        finally {
          step4WantOpen = false;
          unlock.disabled = false;
          updateStep4Ui();
        }
        return;
      }
      if (t.closest("#lg-save-cta-btn")) {
        const b = $("lg-save-cta-btn"); if (b && b.disabled) return; if (b) b.disabled = true;
        try { await loveGoogleLogin("love_guide_save_cta", msg, { allowSave: true }); }
        catch (_) { if (msg) { msg.textContent = T("loginFail"); show(msg, true); } }
        finally { const b2 = $("lg-save-cta-btn"); if (b2) b2.disabled = false; }
        return;
      }
      if (t.closest("[data-lg-logout]")) {
        e.preventDefault();
        try { const m = await getAccount(); await m.signOutGoogle(); } catch (_) { /* ignore */ }
      }
    });
  } catch (e) {
    console.warn("love-guide login init skipped:", e && (e.message || e));
  }
}

/* ---------- 9) i18n 적용 ---------- */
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
  const brand = $("lg-brand");
  if (brand) { brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/"); brand.setAttribute("lang", LANG); }
  const setHref = (id, href, text) => {
    const el = $(id);
    if (!el) return;
    el.setAttribute("href", href);
    if (text != null) el.textContent = text;
  };
  setHref("lg-foot-home", LANG === "ja" ? "/ja/" : "/", T("footHome"));
  setHref("lg-foot-questions", LANG === "ja" ? "/questions/?lang=ja" : "/questions/", T("footQuestions"));
  setHref("lg-foot-ja", LANG === "ja" ? "/?lang=ko" : "/ja/?lang=ja", T("footJa"));
  setHref("lg-foot-privacy", "/privacy/", T("footPrivacy"));
  setHref("lg-foot-terms", "/terms/", T("footTerms"));
  setHref("lg-rel-2027", LANG === "ja" ? "/2027/?lang=ja" : "/2027/");
  setHref("lg-rel-matching", "/matching/");
  setHref("lg-rel-ilju", LANG === "ja" ? "/ilju/?lang=ja" : "/ilju/");
  setHref("lg-rel-destiny", LANG === "ja" ? "/destiny/?lang=ja" : "/destiny/");
  const hook = $("lg-hook");
  if (hook) hook.setAttribute("href", LANG === "ja" ? "/2027/?lang=ja" : "/2027/");
  if (state.saved) setSavedBar(state.saved.palja, state.saved.gender, state.saved.name, state.saved.source);
  if (state.result) renderResult();
  updateStep4Ui();
  updateLangLinks();
}

/* ---------- 10) 시작 ---------- */
function parseInitialUrl() {
  const q = new URLSearchParams(location.search);
  const p = paljaFromString(q.get("p") || "");
  if (!p) return false;
  state.palja = p;
  state.gender = q.get("g") === "f" ? "female" : "male";
  state.name = String(q.get("n") || "").slice(0, 20);
  return true;
}
function loadLastGuest() {
  try {
    const raw = localStorage.getItem(LAST_KEY);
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

  const form = $("lg-form");
  if (form) form.addEventListener("submit", submitForm);
  const yEl = $("lg-dob-y"), mSel = $("lg-dob-m");
  if (yEl) yEl.addEventListener("input", () => { yEl.value = yEl.value.replace(/[^\d]/g, "").slice(0, 4); syncDays(); });
  if (mSel) mSel.addEventListener("change", syncDays);
  const unk = $("lg-time-unknown");
  if (unk) unk.addEventListener("change", () => {
    const t = $("lg-time");
    if (t) { t.disabled = !!unk.checked; if (unk.checked) t.value = ""; }
  });

  const saveBtn = $("lg-save-img");
  if (saveBtn) saveBtn.addEventListener("click", saveImage);
  const shareBtn = $("lg-share");
  if (shareBtn) shareBtn.addEventListener("click", () => shareCard(shareBtn));
  const copyBtn = $("lg-copy-link");
  if (copyBtn) copyBtn.addEventListener("click", copyResultLink);
  const copyMsgBtn = $("lg-copy-msg");
  if (copyMsgBtn) copyMsgBtn.addEventListener("click", copyFirstMsg);
  const retry = $("lg-retry");
  if (retry) retry.addEventListener("click", () => {
    const card = $("lg-form-card");
    if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
    const n = $("lg-name"); if (n) setTimeout(() => { try { n.focus({ preventScroll: true }); } catch (_) {} }, 420);
  });
  const step4Toggle = $("lg-step4-toggle");
  if (step4Toggle) step4Toggle.addEventListener("click", toggleStep4);
  const savedUse = $("lg-saved-use");
  if (savedUse) savedUse.addEventListener("click", () => {
    if (!state.saved) return;
    state.palja = state.saved.palja;
    state.gender = state.saved.gender;
    state.name = state.saved.name;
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
