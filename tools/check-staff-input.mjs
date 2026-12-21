// 오선보 입력(staff-input.html)의 모형·명령·MusicXML이 말이 되는지 검사한다.
//
//   node tools/check-staff-input.mjs           (조판기 그리기 검사까지 — 몇 초 걸린다)
//   node tools/check-staff-input.mjs --fast    (조판기 검사를 건너뛴다)
//
// 보는 것:
// ① 넣기 — 커서 자리에 들어가고, 앞 음에서 가장 가까운 옥타브로 앉나 · 조표가 변화를 주나
// ② 마디 넘침 — 마디를 넘는 음이 갈려 붙임줄로 이어지나(쉼표는 잇지 않는다)
// ③ 점음표 · 셋잇단(덜 찬 묶음 채우기 · 마디를 넘지 않기)
// ④ 지우기 · 되돌리기 · 다시 하기 · 모형을 제자리에서 고치지 않나(얼린 판으로 돌려 본다)
// ⑤ MusicXML — 마디마다 길이 합이 박자표와 꼭 같나 · 태그 짝 · id가 겹치지 않나 · 임시표 · 빔
// ⑥ 자판 배치 — 키 자리가 제 명령으로 가나(한글 입력 상태에서도 자리로 읽는다)
// ⑧ 커서 입력 — 음높이 짚기 · 숫자로 넣기 · 음표 위에서 길이·높이 바꾸기 · 마디 넘김 · 방식 바꾸기
// ⑨ 조표 목록 차례 · 음자리표 바꾸기
// ⑩ 정간보 칸 — 적은 악보가 오선보 가져오기(JGB_MXL_IMPORT)로 옮겨지나 · 옮기는 방식의 기본값(JGB_MXL_OPTIONS)
// ⑦ 조판기(Verovio)가 그 XML을 오류 없이 그리고, 음표 id를 그림에 그대로 옮기나
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
await import("../js/staff-input-model.js");
await import("../js/staff-input-layout.js");
await import("../js/staff-input-musicxml.js");
await import("../js/staff-input-commands.js");
await import("../js/staff-input-cursor.js");
await import("../js/staff-input-measures.js");
await import("../js/staff-input-keys.js");
await import("../js/staff-input-store.js");
await import("../js/staff-input-play.js");
await import("../js/staff-input-lyrics.js");
const M = globalThis.JGB_SI_MODEL;
const LY = globalThis.JGB_SI_LAYOUT;
const X = globalThis.JGB_SI_MUSICXML;
const C = globalThis.JGB_SI_COMMANDS;
const CU = globalThis.JGB_SI_CURSOR;
const K = globalThis.JGB_SI_KEYS;
const ST = globalThis.JGB_SI_STORE;
for (const f of ["mxl-import-xml", "mxl-import-score", "mxl-import-pitch", "mxl-import-cell", "mxl-import-line",
                 "mxl-import", "mxl-import-convert", "mxl-options"]) await import(`../js/${f}.js`);
const MI = globalThis.JGB_MXL_IMPORT;
const MO = globalThis.JGB_MXL_OPTIONS;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++;
  console.log("✗ " + name + (detail ? "  — " + detail : ""));
}

function deepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
}
// 명령을 차례로 돌린다. 매번 앞 판을 얼려 두므로 제자리 고치기가 있으면 여기서 터진다.
function play(steps, state) {
  return steps.reduce((s, st) => {
    const [name, arg, arg2] = Array.isArray(st) ? st : [st];
    return (globalThis.JGB_SI_MEASURES[name] || CU[name] || C[name])(deepFreeze(s), arg, arg2);
  }, state || C.createState(undefined, { mode: "name" }));
}
const evs = (s) => s.doc.parts[0].events;
const notes = (...steps) => steps.map((x) => ["enterNote", x]);

// 마디 → 조각 목록 (layout 결과를 그대로 본다)
// (내용이 차지한 마디만 — 뒤쪽 빈 마디는 ⑪ 마디 절에서 따로 본다)
const measuresOf = (s) => LY.layoutPart(Object.assign({}, s.doc, { measureCount: 0 }), 0);
const sumTicks = (m) => m.reduce((a, it) => a + it.ticks, 0);

// ── ① 넣기 ──
{
  const s = play(notes("C", "D", "E", "B"));
  ok("넣은 수만큼 음표", evs(s).length === 4);
  ok("커서가 맨 뒤", s.cursor === 4);
  ok("첫 음은 가운데 줄(B4)에서 가장 가까운 C5", evs(s)[0].octave === 5);
  ok("E5 다음 B는 아래쪽 B4", evs(s)[3].step === "B" && evs(s)[3].octave === 4);
  const full = play([["setCursor", 1], ["enterNote", "G"]], s);
  ok("가득 찬 마디 안에서 끼워 넣으면 다음 마디로 밀지 않는다", full.doc === s.doc && full.msg);
  const mid = play(["deleteBack", ["setCursor", 1], ["enterNote", "G"]], s);
  ok("커서 자리에 끼워 넣는다", evs(mid)[1].step === "G" && evs(mid).length === 4 && mid.cursor === 2);
  const g = play([["setMeta", { key: 1 }], ["enterNote", "F"]]);
  ok("사장조에서 F는 F♯으로 들어간다", evs(g)[0].alter === 1);
  const up = play([["setMeta", { key: 1 }], ["enterNote", "E"], ["moveStep", 1]]);
  ok("↑로 E → F(사장조라 ♯)", evs(up)[0].step === "F" && evs(up)[0].alter === 1);
  const oct = play([["enterNote", "C"], ["moveOctave", -1]]);
  ok("⇧↓ 옥타브 내림", evs(oct)[0].octave === 4);
  const sh = play([["enterNote", "C"], ["shiftAlter", 1]]);
  ok("= 로 반음 올림", evs(sh)[0].alter === 1);
}

