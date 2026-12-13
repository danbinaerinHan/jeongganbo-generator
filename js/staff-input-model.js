// 오선보 입력(staff-input.html)의 악보 모형 — 음표 목록과 그것을 마디로 앉히는 셈.
//
// 여기 있는 것은 전부 순수한 셈이다: DOM도 localStorage도 안 본다(Node 검사가 그대로 부른다 —
// tools/check-staff-input.mjs). **모형은 고치지 않고 늘 새로 만든다** — 되돌리기가 옛 판을
// 그대로 쥐고 있으므로, 제자리에서 바꾸면 되돌린 판까지 함께 바뀐다.
//
// 짜임
//   doc   = { v, title, tempo, key, time:{beats,beatType}, parts:[part], nextId }
//   part  = { id, name, clef:"treble"|"bass", events:[ev] }
//   ev    = { id, rest, step, alter, octave, dur, dots, tuplet, tie, lyric }
// 음표는 한 줄로 저장하고 마디는 layoutPart가 나눈다. 중간 편집은 명령에서 마디별로
// 자동 쉼표(filler)를 조절하고, 끝에서 마디를 넘겨 쓴 음은 붙임줄로 갈린다.
(function (root) {
  "use strict";

  // 길이 단위 — 4분음표 하나를 48로 센다. 32분음표(6)·셋잇단 32분음표(4)까지 정수로 떨어진다.
  const DIV = 48;
  const DEFAULT_MEASURES = 8;   // 새 악보의 마디 수
  const DURS = Object.freeze({ whole: 192, half: 96, quarter: 48, eighth: 24, "16th": 12, "32nd": 6 });
  const DUR_ORDER = Object.freeze(["32nd", "16th", "eighth", "quarter", "half", "whole"]);
  const STEPS = Object.freeze(["C", "D", "E", "F", "G", "A", "B"]);
  // 마디를 넘는 몫을 나눠 적을 때 쓰는 값(큰 것부터). 점32분음표는 넣지 않는다 — 길이가 6의
  // 배수로만 움직여야 어떤 나머지도 이 표로 남김없이 갈린다(가장 작은 값이 6).
  const SPLIT_VALUES = Object.freeze([
    { t: 192, type: "whole", dots: 0 }, { t: 144, type: "half", dots: 1 },
    { t: 96, type: "half", dots: 0 }, { t: 72, type: "quarter", dots: 1 },
    { t: 48, type: "quarter", dots: 0 }, { t: 36, type: "eighth", dots: 1 },
    { t: 24, type: "eighth", dots: 0 }, { t: 18, type: "16th", dots: 1 },
    { t: 12, type: "16th", dots: 0 }, { t: 6, type: "32nd", dots: 0 }
  ]);
  const SHARPS = "FCGDAEB";
  const FLATS = "BEADGCF";
  // 음자리표마다 '앞 음이 없을 때' 기준으로 삼는 음(오선 가운데 줄)
  const CLEF_HOME = Object.freeze({ treble: { step: "B", octave: 4 }, bass: { step: "D", octave: 3 } });

  function createDoc(opts) {
    const o = opts || {};
    return {
      v: 1,
      title: o.title || "",
      tempo: o.tempo || "",
      key: Number.isInteger(o.key) ? o.key : 0,
      time: o.time || { beats: 4, beatType: 4 },
      parts: [{ id: "P1", name: "선율", clef: "treble", events: [] }],
      nextId: 1,
      // 마디 수 — 내용이 이보다 짧으면 뒤를 빈 마디(온마디 쉼표)로 보이고, 넘으면 저절로 늘어난다.
      // 옛 저장분에는 없다(그때는 내용이 차지한 마디만 보인다).
      measureCount: Number.isInteger(o.measureCount) ? o.measureCount : DEFAULT_MEASURES,
      jg: {}         // 정간보 짜임(오른쪽 칸에서 고른 것) — MusicXML에는 안 실린다
    };
  }

  function measureTicks(time) { return time.beats * (DIV * 4 / time.beatType); }
  // mi번째 마디의 길이·머리(틱) — 마디는 모두 같은 길이다(못갖춘마디는 두지 않는다, 2026-12-13 사용자 확정)
  function measureLen(doc) { return measureTicks(doc.time); }
  function measureStart(doc, mi) { return Math.max(0, mi) * measureTicks(doc.time); }

  function evTicks(ev) {
    const base = DURS[ev.dur];
    if (ev.tuplet) return base * 2 / 3;
    return ev.dots ? base * 3 / 2 : base;
  }

  // 조표가 이 음이름에 주는 변화(♯=1, ♭=-1)
  function keyAlter(step, fifths) {
    if (fifths > 0 && SHARPS.indexOf(step) < fifths) return 1;
    if (fifths < 0 && FLATS.indexOf(step) < -fifths) return -1;
    return 0;
  }

  function diatonic(step, octave) { return octave * 7 + STEPS.indexOf(step); }
  function fromDiatonic(di) { return { step: STEPS[((di % 7) + 7) % 7], octave: Math.floor(di / 7) }; }

  // 앞 음에서 가장 가까운 옥타브(위아래 거리가 셋을 넘지 않으므로 답은 늘 하나다)
  function nearestOctave(step, ref) {
    const target = diatonic(step, ref.octave);
    const base = diatonic(ref.step, ref.octave);
    const cands = [target - 7, target, target + 7];
    const best = cands.reduce(function (a, b) { return Math.abs(b - base) < Math.abs(a - base) ? b : a; });
    return fromDiatonic(best).octave;
  }

  // 커서 앞에서 가장 가까운 음표(쉼표는 건너뛴다). 없으면 음자리표의 가운데 줄.
  function refPitch(part, before) {
    for (let i = Math.min(before, part.events.length) - 1; i >= 0; i--) {
      const ev = part.events[i];
      if (!ev.rest) return { step: ev.step, octave: ev.octave };
    }
    return CLEF_HOME[part.clef] || CLEF_HOME.treble;
  }

  function makeEvent(doc, fields) {
    const ev = Object.assign({
      id: "n" + doc.nextId, rest: false, step: "C", alter: 0, octave: 4,
      dur: "quarter", dots: 0, tuplet: false, tie: false, lyric: ""
    }, fields);
    return { doc: Object.assign({}, doc, { nextId: doc.nextId + 1 }), ev: ev };
  }

  // ----- 고치지 않고 새로 만드는 갈래들 -----
  function withPart(doc, p, fn) {
    const parts = doc.parts.map(function (part, i) { return i === p ? fn(part) : part; });
    return Object.assign({}, doc, { parts: parts });
  }
  function withEvents(doc, p, fn) {
    return withPart(doc, p, function (part) { return Object.assign({}, part, { events: fn(part.events) }); });
  }
  function insertEvent(doc, p, idx, ev) {
    return withEvents(doc, p, function (evs) { return evs.slice(0, idx).concat([ev], evs.slice(idx)); });
  }
  function removeEvent(doc, p, idx) {
    return withEvents(doc, p, function (evs) { return evs.filter(function (_, i) { return i !== idx; }); });
  }
  function updateEvent(doc, p, idx, patch) {
    return withEvents(doc, p, function (evs) {
      return evs.map(function (ev, i) { return i === idx ? Object.assign({}, ev, patch) : ev; });
    });
  }
  function setMeta(doc, patch) { return Object.assign({}, doc, patch); }
  function setPart(doc, p, patch) {
    return withPart(doc, p, function (part) { return Object.assign({}, part, patch); });
  }
  function addPart(doc, clef) {
    const n = doc.parts.length + 1;
    const part = { id: "P" + n, name: "성부 " + n, clef: clef || "treble", events: [] };
    return Object.assign({}, doc, { parts: doc.parts.concat([part]) });
  }

  // 음높이 옮기기 — 음이름을 한 칸(또는 일곱 칸) 옮기고, 변화는 조표가 주는 값으로 되돌린다
  function shiftStep(ev, steps, fifths) {
    const pos = fromDiatonic(diatonic(ev.step, ev.octave) + steps);
    if (pos.octave < 0 || pos.octave > 9) return ev;
    const alter = steps % 7 === 0 ? ev.alter : keyAlter(pos.step, fifths);
    return Object.assign({}, ev, { step: pos.step, octave: pos.octave, alter: alter });
  }

  function samePitch(a, b) {
    return !!a && !!b && !a.rest && !b.rest && a.step === b.step && a.alter === b.alter && a.octave === b.octave;
  }

  // MIDI 번호 → 음이름. 조표에 있는 이름을 먼저, 없으면 제자리, 그래도 없으면 조표 쪽(♯/♭)으로 적는다.
  const STEP_PC = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
  function spellMidi(midi, fifths) {
    const pc = ((midi % 12) + 12) % 12;
    const cands = STEPS.map(function (step) {
      let alter = pc - STEP_PC[step];
      if (alter > 6) alter -= 12;
      if (alter < -6) alter += 12;
      return { step: step, alter: alter };
    }).filter(function (c) { return Math.abs(c.alter) <= 1; });
    const pick = cands.find(function (c) { return c.alter === keyAlter(c.step, fifths); }) ||
      cands.find(function (c) { return c.alter === 0; }) ||
      cands.find(function (c) { return c.alter === (fifths < 0 ? -1 : 1); }) || cands[0];
    const octave = Math.round((midi - STEP_PC[pick.step] - pick.alter) / 12) - 1;
    return { step: pick.step, alter: pick.alter, octave: octave };
  }

  // 조표 목록 — 위가 ♯(7 … 1), 가운데 없음, 아래가 ♭(1 … 7). 고르는 칸·악보 위 팝업이 이 한 벌을 쓴다.
  const KEY_NAMES = Object.freeze({ "-7": "C♭장조 · a♭단조", "-6": "G♭장조 · e♭단조", "-5": "D♭장조 · b♭단조",
    "-4": "A♭장조 · f단조", "-3": "E♭장조 · c단조", "-2": "B♭장조 · g단조", "-1": "F장조 · d단조", "0": "C장조 · a단조",
    "1": "G장조 · e단조", "2": "D장조 · b단조", "3": "A장조 · f♯단조", "4": "E장조 · c♯단조", "5": "B장조 · g♯단조",
    "6": "F♯장조 · d♯단조", "7": "C♯장조 · a♯단조" });
  function keyOptions() {
    const out = [];
    for (let f = 7; f >= -7; f--) {
      const sign = f === 0 ? "없음" : (f > 0 ? "♯" : "♭") + Math.abs(f);
      out.push({ value: f, sign: sign, name: KEY_NAMES[String(f)], label: sign + " — " + KEY_NAMES[String(f)] });
    }
    return out;
  }

  root.JGB_SI_MODEL = {
    spellMidi: spellMidi, keyOptions: keyOptions,
    DIV: DIV, DURS: DURS, DUR_ORDER: DUR_ORDER, STEPS: STEPS, SPLIT_VALUES: SPLIT_VALUES, CLEF_HOME: CLEF_HOME,
    createDoc: createDoc, measureTicks: measureTicks, measureLen: measureLen, measureStart: measureStart,
    DEFAULT_MEASURES: DEFAULT_MEASURES, evTicks: evTicks, keyAlter: keyAlter,
    diatonic: diatonic, fromDiatonic: fromDiatonic, nearestOctave: nearestOctave, refPitch: refPitch,
    makeEvent: makeEvent, insertEvent: insertEvent, removeEvent: removeEvent, updateEvent: updateEvent,
    setMeta: setMeta, setPart: setPart, addPart: addPart, shiftStep: shiftStep, samePitch: samePitch
  };
})(typeof window !== "undefined" ? window : globalThis);
