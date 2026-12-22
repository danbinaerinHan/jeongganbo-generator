// 실행: node tools/check-listen-mode.cjs (Chrome과 playwright 또는 playwright-core 필요)
// 빈 프로필에서 로컬 편집기를 연다. 음소거는 이 검사에 쓰는 Chrome에만 적용한다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();

async function openEditor(browser) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1226 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route("**/*", r => r.request().url().startsWith("file:") ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem("jgb_welcome_v1", "1"));
  await page.goto(pathToFileURL(path.join(__dirname, "../editor.html")).href);
  return { page, errors };
}

async function check(browser) {
  const { page, errors } = await openEditor(browser);
  const el = s => page.locator(s);
  const click = s => el(s).click();
  const cell = n => el("#sheet .tour-lane-mel").nth(n - 1);
  const third = el("#sheet .tour-lane-cell").first();
  const card = el(".cell-editor input");
  const melody = () => el("#melody").inputValue();
  const savedStart = async () => assert.equal(await el("#playFromGak").inputValue(), "3");
  async function enter() {
    await click("#cursorPlay");
    await el("body.listen-mode").waitFor();
    assert.equal(await card.count(), 0, "재생 모드에서 입력창이 닫혀야 합니다.");
  }
  async function exited(mode) {
    await el("body.listen-mode").waitFor({ state: "detached" });
    await el("#cursor" + mode + ".on").waitFor();
    assert.ok(await el("#btnStop").isDisabled(), "재생 모드를 나가면 소리가 멈춰야 합니다.");
  }
  // 기본 12정간, 60 BPM. 각·정간 표시와 재생 막대의 실제 시각을 함께 확인한다.
  async function playingAt(gak, beat) {
    const label = gak + "각 · " + beat + "정간";
    const offset = (gak - 1) * 12 + beat - 1;
    await page.waitForFunction(({ label, offset }) => {
      const time = Number(document.querySelector("#playSeekRange").value);
      return document.querySelector("#playSeekGak").textContent.trim() === label &&
        document.querySelector("#btnPlayLbl").textContent === "일시정지" &&
        time >= offset && time < offset + 1;
    }, { label, offset });
    assert.ok(await el("#btnStop").isEnabled());
    assert.equal(await card.count(), 0, "정간을 눌러도 입력창이 열리면 안 됩니다.");
    await savedStart();
  }

  await click("#ndCreate");
  await enter();
  await click("#listenFromStart");
  await el("#listenHint").waitFor();
  assert.match(await el("#listenHint").innerText(), /없|비어|빈 악보|먼저|입력해|넣어/);
  assert.ok(await el("#btnStop").isDisabled());
  await click("#listenExit");
  await exited("Input");

  // 시작 각을 따로 두어 정간 재생과 '처음부터'가 저장값을 덮어쓰는지 검사한다.
  for (const [target, note] of [[cell(1), "황"], [cell(4), "태"], [cell(9), "임"], [third, "남"]]) {
    await target.click();
    await card.fill(note);
    await card.press("Escape");
  }
  await click("#playSettingsToggle");
  await el("#playFromGak").fill("3");
  await click("#playSettingsToggle");
  await cell(4).click();
  const before = await melody();
  await enter();
  const follow = el("#listenFollow");
  const wasFollowing = await follow.isChecked();
  await follow.setChecked(!wasFollowing);
  assert.equal(await follow.isChecked(), !wasFollowing);
  await follow.setChecked(wasFollowing);
  await cell(4).click();
  await playingAt(1, 4);
  await third.click();
  await playingAt(3, 1);
  await click('#sheet text.gak-num[data-play-gak="1"]');
  await playingAt(2, 1);
  await click("#btnPlay");
  assert.equal(await el("#btnPlayLbl").textContent(), "이어하기");
  await cell(9).click();
  await playingAt(1, 9);
  // 일시정지 상태에서 위치 표시만 바뀐 경우를 걸러낸다.
  await page.waitForFunction(() => Number(document.querySelector("#playSeekRange").value) > 8.1);
  await click("#listenFromStart");
  await playingAt(1, 1);
  await page.keyboard.press("Escape");
  await exited("Input");
  await savedStart();
  assert.equal(await melody(), before);

  // 떨어진 두 칸을 선택한 채로 들어가도 삭제·시김새 추가가 악보에 닿지 않아야 한다.
  await click("#cursorSelect");
  await cell(4).click();
  await cell(9).click({ modifiers: ["Meta"] });
  const count = () => el("#melSelHint b").first().textContent();
  assert.equal(await count(), "정간 2칸");
  await enter();
  await page.keyboard.press("Delete");
  await page.keyboard.down("1");
  try { await cell(4).click(); } finally { await page.keyboard.up("1"); }
  await playingAt(1, 4);
  assert.equal(await melody(), before);
  await click("#btnStop");
  assert.ok(await el("#btnStop").isDisabled());
  await cell(9).click();
  await playingAt(1, 9);
  await page.keyboard.press("Escape");
  await exited("Select");
  assert.equal(await count(), "정간 2칸");
  await cell(4).click({ modifiers: ["Meta"] });
  assert.equal(await count(), "정간 1칸");
  await savedStart();
  assert.equal(await melody(), before);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("통과 — 빈 악보 안내, 정간 재생·이동·재개, 처음부터, 시작 각 및 선택 보존, 재생 모드 종료");
}

