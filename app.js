import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, serverTimestamp, query, where, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { evaluateNobleSaju, renderNobleBlock, setAdultGate, refreshNobleBlocks, openNobleSection } from "./saju-noble.js?v=23";
import { evaluateTendency, setTendencyCard, tendencyShareUrl, tendencyCardHtml, decodeTendencyCode, tendencyCodeOf } from "./saju-tendency.js?v=11";
import { computeTodayFortune, scoreBand, getYongsinInfo, pickSupplementEl } from "./saju-fortune-calc.js?v=7";
import { shareElement, prepareShareImage, initShareActions } from "./saju-share.js?v=2";
import { pickHook, FORTUNE_HOOKS, APPEARANCE_HOOKS } from "./saju-hook-data.js?v=5";
import {
    initAccount, onAccountChange, getCurrentUser, loadSavedProfile, saveSavedProfile,
    signInWithGoogle, googleAuthErrorMessage, trackLoginCta, signOutGoogle, routeAfterLogin,
    signInWithKakao, kakaoAuthErrorMessage, openEmailLinkDialog
} from "./account.js?v=7";
import { initPairCompat, openPairView, refreshPairFormIfOpen } from "./pair.js?v=24";
import { computeStrength, computeYongsin, computeLuck } from "./manseryeok/manseryeok-calc.js?v=5";
import { buildDaYunReadings } from "./manseryeok/manseryeok-luck-readings.js?v=5";
import { logSajuSearch } from "./saju-search-log.js?v=1";

// Firebase configuration (reused from Todac)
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

/* 검색 히스토리(saju_searches) 기록용 — 현재 언어 설정과 사주 요약(오행·십신) */
function currentSajuLang() {
    try { return localStorage.getItem('sajuSiteLang') === 'ja' ? 'ja' : 'ko'; } catch (_) { return 'ko'; }
}
function sajuLogMeta(palja) {
    try {
        const primaryElement = ELEMENTS_KR[palja.dS];
        const dominantTenGod = getTenGod(primaryElement, ELEMENTS_KR[palja.mB]) || "비겁";
        return { primaryElement, dominantTenGod };
    } catch (_) { return {}; }
}

window.currentUserSession = null;

// Saju Data Constants
const STEMS = ["癸", "甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬"];
const BRANCHES = ["亥", "子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌"];

const ELEMENTS_KR = {
    "甲": "목", "乙": "목", "寅": "목", "卯": "목",
    "丙": "화", "丁": "화", "巳": "화", "午": "화",
    "戊": "토", "己": "토", "辰": "토", "戌": "토", "丑": "토", "未": "토",
    "庚": "금", "辛": "금", "申": "금", "酉": "금",
    "壬": "수", "癸": "수", "亥": "수", "子": "수"
};

const ELEMENT_LABELS = {
    "목": "나무(木)의 기운", 
    "화": "불(火)의 기운", 
    "토": "흙(土)의 기운", 
    "금": "쇠(金)의 기운", 
    "수": "물(水)의 기운"
};

/* 오행 정통 색 — 목=초록 · 화=빨강 · 토=황토 · 금=흰색 · 수=검정 (실제 값은 CSS 변수) */
const ELEMENT_COLORS = {
    "목": "var(--wood)", "화": "var(--fire)", "토": "var(--earth)", "금": "var(--metal)", "수": "var(--water)"
};
const ELEMENT_CLASSES = {
    "목": "el-wood", "화": "el-fire", "토": "el-earth", "금": "el-metal", "수": "el-water"
};
/* 카드 배경의 옅은 그라데이션용 — 흰색(금)은 카드에 묻히므로 은회색을 쓴다 */
const ELEMENT_TINTS = {
    "목": "var(--wood)", "화": "var(--fire)", "토": "var(--earth)", "금": "#94a3b8", "수": "var(--water)"
};

const TEN_GODS_MAP = ["비겁", "식상", "재성", "관성", "인성"];
const SINSAL_MAP = ["도화살", "홍염살", "천을귀인", "역마살", "괴강살"];

const PROMPT_ELEMENTS = {
    "목": "slender and tall body, slightly long natural face shape, pure and innocent vibe",
    "화": "fit and healthy body, slim V-line face, bright eyes, glamorous yet casual vibe",
    "토": "well-balanced sturdy body, round and soft friendly face, reliable and comfortable vibe",
    "금": "slim body, clear and neat facial features, chic and clean vibe",
    "수": "soft and slightly curvy body, round face with big dewy eyes, cute and emotional vibe"
};

const PROMPT_TENGODS = {
    "비겁": "confident but friendly look, natural facial lines, soft smile",
    "식상": "youthful and cute face, highly expressive, bright natural smile",
    "재성": "neat and symmetrical face, highly likable and gentle impression, soft smile",
    "관성": "straight tidy facial lines, trustworthy and classic handsome/beautiful look, gentle smile",
    "인성": "soft innocent eyes, pure and gentle look, very friendly expression"
};

const PROMPT_VIBES = {
    "charm": { shot: "Medium full shot, thigh-up portrait, slightly zoomed in", desc: "sophisticated light spring fashion, elegant and stylish, not tacky, bright daylight, cozy stylish cafe background" },
    "noble": { shot: "Medium full shot, thigh-up portrait, slightly zoomed in", desc: "sophisticated trendy spring fashion, elegant and stylish, not tacky, bright daylight, beautiful natural street background" },
    "unique": { shot: "Medium full shot, thigh-up portrait, slightly zoomed in", desc: "sophisticated light spring fashion, creative and stylish, not tacky, bright daylight, cozy stylish cafe background" },
    "strong": { shot: "Medium full shot, thigh-up portrait, slightly zoomed in", desc: "sophisticated modern street fashion, elegant and stylish, not tacky, bright daylight, beautiful natural street background" }
};

const JIJANGGAN_HAN = {
    "子": "壬,癸", "丑": "癸,辛,己", "寅": "戊,丙,甲", "卯": "甲,乙", "辰": "乙,癸,戊", "巳": "戊,庚,丙",
    "午": "丙,己,丁", "未": "丁,乙,己", "申": "戊,壬,庚", "酉": "庚,辛", "戌": "辛,丁,戊", "亥": "戊,甲,壬"
};

const YIN_YANG_ALL = {
    "甲":"+", "乙":"-", "丙":"+", "丁":"-", "戊":"+", "己":"-", "庚":"+", "辛":"-", "壬":"+", "癸":"-",
    "子":"-", "丑":"-", "寅":"+", "卯":"-", "辰":"+", "巳":"+", "午":"-", "未":"-", "申":"+", "酉":"-", "戌":"+", "亥":"+"
};

const SINSAL_DATA = {
    "도화살": { label: "시선을 끄는 매력", desc: "눈빛이 강하고 사람을 끄는 인기·매력을 지녔습니다. 시선이 모이는 만큼 과한 관심·오해도 함께 살펴보세요." },
    "홍염살": { label: "다정한 분위기", desc: "화려하고 다정한 분위기로 얼굴이 눈에 띄며 무대형 매력을 발산합니다. 가까워질수록 호감이 커지지만, 과한 친밀감은 오해로 번질 수 있어요." },
    "천을귀인": { label: "고급스러운 귀티", desc: "고급스럽고 귀티가 흐르며 깨끗하고 단정한 인상을 줍니다." },
    "역마살": { label: "이국적인 개성", desc: "이국적이고 톡톡 튀는 개성 — 출장·이사·해외처럼 무대를 넓힐 때 기회가 열립니다." },
    "괴강살": { label: "압도적인 카리스마", desc: "선이 굵고 카리스마가 강하며 남녀 불문 압도감을 주는 인상을 남깁니다." }
};

const TENGODS_DATA = {
    "비겁": { label: "자기 주장 있는 얼굴", desc: "존재감이 있고 선이 강하거나 눈에 띄는 자기 주장이 담긴 얼굴을 가졌습니다." },
    "식상": { label: "연예인 느낌의 포인트", desc: "표정이 풍부하고 입과 턱 쪽이 발달하여 귀여움과 끼가 넘치는 얼굴입니다." },
    "재성": { label: "호감형, 깔끔형", desc: "현실적이고 단정하며 이목구비의 균형이 아주 좋은 깔끔한 인상입니다." },
    "관성": { label: "공무원/아나운서상", desc: "선이 단정하고 반듯하게 정리되어 있어 신뢰감을 주는 정석 미남/미녀의 느낌입니다." },
    "인성": { label: "동안과 청순", desc: "부드럽고 어려 보이며 사람들의 보호본능을 자극하는 순한 눈빛을 지녔습니다." }
};

const ELEMENT_TRAITS = {
    "목": { body: "키가 크거나 커 보이며, 팔다리가 길고 가늘어 전체적으로 '길게 뻗은' 느낌입니다.", face: "얼굴형이 길거나 타원형이고 눈이 길고 시원하게 트여 있습니다.", vibe: "청순, 자연스러움, 소년/소녀 같은 깔끔한 지적인 인상" },
    "화": { body: "어깨나 가슴 쪽 상체가 발달했으며 움직임이 빠르고 활발해 보입니다.", face: "턱이 뾰족한 V라인에 윤곽이 살아있고 눈빛이 또렷합니다.", vibe: "첫인상이 강렬하고 화려하며 섹시한 존재감을 뿜어냅니다." },
    "토": { body: "살집이 적당히 있고 다부지며 안정된 균형 잡힌 체형입니다.", face: "얼굴이 넓거나 둥글며 코가 중심을 잘 잡아주어 조화롭습니다.", vibe: "오래 볼수록 호감형인 편안하고 신뢰감 가는 인상입니다." },
    "금": { body: "뼈대가 뚜렷하고 마른 편이며, 직선적이고 단단한 골격이 잘 드러납니다.", face: "이목구비가 입체적이고 선명하며 얼굴형에 각이 살아있습니다.", vibe: "차분하고 거리감 있는 세련된 도시적인 모델 느낌입니다." },
    "수": { body: "부드럽고 유연한 몸선을 가졌으며 전체적으로 둥글둥글한 체질입니다.", face: "얼굴이 둥글고 볼살이 있으며 큰 눈과 도톰한 입술을 가졌습니다.", vibe: "귀엽고 감성적이며 다가가기 쉬운 친근한 동안 느낌입니다." }
};

const PERSONALITY_TIPS = {
    "male": {
        "甲": { traits: "순수하고 돌직구이며 계산적이지 않습니다. 정복하려는 힘과 남성 호르몬이 강해 동물적으로 들이대는 경향이 있습니다.", attraction: "섹시하고 참한 이미지, 건강하고 아이를 잘 낳을 것 같은 여성을 선호합니다. 자존심에 상처를 주지 않고 엄마처럼 따뜻하게 품어주는 여성에게 끌립니다." },
        "乙": { traits: "배려심이 깊고 섬세하며 남에게 부담 주기를 싫어합니다. 예민해서 자신을 피곤하게 하거나 구속하면 도망갑니다.", attraction: "의지할 수 있고 편안하며 정신적인 안정감을 주는 휴식처 같은 여성을 좋아합니다. 변덕이 심하거나 질투를 유발하는 행동은 피하고 혼자만의 공간을 존중해 주어야 합니다." },
        "丙": { traits: "예의가 바르고 환하며, 어딜 가나 주목받는 것을 좋아합니다. 눈치는 빠르지만 은근히 백치미와 순진한 매력이 있습니다.", attraction: "외모가 뛰어나거나 특별한 재능/전문직 등 자신만의 확실한 가치가 있는 여성을 좋아합니다. 예의 바르고 어른에게 싹싹한 여자에게 반하며 구속을 싫어합니다." },
        "丁": { traits: "장인 정신이 있고 속에는 용암 같은 열정을 품고 있어 성공하는 사람이 많습니다. 기억력이 매우 좋고 뒤끝이 있으며 밤에 강합니다.", attraction: "여성스럽고 아기자기한 것을 좋아하며 감수성과 예술적 성향을 잘 맞춰주는 밀당 잘하는 여성을 선호합니다. 친구 같으면서도 반드시 여성성이 있어야 호감을 유지합니다." },
        "戊": { traits: "큰 산처럼 변함없이 편안하고 안정감을 줍니다. 한 번 마음먹으면 덤프트럭처럼 밀어붙이는 묵직한 고집과 끈기가 있습니다.", attraction: "의심 없이 자신을 지지해 주고 조용히 응원해 주는 진실한 여성에게 빠집니다. 무토남의 고집을 억지로 바꾸려 해선 안 되지만, 유일하게 '계수(癸)'녀에게는 흔들리고 맞춰주는 경향이 있습니다." },
        "己": { traits: "꼼꼼하고 은근한 리더십이 있으며 자신의 울타리 안에 있는 사람에게는 희생정신과 배려심이 아주 강합니다.", attraction: "해맑고 귀여운 소녀 이미지이면서도 기댈 수 있는 어른스러운 여성(엄마나 장녀 느낌)을 좋아합니다. 자기주장이 너무 세거나 예측 불가능하게 불안하게 만드는 여성은 기피합니다." },
        "庚": { traits: "확실하고 군더더기가 없으며, 시도와 도전을 좋아해 주목받는 스타성이 있습니다.", attraction: "항상 신선하고 깨끗하며 색다른 모습으로 꾸미는 여성에게 호감이 상승합니다. 잔소리보다는 부드럽게 다독여서 자신의 실수를 스스로 깨닫게 해주는 여성에게 약합니다." },
        "辛": { traits: "겉으론 실속을 잘 챙기고 여우 같지만, 생각보다 여리고 정교합니다. 눈치가 빨라 다 알면서도 모르는 척하며 상처를 평생 잊지 않습니다.", attraction: "리더십 있고 생활력이 강하며 앞장서는 전문직 여성을 좋아합니다. 자신의 고민을 해석하고 안심시켜 주며 리드해 줄 수 있는 여성이 잘 맞습니다." },
        "壬": { traits: "다정하게 안아주는 센스남으로, 다방면에 능하고 옷도 잘 입으며 잘 놉니다. 이상형을 만나면 집착이 심해지기도 합니다.", attraction: "눈이 상당히 높은 편이며 외모(몸매 등)가 평균 이상이어야 하며 무엇보다 여성의 능력, 생활력, 전문성을 매우 중요하게 봅니다. 은밀한 궁합과 배려가 잘 맞는 친구 같은 이성도 선호합니다." },
        "癸": { traits: "속을 알 수 없지만 다정하고 섬세하게 맞춰주어 '여자들이 잊지 못하는 남자 1위'로 꼽힙니다. 가정적이지만 내 것에 대한 욕심과 계산적인 면도 있습니다.", attraction: "유치원 교사처럼 밝고 모범적인 행동으로 자신을 웃게 해주는 여성을 좋아합니다. 사소한 챙김과 배려에 크게 감동하며 권위적이거나 심부름을 유발하면 오히려 관계가 망가집니다." }
    },
    "female": {
        "甲": { traits: "솔직하고 앞뒤가 다르지 않으며, 은근한 백치미가 있습니다. 독립심이 강하고 자기 일(전문성)을 중요시하며 인내심이 매우 강합니다.", attraction: "하고 싶은 것은 꼭 해야 하므로 옆에서 진지하게 조언해 주면서도 행동을 통제하지 않는 남성을 좋아합니다. 사소한 칭찬에 약하고 배려해 주면 큰 감동을 받습니다." },
        "乙": { traits: "잡초처럼 생활력이 강하고 감정 기복이 심하며, 타인의 감정에 매우 예민하게 반응합니다.", attraction: "동정심(비슷한 상처/아픔)을 자극하면 마음이 약해져 쉽게 넘어갑니다. 나쁜 남자(이성적이기보단 감성적인) 약간의 똘끼/화려함이 있는 순수한 남성에게 끌립니다." },
        "丙": { traits: "성격이 화끈하고 깔끔하며 속을 숨기지 못하는 '메뉴판' 같은 솔직한 성격입니다. 헌신적이고 희생적인 면도 있습니다.", attraction: "조용히 자신을 챙겨주고 다정하며 지적인 남성(예: 여행 가서 짐 챙겨주는 세심한 남자)에게 흠뻑 빠집니다. 자신을 무시하는 발언은 절대 금물입니다." },
        "丁": { traits: "꼼꼼하고 예술적인 끼가 많으며 새초롬한 인상을 줍니다. 혼자 있으면 외로움을 크게 타고 디테일하고 까다로운 편입니다.", attraction: "다정한 '집사' 같은 남성에게 강력하게 끌립니다. 야근할 때 택시를 타고 데리러 오는 등의 현실적이고 세심한 헌신에 크게 감동합니다. 낮보다 밤(비밀 모임)에 매력이 극대화됩니다." },
        "戊": { traits: "포근하고 편안하며 흔들림 없는 묵직함(고급 매트리스 같은 안정감)이 있어 여자들 사이에서도 인기가 많습니다.", attraction: "큰 정원이나 뻥 뚫린 대자연이 보이는 데이트 장소를 좋아합니다. 단순하고 솔직하며 재잘재잘 말하는 아이 같은 순수한 남성에게 호감을 느낍니다." },
        "己": { traits: "레이스 장갑을 낀 일본 귀족처럼 겉은 친절하나 속마음을 잘 드러내지 않습니다. 가족을 위해 자신을 단단하게 희생하는 장녀 스타일입니다.", attraction: "의심이 많으므로 남자에게서 불안감이나 변수를 느끼면 안 됩니다. 옷이나 체형 등 보여지는 겉모습(명예욕)도 중시하므로 남자의 외적인 자기 관리가 필요합니다." },
        "庚": { traits: "쿨하고 시원시원하며 모든 것을 해결해 줄 것 같은 K-장녀 스타일입니다. 호불호가 극명하고 진보적 독심이 큽니다.", attraction: "같이 꽁냥꽁냥할 수 있는 친구 같은 남성을 좋아하며 정금녀의 기를 살려주고 인정해 주는 남성(정화남 등)과 잘 맞습니다. 여성이 일을 하지 못하게 만들면 우울해하므로 활동을 지지해 주어야 합니다." },
        "辛": { traits: "자신을 '보석'으로 여기며 항상 예쁘다, 귀엽다 존중받기를 원합니다. 완벽주의 성향과 안테나 같은 예민한 신기(감각)를 가졌습니다.", attraction: "연하남은 감당하기 어려워하고, 자신을 무조건 예뻐해 주는 나이 차이가 많은 연상남이나 묵묵히 받아주는 오빠 같은 임수(壬)남에게 끌림을 느낍니다." },
        "壬": { traits: "우아하고 품격이 있으며, 생각이 깊고 속을 알 수 없는 묘한 분위기(노을 지는 바다)가 있습니다.", attraction: "호들갑 떠는 가벼운 남자보다는 철학이 있고 인생에 대해 진지하게 생각하는 지혜로운 남성을 선호합니다. 특히 노래와 가사를 통한 감성적인 어필(음악 선물 등)에 약합니다." },
        "癸": { traits: "여름비 내린 가로등 아래 우산 쓴 여자처럼 묘한 분위기를 풍기며 눈물과 마음이 약하지만 승부욕이 강합니다.", attraction: "나이 차이가 많이 나거나 능력/재력이 탁월한 남성에게 강하게 끌립니다. 자신을 웃게 해주는 담백한 남성이 좋으며, 남자가 매력적으로 자기 계발을 하고 있으면 알아서 곁에 남습니다." }
    }
};

const SPOUSE_TIPS = {
    "female": {
        "정재": "나의 든든한 지갑, 사치 안부리고 생활력 강함",
        "편재": "내 남편은 나의 꼬봉",
        "정관": "관계 좋음. 전통적인 남편상, 살짝 고리타분하고 책임감이 있음",
        "편관": "인터넷 소설 남주처럼 성깔있는 재벌남 스타일. 하자있음",
        "비견": "동료, 편안한 친구, 만만함",
        "겁재": "나보다 뛰어난 고수, 자극, 라이벌",
        "정인": "포용심, 남편덕을 많이 봄. 잔소리 있음",
        "편인": "부부사이 냉담, 잔소리 있음",
        "식신": "내 아들같음, 성격좋고 집안 좋음",
        "상관": "완전 사고뭉치 아들, 그냥 피곤, 눈높은 배우자, 결혼은 늦을수 있음"
    },
    "male": {
        "정재": "사치 안부림, 생활력 좋음. 찰떡 궁합",
        "편재": "예쁜 여자, 바람기있고 돈 잘벌고 잘씀",
        "정관": "내 상사같은 아내, 모시고 살아야함",
        "편관": "내 아내가 능력자, 완전히 폭군이라 기죽어 살수있음",
        "비견": "나와 비등한 동료, 편안한 친구, 만만함",
        "겁재": "나보다 고수, 자극, 라이벌, 대적 상대",
        "정인": "어머니같은 포용심, 아내덕, 잔소리 있음",
        "편인": "계모같은, 별로 사이 안좋음, 잔소리",
        "식신": "나의 딸, 아껴줌. 성격 집안 좋은 배우자",
        "상관": "활동성, 똑똑, 눈높은 배우자, 결혼은 늦을수 있음"
    }
};

const EL_INDEX = {"목":0, "화":1, "토":2, "금":3, "수":4};
function getTenGod(dmEl, otherEl) {
    if(!otherEl) return "";
    let diff = (EL_INDEX[otherEl] - EL_INDEX[dmEl] + 5) % 5;
    return TEN_GODS_MAP[diff];
}

function getExactTenGod(dayStem, targetChar) {
    if(!targetChar) return "";
    let tg = getTenGod(ELEMENTS_KR[dayStem], ELEMENTS_KR[targetChar]);
    if (!tg) return "비견"; 
    
    let isSameYinYang = YIN_YANG_ALL[dayStem] === YIN_YANG_ALL[targetChar];
    
    if (tg === "재성") return isSameYinYang ? "편재" : "정재";
    if (tg === "관성") return isSameYinYang ? "편관" : "정관";
    if (tg === "인성") return isSameYinYang ? "편인" : "정인";
    if (tg === "식상") return isSameYinYang ? "식신" : "상관";
    if (tg === "비겁") return isSameYinYang ? "비견" : "겁재";
    return tg;
}

function calculateSaju(year, month, day, hour) {
    // 1. 정확한 24절기 기반 만세력 라이브러리(lunar-javascript) 사용
    let solar = Solar.fromYmdHms(year, month, day, hour, 0, 0);
    let lunar = solar.getLunar();
    let baZi = lunar.getEightChar();
    
    let palja = {
        yS: baZi.getYearGan(), yB: baZi.getYearZhi(),
        mS: baZi.getMonthGan(), mB: baZi.getMonthZhi(),
        dS: baZi.getDayGan(), dB: baZi.getDayZhi(),
        hS: baZi.getTimeGan(), hB: baZi.getTimeZhi()
    };

    let counts = {"목":0, "화":0, "토":0, "금":0, "수":0};
    Object.values(palja).forEach(char => {
        counts[ELEMENTS_KR[char]]++;
    });

    let primaryElement = ELEMENTS_KR[palja.dS];

    // Singang / Sinyak — 상세 만세력·오늘의 운세와 같은 가중 판정(지장간 가중 · 월지 1.5배)
    let isSingang = "신약 (쓰임이 넓은 결)";
    let yongsin = "";
    try {
        const st = computeStrength(palja);
        const ys = computeYongsin(palja, st);
        isSingang = st.label === "신강" ? "신강 (힘이 모인 결)" : "신약 (쓰임이 넓은 결)";
        const yEl = ys.eokbu.element;
        yongsin = `${yEl}(${ELEMENT_HAN[yEl]}) 기운 · ${ys.eokbu.relation}`;
    } catch (_) {
        // 예외 시 기존 글자 수 근사로 대체
        const inSeongEl2 = Object.keys(EL_INDEX).find(key => getTenGod(primaryElement, key) === "인성");
        const mySideCount = counts[primaryElement] + (inSeongEl2 ? counts[inSeongEl2] : 0);
        isSingang = mySideCount >= 4 ? "신강 (힘이 모인 결)" : "신약 (쓰임이 넓은 결)";
        yongsin = "계산하지 못함";
    }

    // Genuine Sinsal Analysis
    let branches = [palja.yB, palja.mB, palja.dB, palja.hB];
    let pillars = [
        palja.yS + palja.yB,
        palja.mS + palja.mB,
        palja.dS + palja.dB,
        palja.hS + palja.hB
    ];

    let foundSinsal = [];

    // 1. 괴강살
    const GOEGANG = ["戊戌", "庚戌", "庚辰", "壬辰"];
    if (pillars.some(p => GOEGANG.includes(p))) foundSinsal.push("괴강살");

    // 2. 역마살
    const YEOKMA_MAP = {
        "申":"寅", "子":"寅", "辰":"寅",
        "寅":"申", "午":"申", "戌":"申",
        "亥":"巳", "卯":"巳", "未":"巳",
        "巳":"亥", "酉":"亥", "丑":"亥"
    };
    if (branches.includes(YEOKMA_MAP[palja.yB]) || branches.includes(YEOKMA_MAP[palja.dB])) {
        foundSinsal.push("역마살");
    }

    // 3. 천을귀인
    const CHEONEUL_MAP = {
        "甲":["丑","未"], "戊":["丑","未"], "庚":["丑","未"],
        "乙":["子","申"], "己":["子","申"],
        "丙":["亥","酉"], "丁":["亥","酉"],
        "辛":["寅","午"],
        "壬":["卯","巳"], "癸":["卯","巳"]
    };
    let cg = CHEONEUL_MAP[palja.dS];
    if (cg && (branches.includes(cg[0]) || branches.includes(cg[1]))) {
        foundSinsal.push("천을귀인");
    }

    // 4. 도화살
    const DOHWA_MAP = {
        "申":"酉", "子":"酉", "辰":"酉",
        "寅":"卯", "午":"卯", "戌":"卯",
        "亥":"子", "卯":"子", "未":"子",
        "巳":"午", "酉":"午", "丑":"午"
    };
    if (branches.includes(DOHWA_MAP[palja.yB]) || branches.includes(DOHWA_MAP[palja.dB])) foundSinsal.push("도화살");

    // 5. 홍염살
    // 홍염살 — 한국 통용표(일간→지지 1자): 乙·壬에 申을 더하던 비표준 표는 통일(제거)
    const HONG_MAP = {
        "甲":["午"], "乙":["午"], "丙":["寅"], "丁":["未"], "戊":["辰"],
        "己":["辰"], "庚":["戌"], "辛":["酉"], "壬":["子"], "癸":["申"]
    };
    if (HONG_MAP[palja.dS] && HONG_MAP[palja.dS].some(b => branches.includes(b))) foundSinsal.push("홍염살");

    let dominantSinsal = foundSinsal.length > 0 ? foundSinsal[0] : SINSAL_MAP[Math.floor(Math.random() * SINSAL_MAP.length)];

    // Genuine Dominant Ten God (격국: 월지 기준)
    let mBranchElement = ELEMENTS_KR[palja.mB];
    let dominantTenGod = getTenGod(primaryElement, mBranchElement) || "비겁";

    let dBranchMainStem = JIJANGGAN_HAN[palja.dB].split(",").pop();
    let spouseTenGod = getExactTenGod(palja.dS, dBranchMainStem);

    let vibeGroup = getVibeGroup(dominantSinsal);

    return { 
        palja, counts, primaryElement, dominantSinsal, dominantTenGod, vibeGroup,
        dBranchIdx: BRANCHES.indexOf(palja.dB), isSingang, yongsin, spouseTenGod 
    };
}

function getVibeGroup(sinsal) {
    if (["도화살", "홍염살", "역마살"].includes(sinsal)) return "charm";
    return "noble"; // Default and others map to noble
}

const YUKHAP_MAP = {
    1: 2, 2: 1, // 子-丑
    3: 0, 0: 3, // 寅-亥
    4: 11, 11: 4, // 卯-戌
    5: 10, 10: 5, // 辰-酉
    6: 9, 9: 6, // 巳-申
    7: 8, 8: 7 // 午-未
};

function findIdealPartner(userSaju) {
    let partnerDBranchIdx = YUKHAP_MAP[userSaju.dBranchIdx];
    let score = 30; // base score
    let partnerTraits = [];
    
    score += 42; 
    partnerTraits.push(`일지 육합(${BRANCHES[userSaju.dBranchIdx]}·${BRANCHES[partnerDBranchIdx]} 합)`);

    let partnerPrimaryElement = "목";
    if (userSaju.counts["수"] > userSaju.counts["화"]) {
        partnerPrimaryElement = "화";
        score += 24;
        partnerTraits.push("차가운 조후 완벽 보완(화 기운)");
    } else if (userSaju.counts["화"] > userSaju.counts["수"]) {
        partnerPrimaryElement = "수";
        score += 24;
        partnerTraits.push("뜨거운 조후 완벽 보완(수 기운)");
    } else {
        partnerPrimaryElement = "토";
        score += 20;
        partnerTraits.push("안정적인 조후 밸런스 유지");
    }
    
    score += Math.floor(Math.random() * 4); // Random variance for realism (94~100)

    let pSinsal = SINSAL_MAP[Math.floor(Math.random() * SINSAL_MAP.length)];
    let pTenGod = TEN_GODS_MAP[Math.floor(Math.random() * TEN_GODS_MAP.length)];
    let pVibeGroup = getVibeGroup(pSinsal);

    const ELEMENT_STEMS = {
        "목": ["甲", "乙"], "화": ["丙", "丁"], "토": ["戊", "己"], "금": ["庚", "辛"], "수": ["壬", "癸"]
    };
    let pDayStem = ELEMENT_STEMS[partnerPrimaryElement][Math.floor(Math.random() * 2)];

    return {
        score,
        traitsText: partnerTraits.join(" + "),
        primaryElement: partnerPrimaryElement,
        pDayStem,
        dominantSinsal: pSinsal,
        dominantTenGod: pTenGod,
        vibeGroup: pVibeGroup
    };
}

const ELEMENT_HAN = { "목": "木", "화": "火", "토": "土", "금": "金", "수": "水" };

