// 오선보 입력 — 적은 오선보를 그대로 소리 낸다(JGB_SI_PLAY).
// 정간보 쪽 소리는 여기서 내지 않는다 — 끼워 넣은 편집기(editor.html?embed=1)의 재생을 그대로
// 빌린다(js/staff-input-jg.js의 play). 두 소리를 같은 셈으로 내면 '옮긴 결과'를 듣는 뜻이 없어진다.
//
// 빠르기는 빠르기 칸의 마지막 숫자(♩=72 → 72, 4분음표 기준)이고, 없으면 60이다 — 편집기의
// 기본 빠르기(1정간 60)와 같게 둬서 4분음표 = 1정간인 악보면 두 소리의 걸음이 맞는다.
// 붙임줄로 이어진 같은 높이의 음은 한 소리로 잇는다. 성부(악기)가 여럿이면 함께 울린다.
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;
  const STEP_PC = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
  const DEFAULT_QPM = 60;
  const LEAD = 0.12;        // 첫 소리 전 여유(초) — 예약이 늦어 첫 음이 잘리지 않게
  const PEAK = 0.22;        // 음 하나의 최대 크기(여러 성부가 겹쳐도 넘치지 않게 작게)
  const TICK_MS = 50;

  function qpmOf(text) {
    const m = String(text || "").match(/(\d{2,3})(?!.*\d)/);
    const n = m ? Number(m[1]) : 0;
    return n >= 20 && n <= 300 ? n : DEFAULT_QPM;
  }

  function midiOf(ev) { return (ev.octave + 1) * 12 + STEP_PC[ev.step] + (ev.alter || 0); }

  // 악보 → 소리 목록 [{ t, dur, midi, ids }] (초). ids = 그 소리에 든 음표 id(붙임줄로 이은 것까지)
  function notesOf(doc) {
    const spq = 60 / qpmOf(doc.tempo);
    const out = [];
    doc.parts.forEach(function (part, p) {
      let open = null;
      // 덜 채운 셋잇단과 마디 끝의 빈 박도 악보에 그린 시간만큼 쉰다.
      root.JGB_SI_LAYOUT.layoutPart(doc, p).forEach(function (bar, mi) {
        bar.forEach(function (it) {
          if (it.rest) { open = null; return; }
          const ev = part.events[it.src], d = it.ticks / M.DIV * spq;
          if (open && it.tieStop && open.midi === midiOf(ev)) {
            open.dur += d;
            if (open.ids[open.ids.length - 1] !== ev.id) open.ids.push(ev.id);
          } else {
            const t = (M.measureStart(doc, mi) + it.off) / M.DIV * spq;
            open = { t: t, dur: d, midi: midiOf(ev), ids: [ev.id] };
            out.push(open);
          }
          if (!it.tieStart) open = null;
        });
      });
    });
    return out;
  }

  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  function voice(ctx, out, n, at) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = hz(n.midi);
    const end = at + Math.max(0.05, n.dur * 0.95);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(PEAK, at + 0.015);
    g.gain.setTargetAtTime(PEAK * 0.6, at + 0.03, 0.25);
    g.gain.setTargetAtTime(0, end - 0.03, 0.015);
    osc.connect(g); g.connect(out);
    osc.start(at); osc.stop(end + 0.1);
  }

  // onState(playing) · onPos(지금 울리는 음표 id 목록)
  function create(onState, onPos) {
    let ctx = null, timer = 0, notes = [], startAt = 0, total = 0;

    function stop() {
      if (!ctx) return;
      clearTimeout(timer);
      ctx.close();
      ctx = null;
      onPos([]);
      onState(false);
    }

    function tick() {
      if (!ctx) return;
      const now = ctx.currentTime - startAt;
      if (now >= total) { stop(); return; }
      const ids = [];
      notes.forEach(function (n) { if (now >= n.t && now < n.t + n.dur) ids.push.apply(ids, n.ids); });
      onPos(ids);
      timer = setTimeout(tick, TICK_MS);
    }

    function play(doc) {
      stop();
      notes = notesOf(doc);
      if (!notes.length) return false;
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      const master = ctx.createGain();
      const voices = Math.max(1, doc.parts.length);
      master.gain.value = 1 / voices;
      master.connect(ctx.destination);
      startAt = ctx.currentTime + LEAD;
      total = notes.reduce(function (m, n) { return Math.max(m, n.t + n.dur); }, 0) + 0.1;
      notes.forEach(function (n) { voice(ctx, master, n, startAt + n.t); });
      onState(true);
      tick();
      return true;
    }

    return { play: play, stop: stop, playing: function () { return !!ctx; } };
  }

  let previewCtx = null;
  function preview(ev) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    if (!previewCtx || previewCtx.state === "closed") previewCtx = new AC();
    if (previewCtx.state === "suspended") previewCtx.resume().catch(() => {});
    voice(previewCtx, previewCtx.destination, { midi: midiOf(ev), dur: 0.17 }, previewCtx.currentTime);
  }

  root.JGB_SI_PLAY = { preview: preview, create: create, notesOf: notesOf, qpmOf: qpmOf, midiOf: midiOf };
})(typeof window !== "undefined" ? window : globalThis);