// ── ② 마디 넘침 ──
{
  const s = play([...notes("C", "C", "C"), ["setDuration", "half"], ["enterNote", "D"]]);
  const ms = measuresOf(s);
  ok("4분 셋 + 2분 하나 → 두 마디", ms.length === 2);
  const a = ms[0][3], b = ms[1][0];
  ok("넘친 2분음표가 4분 + 4분으로 갈린다", a.type === "quarter" && b.type === "quarter" && a.src === b.src);
  ok("갈린 조각이 붙임줄로 이어진다", a.tieStart && !a.tieStop && b.tieStop && !b.tieStart);
  ok("뒤 조각 id에 -2가 붙는다", b.id === a.id + "-2");
  ok("마지막 마디 빈자리를 쉼표로 채운다", ms[1].slice(1).every((it) => it.rest && it.virtual) && sumTicks(ms[1]) === 192);
  const r = play([...notes("C", "C", "C"), ["setDuration", "half"], "enterRest"]);
  const rm = measuresOf(r);
  ok("쉼표는 갈려도 붙임줄이 없다", rm[0][3].rest && !rm[0][3].tieStart && !rm[1][0].tieStop);
  const w = play([["setDuration", "whole"], ["toggleDot"], ["enterNote", "C"], ["enterNote", "C"]]);
  const wm = measuresOf(w);
  ok("점온음표 둘(4/4) → 세 마디, 모두 꽉 참", wm.length === 3 && wm.every((m) => sumTicks(m) === 192));
  const tied = play([["enterNote", "C"], ["toggleTie"], ["enterNote", "C"]]);
  const tm = measuresOf(tied);
  ok("T로 같은 높이 두 음을 잇는다", tm[0][0].tieStart && tm[0][1].tieStop);
  const loose = play([["enterNote", "C"], ["toggleTie"], ["enterNote", "D"]]);
  ok("높이가 다르면 붙임줄을 적지 않는다", !measuresOf(loose)[0][0].tieStart);
}

// ── ③ 점음표 · 셋잇단 ──
{
  const d = play([["toggleDot"], ["enterNote", "C"], ["toggleDot"], ["setDuration", "eighth"], ["enterNote", "D"]]);
  ok("점4분 + 8분 = 2분 길이", evs(d)[0].dots === 1 && M.evTicks(evs(d)[0]) + M.evTicks(evs(d)[1]) === 96);
  const dot32 = play([["setDuration", "32nd"], ["toggleDot"]]);
  ok("32분음표에는 점을 안 붙인다", dot32.entry.dots === 0 && dot32.msg);

  const t = play([["setDuration", "eighth"], ["toggleTuplet"], ...notes("C", "D", "E")]);
  const tm = measuresOf(t)[0];
  ok("셋잇단 8분 셋 = 4분 길이", tm.slice(0, 3).reduce((a, it) => a + it.ticks, 0) === 48);
  ok("셋잇단 묶음 처음·끝 표시", tm[0].tuplet.start && tm[2].tuplet.stop && !tm[1].tuplet.start);
  const one = play([["setDuration", "eighth"], ["toggleTuplet"], ["enterNote", "C"]]);
  const om = measuresOf(one)[0];
  ok("덜 찬 묶음은 셋잇단 쉼표로 채운다(남은 몫 = 셋잇단 4분쉼표)", om[1].rest && om[1].virtual && om[1].type === "quarter" && om[1].tuplet && om[1].tuplet.stop);
  ok("덜 찬 묶음이 있어도 마디 길이가 맞다", sumTicks(om) === 192);
  const cross = play([["setDuration", "half"], ["toggleDot"], ["enterNote", "C"], ["toggleDot"],
    ["setDuration", "eighth"], ["enterNote", "D"], ["toggleTuplet"], ...notes("E", "F", "G")]);
  const cm = measuresOf(cross);
  ok("넘칠 셋잇단 묶음은 다음 마디로 간다", cm[1][0].tuplet && cm[1][0].tuplet.start && cm[0].every((it) => !it.tuplet));
  ok("그 자리는 쉼표로 채운다", cm[0][2].rest && cm[0][2].virtual && sumTicks(cm[0]) === 192);
  const big = play([["setMeta", { time: { beats: 2, beatType: 4 } }], ["setDuration", "half"], ["toggleTuplet"]]);
  ok("한 마디보다 긴 셋잇단은 켜지지 않는다", !big.entry.tuplet && big.msg);
}