const BODY_DICTIONARY = {
    "목": {
        bone: "수직으로 뻗은 길고 슬림한 프레임",
        flesh: "군살이 잘 붙지 않고 선이 얇은 체형",
        skin: "피부가 맑고 투명하며 얇은 편입니다",
        desc: "수직 성장의 기운으로 팔다리가 길고 슬림한 프레임"
    },
    "화": {
        bone: "위로 발산하는 뼈마디가 도드라진 프레임",
        flesh: "상체가 특히 발달하며 에너지가 밖으로 뻗어나가는 체형",
        skin: "혈색이 잘 돌고 생기 있는 붉은 기운이 감도는 피부입니다",
        desc: "위로 발산하는 기운으로 뼈마디가 도드라지고 상체가 발달한 체형"
    },
    "토": {
        bone: "중심이 단단하고 안정감 있는 뼈대",
        flesh: "근육질 또는 두툼한 살집이 잘 붙는 무게감 있는 체격",
        skin: "피부결이 매끄럽고 윤기가 흐르며 건강한 느낌을 줍니다",
        desc: "중첩과 응집의 기운으로 근육이나 살집이 잘 붙는 무게감 있는 체격"
    },
    "금": {
        bone: "어깨가 벌어지고 골격이 견고한 사각형 프레임",
        flesh: "살결이 단단하고 수축된 야무진 체형",
        skin: "피부가 희고 깨끗하며 탄력 있고 쫀쫀한 느낌을 줍니다",
        desc: "수축과 견고함의 기운으로 골격이 단단하고 다부진 프레임"
    },
    "수": {
        bone: "유연하고 곡선적인 부드러운 뼈대",
        flesh: "하체가 발달하거나 부종형으로 인해 부드러운 실루엣을 띠는 체형",
        skin: "물기를 머금은 듯 촉촉하고 부드러우며 투명한 살결을 지녔습니다",
        desc: "유연한 기운으로 부드러운 곡선의 실루엣과 하체가 발달한 체형"
    }
};

function calculateBodyType(palja, counts) {
    const dmStem = palja.dS;
    const dmElement = ELEMENTS_KR[dmStem];
    const monthBranch = palja.mB;
    
    const yangStems = ["갑", "병", "무", "경", "임"];
    const isYang = yangStems.includes(dmStem);
    const frameSize = isYang ? "밖으로 뻗어나가는 큰 골격" : "안으로 수렴하는 아담하거나 얇은 뼈대";

    const elementSilhouette = {
        "목": "나무처럼 위로 곧게 뻗은 선형 실루엣",
        "화": "위로 솟구치고 발산하는 실루엣",
        "토": "둥글고 안정감 있는 두터운 실루엣",
        "금": "각지고 단단한 다부진 실루엣",
        "수": "유연하고 부드러운 곡선 실루엣"
    };
    const silhouette = elementSilhouette[dmElement] || "조화로운 실루엣";

    const tenGodCounts = {"비겁":0, "식상":0, "재성":0, "관성":0, "인성":0};
    const stems = [palja.yS, palja.mS, palja.hS];
    const branches = [palja.yB, palja.mB, palja.dB, palja.hB];
    
    stems.forEach(char => { tenGodCounts[getTenGod(dmElement, ELEMENTS_KR[char])]++; });
    branches.forEach(char => { tenGodCounts[getTenGod(dmElement, ELEMENTS_KR[char])]++; });
    tenGodCounts["비겁"]++; 

    let maxTgCount = -1;
    let dominantTenGods = [];
    for (let tg in tenGodCounts) {
        if (tenGodCounts[tg] > maxTgCount) {
            maxTgCount = tenGodCounts[tg];
            dominantTenGods = [tg];
        } else if (tenGodCounts[tg] === maxTgCount) {
            dominantTenGods.push(tg);
        }
    }
    
    let domTenGod = dominantTenGods[0]; 
    
    const tgFlesh = {
        "비겁": "근육질이 잘 붙으며 어깨가 발달한 다부진 체형",
        "식상": "마르기보다는 통통하거나 글래머러스한 부드러운 살집",
        "재성": "뚱뚱하지도 마르지도 않은 밸런스 좋고 깔끔한 체형",
        "관성": "살이 잘 찌지 않아 마르고 슬림하며 뼈대가 도드라지는 체형",
        "인성": "움직임이 적어 하체가 발달하거나 부드럽고 유연한 살집"
    };
    const fleshDesc = tgFlesh[domTenGod] || "균형잡힌 체형";

    let maxCount = -1;
    let dominantElements = [];
    for (let el in counts) {
        if (counts[el] > maxCount) {
            maxCount = counts[el];
            dominantElements = [el];
        } else if (counts[el] === maxCount) {
            dominantElements.push(el);
        }
    }
    let domElement = dominantElements[0];

    const springSummer = ["인", "묘", "진", "사", "오", "미"];
    const isSpringSummer = springSummer.includes(monthBranch);
    const seasonDesc = isSpringSummer ? 
        "<strong>봄/여름</strong>에 태어나 발산하는 기운이 강하므로 붓기가 적고 날렵한 느낌을 줍니다." : 
        "<strong>가을/겨울</strong>에 태어나 수렴하는 기운이 강하므로 살결이 단단하고 밀도 있는 편입니다.";

    let bodyText = `당신의 체형은 기본적으로 <strong>[${isYang ? '양(陽)' : '음(陰)'}: ${frameSize}]</strong>과 <strong>[${dmElement}(${ELEMENT_HAN[dmElement]}): ${silhouette}]</strong>을 지니고 있습니다. `;
    bodyText += `<br>특히 사주 내 <strong>[${domTenGod}]</strong>의 기운이 강하게 작용하여, <strong>[${fleshDesc}]</strong>을 띠는 매력적인 체형입니다. `;
    bodyText += `<br>추가로 ${seasonDesc}`;
    bodyText += `<br>또한 살결은 사주 내 다자 오행인 <strong>${domElement}(${ELEMENT_HAN[domElement]})</strong>의 영향을 받아, <strong>${BODY_DICTIONARY[domElement].skin}</strong>`;
    
    let zeroElements = Object.keys(counts).filter(el => counts[el] === 0);
    if (zeroElements.length > 0) {
        bodyText += `<br><br><span style="font-size:0.85em; color:#888;">*참고: 사주 내 <strong>${zeroElements.join(', ')}</strong> 기운이 부족하여, 해당 오행이 관장하는 신체 부위가 상대적으로 왜소하거나 약할 수 있는 특징이 있습니다.</span>`;
    }

    return bodyText;
}

function calculateVibe(palja, dominantSinsal, sajuResult) {
    let vibeText = "";
    
    const tenGodCounts = {"비겁":0, "식상":0, "재성":0, "관성":0, "인성":0};
    const dm = ELEMENTS_KR[palja.dS];
    
    const stems = [palja.yS, palja.mS, palja.hS];
    const branches = [palja.yB, palja.mB, palja.dB, palja.hB];
    
    stems.forEach(char => { tenGodCounts[getTenGod(dm, ELEMENTS_KR[char])]++; });
    branches.forEach(char => { tenGodCounts[getTenGod(dm, ELEMENTS_KR[char])]++; });
    
    let hasSiksang = tenGodCounts["식상"] >= 3;
    let hasInseong = tenGodCounts["인성"] >= 3;
    
    if (hasSiksang && hasInseong) {
        vibeText += "화려하면서도 내면의 깊이가 느껴지는 독특하고 세련된 아우라를 풍깁니다. ";
    } else if (hasSiksang) {
        vibeText += "표현력이 뛰어나고 시선을 사로잡는 세련되고 화려한 분위기를 자아냅니다. ";
    } else if (hasInseong) {
        vibeText += "차분하고 지적인 느낌을 주며, 단아하고 정적인 클래식한 무드가 돋보입니다. ";
    } else if (tenGodCounts["관성"] >= 3) {
        vibeText += "반듯하고 신뢰감을 주는 절제된 매력과 고급스러운 아우라를 지녔습니다. ";
    } else if (tenGodCounts["재성"] >= 3) {
        vibeText += "현실감각이 뛰어나며 사람을 편안하게 이끄는 부드럽고 여유로운 분위기를 풍깁니다. ";
    } else if (tenGodCounts["비겁"] >= 3) {
        vibeText += "주관이 뚜렷하고 당당하며, 사람을 끌어당기는 독립적이고 강렬한 에너지를 발산합니다. ";
    } else {
        vibeText += "다양한 기운이 조화롭게 섞여 튀지 않으면서도 안정감 있고 부드러운 매력을 줍니다. ";
    }
    
    if (dominantSinsal.includes("도화살") && dominantSinsal.includes("홍염살")) {
        vibeText += "<br><br>특히 <strong>도화살</strong>과 <strong>홍염살</strong>을 모두 갖추어, 스치기만 해도 사람의 시선을 끄는 강력한 매력 포인트(예: 깊은 눈매, 매혹적인 미소)가 외모에 묻어납니다.";
    } else if (dominantSinsal.includes("도화살")) {
        vibeText += "<br><br>또한 <strong>도화살</strong>의 영향으로, 가만히 있어도 타인의 이목을 집중시키는 특유의 매력과 스타성이 외모에 묻어납니다.";
    } else if (dominantSinsal.includes("홍염살")) {
        vibeText += "<br><br>또한 <strong>홍염살</strong>의 영향으로, 웃을 때 유독 매력적이거나 특정 표정에서 짙은 호소력을 지닌 사랑스러운 분위기가 돋보입니다.";
    } else if (dominantSinsal.includes("화개살")) {
        vibeText += "<br><br>또한 <strong>화개살</strong>의 영향으로, 화려함을 좇기보다 내면의 고독함이 묻어나는 깊고 신비로운 분위기가 외모에 배어 있습니다.";
    }
    
    return vibeText;
}

function generateAnalysis(sajuResult, pronoun = "당신") {
    const bodyText = calculateBodyType(sajuResult.palja, sajuResult.counts);
    const vibeText = calculateVibe(sajuResult.palja, sajuResult.dominantSinsal, sajuResult);
    
    const elData = ELEMENT_TRAITS[sajuResult.primaryElement];
    const tenGodData = TENGODS_DATA[sajuResult.dominantTenGod];
    const faceText = `얼굴은 ${elData.face} 또한 십성 '${sajuResult.dominantTenGod}'의 영향으로 ${tenGodData.desc}`;
    
    return {
        body: bodyText,
        face: faceText,
        vibe: vibeText
    };
}

function generatePartnerAnalysis(element, sinsal, tengod, pronoun = "당신") {
    const elData = BODY_DICTIONARY[element];
    const elFaceData = ELEMENT_TRAITS[element];
    const tenGodData = TENGODS_DATA[tengod];
    const sinsalData = SINSAL_DATA[sinsal];

    const elementSilhouette = {
        "목": "나무처럼 위로 곧게 뻗은 선형 실루엣",
        "화": "위로 솟구치고 발산하는 실루엣",
        "토": "둥글고 안정감 있는 두터운 실루엣",
        "금": "각지고 단단한 다부진 실루엣",
        "수": "유연하고 부드러운 곡선 실루엣"
    };

    const tgFlesh = {
        "비겁": "근육질이 잘 붙으며 어깨가 발달한 다부진 체형",
        "식상": "마르기보다는 통통하거나 글래머러스한 부드러운 살집",
        "재성": "뚱뚱하지도 마르지도 않은 밸런스 좋고 깔끔한 체형",
        "관성": "살이 잘 찌지 않아 마르고 슬림하며 뼈대가 도드라지는 체형",
        "인성": "움직임이 적어 하체가 발달하거나 부드럽고 유연한 살집"
    };

    const silhouette = elementSilhouette[element] || "조화로운 실루엣";
    const fleshDesc = tgFlesh[tengod] || "균형잡힌 체형";

    const bodyText = `${pronoun}의 체형은 기본적으로 <strong>[${element}(${ELEMENT_HAN[element]}): ${silhouette}]</strong>을 지니고 있습니다. <br>특히 <strong>[${tengod}]</strong>의 기운이 작용하여, <strong>[${fleshDesc}]</strong>을 띠는 매력적인 체형입니다. <br>또한 지배적인 기운의 영향으로 <strong>${elData.skin}</strong>`;
    const faceText = `얼굴은 ${elFaceData.face} 그리고 십성 '${tengod}'의 영향으로 ${tenGodData.desc}`;
    const vibeText = `신살 '${sinsal}'이 더해져, ${sinsalData.desc}`;

    return {
        body: bodyText,
        face: faceText,
        vibe: vibeText
    };
}

function calculateLoveScore(sajuResult, gender) {
    const today = Solar.fromDate(new Date());
    const currentYearBaZi = today.getLunar().getEightChar();
    const cYearStem = currentYearBaZi.getYearGan();
    const cYearBranch = currentYearBaZi.getYearZhi();
    
    let score = 1.0; // Base score
    const palja = sajuResult.palja;
    const dS = palja.dS;
    const dB = palja.dB;
    const primaryElement = ELEMENTS_KR[dS];

    // 합(合) 로직: 육합 (+2점)
    const YUKHAP_MAP = {
        "子":"丑", "丑":"子", "寅":"亥", "亥":"寅", 
        "卯":"戌", "戌":"卯", "辰":"酉", "酉":"辰", 
        "巳":"申", "申":"巳", "午":"未", "未":"午"
    };
    if (YUKHAP_MAP[dB] === cYearBranch) score += 2.0;

    // 지장간 암합 (+1.5점)
    const CHEONGAN_HAP = {
        "甲":"己", "己":"甲", "乙":"庚", "庚":"乙",
        "丙":"辛", "辛":"丙", "丁":"壬", "壬":"丁",
        "戊":"癸", "癸":"戊"
    };
    const dbJijanggan = JIJANGGAN_HAN[dB].split(",");
    const ybJijanggan = JIJANGGAN_HAN[cYearBranch].split(",");
    let amhap = false;
    dbJijanggan.forEach(d_char => {
        ybJijanggan.forEach(y_char => {
            if (CHEONGAN_HAP[d_char] === y_char) amhap = true;
        });
    });
    if (amhap) score += 1.5;

    // 십성(十星) 로직 (+1.5점)
    const tgStem = getTenGod(primaryElement, ELEMENTS_KR[cYearStem]);
    const tgBranch = getTenGod(primaryElement, ELEMENTS_KR[cYearBranch]);
    if (gender === 'male' && (tgStem === "재성" || tgBranch === "재성")) score += 1.5;
    if (gender === 'female' && (tgStem === "관성" || tgBranch === "관성")) score += 1.5;

    // 신살(神殺) 로직 (+1점)
    const DOHWA_MAP = {
        "申":"酉", "子":"酉", "辰":"酉", "寅":"卯", "午":"卯", "戌":"卯",
        "亥":"子", "卯":"子", "未":"子", "巳":"午", "酉":"午", "丑":"午"
    };
    if (DOHWA_MAP[palja.yB] === cYearBranch || DOHWA_MAP[dB] === cYearBranch) score += 1.0;
    
    // 홍염살 — 한국 통용표(일간→지지 1자): 乙·壬에 申을 더하던 비표준 표는 통일(제거)
    const HONG_MAP = {
        "甲":["午"], "乙":["午"], "丙":["寅"], "丁":["未"], "戊":["辰"],
        "己":["辰"], "庚":["戌"], "辛":["酉"], "壬":["子"], "癸":["申"]
    };
    if (HONG_MAP[dS] && HONG_MAP[dS].includes(cYearBranch)) score += 1.0;

    // 충(沖) 로직 (+0.5점)
    const CHUNG_MAP = {
        "子":"午", "午":"子", "丑":"未", "未":"丑", "寅":"申", "申":"寅",
        "卯":"酉", "酉":"卯", "辰":"戌", "戌":"辰", "巳":"亥", "亥":"巳"
    };
    if (CHUNG_MAP[dB] === cYearBranch) score += 0.5;

    return Math.max(0.0, Math.min(score, 5.0));
}

function calculateTodayLoveScore(sajuResult, gender) {
    const today = Solar.fromDate(new Date());
    const currentBaZi = today.getLunar().getEightChar();
    const cDayStem = currentBaZi.getDayGan();
    const cDayBranch = currentBaZi.getDayZhi();
    
    let score = 1.0;
    const palja = sajuResult.palja;
    const dS = palja.dS;
    const dB = palja.dB;
    const primaryElement = ELEMENTS_KR[dS];

    const YUKHAP_MAP = {
        "子":"丑", "丑":"子", "寅":"亥", "亥":"寅", 
        "卯":"戌", "戌":"卯", "辰":"酉", "酉":"辰", 
        "巳":"申", "申":"巳", "午":"未", "未":"午"
    };
    if (YUKHAP_MAP[dB] === cDayBranch) score += 2.0;

    const CHEONGAN_HAP = {
        "甲":"己", "己":"甲", "乙":"庚", "庚":"乙",
        "丙":"辛", "辛":"丙", "丁":"壬", "壬":"丁",
        "戊":"癸", "癸":"戊"
    };
    const dbJijanggan = JIJANGGAN_HAN[dB].split(",");
    const cbJijanggan = JIJANGGAN_HAN[cDayBranch].split(",");
    let amhap = false;
    dbJijanggan.forEach(d_char => {
        cbJijanggan.forEach(c_char => {
            if (CHEONGAN_HAP[d_char] === c_char) amhap = true;
        });
    });
    if (amhap) score += 1.5;

    const tgStem = getTenGod(primaryElement, ELEMENTS_KR[cDayStem]);
    const tgBranch = getTenGod(primaryElement, ELEMENTS_KR[cDayBranch]);
    if (gender === 'male' && (tgStem === "재성" || tgBranch === "재성")) score += 1.5;
    if (gender === 'female' && (tgStem === "관성" || tgBranch === "관성")) score += 1.5;

    const DOHWA_MAP = {
        "申":"酉", "子":"酉", "辰":"酉", "寅":"卯", "午":"卯", "戌":"卯",
        "亥":"子", "卯":"子", "未":"子", "巳":"午", "酉":"午", "丑":"午"
    };
    if (DOHWA_MAP[palja.yB] === cDayBranch || DOHWA_MAP[dB] === cDayBranch) score += 1.0;
    
    // 홍염살 — 한국 통용표(일간→지지 1자): 乙·壬에 申을 더하던 비표준 표는 통일(제거)
    const HONG_MAP = {
        "甲":["午"], "乙":["午"], "丙":["寅"], "丁":["未"], "戊":["辰"],
        "己":["辰"], "庚":["戌"], "辛":["酉"], "壬":["子"], "癸":["申"]
    };
    if (HONG_MAP[dS] && HONG_MAP[dS].includes(cDayBranch)) score += 1.0;

    const CHUNG_MAP = {
        "子":"午", "午":"子", "丑":"未", "未":"丑", "寅":"申", "申":"寅",
        "卯":"酉", "酉":"卯", "辰":"戌", "戌":"辰", "巳":"亥", "亥":"巳"
    };
    if (CHUNG_MAP[dB] === cDayBranch) score += 0.5;

    return Math.max(0.0, Math.min(score, 5.0));
}

function calculateMonthLoveScore(sajuResult, gender) {
    const today = Solar.fromDate(new Date());
    const currentBaZi = today.getLunar().getEightChar();
    const cMonthStem = currentBaZi.getMonthGan();
    const cMonthBranch = currentBaZi.getMonthZhi();
    
    let score = 1.0;
    const palja = sajuResult.palja;
    const dS = palja.dS;
    const dB = palja.dB;
    const primaryElement = ELEMENTS_KR[dS];

    const YUKHAP_MAP = {
        "子":"丑", "丑":"子", "寅":"亥", "亥":"寅", 
        "卯":"戌", "戌":"卯", "辰":"酉", "酉":"辰", 
        "巳":"申", "申":"巳", "午":"未", "未":"午"
    };
    if (YUKHAP_MAP[dB] === cMonthBranch) score += 2.0;

    const CHEONGAN_HAP = {
        "甲":"己", "己":"甲", "乙":"庚", "庚":"乙",
        "丙":"辛", "辛":"丙", "丁":"壬", "壬":"丁",
        "戊":"癸", "癸":"戊"
    };
    const dbJijanggan = JIJANGGAN_HAN[dB].split(",");
    const mbJijanggan = JIJANGGAN_HAN[cMonthBranch].split(",");
    let amhap = false;
    dbJijanggan.forEach(d_char => {
        mbJijanggan.forEach(m_char => {
            if (CHEONGAN_HAP[d_char] === m_char) amhap = true;
        });
    });
    if (amhap) score += 1.5;

    const tgStem = getTenGod(primaryElement, ELEMENTS_KR[cMonthStem]);
    const tgBranch = getTenGod(primaryElement, ELEMENTS_KR[cMonthBranch]);
    if (gender === 'male' && (tgStem === "재성" || tgBranch === "재성")) score += 1.5;
    if (gender === 'female' && (tgStem === "관성" || tgBranch === "관성")) score += 1.5;

    const DOHWA_MAP = {
        "申":"酉", "子":"酉", "辰":"酉", "寅":"卯", "午":"卯", "戌":"卯",
        "亥":"子", "卯":"子", "未":"子", "巳":"午", "酉":"午", "丑":"午"
    };
    if (DOHWA_MAP[palja.yB] === cMonthBranch || DOHWA_MAP[dB] === cMonthBranch) score += 1.0;
    
    // 홍염살 — 한국 통용표(일간→지지 1자): 乙·壬에 申을 더하던 비표준 표는 통일(제거)
    const HONG_MAP = {
        "甲":["午"], "乙":["午"], "丙":["寅"], "丁":["未"], "戊":["辰"],
        "己":["辰"], "庚":["戌"], "辛":["酉"], "壬":["子"], "癸":["申"]
    };
    if (HONG_MAP[dS] && HONG_MAP[dS].includes(cMonthBranch)) score += 1.0;

    const CHUNG_MAP = {
        "子":"午", "午":"子", "丑":"未", "未":"丑", "寅":"申", "申":"寅",
        "卯":"酉", "酉":"卯", "辰":"戌", "戌":"辰", "巳":"亥", "亥":"巳"
    };
    if (CHUNG_MAP[dB] === cMonthBranch) score += 0.5;

    return Math.max(0.0, Math.min(score, 5.0));
}

function getSecretLoveComment(sajuResult, gender) {
    const palja = sajuResult.palja;
    const dS = palja.dS;
    
    const targetTenGod = gender === 'male' ? "편재" : "편관";
    
    const checkJijanggan = (branch) => {
        const chars = JIJANGGAN_HAN[branch].split(",");
        for (let char of chars) {
            if (getExactTenGod(dS, char) === targetTenGod) return true;
        }
        return false;
    };

    const hasInSocial = checkJijanggan(palja.yB) || checkJijanggan(palja.mB);
    const hasInPrivate = checkJijanggan(palja.dB) || checkJijanggan(palja.hB);

    if (hasInSocial && hasInPrivate) return "사회활동과 사적인 관계 모두에서 은밀하고 깊은 만남이 생길 수 있어요.";
    if (hasInSocial) return "회사/사회활동에서 은밀한 만남이 생길 수 있어요.";
    if (hasInPrivate) return "개인/주변관계에서 은밀한 만남이 생길 수 있어요.";
    
    return ""; // 조건(남자 편재, 여자 편관)에 해당하지 않으면 코멘트 없음
}

// 사주 귀격(희소성) 등급 + 고전 세부 해석·비밀(은밀한 끌림·친밀 궁합)·재물 성향 참고 섹션 — 홈 사주 결과에 붙인다
function renderNobleSection(name, sajuResult) {
    const root = document.getElementById('noble-section');
    if (!root || !sajuResult || !sajuResult.palja) return;
    try {
        const noble = evaluateNobleSaju(sajuResult.palja);
        if (!noble) { root.innerHTML = ''; return; }
        renderNobleBlock(root, {
            keyPrefix: 'home',
            noble,
            palja: sajuResult.palja,
            name,
            freeTitle: '👑 사주 귀격(희소성) 등급',
            shareUrl: location.origin + '/#appearance',
            showClassic: true,
            showSecret: true,
            showWealth: true
        });
    } catch (e) {
        console.warn('[noble] render failed:', e && e.message || e);
        root.innerHTML = '';
    }
}

/* 🌙 낮사밤사(#tendency) 카드 바로 아래 — 비밀 해석 아코디언 하나만 붙인다.
 *   카드 안내 문구의 '아래 비밀 해석' 링크·'비밀 해석 바로 보기' 버튼이 이 아코디언으로 이어진다. */
function renderTendencyNobleSection(name, palja) {
    const root = document.getElementById('tendency-noble-section');
    if (!root || !palja) return null;
    try {
        const noble = evaluateNobleSaju(palja);
        if (!noble) { root.innerHTML = ''; root.classList.add('hidden'); return null; }
        root.classList.remove('hidden');
        renderNobleBlock(root, {
            keyPrefix: 'tendency',
            noble,
            palja,
            name,
            freeTitle: '👑 사주 귀격(희소성) 등급',
            shareUrl: location.origin + '/#tendency',
            showFree: false,
            showClassic: false,
            showSecret: true,
            showWealth: false
        });
        return noble;
    } catch (e) {
        console.warn('[noble] tendency render failed:', e && e.message || e);
        root.innerHTML = '';
        return null;
    }
}

/* 🌗 낮사밤사 — 반전 성향 점수 카드 (외모 결과 / 독립 #tendency 화면 공용)
 *   · #fortune(내 사주 보기·오늘 운세) 결과 안에는 넣지 않는다 — 별도 #tendency 화면·퀵메뉴에서만 본다 */

function renderAppearanceTendency(name, palja) {
    const host = document.getElementById('tendency-card-appearance');
    if (!host) return;
    if (!palja) { host.innerHTML = ''; return; }
    try {
        const t = evaluateTendency(palja);
        if (!t) { host.innerHTML = ''; return; }
        setTendencyCard(host, t, { key: 'appearance', name, variant: 'full' });
        const card = host.querySelector('.tend-card');
        if (card) prepareShareImage('tend-appearance', { element: card, filename: 'saju-match-namsa.png', backgroundColor: '#fffdf9', delay: 1300 });
    } catch (e) {
        console.warn('[tendency] appearance render failed:', e && e.message || e);
        host.innerHTML = '';
    }
}

/* 오늘의 운세 결과 — 탭별 해석 카드마다 쌍따옴표 후킹 한마디 + 섹션 공유 버튼 */
function decorateFortuneAnalysisCards(palja, today) {
    if (!palja) return;
    const seedBase = `${palja.dS}${palja.dB}|${today && today.stem || ''}${today && today.branch || ''}|${today && today.tenGod || ''}`;
    const defs = [
        { sel: '#c-tab-overall .analysis-box', id: 'c-box-overall', key: 'overall', label: '오늘의 종합 운세' },
        { sel: '#c-tab-work .analysis-box', id: 'c-box-work', key: 'work', label: '직장·학업 운세' },
        { sel: '#c-tab-romance .analysis-box', id: 'c-box-romance', key: 'romance', label: '연애·대인 운세' },
        { sel: '#c-tab-wealth .analysis-box', id: 'c-box-wealth', key: 'wealth', label: '재물·투자 운세' },
        { sel: '#c-tab-health .analysis-box', id: 'c-box-health', key: 'health', label: '건강·심리 운세' }
    ];
    defs.forEach(d => {
        const box = document.querySelector(d.sel);
        if (!box) return;
        box.id = d.id;
        box.setAttribute('data-share-scope', '1');
        // 점수 구간(high 80↑ / mid 60~79 / low <60)에 맞는 후킹 문구 묶음에서만 고른다 — 점수와 문구가 모순되지 않게
        const score = today && today.scores ? today.scores[d.key] : 80;
        const band = scoreBand(score);
        const hookEntry = FORTUNE_HOOKS[d.key];
        const hookPool = Array.isArray(hookEntry) ? hookEntry : (hookEntry[band] || hookEntry.mid || []);
        const hook = pickHook(hookPool, `${seedBase}|${d.key}|${band}`);
        // 재조회·탭 이동으로 다시 장식될 때마다 이전 후킹 문구·워터마크·공유 버튼을 전부 걷어낸 뒤 새로 1개씩만 넣는다
        box.querySelectorAll(':scope > .hook-quote, :scope > .share-card-brand, :scope > .sec-share-row').forEach(n => n.remove());
        box.insertAdjacentHTML('afterbegin', `<p class="hook-quote">“${escHook(hook)}”</p>`);
        const shareTenGod = (today && (today.tenGodLabel || today.tenGod)) || '';
        box.insertAdjacentHTML('beforeend', shareBtnHtml({
            target: '#' + d.id,
            title: `오늘의 ${d.label} — 사주 매치`,
            text: `“${hook}” 오늘의 ${d.label}${shareTenGod ? ` [${shareTenGod}]` : ''} — 너는 오늘 몇 점?`,
            url: location.origin + '/#fortune',
            filename: `saju-match-fortune-${d.key}.png`,
            bg: '#ffffff',
            cache: `fortune-${d.key}`
        }));
    });
    const remedyBox = document.querySelector('#consulting-result-section .remedy-box');
    if (remedyBox) {
        remedyBox.id = 'c-box-remedy';
        remedyBox.setAttribute('data-share-scope', '1');
        const hookR = pickHook(FORTUNE_HOOKS.remedy, `${seedBase}|remedy`);
        remedyBox.querySelectorAll(':scope > .hook-quote, :scope > .share-card-brand, :scope > .sec-share-row').forEach(n => n.remove());
        const h4 = remedyBox.querySelector('h4');
        if (h4) h4.insertAdjacentHTML('afterend', `<p class="hook-quote small">“${escHook(hookR)}”</p>`);
        remedyBox.insertAdjacentHTML('beforeend', shareBtnHtml({
            target: '#c-box-remedy',
            title: '오늘의 개운법 — 사주 매치',
            text: `“${hookR}” 오늘의 개운법 — 너에게도 통할까?`,
            url: location.origin + '/#fortune',
            filename: 'saju-match-remedy.png',
            bg: '#fffbeb',
            cache: 'fortune-remedy'
        }));
    }
}

/* 외모·이상형 결과 — 두 해석 카드에 섹션 공유 버튼 */
function decorateAppearanceBoxes(name, sajuResult) {
    if (!sajuResult || !sajuResult.palja) return;
    const palja = sajuResult.palja;
    const seed = `${palja.dS}${palja.dB}|${name || ''}`;
    const defs = [
        { id: 'a-box-look', key: 'vibe', label: '퍼스널 체형 & 분위기 분석', file: 'saju-match-appearance-look.png' },
        { id: 'a-box-personality', key: 'personality', label: '성향 및 연애 팁', file: 'saju-match-appearance-personality.png' }
    ];
    defs.forEach(d => {
        const box = document.getElementById(d.id);
        if (!box) return;
        box.setAttribute('data-share-scope', '1');
        const hook = pickHook(APPEARANCE_HOOKS[d.key], `${seed}|${d.key}`);
        box.querySelectorAll(':scope > .hook-quote, :scope > .share-card-brand, :scope > .sec-share-row').forEach(n => n.remove());
        box.insertAdjacentHTML('afterbegin', `<p class="hook-quote">“${escHook(hook)}”</p>`);
        box.insertAdjacentHTML('beforeend', shareBtnHtml({
            target: '#' + d.id,
            title: `${d.label} — 사주 매치`,
            text: `“${hook}” ${name ? name + '님' : '나'}의 ${d.label} — 너는 어떤 타입?`,
            url: location.origin + '/#appearance',
            filename: d.file,
            bg: '#ffffff',
            cache: `appearance-${d.key}`
        }));
    });
}

