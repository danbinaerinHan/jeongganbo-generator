// 오선보 입력(staff-input.html) — 화면 배선. 셈은 전부 앞의 모듈들이 한다:
//   모형 staff-input-model · 마디 나눔 staff-input-layout · 글로 적기 staff-input-musicxml ·
//   명령 staff-input-commands(+커서 입력 staff-input-cursor) · 자판 staff-input-keys ·
//   저장 staff-input-store · 그림 staff-input-render · MIDI staff-input-midi · 정간보 칸 staff-input-jg ·
//   듣기 staff-input-play
// 여기서는 상태 하나(st)를 들고, 명령이 돌려준 새 상태로 갈아 끼운 뒤 화면을 맞추기만 한다.
(function () {
  "use strict";
  const lang = window.JGB_LANG, L = window.JGB_STAFF_LANG;
  const M = window.JGB_SI_MODEL, LY = window.JGB_SI_LAYOUT, X = window.JGB_SI_MUSICXML;
  const C = window.JGB_SI_COMMANDS, CU = window.JGB_SI_CURSOR, K = window.JGB_SI_KEYS;
  const S = window.JGB_SI_STORE, R = window.JGB_SI_RENDER, MIDI = window.JGB_SI_MIDI, HOT = window.JGB_SI_HOT;
  const JG = window.JGB_SI_JG, PLAY = window.JGB_SI_PLAY, MS = window.JGB_SI_MEASURES, BARS = window.JGB_SI_BARS;
  const $ = function (id) { return document.getElementById(id); };
  const SAVE_MS = 400;
  const TIMES = [[2, 4], [3, 4], [4, 4], [5, 4], [2, 2], [3, 8], [6, 8], [9, 8], [12, 8]];
  const ALTER_SIGN = { "-1": "♭", "0": "", "1": "♯" };
  const SOLFA = { C: "도", D: "레", E: "미", F: "파", G: "솔", A: "라", B: "시" };
  const HINT_GAP = 16;   // 빈 악보 안내와 첫 보표 사이(px)
  const dock = window.parent !== window && new URLSearchParams(location.search).get("dock") === "1";
  let st = C.createState(dock ? undefined : S.load() || undefined, { mode: "name" });
  // pickedId — 바로 입력에서 오선보의 음표를 눌러 고른 것(그 음표가 '고른 음표'로 남아 있는 동안만 산다).
  // 그동안은 길이·점·쉼표·A~G·건반이 새 음을 넣지 않고 그 음표를 고친다(keys lookupPicked).
  // pickReturn — 고르기 전에 넣던 자리. Esc·Enter로 고르기를 끝내면 그리로 돌아가 이어 친다
  // (고친 음표 뒤에 커서가 남으면 꽉 찬 마디라 다음 음이 '자리가 부족합니다'에 걸렸다).
  let lyrics, flash, pickedId = null, pickReturn = null;
  let view = null, hot = null, jg = null, bars = null, player = null, saveTimer = 0, shown = { doc: null, xml: "", pieces: {} };

  // ----- 상태 갈아 끼우기 -----
  function dispatch(next) {
    if (!next || next === st) return;
    const docChanged = next.doc !== st.doc;
    const modeChanged = next.mode !== st.mode;
    st = next;
    // 고른 음표가 바뀌었거나 사라졌으면 고르기도 끝난다. pickReturn은 여기서 안 지운다 — ← →·다른 음표
    // 누르기는 이 길을 지난 뒤 바로 다시 고르므로 처음 넣던 자리를 들고 가야 한다(새로 고를 때 덮어쓴다).
    if (pickedId && !picked()) pickedId = null;
    if (docChanged && player && player.playing()) player.stop();
    if (docChanged && $("siPlayJg").classList.contains("on")) jg.play(false);
    if (modeChanged) syncMode();
    refresh(docChanged);
    if (docChanged && !dock) scheduleSave();
  }

  function events() { return st.doc.parts[st.part].events; }
  function picked() { return st.mode === "name" && pickedId != null && !st.gap && C.selected(st)?.id === pickedId; }
  function pick(on) {
    pickedId = on && st.mode === "name" ? C.selected(st)?.id ?? null : null;
    if (pickedId == null) pickReturn = null;
  }
  // 고르기 직전의 넣던 자리를 적어 둔다 — 이미 고른 채로 다른 음표를 누르면 처음 자리를 그대로 둔다
  function rememberCaret() {
    if (picked() || st.mode !== "name") return;
    const evs = events();
    pickReturn = st.cursor >= evs.length ? { end: true, mi: st.gap ? MS.cursorMeasure(st) : -1 }
      : { end: false, id: st.cursor > 0 ? evs[st.cursor - 1].id : null };
  }
  // 고르기 끝(Esc·Enter) — 넣던 자리로 돌아간다. 그 자리의 음표가 사라졌으면 커서는 그대로 둔다.
  function unpick() {
    const back = pickReturn;
    pick(false);
    let next = null;
    if (back && st.mode === "name") {
      const evs = events();
      if (back.end) next = C.setCursor(st, evs.length);
      else if (back.id == null) next = C.setCursor(st, 0);
      else {
        const i = evs.findIndex(ev => ev.id === back.id);
        if (i >= 0) next = C.setCursor(st, i + 1);
      }
      if (next && back.mi >= 0) next = MS.gotoMeasure(next, back.mi);
    }
    if (next) dispatch(next);
    else refresh(false);
  }
  function focusStaff() { $("siStaff").focus({ preventScroll: true }); }
  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    const ok = S.save(st.doc);
    $("siSaved").textContent = ok ? "저장됨" : "저장 실패";
    if (!ok) showMsg("자동 저장 실패 · 파일에서 MusicXML로 저장하세요.");
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    $("siSaved").textContent = "저장 중";
    saveTimer = setTimeout(saveNow, SAVE_MS);
  }

  function refresh(docChanged) {
    if (docChanged || shown.doc !== st.doc) {
      const measures = LY.layoutPart(st.doc, st.part);
      shown = { doc: st.doc, xml: X.build(st.doc), measures, pieces: LY.pieceIds(measures) };
      view.update(shown.xml);
      if (dock) sendScore();
      else jg.update(shown.xml, st.doc.jg);
      syncMeta();
    } else if (dock) send({ type: "staff-entry-cursor", ...entryPosition() });
    view.mark(markOf());
    $("siStaff").classList.toggle("si-picked", picked());
    placeEmptyHint();
    syncTools();
    showMsg(st.msg);
  }

  // 빈 악보의 첫 안내 — 첫 보표 바로 아래. 음을 하나라도 넣으면 사라진다.
  // 다음 줄 오선을 덮지 않게 들어가는 만큼만 보인다: 글쇠 줄 → 고치기 줄 차례로 빼고(좁은 화면은
  // 대개 손가락이라 글쇠 줄이 덜 쓸모 있다), 첫 줄도 안 들어가면 숨긴다.
  function placeEmptyHint() {
    const hint = $("siEmptyHint"), host = $("siStaff");
    const staves = hasNotes() || lyrics.active() ? [] : Array.from(host.querySelectorAll(".si-svg g.staff"));
    hint.hidden = !staves.length;
    if (!staves.length) return;
    const r = staves[0].getBoundingClientRect(), b = host.getBoundingClientRect();
    hint.style.left = Math.round(r.left - b.left + host.scrollLeft) + "px";
    hint.style.top = Math.round(r.bottom - b.top + host.scrollTop + HINT_GAP) + "px";
    const below = staves.map(s => s.getBoundingClientRect().top).filter(t => t > r.bottom + 4);
    const bottom = dock ? Math.min(b.bottom, ...below) : Math.min(...below);
    const room = bottom - (r.bottom + HINT_GAP) - 6;
    const lines = Array.from(hint.children);
    lines.forEach(p => { p.hidden = false; });
    [1, 2].forEach(i => { if (lines[i] && hint.offsetHeight > room) lines[i].hidden = true; });
    if (hint.offsetHeight > room) hint.hidden = true;
  }

  function markOf() {
    const idx = C.selIndex(st);
    const sel = st.gap ? [] : shown.pieces[idx] || [];
    // 고른 음표는 상자로 감싸고 커서 막대는 숨긴다 — 지금은 넣는 자리가 아니라 고치는 음표라서
    if (picked() && sel.length) return { sel, caret: null, ghost: null, box: true };
    let caret = null, ghost = null;
    if (st.cursor === events().length) {
      const mi = MS.cursorMeasure(st);
      const rest = (shown.measures[mi] || []).find(it => it.virtual);
      if (rest) caret = { id: rest.id, side: "before" };
    }
    if (st.mode === "name" && events()[st.cursor]?.filler) caret = { id: events()[st.cursor].id, side: "before" };
    if (!caret && sel.length) caret = C.onNote(st) ? { id: sel[0], side: "on" } : { id: sel[sel.length - 1], side: "after" };
    if (!caret && shown.pieces[0]) caret = { id: shown.pieces[0][0], side: "before" };
    if (st.mode === "cursor" && (!C.onNote(st) || events()[st.cursor].rest)) {
      const home = M.CLEF_HOME[st.doc.parts[st.part].clef];
      ghost = M.diatonic(st.pitch.step, st.pitch.octave) - M.diatonic(home.step, home.octave);
    }
    return { sel, caret, ghost };
  }

  function syncMeta() {
    const d = st.doc;
    if (document.activeElement !== $("siTitle")) $("siTitle").value = d.title;
    if (document.activeElement !== $("siTempo")) $("siTempo").value = d.tempo;
    $("siTime").value = d.time.beats + "/" + d.time.beatType;
    $("siKey").value = String(d.key);
    $("siClef").value = d.parts[st.part].clef;
    describeMeta();
    bars.sync(st);
  }

  function describeMeta() {
    const d = st.doc, time = d.time.beats + "/" + d.time.beatType;
    const key = L.ui(M.keyOptions().find(k => k.value === d.key).name);
    const briefKey = key.replace(" major · ", "/").replace(" minor", "m");
    $("siMeta").textContent = [time, key, d.tempo || "♩ = 60"].join("   ·   ");
    $("siMeta").dataset.brief = time + " · " + briefKey;
  }
  function syncMode() {
    $("siMode").value = st.mode;
    document.body.classList.toggle("si-mode-cursor", st.mode === "cursor");
    document.querySelectorAll(".si-key[data-code]").forEach(b => {
      b.title = b.getAttribute("aria-label") + " · " + L.ui(K.tip(b.dataset.code, st.mode));
    });
  }

  function syncTools() {
    const ev = C.selected(st);
    function toggle(b, on) {
      b.classList.toggle("on", !!on);
      b.setAttribute("aria-pressed", String(!!on));
    }
    // 고른 음표가 있으면 도구 줄이 그 음표의 길이·점을, 없으면 다음에 넣을 길이·점을 보인다
    const editing = C.onNote(st) || picked();
    document.querySelectorAll("#siDurs .si-key").forEach(b => {
      toggle(b, b.dataset.dur === (editing ? ev.dur : st.entry.dur));
    });
    toggle($("siDot"), st.mode === "name" && !editing ? st.entry.dots : ev && ev.dots);
    toggle($("siTuplet"), st.entry.tuplet);
    toggle($("siTie"), ev && ev.tie);
    $("siUndo").disabled = !st.past.length;
    $("siRedo").disabled = !st.future.length;
    const target = st.mode === "cursor" && !C.onNote(st) ? st.pitch : ev;
    const label = !target || target.rest || st.gap ? "" : pitchLabel(target);
    const duration = st.mode === "cursor" && !C.onNote(st) ? st.entry : ev;
    const length = !duration || st.gap ? "" : (duration.dots ? lang.text("점", "Dotted ") : "") +
      L.ui(K.DUR_LABEL[duration.dur].replace("음표", duration.rest ? "쉼표" : "음표"));
    const mi = st.mode === "name" && st.cursor > 0 && !st.gap ? MS.cursorMeasure(C.setCursor(st, st.cursor - 1)) : MS.cursorMeasure(st);
    $("siInfo").textContent = [picked() ? L.ui("선택한 음표") : "", lang.text((mi + 1) + "마디", "Measure " + (mi + 1)), [label, length].filter(Boolean).join(" ")]
      .filter(Boolean).join("  ·  ");
    $("siModeHint").textContent = L.ui(lyrics.active() ? "Space 다음 음 · Esc 취소" : K.hint(st.mode, picked()));
  }
  function pitchName(p) {
    const a = p.alter == null ? M.keyAlter(p.step, st.doc.key) : p.alter;
    return p.step + ALTER_SIGN[String(a)] + p.octave;
  }
  // 계이름을 앞에 붙인다(건반 글자와 같은 말) — '라 A4', '파♯ F♯4'
  function pitchLabel(p) {
    const a = p.alter == null ? M.keyAlter(p.step, st.doc.key) : p.alter;
    if (lang.en) return pitchName(p);
    return SOLFA[p.step] + ALTER_SIGN[String(a)] + " " + pitchName(p);
  }

  let messageTimer = 0;
  function showMsg(text) {
    clearTimeout(messageTimer);
    $("siMsg").textContent = text || "";
    if (text) messageTimer = setTimeout(() => { $("siMsg").textContent = ""; }, 4000);
  }
  function buildSelects() {
    TIMES.filter(t => !dock || (t[1] === 4 && [3, 4].includes(t[0]))).forEach(t => $("siTime").appendChild(new Option(t[0] + "/" + t[1], t[0] + "/" + t[1])));
    M.keyOptions().forEach(o => $("siKey").appendChild(new Option(o.label, String(o.value))));
  }

  // ----- 키보드 · 도구 -----
  function isTyping(t) {
    return t && (t.matches("input,textarea,select") || t.isContentEditable);
  }
  function audition(ev) {
    if (!ev || ev.rest) return;
    const pitch = ev.alter == null ? Object.assign({}, ev, { alter: M.keyAlter(ev.step, st.doc.key) }) : ev;
    flash(PLAY.midiOf(pitch));
    if ($("siSound").getAttribute("aria-pressed") === "true" && !player.playing() && !$("siPlayJg").classList.contains("on")) PLAY.preview(pitch);
  }
  function runKey(k) {
    const wasPicked = picked();
    const command = K.lookup(k, st.mode, wasPicked);
    if (!command) return false;
    lyrics.stop();
    if (command[0] === "insertMeasure") { editMeasure("insertMeasure"); return true; }
    const r = K.run(st, k, wasPicked);
    if (r.ui === "lyric") lyrics.start(C.selIndex(st));
    else if (r.ui === "unpick") unpick();
    else if (wasPicked && /^m(Left|Right)$/.test(command[0])) {
      // ← → — 고른 상태를 이어 옆 음표를 고른다(맨 앞을 지나면 고르기가 끝나고 커서만 남는다)
      dispatch(r.state);
      pick(st.cursor > 0 && !st.gap);
      refresh(false);
    } else {
      const old = st;
      dispatch(r.state);
      if (st.doc !== old.doc && /^(Key[A-G]|ArrowUp|ArrowDown|Enter|NumpadEnter|Equal|Minus|KeyN|KeyI|NumpadAdd|NumpadSubtract|(?:Digit|Numpad)[1-6])$/.test(k.code)) {
        const inserted = st.doc.nextId !== old.doc.nextId && events()[st.cursor - 1]?.id === "n" + old.doc.nextId;
        const i = inserted ? st.cursor - 1 : C.selIndex(st);
        audition(events()[i]);
      }
    }
    return true;
  }
  function onKeyDown(e) {
    if (e.isComposing || isTyping(e.target) || document.querySelector("dialog[open]")) return;
    if (hot.handleKey(e)) { e.preventDefault(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.target.closest("button,a,summary") && ["Space", "Enter"].includes(e.code)) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) ($("siPlayJg").classList.contains("on") ? $("siPlayJg") : $("siPlayStaff")).click();
        return;
      }
      if (e.code === "KeyP") { e.preventDefault(); $("siKeysBtn").click(); return; }
      if (e.code === "KeyQ") { e.preventDefault(); setMode(st.mode === "cursor" ? "name" : "cursor"); return; }
      if (e.key === "?") { e.preventDefault(); $("siHelp").showModal(); return; }
      if (e.code === "Escape") {
        lyrics.stop(true);
        if (picked()) unpick();
        focusStaff();
        return;
      }
    }
    if (runKey(e)) e.preventDefault();
  }
  function setMode(mode) {
    lyrics.stop();
    dispatch(CU.setMode(st, mode));
    focusStaff();
  }
  // 건반·MIDI — 고른 음표가 있으면 그 음표의 높이를 바꾸고, 없으면 새 음을 넣는다
  function placePitch(p) {
    lyrics.stop();
    const old = st.doc;
    dispatch(st.mode === "cursor" ? CU.cSetPitch(st, p) : picked() ? C.setSelPitch(st, p) : C.enterPitch(st, p));
    if (st.doc !== old || st.mode === "cursor") audition(p);
    focusStaff();
  }
  // 바로 입력에서는 선택한 음 뒤에 커서가 놓인다. 마디 명령은 선택한 음이 속한 마디에 적용한다.
  function editMeasure(action) {
    const at = st.mode === "name" && !st.gap && st.cursor > 0 ? C.setCursor(st, st.cursor - 1) : st;
    const next = MS[action](at);
    if (next.doc === st.doc) { showMsg(next.msg); return; }
    dispatch(C.commit(st, next.doc, next.cursor, next.msg));
  }
  function wireButtons() {
    document.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.dialog) {
        lyrics.stop();
        $(b.dataset.dialog).showModal();
      } else if (b.hasAttribute("data-close")) b.closest("dialog").close();
      else if (b.dataset.code || b.dataset.act) {
        if (b.closest("dialog")) b.closest("dialog").close();
        if (b.dataset.act) editMeasure(b.dataset.act);
        else runKey({ code: b.dataset.code, metaKey: b.dataset.meta === "1", shiftKey: b.dataset.shift === "1" || e.shiftKey });
        focusStaff();
      }
    });
    document.querySelectorAll("dialog").forEach(d => {
      d.addEventListener("click", e => {
        const r = d.getBoundingClientRect();
        if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
      });
      d.addEventListener("close", () => { if (!lyrics.active() && !document.querySelector("dialog[open]")) focusStaff(); });
    });
    $("siMode").onchange = e => setMode(e.target.value);
    try {
      if (localStorage.getItem("jgb_si_sound") === "off") $("siSound").setAttribute("aria-pressed", "false");
    } catch (_) { /* 저장소를 못 읽어도 입력은 가능하다. */ }
    $("siSound").onclick = function () {
      const on = this.getAttribute("aria-pressed") !== "true";
      this.setAttribute("aria-pressed", String(on));
      try { localStorage.setItem("jgb_si_sound", on ? "on" : "off"); } catch (_) {}
      focusStaff();
    };
    let zoom = 100;
    function resize(delta) {
      zoom = delta ? Math.min(160, Math.max(70, zoom + delta)) : 100;
      $("siZoom").textContent = zoom + "%";
      $("siSmaller").disabled = zoom === 70;
      $("siBigger").disabled = zoom === 160;
      view.zoom(zoom);
      if (lyrics.active()) $("siLyric").focus({ preventScroll: true }); else focusStaff();
    }
    $("siZoom").onclick = () => resize(0);
    $("siSmaller").onclick = () => resize(-10);
    $("siBigger").onclick = () => resize(10);
    flash = window.JGB_SI_TOOLS.piano($, midi => placePitch(M.spellMidi(midi, st.doc.key)));
  }

  // ----- 오선 클릭과 드래그 -----
  function hitAt(e) {
    if (e.target.closest("input,.si-hot,.clef,.keySig,.meterSig")) return null;
    const at = view.point(e.clientX, e.clientY);
    if (!at) return null;
    const measure = shown.measures[at.mi];
    if (!measure) return null;
    const items = at.items.map(pos => Object.assign({}, pos, measure.find(it => it.id === pos.id))).filter(it => it.src >= 0);
    const nearest = items.slice().sort((a, b) => Math.abs(at.x-a.x) - Math.abs(at.x-b.x))[0];
    const direct = e.target.closest(".note,.rest");
    const target = items.find(it => direct && direct.id === it.id);
    const hit = target || (nearest && (lyrics.active() || Math.abs(nearest.x - at.x) < at.lines.sp * 1.15) ? nearest : null);
    // 자동 쉼표 뒤에 이미 쓴 음표가 있어도 그 음표를 직접 고를 수 있어야 한다.
    const last = items[items.length - 1];
    const filler = hit || (last && at.x > last.x ? last : null);
    if (filler && events()[filler.src].filler) {
      let before = filler.src;
      while (events()[before - 1]?.filler && items.some(it => it.src === before - 1)) before--;
      return { at, hit: null, before, empty: false };
    }
    const right = items.find(it => it.x > at.x);
    const before = right ? right.src : items.length ? items[items.length - 1].src + 1 : events().length;
    return { at, hit, before, empty: measure[0].measureRest };
  }
  function wireStaff(staff) {
    let drag = null;
    function clear() { drag = null; view.preview(null); staff.classList.remove("si-hover"); }
    function hover(at, steps) {
      view.preview(at, steps, pitchLabel(pitchFromSteps(steps)));
      staff.classList.add("si-hover");
    }
    staff.addEventListener("pointermove", e => {
      if (drag) {
        drag.delta = Math.round((drag.y - e.clientY) * 2 / drag.at.lines.sp);
        if (drag.delta) hover(drag.at, drag.steps + drag.delta);
        else view.preview(null);
        return;
      }
      if (e.pointerType === "touch" || lyrics.active() || hot.isOpen()) return;
      const h = hitAt(e);
      if (!h || h.hit || e.buttons) { clear(); return; }
      hover(h.at, h.at.steps);
    });
    staff.addEventListener("pointerleave", () => { if (!drag) clear(); });
    staff.addEventListener("pointercancel", clear);
    staff.addEventListener("pointerdown", e => {
      if (e.button !== 0 || !e.isPrimary) return;
      const h = hitAt(e);
      if (!h) return;
      clear();
      const { hit, at } = h;
      if (lyrics.active()) {
        e.preventDefault();
        if (hit && !hit.rest) lyrics.start(hit.src);
        else $("siLyric").focus();
        return;
      }
      if (hit && !hit.rest) {
        const ev = events()[hit.src], home = M.CLEF_HOME[st.doc.parts[st.part].clef];
        drag = { y: e.clientY, at: Object.assign({}, at, { x: hit.x }), src: hit.src, delta: 0,
          steps: M.diatonic(ev.step, ev.octave) - M.diatonic(home.step, home.octave) };
        staff.setPointerCapture(e.pointerId);
      }
    });
    staff.addEventListener("pointerup", e => {
      if (e.button !== 0 || !e.isPrimary || lyrics.active()) return;
      const d = drag, h = d ? null : hitAt(e);
      clear();
      if (!d && !h) return;
      focusStaff();
      if (d || h.hit) {
        rememberCaret();
        const next = window.JGB_SI_LYRICS.select(st, d ? d.src : h.hit.src);
        if (d && d.delta) {
          dispatch(st.mode === "cursor" ? CU.cPitch(next, d.delta) : C.moveStep(next, d.delta));
          audition(C.selected(st));
        } else dispatch(next);
        pick(true);
        refresh(false);
        return;
      }
      // 빈 곳을 누르면 고르기를 끝내고 그 자리에 넣는다
      pick(false);
      const p = pitchFromSteps(h.at.steps);
      let next = st.mode === "cursor" ? CU.cSetCursor(st, h.before) : C.setCursor(st, h.before);
      if (h.empty) next = MS.gotoMeasure(next, h.at.mi);
      // 마지막 음과 마디선 사이를 눌러도 다음 마디 맨 앞에 들어가지 않게 한다.
      if (MS.cursorMeasure(next) !== h.at.mi) {
        showMsg(C.NO_ROOM);
        return;
      }
      if (st.mode === "cursor") dispatch(CU.cSetPitch(next, p));
      else {
        const doc = st.doc;
        dispatch(C.enterPitch(next, p));
        if (doc !== st.doc) audition(p);
      }
    });
    staff.addEventListener("dblclick", e => {
      if (lyrics.active()) return;
      const h = hitAt(e);
      if (h && h.hit && !h.hit.rest) lyrics.start(h.hit.src);
    });
  }

  function pitchFromSteps(steps) {
    const home = M.CLEF_HOME[st.doc.parts[st.part].clef] || M.CLEF_HOME.treble;
    const di = Math.max(CU.DI_MIN, Math.min(CU.DI_MAX, M.diatonic(home.step, home.octave) + steps));
    const pos = M.fromDiatonic(di);
    return { step: pos.step, octave: pos.octave, alter: null };
  }

  // ----- 곡 정보·동작 -----
  function wireMeta() {
    ["siTitle", "siTempo"].forEach(id => $(id).addEventListener("keydown", e => {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      e.target.blur();
      if (id === "siTempo") $("siScore").close();
      focusStaff();
    }));
    $("siTitle").addEventListener("change", function () { dispatch(C.setMeta(st, { title: this.value.trim().slice(0, 120) })); });
    $("siTempo").addEventListener("change", function () { dispatch(C.setMeta(st, { tempo: this.value.trim().slice(0, 60) })); });
    $("siTime").addEventListener("change", function () {
      const p = this.value.split("/").map(Number);
      dispatch(C.setTime(st, p[0], p[1]));
    });
    $("siKey").addEventListener("change", function () { dispatch(C.setMeta(st, { key: Number(this.value) })); });
    $("siClef").addEventListener("change", function () { dispatch(C.setClef(st, this.value)); });
  }

  function hasNotes() { return st.doc.parts.some(function (p) { return p.events.length > 0; }); }

  function wireActions() {
    $("siNew").addEventListener("click", function () {
      $("siFiles").close();
      if ((hasNotes() || st.doc.title) && !window.confirm(L.ui("새 악보를 만드시겠습니까? 현재 악보와 설정은 ⌘/Ctrl+Z로 복원할 수 있습니다."))) return;
      const fresh = C.createState(undefined, { mode: st.mode });
      dispatch(Object.assign(C.commit(st, fresh.doc, 0), { entry: fresh.entry, pitch: fresh.pitch }));
    });
    $("siSave").addEventListener("click", function () {
      $("siFiles").close();
      try { S.download(X.build(st.doc), st.doc.title); } catch (e) { showMsg("파일을 만들지 못했습니다."); }
    });
    $("siHandoff").addEventListener("click", function () {
      $("siOptions").close();
      if (!hasNotes()) { showMsg("먼저 음표를 입력하세요."); return; }
      if (!S.save(st.doc)) showMsg("이 브라우저에 저장하지 못했습니다.");
      if (!S.handoff(X.build(st.doc), st.doc.jg)) showMsg("악보를 전달하지 못했습니다. [MusicXML 저장]으로 파일을 저장한 후 다시 불러오세요.");
    });
    $("siMidi").addEventListener("click", function () {
      $("siFiles").close();
      MIDI.connect(function (midi) {
        if (!lyrics.active() && !isTyping(document.activeElement) && !document.querySelector("dialog[open]")) {
          placePitch(M.spellMidi(midi, st.doc.key));
        }
      }).then(showMsg);
      focusStaff();
    });
  }

  // ----- 듣기 — 오선보는 이 페이지가(staff-input-play), 정간보는 끼워 넣은 편집기가 소리 낸다 -----
  // 한 번에 하나만 울린다. 같은 버튼을 다시 누르면 멈춘다.
  function setListenBtn(id, on) {
    const b = $(id);
    b.classList.toggle("on", on);
    b.querySelector("kbd").textContent = on ? "■" : "▶";
  }

  let playingKey = "";
  function markPlaying(ids) {
    const key = ids.join(",");
    if (key === playingKey) return;
    playingKey = key;
    Array.prototype.forEach.call(document.querySelectorAll("#siStaff .si-play"), function (el) { el.classList.remove("si-play"); });
    if (ids.length) view.follow(ids[0]);
    ids.forEach(function (id) {
      Array.prototype.forEach.call(document.querySelectorAll('#siStaff [id="' + id + '"], #siStaff [id^="' + id + '-"]'),
        function (el) { el.classList.add("si-play"); });
    });
  }

  function wireListen() {
    player = PLAY.create(function (on) { setListenBtn("siPlayStaff", on); }, markPlaying);
    $("siPlayStaff").addEventListener("click", function () {
      lyrics.stop();
      if (player.playing()) { player.stop(); return; }
      if (!dock) jg.play(false);
      if (!player.play(st.doc)) showMsg("재생할 음표가 없습니다. 먼저 음표를 입력하세요.");
      focusStaff();
    });
    $("siPlayJg").addEventListener("click", function () {
      lyrics.stop();
      if (this.classList.contains("on")) { jg.play(false); return; }
      player.stop();
      if (!hasNotes()) { showMsg("재생할 음표가 없습니다. 먼저 음표를 입력하세요."); return; }
      if (!jg.play(true)) showMsg("정간보 변환 중입니다. 잠시 후 다시 시도하세요.");
      focusStaff();
    });
  }

  function applyTheme() {
    try {
      if (localStorage.getItem("jgb_dark_v1") === "1") document.body.classList.add("dark");
      const th = localStorage.getItem("jgb_theme_v1");
      if (th === "crystal") document.body.classList.add("theme-crystal");
      else if (th === "celadon") document.body.classList.add("theme-celadon");
    } catch (e) { /* 저장소를 못 읽으면 기본 테마 그대로 */ }
  }

  function init() {
    applyTheme();
    window.JGB_SI_TOOLS.build($);
    buildSelects();
    const staff = $("siStaff");
    view = R.create(staff, function (text) { showMsg(text || st.msg); },   // 조판기 소식이 걷히면 명령 소식으로
                    function (paper) { hot.place(paper); lyrics.position(); placeEmptyHint(); });
    hot = HOT.create({
      host: staff,
      getKey: function () { return st.doc.key; },
      getClef: function () { return st.doc.parts[st.part].clef; },
      onKey: function (f) { if (f !== st.doc.key) dispatch(C.setMeta(st, { key: f })); },
      onClef: function () { dispatch(C.setClef(st, st.doc.parts[st.part].clef === "bass" ? "treble" : "bass")); }
    });
    lyrics = window.JGB_SI_LYRICS.wire({ $, get: () => st, dispatch, showMsg, view, syncTools, picked });
    wireStaff(staff);
    document.addEventListener("keydown", onKeyDown);

    wireButtons();
    wireMeta();
    bars = BARS.wire({ $: $, get: function () { return st; }, dispatch: dispatch, focus: function () { $("siScore").close(); } });
    if (!dock) wireActions();
    if (!dock) jg = JG.create({ pane: $("siJg"), beforeLeave: function () { S.save(st.doc); },
                     onChoice: function (next) { dispatch(C.setMeta(st, { jg: next })); },
                     onPlaying: function (on) { setListenBtn("siPlayJg", on); } });
    if (dock) {
      $("siPiano").hidden = true;
      $("siKeysBtn").setAttribute("aria-expanded", "false");
      $("siEmptyHint").firstElementChild.textContent = "오선 선택 또는 A–G로 음표 입력 · 음표 더블클릭으로 가사 입력";
    } else $("siJgFrame").src = $("siJgFrame").dataset.src;
    wireListen();
    window.addEventListener("resize", function () { view.redraw(); if (!dock) jg.flush(false); });
    st = Object.assign({}, st, { cursor: st.doc.parts[st.part].events.length });
    syncMode();
    refresh(true);
    L.bindGeneratedLabels();
    function localize() {
      for (const b of document.querySelectorAll("#siDurs [data-dur]")) {
        b.setAttribute("aria-label", L.ui(K.DUR_LABEL[b.dataset.dur]));
      }
      for (const b of document.querySelectorAll("button[data-en-title]")) {
        if (!b.textContent.trim() || b.classList.contains("si-listen") || b.id === "siScoreBtn") b.setAttribute("aria-label", b.title);
      }
      if (dock) $("siEmptyHint").firstElementChild.textContent = L.ui("오선 선택 또는 A–G로 음표 입력 · 음표 더블클릭으로 가사 입력");
      describeMeta();
      syncMode(); syncTools(); placeEmptyHint();
    }
    lang.onChange(localize);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", localize, {once:true});
    focusStaff();
    window.addEventListener("pagehide", () => {
      lyrics.commit();
      if (document.activeElement === $("siTitle") || document.activeElement === $("siTempo")) document.activeElement.blur();
      if (saveTimer) saveNow();
    });
  }

  // 편집기 하단에서만 쓰는 입력창. 독립 화면의 저장 문서와 미리보기를 사용하지 않는다.
  const file = location.protocol === "file:";
  const send = data => window.parent.postMessage(data, file ? "*" : location.origin);
  let initial = true, sentDoc = null;
  function entryPosition() {
    if (st.gap) return { measure: MS.cursorMeasure(st), beat: 0 };
    const idx = C.selIndex(st);
    const measure = Math.max(0, shown.measures.findIndex(row => row.some(item => item.src === idx)));
    const note = shown.measures[measure].find(item => item.src === idx);
    return { measure, beat: note ? Math.floor(note.off / M.DIV) : 0 };
  }
  function sendScore() {
    try {
      const jg = st.doc.jg;
      const result = window.JGB_MXL_IMPORT.convert(shown.xml, {
        pitchMode: jg.mode, hwangMidi: +jg.hwang, beatUnit: jg.unit,
        measuresPerGak: +jg.perGak, barMode: jg.bar, lyricsToGyeotjul: true
      });
      send({ type: "staff-entry-score", doc: st.doc, score: result.doc, initial,
             ...entryPosition(), warning: L.ui(result.warnings[0]?.msg) });
      sentDoc = st.doc;
      initial = false;
    } catch (err) {
      send({ type: "staff-entry-error" });
      console.error(err);
    }
  }
  function receiveSource(e) {
    if (e.source !== window.parent || (e.origin !== location.origin && !(file && e.origin === "null"))) return;
    if (e.data?.type === "staff-entry-finish" && lyrics) {
      lyrics.commit();
      if (sentDoc !== st.doc) sendScore();
      if (sentDoc === st.doc) send({ type: "staff-entry-finished" });
      return;
    }
    if (e.data?.type !== "staff-entry-init" || lyrics) return;
    const source = e.data.source;
    let doc = S.validateDoc(source?.doc);
    const cfg = source?.config;
    if (!doc && cfg && [3, 4].includes(cfg.time) && [1, 2, 3, 4, 6].includes(cfg.count)) {
      doc = M.createDoc({ time: { beats: cfg.time, beatType: 4 }, measureCount: 8 * cfg.count });
      doc.jg.perGak = String(cfg.count);
    }
    if (!doc || doc.parts.length !== 1 || doc.time.beatType !== 4 || ![3, 4].includes(doc.time.beats) || ![1, 2, 3, 4, 6].includes(+doc.jg.perGak)) {
      send({ type: "staff-entry-error", invalid: true });
      return;
    }
    const perGak = String(doc.jg.perGak);
    doc.jg = { mode: "absolute", hwang: "60", unit: "quarter", perGak, bar: perGak === "1" ? "gak" : "daegang" };
    st = C.createState(doc, { mode: "name" });
    init();
  }
  if (dock) {
    document.body.classList.add("si-dock");
    window.addEventListener("message", receiveSource);
    send({ type: "staff-entry-ready" });
  } else init();
})();
