// 우물사이 판본의 양금 선율을 해당 공연·녹음에만 덧붙인다.
// 같은 제목의 악보를 양금 없는 편성도 쓰므로 원본 문서는 바꾸지 않는다.
(function (root) {
  "use strict";
  const cheon = "YYGyC1qnr78";
  const players = {
    [cheon]: "조유회", "ENJZ7n-1xXA": "조유회", "0HeRuk1vk0c": "조유회", "TVgonc_yATI": "정지영"
  };
  function addPart(doc, title, performance) {
    if (doc.parts.some(p => p.instrument === "양금" || p.name === "양금")) return doc;
    const key = title === "현악도드리" ? "웃도드리" : title.replace(/^영산회상 /, "현악영산회상 ");
    const variant = root.YANGGEUM_CUES?.stems[performance]?.name === key && root.YANGGEUM_EXTRA?.variants[performance];
    const melody = variant || root.YANGGEUM_SCORES?.[key];
    if (!melody) return doc;
    const rows = melody.split("\n");
    // 6정간 구절. 음원용 악보는 자체 시간 대응표에서 순서를 바꾼다.
    if (performance === cheon) {
      if (key === "천년만세 양청도드리") rows.splice(59, 0, ...rows.splice(63, 1));
      if (key === "천년만세 우조가락도드리") rows.splice(18, 0, ...rows.splice(26, 1));
    }
    const beats = root.JGB_LISTEN_SYNC.gakBeatsOf(doc);
    if (beats.length !== rows.length || rows.some((line, i) => line.split("|").length !== beats[i])) {
      console.warn("양금 악보의 각 길이를 확인해 주세요.", title);
      return doc;
    }
    const id = 1 + Math.max(0, ...doc.parts.map(p => Number(p.id) || 0));
    return { ...doc, parts: [...doc.parts, {
      id, name: "양금", instrument: "양금", abbr: "", muted: false, melody: rows.join("\n"),
      lyrics: "", cellStyles: {}
    }] };
  }
  // Only the local collection contains these stems. A missing supplement must
  // leave the original song list and the published streaming service usable.
  async function localCollection() {
    await Promise.all([import("../시안/양금-악보.js"), import("../시안/양금-총보.js"),
      import("../시안/양금-정렬.js")]);
    const { scores, timings } = root.YANGGEUM_EXTRA;
    function attach(song) {
      if (!song.tracks.includes("양금")) return song;
      const timing = timings[song.num];
      if (!song.score && timing && Math.abs(timing.duration - song.duration) < .1 &&
          timing.name === song.omr.replace(/^영산회상 /, "현악영산회상 ")) {
        root.JGB_LISTEN_TIMING[song.num] = timing;
        return { ...song, score: timing.name, supplement: scores[timing.name] };
      }
      return song;
    }
    function photos(rows) {
      for (const row of rows) {
        if (!row.tracks.includes("양금")) continue;
        const extra = !row.score && scores[timings[row.num]?.name];
        if (extra) {
          row.score = extra.controls.title;
          row.show = extra.parts.map(p => p.instrument).reverse().filter(name => row.tracks.includes(name));
        }
        if (root.YANGGEUM_SCORES[row.score] && !row.show.includes("양금")) row.show.unshift("양금");
      }
    }
    return { attach, photos };
  }
  // Invert the measured attack times on a short stretch of the original
  // timeline. Every change is < 0.27 cell and all gak boundaries stay fixed.
  function atBeat(pos, changes) {
    const time = i => i + (changes[i] || 0);
    let k = Math.floor(pos);
    if (pos < time(k)) k--;
    else if (pos >= time(k+1)) k++;
    return k + (pos-time(k))/(time(k+1)-time(k));
  }
  // The performance and the recording have different tempos. Transfer a
  // musical location, never the video's time in seconds.
  function recordingAt(title, gak, video) {
    if (video === cheon && title === "천년만세 우조가락도드리") {
      if (gak === 18) gak = 26;
      else if (gak > 18 && gak <= 26) gak--;
    }
    for (const [num, take] of Object.entries(root.YANGGEUM_CUES.stems)) {
      if (take.name === title && gak >= take.range[0] && gak < take.range[1]) {
        return { num, gak };
      }
    }
    return null;
  }
  function timeAtGak(gak, anchors, beats) {
    if (!Number.isInteger(gak) || gak < 0 || gak >= beats.length) return null;
    const starts = root.JGB_LISTEN_SYNC.gakStarts(beats);
    const beat = a => starts[a.gak] + (a.cell || 0);
    for (let i = 1; i < anchors.length; i++) {
      const left = anchors[i-1], right = anchors[i];
      if (left.end || starts[gak] < beat(left) || starts[gak] >= beat(right)) continue;
      const f = (starts[gak]-beat(left))/(beat(right)-beat(left));
      return left.t + f*(right.t-left.t);
    }
    return null;
  }
  // The displayed edition includes a part the previously published sheet
  // lacks. Use the editor's own document fragment, never an audio URL.
  async function editorLink(frame) {
    const url = new URL(await frame.contentWindow.jgbShareLink());
    url.search = "";
    return url.href;
  }
  root.JGB_YANGGEUM = { addPart, players, localCollection, atBeat, editorLink, recordingAt, timeAtGak };
})(window);