function renderManseGrid(sajuResult) {
    const grid = document.getElementById('manse-grid');
    grid.innerHTML = '';
    
    const pillars = [
        { name: "시주", s: sajuResult.palja.hS, b: sajuResult.palja.hB },
        { name: "일주(나)", s: sajuResult.palja.dS, b: sajuResult.palja.dB },
        { name: "월주", s: sajuResult.palja.mS, b: sajuResult.palja.mB },
        { name: "년주", s: sajuResult.palja.yS, b: sajuResult.palja.yB }
    ];

    pillars.forEach(p => {
        const isMe = p.name === "일주(나)";
        const dm = sajuResult.primaryElement;
        
        let tgStem = isMe ? "일간" : getExactTenGod(sajuResult.palja.dS, p.s);
        let tgBranch = getExactTenGod(sajuResult.palja.dS, p.b);
        let jj = JIJANGGAN_HAN[p.b];

        let sClass = ELEMENT_CLASSES[ELEMENTS_KR[p.s]] || "";
        let bClass = ELEMENT_CLASSES[ELEMENTS_KR[p.b]] || "";

        grid.innerHTML += `
            <div class="m-col">
                <div class="m-header">${p.name}</div>
                <div class="m-cell">
                    <span class="m-info">${tgStem}</span>
                    <span class="m-char ${sClass}">${p.s}</span>
                </div>
                <div class="m-cell">
                    <span class="m-char ${bClass}">${p.b}</span>
                    <span class="m-info">${tgBranch}</span>
                </div>
                <div class="jijanggan">${jj}</div>
            </div>
        `;
    });

    document.getElementById('saju-strength').querySelector('.stat-val').textContent = sajuResult.isSingang;
    document.getElementById('saju-yongsin').querySelector('.stat-val').textContent = sajuResult.yongsin;

    const distContainer = document.getElementById('element-dist');
    distContainer.innerHTML = '';
    
    // Sort elements by standard order
    const order = ["목", "화", "토", "금", "수"];
    order.forEach(el => {
        let count = sajuResult.counts[el];
        let pct = (count / 8) * 100;
        let color = ELEMENT_COLORS[el];
        let elCls = ELEMENT_CLASSES[el] || "";
        distContainer.innerHTML += `
            <div class="e-bar-wrap">
                <div class="e-bar-label ${elCls}">${el}</div>
                <div class="e-bar-bg">
                    <div class="e-bar-fill${el === "금" ? " is-metal" : ""}" style="width: ${pct}%; background-color: ${color}"></div>
                </div>
                <div style="font-size:0.65rem; color:#666;">${count}</div>
            </div>
        `;
    });
}

// 생년월일 입력: 연도 4자리 직접 입력 + 월·일 선택 → 기존 YYYY-MM-DD 값은 hidden #user-dob 에 동기화
function dobDaysInMonth(year, month) {
    const m = Number(month);
    if (!m) return 31;
    const y = /^\d{4}$/.test(year || '') ? Number(year) : 2000; // 연도 미입력 시 윤년 기준(2월 29일까지)
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function isValidDobStr(str) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str || '')) return false;
    const [y, m, d] = str.split('-').map(Number);
    if (y < 1900 || y > new Date().getFullYear()) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

(function initHomeDobInput() {
    const yEl = document.getElementById('user-dob-y');
    const mEl = document.getElementById('user-dob-m');
    const dEl = document.getElementById('user-dob-d');
    const hidden = document.getElementById('user-dob');
    if (!yEl || !mEl || !dEl || !hidden) return;
    const sync = () => {
        const y = yEl.value.replace(/[^0-9]/g, '').slice(0, 4);
        if (yEl.value !== y) yEl.value = y;
        const mo = mEl.value;
        const maxD = dobDaysInMonth(y, mo);
        if (dEl.dataset.max !== String(maxD)) {
            const cur = dEl.value;
            let html = '<option value="">일</option>';
            for (let i = 1; i <= maxD; i++) html += `<option value="${i}">${i}일</option>`;
            dEl.innerHTML = html;
            dEl.dataset.max = String(maxD);
            dEl.value = (cur && Number(cur) <= maxD) ? cur : (cur ? String(maxD) : '');
        }
        const d = dEl.value;
        hidden.value = (/^\d{4}$/.test(y) && mo && d) ? `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}` : '';
    };
    yEl.addEventListener('input', sync);
    yEl.addEventListener('change', sync);
    mEl.addEventListener('change', sync);
    dEl.addEventListener('change', sync);
    sync();
})();

document.getElementById('user-time').addEventListener('input', function(e) {
    let val = e.target.value.replace(/[^0-9]/g, '');
    if (val.length > 2) {
        val = val.substring(0, 2) + ':' + val.substring(2, 4);
    }
    e.target.value = val;
});

// UI Flow — 홈 시안 B: 폼 제출(주 버튼 '사주 보기') → 오늘 운세·내 사주(#fortune)
// (기존 외모·이상형 찾기는 '더 많은 메뉴'의 #btn-submit-appearance 버튼으로 옮겼다)
document.getElementById('saju-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await runHomeEntry(
        () => startConsultingAnalysis({ push: true }),
        () => showFormHint(entryHintFor('fortune'))
    );
});

