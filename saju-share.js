/* ============================================================
 * 사주매치 · 섹션별 공유 프레임워크 (v1)
 *  - 결과 전체가 아니라 “한 섹션 카드만” 이미지로 캐처해 웹 공유 API → 링크 공유 → 링크 복사 순으로 공유한다.
 *  - 버튼에 data-share-btn / data-share-target / data-share-title / data-share-text / data-share-url /
 *    data-share-file / data-share-bg / data-share-cache 를 붙이면 자동으로 동작한다.
 *  - data-copy-btn + data-copy-text 로 링크만 복사 버튼도 지원.
 *  - html2canvas 캐처는 클릭 시 transient activation 이 끝나기 전에 미리 준비(prepareShareImage)해 둘 수 있다.
 * ============================================================ */

export function defaultShareUrl() {
  const origin = (typeof location !== "undefined" && location.origin && /^https?:/.test(location.protocol)) ? location.origin : "https://saju-match.com";
  return origin + "/";
}

function getH2C() {
  if (typeof html2canvas !== "undefined") return html2canvas;
  if (typeof window !== "undefined" && typeof window.html2canvas === "function") return window.html2canvas;
  return null;
}

export function captureToCanvas(element, backgroundColor) {
  const h2c = getH2C();
  if (!h2c) return Promise.reject(new Error("html2canvas를 불러오지 못했습니다."));
  return h2c(element, {
    scale: Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) ? Math.max(1, window.devicePixelRatio) : 2),
    useCORS: true,
    backgroundColor: (backgroundColor === undefined) ? null : backgroundColor,
    /* 화면에서는 숨긴 워터마크(.nob-share-brand/.share-card-brand)를 캡처 복제본에서만 보이게 한다 */
    onclone: (clonedDoc) => {
      try {
        clonedDoc.querySelectorAll(".nob-share-brand, .share-card-brand").forEach(el => { el.style.display = "block"; });
      } catch (_) { /* ignore */ }
    }
  });
}

export function canvasToShareFile(canvas, filename) {
  return new Promise((resolve, reject) => {
    if (!canvas.toBlob) { reject(new Error("toBlob을 지원하지 않습니다.")); return; }
    canvas.toBlob(blob => {
      if (!blob) { reject(new Error("이미지 변환에 실패했습니다.")); return; }
      try { resolve(new File([blob], filename, { type: "image/png" })); } catch (err) { reject(err); }
    }, "image/png");
  });
}

export function copyText(payload) {
  const text = String(payload == null ? "" : payload);
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => copyTextFallback(text));
  }
  return Promise.resolve(copyTextFallback(text));
}
function copyTextFallback(payload) {
  try {
    const area = document.createElement("textarea");
    area.value = payload;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, payload.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    if (ok) return true;
  } catch (err) { console.warn("클립보드 복사 실패:", err); }
  try { window.prompt("아래 내용을 복사해 공유해 주세요.", payload); } catch (err) { console.warn("prompt 표시 실패:", err); }
  return false;
}

const shareImageCache = {};

export function prepareShareImage(key, { element, filename, backgroundColor, delay } = {}) {
  if (!element || !key) return;
  if (typeof document === "undefined") return;
  const entry = { file: null, pending: null };
  shareImageCache[key] = entry;
  const wait = (delay === undefined) ? 800 : delay;
  entry.pending = new Promise(resolve => setTimeout(resolve, wait))
    .then(() => captureToCanvas(element, backgroundColor))
    .then(canvas => canvasToShareFile(canvas, filename || "saju-match.png"))
    .then(file => { entry.file = file; entry.pending = null; return file; })
    .catch(err => { console.warn("공유 이미지 준비 실패:", err && err.message || err); entry.pending = null; return null; });
}

export async function getShareFile({ key, element, filename, backgroundColor }) {
  const entry = key ? shareImageCache[key] : null;
  if (entry) {
    if (entry.file) return entry.file;
    if (entry.pending) {
      const settled = await Promise.race([
        entry.pending,
        new Promise(resolve => setTimeout(() => resolve(null), 800))
      ]);
      if (settled) return settled;
      if (entry.file) return entry.file;
    }
  }
  try {
    const canvas = await captureToCanvas(element, backgroundColor);
    return await canvasToShareFile(canvas, filename || "saju-match.png");
  } catch (err) {
    console.warn("결과 이미지 캡처 실패:", err && err.message || err);
    return null;
  }
}