// ── ④ 지우기 · 되돌리기 ──
{
  const s = play(notes("C", "D", "E"));
  const del = play(["deleteBack"], s);
  ok("Backspace는 커서 앞을 지운다", evs(del).length === 2 && del.cursor === 2 && evs(del)[1].step === "D");
  const fwd = play([["setCursor", 0], "deleteForward"], s);
  ok("Delete는 커서 뒤를 지운다", evs(fwd).length === 2 && evs(fwd)[0].step === "D" && fwd.cursor === 0);
  const u = play(["undo"], s);
  ok("되돌리기 — 마지막 음이 빠진다", evs(u).length === 2 && u.cursor === 2);
  const uu = play(["undo", "undo", "undo", "undo"], s);
  ok("끝까지 되돌리면 빈 악보, 더는 안 된다", evs(uu).length === 0 && uu.msg);
  const r = play(["undo", "undo", "redo"], s);
  ok("다시 하기", evs(r).length === 2);
  const branch = play(["undo", ["enterNote", "A"], "redo"], s);
  ok("새로 넣으면 다시 하기가 비워진다", evs(branch).length === 3 && evs(branch)[2].step === "A" && branch.msg);
  ok("옛 판은 그대로다(제자리 고치기 없음)", evs(s).length === 3 && evs(s)[2].step === "E");
  const ly = play([["setLyric", "가"]], s);
  ok("가사를 고른 음표에 단다", evs(ly)[2].lyric === "가" && evs(s)[2].lyric === "");
}

// 음표별 가사와 화면 건반
{
  const L = globalThis.JGB_SI_LYRICS;
  const melody = play([["enterNote", "C"], "enterRest", ["enterNote", "D"], ["enterNote", "E"]]);
  for (const mode of ["cursor", "name"]) {
    const st = L.select(CU.setMode(melody, mode), 0);
    const words = L.split("아 리\n랑".normalize("NFD"), "letter");
    const withLyrics = L.fill(deepFreeze(st), words);
    const lyrics = s => evs(s).map(ev => ev.lyric).join("/");
    ok(mode + " 음절과 쉼표", lyrics(withLyrics) === "아//리/랑");
    ok(mode + " 가사 한 번에 되돌리기", C.undo(withLyrics).doc === st.doc);
    ok(mode + " 띄어쓰기별 입력과 빈 음", lyrics(L.fill(withLyrics, L.split("바람 _ 분다", "word"))) === "바람///분다");
    ok(mode + " 남는 글자 거절", L.fill(L.select(st, 2), words).doc === st.doc);
    ok(mode + " 가사 길이 초과 거절", L.fill(st, ["가".repeat(41)]) === st);
    ok(mode + " 저장한 음표별 가사", lyrics({doc: ST.validateDoc(withLyrics.doc)}) === "아//리/랑");
    ok(mode + " XML 음절 수", (X.build(withLyrics.doc).match(/<lyric /g) || []).length === 3);
  }
  const pitch = C.enterPitch(C.createState(undefined, { mode: "name" }), { step: "D", octave: 4, alter: -1 });
  const again = K.run(C.setLyric(pitch, "솔"), {code:"Enter"}).state;
  ok("음높이 반복은 옥타브와 임시표만 복사", evs(again).length === 2 && M.samePitch(...evs(again)) && !evs(again)[1].lyric);
  const long = play([["setDuration", "half"], ["enterNote", "F"], ["setDuration", "whole"], ["enterNote", "G"], ["setLyric", "길"]]);
  ok("마디선을 넘는 음표는 첫 조각에만 가사", (X.build(long.doc).match(/<text>길<\/text>/g) || []).length === 1);
}

