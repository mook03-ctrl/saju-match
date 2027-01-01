/* ============================================================
 * 사주매치 · 「상세 만세력」 페이지 (manseryeok.js v1)
 *  - /manseryeok/ : 내 사주를 넣거나 게시판 작성자의 공개 사주 카드(?u=<uid>)로
 *    원국표·십신·십이운성·신살·공망·납음·대운·세운·월운·신강신약·용신을 보여 준다.
 *  - 계산은 manseryeok-calc.js(순수 모듈)에 맡긴다.
 *  - 생년월일은 주소에 담지 않는다. 공유 링크에는 페이지 주소만 담긴다.
 * ============================================================ */

import {
  computeManseryeok, adjustSolarTime, tenGodLabel, elOfChar
} from "./manseryeok-calc.js?v=5";
import {
  ELEMENTS, ELEMENT_HAN, ELEMENT_HAN_JA, ELEMENT_CLASS,
  SINSAL_INFO, DI_SHI_MAP, glossEntry
} from "./manseryeok-data.js?v=6";
import { logSajuSearch } from "/saju-search-log.js?v=1";
import { buildDaYunReadings, buildSeWunReadings } from "./manseryeok-luck-readings.js?v=8";
import { evaluateNobleSaju, renderNobleBlock, setAdultGate, refreshNobleBlocks } from "../saju-noble.js?v=23";
import { renderFortuneStory } from "../saju-story.js?v=16";
import { initShareActions } from "/saju-share.js?v=2";

