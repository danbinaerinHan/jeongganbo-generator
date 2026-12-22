// 공연 영상과 고정 템포가 공유하는 악기 곁줄 보기. 편집기 원문과 독주 파트보는 유지한다.
(function (root) {
  "use strict";
  const key = "jgb_listen_lanes_v1";
  const legacyKey = "jgb_listen_haegeum_bows_v1";
  const symbols = /\{[^{}|\n]+\}/g;
  const bows = /\{(?:가로표|세로표|가로막대|세로막대)\}/g;
  const hasContent = text => /[^|\s-]/.test(text || "");

  // null은 원문 유지, ""는 곁줄 폭까지 생략. 가사나 안내 글은 지우지 않는다.
  function withoutMarks(doc) {
    if (!doc.parts || doc.parts.length < 2) return null;
    const lanes = doc.parts.map(function (part) {
      const text = part.lyrics || "";
      if (!hasContent(text)) return null;
      const words = text.replace(symbols, "");
      if (!hasContent(words)) return "";
      if (part.instrument === "가야금") return words === text ? null : words;
      if (part.instrument !== "해금" && part.instrument !== "아쟁") return null;
      const remaining = text.replace(bows, "");
      return remaining === text ? null : remaining;
    });
    return lanes.some(text => text !== null) ? lanes : null;
  }

  // 공유마당의 선율이 판독 당시와 같을 때에만 감상용 복사본에 주법을 더한다.
  async function addGayageum(doc, lane) {
    if (typeof lane?.lyrics !== "string" || !lane.lyrics || !root.crypto?.subtle) return doc;
    const part = doc.parts.find(p => p.instrument === "가야금");
    if (!part?.melody || hasContent(part.lyrics)) return doc;
    const lines = lane.lyrics.split("\n"), notes = part.melody.split("\n");
    if (lines.length !== notes.length ||
        lines.some((line, i) => line.split("|").length !== notes[i].split("|").length)) return doc;
    const bytes = new TextEncoder().encode(part.melody);
    const hash = await root.crypto.subtle.digest("SHA-256", bytes).catch(() => null);
    if (!hash) return doc;
    const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    if (id !== lane.melodySHA256) return doc;
    const parts = doc.parts.map(p => p === part ? { ...p, lyrics: lane.lyrics } : p);
    return { ...doc, parts };
  }

  function bind(button, redraw) {
    let visible = false;
    try {
      visible = (root.localStorage.getItem(key) ?? root.localStorage.getItem(legacyKey)) === "1";
    } catch {}
    function sync() {
      button.setAttribute("aria-pressed", String(visible));
      button.title = root.JGB_LANG?.en
        ? (visible ? "Hide annotation lanes in the full score" : "Show annotation lanes in the full score")
        : (visible ? "총보에서 악기 곁줄 숨기기" : "총보에 악기 곁줄 표시");
    }
    if (root.JGB_LANG) root.JGB_LANG.onChange(sync);
    else sync();
    button.addEventListener("click", function () {
      visible = !visible;
      try { root.localStorage.setItem(key, visible ? "1" : "0"); } catch {}
      sync();
      redraw();
    });
    return {
      get visible() { return visible; },
      available(on) { button.toggleAttribute("hidden", !on); }
    };
  }
  root.JGB_LISTEN_LANES = { withoutMarks, addGayageum, bind };
})(window);