// ── ⑤ MusicXML ──
function parseXml(xml) {
  return xml.split("<measure ").slice(1).map((chunk) => ({
    beats: Number((chunk.match(/<beats>(\d+)<\/beats>/) || [])[1] || 0),
    type: Number((chunk.match(/<beat-type>(\d+)<\/beat-type>/) || [])[1] || 0),
    durs: (chunk.match(/<duration>(\d+)<\/duration>/g) || []).map((d) => Number(d.replace(/\D/g, "")))
  }));
}
function balanced(xml) {
  const tags = {};
  const re = /<(\/?)([a-z-]+)([^>]*)>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[3].endsWith("/") || m[0].startsWith("<?")) continue;
    tags[m[2]] = (tags[m[2]] || 0) + (m[1] ? -1 : 1);
  }
  return Object.keys(tags).filter((k) => tags[k] !== 0);
}
const DURS = ["32nd", "16th", "eighth", "quarter", "half", "whole"];
function randomSteps(seed, n) {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = rnd();
    if (r < 0.15) out.push(["setDuration", DURS[Math.floor(rnd() * 6)]]);
    else if (r < 0.22) out.push(["toggleDot"]);
    else if (r < 0.28) out.push(["toggleTuplet"]);
    else if (r < 0.33) out.push(["enterRest"]);
    else if (r < 0.37) out.push(["toggleTie"]);
    else if (r < 0.40) out.push(["deleteBack"]);
    else if (r < 0.43) out.push(["shiftAlter", rnd() < 0.5 ? 1 : -1]);
    else out.push(["enterNote", "CDEFGAB"[Math.floor(rnd() * 7)]]);
  }
  return out;
}
const TIMES = [[4, 4], [3, 4], [2, 4], [6, 8], [9, 8], [12, 8], [3, 8], [2, 2], [5, 4], [7, 8]];
const xmlSamples = [];
TIMES.forEach(([b, t], ti) => {
  for (let seed = 1; seed <= 12; seed++) {
    const s = play([["setMeta", { time: { beats: b, beatType: t }, key: (seed % 5) - 2, title: "검사 <&>" }],
      ...randomSteps(seed * 31 + ti, 80)]);
    const xml = X.build(s.doc);
    const want = b * (192 / t);
    const ms = parseXml(xml);
    const bad = ms.findIndex((m) => m.durs.reduce((a, d) => a + d, 0) !== want);
    ok(`${b}/${t} 씨앗 ${seed}: 마디 길이 합 = 박자표`, bad < 0, bad >= 0 ? `${bad + 1}마디 ${ms[bad].durs}` : "");
    ok(`${b}/${t} 씨앗 ${seed}: 태그 짝`, balanced(xml).length === 0, balanced(xml).join(","));
    const ids = (xml.match(/<note id="([^"]+)"/g) || []);
    ok(`${b}/${t} 씨앗 ${seed}: 음표 id가 겹치지 않는다`, new Set(ids).size === ids.length);
    const starts = (xml.match(/<tie type="start"\/>/g) || []).length;
    const stops = (xml.match(/<tie type="stop"\/>/g) || []).length;
    ok(`${b}/${t} 씨앗 ${seed}: 붙임줄 짝`, starts === stops, `${starts}/${stops}`);
    const tupS = (xml.match(/<tuplet type="start"/g) || []).length;
    const tupE = (xml.match(/<tuplet type="stop"/g) || []).length;
    ok(`${b}/${t} 씨앗 ${seed}: 셋잇단 짝`, tupS === tupE);
    xmlSamples.push({ xml, label: `${b}/${t} 씨앗 ${seed}` });
  }
});
{
  const s = play([["setMeta", { title: "제목", tempo: "보통 빠르게 ♩=72" }], ["enterNote", "C"], ["shiftAlter", 1], ["enterNote", "C"]]);
  const xml = X.build(s.doc);
  ok("같은 마디의 C♯ 뒤 C에는 제자리표", /<accidental>sharp<\/accidental>[\s\S]*<accidental>natural<\/accidental>/.test(xml));
  ok("제목·빠르기가 실린다", xml.includes("<work-title>제목</work-title>") && xml.includes("<sound tempo=\"72\"/>"));
  const oc = X.build(play([["enterNote", "C"], ["shiftAlter", 1], ["enterNote", "C"], ["moveOctave", -1]]).doc);
  ok("C♯5 뒤 다른 옥타브의 C4에도 제자리표", /<accidental>sharp<\/accidental>[\s\S]*<accidental>natural<\/accidental>/.test(oc));
  const bar = X.build(play([["setDuration", "half"], ["toggleDot"], ["enterNote", "C"], ["toggleDot"],
    ["enterNote", "C"], ["shiftAlter", 1]]).doc);
  ok("마디를 넘어 이어진 C♯ 조각에도 ♯을 다시 적는다", (bar.match(/<accidental>sharp<\/accidental>/g) || []).length === 2);
  ok("특수 문자는 이스케이프", X.build(play([["setMeta", { title: "a<b&c" }]]).doc).includes("a&lt;b&amp;c"));
  const e = play([["setDuration", "eighth"], ...notes("C", "D", "E", "F")]);
  const ex = X.build(e.doc);
  ok("8분 넷(4/4) → 박마다 빔 둘", (ex.match(/>begin</g) || []).length === 2 && (ex.match(/>end</g) || []).length === 2);
  ok("빈 악보는 온마디 쉼표 한 마디", X.build(C.createState().doc).includes("<rest measure=\"yes\"/>"));
  const two = M.addPart(play(notes("C", "D", "E", "F", "G")).doc, "bass");
  const tx = X.build(two);
  ok("성부 둘 — 둘째 성부도 같은 마디 수로 채운다",
    tx.split("<part id=\"P2\">")[1].split("<measure ").length === tx.split("<part id=\"P1\">")[1].split("</part>")[0].split("<measure ").length);
  ok("낮은음자리표", tx.includes("<sign>F</sign><line>4</line>"));
  const lyr = X.build(play([["enterNote", "C"], ["setLyric", "아"]]).doc);
  ok("가사가 <lyric>으로 실린다", lyr.includes("<text>아</text>"));
}

