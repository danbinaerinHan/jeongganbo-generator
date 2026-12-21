// 오선보 입력 — 명령과 자판 배치. 순수한 셈이다(DOM 없음 · Node 검사가 그대로 부른다).
//
// 상태 state = { doc, part, mode, cursor, pitch, entry:{dur,dots,tuplet}, past, future, msg }
//   mode     = 입력 방식. "cursor"(커서 입력, 기본) · "name"(음이름 입력).
//              커서 입력의 명령은 js/staff-input-cursor.js에 있고, 이 파일의 명령을 함께 쓴다.
//   cursor   = 음표 자리 번호(0 = 맨 앞).
//              음이름 입력: 음표 '사이'의 자리. '고른 음표'는 커서 바로 앞의 음표다 —
//              음을 넣으면 커서가 그 뒤로 가므로, 방금 넣은 음을 곧장 화살표·임시표로 고칠 수 있다.
//              커서 입력: 음표 '위'의 자리. 고른 음표는 커서가 선 음표이고, 맨 뒤(빈자리)에
//              서 있으면 바로 앞 음표(방금 넣은 음표)다.
//   pitch    = 커서 입력에서 짚고 있는 음높이 {step, octave, alter|null}(null = 조표를 따른다).
//   entry    = 다음에 넣을 음표의 길이·점·셋잇단.
//   past/future = 되돌리기 판({doc, cursor}). 모형을 늘 새로 만들므로 판을 그대로 쥐면 된다.
//   gap      = 맨 뒤 빈자리에서 뒤쪽 빈 마디로 건너뛴 틱 수(0 = 내용 바로 뒤). 그 자리에 적으면
//              사이를 쉼표로 채운 뒤 적는다(gapRests) — 커서를 옮기거나 무엇을 고치면 0으로 돌아간다.
// 명령은 모두 (state, 인자) → 새 state 꼴이고, 할 수 없는 일이면 msg만 바꿔 돌려준다.
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;
  const HISTORY_MAX = 300;

  function createState(doc, opts) {
    const d = doc || M.createDoc();
    const home = M.refPitch(d.parts[0], d.parts[0].events.length);
    return { doc: d, part: 0, mode: (opts && opts.mode) || "cursor", cursor: 0,
             pitch: { step: home.step, octave: home.octave, alter: null },
             entry: { dur: "quarter", dots: 0, tuplet: false }, past: [], future: [], msg: "", gap: 0 };
  }

  function events(s) { return s.doc.parts[s.part].events; }
  function onNote(s) { return s.mode === "cursor" && s.cursor < events(s).length; }
  function selIndex(s) {
    if (onNote(s)) return s.cursor;
    return s.cursor > 0 ? s.cursor - 1 : -1;
  }
  function selected(s) { const i = selIndex(s); return i >= 0 ? events(s)[i] : null; }
  function say(s, msg) { return Object.assign({}, s, { msg: msg }); }

  // 모형이 바뀌는 명령은 이 길로 — 앞 판을 되돌리기에 쌓고 다시 하기는 비운다
  function commit(s, doc, cursor, msg) {
    const past = s.past.concat([{ doc: s.doc, cursor: s.cursor }]).slice(-HISTORY_MAX);
    return Object.assign({}, s, { doc: doc, cursor: cursor, past: past, future: [], msg: msg || "", gap: 0 });
  }

  function undo(s) {
    if (!s.past.length) return say(s, "되돌릴 것이 없습니다.");
    const prev = s.past[s.past.length - 1];
    return Object.assign({}, s, { doc: prev.doc, cursor: Math.min(prev.cursor, prev.doc.parts[s.part].events.length),
      past: s.past.slice(0, -1), future: s.future.concat([{ doc: s.doc, cursor: s.cursor }]), msg: "", gap: 0 });
  }
  function redo(s) {
    if (!s.future.length) return say(s, "다시 할 것이 없습니다.");
    const next = s.future[s.future.length - 1];
    return Object.assign({}, s, { doc: next.doc, cursor: next.cursor,
      past: s.past.concat([{ doc: s.doc, cursor: s.cursor }]), future: s.future.slice(0, -1), msg: "", gap: 0 });
  }

  // ----- 길이 고르기 -----
  function entryCheck(s, entry) {
    if (entry.dots && entry.dur === "32nd") return "32분음표에는 점을 붙이지 않습니다.";
    if (entry.tuplet && 2 * M.DURS[entry.dur] > M.measureTicks(s.doc.time)) {
      return "이 길이의 셋잇단은 한 마디에 들어가지 않습니다.";
    }
    return "";
  }
  function setEntry(s, patch) {
    const entry = Object.assign({}, s.entry, patch);
    const bad = entryCheck(s, entry);
    return bad ? say(s, bad) : Object.assign({}, s, { entry: entry, msg: "" });
  }
  function setDuration(s, dur) { return setEntry(s, { dur: dur, dots: dur === "32nd" ? 0 : s.entry.dots }); }
  function toggleDot(s) { return setEntry(s, { dots: s.entry.dots ? 0 : 1, tuplet: false }); }
  function toggleTuplet(s) { return setEntry(s, { tuplet: !s.entry.tuplet, dots: 0 }); }

  // ----- 넣기 -----
  // 빈 마디로 건너뛴 자리에 적을 때 — 내용 끝에서 그 마디 머리까지를 쉼표로 채운다.
  // 마디마다 따로 나눠 채운다(온 마디는 한 쉼표로, 3/4면 점2분쉼표 하나로 보이게).
  function gapRests(s) {
    if (!s.gap || s.cursor !== events(s).length) return { doc: s.doc, cursor: s.cursor };
    const LY = root.JGB_SI_LAYOUT;
    let doc = s.doc, cursor = s.cursor, at = LY.contentOf(doc, s.part).end;
    const to = at + s.gap;
    while (at < to) {
      const mi = LY.measureAt(doc, at);
      const end = Math.min(to, M.measureStart(doc, mi) + M.measureLen(doc));
      (LY.decompose(end - at, M.SPLIT_VALUES) || []).forEach(function (v) {
        const made = M.makeEvent(doc, { rest: true, filler: true, dur: v.type, dots: v.dots });
        doc = M.insertEvent(made.doc, s.part, cursor, made.ev);
        cursor += 1;
      });
      at = end;
    }
    return { doc: doc, cursor: cursor };
  }

  // 중간 편집은 해당 마디의 자동 쉼표만 늘이거나 줄인다. 사용자 쉼표·가사와
  // 다음 마디의 첫 박을 보존하고, 여유가 없으면 되돌리기 기록도 바꾸지 않는다.
  const NO_ROOM = "마디의 박자 수를 초과합니다. 음표 길이를 줄이거나 음표를 삭제하세요.";
  function editMeasureTime(s, doc, at, cursor) {
    const LY = root.JGB_SI_LAYOUT, p = s.part;
    const before = events(s), after = doc.parts[p].events;
    const change = after.length - before.length;
    const ms = LY.layoutPart(s.doc, p);
    const mi = ms.findIndex(m => m.some(it => it.src === at));
    const bar = ms[mi].filter(it => !it.virtual);
    const last = bar[bar.length - 1].src;
    let cut = last + 1, limit = M.measureStart(doc, mi + 1);
    if (ms[mi + 1]?.[0].src === last) {
      // 마디선을 걸친 음은 시작 위치를 고정한다. 그 음 자체를 줄이거나 지우면
      // 원래 끝나던 위치까지 비워 두어 다음 음이 당겨지지 않게 한다.
      const start = M.measureStart(doc, mi) + bar.find(it => it.src === last).off;
      if (at === last && change <= 0) limit = start + M.evTicks(before[last]);
      else { cut = last; limit = start; }
    }
    const tail = before.slice(cut);
    const local = after.slice(0, cut + change);
    // 임시로 넘친 악보를 먼저 조판하면 셋잇단이 다음 마디로 넘어가며 생긴
    // 빈 박까지 빼게 된다. 이 마디에서 시작한 음과 묶음 자체의 길이만 센다.
    const first = bar.find(it => it.id === before[it.src].id);
    const chunk = local.slice(first.src);
    const start = M.measureStart(doc, mi) + first.off;
    const end = LY.groupUnits(chunk).reduce((t, u) =>
      t + (u.kind === "tuplet" ? u.target : M.evTicks(chunk[u.idx])), start);
    let remaining = limit - end;
    const rests = ticks => {
      const values = LY.decompose(ticks, M.SPLIT_VALUES);
      return values && values.map(v => {
        const made = M.makeEvent(doc, { rest: true, filler: true, dur: v.type, dots: v.dots });
        doc = made.doc;
        return made.ev;
      });
    };
    for (let i = at + (change < 0 ? 0 : 1); remaining < 0 && i < local.length;) {
      if (!local[i].filler) { i++; continue; }
      const spare = M.evTicks(local[i]) + remaining;
      const replacement = rests(Math.max(0, spare));
      if (!replacement) return say(s, NO_ROOM);
      local.splice(i, 1, ...replacement);
      remaining = Math.min(0, spare);
    }
    if (remaining < 0) return say(s, NO_ROOM);
    if (remaining && tail.length) {
      // 긴 음을 지운 자리도 마디마다 따로 채워 각 마디에서 다시 쓸 수 있게 한다.
      for (let pos = end; pos < limit;) {
        const stop = Math.min(limit, M.measureStart(doc, LY.measureAt(doc, pos) + 1));
        const padding = rests(stop - pos);
        if (!padding) return say(s, NO_ROOM);
        local.push(...padding);
        pos = stop;
      }
    }
    doc = M.setPart(doc, p, { events: local.concat(tail) });
    // 합친 뒤 묶음이나 붙임줄이 바뀌어도 다른 마디의 기존 음표는 움직일 수 없다.
    const next = LY.layoutPart(doc, p);
    const moved = ms.some((m, k) => {
      if (k === mi) return false;
      const positions = new Map((next[k] || []).map(it => [it.id, it]));
      return m.some(it => {
        if (it.virtual || (it.src === at && change <= 0)) return false;
        const n = positions.get(it.id);
        return !n || it.off !== n.off || it.ticks !== n.ticks;
      });
    });
    if (moved || (change >= 0 && !next[mi]?.some(it => it.src === at))) return say(s, NO_ROOM);
    return commit(s, doc, cursor);
  }

  function placeEvent(s, made, at) {
    const doc = M.insertEvent(made.doc, s.part, at, made.ev);
    // 악보 끝에서 이어 쓰는 경우에는 긴 음을 다음 마디로 붙여 쓸 수 있다.
    if (at >= events(s).length) return commit(s, doc, at + 1);
    return editMeasureTime(s, doc, at, at + 1);
  }

  function insertWith(s, fields) {
    const bad = entryCheck(s, s.entry);
    if (bad) return say(s, bad);
    const g = gapRests(s);
    const made = M.makeEvent(g.doc, Object.assign({
      dur: s.entry.dur, dots: s.entry.tuplet ? 0 : s.entry.dots, tuplet: s.entry.tuplet
    }, fields));
    return placeEvent(s, made, g.cursor);
  }
  function enterNote(s, step) {
    const part = s.doc.parts[s.part];
    const octave = M.nearestOctave(step, M.refPitch(part, s.cursor));
    return insertWith(s, { rest: false, step: step, octave: octave, alter: M.keyAlter(step, s.doc.key) });
  }
  // 오선과 건반은 옥타브까지 정해진 음을 보낸다.
  function enterPitch(s, p) {
    return insertWith(s, { rest: false, step: p.step, octave: p.octave,
      alter: p.alter == null ? M.keyAlter(p.step, s.doc.key) : p.alter });
  }
  function repeat(s) {
    const ev = selected(s);
    if (!ev) return say(s, "반복할 음표를 먼저 선택하세요.");
    return ev.rest ? enterRest(s) : enterPitch(s, ev);
  }
  function enterRest(s) { return insertWith(s, { rest: true }); }

  // ----- 고른 음표 고치기 -----
  function editSelected(s, fn, needNote) {
    const ev = selected(s);
    if (!ev) return say(s, "선택한 음표가 없습니다. ← 또는 → 키로 커서를 이동하세요.");
    if (needNote && ev.rest) return say(s, "쉼표에는 쓸 수 없습니다.");
    let next = fn(ev);
    if (typeof next === "string") return say(s, next);
    if (ev.filler) next = Object.assign({}, next, { filler: false });
    const at = selIndex(s), doc = M.updateEvent(s.doc, s.part, at, next);
    if (ev.tuplet !== next.tuplet || M.evTicks(ev) !== M.evTicks(next)) {
      return editMeasureTime(s, doc, at, s.cursor);
    }
    return commit(s, doc, s.cursor);
  }
  function moveStep(s, d) { return editSelected(s, function (ev) { return M.shiftStep(ev, d, s.doc.key); }, true); }
  function moveOctave(s, d) { return editSelected(s, function (ev) { return M.shiftStep(ev, 7 * d, s.doc.key); }, true); }
  function shiftAlter(s, d) {
    return editSelected(s, function (ev) {
      // 겹올림·겹내림(±2)은 받지 않는다 — 조판기가 그 음의 붙임줄을 잇지 못하고(2026-12-12
      // 실측) 정간보로 옮길 때도 쓸 일이 없다.
      const a = ev.alter + d;
      return a < -1 || a > 1 ? "반음 하나까지만 올리거나 내립니다." : Object.assign({}, ev, { alter: a });
    }, true);
  }
  function natural(s) { return editSelected(s, function (ev) { return Object.assign({}, ev, { alter: 0 }); }, true); }
  function toggleTie(s) {
    return editSelected(s, function (ev) { return Object.assign({}, ev, { tie: !ev.tie }); }, true);
  }
  function setSelDuration(s, dur) {
    return editSelected(s, function (ev) {
      if (ev.tuplet && 2 * M.DURS[dur] > M.measureTicks(s.doc.time)) return "이 길이의 셋잇단은 한 마디에 들어가지 않습니다.";
      return Object.assign({}, ev, { dur: dur, dots: dur === "32nd" ? 0 : ev.dots });
    }, false);
  }
  function toggleSelDot(s) {
    return editSelected(s, function (ev) {
      if (ev.tuplet || ev.dur === "32nd") return "이 음표에는 점을 붙일 수 없습니다.";
      return Object.assign({}, ev, { dots: ev.dots ? 0 : 1 });
    }, false);
  }
  // 누른 음표 고치기(바로 입력) — 오선보에서 음표를 눌러 고른 뒤 A~G·건반·쉼표를 치면 새 음을
  // 끼우지 않고 그 음표를 바꾼다. 길이·가사·자리는 그대로이고, 쉼표를 고르면 그 자리가 음표가 된다.
  function setSelLetter(s, step) {
    return editSelected(s, function (ev) {
      const ref = ev.rest ? M.refPitch(s.doc.parts[s.part], selIndex(s)) : ev;
      return Object.assign({}, ev, { rest: false, step: step, octave: M.nearestOctave(step, ref),
        alter: M.keyAlter(step, s.doc.key) });
    }, false);
  }
  function setSelPitch(s, p) {
    return editSelected(s, function (ev) {
      return Object.assign({}, ev, { rest: false, step: p.step, octave: p.octave,
        alter: p.alter == null ? M.keyAlter(p.step, s.doc.key) : p.alter });
    }, false);
  }
  function setSelRest(s) {
    return editSelected(s, function (ev) {
      return ev.rest ? "이미 쉼표입니다." : Object.assign({}, ev, { rest: true, tie: false, lyric: "" });
    }, false);
  }
  function setLyric(s, text) {
    return editSelected(s, function (ev) { return Object.assign({}, ev, { lyric: String(text).slice(0, 40) }); }, true);
  }

  // ----- 지우기·커서 -----
  // 커서 입력에서는 커서 위 음표를 지우고 커서는 그 자리(이제 다음 음표)에 남는다
  function deleteBack(s) {
    if (onNote(s)) return deleteForward(s);
    if (s.cursor <= 0) return say(s, "지울 음표가 없습니다.");
    return editMeasureTime(s, M.removeEvent(s.doc, s.part, s.cursor - 1), s.cursor - 1, s.cursor - 1);
  }
  function deleteForward(s) {
    if (s.cursor >= events(s).length) return say(s, "지울 음표가 없습니다.");
    return editMeasureTime(s, M.removeEvent(s.doc, s.part, s.cursor), s.cursor, s.cursor);
  }
  function setCursor(s, i) {
    const c = Math.max(0, Math.min(events(s).length, i));
    return Object.assign({}, s, { cursor: c, msg: "", gap: 0 });
  }
  function moveCursor(s, d) { return setCursor(s, s.cursor + d); }

  // ----- 곡 정보(되돌리기에 든다) -----
  function setMeta(s, patch) { return commit(s, M.setMeta(s.doc, patch), s.cursor); }
  function setClef(s, clef) { return commit(s, M.setPart(s.doc, s.part, { clef: clef }), s.cursor); }
  function setTime(s, beats, beatType) {
    const time = { beats: beats, beatType: beatType };
    const big = events(s).some(function (ev) { return ev.tuplet && 2 * M.DURS[ev.dur] > M.measureTicks(time); });
    const next = commit(s, M.setMeta(s.doc, { time: time }), s.cursor);
    return big ? say(next, "한 마디보다 긴 셋잇단은 보통 음표로 적힙니다.") : next;
  }
  function clearAll(s) { return commit(s, M.setPart(s.doc, s.part, { events: [] }), 0, "악보를 비웠습니다."); }

  root.JGB_SI_COMMANDS = {
    NO_ROOM: NO_ROOM,
    createState: createState, editSelected: editSelected, placeEvent: placeEvent, gapRests: gapRests, selIndex: selIndex, onNote: onNote, commit: commit, say: say, entryCheck: entryCheck, selected: selected, undo: undo, redo: redo,
    setDuration: setDuration, toggleDot: toggleDot, toggleTuplet: toggleTuplet,
    enterNote: enterNote, enterPitch: enterPitch, repeat: repeat, enterRest: enterRest, moveStep: moveStep, moveOctave: moveOctave,
    shiftAlter: shiftAlter, natural: natural, toggleTie: toggleTie, setSelDuration: setSelDuration,
    toggleSelDot: toggleSelDot, setSelLetter: setSelLetter, setSelPitch: setSelPitch, setSelRest: setSelRest,
    setLyric: setLyric, deleteBack: deleteBack, deleteForward: deleteForward,
    setCursor: setCursor, moveCursor: moveCursor, setMeta: setMeta, setClef: setClef, setTime: setTime,
    clearAll: clearAll
  };
})(typeof window !== "undefined" ? window : globalThis);
