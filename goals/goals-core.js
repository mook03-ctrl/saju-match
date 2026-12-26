/* ============================================================
 * 사주매치 · 「2027 꼭 될 목표 잡기」/「2027年 叶いやすい目標」 계산 모듈 (goals-core.js v4)
 *  - DOM·저장소와 무관한 순수 계산. 같은 사주·성별·언어 → 늘 같은 결과.
 *  - 2027 丁未년 세운 + 2027년 1~12월 월건(절기 기준)을 원국의 십성·오행·용신·합충형해·
 *    문창·학당·역마·도화·홍염·천간합과 겹쳐 새해 목표(10가지)의 100점 기준 점수와 상반기/하반기 실행 시점을 낸다.
 *  - 상반기 = 1~6월 월건(辛丑·壬寅·癸卯·甲辰·乙巳·丙午), 하반기 = 7~12월 월건(丁未·戊申·己酉·庚戌·辛亥·壬子).
 *  - v4: 월별 합충형해의 12개월 평균을 빼고 공통 기본량(BASE_REL 평균)만 깔아 '충·형이 있으면 상시 가점' 구조를 제거.
 *        연애 = 배우자성 + 도화·홍염 + 일간합 + 배우자궁(일지) 合/動, 이직 = 관성 + 역마·충·월지 동정·일간 변화.
 *  - 원국 계산은 2027 페이지의 seun2027-core(analyzeNatal·getMonthPillars2027)를 그대로 재사용한다.
 * ============================================================ */

import {
  analyzeNatal, paljaFromBirth, paljaString, paljaFromString, exactTenGod, getMonthPillars2027
} from "../2027/seun2027-core.js?v=3";

/* ---------- 0) 오행·십성 기본 상수 ---------- */
const EL = {
  甲: "목", 乙: "목", 寅: "목", 卯: "목",
  丙: "화", 丁: "화", 巳: "화", 午: "화",
  戊: "토", 己: "토", 辰: "토", 戌: "토", 丑: "토", 未: "토",
  庚: "금", 辛: "금", 申: "금", 酉: "금",
  壬: "수", 癸: "수", 亥: "수", 子: "수"
};
const GEN = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" };        /* 식상 */
const CTRL = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" };       /* 재성 */
const MOTHER = { 목: "수", 화: "목", 토: "화", 금: "토", 수: "금" };     /* 인성 */
const CONTROLLER = { 목: "금", 화: "수", 토: "목", 금: "화", 수: "토" }; /* 관성 */

const BRANCH_MAIN = {
  子: "癸", 丑: "己", 寅: "甲", 卯: "乙", 辰: "戊", 巳: "丙",
  午: "丁", 未: "己", 申: "庚", 酉: "辛", 戌: "戊", 亥: "壬"
};
const YUKHAP = { 子: "丑", 丑: "子", 寅: "亥", 亥: "寅", 卯: "戌", 戌: "卯", 辰: "酉", 酉: "辰", 巳: "申", 申: "巳", 午: "未", 未: "午" };
const CHUNG = { 子: "午", 午: "子", 丑: "未", 未: "丑", 寅: "申", 申: "寅", 卯: "酉", 酉: "卯", 辰: "戌", 戌: "辰", 巳: "亥", 亥: "巳" };
const HAE = { 子: "未", 未: "子", 丑: "午", 午: "丑", 寅: "巳", 巳: "寅", 卯: "辰", 辰: "卯", 申: "亥", 亥: "申", 酉: "戌", 戌: "酉" };
const HYUNG_GROUPS = [["寅", "巳", "申"], ["丑", "戌", "未"], ["子", "卯"]];
const SAMHAP_BR = { 수: ["申", "子", "辰"], 화: ["寅", "午", "戌"], 목: ["亥", "卯", "未"], 금: ["巳", "酉", "丑"] };
const SAMHAP_EL = { 申: "수", 子: "수", 辰: "수", 寅: "화", 午: "화", 戌: "화", 亥: "목", 卯: "목", 未: "목", 巳: "금", 酉: "금", 丑: "금" };

/* 신살 기준표 — 사이트의 saju-noble-data 와 같은 국내 통설 */
const MUNCHANG = { 甲: "巳", 乙: "午", 丙: "申", 丁: "酉", 戊: "申", 己: "酉", 庚: "亥", 辛: "子", 壬: "寅", 癸: "卯" };
const HAKDANG = { 甲: "亥", 乙: "午", 丙: "寅", 丁: "酉", 戊: "寅", 己: "酉", 庚: "巳", 辛: "子", 壬: "申", 癸: "卯" };
const YEOKMA_BY_GROUP = { 수: "寅", 화: "申", 금: "亥", 목: "巳" };  /* 申子辰→寅 · 寅午戌→申 · 巳酉丑→亥 · 亥卯未→巳 */
const DOHWA_BY_GROUP = { 수: "酉", 화: "卯", 금: "午", 목: "子" };   /* 申子辰→酉 · 寅午戌→卯 · 巳酉丑→午 · 亥卯未→子 */
const HONGYEOM_BY_STEM = { 甲: "午", 乙: "午", 丙: "寅", 丁: "未", 戊: "辰", 己: "辰", 庚: "戌", 辛: "酉", 壬: "子", 癸: "申" }; /* 홍염살 — saju-noble-data.js 와 같은 표 */
const STEM_COMBINE = { 甲: "己", 己: "甲", 乙: "庚", 庚: "乙", 丙: "辛", 辛: "丙", 丁: "壬", 壬: "丁", 戊: "癸", 癸: "戊" }; /* 천간합(天干合) — 일간과 合하는 천간 */

const GOD_JA = { 비견: "比肩", 겁재: "劫財", 식신: "食神", 상관: "傷官", 편재: "偏財", 정재: "正財", 편관: "偏官", 정관: "正官", 편인: "偏印", 정인: "正印" };
/* 십성 이름 뒤에 붙는 쉬운 풀이 — 어려운 한자 대신 한 단어 */
const GOD_HINT = {
  ko: { 비견: "내 힘", 겁재: "추진·경쟁", 식신: "꾸준한 생산", 상관: "표현·재능", 편재: "큰 돈·활동", 정재: "차곡차곡 돈", 편관: "도전·직책", 정관: "자리·책임", 편인: "탐구", 정인: "배움·문서" },
  ja: { 비견: "自分の力", 겁재: "推進・競争", 식신: "こつこつ生産", 상관: "表現・才能", 편재: "大きなお金・活動", 정재: "堅実なお金", 편관: "挑戦・役職", 정관: "立場・責任", 편인: "探究", 정인: "学び・書類" }
};
const EL_READ = {
  ko: { 목: "木(나무)", 화: "火(불)", 토: "土(흙)", 금: "金(쇠)", 수: "水(물)" },
  ja: { 목: "木", 화: "火", 토: "土", 금: "金", 수: "水" }
};
const REL_OBJ = {
  ko: { 육합: "육합(六合)을", 삼합: "삼합(三合)을", 반합: "반합(半合)을", 충: "충(沖)을", 해: "해(害)를", 형: "형(刑)을", 겹침: "겹침을" },
  ja: { 육합: "六合を", 삼합: "三合を", 반합: "半合を", 충: "沖を", 해: "害を", 형: "刑を", 겹침: "重なりを" }
};

const GOAL_ORDER = ["study", "job", "biz", "invest", "move", "love", "health", "diet", "travel", "hobby"];