/* ---------- 1) 언어 ---------- */
const LANG_KEY = "sajuSiteLang";
function detectLang() {
  const q = new URLSearchParams(location.search);
  const ql = q.get("lang");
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

const DISI_JA = {};
Object.values(DI_SHI_MAP).forEach((x) => { if (x.key) DISI_JA[x.key] = x.ja; });
const REL_JA = { "비겁": "比劫", "식상": "食傷", "재성": "財星", "관성": "官星", "인성": "印星" };

const I18N = {
  ko: {
    pageTitle: "내 사주·만세력 — 원국표·대운·세운·내 사주 스토리텔링·내 사주 분석 | 사주 매치",
    kicker: "四柱推命 · 內 四柱 · 萬歲曆",
    h1: "내 사주·만세력",
    lead: "태어난 연·월·일·시로 사주팔자 원국표를 세우고, 십신·십이운성·신살·공망·납음부터 대운·세운·월운, 신강·신약과 용신, 그리고 내 사주 스토리텔링과 내 사주 분석(귀격 등급·고전 세부 해석·비밀 해석·재물 성향 참고)까지 한 번에 펼쳐 보는 내 사주·만세력이에요.",
    heroSub: "가입비 없음 · Google 로그인 무료 · 생년월일은 주소에 담기지 않아요",
    formTitle: "내 사주 넣기",
    nameLabel: "이름",
    namePh: "이름 (선택)",
    genderLabel: "성별",
    male: "남성",
    female: "여성",
    dobLabel: "생년월일 (양력)",
    timeLabel: "태어난 시간 (HHMM · 24시)",
    timePh: "예: 1430",
    timeUnknown: "시간 모름",
    solarLabel: "출생지 기준으로 시각 보정",
    birthplaceLabel: "출생지",
    birthplaceKr: "한국 (서울 127.5°E)",
    birthplaceJp: "일본",
    solarNote: "한국과 일본은 같은 표준시(135°E)를 써요. 보정을 켜면 한국은 서울(127.5°E) 기준 −30분, 일본은 0분으로 맞춰요. 끄면 표준시 그대로 계산해 두 출생지의 결과가 같아요.",
    submit: "만세력 보기",
    inputNote: "생년월일은 양력 기준이에요. 입력한 정보는 이 브라우저 안에서 계산에만 쓰이고, 주소에 생년월일이 담기지 않아요.",
    copyResult: "결과 복사",
    copyLink: "페이지 링크 복사",
    retry: "다시 하기",
    relatedTitle: "다른 메뉴로 이어서 보기",
    relFortune: "오늘의 운세 보기",
    relFortuneSub: "오늘 일진으로 보는 종합·직장·연애·재물·건강 운세",
    relPair: "나와 상대방 궁합 보기",
    relPairSub: "두 사람 사주를 겹쳐 자세히 보기",
    relQuestions: "운명의 질문",
    relQuestionsSub: "사주·궁합·여행 짧은 Q&A 게시판",
    relIlju: "나와 찰떡인 사주 TOP 5",
    relIljuSub: "내 사주와 가장 잘 맞는 5가지 사주 유형",
    aboutTitle: "만세력은 이렇게 읽어요",
    aboutL1: "원국표는 태어난 연·월·일·시 네 기둥이에요. 일주(日柱)의 천간인 일간이 ‘나’를 뜻하고, 그 자리에서 다른 글자와의 관계를 읽어요.",
    aboutL2: "십신·십이운성·신살·공망·납음은 원국의 결을 읽는 보조 열쇠예요. 어려운 용어 옆의 돋보기를 누르면 짧은 설명이 열려요.",
    aboutL3: "신강·신약은 지장간까지 가중해(월지 1.5배) 일간을 돕는 기운(비겁·인성)이 절반을 넘는지로 보고, 용신은 억부(메인)·조후(궁통보감 일간×월지 표)·통관(오행의 다리) 셋으로 나눠 잡아요. 십이신살은 일지 기준이에요.",
    aboutL4: "대운·세운·월운은 10년·1년·1달 단위로 바뀌는 흐름이에요. 대운은 성별과 생년월일을 바탕으로 절기까지의 거리로 시작 시기를 정해요.",
    aboutL5: "태양시 보정은 표준시 경선(135°E)과 출생지 경도의 차이를 시각에 반영하는 것이에요. 한국은 −30분, 일본은 0분이고, 끄면 표준시 그대로 계산해요.",
    disclaimer: "사주 해석은 전통 상징 체계에 기반한 참고·재미용 콘텐츠이며, 사람이나 미래를 단정하지 않아요. 같은 입력에는 늘 같은 답이 나와요.",
    footHome: "사주매치 홈",
    footPrivacy: "개인정보처리방침",
    footTerms: "이용약관",
    glossKicker: "용어 돋보기",
    glossLegend: "용어 돋보기",
    glossAria: "설명 보기",
    close: "닫기",

    errDate: "생년월일을 정확히 입력해 주세요.",
    errFuture: "생년월일은 오늘 이후로 넣을 수 없어요.",
    errTime: "태어난 시간을 4자리(예: 1430)로 입력하거나 ‘시간 모름’을 체크해 주세요.",
    errCalc: "만세력 계산을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",

    solarPreviewOff: (t) => `표준시 기준 ${t} — 보정 없이 계산해요`,
    solarPreviewOn: (t) => `보정 후 ${t}`,
    solarPreviewOnDate: (m, d, t) => `보정 후 ${m}월 ${d}일 ${t}`,
    solarPreviewKr: " (한국 · −30분)",
    solarPreviewJp: " (일본 · 0분)",
    solarPreviewUnknown: "시간 모름 — 시주를 비우고 표준시(정오 기준)로 계산해요",

    resultKicker: "내 사주·만세력",
    resultName: "내 사주·만세력",
    resultNameWith: (n) => `${n} 님의 만세력`,
    metaBirth: (y, m, d, h, mi) => `${y}년 ${m}월 ${d}일 ${h}시 ${String(mi).padStart(2, "0")}분 출생`,
    metaBirthUnknown: (y, m, d) => `${y}년 ${m}월 ${d}일 출생 · 태어난 시간 모름 (시주 비움)`,
    metaPillStandard: "표준시(135°E) 기준",
    metaPillKr: (t) => `한국(서울 127.5°E) −30분 보정 · 보정 후 ${t}`,
    metaPillJp: (t) => `일본 0분 보정 · 보정 후 ${t}`,
    metaPillUnknown: "표준시 · 시간 모름",
    metaPillProfile: "게시판 공개 사주 카드",
    metaProfileLine: "운명의 질문 게시판에 공개한 사주 카드로 본 만세력이에요",

    pillarYear: "년주", pillarMonth: "월주", pillarDay: "일주", pillarTime: "시주",
    lblTenGod: "십신", lblHidden: "지장간", lblDiShi: "십이운성", lblSinsal: "신살",
    lblSinsal12: "십이신살(일지 기준)", lblSinsalEtc: "기타신살",
    lblGongmang: "공망", lblNaYin: "납음", lblUnknown: "모름",
    gongmangNote: (gz, kong) => `일주(${gz}) 기준 공망은 ${kong}. 그 글자가 있는 자리를 ●로 표시했어요.`,
    paljaTitle: "사주팔자 원국표",
    paljaSub: "연·월·일·시 네 기둥 — 일주(일간)가 ‘나’예요. 용어 옆 돋보기를 누르면 짧은 설명이 열려요.",
    gongmangAria: "공망 해당",

    elementDistTitle: "오행 세력",
    elementDistSub: "지장간까지 가중해 본 오행 비율이에요.",
    zeroNote: (els) => `원국 8글자에 없는 오행: ${els}`,

    strengthTitle: "신강·신약",
    verdictStrong: "신강", verdictWeak: "신약",
    verdictStrongJa: "身強", verdictWeakJa: "身弱",
    strengthRatio: "일간을 돕는 기운",
    strengthWeakEnd: "신약", strengthStrongEnd: "신강",

    yongsinTitle: "용신",
    yongMainTag: "메인",
    yongEokbu: "억부용신",
    yongJohu: "조후용신",
    yongTonggwan: "통관용신",
    yongCount: (n) => `원국 ${n}개`,
    heeLabel: "희신",
    giLabel: "기신",

    luckTitle: "대운·세운·월운",
    luckDaYun: "대운",
    luckSeWun: "세운",
    luckWolWun: "월운",
    luckStart: (y, m, d, sy, sm, sd, dir) => `태어난 뒤 ${y}년 ${m}개월 ${d}일째, ${sy}년 ${sm}월 ${sd}일부터 대운이 시작돼요 · ${dir}`,
    luckForward: "순행",
    luckBackward: "역행",
    luckNow: "지금",
    luckAge: (a) => `${a}세`,
    luckAges: (a, b) => `${a}~${b}세`,
    luckYear: (y) => `${y}년`,
    luckMonth: (m) => `${m}월`,
    luckUnknownNote: "태어난 시간을 몰라 정오(12:00) 기준으로 대운 시작 시점을 계산했어요.",
    luckHint: "대운을 누르면 그 10년의 해석 카드와 세운이, 세운을 누르면 그해의 해석과 월운이 바뀌어요.",
    luckUnavailable: "생년월일이 공개되지 않아 이 사람의 대운·세운·월운은 계산하지 않았어요. 원국표와 신강·신약, 용신은 공개된 사주 카드만으로 계산했어요.",
    dyStatusPast: "지나간 시기",
    dyStatusNow: "지금 지나는 대운",
    dyStatusFuture: "다가올 대운",
    dyToneGood: "길한 흐름",
    dyToneNeutral: "무난한 흐름",
    dyToneCaution: "조율 필요",
    dyReadAria: "선택한 대운의 해석",
    dyCellWork: "일 · 커리어",
    dyCellMoney: "돈",
    dyCellPeople: "사람 · 관계",
    dyCellWatch: "피할 것 · 챙길 것",
    dyTipLabel: "실행 팁",
    dyOneThingLabel: "이거 하나만",
    dyLeadSubAria: "앞뒤 5년 구분",
    swReadAria: "선택한 세운의 해석",
    swStatusPast: "지난 세운",
    swStatusNow: "지금 세운",
    swStatusFuture: "다가올 세운",
    swTipLabel: "올해 한 줄",
    swFamilySum: (years) => `이 대운에서 가족이 늘어날 수 있는 해: ${years}`,

    copiedResult: "만세력 요약을 복사했어요.",
    copiedLink: "페이지 링크를 복사했어요. 생년월일은 담기지 않아요.",
    copyFail: "복사가 안 됐어요. 주소창의 주소를 길게 눌러 복사해 주세요.",

    profileLoading: "만세력을 불러오는 중…",
    profileOkBadge: "게시판 공개 사주",
    profileOkSub: "운명의 질문 게시판에 공개한 사주 카드로 만들었어요. 생년월일과 연락처는 보이지 않아요.",
    profileOwn: "내 만세력 보기",
    profileNotFound: "프로필을 찾을 수 없거나 사주 카드를 공개하지 않았어요. 아래에 생년월일을 직접 넣어 만세력을 볼 수 있어요.",
    profileError: "프로필을 불러오지 못했어요. 아래에 생년월일을 직접 넣어 만세력을 볼 수 있어요.",

    savedBadge: "저장된 내 사주",
    savedBadgeAuto: "바로 열었어요",
    savedTitle: "내 만세력",
    savedTitleWith: (n) => `${n} 님의 만세력`,
    savedAutoSub: (meta) => `${meta} · 로그인한 계정에 저장된 사주로 만세력을 바로 열었어요.`,
    savedIdleSub: (meta) => `${meta} · 로그인한 계정에 저장된 사주로 바로 볼 수 있어요.`,
    savedOther: "다른 사주 보기",
    savedUse: "내 사주로 보기"
  },
  ja: {
    pageTitle: "四柱・万年暦 — 命式表・大運・年運・月運・用神 | 四柱推命マッチ",
    kicker: "四柱推命・四柱・万年暦",
    h1: "わたしの四柱・万年暦",
    lead: "生まれた年・月・日・時刻から四柱八字の命式表を立て、十神・十二運星・神殺・空亡・納音から大運・年運・月運、身強・身弱と用神までをまとめて見られる四柱・万年暦です。",
    heroSub: "登録料なし・Googleログインで無料 ／ 生年月日はURLに載りません",
    formTitle: "四柱を入れる",
    nameLabel: "名前",
    namePh: "名前（任意）",
    genderLabel: "性別",
    male: "男性",
    female: "女性",
    dobLabel: "生年月日（西暦）",
    timeLabel: "生まれた時刻（HHMM・24時間）",
    timePh: "例：1430",
    timeUnknown: "時刻がわからない",
    solarLabel: "出生地に合わせて時刻を補正",
    birthplaceLabel: "出生地",
    birthplaceKr: "韓国（ソウル 127.5°E）",
    birthplaceJp: "日本",
    solarNote: "韓国と日本は同じ標準時（135°E）を使います。補正をオンにすると韓国はソウル（127.5°E）基準で−30分、日本は0分に合わせます。オフなら標準時のままで、どちらの出生地も同じ結果になります。",
    submit: "万年暦を見る",
    inputNote: "生年月日は西暦（陽暦）基準です。入力した情報はこのブラウザの中だけで計算に使われ、URLに生年月日は載りません。",
    copyResult: "結果をコピー",
    copyLink: "ページリンクをコピー",
    retry: "もう一度",
    relatedTitle: "ほかのメニューにもどる",
    relFortune: "今日の運勢を見る",
    relFortuneSub: "今日の日辰で見る総合・仕事・恋愛・財・健康の運勢",
    relPair: "お相手との相性を見る",
    relPairSub: "二人の四柱を重ねてくわしく",
    relQuestions: "運命の質問",
    relQuestionsSub: "四柱・相性・旅行の短いQ&A掲示板",
    relIlju: "私と相性ぴったりの四柱 TOP 5",
    relIljuSub: "あなたの四柱と最も相性のいい日柱5選",
    aboutTitle: "万年暦の読み方",
    aboutL1: "命式表は生まれた年・月・日・時刻の四本の柱です。日柱の天干である日干が「自分」を表し、その位置から他の文字との関係を読みます。",
    aboutL2: "通変星・十二運星・神殺・空亡・納音は命式の結び目を読む補助の鍵です。難しい用語の横の虫めがねを押すと短い説明が開きます。",
    aboutL3: "身強・身弱は蔵干まで重みを付けて（月支1.5倍）日干を助ける気（比劫・印星）が半分を超えるかで見て、用神は抑扶（メイン）・調候（窮通宝鑑の日干×月支表）・通関（五行の橋）の三つに分けて取ります。十二神殺は日支基準です。", 
    aboutL4: "大運・年運・月運は十年・一年・一か月ごとに移り変わる流れです。大運は性別と生年月日をもとに、節気までの距離から始まる時期を決めます。",
    aboutL5: "真太陽時の補正は、標準時の経線（135°E）と出生地の経度の差を時刻に反映することです。韓国は−30分、日本は0分で、オフなら標準時のまま計算します。",
    disclaimer: "四柱推命の解釈は伝統的な象徴体系にもとづく参考・娯楽のコンテンツで、人や未来を決めつけるものではありません。同じ入力にはいつも同じ答えが出ます。",
    footHome: "四柱推命マッチ トップ",
    footPrivacy: "プライバシーポリシー",
    footTerms: "利用規約",
    glossKicker: "用語の虫めがね",
    glossLegend: "用語の虫めがね",
    glossAria: "の説明を見る",
    close: "閉じる",

    errDate: "生年月日を正しく入力してください。",
    errFuture: "生年月日は今日より後の日付にできません。",
    errTime: "生まれた時刻を4桁（例：1430）で入力するか、「時刻がわからない」にチェックしてください。",
    errCalc: "暦の計算を読み込めませんでした。しばらくしてからもう一度お試しください。",

    solarPreviewOff: (t) => `標準時 ${t} のまま計算します`,
    solarPreviewOn: (t) => `補正後 ${t}`,
    solarPreviewOnDate: (m, d, t) => `補正後 ${m}月${d}日 ${t}`,
    solarPreviewKr: "（韓国・−30分）",
    solarPreviewJp: "（日本・0分）",
    solarPreviewUnknown: "時刻不明 — 時柱を空け、標準時（正午基準）で計算します",

    resultKicker: "詳細万年暦",
    resultName: "わたしの万年暦",
    resultNameWith: (n) => `${n}さんの万年暦`,
    metaBirth: (y, m, d, h, mi) => `${y}年${m}月${d}日 ${h}時${String(mi).padStart(2, "0")}分生まれ`,
    metaBirthUnknown: (y, m, d) => `${y}年${m}月${d}日生まれ・生まれた時刻不明（時柱なし）`,
    metaPillStandard: "標準時（135°E）基準",
    metaPillKr: (t) => `韓国（ソウル 127.5°E）−30分補正・補正後 ${t}`,
    metaPillJp: (t) => `日本 0分補正・補正後 ${t}`,
    metaPillUnknown: "標準時・時刻不明",
    metaPillProfile: "掲示板の公開四柱カード",
    metaProfileLine: "運命の質問掲示板で公開された四柱カードから見た万年暦です",

    pillarYear: "年柱", pillarMonth: "月柱", pillarDay: "日柱", pillarTime: "時柱",
    lblTenGod: "通変星", lblHidden: "蔵干", lblDiShi: "十二運星", lblSinsal: "神殺",
    lblSinsal12: "十二神殺（日支基準）", lblSinsalEtc: "その他神殺",
    lblGongmang: "空亡", lblNaYin: "納音", lblUnknown: "不明",
    gongmangNote: (gz, kong) => `日柱（${gz}）基準の空亡は${kong}。その文字がある場所を●で示しています。`,
    paljaTitle: "四柱八字の命式表",
    paljaSub: "年・月・日・時の四本の柱 — 日柱（日干）が「自分」です。用語の横の虫めがねを押すと短い説明が開きます。",
    gongmangAria: "空亡に該当",

    elementDistTitle: "五行の力",
    elementDistSub: "蔵干まで重みづけて見た五行の割合です。",
    zeroNote: (els) => `命式の八文字にない五行：${els}`,

    strengthTitle: "身強・身弱",
    strengthRatio: "日干を助ける気",
    strengthWeakEnd: "身弱", strengthStrongEnd: "身強",

    yongsinTitle: "用神",
    yongMainTag: "メイン",
    yongEokbu: "抑扶用神",
    yongJohu: "調候用神",
    yongTonggwan: "通関用神",
    yongCount: (n) => `命式 ${n}個`,
    heeLabel: "喜神",
    giLabel: "忌神",

    luckTitle: "大運・年運・月運",
    luckDaYun: "大運",
    luckSeWun: "年運",
    luckWolWun: "月運",
    luckStart: (y, m, d, sy, sm, sd, dir) => `生まれてから${y}年${m}か月${d}日目、${sy}年${sm}月${sd}日から大運が始まります・${dir}`,
    luckForward: "順行",
    luckBackward: "逆行",
    luckNow: "今",
    luckAge: (a) => `${a}歳`,
    luckAges: (a, b) => `${a}~${b}歳`,
    luckYear: (y) => `${y}年`,
    luckMonth: (m) => `${m}月`,
    luckUnknownNote: "生まれた時刻がわからないため、正午（12:00）基準で大運の始まりを計算しました。",
    luckHint: "大運を押すとその十年の読み解きカードと年運が、年運を押すとその年の読み解きと月運が切り替わります。",
    luckUnavailable: "生年月日が公開されていないため、この方の大運・年運・月運は計算していません。命式表と身強・身弱、用神は公開された四柱カードだけで計算しました。",
    dyStatusPast: "過ぎた時期",
    dyStatusNow: "今の大運",
    dyStatusFuture: "これから来る大運",
    dyToneGood: "追い風",
    dyToneNeutral: "穏やか",
    dyToneCaution: "調整が必要",
    dyReadAria: "選んだ大運の読み解き",
    dyCellWork: "仕事・キャリア",
    dyCellMoney: "お金",
    dyCellPeople: "人・関係",
    dyCellWatch: "避けたいこと・大切にすること",
    dyTipLabel: "実行のヒント",
    dyOneThingLabel: "これだけは",
    dyLeadSubAria: "前後5年の区切り",
    swReadAria: "選んだ年運の読み解き",
    swStatusPast: "過ぎた年運",
    swStatusNow: "今の年運",
    swStatusFuture: "これから来る年運",
    swTipLabel: "今年のひとこと",
    swFamilySum: (years) => `この大運で家族が増えやすい年：${years}`,

    copiedResult: "万年暦のまとめをコピーしました。",
    copiedLink: "ページリンクをコピーしました。生年月日は含まれません。",
    copyFail: "コピーできませんでした。アドレス欄のURLを長押ししてコピーしてください。",

    profileLoading: "万年暦を読み込んでいます…",
    profileOkBadge: "掲示板の公開四柱",
    profileOkSub: "運命の質問掲示板で公開された四柱カードから作りました。生年月日と連絡先は表示されません。",
    profileOwn: "自分の万年暦を見る",
    profileNotFound: "プロフィールが見つからないか、四柱カードが公開されていません。下に生年月日を入れて万年暦を見ることができます。",
    profileError: "プロフィールを読み込めませんでした。下に生年月日を入れて万年暦を見ることができます。",

    savedBadge: "保存された自分の四柱",
    savedBadgeAuto: "すぐ開きました",
    savedTitle: "わたしの万年暦",
    savedTitleWith: (n) => `${n}さんの万年暦`,
    savedAutoSub: (meta) => `${meta}・ログイン中のアカウントに保存された四柱で万年暦をすぐ開きました。`,
    savedIdleSub: (meta) => `${meta}・ログイン中のアカウントに保存された四柱ですぐ見られます。`,
    savedOther: "別の四柱を見る",
    savedUse: "自分の四柱で見る"
  }
};

const T = (key, ...args) => {
  const table = I18N[LANG] || I18N.ko;
  const v = table[key] != null ? table[key] : I18N.ko[key];
  if (typeof v === "function") return v(...args);
  return v != null ? v : "";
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
  const el = $("ms-toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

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
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
  const dayWord = LANG === "ja" ? "日" : "일";
  let html = `<option value="">${dayWord}</option>`;
  for (let i = 1; i <= max; i++) html += `<option value="${i}">${i}${dayWord}</option>`;
  dEl.innerHTML = html;
  if (cur && Number(cur) <= max) dEl.value = cur;
}
function fmtTimeHm(h, mi) {
  const mm = String(mi).padStart(2, "0");
  return LANG === "ja" ? `${h}時${mm}分` : `${h}시 ${mm}분`;
}

function elClass(el) { return ELEMENT_CLASS[el] || ""; }
function elName(el) { return LANG === "ja" ? (ELEMENT_HAN_JA[el] || el) : el; }
function relLabel(rel) { return LANG === "ja" ? (REL_JA[rel] || rel) : rel; }
function diShiLabel(key) { return LANG === "ja" ? (DISI_JA[key] || key) : key; }
function sinsalLabel(key) {
  const info = SINSAL_INFO[key];
  if (!info) return key;
  return LANG === "ja" ? info.ja : info.ko;
}

/* ---------- 3) 상태·URL ---------- */
const state = {
  result: null,
  profile: null,
  dy: 0,
  ln: 0,
  readings: [],
  sewunReadings: [],
  lastFocus: null,
  userAction: false,   // 사용자가 직접 폼을 제출·다시 하기 했는지(로그인 자동 표시보다 우선)
  fromSaved: false     // 지금 결과가 로그인 계정의 저장된 사주로 자동 열린 것인지
};
const LAST_KEY = "sajuManseryeokLast";
function saveLastInput(inp) {
  try { sessionStorage.setItem(LAST_KEY, JSON.stringify(Object.assign({ v: 1, ts: Date.now() }, inp))); } catch (_) { /* ignore */ }
}
function readLastInput() {
  try {
    const raw = sessionStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || d.v !== 1) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.birthDate || "")) return null;
    if (!d.timeUnknown && !/^\d{2}:\d{2}$/.test(d.birthTime || "")) return null;
    return d;
  } catch (_) { return null; }
}
function clearLastInput() {
  try { sessionStorage.removeItem(LAST_KEY); } catch (_) { /* ignore */ }
}
function fillFormFromInput(inp) {
  if (!inp) return;
  if ($("ms-name")) $("ms-name").value = inp.name || "";
  if (inp.gender === "female") $("ms-g-f").checked = true; else $("ms-g-m").checked = true;
  if (inp.birthDate) {
    const [y, m, d] = inp.birthDate.split("-");
    $("ms-dob-y").value = y;
    $("ms-dob-m").value = String(Number(m));
    syncDays($("ms-dob-y"), $("ms-dob-m"), $("ms-dob-d"));
    $("ms-dob-d").value = String(Number(d));
  }
  if (inp.timeUnknown) {
    $("ms-time-unknown").checked = true;
    $("ms-time").value = "";
    $("ms-time").disabled = true;
  } else if (inp.birthTime) {
    $("ms-time-unknown").checked = false;
    $("ms-time").disabled = false;
    $("ms-time").value = String(inp.birthTime).replace(":", "");
  }
  if ($("ms-solar-on")) $("ms-solar-on").checked = !!inp.solarOn;
  if ($("ms-birthplace")) $("ms-birthplace").value = inp.birthplace === "jp" ? "jp" : "kr";
  updateSolarPreview();
}

