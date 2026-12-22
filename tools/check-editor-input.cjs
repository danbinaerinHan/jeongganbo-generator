// 실행: node tools/check-editor-input.cjs (Chrome과 playwright 또는 playwright-core 필요)
// 실제 편집기를 빈 브라우저 프로필에 열고, 외부 요청과 사용자 저장소는 사용하지 않는다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1226 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(4500);
  await page.route("**/*", r => r.request().url().startsWith("file:") ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem("jgb_welcome_v1", "1"));
  await page.goto(pathToFileURL(path.join(__dirname, "../editor.html")).href);
  const el = s => page.locator(s);
  const click = s => el(s).click();
  const cell = n => el("#sheet .tour-lane-mel").nth(n - 1);
  const third = el("#sheet .tour-lane-cell").first();
  const card = el(".cell-editor input");
  const mark = k => el('#melMarks [data-token="' + k + '"]');
  const text = async (g, c) => (await el("#melody").inputValue()).split("\n")[g - 1].split("|")[c - 1].trim();
  async function fill(n, value) {
    await cell(n).click();
    await card.fill(value);
    await card.press("Escape");
  }
  async function drag(start, end, shift = false) {
    const a = await start.boundingBox(), b = await end.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
    if (shift) await page.keyboard.up("Shift");
  }
  const count = async n => assert.equal(await el("#melSelHint b").first().textContent(), "정간 " + n + "칸");
  await el("#ndJangdanPreset").selectOption("blank");
  await click("#newDocModal .nd-optional summary");
  await click("#ndPartAdd");
  await el("#ndParts select").selectOption("편종");
  await click("#ndCreate");
  const labels = await el("#sheet .gak-num").allTextContents();
  assert.ok(labels.includes("장단"));
  assert.deepEqual(labels.filter(n => n !== "장단"), ["1","2","3","4","5","6","7","8"]);
  await cell(4).click();
  await card.fill("황");
  assert.equal(await el("#notePalette .phead").count(), 12);
  assert.ok(await el("#paletteWrap").evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await click('.pal-view[data-view="orn"]');
  assert.equal(await el(".orn-instrument:visible").inputValue(), "편종");
  await click('#notePalette .sym-groups [data-stem="flow"]');
  await click('.pal-view[data-view="yul"]');
  await mark("<").click();
  assert.equal(await card.inputValue(), "황{흘림표}<");
  assert.equal(await text(1, 4), "황{흘림표}<");
  assert.equal((await el("#melody").inputValue()).split("|").at(-1).trim(), "");
  await card.fill("임 태");
  await card.evaluate(t => t.setSelectionRange(1, 1));
  await click('.pal-view[data-view="orn"]');
  await mark("<").click();
  assert.equal(await card.inputValue(), "임< 태");
  await third.click();
  await card.fill("임");
  await card.press("Shift+ArrowUp");
  assert.equal(await card.inputValue(), "청임");
  await click("#playSettingsToggle");
  await click("#playFromHere");
  assert.equal(await el("#playFromGak").inputValue(), "3");
  await click("#playSettingsToggle");
  await el(".orn-instrument:visible").selectOption("편경");
  await el(".sym-category").selectOption("길이·반복");
  assert.equal(await el("#notePalette .sym-groups .ornchip").count(), 7);
  for (const [n, id, name] of [[1,"fermata-long","겹늘임표"], [2,"length-dot-top","길이표·점위"],
      [3,"length-dot-bottom","길이표·점아래"], [5,"repeat-section","반복표"]]) {
    await cell(n).click();
    await card.fill("황");
    await click('#notePalette .sym-groups [data-stem="' + id + '"]');
    assert.equal(await text(1, n), "황{" + name + "}");
    assert.ok(await page.evaluate(key => [...document.querySelectorAll("#sheet image")]
      .some(i => i.getAttribute("href") === window.SYM_DATA[key]), id));
  }
  await el(".sym-category").selectOption("");
  await cell(6).click();
  await card.fill("남 임");
  await card.evaluate(t => t.setSelectionRange(1, 1));
  await el("#notePalette .sym-search-input").click();
  await page.keyboard.insertText("반복표");
  await click("#notePalette .sym-groups [data-stem='repeat-section']");
  assert.equal(await text(1, 6), "남{반복표} 임");
  await cell(10).click();
  await mark("쉼").click();
  await click("#notePalette .sym-groups [data-stem='repeat-section']");
  assert.equal(await text(1, 10), "쉼{반복표}");
  for (const [n, name] of [[7, "흘림표"], [8, "미는표"]]) {
    await fill(n, "{" + name + "}");
    assert.ok(await cell(n).evaluate(hit => {
      const r = hit.getBoundingClientRect();
      return [...document.querySelectorAll("#sheet image")].some(img => {
        const a = img.getBoundingClientRect();
        const x = (a.x + a.width / 2 - r.x) / r.width, y = (a.y + a.height / 2 - r.y) / r.height;
        return x > .82 && x < .95 && y > .82 && y < .95;
      });
    }));
  }
  await fill(9, "태{미는표@80,1,2} 임<");
  await cell(9).click();
  await click("#melInputPos");
  await page.waitForFunction(() => Number(document.querySelector("#playSeekRange").value) >= 8);
  assert.ok(Number(await el("#playSeekRange").inputValue()) < 10);
  assert.equal(await el("#playFromGak").inputValue(), "3");
  await click("#btnStop");
  await click("#cursorSelect");
  await drag(cell(7), cell(10));
  await click("#rangePlay");
  await page.waitForFunction(() => Number(document.querySelector("#playSeekRange").value) >= 6);
  assert.ok(Number(await el("#playSeekRange").inputValue()) < 8);
  await click("#btnStop");
  await drag(cell(1), cell(5));
  await count(5);
  await cell(3).click({modifiers: ["Meta"]});
  await count(4);
  await cell(9).click({modifiers: ["Control"]});
  await count(5);
  await click("#octaveUp");
  assert.equal(await text(1, 3), "황{길이표·점아래}");
  assert.equal(await text(1, 5), "청황{반복표}");
  assert.equal(await text(1, 9), "청태{미는표@80,1,2} 청임<");
  await page.keyboard.press("Shift+ArrowDown");
  assert.equal(await text(1, 9), "태{미는표@80,1,2} 임<");
  await page.keyboard.press("Meta+z");
  assert.equal(await text(1, 9), "청태{미는표@80,1,2} 청임<");
  await drag(cell(1), third, true);
  await count(3);
  await page.keyboard.press("Shift+ArrowUp");
  assert.equal(await text(3, 1), "중청임");
  await page.keyboard.press("Shift+ArrowUp");
  assert.match(await el("#melSelHint").textContent(), /음역/);
  await drag(cell(1), third);
  await count(25);
  await click("#sidebarOpen");
  await click('button[data-tab="layout"]');
  await el("#gakNumPos").selectOption("top");
  assert.ok((await el("#sheet .gak-num").first().boundingBox()).y < (await cell(1).boundingBox()).y);
  await click("#sidebarToggle");
  await page.reload();
  assert.equal(await el("#gakNumPos").inputValue(), "top");
  assert.equal(await text(1, 5), "청황{반복표}");
  await page.setViewportSize({width: 1220, height: 760});
  await click("#cursorInput");
  await cell(4).click();
  await click("#zoomVal");
  await click("#zoomCell");
  const box = await cell(4).boundingBox(), sheet = await el("#sheetArea").boundingBox();
  assert.ok(box.height >= 59 && box.x >= sheet.x && box.x + box.width <= sheet.x + sheet.width);
  assert.ok(box.y >= sheet.y && box.y + box.height <= sheet.y + sheet.height);
  await page.emulateMedia({ media: "print" });
  assert.equal(await el("#sheet .gak-num").first().isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("통과 — 입력 위치, 기호, 정간 재생, 선택, 옥타브, 실행 취소, 각 번호와 저장");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
