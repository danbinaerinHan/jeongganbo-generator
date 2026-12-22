// 국립국악원 국악기 디지털 음원(공공누리 제1유형). 원곡과 가공 내역은 docs/jeongak-credits.html에 있다.
(function (root) {
  "use strict";

  root.jgbWebVoices = function (files, nameOf, rate) {
    if (!/^https?:$/.test(root.location.protocol)) return null;
    const base = "assets/jeongak-web/";
    const banks = new Map(), pending = new Map();
    const bank = ins => banks.get(files.get(ins));
    const aliases = new Map([["농음표", "요성표"], ["추성", "미는표"], ["퇴성", "흘림표"]]);
    const art = mark => aliases.get(mark) || mark;
    const control = document.getElementById("playSound");
    const info = document.getElementById("webSound");
    const status = document.getElementById("webSoundStatus");
    const english = () => document.documentElement.lang === "en";
    root.JGB_EDITOR_EN?.add({ "국립국악원 실연 음원 · 출처": "Recordings · National Gugak Center" });
    function showSource() {
      if (info) info.hidden = control?.value !== "instrument";
    }
    control?.addEventListener("change", showSource);
    root.addEventListener("DOMContentLoaded", showSource);

    let index, serial = 0;
    async function read(file, json = false) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), json ? 6500 : 15000);
      try {
        const response = await fetch(base + file, { signal: controller.signal, credentials: "omit" });
        if (!response.ok) throw Error(file + " HTTP " + response.status);
        return await (json ? response.json() : response.arrayBuffer());
      } finally { clearTimeout(timer); }
    }

    // 원래 32 kHz의 모노 PCM을 그대로 복원한다. 브라우저에서 오디오 파일을
    // 미리 리샘플링하면 표본을 자르는 지점과 반복점이 출력 장치마다 달라진다.
    async function decode(slug, pack) {
      const { file, rate: sr, frames, zones } = pack;
      if (!file.startsWith(slug + "-") || !/^[a-z]+(?:-art)?-[0-9a-f]{10}\.pcm\.gz$/.test(file) ||
          sr !== 32000 || !Number.isInteger(frames) || frames <= 0 || frames > sr * 180 ||
          !Array.isArray(zones) || !zones.length) throw Error("음원 목록 오류");
      let bytes = new Uint8Array(await read(file));
      // 웹 서버가 Content-Encoding으로 이미 풀어 준 경우도 허용한다.
      if (bytes.length !== frames * 2 && bytes[0] === 31 && bytes[1] === 139) {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      }
      if (bytes.length !== frames * 2) throw Error("음원 길이 오류");
      let at = 0, delta = 0, sample = 0;
      const clips = zones.map(z => {
        if (!Number.isInteger(z.frames) || z.frames < 1 || at + z.frames > frames ||
            !Number.isFinite(z.root + z.cents + z.head) || typeof z.art !== "string" ||
            (z.loop && !(0 <= z.loop[0] && z.loop[0] < z.loop[1] && z.loop[1] <= z.frames))) {
          throw Error("표본 범위 오류");
        }
        const audio = new AudioBuffer({ numberOfChannels: 1, length: z.frames, sampleRate: sr });
        const pcm = audio.getChannelData(0);
        // 빌드 도구가 하위/상위 바이트로 나누어 둔 16비트 2차 차분을 두 번 누적한다.
        for (let i = 0; i < z.frames; i++, at++) {
          delta = (delta + bytes[at] + (bytes[at + frames] << 8)) & 65535;
          sample = (sample + delta) & 65535;
          pcm[i] = (sample >= 32768 ? sample - 65536 : sample) / 32768;
        }
        return { ...z, audio, tail: z.frames / sr, gain: 1, lo: z.root, hi: z.root, vlo: 0, vhi: 127 };
      });
      if (at !== frames || (!slug.endsWith("-art") && !clips.some(z => z.art === "기본음"))) throw Error("불완전한 음원");
      banks.set(slug, { rate: sr, zones: clips });
    }

    // 준비 중 정지하거나 팔레트를 연달아 눌러도 같은 파일은 한 번만 받는다.
    function load(slug, pack) {
      if (banks.has(slug)) return;
      if (!pending.has(slug)) {
        pending.set(slug, decode(slug, pack).catch(err => {
          console.warn("악기 음원을 열 수 없습니다.", slug, err);
        }).finally(() => pending.delete(slug)));
      }
      return pending.get(slug);
    }

    async function prepare(events) {
      const id = ++serial;
      const wanted = new Map();
      for (const e of events) {
        const ins = nameOf(e.instrument);
        if (!wanted.has(ins)) wanted.set(ins, new Set());
        if (!e.group) continue;
        const signs = wanted.get(ins);
        for (const m of e.group.marks) signs.add(art(m));
        for (const item of e.group.later) for (const m of item.marks) signs.add(art(m));
      }
      if (!wanted.size) return;
      const extra = new Set();
      if (status) status.textContent = english() ? "Loading recordings…" : "실연 음원을 불러오는 중…";
      try {
        if (!index) index = read("index.json?v=20261223a", true).catch(err => { index = null; throw err; });
        const packs = await index, jobs = [];
        for (const [ins, signs] of wanted) {
          const slug = files.get(ins), pack = packs[slug];
          if (!pack) continue;
          jobs.push(load(slug, pack));
          if (pack.gestures?.zones.some(z => signs.has(z.art))) {
            extra.add(slug + "-art");
            jobs.push(load(slug + "-art", pack.gestures));
          }
        }
        await Promise.all(jobs);
      } catch (err) { console.warn("실연 음원 목록을 읽을 수 없습니다.", err); }
      if (!status || id !== serial) return;
      const missing = Array.from(wanted.keys()).filter(ins => !bank(ins));
      const noArt = Array.from(extra).some(slug => !banks.has(slug));
      status.textContent = missing.length
        ? (english() ? "Using synthesized sound for " + missing.map(ins => files.get(ins)).join(", ")
          : missing.join("·") + " 음원을 불러오지 못해 합성음으로 재생합니다.")
        : noArt ? (english() ? "Some ornaments use the main recordings." : "일부 시김새는 기본 음원으로 연주합니다.")
          : (english() ? "Recordings ready" : "실연 음원 준비됨");
    }

    // 소리 내기 시작할 때의 마찰·입김은 남기고 한 활·한 호흡 안에서는
    // 독주곡의 이어지는 소리를 고른다. 현을 뜯고 남을 여운이 짧으면 긴 표본을 쓴다.
    function select(note, prev) {
      const { ins, key, dur, marks, joinIn, stroke, zone } = note;
      const zones = bank(ins).zones;
      const strong = marks.some(m => /특강표|싸랭|슬기둥|뜰/.test(m));
      const same = joinIn && prev.key === key;
      const legato = joinIn && stroke !== "change";
      const pick = (name, max) => {
        let best, distance = max + .001;
        for (const z of zones) {
          const d = Math.abs(key - z.root);
          if (z.art === name && d < distance) { best = z; distance = d; }
        }
        return best;
      };
      if (strong) return pick("강한 기본음", 3) || zone;
      if (zone.loop) {
        if (stroke === "change") return pick("강한 기본음", 2) || zone;
        if (legato) {
          const tone = pick("연주", 2);
          if (tone && tone !== prev.zone) {
            const period = (tone.loop[1] - tone.loop[0]) / bank(ins).rate / rate(tone, key);
            if (dur < 1.6 || period >= .58) return tone;
          }
          if (same || dur < .24) return pick("여린 기본음", 2) || zone;
        }
        return zone;
      }
      const tone = pick("연주", 2);
      if (tone && (!same || tone !== prev.zone) && (tone.tail - tone.head) / rate(tone, key) >= Math.max(.26, dur * .82)) return tone;
      if (dur < .2 || (same && prev.zone === zone)) {
        return pick("여린 기본음", 3) || pick("강한 기본음", 3) || zone;
      }
      return zone;
    }

    function ornament(ins, key, marks, dur) {
      const extra = banks.get(files.get(ins) + "-art");
      if (!bank(ins) || !extra || dur < .14) return null;
      let best = null, score = Infinity;
      const signs = marks.map(art);
      for (const z of extra.zones) {
        const d = Math.abs(z.root - key);
        if (!signs.includes(z.art) || d > 3) continue;
        const length = z.tail / rate(z, key);
        if (["미는표", "흘림표", "요성표", "겹요성표"].includes(z.art) &&
            !z.loop && dur < Math.max(.26, length * .32)) continue;
        if (z.art === "튕김" && dur < .33) continue;
        const cost = d + Math.abs(Math.log(length / dur)) * .15;
        if (cost < score) { best = z; score = cost; }
      }
      return best;
    }
    return { prepare, bank, select, ornament, art };
  };
})(window);
