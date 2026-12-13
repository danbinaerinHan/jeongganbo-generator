// 오선보 가져오기의 왕복 검사 — 정간보 문서 → (app.js의 내보내기) → MusicXML → (가져오기) → 정간보
// → (다시 내보내기) → MusicXML. 두 MusicXML을 **정간마다** 견준다(정간 머리에 울리던 음 + 정간 안에서
// 새로 나는 음의 자리·높이). 꾸밈음은 견주지 않는다 — 가져오기가 버리는 것(붙임 시김새)이라서다.
//
// 내보내기는 app.js의 buildMusicXml을 이름으로 떼어 와 그대로 돌린다(tools/lib/app-sandbox.mjs) —
// 검사 쪽에 내보내기를 한 벌 더 적으면 그건 왕복이 아니라 두 번째 구현과의 대조가 된다.
// MusicXML을 읽는 것도 가져오기 코드가 아니라 여기의 작은 정규식이다(읽개를 그 자신으로 재지 않게).
import { loadApp } from "./app-sandbox.mjs";

const NAMES = ["const:SC", "const:SPECIAL_NOTES", "const:SYM_MARK", "const:ORN_BRACKET_CLOSE", "const:SCALE",
  "const:JO_PRESETS", "const:PRE2", "const:PRE2U", "const:PRE1U", "const:PRE1D",
  "parseDaegang", "const:DAEGANG_PRESET", "defBeats", "parseGakBeats", "gakBeatsMap", "beatsAt", "daegangTextFor",
  "matchSpecialNote", "tokenizeNotes", "parseMelodyOffsets", "groupRowTokens", "stripSymBracket",
  "scaleNotes", "makeScale", "seqShare", "realizeMelody",
  "staffHwang", "staffFifths", "staffTimeType", "staffPerLine", "staffBarMode", "dgOf", "barsOfGak", "measurePlan",
  "staffScoreOf", "scoreViewOn", "partLabel", "jangguStaffMode", "jangguStaffOn", "jangguScoreOf", "jangguPartScore",
  "jangguLegendScore", "buildStaffScores", "buildMusicXml", "const:VRV_DIGIT_W", "vrvTimeNotes"];
const UNIT_OF = { plain: "quarter", dotted: "dotted-quarter", eighth: "eighth" };
const JG = { plain: 1680, dotted: 2520, eighth: 840 };
const STEP_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export async function makeRoundTrip(lint) {
  await import("../../js/staff-core.js");
  await import("../../js/musicxml.js");
  const app = await loadApp(NAMES, {},
    `let parts = [{ name: "", abbr: "", melody: "", lyrics: "", muted: false }];
     let activePart = 0;
     function stashActivePart() { parts[activePart].melody = melodyFull; parts[activePart].lyrics = lyricsFull; }
     globalThis.__mxlSetParts = function (ps) { parts = ps; activePart = 0; };`);

  function setFields(doc) {
    const c = doc.controls || {};
    const parts = docParts(doc);
    const f = app.fields;
    Object.keys(f).forEach((k) => delete f[k]);
    Object.assign(f, {
      beats: String(c.beats || "12"), gakBeats: String(c.gakBeats || ""), daegang: String(c.daegang || ""),
      hwangPitch: String(c.hwangPitch || "63"), joPreset: String(c.joPreset || "all"),
      tempoBpm: String(c.tempoBpm || "60"), title: String(c.title || ""), subtitle: String(c.subtitle || ""),
      staffUnit: String(c.staffUnit || "auto"), staffKey: "auto", staffTime: "auto", staffPerLine: "auto",
      staffBar: "gak", staffJanggu: "legend", wantJangdan: false, jangdan: "", scoreView: parts.length > 1
    });
    return parts;
  }

  function docParts(doc) {
    if (Array.isArray(doc.parts) && doc.parts.length) {
      return doc.parts.map((p) => ({ name: p.name || "", abbr: p.abbr || "", instrument: p.instrument || "all",
        melody: String(p.melody || "").replace(/\|\|\n?/g, "\n"), lyrics: p.lyrics || "", muted: false }));
    }
    return [{ name: "", abbr: "", instrument: "all", melody: doc.melody || "", lyrics: doc.lyrics || "", muted: false }];
  }

  // 정간보 문서 → MusicXML (앱의 내보내기 그대로)
  function forward(doc) {
    const parts = setFields(doc);
    globalThis.__mxlSetParts(parts);
    app.setMelody(parts[0].melody);
    app.setLyrics(parts[0].lyrics);
    const beats = parseInt(app.fields.beats, 10);
    const unit = JG[app.fields.staffUnit] ? app.fields.staffUnit : (beats === 12 ? "eighth" : "dotted");
    return { xml: app.fn("buildMusicXml")(), unit: unit, parts: parts };
  }

  function run(doc, M) {
    const f = forward(doc);
    const hwang = parseInt(app.fields.hwangPitch, 10) || 63;
    const r = M.convert(f.xml, { pitchMode: "absolute", hwangMidi: hwang, beatUnit: UNIT_OF[f.unit] });
    const bad = lint ? r.doc.parts.reduce((n, p) => n + lint.badRuns(p.melody).length, 0) : 0;
    const g = forward(r.doc);
    const cmp = compare(f.xml, g.xml, JG[f.unit], f.parts);
    return Object.assign(cmp, { bad: bad, xml: f.xml, beatUnit: UNIT_OF[f.unit], doc: r.doc });
  }

  // 오음 음계 갈래 — 이조되므로 원래 음 + 이조량과 견준다(틀 밖이라 옮겨 적힌 음은 어긋난다).
  // 리듬만 견준 값(rhythm)도 함께 낸다.
  function runScale(doc, M, scale) {
    const f = forward(doc);
    const r = M.convert(f.xml, { pitchMode: "scale", scale: scale, beatUnit: UNIT_OF[f.unit] });
    const bad = lint ? r.doc.parts.reduce((n, p) => n + lint.badRuns(p.melody).length, 0) : 0;
    const g = forward(r.doc);
    const pitch = compare(f.xml, g.xml, JG[f.unit], f.parts, (m) => m + r.transpose);
    const rhythm = compare(f.xml, g.xml, JG[f.unit], f.parts, () => 0);
    return { pitch: pitch, rhythm: rhythm, bad: bad, doc: r.doc, transpose: r.transpose,
             snapped: r.warnings.filter((w) => /음계 밖/.test(w.msg)).length };
  }

  return { run: run, runScale: runScale, forward: forward };
}

