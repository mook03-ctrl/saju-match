/* ============================================================
 * 사주매치 · 「운명이 이끄는 여행」 카드 문안 (destiny-copy.js v1)
 *  - 계산 용어를 나열하지 않고, 사주 근거를 서정적인 문장 안에 자연스럽게 녹인다.
 *  - 카드마다: 사주 근거 1줄 → 설레는 한 줄 → "그래서 이 달, 이 도시로 가 보고 싶어집니다" 마무리.
 *  - 경고·주의·공포 표현은 쓰지 않는다. 숫자·표는 최소화(인연운 지수 한 숫자만).
 * ============================================================ */

import {
  EL_HAN, EL_KR_READ, EL_JA_READ, STEM_KR, BRANCH_KR, STEM_JA, BRANCH_JA
} from "./destiny-core.js?v=2";
import { VENUES, COUNTRY_LABEL, SEASON_LABEL } from "./destiny-data.js";

export const TEN_GOD_INFO = {
  ko: {
    비견: { name: "比肩(비견)", gloss: "나와 같은 결로 나란히 서는 기운" },
    겁재: { name: "劫財(겁재)", gloss: "나를 밀어 주는 맞수의 기운" },
    식신: { name: "食神(식신)", gloss: "즐거움과 재능을 피우는 기운" },
    상관: { name: "傷官(상관)", gloss: "표현과 매력이 밖으로 뻗는 기운" },
    편재: { name: "偏財(편재)", gloss: "넓게 흩어지며 사람을 부르는 인연의 기운" },
    정재: { name: "正財(정재)", gloss: "곁에 두고 싶은 단단한 인연의 기운" },
    편관: { name: "偏官(편관)", gloss: "나를 단단하게 세워 주는 힘" },
    정관: { name: "正官(정관)", gloss: "나를 바르게 이끄는 귀한 기운" },
    편인: { name: "偏印(편인)", gloss: "남다른 눈으로 세상을 읽는 기운" },
    정인: { name: "正印(정인)", gloss: "나를 감싸 안는 어머니 같은 기운" }
  },
  ja: {
    비견: { name: "比肩（ひけん）", gloss: "自分と同じかたちで並び立つ気" },
    겁재: { name: "劫財（ごうざい）", gloss: "背中を押してくれる好敵手の気" },
    식신: { name: "食神（しょくじん）", gloss: "楽しみと才能を育む気" },
    상관: { name: "傷官（しょうかん）", gloss: "表現と魅力が外へ伸びる気" },
    편재: { name: "偏財（へんざい）", gloss: "広がりながら人を呼ぶご縁の気" },
    정재: { name: "正財（せいざい）", gloss: "そばに置いておきたい確かなご縁の気" },
    편관: { name: "偏官（へんかん）", gloss: "自分をたくましく立ててくれる力" },
    정관: { name: "正官（せいかん）", gloss: "自分を正しく導く尊い気" },
    편인: { name: "偏印（へんいん）", gloss: "人と違う目で世界を読む気" },
    정인: { name: "正印（せいいん）", gloss: "自分を包み込む母のような気" }
  }
};

const ORDINAL = {
  ko: ["첫 번째", "두 번째", "세 번째"],
  ja: ["第一", "第二", "第三"]
};

