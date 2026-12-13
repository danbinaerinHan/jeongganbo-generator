// 오선보 입력 — 마디 명령(JGB_SI_MEASURES). 순수한 셈이다(DOM 없음 · Node 검사가 그대로 부른다).
// js/staff-input-cursor.js 다음, js/staff-input-keys.js 앞에 싣는다.
//
// 악보는 '마디의 목록'이 아니라 '음표 한 줄'이다(마디는 layout이 나눈다). 그래서 마디 명령은
// 둘로 갈린다:
//   · 내용 뒤의 빈 마디 — 문서의 마디 수(doc.measureCount)만 늘리고 줄인다. 음표는 그대로다.
//   · 내용이 든 마디 — 그 마디의 음표를 넣고 뺀다(끼워 넣기 = 온 마디 쉼표, 지우기 = 그 마디 음표).
//     마디선을 넘어 이어진 음(붙임줄로 갈린 음)이 걸리면 깨끗이 못 하므로 하지 않고 까닭을 알린다.
// 빈 마디로 가기: 맨 뒤 빈자리에서 → 또는 빈 마디를 누르면 그 마디 머리로 건너뛴다(state.gap).
// 거기서 적으면 사이가 쉼표로 채워진다(commands.gapRests) — 적지 않고 떠나면 아무것도 안 바뀐다.
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL, LY = root.JGB_SI_LAYOUT, C = root.JGB_SI_COMMANDS, CU = root.JGB_SI_CURSOR;
  const MAX_MEASURES = 999;

  function events(s) { return s.doc.parts[s.part].events; }
  function content(s) { return LY.contentOf(s.doc, s.part); }
  // 지금 보이는 마디 수 — 문서의 마디 수와 내용 중 큰 쪽
  function shownCount(s) { return Math.max(1, s.doc.measureCount || 0, content(s).measures); }

  // 마디마다 그 안의 조각들(layout 그대로)
  function measuresOf(s) { return LY.layoutPart(s.doc, s.part); }
  function measureOfEvent(ms, idx) {
    for (let mi = 0; mi < ms.length; mi++) {
      if (ms[mi].some(function (it) { return it.src === idx; })) return mi;
    }
    return -1;
  }

  // 커서가 선 마디 — 음표 위면 그 음표의 첫 조각이 든 마디, 맨 뒤면 다음 음이 들어갈 마디
  function cursorMeasure(s) {
    const n = events(s).length;
    if (s.cursor < n) return Math.max(0, measureOfEvent(measuresOf(s), s.cursor));
    const end = content(s).end + (s.gap || 0);
    return LY.measureAt(s.doc, end);
  }

  function withCount(s, count, msg) {
    const c = Math.max(1, Math.min(MAX_MEASURES, count));
    return C.commit(s, M.setMeta(s.doc, { measureCount: c }), s.cursor, msg);
  }

  // 끝에 마디 n개를 더한다
  function addMeasures(s, n) {
    const k = Math.max(1, Math.min(MAX_MEASURES, Number(n) || 1));
    if (shownCount(s) >= MAX_MEASURES) return C.say(s, "마디는 " + MAX_MEASURES + "개까지입니다.");
    return withCount(s, shownCount(s) + k, k + "마디를 더했습니다.");
  }

  // 마디 수를 정한다 — 내용보다 적게는 못 줄인다(지울 마디는 [마디 지우기]로)
  function setMeasureCount(s, n) {
    const want = Math.round(Number(n));
    if (!(want >= 1)) return C.say(s, "마디 수는 1 이상입니다.");
    const used = content(s).measures;
    if (want < used) return withCount(s, used, "음표가 " + used + "마디까지 있어 그보다 줄이지 않았습니다.");
    return withCount(s, want, "");
  }

  // 마디 머리에 선 음표 자리 — 앞 마디에서 이어 온 조각으로 시작하면 -1
  function headIndex(ms, mi) {
    const first = ms[mi] && ms[mi][0];
    if (!first || first.virtual || first.src < 0) return -1;
    return first.id.indexOf("-") < 0 ? first.src : -1;
  }

  function restsOf(doc, ticks, p, at) {
    let d = doc, i = at;
    (LY.decompose(ticks, M.SPLIT_VALUES) || []).forEach(function (v) {
      const made = M.makeEvent(d, { rest: true, filler: true, dur: v.type, dots: v.dots });
      d = M.insertEvent(made.doc, p, i, made.ev);
      i += 1;
    });
    return d;
  }

  // 커서 마디 앞에 빈 마디 하나(온 마디 쉼표)를 끼운다
  function insertMeasure(s) {
    const mi = cursorMeasure(s);
    if (mi >= content(s).measures) return addMeasures(s, 1);   // 뒤쪽 빈 마디 — 마디 수만 늘린다
    const ms = measuresOf(s);
    const at = headIndex(ms, mi);
    if (at < 0) return C.say(s, "이 마디는 앞 마디에서 붙임줄로 이어진 음으로 시작해 앞에 마디를 끼울 수 없습니다.");
    const doc = restsOf(s.doc, M.measureLen(s.doc), s.part, at);
    const grown = s.doc.measureCount ? M.setMeta(doc, { measureCount: Math.min(MAX_MEASURES, shownCount(s) + 1) }) : doc;
    return C.commit(s, grown, at, (mi + 1) + "번째 마디 앞에 빈 마디를 끼웠습니다.");
  }

  // 커서 마디를 지운다 — 빈 마디면 마디 수를 줄이고, 음표가 든 마디면 그 음표를 지운다
  function deleteMeasure(s) {
    const mi = cursorMeasure(s);
    const used = content(s).measures;
    if (mi >= used) {
      if (shownCount(s) <= Math.max(1, used)) return C.say(s, "더 지울 빈 마디가 없습니다.");
      return withCount(s, shownCount(s) - 1, "빈 마디 하나를 지웠습니다.");
    }
    const ms = measuresOf(s);
    const idxs = [];
    let crossing = false;
    ms[mi].forEach(function (it) {
      if (it.src < 0) return;
      if (idxs.indexOf(it.src) < 0) idxs.push(it.src);
      ms.forEach(function (m, k) {
        if (k !== mi && m.some(function (o) { return o.src === it.src; })) crossing = true;
      });
    });
    if (crossing) return C.say(s, "붙임줄로 앞뒤 마디에 걸친 음이 있어 지우지 않았습니다. 그 음을 먼저 줄이거나 지우십시오.");
    const keep = events(s).filter(function (_, i) { return idxs.indexOf(i) < 0; });
    const patch = { measureCount: s.doc.measureCount ? Math.max(1, shownCount(s) - 1) : 0 };
    const doc = M.setMeta(M.setPart(s.doc, s.part, { events: keep }), patch);
    const cur = Math.min(idxs.length ? Math.min.apply(null, idxs) : s.cursor, keep.length);
    return C.commit(s, doc, cur, (mi + 1) + "번째 마디를 지웠습니다.");
  }

  // 빈 마디로 가기 — 맨 뒤 빈자리에서 mi번째 마디 머리로 건너뛴다(내용 뒤의 마디만)
  function gotoMeasure(s, mi) {
    const c = content(s);
    const start = M.measureStart(s.doc, mi);
    if (mi >= shownCount(s) || start < c.end) return s;
    return Object.assign({}, s, { cursor: events(s).length, gap: start - c.end, msg: "" });
  }

  function step(s, d) { return s.mode === "cursor" ? CU.cMove(s, d) : C.moveCursor(s, d); }

  // → — 맨 뒤 빈자리에서는 다음 마디 머리로 건너뛴다(빈 마디를 지나 적을 자리를 고른다)
  function mRight(s) {
    if (s.cursor < events(s).length) return step(s, 1);
    const mi = cursorMeasure(s) + 1;
    if (mi >= shownCount(s)) return C.say(s, "마지막 마디입니다. M으로 마디를 더할 수 있습니다.");
    return gotoMeasure(s, mi);
  }

  // ← — 건너뛴 자리에서는 한 마디씩 돌아온다(내용 바로 뒤까지)
  function mLeft(s) {
    if (!s.gap) return step(s, -1);
    const mi = cursorMeasure(s) - 1;
    const c = content(s);
    if (mi < 0 || M.measureStart(s.doc, mi) <= c.end) return Object.assign({}, s, { gap: 0, msg: "" });
    return gotoMeasure(s, mi);
  }

  root.JGB_SI_MEASURES = {
    shownCount: shownCount, cursorMeasure: cursorMeasure, addMeasures: addMeasures, setMeasureCount: setMeasureCount,
    insertMeasure: insertMeasure, deleteMeasure: deleteMeasure, gotoMeasure: gotoMeasure,
    mRight: mRight, mLeft: mLeft, MAX_MEASURES: MAX_MEASURES
  };
})(typeof window !== "undefined" ? window : globalThis);
