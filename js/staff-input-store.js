// 오선보 입력 — 저장·내보내기·넘겨주기.
//
//  · 쓰던 악보는 localStorage `jgb_staff_input_v1` 한 칸에 저절로 남는다(편집기의 jgb_* 칸과
//    섞지 않는다). 읽을 때는 validateDoc으로 **한 칸씩 걸러 새로 짓는다** — 손으로 고친 값이나
//    옛 판이 들어와도 모형이 깨지지 않게.
//  · [정간보로 옮기기]는 MusicXML 글을 sessionStorage `jgb_mxl_handoff`에 두고
//    staff-import.html#handoff로 간다(받는 쪽이 그 칸을 읽는다 — 넘겨주는 약속은 이 둘뿐이다).
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;
  const LS_KEY = "jgb_staff_input_v1";
  const HANDOFF_KEY = "jgb_mxl_handoff";
  const HANDOFF_URL = "staff-import.html#handoff";
  const LIMITS = Object.freeze({ parts: 8, events: 5000, title: 120, tempo: 60, lyric: 40, measures: 999 });
  const BEAT_TYPES = Object.freeze([2, 4, 8, 16]);

  function str(v, max) { return typeof v === "string" ? v.slice(0, max) : ""; }
  function intIn(v, lo, hi, dflt) { return Number.isInteger(v) && v >= lo && v <= hi ? v : dflt; }

  function cleanEvent(e) {
    if (!e || typeof e !== "object" || typeof e.id !== "string" || !/^n\d{1,7}$/.test(e.id)) return null;
    if (!(e.dur in M.DURS)) return null;
    const rest = e.rest === true;
    if (!rest && M.STEPS.indexOf(e.step) < 0) return null;
    const tuplet = e.tuplet === true;
    return {
      ...(rest && !tuplet && e.filler === true ? { filler: true } : {}),
      id: e.id, rest: rest, step: rest ? "C" : e.step, alter: intIn(e.alter, -1, 1, 0),
      octave: intIn(e.octave, 0, 9, 4), dur: e.dur,
      dots: !tuplet && e.dur !== "32nd" && e.dots === 1 ? 1 : 0, tuplet: tuplet,
      tie: e.tie === true, lyric: str(e.lyric, LIMITS.lyric)
    };
  }

  function cleanPart(p, i) {
    if (!p || typeof p !== "object" || !Array.isArray(p.events)) return null;
    const events = p.events.slice(0, LIMITS.events).map(cleanEvent).filter(Boolean);
    return { id: "P" + (i + 1), name: str(p.name, 40) || "성부 " + (i + 1),
             clef: p.clef === "bass" ? "bass" : "treble", events: events };
  }

  function maxId(parts) {
    return parts.reduce(function (m, p) {
      return p.events.reduce(function (a, e) { return Math.max(a, Number(e.id.slice(1))); }, m);
    }, 0);
  }

  // 들어온 값을 믿지 않고 한 칸씩 걸러 새 모형을 짓는다. 못 쓰면 null.
  function validateDoc(raw) {
    if (!raw || typeof raw !== "object" || raw.v !== 1 || !Array.isArray(raw.parts)) return null;
    const parts = raw.parts.slice(0, LIMITS.parts).map(cleanPart).filter(Boolean);
    if (!parts.length) return null;
    const t = raw.time || {};
    return {
      v: 1, title: str(raw.title, LIMITS.title), tempo: str(raw.tempo, LIMITS.tempo),
      key: intIn(raw.key, -7, 7, 0),
      time: { beats: intIn(t.beats, 1, 16, 4), beatType: BEAT_TYPES.indexOf(t.beatType) >= 0 ? t.beatType : 4 },
      parts: parts, nextId: maxId(parts) + 1,
      // 옛 저장분엔 마디 수가 없다 — 그때는 내용이 차지한 마디만 보인다(0)
      measureCount: intIn(raw.measureCount, 0, LIMITS.measures, 0),
      jg: cleanJg(raw.jg)
    };
  }

  // 정간보 짜임 — 아는 칸만, 꼴이 맞는 값만 남긴다(값의 뜻은 js/mxl-options.js가 안다)
  const JG_KEYS = Object.freeze({ mode: 20, scale: 40, hwang: 4, unit: 20, bar: 10, perGak: 4,
                                  daegang: 80, jangdan: 300, instrument: 20 });
  function cleanJg(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(JG_KEYS).forEach(function (k) {
      if (typeof raw[k] === "string") out[k] = raw[k].slice(0, JG_KEYS[k]);
    });
    if (typeof raw.lyrics === "boolean") out.lyrics = raw.lyrics;
    return out;
  }

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? validateDoc(JSON.parse(raw)) : null;
    } catch (e) {
      return null;   // 깨진 칸은 없는 셈 친다 — 빈 악보로 시작한다
    }
  }

  // 저장이 안 되면(사생활 보호 창·용량 초과) false — 부른 쪽이 한 줄로 알린다
  function save(doc) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(doc));
      return true;
    } catch (e) {
      return false;
    }
  }

  function fileName(title) {
    const base = String(title || "").trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 60);
    return (base || "오선보") + ".musicxml";
  }

  function download(xml, title) {
    const blob = new Blob([xml], { type: "application/vnd.recordare.musicxml+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(title);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // 넘겨주기 — sessionStorage에 못 두면 false(그때는 [MusicXML 저장]으로 대신하게 한다)
  function handoff(xml, choice) {
    try {
      sessionStorage.setItem(HANDOFF_KEY, choice ? JSON.stringify({ xml, choice: cleanJg(choice) }) : xml);
    } catch (e) {
      return false;
    }
    location.href = root.JGB_LANG ? root.JGB_LANG.url(HANDOFF_URL) : HANDOFF_URL;
    return true;
  }

  root.JGB_SI_STORE = {
    LS_KEY: LS_KEY, HANDOFF_KEY: HANDOFF_KEY, HANDOFF_URL: HANDOFF_URL,
    validateDoc: validateDoc, load: load, save: save, download: download, handoff: handoff, fileName: fileName
  };
})(typeof window !== "undefined" ? window : globalThis);
