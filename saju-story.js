/* ============================================================
 * 사주매치 · 📜 내 사주 스토리텔링 요약 엔진 + 렌더 (#fortune) (v1)
 *  - ① 일주(60갑자) × 주력 십성 무리 → 고유 별명 + 한 줄 비유 + 3단 해시태그
 *  - ② 같은 조합을 타고난 사람: 귀격 점수·조합 희소성·귀격 구조 세 지표 + 정규분포 종 곡선(핀은 조합 희소성 기준). 세 기준(score≥85, n≤7, S≥12) 중 하나라도 넘으면 '귀한 사주입니다' + 이유 문장
 *  - ③ 이 사주의 모순 세 가지
 *  - ④ 핵심 요약 미니 카드 3종 — 내 사주 핵심 기운·신살(네 기둥 미니표 + 살 뜻풀이) · 돈 자리 · 채울 기운(용신)·조심할 기운(기신)
 *  - ⑤ 내 사주의 숙제 3+3 — 1~3번 바로, 4~6번은 접힘/미리보기
 *      · SAJU_MONETIZATION.sections.story (기본 free) 가 ad/ad_preview/paid 로 바뀌면
 *        4~6번을 같은 잠금 미리보기 + 해금 버튼(requestNobleUnlock)으로 자동 전환한다.
 *  - 같은 사주 → 항상 같은 문구(난수 없음). AI·인공지능 표현 없음.
 *  - 오행 정통 색: 목 초록 · 화 빨강 · 토 황토 · 금 흰색(테두리) · 수 검정
 *  - 기둥 순서: 시주 · 일주 · 월주 · 년주
 * ============================================================ */

import {
  ELEMENTS, ELEMENTS_KR, EL_INDEX, ELEMENT_HAN, GEN_NEXT, CTRL_NEXT, TEN_GODS_MAP,
  JIJANGGAN, NOBLE_COMBO_PM, YUKHAP_PAIRS, CHUNG_PAIRS, PA_PAIRS, HAE_PAIRS
} from "./saju-noble-data.js?v=5";
import { SINSAL_INFO } from "./manseryeok/manseryeok-data.js";
import { describePalja, computeStrength, computeYongsin } from "./manseryeok/manseryeok-calc.js";
import { getSectionMode, isSectionUnlocked, requestNobleUnlock } from "./saju-noble.js?v=10";

const GROUP_ORDER = ["비겁", "식상", "재성", "관성", "인성"];
const EL_CLASS = { "목": "wood", "화": "fire", "토": "earth", "금": "metal", "수": "water" };
const EL_COLOR_DIR = {
  "목": { color: "초록", dir: "동쪽" },
  "화": { color: "빨강", dir: "남쪽" },
  "토": { color: "황토", dir: "중앙" },
  "금": { color: "흰색", dir: "서쪽" },
  "수": { color: "검정", dir: "북쪽" }
};

/* ------------------------------------------------------------
 * 1) 60갑자 일주 별명 + 일간 겉모습
 * ------------------------------------------------------------ */
const ILJU_NICK = {
  "甲子": "곧은 샘가 나무", "乙丑": "얼어붙은 논가 덩굴", "丙寅": "새벽 숲의 태양", "丁卯": "봄 들판의 촛불",
  "戊辰": "안개 낀 큰 산", "己巳": "한낮 화로의 논밭", "庚午": "한낮의 벼린 칼", "辛未": "여름 밭의 보석",
  "壬申": "가을 바람의 큰 강", "癸酉": "달빛 정원의 샘물", "甲戌": "저녁 언덕의 나무", "乙亥": "깊은 강가 덩굴",
  "丙子": "샘가의 태양", "丁丑": "얼어붙은 논가 촛불", "戊寅": "새벽 숲의 큰 산", "己卯": "봄 들판의 논밭",
  "庚辰": "안개 낀 칼", "辛巳": "한낮 화로의 보석", "壬午": "한낮의 큰 강", "癸未": "여름 밭의 샘물",
  "甲申": "가을 바람의 나무", "乙酉": "달빛 정원의 덩굴", "丙戌": "저녁 언덕의 태양", "丁亥": "깊은 강가 촛불",
  "戊子": "샘가의 큰 산", "己丑": "얼어붙은 논밭", "庚寅": "새벽 숲의 벼린 칼", "辛卯": "봄 들판의 보석",
  "壬辰": "안개 낀 큰 강", "癸巳": "한낮 화로의 샘물", "甲午": "한낮의 나무", "乙未": "여름 밭의 덩굴",
  "丙申": "가을 바람의 태양", "丁酉": "달빛 정원의 촛불", "戊戌": "저녁 언덕의 큰 산", "己亥": "깊은 강가 논밭",
  "庚子": "샘가의 벼린 칼", "辛丑": "얼어붙은 논가 보석", "壬寅": "새벽 숲의 큰 강", "癸卯": "봄 들판의 샘물",
  "甲辰": "안개 낀 나무", "乙巳": "한낮 화로의 덩굴", "丙午": "한낮의 태양", "丁未": "여름 밭의 촛불",
  "戊申": "가을 바람의 큰 산", "己酉": "달빛 정원의 논밭", "庚戌": "저녁 언덕의 벼린 칼", "辛亥": "깊은 강가 보석",
  "壬子": "샘가의 큰 강", "癸丑": "얼어붙은 논가 샘물", "甲寅": "새벽 숲의 나무", "乙卯": "봄 들판의 덩굴",
  "丙辰": "안개 낀 태양", "丁巳": "한낮 화로의 촛불", "戊午": "한낮의 큰 산", "己未": "여름 밭의 기름진 흙",
  "庚申": "가을 바람의 벼린 칼", "辛酉": "달빛 정원의 보석", "壬戌": "저녁 언덕의 큰 강", "癸亥": "깊은 강가 샘물"
};

const STEM_OUTER = {
  "甲": "곧게 선 큰 나무", "乙": "바람에 휘어지는 덩굴", "丙": "환하게 타오르는 태양", "丁": "작지만 꺼지지 않는 촛불",
  "戊": "우뚝 선 큰 산", "己": "기름진 논밭", "庚": "벼려 세운 단단한 칼", "辛": "빛나는 보석",
  "壬": "막힘없이 흐르는 큰 강", "癸": "맑게 고인 샘물"
};

const STEM_CONTRA = {
  "甲": "곧게 자라는데 휘어야 할 때가 더 힘들다",
  "乙": "부드럽게 휘는데 속은 누구보다 단단하다",
  "丙": "환하게 웃는데 감정 소모가 심하다",
  "丁": "작은 불인데 한번 옮기면 꺼지질 않는다",
  "戊": "묵묵한 산인데 속으론 생각이 구름처럼 많다",
  "己": "다 받아 주는데 정작 내 몫은 자꾸 밀린다",
  "庚": "결단은 칼 같은데 뒤끝은 칼보다 길다",
  "辛": "반짝이는 보석인데 흠집에 누구보다 예민하다",
  "壬": "넓은 강인데 정작 내 방향은 자주 잃는다",
  "癸": "조용한 샘물인데 한번 마르면 누구보다 냉정하다"
};

/* ------------------------------------------------------------
 * 2) 십성 무리 5종 — 속모습 비유 · 모순 후보 · 제일 싫은 말/듣고 싶은 말
 * ------------------------------------------------------------ */
