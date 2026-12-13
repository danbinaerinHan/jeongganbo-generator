// 오선보 입력 — 모형을 MusicXML 4.0(partwise) 글로 적는다.
// js/staff-input-model.js · js/staff-input-layout.js 다음에 싣는다. 순수한 셈이다(DOM 없음).
//
// 마디 나눔은 layout이 이미 했으므로 여기서는 '적기'만 한다: 음높이·길이·붙임줄·셋잇단·
// 임시표·빔·가사. 음표마다 id를 붙여 두면 화면 조판기(Verovio)가 그 id를 그림의 <g id>로
// 그대로 옮긴다(2026-12-12 실측) — 그림에서 고른 음표를 짚을 때 그것을 쓴다.
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;
  const L = root.JGB_SI_LAYOUT;
  const ACC_NAME = Object.freeze({ "-2": "flat-flat", "-1": "flat", "0": "natural", "1": "sharp", "2": "double-sharp" });
  const FLAGS = Object.freeze({ eighth: 1, "16th": 2, "32nd": 3 });
  const CLEFS = Object.freeze({ treble: { sign: "G", line: 2 }, bass: { sign: "F", line: 4 } });

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // 빔을 묶는 박 — 겹박자(6/8·9/8·12/8)는 점4분음표, 2분 박자는 2분음표, 그 밖은 4분음표
  function beatTicks(time) {
    if (time.beatType === 8 && time.beats % 3 === 0) return M.DIV * 3 / 2;
    if (time.beatType === 2) return M.DIV * 2;
    return M.DIV;
  }

  // 마디 안 음표마다의 빔 값 배열([1겹, 2겹, …]). 쉼표가 끼면 끊기고, 셋잇단은 묶음끼리 잇는다.
  function measureBeams(items, time) {
    const beat = beatTicks(time);
    const keyOf = function (it) { return it.tuplet ? it.tuplet.group : "b" + Math.floor(it.off / beat); };
    const runs = [];
    let open = null;
    items.forEach(function (it, i) {
      const f = it.rest ? 0 : (FLAGS[it.type] || 0);
      if (!f) { open = null; return; }
      if (open && open.key === keyOf(it)) open.idx.push(i);
      else { open = { key: keyOf(it), idx: [i] }; runs.push(open); }
    });
    const beams = items.map(function () { return null; });
    runs.filter(function (r) { return r.idx.length > 1; }).forEach(function (r) {
      beamRun(r.idx.map(function (i) { return FLAGS[items[i].type]; }))
        .forEach(function (v, k) { beams[r.idx[k]] = v; });
    });
    return beams;
  }

  // 한 묶음의 겹별 빔 — 둘째 겹부터는 그만큼 짧은 음이 이어지는 자리에만, 혼자면 몽당빔
  function beamRun(flags) {
    const out = flags.map(function () { return []; });
    const deep = Math.max.apply(null, flags);
    for (let lv = 1; lv <= deep; lv++) {
      let i = 0;
      while (i < flags.length) {
        if (flags[i] < lv) { i++; continue; }
        let j = i;
        while (j + 1 < flags.length && flags[j + 1] >= lv) j++;
        for (let k = i; k <= j; k++) {
          out[k][lv - 1] = i === j ? (i > 0 ? "backward hook" : "forward hook")
            : k === i ? "begin" : k === j ? "end" : "continue";
        }
        i = j + 1;
      }
    }
    return out;
  }

  // 마디 안 임시표 — 조표·앞 음과 다를 때만 적는다. 붙임줄로 이어진 뒤 조각은 같은 마디면
  // 앞 조각이 이미 적었으니 저절로 빠지고, **마디를 넘어 이어진 조각엔 다시 적는다** — 화면
  // 조판기(Verovio 6.2)가 <alter>가 아니라 <accidental>로 음높이를 읽어서, 안 적으면 다른
  // 음으로 보고 붙임줄을 끊는다(2026-12-12 실측: 'ties left open').
  function measureAccidentals(items, fifths) {
    const state = {};
    return items.map(function (it) {
      if (it.rest) return null;
      // 상태는 음이름 하나로 든다(옥타브를 가리지 않는다) — 다른 옥타브의 같은 음이름에도
      // 제자리표를 적어 둔다. 조판기도 그렇게 읽어서, 옥타브별로 들면 G♯5 뒤의 G4를 G♯로 본다.
      const k = it.step;
      const cur = k in state ? state[k] : M.keyAlter(it.step, fifths);
      if (cur === it.alter) return null;
      state[k] = it.alter;
      return ACC_NAME[String(it.alter)];
    });
  }

  function pitchXml(it) {
    return "<pitch><step>" + it.step + "</step>" + (it.alter ? "<alter>" + it.alter + "</alter>" : "") +
           "<octave>" + it.octave + "</octave></pitch>";
  }

  function notationsXml(it) {
    const n = [];
    if (it.tieStop) n.push("<tied type=\"stop\"/>");
    if (it.tieStart) n.push("<tied type=\"start\"/>");
    if (it.tuplet && it.tuplet.start) n.push("<tuplet type=\"start\" bracket=\"yes\"/>");
    if (it.tuplet && it.tuplet.stop) n.push("<tuplet type=\"stop\"/>");
    return n.length ? "<notations>" + n.join("") + "</notations>" : "";
  }

  // <note> 안의 차례는 규격이 정한 대로: 음높이 → 길이 → 붙임 → 성부 → 꼴 → 점 → 임시표 → 잇단 → 빔 → 표기 → 가사
  function noteXml(it, acc, beams) {
    const x = ["<note id=\"" + esc(it.id) + "\">"];
    x.push(it.rest ? (it.measureRest ? "<rest measure=\"yes\"/>" : "<rest/>") : pitchXml(it));
    x.push("<duration>" + it.ticks + "</duration>");
    if (it.tieStop) x.push("<tie type=\"stop\"/>");
    if (it.tieStart) x.push("<tie type=\"start\"/>");
    x.push("<voice>1</voice>");
    if (!it.measureRest) x.push("<type>" + it.type + "</type>" + (it.dots ? "<dot/>" : ""));
    if (acc) x.push("<accidental>" + acc + "</accidental>");
    if (it.tuplet) x.push("<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>");
    (beams || []).forEach(function (v, i) { if (v) x.push("<beam number=\"" + (i + 1) + "\">" + v + "</beam>"); });
    x.push(notationsXml(it));
    if (it.lyric && !it.rest) {
      x.push("<lyric number=\"1\"><syllabic>single</syllabic><text>" + esc(it.lyric) + "</text></lyric>");
    }
    x.push("</note>");
    return x.join("");
  }

  // 빠르기 — 적힌 글은 그대로 글로 싣고, 20~300 사이 숫자가 있으면 재생 빠르기로도 싣는다
  function tempoXml(text) {
    const t = String(text || "").trim();
    if (!t) return "";
    const m = t.match(/(\d{2,3})(?!.*\d)/);
    const bpm = m ? Number(m[1]) : 0;
    const sound = bpm >= 20 && bpm <= 300 ? "<sound tempo=\"" + bpm + "\"/>" : "";
    return "<direction placement=\"above\"><direction-type><words>" + esc(t) +
           "</words></direction-type>" + sound + "</direction>";
  }

  function attributesXml(doc, part) {
    const c = CLEFS[part.clef] || CLEFS.treble;
    return "<attributes><divisions>" + M.DIV + "</divisions><key><fifths>" + doc.key + "</fifths></key>" +
           "<time><beats>" + doc.time.beats + "</beats><beat-type>" + doc.time.beatType + "</beat-type></time>" +
           "<clef><sign>" + c.sign + "</sign><line>" + c.line + "</line></clef></attributes>";
  }

  function measureXml(doc, part, items, mi) {
    const accs = measureAccidentals(items, doc.key);
    const beams = measureBeams(items, doc.time);
    const head = mi === 0 ? attributesXml(doc, part) + (part === doc.parts[0] ? tempoXml(doc.tempo) : "") : "";
    const notes = items.map(function (it, i) { return noteXml(it, accs[i], beams[i]); }).join("\n");
    return "<measure number=\"" + (mi + 1) + "\">" + head + "\n" + notes + "\n</measure>";
  }

  function headerXml(doc) {
    const title = String(doc.title || "").trim();
    const parts = doc.parts.map(function (p) {
      return "<score-part id=\"" + esc(p.id) + "\"><part-name>" + esc(p.name || p.id) + "</part-name></score-part>";
    }).join("");
    return (title ? "<work><work-title>" + esc(title) + "</work-title></work><movement-title>" + esc(title) + "</movement-title>" : "") +
      "<identification><encoding><software>우물사이 오선보 입력</software></encoding></identification>" +
      "<part-list>" + parts + "</part-list>";
  }

  function build(doc) {
    const score = L.layoutScore(doc);
    const body = doc.parts.map(function (part, p) {
      const ms = score[p].map(function (items, mi) { return measureXml(doc, part, items, mi); });
      return "<part id=\"" + esc(part.id) + "\">\n" + ms.join("\n") + "\n</part>";
    }).join("\n");
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<score-partwise version=\"4.0\">" +
           headerXml(doc) + "\n" + body + "\n</score-partwise>\n";
  }

  root.JGB_SI_MUSICXML = { build: build, measureBeams: measureBeams, beamRun: beamRun, beatTicks: beatTicks };
})(typeof window !== "undefined" ? window : globalThis);