// ── ⑥ 자판 배치 ──
{
  const k = (code, mods) => K.lookup(Object.assign({ code }, mods || {}), "name");
  ok("A 자리 → 음 A", JSON.stringify(k("KeyA")) === JSON.stringify(["enterNote", "A"]));
  ok("4 → 4분음표", k("Digit4")[1] === "quarter" && k("Digit4")[0] === "setDuration");
  ok("⇧4 → 고른 음표 길이", k("Digit4", { shiftKey: true })[0] === "setSelDuration");
  ok("0 → 쉼표", k("Digit0")[0] === "enterRest");
  ok("⌘Z → 되돌리기 · ⌘⇧Z → 다시 하기", k("KeyZ", { metaKey: true })[0] === "undo" && k("KeyZ", { metaKey: true, shiftKey: true })[0] === "redo");
  ok("⌘C 같은 조합키는 비켜선다", k("KeyC", { metaKey: true }) === null);
  ok("⇧↑ → 옥타브", k("ArrowUp", { shiftKey: true })[0] === "moveOctave");
  const r = K.run(C.createState(undefined, { mode: "name" }), { code: "KeyL" });
  ok("L은 화면 쪽 일로 넘긴다", r.ui === "lyric");
  ok("End는 맨 뒤로", K.run(play(notes("C", "D")), { code: "End" }).state.cursor === 2);
  ok("안내 한 줄이 두 방식 다 있다", K.hint("cursor") !== K.hint("name") && K.hint("name").includes("A~G"));
  {
    const P = globalThis.JGB_SI_PLAY, MM = globalThis.JGB_SI_MODEL;
    let d = MM.createDoc({});
    const put = (f) => { const r = MM.makeEvent(d, f); d = MM.insertEvent(r.doc, 0, d.parts[0].events.length, r.ev); };
    put({ step: "A", octave: 4, dur: "quarter", tie: true }); put({ step: "A", octave: 4, dur: "quarter" });
    put({ rest: true, dur: "quarter" }); put({ step: "C", alter: 1, octave: 5, dur: "eighth", dots: 1 });
    const ns = P.notesOf(Object.assign({}, d, { tempo: "♩=120" }));
    ok("듣기: 붙임줄로 이은 같은 음은 한 소리", ns.length === 2 && ns[0].ids.length === 2 && Math.abs(ns[0].dur - 1) < 1e-9);
    ok("듣기: 쉼표만큼 띄고 음높이·점 길이가 맞다", Math.abs(ns[1].t - 1.5) < 1e-9 && ns[1].midi === 73 && Math.abs(ns[1].dur - 0.375) < 1e-9);
    const trip = play([["setDuration","eighth"], "toggleTuplet", ...notes("C"), "toggleTuplet", ...notes("D")]);
    ok("듣기: 미완성 셋잇단의 빈 박을 건너뛰지 않는다", P.notesOf(trip.doc)[1].t === 1);
    const split = play([...notes("C","D","E"), ["setDuration","half"], ...notes("G")]);
    const last = P.notesOf(split.doc)[3];
    ok("듣기: 마디를 걸친 음은 원래 길이로 한 번 재생", last.dur === 2 && last.ids.length === 1);
    ok("듣기: 빠르기가 없거나 이상하면 60", P.qpmOf("") === 60 && P.qpmOf("느리게 9") === 60 && P.qpmOf("♩=72") === 72);
  }
  ok("도구 버튼 툴팁이 방식마다 갈린다", K.tip("Digit4", "cursor") !== K.tip("Digit4", "name") && !!K.tip("KeyT", "name"));
  const kc = (code, mods) => K.lookup(Object.assign({ code }, mods || {}), "cursor");
  ok("커서 입력: 4 → 넣기, A → 음높이 짚기, I → 끼워 넣기",
    kc("Digit4")[0] === "cNumber" && kc("KeyA")[0] === "cLetter" && kc("KeyI")[0] === "cInsert");
  ok("커서 입력: ↑ → 음높이, ⇧↑ → 옥타브, ← → 음표 사이", kc("ArrowUp")[0] === "cPitch" &&
    kc("ArrowUp", { shiftKey: true })[0] === "cOctave" && kc("ArrowLeft")[0] === "mLeft");
  ok("커서 입력: 같이 쓰는 키(= T ⌫)는 그대로", kc("Equal")[0] === "shiftAlter" && kc("KeyT")[0] === "toggleTie" && kc("Backspace")[0] === "deleteBack");
}