const GROUP_INFO = {
  "비겁": {
    label: "비겁 쏠림",
    inner: {
      "목": "속엔 또 다른 나무가 나란히 서 있는", "화": "속엔 꺼지지 않는 불씨가 하나 더 타오르는",
      "토": "속엔 산 뒤에 또 다른 산이 겹쳐 있는", "금": "속엔 단단한 쇠가 뼛속까지 박혀 있는",
      "수": "속엔 큰 바다가 하나 더 고여 있는"
    },
    contra: ["혼자가 편한데 사람이 모인다", "고집 센데 정작 남 말은 잘 듣는다", "이기려고 달리다 보면 정작 내 편이 없다"],
    issue: "혼자서도 굴러가지만, 나눠 줄 한 명이 있으면 더 멀리 간다.",
    worst: "네가 좀 양보해", best: "너 아니면 누가 해"
  },
  "식상": {
    label: "식상 쏠림",
    inner: {
      "목": "속엔 새 가지와 잎이 계속 뻗어 나가는", "화": "속엔 꽃과 열매가 계속 피어나는",
      "토": "속엔 온기와 흙이 번져 나가는", "금": "속엔 금을 캐내는 손이 놀고 있는",
      "수": "속엔 샘물이 콸콸 솟아나오는"
    },
    contra: ["조용한데 눈에 띈다", "웃으면서 팩트 폭격한다", "표현 하나는 잘하는데 정작 속마음은 숨긴다"],
    issue: "표현이 넘쳐 탈도 많다 — 말하기 전에 한 번 쓰면 오해가 준다.",
    worst: "말 좀 줄여", best: "네가 말하면 듣게 돼"
  },
  "재성": {
    label: "재성 쏠림",
    inner: {
      "목": "속엔 기름진 흙밭이 펼쳐진", "화": "속엔 단단한 쇠가 아래를 받쳐진",
      "토": "속엔 큰 물길이 아래로 흐르는", "금": "속엔 푸른 숲이 우거진",
      "수": "속엔 불씨가 은근히 타오르는"
    },
    contra: ["돈엔 무심한 척하면서 제일 먼저 계산한다", "꼼꼼한데 큰돈 앞에선 과감해진다", "사람은 좋은데 손익은 분명히 따진다"],
    issue: "머릿속 계산기가 늘 켜져 있다 — 쉬는 날은 꺼 두어도 된다.",
    worst: "돈 얘기 그만해", best: "역시 센스 있잖아"
  },
  "관성": {
    label: "관성 쏠림",
    inner: {
      "목": "속엔 단단한 쇠기둥이 등 뒤에 세워진", "화": "속엔 깊은 물이 흐르는",
      "토": "속엔 푸른 숲이 우거진", "금": "속엔 불씨가 타오르는",
      "수": "속엔 두터운 흙이 받쳐 주는"
    },
    contra: ["규칙을 지키는데 틀에 갇히긴 싫다", "평소엔 반듯한데 선을 넘으면 단호해진다", "책임감은 강한데 혼자 다 짊어진다"],
    issue: "책임을 다 감으려다 몸이 먼저 지친다 — 남에게 넘기는 연습도 실력이다.",
    worst: "그건 규칙 위반이야", best: "믿음직해서 맡기고 싶어"
  },
  "인성": {
    label: "인성 쏠림",
    inner: {
      "목": "속엔 푸른 숲이 우거진", "화": "속엔 타오르는 화로가 있는",
      "토": "속엔 기름진 흙이 두터운", "금": "속엔 단단한 쇠가 뼈처럼 받쳐 주는",
      "수": "속엔 마르지 않는 물줄기가 흐르는"
    },
    contra: ["생각은 많은데 막상 시작은 늦다", "남의 말은 잘 들어주는데 정작 내 얘기는 안 한다", "다정한데 한번 닫히면 끝까지 안 열린다"],
    issue: "생각이 많은데 막상 시작이 늦다 — 일단 작게라도 시작하면 끝이 보인다.",
    worst: "생각만 하고 있잖아", best: "네가 있어서 마음이 놓여"
  }
};

/* ------------------------------------------------------------
 * 3) 신살 — 우선순위 · 짧은 라벨 · 한 줄 비유 · 모순 · 겹침 숙제
 * ------------------------------------------------------------ */
const SINSAL_PRIORITY = [
  "dohwa", "cheoneul", "gwimun", "hyeonchim", "cheonmun", "hongyeom", "yeokma",
  "hwagae", "jangseong", "munchang", "geumnyeo", "amrok", "yangin", "goegang",
  "baekho", "cheondeok", "woldeok", "hakdang", "mungok", "cheonui", "banan",
  "wonjin", "cheonra", "cheonsal", "mangsin", "jisal", "wolsal", "geopsal",
  "jaesal", "yukhae", "gosin", "gwasuk"
];

const SINSAL_SHORT = {
  dohwa: "도화", cheoneul: "천을", gwimun: "귀문", hyeonchim: "현침", cheonmun: "천문",
  hongyeom: "홍염", yeokma: "역마", hwagae: "화개", jangseong: "장성", munchang: "문창",
  geumnyeo: "금여", amrok: "암록", yangin: "양인", goegang: "괴강", baekho: "백호",
  cheondeok: "천덕", woldeok: "월덕", hakdang: "학당", mungok: "문곡", cheonui: "천의",
  banan: "반안", wonjin: "원진", cheonra: "천라", cheonsal: "천살", mangsin: "망신",
  jisal: "지살", wolsal: "월살", geopsal: "겁살", jaesal: "재살", yukhae: "육해",
  gosin: "고신", gwasuk: "과숙"
};

/* 기둥에 표시되는 살 배지의 한 줄 뜻풀이 — SINSAL_PRIORITY 32종 전부 커버 */
const SINSAL_MEANING = {
  dohwa: "가만히 있어도 눈에 띄는 매력·인기",
  cheoneul: "막힐 때 누가 손을 내미는 귀인복",
  gwimun: "촉이 좋은 직감 — 생각이 많아지기 쉬움",
  hyeonchim: "콕 집어 말하는 분석력·언변·손재주",
  cheonmun: "남다른 아이디어·통찰·철학적 감각",
  hongyeom: "무심한 척해도 시선을 끄는 은근한 매력",
  yeokma: "자꾸 밖으로 나가는 활동성·이동운",
  hwagae: "혼자만의 세계가 깊은 예술·집중 기운",
  jangseong: "판을 잡으면 밀고 나가는 리더십",
  munchang: "글과 말로 빛나는 표현력·학문운",
  geumnyeo: "곳간이 넉넉해지는 귀한 재물·복",
  amrok: "티 안 나게 채워지는 숨은 돈·귀인복",
  yangin: "평소엔 온순, 선을 넘으면 단호한 결단력",
  goegang: "한번 결심하면 뒤가 없는 추진력",
  baekho: "강단 있는 기세 — 크게 치고 나가는 힘",
  cheondeok: "어려울 때 하늘이 봐 주는 위기 돌파복",
  woldeok: "사람들이 은근히 도와주는 인덕",
  hakdang: "배운 것을 오래 남기는 공부·자격운",
  mungok: "말보다 글로 감동을 주는 글재주·감성",
  cheonui: "아픈 곳을 먼저 알아채는 돌봄·치유",
  banan: "한 자리에서 품격 있게 자리를 잡는 안정운",
  wonjin: "가까울수록 더 아끼고 부딪히는 애증",
  cheonra: "테두리 안에서 오히려 힘이 나는 규율운",
  cheonsal: "하늘이 막아도 밀고 나가는 끈기",
  mangsin: "실수 하나가 오래 남는 말조심",
  jisal: "발밑에서 기회가 열리는 이동·새 출발",
  wolsal: "힘든 시기를 혼자 견디는 인내·내실",
  geopsal: "갑작스러운 변화·위기를 견디는 힘",
  jaesal: "다툼·사고를 조심해야 하는 살",
  yukhae: "인연의 엇갈림 — 건강·관계를 챙길 살",
  gosin: "혼자만의 시간이 필요한 독립·고독",
  gwasuk: "혼자만의 자리를 지키는 절제·독립"
};

const SINSAL_LINE = {
  dohwa: "도화가 {p}에 피어 — 가만히 있어도 눈에 띄는 사람",
  cheoneul: "천을귀인이 {p}에 앉아 — 막히면 누가 손을 내미는 사람",
  gwimun: "귀문이 {p}에 열려 — 남의 마음이 먼저 읽히는 사람",
  hyeonchim: "현침이 {p}에 꽂혀 — 말끝이 바늘처럼 예리한 사람",
  cheonmun: "천문이 {p}에 열려 — 밤하늘 같은 상상이 많은 사람",
  hongyeom: "홍염이 {p}에 번져 — 무심한 척해도 시선을 끄는 사람",
  yeokma: "역마가 {p}에 올라 — 가만히 있으면 다리가 근질거리는 사람",
  hwagae: "화개가 {p}에 앉아 — 혼자만 아는 세계가 깊은 사람",
  jangseong: "장성이 {p}에 서서 — 판을 잡으면 끝까지 끌고 가는 사람",
  munchang: "문창이 {p}에 빛나 — 글과 말로 사람을 살리는 사람",
  geumnyeo: "금여록이 {p}에 놓여 — 곳간이 넉넉한 사람",
  amrok: "암록이 {p}에 숨어 — 드러내지 않고 뒤에서 다 챙기는 사람",
  yangin: "양인이 {p}에 서려 — 평소엔 온순한데 선을 넘으면 단호한 사람",
  goegang: "괴강이 {p}에 뻗어 — 한번 결심하면 뒤가 없는 사람",
  baekho: "백호가 {p}에 포효해 — 강단 있는데 가까운 사람에게 약한 사람",
  cheondeok: "천덕이 {p}에 내려 — 어려울 때 하늘이 한 번 봐 주는 사람",
  woldeok: "월덕이 {p}에 내려 — 사람들이 은근히 도와주는 사람",
  hakdang: "학당이 {p}에 앉아 — 배운 것을 오래 남기는 사람",
  mungok: "문곡이 {p}에 어려 — 말보다 글로 감동을 주는 사람",
  cheonui: "천의가 {p}에 붙어 — 아픈 곳을 먼저 알아채는 사람",
  banan: "반안이 {p}에 놓여 — 편히 앉으려 해도 자존심이 허락 않는 사람",
  wonjin: "원진이 {p}에 얽혀 — 가까울수록 더 아끼고 더 부딪히는 사람",
  cheonsal: "천살이 {p}에 걸려 — 하늘이 막는 곳을 자꾸 밀어붙이는 사람",
  mangsin: "망신이 {p}에 스쳐 — 실수 하나가 오래 기억에 남는 사람"
};

