// 오선보 가져오기 ② — 음높이(midi) → 율명(한글).
//
// 정간보 데이터의 정본은 **한글 율명**이다(한자는 그리는 단계의 표기). 이름·옥타브 앞머리는
// app.js의 SCALE·OCT_ROWS(octPrefix)·SPECIAL_NOTES와 **같은 표**를 옮겨 둔 것이다 — 이 파일은
// app.js 없이 따로 실리는 페이지(staff-import.html)에서도 돌아야 해서 표를 한 벌 더 둔다.
// 두 벌이 어긋나지 않는지는 tools/check-mxl-import.mjs가 app.js에서 떼어 와 대조한다.
//
// 두 갈래(사용자가 고른다):
//   absolute — 이조 없이 '황 = hwangMidi'로 음마다 12율명. 앱의 #hwangPitch(E♭4=63 · C4=60)와 같은 정의.
//   scale    — 5음 틀(조 프리셋)을 골라 곡의 음 집합이 가장 많이 들어맞는 이조량을 찾아 그 틀에 앉힌다.
//              틀 밖의 음은 가장 가까운 틀 음으로 적고 경고한다. '단소로 불 수 있는 정간보'를 얻는 길.
(function (root) {
  "use strict";

  const SCALE = ["황", "대", "태", "협", "고", "중", "유", "임", "이", "남", "무", "응"];
  const OCT_PREFIX = { "-2": "하배", "-1": "배", "0": "", "1": "청", "2": "중청" };
  const SPECIAL = { "-3:임": "하하배임" };   // app.js SPECIAL_NOTES — 유니코드 한자가 없는 특수 율명
  const REL_MIN = -24, REL_MAX = 35;          // 하배황 ~ 중청응
  // 조 프리셋 — app.js JO_PRESETS와 같은 틀(검사가 대조한다). 순서 = UI에 보이는 순서.
  const SCALES = [
    { id: "hwang-pyeong",   name: "황종 평조",   notes: ["황", "태", "중", "임", "남"] },
    { id: "hwang-gyemyeon", name: "황종 계면조", notes: ["황", "협", "중", "임", "무"] },
    { id: "jung-pyeong",    name: "중려 평조",   notes: ["중", "임", "무", "황", "태"] }
  ];

  function mod12(n) { return ((n % 12) + 12) % 12; }

  // 황에서 rel 반음 떨어진 율명. 적을 수 없는 높이면 null.
  function yulName(rel) {
    const base = SCALE[mod12(rel)];
    const oct = Math.floor(rel / 12);
    if (SPECIAL[oct + ":" + base]) return SPECIAL[oct + ":" + base];
    const pre = OCT_PREFIX[String(oct)];
    return pre == null ? null : pre + base;
  }
  function writable(rel) { return yulName(rel) != null; }

  // 적을 수 없는 높이는 옥타브로 접어 범위 안에 넣는다(음이름은 그대로) — 부르는 쪽이 경고한다
  function foldRel(rel) {
    let r = rel;
    while (!writable(r) && r > REL_MAX) r -= 12;
    while (!writable(r) && r < REL_MIN) r += 12;
    return r;
  }

  function pcsOf(notes) {
    return notes.map(function (n) { return SCALE.indexOf(n); }).filter(function (i) { return i >= 0; });
  }

  // 곡의 음(midi 목록)에 틀을 12가지 이조로 대 보고 가장 많이 담는 것을 고른다
  // (app.js scaleNotes가 평조 꼴을 12율에 앉혀 보는 것과 같은 발상). 같으면 이조가 작은 쪽.
  //   → { shift(0~11, 반음 — 원래 음 + shift - hwang = 황에서의 거리), fit, fitRatio }
  function bestShift(midis, scaleNotes, hwang) {
    const inSet = {};
    pcsOf(scaleNotes).forEach(function (p) { inSet[p] = true; });
    let best = null;
    for (let s = 0; s < 12; s++) {
      let fit = 0;
      midis.forEach(function (m) { if (inSet[mod12(m + s - hwang)]) fit++; });
      const size = Math.min(s, 12 - s);
      if (!best || fit > best.fit || (fit === best.fit && size < best.size)) best = { shift: s, fit: fit, size: size };
    }
    return { shift: best.shift, fit: best.fit, fitRatio: midis.length ? best.fit / midis.length : 1 };
  }

  // 틀 안의 가장 가까운 음(rel). 같은 거리면 아래 음.
  function snapRel(rel, inSet) {
    for (let d = 0; d <= 6; d++) {
      if (inSet[mod12(rel - d)]) return rel - d;
      if (inSet[mod12(rel + d)]) return rel + d;
    }
    return rel;
  }

  // 옥타브 고르기 — **가장 낮은 음이 틀의 첫 음(중성)부터 한 옥타브 안에** 오게.
  // 황종 평조면 가장 낮은 음이 황~응 사이, 중려 평조(단소 틀)면 중~청고 사이에 선다.
  // 다만 그러면 높은 음이 적을 수 있는 음역(중청응)을 넘는 곡(음역이 넓은 합주)은 **음역 안에 드는
  // 음이 가장 많은 옥타브**를 먼저 고르고, 그중 위 규칙에 가장 가까운 것을 쓴다.
  function octaveFor(rels, anchor) {
    const minRel = rels.length ? Math.min.apply(null, rels) : 0;
    const ideal = Math.ceil((anchor - minRel) / 12) * 12;
    let best = null;
    for (let k = -5; k <= 5; k++) {
      const oct = ideal + k * 12;
      const fit = rels.filter(function (r) { return writable(r + oct); }).length;
      if (!best || fit > best.fit || (fit === best.fit && Math.abs(k) < Math.abs(best.k))) best = { oct: oct, fit: fit, k: k };
    }
    return best.oct;
  }

  // 변환 계획 — 음 하나를 율명으로 바꾸는 함수와 분석 정보를 함께 준다.
  //   opts = { pitchMode, scale, hwangMidi }
  function makePlan(midis, opts) {
    const hwang = opts.hwangMidi || 63;
    if (opts.pitchMode !== "scale") {
      return { mode: "absolute", hwang: hwang, transpose: 0, scale: null,
               map: function (m) { return mapRel(m - hwang, false); } };
    }
    const notes = opts.scale && opts.scale.length ? opts.scale : SCALES[0].notes;
    const inSet = {};
    pcsOf(notes).forEach(function (p) { inSet[p] = true; });
    const bs = bestShift(midis, notes, hwang);
    const rels = midis.map(function (m) { return snapRel(m + bs.shift - hwang, inSet); });
    const oct = octaveFor(rels, SCALE.indexOf(notes[0]));
    const shift = bs.shift + oct;
    return { mode: "scale", hwang: hwang, transpose: shift, scale: notes, fitRatio: bs.fitRatio,
             map: function (m) {
               const raw = m + shift - hwang;
               const snapped = snapRel(raw, inSet);
               return mapRel(snapped, snapped !== raw);
             } };
  }

  // rel → { name, rel, snapped, folded }
  function mapRel(rel, snapped) {
    const f = foldRel(rel);
    return { name: yulName(f), rel: f, snapped: snapped, folded: f !== rel };
  }

  // 분석용 — 틀마다 이조량·들어맞는 비율
  function scaleFits(midis, hwang) {
    return SCALES.map(function (s) {
      const p = makePlan(midis, { pitchMode: "scale", scale: s.notes, hwangMidi: hwang });
      return { id: s.id, name: s.name, scale: s.notes.slice(), transpose: p.transpose, fitRatio: p.fitRatio };
    });
  }

  // 틀이 조 프리셋 하나와 같으면 그 id(문서의 joPreset에 적는다)
  function presetIdOf(notes) {
    const key = pcsOf(notes || []).sort().join(",");
    const hit = SCALES.find(function (s) { return pcsOf(s.notes).sort().join(",") === key; });
    return hit ? hit.id : null;
  }

  const api = { SCALE: SCALE, SCALES: SCALES, OCT_PREFIX: OCT_PREFIX, SPECIAL: SPECIAL,
                yulName: yulName, makePlan: makePlan, scaleFits: scaleFits, presetIdOf: presetIdOf,
                bestShift: bestShift };
  root.JGB_MXL_PITCH = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