async function startAppearanceAnalysis(opts = {}) {
    const name = document.getElementById('user-name').value.trim();
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const gender = genderEl ? genderEl.value : '';
    const dob = document.getElementById('user-dob').value;
    const time = document.getElementById('user-time').value.trim();

    if (isHomeTimeUnknown()) { showFormHint('외모·이상형 풀이는 태어난 시간이 필요해요. 태어난 시간을 입력하거나 ‘시간 모름’을 해제해 주세요.', 'time'); return false; }
    if(!name || !dob || !time) { showFormHint(entryHintFor('appearance')); return false; }
    if(!isValidDobStr(dob)) { showFormHint('생년월일을 정확히 입력해주세요.', 'dob'); return false; }
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { showFormHint('태어난 시간을 24시간 형식(HHMM)으로 정확히 입력해주세요.', 'time'); return false; }
    if (typeof Solar === 'undefined') { showFormHint('계산 모듈을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'notice'); return false; }

    saveSajuSession({ name, gender, dob, time });

    const navToken = beginSajuView('appearance', opts.push !== false);
    sajuViewRendered.appearance = false;
    showOnlySajuScreen('loading-section');

    const [year, month, day] = dob.split('-').map(Number);
    const [hour] = time.split(':').map(Number);

    const sajuResult = calculateSaju(year, month, day, hour);

    // 검색 히스토리 저장(공통 로거 · saju-search-log.js) — 화면 전환을 막지 않도록 백그라운드로 보내고,
    // 같은 탭에서 30초 안에 같은 입력이 다시 들어오면(더블클릭·뒤로가기 복원) 한 번만 남긴다.
    if (opts.save !== false) {
        logSajuSearch({
            name: name, dob: dob, time: time, gender: gender,
            source: "home/appearance", lang: currentSajuLang(),
            primaryElement: sajuResult.primaryElement,
            dominantTenGod: sajuResult.dominantTenGod
        });
    }
    window.currentUserSession = {
        name: name,
        gender: gender,
        dob: dob,
        time: time,
        sajuResult: sajuResult
    };
    const analysis = generateAnalysis(sajuResult);
    const partnerData = findIdealPartner(sajuResult);

    const gPrefix = gender === 'male' ? 'm' : 'f';
    const pPrefix = gender === 'male' ? 'f' : 'm'; 
    const gKr = gender === 'male' ? '남성' : '여성';
    const pKr = gender === 'male' ? '여성' : '남성';

    let mainVibe = sajuResult.vibeGroup || "noble";
    if (sajuResult.dominantTenGod === "식상" || sajuResult.dominantTenGod === "재성") {
        mainVibe = "charm";
    }
    
    let partnerVibe = partnerData.vibeGroup || "noble";
    if (partnerData.dominantTenGod === "식상" || partnerData.dominantTenGod === "재성") {
        partnerVibe = "charm";
    }

    const mainFolder = `assets/appearance_types/${gKr}/${sajuResult.primaryElement}_${sajuResult.dominantTenGod}_${mainVibe}`;
    const partnerFolder = `assets/appearance_types/${pKr}/${partnerData.primaryElement}_${partnerData.dominantTenGod}_${partnerVibe}`;

    const fallbackFilters = {
        "비겁": "contrast(1.1) brightness(1.05)",
        "식상": "brightness(1.15) saturate(1.2)",
        "재성": "contrast(1.2) grayscale(0.2)",
        "관성": "contrast(1.3) brightness(0.9)",
        "인성": "saturate(0.8) brightness(1.1)"
    };

    const imgsInfo = [
        { el: 'main', 
          urls: [
            `${mainFolder}/face1.png`,
            `${mainFolder}/face1.jpg`,
            `${mainFolder}/face.png`,
            `${mainFolder}/face.jpg`,
            `assets/${gPrefix}_face_${sajuResult.dominantTenGod}.jpg`
          ], 
          filter: fallbackFilters[sajuResult.dominantTenGod] 
        },
        { el: 'partner', 
          urls: [
            `${partnerFolder}/face1.png`,
            `${partnerFolder}/face1.jpg`,
            `${partnerFolder}/face.png`,
            `${partnerFolder}/face.jpg`,
            `assets/${pPrefix}_face_${partnerData.dominantTenGod}.jpg`
          ], 
          filter: fallbackFilters[partnerData.dominantTenGod] 
        }
    ];

    let loadedSrcs = {};
    let finalFilters = {};
    let imagesLoaded = 0;

    const checkLoad = () => {
        if (navToken !== sajuNavToken) return; // 뒤로가기 등으로 화면을 벗어나면 무시
        imagesLoaded++;
        if(imagesLoaded >= 2) { 
            if (navToken !== sajuNavToken) return;
            renderResult(name, sajuResult, analysis, loadedSrcs.main, finalFilters.main, gender);
            renderManseGrid(sajuResult); // Add Manse Grid rendering
            renderAppearanceTendency(name, sajuResult.palja); // 🌗 낮사밤사 반전 성향 점수
            decorateAppearanceBoxes(name, sajuResult);
            renderNobleSection(name, sajuResult); // 사주 귀격 등급 · 심층/비밀 잠금 섹션
            renderPartnerResult(partnerData, loadedSrcs.partner, finalFilters.partner, gender);
            renderWealthDirection('wd-section', sajuResult);
            markViewRendered('appearance');
            sajuPendingView = null;
            showOnlySajuScreen('result-section');
            setTimeout(() => {
                triggerAdSense('ad-result-bottom');
            }, 600);
            // 공유 버튼을 눌렀을 때 지체 없이 공유할 수 있도록 미리 결과 이미지를 준비
            prepareShareImage('appearance', {
                element: document.getElementById('capture-area'),
                filename: 'saju-match-result.png'
            });
        }
    };

    imgsInfo.forEach(item => {
        let urlIndex = 0;
        const img = new Image();
        
        img.onload = () => {
            loadedSrcs[item.el] = item.urls[urlIndex];
            // Apply filter only if it fell back to the root TenGod image (last url)
            finalFilters[item.el] = (urlIndex === item.urls.length - 1) ? item.filter : "none"; 
            checkLoad();
        };
        img.onerror = () => {
            urlIndex++;
            if (urlIndex < item.urls.length) {
                img.src = item.urls[urlIndex];
            } else {
                loadedSrcs[item.el] = item.urls[item.urls.length - 1];
                finalFilters[item.el] = item.filter;
                checkLoad();
            }
        };
        img.src = item.urls[urlIndex];
    });
    return true;
}

document.getElementById('back-btn').addEventListener('click', () => {
    goSajuHome();
});

function renderResult(name, sajuResult, analysis, imgSrc, filter, gender) {
    document.getElementById('result-name').textContent = name;
    
    document.getElementById('primary-element').innerHTML = `${ELEMENT_LABELS[sajuResult.primaryElement]}`;
    document.getElementById('card-bg').style.background = `linear-gradient(135deg, ${ELEMENT_TINTS[sajuResult.primaryElement] || ELEMENT_COLORS[sajuResult.primaryElement]}, transparent)`;

    const elShortDesc = {
        "목": "길고 시원시원함",
        "화": "뚜렷하고 강렬함",
        "토": "안정적이고 조화로움",
        "금": "선명하고 입체적임",
        "수": "둥글고 부드러움"
    };

    document.getElementById('tengod-tag').textContent = `인상: ${sajuResult.dominantTenGod} - ${TENGODS_DATA[sajuResult.dominantTenGod].label}`;
    document.getElementById('sinsal-tag').textContent = `분위기: ${sajuResult.dominantSinsal} - ${SINSAL_DATA[sajuResult.dominantSinsal].label}`;
    document.getElementById('element-tag').textContent = `체형: ${sajuResult.primaryElement} - ${elShortDesc[sajuResult.primaryElement]}`;

    const _hookSeed = `${sajuResult.palja.dS}${sajuResult.palja.dB}|${name || ''}`;
    const _hBody = pickHook(APPEARANCE_HOOKS.body, _hookSeed + '|body');
    const _hFace = pickHook(APPEARANCE_HOOKS.face, _hookSeed + '|face');
    const _hVibe = pickHook(APPEARANCE_HOOKS.vibe, _hookSeed + '|vibe');
    document.getElementById('combined-analysis').innerHTML = `
        <div style="margin-bottom: 1.2rem; line-height: 1.6;">
            <p class="hook-quote small">“${escHook(_hBody)}”</p>
            <strong style="color:var(--primary); font-size:1.1rem; display:block; margin-bottom: 0.5rem;">[체형 특징]</strong>
            ${analysis.body}
        </div>
        <div style="margin-bottom: 1.2rem; line-height: 1.6;">
            <p class="hook-quote small">“${escHook(_hFace)}”</p>
            <strong style="color:var(--primary); font-size:1.1rem; display:block; margin-bottom: 0.5rem;">[외모 및 이목구비]</strong>
            ${analysis.face}
        </div>
        <div style="line-height: 1.6;">
            <p class="hook-quote small">“${escHook(_hVibe)}”</p>
            <strong style="color:var(--primary); font-size:1.1rem; display:block; margin-bottom: 0.5rem;">[아우라 & 분위기]</strong>
            ${analysis.vibe}
        </div>
    `;

    const pTips = PERSONALITY_TIPS[gender] && PERSONALITY_TIPS[gender][sajuResult.palja.dS];
    if (pTips) {
        const _hPers = pickHook(APPEARANCE_HOOKS.personality, _hookSeed + '|personality');
        const _hAttr = pickHook(APPEARANCE_HOOKS.attraction, _hookSeed + '|attraction');
        const _hSpouse = pickHook(APPEARANCE_HOOKS.spouse, _hookSeed + '|spouse');
        document.getElementById('personality-analysis').innerHTML = `
            <div style="margin-bottom: 0.8rem;">
                <p class="hook-quote small">“${escHook(_hPers)}”</p>
                <strong style="color:var(--primary); font-size:1rem; display:block;">[나의 성향 및 특징]</strong>
                ${pTips.traits}
            </div>
            <div style="margin-bottom: 0.8rem;">
                <p class="hook-quote small">“${escHook(_hAttr)}”</p>
                <strong style="color:var(--primary); font-size:1rem; display:block;">[끌리는 이상형 & 연애 팁]</strong>
                ${pTips.attraction}
            </div>
            <div style="padding-top: 0.8rem; border-top: 1px dashed #e2e8f0;">
                <p class="hook-quote small">“${escHook(_hSpouse)}”</p>
                <strong style="color:var(--primary); font-size:1rem; display:block; margin-bottom: 0.2rem;">[${gender === 'male' ? '미래의 내 아내는?' : '미래의 내 남편은?'}] (일지 ${sajuResult.spouseTenGod})</strong>
                ${SPOUSE_TIPS[gender][sajuResult.spouseTenGod] || "아직 데이터가 준비되지 않았습니다."}
            </div>
        `;
    }

    const mainImg = document.getElementById('main-img');
    mainImg.src = imgSrc;
    mainImg.style.filter = filter;

    // Love Fortune Rendering
    function getHeartsHtml(score) {
        const full = Math.floor(score);
        const half = score % 1 !== 0;
        const empty = 5 - full - (half ? 1 : 0);
        let html = '';
        for(let i=0; i<full; i++) html += '♥';
        if(half) html += '♡';
        for(let i=0; i<empty; i++) html += '♡';
        return html;
    }
    
    document.getElementById('today-love-hearts').innerHTML = getHeartsHtml(calculateTodayLoveScore(sajuResult, gender));
    document.getElementById('year-love-hearts').innerHTML = getHeartsHtml(calculateLoveScore(sajuResult, gender));
    document.getElementById('month-love-hearts').innerHTML = getHeartsHtml(calculateMonthLoveScore(sajuResult, gender));
    document.getElementById('love-comment').textContent = getSecretLoveComment(sajuResult, gender);
}

function renderPartnerResult(partnerData, imgSrc, filter, gender) {
    document.getElementById('compat-score').textContent = partnerData.score;
    document.getElementById('compat-traits').textContent = partnerData.traitsText;
    
    const scoreCircle = document.querySelector('.score-circle');
    if (scoreCircle) {
        scoreCircle.style.background = `conic-gradient(var(--fire) ${partnerData.score}%, #eee 0)`;
    }

    document.getElementById('p-primary-element').innerHTML = `${ELEMENT_LABELS[partnerData.primaryElement]}`;
    document.getElementById('p-card-bg').style.background = `linear-gradient(135deg, ${ELEMENT_TINTS[partnerData.primaryElement] || ELEMENT_COLORS[partnerData.primaryElement]}, transparent)`;

    const elShortDesc = {
        "목": "길고 시원시원함",
        "화": "뚜렷하고 강렬함",
        "토": "안정적이고 조화로움",
        "금": "선명하고 입체적임",
        "수": "둥글고 부드러움"
    };

    document.getElementById('p-tengod-tag').textContent = `인상: ${partnerData.dominantTenGod} - ${TENGODS_DATA[partnerData.dominantTenGod].label}`;
    document.getElementById('p-sinsal-tag').textContent = `분위기: ${partnerData.dominantSinsal} - ${SINSAL_DATA[partnerData.dominantSinsal].label}`;
    document.getElementById('p-element-tag').textContent = `체형: ${partnerData.primaryElement} - ${elShortDesc[partnerData.primaryElement]}`;

    const pronoun = gender === 'male' ? "그녀" : "그";
    const pAnalysis = generatePartnerAnalysis(partnerData.primaryElement, partnerData.dominantSinsal, partnerData.dominantTenGod, pronoun);
    document.getElementById('p-combined-analysis').innerHTML = `
        <div style="margin-bottom: 1.2rem; line-height: 1.6;">
            <strong style="color:var(--primary); font-size:1.1rem; display:block; margin-bottom: 0.5rem;">[체형 특징]</strong>
            ${pAnalysis.body}
        </div>
        <div style="margin-bottom: 1.2rem; line-height: 1.6;">
            <strong style="color:var(--primary); font-size:1.1rem; display:block; margin-bottom: 0.5rem;">[외모 및 이목구비]</strong>
            ${pAnalysis.face}
        </div>
        <div style="line-height: 1.6; margin-bottom: 1.2rem;">
            <strong style="color:var(--primary); font-size:1.1rem; display:block; margin-bottom: 0.5rem;">[아우라 & 분위기]</strong>
            ${pAnalysis.vibe}
        </div>
        <div style="padding: 1rem; background: rgba(255,107,107,0.1); border-radius: 8px;">
            <span style="color:var(--fire); font-weight:600;">💞 완벽한 보완재:</span> 이 사람은 당신의 일지와 조후를 완벽히 채워주는 운명적 이끌림을 선사합니다.
        </div>
    `;

    const partnerGender = gender === 'male' ? 'female' : 'male';
    const partnerTips = PERSONALITY_TIPS[partnerGender] && PERSONALITY_TIPS[partnerGender][partnerData.pDayStem];
    if (partnerTips) {
        document.getElementById('p-personality-analysis').innerHTML = `
            <div style="margin-bottom: 0.8rem;">
                <strong style="color:var(--primary); font-size:1rem; display:block;">[파트너 성향 및 특징]</strong>
                ${partnerTips.traits}
            </div>
            <div>
                <strong style="color:var(--primary); font-size:1rem; display:block;">[파트너가 끌리는 이상형 & 연애 팁]</strong>
                ${partnerTips.attraction}
            </div>
        `;
    } else {
        document.getElementById('p-personality-analysis').innerHTML = "데이터가 부족합니다.";
    }

    const pMainImg = document.getElementById('p-main-img');
    pMainImg.src = imgSrc;
    pMainImg.style.filter = filter;
}

document.getElementById('download-btn').addEventListener('click', () => {
    const captureArea = document.getElementById('capture-area');
    html2canvas(captureArea, {
        scale: 2, 
        useCORS: true, 
        backgroundColor: null
    }).then(canvas => {
        const link = document.createElement('a');
        link.download = 'saju-match-result.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
    });
});

// --- 결과 이미지 저장 / SNS 공유 (공통 섹션 공유 프레임워크 saju-share.js 를 공용 사용) ---
const SHARE_URL = 'https://saju-match.com/';

function downloadCanvasAsImage(canvas, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
}

/* 기존 큰 공유 버튼(외모·오늘의 운세)과 섹션 공유가 같은 프레임워크를 쓴다 */
async function shareCaptureResult({ element, filename, title, text, button, backgroundColor, cacheKey, url }) {
    return shareElement({ element, filename, title, text, button, backgroundColor, cacheKey, url: url || SHARE_URL });
}

function escHook(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function shareBtnHtml({ target, title, text, url, filename, bg, cache }) {
    return `<p class="share-card-brand">saju-match.com · 사주매치</p>` +
        `<div class="sec-share-row" data-html2canvas-ignore="true"><button type="button" class="sec-share-btn" data-share-btn` +
        (target ? ` data-share-target="${escHook(target)}"` : '') +
        ` data-share-title="${escHook(title)}" data-share-text="${escHook(text)}" data-share-url="${escHook(url)}"` +
        ` data-share-file="${escHook(filename || 'saju-match-section.png')}" data-share-bg="${escHook(bg || '#ffffff')}"` +
        (cache ? ` data-share-cache="${escHook(cache)}"` : '') +
        `><span class="sec-share-main">📤 이 섹션만 공유</span> <span class="sec-share-sub">친구 결과와 비교</span></button></div>`;
}

document.getElementById('share-appearance-btn').addEventListener('click', () => {
    const name = (document.getElementById('result-name').textContent || '').trim();
    const elementLabel = (document.getElementById('primary-element').textContent || '').replace(/\s+/g, ' ').trim();
    const hook = pickHook(APPEARANCE_HOOKS.vibe, `${name}|${elementLabel}`);
    const summary = `${name ? name + '님' : '나'}의 사주 외모·이상형 분석`;
    const shareUrl = location.origin + '/#appearance';

    shareCaptureResult({
        element: document.getElementById('capture-area'),
        filename: 'saju-match-appearance.png',
        title: '사주 외모·이상형 분석 - 사주 매치',
        text: `“${hook}” ${summary}${elementLabel ? `: ${elementLabel}` : ''} — 너는 몇 점?`,
        button: document.getElementById('share-appearance-btn'),
        cacheKey: 'appearance',
        url: shareUrl
    });
});

document.getElementById('consulting-download-btn').addEventListener('click', async () => {
    const target = document.querySelector('#consulting-result-section .consulting-cards');
    const button = document.getElementById('consulting-download-btn');
    if (!target) return;
    button.disabled = true;
    try {
        const canvas = await captureToCanvas(target, '#ffffff');
        downloadCanvasAsImage(canvas, 'saju-match-daily.png');
    } catch (err) {
        console.warn('오늘의 운세 이미지 저장 실패:', err);
        alert('이미지 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
        button.disabled = false;
    }
});

document.getElementById('consulting-share-btn').addEventListener('click', () => {
    const title = (document.getElementById('c-title').textContent || '').replace(/\s+/g, ' ').replace(/,\s*(?=\S)/g, ', ').trim();
    const hook = pickHook(FORTUNE_HOOKS.overall, title || '오늘의 운세');
    shareCaptureResult({
        element: document.querySelector('#consulting-result-section .consulting-cards'),
        filename: 'saju-match-daily.png',
        title: '오늘의 운세 - 사주 매치',
        text: `“${hook}” ${title ? `${title} ` : ''}오늘의 운세 — 너는 오늘 몇 점?`,
        button: document.getElementById('consulting-share-btn'),
        backgroundColor: '#ffffff',
        cacheKey: 'consulting',
        url: location.origin + '/#fortune'
    });
});


// --- 운명의 사랑 매칭(/matching/) 연결 ---
function triggerAdSense(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const ins = container.querySelector('ins.adsbygoogle');
    if (ins && !ins.getAttribute('data-adsbygoogle-status')) {
        try {
            (adsbygoogle = window.adsbygoogle || []).push({});
        } catch (err) {
            console.error("AdSense push error:", err);
        }
    }
}

function getTodayIljinLabel() {
    try {
        const now = new Date();
        const todayLunar = Solar.fromYmdHms(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), 0).getLunar();
        const todayBaZi = todayLunar.getEightChar();
        return `오늘은 ${todayBaZi.getDayGan()}${todayBaZi.getDayZhi()}일 · 음력 ${todayLunar.getMonthInChinese()}월 ${todayLunar.getDayInChinese()}`;
    } catch (err) {
        console.error("Today iljin error:", err);
        return '';
    }
}

// 진행 화면: 광고 없이 실제 정보(오늘의 일진)만 보여 줍니다.
function showProgressScreen(text, durationMs) {
    return new Promise(resolve => {
        document.querySelectorAll('.screen').forEach(el => {
            el.classList.remove('active');
            if (el.id !== 'progress-loading-section') {
                el.classList.add('hidden');
            }
        });

        const progressSec = document.getElementById('progress-loading-section');
        if (progressSec) {
            const textEl = document.getElementById('progress-loading-text');
            if (textEl) textEl.textContent = text;
            const iljinEl = document.getElementById('progress-loading-iljin');
            if (iljinEl) {
                const label = getTodayIljinLabel();
                iljinEl.textContent = label || '오늘의 일진을 불러왔습니다.';
            }
            progressSec.classList.remove('hidden');
            progressSec.classList.add('active');
        }

        setTimeout(() => {
            if (progressSec) {
                progressSec.classList.remove('active');
                progressSec.classList.add('hidden');
            }
            resolve();
        }, durationMs);
    });
}

// 외모 이상형 찾기 결과 → 새 운명의 사랑 매칭(/matching/)으로 이동.
// 이미 입력한 성별·생년월일·태어난 시간은 sessionStorage 로 전달해 등록 화면에서 미리 채운다.
// (민감한 입력값을 URL 에 남기지 않기 위해 sessionStorage 만 사용한다.)
document.getElementById('btn-open-partner-registration').addEventListener('click', () => {
    const sess = window.currentUserSession || {};
    try {
        sessionStorage.setItem('sajuMatchPrefill', JSON.stringify({
            gender: (sess.gender === 'male' || sess.gender === 'female') ? sess.gender : '',
            dob: /^\d{4}-\d{2}-\d{2}$/.test(sess.dob || '') ? sess.dob : '',
            time: /^\d{2}:\d{2}$/.test(sess.time || '') ? sess.time : '',
            ts: Date.now()
        }));
    } catch (err) {
        console.warn('matching prefill save failed:', err);
    }
    window.location.href = '/matching/';
});

// --- Consulting (Saju x Astrology) Engine ---
// 달 황경·오늘의 운세 점수는 saju-fortune-calc.js (Meeus 저정밀식 · 원국 가중합)에서 계산한다.

const CONSULTING_DATA = {
    saju_traits: {
        "비견": { key: "주관과 독립", overall: "오늘은 내 의견을 확실히 관철할 일이 생기는 날입니다.", work: "직장에서 동료와 경쟁하거나, 협력하여 주도적으로 일을 이끌 기회가 옵니다.", romance: "동등한 입장의 친구 같은 만남이나 데이트가 예상됩니다.", health: "활동력이 크게 상승하니 무리하지 않게 페이스를 조절하세요.", wealth: "나를 위한 지출이나 충동적인 소비를 조심해야 합니다." },
        "겁재": { key: "경쟁과 자극", overall: "뜻밖의 라이벌이 등장하거나 강한 승부욕이 발동하는 날입니다.", work: "팀 내 갈등이나 의견 충돌에 주의하세요. 양보가 이길 때도 있습니다.", romance: "상대에게 묘한 질투심이 생기거나, 내 매력을 강하게 발산하고 싶은 날입니다.", health: "에너지 소모가 극심해 과로하기 쉬우니 틈틈이 쉬어야 합니다.", wealth: "경쟁심에 의한 과시성 지출, 혹은 충동적인 큰 소비를 강하게 경계하세요." },
        "식신": { key: "생산과 여유", overall: "의식주가 풍족해지고 마음에 여유가 생기는 평화로운 날입니다.", work: "순조로운 업무 흐름과 좋은 아이디어가 번뜩여 칭찬받을 수 있습니다.", romance: "맛있는 음식을 함께 먹으며 부드럽고 낭만적인 로맨스가 피어납니다.", health: "컨디션이 아주 양호합니다. 잘 먹고 잘 쉬는 것이 최고입니다.", wealth: "소소하지만 기분 좋은 수입이 있거나, 가치 있는 곳에 돈을 쓰게 됩니다." },
        "상관": { key: "파격과 표현", overall: "기존의 틀을 깨고 나를 강하게 표현하고 싶은 충동이 드는 날입니다.", work: "번뜩이는 재치가 빛나지만, 상사나 동료와의 소통에서 오해가 없도록 주의하세요.", romance: "관계가 빠르게 전개될 수 있으나, 생각 없는 말실수로 다툴 위험이 있습니다.", health: "감정 기복이 심해지고 피로가 누적되기 쉬우니 멘탈 관리가 필수입니다.", wealth: "예상치 못한 독특한 물건에 꽂히거나 리스크 있는 투자 충동이 들 수 있습니다." },
        "편재": { key: "확장과 기회", overall: "시야가 넓어지고 큰 기회나 새로운 대인관계가 열리는 날입니다.", work: "프로젝트가 확장되거나 중요한 계약, 스케일이 큰 업무를 맡을 수 있습니다.", romance: "화려하고 눈에 띄는 데이트, 혹은 전혀 새로운 타입의 사람과 인연이 닿습니다.", health: "외출이나 이동이 잦아져 체력 방전이나 잔병치레에 주의해야 합니다.", wealth: "큰 돈이 훅 들어오거나 반대로 크게 나갈 수 있는 역동적인 재물운입니다." },
        "정재": { key: "안정과 결과", overall: "계획했던 일들이 예상대로 차곡차곡 흘러가며 안정감을 줍니다.", work: "꼼꼼하고 성실한 일처리가 인정받아 확실한 보상이나 칭찬을 얻습니다.", romance: "불안감 없이 서로를 신뢰하는 매우 안정적인 관계가 유지됩니다.", health: "규칙적인 생활 리듬이 몸과 마음의 밸런스를 완벽하게 잡아줍니다.", wealth: "계획적인 지출과 저축이 이루어지는, 재물 관리에 최적화된 하루입니다." },
        "편관": { key: "압박과 인내", overall: "막중한 책임감이나 보이지 않는 압박으로 인내심이 요구되는 날입니다.", work: "어려운 과제가 주어지거나 윗사람의 깐깐한 요구로 스트레스를 받을 수 있습니다.", romance: "상대에게 강렬한 끌림을 느끼거나, 반대로 강한 간섭으로 답답할 수 있습니다.", health: "스트레스성 두통이나 소화불량, 혹은 가벼운 사고수에 유의하세요.", wealth: "하이리스크-하이리턴의 유혹이 심해집니다. 무리한 투자는 절대 금물입니다." },
        "정관": { key: "명예와 규칙", overall: "원칙과 규칙을 지키며 나의 명예나 평판이 올라가는 바른 날입니다.", work: "주어진 책임을 완벽히 소화하여 윗사람의 신임과 인정을 받게 됩니다.", romance: "상호 존중과 예의를 바탕으로 한 진지하고 발전적인 만남이 이루어집니다.", health: "육체적으로나 심리적으로 동요 없이 아주 안정적인 텐션을 유지합니다.", wealth: "정도(正道)를 걷는 것이 최고입니다. 예상된 범위 내의 수익이 확실합니다." },
        "편인": { key: "직관과 몰입", overall: "직관력이 매우 예리해지고 무언가에 깊이 몰입하게 되는 날입니다.", work: "특수한 기술, 기획력, 예술적 감각을 발휘하여 남다른 성과를 낼 수 있습니다.", romance: "상대의 속마음을 의심하거나 혼자만의 생각에 빠질 수 있으니 대화가 필요합니다.", health: "잡념이 많아져 수면이 부족해지거나 예민해지기 쉬우니 명상이 도움됩니다.", wealth: "부동산, 문서, 지식재산과 관련된 숨겨진 이익이나 정보를 얻을 수 있습니다." },
        "정인": { key: "수용과 보살핌", overall: "누군가의 따뜻한 도움을 받거나 내면의 상처가 치유되는 휴식 같은 날입니다.", work: "윗사람이나 멘토의 훌륭한 조언으로 어려운 문제를 쉽게 해결할 수 있습니다.", romance: "상대방으로부터 포근한 배려를 받으며 사랑받고 있음을 깊이 느낍니다.", health: "지쳤던 심신이 회복되는 시기입니다. 억지로 무리하지 말고 몸을 뉘이세요.", wealth: "계약운이나 문서운이 안정적입니다. 누군가의 지원이나 혜택을 받을 수 있습니다." }
    },
    astro_moods: {
        "불": { key: "직관과 스피드", mood_desc: "오늘은 달이 불의 자리에 위치해 감정선이 매우 역동적입니다. '당장 행동하고 싶은 충동'과 '뜨거운 열정'이 지배하는 하루입니다.", remedy: "무언가 결정을 내리기 전 속으로 셋을 세어보세요. 템포를 한 박자 늦추는 여유가 화를 면하게 해줍니다." },
        "흙": { key: "현실과 신중함", mood_desc: "오늘은 달이 흙의 자리에 위치해 무의식이 지극히 현실적으로 변합니다. '눈에 보이는 결과'에 집착하고 변화를 기피하는 신중한 하루입니다.", remedy: "내 방식만 고집하지 마세요. 타인의 의견에 유연하게 대처하는 '오픈 마인드'가 의외의 행운을 가져옵니다." },
        "공기": { key: "소통과 아이디어", mood_desc: "오늘은 달이 공기의 자리에 위치해 호기심이 폭발합니다. 정보 수집에 능해지지만, 마음이 갈대처럼 산만해지기 쉬운 하루입니다.", remedy: "여기저기 말을 얹기보다 '경청'의 자세를 유지하세요. 말수를 줄이는 것이 불필요한 구설수를 막아줍니다." },
        "물": { key: "감정과 예민함", mood_desc: "오늘은 달이 물의 자리에 위치해 타인의 감정에 깊이 동기화됩니다. 공감 능력이 탁월해지지만, 작은 말에도 상처받기 쉬운 하루입니다.", remedy: "타인의 말이나 행동에 '과도한 의미'를 부여하지 마세요. 혼자만의 조용한 공간에서 마음을 정화하는 것이 좋습니다." }
    }
};

/* =========================================================
   🎚 오늘의 운세 — 점수 구간별 문장 보정
   - saju_traits 문장은 'mid'(60~79) 기준이다.
   - 점수가 high(80↑)인데 기존 문장이 경고조이면 high 문장을, low(<60)인데 낙관조이면 low 문장을 쓴다.
   - 같은 십신·영역의 명리 결(겁재=경쟁·자극, 편관=압박·책임 …)을 그대로 두고 톤만 점수 구간에 맞춘다.
   ========================================================= */
const TEN_GOD_TONE_FIX = {
    "비견": {
        overall: { low: "주관을 내세우기보다 주변과 보조를 맞추는 쪽이 편한 날입니다." },
        work: { low: "동료와의 경쟁보다 맡은 역할을 차분히 지키는 쪽이 안전한 날입니다. 의견 차이는 작게 넘기세요." },
        romance: { low: "친구 같은 편안함은 있지만, 가까운 사이일수록 고집이 부딪히지 않게 한 걸음 양보하세요." },
        health: { low: "활동력이 평소보다 떨어지기 쉬우니 일정을 줄이고 회복에 시간을 두세요." },
        wealth: { high: "나를 위한 투자나 계획한 지출이 성과로 돌아오기 좋은 날입니다. 즉흥 결제만 한 번 묻고 하세요." }
    },
    "겁재": {
        overall: {
            high: "경쟁심이 동력이 되어 주도권을 잡고 성과를 내기 좋은 날입니다.",
            low: "라이벌 의식과 승부욕이 지나쳐 피로가 쌓이기 쉬우니 한 박자 쉬어 가세요."
        },
        work: { high: "동료와의 선의의 경쟁이 동력이 되어 주도권을 잡고 성과를 내기 좋은 날입니다." },
        romance: {
            high: "상대에게 매력을 강하게 어필하고 관계를 빠르게 진전시키기 좋은 날입니다.",
            low: "질투심이나 소유욕이 커지기 쉬우니 상대를 몰아붙이지 말고 한 발 물러서세요."
        },
        health: { high: "체력이 넘쳐 운동·활동에 힘이 잘 붙는 날입니다. 한 번에 다 쓰지 말고 나눠 쓰세요." },
        wealth: { high: "지출보다 수입을 키우는 쪽에 승부욕이 붙는 날입니다. 과시성 소비만 경계하세요." }
    },
    "식신": {
        overall: { low: "여유가 줄어들기 쉬우니 할 일을 줄이고 편안한 리듬을 먼저 챙기세요." },
        work: { low: "아이디어가 잘 떠오르지 않고 일이 더디게 풀릴 수 있으니 작은 일부터 순서대로 정리하세요." },
        romance: { low: "마음은 편하지만 표현이 게을러지기 쉬우니 먼저 안부를 건네는 작은 행동이 필요합니다." },
        health: { low: "식욕과 컨디션이 흐트러지기 쉬우니 정해진 시간에 가볍게 먹고 푹 쉬세요." },
        wealth: { low: "소소한 지출이 쌓이기 쉬우니 오늘은 사고 싶은 것을 내일로 미뤄 보세요." }
    },
    "상관": {
        overall: {
            high: "기존 틀을 깨는 아이디어와 표현력이 빛나며 나를 드러내기 좋은 날입니다.",
            low: "표현욕이 앞서 말이 거칠어지기 쉬우니 하고 싶은 말을 한 박자 눌러 두세요."
        },
        work: {
            high: "번뜩이는 재치와 아이디어가 빛나 맡은 일에서 남다른 성과를 내기 좋은 날입니다.",
            low: "재치는 있지만 말이 앞서 오해를 사기 쉬우니 윗사람·동료와의 소통에 특히 주의하세요."
        },
        romance: { high: "표현력이 살아나 마음을 적극적으로 전하기 좋은 날입니다. 솔직하되 부드러운 말투면 관계가 빠르게 가까워져요." },
        health: { high: "표현으로 스트레스를 잘 풀어내는 날입니다. 기분 기복이 오면 호흡을 한 번 고르고 움직이세요." },
        wealth: { high: "독특한 아이디어가 수익의 실마리가 되기 좋은 날입니다. 충동 투자만 금물." }
    },
    "편재": {
        overall: { low: "기회가 보여도 서두르면 놓치기 쉬우니 욕심을 줄이고 하나만 골라 집중하세요." },
        work: { low: "업무 범위가 넓어져 산만해지기 쉬우니 중요한 일 하나에 우선순위를 모으세요." },
        romance: { low: "새로운 인연보다 지금의 관계를 다지는 쪽이 편한 날입니다. 화려한 약속은 미뤄 두세요." },
        health: { high: "활동 반경이 넓어지고 에너지가 잘 돌아 외출·이동에 힘이 붙는 날입니다. 수분과 체력 보충은 챙기세요." },
        wealth: {
            high: "큰 돈이 들어오거나 규모 있는 기회가 열리기 좋은 날입니다. 나가는 속도도 빠를 수 있으니 한도는 먼저 정하세요.",
            low: "들어오는 돈보다 나가는 돈이 커지기 쉬우니 큰 지출과 계약은 하루 묵혀 결정하세요."
        }
    },
    "정재": {
        overall: { low: "계획이 예상대로 풀리지 않을 수 있으니 일정에 여유를 두고 하나씩 확인하세요." },
        work: { low: "꼼꼼함이 지나쳐 속도가 떨어지기 쉬우니 완벽보다 마감을 먼저 챙기세요." },
        romance: { low: "안정은 있지만 마음이 무디게 흐르기 쉬우니 고마운 마음을 말로 한 번 표현해 보세요." },
        health: { low: "생활 리듬이 흐트러지기 쉬우니 정해진 시간에 자고 먹는 기본부터 지키세요." },
        wealth: { low: "계획한 지출이 예상보다 커질 수 있으니 오늘은 고정지출부터 점검하세요." }
    },
    "편관": {
        overall: { high: "어깨에 무거운 책임이 올라오지만 그 무게가 그대로 성과와 신뢰로 바뀌기 좋은 날입니다." },
        work: { high: "어려운 과제일수록 실력을 증명할 기회입니다. 윗사람의 요구도 기준을 맞춰 내면 성과로 남기 좋은 날입니다." },
        romance: {
            high: "강렬한 끌림이 관계를 빠르게 진전시키기 좋은 날입니다. 상대의 속도도 함께 살피면 더 깊어져요.",
            low: "강한 간섭이나 집착으로 상대가 답답해지기 쉬우니 선을 지키며 한 박자 쉬어 가세요."
        },
        health: { high: "긴장감이 오히려 집중력을 높여 주는 날입니다. 두통·소화불량이 올 수 있으니 틈틈이 숨을 고르세요." },
        wealth: { high: "위험을 감수한 판단이 결실로 이어지기 쉬운 날입니다. 한도와 손절선을 먼저 정하고 움직이세요." }
    },
    "정관": {
        overall: { low: "규칙과 절차가 오늘은 답답하게 느껴질 수 있으니 해야 할 일을 하나씩 정리해 부담을 덜어 보세요." },
        work: { low: "책임을 떠안기보다 맡은 일의 우선순위를 정해 하나씩 처리하는 편이 안전합니다." },
        romance: { low: "예의를 지키느라 마음이 거리감 있게 비칠 수 있으니 편안한 한마디를 먼저 건네 보세요." },
        health: { low: "긴장이 풀리지 않아 피로가 쌓이기 쉬우니 일정 사이에 짧은 휴식을 끼워 넣으세요." },
        wealth: { low: "예상한 범위의 수익이 줄어들 수 있으니 오늘은 새로운 지출을 만들지 말고 지키는 데 집중하세요." }
    },
    "편인": {
        overall: { low: "생각이 많아지고 잡념에 잠기기 쉬우니 결정은 미루고 몸을 움직여 머리를 식히세요." },
        work: { low: "혼자 생각이 길어져 일이 제자리걸음하기 쉬우니 중간 점검과 마감 시간을 정해 두세요." },
        romance: { high: "상대의 마음을 깊이 읽는 직관이 살아나 마음이 통하는 대화가 오가기 좋은 날입니다." },
        health: { high: "집중력이 높아 한 가지에 깊이 파고들기 좋은 날입니다. 잡념이 많아지지 않게 잠들기 전 화면을 멀리하세요." },
        wealth: { low: "숨은 정보에 기대기보다 확실한 자료를 확인하고 움직이는 게 안전한 날입니다." }
    },
    "정인": {
        overall: { low: "도움을 받기보다 혼자 감당하려다 지치기 쉬우니 주변에 먼저 손을 내밀어 보세요." },
        work: { low: "조언을 기다리기보다 내가 먼저 작은 일을 정리하며 페이스를 찾아야 하는 날입니다." },
        romance: { low: "배려가 당연해지지 않도록 먼저 고마운 마음을 전하는 쪽이 관계를 지켜 줍니다." },
        health: { low: "회복은 더디게 느껴질 수 있으니 무리한 일정은 줄이고 잠을 충분히 채우세요." },
        wealth: { low: "혜택이나 지원이 미뤄질 수 있으니 계약·서류는 조건을 한 번 더 확인하세요." }
    }
};

/* 십신·영역 문장을 오늘 점수 구간(scoreBand: high 80↑ / mid 60~79 / low <60)에 맞춰 고른다.
 *  high·low 에서 기존(mid) 문장의 톤이 어긋날 때만 보정 문장을 쓰고, 없으면 기존 문장을 그대로 쓴다. */
function traitLineByScore(tenGod, key, score) {
    const entry = CONSULTING_DATA.saju_traits[tenGod] || CONSULTING_DATA.saju_traits["비견"];
    const base = entry[key] || "";
    const fix = TEN_GOD_TONE_FIX[tenGod] && TEN_GOD_TONE_FIX[tenGod][key];
    const band = scoreBand(score);
    if (fix && band === "high" && fix.high) return fix.high;
    if (fix && band === "low" && fix.low) return fix.low;
    return base;
}

/* =========================================================
   💰 재물 성향·자산 유형 참고 + 🛡 오행 기반 보장 영역 참고
   사주 원국의 오행 분포와 오늘 일진의 십신을 조합한 참고 콘텐츠
   ========================================================= */
const FIN_ASSET_CHIPS = ["적립식 ETF", "배당주", "예적금·채권", "파킹통장·CMA", "금·달러 환테크", "ISA·연금저축", "분산투자·리스크 관리"];

const FIN_INSURANCE_ALL = ["실손의료비보험", "암·심뇌혈관 2대 질병 진단비", "치아보험", "골절·상해보험", "운전자보험·여행자보험", "간병·장기요양보험", "연금보험"];

const FIN_ELEMENT_INFO = {
    "목": {
        han: "木", organ: "근골격·눈·간",
        assets: ["적립식 ETF", "ISA·연금저축"],
        strongTip: "계획만 세우고 실행이 밀리기 쉬운 구조입니다. 자동이체로 '한 번 정하면 손대지 않는' 적립식 ETF 같은 유형이 성향 참고로 잘 어울립니다.",
        weakTip: "성장의 동력이 얇은 구조입니다. ISA·연금저축 안에서 적립식 ETF를 길게 쌓는 유형이 성향상 어울린다고 봅니다.",
        insurance: "골절·상해보험",
        insReason: "木은 근골격과 눈을 주관합니다. 木이 {w} 사주라, 운동·이동 중 다리와 허리 부상에 대한 보장 영역을 참고로 함께 살펴볼 수 있습니다."
    },
    "화": {
        han: "火", organ: "심혈관·혈압",
        assets: ["분산투자·리스크 관리"],
        strongTip: "오르내림에 끌려 매매 횟수가 늘기 쉬운 구조입니다. 분산투자·리스크 관리 규칙을 종이에 적어 두는 유형이 어울립니다.",
        weakTip: "수익보다 방어가 먼저인 구조입니다. 예적금·채권 비중을 살펴보고 무리한 베팅을 미루는 성향이 어울립니다.",
        insurance: "암·심뇌혈관 2대 질병 진단비",
        insReason: "火는 심혈관과 혈압을 주관합니다. 火가 {w} 사주라, 큰 병으로 한 번에 생기는 목돈을 2대 질병 진단비 영역과 함께 참고해 살펴볼 수 있습니다."
    },
    "토": {
        han: "土", organ: "소화기·위장",
        assets: ["예적금·채권", "파킹통장·CMA"],
        strongTip: "안정만 좇다 물가에 뒤처지기 쉬운 구조입니다. 예적금·채권에만 두지 않고 적립식 ETF를 소액이라도 섞는 유형을 참고해 볼 수 있습니다.",
        weakTip: "돈이 새는 구멍이 생기기 쉬운 구조입니다. 파킹통장·CMA로 생활비를 분리하고 고정지출을 먼저 잠그는 유형이 어울립니다.",
        insurance: "실손의료비보험",
        insReason: "土는 소화기와 위장을 주관합니다. 土가 {w} 사주라, 통원과 처방이 잦아질 때를 대비한 실손의료비 영역을 참고로 함께 살펴볼 수 있습니다."
    },
    "금": {
        han: "金", organ: "치아·호흡기·뼈",
        assets: ["배당주", "분산투자·리스크 관리"],
        strongTip: "지나친 절약과 규칙으로 기회를 놓치기 쉬운 구조입니다. 배당주처럼 현금흐름이 남는 자산 유형이 성향 참고로 어울립니다.",
        weakTip: "결실을 챙기는 힘이 약한 구조입니다. 배당주와 리스크 관리 규칙으로 '남는 구조'를 만들어 두는 유형이 어울립니다.",
        insurance: "치아보험",
        insReason: "金은 치아와 호흡기, 뼈를 주관합니다. 金이 {w} 사주라, 임플란트·보철처럼 보험 적용이 적은 치과 치료비를 치아보험 영역과 함께 비교해 보는 참고가 될 수 있습니다."
    },
    "수": {
        han: "水", organ: "신장·관절·방광",
        assets: ["파킹통장·CMA", "금·달러 환테크"],
        strongTip: "유동성만 쌓이고 굴리는 힘이 떨어지기 쉬운 구조입니다. 파킹통장·CMA에 세워 둔 돈의 상한을 정해 두는 유형이 어울립니다.",
        weakTip: "비상금의 흐름이 마른 구조입니다. 파킹통장·CMA로 생활비 3~6개월치를 먼저 세우고, 금·달러 환테크로 분산하는 유형이 어울립니다.",
        insurance: "간병·장기요양보험",
        insReason: "水는 신장과 관절을 주관합니다. 水가 {w} 사주라, 나이가 들며 길어지는 관절 치료와 간병 기간을 대비한 간병·장기요양 영역을 참고로 함께 살펴볼 수 있습니다."
    }
};

const FIN_TENGOD_ASSETS = {
    "비견": ["적립식 ETF"], "겁재": ["분산투자·리스크 관리"],
    "식신": ["적립식 ETF", "예적금·채권"], "상관": ["분산투자·리스크 관리"],
    "편재": ["금·달러 환테크", "배당주"], "정재": ["예적금·채권", "적립식 ETF"],
    "편관": ["예적금·채권"], "정관": ["ISA·연금저축", "배당주"],
    "편인": ["ISA·연금저축"], "정인": ["예적금·채권", "ISA·연금저축"]
};

const FIN_TENGODS = {
    "비견": {
        key: "주관과 독립",
        line: "내 돈은 내가 결정하는 날로 보는 성향입니다. 남의 수익 인증에 흔들리기보다 정해 둔 적립식 ETF 자동이체 금액을 되짚어 보기 좋은 날이에요.",
        caution: "동업·보증·'같이 하자'는 제안은 오늘 결정하지 마세요."
    },
    "겁재": {
        key: "경쟁과 자극",
        line: "라이벌의 성과가 눈에 들어오는 날로 보는 성향입니다. 비교보다 내 계좌의 분산투자·리스크 관리 비중을 점검해 보기 좋은 날이에요.",
        caution: "경쟁심에 따른 과시 소비와 레버리지(신용·미수)는 오늘 가장 비싼 실수입니다."
    },
    "식신": {
        key: "생산과 여유",
        line: "현금흐름이 부드러운 날로 보는 성향입니다. 고정지출을 정리하고 남는 돈을 적립식 ETF·예적금으로 자동 배분해 보기 좋은 날이에요.",
        caution: "기분 좋은 소비가 늘기 쉬우니 먹고 마시는 데 쓰는 돈의 상한만 정해 두세요."
    },
    "상관": {
        key: "표현과 파격",
        line: "남다른 아이디어가 떠오르는 날로 보는 성향입니다. 다만 새로운 금융상품에 끌리는 충동은 메모만 해 두고 하루 묵혀 보는 편이 낫습니다.",
        caution: "수익 구조가 복잡한 신상품은 오늘 결론을 내리지 않는 편이 안전합니다."
    },
    "편재": {
        key: "확장과 기회",
        line: "돈이 크게 들어오고 크게 나가는 날로 보는 성향입니다. 기회가 보이면 소액 분산으로 접근하고, 금·달러 환테크 같은 분산 수단을 함께 두는 유형으로 설명돼요.",
        caution: "한 곳에 몰아 넣는 베팅은 금물입니다. 들어온 돈의 절반은 파킹통장·CMA에 세워 두세요."
    },
    "정재": {
        key: "안정과 결과",
        line: "재테크에 가장 정직한 날로 보는 성향입니다. 적립식 ETF 납입일, 예적금 만기, 배당주 배당일을 확인하고 계획대로 굴리는 유형이 어울립니다.",
        caution: "수익률을 서두르지 마세요. 오늘의 성과는 '계획을 지켰는가'로만 판단하면 됩니다."
    },
    "편관": {
        key: "압박과 인내",
        line: "외부 압박이 큰 날로 보는 성향입니다. 수익을 내야 한다는 조급함이 판단을 흐릴 수 있으니 방어 자산(예적금·채권) 비중부터 확인해 보기 좋은 날이에요.",
        caution: "고위험·고수익 제안과 급한 돈 쓸 일로 인한 손절은 오늘 피하세요."
    },
    "정관": {
        key: "명예와 규칙",
        line: "원칙이 통하는 날로 보는 성향입니다. ISA·연금저축의 세제 한도와 연말정산 공제 항목을 정리해 보기 좋은 날이에요.",
        caution: "규정을 벗어난 편법·우회 투자 제안은 오늘 거절하는 게 이득입니다."
    },
    "편인": {
        key: "직관과 몰입",
        line: "공부가 돈이 되는 날로 보는 성향입니다. 배당주와 ETF의 구조, 금리와 환율의 관계를 한 시간만 파고들기 좋은 날이에요.",
        caution: "혼자만의 확신으로 검증 없이 뛰어드는 것은 경계하세요."
    },
    "정인": {
        key: "수용과 보살핌",
        line: "도움을 받아 정리하는 날로 보는 성향입니다. 연금저축·ISA처럼 세제 혜택으로 지켜 주는 계좌를 점검해 보기 좋은 날이에요.",
        caution: "권유에 따른 가입은 하루 묵혀 두고 수수료와 해지 조건을 먼저 확인하세요."
    }
};

const FIN_CARD_INFO = {
    "목": {
        han: "木", colorName: "그린·민트",
        gradient: "linear-gradient(135deg, #059669 0%, #34d399 100%)",
        areas: ["대중교통·친환경", "구독료(음악·영상)", "편의점·카페"],
        pattern: "출퇴근과 구독이 많은 직장인, 차 없이 생활하는 사람",
        fee: "월 실적 낮은 카드 우선, 연회비 대비 혜택 계산",
        style: "대중교통·구독·생활비 할인형 신용카드, 친환경·모빌리티 혜택 카드",
        benefit: "출퇴근 대중교통과 구독료(음악·영상), 편의점·카페 같은 생활 지출에 청구할인이나 캐시백이 붙는 구조가 잘 맞습니다.",
        check: "월 실적 조건이 낮은 카드부터 비교해 보는 것이 참고 포인트입니다. 혜택을 못 채우면 연회비만 남습니다.",
        caution: "구독 자동결제를 늘려 실적을 채우면 오히려 새는 돈이 커집니다. 지금 쓰는 구독만 옮겨 담는 편이 낫습니다.",
        cards: [
            {
                name: "BC 바로카드 그린카드", issuer: "BC카드", tag: "무연회비",
                plate: "진초록 그린", gradient: "linear-gradient(135deg,#1a8f4c 0%,#3ecf8e 100%)",
                plateDesc: "잎사귀 그래픽이 들어간 진초록 플레이트",
                benefits: [
                    "국내 가맹점 이용금액 0.2~0.8% 에코머니 적립(전월 20만원 이상, 이용금액 구간별 차등)",
                    "버스·지하철 대중교통 최대 20% 에코머니 적립",
                    "친환경 인증제품 최대 24% 적립, 공공시설 무료입장·최대 50% 할인"
                ],
                fee: "연회비 없음", spend: "전월 20만원 이상", type: "친환경·교통 적립형"
            },
            {
                name: "NH농협카드 어디로든 그린카드", issuer: "NH농협카드", tag: "교통·커피",
                plate: "선명한 그린", gradient: "linear-gradient(135deg,#0f8a3c 0%,#57c785 100%)",
                plateDesc: "플러그·잎사귀 그래픽의 선명한 그린 플레이트",
                benefits: [
                    "전기·수소차 충전 20~40% 에코머니 적립(월 2만 포인트 한도)",
                    "버스·지하철·고속버스·공유모빌리티·커피전문점 각 10% 적립",
                    "국내 전 가맹점 0.2% 적립, 통합 월 3만~4만 포인트"
                ],
                fee: "연회비 15,000원(국내전용)·17,000원(해외겸용)", spend: "전월 30만원 이상", type: "친환경·교통 적립형"
            }
        ]
    },
    "화": {
        han: "火", colorName: "레드·핑크·오렌지",
        gradient: "linear-gradient(135deg, #dc2626 0%, #fb7185 100%)",
        areas: ["외식·카페", "온라인 쇼핑", "여행·항공 적립"],
        pattern: "모임·외식과 여행 지출이 많은 사람",
        fee: "프리미엄은 연간 혜택이 연회비를 넘는지 계산",
        style: "외식·쇼핑·여행 적립형 신용카드, 프리미엄 라이프스타일 카드",
        benefit: "외식·카페·온라인 쇼핑·여행 결제에 포인트 적립이 큰 구조가 어울립니다. 여행 적립은 카드사 포인트로 모아 두면 항공·숙박에 쓰기 좋습니다.",
        check: "연회비가 높은 프리미엄 카드는 한 해 혜택이 연회비를 넘는지 계산해 보고 비교하는 것이 참고 포인트입니다.",
        caution: "할인율이 높은 카드일수록 지출도 같이 늘기 쉽습니다. 한도보다 결제 습관이 먼저입니다.",
        cards: [
            {
                name: "신한카드 Mr.Life", issuer: "신한카드", tag: "생활비 절약",
                plate: "광택 레드", gradient: "linear-gradient(135deg,#8f1024 0%,#d7263d 100%)",
                plateDesc: "붉은 바탕에 Mr.Life 레터링이 크게 들어간 플레이트",
                benefits: [
                    "전기·도시가스·이동통신요금 10% 할인(건당 최대 5천원, 전월실적별 월 3천~1만원)",
                    "편의점·병원/약국·세탁 10%, 밤 9시~오전 9시 온라인쇼핑·택시·식음료 10% 할인",
                    "주말 할인마트 10%, 주말 주유 리터당 60원 할인"
                ],
                fee: "연회비 15,000원(S&)·18,000원(VISA)", spend: "전월 30만원 이상", type: "생활비 할인형"
            },
            {
                name: "현대카드 the Red", issuer: "현대카드", tag: "프리미엄",
                plate: "레드·핫핑크", gradient: "linear-gradient(135deg,#c1121f 0%,#ff4d6d 100%)",
                plateDesc: "레드 광택·블랙 위 레드 붓터치·핫핑크 테두리 3가지 플레이트",
                benefits: [
                    "전월 50만원 이상 시 국내외 1.5% M포인트 또는 1,500원당 1 대한항공 마일리지",
                    "연 30만원 상당 바우처(쇼핑·여행·호텔·골프·M포인트 교환)",
                    "전 세계 공항 라운지 연 10회, 공항·특급호텔 발레파킹 무료"
                ],
                fee: "연회비 300,000원", spend: "전월 50만원 이상", type: "프리미엄 라이프스타일"
            }
        ]
    },
    "토": {
        han: "土", colorName: "골드·옐로우·베이지",
        gradient: "linear-gradient(135deg, #b45309 0%, #f5c451 100%)",
        areas: ["항공 마일리지", "백화점·대형마트", "가족 생활비"],
        pattern: "가족 단위 생활비 지출이 큰 사람",
        fee: "마일리지 유효기간·사용처, 청구할인 월 한도 확인",
        style: "항공 마일리지 적립형, 백화점·대형마트 청구할인형 신용카드",
        benefit: "마일리지 적립이나 백화점·마트 청구할인처럼 살림 지출에 바로 돌아오는 혜택이 잘 맞습니다. 가족 지출이 큰 달에 특히 유리합니다.",
        check: "마일리지는 사용처와 유효기간을, 청구할인은 월 한도와 제외 항목을 먼저 확인하는 것이 참고 포인트입니다.",
        caution: "포인트를 쌓기만 하고 안 쓰기 쉽습니다. 연에 한 번은 현금성 혜택으로 정리해 보는 것이 좋습니다.",
        cards: [
            {
                name: "현대카드 GOLD FOR LOTTE DEPARTMENT STORE", issuer: "현대카드", tag: "백화점 특화",
                plate: "블랙·골드", gradient: "linear-gradient(135deg,#1c1917 0%,#c9a227 100%)",
                plateDesc: "블랙과 골드의 대비, 골드 패턴·골드 브러시까지 3가지 플레이트",
                benefits: [
                    "전월 이용금액과 관계없이 매달 7% 에누리 쿠폰 3매 제공(롯데백화점 앱 사용)",
                    "롯데백화점·롯데아울렛·롯데몰·롯데백화점몰 합산 200만원 이상 시 다음 달 10% 에누리 쿠폰 1매",
                    "전월 50만원 이상 시 6개월 무이자 할부, 공항 라운지 연 10회·발레파킹 월 5회 무료"
                ],
                fee: "연회비 150,000원", spend: "전월 50만원 이상", type: "백화점 에누리형"
            },
            {
                name: "아메리칸 익스프레스 골드 카드 Edition2", issuer: "현대카드 발급", tag: "마일리지",
                plate: "골드·로즈골드 메탈", gradient: "linear-gradient(135deg,#8a6a2f 0%,#e8c877 100%)",
                plateDesc: "센츄리온 디자인의 골드·로즈골드 메탈 플레이트",
                benefits: [
                    "1,000원당 1 멤버십 리워즈(MR), 5개 영역(해외·특급호텔·여행/항공·골프·면세점) 1,000원당 3MR",
                    "연 25만원 상당 트래블·패션/뷰티 바우처",
                    "공항 라운지 연 10회, 공항 리무진·공항철도 연 12회, 발레파킹 월 5회"
                ],
                fee: "연회비 300,000원", spend: "전월 50만원 이상", type: "마일리지·호텔 프리미엄"
            }
        ]
    },
    "금": {
        han: "金", colorName: "실버·화이트·메탈",
        gradient: "linear-gradient(135deg, #475569 0%, #e2e8f0 100%)",
        areas: ["전가맹점 적립", "간편결제(카카오페이·삼성페이)", "무실적 캐시백"],
        pattern: "관리가 귀찮아 카드 한 장으로 끝내고 싶은 사람",
        fee: "무실적·연회비 확인, 적립률은 낮아도 단순함",
        style: "전가맹점 무실적 적립형 신용카드, 간편결제 할인형 카드",
        benefit: "실적 조건 없이 모든 가맹점에서 포인트 적립·캐시백이 쌓이는 구조, 카카오페이·삼성페이 같은 간편결제 할인이 붙는 카드가 어울립니다.",
        check: "무실적 카드는 적립률이 낮은 대신 관리가 쉽습니다. 연회비 대비 실제 적립액을 석 달만 기록해 비교해 보는 것이 참고 포인트입니다.",
        caution: "카드 혜택을 계산하는 데 시간을 쓰기 쉽습니다. 계산이 번거로우면 단순한 카드 하나로 끝내는 선택도 있습니다.",
        cards: [
            {
                name: "현대카드 ZERO Edition3(할인형)", issuer: "현대카드", tag: "무실적",
                plate: "화이트·실버", gradient: "linear-gradient(135deg,#f4f6f8 0%,#c2cad3 100%)", light: true,
                plateDesc: "화이트 플레이트에 음각 ZERO, 실버 메탈 플레이트 선택 가능",
                benefits: [
                    "실적·한도 제한 없이 국내외 가맹점 0.8% 청구할인",
                    "최대 50만원 긴급할인(선지급 포인트) 이용 가능",
                    "실버 메탈 플레이트 신청 시 발급 수수료 10만원"
                ],
                fee: "연회비 15,000원", spend: "전월 실적 조건 없음", type: "무실적 할인형"
            },
            {
                name: "현대카드 ZERO Edition3(포인트형)", issuer: "현대카드", tag: "무실적",
                plate: "화이트·실버", gradient: "linear-gradient(135deg,#fbfcfd 0%,#d4dae0 100%)", light: true,
                plateDesc: "할인형과 같은 화이트 플레이트, 실버 메탈 선택 가능",
                benefits: [
                    "실적·한도 제한 없이 국내외 가맹점 1.2% M포인트 적립",
                    "M포인트로 연회비 100%까지 결제 가능",
                    "최대 50만 M포인트 긴급적립(선지급 포인트)"
                ],
                fee: "연회비 15,000원", spend: "전월 실적 조건 없음", type: "무실적 적립형"
            }
        ]
    },
    "수": {
        han: "水", colorName: "블랙·네이비·딥블루",
        gradient: "linear-gradient(135deg, #0b1220 0%, #1d4ed8 100%)",
        areas: ["공과금·통신비 자동이체", "해외결제·환전", "공항 라운지"],
        pattern: "해외 출장·여행이 잦고 고정지출이 많은 사람",
        fee: "해외 이용 수수료·환율 기준, 라운지 연회비",
        style: "공과금·통신비 자동이체 할인형, 해외결제·공항 라운지 특화 신용카드",
        benefit: "공과금·통신비 자동이체 청구할인, 해외 결제 수수료 우대·환전 혜택, 공항 라운지처럼 '새는 돈을 막는' 혜택이 잘 맞습니다.",
        check: "해외겸용 카드는 해외 이용 수수료와 환율 기준을 확인하는 것이 참고 포인트입니다. 라운지 카드는 출국 횟수로 연회비를 따져 보면 됩니다.",
        caution: "결제가 잦은 사주라 자동이체를 카드로 몰면 청구서가 커집니다. 고정지출만 묶어 두는 편이 낫습니다.",
        cards: [
            {
                name: "현대카드 MX Black Edition2", issuer: "현대카드", tag: "프리미엄",
                plate: "블랙", gradient: "linear-gradient(135deg,#0b0b0d 0%,#2b2f36 100%)",
                plateDesc: "Black & Line·Canvas·Paper·Carving 4가지 블랙 플레이트",
                benefits: [
                    "국내외 가맹점 1% M포인트 적립(전월 50만원 이상)",
                    "일상 5개 영역(온라인쇼핑·백화점·커피/베이커리·편의점·주유/대중교통) 10% 청구할인",
                    "공항 라운지 연 5회, 인천공항·특급호텔 발레파킹 월 5회 무료"
                ],
                fee: "연회비 200,000원", spend: "전월 50만원 이상", type: "할인+적립 프리미엄"
            },
            {
                name: "현대카드 Summit", issuer: "현대카드", tag: "교육·여행",
                plate: "딥네이비", gradient: "linear-gradient(135deg,#101c33 0%,#2e4a73 100%)",
                plateDesc: "곡선 그래픽의 딥네이비(Classy), 브라운(Peak), 블랙·골드(Royal) 플레이트",
                benefits: [
                    "국내외 가맹점 1.5% M포인트 적립(전월 50만원 이상)",
                    "교육·병원·여행·골프 영역 5% M포인트 적립",
                    "연 15만원 상당 바우처, 공항 라운지 연 5회·발레파킹 월 5회 무료"
                ],
                fee: "연회비 200,000원", spend: "전월 50만원 이상", type: "교육·여행 적립형"
            }
        ]
    }
};

/* =========================================================
   🧭 재물·건강·이동운 + 방향 기운 (결과 화면 하단, 재미·참고)
   ========================================================= */
const WD_ELEMENT_INFO = {
    "목": { han: "木", topic: "은", direction: "동쪽", organ: "근골격·눈", healthTip: "오래 앉아 있기보다 틈틈이 일어나 가볍게 스트레칭하고, 화면을 보는 시간을 줄여 눈을 쉬게 해 주세요." },
    "화": { han: "火", topic: "는", direction: "남쪽", organ: "심혈관·혈압", healthTip: "늦은 밤 카페인과 과한 자극을 줄이고, 가벼운 유산소와 충분한 수면을 챙겨 보세요." },
    "토": { han: "土", topic: "는", direction: "중앙", organ: "소화기·위장", healthTip: "정해진 시간에 천천히 먹고, 밤늦은 야식과 과식을 줄여 보세요." },
    "금": { han: "金", topic: "은", direction: "서쪽", organ: "치아·호흡기·뼈", healthTip: "정기적인 치과 검진과 깊은 호흡, 햇빛 아래 짧은 산책을 챙겨 보세요." },
    "수": { han: "水", topic: "는", direction: "북쪽", organ: "신장·관절·방광", healthTip: "물을 자주 마시고, 관절을 차갑게 오래 두지 않도록 몸을 따뜻하게 해 주세요." }
};

const WD_STEM_WEALTH = {
    "甲": "곧게 뻗는 큰 나무처럼 한번 세운 목표를 오래 키우는 타입입니다. 재물도 단기 수익보다 꾸준히 쌓이는 적립형이 어울립니다.",
    "乙": "담쟁이처럼 유연하게 환경을 타고 오르는 타입입니다. 작은 수입원을 여러 곳에 연결할 때 편합니다.",
    "丙": "해처럼 밝고 크게 쓰는 타입입니다. 들어오는 돈은 크지만 나가는 속도도 빨라, 고정지출부터 잠그는 습관이 도움이 됩니다.",
    "丁": "촛불처럼 한곳에 오래 집중하는 타입입니다. 관심 있는 분야를 깊게 파고들어 수익으로 잇는 방식이 잘 맞습니다.",
    "戊": "큰 산처럼 넓고 든든하게 중심을 잡는 타입입니다. 부동산·장기 저축처럼 오래 들고 가는 재산에 어울립니다.",
    "己": "밭을 일구듯 세심하게 관리하는 타입입니다. 가계부와 자동이체로 차곡차곡 모으는 쪽이 편합니다.",
    "庚": "단단한 쇠처럼 결단이 빠른 타입입니다. 손익을 선명하게 따지되, 지나친 절약보다 확실한 결실을 남기는 자산이 어울립니다.",
    "辛": "보석을 다듬듯 정교하게 고르는 타입입니다. 작은 수수료와 조건까지 따져 보는 습관이 실제로 이득을 만듭니다.",
    "壬": "큰 강처럼 넓게 흐르는 타입입니다. 한 곳에 묶기보다 여러 곳에 나눠 굴리고 흐름을 따라 움직일 때 편합니다.",
    "癸": "이슬비처럼 잔잔하게 스며드는 타입입니다. 작은 정보와 경험을 차곡차곡 모아 필요할 때 꺼내 쓰는 쪽이 어울립니다."
};

function getMoveSignsFromPalja(palja) {
    const branches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(Boolean);
    const YEOKMA_SET = {
        "申": "寅", "子": "寅", "辰": "寅", "寅": "申", "午": "申", "戌": "申",
        "亥": "巳", "卯": "巳", "未": "巳", "巳": "亥", "酉": "亥", "丑": "亥"
    };
    const yeokma = branches.includes(YEOKMA_SET[palja.yB]) || branches.includes(YEOKMA_SET[palja.dB]);
    const CHUNG_PAIRS = [["子", "午"], ["丑", "未"], ["寅", "申"], ["卯", "酉"], ["辰", "戌"], ["巳", "亥"]];
    const chung = CHUNG_PAIRS.some(pair => branches.includes(pair[0]) && branches.includes(pair[1]));
    return { yeokma, chung };
}

function renderWealthDirection(targetId, saju) {
    const root = document.getElementById(targetId);
    if (!root) return;
    if (!saju || !saju.palja || !saju.counts) { root.innerHTML = ""; return; }
    const palja = saju.palja;
    const counts = saju.counts;
    const dayStem = palja.dS;
    const dayEl = ELEMENTS_KR[dayStem];
    if (!dayStem || !dayEl) { root.innerHTML = ""; return; }

    const EL_ORDER = ["목", "화", "토", "금", "수"];
    let weakest = EL_ORDER[0];
    EL_ORDER.forEach(el => { if (counts[el] < counts[weakest]) weakest = el; });
    const weakestCount = counts[weakest];
    const el0 = WD_ELEMENT_INFO[weakest];
    const dayHan = WD_ELEMENT_INFO[dayEl].han;
    const stemLine = WD_STEM_WEALTH[dayStem] || "";

    /* 보충 오행 — 추천 코디·오행 컬러 카드와 같은 규칙(pickSupplementEl: 용신 → 희신 → 기신을 뺀 가장 얇은 오행).
     * 가장 얇은 오행이 기신(忌神)이면 그것을 "보충하라"고 권하지 않고, 용신/희신 쪽으로 안내한다. */
    const yi = getYongsinInfo(palja);
    const suppEl = pickSupplementEl({ yongEl: yi.yongEl, heeEl: yi.heeEl, giEl: yi.giEl, counts });
    const weakIsGi = !!yi.giEl && weakest === yi.giEl;
    const recEl = weakIsGi ? suppEl : weakest;
    const el = WD_ELEMENT_INFO[recEl];
    const recRole = recEl === yi.yongEl ? "용신" : recEl === yi.heeEl ? "희신" : "보충 오행";

    const wealthHtml = weakIsGi
        ? `<p class="wd-text"><strong>일간 ${dayStem}${dayHan}(${dayEl})</strong> — ${stemLine} ` +
          `원국에서 <strong>${el0.han}(${weakest})</strong> 기운이 ${weakestCount}개로 가장 얇지만 기신(忌神) 자리라 보충하지 않아요. ` +
          `대신 ${recRole} <strong>${el.han}(${recEl})</strong> 기운을 보태는 쪽으로 보고, 전통적으로 ${el.han}${el.topic} ${el.direction}에 배속됩니다. ${el.direction} 방향이 어울린다고 봅니다.</p>`
        : `<p class="wd-text"><strong>일간 ${dayStem}${dayHan}(${dayEl})</strong> — ${stemLine} ` +
          `원국에서 <strong>${el.han}(${weakest})</strong> 기운이 ${weakestCount}개로 가장 얇아 보충 오행으로 보았고, ` +
          `전통적으로 ${el.han}${el.topic} ${el.direction}에 배속됩니다. ${el.direction} 방향이 어울린다고 봅니다.</p>`;

    const healthHtml = weakIsGi
        ? `<p class="wd-text">${recRole}으로 고른 <strong>${el.han}(${recEl})</strong>${el.topic} 전통적으로 <strong>${el.organ}</strong>의 자리로 봅니다. ${el.healthTip} ` +
          `이 내용은 재미로 보는 참고이며 진단이나 치료가 아닙니다. 몸이 불편하면 병원 진료를 먼저 받으세요.</p>`
        : `<p class="wd-text">사주에서 가장 얇은 <strong>${el.han}(${weakest})</strong>${el.topic} 전통적으로 <strong>${el.organ}</strong>의 자리로 봅니다. ${el.healthTip} ` +
          `이 내용은 재미로 보는 참고이며 진단이나 치료가 아닙니다. 몸이 불편하면 병원 진료를 먼저 받으세요.</p>`;

    const dirWord = weakIsGi
        ? `${recRole} ${el.han}(${recEl})의 ${el.direction}`
        : `보충 오행인 ${el.han}의 ${el.direction}`;
    const signs = getMoveSignsFromPalja(palja);
    let moveText;
    if (signs.yeokma && signs.chung) {
        moveText = `사주에 <strong>역마(驛馬)와 충(沖)</strong>의 움직임이 함께 보여 이동과 변화가 잦은 구조로 봅니다. ${dirWord} 방향을 재미로 참고해 보세요.`;
    } else if (signs.yeokma) {
        moveText = `사주에 <strong>역마(驛馬)</strong>의 움직임이 보여 자리를 옮기거나 다니는 일이 많은 구조로 봅니다. 이사·출장·여행이 잦다면 ${dirWord} 방향이 어울린다고 봅니다.`;
    } else if (signs.chung) {
        moveText = `사주에 <strong>충(沖)</strong>의 움직임이 보여 변화와 이동이 함께 오는 구조로 봅니다. 이사를 생각한다면 ${dirWord} 방향을 재미로 참고해 보세요.`;
    } else {
        moveText = `원국에 역마·충의 움직임이 크게 보이지 않아 한곳에 자리 잡는 편이 편한 구조로 봅니다. 이사·이동은 서두르기보다 계획을 세워 정하고, ${dirWord} 방향은 재미로만 참고해 보세요.`;
    }

    root.innerHTML = `
        <div class="wd-head">
            <span class="wd-badge">재미로 보는 오행 나침반</span>
            <h3>재물·건강·이동운과 방향 기운</h3>
            <p>사주 원국의 오행과 일간을 바탕으로 가볍게 읽은 참고 내용입니다.</p>
        </div>
        <div class="finance-card wd-card">
            <span class="wd-kicker wealth">💰 재물운</span>
            <h4>재물 성향과 보충 방향</h4>
            ${wealthHtml}
            <div class="wd-actions">
                <a class="wd-btn wd-btn-sub" href="/finance/region-guide/">지역·방향 가이드 보기</a>
            </div>
        </div>
        <div class="finance-card wd-card">
            <span class="wd-kicker health">🩺 건강운</span>
            <h4>몸의 자리 참고</h4>
            ${healthHtml}
            <div class="wd-actions">
                <a class="wd-btn wd-btn-sub" href="/saju/oheng/">오행과 몸의 자리 참고 안내 보기</a>
            </div>
        </div>
        <div class="finance-card wd-card">
            <span class="wd-kicker move">🧭 이사·이동운</span>
            <h4>이동의 기운과 어울리는 방향</h4>
            <p class="wd-text">${moveText}</p>
            <div class="wd-actions">
                <a class="wd-btn wd-btn-sub" href="/finance/region-guide/">지역·방향 가이드 보기</a>
            </div>
        </div>
        <p class="wd-disclaimer">이 내용은 사주 오행을 전통적인 배속에 따라 재미로 읽은 참고 콘텐츠이며, 투자 판단이나 의료적 진단, 이사·매매의 근거가 될 수 없습니다. 금융·주거 결정은 공식 자료와 본인의 상황을 기준으로 정하고, 몸이 불편하면 병원 진료를 먼저 받으세요.</p>
    `;
}

function renderFinanceInsight(baZi, todayStem, todayBranch, todayTenGod, todayStemTenGod, todayGiEl) {
    const section = document.getElementById('finance-section');
    if (!section) return;

    try {
        const palja = {
            yS: baZi.getYearGan(), yB: baZi.getYearZhi(),
            mS: baZi.getMonthGan(), mB: baZi.getMonthZhi(),
            dS: baZi.getDayGan(), dB: baZi.getDayZhi(),
            hS: baZi.getTimeGan(), hB: baZi.getTimeZhi()
        };
        const chars = Object.values(palja).filter(ch => ch && ELEMENTS_KR[ch]);
        const dayStem = palja.dS;
        if (!dayStem || chars.length < 4) { section.classList.add('hidden'); return; }

        const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
        chars.forEach(ch => counts[ELEMENTS_KR[ch]]++);

        const EL_ORDER = ["목", "화", "토", "금", "수"];
        const sorted = EL_ORDER.slice().sort((a, b) => (counts[a] - counts[b]) || (EL_ORDER.indexOf(a) - EL_ORDER.indexOf(b)));
        const weakest = sorted[0];
        const second = sorted[1];
        const strongest = sorted[4];
        const flat = counts[strongest] - counts[weakest] <= 0;

        const distText = EL_ORDER.map(el => `${FIN_ELEMENT_INFO[el].han} ${counts[el]}`).join(" · ");
        const stateWord = (n) => n === 0 ? "아예 비어 있는" : n === 1 ? "얇은" : n >= 3 ? "넘치는" : "고른";

        const finData = FIN_TENGODS[todayTenGod] || FIN_TENGODS["비견"];

        // 오늘 강조할 자산 키워드 (부족한 오행 + 오늘 십신)
        const active = new Set();
        [weakest, second].forEach(el => (FIN_ELEMENT_INFO[el].assets || []).forEach(a => active.add(a)));
        (FIN_TENGOD_ASSETS[todayTenGod] || []).forEach(a => active.add(a));
        const activeList = FIN_ASSET_CHIPS.filter(a => active.has(a));

        const stemTG = todayStemTenGod || todayTenGod;
        const dayText = `오늘은 ${todayStem}(${stemTG})·${todayBranch}(${todayTenGod})일, 지지 ${todayTenGod}의 기운이 들어오는 날입니다`;
        const weakList = EL_ORDER.filter(el => counts[el] === counts[weakest]);
        const strongList = EL_ORDER.filter(el => counts[el] === counts[strongest]);
        const elNames = (list) => list.map(el => `${FIN_ELEMENT_INFO[el].han}(${el})`).join("·");
        const elSummary = flat
            ? `사주 원국의 오행은 ${distText}로 비교적 고르게 퍼져 있습니다. ${dayText} — 재물 성향의 키는 "${finData.key}"입니다.`
            : `사주 원국의 오행은 ${distText}입니다. ${elNames(weakList)} 기운이 가장 얇고 ${elNames(strongList)} 기운이 가장 두텁습니다. ${dayText} — 재물 성향의 키는 "${finData.key}"입니다.`;

        const weakInfo = FIN_ELEMENT_INFO[weakest];
        const weakLine = counts[weakest] >= 3
            ? `<strong>${weakInfo.han}(${weakest}) 과다</strong> — ${weakInfo.strongTip}`
            : `<strong>${weakInfo.han}(${weakest}) 부족</strong> — ${weakInfo.weakTip}`;

        const shapeLine = `<strong>오늘의 십신 천간 ${stemTG}·지지 ${todayTenGod}(${finData.key})</strong> — ${finData.line}`;
        const checkLine = `<strong>오늘의 참고 포인트</strong> — ${activeList.join(" · ")} 유형의 비중과 자동이체·납입일을 살펴보는 날.`;

        // 첫 카드(재물 성향 / 자산·재테크 성향)는 재물 성향 참고 아코디언으로 통합돼
        // 요소가 남아 있을 때만 갱신한다 (오늘의 일진 한 줄은 아코디언 본문 상단에 표시).
        const finSummaryEl = document.getElementById('fin-summary');
        if (finSummaryEl) {
            finSummaryEl.innerHTML = elSummary;
            const finTagsEl = document.getElementById('fin-tags');
            if (finTagsEl) finTagsEl.innerHTML = FIN_ASSET_CHIPS
                .map(ch => `<span class="finance-tag${active.has(ch) ? " on" : ""}">${ch}</span>`).join("");
            const finActionsEl = document.getElementById('fin-actions');
            if (finActionsEl) finActionsEl.innerHTML = [weakLine, shapeLine, checkLine]
                .map(t => `<li>${t}</li>`).join("");
            const finCautionEl = document.getElementById('fin-caution');
            if (finCautionEl) finCautionEl.innerHTML = `<strong>오늘의 주의 포인트</strong> — ${finData.caution}`;
        }

        // --- 사주 구조: 역마·충·재성 ---
        const branches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(Boolean);
        const YEOKMA_SET = {
            "申": "寅", "子": "寅", "辰": "寅", "寅": "申", "午": "申", "戌": "申",
            "亥": "巳", "卯": "巳", "未": "巳", "巳": "亥", "酉": "亥", "丑": "亥"
        };
        const hasYeokma = branches.includes(YEOKMA_SET[palja.yB]) || branches.includes(YEOKMA_SET[palja.dB]);
        const CHUNG_PAIRS = [["子", "午"], ["丑", "未"], ["寅", "申"], ["卯", "酉"], ["辰", "戌"], ["巳", "亥"]];
        const hasChung = CHUNG_PAIRS.some(pair => branches.includes(pair[0]) && branches.includes(pair[1]));
        const move = hasYeokma || hasChung;

        let jaeCount = 0;
        chars.forEach(ch => { if (getTenGod(ELEMENTS_KR[dayStem], ELEMENTS_KR[ch]) === "재성") jaeCount++; });
        const inSeongEl = EL_ORDER.find(el => getTenGod(ELEMENTS_KR[dayStem], el) === "인성");
        let isSinyak = false;
        try { isSinyak = computeStrength(palja).label === "신약"; }
        catch (_) { isSinyak = (counts[ELEMENTS_KR[dayStem]] + (inSeongEl ? counts[inSeongEl] : 0)) < 4; }

        const insItems = [];
        const used = new Set();
        const addIns = (name, priority, reason) => {
            if (insItems.length >= 4 || used.has(name)) return;
            used.add(name);
            insItems.push({ name, priority, reason });
        };

        addIns("실손의료비보험", "기본 참고", "일반적인 보장 구조에서 먼저 살펴보는 기본 영역이라는 참고 설명입니다. 입원·통원·처방 실손 영역의 특징을 비교해 보는 자료로 활용할 수 있습니다.");
        addIns(FIN_ELEMENT_INFO[weakest].insurance, "성향 참고", FIN_ELEMENT_INFO[weakest].insReason.replace("{w}", stateWord(counts[weakest])));
        addIns(FIN_ELEMENT_INFO[second].insurance, "성향 참고", FIN_ELEMENT_INFO[second].insReason.replace("{w}", stateWord(counts[second])));
        if (move) {
            addIns("운전자보험·여행자보험", "구조 참고", `사주에 ${hasYeokma ? "역마" : "충"}의 움직임이 보여 이동과 변동이 잦은 구조입니다. 차를 몰거나 떠나는 일이 많은 만큼 운전자보험·여행자보험 영역을 참고로 함께 비교해 볼 수 있습니다.`);
        }
        addIns("연금보험", "노후 참고", (jaeCount > 0
            ? `사주에 재성이 ${jaeCount}개 있습니다. 들어오는 돈의 일부를 연금저축·연금 영역으로 옮겨 두는 흐름을 참고로 볼 수 있으며, 은퇴 후 현금흐름과도 연결해 볼 수 있습니다.`
            : `사주에 재성이 거의 보이지 않는 구조입니다. 들어오는 돈을 쌓아 두는 장치가 필요한 구조로, 연금 영역을 노후 현금흐름 참고로 함께 살펴볼 수 있습니다.`));
        addIns("간병·장기요양보험", "노후 참고", "사주가 길게 늘어지는 병을 견디는 힘을 봅니다. 간병·장기요양 영역은 길어진 간병 기간의 부담을 함께 살펴보는 보장 영역으로 참고할 수 있습니다.");
        addIns("치아보험", "참고", "사주에서 金(치아·뼈)의 결을 함께 봅니다. 보험 적용이 적은 임플란트·보철 비용 영역을 비교해 볼 수 있는 참고입니다.");
        addIns("골절·상해보험", "참고", "木(근골격)의 결을 함께 봅니다. 운동·이동 중 생기는 골절과 상해 영역은 실손 영역과 함께 비교해 보는 참고가 될 수 있습니다.");
        addIns("암·심뇌혈관 2대 질병 진단비", "참고", "火(심혈관)의 결을 함께 봅니다. 큰 병의 진단비 영역은 실손과 별개로 목돈을 준비하는 보장 영역으로 참고할 수 있습니다.");

        const remaining = FIN_INSURANCE_ALL.filter(name => !used.has(name));

        const insSummary = flat
            ? `오행이 고르게 퍼진 사주라 ${FIN_ELEMENT_INFO[weakest].han}(${weakest}) ${counts[weakest]}개 축부터 보장 영역 참고를 정리했습니다.${move ? " 역마·충의 움직임이 있어 이동·변동 보장 영역도 함께 봅니다." : ""}`
            : `${FIN_ELEMENT_INFO[weakest].han}(${weakest}) ${counts[weakest]}개, ${FIN_ELEMENT_INFO[second].han}(${second}) ${counts[second]}개로 약한 축을 기준으로 보장 영역 참고를 정리했습니다.${move ? " 역마·충의 움직임이 있어 이동·변동 보장 영역도 함께 봅니다." : ""}${isSinyak ? " 신약(쓰임이 넓은 결) 구조라 노후 대비 보장 영역을 조금 더 함께 봤습니다." : ""}`;

        document.getElementById('ins-summary').innerHTML = insSummary;
        document.getElementById('ins-list').innerHTML = insItems.map(it =>
            `<li class="insurance-item">
                <div class="insurance-item-head">
                    <span class="insurance-name">${it.name}</span>
                    <span class="insurance-priority">${it.priority}</span>
                </div>
                <p class="insurance-reason">${it.reason}</p>
            </li>`).join("");
        const restEl = document.getElementById('ins-rest');
        if (restEl) restEl.innerHTML = remaining.length ? `함께 비교해 볼 보장 영역 — ${remaining.join(" · ")}` : "";

        // --- 💳 보충 오행 컬러별 카드 디자인 특징 비교 (실제 플레이트 색 매칭) ---
        //     기신 오행은 색으로 권하지 않는다(보충 컬러 규칙과 같은 원칙). 가장 얇은 오행이 기신이면
        //     그다음으로 얇은 오행(기신 제외)을 보충 색으로 잡는다.
        const cardOrder = EL_ORDER.slice()
            .sort((a, b) => (counts[a] - counts[b]) || (EL_ORDER.indexOf(a) - EL_ORDER.indexOf(b)))
            .filter(el => el !== todayGiEl);
        const cardEl = cardOrder[0] || weakest;
        const cardSecond = cardOrder.find(el => el !== cardEl) || cardEl;
        const cardFellBack = cardEl !== weakest;
        const cardInfo = FIN_CARD_INFO[cardEl];
        const cardSub = FIN_CARD_INFO[cardSecond];
        const cardList = cardInfo.cards || [];
        const subCardList = (cardSub.cards || []).filter(c => !cardList.some(o => o.name === c.name));
        const cardSummary = flat
            ? `오행이 고르게 퍼진 사주라 보충 색은 ${cardInfo.han}(${cardEl}) ${cardInfo.colorName} 계열로 잡았습니다. 아래 카드는 <strong>실제 플레이트(디자인) 색이 그 계열로 확인된 국내 신용카드</strong>의 디자인·혜택 특징 비교 정보입니다. 특정 카드 가입을 권하지 않습니다.`
            : cardFellBack
                ? `가장 얇은 ${FIN_ELEMENT_INFO[weakest].han}(${weakest}) 기운은 기신이라 색으로 권하지 않고, 그다음으로 얇은 ${cardInfo.han}(${cardEl}) 기운을 보충 색(<strong>${cardInfo.colorName}</strong> 계열)으로 잡았습니다. 아래 카드는 <strong>실제 플레이트(디자인) 색이 그 계열로 확인된 국내 신용카드</strong>의 디자인·혜택 특징 비교 정보입니다. 특정 카드 가입을 권하지 않습니다.`
                : `사주에서 ${cardInfo.han}(${cardEl}) 기운이 ${counts[cardEl]}개로 가장 얇아, 보충 색은 <strong>${cardInfo.colorName}</strong> 계열로 참고해 볼 수 있습니다. 지갑을 열 때마다 그 색이 보충 오행을 떠올리게 하는 가벼운 개운 아이템으로 보시면 됩니다. 아래 카드는 <strong>실제 플레이트(디자인) 색이 그 계열로 확인된 국내 신용카드</strong>의 디자인·혜택 특징 비교 정보이며, 특정 카드 가입을 권하지 않습니다.`;

        const cardEls = {
            summary: document.getElementById('card-summary'),
            swatches: document.getElementById('card-swatches'),
            real: document.getElementById('card-real-list'),
            realNote: document.getElementById('card-real-note'),
            benefits: document.getElementById('card-benefits'),
            actions: document.getElementById('card-actions'),
            caution: document.getElementById('card-caution')
        };
        if (cardEls.summary && cardEls.swatches && cardEls.actions) {
            cardEls.summary.innerHTML = cardSummary;
            cardEls.swatches.innerHTML =
                `<span class="card-swatch" style="background:${cardInfo.gradient}"><span class="card-swatch-name">${cardInfo.han} ${cardInfo.colorName}</span><span class="card-swatch-tag">보충 색</span></span>` +
                `<span class="card-swatch card-swatch-sub" style="background:${cardSub.gradient}"><span class="card-swatch-name">${cardSub.han} ${cardSub.colorName}</span><span class="card-swatch-tag">보조</span></span>`;

            if (cardEls.real) {
                cardEls.real.innerHTML = cardList.map(c => `
                    <div class="real-card">
                        <div class="real-card-head">
                            <span class="real-card-plate${c.light ? " is-light" : ""}" style="background:${c.gradient}"><span class="real-card-plate-label">${c.plate}</span></span>
                            <div class="real-card-title">
                                <span class="real-card-name">${c.name}</span>
                                <span class="real-card-meta">${c.issuer} · ${c.type}</span>
                            </div>
                            <span class="real-card-tag">${c.tag}</span>
                        </div>
                        <p class="real-card-plate-desc">플레이트 — ${c.plateDesc}</p>
                        <ul class="real-card-benefits">${c.benefits.map(b => `<li>${b}</li>`).join("")}</ul>
                        <div class="real-card-terms"><span>${c.fee}</span><span>${c.spend}</span></div>
                    </div>`).join("");
            }
            if (cardEls.realNote) {
                cardEls.realNote.innerHTML = subCardList.length
                    ? `<strong>보조 색 ${cardSub.han}(${cardSecond}) ${cardSub.colorName}</strong> 플레이트 카드 — ${subCardList.map(c => `${c.name}(${c.plate})`).join(" · ")}.`
                    : "";
            }
            if (cardEls.benefits) {
                cardEls.benefits.innerHTML = `
                    <div class="card-benefit-row">
                        <span class="card-benefit-label">주요 혜택 영역</span>
                        <span class="card-benefit-tags">${cardInfo.areas.map(a => `<span class="card-benefit-chip">${a}</span>`).join("")}</span>
                    </div>
                    <div class="card-benefit-row">
                        <span class="card-benefit-label">어울리는 소비</span>
                        <span class="card-benefit-text">${cardInfo.pattern}</span>
                    </div>
                    <div class="card-benefit-row">
                        <span class="card-benefit-label">비교 참고 기준</span>
                        <span class="card-benefit-text">${cardInfo.check}</span>
                    </div>`;
            }
            cardEls.actions.innerHTML = [
                `<strong>색과 성향 참고</strong> — ${cardInfo.benefit}`,
                `<strong>실적·연회비 참고</strong> — 전월 실적을 못 채우면 혜택이 사라지고 연회비만 남습니다. 위 카드의 전월실적과 연회비를 내 소비 규모와 비교해 보는 참고 항목입니다.`,
                `<strong>신용카드가 부담되면</strong> — 같은 컬러의 체크카드도 비교해 볼 수 있습니다. 체크카드는 연회비·실적 부담이 적고 캐시백이 바로 붙는 경우가 많습니다.`
            ].map(t => `<li>${t}</li>`).join("");
            if (cardEls.caution) cardEls.caution.innerHTML = `<strong>카드 관련 참고</strong> — ${cardInfo.caution}`;
        }

        renderWealthDirection('wd-section-consulting', { palja, counts });

        section.classList.remove('hidden');
    } catch (err) {
        console.error('Finance insight render failed:', err);
        section.classList.add('hidden');
    }
}

/* 홈 시안 B: '사주 보기' 버튼(#btn-open-consulting)은 폼 제출 버튼(type="submit")이라
   위 saju-form submit 핸들러가 오늘 운세·내 사주(#fortune)를 연다. (별도 click 핸들러 없음) */

/* 💡 종합 조언 문장 조합 — 사주 총평(마침표 포함)을 그대로 살리고, 일진–원국 합충 한 문장과
   점성학 달 무드의 두 번째 문장을 '한편 …'으로 잇는다.
   문장을 잘라 이어 붙이던 방식(replace('날입니다.', '') / split('.')[1])이 만든 어색한 이음과 빠진 마침표를 없앤다. */
function buildFortuneAdvice(tenGodLabel, astroData, overallTrait, interactionAdvice) {
    const traitLine = String(overallTrait || '').trim();
    const moodParts = String((astroData && astroData.mood_desc) || '')
        .split('.')
        .map(s => s.trim())
        .filter(Boolean);
    const moodTail = moodParts.length > 1 ? moodParts.slice(1).join('. ') : '';
    const parts = [`사주에서 보여지는 [${tenGodLabel}]의 사건이 점성학의 [${astroData && astroData.key}] 무드와 만납니다.`];
    if (traitLine) parts.push(/[.!?]$/.test(traitLine) ? traitLine : `${traitLine}.`);
    const inter = String(interactionAdvice || '').trim();
    if (inter) parts.push(/[.!?]$/.test(inter) ? inter : `${inter}.`);
    if (moodTail) parts.push(`한편 ${moodTail}${/[.!?]$/.test(moodTail) ? '' : '.'}`);
    return parts.join(' ').replace(/\s+/g, ' ').replace(/\s+\./g, '.');
}

async function startConsultingAnalysis(opts = {}) {
    const name = document.getElementById('user-name').value.trim();
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const gender = genderEl ? genderEl.value : 'male';
    const dob = document.getElementById('user-dob').value;
    const timeUnknown = isHomeTimeUnknown();
    const time = document.getElementById('user-time').value.trim();
    const cleanTime = timeUnknown ? '1200' : time.replace(/[^0-9]/g, '');
    
    if (!name || dob.replace(/[^0-9]/g, '').length < 8 || cleanTime.length < 4) {
        showFormHint(entryHintFor('fortune'));
        return false;
    }
    if (!isValidDobStr(dob)) {
        showFormHint('생년월일을 정확히 입력해주세요.', 'dob');
        return false;
    }
    if (!timeUnknown && (Number(cleanTime.substring(0, 2)) > 23 || Number(cleanTime.substring(2, 4)) > 59)) {
        showFormHint('태어난 시간을 24시간 형식(HHMM)으로 정확히 입력해주세요.', 'time');
        return false;
    }
    if (typeof Solar === 'undefined') {
        showFormHint('계산 모듈을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'notice');
        return false;
    }
    saveSajuSession({ name, gender, dob, time: cleanTime.substring(0, 2) + ':' + cleanTime.substring(2, 4), timeUnknown });

    let year = 1990; let month = 1; let day = 1; let hour = 12;
    if (dob.replace(/[^0-9]/g, '').length >= 8) {
        let cleanDob = dob.replace(/[^0-9]/g, '');
        year = parseInt(cleanDob.substring(0, 4));
        month = parseInt(cleanDob.substring(4, 6));
        day = parseInt(cleanDob.substring(6, 8));
        hour = timeUnknown ? 12 : parseInt(cleanTime.substring(0, 2));
    }

    const navToken = beginSajuView('fortune', opts.push !== false);
    sajuViewRendered.fortune = false;
    showOnlySajuScreen('consulting-loading-section');

    // Simulate Step Animations
    const steps = [
        document.getElementById('c-step-1'),
        document.getElementById('c-step-2'),
        document.getElementById('c-step-3'),
        document.getElementById('c-step-4')
    ];
    
    for (let i = 0; i < steps.length; i++) {
        await new Promise(r => setTimeout(r, 800));
        if (navToken !== sajuNavToken) return false; // 뒤로가기 등으로 화면을 벗어나면 중단
        steps.forEach(s => s.classList.remove('active-step'));
        steps[i].classList.add('active-step');
        steps[i].style.opacity = '1';
        if (i > 0) steps[i-1].style.opacity = '0.5';
    }
    
    await new Promise(r => setTimeout(r, 1000));
    if (navToken !== sajuNavToken) return false;

    // --- Calculation Logic ---
    let solar = Solar.fromYmdHms(year, month, day, hour, 0, 0);
    let lunar = solar.getLunar();
    let baZi = lunar.getEightChar();
    let fortunePalja = {
        yS: baZi.getYearGan(), yB: baZi.getYearZhi(),
        mS: baZi.getMonthGan(), mB: baZi.getMonthZhi(),
        dS: baZi.getDayGan(), dB: baZi.getDayZhi(),
        hS: baZi.getTimeGan(), hB: baZi.getTimeZhi()
    };
    // '시간 모름' — 정오(12:00) 기준으로 연·월·일을 세우고 시주(時柱)는 비운다(사이트 공통 규칙)
    if (timeUnknown) { fortunePalja.hS = ''; fortunePalja.hB = ''; }
    let userDayStem = baZi.getDayGan();

    // 검색 히스토리 저장(공통 로거) — 오늘의 운세(내 사주 보기) 조회
    if (opts.save !== false) {
        const hhmm = String(cleanTime).substring(0, 2).padStart(2, '0') + ':' + String(cleanTime).substring(2, 4);
        logSajuSearch({
            name: name, dob: dob, time: hhmm, gender: gender, timeUnknown: timeUnknown,
            source: "fortune", lang: currentSajuLang(),
            ...sajuLogMeta(fortunePalja)
        });
    }

    let now = new Date();
    let todaySolar = Solar.fromYmdHms(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), 0);
    let todayLunar = todaySolar.getLunar();
    let todayBaZi = todayLunar.getEightChar();
    
    let todayStem = todayBaZi.getDayGan();
    let todayBranch = todayBaZi.getDayZhi();

    // 오늘의 운세 — 천간·지지 십신 + 원국(오행 과다·부족, 용신·희신·기신, 합충형해) + 시주 + 다층 운(대운·세운·월운)
    //   상수 가중치로 합산한다(난수 없음 · 같은 입력 → 항상 같은 값). saju-fortune-calc.js
    // 다층 운: 오늘 세운·월운은 오늘 만세력(입춘·절기 기준)에서, 대운은 만세력 대운 계산을 재사용해 지금 구간을 찾는다.
    let daeunLayer = null;
    let daeunReading = null;
    try {
        const todayYearGan = todayBaZi.getYearGan(), todayYearZhi = todayBaZi.getYearZhi();
        let sajuYear = now.getFullYear();
        for (const yy of [sajuYear - 1, sajuYear]) {
            const yec = Solar.fromYmdHms(yy, 6, 15, 12, 0, 0).getLunar().getEightChar();
            if (yec.getYearGan() === todayYearGan && yec.getYearZhi() === todayYearZhi) { sajuYear = yy; break; }
        }
        const luck = computeLuck(baZi, fortunePalja.dS, gender, year);
        const cur = (luck && luck.daYun || []).find(d => sajuYear >= d.startYear && sajuYear <= d.endYear);
        if (cur && cur.gz && cur.gz.length === 2) {
            daeunLayer = { stem: cur.gz[0], branch: cur.gz[1] };
            // 지금 대운 한 줄 해석 — /manseryeok/ 대운별 해석 카드와 같은 생성기(해석 층)를 그대로 읽는다.
            const ysInfo = getYongsinInfo(fortunePalja);
            if (ysInfo && ysInfo.strength && ysInfo.yongsin) {
                const readings = buildDaYunReadings({
                    palja: fortunePalja, strength: ysInfo.strength, yongsin: ysInfo.yongsin,
                    elementPcts: ysInfo.strength.pcts, luck
                }, { lang: currentSajuLang() === "ja" ? "ja" : "ko", currentYear: sajuYear });
                daeunReading = readings[luck.daYun.indexOf(cur)] || null;
            }
        }
    } catch (e) { /* 대운 계산을 실패해도 세운·월운만으로 진행 */ }
    const seunLayer = { stem: todayBaZi.getYearGan(), branch: todayBaZi.getYearZhi() };
    const wolunLayer = { stem: todayBaZi.getMonthGan(), branch: todayBaZi.getMonthZhi() };
    const fortune = computeTodayFortune({ palja: fortunePalja, todayStem, todayBranch, now,
        layers: { daeun: daeunLayer, seun: seunLayer, wolun: wolunLayer } });
    if (daeunReading) fortune.daewunReading = daeunReading;
    const stemTenGod = fortune.stemTenGod;
    const branchTenGod = fortune.branchTenGod;
    const tenGodLabel = fortune.tenGodLabel;
    let todayTenGod = branchTenGod || "비견"; // 지지 십신(가중 0.6)을 대표로 — 기존 재물·보험 문구와 호환
    let moonTransit = fortune.moon;

    // --- Rendering Results ---
    let sajuData = CONSULTING_DATA.saju_traits[branchTenGod] || CONSULTING_DATA.saju_traits["비견"];
    let stemSajuData = CONSULTING_DATA.saju_traits[stemTenGod] || CONSULTING_DATA.saju_traits["비견"];
    let astroData = CONSULTING_DATA.astro_moods[moonTransit.elem];

    const s_work = fortune.scores.work;
    const s_romance = fortune.scores.romance;
    const s_wealth = fortune.scores.wealth;
    const s_health = fortune.scores.health;
    const s_overall = fortune.scores.overall;

    // 천간·지지 두 십신의 해석 문장을 오늘 그 영역 점수 구간에 맞춰 합쳐 보여 준다(같은 십신이면 한 번만)
    function combinedTrait(key, score) {
        const a = traitLineByScore(stemTenGod, key, score);
        const b = traitLineByScore(branchTenGod, key, score);
        return stemTenGod === branchTenGod ? b : `${a} ${b}`.trim();
    }

    // 일진–원국 합·충·형·해가 오늘 그 영역 점수에 준 방향(INTERACTION_POINTS)을 한 줄로 보여 준다
    function renderInteractionNote(area) {
        const note = fortune.interactionNotes && fortune.interactionNotes.areas ? fortune.interactionNotes.areas[area] : "";
        if (!note) return "";
        return `<div style="margin-top: 0.9rem; padding: 0.65rem 0.85rem; background: #eef2ff; border-left: 3px solid #6366f1; border-radius: 4px; font-size: 0.85rem; color: #3730a3; line-height: 1.55;"><strong>🔗 일진–원국:</strong> ${note}</div>`;
    }

    // 원국에 이미 과다(≥30%)한 오행이 오늘 또 들어올 때 — 건강 점수·문구가 "괜찮다"로 흐르지 않게 경고 한 단락
    function renderHealthWarning(warning) {
        if (!warning || !warning.text) return "";
        return `<div class="fortune-excess-warn" style="margin: 0.2rem 0 0.9rem; padding: 0.7rem 0.85rem; background: #fff7ed; border-left: 3px solid #f97316; border-radius: 4px; font-size: 0.85rem; color: #9a3412; line-height: 1.55; word-break: keep-all; overflow-wrap: anywhere;">
            <div style="font-weight: bold; margin-bottom: 0.3rem;">${warning.title}</div>
            <div>${warning.text}</div>
        </div>`;
    }

    // 🧭 겹쳐 보는 운 흐름 — 대운·세운·월운·일진을 겹쳐 본 요약 + 합국·운↔운 충합 + 역할 분리(타이밍 신호 / 배경·결 설명)
    function renderLayerFlow(f) {
        const ly = f && f.layers;
        if (!ly || !ly.pillarLine || !ly.active || !ly.active.length) return "";
        const timing = (f.timingSignals && f.timingSignals.items) || [];
        const bg = (f.backgroundNotes && f.backgroundNotes.items) || [];
        const flow = Array.isArray(ly.flowLines) ? ly.flowLines : [];
        const badge = (bgc, fg, txt) => `<span style="display:inline-block; font-size:0.68rem; font-weight:700; color:${fg}; background:${bgc}; border-radius:999px; padding:0.05rem 0.45rem; margin-right:0.3rem; vertical-align:middle; white-space:nowrap;">${txt}</span>`;
        const rows = [
            `<div style="font-weight:700; color:#1e293b; margin-bottom:0.2rem;">🧭 겹쳐 보는 운 흐름</div>`,
            `<div style="color:#475569;">${ly.pillarLine}</div>`
        ];
        if (f.daewunReading && f.daewunReading.summary) {
            const escLine = String(f.daewunReading.summary).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
            rows.push(`<div style="margin-top:0.3rem; padding-top:0.3rem; border-top:1px dashed #e2e8f0; color:#9d174d;">↳ ${escLine}</div>`);
        }
        if (timing.length) {
            rows.push(`<div style="margin-top:0.3rem;">${badge("#fef3c7", "#92400e", "⏱ 타이밍 신호")} ${timing.slice(0, 4).map(i => i.short).join(" · ")}</div>`);
        }
        if (bg.length) {
            rows.push(`<div style="margin-top:0.25rem;">${badge("#e0e7ff", "#3730a3", "📖 배경·결 설명")} ${bg.map(i => i.short).join(" · ")}</div>`);
        }
        if (flow.length) {
            rows.push(`<div style="margin-top:0.25rem; color:#64748b;">${flow.map(l => `<div>· ${l}</div>`).join("")}</div>`);
        }
        return `<div class="fortune-layer-flow" style="margin: 0 0 1rem; padding: 0.6rem 0.78rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 0.78rem; line-height: 1.5; color: #334155; word-break: keep-all; overflow-wrap: anywhere;">${rows.join("")}</div>`;
    }

    function renderScoreBar(score) {
        let color = score >= 80 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444';
        return `<div style="margin-bottom: 1.2rem; background: #f8fafc; padding: 1rem; border-radius: 8px; border: 1px solid #e2e8f0;">
            <div style="display: flex; justify-content: space-between; font-weight: bold; margin-bottom: 0.5rem; font-size: 0.9rem;">
                <span style="color: #334155;">분석 점수</span>
                <span style="color: ${color}; font-size: 1.1rem;">${score} <span style="font-size: 0.8rem; color: #94a3b8;">/ 100</span></span>
            </div>
            <div style="width: 100%; background: #e2e8f0; border-radius: 8px; height: 8px; overflow: hidden;">
                <div style="width: ${score}%; background: ${color}; height: 100%; border-radius: 8px; transition: width 1s ease-in-out;"></div>
            </div>
        </div>`;
    }

    document.getElementById('c-title').innerHTML = `오늘은 <span class="ct-keep"><strong>${todayStem}(${stemTenGod})·${todayBranch}(${branchTenGod})</strong>일,</span><br>당신에게는 <span class="ct-keep"><strong>[${tenGodLabel}]</strong>의</span> 기운이 함께 들어옵니다.`;
    const escKey = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    document.getElementById('c-saju-key').innerHTML = `명리학: 천간 ${escKey(todayStem)} <span class="ct-keep">${escKey(stemTenGod)}(${escKey(stemSajuData.key)})</span> · 지지 ${escKey(todayBranch)} <span class="ct-keep">${escKey(branchTenGod)}(${escKey(sajuData.key)})</span>`;
    document.getElementById('c-astro-key').innerHTML = `점성학: 달이 ${escKey(moonTransit.sign)} <span class="ct-keep">(${escKey(moonTransit.elem)}, 황경 ${escKey(moonTransit.deg.toFixed(1))}°)에</span> 위치하여 <span class="ct-keep">${escKey(astroData.key)} 상승</span>`;
    const fortuneBasisEl = document.getElementById('c-fortune-basis');
    if (fortuneBasisEl) fortuneBasisEl.textContent = fortune.basisLine;

    const overallTraitLine = traitLineByScore(branchTenGod, 'overall', s_overall);
    const interNotes = fortune.interactionNotes || { summary: "", advice: "", areas: {} };
    document.getElementById('c-desc-overall').innerHTML = renderScoreBar(s_overall) + renderOutfitOverall() + renderLayerFlow(fortune)
        + `<strong>사주 기반:</strong> 천간 ${todayStem}(${stemTenGod}) — ${traitLineByScore(stemTenGod, 'overall', s_overall)} 지지 ${todayBranch}(${branchTenGod}) — ${overallTraitLine}<br><br>`
        + (interNotes.summary ? `<strong>일진–원국 흐름:</strong> ${interNotes.summary}<br><br>` : "")
        + `<strong>점성학 기반:</strong> ${astroData.mood_desc}<br><br>`
        + `<strong>💡 종합 조언:</strong> ${buildFortuneAdvice(tenGodLabel, astroData, overallTraitLine, interNotes.advice)}`;

    // --- Outfit Suggestion Logic — 용신·희신 기준, 기신 색은 권하지 않는다 (saju-fortune-calc.js) ---
    const outfit = fortune.outfit;

    // 종합 탭 상단 한 줄 요약 — 오늘의 추천 컬러(개운 코디)를 스크롤 없이 바로 보이게
    function renderOutfitOverall() {
        const o = fortune.outfit;
        if (!o || !o.color) return "";
        return `<div class="fortune-outfit-overall" style="margin: 0 0 1rem; padding: 0.85rem 0.9rem; background: #f0fdf4; border-left: 3px solid #22c55e; border-radius: 8px; word-break: keep-all; overflow-wrap: anywhere;">
            <div style="font-weight: bold; color: #166534; font-size: 0.85rem; margin-bottom: 0.3rem;">👕 [오늘의 추천 컬러 · 개운 코디]</div>
            <div style="font-size: 0.95rem; font-weight: 700; color: #15803d; margin-bottom: 0.3rem; line-height: 1.45;">오늘의 컬러: ${escKey(o.color)} <span style="font-weight: 500; font-size: 0.8rem;">(${escKey(o.style)})</span></div>
            <div style="font-size: 0.8rem; color: #15803d; opacity: 0.9; line-height: 1.55;">💡 ${escKey(o.reason)}</div>
        </div>`;
    }

    function renderOutfit(category, text) {
        return `<div style="margin-top: 1rem; padding: 1rem; background: #f0fdf4; border-left: 3px solid #22c55e; border-radius: 4px;">
            <div style="font-weight: bold; color: #166534; font-size: 0.85rem; margin-bottom: 0.3rem;">👕 [${category} 맞춤 개운 코디]</div>
            <div style="font-size: 0.8rem; color: #15803d; margin-bottom: 0.5rem; opacity: 0.9;">💡 ${outfit.reason} <strong>${outfit.color} (${outfit.style})</strong> 추천.</div>
            <div style="font-size: 0.9rem; color: #15803d;">▶ ${text}</div>
        </div>`;
    }

    document.getElementById('c-desc-work').innerHTML = renderScoreBar(s_work) + combinedTrait('work', s_work) + renderInteractionNote('work') + renderOutfit('직장/학업', outfit.advice.work);
    document.getElementById('c-desc-romance').innerHTML = renderScoreBar(s_romance) + combinedTrait('romance', s_romance) + renderInteractionNote('romance') + renderOutfit('연애/대인', outfit.advice.romance);
    document.getElementById('c-desc-wealth').innerHTML = renderScoreBar(s_wealth) + combinedTrait('wealth', s_wealth) + renderInteractionNote('wealth') + renderOutfit('재물', outfit.advice.wealth)
        + `<span style="display:block; font-size:0.75rem; color:#94a3b8; margin-top:0.7rem; line-height:1.5;">※ 재물·투자 운세는 오늘의 기운을 읽은 참고용 해석이며, 투자 권유나 매매 자문이 아닙니다.</span>`;
    document.getElementById('c-desc-health').innerHTML = renderScoreBar(s_health) + renderHealthWarning(fortune.healthWarning) + renderLayerFlow(fortune) + combinedTrait('health', s_health) + renderInteractionNote('health') + renderOutfit('건강/심리', outfit.advice.health);

    document.getElementById('c-remedy').innerHTML = `${astroData.remedy} ${fortune.remedyNote}`;

    // 🛡 사주 맞춤 보험 제안 · 💳 보충 오행 컬러 카드 (사주 원국·오늘 일진 기반)
    //    (기존 '재물 성향 / 자산·재테크 성향' 카드는 아래 재물 성향 참고 아코디언으로 통합)
    renderFinanceInsight(baZi, todayStem, todayBranch, todayTenGod, stemTenGod, fortune.yongsin.giEl);

    // 🌗 낮사밤사 — #fortune 결과 안에는 넣지 않는다(별도 #tendency 화면·퀵메뉴에서만)
    // 탭별 해석 카드마다 쌍따옴표 후킹 한마디(점수 구간에 맞는 문구만) + 섹션 공유 버튼
    decorateFortuneAnalysisCards(fortunePalja, { stem: todayStem, branch: todayBranch, tenGod: todayTenGod, tenGodLabel, scores: fortune.scores });

    // 📜 내 사주 스토리텔링·내 사주 분석(귀격·고전·비밀·재물)은 내 사주·만세력(/manseryeok/)으로 통합했다 — 여기 오늘의 운세 화면에는 넣지 않는다
    // ⭐ 내 사주 해석 자기평가(로그인 회원만) — #fortune 결과 맨 아래 1곳
    fortuneFeedbackPalja = fortunePalja;
    paintFortuneFeedback();

    if (navToken !== sajuNavToken) return false;

    // Switch to Result Screen
    markViewRendered('fortune');
    sajuPendingView = null;
    showOnlySajuScreen('consulting-result-section');

    // 공유 버튼 클릭 시 바로 공유할 수 있도록 결과 이미지 미리 준비
    prepareShareImage('consulting', {
        element: document.querySelector('#consulting-result-section .consulting-cards'),
        filename: 'saju-match-daily.png',
        backgroundColor: '#ffffff'
    });
    return true;
}

// Tab Logic for Consulting
document.querySelectorAll('.c-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.c-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.c-tab-content').forEach(c => c.classList.remove('active'));
        
        e.target.classList.add('active');
        document.getElementById(e.target.getAttribute('data-target')).classList.add('active');
    });
});