/* ---------- 1) 목표별 문구·메타 (한국어 · 日本語) ---------- */
const GOAL_META = {
  study: {
    icon: "📚",
    title: { ko: "공부·자격증", ja: "資格・勉強" },
    area: { ko: "배움·자격", ja: "学び・資格" },
    chipVerb: { ko: "한 과목 따기", ja: "1科目合格する" },
    sentenceTail: { ko: "자격증 1개 따기", ja: "資格を1つ取る" },
    halfAction: {
      h1: { ko: "기본서 1회독 시작", ja: "基本書を1周読み始める" },
      h2: { ko: "모의고사·실전 응시", ja: "模試・本番の受験" }
    },
    trap: {
      ko: "강의만 사 모으고 응시는 미루기 — 마감일부터 달력에 박기",
      ja: "教材を買い集めて受験を先延ばし — まず締切をカレンダーに書く"
    }
  },
  job: {
    icon: "💼",
    title: { ko: "이직·부서이동", ja: "転職・異動" },
    area: { ko: "이직·부서이동", ja: "転職・異動" },
    chipVerb: { ko: "도전하기", ja: "挑戦する" },
    sentenceTail: { ko: "이직·부서이동으로 자리 옮기기", ja: "転職・異動で環境を変える" },
    halfAction: {
      h1: { ko: "이력서·희망 부서 정리", ja: "履歴書・希望部署を整理する" },
      h2: { ko: "지원·면접·부서이동으로 자리 옮기기", ja: "応募・面接・社内異動で環境を変える" }
    },
    trap: {
      ko: "빈손 퇴사 — 오퍼·새 자리 확정 전에 사표부터 덮지 않기",
      ja: "無職での退職 — 内定・異動先が決まる前に退職届を出さない"
    }
  },
  biz: {
    icon: "🚀",
    title: { ko: "사업", ja: "起業・ビジネス" },
    area: { ko: "사업·돈벌이", ja: "起業・ビジネス" },
    chipVerb: { ko: "작게 시작하기", ja: "小さく始める" },
    sentenceTail: { ko: "작은 사업·부업으로 매출 내기", ja: "小さな起業・副業で売上を出す" },
    halfAction: {
      h1: { ko: "아이템 검증·작은 테스트", ja: "アイデア検証と小さなテスト" },
      h2: { ko: "고객·매출 늘리기", ja: "顧客と売上を伸ばす" }
    },
    trap: {
      ko: "동업·보증 — 출자·보증은 말이 아니라 문서로",
      ja: "共同出資・保証 — 口約束ではなく書面で"
    }
  },
  invest: {
    icon: "📈",
    title: { ko: "주식·투자", ja: "株式・投資" },
    area: { ko: "재테크", ja: "資産運用" },
    chipVerb: { ko: "적립 시작하기", ja: "積立を始める" },
    sentenceTail: { ko: "적립식 투자 세팅하고 유지하기", ja: "積立投資を整えて続ける" },
    halfAction: {
      h1: { ko: "계좌 점검·분산 적립 시작", ja: "口座点検と分散積立を始める" },
      h2: { ko: "수익 실현·리밸런싱", ja: "利益確定とリバランス" }
    },
    trap: {
      ko: "빚내서 몰빵 — 수익 나도 새는 지출부터 막기",
      ja: "借金で一点集中 — 利益が出ても漏れる出費から抑える"
    }
  },
  move: {
    icon: "🏠",
    title: { ko: "이사", ja: "引っ越し" },
    area: { ko: "이사·자리 이동", ja: "引っ越し・住まい" },
    chipVerb: { ko: "새 자리 잡기", ja: "新しい住まいへ" },
    sentenceTail: { ko: "집 계약하고 새 집으로 옮기기", ja: "住まいを契約して引っ越す" },
    halfAction: {
      h1: { ko: "집 알아보기·계약 준비", ja: "住まい探しと契約準備" },
      h2: { ko: "실제 이사·정착", ja: "実際の引っ越しと定着" }
    },
    trap: {
      ko: "급한 계약 — 등기·특약 확인 전에 도장 찍지 않기",
      ja: "慌てて契約 — 登記と特約を確認する前に印を押さない"
    }
  },
  love: {
    icon: "💗",
    title: { ko: "연애", ja: "恋愛" },
    area: { ko: "인연", ja: "ご縁" },
    chipVerb: { ko: "새 인연 만나기", ja: "新しいご縁に出会う" },
    sentenceTail: { ko: "새 인연 만나 관계 이어 가기", ja: "新しいご縁と出会いを育てる" },
    halfAction: {
      h1: { ko: "새 인연 만남 늘리기", ja: "新しい出会いを増やす" },
      h2: { ko: "관계 깊이 다지기", ja: "関係を深める" }
    },
    trap: {
      ko: "연락만 오가는 애매한 사이 — 직접 만나서 확인하기",
      ja: "連絡だけの曖昧な関係 — 会って確かめる"
    }
  },
  health: {
    icon: "🏃",
    title: { ko: "건강·체력 관리", ja: "健康・体力づくり" },
    area: { ko: "건강·체력", ja: "健康・体力" },
    chipVerb: { ko: "체력 루틴 잡기", ja: "体力ルーティンをつくる" },
    sentenceTail: { ko: "주 3회 체력 루틴 잡고 검진·수면 챙기기", ja: "週3回の体力ルーティンと検診・睡眠を習慣にする" },
    halfAction: {
      h1: { ko: "수면·식습관·검진으로 체력 루틴 만들기", ja: "睡眠・食事・検診で体力のルーティンづくり" },
      h2: { ko: "강도 올려 근력·지구력 키우기", ja: "強度を上げて筋力・持久力づくり" }
    },
    trap: {
      ko: "과로·무리 — 검진과 수면부터 챙기고, 한 달에 한 번 몸 상태 기록하기",
      ja: "過労・無理 — 検診と睡眠を先に整え、月1回は体の状態を記録"
    }
  },
  diet: {
    icon: "🥗",
    title: { ko: "다이어트·몸매관리", ja: "ダイエット・ボディメイク" },
    area: { ko: "식이·몸매", ja: "食事・ボディメイク" },
    chipVerb: { ko: "감량·몸매 루틴 잡기", ja: "減量とボディメイクの習慣をつくる" },
    sentenceTail: { ko: "식단 잡고 3kg 감량·몸매 라인 다듬기", ja: "食事を整えて3kg減量しボディラインを整える" },
    halfAction: {
      h1: { ko: "식단·식습관·눈바디 기록 정리", ja: "食事・食習慣・ボディチェックを整える" },
      h2: { ko: "운동 병행해 체지방·몸매 마무리", ja: "運動を並行して体脂肪とボディラインを仕上げる" }
    },
    trap: {
      ko: "단기 굶기 — 요요·체형 무너짐이 오니 주 0.5kg 이하로, 체지방 위주로 줄이기",
      ja: "短期の絶食 — リバウンドと体型崩れを招くので週0.5kg以下、体脂肪中心に落とす"
    }
  },
  travel: {
    icon: "✈️",
    title: { ko: "해외여행·유학", ja: "海外旅行・留学" },
    area: { ko: "여행·유학", ja: "旅・留学" },
    chipVerb: { ko: "떠나기", ja: "旅に出る" },
    sentenceTail: { ko: "항공권 끊고 해외 다녀오기", ja: "航空券を取って海外へ行く" },
    halfAction: {
      h1: { ko: "항공권·일정·유학 정보 알아보기", ja: "航空券・日程・留学情報を調べる" },
      h2: { ko: "예약·출국·유학 절차 마무리", ja: "予約・出国・留学手続きを終える" }
    },
    trap: {
      ko: "충동 결제 — 환불 규정·비자·여행경보부터 확인하기",
      ja: "衝動買い — 払い戻し規定・ビザ・渡航情報を先に確認"
    }
  },
  hobby: {
    icon: "🎨",
    title: { ko: "취미·콘텐츠 만들기", ja: "趣味・発信を始める" },
    area: { ko: "취미·콘텐츠", ja: "趣味・発信" },
    chipVerb: { ko: "주 1회 올리기", ja: "週1回発信する" },
    sentenceTail: { ko: "유튜브·블로그·글 중 1개 정해 주 1회 올리기", ja: "YouTube・ブログ・文章から1つ決めて週1回発信する" },
    halfAction: {
      h1: { ko: "채널 정하고 첫 결과물 1개 올리기", ja: "発信の場を決めて最初の作品を1つ出す" },
      h2: { ko: "주 1회 꾸준히 올려 반응 보기", ja: "週1回コツコツ発信して反応を見る" }
    },
    trap: {
      ko: "유료 장비부터 질러 접기 — 일주일 안에 작은 결과물 하나 먼저 올리기",
      ja: "高価な道具から買って挫折 — 1週間以内に小さな作品を1つ出す"
    }
  }
};

const TIMING_LABEL = {
  h1: { ko: "상반기 집중", ja: "上半期集中" },
  h2: { ko: "하반기 집중", ja: "下半期集中" },
  year: { ko: "연중 꾸준", ja: "年中コツコツ" },
  prepare: { ko: "준비·신중", ja: "準備・慎重" }
};
const WHEN_ADVERB = {
  h1: { ko: "상반기에", ja: "上半期に" },
  h2: { ko: "하반기에", ja: "下半期に" },
  year: { ko: "연중 꾸준히", ja: "年中コツコツ" },
  prepare: { ko: "천천히", ja: "ゆっくり" }
};

