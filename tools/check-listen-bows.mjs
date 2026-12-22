// node tools/check-listen-bows.mjs — 원보와 음원 없이 감상용 곁줄 표시와 원문 보존을 검사한다.
import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { audioLanes, concertLanes } from "./listen-gayageum.mjs";

const window = { crypto: webcrypto };
vm.runInNewContext(readFileSync(new URL("../js/listen-bows.js", import.meta.url), "utf8"), {window, TextEncoder});
const { withoutMarks, addGayageum, bind } = window.JGB_LISTEN_LANES;
const haegeum = { instrument: "해금", lyrics: "{가로표} | -\n | {세로표}" };
const ajaeng = { ...haegeum, instrument: "아쟁" };
const gayageum = { instrument: "가야금", melody: "黃 | 太\n仲 | 林", lyrics: "{모지} {압성} | {장지}\n | {튕김} - {전성}" };
const flute = { instrument: "대금", lyrics: "" };
const voice = { instrument: "노래", lyrics: "산 | 이\n | {늘임표}여" };
const ensemble = { parts: [haegeum, ajaeng, gayageum, flute, voice] };
const original = JSON.stringify(ensemble);
assert.deepEqual(Array.from(withoutMarks(ensemble)), ["", "", "", null, null]);
assert.equal(JSON.stringify(ensemble), original);
for (const p of [haegeum, ajaeng, gayageum]) {
  assert.equal(withoutMarks({parts:[p]}), null);
  assert.deepEqual(Array.from(withoutMarks({parts:[flute, p]})), [null, ""]);
}
assert.equal(withoutMarks({parts:[flute, voice, {instrument:"해금", lyrics:"- | "}]}), null);
const legacy = { ...haegeum, lyrics: "{가로막대} | {세로막대}" };
assert.deepEqual(Array.from(withoutMarks({parts:[legacy, ajaeng]})), ["", ""]);
const mixed = { ...haegeum, lyrics: "{세로표} | 글\n{가로표}{전성} | " };
assert.deepEqual(Array.from(withoutMarks({parts:[flute, mixed]})), [null, " | 글\n{전성} | "]);

// 제목은 같아도 선율이 바뀌거나 직접 입력한 곁줄이 있으면 현재 판본을 우선한다.
const melodySHA256 = createHash("sha256").update(gayageum.melody).digest("hex");
const book = { "웃도드리": {...gayageum, melodySHA256} };
const doc = {controls:{title:"현악도드리"}, parts:[flute, {...gayageum,lyrics:""}]};
const lanes = audioLanes(book, [{score:"웃도드리"},{score:"웃도드리"}]);
assert.deepEqual(lanes, { "웃도드리":{lyrics:gayageum.lyrics, melodySHA256} });
const lane = lanes["웃도드리"];
const decorated = await addGayageum(doc, lane);
assert.equal(decorated.parts[1].lyrics, gayageum.lyrics);
assert.equal(decorated.parts[0], flute);
assert.equal(doc.parts[1].lyrics, "");
assert.equal(await addGayageum(decorated,lane), decorated);
assert.equal(await addGayageum(doc, {...lane,melodySHA256:"other"}), doc);
assert.equal(await addGayageum(doc, {...lane,lyrics:"{모지}"}), doc);
assert.equal(await addGayageum(doc, null), doc);
window.crypto = {subtle:{digest:async()=>{throw new Error("unavailable")}}};
assert.equal(await addGayageum(doc, lane), doc);
window.crypto = webcrypto;
assert.equal(concertLanes(doc, "test", book).parts[1].lyrics, gayageum.lyrics);
const cut = {...doc,sourceGaks:[2,2],parts:[{instrument:"가야금",melody:"仲 | 林\n仲 | 林"}]};
assert.equal(concertLanes(cut, "test", book).parts[0].lyrics," | {튕김} - {전성}\n | {튕김} - {전성}");
assert.throws(()=>concertLanes({...cut,sourceGaks:[1,2]}, "test", book),/1각/);
for (const [name,from,to] of [["양청도드리",64,60],["우조가락도드리",27,19]]) {
  const title = "천년만세 "+name;
  const notes = Array.from({length:from},(_,i)=>String(i+1)), order = [...notes];
  order.splice(to-1,0,...order.splice(from-1,1));
  const played = {controls:{title},parts:[{instrument:"가야금",melody:order.join("\n")}]};
  const source = {[title]:{melody:notes.join("\n"),lyrics:notes.map(i=>"{"+i+"}").join("\n")}};
  assert.equal(concertLanes(played,"YYGyC1qnr78",source).parts[0].lyrics,order.map(i=>"{"+i+"}").join("\n"));
}

const prefs = new Map();
window.localStorage = { getItem: k => prefs.get(k), setItem: (k,v) => prefs.set(k,v) };
function control() {
  const button = {
    setAttribute(k,v) { this[k] = v; },
    toggleAttribute(k,on) { this[k] = on; },
    addEventListener(k,fn) { this[k] = fn; }
  };
  let draws = 0;
  const state = bind(button, () => draws++);
  state.available(null);
  assert.ok(button.hidden);
  state.available(withoutMarks(ensemble));
  assert.ok(!button.hidden);
  assert.equal(draws, 0);
  return { button, state, draws: () => draws };
}
assert.equal(control().state.visible, false);
prefs.set("jgb_listen_haegeum_bows_v1","1");
const first = control();
assert.equal(first.state.visible, true);
first.button.click();
assert.equal(first.draws(), 1);
assert.equal(first.button["aria-pressed"], "false");
assert.equal(control().state.visible, false);
first.button.click();
assert.equal(control().state.visible, true);
Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
const privateView = control();
privateView.button.click();
assert.equal(privateView.state.visible, true);
console.log("총보 곁줄, 가야금 선율과 공연 순서, 원문 보존, 설정 호환 검사 통과");
