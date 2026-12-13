// 음표에 붙은 한 절을 편집한다. 가사 이동은 마디가 아니라 원래 음표를 따라간다.
(function (root) {
  "use strict";
  const C = root.JGB_SI_COMMANDS, M = root.JGB_SI_MODEL, CU = root.JGB_SI_CURSOR;
  function notes(st) { return st.doc.parts[st.part].events; }
  function indices(st) {
    const ids = [];
    notes(st).forEach((ev, i) => { if (!ev.rest) ids.push(i); });
    return ids;
  }
  function select(st, i) {
    return st.mode === "name" ? C.setCursor(st, i + 1) : CU.cSetCursor(st, i);
  }
  function split(text, mode) {
    const str = text.normalize("NFC").trim();
    if (!str) return [];
    if (mode === "word") return str.split(/\s+/);
    const joined = str.replace(/\s+/g, "");
    return typeof Intl.Segmenter === "function" ?
      Array.from(new Intl.Segmenter("ko").segment(joined), x => x.segment) : Array.from(joined);
  }
  // 한 번에 입력한 가사는 한 번에 되돌린다. 넘치거나 긴 글은 잘라내지 않는다.
  function fill(st, words) {
    const targets = indices(st).filter(i => i >= C.selIndex(st));
    if (!words.length || words.length > targets.length || words.some(w => w.length > 40)) return st;
    const events = notes(st).slice();
    words.forEach((w, j) => {
      const i = targets[j];
      events[i] = Object.assign({}, events[i], { lyric: w === "_" ? "" : w });
    });
    return C.commit(st, M.setPart(st.doc, st.part, { events }), st.cursor);
  }

  function wire({ $, get, dispatch, showMsg, view, syncTools, picked }) {
    const input = $("siLyric"), bar = $("siLyricBar"), batch = $("siBatch"), text = $("siText");
    let currentId = null;
    function active() { return currentId != null; }
    function commit() {
      const st = get(), ev = C.selected(st);
      if (active() && ev && ev.id === currentId && input.value.trim() !== ev.lyric) {
        dispatch(C.setLyric(st, input.value.trim()));
      }
    }
    function stop(cancel) {
      if (!active()) return;
      if (!cancel) commit();
      currentId = null;
      input.hidden = bar.hidden = true;
      $("siLyricsBtn").setAttribute("aria-pressed", "false");
      $("siStaff").classList.remove("si-writing");
      $("siStaff").focus({ preventScroll: true });
      syncTools();
    }
    function position() {
      if (!active()) return;
      input.style.width = Math.min(175, Math.max(32, Array.from(input.value).length * 16 + 16)) + "px";
      view.positionLyric(currentId);
    }
    function start(index) {
      commit();
      const st = get(), ids = indices(st);
      if (!ids.length) { showMsg("먼저 음표를 입력하세요."); return; }
      const i = ids.find(k => k >= index) ?? ids[ids.length - 1];
      const pos = ids.indexOf(i), ev = notes(st)[i];
      currentId = ev.id;
      input.hidden = bar.hidden = false;
      $("siStaff").classList.add("si-writing");
      $("siLyricsBtn").setAttribute("aria-pressed", "true");
      $("siPrev").disabled = pos === 0;
      $("siNext").disabled = pos === ids.length - 1;
      $("siLyricPos").textContent = (pos + 1) + " / " + ids.length;
      dispatch(select(st, i));
      input.value = ev.lyric || "";
      position();
      input.focus({ preventScroll: true });
      input.select();
    }
    function move(d) {
      const st = get(), ids = indices(st);
      const next = ids[ids.indexOf(C.selIndex(st)) + d];
      if (next != null) start(next);
      else if (d > 0) stop();
      else input.select();
    }
    input.addEventListener("keydown", e => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") stop(true);
      else if (e.key === "Tab" || e.key === " " || e.key === "Enter") move(e.shiftKey ? -1 : 1);
      else if (e.key === "Backspace" && !input.value) move(-1);
      else return;
      e.preventDefault();
    });
    // 조합 완료와 함께 공백을 보내는 한글 IME와 가상 키보드도 다음 음으로 옮긴다.
    input.addEventListener("beforeinput", e => {
      if (e.isComposing || !e.cancelable || e.inputType !== "insertText" || e.data !== " ") return;
      e.preventDefault();
      move(1);
    });
    input.addEventListener("input", position);
    input.addEventListener("blur", commit);
    $("siPrev").onclick = () => move(-1);
    $("siNext").onclick = () => move(1);
    $("siDone").onclick = () => stop();
    $("siLyricsBtn").onclick = () => {
      if (active()) { stop(); return; }
      const st = get();
      const firstEmpty = indices(st).find(i => !notes(st)[i].lyric);
      start(!picked() && st.cursor === notes(st).length ? firstEmpty ?? 0 : C.selIndex(st));
    };
    function count() {
      const st = get(), targets = indices(st).filter(i => i >= C.selIndex(st));
      const words = split(text.value, $("siDivide").value);
      const long = words.some(w => w.length > 40);
      const replace = targets.slice(0, words.length).filter(i => notes(st)[i].lyric).length;
      $("siCount").textContent = long ? "한 음에 최대 40자" : words.length + " / " + targets.length + "음" +
        (words.length > targets.length ? " · 음표 부족" : replace ? " · " + replace + "개 덮어쓰기" : "");
      $("siApply").disabled = !words.length || long || words.length > targets.length;
      return words;
    }
    $("siBatchBtn").onclick = () => {
      commit();
      text.value = "";
      count();
      batch.showModal();
      text.focus();
    };
    text.oninput = $("siDivide").onchange = count;
    $("siApply").onclick = () => {
      const words = count(), st = get();
      if ($("siApply").disabled) return;
      const ids = indices(st).filter(i => i >= C.selIndex(st));
      const next = fill(st, words);
      batch.close();
      stop(true);
      dispatch(select(next, ids[words.length - 1]));
    };
    batch.addEventListener("close", () => { if (active()) input.focus(); });
    return { start, active, stop, position, commit };
  }
  root.JGB_SI_LYRICS = { indices, split, fill, select, wire };
})(typeof window !== "undefined" ? window : globalThis);
