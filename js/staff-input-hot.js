// 오선보 입력 — 악보 위에서 바로 고치는 두 자리: 첫 보표의 음자리표(누르면 높은음 ↔ 낮은음)와
// 조표(누르면 조표 목록). 조판기가 그린 g.clef · g.keySig 상자 위에 투명한 누름 자리를 얹는다.
//
// 상태는 여기 두지 않는다 — 조표·음자리표 값은 늘 모형(st.doc)에 있고, 이 파일은 지금 값을
// 물어보는 함수(getKey)와 바꾸라는 함수(onKey·onClef)만 받는다. 위쪽 고르는 칸과 이 팝업이
// 같은 모형을 보므로 둘이 어긋날 수 없다.
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;

  function rectIn(el, base) {
    const r = el.getBoundingClientRect();
    return { left: r.left - base.left, top: r.top - base.top, right: r.right - base.left,
             bottom: r.bottom - base.top, w: r.width, h: r.height };
  }

  // 첫 보표의 음자리표 상자와 조표 자리(조표가 없으면 음자리표 오른쪽 ~ 박자표 왼쪽의 빈자리)
  function regions(host, paper) {
    const staff = paper.querySelector("g.staff");
    const clef = staff && staff.querySelector("g.clef");
    if (!clef) return null;
    const base = host.getBoundingClientRect();
    const off = { x: host.scrollLeft, y: host.scrollTop };
    const c = rectIn(clef, base);
    const lines = rectIn(staff, base);
    const key = staff.querySelector("g.keySig");
    const meter = staff.querySelector("g.meterSig");
    const k = key ? rectIn(key, base) : null;
    const m = meter ? rectIn(meter, base) : null;
    let left = c.right + 2;
    let right = k && k.w > 1 ? k.right + 2 : m ? m.left - 1 : left + c.w;
    // 조표가 없으면 빈틈이 좁다(5px 남짓) — 누를 만한 폭(14px)이 되게 빈틈 가운데로 넓힌다
    const minW = 14;
    if (right - left < minW) { const mid = (left + right) / 2; left = mid - minW / 2; right = mid + minW / 2; }
    const top = Math.min(c.top, lines.top), bottom = Math.max(c.bottom, lines.bottom);
    return {
      clef: { x: c.left - 3 + off.x, y: top + off.y, w: Math.min(c.w + 5, left - c.left + 3), h: bottom - top },
      key: { x: left + off.x, y: top + off.y, w: right - left, h: bottom - top }
    };
  }

  function makeSpot(cls, title) {
    const d = document.createElement("div");
    d.className = "si-hot " + cls;
    d.title = title;
    d.hidden = true;
    return d;
  }

  function setBox(el, b) {
    el.style.left = Math.round(b.x) + "px";
    el.style.top = Math.round(b.y) + "px";
    el.style.width = Math.round(b.w) + "px";
    el.style.height = Math.round(b.h) + "px";
    el.hidden = false;
  }

  // ----- 조표 팝업 -----
  function buildPop() {
    const pop = document.createElement("div");
    pop.className = "si-keypop";
    pop.setAttribute("role", "listbox");
    pop.setAttribute("aria-label", "조표");
    pop.hidden = true;
    M.keyOptions().forEach(function (o) {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "option");
      b.dataset.value = String(o.value);
      b.innerHTML = "<b>" + o.sign + "</b><span>" + o.name + "</span>";
      pop.appendChild(b);
    });
    document.body.appendChild(pop);
    return pop;
  }

  // 누른 자리 옆에 띄우되 화면 밖으로 나가지 않게 — 오른쪽이 모자라면 왼쪽, 위아래는 안으로 당긴다
  function placePop(pop, anchor) {
    const a = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight, pad = 8;
    let x = a.right + 6;
    if (x + w > innerWidth - pad) x = Math.max(pad, a.left - w - 6);
    const y = Math.max(pad, Math.min(a.top, innerHeight - h - pad));
    pop.style.left = Math.round(x) + "px";
    pop.style.top = Math.round(y) + "px";
  }

  function create(opts) {
    const host = opts.host;
    const clefSpot = makeSpot("si-hot-clef", "");
    const keySpot = makeSpot("si-hot-key", "누르면 조표를 고릅니다.");
    host.appendChild(clefSpot);
    host.appendChild(keySpot);
    const pop = buildPop();
    let active = -1;

    function options() { return Array.prototype.slice.call(pop.children); }
    function highlight(i) {
      const list = options();
      active = Math.max(0, Math.min(list.length - 1, i));
      list.forEach(function (b, k) { b.classList.toggle("on", k === active); b.setAttribute("aria-selected", k === active ? "true" : "false"); });
      list[active].scrollIntoView({ block: "nearest" });
    }
    function open() {
      pop.hidden = false;
      const cur = String(opts.getKey());
      options().forEach(function (b) { b.classList.toggle("cur", b.dataset.value === cur); });
      highlight(options().findIndex(function (b) { return b.dataset.value === cur; }));
      placePop(pop, keySpot);
      keySpot.classList.add("open");
    }
    function close() { pop.hidden = true; keySpot.classList.remove("open"); }
    function choose(i) { const b = options()[i]; close(); if (b) opts.onKey(Number(b.dataset.value)); }

    function guard(e) { e.preventDefault(); e.stopPropagation(); }   // 악보의 커서 옮기기·포커스 잃기를 막는다
    clefSpot.addEventListener("mousedown", function (e) { guard(e); close(); opts.onClef(); });
    keySpot.addEventListener("mousedown", function (e) { guard(e); if (pop.hidden) open(); else close(); });
    pop.addEventListener("mousedown", function (e) {
      guard(e);
      const b = e.target.closest("button");
      if (b) choose(options().indexOf(b));
    });
    document.addEventListener("mousedown", function (e) {
      if (!pop.hidden && !pop.contains(e.target) && e.target !== keySpot) close();
    }, true);
    window.addEventListener("resize", close);

    return {
      place: function (paper) {
        const r = regions(host, paper);
        if (!r) { clefSpot.hidden = keySpot.hidden = true; close(); return; }
        setBox(clefSpot, r.clef);
        setBox(keySpot, r.key);
        clefSpot.title = opts.getClef() === "bass" ? "누르면 높은음자리표로 바꿉니다." : "누르면 낮은음자리표로 바꿉니다.";
        if (!pop.hidden) placePop(pop, keySpot);
      },
      isOpen: function () { return !pop.hidden; },
      close: close,
      // 팝업이 열려 있으면 ↑↓·Home·End로 고르고 Enter로 정한다. 다룬 키면 true.
      handleKey: function (e) {
        if (pop.hidden) return false;
        const n = options().length;
        const moves = { ArrowUp: active - 1, ArrowDown: active + 1, Home: 0, End: n - 1, PageUp: active - 5, PageDown: active + 5 };
        if (e.code in moves) { highlight(moves[e.code]); return true; }
        if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space") { choose(active); return true; }
        if (e.code === "Escape") { close(); return true; }
        close();
        return false;
      }
    };
  }

  root.JGB_SI_HOT = { create: create, regions: regions };
})(typeof window !== "undefined" ? window : globalThis);