document.getElementById('consulting-back-btn').addEventListener('click', () => {
    goSajuHome();
});

/* ============================================================
 * ⭐ 내 사주 해석 자기평가(일치율) — 로그인 회원 · #fortune 결과 맨 아래 1곳
 *   - 5단계 일치율(overall 1~5)을 한 번 누르면 바로 저장, 섹션 칩(5개)은
 *     맞음(✓) → 안 맞음(✕) → 해제 를 한 번씩 눌러 고친다.
 *   - saju_feedback/{uid} 한 문서에 덮어쓴다(다시 평가하면 같은 문서 갱신).
 *   - 로그인하지 않은 방문자에게는 아무것도 보이지 않는다.
 * ============================================================ */
const FEEDBACK_COLLECTION = 'saju_feedback';
const FEEDBACK_RATINGS = [
    { value: 5, label: '매우 정확' },
    { value: 4, label: '비슷한 편' },
    { value: 3, label: '반반' },
    { value: 2, label: '다른 편' },
    { value: 1, label: '전혀 다름' }
];
const FEEDBACK_SECTIONS = [
    { key: 'trait', label: '성격·기질' },
    { key: 'romance', label: '연애·대인' },
    { key: 'wealth', label: '재물·투자' },
    { key: 'health', label: '건강·심리' },
    { key: 'secret', label: '비밀·은밀한 궁합' }
];
let fortuneFeedbackPalja = null;
let fbState = { key: '', uid: '', sig: '', overall: 0, matched: [], unmatched: [] };
let fbSaveChain = Promise.resolve();
let fbSaveSeq = 0;

