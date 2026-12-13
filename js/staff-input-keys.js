// 오선보 입력 — 자판 배치. 키 하나 → 명령 하나를 적은 표이고, 툴바 버튼의 툴팁(TIP)과 오선 위
// 한 줄 안내(HINT)도 여기 둔다. '단축키' 창의 표는 js/staff-input-tools.js가 그리므로 키를
// 바꾸면 그쪽 표도 함께 고칠 것.
// 입력 방식이 둘이라(커서 입력 · 음이름 입력) 표도 둘인데, 겹치는 키(임시표·붙임줄·지우기·
// 되돌리기 등)는 같은 표(COMMON)를 함께 쓴다. 음이름 입력에서 음표를 눌러 골라 둔 동안은
// 고치기 표(lookupPicked)를 먼저 본다.
//
// 키는 e.key가 아니라 **e.code(자판의 자리)** 로 읽는다. 한글 입력 상태에서는 A 자리가
// 'ㅁ'으로 들어오므로, 글자로 읽으면 한/영을 바꾸기 전엔 음을 못 넣는다.
(function (root) {
  "use strict";
  const C = root.JGB_SI_COMMANDS;
  const CU = root.JGB_SI_CURSOR;
  const MS = root.JGB_SI_MEASURES;
  const DIGIT_DUR = Object.freeze({ 1: "32nd", 2: "16th", 3: "eighth", 4: "quarter", 5: "half", 6: "whole" });
  const DUR_LABEL = Object.freeze({ "32nd": "32분음표", "16th": "16분음표", eighth: "8분음표",
                                    quarter: "4분음표", half: "2분음표", whole: "온음표" });

  function digitOf(code) {
    const m = /^(?:Digit|Numpad)(\d)$/.exec(code || "");
    return m ? Number(m[1]) : null;
  }

  // 키 → [명령 이름, 인자]. 화면 쪽 일(가사 칸으로 가기)은 "ui:" 머리로 돌려준다.
  // picked = 바로 입력에서 오선보의 음표를 눌러 고른 상태 — 넣기 키가 그 음표를 고치는 키로 바뀐다.
  function lookup(k, mode, picked) {
    const mod = k.metaKey || k.ctrlKey;
    if (mod && k.code === "KeyZ") return k.shiftKey ? ["redo"] : ["undo"];
    if (mod && k.code === "KeyY") return ["redo"];
    if (mod || k.altKey) return null;
    if (mode === "name" && picked) {
      const hit = lookupPicked(k);
      if (hit) return hit;
    }
    return (mode === "name" ? lookupName(k) : lookupCursor(k)) || lookupCommon(k);
  }

  // 고른 음표 고치기 — 길이·점·쉼표·음이름이 새 음을 넣지 않고 그 음표를 바꾼다.
  // ← →는 옆 음표를 고르고(staff-input.js가 고른 상태를 잇는다), Enter·Esc는 고르기를 끝낸다.
  function lookupPicked(k) {
    const d = digitOf(k.code);
    if (d != null && DIGIT_DUR[d]) return ["setSelDuration", DIGIT_DUR[d]];
    if (d === 0 || k.code === "KeyR") return ["setSelRest"];
    const letter = /^Key([A-G])$/.exec(k.code || "");
    if (letter) return ["setSelLetter", letter[1]];
    switch (k.code) {
      case "Period": case "NumpadDecimal": return ["toggleSelDot"];
      case "Enter": case "NumpadEnter": return ["ui:unpick"];
      default: return null;
    }
  }

  // 음이름 입력 — 길이를 고른 뒤 A~G로 넣는다
  function lookupName(k) {
    const d = digitOf(k.code), sh = k.shiftKey;
    if (d != null && DIGIT_DUR[d]) return sh ? ["setSelDuration", DIGIT_DUR[d]] : ["setDuration", DIGIT_DUR[d]];
    if (d === 0 || k.code === "KeyR") return ["enterRest"];
    const letter = /^Key([A-G])$/.exec(k.code || "");
    if (letter) return ["enterNote", letter[1]];
    switch (k.code) {
      case "Enter": case "NumpadEnter": return ["repeat"];
      case "Period": case "NumpadDecimal": return sh ? ["toggleSelDot"] : ["toggleDot"];
      case "Slash": return ["toggleTuplet"];
      case "ArrowUp": return sh ? ["moveOctave", 1] : ["moveStep", 1];
      case "ArrowDown": return sh ? ["moveOctave", -1] : ["moveStep", -1];
      case "ArrowLeft": return ["mLeft"];
      case "ArrowRight": return ["mRight"];
      case "Home": return ["setCursor", 0];
      case "End": return ["setCursor", Infinity];
      default: return null;
    }
  }

  // 커서 입력 — 음높이를 먼저 짚고 숫자키로 넣는다
  function lookupCursor(k) {
    const d = digitOf(k.code), sh = k.shiftKey;
    if (d != null && DIGIT_DUR[d]) return sh ? ["setSelDuration", DIGIT_DUR[d]] : ["cNumber", DIGIT_DUR[d]];
    if (d === 0 || k.code === "KeyR") return ["cRest"];
    const letter = /^Key([A-G])$/.exec(k.code || "");
    if (letter) return ["cLetter", letter[1]];
    switch (k.code) {
      case "Period": case "NumpadDecimal": return ["toggleSelDot"];
      case "Slash": return ["cTuplet"];
      case "Enter": case "NumpadEnter": case "KeyI": case "Insert": return ["cInsert"];
      case "ArrowUp": return sh ? ["cOctave", 1] : ["cPitch", 1];
      case "ArrowDown": return sh ? ["cOctave", -1] : ["cPitch", -1];
      case "PageUp": return ["cOctave", 1];
      case "PageDown": return ["cOctave", -1];
      case "ArrowLeft": return ["mLeft"];
      case "ArrowRight": return ["mRight"];
      case "Home": return ["cSetCursor", 0];
      case "End": return ["cSetCursor", Infinity];
      default: return null;
    }
  }

  // 두 방식이 같은 키 — 고른 음표(커서 입력에선 커서 위 음표 또는 방금 넣은 음표)에 건다
  function lookupCommon(k) {
    switch (k.code) {
      case "Equal": case "NumpadAdd": return ["shiftAlter", 1];
      case "Minus": case "NumpadSubtract": return ["shiftAlter", -1];
      case "KeyN": return ["natural"];
      case "KeyT": return ["toggleTie"];
      case "Backspace": return ["deleteBack"];
      case "Delete": return ["deleteForward"];
      case "KeyL": return ["ui:lyric"];
      // 마디 — M = 끝에 한 마디 더하기 · ⇧M = 커서 마디 앞에 빈 마디 끼워 넣기(지우기는 버튼으로만)
      case "KeyM": return k.shiftKey ? ["insertMeasure"] : ["addMeasures", 1];
      default: return null;
    }
  }

  // 명령 실행 — 모르는 키면 null(브라우저 기본 동작에 맡긴다)
  function run(state, k, picked) {
    const hit = lookup(k, state.mode, picked);
    if (!hit) return null;
    if (hit[0].indexOf("ui:") === 0) return { state: state, ui: hit[0].slice(3) };
    const fn = MS[hit[0]] || CU[hit[0]] || C[hit[0]];
    return { state: fn(state, hit[1]), ui: "" };
  }

  const HINT = Object.freeze({
    cursor: "↑↓ 음높이 · 1~6 입력",
    name: "오선을 누르거나 A~G로 입력 · 1~6 길이 · 음표를 누르면 고치기",
    picked: "고른 음표 · A~G·건반 음높이 · 1~6 길이 · 0 쉼표 · ⌫ 지우기 · Esc 넣던 자리로"
  });
  // data-code → 툴팁. 방식마다 뜻이 다르면 {cursor, name}
  const TIP = Object.freeze({
    Digit: { cursor: "짚은 음높이로 이 길이의 음표를 넣습니다. 음표 위에서는 그 음표의 길이를 바꿉니다.",
             name: "다음에 넣을 길이를 고릅니다. 오선보에서 음표를 눌러 골라 두었으면 그 음표의 길이를 바꿉니다." },
    Period: { cursor: "고른 음표에 점을 붙이거나 뗍니다.",
              name: "다음에 넣을 음표에 점을 붙이거나 뗍니다. 음표를 눌러 골라 두었으면 그 음표에 붙입니다." },
    Slash: { cursor: "고른 음표를 셋잇단으로 바꾸거나 되돌립니다. 이어 넣는 음표도 따릅니다.", name: "셋잇단 입력을 켜거나 끕니다." },
    Digit0: { cursor: "쉼표를 넣습니다(R도 같음).",
              name: "쉼표를 넣습니다(R도 같음). 음표를 눌러 골라 두었으면 그 음표를 같은 길이의 쉼표로 바꿉니다." },
    KeyI: "커서 위 음표 앞에 지금 길이의 음표를 끼워 넣습니다(Insert도 같음).",
    Equal: "고른 음표를 반음 올립니다.",
    Minus: "고른 음표를 반음 내립니다.",
    KeyN: "고른 음표의 변화를 없앱니다.",
    KeyT: "고른 음표를 다음 음표와 붙임줄로 잇거나 풉니다. 높이가 같을 때만 이어집니다.",
    Backspace: "고른 음표를 지웁니다.",
    KeyZ: "되돌리기 · ⇧를 함께 누르면 다시 하기",
    KeyM: "끝에 빈 마디 하나를 더합니다(M).",
    MeasureInsert: "커서가 선 마디 앞에 빈 마디(온쉼표)를 끼웁니다(⇧M). 뒤쪽 빈 마디에서는 마디를 하나 더합니다.",
    MeasureDelete: "커서가 선 마디를 지웁니다. 빈 마디면 마디 수를 줄이고, 음표가 든 마디면 그 음표를 지웁니다. 붙임줄로 앞뒤 마디에 걸친 음이 있으면 지우지 않습니다."
  });
  function hint(mode, picked) { return mode === "name" ? HINT[picked ? "picked" : "name"] : HINT.cursor; }
  function tip(code, mode) {
    const t = TIP[code] || (/^Digit[1-6]$/.test(code || "") ? TIP.Digit : null);
    if (!t) return "";
    return typeof t === "string" ? t : t[mode === "name" ? "name" : "cursor"];
  }

  root.JGB_SI_KEYS = { lookup: lookup, run: run, hint: hint, tip: tip, DIGIT_DUR: DIGIT_DUR, DUR_LABEL: DUR_LABEL };
})(typeof window !== "undefined" ? window : globalThis);