function paramU() {
  const u = new URLSearchParams(location.search).get("u");
  return u ? String(u).trim().slice(0, 128) : "";
}
function clearProfileParam() {
  try {
    const p = new URLSearchParams();
    if (LANG === "ja") p.set("lang", "ja");
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? `?${qs}` : ""));
  } catch (_) { /* ignore */ }
}
function updateLangLinks() {
  const u = paramU();
  document.querySelectorAll("[data-lang-link]").forEach((a) => {
    const l = a.getAttribute("data-lang-link");
    const p = new URLSearchParams();
    if (u) p.set("u", u);
    p.set("lang", l);
    a.setAttribute("href", `${location.pathname}?${p.toString()}`);
    if (l === LANG) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}
function applyI18n() {
  document.documentElement.lang = LANG;
  document.title = T("pageTitle");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.getAttribute("data-i18n");
    const v = T(k);
    if (v) el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const v = T(el.getAttribute("data-i18n-ph"));
    if (v) el.setAttribute("placeholder", v);
  });
  const brand = $("ms-brand");
  if (brand) {
    brand.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
    brand.setAttribute("lang", LANG);
  }
  const footHome = $("ms-foot-home");
  if (footHome) footHome.setAttribute("href", LANG === "ja" ? "/ja/" : "/");
  const footJa = $("ms-foot-ja");
  if (footJa) {
    footJa.setAttribute("href", LANG === "ja" ? "/" : "/ja/");
    footJa.textContent = LANG === "ja" ? "韓国語ページ" : "日本語ページ";
  }
  const q = $("ms-link-questions");
  if (q) q.setAttribute("href", LANG === "ja" ? "/questions/?lang=ja" : "/questions/");
  const il = $("ms-link-ilju");
  if (il) il.setAttribute("href", LANG === "ja" ? "/ilju/?lang=ja" : "/ilju/");
  const pr = $("ms-link-pair");
  if (pr) pr.setAttribute("href", LANG === "ja" ? "/#pair" : "/#pair");
  updateLangLinks();
}

