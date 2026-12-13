// 오선보 입력의 마디 다루기와 정간보 짜임이 말이 되는지 검사한다.
//
//   node tools/check-staff-input-measures.mjs
//
// 보는 것:
// ① 마디 수 — 새 악보 8마디 · 빈 마디는 온쉼표 · 내용이 넘치면 저절로 는다 · 옛 저장분(마디 수 없음)은 내용만
// ② 마디 명령 — 더하기 · 끼워 넣기 · 지우기(빈 마디 / 음표 든 마디 / 붙임줄이 걸치면 거절) · 되돌리기
// ③ 빈 마디로 가기 — → 로 건너뛰고 거기서 적으면 사이가 쉼표로 채워진다 · ← 로 돌아오기
// ④ 못갖춘마디 — 첫 마디 길이 · MusicXML number="0" implicit="yes" · 박자를 바꾸면 안 맞는 것은 없앤다
// ⑤ 정간보 짜임 — doc.jg가 저장을 지나 남고 MusicXML에는 안 실린다 · 한 각 칸 항목 · 장단 고르기 · 요약 줄
// ⑥ 오선보 → 정간보 — 마디 수·못갖춘마디가 각 수·첫 각 길이로 옮겨진다
for (const f of ["staff-input-model", "staff-input-layout", "staff-input-musicxml", "staff-input-commands",
                 "staff-input-cursor", "staff-input-measures", "staff-input-keys", "staff-input-store",
                 "mxl-import-xml", "mxl-import-score", "mxl-import-pitch", "mxl-import-cell", "mxl-import-line",
                 "mxl-import", "mxl-import-convert", "mxl-options", "jangdan-presets"]) await import(`../js/${f}.js`);
const G = globalThis;
const M = G.JGB_SI_MODEL, LY = G.JGB_SI_LAYOUT, X = G.JGB_SI_MUSICXML, C = G.JGB_SI_COMMANDS, CU = G.JGB_SI_CURSOR;
const MS = G.JGB_SI_MEASURES, K = G.JGB_SI_KEYS, ST = G.JGB_SI_STORE, MI = G.JGB_MXL_IMPORT, MO = G.JGB_MXL_OPTIONS;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++;
  console.log("✗ " + name + (detail ? "  — " + detail : ""));
}
function deepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
  return o;
}
function play(steps, state) {
  return steps.reduce((s, st) => {
    const [name, arg] = Array.isArray(st) ? st : [st];
    return (MS[name] || CU[name] || C[name])(deepFreeze(s), arg);
  }, state || C.createState(undefined, { mode: "name" }));
}
const evs = (s) => s.doc.parts[0].events;
const notes = (...xs) => xs.map((x) => ["enterNote", x]);
const bars = (s) => LY.layoutPart(s.doc, 0);
const whole = (m) => m.length === 1 && m[0].measureRest;
const ticks = (m) => m.reduce((a, it) => a + it.ticks, 0);
const measureTags = (xml) => (xml.match(/<measure [^>]*>/g) || []);

// ── ① 마디 수 ──
{
  const s = C.createState();
  ok("새 악보는 8마디", MS.shownCount(s) === 8 && bars(s).length === 8);
  ok("빈 마디는 온쉼표 하나", bars(s).every(whole));
  ok("MusicXML도 8마디", measureTags(X.build(s.doc)).length === 8);
  const full = play(Array.from({ length: 9 }, () => ["setDuration", "whole"]).flatMap((x) => [x, ["enterNote", "C"]]));
  ok("내용이 9마디면 9마디로 는다", bars(full).length === 9 && MS.shownCount(full) === 9);
  const old = ST.validateDoc({ v: 1, parts: [{ id: "P1", clef: "treble", events: [] }], time: { beats: 4, beatType: 4 } });
  ok("옛 저장분(마디 수 없음)은 0 — 내용만", old && old.measureCount === 0);
  ok("… 빈 옛 악보는 한 마디", old && LY.layoutPart(old, 0).length === 1);
}

