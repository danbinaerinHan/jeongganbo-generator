// 감상 도구의 시간 셈 — 음원 시각(초) ↔ 정간보 자리(각·정간).
// DOM을 안 보는 순수 함수만 둔다(브라우저는 window.JGB_LISTEN_SYNC, Node 검사는 module.exports).
//
// 자리는 '정간을 한 줄로 편 번호'(beat, 0부터)로 셈한다. 각마다 정간 수가 다를 수 있어(#gakBeats)
// 각 번호로 바로 보간하면 짧은 각에서 하이라이트가 빨라진다.
//
// 각별 정간 수 문법은 편집기(app.js '각별 정간 수' 절 · beatsAt)와 같다: 기본 #beats 하나에
// 다른 각만 "1:5, 16:11"(1부터 센 각 번호:정간 수). 편집기는 이 파일을 안 싣는 별개 페이지라
// 여기 한 벌을 따로 둔다 — 문법이 바뀌면 함께 고칠 것.
(function (root) {
  "use strict";

  function gakBeatsOf(doc) {
    const c = (doc && doc.controls) || {};
    const parts = (doc && doc.parts) || [];
    const lines = parts.length ? parts.map(function (p) { return String(p.melody || "").split("\n").length; }) : [0];
    const count = Math.max(Number(c.gakCount) || 0, Math.max.apply(null, lines));
    const def = Math.max(1, parseInt(c.beats, 10) || 1);
    const out = new Array(count).fill(def);
    String(c.gakBeats || "").split(/[,\s]+/).forEach(function (tok) {
      const m = /^(\d+):(\d+)$/.exec(tok.trim());
      if (!m) return;
      const gi = Number(m[1]) - 1, n = Number(m[2]);
      if (gi >= 0 && gi < count && n > 0) out[gi] = n;
    });
    return out;
  }

  // 각 g가 시작하는 한 줄 번호. starts[count] = 곡 전체 정간 수
  function gakStarts(beats) {
    const s = [0];
    for (let i = 0; i < beats.length; i++) s.push(s[i] + beats[i]);
    return s;
  }

  function spotAtBeat(pos, beats, starts) {
    const total = starts[starts.length - 1];
    if (!(pos >= 0) || pos >= total) return null;
    let g = 0;
    while (g + 1 < beats.length && starts[g + 1] <= pos) g++;
    return { gak: g, cell: Math.min(beats[g] - 1, Math.floor(pos - starts[g])) };
  }

  // anchors: [{ t, gak, cell?, end? }] — 각 시작 또는 각 안의 정간. 이웃끼리 직선으로 잇는다.
  // end에서 다음 시작 전까지는 비운다. 같은 시각에 끝과 시작을 차례로 두면 즉시 반복·이동한다.
  // 끝 표시가 없는 수동 맞춤은 마지막 구간의 빠르기로 이어 간다.
  // 하나뿐이면 fallbackRate(초당 정간)로 이어 간다.
  // posAt은 그 시각의 자리를 '곡 전체를 한 줄로 편 정간 번호'(소수)로 준다 — 재생 막대가 칸 안에서
  // 매끄럽게 내려가려면 몇째 정간인가뿐 아니라 그 정간의 어디쯤인가가 필요하다. 맞춤 앞이면 null.
  function posAt(t, anchors, beats, fallbackRate) {
    const starts = gakStarts(beats);
    const a = (anchors || []).slice().sort(function (x, y) { return x.t - y.t; });
    if (!a.length || t < a[0].t) return null;
    const B = function (k) { return starts[Math.min(a[k].gak, beats.length)] + (a[k].cell || 0); };
    let i = 0;
    while (i + 1 < a.length && a[i + 1].t <= t) i++;
    if (a[i].end) return null;
    let rate;
    if (i + 1 < a.length) rate = (B(i + 1) - B(i)) / (a[i + 1].t - a[i].t);
    else if (a.length >= 2) rate = (B(i) - B(i - 1)) / (a[i].t - a[i - 1].t);
    else rate = fallbackRate || 0;
    if (!(rate > 0)) return B(i);
    return B(i) + (t - a[i].t) * rate;
  }
  function spotAt(t, anchors, beats, fallbackRate) {
    const pos = posAt(t, anchors, beats, fallbackRate);
    return pos == null ? null : spotAtBeat(pos, beats, gakStarts(beats));
  }
  // 한 줄 정간 번호(소수) → { gak, cell, frac } — frac은 그 정간 안에서 내려온 몫(0~1)
  function spotOfPos(pos, beats) {
    const starts = gakStarts(beats);
    const sp = spotAtBeat(pos, beats, starts);
    if (!sp) return null;
    sp.frac = Math.max(0, Math.min(1, pos - starts[sp.gak] - sp.cell));
    return sp;
  }

  // 원본 길이를 사용하는 개발 서버와 감상 길이를 제공하는 공개 서버에서 같은 구간을 쓴다.
  function forListening(song) {
    const r = root.JGB_LISTEN_TIMING && root.JGB_LISTEN_TIMING[song.num];
    if (!r || !r.firstEnd || song.score !== r.name || !Number.isFinite(song.duration) ||
        (song.duration !== r.firstEnd && Math.abs(song.duration - r.duration) > 0.1)) return song;
    return { ...song, duration: r.firstEnd, firstOnly: true };
  }

  // 녹음별 맞춤은 장이 빠지거나 다른 장의 반복 횟수가 달라도 그 녹음 안의 시계만 쓴다.
  function recordingAnchors(song, beats) {
    const r = root.JGB_LISTEN_TIMING && root.JGB_LISTEN_TIMING[song.num];
    if (!r || song.score !== r.name || beats.length !== r.size || !Number.isFinite(song.duration)) return null;
    const firstOnly = song.duration === r.firstEnd;
    if (!firstOnly && Math.abs(song.duration - r.duration) > 0.1) return null;
    const starts = gakStarts(beats);
    if (starts[r.to] - starts[r.from] !== r.cells) return null;
    const points = r.points || [[0, 0], [r.cells, r.cells]];
    const period = r.period || points[points.length - 1][0] * r.unit;
    const anchors = [];
    const count = firstOnly ? 1 : r.count;
    for (let k = 0; k < count; k++) {
      points.forEach(function ([pulse, cell], i) {
        const pos = starts[r.from] + cell;
        const spot = spotAtBeat(pos, beats, starts);
        // 반복 경계에서 서로 다른 계산 경로의 부동소수점 오차를 없앤다.
        const t = Math.round((r.start + k * period + pulse * r.unit) * 1e6) / 1e6;
        const a = { t: t, gak: spot ? spot.gak : beats.length };
        if (spot && spot.cell) a.cell = spot.cell;
        if (i === points.length - 1 || points[i + 1][0] === pulse) {
          a.end = true;
          a.t = Math.min(a.t, song.duration);
        }
        anchors.push(a);
      });
    }
    return anchors;
  }

  // 한 구간의 시작 각에서는 직전에 연주한 구간의 끝을 본다.
  // 반복 전주에는 다음 구간의 첫 각을, 마지막 여운에는 끝난 구간의 마지막 각을 표시한다.
  function prevGak(t, gak, anchors) {
    let start = 0;
    for (let i = 0; i + 1 < anchors.length && anchors[i].t <= t; i++) {
      if (anchors[i].end) start = i + 1;
    }
    if (!anchors.length || gak > anchors[start].gak) return gak - 1;
    if (!start) return -1;
    const end = anchors[start - 1];
    return end.gak - (end.cell > 0 ? 0 : 1);
  }

  // 현재 구간의 마지막 각에서는 실제 다음 연주를 예고한다. -1은 다음 각이 없다는 뜻.
  function nextGak(t, gak, anchors) {
    const i = anchors.findIndex(function (a) { return a.end && a.t > t; });
    if (i < 0 || gak + 1 < anchors[i].gak) return gak + 1;
    return anchors[i + 1] ? anchors[i + 1].gak : -1;
  }

  // 녹음별 자료가 없으면 같은 정간보를 나눠 가진 음원들(장 단위로 나뉜 녹음)이
  // 곡의 각을 **길이 비례**로 나눠 가졌다고 본다. songs = 같은 정간보의 음원들(번호 차례),
  // 반환 = 이 음원의 [{t:0, gak:처음}, {t:길이, gak:끝}]. 빠진 장이 있으면 어긋난다 — 짐작일 뿐이다.
  function guessAnchors(song, siblings, beats) {
    const known = recordingAnchors(song, beats);
    if (known) return known;
    const list = siblings.slice().sort(function (x, y) { return x.num < y.num ? -1 : 1; });
    const total = list.reduce(function (s, x) { return s + (x.duration || 0); }, 0);
    if (!(total > 0)) return [];
    const starts = gakStarts(beats), all = starts[starts.length - 1];
    let before = 0;
    for (const x of list) { if (x.num === song.num) break; before += x.duration || 0; }
    const toGak = function (sec) {
      const pos = all * sec / total;
      let g = 0;
      while (g + 1 < starts.length && starts[g + 1] <= pos + 1e-9) g++;
      return g;
    };
    const g0 = toGak(before), g1 = Math.max(g0 + 1, toGak(before + song.duration));
    return [{ t: 0, gak: g0 }, { t: song.duration, gak: Math.min(g1, beats.length) }];
  }

  const api = { forListening: forListening, gakBeatsOf: gakBeatsOf, gakStarts: gakStarts, spotAt: spotAt, posAt: posAt, spotOfPos: spotOfPos,
    guessAnchors: guessAnchors, nextGak: nextGak, prevGak: prevGak };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.JGB_LISTEN_SYNC = api;
})(this);