/* ---------- 4) 용어 돋보기 ---------- */
function glossAttr(key) {
  const g = glossEntry(key, LANG);
  if (!g) return "";
  return `data-gloss="${esc(key)}" aria-label="${esc(g.term)} ${esc(T("glossAria"))}"`;
}
function glossBtn(key, extraClass) {
  const g = glossEntry(key, LANG);
  if (!g) return "";
  return `<button type="button" class="ms-gloss${extraClass ? " " + extraClass : ""}" ${glossAttr(key)}>🔍</button>`;
}
function termBtn(key, text, extraClass) {
  const g = glossEntry(key, LANG);
  const label = text != null ? text : (g ? g.term : key);
  if (!g) return `<span>${esc(label)}</span>`;
  return `<button type="button" class="ms-term${extraClass ? " " + extraClass : ""}" ${glossAttr(key)}>${esc(label)}<span class="ms-q" aria-hidden="true">🔍</span></button>`;
}
function openGloss(key) {
  const entry = glossEntry(key, LANG);
  if (!entry) return;
  state.lastFocus = document.activeElement;
  $("ms-gloss-term").textContent = entry.term;
  $("ms-gloss-body").textContent = entry.desc;
  show($("ms-gloss-backdrop"), true);
  show($("ms-gloss-sheet"), true);
  $("ms-gloss-close").setAttribute("aria-label", T("close"));
  try { $("ms-gloss-close").focus({ preventScroll: true }); } catch (_) { /* ignore */ }
}
function closeGloss() {
  show($("ms-gloss-backdrop"), false);
  show($("ms-gloss-sheet"), false);
  if (state.lastFocus && state.lastFocus.focus) {
    try { state.lastFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
  }
}

/* ---------- 5) 태양시 보정 미리보기 ---------- */
function updateSolarPreview() {
  const box = $("ms-solar-preview");
  if (!box) return;
  const unknown = $("ms-time-unknown").checked;
  if (unknown) {
    box.textContent = T("solarPreviewUnknown");
    box.classList.remove("hidden", "is-raw");
    return;
  }
  const dob = readDob($("ms-dob-y"), $("ms-dob-m"), $("ms-dob-d"));
  const time = readTime($("ms-time").value);
  if (!dob || !time) { box.classList.add("hidden"); return; }
  const [hh, mi] = time.split(":").map(Number);
  if (!$("ms-solar-on").checked) {
    box.textContent = T("solarPreviewOff", fmtTimeHm(hh, mi));
    box.classList.remove("hidden");
    box.classList.add("is-raw");
    return;
  }
  const bp = $("ms-birthplace").value === "jp" ? "jp" : "kr";
  const adj = adjustSolarTime(dob, time, bp);
  if (!adj) { box.classList.add("hidden"); return; }
  const t = fmtTimeHm(adj.hh, adj.mi);
  const head = adj.changedDate ? T("solarPreviewOnDate", adj.m, adj.d, t) : T("solarPreviewOn", t);
  box.textContent = head + (bp === "kr" ? T("solarPreviewKr") : T("solarPreviewJp"));
  box.classList.remove("hidden");
  box.classList.remove("is-raw");
}

/* ---------- 6) 결과 렌더 ---------- */
function currentYear() { return new Date().getFullYear(); }
function currentMonthGz() {
  try {
    if (typeof Solar === "undefined") return "";
    const ec = Solar.fromDate(new Date()).getLunar().getEightChar();
    return ec.getMonthGan() + ec.getMonthZhi();
  } catch (_) { return ""; }
}

function resultTitle(name) {
  return name ? T("resultNameWith", name) : T("resultName");
}

function renderResultHead(result) {
  const meta = result.meta;
  const name = meta.name;
  let line1 = "";
  let pills = "";
  if (meta.mode === "card") {
    line1 = esc(T("metaProfileLine"));
    pills = `<span class="ms-meta-pill">${esc(T("metaPillProfile"))}</span>`;
  } else {
    const [y, m, d] = meta.birthDate.split("-").map(Number);
    if (meta.timeUnknown) {
      line1 = esc(T("metaBirthUnknown", y, m, d));
      pills = `<span class="ms-meta-pill is-muted">${esc(T("metaPillUnknown"))}</span>`;
    } else {
      const [hh, mi] = meta.birthTime.split(":").map(Number);
      line1 = esc(T("metaBirth", y, m, d, hh, mi));
      const s = meta.solar;
      if (s.on && s.adjusted) {
        const adj = s.adjusted;
        const t = fmtTimeHm(adj.hh, adj.mi);
        const txt = adj.changedDate ? T("solarPreviewOnDate", adj.m, adj.d, t) : T("solarPreviewOn", t);
        if (s.birthplace === "kr") pills = `<span class="ms-meta-pill">${esc(T("metaPillKr", txt.replace(/^보정 후 |^補正後 /, "")))}</span>`;
        else pills = `<span class="ms-meta-pill">${esc(T("metaPillJp", txt.replace(/^보정 후 |^補正後 /, "")))}</span>`;
      } else {
        pills = `<span class="ms-meta-pill is-muted">${esc(T("metaPillStandard"))}</span>`;
      }
    }
  }
  const head = $("ms-result-head");
  head.innerHTML = `
    <p class="ms-result-kicker">${esc(T("resultKicker"))}</p>
    <h2 class="ms-result-name">${esc(resultTitle(name))}</h2>
    <div class="ms-result-meta"><span>${line1}</span>${pills}</div>`;
}

function renderPalja(result) {
  const box = $("ms-palja-card");
  const p = result.pillars;
  const pillarLabels = { year: "pillarYear", month: "pillarMonth", day: "pillarDay", time: "pillarTime" };
  const pillarsByKey = {};
  p.forEach((x) => { pillarsByKey[x.key] = x; });
  // 원국표 네 기둥은 왼쪽부터 시주 · 일주 · 월주 · 년주 순으로 보여 준다.
  const PILLAR_ORDER = ["time", "day", "month", "year"];
  const cellsHtml = PILLAR_ORDER.map((key) => pillarsByKey[key]).filter(Boolean).map((pillar) => {
    const headLabel = T(pillarLabels[pillar.key]);
    if (pillar.empty) {
      return `<div class="ms-pillar is-empty">
        <div class="ms-pillar-head">${esc(headLabel)}</div>
        <div class="ms-hanja is-empty">–</div>
        <div class="ms-none">${esc(T("lblUnknown"))}</div>
      </div>`;
    }
    // 내부 계산 배열은 정기→중기→여기 순, 화면에는 국내 통설대로 여기→중기→정기 순(위→아래)으로 보여 준다.
    const hiddenHtml = [...pillar.hidden].reverse().map((h) =>
      `<span class="ms-hidden-row"><span class="ms-h-char ${elClass(h.el)}">${esc(h.char)}</span>${termBtn("tg_" + h.tenGod, tenGodLabel(h.tenGod, LANG))}</span>`
    ).join("");
    const sinsalChips = (keys) => (keys && keys.length
      ? keys.map((k) => termBtn("ss_" + k, sinsalLabel(k), "ms-sinsal-chip")).join("")
      : `<span class="ms-none">–</span>`);
    const sinsal12Html = sinsalChips(pillar.sinsal12 || (pillar.sinsal || []).filter((k) => SINSAL_INFO[k] && SINSAL_INFO[k].group === "12"));
    const sinsalEtcHtml = sinsalChips(pillar.sinsalEtc || (pillar.sinsal || []).filter((k) => !(SINSAL_INFO[k] && SINSAL_INFO[k].group === "12")));
    const gong = pillar.isGongmang
      ? `<span class="ms-gongmang-dot" aria-label="${esc(T("gongmangAria"))}">●</span>`
      : `<span class="ms-gongmang-dash">–</span>`;
    const naYin = LANG === "ja" ? pillar.naYin.han : pillar.naYin.ko;
    return `<div class="ms-pillar${pillar.key === "day" ? " is-day" : ""}">
      <div class="ms-pillar-head">${esc(headLabel)}</div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblTenGod"))}</span>${termBtn("tg_" + pillar.stemTenGodKey, tenGodLabel(pillar.stemTenGodKey, LANG))}</div>
      <div class="ms-hanja is-stem ${elClass(pillar.stemEl)}">${esc(pillar.stem)}</div>
      <div class="ms-hanja ${elClass(pillar.branchEl)}">${esc(pillar.branch)}</div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblHidden"))}</span><div class="ms-hiddens">${hiddenHtml}</div></div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblDiShi"))}</span>${termBtn("ds_" + pillar.diShiKey, diShiLabel(pillar.diShiKey))}</div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblSinsal12"))}</span><div class="ms-sinsals">${sinsal12Html}</div></div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblSinsalEtc"))}</span><div class="ms-sinsals">${sinsalEtcHtml}</div></div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblGongmang"))}</span>${gong}</div>
      <div class="ms-cell"><span class="ms-cap">${esc(T("lblNaYin"))}</span><div class="ms-nayin">${esc(naYin)}</div></div>
    </div>`;
  }).join("");

  const dayPillar = pillarsByKey.day;
  const dayGz = dayPillar.stem + dayPillar.branch;
  const kong = result.dayXunKong.join("");
  const bars = ELEMENTS.map((e) => {
    const pct = result.elementPcts[e] || 0;
    const color = { "목": "var(--wood)", "화": "var(--fire)", "토": "var(--earth)", "금": "var(--metal)", "수": "var(--water)" }[e];
    return `<div class="ms-el-row">
      <span class="ms-el-name ${elClass(e)}">${esc(elName(e))}</span>
      <span class="ms-el-bg"><span class="ms-el-fill${e === "금" ? " is-metal" : ""}" style="width:${pct}%;background:${color}"></span></span>
      <span class="ms-el-num">${pct}%</span>
    </div>`;
  }).join("");
  const zeros = ELEMENTS.filter((e) => (result.elementScores[e] || 0) === 0);
  const zeroHtml = zeros.length ? `<p class="ms-zero-note">${esc(T("zeroNote", zeros.map((e) => `${ELEMENT_HAN[e]}(${elName(e)})`).join(" · ")))}</p>` : "";

  box.innerHTML = `
    <h3 class="ms-h3">${esc(T("paljaTitle"))} ${glossBtn("g_palja")}</h3>
    <p class="ms-card-sub">${esc(T("paljaSub"))}</p>
    <div class="ms-palja-grid">${cellsHtml}</div>
    <p class="ms-note">${esc(T("gongmangNote", dayGz, kong))}</p>
    <p class="ms-gloss-legend"><span class="ms-gloss-legend-title">${esc(T("glossLegend"))}</span>${["g_sipjin", "g_disi", "g_sinsal", "g_gongmang", "g_nabyeom", "g_jijanggan"].map((k) => {
      const g = glossEntry(k, LANG);
      return g ? `<button type="button" class="ms-gloss-chip" ${glossAttr(k)}>${esc(g.term)}<span aria-hidden="true">🔍</span></button>` : "";
    }).join("")}</p>
    <div class="ms-el-bars">
      <h4 class="ms-h4">${esc(T("elementDistTitle"))} ${glossBtn("g_sipjin")}</h4>
      <p class="ms-card-sub">${esc(T("elementDistSub"))}</p>
      ${bars}
      ${zeroHtml}
    </div>`;
}

function renderStrength(result) {
  const box = $("ms-strength-card");
  const s = result.strength;
  const isStrong = s.label === "신강";
  const vLabel = LANG === "ja" ? (isStrong ? T("verdictStrongJa") : T("verdictWeakJa")) : (isStrong ? T("verdictStrong") : T("verdictWeak"));
  const reasons = (s.reasons[LANG] || s.reasons.ko).map((r) => `<li>${esc(r)}</li>`).join("");
  box.innerHTML = `
    <h3 class="ms-h3">${esc(T("strengthTitle"))} ${glossBtn("g_singang")} ${glossBtn("g_sinyak")}</h3>
    <div class="ms-strength-head">
      <span class="ms-verdict ${isStrong ? "is-strong" : "is-weak"}">${esc(vLabel)} <small>${s.ratioPct}%</small></span>
      <span class="ms-strength-ratio">${esc(T("strengthRatio"))} <b>${s.ratioPct}%</b></span>
    </div>
    <div class="ms-strength-bar ${isStrong ? "is-strong" : "is-weak"}"><span style="width:${Math.max(2, Math.min(100, s.ratioPct))}%"></span></div>
    <div class="ms-strength-scale"><span>${esc(T("strengthWeakEnd"))} 0%</span><span>50%</span><span>${esc(T("strengthStrongEnd"))} 100%</span></div>
    <ul class="ms-reason-list">${reasons}</ul>`;
}

function renderYongsin(result) {
  const box = $("ms-yongsin-card");
  const y = result.yongsin;
  const eb = y.eokbu, jh = y.johu, tg = y.tonggwan, hee = y.hee, gi = y.gi;
  const eokbuReason = eb.reason[LANG] || eb.reason.ko;
  const johuReason = jh.reason[LANG] || jh.reason.ko;
  const tongReason = tg.reason[LANG] || tg.reason.ko;
  const heeGiReason = y.heeGiReason[LANG] || y.heeGiReason.ko;
  const jhCount = result.charCounts ? (result.charCounts[jh.element] || 0) : 0;
  const tgElHtml = tg.element
    ? `<div class="ms-yong-el"><span class="ms-yong-han ${elClass(tg.element)}">${ELEMENT_HAN[tg.element]}</span><span class="ms-yong-name">${esc(elName(tg.element))}</span></div>`
    : `<div class="ms-yong-el"><span class="ms-yong-han">–</span></div>`;
  box.innerHTML = `
    <h3 class="ms-h3">${esc(T("yongsinTitle"))}</h3>
    <div class="ms-yong-main">
      <span class="ms-yong-tag">${esc(T("yongMainTag"))}</span>
      <h4 class="ms-h4">${esc(T("yongEokbu"))} ${glossBtn("g_eokbu")}</h4>
      <div class="ms-yong-el">
        <span class="ms-yong-han ${elClass(eb.element)}">${ELEMENT_HAN[eb.element]}</span>
        <span class="ms-yong-name">${esc(relLabel(eb.relation))} · ${esc(elName(eb.element))}</span>
      </div>
      <p class="ms-yong-why">${esc(eokbuReason)}</p>
    </div>
    <div class="ms-yong-sub-grid">
      <div class="ms-yong-box">
        <h4>${esc(T("yongJohu"))} ${glossBtn("g_johu")}</h4>
        <div class="ms-yong-el">
          <span class="ms-yong-han ${elClass(jh.element)}">${ELEMENT_HAN[jh.element]}</span>
          <span class="ms-yong-name">${esc(elName(jh.element))}</span>
          <span class="ms-yong-count">${esc(T("yongCount", jhCount))}</span>
        </div>
        <p class="ms-yong-why">${esc(johuReason)}</p>
      </div>
      <div class="ms-yong-box${tg.element ? "" : " is-empty"}">
        <h4>${esc(T("yongTonggwan"))} ${glossBtn("g_tonggwan")}</h4>
        ${tgElHtml}
        <p class="ms-yong-why">${esc(tongReason)}</p>
      </div>
    </div>
    <div class="ms-hee-gi">
      <div class="ms-hee-gi-item">
        <span class="ms-hee-gi-label">${esc(T("heeLabel"))} ${glossBtn("g_hee")}</span>
        <span class="ms-hee-gi-val"><span class="ms-hee-el ${elClass(hee.element)}">${ELEMENT_HAN[hee.element]}</span>${esc(relLabel(hee.relation))} · ${esc(elName(hee.element))}</span>
      </div>
      <div class="ms-hee-gi-item">
        <span class="ms-hee-gi-label">${esc(T("giLabel"))} ${glossBtn("g_gi")}</span>
        <span class="ms-hee-gi-val"><span class="ms-hee-el ${elClass(gi.element)}">${ELEMENT_HAN[gi.element]}</span>${esc(relLabel(gi.relation))} · ${esc(elName(gi.element))}</span>
      </div>
    </div>
    <p class="ms-hee-gi-reason">${esc(heeGiReason)}</p>`;
}

function renderLuckSection(result) {
  const box = $("ms-luck-card");
  if (!result.luck) {
    box.innerHTML = `
      <h3 class="ms-h3">${esc(T("luckTitle"))} ${glossBtn("g_daewun")}</h3>
      <div class="ms-luck-unavailable">${esc(T("luckUnavailable"))}</div>`;
    return;
  }
  const luck = result.luck;
  const st = luck.start;
  const dir = luck.forward ? T("luckForward") : T("luckBackward");
  const startText = T("luckStart", st.years, st.months, st.days, st.solarY, st.solarM, st.solarD, dir);
  box.innerHTML = `
    <h3 class="ms-h3">${esc(T("luckTitle"))} ${glossBtn("g_daewun")}</h3>
    <p class="ms-luck-start">${esc(startText)}</p>
    <div class="ms-luck-block">
      <h4 class="ms-h4">${esc(T("luckDaYun"))} ${glossBtn("g_daewun")}</h4>
      <div class="ms-luck-grid" id="ms-dayun-grid"></div>
      <div class="ms-dayun-reading" id="ms-dayun-reading" role="region" aria-live="polite" aria-label="${esc(T("dyReadAria"))}"></div>
    </div>
    <div class="ms-luck-block">
      <h4 class="ms-h4">${esc(T("luckSeWun"))} ${glossBtn("g_sewun")}</h4>
      <div class="ms-luck-grid" id="ms-sewun-grid"></div>
      <div class="ms-sewun-family-sum" id="ms-sewun-family-sum"></div>
      <div class="ms-sewun-reading" id="ms-sewun-reading" role="region" aria-live="polite" aria-label="${esc(T("swReadAria"))}"></div>
    </div>
    <div class="ms-luck-block">
      <h4 class="ms-h4">${esc(T("luckWolWun"))} ${glossBtn("g_wolwun")}</h4>
      <div class="ms-luck-grid" id="ms-wolwun-grid"></div>
    </div>
    ${result.meta.timeUnknown ? `<p class="ms-luck-note">${esc(T("luckUnknownNote"))}</p>` : ""}
    <p class="ms-luck-note">${esc(T("luckHint"))}</p>`;
  // 대운별 해석(2~4문장·키워드·톤) — 대운 산출 결과는 그대로 읽고 해석 층만 더한다.
  const thisYear = currentYear();
  state.readings = buildDaYunReadings(result, { lang: LANG, currentYear: thisYear });
  state.sewunReadings = buildSeWunReadings(result, { lang: LANG, currentYear: thisYear });
  // 처음 선택: 지금 해에 해당하는 대운·세운
  let dy = luck.daYun.findIndex((d) => d.startYear <= thisYear && d.endYear >= thisYear);
  if (dy < 0) dy = thisYear < luck.daYun[0].startYear ? 0 : luck.daYun.length - 1;
  state.dy = dy;
  const lns = luck.daYun[dy].liuNian;
  let ln = lns.findIndex((n) => n.year === thisYear);
  if (ln < 0) ln = 0;
  state.ln = ln;
  renderLuckGrids();
}

function luckChipHtml(dataAttr, value, cls, inner, current) {
  return `<button type="button" class="ms-luck-chip${cls ? " " + cls : ""}" ${dataAttr}="${value}">
    ${current ? `<span class="ms-luck-now">${esc(T("luckNow"))}</span>` : ""}${inner}</button>`;
}

function renderLuckGrids() {
  if (!state.result || !state.result.luck) return;
  const luck = state.result.luck;
  const thisYear = currentYear();
  const thisMonthGz = currentMonthGz();

  const dayunGrid = $("ms-dayun-grid");
  if (dayunGrid) {
    dayunGrid.innerHTML = luck.daYun.map((d, i) => {
      const cur = d.startYear <= thisYear && d.endYear >= thisYear;
      const past = d.endYear < thisYear;
      const rd = state.readings && state.readings[i];
      const inner = `
        <span class="ms-luck-age">${esc(T("luckAges", d.startAge, d.endAge))}</span>
        <b class="ms-luck-gz">${esc(d.gz)}</b>
        <span class="ms-luck-yr">${d.startYear}~${d.endYear}</span>
        <span class="ms-luck-tg">${esc(tenGodLabel(d.gan, LANG))}·${esc(tenGodLabel(d.zhi, LANG))}</span>${rd && rd.headline ? `
        <span class="ms-luck-kw">${esc(rd.headline)}</span>` : ""}`;
      return luckChipHtml("data-dy", i, `${i === state.dy ? "is-selected" : ""}${cur ? " is-current" : ""}${past ? " is-past" : ""}`, inner, cur);
    }).join("");
  }

  const curDy = luck.daYun[state.dy];
  if (!curDy) return;
  const sewunGrid = $("ms-sewun-grid");
  if (sewunGrid) {
    sewunGrid.innerHTML = curDy.liuNian.map((n, i) => {
      const cur = n.year === thisYear;
      const srd = state.sewunReadings && state.sewunReadings[state.dy] && state.sewunReadings[state.dy][i];
      const famIco = srd && srd.family && srd.family.level === "strong" ? `<span class="ms-luck-fam" aria-hidden="true">👨‍👩‍👧</span>` : "";
      const inner = `
        <span class="ms-luck-age">${esc(T("luckYear", n.year))}${famIco}</span>
        <b class="ms-luck-gz">${esc(n.gz)}</b>
        <span class="ms-luck-yr">${esc(T("luckAge", n.age))}</span>
        <span class="ms-luck-tg">${esc(tenGodLabel(n.gan, LANG))}·${esc(tenGodLabel(n.zhi, LANG))}</span>`;
      return luckChipHtml("data-ln", i, `${i === state.ln ? "is-selected" : ""}${cur ? " is-current" : ""}`, inner, cur);
    }).join("");
  }
  const famSum = $("ms-sewun-family-sum");
  if (famSum) {
    const famYears = curDy.liuNian.filter((n2, i2) => {
      if (n2.year < thisYear) return false;
      const rr = state.sewunReadings && state.sewunReadings[state.dy] && state.sewunReadings[state.dy][i2];
      return rr && rr.family && rr.family.level === "strong";
    }).map((n2) => String(n2.year));
    famSum.innerHTML = famYears.length
      ? `<span class="ms-sewun-family-sum-ico" aria-hidden="true">👨‍👩‍👧</span>${esc(T("swFamilySum", famYears.join(LANG === "ja" ? "・" : " · ")))}`
      : "";
  }

  const curLn = curDy.liuNian[state.ln];
  if (!curLn) return;
  const wolwunGrid = $("ms-wolwun-grid");
  if (wolwunGrid) {
    wolwunGrid.innerHTML = curLn.months.map((m, i) => {
      const cur = curLn.year === thisYear && thisMonthGz && m.gz === thisMonthGz;
      const inner = `
        <span class="ms-luck-age">${esc(T("luckMonth", m.month))}</span>
        <b class="ms-luck-gz">${esc(m.gz)}</b>
        <span class="ms-luck-tg">${esc(tenGodLabel(m.gan, LANG))}·${esc(tenGodLabel(m.zhi, LANG))}</span>`;
      return luckChipHtml("data-lm", i, `${cur ? "is-current" : ""}`, inner, cur);
    }).join("");
  }
  renderDaYunReading();
  renderSeWunReading();
}

/* 선택한 세운의 해석 카드 (세운 칩 아래) — 한 줄 헤드라인 + 2~3문장 */
function renderSeWunReading() {
  const box = $("ms-sewun-reading");
  if (!box) return;
  const rd = state.sewunReadings && state.sewunReadings[state.dy] && state.sewunReadings[state.dy][state.ln];
  if (!rd) { box.innerHTML = ""; return; }
  const statusKey = rd.status === "past" ? "swStatusPast" : rd.status === "now" ? "swStatusNow" : "swStatusFuture";
  const toneKey = rd.tone === "good" ? "dyToneGood" : rd.tone === "caution" ? "dyToneCaution" : "dyToneNeutral";
  const kws = (rd.keywords || []).map((k) => `<span class="ms-dy-kw">#${esc(k)}</span>`).join("");
  const body = (rd.sentences || []).map((s, i) => `<p class="${i === 0 ? "ms-dy-lead" : "ms-dy-line"}">${esc(s)}</p>`).join("");
  const fam = rd.family && rd.family.level !== "none"
    ? `<div class="ms-sw-family is-${rd.family.level}"><span class="ms-sw-family-badge">${esc(rd.family.badge)}</span><span class="ms-sw-family-text">${esc(rd.family.text)}</span></div>`
    : "";
  const tip = rd.tip
    ? `<p class="ms-dy-tip ms-sw-tip"><span class="ms-dy-tip-label">${esc(T("swTipLabel"))}</span><span class="ms-dy-tip-text">${esc(rd.tip)}</span></p>`
    : "";
  const gloss = ["g_sewun", "g_yongsin", "g_hee", "g_gi"].map((k) => {
    const g = glossEntry(k, LANG);
    return g ? `<button type="button" class="ms-gloss-chip" ${glossAttr(k)}>${esc(g.term)}<span aria-hidden="true">🔍</span></button>` : "";
  }).join("");
  box.innerHTML = `
    <div class="ms-dy-card ms-sw-card tone-${rd.tone} is-${rd.status}">
      <div class="ms-dy-top">
        <span class="ms-dy-status is-${rd.status}">${esc(T(statusKey))}</span>
        <span class="ms-dy-range">${esc(T("luckYear", rd.year))} · ${esc(T("luckAge", rd.age))}</span>
        <span class="ms-dy-tone is-${rd.tone}">${esc(T(toneKey))}</span>
      </div>
      <div class="ms-dy-title">
        <span class="ms-dy-gz">${esc(rd.gz)}</span>
        <span class="ms-dy-headline">${esc(rd.headline)}</span>
        <span class="ms-dy-gods">${LANG === "ja" ? "天干" : "천간"} ${esc(tenGodLabel(rd.ganGod, LANG))} · ${LANG === "ja" ? "地支" : "지지"} ${esc(tenGodLabel(rd.zhiGod, LANG))}</span>
      </div>
      <div class="ms-dy-body">${body}</div>
      ${fam}
      ${tip}
      <div class="ms-dy-kws">${kws}</div>
      <p class="ms-gloss-legend"><span class="ms-gloss-legend-title">${esc(T("glossLegend"))}</span>${gloss}</p>
    </div>`;
}

/* 선택한 대운의 해석 카드 (대운 칩 아래) — v3: 한 줄 요약 + 현실 4칸 */
const DY_CELLS = [
  { key: "work", icon: "💼", titleKey: "dyCellWork" },
  { key: "money", icon: "💰", titleKey: "dyCellMoney" },
  { key: "people", icon: "❤️", titleKey: "dyCellPeople" },
  { key: "watch", icon: "⚠️", titleKey: "dyCellWatch" }
];
function dyCellBody(cell) {
  const lines = (cell.lines || []).filter(Boolean);
  if (cell.key === "watch") {
    const ol = lines.length ? `<ol class="ms-dy-watch">${lines.map((ln) => `<li>${esc(ln)}</li>`).join("")}</ol>` : "";
    const tip = cell.tip ? `<p class="ms-dy-tip"><span class="ms-dy-tip-label">${esc(T("dyTipLabel"))}</span><span class="ms-dy-tip-text">${esc(cell.tip)}</span></p>` : "";
    return `${ol}${tip}`;
  }
  return lines.map((ln) => `<p class="ms-dy-line">${esc(ln)}</p>`).join("");
}
function renderDaYunReading() {
  const box = $("ms-dayun-reading");
  if (!box) return;
  const rd = state.readings && state.readings[state.dy];
  if (!rd) { box.innerHTML = ""; return; }
  const statusKey = rd.status === "past" ? "dyStatusPast" : rd.status === "now" ? "dyStatusNow" : "dyStatusFuture";
  const toneKey = rd.tone === "good" ? "dyToneGood" : rd.tone === "caution" ? "dyToneCaution" : "dyToneNeutral";
  const kws = rd.keywords.map((k) => `<span class="ms-dy-kw">#${esc(k)}</span>`).join("");
  const gloss = ["g_daewun", "g_yongsin", "g_hee", "g_gi"].map((k) => {
    const g = glossEntry(k, LANG);
    return g ? `<button type="button" class="ms-gloss-chip" ${glossAttr(k)}>${esc(g.term)}<span aria-hidden="true">🔍</span></button>` : "";
  }).join("");
  const hook = rd.hook
    ? `<p class="ms-dy-hook">${esc(rd.hookCore || rd.hook)}</p>` + (rd.hookNote ? `<p class="ms-dy-hook-note">${esc(rd.hookNote)}</p>` : "")
    : (rd.lead ? `<p class="ms-dy-lead">${esc(rd.lead)}</p>` : "");
  const leadSub = rd.leadSub
    ? `<p class="ms-dy-lead-sub" aria-label="${esc(T("dyLeadSubAria"))}">${esc(rd.leadSub)}</p>` : "";
  const cells = (rd.cells || []).map((cell) => {
    const meta = DY_CELLS.find((m) => m.key === cell.key) || { icon: "", titleKey: "" };
    return `<section class="ms-dy-cell is-${esc(cell.key)}">
        <h5 class="ms-dy-cell-title"><span class="ms-dy-cell-ico" aria-hidden="true">${meta.icon}</span>${esc(T(meta.titleKey))}</h5>
        <div class="ms-dy-cell-body">${dyCellBody(cell)}</div>
      </section>`;
  }).join("");
  const oneThing = rd.oneThing
    ? `<p class="ms-dy-onething"><span class="ms-dy-onething-label"><span aria-hidden="true">🎯</span><span class="ms-dy-onething-label-text">${esc(T("dyOneThingLabel"))}</span></span><span class="ms-dy-onething-text">${esc(rd.oneThing)}</span></p>`
    : "";
  box.innerHTML = `
    <div class="ms-dy-card tone-${rd.tone} is-${rd.status}">
      <div class="ms-dy-top">
        <span class="ms-dy-status is-${rd.status}">${esc(T(statusKey))}</span>
        <span class="ms-dy-range">${esc(T("luckAges", rd.startAge, rd.endAge))} · ${rd.startYear}~${rd.endYear}</span>
        <span class="ms-dy-tone is-${rd.tone}">${esc(T(toneKey))}</span>
      </div>
      <div class="ms-dy-title">
        <span class="ms-dy-gz">${esc(rd.gz)}</span>
        <span class="ms-dy-headline">${esc(rd.headline)}</span>
        <span class="ms-dy-gods">${LANG === "ja" ? "天干" : "천간"} ${esc(tenGodLabel(rd.ganGod, LANG))} · ${LANG === "ja" ? "地支" : "지지"} ${esc(tenGodLabel(rd.zhiGod, LANG))}</span>
      </div>
      ${hook}
      ${leadSub}
      <div class="ms-dy-cells">${cells}</div>
      ${oneThing}
      <div class="ms-dy-kws">${kws}</div>
      <p class="ms-gloss-legend"><span class="ms-gloss-legend-title">${esc(T("glossLegend"))}</span>${gloss}</p>
    </div>`;
}

/* ---------- 6-B) 내 사주 스토리텔링 + 내 사주 분석(귀격·고전·비밀·재물) ----------
 *  - 홈 #fortune 에서 떼어 낸 두 모듈(saju-story.js · saju-noble.js)을 그대로 재사용해
 *    원국표·대운·세운 아래에 이어 붙인다.
 *  - 시간 모름이면 palja.hS·hB 가 비어 있고, 스토리 모듈이 시주 짜리 빈 상자 없이 계산한다.
 *  - 일본어(?lang=ja) 페이지에서는 한국어 전용 해석 모듈이라 숨긴다(페이지 자체는 그대로 동작). */
function renderMySaju(result) {
  const storyWrap = $("ms-story-wrap");
  const nobleWrap = $("ms-noble-wrap");
  const storyHost = $("fortune-story-section");
  const nobleHost = $("fortune-noble-section");
  if (!storyWrap && !nobleWrap) return;
  if (LANG === "ja") {
    show(storyWrap, false);
    show(nobleWrap, false);
    if (storyHost) storyHost.innerHTML = "";
    if (nobleHost) nobleHost.innerHTML = "";
    return;
  }
  const palja = result && result.palja;
  if (!palja || !palja.dS || !palja.dB) {
    show(storyWrap, false);
    show(nobleWrap, false);
    return;
  }
  const name = (result.meta && result.meta.name) || "";
  const shareUrl = `${location.origin}/manseryeok/`;

  let noble = null;
  try { noble = evaluateNobleSaju(palja); } catch (e) { noble = null; }

  // 📜 내 사주 스토리텔링 — 별명·희소성 종 곡선·모순·핵심 미니카드 3종·숙제 3+3
  if (storyHost) {
    try { renderFortuneStory(name, palja, noble, { shareUrl }); } catch (e) { storyHost.innerHTML = ""; }
    show(storyWrap, !!storyHost.innerHTML.trim());
  }

  // 🔎 내 사주 분석 — 사주 귀격 등급 · 고전 세부 해석 · 비밀 해석 · 재물 성향 참고
  if (nobleHost) {
    try {
      if (noble && noble.grade) {
        renderNobleBlock(nobleHost, {
          keyPrefix: "manseryeok",
          noble,
          palja,
          name,
          today: null,
          freeTitle: "👑 사주 귀격(희소성) 등급",
          shareUrl,
          showClassic: true,
          showSecret: true,
          showWealth: true
        });
        show(nobleWrap, true);
      } else {
        nobleHost.innerHTML = "";
        show(nobleWrap, false);
      }
    } catch (e) {
      nobleHost.innerHTML = "";
      show(nobleWrap, false);
    }
  }
}

function renderResult(result) {
  state.result = result;
  renderResultHead(result);
  renderPalja(result);
  renderStrength(result);
  renderYongsin(result);
  renderLuckSection(result);
  renderMySaju(result);
  show($("ms-result"), true);
  show($("ms-share-msg"), false);
  $("ms-share-msg").textContent = "";
  applyI18n();
  updateSolarPreview();
}

/* ---------- 7) 결과 복사·링크 ---------- */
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
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    toast(ok ? okMsg : T("copyFail"));
    if (ok) return true;
  } catch (_) { /* ignore */ }
  toast(T("copyFail"));
  return false;
}

