// 감상·연습용 총보에만 적용한다. 편집기와 파트보는 원래 곁줄을 쓴다.
(function (root) {
  "use strict";
  const key = "jgb_listen_haegeum_bows_v1";

  // null은 원문 유지, 빈 문자열은 곁줄 자리까지 생략. 같은 기호를 쓰는 아쟁은 건드리지 않는다.
  function withoutBows(doc) {
    if (!doc.parts || doc.parts.length < 2) return null;
    const lanes = doc.parts.map(function (part) {
      if (part.instrument !== "해금") return null;
      const text = part.lyrics || "";
      // 구판의 가로막대·세로막대도 같은 활 기호다.
      const remaining = text.replace(/\{(?:가로표|세로표|가로막대|세로막대)\}/g, "");
      if (remaining === text) return null;
      // 활만 적힌 줄에는 빈 정간을 나타내는 '-'가 남는다.
      return /[^|\s-]/.test(remaining) ? remaining : "";
    });
    return lanes.some(text => text !== null) ? lanes : null;
  }

  function bind(button, redraw) {
    let visible = false;
    try { visible = root.localStorage.getItem(key) === "1"; } catch {}
    function sync() {
      button.setAttribute("aria-pressed", String(visible));
      button.title = visible ? "총보에서 해금 활 숨기기" : "총보에 해금 활 표시";
    }
    sync();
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
  root.JGB_LISTEN_BOWS = { withoutBows, bind };
})(window);
