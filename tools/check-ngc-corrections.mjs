// node tools/check-ngc-corrections.mjs
// 간행 악보 없이 교정 위치, 재적용, 시김새 표시와 재생 순서를 검사한다.
import assert from "node:assert/strict";
import { applyNgcCorrections } from "./lib/ngc-corrections.mjs";
import { loadApp } from "./lib/app-sandbox.mjs";

const title = "현악영산회상 예시";
const doc = {
  controls: { title: "영산회상 예시".normalize("NFD") },
  parts: [
    { instrument: "대금", melody: "태 | 황\n임" },
    { instrument: "해금", melody: " | 황\n임", lyrics: "{세로표} | \n{가로표}" }
  ]
};
const first = { title, instrument: "해금", gak: 1, cell: 1, before: "", after: "태{미는표}" };
const second = { ...first, gak: 2, cell: 1, before: "임", after: "임 중< -" };
const sheet = { version: 1, cells: [first, second] };
const pristine = structuredClone(doc);
for (const bad of [
  first, { ...second, before: "태" }, { ...second, instrument: "아쟁" },
  { ...second, cell: 2 }, { ...second, gak: 0 }, { ...second, after: "태 | 중" }
]) {
  assert.throws(() => applyNgcCorrections([doc], { version: 1, cells: [first, bad] }));
  assert.deepEqual(doc, pristine);
}
assert.equal(applyNgcCorrections([doc], sheet), 2);
assert.equal(applyNgcCorrections([doc], sheet), 0);
assert.equal(doc.parts[1].melody, "태{미는표} | 황\n임 중< -");
assert.equal(doc.parts[1].lyrics, pristine.parts[1].lyrics);
assert.deepEqual(doc.parts[0], pristine.parts[0]);

