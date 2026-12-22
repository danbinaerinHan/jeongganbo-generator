// Localized help and tour copy. The Korean examples are literal editor input.
(function () {
  "use strict";
  const lang = window.JGB_LANG;
  const ko = window.TOUR_TEXT;
  const mobileNote = "Some menus may not fit on small screens. A computer is best for editing scores.";
  const lines = (...items) => items.map(t => t.startsWith("!! ") ? t : "• " + t).join("\n");

  // Keep each line and each demo caption paired with its original highlight in app.js.
  const en = {
    chapters: ["Basics", "Intermediate", "Advanced"],
    chooser: {
      title: "Explore the Jeongganbo Editor",
      sub: "Choose a chapter, jump to a topic or take the full tour.",
      all: "Full tour", mobileNote,
      desc: [
        "Read a score, enter notes and ornaments, loop a passage, save and print.",
        "Set beat groups and column numbers, add lyrics, rhythm and tempo, and share a score.",
        "Edit ornaments, select across columns, shift octaves and format or copy cells."
      ],
      shortcuts: [
        ["listen", "Start anywhere and loop a passage"],
        ["Setting", "Set beat groups and column numbers"],
        ["range", "Select across columns and shift octaves"]
      ],
      endTitle: "{장} complete",
      endSub: "Continue the tour or start writing a score.",
      doneTitle: "Tour complete",
      doneSub: "You can take the tour again from Help in the lower right.",
      next: "Next", again: "Choose a chapter", done: "Get started"
    },
    finale: {
      title: "Write your first score",
      body: "Choose **New** to set up the grid and instruments.\nOpen **Help** to review any of the tools.",
      button: "Get started"
    },
    steps: {
      Jeongganbo: {
        title: "Reading Jeongganbo",
        body: lines(
          "**Jeongganbo** (井間譜) is a Korean notation system from the reign of King Sejong. Its grid shows both pitch and duration.",
          "Each cell is a **jeonggan**. A vertical column, or **gak**, usually holds one rhythmic cycle. Thick horizontal lines divide a gak into beat groups called **daegang**.",
          "Start at the **top right**. Read down the column, then move to the top of the next column on the **left**."
        )
      },
      sheet: {
        title: "Working on the score",
        body: lines(
          "Click a **cell** to enter notes. Double-click the narrow **side lane** to its right to enter lyrics or performance marks.",
          "Press **⌘/Ctrl+Z** to undo. Press **⌘/Ctrl+Shift+Z** to redo."
        )
      },
      yul: {
        title: "Entering pitches",
        body: lines(
          "Switch between **Pitches** and **Ornaments** at the top of the palette. Click a symbol or type the gray text below it.",
          "Use the palette for **Rest**, **Hold** and **Breath** marks. The controls above it set the mode and the pitch of Hwangjong.",
          "Type pitches in Hangul. By default 황 appears as 黃. Prefixes **중청, 청, 배, 하배** change the octave. For example, 청황 appears as 潢.",
          "A space stacks notes vertically, as in **황 태**. In **황태 중**, the top two notes sit side by side. Type **-** to sustain the previous note."
        ),
        demo: ["Type 황 to display 黃.", "A space starts a new row.", "황 and 태 share the top row.", "A dash sustains the previous note."]
      },
      ornPalette: {
        title: "Entering ornaments",
        body: lines(
          "Type the Korean name in braces after a pitch, as in **황{미는표}**, or click a symbol in the **Ornaments** palette.",
          "Choose an **instrument** to bring its most common symbols to the top.",
          "Search for an ornament by its English or Korean name, its Korean initial consonants, or an instrument.",
          "The **Ornaments** palette also includes tempo changes, such as 점점느리게 (gradually slower)."
        ),
        demo: ["Enter a pitch.", "Add the ornament in braces.", "Start with the pitch alone.", "Choose an ornament from the palette."]
      },
      play: {
        title: "Playback and tempo",
        body: lines(
          "Choose **Play** to hear all parts. Press **Space** to pause or resume.",
          "In **Audio**, choose a **Default instrument** for parts without an assigned instrument. To use a sine wave for all parts, set **Melody** to **Sine wave**.",
          "Use **Audio** to set the reference pitch (Hwangjong), tempo, ornaments and janggu accompaniment.",
          "Playback follows the **tempo markings** in the score. Enter a BPM value in Audio to set a fixed tempo."
        )
      },
      listen: {
        title: "Start anywhere and loop a passage",
        body: lines(
          "Choose **Playback** next to **Pan** on the toolbar.",
          "Click a **cell** to start there, or click a **gak number** to start at the top of that column.",
          "**Drag** from the first cell to the last to loop a passage. Drag again to change the loop.",
          "Choose **End loop** to keep playing from the current position. Press **Esc** to stop and return to the previous mode."
        )
      },
      files: {
        title: "Creating, saving and printing",
        body: lines(
          "Choose **New** to begin. To keep your current version, choose **Save › Save draft**. Find it later under **Open**.",
          "Choose **Print** at the top to print on paper or save as a PDF.",
          "The **right toolbar** includes **Save**, **Open** and **Export**. Export supports PNG and MusicXML.",
          "!! Your browser saves edits automatically. Browser data can be cleared, so save a copy to a file regularly."
        )
      },
      ribbon: {
        title: "The toolbar",
        body: lines(
          "Use the **›** handle at the left edge of the score to open the palette. The tabs cover pitches, ornaments, side lanes, rhythm, tempo, gak, sections and text.",
          "Use the modes at the left of the toolbar to choose what a click does. **Input** edits cells, **Select** marks a range and **Pan** moves the score.",
          "Select a gak, then use **Add** or **Delete** to change the number of columns at that position.",
          "To edit several cells, drag in **Select** mode. Clear the contents with **Delete**, or open **Format** to change their appearance."
        )
      },
      Setting: {
        title: "Beat groups and column numbers",
        body: lines(
          "Open **Settings** at the top right to see the three tabs.",
          "In **Basics**, choose groups of two cells and **Dotted** to draw a dotted line every two cells. You can also enter custom group sizes.",
          "In **Parts**, add instruments and choose which part to edit.",
          "In **Layout**, choose **Above** or **Below** for the gak numbers. Choose **Screen and output** to include them in print."
        )
      },
      lyrics: {
        title: "Writing in a side lane",
        body: lines(
          "The **side lane** is the narrow strip to the right of a cell. It holds lyrics, playing techniques and janggu drum syllables.",
          "Double-click the **space to the right** of a cell to align an entry with the pitch at that height.",
          "Choose a symbol from the **Side lane** palette or type its Korean name in braces to show a playing technique or drum syllable as a graphic."
        ),
        demo: ["Enter a syllable beside the note.", "Continue beside the next note."]
      },
      jangdan: {
        title: "Adding a rhythm pattern",
        body: lines(
          "To show a rhythm lane beside the first gak, enable **Rhythm input** when creating a score or use the checkbox at the top of the Rhythm panel.",
          "Type syllables such as **궁, 덩, 기덕, 덕, 다, 더러러러** in Hangul, or choose them from the **Rhythm** palette. The score displays the corresponding drum symbols."
        ),
        demo: ["Type a drum syllable in Hangul.", "The score shows a rhythm symbol.", "Longer syllables work the same way."]
      },
      gakName: {
        title: "Tempo and section labels",
        body: lines(
          "Enter a single value or a range in the **tempo** panel. The number of cells per minute appears above the first gak.",
          "Use the list in the same panel to name a **gak or section**, for example 대여음 or 1장.",
          "Drag a label on the score to move it. Change its **size and letter spacing** in the panel.",
          "!! These markings appear in print. Adjust playback speed separately in **Playback settings**."
        ),
        demo: ["Cells per minute above the first gak.", "Show a tempo range.", "A gak name appears in Hanja.", "1장 appears as 一章."]
      },
      text: {
        title: "Text, titles and type size",
        body: lines(
          "Open **Text** to place a horizontal or vertical text block anywhere on the score.",
          "Enter the **title and subtitle** in the general settings. Use the Text panel for size, letter spacing and direction.",
          "Keep **Text** open while dragging text to a new position on the score.",
          "Use the **Text size** control on the toolbar to resize pitch names and side lane text throughout the score."
        )
      },
      share: {
        title: "Publishing and sharing",
        body: lines(
          "Choose **Publish** on the right to get a shareable link. Only the browser used to publish the score stores the keys to edit or delete the post.",
          "Clear the **Score Library** listing option to share an unlisted score. Anyone with the link can view it.",
          "Open the **Score Library** on the right to search public scores and open one in the editor."
        )
      },
      ornShortcut: {
        title: "Number keys for ornaments",
        body: lines(
          "Hold a number key **1 through 0** and click a note to attach the ornament assigned to that key.",
          "Open the **Shortcuts ①** control in the Ornaments palette to change the assignments.",
          "!! For a long passage, try entering all the pitches first, then adding ornaments with number keys."
        ),
        demo: ["Enter the pitches first.", "Hold 1 and click to attach the first ornament."]
      },
      ornEdit: {
        title: "Moving and resizing ornaments",
        body: lines(
          "In the Ornaments palette, turn on **⌖ Edit ornaments**. Drag a symbol to move it. Use **−** and **+** beside the symbol to resize it.",
          "Select a symbol in this mode and press **Backspace** or **Delete** to remove it."
        )
      },
      range: {
        title: "Select across columns and shift octaves",
        body: lines(
          "Choose **Select** and drag across the cells you want to edit.",
          "In a single part, hold **Shift** and drag horizontally to select the same rows in several columns.",
          "Hold **⌘/Ctrl** and click to add a cell. Click it again with the same key held down to remove it.",
          "Press **Shift+↑** or **Shift+↓** to move every selected note up or down one octave."
        )
      },
      cellStyle: {
        title: "Cell colors and borders",
        body: lines(
          "Select one or more cells, open **Format**, choose a background color and apply it to the selection.",
          "Use the **cell** controls to merge the selection, split it again or remove cells.",
          "Under **horizontal lines**, choose the top or bottom edge, then a thick, dotted or double line.",
          "!! For evenly spaced dividers throughout the score, use **Settings › Basics › Beat groups**."
        ),
        demo: ["Thick line", "Dotted line", "Double line"]
      },
      copy: {
        title: "Copying and moving passages",
        body: lines(
          "Drag in **Select** mode, then use **⌘/Ctrl+C** to copy, **⌘/Ctrl+X** to cut or **⌘/Ctrl+V** to paste.",
          "To include a **separate range**, hold **⌘/Ctrl** while clicking or dragging.",
          "**Paste** overwrites cells starting at the first selected cell. Select a side lane separately to copy its contents."
        )
      }
    }
  };

  // The editor's translator handles standalone UI labels. A score example must
  // keep its Korean command words even when the rest of the interface changes.
  const ui = window.JGB_EDITOR_EN;
  ui.add({
    "우물사이": "Umulsai",
    "정간보 작성·재생·인쇄를 지원합니다. [바로 시작]을 선택하면 새 문서 설정이 열립니다.": "Write, play and print Korean music in Jeongganbo notation. Choose New score to set up your first score.",
    "화면이 작은 기기에서는 일부 메뉴가 잘릴 수 있습니다. 악보 편집에는 PC 사용을 권장합니다.": mobileNote,
    "둘러보기 시작": "Take the tour", "도움말 열기": "Open help", "바로 시작": "New score",
    "도움말": "Help", "닫기": "Close", "정간보란?": "Jeongganbo", "시작하기": "Get started",
    "단축키": "Shortcuts",
    "우물사이 · 한단비내린 제작 ·": "Umulsai · By Danbinaerin Han ·",
    "자주 묻는 질문 및 문의·제안 →": "FAQ and feedback →",
    "둘러보기 다시 시작": "Restart tour",
    "정간보(井間譜)란?": "What is Jeongganbo (井間譜)?",
    "읽는 순서": "Reading order", "12율명 — 음이름": "The twelve pitch names", "함께 적는 것들": "Other markings",
    "첫 악보 만들기": "Create your first score",
    "원하는 위치부터 재생하기": "Start playback anywhere",
    "장단과 각 번호 설정하기": "Set the rhythm and gak numbers",
    "저장과 출력": "Save, print and export",
    "율명 입력하기": "Enter pitches",
    "시김새와 기호 입력하기": "Enter ornaments and symbols",
    "여러 정간을 선택하고 옥타브 조절하기": "Select cells and shift octaves",
    "두 정간마다 선 넣기": "Add a divider every two cells",
    "한 정간에 여러 음 입력하기": "Enter several notes in one cell",
    "다음 정간으로 넘어가기": "Move to the next cell", "입력 문법": "Notation syntax",
    "문법": "Input", "의미": "Meaning", "칸 안 공백": "Space within a cell",
    "소박 — 한 칸 안에서 위아래로 배치": "Start a new row within a cell.",
    "이어 쓰기": "No space", "붙임 — 상하로 나눈 각 줄 안에서 좌우로 배치": "Place notes side by side in a row.",
    "청·배 접두어": "Prefix 청 or 배", "옥타브 위(청황)·아래(배임)": "Raise (청황) or lower (배임) by an octave.",
    "이음 — 앞 음을 지속": "Sustain the previous note.", "쉼표(무음)": "Rest (silence)",
    "음 뒤": "After a pitch",
    "율명 오른쪽에 미는표 표시": "Place the push mark to the right of the pitch.",
    "율명 왼쪽에 떠이어표 표시": "Place the 떠이어표 ornament to the left of the pitch.",
    "정간 구분(장단·곁줄 텍스트 입력)": "Separate cells in rhythm and side lane text.",
    "줄바꿈": "Line break", "각 구분(곁줄 텍스트 입력)": "Start a new gak in side lane text.",
    "재생과 구간 반복": "Playback and looping",
    "키 또는 동작": "Key or gesture", "기능": "Action", "키": "Key",
    "재생, 일시정지, 이어 듣기": "Play, pause or resume.",
    "정간 또는 각 번호 클릭": "Click a cell or gak number",
    "재생 모드에서 해당 정간 또는 각의 처음부터 재생": "In Playback mode, start at that cell or the top of that gak.",
    "드래그": "Drag", "재생 모드 종료 후 이전 모드로 복귀": "Stop playback and return to the previous mode.",
    "율명과 시김새 입력": "Pitches and ornaments",
    "다음 정간으로 이동": "Move to the next cell.",
    "방향키": "Arrow keys",
    "위아래 정간으로 이동. 입력란의 맨 앞과 끝에서는 좌우 정간으로 이동": "Move up or down a cell. At either end of the text, move left or right to an adjacent cell.",
    "커서 앞 율명을 한 옥타브 올리기 / 내리기": "Raise or lower the pitch before the cursor by one octave.",
    "+ 클릭": "+ click", "숫자 키를 누른 채 음을 클릭해 해당 번호의 시김새 입력": "Hold the number key and click a note to add the corresponding ornament.",
    "시김새 편집 모드에서 선택한 기호 삭제": "Delete the selected symbol in ornament editing mode.",
    "입력 카드 닫기": "Close the input card.",
    "구간 선택과 편집": "Select and edit passages", "선택 모드에서의 기능": "Action in Select mode",
    "+ 가로 드래그": "+ drag horizontally", "파트보에서 여러 각의 같은 위치를 사각형으로 선택": "In a single part, select the same rows across several columns.",
    "파트보에서 정간을 하나씩 추가 선택하거나 해당 정간만 선택 해제": "In a single part, add or remove one cell at a time.",
    "+ 드래그": "+ drag", "떨어진 구간을 선택에 추가": "Add a separate range to the selection.",
    "선택한 구간 전체의 율명을 한 옥타브 올리기 / 내리기": "Raise or lower all selected notes by one octave.",
    "구간 복사 / 잘라내기. 정간은 선율과 서식을, 곁줄은 글자를 복사": "Copy or cut the passage. Cells include notes and formatting. Side lanes include their text.",
    "선택한 첫 칸부터 붙여넣기. 정간은 정간에, 곁줄은 곁줄에만 적용": "Paste from the first selected cell. Paste cells into cells and side lanes into side lanes.",
    "선택 구간의 내용 지우기": "Clear the selected contents.",
    "공통 단축키": "General shortcuts", "실행 취소 / 다시 실행": "Undo or redo.",
    "+ 휠": "+ scroll", "악보 확대 / 축소": "Zoom in or out.", "단축키 표 열기 / 닫기": "Show or hide the shortcut list.",
    "건너뛰기": "Skip", "이전": "Previous", "다음": "Next", "완료": "Done",
    "둘러보기": "Guided tour", "목록으로": "Topics", "기능별 바로 보기": "Jump to a topic"
  });

  // English clauses put the action before the object. Translate each mixed
  // paragraph as a unit, retaining the Korean nodes for the reverse switch.
  const paragraphs = {
    "정간보는 조선": "Jeongganbo is a traditional Korean notation system developed during the reign of King Sejong of Joseon and still used today. Its stacked squares resemble 井, the character for a well. Each square is a <b>jeonggan</b>, or cell.",
    "편집기에서 한 정간은": "In this editor, <b>one cell equals one beat</b>. Notes in a cell can divide the beat into halves, thirds and other subdivisions called <b>sobak</b>. One note can also last several cells. Because it records duration, Jeongganbo is considered one of the earliest forms of mensural notation in East Asia.",
    "정간을 세로로": "A column of cells is a <b>gak</b>. The rightmost melody column is Gak 1. Each gak typically holds one rhythmic cycle, or <b>jangdan</b>.",
    "세로쓰기 글을": "Read the rightmost column <b>from top to bottom</b>, then continue at the top of the column to its <b>left</b>.",
    "한 정간 안에 음이": "Within a cell, read rows <b>from top to bottom</b>. Read notes in the same row <b>from left to right</b>.",
    "한 각을 몇 정간씩": "A <b>daegang</b> is a group of beats within a gak. A column of 12 cells can have four groups of three.",
    "서양의 음이름": "The twelve pitch names, or <b>yulmyeong</b>, identify pitches much like C, D and E. In Hangul they are <b>황·대·태·협·고·중·유·임·이·남·무·응</b>. Traditional scores use the corresponding Hanja <b>黃·大·太·夾·姑·仲·蕤·林·夷·南·無·應</b>. Added strokes indicate octaves up to two above or below the base register.",
    "한 옥타브 위(청)": "One octave <b>higher</b> (청) adds the water radical 氵. 黃 becomes <b>潢</b> (청황) and 太 becomes <b>汰</b> (청태).",
    "한 옥타브 아래(배": "One octave <b>lower</b> (배 or 탁) adds the person radical 亻. 黃 becomes <b>僙</b> (배황) and 林 becomes <b>㑣</b> (배임).",
    "두 옥타브 위": "Two octaves <b>higher</b> (중청) doubles the water radical, as in 黃 → <b>㶂</b>. Two octaves <b>lower</b> (하배) adds 彳, as in 黃 → <b>㣴</b>.",
    "한글로 부를 때": "In Hangul, prefix a pitch with <b>청 or 중청</b> for higher registers, or <b>배 (탁) or 하배</b> for lower ones. Examples include 청황 and 배임.",
    "시김새 —": "<b>Ornaments (sigimsae)</b> indicate embellishments or playing techniques. They may appear beside a pitch or on their own.",
    "장단 줄 —": "The <b>rhythm column</b> to the right of the first gak shows janggu strokes such as 덩, 덕 and 쿵. It does not count as a gak.",
    "곁줄 —": "The <b>side lane</b> to the right of a cell can hold lyrics, bowing marks or janggu syllables.",
    "시김새 기호 도안은": "The ornament symbols were redrawn from the National Gugak Center’s Jeongakbo scores for gayageum, geomungo, piri and haegeum (2015), daegeum and ajaeng (2016), yanggeum (2025), and pyeonjong, pyeongyeong and banghyang (pp. 13, 33 and 81).",

    "＋ 새 문서에서": "Choose <b>＋ New</b>. Set the rhythm, cells per gak, number of gak, title and instruments. The default score has eight gak with twelve cells each.",
    "입력 모드에서 첫 정간": "In <b>Input</b> mode, click the first cell and type <b>황</b>. Press <span class='key'>Enter</span> to move to the next cell and type <b>태</b>. You can also pick a pitch from the palette on the left.",
    "재생 모드에서 첫 정간": "In <b>Playback</b> mode, click the first cell to hear your melody. Drag across the two cells to loop just those notes.",
    "기능바에서 이동 옆의": "Choose <b>Playback</b> next to <b>Pan</b> on the toolbar. In a full score, click any part to hear the ensemble from that point.",
    "재생 시작 —": "<b>Start playback</b> by clicking a cell or a gak number. A gak number starts playback at the top of that column. Choose <b>From start</b> to return to the beginning of the piece.",
    "구간 반복 —": "<b>Loop a passage</b> by dragging from its first cell to its last. You can drag across columns or backwards. The loop always follows the score order. Drag again to change the loop.",
    "반복 해제 —": "Choose <b>End loop</b> to keep playing from the current position. Clicking a cell outside the loop also ends the loop and plays from that cell.",
    "악보 따라가기를": "Turn on <b>Follow score</b> to scroll automatically when playback moves out of view. Press <span class='key'>Space</span> to pause or resume. Press <span class='key'>Esc</span> to stop and return to the previous mode.",
    "편집 중에는": "While editing, use the button on the input card that shows the current position, such as <b>▶ Gak 1 · Cell 3</b>. After selecting a passage, choose <b>▶ Play here</b> to start at its first cell.",
    "장단에서 장단 입력": "Turn on <b>Rhythm input</b> in the <b>Rhythm</b> palette and enter the drum syllables. Enable <b>Audio › Play janggu</b> to repeat the rhythm in every gak. For a one-cycle janggu introduction, leave the melody in Gak 1 empty and start entering pitches in Gak 2. The introduction still counts as Gak 1.",
    "각 번호를 위에": "To put numbers above the columns, go to <b>Settings › Layout › Number position</b> and choose <b>Above</b>. To include them in print and PNG files, set <b>Gak numbers</b> to <b>Screen and output</b>.",
    "편집 내용은": "Your browser saves edits automatically. To keep separate versions, choose <b>Save › Save draft</b> on the right. Find them later under <b>Open</b>.",
    "다른 기기에서": "To continue on another device, choose <b>Save › Save file (.jgb.json)</b> and transfer the file.",
    "상단 인쇄에서": "Choose <b>Print</b> at the top to print or save a PDF. Use <b>Export</b> on the right to save a PNG or MusicXML file.",
    "화면 구성과": "Choose <b>Restart tour</b> to review the workspace and its main tools.",

    "입력 모드에서 정간을": "In <b>Input</b> mode, click a cell to open its input card. Enter pitches in Hangul, such as 황 or 태. By default the score shows 黃 or 太. To display Hangul, choose <b>Script › Hangul</b> in the pitch palette.",
    "한 옥타브 위의 음에는": "Prefix a pitch with <b>청</b> to raise it an octave or <b>배</b> to lower it an octave. For example, 청황 appears as 潢 and 배임 as 㑣.",
    "정간을 클릭한 뒤 왼쪽": "Click a cell, then choose a symbol from the palette on the left. Switching between <b>Pitches</b> and <b>Ornaments</b> keeps your place. Both tabs offer <b>Rest</b>, <b>Hold</b> and <b>Breath</b> at the top.",
    "율명 뒤에": "Enter a slide down (흘림표) or push (미는표) after a pitch to place the mark beside it. Enter a mark in an empty cell to place it in the lower right corner.",
    "시김새 › 길이·반복": "Under <b>Ornaments › Duration and repeats</b>, choose a single or double hold or a duration mark with the dot in the desired position. Place repeat signs in the cells immediately above the lines where the passage begins and ends.",
    "길이·반복 기호는": "Duration and repeat marks appear on the score without changing playback timing or order. To hear a passage on repeat, drag across it in <b>Playback</b> mode. For a closer look at small marks, choose <b>Zoom to cell</b> from the zoom menu at the top.",
    "선택 모드에서 구간을": "In <b>Select</b> mode, drag across a passage. In a single part, hold <span class='key'>Shift</span> and drag horizontally to select the same rows in several columns. Hold ⌘ or Ctrl and click a cell to add it. Click it again with the same key held to remove it.",
    "기능바의 옥타브": "Under <b>Octave</b> on the toolbar, choose ↑ or ↓ to raise or lower all selected notes by one octave. You can also use <span class='key'>Shift+↑</span> or <span class='key'>Shift+↓</span>.",
    "설정 › 기본 › 대강 분절": "Go to <b>Settings › Basics › Beat groups (daegang)</b> and choose <b>By 2</b> to group beats in pairs across columns of the same length. You can also choose <b>By 3</b> or <b>By 4</b>, or enter group sizes separated by spaces, such as <b>3 2 2 2 3</b>. The line style you choose (solid, dotted or double) applies throughout the score.",
    "일부 정간의 선만": "To style individual cells, select them and go to <b>Format › Horizontal lines</b>. Choose <b>Top</b> or <b>Bottom</b>, then choose the line style.",
    "황 태처럼": "A space starts a new row within a cell. Typing <b>황 태</b> puts 황 above 태. Typing <b>황태 중</b> puts 황 and 태 side by side above 중. Each cell can have up to three rows with up to three notes per row.",
    "정간을 클릭해 쓰고": "After typing in a cell, press <span class='key'>Enter</span> or <span class='key'>Tab</span> to advance to the <b>next cell</b>. Within a gak, the cursor moves down.",
    "정간 안의 음과": "Enter notes and marks directly on the input card. You only need cell and gak separators in the rhythm and side lane text fields.",
    "자세한 입력 방법은": "Choose <b>?</b> at the top of an input panel for more details.",
    "맥에서는": "Use ⌘ on a Mac and Ctrl on Windows. ⇧ means Shift.",
    "재생 모드에서 선택 구간 반복": "In Playback mode, loop the selection. Click a cell outside the loop or choose <b>End loop</b> to continue playing."
  };
  const diagrams = {
    "붙임과 소박 예시": "Notes without a space appear side by side. A space starts a new row.",
    "이어 쓰기": "No space", "띄어 쓰기": "With a space", "붙임 · 왼→오른쪽": "Left to right",
    "소박 · 위→아래": "Top to bottom", "한 줄에 나란히": "In the same row", "칸 안에서 줄바꿈": "On separate rows",
    "정간보 읽는 순서 도해": "Read each column downwards, starting on the right and moving left.",
    "다음 각은 왼쪽으로": "Next gak to the left", "한 각 안은": "Read each", "위→아래": "gak down",
    "세로 한 줄이 각(한 장단) · 칸 하나가 정간(1박)": "One gak per column · One beat per cell",
    "정간 구성 요소 도해": "A cell with two pitches, an ornament and two half beats.",
    "시김새(꾸밈음 기호)": "Ornament (sigimsae)", "율명(음)": "Pitch name",
    "소박 — 黃·太가": "黃 and 太 each", "한 박을 반씩 나눔": "take half a beat.",
    "황 태는 위에 황, 아래에 태가 놓이고, 황태 중은 윗줄에 황과 태, 아랫줄에 중이 놓입니다.": "황 태 puts 황 above 태. In 황태 중, 황 and 태 share the top row with 중 below.",
    "위아래 두 줄로 배치": "Two rows", "윗줄의 두 음은 좌우로 배치": "Two notes in the top row",
    "직접 입력에서 Enter로 다음 정간 이동": "Press Enter to move down one cell.",
    "칸을 클릭해 쓰고": "Type in the cell, then press", "다음 정간": "Next cell",
    "각(세로 줄) 안에서는 위→아래로 이동": "Move down one cell within the gak."
  };
  function setupHelp() {
    const help = document.getElementById("helpModal");
    if (!help) return;
    // This tab shares its Korean label with a rhythm-specific hint elsewhere.
    help.querySelector('.help-tab[data-help="input"]').dataset.en = "Notation";
    const passages = [];
    for (const el of help.querySelectorAll(".help-pane p, .help-pane li, .help-pane td")) {
      const key = Object.keys(paragraphs).find(k => el.textContent.trim().startsWith(k));
      if (!key) continue;
      const template = document.createElement("template");
      template.innerHTML = paragraphs[key];
      passages.push({el, ko: [...el.childNodes], en: [...template.content.childNodes]});
    }
    // The general editor translator deliberately skips SVG so note glyphs stay intact.
    const captions = [], descriptions = [];
    for (const fig of help.querySelectorAll("svg.help-fig")) {
      const desc = fig.getAttribute("aria-label");
      if (diagrams[desc]) descriptions.push({fig, desc});
      for (const label of fig.querySelectorAll("text")) {
        const node = label.firstChild;
        if (node?.nodeType !== 3 || !diagrams[node.data.trim()]) continue;
        captions.push({node, source: node.data, target: node.data.replace(node.data.trim(), diagrams[node.data.trim()])});
      }
    }
    // Keep examples such as the literal rest command readable as input.
    for (const el of help.querySelectorAll('[data-help="input"] td:first-child')) {
      if (el.textContent === "쉼") el.setAttribute("data-notation", "");
    }
    lang.onChange(() => {
      for (const r of passages) r.el.replaceChildren(...(lang.en ? r.en : r.ko));
      for (const r of captions) r.node.data = lang.text(r.source, r.target);
      for (const {fig, desc} of descriptions) fig.setAttribute("aria-label", lang.text(desc, diagrams[desc]));
    });
  }

  const demoLabels = {
    "정간": "Cell", "곁줄": "Lane", "장단": "Rhythm", "빠르기": "Tempo", "각 이름": "Gak label",
    "각": "Gak", "대강": "Daegang", "시김새": "Ornament", "한 음": "One note",
    "소박": "Two rows", "첫 소박 좌우 분할": "Split top row", "이음(-)": "Sustain (–)",
    "황 옆에 '달'": "달 beside 황", "태 옆에 '아'": "아 beside 태",
    "굵게": "Thick", "점선": "Dotted", "이중선": "Double", "미는표": "Push (미는표)"
  };
  ui.add({"눌러서 바꾸기": "Switch here", "눌러서 열기": "Open here", "여기부터": "From here",
    "구간 반복": "Loop", "반복 해제": "End loop"});
  // app.js reads these values before it registers the tour. Keep the two
  // original dictionaries separate when changing the live chapter labels.
  const initialTour = lang.en ? en : ko;
  window.TOUR_TEXT = {...initialTour, chapters: [...initialTour.chapters]};
  window.JGB_HELP_EN = {
    bind(chapters, steps, redraw) {
      const assets = [];
      function remember(object, field) {
        const original = object?.[field];
        if (demoLabels[original]) assets.push({object, field, original});
      }
      for (const step of steps) {
        for (const mark of step.also || []) remember(mark, "label");
        for (const ex of step.fig || []) { remember(ex, "t"); remember(ex, "cap"); }
        remember(step.demo, "lab");
        for (const frame of step.demo?.frames || []) { remember(frame, "lab"); remember(frame.chip, "label"); }
      }
      let initial = true;
      lang.onChange(() => {
        const tour = lang.en ? en : ko;
        chapters.splice(0, chapters.length, ...tour.chapters);
        window.TOUR_TEXT = {...tour, chapters};
        for (const [i, button] of document.querySelectorAll("#tourChips button").entries()) {
          button.textContent = (i + 1) + " " + chapters[i];
        }
        for (const step of steps) {
          const copy = tour.steps[step.id];
          if (!copy) continue;
          step.title = copy.title;
          step.body = copy.body;
          if (step.demo) step.demoCaps = copy.demo || [];
        }
        for (const {object, field, original} of assets) object[field] = lang.text(original, demoLabels[original]);
        if (!initial) {
          const content = document.getElementById("tourContent");
          const scrolled = content.scrollTop > 0;
          redraw();
          if (scrolled) content.querySelector(".tb-cur")?.scrollIntoView({block:"nearest"});
        }
        initial = false;
      });
    }
  };
  if (new URLSearchParams(location.search).get("embed") !== "1") setupHelp();
})();
