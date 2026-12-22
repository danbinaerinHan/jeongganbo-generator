// node tools/check-editor-tour.cjs — 로컬 편집기에서 둘러보기와 도움말 연결을 확인한다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

async function check(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route("**/*", r => r.request().url().startsWith("file:") ? r.continue() : r.abort());
  await page.goto(pathToFileURL(path.join(__dirname, "../editor.html")).href);
  const el = selector => page.locator(selector);
  const next = () => el("#tourNext").click();
  const shortcut = text => el(".tour-shortcuts button").filter({ hasText: text }).click();
  const tab = () => el("#sidebar .tab.active").getAttribute("data-tab");

  // 강조한 부분이 안내창 뒤에 가려지거나 화면 밖에 있으면 시연을 볼 수 없다.
  async function spotlight(selector) {
    const card = await el("#tourCard").boundingBox();
    const hole = await el("#tourHole").boundingBox();
    const target = await el(selector).first().boundingBox();
    assert.ok(target && hole && card, selector);
    const cx = target.x + target.width / 2, cy = target.y + target.height / 2;
    assert.ok(hole.x <= cx && hole.x + hole.width >= cx && hole.y <= cy && hole.y + hole.height >= cy, selector);
    assert.ok(hole.y >= 0 && hole.y + hole.height <= height && hole.x >= 0 && hole.x + hole.width <= width, selector);
    assert.ok(hole.y >= card.y + card.height || hole.y + hole.height <= card.y ||
      hole.x >= card.x + card.width || hole.x + hole.width <= card.x, width + "px " + selector);
  }
  await el("#wcTour").click();
  await shortcut("구간 반복");
  await spotlight("#cursorPlay");
  await next();
  await spotlight("#tourFx .fx-playing.on");
  await next();
  assert.equal(await el("#tourFx .fx-loop.on").count(), 3);
  await spotlight("#tourFx .fx-loop.on");
  await next();
  assert.equal(await el("#tourFx").count(), 0);
  assert.equal(await el("#tourNext").innerText(), "목록으로");
  await next();

  await shortcut("대강선");
  assert.equal(await tab(), "doc");
  await next();
  await spotlight("#daegangTools");
  await next();
  assert.equal(await tab(), "parts");
  await next();
  assert.equal(await tab(), "layout");
  await spotlight("#gakNumPos");
  await next();

  await shortcut("가로 선택");
  await next();
  const row = await el("#tourFx .fx-sel.on").evaluateAll(cells => cells.map(c => c.getBoundingClientRect().y));
  assert.equal(row.length, 3);
  assert.equal(new Set(row).size, 1);
  await spotlight("#tourFx .fx-sel.on");
  await next();
  assert.equal(await el("#tourFx .fx-sel.on").count(), 2);
  await next();
  assert.equal((await el("#tourFx .fx-note text").allTextContents()).join(""), "潢汰㳞");
  await el("#tourSkip").click();
  await el("#ndCreate").click();

  if (width >= 1200) {
    const state = () => page.evaluate(() => ({
      tab: document.querySelector("#sidebar .tab.active").dataset.tab,
      melody: document.querySelector("#melody").value,
      zoom: document.querySelector("#zoomVal").textContent,
      top: document.querySelector("#sheetArea").scrollTop
    }));
    await el("#sheetArea").evaluate(e => { e.scrollTop = e.scrollHeight; });
    const before = await state();
    await el("#btnHelp").click();
    await el('.help-tab[data-help="start"]').click();
    assert.match(await el(".help-pane.active").innerText(), /재생 모드/);
    await el("#helpTourBtn").click();
    await shortcut("구간 반복");
    await next();
    await spotlight("#tourFx .fx-playing.on");
    await el("#tourPrev").click();
    await el("#tourPrev").click();
    await next(); // 전체 보기
    const visited = [];
    while (!await el("#tourCard.tour-panel").count()) {
      const title = await el("#tourTitle").innerText();
      assert.ok(!visited.includes(title), title);
      visited.push(title);
      await el("#tourBody").click();
      await next();
    }
    // 파일로 열 때 cloud.js가 게시·공유 버튼을 숨기므로 그 안내도 생략된다.
    const titles = await page.evaluate(() => Object.entries(window.TOUR_TEXT.steps)
      .filter(([id]) => id !== "share" || document.querySelector("#btnPublish").getClientRects().length)
      .map(([, step]) => step.title));
    assert.deepEqual(visited.sort(), titles.sort());
    await next();
    assert.deepEqual(await state(), before);
    console.log("전체 보기 " + visited.length + "단계, 종료 후 작업 화면 복원 확인");
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width + "×" + height + " 재생·구간 반복, 설정, 구간 편집 확인");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const [w, h] of [[1440, 900], [768, 768], [390, 844], [320, 640]]) await check(browser, w, h);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
