/* ============================================================
 * 사주매치 · 「상세 만세력」 대운(大運)별 해석 생성기 (manseryeok-luck-readings.js v2)
 *  - 대운 하나마다 2~4문장 해석 · 핵심 키워드 2~3개 · 톤(길/중립/주의)을 만든다.
 *  - 문장은 나이·생애주기 같은 일반론을 쓰지 않고 사주 요소로만 엮는다(순서 고정):
 *      ① 대운 간지의 십신 — 일간과의 오행 관계(생·극)에서 왜 그 십신인지
 *      ② 일간 강약 → 용신·희신·기신(조후·통관) 역할
 *      ③ 원국 오행 보충·과다
 *      ④ 원국과의 합·충·형·해·삼합·방합
 *      ⑤ 톤·십신별 실천 조언
 *    (기간 "19~28세(2001~2010)" 표기는 문장 첫머리의 시간 범위로만 쓴다.)
 *  - 재료(계산된 결과만 읽는다 — 대운 산출 computeLuck 은 건드리지 않는다):
 *      · 대운 천간·지지의 십신과 오행 (원국 일간과의 관계)
 *      · 용신·희신·기신·조후·통관 (result.yongsin)
 *      · 원국 오행 비중 (result.elementPcts) — 없던/얇던/두터운/고른 오행
 *      · 일간 강약 (result.strength) — 신강/신약에 따라 어느 쪽으로 작용하는지
 *      · 대운 지지·천간 ↔ 원국 지지·천간의 육합·충·형·해·삼합·방합·천간 합·충
 *  - 대운을 천간 5년·지지 5년으로 나눠 보는 관점에 따라 앞 5년(천간)·뒤 5년(지지)을 밝힌다.
 *  - 단정·공포 표현 없이 부정적인 결은 '주의할 점 / 관리 포인트'로 완화해 쓴다.
 *  - DOM·저장소와 무관한 순수 함수만 담는다(같은 입력 → 같은 문장).
 * ============================================================ */

import { elOfChar, relationOf } from "./manseryeok-calc.js?v=5";
import { ELEMENT_HAN } from "./manseryeok-data.js?v=5";

/* ---------- 1) 작은 표 ---------- */
const REL_OF_GOD = {
  "비견": "비겁", "겁재": "비겁", "식신": "식상", "상관": "식상",
  "편재": "재성", "정재": "재성", "편관": "관성", "정관": "관성",
  "편인": "인성", "정인": "인성"
};
const GOD_JA = {
  "비견": "比肩", "겁재": "劫財", "식신": "食神", "상관": "傷官",
  "편재": "偏財", "정재": "正財", "편관": "偏官", "정관": "正官",
  "편인": "偏印", "정인": "正印"
};

/* 한글 조사용 받침 여부 (한국어 독음 기준) */
const EL_FINAL = { "목": true, "화": false, "토": false, "금": true, "수": false };
const GOD_FINAL = {
  "비견": true, "겁재": false, "식신": true, "상관": true, "편재": false,
  "정재": false, "편관": true, "정관": true, "편인": true, "정인": true
};
const BRANCH_FINAL = {
  "子": false, "丑": true, "寅": true, "卯": false, "辰": true, "巳": false,
  "午": false, "未": false, "申": true, "酉": false, "戌": true, "亥": false
};
const STEM_FINAL = {
  "甲": true, "乙": true, "丙": true, "丁": true, "戊": false,
  "己": false, "庚": true, "辛": true, "壬": true, "癸": false
};
const elKo = (el) => `${ELEMENT_HAN[el] || ""}(${el})`;
const elJa = (el) => ELEMENT_HAN[el] || "";
const josaI = (el) => (EL_FINAL[el] ? "이" : "가");
const josaEun = (el) => (EL_FINAL[el] ? "은" : "는");
const godI = (god) => (GOD_FINAL[god] ? "이" : "가");
const godEun = (god) => (GOD_FINAL[god] ? "은" : "는");
const godRa = (god) => (GOD_FINAL[god] ? "이라" : "라");
const branchWa = (b) => (BRANCH_FINAL[b] ? "과" : "와");

/* ---------- 2) 십신 문구 ---------- */
const TEN_GOD_DESC = {
  ko: {
    "비견": "내 이름과 주도권을 세우는 힘",
    "겁재": "경쟁 속에서 과감하게 치고 나가는 추진력",
    "식신": "꾸준히 먹고 살리는 재능과 여유",
    "상관": "틀을 깨는 재기와 뾰족한 표현",
    "편재": "기회를 잡아 판을 넓히는 활동력",
    "정재": "벌고 지키는 현실적인 살림 감각",
    "편관": "압박을 뚫고 책임을 지는 도전 정신",
    "정관": "직책·자격·규율로 인정받는 자리",
    "편인": "낯선 공부와 직관·손맛 있는 기술",
    "정인": "스승·자격·문서로 채워지는 배움"
  }
};
/* ja 쪽 설명 (한글 십신 키 그대로 사용) */
const GOD_DESC_JA = {
  "비견": "自分の名前と主導権を立てる力", "겁재": "競争の中で思い切って前に出る推進力",
  "식신": "コツコツと暮らしを養う才能と余裕", "상관": "枠を破る才気と鋭い表現",
  "편재": "機会をつかんで場を広げる活動力", "정재": "稼いで守る現実的な暮らしの感覚",
  "편관": "圧を抜けて責任を負う挑戦心", "정관": "役職・資格・規律で認められる立場",
  "편인": "慣れない学びと直感、手に職の技術", "정인": "師・資格・書類で満たされる学び"
};

/* 대운 칩에 붙는 한 줄 키워드 (4~6자) */
const HEADLINE = {
  ko: {
    "비겁": { good: "함께 개척", neutral: "주도권 경쟁", caution: "경쟁 주의" },
    "식상": { good: "재능 개화", neutral: "표현과 시도", caution: "말·행동 조율" },
    "재성": { good: "결실과 확장", neutral: "재물 다지기", caution: "지출 관리" },
    "관성": { good: "책임과 도약", neutral: "책임·규율", caution: "압박 관리" },
    "인성": { good: "배움과 채움", neutral: "공부·정리", caution: "휴식·정리" }
  },
  ja: {
    "비겁": { good: "仲間と開拓", neutral: "主導権争い", caution: "競争に注意" },
    "식상": { good: "才能開花", neutral: "表現と試み", caution: "言動を調整" },
    "재성": { good: "実りと拡大", neutral: "財を整える", caution: "出費の管理" },
    "관성": { good: "責任と飛躍", neutral: "責任・規律", caution: "重圧の管理" },
    "인성": { good: "学びと充填", neutral: "勉強・整理", caution: "休息・整理" }
  }
};
/* 카드 안 핵심 키워드 태그 */
const KEYWORD_SPECIFIC = {
  ko: {
    "비견": "자기 주도", "겁재": "경쟁·추진", "식신": "재능·여유", "상관": "재기·표현",
    "편재": "판 넓히기", "정재": "현실·살림", "편관": "도전·돌파", "정관": "직책·자격",
    "편인": "낯선 배움", "정인": "배움·후원"
  },
  ja: {
    "비견": "自分の軸", "겁재": "競争・推進", "식신": "才能・余裕", "상관": "才気・表現",
    "편재": "場を広げる", "정재": "現実・暮らし", "편관": "挑戦・突破", "정관": "役職・資格",
    "편인": "新しい学び", "정인": "学び・後押し"
  }
};
const IL_KEYWORD = {
  ko: {
    chung: "이동·변화", hyeong: "조율·정리", hae: "거리 조절", yukhap: "인연·안정",
    hapHyeong: "애증·조율", jahyeong: "반복 점검", samhap: "기운 결집", banghap: "기운 결집",
    stemChung: "생각·현실 조율", stemHap: "사람·일 결속"
  },
  ja: {
    chung: "移動・変化", hyeong: "調整・整理", hae: "距離の調整", yukhap: "縁・安定",
    hapHyeong: "絆と摩擦", jahyeong: "繰り返し点検", samhap: "気の結集", banghap: "気の結集",
    stemChung: "思考と現実の調整", stemHap: "人と仕事の結束"
  }
};
const REL_KEYWORD = {
  ko: { "비겁": "자기 주도", "식상": "표현과 창작", "재성": "성과와 실리", "관성": "책임과 자리", "인성": "배움과 회복" },
  ja: { "비겁": "自主独立", "식상": "表現と創作", "재성": "成果と実り", "관성": "責任と立場", "인성": "学びと充電" }
};
const EXTRA_KEYWORD = {
  ko: { fill: "빈칸 채우기", excess: "과다 주의" },
  ja: { fill: "空白を埋める", excess: "過多に注意" }
};

