// 공개 감상 재생기. 한 시계에 필요한 악기만 올리며 현재 구간과 다음 구간만 메모리에 둔다.
// 인코딩과 구간 단위는 tools/listen-pack.mjs와 짝이다. 전체 파일을 가리키는 URL은 없다.
(function () {
  "use strict";
  const chunk = 8.4, lead = (3456 + 1105) / 48000;
  function createPlayer(song, tick, onError) {
    let ctx, nodes, meter, volumes, stems = false, running = false, pending = false;
    let at = 0, origin = 0, limit = 0, epoch = 0, timer, abort, ticket, issued;
    const live = new Set(), cache = new Map();
    const duration = song.duration;
    function setup() {
      if (ctx) return;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      meter = new Float32Array(1024);
      nodes = song.tracks.map((_, i) => {
        const analyser = ctx.createAnalyser(), gain = ctx.createGain();
        analyser.fftSize = 1024;
        gain.gain.value = volumes[i];
        analyser.connect(gain).connect(ctx.destination);
        return { analyser, gain };
      });
    }
    function time() {
      return !running || pending ? at : Math.min(limit, Math.max(at, ctx.currentTime - origin));
    }
    function stop() {
      at = time();
      epoch++;
      running = pending = false;
      clearInterval(timer);
      if (abort) abort.abort();
      for (const source of live) source.stop();
      live.clear();
    }
    async function send(path, data, signal) {
      const r = await fetch(window.JGB_LISTEN_API.base + path, {
        method: "POST", credentials: "omit", cache: "no-store", signal,
        headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ num: song.num, ...data })
      });
      if (!r.ok) throw new Error(r.status === 429 ? "요청이 많습니다. 잠시 후 다시 재생하세요." : "음원을 불러오지 못했습니다. 다시 재생하세요.");
      return r;
    }
    async function load(n, id) {
      const signal = abort.signal;
      const indices = stems ? nodes.map((_, i) => i).slice(1) : [0];
      const missing = indices.filter(i => !cache.has(n + ":" + i));
      if (missing.length) {
        if (!ticket || n < ticket.at || performance.now() - issued > 70000 ||
            n > ticket.at + 1 + Math.floor((performance.now()-issued)/8400)) {
          const fresh = await (await send("/begin", { n }, signal)).json();
          if (id !== epoch) return;
          ticket = fresh;
          issued = performance.now();
        }
        await Promise.all(missing.map(async i => {
          const r = await send("/part", { n, i, ticket }, signal);
          const buffer = await ctx.decodeAudioData(await r.arrayBuffer());
          if (epoch === id) cache.set(n + ":" + i, buffer);
        }));
      }
      if (id !== epoch) return;
      const from = Math.max(at, n * chunk);
      const end = Math.min(duration, (n + 1) * chunk);
      if (pending || ctx.currentTime >= origin + from) {
        origin = ctx.currentTime + 0.035 - from;
        pending = false;
      }
      for (const i of indices) {
        const source = ctx.createBufferSource();
        source.buffer = cache.get(n + ":" + i);
        // 테이크 경계에 남은 잔향을 짧게 감쇠한다. 음량 조절과 독립된 오디오 시계를 쓴다.
        if (song.firstOnly && end > duration - 0.25) {
          const fade = ctx.createGain();
          const begin = Math.max(from, duration - 0.25);
          fade.gain.setValueAtTime(Math.min(1, (duration - begin) / 0.25), origin + begin);
          fade.gain.linearRampToValueAtTime(Math.max(0, (duration - end) / 0.25), origin + end);
          source.connect(fade).connect(nodes[i].analyser);
        } else source.connect(nodes[i].analyser);
        source.onended = () => live.delete(source);
        live.add(source);
        source.start(origin + from, lead + from - n * chunk, end - from);
      }
      limit = end;
    }
    function fail(id, err) {
      if (id !== epoch) return;
      stop();
      tick(at, false);
      onError(err.message);
    }
    function play() {
      if (running) return Promise.resolve();
      if (at >= duration) at = 0;
      const id = ++epoch;
      running = pending = true;
      abort = new AbortController();
      let n = Math.floor(at / chunk), loading = false;
      function update() {
        if (id !== epoch) return;
        const t = time();
        if (t >= duration) { stop(); tick(duration, false); return; }
        for (const key of cache.keys()) if ((Number(key.split(":")[0])+1)*chunk <= t) cache.delete(key);
        if (!loading && n * chunk < duration && (pending || limit - t < 4)) {
          loading = true;
          load(n++, id).then(() => { loading = false; }, e => fail(id, e));
        }
        tick(t, true);
      }
      tick(at, true, true);
      try {
        setup();
        return ctx.resume().then(() => {
          if (id !== epoch) return;
          timer = setInterval(update, 120);
          update();
        }).catch(e => fail(id, e));
      } catch (e) { fail(id, e); return Promise.resolve(); }
    }
    function pause() { stop(); tick(at, false); }
    function seek(t) {
      const resume = running;
      stop();
      at = Math.max(0, Math.min(duration - 0.01, t));
      const n = Math.floor(at/chunk);
      for (const key of cache.keys()) if (!key.startsWith(n + ":")) cache.delete(key);
      if (resume) play();
      else tick(at, false, true);
    }
    function setVolumes(v, mode) {
      const change = (mode === "stems") !== stems;
      stems = mode === "stems";
      volumes = v.slice();
      if (nodes) nodes.forEach(({ gain }, i) => gain.gain.setTargetAtTime(volumes[i], ctx.currentTime, 0.015));
      if (change && running) { stop(); play(); }
    }
    function levels() {
      if (!nodes) return song.tracks.map(() => 0);
      return nodes.map(({ analyser }) => {
        analyser.getFloatTimeDomainData(meter);
        let sum = 0;
        for (const a of meter) sum += a * a;
        return Math.max(0, Math.min(1, (10 * Math.log10(sum / meter.length + 1e-12) + 50) / 45));
      });
    }
    function destroy() { stop(); cache.clear(); ticket = null; if (ctx) ctx.close(); }
    return { play, pause, seek, setVolumes, levels, destroy, ready: Promise.resolve(duration),
      get time() { return time(); }, get playing() { return running; },
      get waiting() { return pending || (running && time() >= limit); } };
  }
  window.JGB_LISTEN_STREAM = { createPlayer };
})();