// ── ② 마디 명령 ──
{
  const s0 = play(notes("C", "D", "E", "F", "G"));   // 4분 다섯 → 1마디 + 1박
  const a = play([["addMeasures", 2]], s0);
  ok("더하기 — 8 → 10마디", MS.shownCount(a) === 10);
  ok("… 음표는 그대로", evs(a).length === 5);
  ok("… 되돌리기", MS.shownCount(play(["undo"], a)) === 8);
  ok("마디 수 칸 — 내용보다 적게는 안 줄인다", MS.shownCount(play([["setMeasureCount", 1]], s0)) === 2);
  ok("마디 수 칸 — 3으로", MS.shownCount(play([["setMeasureCount", 3]], s0)) === 3);
  const ins = play([["setCursor", 0], "insertMeasure"], s0);
  ok("끼워 넣기 — 첫 마디가 온 마디 쉼표", bars(ins)[0].every((it) => it.rest) && ticks(bars(ins)[0]) === 192);
  ok("… 음표는 한 마디 뒤로", bars(ins)[1][0].src >= 0 && !evs(ins)[bars(ins)[1][0].src].rest);
  ok("… 마디 수도 하나 는다", MS.shownCount(ins) === 9);
  const del = play([["setCursor", 0], "deleteMeasure"], s0);
  ok("지우기 — 음표 든 마디는 그 음표를 지운다", evs(del).length === 1 && evs(del)[0].step === "G");
  ok("… 마디 수는 하나 준다", MS.shownCount(del) === 7);
  const emptyDel = play([["gotoMeasure", 5], "deleteMeasure"], s0);
  ok("지우기 — 빈 마디는 마디 수만", MS.shownCount(emptyDel) === 7 && evs(emptyDel).length === 5);
  const tied = play([...notes("C", "C", "C"), ["setDuration", "half"], ["enterNote", "D"], ["setCursor", 0], "deleteMeasure"]);
  ok("지우기 — 붙임줄이 마디선을 넘으면 거절", evs(tied).length === 4 && /붙임줄/.test(tied.msg));
  ok("끼워 넣기 — 이어진 음으로 시작하는 마디 앞은 거절",
     /붙임줄/.test(play([...notes("C", "C", "C"), ["setDuration", "half"], ["enterNote", "D"], ["enterNote", "E"],
       ["setCursor", 4], "insertMeasure"]).msg));
  ok("자판 M · ⇧M", K.lookup({ code: "KeyM" }, "cursor")[0] === "addMeasures" &&
     K.lookup({ code: "KeyM", shiftKey: true }, "name")[0] === "insertMeasure");
  ok("마디 버튼 툴팁", K.tip("MeasureInsert", "cursor").length > 0 && K.tip("MeasureDelete", "name").length > 0);
}

// ── 음표 단위의 편집은 다음 마디를 움직이지 않는다 ──
{
  const s = play([...notes("C","D","E","F","G"), ["setLyric","아"], ...notes("A","B","C","D")]);
  const later = state => X.build(state.doc).split(/<measure /).slice(2).join("");
  const fixed = state => later(state) === later(s) && bars(state)[1][0].lyric === "아";
  const full = play([["setCursor", 1]], s);
  for (const step of [["enterNote","G"], "enterRest", "repeat", ["setSelDuration","half"], "toggleSelDot"]) {
    const refused = play([step], full);
    ok("가득 찬 마디 유지 · " + step, refused.msg && refused.doc === full.doc && refused.past === full.past);
  }
  const cursor = play([["setMode","cursor"], ["cSetCursor",1]], s);
  ok("커서 I · 셋잇단도 초과하면 거절", play(["cInsert"], cursor).doc === s.doc && play(["cTuplet"], cursor).doc === s.doc);
  const gap = play(["deleteBack"], cursor);
  ok("첫 마디 안에서만 당기고 남은 박은 자동 쉼표", fixed(gap) && evs(gap)[3].filler && bars(gap)[0][1].step === "E");
  const inserted = play(["cInsert"], gap);
  ok("I로 중간에 끼우면 같은 마디 끝의 자동 쉼표를 쓴다", fixed(inserted) && bars(inserted)[0][2].step === "E" && evs(inserted)[3].step === "F");
  ok("삽입과 쉼표 조정은 한 번에 되돌리고 다시 적용", play(["undo"], inserted).doc === gap.doc && play(["undo","redo"], inserted).doc === inserted.doc);
  const shorter = play([["setSelDuration","eighth"]], full);
  const half = play([["setDuration","eighth"], ["enterNote","A"]], shorter);
  ok("길이를 줄인 자리만큼 끼워 넣는다", fixed(shorter) && fixed(half) && bars(half)[0][1].step === "A" && bars(half)[0][2].off === 48);
  ok("반 박 여유에 한 박을 넣으면 거절", play([["enterNote","A"]], shorter).doc === shorter.doc);
  const cross = play([...notes("C","D","E"), ["setDuration","half"], ...notes("F","G"), ["setCursor",1]]);
  ok("다음 마디로 이어진 음의 시작을 보존", play([["enterNote","A"]], cross).doc === cross.doc &&
    later(play(["deleteForward"], cross)) === later(cross));
  const mixed = play([...notes("C"), ["setDuration","half"], "enterRest", ["setDuration","eighth"],
    "toggleTuplet", ...notes("D","E","F"), "toggleTuplet", ...notes("G")]);
  const auto = { ...mixed, doc: M.updateEvent(mixed.doc, 0, 1, { filler: true }) };
  const beforeTrip = play([["setCursor",1], ...notes("B")], auto);
  ok("셋잇단 앞의 빈 박은 끼운 음만큼만 줄인다", bars(beforeTrip)[0][1].step === "B" &&
    bars(beforeTrip)[0][2].ticks === 72 && bars(beforeTrip)[0][3].off === 144 && later(beforeTrip) === later(auto));
  const shorterCross = play([["setCursor",3], "deleteForward"], cross);
  ok("마디에 걸친 음을 지우면 앞뒤 마디에 각각 빈 박이 생긴다", bars(shorterCross)[0][3].rest &&
    bars(shorterCross)[1][0].rest && bars(shorterCross)[1][1].step === "G" && bars(shorterCross)[1][1].off === 48);
  const empty = play([["gotoMeasure",2], ...notes("C"), ["setCursor",0], ["setDuration","half"], "toggleDot", ...notes("D")]);
  ok("이웃 마디의 자동 쉼표는 빌리지 않는다", play([["setDuration","half"], ...notes("F")], empty).doc === empty.doc);
}