function resultText(result) {
  const p = result.pillars;
  const byKey = {};
  p.forEach((x) => { byKey[x.key] = x; });
  const gz = (x) => !x || x.empty ? T("lblUnknown") : x.stem + x.branch;
  const lines = [];
  lines.push(`📜 ${resultTitle(result.meta.name)}`);
  lines.push(`${T("pillarTime")} ${gz(byKey.time)} · ${T("pillarDay")} ${gz(byKey.day)} · ${T("pillarMonth")} ${gz(byKey.month)} · ${T("pillarYear")} ${gz(byKey.year)}`);
  const pillarNameKey = { time: "pillarTime", day: "pillarDay", month: "pillarMonth", year: "pillarYear" };
  ["time", "day", "month", "year"].forEach((k) => {
    const x = byKey[k];
    if (!x || x.empty) return;
    const s12 = (x.sinsal12 || []).map(sinsalLabel).join("·") || "–";
    const etc = (x.sinsalEtc || []).map(sinsalLabel).join("·") || "–";
    lines.push(`${T(pillarNameKey[k])} ${T("lblSinsal12")}: ${s12} · ${T("lblSinsalEtc")}: ${etc}`);
  });
  const isStrong = result.strength.label === "신강";
  const verdict = LANG === "ja" ? (isStrong ? T("verdictStrongJa") : T("verdictWeakJa")) : (isStrong ? T("verdictStrong") : T("verdictWeak"));
  lines.push(`${T("strengthTitle")}: ${verdict} (${result.strength.ratioPct}%)`);
  const y = result.yongsin;
  lines.push(`${T("yongEokbu")}: ${relLabel(y.eokbu.relation)} ${elName(y.eokbu.element)}`);
  lines.push(`${T("yongJohu")}: ${elName(y.johu.element)} · ${T("yongTonggwan")}: ${y.tonggwan.element ? elName(y.tonggwan.element) : "-"}`);
  lines.push(`${T("heeLabel")}: ${relLabel(y.hee.relation)} ${elName(y.hee.element)} · ${T("giLabel")}: ${relLabel(y.gi.relation)} ${elName(y.gi.element)}`);
  lines.push(`${location.origin}/manseryeok/${LANG === "ja" ? "?lang=ja" : ""}`);
  return lines.join("\n");
}