async function checkJanggu(browser) {
  const { page, errors } = await openEditor(browser);
  const click = s => page.locator(s).click();
  await page.locator("#ndJangdanPreset").selectOption("blank");
  await click("#newDocModal .nd-optional summary");
  for (const instrument of ["편경", "편종"]) {
    await click("#ndPartAdd");
    await page.locator("#ndParts select").last().selectOption(instrument);
  }
  await click("#ndCreate");
  await page.locator("#sheet .tour-lane-jd").first().click();
  await page.locator(".cell-editor input").fill("덩");
  await page.keyboard.press("Escape");
  // 음이 비어 있는 총보라도 각마다 장단이 나오고 모든 열에 재생 위치가 있어야 한다.
  assert.deepEqual(await page.evaluate(() => {
    const a = window.jgbAudioEvents();
    return [a.events.length, a.janggu.length, a.total, ...a.marks.map(m => m.length)];
  }), [0, 8, 96, 96, 96]);
  const otherPart = '#sheet rect.no-print[data-play-gak="0"][data-play-cell="2"]:not(.play-from-number)';
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/janggu-audio.js", async r => { await gate; await r.continue(); });
  await click("#cursorPlay");
  const request = page.waitForRequest("**/janggu-audio.js");
  await click(otherPart);
  await request;
  await click("#listenExit");
  release();
  await page.waitForFunction(() => !!window.JANGGU_AUDIO);
  assert.ok(await page.locator("#btnStop").isDisabled(), "모드 종료 뒤 음원이 도착해도 재생하지 않는다.");

  await click("#cursorPlay");
  await click(otherPart);
  await page.waitForFunction(() => document.querySelector("#btnPlayLbl").textContent === "일시정지");
  assert.equal(await page.locator("#playSeekGak").innerText(), "1각 · 3정간");
  assert.equal(await page.locator("#sheet .play-hi:visible").count(), 2);
  await page.keyboard.press("Space");
  assert.equal(await page.locator("#btnPlayLbl").textContent(), "이어하기");
  await click("#zoomVal");
  await click("#zoomCell");
  await page.setViewportSize({ width: 390, height: 740 });
  await page.waitForFunction(() => {
    const area = document.querySelector("#sheetArea").getBoundingClientRect();
    const rect = document.querySelector("#sheet .play-hi").getBoundingClientRect();
    return rect.width > 0 && rect.left >= area.left && rect.right <= area.right &&
      rect.top >= area.top && rect.bottom <= area.bottom;
  });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#sheet .tour-lane-mel").count(), 12);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("통과 — 장단만 있는 총보, 장구 로딩 중 취소, 두 악기 위치 표시, 일시정지 중 화면 따라가기");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
  try { await check(browser); await checkJanggu(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
