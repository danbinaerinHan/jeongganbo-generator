// 악기별 음원(listen-audio.html) — 곡 고르기 · 악기별 섞기 · 정간보 따라가기 · 각 맞춤.
// 개발 시에만 tools/listen-local.mjs 사용. 시간 셈은 js/listen-sync.js, 재생기는 js/listen-player.js.
(function () {
  "use strict";
  const $ = function (id) { return document.getElementById(id); };
  const lang = window.JGB_LANG;
  const text = (ko, en) => lang.text(ko, en);
  const nameOf = ko => lang.en ? lang.name(ko) : ko;
  // Keep track IDs, score keys and event handlers in their original form. Only labels change.
  function bilingual(node, ko) {
    const en = nameOf(ko);
    node.textContent = en;
    if (lang.en && en !== ko) {
      const original = document.createElement("small");
      original.lang = "ko";
      original.textContent = ko;
      node.append(original);
    }
  }
  const SYNC = window.JGB_LISTEN_SYNC, PLAYER = window.JGB_LISTEN_PLAYER;
  // 각 맞춤(손으로 각 시작을 짚어 정렬 정답 자료를 모으는 칸)은 **지금은 숨긴다**(2026-12-20 사용자 확정 —
  // 감상이 먼저고, 정렬 데이터는 나중에 따로 받아 온다). 코드·저장 창구(/nia/anchors)는 그대로라 true로 바꾸면
  // 칸과 단축키 A·Z가 돌아온다. 이미 짚어 둔 파일이 있으면 숨겨도 따라가기는 그것을 쓴다.
  const ALIGN_UI = false;
  const service = window.JGB_LISTEN_API;
  let gayageum = {};
  // 감상 방식에서 '악기별로 듣기'를 명시한 경우만 악기별 믹서로 시작한다.
  // 공유마당의 곡 링크와 기존 북마크는 완성 음원으로 바로 열린다.
  let preferStems = new URL(location.href).searchParams.get("mix") === "stems";
  function introDescription() {
    $("lsIntroDesc").innerHTML = preferStems
      ? text("<b>독주</b>　선택한 악기만 재생<br><b>음소거</b>　선택한 악기를 제외하고 재생",
             "Choose <b>Solo</b> to hear one instrument.<br>Choose <b>Mute</b> to play its part yourself.")
      : text("정간보와 함께 합주 음원을 재생합니다.<br>‘악기별’에서 각 악기의 음량을 조절할 수 있습니다.",
             "Follow the score as the ensemble plays.<br>Choose <b>Tracks</b> to adjust individual levels.");
  }
  const laneControl = window.JGB_LISTEN_LANES.bind($("lsBows"), function () {
    if (!frameReady || !cur?.doc) return;
    frame.contentWindow.postMessage({ type: "jgb-embed-lanes", lanes: laneControl.visible ? null : cur.plainLanes }, location.origin);
  });
  $("lsCredit").addEventListener("click", () => $("lsCredits").showModal());
  let lastNotice = "";
  function audioError(message) {
    return text(message, message.startsWith("요청이 많")
      ? "Too many requests. Wait a moment and try again."
      : "Could not load the audio. Try playing it again.");
  }
  function notice(message) {
    lastNotice = message || "";
    $("lsNotice").textContent = lastNotice ? audioError(lastNotice) : "";
    $("lsNotice").hidden = !message;
  }
  if (!ALIGN_UI) document.body.classList.add("no-align");
  const SAVE_DELAY = 600;   // 짚기를 연달아 누를 때 저장을 한 번으로 모은다

  // ---------- 악기 색 ----------
  // 악기마다 제 색을 주고 믹서 줄·음량 막대·악보 위 재생 막대(그 악기 열 몫)가 같은 색을 쓴다.
  // 앱 강조색 하나로 다 칠하면 누가 누군지 안 보여서다. 색은 한국 전통색(쪽·하늘·옥·녹 / 주홍·적·치자·
  // 갈·연지 / 먹·청동)을 흰 종이 위에서 읽히게 눅인 것이고, **계열이 곧 편성**이다:
  // 관악 = 푸른빛·초록빛 · 현악 = 붉은빛·누른빛 · 타악 = 먹빛·쇳빛. 표에 없는 악기는 이름으로 회색 하나를 고른다.
  const INST_COLOR = {
    "대금": "#2e5e8c", "소금": "#5b8dba", "단소": "#3e8c84", "피리": "#4f7d3a", "태평소": "#7e9a3c",
    "해금": "#b5532f", "아쟁": "#8e3236", "가야금": "#c08a1e", "거문고": "#6e4a2e", "양금": "#a8506e",
    "장구": "#3f3a36", "좌고": "#6b625a", "박": "#8a7f72", "편종": "#7a6a3a", "편경": "#5e6b6b", "방향": "#8c7a50",
  };
  const OTHER_COLOR = ["#6b6b6b", "#7d7468", "#5f6a72", "#76705f"];
  function instColor(name) {
    if (INST_COLOR[name]) return INST_COLOR[name];
    let h = 0; for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return OTHER_COLOR[h % OTHER_COLOR.length];
  }

  let songs = [];
  let cur = null;           // { song, doc, beats, siblings, anchors, guessed, player, tracks, mix }
  let frameReady = false, lastMark = "", saveTimer = null, songVersion = 0;
  const frame = $("lsScore");

  const fmt = function (s) {
    if (!(s >= 0)) s = 0;
    s = Math.round(s * 10) / 10;
    const m = Math.floor(s / 60), r = s - m * 60;
    return m + ":" + (r < 10 ? "0" : "") + r.toFixed(1);
  };
  const fmtShort = function (s) { return fmt(s).replace(/\.\d$/, ""); };
  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.message || ("HTTP " + r.status));
        return j;
      });
    });
  }

