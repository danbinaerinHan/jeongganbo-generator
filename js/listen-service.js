// 첫 화면, 공유마당, 합주 감상에서 같은 목록을 쓴다. 로컬 서버의 API는 개발 컴퓨터에서만 호출한다.
(function () {
  "use strict";
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const base = local ? "/nia" : "https://umulsai-listen.quaintcoral512.chatgpt.site";
  async function songs({ lanes = false } = {}) {
    const r = await fetch(base + "/songs" + (lanes ? "?lanes=1" : ""), { cache: "no-store", credentials: "omit" });
    if (!r.ok) throw new Error("곡 목록을 불러오지 못했습니다.");
    return r.json();
  }
  async function score(song) {
    const cfg = window.JGB_CLOUD || {};
    const r = await fetch(cfg.url + "/rest/v1/rpc/fetch_score", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.key },
      body: JSON.stringify({ p_id: song.pub })
    });
    if (!r.ok) throw new Error("악보를 불러오지 못했습니다.");
    const result = await r.json();
    if (!result.doc || !Array.isArray(result.doc.parts)) throw new Error("악보를 찾을 수 없습니다.");
    return result.doc;
  }
  window.JGB_LISTEN_API = { local, base, songs, score };
})();
