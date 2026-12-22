// Offline browser regression test. Run node tools/check-language.cjs [chrome|webkit]
// with Playwright or playwright-core and the selected browser installed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, webkit } = (() => {
  try { return require("playwright"); } catch { return require("playwright-core"); }
})();
const root = path.resolve(__dirname, "..");
const origin = "https://app.invalid";
async function run() {
  const safari = process.argv[2] === "webkit";
  const browser = await (safari ? webkit : chromium).launch(safari ? {} : { channel: "chrome" });
  try {
    const context = await browser.newContext({ viewport: {width: 390, height: 844}, reducedMotion: "reduce" });
    const queries = [], errors = [];
    await context.route("**/*", route => {
      const request = route.request(), u = new URL(request.url());
      if (u.pathname.endsWith("/rpc/list_scores")) {
        const params = request.postDataJSON();
        queries.push(params);
        const score = {id:"example", title:"수제천", author:params.p_author || "우리 연주단",
          license:"cc-by", thumb:"assets/brand/listen/tempo-scene.svg"};
        return route.fulfill({json:{total:1, items:[score]}});
      }
      if (u.pathname === "/songs") return route.fulfill({json:{songs:[{score:"수제천",num:"0005"}]}});
      if (u.origin !== origin || request.method() !== "GET") return route.abort();
      if (u.pathname === "/js/cloud-config.js") return route.fulfill({contentType:"application/javascript",
        body:'window.JGB_CLOUD={url:"https://api.invalid",key:"test",browse:true};'});
      const file = path.resolve(root, "." + decodeURIComponent(u.pathname));
      if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return route.fulfill({path:file});
      }
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5500);
    page.on("pageerror", e => errors.push(e.message));
    const change = () => page.locator("[data-language-switch]:visible").first().click();
    const lang = () => page.getAttribute("html", "lang");
    const fits = async () => {
      for (const [width,height] of [[320,568],[390,844],[568,320],[1280,810]]) {
        await page.setViewportSize({width,height});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          page.url()+" overflows at "+width);
      }
    };

    await page.goto(origin+"/index.html");
    assert.equal(await lang(), "ko");
    const tagline = page.locator(".hm-tagline");
    assert.ok(await tagline.isHidden());
    await change();
    assert.equal(await lang(), "en");
    assert.ok(await tagline.isVisible());
    assert.equal(await tagline.innerText(), "Write and listen to traditional Korean music");
    await change();
    assert.ok(await tagline.isHidden());
    await change();
    assert.ok(await tagline.isVisible());
    await fits();
    await page.click("#hmWrite");
    await page.waitForSelector("#melodyAction");
    assert.ok(await tagline.isHidden());
    await change();
    assert.equal(new URL(page.url()).hash, "#edit");
    await change();
    assert.equal(await page.getAttribute("a.melody","href"), "editor.html");
    await page.click(".brand-home");
    await page.click("#hmListen");
    await page.waitForURL("**/listen.html?lang=en");
    assert.equal(await page.getAttribute(".stems","href"), "listen-audio.html?mix=stems&lang=en");
    await page.click(".choice.concert");
    await page.fill("#programSearch","Sujecheon");
    const concerts = page.locator(".program-row:not([hidden])");
    const results = await concerts.count();
    assert.ok(results > 0);
    await change();
    assert.equal(await page.inputValue("#programSearch"), "Sujecheon");
    await page.fill("#programSearch","수제천");
    assert.equal(await concerts.count(),results);
    await change();

    await page.goto(origin+"/browse.html?tab=ngc&q=Sujecheon");
    await page.waitForSelector(".sc-listen");
    assert.equal(await lang(),"en");
    assert.equal(queries.at(-1).p_q,"수제천");
    assert.match(await page.textContent(".sc-title"),/Sujecheon.*수제천/);
    assert.equal(await page.evaluate(() => JGB_LANG.koreanQuery("Miryang Arirang (Danso)")), "밀양아리랑 (단소)");
    const n = queries.length;
    await page.click(".sc-zoom");
    await page.click("#scPreview [data-language-switch]");
    assert.equal(await page.textContent("#scPreviewTitle"),"수제천");
    assert.equal(await page.inputValue("#scSearch"),"Sujecheon");
    assert.equal(queries.length,n);
    await page.keyboard.press("Escape");
    await change();
    await page.click('[data-tab="all"]');
    await page.waitForFunction(() => document.querySelector(".sc-meta")?.textContent.includes("우리 연주단"));
    assert.equal(await page.textContent(".sc-title"), "수제천");

    await page.goto(origin+"/instruments.html?song=0005&instrument=장구");
    await page.waitForSelector("#strip button");
    await fits();
    await page.click("#range button:last-child");
    await page.click("#strip button:last-child");
    await page.click("#album .photo-mode button:last-child");
    await page.click("#next");
    const photo = await page.getAttribute("#big","src");
    assert.match(photo,/\.jpg$/);
    await change();
    assert.equal(await page.getAttribute("#big","src"),photo);
    await change();
    assert.equal(await page.getAttribute("#big","src"),photo);
    const back = new URL(await page.getAttribute("#returnToListen","href"));
    assert.equal(back.hash,"#0005");
    assert.equal(back.searchParams.get("lang"),"en");
    assert.equal(back.searchParams.get("mix"),"stems");
    await page.goto(origin+"/listen.html?lang=ko");
    assert.equal(await lang(),"ko");
    await page.goto(origin+"/listen.html");
    assert.equal(await lang(),"en");
    assert.deepEqual(errors,[]);
    console.log("PASS: language switching, navigation, bilingual search, score preview and instrument selection");
  } finally { await browser.close(); }
}
run().catch(error => {console.error(error);process.exitCode=1});