/* 오늘의 운세 '운 흐름' 등에서 쓰는 대운 한 줄 요약 */
const SUMMARY_BODY = {
  ko: {
    good: {
      "비겁": "사람과 함께 움직이는 일이 잘 풀려요",
      "식상": "재능과 표현을 밖으로 꺼내는 일이 잘 풀려요",
      "재성": "성과와 살림이 손에 잡혀요",
      "관성": "책임과 자리가 따라와요",
      "인성": "배움과 자격이 쌓여요"
    },
    caution: {
      "비겁": "고집과 경쟁을 덜어 내는 게 핵심이에요",
      "식상": "말과 행동을 한 박자 늦추는 게 핵심이에요",
      "재성": "욕심과 지출을 재는 게 핵심이에요",
      "관성": "책임과 압박을 나누는 게 핵심이에요",
      "인성": "생각을 줄이고 몸을 먼저 움직이는 게 핵심이에요"
    },
    neutral: (ganGod, zhiGod) => `${ganGod}·${zhiGod}이 함께 흘러 좋고 나쁨이 한쪽으로 기울지 않아요`
  },
  ja: {
    good: {
      "비겁": "仲間と一緒に動くことが進みやすい時",
      "식상": "才能と表現を外へ出すことが進みやすい時",
      "재성": "成果と暮らしが手に取れる時",
      "관성": "責任と立場がついてくる時",
      "인성": "学びと資格が積み重なる時"
    },
    caution: {
      "비겁": "頑固さと競争心を削ることが鍵です",
      "식상": "言葉と行動を一拍遅らせることが鍵です",
      "재성": "欲と出費を測ることが鍵です",
      "관성": "責任と重圧を分けることが鍵です",
      "인성": "考えを減らし体を先に動かすことが鍵です"
    },
    neutral: (ganGod, zhiGod) => `${GOD_JA[ganGod] || ganGod}・${GOD_JA[zhiGod] || zhiGod}がともに流れ、良し悪しが片方に偏りません`
  }
};

/* 톤별 한 줄 조언 */
const ADVICE = {
  ko: {
    "비겁": {
      good: "살려 둘 점은 사람과 힘을 합치는 것 — 돈 거래는 문서로 남기고, 경쟁은 함께 이기는 쪽으로 돌리세요.",
      neutral: "내 주도권이 몫몫이 커지는 흐름 — 동료·형제와의 금전 거래만 한 번 더 확인하세요.",
      caution: "주의할 점은 고집과 경쟁이 커지는 것 — 크게 벌리기보다 가진 것을 지키고, 돈 거래는 문서로 남기세요."
    },
    "식상": {
      good: "살려 둘 점은 배운 것을 글로·말로 남기는 것 — 벌여 놓은 일은 하나씩 끝내는 습관이 약이에요.",
      neutral: "재능과 표현을 꾸준히 쌓는 흐름 — 말과 행동의 속도를 맞추면 다음 흐름이 쉬워져요.",
      caution: "주의할 점은 말과 행동이 앞서는 것 — 약속과 계약은 한 번 더 확인하고, 기운을 너무 밖으로 쓰지 마세요."
    },
    "재성": {
      good: "살려 둘 점은 버는 만큼 지키는 장부 — 수입과 지출을 함께 기록하면 이 흐름이 오래가요.",
      neutral: "돈과 일의 균형을 점검하는 흐름 — 수입·지출을 함께 기록해 보세요.",
      caution: "주의할 점은 욕심과 지출이 같이 커지는 것 — 크게 벌리기보다 지키고 재는 쪽이 안전해요."
    },
    "관성": {
      good: "살려 둘 점은 맡은 일을 기록으로 남기는 것 — 일이 몰릴 땐 우선순위를 먼저 정하세요.",
      neutral: "책임과 규율을 차분히 익히는 흐름 — 무리한 승부보다 맡은 일을 정확히 해 두세요.",
      caution: "주의할 점은 책임과 압박이 몸으로 오는 것 — 잠과 식사를 챙기고 맡은 일은 잘게 나눠 처리하세요."
    },
    "인성": {
      good: "살려 둘 점은 배움과 자격에 쓴 시간 — 생각만 길어지지 않게 작은 결과물부터 만들어 보세요.",
      neutral: "배움과 정리를 차분히 쌓는 흐름 — 미루지 않게 일정을 크게 잡아 두세요.",
      caution: "주의할 점은 생각만 늘고 실행이 늦어지는 것 — 고민은 시간을 정해 두고 몸을 먼저 움직이세요."
    }
  },
  ja: {
    "비겁": {
      good: "生かす点は仲間と力を合わせること — お金のやり取りは文書に残し、競争は一緒に勝つ方向へ。",
      neutral: "主導権が強くなる流れ — 同僚・兄弟との金銭のやり取りだけはもう一度確認を。",
      caution: "注意点は頑固さと競争心が強まること — 大きく広げるより持ちものを守り、お金のやり取りは文書に残しましょう。"
    },
    "식상": {
      good: "生かす点は学んだことを文章や言葉に残すこと — 広げたことは一つずつ終える習慣を。",
      neutral: "才能と表現をコツコツ積む流れ — 言葉と行動の速度を合わせると次の流れが楽になります。",
      caution: "注意点は言葉と行動が先走ること — 約束と契約はもう一度確かめ、気を外へ使いすぎないように。"
    },
    "재성": {
      good: "生かす点は稼いだ分を守る帳簿 — 収入と支出を一緒に記録するとこの流れが長持ちします。",
      neutral: "お金と仕事のバランスを見直す流れ — 収入・支出を一緒に記録してみましょう。",
      caution: "注意点は欲と出費が一緒に膨らむこと — 大きく広げるより守って測る側が安全です。"
    },
    "관성": {
      good: "生かす点は任された仕事を記録に残すこと — 仕事が重なったら優先順位を先に決めて。",
      neutral: "責任と規律を落ち着いて身につける流れ — 無理な勝負より任されたことを正確に。",
      caution: "注意点は責任と重圧が体に出ること — 睡眠と食事を整え、任された仕事は細かく分けて処理しましょう。"
    },
    "인성": {
      good: "生かす点は学びと資格に使った時間 — 考えるばかりにならないよう小さな成果物から作ってみて。",
      neutral: "学びと整理を落ち着いて積む流れ — 後回しにしないよう予定を大きく取っておきましょう。",
      caution: "注意点は考えばかりが増えて行動が遅れること — 悩む時間を決め、体を先に動かしましょう。"
    }
  }
};

/* ---------- 3) 합·충·형·해 표 (saju-fortune-calc.js 와 같은 값) ---------- */
const YUKHAP = { "子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯", "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午" };
const YUKHAP_EL = { "子丑": "토", "寅亥": "목", "卯戌": "화", "辰酉": "금", "巳申": "수", "午未": "토" };
const CHUNG = { "子": "午", "午": "子", "丑": "未", "未": "丑", "寅": "申", "申": "寅", "卯": "酉", "酉": "卯", "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳" };
const HAE = { "子": "未", "未": "子", "丑": "午", "午": "丑", "寅": "巳", "巳": "寅", "卯": "辰", "辰": "卯", "申": "亥", "亥": "申", "酉": "戌", "戌": "酉" };
const HYEONG_PAIRS = [
  ["寅", "巳"], ["巳", "申"], ["寅", "申"],
  ["丑", "戌"], ["戌", "未"], ["丑", "未"],
  ["子", "卯"]
];
const SELF_HYEONG = ["辰", "午", "酉", "亥"];
const SAMHAP = [
  { name: "寅午戌", branches: ["寅", "午", "戌"], el: "화" },
  { name: "申子辰", branches: ["申", "子", "辰"], el: "수" },
  { name: "巳酉丑", branches: ["巳", "酉", "丑"], el: "금" },
  { name: "亥卯未", branches: ["亥", "卯", "未"], el: "목" }
];
const BANGHAP = [
  { name: "寅卯辰", branches: ["寅", "卯", "辰"], el: "목" },
  { name: "巳午未", branches: ["巳", "午", "未"], el: "화" },
  { name: "申酉戌", branches: ["申", "酉", "戌"], el: "금" },
  { name: "亥子丑", branches: ["亥", "子", "丑"], el: "수" }
];
const STEM_HAP = [["甲", "己", "토"], ["乙", "庚", "금"], ["丙", "辛", "수"], ["丁", "壬", "목"], ["戊", "癸", "화"]];
const STEM_CHUNG = [["甲", "庚"], ["乙", "辛"], ["丙", "壬"], ["丁", "癸"]];

