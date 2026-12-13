// 오선보 가져오기 ③ — 한 각의 음 목록 → 정간 글자.
//
// 정간 문법은 app.js melodyBadFlags·cellSplitBad·realizeMelody가 정한 그대로다:
//   · 정간 안 공백 = 위아래 분박(행), 붙여 쓴 글자 = 그 행 안의 좌우 칸. 행·칸은 **고르게** 나뉜다.
//   · 행은 셋까지, 한 행의 칸도 셋까지. **좌우로 나누려면 위아래로 먼저 나뉘어야 한다**(행 하나면 칸 하나).
//   · 빈 정간 = 앞 음을 잇는다(제 각 안에서만) · `-` = 칸 안에서 앞 음을 잇는다 · `쉼표` = 쉼.
// 그래서 정간 하나에 놓일 수 있는 자리는 정간을 36으로 나눈 눈금 위에만 있다
// (2행 → 18 · 2행×2칸 → 9 · 2행×3칸 → 6 · 3행 → 12 · 3행×2칸 → 6 · 3행×3칸 → 4).
// 음의 시작 자리를 그 눈금으로 옮기고(js/mxl-import.js), 여기서는 정간마다 **시작 자리를 모두
// 담는 가장 작은 짜임**을 고른다. 다 담는 짜임이 없으면 가장 가까운 짜임에 붙이고 몇 개를
// 옮겼는지·잃었는지 돌려준다(부르는 쪽이 경고한다 — 조용히 바꾸지 않는다).
(function (root) {
  "use strict";

  const Q = 36;          // 정간 하나 = 36눈금
  const ROW = { 2: 18, 3: 12 };
  const REST = "쉼표";

  // 짜임 후보: { rows, cols:[…], bounds:[{ t, row }] }
  const STRUCTS = (function () {
    const out = [{ rows: 1, cols: [1], bounds: [{ t: 0, row: 0 }] }];
    [2, 3].forEach(function (R) {
      let combos = [[]];
      for (let r = 0; r < R; r++) {
        combos = combos.reduce(function (acc, c) {
          return acc.concat([1, 2, 3].map(function (k) { return c.concat([k]); }));
        }, []);
      }
      combos.forEach(function (cols) {
        const bounds = [];
        cols.forEach(function (C, r) {
          for (let k = 0; k < C; k++) bounds.push({ t: r * ROW[R] + k * ROW[R] / C, row: r });
        });
        out.push({ rows: R, cols: cols, bounds: bounds });
      });
    });
    return out;
  })();

  // '중' 바로 뒤에 '청…'을 붙여 쓰면 '중청…'(두 옥타브 위)으로 읽힌다(app.js tokenizeNotes의
  // PRE2U). 그런 행이 생기는 짜임은 피한다.
  function hazard(tokens) {
    for (let i = 1; i < tokens.length; i++) {
      if (tokens[i - 1] === "중" && tokens[i].indexOf("청") === 0) return true;
    }
    return false;
  }

  // 짜임 하나에 시작 자리들을 붙여 본다 → { slots:[{ t, row, ev }], moved, lost, dist }
  function fit(st, onsets) {
    const slotEv = st.bounds.map(function () { return null; });
    let dist = 0, moved = 0;
    onsets.forEach(function (o) {
      let bi = 0;
      st.bounds.forEach(function (b, i) {
        if (Math.abs(b.t - o.t) < Math.abs(st.bounds[bi].t - o.t)) bi = i;
      });
      const d = Math.abs(st.bounds[bi].t - o.t);
      dist += d;
      if (d) moved++;
      const had = slotEv[bi];
      // 한 자리에 둘이 몰리면 음을 쉼보다, 같으면 뒤의 것을 남긴다(뒤의 것이 이어서 울린다)
      if (!had || (had.kind === "rest" && o.ev.kind === "note") || had.kind === o.ev.kind) slotEv[bi] = o.ev;
    });
    const kept = slotEv.filter(Boolean).length;
    return { slotEv: slotEv, dist: dist, moved: moved, lost: onsets.length - kept };
  }

  // 쉼도 시작할 때 한 번만 적는다. 이어지는 분박은 길이만 남긴다.
  function tokenOf(ev) {
    return !ev ? "-" : ev.kind === "rest" ? REST : ev.name;
  }

  // 짜임과 붙인 결과 → 글자·곁줄 글자
  function render(st, f) {
    const rows = [], lyRows = [];
    for (let r = 0; r < st.rows; r++) { rows.push([]); lyRows.push(""); }
    st.bounds.forEach(function (b, i) {
      const ev = f.slotEv[i];
      rows[b.row].push(tokenOf(ev));
      if (ev && ev.lyric) lyRows[b.row] += ev.lyric;
    });
    return { rows: rows, lyRows: lyRows };
  }

  function cost(st, f, rendered, pref) {
    const slots = st.bounds.length;
    const bad = rendered.rows.some(hazard) ? 500 : 0;
    return f.lost * 1000 + bad + f.dist * 10 + slots + (st.rows === pref ? 0 : 0.5);
  }

  function lyricText(lyRows) {
    let last = -1;
    lyRows.forEach(function (t, i) { if (t) last = i; });
    if (last < 0) return "";
    return lyRows.slice(0, last + 1).map(function (t) { return t || "-"; }).join(" ");
  }

  // 정간 하나. activeAt0 = 정간 머리에 울리고 있는 것(앞에서 이어진 음·쉼, 없으면 null).
  //   onsets = [{ t(0~35), ev }]  · prefRows = 같은 칸 수면 고를 행 수(점4분음표 정간=3, 그 밖=2)
  function writeCell(activeAt0, onsets, prefRows) {
    const head = onsets.length && onsets[0].t === 0;
    if (!onsets.length || (onsets.length === 1 && head)) {
      const ev = head ? onsets[0].ev : activeAt0;
      const text = !ev ? REST : head ? tokenOf(ev) : "";
      return { text: text, lyric: head && ev.lyric ? ev.lyric : "", moved: 0, lost: 0 };
    }
    let best = null;
    STRUCTS.forEach(function (st) {
      if (st.rows === 1) return;
      const f = fit(st, onsets);
      const rd = render(st, f);
      const c = cost(st, f, rd, prefRows);
      if (!best || c < best.c) best = { c: c, f: f, rd: rd };
    });
    return {
      text: best.rd.rows.map(function (r) { return r.join(""); }).join(" "),
      lyric: lyricText(best.rd.lyRows),
      moved: best.f.moved, lost: best.f.lost
    };
  }

  // 각 하나. events = [{ s, e(눈금, 각 머리부터), kind:"note"|"rest", name, lyric, cont? }] — 겹치지 않고 차례대로.
  // beats = 이 각의 정간 수. → { cells:[글자], lyrics:[글자], moved, lost }
  function writeGak(events, beats, prefRows) {
    // 마디를 묶고 남은 마지막 각의 빈 부분도 한 번의 쉼으로 처리한다.
    const last = events[events.length - 1], end = beats * Q;
    if (!last || last.e < end) {
      events = last && last.kind === "rest"
        ? events.slice(0, -1).concat(Object.assign({}, last, { e: end }))
        : events.concat({ s: last ? last.e : 0, e: end, kind: "rest" });
    }
    const cells = [], lyrics = [];
    let moved = 0, lost = 0;
    for (let c = 0; c < beats; c++) {
      const lo = c * Q, hi = lo + Q;
      // 앞 각에서 붙임줄로 이어 온 조각(cont)은 각 머리에 있어도 새로 치는 자리가 아니다
      const carried = function (ev) { return ev.cont && ev.s === lo; };
      const cont = events.find(function (ev) { return (ev.s < lo || carried(ev)) && ev.e > lo; }) || null;
      const onsets = events.filter(function (ev) { return ev.s >= lo && ev.s < hi && !carried(ev); })
        .map(function (ev) { return { t: ev.s - lo, ev: ev }; });
      const w = writeCell(cont, onsets, prefRows);
      cells.push(w.text); lyrics.push(w.lyric);
      moved += w.moved; lost += w.lost;
    }
    return { cells: cells, lyrics: lyrics, moved: moved, lost: lost };
  }

  const api = { Q: Q, REST: REST, writeGak: writeGak, writeCell: writeCell, STRUCTS: STRUCTS };
  root.JGB_MXL_CELL = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
