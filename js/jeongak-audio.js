// 웹은 공개 실연 음원, 파일로 연 문서는 별도 설치한 로컬 음원을 쓴다. 누락된 악기만 합성한다.
(function (root) {
  "use strict";
  const files = new Map(Object.entries({
    가야금: "gayageum", 거문고: "geomungo", 양금: "yanggeum",
    대금: "daegeum", 피리: "piri", 해금: "haegeum", 아쟁: "ajaeng",
    편종: "pyeonjong", 편경: "pyeongyeong", 방향: "banghyang"
  }));
  const requests = new Map(), decoded = new WeakMap();
  const sustained = new Set(["대금", "피리", "해금", "아쟁"]);
  const bowed = new Set(["해금", "아쟁"]);
  const isBow = m => /^(가로|세로)(표|막대)$/.test(m);
  const strokes = new WeakMap();
  // 악보의 "all"은 그대로 두고, 음원을 고를 때만 사용자의 기본 악기로 해석한다.
  let defaultInstrument = "가야금";
  function setDefaultInstrument(name) {
    defaultInstrument = files.has(name) ? name : "가야금";
    return defaultInstrument;
  }
  const nameOf = ins => files.has(ins) ? ins : defaultInstrument;
  const localSamples = root.location.protocol === "file:";
  const rate = (zone, key) => 2 ** ((key - zone.root - zone.cents / 100) / 12);
  const sounding = (ins, midi) => ins === "아쟁" ? midi - 12 : midi;

  const web = !localSamples && root.jgbWebVoices?.(files, nameOf, rate);
  const bank = ins => localSamples ? root.JGB_VOICES?.[ins] : web?.bank(ins);

  // 파일로 연 경우에만 비공개 로컬 경로를 읽는다.
  function readScript(url) {
    return new Promise(resolve => {
      const script = document.createElement("script");
      const done = () => {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        script.remove();
        resolve();
      };
      const timer = setTimeout(done, 8000);
      script.src = url;
      script.onload = script.onerror = done;
      document.head.appendChild(script);
    });
  }
  let locationReady;
  async function load(ins) {
    if (bank(ins)) return;
    if (!locationReady) locationReady = readScript("assets/jeongak-audio/location.js");
    await locationReady;
    const base = root.JGB_VOICE_DIR;
    if (!base || !base.startsWith("file:///")) return;
    if (!requests.has(ins)) {
      const ready = readScript(base + files.get(ins) + ".js?v=03").finally(() => requests.delete(ins));
      requests.set(ins, ready);
    }
    await requests.get(ins);
  }

  // AudioBuffer에는 컨텍스트 의존성이 없다. 정지한 뒤에도 같은 샘플을 다시 풀지 않는다.
  function buffer(ctx, voice, zone) {
    if (zone.audio) return zone.audio;
    if (!decoded.has(zone)) {
      const data = atob(zone.pcm);
      const buf = ctx.createBuffer(1, data.length / 2, voice.rate);
      const channel = buf.getChannelData(0);
      for (let i = 0, j = 0; i < channel.length; i++, j += 2) {
        const value = data.charCodeAt(j) | data.charCodeAt(j + 1) << 8;
        channel[i] = (value >= 32768 ? value - 65536 : value) / 32768;
      }
      decoded.set(zone, buf);
      delete zone.pcm;   // 이미 푼 표본의 긴 문자열은 붙잡지 않는다.
    }
    return decoded.get(zone);
  }

  // 시김새가 박에 맞지 않을 때만 원래 음높이로 길이를 조절한다. 끝에서부터
  // 파형이 비슷한 32 ms 조각을 겹쳐, 흘리거나 밀어 올리는 마지막 소리를 보존한다.
  const fitted = new WeakMap();
  function fitGesture(ctx, original, seconds) {
    const sr = original.sampleRate, size = Math.round(seconds * sr);
    if (!fitted.has(original)) fitted.set(original, new Map());
    const cache = fitted.get(original);
    if (cache.has(size)) return cache.get(size);
    const buf = ctx.createBuffer(1, size, sr);
    const x = original.getChannelData(0), y = buf.getChannelData(0);
    const hop = Math.round(sr * .032), wing = Math.round(sr * .005);
    // 양쪽 가장자리의 어택과 꼬리는 원래 녹음을 유지한다.
    y.set(x.subarray(x.length - 2 * hop), size - 2 * hop);
    for (let dst = size - 2 * hop; dst > 0;) {
      const step = dst <= 2 * hop ? dst : hop;
      const center = step === dst ? dst : Math.round(dst * (x.length - 2 * hop) / (size - 2 * hop));
      let best = center, score = -Infinity;
      const margin = step === dst ? 0 : Math.min(wing, center - step, x.length - center - hop);
      for (let src = center - margin; src <= center + margin; src += 2) {
        let dot = 0, power = 1e-10;
        for (let j = 0; j < hop; j += 8) {
          const a = x[src + j], b = y[dst + j];
          dot += a * b;
          power += a * a + b * b;
        }
        const r = 2 * dot / power;
        if (r > score) { score = r; best = src; }
      }
      y.set(x.subarray(best - step, best), dst - step);
      for (let j = 0; j < hop; j++) {
        const u = j / (hop - 1);
        const gain = Math.sqrt(1 - 2 * u * (1 - u) * (1 - Math.max(0, score)));
        y[dst + j] = (x[best + j] * (1 - u) + y[dst + j] * u) / gain;
      }
      dst -= step;
    }
    if (cache.size >= 4) cache.delete(cache.keys().next().value);
    cache.set(size, buf);
    return buf;
  }

  async function prepare(ctx, events) {
    if (!localSamples) return web?.prepare(events);
    const names = new Set(events.map(e => nameOf(e.instrument)));
    await Promise.all(Array.from(names, load));
    if (ctx.state === "closed") return;
    // PCM 해제는 시계를 잡기 전에 마친다. 템포가 빨라도 첫 박이 잘리지 않는다.
    for (const name of names) {
      const voice = bank(name);
      if (!voice) continue;
      try {
        for (const zone of voice.zones) buffer(ctx, voice, zone);
      } catch (err) {
        delete root.JGB_VOICES[name];
        requests.delete(name);
        console.warn(name + " 음원을 열 수 없어 합성음으로 재생합니다.", err);
      }
    }
  }

  function basic(ins, key, velocity, bright) {
    const list = bank(ins)?.zones;
    if (!list) return null;
    // 기준음 변경이나 음역 밖의 음도 옥타브를 접지 않고 가까운 현/지공에서 이조한다.
    let best = null, distance = Infinity;
    for (const z of list) {
      if (bright && z.art === "밝은 기본음" && z.root === key) return z;
      if (z.art !== "기본음" || velocity < z.vlo || velocity > z.vhi) continue;
      const d = key < z.lo ? z.lo - key : Math.max(0, key - z.hi);
      if (d < distance) { best = z; distance = d; }
    }
    return best;
  }

  function ornament(ins, key, marks, dur) {
    if (!marks.length || dur < .145) return null;
    const list = bank(ins)?.zones;
    if (!list) return null;
    let best = null, score = Infinity;
    for (const z of list) {
      if (z.art.endsWith("기본음") || key < z.lo || key > z.hi) continue;
      if (!marks.includes(z.art === "흘림" ? "흘림표" : z.art)) continue;
      const length = (z.tail - z.head) / rate(z, key);
      // 긴 녹음 속의 뒤꾸밈이 통째로 잘릴 땐 악보가 풀어 준 분박 음을 쓴다.
      if (dur < Math.min(.3, length * .45) || (/니나|니레나/.test(z.art) && dur < length * .49)) continue;
      const d = Math.abs(Math.log(length / dur));
      if (d < score) { best = z; score = d; }
    }
    return best;
  }

  // 율명·분박은 기존 편집기의 해석을 따른다. 시김새 녹음이 선택된 자리에서만 그 자리를
  // 한 번에 연주한다. 사인파/오선보가 쓰는 원래 이벤트와 정간의 시간표는 건드리지 않는다.
  function arrange(events) {
    const notes = [];
    function add(e, key, t, end, zone, marks, breath, continuation) {
      const ins = nameOf(e.instrument);
      const prev = notes[notes.length - 1];
      const join = !!(prev && prev.part === e.part && !prev.breath && Math.abs(prev.t + prev.dur - t) < .00001);
      const note = { t, dur: end - t, part: e.part, ins, freq: e.freq, key, zone, marks,
        breath, continuation, joinIn: join, joinOut: false, inWidth: 0, outWidth: 0 };
      if (bowed.has(ins)) {
        // 같은 음·같은 방향이라도 새로 적힌 활표 하나가 새 활 하나다.
        note.stroke = !join ? "start" : marks.some(isBow) ? "change" : "finger";
        if (join) prev.nextStroke = note.stroke;
        // 한 활의 음들은 합성할 때 하나의 진동원을 공유한다. 탐색 시 중간 음에서도 재개할 수 있다.
        const run = note.stroke === "finger" ? strokes.get(prev) : { tones: [] };
        if (note.stroke === "change") strokes.get(prev).changeAfter = true;
        run.tones.push({ t, key, marks, dur: note.dur });
        run.end = end;
        strokes.set(note, run);
      }
      if (web && zone) {
        if (zone.art === "기본음") note.zone = web.select(note, prev);
        else if (sustained.has(ins) && !zone.loop) {
          // 끝에서 밀거나 흘리는 동작이 잘리지 않게 음높이를 유지하며 박에 맞춘다.
          const speed = rate(zone, key);
          const target = (note.dur + .055) * speed;
          if (Math.abs(zone.tail - target) > .025) note.fitSeconds = target;
        }
      }
      if (join) {
        prev.joinOut = true;
        const width = continuation ? .052 : note.stroke === "change" ? (web && zone ? .038 : .014) : bowed.has(ins) ? .034 : .031;
        note.inWidth = prev.outWidth = Math.min(width, prev.dur * .31, note.dur * .31);
        if (web && prev.zone && sustained.has(ins) && !prev.zone.loop) {
          // 길이를 맞춘 시김새 끝이 다음 음의 시작보다 빨리 사라지지 않게 한다.
          const room = (prev.fitSeconds || prev.zone.tail) / rate(prev.zone, prev.key) - prev.dur - prev.inWidth;
          note.inAdvance = prev.outAdvance = Math.min(.06, prev.dur * .25, Math.max(0, note.inWidth - room));
        }
      }
      notes.push(note);
    }
    function recorded(e, key, t, end, zone, marks, breath) {
      // 녹음 안에 들어 있는 움직임을 다시 음높이 곡선으로 더하지 않는다.
      const remaining = marks.filter(m => web.art(m) !== zone.art);
      const length = zone.tail / rate(zone, key), ins = nameOf(e.instrument);
      if (sustained.has(ins) && !zone.loop && end - t > 1.25 * length) {
        // 긴 박은 앞을 지속음으로 채우고 끝에 실제 시김새를 붙인다.
        const at = end - length + .055;
        add(e, key, t, at, basic(ins, key, 95, false), marks.filter(isBow), false, false);
        add(e, key, at, end, zone, remaining.filter(m => !isBow(m)), breath, true);
      } else {
        add(e, key, t, end, zone, remaining, breath, false);
      }
    }
    for (let i = 0; i < events.length;) {
      const e = events[i], g = e.group, ins = nameOf(e.instrument);
      let j = i + 1;
      while (j < events.length && events[j].group === g) j++;
      const last = events[j - 1], groupEnd = last.t + last.dur;
      const key = sounding(ins, g.key), bow = bowed.has(ins);
      // 이음 칸의 주법은 그 칸에 도착할 때 들어간다. 활의 방향만 바뀐 경우도 따로 긋는다.
      const changes = g.later.filter(v => v.t > last.t && v.t < groupEnd &&
        ((bow && v.marks.some(isBow)) || (web && bank(ins) && sustained.has(ins) &&
          v.marks.some(m => /농음|요성|미는표|흘림표|추성|퇴성|풀어내림/.test(m)))));
      const end = changes.length ? changes[0].t : groupEnd;
      const later = g.later.filter(v => v.t < end).flatMap(v => v.marks);
      // 여러 음으로 풀린 니레·슬기둥 등의 분박은 녹음 하나로 대체하지 않는다.
      const zone = web
        ? (j === i + 1 && web.ornament(ins, key, g.marks, end - e.t))
        : ornament(ins, key, g.marks, end - e.t);
      const first = bow ? g.marks.filter(isBow) : [];
      const other = bow ? g.marks.filter(m => !isBow(m)) : g.marks;
      const breath = !changes.length && g.breath;
      if (web && zone) {
        recorded(e, key, e.t, end, zone, g.marks.concat(later), breath);
      } else if (zone) {
        let stop = end;
        if (sustained.has(ins) && !zone.loop) {
          // 짧은 니나 등의 음원이 먼저 끝나는 자리는 끝나기 전에 같은 높이의 지속음에 넘긴다.
          const length = (zone.tail - zone.head) / rate(zone, key);
          if (length < end - e.t + .025) stop = Math.min(end, e.t + Math.max(.04, length - .083));
        }
        add(e, key, e.t, stop, zone, first.concat(later), stop === end && breath, false);
        if (stop < end) add(e, key, stop, end, basic(ins, key, 94, false), later, breath, true);
      } else {
        for (let a = i; a < j; a++) {
          const item = events[a], k = sounding(ins, item.midi);
          const marks = a === j - 1 ? other.concat(later) : [];
          if (a === i) marks.push(...first);
          const strong = marks.some(m => /싸랭|슬기둥|튕김|뜰/.test(m));
          const velocity = strong ? 115 : marks.includes("자출") || item.dur < .16 ? 68 : 95;
          const bright = item.dur >= .22 && ((ins === "대금" && k >= 82) || strong || marks.includes("미는표"));
          add(item, k, item.t, a === j - 1 ? end : item.t + item.dur, basic(ins, k, velocity, bright),
              marks, a === j - 1 && breath, false);
        }
      }
      // 이음(-) 위에 적힌 활표는 그 시각에 같은 높이에서 다시 긋는다.
      for (let n = 0; n < changes.length; n++) {
        const from = changes[n].t, until = changes[n + 1]?.t ?? groupEnd;
        const held = notes[notes.length - 1].key;
        const marks = g.later.filter(v => v.t >= from && v.t < until).flatMap(v => v.marks);
        const gesture = web && web.ornament(ins, held, marks, until - from);
        const finalBreath = until === groupEnd && g.breath;
        if (gesture) recorded(last, held, from, until, gesture, marks, finalBreath);
        else add(last, held, from, until, basic(ins, held, 95, false), marks, finalBreath, false);
      }
      // 같은 파트에서 먼저 울린 줄의 여운이나 한 활로 묶인 합성음도 숨 쉴 틈을 덮지 않게 한다.
      if (g.breath) {
        for (let k = notes.length - 1; k >= 0 && notes[k].part === e.part && notes[k].stopAt == null; k--) {
          notes[k].stopAt = groupEnd;
        }
      }
      i = j;
    }
    return notes;
  }

  function bend(source, marks, on, end) {
    const signs = marks.join(" ");
    const rise = /추성|미는표/.test(signs), fall = /퇴성|흘림표|풀어내림/.test(signs);
    const shake = /농음|요성/.test(signs);
    if (!(rise || fall || shake) || end - on < .045) return;
    const duration = end - on;
    const curve = new Float32Array(Math.min(1600, Math.ceil(duration * 70) + 4));
    for (let i = 0; i < curve.length; i++) {
      const x = i / (curve.length - 1), t = duration * x;
      const u = Math.max(0, 1 - (duration - t) / Math.min(.55, duration * .7));
      curve[i] = (rise && fall ? -100 * Math.sin(Math.PI * u) : (rise ? 85 : fall ? -105 : 0) * u * u * (3 - 2 * u))
        + (shake ? Math.min(1, t / .23) * 53 * Math.sin(2 * Math.PI * 3.8 * t) : 0);
    }
    source.detune.setValueCurveAtTime(curve, on, duration);
  }

  function schedule(ctx, dest, e, origin, begin, end, preview = false) {
    if (e.stopAt != null) end = Math.min(end, e.stopAt);
    const start = Math.max(e.t, begin), finish = Math.min(e.t + e.dur, end);
    if (finish - start < .00001) return;
    const on = origin + start, off = origin + finish, limit = origin + end;
    const z = e.zone, voice = bank(e.ins);
    if (!z || !voice) {
      const run = strokes.get(e);
      if (run) {
        // 이전 음에서 이 활 전체를 이미 예약했다. 반복 또는 탐색 시작점에 걸친 활은 예외다.
        if (e.stroke === "finger" && e.t > begin + .00001) return;
        return root.jgbSynthVoice(ctx, dest, e.ins, e.key, on, Math.min(limit, origin + run.end),
          { run, start, changeAfter: run.changeAfter && run.end < end, preview, hardEnd: limit });
      }
      const register = e.ins === "편경" ? 12 : e.ins === "방향" ? 24 : 0;
      return root.jgbSynthVoice(ctx, dest, e.ins, e.key + register, on, off,
        { joinIn: e.joinIn, joinOut: e.joinOut, marks: e.marks, preview, hardEnd: limit });
    }
    const speed = rate(z, e.key);
    const sustain = sustained.has(e.ins), elapsed = start - e.t;
    const width = sustain && e.joinIn && start > begin + .00001 ? e.inWidth : 0;
    const overlap = sustain && e.joinOut ? e.outWidth : 0;
    const original = buffer(ctx, voice, z);
    const buf = e.fitSeconds ? fitGesture(ctx, original, e.fitSeconds) : original;
    const head = z.head / speed;
    // 관악기와 활악기는 앞 음의 꼬리에 다음 음의 숨·마찰을 겹친다.
    // 웹의 발현·타격음은 박에 맞춰 녹음의 시작점에서 바로 열어 앞 음의 잔향을 건너뛴다.
    const strike = web && !sustain;
    const lead = web && sustain && !z.loop ? width + (width ? e.inAdvance || 0 : 0)
      : sustain ? Math.min(.125, head + width + (z.loop ? .016 : 0))
      : strike ? 0 : Math.min(.075, head);
    const at = Math.max(ctx.currentTime, origin + begin, on - lead);
    let offset = (elapsed + Math.max(0, lead - (on - at))) * speed;
    if (strike) offset += z.head;  // 표본 기준 초. 이조 배율을 다시 곱하지 않는다.
    // 손가락으로 음만 옮기는 경우에는 녹음 앞머리의 활이 줄을 무는 부분을 지나서 시작한다.
    if (web && z.loop && !z.body && e.joinIn && e.stroke !== "change") {
      offset += .125 * speed;
    } else if (!web && z.loop && e.stroke === "finger") offset += .125 * speed;
    if (web && z.loop && e.stroke === "change") offset += .033 * speed;
    if (z.loop) {
      const loopA = z.loop[0] / voice.rate, loopB = z.loop[1] / voice.rate;
      if (offset >= loopB) offset = loopA + (offset - loopA) % (loopB - loopA);
    } else if (offset >= buf.duration) {
      // 짚은 자리에서 이미 감쇠가 끝난 현을 새로 뜯지 않는다.
      return;
    }
    const room = sustain ? overlap - (e.outAdvance || 0) : Math.min(preview ? .28 : .42, e.dur * .58);
    const until = Math.min(limit, off + room, z.loop ? Infinity : at + (buf.duration - offset) / speed);
    if (until - at < .001) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = speed;
    if (z.loop) {
      src.loop = true;
      src.loopStart = z.loop[0] / voice.rate;
      src.loopEnd = z.loop[1] / voice.rate;
    }
    // 뜯은 줄의 감쇠가 합주에서 긴 관악기 소리에 묻히지 않도록 균형을 맞춘다.
    const balance = e.ins === "대금" ? .75 : e.ins === "가야금" || e.ins === "거문고" ? 1.22 : 1;
    const dynamic = !web ? 1 : e.marks.some(m => /특강표|싸랭|슬기둥|뜰/.test(m)) ? 1.12
      : e.dur < .15 ? .73 : e.dur < .26 ? .87 : e.joinIn && !e.stroke ? .96 : 1;
    const level = dynamic * z.gain * balance * (e.marks.includes("자출") ? .79 : 1);
    const open = web && sustain && !z.loop ? at : Math.max(at, on - width);
    const attack = Math.max(sustain ? (z.body ? .032 : .013) : .002, 2 * width);
    const attackEnd = Math.min(open + attack, at + (until - at) * .45);
    const releaseAt = e.breath ? off - Math.min(sustain ? .105 : .055, e.dur * .28)
      : sustain ? off - (e.outAdvance || 0) - (overlap || Math.min(.058, e.dur * .28)) : off;
    const envelope = gain.gain;
    envelope.value = 0;
    const release = Math.max(attackEnd, Math.min(releaseAt, until - Math.min(.012, (until - at) * .3)));
    envelope.setValueAtTime(0, at);
    // 맞닿은 두 활 소리는 등전력으로 겹친다. 활을 바꿔도 음을 먼저 닫지 않는다.
    const fadeIn = Math.min(open, attackEnd);
    envelope.setValueAtTime(0, fadeIn);
    if ((e.stroke || web) && width) {
      for (let i = 1; i < 8; i++) envelope.linearRampToValueAtTime(
        level * Math.sin(i * Math.PI / 16), fadeIn + (attackEnd - fadeIn) * i / 8);
    }
    envelope.linearRampToValueAtTime(level, attackEnd);
    envelope.setValueAtTime(level, release);
    if (e.breath) {
      // 끝에서 완만하게 사라지도록 반 주기의 코사인 곡선으로 소리를 거둔다.
      for (let i = 1; i < 8; i++) envelope.linearRampToValueAtTime(
        level * (.5 + .5 * Math.cos(i * Math.PI / 8)), release + (until - release) * i / 8);
    } else if ((e.stroke || web) && overlap) {
      for (let i = 1; i < 8; i++) envelope.linearRampToValueAtTime(
        level * Math.cos(i * Math.PI / 16), release + (until - release) * i / 8);
    }
    envelope.linearRampToValueAtTime(0, until);
    bend(src, e.marks, on, Math.min(off, until));
    src.connect(gain);
    gain.connect(dest);
    src.start(at, offset);
    src.stop(until);
  }

  function preview(ctx, instrument, midi) {
    const ins = nameOf(instrument), key = sounding(ins, midi);
    const e = { ins, key, t: 0, dur: .39, marks: [], zone: basic(ins, key, 95, ins === "대금" && key >= 82) };
    if (bowed.has(ins)) strokes.set(e, { tones: [e], end: e.dur });
    schedule(ctx, ctx.destination, e, ctx.currentTime + .004, 0, .72, true);
  }
  root.jgbInstruments = { prepare, arrange, schedule, preview, setDefaultInstrument };
})(window);