const SINSAL_CONTRA = {
  dohwa: "조용히 있는데 눈에 띈다",
  cheoneul: "운은 좋은데 정작 스스로를 못 믿는다",
  gwimun: "평소엔 멀쩡한데 한번 꽂히면 끝까지 판다",
  hyeonchim: "말은 부드러운데 한마디가 바늘처럼 꽂힌다",
  cheonmun: "현실은 밍밍한데 머릿속은 밤마다 드라마다",
  hongyeom: "무심한 척하는데 시선은 다 끌고 있다",
  yeokma: "가만히 있고 싶은데 자꾸 발이 밖으로 나간다",
  hwagae: "사람들 속에 있어도 혼자만의 방에 있다",
  jangseong: "리더를 맡는데 끝까지 책임지느라 혼자 지친다",
  munchang: "글은 술술 나오는데 말로는 다 못 꺼낸다",
  geumnyeo: "귀한 대접은 좋은데 베풀어야 할 때 셈이 난다",
  amrok: "드러내지 않는데 뒤에서는 다 챙겨 놓는다",
  yangin: "평소엔 온순한데 선을 넘으면 뒤가 없다",
  goegang: "강한데 혼자 있을 때 제일 약하다",
  baekho: "강단 있는데 가까운 사람에게만 상처를 준다",
  cheondeok: "남은 잘 도와주는데 정작 내 일은 뒤로 밀린다",
  woldeok: "사람들은 도와주는데 정작 나는 고맙단 말을 못 한다",
  hakdang: "배우는 건 좋아하는데 시험엔 영 약하다",
  mungok: "말은 적은데 글로는 다정하다",
  cheonui: "남의 아픔은 잘 봐주는데 내 아픔은 모른 척한다",
  banan: "편하게 있고 싶은데 자존심이 허락을 안 한다",
  wonjin: "가까울수록 더 아끼고 더 부딪힌다",
  cheonsal: "하늘이 막아 주는 곳을 자꾸 밀어붙인다",
  mangsin: "실수 하나가 오래 기억에 남는다",
  gosin: "혼자가 편한데 외로움은 못 참는다",
  gwasuk: "다 챙겨 주는데 정작 내 몫은 자꾸 밀린다"
};

const SINSAL_OVERLAP_DESC = {
  dohwa: "눈에 띄는 자리가 많다 — 사람을 가려야 기운이 새지 않는다.",
  hongyeom: "시선이 따라붙는다 — 호의와 관심을 구분하면 피곤이 준다.",
  gwimun: "한번 꽂히면 끝까지 판다 — 그 집중을 일에 쓰면 무기다.",
  hyeonchim: "하는 말이 뾰족해질 수 있다 — 부드러운 한마디를 앞세우자.",
  cheonmun: "밤상상이 길어진다 — 떠오른 아이디어는 바로 메모해 둔다.",
  yeokma: "이동이 잦다 — 떠나는 날과 돌아오는 날을 정해 두면 덜 흔들린다.",
  hwagae: "혼자 파고드는 힘이 강하다 — 고립이 아니라 리셋으로 쓴다.",
  jangseong: "책임이 몰린다 — 다 혼자 하지 말고 나눠 맡긴다.",
  munchang: "생각이 글로 먼저 나온다 — 말로도 한 번 꺼내 보자.",
  amrok: "숨은 복이 여러 곳에 깔려 있다 — 내 것을 당당히 챙겨도 된다.",
  cheoneul: "귀인이 여러 자리에서 받쳐 준다 — 고마움을 말로 남기면 더 오래 간다.",
  yangin: "결단이 몰아칠 때 선을 넘기 쉽다 — 큰 말은 하루 묵혔다 꺼내자.",
  baekho: "강한 기세가 여러 자리에 놓였다 — 힘조절이 곧 실력이다."
};

/* ------------------------------------------------------------
 * 4) 작은 도우미
 * ------------------------------------------------------------ */
function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function groupOfElement(dayEl, group) {
  if (group === "비겁") return dayEl;
  if (group === "식상") return GEN_NEXT[dayEl];
  if (group === "재성") return CTRL_NEXT[dayEl];
  if (group === "관성") return Object.keys(CTRL_NEXT).find(e => CTRL_NEXT[e] === dayEl) || dayEl;
  if (group === "인성") return Object.keys(GEN_NEXT).find(e => GEN_NEXT[e] === dayEl) || dayEl;
  return dayEl;
}
function tallyTenGodGroups(palja) {
  const dayEl = ELEMENTS_KR[palja.dS];
  const tally = { "비겁": 0, "식상": 0, "재성": 0, "관성": 0, "인성": 0 };
  const add = (ch) => {
    if (!ch) return;
    const el = ELEMENTS_KR[ch];
    if (EL_INDEX[el] == null) return;
    const g = TEN_GODS_MAP[(EL_INDEX[el] - EL_INDEX[dayEl] + 5) % 5];
    if (g) tally[g] += 1;
  };
  ["yS", "mS", "dS", "hS"].forEach(k => add(palja[k]));
  ["yB", "mB", "dB", "hB"].forEach(k => (JIJANGGAN[palja[k]] || []).forEach(add));
  let top = GROUP_ORDER[0];
  GROUP_ORDER.forEach(g => { if (tally[g] > tally[top]) top = g; });
  return { tally, top };
}

/* ② 희소성 정규분포 종 곡선 — 천 명 중 N명(0.1%~1.5%)을 종 곡선 오른쪽 꼬리 위 핀 위치로.
 *   x 위치 t(0=왼쪽 끝, 0.5=평균, 1=오른쪽 끝) — 상위 확률의 z-score 순서(Φ⁻¹)를 지키며
 *   n=15→0.560(평균 오른쪽 초반, z≈2.17) · n=7(0.7%, z≈2.46)→0.830(오른쪽 꼬리) ·
 *   n=1(0.1%, z≈3.09)→0.948(꼬리 끝)이 되도록 보기 좋게 압축 매핑했다. */
const RARITY_BELL_T = {
  15: 0.560, 14: 0.584, 13: 0.605, 12: 0.624, 11: 0.642, 10: 0.662, 9: 0.692, 8: 0.758,
  7: 0.830, 6: 0.858, 5: 0.881, 4: 0.900, 3: 0.917, 2: 0.933, 1: 0.948
};
function rarityBellT(v) {
  if (v >= 15) return Math.max(0.545, 0.560 - (v - 15) * 0.016);
  if (v <= 1) return Math.min(0.965, 0.948 + (1 - v) * 0.016);
  const lo = Math.floor(v), hi = Math.ceil(v);
  if (lo === hi) return RARITY_BELL_T[lo];
  return RARITY_BELL_T[hi] + (RARITY_BELL_T[lo] - RARITY_BELL_T[hi]) * (v - lo);
}
function rarityMeter(n) {
  const v = Number(n) || 0;
  if (v <= 0) return { t: 0.5 };
  const t = Math.max(0.5, Math.min(0.97, rarityBellT(v)));
  return { t };
}
/* SVG 텍스트 폭 어림(뱃지·핀 배치용) — 한글 1.0em, 숫자 0.62em, % 0.9em 기준 */
function svgTextWidth(str, fs) {
  let w = 0;
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    if (c >= 0xAC00 && c <= 0xD7A3) w += fs * 1.0;
    else if (ch === " ") w += fs * 0.3;
    else if (ch === "·") w += fs * 0.45;
    else if (ch === "%") w += fs * 0.9;
    else if (ch === ".") w += fs * 0.3;
    else if (c >= 0x30 && c <= 0x39) w += fs * 0.62;
    else w += fs * 0.6;
  }
  return w;
}

