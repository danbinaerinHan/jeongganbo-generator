// 오선보 가져오기 페이지(staff-import.html)의 배선.
//
// 셈은 하나도 안 한다 — 읽고 옮기는 일은 js/mxl-import*.js(JGB_MXL_IMPORT · JGB_MXL_ZIP)가 하고,
// 여기서는 고른 값을 모아 넘기고 결과를 보여 준 뒤 편집기로 보낸다.
//
// 편집기로 보내는 길은 **편집기가 이미 읽는 링크 꼴**이다(app.js consumeShareHash):
//   editor.html#s=1.<문서 JSON을 deflate-raw로 압축한 base64url>
// 그래서 편집기 쪽에 새 입구를 만들지 않는다. 작업 중인 악보가 있으면 편집기가 묻고 보관한다.
//
// 다른 페이지(오선보 입력, staff-input.html)에서 넘겨받는 길:
//   sessionStorage.setItem("jgb_mxl_handoff", xml) → staff-import.html#handoff
// 이 페이지가 열리며 그 값을 읽고 **지운 뒤** 주소에서 #handoff를 뗀다(새로고침에 되풀이되지 않게).
(function () {
  "use strict";
  const lang = window.JGB_LANG, L = window.JGB_STAFF_LANG, t = lang.text;
  let currentError = "";

  // 문구·기본값·가장 잘 맞는 틀 고르기는 오선보 입력과 한 벌(js/mxl-options.js), 짜임 칸은 js/mxl-options-ui.js
  const M = window.JGB_MXL_IMPORT, Z = window.JGB_MXL_ZIP, O = window.JGB_MXL_OPTIONS, UI = window.JGB_MXL_OPTIONS_UI;
  const HANDOFF_KEY = "jgb_mxl_handoff";
  const PITCH = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const WARN_SHOW = 200;
  const $ = function (id) { return document.getElementById(id); };

  let state = { xml: null, info: null, name: "", result: null, frame: {} };
  let frameUi = null;   // 짜임 칸(한 각·못갖춘마디·대강·장단) — 고른 값은 state.frame

  function track(name) { try { if (window.jgbTrack) window.jgbTrack(name); } catch (e) { /* 통계는 없어도 된다 */ } }

  function pitchName(m) { return m == null ? "—" : PITCH[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }

  function showError(msg) {
    const e = $("siError");
    currentError = msg || "";
    e.textContent = L.ui(currentError);
    e.hidden = !msg;
  }

  // ---------- 1 파일 ----------
  async function readFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return Z.isZip(bytes) ? Z.readMxl(bytes) : Z.decodeXml(bytes);
  }

  async function takeFile(file) {
    if (!file) return;
    showError("");
    try {
      const xml = await readFile(file);
      start(xml, file.name);
    } catch (err) {
      showError("파일을 읽지 못했습니다. " + (err && err.message ? err.message : ""));
    }
  }

  function wireFile() {
    const drop = $("siDrop");
    $("siInput").addEventListener("change", function (e) { takeFile(e.target.files[0]); });
    ["dragenter", "dragover"].forEach(function (t) {
      drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (t) {
      drop.addEventListener(t, function () { drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (e) {
      e.preventDefault();
      takeFile(e.dataTransfer && e.dataTransfer.files[0]);
    });
  }

  // ---------- 2 악보 ----------
  function renderFacts(info, name) {
    const dl = $("siFacts");
    dl.textContent = "";
    const sigs = info.timeSigs.map(function (t) { return t.beats + "/" + t.type + (t.measure > 1 ? lang.text("(" + t.measure + "마디부터)", " (from measure " + t.measure + ")") : ""); });
    const rows = lang.en ? [
      ["File", name], ["Title", info.title || "(untitled)"],
      ["Parts", info.parts.length + " · " + info.parts.map(p => p.name || p.id).join(", ")],
      ["Measures", info.measures], ["Time signature", sigs.join(" · ") || "—"],
      ["Range", pitchName(info.lowestMidi) + " – " + pitchName(info.highestMidi) + " · " + info.noteCount + " notes"]
    ] : [
      ["파일", name],
      ["제목", info.title || "(없음)"],
      ["파트", info.parts.length + "개 — " + info.parts.map(function (p) { return p.name || p.id; }).join(", ")],
      ["마디", info.measures + "마디"],
      ["박자표", sigs.join(" · ") || "—"],
      ["음역", pitchName(info.lowestMidi) + " ~ " + pitchName(info.highestMidi) + " · 음표 " + info.noteCount + "개"]
    ];
    rows.forEach(function (r) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); });
    $("siInfo").hidden = false;
  }

  // ---------- 3 옮기는 방식 ----------
  function renderScales(info) {
    const tb = $("siScales");
    tb.textContent = "";
    const best = O.bestScale(info.scaleFits);
    info.scaleFits.forEach(function (s, i) {
      const tr = el("tr");
      const radio = el("input", { type: "radio", name: "siScale", value: String(i) });
      if (i === best) radio.checked = true;
      const name = el("td", null, L.ui(s.name));
      radio.setAttribute("aria-label", L.ui(s.name));
      if (i === best) name.appendChild(el("span", { class: "si-best" }, L.ui(O.LABELS.best)));
      const td0 = el("td"); td0.appendChild(radio);
      [td0, name, el("td", { class: "si-yul" }, s.scale.join(" ")),
       el("td", { class: "num" }, Math.round(s.fitRatio * 1000) / 10 + "%"),
       el("td", { class: "num" }, t("반음 ", "") + O.signed(s.transpose))].forEach(function (td) { tr.appendChild(td); });
      tr.addEventListener("click", function () { radio.checked = true; recompute(); });
      tb.appendChild(tr);
    });
  }

  function renderParts(info) {
    const box = $("siParts");
    box.textContent = "";
    info.parts.forEach(function (p) {
      const lab = el("label", { class: "si-check" });
      const cb = el("input", { type: "checkbox", value: p.id });
      cb.checked = !p.percussion;
      cb.disabled = p.percussion;
      cb.addEventListener("change", recompute);
      lab.appendChild(cb);
      let note = "";
      if (p.percussion) note = t(" — 고정 음높이가 없는 타악기 파트는 변환 대상에서 제외됩니다", " · Unpitched percussion is excluded.");
      else if (p.staffCount > 1) note = t(" — 보표 " + p.staffCount + "개 중 최상단 보표의 주성부만 변환합니다", " · Only the main voice on the top staff is converted (" + p.staffCount + " staves).");
      lab.appendChild(document.createTextNode((p.name || p.id) + note));
      box.appendChild(lab);
    });
  }

  function syncMode() {
    const mode = modeValue();
    $("siScaleBox").hidden = mode !== "scale";
    $("siHwangBox").hidden = mode === "scale";
    $("siModeHint").textContent = L.ui(O.MODE_HINT[mode]);
  }

  function modeValue() {
    const r = document.querySelector("input[name=siMode]:checked");
    return r ? r.value : "scale";
  }

  function currentOpts() {
    const si = document.querySelector("input[name=siScale]:checked");
    const fit = si ? state.info.scaleFits[Number(si.value)] : state.info.scaleFits[0];
    const ids = Array.prototype.map.call(document.querySelectorAll("#siParts input:checked"), function (c) { return c.value; });
    const opts = O.resolve(state.frame, state.info).opts;
    return Object.assign(opts, {
      pitchMode: modeValue(), scale: fit.scale, hwangMidi: Number($("siHwang").value),
      partIds: ids, lyricsToGyeotjul: $("siLyrics").checked
    });
  }

  // ---------- 4 확인 ----------
  function renderResult(res, opts) {
    const d = res.doc;
    const gaks = d.parts[0].melody.split("\n");
    const sum = lang.en ? d.parts.length + (d.parts.length === 1 ? " part · " : " parts · ") +
      L.summary(d, "") + (opts.pitchMode === "scale" ? " · " + L.shiftLabel(res.transpose) : " · Hwangjong = " + pitchName(opts.hwangMidi)) :
      d.parts.length + "개 파트 · " + O.summaryText(d) +
      (opts.pitchMode === "scale" ? " · 반음 " + O.signed(res.transpose) + " 옮김" : " · 황종 = " + pitchName(opts.hwangMidi));
    $("siSummary").textContent = sum;
    const n = Math.min(4, gaks.length);
    const head = (d.parts.length > 1 ? (d.parts[0].name || t("파트 1", "Part 1")) + " — " : "") +
      t("처음 " + n + "각", n === 1 ? "Gak 1" : "First " + n + " gak") + "\n";
    const lyrics = d.parts[0].lyrics.split("\n");
    $("siPreview").textContent = head + gaks.slice(0, 4).map(function (g, i) {
      const row = lyrics[i] || "";
      return (i + 1) + "  " + g + (row.replace(/[|\s]/g, "") ? "\n   " + row : "");
    }).join("\n");
    renderWarnings(res.warnings);
    $("siResult").hidden = false;
  }

  function renderWarnings(list) {
    const tbl = $("siWarns"), tb = tbl.querySelector("tbody");
    tb.textContent = "";
    $("siWarnings").hidden = !list.length;
    $("siWarnHead").textContent = L.warnings(list, WARN_SHOW, "변경 · 생략 " + list.length + "건" +
      (list.length > WARN_SHOW ? " (처음 " + WARN_SHOW + "건 표시)" : ""));
    list.slice(0, WARN_SHOW).forEach(function (w) {
      const tr = el("tr");
      [el("td", { class: "num" }, String(w.measure)), el("td", null, w.part || t("전체", "All")), el("td", null, L.ui(w.msg))]
        .forEach(function (td) { tr.appendChild(td); });
      tb.appendChild(tr);
    });
    tbl.hidden = !list.length;
  }

  function recompute() {
    if (!state.xml) return;
    showError("");
    syncMode();
    const opts = currentOpts();
    if (!opts.partIds.length) {
      state.result = null;
      $("siOpen").disabled = $("siSave").disabled = true;
      $("siResult").hidden = true;
      $("siOpts").open = true;
      showError("변환할 파트를 하나 이상 선택하세요.");
      return;
    }
    try {
      state.result = M.convert(state.xml, opts);
      $("siOpen").disabled = $("siSave").disabled = false;
      frameUi.sync({ info: state.info, daegang: state.result.doc.controls.daegang, time: state.info.timeSigs[0], unit: opts.beatUnit, choice: state.frame,
                     beats: Number(state.result.doc.controls.beats), hasPickup: state.info.pickup, instruments: [] });
      renderResult(state.result, opts);
    } catch (err) {
      state.result = null;
      $("siResult").hidden = true;
      $("siOpts").open = true;
      showError("정간보로 변환하지 못했습니다. " + (err && err.message ? err.message : ""));
    }
  }

  function describeFile() {
    const name = state.handoff ? t("입력한 오선보", "Staff entry") : state.name;
    $("siDrop").querySelector(".si-drop-main").textContent = name
      ? name + t("  ·  파일 변경", "  ·  Choose another file")
      : t("파일 선택 또는 끌어 놓기", "Choose a file or drop it here");
    if (state.info) renderFacts(state.info, name);
  }
  function start(xml, name, choice, handoff) {
    let info;
    try { info = M.analyze(xml); } catch (err) {
      showError("MusicXML 악보 파일을 읽지 못했습니다. " + (err && err.message ? err.message : ""));
      return;
    }
    state = { xml: xml, info: info, name: name, handoff, result: null, frame: choice || {} };
    $("siDrop").classList.add("loaded");
    describeFile();
    renderScales(info);
    renderParts(info);
    const resolved = O.resolve(state.frame, info);
    $("siHwang").value = String(resolved.opts.hwangMidi);
    $("siLyrics").checked = resolved.opts.lyricsToGyeotjul;
    document.querySelectorAll("input[name=siMode]").forEach(r => { r.checked = r.value === resolved.opts.pitchMode; });
    document.querySelectorAll("input[name=siScale]").forEach(r => { r.checked = Number(r.value) === resolved.scaleIndex; });
    $("siFrQuick").hidden = false;
    $("siOpts").hidden = false;
    recompute();
    track("staff_import_read");
  }

  // ---------- 편집기로 · 파일로 ----------
  function b64url(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function shareHash(doc) {
    const json = new TextEncoder().encode(JSON.stringify(doc));
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const comp = new Uint8Array(await new Response(stream).arrayBuffer());
    return "#s=1." + b64url(comp);
  }

  async function openInEditor() {
    if (!state.result) return;
    if (typeof CompressionStream === "undefined") {
      showError("이 브라우저에서는 편집기로 직접 전송할 수 없습니다. 정간보 파일(.jgb.json)로 저장한 후 편집기에서 불러오세요.");
      return;
    }
    track("staff_import_open");
    location.href = lang.url("editor.html" + await shareHash(state.result.doc));
  }

  function saveFile() {
    if (!state.result) return;
    const doc = state.result.doc;
    const blob = new Blob([JSON.stringify(doc)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = ((doc.controls.title || "").trim() || "오선보 가져오기") + ".jgb.json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    track("staff_import_save");
  }

  function takeHandoff() {
    if (location.hash !== "#handoff") return;
    history.replaceState(null, "", location.pathname + location.search);
    let xml = null;
    try {
      xml = sessionStorage.getItem(HANDOFF_KEY);
      sessionStorage.removeItem(HANDOFF_KEY);
    } catch (e) { xml = null; }
    let choice;
    if (xml && xml.startsWith("{")) {
      try {
        const data = JSON.parse(xml);
        xml = data.xml;
        choice = data.choice;
      } catch (err) { xml = null; }
    }
    if (xml) start(xml, "입력한 오선보", choice, true);
    else showError("전달된 오선보가 없습니다. 변환할 파일을 선택하세요.");
  }

  function fillOptions() {
    O.HWANG.forEach(function (h) { $("siHwang").appendChild(new Option(h.label, h.value)); });
    $("siHwangHint").textContent = O.HWANG_HINT;
  }

  function init() {
    wireFile();
    fillOptions();
    frameUi = UI.build($("siFrameOpts"), "siFr", function (patch) {
      state.frame = Object.assign({}, state.frame, patch);
      recompute();
    }, "si");
    document.querySelectorAll("input[name=siMode]").forEach(function (r) { r.addEventListener("change", recompute); });
    ["siHwang", "siLyrics"].forEach(function (id) { $(id).addEventListener("change", recompute); });
    $("siOpen").addEventListener("click", function () {
      openInEditor().catch(function (err) { showError("편집기에서 악보를 열지 못했습니다. " + (err && err.message ? err.message : "")); });
    });
    $("siSave").addEventListener("click", saveFile);
    L.bindGeneratedLabels();
    lang.onChange(() => {
      describeFile();
      $("siHwangHint").textContent = L.ui(O.HWANG_HINT);
      O.HWANG.forEach((option, i) => { $("siHwang").options[i].textContent = L.ui(option.label); });
      showError(currentError);
      if (!state.info) return;
      const scale = document.querySelector("input[name=siScale]:checked")?.value;
      const selected = new Set([...$("siParts").querySelectorAll("input:checked")].map(cb => cb.value));
      renderParts(state.info);
      $("siParts").querySelectorAll("input").forEach(cb => { cb.checked = selected.has(cb.value); });
      renderScales(state.info);
      document.querySelectorAll("input[name=siScale]").forEach(r => { r.checked = r.value === scale; });
      syncMode();
      if (state.result) renderResult(state.result, currentOpts());
    });
    takeHandoff();
  }

  init();
})();