// ── ⑥-1 고른 음표 고치기 — 바로 입력에서 오선보의 음표를 눌러 고른 뒤 ──
{
  const kp = (code, mods) => K.lookup(Object.assign({ code }, mods || {}), "name", true);
  ok("고른 동안 4 → 그 음표 길이", kp("Digit4")[0] === "setSelDuration" && kp("Digit4")[1] === "quarter");
  ok("고른 동안 D → 그 음표 음이름(새 음을 끼우지 않는다)", JSON.stringify(kp("KeyD")) === JSON.stringify(["setSelLetter", "D"]));
  ok("고른 동안 0·R → 쉼표로 바꾸기", kp("Digit0")[0] === "setSelRest" && kp("KeyR")[0] === "setSelRest");
  ok("고른 동안 . → 그 음표에 점", kp("Period")[0] === "toggleSelDot");
  ok("고른 동안 Enter → 고르기 끝", K.run(play(notes("C")), { code: "Enter" }, true).ui === "unpick");
  ok("고른 동안에도 같이 쓰는 키(= ⌫ ← ↑ ⌘Z)는 그대로",
    kp("Equal")[0] === "shiftAlter" && kp("Backspace")[0] === "deleteBack" && kp("ArrowLeft")[0] === "mLeft" &&
    kp("ArrowUp")[0] === "moveStep" && kp("KeyZ", { metaKey: true })[0] === "undo");
  ok("고르지 않았으면 예전 그대로(D → 넣기)", K.lookup({ code: "KeyD" }, "name", false)[0] === "enterNote");
  ok("커서 입력에는 고르기가 없다", K.lookup({ code: "KeyD" }, "cursor", true)[0] === "cLetter");
  ok("안내 한 줄이 고른 동안 바뀐다", K.hint("name", true) !== K.hint("name", false) && K.hint("name", true).includes("Esc"));
  ok("툴팁이 고른 음표 고치기를 알린다", /선택한 경우.*쉼표/.test(K.tip("Digit0", "name")) && /선택한 경우.*길이/.test(K.tip("Digit4", "name")));

  const base = play([["setDuration", "quarter"], ...notes("C", "D", "E")]);
  const atD = Object.assign({}, base, { cursor: 2 });          // 고른 음표 = D5
  const toF = C.setSelLetter(deepFreeze(atD), "F");
  ok("음이름: 고른 음표만 바뀌고 수·길이·자리는 그대로",
    evs(toF).length === 3 && evs(toF)[1].step === "F" && evs(toF)[1].dur === "quarter" && toF.cursor === 2 &&
    evs(toF)[0].step === "C" && evs(toF)[2].step === "E");
  ok("음이름: 그 음표에서 가장 가까운 옥타브(D5 → F5)", evs(toF)[1].octave === 5);
  ok("음이름: 되돌리기 한 번에 돌아온다", evs(C.undo(deepFreeze(toF)))[1].step === "D");
  const inG = C.setSelLetter(deepFreeze(Object.assign({}, play([["setMeta", { key: 1 }], ...notes("C", "D")]), { cursor: 2 })), "F");
  ok("음이름: 조표를 따른다(사장조 F → F♯)", evs(inG)[1].step === "F" && evs(inG)[1].alter === 1);
  const pitched = C.setSelPitch(deepFreeze(atD), { step: "G", octave: 3 });
  ok("건반: 누른 높이 그대로(G3)", evs(pitched)[1].step === "G" && evs(pitched)[1].octave === 3 && evs(pitched)[1].alter === 0);
  const sharp = C.setSelPitch(deepFreeze(atD), { step: "F", octave: 4, alter: 1 });
  ok("건반: 검은 건반의 변화를 그대로(F♯4)", evs(sharp)[1].alter === 1);
  const shorter = C.setSelDuration(deepFreeze(atD), "eighth");
  ok("길이: 고른 음표만 바뀐다", evs(shorter)[1].dur === "eighth" && evs(shorter)[1].step === "D" &&
    evs(shorter).some((ev) => ev.step === "E" && !ev.rest));

  const tl = play([...notes("C"), ["setLyric", "가"], "toggleTie", ...notes("C")]);
  const rested = C.setSelRest(deepFreeze(Object.assign({}, tl, { cursor: 1 })));
  const r0 = evs(rested)[0];
  ok("쉼표: 같은 길이의 쉼표가 되고 붙임줄·가사는 걷힌다",
    r0.rest && !r0.tie && r0.lyric === "" && r0.dur === evs(tl)[0].dur && evs(rested).length === 2);
  const tail = C.setSelRest(deepFreeze(Object.assign({}, tl, { cursor: 2 })));
  ok("쉼표: 앞 음에서 이어 오던 붙임줄은 그리지 않는다(앞 음의 표시는 남는다)",
    evs(tail)[0].tie && evs(tail)[1].rest && !measuresOf(tail)[0][0].tieStart);
  const again = C.setSelRest(deepFreeze(Object.assign({}, rested, { cursor: 1 })));
  ok("쉼표: 이미 쉼표면 말만 한다", again.doc === rested.doc && !!again.msg);
  const back = C.setSelLetter(deepFreeze(Object.assign({}, rested, { cursor: 1 })), "A");
  ok("쉼표를 고르고 음이름을 치면 그 자리가 음표가 된다", !evs(back)[0].rest && evs(back)[0].step === "A" &&
    evs(back)[0].dur === r0.dur);
}

// ── ⑥-2 저장 칸 거르기 ──
{
  const s = play([["setMeta", { title: "곡", key: 2, time: { beats: 6, beatType: 8 } }], ...notes("C", "D"), ["setLyric", "가"]]);
  const back = ST.validateDoc(JSON.parse(JSON.stringify(s.doc)));
  ok("저장 → 읽기가 같은 모형", JSON.stringify(back) === JSON.stringify(s.doc));
  ok("다른 판·깨진 값은 버린다", ST.validateDoc(null) === null && ST.validateDoc({ v: 2, parts: [] }) === null);
  const dirty = ST.validateDoc({ v: 1, key: 99, time: { beats: 0, beatType: 7 }, title: 5,
    parts: [{ clef: "x", events: [{ id: "n9", dur: "quarter", step: "H" }, { id: "n3", dur: "half", step: "E", alter: 5, octave: 4, dots: 1, tuplet: true },
      { id: "bad", dur: "quarter", step: "C" }, { id: "n4", dur: "eon", step: "C" }] }] });
  const de = dirty.parts[0].events;
  ok("틀린 칸은 기본값으로, 못 쓸 음표는 뺀다", dirty.key === 0 && dirty.time.beats === 4 && dirty.time.beatType === 4 &&
    dirty.title === "" && dirty.parts[0].clef === "treble" && de.length === 1 && de[0].alter === 0 && de[0].dots === 0);
  ok("다음 id는 남은 음표 id 뒤에서", dirty.nextId === 4);
  ok("파일 이름에서 못 쓰는 글자를 걷는다", ST.fileName("a/b:c") === "a b c.musicxml" && ST.fileName("") === "오선보.musicxml");
}

