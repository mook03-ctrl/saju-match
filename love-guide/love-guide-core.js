/* ============================================================
 * 사주매치 · 「운명의 상대 꼬시기 가이드」/「運命の人を落とす恋愛ガイド」 계산 모듈 (love-guide-core.js v1)
 *  - DOM·저장소와 무관한 순수 함수. 같은 사주·성별·언어 → 늘 같은 결과.
 *  - 내 사주(원국)에서 '인연의 별(배우자성)'과 '배우자궁(일지)'을 읽어
 *    운명의 상대의 성향·겉모습·직업 결·취향·연애 스타일·진도·은밀한 전략을 만든다.
 *      · 남성 → 재성(정재·편재), 여성 → 관성(정관·편관)  (전통 배우자성)
 *      · 인연의 별 오행 = 상대의 주된 결 / 일지(배우자궁) = 곁에서 보이는 결·12운성
 *  - 원국 계산은 기존 엔진을 그대로 재사용: destiny-core(사주 여덟 글자) ·
 *    saju-noble(evaluateNobleSaju — 오행 분포·십성·신살·12운성·용신).
 *  - 문장 사전은 love-guide-data.js (한국어·일본어).
 * ============================================================ */

import { exactTenGod, paljaString } from "../destiny/destiny-core.js?v=3";
import { evaluateNobleSaju } from "../saju-noble.js?v=14";
import {
  JIJANGGAN, ELEMENTS_KR, YIN_YANG_STEM, CTRL_NEXT, ELEMENTS, ELEMENT_HAN
} from "../saju-noble-data.js?v=7";
import { diShiOf } from "../manseryeok/manseryeok-calc.js?v=5";
import { EL_META, GOD_META, TG_META, SINSAL_META, STAGE_META, AXES_META } from "./love-guide-data.js?v=1";

/* 나를 극하는 오행(관성) — 여성의 인연의 별 */
const CONTROLLER = { "목": "금", "화": "수", "토": "목", "금": "화", "수": "토" };
/* 오행 × 음양 → 천간 */
const STEM_OF = {
  "목": { "양": "甲", "음": "乙" }, "화": { "양": "丙", "음": "丁" }, "토": { "양": "戊", "음": "己" },
  "금": { "양": "庚", "음": "辛" }, "수": { "양": "壬", "음": "癸" }
};
const SINSAL_ORDER = ["도화살", "홍염살", "역마살", "화개살", "양인살", "괴강살", "백호살", "천을귀인", "문창귀인", "학당귀인", "장성살", "반안살"];
/* 일본어 문장에 넣을 인연의 별 한자 이름 */
const GOD_JA = { "정재": "正財", "편재": "偏財", "정관": "正官", "편관": "偏官" };

function normSinsal(nm) {
  const s = String(nm || "");
  if (s.indexOf("도화") === 0) return "도화살"; /* 도화살(년살) · 도화지(가도화) → 도화살 */
  return s;
}
function mainQi(branch) {
  const jj = JIJANGGAN[branch] || [];
  return jj.length ? jj[jj.length - 1] : "";
}
function pad2(n) { return String(n).padStart(2, "0"); }

/* 사주 여덟(여섯) 글자 → 토큰 배열 */
export function paljaTokens(p) {
  if (!p) return [];
  return [p.yS + p.yB, p.mS + p.mB, p.dS + p.dB, p.hS && p.hB ? p.hS + p.hB : ""].filter(Boolean);
}