/* ---------- 8) 폼 제출·프로필 모드 ---------- */
function showFormError(msg) {
  const err = $("ms-form-error");
  if (!err) return;
  err.textContent = msg || "";
  show(err, !!msg);
}

function submitForm() {
  showFormError("");
  const dob = readDob($("ms-dob-y"), $("ms-dob-m"), $("ms-dob-d"));
  if (!dob) { showFormError(T("errDate")); return; }
  if (dob > todayStr()) { showFormError(T("errFuture")); return; }
  const unknown = $("ms-time-unknown").checked;
  let time = readTime($("ms-time").value);
  if (!unknown && !time) { showFormError(T("errTime")); return; }
  if (unknown || !time) time = "12:00";
  const checked = document.querySelector('input[name="ms-gender"]:checked');
  const gender = checked && checked.value === "female" ? "female" : "male";
  const name = ($("ms-name").value || "").trim().slice(0, 20);
  let result = null;
  try {
    result = computeManseryeok({
      mode: "input", name, gender, birthDate: dob, birthTime: time,
      timeUnknown: unknown,
      solarOn: $("ms-solar-on").checked,
      birthplace: $("ms-birthplace").value === "jp" ? "jp" : "kr"
    });
  } catch (e) {
    if (e && e.message === "NO_SOLAR") { showFormError(T("errCalc")); return; }
    showFormError(T("errDate"));
    return;
  }
  state.profile = null;
  state.userAction = true;
  state.fromSaved = false;
  clearProfileParam();
  show($("ms-profile-banner"), false);
  show($("ms-input-card"), true);
  if (savedProfile) renderSavedBanner("idle");
  logSajuSearch({ name, dob, time, timeUnknown: unknown, gender, source: "manseryeok", lang: LANG });
  saveLastInput({ name, gender, birthDate: dob, birthTime: time, timeUnknown: unknown, solarOn: $("ms-solar-on").checked, birthplace: $("ms-birthplace").value === "jp" ? "jp" : "kr" });
  renderResult(result);
  const res = $("ms-result");
  if (res && res.scrollIntoView) {
    try { res.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { res.scrollIntoView(); }
  }
}

function validCardPalja(p) {
  return !!(p && typeof p === "object" && /^[甲乙丙丁戊己庚辛壬癸]$/.test(p.dS || "") && /^[子丑寅卯辰巳午未申酉戌亥]$/.test(p.dB || ""));
}

async function fetchQnaProfile(uid) {
  const [{ getApps, initializeApp }, { getFirestore, doc, getDoc }] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js")
  ]);
  const firebaseConfig = {
    apiKey: "AIzaSyBUqe-XAbE1XkUh0i511LJ82emllR1AAFQ",
    authDomain: "tellmescret.firebaseapp.com",
    projectId: "tellmescret",
    storageBucket: "tellmescret.firebasestorage.app",
    messagingSenderId: "373304860236",
    appId: "1:373304860236:web:f70646ad6e4c0f68361ee9"
  };
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  const db = getFirestore(app);
  const snap = await getDoc(doc(db, "qna_profiles", uid));
  if (!snap.exists()) return null;
  return Object.assign({ uid }, snap.data());
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("TIMEOUT")), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

