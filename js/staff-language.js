// English labels for the two staff tools. Keep the notation engine, MusicXML,
// imported names, lyric text, score tokens and option values in their original form.
(function () {
  "use strict";
  const lang = window.JGB_LANG;
  const labels = {
    "바로 입력": "Direct entry",
    "32분음표부터 온음표까지": "32nd note through whole note",
    "선택한 길이로 입력(도 – 시 = C – B)": "Enter a note at the chosen length",
    "같은 음 다시 입력": "Repeat the last note",
    "방금 넣은 음의 길이 변경": "Change the length of the last note",
    "다음 음 / 방금 넣은 음에 점": "Dot the next or last note",
    "클릭 / 드래그": "Click / drag",
    "빈 곳에 입력 / 음높이 변경": "Add a note or change its pitch",
    "음표를 눌러 고른 뒤": "With a note selected",
    "A – G · 건반": "A – G · Piano",
    "그 음표의 음높이": "Change pitch",
    "그 음표의 길이 · 점": "Change length or dot",
    "쉼표로 바꾸기": "Make a rest",
    "옆 음표 고르기": "Select an adjacent note",
    "그 음표 지우기": "Delete the note",
    "고르기 끝 · 넣던 자리로": "Return to entry position",
    "커서 입력": "Cursor entry",
    "음높이 지정": "Set pitch",
    "음표 입력 또는 길이 변경": "Enter a note or change its length",
    "앞에 끼워 넣기": "Insert before the cursor",
    "선택한 음에 점": "Dot the selected note",
    "편집": "Editing",
    "입력 방식 전환": "Switch entry modes",
    "이전 / 다음 자리": "Previous or next position",
    "옥타브 이동": "Move one octave",
    "쉼표": "Rest",
    "반음 올리기 · 내리기 · 제자리": "Sharp, flat or natural",
    "셋잇단 · 붙임줄": "Triplet or tie",
    "끝 / 앞에 마디 추가": "Add at end or insert before",
    "재생 · 정지": "Play or stop",
    "건반 열기 · 닫기": "Show or hide piano",
    "되돌리기": "Undo",
    "가사": "Lyrics",
    "L / 더블 클릭": "L / Double-click",
    "선택한 음표에 입력": "Edit lyrics on selected note",
    "저장하고 다음 음표로": "Save and move to next note",
    "이전 음표로": "Previous note",
    "현재 입력 취소": "Cancel edit",
    "↑↓ 음높이 · 1~6 입력": "↑↓ Pitch · 1–6 Enter note",
    "오선 또는 A~G 음표 입력 · 1~6 길이 지정 · 음표 선택 후 수정": "Staff or A–G to enter notes · 1–6 Length · Select a note to edit",
    "음표 수정 · A~G·건반 음높이 · 1~6 길이 · 0 쉼표 · ⌫ 삭제 · Esc 입력 위치로": "A–G or piano for pitch · 1–6 Length · 0 Rest · ⌫ Delete · Esc Return",
    "현재 음높이에 선택한 길이의 음표를 입력합니다. 기존 음표에서는 길이만 변경합니다.": "Enter this length at the current pitch, or change the length of an existing note.",
    "입력할 음표의 길이를 설정합니다. 음표를 선택한 경우 해당 음표의 길이를 변경합니다.": "Set the length for the next or selected note.",
    "선택한 음표에 부점을 추가하거나 제거합니다.": "Add or remove a dot on the selected note.",
    "선택한 음표 또는 다음에 입력할 음표의 부점을 설정합니다.": "Toggle a dot for the next or selected note.",
    "선택한 음표와 이후 입력할 음표의 셋잇단 설정을 전환합니다.": "Toggle triplets for the selected note and subsequent entries.",
    "셋잇단 입력을 켜거나 끕니다.": "Toggle triplet entry.",
    "쉼표를 입력합니다(R).": "Enter a rest (R).",
    "쉼표를 입력합니다(R). 음표를 선택한 경우 같은 길이의 쉼표로 변경합니다.": "Enter a rest, or convert the selected note to a rest of the same length (R).",
    "커서 앞에 현재 설정한 길이의 음표를 삽입합니다(Insert).": "Insert a note of the current length before the cursor (Insert).",
    "선택한 음표를 반음 올립니다.": "Raise the selected note by a semitone.",
    "선택한 음표를 반음 내립니다.": "Lower the selected note by a semitone.",
    "선택한 음표의 임시표를 해제합니다.": "Remove the accidental from the selected note.",
    "선택한 음표와 다음 음표의 음높이가 같을 때 붙임줄을 추가하거나 제거합니다.": "Toggle a tie to the next note of the same pitch.",
    "선택한 음표를 삭제합니다.": "Delete the selected note.",
    "되돌리기 · ⇧를 함께 누르면 다시 하기": "Undo or hold Shift to redo.",
    "마지막에 빈 마디를 추가합니다(M).": "Add a blank measure at the end (M).",
    "현재 마디 앞에 빈 마디를 삽입합니다(⇧M). 마지막 빈 마디에서는 마디를 추가합니다.": "Insert a blank measure before the current one (⇧M). At the last empty measure, append another.",
    "현재 마디의 음표를 삭제합니다. 빈 마디는 마디 자체를 삭제합니다. 앞뒤 마디와 붙임줄로 연결된 경우에는 삭제할 수 없습니다.": "Clear the current measure, or remove it if empty. First resolve any ties across the barline.",
    "되돌릴 것이 없습니다.": "Nothing to undo.",
    "다시 할 것이 없습니다.": "Nothing to redo.",
    "32분음표에는 점을 붙이지 않습니다.": "A 32nd note cannot be dotted here.",
    "이 길이의 셋잇단은 한 마디에 들어가지 않습니다.": "This triplet is too long for one measure.",
    "마디의 박자 수를 초과합니다. 음표 길이를 줄이거나 음표를 삭제하세요.": "This would overfill the measure. Shorten a note or delete one.",
    "반복할 음표를 먼저 선택하세요.": "Select a note to repeat.",
    "선택한 음표가 없습니다. ← 또는 → 키로 커서를 이동하세요.": "Select a note or use ← and → to move the cursor.",
    "쉼표에는 쓸 수 없습니다.": "This command cannot be used on a rest.",
    "반음 하나까지만 올리거나 내립니다.": "You can raise or lower a note by one semitone.",
    "이 음표에는 점을 붙일 수 없습니다.": "This note cannot be dotted.",
    "이미 쉼표입니다.": "This is already a rest.",
    "지울 음표가 없습니다.": "No note to delete.",
    "한 마디보다 긴 셋잇단은 보통 음표로 적힙니다.": "Triplets longer than a measure appear as regular notes.",
    "악보를 비웠습니다.": "Score cleared.",
    "저장됨": "Saved",
    "저장 실패": "Save failed",
    "자동 저장 실패 · 파일에서 MusicXML로 저장하세요.": "Autosave failed. Choose File › Save MusicXML to keep a copy.",
    "저장 중": "Saving",
    "음표": "Note",
    "선택한 음표": "Selected note",
    "Space 다음 음 · Esc 취소": "Space Next note · Esc Cancel",
    "새 악보를 만드시겠습니까? 현재 악보와 설정은 ⌘/Ctrl+Z로 복원할 수 있습니다.": "Start a new score? Use ⌘/Ctrl+Z to restore this score and its settings.",
    "파일을 만들지 못했습니다.": "Could not create the file.",
    "먼저 음표를 입력하세요.": "Enter a note first.",
    "이 브라우저에 저장하지 못했습니다.": "Could not save to this browser.",
    "악보를 전달하지 못했습니다. [MusicXML 저장]으로 파일을 저장한 후 다시 불러오세요.": "Could not transfer the score. Save a MusicXML file, then import it.",
    "재생할 음표가 없습니다. 먼저 음표를 입력하세요.": "Enter a note before playing.",
    "정간보 변환 중입니다. 잠시 후 다시 시도하세요.": "Jeongganbo conversion is in progress. Try again shortly.",
    "오선 선택 또는 A–G로 음표 입력 · 음표 더블클릭으로 가사 입력": "Click the staff or press A–G to enter notes. Double-click a note to add lyrics.",
    "이 브라우저는 MIDI 건반을 지원하지 않습니다.": "This browser does not support MIDI keyboards.",
    "MIDI 건반이 연결되었습니다.": "MIDI keyboard connected.",
    "연결된 MIDI 건반이 없습니다. 꽂으면 바로 받습니다.": "No MIDI keyboard connected. Plug one in to start playing.",
    "MIDI 건반을 쓸 수 없습니다(권한이 없거나 막혀 있습니다).": "MIDI input is unavailable. Check your browser permissions.",
    "조판기가 악보를 읽지 못했습니다.": "The renderer could not read the score.",
    "조판기를 불러오는 중입니다…": "Loading staff notation…",
    "오선보를 표시할 수 없습니다. 음표 입력, 저장 및 정간보 변환은 가능합니다.": "Staff notation is unavailable. You can still enter notes, save and convert to Jeongganbo.",
    "악보를 그리지 못했습니다.": "Could not display the score.",
    "오음 음계에 맞추기": "Fit a pentatonic scale",
    "절대음 그대로": "Keep absolute pitch",
    "선택한 음계에 맞게 이조하고, 음계 밖의 음은 가장 가까운 율명으로 옮깁니다.": "Transpose to the chosen scale and move out-of-scale notes to the nearest pitch in it.",
    "이조 없이 황종을 기준으로 12율명에 대응합니다.": "Map notes to the twelve Korean pitches relative to Hwangjong without transposing.",
    "E♭4 (기본)": "E♭4 (default)",
    "편집기의 재생 설정과 같은 두 값입니다. 황종을 기준으로 음마다 12율명을 적습니다.": "These two reference pitches match the editor’s playback settings. All twelve pitches are measured from Hwangjong.",
    "점4분음표": "Dotted quarter",
    "점4분음표 (♩.)": "Dotted quarter (♩.)",
    "4분음표 (♩)": "Quarter note (♩)",
    "8분음표 (♪)": "Eighth note (♪)",
    "율명 대응": "Pitch mapping",
    "음계 틀": "Scale",
    "황종 음높이": "Hwangjong pitch",
    "정간 하나": "One cell",
    "가사를 곁줄에 옮기기": "Show lyrics in the side lane",
    "가장 잘 맞음": "Best fit",
    "한 각": "One gak",
    "못갖춘마디": "Pickup measure",
    "대강": "Beat groups",
    "장단": "Jangdan",
    "악기": "Instrument",
    "½마디": "½ measure",
    "1마디": "1 measure",
    "2마디": "2 measures",
    "4마디": "4 measures",
    "짧은 첫 각으로": "Short first gak",
    "앞을 쉼표로 채운 온 각으로": "Pad with rests",
    "첫 각을 못갖춘마디 길이만큼만 적습니다(각별 정간 수). 가곡의 첫 각처럼 짧은 각이 됩니다.": "Keep the first gak as short as the pickup measure.",
    "첫 각도 다른 각과 같은 길이로 두고, 모자란 앞을 쉼표로 채웁니다.": "Add rests at the start so the first gak matches the others.",
    "비우면 편집기의 정간 수별 기본 대강을 씁니다. 숫자의 합이 한 각의 정간 수와 같아야 합니다(예: 3 3 3 3).": "Enter group lengths separated by spaces, for example 3 3 3 3. Their sum must equal the cells per gak. Leave blank for the editor’s default groups.",
    "한 마디": "One measure",
    "한 정간": "One cell",
    "한 각의 대강 수": "Beat groups per gak",
    "한 대강": "One group",
    "두 각": "Two gak",
    "직접 설정": "Custom",
    "마디": "Measures",
    "직접 입력…": "Enter a value…",
    "정간 수가 같은 장단만 보입니다. 고르면 대강도 함께 채웁니다.": "Only matching rhythms are listed. Selecting one also sets the beat groups.",
    "정하지 않음": "Unspecified",
    "편집기의 악기 칸과 같습니다. 시김새 팔레트의 차례가 이 악기를 따릅니다.": "This instrument determines the order of the editor’s ornament palette.",
    "없음": "None",
    "마디 수는 1 이상입니다.": "The score needs at least one measure.",
    "이 마디는 앞 마디에서 붙임줄로 이어진 음으로 시작해 앞에 마디를 끼울 수 없습니다.": "The first note is tied from the preceding measure. Remove the tie before inserting a measure.",
    "더 지울 빈 마디가 없습니다.": "No empty measures left to remove.",
    "빈 마디 하나를 지웠습니다.": "Removed an empty measure.",
    "붙임줄로 앞뒤 마디에 걸친 음이 있어 지우지 않았습니다. 그 음을 먼저 줄이거나 지우십시오.": "A tie crosses the barline. Shorten or remove the tied note first.",
    "마지막 마디입니다. M으로 마디를 더할 수 있습니다.": "Last measure. Press M to add another.",
    "조표": "Key signature",
    "조표 선택": "Choose a key signature",
    "높은음자리표로 변경": "Switch to treble clef",
    "낮은음자리표로 변경": "Switch to bass clef",
    "한 음에 최대 40자": "Up to 40 characters per note",
    "황종 평조": "Hwangjong Pyeongjo",
    "황종 계면조": "Hwangjong Gyemyeonjo",
    "중려 평조": "Jungnyeo Pyeongjo",
    "정간보로 변환하지 못했습니다.": "Could not convert the score to Jeongganbo.",
    "변환할 파트를 하나 이상 선택하세요.": "Select at least one part to convert.",
    "브라우저 저장 공간에 접근할 수 없어 편집기에서 악보를 열지 못했습니다.": "Could not open the editor because browser storage is unavailable.",
    "이 브라우저에서는 편집기로 직접 전송할 수 없습니다. 정간보 파일(.jgb.json)로 저장한 후 편집기에서 불러오세요.": "Save a Jeongganbo file (.jgb.json) and open it in the editor. This browser cannot transfer it directly.",
    "전달된 오선보가 없습니다. 변환할 파일을 선택하세요.": "No staff score was received. Choose a file to convert.",
    "도": "C",
    "레": "D",
    "미": "E",
    "파": "F",
    "솔": "G",
    "라": "A",
    "시": "B",
    "32분음표": "32nd note",
    "32분쉼표": "32nd rest",
    "16분음표": "16th note",
    "16분쉼표": "16th rest",
    "8분음표": "Eighth note",
    "8분쉼표": "Eighth rest",
    "4분음표": "Quarter note",
    "4분쉼표": "Quarter rest",
    "2분음표": "Half note",
    "2분쉼표": "Half rest",
    "온음표": "Whole note",
    "온쉼표": "Whole rest"
  };
  const rules = [
    [/^마디는 (\d+)개까지입니다\.$/, "The score can have up to $1 measures."],
    [/^(\d+)마디를 더했습니다\.$/, "Measures added · $1"],
    [/^음표가 (\d+)마디까지 있어/, "The last note is in measure $1. Remove it before shortening the score."],
    [/^(\d+)번째 마디 앞에 빈 마디를 끼웠습니다\.$/, "Inserted a blank measure before measure $1."],
    [/^(\d+)번째 마디를 지웠습니다\.$/, "Removed measure $1."],
    [/^(\d+) \/ (\d+)음$/, "$1 / $2 notes"],
    [/^(\d+) \/ (\d+)음 · (\d+)개 덮어쓰기$/, "$1 / $2 notes · $3 lyrics to replace"],
    [/^(\d+)대강$/, "$1 groups"], [/^2–(\d+)대강$/, "2–$1 groups"], [/^(\d+)마디$/, "$1 measures"],
    [/^없음 — (\d+)정간 장단이 목록에 없습니다$/, "None for $1 cells"],
    [/^합이 (.*?)입니다 — 한 각 (\d+)정간과 같아야 적용됩니다\.$/, "The total is $1. Use $2 cells per gak."],
    [/^(\d+\/\d+) 한 마디 = ([\d.]+)정간$/, "One measure of $1 = $2 cells"],
    [/^(\d+\/\d+) 한 마디 = ([\d.]+)정간 · 남은 자리는 쉼표로 채웁니다\.$/, "One measure of $1 = $2 cells. The remaining space is filled with rests."],
    [/^가곡 (\d+)박$/, "Gagok · $1 beats"],
    [/^못갖춘마디 — 앞을 쉼표로 채워 (\d+)정간 각으로 적었습니다\.$/, "Added rests before the pickup to fill a $1-cell gak."],
    [/^못갖춘마디 — 짧은 첫 각\((\d+)정간\)으로 적었습니다\.$/, "Kept the pickup as a short first gak ($1 cells)."],
    [/^마디 길이가 정간/, "Added rests at the end to fill the last cell."],
    [/^마디 안 음표 길이가/, "Used the written note lengths because they exceed the time signature."],
    [/^한 각이 (\d+)정간으로/, "This gak has $1 cells. Choose a longer cell duration to stay within 64."],
    [/^꾸밈음 (\d+)개를/, "Grace notes omitted · $1. These are not converted into sigimsae."],
    [/^화음 (\d+)곳에서/, "Kept only the highest note of each chord. Chords affected · $1"],
    [/^다른 성부·보표의 음 (\d+)개는/, "Kept the main voice on the top staff. Other notes omitted · $1"],
    [/^고른 음계 밖의 음 (\d+)개를/, "Notes moved to the nearest pitch in the scale · $1"],
    [/^적을 수 있는 음역.*밖의 음 (\d+)개를/, "Notes moved by an octave to fit the available range · $1"],
    [/^정간.*리듬 (\d+)곳을/, "Rhythms moved to the nearest available subdivision · $1"],
    [/^너무 짧아 적을 수 없는 음 (\d+)개를/, "Notes too short to represent · $1 omitted"],
    [/^붙임줄이 각 경계를/, "A tie crosses the end of a gak. The editor displays a continuation but stops playback of that note at the boundary."],
    [/^대강 분절의 합이/, "Used default beat groups because their lengths did not add up to a full gak."],
    [/^장단의 정간 수/, "Omitted the rhythm because its length differs from the length of the gak."],
    [/^같은 길이의 각에/, "Used the first measure pattern for all gak of this length."],
    [/^음높이가 없는 타악/, "Skipped this unpitched percussion part."],
    [/^황종 음높이는/, "Set Hwangjong to E♭4. The available reference pitches are E♭4 and C4."],
    [/^도돌이표·반복/, "Transferred the written order without expanding repeats or alternate endings."],
    [/^정간 수가 홀수/, "Kept one measure per gak because the odd number of cells cannot be divided evenly."],
    [/^정간보를 그리지 못했습니다/, "Could not display the Jeongganbo preview."],
    [/^파일을 읽지 못했습니다/, "Could not read this file. Choose a MusicXML or compressed MXL file."],
    [/^MusicXML 악보 파일을 읽지 못했습니다.*score-timewise/, "Export this score as partwise MusicXML. Timewise scores are not supported."],
    [/^MusicXML 악보 파일을 읽지 못했습니다.*파트가 없습니다/, "This MusicXML score contains no parts."],
    [/^MusicXML 악보 파일을 읽지 못했습니다/, "Could not read the score. Check that the file contains valid partwise MusicXML."],
    [/^편집기에서 악보를 열지 못했습니다/, "Could not open this score in the editor."],
    [/^정간보로 변환하지 못했습니다.*파트가 없습니다/, "No parts in this score can be converted."],
    [/^정간보로 변환하지 못했습니다/, "Could not convert this score to Jeongganbo."],
  ];
  function translate(value) {
    if (Object.hasOwn(labels, value)) return labels[value];
    if (value.startsWith("자동 · ")) return "Auto · " + translate(value.slice(5));
    if (value.includes("장조 · ")) return value.replace("없음", "None").replace("장조", " major").replace(/([a-g])([♭♯]?)단조/, (_, note, alt) => note.toUpperCase() + alt + " minor");
    if (value.includes(" · 반음 ")) {
      const match = value.match(/^(황종 평조|황종 계면조|중려 평조) — .+ · ([\d.]+%) · 반음 (\S+)/);
      if (match) return labels[match[1]] + " · " + match[2] + " · " + match[3];
    }
    if (value.endsWith(" · 음표 부족")) return translate(value.split(" · ")[0]) + " · Not enough notes";
    for (const [pattern, en] of rules) {
      const m = value.match(pattern);
      if (m) return en.replace(/\$(\d+)/g, (_, i) => m[i] || "");
    }
    return value;
  }
  const ui = value => lang.en && value ? translate(value) : value;
  function shiftLabel(steps) {
    if (!steps) return "No transposition";
    return "Shift " + window.JGB_MXL_OPTIONS.signed(steps) + (Math.abs(steps) === 1 ? " semitone" : " semitones");
  }
  function summary(doc, original) {
    if (!lang.en) return original;
    const c = doc.controls, part = doc.parts[0], n = part.melody.split("\n").length;
    const groups = (c.daegang || "").split(",")[0].trim().split(/[\s,]+/).filter(Boolean).join("·");
    const inst = part.instrument && part.instrument !== window.JGB_MXL_OPTIONS.INSTRUMENT_ALL ? lang.name(part.instrument) : "";
    return [n + " gak", c.beats + " cells per gak" + (c.gakBeats ? " (other lengths " + c.gakBeats + ")" : ""),
      groups ? "Groups " + groups : "No beat groups", doc.jangdan ? "With jangdan" : "No jangdan", inst].filter(Boolean).join(" · ");
  }
  function warnings(list, limit, original) {
    if (!lang.en) return original;
    return "Changes and omissions · " + list.length + (list.length > limit ? " (first " + limit + " shown)" : "");
  }

  // The shared conversion widgets rebuild their own option lists. Translate only
  // their display nodes, leaving option values and event handlers in place.
  const generated = "#siJgQuick,#siFrQuick,#siJgFrameOpts,#siFrameOpts,#siJgOpts,#siKey,.si-keypop,.si-hot-key,.si-hot-clef,#siKeys,#siShortcuts,#siCount,#siSaved,#siMsg";
  const originals = new WeakMap();
  function localize(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    function update(node, field, value) {
      if (!value) return;
      let values = originals.get(node);
      if (!values) originals.set(node, values = {});
      let pair = values[field];
      if (!pair || (value !== pair.en && value !== pair.ko)) {
        const src = value.trim();
        let display = translate(src);
        if (node.parentElement?.matches("option") && display === src) display = lang.name(src.replace("여민락", "Yeomillak").replace("보허사", "Boheosa")
          .replace("도드리 (밑·웃)", "Dodeuri (Mit / Ut)"));
        if (display === src) return;
        pair = values[field] = {ko:value, en:value.replace(src, () => display)};
      }
      const next = lang.text(pair.ko, pair.en);
      if (next === value) return;
      if (field === "text") node.nodeValue = next;
      else node.setAttribute(field, next);
    }
    let node = root;
    do {
      if (node.nodeType === Node.TEXT_NODE) update(node, "text", node.nodeValue);
      else for (const field of ["title","aria-label","placeholder"]) {
        if (!node.hasAttribute("data-en-" + field)) update(node, field, node.getAttribute(field));
      }
    } while ((node = walker.nextNode()));
  }
  function bindGeneratedLabels() {
    const roots = document.querySelectorAll(generated);
    document.querySelector("[data-language-switch]")?.addEventListener("mousedown", e => {
      if (document.activeElement?.matches("input,textarea")) e.preventDefault();
    });
    const observer = new MutationObserver(records => {
      const changed = new Set();
      records.forEach(r => changed.add(r.target.nodeType === Node.TEXT_NODE ? r.target.parentElement : r.target));
      for (const el of changed) if (el?.isConnected) localize(el);
    });
    roots.forEach(root => observer.observe(root, {subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:["title","aria-label","placeholder"]}));
    return lang.onChange(() => roots.forEach(localize));
  }
  window.JGB_STAFF_LANG = {ui, summary, shiftLabel, warnings, bindGeneratedLabels};
})();