// ── ⑧ 커서 입력 ──
{
  const cur = () => C.createState();   // 기본 방식이 커서 입력이다
  ok("기본 방식은 커서 입력, 음높이는 가운데 줄 B4", cur().mode === "cursor" && cur().pitch.step === "B" && cur().pitch.octave === 4);
  const a = play([["cPitch", 1], ["cNumber", "quarter"], ["cNumber", "eighth"]], cur());
  ok("↑ 한 칸 → C5, 숫자로 넣으면 그 높이 그 길이", evs(a)[0].step === "C" && evs(a)[0].octave === 5 && evs(a)[0].dur === "quarter");
  ok("넣은 뒤에도 음높이를 유지 — 다음 음도 C5", evs(a)[1].step === "C" && evs(a)[1].dur === "eighth" && a.cursor === 2);
  const low = play([["cPitch", -12], ["cNumber", "quarter"], ["cOctave", 1], ["cPitch", 9], ["cNumber", "quarter"]], cur());
  ok("덧줄 음까지 간다(아래 C3·위 D6)", evs(low)[0].step === "D" && evs(low)[0].octave === 3 &&
    evs(low)[1].step === "F" && evs(low)[1].octave === 5);
  const g = play([["setMeta", { key: 1 }], ["cLetter", "F"], ["cNumber", "quarter"]], cur());
  ok("조표를 따른 음높이(사장조 F → F♯)", evs(g)[0].alter === 1);
  const on = play([["cNumber", "quarter"], ["cNumber", "quarter"], ["cMove", -1]], cur());
  ok("←로 앞 음표 위에 선다", on.cursor === 1 && C.onNote(on));
  const len = play([["cNumber", "half"]], on);
  ok("음표 위 숫자키는 길이를 바꾼다(새로 넣지 않음)", evs(len).length === 2 && evs(len)[1].dur === "half" && len.cursor === 1);
  const up = play([["cPitch", 2]], on);
  ok("음표 위 ↑↓는 그 음표를 옮기고 커서 높이도 따른다", evs(up)[1].step === "D" && evs(up)[1].octave === 5 && up.pitch.step === "D");
  const back = play([["cMove", -1]], up);
  ok("다른 음표로 가면 짚는 높이가 그 음표를 따른다", back.pitch.step === "B" && back.cursor === 0);
  const ins = play([["cPitch", 3], ["cInsert"]], back);
  ok("I는 커서 위 음표 앞에 끼워 넣는다", evs(ins).length === 3 && evs(ins)[0].step === "E" && ins.cursor === 1);
  const rest = play([["cRest"]], on);
  ok("음표 위 쉼표 키는 그 음표를 쉼표로", evs(rest)[1].rest && evs(rest).length === 2);
  const del = play(["deleteBack"], on);
  ok("음표 위 ⌫는 그 음표를 지우고 커서는 그 자리", evs(del).length === 1 && del.cursor === 1);
  const sharp = play([["cNumber", "quarter"], ["shiftAlter", 1], ["toggleSelDot"]], cur());
  ok("빈자리에서 임시표·점은 방금 넣은 음표에", evs(sharp)[0].alter === 1 && evs(sharp)[0].dots === 1);
  const bar = play([["cNumber", "half"], ["cNumber", "half"], ["cNumber", "quarter"], ["cMove", -1], ["cMove", -1]], cur());
  const ms = LY.layoutPart(bar.doc, 0);
  ok("→/←로 마디를 넘는다 — 커서 1은 첫 마디 둘째 음, 2는 둘째 마디 첫 음",
    bar.cursor === 1 && ms[0][1].src === 1 && ms[1][0].src === 2 && play([["cMove", 1]], bar).cursor === 2);
  ok("맨 뒤 빈자리 너머로는 안 간다", play([["cMove", 5]], bar).cursor === 3);
  const tup = play([["cNumber", "eighth"], ["cTuplet"], ["cNumber", "eighth"], ["cNumber", "eighth"]], cur());
  ok("/는 방금 넣은 음표를 셋잇단으로, 이어 넣는 음표도 따른다", evs(tup).every((e) => e.tuplet) &&
    LY.layoutPart(tup.doc, 0)[0].slice(0, 3).reduce((x, it) => x + it.ticks, 0) === 48);
  const m1 = play([["cNumber", "quarter"], ["cNumber", "quarter"], ["cMove", -1], ["setMode", "name"]], cur());
  ok("방식을 바꿔도 고른 음표가 같다(커서 → 음이름)", m1.mode === "name" && C.selIndex(m1) === 1);
  const m2 = play([["setMode", "cursor"]], m1);
  ok("방식을 바꿔도 고른 음표가 같다(음이름 → 커서)", m2.mode === "cursor" && C.selIndex(m2) === 1);
  const spell = [M.spellMidi(61, 0), M.spellMidi(61, -3), M.spellMidi(66, 1), M.spellMidi(60, 0), M.spellMidi(71, -7)];
  ok("MIDI 번호 → 음이름(조표에 맞게)", spell[0].step === "C" && spell[0].alter === 1 && spell[1].step === "D" && spell[1].alter === -1 &&
    spell[2].step === "F" && spell[2].alter === 1 && spell[3].octave === 4 && spell[4].step === "C" && spell[4].alter === -1 && spell[4].octave === 5);
  const mid = play([["cSetPitch", M.spellMidi(63, 0)], ["cNumber", "quarter"]], cur());
  ok("MIDI로 짚은 음(D♯4)이 그대로 들어간다", evs(mid)[0].step === "D" && evs(mid)[0].alter === 1 && evs(mid)[0].octave === 4);
  const xml = X.build(bar.doc);
  ok("커서 입력으로 만든 악보도 마디 길이가 맞다", parseXml(xml).every((m) => m.durs.reduce((x, d) => x + d, 0) === 192));
}

