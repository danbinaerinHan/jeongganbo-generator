// 오선보 가져오기 — MusicXML → 정간보 문서(.jgb.json, v2 parts[]).
//
// 앱의 오선보 내보내기(app.js buildStaffScores → js/musicxml.js)를 **거꾸로** 따른다:
//   마디를 대강 또는 각에 대응 · 정간 하나 = 4분음표·점4분음표·8분음표 중 하나
//   · 박자가 다른 마디는 각별 정간 수(gakBeats, '1:5, 16:11' 꼴) · 여러 파트는 parts[] + 총보.
// app.js를 한 줄도 안 본다 — staff-import.html(편집기와 별개 페이지)과 Node 검사가 같은 코드를 쓴다.
//
//   JGB_MXL_IMPORT.analyze(xml) → { parts, measures, timeSigs, keyFifths, lowestMidi, highestMidi,
//                                   suggestedHwangMidi, suggestedBeatUnit, scaleFits }
//   JGB_MXL_IMPORT.convert(xml, opts) → { doc, warnings:[{ measure, part, msg }] }
//     opts = { pitchMode:"scale"|"absolute", scale:[율명 5], hwangMidi, beatUnit, partIds, lyricsToGyeotjul }
//
// 실리는 차례(브라우저): mxl-import-xml → -score → -pitch → -cell → -line → mxl-import.
(function (root) {
  "use strict";

  const S = root.JGB_MXL_SCORE, P = root.JGB_MXL_PITCH, CELL = root.JGB_MXL_CELL, LINE = root.JGB_MXL_LINE;
  const UNITS = { quarter: { q: 1, id: "plain" }, "dotted-quarter": { q: 1.5, id: "dotted" },
                  eighth: { q: 0.5, id: "eighth" } };
  const HWANG_OPTIONS = [63, 60];   // editor.html #hwangPitch에 있는 값(E♭4 · C4)
  const EPS = 1e-6;
  const BEATS_MAX = 64;             // app.js parseGakBeats·#beats의 한도

  // 박자표 → 정간 하나로 알맞은 음표. 겹박자(6/8·9/8·12/8)는 점4분음표, x/4·x/2는 4분음표,
  // 그 밖의 /8·/16(5/8·7/8 등)은 8분음표.
  function unitFor(time) {
    if (!time) return "quarter";
    if (time.type === 8 && time.beats % 3 === 0 && time.beats > 3) return "dotted-quarter";
    if (time.type <= 4) return "quarter";
    return "eighth";
  }

  function selectedParts(score, ids) {
    const want = Array.isArray(ids) && ids.length ? ids : null;
    return score.parts.filter(function (p) { return !p.perc && (!want || want.indexOf(p.id) >= 0); });
  }

  // 마디마다 길이(4분음표 단위) — 파트를 통틀어 정한다(각은 모든 파트가 함께 쓴다)
  function measureLens(parts) {
    const n = Math.max.apply(null, parts.map(function (p) { return p.measures.length; }));
    const out = [];
    for (let i = 0; i < n; i++) {
      const ms = parts.map(function (p) { return p.measures[i]; }).filter(Boolean);
      const nominal = ms.length ? ms[0].nominal : 4;
      const content = Math.max.apply(null, ms.map(function (m) { return m.content; }).concat([0]));
      const pickup = ms.some(function (m) { return m.implicit; }) || (i === 0 && content > EPS && content < nominal - EPS);
      out.push({ nominal: nominal, content: content, pickup: pickup,
                 len: pickup && content > EPS ? content : Math.max(nominal, content) });
    }
    return out;
  }

  // 마디 배치 — 길이가 정간으로 안 떨어지면 정간 하나를 채워 늘린다(못갖춘마디는 앞, 그 밖은 뒤).
  // padTo(L) = 못갖춘마디를 '쉼표로 채운 온 각'으로 적을 때 채울 길이(없으면 짧은 첫 각 — 내용 길이 그대로).
  function layoutOf(lens, jgQ, padTo) {
    let at = 0;
    return lens.map(function (L) {
      const padded = !!(L.pickup && padTo);
      const len0 = padded ? Math.max(L.len, padTo(L)) : L.len;
      const beats = Math.max(1, Math.ceil(len0 / jgQ - EPS));
      const len = beats * jgQ;
      const item = { at: at, len: len, beats: beats, off: L.pickup ? len - L.len : 0, pad: len - L.len, info: L };
      if (padded) item.padded = true;
      at += item.len;
      return item;
    });
  }

  // 못갖춘마디를 온 각으로 채울 때의 길이 — 한 각(= per 마디)의 배수 가운데 내용이 드는 가장 짧은 것
  function pickupPadder(per) {
    return function (L) {
      const g = L.nominal * per;
      return g * Math.max(1, Math.ceil(L.len / g - EPS));
    };
  }

  function piece(L, at, len, jgQ, first, mi) {
    const info = first ? L.info : Object.assign({}, L.info, { pickup: false });
    return Object.assign({}, L, { at: at, len: len, beats: Math.round(len / jgQ),
                                  off: first ? Math.max(0, L.off - (at - L.at)) : 0, info: info, ms: [mi] });
  }

  // ½ — 마디를 반으로 가른다. 정간 수가 홀수인 마디·짧은 못갖춘마디는 통째로 한 각(unsplit).
  function halves(ml, jgQ) {
    const out = [];
    ml.forEach(function (L, mi) {
      const h = L.padded ? L.info.nominal / 2 : L.len / 2;
      const n = Math.round(L.len / h);
      const ok = (!L.info.pickup || L.padded) && Math.abs(h / jgQ - Math.round(h / jgQ)) < EPS && n >= 1;
      if (!ok) { out.push(Object.assign({}, L, { ms: [mi], unsplit: !L.info.pickup })); return; }
      for (let k = 0; k < n; k++) out.push(piece(L, L.at + k * h, h, jgQ, k === 0, mi));
    });
    return out;
  }

  // 지정한 수만큼 마디를 묶는다. 못갖춘마디는 늘 제 각이고, 끝의 모자란 묶음은 쉼표로 채운다.
  function bundles(ml, per, jgQ) {
    const out = [];
    let i = 0;
    if (ml[0] && ml[0].info.pickup) { out.push(Object.assign({}, ml[0], { ms: [0] })); i = 1; }
    for (; i < ml.length; i += per) {
      const g = ml.slice(i, i + per);
      const lack = per - g.length;
      const fill = lack * g[g.length - 1].len;
      const len = g.reduce(function (a, L) { return a + L.len; }, 0) + fill;
      out.push({ at: g[0].at, len: len, beats: Math.round(len / jgQ), off: 0, pad: fill, filled: lack,
                 info: Object.assign({}, g[0].info, { pickup: false }),
                 ms: g.map(function (_, k) { return i + k; }) });
    }
    return out;
  }

  // 마디 배치 → 각 배치. per = 한 각에 드는 마디 수(0.5 또는 양의 정수). 1이면 마디 = 각 그대로.
  // 각마다 ms = 그 각에 든 마디 번호들(마디 단위 알림을 각 번호로 옮길 때 쓴다).
  function groupGaks(ml, per, jgQ) {
    if (per === 0.5) return halves(ml, jgQ);
    if (Number.isInteger(per) && per >= 2 && per <= BEATS_MAX) return bundles(ml, per, jgQ);
    return ml.map(function (L, i) { return Object.assign({}, L, { ms: [i] }); });
  }

  // 마디 번호(0부터) → 그 마디가 시작하는 각 번호(0부터)
  function gakOfMeasure(gl) {
    const m = {};
    gl.forEach(function (G, gi) { G.ms.forEach(function (mi) { if (!(mi in m)) m[mi] = gi; }); });
    return m;
  }

  // 대강 — 편집기 #daegang과 같은 문법('3 3 3 3' · '3,3,3,3' · '… , 5: 3 2'). 기본 각 몫의 합만 잰다.
  // 편집기(app.js)의 DAEGANG_PRESET과 같아야 한다 — tools/check-staff-input.mjs가 대조한다.
  const DAEGANG_PRESET = { 8: "", 10: "3 2 2 3", 12: "3 3 3 3", 16: "11 5", 20: "6 4 4 6" };
  function daegangCheck(text, beats) {
    const def = String(text || "").split(",").filter(function (s) { return !/^\s*\d+\s*:/.test(s); }).join(" ");
    const nums = (def.match(/\d+/g) || []).map(Number);
    const sum = nums.reduce(function (a, b) { return a + b; }, 0);
    return { nums: nums, sum: sum, ok: !nums.length || sum === beats };
  }

  function allMidis(parts) {
    const out = [];
    parts.forEach(function (p) {
      const pick = LINE.pickVoice(p);
      p.measures.forEach(function (m) {
        LINE.measureLine(m, pick).notes.forEach(function (n) { if (!n.rest) out.push(n.midi); });
      });
    });
    return out;
  }

  function suggestHwang(midis) {
    const score = function (h) {
      return midis.filter(function (m) { return P.yulName(m - h) != null; }).length;
    };
    return HWANG_OPTIONS.reduce(function (best, h) { return score(h) > score(best) ? h : best; }, HWANG_OPTIONS[0]);
  }

  function timeSigsOf(parts) {
    const out = [];
    (parts[0] ? parts[0].measures : []).forEach(function (m, i) {
      if (i === 0 || m.timeChanged) out.push({ measure: i + 1, beats: m.time.beats, type: m.time.type });
    });
    return out;
  }

  function analyze(xml) {
    const score = S.readScore(xml);
    const parts = selectedParts(score, null);
    const midis = allMidis(parts);
    const hwang = suggestHwang(midis);
    const first = score.parts[0].measures[0];
    const ml = parts.length ? measureLens(parts) : [];
    return {
      title: score.title, subtitle: score.subtitle,
      parts: score.parts.map(function (p) {
        return { id: p.id, name: p.name, staffCount: p.staffCount, percussion: p.perc };
      }),
      measures: Math.max.apply(null, score.parts.map(function (p) { return p.measures.length; })),
      pickup: ml.length > 1 && ml[0].pickup,
      timeSigs: timeSigsOf(score.parts),
      keyFifths: first ? first.fifths : 0,
      lowestMidi: midis.length ? Math.min.apply(null, midis) : null,
      highestMidi: midis.length ? Math.max.apply(null, midis) : null,
      noteCount: midis.length,
      suggestedHwangMidi: hwang,
      suggestedBeatUnit: unitFor(first && first.time),
      scaleFits: P.scaleFits(midis, 63)
    };
  }

  root.JGB_MXL_IMPORT_CORE = { UNITS: UNITS, HWANG_OPTIONS: HWANG_OPTIONS, BEATS_MAX: BEATS_MAX,
                               unitFor: unitFor, selectedParts: selectedParts, measureLens: measureLens, groupGaks: groupGaks,
    pickupPadder: pickupPadder, gakOfMeasure: gakOfMeasure, DAEGANG_PRESET: DAEGANG_PRESET, daegangCheck: daegangCheck,
                               layoutOf: layoutOf, allMidis: allMidis };
  const api = { analyze: analyze };
  root.JGB_MXL_IMPORT = Object.assign(root.JGB_MXL_IMPORT || {}, api);
  if (typeof module !== "undefined" && module.exports) module.exports = root.JGB_MXL_IMPORT;
})(typeof window !== "undefined" ? window : globalThis);
