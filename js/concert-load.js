// 악보가 준비된 뒤에만 연주 제어기와 YouTube IFrame API를 연다.
(async function () {
  "use strict";
  const service = window.JGB_LISTEN_API;
  const lang = window.JGB_LANG, tr = lang.text;
  const description = document.querySelector('meta[name="description"]');
  const originalDescription = description.content;
  const status = document.getElementById("concertStatus");
  const programs = window.JGB_CONCERTS;
  const params = new URL(location.href).searchParams;
  const requested = params.get("v");
  // 천년만세가 기본이던 시절에는 곡·각 번호나 연습 모드만 있는 링크도 썼다.
  const legacy = !requested && (["piece","gak","instrument"].some(key=>params.has(key)) || location.hash === "#practice");
  const program = legacy ? programs[0] : programs.find(p => p.id === requested);
  function label() {
    description.content = tr(originalDescription,"Watch National Gugak Center performances with synchronized Jeongganbo scores. Follow an individual part, loop a section or change playback speed.");
    if (!program) {
      document.title = tr("공연 영상 · 합주 감상 · 우물사이","Concert Videos · Listen & Follow · Umulsai");
      return;
    }
    const title = program.label || program.title;
    document.title = tr(title,lang.name(title)) + " · " + window.JGB_CONCERT_LIST.date(program) + tr(" · 우물사이"," · Umulsai");
    status.textContent = document.getElementById("concertFallback").hidden
      ? tr(program.title + " 정간보 불러오는 중…","Loading the score for " + lang.name(program.title) + "…")
      : tr("공연 정간보를 불러오지 못했습니다.","The score could not be loaded.");
  }
  lang.onChange(label);
  if (!program) {
    window.JGB_CONCERT_LIST.home();
    return;
  }
  const cancel = new AbortController();
  const timeout = setTimeout(() => cancel.abort(), 18000);
  function failed() {
    document.getElementById("concertDirect").href = "https://www.youtube.com/watch?v=" + (program.video || program.id);
    document.getElementById("concertRetry").onclick = () => location.reload();
    document.getElementById("concertFallback").hidden = false;
    label();
  }
  try {
    const response = await fetch(service.base + "/concert/v1/" + program.id, {
      credentials:"omit", signal:cancel.signal
    });
    if (!response.ok) throw new Error("공연 자료 " + response.status);
    const data = await response.json();
    if (data.key !== program.id || data.timing.video !== (program.video || program.id) ||
        !data.docs.length || data.docs.length !== data.timing.pieces.length) throw new Error("공연 자료 불일치");
    window.JGB_CONCERT = data;
    if (service.local) {
      await import("../시안/양금-정렬.js");
      document.getElementById("timingControls").hidden = false;
    }
    const player = document.createElement("script");
    player.src = "js/concert.js?v=en1";
    player.onerror = failed;
    player.onload = () => { if (document.body.classList.contains("initializing")) failed(); };
    document.head.append(player);
  } catch (err) {
    console.warn(err);
    failed();
  } finally {
    clearTimeout(timeout);
  }
})();
