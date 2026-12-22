/* ============================================================================
   우물사이 — 공유마당 (browse.html)
   ============================================================================
   사람들이 공개로 올린 악보를 모아 보여주는 페이지. 편집기(editor.html)와 **다른 문서**다:
   여기서는 악보를 그리지 않으므로 app.js·기호 데이터(600KB)를 안 싣는다. 카드에 보이는
   그림은 올린 사람의 브라우저가 게시할 때 미리 떠 둔 것(서버는 악보를 그릴 줄 모른다).

   카드를 누르면 편집기의 `#v=<id>` 주소로 넘어가고, 거기서 cloud.js가 받아 연다 —
   목록과 편집기 사이에 다른 약속은 없다.

   서버와 말하는 법은 cloud.js와 같지만, 이 페이지는 cloud.js를 싣지 않는다(그쪽은
   window.jgbDoc이 있어야 돌아간다). 겹치는 것은 fetch 한 덩어리뿐이라 여기 다시 적었다.
   ============================================================================ */
(function () {
  "use strict";

  const lang = window.JGB_LANG;
  const text = lang.text;
  const CFG = window.JGB_CLOUD || {};
  const KEY = CFG.key || CFG.anonKey || "";
  const API = (CFG.url || "").replace(/\/+$/, "").replace(/\/rest\/v1$/, "") + "/rest/v1/rpc/";
  const HEADERS = { "apikey": KEY, "Content-Type": "application/json" };
  if (/^eyJ/.test(KEY)) HEADERS["Authorization"] = "Bearer " + KEY;

  function $(id) { return document.getElementById(id); }
  function track(name, props) { try { if (window.jgbTrack) window.jgbTrack(name, props); } catch (e) {} }

  const PAGE = 24;
  let sort = "recent", q = "", offset = 0, total = 0, loading = false;

  // 탭 — "all"(올라온 악보) | "ngc"(국악원 정악보) | "edu"(교과서 표준악보). 가르는 열쇠는
  // 지은이 한 값이고 서버가 거른다(list_scores의 p_author/p_author_not). ★ 이 문자열들은 게시
  // 스크립트의 AUTHOR와 글자까지 같아야 한다 — 어긋나면 탭이 빈다.
  //   NGC_AUTHOR ↔ tools/publish-ngc-omr.mjs · EDU_AUTHOR ↔ tools/publish-edu-standard.mjs
  // '올라온 악보' 탭은 둘 다 뺀다 — p_author_not에 줄바꿈으로 이어 보낸다(server/edu-tab.sql).
  const NGC_AUTHOR = "국립국악원 (OMR)";
  const EDU_AUTHOR = "국립국악원 (교과서 표준악보집)";
  const TAB_AUTHOR = { ngc: NGC_AUTHOR, edu: EDU_AUTHOR };
  let tab = "all";

  const LICENSE = {
    "cc-by": "CC BY", "cc-by-nc": "CC BY-NC",
    "cc-by-sa": "CC BY-SA", "cc-by-nc-sa": "CC BY-NC-SA", "cc0": "CC0",
  };

  function editorUrl(id, kind) {
    // 같은 폴더의 편집기로 넘긴다(브라우저가 알아서 절대 주소로 만든다). 타악 정간보는 제 페이지로 —
    // kind는 서버가 문서에서 뽑아 준다(scores.kind). 옛 서버라 없으면 편집기로 가고, 거기서 cloud.js가 다시 넘긴다.
    return lang.url((kind === "perc" ? "percussion.html" : "editor.html") + "#v=" + encodeURIComponent(id));
  }

  // "3일 전"처럼 — 목록에서는 정확한 시각보다 얼마나 됐는지가 알고 싶은 것이다
  function agoText(iso) {
    const t = Date.parse(iso);
    if (!t) return "";
    const min = Math.floor((Date.now() - t) / 60000);
    const ago = (n, ko, en) => text(n + ko + " 전", n + " " + en + (n === 1 ? " ago" : "s ago"));
    if (min < 1) return text("방금", "Just now");
    if (min < 60) return ago(min, "분", "minute");
    const hr = Math.floor(min / 60);
    if (hr < 24) return ago(hr, "시간", "hour");
    const day = Math.floor(hr / 24);
    if (day < 30) return ago(day, "일", "day");
    const mon = Math.floor(day / 30);
    if (mon < 12) return ago(mon, "달", "month");
    return ago(Math.floor(mon / 12), "년", "year");
  }

  async function rpc(fn, body) {
    const res = await fetch(API + fn, { method: "POST", headers: HEADERS, body: JSON.stringify(body || {}) });
    if (!res.ok) throw Object.assign(new Error(res.statusText), { status: res.status });
    return res.json();
  }

  // ---------- 카드 ----------
  // 원래 카드 링크와 별도로 첫 쪽만 확대한다. 악보 본문을 받거나 조회수를 올리지 않는다.
  // 전환할 때 카드, 악보 그림, 포커스, 열린 미리보기는 그대로 두고 문구만 갱신한다.
  const scores = new WeakMap();
  const preview = $("scPreview");
  let previewScore = null;
  preview.querySelector(".sc-close").addEventListener("click", () => preview.close());
  preview.addEventListener("click", e => {
    if (e.target !== preview) return;
    const r = preview.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) preview.close();
  });
  preview.addEventListener("close", () => {
    previewScore = null;
    $("scPreviewImg").removeAttribute("src");
  });

  // 공인 자료에만 로마자 이름을 붙인다. 이용자가 쓴 제목과 지은이는 원문 그대로 둔다.
  function scoreTitle(el, s) {
    const original = s.title || text("제목 없음", "Untitled");
    const official = s.author === NGC_AUTHOR || s.author === EDU_AUTHOR;
    const english = lang.en && official && s.title ? lang.name(original) : "";
    el.textContent = original;
    if (english && english !== original) {
      const ko = document.createElement("span");
      ko.lang = "ko";
      ko.textContent = original;
      el.replaceChildren(english, " ", ko);
    }
  }

  function renderPreview() {
    if (!previewScore) return;
    scoreTitle($("scPreviewTitle"), previewScore);
    $("scOpen").href = editorUrl(previewScore.id, previewScore.kind);
  }

  function listenLabel(b) {
    b.textContent = text("합주 감상", "Listen");
    b.title = text("합주 음원과 정간보 열기", "Listen with the score");
  }

  function renderCard(item) {
    const s = scores.get(item);
    const h = item.querySelector(".sc-title");
    scoreTitle(h, s);
    item.querySelector(".sc-card").href = editorUrl(s.id, s.kind);
    let author = s.author || text("이름 없음", "Anonymous");
    if (lang.en && author === NGC_AUTHOR) author = "National Gugak Center (OMR)";
    if (lang.en && author === EDU_AUTHOR) author = "National Gugak Center (Textbooks)";
    const ago = agoText(s.created_at).replace(/ /g, "\u00a0");
    item.querySelector(".sc-meta").textContent = ago ? author + " · " + ago : author;

    item.querySelector(".sc-license").textContent = s.license === "none"
      ? text("저작권 유보", "All rights reserved") : LICENSE[s.license] || s.license;
    const perc = item.querySelector(".sc-tag-perc");
    if (perc) {
      perc.textContent = text("타악", "Percussion");
      perc.title = text("타악 정간보 — 꽹과리·장구·북·징", "Percussion score for kkwaenggwari, janggu, buk and jing");
    }
    const fork = item.querySelector(".sc-tag-fork");
    if (fork) {
      fork.textContent = text("수정본", "Adaptation");
      fork.title = text("다른 공유 악보를 바탕으로 작성한 악보입니다.", "Adapted from another shared score.");
    }
    const count = s.view_count || 0;
    item.querySelector(".sc-views").textContent = text("조회수 " + count, count + (count === 1 ? " view" : " views"));
    const zoom = item.querySelector(".sc-zoom");
    if (zoom) {
      zoom.title = text("첫 쪽 크게 보기", "Preview first page");
      zoom.setAttribute("aria-label", text(h.textContent + " 첫 쪽 크게 보기", "Preview first page of " + h.textContent));
    }
    const listen = item.querySelector(".sc-listen");
    if (listen) listenLabel(listen);
  }

  function cardEl(s) {
    const a = document.createElement("a");
    a.className = "sc-card";
    a.dataset.title = String(s.title || "").normalize("NFC");   // 합주 감상 표시(decorateListen)가 곡을 찾는 열쇠

    const thumb = document.createElement("div");
    thumb.className = "sc-thumb" + (s.kind === "perc" ? " sc-thumb-perc" : "");
    if (s.thumb) {
      const img = document.createElement("img");
      img.src = s.thumb;
      img.alt = "";
      img.loading = "lazy";       // 목록이 길어지면 보이는 것만 받는다
      thumb.appendChild(img);
    } else {
      // 그림 없이 올라온 것(옛 게시물·그리기 실패) — 빈 칸 대신 정간 격자를 흉내낸 표시
      thumb.classList.add("sc-thumb-none");
      thumb.textContent = "井";
    }
    a.appendChild(thumb);

    const body = document.createElement("div");
    body.className = "sc-body";
    const h = document.createElement("h3");
    h.className = "sc-title";
    body.appendChild(h);

    const meta = document.createElement("div");
    meta.className = "sc-meta";
    body.appendChild(meta);

    const tags = document.createElement("div");
    tags.className = "sc-tags";
    const lic = document.createElement("span");
    lic.className = "sc-tag sc-license";
    tags.appendChild(lic);
    if (s.kind === "perc") {
      const k = document.createElement("span");
      k.className = "sc-tag sc-tag-perc";
      tags.insertBefore(k, lic);
    }
    if (s.fork_of) {
      const f = document.createElement("span");
      f.className = "sc-tag sc-tag-fork";
      tags.appendChild(f);
    }
    const v = document.createElement("span");
    v.className = "sc-views";
    tags.appendChild(v);
    body.appendChild(tags);

    a.appendChild(body);
    const item = document.createElement("article");
    item.className = "sc-item";
    item.appendChild(a);
    if (s.thumb && typeof preview.showModal === "function") {
      const zoom = document.createElement("button");
      zoom.type = "button";
      zoom.className = "sc-zoom";
      zoom.setAttribute("aria-haspopup", "dialog");
      zoom.addEventListener("click", () => {
        previewScore = s;
        renderPreview();
        $("scPreviewImg").src = s.thumb;
        preview.showModal();
      });
      item.appendChild(zoom);
    }
    scores.set(item, s);
    renderCard(item);
    return item;
  }

  // ---------- 합주 감상(감상 화면으로) ----------
  // 합주 녹음이 있는 국악원 정악보에서는 해당 녹음으로 바로 간다.
  // 재생 가능한 곡이 있는 경우에만 감상 화면으로 연결한다.
  // 짝이 짐작인 곡(가곡 남녀창 미확인)은 달지 않는다. 한 정간보에 녹음이 여럿(장별)이면 번호가 가장 앞선 것으로 간다.
  let listenAsk = null;
  function askListen() {
    if (!listenAsk) {
      listenAsk = window.JGB_LISTEN_API.songs()
        .then(function (j) {
          const m = new Map();
          ((j && j.songs) || []).filter(function (x) { return x.score && !/미확인/.test(x.why || ""); })
            .sort(function (a, b) { return a.num.localeCompare(b.num); })
            .forEach(function (x) { const k = x.score.normalize("NFC"); if (!m.has(k)) m.set(k, x.num); });
          return m;
        })
        .catch(function () { return new Map(); });
    }
    return listenAsk;
  }
  function decorateListen() {
    if (tab !== "ngc" || !window.JGB_LISTEN_API) return;
    askListen().then(function (m) {
      if (!m.size || tab !== "ngc") return;
      document.querySelectorAll("#scGrid .sc-card[data-title]").forEach(function (a) {
        const num = m.get(a.dataset.title);
        if (!num || a.querySelector(".sc-listen")) return;
        // 카드 전체가 링크(<a>)라 안에 <a>를 또 둘 수 없다 — 누르면 카드의 이동을 막고 감상 화면으로 보낸다
        const b = document.createElement("span");
        b.className = "sc-listen";
        b.setAttribute("role", "link");
        b.tabIndex = 0;
        listenLabel(b);
        const go = function (e) { e.preventDefault(); e.stopPropagation(); location.href = lang.url("listen-audio.html#" + num); };
        b.addEventListener("click", go);
        b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") go(e); });
        a.querySelector(".sc-thumb").appendChild(b);   // 미리보기 그림 오른쪽 아래 — 꼬리표 줄에 끼우면 '본 횟수'가 밀려 줄이 넘쳤다
      });
    });
  }

  // ---------- 목록 ----------
  let statusText = ["", ""];
  function renderStatus() {
    $("scCount").textContent = total ? text(total + "곡", total + (total === 1 ? " score" : " scores")) : "";
    $("scStatus").textContent = text(...statusText);
  }
  function setStatus(ko = "", en = "", kind) {
    const el = $("scStatus");
    statusText = [ko, en];
    renderStatus();
    el.className = "sc-status" + (kind ? " " + kind : "");
    el.style.display = ko ? "" : "none";
  }

  let listRequest = 0;
  function load(reset) {
    if (loading && !reset) return;
    // 목록을 받는 중에도 새 탭이나 검색을 선택할 수 있다. 마지막 요청만 화면에 반영한다.
    const request = ++listRequest;
    // 공유마당를 닫아 둔 동안 — 주소를 직접 쳐서 들어와도 목록을 부르지 않는다.
    // 화면을 닫는 것이지 서버를 닫는 것은 아니다(까닭은 js/cloud-config.js 주석 참고).
    if (CFG.browse === false) {
      document.querySelector(".sc-controls").style.display = "none";
      setStatus("공유마당 서비스 준비 중입니다.\n편집기의 [게시]에서 생성한 링크로 악보를 공유할 수 있습니다.",
        "The score library is not available yet.\nShare a link using the editor’s Publish (게시) button.", "sc-empty");
      $("scMore").style.display = "none";
      return;
    }
    if (!CFG.url || !KEY) {
      setStatus("게시 서버에 연결할 수 없습니다.", "Unable to connect to the score library.", "sc-empty");
      $("scMore").style.display = "none";
      return;
    }
    loading = true;
    if (reset) {
      offset = total = 0;
      $("scGrid").replaceChildren();
      $("scMore").style.display = "none";
    }
    $("scMore").disabled = true;
    if (reset) setStatus("불러오는 중…", "Loading scores…");

    rpc("list_scores", {
      // 검색창에는 원래 검색어를 남기고, 국악원 자료만 페이지를 나누기 전에 한글로 조회한다.
      p_sort: sort, p_q: tab === "all" ? q : lang.koreanQuery(q), p_limit: PAGE, p_offset: offset,
      p_author: TAB_AUTHOR[tab] || null,                  // 국악원 탭들 = 그 지은이 것만
      p_author_not: tab === "all" ? NGC_AUTHOR + "\n" + EDU_AUTHOR : null,   // 올라온 악보 = 둘 다 빼고
    })
      .then(function (r) {
        if (request !== listRequest) return;
        loading = false;
        total = r.total || 0;
        const items = r.items || [];
        const grid = $("scGrid");
        items.forEach(function (s) { grid.appendChild(cardEl(s)); });
        offset += items.length;
        decorateListen();

        if (total === 0) {
          if (q) {
            const hint = tab === "all" ? " Try the Gugak Center or Textbooks tab." : "";
            setStatus("'" + q + "'에 해당하는 악보가 없습니다.", "No scores found for “" + q + "”." + hint, "sc-empty");
          } else if (tab === "ngc") {
            setStatus("등록된 국악원 정악보가 없습니다.", "No National Gugak Center scores are available.", "sc-empty");
          } else if (tab === "edu") {
            setStatus("등록된 교과서 표준악보가 없습니다.", "No textbook scores are available.", "sc-empty");
          } else {
            setStatus("등록된 공유 악보가 없습니다.", "No scores have been shared yet.", "sc-empty");
          }
        } else setStatus();
        // 더 남았을 때만 [더 보기] — 끝까지 눌러보고 나서야 끝인 줄 알게 하지 않는다
        $("scMore").style.display = (offset < total) ? "" : "none";
        $("scMore").disabled = false;
      })
      .catch(function (e) {
        if (request !== listRequest) return;
        loading = false;
        $("scMore").disabled = false;
        const code = e.status ? " (" + e.status + ")" : "";
        setStatus("목록을 불러오지 못했습니다" + code + ". 인터넷 연결을 확인하고 다시 시도하세요.",
          "Could not load scores" + code + ". Check your connection and try again.", "sc-error");
      });
  }

  // ---------- 배선 ----------
  const tabs = [...document.querySelectorAll(".sc-tab")];
  function selectTab(button) {
    tab = button.dataset.tab;
    tabs.forEach(el => {
      el.classList.toggle("on", el === button);
      el.setAttribute("aria-pressed", String(el === button));
    });
    $("scLeadNgc").style.display = tab === "ngc" ? "" : "none";
    $("scLeadEdu").style.display = tab === "edu" ? "" : "none";
  }
  tabs.forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.classList.contains("on")) return;
      selectTab(b);
      track("browse_tab", { v: tab });
      load(true);
    });
  });

  document.querySelectorAll(".sc-sort").forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.classList.contains("on")) return;
      document.querySelectorAll(".sc-sort").forEach(function (o) {
        o.classList.toggle("on", o === b);
        o.setAttribute("aria-pressed", String(o === b));
      });
      sort = b.getAttribute("data-sort");
      track("browse_sort", { v: sort });
      load(true);
    });
  });

  let searchTimer = null;
  $("scSearch").addEventListener("input", function () {
    // 치는 대로 바로 찾되 240ms 묶는다 — 한 글자마다 서버를 부르지 않으려고
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      const v = $("scSearch").value.trim();
      if (v === q) return;
      q = v;
      if (q) track("browse_search");
      load(true);
    }, 240);
  });
  $("scSearch").addEventListener("keydown", function (e) {
    if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중 Enter 무시
    if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); q = $("scSearch").value.trim(); load(true); }
  });

  $("scMore").addEventListener("click", function () { load(false); });

  // 편집기로 가는 버튼의 이름 — 가는 곳은 늘 editor.html이지만, 편집 중이던 악보가 있으면
  // '돌아가기'라고 말해 줘야 누를 생각을 한다. '악보 만들기'만 있으면 하던 작업이 사라질까 봐
  // 안 누르고, 문패를 눌러야 돌아간다는 건 알 길이 없다.
  // 판단 근거는 편집기의 자동 저장 열쇠(app.js의 LS_KEY) 하나뿐이다 — 같은 출처라 그냥 읽힌다.
  let hasDraft = false;
  try { hasDraft = !!localStorage.getItem("jgb_state_v1"); } catch (e) {}
  lang.onChange(function () {
    const back = $("scBack");
    back.textContent = hasDraft ? text("← 편집기로", "← Editor") : text("악보 작성", "New Score");
    back.title = hasDraft ? text("작성 중인 악보로 돌아가기", "Return to your score in the editor (Korean)")
                          : text("", "New score in the editor (Korean)");
    $("scGrid").querySelectorAll(".sc-item").forEach(renderCard);
    renderPreview();
    renderStatus();
  });

  // 화면 설정(색상 테마·다크)은 편집기와 같은 열쇠를 쓴다 — 두 페이지를 오갈 때 화면이
  // 바뀌면 딴 사이트처럼 보인다. 여기서 바꾸지는 않고 따라가기만 한다.
  try {
    if (localStorage.getItem("jgb_dark_v1") === "1") document.body.classList.add("dark");
    const th = localStorage.getItem("jgb_theme_v1");
    if (th === "crystal") document.body.classList.add("theme-crystal");
    else if (th === "celadon") document.body.classList.add("theme-celadon");
  } catch (e) {}

  // 문의·제안로 가는 길 — 게시판 스위치가 켜져 있을 때만(board.js의 ON과 같은 판정)
  if (CFG.url && KEY && CFG.board !== false) $("scBoard").hidden = false;

  // 공유 링크의 악보 모음과 검색어를 첫 요청부터 사용한다. 기존 ?q= 주소는 공유 악보에서 검색한다.
  const initial = new URLSearchParams(location.search);
  const target = tabs.find(el => el.dataset.tab === initial.get("tab"));
  if (target) selectTab(target);
  q = (initial.get("q") || "").trim();
  $("scSearch").value = q;

  // 첫 화면에서 바로 넘어올 때 탭과 검색이 작동하는 시점부터 입력을 받는다.
  document.querySelectorAll(".sc-tab, .sc-sort, #scSearch").forEach(el => { el.disabled = false; });
  track("browse_open");
  load(true);
})();
