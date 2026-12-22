// Offline browser regression. Run with node tools/check-editor-language.cjs.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

async function check(browser) {
  const page = await browser.newPage({viewport: {width: 1366, height: 820}, reducedMotion: "reduce"});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", r => r.request().url().startsWith("file:") ? r.continue() : r.abort());
  await page.goto(pathToFileURL(path.join(__dirname, "../editor.html")).href + "?lang=en");
  const el = selector => page.locator(selector);
  const click = selector => el(selector).click();
  const toggle = () => click("#topBar [data-language-switch]");
  const cell = i => el("#sheet .tour-lane-mel").nth(i - 1);
  const field = el(".cell-editor input");
  const search = el("#notePalette .sym-search-input");
  const pitch = name => click('#notePalette .pitch-row.shown [data-en-aria^="' + name + ' ·"]');
  const snapshot = () => page.evaluate(() => JSON.stringify({
    state: window.jgbDoc.state(), playback: window.jgbAudioEvents(),
    glyphs: [...document.querySelectorAll("#sheet svg text")].map(n => n.textContent)
  }));

  await click("#wcSkip");
  await click("#newDocModal .nd-optional summary");
  await el("#ndTitle").fill("공유마당");
  await click("#ndCreate");
  await cell(1).click();
  assert.equal(await el(".pitch-row.shown .pi").count(), 12);
  await field.fill("- ");
  await pitch("Jung");
  await click('.pal-view[data-view="orn"]');
  await search.click();
  await search.fill("Push");
  await el('#notePalette .ornchip[data-stem="push"]').first().click();
  assert.equal(await field.inputValue(), "- 중{미는표}");
  await search.click();
  await search.fill("Nire");
  assert.ok(await el('#notePalette [data-stem="nire"]').count());
  await toggle();
  assert.equal(await search.inputValue(), "Nire");
  await toggle();
  await search.fill("Daegeum");
  assert.ok(await el("#notePalette .ornchip:visible").count());
  await search.fill("");
  await cell(2).click();
  await field.fill("{떠이어표}");
  await click('.pal-view[data-view="yul"]');
  await click('.pitch-register [data-octave="1"]');
  await pitch("Im +1");
  assert.equal(await field.inputValue(), "{떠이어표}청임");
  await field.press("Escape");
  const before = await snapshot();
  assert.equal(await el("#title").inputValue(), "공유마당");
  await toggle();
  assert.equal(await el("html").getAttribute("lang"), "ko");
  assert.equal(await el(".pitch-row:visible").count(), 5);
  assert.equal(await snapshot(), before);
  await toggle();
  assert.equal(await el(".pitch-row:visible").count(), 1);
  assert.equal(await el(".pitch-row.shown").getAttribute("data-octave"), "1");
  assert.equal(await snapshot(), before);
  await click("#btnPlay");
  await page.waitForFunction(() => +document.querySelector("#playSeekRange").value > .1);
  const pos = () => el("#playSeekRange").evaluate(e => +e.value);
  const t = await pos();
  await toggle();
  assert.equal(await el("#btnPlayLbl").textContent(), "일시정지");
  await toggle();
  assert.equal(await el("#btnPlayLbl").textContent(), "Pause");
  assert.ok(await pos() >= t);
  await click("#btnStop");
  for (const width of [1024, 768, 390, 360, 320]) {
    await page.setViewportSize({width, height: 790});
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const overflow = await page.evaluate(() => [...document.querySelectorAll(
      "#topBar, #paletteTabs .ribbon-btn, .pal-views, #notePalette .pitch-row.shown, #melodyRibbon"
    )].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 2).map(e => e.id || e.className));
    assert.deepEqual(overflow, [], "Control overflow at " + width + "px: " + overflow);
  }
  assert.deepEqual(errors, []);
  console.log("PASS bilingual editor: pitches, ornaments, search, title, score, audio and responsive controls");
}

(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true, args:["--mute-audio"]});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(String(e.stack).slice(0, 900)); process.exitCode = 1; });
