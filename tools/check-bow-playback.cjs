// 실행: node tools/check-bow-playback.cjs (Chrome과 playwright-core 필요)
// 웹 음원 요청을 차단한 상태에서 실제 문서 → 재생 이벤트 → 악기별 연주를 검사한다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = (() => {
  if (process.env.PLAYWRIGHT_CORE) return require(process.env.PLAYWRIGHT_CORE);
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

const root = path.resolve(__dirname, "..");
const origin = "https://editor.test";
const part = (instrument, melody, lyrics = "", muted = false) => ({ instrument, melody, lyrics, muted });
const strokes = notes => notes.map(n => n.stroke);
const times = notes => notes.map(n => [n.t, n.dur].map(t => +t.toFixed(6)));

async function check(page) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => {
    if (req.url().includes("/jeongak-audio/")) errors.push("비공개 음원 요청 " + req.url());
  });
  await page.route(/^https?:/, route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin || !/^\/(editor\.html|js\/[\w.-]+\.js|css\/[\w.-]+\.css)$/.test(u.pathname)) return route.abort();
    return route.fulfill({ path: path.join(root, u.pathname) });
  });
  await page.addInitScript(() => localStorage.setItem("jgb_welcome_v1", "1"));
  await page.goto(origin + "/editor.html");
  if (await page.locator("#ndCreate").isVisible()) await page.click("#ndCreate");

  async function play(parts) {
    const result = await page.evaluate(async parts => {
      const beats = parts[0].melody.split("|").length;
      const ok = await jgbDoc.adopt({
        v: 2, activePart: 0, tempoBpmUserSet: true, jangdan: "",
        controls: { title: "활표 검사", beats: String(beats), gakCount: "1", gakBeats: "",
          hwangPitch: "63", tempoBpm: "60", tempoBpmGak: "60", playFromGak: "1",
          scoreView: parts.length > 1, wantJangdan: false, playJanggu: false, playSigimsae: true },
        parts: parts.map((p, i) => ({ ...p, name: "성부 " + (i + 1), id: i + 1, cellStyles: {} }))
      }, false);
      if (!ok) throw Error("검사용 악보를 열지 못했습니다.");
      const built = jgbAudioEvents(), before = structuredClone(built.events);
      const ctx = new OfflineAudioContext(1, beats * 24000, 24000);
      await jgbInstruments.prepare(ctx, built.events);
      const notes = jgbInstruments.arrange(built.events);
      for (const n of notes) jgbInstruments.schedule(ctx, ctx.destination, n, 0, 0, built.total);
      const audio = (await ctx.startRendering()).getChannelData(0);
      const sound = document.querySelector("#playSound");
      function choose(mode) {
        sound.value = mode;
        sound.dispatchEvent(new Event("change", { bubbles: true }));
      }
      choose("sine");
      const sine = jgbAudioEvents();
      choose("instrument");
      return { before, after: built.events, total: built.total, sine, notes,
        audible: audio.every(Number.isFinite) && audio.some(x => Math.abs(x) > .001) };
    }, parts);
    assert.equal(result.total, parts[0].melody.split("|").length);
    assert.equal(result.audible, true, "웹 악기 합성 결과");
    assert.deepEqual(result.after, result.before, "활표를 풀어도 원래 이벤트를 바꾸지 않는다");
    assert.equal(result.sine.total, result.total);
    assert.deepEqual(result.sine.events, result.before, "음색 선택과 무관하게 사인파의 음고와 길이는 같다");
    return result;
  }

  const ensemble = await play([
    part("해금", "황|태|태|중|쉼|임|남<|중", "{세로표} |  | {가로표} | {가로표} |  | {세로표} |  | "),
    part("해금", "중|중|중|중|중|중|중|중", "", true),
    part("아쟁", "중|중|태|황|임|쉼|청황|태", "{세로표} | {세로막대} |  | {가로막대} |  |  |  | "),
    part("대금", "임|중|태|황|임|중|태|황", "{세로표} | {가로표} |  |  |  |  |  | ")
  ]);
  const lane = i => ensemble.notes.filter(n => n.part === i);
  assert.deepEqual(strokes(lane(0)), ["start", "finger", "change", "change", "start", "finger", "start"]);
  assert.deepEqual(lane(1), []);
  assert.deepEqual(strokes(lane(2)), ["start", "change", "finger", "change", "finger", "start", "finger"]);
  assert.equal(lane(3).length, 8);
  assert.ok(lane(3).every(n => n.stroke === undefined));
  console.log("✓ 두 활악기의 독립된 활표, 같은 음·같은 방향의 새 활, 쉼표와 숨표, 옛 표기");

  const held = await play([part("아쟁", "황|태|-|-|중|-", "{가로표} |  | {세로표} | {가로표} |  | ")]);
  assert.deepEqual(times(held.sine.events), [[0, 1], [1, 3], [4, 2]]);
  assert.deepEqual(times(held.notes), [[0, 1], [1, 1], [2, 1], [3, 1], [4, 2]]);
  assert.deepEqual(strokes(held.notes), ["start", "finger", "change", "change", "finger"]);
  assert.equal(new Set(held.notes.slice(1, 4).map(n => n.key)).size, 1);
  console.log("✓ 이음 중 두 차례의 활 바꿈과 사인파 지속 시간");

  // 곁줄 셋째 행의 가로표는 '-배임' 중 이음의 시작에서 한 번만 적용한다.
  const row = await play([part("해금", "태 - -배임|황", "{세로표} - {가로표}|")]);
  assert.deepEqual(times(row.notes), [[0, .666667], [.666667, .166667], [.833333, .166667], [1, 1]]);
  assert.deepEqual(strokes(row.notes), ["start", "change", "finger", "finger"]);
  const ornaments = await play([part("해금", "황|태{니레}|중{떠이어표}|임", "{세로표}|{가로표}|{세로표}|")]);
  assert.deepEqual(strokes(ornaments.notes), ["start", "change", "finger", "change", "finger", "finger", "finger"]);
  assert.deepEqual(times(ornaments.notes), times(ornaments.sine.events));
  assert.deepEqual(errors, []);
  console.log("✓ 한 분박에서 활표 중복 방지, 니레와 떠이어표는 첫 음에서만 활 바꿈");

  // 같은 음정(중→태)을 손가락과 새 활로 각각 연주한다. 재생 위치를 중간에 잡아도
  // 앞의 소리를 다시 내지 않으며 구간 밖으로 소리가 새지 않아야 한다.
  for (const instrument of ["해금", "아쟁"]) {
    await play([part(instrument, "중|태|중|태", "{세로표} |  | {가로표} | {세로표}")]);
    const a = await page.evaluate(async () => {
      const sr = 24000;
      const notes = jgbInstruments.arrange(jgbAudioEvents().events);
      async function render(start, end) {
        const ctx = new OfflineAudioContext(1, sr * (end - start + .25), sr);
        let tones = 0, friction = 0;
        const make = ctx.createBufferSource.bind(ctx);
        ctx.createBufferSource = () => {
          const source = make(), play = source.start.bind(source);
          source.start = (...args) => {
            if (source.loop) tones++;
            else friction++;
            play(...args);
          };
          return source;
        };
        for (const note of notes) jgbInstruments.schedule(ctx, ctx.destination, note, -start, start, end);
        const y = (await ctx.startRendering()).getChannelData(0);
        function rms(t) {
          const x = y.subarray(Math.round((t - .0075) * sr), Math.round((t + .0075) * sr));
          return Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
        }
        function dip(t) {
          const base = (rms(t - .15) + rms(t + .15)) / 2;
          const valley = Math.min(...Array.from({ length: 23 }, (_, i) => rms(t + (i - 11) * .005)));
          return 20 * Math.log10(base / valley);
        }
        return { tones, friction, start: rms(.055), tail: rms(end - start + .06),
          dips: start ? [] : [dip(1), dip(3)] };
      }
      return { all: await render(0, 4), seek: await render(1.25, 1.75) };
    });
    assert.equal(a.all.tones, 3);
    assert.equal(a.all.friction, 3);
    assert.equal(a.seek.tones, 1);
    assert.equal(a.seek.friction, 0);
    assert.ok(a.seek.start > .005 && a.seek.tail === 0 && a.all.tail === 0);
    const [finger, change] = a.all.dips;
    assert.ok(finger < 6 && change > finger + 2 && change < 30, instrument + " 경계 감쇠 " + a.all.dips);
    console.log("✓", instrument, "한 활 / 새 활 경계 감쇠(dB)", finger.toFixed(1), change.toFixed(1), "중간 탐색·구간 끝 검사");
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
  try { await check(await browser.newPage({ offline: true })); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