/* ── 카드 위 문장 3줄 (사주 근거 → 설렘 → 마무리) ── */
const LINES = {
  ko: {
    call: [
      "이 달의 하늘에는 {ganCh}({ganKr})이 떠올라, 나의 일간(日干 — 태어난 날의 천간, 나 자신을 뜻해요) {dayCh}와 天干合(천간합)이라는 하늘의 약속으로 이어집니다.",
      "마음의 셈이 없어도 눈이 먼저 가는 사람을 만나기 좋은 달이에요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 운명이 먼저 손을 내민 곳이니까요."
    ],
    heart: [
      "이 달의 땅은 {zhiCh}({zhiKr}). 나의 일지(日支 — 마음이 머무는 자리) {dayBranchCh}와 六合(육합)으로 딱 맞물립니다.",
      "누군가와 걷는 속도가 자연스럽게 맞춰지는, 마음의 자리가 비어 있지 않은 달이에요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 마음의 자리가 맞는 곳에서, 맞는 사람을 만나러."
    ],
    starGan: [
      "이 달의 하늘에는 {god} — {godGloss}이 떠오릅니다. {ganCh}({ganKr})이 나의 {dayCh}{dayElHan} 곁으로 천천히 걸어 들어오지요.",
      "평소라면 지나칠 인사 하나가, 이 달에는 오래 남는 첫 장면이 됩니다.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 인연의 별이 가장 밝은 곳이니까요."
    ],
    starZhi: [
      "이 달의 땅 {zhiCh}({zhiKr})에 {god} — {godGloss}이 앉아 있습니다.",
      "평소라면 지나칠 인사 하나가, 이 달에는 오래 남는 첫 장면이 됩니다.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 인연의 별이 가장 밝은 곳이니까요."
    ],
    spark: [
      "이 달의 땅 {zhiCh}({zhiKr})이 도화(桃花 — 사람의 시선을 끄는 꽃 같은 기운) 자리에 올라, 걷는 것만으로 시선이 따라옵니다.",
      "사진 한 장에 담고 싶은 순간들이 평소보다 자주 찾아와요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 누군가의 기억에 남는 사람이 되러."
    ],
    bloom: [
      "이 달의 하늘에 {god} — {godGloss}이 피어, 내 안의 표현과 매력이 밖으로 흘러나옵니다.",
      "당신이 웃는 얼굴을, 누군가가 오래 기억하게 되는 달이에요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 피어난 마음을 그대로 보여 주러."
    ],
    journey: [
      "이 달의 땅 {zhiCh}({zhiKr})은 驛馬(역마) — 발걸음을 가볍게 해 주는 여행의 별입니다.",
      "익숙한 거리를 벗어난 곳에서, 이름 모를 설렘이 시작되는 달이에요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 여행의 별이 가리킨 곳이니까요."
    ],
    fill: [
      "이 달의 {elHan}({elKr}) 기운이, 오랜 시간 목마르던 나의 사주에 시원하게 스며듭니다. 내 사주가 기다린 균형의 열쇠, 用神(용신)이에요.",
      "메마른 자리에 물이 들 듯, 말과 표정에 여유가 생기는 달이에요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 오랜 목마름이 가장 먼저 풀리는 곳이니까요."
    ],
    calm: [
      "이 달은 나의 {dayCh}{dayElHan} 곁에 {ganCh}({ganKr})의 기운이 잔잔히 머무는 달입니다.",
      "서두르지 않아도 좋은 사람이 스스로 가까이 오는, 잔잔히 밝은 달이에요.",
      "그래서 이 달, 이 도시로 가 보고 싶어집니다. 좋은 일이 조용히 시작되는 곳이니까요."
    ]
  },
  ja: {
    call: [
      "この月の空に{ganCh}（{ganJa}）が昇り、あなたの日干（生まれた日の天干、あなた自身を表す文字）{dayCh}と天干合（空の約束）で結ばれます。",
      "心の計算なしに、目が先に惹かれる人に出会える月。",
      "だからこの月、この街へ行ってみたくなります。運命が先に手を差し伸べている場所だから。"
    ],
    heart: [
      "この月の大地は{zhiCh}（{zhiJa}）。あなたの日支（心が宿る場所）{dayBranchCh}と六合でぴたりと噛み合います。",
      "誰かと歩く速さが自然にそろう、心の席が空いていない月です。",
      "だからこの月、この街へ行ってみたくなります。心の席が合う場所で、合う人に会いに。"
    ],
    starGan: [
      "この月の空に{god} — {godGloss}が昇ります。{ganCh}（{ganJa}）があなたの{dayCh}{dayElHan}のそばへ、ゆっくり歩み寄ってくるのです。",
      "いつもなら通り過ぎる挨拶が、この月だけは長く残る最初の場面になります。",
      "だからこの月、この街へ行ってみたくなります。ご縁の星がいちばん明るい場所だから。"
    ],
    starZhi: [
      "この月の大地{zhiCh}（{zhiJa}）に{god} — {godGloss}が座っています。",
      "いつもなら通り過ぎる挨拶が、この月だけは長く残る最初の場面になります。",
      "だからこの月、この街へ行ってみたくなります。ご縁の星がいちばん明るい場所だから。"
    ],
    spark: [
      "この月の大地{zhiCh}（{zhiJa}）が桃花（人を惹きつける花の気）の座に上がり、歩くだけで視線が集まります。",
      "写真に残したくなる瞬間が、いつもより多く訪れます。",
      "だからこの月、この街へ行ってみたくなります。誰かの記憶に残る人になりに。"
    ],
    bloom: [
      "この月の空に{god} — {godGloss}が咲き、あなたの表現と魅力が外へあふれ出します。",
      "あなたの笑顔を、誰かが長く覚えていてくれる月。",
      "だからこの月、この街へ行ってみたくなります。咲いた心をそのまま見せに。"
    ],
    journey: [
      "この月の大地{zhiCh}（{zhiJa}）は駅馬（えきば）——足取りを軽くしてくれる旅の星です。",
      "いつもの道を外れた場所で、名前のないときめきが始まる月。",
      "だからこの月、この街へ行ってみたくなります。旅の星が指した場所だから。"
    ],
    fill: [
      "この月の{elHan}（{elJa}）の気が、長く渇いていたあなたの四柱にすうっと染みわたります。あなたの四柱が待っていた、均衡の鍵・用神（ようじん）です。",
      "乾いた土に水がしみるように、言葉と表情にゆとりが生まれる月。",
      "だからこの月、この街へ行ってみたくなります。長い渇きが最初に潤う場所だから。"
    ],
    calm: [
      "この月は、あなたの{dayCh}{dayElHan}のそばに{ganCh}（{ganJa}）の気が静かにたたずむ月です。",
      "急がなくてもいい人が自然と近づいてくる、静かに明るい月。",
      "だからこの月、この街へ行ってみたくなります。いいことが静かに始まる場所だから。"
    ]
  }
};