const POS = {
  ko: {
    year: { label: "년지", stem: "년간", arena: "집안·초년의 자리" },
    month: { label: "월지", stem: "월간", arena: "일·직장과 소속" },
    day: { label: "일지", stem: "일간", arena: "생활의 터와 가까운 관계" },
    time: { label: "시지", stem: "시간", arena: "자녀·후배·앞날 계획" }
  },
  ja: {
    year: { label: "年支", stem: "年干", arena: "家・幼年期の場" },
    month: { label: "月支", stem: "月干", arena: "仕事・職場と所属" },
    day: { label: "日支", stem: "日干", arena: "暮らしの場と近い関係" },
    time: { label: "時支", stem: "時干", arena: "子孫・後輩・先の計画" }
  }
};
const POS_W = { day: 1, month: 0.8, year: 0.5, time: 0.4 };
const TYPE_PRIORITY = ["chung", "hapHyeong", "hyeong", "hae", "yukhap", "jahyeong"];
const NOTE_PRIORITY = { day: 10, month: 9, completion: 8, stemDay: 7, stemMonth: 6.5, year: 5, time: 4 };

/* ---------- 4) 점수 ---------- */
const ROLE_SCORE = { yong: 2.2, hee: 1.5, johu: 0.6, tonggwan: 0.4, gi: -2.0, neutral: 0 };
const DIR_SCORE = {
  "신강": { "비겁": -1.2, "인성": -1.0, "식상": 1.0, "재성": 1.2, "관성": 0.9 },
  "신약": { "비겁": 1.1, "인성": 1.2, "식상": -0.5, "재성": -0.8, "관성": -1.0 }
};
const ZERO_PCT = 10;      // 이 이하 = 얇은 오행 (saju-fortune-calc.js DEFICIENT_PCT 와 같은 값)
const EXCESS_PCT = 30;    // 이 이상 = 과다 오행 (saju-fortune-calc.js EXCESS_PCT 와 같은 값)
const TONE_GOOD_AT = 1.0;
const TONE_CAUTION_AT = -0.8;

