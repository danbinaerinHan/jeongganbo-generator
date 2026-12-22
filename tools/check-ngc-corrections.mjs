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
function draw(text) {
  const out = [];
  out.appendChild = t => out.push(t);
  app.fn("drawCell")(out, 0, 0, 100, text, 0, 0, 0);
  return name => out.find(o => o.name === name);
}
const realize = t => app.fn("realizeMelody")(63, t, {});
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
