// 오선보 가져오기 ⑤ — convert(): 읽은 악보를 정간보 문서로 엮는다. analyze()와 도움 셈은 js/mxl-import.js.
//
// 문서 꼴은 app.js collectState가 내는 v2 그대로다(applyState가 없는 칸은 기본값으로 채운다):
//   { v:2, controls:{ beats, gakBeats, gakCount, title, subtitle, hwangPitch, staffUnit, scoreView,
//     tempoBpm, tempoBpmGak, joPreset, wantJangdan }, jangdan:"", parts:[…], activePart:0, gakUserSet:true }
// 선율·곁줄 글자는 '각 = 줄바꿈, 정간 = " | "'(빈 정간도 " | " 꼴 — "||"는 옛 각 구분이다).
(function (root) {
  "use strict";

  const S = root.JGB_MXL_SCORE, P = root.JGB_MXL_PITCH, CELL = root.JGB_MXL_CELL, LINE = root.JGB_MXL_LINE;
  const CORE = root.JGB_MXL_IMPORT_CORE;
  const EPS = 1e-6;

  // 경고 모음 — 같은 각·파트·문구는 한 번만(개수는 문구에 담는다)
  function makeWarnings() {
    const list = [], seen = {};
    return {
      add: function (measure, part, msg) {
        const key = measure + "\u0001" + part + "\u0001" + msg;
        if (seen[key]) return;
        seen[key] = true;
        list.push({ measure: measure, part: part, msg: msg });
      },
      list: list
    };
  }

  function normOpts(opts) {
    const o = opts || {}, per = Number(o.measuresPerGak);
    return {
      pitchMode: o.pitchMode === "absolute" ? "absolute" : "scale",
      scale: Array.isArray(o.scale) && o.scale.length ? o.scale.slice() : null,
      hwangMidi: CORE.HWANG_OPTIONS.indexOf(Number(o.hwangMidi)) >= 0 ? Number(o.hwangMidi) : null,
      hwangAsked: o.hwangMidi,
      beatUnit: CORE.UNITS[o.beatUnit] ? o.beatUnit : null,
      partIds: Array.isArray(o.partIds) ? o.partIds.slice() : null,
      lyrics: o.lyricsToGyeotjul !== false,
      per: per === 0.5 || (Number.isInteger(per) && per >= 1 && per <= CORE.BEATS_MAX) ? per : 1,
      byBar: o.barMode === "daegang" && per >= 2,
      pickupMode: o.pickupMode === "pad" ? "pad" : "short",
      daegang: typeof o.daegang === "string" ? o.daegang.trim() : "",
      jangdan: typeof o.jangdan === "string" ? o.jangdan.trim() : "",
      instrument: typeof o.instrument === "string" && /^[가-힣A-Za-z]{1,12}$/.test(o.instrument) ? o.instrument : "all"
    };
  }

  // 곁줄에 넣을 가사 — 곁줄 문법을 깨는 글자(공백·| ·괄호)는 걷는다
  function cleanLyric(t) {
    return t ? String(t).replace(/[\s|{}\[\]()<>-]/g, "") : "";
  }

  // 마디 단위 알림 — 번호는 그 마디가 든 각 번호로 적는다(한 각 = 1마디면 같은 수)
  function layoutWarnings(layout, w, unitName, gakOf) {
    layout.forEach(function (L, mi) {
      const g = gakOf[mi] + 1;
      if (L.info.pickup) {
        w.add(g, "", L.off > EPS ? "못갖춘마디 — 앞을 쉼표로 채워 " + L.beats + "정간 각으로 적었습니다."
          : "못갖춘마디 — 짧은 첫 각(" + L.beats + "정간)으로 적었습니다.");
      }
      else if (L.pad > EPS) w.add(g, "", "마디 길이가 정간(" + unitName + ")으로 나눠떨어지지 않아 뒤를 쉼표로 채웠습니다.");
      if (L.info.content > L.info.nominal + EPS && !L.info.pickup) {
        w.add(g, "", "마디 안 음표 길이가 박자표보다 깁니다 — 음표 길이를 따랐습니다.");
      }
      if (L.beats > CORE.BEATS_MAX) w.add(g, "", "한 각이 " + L.beats + "정간으로 앱의 한도(64)를 넘습니다. 정간 단위를 더 길게 고르십시오.");
    });
  }

  function lineWarnings(lines, layout, w, label, gakOf) {
    let others = 0;
    lines.forEach(function (ln, mi) {
      if (!ln || mi >= layout.length) return;
      const g = gakOf[mi] + 1;
      if (ln.graces) w.add(g, label, "꾸밈음 " + ln.graces + "개를 뺐습니다(시김새로 바꾸지 않습니다).");
      if (ln.chords) w.add(g, label, "화음 " + ln.chords + "곳에서 맨 위 음만 남겼습니다.");
      others += ln.others;
    });
    if (others) w.add(1, label, "다른 성부·보표의 음 " + others + "개는 옮기지 않았습니다(가장 위 보표의 주 성부만 옮깁니다).");
  }

  // 각 하나의 조각들 → 정간 글자. 율명 바꿈에서 생긴 일도 센다.
  function gakText(list, gi, ctx) {
    let snapped = 0, folded = 0;
    const events = list.map(function (ev) {
      if (ev.rest) return { s: ev.s, e: ev.e, kind: "rest", cont: ev.cont };
      const y = ctx.plan.map(ev.midi);
      if (y.snapped) snapped++;
      if (y.folded) folded++;
      return { s: ev.s, e: ev.e, kind: "note", name: y.name, cont: ev.cont,
               lyric: ctx.lyrics ? cleanLyric(ev.lyric) : "" };
    });
    const w = CELL.writeGak(events, ctx.gaks[gi].beats, ctx.prefRows);
    const g = gi + 1;
    if (snapped) ctx.w.add(g, ctx.label, "고른 음계 밖의 음 " + snapped + "개를 가장 가까운 율명으로 적었습니다.");
    if (folded) ctx.w.add(g, ctx.label, "적을 수 있는 음역(하배~중청) 밖의 음 " + folded + "개를 옥타브를 옮겨 적었습니다.");
    if (w.moved) ctx.w.add(g, ctx.label, "정간 나눔으로 적을 수 없는 리듬 " + w.moved + "곳을 가장 가까운 자리로 옮겼습니다.");
    if (w.lost) ctx.w.add(g, ctx.label, "너무 짧아 적을 수 없는 음 " + w.lost + "개를 뺐습니다.");
    return w;
  }

  function convertPart(part, idx, ctx) {
    const label = part.name || part.id || ("파트 " + (idx + 1));
    const pick = LINE.pickVoice(part);
    const lines = part.measures.map(function (m) { return LINE.measureLine(m, pick); });
    lineWarnings(lines, ctx.layout, ctx.w, label, ctx.gakOf);
    const evs = LINE.timeline(lines, ctx.layout);
    const sl = LINE.slice(evs, ctx.gaks, ctx.unit.q, CELL.Q);
    const pctx = Object.assign({}, ctx, { label: label });
    const gaks = sl.gaks.map(function (list, gi) {
      if (sl.moved[gi]) ctx.w.add(gi + 1, label, "정간 눈금에서 벗어난 리듬 " + sl.moved[gi] + "곳을 가장 가까운 자리로 옮겼습니다.");
      if (sl.lost[gi]) ctx.w.add(gi + 1, label, "너무 짧아 적을 수 없는 음 " + sl.lost[gi] + "개를 뺐습니다.");
      if (sl.ties[gi]) ctx.w.add(gi + 1, label, "붙임줄이 각 경계를 넘습니다 — 편집기는 각이 바뀌면 소리를 끊습니다(이음으로 적었습니다).");
      return gakText(list, gi, pctx);
    });
    // 붙임줄은 한 소리로 이어도 각 음표에 별도 가사가 있을 수 있다.
    // 그 경우에만 가사 위치를 원래 음표 기준으로 다시 구하고 선율은 그대로 둔다.
    if (ctx.lyrics && lines.some(ln => ln.notes.some(n => n.tieStop && n.lyric))) {
      const syllables = lines.map(ln => ({
        notes: ln.notes.map(n => n.lyric && n.tieStop ? Object.assign({}, n, { tieStop: false }) : n)
      }));
      const timed = LINE.timeline(syllables, ctx.layout);
      LINE.slice(timed, ctx.gaks, ctx.unit.q, CELL.Q).gaks.forEach((list, gi) => {
        const items = list.map(ev => ({
          s: ev.s, e: ev.e, kind: ev.rest ? "rest" : "note", cont: ev.cont,
          name: ev.rest ? "" : ctx.plan.map(ev.midi).name, lyric: cleanLyric(ev.lyric)
        }));
        gaks[gi].lyrics = CELL.writeGak(items, ctx.gaks[gi].beats, ctx.prefRows).lyrics;
      });
    }
    const lyrics = gaks.some(function (g) { return g.lyrics.some(Boolean); })
      ? gaks.map(function (g) { return g.lyrics.join(" | "); }).join("\n") : "";
    return { id: idx + 1, name: part.name || "", abbr: "", instrument: ctx.instrument, muted: false,
             melody: gaks.map(function (g) { return g.cells.join(" | "); }).join("\n"),
             lyrics: lyrics, cellStyles: {} };
  }

  // 각별 정간 수 — 가장 흔한 길이를 기본(#beats)으로, 나머지만 '각 번호:정간 수'로.
  // 못갖춘마디는 세지 않고, 같은 수면 앞에 먼저 나온 길이를 기본으로 한다.
  function beatsControls(layout) {
    const cnt = {}, first = {};
    layout.forEach(function (L, i) {
      if (L.info.pickup && layout.length > 1) return;
      cnt[L.beats] = (cnt[L.beats] || 0) + 1;
      if (!(L.beats in first)) first[L.beats] = i;
    });
    const def = Number(Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || first[a] - first[b]; })[0]);
    const extra = layout.map(function (L, i) { return L.beats !== def ? (i + 1) + ":" + L.beats : null; })
      .filter(Boolean).join(", ");
    return { beats: String(def), gakBeats: extra };
  }

  function tempoOf(score, unit) {
    if (!score.tempo) return null;
    return String(Math.max(20, Math.min(240, Math.round(score.tempo / unit.q))));
  }

  // 대강·장단 — 비우면 편집기의 정간 수별 기본 대강(편집기가 정간 수를 바꿀 때 채우는 그 값).
  // 장단 줄은 정간 수가 기본 각과 같을 때만 싣는다(아니면 편집기에서 칸이 잘린다).
  function frameOf(beats, o, w) {
    const preset = CORE.DAEGANG_PRESET[beats] || "";
    let daegang = preset, auto = true;
    if (o.daegang) {
      if (CORE.daegangCheck(o.daegang, beats).ok) { daegang = o.daegang; auto = daegang === preset; }
      else w.add(1, "", "대강 분절의 합이 한 각의 정간 수(" + beats + ")와 달라 기본 대강을 썼습니다.");
    }
    const cells = o.jangdan ? o.jangdan.split("|").length : 0;
    const jangdan = cells === beats ? o.jangdan : "";
    if (o.jangdan && !jangdan) w.add(1, "", "장단의 정간 수(" + cells + ")가 한 각(" + beats + "정간)과 달라 장단을 싣지 않았습니다.");
    return { daegang: daegang, daegangAuto: auto ? daegang : "", jangdan: jangdan };
  }

  // 정간 수가 같아도 원래 마디선이 4·4·4·4이면 16정간 기본값(11·5)을 쓰지 않는다.
  // 편집기는 각의 길이별로 한 가지 대강을 저장한다.
  function barGroups(gaks, ctx, beats) {
    const byLength = new Map();
    gaks.forEach((g, i) => {
      const sizes = g.ms.map(mi => ctx.layout[mi].beats);
      if (g.info.pickup && g.padded) {
        const size = Math.round(g.info.nominal / ctx.unit.q);
        if (size && g.beats % size === 0) sizes.splice(0, 1, ...Array(g.beats / size).fill(size));
      }
      for (let j = 0; j < g.filled; j++) sizes.push(sizes[sizes.length - 1]);
      const pattern = sizes.join(" ");
      if (!byLength.has(g.beats)) byLength.set(g.beats, pattern);
      else if (byLength.get(g.beats) !== pattern) {
        ctx.w.add(i + 1, "", "같은 길이의 각에 서로 다른 마디 구성이 있어 첫 번째 구성을 적용했습니다.");
      }
    });
    const main = byLength.get(beats);
    byLength.delete(beats);
    return [main, ...Array.from(byLength, ([n, pattern]) => n + ": " + pattern)].join(", ");
  }

  function buildDoc(score, parts, layout, ctx, o) {
    const bc = beatsControls(layout);
    const frame = o.byBar ? Object.assign({}, o, { daegang: barGroups(layout, ctx, Number(bc.beats)) }) : o;
    const fr = frameOf(Number(bc.beats), frame, ctx.w);
    const controls = {
      beats: bc.beats, gakBeats: bc.gakBeats, gakCount: String(layout.length), daegang: fr.daegang,
      title: score.title || "", subtitle: score.subtitle || "",
      hwangPitch: String(ctx.plan.hwang), staffUnit: ctx.unit.id,
      staffBar: o.byBar ? "daegang" : "auto",
      scoreView: parts.length > 1, wantJangdan: !!fr.jangdan,
      joPreset: (ctx.plan.mode === "scale" && P.presetIdOf(ctx.plan.scale)) || "all"
    };
    const bpm = tempoOf(score, ctx.unit);
    if (bpm) { controls.tempoBpm = bpm; controls.tempoBpmGak = bpm; }
    return { v: 2, controls: controls, jangdan: fr.jangdan, daegangAuto: fr.daegangAuto, parts: parts, activePart: 0, gakUserSet: true,
             customTexts: [], gakNames: {}, gakNameOffs: {} };
  }

  function convert(xml, opts) {
    const o = normOpts(opts);
    const score = S.readScore(xml);
    const w = makeWarnings();
    const parts = CORE.selectedParts(score, o.partIds);
    score.parts.filter(function (p) { return p.perc; })
      .forEach(function (p) { w.add(1, p.name || p.id, "음높이가 없는 타악 파트라 옮기지 않았습니다."); });
    if (!parts.length) throw new Error("옮길 수 있는 파트가 없습니다.");
    if (o.hwangAsked != null && o.hwangMidi == null) {
      w.add(1, "", "황종 음높이는 E♭4(63)·C4(60)만 쓸 수 있어 E♭4로 두었습니다.");
    }
    if (score.repeats) w.add(1, "", "도돌이표·반복 괄호는 펼치지 않고 적힌 차례대로 옮겼습니다.");
    const unitKey = o.beatUnit || CORE.unitFor(parts[0].measures[0] && parts[0].measures[0].time);
    const unit = CORE.UNITS[unitKey];
    const layout = CORE.layoutOf(CORE.measureLens(parts), unit.q,
      o.pickupMode === "pad" ? CORE.pickupPadder(o.per) : null);
    const gaks = CORE.groupGaks(layout, o.per, unit.q);
    const gakOf = CORE.gakOfMeasure(gaks);
    layoutWarnings(layout, w, { quarter: "4분음표", "dotted-quarter": "점4분음표", eighth: "8분음표" }[unitKey], gakOf);
    if (gaks.some(function (G) { return G.unsplit; })) {
      w.add(1, "", "정간 수가 홀수인 마디는 반으로 가를 수 없어 한 마디를 한 각으로 적었습니다.");
    }
    const plan = P.makePlan(CORE.allMidis(parts),
      { pitchMode: o.pitchMode, scale: o.scale, hwangMidi: o.hwangMidi || 63 });
    const ctx = { w: w, layout: layout, gaks: gaks, gakOf: gakOf, unit: unit, plan: plan, lyrics: o.lyrics,
                  instrument: o.instrument,
                  prefRows: unit.id === "dotted" ? 3 : 2 };
    const outParts = parts.map(function (p, i) { return convertPart(p, i, ctx); });
    const doc = buildDoc(score, outParts, gaks, ctx, o);
    return { doc: doc, warnings: w.list, transpose: plan.transpose, beatUnit: unitKey };
  }

  root.JGB_MXL_IMPORT = Object.assign(root.JGB_MXL_IMPORT || {}, { convert: convert });
  if (typeof module !== "undefined" && module.exports) module.exports = root.JGB_MXL_IMPORT;
})(typeof window !== "undefined" ? window : globalThis);