let styUidSeq = 0;
function rarityBellSvg(r) {
  const uid = `sty-bell-${++styUidSeq}`;
  const W = 320, H = 148;
  const X0 = 26, X1 = 294, MEAN = 160, BASE = 122, AMP = 76;
  const SIG = 0.235;                                  // 종 곡선 폭(t 도메인 표준편차)
  const SPAN = X1 - X0;
  const bellY = (t) => BASE - AMP * Math.exp(-0.5 * Math.pow((t - 0.5) / SIG, 2));
  const xOf = (t) => X0 + SPAN * t;

  /* 곡선 면적 경로 + 윗선 경로 */
  const N = 72;
  let area = `M ${X0} ${BASE}`;
  let top = "";
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = xOf(t), y = bellY(t);
    area += ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
    top += `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  area += ` L ${X1} ${BASE} Z`;
  top = top.trim();

  const hasPin = !!(r && r.n > 0);
  const tPin = hasPin ? Math.max(0.5, Math.min(0.97, Number(r.t) || 0.5)) : 0.5;
  const px = xOf(tPin), py = bellY(tPin);
  const PX = px.toFixed(2), PY = py.toFixed(2);

  /* 1) 종 곡선 전체(웜 그레이·베이지 채움) — 오른쪽 꼬리 하이라이트는 핀 위치부터 클리핑해 덧칠 */
  let defs = `<defs>` +
    `<linearGradient id="${uid}-fill" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="#f7f1ea"/><stop offset="1" stop-color="#e9dfd3"/>` +
    `</linearGradient>`;
  let tailLayer = "";
  if (hasPin) {
    defs += `<linearGradient id="${uid}-tail" gradientUnits="userSpaceOnUse" x1="${PX}" y1="0" x2="${X1}" y2="0">` +
        `<stop offset="0" stop-color="#fb7185" stop-opacity="0.34"/><stop offset="0.5" stop-color="#f43f5e" stop-opacity="0.74"/>` +
        `<stop offset="1" stop-color="#be123c" stop-opacity="0.95"/>` +
      `</linearGradient>` +
      `<clipPath id="${uid}-clip"><rect x="${PX}" y="0" width="${(X1 - px).toFixed(2)}" height="${BASE}"/></clipPath>`;
    tailLayer = `<g clip-path="url(#${uid}-clip)">` +
        `<path class="sty-bell-tail" d="${area}" fill="url(#${uid}-tail)"/>` +
        `<path class="sty-bell-tail-line" d="${top}" stroke="url(#${uid}-tail)"/>` +
      `</g>`;
  }
  defs += `</defs>`;

  /* 2) 평균선·축 라벨 */
  const meanLine = `<line class="sty-bell-mean" x1="${MEAN}" y1="${BASE - AMP}" x2="${MEAN}" y2="${BASE}"/>`;
  const labels = `<text class="sty-bell-axis sty-bell-meanlab" x="${MEAN}" y="139" text-anchor="middle">평균</text>`;

  /* 3) 끝자리 핀 — 곡선 위 마커 + 베이스라인까지 점선 + '내 위치' 뱃지(곡선 꼭대기와 겹치지 않게 배치) */
  let pinLayer = "";
  if (hasPin) {
    const BADGE_TXT = "내 위치", BADGE_FS = 13.5, BADGE_H = 24;
    const badgeW = svgTextWidth(BADGE_TXT, BADGE_FS) + 24;
    const bx = Math.max(6 + badgeW / 2, Math.min(W - 6 - badgeW / 2, px));
    const bl = bx - badgeW / 2, br = bx + badgeW / 2;
    const tL = (Math.max(X0, bl) - X0) / SPAN, tR = (Math.min(X1, br) - X0) / SPAN;
    const tNear = (tL <= 0.5 && tR >= 0.5) ? 0.5 : (Math.abs(tL - 0.5) < Math.abs(tR - 0.5) ? tL : tR);
    const badgeBottom = bellY(tNear) - 9;
    const badgeTop = badgeBottom - BADGE_H;
    pinLayer =
      `<line class="sty-bell-pin" x1="${PX}" y1="${badgeBottom.toFixed(2)}" x2="${PX}" y2="${BASE}"/>` +
      `<circle class="sty-bell-halo" cx="${PX}" cy="${PY}" r="13"/>` +
      `<circle class="sty-bell-dot" cx="${PX}" cy="${PY}" r="8"/>` +
      `<circle class="sty-bell-dot-core" cx="${PX}" cy="${PY}" r="3.4"/>` +
      `<rect class="sty-bell-badge-bg" x="${(bx - badgeW / 2).toFixed(2)}" y="${badgeTop.toFixed(2)}" width="${badgeW.toFixed(2)}" height="${BADGE_H}" rx="12"/>` +
      `<text class="sty-bell-badge-text" x="${bx.toFixed(2)}" y="${(badgeTop + 16.6).toFixed(2)}" text-anchor="middle">${BADGE_TXT}</text>`;
  }

  return `<svg class="sty-bell-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="희소성 정규분포 종 곡선 — 천 명 중 ${r ? r.n : 0}명꼴">` +
    defs +
    `<path class="sty-bell-area" d="${area}" fill="url(#${uid}-fill)"/>` +
    `<path class="sty-bell-line" d="${top}"/>` +
    tailLayer +
    `<line class="sty-bell-base" x1="${X0}" y1="${BASE}" x2="${X1}" y2="${BASE}"/>` +
    meanLine + pinLayer + labels +
    `</svg>`;
}

/* ------------------------------------------------------------
 * 5) 엔진 — 같은 사주 → 항상 같은 스토리
 * ------------------------------------------------------------ */