// ── ③ 빈 마디로 가기 ──
{
  const s0 = play(notes("C", "D"));
  const g = play(["mRight"], s0);
  ok("맨 뒤에서 → 는 다음 마디 머리로", g.cursor === 2 && g.gap === 96 && MS.cursorMeasure(g) === 1);
  const g2 = play(["mRight", "mRight"], s0);
  ok("한 번 더 → 는 그다음 마디", MS.cursorMeasure(g2) === 2);
  const w = play([["enterNote", "E"]], g2);
  ok("거기서 적으면 사이가 쉼표로 찬다", evs(w).length >= 4 && evs(w).slice(2, -1).every((e) => e.rest));
  ok("… 적은 음은 셋째 마디 머리", bars(w)[2][0].src === evs(w).length - 1);
  ok("… gap은 지워진다", !w.gap);
  const reopened = C.createState(ST.validateDoc(w.doc), { mode: "name" });
  const filled = play([["setCursor", 3], ...notes("F","G"), "enterRest", ["enterNote","B"]], reopened);
  ok("건너뛴 빈 마디를 다시 채워도 다음 마디는 그대로", bars(filled)[2][0].step === "E" && bars(filled)[1][3].step === "B");
  ok("직접 입력한 쉼표는 유지", !evs(filled)[5].filler && evs(filled)[5].rest);
  const trip = play([["setCursor", 3], ["setDuration","eighth"], "toggleTuplet", ...notes("F","G","A")], reopened);
  ok("자동 쉼표에서 셋잇단 한 묶음 길이만 줄인다", bars(trip)[2][0].step === "E" && bars(trip)[1][3].ticks === 144);
  const cursor = play([["setMode", "cursor"], ["cSetCursor", 3], ["cNumber", "quarter"]], reopened);
  ok("커서 입력도 자동 쉼표 위에 넣는다", !evs(cursor)[3].rest && bars(cursor)[2][0].step === "E");
  ok("← 로 돌아온다", play(["mLeft"], g2).gap === 96 && !play(["mLeft", "mLeft"], g2).gap);
  ok("마지막 마디에서 → 는 알린다", /마지막 마디/.test(play([["gotoMeasure", 7], "mRight"], s0).msg));
  ok("떠나면 아무것도 안 바뀐다", play(["mRight", ["setCursor", 0]], s0).doc === s0.doc);
}

// ── ④ 마디는 모두 같은 길이(못갖춘마디는 두지 않는다) ──
{
  const p = play([...notes("G", "C", "D", "E", "F")]);
  const ms = bars(p);
  ok("첫 마디도 온 마디", ticks(ms[0]) === 192 && ticks(ms[1]) === 192);
  const xml = X.build(p.doc);
  ok("MusicXML 마디 번호는 1부터, implicit 없음", /<measure number="1"[ >]/.test(xml) && !/implicit/.test(xml));
  ok("옛 저장분의 pickup 칸은 버린다", !("pickup" in ST.validateDoc(Object.assign(JSON.parse(JSON.stringify(p.doc)), { pickup: 48 }))));
  ok("모형에 못갖춘마디 명령이 없다", !("setPickup" in MS) && !("pickupChoices" in M));
}