const app = await loadApp([
  "const:SPECIAL_NOTES", "const:SYM_MARK", "const:ORN_BRACKET_CLOSE", "const:SCALE", "const:JO_PRESETS",
  "const:PRE2", "const:PRE2U", "const:PRE1U", "const:PRE1D", "matchSpecialNote", "tokenizeNotes",
  "parseMelodyOffsets", "groupRowTokens", "defBeats", "parseGakBeats", "gakBeatsMap", "beatsAt",
  "sigimsaeSoundOn", "stripSymBracket", "scaleNotes", "makeScale", "seqShare", "realizeMelody",
  "const:ATT_CORNER", "const:ATT_EXTRA_SCALE", "const:ATT_SCALE_KEEP", "const:ATT_SYM_SCALE",
  "const:SYM_EXTRA_SCALE", "const:ATT_FIT_INSET", "const:PAIR_GAP_SCALE", "const:TIE_ROW_WEIGHT",
  "const:TIE_ROW_GLYPH", "fitAttStack", "drawCell", "drawAdjSym"
], { beats: "1", gakBeats: "", hwangPitch: "63", joPreset: "hwang-pyeong", playSigimsae: true }, `
  const ornCollect = false, noteScaleCur = 1, NOTE_FONT = "";
  const symURL = () => true;
  const symAspect = () => 1;
  const el = (name, props) => ({name, ...props});
  const drawGlyph = (svg, tk, x, y, w) => svg.push({name: tk.base || tk.literal, x, y, w});
  const drawSymImage = (svg, name, x, y, w) => svg.push({name, x, y, w});
`);
function drawAll(text) {
  const out = [];
  out.appendChild = t => out.push(t);
  app.fn("drawCell")(out, 0, 0, 100, text, 0, 0, 0);
  return out;
}
function draw(text) {
  const out = drawAll(text);
  return name => out.find(o => o.name === name);
}
const realize = t => app.fn("realizeMelody")(63, t, {});
// 분박 첫머리의 떠이어표 두 개 모두 오른쪽에 붙여 쓴 것과 크기가 같다.
const leading = "{떠이어표}청임청황 {떠이어표}청남{니나} 청임";
const trailing = "청임{떠이어표}청황 청남{떠이어표}{니나} 청임";
const rolls = text => drawAll(text).filter(o => o.name === "roll");
const front = rolls(leading);
assert.equal(front.length, 2);
assert.deepEqual(front.map(o => o.w), rolls(trailing).map(o => o.w));
assert.ok(front.every(o => o.x < 15 && o.w < draw(leading)("임").w));
const primary = draw(leading);
assert.ok(primary("roll").x + primary("roll").w/2 < primary("임").x - primary("임").w/2);
assert.equal(primary("임").x,primary("남").x);
assert.equal(primary("황").x,primary("nina-dur").x);
assert.deepEqual(realize(leading), realize(trailing));
assert.deepEqual(realize(leading).map(s => s.dur), [1/6,1/6,1/6,1/6,1/3]);
assert.deepEqual(realize(leading).map(s => s.kind), Array(5).fill("note"));
assert.deepEqual(realize(leading).map(s=>s.pre.length), [2,0,2,0,0]);
assert.deepEqual(realize("{떠이어표} 청임").map(s => s.kind), ["rest","note"]);
assert.deepEqual(realize("임{떠이어표}중 태"),realize("{떠이어표}임중 태"));
assert.deepEqual(realize("{떠이어표}<청임 청황").map(s=>s.kind), ["rest","note","note"]);
assert.deepEqual(realize("{떠이어표}임"),realize("임{떠이어표}"));
assert.deepEqual(realize("[떠이어표]임"),realize("(떠이어표)임"));
assert.deepEqual(realize("{떠이어표@75,3,-4}임"),realize("임{떠이어표}"));
assert.deepEqual(realize("{흘림표}임 황").map(s=>s.kind),["rest","note","note"]);
const beforeNote = draw("{떠이어표}청임 청황")("roll");
assert.equal(beforeNote.w, draw("청임{떠이어표} 청황")("roll").w);
assert.equal(draw("{떠이어표}")("roll").w, 30 * 1.06);
const manual = draw("{떠이어표@75,3,-4}청임 청황")("roll");
assert.equal(manual.w, beforeNote.w * 0.75);
assert.equal(manual.x, beforeNote.x + 3);
assert.equal(manual.y, beforeNote.y - 4);
// 염불도드리 해금. 같은 각 직전 정간의 임을 반 정간 연장한다.
app.fields.beats = "2";
const h = realize("임{흘림표} | - 중{미는표}");
assert.deepEqual(h.map(s => [s.kind, s.beat, s.dur]), [["note", 0, 1], ["hold", 1, .5], ["note", 1.5, .5]]);
assert.deepEqual(h[2].seq, [68]);
app.fields.beats = "1";
// 피리 지공 표시는 태에 붙고, 작은 배임은 황의 앞꾸밈음이다.
const piri = "배임 -태{3} 작은배임황{루러표}";
const slots = realize(piri);
assert.deepEqual(slots, realize(piri.replace("{3}", "{s03}")));
assert.deepEqual(slots.map(s => s.dur), [1/3, 1/6, 1/6, 1/3]);
assert.deepEqual(slots.map(s => s.seq), [[58], [], [65], [63]]);
assert.deepEqual(slots.map(s => s.pre), [[], [], [], [58]]);
assert.deepEqual(slots[2].syms, ["sigimsae-03"]);
assert.deepEqual(slots[3].syms, ["between-up"]);
assert.deepEqual(app.fn("realizeMelody")(63, piri, {plain:true})[3].pre, []);
assert.equal(realize("작은청임황")[0].pre[0], 82);
const low = draw("배임 -태{3} 작은배중황{루러표}");
assert.ok(low("중").w < low("황").w && low("중").x < low("황").x && low("중").y < low("황").y);
assert.ok(low("태").x < low("sigimsae-03").x && low("황").x < low("between-up").x);
const notes = realize("태 - 임{노}");
assert.deepEqual(notes.map(s => s.kind), ["note", "hold", "note", "note"]);
assert.deepEqual(notes.flatMap(s => s.seq || []), [65, 70, 68]);
assert.ok(Math.abs(notes.reduce((sum, s) => sum + s.dur, 0) - 1) < 1e-10);
assert.deepEqual(realize("임 중< -").map(s => !!s.breath), [false, true, false]);
assert.deepEqual(realize("임 중 -<").map(s => !!s.breath), [false, false, true]);
assert.ok(draw("임 중< -")("text").y < 70);
assert.ok(draw("임 중 -<")("text").y > 100);
const pair = draw("중 - 임{니레}태");
assert.ok(pair("임").x + pair("임").w / 2 < pair("nire").x - pair("nire").w / 2);
assert.ok(pair("nire").x + pair("nire").w / 2 < pair("태").x - pair("태").w / 2);
// 林의 마지막 획과 오른쪽 시김새 사이에는 율명 상자의 절반보다 더 넓은 여백이 필요하다.
const lone = draw("임{니레}");
assert.ok(lone("임").x + lone("임").w * 0.57 < lone("nire").x - lone("nire").w / 2);
const edge = draw("황 - -남{노니로}");
assert.ok(edge("남").x + edge("남").w / 2 < edge("noniro").x - edge("noniro").w / 2);
assert.ok(edge("noniro").x + edge("noniro").w / 2 < 100);
const both = draw("황 - 임{니레}남{노니로}");
for (const [a, b] of [["임", "nire"], ["nire", "남"], ["남", "noniro"]]) {
  assert.ok(both(a).x + both(a).w / 2 < both(b).x - both(b).w / 2);
}
// 수동 위치는 원래 기준점에서 잰다.
assert.ok(Math.abs(draw("임{니레@100,3,0}")("nire").x - (50 + 30 * 0.47 + 16.5 / 2 + 3)) < 1e-8);
const three = draw("태 - 임중무{노네}");
assert.ok(three("무").x + three("무").w / 2 < three("none").x - three("none").w / 2);
const adjusted = draw("중 - 임{미는표@90,46,0}{노}");
assert.ok(adjusted("no").x < adjusted("push").x && adjusted("push").x < 100);
console.log("정간 교정 재적용, 원문 보존, 분박·시김새 배치와 재생 순서 검사 통과");