export function evaluateSajuStory(palja, noble) {
  if (!palja || !palja.dS || !palja.dB || !palja.mS || !palja.mB || !palja.yS || !palja.yB || !palja.hS || !palja.hB) return null;

  const pillar = palja.dS + palja.dB;
  const dayStem = palja.dS;
  const dayEl = ELEMENTS_KR[dayStem];
  const counts = { "목": 0, "화": 0, "토": 0, "금": 0, "수": 0 };
  Object.values(palja).forEach(ch => { const el = ELEMENTS_KR[ch]; if (el) counts[el] += 1; });

  let desc, strength, yongsin;
  try { desc = describePalja(palja); } catch (_) { return null; }
  try { strength = computeStrength(palja); } catch (_) { strength = null; }
  try { yongsin = computeYongsin(palja, strength); } catch (_) { yongsin = null; }

  const { tally, top } = tallyTenGodGroups(palja);
  const topGroup = (noble && noble.combo && noble.combo.group) ? noble.combo.group : top;
  const groupInfo = GROUP_INFO[topGroup] || GROUP_INFO["비겁"];
  const groupEl = groupOfElement(dayEl, topGroup);

  /* ① 별명 + 한 줄 비유 + 3단 해시태그 */
  const nickname = ILJU_NICK[pillar] || `${palja.dS}${palja.dB} 일주`;
  const outer = STEM_OUTER[dayStem] || "제 색을 가진 존재";
  const inner = (groupInfo.inner && groupInfo.inner[groupEl]) || "제 안에 또 다른 결이 사는";
  const analogy = `겉은 ${outer}인데 ${inner} 모양`;

  /* 기둥별 신살 — describePalja 순서 [year, month, day, time] → 시·일·월·년으로 재배치 */
  const KEY_OF = { year: "y", month: "m", day: "d", time: "h" };
  const NAME_OF = { y: "년주", m: "월주", d: "일주", h: "시주" };
  const SHORT_OF = { y: "년", m: "월", d: "일", h: "시" };
  const pillarMap = {};
  desc.pillars.forEach(p => {
    if (!p || p.empty) return;
    const k = KEY_OF[p.key];
    if (!k) return;
    const sorted = (p.sinsal || []).slice().sort((a, b) => SINSAL_PRIORITY.indexOf(a) - SINSAL_PRIORITY.indexOf(b));
    pillarMap[k] = {
      k, name: NAME_OF[k], short: SHORT_OF[k],
      stem: p.stem, branch: p.branch, stemEl: p.stemEl, branchEl: p.branchEl,
      sinsalAll: sorted,
      tagKeys: sorted.slice(0, 2),
      tags: sorted.slice(0, 2).map(key => SINSAL_SHORT[key] || (SINSAL_INFO[key] && SINSAL_INFO[key].ko) || key)
    };
  });
  const displayKeys = ["h", "d", "m", "y"]; // 시주 · 일주 · 월주 · 년주
  const pillars = displayKeys.map(k => pillarMap[k]).filter(Boolean);
  const sinsalCount = {};
  desc.pillars.forEach(p => { if (!p || p.empty) return; (p.sinsal || []).forEach(key => { sinsalCount[key] = (sinsalCount[key] || 0) + 1; }); });

  /* 대표 살 — 우선순위 첫 번째(같은 살이 여러 기둥이면 일·월·년·시 순으로 자리 선택) */
  let signature = null;
  for (const key of SINSAL_PRIORITY) {
    if (!sinsalCount[key]) continue;
    const posOrder = ["d", "m", "y", "h"];
    const at = posOrder.find(k => pillarMap[k] && pillarMap[k].sinsalAll.includes(key));
    const place = pillarMap[at] ? pillarMap[at].name : "일주";
    const tpl = SINSAL_LINE[key];
    signature = {
      key,
      label: SINSAL_SHORT[key] || (SINSAL_INFO[key] && SINSAL_INFO[key].ko) || key,
      full: (SINSAL_INFO[key] && SINSAL_INFO[key].ko) || key,
      pillar: place,
      line: tpl ? tpl.replace("{p}", place) : `${SINSAL_SHORT[key] || key}이 ${place}에 자리한 사람`
    };
    break;
  }
  const strongEl = ELEMENTS.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];

  /* 3단 해시태그 */
  const tag3 = signature ? signature.full : `${strongEl}기운`;
  const tags = [`#${nickname.replace(/\s+/g, "")}형`, `#${topGroup}쏠림`, `#${tag3}`];

  /* ② 희소성 — 일주 60갑자 × 주력 십성 무리 (NOBLE_COMBO_PM, 1,000명 중 N명) */
  let n = 0;
  if (noble && noble.combo && noble.combo.per1000 != null) n = Number(noble.combo.per1000) || 0;
  else {
    const row = NOBLE_COMBO_PM && NOBLE_COMBO_PM[pillar];
    const idx = GROUP_ORDER.indexOf(topGroup);
    n = row && idx >= 0 && row[idx] != null ? Number(row[idx]) : 0;
  }
  const meter = rarityMeter(n);
  const nobleScore = noble && Number.isFinite(Number(noble.score)) ? Math.round(Number(noble.score)) : null;
  const nobleRankPct = noble && Number.isFinite(Number(noble.topPct)) ? Math.round(Number(noble.topPct)) : null;
  const noblePer1000 = noble && Number.isFinite(Number(noble.per1000)) ? Math.round(Number(noble.per1000)) : null;
  const structList = (noble && Array.isArray(noble.structures) ? noble.structures : [])
    .map(x => ({
      name: String((x && x.name) || ""),
      pts: Number(x && x.pts) || 0,
      desc: String((x && x.desc) || ""),
      short: String((x && x.short) || "")
    }))
    .filter(x => x.name);
  const structScore = noble && noble.breakdown && Number.isFinite(Number(noble.breakdown.structure))
    ? Math.round(Number(noble.breakdown.structure))
    : Math.round(structList.reduce((t, x) => t + x.pts, 0));
  /* 귀함 기준 3가지(OR): ① 귀격 점수 85↑ ② 조합 희소성 7명↑ 이하 ③ 귀격 구조 점수 12↑ (24점 만점) */
  const scoreHit = nobleScore != null && nobleScore >= 85;
  const comboHit = n > 0 && n <= 7;
  const structHit = structScore >= 12;
  const repCands = [];
  if (scoreHit) repCands.push({
    key: "score",
    per1000: noblePer1000 != null ? noblePer1000 : (nobleRankPct != null ? nobleRankPct * 10 : 1000),
    short: nobleRankPct != null ? `귀격 점수 상위 ${nobleRankPct}%` : `귀격 점수 ${nobleScore}점`,
    reason: `귀격 점수 상위 ${nobleRankPct != null ? nobleRankPct : "-"}% 안에 들기 때문에 귀한 사주입니다`
  });
  if (comboHit) repCands.push({
    key: "combo",
    per1000: n,
    short: `조합 천 명 중 ${n}명꼴`,
    reason: `같은 조합이 천 명 중 ${n}명꼴로 드물기 때문에 귀한 사주입니다`
  });
  repCands.sort((a, b) => a.per1000 - b.per1000);           // 여러 기준 해당 시 가장 드문 이유 하나를 대표로
  const rep = repCands.length ? repCands[0] : (structHit ? {
    key: "structure",
    short: `귀격 구조 ${structList.length}개`,
    reason: `원국에 ${structList.map(x => x.name).join("·")} 구조가 잡히기 때문에 귀한 사주입니다`
  } : null);
  /* 기준 미해당 — 부정·비교 없이 그 사주만의 강점 한 줄 */
  const EL_STRENGTH = {
    "목": "새로 시작하고 뻗어 나가는 힘입니다",
    "화": "밝히고 데우며 드러내는 힘입니다",
    "토": "중심을 잡고 품어 주는 힘입니다",
    "금": "결단하고 매듭짓는 힘입니다",
    "수": "깊이 헤아리고 스며드는 힘입니다"
  };
  let feature = "";
  if (!rep) {
    if (structList.length) {
      const st = structList[0];
      const strength = st.desc.includes(" — ") ? st.desc.split(" — ").pop().trim() : (st.short || st.desc);
      feature = `당신의 사주는 ${st.name} 구조의 결 — ${strength}입니다`;
    } else {
      feature = `당신의 사주는 ${dayStem}${dayEl} 일간, ${strongEl} 기운이 가장 진한 결 — ${EL_STRENGTH[strongEl] || "자기 결을 지키는 힘입니다"}`;
    }
  }
  const headline = rep ? "귀한 사주입니다" : feature;
  const reason = rep ? rep.reason : "";
  const badgeText = rep ? `귀함 · ${rep.short}` : "";
  const quote = rep
    ? (n ? `“천 명 중 ${n}명꼴, ${nickname}형 — 귀한 사주입니다”` : `“${nickname}형 — 귀한 사주입니다”`)
    : `“${nickname}형 — ${structList.length ? `${structList[0].name} 구조` : `${strongEl} 기운`}의 결”`;
  const rarity = {
    n, pillar, group: topGroup,
    ...meter,
    score: nobleScore,
    rankPct: nobleRankPct,
    per1000: noblePer1000,
    structList, structScore,
    hitScore: scoreHit, hitCombo: comboHit, hitStruct: structHit,
    badge: !!rep,
    badgeText,
    starKey: rep ? rep.key : "",
    headline,
    reason,
    quote,
    note: "귀격 점수·조합 희소성·귀격 구조 세 기준을 함께 봅니다"
  };

  /* ③ 모순 세 가지 — 신살 → 주력 십성 → 일간 순으로 겹치지 않게 3개 */
  const contradictions = [];
  const pushC = (s) => { if (s && !contradictions.includes(s) && contradictions.length < 3) contradictions.push(s); };
  SINSAL_PRIORITY.forEach(key => { if (sinsalCount[key] && SINSAL_CONTRA[key]) pushC(SINSAL_CONTRA[key]); });
  (groupInfo.contra || []).forEach(pushC);
  pushC(STEM_CONTRA[dayStem]);
  pushC(`${outer}처럼 보이는데 ${inner} 쪽이 더 진짜 같다`);

  /* ④-a 내 사주 핵심 기운·신살 — 네 기둥 미니표 + 표시된 살 한 줄 뜻풀이(중복 제거) */
  const salTable = pillars.map(p => ({
    k: p.k, name: p.name, short: p.short, stem: p.stem, branch: p.branch,
    stemEl: p.stemEl, branchEl: p.branchEl, tags: p.tags, tagKeys: p.tagKeys || []
  }));
  const salSeen = {};
  const salGloss = [];
  pillars.forEach(p => (p.tagKeys || []).forEach(key => {
    if (salSeen[key]) return;
    salSeen[key] = true;
    salGloss.push({
      key,
      label: SINSAL_SHORT[key] || (SINSAL_INFO[key] && SINSAL_INFO[key].ko) || key,
      desc: SINSAL_MEANING[key] || "이 기둥에 자리한 살"
    });
  }));

  /* ④-b 돈 자리 요약 — 재성 개수는 재물복 섹션과 같은 기준(천간 4자 + 지지 정기 = 8글자, 지장간 숨은 재성 별도) */
  const jaeEl = CTRL_NEXT[dayEl];
  const jaeN = counts[jaeEl] || 0;
  const amrok = !!sinsalCount.amrok;
  const geumnyeo = !!sinsalCount.geumnyeo;
  const moneyLine1 = jaeN === 0 ? "돈보다 하고 싶은 일이 먼저 보이는 편"
    : jaeN === 1 ? "한 우물에서 차곡차곡 버는 편"
    : jaeN === 2 ? "벌이는 문이 둘, 새는 곳도 둘"
    : jaeN === 3 ? "손이 커서 벌고 크게 쓰는 편"
    : "돈이 인생의 주제어 — 크게 벌고 크게 굴린다";
  const moneyLine2 = (amrok && geumnyeo) ? "드러나지 않게 채워지는 숨은 곳간, 암록 · 타고난 금빛 곳간, 금여록"
    : amrok ? "드러나지 않게 채워지는 숨은 곳간, 암록"
    : geumnyeo ? "타고난 금빛 곳간, 금여록"
    : jaeN === 0 ? "곳간은 스스로 챙겨야 채워지는 편"
    : "곳간은 직접 챙겨야 새지 않는 편";
  const money = {
    jaeEl, jaeN, amrok, geumnyeo,
    line1: moneyLine1, line2: moneyLine2,
    badges: [
      `재성 ${jaeN}개`,
      ...(amrok ? ["암록"] : []),
      ...(geumnyeo ? ["금여록"] : [])
    ]
  };

  /* ④-c 채울 기운(용신) · 조심할 기운(기신) */
  const yongEl = yongsin && yongsin.eokbu ? yongsin.eokbu.element : "";
  const giEl = yongsin && yongsin.gi ? yongsin.gi.element : "";
  const heeEl = yongsin && yongsin.hee ? yongsin.hee.element : "";
  const balance = {
    yong: yongEl ? { el: yongEl, ...EL_COLOR_DIR[yongEl] } : null,
    gi: giEl ? { el: giEl, ...EL_COLOR_DIR[giEl] } : null,
    heeEl: heeEl || ""
  };

  /* ⑤ 내 사주의 숙제 — 실제 구조에서 잡히는 것만, 최대 6개 */
  const issues = buildIssues({
    palja, counts, tally, topGroup, strength, yongsin, sinsalCount, money,
    dayStem, dayEl, pillarMap, noble
  });

  return {
    pillar, dayStem, dayEl, counts, tally, topGroup,
    groupEl, nickname, outer, inner, analogy, tags,
    worst: groupInfo.worst, best: groupInfo.best,
    rarity, contradictions, salTable, salGloss, signature, strongEl,
    money, balance, issues,
    strength: strength ? { label: strength.label, ratioPct: strength.ratioPct } : null
  };
}

