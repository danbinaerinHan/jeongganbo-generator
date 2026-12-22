/* ============================================================================
   우물사이 — 악보 게시 (1단계: 계정 없는 익명 게시)
   ============================================================================
   [재생]처럼 눌러야 쓰이는 기능이 아니라 언제든 주소로 들어올 수 있어서
   editor.html이 app.js **뒤에** 미리 싣는다(window.jgbDoc이 있어야 하므로 뒤).

   ── 이 파일이 app.js를 한 줄도 안 고치는 까닭 ──────────────────────────────
   app.js는 4,000줄짜리 단일 IIFE다. 게시 배선을 그 안에 넣으면 문서·렌더·팔레트와
   서버 이야기가 한 덩어리로 엉킨다. 그래서 app.js는 `window.jgbDoc` 여섯 개만
   내놓고(state·adopt·hasSavedWork·title·pubId·setPubId), 서버와 말하는 일은
   전부 여기서 한다. 이 창구 밖으로 손을 뻗지 말 것 — 창구가 곧 경계다.

   ── 주소 규칙: umulsai.com/#v=ab12cd34 ────────────────────────────────────
   경로(/s/ab12cd34)가 아니라 **해시**인 것은 지금 호스팅(GitHub Pages)이 경로
   리라이트를 못 해서다. 링크 공유(#s=…)와 같은 방식이라 서버 설정이 0이고,
   짧은 주소의 목적(메신저에서 안 잘림)은 이걸로 이미 이룬다. 경로 주소는 카톡·
   트위터 공유 카드(OG 태그)가 필요해질 때 호스팅과 함께 옮기면 된다.

   ── 수정 권한이 어디 있나 ────────────────────────────────────────────────
   게시하면 서버가 토큰을 딱 한 번 돌려준다. 그 토큰은 **이 브라우저의
   localStorage(jgb_published_v1)에만** 남고, 문서에는 게시물 id만 실린다.
   그래서 .jgb.json 파일이나 공유 링크를 남에게 줘도 수정 권한은 안 넘어가고,
   남의 악보를 열어 고친 뒤 게시하면 새 게시물이 되며 원래 id가 원본(fork_of)으로
   기록된다. 토큰을 잃으면 되찾을 길이 없다(익명이라 본인 확인을 할 수가 없다).
   ============================================================================ */
