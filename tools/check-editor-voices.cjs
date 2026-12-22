// 실행: node tools/check-editor-voices.cjs
// Chrome과 playwright-core가 필요하다. 별도 설치 경로는 PLAYWRIGHT_CORE로 받는다.
// 새 프로필에서 임시 악보를 열고, 실제 Web Audio 출력 버스에서 음량을 잰다.
// 웹 실연 → 웹 음원 차단 → 로컬 전용 음원(설치 시) 순으로 검사한다.
// JGB_WEB_ORIGIN=https://umulsai.com 으로 배포한 웹 편집기의 실연 경로만 검사할 수 있다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  if (process.env.PLAYWRIGHT_CORE) return require(process.env.PLAYWRIGHT_CORE);
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

const root = path.resolve(__dirname, "..");
const publicOrigin = "https://editor.test";
const voices = ["가야금", "거문고", "해금", "아쟁", "대금", "피리", "양금", "편종", "편경", "방향"];
const assets = ["gayageum", "geomungo", "haegeum", "ajaeng", "daegeum", "piri", "yanggeum", "pyeonjong", "pyeongyeong", "banghyang"];
const setting = "jgb_play_sound_v1";

// 그래프와 실제 재생 시계는 그대로 둔다. 음원 종류와 시작 시각을 기록하고
// destination으로 가는 노드에 분석기를 병렬로 이어 무음인 경우도 걸러낸다.
function monitor() {
  localStorage.setItem("jgb_welcome_v1", "1");
  const taps = [], seen = new WeakSet(), stats = new WeakMap();
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...args) {
    const result = connect.call(this, to, ...args);
    if (to === this.context.destination && !seen.has(this)) {
      seen.add(this);
      const meter = this.context.createAnalyser();
      meter.fftSize = 2048;
      connect.call(this, meter);
      taps.push([meter, new Float32Array(meter.fftSize)]);
    }
    return result;
  };
  function level() {
    let value = 0;
    for (const [meter, data] of taps) {
      if (meter.context.state !== "running") continue;
      meter.getFloatTimeDomainData(data);
      let energy = 0;
      for (const x of data) energy += x * x;
      value = Math.max(value, Math.sqrt(energy / data.length));
    }
    return value;
  }
  function describe(buf) {
    if (!buf) return { rms: 0, signature: "" };
    if (stats.has(buf)) return stats.get(buf);
    const x = buf.getChannelData(0), step = Math.max(1, Math.floor(x.length / 4096));
    let energy = 0, n = 0;
    for (let i = 0; i < x.length; i += step) { energy += x[i] * x[i]; n++; }
    const rms = Math.sqrt(energy / n);
    const info = { rms, signature: [buf.length, buf.sampleRate, rms.toFixed(7)].join("/") };
    stats.set(buf, info);
    return info;
  }
  const log = [];
  for (const [node, kind] of [[AudioBufferSourceNode, "buffer"], [OscillatorNode, "osc"]]) {
    const start = node.prototype.start;
    node.prototype.start = function (...args) {
      const result = start.apply(this, args);
      log.push({ kind, at: args[0] ?? this.context.currentTime,
        ...(kind === "buffer" ? describe(this.buffer) : { type: this.type, freq: this.frequency.value }) });
      return result;
    };
  }
  window.voiceProbe = { log, level };
}