const MISSING_CLAUSE = {
  "목": "새로 시작하는 힘은 계획표로 채워야 한다.",
  "화": "표현의 불씨는 사람을 만날 때 붙는다.",
  "토": "중심은 작은 루틴 하나로 잡아야 한다.",
  "금": "끊어내는 결단은 규칙으로 연습해야 한다.",
  "수": "쉬어 가는 법을 몸으로 익혀야 한다."
};
const EXCESS_DESC = {
  "목": "성장욕은 강한데 속도 조절이 관건 — 남보다 느린 날도 괜찮다.",
  "화": "감정이 빠르게 달아오른다 — 하루 뒤에 말하는 습관이 약이 된다.",
  "토": "생각과 고집이 두터워진다 — 가끔은 틀을 깨는 쪽이 답이다.",
  "금": "원칙과 기준이 칼처럼 선다 — 사람에게는 조금 여유를 둬도 된다.",
  "수": "생각이 많아 밤잠이 얕아진다 — 머리에서 꺼내 종이에 적으면 잠이 온다."
};
const WEAK_DESC = {
  "목": "새로 시작하는 자리 — 큰 계획보다 작은 첫걸음 하나가 약이 된다.",
  "화": "표현의 자리 — 마음에 담아 두면 오해가 커진다. 한 줄이라도 꺼내 보자.",
  "토": "중심의 자리 — 루틴 하나가 버팀목, 허전할 땐 몸부터 움직이자.",
  "금": "결단의 자리 — 미루는 일은 기한을 정해 두면 쉽게 끊긴다.",
  "수": "쉼의 자리 — 머리보다 몸을 먼저 쉬게 해야 오래 간다."
};

function buildIssues(c) {
  const out = [];
  const { counts, tally, topGroup, strength, yongsin, sinsalCount, money, dayStem, dayEl, pillarMap, noble } = c;

  /* 1) 주력 십성 쏠림 */
  if (topGroup && (tally[topGroup] || 0) >= 4) {
    const gi = GROUP_INFO[topGroup] || GROUP_INFO["비겁"];
    out.push({ title: `${topGroup} 쏠림 — ${tally[topGroup]}개`, desc: gi.issue });
  }

  /* 2) 가장 많은 오행 넘침 (8글자 기준 4개 이상) */
  const strongEl = ELEMENTS.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
  if ((counts[strongEl] || 0) >= 4) {
    out.push({ title: `${strongEl}(${ELEMENT_HAN[strongEl]}) ${counts[strongEl]}개 — ${strongEl} 기운이 넘친다`, desc: EXCESS_DESC[strongEl] });
  }

  /* 3) 원국에 없는 오행 */
  const missing = ELEMENTS.filter(e => (counts[e] || 0) === 0);
  if (missing.length) {
    out.push({
      title: `원국에 ${missing.map(e => `${e}(${ELEMENT_HAN[e]})`).join("·")}이 없다`,
      desc: missing.map(e => MISSING_CLAUSE[e]).join(" ")
    });
  }

  /* 4) 재성 0 · 암록/금여 */
  if (money.jaeN === 0) {
    if (money.amrok) out.push({ title: "재성 0인데 암록이 숨어 있다", desc: "돈이 눈앞에 안 보여도 뒤에서 채워진다 — 숨은 돈줄은 의외로 가까이 있다." });
    else out.push({ title: "재성 0 — 돈은 관심 밖", desc: "벌기보다 쓰는 쪽이 자연스럽다 — 통장을 나누고 자동이체 하나를 걸어 두자." });
  } else if (money.geumnyeo && !money.amrok) {
    out.push({ title: "금여록이 받쳐 주는 재물", desc: "귀한 대접을 받는 자리에서 돈이 따라온다 — 체면값을 아끼지 말자." });
  } else if (money.jaeN >= 4) {
    out.push({ title: `재성 ${money.jaeN}개 — 돈이 인생의 주제어`, desc: "크게 벌고 크게 쓰기 쉽다 — 통장을 쪼개 두면 남는 쪽이 생긴다." });
  }

  /* 5) 신강·신약 쏠림 */
  if (strength && (strength.ratioPct >= 68 || strength.ratioPct <= 32)) {
    const isStrong = strength.ratioPct >= 68;
    out.push({
      title: `일간이 ${strength.label}(${strength.ratioPct}%) — 기운이 한쪽으로 쏠려 있다`,
      desc: isStrong ? "밀고 나가는 힘은 좋은데 남의 말이 잘 안 들어온다 — 3초 쉬고 대답하자." : "한 번에 몰아치기보다 나눠서 가야 오래 간다 — 작은 성공을 자주 만들자."
    });
  }

  /* 6) 신살 겹침 (2기둥 이상) */
  for (const key of SINSAL_PRIORITY) {
    const n = sinsalCount[key] || 0;
    if (n < 2) continue;
    const ko = (SINSAL_INFO[key] && SINSAL_INFO[key].ko) || SINSAL_SHORT[key] || key;
    out.push({
      title: `${ko}이 ${n}기둥에 겹친다`,
      desc: SINSAL_OVERLAP_DESC[key] || "이 살이 여러 기둥에 겹친다 — 한쪽으로 쏠리지 않게 리듬을 조절하자."
    });
  }

  /* 7) 지지 충·파·해·육합 (서로 다른 기둥) */
  const bList = ["y", "m", "d", "h"].map(k => pillarMap[k]).filter(Boolean);
  const pairSeen = {};
  const hasPair = (list, a, b) => list.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
  for (let i = 0; i < bList.length; i++) {
    for (let j = i + 1; j < bList.length; j++) {
      const A = bList[i], B = bList[j];
      if (!A.branch || !B.branch || A.branch === B.branch) continue;
      const pkey = [A.branch, B.branch].sort().join("");
      if (pairSeen[pkey]) continue;
      let hit = null;
      if (hasPair(CHUNG_PAIRS, A.branch, B.branch)) hit = { k: "충", t: `충(沖)`, d: "정면으로 부딪히는 배열 — 변화가 잦지만 기회도 그만큼 온다. 큰 결정은 하루 더 고민하자." };
      else if (hasPair(PA_PAIRS, A.branch, B.branch)) hit = { k: "파", t: `파(破)`, d: "중간에 한 번 깨지기 쉬운 결 — 약속과 계약은 말보다 글로 남기면 안전하다." };
      else if (hasPair(HAE_PAIRS, A.branch, B.branch)) hit = { k: "해", t: `해(害)`, d: "은근한 오해가 쌓이기 쉽다 — 마음에 담지 말고 한 번 더 물어보자." };
      else if (hasPair(YUKHAP_PAIRS, A.branch, B.branch)) hit = { k: "합", t: `육합(合)`, d: "가까운 사람과 단단히 묶이는 힘 — 기대는 만큼 약속은 분명히 하자." };
      if (hit) {
        pairSeen[pkey] = true;
        out.push({ title: `${A.name} ${A.branch} · ${B.name} ${B.branch} ${hit.t}`, desc: hit.d });
      }
    }
  }

  /* 8) 공망 */
  try {
    const palja = c.palja;
    const xun = { y: null, m: null, d: null, h: null };
    const dKey = { year: "y", month: "m", day: "d", time: "h" };
    // 일주 공망 — 甲子旬이면 戌·亥
    const KO_BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
    const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
    const sIdx = STEMS.indexOf(palja.dS), bIdx = KO_BRANCHES.indexOf(palja.dB);
    if (sIdx >= 0 && bIdx >= 0) {
      const start = (bIdx - sIdx + 12) % 12;
      xun.y = [KO_BRANCHES[(start + 10) % 12], KO_BRANCHES[(start + 11) % 12]];
    }
    if (xun.y) {
      const hitName = [{ k: "y", n: "년주" }, { k: "m", n: "월주" }, { k: "d", n: "일주" }, { k: "h", n: "시주" }]
        .filter(p => pillarMap[p.k] && xun.y.includes(pillarMap[p.k].branch));
      if (hitName.length) {
        const h = hitName[0];
        out.push({
          title: `${h.n} ${pillarMap[h.k].branch}가 공망(空亡)`,
          desc: h.k === "y" ? "초년의 자리가 비어 있다 — 어린 시절의 아쉬움은 뒤에 충분히 채울 수 있다."
            : h.k === "m" ? "청년의 자리가 비어 있다 — 남보다 늦게 피는 대신 오래 간다."
            : h.k === "d" ? "배우자 자리가 비어 있다 — 가까운 인연은 천천히, 오래 봐야 진짜가 보인다."
            : "말년의 자리가 비어 있다 — 남에게 기대기보다 내 리듬을 지키는 쪽이 편하다."
        });
      }
    }
  } catch (_) { /* ignore */ }

  /* 9) 격국 (도움 주면) */
  if (noble && noble.gk && noble.gk.name) {
    out.push({
      title: `격국은 ${noble.gk.name}${noble.gk.han ? `(${noble.gk.han})` : ""}`,
      desc: (noble.gk.desc || "타고난 그릇의 방향 — 이 결을 살리는 쪽이 오래 편하다.").split(".")[0] + "."
    });
  }

  /* 10) 채울 기운 한 달 — 빈 후보 채우기 */
  const weakEl = ELEMENTS.slice().sort((a, b) => (counts[a] || 0) - (counts[b] || 0))[0];
  const fillers = [
    { title: `가장 적은 기운 ${weakEl}(${ELEMENT_HAN[weakEl]}) ${counts[weakEl] || 0}개`, desc: WEAK_DESC[weakEl] },
    { title: `일간 ${dayStem}(${dayEl}) — ${STEM_OUTER[dayStem]}`, desc: "겉으로 드러난 기질은 분명하다 — 이 결을 거스르지 않는 쪽이 오래 편하다." },
    { title: `주력 십성 무리 1위는 ${topGroup}(${tally[topGroup] || 0}개)`, desc: (GROUP_INFO[topGroup] || GROUP_INFO["비겁"]).issue }
  ];
  for (const f of fillers) {
    if (out.length >= 6) break;
    if (!out.some(x => x.title === f.title)) out.push(f);
  }

  return out.slice(0, 6);
}