function setProfileBanner(html) {
  const banner = $("ms-profile-banner");
  if (!banner) return;
  banner.innerHTML = html;
  show(banner, true);
}

async function initProfileMode() {
  const uid = paramU();
  if (!uid) return;
  setProfileBanner(`<p class="ms-profile-sub">${esc(T("profileLoading"))}</p>`);

  let prof = null;
  let failed = false;
  try {
    const raw = sessionStorage.getItem("sajuManseryeokTarget");
    if (raw) {
      const t = JSON.parse(raw);
      if (t && t.uid === uid && t.sajuCard) {
        // 게시판은 공개 동의(shareSaju) 한 작성자에게만 이 링크를 보여 주고, 이 저장소에는 카드만 담는다.
        prof = { uid, nickname: t.nickname || "", country: t.country || "", sajuCard: t.sajuCard, gender: t.gender || "", shareSaju: true };
      }
    }
  } catch (_) { /* ignore */ }
  if (!prof) {
    try { prof = await withTimeout(fetchQnaProfile(uid), 7000); }
    catch (_) { failed = true; prof = null; }
  }

  const card = prof && prof.sajuCard;
  const shareOk = !!(prof && prof.shareSaju && card && validCardPalja(card.palja));
  if (!shareOk) {
    setProfileBanner(`
      <p class="ms-profile-sub">${esc(failed ? T("profileError") : T("profileNotFound"))}</p>
      <button type="button" class="ms-profile-btn" id="ms-profile-own">📜 ${esc(T("profileOwn"))}</button>`);
    return;
  }

  let result = null;
  try {
    result = computeManseryeok({
      mode: "card",
      name: prof.nickname || "",
      gender: prof.gender === "female" ? "female" : "male",
      timeUnknown: !!card.timeUnknown,
      palja: card.palja
    });
  } catch (_) { result = null; }
  if (!result) {
    setProfileBanner(`
      <p class="ms-profile-sub">${esc(T("profileNotFound"))}</p>
      <button type="button" class="ms-profile-btn" id="ms-profile-own">📜 ${esc(T("profileOwn"))}</button>`);
    return;
  }
  state.profile = prof;
  setProfileBanner(`
    <div class="ms-profile-head">
      <span class="ms-profile-flag" aria-hidden="true">${prof.country === "jp" ? "🇯🇵" : prof.country === "kr" ? "🇰🇷" : "🌏"}</span>
      <span class="ms-profile-name">${esc(resultTitle(prof.nickname || ""))}</span>
      <span class="ms-profile-badge">${esc(T("profileOkBadge"))}</span>
    </div>
    <p class="ms-profile-sub">${esc(T("profileOkSub"))}</p>
    <button type="button" class="ms-profile-btn" id="ms-profile-own">📜 ${esc(T("profileOwn"))}</button>`);
  renderResult(result);
}