async function check(browser, recorded, web = false) {
  const live = web && process.env.JGB_WEB_ORIGIN;
  const site = live ? new URL(live).origin : publicOrigin;
  const fetched = [];
  const editor = recorded ? pathToFileURL(path.join(root, "editor.html")).href : site + "/editor.html";
  console.log(web ? "웹 · 실연 음원 " + site : recorded ? "로컬 파일 · 실연 음원" : "웹 음원 차단 · 합성 대체음");
  const page = await browser.newPage({ offline: !live, viewport: { width: 2160, height: 1200 } });
  page.setDefaultTimeout(live ? 26000 : 8500);
  const errors = [], files = new Set();
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => {
    if (req.url().includes("/jeongak-audio/")) files.add(req.url());
    if (req.url().includes("/jeongak-web/")) fetched.push(new URL(req.url()).pathname.split("/").pop());
  });
  page.on("requestfailed", req => {
    if (req.url().includes("/jeongak-audio/") && !req.url().includes("/__qa-missing__/")) errors.push("음원 로드 실패 " + req.url());
  });
  // 계정·통계 요청 없이 새 브라우저의 임시 문서로만 검사한다.
  await page.route(/^https?:/, r => {
    const { origin, pathname } = new URL(r.request().url());
    const code = /^\/(editor\.html|js\/[\w.-]+\.js|css\/[\w.-]+\.css)$/.test(pathname);
    const audio = web && /^\/assets\/jeongak-web\/[\w.-]+$/.test(pathname);
    if (recorded || origin !== site || r.request().method() !== "GET" || !(code || audio)) return r.abort();
    return live ? r.continue() : r.fulfill({ path: path.join(root, pathname) });
  });
  await page.addInitScript(monitor);
  const locator = s => page.locator(s);
  const click = s => locator(s).click();
  const sound = locator("#playSound");
  const time = async () => Number(await locator("#playSeekRange").inputValue());
  const reset = () => page.evaluate(() => { voiceProbe.log.length = 0; });
  const entries = () => page.evaluate(() => voiceProbe.log);
  const waitPlaying = () => page.waitForFunction(() => document.querySelector("#btnPlayLbl").textContent === "일시정지");
  const audible = async (label, kind) => {
    try {
      const level = await page.waitForFunction(kind => {
        const { log, level } = voiceProbe;
        if (!log.some(e => kind === "buffer" ? e.kind === "buffer" && e.rms > 1e-5 :
          kind === "sine" ? e.kind === "osc" && e.type === "sine" : true)) return false;
        const rms = level();
        return Number.isFinite(rms) && rms > 1e-5 ? rms : false;
      }, kind);
      return await level.jsonValue();
    } catch (error) {
      throw new Error(label + " 출력 확인 실패 " + JSON.stringify((await entries()).slice(0, 4)), { cause: error });
    }
  };
  async function adopt(list, activePart = 0, scoreView = false) {
    // 화면 표시 이름과 악기 이름을 달리해 제목으로 음색을 추측하는 오류를 잡는다.
    const ok = await page.evaluate(({ list, activePart, scoreView }) => jgbDoc.adopt({
      v: 2, activePart, tempoBpmUserSet: true, jangdan: "",
      controls: { title: "재생 검사", beats: "4", gakCount: "2", gakBeats: "", hwangPitch: "63",
        tempoBpm: "120", tempoBpmGak: "120", playFromGak: "1", scoreView,
        wantJangdan: false, playJanggu: false, playSigimsae: true, palSound: true, palInsert: false },
      parts: list.map((instrument, i) => ({ id: i + 1, name: "성부 " + (i + 1), instrument,
        melody: "황|태|중|임\n남|임|중|태", lyrics: "", muted: false, cellStyles: {} }))
    }, false), { list, activePart, scoreView });
    assert.equal(ok, true);
    assert.equal(await page.evaluate(() => jgbAudioEvents().total), 4);
  }
  async function view(i) {
    await click("#viewToggle");
    await locator("#viewPop button").nth(i + 1).click(); // -1은 총보
  }
  async function checkEvents(expected, lanes = expected.length) {
    const data = await page.evaluate(() => {
      const { events, voices, marks } = jgbAudioEvents();
      return { voices, lanes: marks.length, pairs: events.map(e => [e.part, e.instrument]) };
    });
    assert.equal(data.voices, expected.length);
    assert.equal(data.lanes, lanes);
    assert.equal(data.pairs.length, expected.length * 8);
    for (const [idx, name] of expected) {
      assert.equal(data.pairs.filter(([i, instrument]) => idx === i && name === instrument).length, 8, name + " 파트 번호·악기");
    }
  }
  async function mode(value) {
    await click("#playSettingsToggle");
    await sound.selectOption(value);
    if (await sound.isVisible()) await click("#playSettingsToggle");
    assert.equal(await sound.inputValue(), value);
    const prefs = await page.evaluate(key => [localStorage.getItem(key), "playSound" in jgbDoc.state().controls], setting);
    assert.deepEqual(prefs, [value, false]);
  }
  async function stop() {
    await click("#btnStop");
    await locator("#playSeek").waitFor({ state: "hidden" });
    assert.ok(await locator("#btnStop").isDisabled());
    await page.waitForFunction(() => voiceProbe.level() < 1e-6);
  }
  async function palette() {
    if (!await locator("#palSound").isVisible()) await click("#paletteToggle");
    assert.ok(await locator("#palSound").isChecked());
    assert.ok(!await locator("#palInsert").isChecked());
    await reset();
    await locator('#notePalette [title^="‘황’"]').first().click();
  }
  try {
    await page.goto(editor, { waitUntil: "load" });
    if (await locator("#ndCreate").isVisible()) await click("#ndCreate");
    assert.equal(await sound.count(), 1, "재생 설정의 음색 선택");
    assert.equal(await sound.inputValue(), "instrument");
    await adopt(voices);
    await checkEvents([[0, voices[0]]]);
    assert.equal(files.size, 0, "편집만 할 때는 악기 음원을 받지 않는다");

    assert.equal(fetched.length, 0, "편집만 할 때는 공개 음원도 받지 않는다");

    // 합성 대체음도 버퍼를 쓰므로, 음원 파일이 있어도 합성 경로로 빠지는 경우를 구별한다.
    const watchSynth = () => page.evaluate(() => {
      const synth = window.jgbSynthVoice;
      voiceProbe.synth = [];
      window.jgbSynthVoice = function (...args) {
        voiceProbe.synth.push(args[2]);
        return synth.apply(this, args);
      };
    });
    await watchSynth();
    const signatures = new Map();
    for (const [i, name] of voices.entries()) {
      if (i) await view(i);
      await checkEvents([[i, name]]);
      const before = files.size;
      await page.waitForFunction(() => voiceProbe.level() < 1e-6);
      await palette();
      const rms = await audible(name + " 미리듣기", "buffer");
      const samples = (await entries()).filter(e => e.kind === "buffer" && e.rms > 1e-5);
      if (web) {
        assert.equal(files.size, 0);
        assert.equal(fetched.length, i + 2, "목록 한 번, 미리 들은 악기당 한 번");
        assert.ok(fetched.at(-1).startsWith(assets[i] + "-") && !fetched.at(-1).includes("-art-"));
        assert.equal(await locator("#webSoundStatus").textContent(), "실연 음원 준비됨");
      } else if (recorded) {
        assert.ok(files.size > before, name + " 음원 파일이 로드되지 않음");
        assert.ok([...files].some(url => new URL(url).pathname.endsWith("/" + assets[i] + ".js")), name + " 음원 경로");
      } else {
        assert.equal(files.size, 0, name + " 공개판에서 비공개 음원 요청");
        assert.equal(await page.evaluate(() => voiceProbe.synth.at(-1)), name, name + " 합성 미리듣기");
      }
      signatures.set(name, samples.map(s => s.signature).join(","));
      await page.waitForFunction(() => voiceProbe.level() < 1e-6);
      await reset();
      await click("#btnPlay");
      await waitPlaying();
      const solo = await audible(name + " 파트보", "buffer");
      await stop();
      console.log("✓", name, "미리듣기 / 파트보 RMS", rms.toFixed(5), solo.toFixed(5));
    }
    assert.equal(new Set(signatures.values()).size, voices.length, "같은 율명을 눌러도 악기마다 다른 표본이 필요합니다.");
    await page.waitForFunction(() => voiceProbe.level() < 1e-6);
    await locator("#palSound").uncheck();
    await reset();
    await locator('#notePalette [title^="‘황’"]').first().click();
    await page.waitForTimeout(180);
    assert.equal((await entries()).length, 0, "미리듣기 끄기");

    await adopt(["가야금", "대금", "해금"], 1, true);
    await checkEvents([[0, "가야금"], [1, "대금"], [2, "해금"]]);
    const mute = () => locator("#partsList .part-mute").nth(1).evaluate(el => el.click());
    await mute();
    await checkEvents([[0, "가야금"], [2, "해금"]], 3);
    await reset();
    await click("#btnPlay");
    await waitPlaying();
    await audible("총보", "buffer");
    const buffers = (await entries()).filter(e => e.kind === "buffer" && e.rms > 1e-5);
    const onset = Math.min(...buffers.map(e => e.at));
    const unison = buffers.filter(e => e.at < onset + .06);
    assert.ok(new Set(unison.map(e => e.signature)).size >= 2, "첫 정간에 두 악기가 동시에 울려야 합니다.");
    await stop();
    await view(1);
    await checkEvents([], 1);
    await mute();
    await checkEvents([[1, "대금"]]);
    console.log("✓ 총보 동시 재생, 음소거, 파트보 전환");

    await reset();
    await click("#btnPlay");
    await waitPlaying();
    await audible("대금 파트", "buffer");
    // 편성에서 활성 파트의 악기를 바꿔도 처음으로 돌아가지 않아야 한다.
    await page.waitForFunction(() => +document.querySelector("#playSeekRange").value > .35);
    await reset();
    const from = await time();
    await locator("#partsList .part-inst").nth(1).selectOption("피리", { force: true });
    await checkEvents([[1, "피리"]]);
    await audible("재생 중 악기 변경", "buffer");
    assert.ok((await time()) >= from - .10);
    await locator("#playSeekRange").evaluate(el => {
      el.value = "1.65";
      for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
    });
    await page.waitForFunction(() => +document.querySelector("#playSeekRange").value >= 1.65);
    for (const next of ["sine", "instrument"]) {
      await reset();
      const before = await time();
      await mode(next);
      await waitPlaying();
      const after = await time();
      assert.ok(after >= before - .10 && after <= before + .65, next + " 전환 시 위치 " + before + " → " + after);
      await audible(next, next === "sine" ? "sine" : "buffer");
      if (next === "sine") assert.ok((await entries()).every(e => e.kind === "osc" && e.type === "sine"));
      await page.waitForFunction(t => +document.querySelector("#playSeekRange").value >= t + .08, after);
    }
    await click("#btnPlay");
    assert.equal(await locator("#btnPlayLbl").textContent(), "이어하기");
    const paused = await time();
    await page.waitForTimeout(250);
    assert.equal(await time(), paused);
    await click("#btnPlay");
    await waitPlaying();
    await stop();
    console.log("✓ 탐색, 재생 중 음색 전환, 일시정지와 정지");

    await click("#cursorPlay");
    const cell = i => locator('#sheet rect[data-play-gak="0"][data-play-cell="' + i + '"]:not(.play-from-number)').first();
    await reset();
    await cell(1).dragTo(cell(2));
    await locator("#listenLoopClear").waitFor();
    await waitPlaying();
    await audible("반복 구간", "buffer");
    const position = (lo, hi) => page.waitForFunction(([lo, hi]) => {
      const t = +document.querySelector("#playSeekRange").value;
      return t >= lo && t < hi;
    }, [lo, hi]);
    await position(1.15, 1.5);
    await position(.5, .85);
    assert.equal(await locator("#playSeekGak").textContent(), "1각 · 2정간");
    const pass = (await entries()).filter(e => e.kind === "buffer" && e.rms > 1e-5);
    assert.ok(pass.some(e => Math.abs(e.at - pass[0].at - 1) < .01), "두 정간을 정확히 1초마다 반복");
    await click("#listenLoopClear");
    await position(1.52, 2.2);
    await stop();
    await click("#listenExit");
    console.log("✓ 실제 악보 드래그, 두 정간 반복과 해제");

    // 떠이어표를 푼 세 음은 같은 꾸밈음 묶음이다. 이음 칸에 걸린 농음은
    // 시작 기호와 분리하고, 해금의 곁줄은 대금으로 섞이지 않아야 한다.
    await adopt(["해금", "대금"], 1, true);
    const groups = await page.evaluate(async () => {
      const d = structuredClone(jgbDoc.state());
      d.parts[0].lyrics = "{세로표}|||";
      d.parts[1].melody = "청임{떠이어표}|-{농음표}|청중{니레}|황";
      await jgbDoc.adopt(d, false);
      const { events } = jgbAudioEvents();
      const wind = events.filter(e => e.part === 1);
      const first = wind.filter(e => e.cell === 0);
      const bow = events.find(e => e.part === 0);
      d.controls.playSigimsae = false;
      await jgbDoc.adopt(d, false);
      return { count: first.length, shared: first.every(e => e.group === first[0].group),
        marks: first[0].group.marks, later: first[0].group.later,
        next: wind.find(e => e.cell === 2).group.marks, bow: bow.group.marks,
        plain: jgbAudioEvents().events.every(e => !e.group.marks.length && !e.group.later.length) };
    });
    assert.deepEqual(groups, { count: 3, shared: true, marks: ["떠이어표"],
      later: [{ t: .5, marks: ["농음표"] }], next: ["니레"], bow: ["세로표"], plain: true });
    console.log("✓ 떠이어표·니레, 이음 칸의 농음, 해금 곁줄과 민음 설정");

    if (recorded || web) {
      assert.deepEqual(await page.evaluate(() => voiceProbe.synth), [], "실연 음원을 불러온 뒤 합성 대체음이 울림");
    } else {
      const ornament = await page.evaluate(async () => {
        const d = structuredClone(jgbDoc.state());
        d.controls.playSigimsae = true;
        await jgbDoc.adopt(d, false);
        const { events, total } = jgbAudioEvents(), ctx = new OfflineAudioContext(1, 24000 * total, 24000);
        const wind = events.filter(e => e.part === 1);
        await jgbInstruments.prepare(ctx, wind);
        const notes = jgbInstruments.arrange(wind);
        voiceProbe.synth.length = 0;
        for (const note of notes) jgbInstruments.schedule(ctx, ctx.destination, note, 0, 0, total);
        const data = (await ctx.startRendering()).getChannelData(0);
        return { same: notes.length === wind.length && notes.every((n, i) => !n.zone && n.key === wind[i].midi),
          synth: voiceProbe.synth, audible: notes.every(n =>
            data.subarray(Math.round(n.t * 24000), Math.round((n.t + n.dur) * 24000)).some(x => Math.abs(x) > .001)) };
      });
      assert.ok(ornament.same && ornament.audible && ornament.synth.length > 3 && ornament.synth.every(ins => ins === "대금"),
        "공개판 떠이어표·니레의 각 분박을 대금으로 합성");
      assert.ok(await page.evaluate(() => !window.JGB_VOICES || !Object.keys(JGB_VOICES).length), "공개판에 비공개 음원이 포함됨");
    }
    await adopt(["편종", "all"]);
    await checkEvents([[0, "편종"]]);
    await reset();
    await click("#btnPlay");
    await audible("편종", "buffer");
    await stop();
    await view(1);
    await checkEvents([[1, "all"]]);
    await palette();
    await audible("미지정 악기", "buffer");
    assert.equal((await entries()).filter(e => e.kind === "buffer" && e.rms > 1e-5).map(e => e.signature).join(","),
      signatures.get("가야금"), "악기 미지정 시 가야금 표본");
    if (web) {
      assert.equal(fetched.length, 11, "파트보·총보·탐색에서 음원을 재사용한다");
      assert.equal(await locator("#webSound").getAttribute("hidden"), null);
    }
    // 기본 악기는 음원을 불러올 때만 적용하고, 문서의 "all"이나 지정된 편성은 그대로 둔다.
    const def = locator("#playDefaultInstrument");
    await click("#playSettingsToggle");
    assert.ok(await def.isVisible() && await def.isEnabled());
    assert.equal(await def.inputValue(), "가야금");
    assert.deepEqual((await def.locator("option").evaluateAll(opts => opts.map(o => o.value))).sort(), [...voices].sort());
    if (web) {
      const size = page.viewportSize();
      await page.setViewportSize({ width: 480, height: 320 });
      const pop = locator("#playPop");
      await pop.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await click("#playSettingsToggle");
      await click("#playSettingsToggle");
      const box = await def.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 480 && box.y >= 0 && box.y + box.height <= 320);
      assert.equal(await pop.evaluate(el => el.scrollTop), 0, "창을 다시 열면 기본 악기가 바로 보임");
      await page.setViewportSize(size);
    }
    await def.selectOption("대금");
    await click("#playSettingsToggle");
    assert.deepEqual(await page.evaluate(() => {
      const doc = jgbDoc.state();
      return [doc.parts.map(p => p.instrument), "playDefaultInstrument" in doc.controls];
    }), [["편종", "all"], false]);
    await page.waitForFunction(() => voiceProbe.level() < 1e-6);
    await palette();
    await audible("기본 악기 미리듣기", "buffer");
    assert.equal((await entries()).filter(e => e.kind === "buffer" && e.rms > 1e-5).map(e => e.signature).join(","),
      signatures.get("대금"), "악기를 지정하지 않은 파트에서 고른 악기로 미리듣기");
    await page.waitForFunction(() => voiceProbe.level() < 1e-6);
    await view(-1);
    const arranged = () => page.evaluate(() => [...new Set(jgbInstruments.arrange(jgbAudioEvents().events).map(n => n.ins))]);
    assert.deepEqual(await arranged(), ["편종", "대금"]);
    await click("#btnPlay");
    await waitPlaying();
    await position(.3, 1.5);
    await click("#playSettingsToggle");
    await reset();
    const playingFrom = await time();
    await def.selectOption("해금");
    await audible("재생 중 기본 악기 바꾸기", "buffer");
    assert.ok((await time()) >= playingFrom - .10);
    assert.deepEqual(await arranged(), ["편종", "해금"]);
    await checkEvents([[0, "편종"], [1, "all"]]);
    await click("#playSettingsToggle");
    await stop();
    console.log("✓ 미지정 파트만 기본 악기 적용, 미리듣기, 악보 보존, 재생 중 기본 악기 변경");

    // 먼저 고른 악기의 로드가 끝나도 마지막 요청이 준비되기 전에는 첫 박을 시작하지 않는다.
    await page.evaluate(() => {
      const { prepare, arrange } = jgbInstruments;
      voiceProbe.gates = [];
      voiceProbe.starts = [];
      jgbInstruments.arrange = events => {
        const notes = arrange(events);
        voiceProbe.starts.push([...new Set(notes.map(n => n.ins))]);
        return notes;
      };
      jgbInstruments.prepare = (...args) => Promise.all([
        prepare(...args), new Promise(resolve => voiceProbe.gates.push(resolve))
      ]);
      voiceProbe.restore = () => Object.assign(jgbInstruments, { prepare, arrange });
    });
    await reset();
    await click("#btnPlay");
    await click("#playSettingsToggle");
    await def.selectOption("피리");
    await def.selectOption("양금");
    assert.equal(await page.evaluate(() => voiceProbe.gates.length), 3);
    await page.evaluate(() => { voiceProbe.gates[1](); voiceProbe.gates[0](); });
    assert.equal(await locator("#btnPlayLbl").textContent(), "준비 중");
    assert.equal((await entries()).length, 0);
    await page.evaluate(() => voiceProbe.gates[2]());
    await audible("준비 중 기본 악기 변경", "buffer");
    assert.deepEqual(await page.evaluate(() => { voiceProbe.restore(); return voiceProbe.starts; }), [["편종", "양금"]]);
    await stop();
    console.log("✓ 음원 준비 중 연이어 바꾼 기본 악기는 마지막 선택으로 한 번만 재생");
    await mode("sine");
    if (web) assert.ok(await locator("#webSound").evaluate(el => el.hidden));
    assert.ok(await def.isDisabled());
    await palette();
    await audible("사인파 미리듣기", "sine");
    assert.ok((await entries()).every(e => e.kind === "osc" && e.type === "sine"));
    fetched.length = 0;
    await page.reload({ waitUntil: "load" });
    assert.equal(await sound.inputValue(), "sine");
    await adopt(["가야금"]);
    assert.equal(await def.inputValue(), "양금", "새로고침과 다른 악보 열기 후에도 기본 악기 유지");
    assert.equal(await sound.inputValue(), "sine");
    await reset();
    await click("#btnPlay");
    await audible("다시 열기 후 사인파", "sine");
    assert.ok((await entries()).every(e => e.kind === "osc" && e.type === "sine"));
    await stop();
    assert.equal(fetched.length, 0, "사인파는 음원을 받지 않는다");
    await mode("instrument");
    assert.ok(await def.isEnabled());
    assert.deepEqual(await arranged(), ["가야금"], "지정한 악기가 기본 악기보다 우선");
    // 다시 연 페이지에서는 악기 파일을 아직 로드하지 않았다. 준비 중 정지한
    // 요청이 비동기 디코딩이 끝나면서 뒤늦게 재생되는지도 검사한다.
    await reset();
    await page.evaluate(() => {
      document.querySelector("#btnPlay").click();
      document.querySelector("#btnStop").click();
    });
    await page.waitForTimeout(550);
    assert.ok(await locator("#btnStop").isDisabled());
    assert.equal(await locator("#btnPlayLbl").textContent(), "재생");
    assert.equal((await entries()).length, 0, "준비 중 취소한 악기가 뒤늦게 시작됨");
    console.log("✓ 기본 악기, 브라우저 음색 설정 유지, 문서 분리, 준비 중 취소");

    if (!recorded) {
      assert.deepEqual([...files], [], "공개판에서 비공개 음원을 요청함");
      assert.deepEqual(errors, []);
      console.log(web ? "✓ 웹 열 악기 실연, 음원 재사용, 비공개 음원 요청 0건"
        : "✓ 웹 음원 누락 시 열 악기 합성, 시김새 분박 재생, 비공개 음원 요청 0건");
      return;
    }

    // 파일 환경에서 음원 폴더를 잠시 비어 있는 경로로 바꾸고 복구한다.
    await adopt(["피리"]);
    await watchSynth();
    const originalDir = await page.evaluate(() => {
      const dir = window.JGB_VOICE_DIR;
      window.JGB_VOICE_DIR = dir + "__qa-missing__/";
      return dir;
    });
    await reset();
    await click("#btnPlay");
    await audible("피리 음원 누락 시 합성 대체음");
    assert.ok(await page.evaluate(() => voiceProbe.synth.includes("피리") && !window.JGB_VOICES?.피리));
    await stop();
    await page.evaluate(dir => { window.JGB_VOICE_DIR = dir; }, originalDir);
    await reset();
    await page.evaluate(() => { voiceProbe.synth.length = 0; });
    await click("#btnPlay");
    await audible("피리 파일 복구 후 표본", "buffer");
    assert.ok(await page.evaluate(() => !!window.JGB_VOICES?.피리 && !voiceProbe.synth.length));
    await stop();
    assert.deepEqual(errors, []);
    console.log("✓ 음원 파일 누락 시 대체음과 파일 복구 후 재시도");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio", "--disable-background-networking"] });
  try {
    await check(browser, false, true);
    if (process.env.JGB_WEB_ORIGIN) return;
    await check(browser, false);
    if (fs.existsSync(path.join(root, "assets/jeongak-audio/location.js")) &&
        assets.every(name => fs.existsSync(path.join(require("node:os").homedir(), "data/nia-gugak/jeongak-audio", name + ".js")))) {
      await check(browser, true);
    } else {
      console.log("로컬 실연 음원 세트가 없어 실연판 검사를 건너뜁니다.");
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