/* ------------------------------------------------------------
 * 6) 렌더 — 밝은 카드 톤(--nob-*) · 오행 정통 색 타일 · 시·일·월·년
 * ------------------------------------------------------------ */
const storyRegistry = new WeakMap();
let storyEventsBound = false;

function issuesHtml(list, idxStart) {
  return list.map((it, i) => `<li class="sty-issue"><span class="sty-issue-n">${idxStart + i + 1}</span><div class="sty-issue-body"><p class="sty-issue-title">${esc(it.title)}</p><p class="sty-issue-desc">${esc(it.desc)}</p></div></li>`).join("");
}

function storyHtml(s, opts, openMore) {
  const name = opts && opts.name ? `${esc(opts.name)} 님의 ` : "";
  const shareUrl = (opts && opts.shareUrl) || "https://saju-match.com/#fortune";
  const first3 = s.issues.slice(0, 3);
  const rest = s.issues.slice(3, 6);
  const shareText = `“${s.nickname}형” ${s.pillar} 일주 × ${s.topGroup} 쏠림 — ${s.analogy} · 천 명 중 ${s.rarity.n}명 · ${s.contradictions[0] || ""}`;

  /* ① 별명 카드 */
  const nameCard = `<section class="sty-card sty-name" aria-label="내 사주 고유 별명">
      <div class="sty-name-top"><span class="sty-name-chip">${esc(s.pillar)} 일주 × ${esc(s.topGroup)} 쏠림</span><span class="sty-name-chip is-soft">${esc(s.dayStem)}×${esc(s.dayEl)}</span></div>
      <h3 class="sty-name-title">${esc(s.nickname)}형</h3>
      <p class="sty-name-analogy">${esc(s.analogy)}</p>
      <div class="sty-tags">${s.tags.map(t => `<span class="sty-tag">${esc(t)}</span>`).join("")}</div>
      <div class="sty-lines">
        <div class="sty-line"><span class="sty-line-k">😤 제일 싫은 말</span><span class="sty-line-v">“${esc(s.worst)}”</span></div>
        <div class="sty-line"><span class="sty-line-k">🥰 제일 듣고 싶은 말</span><span class="sty-line-v">“${esc(s.best)}”</span></div>
      </div>
    </section>`;

  /* ② 희소성 — 귀한 사주입니다(대표 문장) + 이유 문장 + 세 지표 수치 + 종 곡선(핀은 조합 희소성 n 기준) */
  const rare = s.rarity;
  const badgeHtml = rare.badge
    ? `<div class="sty-rare-badge-row"><span class="sty-rare-tier is-gui">${esc(rare.badgeText)}</span></div>`
    : "";
  const scoreRow = rare.score != null
    ? `<div class="sty-rare-row"><span class="sty-rare-row-k">귀격 점수</span><span class="sty-rare-row-v"><b>${rare.score}점</b>${rare.rankPct != null ? `<span class="sty-rare-row-sub"> · 상위 ${rare.rankPct}%</span>` : ""}</span></div>`
    : "";
  const comboRow = `<div class="sty-rare-row"><span class="sty-rare-row-k">같은 조합</span><span class="sty-rare-row-v">${rare.n ? `<b>천 명 중 ${rare.n}명꼴</b>` : `<b>아직 집계 전</b>`}</span></div>`;
  const structRow = `<div class="sty-rare-row"><span class="sty-rare-row-k">귀격 구조</span><span class="sty-rare-row-v">${rare.structList.length
    ? `<b>${rare.structScore}점</b><span class="sty-rare-row-sub"> · ${esc(rare.structList.map(x => x.name).join("·"))}</span>`
    : `<b>—</b>`}</span></div>`;
  const reasonHtml = rare.reason ? `<p class="sty-rare-reason">${esc(rare.reason)}</p>` : "";
  const rarityCard = `<section class="sty-card sty-rare" aria-label="같은 조합을 타고난 사람 희소성">
      <div class="sty-card-head"><span class="sty-card-kicker">✨ 같은 조합을 타고난 사람</span><span class="sty-card-sub">${esc(s.pillar)} 일주 × ${esc(s.topGroup)} 쏠림</span></div>
      <div class="sty-bell">${rarityBellSvg(rare)}</div>
      ${badgeHtml}
      <p class="sty-rare-headline">${esc(rare.headline)}</p>
      ${reasonHtml}
      <div class="sty-rare-rows${rare.badge ? "" : " is-soft"}">${scoreRow}${comboRow}${structRow}</div>
      <p class="sty-rare-note">${esc(rare.note)}</p>
      <p class="sty-rare-quote">${esc(rare.quote)}</p>
    </section>`;

  /* ③ 모순 세 가지 */
  const contraCard = `<section class="sty-card sty-contra" aria-label="이 사주의 모순 세 가지">
      <div class="sty-card-head"><span class="sty-card-kicker">🪞 이 사주의 모순 세 가지</span><span class="sty-card-sub">겉과 속이 다르게 노는 지점</span></div>
      <ol class="sty-contra-list">${s.contradictions.map((c, i) => `<li><span class="sty-contra-n">${i + 1}</span><p>“${esc(c)}”</p></li>`).join("")}</ol>
    </section>`;

  /* ④-a 내 사주 핵심 기운·신살 (네 기둥 미니표 + 붙은 살 뜻풀이) */
  const salGlossHtml = (s.salGloss && s.salGloss.length)
    ? `<div class="sty-sal-gloss">
        <p class="sty-sal-gloss-head">📖 기둥에 붙은 살 뜻풀이</p>
        <ul class="sty-sal-gloss-list">${s.salGloss.map(g => `<li class="sty-sal-gloss-item"><span class="sty-sal-gloss-tag">${esc(g.label)}</span><span class="sty-sal-gloss-desc">${esc(g.desc)}</span></li>`).join("")}</ul>
      </div>`
    : "";
  const salCard = `<section class="sty-mini-card sty-sal" aria-label="내 사주 핵심 기운·신살">
      <div class="sty-mini-head"><span class="sty-mini-kicker">✨ 내 사주 핵심 기운·신살</span><span class="sty-mini-sub">네 기둥에 잡힌 특징을 한눈에</span></div>
      <div class="sty-sal-grid">${s.salTable.map(p => `<div class="sty-sal-col">
          <div class="sty-sal-tags">${p.tags.length ? p.tags.map(t => `<span class="sty-sal-tag">${esc(t)}</span>`).join("") : `<span class="sty-sal-none">—</span>`}</div>
          <div class="sty-sal-tile el-${EL_CLASS[p.stemEl] || "metal"}"><span>${esc(p.stem)}</span><span>${esc(p.branch)}</span></div>
          <div class="sty-sal-name">${esc(p.name)}</div>
        </div>`).join("")}</div>
      <p class="sty-mini-line">${s.signature ? `“${esc(s.signature.line)}”` : "“살이 적은 깔끔한 원국 — 있는 기운만으로 승부하는 사람”"}</p>
      ${salGlossHtml}
    </section>`;

  /* ④-b 돈 자리 요약 */
  const coinOn = Math.min(5, Math.max(0, s.money.jaeN));
  const moneyCard = `<section class="sty-mini-card sty-money" aria-label="돈 자리 요약">
      <div class="sty-mini-head"><span class="sty-mini-kicker">💰 돈 자리 요약</span><span class="sty-mini-sub">재성 개수 · 암록/금여</span></div>
      <div class="sty-money-visual">${[0, 1, 2, 3, 4].map(i => `<i class="sty-coin${i < coinOn ? " is-on" : ""}"></i>`).join("")}${s.money.badges.map((b, i) => `<span class="sty-money-badge${i === 0 && s.money.jaeN === 0 ? " is-empty" : ""}">${esc(b)}</span>`).join("")}</div>
      <p class="sty-mini-line"><b>${esc(s.money.line1)}</b> · ${esc(s.money.line2)}</p>
    </section>`;

  /* ④-c 채울 기운 & 조심할 기운 */
  const balItem = (item, isGood) => {
    if (!item) return `<div class="sty-bal-item${isGood ? " is-good" : " is-caution"}"><span class="sty-bal-tag">${isGood ? "채울 기운 · 용신" : "조심할 기운 · 기신"}</span><div class="sty-bal-txt"><b>정보 없음</b></div></div>`;
    return `<div class="sty-bal-item${isGood ? " is-good" : " is-caution"}">
        <span class="sty-bal-tag">${isGood ? "채울 기운 · 용신" : "조심할 기운 · 기신"}</span>
        <span class="sty-el-orb el-${EL_CLASS[item.el]}">${ELEMENT_HAN[item.el]}</span>
        <div class="sty-bal-txt"><b>${esc(item.el)}(${ELEMENT_HAN[item.el]})</b><small>색으로는 ${esc(item.color)}, 방향으로는 ${esc(item.dir)}</small></div>
      </div>`;
  };
  const balCard = `<section class="sty-mini-card sty-balance" aria-label="채울 기운과 조심할 기운">
      <div class="sty-mini-head"><span class="sty-mini-kicker">🧭 채울 기운 · 조심할 기운</span><span class="sty-mini-sub">용신 · 기신${s.balance.heeEl ? ` · 희신 ${esc(s.balance.heeEl)}` : ""}</span></div>
      <div class="sty-bal-grid">${balItem(s.balance.yong, true)}${balItem(s.balance.gi, false)}</div>
      <p class="sty-mini-line">옷·소품·가방에 <b>${esc(s.balance.yong ? s.balance.yong.color : "")}</b>을 한 포인트 두르면 기운이 한결 편해져요.</p>
    </section>`;

  /* ⑤ 내 사주의 숙제 3+3 */
  const storyKey = "fortune:story";
  const mode = getSectionMode("story");
  const locked = mode !== "free" && !isSectionUnlocked("story", storyKey);
  let moreHtml = "";
  if (rest.length) {
    if (locked) {
      moreHtml = `<div class="sty-lock-body">
          <p class="sty-lock-note">4번부터는 ${rest.length}개 숙제가 더 있어요 — 잠깐 보면 끝까지 보여요.</p>
          <div class="nob-mask" aria-hidden="true"><span>██████ ████ ██████ ███</span><span>████ ███████ ████ ██</span></div>
          <button type="button" class="nob-unlock-btn" data-story-unlock="1"><span class="nob-unlock-main">🔓 나머지 숙제 보기</span><span class="nob-unlock-sub">${mode === "paid" ? "프리미엄 리포트로 열려요" : "잠깐 안내 후 열려요 · 세션 동안 유지"}</span></button>
        </div>`;
    } else {
      const expanded = !!openMore;
      moreHtml = `<div class="sty-issues-more">
          <div class="sty-issue-teaser" data-story-issue-teaser${expanded ? " hidden" : ""}><span class="sty-issue-n">4</span><span class="sty-teaser-fade">${esc(rest[0].title)}</span></div>
          <div class="sty-issues-hidden" data-story-issues-more${expanded ? "" : " hidden"}>${issuesHtml(rest, 3)}</div>
          <button type="button" class="sty-more-btn" data-story-issues-toggle data-story-more-count="${rest.length}" aria-expanded="${expanded ? "true" : "false"}">${expanded ? "접기" : `나머지 숙제 ${rest.length}개 더보기`} <span class="sty-caret">▾</span></button>
        </div>`;
    }
  }
  const issueCard = `<section class="sty-card sty-issues" data-story-issues aria-label="내 사주의 숙제">
      <div class="sty-card-head"><span class="sty-card-kicker">🧩 내 사주의 숙제</span><span class="sty-card-sub">실제 원국에서 잡히는 것만</span></div>
      <ol class="sty-issue-list">${issuesHtml(first3, 0)}</ol>${moreHtml}
    </section>`;

  return `<div class="sty-block" data-story-block="fortune" data-share-scope="1">
    <div class="sty-head"><span class="sty-head-kicker">📜 ${name}사주 스토리</span><span class="sty-head-sub">별명 · 희소성 · 모순 · 핵심 3종 · 숙제</span></div>
    ${nameCard}
    ${rarityCard}
    ${contraCard}
    <div class="sty-mini-grid">${salCard}${moneyCard}${balCard}</div>
    ${issueCard}
    <p class="nob-share-brand">saju-match.com · 사주매치</p>
    <div class="nob-share-row" data-html2canvas-ignore="true"><button type="button" class="sec-share-btn" data-share-btn data-share-title="내 사주 스토리 — 사주 매치" data-share-text="${esc(shareText)}" data-share-url="${esc(shareUrl)}" data-share-file="saju-match-story.png" data-share-bg="#fffdf9" data-share-cache="story-fortune"><span class="sec-share-main">📤 내 사주 스토리 공유</span><span class="sec-share-sub">친구는 어떤 유형일까?</span></button></div>
  </div>`;
}