function feedbackSignature(palja) {
    if (!palja) return '';
    return `${palja.yS || ''}${palja.yB || ''}${palja.mS || ''}${palja.mB || ''}${palja.dS || ''}${palja.dB || ''}${palja.hS || ''}${palja.hB || ''}`;
}
function feedbackRatingLabel(v) {
    const r = FEEDBACK_RATINGS.find(x => x.value === v);
    return r ? r.label : '';
}
function setFortuneFeedbackStatus(kind) {
    const el = document.getElementById('ffb-status');
    if (!el) return;
    el.classList.toggle('is-error', kind === 'error');
    el.classList.toggle('is-saving', kind === 'saving');
    el.textContent = kind === 'saving' ? '저장 중…'
        : kind === 'saved' ? '✓ 평가 저장 완료'
        : kind === 'error' ? '저장 실패 · 다시 눌러 주세요'
        : '';
}
function fortuneFeedbackHtml() {
    const rateBtns = FEEDBACK_RATINGS.map(r =>
        `<button type="button" class="ffb-rate" data-fb-rate="${r.value}" aria-pressed="false">${r.label}</button>`
    ).join('');
    const chips = FEEDBACK_SECTIONS.map(s =>
        `<button type="button" class="ffb-chip" data-fb-sec="${s.key}" aria-pressed="false">${s.label}</button>`
    ).join('');
    return `<div class="ffb-card">
        <div class="ffb-head">
            <span class="ffb-title">이 해석, 나와 얼마나 비슷한가요?</span>
            <span class="ffb-status" id="ffb-status" role="status" aria-live="polite"></span>
        </div>
        <div class="ffb-rates" role="group" aria-label="일치율 5단계">${rateBtns}</div>
        <div class="ffb-sections hidden" id="ffb-sections">
            <div class="ffb-sec-guide">잘 맞으면 ✓, 안 맞으면 ✕ · 한 번 더 누르면 해제</div>
            <div class="ffb-chips" role="group" aria-label="섹션별 잘 맞음·안 맞음">${chips}</div>
        </div>
        <p class="ffb-note">이 평가는 해석 정확도를 높이는 데 쓰여요.</p>
    </div>`;
}
function syncFortuneFeedbackUI() {
    const wrap = document.getElementById('fortune-feedback');
    if (!wrap) return;
    wrap.querySelectorAll('[data-fb-rate]').forEach(btn => {
        const on = Number(btn.dataset.fbRate) === fbState.overall;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const secBox = document.getElementById('ffb-sections');
    if (secBox) secBox.classList.toggle('hidden', fbState.overall <= 0);
    wrap.querySelectorAll('[data-fb-sec]').forEach(btn => {
        const key = btn.dataset.fbSec;
        const sec = FEEDBACK_SECTIONS.find(s => s.key === key);
        const yes = fbState.matched.includes(key);
        const no = fbState.unmatched.includes(key);
        const label = sec ? sec.label : key;
        btn.classList.toggle('is-yes', yes);
        btn.classList.toggle('is-no', no);
        btn.setAttribute('aria-pressed', (yes || no) ? 'true' : 'false');
        btn.setAttribute('aria-label', `${label} — ${yes ? '잘 맞음' : (no ? '안 맞음' : '선택 안 함')}`);
        btn.textContent = `${yes ? '✓ ' : (no ? '✕ ' : '')}${label}`;
    });
}
async function loadFortuneFeedback() {
    const key = fbState.key;
    const uid = fbState.uid;
    const sig = fbState.sig;
    if (!uid || !key) return;
    try {
        const snap = await getDoc(doc(db, FEEDBACK_COLLECTION, uid));
        if (fbState.key !== key || !snap.exists()) return;
        const d = snap.data() || {};
        if (d.sajuSignature !== sig) return;
        const overall = Number(d.overall);
        if (!Number.isInteger(overall) || overall < 1 || overall > 5) return;
        const validKeys = (arr) => Array.isArray(arr)
            ? arr.filter(k => FEEDBACK_SECTIONS.some(s => s.key === k))
            : [];
        fbState.overall = overall;
        fbState.matched = validKeys(d.matchedSections);
        fbState.unmatched = validKeys(d.unmatchedSections).filter(k => !fbState.matched.includes(k));
        syncFortuneFeedbackUI();
        setFortuneFeedbackStatus('saved');
    } catch (err) {
        console.debug('[feedback] load skipped:', (err && err.code) || err);
    }
}
function paintFortuneFeedback() {
    const wrap = document.getElementById('fortune-feedback');
    if (!wrap) return;
    const user = sajuAccountUser;
    const sig = feedbackSignature(fortuneFeedbackPalja);
    if (!user || !sig) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        fbState = { key: '', uid: '', sig: '', overall: 0, matched: [], unmatched: [] };
        return;
    }
    const key = `${user.uid}|${sig}`;
    const changed = fbState.key !== key;
    if (changed) {
        fbState = { key, uid: user.uid, sig, overall: 0, matched: [], unmatched: [] };
    }
    if (changed || !wrap.querySelector('.ffb-card')) {
        wrap.innerHTML = fortuneFeedbackHtml();
    }
    wrap.classList.remove('hidden');
    syncFortuneFeedbackUI();
    if (changed) loadFortuneFeedback();
}
function saveFortuneFeedback() {
    const st = fbState;
    if (!st.uid || !st.sig || st.overall <= 0) return;
    const payload = {
        uid: st.uid,
        overall: st.overall,
        label: feedbackRatingLabel(st.overall),
        matchedSections: st.matched.slice(),
        unmatchedSections: st.unmatched.slice(),
        sajuSignature: st.sig,
        updatedAt: serverTimestamp()
    };
    const uid = st.uid;
    const key = st.key;
    const seq = ++fbSaveSeq;
    setFortuneFeedbackStatus('saving');
    fbSaveChain = fbSaveChain.then(async () => {
        try {
            await setDoc(doc(db, FEEDBACK_COLLECTION, uid), payload);
            if (fbState.key === key && seq === fbSaveSeq) setFortuneFeedbackStatus('saved');
        } catch (err) {
            console.warn('[feedback] save failed:', (err && err.code) || err);
            if (fbState.key === key && seq === fbSaveSeq) setFortuneFeedbackStatus('error');
        }
    });
    return fbSaveChain;
}
function onFortuneFeedbackClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const rateBtn = t.closest('[data-fb-rate]');
    if (rateBtn) {
        const v = Number(rateBtn.dataset.fbRate);
        if (!Number.isInteger(v) || v < 1 || v > 5) return;
        if (fbState.overall !== v) fbState.overall = v;
        syncFortuneFeedbackUI();
        saveFortuneFeedback();
        return;
    }
    const chip = t.closest('[data-fb-sec]');
    if (!chip || fbState.overall <= 0) return;
    const key = chip.dataset.fbSec;
    if (!FEEDBACK_SECTIONS.some(s => s.key === key)) return;
    if (fbState.matched.includes(key)) {
        fbState.matched = fbState.matched.filter(k => k !== key);
        fbState.unmatched = [...fbState.unmatched.filter(k => k !== key), key];
    } else if (fbState.unmatched.includes(key)) {
        fbState.unmatched = fbState.unmatched.filter(k => k !== key);
    } else {
        fbState.matched = [...fbState.matched, key];
    }
    syncFortuneFeedbackUI();
    saveFortuneFeedback();
}
(function initFortuneFeedback() {
    const wrap = document.getElementById('fortune-feedback');
    if (wrap) wrap.addEventListener('click', onFortuneFeedbackClick);
})();