// ── ⑨ 조표 목록 차례 · 음자리표 바꾸기 ──
{
  const opts = M.keyOptions();
  ok("조표 목록은 ♯7 … ♯1, 없음, ♭1 … ♭7 차례", opts.length === 15 && opts[0].value === 7 && opts[6].value === 1 &&
    opts[7].value === 0 && opts[8].value === -1 && opts[14].value === -7 && opts[0].sign === "♯7" && opts[14].sign === "♭7");
  const s = play([["cPitch", 1], ["cNumber", "quarter"], ["cPitch", -9], ["cNumber", "quarter"]], C.createState());
  const b = play([["setClef", "bass"]], s);
  ok("음자리표를 바꿔도 음높이는 그대로", b.doc.parts[0].clef === "bass" &&
    JSON.stringify(evs(b)) === JSON.stringify(evs(s)));
  ok("XML에는 낮은음자리표, 음은 같은 자리", X.build(b.doc).includes("<sign>F</sign>") &&
    X.build(b.doc).replace(/<clef>.*?<\/clef>/, "") === X.build(s.doc).replace(/<clef>.*?<\/clef>/, ""));
  const u = play(["undo"], b);
  ok("음자리표 바꾸기는 ⌘Z로 되돌린다", u.doc.parts[0].clef === "treble");
  const k = play([["setMeta", { key: -3 }], "undo"], s);
  ok("조표 바꾸기도 되돌린다", k.doc.key === 0);
}

// ── ⑩ 정간보 칸 ──
{
  const empty = MI.analyze(X.build(M.createDoc()));
  const r0 = MO.resolve({ mode: "scale" }, empty);
  ok("빈 악보도 옮긴다(쉼표 한 각)", MI.convert(X.build(M.createDoc()), r0.opts).doc.parts.length === 1);
  let bad = 0;
  [[4, 4], [3, 4], [6, 8], [12, 8], [5, 8]].forEach(([b, t], ti) => {
    for (let seed = 1; seed <= 6; seed++) {
      const st = play([["setMeta", { time: { beats: b, beatType: t }, key: (seed % 5) - 2 }], ...randomSteps(seed * 17 + ti, 60)]);
      const xml = X.build(st.doc), info = MI.analyze(xml);
      try {
        ["scale", "absolute"].forEach((mode) => {
          const res = MI.convert(xml, MO.resolve({ mode }, info).opts);
          if (res.doc.parts[0].melody.split("\n").length < 1) throw new Error("각 없음");
        });
      } catch (e) { bad++; console.log("  " + b + "/" + t + " 씨앗 " + seed + ": " + e.message); }
    }
  });
  ok("적은 악보 30벌 × 두 방식이 오류 없이 정간보로 옮겨진다", bad === 0, bad + "벌 실패");
  const fits = [{ name: "가", scale: [], fitRatio: 0.8, transpose: 3 }, { name: "나", scale: [], fitRatio: 0.8, transpose: -1 },
                { name: "다", scale: [], fitRatio: 0.6, transpose: 0 }];
  ok("가장 잘 맞는 틀 — 비율이 같으면 덜 옮기는 틀", MO.bestScale(fits) === 1);
  const info = { scaleFits: fits, suggestedHwangMidi: 60, suggestedBeatUnit: "dotted-quarter" };
  const d = MO.resolve({}, info), n = MO.resolve({ scale: "다", unit: "eighth", hwang: "63", lyrics: false }, info);
  ok("안 고른 값은 분석이 권하는 값", d.scaleIndex === 1 && d.opts.beatUnit === "dotted-quarter" && d.opts.hwangMidi === 60 &&
    d.opts.pitchMode === "scale" && d.opts.lyricsToGyeotjul === true);
  ok("고른 값은 그대로(틀은 이름으로)", n.scaleIndex === 2 && n.opts.beatUnit === "eighth" && n.opts.hwangMidi === 63 && !n.opts.lyricsToGyeotjul);
  ok("고른 틀이 목록에서 사라지면 가장 잘 맞는 틀로", MO.resolve({ scale: "없는 틀" }, info).scaleIndex === 1);
  ok("한 마디 안내 — 4/4·4분음표 = 4정간", MO.unitHint({ beats: 4, type: 4 }, "quarter").startsWith("4/4 한 마디 = 4정간"));
}

// ── ⑦ 조판기로 그려 보기 ──
if (!process.argv.includes("--fast")) {
  const require = createRequire(import.meta.url);
  const vrv = require(path.join(here, "../js/vendor/verovio-toolkit-wasm.js"));
  await new Promise((res) => { vrv.module.onRuntimeInitialized = res; });
  vrv.enableLogToBuffer(1);   // 경고까지 getLog()로 받아 본다(안 켜면 표준 오류로 새기만 한다)
  const tk = new vrv.toolkit();
  tk.setOptions({ breaks: "auto", pageWidth: 2100, adjustPageHeight: true });
  xmlSamples.forEach(({ xml, label }) => {
    const loaded = tk.loadData(xml);
    const loadLog = tk.getLog() || "";   // 기록은 부를 때마다 새로 차므로 읽기 경고는 여기서 받는다
    const svg = loaded ? tk.renderToSVG(1, {}) : "";
    const log = loadLog + (tk.getLog() || "");
    ok(`조판기 ${label}: 읽고 그린다`, loaded && svg.includes("<svg"), "");
    ok(`조판기 ${label}: 오류·경고 기록 없음`, !/error|warning/i.test(log), log.slice(0, 200));
    const firstId = (xml.match(/<note id="(n\d+)"/) || [])[1];
    ok(`조판기 ${label}: 음표 id를 그림에 옮긴다`, !firstId || svg.includes(`id="${firstId}"`));
  });
}

console.log(`\n${fail ? "✗" : "✓"} ${pass}개 통과${fail ? `, ${fail}개 실패` : ""}`);
process.exit(fail ? 1 : 0);
