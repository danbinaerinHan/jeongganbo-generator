// 로컬 문서에만 실연 표본을 연결한다. 웹에서는 표본을 요청하지 않고 악기별로 합성한다.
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
  const nameOf = ins => files.has(ins) ? ins : "가야금";
  const localSamples = root.location.protocol === "file:";
  const bank = ins => localSamples ? root.JGB_VOICES?.[ins] : undefined;
  const rate = (zone, key) => 2 ** ((key - zone.root - zone.cents / 100) / 12);
  const sounding = (ins, midi) => ins === "아쟁" ? midi - 12 : midi;

  // 정적 사이트 폴더 안에는 파형이 없다. 파일로 연 경우에만 로컬 경로를 읽는다.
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

  async function prepare(ctx, events) {
    if (!localSamples) return;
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
      if (join) {
        prev.joinOut = true;
        const width = continuation ? .052 : note.stroke === "change" ? .014 : bowed.has(ins) ? .034 : .031;
        note.inWidth = prev.outWidth = Math.min(width, prev.dur * .31, note.dur * .31);
      }
      notes.push(note);
    }
    for (let i = 0; i < events.length;) {
      const e = events[i], g = e.group, ins = nameOf(e.instrument);
      let j = i + 1;
      while (j < events.length && events[j].group === g) j++;
      const last = events[j - 1], groupEnd = last.t + last.dur;
      const key = sounding(ins, g.key), bow = bowed.has(ins);
      const changes = bow ? g.later.filter(v => v.marks.some(isBow) && v.t > last.t && v.t < groupEnd) : [];
      const end = changes.length ? changes[0].t : groupEnd;
      const zone = ornament(ins, key, g.marks, end - e.t);
      const later = g.later.filter(v => v.t < end).flatMap(v => v.marks);
      const first = bow ? g.marks.filter(isBow) : [];
      const other = bow ? g.marks.filter(m => !isBow(m)) : g.marks;
      const breath = !changes.length && g.breath;
      if (zone) {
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
        add(last, held, from, until, basic(ins, held, 95, false), marks, until === groupEnd && g.breath, false);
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
    const buf = buffer(ctx, voice, z);
    const head = z.head / speed;
    // 다음 음을 조금 미리 걸어 어택의 공기 소리에 앞 음의 꼬리가 겹치게 한다.
    const lead = sustain ? Math.min(.125, head + width + (z.loop ? .016 : 0)) : Math.min(.075, head);
    const at = Math.max(ctx.currentTime, origin + begin, on - lead);
    let offset = (elapsed + Math.max(0, lead - (on - at))) * speed;
    // 손가락으로 음만 옮기는 경우에는 녹음 앞머리의 활이 줄을 무는 부분을 지나서 시작한다.
    if (z.loop && e.stroke === "finger") offset += .125 * speed;
    if (z.loop) {
      const loopA = z.loop[0] / voice.rate, loopB = z.loop[1] / voice.rate;
      if (offset >= loopB) offset = loopA + (offset - loopA) % (loopB - loopA);
    } else if (offset >= buf.duration) {
      // 짚은 자리에서 이미 감쇠가 끝난 현을 새로 뜯지 않는다.
      return;
    }
    const room = sustain ? overlap : Math.min(preview ? .28 : .42, e.dur * .58);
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
    const level = z.gain * balance * (e.marks.includes("자출") ? .79 : 1);
    const open = Math.max(at, on - width);
    const rebow = e.stroke === "change" && !elapsed;
    const attack = rebow ? (e.ins === "해금" ? .086 : .053) : Math.max(sustain ? .013 : .002, 2 * width);
    const attackEnd = Math.min(open + attack, at + (until - at) * .45);
    const closing = e.nextStroke === "change" ? Math.min(e.ins === "해금" ? .07 : .04, e.dur * .3) : overlap;
    const releaseAt = sustain ? off - (closing || Math.min(.058, e.dur * .28)) : off;
    const envelope = gain.gain;
    envelope.setValueAtTime(0, at);
    envelope.setValueAtTime(0, Math.min(open, attackEnd));
    envelope.linearRampToValueAtTime(level, attackEnd);
    envelope.setValueAtTime(level, Math.max(attackEnd, Math.min(releaseAt, until - Math.min(.012, (until - at) * .3))));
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
  root.jgbInstruments = { prepare, arrange, schedule, preview };
})(window);
