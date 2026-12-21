// 악보가 준비된 뒤에만 연주 제어기와 YouTube IFrame API를 연다.
(async function () {
  "use strict";
  const service = window.JGB_LISTEN_API;
  const programs = window.JGB_CONCERTS;
  const requested = new URL(location.href).searchParams.get("v");
  const program = programs.find(p => p.id === requested) || programs[0];
  const status = document.getElementById("concertStatus");
  const cancel = new AbortController();
  const timeout = setTimeout(() => cancel.abort(), 18000);
  status.textContent = program.title + " 정간보를 불러오고 있습니다.";
  function failed() {
    status.textContent = "공연 정간보를 불러오지 못했습니다.";
    document.getElementById("concertDirect").href = "https://www.youtube.com/watch?v=" + (program.video || program.id);
    document.getElementById("concertRetry").onclick = () => location.reload();
    document.getElementById("concertFallback").hidden = false;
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
    if (service.local) await import("../시안/양금-정렬.js");
    const player = document.createElement("script");
    player.src = "js/concert.js?v=1";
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
