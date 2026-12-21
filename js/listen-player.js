// 감상 도구의 여러 트랙 재생기 — 악기별 m4a를 <audio> 여럿으로 틀고 한 시계에 묶는다.
//
// 왜 <audio>인가: 트랙을 전부 풀어(decodeAudioData) 메모리에 올리면 여민락 같은 긴 곡은
// 트랙 열 개 × 십수 분이라 기가바이트를 넘는다. <audio>는 흘려 읽으므로 그 짐이 없다.
// 대신 요소마다 시계가 따로 놀 수 있어, 기준 트랙(첫째)에 나머지를 주기적으로 맞춘다
// (DRIFT_MAX 넘게 벌어질 때만 자리를 옮긴다 — 자주 옮기면 그때마다 소리가 튄다).
//
// 음량 막대: 첫 재생 때(사용자 손짓 안에서) Web Audio 그래프를 붙인다 — 요소마다
// MediaElementSource → Analyser → Gain → 스피커. 분석기가 **음량 조절 앞**에 있어서, 끈 악기도
// 지금 소리를 내고 있는지는 보인다(누가 연주 중인가를 보이는 것이 목적이라). 그래프가 붙은 뒤엔
// 음량을 요소의 volume이 아니라 Gain으로 정한다. Web Audio가 없으면 예전처럼 volume으로 간다.
(function (root) {
  "use strict";
  const DRIFT_MAX = 0.04;   // 초
  const SYNC_MS = 300;

  function createPlayer(urls, onTick, cut = null) {
    const els = urls.map(function (u) {
      const a = new Audio();
      a.preload = "auto"; a.src = u;
      return a;
    });
    const ref = els[0];
    let timer = null, finished = false, output;
    const time = () => finished ? cut : Math.min(ref.currentTime, cut || Infinity);
    let ctx = null, gains = [], analysers = [], vols = els.map(function () { return 1; }), buf = null;
    function ensureGraph() {
      if (ctx || !(root.AudioContext || root.webkitAudioContext)) return;
      try {
        ctx = new (root.AudioContext || root.webkitAudioContext)();
        output = ctx.createGain();
        output.connect(ctx.destination);
        els.forEach(function (a, i) {
          const src = ctx.createMediaElementSource(a), an = ctx.createAnalyser(), g = ctx.createGain();
          an.fftSize = 1024; an.smoothingTimeConstant = 0;
          src.connect(an); an.connect(g); g.connect(output);
          g.gain.value = vols[i]; a.volume = 1;
          analysers.push(an); gains.push(g);
        });
        buf = new Float32Array(1024);
      } catch (e) { ctx = null; gains = []; analysers = []; }
    }
    // 트랙마다 지금 음량(0~1) — RMS를 dB로 바꿔 −50~−5dB를 0~1에 편다
    function levels() {
      if (!ctx) return els.map(function () { return 0; });
      return analysers.map(function (an) {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let k = 0; k < buf.length; k++) sum += buf[k] * buf[k];
        const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-9);
        return Math.max(0, Math.min(1, (db + 50) / 45));
      });
    }

    // 로컬 파일에는 이어지는 테이크가 들어 있다. 탭이 비활성화돼도 다음 연주가 들리지 않도록
    // 재생을 시작하거나 위치를 옮길 때 공통 출력에 감쇠를 예약한다.
    function fadeAtCut(t) {
      if (!cut || !ctx) return;
      const now = ctx.currentTime, left = Math.max(0, cut - t);
      output.gain.cancelScheduledValues(now);
      output.gain.setValueAtTime(Math.min(1, left / 0.25), now);
      output.gain.setValueAtTime(Math.min(1, left / 0.25), now + Math.max(0, left - 0.25));
      output.gain.linearRampToValueAtTime(0, now + left);
    }
    function sync() {
      const t = time();
      if (cut && t >= cut) {
        clearInterval(timer); timer = null;
        finished = true;
        els.forEach(a => a.pause());
        onTick(cut, false);
        return;
      }
      els.forEach(function (a, i) {
        if (i && !ref.paused && Math.abs(a.currentTime - t) > DRIFT_MAX) a.currentTime = t;
      });
      onTick(t, !ref.paused);
    }
    function play() {
      ensureGraph();
      if (ctx && ctx.state === "suspended") ctx.resume();
      const t = ref.ended || finished || (cut && time() >= cut) ? 0 : time();
      finished = false;
      fadeAtCut(t);
      els.forEach(function (a) { a.currentTime = t; });
      return Promise.all(els.map(function (a) { return a.play(); })).then(function () {
        if (ref.paused) return;
        sync();
        if (!timer && !ref.paused) timer = setInterval(sync, cut ? 40 : SYNC_MS);
      });
    }
    function pause() {
      if (timer) clearInterval(timer);
      timer = null;
      els.forEach(function (a) { a.pause(); });
      sync();
    }
    function seek(t) {
      finished = false;
      const d = cut || ref.duration || 0;
      const to = Math.max(0, Math.min(t, d ? d - 0.05 : t));
      els.forEach(function (a) { a.currentTime = to; });
      if (!ref.paused) fadeAtCut(to);
      onTick(to, !ref.paused, true);
    }
    function setVolumes(v) {
      vols = v.slice();
      if (ctx) gains.forEach(function (g, i) { g.gain.setTargetAtTime(vols[i], ctx.currentTime, 0.015); });
      else els.forEach(function (a, i) { a.volume = vols[i]; });
    }
    function destroy() {
      if (timer) clearInterval(timer);
      timer = null;
      els.forEach(function (a) { a.pause(); a.removeAttribute("src"); a.load(); });
      if (ctx) ctx.close();
    }
    if (cut) ref.addEventListener("playing", () => fadeAtCut(time()));
    ref.addEventListener("ended", function () { pause(); });
    ref.addEventListener("timeupdate", function () { if (ref.paused) onTick(time(), false); });
    const ready = new Promise(function (ok, no) {
      ref.addEventListener("loadedmetadata", function () { ok(cut || ref.duration); }, { once: true });
      ref.addEventListener("error", function () { no(new Error("음원을 불러오지 못했습니다.")); }, { once: true });
    });

    return {
      ready: ready, play: play, pause: pause, seek: seek, setVolumes: setVolumes, destroy: destroy, levels: levels,
      get time() { return time(); },
      get playing() { return !ref.paused; },
      get waiting() { return ref.seeking || ref.readyState < 3; },
      // 트랙 사이 가장 큰 어긋남(초) — 검증용
      get drift() { return Math.max.apply(null, els.map(function (a) { return Math.abs(a.currentTime - ref.currentTime); })); },
    };
  }

  root.JGB_LISTEN_PLAYER = { createPlayer: createPlayer };
})(this);