/* ---------- 5) 작은 헬퍼 ---------- */
function roleOfElement(el, yongsin) {
  if (!el || !yongsin) return "neutral";
  const yongEl = yongsin.eokbu && yongsin.eokbu.element;
  const heeEl = yongsin.hee && yongsin.hee.element;
  const giEl = yongsin.gi && yongsin.gi.element;
  const johuEl = yongsin.johu && yongsin.johu.element;
  const tongEl = yongsin.tonggwan && yongsin.tonggwan.element;
  if (el === yongEl) return "yong";
  if (el === heeEl) return "hee";
  if (el === giEl) return "gi";
  if (el === johuEl) return "johu";
  if (el === tongEl) return "tonggwan";
  return "neutral";
}
function pctAdjust(el, result) {
  const pct = result && result.elementPcts ? Number(result.elementPcts[el] || 0) : -1;
  if (pct < 0) return 0;
  if (pct === 0) return 0.5;
  if (pct <= ZERO_PCT) return 0.3;
  if (pct >= EXCESS_PCT) return -0.8;
  return 0;
}
function isHyeong(a, b) {
  if (!a || !b) return false;
  if (a === b) return SELF_HYEONG.includes(a);
  return HYEONG_PAIRS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
function yukhapKey(a, b) {
  if (!a || !b) return "";
  if (YUKHAP_EL[a + b]) return a + b;
  if (YUKHAP_EL[b + a]) return b + a;
  return "";
}
const stemI = (s) => (STEM_FINAL[s] ? "이" : "가");
const stemWa = (s) => (STEM_FINAL[s] ? "과" : "와");
const branchI = (b) => (BRANCH_FINAL[b] ? "이" : "가");
/* 한글 받침 판정 — 낱말 끝 글자의 받침 유무로 조사를 고른다 */
function hasBatchim(word) {
  const w = String(word || "");
  const c = w.charCodeAt(w.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28 !== 0;
  return false;
}
const wordI = (w) => (hasBatchim(w) ? "이" : "가");
const copulaKo = (w) => (hasBatchim(w) ? "이에요" : "예요");
const godRo = (god) => (GOD_FINAL[god] ? "으로" : "로");
const josaWa = (el) => (EL_FINAL[el] ? "과" : "와");
const josaEul = (el) => (EL_FINAL[el] ? "을" : "를");
/* 오행 생·극 순서 (상생: 목→화→토→금→수→목, 인성=일간을 생하는 오행) */
const GEN_EL = { "목": "화", "화": "토", "토": "금", "금": "수", "수": "목" };
const RES_EL = { "목": "수", "화": "목", "토": "화", "금": "토", "수": "금" };

/* ---------- 6) 원국과의 합·충·형·해 ---------- */
function analyzeInteractions(result, ganChar, zhiChar) {
  const p = result.palja || {};
  const slots = [
    { key: "day", branch: p.dB, stem: p.dS },
    { key: "month", branch: p.mB, stem: p.mS },
    { key: "year", branch: p.yB, stem: p.yS },
    { key: "time", branch: p.hB, stem: p.hS }
  ].filter((s) => s.branch);

  const notes = [];
  const byKey = {};
  let score = 0;
  const pushNote = (key, make) => {
    if (byKey[key]) return byKey[key];
    const n = make();
    byKey[key] = n;
    notes.push(n);
    return n;
  };

  /* 6-1) 지지 관계 */
  for (const slot of slots) {
    const b = slot.branch;
    const types = [];
    if (CHUNG[b] === zhiChar) types.push("chung");
    if (isHyeong(b, zhiChar)) types.push(b === zhiChar ? "jahyeong" : "hyeong");
    if (HAE[b] === zhiChar) types.push("hae");
    if (YUKHAP[b] === zhiChar) types.push("yukhap");
    if (!types.length) continue;
    let type = TYPE_PRIORITY.find((t) => types.includes(t)) || types[0];
    if (types.includes("yukhap") && types.includes("hyeong")) type = "hapHyeong";

    const w = POS_W[slot.key] || 0.5;
    let sc = 0;
    const hpEl = type === "yukhap" || type === "hapHyeong" ? YUKHAP_EL[yukhapKey(b, zhiChar)] : "";
    const hpRole = hpEl ? roleOfElement(hpEl, result.yongsin) : "";
    if (type === "chung") sc = -0.8 * w;
    else if (type === "hyeong") sc = -0.5 * w;
    else if (type === "hae") sc = -0.3 * w;
    else if (type === "yukhap") sc = 0.5 * w + (hpRole === "yong" || hpRole === "hee" ? 0.15 : hpRole === "gi" ? -0.15 : 0);
    else if (type === "jahyeong") sc = -0.3 * w;
    else if (type === "hapHyeong") sc = (-0.5 + 0.3) * w;
    score += sc;

    const n = pushNote(`${type}|${b}`, () => ({
      type, branch: b, posKeys: [], el: hpEl || "", priority: 0, score: 0
    }));
    if (!n.posKeys.includes(slot.key)) n.posKeys.push(slot.key);
    n.priority = Math.max(n.priority, NOTE_PRIORITY[slot.key] || 4);
    n.score += sc;
  }

  /* 6-2) 삼합·방합 완성 (대운 지지가 마지막 조각을 채울 때) */
  const natalBranches = [p.yB, p.mB, p.dB, p.hB].filter(Boolean);
  const groups = SAMHAP.map((g) => Object.assign({ kind: "삼합" }, g))
    .concat(BANGHAP.map((g) => Object.assign({ kind: "방합" }, g)));
  for (const g of groups) {
    if (!g.branches.includes(zhiChar)) continue;
    if (g.branches.every((b) => natalBranches.includes(b))) continue; // 이미 원국에 완성
    if (g.branches.every((b) => b === zhiChar || natalBranches.includes(b))) {
      const role = roleOfElement(g.el, result.yongsin);
      const sc = role === "yong" || role === "hee" ? 0.6 : role === "gi" ? -0.5 : 0.2;
      score += sc;
      const nb = g.branches.filter((b) => b !== zhiChar && natalBranches.includes(b));
      notes.push({
        type: g.kind === "삼합" ? "samhap" : "banghap",
        kind: g.kind, name: g.name, el: g.el, natalBranches: nb,
        posKeys: [], priority: NOTE_PRIORITY.completion, score: sc
      });
      break;
    }
  }

  /* 6-3) 천간 합·충 (일간·월간까지만) */
  for (const slot of slots) {
    if (slot.key !== "day" && slot.key !== "month") continue;
    if (!slot.stem) continue;
    const isDay = slot.key === "day";
    const hap = STEM_HAP.find(([a, b]) => (a === ganChar && b === slot.stem) || (b === ganChar && a === slot.stem));
    if (hap) {
      const sc = isDay ? 0.25 : 0.2;
      score += sc;
      const n = pushNote(`stemHap|${slot.key}`, () => ({
        type: "stemHap", branch: "", stem: slot.stem, el: hap[2], posKeys: [], priority: 0, score: 0
      }));
      if (!n.posKeys.includes(slot.key)) n.posKeys.push(slot.key);
      n.priority = Math.max(n.priority, isDay ? NOTE_PRIORITY.stemDay : NOTE_PRIORITY.stemMonth);
    }
    const chung = STEM_CHUNG.find(([a, b]) => (a === ganChar && b === slot.stem) || (b === ganChar && a === slot.stem));
    if (chung) {
      const sc = isDay ? -0.4 : -0.25;
      score += sc;
      const n = pushNote(`stemChung|${slot.key}`, () => ({
        type: "stemChung", branch: "", stem: slot.stem, el: "", posKeys: [], priority: 0, score: 0
      }));
      if (!n.posKeys.includes(slot.key)) n.posKeys.push(slot.key);
      n.priority = Math.max(n.priority, isDay ? NOTE_PRIORITY.stemDay : NOTE_PRIORITY.stemMonth);
    }
  }

  notes.sort((a, b) => b.priority - a.priority || b.score - a.score);
  return { notes, score };
}

/* ---------- 7) 문장 조립 ---------- */
function uniqueEls(r) {
  const out = [];
  for (const el of [r.ganEl, r.zhiEl]) if (el && !out.includes(el)) out.push(el);
  return out;
}

/* S1 — 대운 간지의 십신: 일간과의 오행 관계(생·극)로 왜 그 십신인지 밝힌다 */
const REL_PHRASE_KO = {
  "비겁": (day, el, dayEl) => `일간 ${day}${josaWa(dayEl)} 같은 ${elKo(el)} 기운`,
  "식상": (day, el, dayEl) => `일간 ${day}${josaI(dayEl)} 생해 주는 ${elKo(el)} 기운`,
  "재성": (day, el, dayEl) => `일간 ${day}${josaI(dayEl)} 극해 다스리는 ${elKo(el)} 기운`,
  "관성": (day, el, dayEl) => `일간 ${day}${josaEul(dayEl)} 극하는 ${elKo(el)} 기운`,
  "인성": (day, el, dayEl) => `일간 ${day}${josaEul(dayEl)} 생해 주는 ${elKo(el)} 기운`
};
function relPhraseKo(rel, dayH, dayEl, el) {
  const fn = REL_PHRASE_KO[rel];
  return fn ? fn(dayH, el, dayEl) : `${elKo(el)} 기운`;
}
const REL_PHRASE_JA = {
  "비겁": (day, el) => `日干の${day}と同じ${elJa(el)}`,
  "식상": (day, el) => `日干の${day}が生む${elJa(el)}`,
  "재성": (day, el) => `日干の${day}が剋する${elJa(el)}`,
  "관성": (day, el) => `日干の${day}を剋する${elJa(el)}`,
  "인성": (day, el) => `日干の${day}を生む${elJa(el)}`
};
function relPhraseJa(rel, dayH, dayEl, el) {
  const fn = REL_PHRASE_JA[rel];
  return fn ? fn(dayH, el) : elJa(el);
}

function buildS1Ko(r) {
  const period = `${r.startAge}~${r.endAge}세(${r.startYear}~${r.endYear})의`;
  const desc = TEN_GOD_DESC.ko;
  const d1 = desc[r.ganGod] || "";
  const d2 = desc[r.zhiGod] || "";
  const dayH = `${r.dayStem}${ELEMENT_HAN[r.dayEl] || ""}`;
  const rel1 = relPhraseKo(r.ganRel, dayH, r.dayEl, r.ganEl);
  const rel2 = relPhraseKo(r.zhiRel, dayH, r.dayEl, r.zhiEl);
  if (r.ganEl === r.zhiEl) {
    if (r.ganGod === r.zhiGod) {
      return `${period} ${r.gz} 대운은 천간 ${r.ganChar}·지지 ${r.zhiChar}${branchI(r.zhiChar)} 모두 ${r.ganGod}${godRo(r.ganGod)} ${rel1}이라 — 10년 내내 ${d1}${wordI(d1)} 이어지는 대운이에요.`;
    }
    return `${period} ${r.gz} 대운은 천간 ${r.ganChar}${stemI(r.ganChar)} ${r.ganGod}${godRo(r.ganGod)}, 지지 ${r.zhiChar}${branchI(r.zhiChar)} ${r.zhiGod}${godRo(r.zhiGod)} ${rel1}이라 — 앞 5년은 ${d1}, 뒤 5년은 ${d2}${wordI(d2)} 실리는 대운이에요.`;
  }
  return `${period} ${r.gz} 대운은 천간 ${r.ganChar}${stemI(r.ganChar)} ${r.ganGod}${godRo(r.ganGod)} ${rel1}이라 앞 5년은 ${d1}이고, 지지 ${r.zhiChar}${branchI(r.zhiChar)} ${r.zhiGod}${godRo(r.zhiGod)} ${rel2}이라 뒤 5년은 ${d2}${wordI(d2)} 실리는 10년이에요.`;
}

function buildS1Ja(r) {
  const period = `${r.startAge}~${r.endAge}歳（${r.startYear}~${r.endYear}）の`;
  const dayH = `${r.dayStem}${ELEMENT_HAN[r.dayEl] || ""}`;
  const d1 = GOD_DESC_JA[r.ganGod] || "";
  const d2 = GOD_DESC_JA[r.zhiGod] || "";
  const rel1 = relPhraseJa(r.ganRel, dayH, r.dayEl, r.ganEl);
  const rel2 = relPhraseJa(r.zhiRel, dayH, r.dayEl, r.zhiEl);
  const g1 = GOD_JA[r.ganGod] || r.ganGod;
  const g2 = GOD_JA[r.zhiGod] || r.zhiGod;
  if (r.ganEl === r.zhiEl) {
    if (r.ganGod === r.zhiGod) {
      return `${period}${r.gz}大運は、天干${r.ganChar}・地支${r.zhiChar}はともに${rel1}なので${g1}が重なり、10年を通じて${d1}が続く大運です。`;
    }
    return `${period}${r.gz}大運は、天干${r.ganChar}（${g1}）・地支${r.zhiChar}（${g2}）はともに${rel1}なので、前半5年は${d1}、後半5年は${d2}の流れです。`;
  }
  return `${period}${r.gz}大運は、天干${r.ganChar}（${g1}）は${rel1}なので、前半5年は${d1}、地支${r.zhiChar}（${g2}）は${rel2}なので、後半5年は${d2}の流れです。`;
}

/* S2 — 일간 강약 → 용신·희신·기신(조후·통관) 역할 */
function roleGroups(r) {
  const out = [];
  for (const el of uniqueEls(r)) {
    const role = roleOfElement(el, r.yongsin);
    const g = out.find((x) => x.role === role);
    if (g) g.els.push(el); else out.push({ role, els: [el] });
  }
  return out;
}
function roleDescKo(role, r) {
  const strong = r.strength.label === "신강";
  const tg = (r.yongsin && r.yongsin.tonggwan) || {};
  switch (role) {
    case "yong": return strong ? "넘치는 기운을 밖으로 써 내는 용신 자리" : "부족한 기운을 채워 주는 용신 자리";
    case "hee": return "용신을 도와 주는 희신 자리";
    case "gi": return strong ? "이미 넘치는 힘을 더 보태는 원국의 기신 자리" : "부족한 기운을 더 내보내게 하는 원국의 기신 자리";
    case "johu": return "태어난 계절의 조후를 다스리는 기운";
    case "tonggwan": {
      const ctrl = ELEMENT_HAN[tg.ctrlEl] || "";
      const target = ELEMENT_HAN[tg.targetEl] || "";
      return ctrl && target ? `${ctrl}${josaWa(tg.ctrlEl)} ${target} 사이를 이어 주는 통관 기운` : "원국에서 맞선 기운을 이어 주는 통관 기운";
    }
    default: return "용신·기신 어느 쪽도 아닌 무난한 자리";
  }
}
function roleDescJa(role, r) {
  const strong = r.strength.label === "신강";
  const tg = (r.yongsin && r.yongsin.tonggwan) || {};
  switch (role) {
    case "yong": return strong ? "あふれる気を外へ活かす用神の位置" : "足りない気を補う用神の位置";
    case "hee": return "用神を助ける喜神の位置";
    case "gi": return strong ? "すでに強い力をさらに足す命式の忌神の位置" : "足りない力をさらに削ぐ命式の忌神の位置";
    case "johu": return "生まれた季節の調候を整える気";
    case "tonggwan": {
      const ctrl = elJa(tg.ctrlEl || "");
      const target = elJa(tg.targetEl || "");
      return ctrl && target ? `${ctrl}と${target}の間をつなぐ通関の気` : "命式でぶつかる気をつなぐ通関の気";
    }
    default: return "用神・忌神のどちらでもない穏やかな位置";
  }
}
const NEG_NOTE_TYPES = ["chung", "hyeong", "hae", "hapHyeong", "jahyeong", "stemChung"];
const REL_JA = { "비겁": "比劫", "식상": "食傷", "재성": "財星", "관성": "官星", "인성": "印星" };
function dirBalance(r) {
  const tbl = DIR_SCORE[r.strength.label === "신강" ? "신강" : "신약"] || {};
  return 0.4 * (tbl[r.ganRel] || 0) + 0.6 * (tbl[r.zhiRel] || 0);
}
function hasNegativeNote(r) {
  return (r.notes || []).some((n) => {
    if (NEG_NOTE_TYPES.includes(n.type)) return true;
    if ((n.type === "yukhap" || n.type === "samhap" || n.type === "banghap") && roleOfElement(n.el, r.yongsin) === "gi") return true;
    return false;
  });
}
function buildS2Ko(r) {
  const dayH = `${r.dayStem}${ELEMENT_HAN[r.dayEl] || ""}`;
  const peer = ELEMENT_HAN[r.dayEl] || "";
  const res = ELEMENT_HAN[RES_EL[r.dayEl] || ""] || "";
  const strong = r.strength.label === "신강";
  const strongKo = strong ? "신강" : "신약";
  const ratio = r.strength.ratioPct != null ? ` ${r.strength.ratioPct}%로` : "";
  const base = `일간 ${dayH}${josaEun(r.dayEl)} 비겁(${peer})·인성(${res}) 도움 기운이${ratio} ${strongKo}한 편이라`;
  const groups = roleGroups(r);
  if (!groups.length) return "";
  const roleTxt = groups.map((g) => {
    const lastEl = g.els[g.els.length - 1];
    return `${g.els.map((el) => elKo(el)).join("·")}${josaEun(lastEl)} ${roleDescKo(g.role, r)}`;
  }).join(", ");
  const lastDesc = roleDescKo(groups[groups.length - 1].role, r);
  const hasFav = groups.some((g) => g.role === "yong" || g.role === "hee");
  const hasGi = groups.some((g) => g.role === "gi");
  if (r.tone === "good" && hasFav) return `${base}, ${roleTxt}${copulaKo(lastDesc)}.`;
  if (r.tone === "good") {
    const rels = [...new Set([r.ganRel, r.zhiRel].filter(Boolean))].join("·");
    const tail = strong
      ? `신강한 일간이 ${rels} 쪽으로 기운을 써 내는 방향이라 힘을 살려 주는 대운이에요`
      : `신약한 일간이 ${rels} 쪽에서 힘을 받는 방향이라 반가운 대운이에요`;
    return `${base}, ${roleTxt}${copulaKo(lastDesc)} — ${tail}.`;
  }
  if (r.tone === "caution" && hasGi) {
    const bal = strong ? "덜어 내고 균형을 잡는 쪽이 중요해요" : "기운을 아끼고 몸을 먼저 챙기는 쪽이 중요해요";
    return `${base}, ${roleTxt}${copulaKo(lastDesc)} — ${bal}.`;
  }
  if (r.tone === "caution") {
    const dir = dirBalance(r);
    const neg = hasNegativeNote(r);
    let tail;
    if (dir < 0 && neg) tail = strong
      ? "이미 신강한 일간에 기운이 더 실리는 방향에 원국과의 충·형·해가 겹쳐 흔들리기 쉬우니, 재어 가며 가는 게 좋은 대운이에요"
      : "신약한 일간의 기운이 더 빠져나가는 방향에 원국과의 충·형·해가 겹쳐 흔들리기 쉬우니, 재어 가며 가는 게 좋은 대운이에요";
    else if (dir < 0) tail = strong
      ? "이미 신강한 일간에 기운이 더 실리는 방향이라, 재어 가며 가는 게 좋은 대운이에요"
      : "신약한 일간의 기운이 더 빠져나가는 방향이라, 재어 가며 가는 게 좋은 대운이에요";
    else if (neg) tail = "원국과의 충·형·해가 겹쳐 흔들리기 쉬우니, 재어 가며 가는 게 좋은 대운이에요";
    else tail = "원국의 기운이 한쪽으로 쏠리기 쉬우니, 재어 가며 가는 게 좋은 대운이에요";
    return `${base}, ${roleTxt}${copulaKo(lastDesc)} — ${tail}.`;
  }
  return `${base}, ${roleTxt} — 좋고 나쁨이 한쪽으로 기울지 않아요.`;
}
function buildS2Ja(r) {
  const dayH = `${r.dayStem}${ELEMENT_HAN[r.dayEl] || ""}`;
  const peer = elJa(r.dayEl);
  const res = elJa(RES_EL[r.dayEl] || "");
  const strong = r.strength.label === "신강";
  const strongJa = strong ? "身強" : "身弱";
  const ratio = r.strength.ratioPct != null ? `${r.strength.ratioPct}%で` : "";
  const base = `日干の${dayH}は比劫（${peer}）・印星（${res}）の助けの気が${ratio}${strongJa}なので`;
  const groups = roleGroups(r);
  if (!groups.length) return "";
  const roleTxt = groups.map((g) => `${g.els.map(elJa).join("・")}は${roleDescJa(g.role, r)}`).join("、");
  const hasFav = groups.some((g) => g.role === "yong" || g.role === "hee");
  const hasGi = groups.some((g) => g.role === "gi");
  if (r.tone === "good" && hasFav) return `${base}、${roleTxt}です。`;
  if (r.tone === "good") {
    const rels = [...new Set([r.ganRel, r.zhiRel].filter(Boolean))].map((x) => REL_JA[x] || x).join("・");
    const tail = strong
      ? `身強の日干が${rels}へ気を出す方向で、力を生かせる大運です`
      : `身弱の日干が${rels}から力を受ける方向で、追い風の大運です`;
    return `${base}、${roleTxt} — ${tail}。`;
  }
  if (r.tone === "caution" && hasGi) {
    const bal = strong ? "削って整えることが大事です" : "気をためて体を先に整えることが大事です";
    return `${base}、${roleTxt} — ${bal}。`;
  }
  if (r.tone === "caution") {
    const dir = dirBalance(r);
    const neg = hasNegativeNote(r);
    let tail;
    if (dir < 0 && neg) tail = strong
      ? "すでに強い日干に気がさらに加わる方向に、命式との衝・刑・害が重なり揺れやすいので、慎重に進めるのがよい大運です"
      : "弱い日干の気がさらに抜ける方向に、命式との衝・刑・害が重なり揺れやすいので、慎重に進めるのがよい大運です";
    else if (dir < 0) tail = strong
      ? "すでに強い日干に気がさらに加わる方向なので、慎重に進めるのがよい大運です"
      : "弱い日干の気がさらに抜ける方向なので、慎重に進めるのがよい大運です";
    else if (neg) tail = "命式との衝・刑・害が重なり揺れやすいので、慎重に進めるのがよい大運です";
    else tail = "命式の気が片方に偏りやすいので、慎重に進めるのがよい大運です";
    return `${base}、${roleTxt} — ${tail}。`;
  }
  return `${base}、${roleTxt} — 良し悪しが片方に偏りません。`;
}

/* S3 — 원국 오행 보충·과다 + 가장 큰 합·충·형·해·삼합·방합 */
function buildS3(r, lang) {
  const mainNote = r.notes && r.notes[0];
  let els = lang === "ja" ? elementClausesJa(r) : elementClausesKo(r);
  if (mainNote && els.length) els = els.slice(0, 1);
  if (!mainNote) els = els.slice(0, 2);
  const parts = els.slice();
  if (mainNote) {
    const nf = lang === "ja" ? noteFormsJa(mainNote, r) : noteFormsKo(mainNote, r);
    if (nf) parts.push(nf);
  }
  return joinClauses(parts, lang);
}

function buildKo(r) {
  const s1 = buildS1Ko(r);
  const s2 = buildS2Ko(r);
  const s3 = buildS3(r, "ko");
  const advTable = ADVICE.ko[r.zhiRel] || ADVICE.ko["비겁"];
  const s4 = advTable[r.tone];
  return [s1, s2, s3, s4].filter(Boolean);
}

function buildJa(r) {
  const s1 = buildS1Ja(r);
  const s2 = buildS2Ja(r);
  const s3 = buildS3(r, "ja");
  const advTable = ADVICE.ja[r.zhiRel] || ADVICE.ja["비겁"];
  const s4 = advTable[r.tone];
  return [s1, s2, s3, s4].filter(Boolean);
}

function elementClausesKo(r) {
  const out = [];
  for (const el of uniqueEls(r)) {
    const pct = Number(r.elementPcts[el] || 0);
    const role = roleOfElement(el, r.yongsin);
    const e = `${elKo(el)}${josaI(el)}`;
    if (pct === 0) {
      if (role === "gi") out.push({
        conn: `원국에 없던 ${e} 처음 들어오지만 기신 쪽이라 낯선 자극을 과하게 받지 않는 게 중요하고`,
        fin: `원국에 없던 ${e} 처음 들어오지만 기신 쪽이라 낯선 자극을 과하게 받지 않는 게 중요해요`
      });
      else out.push({
        conn: `원국에 없던 ${e} 처음 들어와 잘 몰랐던 영역이 열리는 자극이 되고`,
        fin: `원국에 없던 ${e} 처음 들어와 잘 몰랐던 영역이 열리는 자극이 돼요`
      });
    } else if (pct <= ZERO_PCT) {
      if (role === "gi") out.push({
        conn: `원국에 ${pct}%뿐이던 ${e} 더해지지만 기신 쪽이라 과하지 않게 조절하는 게 좋고`,
        fin: `원국에 ${pct}%뿐이던 ${e} 더해지지만 기신 쪽이라 과하지 않게 조절하는 게 좋아요`
      });
      else out.push({
        conn: `원국에 ${pct}%뿐이던 ${e} 보태져 얇던 쪽이 채워지고`,
        fin: `원국에 ${pct}%뿐이던 ${e} 보태져 얇던 쪽이 채워져요`
      });
    } else if (pct >= EXCESS_PCT) {
      out.push({
        conn: `원국에 이미 ${pct}%로 두터운 ${e} 더해져 넘치는 쪽을 덜어 내는 감각이 필요하고`,
        fin: `원국에 이미 ${pct}%로 두터운 ${e} 더해져 넘치는 쪽을 덜어 내는 감각이 필요해요`
      });
    } else {
      if (role === "gi") out.push({
        conn: `원국에 ${pct}%로 자리한 ${e} 더해지지만 기신 쪽이라 과하지 않게 조절하는 게 좋고`,
        fin: `원국에 ${pct}%로 자리한 ${e} 더해지지만 기신 쪽이라 과하지 않게 조절하는 게 좋아요`
      });
      else out.push({
        conn: `원국에 ${pct}%로 자리한 ${e} 더해져 한쪽으로 치우치지 않게 기운을 보태고`,
        fin: `원국에 ${pct}%로 자리한 ${e} 더해져 한쪽으로 치우치지 않게 기운을 보태요`
      });
    }
  }
  return out;
}
function elementClausesJa(r) {
  const out = [];
  for (const el of uniqueEls(r)) {
    const pct = Number(r.elementPcts[el] || 0);
    const role = roleOfElement(el, r.yongsin);
    const e = elJa(el);
    if (pct === 0) {
      if (role === "gi") out.push({
        conn: `命式になかった${e}が初めて入りますが忌神側なので、慣れない刺激を受けすぎないことが大切で`,
        fin: `命式になかった${e}が初めて入りますが忌神側なので、慣れない刺激を受けすぎないことが大切です`
      });
      else out.push({
        conn: `命式になかった${e}が初めて入り、知らなかった領域が開く刺激になり`,
        fin: `命式になかった${e}が初めて入り、知らなかった領域が開く刺激になります`
      });
    } else if (pct <= ZERO_PCT) {
      if (role === "gi") out.push({
        conn: `命式に${pct}%しかなかった${e}が加わりますが忌神側なので、かぶりすぎないよう調えて`,
        fin: `命式に${pct}%しかなかった${e}が加わりますが忌神側なので、かぶりすぎないよう調えましょう`
      });
      else out.push({
        conn: `命式に${pct}%しかなかった${e}が加わり、薄かった側が満たされ`,
        fin: `命式に${pct}%しかなかった${e}が加わり、薄かった側が満たされます`
      });
    } else if (pct >= EXCESS_PCT) {
      out.push({
        conn: `命式にすでに${pct}%と厚い${e}が加わり、あふれる側を削る感覚が必要で`,
        fin: `命式にすでに${pct}%と厚い${e}が加わり、あふれる側を削る感覚が必要です`
      });
    } else {
      if (role === "gi") out.push({
        conn: `命式に${pct}%ある${e}が加わりますが忌神側なので、かぶりすぎないよう調えて`,
        fin: `命式に${pct}%ある${e}が加わりますが忌神側なので、かぶりすぎないよう調えましょう`
      });
      else out.push({
        conn: `命式に${pct}%ある${e}が加わり、片方に偏らず気を支え`,
        fin: `命式に${pct}%ある${e}が加わり、片方に偏らず気を支えます`
      });
    }
  }
  return out;
}

function posListOf(note, lang, kind) {
  const P = POS[lang];
  const list = (note.posKeys || []).map((k) => (kind === "stem" ? (P[k] && P[k].stem) : (P[k] && P[k].label))).filter(Boolean);
  return list.join(lang === "ja" ? "・" : "·");
}
function arenaOf(note, lang) {
  const P = POS[lang];
  const k = (note.posKeys || [])[0];
  return (P[k] && P[k].arena) || "";
}

function noteFormsKo(note, r) {
  const z = r.zhiChar;
  const g = r.ganChar;
  const branch = note.branch;
  const pos = posListOf(note, "ko", note.type.startsWith("stem") ? "stem" : "branch");
  const arena = arenaOf(note, "ko");
  const bWa = branchWa(branch);
  const bI = BRANCH_FINAL[branch] ? "이" : "가";
  switch (note.type) {
    case "chung":
      return {
        conn: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 충해 ${arena}에 이동·변화가 생기기 쉬우니 큰 결정은 서두르지 않는 게 좋고`,
        fin: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 충해 ${arena}에 이동·변화가 생기기 쉬워요 — 큰 결정은 서두르지 말고 절차를 확인하세요`
      };
    case "hyeong":
      return {
        conn: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 형(刑)해 ${arena}에 예민한 마찰이 생기기 쉬우니 말 한마디를 조심하고`,
        fin: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 형(刑)해 ${arena}에 예민한 마찰이 생기기 쉬워요 — 말 한마디와 계약서 한 줄을 챙기세요`
      };
    case "hae":
      return {
        conn: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 해(害)해 ${arena}에서 기대와 어긋남이 은근히 쌓이기 쉬우니 기대는 말로 확인하고`,
        fin: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 해(害)해 ${arena}에서 기대와 어긋남이 은근히 쌓이기 쉬워요 — 기대는 말로 확인하세요`
      };
    case "yukhap": {
      const role = roleOfElement(note.el, r.yongsin);
      if (role === "gi") return {
        conn: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 육합해 ${elKo(note.el)} 기운으로 묶이지만 그 기운이 기신 쪽이라 답답해지지 않게 숨통을 틔우고`,
        fin: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 육합해 ${elKo(note.el)} 기운으로 묶이지만 그 기운이 기신 쪽이라 답답해지지 않게 숨통을 틔워 두세요`
      };
      return {
        conn: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 육합해 ${elKo(note.el)} 기운으로 묶이며 인연이 깊어지거나 뿌리내리는 안정이 생기고`,
        fin: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 육합해 ${elKo(note.el)} 기운으로 묶여, 인연이 깊어지거나 뿌리내리는 안정이 생겨요`
      };
    }
    case "hapHyeong":
      return {
        conn: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 육합이면서 형(刑)도 걸려 가깝게 묶이지만 서로 예민하게 부딪히기 쉬우니 거리를 조금 두고`,
        fin: `지지 ${z}${branchI(z)} ${pos} ${branch}${bWa} 육합이면서 형(刑)도 걸려 가깝게 묶이지만 서로 예민하게 부딪히기 쉬워요 — 좋을수록 거리를 조금 두세요`
      };
    case "jahyeong":
      return {
        conn: `지지 ${z}${branchI(z)} 원국 ${pos} ${branch}${bWa} 같은 글자로 겹쳐(자형) 같은 실수를 반복하지 않게 한 번 더 점검하고`,
        fin: `지지 ${z}${branchI(z)} 원국 ${pos} ${branch}${bWa} 같은 글자로 겹쳐(자형) — 같은 실수를 반복하지 않게 한 번 더 점검하세요`
      };
    case "samhap":
    case "banghap": {
      const nb = (note.natalBranches || []).join("·");
      const role = roleOfElement(note.el, r.yongsin);
      const head = `원국 ${nb}${branchWa(nb.slice(-1))} 함께 ${note.name} ${note.kind}을 이뤄 ${elKo(note.el)} 기운이 크게 결집`;
      if (role === "gi") return {
        conn: `${head}하지만 기신 쪽이라 쏠림이 과해지지 않게 균형을 챙기고`,
        fin: `${head}하지만 기신 쪽이라 쏠림이 과해지지 않게 균형을 챙기세요`
      };
      if (role === "yong" || role === "hee") return {
        conn: `${head}해 원국의 용신·희신에 닿는 반가운 합이 되고`,
        fin: `${head}해요 — 원국의 용신·희신에 닿는 반가운 합이에요`
      };
      return {
        conn: `${head}해 흐름이 한껏 커지고`,
        fin: `${head}해 흐름이 한껏 커져요`
      };
    }
    case "stemHap":
      return {
        conn: `천간 ${g}${stemI(g)} ${pos} ${note.stem}${stemWa(note.stem)} 천간 합을 이뤄 ${arena}에서 사람과 일이 묶이기 쉽고`,
        fin: `천간 ${g}${stemI(g)} ${pos} ${note.stem}${stemWa(note.stem)} 천간 합을 이뤄 ${arena}에서 사람과 일이 묶이기 쉬워요`
      };
    case "stemChung":
      return {
        conn: `천간 ${g}${stemI(g)} ${pos} ${note.stem}${stemWa(note.stem)} 천간 충(沖)을 이뤄 생각과 현실이 부딪치기 쉬우니 급한 결정은 하루 두고 하고`,
        fin: `천간 ${g}${stemI(g)} ${pos} ${note.stem}${stemWa(note.stem)} 천간 충(沖)을 이뤄 생각과 현실이 부딪치기 쉬워요 — 급한 결정은 하루 두고 하세요`
      };
    default:
      return null;
  }
}

function noteFormsJa(note, r) {
  const z = r.zhiChar;
  const g = r.ganChar;
  const branch = note.branch;
  const pos = posListOf(note, "ja", note.type.startsWith("stem") ? "stem" : "branch");
  const arena = arenaOf(note, "ja");
  switch (note.type) {
    case "chung":
      return {
        conn: `地支${z}が${pos}の${branch}と衝し、${arena}に移動・変化が起きやすいので、大きな決断は急がず`,
        fin: `地支${z}が${pos}の${branch}と衝し、${arena}に移動・変化が起きやすいです — 大きな決断は急がず、手順を確かめましょう`
      };
    case "hyeong":
      return {
        conn: `地支${z}が${pos}の${branch}と刑し、${arena}に敏感な摩擦が起きやすいので、ひと言と契約書の一行を確かめ`,
        fin: `地支${z}が${pos}の${branch}と刑し、${arena}に敏感な摩擦が起きやすいです — ひと言と契約書の一行を確かめましょう`
      };
    case "hae":
      return {
        conn: `地支${z}が${pos}の${branch}と害し、${arena}で期待のずれが静かに積もりやすいので、期待は言葉で確かめ`,
        fin: `地支${z}が${pos}の${branch}と害し、${arena}で期待のずれが静かに積もりやすいです — 期待は言葉で確かめましょう`
      };
    case "yukhap": {
      const role = roleOfElement(note.el, r.yongsin);
      if (role === "gi") return {
        conn: `地支${z}が${pos}の${branch}と六合し、${elJa(note.el)}の気で結ばれますが忌神側なので、息苦しくならないよう余白を残し`,
        fin: `地支${z}が${pos}の${branch}と六合し、${elJa(note.el)}の気で結ばれますが忌神側なので、息苦しくならないよう余白を残しましょう`
      };
      return {
        conn: `地支${z}が${pos}の${branch}と六合し、${elJa(note.el)}の気で結ばれて縁が深まるか根を下ろす安定が生まれ`,
        fin: `地支${z}が${pos}の${branch}と六合し、${elJa(note.el)}の気で結ばれて縁が深まるか根を下ろす安定が生まれます`
      };
    }
    case "hapHyeong":
      return {
        conn: `地支${z}が${pos}の${branch}と六合しながら刑もかかり、近く結ばれるほど敏感にぶつかりやすいので少し距離を置き`,
        fin: `地支${z}が${pos}の${branch}と六合しながら刑もかかり、近く結ばれるほど敏感にぶつかりやすいです — 良いほど少し距離を置きましょう`
      };
    case "jahyeong":
      return {
        conn: `地支${z}が命式${pos}の${branch}と同じ文字で重なり（自刑）、同じ失敗を繰り返さないようもう一度点検し`,
        fin: `地支${z}が命式${pos}の${branch}と同じ文字で重なり（自刑）— 同じ失敗を繰り返さないようもう一度点検しましょう`
      };
    case "samhap":
    case "banghap": {
      const nb = (note.natalBranches || []).join("・");
      const role = roleOfElement(note.el, r.yongsin);
      const kindJa = note.type === "samhap" ? "三合" : "方合";
      const head = `命式の${nb}とともに${note.name}${kindJa}を成し、${elJa(note.el)}の気が大きく集まり`;
      if (role === "gi") return {
        conn: `${head}ますが忌神側なので、偏りすぎないよう均衡を整え`,
        fin: `${head}ますが忌神側なので、偏りすぎないよう均衡を整えましょう`
      };
      if (role === "yong" || role === "hee") return {
        conn: `${head}、命式の用神・喜神に届く嬉しい合になり`,
        fin: `${head}、命式の用神・喜神に届く嬉しい合です`
      };
      return { conn: `${head}、流れが大きく広がり`, fin: `${head}、流れが大きく広がります` };
    }
    case "stemHap":
      return {
        conn: `天干${g}が${pos}の${note.stem}と天干合し、${arena}で人と仕事が結びつきやすく`,
        fin: `天干${g}が${pos}の${note.stem}と天干合し、${arena}で人と仕事が結びつきやすいです`
      };
    case "stemChung":
      return {
        conn: `天干${g}が${pos}の${note.stem}と天干衝し、考えと現実がぶつかりやすいので急な決断は一日置き`,
        fin: `天干${g}が${pos}の${note.stem}と天干衝し、考えと現実がぶつかりやすいです — 急な決断は一日置きましょう`
      };
    default:
      return null;
  }
}

function joinClauses(parts, lang) {
  const clean = parts.filter(Boolean);
  if (!clean.length) return "";
  const sep = lang === "ja" ? "、" : ", ";
  const dot = lang === "ja" ? "。" : ".";
  let out = clean.length === 1
    ? clean[0].fin
    : clean.slice(0, -1).map((p) => p.conn).join(sep) + sep + clean[clean.length - 1].fin;
  if (!/[.!?。！？]$/.test(out)) out += dot;
  return out;
}

/* ---------- 8) 키워드 ---------- */
function buildKeywords(r, lang) {
  const kws = [];
  const add = (k) => { if (k && !kws.includes(k)) kws.push(k); };
  add(KEYWORD_SPECIFIC[lang][r.zhiGod]);
  if (r.ganGod !== r.zhiGod) add(KEYWORD_SPECIFIC[lang][r.ganGod]);
  const mainNote = r.notes && r.notes[0];
  if (mainNote) add(IL_KEYWORD[lang][mainNote.type]);
  if (kws.length < 3) {
    for (const el of uniqueEls(r)) {
      const pct = Number(r.elementPcts[el] || 0);
      if (pct === 0 || pct <= ZERO_PCT) { add(EXTRA_KEYWORD[lang].fill); break; }
      if (pct >= EXCESS_PCT) { add(EXTRA_KEYWORD[lang].excess); break; }
    }
  }
  if (kws.length < 2) add(REL_KEYWORD[lang][r.zhiRel] || REL_KEYWORD[lang]["비겁"]);
  if (kws.length < 2) add(lang === "ja" ? "流れを整える" : "흐름 다지기");
  return kws.slice(0, 3);
}

/* ---------- 8-1) 한 줄 요약 ---------- */
function buildSummary(r, lang) {
  const bodyTable = SUMMARY_BODY[lang] || SUMMARY_BODY.ko;
  const body = r.tone === "neutral"
    ? bodyTable.neutral(r.ganGod, r.zhiGod)
    : ((bodyTable[r.tone] || {})[r.zhiRel] || "");
  if (lang === "ja") return `${r.gz}大運（${r.startAge}~${r.endAge}歳）— ${r.headline}。${body}`;
  return `${r.gz} 대운(${r.startAge}~${r.endAge}세) — ${r.headline}. ${body}`;
}

/* ---------- 9) 대운 하나 → 해석 객체 ---------- */
function buildOne(result, d, index, lang, currentYear) {
  const gz = String(d.gz || "");
  const ganChar = gz[0] || "";
  const zhiChar = gz[1] || "";
  const ganGod = d.gan || "";
  const zhiGod = d.zhi || "";
  const ganEl = elOfChar(ganChar);
  const zhiEl = elOfChar(zhiChar);
  const strength = result.strength || {};
  const dayEl = strength.dayEl || elOfChar(result.palja && result.palja.dS);
  const ganRel = REL_OF_GOD[ganGod] || relationOf(dayEl, ganEl);
  const zhiRel = REL_OF_GOD[zhiGod] || relationOf(dayEl, zhiEl);
  const roleGan = roleOfElement(ganEl, result.yongsin);
  const roleZhi = roleOfElement(zhiEl, result.yongsin);
  const dirTable = DIR_SCORE[strength.label === "신강" ? "신강" : "신약"] || DIR_SCORE["신강"];
  const pScore = (el, rel, role) => (ROLE_SCORE[role] || 0) + (dirTable[rel] || 0) + pctAdjust(el, result);
  let total = 0.4 * pScore(ganEl, ganRel, roleGan) + 0.6 * pScore(zhiEl, zhiRel, roleZhi);
  const il = analyzeInteractions(result, ganChar, zhiChar);
  total += il.score;
  const tone = total >= TONE_GOOD_AT ? "good" : total <= TONE_CAUTION_AT ? "caution" : "neutral";

  const startYear = Number(d.startYear) || 0;
  const endYear = Number(d.endYear) || 0;
  const status = currentYear >= startYear && currentYear <= endYear ? "now"
    : currentYear > endYear ? "past" : "future";

  const r = {
    index, gz, ganChar, zhiChar, ganGod, zhiGod, ganEl, zhiEl, ganRel, zhiRel,
    roleGan, roleZhi,
    startAge: d.startAge, endAge: d.endAge, startYear, endYear,
    status, tone, score: Math.round(total * 100) / 100,
    dayStem: result.palja ? result.palja.dS : "", dayEl,
    strength: { label: strength.label === "신강" ? "신강" : "신약", ratioPct: strength.ratioPct },
    yongsin: result.yongsin || {},
    elementPcts: result.elementPcts || {},
    notes: il.notes, interactionScore: Math.round(il.score * 100) / 100
  };

  r.headline = (HEADLINE[lang] || HEADLINE.ko)[zhiRel]
    ? (HEADLINE[lang] || HEADLINE.ko)[zhiRel][tone]
    : (HEADLINE.ko[zhiRel] ? HEADLINE.ko[zhiRel][tone] : "");
  r.keywords = buildKeywords(r, lang);
  r.sentences = lang === "ja" ? buildJa(r) : buildKo(r);
  r.summary = buildSummary(r, lang);
  r.oneLine = lang === "ja"
    ? `${r.gz}大運（${r.startAge}~${r.endAge}歳）— ${r.headline}。${GOD_JA[ganGod] || ganGod}・${GOD_JA[zhiGod] || zhiGod}が流れる時期`
    : `${r.gz} 대운(${r.startAge}~${r.endAge}세) — ${r.headline}. ${ganGod}·${zhiGod}${godI(zhiGod)} 흐르는 시기`;
  return r;
}

/* ---------- 10) 공개 API ---------- */
export function buildDaYunReadings(result, opts = {}) {
  const lang = opts.lang === "ja" ? "ja" : "ko";
  const currentYear = Number.isFinite(Number(opts.currentYear)) ? Number(opts.currentYear) : new Date().getFullYear();
  const luck = result && result.luck;
  if (!luck || !Array.isArray(luck.daYun) || !result.strength || !result.yongsin) return [];
  return luck.daYun.map((d, i) => buildOne(result, d, i, lang, currentYear));
}

/* 톤·상태 라벨(다른 화면·테스트용) */
export const READINGS_META = {
  toneLabel: {
    ko: { good: "길한 흐름", neutral: "무난한 흐름", caution: "주의·관리" },
    ja: { good: "追い風", neutral: "穏やか", caution: "注意・管理" }
  },
  statusLabel: {
    ko: { past: "지나간 시기", now: "지금", future: "앞으로" },
    ja: { past: "過ぎた時期", now: "今", future: "これから" }
  }
};
