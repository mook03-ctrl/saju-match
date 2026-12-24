/* ============================================================
 * 사주매치 · 「운명의 상대 꼬시기 가이드」/「運命の人を落とす恋愛ガイド」 계산 모듈 (love-guide-core.js v4)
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
import { evaluateNobleSaju } from "../saju-noble.js?v=15";
import {
  JIJANGGAN, ELEMENTS_KR, YIN_YANG_STEM, CTRL_NEXT, ELEMENTS, ELEMENT_HAN
} from "../saju-noble-data.js?v=7";
import { diShiOf } from "../manseryeok/manseryeok-calc.js?v=5";
import { EL_META, GOD_META, TG_META, SINSAL_META, STAGE_META, AXES_META, GRAB_META, CLUES_META } from "./love-guide-data.js?v=4";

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

/* ── 한눈에 보는 인연 단서용 상수 ─────────────────────────── */
/* 지지 육합(六合) */
const YUKHAP = { "子": "丑", "丑": "子", "寅": "亥", "亥": "寅", "卯": "戌", "戌": "卯", "辰": "酉", "酉": "辰", "巳": "申", "申": "巳", "午": "未", "未": "午" };
/* 지지 삼합(三合) 4국 */
const SAMHAP_GROUPS = [["申", "子", "辰"], ["寅", "午", "戌"], ["亥", "卯", "未"], ["巳", "酉", "丑"]];
const BRANCH_ORDER = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
/* 천간 합(甲己·乙庚·丙辛·丁壬·戊癸) */
const CHEONGAN_HAP = { "甲": "己", "己": "甲", "乙": "庚", "庚": "乙", "丙": "辛", "辛": "丙", "丁": "壬", "壬": "丁", "戊": "癸", "癸": "戊" };
/* 지지 → 띠 이름 */
const ZODIAC_KO = { "子": "쥐", "丑": "소", "寅": "호랑이", "卯": "토끼", "辰": "용", "巳": "뱀", "午": "말", "未": "양", "申": "원숭이", "酉": "닭", "戌": "개", "亥": "돼지" };
const ZODIAC_JA = { "子": "ねずみ", "丑": "うし", "寅": "とら", "卯": "うさぎ", "辰": "たつ", "巳": "へび", "午": "うま", "未": "ひつじ", "申": "さる", "酉": "とり", "戌": "いぬ", "亥": "いのしし" };
/* 띠별 대표 출생연도(성인 기준, 1984~1995년 기준으로 ±12년) */
const ZODIAC_BASE_YEAR = { "子": 1984, "丑": 1985, "寅": 1986, "卯": 1987, "辰": 1988, "巳": 1989, "午": 1990, "未": 1991, "申": 1992, "酉": 1993, "戌": 1994, "亥": 1995 };
/* 한자 읽기(한국어·일본어) */
const STEM_READ = {
  ko: { "甲": "갑", "乙": "을", "丙": "병", "丁": "정", "戊": "무", "己": "기", "庚": "경", "辛": "신", "壬": "임", "癸": "계" },
  ja: { "甲": "こう", "乙": "おつ", "丙": "へい", "丁": "てい", "戊": "ぼ", "己": "き", "庚": "こう", "辛": "しん", "壬": "じん", "癸": "き" }
};
const BRANCH_READ = {
  ko: { "子": "자", "丑": "축", "寅": "인", "卯": "묘", "辰": "진", "巳": "사", "午": "오", "未": "미", "申": "신", "酉": "유", "戌": "술", "亥": "해" },
  ja: { "子": "ね", "丑": "うし", "寅": "とら", "卯": "う", "辰": "たつ", "巳": "み", "午": "うま", "未": "ひつじ", "申": "さる", "酉": "とり", "戌": "いぬ", "亥": "い" }
};
/* 용신 오행의 대표 지지(旺支)와 보조 지지 — 육합 지지와 겹치면 보조를 쓴다 */
const YONG_BRANCH = { "목": ["卯", "寅"], "화": ["午", "巳"], "토": ["辰", "戌"], "금": ["酉", "申"], "수": ["子", "亥"] };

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
      `내 용신 ${starHan} 인연 — 곁에 있으면 마음이 놓여요.`,
      `自分の用神 ${starHan} のご縁 — そばにいると心が落ち着きます。`
    );
  } else if (lacking.includes(starEl)) {
    elExtra = T(
      `내 사주에 없는 ${starHan} 기운 — 그래서 더 끌리는 인연이에요.`,
      `自分の命式にない ${starHan} の気 — だからこそ惹かれるご縁です。`
    );
  }

  /* ── 5) STEP 1 — 당신의 인연은 이런 사람 ─────────────────── */
  const starNote = starCount === 0
    ? T(
      `인연의 별이 드러나 있지 않아요 — 조금 늦되 한 번 맺으면 깊게. 배우자궁 ${dB}(${palaceHan})이 그 사람의 결을 대신 말해요.`,
      `ご縁の星が表れていません — 少し遅いけれど一度結ぶと深く。配偶者宮 ${dB}（${palaceHan}）が相手の結を代わりに語ります。`
    )
    : (cntZheng > 0 && cntPian > 0)
      ? T(
        `인연의 별 ${starCount}개 — 정과 편이 함께. 안정과 설렘을 오가는 양면의 인연이에요.`,
        `ご縁の星が${starCount}個 — 正と偏が同居。安定とときめきを行き来する二面のご縁。`
      )
      : starCount === 1
        ? T(
          "인연의 별 한 개 — 한 사람에게 깊게 마음을 쏟는 결이에요.",
          "ご縁の星が一つ — 一人に深く心を注ぐ結です。"
        )
        : T(
          `사주에 인연의 별이 ${starCount}개 — 인복이 있는 편. 기준은 배우자궁 ${dB}(${palaceHan})이에요.`,
          `ご縁の星が${starCount}個 — 人に恵まれやすい方。基準は配偶者宮 ${dB}（${palaceHan}）です。`
        );

  const palaceLine = T(
    `일지 ${dB}(${palaceHan}) · ${palaceGodLabel} · ${palaceStageHan ? `${palaceStageHan}(${palaceStage})` : palaceStage} — ${palaceStageText}`,
    `日支 ${dB}（${palaceHan}）・${palaceGodLabel}・${palaceStageHan || palaceStage} — ${palaceStageText}`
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
      if (k === "역마살") return T("낯선 여행·드라이브", "見知らぬ旅・ドライブ");
      if (k === "화개살") return T("전시·독서·음악", "展示・読書・音楽");
      return T("사진·핫플", "写真・スポット");
    });
    if (isJa) {
      hobby += ` 命式の${sinNamesKo.map((k) => sinNamesJa[k]).join("・")}が${bonus.join("・")}へも。`;
    } else {
      const sinHan = { "도화살": "桃花", "역마살": "驛馬殺", "화개살": "華蓋殺" };
      hobby += ` ${sinNamesKo.map((k) => sinHan[k] || k).join("·")}가 있어 ${bonus.join("·")}도 좋아해요.`;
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

  /* ── 6-B) 💘 이런 사람이면 당장 잡으셔야 돼요 — 결정적 시그널 5 + 한 줄 팁 ── */
  const yongHan = ELEMENT_HAN[yongEl];
  const gPick = (entry) => ({ sig: P(entry, "sig"), why: P(entry, "why") });
  const gLbl = (k) => S(GRAB_META.labels[k]);
  const gAct = gPick(GRAB_META.action[starEl]);
  const gTalk = gPick(GRAB_META.talk[exact]);
  const gMoney = gPick(GRAB_META.money[exact]);
  const gToward = gPick(GRAB_META.toward[palaceEl]);
  const gFate = gPick(GRAB_META.fate[yongEl]);
  const gRel = starEl === yongEl
    ? T(
      `인연의 별이 용신 ${starHan} 그대로 — `,
      `ご縁の星が用神 ${starHan} そのもの — `
    )
    : lacking.includes(starEl)
      ? T(
        `내 사주에 없는 ${starHan} 기운이 인연의 별 — `,
        `自分の命式にない ${starHan} の気がご縁の星 — `
      )
      : T(
        `용신 ${yongHan} · 인연의 별 ${starHan} — `,
        `用神 ${yongHan}・ご縁の星 ${starHan} — `
      );
  const gSinBonus = ["도화살", "홍염살", "역마살", "화개살", "천을귀인"].filter((k) => sinKeys.includes(k));
  const gSinLine = gSinBonus.length ? S(GRAB_META.sinsal[gSinBonus[0]]) : "";
  const gTowardWhy = T(
    `배우자궁 ${dB}(${palaceHan}) · ${palaceGodLabel} · `,
    `配偶者宮 ${dB}（${palaceHan}）・${palaceGodLabel}・`
  ) + gToward.why + (palaceStageText ? " " + palaceStageText : "");
  const grabItems = [
    { id: "action", label: gLbl("action"), signal: gAct.sig, why: gAct.why },
    { id: "talk", label: gLbl("talk"), signal: gTalk.sig, why: gTalk.why },
    { id: "money", label: gLbl("money"), signal: gMoney.sig, why: gMoney.why },
    { id: "toward", label: gLbl("toward"), signal: gToward.sig, why: gTowardWhy },
    { id: "fate", label: gLbl("fate"), signal: gFate.sig, why: gRel + gFate.why + (gSinLine ? " " + gSinLine : "") }
  ];
  const gTimeSin = ["역마살", "화개살", "도화살", "홍염살", "천을귀인"].filter((k) => sinKeys.includes(k));
  const gTime = gTimeSin.length
    ? P(GRAB_META.timing.sinsal[gTimeSin[0]], "tip")
    : P(GRAB_META.timing.el[starEl], "tip");
  const grab = {
    title: S(GRAB_META.title),
    sub: S(GRAB_META.sub),
    tipLabel: S(GRAB_META.tipLabel),
    items: grabItems,
    tip: gTime
  };

  /* ── 6-C) 한눈에 보는 인연 단서 — 잘 맞는 띠·몇월생·일주 글자 ──────── */
  const yukB = YUKHAP[dB];
  const samOthers = (SAMHAP_GROUPS.filter((g) => g.indexOf(dB) >= 0)[0] || [])
    .filter((b) => b !== dB)
    .sort((a, b) => BRANCH_ORDER.indexOf(a) - BRANCH_ORDER.indexOf(b));
  const zodiacOf = (b) => {
    const years = [ZODIAC_BASE_YEAR[b] - 12, ZODIAC_BASE_YEAR[b], ZODIAC_BASE_YEAR[b] + 12]
      .map((y) => pad2(y % 100)).join(isJa ? "・" : "·");
    return {
      branch: b, animal: isJa ? ZODIAC_JA[b] : ZODIAC_KO[b],
      label: isJa ? `${ZODIAC_JA[b]}年` : `${ZODIAC_KO[b]}띠`,
      years, relation: b === yukB ? T("육합", "六合") : T("삼합", "三合")
    };
  };
  const zodiacList = [yukB].concat(samOthers).map(zodiacOf);
  const yongMonthMeta = CLUES_META.month.els[yongEl] || CLUES_META.month.els["목"];
  const yongMonthEntry = yongMonthMeta[lang] || yongMonthMeta.ko;
  const yongMonth = `${yongMonthEntry.season} · ${yongMonthEntry.months}`;
  const yongWhy = S((counts[yongEl] || 0) === 0 ? CLUES_META.month.whyNone : CLUES_META.month.whyWeak).replace("{EL}", yongHan);
  const hapStem = CHEONGAN_HAP[dS] || "";
  const yBranches = YONG_BRANCH[yongEl] || [];
  const yongB = yBranches.find((b) => b !== yukB) || yBranches[0] || "";
  const readOf = (ch) => (STEM_READ[lang] && STEM_READ[lang][ch]) || (BRANCH_READ[lang] && BRANCH_READ[lang][ch]) || "";
  const charOf = (ch) => (isJa ? `${ch}（${readOf(ch)}）` : `${ch}(${readOf(ch)})`);
  const iljuChars = [
    hapStem ? { ch: hapStem, kind: "stem", text: charOf(hapStem), why: T(`일간 ${dS}와 천간합`, `日干 ${dS} と干合`) } : null,
    { ch: yukB, kind: "branch", text: charOf(yukB), why: T(`일지 ${dB}와 육합`, `日支 ${dB} と六合`) },
    yongB ? { ch: yongB, kind: "branch", text: charOf(yongB), why: T(`용신 ${yongHan} 기운`, `用神 ${yongHan} の気`) } : null
  ].filter(Boolean);
  const clues = {
    title: S(CLUES_META.title),
    sub: S(CLUES_META.sub),
    zodiac: { ico: CLUES_META.zodiac.ico, label: S(CLUES_META.zodiac.label), why: S(CLUES_META.zodiac.why), items: zodiacList },
    month: { ico: CLUES_META.month.ico, label: S(CLUES_META.month.label), season: yongMonthEntry.season, months: yongMonthEntry.months, main: yongMonth, why: yongWhy },
    ilju: {
      ico: CLUES_META.ilju.ico, label: S(CLUES_META.ilju.label), why: S(CLUES_META.ilju.why),
      link: S(CLUES_META.ilju.link), chars: iljuChars, text: iljuChars.map((c) => c.text).join(" · ")
    }
  };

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
      "빨리 달아올라도, 꾸준한 관심이 이어져야 오래가요.",
      "早く熱くなる代わりに、変わらない関心が続いてこそ長続きします。"
    )
    : T(
      "급하지 않게, 두세 번의 만남으로 신뢰를 쌓는 속도가 맞아요.",
      "急がず、二、三度の出会いで信頼を積む速さが似合います。"
    );
  const steps = [
    {
      id: "step1",
      text: T(
        `첫 톡은 짧고 가볍게, 질문 하나를 남겨요. ${P(godMeta, "contact")}`,
        `最初のメッセージは短く軽やかに、質問を一つ残します。${P(godMeta, "contact")}`
      ),
      signal: T("답장이 오고 대화가 두세 번 이어지면 다음 단계.", "返信があり会話が二、三度続いたら次へ。")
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
      "한계를 말로 확인한 합의 위에서 움직일 때 가장 짜릿해요. 멈춤 신호가 보이면 바로 속도를 낮춰요.",
      "限界を言葉で確かめた合意の上で動くときが一番ときめきます。止まれの合図が見えたら、すぐ速度を落として。"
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
      { k: T("인연의 별", "ご縁の星"), v: `${P(godMeta, "label")} · ${starHan} · ${starCount === 0 ? T("드러난 별 없음", "表れた星なし") : T(`사주에 ${starCount}개 (정 ${cntZheng} · 편 ${cntPian})`, `命式に${starCount}個（正 ${cntZheng}・偏 ${cntPian}）`)}` },
      { k: T("배우자궁(일지)", "配偶者宮（日支）"), v: `${dB}(${palaceHan}) · ${palaceGodLabel}${palaceStage ? ` · ${T(`${palaceStageHan}(${palaceStage})`, palaceStageHan || palaceStage)}` : ""}` },
      { k: T("오행 분포", "五行の分布"), v: elDist },
      { k: T("필요한 기운", "必要な気"), v: `${ELEMENT_HAN[yongEl]}${ELEMENT_HAN[yongEl] === starHan ? T(" (인연의 별과 같음)", "（ご縁の星と同じ）") : ""}` },
      { k: T("잘 맞는 띠", "相性のいい干支"), v: zodiacList.map((z) => `${z.animal}(${z.branch}·${z.relation})`).join(" · ") },
      { k: T("잘 맞는 달", "相性のいい月"), v: `${yongMonth} — ${yongWhy}` },
      { k: T("일주에 좋은 글자", "日柱に良い文字"), v: iljuChars.map((c) => `${c.ch}(${c.why})`).join(" · ") },
      { k: T("인연의 색(신살)", "ご縁の色（神殺）"), v: sinKeys.length ? sinKeys.join(" · ") : T("두드러진 신살 없음", "目立つ神殺なし") }
    ],
    note: T(
      "남성은 재성(정재·편재)을 아내의 별, 여성은 관성(정관·편관)을 남편의 별로 보고 일지(배우자궁)를 배우자의 자리로 읽어요. 인연의 별 오행·12운성·신살을 겹쳐 문장을 만들었고, 같은 사주면 늘 같은 결과가 나옵니다.",
      "男性は財星（正財・偏財）を妻の星、女性は官星（正官・偏官）を夫の星とし、日支（配偶者宮）を配偶者の席として読みます。ご縁の星の五行・十二運星・神殺を重ねた文で、同じ四柱ならいつも同じ結果になります。"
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
    footer: "saju-match.com/love-guide/"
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
    who, likes, grab, clues, talk, steps, secret, detail, share
  };
}
