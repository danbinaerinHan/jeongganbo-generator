// 실행: node tools/check-listen-loop.cjs (Chrome과 playwright 또는 playwright-core 필요)
// 새 프로필의 로컬 편집기에서 실제 마우스 드래그와 재생 시계를 함께 검사한다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

async function openPage(browser, options = {}) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1226 }, ...options });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", r => r.request().url().startsWith("file:") ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem("jgb_welcome_v1", "1"));
  return {page, errors};
}

const editor = pathToFileURL(path.join(__dirname, "../editor.html")).href;
async function check(browser) {
  const {page, errors} = await openPage(browser);
  await page.goto(editor);

  const el = s => page.locator(s);
  const click = s => el(s).click();
  const cell = (g, c) => el(`#sheet rect[data-play-gak="${g - 1}"][data-play-cell="${c - 1}"]:not(.play-from-number)`);
  const card = el(".cell-editor input");
  const marks = el("#sheet .listen-loop-cell:visible");
  const clear = el("#listenLoopClear");
  const label = el("#listenLoopLabel");
  const time = () => el("#playSeekRange").inputValue();
  async function center(target) {
    const { x, y, width, height } = await target.boundingBox();
    return [x + width / 2, y + height / 2];
  }
  async function drag(from, to) {
    await from.hover();
    const a = await center(from), b = await center(to);
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 10 });
    await page.mouse.up();
    await clear.waitFor();
    assert.equal(await card.count(), 0);
  }
  async function noLoop() {
    await clear.waitFor({ state: "hidden" });
    assert.equal(await marks.count(), 0);
  }
  // 12정간, 60 BPM에서 한 칸이 정확히 1초다. 끝 칸의 뒷부분까지 진행한 뒤
  // 다음 칸을 짚지 않고 첫 칸으로 돌아오는지 재생 막대와 위치 표시를 함께 본다.
  async function playingAt(g, c, min = 0, max = 1) {
    const start = (g - 1) * 12 + c - 1;
    await page.waitForFunction(({ position, lo, hi }) => {
      const t = Number(document.querySelector("#playSeekRange").value);
      return document.querySelector("#btnPlayLbl").textContent === "일시정지" &&
        document.querySelector("#playSeekGak").textContent.trim() === position &&
        t >= lo && t < hi;
    }, { position: g + "각 · " + c + "정간", lo: start + min, hi: start + max });
  }
  async function wrapsFromTo(lastG, lastC, firstG, firstC) {
    await playingAt(lastG, lastC, 0.72);
    const next = await page.waitForFunction(last => {
      const current = document.querySelector("#playSeekGak").textContent.trim();
      return current !== last && current;
    }, lastG + "각 · " + lastC + "정간");
    assert.equal(await next.jsonValue(), firstG + "각 · " + firstC + "정간");
    await playingAt(firstG, firstC, 0, 0.5);
  }

  await click("#ndCreate");
  for (const [g, c, note] of [[1, 1, "황"], [1, 2, "태"], [1, 3, "임"], [1, 4, "남"],
                              [1, 12, "무"], [2, 1, "중"], [2, 2, "태"]]) {
    await cell(g, c).click();
    await card.fill(note);
    await card.press("Escape");
  }
  await click("#cursorSelect");
  await cell(1, 4).click();
  await cell(1, 9).click({ modifiers: ["Meta"] });
  const selected = () => el("#melSelHint b").first().textContent();
  assert.equal(await selected(), "정간 2칸");
  const before = await el("#melody").inputValue();
  await click("#cursorPlay");
  await noLoop();

  await drag(cell(1, 2), cell(1, 3));
  assert.equal(await marks.count(), 2);
  assert.match(await label.innerText(), /1각.*2정간.*3정간/);
  await playingAt(1, 2);
  await wrapsFromTo(1, 3, 1, 2);
  await page.keyboard.press("Space");
  assert.equal(await el("#btnPlayLbl").textContent(), "이어하기");
  const paused = await time();
  await page.waitForTimeout(250);
  assert.equal(await time(), paused);
  assert.equal(await marks.count(), 2);
  await page.keyboard.press("Space");
  await playingAt(1, 3);
  await clear.click();
  await noLoop();
  await playingAt(1, 4);

  // 역방향으로 각 경계를 넘겨도 읽는 차례대로 두 칸만 반복한다.
  await drag(cell(2, 1), cell(1, 12));
  assert.equal(await marks.count(), 2);
  assert.match(await label.innerText(), /1각.*12정간.*2각.*1정간/);
  await playingAt(1, 12);
  await wrapsFromTo(2, 1, 1, 12);
  await cell(1, 4).click();
  await noLoop();
  await playingAt(1, 4);

  await drag(cell(1, 9), cell(1, 4));
  assert.equal(await marks.count(), 6);
  await page.keyboard.press("Escape");
  await el("#cursorSelect.on").waitFor();
  assert.ok(await el("#btnStop").isDisabled());
  assert.equal(await selected(), "정간 2칸");
  assert.equal(await el("#melody").inputValue(), before);
  await click("#cursorPlay");
  await noLoop();
  assert.deepEqual(errors, []);
  await page.close();
  console.log("통과 — 정간 드래그 반복, 양 끝 정간 포함, 역방향·각 경계, 일시정지, 해제, 편집 선택 보존");
}

