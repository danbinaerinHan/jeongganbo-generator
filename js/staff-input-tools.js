// 입력 팔레트와 건반. 음표 꼬리·쉼표·임시표는 편집기의 Bravura 윤곽선을 쓴다.
(function (root) {
  "use strict";
  const G = root.JGB_STAFF_GLYPHS, K = root.JGB_SI_KEYS;
  const paths = {
    folder: "M3 19V5h7l2 3h9v11z M3 10h18",
    save: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
    right: "M4 12h16m-6-6 6 6-6 6", left: "M20 12H4m6-6-6 6 6 6", down: "M6 9l6 6 6-6",
    undo: "M8 4 3 9l5 5M3 9h12a5 5 0 1 1 0 10h-4", redo: "M16 4l5 5-5 5m5-5H9a5 5 0 0 0 0 10h4",
    keys: "M2 5h20v14H2zM5 9h.5m4 0h.5m4 0h.5m4 0h.5M5 12h.5m4 0h.5m4 0h.5m4 0h.5M8 15h8",
    add: "M12 4v16M4 12h16", close: "M5 5l14 14M5 19 19 5",
    erase: "M2 12l6-7h14v14H8zM12 9l6 6m0-6-6 6",
    lyrics: "M3 5h12M3 10h9M3 15h5M18 16V4l4 2M18 16a3.5 2.5 0 1 1-7 1 3.5 2.5 0 1 1 7-1",
    tie: "M2 10q10 10 20 0Q12 17 2 10Z", insert: "M4 4v16m5-8h12m-6-6v12",
    piano: "M2 4h20v16H2zM7 4v16m5-16v16m5-16v16M6 4v9h2V4m8 0v9h2V4",
    sound: "M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14",
    sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0"
  };
  function glyph(dur) {
    const flag = { eighth: "flag8thUp", "16th": "flag16thUp", "32nd": "flag32ndUp" }[dur];
    const x = flag ? 8 : 11;
    let s = '<ellipse cx="' + x + '" cy="22" rx="4" ry="2.7" transform="rotate(-24 ' + x + ' 22)" stroke="currentColor" stroke-width="1.6" fill="' +
      (dur === "half" ? "none" : "currentColor") + '"/><path stroke="currentColor" stroke-width="1.3" d="M' + (x + 4) + ' 21V2"/>';
    if (flag) s += '<path fill="currentColor" transform="translate(11.4 2) scale(5.5)" d="' + G[flag].d + '"/>';
    if (dur === "whole") s = '<ellipse cx="12" cy="16" rx="6" ry="3.6" stroke="currentColor" stroke-width="2.4" fill="none"/>';
    return '<svg aria-hidden="true" viewBox="0 0 24 28">' + s + '</svg>';
  }
  function build($) {
    document.querySelectorAll("[data-icon]").forEach(el => {
      el.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="' + paths[el.dataset.icon] + '"/></svg>';
    });
    document.querySelectorAll("[data-glyph]").forEach(b => {
      const g = G[b.dataset.glyph], [x, y, r, t] = g.box;
      b.insertAdjacentHTML("afterbegin", '<svg aria-hidden="true" viewBox="' + ((x+r)/2-1.65) + ' ' + ((y+t)/2-1.9) +
        ' 3.3 3.8"><path d="' + g.d + '" fill="currentColor"/></svg>');
    });
    document.querySelectorAll("button[title]").forEach(b => {
      if (!b.textContent.trim() || b.classList.contains("si-listen")) b.setAttribute("aria-label", b.title);
    });
    Object.entries(K.DIGIT_DUR).forEach(([digit, dur]) => {
      const b = document.createElement("button");
      b.className = "si-key";
      b.dataset.code = "Digit" + digit;
      b.dataset.dur = dur;
      b.setAttribute("aria-label", K.DUR_LABEL[dur]);
      b.innerHTML = glyph(dur) + "<kbd>" + digit + "</kbd>";
      $("siDurs").appendChild(b);
    });
    const group = (label, rows) => {
      const section = document.createElement("section");
      section.innerHTML = "<h3>" + label + "</h3>" + rows.map(([key, action]) => "<div><span>" + action + "</span><kbd>" + key + "</kbd></div>").join("");
      $("siShortcuts").appendChild(section);
    };
    group("바로 입력", [["1 – 6", "32분음표부터 온음표까지"], ["A – G", "선택한 길이로 입력(도 – 시 = C – B)"], ["Enter", "같은 음 다시 입력"],
      ["Shift + 1 – 6", "방금 넣은 음의 길이 변경"], [". / Shift + .", "다음 음 / 방금 넣은 음에 점"], ["클릭 / 드래그", "빈 곳에 입력 / 음높이 변경"]]);
    group("음표를 눌러 고른 뒤", [["A – G · 건반", "그 음표의 음높이"], ["1 – 6 · .", "그 음표의 길이 · 점"], ["0 / R", "쉼표로 바꾸기"],
      ["← →", "옆 음표 고르기"], ["⌫", "그 음표 지우기"], ["Esc / Enter", "고르기 끝 · 넣던 자리로"]]);
    group("커서 입력", [["↑ ↓ / A – G", "음높이 지정"], ["1 – 6", "음표 입력 또는 길이 변경"], ["I", "앞에 끼워 넣기"], [".", "선택한 음에 점"]]);
    group("편집", [["Q", "입력 방식 전환"], ["← →", "이전 / 다음 자리"], ["Shift + ↑ ↓", "옥타브 이동"], ["0 / R", "쉼표"], ["+ − N", "반음 올리기 · 내리기 · 제자리"], ["/ · T", "셋잇단 · 붙임줄"], ["M / Shift + M", "끝 / 앞에 마디 추가"], ["Space", "재생 · 정지"], ["P", "건반 열기 · 닫기"], ["⌘ / Ctrl + Z", "되돌리기"]]);
    group("가사", [["L / 더블 클릭", "선택한 음표에 입력"], ["Space / Tab / Enter", "저장하고 다음 음표로"], ["Shift + Tab", "이전 음표로"], ["Esc", "현재 입력 취소"]]);
  }

  function piano($, onPitch) {
    let octave = 4;
    const keys = $("siKeys");
    const labels = ["도", "레", "미", "파", "솔", "라", "시"];
    const white = [0, 2, 4, 5, 7, 9, 11];
    function draw() {
      keys.replaceChildren();
      $("siLow").disabled = octave <= 1;
      $("siHigh").disabled = octave >= 7;
      for (let i = 0; i < 14; i++) {
        const k = i % 7, oct = octave + Math.floor(i / 7);
        const midi = 12 * (oct + 1) + white[k];
        function key(black) {
          const b = document.createElement("button");
          b.dataset.midi = midi + Number(black);
          b.className = black ? "si-black" : "si-white";
          if (black) b.style.left = (i+1)*100/14 + "%";
          else {
            b.textContent = labels[k];
            if (k === 0) b.dataset.oct = "C" + oct;   // 옥타브는 도 건반 위쪽에 작게(CSS ::before)
          }
          b.title = "CDEFGAB"[k] + (black ? "♯" : "") + oct;
          b.setAttribute("aria-label", b.title);
          keys.appendChild(b);
        }
        key(false);
        if (k !== 2 && k !== 6) key(true);
      }
    }
    $("siLow").onclick = () => { octave--; draw(); };
    $("siHigh").onclick = () => { octave++; draw(); };
    keys.addEventListener("click", e => {
      if (e.target.dataset.midi) onPitch(Number(e.target.dataset.midi));
    });
    $("siKeysBtn").onclick = () => {
      $("siPiano").hidden = !$("siPiano").hidden;
      $("siKeysBtn").setAttribute("aria-expanded", String(!$("siPiano").hidden));
      $("siStaff").focus({ preventScroll: true });
    };
    $("siKeysBtn").setAttribute("aria-expanded", "true");
    draw();
    return midi => {
      const b = keys.querySelector('[data-midi="' + midi + '"]');
      if (b) {
        b.classList.add("si-struck");
        setTimeout(() => b.classList.remove("si-struck"), 170);
      }
    };
  }
  root.JGB_SI_TOOLS = { build, piano };
})(window);
