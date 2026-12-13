// 오선보 가져오기 ① — MusicXML 나무(js/mxl-import-xml.js) → 악기별 마디·음 목록.
//
// 여기서는 '무엇이 적혀 있나'만 읽는다. 정간보로 어떻게 옮길지(율명·정간 나눔)는
// js/mxl-import-pitch.js · js/mxl-import-cell.js가, 엮는 일은 js/mxl-import.js가 맡는다.
// 길이는 **4분음표 = 1**로 센 수(마디 머리에서의 자리 · 길이)로 바꿔 둔다 — divisions가
// 악보마다(마디마다) 다를 수 있어서다.
//
//   readScore(xml) → { title, subtitle, tempo, repeats, parts:[{ id, name, staffCount, perc,
//                      measures:[{ number, nominal, implicit, time, fifths, content, notes:[음…] }] }] }
//   음 = { start, dur, rest, midi, grace, chord, voice, staff, tieStart, tieStop, lyric }
//   time = { beats, type } (그 마디에 박자표가 적혔으면 그 값, 아니면 앞에서 이어진 값)
(function (root) {
  "use strict";

  const X = root.JGB_MXL_XML;
  const STEP_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function num(s, dflt) {
    const v = parseFloat(s);
    return isFinite(v) ? v : dflt;
  }

  // "3+2" 같은 덧셈 박자표도 받는다(합으로 센다)
  function timeOf(attrs) {
    const t = X.child(attrs, "time");
    if (!t) return null;
    const beats = String(X.textOf(t, "beats") || "").split("+")
      .reduce(function (a, s) { return a + num(s, 0); }, 0);
    const type = num(X.textOf(t, "beat-type"), 0);
    return beats > 0 && type > 0 ? { beats: beats, type: type } : null;
  }

  function midiOf(pitch) {
    const step = X.textOf(pitch, "step");
    if (!(step in STEP_PC)) return null;
    const alter = Math.round(num(X.textOf(pitch, "alter"), 0));
    const oct = num(X.textOf(pitch, "octave"), 4);
    return (oct + 1) * 12 + STEP_PC[step] + alter;
  }

  // 가사 — 1절(number가 없거나 가장 앞의 것)만 읽는다
  function lyricOf(noteEl) {
    const ls = X.kids(noteEl, "lyric");
    if (!ls.length) return null;
    const first = ls.filter(function (l) { return !l.attrs.number || l.attrs.number === "1"; })[0] || ls[0];
    const txt = X.kids(first, "text").map(function (t) { return t.text; }).join("");
    return txt ? txt : null;
  }

  function tiesOf(noteEl) {
    const types = X.kids(noteEl, "tie").map(function (t) { return t.attrs.type; });
    const nots = X.child(noteEl, "notations");
    X.kids(nots, "tied").forEach(function (t) { types.push(t.attrs.type); });
    return { start: types.indexOf("start") >= 0, stop: types.indexOf("stop") >= 0 };
  }

  function noteOf(el, start, div) {
    const pitch = X.child(el, "pitch");
    const ties = tiesOf(el);
    const grace = !!X.child(el, "grace");
    return {
      start: start / div,
      dur: grace ? 0 : num(X.textOf(el, "duration"), 0) / div,
      rest: !pitch,
      unpitched: !!X.child(el, "unpitched"),
      midi: pitch ? midiOf(pitch) : null,
      grace: grace,
      chord: !!X.child(el, "chord"),
      voice: X.textOf(el, "voice") || "1",
      staff: X.textOf(el, "staff") || "1",
      tieStart: ties.start, tieStop: ties.stop,
      lyric: lyricOf(el)
    };
  }

  // 빠르기 — <sound tempo>(4분음표 기준)가 있으면 그것, 없으면 <metronome>
  function tempoOf(el) {
    const snd = el.name === "sound" ? el : X.child(el, "sound");
    if (snd && snd.attrs.tempo) return num(snd.attrs.tempo, null);
    const met = X.child(X.child(el, "direction-type"), "metronome");
    if (!met) return null;
    const unit = { whole: 4, half: 2, quarter: 1, eighth: 0.5, "16th": 0.25 }[X.textOf(met, "beat-unit")] || 1;
    const dotted = X.child(met, "beat-unit-dot") ? 1.5 : 1;
    const pm = num(X.textOf(met, "per-minute"), null);
    return pm ? pm * unit * dotted : null;
  }

  // 마디 하나 — 커서(divisions 단위)를 따라 음의 자리를 매긴다
  function readMeasure(el, ctx) {
    const notes = [];
    let cur = 0, maxEnd = 0, lastStart = 0, tempo = null, timeHere = null, repeat = false;
    el.children.forEach(function (c) {
      if (c.name === "attributes") {
        const d = num(X.textOf(c, "divisions"), 0);
        if (d > 0) ctx.div = d;
        const t = timeOf(c);
        if (t) { ctx.time = t; timeHere = t; }
        const k = X.child(c, "key");
        if (k && X.textOf(k, "fifths") != null) ctx.fifths = num(X.textOf(k, "fifths"), 0);
        const st = num(X.textOf(c, "staves"), 0);
        if (st > ctx.staves) ctx.staves = st;
      } else if (c.name === "note") {
        const isChord = !!X.child(c, "chord");
        const n = noteOf(c, isChord ? lastStart : cur, ctx.div);
        if (!isChord) { lastStart = cur; if (!n.grace) cur += n.dur * ctx.div; }
        notes.push(n);
        maxEnd = Math.max(maxEnd, cur);
      } else if (c.name === "backup") {
        cur = Math.max(0, cur - num(X.textOf(c, "duration"), 0));
      } else if (c.name === "forward") {
        cur += num(X.textOf(c, "duration"), 0);
        maxEnd = Math.max(maxEnd, cur);
      } else if (c.name === "direction" || c.name === "sound") {
        const tp = tempoOf(c);
        if (tp && tempo == null) tempo = tp;
      } else if (c.name === "barline") {
        if (X.child(c, "repeat") || X.child(c, "ending")) repeat = true;
      }
    });
    const time = ctx.time || { beats: 4, type: 4 };
    return {
      number: el.attrs.number || "",
      implicit: el.attrs.implicit === "yes",
      time: time, timeChanged: !!timeHere, fifths: ctx.fifths,
      nominal: time.beats * 4 / time.type,
      content: maxEnd / ctx.div,
      notes: notes, tempo: tempo, repeat: repeat
    };
  }

  function partNames(rootEl) {
    const names = {};
    X.kids(X.child(rootEl, "part-list"), "score-part").forEach(function (sp) {
      names[sp.attrs.id] = X.textOf(sp, "part-name") || "";
    });
    return names;
  }

  function readPart(el, name) {
    const ctx = { div: 1, time: null, fifths: 0, staves: 1 };
    const measures = X.kids(el, "measure").map(function (m) { return readMeasure(m, ctx); });
    const pitched = measures.some(function (m) { return m.notes.some(function (n) { return n.midi != null; }); });
    const unpitched = measures.some(function (m) { return m.notes.some(function (n) { return n.unpitched; }); });
    return { id: el.attrs.id || "", name: name || "", staffCount: ctx.staves,
             perc: unpitched && !pitched, measures: measures };
  }

  function readScore(xml) {
    const rootEl = X.parse(xml);
    if (rootEl.name === "score-timewise") {
      throw new Error("score-timewise 형식은 아직 읽지 못합니다. 악보 프로그램에서 일반(partwise) MusicXML로 내보내 주십시오.");
    }
    if (rootEl.name !== "score-partwise") throw new Error("MusicXML 악보가 아닙니다.");
    const names = partNames(rootEl);
    const parts = X.kids(rootEl, "part").map(function (p) { return readPart(p, names[p.attrs.id]); });
    if (!parts.length) throw new Error("악보에 파트가 없습니다.");
    const work = X.child(rootEl, "work");
    const workTitle = (work && X.textOf(work, "work-title")) || "";
    const movement = X.textOf(rootEl, "movement-title") || "";
    const first = parts[0].measures.find(function (m) { return m.tempo; });
    return {
      title: workTitle || movement,
      subtitle: workTitle && movement && movement !== workTitle ? movement : "",
      tempo: first ? first.tempo : null,
      repeats: parts.some(function (p) { return p.measures.some(function (m) { return m.repeat; }); }),
      parts: parts
    };
  }

  const api = { readScore: readScore, midiOf: midiOf };
  root.JGB_MXL_SCORE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
