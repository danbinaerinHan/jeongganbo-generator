// 실행: node tools/check-board-images.cjs (Chrome + playwright 또는 playwright-core)
// BOARD_ROOT로 다른 배포 폴더를 검사할 수 있다. 모든 요청은 메모리와 로컬 파일에서 끝난다.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();
const root = path.resolve(process.env.BOARD_ROOT || path.join(__dirname, ".."));
const origin = "https://board.test";

async function check(browser) {
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 1080, height: 800 } });
  const errors = [], writes = [], reads = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  let post, replies, serial = 0;
  const info = ({ image, ...row }) => row.hidden ? { id: row.id, hidden: true }
    : { ...row, has_image: !!image, created_at: new Date().toISOString() };

  function rpc(name, p) {
    if (name === "admin_me") return {};
    if (name === "board_get") {
      assert.equal(p.p_id, post.id);
      return { post: info(post), replies: replies.map(info) };
    }
    if (name === "board_image") {
      assert.equal(p.p_post, post.id);
      reads.push(p.p_reply);
      const row = p.p_reply == null ? post : replies.find(r => r.id === p.p_reply);
      assert.ok(row?.image && !row.hidden, "첨부가 없거나 숨긴 항목의 그림 요청");
      return { image: row.image };
    }
    if (name === "admin_board_hide_reply") {
      replies.find(r => r.id === p.p_reply).hidden = p.p_hidden;
      return {};
    }
    writes.push(name);
    if (name.endsWith("_image") && !(name === "board_update_image" && p.p_image === null)) {
      assert.match(p.p_image, /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/);
      assert.ok(Buffer.from(p.p_image.split(",")[1], "base64").length <= 524288);
    } else if (!name.endsWith("_image")) assert.ok(!("p_image" in p));
    const row = { body: p.p_body, author: p.p_author, mine: true };
    if (name.endsWith("_image")) row.image = p.p_image;
    switch (name.replace(/_image$/, "")) {
      case "board_post":
        replies = [];
        post = { id: "post" + ++serial, title: p.p_title, votes: 0, ...row };
        return { id: post.id };
      case "board_update":
        assert.equal(p.p_id, post.id);
        Object.assign(post, row, { title: p.p_title });
        return {};
      case "board_reply": case "admin_board_reply": {
        assert.equal(p.p_post, post.id);
        const id = replies.length + 1, staff = name.startsWith("admin_");
        replies.push({ ...row, id, is_staff: staff, mine: !staff });
        return { id };
      }
      default: throw new Error("예상하지 못한 호출 " + name);
    }
  }

  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), file = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (file === "/js/analytics.js") return route.fulfill({ body: "" });
    if (file === "/js/cloud-config.js") return route.fulfill({
      contentType: "application/javascript", body: 'window.JGB_CLOUD = { url: location.origin, key: "test" };'
    });
    if (file.startsWith("/rest/v1/rpc/")) {
      try { return await route.fulfill({ json: rpc(file.split("/").pop(), req.postDataJSON()) }); }
      catch (e) { errors.push(e.message); console.error(e); return route.fulfill({ status: 400, json: {} }); }
    }
    if (!/^\/(board\.html|(?:js|css|assets)\/)/.test(file)) return route.abort();
    return route.fulfill({ path: path.join(root, file) }).catch(() => route.abort());
  });

  const el = s => page.locator(s);
  const newForm = "#bdNewForm", replyForm = "#bdReplyForm";
  const preview = form => el(form + " .bd-attach-preview img");
  const submit = form => el(form + " button[type=submit]").click();
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1), "화면 가로 넘침");
  await page.goto(origin + "/board.html#new");
  const png = { name: "악보.png", mimeType: "image/png", buffer: await page.screenshot() };
  async function attach(form, file, testInvalid = false) {
    const input = el(form + " input[type=file]"), error = el(form + " .bd-attach-error");
    if (testInvalid) {
      await input.setInputFiles(form === newForm
        ? { name: "문서.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") }
        : { name: "손상.png", mimeType: "image/png", buffer: Buffer.from("broken") });
      await error.waitFor();
      assert.ok((await error.textContent()).trim());
      assert.ok(!await preview(form).isVisible());
    }
    const previous = await preview(form).isVisible() && await preview(form).getAttribute("src");
    if (testInvalid) {
      // 처음 고를 때는 본문 붙여넣기와 끌어놓기 경로도 확인한다.
      await el(form + " textarea").evaluate((target, { paste, name, type, data }) => {
        const dt = new DataTransfer();
        dt.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, { type }));
        target.dispatchEvent(paste ? new ClipboardEvent("paste", { clipboardData: dt })
          : new DragEvent("drop", { dataTransfer: dt, bubbles: true }));
      }, { paste: form === newForm, name: file.name, type: file.mimeType, data: file.buffer.toString("base64") });
    } else {
      const opened = page.waitForEvent("filechooser");
      await el(form + " .bd-attach-choose").click();
      await (await opened).setFiles(file);
    }
    if (previous) await page.waitForFunction(([sel, src]) =>
      document.querySelector(sel + " .bd-attach-preview img")?.getAttribute("src") !== src, [form, previous]);
    await preview(form).waitFor();
    await preview(form).evaluate(img => img.decode());
    assert.ok(!await error.isVisible());
    await fits();
  }
  async function remove(form) {
    await el(form + " button.bd-attach-remove").click();
    await preview(form).waitFor({ state: "hidden" });
  }
  async function zoom(container) {
    const img = el(container + " .bd-picture img");
    await el(container).scrollIntoViewIfNeeded();
    await img.waitFor();
    await img.evaluate(i => i.decode());
    await img.click();
    await el("dialog#bdZoom[open] img").evaluate(i => i.decode());
    await page.keyboard.press("Escape");
    await el("#bdZoom").waitFor({ state: "hidden" });
    await fits();
  }

  await el("#bdNewTitle").fill("첨부 확인");
  await el("#bdNewBody").fill("정간 예시");
  await attach(newForm, png, true);
  await remove(newForm);
  await attach(newForm, png);
  await submit(newForm);
  await zoom("#bdPost");
  await el("#bdPostEdit").click();
  await preview(newForm).waitFor();
  await el("#bdNewBody").fill("본문만 수정");
  await submit(newForm);
  await zoom("#bdPost");
  assert.equal(await el("#bdPostBody").textContent(), "본문만 수정");

  await page.setViewportSize({ width: 360, height: 740 });
  const jpg = { name: "답변.jpg", mimeType: "image/jpeg", buffer: await page.screenshot({ type: "jpeg" }) };
  const original = post.image;
  await el("#bdPostEdit").click();
  await preview(newForm).waitFor();
  await attach(newForm, jpg);
  await submit(newForm);
  await zoom("#bdPost");
  assert.ok(post.image !== original, "수정 화면에서 첨부 교체");
  await el("#bdReplyBody").fill("댓글 예시");
  await attach(replyForm, jpg, true);
  await remove(replyForm);
  await attach(replyForm, jpg);
  await submit(replyForm);
  await zoom("#bdReplyList");
  assert.ok(!await preview(replyForm).isVisible());
  await el("#bdPostEdit").click();
  await preview(newForm).waitFor();
  await remove(newForm);
  await submit(newForm);
  await el("#bdPost").waitFor();
  assert.equal(post.image, null);
  assert.equal(await el("#bdPost .bd-picture img:visible").count(), 0);

  await page.evaluate(() => sessionStorage.setItem("jgb_admin_v1", JSON.stringify({
    access_token: "mock", expires_at: Date.now() / 1000 + 3600
  })));
  await page.reload();
  await el("#bdStaffReply").check();
  await zoom("#bdReplyList");
  const start = reads.length;
  page.once("dialog", d => d.accept("테스트"));
  await el("#bdReplyList .bd-danger").last().click();
  await el(".bd-reply-hidden").waitFor();
  assert.equal(await el(".bd-reply-hidden img").count(), 0);
  await el("#bdReplyBody").fill("운영자 답변");
  await attach(replyForm, png);
  await submit(replyForm);
  await zoom("#bdReplyList .bd-reply-staff");
  assert.ok(!reads.slice(start).includes(1), "숨긴 댓글의 그림을 다시 요청함");

  await page.goto(origin + "/board.html#new");
  await el("#bdNewTitle").fill("글만");
  await el("#bdNewBody").fill("그림 없음");
  await submit(newForm);
  await el("#bdPost").waitFor();
  await el("#bdStaffReply").uncheck();
  await el("#bdReplyBody").fill("댓글만");
  await submit(replyForm);
  await el("#bdReplyList .bd-reply-body").waitFor();
  assert.equal(await el(".bd-picture img:visible").count(), 0);
  assert.deepEqual(writes, ["board_post_image", "board_update", "board_update_image", "board_reply_image",
    "board_update_image", "admin_board_reply_image", "board_post", "board_reply"]);
  assert.deepEqual(errors, []);
  console.log("통과 — 글·댓글·운영자 답변 첨부, 형식 검사, 미리보기·확대, 수정·제거·숨김, 글만 등록, 좁은 화면");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