function bindStoryEvents() {
  if (storyEventsBound || typeof document === "undefined") return;
  storyEventsBound = true;
  document.addEventListener("click", async (e) => {
    const t = e.target;
    if (!t || !t.closest) return;

    const toggle = t.closest("[data-story-issues-toggle]");
    if (toggle) {
      const card = toggle.closest("[data-story-issues]");
      if (!card) return;
      const more = card.querySelector("[data-story-issues-more]");
      const teaser = card.querySelector("[data-story-issue-teaser]");
      const willOpen = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(willOpen));
      if (more) more.hidden = !willOpen;
      if (teaser) teaser.hidden = willOpen;
      const cnt = toggle.getAttribute("data-story-more-count") || "3";
      toggle.innerHTML = willOpen ? `접기 <span class="sty-caret">▾</span>` : `나머지 숙제 ${esc(cnt)}개 더보기 <span class="sty-caret">▾</span>`;
      return;
    }

    const unlock = t.closest("[data-story-unlock]");
    if (unlock) {
      if (unlock.dataset.busy === "1") return;
      unlock.dataset.busy = "1";
      unlock.classList.add("is-loading");
      const host = unlock.closest("#fortune-story-section") || unlock.closest("[data-story-block]");
      const entry = host ? storyRegistry.get(host) : null;
      const res = await requestNobleUnlock("story", "fortune:story", {
        title: "내 사주의 숙제 더보기",
        fallbackSec: 3,
        timeoutMs: 8000,
        heading: "나머지 숙제를 준비하고 있어요",
        desc: "잠시만 기다리면 4~6번 숙제가 열려요."
      });
      unlock.dataset.busy = "";
      unlock.classList.remove("is-loading");
      if (res && res.ok && host && entry) renderStoryInto(host, entry.story, entry.opts, true);
      return;
    }
  });
}

function renderStoryInto(container, story, opts, openMore) {
  bindStoryEvents();
  storyRegistry.set(container, { story, opts });
  container.innerHTML = storyHtml(story, opts, openMore);
}

export function renderFortuneStory(name, palja, noble) {
  const host = document.getElementById("fortune-story-section");
  if (!host) return;
  if (!palja) { host.innerHTML = ""; return; }
  try {
    const story = evaluateSajuStory(palja, noble);
    if (!story || !story.issues || !story.issues.length) { host.innerHTML = ""; return; }
    const origin = (typeof location !== "undefined" && location.origin && /^https?:/.test(location.protocol)) ? location.origin : "https://saju-match.com";
    renderStoryInto(host, story, { name: name || "", shareUrl: origin + "/#fortune" }, false);
  } catch (e) {
    console.warn("[story] fortune render failed:", e && e.message || e);
    host.innerHTML = "";
  }
}