/* ---------- 1-b) 목표 극복 개운법 — 부족한 기운(용신)을 채우는 실천 팁, 목표 성격과 결합 (한국어 · 日本語) ---------- */
const BOOST_EL_LABEL = {
  ko: { 목: "木(나무) 기운 채우기", 화: "火(불) 기운 채우기", 토: "土(흙) 기운 채우기", 금: "金(쇠) 기운 채우기", 수: "水(물) 기운 채우기" },
  ja: { 목: "木の気を補う", 화: "火の気を補う", 토: "土の気を補う", 금: "金の気を補う", 수: "水の気を補う" }
};
const BOOST_TIP = {
  study: {
    목: { ko: "새 노트를 과목별로 한 권씩 — 아침 스트레칭 5분 뒤 책상에 앉아요. 오답은 초록 펜, 책상엔 작은 화분 하나.", ja: "ノートは科目ごとに1冊ずつ。朝のストレッチ5分のあと机に向かい、間違い直しは緑のペン、机に小さな観葉植物を1つ。" },
    화: { ko: "햇빛 드는 창가에서 아침 30분 먼저 공부하고, 시험 날짜를 한 사람에게 미리 알려 두세요. 웜톤 형광펜 한 자루.", ja: "日差しの入る窓際で朝30分だけ先に勉強。試験日は誰かにひとこと伝え、暖色の蛍光ペンを1本。" },
    토: { ko: "시험 마감일을 달력에 먼저 박고, 주말마다 책상 정리 15분. 브라운·베이지 노트에 목차를 손으로 써요.", ja: "試験の締切を先にカレンダーに書く。週末に机を15分片付け、ブラウン・ベージュのノートに目次を手書きで。" },
    금: { ko: "책상엔 책 한 권만, 군더더기 앱은 숨기고 — 체크리스트에 오늘 분량 3줄만 적어 정시에 끝내요. 화이트·실버 펜.", ja: "机には本を1冊だけ、不要なアプリは隠す。チェックリストに今日の分を3行だけ書いて時間どおりに終える。白・シルバーのペン。" },
    수: { ko: "밤 11시 전에 물 한 컵과 함께 30분 차분히 읽고, 배운 걸 한 문단으로 요약해요. 네이비 노트에 정리.", ja: "夜11時前に水を1杯飲みながら30分静かに読み、学んだことを1段落に。ネイビーのノートにまとめる。" }
  },
  job: {
    목: { ko: "새 노트에 경력부터 한 줄씩 정리하고, 아침 스트레칭 뒤 지원처 하나만 골라요. 초록 포인트 넥타이나 가방.", ja: "新しいノートに経歴を1行ずつ整理し、朝のストレッチのあと応募先を1社だけ選ぶ。緑のネクタイかバッグを差し色に。" },
    화: { ko: "햇빛 아래 산책하며 5년 뒤 모습을 한 줄로 적고, 한 사람에게 이직 계획을 말해 약속을 만들어요. 웜톤 소품 하나.", ja: "日差しの下を散歩しながら5年後の姿を1行で書き、ひとりに転職計画を話して約束をつくる。暖色の小物を1つ。" },
    토: { ko: "지원 마감·면접일을 달력에 박고, 희망 부서 정보는 노트 한 장에 정리. 브라운·베이지 셔츠.", ja: "応募締切と面接日をカレンダーに固定し、希望部署の情報はノート1枚にまとめる。ブラウン・ベージュのシャツ。" },
    금: { ko: "이력서 군더더기를 30% 덜고, 지원 체크리스트를 만들어 정시에 내요. 화이트·실버 넥타이.", ja: "履歴書のむだを3割削り、応募チェックリストを作って時間どおりに出す。白・シルバーのネクタイ。" },
    수: { ko: "밤에 회사·직무 자료를 차분히 읽고, 지원서는 물 한 컵 마신 오전에 마무리. 네이비 수트.", ja: "夜に会社・職種の資料を静かに読み、応募書類は水を1杯飲んだ午前に仕上げる。ネイビーのスーツ。" }
  },
  biz: {
    목: { ko: "사업 아이디어는 새 노트에, 아침마다 고객 질문 하나씩 적기. 책상에 작은 화분 하나, 초록 포인트 로고.", ja: "事業アイデアは新しいノートへ。朝いちで顧客の質問を1つずつ書き、机に小さな観葉植物を1つ。ロゴは緑の差し色で。" },
    화: { ko: "햇빛 좋은 카페에서 아이디어를 굳히고, 만드는 과정을 짧게 공개해 첫 반응을 모아요. 웜톤 로고 포인트.", ja: "日差しのいいカフェでアイデアを固め、作る過程を短く公開して最初の反応を集める。ロゴに暖色を1つ。" },
    토: { ko: "매출·지출 장부와 마감일을 달력에 고정하고, 주 1회 작업 공간 정리. 브라운·베이지 브랜드 톤.", ja: "売上・支出の帳簿と締切をカレンダーに固定し、週1回は作業場所を片付ける。ブラウン・ベージュのブランド色。" },
    금: { ko: "품목·가격표·계약서를 한 장으로 군더더기 없이 정리하고, 체크리스트로 정시 납품. 화이트·실버 로고.", ja: "品目・価格表・契約書を1枚にすっきりまとめ、チェックリストで時間どおりに納品。白・シルバーのロゴ。" },
    수: { ko: "밤에 고객 후기와 시장 자료를 차분히 읽고, 아이디어는 물 한 잔 옆에서 메모. 네이비 브랜드 컬러.", ja: "夜に顧客の声と市場資料を静かに読み、アイデアは水を1杯置いた席でメモ。ネイビーのブランド色。" }
  },
  invest: {
    목: { ko: "투자 일지를 새 노트에 열고, 아침마다 어제 계좌 한 줄만 확인. 앱 대신 초록 메모장에 원칙 적기.", ja: "投資の記録ノートを新しく開き、朝に昨日の口座を1行だけ確認。アプリより緑のメモ帳にルールを書く。" },
    화: { ko: "햇빛 아래 아침 산책하며 이번 달 적립액을 확인하고, 한 사람에게 자동이체 계획을 말해요. 웜톤 지갑.", ja: "朝の日差しの散歩で今月の積立額を確認し、ひとりに自動積立の計画を話す。暖色の財布。" },
    토: { ko: "적립일·생활비 마감을 달력에 박고, 한 달에 한 번 가계부 정리. 브라운·베이지 지갑.", ja: "積立日と生活費の締切をカレンダーに固定し、月1回家計を整理。ブラウン・ベージュの財布。" },
    금: { ko: "수익보다 새는 지출부터 — 구독·카드 내역을 체크리스트로 지우고 정시 적립. 화이트·실버 카드 한 장.", ja: "利益より漏れる出費から — サブスクとカード明細をチェックリストで消し、時間どおりに積立。白・シルバーのカード1枚。" },
    수: { ko: "밤 10시 이후엔 거래 앱을 닫고, 보고서 한 편을 차분히 읽어요. 네이비 노트에 투자 원칙 기록.", ja: "夜10時以降は取引アプリを閉じ、報告書を1本静かに読む。ネイビーのノートに投資ルールを書く。" }
  },
  move: {
    목: { ko: "이사 조건은 새 노트에, 아침 산책으로 동네 길을 걸어 보고, 새 집에 들일 초록 화분 하나 정해요.", ja: "引っ越しの条件は新しいノートに。朝の散歩で気になる街の道を歩き、新居に置く緑の植物を1つ決める。" },
    화: { ko: "햇빛 드는 남향 집부터 보고, 좋아하는 동네를 한 사람에게 알려 같이 둘러봐요. 웜톤 조명 하나.", ja: "日当たりのいい南向きから見て、好きな街を誰かに話して一緒に回る。暖色の照明を1つ。" },
    토: { ko: "이사 날·계약 마감을 달력에 박고, 버릴 것·정리 목록을 종이에 적기. 브라운·베이지 수납함.", ja: "引っ越し日と契約の締切をカレンダーに固定し、捨てる物リストを紙に書く。ブラウン・ベージュの収納箱。" },
    금: { ko: "짐을 30% 덜어 내고, 등기·특약 체크리스트를 바인더에 정리해 정시에 계약. 화이트·실버 바인더.", ja: "荷物を3割減らし、登記・特約のチェックリストをバインダーに整理して時間どおり契約。白・シルバーのバインダー。" },
    수: { ko: "밤에 조용히 집 주변 밝기·교통을 확인하고, 계약서는 물 한 잔 마시며 천천히 읽어요. 네이비 커튼.", ja: "夜に静かに周辺の明るさと交通を確認し、契約書は水を1杯飲みながらゆっくり読む。ネイビーのカーテン。" }
  },
  love: {
    목: { ko: "새 노트에 '함께 걷고 싶은 길'을 적고, 아침 스트레칭 뒤 밖에 나가요. 방에 초록 식물 하나, 초록 포인트 옷.", ja: "新しいノートに「一緒に歩きたい道」を書く。朝のストレッチのあと外へ出て、部屋に緑の植物を1つ、緑の差し色の服。" },
    화: { ko: "햇빛 아래 아침 산책·주말 모임에 나가 먼저 웃어 주고, 마음에 들면 다음 약속을 짧게 물어보세요. 웜톤 포인트.", ja: "日差しの下の散歩や週末の集まりに出て、まず自分から笑いかける。気になる人には次の約束を短く聞く。暖色の差し色。" },
    토: { ko: "약속 날짜를 달력에 바로 박고, 만남 뒤엔 한 줄 기록. 브라운·베이지 옷, 흙길 산책 데이트.", ja: "約束の日をカレンダーにすぐ書き、会ったあとは1行記録。ブラウン・ベージュの服で、土の道を散歩デート。" },
    금: { ko: "애매한 연락은 정리하고, 연락 주기와 만남 날짜는 정시에 맞추기. 화이트·실버 액세서리 하나.", ja: "曖昧な連絡は整理し、連絡のペースと会う日は時間どおりに。白・シルバーのアクセサリーを1つ。" },
    수: { ko: "밤 연락보다 낮에 직접 만나 차분히 대화하고, 자기 전 마음 한 줄 적기. 네이비 셔츠.", ja: "夜の連絡より昼に会って静かに話し、寝る前に気持ちの日記を1行。ネイビーのシャツ。" }
  },
  health: {
    목: { ko: "체력 일지에 잠·컨디션을 적고, 아침 스트레칭 5분으로 시작. 공원 초록길 걷기·달리기, 초록 포인트 운동복.", ja: "体力ノートに睡眠と体調を書き、朝のストレッチ5分から。緑の多い公園を歩く・走る、緑の差し色ウェア。" },
    화: { ko: "햇빛 좋은 낮에 30분 걷기·달리기로 몸을 데우고, 아침 루틴 하나를 먼저 끝내요. 웜톤 운동복·물병.", ja: "日差しのいい昼に30分歩く・走って体を温め、朝のルーティンを1つ先に終える。暖色のウェアと水筒。" },
    토: { ko: "운동 날·검진 예약을 달력에 박고, 끝나면 컨디션 기록 한 줄. 브라운·베이지 요가매트, 흙길·산책로 30분.", ja: "運動の日と検診の予約をカレンダーに固定し、終わったら体調を1行記録。ブラウン・ベージュのヨガマット、土の道を30分。" },
    금: { ko: "3주 루틴 전엔 무게 욕심 내지 말고, 체크리스트에 체조 3개만. 화이트·실버 운동화, 정시에 끝내기.", ja: "3週間続くまでは欲張らず、チェックリストに体操を3つだけ。白・シルバーのシューズで時間どおり終える。" },
    수: { ko: "운동 전후로 물 한 컵, 잠들기 전 스트레칭 10분으로 마무리. 네이비 운동복·물병.", ja: "運動の前後に水を1杯、寝る前はストレッチ10分で締める。ネイビーのウェアと水筒。" }
  },
  diet: {
    목: { ko: "먹은 것·눈바디를 새 노트에 한 줄씩 적고, 아침엔 채소부터. 식탁에 작은 화분 하나, 초록 접시.", ja: "食べた物とボディチェックを新しいノートに1行ずつ、朝は野菜から。食卓に小さな観葉植物、緑の皿。" },
    화: { ko: "아침 햇빛 아래 15분 산책으로 하루를 열고, 저녁은 해 지기 전에 가볍게. 웜톤 접시·식탁 매트.", ja: "朝の日差しを浴びて15分散歩から一日を始め、夕食は日が沈む前に軽く。暖色の皿とテーブルマット。" },
    토: { ko: "체중·체지방·식단을 달력과 노트에 매일 같은 시간에 기록하고, 주 1회 냉장고 정리. 브라운·베이지 식기, 흙길 산책.", ja: "体重・体脂肪・食事を毎日同じ時間にカレンダーとノートへ記録し、週1回冷蔵庫を整理。ブラウン・ベージュの食器、土の道を散歩。" },
    금: { ko: "간식·배달 앱은 군더더기처럼 덜어 내고, 하루 3끼 체크리스트만. 화이트 접시, 정시에 저녁 마감.", ja: "間食とデリバリーアプリをむだと割り切って減らし、3食のチェックリストだけ。白い皿、夕食は時間どおりに締める。" },
    수: { ko: "식사 전 물 한 컵, 밤 9시 이후엔 물만 마시고 일찍 정리. 네이비 식탁·물병.", ja: "食事前に水を1杯、夜9時以降は水だけにして早めに片付ける。ネイビーの食卓と水筒。" }
  },
  travel: {
    목: { ko: "여행 계획을 새 노트에 적고, 아침 스트레칭 뒤 지도 앱 대신 걸어 구경. 일정에 공원·숲 하나 넣고 초록 캐리어.", ja: "旅の計画は新しいノートへ。朝のストレッチのあと、地図アプリより歩いて散策。公園や森の予定を1つ入れて、緑のスーツケースで。" },
    화: { ko: "햇빛 좋은 날 일정을 잡고, 아침에 오늘 갈 곳 하나만 먼저 정해요. 웜톤 모자·여권 케이스.", ja: "日差しのいい日に予定を入れて、朝いちで今日行く場所を1つだけ決める。暖色の帽子とパスポートケース。" },
    토: { ko: "출국일·예약 마감을 달력에 박고, 짐 목록을 종이에 적어 정리. 브라운·베이지 캐리어.", ja: "出国日と予約の締切をカレンダーに固定し、持ち物リストを紙に書いて整理。ブラウン・ベージュのスーツケース。" },
    금: { ko: "일정과 경비를 군더더기 없이 한 장으로, 체크리스트로 정시 출국. 화이트·실버 여권 케이스.", ja: "日程と予算を1枚にすっきりまとめ、チェックリストで時間どおりに出発。白・シルバーのパスポートケース。" },
    수: { ko: "물 한 잔 옆에 두고 밤에 일정을 차분히 점검, 이동 날은 여유 있게. 네이비 캐리어.", ja: "水を1杯置いて夜に日程を静かに点検し、移動日は余裕をもって。ネイビーのスーツケース。" }
  },
  hobby: {
    목: { ko: "취미 노트에 아이디어를 적고, 아침 스트레칭 뒤 15분 만들기·쓰기. 책상에 식물 하나, 초록 포인트 소품.", ja: "趣味のノートにアイデアを書き、朝のストレッチのあと15分だけ作る・書く。机に植物を1つ、緑の小物。" },
    화: { ko: "햇빛 드는 낮에 작업하고, 만든 걸 7일 안에 한 번 올려 반응을 받아요. 웜톤 조명·포인트 색.", ja: "日差しのいい昼に作業し、作った物は7日以内に1回公開して反応をもらう。暖色の照明と差し色。" },
    토: { ko: "작업 자리 정리와 마감일을 달력에 박고, 주 1회 작업 일지. 브라운·베이지 소재·흙빛 배경.", ja: "作業机の片付けと締切をカレンダーに固定し、週1回は作業日記。ブラウン・ベージュの素材、土色の背景。" },
    금: { ko: "재료·도구는 필요한 만큼만 남기고, 체크리스트로 정시 마감. 화이트·실버 톤.", ja: "材料と道具は必要な分だけに絞り、チェックリストで時間どおりに仕上げる。白・シルバーのトーン。" },
    수: { ko: "밤에 차분히 레퍼런스를 읽고, 작업은 물 한 잔 옆에서. 네이비 톤.", ja: "夜に静かに資料を読み、作業は水を1杯置いた席で。ネイビーのトーン。" }
  }
};

