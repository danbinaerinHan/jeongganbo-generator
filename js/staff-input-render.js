// 오선보 입력 — 화면 조판(Verovio)과 고른 음표·커서 표시.
//
// 조판기(js/vendor/verovio-toolkit-wasm.js, LGPL, 6.7MB)는 편집기(app.js loadVerovio)와 같은
// 수법으로 **처음 그릴 때 <script>로 불러온다**. 못 불러오면 그 사실만 알리고 입력은 그대로 된다
// (모형·저장·넘겨주기는 조판기와 무관하다).
//
// 음표 id → 그림: MusicXML <note id>를 조판기가 그림의 <g id>로 그대로 옮기므로
// (js/staff-input-musicxml.js 머리말) 따로 대응표를 만들지 않고 getElementById로 짚는다.
(function (root) {
  "use strict";
  const VRV_SRC = "js/vendor/verovio-toolkit-wasm.js";
  const SCALE = 56;            // 조판 배율(편집기 오선보 100% ≈ 40)
  const DEBOUNCE_MS = 30;      // 글쇠를 연달아 눌러도 그림은 한 번에 몰아 그린다

  let tk = null, vrvState = "";   // "" 안 불림 · "loading" · "failed"
  const waiters = [];

  function loadVerovio(done) {
    if (tk) { done(tk); return; }
    if (vrvState === "failed") { done(null); return; }
    waiters.push(done);
    if (vrvState === "loading") return;
    vrvState = "loading";
    const s = document.createElement("script");
    s.src = VRV_SRC;
    s.onload = function () {
      root.verovio.module.onRuntimeInitialized = function () {
        tk = new root.verovio.toolkit();
        vrvState = "";
        waiters.splice(0).forEach(function (w) { w(tk); });
      };
    };
    s.onerror = function () { vrvState = "failed"; waiters.splice(0).forEach(function (w) { w(null); }); };
    document.head.appendChild(s);
  }

  function engrave(xml, widthPx, zoom) {
    const scale = Math.round(SCALE * zoom / 100);
    tk.setOptions({
      scale: scale, pageWidth: Math.max(600, Math.floor(widthPx * 100 / scale)),
      spacingSystem: widthPx < 480 ? 9 : 14, minLastJustification: 0.25,
      lyricSize: 3.5, lyricTopMinMargin: 4,
      pageHeight: 60000, adjustPageHeight: true, breaks: "auto",
      header: "none", footer: "none", pageMarginTop: 40, pageMarginBottom: 40,
      pageMarginLeft: 40, pageMarginRight: 40
    });
    if (!tk.loadData(xml)) throw new Error("조판기가 악보를 읽지 못했습니다.");
    let html = "";
    for (let i = 1, n = tk.getPageCount(); i <= n; i++) html += tk.renderToSVG(i, {});
    return html;
  }

  // 그림판 하나 — host 안에 그림 칸과 커서 막대를 둔다
  // onDrawn — 그림을 새로 그린 뒤마다 불린다(악보 위 누르는 자리를 다시 앉히는 데 쓴다)
  function create(host, onStatus, onDrawn) {
    const paper = document.createElement("div");
    paper.className = "si-svg";
    const caret = document.createElement("div");
    caret.className = "si-caret";
    caret.hidden = true;
    // 커서 입력에서 짚은 음높이 — 빈 음표머리 하나와, 보표 밖이면 덧줄
    const ghost = document.createElement("div");
    ghost.className = "si-ghost";
    ghost.hidden = true;
    host.appendChild(paper);
    host.appendChild(caret);
    host.appendChild(ghost);
    const preview = document.createElement("div");
    preview.className = "si-ghost si-preview";
    preview.hidden = true;
    host.appendChild(preview);
    // 고른 음표를 감싸는 옅은 상자 — 악보 그림 **뒤**에 깔아야 음표가 흐려지지 않는다(그림 칸보다 앞에 둔다)
    const pickBox = document.createElement("div");
    pickBox.className = "si-pickbox";
    pickBox.hidden = true;
    host.insertBefore(pickBox, paper);
    const view = { zoom: 100, host: host, paper: paper, caret: caret, ghost: ghost, pickBox: pickBox,
                   xml: "", drawn: "", timer: 0, mark: null };

    function draw() {
      view.timer = 0;
      if (!tk) {
        onStatus("조판기를 불러오는 중입니다…");
        loadVerovio(function (t) { if (t) draw(); else onStatus("오선보를 표시할 수 없습니다. 음표 입력, 저장 및 정간보 변환은 가능합니다."); });
        return;
      }
      try {
        preview.hidden = true;
        paper.innerHTML = engrave(view.xml, (paper.clientWidth - 16) || 900, view.zoom);
        // 한글의 실제 폭은 조판기의 기본 글꼴과 달라 마지막 음절이 한쪽으로 치우칠 수 있다.
        // 짧은 가사만 음표머리 가운데에 둔다. 긴 단어는 조판기의 충돌 회피 위치를 유지한다.
        const centers = [];
        paper.querySelectorAll(".note .verse text").forEach(text => {
          if (Array.from(text.textContent.trim()).length !== 1) return;
          const head = text.closest(".note").querySelector(".notehead");
          if (!head) return;
          const r = head.getBBox();
          centers.push([text, r.x + r.width / 2]);
        });
        centers.forEach(([text, x]) => {
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("x", x);
        });
        view.staves = Array.from(paper.querySelectorAll("g.staff"), staff => ({
          staff, first: staff.querySelector(":scope > path")
        }));
        view.drawn = view.xml;
        onStatus("");
      } catch (e) {
        onStatus(e.message || "악보를 그리지 못했습니다.");
      }
      applyMark(view);
      if (onDrawn) onDrawn(paper);
    }

    return {
      update: function (xml) {
        if (xml === view.xml && view.drawn === xml) return;
        view.xml = xml;
        if (!view.timer) view.timer = setTimeout(draw, DEBOUNCE_MS);
      },
      redraw: function () { view.drawn = ""; if (!view.timer) view.timer = setTimeout(draw, DEBOUNCE_MS); },
      mark: function (m) { view.mark = m; applyMark(view); },
      zoom: function (percent) { view.zoom = percent; this.redraw(); },
      follow: function (id) {
        const note = inPaper(view, id);
        if (note) reveal(host, note);
      },
      point: function (x, y) { return point(view, x, y); },
      preview: function (at, steps, label) {
        placeGhost({ host, ghost: preview }, at, steps);
        if (at && label) {
          const name = document.createElement("span");
          name.className = "si-pitch";
          name.textContent = label;
          name.style.left = Math.max(2, Math.min(host.clientWidth - 46, at.x - at.base.left - 18)) + host.scrollLeft + "px";
          name.style.top = Math.max(1, at.lines.mid - steps * at.lines.sp / 2 - at.base.top - 34) + host.scrollTop + "px";
          preview.appendChild(name);
        }
      },
      positionLyric: function (id) {
        const el = inPaper(view, id);
        if (!el) return;
        const input = host.querySelector("input");
        const r = headRect(el), base = host.getBoundingClientRect();
        const verse = el.querySelector(".verse");
        const system = el.closest(".system");
        const line = verse || (system && system.querySelector(".verse"));
        const y = line ? line.getBoundingClientRect().top - 4 :
          Math.max(staffLines(el.closest("g.staff")).bottom + 14, el.getBoundingClientRect().bottom + 6);
        const left = (r.left + r.right) / 2 - base.left + host.scrollLeft - input.offsetWidth / 2;
        input.style.left = Math.max(2, Math.min(host.scrollWidth - input.offsetWidth - 3, left)) + "px";
        input.style.top = Math.round(y - base.top + host.scrollTop) + "px";
        reveal(host, input);
      }
    };
  }

  // ----- 고른 음표·커서 -----
  // m = { sel:[조각 id], caret:{ id, side:"after"|"before"|"on" } | null,
  //       ghost: 가운데 줄에서 센 음높이 칸 수(선·칸 하나 = 1) | null,
  //       box: 고른 음표(눌러 고른 것)를 상자로 감쌀지 }
  function applyMark(view) {
    const m = view.mark || { sel: [], caret: null };
    Array.prototype.forEach.call(view.paper.querySelectorAll(".si-sel"), function (el) { el.classList.remove("si-sel"); });
    m.sel.forEach(function (id) {
      const el = document.getElementById(id);
      if (el && view.paper.contains(el)) el.classList.add("si-sel");
    });
    const box = placePickBox(view, m.box && m.sel.length ? m.sel[0] : null);
    if (box && !view.host.classList.contains("si-writing")) reveal(view.host, box);
    const at = placeCaret(view, m.caret);
    placeGhost(view, at, m.ghost);
    if (at && !view.host.classList.contains("si-writing")) {
      reveal(view.host, view.caret);
      const anchor = m.sel.length && inPaper(view, m.sel[0]);
      if (anchor) reveal(view.host, anchor);
    }
  }

  // 고른 음표(첫 조각) 둘레에 상자를 깐다 — 기둥·꼬리·임시표까지 든 음표 그림 전체에 여백을 조금 두고
  function placePickBox(view, id) {
    const el = id && inPaper(view, id);
    if (!el) { view.pickBox.hidden = true; return null; }
    const r = el.getBoundingClientRect(), base = view.host.getBoundingClientRect();
    const staff = el.closest("g.staff");
    const pad = Math.max(4, Math.round((staff ? staffLines(staff).sp : 10) * 0.5));
    Object.assign(view.pickBox.style, {
      left: Math.round(r.left - pad - base.left + view.host.scrollLeft) + "px",
      top: Math.round(r.top - pad - base.top + view.host.scrollTop) + "px",
      width: Math.round(r.width + 2 * pad) + "px", height: Math.round(r.height + 2 * pad) + "px"
    });
    view.pickBox.hidden = false;
    return view.pickBox;
  }

  function inPaper(view, id) {
    const el = id && document.getElementById(id);
    return el && view.paper.contains(el) ? el : null;
  }

  // 오선 다섯 줄의 자리(화면 좌표) — 조판기는 줄을 g.staff 바로 아래 <path>로 긋는다
  function staffLines(staffEl) {
    const ys = Array.prototype.filter.call(staffEl.children, function (c) { return c.tagName === "path"; })
      .map(function (p) { const r = p.getBoundingClientRect(); return (r.top + r.bottom) / 2; })
      .sort(function (a, b) { return a - b; });
    const r = ys.length < 5 && staffEl.getBoundingClientRect();
    const top = ys.length >= 5 ? ys[0] : r.top, bottom = ys.length >= 5 ? ys[4] : r.bottom;
    return { top: top, bottom: bottom, mid: (top + bottom) / 2, sp: (bottom - top) / 4 };
  }

  // 커서 막대를 세우고, 그 자리(화면 좌표 x·오선)를 돌려준다
  function placeCaret(view, c) {
    const el = c && inPaper(view, c.id);
    if (!el) { view.caret.hidden = true; return null; }
    const staff = el.closest("g.staff") || el;
    const base = view.host.getBoundingClientRect();
    const r = headRect(el);
    const lines = staffLines(staff);
    const x = c.side === "after" ? r.right + 5 : c.side === "on" ? (r.left + r.right) / 2 : r.left - 5;
    const reach = lines.sp * 1.45;
    view.caret.style.left = Math.round(x - 1 - base.left + view.host.scrollLeft) + "px";
    view.caret.style.top = Math.round(lines.top - reach - base.top + view.host.scrollTop) + "px";
    view.caret.style.height = Math.round(lines.bottom - lines.top + 2 * reach) + "px";
    view.caret.hidden = false;

    return { x: c.side === "after" ? x + lines.sp * 1.2 : x, lines: lines, base: base };
  }

  function placeGhost(view, at, steps) {
    if (!at || steps == null) { view.ghost.hidden = true; return; }
    const L = at.lines, sp = L.sp;
    const ox = view.host.scrollLeft - at.base.left, oy = view.host.scrollTop - at.base.top;
    const yOf = function (k) { return L.mid - k * sp / 2; };
    let html = "<i class=\"si-ghost-head\" style=\"left:" + Math.round(at.x - sp * 0.65 + ox) + "px;top:" +
      Math.round(yOf(steps) - sp / 2 + oy) + "px;width:" + Math.round(sp * 1.3) + "px;height:" + Math.round(sp) + "px\"></i>";
    for (let k = 6; k <= Math.abs(steps); k += 2) {
      const y = yOf(steps > 0 ? k : -k);
      html += "<i class=\"si-ghost-ledger\" style=\"left:" + Math.round(at.x - sp + ox) + "px;top:" +
        Math.round(y + oy) + "px;width:" + Math.round(sp * 2) + "px\"></i>";
    }
    view.ghost.innerHTML = html;
    view.ghost.hidden = false;
  }

  function reveal(host, el) {
    const r = el.getBoundingClientRect(), h = host.getBoundingClientRect();
    if (r.bottom > h.bottom - 12) host.scrollTop += r.bottom - h.bottom + 12;
    else if (r.top < h.top + 12) host.scrollTop -= h.top - r.top + 12;
    if (r.right > h.right - 16) host.scrollLeft += r.right - h.right + 16;
    else if (r.left < h.left + 16) host.scrollLeft -= h.left - r.left + 16;
  }

  function headRect(el) {
    return (el.querySelector(".notehead") || el).getBoundingClientRect();
  }

  // 음표와 빈 마디를 따로 검색하면 한 음만 있어도 그 음이 항상 이긴다.
  // 먼저 다섯 선의 실제 범위로 마디를 고른 다음, 그 안의 음표머리만 비교한다.
  function point(view, x, y) {
    if (view.xml !== view.drawn || !view.staves) return null;
    let best = null;
    const direct = document.elementFromPoint(x, y)?.closest(".note,.rest")?.closest("g.staff");
    view.staves.forEach(({staff, first}, mi) => {
      if (direct && direct !== staff) return;
      if (!first) return;
      const r = first.getBoundingClientRect();
      if (!direct && (x < r.left - 1 || x > r.right + 1 || Math.abs(y - r.top) > 160)) return;
      const lines = staffLines(staff), dy = Math.abs(y - lines.mid);
      if (!lines.sp || (!direct && dy > lines.sp * 6) || (best && best.dy <= dy)) return;
      best = { mi, staff, lines, dy, x, base: view.host.getBoundingClientRect(),
        steps: Math.round((lines.mid - y) * 2 / lines.sp) };
    });
    if (!best) return null;
    best.items = Array.from(best.staff.querySelectorAll(".note, .rest, .mRest")).map(el => {
      const r = headRect(el);
      return { id: el.id, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    });
    return best;
  }

  root.JGB_SI_RENDER = { create: create, loadVerovio: loadVerovio };
})(typeof window !== "undefined" ? window : globalThis);
