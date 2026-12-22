// node tools/check-web-voices.cjs
// JGB_WEB_ORIGIN=https://umulsai.com 또는 JGB_ENGINE=webkit / firefox 로도 실행 가능.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { gunzipSync } = require("node:zlib");
const api = (() => {
  if (process.env.PLAYWRIGHT_CORE) return require(process.env.PLAYWRIGHT_CORE);
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();
const dir = path.resolve(__dirname, ".."), assets = path.join(dir, "assets/jeongak-web");
const engine = process.env.JGB_ENGINE || "chromium";
const site = process.env.JGB_WEB_ORIGIN || "https://editor.test";
const index = JSON.parse(fs.readFileSync(path.join(assets, "index.json")));
const expected = new Set(["index.json"]);
for (const [slug, bank] of Object.entries(index)) {
  assert.ok(bank.zones.some(z => z.art === "기본음"), slug);
  for (const pack of [bank, bank.gestures].filter(Boolean)) {
    const bytes = fs.readFileSync(path.join(assets, pack.file));
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 10);
    assert.ok(pack.file.endsWith("-" + hash + ".pcm.gz"));
    assert.equal(gunzipSync(bytes).length, pack.frames * 2);
    assert.equal(pack.zones.reduce((n, z) => n + z.frames, 0), pack.frames);
    for (const z of pack.zones) {
      assert.ok(Number.isInteger(z.source) && Math.abs(z.cents) < 220);
      if (z.loop) assert.ok(z.loop[0] < z.loop[1] && z.loop[1] <= z.frames);
    }
    expected.add(pack.file);
  }
}

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1450, height: 960 } });
  const fetched = [], errors = [];
  let fail = "";
  page.on("pageerror", err => errors.push(err.message));
  await page.route(/^https?:/, route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== site || req.method() !== "GET") return route.abort();
    const file = u.pathname.split("/").pop();
    if (u.pathname.includes("/jeongak-audio/")) errors.push("로컬 전용 경로 요청");
    if (u.pathname.startsWith("/assets/jeongak-web/")) {
      fetched.push(file);
      if (!expected.has(file)) return route.abort();
      if (fail && file.startsWith(fail)) return route.fulfill({ body: "broken" });
    } else if (!/^\/(editor\.html|js\/[\w.-]+\.js|css\/[\w.-]+\.css|docs\/jeongak-credits\.html)$/.test(u.pathname)) return route.abort();
    return process.env.JGB_WEB_ORIGIN ? route.continue() : route.fulfill({ path: path.join(dir, u.pathname) });
  });
  await page.addInitScript(() => localStorage.setItem("jgb_welcome_v1", "1"));
  async function open() {
    await page.goto(site + "/editor.html");
    if (await page.locator("#ndCreate").isVisible()) await page.click("#ndCreate");
    await page.evaluate(() => {
      const synth = window.jgbSynthVoice;
      window.synthLog = [];
      window.jgbSynthVoice = (...args) => { window.synthLog.push(args[2]); return synth(...args); };
    });
  }
  await open();
  assert.equal(fetched.length, 0);
  const render = () => page.evaluate(async () => {
    const list = [
      ["가야금", "황{전성}|태|중|임"], ["거문고", "황|태{자출}|중|임"], ["양금", "황{채굴림}|태|중|임"],
      ["대금", "황|-{농음표}|태{니레}|임"], ["피리", "황{추성}|태{퇴성}|중|임"],
      ["해금", "황{미는표}|태|중|임", "{세로표} |  | {가로표} |  "], ["아쟁", "황{추성}|태|중|임"],
      ["편종"], ["편경"], ["방향"]
    ];
    const ok = await jgbDoc.adopt({
      v: 2, activePart: 0, tempoBpmUserSet: true, jangdan: "",
      controls: { title: "실연 검사", beats: "4", gakCount: "1", gakBeats: "", hwangPitch: "63",
        tempoBpm: "60", tempoBpmGak: "60", playFromGak: "1", scoreView: true,
        wantJangdan: false, playJanggu: false, playSigimsae: true },
      parts: list.map(([instrument, melody = "황|태|중|임", lyrics = ""], i) => ({
        id: i + 1, name: "파트 " + i, instrument, melody, lyrics,
        muted: false, cellStyles: {}
      }))
    }, false);
    if (!ok) throw Error("시험 악보 열기 실패");
    const { events, total } = jgbAudioEvents(), before = JSON.stringify(events);
    const ctx = new OfflineAudioContext(1, 44100 * (total + .25), 44100);
    await Promise.all([jgbInstruments.prepare(ctx, events), jgbInstruments.prepare(ctx, events)]);
    const notes = jgbInstruments.arrange(events);
    const master = ctx.createGain();
    master.gain.value = 1 / Math.sqrt(list.length);
    master.connect(ctx.destination);
    for (const n of notes) jgbInstruments.schedule(ctx, master, n, 0, 0, total);
    const data = (await ctx.startRendering()).getChannelData(0);
    const rows = list.map(([ins]) => notes.filter(n => n.ins === ins).map(n =>
      [n.t, n.zone?.art, n.zone?.source, n.stroke, n.marks]));
    return { rows, synth: synthLog, all: notes.every(n => n.zone && n.zone.audio.sampleRate === 32000),
      unchanged: before === JSON.stringify(events), finite: data.every(Number.isFinite),
      loud: data.some(x => Math.abs(x) > .05), quiet: data.slice(44100 * total + 100).every(x => x === 0),
      status: document.getElementById("webSoundStatus").textContent };
  });
  const result = await render();
  assert.ok(result.all && result.unchanged && result.finite && result.loud && result.quiet);
  assert.deepEqual(result.synth, []);
  assert.deepEqual(new Set(fetched), expected);
  assert.equal(fetched.length, expected.size, "동시 요청을 한 번만 받기");
  const rows = result.rows;
  assert.equal(rows[0][0][1], "전성");
  assert.equal(rows[1][1][1], "자출");
  assert.equal(rows[2][0][1], "채굴림");
  assert.deepEqual(rows[3][1].slice(0, 2), [1, "요성표"]);
  assert.ok(rows[3].length > 4, "니레 분박 유지");
  assert.deepEqual(rows[4].slice(0, 2).map(n => n[1]), ["미는표", "흘림표"]);
  assert.deepEqual(rows[5].map(n => n[3]), ["start", "finger", "change", "finger"]);
  assert.equal(rows[5][1][2], 2567);
  assert.equal(rows[6][0][2], 2385);
  assert.equal(rows[6][1][2], 2393);
  assert.ok(rows[5][0][4].every(m => m !== "미는표"), "녹음에 같은 시김새를 두 번 입히지 않기");
  console.log("✓ 열 악기, 독주·주법 선택, 이음 칸의 농음, 니레 분박, 활 바꿈, 소리와 정지 경계");
  // 독주에서 잘라 낸 음과 첫 줄 튕김의 잔향을 어택으로 오인하지 않는지 검사한다.
  // 직전 음의 여운을 제외하도록 각 음의 첫 180 ms씩만 시간 순으로 따로 렌더링한다.
  const attacks = await page.evaluate(async () => {
    const parts = [
      ["가야금", "하배임|배태|중|하배황", " | | | {튕김}"],
      ["양금", "배임|황|태|중\n임|청황|청태|쉼", ""]
    ];
    const doc = {
      v: 2, activePart: 0, tempoBpmUserSet: true, jangdan: "",
      controls: { beats: "4", gakCount: "2", gakBeats: "", hwangPitch: "63", tempoBpm: "150",
        tempoBpmGak: "150", playFromGak: "1", scoreView: true, wantJangdan: false, playSigimsae: true },
      parts: parts.map(([instrument, melody, lyrics], i) => ({
        id: i + 1, name: instrument, instrument, melody, lyrics, muted: false, cellStyles: {}
      }))
    };
    if (!await jgbDoc.adopt(doc, false)) throw Error("발현 시각 시험 악보 열기 실패");
    const { events } = jgbAudioEvents();
    const sr = 48000, ms = sr / 1000;
    const ctx = new OfflineAudioContext(1, events.length * 200 * ms, sr);
    await jgbInstruments.prepare(ctx, events);
    const notes = jgbInstruments.arrange(events);
    notes.forEach((n, i) => {
      const origin = i * .2 + .01 - n.t;
      jgbInstruments.schedule(ctx, ctx.destination, n, origin, i % 2 ? 0 : n.t, n.t + .18);
    });
    const data = (await ctx.startRendering()).getChannelData(0);
    return notes.map((n, i) => {
      const from = (i * 200 + 10) * ms;
      const power = Array.from({ length: 160 }, (_, j) => {
        const pos = from + j * ms;
        return data.subarray(pos, pos + ms).reduce((sum, x) => sum + x * x, 0);
      });
      const top = Math.max(...power);
      // 1 ms 단위로 측정한 음량이 어택 최대 RMS의 절반에 도달한 첫 시각.
      return [n.zone?.source, n.zone?.root, top > 1e-5 ? power.findIndex(p => p >= top * .25) : -1];
    });
  });
  assert.deepEqual(attacks.map(([src, root]) => [src, root]), [
    [2622, 46], [2622, 53], [2622, 68], [2545, 39], ...[58, 63, 65, 68, 70, 75, 77].map(k => [2693, k])
  ]);
  assert.ok(attacks.every(([, , t]) => t >= 0 && t <= 15), "발현 지연(ms) " + JSON.stringify(attacks));
  console.log("✓ 가야금·양금의 박부터 발현까지(ms)", attacks.map(a => a[2]).join(" "));

  // 각 성부를 따로 렌더링해 숨표 직전의 여운, 다음 박의 재발음과 숨표 없는 성부까지 듣는다.
  async function checkBreaths(recorded) {
    const levels = await page.evaluate(async recorded => {
      const parts = [
        ["대금", "황|태<|중|임"], ["피리", "황|-<|태|중"], ["해금", "황|태<|태|중"],
        ["아쟁", "황|황<|중|임"], ["가야금", "황|- - -태<|중|임"], ["대금", "황|태|중|임"]
      ];
      const ok = await jgbDoc.adopt({
        v: 2, activePart: 0, tempoBpmUserSet: true, jangdan: "",
        controls: { beats: "4", gakCount: "1", gakBeats: "", hwangPitch: "63", tempoBpm: "120",
          tempoBpmGak: "120", playFromGak: "1", scoreView: true, wantJangdan: false, playSigimsae: true },
        parts: parts.map(([instrument, melody], i) => ({
          id: i + 1, name: instrument, instrument, melody, lyrics: "", muted: false, cellStyles: {}
        }))
      }, false);
      if (!ok || jgbDoc.badCount()) throw Error("숨표 검사 악보");
      const { events, total } = jgbAudioEvents(), sr = 24000;
      const ctx = new OfflineAudioContext(1, sr * total * parts.length, sr);
      if (recorded) await jgbInstruments.prepare(ctx, events);
      const notes = jgbInstruments.arrange(events);
      for (const n of notes) {
        if (!!n.zone !== recorded) throw Error("검사 음원 종류가 다릅니다.");
        jgbInstruments.schedule(ctx, ctx.destination, n, n.part * total, 0, total);
      }
      const audio = (await ctx.startRendering()).getChannelData(0);
      return parts.map((_, i) => {
        const at = (i * total + 1) * sr;
        const peak = (a, b) => audio.subarray(at + a * sr, at + b * sr)
          .reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        return [peak(-.3, -.06), peak(-.015, -.002), peak(.04, .28)];
      });
    }, recorded);
    assert.ok(levels.every(([a, , b]) => a > .001 && b > .001), "숨표 앞뒤 음이 빠짐");
    assert.ok(levels.slice(0, -1).every(([, gap]) => gap < 1e-6), "숨표에 소리가 남음 " + JSON.stringify(levels));
    assert.ok(levels.at(-1)[1] > .001, "숨표 없는 대금까지 끊김");
    console.log("✓", recorded ? "실연" : "합성", "숨표, 이음, 한 활, 짧게 뜯은 줄의 여운과 성부별 재발음");
  }
  await checkBreaths(true);
  if (!process.env.JGB_WEB_ORIGIN) {
    await open();
    await checkBreaths(false);
  }


  assert.equal(await page.locator("#webSound a").getAttribute("href"), "docs/jeongak-credits.html");
  await page.goto(site + "/docs/jeongak-credits.html");
  assert.equal(await page.locator('a[href*="gugak.go.kr/digitaleum/front/monotone/"]').count(), 10);
  if (!process.env.JGB_WEB_ORIGIN) {
    await open();
    fetched.length = 0;
    fail = "piri-art-";
    let r = await render();
    assert.ok(r.all && /일부 시김새/.test(r.status));
    assert.deepEqual(r.synth, []);
    fail = "";
    r = await render();
    assert.equal(r.rows[4][0][1], "미는표");
    assert.equal(fetched.length, expected.size + 1);
    await open();
    fail = "haegeum-";
    r = await render();
    assert.ok(!r.all && /해금.*합성음/.test(r.status));
    assert.deepEqual([...new Set(r.synth)], ["해금"]);
    fail = "";
    await page.evaluate(() => { window.synthLog.length = 0; });
    r = await render();
    assert.ok(r.all && !r.synth.length);
    console.log("✓ 주법 파일이 손상되면 기본 실연 사용, 악기 한 벌이 손상되면 해당 악기만 합성, 복구 후 재시도");
  }
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const options = engine === "chromium" ? { channel: "chrome", args: ["--mute-audio"] } : {};
  const browser = await api[engine].launch({ headless: true, ...options });
  try { await check(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