/* ---------- 1-c) 8위(가장 낮은 점수) 목표의 유쾌한 면죄부 — "올해는 그냥 하지 마세요" ---------- */
const SKIP_LINE = {
  study: { ko: "올해는 책 말고 실전이 맞아요. 강의 결제 버튼에서 손 떼셔도 됩니다.", ja: "今年は本より実践の年。講座の決済ボタンからそっと手を離していいんです。" },
  job: { ko: "괜히 문 열고 나갔다 바람만 맞을 수 있어요. 올해는 내실 다지는 쪽이 낫습니다.", ja: "うっかり扉を開けて出ると風だけ浴びるかも。今年は足元を固めるほうが得です。" },
  biz: { ko: "아이디어는 메모장에만 모셔 두세요. 올해는 지갑 닫고 본업 지키는 게 이득입니다.", ja: "アイデアはメモ帳にだけしまっておきましょう。今年は財布を閉じて本業を守るのが得です。" },
  invest: { ko: "차트 보다가 밥맛 떨어질 해예요. 올해는 월급·현금이 최고 종목입니다.", ja: "チャートを見てご飯がまずくなる年。今年の一番の銘柄は給料と現金です。" },
  move: { ko: "짐 싸다 허리 나갑니다. 계약 만기만 지키고 올해는 있던 자리에서 버티세요.", ja: "荷造りで腰をやられます。契約更新だけ気にして、今年は今の場所で落ち着きましょう。" },
  love: { ko: "억지로 소개팅 나가면 기만 빨립니다. 올해는 혼자 잘 노는 게 이기는 거예요.", ja: "無理に合コンへ出ると気を吸われるだけ。今年はひとりで楽しく遊ぶほうが勝ちです。" },
  health: { ko: "무리해서 등록만 하면 헬스장 기부천사 됩니다. 올해는 산책만으로 충분해요.", ja: "無理して登録だけするとジムの寄付天使に。今年は散歩だけで十分です。" },
  diet: { ko: "올해는 굶기보다 체력이에요. 야식 앞에서 죄책감 내려놓으셔도 됩니다.", ja: "今年は断食より体力づくり。夜食の前で罪悪感は手放していいんです。" },
  travel: { ko: "환율·유학 서류에 지갑과 멘탈이 같이 나갈 수 있어요. 올해는 이국적인 동네 카페라도 찾아가면 충분합니다.", ja: "円高と留学書類で財布も気力も持っていかれがち。今年は異国っぽい街のカフェを見つけるだけで十分です。" },
  hobby: { ko: "완성 못 한 창작물이 방구석에 쌓일 수 있어요. 올해는 새로 만들기보다 이미 있는 취미를 즐기는 걸로 충분합니다.", ja: "未完成の作品が部屋にたまりがち。今年は新しく作るより、好きな趣味を楽しむだけで十分です。" }
};

