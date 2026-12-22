// 실연 녹음을 읽지 못한 악기는 음역별 공명·감쇠·배음 비율로 합성한다.
// 낮은 음과 높은 음 여러 개의 측정값을 참고했다. 파형과 위상, 잡음은 여기서 만든다.
(function (root) {
  "use strict";

  // 타격·발현음은 [기본음과의 주파수 비, 세기, 감쇠 시정수(초)]로 공명을 합친다.
  // 가까운 두 공명이 만드는 맥놀이와 고역이 먼저 사라지는 속도를 따로 조절한다.
  // 네 번째 값이 있으면 높은 음역에서의 세기다. 두 음역 사이에서는 서서히 섞는다.
  const struck = {
    편종: { tail: 1.44, click: .16, range: [61, 73], modes: [
      [1, .77, .96, .86], [1.0038, .19, .81], [2.75, .05, .44, .35], [4.19, .06, .38, .28],
      [4.96, .12, .34, .65], [6.54, .33, .28, .08], [6.99, .53, .24, .07], [7.83, .71, .16, .03],
      [10.91, .23, .072, .02]
    ] },
    편경: { tail: .65, click: .31, range: [64, 74], modes: [
      [1, .36, .48, .67], [1.47, .04, .32, .91], [2.35, 1, .28, .87], [3.11, .35, .17, .2],
      [4.16, .39, .115, .16], [5.11, .38, .072, .06], [6.55, .18, .042, .02]
    ] },
    방향: { tail: 1.03, click: .25, range: [62, 73], modes: [
      [1, 1, .73], [1.004, .14, .54], [2.87, .48, .43, .16],
      [5.51, .36, .19, .045], [8.91, .1, .105, .03]
    ] },
    양금: { tail: .79, click: .19, range: [58, 72], modes: [
      [1, .63, .64, 1], [1.0045, .25, .66, .4], [2.002, 1, .39, .26], [1.996, .44, .41, .1],
      [3.01, .6, .31, .14], [4.024, .36, .22, .08], [6.071, .17, .12, .26], [9.2, .23, .067, .19]
    ] },
    가야금: { tail: .46, click: .11, range: [48, 62], modes: [
      [1, .09, .46, .55], [2.001, .22, .39, 1], [3.005, 1, .31, .55], [4.012, .49, .22, .29],
      [5.022, .48, .15, .19], [6.04, .23, .115, .11], [8.09, .26, .084, .09], [10.16, .14, .048, .05]
    ] },
    거문고: { tail: .31, click: .38, range: [48, 62], modes: [
      [1, 1, .39], [2.003, .54, .27, 1], [3.01, .81, .21, .89], [4.03, .51, .14, .45],
      [5.05, .55, .09, .22], [6.07, .48, .08, .16], [7.14, .21, .054, .09], [9.31, .13, .035], [12.65, .12, .018]
    ] }
  };
  const sustained = {
    대금: { attack: .084, noise: .094, vibrato: 7, range: [67, 81],
      low: [1,.039,.16,.031,.014,.01,.006,.005,.005],
      high: [1,.096,.112,.029,.02,.018,.012,.012,.014] },
    피리: { attack: .039, noise: .044, vibrato: 10, range: [63, 73],
      low: [1,.51,.42,.31,.27,.33,.17,.21,.31,.19,.4,.16,.17,.14],
      high: [.95,1,.42,.49,.65,.39,.56,.21,.34,.34,.24,.12,.13,.06] },
    해금: { attack: .058, noise: .105, vibrato: 15, range: [62, 73],
      low: [.11,.35,.32,.46,.61,.59,.73,.94,.24,.38,.23,.25,.12,.12],
      high: [.22,.17,1,.24,.26,.29,.21,.12,.08,.05,.05,.04,.03,.03] },
    아쟁: { attack: .097, noise: .155, vibrato: 11, range: [49, 61],
      low: [1,.98,.73,.41,.47,.3,.42,.25,.61,.72,.62,.19,.2,.21],
      high: [.92,1,.51,.31,.3,.21,.26,.23,.29,.17,.14,.09,.12,.1] }
  };
  const cache = new WeakMap();
  const rate = 24000;
  const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

  // 한 공명을 차분식으로 더한다. 지속음은 정확히 정수 주기가 되도록 루프 길이를 잡는다.
  function addMode(data, freq, amplitude, decay, phase) {
    if (freq > rate * .43) return;
    const w = 2 * Math.PI * freq / rate;
    const r = Math.exp(-1 / (rate * decay));
    const a = 2 * r * Math.cos(w), b = r * r;
    let prev = amplitude * Math.sin(phase - w) / r, v = amplitude * Math.sin(phase);
    const n = Math.min(data.length, Math.ceil(7 * decay * rate));
    for (let i = 0; i < n; i++) {
      data[i] += v;
      const next = a * v - b * prev;
      prev = v;
      v = next;
    }
  }

  function tone(ctx, ins, key, model) {
    let bank = cache.get(ctx);
    if (!bank) cache.set(ctx, bank = new Map());
    const id = ins + key;
    if (bank.has(id)) return bank.get(id);
    const f = hz(key), ring = !!model.modes;
    const cycles = Math.max(1, Math.round(f * 1.18));
    const length = ring ? Math.ceil(rate * model.modes[0][2] * 6) : Math.round(rate * cycles / f);
    const buffer = ctx.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    const base = ring ? f : cycles * rate / length;
    const written = key - (ins === "편경" ? 12 : ins === "방향" ? 24 : 0);
    const [lo, hi] = model.range;
    const mix = Math.min(1, Math.max(0, (written - lo) / (hi - lo)));
    const blend = (a, b = a) => a + (b - a) * mix;
    if (ring) {
      model.modes.forEach(([ratio, amp, decay, high], i) =>
        addMode(data, base * ratio, blend(amp, high), decay, i * 2.31));
    } else {
      model.low.forEach((lowAmp, i) => {
        const amp = blend(lowAmp, model.high[i]);
        const partial = base * (i + 1);
        const phase = 1.37 * i * i;
        addMode(data, partial, amp, Infinity, phase);
        // 선명한 기본음에 미세하게 흔들리는 배음을 섞어 입김·활의 변화를 낸다.
        addMode(data, partial + (3 + i % 5) * rate / length, amp * (i ? .095 : .034), Infinity, phase + 1);
      });
    }
    let seed = 451 + key, slow = 0, fast = 0, amount = ring ? model.click : model.noise;
    const fade = ring ? Math.exp(-1 / (rate * .011)) : 1;
    const low = ins === "아쟁" || ins === "거문고";
    let peak = 0, energy = 0;
    const count = Math.min(length, Math.round(rate * .55));
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      slow += .105 * (noise - slow);
      fast += (low ? .40 : .73) * (noise - fast);
      data[i] += (fast - slow) * amount * Math.min(1, i / 90, (length - 1 - i) / 90);
      amount *= fade;
      if (ring) data[i] *= Math.min(1, i / 33, (length - 1 - i) / 850);
      peak = Math.max(peak, Math.abs(data[i]));
      if (i < count) energy += data[i] * data[i];
    }
    const gain = Math.min(.138 / Math.sqrt(energy / count), .698 / peak);
    const result = { buffer, base, gain };
    bank.set(id, result);
    return result;
  }

  function inflect(source, on, off, model, marks, joined) {
    const rise = /추성|미는표/.test(marks), fall = /퇴성|흘림표|풀어내림/.test(marks);
    const shake = /농음|요성/.test(marks);
    if (model.modes && !rise && !fall && !shake) return;
    const duration = off - on;
    const size = Math.min(2048, Math.max(12, Math.ceil(duration * 55)));
    const curve = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const t = duration * i / (size - 1);
      const depth = shake ? 46 : model.vibrato || 0;
      const vibrato = depth * Math.min(1, t / .29) * Math.sin(2 * Math.PI * t * (shake ? 3.6 : 4.5) + .25 * Math.sin(9 * t));
      const bend = (rise ? 82 : 0) - (fall ? 105 : 0);
      const x = Math.max(0, 1 - (duration - t) / Math.min(.43, duration * .68));
      curve[i] = vibrato + bend * x * x * (3 - 2 * x) - (joined || model.modes ? 0 : 15 * Math.exp(-t / .033));
    }
    source.detune.setValueCurveAtTime(curve, on, duration);
  }

  // 활의 마찰은 처음 줄을 물 때나 활을 바꿀 때만 잠시 두드러진다.
  // 한 활에서 손가락을 옮길 때는 같은 소리의 위상과 떨림을 그대로 이어 간다.
  function hair(ctx, dest, ins, on, length, variant) {
    const low = ins === "아쟁", n = Math.ceil(rate * Math.min(length, low ? .098 : .131));
    if (n < 48) return;
    const buf = ctx.createBuffer(1, n, rate), y = buf.getChannelData(0);
    let seed = 741 + variant, fast = 0, slow = 0;
    for (let i = 0; i < n; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const r = seed / 2147483648 - 1, t = i / rate;
      fast += (low ? .36 : .55) * (r - fast);
      slow += (low ? .062 : .124) * (r - slow);
      const shape = Math.min(1, t / .016, (n - i - 1) / 180) * Math.exp(-t / (low ? .037 : .05));
      y[i] = (fast - slow) * shape * (low ? .104 : .064) * (1 + .18 * Math.sin(291 * t));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(dest);
    src.start(on);
  }

  function bowVoice(ctx, dest, ins, midi, model, on, off, opts) {
    const { run, start, changeAfter, hardEnd, preview } = opts;
    const low = ins === "아쟁", duration = off - on;
    const tones = run.tones, first = tones[0];
    const fresh = start <= first.t + .00001;
    const tail = Math.min(hardEnd - off, changeAfter ? (low ? .04 : .016) : preview ? .05 : .082);
    const time = off + tail - on;
    const { buffer, base, gain } = tone(ctx, ins, Math.round(midi / 4) * 4, model);
    const src = ctx.createBufferSource(), env = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = hz(midi) / base;
    // 음마다 발음을 새로 걸지 않는다. 한 활에 속한 음높이와 세기를 같은 시간축에 그린다.
    const count = Math.max(12, Math.min(96000, Math.ceil(time * 240) + 1));
    const cents = new Float32Array(count), level = new Float32Array(count);
    const attack = Math.min(fresh ? (low ? .064 : .103) : .012, duration * .46);
    const close = Math.min(changeAfter ? (low ? .092 : .079) : .042, duration * .4);
    let j = 0, marks, rise, fall, shake;
    for (let i = 0; i < count; i++) {
      const t = time * i / (count - 1), pos = start + t;
      while (j + 1 < tones.length && tones[j + 1].t <= pos) j++;
      const note = tones[j];
      if (marks !== note.marks) {
        marks = note.marks;
        const signs = marks.join(" ");
        rise = /추성|미는표/.test(signs);
        fall = /퇴성|흘림표|풀어내림/.test(signs);
        shake = /농음|요성/.test(signs);
      }
      const dt = pos - note.t, age = pos - first.t;
      const slide = Math.min(1, Math.max(0, 1 - (note.dur - dt) / Math.min(.43, note.dur * .68)));
      const vibrato = (shake ? 46 : model.vibrato) * Math.min(1, age / .25)
        * Math.sin(2 * Math.PI * age * (shake ? 3.6 : 4.5) + .25 * Math.sin(9 * age));
      let key = note.key, amp = 1;
      if (j && tones[j - 1].key !== key) {
        const w = Math.min(low ? .05 : .042, note.dur * .43);
        const u = Math.min(1, dt / w);
        key = tones[j - 1].key + (key - tones[j - 1].key) * u * u * (3 - 2 * u);
        amp -= (low ? .29 : .23) * Math.sin(Math.PI * u);
      }
      const bite = Math.exp(-age / .031) * ((low ? -27 : -34) + 16 * Math.sin(206 * age));
      cents[i] = (key - midi) * 100 + vibrato + bite
        + ((rise ? 82 : 0) - (fall ? 105 : 0)) * slide * slide * (3 - 2 * slide);
      // 가락덜이·상현도드리·군악에서 활을 바꿀 때 해금의 골이 아쟁보다 깊고 길었다.
      if (t < attack) amp *= Math.pow(t / attack, low && fresh ? .65 : 1.12);
      if (t > duration - close) {
        const u = (time - t) / (close + tail);
        amp *= Math.pow(Math.max(0, u), changeAfter ? (low ? .74 : 1.38) : 1);
      }
      level[i] = amp * gain;
    }
    level[0] = level[count - 1] = 0;
    src.detune.setValueCurveAtTime(cents, on, time);
    env.gain.setValueCurveAtTime(level, on, time);
    src.connect(env);
    env.connect(dest);
    if (fresh) hair(ctx, dest, ins, on, duration, Math.round(start * 1000) + midi);
    src.start(on);
    src.stop(on + time);
    return src;
  }

  root.jgbSynthVoice = function (ctx, dest, ins, midi, on, off, options = {}) {
    const { joinIn, joinOut, hardEnd = Infinity, preview, marks = [] } = options;
    const model = struck[ins] || sustained[ins];
    off = Math.min(off, hardEnd);
    if (!model || !(on >= 0 && off > on) || !Number.isFinite(off) || !(midi >= 0 && midi <= 127)) return;
    if (options.run) return bowVoice(ctx, dest, ins, midi, model, on, off, options);
    // 인접한 네 반음이 한 버퍼를 공유한다. 재생 속도로 원래 음고를 정확히 복원한다.
    const { buffer, base, gain } = tone(ctx, ins, Math.round(midi / 4) * 4, model);
    const speed = hz(midi) / base, ring = !!model.modes;
    const release = preview ? (ring ? .28 : .05) : (model.tail || (joinOut ? .025 : .104));
    const end = Math.min(hardEnd, off + release, ring ? on + buffer.duration / speed : Infinity);
    const src = ctx.createBufferSource(), env = ctx.createGain();
    src.buffer = buffer;
    src.loop = !ring;
    src.playbackRate.value = speed;
    const signs = marks.join(" ");
    const level = gain * (/싸랭|슬기둥|튕김/.test(signs) ? 1.1 : /자출/.test(signs) ? .78 : 1);
    const attack = Math.min(ring ? .001 : joinIn ? .018 : model.attack, (off - on) * .35, (end - on) * .35);
    const releaseAt = Math.max(on + attack, Math.min(off, end - Math.min(.028, (end - on) * .35)));
    const g = env.gain;
    g.setValueAtTime(0, on);
    g.linearRampToValueAtTime(level, on + attack);
    g.setValueAtTime(level, releaseAt);
    g.linearRampToValueAtTime(0, end);
    if (!ring || ins === "가야금" || ins === "거문고") {
      inflect(src, on, Math.min(off, end), model, signs, joinIn);
    }
    src.connect(env);
    env.connect(dest);
    src.start(on);
    src.stop(end);
    return src;
  };
})(window);