const icon=key=>'<svg class="ic" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
({search:'<circle cx="10" cy="10" r="7"/><path d="m16 16 5 5"/>',down:'<path d="m6 9 6 6 6-6"/>',right:'<path d="m9 6 6 6-6 6"/>',left:'<path d="m15 6-6 6 6 6"/>',menu:'<path d="M4 7h16M4 17h16"/><circle fill="white" cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5" fill="white"/>',back:'<path d="M4 10a8 8 0 1 1 2 8M4 5v5h5"/>',vol:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q6 7 0 14"/>',loop:'<path d="M3 11V8q0-3 3-3h14m-3-3 3 3-3 3M21 13v3q0 3-3 3H4m3 3-3-3 3-3"/>',head:'<path d="M3 17v-5a9 9 0 0 1 18 0v5M3 14q5-2 5 1v4q0 2-4 1l-1-3zm18 0q-5-2-5 1v4q0 2 4 1l1-3z"/>',wave:'<path d="M3 10v4M7.5 6v12M12 3v18M16.5 8v8M21 10v4"/>',prev:'<path fill="currentColor" d="M18 5 8 12l10 7z"/><path d="M5 5v14"/>',next:'<path fill="currentColor" d="m6 5 10 7-10 7z"/><path d="M19 5v14"/>'})[key]+'</svg>';

  const art = {
    "거문고":"3544-02", "가야금":"3606-03", "양금":"3581-08", "아쟁":"3542-05", "해금":"3608-02",
    "피리":"3610-03", "대금":"3591-04", "장구":"3594-02", "단소":"3554-02",
    "소금":"3574-03", "좌고":"3595-04"
  };
  function photo(name, song) {
    let id = art[name];
    if (name === "피리" && /현악영산회상|천년만세/.test(song.title)) id = "3570-05";
    if (name === "피리" && /보허자/.test(song.title)) id = "3556-02";
    const box = document.createElement("span");
    box.className = "inst";
    if (id) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = "assets/instruments/cutout/thumbs/" + id + ".webp";
      box.append(img);
    }
    return box;
  }
  function labelPhoto(a, name, song) {
    a.href = lang.url("instruments.html?song=" + song.num + "&instrument=" + encodeURIComponent(name));
    a.title = text(name + " 사진 보기", "See photos of " + nameOf(name) + " (opens in a new tab)");
    a.setAttribute("aria-label", a.title);
  }
  function photoLink(name, song) {
    const a = document.createElement("a");
    a.target = "_blank";
    a.rel = "noopener";
    labelPhoto(a, name, song);
    a.append(photo(name, song));
    return a;
  }
  // 세로 패드와 가로로 눕힌 휴대전화에서도 목록이 악보 폭을 차지하지 않게 한다.
  const floatingList = matchMedia("(max-width:1240px), (orientation:portrait), (max-height:600px)");
  const floatingPanel = matchMedia("(max-width:1080px), (orientation:portrait), (max-height:600px)");
  let loop = null, silenced = false;
  const intro = () => document.body.classList.contains("intro");
  $("lsPrev").innerHTML = icon("prev");
  $("lsNext").innerHTML = icon("next");
  $("lsReset").insertAdjacentHTML("afterbegin", icon("back"));
  $("lsLoop").insertAdjacentHTML("afterbegin", icon("loop"));
  $("lsMute").innerHTML = icon("vol");
  for (const button of document.querySelectorAll(".ls-dismiss")) {
    button.insertAdjacentHTML("afterbegin", '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>');
  }
  document.querySelector(".search").insertAdjacentHTML("afterbegin", icon("search"));
  function step(direction) {
    if (!cur) return;
    $("lsSearch").value = "";
    const list = Array.from(document.querySelectorAll(".ls-item")).map(b => b.dataset.num);
    const index = list.indexOf(cur.song.num);
    const start = cur.player.playing;
    openSong(list[(index + direction + list.length) % list.length]);
    if (start) togglePlay();
  }
  $("lsPrev").onclick = () => step(-1);
  $("lsNext").onclick = () => step(1);
  $("lsStart").onclick = () => {
    document.body.classList.remove("intro");
    $("lsOpening").hidden = true;
    history.replaceState(null, "", "#" + cur.song.num);
    markCurrent();
    applyView();
    togglePlay();
  };
  $("lsMute").onclick = () => {
    const master = cur.src === "master" && cur.mix[cur.tracks.indexOf("master")];
    if (master && master.mute) { master.mute = false; silenced = false; }
    else silenced = !silenced;
    applyVolumes();
  };
  function syncMute() {
    const muted = floatingPanel.matches && cur?.src === "master" && cur.mix[cur.tracks.indexOf("master")]?.mute;
    $("lsMute").setAttribute("aria-pressed", String(silenced || !!muted));
  }
  $("lsReset").onclick = () => {
    cur.mix.forEach(m => { m.vol = 1; m.solo = m.mute = false; });
    silenced = false;
    renderMixer();
    applyVolumes();
  };
  function selectSolo(name, play = true) {
    const i = cur.tracks.indexOf(name);
    if (i < 0 || cur.hidden.has(i)) return;
    cur.src = "stems";
    document.querySelector("input[name=lsSrc][value=stems]").checked = true;
    cur.mix.forEach((m,k) => { m.solo = k === i; });
    if (silenced) $("lsMute").click();
    applyVolumes();
    if (play && !cur.player.playing) togglePlay();
  }
  // 정간보가 없는 녹음도 작은 화면에서 음량 서랍을 열지 않고 악기를 비교한다.
  function showInstruments() {
    $("lsGak").hidden = $("lsScoreWrap").hidden = $("lsExpand").hidden = true;
    setReading(false);
    $("lsNoScore").hidden = false;
    const list = $("lsVoices");
    list.replaceChildren();
    for (const name of Object.keys(art)) {
      const i = cur.tracks.indexOf(name);
      if (i < 0 || cur.hidden.has(i)) continue;
      const button = document.createElement("button"), label = document.createElement("b");
      button.className = "plain";
      button.dataset.track = String(i);
      button.append(photo(name,cur.song),label);
      button.onclick = () => {
        if (cur.src === "stems" && cur.mix[i].solo) {
          cur.mix[i].solo = false;
          applyVolumes();
        } else selectSolo(name);
      };
      list.append(button);
    }
    const hasTracks = !!list.childElementCount;
    $("lsNoScore").querySelector("h3").hidden = $("lsVoiceCredit").hidden = !hasTracks;
    labelVoices();
    $("lsGuide").querySelector(".tip").hidden = true;
    updateSoloButtons();
  }
  function labelVoices() {
    const list = $("lsVoices");
    for (const button of list.children) {
      const name = cur.tracks[button.dataset.track];
      button.setAttribute("aria-label", text(name + " 독주", "Solo " + nameOf(name)));
      bilingual(button.querySelector("b"), name);
    }
    const message = cur.song.score
      ? text("정간보를 불러오지 못했습니다.", "Could not load the score.")
      : text("이 곡은 음원만 제공합니다.", "Only audio is available for this piece.");
    $("lsNoScoreText").textContent = message + (list.childElementCount
      ? text(" 악기 사진을 선택하면 해당 악기의 음원만 재생합니다.", " Select a photo to hear that instrument on its own.") : "");
  }
  function updateSoloButtons() {
    for (const button of $("lsVoices").children) {
      button.setAttribute("aria-pressed",String(cur.src === "stems" && cur.mix[button.dataset.track].solo));
    }
  }
  function guide() {
    const song = cur.song;
    const names = Object.keys(art).filter(name => {
      const i = cur.tracks.indexOf(name);
      return i >= 0 && !cur.hidden.has(i);
    });
    const album = lang.url("instruments.html?song=" + song.num);
    $("lsPhotosLink").href = $("lsCreditPhotos").href = $("lsVoiceCredit").href = album;
    if (intro()) {
      $("lsStartLength").textContent = fmtShort(song.duration);
      $("lsHowMany").textContent = names.length + text("종", "");
      $("lsPhotos").style.setProperty("--instruments", names.length);
      $("lsPhotos").replaceChildren(...names.map(name => {
        const a = photoLink(name,song);
        const label = document.createElement("b");
        bilingual(label, name); a.append(label);
        return a;
      }));
    }
    const guide = $("lsGuide");
    const pair = names.includes("가야금") && names.includes("거문고") ? ["가야금","거문고"] :
      names.includes("피리") && names.includes("대금") ? ["피리","대금"] : names.slice(0,2);
    guide.innerHTML = '<div class="kicker">' + icon("head") + text(" 악기별 감상", " Listen by instrument") + '</div><h3></h3>' +
      text(
        '<p>악기를 선택하면 해당 파트만 재생합니다. ‘구간 반복’을 설정하면 같은 대목에서 악기별 음색을 비교할 수 있습니다.</p>' +
        '<div class="compare"></div><div class="tip"><b>악기별 음소거</b>정간보에서 악기명을 선택하면 음소거되고, 다시 선택하면 해제됩니다.</div>',
        '<p>Choose an instrument to hear it on its own. Loop a passage to compare the sounds.</p>' +
        '<div class="compare"></div><div class="tip"><b>Mute an instrument</b>Select its name on the score to mute it. Select it again to bring it back.</div>');
    guide.querySelector("h3").textContent = pair.length > 1
      ? text(pair.join("·") + " 음색 비교", "Compare " + pair.map(nameOf).join(" and "))
      : text((pair[0] || "악기별") + " 독주", "Solo " + (nameOf(pair[0] || "") || "instruments"));
    for (const n of pair) {
      const b = document.createElement("button");
      b.className = "plain";
      const label = document.createElement("b");
      label.textContent = text("▶ " + n + " 독주", "▶ " + nameOf(n));
      b.setAttribute("aria-label", text(n + " 독주", "Solo " + nameOf(n)));
      b.append(photo(n, song),label);
      b.onclick = () => selectSolo(n);
      guide.querySelector(".compare").append(b);
    }
    if (!song.score || !$("lsNoScore").hidden) guide.querySelector(".tip").hidden = true;
  }
  function arrangePanel() {
    const master = cur.src === "master";
    $("lsPanel").hidden = false;
    $("lsPanel").classList.toggle("guide",master);
    $("lsGuide").hidden = $("lsMaster").hidden = !master;
    $("lsMixTitle").hidden = $("lsInstruments").hidden = master;
    const host = master ? $("lsMaster") : $("lsInstruments");
    if (host !== $("lsMixer").parentNode) host.append($("lsMixer"));
    const label = master ? text("악기 비교", "Compare") : text("악기별 음량", "Mixer");
    if ($("lsShowPanel").getAttribute("aria-label") !== label) {
      $("lsShowPanel").setAttribute("aria-label", label);
      $("lsShowPanel").innerHTML = icon(master ? "head" : "menu") + "<span>" + label + "</span>" + icon("right");
    }
  }
  function drawArt() {
    const doc = frame.contentDocument;
    if (!intro() || !doc) return;
    $("lsArt").replaceChildren();
    for (const pane of ["next","cur"]) {
      const svg = doc.querySelector(".ef-" + pane + ":not([hidden]) svg")?.cloneNode(true);
      if (!svg) continue;
      svg.querySelectorAll(".ef-hit").forEach(el => el.remove());
      $("lsArt").append(svg);
    }
  }
  function setLoop(value) {
    loop = value;
    $("lsLoop").setAttribute("aria-pressed",String(!!loop));
    $("lsLoop").title = loop ? fmt(loop.a) + " – " + fmt(loop.b) : text("구간 반복", "Loop a passage");
    $("lsLoopDialog").close();
  }
  $("lsLoop").onclick = () => {
    const a = loop ? loop.a : Math.min(cur.player.time,cur.song.duration-2);
    $("lsA").value = fmt(a);
    $("lsB").value = fmt(loop ? loop.b : Math.min(cur.song.duration,a+15));
    $("lsLoopOff").disabled = !loop;
    $("lsB").setCustomValidity("");
    $("lsLoopDialog").showModal();
  };
  $("lsLoopOff").onclick = () => setLoop(null);
  $("lsCancel").onclick = () => $("lsLoopDialog").close();
  $("lsRange").oninput = () => $("lsB").setCustomValidity("");
  $("lsRange").onsubmit = e => {
    e.preventDefault();
    function seconds(input) {
      const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(input.value.trim());
      if (!m || (m[1] && +m[2] >= 60)) return NaN;
      return 60 * (m[1] || 0) + Number(m[2]);
    }
    const a = seconds($("lsA")), b = seconds($("lsB"));
    if (!(b-a >= 1 && b <= cur.song.duration + .05)) {
      $("lsB").setCustomValidity(text("곡의 재생 범위 안에서 1초 이상 지정하세요.", "Choose at least one second within the recording."));
      $("lsB").reportValidity();
      return;
    }
    setLoop({a,b:Math.min(b,cur.song.duration)});
    cur.player.seek(a);
    if (!cur.player.playing) togglePlay();
  };
  function filterList() {
    const word = $("lsSearch").value.trim();
    document.querySelectorAll(".ls-group").forEach(box => {
      box.hidden = !!word && !lang.matches(box.dataset.search, word);
      const show = !!word || !!box.querySelector(".on");
      box.classList.toggle("expanded",show);
      box.querySelector("h4").setAttribute("aria-expanded",String(show));
    });
    $("lsNoMatches").hidden = !word || !songs.length || !!$("lsGroups").querySelector(".ls-group:not([hidden])");
  }
  $("lsSearch").oninput = filterList;

  // ---------- 곡 목록 ----------
  function labelList() {
    if (!songs.length) {
      const empty = $("lsGroups").querySelector(".ls-empty:not([data-en])");
      if (empty) empty.textContent = empty.dataset.failed
        ? text("곡 목록을 불러오지 못했습니다. 잠시 후 다시 시도하세요.", "Could not load the list of pieces. Please try again later.")
        : text("재생 가능한 곡이 없습니다.", "No recordings available.");
      return;
    }
    const byNumber = new Map(songs.map(song => [song.num, song]));
    const groups = $("lsGroups").querySelectorAll(".ls-group");
    $("lsTotal").textContent = groups.length + text("곡", groups.length === 1 ? " piece" : " pieces");
    for (const box of groups) {
      const key = box.dataset.key;
      const h = box.querySelector("h4 span");
      bilingual(h, key.replace(/^\(정간보 없음\) /, ""));
      if (box.classList.contains("noscore")) h.prepend(text("(정간보 없음) ", "(Audio only) "));
      for (const b of box.querySelectorAll(".ls-item")) {
        const song = byNumber.get(b.dataset.num);
        const part = (song.title.match(/(\d+장(?:\s*~\s*\d+장)?.*)$/) || [])[1] || song.title;
        b.firstChild.textContent = nameOf(part);
        b.lastChild.textContent = fmtShort(song.duration) + (song.anchored ? text(" · 맞춤", " · synced") : "");
        b.title = song.num + " · " + nameOf(song.title);
      }
    }
  }
  function renderList() {
    const nav = $("lsGroups");
    nav.textContent = "";
    if (!songs.length) {
      nav.innerHTML = '<p class="ls-empty"></p>';
      labelList();
      return;
    }
    const groups = new Map();
    songs.forEach(function (s) {
      const k = s.score || ("(정간보 없음) " + s.omr);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    });
    const keys = Array.from(groups.keys()).sort(function (a, b) {
      return (a.startsWith("(") - b.startsWith("(")) || a.localeCompare(b, "ko");
    });
    const priority = k => k === "평조회상 상령산" ? 0 : k.startsWith("평조회상") ? 1 : 2;
    keys.sort((a,b) => priority(a) - priority(b));
    keys.forEach(function (k) {
      const box = document.createElement("div");
      box.className = "ls-group" + (k.startsWith("(") ? " noscore" : "");
      const h = document.createElement("h4");
      box.dataset.key = k;
      box.dataset.search = [k, ...groups.get(k).map(s => s.title)].join(" ");
      h.append(document.createElement("span"));
      h.tabIndex = 0;
      h.setAttribute("role", "button");
      h.insertAdjacentHTML("beforeend",icon("right"));
      h.onclick = () => h.setAttribute("aria-expanded", String(box.classList.toggle("expanded")));
      h.onkeydown = e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); h.click(); }
      };
      box.appendChild(h);
      groups.get(k).forEach(function (s) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "ls-item"; b.dataset.num = s.num;
        b.innerHTML = "<span></span><small></small>";
        b.addEventListener("click", function () { openSong(s.num); });
        box.appendChild(b);
      });
      nav.appendChild(box);
    });
    labelList();
    markCurrent();
  }
  function markCurrent() {
    document.querySelectorAll(".ls-item").forEach(function (b) {
      b.classList.toggle("on", !!cur && !intro() && b.dataset.num === cur.song.num);
    });
    filterList();
    document.querySelector(".ls-item.on")?.scrollIntoView({block:"nearest"});
  }

  // 곡 이름 가르기 — "관악영산회상(삼현영산회상,표정만방지곡) 중 삼현도드리 1장~2장"이면 위 작은 줄은
  // 모음곡("관악영산회상"), 큰 줄은 "삼현도드리 1장~2장". 모음곡 뒤 괄호(다른 이름들)는 머리에선 뺀다.
  function splitTitle(t) {
    const title = String(t || "").replace(/^현악영산회상\([^)]*\)\s+(?!중\s)/, "현악영산회상 중 ").replace(/^수제천\(빗가락정읍\)/,"수제천");
    const m = title.match(/^(.+?)(?:\([^)]*\))?\s+중\s+(.+)$/);
    return m ? { suite: m[1].trim(), title: m[2].trim() } : { suite: "", title };
  }

  function labelTitle(song) {
    const tt = splitTitle(song.title);
    tt.title = tt.title.replace(/accel\. 전까지/, "빨라지기 전까지").replace(/장\s*accel\. 부분/, "장 빨라지는 부분");
    const chapter = tt.title.match(/^(.+?)\s+(\d+장.*)$/);
    const title = chapter ? chapter[1] : tt.title;
    const section = chapter ? nameOf(chapter[2]) : "";
    $("lsSuite").textContent = lang.en ? [nameOf(tt.suite), title].filter(Boolean).join(" · ") : tt.suite;
    $("lsTitle").textContent = nameOf(title);
    if (chapter) {
      const em = document.createElement("em");
      em.textContent = " " + section;
      $("lsTitle").append(em);
    }
    $("lsTitle").title = [nameOf(tt.suite), nameOf(tt.title)].filter(Boolean).join(" · ");
    document.title = nameOf(tt.title) + text(" · 합주 감상 · 우물사이", " · Listen & Follow · Umulsai");
    if (intro()) {
      bilingual(document.querySelector(".intro-copy .kicker"), tt.suite);
      const h = document.querySelector(".intro-copy h2");
      h.textContent = nameOf(title);
      const sub = document.createElement("span");
      sub.textContent = lang.en ? [title, section].filter(Boolean).join(" · ") : section;
      h.append(sub);
    }
  }

  // ---------- 곡 열기 ----------
  function openSong(num, preview = false, solo = "", startGak = -1) {
    const song = songs.find(function (s) { return s.num === num; });
    if (!song) return;
    document.body.classList.toggle("intro", preview);
    closeDrawer();
    $("lsVoices").replaceChildren();
    $("lsNoScore").hidden = true;
    $("lsGak").hidden = false;
    document.body.classList.remove("loading");
    $("lsOpening").hidden = !preview;
    setLoop(null);
    $("lsSeek").style.setProperty("--played", "0%");
    if (cur && cur.player) cur.player.destroy();
    flushSave();
    const version = ++songVersion;
    laneControl.available(false);
    frame.style.visibility = "hidden";   // 새 곡을 읽는 동안 직전 악보를 보이지 않는다
    seekDragging = false;
    headT = lastCt = -1;
    const tracks = song.tracks.filter(function (t) { return t !== "master"; });
    const hasMaster = song.tracks.indexOf("master") >= 0;
    const all = (hasMaster ? ["master"] : []).concat(tracks);
    cur = {
      song: song, doc: null, beats: null, anchors: [], guessed: true, tracks: all,
      mix: all.map(function () { return { vol: 1, mute: false, solo: false }; }),
      src: hasMaster && (!preferStems || !tracks.length) ? "master" : "stems", hidden: new Set(),
    };
    notice("");
    const tick = function (t, playing, jump) {
      if (version === songVersion) onTick(t, playing, jump);
    };
    cur.player = service.local ? PLAYER.createPlayer(all.map(function (t) {
      return "/nia/audio/" + num + "/" + encodeURIComponent(t);
    }), tick, song.firstOnly ? song.duration : null) : window.JGB_LISTEN_STREAM.createPlayer(song, tick, function (message) {
      if (version === songVersion) notice(message);
    });
    if (preview) setReading(false);
    $("lsHead").hidden = false;
    $("lsDeck").hidden = false;
    $("lsWelcome").hidden = true;
    labelTitle(song);
    $("lsEdit").hidden = !song.pub || (service.local && song.tracks.includes("양금") && !!window.YANGGEUM_SCORES);
    if (song.pub) $("lsEdit").href = lang.url("editor.html#v=" + encodeURIComponent(song.pub));
    $("lsDur").textContent = fmtShort(song.duration);
    $("lsSeek").max = String(song.duration);
    $("lsSeek").value = "0";
    $("lsNow").textContent = fmt(0);
    labelPosition(null);
    document.querySelector("input[name=lsSrc][value=" + cur.src + "]").checked = true;
    document.querySelector("input[name=lsSrc][value=master]").disabled = !hasMaster;
    renderMixer();
    applyVolumes();
    updatePlayBtn();
    markCurrent();
    if (!preview) {
      const url = new URL(location.href);
      url.hash = num;
      if (!solo) url.searchParams.delete("solo");
      if (startGak < 0) url.searchParams.delete("gak");
      history.replaceState(null, "", url);
    }

    $("lsYangNote").hidden = true;
    $("lsYangVariant").hidden = true;
    $("lsScoreWrap").hidden = !song.score;
    $("lsExpand").hidden = !song.score;
    $("lsAlign").hidden = !ALIGN_UI || !song.score;
    if (!song.score) return showInstruments();
    const original = service.local ? song.supplement || api("/nia/score/" + encodeURIComponent(song.score)) : service.score(song);
    Promise.all([
      Promise.resolve(original).then(doc => window.JGB_LISTEN_LANES.addGayageum(doc, gayageum[song.score])),
      service.local ? api("/nia/anchors/" + num) : {},
    ]).then(function (r) {
      if (version !== songVersion) return;
      cur.doc = service.local && window.JGB_YANGGEUM && cur.tracks.includes("양금")
        ? window.JGB_YANGGEUM.addPart(r[0], song.score, num) : r[0];
      cur.plainLanes = window.JGB_LISTEN_LANES.withoutMarks(cur.doc);
      laneControl.available(!!cur.plainLanes);
      $("lsYangNote").hidden = !cur.doc.parts.some(p => p.instrument === "양금");
      $("lsYangVariant").hidden = $("lsYangNote").hidden || !window.YANGGEUM_EXTRA?.variants[num];
      if ($("lsYangNote").hidden) $("lsEdit").hidden = !song.pub;
      else if (service.local) $("lsYangBook").href = "시안/양금-시험/index.html?score=" + encodeURIComponent(song.score);
      const timing = window.JGB_LISTEN_TIMING?.[num], cue = window.YANGGEUM_CUES?.stems[num];
      if (cue && !$("lsYangNote").hidden && cue.name === song.score && timing &&
          Math.abs(cue.duration - (song.firstOnly ? timing.duration : song.duration)) < .1) {
        cur.yang = { part: cur.doc.parts.findIndex(p => p.instrument === "양금"), changes: cue.changes };
      }
      cur.beats = SYNC.gakBeatsOf(cur.doc);
      cur.siblings = songs.filter(function (s) { return s.score === song.score; });
      if ((!r[1].score || r[1].score === song.score) && r[1].anchors && r[1].anchors.length) {
        cur.anchors = r[1].anchors.filter(a => a.t <= song.duration);
        cur.guessed = false;
      }
      else useGuess();
      cur.hidden = offScoreTracks(cur.doc, cur.tracks);
      renderMixer(); applyVolumes();
      if (solo) selectSolo(solo, false);
      if (solo && startGak >= 0 && cur.yang) {
        const at = window.JGB_YANGGEUM.timeAtGak(startGak, cur.anchors, cur.beats);
        if (at != null) cur.player.seek(at + .002);
      }
      sendDoc();
      renderAnchors();
    }).catch(function () { if (version === songVersion) scoreUnavailable(); });
  }

  function scoreUnavailable() {
    laneControl.available(false);
    showInstruments();
  }

  function useGuess() {
    cur.anchors = SYNC.guessAnchors(cur.song, cur.siblings, cur.beats);
    cur.guessed = true;
  }

  // ---------- 섞기 ----------
  // 정간보에 없는 악기(소금·단소·좌고 등)는 믹서와 소리에서 뺀다(2026-12-20 사용자 요청) — 악보를
  // 보며 듣는 도구라 악보에 없는 소리가 섞이면 무엇을 따라가는지 흐려진다. 장구는 정간보의 **장단 줄**이
  // 있을 때만 남긴다. 정간보가 없는 곡은 다 둔다. 원음(master)에는 그대로 다 들어 있다.
  function offScoreTracks(doc, tracks) {
    const parts = (doc && doc.parts) || [];
    const out = new Set();
    if (!parts.length) return out;
    const keep = new Set(parts.map(function (p) { return p.instrument || p.name; }));
    const c = doc.controls || {};
    if (c.wantJangdan && /[^\s|]/.test(doc.jangdan || "")) keep.add("장구");
    tracks.forEach(function (n, i) { if (n !== "master" && !keep.has(n)) out.add(i); });
    return out;
  }
  function labelTrack(row, name) {
    const master = name === "master";
    const label = master ? text("완성 음원", "Full mix") : nameOf(name);
    const mute = row.querySelector(".mute"), solo = row.querySelector(".solo");
    mute.title = text("음소거", "Mute");
    mute.setAttribute("aria-label", text(label + " 음소거", "Mute " + label));
    row.querySelector("input").setAttribute("aria-label", label + text(" 음량", " volume"));
    if (master) row.querySelector(".nm").textContent = label;
    else {
      bilingual(row.querySelector(".nm"), name);
      mute.textContent = mute.title;
      solo.textContent = text("독주", "Solo");
      solo.title = text("이 악기만 재생", "Play only this instrument");
      solo.setAttribute("aria-label", text(name + " 독주", "Solo " + label));
      labelPhoto(row.querySelector("a"), name, cur.song);
    }
  }
  function renderMixer() {
    const box = $("lsMixer");
    box.textContent = "";
    meterEls = []; meterVals = [];
    cur.tracks.forEach(function (name, i) {
      if (cur.hidden.has(i)) return;
      // 완성 음원도 한 줄(띠)이다 — 음량·음소거가 있고 '독주'는 없다. 소리 고르개가 고른 쪽 띠만 보인다(CSS).
      const isMaster = name === "master";
      const row = document.createElement("div");
      row.className = "ls-track" + (isMaster ? " master" : "");
      row.style.setProperty("--ic", isMaster ? "#3a332c" : instColor(name));
      row.innerHTML = "<span class=\"nm\"></span><span class=\"mt\"><i></i></span>" +
        "<button type=\"button\" class=\"mute\"></button>" +
        (isMaster ? "" : "<button type=\"button\" class=\"solo\"></button>") +
        "<input type=\"range\" min=\"0\" max=\"1\" step=\"0.05\">";
      const st = cur.mix[i];
      const mute = row.querySelector(".mute"), solo = row.querySelector(".solo"), vol = row.querySelector("input");
      if (isMaster) {
        mute.innerHTML = icon("vol");
      } else {
        const a = photoLink(name,cur.song);
        a.className = "instrument-link";
        row.append(a);
        row.style.order = String(Object.keys(art).indexOf(name));
      }
      labelTrack(row, name);
      vol.value = String(st.vol);
      mute.addEventListener("click", function () { st.mute = !st.mute; applyVolumes(); });
      if (solo) solo.addEventListener("click", function () { st.solo = !st.solo; applyVolumes(); });
      vol.addEventListener("input", function () { st.vol = Number(vol.value); applyVolumes(); });
      row.dataset.i = String(i);
      box.appendChild(row);
    });
    guide();
  }
  function applyVolumes() {
    if (!cur) return;
    const anySolo = cur.mix.some(function (m, i) { return m.solo && cur.tracks[i] !== "master" && !cur.hidden.has(i); });
    const vols = cur.tracks.map(function (name, i) {
      const m = cur.mix[i];
      if (name === "master") return cur.src === "master" && !m.mute ? m.vol : 0;
      if (cur.src === "master" || cur.hidden.has(i)) return 0;
      if (anySolo) return m.solo ? m.vol : 0;
      return m.mute ? 0 : m.vol;
    });
    cur.player.setVolumes(silenced ? vols.map(() => 0) : vols, cur.src);
    document.querySelectorAll(".ls-track").forEach(function (row) {
      const i = Number(row.dataset.i), m = cur.mix[i];
      const mute = row.querySelector(".mute");
      mute.classList.toggle("on", m.mute);
      mute.setAttribute("aria-pressed", String(m.mute));
      const solo = row.querySelector(".solo");
      if (solo) {
        solo.classList.toggle("on", m.solo);
        solo.setAttribute("aria-pressed", String(m.solo));
      }
      row.classList.toggle("silent", vols[i] === 0);
    });
    $("lsMixer").classList.toggle("src-master", cur.src === "master");
    syncMute();
    if (!$("lsNoScore").hidden) updateSoloButtons();
    arrangePanel();
    cur.vols = vols;
    if (cur.player) showSpot(cur.player.time, true);   // 악보 쪽 흐림 표시도 함께
  }
  // 악보에서 악기 이름(열)을 누르면 그 악기를 끄고 켠다(끼워 보기의 jgb-embed-toggle).
  // '독주'가 걸려 있으면 지금 들리는 그대로를 음소거로 옮겨 적고 독주를 푼 뒤 뒤집는다 —
  // 그냥 음소거만 뒤집으면 독주에 가려 아무 일도 안 일어난다.
  function toggleFromScore(pi) {
    if (!cur || !cur.doc) return;
    const p = (cur.doc.parts || [])[pi];
    const i = p ? cur.tracks.indexOf(p.instrument || p.name) : -1;
    if (i < 0 || cur.hidden.has(i)) return;
    // 완성 음원으로 듣는 중이면 악기별로 넘어가서 그 악기만 끈다 — 완성 음원은 악기를 뺄 수 없으므로
    if (cur.src === "master") {
      cur.src = "stems";
      document.querySelector("input[name=lsSrc][value=stems]").checked = true;
    }
    if (cur.mix.some(function (m, j) { return m.solo && cur.tracks[j] !== "master"; })) {
      cur.mix.forEach(function (m, j) { if (cur.tracks[j] !== "master") { m.mute = !m.solo; m.solo = false; } });
    }
    cur.mix[i].mute = !cur.mix[i].mute;
    applyVolumes();
  }

  // ---------- 음량 막대 ----------
  // 오를 땐 반씩 따라가고 내릴 땐 천천히(한 프레임에 6%씩) — 막대가 떨지 않고 '울림'처럼 보이게.
  let meterVals = [], meterEls = [];
  function updateMeters(on) {
    if (!cur) return;
    const raw = on ? cur.player.levels() : cur.tracks.map(function () { return 0; });
    meterVals = raw.map(function (v, i) { const p = meterVals[i] || 0; return v > p ? p + (v - p) * 0.5 : p * 0.94; });
    if (meterEls.length !== cur.tracks.length) {
      meterEls = cur.tracks.map(function (n, i) { return document.querySelector(".ls-track[data-i=\"" + i + "\"] .mt i"); });
    }
    meterEls.forEach(function (el, i) { if (el) el.style.transform = "scaleX(" + meterVals[i].toFixed(3) + ")"; });
  }
  // 악보 열(파트) → 그 악기 트랙의 색과 지금 음량. 끈 악기는 dim(막대를 흐리게).
  function columnInfo() {
    const parts = (cur && cur.doc && cur.doc.parts) || [];
    return parts.map(function (p) {
      const name = p.instrument || p.name || "";
      const i = cur.tracks.indexOf(name);
      const stems = cur.src !== "master";
      return { name: name, color: instColor(name), level: i >= 0 ? (meterVals[i] || 0) : 0,
               dim: i < 0 || (stems && (!cur.vols || cur.vols[i] === 0)),
               toggle: i >= 0 && !cur.hidden.has(i) };   // 악보에서 눌러 끄고 켤 수 있나(완성 음원이면 악기별로 넘어간다)
    });
  }

  // ---------- 재생 ----------
  function onTick(t, playing, jump) {
    if (!cur) return;
    if (loop && t >= loop.b - .02 && (playing || t >= cur.song.duration - .01)) {
      cur.player.seek(loop.a);
      if (!playing) togglePlay();
      return;
    }
    if (jump || !playing) lastCt = headT = -1;
    if (!seekDragging) {
      $("lsNow").textContent = fmt(t);
      $("lsSeek").value = String(t);
      $("lsSeek").style.setProperty("--played", (100 * t / cur.song.duration) + "%");
    }
    updatePlayBtn(playing);
    if (playing) { if (!rafId) { headT = -1; rafId = requestAnimationFrame(frameLoop); } }
    else { meterVals = []; updateMeters(false); showSpot(t, true); }
  }
  // 재생 막대는 화면 갱신마다 움직인다(onTick은 0.3초마다라 그대로 쓰면 막대가 뚝뚝 끊긴다).
  // <audio>의 currentTime은 몇 프레임씩 같은 값에 머물기도 해서, 머무는 동안은 흐른 시간만큼
  // 앞으로 이어 그리고(0.25초까지), 조금 뒤로 물러나는 값은 무시해 막대가 떨지 않게 한다.
  // 크게 뒤로 가는 것(자리 옮기기)은 그대로 따른다.
  let rafId = 0, lastCt = -1, lastNow = 0, headT = -1;
  function frameLoop() {
    rafId = 0;
    if (!cur || !cur.player.playing) return;
    const now = performance.now(), ct = cur.player.time;
    if (loop && ct >= loop.b) { cur.player.seek(loop.a); return; }
    let t = ct;
    if (ct !== lastCt || cur.player.waiting) { lastCt = ct; lastNow = now; }
    else t = ct + Math.min(0.25, (now - lastNow) / 1000);
    if (headT >= 0 && t < headT && headT - t < 0.3) t = headT;
    headT = t;
    updateMeters(true);
    showSpot(t, false);
    rafId = requestAnimationFrame(frameLoop);
  }
  function updatePlayBtn(playing) {
    const on = playing === undefined ? (cur && cur.player.playing) : playing;
    $("lsPlay").classList.toggle("on", !!on);
    $("lsPlay").setAttribute("aria-label", on ? text("일시정지", "Pause") : text("재생", "Play"));
  }
  function togglePlay() {
    if (!cur) return;
    notice("");
    if (intro()) { $("lsStart").click(); return; }
    const player = cur.player;
    if (player.playing) player.pause();
    else player.play().catch(function (e) {
      if (cur.player === player && e.name !== "AbortError") alert(text("음원 재생 오류 · " + e.message, audioError(e.message || "")));
    });
  }
  let seekDragging = false;
  $("lsSeek").addEventListener("input", function () {
    seekDragging = true;
    $("lsNow").textContent = fmt(Number(this.value));
    this.style.setProperty("--played", (100 * Number(this.value) / Number(this.max)) + "%");
  });
  $("lsSeek").addEventListener("change", function () { seekDragging = false; if (cur) cur.player.seek(Number(this.value)); });
  $("lsPlay").addEventListener("click", togglePlay);
  document.querySelectorAll("input[name=lsSrc]").forEach(function (r) {
    r.addEventListener("change", function () {
      if (!cur) return;
      cur.src = r.value;
      preferStems = cur.src === "stems";
      const url = new URL(location.href);
      if (preferStems) url.searchParams.set("mix", "stems");
      else url.searchParams.delete("mix");
      history.replaceState(null, "", url);
      applyVolumes();
    });
  });

  // ---------- 정간보 따라가기 ----------
  function fallbackRate() {
    const g = SYNC.guessAnchors(cur.song, cur.siblings || [cur.song], cur.beats);
    if (g.length < 2) return 0;
    const st = SYNC.gakStarts(cur.beats);
    return (st[g[1].gak] + (g[1].cell || 0) - st[g[0].gak] - (g[0].cell || 0)) / (g[1].t - g[0].t);
  }
  // 정간보 쪽엔 칸을 칠하지 않고 **재생 막대**(jgb-embed-head)를 보낸다 — 정간 안 몫(frac)까지
  // 실어 보내므로 막대가 칸 단위로 뛰지 않고 위에서 아래로 흘러 내려간다.
  const compactPosition = matchMedia("(max-width:600px)");
  let lastGakText = "", currentSpot = null;
  function labelPosition(sp) {
    currentSpot = sp;
    const full = sp ? text((sp.gak + 1) + "각 " + (sp.cell + 1) + "정간",
                           "Gak " + (sp.gak + 1) + " · Cell " + (sp.cell + 1)) : "–";
    const txt = sp && lang.en && compactPosition.matches ? (sp.gak + 1) + " · " + (sp.cell + 1) : full;
    if (txt === lastGakText) return;
    $("lsGak").textContent = lastGakText = txt;
    $("lsGak").title = full;
    $("lsGak").setAttribute("aria-label", full);
  }
  compactPosition.addEventListener("change", () => labelPosition(currentSpot));
  function showSpot(t, always) {
    if (!cur || !cur.beats) return;
    const pos = SYNC.posAt(t, cur.anchors, cur.beats, cur.anchors.length === 1 ? fallbackRate() : 0);
    const sp = pos == null ? null : SYNC.spotOfPos(pos, cur.beats);
    labelPosition(sp);
    if (!frameReady || !cur.drawn) return;
    // 전주와 반복 사이에는 다음 시작 각, 끝 여운에는 마지막 각을 막대 없이 보여 준다.
    let preview, next;
    if (!sp && cur.anchors.length) {
      const upcoming = cur.anchors.find(function (a) { return a.t > t && !a.end; });
      const last = cur.anchors[cur.anchors.length - 1];
      if (upcoming) preview = upcoming.gak;
      else if (last.end) { preview = last.gak - (last.cell > 0 ? 0 : 1); next = -1; }
      else preview = cur.beats.length - 1;
      preview = Math.max(0, Math.min(preview, cur.beats.length - 1));
    }
    const gak = sp ? sp.gak : preview;
    if (next == null && gak != null) next = SYNC.nextGak(t, gak, cur.anchors);
    const prev = gak == null ? -1 : SYNC.prevGak(t, gak, cur.anchors);
    const key = (sp ? sp.gak + ":" + sp.cell + ":" + sp.frac.toFixed(3) : "idle:" + preview) + ":" + next + ":" + prev;
    if (key === lastMark && !always) return;
    lastMark = key;
    // A corrected attack moves only the Yanggeum marker. Never override
    // manually entered anchors or move the other instruments with it.
    let voices;
    if (sp && cur.guessed && cur.yang) {
      const at = window.JGB_YANGGEUM.atBeat(pos, cur.yang.changes);
      voices = [];
      voices[cur.yang.part] = SYNC.spotOfPos(at, cur.beats);
    }
    frame.contentWindow.postMessage({ type: "jgb-embed-head", gak: gak, voices, prevGak: prev, nextGak: next, idle: !sp,
      cell: sp && sp.cell, frac: sp && sp.frac, follow: true, cols: columnInfo() }, location.origin);
  }
  // ---------- 보기 방식 · 곡 목록 여닫기 ----------
  // 각별 확대를 기본으로 두고 사용자가 고른 보기는 이 브라우저에 기억한다.
  const LS_VIEW = "jgb_listen_view_v1", LS_LIST = "jgb_listen_list_v1";
  const savedView = localStorage.getItem(LS_VIEW);
  let viewMode = ["sheet", "follow"].includes(savedView) ? savedView : "focus";
  function sendView() {
    if (frameReady) frame.contentWindow.postMessage({
      type: "jgb-embed-view", mode: intro() ? "focus" : viewMode,
      reading: document.body.classList.contains("reading"), dark: document.body.classList.contains("dark")
    }, location.origin);
  }
  function applyView() {
    document.body.classList.toggle("sheet-view", viewMode === "sheet");
    closeDrawer();
    document.querySelectorAll(".ls-view button").forEach(function (b) {
      b.classList.toggle("on", b.dataset.view === viewMode);
      b.setAttribute("aria-pressed", String(b.dataset.view === viewMode));
    });
    sendView();
    if (cur && cur.player) showSpot(cur.player.time, true);
  }
  document.querySelectorAll(".ls-view button").forEach(function (b) {
    b.addEventListener("click", function () {
      viewMode = b.dataset.view; localStorage.setItem(LS_VIEW, viewMode); applyView();
    });
  });
  // 곡 목록과 길잡이를 좁은 화면에서만 서랍으로 띄운다. 화면 회전은 소리·재생에 관여하지 않는다.
  let drawer = null, opener = null;
  function setListOpen(on) {
    document.body.classList.toggle("list-closed", !on);
    $("lsListToggle").setAttribute("aria-expanded", String(on));
  }
  function setDrawer(id, from) {
    if (!drawer && !id) return;
    const restore = opener;
    drawer = id;
    opener = from;
    $("lsScrim").hidden = !id;
    document.body.classList.toggle("panel-open", id === "lsPanel");
    $("lsShowPanel").setAttribute("aria-expanded", String(id === "lsPanel"));
    if (floatingList.matches) setListOpen(id === "lsList");
    $("topBar").inert = !!id;
    $("lsList").inert = id === "lsPanel";
    for (const el of document.querySelector(".ls-main").children) {
      el.inert = !!id && el.id !== id;
    }
    if (id) {
      $(id).setAttribute("role", "dialog");
      $(id).setAttribute("aria-modal", "true");
      $(id === "lsList" ? "lsCloseList" : "lsClosePanel").focus({ preventScroll: true });
      if (id === "lsList" && !$("lsSearch").value) {
        $("lsGroups").querySelector(".on")?.scrollIntoView({block:"nearest"});
      }
    } else {
      for (const item of [$("lsList"), $("lsPanel")]) {
        item.removeAttribute("role");
        item.removeAttribute("aria-modal");
      }
      restore?.focus({ preventScroll: true });
    }
  }
  function closeDrawer() { setDrawer(null); }
  $("lsScrim").onclick = $("lsClosePanel").onclick = $("lsCloseList").onclick = closeDrawer;
  $("lsShowPanel").onclick = () => setDrawer("lsPanel", $("lsShowPanel"));
  function toggleList(from) {
    if (floatingList.matches) return setDrawer("lsList", from);
    const on = from === $("lsBrowse") || document.body.classList.contains("list-closed");
    setListOpen(on);
    localStorage.setItem(LS_LIST, on ? "1" : "0");
    if (on && from === $("lsBrowse")) $("lsSearch").focus();
  }
  for (const el of [$("lsListToggle"), $("lsBrowse")]) el.onclick = () => toggleList(el);
  function refreshList() {
    closeDrawer();
    setListOpen(!floatingList.matches && localStorage.getItem(LS_LIST) !== "0");
    document.body.classList.toggle("floating-list", floatingList.matches);
    document.body.classList.toggle("floating-panel", floatingPanel.matches);
    // 음량과 음소거 값은 회전해도 그대로 둔다.
    (floatingPanel.matches ? $("lsPhotosLink") : $("lsShowPanel")).before($("lsMaster"));
    syncMute();
  }
  function setReading(on) {
    if (on === document.body.classList.contains("reading")) return;
    closeDrawer();
    document.body.classList.toggle("reading", on);
    $("lsExpand").setAttribute("aria-pressed", String(on));
    labelExpand();
    sendView();
  }
  function labelExpand() {
    $("lsExpand").title = document.body.classList.contains("reading")
      ? text("기본 보기로 돌아가기", "Exit expanded score") : text("악보 집중 보기", "Expand score");
    $("lsExpand").setAttribute("aria-label", $("lsExpand").title);
  }
  $("lsExpand").onclick = () => setReading(!document.body.classList.contains("reading"));
  floatingList.addEventListener("change", refreshList);
  floatingPanel.addEventListener("change", refreshList);
  refreshList();
  applyView();

  function sendDoc() {
    if (!frameReady || !cur || !cur.doc) return;
    sendView();
    const doc = JSON.parse(JSON.stringify(cur.doc));
    doc.controls = Object.assign({}, doc.controls, { lyricsLane: true, scoreView: (doc.parts || []).length > 1 });
    lastMark = "";
    frame.contentWindow.postMessage({ type: "jgb-embed-doc", doc: doc, version: songVersion,
      lanes: laneControl.visible ? null : cur.plainLanes }, location.origin);
  }
  window.addEventListener("message", function (e) {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    const d = e.data || {};
    if (d.type === "jgb-embed-ready") { frameReady = true; sendView(); sendDoc(); }
    else if (d.type === "jgb-embed-toggle" && cur && cur.drawn) toggleFromScore(Number(d.part));
    else if (d.type === "jgb-embed-drawn" && cur && d.version === songVersion) {
      if (d.error) { scoreUnavailable(); return; }
      cur.drawn = true;
      if (service.local && !$("lsYangNote").hidden && window.JGB_YANGGEUM) {
        window.JGB_YANGGEUM.editorLink(frame).then(url => {
          if (d.version !== songVersion) return;
          $("lsEdit").href = url;
          $("lsEdit").hidden = false;
        }).catch(() => { /* This browser cannot compress local editor links. */ });
      }
      showSpot(cur.player.time, true);
      frame.style.visibility = "";
      if (intro()) requestAnimationFrame(() => requestAnimationFrame(drawArt));
    }
  });

  // 편집기가 캐시에 있어도 첫 준비 신호를 놓치지 않도록 수신기를 연결한 뒤 연다.
  frame.src = frame.dataset.src || frame.src;

  // ---------- 각 맞춤 ----------
  function nextGak() {
    if (!cur.guessed && cur.anchors.length) return cur.anchors[cur.anchors.length - 1].gak + 1;
    return Math.max(0, (Number($("lsNextGak").value) || 1) - 1);
  }
  function renderAnchors() {
    if (!cur || !cur.beats) return;
    const n = cur.beats.length;
    $("lsAlignState").textContent = cur.guessed
      ? "각 시작점 자동 설정"
      : "시작점 " + cur.anchors.length + "개 지정 · 총 " + n + "각";
    const ng = nextGak();
    $("lsNextGak").max = String(n);
    $("lsNextGak").value = String(Math.min(n, ng + 1));
    $("lsNextGak").disabled = !cur.guessed && cur.anchors.length > 0;
    $("lsMark").textContent = (Math.min(n, ng + 1)) + "각 시작점 지정";
    $("lsMark").disabled = ng >= n;
    const ol = $("lsAnchors");
    ol.textContent = "";
    if (cur.guessed) return;
    cur.anchors.forEach(function (a, i) {
      const li = document.createElement("li");
      li.innerHTML = "<button type=\"button\" class=\"go\"></button><button type=\"button\" class=\"del\" title=\"지우기\">×</button>";
      li.firstChild.textContent = (a.gak + 1) + "각  " + fmt(a.t);
      li.firstChild.addEventListener("click", function () { cur.player.seek(a.t); });
      li.lastChild.addEventListener("click", function () {
        cur.anchors = cur.anchors.filter(function (_, j) { return j !== i; });
        afterAnchorChange();
      });
      ol.appendChild(li);
    });
  }
  function afterAnchorChange() {
    if (!cur.anchors.length) useGuess();
    renderAnchors();
    lastMark = "";
    showSpot(cur.player.time);
    scheduleSave();
  }
  function markHere() {
    if (!cur || !cur.beats) return;
    const g = nextGak();
    if (g >= cur.beats.length) return;
    if (cur.guessed) { cur.anchors = []; cur.guessed = false; }
    cur.anchors = cur.anchors.concat([{ t: cur.player.time, gak: g }])
      .sort(function (a, b) { return a.t - b.t; });
    afterAnchorChange();
  }
  function undoMark() {
    if (!cur || cur.guessed || !cur.anchors.length) return;
    cur.anchors = cur.anchors.slice(0, -1);
    afterAnchorChange();
  }
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    const c = cur;
    saveTimer = setTimeout(function () { saveTimer = null; save(c); }, SAVE_DELAY);
  }
  function flushSave() {
    if (!saveTimer) return;
    clearTimeout(saveTimer); saveTimer = null;
    save(cur);
  }
  function save(c) {
    if (!c || !service.local) return;
    const body = { score: c.song.score, anchors: c.guessed ? [] : c.anchors };
    api("/nia/anchors/" + c.song.num, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function () {
        c.song.anchored = !c.guessed && c.anchors.length > 0;
        renderList();
      })
      .catch(function (e) { $("lsAlignState").textContent = "시작점 저장 오류 · " + e.message; });
  }
  $("lsMark").addEventListener("click", markHere);
  $("lsUndo").addEventListener("click", undoMark);
  $("lsClear").addEventListener("click", function () {
    if (!cur || cur.guessed) return;
    if (!confirm("지정한 시작점을 모두 삭제하고 자동 설정으로 전환하시겠습니까?")) return;
    cur.anchors = [];
    afterAnchorChange();
  });
  $("lsNextGak").addEventListener("change", function () { if (cur) renderAnchors(); });

  // ---------- 단축키 ----------
  document.addEventListener("keydown", function (e) {
    if (!cur || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
      if (drawer) closeDrawer();
      else setReading(false);
      return;
    }
    if (drawer) return;
    if (e.defaultPrevented || e.target.closest("dialog,button,a,input,[role=button]")) return;
    if (intro() && e.code !== "Space") return;
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    else if (ALIGN_UI && e.code === "KeyA") { e.preventDefault(); markHere(); }
    else if (ALIGN_UI && e.code === "KeyZ") { e.preventDefault(); undoMark(); }
    else if (e.code === "ArrowLeft") { e.preventDefault(); cur.player.seek(cur.player.time - 5); }
    else if (e.code === "ArrowRight") { e.preventDefault(); cur.player.seek(cur.player.time + 5); }
  });
  window.addEventListener("beforeunload", flushSave);

  // 검증용 창구(편집기의 window.jgbAudioEvents와 같은 성격)
  window.jgbListen = { get player() { return cur && cur.player; }, get anchors() { return cur && cur.anchors; } };

  window.addEventListener("hashchange", () => {
    const num = location.hash.slice(1);
    if (num) openSong(num);
    else openSong("0005",true);
  });

  // Relabel the live controls in place so playback, slider values, search and open drawers survive.
  lang.onChange(() => {
    introDescription();
    labelList();
    notice(lastNotice);
    labelExpand();
    updatePlayBtn();
    if (!cur) {
      document.title = text("고정 템포 · 합주 감상 · 우물사이", "Fixed tempo · Listen & Follow · Umulsai");
      return;
    }
    labelTitle(cur.song);
    labelPosition(currentSpot);
    if (!loop) $("lsLoop").title = text("구간 반복", "Loop a passage");
    for (const row of $("lsMixer").children) labelTrack(row, cur.tracks[row.dataset.i]);
    guide();
    arrangePanel();
    if (!$("lsNoScore").hidden) labelVoices();
  });

  // ---------- 시작 ----------
  const localParts = service.local ? import("./listen-yanggeum.js")
    .then(() => window.JGB_YANGGEUM.localCollection())
    .catch(e => { console.warn("추가 정간보를 읽을 수 없습니다.", e); }) : null;
  Promise.all([service.songs({ lanes: true }), localParts]).then(function ([j, extra]) {
    gayageum = j.gayageum || {};
    songs = (j.songs || []).map(s => SYNC.forListening(extra ? extra.attach(s) : s));
    renderList();
    const want = location.hash.slice(1);
    const solo = extra && new URL(location.href).searchParams.get("solo") === "양금" ? "양금" : "";
    const startGak = solo ? Number(new URL(location.href).searchParams.get("gak")) - 1 : -1;
    if (want && songs.some(function (s) { return s.num === want; })) openSong(want, false, solo, startGak);
    else if (songs.some(s => s.num === "0005")) openSong("0005",true);
    else if (songs.length) openSong(songs[0].num);
    else document.body.classList.remove("loading");
  }).catch(function (e) {
    document.body.classList.remove("loading");
    if (floatingList.matches) setDrawer("lsList", $("lsListToggle"));
    else setListOpen(true);
    $("lsGroups").innerHTML = "";
    const p = document.createElement("p");
    p.className = "ls-empty";
    p.dataset.failed = "true";
    $("lsWelcome").hidden = true;
    $("lsGroups").appendChild(p);
    labelList();
    console.error(e);
  });
})();