// ── ⑤ 정간보 짜임 ──
{
  const s = play([["setMeta", { jg: { perGak: "2", daegang: "4 4", jangdan: "덩 | 덕", lyrics: false, bad: 1 } }]]);
  const back = ST.validateDoc(JSON.parse(JSON.stringify(s.doc)));
  ok("doc.jg가 저장을 지나 남는다", back.jg.perGak === "2" && back.jg.daegang === "4 4" && back.jg.lyrics === false);
  ok("… 모르는 칸은 버린다", !("bad" in back.jg));
  ok("… MusicXML에는 안 실린다", !/4 4|perGak|덩/.test(X.build(s.doc)));
  ok("… 되돌리기에 든다", !("perGak" in (play(["undo"], s).doc.jg || {})));
  const items = MO.perGakItems({ beats: 4, type: 4 }, "quarter");
  ok("한 각 칸 — 4/4 · 4분음표: ½=2정간 … 4=16정간",
     items.map((i) => i.label.split(" — ")[1]).join() === "2정간,4정간,8정간,16정간" && !items[0].disabled);
  ok("½은 반 마디가 정간으로 안 떨어지면 못 고른다", MO.perGakItems({ beats: 3, type: 4 }, "quarter")[0].disabled);
  ok("장단 — 그 정간 수 것만", MO.jangdanItems(12, G.JGB_JANGDAN).length > 0 && MO.jangdanItems(7, G.JGB_JANGDAN).length === 0);
  ok("장단 — 고르면 대강도 함께", MO.jangdanItems(20, G.JGB_JANGDAN).every((i) => i.daegang === "6 4 4 6"));
}

// 한 마디 = 한 대강. 한 각의 정간 수가 같아도 입력 마디선이 우선한다.
{
  const base = play([...notes("C","D","E","F","G"), ["setLyric","랑"]]);
  function output(state, choice) {
    const xml = X.build(state.doc);
    return MI.convert(xml, MO.resolve(choice || {}, MI.analyze(xml)).opts).doc;
  }
  const d = output(base);
  ok("기본 4/4 네 마디는 4·4·4·4 한 각", d.controls.daegang === "4 4 4 4" &&
     d.controls.beats === "16" && d.controls.gakCount === "2" && d.controls.staffBar === "daegang");
  ok("둘째 마디 첫 음의 가사는 첫 각의 다섯째 정간", d.parts[0].lyrics.split("|")[4].trim() === "랑");
  const triple = output(C.setTime(base,3,4));
  ok("3/4 네 마디는 12정간", triple.controls.daegang === "3 3 3 3" && triple.controls.beats === "12");
  for (const n of [2,3,5,6]) {
    const choice = { bar: "daegang", perGak: String(n) };
    const reopened = C.createState(ST.validateDoc(C.setMeta(base, {jg: choice}).doc));
    const c = output(reopened, reopened.doc.jg).controls;
    ok(n + "대강 저장과 복원", c.daegang === Array(n).fill(4).join(" ") && Number(c.gakCount) === Math.ceil(8/n));
  }
  const gak = output(base, { bar: "gak", perGak: "4" });
  ok("한 마디 = 한 각 선택 시 8각, 마디 내보내기도 각 전체", gak.controls.gakCount === "8" && gak.controls.staffBar === "auto");
  ok("기존 반 마디 설정 유지", output(base, {perGak:"0.5"}).controls.gakCount === "16");
  ok("기존 사용자 대강 유지", output(base, {perGak:"4",daegang:"11 5"}).controls.daegang === "11 5");
  const capped = output(C.setTime(base,12,8), {bar:"daegang",perGak:"6",unit:"eighth"});
  ok("64정간 한도에 맞게 대강 수 조정", capped.controls.beats === "60" && capped.controls.daegang === "12 12 12 12 12");
}

// ── ⑥ 오선보 → 정간보 ──
{
  const base = play([...notes("G", "C", "D", "E", "F")]);
  const xml = X.build(base.doc);
  const r = MI.convert(xml, MO.resolve({ unit: "quarter", bar: "gak" }, MI.analyze(xml)).opts);
  const c = r.doc.controls;
  ok("한 마디 = 한 각 · 4분음표 한 정간 → 한 각 4정간, 다른 길이 없음", c.beats === "4" && !c.gakBeats);
  ok("마디 수 → 각 수(8마디 = 8각)", c.gakCount === "8");
  const r2 = MI.convert(xml, MO.resolve({ unit: "quarter", perGak: "2" }, MI.analyze(xml)).opts);
  ok("한 각 2마디 → 4각, 한 각 8정간", r2.doc.controls.gakCount === "4" && r2.doc.controls.beats === "8" && !r2.doc.controls.gakBeats);
  ok("요약 줄", /^8각 · 한 각 4정간 · 대강 없음 · 장단 없음$/.test(MO.summaryText(r.doc)), MO.summaryText(r.doc));
}

console.log(`\n${fail ? "✗" : "✓"} ${pass}개 통과${fail ? `, ${fail}개 실패` : ""}`);
process.exit(fail ? 1 : 0);