// MusicXML → 파트마다 마디마다 [{ on, end, midi|null }] (꾸밈음 빼고, 붙임줄·이어진 쉼표는 합친다)
function readXml(xml) {
  return xml.split("<part id=").slice(1).map((part) => part.split("<measure ").slice(1).map((ms) => {
    let t = 0;
    const out = [];
    ms.split("<note>").slice(1).forEach((n) => {
      if (n.includes("<grace")) return;
      const dur = Number((n.match(/<duration>(\d+)<\/duration>/) || [0, 0])[1]);
      const step = (n.match(/<step>(\w)<\/step>/) || [])[1];
      const midi = step ? (Number((n.match(/<octave>(-?\d+)<\/octave>/) || [0, 4])[1]) + 1) * 12 + STEP_PC[step] +
        Number((n.match(/<alter>(-?\d+)<\/alter>/) || [0, 0])[1]) : null;
      const prev = out[out.length - 1];
      const tied = n.includes('<tie type="stop"/>');
      if (prev && ((tied && prev.midi === midi) || (midi == null && prev.midi == null))) prev.end += dur;
      else out.push({ on: t, end: t + dur, midi: midi });
      t += dur;
    });
    return { notes: out, len: t };
  }));
}

// 정간 하나의 꼴 — 머리에 울리던 것 + 안에서 새로 나는 것
// mapA = 원본(A) 쪽 음높이를 견줄 꼴로 바꾸는 것(이조·리듬만) — B에는 리듬만일 때 같은 것을 입힌다
function cellSig(notes, lo, hi, map) {
  const v = (m) => (m == null ? "R" : map ? map(m) : m);
  const head = notes.find((n) => n.on <= lo && n.end > lo);
  const inner = notes.filter((n) => n.on > lo && n.on < hi).map((n) => (n.on - lo) + ":" + v(n.midi));
  return (head ? (head.on === lo ? "+" : "~") + v(head.midi) : "?") + " " + inner.join(",");
}

// 정간 글자에 시김새(괄호 토큰)가 있나 — 시김새가 정간을 고르지 않게 가르는 자리(느니·니나 등)는
// 정간 나눔(행·칸 셋까지, 고르게)으로 못 적어 가까운 자리로 옮겨지므로 따로 센다.
const ORN_RE = /[{\[(]/;

function compare(xmlA, xmlB, jg, parts, mapA) {
  const mapB = mapA && mapA(0) === 0 && mapA(60) === 0 ? mapA : null;   // 리듬만 견줄 때
  const A = readXml(xmlA), B = readXml(xmlB);
  const out = { cells: 0, same: 0, plainCells: 0, plainSame: 0, example: null, plainExample: null };
  A.forEach((pa, pi) => {
    const pb = B[pi] || [];
    const gaks = String(parts[pi] ? parts[pi].melody : "").split("\n");
    pa.forEach((ma, mi) => {
      const mb = pb[mi] || { notes: [], len: 0 };
      const cellsSrc = (gaks[mi] || "").split("|");
      const n = Math.round(ma.len / jg);
      for (let k = 0; k < n; k++) {
        const src = (cellsSrc[k] || "").trim();
        const plain = !ORN_RE.test(src);
        const sa = cellSig(ma.notes, k * jg, (k + 1) * jg, mapA), sb = cellSig(mb.notes, k * jg, (k + 1) * jg, mapB);
        const hit = sa === sb;
        out.cells++; if (hit) out.same++;
        if (plain) { out.plainCells++; if (hit) out.plainSame++; }
        if (!hit) {
          const ex = `파트${pi + 1} 각${mi + 1} 정간${k + 1} 「${src}」 ${sa} ≠ ${sb}`;
          if (!out.example) out.example = ex;
          if (plain && !out.plainExample) out.plainExample = ex;
        }
      }
    });
  });
  return out;
}