/* ---------- 2) 작은 도구 ---------- */
function groupOf(god) {
  if (god === "비견" || god === "겁재") return "비겁";
  if (god === "식신" || god === "상관") return "식상";
  if (god === "정재" || god === "편재") return "재성";
  if (god === "정관" || god === "편관") return "관성";
  if (god === "정인" || god === "편인") return "인성";
  return "";
}
function triGroup(branch) { return SAMHAP_EL[branch] || null; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function round1(v) { return Math.round(v * 10) / 10; }
function hasBatchim(s) {
  const t = String(s || "").trim();
  if (!t) return false;
  const c = t.charCodeAt(t.length - 1);
  return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0;
}
/* "{word}을/를" 처럼 받침에 맞춰 조사를 고른다 */
function josa(word, pair) {
  const [a, b] = pair.split("/");
  return word + (hasBatchim(word) ? a : b);
}

function branchRel(a, b, all) {
  if (!a || !b) return null;
  if (a === b) return "겹침";
  if (YUKHAP[a] === b) return "육합";
  if (CHUNG[a] === b) return "충";
  if (HAE[a] === b) return "해";
  if (HYUNG_GROUPS.some((g) => g.includes(a) && g.includes(b))) return "형";
  const ga = triGroup(a);
  if (ga && ga === triGroup(b)) {
    const third = SAMHAP_BR[ga].find((x) => x !== a && x !== b);
    return (all || []).includes(third) ? "삼합" : "반합";
  }
  return null;
}

const BASE_REL = { 육합: 3, 삼합: 2.5, 반합: 1.8, 충: 0.8, 해: -1.2, 형: -1.2, 겹침: 0.5 };

/* ---------- 3) 목표별 명리 프로필 ---------- */
function profileOf(key, gender, natal) {
  const d = natal.dayEl;
  const inEl = MOTHER[d], childEl = GEN[d], jaeEl = CTRL[d], gwanEl = CONTROLLER[d];
  switch (key) {
    case "study":
      return { w: { 인성: 1.0, 관성: 0.5, 식상: 0.15, 비겁: 0.05, 재성: -0.25 }, keyEl: inEl, relW: { ...BASE_REL, 충: -0.8, 해: -1.2 }, sinsal: ["study"], heat: false };
    case "job":
      /* 관성(직위·조직) + 식상(새 재능) — 역마·충(이동·변화)·월지 동정·일간 변화 신호에 더 반응 */
      return { w: { 관성: 0.95, 식상: 0.5, 인성: 0.25, 재성: 0.15, 비겁: -0.1 }, keyEl: gwanEl, relW: { ...BASE_REL, 충: 4.0, 형: 1.5, 해: 0.6, 육합: 1.8, 반합: 1.2 }, sinsal: ["yeokma"], heat: false };
    case "biz":
      return { w: { 재성: 0.9, 식상: 0.85, 비겁: 0.35, 관성: 0.1, 인성: -0.3 }, keyEl: jaeEl, relW: { ...BASE_REL, 충: 0.5, 해: -0.5, 형: -1, 육합: 2.5, 반합: 2 }, sinsal: [], heat: false };
    case "invest":
      /* 적립·분산 투자 — 재성(돈) + 식상(생산)에 관성(원칙·분산)·인성(공부·분석)이 받치고 비겁(과열·빚)은 감점 */
      return { w: { 재성: 1.0, 식상: 0.5, 인성: 0.3, 관성: 0.2, 비겁: -0.6 }, keyEl: jaeEl, relW: { ...BASE_REL, 충: -1, 해: -1.5, 형: -1.5, 육합: 2, 반합: 1.5 }, sinsal: [], heat: false };
    case "move":
      return { w: { 인성: 0.55, 재성: 0.35, 관성: 0.2, 식상: 0.1, 비겁: 0.05 }, keyEl: inEl, relW: { ...BASE_REL, 충: 4, 형: 2, 해: 0.5, 육합: 2.2, 반합: 1.6, 겹침: 0.3 }, sinsal: ["yeokma"], heat: false };
    case "love": {
      /* 배우자성(여: 관성 · 남: 재성) + 도화·홍염(매력) + 일간합·배우자궁(일지) 合/動 */
      const w = gender === "female"
        ? { 관성: 1.0, 식상: 0.5, 인성: 0.15, 비겁: -0.45, 재성: 0.1 }
        : { 재성: 1.0, 식상: 0.5, 인성: 0.15, 비겁: -0.45, 관성: 0.1 };
      return { w, keyEl: gender === "female" ? gwanEl : jaeEl, relW: { ...BASE_REL, 육합: 4.5, 반합: 1.8, 충: 0.8, 해: -1.2, 형: -0.8 }, sinsal: ["dohwa", "hongyeom"], heat: false };
    }
    case "health":
      return { w: { 비겁: 0.9, 관성: 0.45, 식상: 0.3, 재성: 0, 인성: -0.2 }, keyEl: d, relW: { ...BASE_REL, 충: 1.5, 형: 0.5, 해: -1, 육합: 1.5, 반합: 1.5 }, sinsal: [], heat: true };
    case "diet":
      /* 다이어트·몸매관리 — 식상(배출·절제) + 관성(자기관리) + 도화(외모·매력) */
      return { w: { 식상: 0.95, 관성: 0.5, 비겁: 0.35, 재성: -0.2, 인성: -0.3 }, keyEl: childEl, relW: { ...BASE_REL, 충: 0.8 }, sinsal: ["dohwa"], heat: true };
    case "travel":
      /* 이동·역마 — 편재(활동)·상관(표현) 가중, 충·역마를 반기고 水·木 이동 기운을 봄 */
      return { w: { 재성: 0.8, 식상: 0.7, 비겁: 0.25, 관성: 0.05, 인성: -0.1 }, keyEl: childEl, relW: { ...BASE_REL, 충: 3.2, 형: 0.8, 해: -0.5, 육합: 1.8, 반합: 1.5, 겹침: 0.3 }, sinsal: ["yeokma"], heat: false };
    case "hobby":
      /* 식상(표현·창작)·도화(매력·관심)·火(발산·콘텐츠) 가중 */
      return { w: { 식상: 1.0, 재성: 0.3, 비겁: 0.2, 인성: 0.15, 관성: -0.05 }, keyEl: childEl, relW: { ...BASE_REL, 육합: 2.5, 반합: 2, 충: -0.8, 해: -1, 형: -1 }, sinsal: ["dohwa"], heat: false };
  }
  return null;
}

/* ---------- 4) 관계 점수 (세운 未 또는 월지가 원국 지지와 만나는 방식) ---------- */
function relationPoints(ctx, branch, relW) {
  let pts = 0;
  const details = [];
  [["yB", 0.45], ["mB", 0.45], ["dB", 1], ["hB", 0.45]].forEach(([pos, factor]) => {
    const b = ctx.palja[pos];
    if (!b) return;
    const rel = branchRel(branch, b, ctx.natalBranches);
    if (!rel) return;
    const w = relW[rel] != null ? relW[rel] : 0;
    pts += w * factor;
    details.push({ pos, b, rel, w, factor });
  });
  return { pts, details };
}

/* ---------- 5) 핵심 이유 한 줄 ---------- */
function godsText(ctx, lang, which) {
  const pick = which === "strong"
    ? [ctx.g1, ctx.g2].filter((g, i) => (i === 0 ? ctx.w1 : ctx.w2) >= 0.7)
    : which === "mid"
      ? [ctx.g1, ctx.g2, ctx.g3].filter((g, i) => (i === 0 ? ctx.w1 : i === 1 ? ctx.w2 : ctx.w3) >= 0.3)
      : [ctx.g1, ctx.g2];
  const list = pick.length ? pick : [ctx.g1, ctx.g2];
  const seen = [];
  list.forEach((g) => {
    if (!g || seen.includes(g)) return;
    seen.push(g);
  });
  const hint = GOD_HINT[lang] || GOD_HINT.ko;
  return seen.map((g) => {
    const name = lang === "ja" ? (GOD_JA[g] || g) : g;
    return hint[g] ? `${name}(${hint[g]})` : name;
  }).join(lang === "ja" ? "・" : "·");
}

function buildReason(ctx, prof, w, lang) {
  const isJa = lang === "ja";
  const area = GOAL_META[ctx.key].area[lang];
  const best = Math.max(w[ctx.grp1] || 0, w[ctx.grp2] || 0);
  let lead;
  if (best >= 0.7) {
    const g = godsText(ctx, lang, "strong");
    lead = isJa
      ? `2027年 丁未の${g}の気が${area}にそのまま力を貸します`
      : `2027년 丁未의 ${g} 기운이 ${area}에 그대로 힘을 실어요`;
  } else if (best >= 0.3) {
    const g = godsText(ctx, lang, "mid");
    lead = isJa
      ? `2027年の気が${area}を後押しします（${g}の流れ）`
      : `2027년 기운이 ${josa(area, "을/를")} 곁에서 받쳐 줘요 (${g} 흐름)`;
  } else {
    const g = godsText(ctx, lang, "low");
    lead = isJa
      ? `2027年の気は${area}より別のほうへ（丁未は${g}の流れ）`
      : `2027년 기운은 ${area}보다 다른 쪽에 쏠려요 (丁未는 ${g} 흐름)`;
  }

  /* 근거 하나 고르기 — 일지 관계 → 필요한 기운 → 신살 → 과다 기운 순 */
  const items = [];
  const dayRel = ctx.seunRel.details.find((d) => d.pos === "dB");
  if (dayRel) {
    const rw = prof.relW[dayRel.rel];
    if (rw != null && Math.abs(rw) >= 1.0) {
      const moving = ["충", "해", "형"].includes(dayRel.rel);
      if (ctx.key === "love" && rw > 0 && (dayRel.rel === "육합" || dayRel.rel === "삼합" || dayRel.rel === "반합")) {
        items.push({
          pri: 5 + rw * 0.05,
          text: isJa
            ? `未が日支（配偶者宮）と${REL_OBJ.ja[dayRel.rel]}なし、ご縁が結ばれやすい年`
            : `未가 일지(배우자궁)와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 인연이 맺어지기 쉬워요`
        });
      } else if (rw > 0 && !moving) {
        items.push({
          pri: 5 + rw * 0.05,
          text: isJa
            ? `未が日支と${REL_OBJ.ja[dayRel.rel]}なし、人と物事がよく結びつきます`
            : `未가 일지와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 사람과 일이 잘 붙어요`
        });
      } else if (rw > 0 && moving) {
        items.push({
          pri: 4.9,
          text: isJa
            ? `未が日支と${REL_OBJ.ja[dayRel.rel]}なし、動きが出やすい流れです`
            : `未가 일지와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 움직임이 잘 붙어요`
        });
      } else {
        items.push({
          pri: 4.4,
          text: isJa
            ? `ただし未が日支と${REL_OBJ.ja[dayRel.rel]}なし、身近なところから確かめて`
            : `단, 未가 일지와 ${REL_OBJ.ko[dayRel.rel]} 이뤄 가까운 곳부터 한 번 더 챙겨요`
        });
      }
    }
  }
  const hits = ctx.yearEls.filter((el) => ctx.needEls.includes(el));
  if (hits.length) {
    const els = hits.map((el) => EL_READ[lang][el]).join(isJa ? "・" : "·");
    items.push({
      pri: 3.6,
      text: isJa ? `足りなかった${els}の気を補う年` : `모자랐던 ${els} 기운을 채워 주는 해`
    });
  } else if (ctx.counts[prof.keyEl] >= 3) {
    items.push({
      pri: 3.3,
      text: isJa ? `${EL_READ[lang][prof.keyEl]}の気が強めなので、増やすより減らすほうが吉` : `${EL_READ[lang][prof.keyEl]} 기운이 이미 많아 더하기보다 덜어 내는 쪽이 잘 풀려요`
    });
  }
  if (prof.sinsal.includes("study") && (ctx.natalBranches.includes(ctx.munchang) || ctx.natalBranches.includes(ctx.hakdang))) {
    items.push({
      pri: 3.2,
      text: isJa ? "生まれ持つ文昌・学堂で学びの筋がいいほう" : "타고난 문창·학당으로 공부 결이 좋은 편"
    });
  }
  if (prof.sinsal.includes("dohwa") && ctx.natalBranches.includes(ctx.dohwa)) {
    items.push({
      pri: 3.2,
      text: isJa ? "生まれ持つ桃花で人目を引きやすいほう" : "타고난 도화로 눈에 띄기 쉬운 편"
    });
  }
  if (prof.sinsal.includes("hongyeom") && ctx.natalBranches.includes(ctx.hongyeom)) {
    items.push({
      pri: 3.3,
      text: isJa ? "生まれ持つ紅艶で近づくほど惹きつけるほう" : "타고난 홍염(紅艶)으로 가까울수록 매력이 녹아드는 편"
    });
  }
  if (ctx.key === "love" && ctx.yearStem === ctx.combineStem) {
    items.push({
      pri: 5.8,
      text: isJa
        ? `2027年 ${ctx.yearStem}が日干と${STEM_COMBINE[ctx.dayStem]}合 — ご縁が結ばれやすい年`
        : `2027년 ${ctx.yearStem}이 일간과 ${ctx.yearStem}${ctx.dayStem}合을 이뤄 인연의 끈이 맺어지는 해`
    });
  }
  if (ctx.key === "invest") {
    const yh = [ctx.g1, ctx.g2, ctx.g3];
    if (yh.includes("정재")) {
      items.push({
        pri: 3.5,
        text: isJa ? "2027年の正財（こつこつ貯めるお金）が巡る年 — 積立・分散投資と相性がいいほう" : "세운에 정재(꾸준히 모으는 돈)가 들어 적립·분산 투자와 잘 맞는 해"
      });
    } else if ([ctx.grp1, ctx.grp2, ctx.grp3].includes("식상") && [ctx.grp1, ctx.grp2, ctx.grp3].includes("재성")) {
      items.push({
        pri: 3.4,
        text: isJa ? "食傷が財を生む流れ（食傷生財）— 稼いだお金が投資に回りやすいほう" : "식상이 재성을 낳는 식상생재 흐름 — 번 돈을 투자로 이어 가기 좋은 해"
      });
    }
  }
  if (ctx.key === "job") {
    if (ctx.g1 === "상관" || ctx.g1 === "겁재") {
      items.push({
        pri: 3.5,
        text: isJa ? "2027年の天干が傷官・劫財 — 今の枠を破って動きたくなる気運" : "2027년 천간이 상관·겁재 — 지금 틀을 깨고 움직이고 싶어지는 기운"
      });
    } else if (ctx.dayStem === "癸") {
      items.push({
        pri: 3.5,
        text: isJa ? "2027年の天干と日干が丁癸沖 — 職場・肩書きに変化が入りやすい年" : "세운 천간과 일간이 丁癸沖 — 일터·자리에 변화가 들어오기 쉬운 해"
      });
    }
  }
  if (prof.sinsal.includes("yeokma") && ctx.natalBranches.includes(ctx.yeokma)) {
    items.push({
      pri: 3.2,
      text: isJa ? "生まれ持つ駅馬で動きがよくつながるほう" : "타고난 역마로 움직임이 잘 붙는 편"
    });
  }
  if (ctx.key === "travel") {
    const moveEls = (ctx.counts["수"] || 0) + (ctx.counts["목"] || 0);
    items.push({
      pri: moveEls >= 2 ? 3.5 : 3.1,
      text: moveEls >= 2
        ? (isJa ? "水・木の移動の気があり、遠くへ動くほど運が回りやすいほう" : "水·木 이동 기운이 있어 멀리 움직일수록 운이 잘 도는 편")
        : (isJa ? "移動の気は控えめなので、近場から少しずつ遠出を重ねるのが吉" : "이동 기운은 잔잔한 편이라 가까운 곳부터 조금씩 멀리 가는 게 좋아요")
    });
  }
  if (ctx.key === "hobby") {
    const fireN = ctx.counts["화"] || 0;
    items.push({
      pri: fireN >= 2 ? 3.5 : 3.1,
      text: fireN >= 2
        ? (isJa ? "火の気が発散と表現に向くので、発信するほど反応が返りやすいほう" : "火 기운이 발산·표현에 잘 맞아 보여 줄수록 반응이 돌아오기 쉬워요")
        : (isJa ? "発信の気はこれから — 小さな作品をこつこつ続けると火が育つほう" : "발산 기운은 아직 잔잔하니 작은 작품을 꾸준히 올리며 불을 키우는 게 좋아요")
    });
  }
  if (ctx.key === "health") {
    /* 건강·체력 관리 — 비겁(내 몸의 힘·근력·지구력)을 바탕으로 오행 균형(부족한 기운 충족)·형충(무리·과로)을 함께 봄 */
    items.push({
      pri: 5.5,
      text: isJa
        ? "比肩・劫財（体の力・筋力・持久力）が土台 — 足りない気を年が補うので睡眠・検診・体力づくりが効くほう（刑沖・過労は注意）"
        : "비겁(내 몸의 힘·근력·지구력)이 바탕 — 모자란 기운을 해가 채워 주니 수면·검진·체력 루틴이 잘 먹혀요 (형충·과로 주의)"
    });
  }
  if (ctx.key === "diet") {
    /* 다이어트·몸매관리 — 식상(표현·배출·절제)과 체지방·몸매 라인 */
    items.push({
      pri: 5.5,
      text: isJa
        ? "体脂肪とボディラインは断食より規則的な食事と排出のリズムで落ちるほう（食傷の表現・排出・節制）"
        : "체지방·몸매 라인은 굶기보다 규칙적인 식사·배출 리듬에서 빠져요 (식상의 표현·배출·절제)"
    });
  }
  if (prof.heat && (ctx.counts["화"] + ctx.counts["토"]) >= 4) {
    items.push({
      pri: 3.3,
      text: isJa ? "ただし火・土が強めなので、減らして休むのが吉" : "다만 火·土가 넘쳐 덜어 내고 쉬어 가야 해요"
    });
  }
  items.sort((a, b) => b.pri - a.pri);
  const ev = items.length ? items[0].text : (isJa ? "命式と大きくぶつからず穏やかに流れるほう" : "원국과 크게 부딪히지 않고 잔잔히 흐르는 편");
  return `${lead} — ${ev}`;
}

/* ---------- 6) 달 표기 ---------- */
function monthRange(list, lang) {
  const ms = [...new Set(list)].sort((a, b) => a - b);
  if (!ms.length) return "";
  const unit = lang === "ja" ? "月" : "월";
  if (ms.length === 1) return `${ms[0]}${unit}`;
  if (ms.length === 2 && ms[1] - ms[0] === 1) return lang === "ja" ? `${ms[0]}〜${ms[1]}月` : `${ms[0]}~${ms[1]}월`;
  return ms.map((m) => `${m}${unit}`).join(lang === "ja" ? "・" : "·");
}

/* ---------- 7) 목표 하나 점수 계산 ---------- */
const MULT_HALF = 3.4;

function scoreGoal(key, ctx, lang) {
  const prof = profileOf(key, ctx.gender, ctx.natal);
  const meta = GOAL_META[key];
  const w = prof.w;
  const isJa = lang === "ja";

  /* 연 단위 보정 — 2027 丁未(丁·未 본기 己·未 중기 乙) */
  let yearAdj = 0;
  yearAdj += (w[ctx.grp1] || 0) * 6;
  yearAdj += (w[ctx.grp2] || 0) * 6;
  yearAdj += (w[ctx.grp3] || 0) * 2;
  for (const el of ctx.yearEls) {
    if (ctx.needEls.includes(el)) yearAdj += el === prof.keyEl ? 4 : 2;
    else if (el === prof.keyEl && ctx.counts[el] >= 3) yearAdj -= 3;
  }
  if (prof.heat && (ctx.counts["화"] + ctx.counts["토"]) >= 4) yearAdj -= 5;
  yearAdj += ctx.seunRel.pts;
  if (prof.sinsal.includes("study")) {
    if (ctx.natalBranches.includes(ctx.munchang)) yearAdj += 3;
    if (ctx.natalBranches.includes(ctx.hakdang)) yearAdj += 2;
  }
  if (prof.sinsal.includes("yeokma") && ctx.natalBranches.includes(ctx.yeokma)) yearAdj += 2;
  if (prof.sinsal.includes("dohwa") && ctx.natalBranches.includes(ctx.dohwa)) yearAdj += 3;
  if (prof.sinsal.includes("hongyeom") && ctx.natalBranches.includes(ctx.hongyeom)) yearAdj += 3;
  /* 이직 — 타고난 역마(이동) + 세운 천간이 일간의 상관·겁재이거나 丁癸沖이면 기존 틀을 깨는 변화 신호
   *      + 월지(일터·사회적 자리)가 세운 未와 충·형·합으로 동하는 변화 신호 */
  if (key === "job") {
    if (ctx.natalBranches.includes(ctx.yeokma)) yearAdj += 1;
    if (ctx.g1 === "상관" || ctx.g1 === "겁재") yearAdj += 1.5;
    if (ctx.dayStem === "癸") yearAdj += 1.5;   /* 丁癸沖 — 세운 천간이 일간을 치는 변화 */
    if (ctx.palja.mB) {
      const mRel = branchRel("未", ctx.palja.mB, ctx.natalBranches);
      if (mRel === "충" || mRel === "형") yearAdj += 1.5;
      else if (mRel === "육합" || mRel === "반합" || mRel === "삼합") yearAdj += 0.8;
    }
  }
  /* 연애 — 세운 천간 丁이 일간과 合(丁壬合 등)하면 인연·결합의 기운 */
  if (key === "love" && ctx.yearStem === ctx.combineStem) yearAdj += 4;
  /* 주식·투자 — 적립식 투자는 정재(꾸준히 모으는 돈)·식상생재(생산이 재물을 낳는 흐름)에 반응 */
  if (key === "invest") {
    if ([ctx.g1, ctx.g2, ctx.g3].includes("정재")) yearAdj += 2.5;
    const hasSik = [ctx.grp1, ctx.grp2, ctx.grp3].includes("식상");
    const hasJae = [ctx.grp1, ctx.grp2, ctx.grp3].includes("재성");
    if (hasSik && hasJae) yearAdj += 1.5;
  }

  /* 월별 적합도 — 상반기 1~6월 / 하반기 7~12월
   * 월별 합·충·형·해는 '어느 달이 좋은지'를 가르는 시점 신호다.
   * 목표별 관계 가중치의 12개월 평균을 빼고, 모든 목표 공통의 기본 관계 기운(ctx.relNeutral)만 깔아서
   * 어느 목표든 '충·형이 있어서', '합이 있어서' 식의 상시 가점이 구조적으로 쏠리지 않게 한다. */
  const relPts = ctx.months.map((m) => relationPoints(ctx, m.zhi, prof.relW).pts);
  const relBase = relPts.reduce((s, v) => s + v, 0) / relPts.length;
  const fits = ctx.months.map((m, mi) => {
    let e = 0;
    e += (w[m.ganGroup] || 0) * 2.4;
    e += (w[m.zhiGroup] || 0) * 3.0;
    const zel = m.zhiEl;
    if (ctx.needEls.includes(zel)) e += zel === prof.keyEl ? 1.8 : 0.7;
    if (zel === prof.keyEl && ctx.counts[zel] >= 3) e -= 1.0;
    e += (relPts[mi] - relBase) + ctx.relNeutral;
    if (prof.sinsal.includes("study")) {
      if (m.zhi === ctx.munchang) e += 2.5;
      if (m.zhi === ctx.hakdang) e += 1.5;
    }
    if (prof.sinsal.includes("yeokma") && m.zhi === ctx.yeokma) e += 2.0;
    if (prof.sinsal.includes("dohwa") && m.zhi === ctx.dohwa) e += 2.5;
    if (prof.sinsal.includes("hongyeom") && m.zhi === ctx.hongyeom) e += 2.0;
    if (key === "love" && m.gan === ctx.combineStem) e += 2.0;
    return { month: m.month, pillar: m.pillar, fit: e };
  });
  const h1Fits = fits.filter((f) => f.month <= 6);
  const h2Fits = fits.filter((f) => f.month >= 7);
  const avg = (arr) => arr.reduce((s, f) => s + f.fit, 0) / (arr.length || 1);
  const mean1 = avg(h1Fits), mean2 = avg(h2Fits);
  const core = 50 + yearAdj;
  const h1 = clamp(Math.round(core + mean1 * MULT_HALF), 12, 96);
  const h2 = clamp(Math.round(core + mean2 * MULT_HALF), 12, 96);
  const score = clamp(Math.round(core + ((mean1 + mean2) / 2) * MULT_HALF), 12, 96);

  /* 타이밍 태그 */
  let timing;
  if (score < 55) timing = "prepare";
  else if (h1 - h2 >= 5) timing = "h1";
  else if (h2 - h1 >= 5) timing = "h2";
  else timing = "year";

  const topOf = (arr, n) => [...arr].sort((a, b) => b.fit - a.fit || a.month - b.month).slice(0, n).sort((a, b) => a.month - b.month);
  const bestH1 = topOf(h1Fits, 1)[0];
  const bestH2 = topOf(h2Fits, 1)[0];
  const focusMonths = timing === "h1" ? topOf(h1Fits, 2)
    : timing === "h2" ? topOf(h2Fits, 2)
    : timing === "prepare" ? topOf(fits, 1)
    : topOf(fits, 2);
  const rangeLabel = monthRange(focusMonths.map((f) => f.month), lang);

  /* 추천 목표 문장 · 반기별 액션 */
  const tail = meta.sentenceTail[lang];
  let goalSentence;
  if (timing === "prepare") {
    goalSentence = isJa
      ? `${rangeLabel}は軽く準備だけ — ${tail}`
      : `${rangeLabel}에 준비만 가볍게 — ${tail}`;
  } else {
    goalSentence = isJa ? `${rangeLabel}に${tail}` : `${rangeLabel}에 ${tail}`;
  }
  const h1Action = isJa
    ? `${bestH1.month}月、${meta.halfAction.h1.ja}`
    : `${bestH1.month}월, ${meta.halfAction.h1.ko}`;
  const h2Action = isJa
    ? `${bestH2.month}月、${meta.halfAction.h2.ja}`
    : `${bestH2.month}월, ${meta.halfAction.h2.ko}`;

  const reason = buildReason(ctx, prof, w, lang);
  const share1 = Math.round((h1 / (h1 + h2)) * 100);

  /* 개운법 — 부족한 기운(용신)과 목표 성격을 맞물린 실천 팁 · 8위 면죄부 */
  const boostEl = ctx.yongEl;
  const boost = { el: boostEl, elLabel: BOOST_EL_LABEL[lang][boostEl], text: BOOST_TIP[key][boostEl][lang] };
  const skipLine = SKIP_LINE[key][lang];

  const chipLine = isJa
    ? `${WHEN_ADVERB[timing].ja}【${meta.title.ja}】${meta.chipVerb.ja}`
    : `${WHEN_ADVERB[timing].ko} [${meta.title.ko}] ${meta.chipVerb.ko}`;

  return {
    key,
    icon: meta.icon,
    title: meta.title[lang],
    score,
    h1, h2,
    h1Share: share1,
    timing,
    timingLabel: TIMING_LABEL[timing][lang],
    reason,
    goalSentence,
    trap: meta.trap[lang],
    h1Action, h2Action,
    bestMonths: { h1: bestH1.month, h2: bestH2.month, focus: focusMonths.map((f) => f.month) },
    boost, skipLine,
    chipLine
  };
}

/* ---------- 8) 메인 ---------- */
export function buildGoals2027(opts = {}) {
  const palja = opts.palja;
  const lang = opts.lang === "ja" ? "ja" : "ko";
  const gender = opts.gender === "female" ? "female" : "male";
  const name = String(opts.name || "").slice(0, 20).trim();
  if (!palja || !palja.dS) throw new Error("원국이 없어요.");
  const isJa = lang === "ja";
  const natal = analyzeNatal(palja);

  const g1 = exactTenGod(natal.dayStem, "丁");                 /* 세운 천간 丁 */
  const g2 = exactTenGod(natal.dayStem, BRANCH_MAIN["未"]);    /* 未 본기 己 */
  const g3 = exactTenGod(natal.dayStem, "乙");                 /* 未 중기 乙 */
  const grp1 = groupOf(g1), grp2 = groupOf(g2), grp3 = groupOf(g3);

  const natalBranches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(Boolean);
  const dayGroup = triGroup(palja.dB) || "수";

  const months = getMonthPillars2027().map((m) => {
    const ganGod = exactTenGod(natal.dayStem, m.gan);
    const zhiGod = exactTenGod(natal.dayStem, BRANCH_MAIN[m.zhi]);
    return {
      month: m.month, gan: m.gan, zhi: m.zhi, pillar: m.pillar,
      ganGod, zhiGod, ganGroup: groupOf(ganGod), zhiGroup: groupOf(zhiGod),
      zhiEl: EL[m.zhi], ganEl: EL[m.gan]
    };
  });

  const baseCtx = {
    palja, gender, natal, g1, g2, g3, grp1, grp2, grp3,
    w1: 0, w2: 0, w3: 0,
    natalBranches, months,
    needEls: natal.needEls, yongEl: natal.yongEl, counts: natal.counts,
    yearEls: ["화", "토"],
    yearStem: "丁", dayStem: natal.dayStem,
    munchang: MUNCHANG[natal.dayStem], hakdang: HAKDANG[natal.dayStem],
    yeokma: YEOKMA_BY_GROUP[dayGroup], dohwa: DOHWA_BY_GROUP[dayGroup],
    hongyeom: HONGYEOM_BY_STEM[natal.dayStem], combineStem: STEM_COMBINE[natal.dayStem]
  };
  /* 모든 목표 공통의 기본 관계 기운 — BASE_REL 가중치의 12개월 평균 (한 해에 깔린 합·충·형·해의 기본량) */
  const neutralPts = months.map((m) => relationPoints(baseCtx, m.zhi, BASE_REL).pts);
  baseCtx.relNeutral = neutralPts.reduce((s, v) => s + v, 0) / neutralPts.length;

  const goals = GOAL_ORDER.map((key) => {
    const prof = profileOf(key, gender, natal);
    const w = prof.w;
    const ctx = {
      ...baseCtx, key, w,
      w1: w[grp1] || 0, w2: w[grp2] || 0, w3: w[grp3] || 0,
      seunRel: relationPoints(baseCtx, "未", prof.relW)
    };
    return scoreGoal(key, ctx, lang);
  });

  const sorted = [...goals].sort((a, b) => b.score - a.score || GOAL_ORDER.indexOf(a.key) - GOAL_ORDER.indexOf(b.key));
  const top3 = sorted.slice(0, 3).map((g, i) => ({ ...g, rank: i + 1 }));
  const n = sorted.length;
  /* 점수 정렬 결과의 하위 3개 그대로 — 6·7·8위 */
  const worst3 = sorted.slice(-3).map((g, i) => ({ ...g, rank: n - 2 + i }));
  const last = sorted[n - 1];

  const meLine = isJa
    ? `${name ? name + "さん · " : ""}四柱 ${paljaString(palja)} · 日干 ${natal.dayStem}（${EL_READ.ja[natal.dayEl]}）`
    : `${name ? name + " 님 · " : ""}사주 ${paljaString(palja)} · 일간 ${natal.dayStem}(${natal.dayEl})`;

  const declareLines = top3.map((g) => isJa
    ? `${g.rank}位 · ${g.chipLine}（${g.score}点・${g.timingLabel}）`
    : `${g.rank}순위 · ${g.chipLine} (${g.score}점 · ${g.timingLabel})`);
  const worstLines = worst3.map((g) => {
    const isLast = g.key === last.key;
    const head = isJa
      ? `${g.rank}位 · ${g.icon} ${g.title}（${g.score}点）`
      : `${g.rank}순위 · ${g.icon} ${g.title} (${g.score}점)`;
    const skipTag = isLast ? (isJa ? " — 🙅 今年はやらなくてOKの1位" : " — 🙅 올해 안 해도 되는 1순위") : "";
    const why = isJa ? `注意: ${g.trap}` : `주의: ${g.trap}`;
    const boost = `🍀 ${g.boost.elLabel}: ${g.boost.text}`;
    const skipLine = isLast ? (isJa ? ` / 「${g.skipLine}」` : ` / “${g.skipLine}”`) : "";
    return `${head}${skipTag} / ${why} / ${boost}${skipLine}`;
  });
  const declaration = isJa
    ? [
        `${name ? name + "さんの" : ""}2027年 目標 — 四柱で先に見る反則プラン`,
        "【意思があれば叶えやすい目標 TOP 3】",
        ...declareLines,
        "【いつもより努力が必要な目標 WORST 3】",
        ...worstLines
      ].join("\n")
    : [
        `${name ? name + " 님의 " : ""}2027 목표 — 사주로 미리 보는 반칙 설계`,
        "[의지만 있으면 이룰 수 있는 목표 TOP 3]",
        ...declareLines,
        "[평소보다 노력이 더 필요한 목표 WORST 3]",
        ...worstLines
      ].join("\n");

  return {
    lang, gender, name,
    meLine,
    natal: {
      paljaStr: paljaString(palja), dayStem: natal.dayStem, dayEl: natal.dayEl,
      counts: natal.counts, singang: natal.singang, yongEl: natal.yongEl, needEls: natal.needEls
    },
    seun: { pillar: "丁未", g1, g2, g3, grp1, grp2, grp3 },
    months,
    goals,
    sorted,
    top3,
    worst3,
    skip: { key: last.key, icon: last.icon, title: last.title, score: last.score, line: last.skipLine },
    declaration
  };
}

/* 페이지 밖에서도 검증할 수 있게 내보낸다 */
export { paljaFromBirth, paljaString, paljaFromString };
export const __internals = { GOAL_META, TIMING_LABEL, GOAL_ORDER, BOOST_EL_LABEL, BOOST_TIP, SKIP_LINE, profileOf, branchRel, groupOf, MUNCHANG, HAKDANG, YEOKMA_BY_GROUP, DOHWA_BY_GROUP, HONGYEOM_BY_STEM, STEM_COMBINE, round1 };
