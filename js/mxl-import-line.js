// 오선보 가져오기 ④ — 파트 하나를 '한 줄 가락'으로 펴고 각(마디)마다 눈금 위의 음 목록으로 자른다.
//
// 정간보의 한 파트는 가락 한 줄이다. 그래서 오선보 파트에서 **한 성부만** 고른다:
//   · 보표가 둘 이상이면(피아노 등) 가장 위 보표 · 그 보표에서 음이 가장 많은 성부.
//   · 화음(<chord/>)은 맨 위 음 하나만 · 꾸밈음(<grace/>)은 뺀다(시김새로 바꾸지 않는다 — 1판).
//   · 붙임줄로 이은 같은 음은 한 음으로 합치고, 이어진 쉼표도 하나로 합친다.
// 버리거나 옮긴 것은 모두 세어 돌려준다(부르는 쪽 js/mxl-import.js가 경고로 바꾼다).
//
// 자리는 **정간을 36으로 나눈 눈금**(js/mxl-import-cell.js의 Q)으로 옮긴다. 정간 안에 놓일 수 있는
// 자리가 모두 이 눈금 위에 있어서다. 눈금에서 벗어난 자리는 가장 가까운 눈금으로 옮기고 센다.
(function (root) {
  "use strict";

  const EPS = 1e-6;

  // 파트에서 옮길 보표·성부 고르기
  function pickVoice(part) {
    let staff = null;
    const count = {};
    part.measures.forEach(function (m) {
      m.notes.forEach(function (n) {
        if (n.grace || n.rest) return;
        if (staff == null || Number(n.staff) < Number(staff)) staff = n.staff;
      });
    });
    staff = staff || "1";
    part.measures.forEach(function (m) {
      m.notes.forEach(function (n) {
        if (n.staff === staff && !n.grace) count[n.voice] = (count[n.voice] || 0) + 1;
      });
    });
    const voice = Object.keys(count).sort(function (a, b) { return count[b] - count[a] || a - b; })[0] || "1";
    return { staff: staff, voice: voice };
  }

  // 한 마디의 고른 성부 → [{ start, dur, rest, midi, tieStart, tieStop, lyric }] (+ 버린 수)
  function measureLine(m, pick) {
    const out = [];
    let graces = 0, chords = 0, others = 0;
    m.notes.forEach(function (n) {
      if (n.staff !== pick.staff || n.voice !== pick.voice) {
        if (!n.rest && !n.grace) others++;
        return;
      }
      if (n.grace) { graces++; return; }
      const asRest = n.rest || n.midi == null;
      const prev = out[out.length - 1];
      if (n.chord && prev && Math.abs(prev.start - n.start) < EPS) {
        chords++;
        if (!asRest && (prev.rest || n.midi > prev.midi)) {
          out[out.length - 1] = Object.assign({}, prev, { midi: n.midi, rest: false });
        }
        return;
      }
      out.push({ start: n.start, dur: n.dur, rest: asRest, midi: asRest ? null : n.midi,
                 tieStart: n.tieStart, tieStop: n.tieStop, lyric: n.lyric });
    });
    return { notes: out, graces: graces, chords: chords, others: others };
  }

  // 각(마디)들을 한 시간축(4분음표 단위)에 잇는다. layout[mi] = { at, len, off } —
  // at = 각 머리, len = 각 길이, off = 각 안에서 마디 내용이 시작하는 자리(못갖춘마디의 앞 채움).
  // 빈 곳은 쉼표로 메운다.
  function timeline(lines, layout) {
    const evs = [];
    const pushRest = function (s, e) {
      if (e - s > EPS) evs.push({ s: s, e: e, rest: true, midi: null, mi: null });
    };
    lines.forEach(function (ln, mi) {
      const L = layout[mi];
      let cur = L.at;
      (ln ? ln.notes : []).slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (n) {
        const s = Math.max(cur, L.at + L.off + n.start);
        const e = Math.min(L.at + L.len, L.at + L.off + n.start + n.dur);
        if (e - s <= EPS) return;
        pushRest(cur, s);
        evs.push({ s: s, e: e, rest: n.rest, midi: n.midi, tieStart: n.tieStart, tieStop: n.tieStop,
                   lyric: n.lyric, mi: mi });
        cur = e;
      });
      pushRest(cur, L.at + L.len);
    });
    return mergeTies(evs);
  }

  // 붙임줄로 이은 같은 음·이어진 쉼표를 하나로
  function mergeTies(evs) {
    return evs.reduce(function (acc, ev) {
      const prev = acc[acc.length - 1];
      const joinRest = prev && prev.rest && ev.rest;
      const joinTie = prev && !prev.rest && !ev.rest && prev.tieStart && ev.tieStop && prev.midi === ev.midi &&
        Math.abs(prev.e - ev.s) < EPS;
      if (joinRest || joinTie) {
        acc[acc.length - 1] = Object.assign({}, prev, { e: ev.e, tieStart: ev.tieStart });
        return acc;
      }
      return acc.concat([Object.assign({}, ev)]);
    }, []);
  }

  // 한 시간축 → 각마다 눈금 위의 조각. jgQ = 정간 하나의 길이(4분음표 단위), Q = 정간당 눈금.
  // 돌려주는 것: { gaks:[[{ s, e, rest, midi, lyric, cont, mi }]], moved:[각별 수], lost:[각별 수], ties:[각별 참] }
  function slice(evs, layout, jgQ, Q) {
    const toGrid = function (q, gi) {
      const x = (q - layout[gi].at) / jgQ * Q;
      return { v: Math.round(x), off: Math.abs(x - Math.round(x)) > 1e-4 };
    };
    const gaks = layout.map(function () { return []; });
    const moved = layout.map(function () { return 0; });
    const lost = layout.map(function () { return 0; });
    const ties = layout.map(function () { return false; });
    layout.forEach(function (L, gi) {
      const end = L.at + L.len;
      evs.forEach(function (ev) {
        if (ev.e <= L.at + EPS || ev.s >= end - EPS) return;
        const cont = ev.s < L.at - EPS;
        const a = cont ? { v: 0, off: false } : toGrid(ev.s, gi);
        const b = ev.e >= end - EPS ? { v: Math.round(L.len / jgQ * Q), off: false } : toGrid(ev.e, gi);
        if (a.off) moved[gi]++;
        if (b.v <= a.v) { if (!ev.rest) lost[gi]++; return; }
        if (cont && !ev.rest) ties[gi] = true;
        gaks[gi].push({ s: a.v, e: b.v, rest: ev.rest, midi: ev.midi, lyric: cont ? null : ev.lyric,
                        cont: cont, mi: ev.mi });
      });
    });
    return { gaks: gaks.map(tidy), moved: moved, lost: lost, ties: ties };
  }

  // 눈금으로 옮기며 생긴 겹침·틈을 걷는다(뒤 조각의 머리가 기준)
  function tidy(list) {
    return list.reduce(function (acc, ev) {
      const prev = acc[acc.length - 1];
      if (prev && prev.e !== ev.s) acc[acc.length - 1] = Object.assign({}, prev, { e: ev.s });
      return acc.concat([ev]);
    }, []).filter(function (ev) { return ev.e > ev.s; });
  }

  const api = { pickVoice: pickVoice, measureLine: measureLine, timeline: timeline, slice: slice };
  root.JGB_MXL_LINE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
