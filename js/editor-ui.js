// English interface for the editor. Never translate a document, a form value or the SVG score.
(() => {
  "use strict";
  const language = window.JGB_LANG;
  const words = new Map();
  const normalize = s => s.trim().replace(/\s+/g, " ");
  function add(pairs) {
    for (const [ko, en] of Object.entries(pairs)) words.set(normalize(ko), en);
  }
  const rules = [];
  function label(ko) {
    const key = normalize(ko);
    if (words.has(key)) return words.get(key);
    for (const [pattern, replacement] of rules) {
      if (pattern.test(key)) return key.replace(pattern, replacement);
    }
    return ko;
  }
  const text = s => language.en ? label(s) : s;
  window.JGB_EDITOR_EN = {add, label, text, rules};
  if (new URLSearchParams(location.search).get("embed") === "1") return;

  // Keep a reference to the original node, not a copy of its parent. Buttons, event
  // handlers, selections and references held by the editor survive a language change.
  const originals = new WeakMap();
  const attributes = ["title","placeholder","data-tip","aria-label","aria-description","alt","label"];
  const ignore = "script,style,svg,textarea,template,#sheet,#embedFocus,#staffSheet,#staffPages,#staffBody," +
    "#textPanelName,#tempoPreview,#snapList .snap-name,#viewLbl,#viewPop,#cbText," +
    "[data-language-switch],[data-notation],.cell-edit-input,.tour-typing,.tour-demo .td-input";
  function localize(node, attr = "") {
    const current = attr ? node.getAttribute(attr) : node.data;
    if (current == null) return;
    const seen = originals.get(node);
    let pair = seen && seen[attr];
    if (!pair || (pair[0] !== current && pair[1] !== current)) {
      if (!/[가-힣]/.test(current)) return;
      const el = node.parentElement;
      const key = current.trim();
      let en;
      if (!attr && key === "방향" && el.matches("option")) en = "Banghyang";
      else if (!attr && key === "율명" && el.closest("#winToggleYul")) en = "Notes";
      else if (!attr && key === "시김새" && el.closest("#winToggleYul")) en = "Marks";
      else if (!attr && key === "재생 설정" && el.closest("#playSettingsToggle")) en = "Audio";
      else if (!attr && key === "오선보로 시작" && el.closest("#ndStaff")) en = "Staff input";
      else if (!attr && key === "색상" && el.matches(".cs-lab")) en = "Color";
      else if (!attr && key === "악기" && el.matches(".orn-only-tool")) en = "Instrument";
      else if (!attr && key === "1각" && el.closest("#titleGakWidth")) en = "1 gak";
      else if (!attr && key === "기본" && el.matches("[data-step]")) en = "Auto";
      else if (!attr && key === "축소" && el.closest("#readout")) en = "to fit";
      else if (!attr && key === "입력" && el.closest("#melodyRibbon")) en = "Input";
      else en = label(current);
      if (en === current) return;
      const record = seen || Object.create(null);
      pair = record[attr] = [current, current.replace(/\S[\s\S]*\S|\S/, () => en)];
      originals.set(node, record);
    }
    const value = pair[language.en ? 1 : 0];
    if (value === current) return;
    if (attr) node.setAttribute(attr, value);
    else node.data = value;
  }
  function visit(node) {
    if (node.nodeType === 3) {
      if (node.parentElement?.matches("option:not([value])")) return;
      localize(node);
    } else if (node.nodeType === 1 && !node.matches(ignore)) {
      for (const key of attributes) if (node.hasAttribute(key)) localize(node, key);
      for (let child = node.firstChild; child; child = child.nextSibling) visit(child);
    }
  }
  // Only the controls below rebuild labels after initialization. Never observe the score,
  // text overlays, the imported document or the editable content of a shared post.
  const dynamic = [
    "#topBar", "#playPop", "#sideBar", "#sidebar", "#paletteDockBody", "#paletteTabs",
    "#melodyRibbon", "#editorDock", "#staffPane", "#newDocModal", "#adoptModal",
    "#ornPanel","#textPanel","#partsList","#textItemList","#gakNameList","#tourChips",
    "#tourCard","#tourFinale","#welcomeModal","#helpModal","#playSeek","#paletteToggle",
    "#screenPop", "#importPop", "#exportPop", "#outPop", "#appRail", "#leftDock", "#notePalette"
  ];
  let started = false;
  function start() {
    if (started) return;
    started = true;
    const watcher = new MutationObserver(records => {
      for (const record of records) {
        const el = record.target;
        if (el.closest(ignore)) continue;
        if (record.type === "attributes") localize(el, record.attributeName);
        else for (const node of record.addedNodes) if (node.isConnected) visit(node);
      }
    });
    function watch(el) {
      watcher.observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:attributes});
    }
    for (const el of document.querySelectorAll(dynamic.join(","))) watch(el);
    window.JGB_EDITOR_EN.watch = el => { visit(el); watch(el); };
    language.onChange(() => {
      visit(document.querySelector("title"));
      visit(document.body);
      // Segmented controls measure their labels, including the active underline.
      window.dispatchEvent(new Event("resize"));
    });
  }
  window.JGB_EDITOR_EN.start = start;
  document.addEventListener("DOMContentLoaded",start,{once:true});
})();
