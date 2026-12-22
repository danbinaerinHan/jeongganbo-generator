(function () {
  "use strict";

  const CFG = window.JGB_CLOUD || {};
  const KEY = CFG.key || CFG.anonKey || "";
  const API = (CFG.url || "").replace(/\/+$/, "").replace(/\/rest\/v1$/, "") + "/rest/v1/rpc/";
  const HEADERS = { "apikey": KEY, "Content-Type": "application/json" };
  if (/^eyJ/.test(KEY)) HEADERS["Authorization"] = "Bearer " + KEY;
  const SERVER = !!(CFG.url && KEY) && location.protocol !== "file:";
  // 공유마당과 동일하게 이용자 공유 악보에서 국악원 정악보와 교과서 표준악보를 모두 뺀다.
  const NGC_AUTHOR = "국립국악원 (OMR)";
  const EDU_AUTHOR = "국립국악원 (교과서 표준악보집)";

  function $(id) { return document.getElementById(id); }
  const language = window.JGB_LANG;
  const t = language.text;
  function track(name, props) { try { if (window.jgbTrack) window.jgbTrack(name, props); } catch (e) {} }

  // ---------- 화면 설정(테마·다크)은 편집기를 따라간다 ----------
  try {
    if (localStorage.getItem("jgb_dark_v1") === "1") document.body.classList.add("dark");
    const th = localStorage.getItem("jgb_theme_v1");
    if (th === "crystal") document.body.classList.add("theme-crystal");
    else if (th === "celadon") document.body.classList.add("theme-celadon");
  } catch (e) {}

  // 작업 중인 악보
  // 편집기의 자동 저장(app.js LS_KEY = jgb_state_v1)에서 제목만 읽는다. 칸 전체가 편집기로 가는
  // 링크이고 편집기가 그 작업을 알아서 연다 — 그래서 여기는 글로만 알린다.
  try {
    const raw = localStorage.getItem("jgb_state_v1");
    if (raw) {
      let title = "";
      try { title = ((JSON.parse(raw).controls || {}).title || "").trim(); } catch (e) {}
      const r = $("hmResume");
      language.onChange(() => {
        r.textContent = title ? t("작업 중인 악보 · 「" + title + "」", "Resume · " + title)
          : t("작성 중인 악보 계속 편집", "Resume your score");
      });
      r.hidden = false;
    }
  } catch (e) {}

  // 문의·제안
  // 판정은 board.js의 ON과 같다 — 파일로 열었는지(file://)는 안 본다. 예전엔 SERVER(= file:// 아님)를
  // 따라가서 리포를 파일로 열면 이 줄이 통째로 사라졌다(2026-12-13 사용자 제보). 자주 묻는 질문은
  // 정적이고 게시판도 파일로 연 페이지에서 그대로 불러온다.
  if (CFG.url && KEY && CFG.board !== false) $("hmBoard").hidden = false;

  // 주소만으로도 두 편집기를 고를 수 있게 하고, 돌아오면 키보드 초점을 복원한다.
  const homeTitle = document.title;
  function section(focus) {
    const editing = location.hash === "#edit";
    document.title = editing ? t("정간보 편집 · 우물사이", "Jeongganbo Editor · Umulsai")
      : t(homeTitle, "Umulsai · Jeongganbo scores and Korean ensemble music");
    if (focus) $(editing ? "hmEditTitle" : "hmWrite").focus({ preventScroll: true });
  }
  language.onChange(() => section(false));
  addEventListener("hashchange", function () { section(true); });

  // 공유마당 곡 수
  // 목록은 부르지 않고 수만 센다(p_limit 1 — total만 쓴다). 못 받으면 조용히 그 줄을 비워 둔다.
  function rpc(fn, body) {
    return fetch(API + fn, { method: "POST", headers: HEADERS, body: JSON.stringify(body || {}) })
      .then(function (res) { if (!res.ok) throw new Error(String(res.status)); return res.json(); });
  }
  let counts;
  language.onChange(showCounts);
  function showCounts() {
    const lines = counts
      ? [t("국립국악원 정악보 " + counts.ngc + "곡", counts.ngc + " National Gugak Center scores"),
         t("이용자 공유 악보 " + counts.shared + "곡", counts.shared + " community score" + (counts.shared === 1 ? "" : "s"))]
      : [t("국립국악원 정악보와", "Browse National Gugak Center"),
         t("이용자 공유 악보 검색", "and community scores.")];
    $("hmCounts").replaceChildren(lines[0], document.createElement("br"), lines[1]);
  }
  if (SERVER && CFG.browse !== false) {
    const base = { p_sort: "recent", p_q: "", p_limit: 1, p_offset: 0 };
    Promise.all([
      rpc("list_scores", Object.assign({ p_author: null, p_author_not: NGC_AUTHOR + "\n" + EDU_AUTHOR }, base)),
      rpc("list_scores", Object.assign({ p_author: NGC_AUTHOR, p_author_not: null }, base)),
    ]).then(function (rs) {
      const shared = Number(rs[0].total), ngc = Number(rs[1].total);
      if (shared > 0 && ngc > 0) {
        counts = {ngc, shared};
        showCounts();
      }
    }).catch(function () {});
  }

  track("home_open");
})();
