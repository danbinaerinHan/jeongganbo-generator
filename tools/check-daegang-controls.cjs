// 실행: node tools/check-daegang-controls.cjs (Chrome과 playwright 또는 playwright-core 필요)
// 새 프로필에서 로컬 편집기만 연다. SVG에서 선율과 장단의 경계를 각각 직접 검사한다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route("**/*", r => r.request().url().startsWith("file:") ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem("jgb_welcome_v1", "1"));
  await page.goto(pathToFileURL(path.join(__dirname, "../editor.html")).href);
  const el = s => page.locator(s);
  const click = s => el(s).click();
  const step = n => click(`#daegangTools button[data-step="${n}"]`);
  const style = value => click(`#daegangTools button[data-line="${value}"]`);
  const melody = el("#sheet .tour-lane-mel").first();
  const jangdan = el("#sheet .tour-lane-jd").first();
  async function openSettings() {
    if (!await el("#daegangTools").isVisible()) {
      if (await el("#sidebarOpen").isVisible()) await click("#sidebarOpen");
      await click('button[data-tab="doc"]');
    }
    await el("#daegangTools").waitFor();
  }

  // 칸의 가로 중심을 지나는 선만 본다. 각마다 길이가 달라지면 선의 수도 다르다.
  // 점선과 이중선 아래에 원래 실선이 남아 있으면 틈이 메워지므로 그것도 검사한다.
  async function boundaries(lane, beats, expected, style) {
    const lines = await lane.evaluate((hit, beats) => {
      const x = hit.x.baseVal.value + hit.width.baseVal.value / 2;
      const top = hit.y.baseVal.value, height = hit.height.baseVal.value;
      return [...hit.ownerSVGElement.querySelectorAll("line")].filter(line => {
        const a = line.x1.baseVal.value, b = line.x2.baseVal.value;
        return Math.min(a, b) < x && Math.max(a, b) > x && line.y1.baseVal.value === line.y2.baseVal.value;
      }).map(line => ({
        at: (line.y1.baseVal.value - top) / height,
        type: line.classList.contains("daegang-line") ? line.dataset.style : null,
        dash: line.getAttribute("stroke-dasharray")
      })).filter(l => l.at > 0.5 && l.at < beats - 0.5).sort((a, b) => a.at - b.at);
    }, beats);
    const rows = lines.filter(l => l.type).map(l => Math.round(l.at));
    assert.deepEqual(rows, style === "double" ? expected.flatMap(n => [n, n]) : expected);
    for (const n of expected) {
      const segment = lines.filter(l => Math.round(l.at) === n);
      assert.equal(segment.length, style === "double" ? 2 : 1, n + "정간 경계에 겹쳐 그린 선이 있습니다.");
      for (const line of segment) {
        assert.equal(line.type, style);
        if (style === "dashed") assert.match(line.dash, /[1-9]/);
        else assert.equal(line.dash, null);
      }
      if (style === "double") assert.ok(segment[0].at < n && segment[1].at > n);
    }
  }

  const pairs = [2, 4, 6, 8, 10];
  const both = async (rows, type) => {
    assert.equal(await el("#daegangLine").inputValue(), type);
    await boundaries(melody, 12, rows, type);
    await boundaries(jangdan, 12, rows, type);
  };
  await el("#ndJangdanPreset").selectOption("blank");
  assert.equal(await el("#ndDaegangLine").inputValue(), "solid");
  await click('#ndDaegangTools button[data-step="2"]');
  await click('#ndDaegangTools button[data-line="dashed"]');
  await click("#ndCreate");
  await both(pairs, "dashed");

  await openSettings();
  await step("auto");
  await both([3, 6, 9], "dashed");
  await step("none");
  await both([], "dashed");
  await step(4);
  await both([4, 8], "dashed");
  await step(2);
  await style("solid");
  await both(pairs, "solid");
  await style("double");
  await both(pairs, "double");
  await page.emulateMedia({ media: "print" });
  assert.ok(await el("#sheet line.daegang-line").first().evaluate(line =>
    !!line.getClientRects().length && getComputedStyle(line).visibility === "visible" && !line.closest(".no-print")));
  await page.emulateMedia({ media: "screen" });
  await page.reload();
  await both(pairs, "double");
  await openSettings();
  assert.equal(await el('#daegangTools [data-line="double"]').getAttribute("aria-pressed"), "true");
  await el("#daegang").fill("3 3");
  await el("#daegang").press("Enter");
  assert.ok((await el("#daegangMessage").innerText()).trim(), "합계가 맞지 않으면 대강 입력칸에서 알려야 합니다.");
  await both(pairs, "double");
  await el("#daegang").fill("2 2 4 4");
  await click("#daegangApply");
  await both([2, 4, 8], "double");

  // 두 번째 각만 5정간이다. 기본 간격을 바꿔도 직접 넣은 5정간의 예외는 남는다.
  await el("#gakBeats").fill("2:5");
  await el("#gakBeats").press("Enter");
  await el("#daegang").fill("3 2 4 3, 5: 2 3");
  await el("#daegang").press("Enter");
  const second = el('#sheet rect[data-play-gak="1"][data-play-cell="0"]:not(.play-from-number)').first();
  await both([3, 5, 9], "double");
  await boundaries(second, 5, [2], "double");
  await step(2);
  await style("dashed");
  await both(pairs, "dashed");
  await boundaries(second, 5, [2], "dashed");
  assert.match(await el("#daegang").inputValue(), /5\s*:\s*2\s+3/);

  // 선 종류가 문서에 저장되기 이전의 악보를 같은 브라우저에서 연다.
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem("jgb_state_v1"));
    if (doc.controls.daegangLine !== "dashed") throw new Error("선 종류가 문서에 저장되지 않았습니다.");
    delete doc.controls.daegangLine;
    localStorage.setItem("jgb_state_v1", JSON.stringify(doc));
  });
  await page.reload();
  await both(pairs, "solid");
  await boundaries(second, 5, [2], "solid");
  await openSettings();
  await step(2);
  await el("#beats").fill("13");
  await el("#beats").press("Enter");
  assert.match(await el("#daegang").inputValue(), /^2 2 2 2 2 2 1, 5: 2 3$/);
  await boundaries(melody, 13, [2, 4, 6, 8, 10, 12], "solid");
  await boundaries(second, 5, [2], "solid");
  await el("#beats").fill("12");
  await el("#beats").press("Enter");
  await step("auto");
  await page.reload();
  await both([3, 6, 9], "solid");
  await boundaries(second, 5, [2], "solid");
  await openSettings();
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await el("#daegangTools").evaluate(t => t.scrollWidth <= t.clientWidth));
  // 실제 장단을 먼저 골라도 분절·선 종류만 바꾸면 구음은 그대로 남는다.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.removeItem("jgb_state_v1"));
  await page.reload();
  const preset = await el("#ndJangdanPreset option").filter({ hasText: "가곡 10박" }).getAttribute("value");
  await el("#ndJangdanPreset").selectOption(preset);
  assert.equal(await el("#ndDaegang").inputValue(), "7 3");
  await click('#ndDaegangTools [data-step="2"]');
  await click('#ndDaegangTools [data-line="double"]');
  assert.equal(await el("#ndJangdanPreset").inputValue(), preset);
  await click("#ndCreate");
  assert.match(await el("#jangdan").inputValue(), /덩/);
  await boundaries(melody, 10, [2, 4, 6, 8], "double");
  await boundaries(jangdan, 10, [2, 4, 6, 8], "double");
  assert.deepEqual(errors, []);
  console.log("통과 — 새 문서·설정 대강 간격, 선율과 장단의 실선·점선·이중선, 각별 예외, 저장 및 이전 문서");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
