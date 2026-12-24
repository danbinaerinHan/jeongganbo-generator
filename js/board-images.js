/* 게시글·댓글의 이미지 한 장. 선택할 때는 기기에서만 처리하고 등록할 때 본문과 함께 보낸다. */
(function () {
  "use strict";
  const lang = window.JGB_LANG;
  const t = lang ? lang.text : ko => ko;
  const limit = 512 * 1024;
  const maxSide = 2048;
  const zoom = document.getElementById("bdZoom");
  const full = zoom.querySelector("img");
  const close = zoom.querySelector("button");
  const label = () => t("첨부 이미지", "Attached image");
  const strings = {
    type: () => t("JPG, PNG, WebP 이미지 한 장을 선택해 주세요.", "Choose one JPG, PNG or WebP image."),
    size: () => t("10MB 이하의 이미지를 선택해 주세요.", "Choose an image of 10 MB or less."),
    bad: () => t("이미지를 읽지 못했습니다. 다른 파일을 선택해 주세요.", "Could not open this image. Choose another file."),
    pixels: () => t("이미지가 너무 큽니다. 필요한 부분만 잘라 올려 주세요.", "This image is too large. Crop it before attaching it."),
    load: () => t("이미지를 불러오지 못했습니다.", "Could not load the image."),
    busy: () => t("이미지 준비 중…", "Preparing image…")
  };
  function zoomLabels() {
    zoom.setAttribute("aria-label", label());
    close.textContent = t("닫기", "Close");
    full.alt = label();
  }
  zoomLabels();
  if (lang) lang.onChange(zoomLabels);
  close.onclick = () => zoom.close();
  zoom.onclick = e => { if (e.target === zoom) zoom.close(); };
  zoom.onclose = () => { full.removeAttribute("src"); full.classList.remove("actual"); };
  full.onclick = () => full.classList.toggle("actual");
  window.addEventListener("hashchange", () => { if (zoom.open) zoom.close(); });

  function picture(src) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bd-picture";
    const img = new Image();
    img.alt = t("첨부 이미지 크게 보기", "Enlarge attached image");
    img.src = src;
    btn.append(img);
    btn.onclick = () => { full.src = src; zoom.showModal(); zoom.scrollTo(0, 0); };
    return btn;
  }

  // URL이나 HTML을 첨부로 해석하지 않는다. 숨김 여부는 그림을 받을 때도 서버에서 확인한다.
  async function read(rpc, post, reply) {
    const data = await rpc("board_image", { p_post: post, p_reply: reply });
    const src = data && data.image;
    if (typeof src !== "string" || src.length > 699075 ||
        !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/u.test(src)) throw Error("image");
    const img = new Image();
    img.src = src;
    await img.decode();
    return src;
  }
  function display(host, rpc, post, reply = null) {
    const box = document.createElement("div");
    box.className = "bd-picture-wrap";
    host.append(box);
    async function load() {
      box.textContent = t("이미지 불러오는 중…", "Loading image…");
      try { box.replaceChildren(picture(await read(rpc, post, reply))); }
      catch (_) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bd-link";
        btn.textContent = t("다시 시도", "Retry");
        btn.onclick = load;
        box.replaceChildren(strings.load() + " ", btn);
      }
    }
    if (!("IntersectionObserver" in window)) { load(); return; }
    const observer = new IntersectionObserver(entries => {
      if (!box.isConnected) { observer.disconnect(); return; }
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); load(); }
    }, { rootMargin: "300px" });
    observer.observe(box);
  }

  // 화면에 보이는 픽셀만 다시 저장한다. 촬영 위치·원래 파일명은 전송하지 않는다.
  async function prepare(file) {
    if (!file || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw "type";
    if (file.size > 10 * 1024 * 1024) throw "size";
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const ascii = String.fromCharCode(...head);
    if (!(ascii.startsWith("\x89PNG\r\n\x1a\n") || ascii.startsWith("\xff\xd8\xff") ||
          (ascii.startsWith("RIFF") && ascii.slice(8) === "WEBP"))) throw "type";
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try {
      await img.decode();
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h || w * h > 50000000) throw "pixels";
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { alpha: false });
      let scale = Math.min(1, maxSide / Math.max(w, h));
      for (let n = 0; n < 5; n++, scale *= 0.78) {
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // 선명한 악보 캡처는 가능한 한 PNG 그대로, 큰 사진은 JPEG로 줄인다.
        const formats = !n && file.type === "image/png" ? ["image/png", "image/jpeg"] : ["image/jpeg"];
        for (const type of formats) {
          const blob = await new Promise(resolve => canvas.toBlob(resolve, type, n ? 0.84 : 0.91));
          if (!blob || !blob.size || blob.size > limit) continue;
          return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject("bad");
            reader.readAsDataURL(blob);
          });
        }
      }
      throw "pixels";
    } finally { URL.revokeObjectURL(img.src); }
  }

  function editor(form, rpc) {
    const box = document.getElementById("bdAttachTemplate").content.firstElementChild.cloneNode(true);
    const input = box.querySelector("input"), choose = box.querySelector(".bd-attach-choose");
    const caption = choose.querySelector("span"), hint = box.querySelector("small");
    const notice = box.querySelector(".bd-attach-notice");
    const preview = box.querySelector(".bd-attach-preview"), remove = box.querySelector(".bd-attach-remove");
    const error = box.querySelector(".bd-attach-error");
    const body = form.querySelector("textarea");
    (body.closest("label") || body).after(box);
    let version = 0, original = false, src = null, changed = false;
    let busy = false, sending = false, problem = "";
    function refresh() {
      const attached = !!src || (original && !changed);
      caption.textContent = attached ? t("이미지 변경", "Replace image") : t("이미지 첨부", "Attach image");
      hint.textContent = busy ? strings.busy() : t("JPG · PNG · WebP 한 장, 최대 10MB", "One JPG, PNG or WebP, up to 10 MB");
      remove.textContent = t("삭제", "Remove");
      remove.hidden = !attached;
      remove.disabled = input.disabled = choose.disabled = sending || busy;
      error.hidden = !problem;
      error.textContent = problem ? strings[problem]() : "";
      notice.hidden = !attached;
      notice.textContent = t("이미지도 전체 공개됩니다. 개인정보가 보이지 않는지 확인해 주세요.",
        "This image will be public. Check it for personal details before posting.");
      preview.hidden = !src;
      if (src) preview.replaceChildren(picture(src));
      else preview.replaceChildren();
      form.querySelector("button[type=submit]").disabled = busy || sending;
    }
    if (lang) lang.onChange(refresh);
    choose.onclick = () => input.click();
    remove.onclick = () => {
      version++; src = null; changed = original; problem = ""; refresh(); choose.focus();
    };
    async function load(task, initial) {
      const id = ++version;
      busy = true; problem = ""; refresh();
      try {
        const image = await task();
        if (id !== version) return;
        src = image; changed = !initial;
      } catch (e) {
        if (id !== version) return;
        problem = initial ? "load" : (typeof e === "string" && Object.hasOwn(strings, e) ? e : "bad");
      } finally {
        if (id === version) { busy = false; refresh(); }
      }
    }
    function attach(files) {
      if (sending || busy || !files.length) return;
      if (files.length > 1) { problem = "type"; refresh(); return; }
      const file = files[0];
      load(() => prepare(file), false);
    }
    input.onchange = () => { attach(input.files); input.value = ""; };
    body.addEventListener("paste", e => {
      if (!e.clipboardData?.files.length) return;
      e.preventDefault(); attach(e.clipboardData.files);
    });
    form.addEventListener("dragover", e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
    form.addEventListener("drop", e => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); attach(e.dataTransfer.files);
    });
    refresh();
    return {
      reset(post) {
        version++; original = !!post?.has_image; src = null; changed = busy = sending = false;
        problem = ""; input.value = ""; refresh();
        if (original) load(() => read(rpc, post.id, null), true);
      },
      get blocked() { return busy || sending; },
      send(fn, args, call = rpc) {
        const id = version;
        sending = true; refresh();
        if (changed) { fn += "_image"; args.p_image = src; }
        return call(fn, args).finally(() => {
          if (id === version) { sending = false; refresh(); }
        });
      }
    };
  }
  window.JGB_BOARD_IMAGES = { editor, display };
})();