function retry() {
  show($("ms-result"), false);
  state.result = null;
  state.profile = null;
  state.readings = [];
  state.sewunReadings = [];
  state.userAction = true;
  state.fromSaved = false;
  clearLastInput();
  clearProfileParam();
  show($("ms-profile-banner"), false);
  show($("ms-input-card"), true);
  if (savedProfile) renderSavedBanner("idle");
  $("ms-share-msg").textContent = "";
  updateLangLinks();
  const card = $("ms-input-card");
  if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
  const y = $("ms-dob-y");
  if (y) { try { y.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}

function onProfileOwnClick() {
  clearProfileParam();
  show($("ms-profile-banner"), false);
  show($("ms-result"), false);
  state.result = null;
  state.profile = null;
  updateLangLinks();
  const card = $("ms-input-card");
  if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { card.scrollIntoView(); } }
  const y = $("ms-dob-y");
  if (y) { try { y.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}

/* ---------- 8.5) 로그인한 계정에 저장된 내 사주로 바로 열기 ----------
 *  - account.js(loadSavedProfile · onAccountChange)의 저장 사주(localStorage → Firestore match_private)를
 *    그대로 읽어 입력 폼을 채우고 바로 만세력을 계산·표시한다. 저장 사주에는 출생지·태양시 보정 값이 없어
 *    표준시(한국 기본값, 보정 꺼짐) 기준으로 계산한다 — 폼에서 보정을 켜고 제출하면 그대로 다시 계산된다.
 *  - ?u= 공개 사주 카드 모드와 같은 탭의 직전 입력(sessionStorage)이 있으면 그쪽을 먼저 보여 준다.
 *  - 비로그인·저장 사주 없음·Firebase 로드 실패는 기존 입력 폼 동작 그대로 둔다. */
let accountMod = null;
let accountUid = null;
let savedProfile = null;
let savedToken = 0;

async function getAccount() {
  if (accountMod) return accountMod;
  accountMod = await import("/account.js?v=7");
  return accountMod;
}

function profileToInput(prof) {
  if (!prof) return null;
  const dob = /^\d{4}-\d{2}-\d{2}$/.test(prof.dob || "") ? prof.dob : "";
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(prof.time || "") ? prof.time : "";
  if (!dob || !time) return null;
  const yy = Number(dob.slice(0, 4)), mm = Number(dob.slice(5, 7)), dd = Number(dob.slice(8, 10));
  if (yy < 1900 || yy > new Date().getFullYear()) return null;
  const dt = new Date(Date.UTC(yy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return null;
  return {
    name: String(prof.name || "").trim().slice(0, 20),
    gender: prof.gender === "female" ? "female" : "male",
    birthDate: dob,
    birthTime: time,
    timeUnknown: false,
    solarOn: false,
    birthplace: "kr"
  };
}

function renderSavedBanner(mode) {
  const banner = $("ms-saved-banner");
  if (!banner) return;
  const inp = profileToInput(savedProfile);
  if (!inp) { banner.innerHTML = ""; show(banner, false); return; }
  const [y, m, d] = inp.birthDate.split("-").map(Number);
  const [hh, mi] = inp.birthTime.split(":").map(Number);
  const who = inp.name ? T("savedTitleWith", inp.name) : T("savedTitle");
  const meta = T("metaBirth", y, m, d, hh, mi);
  const auto = mode === "auto";
  banner.innerHTML = `
    <div class="ms-profile-head">
      <span class="ms-profile-flag" aria-hidden="true">👤</span>
      <span class="ms-profile-name">${esc(who)}</span>
      <span class="ms-profile-badge">${esc(auto ? T("savedBadgeAuto") : T("savedBadge"))}</span>
    </div>
    <p class="ms-profile-sub">${esc(auto ? T("savedAutoSub", meta) : T("savedIdleSub", meta))}</p>
    <button type="button" class="ms-profile-btn" id="${auto ? "ms-saved-edit" : "ms-saved-use"}">${auto ? "✏️" : "📜"} ${esc(auto ? T("savedOther") : T("savedUse"))}</button>`;
  show(banner, true);
}

function scrollToEl(el, behavior) {
  if (!el || !el.scrollIntoView) return;
  try { el.scrollIntoView({ behavior: behavior || "smooth", block: "start" }); } catch (_) { el.scrollIntoView(); }
}

function openSavedProfile({ scroll = false } = {}) {
  const inp = profileToInput(savedProfile);
  if (!inp) return false;
  let result = null;
  try {
    result = computeManseryeok({
      mode: "input", name: inp.name, gender: inp.gender,
      birthDate: inp.birthDate, birthTime: inp.birthTime,
      timeUnknown: false, solarOn: false, birthplace: "kr"
    });
  } catch (_) { return false; }
  fillFormFromInput(inp);
  state.profile = null;
  state.fromSaved = true;
  show($("ms-profile-banner"), false);
  renderResult(result);
  show($("ms-input-card"), false);
  renderSavedBanner("auto");
  if (scroll) scrollToEl($("ms-result"), "smooth");
  return true;
}

/* "다른 사주 보기" — 저장된 사주로 연 결과는 그대로 두고 입력 폼을 펼쳐 직접 넣게 한다 */
function openSavedForm() {
  state.userAction = true;
  state.fromSaved = false;
  show($("ms-input-card"), true);
  renderSavedBanner("idle");
  scrollToEl($("ms-input-card"), "smooth");
  const y = $("ms-dob-y");
  if (y) { try { y.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}

/* "내 사주로 보기" — 다른 사주를 보던 화면에서 저장된 내 사주로 돌아온다 */
function savedUseClick() {
  if (!savedProfile) return;
  state.userAction = false;
  openSavedProfile({ scroll: true });
}

async function handleAccount(user) {
  if (!user || !user.uid) {
    accountUid = null;
    savedProfile = null;
    savedToken++;
    const banner = $("ms-saved-banner");
    if (banner) banner.innerHTML = "";
    show(banner, false);
    if (state.fromSaved) {
      // 로그아웃되면 자동으로 열었던 화면을 정리하고 입력 폼을 다시 보여 준다(기존 게스트 동작).
      state.fromSaved = false;
      show($("ms-result"), false);
      state.result = null;
      show($("ms-input-card"), true);
    }
    try { refreshNobleBlocks(); } catch (_) { /* ignore */ }
    return;
  }
  if (accountUid === user.uid) return;
  accountUid = user.uid;
  const token = ++savedToken;
  let prof = null;
  try {
    const mod = await getAccount();
    prof = await mod.loadSavedProfile(user);
  } catch (_) { prof = null; }
  if (token !== savedToken) return;
  savedProfile = prof && profileToInput(prof) ? prof : null;
  try { refreshNobleBlocks(); } catch (_) { /* ignore */ }
  if (!savedProfile) { show($("ms-saved-banner"), false); return; }
  // 화면이 아직 비어 있고(직전 입력도 없고) 사용자가 직접 손대지 않았을 때만 자동으로 연다.
  if (!state.result && !state.userAction) {
    if (openSavedProfile({ scroll: false })) return;
  }
  renderSavedBanner("idle");
}

function initAutoLogin() {
  if (paramU()) return; // 공개 사주 카드(?u=)가 우선
  getAccount().then((mod) => {
    try {
      // 🔒 비밀 해석 로그인 게이트 — 홈(app.js)과 같은 방식으로 계정 모듈을 연결한다
      setAdultGate({
        isLoggedIn: () => !!(mod.getCurrentUser && mod.getCurrentUser()),
        login: async (section) => {
          try { sessionStorage.setItem("sajuGoogleRedirectPending", "1"); } catch (_) { /* ignore */ }
          try {
            const u = await mod.signInWithGoogle({ beforeRedirect: () => { try { sessionStorage.setItem("sajuGoogleRedirectPending", "1"); } catch (_) { /* ignore */ } } });
            if (u) { try { sessionStorage.removeItem("sajuGoogleRedirectPending"); } catch (_) { /* ignore */ } }
            return u;
          } catch (e) {
            try { sessionStorage.removeItem("sajuGoogleRedirectPending"); } catch (_) { /* ignore */ }
            throw e;
          }
        }
      });
      mod.onAccountChange((u) => { handleAccount(u).catch(() => {}); });
    } catch (_) { /* ignore */ }
  }).catch(() => { /* Firebase를 못 불러와도 직접 입력 계산은 그대로 동작 */ });
}

/* '오늘의 운세 보기'(/#fortune) 링크 — 지금 보고 있는 사주 입력을 홈 세션(sajuMatchLastInput)으로 넘겨
 *  홈의 오늘의 운세가 입력 없이 바로 열리게 한다(공개 사주 카드 ?u= 모드는 생년월일이 없어 넘기지 않는다). */
function handoffToFortune() {
  try {
    const r = state.result;
    const m = r && r.meta;
    if (!m || m.mode !== "input" || !m.birthDate) return;
    const time = m.timeUnknown ? "12:00" : (m.birthTime || "12:00");
    sessionStorage.setItem("sajuMatchLastInput", JSON.stringify({
      name: m.name || "",
      gender: m.gender === "female" ? "female" : "male",
      dob: m.birthDate,
      time,
      timeUnknown: !!m.timeUnknown
    }));
  } catch (_) { /* ignore */ }
}

/* ---------- 9) 초기화 ---------- */
function init() {
  initShareActions(); // 섹션 공유 버튼(스토리·내 사주 분석 아코디언) — 홈과 같은 saju-share 프레임워크로 동작
  setDayOptions();
  applyI18n();
  updateSolarPreview();

  // 생일 월·연도 바뀌면 일 옵션 갱신 + 태양시 미리보기
  const yEl = $("ms-dob-y"), mEl = $("ms-dob-m"), dEl = $("ms-dob-d");
  if (yEl && mEl && dEl) {
    const upd = () => { syncDays(yEl, mEl, dEl); updateSolarPreview(); };
    mEl.addEventListener("change", upd);
    yEl.addEventListener("input", upd);
    dEl.addEventListener("change", updateSolarPreview);
  }
  const tEl = $("ms-time");
  if (tEl) tEl.addEventListener("input", updateSolarPreview);
  const unk = $("ms-time-unknown");
  if (unk) unk.addEventListener("change", () => {
    if (tEl) { tEl.disabled = unk.checked; if (unk.checked) tEl.value = ""; }
    updateSolarPreview();
  });
  const solarOn = $("ms-solar-on");
  if (solarOn) solarOn.addEventListener("change", updateSolarPreview);
  const bp = $("ms-birthplace");
  if (bp) bp.addEventListener("change", updateSolarPreview);

  const form = $("ms-form");
  if (form) form.addEventListener("submit", (e) => { e.preventDefault(); submitForm(); });

  if ($("ms-copy-text")) $("ms-copy-text").addEventListener("click", () => {
    if (!state.result) return;
    copyText(resultText(state.result), T("copiedResult"));
  });
  if ($("ms-copy-link")) $("ms-copy-link").addEventListener("click", () => {
    const url = `${location.origin}/manseryeok/${LANG === "ja" ? "?lang=ja" : ""}`;
    copyText(url, T("copiedLink"));
  });
  if ($("ms-retry")) $("ms-retry").addEventListener("click", retry);

  // 대운·세운 선택 (이벤트 위임)
  const luckCard = $("ms-luck-card");
  if (luckCard) luckCard.addEventListener("click", (e) => {
    const dyEl = e.target.closest("[data-dy]");
    if (dyEl && state.result && state.result.luck) {
      state.dy = Number(dyEl.getAttribute("data-dy")) || 0;
      const curDy = state.result.luck.daYun[state.dy];
      const thisYear = currentYear();
      let ln = curDy.liuNian.findIndex((n) => n.year === thisYear);
      if (ln < 0) ln = 0;
      state.ln = ln;
      renderLuckGrids();
      return;
    }
    const lnEl = e.target.closest("[data-ln]");
    if (lnEl) {
      state.ln = Number(lnEl.getAttribute("data-ln")) || 0;
      renderLuckGrids();
    }
  });

  // 용어 돋보기 (문서 전체 이벤트 위임)
  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-gloss]");
    if (g) {
      e.preventDefault();
      e.stopPropagation();
      openGloss(g.getAttribute("data-gloss"));
      return;
    }
    if (e.target.closest("#ms-profile-own")) { onProfileOwnClick(); return; }
    if (e.target.closest("#ms-saved-edit")) { openSavedForm(); return; }
    if (e.target.closest("#ms-saved-use")) { savedUseClick(); return; }
    if (e.target.closest("#ms-gloss-close") || e.target.id === "ms-gloss-backdrop") { closeGloss(); return; }
    if (e.target.closest && e.target.closest('a[href="/#fortune"]')) { handoffToFortune(); return; }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeGloss();
  });

  // 프로필 모드(?u=) — 있으면 그 사람 만세력을 먼저 열어 준다.
  if (paramU()) { initProfileMode(); return; }

  // 같은 탭에서 직전에 본 만세력이 있으면(예: 홈·오늘의 운세에서 넘어오거나 언어 전환 후 새로고침) 다시 보여 준다.
  const last = readLastInput();
  if (last) {
    try {
      fillFormFromInput(last);
      const result = computeManseryeok({
        mode: "input", name: last.name || "", gender: last.gender === "female" ? "female" : "male",
        birthDate: last.birthDate, birthTime: last.timeUnknown ? "12:00" : last.birthTime,
        timeUnknown: !!last.timeUnknown, solarOn: !!last.solarOn, birthplace: last.birthplace === "jp" ? "jp" : "kr"
      });
      renderResult(result);
      // 홈·오늘의 운세에서 넘어온 사주로 바로 열리는 것이므로 결과가 바로 보이게 스크롤한다
      setTimeout(() => { scrollToEl($("ms-result"), "auto"); }, 60);
    } catch (_) { clearLastInput(); }
  }

  // 로그인한 계정에 저장된 내 사주가 있으면 입력 없이 바로 만세력을 연다(화면이 비어 있을 때만).
  initAutoLogin();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