/* ── 왜 이 도시인가 — 장소 유형(오행)별 한 줄 ── */
const CITY_LINES = {
  ko: {
    水: "이 달에 필요한 水(수) 기운은 바다와 해안에 있지요. {city}의 파도 곁에 서면 말의 속도가 느려지고, 마음의 문도 그만큼 부드럽게 열립니다.",
    木: "이 달에 필요한 木(목) 기운은 숲과 신사에 있지요. {city}의 초록 아래를 걸으면 지친 생각은 내려놓고, 새로 시작하고 싶은 마음만 남습니다.",
    火: "이 달에 필요한 火(화) 기운은 밤이 화려한 도시에 있지요. {city}의 불빛이 켜질 때면 평소보다 한 걸음 더 용감해져, 누군가에게 먼저 인사를 건넬 수 있어요.",
    土: "이 달에 필요한 土(토) 기운은 오래된 마을과 산성에 있지요. {city}의 오래된 길을 천천히 밟다 보면 마음이 땅처럼 단단히 가라앉고, 누군가를 편안히 들일 자리가 생깁니다.",
    金: "이 달에 필요한 金(금) 기운은 번화한 거리와 상업지구에 있지요. {city}의 사람 많은 거리를 걷다 보면, 많은 사람 중에 딱 한 사람이 눈에 들어오는 순간이 찾아옵니다."
  },
  ja: {
    水: "この月に必要な水（すい）の気は、海と海岸にあります。{city}の波のそばに立つと、言葉の速さがゆるみ、心の扉もそのぶんやわらかく開きます。",
    木: "この月に必要な木（もく）の気は、森と神社にあります。{city}の緑の下を歩けば、疲れた考えは下り、新しく始めたい気持ちだけが残ります。",
    火: "この月に必要な火（か）の気は、夜が華やぐ街にあります。{city}の灯りがともるころ、いつもより一歩だけ勇気を出して、誰かに先に声をかけられます。",
    土: "この月に必要な土（ど）の気は、古い町並みと城にあります。{city}の古い道をゆっくり踏めば、心は大地のように落ち着き、誰かをゆったり迎える席ができます。",
    金: "この月に必要な金（こん）の気は、賑わう繁華街にあります。{city}の人ごみを歩けば、たくさんの人の中からただ一人が目に飛び込んでくる瞬間が訪れます。"
  }
};