/* ============================================================
 * Google 로그인 · 저장된 내 사주 / 기존 로그인 정보로 조회
 *  - 홈 입력창(이름·성별·생년월일·태어난 시간)은 로그인 여부와 상관없이 항상 그대로 열어 둔다.
 *  - Google 로그인 회원에게 저장된 내 사주(account.js 의 localStorage + Firestore match_private/{uid})가 있으면
 *    입력창 아래에 '기존 로그인 정보로 조회 · 이름 (YYYY-MM-DD HH:MM) [바로 조회]' 바를 보여 준다.
 *      · 입력창에 새 정보를 입력하고 진입 버튼을 누르면 새 정보로 검색한다(다른 사람 사주도 그대로 검색).
 *      · 입력창을 비워 둔 채 진입 버튼을 누르거나 '바로 조회'를 누르면 저장된 로그인 사주로 바로 조회한다.
 *  - 비회원은 기존처럼 직접 입력하면 내 사주 보기·오늘 운세 / 외모·이상형을 이용할 수 있고,
 *    나와 상대방 궁합 보기 결과만 Google 로그인을 요구한다(가입 유도).
 * ============================================================ */
let sajuAccountUser = null;
let savedSajuProfile = null;
let authSettled = false;
let authBusy = false;
const authWaiters = [];
let waitingAuthView = null;

/* 홈 시안 B: '시간 모름' 체크 여부 */
function isHomeTimeUnknown() {
    const el = document.getElementById('user-time-unknown');
    return !!(el && el.checked);
}

/* 입력창이 완전히 비어 있는지(연도·월·일 일부라도 건드렸으면 비어 있지 않은 것으로 본다) */
function isHomeFormBlank() {
    const val = (id) => {
        const el = document.getElementById(id);
        return el ? String(el.value || '').trim() : '';
    };
    return !val('user-name') && !val('user-dob') && !val('user-dob-y') && !val('user-dob-m') && !val('user-dob-d') && !val('user-time') && !isHomeTimeUnknown();
}

function fillFormFromSavedProfile() {
    if (!savedSajuProfile) return false;
    fillFormFromSession(savedSajuProfile);
    return !!readFormInput();
}

/* 입력창에 새 정보가 있으면 그대로 두고, 비어 있을 때만 저장된 로그인 정보(또는 같은 탭 마지막 입력)로 채운다 */
function ensureHomeEntryInput() {
    if (readFormInput()) return true;
    if (!isHomeFormBlank()) return false;
    if (fillFormFromSavedProfile()) return true;
    const sess = readSajuSession();
    if (sess) { fillFormFromSession(sess); return true; }
    return false;
}

/* 홈 진입 버튼 공통 처리 — 로그인 상태 확인이 끝나기 전 빈칸으로 눌렀다면 확인 후 이어서 조회한다 */
function runHomeEntry(onReady, onMissing) {
    const go = () => {
        hideFormHint();
        if (ensureHomeEntryInput()) return onReady();
        if (typeof onMissing === 'function') return onMissing();
        return false;
    };
    if (!authSettled && !readFormInput() && isHomeFormBlank()) {
        // 확인하는 동안에도 무반응으로 보이지 않게 안내하고, 확인이 끝나면 바로 이어서 연다
        showFormHint('Google 로그인 정보를 확인하고 있어요… 잠시만요.', 'notice');
        return new Promise((resolve) => {
            authWaiters.push(() => { try { resolve(go()); } catch (_) { resolve(false); } });
        });
    }
    return go();
}

function setGoogleLoginMessage(msg, isError) {
    const el = document.getElementById('google-login-status');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('hidden', !msg);
    el.classList.toggle('is-error', !!isError);
}

/* 홈 우상단 로그인 아이콘 → 로그인 모달(Google·카카오·이메일 / 로그인 상태면 내 계정·로그아웃)의 상태 반영 */
function loginProviderLabel(u) {
    try {
        const uid = String((u && u.uid) || '');
        if (uid.indexOf('kakao:') === 0) return '카카오 계정';
        const ids = ((u && u.providerData) || []).map(p => p && p.providerId).filter(Boolean);
        if (ids.indexOf('google.com') >= 0) return 'Google 계정';
        if (ids.indexOf('password') >= 0) return '이메일 계정';
        return '계정';
    } catch (_) { return '계정'; }
}
function syncHomeLoginModal() {
    const sheet = document.getElementById('hb-login-sheet');
    if (!sheet) return;
    const u = sajuAccountUser;
    const dot = document.getElementById('hb-login-dot');
    if (dot) dot.hidden = !u;
    const guest = document.getElementById('hb-login-guest');
    const member = document.getElementById('hb-login-member');
    if (guest) guest.classList.toggle('hidden', !!u);
    if (member) member.classList.toggle('hidden', !u);
    if (u) {
        const name = u.displayName || (savedSajuProfile && savedSajuProfile.name) || '회원';
        const nm = document.getElementById('hb-login-name');
        const sub = document.getElementById('hb-login-sub');
        if (nm) nm.textContent = name + '님';
        if (sub) sub.textContent = (u.email ? u.email + ' · ' : '') + loginProviderLabel(u) + '으로 로그인됨';
    }
    const openBtn = document.getElementById('hb-login-open');
    if (openBtn) openBtn.setAttribute('aria-label', u ? '내 계정' : '로그인');
}

function applySavedProfileUI() {
    const bar = document.getElementById('saved-saju-bar');
    const glbBtn = document.getElementById('google-login-btn');
    const box = document.getElementById('google-login-box');
    const hasSaved = !!(sajuAccountUser && savedSajuProfile && savedSajuProfile.dob && savedSajuProfile.time);

    if (bar) {
        bar.classList.toggle('hidden', !hasSaved);
        if (hasSaved) {
            const n = document.getElementById('saved-saju-name');
            const m = document.getElementById('saved-saju-meta');
            if (n) n.textContent = savedSajuProfile.name || '회원';
            if (m) m.textContent = `(${savedSajuProfile.dob} ${savedSajuProfile.time})`;
        }
    }
    if (glbBtn) glbBtn.classList.toggle('hidden', !!sajuAccountUser);
    if (box) box.classList.toggle('hidden', !!sajuAccountUser && hasSaved);
    const fcta = document.getElementById('fortune-save-cta');
    if (fcta) fcta.hidden = !!sajuAccountUser;
    const glLogout = document.getElementById('google-logout-btn');
    if (glLogout) glLogout.classList.toggle('hidden', !sajuAccountUser);
    const status = document.getElementById('google-login-status');
    if (status) {
        if (!sajuAccountUser) {
            status.classList.add('hidden');
            status.textContent = '';
        } else {
            const who = (sajuAccountUser.displayName || (savedSajuProfile && savedSajuProfile.name) || '회원');
            status.classList.remove('is-error');
            status.textContent = hasSaved
                ? `${who}님 Google 로그인됨 · 기존 로그인 정보로 바로 조회할 수 있어요.`
                : `${who}님 Google 계정으로 로그인됐어요. 내 사주를 저장하려고 아래 ‘이 정보를 내 사주로 저장’을 눌러 주세요.`;
            status.classList.remove('hidden');
        }
    }
    syncSavedBarMode();
    try { syncHomeLoginModal(); } catch (_) { /* ignore */ }
}

/* ---------- 🧭 내 사주(계정 기본 사주) ↔ 지금 보고 있는 사주 분리 ----------
 *  - 검색을 실행해도 계정에 저장된 `내 사주`는 절대 자동으로 덮어쓰지 않는다.
 *  - 다른 사람 사주를 보고 있으면 결과 화면 위에 `내 사주로 돌아가기 / 이 정보를 내 사주로 저장` 바를 보여 준다.
 *  - `이 정보를 내 사주로 저장`을 직접 눌렀을 때만 계정 기본 사주(로컬 + match_private)가 바뀐다. */
function sameSajuPerson(a, b) {
    if (!a || !b || !a.dob || !b.dob) return false;
    if (a.dob !== b.dob) return false;
    if ((a.time || '') !== (b.time || '')) return false;
    if (a.gender && b.gender && a.gender !== b.gender) return false;
    return true;
}
function hasSavedSajuProfile() {
    return !!(sajuAccountUser && savedSajuProfile && savedSajuProfile.dob && savedSajuProfile.time);
}
function sajuMetaText(p) {
    return p ? `${p.dob || ''} ${p.time || ''}`.trim() : '';
}
function clearHomeForm() {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('user-name', '');
    const m = document.getElementById('gender-m'); if (m) m.checked = true;
    set('user-dob-y', '');
    const mo = document.getElementById('user-dob-m'); if (mo) mo.value = '';
    const d = document.getElementById('user-dob-d'); if (d) d.value = '';
    set('user-dob', '');
    // 홈 시안 B: '시간 모름' 체크도 해제하고 시간 입력칸을 다시 연다
    const unk = document.getElementById('user-time-unknown');
    if (unk) {
        unk.checked = false;
        try { unk.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) { /* ignore */ }
    }
    const tEl = document.getElementById('user-time');
    if (tEl) { tEl.disabled = false; tEl.value = ''; }
}
/* 입력창의 '기존 로그인 정보로 조회' 바 — 지금 입력한 사주가 내 사주와 다르면 '내 사주로 돌아가기' 로 문구를 바꾼다 */
function syncSavedBarMode() {
    const btn = document.getElementById('saved-saju-use-btn');
    if (!btn) return;
    const label = document.getElementById('saved-saju-label');
    const cur = readFormInput();
    const other = !!(hasSavedSajuProfile() && cur && !sameSajuPerson(cur, savedSajuProfile));
    btn.textContent = other ? '내 사주로 돌아가기' : '바로 조회';
    if (label) label.textContent = other ? '내 사주' : '기존 로그인 정보로 조회';
}
let mineSavedFlashUntil = 0;
let mineSavedFlashTimer = null;
function updateMineSwitchBar() {
    const bars = document.querySelectorAll('[data-mine-switch]');
    if (!bars.length) return;
    const view = sajuCurrentView;
    const onResult = (view === 'fortune' || view === 'appearance' || view === 'tendency');
    const cur = onResult ? readFormInput() : null;
    const saved = hasSavedSajuProfile() ? savedSajuProfile : null;
    let mode = 'hide';
    if (onResult && cur && saved && sameSajuPerson(cur, saved) && mineSavedFlashUntil && Date.now() < mineSavedFlashUntil) mode = 'flash';
    else if (sajuAccountUser && cur) {
        if (saved) { if (!sameSajuPerson(cur, saved)) mode = 'other'; }
        else mode = 'unsaved';
    }
    bars.forEach((bar) => {
        bar.classList.toggle('hidden', mode === 'hide');
        if (mode === 'hide') return;
        const kicker = bar.querySelector('[data-mine-kicker]');
        const meta = bar.querySelector('[data-mine-meta]');
        const backBtn = bar.querySelector('[data-mine-back]');
        const saveBtn = bar.querySelector('[data-mine-save]');
        const curName = escHook((cur && cur.name) || '이 사주');
        if (mode === 'flash') {
            if (kicker) kicker.textContent = '✓ 내 사주로 저장했어요';
            if (meta) meta.innerHTML = `<b>${curName}</b> (${escHook(sajuMetaText(cur))}) — 다음부터 내 사주로 바로 열려요`;
            if (backBtn) backBtn.hidden = true;
            if (saveBtn) saveBtn.hidden = true;
        } else if (mode === 'other') {
            if (kicker) kicker.textContent = '지금 보고 있는 사주는 저장된 내 사주와 달라요';
            if (meta) meta.innerHTML = `지금 <b>${curName}</b> (${escHook(sajuMetaText(cur))}) · 내 사주 <b>${escHook(saved.name || '회원')}</b> (${escHook(sajuMetaText(saved))})`;
            if (backBtn) backBtn.hidden = false;
            if (saveBtn) saveBtn.hidden = false;
        } else {
            if (kicker) kicker.textContent = '이 사주를 내 사주로 저장해 둘까요?';
            if (meta) meta.innerHTML = `<b>${curName}</b> (${escHook(sajuMetaText(cur))}) — 저장하면 다음부터 버튼 한 번으로 열려요`;
            if (backBtn) backBtn.hidden = true;
            if (saveBtn) saveBtn.hidden = false;
        }
    });
}
/* `내 사주로 돌아가기` — 입력창을 저장된 내 사주로 채우고 지금 보던 결과를 내 사주로 다시 그린다 */
function backToMySaju() {
    if (!hasSavedSajuProfile()) return;
    if (!fillFormFromSavedProfile()) return;
    mineSavedFlashUntil = 0;
    syncSavedBarMode();
    const view = sajuCurrentView;
    if (view === 'appearance' || view === 'tendency') { launchViewAnalysis(view, { push: false, save: false }); return; }
    launchViewAnalysis('fortune', { push: false, save: false });
}
/* `이 정보를 내 사주로 저장` — 사용자가 직접 눌렀을 때만 계정 기본 사주를 바꾼다 */
async function saveCurrentInputAsMine() {
    if (!sajuAccountUser) return;
    const me = readFormInput();
    if (!me) return;
    const saved = hasSavedSajuProfile() ? savedSajuProfile : null;
    if (saved && !sameSajuPerson(me, saved)) {
        let ok = false;
        try {
            ok = window.confirm(`지금 보고 있는 ${me.name || '이'} 사주(${me.dob} ${me.time})를 내 사주로 저장할까요?\n저장된 내 사주(${saved.name || '회원'} · ${saved.dob} ${saved.time})는 바뀌어요.`);
        } catch (_) { ok = false; }
        if (!ok) return;
    }
    const next = { name: me.name, gender: me.gender, dob: me.dob, time: me.time };
    const okSave = await saveSavedProfile(sajuAccountUser, next);
    if (!okSave) return;
    savedSajuProfile = next;
    applySavedProfileUI();
    mineSavedFlashUntil = Date.now() + 3600;
    updateMineSwitchBar();
    clearTimeout(mineSavedFlashTimer);
    mineSavedFlashTimer = setTimeout(() => { updateMineSwitchBar(); }, 3800);
}

