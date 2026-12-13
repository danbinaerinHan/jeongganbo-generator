// 오선보 입력 — 한 줄로 든 음표를 마디로 앉히는 셈(js/staff-input-model.js 다음에 싣는다).
//
// 규칙 넷:
//  ① 마디를 넘는 음은 그 자리에서 갈라 붙임줄로 잇는다(쉼표는 잇지 않고 그냥 가른다).
//     갈린 조각의 길이는 SPLIT_VALUES로 적을 수 있는 값으로 다시 나눈다.
//  ② 셋잇단은 '묶음'(같은 꼴 셋 = 그 꼴 둘의 길이)으로 다룬다. 묶음이 덜 찼으면 셋잇단 쉼표로
//     채워 보이고, 묶음은 마디를 넘지 않는다 — 넘칠 자리면 앞을 쉼표로 채우고 다음 마디로 간다.
//  ③ 마지막 마디의 빈자리는 쉼표로 채운다. 음이 하나도 없으면 온마디 쉼표 한 마디.
//     문서의 마디 수(doc.measureCount)가 내용보다 많으면 뒤를 빈 마디(온마디 쉼표)로 늘린다.
//  ④ 채워 넣은 쉼표는 모형에 없다(virtual) — 고를 수도 지울 수도 없고 저장되지도 않는다.
// 조각의 id는 첫 조각이 음표 id 그대로, 뒤 조각은 "-2"·"-3"을 붙인다(그림에서 짚을 때 쓴다).
(function (root) {
  "use strict";
  const M = root.JGB_SI_MODEL;
  const TRIP_VALUES = M.DUR_ORDER.slice().reverse().map(function (d) {
    return { t: M.DURS[d] * 2 / 3, type: d, dots: 0 };
  });

  function decompose(ticks, table) {
    const out = [];
    let rem = ticks;
    table.forEach(function (v) {
      while (rem >= v.t) { out.push(v); rem -= v.t; }
    });
    return rem === 0 ? out : null;
  }

  // 셋잇단 묶음 짓기 — 같은 묶음에 들 수 있는 동안 잇달아 담는다
  function groupUnits(events) {
    const units = [];
    let i = 0;
    while (i < events.length) {
      if (!events[i].tuplet) { units.push({ kind: "single", idx: i }); i++; continue; }
      const target = 2 * M.DURS[events[i].dur];
      const idxs = [];
      let sum = 0;
      while (i < events.length && events[i].tuplet && sum + M.evTicks(events[i]) <= target) {
        sum += M.evTicks(events[i]); idxs.push(i); i++;
      }
      units.push({ kind: "tuplet", idxs: idxs, target: target, fill: target - sum });
    }
    return units;
  }

  // lenAt(mi) = mi번째 마디 길이. b.L은 지금 채우는 마디의 길이다.
  function newBuilder(lenAt, p) { return { lenAt: lenAt, L: lenAt(0), p: p, measures: [[]], pos: 0, vrest: 0 }; }

  function push(b, item) {
    b.measures[b.measures.length - 1].push(Object.assign({ off: b.pos }, item));
    b.pos += item.ticks;
    if (b.pos >= b.L) { b.measures.push([]); b.pos = 0; b.L = b.lenAt(b.measures.length - 1); }
  }

  function restItem(b, v, tuplet) {
    b.vrest += 1;
    return { id: "p" + b.p + "v" + b.vrest, src: -1, rest: true, ticks: v.t, type: v.type, dots: v.dots,
             tuplet: tuplet || null, tieStart: false, tieStop: false, lyric: "", virtual: true };
  }

  function fillRest(b, amount) {
    if (amount <= 0) return;
    (decompose(amount, M.SPLIT_VALUES) || []).forEach(function (v) { push(b, restItem(b, v)); });
  }

  function pieceOf(ev, idx, k, v, ties) {
    return {
      id: k === 0 ? ev.id : ev.id + "-" + (k + 1), src: idx, rest: !!ev.rest,
      step: ev.step, alter: ev.alter, octave: ev.octave, ticks: v.t, type: v.type, dots: v.dots,
      tuplet: null, tieStart: ties.start, tieStop: ties.stop, lyric: k === 0 ? (ev.lyric || "") : "",
      virtual: false
    };
  }

  function tieFlags(events, idx, ev) {
    const prev = events[idx - 1];
    return {
      tin: !ev.rest && !!prev && !!prev.tie && M.samePitch(prev, ev),
      tout: !ev.rest && !!ev.tie && M.samePitch(ev, events[idx + 1])
    };
  }

  // 낱 음표 하나 — 마디 안에 들면 제 꼴 그대로, 넘치면 갈라 붙임줄로 잇는다
  function placeSingle(b, events, idx, ev) {
    const tf = tieFlags(events, idx, ev);
    const total = M.evTicks(ev);
    let values;
    if (total <= b.L - b.pos) values = [{ t: total, type: ev.dur, dots: ev.dots ? 1 : 0, room: false }];
    else values = splitAcross(b, total);
    values.forEach(function (v, k) {
      const last = k === values.length - 1;
      push(b, pieceOf(ev, idx, k, v, {
        stop: !ev.rest && (k > 0 || tf.tin), start: !ev.rest && (!last || tf.tout)
      }));
    });
  }

  // 마디 경계에서 갈랐을 때의 조각 길이들(앞에서부터). 쓰는 동안 자리를 미리 셈해 둔다.
  function splitAcross(b, total) {
    const out = [];
    let rem = total, pos = b.pos, mi = b.measures.length - 1, L = b.L;
    while (rem > 0) {
      const take = Math.min(rem, L - pos);
      (decompose(take, M.SPLIT_VALUES) || []).forEach(function (v) { out.push(v); });
      rem -= take;
      pos += take;
      if (pos >= L) { pos = 0; mi += 1; L = b.lenAt(mi); }
    }
    return out;
  }

  function placeTuplet(b, events, u) {
    if (u.target > b.L - b.pos && u.target <= b.lenAt(b.measures.length)) fillRest(b, b.L - b.pos);
    if (u.target > b.L - b.pos) {   // 한 마디에 안 드는 셋잇단 — 보통 음표로 적는다(입력 단계에서 막는다)
      u.idxs.forEach(function (i) { placeSingle(b, events, i, Object.assign({}, events[i], { tuplet: false })); });
      return;
    }
    const group = "t" + events[u.idxs[0]].id;
    const fills = decompose(u.fill, TRIP_VALUES) || [];
    const n = u.idxs.length + fills.length;
    u.idxs.forEach(function (i, k) {
      const ev = events[i];
      const tf = tieFlags(events, i, ev);
      const item = pieceOf(ev, i, 0, { t: M.evTicks(ev), type: ev.dur, dots: 0 },
                           { stop: tf.tin, start: tf.tout });
      push(b, Object.assign(item, { tuplet: { group: group, start: k === 0, stop: k === n - 1 } }));
    });
    fills.forEach(function (v, k) {
      const at = u.idxs.length + k;
      push(b, restItem(b, v, { group: group, start: at === 0, stop: at === n - 1 }));
    });
  }

  function finish(b, want) {
    if (b.pos > 0) fillRest(b, b.L - b.pos);
    const ms = b.measures.filter(function (m) { return m.length > 0; });
    const out = ms.slice();
    for (let k = out.length; k < Math.max(1, want || 0); k++) out.push([measureRest(b.lenAt(k), b.p, k + 1)]);
    return out;
  }

  function measureRest(L, p, n) {
    return { id: "p" + p + "mr" + n, src: -1, rest: true, ticks: L, type: "whole", dots: 0, tuplet: null,
             tieStart: false, tieStop: false, lyric: "", virtual: true, measureRest: true, off: 0 };
  }

  function build(doc, p) {
    const events = doc.parts[p].events;
    const b = newBuilder(function () { return M.measureLen(doc); }, p);
    groupUnits(events).forEach(function (u) {
      if (u.kind === "tuplet") placeTuplet(b, events, u);
      else placeSingle(b, events, u.idx, events[u.idx]);
    });
    return b;
  }

  function layoutPart(doc, p) { return finish(build(doc, p), doc.measureCount); }

  // 내용이 차지한 자리 — { measures: 내용 마디 수, end: 내용이 끝나는 틱(채워 넣은 뒤쪽 쉼표는 빼고) }.
  // 셋잇단을 채운 쉼표는 내용으로 친다(그 뒤에 이어 적으면 그 쉼표 뒤에 놓이므로).
  function contentOf(doc, p) {
    const b = build(doc, p);
    if (b.pos > 0) fillRest(b, b.L - b.pos);
    let end = 0;
    b.measures.forEach(function (m, mi) {
      m.forEach(function (it) {
        if (!it.virtual || it.tuplet) end = Math.max(end, M.measureStart(doc, mi) + it.off + it.ticks);
      });
    });
    const used = b.measures.filter(function (m) { return m.length > 0; }).length;
    return { measures: end > 0 ? used : 0, end: end };
  }

  // 틱 → 그 자리가 든 마디 번호(0부터)
  function measureAt(doc, tick) {
    let mi = 0;
    while (M.measureStart(doc, mi + 1) <= tick) mi++;
    return mi;
  }

  // 악보 전체 — 성부마다 마디 수가 다르면 짧은 쪽을 온마디 쉼표로 늘려 맞춘다
  function layoutScore(doc) {
    const per = doc.parts.map(function (_, p) { return layoutPart(doc, p); });
    const count = Math.max.apply(null, per.map(function (ms) { return ms.length; }));
    return per.map(function (ms, p) {
      const extra = [];
      for (let k = ms.length; k < count; k++) extra.push([measureRest(M.measureLen(doc), p, k + 1)]);
      return ms.concat(extra);
    });
  }

  // 음표 → 그 음표가 갈린 조각들의 id
  function pieceIds(measures) {
    const map = {};
    measures.forEach(function (m) {
      m.forEach(function (it) {
        if (it.src >= 0) map[it.src] = (map[it.src] || []).concat([it.id]);
      });
    });
    return map;
  }

  root.JGB_SI_LAYOUT = {
    decompose: decompose, groupUnits: groupUnits, layoutPart: layoutPart, layoutScore: layoutScore,
    pieceIds: pieceIds, TRIP_VALUES: TRIP_VALUES, contentOf: contentOf, measureAt: measureAt
  };
})(typeof window !== "undefined" ? window : globalThis);
