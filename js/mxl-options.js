// 오선보 → 정간보 '옮기는 방식'의 문구·기본값 한 벌(JGB_MXL_OPTIONS).
//
// 오선보 입력(staff-input.html)의 정간보 칸과 오선보 가져오기(staff-import.html)가 **함께** 쓴다 —
// 두 화면에서 같은 칸이 다른 말을 하면 어느 쪽이 맞는지 알 수 없어 한 벌로 모았다.
// 짜임 칸(한 각 마디 수·못갖춘마디·대강·장단·악기)을 그리는 일은 js/mxl-options-ui.js.
//
// 셈은 하지 않는다 — 고른 값을 JGB_MXL_IMPORT.convert의 opts 꼴로 모을 뿐이다
// (대강 합 검사·대강 기본표는 변환기의 JGB_MXL_IMPORT_CORE 것을 빌린다).
(function (root) {
  "use strict";

  const MODES = [
    { value: "scale", label: "오음 음계에 맞추기" },
    { value: "absolute", label: "절대음 그대로" }
  ];
  const MODE_HINT = {
    scale: "선택한 음계에 맞게 이조하고, 음계 밖의 음은 가장 가까운 율명으로 옮깁니다.",
    absolute: "이조 없이 황종을 기준으로 12율명에 대응합니다."
  };
  const HWANG = [{ value: "63", label: "E♭4 (기본)" }, { value: "60", label: "C4" }];
  const HWANG_HINT = "편집기의 재생 설정과 같은 두 값입니다. 황종을 기준으로 음마다 12율명을 적습니다.";
  const UNITS = [
    { value: "dotted-quarter", label: "점4분음표 (♩.)" },
    { value: "quarter", label: "4분음표 (♩)" },
    { value: "eighth", label: "8분음표 (♪)" }
  ];
  const UNIT_Q = { quarter: 1, "dotted-quarter": 1.5, eighth: 0.5 };
  const LABELS = { mode: "율명 대응", scale: "음계 틀", hwang: "황종 음높이", unit: "정간 하나",
                   lyrics: "가사를 곁줄에 옮기기", best: "가장 잘 맞음", perGak: "한 각", pickup: "못갖춘마디",
                   daegang: "대강", jangdan: "장단", instrument: "악기" };
  // 한 각에 드는 마디 수. ½은 마디가 정간으로 반씩 나뉠 때만 고를 수 있다.
  const PER_GAK = ["0.5", "1", "2", "4"];
  const PER_LABEL = { "0.5": "½마디", "1": "1마디", "2": "2마디", "4": "4마디" };
  // 못갖춘마디 — 기본은 짧은 첫 각(가곡 첫 각처럼 각별 정간 수로 적는다. 편집기의 #gakBeats 그대로).
  const PICKUP = [{ value: "short", label: "짧은 첫 각으로" }, { value: "pad", label: "앞을 쉼표로 채운 온 각으로" }];
  const PICKUP_HINT = {
    short: "첫 각을 못갖춘마디 길이만큼만 적습니다(각별 정간 수). 가곡의 첫 각처럼 짧은 각이 됩니다.",
    pad: "첫 각도 다른 각과 같은 길이로 두고, 모자란 앞을 쉼표로 채웁니다."
  };
  const DAEGANG_HINT = "비우면 편집기의 정간 수별 기본 대강을 씁니다. 숫자의 합이 한 각의 정간 수와 같아야 합니다(예: 3 3 3 3).";
  const INSTRUMENT_ALL = "all";

  function signed(n) { return n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0"; }

  // 가장 잘 맞는 틀 — 들어맞는 비율이 같으면 덜 옮기는(이조가 작은) 틀
  function bestScale(fits) {
    const better = function (a, b) {
      return a.fitRatio > b.fitRatio + 1e-9 ||
        (Math.abs(a.fitRatio - b.fitRatio) < 1e-9 && Math.abs(a.transpose) < Math.abs(b.transpose));
    };
    return fits.reduce(function (b, s, i) { return better(s, fits[b]) ? i : b; }, 0);
  }

  function scaleLabel(s) {
    return s.name + " — " + s.scale.join(" ") + " · " + Math.round(s.fitRatio * 1000) / 10 + "% · 반음 " + signed(s.transpose);
  }

  function unitHint(t, unit) {
    if (!t) return "";
    const n = t.beats * 4 / t.type / UNIT_Q[unit];
    const whole = Math.abs(n - Math.round(n)) < 1e-6;
    return t.beats + "/" + t.type + " 한 마디 = " + (whole ? Math.round(n) + "정간"
      : Math.round(n * 100) / 100 + "정간 · 남은 자리는 쉼표로 채웁니다.");
  }

  // 마디 하나의 정간 수(정간으로 안 떨어지면 소수) — 한 각 칸의 이름표와 ½ 가능 여부에 쓴다
  function measureCells(t, unit) { return t ? t.beats * 4 / t.type / UNIT_Q[unit] : 0; }
  function isWhole(n) { return Math.abs(n - Math.round(n)) < 1e-6; }

  // 한 각 칸의 항목 — '2마디 — 8정간'. ½은 반 마디가 정간으로 떨어질 때만 고를 수 있다.
  function perGakItems(t, unit) {
    const n = measureCells(t, unit);
    return PER_GAK.map(function (v) {
      const cells = n * Number(v);
      const can = v !== "0.5" || (isWhole(n) && isWhole(cells) && cells >= 1);
      return { value: v, disabled: !can,
               label: PER_LABEL[v] + (n ? " — " + (isWhole(cells) ? Math.round(cells) + "정간" : "정간으로 안 떨어짐") : "") };
    });
  }

  // 이 정간 수에 맞는 장단 — 정간 수·대강·기호가 같은 것은 한 항목(곡명을 함께, 편집기 장단 칸과 같은 묶음)
  function jangdanItems(beats, presets) {
    const map = new Map();
    (presets || []).filter(function (p) { return p.beats === beats; }).forEach(function (p) {
      const pattern = p.jangdan.split("|").map(function (c) { return c.trim(); }).join(" | ");
      const key = (p.daegang || "") + "\u0001" + pattern;
      if (!map.has(key)) map.set(key, { value: pattern, daegang: (p.daegang || "").trim(), names: [] });
      const name = p.group && p.group !== p.name ? p.group + " " + p.name : p.name;
      if (map.get(key).names.indexOf(name) < 0) map.get(key).names.push(name);
    });
    return Array.from(map.values()).map(function (it) {
      return { value: it.value, daegang: it.daegang, label: it.names.join(" · ") };
    });
  }

  // 한 줄 요약 — '8각 · 한 각 12정간 · 대강 3·3·3·3 · 장단 없음'
  function summaryText(doc) {
    const c = doc.controls, gaks = doc.parts[0].melody.split("\n").length;
    const dg = (c.daegang || "").split(",")[0].trim().split(/[\s,]+/).filter(Boolean).join("·");
    const inst = doc.parts[0].instrument;
    return gaks + "각 · 한 각 " + c.beats + "정간" + (c.gakBeats ? "(다른 길이: " + c.gakBeats + ")" : "") +
      " · 대강 " + (dg || "없음") + " · 장단 " + (doc.jangdan ? "있음" : "없음") +
      (inst && inst !== INSTRUMENT_ALL ? " · " + inst : "");
  }

  // 한 마디를 한 대강으로 묶을 때만 한 각의 대강 수를 적용한다.
  // 예전 문서의 마디 수와 사용자가 직접 정한 대강도 그대로 읽는다.
  function grouping(choice, info) {
    const unit = choice.unit || info.suggestedBeatUnit;
    const times = info.timeSigs || [];
    const longest = Math.max(1, ...times.map(t => Math.ceil(measureCells(t, unit) - 1e-6)));
    const max = Math.max(1, Math.floor(root.JGB_MXL_IMPORT_CORE.BEATS_MAX / longest));
    const saved = Number(choice.perGak);
    let bar = choice.bar;
    if (!["gak", "daegang", "half", "custom"].includes(bar)) {
      if (saved === 0.5) bar = "half";
      else if (saved === 1 || (!saved && (choice.daegang || choice.jangdan))) bar = "gak";
      else bar = saved > 1 ? "custom" : "daegang";
    }
    const n = measureCells(times[0], unit);
    const half = n >= 2 && isWhole(n / 2);
    if ((bar === "half" && !half) || (max < 2 && bar !== "half")) bar = "gak";
    const count = Math.min(max, Number.isInteger(saved) && saved >= 2 ? saved : 4);
    return { bar, max, half, count, per: bar === "half" ? 0.5 : bar === "gak" ? 1 : count };
  }

  // 고른 값 + 분석 결과 → convert opts. 틀은 이름으로 기억한다(음을 넣을 때마다 목록이 다시 짜인다).
  // 사람이 아직 안 고른 값(null)은 분석이 권하는 값을 쓴다 — 가져오기 화면이 파일을 열 때 고르는 그 값.
  function resolve(choice, info) {
    const fits = info.scaleFits, group = grouping(choice, info);
    const named = choice.scale == null ? -1 : fits.findIndex(function (s) { return s.name === choice.scale; });
    const si = named >= 0 ? named : bestScale(fits);
    return {
      scaleIndex: si,
      opts: {
        pitchMode: choice.mode || "scale",
        scale: fits[si].scale,
        hwangMidi: Number(choice.hwang || info.suggestedHwangMidi),
        beatUnit: choice.unit || info.suggestedBeatUnit,
        lyricsToGyeotjul: choice.lyrics !== false,
        measuresPerGak: group.per,
        barMode: group.bar,
        pickupMode: choice.pickupMode === "pad" ? "pad" : "short",
        daegang: choice.daegang || "",
        jangdan: choice.jangdan || "",
        instrument: choice.instrument || INSTRUMENT_ALL
      }
    };
  }

  const api = { MODES: MODES, MODE_HINT: MODE_HINT, HWANG: HWANG, HWANG_HINT: HWANG_HINT, UNITS: UNITS,
                LABELS: LABELS, signed: signed, bestScale: bestScale, scaleLabel: scaleLabel,
                unitHint: unitHint, grouping: grouping, resolve: resolve, PICKUP: PICKUP, PICKUP_HINT: PICKUP_HINT,
                DAEGANG_HINT: DAEGANG_HINT, INSTRUMENT_ALL: INSTRUMENT_ALL, measureCells: measureCells,
                perGakItems: perGakItems, jangdanItems: jangdanItems, summaryText: summaryText };
  root.JGB_MXL_OPTIONS = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
