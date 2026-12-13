// 오선보 입력 — '커서 입력' 방식의 명령(기본 방식). 순수한 셈이다(DOM 없음).
// js/staff-input-commands.js 다음에 싣는다.
//
// 흐름: 보표 위 세로 커서가 음높이 하나를 짚고 있다(state.pitch). ↑↓로 그 음높이를 옮기고
// 숫자키를 누르면 짚은 음높이로 그 길이의 음표가 들어가며 커서는 다음 자리로 간다(음높이는
// 그대로 남는다 — 다음 음도 그 근처에서 짚도록). 커서가 이미 있는 음표 위에 서 있으면 ↑↓는
// 그 음표의 높이를, 숫자키는 그 음표의 길이를 바꾼다(새로 넣지 않는다).
// 커서 자리 = 음표 위(0 … n-1) 또는 맨 뒤 빈자리(n). 마디는 layout이 나누므로 →로 음표를
// 지나가면 마디 끝에서 저절로 다음 마디로 넘어간다.
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;
  const C = root.JGB_SI_COMMANDS;
  const DI_MIN = M.diatonic("C", 1);   // 덧줄 아래로 내려갈 수 있는 끝
  const DI_MAX = M.diatonic("C", 8);   // 위로 올라갈 수 있는 끝

  function events(s) { return s.doc.parts[s.part].events; }
  function withPitch(s, p) { return Object.assign({}, s, { pitch: p, msg: "" }); }
  function pitchOf(ev) { return { step: ev.step, octave: ev.octave, alter: ev.alter }; }

  // 커서가 음표 위에 서면 짚는 음높이도 그 음표를 따른다(쉼표면 그대로)
  function syncPitch(s) {
    const ev = C.onNote(s) ? events(s)[s.cursor] : null;
    return ev && !ev.rest ? withPitch(s, pitchOf(ev)) : s;
  }

  function cSetCursor(s, i) { return syncPitch(C.setCursor(s, i)); }
  function cMove(s, d) { return cSetCursor(s, s.cursor + d); }

  function shiftPitch(p, steps) {
    const di = Math.max(DI_MIN, Math.min(DI_MAX, M.diatonic(p.step, p.octave) + steps));
    const pos = M.fromDiatonic(di);
    return { step: pos.step, octave: pos.octave, alter: steps % 7 === 0 ? p.alter : null };
  }

  // ↑↓ — 음표 위면 그 음표를, 아니면 짚는 음높이만 옮긴다
  function cPitch(s, steps) {
    const ev = C.onNote(s) ? events(s)[s.cursor] : null;
    if (!ev || ev.rest) return withPitch(s, shiftPitch(s.pitch, steps));
    const moved = C.moveStep(s, steps);
    return moved.doc === s.doc ? moved : syncPitch(moved);
  }
  function cOctave(s, d) { return cPitch(s, 7 * d); }

  // A~G — 짚는 음높이를 그 음이름으로(가장 가까운 옥타브). 음표 위면 그 음표도 바꾼다.
  function cLetter(s, step) {
    const p = { step: step, octave: M.nearestOctave(step, s.pitch), alter: null };
    const ev = C.onNote(s) ? events(s)[s.cursor] : null;
    if (!ev || ev.rest) return withPitch(s, p);
    const patch = { step: p.step, octave: p.octave, alter: M.keyAlter(step, s.doc.key) };
    return syncPitch(C.commit(s, M.updateEvent(s.doc, s.part, s.cursor, patch), s.cursor));
  }

  function cSetPitch(s, p) {
    if (!p || M.STEPS.indexOf(p.step) < 0) return s;
    return withPitch(s, { step: p.step, octave: p.octave, alter: p.alter == null ? null : p.alter });
  }

  // 커서 자리에 새 음표(또는 쉼표)를 끼운다. 커서는 그 다음 자리로 간다.
  function insertAt(s, rest, dur) {
    const entry = Object.assign({}, s.entry, { dur: dur, dots: 0 });
    const bad = C.entryCheck(s, entry);
    if (bad) return C.say(s, bad);
    const p = s.pitch;
    const alter = p.alter == null ? M.keyAlter(p.step, s.doc.key) : p.alter;
    const g = C.gapRests(s);   // 빈 마디로 건너뛴 자리면 사이를 쉼표로 채운 뒤
    const made = M.makeEvent(g.doc, { rest: rest, step: p.step, octave: p.octave, alter: alter,
                                      dur: dur, dots: 0, tuplet: entry.tuplet });
    const next = C.placeEvent(s, made, g.cursor);
    return Object.assign({}, next, { entry: entry });
  }

  // 숫자키 — 빈자리면 넣고, 음표 위면 그 음표의 길이를 바꾼다
  function cNumber(s, dur) {
    if (!C.onNote(s) || events(s)[s.cursor].filler) return insertAt(s, false, dur);
    const next = C.setSelDuration(s, dur);
    return next.doc === s.doc ? next : Object.assign({}, next, { entry: Object.assign({}, s.entry, { dur: dur }) });
  }

  // 쉼표 — 빈자리면 지금 길이의 쉼표를 넣고, 음표 위면 그 음표를 같은 길이의 쉼표로 바꾼다
  function cRest(s) {
    if (!C.onNote(s) || events(s)[s.cursor].filler) return insertAt(s, true, s.entry.dur);
    return C.commit(s, M.updateEvent(s.doc, s.part, s.cursor, { rest: true, tie: false, lyric: "" }), s.cursor);
  }

  // 끼워 넣기 — 커서 위 음표 앞에 짚은 음높이로 지금 길이의 음표를 넣는다
  function cInsert(s) { return insertAt(s, false, s.entry.dur); }

  // 셋잇단 — 고른 음표(커서 위 또는 방금 넣은 음표)에 걸고, 뒤에 넣을 음표도 그대로 따른다
  function cTuplet(s) {
    const i = C.selIndex(s);
    if (i < 0) return C.toggleTuplet(s);
    const ev = events(s)[i];
    const on = !ev.tuplet;
    if (on && 2 * M.DURS[ev.dur] > M.measureTicks(s.doc.time)) return C.say(s, "이 길이의 셋잇단은 한 마디에 들어가지 않습니다.");
    const next = C.editSelected(s, e => Object.assign({}, e, { tuplet: on, dots: 0 }));
    if (next.doc === s.doc) return next;
    return Object.assign({}, next, { entry: Object.assign({}, s.entry, { tuplet: on, dots: 0 }) });
  }

  // 입력 방식 바꾸기 — 고른 음표가 같게 남도록 커서 자리를 옮겨 적는다
  function setMode(s, mode) {
    if (mode === s.mode || (mode !== "cursor" && mode !== "name")) return s;
    const n = events(s).length;
    if (mode === "name") {
      const c = C.onNote(s) ? s.cursor + 1 : s.cursor;
      return Object.assign({}, s, { mode: mode, cursor: c, msg: "" });
    }
    const c = s.cursor > 0 && s.cursor < n ? s.cursor - 1 : s.cursor;
    const ref = M.refPitch(s.doc.parts[s.part], s.cursor);
    const pitch = { step: ref.step, octave: ref.octave, alter: null };
    return syncPitch(Object.assign({}, s, { mode: mode, cursor: c, pitch: pitch, msg: "" }));
  }

  root.JGB_SI_CURSOR = {
    cSetCursor: cSetCursor, cMove: cMove, cPitch: cPitch, cOctave: cOctave, cLetter: cLetter,
    cSetPitch: cSetPitch, cNumber: cNumber, cRest: cRest, cInsert: cInsert, cTuplet: cTuplet,
    setMode: setMode, DI_MIN: DI_MIN, DI_MAX: DI_MAX
  };
})(typeof window !== "undefined" ? window : globalThis);