let accountInitApplied = false;
function settleAuthWaiters() {
    if (authSettled) return;
    authSettled = true;
    const ws = authWaiters.splice(0);
    ws.forEach(fn => { try { fn(); } catch (_) { /* ignore */ } });
}
async function onSajuAccountChanged(u) {
    const wasLoggedIn = !!sajuAccountUser;
    accountInitApplied = true;
    sajuAccountUser = u || null;
    if (!u) {
        savedSajuProfile = null;
        if (wasLoggedIn) {
            // 로그아웃: 이 기기에 남은 내 사주·임시 조회 키와 입력창을 비워 다른 사람 정보가 화면에 남지 않게 한다
            try { sessionStorage.removeItem(SAJU_SESSION_KEY); } catch (_) { /* ignore */ }
            clearHomeForm();
            syncSavedBarMode();
            if (sajuCurrentView !== 'home') {
                sajuNavToken += 1;
                sajuPendingView = null;
                sajuCurrentView = 'home';
                sajuIdx = 0;
                try { history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home')); } catch (_) { /* ignore */ }
                showOnlySajuScreen('input-section');
                updateQuickNavActive('home');
            }
        }
    } else {
        let prof = null;
        try {
            const loadP = Promise.resolve(loadSavedProfile(u)).catch(() => null);
            // Firestore 가 느려도 홈 버튼이 몇 초 넘게 멈춰 있지 않도록 4.5초에서 먼저 기다림을 푼다
            const raced = await Promise.race([
                loadP,
                new Promise((resolve) => setTimeout(() => resolve(undefined), 4500))
            ]);
            if (raced === undefined) {
                loadP.then((p) => {
                    if (!p || savedSajuProfile) return;
                    if (!getCurrentUser() || getCurrentUser().uid !== u.uid) return;
                    savedSajuProfile = p;
                    applySavedProfileUI();
                    updateMineSwitchBar();
                    refreshPairFormIfOpen();
                });
                prof = null;
            } else {
                prof = raced;
            }
            if (!getCurrentUser() || getCurrentUser().uid !== u.uid) return;
            savedSajuProfile = prof || savedSajuProfile || null;
        } catch (_) { prof = null; }
    }
    // 로그인 회원이라도 홈 입력창은 비워 둔 채 유지한다 — 새 정보를 바로 입력해 검색할 수 있도록.
    // (저장된 사주는 '기존 로그인 정보로 조회' 바와 빈칸 조회에서만 사용한다.)
    applySavedProfileUI();
    updateMineSwitchBar();
    if (u) { try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (_) { /* ignore */ } }
    /* 비밀 해석 로그인 게이트 — 로그인/로그아웃에 맞춰 모든 해석 블록을 다시 그린다
     * (직전에 누른 비밀 해석 아코디언이 있으면 로그인 직후 자동으로 펼쳐지고, 로그아웃하면 다시 잠긴다) */
    try { refreshNobleBlocks(); } catch (_) { /* ignore */ }
    refreshPairFormIfOpen();
    paintFortuneFeedback();
    settleAuthWaiters();
    if (waitingAuthView) handleSajuRouteEvent();
}

function onAuthReady(cb) {
    if (authSettled) cb(); else authWaiters.push(cb);
}

/* ============================================================
 * 화면 이동 · 브라우저 뒤로가기(모바일 리턴) 대응
 *  - 홈(/) · 외모·이상형 결과(/#appearance) · 오늘의 운세 결과(/#fortune) · 나와 상대방 궁합(/#pair)
 *  - 결과 화면을 열 때 history.pushState로 기록해 두어, 리턴을 누르면
 *    직전 화면(결과 → 결과 → 입력)으로 차례로 되돌아간다.
 *  - 검색 결과에서 바로 들어온 경우처럼 사이트 안 이전 화면이 없으면
 *    홈 입력 화면(/)으로 자연스럽게 돌아간다.
 *  - 같은 탭에서 이어 보기 위해 마지막 입력값은 sessionStorage에만 둔다.
 * ============================================================ */
const SAJU_SESSION_KEY = 'sajuMatchLastInput';
let sajuIdx = 0;
let sajuNavToken = 0;
let sajuPendingView = null;
let sajuCurrentView = 'home';
const sajuViewRendered = { appearance: false, fortune: false, tendency: false };
const sajuViewRenderedSig = { appearance: '', fortune: '', tendency: '' };
let sajuHintTimer = null;
let tendencySharedView = null;

function viewUrl(view) {
    if (view === 'home') {
        let clean = location.pathname;
        try {
            const u = new URL(location.href);
            u.searchParams.delete('card');
            clean = u.pathname + u.search;
        } catch (_) { /* ignore */ }
        return clean;
    }
    return '#' + view;
}
function viewFromHash() {
    const h = (location.hash || '').replace(/^#/, '').toLowerCase();
    if (h === 'appearance' || h === 'fortune' || h === 'pair' || h === 'tendency') return h;
    return 'home';
}
function currentFormSig() {
    const v = readFormInput();
    return v ? `${v.name}|${v.gender}|${v.dob}|${v.time}${v.timeUnknown ? '|unk' : ''}` : '';
}
/* 이전에 그려 둔 화면이 지금 입력값 그대로의 결과인지 — 입력값이 바뀌었으면 다시 계산한다 */
function isViewRendered(view) {
    if (view !== 'appearance' && view !== 'fortune' && view !== 'tendency') return false;
    if (!sajuViewRendered[view]) return false;
    const sig = currentFormSig();
    return !!sig && sig === sajuViewRenderedSig[view];
}
function markViewRendered(view) {
    sajuViewRendered[view] = true;
    sajuViewRenderedSig[view] = currentFormSig();
}
function screenIdForView(view) {
    if (view === 'appearance') return 'result-section';
    if (view === 'tendency') return 'tendency-section';
    return 'consulting-result-section';
}
function hintForView(view) {
    if (view === 'fortune') return '이름·생년월일·태어난 시간을 입력하면 오늘의 운세가 바로 열려요.';
    if (view === 'tendency') return '이름·생년월일·태어난 시간을 입력하면 낮사밤사 반전 분석이 바로 열려요.';
    return '이름·생년월일·태어난 시간을 입력하면 외모·이상형 결과가 바로 열려요.';
}
/* 홈 입력창에서 비어 있거나 형식이 틀린 칸 찾기 */
function formNeedInfo() {
    const nameEl = document.getElementById('user-name');
    const name = nameEl ? nameEl.value.trim() : '';
    const dob = document.getElementById('user-dob') ? document.getElementById('user-dob').value : '';
    const timeRaw = document.getElementById('user-time') ? document.getElementById('user-time').value.trim() : '';
    const digits = timeRaw.replace(/[^0-9]/g, '');
    const timeUnknown = isHomeTimeUnknown();
    const missing = [];
    if (!name) missing.push('name');
    if (!dob) missing.push('dob');
    if (!timeUnknown && digits.length < 4) missing.push('time');
    let invalid = '';
    if (dob && !isValidDobStr(dob)) invalid = 'dob';
    else if (!timeUnknown && digits.length >= 4 && (Number(digits.substring(0, 2)) > 23 || Number(digits.substring(2, 4)) > 59)) invalid = 'time';
    return { missing, invalid, part: invalid || missing[0] || '' };
}
/* 진입 버튼을 눌렀는데 입력이 덜 됐을 때: 무엇을 넣어야 하는지 안내 문구 */
function entryHintFor(view) {
    const need = formNeedInfo();
    if (need.invalid === 'dob') return '생년월일을 정확히 입력해주세요.';
    if (need.invalid === 'time') return '태어난 시간을 24시간 형식(HHMM)으로 정확히 입력해주세요.';
    if (need.missing.length) {
        const labels = { name: '이름', dob: '생년월일', time: '태어난 시간' };
        const needText = need.missing.map(k => labels[k]).join('·');
        const target = view === 'fortune' ? '오늘의 운세' : view === 'tendency' ? '낮사밤사 반전 분석' : '사주 외모·이상형 결과';
        const last = target.charCodeAt(target.length - 1);
        const particle = (last >= 0xAC00 && last <= 0xD7A3 && (last - 0xAC00) % 28 !== 0) ? '이' : '가';
        return `${needText}을 입력하면 ${target}${particle} 바로 열려요.`;
    }
    return hintForView(view);
}
function startViewAnalysis(view, opts) {
    if (view === 'appearance') return startAppearanceAnalysis(opts);
    if (view === 'tendency') return startTendencyAnalysis(opts);
    return startConsultingAnalysis(opts);
}
/* 분석을 시작하다가 오류가 나도 화면이 멈춘 것처럼 보이지 않게 안내한다 */
function launchViewAnalysis(view, opts) {
    const fail = (err) => {
        console.error('View analysis failed:', err);
        showFormHint('결과를 여는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.', 'notice');
        return false;
    };
    try {
        const r = startViewAnalysis(view, opts);
        if (r && typeof r.catch === 'function') return r.catch(fail);
        return r;
    } catch (err) {
        return fail(err);
    }
}
function readSajuSession() {
    try {
        const raw = sessionStorage.getItem(SAJU_SESSION_KEY);
        if (!raw) return null;
        const s = JSON.parse(raw);
        if (!s || !s.name || !isValidDobStr(s.dob) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time || '')) return null;
        if (s.gender !== 'male' && s.gender !== 'female') return null;
        return s;
    } catch (e) {
        return null;
    }
}
function saveSajuSession(sess) {
    try { sessionStorage.setItem(SAJU_SESSION_KEY, JSON.stringify(sess)); } catch (e) { /* ignore */ }
}
function fillFormFromSession(sess) {
    if (!sess) return;
    const nameEl = document.getElementById('user-name');
    if (nameEl) nameEl.value = sess.name || '';
    if (sess.gender === 'female') {
        const f = document.getElementById('gender-f');
        if (f) f.checked = true;
    } else if (sess.gender === 'male') {
        const m = document.getElementById('gender-m');
        if (m) m.checked = true;
    }
    const [yyyy, mm, dd] = String(sess.dob || '').split('-');
    const yEl = document.getElementById('user-dob-y');
    const mEl = document.getElementById('user-dob-m');
    const dEl = document.getElementById('user-dob-d');
    if (yEl && mEl && dEl) {
        yEl.value = yyyy || '';
        yEl.dispatchEvent(new Event('input', { bubbles: true }));
        mEl.value = String(Number(mm) || '');
        mEl.dispatchEvent(new Event('change', { bubbles: true }));
        dEl.value = String(Number(dd) || '');
        dEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const timeEl = document.getElementById('user-time');
    const unkEl = document.getElementById('user-time-unknown');
    if (unkEl) {
        unkEl.checked = !!sess.timeUnknown;
        unkEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (timeEl) timeEl.value = sess.timeUnknown ? '' : (sess.time || '');
}
/* 🔗 홈 → 내 사주·만세력(/manseryeok/) 이동 시 지금 입력(또는 저장된 사주)을 세션으로 넘긴다.
 *    manseryeok.js 가 시작할 때 sajuManseryeokLast 를 읽어 입력 없이 바로 결과를 연다. */
function handoffToManseryeok() {
    try {
        let inp = readFormInput();
        if (!inp) {
            const sess = readSajuSession();
            if (sess) {
                inp = { name: sess.name || '', gender: sess.gender === 'female' ? 'female' : 'male', dob: sess.dob, time: sess.time, timeUnknown: !!sess.timeUnknown };
            } else if (savedSajuProfile && savedSajuProfile.dob && savedSajuProfile.time) {
                inp = { name: savedSajuProfile.name || '', gender: savedSajuProfile.gender === 'female' ? 'female' : 'male', dob: savedSajuProfile.dob, time: savedSajuProfile.time, timeUnknown: false };
            }
        }
        if (!inp || !isValidDobStr(inp.dob)) return;
        const birthTime = inp.timeUnknown ? '12:00' : String(inp.time || '').slice(0, 5);
        if (!inp.timeUnknown && !/^([01]\d|2[0-3]):[0-5]\d$/.test(birthTime)) return;
        sessionStorage.setItem('sajuManseryeokLast', JSON.stringify({
            v: 1, ts: Date.now(),
            name: inp.name || '',
            gender: inp.gender === 'female' ? 'female' : 'male',
            birthDate: inp.dob,
            birthTime,
            timeUnknown: !!inp.timeUnknown,
            solarOn: false,
            birthplace: 'kr'
        }));
    } catch (_) { /* ignore */ }
}
function readFormInput() {
    const nameEl = document.getElementById('user-name');
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const dob = document.getElementById('user-dob').value;
    const time = document.getElementById('user-time').value.trim();
    const timeUnknown = isHomeTimeUnknown();
    const cleanTime = time.replace(/[^0-9]/g, '');
    if (!nameEl || !nameEl.value.trim() || !isValidDobStr(dob) || (!timeUnknown && cleanTime.length < 4)) return null;
    const hh = Number(cleanTime.substring(0, 2));
    const mi = Number(cleanTime.substring(2, 4));
    if (!timeUnknown && (hh > 23 || mi > 59)) return null;
    return {
        name: nameEl.value.trim(),
        gender: genderEl ? genderEl.value : 'male',
        dob,
        time: timeUnknown ? '12:00' : cleanTime.substring(0, 2) + ':' + cleanTime.substring(2, 4),
        timeUnknown: timeUnknown
    };
}
function ensureFormHasInput() {
    return ensureHomeEntryInput();
}
function showOnlySajuScreen(id) {
    document.querySelectorAll('.screen').forEach(el => {
        el.classList.remove('active');
        if (el.id !== id) el.classList.add('hidden');
    });
    const sec = document.getElementById(id);
    if (sec) {
        sec.classList.remove('hidden');
        sec.classList.add('active');
    }
    if (id === 'input-section' || id === 'result-section' || id === 'consulting-result-section' || id === 'pair-section' || id === 'pair-result-section' || id === 'tendency-section' || id === 'tendency-shared-section') {
        window.scrollTo(0, 0);
    }
    try { updateMineSwitchBar(); } catch (_) { /* ignore */ }
}
function updateQuickNavActive(view) {
    const key = (view === 'fortune' || view === 'appearance' || view === 'pair' || view === 'tendency') ? view : 'home';
    document.querySelectorAll('.qn-chip[data-qn]').forEach(a => {
        const on = a.dataset.qn === key;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    });
}
const FORM_FIELD_IDS = { name: ['user-name'], dob: ['user-dob-y', 'user-dob-m', 'user-dob-d'], time: ['user-time'] };
function clearNeedMarks() {
    document.querySelectorAll('#saju-form .is-need').forEach(el => el.classList.remove('is-need'));
}
function markNeedFields(part) {
    const ids = FORM_FIELD_IDS[part];
    if (!ids) return;
    ids.forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('is-need'); });
}
function hideFormHint() {
    clearTimeout(sajuHintTimer);
    const el = document.getElementById('saju-form-hint');
    if (el) el.classList.add('hidden');
}
function focusFormField(part) {
    let el = null;
    if (part === 'dob') {
        const y = document.getElementById('user-dob-y');
        const m = document.getElementById('user-dob-m');
        const d = document.getElementById('user-dob-d');
        el = (y && y.value.replace(/[^0-9]/g, '').length === 4) ? ((m && !m.value) ? m : d) : y;
    } else if (part === 'time') {
        el = document.getElementById('user-time');
    } else if (part === 'name') {
        el = document.getElementById('user-name');
    }
    if (!el) return;
    try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    setTimeout(() => { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 350);
}
function showFormHint(msg, part) {
    const el = document.getElementById('saju-form-hint');
    if (part === undefined) part = formNeedInfo().part || 'name';
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(sajuHintTimer);
    sajuHintTimer = setTimeout(() => el.classList.add('hidden'), 9000);
    clearNeedMarks();
    if (part === 'notice') {
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
        return;
    }
    markNeedFields(part);
    focusFormField(part);
}
/* 입력을 고치기 시작하면 노란 강조를 바로 지운다 */
['input', 'change'].forEach((evt) => {
    document.addEventListener(evt, (e) => {
        const t = e.target;
        if (t && t.classList && t.closest && t.closest('#saju-form-fields')) {
            t.classList.remove('is-need');
            try { syncSavedBarMode(); } catch (_) { /* ignore */ }
        }
    }, true);
});
function beginSajuView(view, push) {
    sajuNavToken += 1;
    sajuPendingView = view;
    sajuCurrentView = view;
    if (push) {
        sajuIdx = (typeof sajuIdx === 'number' ? sajuIdx : 0) + 1;
        history.pushState({ sajuIdx: sajuIdx, sajuView: view }, '', '#' + view);
    } else {
        history.replaceState({ sajuIdx: sajuIdx, sajuView: view }, '', '#' + view);
    }
    updateQuickNavActive(view);
    return sajuNavToken;
}
function goSajuHome() {
    sajuNavToken += 1;
    sajuPendingView = null;
    waitingAuthView = null;
    // 사이트 안에서 결과 화면으로 들어온 기록이 있으면 브라우저 뒤로가기로 입력 화면에 돌아간다.
    if (sajuIdx > 0 && history.state && history.state.sajuView && history.state.sajuView !== 'home') {
        history.back();
        return;
    }
    // 검색 결과에서 바로 들어온 경우처럼 사이트 안 이전 화면이 없으면 홈 입력 화면으로
    sajuIdx = 0;
    sajuCurrentView = 'home';
    history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home'));
    showOnlySajuScreen('input-section');
    updateQuickNavActive('home');
}
function openPairViewFromRoute(push) {
    waitingAuthView = null;
    if (push) {
        sajuNavToken += 1;
        sajuPendingView = null;
        sajuCurrentView = 'pair';
        sajuIdx = (typeof sajuIdx === 'number' ? sajuIdx : 0) + 1;
        history.pushState({ sajuIdx: sajuIdx, sajuView: 'pair' }, '', '#pair');
    } else {
        sajuIdx = 0;
        sajuPendingView = null;
        sajuCurrentView = 'pair';
        history.replaceState({ sajuIdx: 0, sajuView: 'pair' }, '', '#pair');
    }
    updateQuickNavActive('pair');
    openPairView();
}
/* 공통 메뉴의 '홈' 칩 — 결과가 여러 단계 쌓였더라도 항상 홈 입력 화면으로 바로 돌아간다.
   (결과 화면의 '←'는 이전 화면으로 되돌아가는 goSajuHome 을 그대로 쓴다) */
function showSajuHomeDirect() {
    sajuNavToken += 1;
    sajuPendingView = null;
    waitingAuthView = null;
    sajuIdx = 0;
    sajuCurrentView = 'home';
    try { history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home')); } catch (_) { /* ignore */ }
    showOnlySajuScreen('input-section');
    updateQuickNavActive('home');
}
function goSajuView(view) {
    if (view === 'home') { showSajuHomeDirect(); return; }
    if (view === 'pair') {
        if (sajuCurrentView === 'pair') {
            openPairView();
            if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        openPairViewFromRoute(true);
        return;
    }
    // 입력창에 새 값이 있으면 그 값으로, 비어 있으면 저장된 로그인 사주·같은 탭 마지막 입력으로 채워 진행
    const hasInput = ensureHomeEntryInput();
    if (hasInput && sajuCurrentView === view && isViewRendered(view)) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }
    if (hasInput && isViewRendered(view)) {
        waitingAuthView = null;
        beginSajuView(view, true);
        sajuPendingView = null;
        showOnlySajuScreen(screenIdForView(view));
        return;
    }
    if (!hasInput) {
        if (!authSettled && !readSajuSession()) {
            // Google 로그인 확인 중 — 확인되면 저장된 사주로 바로 결과를 연다 (무반응이 아니도록 안내도 함께)
            waitingAuthView = view;
            sajuCurrentView = view;
            history.replaceState({ sajuIdx: sajuIdx, sajuView: view }, '', '#' + view);
            updateQuickNavActive(view);
            showFormHint('Google 로그인 정보를 확인하고 있어요… 잠시만요.', 'notice');
            return;
        }
        // 아직 입력값이 없으면 홈 입력 화면에서 어느 칸이 필요한지 안내한다.
        waitingAuthView = null;
        const activeScreen = document.querySelector('.screen.active');
        if (sajuCurrentView !== 'home' || (activeScreen && activeScreen.id !== 'input-section')) {
            sajuNavToken += 1;
            sajuIdx = 0;
            sajuCurrentView = 'home';
            history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home'));
            showOnlySajuScreen('input-section');
            updateQuickNavActive('home');
        }
        showFormHint(entryHintFor(view));
        return;
    }
    waitingAuthView = null;
    launchViewAnalysis(view, { push: true, save: true });
}
function handleSajuRouteEvent() {
    const view = viewFromHash();
    const st = history.state;
    if (st && typeof st.sajuIdx === 'number') sajuIdx = st.sajuIdx;

    // 친구 카드(?card=) 화면을 보는 중에는 로그인 상태 변화가 화면을 홈으로 되돌리지 않게 한다
    if (tendencySharedView && view === 'home') {
        showTendencySharedView(tendencySharedView);
        return;
    }

    if (view === 'home') {
        waitingAuthView = null;
        if (sajuCurrentView === 'home' && !sajuPendingView) return;
        sajuNavToken += 1;
        sajuPendingView = null;
        sajuCurrentView = 'home';
        showOnlySajuScreen('input-section');
        updateQuickNavActive('home');
        return;
    }
    if (view === 'pair') {
        waitingAuthView = null;
        const pairSec = document.getElementById('pair-section');
        if (sajuCurrentView === 'pair' && pairSec && pairSec.classList.contains('active')) return;
        sajuNavToken += 1;
        sajuPendingView = null;
        sajuCurrentView = 'pair';
        history.replaceState({ sajuIdx: sajuIdx, sajuView: 'pair' }, '', '#pair');
        updateQuickNavActive('pair');
        openPairView();
        return;
    }
    if (sajuPendingView === view) return; // 이미 같은 결과를 준비 중
    const hasInput = ensureHomeEntryInput();
    if (!hasInput && !authSettled) {
        // Google 로그인·저장된 사주를 확인하는 동안은 홈 입력 화면을 유지하고, 확인 후 다시 이 함수로 들어온다
        waitingAuthView = view;
        return;
    }
    if (hasInput && isViewRendered(view)) {
        waitingAuthView = null;
        sajuCurrentView = view;
        sajuPendingView = null;
        updateQuickNavActive(view);
        showOnlySajuScreen(screenIdForView(view));
        return;
    }
    if (hasInput) {
        waitingAuthView = null;
        sajuCurrentView = view;
        history.replaceState({ sajuIdx: sajuIdx, sajuView: view }, '', '#' + view);
        updateQuickNavActive(view);
        launchViewAnalysis(view, { push: false, save: false });
        return;
    }
    // 직접 #hash로 들어왔는데 보여 줄 결과가 없으면 홈 입력 화면으로 안내
    waitingAuthView = null;
    sajuNavToken += 1;
    sajuIdx = 0;
    sajuCurrentView = 'home';
    history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home'));
    showOnlySajuScreen('input-section');
    updateQuickNavActive('home');
    showFormHint(entryHintFor(view));
}

/* 🌗 낮사밤사 — 독립 화면(#tendency) : 입력값으로 바로 반전형 카드를 계산·렌더 */
async function startTendencyAnalysis(opts = {}) {
    const name = (document.getElementById('user-name').value || '').trim();
    const dob = document.getElementById('user-dob').value;
    const time = (document.getElementById('user-time').value || '').trim();
    const cleanTime = time.replace(/[^0-9]/g, '');
    if (isHomeTimeUnknown()) {
        showFormHint('낮사밤사 반전 분석은 태어난 시간이 필요해요. 태어난 시간을 입력하거나 ‘시간 모름’을 해제해 주세요.', 'time');
        return false;
    }
    if (!name || !isValidDobStr(dob) || cleanTime.length < 4) {
        showFormHint(entryHintFor('tendency'));
        return false;
    }
    const hh = Number(cleanTime.substring(0, 2)), mi = Number(cleanTime.substring(2, 4));
    if (hh > 23 || mi > 59) {
        showFormHint('태어난 시간을 24시간 형식(HHMM)으로 정확히 입력해주세요.', 'time');
        return false;
    }
    if (typeof Solar === 'undefined') {
        showFormHint('계산 모듈을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'notice');
        return false;
    }
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const gender = genderEl ? genderEl.value : 'male';
    saveSajuSession({ name, gender, dob, time: cleanTime.substring(0, 2) + ':' + cleanTime.substring(2, 4) });

    const [year, month, day] = dob.split('-').map(Number);
    let solar = Solar.fromYmdHms(year, month, day, hh, mi, 0);
    let bz = solar.getLunar().getEightChar();
    const palja = {
        yS: bz.getYearGan(), yB: bz.getYearZhi(), mS: bz.getMonthGan(), mB: bz.getMonthZhi(),
        dS: bz.getDayGan(), dB: bz.getDayZhi(), hS: bz.getTimeGan(), hB: bz.getTimeZhi()
    };
    const t = evaluateTendency(palja);
    const host = document.getElementById('tendency-card-standalone');
    if (!t || !host) { showFormHint('낮사밤사 계산에 실패했어요. 잠시 후 다시 시도해 주세요.', 'notice'); return false; }

    // 검색 히스토리 저장(공통 로거) — 낮사밤사 반전 분석 조회
    if (opts.save !== false) {
        logSajuSearch({
            name: name, dob: dob,
            time: cleanTime.substring(0, 2).padStart(2, '0') + ':' + cleanTime.substring(2, 4),
            gender: gender, source: "charm", lang: currentSajuLang(),
            ...sajuLogMeta(palja)
        });
    }

    beginSajuView('tendency', opts.push !== false);
    setTendencyCard(host, t, { key: 'standalone', name, variant: 'full' });
    renderTendencyNobleSection(name, palja); // 🌙 카드 아래 비밀 해석 아코디언 — 안내 문구의 '비밀 해석' 링크가 여기로 이어짐
    markViewRendered('tendency');
    sajuPendingView = null;
    showOnlySajuScreen('tendency-section');
    prepareShareImage('tend-standalone', { element: document.getElementById('tend-card-standalone'), filename: 'saju-match-namsa.png', backgroundColor: '#fffdf9', delay: 1100 });
    return true;
}

/* 🌗 낮사밤사 — 친구가 보낸 카드(?card=코드) 랜딩 화면. 받은 사람은 내 카드를 보고 ‘나도 해 보기’로 이어진다 */
function showTendencySharedView(t) {
    if (!t) return;
    tendencySharedView = t;
    document.querySelectorAll('.screen').forEach(el => {
        el.classList.remove('active');
        if (el.id !== 'tendency-shared-section') el.classList.add('hidden');
    });
    const sec = document.getElementById('tendency-shared-section');
    const body = document.getElementById('tendency-shared-body');
    if (!sec || !body) return;
    sec.classList.remove('hidden');
    sec.classList.add('active');
    body.innerHTML = `<div class="tend-shared-banner">🌗 친구가 보낸 낮사밤사 반전 카드 — “${escHook(t.type.headline)}”</div>` +
        tendencyCardHtml(t, { key: 'shared', variant: 'friend', url: location.href });
    window.scrollTo(0, 0);
}

/* ‘나도 내 낮사밤사 보기’ CTA — 친구 카드 화면을 닫고 홈 입력폼으로 */
document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('[data-tend-self]') : null;
    if (!a) return;
    e.preventDefault();
    tendencySharedView = null;
    try { history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', '/'); } catch (_) { location.href = '/'; }
    sajuCurrentView = 'home';
    showOnlySajuScreen('input-section');
    updateQuickNavActive('home');
    showFormHint('이름·생년월일·태어난 시간을 넣으면 너의 낮사밤사 반전형이 바로 나와요.');
});
function initSajuRouting() {
    window.addEventListener('popstate', handleSajuRouteEvent);
    window.addEventListener('hashchange', handleSajuRouteEvent);

    // 공통 메뉴 칩·결과 하단 바로가기 카드 중 홈 화면 안에서 이동하는 링크
    document.addEventListener('click', (e) => {
        const link = e.target.closest ? e.target.closest('a[data-saju-nav]') : null;
        if (!link) return;
        e.preventDefault();
        tendencySharedView = null;
        goSajuView(link.dataset.sajuNav);
    });

    // /manseryeok/ 로 떠나는 링크(타일·카드·퀵메뉴·푸터) — 지금 입력(또는 저장된 사주)을 세션으로 넘겨 만세력이 바로 열리게 한다
    document.addEventListener('click', (e) => {
        const link = e.target && e.target.closest ? e.target.closest('a[href="/manseryeok/"]') : null;
        if (!link) return;
        handoffToManseryeok();
    });

    // 🌗 낮사밤사 카드의 '아래 비밀 해석' 링크·'비밀 해석 바로 보기' 버튼 — 같은 화면 카드 아래 비밀 해석 아코디언을 펼치고 그 자리로 이동
    document.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-tend-secret]') : null;
        if (!btn) return;
        e.preventDefault();
        const screen = btn.closest('.screen');
        const screenId = screen ? screen.id : '';
        let block = null;
        if (screenId === 'tendency-section') block = document.getElementById('tendency-noble-section');
        else if (screenId === 'result-section') block = document.getElementById('noble-section');
        if (!block && screen) block = screen.querySelector('[data-noble-block]');
        if (block && openNobleSection(block, 'secret')) return;
        // 아직 비밀 해석 블록이 없으면 내 사주·만세력의 내 사주 분석에서 펼쳐 볼 수 있다고 안내한다
        showFormHint('내 사주 분석(비밀 해석)은 내 사주·만세력 페이지에서 펼쳐 볼 수 있어요.', 'notice');
    });

    // 홈 진입 버튼: 나와 상대방 궁합 보기 / 낮사밤사 반전 분석
    const pairBtn = document.getElementById('btn-open-pair');
    if (pairBtn) pairBtn.addEventListener('click', () => goSajuView('pair'));
    const tendencyBtn = document.getElementById('btn-open-tendency');
    if (tendencyBtn) tendencyBtn.addEventListener('click', () => goSajuView('tendency'));
    // 홈 시안 B: '더 많은 메뉴'의 외모·이상형 찾기 — 폼 제출과 분리된 버튼
    const appearanceBtn = document.getElementById('btn-submit-appearance');
    if (appearanceBtn) appearanceBtn.addEventListener('click', () => {
        runHomeEntry(
            () => startAppearanceAnalysis({ push: true, save: true }),
            () => showFormHint(entryHintFor('appearance'))
        );
    });
    const tendencyBack = document.getElementById('tendency-back-btn');
    if (tendencyBack) tendencyBack.addEventListener('click', () => goSajuHome());

    // '기존 로그인 정보로 조회' — 입력창 내용과 상관없이 저장된 내 로그인 사주로 바로 조회(내 사주 보기·오늘 운세)
    const savedUseBtn = document.getElementById('saved-saju-use-btn');
    if (savedUseBtn) savedUseBtn.addEventListener('click', async () => {
        if (!fillFormFromSavedProfile()) {
            showFormHint('저장된 정보를 불러오지 못했어요. 이름·생년월일·태어난 시간을 직접 입력해 주세요.');
            return;
        }
        syncSavedBarMode();
        await startConsultingAnalysis({ push: true });
    });

    // 결과 화면 위 전환 바: 내 사주로 돌아가기 / 이 정보를 내 사주로 저장
    document.addEventListener('click', (e) => {
        const back = e.target && e.target.closest ? e.target.closest('[data-mine-back]') : null;
        if (back) { e.preventDefault(); backToMySaju(); return; }
        const keep = e.target && e.target.closest ? e.target.closest('[data-mine-save]') : null;
        if (keep) { e.preventDefault(); saveCurrentInputAsMine().catch(() => {}); }
    });

    // 홈 Google 로그인 버튼
    const glbBtn = document.getElementById('google-login-btn');
    if (glbBtn) glbBtn.addEventListener('click', async () => {
        if (authBusy) return;
        authBusy = true;
        const lbl = glbBtn.querySelector('span');
        glbBtn.disabled = true;
        if (lbl) lbl.textContent = '구글 로그인 창을 여는 중…';
        setGoogleLoginMessage('', false);
        try {
            const u = await googleSignInWithCta('home_login_box');
            if (!u) return; // 같은 탭 redirect 로 이동 중
            setGoogleLoginMessage('Google 로그인 완료', false);
            // 매칭 프로필이 아직 없으면 닉네임·사주 등록 화면으로 이어 간다(이미 있으면 홈에 그대로 머문다)
            try { await routeAfterLogin(u, { from: 'google_login' }); } catch (_) { /* ignore */ }
        } catch (err) {
            setGoogleLoginMessage(googleAuthErrorMessage(err), true);
        } finally {
            authBusy = false;
            if (document.body.contains(glbBtn)) glbBtn.disabled = false;
            if (lbl && document.body.contains(lbl)) lbl.textContent = 'Google로 무료 로그인';
        }
    });

    // 설정 시트(계정) — 카카오 로그인 버튼
    const klbBtn = document.getElementById('kakao-login-btn');
    if (klbBtn) klbBtn.addEventListener('click', async () => {
        if (authBusy) return;
        authBusy = true;
        const lbl = klbBtn.querySelector('span');
        klbBtn.disabled = true;
        if (lbl) lbl.textContent = '카카오 로그인 창을 여는 중…';
        setGoogleLoginMessage('', false);
        try {
            const u = await kakaoSignInWithCta('home_login_box_kakao');
            if (!u) return; // 카카오 로그인 화면으로 이동 중
            setGoogleLoginMessage('카카오 로그인 완료', false);
            try { await routeAfterLogin(u, { from: 'google_login' }); } catch (_) { /* ignore */ }
        } catch (err) {
            setGoogleLoginMessage(kakaoAuthErrorMessage(err), true);
        } finally {
            authBusy = false;
            if (document.body.contains(klbBtn)) klbBtn.disabled = false;
            if (lbl && document.body.contains(lbl)) lbl.textContent = '카카오로 로그인';
        }
    });

    // 홈 우상단 로그인 아이콘 → 로그인 모달 (Google·카카오·이메일 / 로그인 상태면 내 계정·로그아웃)
    (function initHomeLoginModal() {
        const sheet = document.getElementById('hb-login-sheet');
        const openBtn = document.getElementById('hb-login-open');
        if (!sheet || !openBtn) return;
        const panel = sheet.querySelector('.hb-sheet-panel');
        let lastFocus = null;
        function setLoginStatus(msg, isError) {
            const el = document.getElementById('hb-login-status');
            if (!el) return;
            el.textContent = msg || '';
            el.classList.toggle('hidden', !msg);
            el.classList.toggle('is-error', !!isError);
        }
        function openModal() {
            lastFocus = document.activeElement;
            syncHomeLoginModal();
            setLoginStatus('', false);
            sheet.classList.add('is-open');
            sheet.setAttribute('aria-hidden', 'false');
            document.body.classList.add('hb-sheet-open');
            if (panel) { try { panel.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
        }
        function closeModal() {
            if (!sheet.classList.contains('is-open')) return;
            sheet.classList.remove('is-open');
            sheet.setAttribute('aria-hidden', 'true');
            document.body.classList.remove('hb-sheet-open');
            if (lastFocus && typeof lastFocus.focus === 'function') { try { lastFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
            lastFocus = null;
        }
        openBtn.addEventListener('click', openModal);
        const closeBtn = document.getElementById('hb-login-close');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        const scrim = sheet.querySelector('[data-hb-login-close]');
        if (scrim) scrim.addEventListener('click', closeModal);
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Esc') closeModal(); });

        const gBtn = document.getElementById('hb-login-google');
        const kBtn = document.getElementById('hb-login-kakao');
        const eBtn = document.getElementById('hb-login-email');
        async function loginFromModal(kind) {
            if (authBusy) return;
            if (kind === 'email') {
                openEmailLinkDialog({ location: 'home_login_modal_email', page: location.pathname });
                return;
            }
            authBusy = true;
            setLoginStatus('', false);
            const btns = [gBtn, kBtn, eBtn].filter(Boolean);
            btns.forEach(b => { b.disabled = true; });
            try {
                if (kind === 'kakao') {
                    const u = await kakaoSignInWithCta('home_login_modal_kakao');
                    if (!u) return; // 카카오 로그인 화면으로 이동 중
                    setLoginStatus('카카오 로그인 완료', false);
                    syncHomeLoginModal();
                    try { await routeAfterLogin(u, { from: 'google_login' }); } catch (_) { /* ignore */ }
                } else {
                    const u = await googleSignInWithCta('home_login_modal_google');
                    if (!u) return; // 같은 탭 redirect 로 이동 중
                    setLoginStatus('Google 로그인 완료', false);
                    syncHomeLoginModal();
                    try { await routeAfterLogin(u, { from: 'google_login' }); } catch (_) { /* ignore */ }
                }
            } catch (err) {
                setLoginStatus(kind === 'kakao' ? kakaoAuthErrorMessage(err) : googleAuthErrorMessage(err), true);
            } finally {
                authBusy = false;
                btns.forEach(b => { if (document.body.contains(b)) b.disabled = false; });
            }
        }
        if (gBtn) gBtn.addEventListener('click', () => loginFromModal('google'));
        if (kBtn) kBtn.addEventListener('click', () => loginFromModal('kakao'));
        if (eBtn) eBtn.addEventListener('click', () => { closeModal(); loginFromModal('email'); });

        const setBtn = document.getElementById('hb-login-settings');
        if (setBtn) setBtn.addEventListener('click', () => {
            closeModal();
            const st = document.getElementById('hb-tab-settings');
            if (st) st.click();
        });
        const outBtn = document.getElementById('hb-login-logout');
        if (outBtn) outBtn.addEventListener('click', () => {
            setLoginStatus('', false);
            try { signOutGoogle().catch(() => {}); } catch (_) { /* ignore */ }
        });
    })();

    // 결과 직후 자동 저장 CTA (비로그인만 표시) · 로그아웃
    const fortuneCtaBtn = document.getElementById('fortune-save-cta-btn');
    if (fortuneCtaBtn) fortuneCtaBtn.addEventListener('click', async () => {
        if (authBusy) return;
        authBusy = true;
        const lbl = fortuneCtaBtn.textContent;
        fortuneCtaBtn.disabled = true;
        fortuneCtaBtn.textContent = '구글 로그인 창을 여는 중…';
        setGoogleLoginMessage('', false);
        try {
            const u = await googleSignInWithCta('home_fortune_save_cta');
            if (!u) return; // 같은 탭 redirect 로 이동 중
            if (!sajuAccountUser) sajuAccountUser = u;
            applySavedProfileUI();
            updateMineSwitchBar();
            setGoogleLoginMessage(savedSajuProfile
                ? 'Google 로그인 완료 — 저장된 내 사주가 있어요. 위의 사주가 내 사주와 다르면 ‘내 사주로 돌아가기’를 눌러 주세요.'
                : 'Google 로그인 완료 — 이 사주가 내 사주라면 위의 ‘이 정보를 내 사주로 저장’을 눌러 주세요.', false);
        } catch (err) {
            setGoogleLoginMessage(googleAuthErrorMessage(err), true);
        } finally {
            authBusy = false;
            if (document.body.contains(fortuneCtaBtn)) { fortuneCtaBtn.disabled = false; fortuneCtaBtn.textContent = lbl; }
        }
    });
    document.addEventListener('click', (e) => {
        const lo = e.target && e.target.closest ? e.target.closest('[data-google-logout]') : null;
        if (!lo) return;
        e.preventDefault();
        signOutGoogle().catch(() => {});
    });

    // 나와 상대방 궁합 보기 (#pair) — 로그인 게이트·결과 렌더링
    initPairCompat({
        showScreen: showOnlySajuScreen,
        goHome: goSajuHome,
        getSavedProfile: () => savedSajuProfile,
        onMyProfileSaved: (me) => {
            if (!sajuAccountUser) return;
            savedSajuProfile = { name: me.name, gender: me.gender, dob: me.dob, time: me.time };
            applySavedProfileUI();
        }
    });

    // Google 로그인 상태 — 첫 확인이 끝나야 #fortune/#appearance 진입을 판단한다
    // (onAuthStateChanged 콜백이 오지 않는 환경에서도 최대 6초 뒤에는 버튼이 멈춰 있지 않게 한다)
    initAccount().then((u) => {
        if (!accountInitApplied) return onSajuAccountChanged(u);
    }).catch(() => { settleAuthWaiters(); });
    onAccountChange(onSajuAccountChanged);
    applySavedProfileUI();

    // 🌗 친구가 보낸 낮사밤사 카드 링크(?card=코드) — 카드 랜딩 화면을 먼저 보여 준다
    let sharedCode = '';
    try { sharedCode = new URLSearchParams(location.search).get('card') || ''; } catch (_) { sharedCode = ''; }
    const sharedT = sharedCode ? decodeTendencyCode(sharedCode) : null;
    if (sharedT) { showTendencySharedView(sharedT); return; }

    const initialView = viewFromHash();
    const st = history.state;
    sajuIdx = (st && typeof st.sajuIdx === 'number') ? st.sajuIdx : 0;

    if (initialView === 'home') {
        sajuCurrentView = 'home';
        history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home'));
        showOnlySajuScreen('input-section');
        updateQuickNavActive('home');
        return;
    }
    if (initialView === 'pair') {
        openPairViewFromRoute(false);
        return;
    }

    // /#fortune · /#appearance · /#tendency 로 바로 들어온 경우(새로고침·공유 링크 포함)
    const initialHasInput = ensureHomeEntryInput();
    if (!initialHasInput && !authSettled) {
        // Google 로그인·저장된 사주 확인 중 — 확인되면 onSajuAccountChanged 가 handleSajuRouteEvent 를 다시 부른다
        waitingAuthView = initialView;
        sajuCurrentView = initialView;
        history.replaceState({ sajuIdx: 0, sajuView: initialView }, '', '#' + initialView);
        updateQuickNavActive(initialView);
        return;
    }
    if (initialHasInput) {
        sajuCurrentView = initialView;
        history.replaceState({ sajuIdx: 0, sajuView: initialView }, '', '#' + initialView);
        updateQuickNavActive(initialView);
        launchViewAnalysis(initialView, { push: false, save: false });
        return;
    }
    sajuCurrentView = 'home';
    history.replaceState({ sajuIdx: 0, sajuView: 'home' }, '', viewUrl('home'));
    showOnlySajuScreen('input-section');
    updateQuickNavActive('home');
    showFormHint(entryHintFor(initialView));
}
/* 카카오 로그인 전환 측정 래퍼 — 웹은 리다이렉트 이동(반환 null), 앱은 네이티브 로그인 결과 user */
async function kakaoSignInWithCta(ctaLocation) {
    trackLoginCta(ctaLocation, location.pathname || '/');
    return await signInWithKakao({ location: ctaLocation });
}

/* 구글 로그인 전환 측정 + 리다이렉트 복귀 표시 — location 은 어느 유도 지점인지 구분하는 값 */
async function googleSignInWithCta(ctaLocation) {
    trackLoginCta(ctaLocation, '/');
    try {
        const u = await signInWithGoogle({
            beforeRedirect: () => { try { sessionStorage.setItem('sajuGoogleRedirectPending', '1'); } catch (_) { /* ignore */ } }
        });
        if (u) { try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (_) { /* ignore */ } }
        return u;
    } catch (e) {
        try { sessionStorage.removeItem('sajuGoogleRedirectPending'); } catch (_) { /* ignore */ }
        throw e;
    }
}

/* 비밀 해석(은밀한 끌림·친밀 궁합) 로그인 게이트 — 비로그인 클릭 시 곧바로 Google 로그인, 성공 시 자동으로 펼침 */
setAdultGate({
    isLoggedIn: () => !!sajuAccountUser,
    login: async (section) => googleSignInWithCta('adult_gate_' + (section || 'secret'))
});
initShareActions();
initSajuRouting();
