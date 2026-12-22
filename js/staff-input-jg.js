// 오선보 입력의 정간보 칸(JGB_SI_JG) — 적는 대로 정간보로 옮겨 진짜 편집기 그림으로 보인다.
//
//   옮기기: js/mxl-import*.js의 JGB_MXL_IMPORT(analyze · convert). 여기서 셈을 다시 하지 않는다.
//   방식 고르기: js/mxl-options.js(오선보 가져오기 화면과 같은 문구·기본값) + 짜임 칸 js/mxl-options-ui.js.
//   고른 값은 **악보 문서의 doc.jg**에 산다(opts.onChoice가 되돌리기 되는 명령으로 적는다) — 그래서
//   새로고침·[편집기에서 열기]·되돌리기를 지나도 남는다. MusicXML에는 안 적힌다(정간보 쪽 일이라서).
//   그리기: editor.html?embed=1 iframe(app.js startEmbed). 문서는 postMessage로만 넣는다 —
//           끼워 보기는 저장소를 안 만지므로 사용자의 편집기 작업이 덮이지 않는다.
//   듣기: postMessage({type:"jgb-embed-play", on}) → 편집기가 jgb-embed-playing으로 켜짐/꺼짐을 알린다.
//   편집기에서 열기: sessionStorage["jgb_doc_handoff"] + editor.html#handoff(app.js consumeDocHandoff).
//
// 옮기는 일은 **치는 즉시** 한다 — 글쇠마다 기다림을 새로 거는(디바운스) 대신 THROTTLE_MS 안의
// 입력을 한 번에 몰아 옮긴다(오선보 그림과 같은 수법). 예전엔 0.3초 디바운스라 연달아 치는 동안
// 정간보가 멈춰 있었다(2026-12 사용자 요청). 그림을 그리는 편집기가 앞 문서를 다 그리기 전엔
// 다음 문서를 보내지 않고 가장 새것 하나만 남겨 둔다(drawing) — 긴 악보에서 그림이 밀려 쌓이지 않게.
// 그리고 이 칸이 화면에 보일 때만 한다
// (칸이 숨어 있으면—display:none 등—미뤄 두었다가 다시 보일 때 옮긴다).
(function (root) {
  "use strict";
  const lang = root.JGB_LANG, L = root.JGB_STAFF_LANG;

  const I = root.JGB_MXL_IMPORT, O = root.JGB_MXL_OPTIONS, UI = root.JGB_MXL_OPTIONS_UI;
  const THROTTLE_MS = 30;
  const WARN_SHOW = 100;
  const DOC_HANDOFF_KEY = "jgb_doc_handoff";
  const EDITOR_URL = "editor.html#handoff";
  // 메시지를 보낼 상대 출처. 파일을 더블클릭해 열면(file://) 출처가 "null"이라 그 값을 그대로
  // 넣으면 postMessage가 예외를 던져 정간보 칸이 영영 안 바뀐다(2026-12 사용자 제보). 그때만 "*"로
  // 보내고, 받는 쪽은 출처 대신 **보낸 창(e.source)** 으로 상대를 가린다.
  const FILE = location.origin === "null" || location.protocol === "file:";
  const MSG_TARGET = FILE ? "*" : location.origin;
  // 받은 메시지가 같은 출처인가 — 파일로 열면 location.origin은 "file://"인데 메시지의 출처는
  // "null"로 와서 그대로 견주면 늘 어긋난다. 그때는 보낸 창(e.source)만으로 가린다.
  function sameOrigin(e) { return e.origin === location.origin || (FILE && e.origin === "null"); }

  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }

  function selectOf(id, items) {
    const s = el("select", { id: id });
    items.forEach(function (it) { s.appendChild(el("option", { value: it.value }, it.label)); });
    return s;
  }

  function field(label, control, hintId, forId) {
    const f = el("div", { class: "si-jg-field" });
    f.appendChild(forId ? el("label", { class: "si-jg-label", for: forId }, label) : el("div", { class: "si-jg-label" }, label));
    f.appendChild(control);
    if (hintId) f.appendChild(el("p", { class: "si-jg-hint", id: hintId }));
    return f;
  }

  // 방식 고르는 칸들 — 문구는 전부 JGB_MXL_OPTIONS에서 온다
  function buildOptions(box) {
    const seg = el("div", { class: "si-jg-seg", role: "radiogroup", "aria-label": O.LABELS.mode });
    O.MODES.forEach(function (m, i) {
      const lab = el("label");
      const r = el("input", { type: "radio", name: "siJgMode", value: m.value });
      if (i === 0) r.checked = true;
      lab.appendChild(r);
      lab.appendChild(document.createTextNode(" " + m.label));
      seg.appendChild(lab);
    });
    box.appendChild(field(O.LABELS.mode, seg, "siJgModeHint"));
    const scaleBox = field(O.LABELS.scale, el("select", { id: "siJgScale" }), null, "siJgScale");
    scaleBox.id = "siJgScaleBox";
    scaleBox.appendChild(el("p", { id: "siScaleDetails", class: "si-jg-hint" }));
    box.appendChild(scaleBox);
    const hwangBox = field(O.LABELS.hwang, selectOf("siJgHwang", O.HWANG), null, "siJgHwang");
    hwangBox.id = "siJgHwangBox";
    hwangBox.appendChild(el("p", { class: "si-jg-hint" }, O.HWANG_HINT));
    box.appendChild(hwangBox);
    const lab = el("label", { class: "si-jg-check" });
    const cb = el("input", { type: "checkbox", id: "siJgLyrics" });
    cb.checked = true;
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(" " + O.LABELS.lyrics));
    box.appendChild(lab);
  }

  function create(opts) {
    const $ = function (id) { return document.getElementById(id); };
    const frame = $("siJgFrame"), pane = opts.pane;
    // 사람이 고른 값만 담는다(없는 칸 = 아직 안 고름 → 분석이 권하는 값). 정본은 doc.jg.
    let choice = {}, sentChoice = null;
    let xml = null, sentXml = null, ready = false, timer = 0, result = null, instruments = [];
    let drawing = false, postedDoc = null;   // 편집기가 그리는 중인가 · 마지막으로 보낸 문서

    buildOptions($("siJgOpts"));
    const frameUi = UI.build($("siJgFrameOpts"), "siJg", setChoice);

    // 선택 후 곧바로 A–G 입력을 이어 간다. 직접 입력 중에는 숫자 칸을 유지한다.
    $("siJgQuick").addEventListener("change", e => {
      if (e.target.tagName === "SELECT" && !e.target.hidden) $("siStaff").focus({ preventScroll: true });
    });

    function visible() { return !!pane.offsetParent; }

    function fillScales(info, si) {
      const sel = $("siJgScale");
      sel.textContent = "";
      const best = O.bestScale(info.scaleFits);
      info.scaleFits.forEach(function (s, i) {
        const o = el("option", { value: s.name }, O.scaleLabel(s) + (i === best ? " · " + O.LABELS.best : ""));
        sel.appendChild(o);
      });
      sel.selectedIndex = si;
      const selected = info.scaleFits[si];
      $("siScaleDetails").textContent = selected ?
        [selected.scale.join(" "), L.shiftLabel(selected.transpose), si === best ? "Best fit" : ""].filter(Boolean).join(" · ") : "";
    }

    function syncControls(info, r) {
      const scale = r.opts.pitchMode === "scale";
      $("siJgScaleBox").hidden = !scale;
      $("siJgHwangBox").hidden = scale;
      $("siJgModeHint").textContent = O.MODE_HINT[r.opts.pitchMode];
      fillScales(info, r.scaleIndex);
      $("siJgHwang").value = String(r.opts.hwangMidi);
      $("siJgLyrics").checked = r.opts.lyricsToGyeotjul;
      document.querySelectorAll("input[name=siJgMode]").forEach(function (x) { x.checked = x.value === r.opts.pitchMode; });
      frameUi.sync({ info, daegang: result.doc.controls.daegang, time: info.timeSigs[0], unit: r.opts.beatUnit, choice: choice, beats: Number(result.doc.controls.beats),
                     hasPickup: info.pickup, instruments: instruments });
    }

    function renderWarnings(list) {
      const tbl = $("siJgWarns"), tb = tbl.querySelector("tbody");
      tb.textContent = "";
      $("siWarnings").hidden = !list.length;
      $("siJgWarnHead").textContent = L.warnings(list, WARN_SHOW, "변환 중 변경 · 생략 " + list.length + "건" +
        (list.length > WARN_SHOW ? " (처음 " + WARN_SHOW + "건 표시)" : ""));
      list.slice(0, WARN_SHOW).forEach(function (w) {
        const tr = el("tr");
        [el("td", { class: "num" }, String(w.measure)), el("td", null, L.ui(w.msg))].forEach(function (td) { tr.appendChild(td); });
        tb.appendChild(tr);
      });
      tbl.hidden = !list.length;
    }

    let errorMessage = "", lastOptions;
    function showError(msg) {
      errorMessage = msg;
      result = null;
      $("siWarnings").hidden = false;
      $("siJgWarnHead").textContent = L.ui(msg);
      $("siJgWarns").hidden = true;
      $("siOpenEditor").disabled = true;
    }

    function describeResult() {
      if (!result) {
        if (errorMessage) $("siJgWarnHead").textContent = L.ui(errorMessage);
        return;
      }
      const doc = result.doc, n = doc.parts[0].melody.split("\n").length;
      const shift = O.signed(result.transpose || 0);
      renderWarnings(result.warnings);
      $("siJgSum").title = L.summary(doc, O.summaryText(doc)) + (lastOptions.pitchMode === "scale" ?
        lang.text(" · 반음 " + shift + " 옮김", " · " + L.shiftLabel(result.transpose)) : "");
      $("siJgSum").dataset.brief = n + " gak · " + doc.controls.beats + " cells";
      $("siJgSum").textContent = lang.text(n + "각 · 한 각 " + doc.controls.beats + "정간", n + " gak · " + doc.controls.beats + " cells each") +
        (result.transpose ? lang.text(" · 이조 ", " · Shift ") + shift : "");
    }
    lang.onChange(describeResult);
    function convertNow() {
      if (xml == null) return;
      let info, r;
      try {
        info = I.analyze(xml);
        r = O.resolve(choice, info);
        result = I.convert(xml, r.opts);
      } catch (err) {
        showError("정간보로 변환하지 못했습니다. " + (err && err.message ? err.message : ""));
        return;
      }
      syncControls(info, r);
      lastOptions = r.opts;
      describeResult();
      $("siOpenEditor").disabled = false;
      sentXml = xml;
      sentChoice = choice;
      post();
    }

    function post() {
      if (!ready || !result || !frame.contentWindow || drawing || postedDoc === result.doc) return;
      drawing = true;
      postedDoc = result.doc;
      frame.contentWindow.postMessage({ type: "jgb-embed-doc", doc: result.doc }, MSG_TARGET);
    }

    function flush(force) {
      clearTimeout(timer);
      timer = 0;
      if (!visible()) return;
      if (force || xml !== sentXml || choice !== sentChoice) convertNow();
    }

    // 악보가 바뀌었거나 고른 값(doc.jg)이 바뀌었을 때. 같은 객체면 다시 옮기지 않는다.
    function update(nextXml, nextChoice) {
      xml = nextXml;
      if (nextChoice && nextChoice !== choice) choice = nextChoice;
      if (!timer) timer = setTimeout(function () { flush(false); }, THROTTLE_MS);
    }

    // 칸을 바꾸면 문서에 적는다(되돌리기 됨) → 그 문서가 update로 다시 들어와 옮긴다.
    // 적을 곳이 없으면(검사·다른 페이지) 여기서 바로 옮긴다.
    function setChoice(patch) {
      const next = Object.assign({}, choice, patch);
      if (opts.onChoice) { opts.onChoice(next); return; }
      choice = next;
      flush(true);
    }

    function wire() {
      document.querySelectorAll("input[name=siJgMode]").forEach(function (r) {
        r.addEventListener("change", function () { setChoice({ mode: r.value }); });
      });
      $("siJgScale").addEventListener("change", function () { setChoice({ scale: this.value }); });
      $("siJgHwang").addEventListener("change", function () { setChoice({ hwang: this.value }); });
      $("siJgLyrics").addEventListener("change", function () { setChoice({ lyrics: this.checked }); });
      window.addEventListener("message", function (e) {
        if (!sameOrigin(e) || e.source !== frame.contentWindow) return;
        const d = e.data || {};
        if (d.type === "jgb-embed-ready") {
          ready = true; drawing = false; postedDoc = null;
          if (Array.isArray(d.instruments)) instruments = d.instruments.filter(function (n) { return typeof n === "string"; });
          if (result) flush(true); else post();   // 악기 칸이 이제 생긴다
        }
        else if (d.type === "jgb-embed-playing") { if (opts.onPlaying) opts.onPlaying(!!d.on); }
        else if (d.type === "jgb-embed-drawn") {
          drawing = false;
          if (d.error) $("siJgSum").textContent = L.ui("정간보를 그리지 못했습니다. " + d.error);
          post();   // 그리는 동안 새 문서가 생겼으면 이어서
        }
      });
      $("siOpenEditor").addEventListener("click", openEditor);
    }

    // 편집기로 — 지금 적은 그대로를 한 번 더 옮겨 넘긴다(미뤄 둔 옮기기가 남아 있을 수 있어서)
    function openEditor() {
      if (xml != null && (xml !== sentXml || choice !== sentChoice)) convertNow();
      if (!result) return;
      if (opts.beforeLeave) opts.beforeLeave();
      try { sessionStorage.setItem(DOC_HANDOFF_KEY, JSON.stringify(result.doc)); } catch (e) {
        showError("브라우저 저장 공간에 접근할 수 없어 편집기에서 악보를 열지 못했습니다.");
        return;
      }
      location.href = lang.url(EDITOR_URL);
    }

    // 듣기 — 끼워 넣은 편집기의 재생을 그대로 빌린다(시김새·빠르기가 편집기와 같다).
    // 켤 땐 지금 적은 그대로를 먼저 옮겨 보낸다. 준비가 안 됐으면 false.
    function play(on) {
      if (on && xml != null && (xml !== sentXml || choice !== sentChoice)) convertNow();
      if (!ready || !frame.contentWindow || (on && !result)) return false;
      if (on && postedDoc !== result.doc) {   // 그리는 중이라 못 보낸 최신 문서가 있으면 먼저 — 옛 것을 들려주지 않게
        drawing = true;
        postedDoc = result.doc;
        frame.contentWindow.postMessage({ type: "jgb-embed-doc", doc: result.doc }, MSG_TARGET);
      }
      frame.contentWindow.postMessage({ type: "jgb-embed-play", on: !!on }, MSG_TARGET);
      return true;
    }

    wire();
    return { update: update, flush: flush, play: play };
  }

  root.JGB_SI_JG = { create: create, DOC_HANDOFF_KEY: DOC_HANDOFF_KEY, EDITOR_URL: EDITOR_URL };
})(typeof window !== "undefined" ? window : globalThis);