export function buildLoveGuide(opts = {}) {
  const palja = opts.palja;
  const lang = opts.lang === "ja" ? "ja" : "ko";
  const isJa = lang === "ja";
  const gender = opts.gender === "female" ? "female" : "male";
  const name = String(opts.name || "").slice(0, 20).trim();
  if (!palja || !palja.dS || !palja.dB || !palja.mS || !palja.mB || !palja.yS || !palja.yB) return null;

  const n = evaluateNobleSaju(palja);
  if (!n || !n.features) return null;
  const f = n.features;

  const T = (ko, ja) => (isJa ? ja : ko);
  const P = (entry, field) => {
    if (!entry) return "";
    const e = entry[lang] || entry.ko || {};
    return e[field] != null ? e[field] : "";
  };
  const S = (entry) => (entry ? (entry[lang] || entry.ko || "") : "");

  const dS = palja.dS, dB = palja.dB;
  const dayEl = ELEMENTS_KR[dS];
  const dayHan = ELEMENT_HAN[dayEl];

  /* ── 1) 인연의 별(배우자성) ───────────────────────────── */
  const starEl = gender === "male" ? CTRL_NEXT[dayEl] : CONTROLLER[dayEl];
  const starHan = ELEMENT_HAN[starEl];
  const zhengKey = gender === "male" ? "정재" : "정관";
  const pianKey = gender === "male" ? "편재" : "편관";
  const stems = [palja.yS, palja.mS, palja.dS, palja.hS].filter(Boolean);
  const branches = [palja.yB, palja.mB, palja.dB, palja.hB].filter(Boolean);
  let cntZheng = 0, cntPian = 0;
  stems.forEach((ch) => { const tg = exactTenGod(dS, ch); if (tg === zhengKey) cntZheng++; else if (tg === pianKey) cntPian++; });
  branches.forEach((b) => { const tg = exactTenGod(dS, mainQi(b)); if (tg === zhengKey) cntZheng++; else if (tg === pianKey) cntPian++; });
  let exact = zhengKey;
  if (cntPian > cntZheng) exact = pianKey;
  else if (cntPian === cntZheng && cntPian > 0) exact = exactTenGod(dS, mainQi(dB)) === pianKey ? pianKey : zhengKey;
  const starCount = cntZheng + cntPian;
  const isPian = exact === pianKey;
  const starPolarity = isPian ? YIN_YANG_STEM[dS] : (YIN_YANG_STEM[dS] === "양" ? "음" : "양");
  const starStem = STEM_OF[starEl][starPolarity];
  const elMeta = EL_META[starEl];
  const godMeta = GOD_META[exact];

  /* ── 2) 배우자궁(일지) ───────────────────────────── */
  const dbMain = mainQi(dB);
  const palaceEl = ELEMENTS_KR[dB];
  const palaceHan = ELEMENT_HAN[palaceEl];
  const palaceGod = exactTenGod(dS, dbMain);
  const palaceStage = diShiOf(dS, dB) || "";
  const palaceStageHan = P(STAGE_META[palaceStage], "han") || "";
  const palaceStageText = P(STAGE_META[palaceStage], "text") || "";
  const palaceGodLabel = TG_META[palaceGod] ? (TG_META[palaceGod][lang] || TG_META[palaceGod].ko) : palaceGod;

  /* ── 3) 인연의 색(신살) ───────────────────────────── */
  const sset = new Set();
  (n.special || []).forEach((x) => { const k = normSinsal(x && x.name); if (SINSAL_META[k]) sset.add(k); });
  (n.twelve || []).forEach((x) => { const k = normSinsal(x && x.name); if (SINSAL_META[k]) sset.add(k); });
  (n.guiin || []).forEach((x) => { const k = normSinsal(x && x.name); if (SINSAL_META[k]) sset.add(k); });
  const sinKeys = SINSAL_ORDER.filter((k) => sset.has(k));
  const sinLines = sinKeys.map((k) => S(SINSAL_META[k]));
  const sinText = sinLines.join(" ");

  /* ── 4) 용신·부족 오행에 대한 한 줄 ───────────────────── */
  const yongEl = f.yongEl || dayEl;
  const counts = f.counts || {};
  const lacking = ELEMENTS.filter((e) => (counts[e] || 0) === 0);
  let elExtra = "";
  if (starEl === yongEl) {
    elExtra = T(
      `내게 필요한 기운(용신 ${starHan})을 가진 인연 — 곁에 있으면 마음이 놓이는 사람이에요.`,
      `自分に必要な気（用神 ${starHan}）を持つご縁 — そばにいると心が落ち着く人です。`
    );
  } else if (lacking.includes(starEl)) {
    elExtra = T(
      `내 사주에 없는 ${starHan} 기운을 가진 사람 — 그래서 더 끌릴 수밖에 없는 인연이에요.`,
      `自分の命式にない ${starHan} の気を持つ人 — だからこそ惹かれずにいられないご縁です。`
    );
  }

  /* ── 5) STEP 1 — 당신의 인연은 이런 사람 ─────────────────── */
  const starNote = starCount === 0
    ? T(
      `사주에 인연의 별(${zhengKey}·${pianKey})이 드러나 있지 않아요. 이런 사주는 인연이 조금 늦게, 그러나 한 번 맺으면 깊게 간다고 봐요 — 그래서일까요, 배우자궁(일지 ${dB}·${palaceHan})이 그 사람의 결을 더 또렷하게 말해 줘요.`,
      `命式にご縁の星（${GOD_JA[zhengKey]}・${GOD_JA[pianKey]}）が表れていません。こうした四柱はご縁が少し遅く、しかし一度結ぶと深く続くと読みます — だからでしょうか、配偶者宮（日支 ${dB}・${palaceHan}）が相手の結をよりはっきり語ってくれます。`
    )
    : (cntZheng > 0 && cntPian > 0)
      ? T(
        `사주에 인연의 별이 ${starCount}개 — 정(${zhengKey})과 편(${pianKey})이 함께 있어요. 한 사람에게는 안정적으로, 어떤 순간에는 설레게 만드는 양면이 있는 인연이에요.`,
        `命式にご縁の星が${starCount}個 — 正（${GOD_JA[zhengKey]}）と偏（${GOD_JA[pianKey]}）が同居しています。あるときは安定して、あるときはときめかせる、二面性のあるご縁です。`
      )
      : starCount === 1
        ? T(
          "사주에 인연의 별이 한 개 — 곁에 한 사람이 또렷하게 자리하는 결이에요. 눈을 돌리기보다 한 사람에게 깊게 마음을 쏟는 편이 잘 맞아요.",
          "命式にご縁の星が一つ — そばに一人がはっきりと座る結です。気を散らすより、一人に深く心を注ぐのが似合います。"
        )
        : T(
          `사주에 인연의 별이 ${starCount}개 — 인복이 있는 편이에요. 선택지가 넓을수록 마음이 흔들릴 수 있으니, 기준이 되어 줄 배우자궁(일지 ${dB})을 기억하세요.`,
          `命式にご縁の星が${starCount}個 — 人に恵まれやすい方です。選択肢が広いほど心が揺れやすいので、基準になる配偶者宮（日支 ${dB}）を覚えておいてください。`
        );

  const palaceLine = T(
    `배우자궁은 일지 ${dB}(${palaceHan}) · ${palaceGodLabel}이고, 12운성은 ${palaceStageHan ? `${palaceStageHan}(${palaceStage})` : palaceStage}이에요. ${palaceStageText}`,
    `配偶者宮は日支 ${dB}（${palaceHan}）・${palaceGodLabel}で、十二運星は${palaceStageHan || palaceStage}です。${palaceStageText}`
  );

  const who = {
    nature: P(elMeta, "nature"),
    look: P(elMeta, "look"),
    job: P(elMeta, "job"),
    love: P(godMeta, "love"),
    palace: palaceLine,
    starNote,
    elExtra,
    sinLines
  };

  /* ── 6) 그 사람이 좋아하는 것들 (작은 카드 목록) ───────────── */
  const sinNamesKo = sinKeys.filter((k) => k === "역마살" || k === "화개살" || k === "도화살");
  const sinNamesJa = { "역마살": "駅馬殺", "화개살": "華蓋殺", "도화살": "桃花" };
  let hobby = P(elMeta, "likeDate");
  if (sinNamesKo.length) {
    const bonus = sinNamesKo.map((k) => {
      if (k === "역마살") return T("낯선 곳으로의 즉흥 여행·드라이브", "慣れない場所への思いつきの旅・ドライブ");
      if (k === "화개살") return T("혼자 몰입하는 전시·독서·음악", "一人で没頭する展示・読書・音楽");
      return T("사진·스타일링·분위기 있는 핫플", "写真・スタイリング・雰囲気のあるスポット");
    });
    if (isJa) {
      hobby += ` 命式に${sinNamesKo.map((k) => sinNamesJa[k]).join("・")}が重なり、${bonus.join("・")}にも心が動きます。`;
    } else {
      hobby += ` 사주에 ${sinNamesKo.join("·")}이 함께해 ${bonus.join(" · ")}에도 마음이 가요.`;
    }
  }
  const likes = [
    { id: "hobby", text: hobby },
    { id: "style", text: P(godMeta, "milang") },
    { id: "gift", text: P(godMeta, "gift") },
    { id: "money", text: P(godMeta, "money") },
    { id: "desire", text: P(godMeta, "desire") },
    { id: "place", text: P(elMeta, "place") },
    { id: "contact", text: P(godMeta, "contact") },
    { id: "food", text: P(elMeta, "food") },
    { id: "avoid", text: P(elMeta, "avoid") }
  ];

  /* ── 7) STEP 2 — 첫 연락·첫 만남에서 먹히는 말과 방식 ──────── */
  const talk = {
    firstMsg: P(godMeta, "firstMsg"),
    contact: P(godMeta, "contact"),
    firstMeet: P(godMeta, "firstMeet") + " " + P(elMeta, "place"),
    talk: P(godMeta, "talk"),
    avoid: P(godMeta, "avoid")
  };

  /* ── 8) STEP 3 — 단계별 진도 ───────────────────────────── */
  const paceLine = isPian
    ? T(
      "빠르게 가까워질 수 있는 결이지만, 속도만큼 꾸준한 관심이 이어져야 오래가요.",
      "早く近づける結ですが、速さと同じくらい変わらない関心が続いてこそ長続きします。"
    )
    : T(
      "그래서 급하지 않게 두세 번의 만남으로 신뢰를 쌓는 속도가 잘 맞아요.",
      "だから急がず、二、三度の出会いで信頼を積む速さが似合います。"
    );
  const steps = [
    {
      id: "step1",
      text: T(
        `첫 톡은 짧고 가볍게, 질문 하나를 남겨요. ${P(godMeta, "contact")}`,
        `最初のメッセージは短く軽やかに、質問を一つ残します。${P(godMeta, "contact")}`
      ),
      signal: T("답장이 오고 대화가 두세 번 이어지면 다음 단계로.", "返信があり、会話が二、三度続いたら次の段階へ。")
    },
    {
      id: "step2",
      text: P(godMeta, "firstMeet") + " " + P(elMeta, "place"),
      signal: T("다음 만남을 먼저 제안해 오면 마음이 열린 것.", "次の約束を先に提案してきたら、心が開いた証拠。")
    },
    {
      id: "step3",
      text: P(godMeta, "openMoment") + " " + paceLine,
      signal: T("가벼운 스킨십을 피하지 않고 머무른다면.", "軽いスキンシップを避けずに留まるなら。")
    },
    {
      id: "step4",
      text: P(godMeta, "touchMoment") + " " + P(elMeta, "nightTemp"),
      signal: T("괜찮은지 한 번 더 묻고 움직이기.", "いいかもう一度確かめてから動く。")
    }
  ];

  /* ── 9) STEP 4 — 마지막, 은밀한 진도 전략 ─────────────────── */
  const leadKey = isPian ? "lead" : "swap";
  const reactKey = starEl === "화" ? "화" : (starEl === "수" || starEl === "금") ? "수금" : "목토";
  const novKey = (sinKeys.includes("역마살") || sinKeys.includes("화개살") || sinKeys.includes("도화살"))
    ? "seek" : (starEl === "금" || starEl === "토") ? "safe" : "mid";
  const axes = [
    { id: "initiative", text: S(AXES_META.lead[leadKey]) },
    { id: "reaction", text: S(AXES_META.reaction[reactKey]) },
    { id: "novelty", text: S(AXES_META.novelty[novKey]) }
  ];
  const secret = {
    axes,
    temp: P(elMeta, "nightTemp"),
    boundary: P(godMeta, "boundary"),
    way: P(godMeta, "nightWay"),
    scene: P(elMeta, "nightScene"),
    whisper: P(godMeta, "whisper"),
    caution: T(
      "어떤 순간이든 서로의 한계를 말로 확인한 합의 위에서 움직일 때 가장 짜릿해요. 멈춤 신호가 보이면 바로 속도를 낮춰 주세요.",
      "どんな瞬間も、お互いの限界を言葉で確かめた合意の上で動くときが一番ときめきます。止まれの合図が見えたら、すぐ速度を落としてください。"
    )
  };

  /* ── 10) 자세히 보기 — 사주 근거 ─────────────────────────── */
  const tokens = paljaTokens(palja);
  const paljaText = tokens.join(" ") + (palja.hS ? "" : T(" (시주 모름)", "（時柱不明）"));
  const elDist = ELEMENTS.map((e) => `${ELEMENT_HAN[e]} ${counts[e] || 0}`).join(" · ");
  const detail = {
    rows: [
      { k: T("내 사주", "自分の四柱"), v: paljaText },
      { k: T("일간", "日干"), v: `${dS}(${ELEMENT_HAN[dayEl]})` },
      { k: T("인연의 별", "ご縁の星"), v: `${P(godMeta, "label")} · ${starHan} · ${starCount === 0 ? T("드러난 별 없음", "表れた星なし") : T(`사주에 ${starCount}개 (정 ${cntZheng} · 편 ${cntPian})`, `命式に${starCount}個（正 ${cntZheng}・偏 ${cntPian}）`)} · ${starStem}${starHan}` },
      { k: T("배우자궁(일지)", "配偶者宮（日支）"), v: `${dB}(${palaceHan}) · ${palaceGodLabel}${palaceStage ? ` · ${T(`${palaceStageHan}(${palaceStage})`, palaceStageHan || palaceStage)}` : ""}` },
      { k: T("오행 분포", "五行の分布"), v: elDist },
      { k: T("필요한 기운", "必要な気"), v: `${ELEMENT_HAN[yongEl]}${ELEMENT_HAN[yongEl] === starHan ? T(" (인연의 별과 같음)", "（ご縁の星と同じ）") : ""}` },
      { k: T("인연의 색(신살)", "ご縁の色（神殺）"), v: sinKeys.length ? sinKeys.join(" · ") : T("두드러진 신살 없음", "目立つ神殺なし") }
    ],
    note: T(
      "전통적으로 남성은 재성(정재·편재)을 아내의 별로, 여성은 관성(정관·편관)을 남편의 별로 보고, 일지(배우자궁)를 배우자의 자리로 읽습니다. 여기에 인연의 별 오행·12운성·신살을 겹쳐 문장을 만들었어요. 같은 사주면 늘 같은 결과가 나옵니다.",
      "伝統的に、男性は財星（正財・偏財）を妻の星、女性は官星（正官・偏官）を夫の星とし、日支（配偶者宮）を配偶者の席として読みます。そこにご縁の星の五行・十二運星・神殺を重ねて文章を作りました。同じ四柱ならいつも同じ結果になります。"
    )
  };

  /* ── 11) 공유용 요약 ─────────────────────────────────────── */
  const share = {
    title: T("운명의 상대 꼬시기 가이드", "運命の人を落とす恋愛ガイド"),
    kicker: T("내 사주에 적힌 그 사람", "自分の四柱に書かれたあの人"),
    starLine: `${P(godMeta, "label")} · ${starHan} — ${P(godMeta, "tagline")}`,
    elementLine: P(elMeta, "tagline"),
    lines: [
      T(`첫 연락 — ${P(godMeta, "firstMsg")}`, `最初の連絡 — ${P(godMeta, "firstMsg")}`),
      T(`좋아하는 것 — ${P(elMeta, "likeDate")}`, `好きなもの — ${P(elMeta, "likeDate")}`),
      T(`밤의 온도 — ${P(elMeta, "nightTemp")}`, `夜の温度 — ${P(elMeta, "nightTemp")}`)
    ],
    keys: (P(elMeta, "keys") || []).concat(P(godMeta, "keys") || []),
    footer: T("사주매치 · saju-match.com/love-guide/", "四柱推命マッチ · saju-match.com/love-guide/")
  };

  return {
    lang, isJa, gender, name,
    me: {
      paljaStr: paljaString(palja), tokens, timeUnknown: !palja.hS,
      dS, dB, dayEl, dayHan, yongEl, yongHan: ELEMENT_HAN[yongEl], counts
    },
    star: {
      exact, group: gender === "male" ? "재성" : "관성",
      el: starEl, han: starHan, stem: starStem, polarity: starPolarity, isPian,
      label: P(godMeta, "label"), gloss: P(godMeta, "gloss"), tagline: P(godMeta, "tagline"),
      count: starCount, zheng: cntZheng, pian: cntPian, hidden: starCount === 0,
      elTitle: P(elMeta, "title"), elTagline: P(elMeta, "tagline")
    },
    palace: {
      branch: dB, el: palaceEl, han: palaceHan, god: palaceGod, godLabel: palaceGodLabel,
      stage: palaceStage, stageHan: palaceStageHan, stageText: palaceStageText
    },
    sinKeys, sinLines,
    who, likes, talk, steps, secret, detail, share
  };
}