// 화면의 시계와 별개로 실제 Web Audio에 예약한 음과 장구 타점을 검사한다.
async function checkSound(browser) {
  const {page, errors} = await openPage(browser);
  await page.addInitScript(() => {
    window.starts = { notes: [], hits: [] };
    for (const [type, key] of [[OscillatorNode, "notes"], [AudioBufferSourceNode, "hits"]]) {
      const start = type.prototype.start;
      type.prototype.start = function (...args) {
        window.starts[key].push({ at: args[0], hz: this.frequency?.value });
        return start.apply(this, args);
      };
    }
  });
  await page.goto(editor);
  const el = s => page.locator(s);
  const cell = n => el("#sheet .tour-lane-mel").nth(n - 1);
  await el("#ndJangdanPreset").selectOption("blank");
  await el("#ndCreate").click();
  // 1정간의 황이 2~3정간으로 이어진다. 4정간의 태와 장구는 반복에 섞이면 안 된다.
  for (const [target, note] of [[cell(1), "황"], [cell(4), "태"],
      [el(".tour-lane-jd").nth(1), "기덕"], [el(".tour-lane-jd").nth(3), "덩"]]) {
    await target.click();
    await el(".cell-editor input").fill(note);
    await page.keyboard.press("Escape");
  }
  await el("#playSettingsToggle").click();
  // 이 검사는 발진기 주파수와 장구 타점을 대조한다. 실연 음원 반복은 check-editor-voices에서 검사한다.
  await el("#playSound").selectOption("sine");
  await el("#tempoBpm").fill("120");
  await el("#playSettingsToggle").click();
  await el("#cursorPlay").click();
  await page.evaluate(() => { window.starts = { notes: [], hits: [] }; });
  await cell(2).dragTo(cell(3));
  await page.waitForFunction(() => window.starts.notes.length >= 3);
  const { notes, hits } = await page.evaluate(() => window.starts);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + " ≠ " + b);
  assert.equal(notes.length, hits.length);
  for (const [i, note] of notes.entries()) {
    near(note.hz, 311.127);
    near(note.at, notes[0].at + i);  // 두 정간은 120 BPM에서 1초, 매 회차마다 지연이 없어야 한다.
    near(hits[i].at, note.at - 0.15);  // 기덕은 본 타에 앞서 시작한다.
  }
  await el("#btnStop").click();
  assert.equal(await el("#sheet .listen-loop-cell").count(), 2);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector("#playSeekGak").textContent === "1각 · 2정간" &&
    document.querySelector("#btnPlayLbl").textContent === "일시정지");
  await el("#listenFromStart").click();
  assert.equal(await el("#sheet .listen-loop-cell").count(), 0);
  assert.equal(await el("#playSeekGak").innerText(), "1각 · 1정간");
  assert.deepEqual(errors, []);
  await page.close();
  console.log("통과 — 지속음·장구 구간 경계, 반복 간격, 정지 후 다시 듣기, 처음부터");
}

async function checkTouch(browser) {
  const {page, errors} = await openPage(browser, { hasTouch: true, viewport: { width: 1440, height: 900 } });
  await page.goto(editor);
  const el = s => page.locator(s);
  const cell = n => el("#sheet .tour-lane-mel").nth(n - 1);
  await el("#ndCreate").click();
  await cell(1).click();
  await el(".cell-editor input").fill("황");
  await page.keyboard.press("Escape");
  await el("#cursorPlay").click();
  await el("#zoomVal").click();
  await el("#zoomCell").click();
  await page.setViewportSize({ width: 390, height: 570 });
  await el("#sheet").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await cell(1).scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", {
    type: "touch" + type, touchPoints: type === "End" ? [] : [{ x, y }]
  });
  const start = await cell(1).boundingBox(), area = await el("#sheetArea").boundingBox();
  const x = start.x + start.width / 2, y = start.y + start.height / 2;
  await touch("Start", x, y);
  for (let i = 1; i <= 8; i++) await touch("Move", x, y + (area.y + area.height - 5 - y) * i / 8);
  await page.waitForFunction(() => document.querySelectorAll("#sheet .listen-loop-cell").length === 12);
  await touch("End");
  await el("#listenLoopClear").waitFor();
  assert.equal(await el("#sheet .listen-loop-cell").count(), 12);
  await el("#btnStop").click();
  await cell(3).scrollIntoViewIfNeeded();
  const c = await cell(3).boundingBox();
  await touch("Start", c.x + c.width * 0.3, c.y + c.height / 2);
  await touch("Move", c.x + c.width * 0.7, c.y + c.height / 2);
  await touch("End");
  assert.equal(await el("#listenLoopLabel").innerText(), "1각 3정간");
  assert.equal(await el("#sheet .listen-loop-cell").count(), 1);
  await cell(2).tap();
  assert.equal(await el("#sheet .listen-loop-cell").count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("통과 — 작은 화면 터치 드래그, 가장자리 자동 스크롤, 한 정간 반복, 탭으로 해제");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
  try { await check(browser); await checkSound(browser); await checkTouch(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
