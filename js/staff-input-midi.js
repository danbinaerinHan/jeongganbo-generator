// 오선보 입력 — MIDI 건반(선택 사항). 건반을 누르면 커서가 그 음높이를 짚고, 누른 채(또는
// 누른 뒤) 숫자키를 치면 그 음높이로 들어간다.
//
// 권한은 [MIDI 건반]을 눌렀을 때에만 묻는다 — 페이지를 열자마자 묻지 않는다. 브라우저가 지원하지
// 않거나 거절되면 조용히 물러나고, 단추 옆 한 줄로만 알린다(입력은 자판으로 그대로 된다).
(function (root) {
  "use strict";

  // onNote(midi) — 건반을 누를 때마다 불린다. 돌려주는 값: 연결 결과를 알리는 Promise<문구>
  function connect(onNote) {
    const nav = root.navigator;
    if (!nav || typeof nav.requestMIDIAccess !== "function") {
      return Promise.resolve("이 브라우저는 MIDI 건반을 지원하지 않습니다.");
    }
    return nav.requestMIDIAccess({ sysex: false }).then(function (access) {
      const listen = function () {
        access.inputs.forEach(function (input) { input.onmidimessage = function (e) { handle(e.data, onNote); }; });
      };
      listen();
      access.onstatechange = listen;   // 나중에 꽂은 건반도 받는다
      return access.inputs.size ? "MIDI 건반이 연결되었습니다." : "연결된 MIDI 건반이 없습니다. 꽂으면 바로 받습니다.";
    }).catch(function () {
      return "MIDI 건반을 쓸 수 없습니다(권한이 없거나 막혀 있습니다).";
    });
  }

  // 누름(note on, 세기 > 0)만 본다 — 뗌은 쓸 일이 없다(짚은 음높이는 뗀 뒤에도 남는다)
  function handle(data, onNote) {
    if (!data || data.length < 3) return;
    const kind = data[0] & 0xf0;
    if (kind === 0x90 && data[2] > 0) onNote(data[1]);
  }

  root.JGB_SI_MIDI = { connect: connect, handle: handle };
})(typeof window !== "undefined" ? window : globalThis);
