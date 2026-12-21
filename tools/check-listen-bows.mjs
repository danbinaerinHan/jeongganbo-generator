// node tools/check-listen-bows.mjs — 음원이나 원보 없이 총보의 곁줄 표시 규칙을 검사한다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const window = {};
vm.runInNewContext(readFileSync(new URL("../js/listen-bows.js", import.meta.url), "utf8"), { window });
const { withoutBows, bind } = window.JGB_LISTEN_BOWS;
const haegeum = { instrument: "해금", lyrics: "{가로표} | -\n | {세로표}" };
const ajaeng = { ...haegeum, instrument: "아쟁" };
const gayageum = { instrument: "가야금", lyrics: "{모지} | {장지}" };
const ensemble = { parts: [haegeum, ajaeng, gayageum] };
const original = JSON.stringify(ensemble);
assert.deepEqual(Array.from(withoutBows(ensemble)), ["", null, null]);
assert.equal(JSON.stringify(ensemble), original);
assert.equal(withoutBows({ parts: [haegeum] }), null);
assert.equal(withoutBows({ parts: [ajaeng, gayageum] }), null);
assert.equal(withoutBows({ parts: [ajaeng, { instrument: "해금", lyrics: "- | " }] }), null);
const legacy = { ...haegeum, lyrics: "{가로막대} | {세로막대}" };
assert.deepEqual(Array.from(withoutBows({ parts: [legacy, ajaeng] })), ["", null]);
const mixed = { ...haegeum, lyrics: "{세로표} | 글\n{가로표}{전성} | " };
assert.deepEqual(Array.from(withoutBows({ parts: [ajaeng, mixed] })), [null, " | 글\n{전성} | "]);

const prefs = new Map();
window.localStorage = { getItem: k => prefs.get(k), setItem: (k, v) => prefs.set(k, v) };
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
  state.available(withoutBows(ensemble));
  assert.ok(!button.hidden);
  assert.equal(draws, 0);
  return { button, state, draws: () => draws };
}
const first = control();
assert.equal(first.state.visible, false);
first.button.click();
assert.equal(first.draws(), 1);
assert.equal(first.button["aria-pressed"], "true");
assert.equal(control().state.visible, true);
first.button.click();
assert.equal(control().state.visible, false);
Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
const privateView = control();
privateView.button.click();
assert.equal(privateView.state.visible, true);
console.log("해금 활 표시, 다른 곁줄과 원문 보존, 브라우저 설정 검사 통과");