/* ── 운명이 남긴 한 줄 — 그 달에 이루고 싶은 목표·다짐 ── */
const GOALS = {
  ko: {
    call: "이 달의 나는 — 먼저 손을 내미는 사람.",
    heart: "이 달의 나는 — 누군가의 속도에 맞춰 걸어 주는 사람.",
    star: "이 달의 나는 — 한 번 더 밖으로, 웃는 얼굴로.",
    spark: "이 달의 나는 — 오늘의 나를 가장 닮은 옷을 입고 나가는 사람.",
    bloom: "이 달의 나는 — 하고 싶은 말은 미루지 않는 사람.",
    journey: "이 달의 나는 — 낯선 길에서도 지도보다 설렘을 먼저 믿는 사람.",
    fill: "이 달의 나는 — 비워 두었던 자리에 새 기운을 들이는 사람.",
    calm: "이 달의 나는 — 서두르지 않고도 한 걸음씩 나아가는 사람."
  },
  ja: {
    call: "この月のあなたは——先に手を差し出す人。",
    heart: "この月のあなたは——誰かの歩幅に合わせて歩ける人。",
    star: "この月のあなたは——もう一歩外へ、笑顔で。",
    spark: "この月のあなたは——今日の自分にいちばん似た服を着て出かける人。",
    bloom: "この月のあなたは——言いたいことを先延ばしにしない人。",
    journey: "この月のあなたは——知らない道でも地図よりときめきを信じる人。",
    fill: "この月のあなたは——空けておいた席に新しい風を迎える人。",
    calm: "この月のあなたは——急がなくても一歩ずつ進んでいける人。"
  }
};