(function () {
  "use strict";

  const lang = window.JGB_LANG;
  const t = lang ? lang.text : ko => ko;
  const CFG = window.JGB_CLOUD || {};
  // 공개 키. Supabase가 2025년에 이름을 바꿔 지금은 `sb_publishable_…`이고, 그 전 프로젝트는
  // JWT 꼴 anon 키(`eyJ…`)를 쓴다. 둘 다 받는다(`anonKey`는 옛 설정 파일 이름).
  const KEY = CFG.key || CFG.anonKey || "";
  const ON = !!(CFG.url && KEY) && location.protocol !== "file:";
  // 공유마당(공개 목록)를 열어 두었는가 — 운영 스위치. 닫혀 있으면 목록으로 가는 길과
  // '공개로 올리기' 선택이 함께 사라지고, 모든 게시가 '주소를 아는 사람만'이 된다.
  // 까닭은 js/cloud-config.js 주석 참고(신고 절차가 갖춰지기 전에는 목록을 안 연다).
  const BROWSE_ON = CFG.browse !== false;
  const HASH_RE = /^#v=([a-z0-9]{4,32})$/;
  // 관리자로 열기 — 관리 화면(admin.html)의 [열기]가 이 주소로 보낸다.
  const AHASH_RE = /^#va=([a-z0-9]{4,32})$/;

  function $(id) { return document.getElementById(id); }
  // ---------- 악보 종류 ----------
  // 이 파일은 두 페이지가 함께 싣는다: 정악 정간보(editor.html, app.js의 jgbDoc) · 타악 정간보
  // (percussion.html, percussion.js의 jgbDoc — kind: "perc"). 서버엔 둘이 같은 표에 오르고
  // 문서 안의 `kind`로 갈린다(server/schema.sql의 scores.kind). 주소로 받은 악보가 **다른 종류**면
  // 그 종류의 페이지로 넘긴다 — 퍼진 주소(umulsai.com/#v=…)는 전부 편집기로 오기 때문이다.
  const PAGE = { jeongak: "editor.html", perc: "percussion.html" };
  function myKind() { return (window.jgbDoc && window.jgbDoc.kind) || "jeongak"; }
  function docKind(d) { return d && d.kind === "perc" ? "perc" : "jeongak"; }
  function siteBase() { return location.origin + location.pathname.replace(/[^/]*$/, ""); }
  // 받은 악보가 이 페이지의 종류가 아니면 맞는 페이지로 보내고 true
  function bounce(doc, hash) {
    const k = docKind(doc);
    if (k === myKind()) return false;
    const target = siteBase() + PAGE[k] + hash;
    location.replace(lang ? lang.url(target) : target);
    return true;
  }
  // 통계는 앱 동작에 영향 주지 않는다 (app.js의 track과 같은 성격)
  function track(name, props) { try { if (window.jgbTrack) window.jgbTrack(name, props); } catch (e) {} }
  function stripHash() {
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  }

  // ---------- 레일의 [계정] ----------
  // 계정은 게시와 별개 스위치라(JGB_CLOUD.accounts) 서버가 없을 때의 이른 반환보다
  // **앞에서** 여닫는다. 마크업이 display:none으로 태어나고 여기서만 켜지므로,
  // 스위치를 안 켠 채 배포해도 없는 문이 보이는 일이 없다.
  // 배선을 cloud.js에 둔 까닭: 레일 버튼을 서버 설정에 따라 여닫는 자리가 이미 여기다
  // (btnPublish·btnBrowse). 세션 자체는 js/user-session.js가 혼자 맡는다.
  (function () {
    const a = $("btnAccount");
    if (!a) return;
    const U = window.jgbUser;
    if (!U || !U.on) return;                 // 대기 모드 — 숨은 채로 둔다
    a.style.display = "";
    // 들어와 있으면 글씨로 알린다. 상단바·레일 버튼은 '기호 + 아래 작은 글씨'가 한 꼴이고
    // 값이 있는 것은 그 글씨 자리에 **지금 값**을 보여주는 것이 이 앱의 문법이다(배율·입력 방식).
    function updateAccount(s) {
      const lbl = a.querySelector(".lbl");
      if (lbl) lbl.textContent = s ? t("내 계정", "My account") : t("계정", "Account");
      a.classList.toggle("on", !!s);
      a.setAttribute("data-tip", s
        ? t("내 계정\n· ", "My account\n· ") + (s.email || t("로그인 상태", "Signed in"))
        : t("계정\n· 이메일 인증으로 로그인\n· 로그인 없이 악보 작성 및 게시 가능", "Account\n· Sign in with email\n· Write and publish scores without signing in"));
    }
    U.onChange(updateAccount);
    lang?.onChange(() => updateAccount(U.get()));
  })();

  // ---------- 레일의 [문의·제안] · 도움말 꼬리말 링크 ----------
  // 게시판도 제 스위치(JGB_CLOUD.board)가 있어 아래 이른 반환보다 **앞에서** 여닫는다.
  // 마크업이 display:none으로 태어나므로 스위치를 안 켠 채 배포해도 빈 문이 안 보인다.
  (function () {
    if (!(CFG.url && KEY) || CFG.board === false) return;     // board.js의 ON과 같은 판정(file://도 연다 — home.js와 같이)
    ["btnBoard", "helpBoardLink"].forEach(function (id) { const e = $(id); if (e) e.style.display = ""; });
  })();

  // 기존 게시물의 표지 교체도 새 게시와 같은 그림을 쓴다. 로컬에서도 게시 없이 호출할 수 있다.
  window.jgbMakeThumb = makeThumb;

  // ---------- 서버가 없을 때 ----------
  // 버튼을 숨겨 '눌렀는데 아무 일도 안 일어나는' 상태를 안 만든다. 주소로 들어온
  // 경우엔 왜 안 열리는지 한 번은 말해 줘야 하므로 알림만 남긴다.
  if (!ON) {
    const b = $("btnPublish");
    if (b) b.style.display = "none";
    const br = $("btnBrowse");
    if (br) br.style.display = "none";   // 목록도 서버가 있어야 뜻이 있다
    if (HASH_RE.test(location.hash)) {
      stripHash();
      alert(t("현재 공유 주소로 악보를 열 수 없습니다.", "This shared score can’t be opened right now."));
    }
    return;
  }

  // 공유마당를 닫아 둔 동안은 목록으로 가는 길도 없앤다 — 눌러 봐야 '준비 중'만 나오는
  // 버튼을 상단바에 세워 두면 고장으로 읽힌다.
  if (!BROWSE_ON) {
    const br = $("btnBrowse");
    if (br) br.style.display = "none";
  }

  // ---------- 서버와 말하기 ----------
  // supabase-js를 안 들인다(무의존 원칙) — PostgREST의 RPC는 그냥 POST 한 번이다.
  // 대시보드가 보여주는 주소는 자리에 따라 `…supabase.co`이기도 하고 `…/rest/v1`이기도 하다.
  // 어느 쪽을 붙여넣어도 되게 받아들인다 — 복사한 자리 때문에 안 되는 일은 없어야 한다.
  const API = CFG.url.replace(/\/+$/, "").replace(/\/rest\/v1$/, "") + "/rest/v1/rpc/";

  // 헤더는 `apikey` 하나면 된다 — 로그인이 없으므로 PostgREST가 anon 역할로 처리하고,
  // 권한은 서버가 준 것(RPC 넷)까지다. 옛 JWT 꼴 키(eyJ…)일 때만 Authorization도 함께
  // 보낸다: 그 시절 관례라 안 보내도 되지만, 옛 프로젝트에서 굳이 다르게 굴 이유가 없다.
  // 새 키(sb_publishable_…)는 JWT가 아니라 Bearer로 실어 보내면 안 된다.
  const HEADERS = { "apikey": KEY, "Content-Type": "application/json" };
  if (/^eyJ/.test(KEY)) HEADERS["Authorization"] = "Bearer " + KEY;

  // Only translate known server messages. Keep any moderator's reason verbatim.
  const serverErrors = {
    "악보 문서가 아닙니다.": "Invalid score file.",
    "악보 문서가 아닙니다(controls 없음).": "Invalid score file. The settings are missing.",
    "악보가 너무 큽니다(1MB 넘음).": "The score is larger than 1 MB.",
    "미리보기 그림 형식이 아닙니다.": "Invalid score preview.",
    "미리보기 그림이 너무 큽니다.": "The score preview is too large.",
    "알 수 없는 이용 조건입니다.": "Choose a valid license.",
    "한 시간에 올릴 수 있는 악보 수를 넘었습니다. 잠시 뒤 다시 시도해 주세요.": "You’ve reached the hourly publishing limit. Please try again later.",
    "주소를 만들지 못했습니다. 다시 시도해 주세요.": "Could not create a share link. Please try again.",
    "이 악보를 고칠 권한이 없습니다.": "You don’t have permission to update this score.",
    "이 악보를 지울 권한이 없습니다.": "You don’t have permission to remove this score.",
    "악보를 찾을 수 없습니다.": "Score not found.",
    "관리자만 할 수 있습니다.": "Only administrators can do this.",
    "무엇을 왜 고쳤는지 적어 주세요.": "Describe your changes and why you made them."
  };
  function errorText(e) {
    const msg = e && e.message;
    if (!msg || !lang?.en) return msg;
    if (Object.hasOwn(serverErrors, msg)) return serverErrors[msg];
    return msg.replace(/^게시가 중단된 악보입니다\.( 사유: )?/, (_, reason) =>
      "This score has been taken down." + (reason ? " Reason: " : ""));
  }

  function rpc(fn, body) {
    return fetch(API + fn, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body || {}),
    }).catch(function () {
      throw new Error(t("서버에 연결하지 못했습니다. 인터넷 연결을 확인하십시오.", "Could not connect to the server. Check your internet connection."));
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (res.ok) return data;
        // PostgREST는 raise exception의 문구를 message로 돌려준다. 서버가 사람 말로
        // 적어 둔 이유(악보가 너무 큼·시간당 횟수 넘김·권한 없음)를 그대로 보여주는
        // 것이 가장 친절하다 — 여기서 다시 번역하면 서버와 말이 어긋난다.
        throw new Error((data && (data.message || data.hint)) || (t("게시 서버 오류", "Publishing server error") + " (" + res.status + ")"));
      });
    });
  }

  // ---------- 이 브라우저가 가진 수정 열쇠 ----------
  const LS_PUB = "jgb_published_v1";     // [{ id, token, title, time }]
  const LS_PREF = "jgb_pub_prefs_v1";    // 지난번 지은이·이용 조건 (매번 다시 고르지 않게)
  const PUB_MAX = 30;

  function loadPubs() {
    try { const a = JSON.parse(localStorage.getItem(LS_PUB)); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function savePubs(list) {
    try { localStorage.setItem(LS_PUB, JSON.stringify(list.slice(0, PUB_MAX))); } catch (e) {}
  }
  function pubRec(id) {
    if (!id) return null;
    return loadPubs().filter(function (p) { return p.id === id; })[0] || null;
  }
  function tokenFor(id) { const r = pubRec(id); return r ? r.token : null; }
  function rememberPub(id, token, title, isPublic) {
    const list = loadPubs().filter(function (p) { return p.id !== id; });
    list.unshift({ id: id, token: token, title: title || "제목 없음",
                   pub: isPublic !== false, time: new Date().toISOString() });
    savePubs(list);
  }
  function forgetPub(id) {
    savePubs(loadPubs().filter(function (p) { return p.id !== id; }));
  }
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(LS_PREF)) || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(LS_PREF, JSON.stringify({
        author: $("pubAuthor").value.trim(), license: $("pubLicense").value,
        pub: $("pubPublic").checked }));
    } catch (e) {}
  }

  // 나눠 줄 주소는 **사이트 루트**로 만든다(umulsai.com/#v=…) — 편집기가 editor.html로 옮겨 간
  // 뒤에도 주소가 짧고 옛 주소와 같은 꼴이다. 루트의 첫 화면(index.html)이 #v=를 보고 편집기로 넘긴다.
  // 타악보는 처음부터 제 페이지 주소로 준다 — 루트로 주면 첫 화면 → 편집기 → 타악보로 두 번 넘어간다.
  function scoreUrl(id) { return siteBase() + (myKind() === "perc" ? PAGE.perc : "") + "#v=" + id; }

  // 자동 복사가 막힌 환경(권한 없음·비보안 출처)에서는 손으로 복사할 수 있게 보여준다
  // — app.js의 링크 복사와 같은 폴백.
  function copyText(text, okMsg) {
    return navigator.clipboard.writeText(text).then(function () {
      alert(okMsg);
    }).catch(function () {
      prompt(t("공유 주소를 자동으로 복사할 수 없습니다. 아래 주소를 직접 복사하세요.", "Could not copy the share link automatically. Copy it below."), text);
    });
  }

  // ---------- 미리보기 그림 ----------
  // 첫 쪽의 벡터 원본을 카드 표시 폭의 두 배로 그린다. 유난히 긴 종이는 비율을 지켜
  // 긴 쪽을 제한하고, 서버 허용량에 안 들어가는 경우에만 화질과 크기를 차례로 낮춘다.
  async function makeThumb() {
    const maxLength = 190000;
    try {
      const doc = window.jgbDoc;
      const svg = doc?.thumbSvg ? doc.thumbSvg() : document.querySelector("#sheet .page svg");
      if (!svg || svg.localName !== "svg") return null;
      const { width, height } = svg.viewBox.baseVal;
      if (!(width > 0 && height > 0)) return null;
      const scale = Math.min(600 / width, 1200 / height);
      const node = svg.cloneNode(true);
      node.querySelectorAll(".no-print").forEach(n => n.remove());
      if ($("gakNumMode")?.value === "screen") {
        node.querySelectorAll(".gak-num").forEach(n => n.remove());
      }
      doc?.embedFonts?.(node);
      node.setAttribute("width", Math.max(1, Math.round(width * scale)));
      node.setAttribute("height", Math.max(1, Math.round(height * scale)));
      const xml = new XMLSerializer().serializeToString(node);
      const img = new Image();
      await new Promise((ok, fail) => {
        img.onload = ok;
        img.onerror = fail;
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      for (const factor of [1, .85, .7, .55, .4, .25]) {
        canvas.width = Math.max(1, Math.round(width * scale * factor));
        canvas.height = Math.max(1, Math.round(height * scale * factor));
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // 지원하지 않는 브라우저에서는 toDataURL이 PNG를 돌려준다.
        for (const quality of [1, .95, .9]) {
          const uri = canvas.toDataURL("image/webp", quality);
          if (uri.length <= maxLength && /^data:image\/(webp|png);base64,/.test(uri)) return uri;
          if (!uri.startsWith("data:image/webp;")) break;
        }
      }
    } catch (e) { /* 미리보기만 실패해도 악보 본문은 게시할 수 있다. */ }
    return null;
  }

  const LICENSE_KO = {
    "none": "저작권 유보", "cc-by": "CC BY", "cc-by-nc": "CC BY-NC",
    "cc-by-sa": "CC BY-SA", "cc-by-nc-sa": "CC BY-NC-SA", "cc0": "CC0",
  };

  // ---------- 게시 창 ----------
  function setBusy(on) {
    ["pubGo", "pubNew", "pubCancel", "pubDelete", "pubAdminGo"].forEach(function (id) {
      const el = $(id); if (el) el.disabled = on;
    });
  }

  // 관리자로 연 악보를 편집 중인가. pubId가 갈아치워졌으면(새 문서·다른 악보 열기) 아니다 —
  // adminEditing만 보면 엉뚱한 악보를 남의 자리에 되쓸 수 있다.
  function adminMode() {
    return !!(adminEditing && adminOn() && window.jgbDoc.pubId() === adminEditing);
  }

  // 이 문서에 앱이 못 읽는 자리가 몇 군데인가. 세는 자는 app.js에 있다(선율 에디터가 빨간
  // 바탕을 깔 때 쓰는 그 함수) — 여기서 다시 세면 화면에 빨갛게 보이는 자리와 어긋난다.
  // 서버는 악보를 못 읽으므로(schema.sql 설계 뼈대 ①) **재는 일은 여기서 하고 숫자만 올린다.**
  // 옛 app.js(badCount가 없던 판)와도 같이 돌게 null을 돌려준다 — 그러면 서버가 안 적는다.
  function badCount() {
    try { return window.jgbDoc.badCount ? window.jgbDoc.badCount() : null; } catch (e) { return null; }
  }

  // 올리기 전 한 줄.
  function showSyntaxNote() {
    const el = $("pubSyntax");
    if (!el) return;
    const n = badCount() || 0;
    el.textContent = n ? t("입력 문법 오류 " + n + "건", n + (n === 1 ? " notation error" : " notation errors")) : "";
    el.style.display = n ? "" : "none";
  }

  // A language change must not reopen the dialog or reset its fields or permissions.
  function updatePubLabels() {
    showSyntaxNote();
    const mine = !!tokenFor(window.jgbDoc.pubId());
    $("pubHead").textContent = adminMode() ? t("관리자 갱신", "Admin update")
      : mine ? t("게시한 악보 갱신", "Update published score") : t("악보 게시", "Publish score");
    $("pubGo").textContent = mine ? t("갱신", "Update") : t("게시", "Publish");
  }

  function openPubModal() {
    // 관리자로 연 악보는 **되쓰는 길 하나만** 연다. 여느 칸을 살려 두면 [게시]를 눌러
    // 남의 악보를 베낀 새 게시물이 하나 더 생긴다.
    const adm = adminMode();
    // ★ 되돌리는 쪽도 함께 적을 것. 창은 한 번 만들어 두고 여닫으므로, 관리자 모드에서
    //   숨긴 것을 여느 모드에서 되살리지 않으면 그 탭에서는 영영 안 보인다(열쇠 안내가
    //   그랬다). 아래 네 개는 여느 경로가 다시 정해 주지만 그래도 여기서 함께 되돌린다 —
    //   '숨긴 자리와 되살리는 자리가 같아야' 새 항목을 더할 때 빠뜨리지 않는다.
    ["pubExisting", "pubForkNote", "pubForkTag", "pubNew", "pubDelete", "pubKeyNote"].forEach(function (k) {
      const el = $(k); if (el) el.style.display = adm ? "none" : "";
    });
    $("pubAdmin").style.display = adm ? "" : "none";
    $("pubAdminGo").style.display = adm ? "" : "none";
    $("pubGo").style.display = adm ? "none" : "";
    ["pubAuthor", "pubLicense", "pubPublic", "pubRights"].forEach(function (k) {
      const f = $(k) && $(k).closest(".field");
      if (f) f.style.display = adm ? "none" : "";
    });
    updatePubLabels();
    if (adm) {
      $("pubAdminNote").value = "";
      setBusy(false);
      $("pubModal").style.display = "flex";
      setTimeout(function () { $("pubAdminNote").focus(); }, 0);
      return;
    }

    const id = window.jgbDoc.pubId();
    const rec = pubRec(id);
    const tok = rec ? rec.token : null;
    const mine = !!(id && tok);          // 내가 게시했고 열쇠도 이 브라우저에 있다
    const orphan = !!(id && !tok);       // 게시물에서 온 문서인데 열쇠가 없다(남의 것/열쇠 잃음)

    $("pubExisting").style.display = mine ? "" : "none";
    if (mine) $("pubUrl").value = scoreUrl(id);
    // 남의 악보를 열어 둔 채 올리려는 것 — 제목 옆 붉은 표시와 아래 한 줄이 한 짝이다
    $("pubForkNote").style.display = orphan ? "" : "none";
    $("pubForkTag").style.display = orphan ? "" : "none";
    $("pubNew").style.display = mine ? "" : "none";
    $("pubDelete").style.display = mine ? "" : "none";
    // 이미 한 번 확인하고 올린 사람에게 같은 것을 또 묻지 않는다
    $("pubRights").checked = mine;

    const pref = loadPrefs();
    if (!$("pubAuthor").value && pref.author) $("pubAuthor").value = pref.author;
    if (pref.license) $("pubLicense").value = pref.license;
    // 공개가 기본이다 — 여기는 '나눠 보는 곳'이라 올리는 이의 보통 뜻이 그쪽이다.
    // 이미 올린 것을 다시 열 때는 그때 정한 값을 그대로 보여준다.
    $("pubPublic").checked = BROWSE_ON && (mine ? (rec.pub !== false) : (pref.pub !== false));
    // 공유마당를 닫아 둔 동안엔 고를 것이 없다 — 목록이 없는데 '목록에 올리기'를 물으면
    // 켜 놓고도 아무 데도 안 뜨는 꼴이 된다. 칸을 감추고 모두 '주소를 아는 사람만'으로.
    $("pubPublic").closest(".field").style.display = BROWSE_ON ? "" : "none";

    setBusy(false);
    $("pubModal").style.display = "flex";
  }
  function closePubModal() { $("pubModal").style.display = "none"; }

  // asNew = true → 열쇠가 있어도 일부러 새 게시물로 (원본은 fork_of로 남는다)
  function doPublish(asNew) {
    if (!$("pubRights").checked) {
      alert(t("이 악보를 공개할 권리가 있는지 확인하십시오.", "Please confirm that you have the right to publish this score."));
      return;
    }
    const doc = window.jgbDoc.state();
    const id = window.jgbDoc.pubId();
    const tok = tokenFor(id);
    const isPublic = $("pubPublic").checked;
    savePrefs();
    setBusy(true);

    const done = function () { setBusy(false); };
    const fail = function (e) { setBusy(false); alert(errorText(e) || t("게시하지 못했습니다.", "Could not publish the score.")); };
    const whereNote = () => isPublic
      ? t("• 공개 범위 · 공유마당에 공개\n", "• Listed publicly in the Score Library.\n")
      : t("• 공개 범위 · 공유 주소를 아는 사람만 열람 가능(목록 비공개)\n", "• Unlisted. Anyone with the link can view this score.\n");

    // 그림을 먼저 뜬 뒤 올린다. 못 떠도(null) 그냥 올린다 — 카드에 그림만 안 보일 뿐이다.
    makeThumb().then(function (thumb) {
      if (tok && !asNew) {
        return rpc("update_score", { p_id: id, p_token: tok, p_doc: doc,
                                     p_public: isPublic, p_thumb: thumb,
                                     p_lint: badCount() }).then(function () {
          rememberPub(id, tok, window.jgbDoc.title(), isPublic);
          track("publish_update");
          done(); closePubModal();
          return copyText(scoreUrl(id), t("악보를 갱신하고 기존 공유 주소를 복사했습니다.", "Score updated. The existing share link has been copied."));
        });
      }
      return rpc("publish_score", {
        p_doc: doc,
        p_author: $("pubAuthor").value.trim(),
        p_license: $("pubLicense").value,
        // 지금 문서가 어느 게시물에서 왔다면 그것을 원본으로 남긴다 — 같은 곡의 다른
        // 가락이 계보로 쌓인다. 서버가 실재하는 id만 받아 적으므로 낯선 값은 그냥 버려진다.
        p_fork_of: id || null,
        p_public: isPublic,
        p_thumb: thumb,
        // 올리는 순간 함께 재 둔다 — 관리 화면의 '문법 오류' 탭이 저절로 채워진다
        p_lint: badCount(),
      }).then(function (r) {
        rememberPub(r.id, r.token, window.jgbDoc.title(), isPublic);
        window.jgbDoc.setPubId(r.id);
        track("publish", { v: isPublic ? "public" : "unlisted" });
        done(); closePubModal();
        return copyText(scoreUrl(r.id),
          t("악보를 게시하고 공유 주소를 복사했습니다.\n\n", "Score published. The share link has been copied.\n\n") + whereNote() +
          t("• 수정·삭제 권한은 현재 브라우저에만 저장됩니다. 사이트 데이터를 삭제하면 이 권한을 복구할 수 없습니다.", "• Only this browser can update or remove the score. Clearing site data permanently removes that access."));
      });
    }).catch(fail);
  }

  function doDelete() {
    const id = window.jgbDoc.pubId();
    const tok = tokenFor(id);
    if (!tok) return;
    if (!confirm(t("악보 게시를 중단하시겠습니까?\n기존 공유 주소로는 더 이상 악보를 열람할 수 없습니다.", "Unpublish this score?\nThe existing share link will stop working."))) return;
    setBusy(true);
    rpc("delete_score", { p_id: id, p_token: tok }).then(function () {
      forgetPub(id);
      window.jgbDoc.setPubId(null);
      track("publish_delete");
      setBusy(false); closePubModal();
      alert(t("게시를 중단했습니다.\n편집 중인 악보는 유지됩니다.", "Score unpublished.\nYour working copy is still in the editor."));
    }).catch(function (e) {
      setBusy(false); alert(errorText(e) || t("게시를 중단하지 못했습니다.", "Could not unpublish the score."));
    });
  }

  // ---------- 주소로 받은 악보 열기 ----------
  // 신고 창구 — policy.html에 적힌 곳과 **같은 주소**여야 한다(제103조가 요구하는 '지정·공지된
  // 수령인'이 두 군데서 다르면 안 된다). 편지에 악보 주소를 미리 채워 넣는다 — 신고하는 사람이
  // 무엇을 적어야 하는지 몰라 그냥 닫는 일을 줄인다.
  const REPORT_TO = "report@umulsai.com";
  function reportMailto(id, title) {
    const subj = t("[우물사이] 악보 신고 (", "[Umulsai] Score report (") + id + ")";
    const body = (lang?.en ? [
      "Reported score", "  Link: " + scoreUrl(id), "  Title: " + (title || ""), "",
      "Work concerned (title and creator)", "  ", "",
      "Your details", "  Name and contact information: ", "  Rights holder or representative: ", "",
      "Additional information", "  ", "",
      "— Once we confirm the claim, we will take the score down and let you know the outcome.",
    ] : [
      "문제가 되는 악보", "  주소: " + scoreUrl(id), "  제목: " + (title || ""), "",
      "어떤 저작물의 권리인지 (곡명·저작자)", "  ", "",
      "신고하시는 분", "  성함/연락처: ", "  권리자 본인 / 대리인: ", "",
      "그 밖에 알려 주실 내용", "  ", "",
      "— 확인 즉시 해당 악보를 내리고 결과를 알려 드리겠습니다.",
    ]).join("\n");
    return "mailto:" + REPORT_TO + "?subject=" + encodeURIComponent(subj) +
           "&body=" + encodeURIComponent(body);
  }

  let refreshBanner;
  function showBanner(meta, mine) {
    refreshBanner = () => showBanner(meta, mine);
    const who = meta.author ? (" · " + meta.author) : "";
    const license = meta.license === "none" ? t("저작권 유보", "All rights reserved") : LICENSE_KO[meta.license];
    const lic = license ? (" · " + license) : "";
    // 운영자가 표기를 고친 판이면 **그것부터** 말한다. 약관 제5조 제6항이 게시자에게 교정
    // 기록의 열람과 원상회복을 요구할 권리를 주는데, 고쳐진 줄을 모르면 쓸 수 없는 권리다.
    // 제 악보를 여는 순간 보이는 것이 가장 빠른 알림이라 여기 둔다(서버는 마지막 판이
    // 운영자 것일 때만 admin_edit을 보낸다 — 그 뒤 게시자가 갱신했으면 안 알린다).
    const ae = meta.admin_edit;
    if (ae) {
      // 메모가 스스로 무엇을 고쳤는지 말하므로 여기서 되풀이하지 않는다('표기를 교정한 판'
      // + '표기 자동 교정 —'이 겹쳐 읽혔다). 메모 끝의 도구 이름은 게시자에게 쓸모가 없어 뗀다.
      $("cbText").textContent =
        t("운영자 수정본 (v", "Edited by staff (v") + ae.ver + ")" +
        (ae.note ? " · " + String(ae.note).replace(/\s*\(tools\/[^)]*\)\s*$/, "") : "") +
        (mine ? t(" · 이전 버전 복원 요청은 [문의]에서 접수합니다.", " · Select Contact to request a previous version.") : "");
      // 내 악보라도 이때는 연락할 길이 있어야 한다(원상회복 요구) — [신고]를 살려 둔다
      const rep0 = $("cbReport");
      rep0.style.display = "";
      rep0.href = reportMailto(meta.id, meta.title);
      rep0.textContent = mine ? t("문의", "Contact") : t("신고", "Report");
      $("cloudBanner").style.display = "";
      return;
    }
    $("cbReport").textContent = t("신고", "Report");
    // 출처 — 다른 게시물을 고쳐 만든 악보면 그 사실을 여기서도 말하고 원본으로 가는 길을 준다.
    // 공유마당 카드에는 '다른 악보에서' 태그가 붙는데 정작 악보를 열었을 때는 안 보였다.
    const forkOf = meta && meta.fork_of;
    const org = $("cbOrigin");
    if (org) {
      org.style.display = forkOf ? "" : "none";
      if (forkOf) org.href = scoreUrl(forkOf);
    }
    const forkNote = forkOf ? t(" · 원본 악보 있음", " · Based on another score") : "";
    $("cbText").textContent = mine
      ? (t("내가 게시한 악보", "Your published score") + who + forkNote + t(" · [게시]에서 갱신하면 기존 공유 주소가 유지됩니다.", " · Update it under Publish to keep the same link."))
      : (t("공유 악보", "Shared score") + who + lic + forkNote + t(" · 수정 사항은 원본에 반영되지 않습니다.", " · Your changes will not affect the original."));
    // 내가 올린 악보를 나에게 신고하라고 할 일은 없다
    const rep = $("cbReport");
    rep.style.display = mine ? "none" : "";
    if (!mine) rep.href = reportMailto(meta.id, meta.title);
    $("cloudBanner").style.display = "";
  }

  // ---------- 관리자로 열기 (#va=) ----------
  // 여느 열기(#v=)와 무엇이 다른가:
  //   · admin_get_score를 타므로 **내려간 악보도 열리고** 조회수가 안 오른다.
  //   · 게시자 토큰이 없어도 같은 자리에 되쓸 수 있다(admin_save_score).
  // 관리 세션은 sessionStorage에 있어 **이 탭에만** 있다 — 주소를 복사해 남에게 줘 봐야
  // 그쪽에서는 열리지 않는다(열쇠가 주소에 실리지 않는다).
  let adminEditing = null;     // 지금 관리자로 열어 둔 게시물 id

  function adminOn() {
    return !!(window.jgbAdmin && window.jgbAdmin.on && window.jgbAdmin.has());
  }

  function consumeAdminHash() {
    const m = location.hash.match(AHASH_RE);
    if (!m) return false;
    const id = m[1];
    stripHash();                       // #v=·?first=1과 같은 규칙
    if (!adminOn()) {
      // 알림창이 아니라 배너로 말한다. 이 자리는 **페이지가 뜨자마자**인데, 알림창은
      // 눌러 없애기 전까지 렌더러를 통째로 막아 악보가 그려지는 것조차 못 본다.
      // 게다가 이 길로 들어오는 사람은 대개 주소만 얻어 걸린 경우라, 하던 일을 멈춰
      // 세울 만한 소식이 아니다.
      refreshBanner = () => {
        $("cbText").textContent = t("관리자로 열 수 없습니다 — 관리 화면에서 로그인한 뒤 [열기]를 선택하십시오.",
          "To open this score as an administrator, sign in on the admin page and choose Open.");
      };
      refreshBanner();
      $("cbReport").style.display = "none";
      $("cloudBanner").style.display = "";
      return true;
    }
    window.jgbAdmin.rpc("admin_get_score", { p_id: id }).then(async function (r) {
      if (bounce(r.doc, "#va=" + id)) return;    // 관리 세션은 같은 탭이라 따라간다(sessionStorage)
      if (!(await window.jgbDoc.adopt(r.doc, window.jgbDoc.hasSavedWork(),
            t("게시된 악보를 관리자로 엽니다.", "Open this published score as an administrator."), t("관리자 열기 전 자동 저장", "Autosave before opening as administrator")))) return;
      window.jgbDoc.setPubId(id);
      adminEditing = id;
      showAdminBanner(r);
      track("admin_open");
    }).catch(function (e) {
      alert(t("악보를 열지 못했습니다.\n", "Could not open the score.\n") + (errorText(e) || ""));
    });
    return true;
  }

  function showAdminBanner(meta) {
    refreshBanner = () => showAdminBanner(meta);
    const who = meta.author ? (" · " + meta.author) : "";
    const down = meta.hidden_at ? t(" · 내려간 악보", " · Taken down") : "";
    $("cbText").textContent =
      t("관리자로 열었습니다 (v", "Opened as administrator (v") + (meta.ver || 1) + ")" + who + down +
      t(" — 고친 뒤 오른쪽 [게시]의 [관리자 갱신]으로 같은 주소에 되씁니다", " · Choose Publish and then Admin update to save your changes at this link.");
    $("cbReport").style.display = "none";     // 내가 처리하는 자리라 나에게 신고할 일이 없다
    $("cloudBanner").style.display = "";
  }

  // 관리자 갱신 — 약관 제5조 제4항의 범위 안에서 표기를 고친 것을 같은 자리에 되쓴다.
  // 메모를 안 적으면 서버가 막지만(admin_save_score), 서버까지 다녀와서 막히면 그 사이
  // 무엇이 잘못됐는지 알기 어려우므로 여기서 먼저 붙든다.
  function doAdminSave() {
    const note = $("pubAdminNote").value.trim();
    if (!note) {
      alert(t("수정한 내용과 사유를 입력하십시오.\n이 기록은 게시한 사람이 열람을 요구할 수 있습니다(약관 제5조 제6항).", "Describe your changes and why you made them.\nThe publisher may request this record under Article 5(6) of the Terms of Use."));
      $("pubAdminNote").focus();
      return;
    }
    setBusy(true);
    window.jgbAdmin.rpc("admin_save_score", {
      p_id: adminEditing, p_doc: window.jgbDoc.state(), p_note: note,
      p_lint: badCount(),      // 고치고 되쓰는 자리이므로 여기서도 다시 재 둔다
    }).then(function (r) {
      setBusy(false);
      closePubModal();
      track("admin_save");
      alert(r && r.changed === false
        ? t("달라진 것이 없어 그대로 두었습니다.", "No changes to save.")
        : t("고친 내용을 되썼습니다 (v", "Changes saved (v") + (r && r.ver) + t(").\n지난 판은 그대로 남아 있습니다.", ").\nThe previous version is still available."));
    }).catch(function (e) {
      setBusy(false);
      alert(errorText(e) || t("되쓰지 못했습니다.", "Could not save the changes."));
    });
  }

  function consumeScoreHash() {
    const m = location.hash.match(HASH_RE);
    if (!m) return;
    const id = m[1];
    // 해시는 먼저 뗀다 — 이 주소를 북마크해 두고 새로고침할 때마다 편집하던 악보가
    // 게시본으로 되돌아가면 안 된다(#s=·?first=1과 같은 규칙).
    stripHash();
    rpc("fetch_score", { p_id: id }).then(async function (r) {
      if (bounce(r.doc, "#v=" + id)) return;
      const mine = !!tokenFor(id);
      // 작업 중이던 문서가 있으면 묻고 보관함에 자동 저장한다 — 절차는 링크 열기와 한 몸(app.js)
      if (!(await window.jgbDoc.adopt(r.doc, window.jgbDoc.hasSavedWork(),
            t("게시된 악보를 엽니다.", "Open this published score."), t("게시 악보 열기 전 자동 저장", "Autosave before opening a published score")))) return;
      // 들인 문서 안의 pubId는 게시 당시 값이라 실제와 어긋날 수 있다(예: 다른 게시물을
      // 복사해 만든 문서). 방금 연 주소가 정본이므로 그것으로 맞춰 둔다.
      window.jgbDoc.setPubId(id);
      showBanner(r, mine);
      track("publish_open");
    }).catch(function (e) {
      alert(t("악보를 열지 못했습니다.\n", "Could not open the score.\n") + (errorText(e) || ""));
    });
  }

  // ---------- 배선 ----------
  $("btnPublish").addEventListener("click", openPubModal);
  $("pubAdminGo").addEventListener("click", doAdminSave);
  $("pubCancel").addEventListener("click", closePubModal);
  $("pubGo").addEventListener("click", function () { doPublish(false); });
  $("pubNew").addEventListener("click", function () { doPublish(true); });
  $("pubDelete").addEventListener("click", doDelete);
  $("pubCopy").addEventListener("click", function () {
    copyText($("pubUrl").value, t("주소가 복사되었습니다.", "Link copied."));
  });
  $("cbClose").addEventListener("click", function () { $("cloudBanner").style.display = "none"; });

  // 검증·임베드용 노출 (window.jgbShareLink·window.jgbTrack과 같은 성격)
  window.jgbCloud = {
    publish: openPubModal,
    url: scoreUrl,
    published: loadPubs,
  };

  // #va=(관리자)를 먼저 본다. 둘은 서로 다른 주소라 겹칠 일이 없지만, 순서를 못 박아
  // 두면 나중에 형식이 늘어도 '어느 쪽이 먼저인가'를 다시 정할 일이 없다.
  lang?.onChange(() => {
    if ($("pubModal").style.display !== "none") updatePubLabels();
    if (refreshBanner && $("cloudBanner").style.display !== "none") refreshBanner();
  });
  if (!consumeAdminHash()) consumeScoreHash();
})();