/* 섹션 카드 하나를 캡처해 웹 공유 API → 링크 공유 → 링크 복사 순으로 공유 */
export async function shareElement({ element, filename, title, text, button, backgroundColor, cacheKey, url } = {}) {
  if (!element) return false;
  const shareText = (text || title || "사주 매치").trim();
  const shareTitle = title || "사주 매치";
  const shareUrl = url || defaultShareUrl();
  const originalHtml = button ? button.innerHTML : "";
  if (button) { button.disabled = true; button.classList.add("is-sharing"); }
  let shared = false;
  let copied = false;
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      const file = await getShareFile({ key: cacheKey, element, filename, backgroundColor });
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: shareTitle, text: shareText, url: shareUrl });
          shared = true;
        } catch (err) {
          if (err && err.name === "AbortError") return false;
          console.warn("이미지 공유 실패, 링크 공유로 재시도합니다:", err);
        }
      }
      if (!shared) {
        try {
          await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
          shared = true;
        } catch (err) {
          if (err && err.name === "AbortError") return false;
          console.warn("공유 실패, 링크 복사로 전환합니다:", err);
        }
      }
    }
    if (!shared) copied = await copyText(`${shareText}\n${shareUrl}`);
    if (button) {
      button.textContent = shared ? "공유 완료!" : (copied ? "링크 복사됨!" : "공유하기");
      setTimeout(() => { try { button.innerHTML = originalHtml; } catch (_) { /* ignore */ } }, 2000);
    }
    return shared || copied;
  } finally {
    if (button) { button.disabled = false; button.classList.remove("is-sharing"); }
  }
}

let actionsBound = false;

export function initShareActions() {
  if (actionsBound || typeof document === "undefined") return;
  actionsBound = true;

  document.addEventListener("click", async (e) => {
    const t = e.target;
    if (!t || !t.closest) return;

    const copyBtn = t.closest("[data-copy-btn]");
    if (copyBtn) {
      e.preventDefault();
      if (copyBtn.dataset.busy === "1") return;
      copyBtn.dataset.busy = "1";
      const original = copyBtn.innerHTML;
      const ok = await copyText(copyBtn.dataset.copyText || "");
      copyBtn.textContent = ok ? "복사됨!" : "복사 실패";
      setTimeout(() => { try { copyBtn.innerHTML = original; } catch (_) { /* ignore */ } copyBtn.dataset.busy = ""; }, 1800);
      return;
    }

    /* 아코디언을 펼치면 그 카드만 미리 캡처해 둔다(이미지 공유 성공률↑) */
    const toggle = t.closest("[data-noble-toggle]");
    if (toggle) {
      setTimeout(() => {
        try {
          const acc = toggle.closest("[data-noble-acc]");
          const btn = acc ? acc.querySelector("[data-share-btn]") : null;
          if (acc && btn && acc.classList.contains("is-open") && btn.dataset.shareCache) {
            prepareShareImage(btn.dataset.shareCache, {
              element: acc,
              filename: btn.dataset.shareFile,
              backgroundColor: btn.dataset.shareBg || "#fffdf9",
              delay: 80
            });
          }
        } catch (_) { /* ignore */ }
      }, 420);
      return;
    }

    const btn = t.closest("[data-share-btn]");
    if (!btn) return;
    e.preventDefault();
    if (btn.dataset.busy === "1") return;
    btn.dataset.busy = "1";
    try {
      const sel = btn.getAttribute("data-share-target");
      let element = sel ? document.querySelector(sel) : null;
      if (!element) element = btn.closest("[data-share-scope]") || btn.closest("[data-share-card]");
      if (!element) return;
      await shareElement({
        element,
        filename: btn.dataset.shareFile || "saju-match-share.png",
        title: btn.dataset.shareTitle || "사주 매치",
        text: btn.dataset.shareText || "",
        button: btn,
        backgroundColor: btn.dataset.shareBg || "#fffdf9",
        cacheKey: btn.dataset.shareCache || null,
        url: btn.dataset.shareUrl || defaultShareUrl()
      });
    } finally {
      btn.dataset.busy = "";
    }
  });
}