function fmt(str, vars) {
  return String(str || "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : ""));
}

function readNum(n) { return String(n).padStart(2, "0"); }
function mdLabel(lang, iso) {
  const [, m, d] = iso.split("-").map(Number);
  return lang === "ja" ? `${m}月${d}日` : `${m}월 ${d}일`;
}

export function formatMonthRange(lang, start, end) {
  return lang === "ja" ? `${mdLabel("ja", start)}〜${mdLabel("ja", end)}` : `${mdLabel("ko", start)} ~ ${mdLabel("ko", end)}`;
}

export function buildCardCopy(lang, ctx) {
  const L = lang === "ja" ? "ja" : "ko";
  const { month: m, city, venueEl, natal, venueHit } = ctx;
  const info = TEN_GOD_INFO[L];
  const rGods = ctx.romanceGods || [];
  const fGanStar = (m.factors || []).find(f => f.key === "ganStar");
  const fZhiStar = (m.factors || []).find(f => f.key === "zhiStar");
  const mainGod = fGanStar ? fGanStar.god : (fZhiStar ? fZhiStar.god : null);
  const type = m.mainType || "calm";

  /* 대표 문장 줄 고르기 */
  let linesKey = type;
  if (type === "star") linesKey = fGanStar ? "starGan" : "starZhi";

  /* bloom 일 때 대표 십신: 월간·월지 중 식신·상관인 것 */
  let bloomGod = "";
  if (type === "bloom") {
    if (m.ganGod === "식신" || m.ganGod === "상관") bloomGod = m.ganGod;
    else if (m.zhiGod === "식신" || m.zhiGod === "상관") bloomGod = m.zhiGod;
    else bloomGod = m.ganGod;
  }

  /* fill 일 때 대표 오행: 필요 오행과 겹친 월운 오행 (가장 점수가 큰 것) */
  let fillEl = "";
  if (type === "fill") {
    const f = (m.factors || []).filter(x => x.key === "yong" || x.key === "need").sort((a, b) => b.pts - a.pts)[0];
    fillEl = f ? f.el : (natal.yongEl || m.zhiEl);
  }

  const godForLine = type === "bloom" ? bloomGod : mainGod;
  const gi = info[godForLine] || { name: "", gloss: "" };
  const vars = {
    ganCh: m.gan, ganKr: STEM_KR[m.gan], ganJa: STEM_JA[m.gan],
    zhiCh: m.zhi, zhiKr: BRANCH_KR[m.zhi], zhiJa: BRANCH_JA[m.zhi],
    dayCh: natal.dayStem, dayKr: STEM_KR[natal.dayStem], dayJa: STEM_JA[natal.dayStem],
    dayBranchCh: natal.dayBranch, dayBranchKr: BRANCH_KR[natal.dayBranch] || "", dayBranchJa: BRANCH_JA[natal.dayBranch] || "",
    dayElHan: EL_HAN[natal.dayEl], dayElKr: EL_KR_READ[natal.dayEl], dayElJa: EL_JA_READ[natal.dayEl],
    god: gi.name, godGloss: gi.gloss,
    elHan: EL_HAN[fillEl], elKr: EL_KR_READ[fillEl], elJa: EL_JA_READ[fillEl],
    city: city.name[L]
  };
  const rawLines = (LINES[L][linesKey] || LINES[L].calm).map(x => fmt(x, vars));

  const cityLine = fmt(CITY_LINES[L][EL_HAN[venueEl]] || CITY_LINES[L]["火"], vars);

  const monthTitle = L === "ja" ? `${m.year}年${m.month}月` : `${m.year}년 ${m.month}월`;
  const monthPillarRead = L === "ja"
    ? `${m.pillar}月（${STEM_JA[m.gan]}${BRANCH_JA[m.zhi]}）`
    : `${STEM_KR[m.gan]}${BRANCH_KR[m.zhi]}(${m.pillar})월`;
  const monthSub = `${monthPillarRead} · ${SEASON_LABEL[L][m.season]}`;
  const range = formatMonthRange(L, m.start, m.end);

  const venue = VENUES[venueEl];
  const cityMeta = `${COUNTRY_LABEL[city.country][L]} · ${venue[L]}`;

  const places = city.places.map(p => ({ name: p.name[L], note: p.note[L] }));
  const keywords = city.keywords[L];
  const goal = GOALS[L][type] || GOALS[L].calm;

  /* ── 상세 근거(접기 영역)용 정보 ── */
  const paljaReadable = [natal.palja.yS, natal.palja.yB, natal.palja.mS, natal.palja.mB, natal.palja.dS, natal.palja.dB, natal.palja.hS, natal.palja.hB]
    .filter(Boolean).join(" ");
  const needed = (natal.needEls || []).map(e => `${EL_HAN[e]}(${L === "ja" ? EL_JA_READ[e] : EL_KR_READ[e]})`).join(" · ");
  const monthEls = `${EL_HAN[m.ganEl]}(${L === "ja" ? EL_JA_READ[m.ganEl] : EL_KR_READ[m.ganEl]}) + ${EL_HAN[m.zhiEl]}(${L === "ja" ? EL_JA_READ[m.zhiEl] : EL_KR_READ[m.zhiEl]})`;
  const venueBasis = venueHit === "zhi"
    ? (L === "ja"
      ? `この月の大地 ${EL_HAN[m.zhiEl]}（${EL_JA_READ[m.zhiEl]}）の気が、あなたに必要な気と重なりました。→ 場所の型「${venue.ja}」`
      : `이 달의 땅 ${EL_HAN[m.zhiEl]}(${EL_KR_READ[m.zhiEl]}) 기운이 내게 필요한 기운과 겹쳤어요. → 장소 유형 ‘${venue.ko}’`)
    : venueHit === "gan"
      ? (L === "ja"
        ? `この月の空 ${EL_HAN[m.ganEl]}（${EL_JA_READ[m.ganEl]}）の気が、あなたに必要な気と重なりました。→ 場所の型「${venue.ja}」`
        : `이 달의 하늘 ${EL_HAN[m.ganEl]}(${EL_KR_READ[m.ganEl]}) 기운이 내게 필요한 기운과 겹쳤어요. → 장소 유형 ‘${venue.ko}’`)
      : (L === "ja"
        ? `この月の気はあなたの必要な気と重ならなかったので、用神 ${EL_HAN[natal.yongEl]}（${EL_JA_READ[natal.yongEl]}）の場所の型「${venue.ja}」を選びました。`
        : `이 달의 기운이 내게 필요한 기운과 겹치지 않아, 용신 ${EL_HAN[natal.yongEl]}(${EL_KR_READ[natal.yongEl]})의 장소 유형 ‘${venue.ko}’를 택했어요.`);

  const factorRows = (m.factors || []).map(f => {
    const sign = f.pts > 0 ? "+" : "";
    let what = "";
    if (f.key === "ganStar" || f.key === "zhiStar" || f.key === "ganGod" || f.key === "zhiGod") what = info[f.god] ? info[f.god].name : f.god;
    else if (f.key === "yong") what = L === "ja" ? `用神の気 ${EL_HAN[f.el]}` : `용신 ${EL_HAN[f.el]} 기운`;
    else if (f.key === "need") what = L === "ja" ? `不足の気 ${EL_HAN[f.el]}` : `부족 오행 ${EL_HAN[f.el]}`;
    else {
      const names = {
        call: L === "ja" ? "天干合" : "천간합", ganChung: L === "ja" ? "天干沖" : "천간충",
        heart: L === "ja" ? "日支 六合" : "일지 육합", branchChung: L === "ja" ? "日支 沖" : "일지 충",
        triple: L === "ja" ? "日支 三合" : "일지 삼합", bang: L === "ja" ? "日支 方合" : "일지 방합",
        otherHap: L === "ja" ? "ほかの支と六合" : "다른 지지 육합",
        spark: L === "ja" ? "桃花（人を惹きつける気）" : "도화(시선을 끄는 기운)",
        spark2: L === "ja" ? "紅艶（華やかな魅力）" : "홍염(은근한 매력)",
        journey: L === "ja" ? "駅馬（旅の星）" : "역마(여행의 별)",
        noble: L === "ja" ? "天乙貴人（助けの星）" : "천을귀인(도움의 별)"
      };
      what = names[f.key] || f.key;
    }
    const pos = f.pos === "gan" ? (L === "ja" ? "月干 " : "월간 ") : f.pos === "zhi" ? (L === "ja" ? "月支 " : "월지 ") : "";
    return { label: pos + what, pts: `${sign}${f.pts}` };
  });

  const detail = {
    title: L === "ja" ? "この月と街を選んだ四柱の根拠" : "이 달과 도시를 고른 사주 근거",
    palja: paljaReadable,
    rows: [
      { k: L === "ja" ? "月柱（月運）" : "월주(월운)", v: `${m.pillar} · ${range}` },
      { k: L === "ja" ? "月干の十神" : "월간 십신", v: `${m.gan} = ${info[m.ganGod] ? info[m.ganGod].name : m.ganGod}` },
      { k: L === "ja" ? "月支の十神" : "월지 십신", v: `${m.zhi} = ${info[m.zhiGod] ? info[m.zhiGod].name : m.zhiGod}` },
      { k: L === "ja" ? "あなたの四柱" : "내 사주", v: paljaReadable },
      { k: L === "ja" ? "日干・強弱" : "일간·신강/신약", v: `${natal.dayStem}(${L === "ja" ? STEM_JA[natal.dayStem] : STEM_KR[natal.dayStem]})${EL_HAN[natal.dayEl]} · ${L === "ja" ? (natal.singang ? "身強" : "身弱") : (natal.singang ? "신강" : "신약")}` },
      { k: L === "ja" ? "用神・必要な気" : "용신·필요한 기운", v: `${EL_HAN[natal.yongEl]}(${L === "ja" ? EL_JA_READ[natal.yongEl] : EL_KR_READ[natal.yongEl]}) · ${needed}` },
      { k: L === "ja" ? "この月の五行" : "이 달의 오행", v: monthEls },
      { k: L === "ja" ? "場所の型" : "장소 유형", v: venueBasis },
      { k: L === "ja" ? "街の選び方" : "도시 선택", v: (L === "ja"
          ? `${city.name.ja}（${city.country === "jp" ? "日本" : "韓国"}）— ${venue.ja} / ${SEASON_LABEL.ja[m.season]}${ctx.seasonHit ? "に最も合う街" : "の候補"}`
          : `${city.name.ko}(${city.country === "ja" ? "일본" : "한국"}) — ${venue.ko} / ${SEASON_LABEL.ko[m.season]}${ctx.seasonHit ? "에 가장 잘 어울리는 도시" : " 후보"}`) }
    ],
    factorLabel: L === "ja" ? "ご縁運指数（100点満点）の内訳" : "인연운 지수(100점 만점) 구성",
    factors: factorRows,
    total: (L === "ja" ? "基本 30 " : "기본 30 ") + factorRows.map(f => `${f.pts}`).join(" ") + ` = ${m.score}`,
    note: L === "ja"
      ? "伝統的な四柱推命の規則（十神・五行・合沖・神殺）で、あなたの四柱とこれから12か月の月運を照らし合わせた参考値です。"
      : "전통 사주 규칙(십신·오행·합충·신살)으로 내 원국과 앞으로 12개월의 월운을 비추어 본 참고값이에요."
  };

  const shareText = L === "ja"
    ? `運命が導く旅 — ${monthTitle}・${city.name.ja}\n${rawLines[2]}\n私のご縁の月と街を見てみる`
    : `운명이 이끄는 여행 — ${monthTitle} · ${city.name.ko}\n${rawLines[2]}\n나의 인연이 오는 달과 도시 보기`;

  return {
    lang: L, type, linesKey,
    rank: m.rank,
    kicker: L === "ja" ? `運命の${ORDINAL.ja[m.rank - 1]}の月` : `운명의 ${ORDINAL.ko[m.rank - 1]} 달`,
    scoreBadge: L === "ja" ? `ご縁運 ${m.score}` : `인연운 ${m.score}`,
    monthTitle, monthSub, range,
    cityName: city.name[L], cityHanja: city.hanja, cityMeta, cityTagline: city.tagline[L],
    lines: rawLines, cityLine, goal,
    goalLabel: L === "ja" ? "運命が残したひとこと" : "운명이 남긴 한 줄",
    placesLabel: L === "ja" ? "訪れたい場所" : "가 볼 곳",
    keywordsLabel: L === "ja" ? "心に留めたいキーワード" : "마음에 담아 둘 키워드",
    places, keywords,
    venueEl, venueClass: venue.cls, venueIcon: venue.icon, venueLabel: venue[L],
    detail, shareText,
    cardFooter: { site: "사주매치 · saju-match.com", ko: "운명이 이끄는 여행", ja: "運命が導く旅" },
    prefillText: L === "ja"
      ? `運命が導く旅で見つけた${monthTitle}の${city.name.ja}。${venue.ja}の気に満ちた街で、ご縁のある人と旅行仲間になりませんか？`
      : `운명이 이끄는 여행에서 찾은 ${monthTitle}의 ${city.name.ko}. ${venue.ko} 기운이 가득한 이 도시에서 인연이 될 여행 동반자를 찾아요.`
  };
}
