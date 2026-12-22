(function () {
  const $ = (id) => document.getElementById(id);
  const notifyEditor = msg => window.alert(window.JGB_EDITOR_EN.text(msg));
  const confirmEditor = msg => window.confirm(window.JGB_EDITOR_EN.text(msg));
  const NS = "http://www.w3.org/2000/svg";
  const CJK = "'Apple SD Gothic Neo','Noto Sans KR',sans-serif";

  // 끼워 보기(editor.html?embed=1) — 다른 페이지(오선보 입력)가 iframe으로 악보만 그려 보이는 길.
  // **브라우저 저장소를 읽지도 쓰지도 않는다** — 이 IIFE 안의 `localStorage`를 메모리 대역으로
  // 가린다(진짜 저장소에 닿는 이름이 이 파일엔 이것 하나뿐이다). 그래서 사용자의 편집기 작업
  // (jgb_state_v1)·임시 저장·온보딩 기록이 끼워 보기 때문에 덮이거나 읽히는 일이 없다.
  // 문서는 부모가 postMessage로 넣는다(아래 '끼워 보기' 절, init 끝).
  // 파일로 열면(file://) 출처가 "null"이라 그 값으로는 못 보낸다 — 그때만 "*"(받는 쪽은 창으로 가린다)
  const EMBED = (function () {
    try { return new URLSearchParams(location.search).get("embed") === "1"; } catch (e) { return false; }
  })();
  const EMBED_TARGET = location.origin === "null" || location.protocol === "file:" ? "*" : location.origin;
  const localStorage = EMBED ? (function () {
    const m = new Map();
    return {
      getItem: function (k) { return m.has(k) ? m.get(k) : null; },
      setItem: function (k, v) { m.set(k, String(v)); },
      removeItem: function (k) { m.delete(k); },
      clear: function () { m.clear(); },
    };
  })() : (function () { try { return window.localStorage; } catch (e) { return null; } })();

  // 익명 사용 통계(js/analytics.js) — 래퍼가 없거나 실패해도 앱은 그대로 돌게 안전 호출만 한다
  const track = function (name, props) {
    try { if (window.jgbTrack) window.jgbTrack(name, props); } catch (e) { /* 통계는 앱 동작에 영향 주지 않음 */ }
  };

  // 종이 크기(mm) — 사이드바 '용지 크기'가 고르는 값. A4가 기본이고, 여기 없는 비율은
  // '사용자 지정'으로 폭·높이를 직접 적는다.
  // `css`는 @page에 넘길 이름 — 표준 규격은 **이름 그대로** 넘겨야 인쇄 대화상자가 그 용지를
  // 고른다(mm로 넘기면 브라우저가 맞는 용지를 못 찾아 A4에 축소해 앉히는 일이 생긴다).
  // 사용자 지정만 mm 두 값으로 넘긴다.
  const PAPERS = {
    A4:     { w: 210, h: 297, css: "A4" },
    A5:     { w: 148, h: 210, css: "A5" },
    B5:     { w: 176, h: 250, css: "B5" },
    letter: { w: 216, h: 279, css: "letter" },
    square: { w: 210, h: 210, css: null },
  };
  const PAGE_W = 210, PAGE_H = 297;   // 기본값(A4) — 옛 저장분에 종이 크기가 없을 때 쓰인다
  // 지금 고른 종이의 세로 기준 크기. 방향(가로/세로)은 부르는 쪽에서 뒤집는다.
  function paperSize() {
    const key = $("paperSize") ? $("paperSize").value : "A4";
    if (key === "custom") {
      const w = parseFloat($("paperW").value), h = parseFloat($("paperH").value);
      // 치는 도중의 값(빈 칸·한 자리 수)으로 종이를 만들면 배치가 터진다 — 범위 밖은 기본값
      const ok = function (v) { return isFinite(v) && v >= 60 && v <= 600; };
      return { w: ok(w) ? w : PAGE_W, h: ok(h) ? h : PAGE_H, css: null };
    }
    return PAPERS[key] || PAPERS.A4;
  }
  // MARGIN_BASE: '페이지 채움' 0%일 때 기본 페이지 여백 / MARGIN_MIN: 100%여도 남기는 최소 여백(mm)
  // — 예시 악보처럼 테두리가 페이지 끝에 닿지 않고 항상 여백을 조금 둔다
  const MARGIN_BASE = 12, MARGIN_MIN = 9, INNER_PAD = 5;
  const T_THIN = 0.14, T_THICK = 0.32, T_FRAME = 0.63, T_DAEGANG = 0.45;   // 정간·각 선은 아주 살짝 얇게(0.16/0.36에서)
  const LY_W_RATIO = 0.4;    // 곁줄 한 줄의 폭(정간 칸 대비) — 자리 셈과 그리기가 같이 본다
  // 제목 칸 폭이 '정간 한 칸'(0)과 '각 한 자리'(1) 사이 어디에 서나. 총보에서만 뜻이 있다
  // (파트보는 둘이 같은 값이라 어디에 두든 예전 그대로). 가운데로 둔 건 눈으로 고른 값 —
  // 각 한 자리를 다 쓰면 제목 칸이 너무 커 보이고, 정간 한 칸이면 남는 폭이 간격으로만
  // 몰려 첫 페이지 간격이 뒷페이지의 세 배가 된다(2026-08-24 사용자 확정).
  const TITLE_W_MID = 0.5;
  // 빠르기 표기(一分・○○井)의 글자 크기(정간 대비)와 한 글자가 차지하는 세로 자리(글자 대비).
  // 예전엔 높이 예약이 0.42×1.12, 실제 그리기가 0.38×1.12로 **서로 다른 수**였다 —
  // 예약이 실제보다 10% 컸다. 자리를 1.12(글자 크기의 12%만큼 벌어짐)에서 1.00(글자 크기 =
  // 글자 자리)으로 좁힌 건 표기가 헐렁해 보이기도 했고 세로를 그만큼 아꼈기 때문이다.
  // 1.00보다 촘촘하면 획 많은 글자(八·六·百)가 서로 닿는다(2026-08-24 실측) — 자리는 여기가
  // 하한이고, 더 줄일 몫은 글자 크기 쪽에 있다(0.38 → 0.34 → 0.30, 2026-08-25 사용자 확정).
  // 사용자 자간(#tempoSpacing)은 이 값 위에 얹힌다.
  const TEMPO_F = 0.30, TEMPO_LEAD = 1.00;
  // 첫 페이지가 빠르기 표기 자리로 위 여백을 빌릴 때 종이 끝에 남겨 두는 몫(mm) —
  // 프린터가 못 찍는 가장자리가 있어 0까지 밀지 않는다.
  const TOP_SAFE = 5;
  // 셀 서식(직접 입력)에서 사용자가 고르는 테두리 굵기 3단계.
  // 예전엔 {0.3, 0.6, 1.0}으로 '격자선보다 눈에 띄게 굵게'였는데 전반적으로 너무 굵어서
  // 한 단계씩 낮췄고, 굵게는 다시 T_THICK까지 낮췄다 — 악보에 이미 있는 굵은 가로줄
  // (밴드 위/아래 통줄)과 같은 두께라야 [굵게]가 이 악보의 선처럼 보인다.
  // **T_THICK을 넘기지 말 것**: line()이 square cap이라 선은 양 끝에서 굵기의 절반만큼 더
  // 나가는데, 각 세로선(T_THICK)의 바깥 모서리도 딱 T_THICK/2다. 즉 굵기 = T_THICK일 때
  // 캡 끝이 세로선 바깥 모서리와 정확히 맞아떨어지고, 더 굵으면 그만큼 세로선을 삐져나온다
  // (0.6일 때 0.3 − 0.16 = 0.14가 튀어나와 '살짝 벗어나 보인다'는 말이 나왔다).
  // 얇게가 격자선과 같아진 건 의도한 것(테두리가 격자에 녹아든다).
  const CELL_BORDER_WIDTH_PX = { thin: T_THIN, medium: 0.3, thick: T_THICK };

  const DAEGANG_PRESET = { 8: "", 10: "3 2 2 3", 12: "3 3 3 3", 16: "11 5", 20: "6 4 4 6" };
  let daegangAuto = "";
  let palView = "yul";       // 팔레트 보기: 율명 / 시김새(orn)
  let yulMode = "grid";      // 율명 입력 방식: 표(grid) / 피아노 건반(piano)
  let inputMode = "direct";   // 정간 클릭 동작(선율·장단·가사 공통): direct(옆 입력창, 기본) / editor(에디터로 커서 이동)
  let gakUserSet = false;   // 사용자가 '총 각 수'를 직접 입력했는지(아니면 페이지를 꽉 채움)
  let activeGak = -1, activeCellIdx = -1;   // 현재 편집 중인 정간
  let activeRow = -1, activeRows = 1;        // 정간 내부 행(분박) 위치 (-1 = 정간 전체)
  let activeArea = "mel";                    // 하이라이트 대상: mel(선율) / jd(장단) / ly(가사)
  let cellGeom = {};                        // 렌더 시 정간 좌표 저장(하이라이트용, page 포함)
  // 곁줄 칸 좌표 — cellGeom과 같은 꼴이고 자리만 다르다(활성 파트의 곁줄만).
  // 곁줄 구간 선택의 파란 표시가 이걸 보고 그려진다.
  let lyGeom = {};
  // 재생 표시용 정간 좌표 — **파트(열)마다** 담는다: playGeom[열][각][정간].
  // cellGeom과 겹쳐 보이지만 답하는 물음이 다르다. cellGeom은 '지금 편집하는 칸이 어디냐'라
  // 활성 파트 열만 담고(클릭·에디터·둘러보기가 그 뜻으로 쓴다), 이쪽은 '그려진 칸이 어디냐'라
  // 총보면 모든 악기 열을 담는다 — 재생 표시는 보이는 악기 전부에 함께 떠야 하므로.
  let playGeom = {};
  let jdGeom = {};                          // 렌더 시 장단 칸 좌표 저장(하이라이트용)
  let hiLyGap = 0, hiLyW = 0, hiLyricsOn = false;   // 가사 줄 하이라이트용 치수(렌더 시 갱신)
  let pageHi = [];                          // 페이지별 하이라이트 사각형
  let playHi = [];                          // 페이지별 재생 하이라이트 사각형
  let pageSvgs = [];                        // 페이지별 svg
  let cellEditor = null, cellEditInput = null;  // 정간 옆 직접 입력 카드
  let yulAutoOpened = false;                // 첫 정간 입력 때 율명 팔레트 1회 자동 열기용
  let gakNames = {};                        // 각 이름(각 위 라벨): 각 번호(0부터) → 입력 원문("1장"·"대여음" 등)
  let gakNameOffs = {};                     // 각 이름 위치 오프셋: 각 번호 → {dx,dy}(mm) — 악보에서 드래그로 조절
  let cellEditDomain = null;                // 카드가 선율/장단/가사 중 어디서 열렸는지("mel"/"jd"/"ly")
  let cellEditGi = -1, cellEditCi = -1;     // 카드가 열려 있는 정간 좌표 (전역 커서와 별개로 기억)
  let keepCellEditor = false;               // true면 render()가 직접 입력 카드를 닫지 않음(실시간 반영용)
  let ornEditMode = false;                  // 시김새 수정 모드
  let ornSel = null;                        // 선택된 시김새 {gak, cell, k}
  let ornInstances = [];                    // 렌더된 시김새 위치 목록(수정 모드 히트용)
  // 총보에서 비활성 파트 열을 그릴 땐 끈다 — 인스턴스의 gak/cell/k는 '활성 파트의 원문'
  // 기준이라, 남의 파트 기호가 목록에 들어가면 수정 모드가 엉뚱한 토큰을 집는다.
  let ornCollect = true;
  let ornAddMode = false;                   // 시김새 추가 모드(직접 입력) — 숫자키로 붙임표 시김새를 고른 뒤 음을 클릭해 붙임
  let ornAddArmed = null;                   // 지금 골라둔(armed) 붙임표 시김새의 stem
  let ornAddHeldKey = null;                 // 숫자키를 '누르고 있는 동안에만' armed — 그 키. 떼면 해제
  // 정간보 기본 드래그 = 구간 선택(스프레드시트 방식). 드래그 없이 그냥 누르면(클릭) 그 정간을
  // 편집하고, 다른 칸으로 번지면(mouseenter) 드래그로 확정해 구간을 고른다 — 선택은 손을 뗀
  // 뒤에도 남아있어서, 구간 지우기·셀 서식 칠하기/지우기 버튼을 나중에 눌러 적용할 수 있다.
  let melSelStart = null, melSelEnd = null;  // 지금 선택된 구간(없으면 null)
  let melSelActive = false;                  // 마우스가 눌린 채로 클릭/드래그 판정 중인지
  let melSelDidDrag = false;                 // 이번 제스처가 다른 칸으로 번져 드래그로 확정됐는지
  // 고른 구간이 **어느 줄의 것인가** — 정간(mel)과 곁줄(ly)은 자리도 내용도 다른 줄이라
  // 복사·붙여넣기도 따로 논다(정간을 복사하면 정간만, 곁줄을 복사하면 곁줄만 옮겨진다).
  // 구간 지우기·정간 서식 같은 정간 도구는 mel일 때만 산다(hasMelSel).
  let melSelLane = "mel";                    // "mel" | "ly"
  let lyDragFrom = null;                     // 곁줄에서 누른 자리 — 번져야(드래그) 선택이 된다
  // **떨어져 있는 자리도 함께 고를 수 있다**(⌘/Ctrl+클릭·드래그, 2026-08-26 사용자 요청).
  // 흩어진 칸에 배경색·굵은 줄을 입힐 때 한 번씩 따로 하지 않아도 되게 한 것.
  // 담는 꼴은 **'이어진 구간의 목록'**이지 '칸의 집합'이 아니다 — 합치기·없애기가 '구간의
  // 안쪽 가로줄'을 다루므로(sidesForCellInRange의 seq === hi) 어디까지가 한 덩이인지를
  // 잃으면 그 셈이 무너진다. 지금 끌고 있는 구간은 melSelStart~End 그대로이고,
  // 앞서 담아 둔 것들만 여기 쌓인다.
  let melSelRanges = [];                     // [{lo,hi}] — 먼저 담아 둔 구간들(같은 줄만)
  let melSelAdd = false;                     // 이번 제스처가 '더하기'(⌘/Ctrl)로 시작했나
  // **총보에서는 네모(사각)로 고른다**(2026-08-26 사용자 확정) — 파트 범위 × 각 범위 × 정간
  // 범위. 화면 그대로의 사각형(열이 죽 이어지는 것)이 아니라 **악보 편집기의 네모**다:
  // (각0,대금)에서 (각2,대금)으로 끌면 그 사이 악기들이 아니라 **대금의 각0~각2**가 잡힌다.
  // 파트보의 기본 선택은 읽는 차례로 이어지고, Shift를 누르면 같은 정간을 가로로 고른다.
  let melSelRect = null;                     // {pLo,pHi,gLo,gHi,rLo,rHi} — 없으면 null
  let melSelRectFrom = null;                 // 네모를 시작한 칸 {p,g,r}
  let melSelClickPart = null;                // 남의 파트 열을 '그냥 눌렀을 때' 갈아탈 자리
  function hasSel() { return !!(melSelStart && melSelEnd) || melSelRanges.length > 0 || !!melSelRect; }
  function hasMelSel() { return hasSel() && melSelLane === "mel"; }
  function clearSel() {
    melSelStart = null; melSelEnd = null; melSelLane = "mel"; lyDragFrom = null;
    melSelRanges = []; melSelAdd = false;
    melSelRect = null; melSelRectFrom = null;
  }
  // 네모를 '범위 목록'으로도 적어 둔다 — **활성 파트 하나에만 걸칠 때만**.
  // 그래야 지금 있는 도구(구간 지우기·정간 서식·복사)가 손댈 것 없이 그대로 먹는다.
  // 여러 파트에 걸친 네모는 표시만 되고 도구는 아직 안 붙는다(2단계에서 잇는다).
  function syncRectToRanges() {
    melSelRanges = []; melSelStart = null; melSelEnd = null; melSelLane = "mel";
    const R = melSelRect;
    if (!R || R.pLo !== activePart || R.pHi !== activePart) return;
    for (let g = R.gLo; g <= R.gHi; g++) {
      const n = beatsAt(g);
      const lo = Math.max(0, R.rLo), hi = Math.min(R.rHi, n - 1);
      if (lo > hi) continue;
      melSelRanges.push({ lo: melCellSeq(g, lo), hi: melCellSeq(g, hi) });
    }
  }
  // 네모를 두 칸(시작·지금)으로 다시 잡는다
  function setRectFrom(a, b) {
    const next = {
      pLo: Math.min(a.p, b.p), pHi: Math.max(a.p, b.p),
      gLo: Math.min(a.g, b.g), gHi: Math.max(a.g, b.g),
      rLo: Math.min(a.r, b.r), rHi: Math.max(a.r, b.r)
    };
    // SVG를 다시 그리면 같은 위치에서도 mouseenter가 온다. 끝 칸이 바뀔 때만 갱신한다.
    if (melSelRect && Object.keys(next).every(k => next[k] === melSelRect[k])) return false;
    melSelRect = next;
    syncRectToRanges();
    return true;
  }
  // 고른 구간 전부 — 담아 둔 것 + 지금 끌고 있는 것. 겹치거나 맞닿는 것은 하나로 합쳐
  // 순서대로 준다(합쳐야 '안쪽 가로줄' 셈이 이어진 덩이 하나로 맞는다).
  function selRangeList() {
    // 미리보기 중 범위를 합쳐도 마우스를 누르기 전의 선택은 보존한다.
    const rs = melSelRanges.map(function (r) { return { lo: r.lo, hi: r.hi }; });
    if (melSelStart && melSelEnd) {
      const a = melCellSeq(melSelStart.gi, melSelStart.ci);
      const b = melCellSeq(melSelEnd.gi, melSelEnd.ci);
      rs.push({ lo: Math.min(a, b), hi: Math.max(a, b) });
    }
    rs.sort(function (x, y) { return x.lo - y.lo; });
    const out = [];
    rs.forEach(function (r) {
      const last = out[out.length - 1];
      if (last && r.lo <= last.hi + 1) last.hi = Math.max(last.hi, r.hi);
      else out.push({ lo: r.lo, hi: r.hi });
    });
    return out;
  }
  // ⌘/Ctrl로 끌면 범위를 더하고, 이미 고른 칸을 클릭만 했으면 그 한 칸을 뺀다.
  // 가운데 칸을 빼면 두 구간으로 나눠 합치기·테두리가 빠진 칸을 건너지 않게 한다.
  function toggleSelectedCell() {
    if (!melSelAdd || melSelDidDrag || !melSelStart) return;
    const q = melCellSeq(melSelStart.gi, melSelStart.ci);
    const i = melSelRanges.findIndex(r => r.lo <= q && q <= r.hi);
    if (i < 0) return;
    const r = melSelRanges[i], split = [];
    if (r.lo < q) split.push({ lo: r.lo, hi: q - 1 });
    if (q < r.hi) split.push({ lo: q + 1, hi: r.hi });
    melSelRanges.splice(i, 1, ...split);
    melSelStart = melSelEnd = null;
  }
  function beginLySel() {
    melSelRanges = melSelAdd && melSelLane === "ly" ? selRangeList() : [];
    melSelRect = melSelRectFrom = null;
    melSelLane = "ly";
  }
  // 고른 칸의 순서 번호 — 하이라이트가 '이 칸이 골라졌나'를 물을 때 쓴다
  function selSeqSet() {
    const s = new Set();
    selRangeList().forEach(function (r) { for (let q = r.lo; q <= r.hi; q++) s.add(q); });
    return s;
  }
  // 셀 서식 모드인지 — 직접 입력에선 셀 서식 도구창이 떠 있을 때(.win-open), 에디터에선
  // 셀 서식 레일 탭이 활성일 때(.active). 이 모드에선 정간 클릭이 '내용 편집'(노란 입력창)이
  // 아니라 '서식 적용 대상 선택'이 된다 — 한 칸 클릭도, 여러 칸 드래그도 전부 선택.
  function cellStyleMode() {
    const w = $("cellStyleWin");
    return inputMode === "direct" ? w.classList.contains("win-open") : w.classList.contains("active");
  }
  // 선택된 구간이 없으면 '구간 지우기'·셀 서식 실행 버튼들을 비활성화 — 눌러도 아무 일 없는
  // 상태를 미리 보여준다. 렌더마다 호출(선택이 render()로만 바뀌므로).
  // 방향 토글(위/아래)은 뺀다 — 선택과 무관하게 미리 골라둘 수 있는 '설정'이라서.
  // [내용 지우기]는 여기 없다 — 고른 구간이 없을 때 누르면 선택 모드로 넘겨 주는 길잡이라
  // 늘 켜져 있어야 한다(2026-10-02: 꺼진 버튼은 '왜 안 눌리지'에서 사람을 멈춰 세웠다).
  // 정간 서식 창의 버튼들은 창을 여는 순간 이미 선택 모드라 꺼 두어도 길을 잃지 않는다.
  let clearArmHint = false;   // [내용 지우기]를 빈손으로 눌렀다 → 고를 때까지 안내 줄을 띄운다
  const MEL_SEL_BTN_IDS = ["cellFillPaintToggle",
    "cellMergeBtn", "cellUnmergeBtn", "cellEraseBtn", "cellStyleResetBtn",
    "cellBorderShapeThick", "cellBorderShapeDashed", "cellBorderShapeDouble"];
  function refreshMelSelBtns() {
    const on = hasMelSel();
    $("rangePitch").hidden = !on || !selectModeOn();
    MEL_SEL_BTN_IDS.forEach(function (id) {
      const el = $(id);
      if (el) el.disabled = !on;
    });
    // 고른 구간이 있을 때만 '이제 무엇을 할 수 있나'를 기능바에 한 줄로 띄운다 —
    // [선택] 모드가 무엇을 위한 것인지 버튼 이름만으로는 안 읽혀서 둔 자리다.
    // 곁줄 구간도 복사·붙여넣기가 되므로 두 줄 다 대상이고, 어느 줄인지도 함께 적는다.
    const hint = $("melSelHint");
    if (hint) {
      // 총보 네모는 여러 악기에 걸칠 수 있으므로 파트별 구간을 다 세고, 걸친 악기 수도 적는다
      let n = 0, nParts = 0;
      if (melSelLane === "ly") { n = hasSel() ? selSeqs().length : 0; nParts = 1; }
      else selByPart().forEach(function (g) {
        nParts += 1;
        g.ranges.forEach(function (r) { n += r.hi - r.lo + 1; });
      });
      if (n > 0 || !selectModeOn()) clearArmHint = false;   // 골랐거나 선택 모드를 떠났으면 할 일을 다 했다
      hint.classList.toggle("on", n > 0 || clearArmHint);
      hint.classList.toggle("count", n > 0);
      hint.title = n ? "⌘/Ctrl + C 복사 · X 잘라내기 · V 붙여넣기" +
        (melSelLane === "mel" ? " · Delete 내용 지우기" : "") : "";
      const msg = n > 0
        ? "<b>" + (melSelLane === "ly" ? "곁줄" : "정간") + " " + n + "칸</b> 선택" +
          (nParts > 1 ? " (" + nParts + "악기)" : "")
        : clearArmHint ? "악보에서 <b>삭제할 구간을 드래그</b>한 후 [내용 지우기]를 선택하세요." : "";
      if (hint.innerHTML !== msg) hint.innerHTML = msg;
    }
  }
  let cellStylePendingColor = "#ffe08a";     // 배경색 칠하기에 쓸 현재 색(여러 색을 번갈아 칠할 수 있음)
  // 테두리 모양을 바꿀 가로줄(위/아래) — UI에 이 둘뿐이다. 정간보는 한 칸씩 세로로 쌓인
  // '열이 하나뿐인 표'라 좌우는 각의 벽이고, 그걸 칸마다 따로 손볼 일이 없다(건드리면 각이
  // 무너진다). 데이터 모델엔 right/left가 그대로 있어 예전 파일은 계속 그려진다 — 새로
  // 만들지 못할 뿐이고, [기본]이 네 변을 다 지우므로 옛 좌우 테두리를 걷을 길은 남아 있다.
  let cellBorderSides = { top: true, bottom: false };
  // 모양별로 굵기가 정해져 있다 — 예전엔 굵기(3) × 종류(4)를 다 조합하게 뒀는데, 여러 칸을
  // 한 번에 고르는 도구에서 그만한 경우의 수를 쓸 일이 없었다. '없음'은 여기 없다: 그건
  // 모양이 아니라 '합치기'라서 제 버튼으로 뺐다.
  const CELL_BORDER_SHAPES = {
    thick:  { width: "thick",  style: "solid"  },
    dashed: { width: "medium", style: "dashed" },
    double: { width: "medium", style: "double" }
  };
  // 자유 텍스트 주석(예: '대여음') — 첫 페이지 위에 세로로 표시, 마우스로 위치·크기 조절
  let customTexts = [];                     // { id, text, xf, yf, size } — xf/yf는 페이지 폭/높이 대비 비율(0~1)
  let cellStyles = {};                      // [gi][ci] = { fill: "#rrggbb" } — 정간 배경색(나중에 border 등 확장 가능)
  let nextTextId = 1;
  let textSel = null;                       // 선택된 텍스트 id (크기·삭제 패널용)
  // 곡 전체 텍스트(원본). 페이지가 여러 장이면 텍스트 에디터에는 현재 페이지 조각만 보여준다.
  let melodyFull = "", lyricsFull = "";
  // 감상 총보의 기호 표시 선택은 그릴 때만 적용한다. 저장·공유할 때는 원문을 보존한다.
  let embedLanes = null;
  function displayLyrics(pi) {
    return embedLanes?.[pi] ?? (pi === activePart ? lyricsFull : parts[pi].lyrics);
  }
  let edPage = 0;                           // 텍스트 에디터가 보고 있는 페이지 번호
  let pageGakRanges = [];                   // 렌더 시 채움: 페이지별 각 범위 [{start, end}]
  let edRange = null, edLyRange = null;     // 에디터에 로드된 전체 텍스트의 줄 범위 {start, count}

  function stackFor(beats) {
    if (beats > 12) return 1;
    if (beats >= 6) return 2;
    return 3;
  }

  function parseDaegang(str, beats) {
    if (!str.trim()) return { groups: null, ok: true };
    const parts = str.split(/[\s,]+/).filter(Boolean).map(Number);
    if (parts.some(n => !Number.isFinite(n) || n <= 0)) return { groups: null, ok: false };
    const sum = parts.reduce((a, b) => a + b, 0);
    if (sum !== beats) return { groups: null, ok: false };
    return { groups: parts, ok: true };
  }

  // ---------- 각별 정간 수 ----------
  // 곡 안에서 각 길이가 바뀌는 악보가 있다 — 가곡은 곡이 각의 한가운데에서 시작해 한 바퀴
  // 돌아 끝나서 첫·끝 각이 짧고(5 + 16×14 + 11), 수제천·취타는 장이 바뀌는 자리에 짧은 각이
  // 낀다. 기본은 #beats 하나이고 **다른 각만** #gakBeats에 '각 번호:정간 수'로 적는다 —
  // 각마다 칸을 만들면 50각짜리 곡에서 목록만 50줄이 된다(사용자 확정, 2026-08-14).
  // 각 번호는 사람이 세는 1부터. 그리기·재생·오선보가 모두 beatsAt(gi) 하나를 본다.
  function defBeats() { return Math.max(1, parseInt($("beats").value) || 1); }
  function parseGakBeats(str) {
    const m = new Map();
    String(str || "").split(/[,;\n]/).forEach(function (s) {
      const t = s.split(":");
      if (t.length !== 2) return;
      const gi = parseInt(t[0], 10) - 1, n = parseInt(t[1], 10);
      if (gi >= 0 && n >= 1 && n <= 64) m.set(gi, n);
    });
    return m;
  }
  // 캐시는 함수 자신에 붙인다 — 바깥 let에 두면 tools/lib/app-sandbox.mjs가 함수만 떼어
  // 올 때 그 변수가 안 따라와 검사에서 터진다(실제로 그랬다).
  function gakBeatsMap() {
    const src = $("gakBeats") ? $("gakBeats").value : "";
    if (src !== gakBeatsMap.src) { gakBeatsMap.src = src; gakBeatsMap.map = parseGakBeats(src); }
    return gakBeatsMap.map;
  }
  // 각 gi(0부터)의 정간 수
  function beatsAt(gi) { return gakBeatsMap().get(gi) || defBeats(); }
  // 예외 목록을 글로 되쓴다 — 각을 넣고 뺄 때 번호가 밀리므로(shiftGakNames와 짝)
  function writeGakBeats(map) {
    if (!$("gakBeats")) return;
    const txt = [...map.keys()].sort(function (a, b) { return a - b; })
      .map(function (gi) { return (gi + 1) + ":" + map.get(gi); }).join(", ");
    $("gakBeats").value = txt;
    gakBeatsMap.src = txt; gakBeatsMap.map = map;
  }
  // 대강은 '각 번호'가 아니라 **각 길이**가 정한다 — 같은 길이의 각은 저절로 같은 대강을 쓴다.
  // 문법: 앞머리(길이 없는 것)가 기본 각의 분절이고, `N: …`이 N정간 각의 분절이다.
  //   `3 3 3 3, 5: 3 2`  →  기본 12정간은 3·3·3·3, 5정간 각만 3·2
  // '숫자:'로 안 읽히는 조각은 전부 기본 분절로 본다 — 옛 문서의 `3,3,3,3`(쉼표로 나눈 숫자)이
  // 그대로 읽혀야 하기 때문이다. 안 적은 길이는 DAEGANG_PRESET의 대표 패턴을 쓴다.
  function daegangTextFor(n, src = $("daegang").value, base = defBeats()) {
    const defParts = []; const by = {};
    src.split(",").forEach(function (s) {
      const m = s.match(/^\s*(\d+)\s*:\s*(.+)$/);
      if (m) by[parseInt(m[1], 10)] = m[2].trim();
      else defParts.push(s);
    });
    if (by[n] != null) return by[n];
    if (n === base) return defParts.join(" ");
    return DAEGANG_PRESET[n] || "";
  }

  function el(name, attrs) {
    const e = document.createElementNS(NS, name);
    // null·undefined는 건너뛴다 — 안 그러면 class: null이 class="null"로 박혀
    // 엉뚱한 선택자에 걸린다(조건부로 클래스를 주는 호출부가 있다).
    for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    return e;
  }
  function rect(x, y, w, h, sw, extra) {
    return el("rect", Object.assign({ x, y, width: w, height: h, fill: "none",
      stroke: "#000", "stroke-width": sw }, extra || {}));
  }
  function line(x1, y1, x2, y2, sw) {
    return el("line", { x1, y1, x2, y2, stroke: "#000", "stroke-width": sw, "stroke-linecap": "square" });
  }
  // 대강선의 모양은 SVG 자체에 넣어 인쇄·PNG·확대 보기에서도 같은 간격과 굵기를 쓴다.
  function drawDaegangLine(host, x1, x2, y, overrides) {
    const value = $("daegangLine")?.value;
    const style = value === "dashed" || value === "double" ? value : "solid";
    const w = style === "double" ? CELL_BORDER_WIDTH_PX.medium : T_DAEGANG;
    const offset = style === "double" ? borderDoubleInset(w) / 2 : 0;
    function span(left, right) {
      if (right - left < 1e-6) return;
      function stroke(at) {
        const ln = line(left, at, right, at, w);
        ln.setAttribute("class", "daegang-line");
        ln.setAttribute("data-style", style);
        ln.setAttribute("pointer-events", "none");
        if (style === "dashed") {
          ln.setAttribute("stroke-linecap", "butt");
          ln.setAttribute("stroke-dasharray", "1.5 1");
          ln.setAttribute("stroke-dashoffset", left - x1);
        }
        host.appendChild(ln);
      }
      stroke(y - offset);
      if (offset) stroke(y + offset);
    }
    // 개별 정간에 지정한 선 아래에 대강선이 비쳐 점선·이중선의 틈이 메워지지 않게 한다.
    let left = x1;
    if (overrides) for (const s of overrides) {
      if (s.x2 <= left) continue;
      if (s.x1 >= x2) break;
      span(left, s.x1);
      left = s.x2;
    }
    span(left, x2);
  }
  // 세로쓰기에서 90° 눕혀 그리는 글자 — 전통 세로 조판 규칙. 괄호를 가로쓰기 모양 그대로
  // 세우면 글줄을 가로막는 막대처럼 보이고, 눕혀야 위/아래를 감싸는 ︵︶ 꼴이 된다.
  // ASCII '<'·'>'는 일부러 뺐다 — 이 앱에선 '<'가 숨표 토큰이라 괄호로 단정할 수 없다.
  const VERT_ROTATE = new Set(Array.from("()[]{}（）［］｛｝〈〉《》「」『』【】〔〕〖〗"));
  // 눕히는 축 — 글자의 눈대중 세로 중심(밑선에서 0.28em 위). 0.28은 이 앱이 글자 중심을
  // 잡을 때 쓰는 값과 같다(제목·부제 드래그 히트 패딩 titleFont*0.28).
  const VERT_ROTATE_AXIS = 0.28;
  function verticalText(cx, startY, str, font, weight, color, family, spacing) {
    const g = el("g", {});
    const lineH = font * 1.12 + (spacing || 0);
    let y = startY;
    for (const ch of Array.from(str)) {
      if (ch === " ") { y += lineH * 0.55; continue; }
      const t = el("text", { x: cx, y: y, "text-anchor": "middle",
        "font-size": font, "font-family": family || CJK, "font-weight": weight, fill: color });
      t.textContent = ch;
      // 시계방향 90° — '('는 오른쪽으로 열린 게 아래로 열린 ︵가 되고, ')'는 ︶가 된다.
      // 세로 자리(lineH)는 그대로 한 글자만큼 차지한다 — 세로 격자와 줄 간격을 맞추려고.
      if (VERT_ROTATE.has(ch)) {
        t.setAttribute("transform", "rotate(90 " + cx + " " + (y - font * VERT_ROTATE_AXIS) + ")");
      }
      g.appendChild(t);
      y += lineH;
    }
    return { g, endY: y };
  }

  // 제목·부제용 세로쓰기 여러 줄 — '//'가 줄바꿈. 전통 세로쓰기 흐름대로 첫 줄이 맨
  // 오른쪽, 다음 줄이 그 왼쪽으로 나가며, 줄 묶음 전체가 cx를 중심으로 좌우 대칭이 된다.
  function verticalTextML(cx, startY, str, font, weight, color, family, spacing) {
    const parts = String(str).split("//").map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length <= 1) {
      return verticalText(cx, startY, parts[0] || "", font, weight, color, family, spacing);
    }
    const colGap = font * 1.18;
    const g = el("g", {});
    let endY = startY;
    parts.forEach(function (part, i) {
      const x = cx + ((parts.length - 1) / 2 - i) * colGap;
      const tt = verticalText(x, startY, part, font, weight, color, family, spacing);
      g.appendChild(tt.g);
      if (tt.endY > endY) endY = tt.endY;
    });
    return { g, endY: endY };
  }

  // 세로 제목·부제가 칸 아래끝(bottom)을 넘지 않을 글자 크기 — 넘칠 때만 줄이고 안 넘치면
  // font를 그대로 돌려준다(짧은 제목·부제는 한 획도 안 바뀐다). 예전엔 칸 '폭'에만 맞추고
  // 세로 길이는 재지 않아, 긴 부제(늴리리야 샘플의 '출처: 2022 국립국악원 교과서
  // 표준악보집')가 테두리와 종이 아래로 빠져나갔다(2026-11-04 사용자 제보 — 인쇄·PNG도 잘렸다).
  // 셈은 verticalText의 자리 셈 그대로다: 첫 글자 밑선 = base + font*lead, 한 글자 자리 =
  // font*1.12 + spacing, 빈칸은 그 0.55. '//'로 나눈 줄 중 가장 긴 줄이 기준이다.
  // VERT_INK_BELOW는 마지막 글자 밑선 아래로 내려가는 잉크(받침·획) 몫이다.
  // **줄이기 전에 먼저 끌어올린다**: 사용자가 상하 위치로 아래로 내려 둔 몫(lift, 0 이상)만큼은
  // 글줄을 위로 당겨 끝을 아래끝에 맞추고, 그래도 모자랄 때만 글자를 줄인다 — 늴리리야 샘플은
  // 부제를 123mm 내려 칸 아래쪽에 붙여 두었는데, 그 자리에서 바로 줄이면 글자가 깨알이 됐다.
  // 돌려주는 것은 { font, shift }(shift = 위로 당긴 양, base에서 뺄 값)다.
  const VERT_INK_BELOW = 0.15;
  function vertFit(str, font, base, lead, bottom, spacing, lift) {
    const need = vertNeed(str, font, base, lead, spacing);
    if (need <= bottom) return { font: font, shift: 0 };
    const shift = Math.min(need - bottom, Math.max(0, lift || 0));
    return { font: vertFitFont(str, font, base - shift, lead, bottom, spacing), shift: shift };
  }
  function vertNeed(str, font, base, lead, spacing) {
    const u = vertUnits(str);
    if (u <= 0) return base;
    return base + font * lead + (u - 1) * (font * 1.12 + (spacing || 0)) + font * VERT_INK_BELOW;
  }
  function vertUnits(str) {
    let u = 0;
    String(str).split("//").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (part) {
      let n = 0;
      for (const ch of Array.from(part)) n += ch === " " ? 0.55 : 1;
      if (n > u) u = n;
    });
    return u;
  }
  function vertFitFont(str, font, base, lead, bottom, spacing) {
    const u = vertUnits(str);
    if (u <= 0) return font;
    const sp = spacing || 0;
    if (vertNeed(str, font, base, lead, sp) <= bottom) return font;
    const f = (bottom - base - (u - 1) * sp) / (lead + 1.12 * (u - 1) + VERT_INK_BELOW);
    // 아주 긴 글이라도 읽을 수 없게까지 줄이지는 않는다(그때는 넘치는 쪽을 택한다)
    return Math.max(font * 0.35, Math.min(font, f));
  }

  // 가로쓰기 자유 텍스트 — verticalText와 같은 꼴로 {g} 반환 (cx가 가로 중심)
  function horizontalText(cx, y, str, font, weight, color, family, spacing) {
    const g = el("g", {});
    const t = el("text", { x: cx, y: y, "text-anchor": "middle",
      "font-size": font, "font-family": family || CJK, "font-weight": weight, fill: color });
    if (spacing) t.setAttribute("letter-spacing", spacing);
    t.textContent = str;
    g.appendChild(t);
    return { g, endY: y };
  }

  // ---------- 멜로디(내용) 레이어 ----------
  // 인코딩 문자열을 각[][] (각마다 {text,start,end} 칸 배열)로 파싱. start/end=원본 문자 위치.
  function parseMelodyOffsets(text) {
    const gaks = [];
    let cur = [], cellText = "", cellBeg = 0, i = 0;
    const pushCell = (endIdx) => { cur.push({ text: cellText.trim(), start: cellBeg, end: endIdx }); cellText = ""; };
    while (i < text.length) {
      // 각 구분: 줄바꿈(기본) 또는 || (기존 호환). "||\n"은 한 번만 처리.
      if (text[i] === "|" && text[i + 1] === "|") {
        pushCell(i); gaks.push(cur); cur = []; i += 2;
        if (text[i] === "\n") i += 1;
        cellBeg = i;
      } else if (text[i] === "\n") {
        pushCell(i); gaks.push(cur); cur = []; i += 1; cellBeg = i;
      } else if (text[i] === "|") { pushCell(i); i += 1; cellBeg = i; }
      else { cellText += text[i]; i += 1; }
    }
    pushCell(i); gaks.push(cur);
    return gaks;
  }

  // 정간을 고르면 커서를 **그 칸 글자의 맨 끝**에 둔다(에디터 모드). 예전엔 칸 내용을 통째로
  // 골라 뒀는데(바로 덮어쓰라고), 그러면 이미 적은 율명에 시김새 하나를 덧붙이려 해도 첫 자를
  // 치는 순간 다 지워졌다. 정간은 '율명 + 시김새'로 자라는 칸이라 **고쳐 쓰는 일이 덮어쓰는
  // 일보다 잦다**(2026-08-10 사용자 확정). 직접 입력 카드(openCellEditor)와 같은 규칙이고,
  // 통째로 지우려면 ⌘A가 있다. 선율·장단·곁줄 세 줄이 이 함수 하나를 나눠 쓴다.
  function caretAtCellEnd(ta, c) {
    const p = c ? c.start + c.text.length : ta.value.length;
    ta.setSelectionRange(p, p);
  }

  // 세로 칸 제목이 첫 줄에서 먹는 '각 자리' 수. 이 값이 곧 첫 페이지에 들어가는 각 수를
  // 정하고(capacity), 각 너비는 페이지 폭에 맞춰 자동으로 다시 계산된다 — 그래서 '제목 칸을
  // 얼마나 넓게 쓸까'만 정하면 나머지가 따라온다.
  //  · "auto" = 한 줄에 각이 6개 이상이면 2각, 아니면 1각
  //  · 숫자   = 그 각 수로 고정(사용자가 정함)
  // 가로(맨 위) 제목은 오른쪽 제목 칸을 안 쓰므로 0. 음악 각이 하나도 못 들어가면 안 되니
  // 마지막에 gakPerRow-1로 자른다.
  // formStructure(용량 계산)와 render(그리기)가 **같은 값**을 써야 페이지가 어긋나지 않아
  // 한 함수로 모았다(예전엔 같은 식이 두 곳에 복사돼 있었다).
  function titleGakFor(gakPerRow) {
    if (!$("title").value.trim() || $("titleLayout").value === "top") return 0;
    const raw = $("titleGakWidth").value;
    const n = /^\d+$/.test(raw) ? Math.max(1, parseInt(raw, 10)) : (gakPerRow >= 6 ? 2 : 1);
    return gakPerRow - n < 1 ? Math.max(0, gakPerRow - 1) : n;
  }

  // 한 각(묶음) 안에 서는 파트 열들과, 그중 곁줄이 켜진 파트. 그리기(render)와 자리 셈
  // (titleSlotPlan)이 **같은 답**을 봐야 해서 한 곳에 둔다 — 총보라고 남의 곁줄 자리를
  // 만들어 두지 않으므로(사용자 확정) '켜짐'은 활성 파트만 창 열림까지 쳐 준다.
  function partColumns() {
    const scoreMode = scoreViewOn();
    const list = scoreMode ? parts : [parts[activePart]];
    const activeCol = scoreMode ? activePart : 0;
    const shown = lyricsLaneShown();
    const lyOn = list.map(function (p, i) {
      if (!shown) return false;
      if (i === activeCol) return lyricsLaneOn();
      return /[^|\s]/.test(displayLyrics(i) || "");
    });
    return { list: list, activeCol: activeCol, lyOn: lyOn };
  }

  // 제목 칸이 있는 페이지의 자리 셈. **총보에서 '각 한 자리'는 파트 수(+곁줄)만큼 넓은데
  // 제목 칸·장단 칸은 정간 한 칸 폭**이라, 그냥 두면 첫 페이지만 그 차이만큼 좁아지고
  // 빈 폭이 왼쪽 끝에 띠로 남는다(군악 실측: 15칸 중 4칸). 그래서 셋으로 나눠 쓴다:
  //   ① 제목은 '각 한 자리'를 예약하되 칸 폭은 그 자리와 정간 한 칸의 가운데(TITLE_W_MID)
  //   ② 남는 폭에 장단 줄(정간 한 칸 + 간격)이 들어가면 장단은 각 자리를 따로 안 먹는다
  //   ③ 그러고도 남는 폭은 그 밴드의 각 사이 간격들이 고루 나눠 갖는다(gap0)
  // 여기가 정하는 건 ②뿐이다(용량이 걸려 formStructure도 봐야 하므로). ①③은 배율이 정해진
  // 뒤라야 재므로 render가 같은 식으로 잇는다 — 배율은 모두에 똑같이 곱해져 ②를 안 바꾼다.
  function titleSlotPlan(titleGak) {
    if (!$("wantJangdan").checked || titleGak <= 0) return { jdInSlack: false };
    const cols = partColumns();
    const cell = Math.max(2, parseFloat($("cellSize").value) || 11);
    const lyExtra = cell * LY_W_RATIO;
    const gakW = cols.list.length * cell + cols.lyOn.filter(Boolean).length * lyExtra;
    const gap = cols.lyOn[0] ? Math.max(0, (parseFloat($("gakGap").value) || 0) - lyExtra)
                             : Math.max(0, parseFloat($("gakGap").value) || 0);
    // 제목이 비워 준 폭(각 한 자리 − 정간 한 칸)에 장단 줄이 들어가나
    return { jdInSlack: titleGak * (gakW - cell) >= cell + gap };
  }

  // 현재 폼의 구조(정간수, 총 각 수 등). reconcile/render 매핑 공용.
  function formStructure() {
    const beats = Math.max(1, parseInt($("beats").value) || 1);
    const gakPerRow = Math.max(1, parseInt($("gakPerRow").value) || 1);
    const autoStack = stackFor(beats);
    const stack = $("stackAuto").checked ? autoStack
      : Math.max(1, Math.min(12, parseInt($("stackCount").value) || autoStack));
    const titleGak = titleGakFor(gakPerRow);
    // 제목 칸은 첫 페이지 전체 높이를 차지하므로 모든 밴드가 제목 자리만큼 좁아지고,
    // 장단을 켜면 맨 처음 밴드에서 한 각 자리를 더 차지한다 — 다만 총보에서 제목 칸이
    // 비워 준 폭에 장단 줄이 들어가면 각 자리는 안 먹는다(titleSlotPlan ②)
    const jdSlot = ($("wantJangdan").checked && !titleSlotPlan(titleGak).jdInSlack) ? 1 : 0;
    const capacity = Math.max(1, (gakPerRow - titleGak) * stack - jdSlot);
    return { beats, gakPerRow, stack, titleGak, capacity };
  }

  // ---------- 텍스트 에디터 페이지 조각(슬라이스) ----------
  // 곡 전체(melodyFull/lyricsFull)가 원본이고, 에디터에는 현재 페이지의 줄들만 보여준다.
  // 에디터에서 타이핑하면 그 조각을 원본의 해당 줄 범위에 되써넣는다(줄 추가/삭제도 그대로 반영).
  function syncFullFromEditor() {
    if (!edRange) { melodyFull = $("melody").value; return; }
    const lines = melodyFull.split("\n");
    const vis = $("melody").value.split("\n");
    lines.splice(edRange.start, edRange.count, ...vis);
    melodyFull = lines.join("\n");
    edRange.count = vis.length;
  }
  function syncLyricsFromEditor() {
    if (!edLyRange) { lyricsFull = $("lyrics").value; return; }
    const lines = lyricsFull.split("\n");
    const vis = $("lyrics").value.split("\n");
    lines.splice(edLyRange.start, edLyRange.count, ...vis);
    lyricsFull = lines.join("\n");
    edLyRange.count = vis.length;
  }
  function sliceLines(fullText, r) {
    if (!r) return fullText;
    return fullText.split("\n").slice(r.start, r.end).join("\n");
  }
  // ---------- 선율 에디터 그리드 정렬 ----------
  // 옛 형식(||) 각 구분을 줄바꿈으로 통일 — 에디터·페이지 슬라이스는 '한 줄 = 한 각'을 전제하고,
  // 그리드 정렬이 빈 정간에도 탭을 넣으면 ||가 남아 있을 수 없으므로 불러올 때 한 번 바꿔둔다.
  function normalizeGakSeparators(text) {
    return String(text || "").replace(/\|\|\n?/g, "\n");
  }
  // 각 정간 내용 뒤에 탭을 붙여 |가 탭 멈춤(고정 폭 열)에 정렬되게 한다 — 글자 폭이 달라도
  // 탭 멈춤은 픽셀 고정이라 줄끼리 |가 나란해진다. 탭은 파서(trim)가 무시하므로 데이터에 남아도 무해.
  function formatMelodyGrid(text) {
    return text.split("\n").map(function (line) {
      const cells = line.split("|");
      return cells.map(function (c, i) {
        // 탭·앞쪽 공백은 자리만 차지하므로 정리(칸 앞 공백은 파서도 무시).
        // 뒤쪽 공백은 분박(스페이스) 입력 중일 수 있어 그대로 둔다.
        c = c.replace(/\t/g, "").replace(/^ +/, "");
        // 빈 정간도 탭을 넣어 기본 폭 열을 유지 — |끼리 붙어 ||(옛 각 구분)로
        // 읽히는 일도 함께 막는다. 옛 || 구분은 불러올 때 줄바꿈으로 통일된다.
        return i < cells.length - 1 ? c + "\t" : c;
      }).join("|");
    }).join("\n");
  }
  // 탭을 뺀 글자 수로 커서 자리를 기억했다가, 재정렬된 텍스트에서 같은 자리로 되돌린다
  function melodyCursorLogical(text, pos) {
    let n = 0;
    for (let i = 0; i < pos && i < text.length; i++) if (text[i] !== "\t") n++;
    return n;
  }
  function melodyLogicalToPos(text, n) {
    let i = 0;
    while (i < text.length && n > 0) { if (text[i] !== "\t") n--; i++; }
    return i;
  }
  let melodyComposing = false;   // 한글 IME 조합 중엔 값을 바꾸면 조합이 깨지므로 정렬을 미룬다
  function reformatMelodyEditor() {
    if (melodyComposing) return;
    const ta = $("melody");
    const before = ta.value;
    const after = formatMelodyGrid(before);
    if (after === before) return;
    const logical = melodyCursorLogical(before, ta.selectionStart);
    ta.value = after;
    const p = melodyLogicalToPos(after, logical);
    ta.setSelectionRange(p, p);
  }

  // 원본 → 에디터 조각 다시 로드 (구조 변경·페이지 전환·불러오기 때만. 타이핑 중엔 호출하지 않음)
  function refreshEditorSlices() {
    if (edPage >= pageGakRanges.length) edPage = Math.max(0, pageGakRanges.length - 1);
    const r = pageGakRanges[edPage] || null;
    const mv = formatMelodyGrid(sliceLines(melodyFull, r));
    if ($("melody").value !== mv) $("melody").value = mv;
    edRange = r ? { start: r.start, count: mv.split("\n").length } : null;
    const lv = sliceLines(lyricsFull, r);
    if ($("lyrics").value !== lv) $("lyrics").value = lv;
    edLyRange = r ? { start: r.start, count: lv.split("\n").length } : null;
    updateEdPagers();
    updateMelodyHl();
  }

  // ---------- 선율 에디터 문법 검사(빨간 표시) ----------
  // tokenizeNotes와 같은 규칙으로 걷되, 해석되지 않아 악보에 못 옮기는 글자 위치를 모은다.
  function melodyBadFlags(text) {
    const a = Array.from(text);
    const bad = new Array(a.length).fill(false);
    let i = 0;
    while (i < a.length) {
      const ch = a[i];
      if (ch === "|" || ch === "-" || ch === "<" || /\s/.test(ch)) { i += 1; continue; }
      // '작은'은 같은 분박에 꾸밈음과 본음이 연달아 있을 때만 허용한다.
      if (ch === "작" && a[i + 1] === "은" &&
          tokenizeNotes(a.slice(i, i + 10).join(""))[0]?.grace) {
        i += 2; continue;
      }
      const ornClose = ORN_BRACKET_CLOSE[ch];
      if (ornClose) {   // {..}·[..]·(..) 시김새 이름 — 이름을 모르면 괄호째 표시, 짝이 없으면 여는 괄호만 표시
        let j = i + 1, name = "";
        while (j < a.length && a[j] !== ornClose) { name += a[j]; j += 1; }
        if (j >= a.length) { bad[i] = true; i += 1; continue; }
        const at = name.indexOf("@");
        let sym = at >= 0 ? name.slice(0, at) : name;
        sym = ORN_KO[sym] || sym;
        if (!(sym in ORN_CAT) && !symURL(sym)) for (let k = i; k <= j; k++) bad[k] = true;
        i = j + 1; continue;
      }
      const t2 = ch + (a[i + 1] || "");
      if (SYM_MARK[t2]) { i += 2; continue; }
      if (SYM_MARK[ch]) { i += 1; continue; }
      const spn = matchSpecialNote(a, i);            // 특수 율명(하하배임 등) — tokenizeNotes와 같은 순서
      if (spn) { i += spn.length; continue; }
      if (PRE2.indexOf(t2) >= 0 && BASESET.has(a[i + 2])) { i += 3; continue; }
      if (PRE2U.indexOf(t2) >= 0 && BASESET.has(a[i + 2])) { i += 3; continue; }
      if (PRE1U.indexOf(ch) >= 0 && BASESET.has(a[i + 1])) { i += 2; continue; }
      if (PRE1D.indexOf(ch) >= 0 && BASESET.has(a[i + 1])) { i += 2; continue; }
      if (BASESET.has(ch)) { i += 1; continue; }
      bad[i] = true; i += 1;
    }

    // 여기까지는 '무엇이 적혔나'(글자 단위)이고, 아래는 '어떻게 나뉘었나'(칸 단위)다.
    // 자리 셈이 두 가지라 조심할 것: a는 코드포인트 단위, parseMelodyOffsets의 start/end는
    // UTF-16 단위다. 보통은 같지만 BMP 밖 글자(이모지 등)가 섞이면 어긋나므로 그때만 자리표를
    // 만들어 옮긴다(평소에는 만들지 않으니 타이핑마다 드는 값이 없다).
    let toCp = null;
    if (text.length !== a.length) {
      toCp = new Array(text.length);
      let ci = 0, u = 0;
      while (u < text.length) {
        const n = String.fromCodePoint(text.codePointAt(u)).length;
        for (let k = 0; k < n; k++) toCp[u + k] = ci;
        u += n; ci += 1;
      }
    }
    const cpAt = function (u) { return toCp ? (toCp[u] != null ? toCp[u] : a.length) : u; };

    parseMelodyOffsets(text).forEach(function (gak) {
      gak.forEach(function (c) {
        if (!c.text || !cellSplitBad(c.text)) return;
        const from = cpAt(c.start), to = cpAt(c.end);
        for (let k = from; k < to && k < a.length; k++) {
          if (!/\s/.test(a[k])) bad[k] = true;   // 칸을 가른 것이 없으니 글자만 칠한다
        }
      });
    });
    return { a: a, bad: bad };
  }

  // ---------- 정간 나눔 규칙 ----------
  // **좌우로 나누려면 상하로 먼저 나뉘어 있어야 한다**(2026-08-24 사용자 확정).
  // 정간보는 세로로 먼저 쪼개는 기보다. 한 정간 안에서 공백은 위아래 분박을 가르고, 글자를
  // 붙여 쓰면 그 분박 안에서 좌우로 갈린다. 그러니 분박이 하나뿐인데 좌우로 갈리는 꼴은 없다:
  //     "황 태"(상하 둘)  ○      "황태 황"(첫 분박이 좌우)  ○      "황태"(상하 없이 좌우)  ✗
  // 곧 **좌우로 놓으려면 스페이스가 적어도 한 번은 있어야 한다.**
  //
  // 보통 붙임표는 음표 뒤에 쓴다. 예외로 분박 첫머리의 {떠이어표}청임은
  //   청임 왼쪽에 붙고 자리를 나누지 않는다. 띄어 쓰면 각각 한 분박이다.
  //     중{흘림표} · 중{니레} · 중{퇴성} → 한 칸(붙음)      {흘림표}중 → 두 칸(갈림)
  //   홀로 선 시김새(`{니레}`)는 제 분박을 차지하는 독립 시김새라 한 칸이고 걸리지 않는다.
  //
  // **넷 이상으로는 나누지 않는다**(2026-10-01, 논문 심사 지적). 간행 정악보의 정간은 위아래
  // 2·3소박으로 나뉘고, 한 행 안은 대개 둘·셋잇단을 적을 때 셋이다 — 넷 이상은 정간보의 등분
  // 체계에 없다. 그래서 **행이 넷 이상**이거나 **한 행 안 좌우 칸이 넷 이상**이면 틀린 칸이다
  // (행 3 × 칸 3까지는 그대로 받는다). 시김새가 소리로 풀리며 정간을 4~5음으로 가르는 것
  // (느나르나니 등, 사전의 snd.seq)은 사람이 나눈 것이 아니라 대상이 아니다 — 여기서 세는 것은
  // 적힌 글자의 칸이지 울리는 음의 수가 아니다. 그리기·재생·오선보는 손대지 않는다(표시만).
  //
  // 세는 자는 그리기가 쓰는 그것 그대로다(rowToks 필터 + groupRowTokens) — 여기서 따로 세면
  // 화면에 그려진 칸 수와 검사가 어긋난다. 행 수도 drawCell·realizeMelody의 rows.length 그대로다.
  function cellSplitBad(cellText) {
    const SPLIT_MAX = 3;
    const rows = cellText.split(/\s+/).filter(Boolean);
    if (rows.length > SPLIT_MAX) return true;  // 위아래로 넷 이상
    // 숨표·빠르기는 칸을 차지하지 않는다(drawCell이 배치에서 빼는 것과 같은 규칙)
    const cols = rows.map(function (row) {
      return groupRowTokens(tokenizeNotes(row).filter(occupiesBeat)).length;
    });
    if (cols.some(function (n) { return n > SPLIT_MAX; })) return true;   // 한 행 안 좌우 넷 이상
    // 상하로 나뉘었으면 좌우는 (셋까지) 마음대로, 분박 하나짜리는 좌우로 못 가른다
    return rows.length === 1 && cols[0] > 1;
  }

  // 에디터 뒤 배경 레이어에 같은 글을 깔고, 잘못된 글자에만 빨간 배경을 입힌다
  function updateMelodyHl() {
    const back = $("melodyHlBack"), ta = $("melody");
    if (!back || !ta) return;
    const fb = melodyBadFlags(ta.value);
    let html = "", run = "", runBad = false;
    const flush = function () {
      if (!run) return;
      const esc = run.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      html += runBad ? "<mark>" + esc + "</mark>" : esc;
      run = "";
    };
    for (let i = 0; i < fb.a.length; i++) {
      if (fb.bad[i] !== runBad) { flush(); runBad = fb.bad[i]; }
      run += fb.a[i];
    }
    flush();
    back.innerHTML = html + "\n";
    // 세로 스크롤바가 생겨도 줄바꿈 폭이 텍스트영역과 같도록 오른쪽을 스크롤바만큼 비운다
    back.style.right = Math.max(0, ta.offsetWidth - ta.clientWidth - 2) + "px";
    back.scrollTop = ta.scrollTop;
  }
  // ---------- 각(마디) 중간 추가·삭제 ----------
  // 핵심: 가사도 각과 줄 단위로 1:1 대응이므로, 선율에 줄을 넣고 뺄 때 가사도 같은 자리에서
  // 같이 밀고 당겨야 어긋나지 않는다.
  function lyricsHasContent() {
    return lyricsFull.split("\n").some(function (l) { return l.replace(/[|\s]/g, ""); });
  }
  // 각 추가·삭제의 기준 각 — 악보에서 정간을 클릭했거나 에디터 커서가 있는 각(하이라이트와 동일)
  function structureTargetGak() {
    if (activeGak >= 0) return activeGak;
    const ta = $("melody");
    return ta.value.slice(0, ta.selectionStart).split("\n").length - 1
      + (edRange ? edRange.start : 0);
  }
  // 구조 변경 후: 다시 그리고, 대상 각이 있는 페이지로 에디터를 맞춘 뒤 그 줄 시작에 커서
  function afterGakStructureChange(targetGak) {
    render();
    refreshEditorSlices();   // setEdPage보다 먼저 — 안 하면 옛 에디터 내용이 원본을 덮어씀
    let p = edPage;
    for (let i = 0; i < pageGakRanges.length; i++) {
      if (targetGak >= pageGakRanges[i].start && targetGak < pageGakRanges[i].end) { p = i; break; }
    }
    if (p !== edPage) setEdPage(p, { noScroll: false });
    const ta = $("melody");
    const lines = ta.value.split("\n");
    const local = Math.max(0, Math.min(lines.length - 1, targetGak - (edRange ? edRange.start : 0)));
    let pos = 0;
    for (let i = 0; i < local; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    syncActiveFromCursor();
  }
  // 커서가 있는 각 아래에 삽입. split=true면 커서 자리에서 그 각을 둘로 나눔(Enter),
  // false면 빈 각을 개수(gakInsertN)만큼 끼워 넣음(Cmd/Ctrl+Enter·버튼).
  // 가사는 두 경우 모두 같은 자리에 빈 줄이 들어가 어긋나지 않는다.
  function insertGakBelow(split) {
    syncFullFromEditor(); syncLyricsFromEditor();
    const ta = $("melody");
    const val = ta.value, pos = ta.selectionStart;
    // 각 나누기(Enter)는 에디터 커서 줄, 빈 각 삽입은 하이라이트된 각(악보 클릭 포함) 기준
    const g = split
      ? val.slice(0, pos).split("\n").length - 1 + (edRange ? edRange.start : 0)
      : structureTargetGak();
    const mLines = melodyFull.split("\n");
    if (g >= mLines.length) return;
    const beats = Math.max(1, parseInt($("beats").value) || 1);
    // 빈 각은 " | " 꼴로 — |끼리 붙으면(||) 옛 각 구분으로 읽혀 각이 쪼개진다
    const emptyGak = new Array(beats).fill("").join(" | ");
    const n = split ? 1 : Math.max(1, Math.min(50, parseInt($("gakInsertN").value) || 1));
    let inserted = [];
    if (split) {
      // 방금 sync해서 에디터 줄과 원본 줄이 같으므로 줄-내 오프셋을 그대로 쓸 수 있다
      const lineStart = val.lastIndexOf("\n", pos - 1) + 1;
      const off = pos - lineStart;
      mLines.splice(g, 1, mLines[g].slice(0, off), mLines[g].slice(off));
    } else {
      inserted = new Array(n).fill(emptyGak);
      mLines.splice.apply(mLines, [g + 1, 0].concat(inserted));
    }
    melodyFull = mLines.join("\n");
    if (lyricsHasContent()) {   // 나뉜 각의 가사는 앞쪽에 그대로 남기고 새 각은 빈 줄
      const lLines = lyricsFull.split("\n");
      while (lLines.length <= g) lLines.push("");
      lLines.splice.apply(lLines, [g + 1, 0].concat(new Array(split ? 1 : n).fill(emptyGak)));
      lyricsFull = lLines.join("\n");
    }
    // 각 이름도 같은 자리에서 같이 민다 — 나뉜 각의 이름은 앞쪽(g)에 남는다
    shiftGakNames(g + 1, split ? 1 : n);
    renderGakNameList();
    afterGakStructureChange(g + 1);
  }
  // 하이라이트된 각을 삭제 (마지막 남은 각이면 내용만 비움). 가사도 같은 줄을 지운다.
  function deleteGakAtCursor() {
    syncFullFromEditor(); syncLyricsFromEditor();
    const g = structureTargetGak();
    const mLines = melodyFull.split("\n");
    if (g >= mLines.length) return;
    const gakRemoved = mLines.length > 1;   // 마지막 하나면 내용만 비움(이름은 유지)
    if (!gakRemoved) mLines[0] = "";
    else mLines.splice(g, 1);
    melodyFull = mLines.join("\n");
    if (gakRemoved) { shiftGakNames(g, -1); renderGakNameList(); }
    if (lyricsHasContent()) {
      const lLines = lyricsFull.split("\n");
      if (g < lLines.length) {
        if (lLines.length <= 1) lLines[0] = "";
        else lLines.splice(g, 1);
        lyricsFull = lLines.join("\n");
      }
    }
    afterGakStructureChange(Math.min(g, melodyFull.split("\n").length - 1));
  }

  function updateEdPagers() {
    const n = Math.max(1, pageGakRanges.length);
    document.querySelectorAll(".ed-pager").forEach(function (p) {
      p.style.display = n > 1 ? "" : "none";
      p.querySelector(".ed-plabel").textContent = (edPage + 1) + " / " + n + " 페이지";
      p.querySelector(".ed-prev").disabled = edPage <= 0;
      p.querySelector(".ed-next").disabled = edPage >= n - 1;
    });
  }
  // 편집 페이지 전환: 지금 화면의 편집분을 저장하고 조각을 갈아끼운 뒤, 악보도 그 페이지로 스크롤
  function setEdPage(p, opts) {
    syncFullFromEditor();
    syncLyricsFromEditor();
    edPage = Math.max(0, Math.min(Math.max(0, pageGakRanges.length - 1), p));
    refreshEditorSlices();
    if (!opts || !opts.noScroll) {
      // 악보 미리보기를 편집 중인 페이지로 스크롤 (줌 배율과 무관하게 실제 화면 좌표로 계산)
      const pageEl = $("sheet").children[edPage];
      const area = $("sheetArea");
      if (pageEl && area) {
        const ar = area.getBoundingClientRect();
        const pr = pageEl.getBoundingClientRect();
        area.scrollTop += pr.top - ar.top - 12;
      }
    }
  }

  // 폼 변경 시: 멜로디 텍스트를 새 구조에 맞춰 재구성(내용 보존, 칸 수만 맞춤).
  function reconcileMelody() {
    const { beats, capacity } = formStructure();
    const parsed = parseMelodyOffsets(melodyFull);
    // 미입력(기본): 페이지 꽉 채움 / 직접 입력: 그 값(여러 페이지 가능)
    const target = !gakUserSet ? capacity
                               : Math.max(1, parseInt($("gakCount").value) || 1);
    const lines = [];
    for (let g = 0; g < target; g++) {
      const cells = [];
      // 각마다 정간 수가 다를 수 있다 — 그 각의 수만큼만 칸을 만든다(beatsAt)
      const nb = beatsAt(g);
      for (let c = 0; c < nb; c++) cells.push((parsed[g] && parsed[g][c]) ? parsed[g][c].text : "");
      lines.push(cells.join(" | "));
    }
    melodyFull = lines.join("\n");
  }

  // 장단은 맨 처음 각 옆에만 붙으므로, 정간 수(beats)만큼만 한 줄로 맞춤(내용 보존). 미사용 시 건너뜀.
  function reconcileJangdan() {
    if (!$("wantJangdan").checked) return;
    const { beats } = formStructure();
    const jdParsed = parseMelodyOffsets($("jangdan").value);
    const cells = [];
    for (let c = 0; c < beats; c++) cells.push((jdParsed[0] && jdParsed[0][c]) ? jdParsed[0][c].text : "");
    const next = cells.join(" | ");
    if (next !== $("jangdan").value) $("jangdan").value = next;
  }

  // 곁줄(정간 오른쪽 줄)이 악보에 자리를 차지하는지 — 켜고 끄는 스위치가 아니라 상태다.
  //  · 내용이 있으면 늘 나온다(인쇄·PNG 포함).
  //  · 내용이 없어도 곁줄 창이 열려 있으면 화면에 빈 줄이 보인다 — 그래야 더블클릭해
  //    첫 글자를 넣을 자리가 생긴다(章 이름이 章 창 열림에만 반응하는 것과 같은 규칙).
  // 예전엔 머리줄 체크박스로 켜고 껐는데, '쓸까 말까'를 미리 정하게 하는 물음이라 없앴다.
  // 장단은 각 하나를 통째로 차지해 정말로 정할 일이 있으므로 스위치를 그대로 둔다.
  function lyricsHasContent() {
    return lyricsFull.replace(/[|\s]/g, "") !== "";
  }
  function lyricsWinOpen() {
    const el = $("lyricsArea");
    // 직접 입력은 떠 있는 도구창(.win-open), 에디터는 레일로 고른 패널(.active)
    return !!el && (el.classList.contains("win-open") || el.classList.contains("active"));
  }
  // 설정 › 레이아웃 탭의 [곁줄 표시]. 위 '스위치가 아니라 상태'라는 규칙을 뒤집는 게 아니라
  // 그 위에 얹힌 **자리 문제**다 — 총보에선 파트마다 곁줄이 붙어 각이 크게 넓어지므로
  // '이 보기에서는 곁줄 자리를 안 만든다'를 정할 수 있어야 한다(레이아웃 탭이라 보기별).
  // 끄면 내용이 있어도·창이 열려 있어도 안 그린다(장단 스위치와 같은 규칙) — 글자는 그대로 남는다.
  function lyricsLaneShown() { const el = $("lyricsLane"); return !el || el.checked; }
  function lyricsLaneOn() {
    if (embedLanes) return lyricsLaneShown() && /[^|\s]/.test(displayLyrics(activePart) || "");
    return lyricsLaneShown() && (lyricsHasContent() || lyricsWinOpen());
  }

  // 가사는 매 각(정간)마다 붙으므로, 선율과 같은 구조(각 수·정간 수)로 맞춤(내용 보존).
  function reconcileLyrics() {
    const { beats, capacity } = formStructure();
    const target = !gakUserSet ? capacity
                               : Math.max(1, parseInt($("gakCount").value) || 1);
    const parsed = parseMelodyOffsets(lyricsFull);
    const lines = [];
    for (let g = 0; g < target; g++) {
      const cells = [];
      const nb = beatsAt(g);   // 가사는 선율과 1:1이라 같은 각별 정간 수를 쓴다
      for (let c = 0; c < nb; c++) cells.push((parsed[g] && parsed[g][c]) ? parsed[g][c].text : "");
      lines.push(cells.join(" | "));
    }
    lyricsFull = lines.join("\n");
  }

  // 정간 클릭 → 텍스트박스의 해당 칸으로 커서 이동 (다른 페이지 정간이면 에디터 페이지도 전환)
  function jumpToCell(gi, ci) {
    const pi = pageGakRanges.findIndex(function (r) { return gi >= r.start && gi < r.end; });
    if (pi >= 0 && pi !== edPage) setEdPage(pi, { noScroll: true });
    const ta = $("melody");
    const parsed = parseMelodyOffsets(ta.value);
    const local = gi - (edRange ? edRange.start : 0);
    const cell = parsed[local] && parsed[local][ci];
    ta.focus();
    if (cell) ta.setSelectionRange(cell.start, cell.end);
    activeArea = "mel";
    activeGak = gi; activeCellIdx = ci;
    activeRow = -1; activeRows = 1;   // 정간 클릭 = 정간 전체
    updateHighlight();
  }

  // 현재 편집 중인 칸을 밝은 색으로 표시 — 선율 정간 / 장단 칸 / 가사 줄 공용
  function updateHighlight() {
    const pos = $("melInputPos");
    if (pos) {
      const has = activeArea === "mel" && activeGak >= 0 && activeCellIdx >= 0 &&
        cellGeom[activeGak] && cellGeom[activeGak][activeCellIdx];
      pos.disabled = !has;
      const label = has ? "▶ " + (activeGak + 1) + "각 · " + (activeCellIdx + 1) + "정간" : "정간을 선택하세요";
      if (pos.textContent !== label) pos.textContent = label;
    }
    for (let i = 0; i < pageHi.length; i++) pageHi[i].style.display = "none";
    // 노란 표시는 **'지금 편집하는 자리'**다 — 입력 모드에서만 뜻이 있다.
    // 선택·이동 모드에선 편집을 안 하므로, 그대로 두면 **마지막으로 고쳤던 엉뚱한 칸**이
    // 계속 노랗게 남아 방금 파랗게 고른 자리와 따로 논다(2026-08-26 사용자 제보).
    // 자리(activeGak·activeCellIdx)는 그대로 두고 그리기만 접으므로, 입력 모드로 돌아오면
    // 저절로 제자리에 다시 뜬다.
    if (!(cursorMode === "input" && !cellStyleMode())) return;
    if (activeArea === "jd") {   // 장단 칸 (악곡 맨 처음 각 옆 한 줄)
      const jg = jdGeom[activeCellIdx];
      if (!jg) return;
      const hi = pageHi[jg.page];
      if (!hi) return;
      hi.setAttribute("x", jg.x); hi.setAttribute("y", jg.y);
      hi.setAttribute("width", jg.w); hi.setAttribute("height", jg.h);
      hi.style.display = "";
      return;
    }
    const g = cellGeom[activeGak];
    const cg = g && g[activeCellIdx];
    if (!cg) return;
    const hi = pageHi[cg.page];
    if (!hi) return;
    if (activeArea === "ly") {   // 가사 줄 (해당 정간 오른쪽 좁은 칸)
      if (!hiLyricsOn) return;
      hi.setAttribute("x", cg.x + cg.w + hiLyGap); hi.setAttribute("y", cg.y);
      hi.setAttribute("width", hiLyW); hi.setAttribute("height", cg.h);
      hi.style.display = "";
      return;
    }
    let y = cg.y, h = cg.h;
    if (activeRow >= 0 && activeRows > 1) { h = cg.h / activeRows; y = cg.y + activeRow * h; }
    hi.setAttribute("x", cg.x);
    hi.setAttribute("y", y);
    hi.setAttribute("width", cg.w);
    hi.setAttribute("height", h);
    hi.style.display = "";
  }

  // 텍스트 커서 위치 → 해당 정간을 활성 표시
  function syncActiveFromCursor() {
    const ta = $("melody");
    const pos = ta.selectionStart, end = ta.selectionEnd;
    const parsed = parseMelodyOffsets(ta.value);
    for (let g = 0; g < parsed.length; g++) {
      const cells = parsed[g];
      for (let c = 0; c < cells.length; c++) {
        const cell = cells[c];
        if (pos >= cell.start && pos <= cell.end) {
          activeArea = "mel";
          activeGak = g + (edRange ? edRange.start : 0);   // 에디터 조각 → 전체 각 번호
          activeCellIdx = c;
          const whole = (pos <= cell.start && end >= cell.end && end > pos);   // 정간 전체 선택
          if (whole) { activeRow = -1; activeRows = 1; }
          else {
            const raw = ta.value.slice(cell.start, cell.end);
            const info = subCellInfo(raw, pos - cell.start);
            if (info.nRows > 1) { activeRow = info.row; activeRows = info.nRows; }
            else { activeRow = -1; activeRows = 1; }
          }
          updateHighlight(); return;
        }
      }
    }
    activeGak = -1; activeCellIdx = -1; activeRow = -1; updateHighlight();
  }

  // 장단 에디터 커서 → 악보의 장단 칸 하이라이트 (장단은 맨 처음 각 옆 한 줄뿐)
  function syncJangdanFromCursor() {
    const ta = $("jangdan");
    const pos = ta.selectionStart;
    const cells = parseMelodyOffsets(ta.value)[0] || [];
    for (let c = 0; c < cells.length; c++) {
      if (pos >= cells[c].start && pos <= cells[c].end) {
        activeArea = "jd"; activeGak = 0; activeCellIdx = c;
        activeRow = -1; activeRows = 1;
        updateHighlight(); return;
      }
    }
    activeGak = -1; activeCellIdx = -1; activeRow = -1; updateHighlight();
  }

  // 가사 에디터 커서 → 해당 정간 오른쪽 가사 줄 하이라이트
  function syncLyricsFromCursor() {
    const ta = $("lyrics");
    const pos = ta.selectionStart;
    const parsed = parseMelodyOffsets(ta.value);
    for (let g = 0; g < parsed.length; g++) {
      const cells = parsed[g];
      for (let c = 0; c < cells.length; c++) {
        if (pos >= cells[c].start && pos <= cells[c].end) {
          activeArea = "ly";
          activeGak = g + (edLyRange ? edLyRange.start : 0);   // 에디터 조각 → 전체 각 번호
          activeCellIdx = c;
          activeRow = -1; activeRows = 1;
          updateHighlight(); return;
        }
      }
    }
    activeGak = -1; activeCellIdx = -1; activeRow = -1; updateHighlight();
  }

  // 장단·가사 에디터용 그리드 보호 — 선율 에디터와 같은 알고리즘으로,
  // Backspace/Delete가 정간 구분선(|)과 정렬 탭을 지우지 못하게 건너뛰고,
  // →는 다음 정간(다음 | 또는 줄바꿈 뒤)으로 점프시킨다.
  function attachGakGridGuard(id, syncFn) {
    $(id).addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      const v = this.value;
      if (e.key === "ArrowRight") {
        let p = -1;
        for (let i = this.selectionEnd; i < v.length; i++) {
          if (v[i] === "|" || v[i] === "\n") { p = i + 1; break; }
        }
        if (p < 0) return;
        e.preventDefault();
        this.setSelectionRange(p, p);
        syncFn();
        return;
      }
      if (e.key === "Backspace" && this.selectionStart === this.selectionEnd) {
        let p = this.selectionStart;
        if (p > 0 && (v[p - 1] === "|" || v[p - 1] === "\t")) {
          e.preventDefault();
          if (v[p - 1] === "|") p--;
          while (p > 0 && v[p - 1] === "\t") p--;
          this.setSelectionRange(p, p);
          syncFn();
          return;
        }
      }
      if (e.key === "Delete" && this.selectionStart === this.selectionEnd) {
        let p = this.selectionEnd;
        if (p < v.length && (v[p] === "|" || v[p] === "\t")) {
          e.preventDefault();
          while (p < v.length && v[p] === "\t") p++;
          if (v[p] === "|") p++;
          this.setSelectionRange(p, p);
          syncFn();
          return;
        }
      }
    });
  }

  // 정간 내부 문자열에서 커서(rel)가 몇 번째 행(공백 구분)인지
  function subCellInfo(raw, rel) {
    const starts = []; const re = /\S+/g; let m;
    while ((m = re.exec(raw))) starts.push(m.index);
    const nRows = starts.length;
    if (nRows === 0) return { nRows: 0, row: -1 };
    let row = 0;
    for (let k = 0; k < starts.length; k++) { if (starts[k] <= rel) row = k; else break; }
    return { nRows: nRows, row: row };
  }

  // ---------- 구간 지우기(직접 입력) ----------
  // 정간을 순서(각 → 정간) 기준 한 줄로 폈을 때의 위치. 드래그 시작~끝 사이(양끝 포함)를 구간으로 본다.
  function melCellSeq(gi, ci) { return gakCellOffset(gi) + ci; }
  // 각 gi 앞에 놓인 정간의 수 — 각마다 길이가 달라도 '한 줄로 편 번호'가 어긋나지 않는다
  function gakCellOffset(gi) {
    let acc = 0;
    for (let g = 0; g < gi; g++) acc += beatsAt(g);
    return acc;
  }
  // 드래그로 고른 구간(startGi,startCi)~(endGi,endCi) 안의 음·시김새를 모두 지운다(빈 정간으로).
  // 매 렌더마다 전역 스냅샷(saveState)이 남으므로 전역 되돌리기(Cmd/Ctrl+Z)로 복구할 수 있다.
  // 고른 구간이 여럿일 수 있으므로(⌘/Ctrl+클릭) **구간 하나를 받는 속알맹이**와
  // **고른 것 전부를 도는 껍데기**를 나눈다 — 껍데기가 마지막에 한 번만 다시 그린다.
  // ---------- 고른 것을 '파트별 구간 목록'으로 ----------
  // 총보 네모는 파트를 가로지르므로, 손대는 쪽은 **어느 파트의 어느 구간인지**를 받아야 한다.
  // 파트보(또는 활성 파트 하나짜리 선택)는 [{p: activePart, ranges:[…]}] 하나가 나오므로
  // 아래 도구들이 두 경우를 한 길로 다룬다.
  function selByPart() {
    if (melSelRect) {
      const R = melSelRect, out = [];
      for (let p = R.pLo; p <= R.pHi; p++) {
        if (!parts[p]) continue;
        const rs = [];
        for (let g = R.gLo; g <= R.gHi; g++) {
          const n = beatsAt(g);
          const lo = Math.max(0, R.rLo), hi = Math.min(R.rHi, n - 1);
          if (lo > hi) continue;
          rs.push({ lo: melCellSeq(g, lo), hi: melCellSeq(g, hi) });
        }
        if (rs.length) out.push({ p: p, ranges: rs });
      }
      return out;
    }
    const rs = selRangeList();
    return rs.length ? [{ p: activePart, ranges: rs }] : [];
  }
  // 고른 파트들을 차례로 만진다. **활성 파트도 예외로 두지 않는다** — stash로 작업 사본을
  // parts[]에 먼저 적어 두면 어느 파트든 `parts[p]` 하나로 같게 다룰 수 있고, 끝난 뒤
  // hydrate로 작업 사본을 도로 채운다(활성 파트만 특별 취급하면 길이 둘로 갈린다).
  function editSelParts(fn) {
    const groups = selByPart();
    if (!groups.length) return;
    stashActivePart();
    groups.forEach(function (g) { if (parts[g.p]) fn(parts[g.p], g.ranges, g.p); });
    hydrateActivePart();
    refreshEditorSlices();
    render();
  }
  // 구간 안의 정간을 차례로 훑는다(그 파트의 각 수를 넘는 자리는 건너뛴다)
  function eachSelCell(ranges, fn) {
    ranges.forEach(function (r) {
      for (let seq = r.lo; seq <= r.hi; seq++) {
        const q = seqToCell(seq);
        fn(q.gi, q.ci, seq, r);
      }
    });
  }
  function clearMelodySel() {
    editSelParts(function (part, ranges) {
      const rows = cellTextRows(part.melody);
      let changed = false;
      eachSelCell(ranges, function (gi, ci) {
        if (rows[gi] && rows[gi][ci] != null && rows[gi][ci] !== "") { rows[gi][ci] = ""; changed = true; }
      });
      if (changed) part.melody = rows.map(function (g) { return g.join(" | "); }).join("\n");
    });
  }

  // 선택한 율명만 바꾸고 괄호 기호·좌표·분박 공백은 원문 그대로 둔다.
  // 범위를 벗어난 음이 하나라도 있으면 화음과 음정 관계가 바뀌지 않도록 전체를 보류한다.
  function shiftSelectedOctave(dir) {
    if (!selectModeOn() || !hasMelSel()) return;
    const edits = [];
    let limit = false;
    stashActivePart();
    selByPart().forEach(function ({ p, ranges }) {
      const part = parts[p], rows = cellTextRows(part.melody);
      let changed = false;
      eachSelCell(ranges, function (gi, ci) {
        if (!rows[gi] || !rows[gi][ci]) return;
        rows[gi][ci] = rows[gi][ci].replace(
          /\{[^}]*\}|\[[^\]]*\]|\([^)]*\)|하하배임|(?:배탁|하배|중청|겹청|배|탁|청)?[황대태협고중유임이남무응]/g,
          function (word) {
            if (ORN_BRACKET_CLOSE[word[0]]) return word;
            const note = tokenizeNotes(word)[0];
            if (!note || !note.base) return word;
            const target = note.oct + dir;
            if (target < -2 || target > 2) { limit = true; return word; }
            changed = true;
            return octPrefix(target) + note.base;
          });
      });
      if (changed) edits.push({ part: part, melody: rows.map(g => g.join(" | ")).join("\n") });
    });
    if (limit || !edits.length) {
      $("melSelHint").classList.remove("count");
      $("melSelHint").textContent = limit ? "음역을 벗어나는 율명이 있어 구간을 그대로 두었습니다." :
        "선택한 구간에 옮길 율명이 없습니다.";
      return;
    }
    commitUndoSnapshot();
    edits.forEach(function (edit) { edit.part.melody = edit.melody; });
    hydrateActivePart();
    refreshEditorSlices();
    render();
    commitUndoSnapshot();
  }

  // ---------- 구간 복사 / 오려두기 / 붙여넣기 ----------
  // 드래그로 고른 구간을 통째로 옮긴다. **정간과 곁줄은 각자 제 것만 옮긴다**(2026-08-26
  // 사용자 확정): 정간을 고르면 선율(율명·시김새)과 정간 서식(배경색·가로줄)이, 곁줄을
  // 고르면 곁줄 글자가 간다. 예전엔 정간 구간에 곁줄까지 딸려 갔는데, 가락만 옮기려 해도
  // 가사가 함께 밀려와 지우는 일이 되레 늘었다 — 정간과 곁줄은 자리도 내용도 다른 줄이다.
  // 장단은 곡에 한 줄뿐이라(gi가 늘 0) 구간의 일부가 아니므로 어느 쪽에도 안 든다.
  // 조작은 **단축키뿐**(⌘/Ctrl+C·X·V) — 기능바에 버튼을 두지 않기로 했다.
  let melClip = null;   // 정간: [{mel, style}] — melCellSeq 순서로 편 배열
  let lyClip = null;    // 곁줄: [글자] — 같은 순서

  // 줄을 안 가리는 구간(단축키 핸들러가 lane을 보고 갈라 쓴다)
  // 고른 것 전체를 감싸는 한 구간 — **붙여넣기 닻(첫 칸)**을 잡는 데 쓴다.
  // 흩어져 골랐어도 붙여넣기는 가장 앞 칸부터 **연속으로** 덮는다(구멍을 건너뛰며 붙이면
  // 무엇이 어디로 갈지 눈으로 셀 수가 없다).
  function selRange() {
    const rs = selRangeList();
    if (!rs.length) return null;
    return { lo: rs[0].lo, hi: rs[rs.length - 1].hi };
  }
  // 고른 칸을 순서대로 편 배열(구멍은 건너뛴다) — 복사·오려두기가 담는 차례가 이것이다
  function selSeqs() {
    const out = [];
    selRangeList().forEach(function (r) { for (let q = r.lo; q <= r.hi; q++) out.push(q); });
    return out;
  }
  function melSelRange() { return hasMelSel() ? selRange() : null; }
  function seqToCell(seq) {
    let gi = 0;
    while (gi < 5000 && seq >= beatsAt(gi)) { seq -= beatsAt(gi); gi += 1; }
    return { gi: gi, ci: seq };
  }
  // 서식은 얕게 담으면 안 된다 — border는 변마다 객체라 그대로 두면 붙여넣은 칸과 원본이
  // 같은 객체를 가리켜, 한쪽 모양을 고치면 다른 쪽도 따라 바뀐다.
  function cloneCellStyle(st) {
    if (!st) return null;
    const out = {};
    if (st.fill) out.fill = st.fill;
    if (st.border) {
      out.border = {};
      Object.keys(st.border).forEach(function (side) {
        out.border[side] = Object.assign({}, st.border[side]);
      });
    }
    return (out.fill || out.border) ? out : null;
  }
  function cellTextRows(src) {
    return parseMelodyOffsets(src).map(function (g) { return g.map(function (c) { return c.text; }); });
  }
  // start 자리부터 cells를 차례로 덮어쓴다. 악보 끝을 넘는 몫은 조용히 버린다 — 각을 새로
  // 만들며 늘리면 붙여넣기가 '구조를 바꾸는 일'이 되어 페이지 배치까지 흔들린다.
  // 한 파트의 seqs[i] 자리에 cells[i]를 쓴다 — 붙여넣기는 이어진 자리를, 오려두기는 고른
  // 자리 그대로(구멍을 건너뛰며)를 준다.
  function pasteMelAtPart(part, seqs, cells) {
    const melRows = cellTextRows(part.melody);
    const st = part.cellStyles || (part.cellStyles = {});
    cells.forEach(function (cell, k) {
      const q = seqToCell(seqs[k]);
      if (q.gi >= melRows.length) return;               // 악보 끝을 넘는 몫
      while (melRows[q.gi].length < beatsAt(q.gi)) melRows[q.gi].push("");
      melRows[q.gi][q.ci] = cell.mel;
      // 서식은 '덮어쓰기' — 붙여넣은 자리의 옛 서식을 먼저 걷어야 원본과 같은 모습이 된다
      if (st[q.gi] && st[q.gi][q.ci]) { delete st[q.gi][q.ci]; pruneCellStyleIn(st, q.gi, q.ci); }
      const cs = cloneCellStyle(cell.style);   // 붙일 때도 새로 떠야 여러 번 붙여도 안 얽힌다
      if (cs) { st[q.gi] = st[q.gi] || {}; st[q.gi][q.ci] = cs; }
    });
    part.melody = melRows.map(function (g) { return g.join(" | "); }).join("\n");
  }
  // **담는 것은 파트별 덩이**(block[파트 오프셋][칸]) — 총보 네모는 여러 악기에 걸치므로
  // 한 줄짜리 배열로는 무엇이 어느 악기 것인지 잃는다. 파트보는 덩이가 하나뿐이다.
  function copyMelRange(cut) {
    const groups = selByPart();
    if (!groups.length || melSelLane === "ly") return false;
    stashActivePart();
    const block = groups.map(function (g) {
      const rows = cellTextRows(parts[g.p].melody);
      const st = parts[g.p].cellStyles || {};
      const cells = [];
      eachSelCell(g.ranges, function (gi, ci) {
        cells.push({
          mel: (rows[gi] && rows[gi][ci]) || "",
          style: cloneCellStyle(st[gi] && st[gi][ci])
        });
      });
      return cells;
    });
    melClip = { block: block };
    // 오려두기 = 복사 + **고른 그 자리들**을 빈 칸으로 덮기(흩어져 골랐으면 구멍은 그대로 둔다)
    if (cut) {
      editSelParts(function (part, ranges) {
        const seqs = []; eachSelCell(ranges, function (_gi, _ci, seq) { seqs.push(seq); });
        pasteMelAtPart(part, seqs, seqs.map(function () { return { mel: "", style: null }; }));
      });
    }
    return true;
  }
  // 붙여넣기 — 고른 곳의 **맨 앞 파트·맨 앞 칸**을 닻으로 삼아 덩이를 펼친다.
  // 칸은 이어진 자리에 차례로 놓는다(구멍을 건너뛰며 붙이면 무엇이 어디로 갈지 못 센다).
  function pasteMelClip() {
    const groups = selByPart();
    if (!groups.length || !melClip || !melClip.block || !melClip.block.length) return false;
    const startP = groups[0].p, startSeq = groups[0].ranges[0].lo;
    stashActivePart();
    melClip.block.forEach(function (cells, i) {
      const part = parts[startP + i];
      if (!part) return;                                // 악기 수를 넘는 몫은 버린다
      pasteMelAtPart(part, cells.map(function (_c, k) { return startSeq + k; }), cells);
    });
    hydrateActivePart();
    refreshEditorSlices();
    render();
    return true;
  }
  // 곁줄은 글자뿐이라 담을 것도 글자 하나뿐이다. 붙일 자리에 줄이 아직 없을 수도 있어
  // (내용 없이 시작한 악보) 넣을 게 있거나 이미 있을 때만 칸을 만든다.
  function pasteLyCells(start, cells) {
    pasteLyAt(cells.map(function (_c, k) { return start + k; }), cells);
  }
  function pasteLyAt(seqs, cells) {
    const lyRows = cellTextRows(lyricsFull);
    const nGak = cellTextRows(melodyFull).length;
    let touched = false;
    cells.forEach(function (txt, k) {
      const p = seqToCell(seqs[k]);
      if (p.gi >= nGak) return;                          // 악보 끝을 넘는 몫
      if (!txt && !(lyRows[p.gi] && lyRows[p.gi][p.ci])) return;
      while (lyRows.length <= p.gi) lyRows.push([]);
      while (lyRows[p.gi].length < beatsAt(p.gi)) lyRows[p.gi].push("");
      lyRows[p.gi][p.ci] = txt;
      touched = true;
    });
    if (touched) lyricsFull = lyRows.map(function (g) { return g.join(" | "); }).join("\n");
    render();
    refreshEditorSlices();
  }
  function copyLyRange(cut) {
    if (melSelLane !== "ly") return false;
    const seqs = selSeqs();
    if (!seqs.length) return false;
    const ly = cellTextRows(lyricsFull);
    const cells = seqs.map(function (seq) {
      const p = seqToCell(seq);
      return (ly[p.gi] && ly[p.gi][p.ci]) || "";
    });
    lyClip = cells;
    if (cut) pasteLyAt(seqs, cells.map(function () { return ""; }));
    return true;
  }

  // ---------- 셀 서식(배경색·테두리, 직접 입력) ----------
  // 정간 하나의 서식 항목(fill/border)이 둘 다 없으면 cellStyles에서 아예 지워서
  // 빈 {} 찌꺼기가 저장/되돌리기 스냅샷에 남지 않게 한다.
  function pruneCellStyleEntry(gi, ci) { pruneCellStyleIn(cellStyles, gi, ci); }
  // 어느 파트의 서식표든 같게 다듬는다(총보 네모는 남의 파트 표도 만진다)
  function pruneCellStyleIn(styles, gi, ci) {
    const row = styles[gi];
    if (!row || !row[ci]) return;
    const entry = row[ci];
    if (!entry.fill && !entry.border) {
      delete row[ci];
      if (!Object.keys(row).length) delete styles[gi];
    }
  }
  // 드래그로 고른 구간(startGi,startCi)~(endGi,endCi)의 정간마다 배경색을 적용(color가 null이면 지움).
  // 멜로디 전용 되돌리기 스택은 건드리지 않는다 — saveState()가 렌더마다 전체 상태를 스냅샷하므로
  // 앱 전체 되돌리기(Cmd/Ctrl+Z)가 색 변경도 그대로 커버한다.
  function applyCellFillSel(color) {
    editSelParts(function (part, ranges) {
      const st = part.cellStyles || (part.cellStyles = {});
      eachSelCell(ranges, function (gi, ci) {
        if (color) {
          st[gi] = st[gi] || {};
          st[gi][ci] = Object.assign({}, st[gi][ci], { fill: color });
        } else if (st[gi] && st[gi][ci]) {
          delete st[gi][ci].fill;
          pruneCellStyleIn(st, gi, ci);
        }
      });
    });
  }
  // 드래그로 고른 구간에서, 정간 하나의 순서 위치(seq)에 따라 어느 변을 건드릴지 계산.
  // 모드 넷뿐이다(예전 프리셋 '전체/바깥쪽'은 좌우를 건드려서 없앴다):
  //  · "sides": 지금 켠 가로줄 토글(위/아래)만 — 모양 바꾸기용.
  //  · "inner": 고른 구간의 '안쪽' 가로줄만(첫~끝 칸 사이 경계) — 합치기/나누기용.
  //    정간보를 '열이 하나뿐인 표'로 보고 구간 전체를 한 사각형처럼 다룬 것. 칸을 하나만
  //    고르면 안쪽이 없으므로 아무 일도 안 일어난다.
  //  · "erase": 좌우 벽 + 안쪽 가로줄 — [없애기]용. 합치기(안쪽만 지움)에 좌우까지 더한 것이라
  //    구간이 각에서 통째로 도려내진 빈 자리가 된다. 구간의 바깥 가로줄(첫 칸의 위·끝 칸의
  //    아래)은 일부러 빼둔다 — 그건 위아래 이웃 정간과 공유하는 선이라, 같이 지우면 남의 칸이
  //    열려버린다. 칸 하나만 골라도 좌우는 지워지므로 [합치기]와 달리 뭔가 일어난다.
  //  · "all": 네 변 전부 — [초기화]용. 옛 파일의 좌우 테두리도 이걸로 걷는다.
  function sidesForCellInRange(seq, lo, hi, mode) {
    if (mode === "all") return ["top", "right", "bottom", "left"];
    if (mode === "inner") return seq === hi ? [] : ["bottom"];
    if (mode === "erase") return seq === hi ? ["left", "right"] : ["left", "right", "bottom"];
    return ["top", "bottom"].filter(function (s) { return cellBorderSides[s]; });
  }
  // 드래그로 고른 구간의 정간마다 테두리를 적용(또는 지움).
  // 칠하기: spec = { width, style }. 지우기: spec = null (계산된 변만 지움).
  // **구간마다 따로 돈다** — 합치기·없애기의 '안쪽 가로줄'은 이어진 한 덩이 안의 이야기라
  // (sidesForCellInRange의 seq === hi), 흩어진 선택을 한 구간으로 뭉뚱그리면 그 사이의
  // 안 고른 칸까지 덩이에 끌려든다.
  function applyCellBorderSel(spec, mode) {
    editSelParts(function (part, ranges) {
      const st = part.cellStyles || (part.cellStyles = {});
      // **구간마다 따로 돈다** — 합치기·없애기의 '안쪽 가로줄'은 이어진 한 덩이 안의
      // 이야기라(sidesForCellInRange의 seq === hi), 여러 구간을 뭉뚱그리면 그 사이 칸까지
      // 덩이에 끌려든다. 총보 네모에서는 각마다 한 구간이므로 각마다 제 안쪽만 걸린다.
      ranges.forEach(function (r) {
        for (let seq = r.lo; seq <= r.hi; seq++) {
          const q = seqToCell(seq);
          const sides = sidesForCellInRange(seq, r.lo, r.hi, mode);
          if (!sides.length) continue;
          st[q.gi] = st[q.gi] || {};
          const entry = st[q.gi][q.ci] || {};
          const border = Object.assign({}, entry.border);
          sides.forEach(function (side) {
            if (spec) border[side] = { width: spec.width, style: spec.style };
            else delete border[side];
          });
          entry.border = Object.keys(border).length ? border : undefined;
          if (!entry.border) delete entry.border;
          st[q.gi][q.ci] = entry;
          pruneCellStyleIn(st, q.gi, q.ci);
        }
      });
    });
  }
  // 이중선의 안쪽 줄이 격자선에서 칸 안쪽으로 떨어지는 거리(선 중심 기준)
  // — 굵기에 비례하되 얇아도 흰 틈이 또렷이 보이게 최소값을 둔다
  function borderDoubleInset(w) { return Math.max(w * 1.6, 0.8); }
  // 모서리에서 이웃 변의 안쪽 줄과 만날 때 끝을 다듬는 양 — 이웃 줄의 중심이 아니라
  // 바깥 가장자리까지 닿게(중심까지만 자르면 모서리에 계단이 생긴다)
  function borderCornerTrim(spec) {
    const w = CELL_BORDER_WIDTH_PX[spec.width] || CELL_BORDER_WIDTH_PX.medium;
    return borderDoubleInset(w) - w / 2;
  }
  // 정간 i-1과 i 사이 가로줄이 '없애기'의 세로 마스크에 갉히는지 — 갉히면 마스크 뒤에 다시 그어야 한다.
  // 없애기의 좌우 마스크는 지운 구간의 바깥 경계 y에서 butt cap으로 끝나는데, 그 y에 놓인 가로줄은
  // 선 굵기의 '가운데'가 그 y라 아래(또는 위) 반쪽이 마스크에 물린다. 그러면 그 줄은 양 끝에서만
  // 반 굵기로 남아 '가는 줄 하나 + 가운데만 굵은 줄 하나'처럼 두 줄로 보였다.
  // 대강선·통줄은 이미 structuralSegs가 마스크 뒤에 다시 그어 멀쩡했고, 평범한 정간 가로줄(T_THIN)만
  // 한 번 그리고 마는 탓에 이 문제가 났다 — 같은 방식으로 되살린다.
  function cellBoundaryNibbled(gi, i, styles) {
    const row = (styles || cellStyles)[gi];   // styles = 파트별 서식표(총보에서 비활성 파트)
    if (!row) return false;
    const above = row[i - 1] && row[i - 1].border;
    const below = row[i] && row[i].border;
    // 이 줄 자체를 숨기는 중이면(합치기·없애기의 안쪽 줄) 되살리면 안 된다
    if ((above && above.bottom && above.bottom.style === "none") ||
        (below && below.top && below.top.style === "none")) return false;
    const erased = function (b) {
      return !!b && ((b.left && b.left.style === "none") || (b.right && b.right.style === "none"));
    };
    return erased(above) || erased(below);
  }
  // '없음'(줄 숨김) 마스크 폭 — 이 스타일만은 위에 선을 새로 그리지 않고 마스크만 남으므로,
  // 숨겨야 할 기존 격자선(각 세로선 T_THICK, 대강선 T_DAEGANG)보다 넉넉해야 말끔히 지워진다.
  // 다른 스타일의 마스크 폭은 drawBorderMask에서 따로 잡는다(넉넉하면 되레 해로워서).
  const BORDER_HIDE_MASK_W = (Math.max(T_THICK, T_DAEGANG) / 2 + 0.15) * 2 + 0.4;
  // 한 각(세로 열)의 커스텀 테두리를 선분 목록으로 모은다. 좌/우 세로선은 같은 굵기·종류로
  // 이어지는 칸끼리 한 선분으로 합친다 — 칸마다 따로 그리면 굵은 선·점선·이중선이 칸 경계에서
  // 끊겨 보인다. 그리기는 render 쪽에서 두 단계(마스크 전부 → 선 전부)로 나눠서 하는데,
  // 나중 칸의 흰 마스크가 먼저 그린 선의 모서리를 지우는 일이 없게 하기 위해서다.
  function collectCellBorderSegs(segs, gi, x, gridTop, cell, beats, styles) {
    const row = (styles || cellStyles)[gi];   // styles = 파트별 서식표(총보에서 비활성 파트)
    if (!row) return;
    ["left", "right"].forEach(function (side) {
      const sx = side === "left" ? x : x + cell;
      let runStart = 0, runKey = null, runSpec = null;
      for (let j = 0; j <= beats; j++) {
        const bs = (j < beats && row[j] && row[j].border) ? row[j].border[side] : null;
        const key = bs ? (bs.width + "|" + bs.style) : null;
        if (key === runKey) continue;
        if (runKey) {
          const seg = { x1: sx, y1: gridTop + runStart * cell, x2: sx, y2: gridTop + j * cell,
                        width: runSpec.width, style: runSpec.style, side: side };
          // 이중선의 안쪽 줄끼리는 모서리에서 만나 사각형을 이룬다 — 이웃 변(위/아래)도
          // 이중선이면 끝을 그 안쪽 줄 위치까지 다듬는다(안 그러면 서로를 지나쳐 #꼴로 교차).
          if (runSpec.style === "double") {
            const bs2 = row[runStart] && row[runStart].border;
            if (bs2 && bs2.top && bs2.top.style === "double") seg.y1 += borderCornerTrim(bs2.top);
            const be = row[j - 1] && row[j - 1].border;
            if (be && be.bottom && be.bottom.style === "double") seg.y2 -= borderCornerTrim(be.bottom);
          }
          segs.push(seg);
        }
        runStart = j; runKey = key; runSpec = bs;
      }
    });
    for (let j = 0; j < beats; j++) {
      const b = row[j] && row[j].border;
      if (!b) continue;
      ["top", "bottom"].forEach(function (side) {
        if (!b[side]) return;
        const y = gridTop + (side === "top" ? j : j + 1) * cell;
        const seg = { x1: x, y1: y, x2: x + cell, y2: y,
                      width: b[side].width, style: b[side].style, side: side };
        if (b[side].style === "double") {   // 좌/우가 이중선이면 모서리 다듬기(위 주석 참고)
          if (b.left && b.left.style === "double") seg.x1 += borderCornerTrim(b.left);
          if (b.right && b.right.style === "double") seg.x2 -= borderCornerTrim(b.right);
        }
        segs.push(seg);
      });
    }
  }
  function drawBorderMask(svg, s) {
    // 이중선은 격자선 자리에 바깥 줄을 덧그리고 안쪽에 한 줄을 더 긋는 방식이라
    // 밑에 깔린 격자선을 지울 일이 없다 — 마스크 없음(있으면 각 틀만 갉는다).
    if (s.style === "double") return;
    const w = CELL_BORDER_WIDTH_PX[s.width] || CELL_BORDER_WIDTH_PX.medium;
    let x1 = s.x1, y1 = s.y1, x2 = s.x2, y2 = s.y2;
    const horiz = (y1 === y2);
    // 마스크 폭 — '밑에 깔린 선을 가리는 데 필요한 만큼'이지, 넉넉할수록 좋은 게 아니다.
    // 마스크가 선보다 넓으면 그 차이만큼(양옆으로) 옆에서 맞닿는 선을 갉아 흰 틈을 남긴다.
    //  · 가로 테두리: 옆으로 넓어져도 나란한 선(정간 가로줄·대강선)만 스치므로 넉넉해도 된다.
    //    밑에 대강선(T_DAEGANG=0.45)이 깔렸을 수도 있어 w+0.4로 넉넉히 잡는다.
    //  · 세로 테두리: 정간 가로줄들이 옆에서 직각으로 맞닿는다 — 넉넉하면 그 끝이 0.2쯤
    //    잘려 '가로줄이 테두리에 안 닿는' 흰 틈이 생겼다. 밑의 각 세로선(T_THICK)만 겨우
    //    덮을 만큼으로 줄인다(선이 이미 그보다 굵으면 마스크도 선과 같은 폭이면 충분).
    const maskW = (s.style === "none") ? BORDER_HIDE_MASK_W
                : horiz ? w + 0.4
                : Math.max(w, T_THICK + 0.06);
    // 끝 처리 — square cap이면 끝을 maskW/2만큼 지나쳐 교차하는 각 세로선을 갉는데,
    // 그 위에 그리는 선은 더 얇아 다 못 덮는다 → 세로선에 위아래로 흰 틈이 남았다
    // (예전엔 '없음'에서만 막았다). butt cap으로 끝을 정확히 맞추고, 가로 마스크는
    // 세로선 반굵기만큼 안으로 들인다 — 안 지운 가로선 토막은 세로선 밑에 정확히 숨는다.
    if (horiz) { x1 += T_THICK / 2; x2 -= T_THICK / 2; }
    svg.appendChild(el("line", { x1: x1, y1: y1, x2: x2, y2: y2,
      stroke: "#fff", "stroke-width": maskW, "stroke-linecap": "butt" }));
  }
  function drawBorderStroke(svg, s) {
    if (s.style === "none") return;   // '없음'은 마스크만 — 그 자리 격자선을 숨긴다
    const w = CELL_BORDER_WIDTH_PX[s.width] || CELL_BORDER_WIDTH_PX.medium;
    if (s.style === "double") {
      // 이중선 — 바깥 줄 + 칸 안쪽으로 나란히 한 줄(전통 악보의 겹줄 표기).
      // 바깥 줄은 예전엔 아예 안 그리고 원래 격자선(정간 가로줄 T_THIN=0.14)에 기댔는데,
      // 안쪽 줄보다 가늘어 겹줄이 아니라 '격자선 옆에 줄 하나'로 보였다. '보통' 굵기로
      // 또렷하게 긋는다 — 고른 굵기는 안쪽 줄만 타고 바깥은 늘 보통이다.
      // 격자선 위에 덧그리는 것이라 마스크는 필요 없다(drawBorderMask가 double은 건너뜀).
      svg.appendChild(line(s.x1, s.y1, s.x2, s.y2, CELL_BORDER_WIDTH_PX.medium));
      // 안쪽 줄 — butt cap: square면 끝이 칸 밖(각 사이 여백)으로 삐져나온다.
      const off = borderDoubleInset(w);
      const dx = s.side === "left" ? off : s.side === "right" ? -off : 0;
      const dy = s.side === "top" ? off : s.side === "bottom" ? -off : 0;
      svg.appendChild(el("line", { x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy,
        stroke: "#000", "stroke-width": w, "stroke-linecap": "butt" }));
    } else {
      const ln = line(s.x1, s.y1, s.x2, s.y2, w);
      if (s.style === "dashed") ln.setAttribute("stroke-dasharray", (w * 2.5) + "," + (w * 1.8));
      svg.appendChild(ln);
    }
  }

  // 장단/가사 초기화 — 전용 되돌리기 버튼은 없앴다. render()마다 전역 스냅샷이 남으므로
  // 복구는 전역 되돌리기(Cmd/Ctrl+Z) 하나로 충분하다.
  function resetJangdan() {
    $("jangdan").value = "";
    reconcileJangdan();
    render();
  }
  function resetLyrics() {
    lyricsFull = "";
    reconcileLyrics();
    render();
    refreshEditorSlices();
  }

  // ---------- 상단 바: 새 문서 / 전체 초기화(새 문서 창 안) ----------
  // 종이 방향·정간 크기·간격 등 '레이아웃'은 그대로 두고, 선율·장단·가사·텍스트·셀 서식처럼
  // 곡마다 달라지는 '내용'만 지운다. 앱 전체 되돌리기(Cmd/Ctrl+Z)가 render()마다 스냅샷을
  // 찍어두므로 이 초기화도 그걸로 되돌릴 수 있다.
  function resetAllContent() {
    if (!confirmEditor("선율·장단·곁줄·텍스트·정간 서식을 모두 삭제하시겠습니까? 용지와 배치 설정은 유지됩니다.")) return;
    // 모든 파트의 내용을 지운다(악기 편성 자체는 레이아웃처럼 남긴다) — 전역 작업 사본은
    // hydrate가 빈 활성 파트를 따라간다. 먼저 stash: 지우지 않는 것(악기)까지 낡은 값으로
    // 되돌리지 않게 사본을 목록에 한 번 맞춰 두고 지운다.
    stashActivePart();
    parts.forEach(function (p) { p.melody = ""; p.lyrics = ""; p.cellStyles = {}; });
    hydrateActivePart();
    $("jangdan").value = "";
    customTexts = []; nextTextId = 1; textSel = null;
    gakNames = {}; gakNameOffs = {}; renderGakNameList();
    // 내용이 통째로 사라진 문서는 더 이상 그 게시물이 아니다 — 여기서 손을 떼지 않으면
    // 백지가 된 악보로 남들이 보고 있는 게시물을 덮어쓸 수 있다(되돌리기로 같이 살아난다).
    pubId = null;
    reconcileMelody(); reconcileJangdan(); reconcileLyrics();
    refreshEditorSlices();
    if (inputMode === "editor") syncActiveFromCursor();
    render();
  }
  // ---------- 새 문서 마법사 ----------
  // '새 문서' 버튼과, 저장된 작업이 전혀 없는 첫 실행 둘 다에서 쓴다. 정간보의 가장 기본적인
  // 뼈대(정간 수·대강·총 각 수·제목·부제·장단 사용 여부)를 먼저 정하고 시작하게 한다.
  const NEWDOC_PENDING_KEY = "jgb_newdoc_pending_v1";
  // opts.fromNewDoc — 상단바 [새 문서]로 연 경우. 그때만 ① 창 아래 [지금 틀 그대로 내용만 지우기]
  // (전체 초기화, 2026-10-13 설정 › 기본 탭에서 이리로)를 보이고 ② [기본 틀 만들기]에서 '지금 작업이
  // 사라진다'를 묻는다. 예전엔 창을 열기 **전에** 물었는데, 그러면 내용만 지우는 길을 고를 때
  // 확인 창이 두 번 뜬다. 첫 실행(지울 것이 없다)에는 둘 다 없다.
  // 새 문서 창에서만 바꾸는 입력 방식. 돌아왔을 때 정간보 쪽 입력값은 그대로 둔다.
  function staffStartForm(fromNewDoc) {
    const help = $("ndStaffHelp"), groups = $("ndGroups");
    let previous = "4";
    function showHelp(on) {
      help.hidden = !on;
      $("ndHelp").setAttribute("aria-expanded", String(on));
    }
    function sync() {
      const single = $("ndBar").value === "gak";
      if (!groups.disabled) previous = groups.value;
      groups.disabled = single;
      groups.value = single ? "1" : previous;
      $("ndSummary").textContent = "한 각 " + (+$("ndTime").value * +groups.value) + "정간 · 한 정간에 4분음표 1개";
    }
    function switchForm(on) {
      $("ndHeading").textContent = on ? "오선보로 시작" : "새 문서 만들기";
      $("ndStaff").hidden = $("ndHelp").hidden = $("ndRegular").hidden = on;
      $("ndBack").hidden = $("ndStaffForm").hidden = !on;
      $("ndResetContent").style.display = fromNewDoc && !on ? "" : "none";
      $("ndCreate").textContent = on ? "시작하기" : "기본 틀 만들기";
      showHelp(on);
      sync();
    }
    $("ndHelp").onclick = () => showHelp(help.hidden);
    $("ndStaff").onclick = () => { switchForm(true); $("ndTime").focus(); };
    $("ndBack").onclick = () => { switchForm(false); $("ndStaff").focus(); };
    $("ndTime").onchange = $("ndBar").onchange = groups.onchange = sync;
    $("ndTime").value = "3";
    $("ndBar").value = "daegang";
    groups.disabled = false;
    groups.value = "4";
    switchForm(false);
  }

  function openNewDocWizard(onCreate, opts) {
    const modal = $("newDocModal");
    const fromNewDoc = !!(opts && opts.fromNewDoc);
    staffStartForm(fromNewDoc);
    $("ndResetContent").onclick = function () {
      modal.style.display = "none";
      resetAllContent();   // 제 confirm + ⌘Z가 안전장치
    };
    modal.querySelector(".nd-optional").open = false;
    $("ndBeats").value = "12";
    dgWizard.reset();
    $("ndGakCount").value = "";   // 비워두면 기본 8각 = 한 줄 (placeholder로 안내)
    $("ndTitle").value = "";      // 비워두면 제목 없음
    $("ndTitleLayout").value = "side";
    $("ndSubtitle").value = "";
    const presetSelect = $("ndJangdanPreset");
    presetSelect.value = "";
    presetSelect.onchange = function () {
      const p = presetSelect.value !== "" && presetSelect.value !== "blank"
        ? jangdanPresets()[Number(presetSelect.value)] : null;
      if (p) {
        $("ndBeats").value = String(p.beats);
        $("ndDaegang").value = p.daegang || String(p.beats);
        dgWizard.refresh();
      }
    };
    // 틀을 직접 수정하면 선택한 장단의 기호를 다른 칸 수에 억지로 넣지 않는다.
    function useCustomFrame() {
      if (presetSelect.value !== "") presetSelect.value = "blank";
    }
    $("ndBeats").oninput = function () {
      useCustomFrame();
      if (this.value && this.validity.valid) dgWizard.resize();
    };
    // 악기 편성(선택) — 행마다 악기 고르기 + 이름 칸. 비워 두면 악기 구분 없이 시작.
    const ndList = $("ndParts");
    ndList.innerHTML = "";
    function ndAddPartRow() {
      const row = document.createElement("div");
      row.className = "tx-item";
      const sel = document.createElement("select");
      [["all", "악기 선택"]].concat(Object.keys(INSTRUMENT_PRIORITY).map(function (k) { return [k, k]; }))
        .forEach(function (pair) {
          const o = document.createElement("option");
          o.value = pair[0]; o.textContent = pair[1]; sel.appendChild(o);
        });
      const nm = document.createElement("input");
      nm.type = "text"; nm.placeholder = "이름 (선택 — 예: 노래)";
      nm.title = "총보에서 열 위에 붙는 이름 — 비우면 악기 이름으로 부릅니다";
      const del = document.createElement("button");
      del.type = "button"; del.className = "tx-del"; del.textContent = "✕"; del.title = "이 악기 빼기";
      del.addEventListener("click", function () { row.remove(); });
      row.appendChild(sel); row.appendChild(nm); row.appendChild(del);
      ndList.appendChild(row);
    }
    $("ndPartAdd").onclick = ndAddPartRow;
    modal.style.display = "flex";
    $("ndCreate").onclick = function () {
      if ($("ndStaffForm").hidden && !dgWizard.refresh(true)) { $("ndDaegang").focus(); return; }
      if (fromNewDoc && !confirmEditor("새 문서를 만드시겠습니까? 현재 문서의 제목, 배치 설정 및 악보 내용이 모두 초기화됩니다.")) return;
      const answers = {
        beats: Math.max(1, parseInt($("ndBeats").value) || 12),
        daegang: $("ndDaegang").value.trim() || DAEGANG_PRESET[+$("ndBeats").value] || "",
        daegangLine: $("ndDaegangLine").value,
        daegangDefault: dgWizard.isAuto(),
        gakCount: Math.max(1, parseInt($("ndGakCount").value) || 8),
        title: $("ndTitle").value.trim(),
        titleLayout: $("ndTitleLayout").value,
        subtitle: $("ndSubtitle").value.trim(),
        wantJangdan: presetSelect.value !== "",
        jangdanPreset: presetSelect.value !== "" && presetSelect.value !== "blank"
          ? jangdanPresets()[Number(presetSelect.value)] : null,
        // 악기 편성 — 리로드를 건너 applyNewDocAnswers에 닿아야 하므로 값만 담는다
        parts: Array.from(ndList.children).map(function (row) {
          return { instrument: row.querySelector("select").value,
                   name: row.querySelector("input").value.trim() };
        })
      };
      if (!$("ndStaffForm").hidden) {
        const time = +$("ndTime").value, count = +$("ndGroups").value;
        answers.staff = { time, count };
        answers.beats = time * count;
        answers.daegang = Array(count).fill(time).join(" ");
        answers.daegangLine = "solid";
        answers.daegangDefault = false;
        answers.gakCount = 8;
        answers.wantJangdan = false;
        answers.jangdanPreset = null;
        answers.parts = [];
      }
      modal.style.display = "none";
      track("doc_new", { v: answers.beats + "beats" });
      onCreate(answers);
    };
    $("ndCancel").onclick = function () { modal.style.display = "none"; };
  }
  // 마법사에서 고른 값을 실제 필드에 반영 — 첫 실행(리로드 없이 바로) / 새 문서(리로드 뒤) 공용.
  function applyNewDocAnswers(a) {
    if (!a) return;
    $("beats").value = a.beats;
    $("daegang").value = a.daegang;
    $("daegangLine").value = a.daegangLine || "solid";
    daegangAuto = a.daegangDefault ? a.daegang : "";
    $("gakCount").value = a.gakCount;
    // 마법사에서 정한(또는 기본 8) 각 수를 '사용자가 정한 값'으로 취급해야 페이지 채움
    // (capacity)으로 덮이지 않고 그대로 유지된다
    gakUserSet = true;
    $("title").value = a.title;
    $("titleLayout").value = a.titleLayout || "side";
    $("subtitle").value = a.subtitle;
    $("wantJangdan").checked = !!a.wantJangdan;
    if (a.staff) startStaffEntry(a.staff);
    if (a.wantJangdan && a.jangdanPreset) {
      $("beats").value = a.jangdanPreset.beats;
      // 장단의 구음은 유지하면서 사용자가 마법사에서 조절한 대강을 적용한다.
      $("jangdan").value = a.jangdanPreset.jangdan;
    }
    // 악기 편성 — 마법사에서 고른 악기들로 파트를 짠다. 안 골랐으면 지금처럼 파트 1개.
    // 둘 이상이면 총보 보기로 시작 — 여러 악기를 골랐다는 건 총보를 원한다는 뜻이라서.
    if (Array.isArray(a.parts) && a.parts.length) {
      parts = a.parts.map(function (sp) {
        const p = newPart(typeof sp.name === "string" ? sp.name : "");
        p.instrument = (sp.instrument && (sp.instrument === "all" || INSTRUMENT_PRIORITY[sp.instrument]))
          ? sp.instrument : "all";
        return p;
      });
      activePart = 0;
      setOrnInstrument(parts[0].instrument, { silent: true });
      hydrateActivePart();
      $("scoreView").checked = parts.length > 1;
      renderPartsList();
    }
    // 빈 파트도 화면과 같은 길이로 시작해야 장단만 입력한 총보에서
    // 모든 열의 재생 위치와 장구 반복이 첫 정간을 넘어간다.
    reconcileMelody(); reconcileJangdan(); reconcileLyrics();
    if (Array.isArray(a.parts) && a.parts.length) {
      parts.forEach(function (p) { p.melody = melodyFull; });
    }
    render();
    refreshEditorSlices();
    saveState();
  }
  // 새 문서 — 다른 프로그램의 'File > New'처럼, 마법사로 뼈대를 정하고, 임시저장 여부를 물은 뒤
  // 제목·레이아웃까지 포함해 모두 처음 상태(localStorage 없는 첫 실행과 동일)로 되돌린다.
  function startNewDocument() {
    openNewDocWizard(function (answers) {
      if (confirmEditor("현재 악보를 임시 저장하시겠습니까?")) snapSave();
      localStorage.setItem(NEWDOC_PENDING_KEY, JSON.stringify(answers));
      localStorage.removeItem(LS_KEY);
      location.reload();
    }, { fromNewDoc: true });
  }
  $("btnNewDoc").addEventListener("click", startNewDocument);   // 상단바 1급 버튼
  // 실행 취소/다시 실행 버튼은 없앴다 — ⌘/Ctrl+Z·⇧Z 단축키로만 한다(문패 옆을 비우려고).
  // 단축키 배선은 아래 '되돌리기' 절에 그대로 있고, 도움말 '단축키' 탭이 안내한다.

  // ---------- 색상 (색상 테마 + 다크 모드, 상단바 #screenPop 메뉴) ----------
  // 색은 전부 CSS 역할 변수라 body 클래스 하나로 UI 전체가 갈아입는다: 밝은 테마는
  // body.theme-*(미색은 클래스 없음 = :root 기본), 다크는 body.dark. 다크 규칙이 CSS에서
  // 테마보다 뒤라 늘 이기므로 테마는 밝은 화면의 색조만 정한다(다크를 꺼야 보인다).
  // 둘 다 앱 설정(localStorage)이고 문서 상태(collectState)에는 넣지 않는다 — 곡을
  // 바꾸거나 남의 파일을 열어도 내 화면 설정은 그대로여야 해서(다크가 원래 그랬다).
  // 악보(종이)는 별도 흰색 SVG라 어느 테마·모드에서든 흰 종이(인쇄·PNG도 안 바뀜).
  const DARK_LS_KEY = "jgb_dark_v1";
  const THEME_LS_KEY = "jgb_theme_v1";
  // 키 = localStorage 값, cls = body 클래스(미색은 없음 = :root 기본), btn = 메뉴 항목 id.
  // 표시 이름(미색·은청색·옥색)은 index.html 메뉴 항목에만 있다 — 버튼 글씨는 '색상' 고정이라
  // JS가 이름을 쓸 일이 없다(지금 테마는 메뉴 안 .sel 표시가 말한다). 키·클래스는 옛 물건
  // 이름(hanji/crystal/celadon) 그대로 — 저장값 호환 때문이니 표시 이름에 맞춰 갈지 말 것.
  // 테마를 늘릴 땐 여기 + styles.css body.theme-* + index.html 항목 세 곳을 함께.
  const THEMES = {
    hanji:   { cls: "",              btn: "themeHanji" },
    crystal: { cls: "theme-crystal", btn: "themeCrystal" },
    celadon: { cls: "theme-celadon", btn: "themeCeladon" },
  };
  function applyTheme(name) {
    if (!THEMES[name]) name = "hanji";
    Object.keys(THEMES).forEach(function (k) {
      if (THEMES[k].cls) document.body.classList.toggle(THEMES[k].cls, k === name);
      const b = $(THEMES[k].btn);
      if (b) b.classList.toggle("sel", k === name);   // 메뉴에서 지금 테마 표시
    });
    return name;
  }
  function applyDark(on) {
    document.body.classList.toggle("dark", !!on);
    // 메뉴 항목 글씨가 '누르면 갈 모드'를 말한다(아이콘 해/달은 지금 모드 — CSS가 전환)
    if ($("darkModeItem")) $("darkModeItem").textContent = on ? "밝은 화면으로" : "어두운 화면으로";
  }
  try { applyTheme(localStorage.getItem(THEME_LS_KEY) || "hanji"); } catch (e) { applyTheme("hanji"); }
  try { applyDark(localStorage.getItem(DARK_LS_KEY) === "1"); } catch (e) {}
  Object.keys(THEMES).forEach(function (k) {
    const b = $(THEMES[k].btn);
    if (b) b.addEventListener("click", function () {
      const name = applyTheme(k);
      try { localStorage.setItem(THEME_LS_KEY, name); } catch (e) {}
      track("theme", { v: name });
    });
  });
  if ($("darkModeItem")) $("darkModeItem").addEventListener("click", function () {
    const on = !document.body.classList.contains("dark");
    applyDark(on);
    try { localStorage.setItem(DARK_LS_KEY, on ? "1" : "0"); } catch (e) {}
  });

  // ---------- 마우스 모드: 입력(클릭 편집) / 선택(클릭도 구역 선택) / 이동(악보 잡고 팬) ----------
  // 이동 모드에선 body.pan-mode가 악보 클릭을 막고(CSS), 여기서 #sheetArea를 끌어 스크롤을
  // 옮긴다. 편집 상호작용과 겹치지 않게 팬은 이동 모드에서만 동작한다.
  //
  // ★ 예전엔 [선택]·[이동] 둘이었고 그 [선택]이 하는 일은 사실 **입력**이었다. 진짜 구역
  //   선택은 버튼 없는 드래그 제스처뿐이라 이름과 동작이 어긋났고, 정간 서식 창이 열렸을
  //   때만 '클릭=선택'이 되는 숨은 예외(cellStyleMode)가 따로 있었다. 셋으로 가르며 그
  //   예외가 곧 [선택] 모드가 됐다 — **정간 서식 창이 열려 있으면 모드 값과 무관하게
  //   선택**이고(selectModeOn), 창을 닫으면 고르던 모드로 저절로 돌아간다.
  //   모드는 '내가 지금 어떻게 만지나'라 문서에도 앱 설정에도 안 남는다(늘 입력으로 시작).
  // var인 건 이 절이 파일 아래쪽(1500줄대)에 있어서다 — 위쪽의 updateHighlight()가 이 값을
  // 읽는데, let이면 로드 도중에 그 함수가 불릴 때 '아직 안 만들어진 변수'라 예외가 난다(TDZ).
  // var는 hoisting되어 undefined로 읽히므로 그때는 노란 표시가 조용히 안 뜰 뿐이다
  // (js/vendor 지연 로드의 vrvTk가 같은 까닭으로 var다).
  var cursorMode = "input";                  // "input" | "select" | "pan" | "listen"
  let listenSession = null;                   // 이전 모드와 일회성 시작 위치. 문서에는 저장하지 않는다.
  // 입력 모드가 아닐 때 접어 둔 '무엇을 넣는' 도구창 — 입력으로 돌아오면 그대로 되살린다
  let cursorStashedWin = null;
  // 井 율/시김새 · 傍 곁줄 · 長 장단 · 章 · 文 — **넣는** 창들. 정간 서식은 여기 없다:
  // 그건 '고른 구간에 무엇을 하나'라 선택 모드의 짝이므로 모드를 바꿔도 닫지 않는다.
  const CURSOR_INPUT_WINS = ["paletteCol", "lyricsArea", "jangdanArea", "gakNameArea", "textArea"];
  function selectModeOn() { return cursorMode !== "listen" && (cursorMode === "select" || cellStyleMode()); }
  // ── 미끄러지는 손잡이(.seg-thumb, 2026-10-12) — 마우스 모드·설정 탭 두 곳 ──
  // 고른 칸 뒤에 흰 손잡이 한 조각을 깔고, 고른 칸이 바뀌면 그 자리로 미끄러뜨린다.
  // 칸이 줄바꿈·폭 변화로 움직일 수 있어 ResizeObserver로 다시 맞춘다(그때는 미끄러지지 않고
  // 곧장 앉는다 — 레이아웃이 바뀌는 중에 손잡이만 따로 움직이면 어색하다).
  function segThumb(wrap, onSel) {
    if (!wrap) return;
    let th = wrap.querySelector(":scope > .seg-thumb");
    if (!th) {
      th = document.createElement("span"); th.className = "seg-thumb no-anim"; th.setAttribute("aria-hidden", "true");
      wrap.insertBefore(th, wrap.firstChild);
      wrap.classList.add("has-thumb");
      if (window.ResizeObserver) new ResizeObserver(function () { segThumbPlace(wrap, onSel, false); }).observe(wrap);
    }
    segThumbPlace(wrap, onSel, true);
  }
  function segThumbPlace(wrap, onSel, animate) {
    const th = wrap.querySelector(":scope > .seg-thumb");
    const on = wrap.querySelector(":scope > " + onSel);
    if (!th) return;
    if (!on || !on.offsetWidth) { th.style.opacity = "0"; return; }
    if (!animate || th.style.opacity === "0" || !th.style.width) th.classList.add("no-anim");
    th.style.opacity = "";
    th.style.width = on.offsetWidth + "px";
    th.style.height = on.offsetHeight + "px";
    th.style.transform = "translate(" + on.offsetLeft + "px," + on.offsetTop + "px)";
    if (th.classList.contains("no-anim")) { void th.offsetWidth; th.classList.remove("no-anim"); }
  }
  function refreshCursorBtns() {
    const pan = cursorMode === "pan", listening = cursorMode === "listen", sel = !pan && selectModeOn();
    if ($("cursorInput")) $("cursorInput").classList.toggle("on", !pan && !sel && !listening);
    const sb = $("cursorSelect");
    if (sb) {
      // 선택 모드로 **저절로** 넘어가는 길이 있다(정간 서식 창·[내용 지우기]) — 그 순간 [선택]이
      // 한 번 번져 '지금 모드가 바뀌었다'를 보인다. 켜짐 표시(.on)만으로는 눈에 안 들어왔다.
      if (sel && !sb.classList.contains("on")) {
        sb.classList.remove("mode-ping"); void sb.offsetWidth; sb.classList.add("mode-ping");
      }
      sb.classList.toggle("on", sel);
    }
    if ($("cursorPan")) $("cursorPan").classList.toggle("on", pan);
    $("cursorPlay").classList.toggle("on", listening);
    document.querySelectorAll(".mouse-mode-tabs .cursor-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.classList.contains("on")));
    });
    segThumb(document.querySelector(".mouse-mode-tabs"), ".cursor-btn.on");
  }
  function setCursorMode(mode) {
    if (listenSession) exitListenMode();
    if (mode !== "input" && cellEditInput) commitCellEditor(false);   // 편집 카드 열려 있으면 정리
    cursorMode = mode;
    document.body.classList.toggle("pan-mode", mode === "pan");
    // 입력 모드를 벗어나면 **넣는 도구창은 접는다** — 고르거나 화면을 옮기는 중에 입력
    // 팔레트가 떠 있으면 지금 무엇을 하는 모드인지가 흐려진다(2026-08-26 사용자 지적).
    // 입력을 누르면 마지막 입력 도구를 연다. 정간 서식은 입력 도구로 교체한다.
    if (mode !== "input") {
      const open = CURSOR_INPUT_WINS.filter(function (id) {
        const w = $(id); return w && w.classList.contains("win-open");
      })[0];
      if (open) { cursorStashedWin = open; activateDirectPanel(null); }
    } else if (document.body.classList.contains("input-direct")) {
      const open = CURSOR_INPUT_WINS.find(function (id) { return $(id).classList.contains("win-open"); });
      const target = open || cursorStashedWin || lastInputPanel;
      cursorStashedWin = null;
      exitOrnEditMode();
      activateDirectPanel(target);
    }
    refreshCursorBtns();
    // **이동으로 들어가면 골라 둔 구간을 비운다**(2026-08-30 사용자 요청). 화면을 옮기는
    // 모드에서는 그 파란 상자로 할 수 있는 일이 하나도 없어, 남아 있으면 '아직 골라져
    // 있다'는 거짓말만 한다 — 노란 '편집 자리' 표시를 입력 모드에서만 그리는 것과 같은
    // 잣대다. 여기서만 **비우고**(그리기만 접는 게 아니라) 다시 그린다.
    //  · 어느 모드에서 골랐든 마찬가지다 — 같은 파란 상자가 온 데를 거쳐 왔다고 다르게
    //    굴면 그 표시가 무슨 뜻인지 흐려진다.
    //  · 클립보드(melClip·lyClip)는 그대로 둔다 — 복사해 둔 것은 선택과 다른 물건이라
    //    이동으로 화면을 옮긴 뒤 자리를 다시 골라 붙여넣을 수 있어야 한다.
    if (mode === "pan" && hasSel()) { clearSel(); render(); return; }
    // 노란 '편집 자리' 표시는 입력 모드에서만 뜬다(updateHighlight) — 모드를 바꾼 그 순간
    // 반영되어야 하므로 여기서 한 번 부른다. 다시 그리는 것보다 훨씬 싸다.
    updateHighlight();
    refreshMelSelBtns();
  }
  if ($("cursorInput")) $("cursorInput").addEventListener("click", function () { setCursorMode("input"); });
  if ($("cursorSelect")) $("cursorSelect").addEventListener("click", function () { setCursorMode("select"); });
  if ($("cursorPan")) $("cursorPan").addEventListener("click", function () { setCursorMode("pan"); });
  // 악보가 화면보다 좁아 가로 스크롤 여지가 없을 땐 시트 자체를 옆으로 밀어(translate) 둘 수
  // 있게 한다 — 팔레트 창에 가리는 악보를 옆에 치워두는 용도. 줌이 바뀌면 범위 안으로 되돌림.
  // translate는 transform(scale)과 별개 속성이라 줌과 안 겹치고, #sheet의 transform 트랜지션도 안 탄다.
  let sheetShiftX = 0;
  function clampSheetShift() {
    const area = $("sheetArea"), sheet = $("sheet");
    if (!area || !sheet) return;
    // 폭은 rect 대신 레이아웃 폭×배율로 — 줌 트랜지션(.08s) 중간 값에 흔들리지 않게
    const scaledW = sheet.offsetWidth * viewZoom;
    const half = Math.max(0, (area.clientWidth - scaledW) / 2);
    sheetShiftX = Math.max(-half, Math.min(half, sheetShiftX));
    // 가운데를 기준으로 확대한 종이의 왼쪽 끝이 스크롤 범위 밖으로 넘어가지 않게 한다.
    const pad = parseFloat(getComputedStyle(area).paddingLeft) || 0;
    const overflow = Math.max(0, (scaledW - area.clientWidth) / 2 + pad);
    sheet.style.translate = (overflow + sheetShiftX) + "px 0px";
  }
  (function () {
    const area = $("sheetArea");
    if (!area) return;
    let panning = false, sx = 0, sy = 0, sl = 0, st = 0, baseShift = 0;
    area.addEventListener("pointerdown", function (e) {
      if (!document.body.classList.contains("pan-mode")) return;
      if (e.button !== undefined && e.button !== 0) return;
      // 악보 위에 떠 있는 컨트롤(줌·재생 바, 시김새·텍스트 조정 패널, 입력 카드)은 팬 대상에서 제외
      if (e.target.closest(".float-bar, .orn-panel, .cell-editor, #playPop")) return;
      panning = true;
      document.body.classList.add("panning");
      sx = e.clientX; sy = e.clientY; sl = area.scrollLeft; st = area.scrollTop;
      baseShift = sheetShiftX;
      try { area.setPointerCapture(e.pointerId); } catch (_e) {}
      e.preventDefault();
    });
    area.addEventListener("pointermove", function (e) {
      if (!panning) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      area.scrollTop = st - dy;
      // 가로: 스크롤 여지가 있으면 스크롤, 없으면 시트를 민다(둘 다일 일은 없음)
      if (area.scrollWidth > area.clientWidth) {
        area.scrollLeft = sl - dx;
      } else {
        sheetShiftX = baseShift + dx;
        clampSheetShift();
      }
    });
    function endPan(e) {
      if (!panning) return;
      panning = false;
      document.body.classList.remove("panning");
      try { area.releasePointerCapture(e.pointerId); } catch (_e) {}
    }
    area.addEventListener("pointerup", endPan);
    area.addEventListener("pointercancel", endPan);
  })();

  // ---------- 정간 위 인라인 입력(선율) ----------
  function currentCellText(gi, ci) {
    const p = parseMelodyOffsets(melodyFull);
    return (p[gi] && p[gi][ci]) ? p[gi][ci].text : "";
  }

  // 한 정간의 내용을 바꾸고 텍스트 에디터·격자에 반영(양방향 동기화)
  function setCellText(gi, ci, val) {
    val = String(val).replace(/[|\n]+/g, " ").replace(/\s+/g, " ").trim();
    const rows = parseMelodyOffsets(melodyFull).map(function (g) {
      return g.map(function (c) { return c.text; });
    });
    while (rows.length <= gi) rows.push([]);
    while (rows[gi].length <= ci) rows[gi].push("");
    rows[gi][ci] = val;
    while (rows[gi].length < beatsAt(gi)) rows[gi].push("");   // 편집한 각은 그 각의 정간 수만큼 칸 채움
    melodyFull = rows.map(function (g) { return g.join(" | "); }).join("\n");
    render();
    refreshEditorSlices();
  }

  // 정간 클릭 → 에디터 커서를 그 정간으로 (focusTa=true면 에디터에 포커스까지)
  // 직접 입력 모드에서도 커서를 따라가게 해서, 각 추가·삭제가 늘 '클릭한 각' 기준으로 동작한다.
  function setEditorCursorToCell(gi, ci, focusTa) {
    activeArea = "mel";
    activeGak = gi; activeCellIdx = ci; activeRow = -1; activeRows = 1;
    updateHighlight();
    // 해당 각이 있는 페이지 조각으로 전환
    let p = edPage;
    for (let i = 0; i < pageGakRanges.length; i++) {
      if (gi >= pageGakRanges[i].start && gi < pageGakRanges[i].end) { p = i; break; }
    }
    if (p !== edPage) setEdPage(p, { noScroll: true });
    const ta = $("melody");
    const local = gi - (edRange ? edRange.start : 0);
    const cells = parseMelodyOffsets(ta.value)[local] || [];
    const c = cells[Math.min(ci, Math.max(0, cells.length - 1))];
    if (focusTa) {
      // 아래 독이 선율 탭이 아니면 전환
      const railBtn = document.querySelector('#dockRail .rail-btn[data-panel="melodyArea"]');
      if (railBtn && !railBtn.classList.contains("active")) railBtn.click();
      ta.focus();
    }
    caretAtCellEnd(ta, c);
  }

  // ---------- 정간 위 인라인 입력(장단) — 장단은 맨 처음 각 옆 한 줄뿐이라 gi는 늘 0 ----------
  function currentJangdanText(gi, ci) {
    const p = parseMelodyOffsets($("jangdan").value)[0] || [];
    return p[ci] ? p[ci].text : "";
  }
  function setJangdanText(gi, ci, val) {
    val = String(val).replace(/[|\n]+/g, " ").replace(/\s+/g, " ").trim();
    const beats = defBeats();   // 장단 줄은 곡의 장단 — 첫 각이 짧아도 온전한 한 각이다
    const cells = parseMelodyOffsets($("jangdan").value)[0] || [];
    const arr = cells.map(function (c) { return c.text; });
    while (arr.length <= ci) arr.push("");
    arr[ci] = val;
    while (arr.length < beats) arr.push("");
    $("jangdan").value = arr.join(" | ");
    render();
  }
  function setJangdanCursor(gi, ci, focusTa) {
    activeArea = "jd"; activeGak = 0; activeCellIdx = ci; activeRow = -1; activeRows = 1;
    updateHighlight();
    const ta = $("jangdan");
    if (focusTa) {
      const railBtn = document.querySelector('#dockRail .rail-btn[data-panel="jangdanArea"]');
      if (railBtn && !railBtn.classList.contains("active")) railBtn.click();
      ta.focus();
    }
    const cells = parseMelodyOffsets(ta.value)[0] || [];
    const c = cells[Math.min(ci, Math.max(0, cells.length - 1))];
    caretAtCellEnd(ta, c);
  }

  // ---------- 장단 프리셋 (정악 장단 고르기) ----------
  // 목록은 js/jangdan-presets.js가 들고 있다(사람이 직접 고치는 파일). 여기는 '고르면
  // 무엇이 바뀌나'만 맡는다.
  //
  // **정간 수·대강·장단 줄 셋이 함께 바뀐다**(2026-08-21 사용자 확정) — 장단은 곧 각의
  // 틀이라(20정간 여민락, 12정간 취타, 16정간 가곡…) 장단만 갈아 끼우면 칸이 안 맞아
  // 잘리거나 남는다. 대신 이미 적어 둔 선율의 정간 수가 달라지는 경우에는 **한 번 묻는다**
  // — 정간 수가 바뀌면 그 선율의 칸 나눔이 통째로 달라지기 때문이다.
  //
  // 장단 창과 새 문서 창에서 같은 목록을 사용한다.
  function jangdanPresets() {
    return Array.isArray(window.JGB_JANGDAN) ? window.JGB_JANGDAN : [];
  }

  function buildJangdanPresetMenu() {
    const sel = $("jangdanPreset");
    if (!sel) return;
    const list = jangdanPresets();
    if (!list.length) { sel.closest(".ribbon-select-group").hidden = true; return; }
    // 정간 수를 이름 옆에 적어 둔다 — 고르기 전에 '각이 몇 칸이 되는지'가 보여야
    // 지금 쓰던 곡과 맞는지 알 수 있다.
    // 같은 틀은 곡명을 함께 적어 한 항목으로, 목록은 정간 수별로 묶는다.
    appendJangdanPresetOptions(sel, list);
    appendJangdanPresetOptions($("ndJangdanPreset"), list);
  }
  function appendJangdanPresetOptions(sel, list) {
    // 같은 정간 수라도 대강이나 타점이 다르면 별도 항목이다.
    const patterns = new Map();
    const nameCounts = new Map();
    list.forEach(p => nameCounts.set(p.name, (nameCounts.get(p.name) || 0) + 1));
    list.forEach(function (p, i) {
      const key = JSON.stringify([p.beats, (p.daegang || "").trim().split(/\s+/).filter(Boolean),
        p.jangdan.split("|").map(c => c.trim().replace(/\s+/g, " "))]);
      if (!patterns.has(key)) patterns.set(key, { index: i, beats: p.beats, names: [] });
      const name = nameCounts.get(p.name) > 1 && p.group ? p.group + " " + p.name :
        p.group === "가곡" ? "가곡 " + p.name : p.name;
      patterns.get(key).names.push(name);
    });
    let box, currentBeats;
    Array.from(patterns.values()).sort((a, b) => a.beats - b.beats).forEach(function (p) {
      if (p.beats !== currentBeats) {
        currentBeats = p.beats;
        box = document.createElement("optgroup");
        box.label = p.beats + "정간";
        sel.appendChild(box);
      }
      const op = document.createElement("option");
      op.value = String(p.index);
      op.textContent = p.names.join(" · ") + " (" + p.beats + "정간)";
      op.title = op.textContent;
      box.appendChild(op);
    });
  }

  function applyJangdanPreset(i) {
    const p = jangdanPresets()[i];
    if (!p) return;
    // 선율이 이미 있고 정간 수가 달라지면 묻는다 — 칸 나눔이 통째로 달라지므로.
    // 빈 악보(아직 아무것도 안 적음)에서는 묻지 않는다. 물어야 할 것이 없다.
    stashActivePart();
    const hasNotes = parts.some(function (q, k) {
      return ((k === activePart ? melodyFull : q.melody) || "").replace(/[|\s]/g, "") !== "";
    });
    if (hasNotes && defBeats() !== p.beats) {
      const label = (p.group ? p.group + " " : "") + p.name;
      if (!confirmEditor("‘" + label + "’은 한 각이 " + p.beats + "정간입니다.\n" +
                   "현재 악보의 정간 수(" + defBeats() + "정간)를 변경하면 입력한 선율의 정간 배치가 달라집니다.\n" +
                   "정간 수를 변경하시겠습니까?")) {
        return;
      }
    }
    $("beats").value = String(p.beats);
    $("daegang").value = p.daegang || "";
    daegangAuto = p.daegang || "";   // '자동으로 채운 값'으로 표시 — 정간 수를 또 바꾸면 따라 바뀐다
    $("jangdan").value = p.jangdan;
    $("wantJangdan").checked = true;   // 골랐다는 것은 쓰겠다는 뜻이다
    onFormChange();                    // 정간 수가 바뀌었으므로 선율·곁줄까지 함께 맞춘다
    saveState();
  }

  // ---------- 정간 위 인라인 입력(가사) ----------
  function currentLyricText(gi, ci) {
    const p = parseMelodyOffsets(lyricsFull);
    return (p[gi] && p[gi][ci]) ? p[gi][ci].text : "";
  }
  // 곁줄에서 자주 쓰는 활 표시(가로표·세로표)를 **글자로 바로** 적을 수 있게 한다
  // (2026-08-26 사용자 요청): `--` → {가로표}, `|` → {세로표}.
  // 여섯 자짜리 `{가로표}`를 매번 치는 게 번거로워 둔 지름길이고, 담기는 것은 예전과 같은
  // 토큰이라 팔레트로 넣은 것과 한 글자도 다르지 않다(옛 악보도 그대로 그려진다).
  // ★ **`|`는 곁줄 원문에서 정간을 가르는 글자**다. 아래 줄이 그걸 공백으로 걷어내고 있어
  //   예전에는 `|`를 쳐도 조용히 사라졌는데, 그 **앞에서** 토큰으로 바꾸므로 이제 안 사라진다.
  //   순서를 뒤바꾸지 말 것.
  // 단일 `-`는 그대로 둔다 — 정간 줄에서 '이음'이라 뜻이 이미 있고, 곁줄에서도 그 글자를
  //   그대로 쓰는 사람이 있다. 셋 이상(`---`)은 하나로 본다.
  function lyricShorthand(v) {
    return String(v).replace(/-{2,}/g, "{가로표}").replace(/\|/g, "{세로표}");
  }
  function setLyricText(gi, ci, val) {
    val = lyricShorthand(val).replace(/[|\n]+/g, " ").replace(/\s+/g, " ").trim();
    const rows = parseMelodyOffsets(lyricsFull).map(function (g) {
      return g.map(function (c) { return c.text; });
    });
    while (rows.length <= gi) rows.push([]);
    while (rows[gi].length <= ci) rows[gi].push("");
    rows[gi][ci] = val;
    while (rows[gi].length < beatsAt(gi)) rows[gi].push("");
    lyricsFull = rows.map(function (g) { return g.join(" | "); }).join("\n");
    render();
    refreshEditorSlices();
  }
  function setLyricCursor(gi, ci, focusTa) {
    activeArea = "ly"; activeGak = gi; activeCellIdx = ci; activeRow = -1; activeRows = 1;
    updateHighlight();
    let p = edPage;
    for (let i = 0; i < pageGakRanges.length; i++) {
      if (gi >= pageGakRanges[i].start && gi < pageGakRanges[i].end) { p = i; break; }
    }
    if (p !== edPage) setEdPage(p, { noScroll: true });
    const ta = $("lyrics");
    if (focusTa) {
      const railBtn = document.querySelector('#dockRail .rail-btn[data-panel="lyricsArea"]');
      if (railBtn && !railBtn.classList.contains("active")) railBtn.click();
      ta.focus();
    }
    const local = gi - (edLyRange ? edLyRange.start : 0);
    const cells = parseMelodyOffsets(ta.value)[local] || [];
    const c = cells[Math.min(ci, Math.max(0, cells.length - 1))];
    caretAtCellEnd(ta, c);
  }

  // ---------- 도메인별 정간 입력 어댑터 ----------
  // 직접 입력 카드가 선율/장단/가사 어디서 열렸는지에 따라 좌표·읽기·쓰기·에디터 커서
  // 이동 방식이 다르므로 한 군데(CELL_EDIT)에 모아두고, 카드 자체(위치 계산·DOM·키보드
  // 처리)는 아래 openCellEditor/commitCellEditor 하나로 공유한다.
  // 방향키 이동 — 위/아래는 같은 각 안에서 정간(박)을 오르내리고, 좌/우는 각을 넘나든다.
  // 정간보는 오른쪽 각이 먼저(이전), 왼쪽 각이 나중(다음)이라 ←는 다음 각, →는 이전 각이다.
  function gridMove(dom, gi, ci, key) {
    let ngi = gi, nci = ci;
    if (key === "ArrowUp") nci -= 1;
    else if (key === "ArrowDown") nci += 1;
    else if (key === "ArrowLeft") ngi += 1;
    else if (key === "ArrowRight") ngi -= 1;
    else return null;
    if (nci < 0 || ngi < 0) return null;
    return dom.geom(ngi, nci) ? { gi: ngi, ci: nci } : null;
  }
  const CELL_EDIT = {
    mel: {
      geom: function (gi, ci) { const g = cellGeom[gi]; return g && g[ci]; },
      getText: currentCellText, setText: setCellText, setCursor: setEditorCursorToCell,
      label: function (gi, ci) { return (gi + 1) + "각 · " + (ci + 1) + "정간"; },
      next: function (gi, ci) {
        let ng = gi, ni = ci + 1;
        if (ni >= beatsAt(gi)) { ni = 0; ng = gi + 1; }
        return this.geom(ng, ni) ? { gi: ng, ci: ni } : null;
      },
      move: function (gi, ci, key) { return gridMove(this, gi, ci, key); }
    },
    jd: {
      geom: function (gi, ci) { return jdGeom[ci] || null; },
      getText: currentJangdanText, setText: setJangdanText, setCursor: setJangdanCursor,
      label: function (gi, ci) { return (ci + 1) + "정간 · 장단"; },
      next: function (gi, ci) {
        const beats = defBeats();   // 장단은 곡의 장단이라 늘 표준 정간 수
        const ni = ci + 1;
        return (ni < beats && jdGeom[ni]) ? { gi: 0, ci: ni } : null;   // 장단은 한 줄뿐 — 다음 각으로 안 넘어감
      },
      move: function (gi, ci, key) {   // 장단은 한 줄뿐이라 좌우 이동은 없음
        if (key !== "ArrowUp" && key !== "ArrowDown") return null;
        const nci = key === "ArrowUp" ? ci - 1 : ci + 1;
        return (nci >= 0 && jdGeom[nci]) ? { gi: 0, ci: nci } : null;
      }
    },
    ly: {
      geom: function (gi, ci) {
        const g = cellGeom[gi]; const cg = g && g[ci];
        if (!cg || !hiLyricsOn) return null;
        return { page: cg.page, x: cg.x + cg.w + hiLyGap, y: cg.y, w: hiLyW, h: cg.h };
      },
      getText: currentLyricText, setText: setLyricText, setCursor: setLyricCursor,
      label: function (gi, ci) { return (gi + 1) + "각 · " + (ci + 1) + "정간 곁줄"; },
      next: function (gi, ci) {
        let ng = gi, ni = ci + 1;
        if (ni >= beatsAt(gi)) { ni = 0; ng = gi + 1; }
        return this.geom(ng, ni) ? { gi: ng, ci: ni } : null;
      },
      move: function (gi, ci, key) { return gridMove(this, gi, ci, key); }
    }
  };

  function closeCellEditor() {
    // 상태를 먼저 비운 뒤 DOM에서 뗀다 — removeChild가 포커스된 입력을 지우면 blur가
    // '동기적으로' 발생하는데, 그때 cellEditInput이 아직 이전 값이면 blur 핸들러가
    // commitCellEditor를 다시 불러(재진입) 이 함수가 두 번 실행되고, 두 번째 removeChild가
    // "이미 떼어진 노드"라 던지는 예외로 바깥쪽 commitCellEditor(Enter 이동)가 중간에 끊겼다.
    const el = cellEditor;
    cellEditor = null; cellEditInput = null; cellEditDomain = null;
    cellEditGi = -1; cellEditCi = -1;
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  // 도구창마다 '어느 줄에 넣는' 팔레트인지. 율명·시김새는 이제 #paletteCol 한 창이 보기 전환
  // (palView)으로 함께 맡으므로 항목도 하나다.
  // (章·텍스트·정간 서식은 칸에 기호를 넣는 창이 아니라 여기 없다 — 열려 있어도 안 건드린다.)
  const PANEL_DOMAIN = { paletteCol: "mel", lyricsArea: "ly", jangdanArea: "jd" };
  const DOMAIN_PANEL = { mel: "paletteCol", ly: "lyricsArea", jd: "jangdanArea" };

  // 지금 열린 팔레트가 이 칸에 넣을 수 없는 것이면(곁줄 창을 열어둔 채 선율 정간을 누른 등)
  // 이 줄의 팔레트로 바꾼다. 넣을 수 있는 팔레트가 열려 있으면 그대로 둔다 — 선율을 치면서
  // 시김새 창을 열어두는 흐름을 깨지 않으려고(맨 처음 한 번만 율명을 열어주는 yulAutoOpened와 별개).
  function focusDomainPanel(domain) {
    const want = DOMAIN_PANEL[domain];
    if (!want) return;
    const open = document.querySelector(".direct-win.win-open");
    if (open && PANEL_DOMAIN[open.id] === domain) return;   // 이미 맞는 팔레트
    if (open && !(open.id in PANEL_DOMAIN)) return;          // 기호를 넣는 창이 아니면 놔둔다
    activateDirectPanel(want);
  }

  function openCellEditor(domain, gi, ci) {
    // 팔레트 전환이 악보를 다시 그릴 수 있으므로 좌표를 재기 **전에** 해야 한다
    focusDomainPanel(domain);
    // 새 칸을 여는 순간 '검색칸 때문에 닫혔던 자리' 기억은 낡은 것이 된다(아래 기호 팔레트 절)
    symSearchReturn = null;
    closeCellEditor();
    const dom = CELL_EDIT[domain];
    const cg = dom.geom(gi, ci);
    if (!cg) return;
    // 선율 정간을 클릭해 입력을 '맨 처음' 시작할 때 한 번만 율명 팔레트를 자동으로
    // 열어준다(새로고침 기준 1회, 다른 도구창이 이미 열려 있으면 건드리지 않음).
    // 그 뒤로는 사용자의 선택 존중 — 닫으면(X) 닫힌 대로, 시김새를 열면 연 대로.
    if (domain === "mel" && !yulAutoOpened) {
      yulAutoOpened = true;
      if (!document.querySelector(".direct-win.win-open")) activateDirectPanel("paletteCol");
    }
    const svg = pageSvgs[cg.page]; if (!svg) return;
    // 에디터 커서도 같은 정간으로 — 각 추가·삭제가 늘 클릭한 각 기준으로 동작하게
    dom.setCursor(gi, ci, false);

    // 직접 입력 카드 — 악보(#sheet)는 입력 때마다 다시 그려지므로 카드가 지워지지 않게
    // 스크롤 컨테이너(#sheetArea)에 픽셀 좌표로 띄운다. 렌더가 카드를 건드리지 않아
    // 포커스·한글 조합이 그대로 유지되고, 치는 대로 실시간 반영이 가능하다.
    const area = $("sheetArea");
    const sr = svg.getBoundingClientRect(), ar = area.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const kx = sr.width / vb.width, ky = sr.height / vb.height;
    const toX = function (v) { return sr.left - ar.left + area.scrollLeft + v * kx; };
    const toY = function (v) { return sr.top - ar.top + area.scrollTop + v * ky; };
    const cellPx = cg.h * ky;
    const h = Math.max(cellPx * 1.6, 54), w = Math.max(cellPx * 3.6, domain === "ly" ? 166 : 146);
    // 카드는 정간의 '오른쪽'(이미 지나온 각 위)에 띄운다 — 왼쪽은 다음 각이라, 덮으면
    // 커서가 다음 각으로 넘어간 것처럼 보인다. 한계는 종이가 아니라 화면(스크롤 영역)
    // 오른쪽 — 종이 밖 회색 여백에 떠도 무방하다. 화면 밖으로 나갈 때만 왼쪽으로.
    const areaRight = area.scrollLeft + area.clientWidth - 8;
    let px = toX(cg.x + cg.w) + cellPx * 0.3;
    if (px + w > areaRight) px = Math.max(toX(0) + 2, toX(cg.x) - w - cellPx * 0.3);
    const py = Math.max(toY(0) + 2, Math.min(toY(vb.height) - h - 2, toY(cg.y + cg.h / 2) - h / 2));
    const card = document.createElement("div");
    card.className = "cell-editor";
    card.style.cssText = "position:absolute;left:" + px + "px;top:" + py + "px;" +
      "width:" + w + "px;height:" + h + "px;box-sizing:border-box;display:flex;flex-direction:column;z-index:6;" +
      "background:#fff;border:1px solid rgba(138,109,59,.45);border-radius:" + (h * 0.13) + "px;" +
      "box-shadow:0 " + (h * 0.09) + "px " + (h * 0.32) + "px rgba(31,26,18,.28);overflow:hidden;";
    const cap = document.createElement("div");
    cap.style.cssText = "flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:6px;" +
      "font-size:" + Math.max(11, h * 0.17) + "px;line-height:1.55;font-weight:600;" +
      "letter-spacing:.04em;color:#8a6d3b;background:#f7f3ea;padding:0 " + (h * 0.16) + "px;" +
      "border-bottom:1px solid rgba(138,109,59,.18);";
    const capLab = document.createElement("span");
    capLab.textContent = dom.label(gi, ci);
    // 키보드 이벤트가 어떤 환경에서든 막혀도 이동할 수 있는 확실한 길 — 다음 버튼
    const nextBtn = document.createElement("button");
    nextBtn.type = "button"; nextBtn.textContent = "다음 ▶";
    nextBtn.title = "저장하고 다음 정간으로 (Enter)";
    nextBtn.style.cssText = "border:none;background:none;color:#8a6d3b;font-weight:700;cursor:pointer;" +
      "font-size:inherit;font-family:inherit;padding:0 2px;line-height:inherit;";
    nextBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });   // 포커스 유지
    nextBtn.addEventListener("click", function () { commitCellEditor(true); });
    cap.appendChild(capLab); cap.appendChild(nextBtn);
    const inp = document.createElement("input");
    inp.type = "text";
    inp.value = dom.getText(gi, ci);
    inp.style.cssText = "flex:1 1 auto;min-height:0;width:100%;box-sizing:border-box;border:none;outline:none;" +
      "text-align:center;padding:0 " + (h * 0.12) + "px;background:#fff;color:#1f1a12;" +
      "font-family:inherit;line-height:1;font-size:" + (h * 0.36) + "px;";
    card.appendChild(cap); card.appendChild(inp);
    area.appendChild(card);
    window.JGB_EDITOR_EN?.watch?.(card);
    if (domain === "mel") wireHanjaPaste(inp);
    cellEditor = card; cellEditInput = inp; cellEditDomain = domain;
    cellEditGi = gi; cellEditCi = ci;
    inp.focus();
    // 커서는 **글자 맨 끝**에 둔다. 예전엔 select()로 내용을 통째로 골라 뒀는데(바로 덮어쓰라고),
    // 그러면 이미 적은 율명에 시김새 하나를 덧붙이려 해도 첫 자를 치는 순간 다 지워졌다.
    // 정간은 '율명 + 시김새'로 자라는 칸이라 **고쳐 쓰는 일이 덮어쓰는 일보다 잦다**
    // (2026-08-10 사용자 확정). 통째로 지우려면 ⌘A가 있다.
    inp.setSelectionRange(inp.value.length, inp.value.length);

    // 치는 대로 실시간 반영 — 카드가 악보 밖에 있어 render()가 조합(IME)을 깨지 않는다
    inp.addEventListener("input", function () {
      if (cellEditInput !== inp) return;
      keepCellEditor = true;
      try { dom.setText(gi, ci, inp.value); } finally { keepCellEditor = false; }
    });
    inp.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        // 끝 공백으로 잡아 둔 '빈 아래 분박'(drawCell)을 걷으려면 다시 그려야 한다
        const pending = domain === "mel" && /\S\s+$/.test(inp.value);
        closeCellEditor();
        if (pending) render();
        return;
      }
      // Shift + ↑/↓ — 커서 바로 앞(또는 커서가 걸친) 율명의 옥타브를 한 칸 올리고 내린다
      // (임 → 청임 → 중청임 / 임 → 배임 → 하배임). 마우스로 팔레트를 오가지 않고 치려는
      // 제안(2026-11-19 게시판)으로 넣었다. 선율 칸에서만 — 곁줄·장단은 글자를 적는 자리다.
      if (domain === "mel" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey &&
          (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        const nv = shiftOctaveAt(inp.value, inp.selectionEnd, e.key === "ArrowUp" ? 1 : -1);
        if (nv) {
          inp.value = nv.value;
          inp.setSelectionRange(nv.caret, nv.caret);
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        }
        return;
      }
      // 방향키로 인접 칸 이동 — 위/아래는 텍스트 입력창에서 원래 아무 동작이 없어 늘 가로채고,
      // 좌/우는 글자 편집(커서 이동)과 겹치므로 커서가 글자 맨 앞/뒤에 있을 때만 칸 이동으로 쓴다.
      let arrowKey = null;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") arrowKey = e.key;
      else if (e.key === "ArrowLeft" && inp.selectionStart === 0 && inp.selectionEnd === 0) arrowKey = e.key;
      else if (e.key === "ArrowRight" && inp.selectionStart === inp.value.length && inp.selectionEnd === inp.value.length) arrowKey = e.key;
      if (!arrowKey) return;
      const target = dom.move(gi, ci, arrowKey);
      if (!target) return;
      e.preventDefault();
      commitCellEditor(false);
      openCellEditor(domain, target.gi, target.ci);
    });
    // Enter의 표준 입력 경로 — 키 이벤트가 IME에 가려져도 브라우저가 insertLineBreak를 준다.
    // keyup 경로와 어느 쪽이 먼저 올지 IME·글자 수에 따라 순서가 달라(한 글자만 입력하고
    // Enter를 치면 조합 확정 타이밍 때문에 keyup이 먼저 오기도 한다) claimCellEditMove()로
    // 먼저 온 쪽이 선점하게 해서 두 경로가 같은 Enter를 두 번 처리하지 않게 막는다.
    inp.addEventListener("beforeinput", function (e) {
      if (e.inputType === "insertLineBreak") {
        e.preventDefault();
        if (claimCellEditMove()) commitCellEditor(true);
      }
    });
    inp.addEventListener("blur", function () { if (cellEditInput === inp) commitCellEditor(false); });
  }

  // Enter/Tab → 다음 정간 이동: 문서 레벨에서 '키를 뗄 때(keyup)' 처리한다.
  // 한글 IME는 조합 중 Enter를 keydown에서 "Process"/229로 바꾸거나 브라우저마다 순서가 달라
  // 신뢰할 수 없지만, keyup 시점에는 어떤 IME든 조합이 이미 끝나 있고 값도 확정돼 있다.
  // 문서 캡처 단계라 조합 확정 과정에서 포커스가 잠깐 흔들려도 놓치지 않는다.
  function cellEditMoveKey(e) {
    return e.code === "Enter" || e.code === "NumpadEnter" || e.key === "Enter" ||
           e.code === "Tab" || e.key === "Tab";
  }
  // beforeinput(insertLineBreak)·keyup 두 경로 중 같은 Enter를 먼저 처리하는 쪽이 선점하고
  // (시간 순서가 IME·글자 수에 따라 뒤바뀔 수 있어 양방향으로 막아야 한다) 나머지는 무시한다.
  let cellEditMoveClaimedUntil = 0;
  function claimCellEditMove() {
    if (Date.now() < cellEditMoveClaimedUntil) return false;
    cellEditMoveClaimedUntil = Date.now() + 350;
    return true;
  }
  document.addEventListener("keydown", function (e) {
    if (cellEditInput && cellEditMoveKey(e)) e.preventDefault();   // 폼 동작·포커스 이동만 막음
  }, true);
  document.addEventListener("keyup", function (e) {
    if (!cellEditInput || !cellEditMoveKey(e)) return;
    e.preventDefault();
    if (!claimCellEditMove()) return;
    commitCellEditor(true);
  }, true);

  // 커밋: 값 저장 후 렌더. moveNext면 다음 정간으로 이동(도메인별 next()가 판단)
  function commitCellEditor(moveNext) {
    if (!cellEditInput) return;
    // 전역 커서(activeGak)는 다른 이벤트로 바뀔 수 있으므로, 카드가 기억하는 좌표를 쓴다
    const domain = cellEditDomain, gi = cellEditGi, ci = cellEditCi, val = cellEditInput.value;
    closeCellEditor();
    if (!domain || gi < 0) return;
    const dom = CELL_EDIT[domain];
    dom.setText(gi, ci, val);
    updateHighlight();
    if (moveNext) {
      const nextPos = dom.next(gi, ci);
      if (nextPos) openCellEditor(domain, nextPos.gi, nextPos.ci);
    }
  }

  // ---------- 율명(한글→한자) 변환 ----------
  const YUL = { 황: "黃", 대: "大", 태: "太", 협: "夾", 고: "姑", 중: "仲",
                유: "蕤", 임: "林", 이: "夷", 남: "南", 무: "無", 응: "應" };
  const BASESET = new Set(Object.keys(YUL));

  // 옥타브 변형 한자(Cha-Unicode.docx의 유니코드 표 기준, 유니코드에 존재가 확인된 것만).
  // 여기 없는 조합(하배이·중청대)은 기본자 + 옥타브 점으로 표기.
  const OCT_HANJA = {
    "1":  { 황: "潢", 대: "汏", 태: "汰", 협: "浹", 고: "㴌", 중: "㳞", 유: "㶋", 임: "淋", 이: "洟", 남: "湳", 무: "潕", 응: "㶐" },
    // ★ 유(-1)는 일부러 비워 둔다. docs/Cha-Unicode.docx의 Oct -1 칸에 유와 이가 **둘 다**
    //   侇(U+4F87)로 적혀 있는데, 侇는 亻+夷라 **이(夷)의 글자**다(유는 亻+蕤라야 한다).
    //   문서의 오기로 보이고 亻+蕤에 해당하는 유니코드 글자는 확인하지 못했다. 그대로 두면
    //   배유와 배이가 같은 글자로 그려지므로, 없는 셈 치고 아래 폴백(기본자 + 옥타브 점,
    //   drawGlyph의 noVariant)에 맡긴다 — 하배이·중청대가 이미 그렇게 그려진다.
    "-1": { 황: "僙", 대: "㐲", 태: "㑀", 협: "俠", 고: "㑬", 중: "㑖", 임: "㑣", 이: "侇", 남: "㑲", 무: "㒇", 응: "㒣" },
    "2":  { 황: "㶂", 태: "㳲", 협: "㴺", 고: "㵈", 중: "㴢", 유: "㶙", 임: "㵉", 이: "㴣", 남: "㵜", 무: "㶃", 응: "㶝" },
    "-2": { 황: "㣴", 대: "㣕", 태: "㣖", 협: "㣣", 고: "㣨", 중: "㣡", 유: "㣸", 임: "㣩", 남: "㣮", 무: "㣳", 응: "㣹" }
  };

  // 악보 음표용 서체(이미지 글씨와 어울리는 해서·명조 계열)
  const NOTE_FONT = "'Kaiti SC','STKaiti','KaiTi','GungSeo','Batang','AppleMyungjo','Noto Serif KR',serif";

  // ---------- 율명 서체 ----------
  // 율명 한자 58자 중 34자가 유니코드 확장 A라 기기 서체에 맡기면 **OS마다 글씨가 갈린다** —
  // 한국어 윈도우의 바탕엔 그 글자들이 없어, 없는 글자만 딴 폰트에서 빌려 와 한 악보 안에서
  // 굵기·모양이 제각각이 됐다(2026-09-29 사용자 제보). 그래서 율명 글자만 남긴 부분 웹폰트를
  // 싣는다(js/yul-fonts.js, 생성기 tools/gen-yul-fonts.py). 고르는 칸은 율명 팔레트의
  // #yulFont(CTRL_IDS — 문서에 저장되어 받은 사람도 같은 글씨로 본다).
  // · "system"은 예전 그대로(NOTE_FONT) — 맥에서 Kaiti SC를 꼭 쓰고 싶은 사람의 길.
  // · 부분 폰트에 없는 글자(한글 표기·이음 따위)는 뒤에 붙인 NOTE_FONT로 저절로 넘어간다.
  const YUL_FONTS = window.JGB_YUL_FONTS || {};
  Object.keys(YUL_FONTS).forEach(function (k) {
    try {
      const ff = new FontFace(YUL_FONTS[k].family, "url(" + YUL_FONTS[k].src + ")");
      document.fonts.add(ff);
      ff.load().catch(function () {});
    } catch (e) {}
  });
  function yulFontKey() {
    const el = $("yulFont");
    const k = el && el.value;
    return (k && YUL_FONTS[k]) ? k : "system";
  }
  let yulFam = NOTE_FONT;     // render()가 한 번 정해 두고 drawGlyph가 쓴다
  // 폰트마다 잉크 크기·높이가 달라 Kaiti SC에 맞춘 율명 자리에서 뜨거나 커 보인다 —
  // 생성기가 재 둔 보정(scale, dy=글자 크기 대비 아래로)을 율명 글자에만 입힌다.
  let yulAdj = { scale: 1, dy: 0 };
  function syncYulFont() {
    const f = YUL_FONTS[yulFontKey()];
    yulFam = f ? "'" + f.family + "'," + NOTE_FONT : NOTE_FONT;
    yulAdj = f ? { scale: f.scale || 1, dy: f.dy || 0 } : { scale: 1, dy: 0 };
    document.body.style.setProperty("--yul-font", yulFam);   // 팔레트·건반(styles.css)
  }
  // 악보 SVG를 그림(PNG·공유마당 미리보기)으로 옮길 땐 문서의 글꼴이 안 따라간다 — <img>로
  // 읽힌 SVG는 바깥 페이지와 따로 놀기 때문. 그래서 떼어 낸 사본에 @font-face를 박아 넣는다.
  // 인쇄는 화면 그대로라 필요 없다. 기기 서체를 고른 문서는 손대지 않는다.
  function embedYulFont(node) {
    const f = YUL_FONTS[yulFontKey()];
    if (!f || !node) return node;
    const st = document.createElementNS("http://www.w3.org/2000/svg", "style");
    st.textContent = "@font-face{font-family:'" + f.family + "';src:url(" + f.src + ") format('woff2')}";
    node.insertBefore(st, node.firstChild);
    return node;
  }

  // 폰트가 해당 글자를 실제로 그릴 수 있는지(두부 □ 방지) 캔버스로 검사
  const glyphCache = {};
  let glyphCtx = null, tofuSigs = null;
  function canGlyph(ch) {
    if (ch in glyphCache) return glyphCache[ch];
    let ok = true;
    try {
      if (!glyphCtx) {
        const c = document.createElement("canvas");
        c.width = 28; c.height = 28;
        glyphCtx = c.getContext("2d", { willReadFrequently: true });
        glyphCtx.font = "22px " + NOTE_FONT;
        glyphCtx.textBaseline = "top";
      }
      const sig = function (s) {
        glyphCtx.clearRect(0, 0, 28, 28);
        if (s) glyphCtx.fillText(s, 1, 2);
        return glyphCtx.canvas.toDataURL();
      };
      if (!tofuSigs) tofuSigs = [sig(""), sig("͸"), sig("￿")];
      ok = tofuSigs.indexOf(sig(ch)) < 0;
    } catch (e) { ok = true; }
    glyphCache[ch] = ok;
    return ok;
  }

  // 음+옥타브 → 폰트로 그릴 변형 한자(지원될 때만), 없으면 null
  function octHanja(base, oct) {
    const m = OCT_HANJA[String(oct)];
    const ch = m && m[base];
    // 실어 온 율명 서체는 이 글자들을 다 갖도록 만들어졌다(생성기가 없으면 멈춘다) — 기기
    // 서체를 캔버스로 재 볼 까닭이 없고, 재면 윈도우에서 멀쩡한 변형자를 점 폴백으로 떨군다.
    return (ch && (yulFontKey() !== "system" || canGlyph(ch))) ? ch : null;
  }
  // 숫자 → 한자 숫자 표기(만 단위까지). 자릿수 1은 접두어 생략(十, 百 등).
  const HANJA_DIGIT = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  // 악보에 적는 빠르기 표기. 실제 악보는 '一分・六十~八十井'처럼 **범위**로 적는 일이 흔해
  // 최소·최대 두 값을 받는다. 최대를 비우면 예전처럼 한 값만 적는다(옛 문서가 그대로 나온다).
  // 표기의 정본은 章 창의 두 칸이고, 재생 BPM(#tempoBpm)은 아래 규칙으로 따로 논다.
  function tempoRange() {
    const lo = Math.max(1, parseInt($("tempoBpmGak").value) || 60);
    const raw = ($("tempoBpmGakMax") && $("tempoBpmGakMax").value || "").trim();
    const hi = raw === "" ? null : Math.max(1, parseInt(raw) || 0);
    // 최대가 최소보다 작으면 범위가 아니므로 없는 셈 친다(타이핑 도중에도 안 깨지게)
    return { lo: lo, hi: (hi && hi > lo) ? hi : null };
  }
  function tempoLabelText() {
    const r = tempoRange();
    // 물결표는 전각(～) — 반각 ~는 세로쓰기에서 글자 높이의 한가운데 가는 획으로만 남아
    // 앞뒤 한자 사이에 묻힌다. 전각이라야 한 글자 자리를 제대로 차지한다.
    // 수사 방식(#tempoNumStyle): 一六十(국립국악원 정악보) | 一六○(자리 숫자). 악보와 미리보기가
    // 둘 다 이 함수를 지나므로 고르개를 바꾸면 두 자리가 같은 글자를 낸다.
    const conv = ($("tempoNumStyle") && $("tempoNumStyle").value === "digit") ? numToHanjaDigits : numToHanjaTempo;
    return "一分・" + conv(r.lo) + (r.hi ? "～" + conv(r.hi) : "") + "井";
  }
  // 재생 빠르기는 '악보에 적은 최소값'에서 시작하고, 재생 설정(⚙)에서 한 번이라도 직접
  // 바꾸면 그때부터 따로 논다 — 악보 표기를 고쳐도 안 끌려간다. 예전엔 둘이 늘 같은 값이라
  // 표기를 범위로 적는 순간 '재생은 어느 쪽 값인가'가 답이 없었다.
  let tempoBpmUserSet = false;
  function syncPlayBpmFromLabel() {
    if (tempoBpmUserSet) return;
    const el = $("tempoBpm");
    if (el && document.activeElement !== el) el.value = String(tempoRange().lo);
  }

  // 빠르기 표기 전용 한자 수사 — 국악보 관행은 백의 자리를 '百' 없이 숫자만 적는다
  // (가야금정악보 '一分 : 一六十~一八十井' → 160·180). 각/장 이름의 한자 변환(N장→N章)은
  // 표준 표기를 그대로 써야 하므로 numToHanja는 건드리지 않고 여기서만 갈라 쓴다.
  // 딱 떨어지는 백(100·200)만 예외로 百을 남긴다 — 안 그러면 '一'·'二'만 남아 1·2로 읽힌다.
  function numToHanjaTempo(n) {
    n = Math.round(n);
    if (n < 100) return numToHanja(n);
    const baek = Math.floor(n / 100), rest = n % 100;
    if (rest === 0) return HANJA_DIGIT[baek] + "百";
    return HANJA_DIGIT[baek] + numToHanja(rest);
  }

  // 빠르기 표기의 또 다른 수사 — 국립국악원 2015~2016년 정악보 이전의 악보는 자리 표시(百·十)를
  // 모두 덜고 자리마다 숫자를 그대로 옮겨 적었다: 160 → 一六○, 105 → 一○五, 72 → 七二. 0은 '○'.
  function numToHanjaDigits(n) {
    n = Math.max(0, Math.round(n));
    return String(n).split("").map(function (d) { return d === "0" ? "○" : HANJA_DIGIT[+d]; }).join("");
  }

  function numToHanja(n) {
    n = Math.round(n);
    if (n === 0) return "零";
    const man = Math.floor(n / 10000) % 10000, cheon = Math.floor(n / 1000) % 10,
          baek = Math.floor(n / 100) % 10, sip = Math.floor(n / 10) % 10, il = n % 10;
    let s = "";
    if (man) s += (man > 1 ? numToHanja(man) : "") + "萬";
    if (cheon) s += (cheon > 1 ? HANJA_DIGIT[cheon] : "") + "千";
    if (baek) s += (baek > 1 ? HANJA_DIGIT[baek] : "") + "百";
    if (sip) s += (sip > 1 ? HANJA_DIGIT[sip] : "") + "十";
    if (il) s += HANJA_DIGIT[il];
    return s;
  }
  // 기호 약어 → 파일명 (짧게 입력). 이음은 이미지 대신 '-' 문자 그대로 사용.
  const SYM_MARK = { "쉼": "pause_007", "쉼표": "pause_007" };

  // 시김새 토큰 괄호 — {}·[]·() 셋 다 같은 뜻으로 허용(취향껏 섞어 써도 됨).
  // 여는 괄호로 짝 닫는 괄호를 찾는다.
  const ORN_BRACKET_CLOSE = { "{": "}", "[": "]", "(": ")" };
  // 기호 토큰 한 개 = 중괄호·대괄호·소괄호 중 하나로 감싼 것. 셋 다 같은 뜻이다 —
  // 키보드·자판에 따라 치기 쉬운 괄호가 달라서 셋을 다 받는다(넣을 땐 {}로 통일).
  // 짝이 맞는 것만 잡는다: `{덩)` 같은 어긋난 짝은 토큰으로 치지 않는다.
  const SYM_TOKEN_RE = /\{[^{}]*\}|\[[^\[\]]*\]|\([^()]*\)/g;
  // 통째로 괄호에 싸여 있으면 알맹이만 돌려준다(아니면 그대로) — 장단처럼 괄호가
  // 필수가 아닌 줄에서 '써도 되게' 하는 용도.
  function stripSymBracket(str) {
    const close = ORN_BRACKET_CLOSE[str.charAt(0)];
    return (close && str.length >= 2 && str.charAt(str.length - 1) === close)
      ? str.slice(1, -1) : str;
  }

  // ---------- 시김새(장식음) 매핑 ----------
  // 목록·이름·크기는 전부 js/symbols-registry.js(기호 사전)에서 온다. 시김새·가사 기호·
  // 장구 구음이 한 사전에 모여 있어야 '같은 기호를 저 줄에도'가 한 줄로 끝난다 —
  // 예전엔 팔레트마다 목록이 따로라 그때마다 표와 별칭이 한 겹씩 늘었다.
  // 여기 있는 건 그 사전을 예전 이름으로 받아 쓰는 얇은 층뿐이니, 기호를 더하거나
  // 크기를 손볼 땐 이 파일이 아니라 사전을 고칠 것.
  // c: "wo"=음길이 없음(음표 오른쪽에 작게 붙임) / "with"=음길이 있음(독립 칸) / "both"=둘 다
  //    — 각각 사전의 at.att / at.cell / 둘 다에 해당하고, "tempo"는 at.tempo다.
  const SYM_REG = window.JGB_SYM;
  if (!SYM_REG) throw new Error("기호 사전(js/symbols-registry.js)이 app.js보다 먼저 로드돼야 합니다");
  const ORN_LIST = SYM_REG.ornList;
  const ORN_CAT = {};
  ORN_LIST.forEach(function (o) { ORN_CAT[o.s] = o.c; });
  // 유독 크게 느껴지는 일부 독립 기호(노·니·로·리·니나·느나)만 추가로 축소 — 사전 at.cell
  const SYM_EXTRA_SCALE = SYM_REG.cellScale;
  // 붙임표(음표 오른쪽에 붙는 시김새) 일괄 확대 — 미는표·흘림표·니레·니라·니로·끊는표·
  // 특강표만 원래 크기 유지(사전의 attKeep). 기호별 미세 조정은 사전 at.att.
  const ATT_EXTRA_SCALE = 1.2;
  const ATT_SCALE_KEEP = SYM_REG.attKeep;
  // 정간에 음이 하나뿐일 때 오른쪽 아래 모서리로 가는 붙임표(drawCell) — 미는표·흘림표
  const ATT_CORNER = new Set(["push", "flow"]);
  // 단독 기호의 기존 중앙 기준 좌표계에서 붙임표와 같은 크기·위치.
  const SOLO_CORNER = { sz: 52, dx: 38, dy: 38 };
  // 분박과 음가를 차지하지 않는 기호는 입력 검사·곁줄·악보·재생에서 같이 뺀다.
  function occupiesBeat(tk) {
    return !tk.breath && ORN_CAT[tk.sym] !== "tempo" && ORN_CAT[tk.sym] !== "edge";
  }
  const ATT_SYM_SCALE = SYM_REG.attScale;
  // 한글 이름 → 파일 stem (토큰을 한글로 쓰기 위함). 이름이 중복되면 먼저 나온 것 우선.
  // 피리정악보 17쪽의 지공 三. 기존 {s03}과 {3}은 같은 붙임표다.
  const ORN_KO = { "3": "sigimsae-03" };
  ORN_LIST.forEach(function (o) { if (!(o.k in ORN_KO)) ORN_KO[o.k] = o.s; });

  // 시김새 추가 모드(직접 입력) — 붙임표(wo/both) 시김새에 숫자 단축키(1~9,0) 배정.
  // 기본은 앞 10개지만, 시김새 팔레트 위 배정 줄(#ornAddMapBar)에서 번호마다 원하는
  // 시김새로 바꿀 수 있다 — ornAddMap[i]가 그 번호(ORN_ADD_KEYS[i])에 배정된 stem.
  const ORN_ADD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
  const ORN_ADD_ALL = ORN_LIST.filter(function (o) { return o.c === "wo" || o.c === "both"; });
  const ORN_ADD_DEFAULT = ORN_ADD_ALL.slice(0, ORN_ADD_KEYS.length).map(function (o) { return o.s; });
  let ornAddMap = ORN_ADD_DEFAULT.slice();
  // 악기별 배정 번들 — 악기(및 "all")마다 자기 배정표를 기억한다. 수동으로 고친 배정은
  // 지금 악기 번들에 저장되고, 악기를 바꿨다 돌아와도 그대로다. 아직 안 가 본 악기만
  // 그 악기 우선순위 기본값(ornAddDefault)으로 시작한다.
  let ornAddMaps = {};
  // 지금 악기(ornInstrument) 우선순위로 팔레트 위쪽에 올라온 붙임표 시김새 앞 10개
  // ("all"이면 원래 순서 = ORN_ADD_DEFAULT와 동일).
  function ornAddDefault() {
    return sortByInstrument(ORN_ADD_ALL, function (o) { return o.k; })
      .slice(0, ORN_ADD_KEYS.length)
      .map(function (o) { return o.s; });
  }
  const ORN_ADD_KEY_BY_STEM = {};
  function rebuildOrnAddKeyMap() {
    Object.keys(ORN_ADD_KEY_BY_STEM).forEach(function (k) { delete ORN_ADD_KEY_BY_STEM[k]; });
    ornAddMap.forEach(function (stem, i) { if (stem) ORN_ADD_KEY_BY_STEM[stem] = ORN_ADD_KEYS[i]; });
  }
  rebuildOrnAddKeyMap();

  // 시김새 추가 모드 숫자 배정 줄 — 번호마다 드롭다운으로 원하는 붙임표 시김새를 고른다.
  // 같은 시김새를 다른 번호에 또 고르면 중복 단축키를 막기 위해 이전 번호 쪽을 비운다.
  function buildOrnAddMapBar() {
    const wrap = $("ornAddMapBar");
    if (!wrap) return;
    wrap.innerHTML = "";
    ORN_ADD_KEYS.forEach(function (key, i) {
      const slot = document.createElement("label");
      slot.className = "oam-slot";
      const kb = document.createElement("span");
      kb.className = "oam-key"; kb.textContent = key;
      slot.appendChild(kb);
      const sel = document.createElement("select");
      const noneOpt = document.createElement("option");
      noneOpt.value = ""; noneOpt.textContent = "─";
      sel.appendChild(noneOpt);
      ORN_ADD_ALL.forEach(function (o) {
        const opt = document.createElement("option");
        opt.value = o.s; window.JGB_PAL_EN.shortcut(opt, o.k);
        if (ornAddMap[i] === o.s) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener("change", function () {
        const stem = sel.value || null;
        if (stem) ornAddMap.forEach(function (s, j) { if (j !== i && s === stem) ornAddMap[j] = null; });
        ornAddMap[i] = stem;
        ornAddMaps[ornInstrument] = ornAddMap.slice();   // 수동 수정은 지금 악기 번들에 저장
        rebuildOrnAddKeyMap();
        buildOrnAddMapBar();   // 중복 정리로 다른 슬롯이 비워졌을 수 있어 전체 다시 그림
        if (palView === "orn") buildPalette();
        refreshOrnAddBadges();
        saveState();
      });
      slot.appendChild(sel);
      wrap.appendChild(slot);
    });
  }

  // 시김새 팔레트 아이콘 크기 — 실제 악보(drawCell)가 쓰는 것과 같은 상대 배율 공식으로
  // 계산해서, 팔레트에서도 실제로 그려질 때와 비슷한 비중으로 보이게 한다(칸은 균일해도
  // 아이콘 크기만 종류별로 차이가 남 — 뒤죽박죽이 아니라 의도된 크기 차이가 되게).
  function ornRelSize(o) {
    if (o.c === "tempo") return 0.7;   // 빠르기 — 팔레트 아이콘은 중간 크기로 통일
    if (o.c === "wo") {
      const scale = ATT_SCALE_KEEP.has(o.s) ? 1 : ATT_EXTRA_SCALE;
      return 0.55 * scale * (ATT_SYM_SCALE[o.s] || 1);
    }
    return 0.848 * (SYM_EXTRA_SCALE[o.s] || 1);   // "with"·"both"
  }
  const ORN_REL_VALS = ORN_LIST.map(ornRelSize);
  const ORN_REL_MIN = Math.min.apply(null, ORN_REL_VALS);
  const ORN_REL_MAX = Math.max.apply(null, ORN_REL_VALS);
  function ornIconPx(o) {
    const span = ORN_REL_MAX - ORN_REL_MIN || 1;
    const t = (ornRelSize(o) - ORN_REL_MIN) / span;
    return Math.round(16 + t * (28 - 16));   // 16~28px
  }

  // 한 행의 토큰을 [주 글자(음표/독립기호) + 붙임 시김새] 그룹으로 묶는다. 렌더(drawCell)와
  // 재생(buildAudioEvents)이 같은 규칙을 공유해야 화면과 소리가 어긋나지 않는다.
  function groupRowTokens(toks) {
    const groups = [];
    // 분박 첫머리의 떠이어표는 뒤 율명의 장식이다. 원문 순번과 조정값을 그대로 둔다.
    const prefix = toks[0]?.leading && toks[1]?.base ? toks[0] : null;
    for (let i = prefix ? 1 : 0; i < toks.length; i++) {
      const tk = toks[i];
      const cat = tk.sym ? ORN_CAT[tk.sym] : null;
      const attach = (cat === "wo") || (cat === "both" && groups.length > 0);
      if (attach && groups.length) groups[groups.length - 1].att.push(tk);
      else groups.push({ main: tk, att: prefix && i === 1 ? [prefix] : [] });
    }
    return groups;
  }

  // 기호 이미지 dataURL (없으면 null). 그림이 세 파일에 나뉘어 있는 건 만들어지는 경로가
  // 달라서일 뿐, 쓰는 쪽에선 하나로 보여야 한다 — 장구 구음을 가사줄에 넣는 것처럼 기호가
  // 제 본디 자리를 벗어나는 순간 여기서 못 찾으면 그림이 사라진다.
  function symURL(key) {
    if (window.SYM_DATA && window.SYM_DATA[key]) return window.SYM_DATA[key];
    if (window.NOTE_DATA && window.NOTE_DATA[key]) return window.NOTE_DATA[key];
    if (window.JANGGU_DATA && window.JANGGU_DATA[key]) return window.JANGGU_DATA[key];
    return null;
  }
  const PRE2 = ["배탁", "하배"];   // 두 옥타브 아래
  const PRE2U = ["중청", "겹청"];  // 두 옥타브 위
  const PRE1U = ["청"];            // 한 옥타브 위
  const PRE1D = ["배", "탁"];      // 한 옥타브 아래

  // 공백 없는 문자열 → 음표 토큰 배열 [{base,oct} | {literal}]
  function tokenizeNotes(str) {
    const a = Array.from(str), out = [];
    let i = 0;
    while (i < a.length) {
      const ornClose = ORN_BRACKET_CLOSE[a[i]];
      if (ornClose) {   // {파일명}·[파일명]·(파일명) 또는 …@크기,좌우,상하 = 기호 이미지(+개별 조정)
        let j = i + 1, name = "";
        while (j < a.length && a[j] !== ornClose) { name += a[j]; j++; }
        if (j < a.length) {
          let sym = name, adj = null;
          const at = name.indexOf("@");
          if (at >= 0) {
            sym = name.slice(0, at);
            const p = name.slice(at + 1).split(",");
            adj = { sz: parseFloat(p[0]) || 100, dx: parseFloat(p[1]) || 0, dy: parseFloat(p[2]) || 0 };
          }
          out.push({ sym: ORN_KO[sym] || sym, adj: adj });   // 한글 이름이면 stem으로 변환
          i = j + 1; continue;
        }
      }
      // 기호 약어: -=이음(연음), 쉼/쉼표=쉼표, <=숨표(끝에 쓰면 정간 오른쪽 아래)
      const t2 = a[i] + (a[i + 1] || "");
      if (SYM_MARK[t2]) { out.push({ sym: SYM_MARK[t2] }); i += 2; continue; }
      if (SYM_MARK[a[i]]) { out.push({ sym: SYM_MARK[a[i]] }); i += 1; continue; }
      if (a[i] === "<") { out.push({ breath: true }); i += 1; continue; }
      // 특수 율명(하하배임 등) — 옥타브 접두어 규칙보다 먼저 이름 전체를 통째로 매칭
      // (안 그러면 '하하배임'이 '하'+'하배임'으로 쪼개진다)
      const spn = matchSpecialNote(a, i);
      if (spn) {
        const sp = SPECIAL_NOTES[spn];
        out.push({ base: sp.base, oct: sp.oct, file: sp.file });
        i += spn.length; continue;
      }
      const two = a[i] + (a[i + 1] || "");
      if (PRE2.indexOf(two) >= 0 && BASESET.has(a[i + 2])) { out.push({ base: a[i + 2], oct: -2 }); i += 3; continue; }
      if (PRE2U.indexOf(two) >= 0 && BASESET.has(a[i + 2])) { out.push({ base: a[i + 2], oct: 2 }); i += 3; continue; }
      const one = a[i];
      if (PRE1U.indexOf(one) >= 0 && BASESET.has(a[i + 1])) { out.push({ base: a[i + 1], oct: 1 }); i += 2; continue; }
      if (PRE1D.indexOf(one) >= 0 && BASESET.has(a[i + 1])) { out.push({ base: a[i + 1], oct: -1 }); i += 2; continue; }
      if (BASESET.has(one)) { out.push({ base: one, oct: 0 }); i += 1; continue; }
      out.push({ literal: one }); i += 1;   // 한자/기호 등 그대로 통과
    }
    // 숨표나 빠르기 기호를 걷어 내기 전에, 실제로 율명에 맞붙은 경우만 표시한다.
    if (out[0]?.sym === "roll" && out[1]?.base) out[0].leading = true;
    // 작은배임황 → 㑣을 黃 앞에 짧게 붙인다. 둘은 한 자리를 쓰며
    // 음역과 특수 율명을 포함한 두 음 모두 위의 같은 규칙으로 읽는다.
    if (str.includes("작은")) {
      const merged = [];
      for (let j = 0; j < out.length; j++) {
        if (out[j].literal === "작" && out[j + 1]?.literal === "은" &&
            out[j + 2]?.base && out[j + 3]?.base) {
          merged.push({ ...out[j + 3], grace: out[j + 2] });
          j += 3;
        } else merged.push(out[j]);
      }
      return merged;
    }
    return out;
  }

  // symbol_samples/notes/ — 쉼표 등 기호 이미지의 로컬 서버 폴백 경로로만 쓰임(gitignore로 커밋 제외).
  const NOTE_DIR = "symbol_samples/notes/";
  let noteMode = "font";   // "font" | "hangul" (이미지 표기 옵션은 제거됨)
  let noteScaleCur = 1;    // 율명 크기 배율 (레이아웃 탭 슬라이더, 1 = 기본이자 최소)
  let lyricsScaleCur = 1;  // 가사 크기 배율 (기능바 슬라이더 — 가사 켜졌을 때만 보임)
  let palZoom = 1;         // 율명 팔레트(표·건반) 표시 배율
  let ornPalZoom = 1;      // 시김새 팔레트 표시 배율 — 율명과 따로 조절됨
  let edFontPx = 14;       // 선율 텍스트 에디터 글자 크기(px)

  // ---------- 율명 팔레트 (음역 행 × 음계 열 매트릭스) ----------
  // 행 = 음역(낮은음→높은음), 열 = 12율 음계순
  const SCALE = ["황", "대", "태", "협", "고", "중", "유", "임", "이", "남", "무", "응"];
  const OCT_ROWS = [
    { oct: -2, label: "하배", prefix: "하배" },
    { oct: -1, label: "배",   prefix: "배" },
    { oct: 0,  label: "중성", prefix: "" },
    { oct: 1,  label: "청",   prefix: "청" },
    { oct: 2,  label: "중청", prefix: "중청" }
  ];
  function octPrefix(oct) {
    const row = OCT_ROWS.find(function (r) { return r.oct === oct; });
    return row ? row.prefix : "";
  }
  // 글 value의 caret 바로 앞(또는 caret이 걸친) 율명 하나의 옥타브를 dir(±1)만큼 옮긴다.
  // 정간 입력 카드의 Shift+↑/↓가 쓴다. 바꿀 율명이 없거나 끝 옥타브(하배·중청)면 null.
  // 앞머리는 긴 것부터 맞춘다 — '중청황'의 '중'을 율명 중(仲)으로 읽지 않게.
  function shiftOctaveAt(value, caret, dir) {
    const re = /(하배|중청|배|청)?(황|대|태|협|고|중|유|임|이|남|무|응)/g;
    // 괄호 속은 시김새 이름이라 건너뛴다({떠이어표}의 '이'를 율명으로 읽지 않게)
    const inBr = new Uint8Array(value.length);
    value.replace(/[{\[(][^{}\[\]()]*[}\])]/g, function (t, at) { inBr.fill(1, at, at + t.length); return t; });
    let m, hit = null;
    while ((m = re.exec(value))) {
      if (m.index >= caret) break;
      if (!inBr[m.index]) hit = m;   // caret 앞에서 시작하는 것 중 마지막(커서가 그 율명 안이나 바로 뒤)
    }
    if (!hit) return null;
    const row = OCT_ROWS.find(function (r) { return r.prefix === (hit[1] || ""); });
    const to = OCT_ROWS.find(function (r) { return r.oct === (row ? row.oct : 0) + dir; });
    if (!to) return null;
    const tok = to.prefix + hit[2];
    const end = hit.index + hit[0].length;
    return { value: value.slice(0, hit.index) + tok + value.slice(end),
             caret: caret + (tok.length - hit[0].length) };
  }

  // ---------- 한자 율명 붙여넣기 ----------
  // 정간보 데이터의 정본은 **한글**이고 한자는 그리는 단계의 표기다. 그래서 다른 데서
  // 한자로 된 정간보를 복사해 붙이면 화면에는 그 한자가 그대로 그려져 멀쩡해 보이는데,
  // 앱은 그것을 율명으로 못 읽어 **재생·오선보·MusicXML에서 통째로 빠진다**(실측).
  // 눈으로는 알 수 없는 종류의 어긋남이라 붙여넣는 자리에서 돌려놓는다.
  //
  // 되돌림표는 YUL·OCT_HANJA를 뒤집어 만든다. ★ 같은 한자가 두 뜻을 갖는 것은 **뺀다** —
  // 지금은 -1층의 侇가 유·이 둘에 적혀 있어(둘 중 하나가 오기다) 그 글자만 그대로 둔다.
  // 짐작으로 남의 글자를 바꾸지 않는다.
  // ★ 이 자리(octPrefix 뒤)여야 한다 — OCT_ROWS보다 앞에서 만들면 TDZ에 걸린다.
  const HANJA_TO_YUL = (function () {
    const seen = {};
    const put = function (ch, txt) { (seen[ch] = seen[ch] || {})[txt] = 1; };
    for (const b in YUL) put(YUL[b], b);
    for (const o in OCT_HANJA) {
      for (const b in OCT_HANJA[o]) put(OCT_HANJA[o][b], octPrefix(Number(o)) + b);
    }
    const map = {};
    for (const ch in seen) {
      const v = Object.keys(seen[ch]);
      if (v.length === 1) map[ch] = v[0];
    }
    return map;
  })();
  function fromHanja(text) {
    let out = "";
    for (const ch of text) out += (HANJA_TO_YUL[ch] || ch);
    return out;
  }
  // 선율을 적는 칸에만 건다(곁줄·장단·텍스트는 글자를 적는 자리라 한자가 제 뜻이다).
  // execCommand("insertText")로 넣는 것은 **⌘Z를 살려 두려는 것**이다 — value를 직접
  // 갈아치우면 브라우저의 되돌리기 기록이 끊긴다.
  function wireHanjaPaste(el) {
    el.addEventListener("paste", function (e) {
      const cb = e.clipboardData || window.clipboardData;
      if (!cb) return;
      const t = cb.getData("text");
      if (!t) return;
      const conv = fromHanja(t);
      if (conv === t) return;              // 한자가 없으면 브라우저 기본 동작 그대로
      e.preventDefault();
      let ok = false;
      try { ok = document.execCommand("insertText", false, conv); } catch (err) {}
      if (ok) return;
      const a = el.selectionStart, b = el.selectionEnd;
      el.value = el.value.slice(0, a) + conv + el.value.slice(b);
      el.setSelectionRange(a + conv.length, a + conv.length);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  // 유니코드 한자가 아예 없는 특수 율명(거문고 전용 저음역 등) — 전용 SVG 이미지로 그린다.
  // 12율×5옥타브 전부 이미지를 만드는 대신 실제로 쓰이는 음만 등록: 팔레트 '특수' 줄,
  // 이름 그대로 타이핑, 문법 검사, 재생(base+oct로 음높이 계산)이 모두 이 표를 같이 쓴다.
  const SPECIAL_NOTES = {
    "하하배임": { base: "임", oct: -3, file: "lim_ddd" }
  };
  function matchSpecialNote(a, i) {
    for (const nm in SPECIAL_NOTES) {
      if (a.slice(i, i + nm.length).join("") === nm) return nm;
    }
    return null;
  }
  // 조(악조) 프리셋 — 고르면 표 팔레트가 그 조의 구성음만 적힌 순서대로 모아 보여준다
  const JO_PRESETS = {
    "hwang-pyeong":   { label: "황종 평조",   notes: ["황", "태", "중", "임", "남"] },
    "hwang-gyemyeon": { label: "황종 계면조", notes: ["황", "협", "중", "임", "무"] },
    "jung-pyeong":    { label: "중려 평조",   notes: ["중", "임", "무", "황", "태"] }
  };

  // 커서 위치에 토큰(율명 텍스트) 삽입
  function insertToken(txt) {
    exitOrnEditMode();   // 팔레트로 뭔가를 넣는 건 '다른 입력' — 미세조정 모드를 끈다
    // 직접 입력에서는 숨겨진 글상자의 커서가 아니라 악보에서 짚은 칸만 쓴다.
    // 검색이나 악기 선택으로 카드가 닫혀도 원래 정간을 다시 연다.
    if (inputMode === "direct") {
      restoreCellFromSearch("mel");
      if (!cellEditInput && activeArea === "mel" && activeGak >= 0 && activeCellIdx >= 0) {
        openCellEditor("mel", activeGak, activeCellIdx);
      }
      if (!cellEditInput || cellEditDomain !== "mel") return false;
    }
    if (cellEditInput && cellEditDomain === "mel") {   // 선율 정간 인라인 편집 중이면 그 칸에 삽입
      const inp = cellEditInput;
      const s = inp.selectionStart != null ? inp.selectionStart : inp.value.length;
      const e = inp.selectionEnd != null ? inp.selectionEnd : s;
      inp.value = inp.value.slice(0, s) + txt + inp.value.slice(e);
      const pos = s + txt.length;
      inp.setSelectionRange(pos, pos);
      inp.focus();
      inp.dispatchEvent(new Event("input"));   // 실시간 반영
      return;
    }
    const ta = $("melody");
    const s = ta.selectionStart, e = ta.selectionEnd;
    ta.setRangeText(txt, s, e, "end");
    ta.focus();
    ta.dispatchEvent(new Event("input"));
  }

  function insertJangdanToken(txt) {
    if (cellEditInput && cellEditDomain === "jd") {   // 직접 입력 — 지금 열려 있는 장단 정간 카드에 삽입
      const inp = cellEditInput;
      const s = inp.selectionStart != null ? inp.selectionStart : inp.value.length;
      const e = inp.selectionEnd != null ? inp.selectionEnd : s;
      inp.value = inp.value.slice(0, s) + txt + inp.value.slice(e);
      const pos = s + txt.length;
      inp.setSelectionRange(pos, pos);
      inp.focus();
      inp.dispatchEvent(new Event("input"));
      return;
    }
    const ta = $("jangdan");
    const s = ta.selectionStart, e = ta.selectionEnd;
    ta.setRangeText(txt, s, e, "end");
    ta.focus();
    ta.dispatchEvent(new Event("input"));
  }

  // 가사 커서/편집 중인 칸에 기호 토큰({뜰} 등) 삽입 — insertToken(선율)과 같은 방식.
  function insertLyricToken(txt) {
    if (cellEditInput && cellEditDomain === "ly") {   // 직접 입력 — 지금 열린 가사 정간 카드에 삽입
      const inp = cellEditInput;
      const s = inp.selectionStart != null ? inp.selectionStart : inp.value.length;
      const e = inp.selectionEnd != null ? inp.selectionEnd : s;
      inp.value = inp.value.slice(0, s) + txt + inp.value.slice(e);
      const pos = s + txt.length;
      inp.setSelectionRange(pos, pos);
      inp.focus();
      inp.dispatchEvent(new Event("input"));
      return;
    }
    const ta = $("lyrics");
    const s = ta.selectionStart, e = ta.selectionEnd;
    ta.setRangeText(txt, s, e, "end");
    ta.focus();
    ta.dispatchEvent(new Event("input"));
  }

  // ---------- 가사 기호 팔레트 (special SVG) ----------
  // 클릭하면 편집 중인 가사 칸/커서에 {기호} 토큰이 들어가고, 악보엔 이미지로 표시된다.
  // stem = symbols-data.js(SYM_DATA)의 키(= assets/symbol_svgs/special 파일명).
  // 목록·이름·크기는 js/symbols-registry.js(기호 사전)에서 온다 — 가사줄에 놓이는 기호는
  // 사전에서 at.lyric을 가진 것들이고, 차례는 사전의 lyricOrder가 정한다.
  // 시김새에서 빌려 쓰는 기호(전성·퇴성·추성·운지 s01~s10)는 토큰에 표시 이름을 쓰고
  // 그림은 시김새 stem을 그대로 재사용한다 — 그 '표시 이름 → stem' 표가 LYRIC_SYM_ALIAS다.
  // 가로막대·세로막대는 가로표·세로표로 개명되기 전 옛 토큰 호환용 별칭.
  // (s09는 원본 SVG가 없어 건너뜀 — 시김새 쪽과 동일.)
  const LYRIC_SYMS = SYM_REG.lyricNames;
  const LYRIC_SYM_ALIAS = SYM_REG.lyricAlias;
  function lyricSymStem(name) { return LYRIC_SYM_ALIAS[name] || name; }
  // 기호 SVG의 세로/가로 비율(viewBox에서) — 쌓을 때 실제 잉크 높이를 추정하는 용도.
  // data URL(base64)을 한 번만 풀어 보고 stem별로 캐시한다. 못 읽으면 정사각형(1) 간주.
  const symAspectCache = {};
  function symAspect(stem) {
    if (stem in symAspectCache) return symAspectCache[stem];
    let a = 1;
    try {
      const m = /base64,(.+)$/.exec(symURL(stem) || "");
      const vb = m ? /viewBox="([\d.\s-]+)"/.exec(atob(m[1])) : null;
      if (vb) {
        const p = vb[1].trim().split(/\s+/).map(Number);
        if (p[2] > 0 && p[3] > 0) a = p[3] / p[2];
      }
    } catch (e) { /* 비율을 모르면 1로 둔다 */ }
    symAspectCache[stem] = a;
    return a;
  }
  // 가사 칸 이미지 크기 배율 — 사전의 at.lyric(막대류 0.8, 나머지 0.4). 옛 이름
  // (가로막대·세로막대)도 같은 값으로 들어 있어 기존 문서가 그대로 그려진다.
  const LYRIC_SYM_SCALE = SYM_REG.lyricScale;
  const LYRIC_SYM_SCALE_DEFAULT = 0.4;   // 사전에 없는 낯선 토큰용 안전값
  // 그리는 일은 세 줄이 함께 쓰는 buildSymPalette가 맡는다(아래 '기호 팔레트' 절).
  function buildLyricSymPal() { buildSymPalette($("lyricsSymRow"), "lyric"); }

  // ---------- 악기별 시김새 우선순위 ----------
  // 악기를 고르면 그 악기에서 자주 쓰는 기호가 '각 그룹 안에서' 맨 앞으로 올라온다
  // (붙임표/독립/운지 그룹 구분은 유지 — 그룹마다 입력 동작이 달라 섞지 않는다).
  // 이름은 표시 이름(시김새 k·가사 기호 이름) 기준이고, 시김새·가사 팔레트가 각자
  // 자기한테 있는 이름만 골라 쓴다 — 팔레트에 없는 이름은 조용히 무시된다.
  // 요성표·겹요성표는 농음표를 뜻하므로 농음표로 적음(사용자 확인).
  const BELL_SIGNS = ["늘임표", "겹늘임표", "길이표·점위", "길이표·점아래", "낮게",
                      "겹요성표", "반복표", "조금느리게", "조금속하게"];
  const INSTRUMENT_PRIORITY = {
    "가야금": ["모지", "장지", "튕김", "연튕김", "뜰", "싸랭", "슬기둥1", "슬기둥2", "슬기둥3",
              "전성", "퇴성", "흘림표", "추성", "미는표", "압성"],
    "거문고": ["슬기둥1", "슬기둥2", "슬기둥3", "싸랭", "뜰", "자출", "추성", "퇴성", "전성",
              "s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08",
              "s12", "s13", "s14", "s15", "s16"],
    "대금": ["미는표", "흘림표", "니레", "니라", "니로", "노네", "너녜", "노니로", "노리노",
            "네로네", "느네느", "나니로", "로니로", "느로니르", "느니르", "니루니",
            "나니르노니르", "노", "니", "로", "리", "니나", "느나", "노라", "느니",
            "나니나", "나느나", "니레나", "네로나", "니로나", "니느라니", "느나니나",
            "느나르나니", "농음표", "풀어내림표", "떠이어표", "같은음표"],
    "피리": ["미는표", "흘림표", "서침표", "시루표", "루러표", "농음표", "덧길이표", "반길이표",
            "늘임표", "니레", "니라", "노니노", "나니르", "나니나니르", "느로니르", "로", "니",
            "니나", "느라", "느니", "니레나", "느나", "나니나", "나느나", "낮게", "니로나",
            "느니라", "s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08"],
    "해금": ["미는표", "흘림표", "노", "나", "니나", "노라", "느니", "니레나", "느나", "나니나",
            "루러표", "낮게", "니레", "니라", "나니로", "농음표", "노네", "덧길이표", "반길이표",
            "늘임표", "가로표", "세로표"],
    "아쟁": ["미는표", "흘림표", "니레", "농음표", "늘임표"],
    "양금": ["채굴림", "안칭", "늘임표", "덧길이표", "반길이표"],
    "편종": BELL_SIGNS, "편경": BELL_SIGNS, "방향": BELL_SIGNS
  };
  let ornInstrument = "all";   // "all" | INSTRUMENT_PRIORITY의 키
  function ornInstrumentRank() {
    const rank = new Map();
    (INSTRUMENT_PRIORITY[ornInstrument] || []).forEach(function (name) {
      if (!rank.has(name)) rank.set(name, rank.size);
    });
    return rank;
  }
  // 우선순위로 안정 정렬 — 목록에 없는 항목은 원래 순서 그대로 뒤에 온다
  function sortByInstrument(items, nameOf) {
    const rank = ornInstrumentRank();
    return items
      .map(function (it, i) {
        const r = rank.has(nameOf(it)) ? rank.get(nameOf(it)) : Infinity;
        return { it: it, i: i, r: r };
      })
      .sort(function (a, b) { return (a.r - b.r) || (a.i - b.i); })
      .map(function (x) { return x.it; });
  }
  // (팔레트 칩 정렬은 sortSymChips로 옮겼다 — 아래 '기호 팔레트' 절. 숫자 단축키에 배정된
  //  시김새가 그룹 맨 앞에 오는 규칙은 그대로이고, 이제 세 줄이 그 한 함수를 같이 쓴다.)
  function setOrnInstrument(v, opts) {
    const next = INSTRUMENT_PRIORITY[v] ? v : "all";
    if (next !== ornInstrument) {
      // 숫자 단축키(1~0)는 악기별 번들 — 떠나는 악기 번들에 지금 배정을 저장하고,
      // 가는 악기는 자기 번들이 있으면 그대로, 처음이면 그 악기 우선순위 기본값.
      // 그래서 수동으로 고친 배정이 악기를 오가도 안 날아간다.
      ornAddMaps[ornInstrument] = ornAddMap.slice();
      ornInstrument = next;
      ornAddMap = ornAddMaps[next] ? ornAddMaps[next].slice() : ornAddDefault();
      rebuildOrnAddKeyMap();
      buildOrnAddMapBar();
    }
    document.querySelectorAll(".orn-instrument").forEach(function (s) { s.value = ornInstrument; });
    if (palView === "orn") buildPalette();
    buildLyricSymPal();
    if (!opts || !opts.silent) {
      updatePlayingPart(activePart, ornInstrument);
      render({ keepPlayback: true });
      saveState();
    }
  }

  // ---------- 각 이름 (각 위 라벨: 대여음·중여음·1장 등) ----------
  // 각 번호(0부터)에 소속되어 각 삽입/삭제·페이지 이동을 따라다닌다. 입력은 한글 원문
  // 그대로 저장하고, 악보 '표기'만 한자로 바꾼다 — 모르는 단어는 쓴 그대로 표시.
  const GAK_NAME_HANJA = { "대여음": "大餘音", "중여음": "中餘音", "여음": "餘音",
                           "환입": "還入", "초장": "初章", "종장": "終章" };
  function gakNameDisplay(raw) {
    raw = String(raw).trim();
    // 한자 표시 옵션(장 이름 창 머리줄) — 끄면 쓴 그대로
    const hanja = $("gakNameHanja");
    if (hanja && !hanja.checked) return raw;
    if (GAK_NAME_HANJA[raw]) return GAK_NAME_HANJA[raw];
    const m = /^(\d+)장$/.exec(raw);
    if (m) return numToHanja(parseInt(m[1])) + "章";
    return raw;
  }
  // 각 삽입/삭제 때 이름이 같은 각에 붙어 있게 민다. delta<0이면 [from, from-delta) 구간의 이름은 버림
  function shiftGakNames(from, delta) {
    const next = {};
    Object.keys(gakNames).forEach(function (k) {
      const gi = +k;
      if (delta < 0 && gi >= from && gi < from - delta) return;
      next[gi >= from ? gi + delta : gi] = gakNames[k];
    });
    gakNames = next;
    // 드래그 오프셋도 이름과 같은 각에 붙어 다닌다
    const nextO = {};
    Object.keys(gakNameOffs).forEach(function (k) {
      const gi = +k;
      if (delta < 0 && gi >= from && gi < from - delta) return;
      nextO[gi >= from ? gi + delta : gi] = gakNameOffs[k];
    });
    gakNameOffs = nextO;
    // 각별 정간 수 예외도 같은 각에 붙어 다닌다 — 각을 끼우면 뒤 번호가 한 칸씩 밀린다
    const map = gakBeatsMap(); const nextB = new Map();
    map.forEach(function (n, gi) {
      if (delta < 0 && gi >= from && gi < from - delta) return;
      nextB.set(gi >= from ? gi + delta : gi, n);
    });
    if (nextB.size !== map.size || [...nextB].some(function (e, i) { return e[0] !== [...map][i][0]; }))
      writeGakBeats(nextB);
  }
  function setGakName(gi, raw) {
    raw = String(raw || "").trim();
    if (raw) gakNames[gi] = raw; else { delete gakNames[gi]; delete gakNameOffs[gi]; }
    renderGakNameList();
    render();
    saveState();
  }
  // 도구창의 이름 목록 — 타이핑 중 포커스를 잃지 않게 render()에서는 부르지 않고,
  // 값이 확정될 때(setGakName·상태 복원)만 다시 그린다.
  function renderGakNameList() {
    const list = $("gakNameList");
    if (!list) return;
    list.innerHTML = "";
    const keys = Object.keys(gakNames).map(Number).sort(function (a, b) { return a - b; });
    if (!keys.length) {
      const empty = document.createElement("div");
      empty.className = "tx-empty";
      empty.textContent = "등록된 각 이름이 없습니다. 각 위의 여백을 클릭하거나 각 번호와 이름을 입력한 후 ‘추가’를 선택하세요.";
      list.appendChild(empty);
      return;
    }
    keys.forEach(function (gi) {
      const row = document.createElement("div");
      row.className = "tx-item";
      const lab = document.createElement("span");
      lab.className = "gn-gak";
      lab.textContent = (gi + 1) + "번 각";
      const txt = document.createElement("input");
      txt.type = "text"; txt.value = gakNames[gi]; txt.title = "이름 (예: 1장, 대여음)";
      txt.addEventListener("change", function () { setGakName(gi, txt.value); });
      const del = document.createElement("button");
      del.type = "button"; del.className = "mel-btn"; del.textContent = "✕"; del.title = "이 이름 삭제";
      del.addEventListener("click", function () { setGakName(gi, ""); });
      row.appendChild(lab); row.appendChild(txt); row.appendChild(del);
      list.appendChild(row);
    });
  }
  // 악보에서 각 위 빈 곳을 클릭하면 그 자리에 뜨는 작은 입력 카드 (Enter/바깥 클릭=확정, Esc=취소)
  let gakNameCard = null;
  function closeGakNameCard() {
    if (gakNameCard) { gakNameCard.remove(); gakNameCard = null; }
  }
  function openGakNameCard(gi, pageIdx, cx, topY) {
    closeGakNameCard();
    const svg = pageSvgs[pageIdx]; if (!svg) return;
    const area = $("sheetArea");
    const sr = svg.getBoundingClientRect(), ar = area.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const px = sr.left - ar.left + area.scrollLeft + cx * (sr.width / vb.width);
    const py = sr.top - ar.top + area.scrollTop + topY * (sr.height / vb.height);
    const card = document.createElement("div");
    card.className = "cell-editor";
    card.style.cssText = "position:absolute;left:" + Math.max(2, px - 60) + "px;top:" + Math.max(2, py - 40) + "px;z-index:7;";
    const inp = document.createElement("input");
    inp.type = "text"; inp.value = gakNames[gi] || "";
    inp.placeholder = "예: 1장, 대여음";
    inp.style.cssText = "width:120px;font-size:13px;padding:5px 7px;font-family:inherit;border:1px solid var(--accent);border-radius:6px;";
    card.appendChild(inp);
    area.appendChild(card);
    gakNameCard = card;
    let done = false;
    function commit() { if (done) return; done = true; const v = inp.value; closeGakNameCard(); setGakName(gi, v); }
    function cancel() { if (done) return; done = true; closeGakNameCard(); }
    inp.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter") { e.preventDefault(); commit(); }
      else if (e.key === "Escape") { e.preventDefault(); cancel(); }
    });
    inp.addEventListener("blur", commit);
    inp.focus(); inp.select();
  }

  // ---------- 장단 팔레트 (장구 구음 7종) ----------
  // 이름 목록은 js/symbols-registry.js(기호 사전)에서 at.jd를 가진 항목들. 장단 텍스트는
  // 스페이스를 분박 구분자로 쓰므로, 타이핑/저장/화면 표기 모두 공백 없는 이름으로
  // 통일한다(예: '작은덩').
  const JANGGU_NAMES = SYM_REG.jangguNames;
  // 그리는 일은 세 줄이 함께 쓰는 buildSymPalette가 맡는다(아래 '기호 팔레트' 절).
  // 7개뿐이라 검색·최근·제목줄 없이 칩만 한 격자로 나온다(SYM_RICH_MIN 참고).
  function buildJangdanPalette() { buildSymPalette($("jangdanPalette"), "jd"); }

  // 팔레트 칩 하나 생성(쉼표 등 기호 이미지가 없으면 한자 폰트로 표시)
  // caption: 주 글자 아래 작은 회색 글자로 보여줄 보조 표기(예: 한자 모드엔 입력용 한글, 한글 모드엔 한자)
  // semis: 중성 황 기준 반음 수 — 값이 있으면 클릭 시 그 음을 미리듣기로 들려줌(기호 칩은 없음)
  function paletteChip(label, file, insertText, fallbackChar, dim, caption, semis) {
    const item = document.createElement("div");
    item.className = "pi";
    item.title = "‘" + label + "’ 입력";
    if (caption) item.classList.add("has-cap");
    if (file) {
      const img = document.createElement("img");
      // 악보와 같은 그림을 쓴다(symURL — SVG가 있으면 그쪽이 먼저). 쉼표(pause_007)는 예전
      // NOTE_DATA의 41×33 PNG라 확대하면 흐렸는데, 이제 SYM_DATA의 SVG가 이긴다.
      img.src = symURL(file) || (NOTE_DIR + file + ".png");
      img.alt = label;
      item.appendChild(img);
    } else {
      if (dim) item.classList.add("nofile");
      const ch = document.createElement("span");
      ch.className = "pch";
      const text = fallbackChar || label;
      ch.textContent = text;
      // 한글 접두어(하배/중청 등)처럼 여러 글자면 칸 폭에 맞춰 글자 크기를 줄인다
      const len = Array.from(text).length;
      if (len >= 3) ch.style.fontSize = "9px";
      else if (len === 2) ch.style.fontSize = "13px";
      item.appendChild(ch);
    }
    if (caption) {
      const cap = document.createElement("span");
      cap.className = "pch-cap";
      cap.textContent = caption;
      item.appendChild(cap);
    }
    item.addEventListener("mousedown", function (e) { e.preventDefault(); });
    item.addEventListener("click", function () {
      if ($("palInsert").checked) insertToken(insertText);   // 입력 토글을 끄면 소리만
      if (semis != null) previewNote((parseInt($("hwangPitch").value) || 63) + semis);
    });
    return item;
  }

  // 기호/특수음처럼 음계 매트릭스 밖의 칩을 한 줄(plabel + 칩들)로 붙인다. list가 비면 아무것도 안 함.
  function appendSymRow(wrap, labelText, list) {
    if (!list.length) return;
    const rowEl = document.createElement("div");
    rowEl.className = "prow symrow";
    const lab = document.createElement("span");
    lab.className = "plabel";
    lab.textContent = labelText;
    rowEl.appendChild(lab);
    list.forEach(function (s) {
      const chip = paletteChip(s.label, s.file, s.ins, s.fallback, false, s.cap, s.semis);
      // 캡션이 '입력 글자'만 지고 있으므로 뜻·쓰는 법은 툴팁이 진다(s.tip). paletteChip에
      // 인자를 하나 더 붙이는 대신 여기서 갈아끼운다 — 이 줄 칩만 쓰는 규칙이라서.
      if (s.tip) chip.title = s.tip;
      if (s.ins === "하하배임") window.JGB_PAL_EN.note(chip, "임", -3, s.ins);
      rowEl.appendChild(chip);
    });
    wrap.appendChild(rowEl);
  }

  // ---------- 기호 팔레트 (선율·가사·장단 공용) ----------
  // 세 줄의 팔레트가 이 빌더 하나를 쓴다. 예전엔 시김새·가사·장단이 제각기 다른 함수에
  // 다른 칩 모양이어서 같은 '전성'이 창마다 다르게 생겼고, 검색 같은 걸 붙이려면 세 번
  // 붙여야 했다. 사전이 하나로 합쳐졌으니(js/symbols-registry.js) 보여주는 쪽도 하나면 된다.
  // 줄마다 다른 건 셋뿐이라 그것만 SYM_LANES에 적는다:
  // 어떤 기호를 보여주나 · 어떤 묶음으로 나누나 · 누르면 무엇을 넣나.

  // 칩이 이만큼 넘는 줄에만 검색·최근을 붙인다. 장단(7개)처럼 한눈에 들어오는 줄에
  // 검색칸을 얹으면 자리만 먹고 방해가 된다.
  const SYM_RICH_MIN = 12;
  const SYM_RECENT_MAX = 10;

  // 한글 초성 — 'ㅁㅈ'로 모지를 찾게. 89개를 눈으로 훑는 게 한계라 넣은 길이니 좁히지 말 것.
  const CHOSEONG = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
                    "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
  function toChoseong(str) {
    return Array.from(str).map(function (ch) {
      const i = ch.charCodeAt(0) - 0xAC00;
      return (i >= 0 && i < 11172) ? CHOSEONG[Math.floor(i / 588)] : ch;
    }).join("");
  }
  // 기호 → 그 기호를 쓰는 악기들(악기 우선순위 표를 뒤집은 것). '가야금'으로도 찾게.
  const SYM_INSTRUMENTS = {};
  Object.keys(INSTRUMENT_PRIORITY).forEach(function (inst) {
    INSTRUMENT_PRIORITY[inst].forEach(function (name) {
      SYM_INSTRUMENTS[name] = (SYM_INSTRUMENTS[name] || []).concat(inst);
    });
  });
  const SYM_SEARCH_ALIASES = { "조금속하게": "조금빠르게", "점점속하게": "점점빠르게",
      "낮게": "한음내려", "겹요성표": "요성표", "반복표": "도돌이표 낙양춘",
      "길이표·점위": "덧길이표 반길이표 점위", "길이표·점아래": "덧길이표 반길이표 점아래" };
  function symSearchHay(ch) {
    const instruments = SYM_INSTRUMENTS[ch.ko] || [];
    return [ch.ko, ch.id, toChoseong(ch.ko), SYM_SEARCH_ALIASES[ch.ko], instruments.join(" "),
            window.JGB_PAL_EN.search(ch), instruments.map(window.JGB_LANG.name).join(" ")]
      .join(" ").toLowerCase();
  }

  // 최근 쓴 기호 — 줄마다 따로. 곡 하나에 실제로 쓰는 기호는 열 남짓이라, 매번 목록을
  // 훑지 않게 위에 모아 준다. 상태에 저장돼 다음에 열어도 남아 있다.
  let symRecent = { mel: [], lyric: [], jd: [] };
  function pushSymRecent(laneKey, id) {
    const kept = (symRecent[laneKey] || []).filter(function (x) { return x !== id; });
    const one = {};
    one[laneKey] = [id].concat(kept).slice(0, SYM_RECENT_MAX);
    symRecent = Object.assign({}, symRecent, one);
    // 팔레트 전체가 아니라 '최근' 줄만 다시 그린다 — 통째로 새로 그리면 연달아 고를 때
    // 칩이 발밑에서 출렁여 엉뚱한 걸 누르게 된다.
    document.querySelectorAll(".sym-pal").forEach(function (w) {
      if (w.dataset.lane === laneKey) renderSymRecent(w, laneKey);
    });
    saveState();
  }

  // 검색어는 팔레트를 다시 그려도(악기 변경 등) 유지된다 — 팔레트 id별로 기억.
  const symQuery = {};
  // 검색칸을 누르는 순간 열려 있던 정간 입력 카드가 닫힌다(포커스가 옮겨가서). 어느 칸을
  // 편집 중이었는지 적어 뒀다가 기호를 고를 때 그 칸을 다시 열어 넣는다 — 안 그러면
  // 텍스트 에디터의 엉뚱한 커서 자리에 들어간다.
  let symSearchReturn = null;
  // 기억한 자리는 '딱 한 번'만 쓴다 — 쓰고 나면 지우고, 그 사이 다른 정간을 열었으면
  // openCellEditor가 지운다. 그래서 옛 자리가 나중까지 남아 엉뚱하게 되살아나지 않는다.
  // 줄이 다르면(장단 칸을 편집하다 시김새를 고른 경우 등) 되돌리지 않는다 — 그 칸에
  // 넣을 수 없는 기호라, 되살리면 오히려 엉뚱한 데 들어간다.
  function restoreCellFromSearch(domain) {
    if (cellEditInput || !symSearchReturn || symSearchReturn.d !== domain) return;
    const back = symSearchReturn;
    symSearchReturn = null;
    openCellEditor(back.d, back.gi, back.ci);
    if (cellEditInput) cellEditInput.setSelectionRange(back.start, back.end);
  }

  // 퇴성·추성(both)은 음표에 붙여 쓰는 게 기본이라 붙임표 그룹에 함께 담는다.
  // 이름 미정 시김새 s01~s25(sigimsae-01~25)는 동작은 붙임표(wo)지만 팔레트에선 '운지'라는
  // 별도 그룹으로 독립 기호와 빠르기 사이에 모아 보여준다. 뜰(sigimsae-00)은 이름이
  // 정해졌으니 운지에서 빼고 붙임표에 그대로 둔다.
  const isUnjiId = function (id) { return id.indexOf("sigimsae-") === 0 && id !== "sigimsae-00"; };
  const LENGTH_SIGNS = new Set(["fermata", "fermata-long", "len-double", "len-half",
                                "length-dot-top", "length-dot-bottom", "repeat-section"]);
  const SYM_LANES = {
    mel: {
      domain: "mel",   // 정간 입력 카드(CELL_EDIT)에서 이 줄에 해당하는 이름
      token: function (ch) { return "{" + ch.ko + "}"; },
      syntax: { how: "음 뒤 괄호 안에 넣어 입력", ex: ["황(미는표)", "황{미는표}", "황[미는표]"] },
      badges: true,    // 숫자 단축키 배지는 선율 줄에만 (붙임표 추가 모드용)
      chips: function () {
        return ORN_LIST.map(function (o) {
          return { id: o.s, ko: o.k, c: o.c, url: symURL(o.s), px: ornIconPx(o) };
        });
      },
      groups: [
        { title: "붙임표", sub: "음표 오른쪽에 작게",
          match: function (ch) { return (ch.c === "wo" || ch.c === "both") && !isUnjiId(ch.id) && !LENGTH_SIGNS.has(ch.id); } },
        { title: "길이·반복", sub: "반복표는 정간 아래에 표시",
          match: function (ch) { return LENGTH_SIGNS.has(ch.id); } },
        { title: "독립 기호", sub: "한 칸 차지",
          match: function (ch) { return ch.c === "with"; } },
        { title: "운지", sub: "음표 오른쪽에 작게 붙음",
          match: function (ch) { return isUnjiId(ch.id); } },
        { title: "빠르기", sub: "정간 오른쪽에 세로로 표시",
          match: function (ch) { return ch.c === "tempo"; } }
      ],
      insert: function (ch) {
        // 정간 입력 카드를 열어 둔 채 칩을 누르면 **그 칸에 넣겠다는 뜻**이다 — 추가 모드보다
        // 삽입이 우선(2026-07-27). 예전엔 아래 추가 모드 가지가 먼저라, 숫자가 배정된 칩만
        // 클릭이 '골라두기'가 되어 편집 중인 칸에 아무것도 안 들어갔다(배정 없는 칩과 동작이
        // 갈려 고장처럼 보였다). 카드가 닫혀 있을 때만 추가 모드로 흐른다.
        // 추가 모드에선(지금 이 시김새에 숫자가 배정돼 있으면) 칩 클릭으로 골라둔다 —
        // 마우스엔 '누르고 있기'가 없어 클릭은 켜고, 같은 칩을 다시 누르면 끄는 토글로 둔다
        // (안 그러면 마우스로 고른 건 해제할 길이 없다). ORN_ADD_KEY_BY_STEM은 매번 다시
        // 조회해야 배정을 바꾼 뒤에도 안 어긋난다.
        const editingMel = cellEditInput && cellEditDomain === "mel";
        if (ornAddMode && ORN_ADD_KEY_BY_STEM[ch.id] && !editingMel) {
          if (ornAddArmed === ch.id) disarmOrnAdd(); else armOrnAdd(ch.id);
          return false;   // 넣은 게 아니라 골라둔 것이니 '최근'에 안 쌓는다
        }
        return insertToken(this.token(ch)) !== false;
      }
    },
    lyric: {
      domain: "ly",
      token: function (ch) { return "{" + ch.ko + "}"; },
      // 가사 줄은 '글자를 적는 자리'라 괄호가 있어야 기호로 읽힌다 — 괄호 없이 덩이라 쓰면
      // 그냥 '덩' 글자다. 장단 줄과 갈리는 지점이라 안내에 그 까닭까지 적는다.
      syntax: { how: "괄호 안에 넣어 표시 · 활은 -- 가로표 · | 세로표", ex: ["(덩)", "{덩}", "[덩]"] },
      // 가로표·세로표는 늘 맨 앞 — 악기 우선순위(해금 목록이 "늘임표, 가로표, 세로표" 순인 등)가
      // 늘임표를 앞세워도, 막대 둘은 가장 기본 기호라 순서 고정(늘임표보다 항상 앞).
      pinned: ["가로표", "세로표"],
      chips: function () {
        return LYRIC_SYMS.map(function (name) {
          const stem = lyricSymStem(name);
          const e = SYM_REG.byId[stem];
          return { id: stem, ko: name, url: symURL(stem),
                   cat: e && e.cat, chip: e && e.chip };
        });
      },
      // 장구 구음은 성격이 달라(가락 기호가 아니라 북 소리) 같은 격자에 섞지 않고 따로 묶는다
      groups: [
        { title: "기호", match: function (ch) { return ch.cat !== "장구"; } },
        { title: "장구", match: function (ch) { return ch.cat === "장구"; } }
      ],
      insert: function (ch) { insertLyricToken(this.token(ch)); return true; }
    },
    jd: {
      domain: "jd",
      token: function (ch) { return ch.ko; },
      // 장단 줄은 전부 구음이라 괄호가 필요 없다. 다른 줄 버릇대로 괄호를 씌워도 읽어 준다.
      syntax: { how: "글자 그대로/괄호 안에 넣어 입력 가능", ex: ["덩", "{덩}"] },
      chips: function () {
        const data = window.JANGGU_DATA || {};
        return JANGGU_NAMES.map(function (name) {
          const e = SYM_REG.byId[name];
          return { id: name, ko: name, url: data[name], chip: e && e.chip };
        });
      },
      groups: [{ title: "구음", sub: "장단 줄에 한 소박" }],
      // 장단 토큰만 중괄호가 없다(옛 문법) — 사전이 합쳐져도 이건 그대로 두었다
      insert: function (ch) { insertJangdanToken(this.token(ch)); return true; }
    }
  };

  // 차례: 고정 기호 → 숫자 배정 순(선율) → 악기 우선순위 → 원래 순서.
  // 어느 기준에도 안 걸리면 사전에 적힌 차례 그대로 뒤에 온다(안정 정렬).
  function sortSymChips(chips, lane) {
    const rank = ornInstrumentRank();
    const pin = lane.pinned || [];
    return chips
      .map(function (ch, i) {
        const ki = lane.badges ? ornAddMap.indexOf(ch.id) : -1;
        return { ch: ch, i: i,
                 p: pin.indexOf(ch.ko) === -1 ? 1 : 0,
                 k: ki === -1 ? Infinity : ki,
                 r: rank.has(ch.ko) ? rank.get(ch.ko) : Infinity };
      })
      .sort(function (a, b) { return (a.p - b.p) || (a.k - b.k) || (a.r - b.r) || (a.i - b.i); })
      .map(function (x) { return x.ch; });
  }

  function symChip(ch, lane, laneKey) {
    const item = document.createElement("div");
    item.className = "pi ornchip";
    // 툴팁은 '이 줄에서 실제로 들어가는 글자'를 그대로 보여 준다 — 가사 줄의 {덩}과
    // 장단 줄의 덩이 왜 다른지, 규칙을 설명하지 않아도 눈으로 알게.
    item.title = ch.ko + (ch.ko === ch.id ? "" : " (" + ch.id + ")")
      + "\n→ " + lane.token(ch);
    const entry = SYM_REG.byId[ch.id];
    if (entry && entry.hint) item.title += "\n" + entry.hint;
    if (lane.badges) {
      // data-stem이 붙은 칩만 refreshOrnAddBadges()의 대상 — 가사·장단 칩에 숫자가
      // 잘못 붙지 않게 하는 표식이기도 하다.
      item.dataset.stem = ch.id;
      // 배지는 늘 만들어두고(숫자 배정이 바뀌어도 새로 만들 필요 없이) 내용/보임만
      // refreshOrnAddBadges()가 그때그때 최신 배정으로 갱신한다.
      const badge = document.createElement("span");
      badge.className = "orn-key-badge";
      item.appendChild(badge);
    }
    if (ch.url) {
      const img = document.createElement("img");
      img.src = ch.url; img.alt = ch.ko;
      if (ch.px) { img.style.width = ch.px + "px"; img.style.height = ch.px + "px"; }
      // 사전의 chip = 이 기호만 팔레트에서 더 작게(장구 '다'처럼 실물이 작은 점인 것).
      // CSS 기본 상한 30px에 곱한다. 어느 창에 나오든 같은 크기라야 해서 사전에 둔 값이다.
      else if (ch.chip) {
        const cap = Math.round(30 * ch.chip);
        img.style.maxWidth = cap + "px"; img.style.maxHeight = cap + "px";
      }
      item.appendChild(img);
    }
    const cap = document.createElement("span");
    cap.className = "ocap"; cap.textContent = ch.ko;
    item.appendChild(cap);
    window.JGB_PAL_EN.symbol(item, ch, lane.token(ch));
    item.addEventListener("mousedown", function (e) { e.preventDefault(); });   // 편집 중인 칸의 포커스 유지
    item.addEventListener("click", function () {
      restoreCellFromSearch(lane.domain);
      if (lane.insert(ch)) pushSymRecent(laneKey, ch.id);
    });
    return item;
  }

  // 제목줄 + 칩 격자 한 묶음. withHead가 거짓이면 칩만(장단처럼 한 묶음뿐인 짧은 줄).
  function symSection(title, sub, chips, lane, laneKey, withHead) {
    const frag = document.createDocumentFragment();
    if (withHead) {
      const head = document.createElement("div");
      head.className = "orn-sec";
      const tb = document.createElement("b"); tb.textContent = title;
      const ts = document.createElement("span"); ts.textContent = sub || "";
      head.appendChild(tb); head.appendChild(ts);
      frag.appendChild(head);
    }
    const row = document.createElement("div");
    row.className = "ornrow";
    chips.forEach(function (ch) { row.appendChild(symChip(ch, lane, laneKey)); });
    frag.appendChild(row);
    return frag;
  }

  function renderSymRecent(wrap, laneKey) {
    const box = wrap.querySelector(".sym-recent");
    if (!box) return;
    box.innerHTML = "";
    const lane = SYM_LANES[laneKey];
    const all = lane.chips();
    if (all.length < SYM_RICH_MIN) return;                 // 짧은 줄엔 안 붙인다
    if (wrap.querySelector(".sym-category")?.value) return;
    if ((symQuery[wrap.id] || "").trim()) return;          // 검색 중엔 결과만 보여준다
    const byId = {};
    all.forEach(function (ch) { byId[ch.id] = ch; });
    const list = (symRecent[laneKey] || [])
      .map(function (id) { return byId[id]; })
      .filter(Boolean);
    if (!list.length) return;
    box.appendChild(symSection("최근", "방금 쓴 기호", list, lane, laneKey, true));
  }

  // 곁줄과 장단에서 같은 기호의 표기법이 다르다(곁줄은 {덩}, 장단은 덩).
  function makeSymHint(lane) {
    const row = document.createElement("div");
    row.className = "orn-syntax-hint sym-hint";
    // 개조식 — 서술어 없이 '무엇을 어떻게' + 보기. 팔레트 위에 늘 떠 있는 한 줄이라
    // 짧을수록 읽힌다(긴 설명은 머리줄의 ? 안내가 진다).
    row.appendChild(document.createTextNode("✎ " + lane.syntax.how + " ex) "));
    lane.syntax.ex.forEach(function (ex, i) {
      if (i) row.appendChild(document.createTextNode(" · "));
      const m = document.createElement("span");
      m.className = "mono"; m.textContent = ex;
      row.appendChild(m);
    });
    return row;
  }

  // 검색줄은 한 번 만들면 다시 만들지 않는다 — 다시 만들면 타이핑 중 포커스와 커서가 날아간다.
  function makeSymSearch(wrap, laneKey) {
    const row = document.createElement("div");
    row.className = "sym-search";
    const inp = document.createElement("input");
    inp.type = "text";   // "search"로 두면 브라우저 기본 지우개가 우리 ×와 겹친다
    inp.className = "sym-search-input";
    inp.placeholder = "이름·초성·악기로 찾기";
    inp.setAttribute("aria-label", "기호 검색");
    inp.value = symQuery[wrap.id] || "";
    // blur보다 먼저 오는 이벤트라 '편집 중이던 칸'은 여기서 붙잡아야 한다
    function rememberInput() {
      if (!cellEditInput || !cellEditDomain || cellEditGi < 0) return;
      symSearchReturn = { d: cellEditDomain, gi: cellEditGi, ci: cellEditCi,
        start: cellEditInput.selectionStart, end: cellEditInput.selectionEnd };
    }
    inp.addEventListener("mousedown", rememberInput);
    const apply = function () { symQuery[wrap.id] = inp.value; buildSymPalette(wrap, laneKey); };
    inp.addEventListener("input", apply);
    inp.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중엔 건드리지 않는다
      if (e.key !== "Escape") return;
      e.preventDefault();
      inp.value = ""; apply();
    });
    const clr = document.createElement("button");
    clr.type = "button"; clr.className = "sym-search-x"; clr.textContent = "×";
    clr.title = "검색 지우기 (Esc)";
    clr.addEventListener("mousedown", function (e) { e.preventDefault(); });
    clr.addEventListener("click", function () { inp.value = ""; apply(); inp.focus(); });
    if (laneKey === "mel") {
      const filter = document.createElement("select");
      filter.className = "sym-category";
      filter.setAttribute("aria-label", "기호 분류");
      filter.add(new Option("전체", ""));
      SYM_LANES.mel.groups.forEach(g => filter.add(new Option(g.title, g.title)));
      filter.addEventListener("mousedown", rememberInput);
      filter.addEventListener("change", apply);
      row.appendChild(filter);
    }
    row.appendChild(inp); row.appendChild(clr);
    return row;
  }

  function buildSymPalette(wrap, laneKey) {
    const lane = SYM_LANES[laneKey];
    if (!wrap || !lane) return;
    wrap.classList.add("sym-pal");
    wrap.dataset.lane = laneKey;
    let all = lane.chips();
    const rich = all.length >= SYM_RICH_MIN;
    // 머리(문법 안내 + 검색줄)는 한 번만 만들고 그대로 둔다 — 검색칸을 다시 만들면
    // 타이핑 중 포커스와 커서가 날아간다. 몸통(.sym-body)만 매번 새로 그린다.
    let head = wrap.querySelector(".sym-head");
    if (!head) {
      wrap.innerHTML = "";
      head = document.createElement("div");
      head.className = "sym-head";
      if (laneKey !== "mel") head.appendChild(makeSymHint(lane));
      wrap.appendChild(head);
    }
    let search = head.querySelector(".sym-search");
    if (search && !rich) { search.remove(); search = null; }
    if (!search && rich) head.appendChild(makeSymSearch(wrap, laneKey));
    const filter = head.querySelector(".sym-category");
    const category = filter && lane.groups.find(g => g.title === filter.value);
    if (category) all = all.filter(category.match);
    let body = wrap.querySelector(".sym-body");
    if (!body) {
      body = document.createElement("div");
      body.className = "sym-body";
      wrap.appendChild(body);
    }
    body.innerHTML = "";
    const recent = document.createElement("div"); recent.className = "sym-recent";
    const groups = document.createElement("div"); groups.className = "sym-groups";
    body.appendChild(recent); body.appendChild(groups);

    const q = (rich ? (symQuery[wrap.id] || "") : "").trim().toLowerCase();
    if (q) {
      // 검색 중엔 묶음을 접고 한 줄로 — 어느 묶음에 있는지가 아니라 '있나 없나'가 궁금할 때다
      const query = q.replace(/[\s·]+/g, "");
      const hit = all.filter(ch => symSearchHay(ch).replace(/[\s·]+/g, "").includes(query));
      if (hit.length) {
        groups.appendChild(symSection("찾음", hit.length + "개", sortSymChips(hit, lane), lane, laneKey, true));
      } else {
        const msg = document.createElement("div");
        msg.className = "sym-empty";
        msg.textContent = "‘" + inpText(q) + "’에 맞는 기호가 없습니다.";
        groups.appendChild(msg);
      }
      refreshOrnAddBadges();
      return;
    }
    renderSymRecent(wrap, laneKey);
    const withHead = rich || lane.groups.length > 1;
    const sections = lane.groups.slice();
    if (laneKey === "mel" && INSTRUMENT_PRIORITY[ornInstrument] === BELL_SIGNS) {
      sections.unshift(sections.splice(sections.findIndex(g => g.title === "길이·반복"), 1)[0]);
    }
    sections.forEach(function (grp) {
      const list = grp.match ? all.filter(grp.match) : all.slice();
      if (!list.length) return;
      groups.appendChild(symSection(grp.title, grp.sub, sortSymChips(list, lane), lane, laneKey, withHead));
    });
    refreshOrnAddBadges();
  }
  // 검색어를 안내문에 그대로 보여주기 위한 다듬기(길면 자른다)
  function inpText(q) { return q.length > 20 ? q.slice(0, 20) + "…" : q; }

  // 시김새(선율) 팔레트 — 에디터/직접 입력 양쪽에서 이 함수로 들어온다
  function buildOrnPalette(wrap) {
    wrap.classList.add("orn-view");
    buildSymPalette(wrap, "mel");
  }

  // ---------- 시김새 추가 모드(직접 입력) ----------
  // 숫자키(또는 붙임표 칩 클릭)로 붙임표 시김새를 '골라두고(armed)', 악보의 음을 클릭하면
  // 그 옆에 붙는다. 정간 하나에 음이 여럿(분박)이면 칸의 맨 끝(가장 최근 음) 뒤에 붙인다.
  function armOrnAdd(stem) {
    ornAddArmed = stem;
    refreshOrnAddBadges();
  }
  function refreshOrnAddBadges() {
    document.body.classList.toggle("orn-add-on", ornAddMode);
    // data-stem이 붙은 칩 = 선율 줄 칩만. 가사·장단 칩에 숫자 배지가 잘못 붙지 않게.
    document.querySelectorAll(".ornchip[data-stem]").forEach(function (el) {
      const stem = el.dataset.stem;
      const key = ORN_ADD_KEY_BY_STEM[stem];
      const badge = el.querySelector(".orn-key-badge");
      if (badge) badge.textContent = key || "";
      el.classList.toggle("orn-no-key", !key);   // 숫자 배정이 없으면 배지 자리를 숨김
      el.classList.toggle("orn-armed", ornAddMode && !!ornAddArmed && stem === ornAddArmed);
    });
  }
  // 숫자키는 '누르고 있는 동안에만' 붙임표를 골라둔다(keydown=고름 / keyup=해제) — 한 번
  // 눌러 계속 붙던 예전 방식은 해제할 길이 없어 불편했다. 키를 누른 채 악보의 음을 클릭하면
  // 붙고, 키를 떼면 곧바로 풀린다.
  function disarmOrnAdd() {
    if (!ornAddArmed && !ornAddHeldKey) return;
    ornAddHeldKey = null; ornAddArmed = null;
    refreshOrnAddBadges();
  }
  document.addEventListener("keydown", function (e) {
    if (cursorMode === "listen" || !ornAddMode || inputMode !== "direct") return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;   // 텍스트 입력 중엔 숫자를 그대로 타이핑
    const idx = ORN_ADD_KEYS.indexOf(e.key);
    if (idx < 0) return;
    const stem = ornAddMap[idx];
    if (!stem) return;
    e.preventDefault();
    ornAddHeldKey = e.key;
    armOrnAdd(stem);
  });
  document.addEventListener("keyup", function (e) {
    if (ornAddHeldKey && e.key === ornAddHeldKey) disarmOrnAdd();
  });
  // 키를 누른 채 창을 벗어나면 keyup을 놓쳐 armed가 남을 수 있다 — 안전하게 해제
  window.addEventListener("blur", disarmOrnAdd);

  // 빈 정간에는 단독으로 모서리에 놓이는 흘림표·미는표만 허용한다.
  // rowIdx: 분박(스페이스로 나뉜 여러 음)이 있을 때 그중 어느 음 뒤에 붙일지(클릭한 세로 위치 기준).
  // 생략하거나 범위를 벗어나면 맨 끝 음 뒤에 붙인다(기존 동작과 동일).
  function addOrnToCell(gi, ci, rowIdx) {
    if (!ornAddArmed) return;
    const o = ORN_LIST.find(function (x) { return x.s === ornAddArmed; });
    if (!o) return;
    const cur = CELL_EDIT.mel.getText(gi, ci);
    if (!cur.trim() && !ATT_CORNER.has(o.s)) return;
    const rows = cur.split(" ");
    const idx = (rowIdx != null && rowIdx >= 0 && rowIdx < rows.length) ? rowIdx : rows.length - 1;
    rows[idx] = rows[idx] + "{" + o.k + "}";
    CELL_EDIT.mel.setText(gi, ci, rows.join(" "));
  }

  // ---------- 피아노 팔레트 (건반 위 율명, 클릭 입력 + 미리듣기) ----------
  const WEST_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  function isBlackKey(midi) { return [1, 3, 6, 8, 10].indexOf(midi % 12) >= 0; }
  function westName(midi) { return WEST_NAMES[midi % 12] + (Math.floor(midi / 12) - 1); }

  // 미리듣기용 컨텍스트는 재생용과 분리(재생 정지 시 close 되므로)
  let previewCtx = null, previewSerial = 0;
  function instrumentSound() {
    return !!window.jgbInstruments && $("playSound").value === "instrument";
  }
  function previewNote(midi) {
    if (!$("palSound").checked) return;   // 소리 미리듣기 토글 (표/건반 공통)
    if (window.jgbAudioSession) window.jgbAudioSession.begin(true);   // iOS 무음 모드에서도 들리게(js/ios-audio.js)
    try {
      if (!previewCtx) previewCtx = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = previewCtx;
      if (ctx.state === "suspended") ctx.resume();
      if (instrumentSound()) {
        const instrument = ornInstrument, id = ++previewSerial;
        window.jgbInstruments.prepare(ctx, [{ instrument: instrument, midi: midi }]).then(function () {
          if (id !== previewSerial || !instrumentSound() || instrument !== ornInstrument || !$("palSound").checked) return;
          window.jgbInstruments.preview(ctx, instrument, midi);
        });
        return;
      }
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = midiToFreq(midi);
      const t0 = ctx.currentTime;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.015);
      g.gain.linearRampToValueAtTime(0, t0 + 0.35);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.4);
    } catch (e) {}
  }

  function buildPianoPalette(wrap) {
    wrap.innerHTML = "";
    const baseMidi = parseInt($("hwangPitch").value) || 63;   // 중성 황 = 재생 기준음과 연동
    if ($("pianoBase")) $("pianoBase").value = String(baseMidi);
    const KW = 34, KB = 21;   // 흰건반/검은건반 폭(px) — CSS와 맞춤
    const kb = document.createElement("div");
    kb.className = "piano-kb";
    const startMidi = baseMidi - 24, endMidi = baseMidi + 35;   // 하배황 ~ 중청응
    // 맨 끝이 검은건반이면 받쳐줄 흰건반(율명 없음)을 하나 더 그림
    const from = isBlackKey(startMidi) ? startMidi - 1 : startMidi;
    const to = isBlackKey(endMidi) ? endMidi + 1 : endMidi;
    let wCount = 0, hwangKey = null;
    for (let midi = from; midi <= to; midi++) {
      const black = isBlackKey(midi);
      const key = document.createElement("div");
      key.className = black ? "pkey-b" : "pkey-w";
      if (midi < startMidi || midi > endMidi) {
        key.classList.add("pk-ghost");
      } else {
        const semis = midi - baseMidi;
        const oct = Math.floor(semis / 12);
        const base = SCALE[((semis % 12) + 12) % 12];
        const label = octPrefix(oct) + base;
        const yul = document.createElement("span");
        yul.className = "pk-yul";
        yul.textContent = label;
        const n = Array.from(label).length;
        yul.style.fontSize = black ? (n >= 3 ? "9px" : n === 2 ? "11px" : "13px")
                                   : (n >= 3 ? "10px" : n === 2 ? "13px" : "16px");
        key.appendChild(yul);
        const west = document.createElement("span");
        west.className = "pk-west";
        west.textContent = westName(midi);
        key.appendChild(west);
        key.title = "‘" + label + "’ 입력 (" + westName(midi) + ")";
        window.JGB_PAL_EN.note(key, base, oct, label);
        (function (txt, m) {
          key.addEventListener("mousedown", function (e) { e.preventDefault(); });
          key.addEventListener("click", function () {
            if ($("palInsert").checked) insertToken(txt);   // 입력 토글을 끄면 소리만
            previewNote(m);
          });
        })(label, midi);
        if (semis === 0) hwangKey = key;
      }
      if (black) key.style.left = (wCount * KW - KB / 2) + "px";
      else wCount++;
      kb.appendChild(key);
    }
    kb.style.width = (wCount * KW) + "px";
    wrap.appendChild(kb);
    fitPianoHeight();   // 팔레트 영역 높이에 맞춰 건반 높이 조정 (위아래 스크롤 없음)
    // 기본 스크롤: 중성 황 부근이 보이도록
    const pw = $("paletteWrap");
    if (hwangKey && pw) pw.scrollLeft = Math.max(0, hwangKey.offsetLeft - pw.clientWidth * 0.35);
  }

  function buildPalette() {
    const wrap = $("notePalette");
    if (!wrap) return;
    const pianoOn = palView === "yul" && yulMode === "piano";
    if ($("paletteCol")) {
      $("paletteCol").classList.toggle("orn-active", palView === "orn");
      $("paletteCol").classList.toggle("piano-active", pianoOn);
    }
    wrap.classList.toggle("orn-view", palView === "orn");
    wrap.classList.toggle("yul-grid", palView === "yul" && !pianoOn);
    if (palView === "orn") { buildOrnPalette(wrap); return; }
    if (pianoOn) { buildPianoPalette(wrap); return; }
    wrap.innerHTML = "";
    const data = window.NOTE_DATA || {};

    // 공통 기호는 두 보기 위에 고정하고 표 밖 음만 특수 줄에 둔다.
    const markList = [];
    Object.keys(SPECIAL_NOTES).forEach(function (nm) {
      const sp = SPECIAL_NOTES[nm];
      if (data[sp.file]) markList.push({ file: sp.file, label: nm, ins: nm, cap: nm,
                                        tip: "‘" + nm + "’ — " + octPrefix(sp.oct + 1) + sp.base +
                                             "보다 한 옥타브 낮은 음(표 밖)",
                                        semis: SCALE.indexOf(sp.base) + sp.oct * 12 });
    });
    appendSymRow(wrap, "특수", markList);

    // 조 프리셋을 고르면 그 조의 구성음만 적힌 순서대로, 아니면 12율 전체
    const jo = JO_PRESETS[$("joPreset").value];
    const cols = jo ? jo.notes : SCALE;
    wrap.style.setProperty("--pitch-count", cols.length);
    window.JGB_PAL_EN.registerBar(wrap);

    // 열 머리글 (음계: 황~응 또는 조 구성음)
    const head = document.createElement("div");
    head.className = "prow headrow";
    const corner = document.createElement("span");
    corner.className = "plabel";
    head.appendChild(corner);
    cols.forEach(function (base) {
      const h = document.createElement("span");
      h.className = "phead";
      h.textContent = base;
      head.appendChild(h);
    });
    wrap.appendChild(head);

    // 음역(하배→중청) 행 × 음계 열
    const mode = $("noteMode").value;   // 루프 밖에서 한 번만 조회
    OCT_ROWS.forEach(function (row) {
      const rowEl = document.createElement("div");
      rowEl.className = "prow";
      window.JGB_PAL_EN.registerRow(rowEl, row.oct);
      const lab = document.createElement("span");
      lab.className = "plabel";
      lab.textContent = row.label;
      rowEl.appendChild(lab);
      cols.forEach(function (base) {
        const label = row.prefix + base;
        // 변형 한자(지원 시) → 기본 한자(변형자 없으면 흐리게, 악보엔 점 표기)
        const variant = row.oct ? octHanja(base, row.oct) : null;
        const hanja = variant || YUL[base] || base;
        let fallback, dim, caption;
        if (mode === "hangul") { fallback = label; dim = false; caption = hanja; }
        else { fallback = hanja; dim = !variant && row.oct !== 0; caption = label; }
        const semis = SCALE.indexOf(base) + row.oct * 12;
        const chip = paletteChip(label, null, label, fallback, dim, caption, semis);
        chip.setAttribute("aria-label", label);
        window.JGB_PAL_EN.note(chip, base, row.oct, label);
        // 좁은 패널에서는 음역은 행 머리에 한 번만, 각 칸에는 율명만 쓴다.
        if (mode === "hangul") {
          const ch = chip.querySelector(".pch");
          const prefix = document.createElement("span");
          prefix.className = "pch-prefix";
          prefix.textContent = row.prefix;
          ch.replaceChildren(prefix, base);
        } else chip.querySelector(".pch-cap").classList.add("pch-ko");
        rowEl.appendChild(chip);
      });
      wrap.appendChild(rowEl);
    });
  }

  // 장단 칸 하나 그리기: 정간 옆 좁은 줄에 구음 기호(들)를 세로로 배치(분박과 동일한 공백 규칙)
  // '다'는 원본 svg가 거의 정사각형(작은 점 하나)이라 contain 상자를 꽉 채워 세로로 긴
  // 다른 기호들보다 유독 커 보인다 — 팔레트(styles.css의 img[alt="다"])와 같은 이유로
  // 악보에서도 따로 줄여 그린다.
  // 기호별 배율은 사전(js/symbols-registry.js)의 at.jd — '다'가 0.15인 사연도 거기 적혀 있다.
  const JANGGU_DRAW_SCALE = SYM_REG.jangguScale;
  function drawJangdanCell(svg, x, yTop, width, cellH, content) {
    const rows = content.split(/\s+/).filter(Boolean);
    if (!rows.length) return;
    const data = window.JANGGU_DATA || {};
    const rowH = cellH / rows.length;
    // 기호 크기는 분박(행) 수와 무관하게 한 가지로 고정 — 율명(drawCell)·가사(drawLyricCell)가
    // 행 수와 무관하게 같은 크기를 쓰는 것과 같은 규칙(행이 많아지면 촘촘해질 뿐 줄어들지 않는다).
    // 예전엔 rowH(=cellH/행수)에 비례해 분박이 생기면 확 작아졌다.
    const box0 = Math.min(width * 0.6, cellH * 0.46);
    rows.forEach(function (raw, i) {
      // 장단 줄은 전부 구음이라 괄호가 필요 없지만, 다른 줄 버릇대로 {덩}이라 쳐도 읽어 준다
      const name = stripSymBracket(raw);
      const cy = yTop + rowH * (i + 0.5);
      // 이음(-)은 장구 기호가 아니라 앞 박을 이어가는 표시 — 예전엔 data["-"]가 없어 그냥
      // 사라졌다. 선율(drawGlyph)처럼 가로로 늘인 대시(-)로 보이게 그린다.
      if (name === "-") {
        const cx = x + width / 2, fs = box0;
        const t = el("text", { x: cx, y: cy + fs * 0.28, "text-anchor": "middle",
          "font-size": fs, "font-family": NOTE_FONT, fill: "#111" });
        t.textContent = "-";
        t.setAttribute("transform", "translate(" + cx + " 0) scale(" + TIE_STRETCH + " 1) translate(" + (-cx) + " 0)");
        svg.appendChild(t);
        return;
      }
      const href = data[name];
      if (!href) return;
      const box = box0 * (JANGGU_DRAW_SCALE[name] || 1);
      const im = el("image", { x: x + (width - box) / 2, y: cy - box / 2, width: box, height: box,
        preserveAspectRatio: "xMidYMid meet" });
      im.setAttribute("href", href);
      im.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);
      svg.appendChild(im);
    });
  }

  // 율명 분박 행들의 세로 중심 — drawCell과 같은 배치 규칙(이음(-) 단독 행 눌림,
  // 2분박 좁힘)을 그대로 따라 계산한다. 가사가 옆 율명과 나란히 앉는 데 쓴다.
  function melodyRowCenters(melRows, yTop, cellH) {
    const n = melRows.length;
    const weights = melRows.map(function (r) { return (n > 1 && r === "-") ? TIE_ROW_WEIGHT : 1; });
    if (weights.some(function (w) { return w !== 1; })) {
      const total = weights.reduce(function (a, b) { return a + b; }, 0);
      const centers = []; let acc = 0;
      for (let r = 0; r < n; r++) {
        const h = cellH * weights[r] / total;
        centers.push(yTop + acc + h / 2); acc += h;
      }
      return centers;
    }
    if (n === 2) {
      const halfGap = (cellH / 4) * PAIR_GAP_SCALE;
      return [yTop + cellH / 2 - halfGap, yTop + cellH / 2 + halfGap];
    }
    const rowH = cellH / n;
    return melRows.map(function (_, i) { return yTop + rowH * (i + 0.5); });
  }

  // 가사 칸 하나 그리기: 정간 오른쪽 좁은 줄에 글자를 세로로 배치(분박과 동일한 공백 규칙).
  // 옆 정간의 율명이 분박이면 가사도 그 행 위치를 그대로 따라가 '율 하나-가사 하나'로
  // 나란히 앉고, 글자 크기도 분박 수 때문에 줄지 않는다(율명 글자가 안 줄어드는 것과 같은
  // 규칙). 가사 글자 수가 율 수보다 많을 때만 예전처럼 가사 기준 등분으로 물러난다.
  function drawLyricCell(svg, x, yTop, width, cellH, content, family, melContent) {
    const rows = content.split(/\s+/).filter(Boolean);
    if (!rows.length) return;
    const melRows = (melContent || "").split(/\s+/).filter(Boolean);
    const followMel = melRows.length > 1 && rows.length <= melRows.length;
    const centers = followMel
      ? melodyRowCenters(melRows, yTop, cellH)
      : rows.map(function (_, i) { return yTop + (cellH / rows.length) * (i + 0.5); });
    // 글자 크기는 분박·글자 수와 무관하게 문서 전체 한 가지 — 율명 글자가 행 수와
    // 무관하게 고정인 것과 같은 규칙(행이 많으면 촘촘해질 뿐 줄어들지 않는다).
    // 여기에 '가사 크기' 슬라이더 배율만 곱한다(여러 글자 행의 넘침 방지 캡은 배율과 무관).
    const fs = Math.min(width * 0.86, cellH * 0.7) * lyricsScaleCur;
    // 가사 기호 하나의 그리기 상자(bw·bh)와 잉크 높이 — 기호만 쌓을 때와 글자에 섞일 때가 같이 쓴다
    function lyricSymItem(nm) {
      const sc = (nm in LYRIC_SYM_SCALE) ? LYRIC_SYM_SCALE[nm] : LYRIC_SYM_SCALE_DEFAULT;
      const stem = lyricSymStem(nm);
      const e = SYM_REG.byId[stem];
      // 세로 박스는 행 높이가 아니라 '정간 높이' 기준 — 글자 크기가 분박 수와
      // 무관하게 고정인 것과 같은 규칙. 행이 많으면 촘촘해질 뿐 안 줄어든다.
      const bw = width * 0.95 * sc;
      // 상자가 세로로 길면(폭의 2.5배쯤) 세로로 긴 기호만 높이를 꽉 채워 둥근 기호보다
      // 훨씬 커진다. '표'류(세로표 등)는 칸을 가로지르는 게 제 노릇이라 그게 맞지만,
      // 구음처럼 한 글자로 읽히는 기호는 서로 키가 같아야 한다 — box:"square"를 단
      // 기호는 장단 줄과 같은 정사각 상자에 넣어, 둥글든 길쭉하든 키를 맞춘다.
      const bh = (e && e.box === "square") ? bw : cellH * 0.95 * sc;
      return { stem: stem, bw: bw, bh: bh, ink: Math.min(bh, bw * symAspect(stem)) };
    }
    const rowH = cellH / rows.length;
    rows.forEach(function (str, i) {
      if (str === "-") return;   // '-'는 자리표 — 자리(행 순서)만 차지하고 그리지는 않는다
      // {기호} 토큰이면 글자 대신 이미지를 한 글자처럼 그린다(원본 비율 유지).
      // 한글 별칭(전성·퇴성·추성)은 시김새 SVG stem으로 바꿔서 찾는다.
      // 한 행에 토큰이 여럿({모지}{퇴성})이면 옆이 아니라 위아래로 쌓고, 각각의
      // 크기는 단독일 때와 똑같이 유지한다. 간격은 그리기 박스가 아니라 '실제 잉크
      // 높이'(viewBox 비율로 추정) 기준으로 바짝 붙인다 — 박스엔 meet 정렬 여백이
      // 커서 박스 간격으로 쌓으면 실제 기호끼리는 멀어 보인다.
      const symTokens = str.match(SYM_TOKEN_RE);
      if (symTokens && symTokens.join("") === str) {
        const names = symTokens.map(function (t) { return t.slice(1, -1); });
        if (names.every(function (nm) { return symURL(lyricSymStem(nm)); })) {
          const items = names.map(lyricSymItem);
          const gapY = width * 0.18;   // 기호(잉크) 사이 틈 — 빡붙지 않게 아주 약간만
          const total = items.reduce(function (a, it) { return a + it.ink; }, 0)
            + gapY * (items.length - 1);
          let yCur = centers[i] - total / 2;
          items.forEach(function (it) {
            const inkCy = yCur + it.ink / 2;   // 잉크는 박스 세로 중앙에 그려진다(meet)
            drawSymImageRect(svg, it.stem, x + width / 2 - it.bw / 2, inkCy - it.bh / 2, it.bw, it.bh);
            yCur += it.ink + gapY;
          });
          return;
        }
      }
      // 글자(+붙은 기호) 분박. 규칙 셋(2026-10-01 사용자 요청):
      // ① 한 분박에 글자가 여럿('더지')이면 **아래로** 쌓는다 — 예전엔 가로로 눌러 담아
      //   글자가 확 작아졌다. 글자 크기는 한 글자일 때 그대로이고, 분박 자리를 넘칠 때만 줄인다.
      // ② 다만 옆 정간의 그 분박이 **좌우로** 나뉘어 있으면(`황태`) 가로로 따라간다(예전 방식).
      // ③ 사전에 있는 기호 토큰(`새{뜰}`)은 글자 **오른쪽**에 작게 붙는다(선율의 붙임 시김새처럼).
      //   기호는 바로 앞 글자에 붙고, 맨 앞의 기호는 첫 글자에 붙는다.
      //   사전에 없는 토큰은 무엇인지 모르므로 괄호째 글자 한 덩이로 남긴다.
      const units = [];
      let pend = [];
      let last = 0;
      const pushText = function (txt) {
        Array.from(txt).forEach(function (ch) {
          units.push({ text: ch, syms: pend }); pend = [];
        });
      };
      str.replace(SYM_TOKEN_RE, function (tok, off) {
        const nm = tok.slice(1, -1);
        if (off > last) pushText(str.slice(last, off));
        last = off + tok.length;
        if (symURL(lyricSymStem(nm))) {
          if (units.length && !pend.length) units[units.length - 1].syms.push(nm);
          else pend.push(nm);
        } else {
          units.push({ text: tok, syms: pend }); pend = [];
        }
        return tok;
      });
      if (last < str.length) pushText(str.slice(last));
      if (pend.length && units.length) units[units.length - 1].syms = units[units.length - 1].syms.concat(pend);

      const melRow = (followMel || melRows.length === rows.length) ? melRows[i] : null;
      const melCols = melRow ? groupRowTokens(tokenizeNotes(melRow).filter(occupiesBeat)).length : 1;
      const drawText = function (txt, f, cx, cy, maxW) {
        const t = el("text", { x: cx, y: cy + f * 0.36, "text-anchor": "middle",
          "font-size": f, "font-family": family || CJK, "font-weight": 500, fill: "#000" });
        const n = Array.from(txt).length;
        if (n > 1 && f * n > maxW) {
          t.setAttribute("textLength", maxW);
          t.setAttribute("lengthAdjust", "spacingAndGlyphs");
        }
        t.textContent = txt;
        svg.appendChild(t);
        return Math.min(f * n, maxW) * 0.92;   // 잉크 폭 어림
      };
      // 글자 오른쪽에 붙는 기호 — 여럿이면 세로로 쌓는다
      const drawAtt = function (syms, f, leftX, cy) {
        if (!syms.length) return;
        const sizes = syms.map(function (nm) {
          const sc = (nm in LYRIC_SYM_SCALE) ? LYRIC_SYM_SCALE[nm] : LYRIC_SYM_SCALE_DEFAULT;
          return Math.min(f, f * 0.8 * sc / 0.4);
        });
        const total = sizes.reduce(function (a, b) { return a + b; }, 0);
        let yCur = cy - total / 2;
        syms.forEach(function (nm, k) {
          const b = sizes[k];
          drawSymImageRect(svg, lyricSymStem(nm), leftX, yCur, b, b);
          yCur += b;
        });
      };

      if (melCols > 1) {
        // ② 옆 율명이 좌우로 나뉜 분박 — 글자를 가로로 따라간다(예전 방식)
        const txt = units.map(function (u) { return u.text; }).join("");
        const len = Array.from(txt).length;
        const rowFs = len > 1 ? Math.min(fs, (width * 1.3) / len) : fs;
        const inkW = drawText(txt, rowFs, x + width / 2, centers[i], width * 0.94);
        const syms = [].concat.apply([], units.map(function (u) { return u.syms; }));
        drawAtt(syms, rowFs, x + width / 2 + inkW / 2 + width * 0.04, centers[i]);
        return;
      }
      // ① 아래로 쌓기 — 이 분박이 쓸 수 있는 세로 자리를 넘칠 때만 글자를 줄인다
      const slotH = melRow ? cellH / melRows.length : rowH;
      const n = units.length;
      const f = n > 1 ? Math.min(fs, (slotH * 0.98) / n) : fs;
      units.forEach(function (u, k) {
        const cy = centers[i] + (k - (n - 1) / 2) * f;
        const inkW = drawText(u.text, f, x + width / 2, cy, width * 0.94);
        drawAtt(u.syms, f, x + width / 2 + inkW / 2 + width * 0.04, cy);
      });
    });
  }

  // 한 칸(정간) 그리기: 공백=줄바꿈(행, 위→아래 / 2분박·3분박…), 붙임=가로 배치(왼→오른쪽)
  function drawCell(svg, x, yTop, cell, content, gakIdx, cellIdx, pageIdx, bellPart = false) {
    // 정악보 33쪽에서 늘임표는 왼쪽, 점과 획이 붙은 길이표는 오른쪽에 놓인다.
    const onLeftOfNote = t => t.leading || t.sym === "len-double" || t.sym === "fermata-long" ||
      (bellPart && t.sym === "fermata");
    const rows = content.split(/\s+/).filter(Boolean);
    if (!rows.length) return;
    // 입력 카드에서 '중 '처럼 띄어쓰기로 끝나면 **치는 동안만** 빈 아래 분박을 하나 더 잡아,
    // 윗글자가 위 분박 자리로 올라가 '아래 칸에 이어 쓰면 된다'가 보이게 한다.
    // 저장되는 글자는 setCellText가 끝 공백을 걷으므로 그대로이고, 카드를 닫거나
    // 다른 칸으로 가면 다시 그려지며 가운데로 돌아온다. 활성 파트 열(ornCollect)에만.
    if (ornCollect && cellEditInput && cellEditDomain === "mel" &&
        cellEditGi === gakIdx && cellEditCi === cellIdx && /\S\s+$/.test(cellEditInput.value)) {
      rows.push("");
    }
    const nRows = rows.length;
    // 기호 순번(k)은 **원문 등장 순서**로 미리 매긴다 — getOrnToken이 원문의 괄호 토큰을
    // 앞에서부터 세어 k번째를 고르므로, 그리는 차례(좌/우 배치, 행 순서)로 매기면 어긋난다.
    // 예전엔 그리는 루프에서 세었는데, 배치에서 빠지는 빠르기 기호가 번호를 안 먹어
    // 그 뒤 기호들이 한 칸씩 밀렸다(빠르기와 시김새가 한 정간에 같이 있을 때).
    let symSeq = -1;
    const rawRowToks = rows.map(function (row) {
      return tokenizeNotes(row).map(function (tk) {
        // 괄호 없는 ‘쉼’ 약어에는 편집할 기호 번호가 없다. 쉼{반복표}의 반복표는 0번.
        if (tk.sym != null && "adj" in tk) tk.k = ++symSeq;
        return tk;
      });
    });
    // 숨표는 분박을 늘리지 않는다. 임 중< - 처럼 중간에 쓴 숨표는 그 행에 남긴다.
    const breathRow = rawRowToks.findIndex(function (toks) { return toks.some(function (tk) { return tk.breath; }); });
    let breathY = yTop + cell;
    // 빠르기(tempo) 시김새도 칸 안 자리를 차지하지 않고 정간 오른쪽(가사 바깥)에 세로로 표시된다.
    // 숨표와 같은 방식으로 감지만 하고 배치 계산(분박·칸 수)에서는 제외한다.
    // 토큰을 통째로 담는다 — 개별 조정값(tk.adj)과 순번(tk.k)이 있어야 끌어서 옮길 수 있다.
    const tempoToks = [], edges = [];
    rawRowToks.forEach(function (toks) {
      toks.forEach(function (tk) {
        if (ORN_CAT[tk.sym] === "tempo") tempoToks.push(tk);
        if (ORN_CAT[tk.sym] === "edge") edges.push(tk);
      });
    });
    // 낙양춘의 반복표는 앞 정간의 끝에 쓴다. 경계선 바로 위에 두어 선이 기호를 가르지 않는다.
    edges.forEach(function (tk, i) {
      // 세로로 나뉜 정간은 마지막 율명과 겹치지 않게 경계 왼쪽에 둔다.
      const split = nRows > 1;
      drawAdjSym(svg, tk, x + cell * (split ? 0.18 : 0.5), yTop + cell * (0.87 - i * 0.22),
        cell * (split ? 0.28 : 0.35), cell, gakIdx, cellIdx, pageIdx, tk.k);
    });
    const rowToks = rawRowToks.map(function (toks) {
      return toks.filter(occupiesBeat);
    });
    // 붙임 시김새(음표 오른쪽에 작게 붙는 것)는 별도 칸을 차지하지 않으므로
    // 그룹핑(groupRowTokens) 후의 칸 수로 넓힘 여부를 판단한다 — 그래야 시김새가
    // 붙어도 음표 글자 자체 크기가 줄어들지 않는다.
    const maxCols = Math.max.apply(null, rowToks.map(function (t) { return groupRowTokens(t).length; }));

    // 글자 크기는 행 수와 무관하게 곡 전체가 하나의 기준(3행 기준)을 쓴다 —
    // 한 글자 정간이라고 따로 커지지 않고, '율명 크기' 슬라이더 하나로만 조절된다.
    // 한 정간에 가로로 여러 '주 글자'(붙임 시김새 제외)가 있으면 넘침 방지로만 추가 축소.
    const ROWS_REF = 3;
    let gs = (cell * 0.90) / ROWS_REF;
    if (maxCols > 1) gs = Math.min(gs, (cell * 0.86) / maxCols);
    const gsBase = gs;    // 시김새 기준 크기 — 율명 크기 배율(noteScaleCur)을 타지 않도록 배율 적용 전 값을 남겨둠
    // 율명 앞뒤의 떠이어표가 같은 붙임표 배율과 두 음 사이의 폭 한도를 쓴다.
    const attBase = gsBase * 0.55, insideLimit = cell * 0.18;
    function attachmentBox(sym, base) {
      const scale = ORN_CAT[sym] === "wo" && !ATT_SCALE_KEEP.has(sym) ? ATT_EXTRA_SCALE : 1;
      return base * scale * (ATT_SYM_SCALE[sym] || 1);
    }
    gs *= noteScaleCur;   // 율명 크기 배율 — 이제 음표 글자(drawGlyph)에만 적용됨
    // 넘침 방지 캡은 배율 적용 뒤에도 다시 건다 — 안 걸면 배율을 키웠을 때
    // 가로 두 글자(하하배임 둘 등)가 정간 좌우 선을 침범한다(이 경우에만 글자가 줄어듦)
    if (maxCols > 1) gs = Math.min(gs, (cell * 0.86) / maxCols);

    const rowH = cell / nRows;
    // 이음(-)만 홀로 있는 분박 행은 세로 비중을 줄여(전통 정간보 관행) 낮게 눌러 그린다.
    // 그 행이 좁아진 만큼 남는 세로 공간을 음표 행들이 나눠 가져 가운데로 모인다.
    // (분박이 한 줄뿐이면 비교 대상이 없어 적용하지 않음)
    const isTieOnlyRow = function (t) { return nRows > 1 && t.length === 1 && t[0].literal === "-"; };
    const rowWeights = rowToks.map(function (t) { return isTieOnlyRow(t) ? TIE_ROW_WEIGHT : 1; });
    const hasTieRow = rowWeights.some(function (w) { return w !== 1; });
    const totalWeight = rowWeights.reduce(function (a, b) { return a + b; }, 0);
    // 가중치 기반 행 상단 위치(누적) — 이음 행이 있을 때만 이 배치를 쓴다
    const rowTops = [];
    { let acc = 0; for (let r = 0; r < nRows; r++) { rowTops.push(acc); acc += cell * rowWeights[r] / totalWeight; } }
    for (let ri = 0; ri < nRows; ri++) {
      let cyc;
      if (hasTieRow) {
        cyc = yTop + rowTops[ri] + (cell * rowWeights[ri] / totalWeight) / 2;
      } else if (nRows === 2) {
        const halfGap = (rowH / 2) * PAIR_GAP_SCALE;
        cyc = (ri === 0) ? (yTop + cell / 2 - halfGap) : (yTop + cell / 2 + halfGap);
      } else {
        cyc = yTop + rowH * (ri + 0.5);        // 행 세로 중심 (ri=0 위)
      }
      if (ri === breathRow && ri < nRows - 1) breathY = cyc;
      const toks = rowToks[ri];
      const tieOnly = rowWeights[ri] !== 1;   // 이 행이 이음(-) 단독 행인지

      // 토큰을 [주 글자(음표/독립기호) + 붙임 시김새] 그룹으로 묶는다
      const groups = groupRowTokens(toks);
      // 단독 흘림표·미는표만 옮긴다. 사용자가 직접 조절한 원본은 그대로 그린다.
      if (nRows === 1 && toks.length === 1 && ATT_CORNER.has(toks[0].sym) && !toks[0].adj) {
        groups[0].main = Object.assign({}, toks[0], { adj: SOLO_CORNER });
      }

      const n = groups.length || 1;
      const colW = cell / n;
      // 가로로 정확히 두 글자가 나란히 올 때도(분박 세로 두 줄과 같은 이유로) 간격을
      // 20% 좁힌다 — 정간 가로 중심을 기준으로 두 중심을 그만큼만 벌린다.
      // 두 글자 사이에 시김새가 있으면 가운데 여백을 확보한다. 좌우가 모두
      // 차 있거나 사용자가 직접 조정한 행은 정해 둔 기준점을 유지한다.
      const leftRoll = groups[0]?.att[0]?.leading;
      const insideRight = n === 2 && groups[0].att.some(t => !onLeftOfNote(t));
      const insideLeft = n === 2 && groups[1].att.some(onLeftOfNote);
      // 앞붙임을 끌어 옮겨도 두 율명의 기준점은 움직이지 않게 한다.
      const automatic = !toks.some(t => t.adj && !t.leading);
      const spread = automatic && insideRight !== insideLeft;
      // 둘째 율명의 오른쪽도 차면 끝에 기호 한 칸을 남긴다. 첫 율명의 왼쪽에
      // 덧길이표까지 있는 행은 양끝에 똑같이 자리를 둔다.
      const outerRight = automatic && n === 2 && groups[1].att.some(t => !onLeftOfNote(t));
      const bothEnds = outerRight && groups[0].att.some(onLeftOfNote);
      const shiftLeft = outerRight && !bothEnds ? (spread ? 0.06 : 0.04) : 0;
      // 두 율명의 간격은 유지하면서 첫 율명 왼쪽에 작은 떠이어표 한 자리만 남긴다.
      const pairCenter = x + cell * (0.5 - shiftLeft + (leftRoll && !bothEnds ? 0.05 : 0));
      const pairScale = spread ? (bothEnds || leftRoll ? 0.88 : 1) : PAIR_GAP_SCALE;
      const twoColHalfGap = (colW / 2) * pairScale;
      const maxGlyph = bothEnds || (leftRoll && spread) ? 0.25 : outerRight && spread ? 0.275 : 0.30;
      for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        // 세 칸을 나눈 행은 기호가 붙은 쪽에 여백을 둔다.
        const tightLeft = n === 3 && gi === 0 && leftRoll;
        const tight = tightLeft || (n === 3 && !g.main.sym && g.att.length === 1 &&
          !g.att[0].adj && !onLeftOfNote(g.att[0]));
        const glyphSize = g.main.grace ? Math.min(gs, colW * 0.31)
          : tight ? Math.min(gs, colW * 0.62)
          : spread || outerRight || (leftRoll && n === 2) ? Math.min(gs, cell * maxGlyph) : gs;
        const cx = n === 2
          ? pairCenter + (gi === 0 ? -twoColHalfGap : twoColHalfGap)
          : x + colW * (gi + (tightLeft ? 0.67 : tight ? 0.33 : 0.5));
        // 본음은 중앙에 남기고 작은 율명은 같은 행의 왼쪽 위에 둔다.
        if (g.main.grace) drawGlyph(svg, g.main.grace, cx - glyphSize * 1.03,
          cyc - glyphSize * 0.29, glyphSize * 0.62);
        if (g.main.sym != null) {
          // 음길이가 있는(독립 칸을 차지하는) 시김새는 조금 작게 그림 — 시김새(ORN_CAT에 있는 것)는
          // 율명 크기 배율을 안 타도록 gsBase(배율 적용 전) 기준으로 그린다. ORN_CAT에 없는 기호
          // (쉼 등)는 음표와 같은 취급이라 여전히 gs(배율 적용) 기준.
          const symBase = ORN_CAT[g.main.sym] ? gsBase : gs;
          const mainBox = symBase * 1.06 * (ORN_CAT[g.main.sym] === "with" ? 0.8 : 1) * (SYM_EXTRA_SCALE[g.main.sym] || 1);
          drawAdjSym(svg, g.main, cx, cyc, mainBox, cell, gakIdx, cellIdx, pageIdx, g.main.k);
        }
        else drawGlyph(svg, g.main, cx, cyc, tieOnly ? gs * TIE_ROW_GLYPH : glyphSize);
        // 붙임 시김새: 주 글자 오른쪽에 작게 (여러 개면 세로로 쌓음) —
        // 순번(tk.k)은 화면에 그리는 자리(좌/우)와
        // 무관하게 원문(글자) 등장 순서라 시김새 미세조정(클릭 선택)이 안 어긋난다.
        // 붙임표는 전부 시김새라 크기는 항상 gsBase 기준(율명 크기 배율 미적용).
        if (g.att.length) {
          const loneNote = nRows === 1 && groups.length === 1 && g.main.sym == null;
          const groupRight = x + colW * (gi + 1);
          const groupLeft = x + colW * gi;
          const saBase = Math.min(attBase, colW * (tight ? 0.25 : 0.34));
          const items = g.att.map(function (tk) {
            const baseBox = attachmentBox(tk.sym, saBase);
            const left = onLeftOfNote(tk);
            const inside = spread && (left ? gi === 1 : gi === 0);
            const outer = outerRight && gi === 1 && !left;
            const box = (inside || (tk.leading && n > 1)) ? Math.min(baseBox, bothEnds ? cell * 0.15 : insideLimit)
              : outer && baseBox < cell * 0.3 ? Math.min(baseBox, cell * 0.14) : baseBox;
            return { tk: tk, box: box, k: tk.k, left: left, inside: inside,
              corner: loneNote && ATT_CORNER.has(tk.sym) };
          });
          // 정간에 음이 하나뿐이면 미는표·흘림표는 음 옆이 아니라 정간 오른쪽 아래 모서리로 간다
          // (정간보 관행 — 음 하나가 칸을 다 쓰므로 표는 그 끝에 단다). 여럿이면 모서리에서 위로 쌓는다.
          // 개별 조정값(@크기,좌우,상하)은 drawAdjSym이 이 자리를 기준으로 그대로 얹는다.
          const corner = items.filter(function (it) { return it.corner; });
          if (corner.length) {
            const sa = Math.max.apply(null, corner.map(function (it) { return it.box; }));
            const ax = groupRight - sa * 0.7;
            const ays = fitAttStack(corner, corner.map(function (it, ai) {
              return yTop + cell - sa * 0.7 - (corner.length - 1 - ai) * sa * 1.08;
            }), yTop, cell);
            corner.forEach(function (it, ai) {
              drawAdjSym(svg, it.tk, ax, ays[ai], it.box, cell, gakIdx, cellIdx, pageIdx, it.k);
            });
          }
          [false, true].forEach(function (onLeft) {
            const list = items.filter(function (it) { return !it.corner && it.left === onLeft; });
            if (!list.length) return;
            const sa = Math.max.apply(null, list.map(function (it) { return it.box; }));
            // 커진 크기만큼 글자 쪽 여백을 살짝 더 줌(글자와의 간격 조정)
            // 왼쪽 덧길이표는 세로획 하나라 빈 여백을 제외하고 선에서 띄운다.
            const leftInset = spread && gi === 0 ? 0.30 : 0.55;
            // 林처럼 오른쪽 획이 긴 율명도 붙임표와 맞닿지 않도록 띄운다.
            const gap = automatic && n === 1 ? gs * 0.60 : gs * 0.47;
            const ax = list[0].inside ? pairCenter : list[0].tk.leading
              ? Math.max(cx - glyphSize * 0.51 - sa * 0.5, groupLeft + sa * 0.55) : onLeft
              ? Math.max(cx - gs * 0.47 - sa * 0.5, groupLeft + sa * leftInset)
              : outerRight && gi === 1 ? groupRight - sa * 0.60
              : Math.min(cx + gap + sa * 0.5, groupRight - sa * 0.55);
            const total = list.length;
            const ays = fitAttStack(list, list.map(function (it, ai) {
              return cyc + (ai - (total - 1) / 2) * sa * 1.08;
            }), yTop, cell);
            list.forEach(function (it, ai) {
              drawAdjSym(svg, it.tk, ax, ays[ai], it.box, cell, gakIdx, cellIdx, pageIdx, it.k);
            });
          });
        }
      }
    }

    // 마지막 행의 숨표는 기존처럼 모서리에, 중간 숨표는 해당 행 오른쪽에 그린다.
    if (breathRow >= 0) {
      const atEnd = breathRow === nRows - 1;
      const bs = cell * (atEnd ? 0.32 : 0.24);
      const bx = atEnd ? x + cell + bs * 0.15 : x + cell * 0.92;
      const bt = el("text", { x: bx, y: breathY + bs * 0.32, "text-anchor": "middle",
        "font-size": bs, "font-family": NOTE_FONT, "font-weight": 700, fill: "#111" });
      bt.textContent = "<";
      svg.appendChild(bt);
    }

    // 빠르기(tempo) — 정간 오른쪽(가사가 켜져 있으면 가사 줄 바깥)에 세로로 꽉 차게.
    // 세로 긴 이미지라 정사각 drawSymImage 대신 세로 박스(drawSymImageRect)로 그린다.
    if (tempoToks.length) {
      const tmH = cell * 0.92;               // 정간 높이 대비 세로 크기
      const tmW = cell * 0.4;                // 세로 이미지라 가로는 좁게(meet로 원본 비율 유지)
      // 정간 **바로 옆**에 붙인다. 예전엔 곁줄 폭만큼 더 바깥에 놓았는데, 그러면
      // 곁줄을 켰을 때 각 사이 간격을 넘어 옆 각에 닿았다(간격은 각 폭의 2/3뿐이라 곁줄 폭을
      // 더하면 남는 자리가 없다). 곁줄과 겹칠 수 있지만 그건 시김새 편집 모드에서 끌어 옮겨 푼다 —
      // 자리를 벌리려고 옆 각을 침범하는 것보다 낫다.
      const tmLeft = x + cell + cell * 0.08;
      // 여러 개면 세로로 나눠 배치(보통 1개)
      tempoToks.forEach(function (tk, ti) {
        const h = tmH / tempoToks.length;
        const yT = yTop + cell / 2 - tmH / 2 + h * ti;
        // 개별 조정값(@크기,좌우,상하)을 다른 시김새와 **같은 규칙**으로 적용한다:
        // 크기는 박스 가운데를 잡고 늘이거나 줄이고, 좌우·상하는 정간 크기(cell) 대비 %.
        // drawAdjSym과 단위가 같아야 끌어 옮길 때(setOrnPositionAbsolute) 손끝과 그림이 붙어 간다.
        const adj = tk.adj || { sz: 100, dx: 0, dy: 0 };
        const w = tmW * (adj.sz / 100), hh = h * (adj.sz / 100);
        const bx = tmLeft + (tmW - w) / 2 + (adj.dx / 100) * cell;
        const by = yT + (h - hh) / 2 + (adj.dy / 100) * cell;
        drawSymImageRect(svg, tk.sym, bx, by, w, hh);
        // 시김새 수정 모드의 하이라이트·클릭·드래그는 ornInstances 하나만 본다 —
        // 여기 담기면 점선 상자와 끌기가 다른 시김새와 똑같이 따라온다(따로 배선하지 말 것).
        if (ornCollect) ornInstances.push({ gak: gakIdx, cell: cellIdx, k: tk.k, page: pageIdx,
          x: bx, y: by, w: w, h: hh });
      });
    }
  }

  // 주 글자 하나(음표 / 독립 기호 / 글자)를 (cx,cyc) 중심, size 크기로 그림
  // 악보에 그려지는 율명(음이름) 글자만 표기 기본 크기보다 1.1배 키움(기호·한자 통과 문자는 그대로)
  const YUL_SCORE_SCALE = 1.15;
  // 이음(-) 표시를 가로로만 늘려서(세로는 그대로) 정간 안에서 너무 짧아 보이지 않게 함
  const TIE_STRETCH = 1.95;
  // 전통 정간보 관행: 한 분박 행에 이음(-)만 홀로 있을 때, 그 행을 한자(음표) 행보다
  // 낮게 눌러 그린다 — 세로 높이 비중(TIE_ROW_WEIGHT, 한자 행=1)을 줄이면 남는 공간을
  // 음표 행들이 나눠 가져 가운데로 모이고, 글자 자체(TIE_ROW_GLYPH)도 살짝 작게 그려
  // '-' 가 음표보다 튀지 않아 가시성이 좋아진다. (분박이 여러 줄일 때만 적용)
  const TIE_ROW_WEIGHT = 0.68;
  const TIE_ROW_GLYPH = 0.85;
  // 정간 안에 음이 정확히 둘일 때는(세로 두 줄=분박이든, 가로 두 글자든) 간격(자간)이
  // 다른 경우보다 헐렁해 보여서 정간 중심을 기준으로 살짝 좁혀 그린다(셋 이상은 균등 분할).
  // drawCell(율명)과 melodyRowCenters(가사 정렬)가 같은 값을 써야 나란히 앉는다.
  const PAIR_GAP_SCALE = 0.8;

  // 특수 율명 이미지 보정 — 글자와 이미지는 '크기'의 기준이 달라서 같은 값을 줘도 이미지가 더
  // 크게 보인다. 한자는 잉크가 글자 크기의 0.86배만 채우는데(측정: 林 0.857·黃 0.872),
  // 특수 율명 PNG는 잉크 경계로 잘려 있어 상자를 0.96배까지 꽉 채운다. 그 차이를 걷어내는 값.
  // 새 특수 율명을 넣을 때도 같은 방식(잉크 크롭)이면 이 값이 그대로 맞는다.
  const SPECIAL_NOTE_SCALE = 0.9;

  function drawGlyph(svg, tk, cx, cyc, size) {
    // 특수 율명(유니코드 없음, SPECIAL_NOTES) — 전용 이미지를 한자 글자와 같은 크기로.
    // 한글 표기 모드에도 이미지 그대로(하배/중청 같은 접두어 체계 밖의 음이라 글자가 없다).
    if (tk.file) {
      drawSymImage(svg, tk.file, cx, cyc, size * YUL_SCORE_SCALE * SPECIAL_NOTE_SCALE);
      return;
    }
    let file = null;
    if (tk.sym) file = symURL(tk.sym) ? tk.sym : null;

    if (file) {
      drawSymImage(svg, file, cx, cyc, size * 1.06);
      return;
    }
    if (noteMode === "hangul" && tk.literal == null && tk.sym == null && tk.base != null) {
      const txt = octPrefix(tk.oct) + tk.base;
      // 하배/중청 등 접두어가 붙어 여러 글자면 정간 폭에 맞춰 글자 크기를 줄인다
      const fs = (txt.length >= 3 ? size * 0.5 : txt.length === 2 ? size * 0.68 : size) * YUL_SCORE_SCALE;
      const t = el("text", { x: cx, y: cyc + size * 0.34, "text-anchor": "middle",
        "font-size": fs, "font-family": yulFam, fill: "#111" });
      t.textContent = txt; svg.appendChild(t);
      return;
    }
    // 폰트 폴백: ① 옥타브 변형 한자(폰트 지원 시) ② 기본자 + 옥타브 점(변형자 없는 조합은 옅은 회색으로)
    const variant = (tk.base != null && tk.oct) ? octHanja(tk.base, tk.oct) : null;
    const noVariant = tk.oct && !variant && tk.base != null;
    const ch = tk.literal != null ? tk.literal
             : (tk.sym != null ? tk.sym : (variant || YUL[tk.base] || tk.base));
    const isNote = tk.base != null && tk.literal == null && tk.sym == null;
    const fs = isNote ? size * YUL_SCORE_SCALE * yulAdj.scale : size;
    // 이음(-)은 글리프가 베이스라인 쪽에 낮게 찍혀 분박 행 안에서 살짝 아래로 보이므로
    // 기준 오프셋(0.34)보다 약간 위(0.28)에 놓아 세로 중심을 맞춘다
    const yOff = ch === "-" ? 0.28 : 0.34;
    const t = el("text", { x: cx, y: cyc + size * yOff + (isNote ? fs * yulAdj.dy : 0), "text-anchor": "middle",
      "font-size": fs, "font-family": yulFam, fill: noVariant ? "#aaa" : "#111" });
    t.textContent = ch; svg.appendChild(t);
    if (ch === "-") {   // 이음(-) 표시가 짧아 보이지 않도록 가로로만 늘림(세로 굵기는 그대로)
      t.setAttribute("transform", "translate(" + cx + " 0) scale(" + TIE_STRETCH + " 1) translate(" + (-cx) + " 0)");
    }
    if (noVariant) {
      const dots = Math.abs(tk.oct), up = tk.oct > 0, r = Math.max(0.26, size * 0.07);
      for (let d = 0; d < dots; d++) {
        const dy = up ? (cyc - size * 0.52 - d * r * 3) : (cyc + size * 0.52 + d * r * 3);
        svg.appendChild(el("circle", { cx: cx, cy: dy, r: r, fill: "#aaa" }));
      }
    }
  }

  // 이미지(음표/기호) 한 개를 (cx,cyc) 중심, box 크기로 그림
  // 잉크가 viewBox 안에서 한쪽으로 치우친 기호의 가로 보정(그리는 폭 대비 비율).
  // 퇴성(bend-down)은 단독으로 쓰든 음에 붙든 살짝 왼쪽으로 보여 오른쪽으로 민다.
  const SYM_X_NUDGE = { "bend-down": 0.15 };
  function drawSymImage(svg, key, cx, cyc, box) {
    const href = symURL(key) || (NOTE_DIR + key + ".png");
    const im = el("image", {
      x: cx - box / 2 + box * (SYM_X_NUDGE[key] || 0), y: cyc - box / 2, width: box, height: box,
      preserveAspectRatio: "xMidYMid meet"
    });
    im.setAttribute("href", href);
    im.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);
    svg.appendChild(im);
  }

  // 이미지 한 개를 (x,y) 좌상단 · w×h 박스 안에 원본 비율 유지(meet)로 그림.
  // 세로로 긴 빠르기·가사 기호처럼 정사각이 아닌 이미지를 위한 헬퍼.
  function drawSymImageRect(svg, key, x, y, w, h) {
    const href = symURL(key) || (NOTE_DIR + key + ".png");
    const im = el("image", { x: x + w * (SYM_X_NUDGE[key] || 0), y: y, width: w, height: h,
      preserveAspectRatio: "xMidYMid meet" });
    im.setAttribute("href", href);
    im.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);
    svg.appendChild(im);
  }

  // 붙임 시김새 묶음(세로로 쌓인 것)이 정간 위아래 테두리를 넘지 않게 자리를 당긴다.
  // 농음표처럼 키 큰 기호를 여러 행 정간의 첫 행 글자 가운데에 맞추면 윗부분이 정간 위 가로줄
  // 밖으로 나갔다(마지막 행이면 아래로). **넘칠 때만** 움직인다 — 이미 정간 안에 든 기호는
  // 받은 자리를 그대로 돌려주므로 기존 그림이 한 획도 안 바뀐다.
  // · 잉크 높이는 정사각 상자(meet) 안에서 그림 비율로 잰다(box × min(1, 세로/가로)).
  // · 그래도 정간보다 키가 크면 그 기호의 상자를 정간 높이에 맞게 줄인다(it.box를 고친다).
  // · 사용자가 끌어 옮긴 기호(@크기,좌우,상하)는 손대지 않는다 — 그 값이 기준 삼는 자리가
  //   바뀌면 옮겨 둔 자리가 엉뚱해진다. 묶음의 넘침 셈에서도 뺀다.
  const ATT_FIT_INSET = 0.03;   // 테두리에서 띄울 몫(정간 높이 대비) — 선 굵기를 피하려는 것
  function fitAttStack(items, ays, yTop, cell) {
    const lo = yTop + cell * ATT_FIT_INSET, hi = yTop + cell * (1 - ATT_FIT_INSET);
    let top = Infinity, bot = -Infinity;
    items.forEach(function (it, i) {
      if (it.tk.adj || !symURL(it.tk.sym)) return;
      let h = it.box * Math.min(1, symAspect(it.tk.sym));
      if (h > hi - lo) { it.box *= (hi - lo) / h; h = hi - lo; }
      top = Math.min(top, ays[i] - h / 2); bot = Math.max(bot, ays[i] + h / 2);
    });
    if (top === Infinity) return ays;
    let shift = 0;
    if (top < lo) shift = lo - top;
    else if (bot > hi) shift = hi - bot;
    if (!shift) return ays;
    return ays.map(function (y, i) { return items[i].tk.adj ? y : y + shift; });
  }

  // 기호(시김새) 하나를 개별 조정값(adj) 적용해 그리고, 위치를 기록(수정 모드 히트용)
  function drawAdjSym(svg, tk, cx, cyc, baseBox, unit, gakIdx, cellIdx, pageIdx, k) {
    const adj = tk.adj || { sz: 100, dx: 0, dy: 0 };
    const box = baseBox * (adj.sz / 100);
    const px = cx + (adj.dx / 100) * unit;
    const py = cyc + (adj.dy / 100) * unit;
    if (symURL(tk.sym)) drawSymImage(svg, tk.sym, px, py, box);
    else {
      const t = el("text", { x: px, y: py + box * 0.34, "text-anchor": "middle",
        "font-size": box, "font-family": NOTE_FONT, fill: "#111" });
      t.textContent = tk.sym; svg.appendChild(t);
    }
    if (ornCollect && k != null) ornInstances.push({ gak: gakIdx, cell: cellIdx, k: k, page: pageIdx,
      x: px - box / 2, y: py - box / 2, w: box, h: box });
  }

  // ---------- 시김새 수정 모드 ----------
  // 선택된 시김새의 원본 토큰 {stem@sz,dx,dy}·[stem@sz,dx,dy]·(stem@sz,dx,dy) 정보를 찾는다
  function getOrnToken(sel) {
    if (!sel) return null;
    const parsed = parseMelodyOffsets(melodyFull);
    const c = parsed[sel.gak] && parsed[sel.gak][sel.cell];
    if (!c) return null;
    const raw = melodyFull.slice(c.start, c.end);
    const re = /\{[^}]*\}|\[[^\]]*\]|\([^)]*\)/g; let m, cnt = 0;
    while ((m = re.exec(raw))) {
      if (cnt === sel.k) {
        let inner = m[0].slice(1, -1), stem = inner, sz = 100, dx = 0, dy = 0;
        const at = inner.indexOf("@");
        if (at >= 0) {
          stem = inner.slice(0, at);
          const p = inner.slice(at + 1).split(",");
          sz = parseFloat(p[0]) || 100; dx = parseFloat(p[1]) || 0; dy = parseFloat(p[2]) || 0;
        }
        const solo = ATT_CORNER.has(ORN_KO[stem] || stem) &&
          !/\s/.test(raw.trim()) && tokenizeNotes(raw.trim()).filter(occupiesBeat).length === 1;
        if (at < 0 && solo) ({ sz, dx, dy } = SOLO_CORNER);
        return { stem, sz, dx, dy, solo, abs: c.start + m.index, len: m[0].length };
      }
      cnt++;
    }
    return null;
  }

  function hideOrnPanel() {
    const p = $("ornPanel");
    p.classList.remove("on");
    p.style.left = ""; p.style.top = ""; p.style.right = "";   // CSS 기본 자리로 되돌림
  }

  function showOrnPanel() {
    const t = getOrnToken(ornSel);
    if (!t) { hideOrnPanel(); return; }
    const o = ORN_LIST.find(function (x) { return x.s === t.stem || x.k === t.stem; });
    $("ornName").textContent = (o ? o.k : t.stem) + " · " + Math.round(t.sz) + "%";
    $("ornPanel").classList.add("on");
  }

  // 패널을 **고른 기호 옆**에 띄운다. 예전엔 늘 악보 오른쪽 위 구석이라, 눈은 기호를 보고
  // 손은 화면 끝으로 가야 했다(고른 게 뭔지도 그 먼 상자에서 확인해야 했다).
  // 자리는 고를 때 한 번만 잡는다 — 크기 조절이나 끌기마다 다시 잡으면 손 밑에서 상자가
  // 달아나서, 한 기호를 만지는 동안엔 가만히 있는 편이 낫다.
  const ORN_PANEL_GAP = 14;
  function placeOrnPanelNearSel() {
    const p = $("ornPanel"), area = $("sheetArea");
    const o = ornSel && ornInstances.find(function (v) {
      return v.gak === ornSel.gak && v.cell === ornSel.cell && v.k === ornSel.k;
    });
    const svg = o && pageSvgs[o.page];
    const ctm = svg && svg.getScreenCTM();
    if (!ctm) return;                       // 자리를 못 잡으면 CSS 기본 자리(오른쪽 위)에 그대로 둔다
    // 기호 상자(SVG 좌표) → 화면 좌표 → #sheetArea 안 좌표(패널의 기준점이 #sheetArea라
    // 스크롤량을 더해야 종이에 붙어 함께 스크롤된다)
    const pt = svg.createSVGPoint();
    pt.x = o.x; pt.y = o.y; const a1 = pt.matrixTransform(ctm);
    pt.x = o.x + o.w; pt.y = o.y + o.h; const a2 = pt.matrixTransform(ctm);
    const ar = area.getBoundingClientRect();
    const toLeft = function (clientX) { return clientX - ar.left + area.scrollLeft; };
    const toTop = function (clientY) { return clientY - ar.top + area.scrollTop; };
    const pw = p.offsetWidth, ph = p.offsetHeight;
    // 보이는 범위(스크롤 창) — 여기를 벗어나면 패널이 화면 밖에 떠서 못 쓴다
    const visL = area.scrollLeft + 8, visT = area.scrollTop + 8;
    const visR = area.scrollLeft + area.clientWidth - 8;
    const visB = area.scrollTop + area.clientHeight - 8;
    // 정간보는 오른쪽→왼쪽으로 읽으니 기호 **왼쪽**이 아직 안 읽은 쪽이라 덜 가린다.
    // 왼쪽이 좁으면 오른쪽으로 넘긴다.
    let left = toLeft(a1.x) - ORN_PANEL_GAP - pw;
    if (left < visL) left = toLeft(a2.x) + ORN_PANEL_GAP;
    let top = toTop((a1.y + a2.y) / 2) - ph / 2;
    p.style.right = "auto";
    p.style.left = Math.max(visL, Math.min(left, visR - pw)) + "px";
    p.style.top = Math.max(visT, Math.min(top, visB - ph)) + "px";
  }

  function selectOrn(sel) { ornSel = sel; render(); showOrnPanel(); placeOrnPanelNearSel(); }

  function updateOrnParams(dSz, dDx, dDy, reset) {
    const t = getOrnToken(ornSel);
    if (!t) return;
    const cl = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    const sz = reset ? 100 : cl(t.sz + dSz, 40, 300);
    const dx = reset ? 0 : cl(t.dx + dDx, -90, 90);
    const dy = reset ? 0 : cl(t.dy + dDy, -90, 90);
    const inner = reset || (!t.solo && sz === 100 && dx === 0 && dy === 0)
      ? t.stem : (t.stem + "@" + Math.round(sz) + "," + Math.round(dx) + "," + Math.round(dy));
    melodyFull = melodyFull.slice(0, t.abs) + "{" + inner + "}" + melodyFull.slice(t.abs + t.len);
    render();
    refreshEditorSlices();
    showOrnPanel();
  }
  // 드래그로 위치만 절대값으로 지정(크기는 그대로 유지) — 악보에서 직접 끌어서 옮길 때 씀
  function setOrnPositionAbsolute(dx, dy) {
    const t = getOrnToken(ornSel);
    if (!t) return;
    const cl = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    const sz = t.sz;
    const ndx = cl(Math.round(dx), -90, 90);
    const ndy = cl(Math.round(dy), -90, 90);
    const inner = (!t.solo && sz === 100 && ndx === 0 && ndy === 0)
      ? t.stem : (t.stem + "@" + Math.round(sz) + "," + ndx + "," + ndy);
    melodyFull = melodyFull.slice(0, t.abs) + "{" + inner + "}" + melodyFull.slice(t.abs + t.len);
    render();
    refreshEditorSlices();
    showOrnPanel();
  }

  // 선택된 시김새 토큰을 통째로 지운다(Backspace/Delete 키 또는 패널의 '삭제' 버튼)
  function deleteSelectedOrn() {
    const t = getOrnToken(ornSel);
    if (!t) return;
    melodyFull = melodyFull.slice(0, t.abs) + melodyFull.slice(t.abs + t.len);
    ornSel = null;
    hideOrnPanel();
    render();
    refreshEditorSlices();
  }

  // ---------- 자유 텍스트 주석(대여음 등) ----------
  function svgPointFromEvent(svg, evt) {
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const loc = pt.matrixTransform(ctm.inverse());
    return { x: loc.x, y: loc.y };
  }

  // 드래그: 이동 중엔 transform만 갱신(재렌더 없음, 끊김 방지) → 놓을 때 좌표를 확정하고 한 번만 render().
  // 움직이지 않고 뗀 경우(클릭)는 이동이 아니라 선택(크기·삭제 패널 토글)로 처리한다.
  function attachTextDrag(holder, t, svg) {
    let dragging = false, moved = false, startPt = null;
    holder.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      if (cellEditInput) commitCellEditor(false);
      dragging = true; moved = false;
      startPt = svgPointFromEvent(svg, e);
      try { holder.setPointerCapture(e.pointerId); } catch (_e) {}
    });
    holder.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      const p = svgPointFromEvent(svg, e);
      const dx = p.x - startPt.x, dy = p.y - startPt.y;
      if (!moved && (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6)) moved = true;
      if (moved) holder.setAttribute("transform", "translate(" + dx + " " + dy + ")");
    });
    function finish(e) {
      if (!dragging) return;
      dragging = false;
      try { holder.releasePointerCapture(e.pointerId); } catch (_e) {}
      if (moved) {
        const p = svgPointFromEvent(svg, e);
        const dx = p.x - startPt.x, dy = p.y - startPt.y;
        const vb = svg.viewBox.baseVal;
        t.xf = Math.max(0, Math.min(1, t.xf + dx / vb.width));
        t.yf = Math.max(0, Math.min(1, t.yf + dy / vb.height));
        render();
        syncTextPanel();
      } else {
        textSel = (textSel === t.id) ? null : t.id;
        render();
        syncTextPanel();
      }
    }
    holder.addEventListener("pointerup", finish);
    holder.addEventListener("pointercancel", finish);
  }

  // 제목·부제 드래그 — 자유 텍스트(attachTextDrag)와 같은 조작감으로, 끌면 상하/좌우
  // 오프셋 입력(titleOffset/X·subOffset/X — 텍스트 창에 숨겨 둔 칸)에 값을 써넣고 렌더한다.
  // 상하는 양수=위(그리기가 -값을 쓰므로 dy를 빼고), 좌우는 양수=오른쪽. scale로 나눠 mm로.
  // inner(글자 g)의 getBBox로 여유 잡힌 투명 히트 상자를 깔아 글자 사이도 잡힌다.
  function attachTitleDrag(holder, inner, padPx, svg, scale, offId, offXId, active) {
    if (!active) return;   // 텍스트 창이 닫혀 있으면 정적 표시만 — 하이라이트·드래그 없음
    const bb = inner.getBBox();   // holder가 이미 svg에 붙어 있어야 함
    // 章 이름과 같은 점선 하이라이트(no-print) — '이 창(텍스트)이 다루는 것'임을 보인다
    const hit = rect(bb.x - padPx, bb.y - padPx, bb.width + padPx * 2, bb.height + padPx * 2, 0.2,
      { fill: "rgba(138,109,59,.08)", stroke: "#8a6d3b", "stroke-dasharray": "1.4,1.1",
        "pointer-events": "all", class: "no-print" });
    hit.classList.add("hit-fit"); hit.dataset.pad = padPx;   // SVG 삽입 뒤 fitDragHits가 실제 글자에 맞춰 다시 잡음
    hit.style.cursor = "move";
    holder.appendChild(hit);
    let dragging = false, moved = false, startPt = null;
    holder.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      if (cellEditInput) commitCellEditor(false);
      dragging = true; moved = false;
      startPt = svgPointFromEvent(svg, e);
      try { holder.setPointerCapture(e.pointerId); } catch (_e) {}
    });
    holder.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      const p = svgPointFromEvent(svg, e);
      const dx = p.x - startPt.x, dy = p.y - startPt.y;
      if (!moved && (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6)) moved = true;
      if (moved) holder.setAttribute("transform", "translate(" + dx + " " + dy + ")");
    });
    function finish(e) {
      if (!dragging) return;
      dragging = false;
      try { holder.releasePointerCapture(e.pointerId); } catch (_e) {}
      if (!moved) return;
      const p = svgPointFromEvent(svg, e);
      const dx = p.x - startPt.x, dy = p.y - startPt.y;
      const o = $(offId), ox = $(offXId);
      o.value = Math.round(((parseFloat(o.value) || 0) - dy / scale) * 10) / 10;
      ox.value = Math.round(((parseFloat(ox.value) || 0) + dx / scale) * 10) / 10;
      render();
    }
    holder.addEventListener("pointerup", finish);
    holder.addEventListener("pointercancel", finish);
  }

  // 렌더 중엔 SVG가 아직 DOM에 없어 getBBox가 0을 준다(상자가 원점 근처 점이 됨) — SVG를 화면에
  // 붙인 뒤 .hit-fit 상자(제목·부제·자유텍스트의 하이라이트 겸 드래그 히트)를 실제 글자 크기에
  // 맞춰 다시 잡는다. 자기 자신(hit)을 잠깐 떼고 홀더 bbox를 재야 텍스트만 측정된다.
  function fitDragHits(container) {
    container.querySelectorAll("rect.hit-fit").forEach(function (hit) {
      const holder = hit.parentNode; if (!holder) return;
      const pad = parseFloat(hit.dataset.pad) || 0;
      holder.removeChild(hit);
      let bb; try { bb = holder.getBBox(); } catch (e) { holder.appendChild(hit); return; }
      hit.setAttribute("x", bb.x - pad); hit.setAttribute("y", bb.y - pad);
      hit.setAttribute("width", bb.width + pad * 2); hit.setAttribute("height", bb.height + pad * 2);
      holder.appendChild(hit);
    });
  }

  // 각/장 이름·빠르기 표기 드래그(공통 뼈대) — 끌면 dx·dy(뷰박스 단위)를 onDrop에 넘기고,
  // 움직임 없이 떼면 onClick(있으면)을 부른다 — 이름 카드 열기 같은 기존 클릭 동작 유지용.
  // attachTitleDrag와 달리 커밋을 콜백에 맡겨, 대상마다 다른 저장처(오프셋 맵·입력 칸)를 쓴다.
  function attachLabelDrag(holder, svg, onDrop, onClick) {
    let dragging = false, moved = false, startPt = null;
    holder.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      if (cellEditInput) commitCellEditor(false);
      dragging = true; moved = false;
      startPt = svgPointFromEvent(svg, e);
      try { holder.setPointerCapture(e.pointerId); } catch (_e) {}
    });
    holder.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      const p = svgPointFromEvent(svg, e);
      const dx = p.x - startPt.x, dy = p.y - startPt.y;
      if (!moved && (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6)) moved = true;
      if (moved) holder.setAttribute("transform", "translate(" + dx + " " + dy + ")");
    });
    function finish(e) {
      if (!dragging) return;
      dragging = false;
      try { holder.releasePointerCapture(e.pointerId); } catch (_e) {}
      const p = svgPointFromEvent(svg, e);
      if (moved) onDrop(p.x - startPt.x, p.y - startPt.y);
      else if (onClick) onClick();
    }
    holder.addEventListener("pointerup", finish);
    holder.addEventListener("pointercancel", finish);
  }

  function addCustomText(text) {
    text = text.trim();
    if (!text) return;
    const n = customTexts.length;
    const id = nextTextId++;
    // 새로 추가할 때마다 살짝 어긋난 자리에 놓아 겹치지 않게 함
    customTexts.push({ id: id, text: text, xf: Math.min(0.82, 0.1 + (n % 6) * 0.06),
      yf: Math.min(0.72, 0.1 + (n % 6) * 0.05), size: 6 });
    textSel = id;
    render();
    renderTextList();
    syncTextPanel();
  }

  function deleteCustomText(id) {
    customTexts = customTexts.filter(function (t) { return t.id !== id; });
    if (textSel === id) textSel = null;
    render();
    renderTextList();
    syncTextPanel();
  }

  function renderTextList() { renderTextItems(); }

  // 제목·부제 내용 미러(#titleMirror·#subMirror) — 정본은 설정 › 문서 탭의 #title·#subtitle이고
  // 목록 칸은 거기에 써넣기만 한다(#tempoBpmGak ↔ #tempoBpm과 같은 규칙).
  // 지금 타이핑 중인 칸은 건너뛴다 — 값을 덮으면 커서가 끝으로 튀고 조합 중인 한글이 끊긴다.
  function syncTextMirror(mirrorId, value) {
    const el = $(mirrorId);
    if (!el || el === document.activeElement) return;
    if (el.value !== value) el.value = value;
  }

  // 목록 칸 → 정본. 정본에 'input'을 되쏘아 render·자동 저장이 평소 경로를 그대로 타게 한다.
  function wireTextMirror(mirrorId, srcId) {
    const el = $(mirrorId);
    if (!el) return;
    el.addEventListener("input", function () {
      const src = $(srcId);
      src.value = el.value;
      src.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  // 아래 편집 독 '텍스트' 탭 — 텍스트별 내용·방향·크기·자간 조절 목록
  function renderTextItems() {
    const list = $("textItemList");
    if (!list) return;
    list.innerHTML = "";
    if (!customTexts.length) {
      const empty = document.createElement("div");
      empty.className = "tx-empty";
      empty.textContent = "등록된 텍스트가 없습니다. 내용을 입력한 후 ‘추가’를 선택하세요.";
      list.appendChild(empty);
      return;
    }
    customTexts.forEach(function (t) {
      const row = document.createElement("div");
      row.className = "tx-item";
      const txt = document.createElement("input");
      txt.type = "text"; txt.value = t.text; txt.title = "내용";
      txt.addEventListener("input", function () { t.text = txt.value; render(); });
      const dirLab = document.createElement("label");
      dirLab.appendChild(document.createTextNode("방향"));
      const dir = document.createElement("select");
      [["v", "세로"], ["h", "가로"]].forEach(function (o) {
        const op = document.createElement("option");
        op.value = o[0]; op.textContent = o[1]; dir.appendChild(op);
      });
      dir.value = t.orient === "h" ? "h" : "v";
      dir.addEventListener("change", function () { t.orient = dir.value; render(); });
      dirLab.appendChild(dir);
      const szLab = document.createElement("label");
      szLab.appendChild(document.createTextNode("크기(mm)"));
      const sz = document.createElement("input");
      sz.type = "number"; sz.min = "2"; sz.max = "30"; sz.step = "0.5"; sz.value = t.size;
      // 크기·자간은 눈으로 보며 맞추는 값이라 치는 대로 바로 반영(wireLive)
      wireLive(sz, function () {
        const v = parseFloat(sz.value);
        if (!isNaN(v)) { t.size = Math.max(2, Math.min(30, v)); render(); }
      });
      szLab.appendChild(sz);
      const spLab = document.createElement("label");
      spLab.appendChild(document.createTextNode("자간(mm)"));
      const sp = document.createElement("input");
      sp.type = "number"; sp.min = "-3"; sp.max = "20"; sp.step = "0.5"; sp.value = t.spacing || 0;
      wireLive(sp, function () {
        const v = parseFloat(sp.value);
        if (!isNaN(v)) { t.spacing = Math.max(-3, Math.min(20, v)); render(); }
      });
      spLab.appendChild(sp);
      const colLab = document.createElement("label");
      colLab.appendChild(document.createTextNode("색"));
      const col = document.createElement("input");
      col.type = "color"; col.value = t.color || "#111111"; col.title = "글자 색";
      col.addEventListener("input", function () { t.color = col.value; render(); });
      colLab.appendChild(col);
      const del = document.createElement("button");
      del.type = "button"; del.className = "tx-del"; del.textContent = "×"; del.title = "삭제";
      del.addEventListener("click", function () { deleteCustomText(t.id); });
      row.appendChild(txt); row.appendChild(dirLab); row.appendChild(szLab);
      row.appendChild(spLab); row.appendChild(colLab); row.appendChild(del);
      list.appendChild(row);
    });
  }

  function hideTextPanel() { $("textPanel").classList.remove("on"); }

  function showTextPanel() {
    const t = customTexts.find(function (x) { return x.id === textSel; });
    if (!t) { hideTextPanel(); return; }
    $("textPanelName").textContent = t.text;
    $("textPanel").classList.add("on");
  }

  // textSel 상태에 맞춰 패널을 열고/닫음 — render() 뒤에 짝지어 부르면 항상 최신 상태를 반영한다
  function syncTextPanel() { if (textSel != null) showTextPanel(); else hideTextPanel(); }

  function updateTextSize(delta) {
    const t = customTexts.find(function (x) { return x.id === textSel; });
    if (!t) return;
    t.size = Math.max(2, Math.min(30, t.size + delta));
    render();
    showTextPanel();
  }

  function render(options) {
    // 보기(총보/파트보)에 맞는 레이아웃 프로필을 **가장 먼저** 입힌다 — 아래의 모든 컨트롤
    // 읽기(한 줄 각 수·배율·종이…)보다 앞서야 바뀐 보기의 값으로 셈이 시작된다.
    syncViewLayout(scoreViewOn());
    const beats = Math.max(1, parseInt($("beats").value) || 1);
    const gakPerRow = Math.max(1, parseInt($("gakPerRow").value) || 1);

    const autoStack = stackFor(beats);
    const stackAuto = $("stackAuto").checked;
    $("stackCount").disabled = stackAuto;
    if (stackAuto) $("stackCount").value = autoStack;
    const stack = stackAuto ? autoStack : Math.max(1, Math.min(12, parseInt($("stackCount").value) || autoStack));

    const titleTxt = $("title").value.trim();
    const subTxt = $("subtitle").value.trim();
    // '//' = 줄바꿈 — 세로 칸 제목은 새 세로줄(오른쪽→왼쪽), 가로 제목은 아랫줄
    const titleParts = titleTxt ? titleTxt.split("//").map(function (s) { return s.trim(); }).filter(Boolean) : [];
    const subParts = subTxt ? subTxt.split("//").map(function (s) { return s.trim(); }).filter(Boolean) : [];
    const wantHeader = $("header").checked;
    const wantFrame = $("frame").checked;
    const wantJangdan = $("wantJangdan").checked;
    document.body.classList.toggle("want-jangdan", wantJangdan);
    const wantLyrics = lyricsLaneOn();
    document.body.classList.toggle("want-lyrics", wantLyrics);
    // 초록 점(레이어 사용 표시)은 '내용이 있음'만 뜻한다 — 창을 열었다고 켜지면 안 된다
    document.body.classList.toggle("has-lyrics", lyricsHasContent());
    // 곁줄 창을 열어도 줄이 안 나타나는 까닭을 그 창 안에서 알린다(.lane-off-note)
    document.body.classList.toggle("lyrics-lane-off", !lyricsLaneShown());

    // ---------- 총보 보기 ----------
    // 파트가 여럿이고 총보 보기(상단바 보기 메뉴)가 켜져 있으면 모든 파트를 한 각 안에 나란히
    // 그린다(한 각 = 파트 열 묶음, 목록 위 파트가 오른쪽 — 읽는 방향이 오른쪽→왼쪽이라).
    // 파트보(기본)는 P=1로 아래 전부가 예전과 완전히 같은 경로를 탄다.
    stashActivePart();   // 비활성 파트 내용도 그리므로 parts[]를 먼저 최신으로
    const scoreMode = scoreViewOn();
    // 파트 열 목록·파트별 곁줄은 자리 셈(titleSlotPlan)과 같은 함수에서 받는다
    const partCols = partColumns();
    const partList = partCols.list;
    const P = partList.length;
    const activeCol = partCols.activeCol;   // partList 안에서 활성 파트의 자리
    document.body.classList.toggle("score-view", scoreMode);
    const partLyOn = partCols.lyOn;
    const lyOnCount = partLyOn.filter(Boolean).length;
    // 텍스트(자유 주석)는 켜짐 스위치가 없어 '하나라도 있음'을 레이어 사용 표시(초록 점)에 쓴다
    // — 제목·부제 서식도 텍스트 창 소관(2026-07-24 분리)이라 함께 센다
    document.body.classList.toggle("has-texts",
      customTexts.length > 0 || !!titleTxt || !!subTxt);
    // 제목/부제 항목(텍스트 창 목록 맨 위) — 내용이 있을 때만 나타난다(문서 탭에 적으면 자동 등장)
    if ($("txTitleItem")) $("txTitleItem").style.display = titleTxt ? "" : "none";
    if ($("txSubItem")) $("txSubItem").style.display = subTxt ? "" : "none";
    // 내용 미러 — 정본(#title·#subtitle)이 바뀌면 목록 칸을 맞춘다. 타이핑 중인 칸은
    // 건드리지 않는다(커서가 끝으로 튀고 조합 중인 한글이 끊긴다).
    syncTextMirror("titleMirror", titleTxt);
    syncTextMirror("subMirror", subTxt);
    document.body.classList.toggle("has-gaknames", Object.keys(gakNames).length > 0);
    // 章(빠르기/각/장) 창이 열려 있으면 '이 창이 다루는 것'(각/장 이름·빠르기 표기)에
    // 하이라이트 상자를 씌운다 — 어떤 것들이 여기 소관인지 한눈에 보이게(no-print라 출력 제외)
    const gakWinOpen = !!document.querySelector("#gakNameArea.win-open");
    // 텍스트(文) 창이 열려 있을 때만 제목·부제·자유텍스트가 하이라이트되고 끌린다(章과 같은 규칙)
    const textWinOpen = !!document.querySelector("#textArea.win-open");
    const wantTempo = $("wantTempo").checked;
    const gakNumMode = $("gakNumMode").value;   // 각 번호: none | screen(화면에만) | all(출력 포함)
    document.body.classList.toggle("gaknum-screen", gakNumMode === "screen");
    const pageNumPos = $("pageNumPos").value;   // 쪽 번호 위치 — 페이지 루프 밖에서 한 번만 조회
    const tempoStr = tempoLabelText();
    // 각/장 창의 템포 항목 — 켜져 있을 때만 보이고(CSS), 미리보기는 지금 값으로 만든 실물 그대로
    document.body.classList.toggle("want-tempo", wantTempo);
    if ($("tempoPreview")) $("tempoPreview").textContent = tempoStr;
    // 템포 글자 크기 배율 — 각/장 이름(gakNameSize)과 따로 논다. 아래 높이 예약과 실제
    // 그리기가 같은 값을 써야 키운 만큼 진짜로 커진다(예약을 안 늘리면 avail에 걸려 잘린다).
    const tempoMul = Math.max(0.3, parseFloat($("tempoSize").value) || 1);
    dgPanel.refresh();
    const dg = parseDaegang(daegangTextFor(beats), beats);   // 기본 각의 대강(경고문·둘러보기용)
    noteMode = $("noteMode").value;   // "font" | "hangul"
    syncYulFont();                    // 율명 서체(drawGlyph·팔레트가 같은 값을 쓴다)

    const sizeScale = Math.max(0.3, parseFloat($("sizeScale").value) || 1);
    $("sizeScaleVal").textContent = sizeScale.toFixed(1) + "×";
    noteScaleCur = Math.max(0.5, parseFloat($("noteScale").value) || 1);
    $("noteScaleVal").textContent = noteScaleCur.toFixed(2).replace(/0$/, "") + "×";
    lyricsScaleCur = Math.max(0.5, parseFloat($("lyricsScale").value) || 1);
    $("lyricsScaleVal").textContent = lyricsScaleCur.toFixed(2).replace(/0$/, "") + "×";
    const desiredCell = Math.max(2, parseFloat($("cellSize").value) || 11) * sizeScale;
    // 각 사이 간격의 '총량' — 가사를 켜면 가사 줄이 이 간격 안에 들어가고(아래 desiredGap
    // 계산에서 가사 줄 폭만큼 상쇄), 각 기둥 사이 거리는 가사 여부와 무관하게 유지된다
    const desiredGapBase = Math.max(0, parseFloat($("gakGap").value) || 0) * sizeScale;
    const desiredBandGap = Math.max(0, parseFloat($("bandGap").value) || 0) * sizeScale;
    const desiredTitle = Math.max(1, parseFloat($("titleSize").value) || 10);
    // 상하는 직관대로 '양수 = 위로' — 렌더 좌표는 아래가 +라서 여기서 부호를 뒤집는다
    const desiredTitleOff = -(parseFloat($("titleOffset").value) || 0);
    const desiredTitleOffX = parseFloat($("titleOffsetX").value) || 0;
    const desiredTitleSpacing = parseFloat($("titleSpacing").value) || 0;
    const desiredSub = Math.max(1, parseFloat($("subSize").value) || 5);
    const desiredSubOff = -(parseFloat($("subOffset").value) || 0);
    const desiredSubOffX = parseFloat($("subOffsetX").value) || 0;
    const desiredSubSpacing = parseFloat($("subSpacing").value) || 0;
    const titleFontFam = $("titleFont").value || CJK;
    const lyricsFontFam = $("lyricsFont").value || CJK;

    const landscape = $("orientation").value === "landscape";
    document.body.classList.toggle("landscape", landscape);
    const paper = paperSize();
    const PW = landscape ? paper.h : paper.w;
    const PH = landscape ? paper.w : paper.h;
    // '사용자 지정'일 때만 폭·높이 칸을 내놓는다
    if ($("paperCustomWrap"))
      $("paperCustomWrap").style.display = ($("paperSize").value === "custom") ? "" : "none";
    // 인쇄 크기는 여기 한 곳에서 정한다 — @page(용지)와 종이 요소의 실제 크기가 어긋나면
    // 잘리거나 빈 장이 딸려 나온다. 예전엔 styles.css의 @media print가 210/297mm를 박아
    // 두고 있어서 종이 크기를 바꿔도 인쇄만 A4로 나왔다.
    const ps = $("pageStyle");
    if (ps) ps.textContent =
      "@page { size: " + (paper.css ? paper.css + " " + (landscape ? "landscape" : "portrait")
                                    : PW + "mm " + PH + "mm") + "; margin: 0; }\n" +
      // 직계(>)여야 한다 — 오선보 인쇄 종이는 안에 <svg>를 한 겹 더 품고 있어(줄을 오려
      // 내는 상자) `.page svg`로 걸면 그 속엣것까지 종이 크기로 부풀어 그림이 터진다.
      "@media print { .page > svg { width: " + PW + "mm !important; height: " + PH + "mm !important; } }";

    // 페이지 채움(0~100%) — 키울수록 페이지 여백을 줄이되, 100%여도 최소 여백(MARGIN_MIN)은 남긴다
    const pageFillPct = Math.max(0, Math.min(100, parseFloat($("pageFill").value) || 0));
    $("pageFillVal").textContent = Math.round(pageFillPct) + "%";
    const MARGIN = MARGIN_MIN + (MARGIN_BASE - MARGIN_MIN) * (1 - pageFillPct / 100);

    const frameX = MARGIN, frameY = MARGIN;
    const frameW = PW - 2 * MARGIN, frameH = PH - 2 * MARGIN;
    const availW = frameW - 2 * INNER_PAD;
    const availH = frameH - 2 * INNER_PAD;

    // 제목이 차지할 각(열) 수 — 가로(맨 위) 제목은 오른쪽 칸을 쓰지 않음
    const titleTopMode = !!titleTxt && $("titleLayout").value === "top";
    const titleGak = titleGakFor(gakPerRow);
    // 칸 폭 옵션은 세로 칸 제목에만 의미 — '가로 위'를 고르면 컨트롤을 숨긴다
    if ($("titleGakWidthWrap")) {
      $("titleGakWidthWrap").style.display = $("titleLayout").value === "top" ? "none" : "";
    }

    // 멜로디(내용) 파싱 — 에디터 조각이 아니라 곡 전체 원본을 그린다. 총보면 파트마다.
    // 활성 파트는 전역 작업 사본(melodyFull·lyricsFull)이 정본이라 그쪽을 파싱한다.
    const parsedBy = partList.map(function (p, i) {
      return parseMelodyOffsets(i === activeCol ? melodyFull : p.melody);
    });
    const parsed = parsedBy[activeCol];
    const jdParsed = wantJangdan ? parseMelodyOffsets($("jangdan").value) : null;
    const lyParsedBy = partList.map(function (p, i) {
      if (!partLyOn[i]) return null;
      return parseMelodyOffsets(displayLyrics(scoreMode ? i : activePart));
    });
    const lyParsed = lyParsedBy[activeCol];
    const stylesBy = partList.map(function (p, i) { return i === activeCol ? cellStyles : p.cellStyles; });

    // 페이지 용량 + 실제로 그릴 각 수
    // 제목 칸은 첫 페이지 전체 높이를 차지하므로(한 통 상자), 첫 페이지의 모든 밴드가
    // 제목 자리만큼 각 수가 줄어든다 — 밴드끼리 폭이 같아져 좌우가 어긋나 보이지 않는다.
    const cap0 = Math.max(1, gakPerRow - titleGak);
    // 장단 줄은 악곡 맨 처음 각 옆의 '한 각 자리'를 차지한다 — 그래서 맨 처음 밴드는
    // 각이 하나 줄어들고, 대신 모든 밴드의 폭이 같아져 위아래가 어긋나지 않는다.
    // 총보에서 제목 칸이 비워 준 폭에 장단 줄이 들어가면(titleSlotPlan ②) 각 자리는 안 먹는다.
    const jdInSlack = titleSlotPlan(titleGak).jdInSlack;
    const jdSlot = (wantJangdan && !jdInSlack) ? 1 : 0;
    const page0cap = Math.max(1, cap0 * stack - jdSlot); // 첫 페이지(제목 포함, 모든 밴드 동일 폭)
    const pageNcap = gakPerRow * stack;                 // 이후 페이지
    const wantGak = !gakUserSet ? page0cap
                                : Math.max(1, parseInt($("gakCount").value) || 1);
    if (!gakUserSet) $("gakCount").value = wantGak;

    // 각을 페이지·밴드에 분배
    const pages = [];
    let remaining = wantGak;
    while (remaining > 0 && pages.length < 300) {
      const isFirst = pages.length === 0;
      const pcap = isFirst ? page0cap : pageNcap;
      const perBand = isFirst ? cap0 : gakPerRow;
      const take = Math.min(pcap, remaining);
      const bands = [], bandStart = [];
      let leftover = take;
      while (leftover > 0 && bands.length < stack) {
        const capThis = Math.max(1, perBand - ((isFirst && bands.length === 0) ? jdSlot : 0));
        const bn = Math.min(capThis, leftover);
        bandStart.push(wantGak - remaining + (take - leftover));   // 이 밴드 첫 각의 번호(0부터)
        bands.push(bn); leftover -= bn;
      }
      pages.push({ bands: bands, bandStart: bandStart, hasTitle: isFirst && titleGak > 0 });
      remaining -= take;
    }
    // 밴드 높이는 그 밴드에서 **가장 긴 각**이 정한다(각 길이가 섞이면 아래끝이 들쭉날쭉해진다 —
    // 정간 크기를 고정하고 각 길이를 다르게 두는 쪽이 실제 악보의 모습이다).
    // 맨 처음 밴드의 장단 줄은 곡의 장단이라 표준 정간 수를 쓰므로 그것도 함께 센다.
    function bandBeatsOf(p, i) {
      let mx = (wantJangdan && p.bandStart[i] === 0) ? defBeats() : 1;
      for (let g = p.bandStart[i]; g < p.bandStart[i] + p.bands[i]; g++) mx = Math.max(mx, beatsAt(g));
      return mx;
    }

    // 텍스트 에디터 페이지 넘김용: 페이지별 각(줄) 범위 기록
    pageGakRanges = [];
    let rangeAcc = 0;
    pages.forEach(function (p) {
      const n = p.bands.reduce(function (a, b) { return a + b; }, 0);
      pageGakRanges.push({ start: rangeAcc, end: rangeAcc + n });
      rangeAcc += n;
    });
    if (edPage >= pages.length) edPage = pages.length - 1;
    updateEdPagers();

    // 가사 줄(정간 오른쪽 좁은 칸) 너비 — 켜져 있으면 각(정간)마다 매번 추가됨.
    // 가사 칸은 정간(각) 오른쪽에 딱 붙인다(간격 0) — 남는 간격은 전부 다음 각과의 사이로
    const desiredLyGap = 0;
    const desiredLyW = desiredCell * LY_W_RATIO;   // 곁줄 한 줄의 폭 — 켜진 파트마다 하나씩 늘어난다
    const desiredLyExtra = desiredLyGap + desiredLyW;
    // 가사 줄은 각 사이 간격 '안'에 들어간다 — 가사를 켜도 (남는 간격 + 가사 줄) 합이
    // 원래 간격과 같아 각 기둥 위치·전체 폭이 안 바뀐다. 간격이 가사 줄보다 좁으면
    // 겹치지 않게 0까지만 줄인다(그때만 전체가 가사 줄 몫만큼 넓어짐).
    // 간격을 파고드는 건 **맨 오른쪽 파트의 곁줄**뿐이다 — 안쪽 파트의 곁줄은 묶음 안에
    // 있어 옆 파트 열을 밀어내므로 묶음 폭(gakW)에 그대로 더해진다.
    const desiredGap = partLyOn[0] ? Math.max(0, desiredGapBase - desiredLyExtra) : desiredGapBase;
    // 모든 페이지 공통 스케일(가장 꽉 찬 페이지 기준) → 페이지끼리 크기 일치.
    // 폭은 밴드마다 실제로 그려지는 구성(각 + 각별 가사 칸 + 장단 칸(가사 자리 포함) +
    // 제목 칸)을 그대로 합산해 가장 넓은 밴드를 기준으로 잡는다 — 예전 근사식은
    // 장단 칸이 가사 자리(lyExtra)까지 차지하는 걸 빼먹어, 장단+가사 문서에서 장단
    // 밴드가 가장 넓으면(한 줄 악보 등) 내용이 프레임 왼쪽으로 삐져나갔다.
    let maxBands = 1;
    let wCells = 1, wGaps = 0, wLys = 0;   // 가장 넓은 밴드의 (정간 칸, 간격, 가사 칸) 개수
    {
      let bestW = -1;
      pages.forEach(function (p, pi) {
        p.bands.forEach(function (m, i) {
          // 총보에선 각 하나가 파트 수(P)만큼의 정간 열 + 켜진 곁줄들(lyOnCount)이다.
          // 장단 자리는 한 각(묶음) 자리와 같은 폭으로 잡아 아래 밴드들과 열이 맞는다.
          let cells = m * P, gaps = m - 1, lys = m * lyOnCount;
          if (pi === 0 && i === 0 && jdSlot) { cells += P; gaps += 1; lys += lyOnCount; }
          // 제목 칸은 **각 한 자리**를 예약한다(칸 폭은 그보다 좁고 남는 몫은 간격이 갖는다 —
          // titleSlotPlan ①③). 정간 한 칸으로 예약하면 총보에서 첫 페이지만 좁아진다.
          if (p.hasTitle) { cells += titleGak * P; lys += titleGak * lyOnCount; gaps += titleGak; }
          const w = cells * desiredCell + gaps * desiredGap + lys * desiredLyExtra;
          if (w > bestW) { bestW = w; wCells = cells; wGaps = gaps; wLys = lys; }
        });
        if (p.bands.length > maxBands) maxBands = p.bands.length;
      });
    }
    const desiredJdGap = wantJangdan ? desiredGap : 0;
    const desiredJdW = wantJangdan ? desiredCell : 0;
    // 위쪽 번호는 이름·빠르기 아래에 자리를 둔다. 기존 머리단이 있으면 그 안에 넣는다.
    const numbersAbove = gakNumMode !== "none" && $("gakNumPos").value === "top";
    const headRatio = wantHeader ? 1.1 : (numbersAbove ? 0.56 : 0);
    const wNeed = wCells * desiredCell + wGaps * desiredGap + wLys * desiredLyExtra;
    // 세로 예산 — 각 길이가 섞이면 페이지마다 높이가 달라지므로 가장 높은 페이지를 기준으로
    // 정간 크기(cell)를 정한다. 모든 각이 같은 길이면 예전 식(maxBands×(beats+머리단))과 같다.
    // 첫 페이지 위에 얹히는 것들(빠르기 표기·가로 제목)도 세로를 먹는다. 예전엔 이걸 안 세서
    // 배율이 정해진 뒤에 그 높이만큼 격자가 아래로 밀렸고, 밀린 만큼 종이 밖으로 나갔다
    // (군악 실측 15.8mm 잘림 — 표기를 짧게 써도 5.7mm 잘렸다). 배율에 정비례하는 값이라
    // desired 단위로 미리 잴 수 있다.
    const dTempoH = wantTempo
      ? Array.from(tempoStr).length * (desiredCell * TEMPO_F * tempoMul * TEMPO_LEAD
          + (parseFloat($("tempoSpacing").value) || 0))
        + (parseFloat($("tempoGap").value) || 0) : 0;
    const dTitleTopH = titleTopMode
      ? (desiredTitle * 1.35 + (subTxt ? desiredSub * 1.5 : 0)
         + Math.max(0, titleParts.length - 1) * desiredTitle * 1.15
         + Math.max(0, subParts.length - 1) * desiredSub * 1.2) : 0;
    // 격자를 줄이기 전에 **위 여백을 먼저 빌린다** — 표기가 여백 쪽으로 올라가는 만큼
    // 격자는 덜 작아진다. 페이지마다 제 예산으로 재고 첫 페이지만 이 몫을 더 쓴다.
    const TOP_BORROW = Math.max(0, MARGIN - TOP_SAFE);
    let hNeed = 1, scaleH = Infinity;
    pages.forEach(function (p, pi) {
      const units = p.bands.reduce(function (a, _, i) { return a + bandBeatsOf(p, i) + headRatio; }, 0);
      const h = units * desiredCell + (p.bands.length - 1) * desiredBandGap;
      hNeed = Math.max(hNeed, h);   // 격자만 — 아래 '페이지 채움' 나눔이 이 값을 쓴다
      scaleH = Math.min(scaleH, (availH + (pi === 0 ? TOP_BORROW : 0))
                                / (h + (pi === 0 ? dTempoH + dTitleTopH : 0)));
    });
    const scale = Math.min(1, availW / wNeed, scaleH);

    const cell = desiredCell * scale;
    const gap = desiredGap * scale;
    let bandGap = desiredBandGap * scale;
    // 템포 표시(一分・XX井) — 맨 처음 각 위, 첫 페이지에만. 세로 여유 계산에도 쓰므로 먼저 구한다.
    // tempoMul을 곱해야 크기를 키운 만큼 위 공간도 같이 늘어난다(안 그러면 그리기가 avail에 걸려 잘림).
    const tempoFont = cell * TEMPO_F * tempoMul;
    // 자간(#tempoSpacing, mm) — 빠르기 표기의 한 글자 자리는 `font*TEMPO_LEAD + spacing`이다
    // (verticalText의 1.12와의 차이는 drawTempoLabel이 자간에 실어 넘긴다). 예약과 그리기가
    // 같은 셈을 써야 한다 — 어긋나면 자간을 벌린 만큼 글자가 위로 삐져나가 잘린다.
    const tempoSpacing = (parseFloat($("tempoSpacing").value) || 0) * scale;
    const tempoLineH = tempoFont * TEMPO_LEAD + tempoSpacing;
    // 격자와 템포 글자 사이 여백 — 각/장 이름(#gakNameGap)과 따로 노는 제 값(#tempoGap).
    // 예약과 그리기(drawTempoLabel)가 이 한 값을 같이 쓴다: 예전엔 예약은 tempoFont*0.45,
    // 그리기는 gakNameGap이라 서로 어긋나 있었다. 지금은 숨은 칸이고 드래그(상하)가 써 준다.
    const tempoGap = Math.max(0, parseFloat($("tempoGap").value) || 0) * scale;
    const tempoH = wantTempo ? (Array.from(tempoStr).length * tempoLineH + tempoGap) : 0;
    // 가로 제목(맨 위 밴드 위 중앙) — 첫 페이지 위쪽에 제목(+부제) 높이를 예약한다
    const titleTopFont = desiredTitle * scale;
    const titleTopSubFont = desiredSub * scale;
    // '//' 줄바꿈으로 늘어난 줄 수만큼 예약 높이도 같이 늘린다 — 안 그러면 격자와 겹침
    const titleTopExtraH = Math.max(0, titleParts.length - 1) * titleTopFont * 1.15
      + Math.max(0, subParts.length - 1) * titleTopSubFont * 1.2;
    const titleTopH = titleTopMode
      ? (titleTopFont * 1.35 + (subTxt ? titleTopSubFont * 1.5 : 0) + titleTopExtraH) : 0;
    // 가로(폭)는 이미 꽉 차서 더 못 키워도, 세로에 남는 여유는 '페이지 채움' 비율만큼
    // (위 여백 + 밴드 사이 간격들 + 아래 여백)에 고르게 나눠 넣는다 — 밴드 사이만
    // 무작정 벌어지지 않고 전체가 비율 있게 넓어진다. 남은 몫은 가운데 정렬 여백이 된다.
    if (maxBands > 1 && pageFillPct > 0) {
      const hUsedAtScale = hNeed * scale;   // hNeed는 desired 단위라 배율만 곱하면 실제 높이
      const leftoverH = availH - tempoH - titleTopH - hUsedAtScale;   // 템포·가로 제목 높이 제외
      if (leftoverH > 0.01) bandGap += (pageFillPct / 100) * leftoverH / (maxBands + 1);
    }
    const jdGap = desiredJdGap * scale;
    const jdW = desiredJdW * scale;
    const jdExtraFull = jdGap + jdW;   // 첫 각 옆 장단 줄이 차지하는 폭(한 각 자리와 동일)
    const lyGap = desiredLyGap * scale;
    const lyW = desiredLyW * scale;
    const lyExtraFull = lyGap + lyW;   // 각(정간)마다 오른쪽 가사 줄이 차지하는 폭(간격 포함)
    hiLyGap = lyGap; hiLyW = lyW; hiLyricsOn = wantLyrics;   // 가사 줄 하이라이트용 치수
    const headH = cell * headRatio;
    // 한 각(묶음)의 폭 — 파트 정간 열 P개 + 켜진 곁줄들. 파트보(P=1)면 예전 그대로.
    const gakW = P * cell + lyOnCount * lyExtraFull;
    // 밴드 높이는 이제 밴드마다 다르다(각 길이가 섞이면) — 페이지 루프에서 bandBeatsOf로 잡는다
    const gridTotalW = wCells * cell + wGaps * gap + wLys * lyExtraFull;
    // 제목 칸이 예약한 '각 한 자리'를 셋이 나눠 쓴다(titleSlotPlan 머리말 참고).
    // 장단 띠(jdStrip)는 장단 줄 자리로, 제목 칸은 정간 폭과 각 자리 폭의 가운데로,
    // 남는 폭(titleSlack)은 그 밴드의 각 사이 간격들이 고루 갖는다 → 왼쪽에 빈 띠가 안 남는다.
    // 파트보(P=1·곁줄 없음)는 titleMinW === titleMaxW라 셋 다 0이 되어 예전과 한 획도 다르지 않다.
    const jdStrip = jdInSlack ? (jdW + gap) : 0;
    const titleMinW = titleGak * cell + (titleGak - 1) * gap;      // 정간 칸 폭(파트보와 같은 폭)
    const titleMaxW = Math.max(titleMinW, titleGak * (gakW + gap) - gap - jdStrip);
    const titleWidth = titleGak > 0 ? (titleMinW + (titleMaxW - titleMinW) * TITLE_W_MID) : 0;
    const titleSlack = titleGak > 0 ? Math.max(0, titleMaxW - titleWidth) : 0;
    // 제목 칸이 있는 페이지의 각 사이 간격 — 남는 폭을 그 밴드의 간격 수로 나눠 더한다
    // (간격 자리 = 각 사이 (cap0−1)개 + 격자와 제목 칸 사이 1개 = cap0개)
    const gap0 = gap + titleSlack / Math.max(1, gakPerRow - titleGak);
    const titleGutter = gap0 + jdStrip;   // 격자 ↔ 제목 칸 사이 여유(장단 띠를 품는다)
    // 프레임·가운데 정렬은 '실제로 보이는' 오른쪽 끝 기준 — 맨 오른쪽 가사 자리가 모든
    // 밴드에서 비어 있으면(장단 칸 옆은 늘 빈 띠, 내용 없이 열린 가사 열) 그 폭만큼
    // 프레임을 줄이고 중앙정렬도 보이는 폭으로 잡는다. 어느 한 밴드라도 오른쪽 끝을
    // 실제로 쓰면(닫힌 가사 열·세로 제목 칸) 프레임은 전체 폭을 유지한다.
    let rightInset = Infinity;
    {
      let acc = 0;
      pages.forEach(function (p, pi) {
        p.bands.forEach(function (m, i) {
          let inset = 0;
          if (!p.hasTitle && partLyOn[0]) {   // 맨 오른쪽 끝은 늘 맨 오른쪽 파트의 곁줄 자리
            if (pi === 0 && i === 0 && jdSlot) inset = lyExtraFull;
            else {
              const firstLy = lyParsedBy[0] && lyParsedBy[0][acc];
              const has = !!(firstLy && firstLy.some(function (c) { return c && c.text; }));
              // 열린 가사 열(가로 제목 모드)이라도 내용이 있으면 글자가 그 자리를 차지한다
              if (!has) inset = lyExtraFull;
            }
          }
          if (inset < rightInset) rightInset = inset;
          acc += m;
        });
      });
      if (!isFinite(rightInset)) rightInset = 0;
    }
    const visibleW = gridTotalW - rightInset;

    // 대강 자리(정간 수별) — 각 길이가 다르면 대강도 다르므로 길이로 캐시해 둔다.
    const dgCache = {};
    function dgSetFor(n) {
      if (dgCache[n]) return dgCache[n];
      const set = new Set();
      const g = parseDaegang(daegangTextFor(n), n).groups;
      if (g) { let a = 0; for (let k = 0; k < g.length - 1; k++) { a += g[k]; set.add(a); } }
      dgCache[n] = set;
      return set;
    }
    // 둘러보기 '악보' 단계가 정간·대강·각을 상자로 짚어 준다. 대강은 **두 번째** 묶음을 가리킨다 —
    // 첫 대강은 각과 같은 줄 맨 위에서 시작해 두 상자가 겹쳐 보인다.
    const tourDg = (dg.groups && dg.groups.length > 1)
      ? { from: dg.groups[0], to: dg.groups[0] + dg.groups[1] } : null;

    if (!options?.keepPlayback) stopPlayback();
    cellGeom = {}; lyGeom = {}; playGeom = {}; jdGeom = {}; pageHi = []; playHi = []; pageSvgs = []; ornInstances = [];
    // 직접 입력 카드는 #sheet 밖(#sheetArea)에 있어 다시 그려도 살아남는다 —
    // 실시간 반영 중(keepCellEditor)이 아니면 구조가 바뀌는 것이므로 닫는다
    if (!keepCellEditor) closeCellEditor();
    const sheet = $("sheet"); sheet.innerHTML = "";
    let gakAccum = 0;

    pages.forEach(function (page, pageIdx) {
      // 제목 칸이 있는 페이지는 각 사이 간격이 조금 넓다 — 제목 칸·장단 띠가 쓰고 남은
      // 폭을 간격들이 나눠 갖는 것이라, 밴드 폭이 다른 페이지와 정확히 같아진다.
      const pgGap = page.hasTitle ? gap0 : gap;
      const pgSlot = gakW + pgGap;
      const svg = el("svg", { viewBox: `0 0 ${PW} ${PH}`, xmlns: NS,
        "xmlns:xlink": "http://www.w3.org/1999/xlink" });
      const bgRect = rect(0, 0, PW, PH, 0, { fill: "#fff", stroke: "none" });
      // 빈 여백을 클릭하면 선택된 텍스트 주석의 크기·삭제 패널을 닫음
      bgRect.addEventListener("mousedown", function () {
        if (textSel != null) { textSel = null; hideTextPanel(); render(); }
      });
      svg.appendChild(bgRect);

      const usedBands = page.bands.length;
      // 밴드마다 높이가 다를 수 있다(각 길이가 섞이면) — 미리 재어 두고 위치는 누적으로 잡는다
      const bandHs = page.bands.map(function (_, i) { return headH + bandBeatsOf(page, i) * cell; });
      const bandTops = []; { let acc = 0; bandHs.forEach(function (h) { bandTops.push(acc); acc += h + bandGap; }); }
      const gridTotalH = bandHs.reduce(function (a, h) { return a + h; }, 0) + (usedBands - 1) * bandGap;
      // 격자(+제목 칸) 상자는 페이지 가로 중앙에 — 예전엔 오른쪽 여백선에 붙여 그려서
      // (오른쪽 정렬) 내용이 페이지보다 좁으면(전체 배율 축소·A4 맞춤 등) 남는 여백이
      // 전부 왼쪽으로 몰려 치우쳐 보였다. 각 진행(오른쪽→왼쪽)과 상자 위치는 별개.
      // 중앙정렬 기준은 보이는 폭(visibleW = gridTotalW - rightInset).
      const gridX = frameX + (frameW - visibleW) / 2;
      const pageTempoH = (wantTempo && pageIdx === 0) ? tempoH : 0;
      const pageTitleTopH = pageIdx === 0 ? titleTopH : 0;   // 가로 제목은 첫 페이지에만
      const pageTopExtra = pageTempoH + pageTitleTopH;
      // 빠르기 표기가 격자를 종이 밖으로 밀어낼 판이면 **모자란 만큼만** 위 여백을 빌려
      // 테두리째 위로 올린다(종이 끝에서 TOP_SAFE는 남긴다). 여백을 다 빌려도 모자라는
      // 몫은 위 배율 셈이 이미 격자를 줄여 놓았으므로, 여기서 넘칠 일은 없다.
      const borrowTop = (pageIdx === 0)
        ? Math.max(0, Math.min(TOP_BORROW, pageTopExtra + gridTotalH - frameH)) : 0;
      const fTop = frameY - borrowTop, fHb = frameH + borrowTop;
      const gridY = fTop + pageTopExtra + (fHb - pageTopExtra - gridTotalH) / 2;
      const bandRight = gridX + gridTotalW;

      // 바깥 테두리: '페이지 채움' 비율에 따라 **네 변 모두**
      // 0% = 정간보에 딱 붙는 상자 ~ 100% = 페이지 여백선까지 꽉 찬 상자 사이를 오간다.
      // 상자의 네 변은 제목 칸 세로선·밴드 통줄도 같이 쓰므로 페이지 스코프에 둔다.
      //
      // ★ 가로는 예전엔 늘 '딱 붙는' 값이었다(gridX ± INNER_PAD). 세로 배율이 먼저 걸리는
      //   악보에서는 좌우로 종이가 크게 남는데 테두리가 그 폭을 안 쓰고 격자에 달라붙어,
      //   테두리 안은 숨막히고 종이 가장자리는 휑했다(영산회상 군악 5파트 총보 A4 실측:
      //   격자 156.3mm에 테두리 166.3mm인데 쓸 수 있는 폭이 189mm — 좌우로 11.4mm씩 놀았다).
      //   세로가 이미 이 규칙이었으므로 가로만 따라오게 한 것이다.
      const fillT = pageFillPct / 100;
      const hugY = gridY - INNER_PAD, hugBottom = gridY + gridTotalH + INNER_PAD;
      let boxTop = hugY + (fTop - hugY) * fillT;
      // 빠르기 표기·가로 제목이 있으면 **테두리 위끝이 그것을 가로지르지 않게** 위로 올린다.
      // 예전엔 '페이지 채움' 중간값에서 테두리 선이 표기 글자 한가운데를 지나갔다(채움 50%
      // 실측: 표기 13.4~45.6mm에 테두리가 26.9mm). 표기도 종이에 찍히는 내용이니 상자 안에
      // 든다 — 채움 100%가 이미 그렇게 그려지고 있었고, 이제 어느 채움값에서나 같다.
      // 글자를 줄여서는 못 막는다: 표기가 짧아지면 테두리도 따라 내려와 여전히 가로지른다.
      if (pageTopExtra > 0)
        boxTop = Math.min(boxTop, gridY - pageTopExtra - INNER_PAD * 0.5);
      const boxBottom = hugBottom + ((frameY + frameH) - hugBottom) * fillT;
      // min/max로 한 번 더 조인다 — 격자가 여백선을 꽉 채운 판에서도 테두리가 **안쪽으로**
      // 들어와 격자를 자르는 일은 없어야 한다(테두리는 밖으로만 벌어진다).
      const hugLeft = gridX - INNER_PAD, hugRight = gridX + visibleW + INNER_PAD;
      const boxLeft = Math.min(hugLeft, hugLeft + (frameX - hugLeft) * fillT);
      const boxRight = Math.max(hugRight, hugRight + ((frameX + frameW) - hugRight) * fillT);
      if (wantFrame) svg.appendChild(rect(boxLeft, boxTop,
        boxRight - boxLeft, boxBottom - boxTop, T_FRAME));

      // 편집 하이라이트 자리(내용 아래 레이어) — 인쇄·PNG 저장에는 나오지 않아야 하므로 no-print 표시
      const hi = rect(0, 0, 0, 0, 0, { fill: "#ffe680", "fill-opacity": "0.6", stroke: "none", class: "no-print" });
      hi.style.display = "none"; svg.appendChild(hi); pageHi.push(hi); pageSvgs.push(svg);
      // 재생 하이라이트 자리(내용 아래 레이어) — **열마다 하나씩**. 총보면 악기 수만큼
      // 동시에 떠야 하므로(2026-08-16 사용자 제보) 페이지당 사각형 하나로는 모자란다.
      const phs = [];
      for (let k = 0; k < P; k++) {
        const ph = rect(0, 0, 0, 0, 0, { fill: "#60a5fa", "fill-opacity": "0.5", stroke: "none", class: "no-print play-hi" });
        ph.style.display = "none"; svg.appendChild(ph); phs.push(ph);
      }
      playHi.push(phs);

      // 정간 커스텀 테두리 — 각 칸에서 바로 그리지 않고 페이지 단위로 모아뒀다가,
      // 격자를 그린 뒤에 마스크와 선을 차례로 올린다.
      const cellBorderSegs = [];
      // 밴드 맨 위/아래 통줄·대강선은 악보의 뼈대라 '테두리 없음'으로도 지워지면 안 된다
      // — 마스크를 다 그린 뒤 이 목록으로 되살린다([x1,y1,x2,y2,굵기]).
      const structuralSegs = [];
      // 각/장 이름·빠르기 표기 홀더 — 페이지의 '각 위 클릭존'을 전부 그린 뒤 한꺼번에 맨 위로
      // 올린다(cellBorderSegs와 같은 수집 패턴). 각 단위로 바로 올리면 부족하다: 빠르기 표기
      // 옆으로 비켜 그려진 라벨이 '옆 각'의 클릭존과 겹치는데, 옆 각 존은 더 나중에 그려져
      // 라벨 위에 얹히는 바람에 마우스(드래그·클릭)를 다 가로챘다.
      const gnRaiseEls = [];
      for (let b = 0; b < usedBands; b++) {
        const bandTop = gridY + bandTops[b];
        const gridTop = bandTop + headH;
        function drawGakNumber(x, bottom, label, gi) {
          if (gakNumMode === "none") return;
          const screenOnly = gakNumMode === "screen";
          const font = cell * (screenOnly ? 0.34 : 0.26);
          const t = el("text", { x: x, y: numbersAbove ? gridTop - cell * 0.15 : bottom + font * 1.25,
            "text-anchor": "middle", "font-size": font, "font-family": "system-ui, sans-serif",
            fill: screenOnly ? "#626873" : "#8a8a8a", "class": "gak-num", "pointer-events": "none" });
          t.textContent = label;
          if (gi != null) {
            // 작은 숫자 주위의 여백도 같은 각을 가리킨다. 장단 표시는 제외한다.
            const hit = rect(x - cell * 0.48, numbersAbove ? gridTop - cell * 0.55 : bottom,
              cell * 0.96, cell * 0.55, 0, { fill: "transparent", stroke: "none",
                class: "no-print play-from-number", "pointer-events": "none" });
            hit.dataset.playGak = t.dataset.playGak = gi;
            hit.dataset.playCell = t.dataset.playCell = 0;
            svg.appendChild(hit);
          }
          svg.appendChild(t);
        }
        // 밴드 상자의 아래끝 = 이 밴드에서 가장 긴 각의 끝. 각 하나하나의 아래끝(gBottom)은
        // 아래 각 루프에서 제 정간 수로 따로 잡는다 — 길이가 섞이면 서로 다르다.
        const bandBeats = bandBeatsOf(page, b);
        const gridBottom = gridTop + bandBeats * cell;
        const hasTitle = (b === 0 && page.hasTitle);
        const nMusic = page.bands[b];
        const jdBand = wantJangdan && gakAccum === 0;   // 첫 밴드의 장단 줄은 표준 정간 수를 쓴다
        // 이 밴드의 각들이 다 같은 길이인가 — 그러면 밴드 아래 통줄·대강선을 예전처럼
        // 밴드 폭 전체에 한 줄로 긋는다(각 사이 간격에서 끊기지 않게). 섞여 있을 때만 각별로 끊는다.
        let bandUniform = !jdBand || defBeats() === bandBeats;
        for (let g = gakAccum; g < gakAccum + nMusic; g++) if (beatsAt(g) !== bandBeats) bandUniform = false;

        // 제목 칸은 페이지 단위로 한 통(프레임 위~아래)으로 그려지므로,
        // 자리는 그 페이지의 모든 밴드에서 똑같이 비워둔다(무조건 오른쪽 정렬).
        // 격자와 제목 칸 사이에는 넉넉한 여유(titleGutter)를 둔다.
        const musicRightEdge = page.hasTitle ? (bandRight - titleWidth - titleGutter) : bandRight;
        // 장단은 전체 악곡의 맨 처음 각(gakAccum===0) 옆에만 붙고, 한 각 자리(가사 폭 포함)를 차지함
        // — 그래야 아래 밴드들과 좌우 폭이 정확히 같아진다
        const bandJdExtra = (jdBand && !jdInSlack)
          ? jdExtraFull + (gakW - cell) : 0;   // 장단 자리 = 한 각(묶음) 자리와 같은 폭
        // 장단 칸의 오른쪽 끝 — 각 한 자리를 먹을 땐 그 자리 맨 왼쪽(각들 옆), 제목 칸이
        // 비워 준 띠에 들어갈 땐 격자 바로 오른쪽(첫 각 옆)에 붙는다. 어느 쪽이든 장단은
        // 첫 각 옆이고, 넓은 여유는 장단과 제목 칸 사이로 간다.
        const jdRightX = jdInSlack ? (musicRightEdge + gap + jdW)
                                   : (musicRightEdge - (gakW - cell));
        const musicLeft = musicRightEdge - (nMusic * gakW + (nMusic - 1) * pgGap) - bandJdExtra;

        // 격자 오른쪽 끝. 가사를 켰지만 맨 오른쪽 각의 가사가 비어 있으면 그 폭을 뺀다.
        let capBase = musicRightEdge;
        let closeLyricCol = false;   // 맨 오른쪽이 내용 있는 가사 열이면 오른쪽 마감 세로선을 긋는다
        if (wantJangdan && gakAccum === 0) {
          // 맨 처음 밴드의 가장 오른쪽은 장단 칸 — 장단 칸엔 가사 자리가 없으므로
          // 통줄도 장단 칸 오른쪽 선에서 끝나야 튀어나오지 않는다
          capBase = jdRightX;
        } else if (partLyOn[0]) {
          // 가로(맨 위) 제목이면 오른쪽에 제목 칸이 없으므로, 맨 오른쪽 가사 열을
          // 상자로 감싸지 않고 열어 둔다(통줄도 각의 오른쪽 선까지만).
          const firstLy = lyParsedBy[0] && lyParsedBy[0][gakAccum];
          const firstLyHasContent = firstLy && firstLy.some(function (c) { return c && c.text; });
          if (!firstLyHasContent || titleTopMode) capBase = musicRightEdge - lyExtraFull;
          else closeLyricCol = true;
        }
        // 페이지 채움은 양쪽에 함께 적용한다. 세로 제목 칸 안으로는 선을 긋지 않는다.
        const extendCaps = wantFrame && pageFillPct > 0;
        const capRight = extendCaps ? (page.hasTitle ? bandRight - titleWidth : boxRight) : capBase;
        const capLeft = extendCaps ? boxLeft : musicLeft;

        if (wantHeader) svg.appendChild(line(capLeft, bandTop, capRight, bandTop, T_THICK));

        for (let m = 0; m < nMusic; m++) {
          // 장단은 맨 처음(가장 오른쪽) 자리를 차지하므로, 이 밴드의 모든 각이 그만큼 왼쪽으로 밀림.
          const gakRight = musicRightEdge - m * pgSlot - bandJdExtra;   // 이 각(묶음)의 오른쪽 끝
          const gakLeft = gakRight - gakW;
          const melIdx = gakAccum + m;
          // 이 각의 정간 수·아래끝·대강 자리 — 각 길이가 섞이면 각마다 다르다
          const gBeats = beatsAt(melIdx);
          const gBottom = gridTop + gBeats * cell;
          const gDg = dgSetFor(gBeats);
          // 묶음 가운데 — 각 번호·각/장 이름이 여기 온다(파트보에선 정간 열 가운데 그대로)
          const gakCx = scoreMode ? (gakLeft + gakRight) / 2
                                  : gakRight - (partLyOn[0] ? lyExtraFull : 0) - cell / 2;
          // 파트 열 묶음 — 오른쪽에서 왼쪽으로 [파트0 곁줄][파트0 정간][파트1 곁줄][파트1 정간]…
          // (곁줄은 제 정간의 오른쪽에 붙는다 — 파트보와 같은 규칙). 파트보면 한 번만 돈다.
          let colAcc = 0;
          for (let pi = 0; pi < P; pi++) {
          const lyOnP = partLyOn[pi];
          const x = gakRight - colAcc - (lyOnP ? lyExtraFull : 0) - cell;
          colAcc += cell + (lyOnP ? lyExtraFull : 0);
          const isActiveCol = pi === activeCol;
          const styles = stylesBy[pi];
          const gakCells = parsedBy[pi][melIdx];

          // 이 각에 실제로 채워진 정간(|로 나뉜 칸) 수 — 글자를 그릴 범위(내용이 없으면 0).
          // 테두리·칸 구분선은 타이핑 중이라 |가 덜 채워져도 끊기지 않게 항상 그 각의 정간 수(gBeats) 전체 높이로 그린다.
          const cellCount = gakCells ? gakCells.length : 0;
          const filled = cellCount > 0 ? Math.min(gBeats, cellCount) : 0;

          // 정간 배경색 — 글자·격자선보다 먼저 그려서 뒤에 깔리게 한다(출력에도 포함되어야 하므로 no-print 아님)
          for (let j = 0; j < gBeats; j++) {
            const cs = styles[melIdx] && styles[melIdx][j];
            if (cs && cs.fill) {
              svg.appendChild(rect(x, gridTop + j * cell, cell, cell, 0, { fill: cs.fill, stroke: "none" }));
            }
          }
          // 비활성 파트 열의 시김새는 인스턴스 목록에 담지 않는다(수정 모드가 활성 파트
          // 원문 기준으로 토큰을 집으므로) — drawCell 안의 push가 이 빗장을 본다.
          ornCollect = isActiveCol;
          const bellPart = INSTRUMENT_PRIORITY[isActiveCol ? ornInstrument : parts[pi].instrument] === BELL_SIGNS;
          for (let j = 0; j < filled; j++) {
            const content = gakCells && gakCells[j] ? gakCells[j].text : "";
            if (content) drawCell(svg, x, gridTop + j * cell, cell, content, melIdx, j, pageIdx, bellPart);
          }
          ornCollect = true;
          // 세로선·정간 구분 가로선 — 항상 전체 높이. 위/아래 마감은 밴드 통줄이, 대강선은 아래
          // 밴드 통줄과 같은 방식으로 각 사이 간격까지 끊기지 않게 따로 그린다(굵게, 밴드 전체 폭).
          // 총보에선 묶음 안 열 사이는 가는 선, 묶음의 양쪽 벽만 굵은 선 — '이 열들이 같은 각'
          // 으로 읽히게(사용자 확정). 파트보(P=1)는 양쪽 다 굵은 선 그대로.
          svg.appendChild(line(x, gridTop, x, gBottom, pi === P - 1 ? T_THICK : T_THIN));
          svg.appendChild(line(x + cell, gridTop, x + cell, gBottom, pi === 0 ? T_THICK : T_THIN));
          for (let i = 1; i < gBeats; i++) {
            if (gDg.has(i)) continue;          // 대강선은 아래에서 밴드 폭으로 따로(구조선이라 마스크 뒤에 다시 그림)
            const cy = gridTop + i * cell;
            svg.appendChild(line(x, cy, x + cell, cy, T_THIN));
            // 없애기의 세로 마스크가 이 줄의 반쪽을 갉는 자리면 구조선에 얹어 마스크 뒤에 다시 긋는다
            if (cellBoundaryNibbled(melIdx, i, styles)) structuralSegs.push([x, cy, x + cell, cy, T_THIN]);
          }
          // 정간 커스텀 테두리 — 선분만 모아두고 그리기는 밴드 루프가 끝난 뒤에(위 주석 참고)
          collectCellBorderSegs(cellBorderSegs, melIdx, x, gridTop, cell, gBeats, styles);

          if (pi === 0) drawGakNumber(gakCx, gBottom, String(melIdx + 1), melIdx);

          // 악기 이름 — 총보에서만, 밴드마다 맨 오른쪽 각 위에 한 번. 곡 머리(첫 페이지 첫
          // 밴드)는 파트의 온 이름, 그 다음 밴드부터는 약어(비워 두면 붙이지 않는다 — 피날레의
          // Full/Abbreviated Name 구분과 같다). 악보 내용이므로 인쇄·PNG에 포함(no-print 아님).
          if (scoreMode && m === 0) {
            const pp = partList[pi];
            const firstBand = pageIdx === 0 && b === 0;
            const lbl = firstBand ? partLabel(pp, pi) : (pp.abbr || "").trim();
            if (lbl) {
              const chars = Array.from(lbl);
              const lf = Math.min(cell * 0.3, (cell * 0.94) / Math.max(1, chars.length));
              // 머리단이 있으면 그 띠 안 가운데, 없으면 각 윗선 위에 살짝 띄워서
              const lyY = wantHeader ? (bandTop + headH * (numbersAbove ? 0.29 : 0.5) + lf * 0.35) : (bandTop - lf * 0.45);
              const lt = el("text", { x: x + cell / 2, y: lyY, "text-anchor": "middle",
                "font-size": lf, "font-family": CJK, fill: "#333" });
              lt.textContent = lbl;
              svg.appendChild(lt);
            }
          }

          // 클릭·하이라이트 영역은 숨은 정간 포함 그 각의 정간 전부 (여전히 입력 가능)
          // — 활성 파트 열에만 단다(총보에서 남의 열을 누르는 라우팅은 다음 단계).
          // 재생 표시는 보이는 악기 **전부**에 떠야 하므로 열마다 좌표를 담는다(playGeom).
          for (let j = 0; j < gBeats; j++) {
            const pg = (playGeom[pi] = playGeom[pi] || {});
            (pg[melIdx] = pg[melIdx] || {})[j] =
              { page: pageIdx, x: x, y: gridTop + j * cell, w: cell, h: cell };
          }
          if (isActiveCol) for (let j = 0; j < gBeats; j++) {
            const cyTop = gridTop + j * cell;
            (cellGeom[melIdx] = cellGeom[melIdx] || {})[j] = { page: pageIdx, x: x, y: cyTop, w: cell, h: cell };
            // 둘러보기가 '여기가 정간입니다'를 가리킬 수 있게 **첫 각(맨 오른쪽)만** 표시해 둔다.
            // 전부 표시하면 하이라이트가 격자 전체가 되어 어느 줄을 말하는지 되레 안 보인다.
            // 둘러보기 첫 장이 정간·대강·각을 짚는 표적. **각기 다른 각**에 둔다 —
            // 한 각에 포개 놓으면 큰 상자 안에 작은 상자가 들어가 어느 게 무엇인지 헷갈린다.
            // 각0=각 한 줄 · 각1=대강 한 묶음 · 각2=정간 한 칸.
            const tourCls = [
              melIdx === 0 ? "tour-lane-mel" : "",
              (melIdx === 1 && tourDg && j >= tourDg.from && j < tourDg.to) ? "tour-lane-dg" : "",
              (melIdx === 2 && j === 0) ? "tour-lane-cell" : ""
            ].filter(Boolean).join(" ") || null;
            const hit = rect(x, cyTop, cell, cell, 0,
              { fill: "transparent", stroke: "none", "pointer-events": "all", class: tourCls });
            hit.style.cursor = "text";
            hit.dataset.playGak = melIdx;
            hit.dataset.playCell = j;
            (function (gi, ci, pi) {
              hit.addEventListener("mousedown", function (e) {
                e.preventDefault();
                if (ornEditMode) { ornSel = null; hideOrnPanel(); render(); return; }
                if (ornAddMode && ornAddArmed && inputMode === "direct") {
                  // 분박(스페이스로 나뉜 여러 음)이 있으면 클릭한 세로 위치로 어느 음인지 고른다
                  // (drawCell이 각 음을 위→아래 순서로 rowH씩 나눠 그리는 것과 같은 계산)
                  const content = gakCells && gakCells[ci] ? gakCells[ci].text : "";
                  const nRowsHere = Math.max(1, content.split(/\s+/).filter(Boolean).length);
                  const pt = svgPointFromEvent(svg, e);
                  const rowIdx = Math.max(0, Math.min(nRowsHere - 1, Math.floor((pt.y - cyTop) / (cell / nRowsHere))));
                  addOrnToCell(gi, ci, rowIdx);
                  return;
                }
                if (cellEditInput) commitCellEditor(false);
                if (!selectModeOn()) {
                  if (cursorMode !== "input") return;
                  clearSel();
                  if (inputMode === "editor") CELL_EDIT.mel.setCursor(gi, ci, true);
                  else openCellEditor("mel", gi, ci);
                  return;
                }
                // 선택 모드: 아직 클릭인지 드래그인지 모름 — mouseup에서 판가름한다
                // (다른 칸으로 번지면 드래그로 확정, 안 번기면 그냥 클릭 → 이 칸을 편집)
                melSelActive = true; melSelDidDrag = false;
                // 파트보는 기본 읽기 순서를 유지하고 Shift로 여러 각의 같은 정간을 고른다.
                if (scoreViewOn() || e.shiftKey) {
                  melSelAdd = false; lyDragFrom = null; melSelRect = null;
                  melSelRectFrom = { p: pi, g: gi, r: ci };
                  setRectFrom(melSelRectFrom, melSelRectFrom);
                  render();
                  return;
                }
                melSelRect = null; melSelRectFrom = null;
                // ⌘/Ctrl을 누른 채면 **앞서 고른 것을 담아 두고** 하나 더 고른다.
                // 줄이 다르면(정간↔곁줄) 섞지 않고 처음부터 다시 고른다.
                melSelAdd = (e.metaKey || e.ctrlKey);
                melSelRanges = melSelAdd && melSelLane === "mel" ? selRangeList() : [];
                melSelLane = "mel"; lyDragFrom = null;
                melSelStart = { gi: gi, ci: ci }; melSelEnd = { gi: gi, ci: ci };
                render();
              });
              hit.addEventListener("mouseenter", function () {
                // 곁줄에서 시작한 드래그가 정간으로 넘어와도 안 잡는다 — 줄은 안 섞인다
                if (!selectModeOn() || !melSelActive || lyDragFrom || melSelLane !== "mel") return;
                if (melSelRectFrom) {
                  if (!setRectFrom(melSelRectFrom, { p: pi, g: gi, r: ci })) return;
                  melSelDidDrag = true;
                  render();
                  return;
                }
                melSelOverTarget = null;
                if (melSelEnd && melSelEnd.gi === gi && melSelEnd.ci === ci) return;
                melSelDidDrag = true;
                melSelEnd = { gi: gi, ci: ci };
                render();
              });
            })(melIdx, j, scoreMode ? pi : activePart);
            svg.appendChild(hit);
          }
          // 총보에서 남의 파트 열을 누르면 그 파트로 갈아타고 누른 칸을 곧장 연다 —
          // 눌리는 곳이 곧 편집 대상(피날레와 같은 감각). 드래그 선택·시김새 추가 같은
          // 나머지 동작은 갈아탄 다음부터 활성 열에서 그대로 된다.
          else if (scoreMode) for (let j = 0; j < gBeats; j++) {
            const hit = rect(x, gridTop + j * cell, cell, cell, 0,
              { fill: "transparent", stroke: "none", "pointer-events": "all", class: "no-print" });
            hit.style.cursor = "text";
            hit.dataset.playGak = melIdx;
            hit.dataset.playCell = j;
            (function (pIdx, gi, ci) {
              // 누르는 순간엔 아직 클릭인지 드래그인지 모른다 — 네모만 잡아 두고, 손을 뗄 때
              // 번지지 않았으면(그냥 클릭) 그때 갈아타고 편집을 연다(mouseup 핸들러).
              hit.addEventListener("mousedown", function (e) {
                e.preventDefault();
                if (ornEditMode) { ornSel = null; hideOrnPanel(); render(); return; }
                if (!selectModeOn()) {
                  if (cursorMode !== "input") return;
                  if (cellEditInput) commitCellEditor(false);
                  switchPart(pIdx);
                  if (inputMode === "editor") CELL_EDIT.mel.setCursor(gi, ci, true);
                  else openCellEditor("mel", gi, ci);
                  return;
                }
                melSelActive = true; melSelDidDrag = false; melSelAdd = false;
                lyDragFrom = null; melSelRect = null;
                melSelRectFrom = { p: pIdx, g: gi, r: ci };
                melSelClickPart = { p: pIdx, g: gi, r: ci };
                setRectFrom(melSelRectFrom, melSelRectFrom);
                render();
              });
              hit.addEventListener("mouseenter", function () {
                if (!selectModeOn() || !melSelActive || !melSelRectFrom) return;
                if (!setRectFrom(melSelRectFrom, { p: pIdx, g: gi, r: ci })) return;
                melSelDidDrag = true;
                render();
              });
            })(pi, melIdx, j);
            svg.appendChild(hit);
          }

          // 템포 표기(一分・N井) — 각/장 라벨과 같은 규칙(맨 아래 글자 기준으로 위로 자람)이지만
          // **크기·자간 모두 제 것(tempoSize·tempoSpacing)**을 쓴다: 각/장 이름은 여러 개를 머리줄
          // 값으로 한꺼번에 맞추는 반면 템포는 곡에 하나뿐이라 따로 조절한다(각/장 창의 템포 항목).
          // 장단이 있으면 장단 칸 위에서 그리므로 여기(첫 각 위)는 장단이 없을 때만.
          // lift: 표기 아래끝을 각 윗선에서 더 올릴 몫(총보 악기 이름 자리). 위끝은 그대로 두고
          // 그만큼 글자를 줄인다 — 위끝을 따라 올리면 테두리 윗선(빠르기 높이 예약으로 정해짐)을 뚫는다.
          function drawTempoLabel(cx, topY, lift) {
            lift = lift || 0;
            const chars = Array.from(tempoStr);
            const mul = tempoMul;
            const gap = tempoGap;   // 위 예약(tempoH)과 같은 값 — 어긋나면 잘리거나 뜬다
            const avail = (b === 0 ? Math.max(2, topY - 1) : Math.max(2, bandGap * 0.9)) - gap;
            const nGaps = chars.length - 1;
            const perF = 0.85 + TEMPO_LEAD * nGaps;         // f에 비례하는 몫(자간 0일 때 총 높이)
            const f0 = Math.min(cell * TEMPO_F * mul, Math.max(1, avail) / perF);
            const f = lift > 0 ? Math.max(f0 * 0.5, f0 - lift / perF) : f0;
            // 자간(#tempoSpacing)은 글자 크기와 무관한 고정 mm라, 글자를 놓고 **남는 높이까지만**
            // 벌어진다. 안 막으면 표기가 각 위 여백을 넘어 종이 밖으로 올라가 잘린다(높이 예약
            // tempoH는 밴드 사이 간격을 나눌 때만 쓰여 여기를 지켜주지 못한다).
            // 좁히는 쪽(음수)은 넘칠 일이 없으니 그대로 통과시킨다.
            const spMax = nGaps > 0 ? Math.max(0, (avail - lift - perF * f) / nGaps) : 0;
            const sp = Math.min(tempoSpacing, spMax);
            // verticalText는 한 글자 자리를 font*1.12로 잡는다 — 빠르기 표기는 그보다 촘촘히
            // (TEMPO_LEAD) 세우므로 그 차이를 자간에 실어 넘긴다(사용자 자간은 그 위에 얹힌다).
            const spV = sp + f * (TEMPO_LEAD - 1.12);
            const lineH = f * TEMPO_LEAD + sp;               // 높이 예약(tempoLineH)과 같은 셈
            const startY = topY - lift - gap + f * 0.06 - nGaps * lineH;
            // 좌우 오프셋(숨은 #tempoOffX, mm) — 드래그가 써 주는 값. 상하는 숨은 #tempoGap이
            // 담당(높이 예약과 한 값이라야 잘리지 않으므로 별도 dy를 두지 않는다).
            const tOffX = (parseFloat($("tempoOffX") && $("tempoOffX").value) || 0) * scale;
            const tG = verticalText(cx + tOffX, startY, tempoStr, f, 400, "#000", NOTE_FONT, spV).g;
            const tHolder = el("g", {});
            tHolder.appendChild(tG);
            svg.appendChild(tHolder);
            gnRaiseEls.push(tHolder);   // 클릭존들이 다 그려진 뒤 맨 위로
            // 상자는 좌표로 계산 — 이 시점엔 svg가 DOM에 없어 getBBox가 0을 돌려준다(각 이름과 동일)
            const tHl = rect(cx + tOffX - f * 0.68, startY - f * 0.95,
              f * 1.36, nGaps * lineH + f * 1.2,
              gakWinOpen ? 0.2 : 0,
              { fill: gakWinOpen ? "rgba(138,109,59,.08)" : "transparent",
                stroke: gakWinOpen ? "#8a6d3b" : "none", "stroke-dasharray": "1.4,1.1",
                "pointer-events": "all", class: "no-print" });
            tHl.style.cursor = "move";
            tHolder.appendChild(tHl);
            attachLabelDrag(tHolder, svg, function (dx, dy) {
              const ox = $("tempoOffX");
              if (ox) ox.value = Math.round(((parseFloat(ox.value) || 0) + dx / scale) * 10) / 10;
              // 위로 끌면(dy<0) 간격이 는다 — 간격은 '각 윗선에서 위로'라 부호를 뒤집는다
              const g0 = parseFloat($("tempoGap").value) || 0;
              $("tempoGap").value = Math.max(0, Math.round((g0 - dy / scale) * 10) / 10);
              render();
            });
          }
          if (wantTempo && pageIdx === 0 && melIdx === 0 && !wantJangdan && pi === 0) {
            // 총보 곡 머리에서는 이 열 바로 위에 악기 이름(위 '악기 이름' 블록, 같은 lf 셈)이 선다 —
            // 빠르기 표기를 그 이름 위로 올린다. 예전엔 둘 다 각 윗선에 붙어 '대금'과 겹쳤다
            // (수제천 총보, 2026-11-04 사용자 제보). 위끝은 그대로 두고 올린 만큼 글자를 줄인다(lift).
            let tempoTop = bandTop;
            if (scoreMode && !wantHeader && pageIdx === 0 && b === 0) {
              const lbl0 = partLabel(partList[pi], pi);
              if (lbl0) {
                const lf0 = Math.min(cell * 0.3, (cell * 0.94) / Math.max(1, Array.from(lbl0).length));
                tempoTop = bandTop - lf0 * 1.35;
              }
            }
            drawTempoLabel(x + cell / 2, bandTop, bandTop - tempoTop);
          }

          // 각 이름(대여음·一章 등) — 그 각 위 여백에 세로쓰기. 첫 각의 템포 표시와
          // 겹칠 수 있는 유일한 자리(첫 각)에서만 왼쪽으로 반 칸 비킨다.
          // 이름은 각(묶음)의 것이라 파트 열마다가 아니라 묶음에 한 번(가운데).
          if (pi === 0) {
            // 간격의 기준은 각의 '실제 윗선'(bandTop) — 예전엔 테두리 여백선(-INNER_PAD)
            // 기준이라 간격 0mm여도 5mm쯤 떠 보였다
            const gnTop = bandTop;
            const gnRaw = gakNames[melIdx];
            if (gnRaw) {
              const disp = gakNameDisplay(gnRaw);
              const gnChars = Array.from(disp);
              // 일괄 조절(도구창 머리줄): 크기 배율 ×, 간격 mm — 기준은 '맨 아래 글자'라
              // 간격이 각 위쪽 선과 마지막 글자 사이를 정하고, 크기를 키우면 위로만 자란다
              const gnMul = Math.max(0.3, parseFloat($("gakNameSize").value) || 1);
              const gnGap = Math.max(0, parseFloat($("gakNameGap").value) || 0) * scale;
              // 위로 쓸 수 있는 공간에 맞춰 글자를 줄인다 — 맨 위 밴드는 페이지 위
              // 가장자리(1mm 여유)까지, 아래 밴드는 밴드 사이 간격 안. 안 줄이면
              // 긴 이름(大餘音 등)의 첫 글자가 페이지/윗 밴드에 잘린다.
              const gnAvail = (b === 0 ? Math.max(2, gnTop - 1) : Math.max(2, bandGap * 0.9)) - gnGap;
              // 글자 크기 1당 마지막 글자 기준선 위로 필요한 높이(첫 글자 ascent≈0.85 포함)
              const gnNeed = 0.85 + 1.12 * (gnChars.length - 1);
              const gnFont = Math.min(cell * 0.38 * gnMul, Math.max(1, gnAvail) / gnNeed);
              const gnLineH = gnFont * 1.12;
              const gnX = gakCx
                - ((wantTempo && pageIdx === 0 && melIdx === 0 && !wantJangdan) ? cell * 0.75 : 0);
              // 마지막 글자 기준선 — 한자·한글 잉크가 기준선 위에서 끝나는 몫(≈0.06)을
              // 보태 간격 0mm이면 잉크 밑이 각 위쪽 선에 딱 닿는다
              const gnStartY = gnTop - gnGap + gnFont * 0.06 - (gnChars.length - 1) * gnLineH;
              // 드래그 오프셋(mm) — 章 창 하이라이트 상태에서 끌어 조절한 값
              const gnOff = gakNameOffs[melIdx] || {};
              const gnDrawX = gnX + (gnOff.dx || 0) * scale;
              const gnDrawY = gnStartY + (gnOff.dy || 0) * scale;
              const gnG = verticalText(gnDrawX, gnDrawY, disp, gnFont, 400, "#000", titleFontFam).g;
              const gnHolder = el("g", {});
              gnHolder.appendChild(gnG);
              svg.appendChild(gnHolder);
              gnRaiseEls.push(gnHolder);   // 클릭존들이 다 그려진 뒤 맨 위로
              // 하이라이트(章 창 열림) + 드래그 히트 — 창이 닫혀 있어도 투명 히트는 남겨
              // 이름 글자를 끌면 언제든 옮겨진다(클릭(무이동)은 기존처럼 이름 카드).
              // 상자는 getBBox가 아니라 좌표로 계산 — 이 시점엔 svg가 아직 DOM에 안 붙어
              // getBBox가 0을 돌려준다(세로쓰기: 첫 글자 기준선 gnDrawY, 폭 ≈ 글자 크기).
              const gnHl = rect(gnDrawX - gnFont * 0.68, gnDrawY - gnFont * 0.95,
                gnFont * 1.36, (gnChars.length - 1) * gnLineH + gnFont * 1.2,
                gakWinOpen ? 0.2 : 0,
                { fill: gakWinOpen ? "rgba(138,109,59,.08)" : "transparent",
                  stroke: gakWinOpen ? "#8a6d3b" : "none", "stroke-dasharray": "1.4,1.1",
                  "pointer-events": "all", class: "no-print" });
              gnHl.style.cursor = "move";
              gnHolder.appendChild(gnHl);
              (function (gi, pg, cxv, topv) {
                attachLabelDrag(gnHolder, svg, function (dx, dy) {
                  const o = gakNameOffs[gi] || (gakNameOffs[gi] = {});
                  o.dx = Math.round(((o.dx || 0) + dx / scale) * 10) / 10;
                  o.dy = Math.round(((o.dy || 0) + dy / scale) * 10) / 10;
                  render();
                }, function () { openGakNameCard(gi, pg, cxv, topv); });
              })(melIdx, pageIdx, gakCx, gnTop - cell * 1.4);
            }
            // 각 위 클릭 영역(투명) — 누르면 그 자리에서 이름 입력 카드가 열린다.
            // **章 창이 열려 있을 때만** 둔다: 각 위 빈 자리는 cell*1.4나 되는 넓은 띠라,
            // 늘 살아 있으면 제목 근처나 위쪽 여백을 누를 때마다 이름 카드가 불쑥 열린다.
            // (이름 글자 자체를 끌거나 누르는 길은 창과 무관하게 그대로 — 위 gnHl 참고.
            //  하이라이트·드래그가 章 창 열림에만 반응하는 규칙과 이제 결이 같다.)
            if (gakWinOpen) {
            const gnZoneH = cell * 1.4;
            // 클릭존은 묶음 전체 폭 — 총보에서도 각 위 아무 데나 눌러 이름을 달 수 있게
            const gnHit = rect(gakLeft, gnTop - gnZoneH, gakW, gnZoneH, 0,
              { fill: "transparent", stroke: "none", "pointer-events": "all" });
            gnHit.style.cursor = "text";
            (function (gi, cxv, topv, pg) {
              gnHit.addEventListener("mousedown", function (e) {
                e.preventDefault();
                if (selectModeOn()) return;   // 편집 칸은 입력 모드에서만
                if (cellEditInput) commitCellEditor(false);
                openGakNameCard(gi, pg, cxv, topv);
              });
            })(melIdx, gakCx, gnTop - gnZoneH, pageIdx);
            svg.appendChild(gnHit);
            }
          }

          // 장단 줄(악곡 맨 처음 자리, 가장 오른쪽) — 켜져 있고, 악곡 맨 처음 각일 때만.
          // 곡에 한 줄뿐이라 파트 루프에선 한 번만(pi===0) 그린다.
          if (wantJangdan && melIdx === 0 && pi === 0) {
            // 장단은 **곡의 장단**이라 표준 정간 수를 쓴다 — 첫 각이 짧아도(가곡 5정간) 장단
            // 줄은 온전한 한 각이다. 아래 셈이 각별 값 대신 이 값을 보도록 여기서 가린다.
            const gBeats = defBeats(), gBottom = gridTop + gBeats * cell, gDg = dgSetFor(gBeats);
            // 장단 자리는 한 각(묶음) 자리 폭 — 장단 칸은 그 자리의 맨 왼쪽(각들의 선 끝)에 맞춘다
            const jdRight = jdRightX, jdLeft = jdRight - jdW;
            // 템포 표기 — 장단이 있으면 첫 각 대신 장단 칸 위에(같은 각/장 규칙)
            if (wantTempo && pageIdx === 0) drawTempoLabel((jdLeft + jdRight) / 2, bandTop);
            drawGakNumber((jdLeft + jdRight) / 2, gBottom, "장단");
            // 장단 에디터 커서 하이라이트용 칸 좌표 (내용 유무와 무관하게 전체 박)
            for (let j = 0; j < gBeats; j++) {
              jdGeom[j] = { page: pageIdx, x: jdLeft, y: gridTop + j * cell, w: jdW, h: cell };
            }
            const jdCells = jdParsed && jdParsed[0];
            const jdCount = jdCells ? jdCells.length : 0;
            const jdFilled = jdCount > 0 ? Math.min(gBeats, jdCount) : 0;
            for (let j = 0; j < jdFilled; j++) {
              const content = jdCells[j] ? jdCells[j].text : "";
              if (content) drawJangdanCell(svg, jdLeft, gridTop + j * cell, jdW, cell, content);
            }
            // 클릭 영역 — 글자 그림(image) 위로 올려야(뒤에 appendChild) 그 위를 클릭해도 먹힌다
            for (let j = 0; j < gBeats; j++) {
              const jdHit = rect(jdLeft, gridTop + j * cell, jdW, cell, 0,
                { fill: "transparent", stroke: "none", "pointer-events": "all",
                  class: "tour-lane-jd" });   // 장단은 곡에 한 줄뿐이라 전부 표적
              jdHit.style.cursor = "text";
              (function (ci) {
                jdHit.addEventListener("mousedown", function (e) {
                  e.preventDefault();
                  if (ornEditMode) { ornSel = null; hideOrnPanel(); render(); return; }
                  // 편집 칸은 **입력 모드에서만** 열린다. 장단 줄은 구간 선택의 대상이
                  // 아니므로(곡에 한 줄뿐이라 복사·서식이 안 걸린다) 선택 모드에선 아무
                  // 일도 안 한다 — 예전엔 여기만 모드 검사를 안 지나 [선택]인데도 칸이
                  // 열렸다(2026-08-26 사용자 제보).
                  if (selectModeOn()) return;
                  if (cellEditInput) commitCellEditor(false);
                  if (inputMode === "editor") CELL_EDIT.jd.setCursor(0, ci, true);
                  else openCellEditor("jd", 0, ci);
                });
              })(j);
              svg.appendChild(jdHit);
            }
            // 장단 각은 선율(율명) 각과 구분되게 네 변 모두 조금 굵게 두른다
            // (1.8배는 너무 두꺼웠음 — 기본 각 선이 얇아진 만큼 1.5배로도 충분히 구분됨)
            const jdLineW = T_THICK * 1.5;
            svg.appendChild(line(jdLeft, gridTop, jdLeft, gBottom, jdLineW));
            svg.appendChild(line(jdRight, gridTop, jdRight, gBottom, jdLineW));
            svg.appendChild(line(jdLeft, gridTop, jdRight, gridTop, jdLineW));
            svg.appendChild(line(jdLeft, gBottom, jdRight, gBottom, jdLineW));
            // 대강은 아래의 밴드 대강선 한 벌로 그려 장단 줄에서도 점선의 틈을 남긴다.
            for (let i = 1; i < gBeats; i++) {
              if (!gDg.has(i)) svg.appendChild(line(jdLeft, gridTop + i * cell, jdRight, gridTop + i * cell, T_THIN));
            }
          }

          // 가사(선율 오른쪽) — 곁줄이 켜진 파트마다, 제 정간 열 오른쪽에. 별도 테두리 없이 글자만 놓음
          if (lyOnP) {
            const lyLeft = x + cell + lyGap;
            const lyCells = lyParsedBy[pi] && lyParsedBy[pi][melIdx];
            const lyCount = lyCells ? lyCells.length : 0;
            const lyFilled = lyCount > 0 ? Math.min(gBeats, lyCount) : 0;
            for (let j = 0; j < lyFilled; j++) {
              const content = lyCells[j] ? lyCells[j].text : "";
              // 옆 정간의 율명 내용을 같이 넘겨 분박 행 위치에 가사를 나란히 앉힌다
              const melTxt = gakCells && gakCells[j] ? gakCells[j].text : "";
              if (content) drawLyricCell(svg, lyLeft, gridTop + j * cell, lyW, cell, content, lyricsFontFam, melTxt);
            }
            // 클릭 영역 — 숨은 정간 포함 그 각의 정간 전부, 글자 위로 올려야 그 위를 클릭해도 먹힌다.
            // 활성 파트의 곁줄에만(총보에서 남의 곁줄 편집 라우팅은 다음 단계).
            if (isActiveCol) for (let j = 0; j < gBeats; j++) {
              const lyHit = rect(lyLeft, gridTop + j * cell, lyW, cell, 0,
                { fill: "transparent", stroke: "none", "pointer-events": "all",
                  class: melIdx === 0 ? "tour-lane-ly" : null });
              lyHit.style.cursor = "text";
              (lyGeom[melIdx] = lyGeom[melIdx] || {})[j] =
                { page: pageIdx, x: lyLeft, y: gridTop + j * cell, w: lyW, h: cell };
              (function (gi, ci) {
                // 가사는 더블클릭으로만 편집 — 정간 드래그 선택과 헷갈리지 않게.
                // 끌면(다른 칸으로 번지면) 곁줄 구간 선택이 된다 — 정간과 같은 손놀림이되
                // **고르는 것도 복사·붙여넣기도 곁줄만**이다.
                // ★ 여기서 render()를 부르면 안 된다: 다시 그리면 더블클릭의 두 번째 눌림이
                //   새로 만든 요소에 떨어져 아래 dblclick이 통째로 안 열린다. 그래서 누른
                //   자리만 적어 두고(lyDragFrom) **번진 뒤에야** 선택으로 굳힌다 — 그냥
                //   한 번 누르는 길은 예전과 한 획도 다르지 않다.
                lyHit.addEventListener("mousedown", function (e) {
                  e.preventDefault();
                  if (ornEditMode || !selectModeOn()) return;
                  melSelActive = true; melSelDidDrag = false;
                  melSelAdd = (e.metaKey || e.ctrlKey);
                  lyDragFrom = { gi: gi, ci: ci };
                });
                lyHit.addEventListener("mouseenter", function () {
                  if (!selectModeOn() || !melSelActive || !lyDragFrom) return;
                  // 누른 그 칸에 제자리로 다시 들어온 것은 번진 게 아니다(위 ★ 참고).
                  // 곁줄 mousedown은 render를 안 해 지금은 안 생기지만, 다른 길로 악보가
                  // 다시 그려져도 더블클릭 편집이 안 막히도록 같은 잣대로 걸어 둔다.
                  const last = melSelDidDrag ? melSelEnd : lyDragFrom;
                  if (last && last.gi === gi && last.ci === ci) return;
                  if (!melSelDidDrag) beginLySel();
                  melSelDidDrag = true;
                  melSelStart = lyDragFrom; melSelEnd = { gi: gi, ci: ci };
                  render();
                });
                lyHit.addEventListener("dblclick", function (e) {
                  e.preventDefault();
                  // 시김새 수정 모드였다면 끄고 **편집을 이어서 연다**. 선율·장단 칸은 한 번
                  // 누르는 것이 곧 '고른 걸 놓기'라 그 자리에서 멈추는 게 맞지만, 곁줄은
                  // 더블클릭이라야 열리므로 '여기에 글자를 넣겠다'는 뜻 말고 될 수가 없다.
                  // 예전엔 여기서도 멈춰서 아무 반응이 없었고, 모드를 켜둔 걸 잊은 사람에겐
                  // 곁줄이 고장 난 것처럼 보였다(도구창·탭을 바꿀 때 모드가 꺼지는 것과 같은 규칙).
                  if (selectModeOn()) return;   // 편집 칸은 입력 모드에서만
                  exitOrnEditMode();
                  if (cellEditInput) commitCellEditor(false);
                  if (inputMode === "editor") CELL_EDIT.ly.setCursor(gi, ci, true);
                  else openCellEditor("ly", gi, ci);
                });
              })(melIdx, j);
              svg.appendChild(lyHit);
            }
            // 총보에서 남의 파트 곁줄 — 더블클릭하면 그 파트로 갈아타고 그 칸을 연다
            // (곁줄은 원래 더블클릭 편집이라 규칙이 같다)
            else if (scoreMode) for (let j = 0; j < gBeats; j++) {
              const lyHit = rect(lyLeft, gridTop + j * cell, lyW, cell, 0,
                { fill: "transparent", stroke: "none", "pointer-events": "all", class: "no-print" });
              lyHit.style.cursor = "text";
              (function (pIdx, gi, ci) {
                lyHit.addEventListener("mousedown", function (e) { e.preventDefault(); });
                lyHit.addEventListener("dblclick", function (e) {
                  e.preventDefault();
                  exitOrnEditMode();
                  switchPart(pIdx);
                  if (selectModeOn()) return;   // 선택 모드: 갈아타기만
                  if (inputMode === "editor") CELL_EDIT.ly.setCursor(gi, ci, true);
                  else openCellEditor("ly", gi, ci);
                });
              })(pi, melIdx, j);
              svg.appendChild(lyHit);
            }
          } else if (!scoreMode) {
            // (총보에선 이 진입로를 두지 않는다 — 곁줄 없는 열 오른쪽엔 곧바로 옆 파트 열이
            //  붙어 있어 빈 틈 자체가 없다. 곁줄은 그 파트를 활성으로 두고 리본에서 켠다.)
            // 곁줄이 아직 없을 때(내용도 없고 창도 닫힘) — 정간 오른쪽 틈에 '여기가 곁줄 자리'
            // 라는 진입로를 둔다. 정간은 격자가 늘 그려져 있어 아무 데나 눌러도 열리는데
            // 곁줄만 없으면 누를 데조차 없어서, 처음 쓰는 사람은 곁줄을 리본에서 켜야 한다는
            // 걸 알아낼 방법이 없었다(정간은 되는데 곁줄은 안 된다는 비대칭).
            // 더블클릭으로만 반응한다 — 정간 드래그 선택이 이 틈을 지날 때 걸리지 않게.
            for (let j = 0; j < gBeats; j++) {
              const lyOpen = rect(x + cell, gridTop + j * cell, gap, cell, 0,
                { fill: "transparent", stroke: "none", "pointer-events": "all",
                  class: "no-print" + (melIdx === 0 ? " tour-lane-ly" : "") });
              lyOpen.style.cursor = "text";
              (function (gi, ci) {
                lyOpen.addEventListener("mousedown", function (e) { e.preventDefault(); });
                lyOpen.addEventListener("dblclick", function (e) {
                  e.preventDefault();
                  if (selectModeOn()) return;   // 편집 칸은 입력 모드에서만
                  exitOrnEditMode();
                  if (cellEditInput) commitCellEditor(false);
                  // 곁줄을 켜는 길은 모드마다 다르다(lyricsWinOpen이 둘 다 본다):
                  // 에디터는 레일 탭의 .active, 직접 입력은 뜬 창의 .win-open.
                  // 에디터에선 setCursor(focusTa=true)가 레일 탭을 눌러 주므로 그것만으로 켜진다.
                  // 어느 쪽이든 켜지는 순간 빈 곁줄이 생기고 각 폭이 다시 잡히며(render 포함)
                  // 좌표가 통째로 바뀌므로, 칸을 여는 건 **그 뒤**여야 한다.
                  if (inputMode === "editor") CELL_EDIT.ly.setCursor(gi, ci, true);
                  else { activateDirectPanel("lyricsArea"); openCellEditor("ly", gi, ci); }
                });
              })(melIdx, j);
              svg.appendChild(lyOpen);
            }
          }
          }   // 파트 열 루프(pi) 끝
        }
        gakAccum += nMusic;

        // 밴드 위/아래 통줄 (전체 폭 — 각 사이 간격까지 끊기지 않게 한 줄로).
        // 위 통줄은 각이 다 같은 자리에서 시작하므로 늘 한 줄이고, **아래 통줄만** 각 길이가
        // 섞인 밴드에서 각별로 끊어 긋는다(각마다 아래끝이 다르므로). 길이가 같으면 예전 그대로.
        svg.appendChild(line(capLeft, gridTop, capRight, gridTop, T_THICK));
        structuralSegs.push([capLeft, gridTop, capRight, gridTop, T_THICK]);
        if (bandUniform) {
          svg.appendChild(line(capLeft, gridBottom, capRight, gridBottom, T_THICK));
          structuralSegs.push([capLeft, gridBottom, capRight, gridBottom, T_THICK]);
        } else {
          for (let m = 0; m < nMusic; m++) {
            const gi = gakAccum - nMusic + m;   // gakAccum은 위에서 이미 nMusic만큼 늘었다
            const gRight = musicRightEdge - m * pgSlot - bandJdExtra;
            const yb = gridTop + beatsAt(gi) * cell;
            const left = m === nMusic - 1 ? capLeft : gRight - gakW;
            const right = m === 0 && !jdBand ? capRight : gRight;
            svg.appendChild(line(left, yb, right, yb, T_THICK));
            structuralSegs.push([left, yb, right, yb, T_THICK]);
          }
          if (bandJdExtra || jdBand) {   // 장단 칸은 제 높이(표준 각)로 따로 마감
            const jdR = jdRightX, yb = gridTop + defBeats() * cell;
            svg.appendChild(line(jdR - jdW, yb, capRight, yb, T_THICK));
            structuralSegs.push([jdR - jdW, yb, capRight, yb, T_THICK]);
          }
        }
        // 맨 오른쪽이 내용 있는 가사 열이면, 통줄이 그 자리까지 덮으므로 오른쪽 끝을 세로선으로 마감.
        // 통줄이 제목 칸까지 이어질 때는 제목 칸의 세로선이 마감을 겸한다.
        if (closeLyricCol && !(page.hasTitle && extendCaps)) {
          svg.appendChild(line(musicRightEdge, gridTop, musicRightEdge, gridBottom, T_THICK));
        }

        // 대강선 — 각마다 끊어 그리지 않고, 통줄처럼 밴드 폭 전체(제목 칸 앞까지)로 한 번에 그림
        // 장단이 제목 칸 띠에 들어간 밴드는 장단 칸이 격자 오른쪽 바깥이라, 대강선도
        // 거기까지 이어 긋는다(각 한 자리를 먹을 때와 같은 그림 — 각 사이 간격을 가로지른다)
        const daegangRight = jdBand && jdInSlack ? jdRightX : Math.min(capBase, musicRightEdge);
        if (bandUniform) {
          dgSetFor(bandBeats).forEach(function (i) {
            structuralSegs.push([musicLeft, gridTop + i * cell, daegangRight, gridTop + i * cell, T_DAEGANG]);
          });
        } else {
          // 길이가 섞인 밴드 — 대강도 각마다 다르므로 각 폭에서 끊어 긋는다
          for (let m = 0; m < nMusic; m++) {
            const gi = gakAccum - nMusic + m;
            const gRight = Math.min(musicRightEdge - m * pgSlot - bandJdExtra, daegangRight);
            dgSetFor(beatsAt(gi)).forEach(function (i) {
              const y = gridTop + i * cell;
              structuralSegs.push([gRight - gakW, y, gRight, y, T_DAEGANG]);
            });
          }
          if (bandJdExtra || jdBand) {
            const jdR = jdRightX;
            dgSetFor(defBeats()).forEach(function (i) {
              const y = gridTop + i * cell;
              structuralSegs.push([jdR - jdW, y, jdR, y, T_DAEGANG]);
            });
          }
        }
      }

      // 정간 커스텀 테두리 — 마스크 전부를 먼저, 선 전부를 나중에(두 단계). 순서를 섞으면
      // 이웃 칸의 흰 마스크가 앞서 그린 선의 모서리를 지워 선이 끊겨 보인다.
      const horizontalBorders = new Map();
      cellBorderSegs.forEach(function (s) {
        drawBorderMask(svg, s);
        if (s.y1 !== s.y2 || s.style === "none") return;
        if (!horizontalBorders.has(s.y1)) horizontalBorders.set(s.y1, []);
        horizontalBorders.get(s.y1).push(s);
      });
      horizontalBorders.forEach(row => row.sort((a, b) => a.x1 - b.x1));
      // 통줄·대강선 되살리기 — '테두리 없음' 마스크가 지운 자리라도 뼈대 선은 남아야 한다.
      // 커스텀 선(stroke)보다 먼저 그려서, 같은 자리에 일부러 친 굵은 선은 이 위에 얹힌다.
      structuralSegs.forEach(function ([x1, y1, x2, y2, w]) {
        if (w === T_DAEGANG) drawDaegangLine(svg, x1, x2, y1, horizontalBorders.get(y1));
        else svg.appendChild(line(x1, y1, x2, y2, w));
      });
      cellBorderSegs.forEach(function (s) { drawBorderStroke(svg, s); });

      // 제목 칸(세로 표기) — 예시 악보처럼 프레임 위에서 아래까지 한 통짜리 세로 칸으로 그린다.
      // 왼쪽 세로선 하나만 긋고, 오른쪽 경계는 바깥 테두리가 겸한다. 페이지 채움 시 통줄이 여기까지 이어진다.
      // 바깥 테두리를 껐을 땐 기댈 프레임이 없으므로 밴드마다 그 높이만큼만 끊어 긋는다
      // (밴드 사이 빈 공간을 가로지르는 선이 남지 않게).
      if (page.hasTitle && titleGak > 0) {
        // 오른쪽 경계는 바깥 테두리가 겸하므로 제목은 **테두리까지의 폭** 한가운데에 선다.
        // 테두리가 격자보다 넓어지면(위 boxRight) 글자도 함께 따라가야 칸 가운데에 남는다.
        const panelRight = wantFrame ? boxRight : bandRight;
        const panelX = bandRight - titleWidth;
        if (wantFrame) {
          svg.appendChild(line(panelX, boxTop, panelX, boxBottom, T_THICK));
        } else {
          for (let b = 0; b < usedBands; b++) {
            const t = gridY + bandTops[b] + headH;
            svg.appendChild(line(panelX, t, panelX, t + bandBeatsOf(page, b) * cell, T_THICK));
          }
        }
        const pBottom = wantFrame ? boxBottom : gridY + bandTops[usedBands - 1] + bandHs[usedBands - 1];
        const cx = (panelX + panelRight) / 2;
        const panelW = panelRight - panelX;
        // '//'로 여러 세로줄이면 줄 묶음 전체가 제목 칸 폭에 들어가게 글자를 줄인다
        const titleCols = Math.max(1, titleParts.length);
        // 세로로 넘치지 않게 — 아래끝은 테두리 안쪽 여백(INNER_PAD의 6할)까지
        const textBottom = pBottom - INNER_PAD * 0.6;
        const titleFit = vertFit(titleTxt, Math.min(desiredTitle * scale,
          titleCols > 1 ? panelW * 0.92 / (1.18 * titleCols) : panelW * 0.78),
          gridY + headH + desiredTitleOff * scale, 1.05, textBottom, desiredTitleSpacing * scale,
          desiredTitleOff * scale);
        const titleFont = titleFit.font;
        const startY = gridY + headH + titleFont * 1.05 + desiredTitleOff * scale - titleFit.shift;
        const tt = verticalTextML(cx + desiredTitleOffX * scale, startY, titleTxt, titleFont, 700, "#000", titleFontFam, desiredTitleSpacing * scale);
        const ttHolder = el("g", {});
        ttHolder.appendChild(tt.g);
        svg.appendChild(ttHolder);   // getBBox엔 DOM에 붙어 있어야 함
        attachTitleDrag(ttHolder, tt.g, titleFont * 0.28, svg, scale, "titleOffset", "titleOffsetX", textWinOpen);
        if (subTxt) {
          const subCols = Math.max(1, subParts.length);
          const subBase0 = tt.endY - Math.min(desiredTitleOff * scale, 0) + titleFont * 0.5 + desiredSubOff * scale;
          const subFit = vertFit(subTxt, Math.min(desiredSub * scale,
            subCols > 1 ? panelW * 0.92 / (1.18 * subCols) : panelW * 0.72),
            subBase0, 1, textBottom, desiredSubSpacing * scale, desiredSubOff * scale);
          const subFont = subFit.font;
          // 부제 기준점은 '상황에 맞게' — 제목이 부제 쪽(아래)으로 내려오면 겹치지 않게
          // 따라 밀리고, 위로 올라가면 따라가지 않고 제자리(따로 조절 유지).
          // tt.endY에는 제목 상하 이동이 포함돼 있으므로 위로 간 만큼만 되돌린다.
          const subStart = subBase0 - subFit.shift + subFont;
          if (subStart < pBottom) {
            const st = verticalTextML(cx + desiredSubOffX * scale, subStart, subTxt, subFont, 400, "#333", titleFontFam, desiredSubSpacing * scale);
            const stHolder = el("g", {});
            stHolder.appendChild(st.g);
            svg.appendChild(stHolder);
            attachTitleDrag(stHolder, st.g, subFont * 0.28, svg, scale, "subOffset", "subOffsetX", textWinOpen);
          }
        }
      }

      // 가로 제목 — 첫 페이지 격자 위 중앙에 가로쓰기 (부제는 그 아래 줄)
      if (titleTopMode && pageIdx === 0) {
        const cx = gridX + visibleW / 2;
        const baseBottom = gridY - INNER_PAD - pageTempoH;
        // '//' 줄바꿈 — 제목·부제 각각 여러 가로줄로 쌓는다(첫 줄이 맨 위).
        // 격자 위 공간에 아래 기준으로 붙이므로 줄 수만큼 시작점을 위로 올린다.
        const titleLineH = titleTopFont * 1.15;
        const subLineH = titleTopSubFont * 1.2;
        const subBlockH = subParts.length
          ? titleTopSubFont * 1.5 + (subParts.length - 1) * subLineH : 0;
        const titleBase = baseBottom - subBlockH
          - (Math.max(1, titleParts.length) - 1) * titleLineH
          - titleTopFont * 0.3 + desiredTitleOff * scale;
        const thHolder = el("g", {});
        titleParts.forEach(function (ln, i) {
          const t = el("text", { x: cx + desiredTitleOffX * scale, y: titleBase + i * titleLineH,
            "text-anchor": "middle", "font-size": titleTopFont, "font-family": titleFontFam,
            "font-weight": 700, fill: "#000", "letter-spacing": desiredTitleSpacing * scale });
          t.textContent = ln;
          thHolder.appendChild(t);
        });
        svg.appendChild(thHolder);
        attachTitleDrag(thHolder, thHolder, titleTopFont * 0.28, svg, scale, "titleOffset", "titleOffsetX", textWinOpen);
        if (subParts.length) {
          // 부제 기준점은 '상황에 맞게' — 제목이 아래(부제 쪽)로 내려오면 겹치지 않게
          // 따라 밀리고, 위로 올라가면 따라가지 않는다(부제 상하는 부제만 움직임).
          const titleLastY = titleBase + (Math.max(1, titleParts.length) - 1) * titleLineH;
          const subFirstY = titleLastY - Math.min(desiredTitleOff * scale, 0)
            + titleTopSubFont * 1.45 + desiredSubOff * scale;
          const shHolder = el("g", {});
          subParts.forEach(function (ln, i) {
            const st = el("text", { x: cx + desiredSubOffX * scale, y: subFirstY + i * subLineH,
              "text-anchor": "middle", "font-size": titleTopSubFont, "font-family": titleFontFam,
              "font-weight": 400, fill: "#333", "letter-spacing": desiredSubSpacing * scale });
            st.textContent = ln;
            shHolder.appendChild(st);
          });
          svg.appendChild(shHolder);
          attachTitleDrag(shHolder, shHolder, titleTopSubFont * 0.28, svg, scale, "subOffset", "subOffsetX", textWinOpen);
        }
      }

      // 각/장 이름·빠르기 홀더를 클릭존 위로 — appendChild는 이미 붙은 노드를 맨 뒤(=맨 위)로
      // 옮긴다. 자유 텍스트보다는 아래(자유 텍스트가 늘 잡히게 그 전에 올린다).
      gnRaiseEls.forEach(function (n) { svg.appendChild(n); });
      // 자유 텍스트 주석(대여음 등) — 첫 페이지 위에만, 내용 위에 얹어 항상 잡을 수 있게 함
      if (pageIdx === 0 && customTexts.length) {
        const textFontFam = $("titleFont").value || CJK;
        customTexts.forEach(function (t) {
          const holder = el("g", {});
          const cx = t.xf * PW, topY = t.yf * PH;
          const drawFn = t.orient === "h" ? horizontalText : verticalText;
          const vt = drawFn(cx, topY, t.text, t.size, 700, t.color || "#111", textFontFam, t.spacing || 0);
          holder.appendChild(vt.g);
          svg.appendChild(holder);   // getBBox엔 DOM에 붙어 있어야 함
          // 텍스트 창이 열려 있을 때만 하이라이트·드래그·선택 활성(章과 같은 규칙). 닫혀 있으면 정적 표시.
          if (textWinOpen) {
            const bb = vt.g.getBBox();
            const pad = t.size * 0.28;
            const selected = textSel === t.id;
            // 평소엔 章과 같은 갈색 점선, 고른 것(패널 열림)은 빨간색으로 더 또렷하게. 둘 다 no-print.
            const hit = rect(bb.x - pad, bb.y - pad, bb.width + pad * 2, bb.height + pad * 2, selected ? 0.3 : 0.2,
              { fill: selected ? "rgba(192,57,43,.08)" : "rgba(138,109,59,.08)",
                stroke: selected ? "#c0392b" : "#8a6d3b", "stroke-dasharray": "1.4,1.1",
                "pointer-events": "all", class: "no-print" });
            hit.classList.add("hit-fit"); hit.dataset.pad = pad;
            hit.style.cursor = "move";
            holder.appendChild(hit);
            attachTextDrag(holder, t, svg);
          }
        });
      }

      // 쪽 번호 — 페이지 아래 여백의 세로 중앙에 표시 (문서 탭 옵션)
      if (pageNumPos !== "none") {
        const pnFont = 3.4;
        const pnX = pageNumPos === "left" ? frameX
          : pageNumPos === "right" ? frameX + frameW : PW / 2;
        const anchor = pageNumPos === "left" ? "start"
          : pageNumPos === "right" ? "end" : "middle";
        const pn = el("text", { x: pnX, y: PH - MARGIN / 2 + pnFont * 0.35,
          "text-anchor": anchor, "font-size": pnFont, "font-family": CJK, fill: "#333" });
        pn.textContent = String(pageIdx + 1);
        svg.appendChild(pn);
      }

      const wrap = document.createElement("div");
      wrap.className = "page";
      wrap.appendChild(svg);
      sheet.appendChild(wrap);
    });
    // 이제 SVG가 DOM에 있으니 제목·부제·자유텍스트 하이라이트/드래그 상자를 실제 글자에 맞춘다
    fitDragHits(sheet);

    // 시김새 수정 모드: 조절 가능한 시김새마다 옅은 네모(어떤 게 클릭되는지 미리 보이게) +
    // 고른 것만 진한 빨강 네모로 강조 + 클릭 히트(내용 위에 얹음)
    // 상자는 편집을 돕는 표시일 뿐이라 둘 다 no-print — 이게 없으면 수정 모드를 켠 채
    // 인쇄하거나 PNG로 저장할 때 빨간 네모가 악보에 같이 찍힌다(모드는 출력 때 안 꺼진다).
    if (ornEditMode) {
      ornInstances.forEach(function (o) {
        const svg = pageSvgs[o.page]; if (!svg) return;
        const selected = ornSel && ornSel.gak === o.gak && ornSel.cell === o.cell && ornSel.k === o.k;
        // 꼴은 텍스트·章 이름의 끌 수 있는 상자와 같다(옅은 바탕 + 갈색 점선, 고른 것은 빨강) —
        // 예전엔 옅은 빨간 점선뿐(불투명도 0.32)이라 어느 기호를 만질 수 있는지 잘 안 보였다.
        svg.appendChild(rect(o.x - 0.6, o.y - 0.6, o.w + 1.2, o.h + 1.2, selected ? 0.3 : 0.2,
          { fill: selected ? "rgba(192,57,43,.08)" : "rgba(138,109,59,.08)",
            stroke: selected ? "#c0392b" : "#8a6d3b", "stroke-dasharray": "1.4,1.1",
            class: "no-print" }));
        const hit = rect(o.x - 0.6, o.y - 0.6, o.w + 1.2, o.h + 1.2, 0,
          { fill: "transparent", stroke: "none", "pointer-events": "all", class: "no-print" });
        hit.style.cursor = "move";
        (function (sel, page) {
          hit.addEventListener("mousedown", function (e) {
            e.preventDefault(); e.stopPropagation();
            // 누른 자리는 **다시 그리기 전에** 잰다. selectOrn·setOrnPositionAbsolute가 render()로
            // 쪽 SVG를 통째로 새로 만들어, 여기 잡힌 svg는 곧 문서에서 떨어진다 — 떨어진 SVG의
            // getScreenCTM은 viewBox 배율이 빠져 화면 px를 mm로 읽고(약 10배), 끌면 기호가
            // 곧장 ±90 끝으로 튀었다. 끄는 동안엔 그때그때 지금 쪽 SVG(pageSvgs)로 잰다.
            const startPt = svgPointFromEvent(svg, e);
            selectOrn(sel);
            // 악보에서 직접 끌어서 위치를 옮긴다 — 다른 팔레트의 위치 버튼 없이도 바로 조정
            const t0 = getOrnToken(sel);
            if (!t0) return;
            const liveSvg = function () { return pageSvgs[page] || svg; };
            const startDx = t0.dx, startDy = t0.dy;
            let pending = null, raf = null;
            function flush() {
              raf = null;
              if (pending) setOrnPositionAbsolute(pending.dx, pending.dy);
            }
            function onMove(e2) {
              const pt = svgPointFromEvent(liveSvg(), e2);
              pending = { dx: startDx + ((pt.x - startPt.x) / cell) * 100,
                          dy: startDy + ((pt.y - startPt.y) / cell) * 100 };
              if (raf == null) raf = requestAnimationFrame(flush);
            }
            function onUp() {
              document.removeEventListener("mousemove", onMove);
              document.removeEventListener("mouseup", onUp);
              if (raf != null) { cancelAnimationFrame(raf); flush(); }
            }
            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
          });
        })({ gak: o.gak, cell: o.cell, k: o.k }, o.page);
        svg.appendChild(hit);
      });
    }

    // 구간 선택 — 드래그로 고르면(또는 고른 뒤에도 계속) 옅은 파란색으로 표시.
    // 고른 줄(melSelLane)의 좌표표를 본다: 정간이면 cellGeom, 곁줄이면 lyGeom.
    // 구간 지우기·셀 서식 칠하기/지우기 버튼은 정간 구간일 때만 산다(hasMelSel).
    // 총보 네모 — 파트를 가로지르므로 활성 파트 좌표표(cellGeom)가 아니라 **모든 열의
    // 좌표표(playGeom)** 를 본다. 그 둘의 차이는 위 playGeom 주석 참고.
    if (melSelRect) {
      const R = melSelRect;
      for (let p = R.pLo; p <= R.pHi; p++) {
        const pg = playGeom[scoreMode ? p : 0]; if (!pg) continue;
        for (let g = R.gLo; g <= R.gHi; g++) {
          const row = pg[g]; if (!row) continue;
          for (let r = R.rLo; r <= R.rHi; r++) {
            const cg = row[r]; if (!cg) continue;
            const svg = pageSvgs[cg.page]; if (!svg) continue;
            svg.appendChild(rect(cg.x, cg.y, cg.w, cg.h, 0,
              { fill: "#5b8def", "fill-opacity": "0.22", stroke: "#3a6fd8", "stroke-width": "0.15",
                "pointer-events": "none", class: "no-print" }));
          }
        }
      }
    } else if (hasSel()) {
      // 떨어져 있는 구간도 함께 고를 수 있으므로 '이 칸이 골라졌나'를 집합에 묻는다
      const picked = selSeqSet();
      const selGeom = melSelLane === "ly" ? lyGeom : cellGeom;
      Object.keys(selGeom).forEach(function (giKey) {
        const gi = parseInt(giKey, 10);
        const row = selGeom[gi];
        Object.keys(row).forEach(function (ciKey) {
          const ci = parseInt(ciKey, 10);
          if (!picked.has(melCellSeq(gi, ci))) return;
          const cg = row[ci];
          const svg = pageSvgs[cg.page]; if (!svg) return;
          // pointer-events none — 이 표시는 클릭 영역보다 **뒤에** 생기므로 그냥 두면
          // 고른 칸 위를 덮어, 고른 자리를 다시 눌러 편집하는 길이 막힌다(곁줄은 더블클릭이라
          // 더 그렇다). 보여주기만 하는 사각형이니 손은 그대로 통과시킨다.
          svg.appendChild(rect(cg.x, cg.y, cg.w, cg.h, 0,
            { fill: "#5b8def", "fill-opacity": "0.22", stroke: "#3a6fd8", "stroke-width": "0.15",
              "pointer-events": "none", class: "no-print" }));
        });
      });
    }

    if (listenSession?.loop) {
      const last = listenSession.loop.last;
      if (cellGeom[last.gi]?.[last.ci]) paintListenLoop(listenSession.loop);
      else setListenLoop(null);
    }
    updateHighlight();
    saveState();
    refreshMelSelBtns();
    // 정간 서식 창을 여닫으면 마우스 모드가 따라 바뀐다(selectModeOn) — 그 사실이 버튼에
    // 비쳐야 '왜 클릭이 편집을 안 여나'가 눈에 보인다. 창 여닫는 자리가 모드마다 달라
    // (직접 입력=activateDirectPanel, 에디터=레일 탭) 여기 한 곳에서 맞춘다.
    refreshCursorBtns();

    // 선율·장단·가사는 구조 변경(각 추가/삭제, 종이 크기 등) 시점에만 서로 맞춰지고
    // (reconcileJangdan/reconcileLyrics) 타이핑 중엔 조용히 어긋난 채로 있을 수 있다 —
    // 다음 구조 변경 때 넘치는 내용이 말없이 잘려나가기 전에 눈에 띄게 알려준다.
    // 곁줄을 숨겨 둔 보기에서도 이 경고는 살아 있어야 한다 — 안 보일 뿐, 구조가 바뀌면
    // 똑같이 잘려나간다(reconcileLyrics는 표시 여부를 안 본다). 그래서 안 그린 경우에만
    // 여기서 한 번 더 뜬다.
    const lyCheck = lyParsed
      || ((lyricsHasContent() || lyricsWinOpen()) ? parseMelodyOffsets(lyricsFull) : null);
    const lyGakMismatch = !!lyCheck && parsed.length !== lyCheck.length;
    const jdBeatMismatch = wantJangdan && jdParsed && jdParsed[0] && jdParsed[0].length !== beats;
    const lyWarnEl = $("lyricsGakWarn");
    if (lyWarnEl) {
      lyWarnEl.classList.toggle("on", lyGakMismatch);
      if (lyGakMismatch) lyWarnEl.textContent =
        `⚠ 선율(${parsed.length}각)과 곁줄(${lyCheck.length}각)의 각 수가 달라요 — 구조를 바꾸면(각 추가/삭제 등) 넘치는 내용이 잘릴 수 있습니다.`;
    }
    const jdWarnEl = $("jangdanGakWarn");
    if (jdWarnEl) {
      jdWarnEl.classList.toggle("on", jdBeatMismatch);
      if (jdBeatMismatch) jdWarnEl.textContent =
        `⚠ 장단의 정간 수(${jdParsed[0].length})가 선율(${beats})과 달라요 — 구조를 바꾸면 넘치는 내용이 잘릴 수 있습니다.`;
    }

    // 요약은 '설정의 결과'만 — 가로 각·줄 수처럼 바로 아래 입력값을 되풀이하던 줄은 뺐다
    // (전문용어 나열이라 읽히지도 않았고, 진짜 파생값은 페이지 수·실제 칸 크기·A4 축소율뿐).
    // 경고(대강 합·가사/장단 각 수 불일치)는 이 상자가 사는 이유이니 그대로 둔다.
    // 문구는 건조하게 — '이 설정이면 ~ 그립니다' 같은 말 붙임 없이 값만.
    $("readout").innerHTML =
      `페이지 <b>${pages.length}장</b> · 정간 한 칸 <b>${cell.toFixed(1)}mm</b>` +
      (scale < 0.999 ? ` · <span style="color:#8a6d3b">종이에 맞춰 <b>${Math.round(scale * 100)}%</b> 축소</span>` : "") +
      (dg.ok ? "" : `<div class="warn">⚠ 대강 분절의 합이 한 각의 정간 수(${beats})와 달라 적용하지 않았습니다.</div>`) +
      (lyGakMismatch ? `<div class="warn">⚠ 선율(${parsed.length}각)과 가사(${lyCheck.length}각)의 각 수가 달라요 — 구조를 바꾸면(각 추가/삭제 등) 넘치는 내용이 잘릴 수 있습니다.</div>` : "") +
      (jdBeatMismatch ? `<div class="warn">⚠ 장단의 정간 수(${jdParsed[0].length})가 선율(${beats})과 달라요 — 구조를 바꾸면 넘치는 내용이 잘릴 수 있습니다.</div>` : "");

    // 오선보 칸이 열려 있으면 뒤따라 다시 그린다(닫혀 있으면 아무 일도 안 한다).
    // 여기서 바로 그리지 않는 건 render()가 글자 한 자에도 불리기 때문 — '오선보 보기' 절 참고.
    scheduleStaff();
  }

  function fillDaegangPreset() {
    const beats = Math.max(1, parseInt($("beats").value) || 1);
    const cur = $("daegang").value.trim();
    // 저장된 장단 고유의 분절(예: 가곡 10박의 7 3)과 길이별 예외는 그대로 둔다.
    if (cur === "") {
      const preset = DAEGANG_PRESET[beats] || "";
      $("daegang").value = preset;
      daegangAuto = preset;
    }
  }

  function downloadPng() {
    const svgs = $("sheet").querySelectorAll(".page svg");
    if (!svgs.length) return;
    track("export_png", { v: svgs.length + "p" });
    const base = $("title").value.trim() || "정간보";
    const multi = svgs.length > 1;
    svgs.forEach(function (svg, idx) {
      const vb = (svg.getAttribute("viewBox") || "0 0 210 297").split(/\s+/).map(Number);
      const pw = vb[2] || 210, ph = vb[3] || 297;
      // 화면 확인용 요소(편집·재생 하이라이트, '화면에만' 각 번호)는 저장본에서 뺀다
      const node = svg.cloneNode(true);
      node.querySelectorAll(".no-print").forEach(function (n) { n.remove(); });
      if ($("gakNumMode").value === "screen") {
        node.querySelectorAll(".gak-num").forEach(function (n) { n.remove(); });
      }
      embedYulFont(node);
      const xml = new XMLSerializer().serializeToString(node);
      const svg64 = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(xml)));
      const img = new Image();
      img.onload = function () {
        const s = 300 / 25.4;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(pw * s);
        canvas.height = Math.round(ph * s);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (blob) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = base + (multi ? "-" + (idx + 1) : "") + ".png";
          a.click();
          URL.revokeObjectURL(a.href);
        });
      };
      img.src = svg64;
    });
  }

  // ---------- 시김새 소리내기 (음계 사다리) ----------
  // 시김새의 '니'는 반음 위가 아니라 **그 곡 음계의 바로 윗음**이다. 그래서 시김새를 소리로
  // 내려면 음높이를 옮기기 전에 곡의 음계부터 정해야 한다. 무엇을 몇 칸 옮기나는 기호 사전이
  // 쥐고 있고(js/symbols-registry.js의 snd, 머리말에 형식 설명), 여기는 '한 칸'을 세는 자리다.
  const SYM_SND = SYM_REG.sound;

  // 곡의 음계 다섯 음. 조 프리셋(#joPreset)이 정해져 있으면 그 말을 믿고, '12율 전체'(기본값)
  // 이면 악보에 많이 나온 율명 다섯을 세어 정한다. 조 칸은 본래 팔레트를 추리는 자리지만
  // 이 앱에서 악조를 적어 두는 곳이 거기 하나뿐이라, 적혀 있으면 그게 곧 이 곡의 음계다.
  // 율명이 넷도 안 되는 악보(빈 악보·쓰다 만 악보)는 셀 것이 없어 황종 평조로 둔다.
  // 조(음계) 판단 — 조 프리셋이 정해져 있으면 그것, '12율 전체'(기본)면 **곡이 어느 조인지
  // 먼저 판단한다**(2026-08-14 사용자 확정). 예전엔 많이 나온 율명 다섯을 그냥 뽑았는데,
  // 시김새가 스치는 이웃 음이 순위에 끼면 어느 조도 아닌 음계가 나와 '한음 위'가 어긋났다.
  // 판단: 평조 꼴(궁에서 0·2·5·7·9 반음)을 12율 어디에나 앉혀 본 12벌 가운데 **곡의 음을
  // 가장 많이 담는** 것을 고른다. 계면조(0·3·5·7·10)는 따로 안 훑는다 — 같은 5음 집합을
  // 다른 궁에서 부른 이름이라(황종 계면조 = 무역 평조의 집합) 12벌이 이미 다 덮고,
  // 시김새 '한음 위'가 보는 것은 이름이 아니라 집합이다. 황종평조·황종계면조·중려평조도
  // 전부 이 12벌 안에 있다.
  function scaleNotes() {
    const jo = JO_PRESETS[$("joPreset").value];
    if (jo) return jo.notes;
    const PYEONG = [0, 2, 5, 7, 9];
    const cnt = new Array(12).fill(0);
    let total = 0, distinct = 0;
    parseMelodyOffsets(melodyFull).forEach(function (gak) {
      gak.forEach(function (cell) {
        cell.text.split(/\s+/).forEach(function (row) {
          tokenizeNotes(row).forEach(function (tk) {
            if (!tk.base) return;
            const i = SCALE.indexOf(tk.base);
            if (i < 0) return;
            if (!cnt[i]) distinct++;
            cnt[i]++; total++;
          });
        });
      });
    });
    // 셀 것이 너무 적으면 황종 평조로 둔다(예전 규칙 그대로)
    if (total < 4 || distinct < 4) return JO_PRESETS["hwang-pyeong"].notes;
    let best = null;
    for (let r = 0; r < 12; r++) {
      let inn = 0, cover = 0;
      PYEONG.forEach(function (p) {
        const c = cnt[(r + p) % 12];
        inn += c;
        if (c) cover++;
      });
      // 담는 음 수가 같으면 곡에 실제로 나온 음계음이 많은 쪽(cover) — 빈 자리로 이긴
      // 조는 곡과 덜 닮은 것이다
      const score = inn * 100 + cover;
      if (!best || score > best.score) best = { score: score, root: r };
    }
    return PYEONG.map(function (p) { return SCALE[(best.root + p) % 12]; });
  }

  // 음계 사다리. 절대 음높이가 나오려면 황의 음고를 알아야 하므로 재생할 때 만든다.
  function makeScale(hwangMidi) {
    const pcs = {};
    scaleNotes().forEach(function (n) {
      const i = SCALE.indexOf(n);
      if (i >= 0) pcs[((i % 12) + 12) % 12] = true;
    });
    function inScale(midi) { return !!pcs[(((midi - hwangMidi) % 12) + 12) % 12]; }
    // n칸 위(양수)·아래(음수)로 옮긴 음. 음계에 없는 음(예외음)에서 떠날 땐 그 방향의 첫
    // 음계음까지가 한 칸이다 — 그래야 한 칸이 어디서 출발하든 늘 '바로 다음 음'이 된다.
    function step(midi, n) {
      if (!n) return midi;
      const dir = n > 0 ? 1 : -1;
      let cur = midi;
      for (let left = Math.abs(n); left > 0; left--) {
        for (let g = 0; g < 12; g++) { cur += dir; if (inScale(cur)) break; }
      }
      return cur;
    }
    // 사전의 snd 값 하나 → 절대 음높이. 정수면 음계 칸수, 문자열이면 율명 그대로
    // (싸랭·슬기둥의 개방현처럼 음계와 무관하게 정해진 음).
    function pitch(ref, d) {
      if (typeof d === "string") {
        const tk = tokenizeNotes(d)[0];
        return (tk && tk.base) ? hwangMidi + SCALE.indexOf(tk.base) + tk.oct * 12 : ref;
      }
      return step(ref, d);
    }
    return { step: step, pitch: pitch };
  }

  // 악보를 '자리(slot)' 목록으로 푼다. 자리 하나 = 정간 안에서 고르게 나뉜 한 칸이고,
  // 거기서 무엇이 울리는지가 다 들어 있다. 재생(초 단위)과 오선보 내보내기(박 단위
  // 음표)가 이 함수 하나를 나눠 쓴다 — 같은 셈을 두 벌 적으면 소리와 악보가 어긋난다.
  //   { gak, cell, beat, dur, kind, seq, pre, post }
  //   beat·dur  정간 하나를 1로 센 시작 시각·길이
  //   kind      "note" 새 소리 · "rest" 쉼표 · "hold" 앞 음을 잇는다(새로 시작하지 않음)
  //   seq       이 자리를 고르게 나눠 채울 음높이(midi)들 — kind가 "note"일 때만
  //   pre·post  본음 앞뒤를 스치는 꾸밈음(midi). 제 길이가 따로 없어 자리에서 떼어 쓴다.
  // opts.plain — **시김새를 빼고 적힌 율명만** 푼다(재생 설정의 '시김새대로 연주' 끔).
  // 가락의 뼈대만 듣고 싶을 때가 있어서 둔 길이고, 기본은 늘 켬(시김새대로)이다.
  // **재생만 이 옵션을 준다** — 오선보·MusicXML은 늘 시김새를 그리므로 안 준다.
  // seq 음들이 자리를 나눠 갖는 몫(합 1). 사전의 snd.w(길이 비)가 있으면 그 비율로,
  // 없거나 길이가 안 맞으면 고르게. 재생과 오선보가 이 몫(slot.share)을 그대로 쓴다 —
  // 느나르나니 [1,1,1,2,1]처럼 5등분을 표준 음표로 나뉘는 6등분으로 바꾸는 자리(2026-10-01).
  function seqShare(n, w) {
    const ok = Array.isArray(w) && w.length === n && w.every(function (x) { return x > 0; });
    const ws = ok ? w : Array.from({ length: n }, function () { return 1; });
    const sum = ws.reduce(function (a, x) { return a + x; }, 0);
    return ws.map(function (x) { return x / sum; });
  }

  function realizeMelody(hwangMidi, melodyText, opts) {
    const plain = !!(opts && opts.plain);
    const sc = makeScale(hwangMidi);
    // melodyText를 주면 그 선율을(합주에서 파트마다), 안 주면 활성 파트 작업 사본을 푼다
    const gaks = parseMelodyOffsets(melodyText != null ? melodyText : melodyFull);
    const slots = [];
    let beat = 0;
    // 독립 시김새(제 음높이가 없는 노·니·느나…)가 기준 삼을 마지막 실음. 꾸밈음이 아니라
    // 본음이 들어간다 — 니레의 스치는 음이 다음 '노'의 기준이 되면 가락이 밀린다.
    let prevMidi = null;
    // 마지막 실음이 난 각 — **지속은 제 각 안에서만**이라 이걸로 가른다.
    let lastNoteGak = -1;

    // row·rows = 그 자리가 정간 안 몇째 행(분박)에서 났나 · 그 정간의 행 수(빈 정간은 0).
    // 소리에는 안 쓰이고 오선보가 곁줄 가사를 그 행의 음에 붙일 때 본다(staff-core placeLyrics).
    // syms = 그 자리의 기호 id들. 오선보 기호와 악기별 시김새 음원 선택에 함께 쓴다.
    function push(kind, dur, g, j, r, row, rows, syms) {
      // 각(=한 장단)을 넘는 지속은 끊고 쉼으로 적는다(2026-08-14 사용자 확정) — 빈 정간·
      // 이음(-)은 제 각 안에서만 앞 음을 잇는다. 재생과 오선보가 이 함수 하나를 나눠 보므로
      // 소리도 여기서 끊기고 악보에도 쉼표로 나온다. prevMidi는 그대로 둔다 — 쉼표와 같은
      // 규칙(다음 각의 '노'도 앞 각 마지막 음 기준이라야 가락이 이어진다).
      if (kind === "note") lastNoteGak = g;
      else if (kind === "hold" && lastNoteGak !== g) kind = "rest";
      slots.push({ gak: g, cell: j, beat: beat, dur: dur, kind: kind,
                   ref: r && r.ref, seq: (r && r.seq) || [], share: (r && r.share) || [],
                   pre: (r && r.pre) || [], post: (r && r.post) || [],
                   row: row || 0, rows: rows || 0, syms: syms || [] });
      beat += dur;
    }

    // 그룹 하나(주 토큰 + 붙은 시김새들)를 음높이로 푼다. 풀 것이 없으면(표류 시김새·
    // 이음·기준 삼을 앞 음이 없음) null — 부르는 쪽이 앞 음을 잇는다.
    function resolveGroup(grp) {
      const tk = grp.main;
      const atts = [];
      // 민음으로 들을 땐 붙은 시김새를 아예 안 본다 — 꾸밈음도, 본음 자리를 가르는 꼴도 없다
      if (!plain) {
        grp.att.forEach(function (a) { if (a.sym && SYM_SND[a.sym]) atts.push(SYM_SND[a.sym]); });
      }

      let ref, degs, wts = null;
      if (tk.base) {
        ref = hwangMidi + SCALE.indexOf(tk.base) + tk.oct * 12;
        degs = [0];
        // 나니나처럼 본음의 자리를 가르는 붙임이 있으면 그 꼴이 본음 하나를 대신한다
        for (let i = 0; i < atts.length; i++) if (atts[i].seq) { degs = atts[i].seq; wts = atts[i].w; break; }
      } else {
        // 독립 시김새는 적힌 율명이 아니라 시김새 그 자체다 — 민음에서는 앞 음이 이어진다
        if (plain) return null;
        const own = tk.sym ? SYM_SND[tk.sym] : null;
        if (!own || !own.seq || prevMidi == null) return null;
        ref = prevMidi;   // 독립 시김새의 기준음은 앞 음
        degs = own.seq;
        wts = own.w;
      }

      const pre = [], post = [];
      if (!plain && tk.grace) pre.push(hwangMidi + SCALE.indexOf(tk.grace.base) + tk.grace.oct * 12);
      atts.forEach(function (a) {
        if (a.pre) a.pre.forEach(function (d) { pre.push(sc.pitch(ref, d)); });
        if (a.post) a.post.forEach(function (d) { post.push(sc.pitch(ref, d)); });
      });
      const seq = degs.map(function (d) { return sc.pitch(ref, d); });
      prevMidi = seq[seq.length - 1];
      return { ref: ref, seq: seq, share: seqShare(seq.length, wts), pre: pre, post: post };
    }

    for (let g = 0; g < gaks.length; g++) {
      const gakCells = gaks[g];
      // 각마다 정간 수가 다를 수 있다 — 그 각의 수만큼 시간이 흐른다(빈 각도 제 길이만큼)
      const gb = beatsAt(g);
      const filled = gakCells.length > 0 ? Math.min(gb, gakCells.length) : gb;
      for (let j = 0; j < filled; j++) {
        const text = gakCells[j] ? gakCells[j].text : "";
        const rows = text.split(/\s+/).filter(Boolean);
        if (!rows.length) { push("hold", 1, g, j); continue; }
        const rowDur = 1 / rows.length;
        // 숨표는 해당 분박의 끝에 붙인다. 박 길이는 유지하고 재생할 때만 소리를 먼저 거둔다.
        let markedBreath = false;
        for (let r = 0; r < rows.length; r++) {
          // 숨표(<)와 빠르기 기호는 따로 박을 차지하지 않는다.
          const raw = tokenizeNotes(rows[r]);
          const breath = !markedBreath && raw.some(function (tk) { return tk.breath; });
          const toks = raw.filter(occupiesBeat);
          const groups = groupRowTokens(toks);
          if (!groups.length) push("hold", rowDur, g, j, null, r, rows.length);
          const slotDur = rowDur / (groups.length || 1);
          for (let gi = 0; gi < groups.length; gi++) {
            const grp = groups[gi];
            // 쉼표는 앞 음을 끊지만 기준음은 지우지 않는다 — 쉼표 뒤의 '노'도 쉼표 앞
            // 음에서 한 칸 내린 음이라야 가락이 이어진다.
            if (grp.main.sym === "pause_007") { push("rest", slotDur, g, j, null, r, rows.length); continue; }
            const res = resolveGroup(grp);
            const syms = [grp.main.sym].concat(grp.att.map(function (a) { return a.sym; }))
              .filter(Boolean);
            push(res ? "note" : "hold", slotDur, g, j, res, r, rows.length, syms);   // 이음(-)·소리 없는 기호 → 지속
          }
          if (breath) {
            slots[slots.length - 1].breath = true;
            markedBreath = true;
          }
        }
      }
    }
    return slots;
  }

  // ---------- 재생 (파트별 악기 소리 / 사인파) ----------
  // 규칙: 정간 1칸 = 1박. 칸 안 공백 행(분박)은 박을 등분. 빈 정간·이음(-)·소리 없는 시김새는
  // 앞 음을 지속(새 음을 시작하지 않고 직전 이벤트 길이를 늘림). 숨표는 이은 음의 끝에서 쉰다.
  // 지속은 **제 각 안에서만**이다 — 각(=한 장단)이 바뀌면 끊겨 쉼이 된다(realizeMelody의
  // push가 자른다 — 오선보도 같은 슬롯을 보므로 거기선 쉼표로 적힌다).
  // 소리가 있는 시김새(사전의 snd)는 제 자리를 나눠 갖거나 본음 앞뒤에 짧게 붙는다.
  function midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // 시김새대로 연주할까 — 재생 설정의 체크. 칸이 없으면(옛 저장분·검사) 켠 것으로 본다.
  // **오선보는 이 값과 무관하다** — 거기선 늘 시김새를 그린다. 이건 '어떻게 들을까'일 뿐이다.
  function sigimsaeSoundOn() {
    const el = $("playSigimsae");
    return !el || el.checked;
  }

  // 장구 소리를 낼 조건 — 장단 줄이 켜져 있고(악보에 그 줄이 있고) 실제로 적힌 구음이 있으며
  // 재생 설정에서 끄지 않았을 때. '줄은 켰지만 비어 있음'도 자연히 소리가 없다.
  function jangguSoundOn() {
    return !!($("wantJangdan").checked && $("playJanggu") && $("playJanggu").checked
              && ($("jangdan").value || "").trim());
  }

  // 멜로디 텍스트 → 재생 이벤트 목록 [{ t, dur, freq, gak, cell }] (freq=null → 무음).
  // janggu: 장구 타점 [{ t, name }] — 선율과 같은 시간축이지만 음높이가 없어 따로 담는다.
  function buildAudioEvents() {
    const bpm = Math.max(1, parseInt($("tempoBpm").value) || 60);
    const hwangMidi = parseInt($("hwangPitch").value) || 63;
    const secPerBeat = 60 / bpm;

    const events = [];
    // marks: 오디오 이벤트와 별개로, 지속(빈 정간·이음)이어도 매 정간마다 하나씩 남겨서
    // 재생 하이라이트가 시간이 지나면 그 정간으로 계속 이동하도록 함.
    // **보이는 악기마다 한 벌씩** 담는다(2026-08-16 사용자 제보 — 총보에서 한 악기에만 표시가
    // 떴다). 바깥 배열의 자리는 **화면의 열 번호**다: 총보면 파트 번호 그대로, 파트보면 0 하나.
    // 그려질 때 playGeom도 같은 번호로 담기므로 둘이 그대로 맞물린다.
    // 파트마다 각 수·정간 수가 다를 수 있어 한 벌로는 안 되고 벌을 나눠야 한다.
    const markLanes = [];
    let totalT = 0;   // 가장 긴 파트의 끝 — 파트마다 각 수가 다를 수 있다

    // 앞·뒷꾸밈 한 알의 길이. 스치듯 짧은 소리라 고정 시간에 가깝게 두되, 느린 곡에서
    // 자리를 다 먹지 않게 자리의 3할을 넘기지 않는다(그 3할을 꾸밈 수로 나눠 갖는다).
    // 오선보에서는 꾸밈음이 길이를 안 먹으므로(grace) 이 값은 재생에만 있는 규칙이다.
    const GRACE_MAX = 0.09;   // 초
    function graceLen(dur, n) { return n ? Math.min(GRACE_MAX, dur * 0.3 / n) : 0; }

    // 장단 줄은 곡에 한 각짜리 패턴 하나뿐이고 그것이 각마다 되풀이된다(악보에서도 맨 처음
    // 각 옆에 한 번만 그린다) — 그래서 각마다 같은 칸을 그 각의 시각에 얹는다.
    const jdCells = jangguSoundOn() ? (parseMelodyOffsets($("jangdan").value)[0] || []) : [];
    const janggu = [];
    function jangguCell(cellStart, cellIdx) {
      const cell = jdCells[cellIdx];
      const rows = cell ? cell.text.split(/\s+/).filter(Boolean) : [];
      if (!rows.length) return;
      const rowDur = secPerBeat / rows.length;   // 분박은 선율과 같은 규칙으로 박을 등분
      for (let i = 0; i < rows.length; i++) {
        // 장단 줄은 괄호가 선택이라 덩·{덩} 둘 다 온다(stripSymBracket이 벗겨 읽는다).
        // 이음(-)은 앞 소리를 잇는 표시라 새로 치지 않는다 — 북은 이미 울리고 있다.
        const name = stripSymBracket(rows[i]);
        if (name && name !== "-") janggu.push({ t: cellStart + rowDur * i, name: name });
      }
    }

    // 파트 하나의 선율을 시간축에 앉힌다(합주는 이 함수를 파트 수만큼 부른다 — 모두 0초에서
    // 함께 출발). opts.sound=false면 소리 없이 시간만 재고(음소거된 활성 파트의 하이라이트),
    // opts.marks=false면 하이라이트 표식 없이(비활성 파트), opts.janggu는 장단 타점 담당 표시.
    // 무엇이 울리나는 realizeMelody가 이미 다 풀어 놓았다. 여기는 그 자리들을 시간(초)에
    // 앉히고, 악기로 연주할 때 한 꾸밈음을 두 번 내지 않도록 각 자리의 정보를 함께 남긴다.
    function addPart(melodyText, opts) {
      let t = 0, lastEvent = null, group = null, sideSlot = null;
      const firstEvent = events.length;
      const decorated = sigimsaeSoundOn();
      const side = opts.sound && decorated && opts.part.lyrics ? parseMelodyOffsets(opts.part.lyrics) : [];
      function signs(s) {
        if (!decorated || !opts.sound) return [];
        const ids = s.syms.slice();
        const line = side[s.gak]?.[s.cell]?.text;
        if (line) {
          const rows = line.split(/\s+/);
          // 곁줄에 한 기호만 있으면 첫 분박에 붙인다. 가사 글자는 소리에 관여하지 않는다.
          const text = rows[s.row] || "";
          // 한 분박에 이음과 새 음이 함께 있어도 곁줄의 활표는 한 번만 읽는다.
          if (text && (!sideSlot || sideSlot.gak !== s.gak || sideSlot.cell !== s.cell || sideSlot.row !== s.row)) {
            sideSlot = s;
            tokenizeNotes(text).forEach(function (tk) { if (tk.sym) ids.push(tk.sym); });
          }
        }
        return ids.map(function (id) { return SYM_REG.byId[id]?.ko || id; });
      }
      function mark(g, c) { if (opts.marks) opts.marks.push({ t: t, gak: g, cell: c }); }
      function extend(dur, g, c) {
        mark(g, c);
        if (opts.sound && lastEvent) lastEvent.dur += dur;
        t += dur;
      }
      function rest(dur, g, c) { mark(g, c); lastEvent = null; t += dur; }
      function note(midi, dur, g, c) {
        mark(g, c);
        if (opts.sound) {
          const ev = { t: t, dur: dur, midi: midi, freq: midiToFreq(midi), gak: g, cell: c,
                       part: opts.index, instrument: opts.part.instrument || "all", group: group };
          events.push(ev); lastEvent = ev;
        }
        t += dur;
      }
      let curGak = -1, curCell = -1;
      realizeMelody(hwangMidi, melodyText, { plain: !decorated }).forEach(function (s) {
        // 정간 하나가 늘 1박이므로, 그 정간의 첫 자리가 시작되는 시각이 곧 장단 타점의 시작
        if (opts.janggu && (s.gak !== curGak || s.cell !== curCell)) {
          jangguCell(t, s.cell); curGak = s.gak; curCell = s.cell;
        }
        const dur = s.dur * secPerBeat;
        if (s.kind === "rest") { rest(dur, s.gak, s.cell); return; }
        if (s.kind === "hold") {
          if (lastEvent) {
            const more = signs(s).filter(function (v) { return v !== "이음"; });
            if (more.length) lastEvent.group.later.push({ t: t, marks: more });
            if (s.breath) lastEvent.group.breath = true;
          }
          extend(dur, s.gak, s.cell); return;
        }
        group = { key: s.ref, row: s.row, marks: signs(s), later: [], breath: !!s.breath };
        const gn = s.pre.length + s.post.length;
        const gl = graceLen(dur, gn);
        const body = dur - gl * gn;   // seq가 나눠 갖는 몫 — 길이 비는 realizeMelody의 share
        s.pre.forEach(function (m) { note(m, gl, s.gak, s.cell); });
        s.seq.forEach(function (m, i) { note(m, body * s.share[i], s.gak, s.cell); });
        s.post.forEach(function (m) { note(m, gl, s.gak, s.cell); });
      });
      // 이음과 꾸밈까지 다 풀고 마지막 소리만 조금 먼저 거둔다. 다음 박과 장구는 그대로 둔다.
      // 한 박의 9%까지 쉬되, 느린 곡과 짧은 분박·뒤꾸밈·마지막 활에는 상한을 둔다.
      for (let i = firstEvent; i < events.length; i++) {
        const e = events[i], g = e.group;
        if (!g.breath || g === events[i + 1]?.group) continue;
        const last = g.later.length ? g.later[g.later.length - 1].t : e.t;
        const span = e.t + e.dur - last;
        e.dur -= Math.min(.09, secPerBeat * .09, span * .22);
      }
      totalT = Math.max(totalT, t);
    }

    // 합주 — 모든 파트가 한 시간축에서 함께 울린다(파트가 하나면 예전과 동일).
    // 스피커(muted) 꺼진 파트는 소리에서 빠지고, 하이라이트는 활성 파트를 따라간다.
    // 장단 타점은 각(박) 격자의 일이라 파트와 무관 — 각 수가 가장 많은 파트에 얹어
    // 곡 끝까지 되풀이되게 한다.
    stashActivePart();
    const texts = parts.map(function (p, i) { return i === activePart ? melodyFull : p.melody; });
    let host = 0, hostLen = -1;
    texts.forEach(function (txt, i) {
      const n = parseMelodyOffsets(txt).length;
      if (n > hostLen) { hostLen = n; host = i; }
    });
    // **들리는 것은 보이는 것과 같다** — 총보면 합주, 파트보면 펴 놓은 그 악기만 울린다
    // (2026-08-14 사용자 요청). 화면엔 한 악기만 있는데 소리는 온 악기가 나면 무엇을 듣고
    // 있는지 알 수가 없다. 인쇄·PNG가 '보이는 그대로'인 것과 같은 규칙이다.
    // 장단은 곡에 하나뿐이라 보기와 무관하게 그대로 울린다(악보에도 늘 그려진다).
    const scoreOn = scoreViewOn();
    let voices = 0;   // 실제로 소리를 내는 파트 수 — 재생 쪽이 이 값으로 음량을 나눈다
    parts.forEach(function (p, i) {
      const inView = scoreOn || i === activePart;
      // 표식은 **보이는 악기 전부**에 — 음소거된 악기도 화면엔 있으므로 어디를 지나는지 보인다.
      let lane = null;
      if (inView) { lane = []; markLanes[scoreOn ? i : 0] = lane; }
      const opts = { part: p, index: i, sound: inView && p.muted !== true, marks: lane, janggu: i === host };
      if (!opts.sound && !opts.marks && !opts.janggu) return;   // 소리도 표식도 장단도 없으면 헛돎
      if (opts.sound) voices++;
      addPart(texts[i], opts);
    });
    return { events: events.filter(function (e) { return e.dur > 0; }), marks: markLanes,
             janggu: janggu, total: totalT, voices: voices, secPerBeat: secPerBeat };
  }
  // 시김새가 제대로 풀렸는지는 귀 말고는 볼 길이 없어 창구를 하나 낸다
  // (window.jgbShareLink·window.jgbTrack과 같은 성격의 검증용 노출).
  window.jgbAudioEvents = buildAudioEvents;

  let audioCtx = null, playTimer = null, playing = false, paused = false, playState = null;

  // ----- 출력 버스 (음량 정규화 + 소프트 클립) -----
  // 같은 위상의 사인파는 파트 수만큼 진폭이 더해진다. 악기 소리의 경우에는
  // 같은 악기끼리 먼저 묶어 보정한다. 두 방식 모두 장구와 합친 뒤 큰 봉우리만 누른다.
  const MELODY_PEAK = 0.25;   // 사인파 선율의 합에 적용하는 기준 진폭
  const SOFT_KNEE = 0.7;      // 이보다 작은 소리는 그대로 통과한다.
  const SOFT_CEILING = 0.86;  // 현을 뜯는 소리와 장구가 겹쳐도 필터를 거친 뒤의 봉우리에 여유를 둔다.

  // 소프트 클립 곡선. WaveShaper의 curve는 **입력 -1~1로 색인**되고 그 밖은 끝값에 물리므로,
  // 버스 앞에서 절반으로 줄여 넣고 곡선이 그 절반을 되돌린다 — 덕분에 원래 진폭 2.0까지
  // 다룰 수 있다. 무릎(SOFT_KNEE) 아래는 정확히 통과라 평소 소리엔 왜곡이 0이다.
  function softClipCurve(n) {
    const c = new Float32Array(n);
    const range = SOFT_CEILING - SOFT_KNEE;
    for (let i = 0; i < n; i++) {
      const x = ((i / (n - 1)) * 2 - 1) * 2;   // 버스에서 0.5배로 줄이기 전의 진폭 (-2~2)
      const a = Math.abs(x);
      const y = a <= SOFT_KNEE ? a
        : SOFT_KNEE + range * Math.tanh((a - SOFT_KNEE) / range);
      c[i] = Math.sign(x) * y;
    }
    return c;
  }

  // 모든 소리가 여기 모여 나간다 — 선율(master)도 장구도 이 버스를 지난다.
  // **destination에 직접 연결하지 말 것**: 우회하는 소리가 있으면 아무리 나눠도 그만큼 샌다.
  function makeOutBus(ctx) {
    const pre = ctx.createGain();
    pre.gain.value = 0.5;              // 곡선의 색인 범위(-1~1)에 맞춰 줄여 넣는다
    const shaper = ctx.createWaveShaper();
    shaper.curve = softClipCurve(2049);
    shaper.oversample = "4x";          // 눌리는 자리에서 생기는 에일리어싱을 줄인다
    pre.connect(shaper); shaper.connect(ctx.destination);
    return pre;
  }

  // ----- 장구 음원 -----
  // 장구는 선율의 파트 수와 무관하게 같은 세기로 최종 출력 버스에서 합친다.
  const JANGGU_GAIN = 0.5;

  // 박보다 이만큼(초) 먼저 음원을 시작한다. 겹타는 음원 맨 앞이 본 타가 아니라 앞꾸밈이라,
  // 파일 시작을 박에 맞추면 정작 귀에 박으로 들리는 본 타가 그만큼 늦게 떨어진다.
  // 기덕 0.15 = 잰 값(앞꾸밈 '기' 0초, 본 타 '덕' 0.150초 — 무음을 뗀 음원 기준).
  // 나머지 구음은 첫 소리가 곧 본 타라 당길 것이 없다.
  const JANGGU_LEAD = { "기덕": 0.15 };
  function jangguLead(name) { return JANGGU_LEAD[name] || 0; }
  // 소리는 [재생]을 눌러야 쓰이므로 js/janggu-audio.js는 index.html에서 미리 싣지 않고
  // 첫 재생 때 <script>로 불러온다(데이터 URL이라 파일 경로·CORS를 안 탄다).
  let jangguAudioReq = null;
  function loadJangguAudio() {
    if (window.JANGGU_AUDIO) return Promise.resolve(window.JANGGU_AUDIO);
    if (!jangguAudioReq) {
      jangguAudioReq = new Promise(function (res) {
        const s = document.createElement("script");
        s.src = "js/janggu-audio.js";
        s.onload = function () { res(window.JANGGU_AUDIO || null); };
        // 못 불러와도 선율 재생은 그대로 — 소리 하나 때문에 재생이 통째로 막히면 안 된다
        s.onerror = function () { jangguAudioReq = null; res(null); };
        document.head.appendChild(s);
      });
    }
    return jangguAudioReq;
  }

  // decodeAudioData는 컨텍스트의 표본율로 풀어내므로 표본율이 같을 때만 캐시를 다시 쓴다
  // (재생용 컨텍스트는 정지할 때마다 close 되고 다음 재생에 새로 만들어진다).
  let jangguBufs = null, jangguBufRate = 0;
  function decodeAudioBuf(ctx, arr) {
    return new Promise(function (res, rej) {
      // 옛 사파리는 콜백 꼴만 받고 프로미스를 안 돌려준다 — 둘 다 받아 둔다
      const p = ctx.decodeAudioData(arr, res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }
  function jangguBuffers(ctx) {
    if (jangguBufs && jangguBufRate === ctx.sampleRate) return Promise.resolve(jangguBufs);
    const data = window.JANGGU_AUDIO || {};
    const names = Object.keys(data);
    return Promise.all(names.map(function (n) {
      const uri = data[n];
      const bin = atob(uri.slice(uri.indexOf(",") + 1));
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return decodeAudioBuf(ctx, arr.buffer).catch(function () { return null; });
    })).then(function (bufs) {
      const map = {};
      names.forEach(function (n, i) { if (bufs[i]) map[n] = bufs[i]; });
      jangguBufs = map; jangguBufRate = ctx.sampleRate;
      return map;
    });
  }

  // spots = 열 번호별 { gak, cell }(그 순간 그 악기가 짚는 정간). 총보면 악기 수만큼 뜬다.
  function highlightPlay(spots) {
    playHi.forEach(function (arr) { arr.forEach(function (h) { h.style.display = "none"; }); });
    (spots || []).forEach(function (sp, pi) {
      if (!sp) return;
      const g = playGeom[pi]; const row = g && g[sp.gak]; const cg = row && row[sp.cell];
      if (!cg) return;
      const arr = playHi[cg.page]; const h = arr && arr[pi];
      if (!h) return;
      h.setAttribute("x", cg.x); h.setAttribute("y", cg.y);
      h.setAttribute("width", cg.w); h.setAttribute("height", cg.h);
      h.style.display = "";
    });
  }

  // 재생 버튼 하나가 상태에 따라 재생↔일시정지↔이어하기를 겸한다(별도 일시정지 버튼 없음)
  function updatePlayButtons() {
    // 끼워 보기면 부모(오선보 입력)의 [▶ 정간보] 버튼이 켜짐/꺼짐을 따라가게 알린다
    if (EMBED && window.parent !== window) {
      window.parent.postMessage({ type: "jgb-embed-playing", on: playing }, EMBED_TARGET);
    }
    if (!$("btnPlay")) return;
    $("btnPlayIco").textContent = (!playing || paused) ? "▶" : "⏸";
    $("btnPlayLbl").textContent = !playing ? "재생" : (paused ? "이어하기" : "일시정지");
    const from = Math.max(1, parseInt($("playFromGak") && $("playFromGak").value, 10) || 1);
    $("btnPlay").title = !playing ? (from > 1 ? from + "각부터 재생 (재생 설정에서 바꿉니다)" : "재생 (선율·장구 소리)")
                                  : (paused ? "이어 재생" : "일시정지");
    $("btnStop").disabled = !playing && !playPending;
    if (playPending) $("btnPlayLbl").textContent = "준비 중";
    $("btnPlay").disabled = !!playPending;
    if (listenSession && !playing && !playPending && listenSession.start) {
      $("btnPlay").title = listenPositionText(listenSession.start) + "부터 재생";
    }
  }

  function stopPlayback() {
    if (!playing && !audioCtx && !playPending) return;
    // 장구 음원 준비가 늦어도 정지하거나 모드를 나간 뒤에 다시 시작하지 않는다.
    if (playPending && playPending.ctx) playPending.ctx.close();
    playPending = null;
    seekDragging = false;
    playing = false; paused = false; playState = null;
    if (playTimer) { clearTimeout(playTimer); playTimer = null; }
    if (audioCtx) { audioCtx.close(); audioCtx = null; }
    if (window.jgbAudioSession) window.jgbAudioSession.end();
    playHi.forEach(function (arr) { arr.forEach(function (h) { h.style.display = "none"; }); });
    staffPlayMark(null);
    showSeekBar(false);
    if (listenSession) {
      listenSession.spot = null;
      updateListenHint();
    }
    updatePlayButtons();
  }

  // audioCtx.currentTime 기준으로 진행 상황을 갱신 — suspend() 동안은 currentTime이
  // 멈춰있으므로 일시정지해도 하이라이트가 어긋나지 않는다.
  function tick() {
    if (!playing || paused || !playState) return;
    const now = playbackPosition();
    if (playState.loop) queueLoopPasses();
    else if (now >= playState.total) { stopPlayback(); return; }
    // 열마다 '지금 지나고 있는 정간'을 하나씩 찾아 함께 짚는다(+ 오선보·진행 막대)
    showPlayPos(now);
    playTimer = setTimeout(tick, 60);
  }

  function playbackPosition() {
    const ps = playState, loop = ps.loop;
    // 첫 음을 기다리는 동안은 시작 칸에 머문다. 한 바퀴의 끝은 다음 바퀴의 첫 박이다.
    const t = Math.max(ps.t0, audioCtx.currentTime - ps.startAt);
    return loop && t >= loop.end ? loop.from + (t - loop.end) % loop.length : t;
  }

  function queueLoopPasses() {
    const loop = playState.loop, now = audioCtx.currentTime;
    // 화면 갱신 주기와 무관하게 다음 첫 박(장구 앞꾸밈 포함)을 미리 예약한다.
    // 잠자기 등으로 시계가 건너뛰었으면 이미 지난 회차는 다시 울리지 않는다.
    if (now >= loop.nextAt + loop.length) {
      loop.nextAt += Math.floor((now - loop.nextAt) / loop.length) * loop.length;
    }
    const horizon = now + Math.min(1.5, 8 * loop.length);
    while (loop.nextAt < horizon) {
      const from = loop.from + Math.max(0, now - loop.nextAt);
      loop.schedule(from, loop.nextAt - loop.from);
      loop.nextAt += loop.length;
    }
  }

  function pausePlayback() {
    if (!playing || paused) return;
    paused = true;
    if (playTimer) { clearTimeout(playTimer); playTimer = null; }
    audioCtx.suspend();
    updatePlayButtons();
  }

  function resumePlayback() {
    if (!playing || !paused) return;
    paused = false;
    audioCtx.resume();
    tick();
    updatePlayButtons();
  }

  function togglePause() {
    if (paused) resumePlayback(); else pausePlayback();
  }

  // 장구가 있으면 음원을 불러 푸는 동안 재생 시작이 한 박자 늦는다 — 그 사이 [재생]을 또
  // 눌러 두 번 시작되는 걸 막는 빗장.
  let playPending = null;

  // 직접 지정한 정간 또는 재생 설정의 시작 각(1부터) → 시작 시각(초).
  // 소리를 처음부터 짠 시간축을 그대로 두고 **어디서부터 들을지만** 고른다 — 그래서 시김새·
  // 장단·합주 셈은 한 획도 안 바뀐다. 시각은 하이라이트 표식에서 읽는다(표식은 정간마다
  // 하나씩 있고 각 수가 다른 파트가 섞여도 가장 먼저 그 각에 닿는 자리를 쓴다).
  // 그 각이 악보에 없으면(곡보다 큰 번호) 처음부터 — 아무 소리 없이 끝나는 것보다 낫다.
  function playStartTime(built, position) {
    const el = $("playFromGak");
    const gi = position ? position.gi : Math.max(1, parseInt(el && el.value, 10) || 1) - 1;
    const ci = position ? position.ci : 0;
    return playCellTime(built, gi, ci) ?? 0;
  }
  function playCellTime(built, gi, ci) {
    if (gi === 0 && ci === 0) return 0;
    let t0 = Infinity;
    (built.marks || []).forEach(function (ms) {
      if (!ms) return;
      for (let i = 0; i < ms.length; i++) {
        if (ms[i].gak === gi && ms[i].cell === ci) { t0 = Math.min(t0, ms[i].t); break; }
      }
    });
    return isFinite(t0) && t0 < (built.total || 0) ? t0 : null;
  }

  function listenLoopTimes(built) {
    const range = listenSession?.loop;
    if (!range) return null;
    const from = playCellTime(built, range.first.gi, range.first.ci);
    const last = playCellTime(built, range.last.gi, range.last.ci);
    if (from == null || last == null) return null;
    // 분박과 시김새가 있어도 한 정간은 한 박이다. 장구 잔향은 박 길이에 넣지 않는다.
    const end = Math.min(built.total, last + built.secPerBeat);
    return end > from + 1e-6 ? { from, end, length: end - from } : null;
  }

  function updatePlayingPart(index, instrument) {
    const request = playState || playPending;
    if (!request) return;
    request.built.events.forEach(function (e) { if (e.part === index) e.instrument = instrument; });
    if (instrumentSound()) refreshPlaybackSound();
  }
  let soundChange = 0;
  function refreshPlaybackSound() {
    const serial = ++soundChange;
    const ps = playState, pending = playPending;
    if (!ps && !pending) return;
    const built = (ps || pending).built;
    const ctx = ps ? audioCtx : pending.ctx;
    const hasMelody = built.events.some(e => e.freq != null);
    const voices = hasMelody && instrumentSound() ? window.jgbInstruments.prepare(ctx, built.events) : null;
    // 준비 중 악기를 바꾸면 장구는 재사용하고 마지막으로 고른 악기가 준비될 때만 시작한다.
    Promise.all([pending?.drums, voices]).then(function ([bufs]) {
      if (serial !== soundChange) return;
      if (pending) {
        if (playPending !== pending) return;
        if (!hasMelody && !built.janggu.some(h => bufs && bufs[h.name])) {
          stopPlayback();
          if (listenSession) $("listenHint").textContent = "장구 소리를 불러오지 못했습니다. 다시 시도하세요.";
          return;
        }
        playPending = null;
        startPlayback(built, ctx, bufs);
        return;
      }
      if (playState !== ps) return;
      // 음색만 바꾸는 동안에는 기존 재생 시계를 그대로 두고 두 소리를 짧게 겹친다.
      const now = playbackPosition();
      if (now < playState.total) scheduleFrom(now, true);
    });
  }

  function playMelody(position) {
    if (playing || playPending) return;
    const built = buildAudioEvents();
    const hasMelody = built.events.some(e => e.freq != null);
    if (!hasMelody && !built.janggu.length) {
      if (listenSession) $("listenHint").textContent = "재생할 소리가 없습니다. 율명이나 음소거 설정을 확인하세요.";
      return;
    }
    built.t0 = playStartTime(built, position || listenSession?.start);
    // iOS에서는 사용자가 누른 시점에 오디오 세션을 연다.
    if (window.jgbAudioSession) window.jgbAudioSession.begin();
    const useSamples = hasMelody && instrumentSound();
    if (!built.janggu.length && !useSamples) { startPlayback(built, null, null); return; }
    // 사용자 동작 안에서 먼저 열어야 iOS에서 비동기 로딩 뒤에도 재생된다.
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume().catch(function () {});
    const request = { built: built, ctx: ctx };
    playPending = request;
    // 준비 중에도 방금 선택한 자리로 시계를 맞춘다. 직전 재생의 끝 시각을 남기지 않는다.
    $("playSeekRange").max = String(built.total);
    $("playSeekRange").value = String(built.t0);
    updatePlayButtons();
    if (listenSession) $("listenHint").textContent = "재생할 소리를 준비하고 있습니다.";
    request.drums = built.janggu.length ? loadJangguAudio().then(function (data) {
      return playPending === request && data ? jangguBuffers(ctx) : null;
    }).catch(function () { return null; }) : null;
    refreshPlaybackSound();
  }

  // 음원을 다 푼 뒤의 실제 재생. ctx는 장구 음원을 풀 때 미리 만든 컨텍스트(없으면 여기서 만듦).
  // 소리를 앉히는 일은 scheduleFrom이 맡는다 — 진행 막대로 자리를 옮길 때 같은 함수를 다시 부른다.
  function startPlayback(built, ctx, bufs) {
    const events = built.events;
    track("play");
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    audioCtx = ctx;

    // 마지막 박에 친 장구는 선율이 끝난 뒤에도 울림이 남는다 — 그만큼 총 길이를 늘려
    // 컨텍스트가 닫히며 소리가 뚝 끊기지 않게 한다(하이라이트는 마지막 정간에 머문다).
    // 합주는 파트마다 이벤트가 섞여 마지막 원소가 끝이 아닐 수 있다 — built.total(가장 긴
    // 파트의 끝)을 쓰고, 이벤트 최대치와 장구 울림으로 한 번 더 받친다.
    let jangguEnd = 0;
    if (bufs) built.janggu.forEach(function (h) {
      const b = bufs[h.name];
      if (b) jangguEnd = Math.max(jangguEnd, h.t - jangguLead(h.name) + b.duration);
    });
    const evEnd = events.reduce(function (m, e) { return Math.max(m, e.t + e.dur); }, 0);
    const total = Math.max(built.total || 0, evEnd, jangguEnd);

    playing = true; paused = false;
    playState = { built: built, bufs: bufs, bus: makeOutBus(ctx), session: null,
                  startAt: 0, t0: 0, total: total, marks: built.marks };
    if (!scheduleFrom(built.t0 || 0)) return;
    updatePlayButtons();
    showSeekBar(true);
    tick();
  }

  // 시간축의 t0초부터 소리를 앉힌다. 소리는 늘 처음부터 짠 그대로이고(buildAudioEvents)
  // 시간축 0초가 놓이는 오디오 시각(origin)만 t0만큼 앞으로 당긴다 — 그러면 t0에 걸린 소리가
  // startAt에 울리고, 표식·오선보 짚기는 원래 시간축 그대로 맞는다.
  // 다시 부르면(자리 옮기기) 앞서 앉힌 소리 묶음(session)을 짧게 줄여 떼고 새 묶음을 붙인다 —
  // 이미 예약된 발진기를 하나하나 멈추지 않아도 되고, 뚝 끊기는 딸깍 소리도 안 난다.
  function scheduleFrom(t0, changeSound) {
    const ps = playState, ctx = audioCtx, built = ps.built, bufs = ps.bufs;
    const loop = listenLoopTimes(built);
    if (listenSession?.loop && !loop) {
      // 편집기에서 각 길이를 맞추기 전에도 범위 밖의 곡 전체가 재생되지는 않게 한다.
      stopPlayback();
      $("listenHint").textContent = "선택한 구간의 정간 수와 선율 길이를 확인하세요.";
      return false;
    }
    const switching = changeSound && ps.session;
    if (ps.session) {
      const old = ps.session, now = ctx.currentTime + (switching ? .022 : 0);
      old.gain.cancelScheduledValues(now);
      old.gain.setValueAtTime(old.gain.value, now);
      old.gain.linearRampToValueAtTime(0, now + 0.03);
      setTimeout(function () { try { old.disconnect(); } catch (e) { /* 이미 닫힌 컨텍스트 */ } }, 120);
    }
    const session = ctx.createGain();
    session.connect(ps.bus);   // **destination에 직접 잇지 말 것** — 출력 버스를 지나야 한다
    ps.session = session;

    // t0 바로 뒤 박에 겹타(기덕)가 있으면 그 음원은 박보다 **앞서** 시작해야 한다 — 그만큼 여유를
    // 더 두지 않으면 시작 시각이 과거가 되어 그 한 번만 앞꾸밈이 잘린 채 울린다.
    ps.loop = loop;
    if (loop && (t0 < loop.from || t0 >= loop.end)) t0 = loop.from;
    const from = loop ? loop.from : t0, end = loop ? loop.end : Infinity;
    const useInstruments = instrumentSound();
    const melody = useInstruments ? window.jgbInstruments.arrange(built.events) : built.events;
    const notes = melody.filter(e => e.freq != null && e.t < end - 1e-6 && e.t + e.dur > from + 1e-6);
    const jg = bufs ? built.janggu.filter(h => h.t >= from - 1e-6 && h.t < end - 1e-6) : [];
    const maxLead = jg.reduce(function (m, h) { return Math.max(m, jangguLead(h.name)); }, 0);
    let startAt = ctx.currentTime + .15 + maxLead;
    if (switching) {
      // 새 예약을 위해 확보한 22 ms도 악보 시간에 포함한다. 반복 끝이면 다음 회차에서 잇는다.
      startAt = Math.max(ctx.currentTime + .022, ps.startAt + ps.t0);
      t0 = startAt - ps.startAt;
      if (loop && t0 >= loop.end) t0 = loop.from + (t0 - loop.end) % loop.length;
      session.gain.setValueAtTime(0, startAt);
      session.gain.linearRampToValueAtTime(1, startAt + .024);
    }
    const origin = startAt - t0;

    const master = ctx.createGain();
    // 사인파는 같은 음을 여럿이 내면 위상이 겹치므로 소리 나는 파트 수로 나눈다.
    const voices = Math.max(1, built.voices || 1);
    // 같은 악기를 여럿 쓰면 같은 녹음이 겹친다. 동종 파트는 선형, 서로 다른 음색은 제곱합으로 맞춘다.
    if (useInstruments) {
      const byInstrument = new Map();
      for (const note of notes) {
        if (!byInstrument.has(note.ins)) byInstrument.set(note.ins, new Set());
        byInstrument.get(note.ins).add(note.part);
      }
      const power = Array.from(byInstrument.values()).reduce((sum, ids) => sum + ids.size ** 2, 0);
      master.gain.value = 1.04 / Math.sqrt(Math.max(1, power));
    } else master.gain.value = MELODY_PEAK / voices;
    master.connect(session);

    // 첫 회차만 중간에서 시작할 수 있다. 이후에는 매번 같은 구간을 같은 출력 버스에 잇는다.
    function schedulePass(begin, origin) {
      notes.forEach(function (e) {
        if (e.t + e.dur <= begin + 1e-6) return;   // 시작 자리보다 앞서 끝나는 소리
        if (useInstruments) {
          window.jgbInstruments.schedule(ctx, master, e, origin, begin, Math.min(end, built.total));
          return;
        }
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = e.freq;
        // 시작 자리에 걸쳐 있던 음(앞에서 이어지는 음)은 그 자리에서부터 울린다
        const on = origin + Math.max(e.t, begin), off = origin + Math.min(e.t + e.dur, end);
        const atk = Math.min(0.02, (off - on) * 0.3);
        const rel = Math.min(0.05, (off - on) * 0.3);
        g.gain.setValueAtTime(0, on);
        g.gain.linearRampToValueAtTime(1, on + atk);
        g.gain.setValueAtTime(1, Math.max(on + atk, off - rel));
        g.gain.linearRampToValueAtTime(0, off);
        osc.connect(g); g.connect(master);
        osc.start(on); osc.stop(off + 0.02);
      });

      // 장구 타점 — 녹음된 소리라 선율 master를 함께 타면 묻힌다(파트 수로 나뉘므로 더욱).
      // 그래서 master와 나란히, 그러나 **같은 버스로** 내보낸다 — destination에 직결하면
      // 소프트 클립을 우회해 장구만 잘린 채 울린다(음원 봉우리가 이미 0dBFS 가까이 차 있다).
      jg.forEach(function (h) {
        if (h.t < begin - 1e-6) return;
        const b = bufs[h.name];
        if (!b) return;   // 아직 음원이 없는 구음(사전에만 있는 것)은 조용히 넘어간다
        const src = ctx.createBufferSource();
        src.buffer = b;
        const g = ctx.createGain();
        g.gain.value = JANGGU_GAIN;
        src.connect(g); g.connect(session);
        // 겹타는 음원을 박보다 먼저 시작해 본 타가 박에 떨어지게 한다(JANGGU_LEAD)
        const at = origin + h.t - jangguLead(h.name);
        // 음색 전환 직전 시작된 기덕은 지나간 앞꾸밈을 되풀이하지 않는다.
        const offset = Math.max(0, ctx.currentTime - at);
        if (offset >= b.duration) return;
        src.start(at + offset, offset);
        if (at + b.duration > origin + end) {
          // 다음 첫 박을 덮지 않게 구간 끝에서 긴 잔향만 짧게 줄인다.
          g.gain.setValueAtTime(JANGGU_GAIN, Math.max(at, origin + end - 0.012));
          g.gain.linearRampToValueAtTime(0, origin + end);
          src.stop(origin + end);
        }
      });
    }
    schedulePass(t0, origin);
    if (loop) {
      loop.nextAt = origin + loop.end;
      loop.schedule = schedulePass;
      queueLoopPasses();
    }
    ps.startAt = origin; ps.t0 = t0;
    return true;
  }

  // ----- 진행 막대 (#playSeek) -----
  // 재생하는 동안만 악보 위에 서서 지난 시간 / 전체 길이 · 지금 각을 보이고, 끌어 놓으면
  // 그 자리부터 이어 듣는다(seekTo → scheduleFrom). 끄는 동안은 tick이 막대를 덮어쓰지 않는다.
  let seekDragging = false;
  function fmtPlayTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function showSeekBar(on) {
    const bar = $("playSeek");
    if (!bar) return;
    bar.hidden = !on;
    document.body.classList.toggle("play-on", !!on);
    if (on && playState) {
      $("playSeekRange").max = String(playState.total);
      $("playSeekTotal").textContent = fmtPlayTime(playState.total);
    }
  }
  // 지금 자리(시간축 초)를 악보 하이라이트·오선보·진행 막대에 함께 비춘다
  function showPlayPos(now) {
    playState.now = now;
    const spots = playState.marks.map(function (ms) {
      if (!ms) return null;
      for (let i = ms.length - 1; i >= 0; i--) if (now >= ms[i].t) return ms[i];
      return null;
    });
    highlightPlay(spots);
    // 오선보도 **같은 시계**를 본다(오선보 보기 절의 '재생 위치 짚기') — 칸이 닫혀 있거나
    // 조판기로 안 그렸으면 그 안에서 조용히 아무 일도 안 한다.
    staffPlayMark(now * 1000);
    if (!$("playSeek")) return;
    $("playSeekNow").textContent = fmtPlayTime(now);
    const sp = spots.find(function (x) { return x; });
    if (sp) {
      const pos = { gi: sp.gak, ci: sp.cell };
      const label = listenSession ? listenPositionText(pos) : (sp.gak + 1) + "각";
      if ($("playSeekGak").textContent !== label) $("playSeekGak").textContent = label;
      if (listenSession && (listenSession.spot?.gi !== pos.gi || listenSession.spot.ci !== pos.ci)) {
        listenSession.spot = pos;
        followListenPosition();
      }
    }
    if (!seekDragging) $("playSeekRange").value = String(now);
  }
  function seekTo(t) {
    if (!playing || !playState || !audioCtx) return;
    t = Math.max(0, Math.min(t, playState.total - 0.05));
    if (!scheduleFrom(t)) return;
    showPlayPos(t);   // 일시정지 중이면 tick이 안 돌므로 여기서 바로 비춘다
  }

  // 재생 모드에서만 편집 도구를 잠시 가린다. 선택과 입력 위치는 그대로 두고
  // 기존 재생 막대를 기능바에 옮겨 재생을 시작해도 악보가 밀리지 않게 한다.
  function listenPositionText(pos) { return (pos.gi + 1) + "각 · " + (pos.ci + 1) + "정간"; }
  function updateListenHint() {
    const pos = listenSession.start;
    $("listenHint").textContent = listenSession.loop
      ? "스페이스바로 선택한 구간을 다시 들을 수 있어요."
      : "정간이나 각 번호를 눌러 재생 · 드래그해서 구간 반복" +
        (pos ? " · Space로 " + listenPositionText(pos) + "부터" : "");
  }
  function enterListenMode() {
    const start = currentCellPosition();
    if (cellEditInput) commitCellEditor(false);
    closeGakNameCard();
    textSel = null; hideTextPanel();
    disarmOrnAdd(); exitOrnEditMode();
    melSelActive = false; lyDragFrom = null; melSelRectFrom = null; melSelClickPart = null;
    listenSession = { previous: cursorMode, start: start, spot: null, loop: null, drag: null };
    cursorMode = "listen";
    $("sheet").addEventListener("touchmove", holdListenDrag, { passive: false });
    document.body.classList.remove("pan-mode");
    document.body.classList.add("listen-mode");
    $("listenTools").hidden = false;
    $("listenProgress").appendChild($("playSeek"));
    updateListenHint();
    refreshCursorBtns(); refreshMelSelBtns(); updateHighlight(); updatePlayButtons();
    if (playState) showPlayPos(playState.now ?? playState.t0);
  }
  function exitListenMode() {
    if (!listenSession) return;
    cancelListenDrag();
    $("sheet").removeEventListener("touchmove", holdListenDrag);
    if (listenSession.loop) setListenLoop(null);
    cursorMode = listenSession.previous;
    listenSession = null;
    stopPlayback();
    document.body.classList.remove("listen-mode");
    document.body.classList.toggle("pan-mode", cursorMode === "pan");
    $("sheetCol").insertBefore($("playSeek"), $("sheetArea"));
    $("listenTools").hidden = true;
    applyLeftDockW();
    refreshCursorBtns(); refreshMelSelBtns(); updateHighlight(); updatePlayButtons();
  }
  function listenAt(pos) {
    const range = listenSession.loop;
    if (range && !inListenLoop(pos, range)) setListenLoop(null);
    listenSession.start = listenSession.loop?.first || pos;
    if (playPending) {
      // 음원 로딩 중 다시 누르면 마지막으로 고른 정간 한 곳에서만 시작한다.
      playPending.built.t0 = playStartTime(playPending.built, pos);
    } else if (playState) {
      seekTo(playStartTime(playState.built, pos));
      if (paused) resumePlayback();
    } else playMelody(pos);
  }
  function followListenPosition() {
    const pos = listenSession?.spot;
    if (!pos || listenSession.drag || !$("listenFollow").checked) return;
    const cg = cellGeom[pos.gi]?.[pos.ci], svg = cg && pageSvgs[cg.page];
    if (!svg) return;
    const area = $("sheetArea"), ar = area.getBoundingClientRect(), sr = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal, kx = sr.width / vb.width, ky = sr.height / vb.height;
    const x = sr.left - ar.left + (cg.x - vb.x) * kx;
    const y = sr.top - ar.top + (cg.y - vb.y) * ky;
    // 화면 안에서는 가만히 둔다. 밖으로 넘어갈 때만 다음 칸을 읽을 여백을 남긴다.
    if (x < 0 || x + cg.w * kx > area.clientWidth) area.scrollLeft += x - area.clientWidth * 0.65;
    if (y < 0 || y + cg.h * ky > area.clientHeight) area.scrollTop += y - area.clientHeight * 0.18;
  }
  $("cursorPlay").addEventListener("click", function () {
    if (listenSession) exitListenMode(); else enterListenMode();
  });
  $("listenExit").addEventListener("click", exitListenMode);
  $("listenFromStart").addEventListener("click", function () {
    if (listenSession.loop) setListenLoop(null);
    listenAt({ gi: 0, ci: 0 });
  });
  $("listenFollow").addEventListener("change", followListenPosition);
  // 재생 구간은 편집 선택과 별개다. 여러 각을 가로질러도 각 번호, 정간 순으로 잇는다.
  function compareListenCells(a, b) { return a.gi - b.gi || a.ci - b.ci; }
  function inListenLoop(pos, range) {
    return compareListenCells(range.first, pos) <= 0 && compareListenCells(pos, range.last) <= 0;
  }
  function listenHit(el) {
    const hit = el?.closest("[data-play-gak]");
    return hit ? { gi: Number(hit.dataset.playGak), ci: Number(hit.dataset.playCell) } : null;
  }
  function paintListenLoop(range) {
    // 이미 그려진 정간 위에만 표시한다. render()를 호출하면 재생과 드래그가 끊긴다.
    const selector = range ? "rect[data-play-gak]:not(.play-from-number)" : ".listen-loop-cell";
    $("sheet").querySelectorAll(selector).forEach(function (hit) {
      hit.classList.toggle("listen-loop-cell", !!range && inListenLoop(listenHit(hit), range));
    });
  }
  function setListenLoop(range) {
    listenSession.loop = range;
    paintListenLoop(range);
    $("listenLoop").hidden = !range;
    let label = "";
    if (range) {
      const { first, last } = range;
      listenSession.start = first;
      label = (first.gi + 1) + "각 " + (first.ci + 1) + "정간";
      if (compareListenCells(first, last)) {
        label += " – " + (first.gi === last.gi ? "" : (last.gi + 1) + "각 ") + (last.ci + 1) + "정간";
      }
    }
    $("listenLoopLabel").textContent = label;
    if (!playPending) updateListenHint();
    updatePlayButtons();
  }
  $("listenLoopClear").addEventListener("click", function () {
    if (!listenSession?.loop) return;
    setListenLoop(null);
    // 반복을 위해 예약한 다음 회차를 떼고 지금 듣는 자리에서 일반 재생으로 잇는다.
    if (playState) seekTo(playbackPosition());
  });

  function cancelListenDrag() {
    const drag = listenSession?.drag;
    if (!drag) return;
    listenSession.drag = null;
    if ($("sheet").hasPointerCapture(drag.id)) $("sheet").releasePointerCapture(drag.id);
    if (drag.range) paintListenLoop(listenSession.loop);
  }
  function moveListenDrag(e) {
    const drag = listenSession?.drag;
    if (!drag || drag.id !== e.pointerId) return;
    const distance = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (!drag.range && distance < 3) return;
    const area = $("sheetArea"), r = area.getBoundingClientRect();
    const x = Math.max(r.left + 2, Math.min(e.clientX, r.right - 2));
    const y = Math.max(r.top + 2, Math.min(e.clientY, r.bottom - 2));
    // 확대했거나 다음 쪽에 있는 칸도 손을 떼지 않고 고를 수 있게 한다.
    const speed = (a, v, b) => Math.round((Math.max(0, v - b + 32) - Math.max(0, a + 32 - v)) / 3);
    const dx = speed(r.left, x, r.right), dy = speed(r.top, y, r.bottom);
    cancelAnimationFrame(drag.frame);
    if (dx || dy) drag.frame = requestAnimationFrame(function () {
      if (listenSession?.drag !== drag) return;
      const left = area.scrollLeft, top = area.scrollTop;
      area.scrollBy(dx, dy);
      if (area.scrollLeft !== left || area.scrollTop !== top) moveListenDrag(e);
    });
    const target = document.elementFromPoint(x, y);
    // 각 번호는 클릭으로만 이동한다. 각 아래로 끌다 첫 정간으로 튀지 않게 한다.
    if (target?.matches(".play-from-number, .gak-num")) return;
    const to = listenHit(target);
    if (!to || (drag.range && !compareListenCells(drag.to, to))) return;
    // 같은 정간 안에서도 의도적으로 끌면 한 박만 반복할 수 있다.
    const order = compareListenCells(drag.from, to);
    if (!order && !drag.range && distance < 6) return;
    drag.to = to;
    drag.range = order <= 0 ? { first: drag.from, last: to } : { first: to, last: drag.from };
    paintListenLoop(drag.range);
  }
  // 맨 위에서 편집·파트 전환을 가로막고, 손을 뗄 때 클릭과 드래그를 구분한다.
  $("sheet").addEventListener("pointerdown", function (e) {
    if (!listenSession) return;
    e.stopPropagation();
    const from = listenHit(e.target);
    if (!from || !e.isPrimary || e.button !== 0 || listenSession.drag) return;
    listenSession.drag = { id: e.pointerId, from, x: e.clientX, y: e.clientY };
    $("sheet").setPointerCapture(e.pointerId);
  }, true);
  $("sheet").addEventListener("pointermove", moveListenDrag);
  // 일부 브라우저는 SVG 정간의 touch-action을 무시한다. 정간에서 시작한 한 손가락
  // 드래그만 붙들고, 여백 스크롤과 두 손가락 확대는 브라우저에 맡긴다.
  function holdListenDrag(e) {
    if (listenSession?.drag && e.touches.length === 1 && e.cancelable) e.preventDefault();
  }
  $("sheet").addEventListener("pointerup", function (e) {
    const drag = listenSession?.drag;
    if (!drag || drag.id !== e.pointerId) return;
    moveListenDrag(e);
    listenSession.drag = null;
    if (drag.range) {
      setListenLoop(drag.range);
      listenAt(drag.range.first);
    } else if (listenHit(document.elementFromPoint(e.clientX, e.clientY))) {
      listenAt(drag.from);
    }
  });
  ["lostpointercapture", "pointercancel"].forEach(function (name) {
    $("sheet").addEventListener(name, function (e) {
      if (listenSession?.drag?.id === e.pointerId) cancelListenDrag();
    });
  });
  ["mousedown", "dblclick"].forEach(function (eventName) {
    $("sheet").addEventListener(eventName, function (e) {
      if (listenSession) e.stopPropagation();
    }, true);
  });
  $("sheet").addEventListener("click", function (e) {
    if (!listenSession || e.detail !== 0) return;
    const pos = listenHit(e.target);
    if (pos) listenAt(pos);
  }, true);
  document.addEventListener("keydown", function (e) {
    if (!listenSession || e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
    if ([...document.querySelectorAll(".modal-overlay")].some(m => m.getClientRects().length)) return;
    e.preventDefault();
    if ($("playPop").classList.contains("on")) { $("playSettingsToggle").click(); return; }
    exitListenMode();
    $("cursorPlay").focus({ preventScroll: true });
  });

  // ---------- 보기별 레이아웃 (총보/파트보 프로필) ----------
  // 총보는 각이 파트 수만큼 넓어져 한 줄 각 수·배율·간격의 적정값이 파트보와 다르다 —
  // 그래서 레이아웃이 두 벌이다. 경계는 탭으로 긋는다(사용자 확정, 2026-08-08):
  // **레이아웃 탭(배치·크기·간격·머리단·테두리) + 종이 크기·방향 = 보기별**,
  // 문서 탭(정간 수·총 각 수·대강·제목 등 곡의 구조)·왼쪽 퀵 패널(율명·곁줄 크기) = 공유.
  // 컨트롤(DOM)은 늘 '지금 보기'의 작업 사본이고, 보기가 바뀔 때 stash/hydrate —
  // 파트 전환(stashActivePart/hydrateActivePart)과 같은 문법이다.
  const VIEW_LAYOUT_IDS = ["paperSize", "paperW", "paperH", "orientation",
    "gakPerRow", "stackCount", "stackAuto", "sizeScale", "pageFill",
    "cellSize", "gakGap", "bandGap", "header", "frame", "lyricsLane"];
  let viewLayouts = { part: null, score: null };   // null = 아직 그 보기로 안 가 봄
  let layoutView = "part";                          // 지금 컨트롤에 입혀진 프로필
  function grabViewLayout() {
    const o = {};
    VIEW_LAYOUT_IDS.forEach(function (id) {
      const el = $(id);
      o[id] = el.type === "checkbox" ? el.checked : el.value;
    });
    return o;
  }
  function putViewLayout(o) {
    VIEW_LAYOUT_IDS.forEach(function (id) {
      if (!(id in o)) return;
      const el = $(id);
      if (el.type === "checkbox") el.checked = !!o[id];
      else el.value = o[id];
    });
  }
  // render() 첫머리가 부른다 — 상단바 메뉴·파트 추가/삭제 등 어떤 길로 보기가 바뀌어도
  // 컨트롤이 제 보기의 프로필을 입고 나서 레이아웃 셈이 시작되게.
  function syncViewLayout(scoreMode) {
    const next = scoreMode ? "score" : "part";
    if (next === layoutView) return;
    viewLayouts[layoutView] = grabViewLayout();
    if (!viewLayouts[next]) {
      // 처음 가 보는 보기 — 지금 값으로 시작하되, 총보는 각이 파트 수만큼 넓어지므로
      // 한 줄 각 수를 파트 수로 나눠 첫 화면이 종이를 넘치지 않게 한다.
      const seed = grabViewLayout();
      if (next === "score") {
        const per = Math.max(1, parseInt(seed.gakPerRow, 10) || 1);
        seed.gakPerRow = String(Math.max(1, Math.round(per / Math.max(1, parts.length))));
        // 총보의 곁줄 표시는 **기본 끔**(2026-09-29 사용자 요청) — 파트마다 곁줄이 붙어 각이
        // 크게 넓어지기 때문이다. 사람이 켜면 그 값이 이 보기에 기억된다.
        seed.lyricsLane = false;
      } else {
        // 거꾸로 총보에서 문을 연 문서가 파트보로 처음 갈 때 그 '끔'을 물려받지 않게
        seed.lyricsLane = CTRL_DEFAULTS.lyricsLane;
      }
      viewLayouts[next] = seed;
    }
    putViewLayout(viewLayouts[next]);
    layoutView = next;
  }

  // ---------- 파트 (총보 성부) ----------
  // 문서 = 공유 뼈대(레이아웃 controls·장단·각 이름·자유 텍스트) + 파트 목록.
  // 파트 = 악기 하나의 내용: 선율·곁줄·정간 서식(+악기 이름·시김새 우선순위 악기).
  // 장단은 파트에 안 넣는다 — 장구 줄은 합주에 하나뿐이라 곡(공유)에 속한다.
  //
  // 전역 melodyFull·lyricsFull·cellStyles·ornInstrument는 **활성 파트의 작업 사본**이다.
  // 4천 줄이 이 전역들을 그대로 읽고 쓰므로 갈아엎지 않고, 목록과 어긋나지 않게
  // 두 함수로만 오간다: stashActivePart(사본→목록, 저장·파트 전환 직전에)와
  // hydrateActivePart(목록→사본, 불러오기·파트 전환 직후에).
  // cellStyles는 객체 참조가 같아 그 자리 수정이 목록에도 바로 닿지만, melody·lyrics는
  // 문자열이라 stash 없이는 목록이 낡는다 — **parts를 읽기 전엔 반드시 stash를 부를 것.**
  let nextPartId = 1;
  let parts = [newPart()];   // 늘 1개 이상 — 파트가 하나면 지금까지의 단독 악보와 동일
  let activePart = 0;

  // 지금이 총보인가(악기가 둘 이상 + #scoreView 켬). 정간보 그리기·오선보·레이아웃 프로필·
  // 재생이 **같은 답을 봐야** 화면과 소리와 종이가 한 가지를 가리킨다 — 이 셈을 여기 말고
  // 다른 데서 다시 적지 말 것(예전엔 같은 식이 네 군데 복사돼 있었다).
  function scoreViewOn() {
    return parts.length > 1 && !!($("scoreView") && $("scoreView").checked);
  }

  // name = 첫 줄(곡 머리)에 붙는 이름 · abbr = 둘째 줄부터 붙는 약어(비우면 생략) ·
  // instrument = 실제 악기 종류(시김새 팔레트 우선순위가 따라감) — 피날레 Score Manager처럼
  // 셋을 따로 둔다(사용자 확정, 2026-08-08).
  function newPart(name) {
    return { id: nextPartId++, name: typeof name === "string" ? name : "",
             abbr: "", instrument: "all", muted: false,
             melody: "", lyrics: "", cellStyles: {} };
  }
  // 저장분·남의 파일에서 온 파트 하나를 검증해 들인다. 꼴이 아예 아니면 null.
  function sanitizePart(p) {
    if (!p || typeof p !== "object") return null;
    return {
      id: (typeof p.id === "number" && p.id > 0) ? p.id : nextPartId++,
      name: typeof p.name === "string" ? p.name : "",
      abbr: typeof p.abbr === "string" ? p.abbr : "",
      instrument: (typeof p.instrument === "string"
        && (p.instrument === "all" || INSTRUMENT_PRIORITY[p.instrument])) ? p.instrument : "all",
      muted: p.muted === true,
      melody: normalizeGakSeparators(typeof p.melody === "string" ? p.melody : ""),
      lyrics: normalizeGakSeparators(typeof p.lyrics === "string" ? p.lyrics : ""),
      cellStyles: (p.cellStyles && typeof p.cellStyles === "object") ? p.cellStyles : {}
    };
  }
  function stashActivePart() {
    const p = parts[activePart];
    p.melody = melodyFull;
    p.lyrics = lyricsFull;
    p.cellStyles = cellStyles;
    p.instrument = ornInstrument;
  }
  function hydrateActivePart() {
    const p = parts[activePart];
    melodyFull = p.melody;
    lyricsFull = p.lyrics;
    cellStyles = p.cellStyles;
    ornInstrument = p.instrument;
  }

  // ---------- 악기 편성 목록 (총보 파트 목록, 설정 › 기본 탭 #partsList) ----------
  // 피날레 Score Manager 같은 자리 — 파트 추가·삭제·이름·악기·순서·'지금 편집할 악기'를
  // 한 목록에서. 예전엔 독립 창(#partsWin)이었는데 설정 › 기본 탭 안으로 들였다(2026-09-30
  // 사용자 확정 — 작업 중에 떠 있는 창이 이것 하나만 남아 있었다). 도로 창으로 빼지 말 것.
  // 목록 순서 = 나중 총보에서 악기 열이 서는 순서(오른쪽→왼쪽으로 읽으니 위 = 오른쪽).
  // 부르는 이름: 지은 이름 → 악기 이름 → "파트 N". 편성 목록·보기 메뉴·총보 열 이름이 같이 쓴다.
  function partLabel(p, i) {
    return (p.name || "").trim()
      || (p.instrument && p.instrument !== "all" ? p.instrument : "")
      || ("파트 " + (i + 1));
  }

  // 활성 파트의 내용을 화면(작업 사본·에디터·팔레트·악보)에 들이는 공통 절차 —
  // 파트 전환과 '활성 파트 삭제'가 같이 쓴다. hydrateActivePart와 달리 악기는
  // setOrnInstrument를 태워 숫자 단축키 번들·팔레트 정렬이 함께 갈아탄다.
  function loadActivePartIntoView() {
    const p = parts[activePart];
    melodyFull = p.melody; lyricsFull = p.lyrics; cellStyles = p.cellStyles;
    setOrnInstrument(p.instrument, { silent: true });
    // 이전 파트를 가리키던 것들 정리 — 정간 선택·시김새 선택은 그 파트의 것이었다
    clearSel(); refreshMelSelBtns();
    symSearchReturn = null;
    ornSel = null; hideOrnPanel();
    edPage = 0; edRange = null; edLyRange = null;
    reconcileMelody(); reconcileLyrics();
    refreshEditorSlices();
    if (inputMode === "editor") syncActiveFromCursor();
    render();
  }
  function switchPart(idx) {
    idx = Math.max(0, Math.min(parts.length - 1, idx | 0));
    if (idx === activePart) return;
    if (cellEditInput) commitCellEditor(false);   // 편집 중이던 정간 확정(되돌리기와 같은 순서)
    stashActivePart();
    activePart = idx;
    track("part_switch");
    loadActivePartIntoView();
    renderPartsList(); saveState();
  }
  function addPart() {
    if (cellEditInput) commitCellEditor(false);
    stashActivePart();
    parts.push(newPart());
    activePart = parts.length - 1;   // 새 악기를 바로 편집 — 추가하고 곧장 적기 시작하게
    track("part_add", { v: String(parts.length) });
    loadActivePartIntoView();
    renderPartsList(); saveState();
  }
  function removePart(i) {
    if (parts.length <= 1) return;   // 마지막 하나는 못 지운다(문서는 늘 파트 1개 이상)
    if (!confirmEditor("'" + partLabel(parts[i], i) + "' 파트를 삭제하시겠습니까? 해당 파트의 선율·곁줄·정간 서식도 삭제됩니다. ⌘/Ctrl+Z로 복원할 수 있습니다.")) return;
    if (cellEditInput) commitCellEditor(false);
    stashActivePart();
    const wasActive = (i === activePart);
    parts.splice(i, 1);
    if (i < activePart) activePart -= 1;
    else if (wasActive) activePart = Math.min(i, parts.length - 1);
    track("part_remove", { v: String(parts.length) });
    if (wasActive) loadActivePartIntoView();   // (render 포함)
    else render();                             // 총보면 그 파트의 열이 사라져야 한다
    renderPartsList(); saveState();
  }
  function movePart(i, d) {
    const j = i + d;
    if (j < 0 || j >= parts.length) return;
    stashActivePart();   // 문자열 사본(melody·lyrics)이 목록에서 낡지 않게 먼저 맞춘다
    const t = parts[i]; parts[i] = parts[j]; parts[j] = t;
    if (activePart === i) activePart = j;
    else if (activePart === j) activePart = i;
    render();            // 총보면 열 순서가 곧 그리는 순서 (render가 저장까지 겸한다)
    renderPartsList();
  }
  function renderPartsList() {
    const list = $("partsList");
    if (!list) return;
    list.innerHTML = "";
    parts.forEach(function (p, i) {
      const row = document.createElement("div");
      row.className = "tx-item part-item" + (i === activePart ? " active" : "");
      const radio = document.createElement("input");
      radio.type = "radio"; radio.name = "partActive"; radio.checked = (i === activePart);
      radio.title = "이 악기를 편집";
      radio.addEventListener("change", function () { switchPart(i); });
      const name = document.createElement("input");
      name.type = "text"; name.className = "part-name";
      name.value = p.name; name.placeholder = partLabel(p, i);
      name.title = "이름 — 총보 곡 머리(첫 줄)의 열 위와 오선보 왼쪽에 붙습니다 (비우면 악기·번호로 부릅니다)";
      name.addEventListener("change", function () { p.name = name.value.trim(); render(); });
      const abbr = document.createElement("input");
      abbr.type = "text"; abbr.className = "part-abbr";
      abbr.value = p.abbr || ""; abbr.placeholder = "약어";
      abbr.title = "약어 — 총보·오선보의 둘째 줄부터 붙습니다 (비우면 첫 줄에만 이름이 붙습니다)";
      abbr.addEventListener("change", function () { p.abbr = abbr.value.trim(); render(); });
      const inst = document.createElement("select");
      inst.className = "part-inst";
      inst.title = "파트의 재생 음색과 시김새 팔레트를 정합니다. 이름을 비우면 오선보에 이 악기 이름이 적힙니다.";
      [["all", "악기 선택"]].concat(Object.keys(INSTRUMENT_PRIORITY).map(function (k) { return [k, k]; }))
        .forEach(function (pair) {
          const o = document.createElement("option");
          o.value = pair[0]; o.textContent = pair[1]; inst.appendChild(o);
        });
      inst.value = p.instrument;
      inst.addEventListener("change", function () {
        p.instrument = inst.value;
        if (i === activePart) setOrnInstrument(inst.value);   // saveState 포함
        else { updatePlayingPart(i, inst.value); saveState(); }
        // 악기는 정간보를 안 바꾸지만 **오선보에는 이름으로 적힌다** — 여기서 안 부르면
        // 위에서 악기를 골라도 아래 오선보가 옛 이름인 채로 남는다.
        scheduleStaff();
      });
      const mute = document.createElement("button");
      mute.type = "button"; mute.className = "mel-btn part-mute";
      mute.textContent = p.muted ? "🔇" : "🔊";
      mute.title = p.muted ? "이 악기 음소거 해제"
                           : "이 악기 음소거";
      mute.addEventListener("click", function () { p.muted = !p.muted; renderPartsList(); saveState(); });
      const up = document.createElement("button");
      up.type = "button"; up.className = "mel-btn"; up.textContent = "↑"; up.title = "위로";
      up.disabled = (i === 0);
      up.addEventListener("click", function () { movePart(i, -1); });
      const down = document.createElement("button");
      down.type = "button"; down.className = "mel-btn"; down.textContent = "↓"; down.title = "아래로";
      down.disabled = (i === parts.length - 1);
      down.addEventListener("click", function () { movePart(i, 1); });
      const del = document.createElement("button");
      del.type = "button"; del.className = "tx-del"; del.textContent = "✕";
      del.title = (parts.length <= 1) ? "마지막 악기는 지울 수 없습니다" : "이 악기 삭제";
      del.disabled = (parts.length <= 1);
      del.addEventListener("click", function () { removePart(i); });
      // 한 악기 = 두 줄. 설정 사이드바(≈290px)에 칸 여덟을 한 줄로 못 세운다 —
      // 윗줄은 '누구인가'(◉·이름·삭제), 아랫줄은 '무엇을 정하나'(악기·약어·소리·순서).
      const l1 = document.createElement("div"); l1.className = "part-line";
      const l2 = document.createElement("div"); l2.className = "part-line part-sub";
      l1.appendChild(radio); l1.appendChild(name); l1.appendChild(del);
      l2.appendChild(inst); l2.appendChild(abbr);
      l2.appendChild(mute); l2.appendChild(up); l2.appendChild(down);
      row.appendChild(l1); row.appendChild(l2);
      list.appendChild(row);
    });
    updateViewMenu();   // 편성이 바뀌면 상단바 보기 메뉴(노출 여부·이름들)도 따라간다
  }
  // ---------- 보기 전환 메뉴 (상단바 #viewToggle — 총보 / 파트들) ----------
  // 악기가 둘 이상일 때만 보인다. 버튼 글씨 = 지금 보기(총보 또는 활성 파트 이름).
  // 항목을 누르면 보기와 편집 대상이 한 번에 정해진다 — 편성 목록은 편성 관리만 맡는다.
  function setScoreView(on) {
    const cb = $("scoreView");
    if (cb.checked !== on) {
      cb.checked = on;
      render();   // render 첫머리의 syncViewLayout이 보기별 레이아웃을 갈아입힌다(저장 포함)
    }
    updateViewMenu();
  }
  function updateViewMenu() {
    const box = $("viewBox");
    if (!box) return;
    const many = parts.length > 1;
    box.style.display = many ? "" : "none";
    if (!many) return;
    const scoreOn = $("scoreView").checked;
    const partName = (part, i) => part.name?.trim() || !window.JGB_LANG.en
      ? partLabel(part, i) : window.JGB_LANG.name(partLabel(part, i)).replace(/^파트 /, "Part ");
    const full = window.JGB_LANG.text("총보", "Full score");
    $("viewLbl").textContent = scoreOn ? full : partName(parts[activePart], activePart);
    const pop = $("viewPop");
    pop.innerHTML = "";
    const bt = document.createElement("button");
    bt.type = "button"; bt.textContent = full;
    bt.className = scoreOn ? "sel" : "";
    bt.addEventListener("click", function () { setScoreView(true); });
    pop.appendChild(bt);
    pop.appendChild(document.createElement("hr"));
    parts.forEach(function (p, i) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = partName(p, i);
      b.className = (!scoreOn && i === activePart) ? "sel" : "";
      b.addEventListener("click", function () {
        setScoreView(false);
        if (i !== activePart) switchPart(i);
        else updateViewMenu();
      });
      pop.appendChild(b);
    });
  }

  // 목록은 설정 › 기본 탭에 늘 펼쳐져 있다(2026-09-30 — 예전 독립 창 #partsWin을 걷었다).
  // 창을 열 때 그리던 것을 이제 처음부터 그려 둔다. 문서를 들이면 applyState가 다시 그린다.
  $("partAddBtn").addEventListener("click", addPart);
  renderPartsList();

  // ---------- 오선보 재료 만들기 ----------
  // 무엇이 울리나는 realizeMelody가 이미 다 풀어 놓았다(재생과 같은 표 = 사전의 snd).
  // 여기가 하는 일은 그것을 '서양 악보의 재료'로 바꾸는 것뿐이고, 그 재료를 **화면
  // (js/staff-view.js)과 파일(js/musicxml.js)이 나눠 쓴다** — 보이는 것과 나가는 것이
  // 다르면 보는 뜻이 없다. 음이름 적기·조표 고르기·음표꼴 같은 밑감은 js/staff-core.js에 있다.
  //   · 정간 하나 = 점4분음표(3/8). 그래서 각(=한 마디)의 박자표가 3N/8이 된다.
  //   · 각 = 마디. 마디를 넘는 음은 붙임줄로 잇는다.
  //   · 붙임 시김새 = 꾸밈음(길이를 안 먹음) · 독립 시김새 = 제 자리를 나눈 실음.
  const SC = window.JGB_STAFF_CORE;

  // 오선보의 기준음 = **정간보 쪽에 적어 둔 황 음고**(#hwangPitch, 기본 E♭=63). 황을 C로
  // 두고 쓰는 악보면 오선보도 C로 적혀야 한다 — 정간보와 오선보가 같은 곡을 가리키는데
  // 기준음이 갈리면 그건 다른 곡이다.
  // 다만 **곡 하나에 기준음은 하나**다. 이 값이 어디서 오는지를 여기 한 줄로 못 박아 두는
  // 것은, 예전처럼 조표·음이름·재생이 저마다 다른 데서 기준음을 집어 오면 어긋나기 때문.
  function staffHwang() { return parseInt($("hwangPitch").value) || 63; }

  // 조표 — 기본은 **음계의 '도'가 정하고**(js/staff-core.js의 fifthsFor) 오선보 창의 '조표'
  // 칸에서 사람이 고르면 그 값이 이긴다. 5음 음계는 임시표 없이 적을 수 있는 조표가 셋이라
  // 어느 쪽도 음정이 틀리지 않고, 채보하는 사람마다 관행이 다르다(국립국악원 교과서
  // 표준악보집은 가야금 연주곡을 아예 본청=사음으로 옮겨 ♯1개로 적는다). 그래서 자동으로
  // 정해 주되 잠그지는 않는다. **문서에 딸린 값**이라 CTRL_IDS에 있고 남에게 악보를 주면
  // 조표도 같이 간다(#staffUnit·#joPreset과 같은 성격).
  function staffFifths() {
    const pick = $("staffKey") && $("staffKey").value;
    if (pick && pick !== "auto") {
      const f = parseInt(pick, 10);
      if (f >= -7 && f <= 7) return f;
    }
    const hwangMidi = staffHwang();
    const pcs = [];
    scaleNotes().forEach(function (n) {
      const i = SCALE.indexOf(n);
      if (i >= 0) pcs.push((((hwangMidi + i) % 12) + 12) % 12);
    });
    return SC.fifthsFor(pcs);
  }

  // 박자표 — 기본은 '자동'(정간 단위가 아랫수를 정한다: 4분음표면 /4, 그 밖은 /8)이고
  // 오선보 창의 '박자표' 칸에서 사람이 고르면 그 값이 이긴다. 조표와 같은 성격의 칸이다 —
  // 자동으로 정해 주되 잠그지는 않는다.
  // **고르는 것은 아랫수뿐이고 윗수는 따라온다.** 마디 총 길이가 각의 정간 수로 이미 정해져
  // 있어서, 윗수까지 자유로 두면 마디 길이가 어긋나 악보 프로그램이 마디를 다시 짠다.
  // 그래서 같은 길이를 다른 아랫수로 다시 세는 것만 연다(20/8 ↔ 10/4 ↔ 5/2) — 20/8처럼
  // 아무도 안 쓰는 표기를 관행대로 10/4로 적을 수 있게 하려는 것이다.
  function staffTimeType() {
    const pick = $("staffTime") && $("staffTime").value;
    if (!pick || pick === "auto") return null;
    // q·dq = 아랫수를 음표로 적는 박자표(4/♩ · 4/♩.) — 셈은 staff-core의 NOTE_TYPES
    // na = 음표 자동(♩/♩.을 정간 단위가 고른다)
    return SC.NOTE_TYPES[pick] || pick === "na" ? pick : parseInt(pick, 10);
  }

  // 마디를 어디서 끊을까(#staffBar). "gak" = 각 전체가 한 마디(기본, 예전 동작) ·
  // "daegang" = **대강마다 한 마디**.
  // 정간 수를 임의로 정해 끊는 길(2정간씩·5정간씩…)은 두었다가 걷었다(2026-08-16 사용자
  // 지적) — 각을 어디서 끊을 수 있나는 취향이 아니라 **악보가 이미 답을 갖고 있다**.
  // 대강이 곧 그 각의 마디 나눔이고, 임의 등분은 3,3,3,3처럼 고르게 나뉜 각에서만 우연히
  // 맞았지 11·5나 6,4,4,6 같은 각에서는 뜻 없는 자리에서 잘렸다. **되살리지 말 것.**
  function staffBarMode() {
    const pick = $("staffBar") && $("staffBar").value;
    return pick === "daegang" ? "daegang" : "gak";
  }

  // 정간 수 n짜리 각의 대강 분절(정간 수 목록). 안 적혀 있거나 합이 안 맞으면 null.
  // 대강은 '각 번호'가 아니라 '각 길이'가 정하므로 길이만 있으면 답이 나온다.
  function dgOf(n) { return parseDaegang(daegangTextFor(n), n).groups; }

  // 각 하나를 마디들로 끊는다 — [{ beats, dg }]. dg = 그 마디의 대강 분절(빔 묶음용).
  //   각 전체: 한 마디, 대강 분절은 그 각의 것 그대로(빔은 여전히 대강으로 묶인다)
  //   대강마다: 대강 수만큼의 마디, 각 마디는 제가 곧 한 대강이라 한 덩이
  // **각의 경계는 어느 쪽이든 지킨다** — 각을 걸치는 마디는 만들지 않는다.
  function barsOfGak(n) {
    const dg = dgOf(n);
    if (staffBarMode() !== "daegang" || !dg || dg.length < 2) return [{ beats: n, dg: dg }];
    return dg.map(function (len) { return { beats: len, dg: [len] }; });
  }

  function previewUnit() {
    const pick = $("staffUnit") && $("staffUnit").value;
    return SC.JG[pick] ? pick : (defBeats() === 12 ? "eighth" : "dotted");
  }

  // '박자표'·'마디' 칸의 항목에 **실제로 나올 값**을 적어 준다 — 아랫수만 늘어놓으면(2·4·8·16)
  // 무엇을 고르는지 알 수가 없다. 기준은 표준 각을 나눈 **한 마디**이고, 길이가 다른 마디는
  // 같은 아랫수로 제 윗수를 갖는다(안 나눠떨어지는 마디만 자동으로 물러난다 — timeSig 참고).
  // 그 마디로 못 적는 아랫수는 아예 고르지 못하게 막는다.
  function updateStaffTimeOptions() {
    const unit = previewUnit();
    const beats = defBeats();
    // 표준 각을 지금 설정대로 끊었을 때의 마디들 — 두 칸이 같은 이 값을 미리보기로 쓴다.
    const bars = barsOfGak(beats);
    const sel = $("staffTime");
    if (sel) {
      // 아랫수는 마디마다가 아니라 곡에 하나이므로, 길이가 다른 마디가 섞이면 **모든 마디에서
      // 적을 수 있는** 아랫수만 고르게 한다(하나라도 안 나눠떨어지면 거기서 자동으로 물러난다).
      Array.prototype.forEach.call(sel.options, function (op) {
        if (op.value === "auto") {
          const a = SC.timeSig(unit, bars[0].beats, null);
          op.textContent = "자동 (" + SC.timeLabel(a) + (bars.length > 1 ? " …" : "") + ")";
          return;
        }
        if (op.value === "na") {
          // 마디마다 ♩·♩.을 고르고 못 세면 숫자로 물러나므로 막을 일이 없다
          const labels = [];
          bars.forEach(function (b) {
            const l = SC.timeLabel(SC.timeSig(unit, b.beats, "na"));
            if (labels.indexOf(l) < 0) labels.push(l);
          });
          op.textContent = "음표 자동 (" + labels[0] + (bars.length > 1 ? " …" : "") + ")";
          return;
        }
        const note = SC.NOTE_TYPES[op.value];
        const d = note ? op.value : parseInt(op.value, 10);
        const low = note ? (note.dot ? "♩." : "♩") : op.value;
        const tops = bars.map(function (b) { return SC.timeTop(unit, b.beats, d); });
        const okAll = tops.every(function (t) { return t != null; });
        op.textContent = okAll ? tops[0] + "/" + low + (bars.length > 1 ? " …" : "")
                               : "─/" + low + " (안 맞음)";
        op.disabled = !okAll;
      });
    }
    // '마디' 칸 — 끊은 결과 박자표가 무엇이 되는지 적는다(길이가 여럿이면 · 로 잇는다).
    const bar = $("staffBar");
    if (!bar) return;
    const type = staffTimeType();
    const sigOf = function (n) { return SC.timeLabel(SC.timeSig(unit, n, type)); };
    const dg = dgOf(beats);
    const sigs = (dg || [beats]).map(sigOf);
    // 같은 박자표가 이어지면 한 번만 적고 개수를 붙인다 — 3,3,3,3이 '3/8·3/8·3/8·3/8'이면 길다
    const brief = [];
    sigs.forEach(function (s) {
      const last = brief[brief.length - 1];
      if (last && last.s === s) last.n++;
      else brief.push({ s: s, n: 1 });
    });
    Array.prototype.forEach.call(bar.options, function (op) {
      if (op.value === "daegang") {
        op.textContent = "대강마다 (" +
          brief.map(function (b) { return b.s + (b.n > 1 ? "×" + b.n : ""); }).join(" · ") + ")";
        op.disabled = !dg || dg.length < 2;   // 대강이 없거나 하나뿐이면 각 전체와 같은 말이다
      } else {
        op.textContent = "각 전체 (" + sigOf(beats) + ")";
      }
    });
  }

  // 한 줄에 몇 마디를 놓을까(#staffPerLine). 기본 '자동'은 폭이 닿는 데까지 채우는 것이라
  // 마디 길이가 들쭉날쭉한 곡에서는 줄마다 마디 수가 달라진다 — 각이 곧 장단이므로 줄을
  // 고르게 끊어 읽고 싶을 때가 있어 연 칸이다(정간보의 '한 줄 각 수'와 같은 마음).
  // **줄을 우리가 세지 않는다** — 악보에 `<print new-system="yes"/>`로 적어 두고 조판기가
  // 접는다(js/musicxml.js). 그래서 화면·인쇄·MusicXML 파일이 저절로 같은 줄 나눔을 갖는다.
  function staffPerLine() {
    const pick = $("staffPerLine") && $("staffPerLine").value;
    const n = pick && pick !== "auto" ? parseInt(pick, 10) : 0;
    return n > 0 ? n : 0;
  }

  // 각 gakN개짜리 곡의 **마디 계획**. 선율과 장구가 같은 마디에 서야 하므로 셈은 한 곳에만
  // 둔다 — 어느 한쪽에 다시 적으면 '대강마다'로 끊었을 때 장단만 딴 자리에서 갈린다.
  //   measBeats = 마디마다의 정간 수 · measDg = 그 마디의 대강 분절(빔 묶음용)
  //   gakMeasStart = 각 번호 → 첫 마디 번호(끝 보초 포함 — 인쇄가 각 범위를 마디 범위로 옮긴다)
  function measurePlan(gakN) {
    const measBeats = [], measDg = [], gakMeasStart = [];
    for (let g = 0; g < gakN; g++) {
      gakMeasStart.push(measBeats.length);
      barsOfGak(beatsAt(g)).forEach(function (b) { measBeats.push(b.beats); measDg.push(b.dg); });
    }
    gakMeasStart.push(measBeats.length);   // 끝 보초 — 마지막 각의 끝을 집을 수 있게
    return { measBeats: measBeats, measDg: measDg, gakMeasStart: gakMeasStart };
  }

  // 선율 하나 → 오선보 재료 하나.
  //   { name, abbr, fifths, clef, beats, bpm, measLen, measures: [[음표…]] }
  //   음표 = { midi, rest, units, graces, afters, tieStart, tieStop, breath? }  (units는 SC.DIV 기준)
  function staffScoreOf(melodyText, meta) {
    const hwangMidi = staffHwang();   // 곡 하나에 기준음 하나 (위 주석)
    const beats = Math.max(1, parseInt($("beats").value) || 1);
    const bpm = Math.max(1, parseInt($("tempoBpm").value) || 60);
    const fifths = staffFifths();
    // 정간 하나를 무엇으로 볼지(점4분음표·4분음표·8분음표) — 문서에 딸린 값이다(조 프리셋과
    // 같은 성격이라 CTRL_IDS에 있고, 남에게 악보를 주면 같이 간다). 화면 배율처럼 '이
    // 브라우저의 보기 방식'이 아니라 '이 악보를 어떻게 읽나'라서.
    // 무엇이 있나는 SC.JG가 정한다 — 여기서 이름을 다시 세면 새 단위를 늘릴 때 어긋난다.
    // '자동'은 **각의 정간 수**가 정한다: 12정간이면 8분음표(12/8), 그 밖은 점4분음표.
    // 12정간을 점4분음표로 보면 36/8이 되어 한 마디가 서양 악보에서 터무니없이 길다
    // (2026-08-14 사용자 확정). 취타·여민락처럼 12정간 각이 흔해 기본값으로 둘 값어치가 있다.
    // 고른 값은 문서에 딸려 가므로, 예전에 저장한 문서는 거기 적힌 값 그대로 열린다.
    const pick = $("staffUnit") && $("staffUnit").value;
    const unit = SC.JG[pick] ? pick : (beats === 12 ? "eighth" : "dotted");
    const jg = SC.JG[unit];
    // 박자표 아랫수 — 기본은 자동(정간 단위가 정한다)이고 오선보 창의 '박자표' 칸에서 고르면
    // 그 값이 이긴다(#staffKey와 같은 성격이라 CTRL_IDS의 문서 값이다). **마디 총 길이는 안
    // 바뀐다** — 같은 길이를 다른 아랫수로 다시 셀 뿐이라(20/8 ↔ 10/4 ↔ 5/2) 음도 마디도
    // 그대로고 적는 방식만 달라진다. 셈은 staff-core의 timeSig 한 곳(위 주석 참고).
    const timeType = staffTimeType();
    // 각 하나가 한 마디인데 **각마다 정간 수가 다를 수 있으므로** 마디 길이도 마디마다다.
    // 정간 하나는 위 ①에서 늘 딱 jg가 되게 다듬으므로, 각의 총 길이 = 그 각의 정간 수 × jg다.
    // **각 하나가 늘 한 마디인 것은 아니다**(#staffBar). 기본은 각 전체가 한 마디지만,
    // '대강마다'로 두면 각을 대강 분절대로 끊어 여러 마디로 나눈다 — 대강 3,3,3,3이면
    // 3/8 마디 넷, 11·5면 33/8 + 15/8, 6,4,4,6이면 18/8 + 12/8 + 12/8 + 18/8이 된다.
    // 각의 경계는 그대로 지켜지고(각을 걸치는 마디는 없다) 그 안이 나뉠 뿐이라, 각 = 장단
    // 한 주기라는 뼈대는 안 흔들린다. 어디서 끊을지는 **악보가 이미 답을 갖고 있다**(barsOfGak).
    // measDg = 그 마디의 대강 분절(빔 묶음용) · gakMeasStart = 각 번호 → 첫 마디 번호
    // (인쇄가 각 범위를 마디 범위로 옮길 때 쓴다. 끝 보초 포함).
    const gakN = parseMelodyOffsets(melodyText != null ? melodyText : melodyFull).length;
    const plan = measurePlan(gakN);
    const measBeats = plan.measBeats, measDg = plan.measDg, gakMeasStart = plan.gakMeasStart;
    const capAt = function (i) { return (measBeats[i] || beats) * jg; };

    // ① 자리 길이를 정수 단위로. 나눠떨어지지 않는 분박(11등분 등)에서 생기는 반올림
    //    오차는 그 정간의 마지막 자리에서 걷어, 정간 하나가 늘 딱 jg가 되게 한다 —
    //    안 그러면 오차가 쌓여 뒤쪽 마디부터 마디 길이가 어긋난다.
    const slots = realizeMelody(hwangMidi, melodyText);
    // 곁줄 가사·기호 — **어느 음에 무엇이 붙나는 staff-core의 placeLyrics 한 곳이 정한다**
    // (괄호 없는 한글 음절 = 음표 아래 가사 · 사전에 있는 괄호 토큰 = 음표 위 기호 · 그 행에서
    // 시작하는 실음에 · 음이 없는 자리의 것은 같은 각의 다음 실음으로). 여기서는 곁줄 원문을
    // 칸 글자로 펴서 넘기기만 한다.
    // 곁줄이 비어 있으면 아무것도 안 붙어 MusicXML이 예전과 한 글자도 같다.
    const lyText = meta && meta.lyrics;
    const slotLyric = (lyText && lyText.replace(/[|\s]/g, ""))
      ? SC.placeLyrics(slots, parseMelodyOffsets(lyText).map(function (g) {
          return g.map(function (c) { return c.text; });
        }))
      : null;
    let cellSum = 0;
    slots.forEach(function (s, i) {
      s.units = Math.max(1, Math.round(s.dur * jg));
      cellSum += s.units;
      const next = slots[i + 1];
      if (!next || next.cell !== s.cell || next.gak !== s.gak) {
        s.units = Math.max(1, s.units + jg - cellSum);
        cellSum = 0;
      }
    });

    // ② 자리 → 음표. 'hold'(빈 정간·이음·소리 없는 기호)는 새 음이 아니라 앞 음이 이어지는
    //    것이므로 앞 음의 길이에 더한다(재생의 extend와 같은 규칙). 이을 앞 음이 없으면 쉼표.
    //    cell(어느 정간에서 났나)은 musicxml.js가 셋잇단 묶음의 경계로 쓴다 — 같은 정간에서
    //    난 잇단 음들만 한 괄호(숫자 3)로 묶여야 해서.
    //    음표로 안 바뀌는 시김새(사전에 snd가 없는 것 — 흘림표·미는표·요성표…)는 곁줄 기호와
    //    같은 marks로 음표 위에 싣는다(무엇이 대상인가는 staff-core ornMarks 한 곳). 자리는:
    //    · 붙임 시김새 → 제가 붙은 본음(그 자리의 첫 음). 곁줄 기호보다 앞에 나란히 선다.
    //    · 소리 없는 칸 시김새(hold — 새 음 없이 앞 음을 잇는 자리) → 그 시각에 울리는 음.
    //      앞 음 머리에서 몇 단위 뒤인지(marksAt.off)만 적어 두고, 마디·붙임줄로 갈린 조각
    //      가운데 어느 머리 위에 설지는 나중에 staff-core marksIn이 고른다. **기호 때문에 음을
    //      가르지 않는다** — 음 길이·마디 합계는 기호가 없을 때와 똑같아야 한다.
    //    · 쉼표 자리(이을 앞 음이 없거나 각이 바뀌어 끊긴 자리)의 기호는 버린다 — 떨거나 꺾을
    //      소리가 없다.
    //    숨표(slot.breath — 해당 분박 마지막 자리에 달린 표시)는 **그 자리를 다 거친 뒤 울리고
    //    있는 음표**에 단다: 마지막 자리가 새 음이면 그 마지막 음(독립 시김새가 가른 음이면 끝 음),
    //    이음·빈 자리면 그것이 잇는 앞 음. 그 음이 다음 정간으로 더 이어져도 표시는 그 음을 따라가
    //    ③·writeAs가 가른 **붙임줄의 마지막 조각**에 선다. 쉼표로 끝나는 정간의 숨표는 버린다
    //    (이미 소리가 끊겨 있다). 음 길이·마디 합계는 안 바뀐다.
    const notes = [];
    let prev = null;
    slots.forEach(function (s, si) {
      placeSlot(s, si);
      if (s.breath && prev) prev.breath = true;
    });
    function placeSlot(s, si) {
      const cellKey = s.gak + ":" + s.cell;
      const orn = SC.ornMarks(s.syms);
      if (s.kind !== "note") {
        if (s.kind === "hold" && prev) {
          if (orn.length) (prev.marksAt = prev.marksAt || []).push({ off: prev.units, marks: orn });
          prev.units += s.units;
          return;
        }
        notes.push({ rest: true, units: s.units, cell: cellKey });
        prev = null;
        return;
      }
      // 길이 비(share)대로 나눈다 — 누적해 반올림해야 합이 s.units에서 안 어긋난다
      let acc = 0, given = 0;
      s.seq.forEach(function (m, i) {
        acc += s.share[i];
        const upto = i === s.seq.length - 1 ? s.units : Math.round(s.units * acc);
        const each = upto - given; given = upto;
        prev = { midi: m, units: each, grace: i === 0 ? s.pre : [], after: [], cell: cellKey };
        // 가사·기호는 그 자리의 **첫 음**에만 — 뒤 음들은 독립 시김새가 가른 같은 음절의 가락이다
        if (i === 0 && slotLyric && slotLyric[si]) {
          if (slotLyric[si].lyric) prev.lyric = slotLyric[si].lyric;
          if (slotLyric[si].marks) prev.marks = slotLyric[si].marks;
        }
        // 시김새 기호는 곁줄 기호보다 앞에(정간 안의 것이 먼저) — 한 음에 둘이면 나란히
        if (i === 0 && orn.length) prev.marks = orn.concat(prev.marks || []);
        notes.push(prev);
      });
      if (s.post.length) prev.after = s.post;
    }

    // ③ 마디(=각)에 채워 넣기. 마디를 넘는 음은 잘라 붙임줄로 잇는다.
    const measures = [];
    let cur = null, filled = 0, measLen = capAt(0);
    function newMeasure() { cur = []; measures.push(cur); filled = 0; measLen = capAt(measures.length - 1); }
    newMeasure();
    notes.forEach(function (n) {
      let left = Math.round(n.units);
      if (left <= 0) return;   // 너무 잘게 쪼개져 길이가 0이 된 자리는 적을 수 없다
      let first = true;
      while (left > 0) {
        if (filled >= measLen) newMeasure();
        const take = Math.min(left, measLen - filled);
        const pos = n.units - left;   // 이 조각이 그 음 머리에서 몇 단위 뒤에 서나
        const late = SC.marksIn(n.marksAt, pos, pos + take);
        const piece = {
          midi: n.midi, rest: n.rest, units: take, cell: n.cell,
          // 꾸밈은 앞쪽은 첫 조각에, 뒤쪽은 마지막 조각에만 붙는다
          graces: first ? (n.grace || []) : [],
          afters: (left - take <= 0) ? (n.after || []) : [],
          tieStart: left - take > 0, tieStop: !first
        };
        if (first && n.lyric) piece.lyric = n.lyric;   // 붙임줄로 이은 뒤 조각에는 안 붙인다
        if (n.breath && left - take <= 0) piece.breath = true;   // 숨표는 붙임줄의 마지막 조각에
        if (first && n.marks) piece.marks = n.marks;
        // 칸 시김새가 남긴 뒤늦은 기호 — 이 조각 머리에 서는 것은 marks로, 조각 안 뒤쪽 것은
        // marksAt으로 넘겨 musicxml.js가 writeAs 조각에서 다시 고르게 한다(같은 marksIn).
        if (late.at0.length) piece.marks = (piece.marks || []).concat(late.at0);
        if (late.rest.length) piece.marksAt = late.rest;
        cur.push(piece);
        filled += take; left -= take; first = false;
      }
    });
    // 마지막 마디의 남는 자리는 쉼표로 메운다(마디가 짧으면 악보 프로그램이 경고한다)
    if (cur.length && filled < measLen) {
      cur.push({ rest: true, units: measLen - filled, graces: [], afters: [] });
    }

    // 자리표는 **악기가 정해 놓았으면 그것, 아니면 음역을 보고** 고른다 — 거문고는 관행이
    // 낮은음자리표로 굳어 있어 곡의 음역과 무관하게 그리로 가고(staff-core의 CLEF_INST),
    // 그 밖의 악기와 악기를 안 고른 악보는 덧줄이 적은 쪽으로 간다. 낮은 음만으로 된 곡을
    // 높은음자리표에 얹으면 덧줄만 잔뜩 생겨 읽을 수가 없어서다.
    // 셈은 staff-core에 있다(꾸밈음까지 함께 세어야 하므로 실제로 그려질 음을 다 넘긴다).
    const dias = [];
    notes.forEach(function (n) {
      if (n.rest) return;
      dias.push(SC.pitchAt(n.midi, fifths).dia);
      (n.graces || []).forEach(function (m) { dias.push(SC.pitchAt(m, fifths).dia); });
      (n.afters || []).forEach(function (m) { dias.push(SC.pitchAt(m, fifths).dia); });
    });
    const clef = SC.pickClef(dias, meta && meta.instrument);

    // 대강 분절을 함께 실어 보낸다 — 정간을 8분음표로 보면 정간 하나가 한 박이 아니라서
    // 오선보의 빔이 대강으로 묶여야 한다(js/staff-view.js '빔 묶음' 참고). 비어 있으면 null.
    const daegang = parseDaegang(daegangTextFor(beats), beats).groups;

    // beats = 기본 각의 정간 수 · measBeats = 마디마다의 정간 수(각을 안 나누면 곧 각 길이).
    // 길이가 다 같으면 measBeats가 전부 같은 값이라 예전과 똑같이 그려진다.
    return { name: (meta && meta.name) || "", abbr: (meta && meta.abbr) || "",
             fifths: fifths, clef: clef, beats: beats, measBeats: measBeats, bpm: bpm,
             measDg: measDg, gakMeasStart: gakMeasStart,
             unit: unit, jg: jg, timeType: timeType, perLine: staffPerLine(),
             daegang: daegang, measures: measures };
  }

  // 오선보가 무엇을 보여줄까는 **정간보의 '총보' 체크(#scoreView)를 그대로 따른다** —
  // 켜져 있으면 모든 악기를, 아니면 지금 편집 중인 악기만. 둘이 늘 같은 것을 보여야
  // 나란히 놓고 견줄 수 있다(그러라고 아래에 붙여 둔 창이다).
  function buildStaffScores() {
    stashActivePart();   // parts[]를 읽기 전엔 반드시 — melody는 문자열이라 사본이 낡는다
    const all = scoreViewOn();
    const idx = all ? parts.map(function (p, i) { return i; }) : [activePart];
    const out = idx.map(function (i) {
      const p = parts[i];
      // 오선보에 적을 이름 — 이름을 안 적고 **악기만 고른 경우에도** 그 악기가 보여야 한다
      // (위에서 고른 것과 아래 오선보가 같은 것을 가리켜야 하므로). 총보는 열을 가려야 하니
      // partLabel의 '파트 N'까지 쓰지만, 악기 하나짜리 파트보는 이름도 악기도 없으면 빈
      // 채로 둔다 — 거기 '파트 1'이라 적히면 알려 주는 것 없이 자리만 먹는다.
      const named = (p.name || "").trim()
        || (p.instrument && p.instrument !== "all" ? p.instrument : "");
      // 가사는 파트마다 제 곁줄에서 — 곁줄 자리를 보이나(#lyricsLane)와는 무관하다. 그건
      // 정간보 종이의 자리 문제이고 오선보·파일은 곡 자체를 담는다(장구 범례와 같은 셈).
      return staffScoreOf(i === activePart ? melodyFull : p.melody,
                          { name: all ? partLabel(p, i) : named, abbr: p.abbr,
                            instrument: p.instrument,
                            lyrics: i === activePart ? lyricsFull : p.lyrics });
    });
    // 장구는 **맨 아래**에 선다(2026-10-05 사용자 확정) — 관현악 총보에서 타악을 선율 악기
    // 아래에 두는 관행대로, 선율 파트들이 위에서 이어지고 장단은 그 밑을 받친다.
    // 빠르기 표시는 맨 위 보표(첫 선율 악기)에 붙는다(musicxml.js는 pi===0에 적는다).
    // '첫 마디만'(기본)은 여기 안 든다 — 그건 악보의 성부가 아니라 악보 앞에 붙는 안내라,
    // 따로 조판해 위에 얹는다(staffDraw·staffOnlyPages).
    if (jangguStaffOn() && jangguStaffMode() === "part") {
      const jgs = jangguPartScore();
      if (jgs) out.push(jgs);
    }
    return out;
  }

  // ---------- 장구 오선보 (1선보) ----------
  // 장단은 곡에 **한 각짜리 패턴 하나**뿐이고 악보에도 첫 각 옆에 한 번만 그린다. 오선보로
  // 옮길 때 갈림길이 생기는 까닭이 그것이다 — 오선보의 파트는 곡 전체 길이를 가져야 하므로.
  //   첫 마디만(기본) — 장단 한 각을 **별도로 한 마디** 조판해 악보 위에 얹는다. 정간보가
  //     한 번만 그리는 것과 그림이 같고, 각 길이가 들쭉날쭉한 곡·'대강마다' 마디 나눔에
  //     휘둘리지 않는다. 인쇄는 **첫 쪽에만**(2026-08-21 사용자 확정).
  //   파트로 반복 — 진짜 성부로 맨 아래에 두고 각마다 되풀이한다. 합주 총보를 뮤즈스코어로
  //     넘길 때 쓴다. 각 길이가 표준과 다른 각에서는 패턴이 그 길이만큼만 실리고 남는
  //     자리는 쉼표가 된다(재생이 각마다 같은 칸을 얹는 것과 같은 규칙).
  // **총보든 파트보든 나온다**(2026-08-21 사용자 확정) — 장단은 곡에 하나뿐이라 정간보에도
  // 늘 그려지고 재생에서도 보기와 무관하게 울린다. 그 규칙을 오선보만 뒤집을 까닭이 없다.
  function jangguStaffMode() {
    const v = $("staffJanggu") && $("staffJanggu").value;
    return (v === "off" || v === "part") ? v : "legend";
  }
  // 오선보에 장구를 그릴 조건 — jangguSoundOn(재생)과 같은 꼴이되 재생 설정 대신 이 칸을 본다.
  function jangguStaffOn() {
    return jangguStaffMode() !== "off"
      && !!($("wantJangdan") && $("wantJangdan").checked)
      && !!($("jangdan").value || "").trim();
  }

  // 장단 줄 → 오선보 재료 하나. **선율과 같은 그릇**이라 조판·인쇄·나란히가 그대로 받는다.
  // 다른 것은 셋뿐: perc(1선보라는 표) · lanes(성부 둘 — 채편 위 / 북편 아래) · 음높이 없음.
  //   gakLens = 각마다의 정간 수. 범례면 [defBeats()] 하나, 파트면 곡의 각 길이 전부.
  // 타점의 길이는 **다음 타점까지, 길어도 한 박까지**다. 북은 끌리지 않으므로 타점 뒤를
  // 얼마나 잡아 두느냐는 관행의 문제인데, 한 박을 넘겨 잡으면 음표꼴이 없는 길이가 나와
  // 붙임줄로 갈린다(12정간 각의 궁 하나가 '온음표 ⌒ 8분음표'가 됐다) — 북 한 번을 붙임줄로
  // 잇는 악보는 없다. **무엇이 한 박인가는 SC.beatGroups 한 곳**이 답한다: 정간이
  // 점4분음표·4분음표면 정간 하나, 8분음표면 대강 하나. 그래서 12/8 장단이 대강마다
  // 점4분음표로 적히고 남는 자리는 쉼표가 된다 — 실제 장단 오선 표기의 모습이다.
  // 마디도 넘기지 않는다(각·마디가 바뀌면 거기서 끊고 새 쉼표로 시작한다).
  function jangguScoreOf(gakLens) {
    const jd = parseMelodyOffsets($("jangdan").value)[0] || [];
    if (!jd.length || !gakLens.length) return null;
    const beats = defBeats();
    // 정간 단위·박자표·줄 나눔은 선율과 **같은 값**이라야 마디가 나란히 선다
    const pick = $("staffUnit") && $("staffUnit").value;
    const unit = SC.JG[pick] ? pick : (beats === 12 ? "eighth" : "dotted");
    const jg = SC.JG[unit];

    // 각 하나의 타점 — 정간 c의 분박 i번째가 c*jg + jg*i/분박수 자리에 선다(선율과 같은 규칙).
    // 이음(-)과 모르는 글자는 **새로 치지 않는다** — 앞 타점이 그만큼 길어질 뿐이다.
    function strikesOfGak(n) {
      const up = [], down = [];
      for (let c = 0; c < n; c++) {
        const cell = jd[c];
        const rows = cell ? cell.text.split(/\s+/).filter(Boolean) : [];
        for (let i = 0; i < rows.length; i++) {
          const k = SC.JANGGU[stripSymBracket(rows[i])];
          if (!k) continue;
          const hit = { at: c * jg + Math.round(jg * i / rows.length),
                        grace: k.grace || 0, trem: k.trem || 0 };
          if (k.up) up.push(hit);
          if (k.down) down.push(hit);
        }
      }
      return [up, down];
    }

    // 그 각에서 **한 박이 끝나는 자리**들(단위 값). 타점을 여기서 끊는다 — 위 주석 참고.
    function beatEnds(n) {
      const grp = SC.beatGroups(unit, n, dgOf(n));
      const ends = [];
      for (let c = 1; c < n; c++) if (grp[c] !== grp[c - 1]) ends.push(c * jg);
      ends.push(n * jg);
      return ends;
    }

    // 타점들 → 그 각의 마디별 음표 목록. 타점 앞뒤의 빈 자리는 쉼표로 메운다.
    function laneMeasures(hits, bars, ends) {
      const out = [];
      let at0 = 0;
      bars.forEach(function (b) {
        const end = at0 + b.beats * jg;
        const inside = hits.filter(function (h) { return h.at >= at0 && h.at < end; });
        const notes = [];
        let at = at0;
        inside.forEach(function (h, i) {
          if (h.at > at) notes.push({ rest: true, units: h.at - at, graces: [], afters: [] });
          // 다음 타점 · 이 박의 끝 · 마디의 끝 가운데 **가장 이른 것**까지가 이 타점의 길이다
          const beatEnd = ends.filter(function (e) { return e > h.at; })[0];
          const nx = Math.min(inside[i + 1] ? inside[i + 1].at : end,
                              beatEnd != null ? beatEnd : end, end);
          notes.push({ perc: true, units: nx - h.at, trem: h.trem, afters: [],
                       // 겹채(기덕)의 앞꾸밈 — 음높이가 없으므로 알맹이는 null이고 개수만 뜻이 있다
                       graces: h.grace ? new Array(h.grace).fill(null) : [] });
          at = nx;
        });
        if (at < end) notes.push({ rest: true, units: end - at, graces: [], afters: [] });
        out.push(notes);
        at0 = end;
      });
      return out;
    }

    const measBeats = [], measDg = [], gakMeasStart = [];
    const lanes = [[], []];
    let struck = 0;
    gakLens.forEach(function (n) {
      gakMeasStart.push(measBeats.length);
      const bars = barsOfGak(n);
      bars.forEach(function (b) { measBeats.push(b.beats); measDg.push(b.dg); });
      const hits = strikesOfGak(n), ends = beatEnds(n);
      struck += hits[0].length + hits[1].length;
      laneMeasures(hits[0], bars, ends).forEach(function (mm) { lanes[0].push(mm); });
      laneMeasures(hits[1], bars, ends).forEach(function (mm) { lanes[1].push(mm); });
    });
    gakMeasStart.push(measBeats.length);
    if (!struck) return null;   // 적힌 것이 이음뿐 — 그릴 것이 없다

    return { perc: true, name: "장구", abbr: "장구", fifths: 0, clef: "G",
             beats: beats, measBeats: measBeats, measDg: measDg, gakMeasStart: gakMeasStart,
             bpm: Math.max(1, parseInt($("tempoBpm").value) || 60),
             unit: unit, jg: jg, timeType: staffTimeType(), perLine: staffPerLine(),
             daegang: parseDaegang(daegangTextFor(beats), beats).groups,
             // measures = 채편(위 성부). musicxml.js가 마디를 여기서 세고 북편은 lanes[1]에서
             // 가져간다 — 쪽마다 자르는 인쇄가 measures만 자르면 안 되는 까닭이 그것이다.
             lanes: lanes, measures: lanes[0] };
  }

  // 곡 전체를 덮는 장구 파트('파트로 반복' 모드). 각 수는 **가장 긴 파트**에 맞춘다 —
  // 장단은 곡의 뼈대라 어느 악기가 먼저 끝나든 끝까지 간다.
  function jangguPartScore() {
    stashActivePart();
    const gakN = parts.reduce(function (m, p, i) {
      const t = i === activePart ? melodyFull : p.melody;
      return Math.max(m, parseMelodyOffsets(t).length);
    }, 1);
    const lens = [];
    for (let g = 0; g < gakN; g++) lens.push(beatsAt(g));
    return jangguScoreOf(lens);
  }

  // 범례 한 마디 — 장단은 늘 표준 정간 수라 각 길이 예외에 안 휘둘린다('각별 정간 수' 절).
  // 빠르기는 안 적는다(noTempo) — 바로 아래 본 악보에 같은 말이 붙어 있다.
  function jangguLegendScore() {
    const sc = jangguScoreOf([defBeats()]);
    if (sc) sc.noTempo = true;
    return sc;
  }

  function buildMusicXml() {
    const scores = buildStaffScores();
    // '첫 마디만'이어도 **파일에는 곡 전체로 싣는다.** 범례는 종이에 몇 번 그릴까 하는
    // 조판의 문제지만, MusicXML은 조판이 아니라 **곡 자체**를 담는 형식이고 장단은 실제로
    // 곡 내내 친다. 한 마디만 넣으면 뮤즈스코어에서 '장단이 첫 각에만 있는 곡'이 되어
    // 사실과 달라진다 — 범례가 하는 말('이 장단이 되풀이된다')을 파일은 되풀이해 적는 것으로
    // 옮긴다. 화면과 다른 것이 아니라 같은 말의 다른 적기다.
    if (jangguStaffOn() && jangguStaffMode() === "legend") {
      const jgs = jangguPartScore();
      if (jgs) scores.push(jgs);
    }
    return window.JGB_MUSICXML.build(scores,
      { title: $("title").value, subtitle: $("subtitle").value });
  }

  function exportMusicXml() {
    track("export_musicxml");
    const blob = new Blob([buildMusicXml()], { type: "application/vnd.recordare.musicxml+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (($("title").value || "").trim() || "정간보") + ".musicxml";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  // MEI 내보내기 — **조판기가 이미 안에서 MusicXML을 MEI로 바꿔** 그리고 있으므로
  // (오선보 보기 절 참고: Verovio에 MusicXML을 그대로 먹인다), 그 결과를 `getMEI()`로
  // 되받아 적기만 하면 된다. 옮겨 적는 셈이 한 벌도 새로 안 생긴다 —
  // **musicxml.js 옆에 MEI 생성기를 따로 만들지 말 것.**
  // 실측(늴리리야, Verovio 6.2): MusicXML 42,980자 → MEI 35,036자, RNG 스키마 선언 포함.
  // 조판기가 없으면(못 불러왔을 때) 이 길만 막히고 나머지 출력은 그대로다.
  function exportMei() {
    const btn = $("btnMei");
    if (btn) { btn.disabled = true; btn.textContent = "MEI 만드는 중…"; }
    vrvReady().then(function (tk) {
      if (btn) { btn.disabled = false; btn.textContent = "MEI 파일"; }
      if (!tk) { notifyEditor("MEI로 내보내려면 오선보 조판기가 있어야 하는데 불러오지 못했습니다."); return; }
      let mei = "";
      try {
        if (!tk.loadData(buildMusicXml())) throw new Error("조판기가 이 악보를 읽지 못했습니다");
        mei = tk.getMEI({});
      } catch (err) {
        notifyEditor("MEI로 내보내지 못했습니다 — " + ((err && err.message) || err));
        return;
      }
      track("export_mei");
      const blob = new Blob([mei], { type: "application/xml" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (($("title").value || "").trim() || "정간보") + ".mei";
      a.click();
      URL.revokeObjectURL(a.href);
      // 조판기에 실어 둔 악보가 이 셈으로 바뀌었으니 화면 오선보를 다시 그린다
      // (열려 있지 않으면 scheduleStaff가 스스로 물러난다).
      scheduleStaff();
    });
  }
  // 검증용 노출 (jgbShareLink·jgbAudioEvents와 같은 성격)
  window.jgbMusicXml = buildMusicXml;
  window.jgbStaffScores = buildStaffScores;
  window.jgbStaffPages = function () { return staffOnlyPages(); };   // 인쇄 쪽 SVG들(프로미스)
  window.jgbSidePages = function () { return sideBySidePages(); };

  // ---------- 오선보 보기 (정간보 아래 붙박이 칸) ----------
  // 그리는 일은 js/staff-view.js가 한다 — 이 절은 '언제 다시 그리나'와 창 여닫이만 맡는다.
  // 붙박이라 정간보를 고치면 곧바로 따라 바뀌어야 하는데, render()는 글자 한 자에도 불리므로
  // 그때마다 온 곡을 다시 풀면 타이핑이 뻑뻑해진다. 그래서 **열려 있을 때만, 한 박자 늦게**
  // 그린다(scheduleStaff). 이 절 밖에서 오선보를 직접 그리지 말 것.
  // var인 건 이 절이 파일 아래쪽에 있어서다 — render()는 여기보다 위에서 정의되고 로드
  // 도중에도 불릴 수 있는데, let이면 그때 아직 '못 만들어진 변수'라 예외가 난다(TDZ).
  // var는 hoisting되어 undefined로 읽히므로 scheduleStaff의 빗장이 조용히 지나간다.
  var staffOpen = false, staffZoom = 1, staffTimer = null, staffHeight = 0;

  // 배율·높이는 **앱 설정**으로 기억한다(다크·테마와 같은 성격) — 그건 '이 악보가 어떤
  // 악보인가'가 아니라 '내가 이 브라우저에서 어떻게 보는가'라, 문서에 넣으면 남이 내 악보를
  // 열었을 때 내 보기 방식이 따라간다. 그래서 collectState가 아니라 여기 따로 산다.
  // **열림은 일부러 안 기억한다** — 칸이 화면을 꽤 차지해서 켜 둔 채 잊으면 다음에 열 때
  // 종이가 좁아 보인다(2026-08-08 사용자 확정). 늘 닫힌 채로 시작한다.
  // 높이를 offsetHeight로 재지 않고 따로 들고 있는 건 칸이 닫혀 있을 때 그 값이 0이라서다.
  const STAFF_LS_KEY = "jgb_staff_v1";
  function saveStaffPrefs() {
    try {
      localStorage.setItem(STAFF_LS_KEY, JSON.stringify({ zoom: staffZoom, height: staffHeight }));
    } catch (e) {}
  }

  // ----- Verovio 조판 -----
  // 화면 오선보는 Verovio(www.verovio.org, LGPL)가 그린다 — 재료는 그대로 buildStaffScores()
  // 이고, 그것을 MusicXML(js/musicxml.js)로 적어 먹인다. MEI로 미리 바꿀 필요는 없다 —
  // Verovio가 안에서 스스로 바꾸므로 결과가 같다(2026-08-14 좌표 단위까지 대조).
  // js/vendor/verovio-toolkit-wasm.js(6.7MB, wasm 내장 단일 파일)는 오선보를 열 때만
  // <script>로 불러온다(janggu-audio와 같은 지연 로드 수법). 로드 전·실패 시엔 staff-view가
  // 예전처럼 그린다 — 조판기 하나 때문에 오선보가 통째로 막히면 안 된다.
  var vrvTk = null, vrvState = "";   // "" 안 불림 · "loading" · "failed"
  function loadVerovio() {
    if (vrvTk || vrvState) return;
    vrvState = "loading";
    const s = document.createElement("script");
    s.src = "js/vendor/verovio-toolkit-wasm.js";
    s.onload = function () {
      // 공식 초기화 절차 — wasm이 풀리면 불린다. 콜백을 script 실행 직후(onload)에 걸므로
      // 늦지 않는다(wasm 컴파일은 비동기라 이 시점엔 아직 안 끝나 있다).
      window.verovio.module.onRuntimeInitialized = function () {
        vrvTk = new window.verovio.toolkit();
        vrvState = "";
        scheduleStaff();
      };
    };
    s.onerror = function () { vrvState = "failed"; scheduleStaff(); };
    document.head.appendChild(s);
  }

  // 인쇄·PNG처럼 '지금 꼭 필요한' 쪽이 기다리는 창구 — 준비되면 조판기를, 실패하면 null을
  // 준다(받는 쪽이 staff-view로 물러난다). 15초를 넘겨도 안 오면 실패로 친다.
  function vrvReady() {
    if (vrvTk) return Promise.resolve(vrvTk);
    if (vrvState === "failed") return Promise.resolve(null);
    loadVerovio();
    return new Promise(function (res) {
      let waited = 0;
      (function poll() {
        if (vrvTk) return res(vrvTk);
        if (vrvState === "failed" || (waited += 100) > 15000) return res(null);
        setTimeout(poll, 100);
      })();
    });
  }

  // scores → Verovio SVG(쪽들을 이어 붙인 HTML). 배율은 staff-view와 딴 단위라
  // (Verovio scale 40 ≈ 지금 100%) staffZoom을 40에 곱해 옮긴다.
  // 꾸밈음 크기(Verovio graceFactor, 0.5~1). 시김새가 꾸밈음으로 풀리는 이 악보에서는
  // **꾸밈음이 본음보다 많다**(관악영산회상 상령산 실측: 본음 226 · 꾸밈 318). 꾸밈음은 길이가
  // 0이라 간격 옵션(spacingLinear·NonLinear)이 안 걸리고 제 글자 폭만큼만 자리를 받으므로,
  // 무리 지어 붙는 것을 푸는 길은 크기를 줄이는 것뿐이다(기본 0.75에서 내렸다).
  const VRV_GRACE = 0.6;

  // 화면 조판. **창 폭에 억지로 우겨넣지 않는다**(2026-08-16 사용자 요청) — 악보가 요구하는
  // 자연 폭을 먼저 재고, 그보다 창이 좁으면 페이지를 그 폭으로 키워 가로로 스크롤한다.
  // 정간보도 '각이 창보다 넓으면 가로 스크롤'이 원칙이고, staff-view(대비책)는 예전부터
  // 그렇게 그려 왔다 — Verovio 경로만 창 폭에 묶여 있어 둘이 다르게 보였다.
  //
  // 조판을 **두 번** 한다. 첫 번째는 자연 폭을 재기 위한 것(noJustification + adjustPageWidth로
  // 늘이지도 줄이지도 않은 폭), 두 번째가 실제 그림이다. 한 번에 못 하는 것은 Verovio가
  // 자연 폭을 미리 알려 주는 창구가 없어서다. 창이 넉넉하면 예전처럼 창 폭에 맞춰 고르게
  // 늘린다(짧은 곡이 왼쪽에 쪼그라들지 않게).
  function vrvRender(scores, width) {
    const scale = Math.max(15, Math.round(40 * staffZoom));
    const units = function (px) { return Math.max(600, Math.round(px * 100 / scale)); };
    const common = {
      scale: scale,
      adjustPageHeight: true,
      pageHeight: 60000,     // 한 쪽에 담을 수 있는 최대 — 넘치면 쪽이 늘고 아래로 이어 붙인다
      // "line" = 악보에 적힌 줄바꿈(<print new-system>)을 따르되 쪽은 알아서 접는다.
      // 한 줄 마디 수를 안 정했으면 예전처럼 폭이 닿는 데까지 채운다.
      breaks: staffPerLine() ? "line" : "auto",
      graceFactor: VRV_GRACE,
      header: "none", footer: "none"   // 제목·쪽번호는 칸에 안 그린다(staff-view와 같음)
    };
    // ① 자연 폭 재기 — **pageWidth는 창 폭 그대로 두고** adjustPageWidth·noJustification만
    //    켠다. 크게 주면 줄이 아예 안 나뉘어(각 14개가 한 줄) 자연 폭이 아니라 곡 전체
    //    길이가 나온다. 이렇게 두면 줄 나눔은 지금과 같고, 줄마다 제 자연 폭을 가지며,
    //    페이지 폭은 가장 넓은 줄이 된다 — 알고 싶은 것이 바로 그 값이다.
    //    **조판을 두 번 하지 않으려고 이것을 loadData에 얹는다** — 어차피 한 번은 앉혀야
    //    하므로, 그 한 번을 재기에 쓰고 두 번째가 실제 그림이다(예전과 같은 두 번).
    vrvTk.setOptions(Object.assign({}, common,
      { pageWidth: units(width), adjustPageWidth: true, noJustification: true }));
    const xml = window.JGB_MUSICXML.build(scores,
      { title: $("title").value, subtitle: $("subtitle").value, vrv: true });
    if (!vrvTk.loadData(xml)) throw new Error("Verovio가 MusicXML을 읽지 못했습니다");
    const m = vrvTk.renderToSVG(1, {}).match(/^<svg width="([\d.]+)px"/);
    const need = m ? parseFloat(m[1]) : 0;
    // ② 실제 그림. 자연 폭이 창보다 넓으면 그 폭으로 앉혀 **가로로 스크롤**한다(창에 우겨넣지
    //    않는다 — 2026-08-16 사용자 요청). 좁으면 예전처럼 창 폭에 맞춰 고르게 늘린다
    //    (짧은 곡이 왼쪽에 쪼그라들지 않게).
    vrvTk.setOptions(Object.assign({}, common, {
      pageWidth: units(Math.max(width, need)),
      adjustPageWidth: false, noJustification: false
    }));
    vrvTk.redoLayout();
    let html = "";
    const n = vrvTk.getPageCount();
    for (let i = 1; i <= n; i++) html += vrvPage(i);
    grabTimemap();   // 재생 위치를 짚으려면 방금 조판한 이 데이터의 시간표가 필요하다
    return "<div class=\"vrv-out\">" + html + "</div>";
  }

  // 조판한 쪽 하나를 SVG로 — **그림으로 쓰는 쪽은 전부 여기를 지난다**(화면·범례·인쇄·
  // 나란히). 재기만 하는 renderToSVG(자연 폭)는 그대로 둔다.
  // 하는 일은 하나: **아랫수를 음표로 적는 박자표(4/♩ · 4/♩.)를 바꿔 끼운다.** Verovio 6.2는
  // MusicXML의 time symbol도 MEI의 denomsym도 안 그려서(2026-09-29 실측), 조판용 XML에는
  // **진짜 박자표를 덧셈꼴로**(4/♩. → 0+12 / 8, js/musicxml.js timeXml) 적어 두고 여기서 그 박자표를
  // '윗수 + 음표'로 바꾼다. 덧셈의 `+`(E08D)가 곧 표지다 — 자동 박자표에는 덧셈꼴이 안 나온다.
  //   · 아랫수가 음표를 가른다: 4 → ♩(윗수 = 합), 8 → ♩.(윗수 = 합 / 3). 그래서 '음표 자동'으로 한 곡에
  //     ♩와 ♩.가 섞여도 마디마다 맞게 바뀐다.
  //   · 박자표가 진짜 길이 그대로라 **조판·시각표는 12/8 악보와 똑같다**. 예전 표지(아랫수 111·11)는
  //     음표 위 기호를 마디 밖으로 밀어 마디 뒤가 텅 비었다(2026-10-02 사용자 제보).
  //   · 윗수는 조판기 글리프(Leipzig)를 그대로 쓰되 **자리만 새로** 놓는다 — 문서에 그 숫자 글리프가
  //     없으면(defs에 안 실린 숫자) 대체 경로와 같은 staff-core 글리프로 그린다.
  // 음표 그림은 staff-core의 timeNoteSvg — 대체 경로(staff-view)와 같은 그림이다.
  // VRV_DIGIT_W = Leipzig 박자표 숫자의 보내는 폭(칸 = 오선 한 칸) — 2026-10-02 Verovio에서 실측
  // (scale 100, 칸 = 180). 가운데를 '폭 합 / 2'로 셈하면 Verovio가 놓은 가운데와 3/180칸 안으로 맞는다.
  // '+'(E08D)도 같이 잰다. 0·5는 줄 끝이라 재지 못해 이웃 숫자 폭으로 둔다.
  const VRV_DIGIT_W = { "0": 1.67, "1": 1.339, "2": 1.767, "3": 1.644, "4": 1.706, "5": 1.68,
                        "6": 1.683, "7": 1.772, "8": 1.611, "9": 1.7, "D": 1.011 };
  function vrvPage(i) {
    return vrvLyricClear(vrvTempoLift(vrvWavyMarks(vrvSymMarks(vrvTimeNotes(vrvTk.renderToSVG(i, {}))))));
  }
  // ── 낮은 음 아래 가사 비키기 (2026-10-12 사용자 제보) ──
  // Verovio는 덧줄 아래로 내려간 낮은 음이 있으면 가사 줄을 내리긴 하지만 **덜 내린다** —
  // 가사 윗부분이 음표 머리에 걸친다(한글뿐 아니라 로마자도 같다 · lyricTopMinMargin은 6.2에서
  // 아무 효과가 없음을 실측). 그래서 그린 뒤에 **실제 글자 상자를 재서** 고친다:
  //   · 줄(system)마다·보표마다 그 줄 가사의 윗변과, 같은 보표에서 가장 낮은 음표 요소의
  //     아랫변을 견준다. 걸치면 **그 줄 가사 전체를** 필요한 만큼 한꺼번에 내린다(줄 안에서
  //     가사 높이가 들쭉날쭉하지 않게). 안 걸치는 줄은 한 획도 안 바뀐다.
  //   · 내린 만큼 그 아래(같은 줄의 아래 보표·다음 줄들)를 밀어 내리고, 위아래를 잇는 선
  //     (줄 왼쪽 세로선·묶인 마디줄)은 늘인다. 쪽 높이도 그만큼 키운다.
  // 재생 하이라이트는 id로 요소를 찾으므로 영향이 없다. MusicXML 파일은 그대로다.
  // 잴 때 문서에 잠시 붙여야 한다(getBoundingClientRect) — 화면 밖 숨은 상자에 붙였다 뗀다.
  const VRV_LYRIC_GAP = 0.5;   // 음표와 가사 사이 최소 틈(오선 한 칸 대비)
  let vrvMeasureHost = null;
  function vrvLyricClear(svg) {
    if (svg.indexOf('class="verse"') < 0 || typeof document === "undefined") return svg;
    if (!vrvMeasureHost) {
      vrvMeasureHost = document.createElement("div");
      vrvMeasureHost.setAttribute("aria-hidden", "true");
      vrvMeasureHost.style.cssText = "position:absolute;left:-200000px;top:0;visibility:hidden;pointer-events:none;";
      document.body.appendChild(vrvMeasureHost);
    }
    const host = vrvMeasureHost;
    try {
      host.innerHTML = svg;
      const out = vrvLyricClearDom(host.firstElementChild, vrvSpace(svg));
      return out == null ? svg : out;
    } catch (e) {
      return svg;   // 재다가 어긋나면 손대지 않은 그림이 낫다
    } finally {
      host.innerHTML = "";
    }
  }
  function vrvLyricClearDom(root, space) {
    const inner = root && root.querySelector("svg.definition-scale");
    const pm = inner && inner.querySelector("g.page-margin");
    if (!pm || !pm.getScreenCTM()) return null;
    const inv = pm.getScreenCTM().inverse();
    // 요소의 위·아래·가운데를 page-margin 좌표로(경로 d·글자 y가 쓰는 바로 그 좌표)
    const ext = function (el) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return null;
      const a = new DOMPoint(r.left, r.top).matrixTransform(inv);
      const b = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
      return { top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) };
    };
    const NOTE_SEL = ".notehead, .stem, .flag, .accid, .dots, .rest, .mRest, .ledgerLines, .artic, " +
                     ".clef, .keySig, .meterSig, .tuplet, .beam > polygon, .beam > path, g.staff > path";
    const gap = VRV_LYRIC_GAP * space;
    const cuts = [];   // { y, dy } — y 아래의 것은 dy만큼 내려간다
    pm.querySelectorAll("g.system").forEach(function (sys) {
      const staffRows = [];
      sys.querySelectorAll("g.measure").forEach(function (m) {
        Array.from(m.children).filter(function (c) { return c.classList.contains("staff"); })
          .forEach(function (st, k) { (staffRows[k] = staffRows[k] || []).push(st); });
      });
      staffRows.forEach(function (row) {
        const verses = [];
        row.forEach(function (st) { st.querySelectorAll("g.verse").forEach(function (v) { verses.push(v); }); });
        if (!verses.length) return;
        let lyTop = Infinity, lyBot = -Infinity, noteBot = -Infinity;
        verses.forEach(function (v) {
          v.querySelectorAll("text").forEach(function (t) {
            const e = ext(t); if (!e) return;
            lyTop = Math.min(lyTop, e.top); lyBot = Math.max(lyBot, e.bottom);
          });
        });
        row.forEach(function (st) {
          st.querySelectorAll(NOTE_SEL).forEach(function (el) {
            if (el.closest(".verse")) return;
            const e = ext(el); if (e) noteBot = Math.max(noteBot, e.bottom);
          });
        });
        if (!isFinite(lyTop) || !isFinite(noteBot)) return;
        const dy = Math.ceil(noteBot + gap - lyTop);
        if (dy <= 0) return;
        verses.forEach(function (v) { vrvShiftEl(v, dy); });
        cuts.push({ y: lyBot, dy: dy });
      });
    });
    if (!cuts.length) return null;
    const shiftAt = function (y) {
      let d = 0;
      cuts.forEach(function (c) { if (y > c.y) d += c.dy; });
      return d;
    };
    // 위아래로 걸친 선은 늘이고(좌표 쌍마다 제 자리의 몫만큼), 그 밖의 것은 통째로 옮긴다
    const stretchPath = function (p) {
      const d = p.getAttribute("d") || "";
      p.setAttribute("d", d.replace(/([-\d.]+)([ ,]+)([-\d.]+)/g, function (all, x, sep, y) {
        return x + sep + (+y + shiftAt(+y));
      }));
    };
    const moveRigid = function (el, anchorY) {
      const d = shiftAt(anchorY);
      if (d) vrvShiftEl(el, d);
    };
    const piece = function (el) {
      const e = ext(el);
      if (!e) return;
      const spans = shiftAt(e.top) !== shiftAt(e.bottom);
      if (spans && el.tagName.toLowerCase() === "path" && !el.getAttribute("transform")) stretchPath(el);
      else moveRigid(el, spans ? e.top : (e.top + e.bottom) / 2);
    };
    const oldBottom = (ext(pm) || { bottom: 0 }).bottom;
    pm.querySelectorAll("g.system").forEach(function (sys) {
      Array.from(sys.children).forEach(function (c) {
        if (c.classList.contains("measure")) {
          Array.from(c.children).forEach(function (mc) {
            if (mc.classList.contains("staff")) {
              const line = mc.querySelector(":scope > path");
              const e = line ? ext(line) : ext(mc);
              if (e) moveRigid(mc, e.top);   // 보표는 맨 윗줄 자리로 — 가사가 위로 튀어나와도 제 몫만
            } else if (mc.classList.contains("barLine")) {
              Array.from(mc.children).forEach(piece);
            } else piece(mc);
          });
        } else if (c.classList.contains("label") || c.classList.contains("labelAbbr")) {
          c.querySelectorAll("text").forEach(piece);
        } else if (c.classList.contains("grpSym")) {
          Array.from(c.children).forEach(piece);
        } else piece(c);
      });
    });
    // 쪽 높이 — 늘어난 만큼(아래 여백은 예전 그대로, 쪽 종이면 남는 여백부터 쓴다)
    const vb = (inner.getAttribute("viewBox") || "").split(/\s+/).map(Number);
    const newBottom = (ext(pm) || { bottom: oldBottom }).bottom;
    if (vb.length === 4 && vb[3] > 0) {
      const ty = pm.transform.baseVal.consolidate() ? pm.transform.baseVal.consolidate().matrix.f : 0;
      const keep = Math.max(0, Math.min(vb[3] - (oldBottom + ty), 500));
      const H2 = Math.max(vb[3], Math.ceil(newBottom + ty + keep));
      if (H2 > vb[3]) {
        const hpx = parseFloat(root.getAttribute("height")) || 0;
        inner.setAttribute("viewBox", vb[0] + " " + vb[1] + " " + vb[2] + " " + H2);
        if (hpx) root.setAttribute("height", (Math.round(hpx * H2 / vb[3] * 100) / 100) + "px");
      }
    }
    return root.outerHTML;
  }
  function vrvShiftEl(el, dy) {
    const t = el.getAttribute("transform");
    el.setAttribute("transform", "translate(0 " + dy + ")" + (t ? " " + t : ""));
  }
  // 빠르기 표(♩. = 55)를 **화면에서만** 조금 위로 — Verovio는 그것을 박자표·첫 음표 바로 위에 붙여
  // 놓아 박자표 윗수와 한 덩이처럼 읽혔다(2026-10-05 저자 요청). 묶음째 VRV_TEMPO_LIFT칸 올린다.
  // 파일로 나가는 MusicXML(<metronome>)·소리는 그대로이고, 조판(줄 간격)도 건드리지 않는다.
  const VRV_TEMPO_LIFT = 1;
  function vrvTempoLift(svg) {
    if (svg.indexOf('class="tempo"') < 0) return svg;
    const dy = -Math.round(VRV_TEMPO_LIFT * vrvSpace(svg));
    return svg.replace(/<g([^>]*)\bclass="tempo"([^>]*)>/g, function (all, a1, a2) {
      if (/transform=/.test(a1 + a2)) return all;   // 조판기가 이미 옮겨 둔 묶음은 건드리지 않는다
      return "<g" + a1 + "class=\"tempo\"" + a2 + " transform=\"translate(0 " + dy + ")\">";
    });
  }
  function vrvTimeNotes(svg) {
    if (svg.indexOf("#E08D") < 0) return svg;   // 덧셈 박자표가 없으면 할 일이 없다
    const rowW = function (ids) {
      return ids.reduce(function (a, id) { return a + (VRV_DIGIT_W[id.slice(3)] || 1.7); }, 0);
    };
    return svg.replace(/(<g[^>]*class="meterSig"[^>]*>)([\s\S]*?)(<\/g>)/g,
      function (all, open, body, close) {
        const uses = [];
        const re = /<use xlink:href="#(E08[\dD])(-[^"]*)?" transform="translate\(([-\d.]+),\s*([-\d.]+)\)\s*(scale\([^)]*\))?[^"]*"\s*\/>/g;
        let m;
        while ((m = re.exec(body))) uses.push({ id: m[1], sfx: m[2] || "", x: +m[3], y: +m[4], sc: m[5] || "", src: m[0] });
        if (uses.length < 2) return all;
        const ys = uses.map(function (u) { return u.y; });
        const yTop = Math.min.apply(null, ys), yLow = Math.max.apply(null, ys);
        if (yLow === yTop) return all;
        const tops = uses.filter(function (u) { return u.y === yTop; });
        const lows = uses.filter(function (u) { return u.y === yLow; });
        if (!tops.some(function (u) { return u.id === "E08D"; })) return all;   // 덧셈꼴이 아니면 그대로
        // 합 = 진짜 윗수, 아랫수 = 음표(4 → ♩ · 8 → ♩.)
        let sum = 0, part = "";
        tops.forEach(function (u) {
          if (u.id === "E08D") { sum += +part || 0; part = ""; } else part += u.id.slice(3);
        });
        sum += +part || 0;
        const low = lows.map(function (u) { return u.id.slice(3); }).join("");
        const dot = low === "8";
        if (!dot && low !== "4") return all;
        const top = dot ? sum / 3 : sum;
        if (top !== Math.floor(top) || top < 1) return all;
        const SP = (yLow - yTop) / 2;
        const cx = lows[0].x + rowW(lows.map(function (u) { return u.id; })) * SP / 2;
        uses.forEach(function (u) { body = body.replace(u.src, ""); });
        // 윗수 — 조판기 글리프가 문서에 있으면 그것을 새 자리에, 없으면 staff-core 글리프로
        const digits = String(top).split("");
        const sfx = uses[0].sfx;
        const have = digits.every(function (d) { return svg.indexOf('id="E08' + d + sfx + '"') >= 0; });
        let topSvg = "";
        if (have) {
          let x = cx - rowW(digits.map(function (d) { return "E08" + d; })) * SP / 2;
          digits.forEach(function (d) {
            topSvg += '<use xlink:href="#E08' + d + sfx + '" transform="translate(' + Math.round(x) + ", " +
                      yTop + ") " + uses[0].sc + '" />';
            x += VRV_DIGIT_W[d] * SP;
          });
          topSvg += SC.timeNoteSvg(dot, cx, yTop - SP, SP, "vrv-time");
        } else {
          topSvg = SC.timeSigSvg({ symbol: dot ? "dotted-note" : "note", top: top, noteDot: dot },
                                 cx, yTop - SP, SP, "vrv-time");
        }
        // 화면 스타일이 path마다 1px 테두리를 준다 — 숫자 윤곽선은 scale(칸)으로 그려 그 1px이 칸만큼 굵어져
        // 덩어리로 번졌다(실측). 스타일 규칙은 속성(stroke="none")을 이기므로 **인라인 style**로 끈다.
        return open + body + topSvg.replace(/<path /g, '<path style="stroke:none" ') + close;
      });
  }

  // 곁줄 기호(활 표시·구음…)를 **사전의 그림**으로 바꿔 끼운다 — vrvPage의 둘째 일.
  // 조판용 XML(js/musicxml.js marksXml, meta.vrv)은 음표 위 <direction><words>에 표지 글자
  // (U+F0000 + 사전 차례)를 적어 두었다. Verovio는 그것을 그 음 자리, 오선 위에 글자로 그리므로
  // 그 dir 묶음의 글자를 걷고 같은 자리에 symURL(id)의 그림을 놓는다(파일로 나가는 MusicXML은
  // 표시 이름 그대로라 여기를 안 지난다). 무엇이 어느 음에 붙나는 staff-core placeLyrics가
  // 이미 정했다 — 여기는 그림만 바꾼다.
  //   · 자리: text의 x = 음표머리 왼끝, y = 글줄 밑선. 머리 가운데(x + 0.59칸)에 맞추고
  //     밑선에 바닥을 댄다 — 조판기가 글자 높이(≈2.2칸)만큼 위를 비워 두었으므로 그 안에 든다.
  //   · 크기: 한 변 VRV_SYM_BOX칸 정사각 상자에 비율을 지켜(meet) 넣고, 사전의 곁줄 크기
  //     (at.lyric)로 줄인다 — 구음(0.65)·막대(0.8)는 상자 가득, 작은 시김새류(0.4)는 그
  //     비율만큼, '다'(0.23)는 점 크기. 정간보 곁줄에서 서로 견준 크기 그대로다.
  //     선율 시김새(음표로 안 바뀌는 흘림표·요성표…, staff-core ornMarks)는 곁줄 크기가 없으면
  //     곁줄의 작은 시김새류와 같은 0.4(VRV_SYM_ORN)에 정간보의 미세 배율(at.att/at.cell)을
  //     곱한다 — 가늘고 긴 풀어내림표·잉어질표(2.5)는 상자 가득, 반길이표(0.5)는 그만큼 작게.
  //   · 한 음에 여럿이면 옆으로 나란히(가운데 정렬).
  //   · 다크모드는 css/styles.css의 `.vrv-sym` 규칙이 뒤집는다(그림은 currentColor를 못 따른다).
  //   · 그림은 데이터 URL이라 PNG 저장(SVG → <img>)에서도 그대로 따라간다(글꼴과 달리 따로
  //     심을 것이 없다 — 곁줄 기호 그림에는 <text>가 없다).
  const VRV_SYM_BOX = 1.8, VRV_SYM_FULL = 0.65, VRV_SYM_ORN = 0.4;
  function vrvSymMarks(svg) {
    const base = window.JGB_MUSICXML.VRV_SYM_BASE;
    const MARK_RE = /[\u{F0000}-\u{FFFFD}]/u;
    if (!MARK_RE.test(svg)) return svg;   // 기호 없는 쪽은 한 글자도 안 바꾼다
    const SP = vrvSpace(svg);
    let heads = null;   // 음표머리 목록 — 옆 기호가 처음 나올 때 한 번만 훑는다
    return svg.replace(/<g([^>]*)class="dir"([^>]*)>\s*<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([\s\S]*?)<\/text>\s*<\/g>/g,
      function (all, a1, a2, xs, ys, body) {
        const ids = [];
        Array.from(body.replace(/<[^>]*>/g, "")).forEach(function (ch) {
          if (!MARK_RE.test(ch)) return;
          const e = SYM_REG.list[ch.codePointAt(0) - base];
          if (e && symURL(e.id)) ids.push(e);
        });
        if (!ids.length) return all;
        // 옆 기호(사전 staff:"side")는 음표머리 오른쪽에 — 머리를 못 찾으면 예전처럼 위에 둔다
        const sideIds = ids.filter(function (e) { return e.staff === "side"; });
        if (sideIds.length && !heads) heads = vrvHeads(svg);
        const head = sideIds.length ? vrvHeadAt(svg, heads, +xs, +ys) : null;
        const sideSvg = head ? vrvSideImages(sideIds, head, SP) : "";
        const upIds = head ? ids.filter(function (e) { return e.staff !== "side"; }) : ids;
        const boxes = upIds.map(function (e) {
          const a = e.at || {};
          const lane = a.lyric || ((a.att || a.cell) ? VRV_SYM_ORN * (a.att || a.cell) : VRV_SYM_FULL);
          const k = Math.min(1, lane / VRV_SYM_FULL);
          return { e: e, s: VRV_SYM_BOX * SP * k };
        });
        const gap = SP * 0.2;
        const total = boxes.reduce(function (t, b) { return t + b.s; }, 0) + gap * (boxes.length - 1);
        let x = +xs + 0.59 * SP - total / 2;
        const y0 = +ys;
        const ims = boxes.map(function (b) {
          const href = symURL(b.e.id);
          const im = "<image class=\"vrv-sym\" x=\"" + x.toFixed(1) + "\" y=\"" + (y0 - b.s).toFixed(1) +
            "\" width=\"" + b.s.toFixed(1) + "\" height=\"" + b.s.toFixed(1) +
            "\" preserveAspectRatio=\"xMidYMax meet\" href=\"" + href + "\" xlink:href=\"" + href + "\"/>";
          x += b.s + gap;
          return im;
        });
        return "<g" + a1 + "class=\"dir vrv-symdir\"" + a2 + ">" + ims.join("") + sideSvg + "</g>";
      });
  }

  // 옆 기호(사전 staff:"side" — 지금 미는표·흘림표·겹흘림표)를 **사전 그림을 왼쪽으로 90° 돌려 음표머리
  // 오른쪽 옆**에 붙인다 — vrvSymMarks 안의 한 갈래. 정간보에서 율명 오른쪽에 세로로 붙던 표를
  // 오선보의 시간축(왼→오)으로 눕힌 것이다. 돌리면 미는표는 끝이 위로 들리고(밀어 올림),
  // 흘림표는 솟았다가 오른쪽으로 떨어진다(흘려 내림) — 두 그림 모두 같은 방향(시계 반대)으로
  // 돌려야 뜻과 맞는다(2026-10-05 그림으로 확인). 조판용 XML은 다른 위 기호와 같은 표지 글자라
  // 무엇이 어느 음에 붙나는 그대로이고, 여기는 **그리는 자리만** 옮긴다(음 길이·소리 불변).
  //   · 머리 찾기(vrvHeadAt): dir 글자의 x = 그 음표머리 왼끝(조판기가 tstamp로 같은 자리에
  //     놓는다 — 2026-10-05 실측). 같은 x의 음표머리 가운데 dir 아래에서 가장 가까운 것이
  //     그 음이다(dir은 제 오선 위에 서고, 다른 오선·다른 줄의 머리는 더 멀다).
  //   · 가로: 머리 오른끝(왼끝 + VRV_HEAD_W칸) — 점음표면 점 뒤 — 에서 VRV_SIDE_GAP칸 띄운다.
  //   · 세로: 그림 상자의 가운데를 머리 가운데(SMuFL 머리 글리프의 원점)에 맞춘다.
  //   · 크기: 긴 변 VRV_SIDE_LEN칸 정사각 상자에 비율을 지켜(meet) 넣는다. 한 음에 여럿이면 옆으로.
  //   · 조판기는 이 자리를 비워 두지 않는다 — 촘촘한 음에서는 다음 음의 임시표에 닿을 수 있다.
  //   · 사전에 sideFlip이 붙은 기호(지금 겹흘림표)는 돌린 뒤 위아래를 뒤집는다. 겹흘림표 그림은
  //     S자라 왼쪽·오른쪽 어느 쪽으로 돌려도 '올라갔다 내려가는' 같은 꼴이 되므로, 뒤집어야
  //     (왼→오로 읽어) 먼저 내려갔다가 올라간다 — 저자 요청(2026-10-05).
  const VRV_HEAD_W = 1.18, VRV_SIDE_GAP = 0.3, VRV_SIDE_LEN = 1.5;
  function vrvHeads(svg) {
    const re = /<use xlink:href="#E0A[0-9A-F][^"]*" transform="translate\(([-\d.]+),\s*([-\d.]+)\)[^"]*"\s*\/>/g;
    const out = [];
    let m;
    while ((m = re.exec(svg))) out.push({ x: +m[1], y: +m[2], at: re.lastIndex });
    return out;
  }
  function vrvHeadAt(svg, heads, x, y) {
    let best = null;
    heads.forEach(function (h) {
      if (Math.abs(h.x - x) > 1 || h.y <= y) return;
      if (!best || h.y < best.y) best = h;
    });
    if (!best) return null;
    let m;
    // 점: 같은 음표 묶음 안(다음 음표·쉼표·오선·마디가 서기 전)의 dots — 가장 오른쪽 점 뒤로 비킨다
    const tail = svg.slice(best.at);
    const stop = tail.search(/class="(note|rest|mRest|chord|staff|measure)[" ]/);
    const own = stop < 0 ? tail : tail.slice(0, stop);
    let dotR = -Infinity;
    const dre = /<ellipse cx="([-\d.]+)"[^>]*rx="([-\d.]+)"/g;
    while ((m = dre.exec(own))) dotR = Math.max(dotR, +m[1] + +m[2]);
    return { x: best.x, y: best.y, dotR: dotR };
  }
  function vrvSideImages(list, head, SP) {
    const L = VRV_SIDE_LEN * SP;
    let x = Math.max(head.x + VRV_HEAD_W * SP, head.dotR) + VRV_SIDE_GAP * SP;
    return list.map(function (e) {
      const href = symURL(e.id);
      // 돌리기 전 상자(L × L)를 rotate(-90)로 돌리면 x [0,L] · y [-L,0]에 놓인다 → 가운데를 머리에.
      // sideFlip이면 대각선으로 뒤집는다(matrix(0 1 1 0) = 돌린 뒤 위아래 뒤집기) — x·y [0,L]에 놓인다.
      const tf = e.sideFlip
        ? "translate(" + x.toFixed(1) + " " + (head.y - L / 2).toFixed(1) + ") matrix(0 1 1 0 0 0)"
        : "translate(" + x.toFixed(1) + " " + (head.y + L / 2).toFixed(1) + ") rotate(-90)";
      const im = "<image class=\"vrv-sym vrv-side\" x=\"0\" y=\"0\" width=\"" + L.toFixed(1) +
        "\" height=\"" + L.toFixed(1) + "\" preserveAspectRatio=\"xMidYMid meet\" transform=\"" +
        tf + "\" href=\"" + href +
        "\" xlink:href=\"" + href + "\"/>";
      x += L + SP * 0.2;
      return im;
    }).join("");
  }

  // 물결선 기호(사전 staff:"wavy" — 지금 농음표)를 **사전 그림을 90° 눕혀 그 음 길이만큼 가로로
  // 늘인 것**으로 바꿔 끼운다 — vrvPage의 셋째 일. 조판용 XML(js/musicxml.js '물결선')은 그 음에
  // trill-mark 없는 <wavy-line> 한 쌍을 달아 두었고, Verovio는 그것을 음 머리부터 음 끝(붙임줄
  // 끝)까지 물결 글리프(E59D…E59E)를 늘어놓은 <g class="trill">로 그린다. 그 가로 범위가 곧
  // '음 길이만큼'이므로 글리프를 걷고 같은 범위에 그림을 놓는다 — 눈에 보이는 표기는 그림 하나다
  // (파일로 나가는 MusicXML엔 wavy-line이 없고 words '농음표'뿐이라 여기를 안 지난다).
  //   · 범위: 첫 글리프 x ~ 마지막 글리프 x + 그 글리프 폭(VRV_WIGGLE_W × 글리프 배율). 폭은
  //     Leipzig 글리프 윤곽에서 잰 값(2026-10-04). 줄을 넘어 이어지면 Verovio가 줄마다 trill을
  //     따로 그리므로 줄마다 제 범위에 한 장씩 놓인다.
  //   · 세로: 바닥을 글리프 밑선(물결선이 앉은 자리 — 조판기가 음표와 안 겹치게 잡은 높이)에 대고
  //     높이 VRV_WAVY_H칸. 그림은 비율을 지키지 않고(preserveAspectRatio none) 범위에 맞춰 늘인다.
  //   · 눕히는 방향: 시계 반대로 90° — 정간보에서 위(먼저)였던 끝이 왼쪽(먼저)으로 온다.
  //   · 어느 기호인가: 조판기의 trill에는 기호 id가 실리지 않는다. 지금 staff:"wavy"는 농음표
  //     하나뿐이라 그 항목을 쓴다(둘 이상이 되면 조판용 XML에서 가를 길을 따로 마련할 것).
  //   · 다크모드는 다른 위 기호와 같이 `.vrv-sym` 규칙이 뒤집는다.
  const VRV_WIGGLE_W = { E59D: 306, E59E: 375 };
  const VRV_WAVY_H = 1.0;
  function vrvWavyMarks(svg) {
    if (svg.indexOf('class="trill"') < 0) return svg;   // 물결선 없는 쪽은 한 글자도 안 바꾼다
    const e = SYM_REG.list.find(function (x) { return x.staff === "wavy"; });
    const href = e && symURL(e.id);
    if (!href) return svg;
    const SP = vrvSpace(svg);
    return svg.replace(/<g([^>]*)class="trill"([^>]*)>([\s\S]*?)<\/g>/g, function (all, a1, a2, body) {
      const re = /<use xlink:href="#(E5[0-9A-F]{2})[^"]*" transform="translate\(([-\d.]+),\s*([-\d.]+)\)\s*(?:scale\(([-\d.]+)[^)]*\))?[^"]*"\s*\/>/g;
      const us = [];
      let m;
      while ((m = re.exec(body))) us.push({ id: m[1], x: +m[2], y: +m[3], sc: m[4] ? +m[4] : 1 });
      if (!us.length) return all;
      const last = us[us.length - 1];
      const x0 = us[0].x, x1 = last.x + (VRV_WIGGLE_W[last.id] || VRV_WIGGLE_W.E59D) * last.sc;
      const W = x1 - x0, H = VRV_WAVY_H * SP;
      // 눕히기 전 그림 상자(폭 H × 높이 W)를 rotate(-90)로 돌리면 x [0,W] · y [-H,0]에 놓인다
      const im = "<image class=\"vrv-sym vrv-wavy\" x=\"0\" y=\"0\" width=\"" + H.toFixed(1) +
        "\" height=\"" + W.toFixed(1) + "\" preserveAspectRatio=\"none\" transform=\"translate(" +
        x0.toFixed(1) + " " + us[0].y.toFixed(1) + ") rotate(-90)\" href=\"" + href +
        "\" xlink:href=\"" + href + "\"/>";
      return "<g" + a1 + "class=\"trill vrv-wavy\"" + a2 + ">" + im + "</g>";
    });
  }
  // 칸(오선 한 칸 높이) — 첫 오선의 두 줄 사이. Verovio의 내부 단위라 쪽 안에서 같다.
  function vrvSpace(svg) {
    const ln = svg.match(/class="staff"[^>]*>\s*<path d="M[\d.]+ ([\d.]+) L[^"]*"[^>]*\/>\s*<path d="M[\d.]+ ([\d.]+) /);
    return ln ? Math.abs(+ln[2] - +ln[1]) : 180;
  }

  // 장단 범례 — 장구 한 각을 **따로 한 번** 조판해 악보 위에 얹는다(jangguStaffMode "legend").
  // 악보의 성부가 아니라 악보 앞에 붙는 안내라 본 악보와 같은 조판에 섞지 않는다 — 섞으면
  // 빈 장구 보표가 모든 줄에 따라붙어 긴 곡에서 종이를 통째로 먹는다.
  // **본 악보보다 먼저 부를 것** — 조판기가 하나뿐이라 나중에 부른 쪽이 timemap을 갖는다
  // (재생 위치 짚기는 본 악보 것이어야 한다).
  //   폭은 제 자연 폭 그대로(adjustPageWidth) — 한 마디를 창 폭에 늘여 놓으면 우스워진다.
  function vrvLegend(score, width) {
    const scale = Math.max(15, Math.round(40 * staffZoom));
    vrvTk.setOptions({
      scale: scale, pageWidth: Math.max(600, Math.round(width * 100 / scale)),
      pageHeight: 60000, adjustPageHeight: true, adjustPageWidth: true, noJustification: true,
      breaks: "auto", graceFactor: VRV_GRACE, header: "none", footer: "none"
    });
    if (!vrvTk.loadData(window.JGB_MUSICXML.build([score], { vrv: true }))) return "";
    return "<div class=\"vrv-out vrv-legend\">" + vrvPage(1) + "</div>";
  }

  // ----- 재생 위치 짚기 -----
  // 재생 중 지금 울리는 음표를 오선보에서도 강조한다 — 정간보가 현재 정간을 상자로 짚는
  // 그 순간과 같은 것을 가리킨다. 자리를 우리가 다시 세지 않고 **Verovio가 조판과 함께
  // 내주는 timemap**(시각 → 음표 id)을 그대로 쓴다. 어긋날 수가 없는 것은 MusicXML에 적어
  // 보낸 <sound tempo>가 재생과 같은 #tempoBpm에서 나오기 때문이다(bpm 60·점4분음표면
  // tempo=90이 적히고 정간 하나가 딱 1000ms로 떨어짐을 실측, 2026-08-14).
  // **새 타이머를 두지 않는다** — 재생의 tick()에 얹는다. 시계가 둘이면 둘이 어긋난다.
  // 그림(staff-view)으로 물러난 경우엔 음표에 id가 없어 이 표시가 조용히 빠진다.
  var vrvTimemap = null;                     // [{ tstamp(ms), on:[id], off:[id] }]
  var vrvWalk = { i: 0, ms: -1, on: null };  // 훑어 온 자리 — 재생은 앞으로만 가므로 이어 센다
  var staffNowEls = [], staffNowKey = "";

  function grabTimemap() {
    vrvTimemap = null;
    try {
      const tm = vrvTk.renderToTimemap({ includeMeasures: false, includeRests: false });
      // 판에 따라 배열 그대로 주기도 하고 JSON 문자열로 주기도 한다
      vrvTimemap = typeof tm === "string" ? JSON.parse(tm) : tm;
    } catch (e) { vrvTimemap = null; }
    // 새로 그린 SVG라 옛 요소는 이미 떨어져 나갔다 — 훑던 자리도 표시도 처음부터
    vrvWalk = { i: 0, ms: -1, on: null };
    staffNowEls = []; staffNowKey = ""; staffNowSys = null;
  }

  // ms 시점에 **울리고 있는** 음표 id들. on/off를 차례로 걷어 '지금 켜져 있는 것'을 센다 —
  // 마지막에 시작한 음표만 보면 총보에서 다른 파트의 긴 음이 꺼진다.
  function vrvNotesAt(ms) {
    if (!vrvTimemap) return null;
    if (!vrvWalk.on || ms < vrvWalk.ms) vrvWalk = { i: 0, ms: -1, on: {} };   // 되감김
    while (vrvWalk.i < vrvTimemap.length && vrvTimemap[vrvWalk.i].tstamp <= ms) {
      const e = vrvTimemap[vrvWalk.i++];
      (e.off || []).forEach(function (id) { delete vrvWalk.on[id]; });
      (e.on || []).forEach(function (id) { vrvWalk.on[id] = 1; });
    }
    vrvWalk.ms = ms;
    return Object.keys(vrvWalk.on);
  }

  // 현재 음표가 칸 밖으로 나가면 보이는 자리로 끌어온다.
  // **세로는 줄(system)이 바뀔 때만 움직인다.** 음표마다 세로를 맞추면 음높이를 따라 악보가
  // 위아래로 출렁여 읽을 수가 없다(2026-08-14 사용자 제보) — 한 줄을 지나는 동안 종이는
  // 가만히 있어야 한다. 가로는 각을 두 줄에 걸쳐 쪼개지 않는 탓에 각이 창보다 넓을 수
  // 있어(위 '#staffBody' CSS 주석) 그때만 따라간다.
  // smooth를 안 쓰는 건 60ms마다 불리는 자리라 부드러운 스크롤이 서로를 밀어내기 때문.
  var staffNowSys = null;
  function scrollStaffTo(el) {
    const body = $("staffBody");
    if (!body) return;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;      // 아직 그려지지 않았거나 숨은 요소
    const b = body.getBoundingClientRect(), PAD = 40;
    if (r.left < b.left + PAD || r.right > b.right - PAD) {
      body.scrollLeft += (r.left + r.width / 2) - (b.left + b.width / 2);
    }
    const sys = el.closest ? el.closest("g.system") : null;
    if (!sys || sys === staffNowSys) return;   // 같은 줄이면 세로는 손대지 않는다
    staffNowSys = sys;
    const sr = sys.getBoundingClientRect();
    if (sr.top < b.top || sr.bottom > b.bottom) body.scrollTop += sr.top - b.top - 8;
  }

  // 재생 쪽(tick·stopPlayback)이 부르는 창구. ms=null이면 표시를 걷는다.
  // 60ms마다 불리므로 **바뀐 것이 없으면 DOM을 안 건드린다** — 매번 다시 칠하면 긴 곡에서
  // 눈에 띄게 버벅인다.
  function staffPlayMark(ms) {
    const body = $("staffBody");
    if (!body) return;
    const ids = (staffOpen && ms != null) ? (vrvNotesAt(ms) || []) : [];
    const key = ids.join(",");
    if (key === staffNowKey) return;
    staffNowKey = key;
    staffNowEls.forEach(function (el) { el.classList.remove("staff-now"); });
    staffNowEls = [];
    ids.forEach(function (id) {
      const el = body.querySelector("[id=\"" + id + "\"]");
      if (el) { el.classList.add("staff-now"); staffNowEls.push(el); }
    });
    if (staffNowEls.length) scrollStaffTo(staffNowEls[0]);
  }
  // 재생 표시가 제대로 짚는지는 눈 말고는 볼 길이 없어 창구를 하나 낸다
  // (window.jgbAudioEvents·jgbShareLink와 같은 성격의 검증용 노출).
  window.jgbStaffNow = function (ms) {
    return { timemap: vrvTimemap && vrvTimemap.length, open: staffOpen,
             at: ms == null ? null : vrvNotesAt(ms), marked: staffNowKey };
  };

  // 오선보로 시작한 문서만 아래 입력창을 쓴다. 정간보에는 매번 실제 선율과 곁줄을
  // 기록한다. 이 둘이나 마디 구조를 위에서 직접 바꾸면 이전 오선보가 덮어쓰지 못하게 한다.
  let entrySource = null, entryFrame = null, entryBase = null;
  function entryKey() {
    return [melodyFull, lyricsFull, parts.length, activePart, $("beats").value, $("gakCount").value,
            $("gakBeats").value, $("daegang").value, $("hwangPitch").value, $("staffBar").value, $("staffUnit").value];
  }
  function entryMatches() {
    return !entryBase || entryKey().every((value, i) => value === entryBase[i]);
  }
  function endStaffEntry() {
    entrySource = entryBase = null;
    if (entryFrame) entryFrame.remove();
    entryFrame = null;
    $("staffEntry").hidden = true;
    $("staffPane").classList.remove("entering");
    applyStaffOpen(false);
  }
  function staffEntryPanel(source) {
    if (entrySource) endStaffEntry();
    if (EMBED || !source) return;
    entrySource = source;
    const frame = document.createElement("iframe");
    frame.title = "오선보 음표와 가사 입력";
    frame.src = window.JGB_LANG.url("staff-input.html?dock=1");
    entryFrame = frame;
    $("entryFrameInfo").textContent = "준비 중…";
    $("entryDone").disabled = true;
    $("staffEntry").hidden = false;
    $("staffPane").classList.add("entering");
    setStaffHeight(Math.max(300, Math.min(380, innerHeight * 0.39)), true);
    applyStaffOpen(true);
    $("staffEntry").appendChild(frame);
  }
  function startStaffEntry(config) {
    $("staffUnit").value = "plain";
    $("staffBar").value = config.count === 1 ? "auto" : "daegang";
    $("pianoBase").value = $("hwangPitch").value = "60";
    $("joPreset").value = "all";
    buildPalette();
    melodyFull = "쉼표";
    lyricsFull = "";
    reconcileMelody();
    reconcileLyrics();
    refreshEditorSlices();
    staffEntryPanel({ config });
    requestAnimationFrame(function () {
      if (!entryFrame) return;
      setSidebarOpen(false, false);
      setCursorMode("input");
      if (narrowPanels()) activateDirectPanel(null);
      setEditorCursorToCell(0, 0, false);
    });
  }
  $("entryDone").onclick = function () {
    // 마지막 글자가 blur 때 확정된다. 자식 창이 그 악보를 보낸 뒤에만 창을 닫는다.
    if (!entryFrame) return;
    entryFrame.contentWindow.postMessage({ type: "staff-entry-finish" }, EMBED_TARGET);
  };
  function finishStaffEntry() {
    commitUndoSnapshot();
    endStaffEntry();
    saveState();
    setCursorMode("input");
    setEditorCursorToCell(Math.max(0, activeGak), Math.max(0, activeCellIdx), false);
  }
  window.addEventListener("message", function (e) {
    if (!entryFrame || e.source !== entryFrame.contentWindow ||
        (e.origin !== location.origin && !(location.protocol === "file:" && e.origin === "null"))) return;
    const data = e.data || {};
    if (data.type === "staff-entry-ready") {
      entryFrame.contentWindow.postMessage({ type: "staff-entry-init", source: entrySource }, EMBED_TARGET);
      return;
    }
    if (data.type === "staff-entry-error") {
      $("entryFrameInfo").textContent = "오선보를 반영하지 못했습니다.";
      if (data.invalid) {
        endStaffEntry();
        saveState();
      }
      return;
    }
    if (data.type === "staff-entry-finished") {
      finishStaffEntry();
      return;
    }
    if (!entryMatches()) return;
    if (data.type === "staff-entry-cursor") {
      followStaffEntry(data);
      return;
    }
    if (data.type !== "staff-entry-score") return;
    const c = data.score.controls, p = data.score.parts[0];
    // 저장 파일을 다시 열 때에는 정간보가 기준이다. 오래된 입력 자료로 바꾸지 않는다.
    const normalize = text => text.trim().replace(/[ \t]*\|[ \t]*/g, "|").replace(/[|\s]+$/, "");
    if (data.initial && entrySource.doc) {
      if (parts.length !== 1 || c.beats !== $("beats").value || c.gakCount !== $("gakCount").value ||
          normalize(melodyFull) !== normalize(p.melody) || normalize(lyricsFull) !== normalize(p.lyrics)) {
        endStaffEntry();
        saveState();
        return;
      }
    } else {
      commitUndoSnapshot();
      melodyFull = p.melody;
      lyricsFull = p.lyrics;
      for (const key of ["beats", "gakBeats", "gakCount", "daegang", "staffBar", "staffUnit"]) $(key).value = c[key];
      if (data.doc.tempo !== (entrySource.doc?.tempo || "") && c.tempoBpm) {
        $("tempoBpm").value = c.tempoBpm;
        $("tempoBpmGak").value = c.tempoBpmGak;
      }
      daegangAuto = data.score.daegangAuto;
      gakUserSet = true;
      reconcileLyrics();
      entrySource = { doc: data.doc };
      entryBase = entryKey();
      render();
      refreshEditorSlices();
      commitUndoSnapshot();
    }
    $("entryDone").disabled = false;
    const count = Number(data.doc.jg.perGak);
    followStaffEntry(data);
    $("entryFrameInfo").textContent = (count === 1 ? "한 마디 = 한 각" : "한 각 " + count + "대강") +
      " · " + c.beats + "정간" + (data.warning ? " · " + data.warning : "");
    $("entryFrameInfo").title = data.warning || "";
  });

  function followStaffEntry(data) {
    const doc = entrySource?.doc;
    if (!doc || !staffOpen) return;
    const count = Number(doc.jg.perGak);
    const gi = Math.floor(data.measure / count);
    const ci = (data.measure % count) * doc.time.beats + data.beat;
    const cell = cellGeom[gi]?.[ci];
    if (cell) {
      setEditorCursorToCell(gi, ci, false);
      const area = $("sheetArea"), box = area.getBoundingClientRect();
      const mark = pageHi[cell.page].getBoundingClientRect();
      if (mark.height) {
        // 처음엔 여백보다 정간이 먼저 보이게 하고, 그 뒤에는 현재 칸만 화면 안에 둔다.
        if (data.initial || mark.top < box.top + 8 || mark.bottom > box.bottom - 8)
          area.scrollTop += mark.top - box.top - Math.min(24 + ci * mark.height, box.height * 0.72);
        if (mark.right > box.right - 8) area.scrollLeft += mark.right - box.right + 20;
        else if (mark.left < box.left + 8) area.scrollLeft += mark.left - box.left - 20;
      }
    }
  }

  function staffDraw() {
    const body = $("staffBody");
    if (!body || !staffOpen || entryFrame) return;
    updateStaffTimeOptions();   // 정간 수·정간 단위가 바뀌면 고를 수 있는 박자표도 달라진다
    if (!window.JGB_STAFF) { body.innerHTML = "<div class='staff-empty'>오선보 그리기를 불러오지 못했습니다.</div>"; return; }
    let scores;
    try {
      scores = buildStaffScores();
    } catch (err) {
      console.error("오선보를 만들지 못했습니다:", err);
      body.innerHTML = "<div class='staff-empty'>이 악보를 오선보로 변환할 수 없습니다.</div>";
      return;
    }
    const notes = scores.reduce(function (a, sc) {
      return a + sc.measures.reduce(function (b, m) {
        return b + m.filter(function (n) { return !n.rest; }).length;
      }, 0);
    }, 0);
    if (!notes) {
      body.innerHTML = "<div class='staff-empty'>정간에 율명을 입력하면 이 영역에 오선보가 표시됩니다.</div>";
      return;
    }
    const width = Math.max(320, body.clientWidth - 8);
    if (vrvTk) {
      try {
        // 범례가 있으면 먼저 조판해 위에 얹는다(vrvRender가 뒤라야 timemap이 본 악보 것이다)
        let head = "";
        if (jangguStaffOn() && jangguStaffMode() === "legend") {
          const lg = jangguLegendScore();
          if (lg) { try { head = vrvLegend(lg, width); } catch (e) { head = ""; } }
        }
        body.innerHTML = head + vrvRender(scores, width);
        return;
      } catch (err) { console.error("Verovio 조판 실패 — staff-view로 물러납니다:", err); }
    } else if (vrvState !== "failed") {
      // **불러오는 동안엔 대비책 그림을 그리지 않는다**(2026-08-16 사용자 제보). 예전엔
      // staff-view로 먼저 그렸는데, 6.7MB wasm이 받아지는 3초쯤 뒤 Verovio로 다시 그려지면서
      // '다른 악보가 보였다가 바뀌는' 것처럼 보였다 — 두 그림은 생김새가 사뭇 달라서다.
      // staff-view는 조판기를 **정말 못 쓸 때**의 대비책이지 로딩 자리표시가 아니다.
      loadVerovio();
      body.innerHTML = "<div class='staff-empty'>오선보 조판기를 불러오는 중입니다…</div>";
      return;
    }
    body.innerHTML = window.JGB_STAFF.render(scores, { width: width, scale: staffZoom });
  }

  // render()가 부른다. 창이 닫혀 있으면 아무 일도 안 하므로 평소엔 값이 0이다.
  function scheduleStaff() {
    if (!staffOpen) return;
    clearTimeout(staffTimer);
    staffTimer = setTimeout(staffDraw, 120);
  }

  function applyStaffOpen(on) {
    staffOpen = on;
    const pane = $("staffPane");
    if (pane) pane.hidden = !on;
    if ($("btnStaff")) $("btnStaff").classList.toggle("on", on);
    if (entryFrame) {
      if (on) entryFrame.contentWindow?.focus();
      return;
    }
    if (on) { loadVerovio(); staffDraw(); }   // 조판기는 여는 순간부터 뒤에서 불러 둔다
    else staffPlayMark(null);                 // 닫으면 재생 표시도 함께 걷는다
  }

  function setStaffZoom(z, quiet) {
    staffZoom = Math.min(3, Math.max(0.6, Math.round(z * 20) / 20));
    if ($("staffZoomVal")) $("staffZoomVal").textContent = Math.round(staffZoom * 100) + "%";
    staffDraw();
    if (!quiet) saveStaffPrefs();   // quiet = 저장분을 되살리는 중(그대로 다시 쓸 필요 없음)
  }

  function setStaffHeight(px, quiet) {
    staffHeight = Math.min(window.innerHeight - 180, Math.max(entryFrame ? 240 : 90, px));
    if ($("staffPane")) $("staffPane").style.height = staffHeight + "px";
    if (!quiet) saveStaffPrefs();
  }

  // ---------- 오선보 인쇄·PNG ----------
  // 화면 칸의 오선보는 창 너비에 맞춰 줄을 접은 **한 덩어리**다. 종이로 옮기려면 종이 폭에
  // 맞춰 다시 접고 높이만큼 잘라 여러 쪽으로 나눠야 한다. 자르는 자리는 **줄(system)
  // 경계**뿐이다 — 오선 한 줄을 반으로 잘라 다음 장으로 넘기는 악보는 없다.
  // 줄 높이·줄 수는 staff-view가 그림에 적어 보낸다(data-sys-h·data-sys-count). 그리기 셈을
  // 여기 한 벌 더 적으면 오선보를 고칠 때 인쇄만 옛 자리에서 자른다.
  //
  // 종이 크기·방향·여백은 **정간보와 같은 값**을 쓴다(#paperSize·#orientation·페이지 채움).
  // 두 표기를 나란히 놓고 볼 때 여백이 다르면 딴 종이에 찍은 것처럼 보인다.
  // ----- 인쇄 오선 크기 -----
  // **오선 한 칸의 mm로 정한다** — 조판에서 악보 크기를 말하는 단위가 그것이기 때문이다
  // (Behind Bars의 표준 보표는 한 칸 1.75mm). 예전엔 배율 1.15라는 뜻 없는 수였고, 그 값이
  // 한 칸 2.19mm — 표준보다 25% 큰 악보였다. 각이 긴 곡에서 종이가 모자라던 까닭의 하나다
  // (2026-08-16 실측: 20정간 각을 A4 세로로 뽑으면 음표머리가 완전히 겹쳤다).
  // 화면 배율(보는 사람 사정)과는 무관하다.
  const STAFF_PRINT_SP_MM = { small: 1.4, normal: 1.75, large: 2.2 };
  // 가로 쪽맞춤이 줄일 수 있는 아래 끝(오선 한 칸 mm). 각이 길면 종이에 넣느라 꽤 작아지는데,
  // 그건 '작게라도 다 보이는 것'이 '겹쳐서 못 읽는 것'보다 낫기 때문이다(2026-08-16 사용자
  // 확정). 그래도 잉크가 뭉개지는 데까지 갈 수는 없어 끝을 둔다.
  const STAFF_PRINT_MIN_SP_MM = 0.8;
  const STAFF_PRINT_MIN_SCALE = Math.round(STAFF_PRINT_MIN_SP_MM * 3.78 * 100 / 18);
  function staffPrintSpMm() {
    const v = $("staffPrintSize") && $("staffPrintSize").value;
    return STAFF_PRINT_SP_MM[v] || STAFF_PRINT_SP_MM.normal;
  }
  // Verovio: 오선 한 칸(px) = 2 × unit(9) × scale/100 · 1mm = 3.78px(96dpi 어림, 아래와 같은 값)
  function staffPrintVrvScale() { return Math.round(staffPrintSpMm() * 3.78 * 100 / 18); }
  // staff-view(대비책) 쪽 배율 — 예전 상수 1.15가 한 칸 2.19mm였으므로 그 비로 옮긴다.
  function staffPrintScale() { return staffPrintSpMm() / 1.9048; }

  function paperWH() {
    const paper = paperSize();
    const landscape = $("orientation").value === "landscape";
    return { w: landscape ? paper.h : paper.w, h: landscape ? paper.w : paper.h };
  }
  function paperMargin() {
    const pct = Math.max(0, Math.min(100, parseFloat($("pageFill").value) || 0));
    return MARGIN_MIN + (MARGIN_BASE - MARGIN_MIN) * (1 - pct / 100);
  }

  // 오선보 그림 하나 → 종이에 앉힌 쪽 목록(SVG 문자열).
  //   box = { x, y, w, h }  종이 안에서 오선보가 앉을 자리(mm). 없으면 여백 안 전체.
  // 되돌려주는 것은 { pages: [{ y0, sysCount }], svgAt(i) } 가 아니라 그냥 쪽 SVG 문자열들.
  function staffSheetPages(scores, opts) {
    opts = opts || {};
    const P = paperWH(), M = paperMargin();
    const box = opts.box || { x: M, y: M, w: P.w - 2 * M, h: P.h - 2 * M };
    // 그림 폭(사용자 단위)은 종이 폭에 비례해 잡는다 — 종이가 좁으면 줄이 짧게 접힌다.
    // 3.78 = 1mm를 그리기 단위 몇으로 볼 것인가(96dpi 어림). 이 값이 곧 '종이에서의 오선 크기'를
    // 정하므로 staffPrintScale()과 짝이다.
    const unitPerMm = 3.78;
    const inner = window.JGB_STAFF.render(scores, {
      width: Math.max(320, box.w * unitPerMm), scale: staffPrintScale()
    });
    if (!inner) return [];
    const m = inner.match(/data-sys-h="([\d.]+)" data-sys-count="(\d+)" data-top="([\d.]+)"/);
    const vb = inner.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    if (!m || !vb) return [];
    const sysH = parseFloat(m[1]), sysN = parseInt(m[2], 10), top = parseFloat(m[3]);
    const W = parseFloat(vb[1]);
    const k = box.w / W;                                   // 사용자 단위 → mm
    const perPage = Math.max(1, Math.floor((box.h / k) / sysH));
    // 줄 단위로 가른다 — 쪽마다 **제 줄만** 싣기 위해서다. 통째로 싣고 viewBox로 오려 내면
    // 그림은 맞게 나오지만 쪽마다 곡 전체를 품게 되어(쪽 수 × 줄 수) 200각짜리에서 파일이
    // 터진다. 가르는 자리는 staff-view가 찍어 둔 <!--sys--> 주석이다.
    const body = inner.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
    const chunks = body.split("<!--sys-->");
    const pre = chunks.shift() || "";     // 줄보다 앞에 그려지는 것(지금은 없다)
    const pages = [];
    for (let i = 0; i < sysN; i += perPage) {
      const n = Math.min(perPage, sysN - i);
      pages.push({
        // 그 쪽에 실린 줄 범위 — 나란히 인쇄가 '어느 각까지 실렸나'를 이걸로 안다
        sys0: i, sysCount: n,
        // 안쪽 <svg>가 그 줄들이 놓인 자리만 보이게 오려 낸다(y 자리는 원래 그대로 두고
        // viewBox를 옮긴다 — 줄마다 좌표를 다시 셈하면 그리기 셈을 여기 옮겨 적는 꼴이 된다)
        svg: "<svg x=\"" + box.x + "\" y=\"" + box.y + "\" width=\"" + box.w +
             "\" height=\"" + (n * sysH * k) + "\" viewBox=\"0 " + (top + i * sysH) + " " +
             W + " " + (n * sysH) + "\" overflow=\"hidden\">" + pre +
             chunks.slice(i, i + n).join("") + "</svg>"
      });
    }
    return pages;
  }

  // ── Verovio 쪽 나눔 — 화면과 같은 조판기가 종이도 접는다 ──
  // staff-view의 staffSheetPages(위)가 줄 경계 주석으로 쪽을 갈랐다면, Verovio는 종이
  // 크기(pageWidth/pageHeight)를 주면 **스스로 쪽을 접는다** — 줄을 반으로 자르지 않는
  // 규칙도 저들이 지킨다. staffSheetPages는 조판기를 못 불러왔을 때의 대비책으로 남는다.
  //   box(mm) 안에 앉는 쪽들을 [{svg}]로 준다 — svg는 종이(mm) 좌표에 앉힌 조각(같은 계약).
  //   measStart = 첫 마디 번호(나란히가 각 범위를 잘라 쪽마다 만들 때 번호가 이어지게).
  function vrvSheetPages(scores, box, measStart) {
    // 3.78 = 1mm를 그리기 단위 몇으로 볼 것인가(96dpi 어림) — staffSheetPages와 같은 값.
    const pxW = box.w * 3.78, pxH = box.h * 3.78;
    const want = staffPrintVrvScale();   // 사용자가 고른 오선 크기 = **위 끝**(이보다 키우지 않는다)
    const opts = function (scale, extra) {
      return Object.assign({
        pageWidth: Math.max(100, Math.round(pxW * 100 / scale)),
        pageHeight: Math.max(100, Math.round(pxH * 100 / scale)),
        scale: scale,
        adjustPageHeight: false,   // 인쇄는 쪽 높이가 한결같아야 한다(화면 칸과 다른 점)
        adjustPageWidth: false, noJustification: false,
        graceFactor: VRV_GRACE,
        breaks: staffPerLine() ? "line" : "auto",   // 화면과 같은 줄 나눔(vrvRender 주석 참고)
        header: "none", footer: "none"
      }, extra || {});
    };
    // ① 자연 폭 재기 — 화면과 같은 수법(vrvRender 주석)을 loadData에 얹는다.
    vrvTk.setOptions(opts(want, { adjustPageWidth: true, noJustification: true }));
    const xml = window.JGB_MUSICXML.build(scores,
      { title: $("title").value, subtitle: $("subtitle").value, measStart: measStart,
        vrv: true });
    if (!vrvTk.loadData(xml)) return [];
    const m = vrvTk.renderToSVG(1, {}).match(/^<svg width="([\d.]+)px"/);
    const need = m ? parseFloat(m[1]) : 0;
    // ② **가로 쪽맞춤** — 종이엔 가로 스크롤이 없으니, 안 들어가면 오선을 줄여 넣는다
    //    (2026-08-16 사용자 요청: "설정대로 다 들어가게, 음표 크기는 많이 줄여도 좋다").
    //    **마디를 대신 나누지는 않는다** — 마디를 어디서 끊을지는 사용자가 정한 것이고
    //    인쇄는 그 설정대로 나와야 한다. 줄이는 데도 끝은 있어 그 아래로는 안 간다.
    let scale = want;
    if (need > pxW && need > 0) {
      scale = Math.max(STAFF_PRINT_MIN_SCALE, Math.floor(want * pxW / need));
    }
    vrvTk.setOptions(opts(scale));
    vrvTk.redoLayout();
    const pages = [];
    const n = vrvTk.getPageCount();
    for (let i = 1; i <= n; i++) {
      // 루트 <svg width="Wpx" height="Hpx">를 종이(mm) 좌표의 상자로 갈아입힌다 —
      // 비율은 pageWidth/Height를 box에서 셈했으니 그대로 맞는다(반올림 오차뿐).
      const svg = vrvPage(i);
      const mm = svg.match(/^<svg width="([\d.]+)px" height="([\d.]+)px"/);
      if (!mm) continue;
      const W = parseFloat(mm[1]), H = parseFloat(mm[2]);
      // 가사 비키기(vrvLyricClear)가 쪽을 늘였으면 종이 높이를 넘지 않게 줄여 앉힌다
      const fitH = Math.min(box.w * H / W, box.h), fitW = fitH * W / H;
      pages.push({
        svg: svg.replace(/^<svg width="[\d.]+px" height="[\d.]+px"/,
          "<svg x=\"" + box.x + "\" y=\"" + box.y + "\" width=\"" + fitW +
          "\" height=\"" + fitH + "\" viewBox=\"0 0 " + W + " " + H + "\"")
      });
    }
    return pages;
  }

  // 쪽 SVG 하나를 종이 크기 상자에 담는다(정간보 페이지와 같은 꼴 — 흰 바탕 + mm viewBox).
  // box를 주면 그 크기의 종이로 감싼다(나란히 인쇄가 방향을 돌려 쓴다). 없으면 지금 종이.
  function paperWrap(innerSvg, box) {
    const P = box || paperWH();
    return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + P.w + " " + P.h +
           "\" class=\"staff-page-svg\"><rect x=\"0\" y=\"0\" width=\"" + P.w + "\" height=\"" +
           P.h + "\" fill=\"#fff\"/>" + innerSvg + "</svg>";
  }

  // 오선보 재료 — 못 만들면 왜인지 알려 주고 멈춘다(인쇄 대화상자가 빈 종이로 뜨는 것보다 낫다)
  function staffScoresOrWarn() {
    try {
      const sc = buildStaffScores();
      const notes = sc.reduce(function (a, s) {
        return a + s.measures.reduce(function (b, m) {
          return b + m.filter(function (n) { return !n.rest; }).length;
        }, 0);
      }, 0);
      if (!notes) { notifyEditor("정간에 율명을 적으면 오선보를 뽑을 수 있습니다."); return null; }
      return sc;
    } catch (err) {
      console.error("오선보를 만들지 못했습니다:", err);
      notifyEditor("이 악보를 오선보로 변환할 수 없습니다.");
      return null;
    }
  }

  // 인쇄용 종이들을 #staffSheet에 깔고 인쇄한다. body.print-staff가 정간보(#sheet)를 감추고
  // 이쪽을 내놓는다 — 인쇄가 끝나면(afterprint) 도로 걷는다.
  // box(mm)를 주면 그 크기의 용지로 인쇄한다 — @page는 render()가 #pageStyle에 써 둔
  // 사용자 종이 방향이라, 나란히 인쇄처럼 방향을 돌려 뽑을 때는 그대로 두면 브라우저가
  // 세로 용지에 가로 그림을 축소해 앉힌다. #pageStyle **뒤에** 오는 style로 덮고
  // 인쇄가 끝나면 비운다(사용자 문서 설정은 한 번도 안 건드린다).
  function printPages(htmlPages, what, box) {
    const holder = $("staffSheet");
    if (!holder || !htmlPages.length) return;
    holder.innerHTML = htmlPages.map(function (s) {
      return "<div class=\"page\">" + s + "</div>";
    }).join("");
    let over = $("printPageStyle");
    if (box) {
      if (!over) {
        over = document.createElement("style");
        over.id = "printPageStyle";
        document.head.appendChild(over);   // #pageStyle보다 뒤라 같은 규칙이면 이쪽이 이긴다
      }
      over.textContent =
        "@page { size: " + box.w + "mm " + box.h + "mm; margin: 0; }\n" +
        "@media print { .page > svg { width: " + box.w + "mm !important; height: " +
        box.h + "mm !important; } }";
    }
    document.body.classList.add("print-staff");
    track("export_print", { v: what });
    const done = function () {
      document.body.classList.remove("print-staff");
      holder.innerHTML = "";
      if (over) over.textContent = "";
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    // afterprint를 안 주는 브라우저 대비 — 인쇄 대화상자는 print()를 막고 서므로 여기 오면 끝난 뒤다
    setTimeout(done, 1000);
  }

  // SVG 문자열 목록 → PNG 파일들(정간보 저장과 같은 300dpi). 종이 크기 상자라 viewBox가 mm다.
  function downloadSvgPngs(svgs, base) {
    const multi = svgs.length > 1;
    svgs.forEach(function (svgText, idx) {
      const vb = (svgText.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) || [0, 210, 297]);
      const pw = parseFloat(vb[1]) || 210, ph = parseFloat(vb[2]) || 297;
      const img = new Image();
      img.onload = function () {
        const s = 300 / 25.4;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(pw * s);
        canvas.height = Math.round(ph * s);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (blob) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = base + (multi ? "-" + (idx + 1) : "") + ".png";
          a.click();
          URL.revokeObjectURL(a.href);
        });
      };
      img.src = "data:image/svg+xml;base64," +
                btoa(unescape(encodeURIComponent(svgText)));
    });
  }

  // 조판기 로드를 기다려야 해서 **프로미스**를 준다 — 준비 전에 눌러도 기다렸다 뽑고,
  // 못 불러오면 staff-view 쪽 나눔으로 물러난다(화면 칸과 같은 규칙).
  // 인쇄용 범례 — 화면과 같은 수법이되 배율이 인쇄 오선 크기다. 종이(mm) 좌표에 앉힌
  // 조각과 그 높이를 준다(높이만큼 본 악보를 아래로 밀어야 하므로).
  // 3.78 = 1mm를 그리기 단위 몇으로 볼 것인가(vrvSheetPages와 같은 값).
  function vrvLegendPiece(score, x, y, maxWmm) {
    const scale = staffPrintVrvScale();
    vrvTk.setOptions({
      scale: scale, pageWidth: Math.max(100, Math.round(maxWmm * 3.78 * 100 / scale)),
      pageHeight: 60000, adjustPageHeight: true, adjustPageWidth: true, noJustification: true,
      breaks: "auto", graceFactor: VRV_GRACE, header: "none", footer: "none"
    });
    if (!vrvTk.loadData(window.JGB_MUSICXML.build([score], { vrv: true }))) return null;
    const svg = vrvPage(1);
    const m = svg.match(/^<svg width="([\d.]+)px" height="([\d.]+)px"/);
    if (!m) return null;
    const w = parseFloat(m[1]) / 3.78, h = parseFloat(m[2]) / 3.78;
    return { h: h, svg: svg.replace(/^<svg width="[\d.]+px" height="[\d.]+px"/,
      "<svg x=\"" + x + "\" y=\"" + y + "\" width=\"" + Math.min(w, maxWmm) +
      "\" height=\"" + h + "\" viewBox=\"0 0 " + parseFloat(m[1]) + " " + parseFloat(m[2]) + "\"") };
  }

  function staffOnlyPages() {
    const scores = staffScoresOrWarn();
    if (!scores) return Promise.resolve([]);
    return vrvReady().then(function (tk) {
      const P = paperWH(), M = paperMargin();
      const box = { x: M, y: M, w: P.w - 2 * M, h: P.h - 2 * M };
      // 장단 범례를 **첫 쪽 맨 위에만** 놓는다(2026-08-21 사용자 확정). 자리는 모든 쪽에서
      // 똑같이 비운다 — 쪽마다 상자가 다르면 조판기가 한 번에 접을 수 없어서다. 그래서
      // 둘째 쪽부터는 위 여백이 그만큼 넓어 보인다(범례 한 줄만큼).
      let legend = null;
      if (tk && jangguStaffOn() && jangguStaffMode() === "legend") {
        const lg = jangguLegendScore();
        if (lg) {
          try { legend = vrvLegendPiece(lg, box.x, box.y, box.w); } catch (e) { legend = null; }
        }
      }
      if (legend) {
        // 조각 높이엔 조판기가 둔 위아래 여백이 이미 들어 있어 틈을 크게 잡을 것이 없다
        const gap = legend.h * 0.15;
        box.y += legend.h + gap;
        box.h -= legend.h + gap;
      }
      const pages = tk ? vrvSheetPages(scores, box, 1) : staffSheetPages(scores, { box: box });
      return pages.map(function (p, i) {
        return paperWrap((legend && i === 0 ? legend.svg : "") + p.svg);
      });
    });
  }
  function printStaffOnly() {
    staffOnlyPages().then(function (pages) { printPages(pages, "staff"); });
  }
  function pngStaffOnly() {
    staffOnlyPages().then(function (pages) {
      if (!pages.length) return;
      track("export_png", { v: "staff" + pages.length + "p" });
      downloadSvgPngs(pages, (($("title").value || "").trim() || "정간보") + "-오선보");
    });
  }

  // ── 나란히 — 한 장을 좌우로 갈라 **왼쪽 오선보 / 오른쪽 정간보** ──
  // 정간보가 종이 오른쪽 끝에서 시작해 왼쪽으로 읽으므로 오른쪽 반을 정간보에 준다.
  // 정간보는 '반 폭 종이'로 **다시 앉혀** 넣는다 — 전체 폭 배치를 그대로 줄이면 아래 반이
  // 통째로 비기 때문. 그래서 종이 칸을 잠깐 반 폭으로 바꿔 render()를 한 번 돌리고,
  // 그린 것을 걷은 뒤 원래 값으로 되돌려 다시 그린다(render는 컨트롤을 읽어 그릴 뿐
  // 저장·되돌리기를 건드리지 않는다).
  // 대응은 **쪽 단위**다: 그 쪽의 정간보에 담긴 각 = 그 쪽 오선보의 마디. 줄 단위까지 맞추려면
  // 각마다 오선 한 줄을 강제해야 하는데, 그러면 짧은 각에서 오선보가 뭉텅뭉텅 빈다.
  // 정간보와 오선보를 한 장에 — 좌우로 나란히(dir "lr", 기본) 또는 위아래로(dir "tb").
  //
  // **놓는 방향이 종이 방향을 정한다**(2026-08-16 사용자 요청): 좌우면 가로로 긴 종이,
  // 위아래면 세로로 긴 종이라야 반쪽이 찌그러지지 않는다. 그래서 사용자의 종이 **크기**는
  // 그대로 쓰되 **방향만** 이 자리에서 돌린다 — 사용자가 세로로 두고 작업하다 좌우 나란히를
  // 눌러도 알아서 가로로 나간다. 인쇄 대화상자의 용지도 함께 돌아야 하므로 printPages에
  // 그 크기를 넘긴다(안 넘기면 @page가 사용자 방향이라 브라우저가 축소해 앉힌다).
  //
  // 짝은 **쪽 단위**다: 그 쪽의 정간보에 담긴 각 = 그 쪽 오선보의 마디(pageGakRanges).
  //   좌우 — **왼쪽 정간보 · 오른쪽 오선보**(2026-08-16 사용자 확정)
  //   위아래 — **위 정간보 · 아래 오선보**
  // 둘 다 **정간보가 먼저**다 — 이 앱이 만드는 것은 정간보이고 오선보는 그것을 옮겨 적은
  // 것이므로, 왼→오른쪽·위→아래로 읽는 종이에서 원본이 앞에 온다. 예전 좌우는 반대였는데
  // (정간보가 제 안에서 오른쪽→왼쪽으로 읽으니 종이 오른쪽 반에 두자는 셈이었다) 그건
  // 정간보 **안**의 방향일 뿐, 두 악보를 나란히 놓는 차례를 정하는 근거가 못 된다.
  function sideBySideBox(dir) {
    const paper = paperSize();
    const lo = Math.min(paper.w, paper.h), hi = Math.max(paper.w, paper.h);
    return dir === "tb" ? { w: lo, h: hi } : { w: hi, h: lo };
  }

  function sideBySidePages(dir) {
    const scores = staffScoresOrWarn();
    if (!scores) return Promise.resolve([]);
    const P = sideBySideBox(dir), M = paperMargin();
    const tb = dir === "tb";
    // 정간보가 받는 반쪽 — 좌우면 반 폭 · 위아래면 반 높이.
    const half = tb ? { w: P.w, h: P.h / 2 } : { w: P.w / 2, h: P.h };
    // 사용자 지정 종이는 60mm가 아래끝이다(그보다 좁으면 배치가 터져 기본값으로 되돌려진다).
    // 반으로 갈라 그 아래로 내려가면 나란히는 애초에 될 일이 아니다.
    if (Math.min(half.w, half.h) < 60) {
      notifyEditor("용지가 좁아 나란히 출력할 수 없습니다.\n용지 크기를 늘린 뒤 다시 시도하십시오.");
      return Promise.resolve([]);
    }

    // ① 정간보를 반쪽 크기로 다시 앉히고 쪽마다 그림과 각 범위를 걷는다.
    //    방향은 잠깐 세로로 둔다 — render가 가로일 때 폭·높이를 뒤집으므로, 가로인 채로
    //    반쪽 크기를 적어 넣으면 뒤집혀 엉뚱한 종이가 된다(사용자 지정은 적은 값 그대로다).
    const keep = { size: $("paperSize").value, w: $("paperW").value, h: $("paperH").value,
                   orient: $("orientation").value };
    const mm = function (v) { return String(Math.round(v * 10) / 10); };
    $("paperSize").value = "custom";
    $("paperW").value = mm(half.w);
    $("paperH").value = mm(half.h);
    $("orientation").value = "portrait";
    let jgPages = [];
    try {
      render();
      jgPages = Array.prototype.map.call($("sheet").querySelectorAll(".page svg"), function (svg, i) {
        const node = svg.cloneNode(true);
        node.querySelectorAll(".no-print").forEach(function (n) { n.remove(); });
        if ($("gakNumMode").value === "screen") {
          node.querySelectorAll(".gak-num").forEach(function (n) { n.remove(); });
        }
        const r = pageGakRanges[i] || { start: 0, end: 0 };
        embedYulFont(node);
        return { xml: new XMLSerializer().serializeToString(node), start: r.start, end: r.end };
      });
    } finally {
      $("paperSize").value = keep.size;
      $("paperW").value = keep.w;
      $("paperH").value = keep.h;
      $("orientation").value = keep.orient;
      render();
    }
    if (!jgPages.length) return Promise.resolve([]);

    // ② 쪽마다 그 각 범위의 오선보를 남은 반쪽에 앉힌다 — 조판은 화면과 같은 Verovio,
    //    **장단 범례는 여기 안 붙인다** — 왼쪽 반쪽의 정간보에 장단 줄이 이미 그려져 있어
    //    같은 것을 한 종이에 두 번 적는 꼴이 된다(2026-08-21).

    //    못 불러왔으면 staff-view(같은 상자·같은 계약이라 갈아끼우기만 하면 된다).
    return vrvReady().then(function (tk) {
      return jgPages.map(function (jp) {
        // 쪽의 **각** 범위를 **마디** 범위로 옮긴다 — 각 하나가 여러 마디로 나뉠 수 있으므로
        // (#staffBar) 각 번호를 그대로 마디 번호로 쓰면 짝이 어긋난다. 안 나누면 1:1이라
        // gakMeasStart가 항등이 되어 예전과 같은 값이 나온다.
        // 마디에 딸린 표들(measBeats·measDg)도 **함께** 잘라야 한다 — 안 자르면 쪽 안의
        // 마디 번호로 곡 전체의 표를 읽어 박자표·빔이 밀린다.
        const cut = scores.map(function (s) {
          const gm = s.gakMeasStart;
          const a = gm && gm[jp.start] != null ? gm[jp.start] : jp.start;
          const b = gm && gm[jp.end] != null ? gm[jp.end] : jp.end;
          return Object.assign({}, s, {
            measures: s.measures.slice(a, b),
            measBeats: (s.measBeats || []).slice(a, b),
            measDg: (s.measDg || []).slice(a, b),
            // 장구는 성부가 둘이라 measures만 자르면 북편이 곡 전체인 채로 남는다
            lanes: s.lanes && s.lanes.map(function (L) { return L.slice(a, b); }),
            measFrom: a
          });
        });
        // 오선보 상자 — 바깥은 여백 M, 가운데(정간보와 맞닿는 쪽)는 그 절반만 둔다.
        // 좌우·위아래 어느 쪽이든 **정간보가 앞(왼쪽·위)이고 오선보가 뒤**다.
        const box = tb ? { x: M, y: half.h + M * 0.5, w: P.w - 2 * M, h: half.h - M * 1.5 }
                       : { x: half.w + M * 0.5, y: M, w: half.w - M * 1.5, h: P.h - 2 * M };
        // 마디 번호는 그 쪽 첫 마디부터 — 쪽마다 잘라 만들어도 번호가 곡 전체로 이어진다
        const staffPages = tk ? vrvSheetPages(cut, box, (cut[0] && cut[0].measFrom || 0) + 1)
                              : staffSheetPages(cut, { box: box });
        // 각이 많아 반쪽에 다 안 들어가면 첫 쪽만 넣는다 — 넘치는 줄은 잘린다.
        // 한 쪽에 정간보 각이 몇이나 들어가나는 정간보 배치가 정하므로, 여기서 더 나누면
        // 짝지은 정간보와 어긋난다(짝이 맞는 것이 이 인쇄의 전부다).
        const staffSvg = staffPages.length ? staffPages[0].svg : "";
        // 정간보 쪽 그림을 제 반쪽에 통째로 앉힌다(제 viewBox가 반쪽 종이라 그대로 들어간다)
        const jgSvg = jp.xml.replace(/^<svg /,
          "<svg x=\"0\" y=\"0\" width=\"" + half.w +
          "\" height=\"" + half.h + "\" ");
        return paperWrap(staffSvg + jgSvg, P);
      });
    });
  }
  // 나란히 놓는 방향 — 메뉴 안 고르는 칸. 뽑을 때 한 번 고르는 값이라 문서에 저장하지 않는다
  // (오선 크기와 달리 종이에 남는 성질이 아니라 '이번에 어떻게 뽑을까'라서).
  function sideDir() {
    const v = $("staffSideDir") && $("staffSideDir").value;
    return v === "tb" ? "tb" : "lr";
  }

  function printSideBySide(dir) {
    sideBySidePages(dir).then(function (pages) {
      printPages(pages, "side-" + (dir || "lr"), sideBySideBox(dir));
    });
  }
  function pngSideBySide(dir) {
    sideBySidePages(dir).then(function (pages) {
      if (!pages.length) return;
      track("export_png", { v: "side" + (dir || "lr") + pages.length + "p" });
      downloadSvgPngs(pages, (($("title").value || "").trim() || "정간보") + "-나란히");
    });
  }

  if ($("btnStaff")) {
    $("btnStaff").addEventListener("click", function () {
      applyStaffOpen(!staffOpen);
      if (staffOpen) track("staff_open");
    });
    // **마우스가 얹히면 미리 불러 둔다** — 6.7MB wasm이라 누르고 나서 받기 시작하면 3초쯤
    // 기다린다. 얹었다 말면 그만이므로 손해가 없고, 누를 때쯤엔 대개 준비가 끝나 있다.
    // 오선보를 안 쓰는 사람은 이 버튼에 손이 안 가므로 지연 로드의 뜻도 그대로다.
    ["mouseenter", "touchstart"].forEach(function (ev) {
      $("btnStaff").addEventListener(ev, function () { loadVerovio(); }, { passive: true });
    });
    $("staffClose").addEventListener("click", function () { applyStaffOpen(false); });
    $("staffZoomIn").addEventListener("click", function () { setStaffZoom(staffZoom + 0.15); });
    $("staffZoomOut").addEventListener("click", function () { setStaffZoom(staffZoom - 0.15); });
    // 저장해 둔 보기 설정 되살리기 — 열림은 뺀다(늘 닫힌 채 시작). 값이 이상하면 그냥 무시하고
    // 기본값으로 둔다: 보기 설정 하나 때문에 앱이 안 뜨면 안 된다.
    try {
      const pref = JSON.parse(localStorage.getItem(STAFF_LS_KEY) || "null");
      if (pref && typeof pref === "object") {
        if (typeof pref.zoom === "number" && isFinite(pref.zoom)) setStaffZoom(pref.zoom, true);
        if (typeof pref.height === "number" && isFinite(pref.height) && pref.height > 0) {
          setStaffHeight(pref.height, true);
        }
      }
    } catch (e) {}
    // 오선보 출력 — 버튼은 오른쪽 레일의 [출력] 메뉴에 있다(2026-08-26에 옮겼다: 예전엔
    // 이 창 머리줄의 [출력 ▾]라 '오선보를 뽑으려면 창부터 열어야 한다'는 숨은 규칙이 있었다).
    // 배선은 그대로 여기 둔다 — 이 블록은 창 열림과 무관하게 시작할 때 한 번 돈다.
    $("staffPrint").addEventListener("click", printStaffOnly);
    $("staffPng").addEventListener("click", pngStaffOnly);
    // 나란히 — 놓는 방향이 종이 방향까지 정한다(좌우=가로 · 위아래=세로). 예전엔 방향이
    // 명령 이름에 들어가 넷이었는데, 메뉴 안 고르는 칸(#staffSideDir)으로 옮겨 둘로 줄였다.
    $("staffPrintSide").addEventListener("click", function () { printSideBySide(sideDir()); });
    $("staffPngSide").addEventListener("click", function () { pngSideBySide(sideDir()); });
    // 정간을 무엇으로 보나 · 조표·박자표를 무엇으로 적나 · 마디를 어떻게 끊나 · 한 줄에 몇
    // 마디 — 다섯 다 문서 값이라 saveState까지 부른다(배율·높이는 브라우저별 보기 설정이라
    // 다른 자리에 산다).
    $("staffUnit").addEventListener("change", function () { staffDraw(); saveState(); });
    $("staffKey").addEventListener("change", function () { staffDraw(); saveState(); });
    $("staffTime").addEventListener("change", function () { staffDraw(); saveState(); });
    $("staffBar").addEventListener("change", function () { staffDraw(); saveState(); });
    $("staffJanggu").addEventListener("change", function () { staffDraw(); saveState(); });
    // 인쇄 오선 크기는 화면을 안 바꾼다 — 종이에만 걸리므로 다시 그리지 않는다
    $("staffPrintSize").addEventListener("change", saveState);
    $("staffPerLine").addEventListener("change", function () { staffDraw(); saveState(); });
    // 창 폭이 바뀌면 줄 나눔이 달라지므로 다시 그린다(열려 있을 때만).
    window.addEventListener("resize", scheduleStaff);
    // 높이 끌기 — #melodyResizer와 같은 손놀림. 위로 끌면 커진다.
    const grip = $("staffResizer");
    grip.addEventListener("mousedown", function (e) {
      e.preventDefault();
      const y0 = e.clientY, h0 = $("staffPane").offsetHeight;
      if (entryFrame) entryFrame.style.pointerEvents = "none";
      // 끄는 동안에는 저장하지 않는다 — 손을 뗄 때 한 번만(마우스가 움직일 때마다
      // localStorage를 쓰면 끌기가 뻑뻑해진다).
      const move = function (ev) { setStaffHeight(h0 + (y0 - ev.clientY), true); };
      const up = function () {
        document.removeEventListener("mousemove", move);
        document.removeEventListener("mouseup", up);
        if (entryFrame) entryFrame.style.pointerEvents = "";
        else saveStaffPrefs();
        staffDraw();   // 높이가 바뀌면 보이는 줄 수가 달라진다
      };
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    });
  }

  // ---------- 저장 / 불러오기 ----------
  const CTRL_IDS = ["paperSize", "paperW", "paperH", "orientation", "beats", "gakBeats", "gakPerRow", "stackCount", "stackAuto", "gakCount",
    "daegang", "daegangLine", "noteMode", "sizeScale", "pageFill", "noteScale", "lyricsScale", "cellSize", "gakGap", "bandGap", "header", "frame", "lyricsLane",
    "title", "titleSize", "titleOffset", "titleOffsetX", "titleSpacing",
    "subtitle", "subSize", "subOffset", "subOffsetX", "subSpacing", "titleFont", "titleLayout", "titleGakWidth",
    "hwangPitch", "tempoBpm", "playJanggu", "playSigimsae", "playFromGak", "tempoBpmGak", "tempoBpmGakMax", "wantJangdan", "wantTempo", "lyricsFont", "palSound", "palInsert", "joPreset", "yulFont", "pageNumPos", "gakNumMode", "gakNumPos",
    "gakNameSize", "gakNameGap", "gakNameHanja", "tempoSize", "tempoGap", "tempoSpacing", "tempoOffX", "tempoNumStyle",
    "scoreView", "staffUnit", "staffKey", "staffTime", "staffBar", "staffPerLine", "staffJanggu", "staffPrintSize"];
  const LS_KEY = "jgb_state_v1";
  // 문서에 딸린 칸의 **기본값** — 페이지가 처음 그려진 그대로(HTML의 value/checked)를 한 번
  // 떠 둔다. 문서를 들일 때(applyState) 그 문서에 **없는 칸은 이 값으로 되돌린다.**
  // ★ 안 되돌리면 앞서 보던 악보의 값이 그대로 남는다 — 남창계면 두거(각0이 5정간인 가곡)를
  //   열고 이어서 늴리리야를 열면 **늴리리야의 첫 각이 5정간으로 그려졌다**(2026-08-26 실측:
  //   늴리리야 파일엔 gakBeats가 없는데 화면엔 앞 문서의 "1:5, 16:11"이 남아 있었다).
  //   각 길이가 틀리면 악보가 통째로 다른 곡이 된다. 예전엔 staffUnit 같은 몇 칸만 손으로
  //   되돌리고 있었는데, 그 목록에 없는 칸(gakBeats·daegang·title·joPreset…)이 다 새고 있었다.
  //   여기서 한 번에 막으므로 **손으로 적던 예외 목록은 지웠다 — 되살리지 말 것.**
  // 뜨는 자리가 CTRL_IDS 바로 아래인 건, 이 시점의 DOM 값이 곧 HTML에 적힌 기본값이기
  // 때문이다(문서를 들이거나 그리는 일은 전부 이 아래·init에서 일어난다).
  const CTRL_DEFAULTS = {};
  CTRL_IDS.forEach(function (id) {
    const el = $(id);
    if (!el) return;
    CTRL_DEFAULTS[id] = (el.type === "checkbox") ? el.checked : el.value;
  });

  // 이 문서가 서버에 게시된 것이라면 그 게시물 id(js/cloud.js가 읽고 쓴다).
  // **수정 토큰은 여기 두지 않는다** — 권한은 게시한 브라우저의 localStorage에만 있어야 하고,
  // 문서에 실으면 파일(.jgb.json)·링크를 타고 남의 손에 그대로 넘어간다.
  // id를 문서 상태에 두는 까닭: '새 문서·불러오기·되돌리기·링크 열기'가 저마다 따로 챙기지
  // 않아도 정체성이 문서를 따라다녀 저절로 맞는다. 남의 파일을 열면 그 사람의 id가 딸려오지만
  // 토큰이 없어 갱신은 못 하고 새 게시로 흐르며, 그때 이 값이 '원본'으로 기록된다.
  let pubId = null;

  function collectState() {
    stashActivePart();   // 전역 작업 사본(melodyFull 등)을 파트 목록에 되써 넣고 나서 뜬다
    viewLayouts[layoutView] = grabViewLayout();   // 지금 보기의 레이아웃도 제 프로필에
    const c = {};
    CTRL_IDS.forEach(function (id) {
      const el = $(id);
      c[id] = (el.type === "checkbox") ? el.checked : el.value;
    });
    const at = document.querySelector(".tab.active");
    // v:2 — 선율·곁줄·정간 서식·악기가 parts[]로 들어갔다(총보). 옛 v1의 루트
    // melody·lyrics·cellStyles·ornInstrument는 더 안 쓰고, 읽기(applyState)만 남긴다.
    return { v: 2, controls: c, jangdan: $("jangdan").value,
             staffEntry: entrySource && entryMatches() ? entrySource : undefined,
             parts: parts, activePart: activePart, viewLayouts: viewLayouts, gakUserSet: gakUserSet,
             daegangAuto: daegangAuto, activeTab: at ? at.getAttribute("data-tab") : "input",
             customTexts: customTexts, palZoom: palZoom, ornPalZoom: ornPalZoom, edFontPx: edFontPx,
             melInput: inputMode, ornAddMap: ornAddMap, ornAddMaps: ornAddMaps,
             symRecent: symRecent,
             tempoBpmUserSet: tempoBpmUserSet, pubId: pubId,
             gakNames: gakNames, gakNameOffs: gakNameOffs, leftDockW: leftDockW };
  }

  function applyState(s) {
    if (!s || !s.controls) return;
    if (listenSession) exitListenMode();
    symSearchReturn = null;
    if (entrySource || s.staffEntry) staffEntryPanel(s.staffEntry);
    // **문서에 없는 칸은 기본값으로 되돌린다**(CTRL_DEFAULTS 주석 참고) — 건너뛰면 앞서 보던
    // 악보의 값이 남아, 다른 악보를 열었을 때 각 길이·조·제목 같은 것이 뒤섞인다.
    CTRL_IDS.forEach(function (id) {
      const el = $(id);
      if (!el) return;
      const v = (id in s.controls) ? s.controls[id] : CTRL_DEFAULTS[id];
      if (el.type === "checkbox") el.checked = !!v;
      else el.value = (v == null ? "" : v);
    });
    // 예전에 저장된 "이미지" 표기 옵션은 제거됐으므로 폰트(한자)로 대체
    if (!$("noteMode").value) $("noteMode").value = "font";
    if (!["solid", "dashed", "double"].includes($("daegangLine").value)) $("daegangLine").value = "solid";
    if (typeof s.jangdan === "string") $("jangdan").value = s.jangdan;   // 장단은 곡에 하나(공유)
    // 파트 — v2는 parts[]. v1(옛 저장분·파일·박제된 링크)은 루트의 단일 선율·곁줄·서식을
    // 파트 1개로 승계한다(tempoBpm 승계와 같은 관례 — 옛 문서는 그대로 열려야 한다).
    if (Array.isArray(s.parts) && s.parts.length) {
      parts = s.parts.map(sanitizePart).filter(Boolean);
    } else {
      parts = [sanitizePart({ melody: s.melody, lyrics: s.lyrics,
        cellStyles: s.cellStyles, instrument: s.ornInstrument })];
    }
    if (!parts.length) parts = [newPart()];
    nextPartId = parts.reduce(function (m, p) { return Math.max(m, p.id + 1); }, nextPartId);
    activePart = Math.min(Math.max(0, parseInt(s.activePart, 10) || 0), parts.length - 1);
    hydrateActivePart();   // melodyFull·lyricsFull·cellStyles·ornInstrument가 활성 파트를 따라간다
    renderPartsList();
    // 보기별 레이아웃 — controls에는 저장 당시 보기의 작업 사본이 실려 있으므로,
    // layoutView를 그 보기로 맞춰 두면 다음 전환 때 제 프로필에 stash된다.
    viewLayouts = { part: null, score: null };
    if (s.viewLayouts && typeof s.viewLayouts === "object") {
      ["part", "score"].forEach(function (k) {
        const o = s.viewLayouts[k];
        if (!o || typeof o !== "object") return;
        const c2 = {};
        VIEW_LAYOUT_IDS.forEach(function (id) { if (id in o) c2[id] = o[id]; });
        viewLayouts[k] = c2;
      });
    }
    layoutView = scoreViewOn() ? "score" : "part";
    // 총보 곁줄 표시 기본 끔(syncViewLayout 주석) — 저장분에 **값이 없을 때만** 끈다.
    // 적혀 있으면 사람이 정한 것이라 그대로 둔다.
    if (layoutView === "score" && !(s.controls && "lyricsLane" in s.controls)) $("lyricsLane").checked = false;
    if (viewLayouts.score && !("lyricsLane" in viewLayouts.score)) viewLayouts.score.lyricsLane = false;
    edPage = 0; edRange = null; edLyRange = null;
    gakUserSet = !!s.gakUserSet;
    daegangAuto = s.daegangAuto || "";
    // 게시물 id — 꼴이 이상하면 조용히 버린다(남이 손댄 파일도 그냥 열려야 한다)
    pubId = (typeof s.pubId === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(s.pubId)) ? s.pubId : null;
    if (s.activeTab) applyActiveTab(s.activeTab);
    customTexts = Array.isArray(s.customTexts) ? s.customTexts : [];
    nextTextId = customTexts.reduce(function (m, t) { return Math.max(m, (t.id || 0) + 1); }, 1);
    textSel = null;
    gakNames = (s.gakNames && typeof s.gakNames === "object") ? s.gakNames : {};
    gakNameOffs = (s.gakNameOffs && typeof s.gakNameOffs === "object") ? s.gakNameOffs : {};
    renderGakNameList();
    // 시김새 우선순위 악기는 파트 소속이 됐다(위 hydrate가 정함) — 셀렉트만 따라 맞춘다
    document.querySelectorAll(".orn-instrument").forEach(function (el2) { el2.value = ornInstrument; });
    buildLyricSymPal();
    palZoom = typeof s.palZoom === "number" ? Math.max(0.6, Math.min(2, s.palZoom)) : 1;
    ornPalZoom = typeof s.ornPalZoom === "number" ? Math.max(0.6, Math.min(2, s.ornPalZoom)) : 1;
    edFontPx = typeof s.edFontPx === "number" ? Math.max(10, Math.min(26, s.edFontPx)) : 14;
    applyPalZoom(); applyOrnPalZoom(); applyEdFont();
    const validStems = new Set(ORN_ADD_ALL.map(function (o) { return o.s; }));
    function sanitizeAddMap(arr) {
      if (!Array.isArray(arr) || arr.length !== ORN_ADD_KEYS.length) return null;
      return arr.map(function (stem) { return (stem && validStems.has(stem)) ? stem : null; });
    }
    // 악기별 번들 복원 — 모르는 악기 키·깨진 배열은 조용히 버린다.
    ornAddMaps = {};
    if (s.ornAddMaps && typeof s.ornAddMaps === "object") {
      Object.keys(s.ornAddMaps).forEach(function (inst) {
        if (inst !== "all" && !INSTRUMENT_PRIORITY[inst]) return;
        const arr = sanitizeAddMap(s.ornAddMaps[inst]);
        if (arr) ornAddMaps[inst] = arr;
      });
    }
    // 옛 저장분(번들 없이 단일 ornAddMap)은 그때 보던 악기 번들로 승계
    if (!ornAddMaps[ornInstrument]) {
      const legacy = sanitizeAddMap(s.ornAddMap);
      if (legacy) ornAddMaps[ornInstrument] = legacy;
    }
    ornAddMap = ornAddMaps[ornInstrument] ? ornAddMaps[ornInstrument].slice() : ornAddDefault();
    rebuildOrnAddKeyMap();
    // 빠르기 — 옛 저장분엔 표기용 칸(tempoBpmGak)이 없고 재생 BPM 하나뿐이었다. 그때는 둘이
    // 늘 같은 값이었으므로 재생 BPM을 표기 최소값으로 승계해야 악보가 예전 그대로 나온다.
    if (s.controls && !("tempoBpmGak" in s.controls) && ("tempoBpm" in s.controls)) {
      $("tempoBpmGak").value = s.controls.tempoBpm;
    }
    tempoBpmUserSet = !!s.tempoBpmUserSet;
    // 최근 쓴 기호(줄별) — 옛 저장분엔 없으니 없으면 빈 목록. 모르는 줄 이름은 버린다.
    symRecent = { mel: [], lyric: [], jd: [] };
    if (s.symRecent && typeof s.symRecent === "object") {
      Object.keys(symRecent).forEach(function (lane) {
        const arr = s.symRecent[lane];
        if (Array.isArray(arr)) {
          symRecent[lane] = arr.filter(function (x) { return typeof x === "string"; })
            .slice(0, SYM_RECENT_MAX);
        }
      });
    }
    // 에디터 모드 임시 비활성화 — 상단바 #modeBox도 숨겨져 있어(index.html) 저장 상태가
    // editor여도 직접 입력으로 연다. 되살릴 때 아래 원래 줄로 복원:
    // inputMode = s.melInput === "direct" ? "direct" : "editor";
    inputMode = "direct";
    // 옛 ribbonPos(top/left) 설정은 무시하고 왼쪽 탭 패널로 연다.
    leftDockW = typeof s.leftDockW === "number" ? Math.max(LEFTDOCK_MIN, s.leftDockW) : null;
    applyLeftDockW();
    applyInputMode();
    $("pianoBase").value = $("hwangPitch").value;   // 황 음고 셀렉트는 기준음과 한 값
  }

  function applyActiveTab(name) {
    const valid = Array.from(document.querySelectorAll(".tab"))
      .some(function (b) { return b.getAttribute("data-tab") === name; });
    if (!valid) name = "doc";
    document.querySelectorAll(".tab").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === name);
    });
    document.querySelectorAll(".tabpanel").forEach(function (p) {
      p.classList.toggle("active", p.getAttribute("data-tab") === name);
    });
    segThumb(document.querySelector("#sidebar > .tabs"), ".tab.active");
  }

  // 되돌리기(Cmd/Ctrl+Z)는 '문서 내용' 변경만 밟는다 — 지금 보고 있는 탭, 입력 방식,
  // 팔레트 크기/글자 크기, 시김새 단축키 배정 같은 UI 상태는 스냅샷 비교·복원 양쪽에서
  // 모두 빼서, 팔레트를 열고 닫거나 모드를 바꾼 것이 되돌리기 단계로 남지 않게 한다.
  // (localStorage에는 UI 상태까지 통째로 저장한다 — 새로고침 복원용이라 목적이 다름.)
  const UNDO_UI_KEYS = ["activeTab", "palZoom", "ornPalZoom", "edFontPx", "melInput", "ribbonPos", "ornAddMap", "ornAddMaps"];
  function docJsonOf(state) {
    const s = Object.assign({}, state);
    UNDO_UI_KEYS.forEach(function (k) { delete s[k]; });
    return JSON.stringify(s);
  }
  function saveState() {
    if (entrySource) {
      if (!entryMatches()) endStaffEntry();
      else if (!entryBase) entryBase = entryKey();
    }
    try {
      const full = collectState();
      localStorage.setItem(LS_KEY, JSON.stringify(full));
      pushUndo(docJsonOf(full));
    } catch (e) {}
  }

  // ---------- 전역 되돌리기 (Cmd/Ctrl+Z · Shift+Cmd/Ctrl+Z) ----------
  // 문서 내용 스냅샷(docJsonOf)을 스택에 쌓는다. 스택 맨 위 = 현재 상태.
  // 브라우저 내장 undo는 값을 코드로 갈아끼우는 순간 무효가 되므로 앱이 직접 관리한다.
  const UNDO_MAX = 100;
  let undoStack = [], redoStack = [];
  let undoPending = null, undoTimer = null, undoApplying = false;

  function pushUndo(json) {
    if (undoApplying) return;   // undo/redo로 복원하는 중의 저장은 새 단계가 아님
    if (undoStack.length && undoStack[undoStack.length - 1] === json && undoPending == null) return;
    // 타이핑 같은 연속 변경은 600ms 묶어서 한 단계로
    undoPending = json;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(commitUndoSnapshot, 600);
  }
  function commitUndoSnapshot() {
    clearTimeout(undoTimer); undoTimer = null;
    if (undoPending == null) return;
    if (undoStack[undoStack.length - 1] !== undoPending) {
      undoStack.push(undoPending);
      if (undoStack.length > UNDO_MAX) undoStack.shift();
      redoStack.length = 0;   // 새 변경이 확정되면 다시하기 갈래는 사라짐
    }
    undoPending = null;
  }
  // 스냅샷을 화면 전체에 복원 (불러오기와 같은 절차)
  function restoreFromState(s) {
    applyState(s);
    buildPalette();
    render();
    refreshEditorSlices();
    if (inputMode === "editor") syncActiveFromCursor();
    renderTextList();
    hideTextPanel();
  }
  // 스냅샷엔 UI 상태가 없으므로, 복원 직전에 '지금' UI 상태를 채워 넣어 그대로 유지시킨다
  // — 안 그러면 applyState가 빠진 필드를 기본값으로 되돌려 탭/모드/크기가 튀어버린다.
  function restoreDocJson(json) {
    const s = JSON.parse(json);
    const cur = collectState();
    UNDO_UI_KEYS.forEach(function (k) { s[k] = cur[k]; });
    undoApplying = true;
    try { restoreFromState(s); } finally { undoApplying = false; }
  }
  function undoGlobal() {
    if (cellEditInput) commitCellEditor(false);   // 정간 인라인 편집 중이면 먼저 확정
    commitUndoSnapshot();                          // 묶는 중이던 변경을 한 단계로 확정
    if (undoStack.length < 2) return;
    redoStack.push(undoStack.pop());
    restoreDocJson(undoStack[undoStack.length - 1]);
  }
  function redoGlobal() {
    if (cellEditInput) commitCellEditor(false);
    commitUndoSnapshot();
    if (!redoStack.length) return;
    const json = redoStack.pop();
    undoStack.push(json);
    restoreDocJson(json);
  }
  document.addEventListener("keydown", function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (listenSession || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "z") { e.preventDefault(); if (e.shiftKey) redoGlobal(); else undoGlobal(); }
    else if (k === "y") { e.preventDefault(); redoGlobal(); }
  });

  function exportFile() {
    track("export_file");
    const blob = new Blob([JSON.stringify(collectState(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = ($("title").value.trim() || "정간보") + ".jgb.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importFile(file) {
    const fr = new FileReader();
    fr.onload = function () {
      try {
        restoreFromState(JSON.parse(fr.result));   // 불러오기도 한 단계로 쌓여 되돌릴 수 있음
        track("import_file");
      } catch (e) { notifyEditor("불러오기 실패: 올바른 정간보 파일이 아닙니다."); }
    };
    fr.readAsText(file);
  }

  // ---------- 임시 저장 (이 컴퓨터 localStorage 슬롯) ----------
  const SNAP_KEY = "jgb_snapshots_v1";
  const SNAP_MAX = 30;
  function loadSnaps() {
    try { const a = JSON.parse(localStorage.getItem(SNAP_KEY)); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function saveSnaps(list) {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(list)); return true; }
    catch (e) { notifyEditor("임시 저장 실패: 브라우저 저장 공간이 가득 찼습니다. 오래된 임시 저장을 삭제하십시오."); return false; }
  }
  function fmtSnapTime(iso) {
    const d = new Date(iso), p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "." + p(d.getMonth() + 1) + "." + p(d.getDate())
      + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function snapSave() {
    track("save_snapshot");
    const list = loadSnaps();
    const now = new Date().toISOString();
    const name = $("snapName").value.trim()
      || (($("title").value.trim() || "제목 없음") + " — " + fmtSnapTime(now));
    list.unshift({ id: Date.now(), name: name, time: now, state: collectState() });
    while (list.length > SNAP_MAX) list.pop();
    if (saveSnaps(list)) { $("snapName").value = ""; renderSnapList(); }
  }
  function renderSnapList() {
    const wrap = $("snapList");
    if (!wrap) return;
    wrap.innerHTML = "";
    const list = loadSnaps();
    if (!list.length) {
      const d = document.createElement("div");
      d.className = "snap-empty";
      d.textContent = "임시 저장 내역이 없습니다.";
      wrap.appendChild(d);
      return;
    }
    // 레일 [불러오기] 메뉴 안의 목록(2026-10-12 — 예전 설정 › 보관 탭). 줄 전체가 '불러오기'
    // 버튼이고(누르면 메뉴가 닫힌다) ×만 메뉴를 열어 둔 채 지운다(data-keep, wireTopMenu).
    list.forEach(function (s) {
      const row = document.createElement("div"); row.className = "snap-item";
      const load = document.createElement("button");
      load.type = "button"; load.className = "snap-load"; load.title = s.name + " 불러오기";
      const nm = document.createElement("span"); nm.className = "snap-name"; nm.textContent = s.name;
      const tm = document.createElement("span"); tm.className = "snap-time"; tm.textContent = fmtSnapTime(s.time);
      load.appendChild(nm); load.appendChild(tm);
      load.addEventListener("click", function () { restoreFromState(s.state); });
      const del = document.createElement("button");
      del.type = "button"; del.className = "snap-del"; del.textContent = "×"; del.title = "삭제";
      del.setAttribute("data-keep", "");
      del.addEventListener("click", function () {
        if (!confirmEditor("‘" + s.name + "’ 임시 저장본을 삭제하시겠습니까?")) return;
        saveSnaps(loadSnaps().filter(function (x) { return x.id !== s.id; }));
        renderSnapList();
        if (!loadSnaps().length) { $("importPop").classList.remove("on"); $("btnImport").classList.remove("on"); }
      });
      row.appendChild(load); row.appendChild(del);
      wrap.appendChild(row);
    });
  }
  $("snapSaveBtn").addEventListener("click", snapSave);
  $("snapName").addEventListener("keydown", function (e) {
    if (e.isComposing || e.keyCode === 229) return;   // 한글 IME 조합 중 Enter 무시
    if (e.key === "Enter") {
      e.preventDefault(); snapSave();
      $("exportPop").classList.remove("on"); $("btnExport").classList.remove("on");
    }
  });
  renderSnapList();

  function onFormChange() {
    syncFullFromEditor();     // 에디터에 타이핑 중이던 내용을 먼저 원본에 반영
    syncLyricsFromEditor();
    reconcileMelody(); reconcileJangdan(); reconcileLyrics();
    render();
    refreshEditorSlices();
  }

  // ---------- 남이 준 악보 들이기 (링크·게시물 공용) ----------
  // 받은 악보를 화면에 들이는 절차는 출처가 무엇이든 같다: 작업 중이던 문서가 있으면 먼저
  // 묻고, '저장하고 열기'면 그 문서를 보관함에 자동 저장한 뒤 교체하고, '저장하지 않고
  // 열기'면 그냥 교체한다. 링크(#s=)가 쓰던 절차를 그대로 뽑아 둔 것으로, 뒤에 붙는 게시물
  // 열기(js/cloud.js)도 이 길을 타야 한다 — '남의 악보가 내 작업을 조용히 덮지 않는다'는
  // 약속은 출처가 늘 때마다 다시 쓸 것이 아니다.
  // 세 갈래(저장 후 열기/저장 없이 열기/취소)라 confirm() 하나로는 못 물어 #adoptModal을 쓴다
  // — 예전엔 취소 하나가 '안 열기'와 '저장 없이 열기'를 다 못 맡아 후자가 아예 없었다.
  function askAdopt(openMsg) {
    return new Promise(function (resolve) {
      $("adoptMsg").textContent = openMsg;
      $("adoptModal").style.display = "flex";
      function done(v) {
        $("adoptModal").style.display = "none";
        $("adoptSave").onclick = $("adoptDiscard").onclick = $("adoptCancel").onclick = null;
        resolve(v);
      }
      $("adoptSave").onclick = function () { done("save"); };
      $("adoptDiscard").onclick = function () { done("discard"); };
      $("adoptCancel").onclick = function () { done("cancel"); };
    });
  }
  // 반환값 false = 사용자가 취소 → 부른 쪽은 아무것도 바꾸지 말 것. 비동기(모달 응답을
  // 기다림)라 부르는 쪽도 await/then으로 받아야 한다.
  async function adoptState(state, hadWork, openMsg, snapTag) {
    if (hadWork) {
      const choice = await askAdopt(openMsg);
      if (choice === "cancel") return false;
      if (choice === "save") {
        const list = loadSnaps();
        list.unshift({ id: Date.now(), name: (($("title").value.trim() || "제목 없음") + " — " + snapTag),
          time: new Date().toISOString(), state: collectState() });
        while (list.length > SNAP_MAX) list.pop();
        saveSnaps(list); renderSnapList();
      }
    }
    restoreFromState(state);
    return true;
  }

  // ---------- 바깥에 여는 문서 훅 (window.jgbDoc) ----------
  // app.js는 단일 IIFE라 바깥에서 속을 들여다볼 수 없다. 나중에 붙는 기능(서버 게시
  // js/cloud.js 등)이 이 파일을 고치지 않고도 문서를 읽고 들일 수 있도록 꼭 필요한 것만
  // 내놓는다 — window.jgbShareLink·window.jgbTrack과 같은 성격의 창구다.
  // 여기 없는 것이 곧 경계다: 렌더러·팔레트·내부 상태는 바깥에서 못 만진다.
  window.jgbDoc = {
    state: collectState,                                    // 지금 문서 전체 (서버에 올릴 것)
    adopt: adoptState,                                      // 받은 문서를 화면에 들이기
    hasSavedWork: function () { return restored; },          // 들이기 전에 물어봐야 하는 상태인가
    title: function () { return $("title").value.trim(); },  // 목록·파일 이름에 쓰는 제목
    pubId: function () { return pubId; },                    // 이 문서가 어느 게시물인지
    // 게시 직후 부른다. 토큰은 받지 않는다 — 수정 권한은 문서가 아니라 브라우저에 있다.
    setPubId: function (id) { pubId = (typeof id === "string" && id) ? id : null; saveState(); },
    // 이 문서에 앱이 못 읽는 자리가 몇 **군데**인가(글자 수가 아니라 이어진 덩이 수).
    // 게시 창이 올리기 전에 한 줄로 알려 주는 데 쓴다 — 세는 자는 선율 에디터가 빨간
    // 바탕을 깔 때 쓰는 그 함수 그대로다.
    // 악보 SVG 사본에 율명 서체를 박아 넣는다(그림으로 옮기기 직전에 — embedYulFont 주석).
    // 공유마당 미리보기(cloud.js makeThumb)가 PNG 저장과 같은 글씨가 나오게 쓴다.
    embedFonts: embedYulFont,
    badCount: function () {
      stashActivePart();
      let n = 0;
      parts.forEach(function (p) {
        const fb = melodyBadFlags(p.melody || "");
        for (let i = 0; i < fb.bad.length; i++) if (fb.bad[i] && !fb.bad[i - 1]) n++;
      });
      return n;
    },
  };

  // ---------- 링크 공유 (문서를 URL 해시에 담기) ----------
  // ★ **[링크] 버튼은 2026-08-26에 없앴다**(사용자 확정) — [게시]가 같은 일을 더 잘한다:
  //   주소가 짧아 메신저에서 안 잘리고, 올린 뒤에도 같은 주소로 고칠 수 있으며, 공유마당에
  //   오른다. 링크는 우락 전곡이 2,000자를 넘어 잘리기 일쑤였다.
  //   **읽는 쪽(consumeShareHash)은 남긴다** — 이미 글·메신저에 박제된 `#s=…` 링크가 계속
  //   열려야 하기 때문이다. 만드는 쪽(shareLinkBuild)도 그 짝을 검증할 창구로 남는다.
  //   되살릴 일이 생기면 버튼과 shareLinkCopy만 다시 붙이면 된다.
  // 문서 전체(collectState)를 deflate로 압축해 주소의 해시에 싣는다:
  //   https://umulsai.com/#s=1.<base64url>
  // 해시는 서버로 전송되지 않으므로 정적 페이지 그대로 동작한다(서버·계정 불요).
  // 압축은 브라우저 내장 CompressionStream("deflate-raw") — 외부 라이브러리를 안 들이는
  // 무의존 원칙 유지. 우락 전곡이 payload 약 2,000자(실측). "1."은 버전 접두어 — 링크는
  // 글·논문에 박제되어 몇 년 뒤 열릴 수 있으므로, 형식이 바뀌어도 옛 버전 링크는 계속 읽어야
  // 한다(길이가 길면 잘린다고 경고하던 SHARE_WARN_LEN은 만드는 버튼과 함께 걷었다).
  function b64urlFromBytes(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000)   // 한 번에 spread하면 인자 수 한계에 걸릴 수 있어 쪼갠다
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function bytesFromB64url(str) {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  async function bytesThroughStream(bytes, ts) {
    const stream = new Blob([bytes]).stream().pipeThrough(ts);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function shareLinkBuild() {
    const json = JSON.stringify(collectState());
    const comp = await bytesThroughStream(new TextEncoder().encode(json), new CompressionStream("deflate-raw"));
    return location.origin + location.pathname + "#s=1." + b64urlFromBytes(comp);
  }
  // 검증·임베드용 노출 (window.jgbTrack과 같은 성격). **버튼은 없앴지만 만드는 자는 남는다** —
  // 아래 consumeShareHash가 옛 링크를 읽는 짝이고, 형식이 맞는지 검증할 길이 있어야 한다.
  window.jgbShareLink = shareLinkBuild;
  // 링크로 받은 악보 열기 — init에서 한 번 호출된다.
  // 규칙은 ?first=1과 같다: 해시는 쓰자마자 replaceState로 주소에서 뗀다 — 안 떼면 이
  // 주소를 새로고침할 때마다 편집하던 악보가 링크 내용으로 되돌아간다. 작업 중이던
  // 문서가 있으면(restored) confirm으로 묻고, 보관함에 자동 저장한 뒤 교체한다.
  async function consumeShareHash(hadWork) {
    const m = location.hash.match(/^#s=(\d+)\.([A-Za-z0-9_-]+)$/);
    if (!m) return;
    const strip = function () { history.replaceState(null, "", location.pathname + location.search); };
    if (m[1] !== "1" || typeof DecompressionStream === "undefined") {
      strip(); notifyEditor("이 링크의 악보를 이 브라우저에서는 읽을 수 없습니다."); return;
    }
    try {
      const raw = await bytesThroughStream(bytesFromB64url(m[2]), new DecompressionStream("deflate-raw"));
      const state = JSON.parse(new TextDecoder().decode(raw));
      // 해시는 들이기 전에 뗀다 — 취소하든 열든 주소에는 남기지 않는다(원래 동작).
      strip();
      if (!(await adoptState(state, hadWork, "링크에 담긴 악보를 엽니다.", "링크 열기 전 자동 저장"))) return;
      track("share_open");
    } catch (e) {
      strip();
      notifyEditor("악보를 불러오지 못했습니다. 공유 주소가 모두 복사되었는지 확인하세요.");
    }
  }

  // 다른 페이지가 넘겨준 문서 열기 — `sessionStorage["jgb_doc_handoff"]` + `editor.html#handoff`.
  // 오선보 입력(staff-input.html)의 [편집기에서 열기]가 쓴다. 규칙은 링크(#s=)와 같다:
  // 해시와 넘긴 값은 쓰자마자 지우고(새로고침에 되풀이되지 않게), 작업 중이면 묻고 보관한 뒤 교체.
  const DOC_HANDOFF_KEY = "jgb_doc_handoff";
  async function consumeDocHandoff(hadWork) {
    if (EMBED || location.hash !== "#handoff") return;
    history.replaceState(null, "", location.pathname + location.search);
    let state = null;
    try {
      const raw = sessionStorage.getItem(DOC_HANDOFF_KEY);
      sessionStorage.removeItem(DOC_HANDOFF_KEY);
      state = raw ? JSON.parse(raw) : null;
    } catch (e) { state = null; }
    if (!state || typeof state !== "object") {
      notifyEditor("전달된 악보가 없습니다. 오선보 입력 화면에서 다시 여세요.");
      if (!hadWork) openNewDocWizard(applyNewDocAnswers);
      return;
    }
    await adoptState(state, hadWork, "오선보 입력에서 옮긴 악보를 엽니다.", "오선보 입력에서 열기 전 자동 저장");
  }

  // ---------- 끼워 보기 (editor.html?embed=1) ----------
  // 부모 페이지가 iframe으로 악보만 보이는 길. 상단바·레일·기능바·설정은 CSS(body.embed)가 숨기고,
  // 악보는 폭 맞춤·읽기 전용이다. 문서는 **같은 출처의 부모**가 보내는 postMessage로만 받는다:
  //   부모 → { type: "jgb-embed-doc", doc, lanes? } | { type: "jgb-embed-mark", gak, cell, follow }
  //          | { type: "jgb-embed-lanes", lanes }(표시용 곁줄 배열. null은 원문, ""는 숨김)
  //          | { type: "jgb-embed-head", gak, cell, frac, follow, cols }(재생 막대 — 감상 도구)
  //          | { type: "jgb-embed-view", mode: "sheet" | "focus", reading?, dark? }(감상 도구의 보기 방식)
  //   이쪽 → { type: "jgb-embed-ready"(+instruments) | "jgb-embed-drawn" }
  //          | { type: "jgb-embed-toggle", part }(감상 도구 — 악보에서 악기 이름·열을 눌러 그 악기 소리 끄고 켜기)
  function startEmbed() {
    document.body.classList.add("embed");
    // 각의 길이나 마디 대응을 바꾸면 새 격자를 다시 맞춘다.
    // 같은 짜임에서 음표와 가사를 이어 쓸 때는 사용자가 읽는 위치를 유지한다.
    let layoutKey = "";
    function centerPreview() {
      const area = $("sheetArea"), svg = $("sheet").querySelector(".page svg");
      const first = svg && svg.querySelector("line");
      if (!first) return;
      const page = svg.getBoundingClientRect(), top = area.getBoundingClientRect().top;
      const mid = page.top + page.height / 2 - area.clientHeight / 2;
      area.scrollTop += Math.min(mid, first.getBoundingClientRect().top - 28) - top;
    }
    window.addEventListener("resize", function () {
      requestAnimationFrame(function () {
        fitZoom("width");
        // 일시정지한 채로 창이나 곡 목록을 여닫아도 현재 각을 놓치지 않는다.
        if (viewMode === "sheet" && lastHead && lastHead.follow) showHead(lastHead);
        else centerPreview();
      });
    });
    // 짚은 칸이 화면 밖이면 그 칸이 위에서 1/3쯤에 오게 굴린다(안이면 가만둔다 — 읽는 눈을 안 흔든다)
    function embedScrollTo(spot) {
      const first = playGeom[Object.keys(playGeom)[0]];
      const cg = first && first[spot.gak] && first[spot.gak][spot.cell];
      const arr = cg && playHi[cg.page];
      if (arr && arr[0]) embedScrollToEl(arr[0]);
    }
    function embedScrollToEl(h) {
      const area = $("sheetArea"), r = h.getBoundingClientRect(), a = area.getBoundingClientRect();
      if (!r.width && !r.height) return;
      const inside = r.top >= a.top && r.bottom <= a.bottom && r.left >= a.left && r.right <= a.right;
      if (inside) return;
      area.scrollTop += r.top - a.top - area.clientHeight / 3;
      area.scrollLeft += r.left - a.left - area.clientWidth / 2;
    }
    // ---- 재생 막대(감상 도구) ----
    // 칸 하나를 칠하는 대신 두 겹으로 짚는다: ① 지금 각 — 각 묶음 전체에 아주 옅은 바탕(어느 각인지)
    // ② 재생 막대 — 묶음을 가로지르는 선이 정간 안을 위에서 아래로 흘러 내려간다(어디쯤인지).
    // 막대는 **악기 열마다 그 악기 색**이다(부모가 cols[파트] = {color, dim}으로 보낸다). 끈 악기는 흐리게.
    // 굵기·진하기는 고정이다 — 소리에 따라 출렁이게 하고 꼬리·번짐·정간 줄 바탕까지 얹었더니 정신이
    // 없었다(2026-12-20 사용자 지적). 지금 누가 소리 내는지는 감상 도구의 음량 막대 한 곳만 맡는다.
    // 모두 내용(율명) **아래** 층이라 글자를 가리지 않는다 — playHi 바로 뒤에 끼운다. 악보를 다시 그리면
    // svg가 새로 생기므로 붙어 있는지(isConnected) 보고 다시 만든다. 인쇄엔 안 나온다(no-print).
    const HEAD_WASH = "#c8962e";
    let head = null;
    function hideHead() { if (head) head.g.style.display = "none"; }
    const SVG_NS = "http://www.w3.org/2000/svg";
    function svgMk(tag, at) {
      const el = document.createElementNS(SVG_NS, tag);
      Object.keys(at || {}).forEach(function (k) { el.setAttribute(k, at[k]); });
      return el;
    }
    function svgSet(el, at) { Object.keys(at).forEach(function (k) { el.setAttribute(k, at[k]); }); }
    // 같은 출처의 연습 화면에서 쓰는 읽기 전용 정간. 편집기의 율명·시김새 그리기를 공유한다.
    if (new URLSearchParams(location.search).has("practice")) {
      window.jgbLaneRatio = LY_W_RATIO;
      window.jgbPracticeFollower = scoreFollower;
      window.jgbPracticeGroups = function (n, controls) {
        return parseDaegang(daegangTextFor(n, controls.daegang || "", +controls.beats), n).groups || [];
      };
      window.jgbPracticeLane = function (content, melody) {
        const width = 11 * LY_W_RATIO;
        const svg = svgMk("svg", { viewBox: "0 0 " + width + " 11", "aria-hidden": "true" });
        drawLyricCell(svg, 0, 0, width, 11, content, $("lyricsFont").value || CJK, melody);
        return svg;
      };
      window.jgbPracticeCell = function (text) {
        const svg = svgMk("svg", { viewBox: "0 0 11 11", "aria-hidden": "true" });
        const wasCollecting = ornCollect;
        ornCollect = false;
        try { drawCell(svg, 0, 0, 11, text, 0, 0, 0); }
        finally { ornCollect = wasCollecting; }
        return svg;
      };
    }
    function buildHead(page) {
      const svg = pageSvgs[page], hs = playHi[page];
      if (!svg || !hs || !hs.length) return null;
      const g = svgMk("g", { class: "no-print play-head", "pointer-events": "none" });
      const gakWash = svgMk("rect", { fill: HEAD_WASH, "fill-opacity": "0.07" });
      const segs = svgMk("g");
      g.appendChild(gakWash); g.appendChild(segs);
      hs[hs.length - 1].after(g);
      return { page: page, g: g, gakWash: gakWash, segs: segs, seg: [] };
    }
    function showHead(d) {
      if (typeof d.gak !== "number") { hideHead(); return; }
      const cell = d.cell | 0, frac = Math.max(0, Math.min(1, +d.frac || 0));
      const cols = [];
      Object.keys(playGeom).forEach(function (k) {
        const row = playGeom[k][d.gak];
        if (!row || !row[cell]) return;
        const js = Object.keys(row).map(Number);
        cols.push({ pi: Number(k), cg: row[cell], first: row[Math.min.apply(null, js)], last: row[Math.max.apply(null, js)] });
      });
      if (!cols.length) { hideHead(); return; }
      const page = cols[0].cg.page;
      const same = cols.filter(function (c) { return c.cg.page === page; }).sort(function (a, b) { return a.cg.x - b.cg.x; });
      const x0 = same[0].cg.x, x1 = same[same.length - 1].cg.x + same[same.length - 1].cg.w;
      const cg = same[0].cg, u = cg.h;
      const y = cg.y + frac * cg.h, gTop = same[0].first.y, gBot = same[0].last.y + same[0].last.h;
      if (!head || head.page !== page || !head.g.isConnected) { if (head) head.g.remove(); head = buildHead(page); }
      if (!head) return;
      svgSet(head.gakWash, { x: x0, y: gTop, width: x1 - x0, height: gBot - gTop });
      const th = Math.max(0.25, u * 0.07);
      while (head.seg.length < same.length) { const ln = svgMk("rect"); head.segs.appendChild(ln); head.seg.push(ln); }
      head.seg.forEach(function (ln, i) {
        const c = same[i];
        if (!c) { ln.style.display = "none"; return; }
        ln.style.display = "";
        const info = (d.cols && d.cols[c.pi]) || {};
        const voice = d.voices && d.voices[c.pi];
        const pos = voice ? playGeom[c.pi]?.[voice.gak]?.[voice.cell] : c.cg;
        if (!pos || pos.page !== page || voice?.rest) { ln.style.display = "none"; return; }
        const rowY = voice ? pos.y + (voice.frac || 0) * pos.h : y;
        svgSet(ln, { x: pos.x, y: d.soft ? pos.y : rowY - th / 2, width: pos.w, height: d.soft ? pos.h : th, fill: info.color || "#3a332c",
                     "fill-opacity": d.soft ? 0.16 : info.dim ? 0.25 : 0.9 });
      });
      head.g.style.display = "";
      if (d.follow) embedScrollToEl(head.seg.find(ln => ln.style.display !== "none") || head.gakWash);
      if (d.idle) hideHead();
    }

    // ---- 각별 확대(감상 도구의 둘째 보기) ----
    // 악보를 잘라 오지 않고 **지금 각 하나를 장단과 함께 새로 그린다**(2026-12-20 사용자 요청). 예전엔 쪽 svg를
    // 복제해 viewBox로 잘랐는데, 머리의 빠르기·각 이름이 걸려 들어오고 장단을 딴 칸에 두니 창 폭에 따라 두 칸의
    // 배율이 갈려 위아래가 안 맞았다. 지금은 **한 그림**(svg 하나)에 [악기 열 묶음][장단 열]을 같은 정간 크기로
    // 놓는다 — 위끝·아래끝·정간 줄이 늘 맞는다. 율명·시김새·구음은 악보와 같은 drawCell·drawJangdanCell이
    // 그리므로 글씨는 악보 그대로다. 왼쪽엔 다음 각, 오른쪽엔 이전 각을 장단·이름 없이 작게 그린다.
    // 열 차례는 악보와 같다(목록 위 파트가 오른쪽). 각 위에는 악기 이름 + 막대와 같은 색의 짧은 띠.
    let viewMode = "sheet", lastHead = null, sheetLanesDirty = false;
    const EF_C = 11;   // 그림 단위 정간 크기 — 선 굵기(T_*)가 악보 기본 정간(11mm)에 맞춰져 있어 같은 값
    const ef = { box: null, stage: null, label: null, panes: {}, src: null, gak: -1, follow: false };
    // 감상과 연습 모두 악보 안에서만 이동한다. 손으로 훑어보거나 일시정지한 동안에는
    // 사용자가 보고 있는 곳에 머물고, 재생 위치가 바뀌면 다시 따라간다.
    function scoreFollower(stage) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      let touching = false, holdUntil = 0, lastAt = 0, metrics;
      const release = () => { touching = false; holdUntil = performance.now() + 900; };
      stage.addEventListener("touchstart", () => { touching = true; }, { passive: true });
      for (const event of ["touchend", "touchcancel", "wheel"]) stage.addEventListener(event, release, { passive: true });
      return function (at, layout) {
        if (layout) metrics = layout;
        if (!metrics || !metrics.cell) return;
        if (!layout && (at === lastAt || touching || performance.now() < holdUntil && Math.abs(at - lastAt) < 1)) return;
        lastAt = at;
        const { cell, y, gap, height, rows, inset = 0, standard = rows } = metrics;
        const space = height - inset;
        // 동작 줄이기에서는 정간이 창을 벗어날 때만 한 번에 옮긴다.
        if (reduced.matches) {
          const top = y + Math.min(rows - 1, Math.floor(at)) * cell;
          if (!layout && top >= stage.scrollTop + inset && top + cell <= stage.scrollTop + height) return;
          stage.scrollTop = top - inset - space * .2;
          return;
        }
        // 각 사이 여백도 마지막 두 정간에 걸쳐 나눠 이동시켜 다음 각에서 튀지 않게 한다.
        const lead = Math.max(0, 1 - (rows - at) / Math.min(rows, 2));
        const room = Math.min(space * .56, space - standard * cell);
        const anchor = Math.min(space - cell - 2, Math.max(Math.min(space * .38, cell * 5), gap + cell + 2, room));
        stage.scrollTop = y + at * cell + lead * gap - inset - anchor;
      };
    }
    // 따라보기에서는 세 각을 같은 배율로 이어 붙인다. 각이 바뀌거나 창 크기가
    // 달라질 때만 배치를 읽어 두고 재생 중에는 정간 안의 위치만 갱신한다.
    function efMeasureRoll() {
      const stage = ef.stage, cur = ef.panes.cur;
      if (!cur.geo || !stage.clientHeight) return;
      const height = stage.clientHeight, standard = defBeats();
      // 작은 창에도 경계 양쪽의 정간과 각 번호가 들어가야 한다. 큰 창의 짧은 각은 두 각 높이까지 키운다.
      const size = Math.max(1, Math.min(104, (height - 30) / 2.7, Math.max(58, height / (2 * standard))));
      ef.box.style.setProperty("--roll-width", (cur.svg.viewBox.baseVal.width / EF_C * size) + "px");
      const rect = cur.svg.getBoundingClientRect();
      const unit = rect.width / cur.svg.viewBox.baseVal.width;
      const cell = unit * EF_C, y = rect.top - stage.getBoundingClientRect().top + stage.scrollTop + cur.geo.top * unit;
      // 마지막 각도 같은 기준으로 놓아 끝 각에 들어서는 순간 위치가 달라지지 않게 한다.
      const gap = cur.wrap.getBoundingClientRect().height - cell * cur.geo.nb;
      return { cell, y, gap, height, rows: cur.geo.nb, standard };
    }
    function efFollow(d, reset) {
      const at = d.idle && d.nextGak === -1 ? ef.panes.cur.geo.nb : (d.cell | 0) + Math.max(0, Math.min(1, +d.frac || 0));
      ef.move(at, reset && efMeasureRoll());
    }
    // 가로·세로 배치 중 현재 각이 더 크게 보이는 쪽을 고른다. SVG 자체의 종횡비는 고정한다.
    function efArrange() {
      const w = ef.stage.clientWidth, h = ef.stage.clientHeight;
      if (!w || !h || !ef.ratio) return;
      if (ef.follow) {
        efFollow(lastHead || {}, true);
        return;
      }
      const side = Math.min(w * (innerWidth <= 540 ? .68 : .59), h * ef.ratio);
      const stacked = Math.min(w * .94, (h - 46) * .68 * ef.ratio);
      ef.stage.classList.toggle("stacked", stacked > side * 1.08);
    }
    function efPane(name) {
      if (ef.panes[name]) return ef.panes[name];
      const wrap = document.createElement("div");
      wrap.className = "ef-pane ef-" + name;
      const svg = svgMk("svg", { preserveAspectRatio: "xMidYMid meet" });
      const holder = svgMk("g"), over = svgMk("g");
      svg.appendChild(holder); svg.appendChild(over);
      wrap.appendChild(svg);
      return (ef.panes[name] = { wrap: wrap, svg: svg, holder: holder, over: over, geo: null, segs: [] });
    }
    function efBuild() {
      if (ef.box) return;
      ef.box = document.createElement("div"); ef.box.id = "embedFocus";
      ef.label = document.createElement("div"); ef.label.className = "ef-label";
      ef.heading = document.createElement("div"); ef.heading.className = "ef-heading";
      ef.stage = document.createElement("div"); ef.stage.className = "ef-stage";
      ["next", "cur", "prev"].forEach(function (n) { ef.stage.appendChild(efPane(n).wrap); });
      ef.box.append(ef.label, ef.heading, ef.stage);
      ef.move = scoreFollower(ef.stage);
      document.body.appendChild(ef.box);
      new ResizeObserver(efArrange).observe(ef.stage);
    }
    function efDgSet(n) {   // 대강 자리(정간 번호) — render의 dgSetFor와 같은 셈
      const set = new Set(), g = parseDaegang(daegangTextFor(n), n).groups;
      if (g) { let a = 0; for (let k = 0; k < g.length - 1; k++) { a += g[k]; set.add(a); } }
      return set;
    }
    function efGakCount() {
      const k = Object.keys(playGeom)[0];
      return k == null ? 0 : Object.keys(playGeom[k]).length;
    }
    // 한 각 그리기 — 돌려주는 것은 겹그림(이름·막대·누르기)이 쓸 자리
    function efDraw(pane, g, withJd) {
      const host = pane.holder, C = EF_C;
      host.textContent = "";
      pane.over.textContent = ""; pane.segs = [];
      const P = parts.length, nb = beatsAt(g);
      // 상령산의 첫 각처럼 짧은 각의 뒤로 장단 예시만 따라 내려가지 않는다.
      // 표준 장단의 대강 위치는 유지하고 선율과 짝을 이루는 정간까지 표시한다.
      const jb = ef.follow ? Math.min(defBeats(), nb) : defBeats();
      const hasJd = withJd && $("wantJangdan").checked && /[^\s|]/.test($("jangdan").value || "");
      const lanes = parts.map(function (p, pi) {
        const text = displayLyrics(pi);
        return lyricsLaneShown() && /[^|\s]/.test(text || "") ? parseMelodyOffsets(text)[g] || [] : null;
      });
      const laneW = C * LY_W_RATIO, W = P * C + lanes.filter(Boolean).length * laneW;
      const jx = W + C * 0.55, right = hasJd ? jx + C : W;
      let edge = W;
      const rows = Math.max(nb, hasJd ? jb : 0);
      const top = withJd && !ef.follow ? C * 0.95 : C * 0.3, M = C * 0.35;
      const width = right + M * 2, height = rows * C + top + M;
      pane.svg.setAttribute("viewBox", [-M, -top, width, height].join(" "));
      pane.wrap.dataset.gak = String(g + 1);
      pane.wrap.style.setProperty("--ratio", width / height);
      if (pane === ef.panes.cur) {
        ef.ratio = width / height;
        ef.stage.style.setProperty("--main-ratio", ef.ratio);
        if (!ef.follow) efArrange();
      }
      host.appendChild(rect(-M, -top, right + M * 2, rows * C + top + M, 0, { fill: "#fff", stroke: "none" }));
      const cols = [];
      ornCollect = false;   // 시김새 수정 목록에 넣지 않는다(읽기 전용 그림)
      try {
        parts.forEach(function (p, pi) {
          const lane = lanes[pi], width = C + (lane ? laneW : 0);
          const x = edge -= width;
          cols.push({ pi: pi, x: x, width: width });
          const parsed = parseMelodyOffsets(pi === activePart ? melodyFull : (p.melody || ""));
          const cells = parsed[g] || [];
          const st = ((pi === activePart ? cellStyles : p.cellStyles) || {})[g] || {};
          for (let j = 0; j < nb; j++) {
            if (st[j] && st[j].fill) host.appendChild(rect(x, j * C, C, C, 0, { fill: st[j].fill, stroke: "none" }));
          }
          for (let j = 0; j < Math.min(nb, cells.length); j++) {
            const t = cells[j] && cells[j].text;
            if (t) drawCell(host, x, j * C, C, t, g, j, 0, INSTRUMENT_PRIORITY[p.instrument] === BELL_SIGNS);
          }
          if (lane) {
            const rail = svgMk("g", { class: "ef-lane", "data-part": pi });
            const family = $("lyricsFont").value || CJK;
            for (let j = 0; j < Math.min(nb, lane.length); j++) {
              if (lane[j].text) drawLyricCell(rail, x + C, j * C, laneW, C, lane[j].text, family, cells[j]?.text);
            }
            host.appendChild(rail);
          }
          host.appendChild(line(x, 0, x, nb * C, pi === P - 1 ? T_THICK : T_THIN));
          host.appendChild(line(x + C, 0, x + C, nb * C, pi === 0 ? T_THICK : T_THIN));
        });
        // 가로줄 — 위·아래는 굵게, 대강은 대강선, 나머지는 가는 줄(악보와 같은 굵기)
        function hLines(x0, x1, n, dg) {
          for (let j = 0; j <= n; j++) {
            const w = (j === 0 || j === n) ? T_THICK : dg.has(j) ? T_DAEGANG : T_THIN;
            if (w === T_DAEGANG) drawDaegangLine(host, x0, x1, j * C);
            else if (w === T_THIN && x1 === W && x0 === 0 && W > P * C) {
              cols.forEach(c => host.appendChild(line(c.x, j * C, c.x + C, j * C, w)));
            } else host.appendChild(line(x0, j * C, x1, j * C, w));
          }
        }
        hLines(0, W, nb, efDgSet(nb));
        if (hasJd) {
          const jcells = (parseMelodyOffsets($("jangdan").value)[0]) || [];
          for (let j = 0; j < Math.min(jb, jcells.length); j++) {
            const t = jcells[j] && jcells[j].text;
            if (t) drawJangdanCell(host, jx, j * C, C, C, t);
          }
          host.appendChild(line(jx, 0, jx, jb * C, T_THICK));
          host.appendChild(line(jx + C, 0, jx + C, jb * C, T_THICK));
          hLines(jx, jx + C, jb, efDgSet(defBeats()));
          if (!ef.follow) {
            const lab = svgMk("text", { x: jx + C / 2, y: -top * 0.44, "text-anchor": "middle",
              "font-size": (C * 0.27).toFixed(3), "font-family": CJK, fill: "#a39a8e" });
            lab.textContent = "장단";
            host.appendChild(lab);
          }
        }
      } finally { ornCollect = true; }
      pane.geo = { C: C, W: W, top: top, nb: nb, jb: jb, jx: hasJd ? jx : null, cols: cols };
    }
    // 따라보기의 악기 이름은 악보와 같은 열 좌표로 맞추고 스크롤 영역 밖에 고정한다.
    // 원보의 좁은 악기명 칸은 그대로 두고 조작 안내만 감상 화면 언어에 맞춘다.
    let viewerLanguage;
    function muteTitle(info) {
      const name = info.name || "";
      return viewerLanguage?.en
        ? (info.dim ? "Unmute " : "Mute ") + viewerLanguage.name(name)
        : name + (info.dim ? " 음소거 해제" : " 음소거");
    }
    function efHeading(pane, cols) {
      const { C, jx } = pane.geo, view = pane.svg.viewBox.baseVal;
      ef.heading.replaceChildren();
      function title(x, info, pi) {
        const el = document.createElement(info.toggle ? "button" : "span");
        el.style.left = ((x - view.x) / view.width * 100) + "%";
        el.style.width = (C / view.width * 100) + "%";
        el.style.setProperty("--part", info.color || "transparent");
        el.textContent = info.name || "";
        if (info.dim) el.className = "dim";
        if (info.toggle) {
          el.type = "button";
          el.title = muteTitle(info);
          el.setAttribute("aria-label", muteTitle({name: info.name}));
          el.setAttribute("aria-pressed", String(!!info.dim));
          el.addEventListener("click", () => sendToggle(pi));
        }
        ef.heading.appendChild(el);
      }
      for (const c of pane.geo.cols) title(c.x, cols?.[c.pi] || {}, c.pi);
      if (jx != null) title(jx, { name: "장단" });
    }
    // 지금 각 위의 악기 이름 — 이름은 먹색, 그 밑에 막대와 같은 색의 짧은 띠.
    // 열(이름 + 그 악기의 정간)을 누르면 그 악기 소리를 끄고 켠다(부모에게 jgb-embed-toggle). 소리가 꺼진
    // 악기는 열을 흰 막으로 흐리게 덮는다 — 무엇이 꺼졌는지 악보에서 바로 보이게.
    function efNames(pane, cols) {
      const geo = pane.geo;
      pane.over.querySelectorAll(".ef-name").forEach(function (n) { n.remove(); });
      if (!geo) return;
      const C = geo.C, top = geo.top;
      geo.cols.forEach(function (c) {
        const info = (cols && cols[c.pi]) || {};
        const cx = c.x + C / 2;
        const first = pane.over.firstChild;   // 이름·막은 재생 막대 **아래** 층
        const add = function (n) { pane.over.insertBefore(n, first); };
        if (info.dim) add(svgMk("rect", { class: "ef-name", x: c.x, y: 0, width: c.width, height: geo.nb * C,
          fill: "#fff", "fill-opacity": 0.6 }));
        if (!ef.follow) {
          const t = svgMk("text", { class: "ef-name", x: cx, y: -top * 0.44, "text-anchor": "middle",
            "font-size": (C * 0.27).toFixed(3), "font-family": CJK, fill: info.dim ? "#a39a8e" : "#3a332c" });
          t.textContent = info.name || "";
          const bar = svgMk("rect", { class: "ef-name", x: cx - C * 0.2, y: -top * 0.27, width: C * 0.4,
            height: C * 0.045, rx: C * 0.022, fill: info.color || "#3a332c", "fill-opacity": info.dim ? 0.3 : 0.9 });
          add(t); add(bar);
        }
        if (info.toggle) {
          const hit = svgMk("rect", { class: "ef-name ef-hit", x: c.x, y: -top, width: c.width, height: geo.nb * C + top });
          const tip = svgMk("title"); tip.textContent = muteTitle(info);
          hit.appendChild(tip);
          hit.addEventListener("click", function () { sendToggle(c.pi); });
          pane.over.appendChild(hit);   // 누르기는 맨 위
        }
      });
    }
    // 장단과 바깥 화살표는 합주 시각을 유지하고, 연음에서는 각 열의 선율을 따로 짚는다.
    function efLine(pane, d, adjacent) {
      const geo = pane.geo;
      if (!geo) return;
      const n = geo.cols.length + (geo.jx != null ? 1 : 0);
      while (pane.segs.length < n) {
        const ln = svgMk("rect", { "pointer-events": "none" });
        const hit = pane.over.querySelector(".ef-hit");
        pane.over.insertBefore(ln, hit); pane.segs.push(ln);
      }
      const ok = typeof d.gak === "number" && !d.idle;
      const C = geo.C, cell = d.cell | 0, frac = Math.max(0, Math.min(1, +d.frac || 0));
      const y = (cell + frac) * C, th = C * 0.05;
      pane.segs.forEach(function (ln, i) {
        const c = geo.cols[i];
        const voice = c && d.voices && d.voices[c.pi];
        const at = voice ? voice.cell : cell;
        if (!ok || i >= n || (adjacent && !voice) || voice?.rest ||
            (voice && voice.gak !== +pane.wrap.dataset.gak - 1) ||
            at >= (c ? geo.nb : geo.jb)) { ln.style.display = "none"; return; }
        ln.style.display = "";
        const info = c ? ((d.cols && d.cols[c.pi]) || {}) : {};
        const rowY = voice ? (at + (voice.frac || 0)) * C : y;
        svgSet(ln, { x: c ? c.x : geo.jx, y: d.soft ? at * C : rowY - th / 2, width: C, height: d.soft ? C : th,
          fill: c ? (info.color || "#3a332c") : "#3a332c",
          "fill-opacity": d.soft ? 0.14 : c ? (info.dim ? 0.25 : 0.9) : 0.35 });
        ln.style.mixBlendMode = d.soft ? "multiply" : "";
      });
      if (adjacent) return;
      if (!pane.pointer || pane.pointer.parentNode !== pane.over) {
        if (!d.soft) return;
        pane.pointer = svgMk("path", { fill: "#875617", "pointer-events": "none" });
        pane.over.appendChild(pane.pointer);
      }
      pane.pointer.style.display = d.soft && ok ? "" : "none";
      if (d.soft && ok) {
        const w = geo.W;
        svgSet(pane.pointer, { d: "M-0.5 0 l-2.6 -1.8 v3.6 Z M" + (w + 0.5) + " 0 l2.6 -1.8 v3.6 Z",
          transform: "translate(0 " + y + ")" });
      }
    }
    function sendToggle(pi) {
      if (window.parent !== window) window.parent.postMessage({ type: "jgb-embed-toggle", part: pi }, EMBED_TARGET);
    }
    // '악보 전체'에서는 밴드마다 맨 오른쪽 각 위의 **악기 이름**을 누른다(열 전체를 누르게 하면 악보를
    // 훑다 잘못 누르기 쉽다). 꺼진 악기는 그 이름을 흰 막으로 흐리게 덮는다. 악보를 다시 그리면 새로 단다.
    let tog = null;
    function sheetToggles(cols) {
      if (!tog || tog.src !== pageSvgs[0] || (tog.items[0] && !tog.items[0].g.isConnected)) {
        if (tog) tog.items.forEach(function (it) { it.g.remove(); });
        tog = { src: pageSvgs[0], items: [], key: "" };
        const spots = {};   // 밴드(쪽·윗선) × 파트 → 그 밴드에서 가장 오른쪽 각의 첫 정간
        if (Object.keys(playGeom).length > 1) Object.keys(playGeom).forEach(function (k) {   // 이름은 총보에만 있다
          Object.keys(playGeom[k]).forEach(function (g) {
            const row = playGeom[k][g], c = row[Math.min.apply(null, Object.keys(row).map(Number))];
            if (!c) return;
            const key = c.page + ":" + c.y.toFixed(2) + ":" + k;
            if (!spots[key] || c.x > spots[key].c.x) spots[key] = { pi: Number(k), c: c };
          });
        });
        Object.keys(spots).forEach(function (key) {
          const sp = spots[key], c = sp.c, svg = pageSvgs[c.page];
          if (!svg) return;
          const g = svgMk("g", { class: "no-print embed-tog" });
          const at = { x: c.x, y: c.y - c.h * 0.46, width: c.w, height: c.h * 0.44 };
          const veil = svgMk("rect", Object.assign({ fill: "#fff", "fill-opacity": 0.75, "pointer-events": "none" }, at));
          const hit = svgMk("rect", Object.assign({ class: "tog-hit" }, at));
          const tip = svgMk("title"); hit.appendChild(tip);
          hit.addEventListener("click", function () { sendToggle(sp.pi); });
          g.appendChild(veil); g.appendChild(hit); svg.appendChild(g);
          tog.items.push({ pi: sp.pi, g: g, veil: veil, tip: tip });
        });
      }
      const key = JSON.stringify((cols || []).map(function (c) { return [c.name, !!c.dim, !!c.toggle]; }));
      if (key === tog.key) return;
      tog.key = key;
      tog.items.forEach(function (it) {
        const info = (cols && cols[it.pi]) || {};
        it.g.style.display = info.toggle ? "" : "none";
        it.veil.style.display = info.dim ? "" : "none";
        it.tip.textContent = muteTitle(info);
      });
    }
    // 각 경계에서만 이전 배치를 읽는다. 실제 악보 크기가 달라도 같은 각이 옮겨 가도록
    // 출발 위치와 도착 위치의 중심을 맞추고, 재생선은 새 각 안에서 계속 움직인다.
    function efTurn(direction) {
      if (!ef.stage.getAnimations || !ef.panes.cur.svg.animate) return null;
      ef.stage.getAnimations({ subtree: true }).forEach(a => a.cancel());
      if (!direction || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
      const incoming = direction > 0 ? ef.panes.next : ef.panes.prev;
      const outgoing = direction > 0 ? ef.panes.prev : ef.panes.next;
      const center = ef.panes.cur.svg.getBoundingClientRect();
      const side = incoming.svg.getBoundingClientRect();
      if (!center.width || !side.width) return null;
      const timing = { duration: 430, easing: "cubic-bezier(.22,.7,.24,1)" };
      function move(pane, from, opacity) {
        const to = pane.svg.getBoundingClientRect();
        if (!to.width) return;
        const dx = from.left + from.width / 2 - to.left - to.width / 2;
        const dy = from.top + from.height / 2 - to.top - to.height / 2;
        const scale = Math.min(from.width / to.width, from.height / to.height);
        pane.svg.animate([
          { transform: "translate(" + dx + "px," + dy + "px) scale(" + scale + ")", opacity: opacity },
          { transform: "translate(0,0) scale(1)", opacity: getComputedStyle(pane.svg).opacity }
        ], timing);
      }
      return function () {
        move(ef.panes.cur, side, 0.55);
        move(outgoing, center, 0.95);
        if (!incoming.wrap.hidden) incoming.svg.animate([
          { transform: "translateX(" + direction * -45 + "%)", opacity: 0 },
          { transform: "translateX(0)", opacity: getComputedStyle(incoming.svg).opacity }
        ], timing);
      };
    }
    function focusUpdate(d) {
      if (viewMode !== "focus") return;
      efBuild();
      if (ef.src !== pageSvgs[0]) {
        ef.src = pageSvgs[0]; ef.gak = -1; ef.next = ef.prev = null;
      }
      const g = typeof d.gak === "number" ? d.gak : 0;
      const next = Number.isInteger(d.nextGak) ? d.nextGak : g + 1;
      const prev = Number.isInteger(d.prevGak) ? d.prevGak : g - 1;
      const changed = g !== ef.gak || prev !== ef.prev || next !== ef.next;
      let turn;
      if (g !== ef.gak) {
        const forward = ef.next === g && prev === ef.gak;
        const backward = ef.prev === g && next === ef.gak;
        if (!ef.follow) turn = efTurn(forward ? 1 : backward ? -1 : 0);
        efDraw(ef.panes.cur, g, true);
        ef.gak = g;
        ef.namesKey = "";
      }
      // 같은 각도 반복 차례에 따라 양쪽에 올 각이 다르다.
      if (prev !== ef.prev || next !== ef.next) {
        const count = efGakCount();
        for (const [name, at] of [["prev", prev], ["next", next]]) {
          if (at === ef[name]) continue;
          const pane = ef.panes[name];
          pane.wrap.hidden = at < 0 || at >= count;
          if (!pane.wrap.hidden) efDraw(pane, at, ef.follow);
          else delete pane.wrap.dataset.gak;
          ef[name] = at;
        }
      }
      const key = JSON.stringify((d.cols || []).map(function (c) { return [c.name, c.color, c.dim, c.toggle]; }));
      if (key !== ef.namesKey || ef.follow && changed) {
        const nm = gakNames && gakNames[g] ? "  ·  " + gakNameDisplay(gakNames[g]) : "";
        ef.label.textContent = viewerLanguage?.en ? "Gak " + (g + 1) + viewerLanguage.name(nm) : (g + 1) + "각" + nm;
        efNames(ef.panes.cur, d.cols);
        if (ef.follow) {
          efHeading(ef.panes.cur, d.cols);
          for (const p of [ef.panes.prev, ef.panes.next]) if (!p.wrap.hidden) efNames(p, d.cols);
        }
        ef.namesKey = key;
      }
      efLine(ef.panes.cur, d);
      for (const pane of [ef.panes.prev, ef.panes.next]) {
        if (pane.wrap.hidden) continue;
        if (d.voices || pane.segs.length) efLine(pane, d, true);
      }
      if (ef.follow) efFollow(d, changed);
      if (turn) turn();
    }
    document.addEventListener("jgb-language", function (event) {
      viewerLanguage = event.detail;
      ef.namesKey = "";
      if (tog) tog.key = "";
      if (viewMode === "focus" && lastHead) focusUpdate(lastHead);
      else if (lastHead?.cols) sheetToggles(lastHead.cols);
    });
    // 각별 확대 중에는 보이는 세 각만 갱신하고, 전체 쪽은 펼칠 때 그린다.
    function refreshLanes() {
      if (viewMode === "focus") {
        ef.src = null;
        focusUpdate(lastHead || {});
        sheetLanesDirty = true;
        return;
      }
      render();
      fitZoom("width");
      if (lastHead) {
        showHead(lastHead);
        if (lastHead.cols) sheetToggles(lastHead.cols);
      }
      sheetLanesDirty = false;
    }
    function setViewMode(m) {
      const follow = m === "follow";
      if (ef.follow !== follow) {
        ef.follow = follow;
        ef.src = null;
        if (ef.stage) {
          ef.stage.getAnimations?.({ subtree: true }).forEach(a => a.cancel());
          ef.stage.classList.remove("stacked");
          ef.stage.scrollTop = 0;
        }
        document.body.classList.toggle("embed-follow", follow);
      }
      viewMode = m === "focus" || follow ? "focus" : "sheet";
      document.body.classList.toggle("embed-focus", viewMode === "focus");
      if (viewMode === "focus") focusUpdate(lastHead || {});
      else if (sheetLanesDirty) refreshLanes();
    }

    // 읽기 전용 — 단축키(되돌리기·붙여넣기 등)가 악보를 바꾸지 않게 캡처 단계에서 막는다
    window.addEventListener("keydown", function (e) { e.stopImmediatePropagation(); }, true);
    window.addEventListener("message", function (e) {
      // 파일로 열면 메시지 출처가 "null"로 온다(location.origin은 "file://") — 그때는 보낸 창만 본다
      const sameOrigin = e.origin === location.origin || (EMBED_TARGET === "*" && e.origin === "null");
      if (!sameOrigin || e.source !== window.parent) return;
      const d = e.data;
      // 듣기 — 부모가 켜고 끈다(오선보 입력의 [▶ 정간보]). 켜짐/꺼짐은 updatePlayButtons가 알린다.
      if (d && d.type === "jgb-embed-play") {
        stopPlayback();
        if (d.on) playMelody();
        return;
      }
      // 짚기 — 부모가 정한 자리(각·정간)를 재생 하이라이트로 비춘다(감상 도구 listen.html이
      // 음원 시각을 각·정간으로 바꿔 보낸다). 보이는 악기 열 전부에 같은 자리가 뜬다.
      // gak이 없으면 지운다. follow면 그 칸이 화면 밖일 때 보이는 곳으로 굴린다.
      if (d && d.type === "jgb-embed-mark") {
        if (playing) return;   // 편집기 제 재생이 우선
        if (typeof d.gak !== "number") { highlightPlay([]); return; }
        const spot = { gak: d.gak, cell: d.cell | 0 };
        highlightPlay(Object.keys(playGeom).map(function () { return spot; }));
        if (d.follow) embedScrollTo(spot);
        return;
      }
      if (d && d.type === "jgb-embed-head") {
        if (playing) return;
        highlightPlay([]);
        lastHead = d;
        if (viewMode === "focus") { showHead(Object.assign({}, d, { follow: false })); focusUpdate(d); }
        else showHead(d);
        if (d.cols) sheetToggles(d.cols);
        return;
      }
      if (d && d.type === "jgb-embed-view") {
        document.body.classList.toggle("embed-reading", !!d.reading);
        if (typeof d.dark === "boolean") applyDark(d.dark);
        setViewMode(d.mode);
        return;
      }
      if (d && d.type === "jgb-embed-lanes") {
        embedLanes = scoreViewOn() && Array.isArray(d.lanes) ? d.lanes : null;
        refreshLanes();
        return;
      }
      if (!d || d.type !== "jgb-embed-doc" || !d.doc || typeof d.doc !== "object") return;
      try {
        embedLanes = d.doc.parts?.length > 1 && d.doc.controls?.scoreView && Array.isArray(d.lanes) ? d.lanes : null;
        sheetLanesDirty = false;
        restoreFromState(d.doc);
        fitZoom("width");
        const c = d.doc.controls || {};
        const key = [c.beats, c.gakBeats, c.staffBar, c.staffUnit].join("|");
        if (key !== layoutKey) { centerPreview(); layoutKey = key; }
        lastHead = null;
        if (viewMode === "focus") focusUpdate({});
        window.parent.postMessage({ type: "jgb-embed-drawn", version: d.version,
          pages: document.querySelectorAll("#sheet .page").length }, EMBED_TARGET);
      } catch (err) {
        window.parent.postMessage({ type: "jgb-embed-drawn", version: d.version, error: String(err && err.message || err) }, EMBED_TARGET);
      }
    });
    fitZoom("width");
    if (window.parent !== window) window.parent.postMessage({ type: "jgb-embed-ready",
      instruments: Object.keys(INSTRUMENT_PRIORITY) }, EMBED_TARGET);   // 악기 이름의 정본은 이 표 하나
  }

  // ---------- 숫자 입력 확정([확인] 버튼 / Enter) ----------
  // 타이핑하는 숫자 칸은 값을 바꿔도 절대 바로 적용하지 않는다 — "12"를 치는 도중
  // "1"인 순간에 구조가 재계산되어 내용이 잘려나가던 문제. 값이 바뀌면 칸 옆에
  // [확인] 버튼이 떠서 그걸 누르거나 Enter를 쳐야만 적용되고, 확정 없이 칸을
  // 벗어나면(다른 곳 클릭) 원래 값으로 조용히 되돌린다. Esc = 즉시 원복.
  // 스피너(▲▼)·방향키로 바꾼 값도 같은 규칙(확정 필요)이다.
  const numConfirmBtn = (function () {
    const b = document.createElement("button");
    b.type = "button"; b.id = "numConfirmBtn"; b.textContent = "확인";
    document.body.appendChild(b);
    return b;
  })();
  let numConfirmCur = null;   // 지금 [확인]이 떠 있는 칸의 { el, commit }
  function numConfirmPlace() {
    if (!numConfirmCur) return;
    const r = numConfirmCur.el.getBoundingClientRect();
    numConfirmBtn.classList.add("on");
    const bw = numConfirmBtn.offsetWidth, bh = numConfirmBtn.offsetHeight;
    // 칸 오른쪽 '바깥'에 띄운다 — 예전처럼 칸 안 오른쪽에 겹치면 스피너(▲▼)를 가려서
    // 화살표를 누르려다 [확인]이 눌리는(두 번 눌러야 하는) 문제가 있었다.
    let left = r.right + 4;
    if (left + bw > window.innerWidth - 4) left = r.left - bw - 4;   // 화면 밖이면 왼쪽 바깥으로
    numConfirmBtn.style.left = left + "px";
    numConfirmBtn.style.top = (r.top + (r.height - bh) / 2) + "px";
  }
  function numConfirmHide() { numConfirmBtn.classList.remove("on"); numConfirmCur = null; }
  // pointerdown + preventDefault — 클릭으로 칸의 포커스가 빠져(blur) 원복되기 전에 적용.
  // click은 폴백(보조기기 등 pointerdown이 안 오는 경로) — commit이 상태를 비우므로 중복 없음.
  numConfirmBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    if (numConfirmCur) numConfirmCur.commit();
  });
  numConfirmBtn.addEventListener("click", function () {
    if (numConfirmCur) numConfirmCur.commit();
  });
  // 사이드바 스크롤·창 크기 변경 때 버튼이 칸을 따라가게
  window.addEventListener("scroll", function () { numConfirmPlace(); }, true);
  window.addEventListener("resize", function () { numConfirmPlace(); });
  // 눈으로 보며 맞추는 값(크기·간격·자간·위치)은 **치는 대로 바로** 반영한다 — [확인]을 눌러야
  // 보이면 한 번에 못 맞추고 몇 번씩 오간다. 대신 두 가지를 지킨다:
  //  · min/max 밖의 '치는 도중 값'은 렌더에 안 넘긴다 — 11을 치려고 1을 친 순간 정간이 1mm가
  //    되어 페이지가 수백 장으로 불어나는 걸 막는다(칸의 글자는 그대로 두고 렌더만 건너뜀).
  //  · 디바운스 — 한 글자마다 악보를 다시 그리면 타이핑이 끊긴다.
  // 개수를 정하는 값(정간 수·각 수·한 줄 각 수·대강)은 여기 쓰지 말 것 — 중간값도 범위 안이라
  // 걸러지지 않고, 배치가 통째로 뒤집혀 눈이 따라가지 못한다. 그쪽은 wireConfirm.
  function wireLive(el, apply) {
    if (!el) return;
    const num = function () {
      const v = parseFloat(el.value);
      if (el.value.trim() === "" || !isFinite(v)) return null;
      const mn = parseFloat(el.min), mx = parseFloat(el.max);
      if (isFinite(mn) && v < mn) return null;
      if (isFinite(mx) && v > mx) return null;
      return v;
    };
    let timer = null;
    el.addEventListener("input", function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; if (num() !== null) apply(); }, 90);
    });
    // 스피너·포커스 아웃은 곧바로. 범위를 벗어난 채로 떠나면 칸을 범위 안으로 당겨 맞춘다.
    el.addEventListener("change", function () {
      if (timer) { clearTimeout(timer); timer = null; }
      if (num() === null) {
        const v = parseFloat(el.value), mn = parseFloat(el.min), mx = parseFloat(el.max);
        if (isFinite(v)) el.value = String(Math.max(isFinite(mn) ? mn : v, Math.min(isFinite(mx) ? mx : v, v)));
      }
      if (num() !== null) apply();
    });
  }

  function wireConfirm(el, apply) {
    if (!el) return;
    let base = el.value;   // 마지막으로 적용된(확정된) 값 — 포커스 때마다 다시 잡는다
    function dirty() { return el.value !== base; }
    function commit() {
      base = el.value;
      if (numConfirmCur && numConfirmCur.el === el) numConfirmHide();
      apply();
    }
    function revert() {
      if (dirty()) el.value = base;
      if (numConfirmCur && numConfirmCur.el === el) numConfirmHide();
    }
    function refresh() {
      if (document.activeElement === el && dirty()) { numConfirmCur = { el: el, commit: commit }; numConfirmPlace(); }
      else if (numConfirmCur && numConfirmCur.el === el) numConfirmHide();
    }
    el.addEventListener("focus", function () { base = el.value; });   // 외부(자동 채움)로 바뀐 값 동기화
    el.addEventListener("input", refresh);
    el.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (dirty()) commit(); }
      else if (e.key === "Escape") { e.preventDefault(); revert(); }
    });
    el.addEventListener("blur", revert);   // [확인] pointerdown은 preventDefault라 blur가 안 남
  }
  // 구조(칸 수)에 영향을 주는 숫자 칸 → 확정 시 멜로디 재구성 후 렌더
  wireConfirm($("beats"), function () { dgPanel.resize(); onFormChange(); });
  // 각 개수·길이를 바꾸는 값이라 [확인]/Enter로만 적용한다(wireLive가 아니다 — 치는 도중
  // "1:"만 적힌 상태가 렌더에 들어가면 배치가 매번 뒤집힌다)
  wireConfirm($("gakBeats"), onFormChange);
  // 총 각 수를 직접 확정하면 '페이지 꽉 채우기' 자동 추종을 멈춘다
  wireConfirm($("gakCount"), function () { gakUserSet = true; onFormChange(); });
  ["gakPerRow", "stackCount"].forEach(id => wireConfirm($(id), onFormChange));
  // 대강 분절은 기존 숫자 문법으로 보관한다. 빠른 설정은 기본 길이만 바꾸고
  // ‘5: 3 2’처럼 다른 길이에 지정한 분절은 그대로 남긴다.
  function daegangPattern(n, step, text) {
    let pattern = DAEGANG_PRESET[n] || "";
    if (step === "none") pattern = String(n);
    if (+step > 0) {
      const groups = [];
      for (let left = n; left > 0; left -= +step) groups.push(Math.min(+step, left));
      pattern = groups.join(" ");
    }
    const extras = text.split(",").filter(function (part) {
      const m = part.match(/^\s*(\d+)\s*:/);
      return m && +m[1] !== n;
    });
    return [pattern, ...extras.map(s => s.trim())].filter(Boolean).join(", ");
  }

  function daegangError(text, n) {
    const base = [];
    for (const part of text.split(",")) {
      const m = part.match(/^\s*(\d+)\s*:\s*(.*)$/);
      if (!m) { base.push(part); continue; }
      const split = parseDaegang(m[2], +m[1]);
      if (!split.groups?.every(Number.isInteger)) return m[1] + "정간 각의 분절 합계를 확인하세요.";
    }
    const raw = base.join(" ").trim();
    if (!raw) return "";
    const nums = raw.split(/\s+/).map(Number);
    if (nums.some(v => !Number.isInteger(v) || v < 1)) return "묶음별 정간 수를 1 이상의 정수로 입력하세요.";
    const sum = nums.reduce((a, b) => a + b, 0);
    return sum === n ? "" : "합계 " + sum + "칸 · " + n + "칸에 맞게 " + Math.abs(n - sum) +
      (sum < n ? "칸 더 입력하세요." : "칸 줄여 주세요.");
  }

  function drawDaegangPreview(svg, n, groups, style) {
    const cuts = new Set();
    let index = 0;
    for (const count of groups || []) { index += count; cuts.add(index); }
    svg.replaceChildren();
    for (let j = 1; j < n; j++) {
      const y = 120 * j / n;
      const strong = cuts.has(j);
      const gap = strong && style === "double" ? Math.min(1.5, 30 / n) : 0;
      for (const at of gap ? [y - gap, y + gap] : [y]) {
        const l = el("line", { x1: 0, x2: 36, y1: at, y2: at, stroke: "currentColor",
          "stroke-width": strong ? (gap ? 1 : 2) : 0.7, "stroke-opacity": strong ? 1 : 0.32 });
        if (strong && style === "dashed") l.setAttribute("stroke-dasharray", "5 3");
        svg.appendChild(l);
      }
    }
  }

  function setupDaegangTools(id, beatsId) {
    const wizard = id === "ndDaegang", input = $(id), line = $(id + "Line");
    const tools = $(id + "Tools"), message = $(id + "Message");
    tools.appendChild($("daegangTemplate").content.cloneNode(true));
    const entry = tools.querySelector(".dg-entry");
    entry.appendChild(input);
    const apply = document.createElement("button");
    apply.id = id + "Apply"; apply.type = "button"; apply.className = "dg-apply";
    apply.textContent = "적용";
    if (!wizard) entry.appendChild(apply);
    const beats = () => Math.min(64, Math.max(1, parseInt($(beatsId).value, 10) || 1));
    let current = "", step = "auto", painted = "";
    function refresh(editing = false) {
      const n = beats(), raw = input.value.trim();
      // 정간에 음을 넣을 때마다 render가 불린다. 설정이 같으면 도구와 미리보기는 그대로 둔다.
      const key = JSON.stringify([n, input.value, line.value, daegangAuto]);
      if (!wizard && !editing && painted === key) return !message.textContent;
      painted = editing ? "" : key;
      if (!editing) current = input.value;
      const error = daegangError(raw, n);
      const text = raw || DAEGANG_PRESET[n] || "";
      const groups = parseDaegang(daegangTextFor(n, text, n), n).groups;
      const pattern = groups ? groups.join(" ") : "";
      const isDefault = pattern === (DAEGANG_PRESET[n] || "") &&
        (wizard ? step === "auto" : !editing && raw === daegangAuto);
      if (!raw || isDefault) step = "auto";
      else if (step === "auto" || step === "custom" || daegangPattern(n, step, "") !== pattern) {
        step = ["none", "2", "3", "4"].find(k => daegangPattern(n, k, "") === pattern) || "custom";
      }
      if (error) step = "custom";
      apply.disabled = !!error || input.value === current;
      input.placeholder = DAEGANG_PRESET[n] || "분절 직접 입력";
      input.setAttribute("aria-invalid", String(!!error));
      message.textContent = error;
      tools.querySelector(".dg-summary").textContent = n + "정간" +
        (error ? "" : groups?.length > 1 ? " · " + groups.length + "대강" : " · 대강선 없음");
      tools.querySelectorAll("[data-step]").forEach(function (button) {
        const k = button.dataset.step;
        button.disabled = +k >= n;
        button.setAttribute("aria-pressed", String(k === step));
        if (+k > 0) button.title = k + "정간씩 나누기 (" + daegangPattern(n, k, "") + ")";
      });
      tools.querySelectorAll("[data-line]").forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.line === line.value));
      });
      drawDaegangPreview(tools.querySelector(".dg-preview"), n, groups, line.value);
      return !error;
    }
    function choose(k) {
      step = k;
      input.value = daegangPattern(beats(), step, input.value);
      if (!wizard) daegangAuto = step === "auto" ? input.value : "";
      refresh();
    }
    function resize() {
      if (!wizard && input.value === daegangAuto) choose("auto");
      else if (step !== "custom") choose(step);
      else refresh();
    }
    function commit() {
      if (input.value === current || !refresh(true)) return;
      if (!input.value.trim()) choose("auto");
      else { daegangAuto = ""; refresh(); }
      render();
    }
    tools.addEventListener("click", function (e) {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.step) choose(b.dataset.step);
      else if (b.dataset.line) { line.value = b.dataset.line; refresh(wizard); }
      else return;
      if (!wizard) render();
    });
    input.addEventListener("input", function () { step = "custom"; refresh(true); });
    if (!wizard) {
      apply.addEventListener("mousedown", e => e.preventDefault());
      apply.addEventListener("click", commit);
      input.addEventListener("keydown", function (e) {
        if (e.isComposing) return;
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") { e.preventDefault(); input.value = current; refresh(); }
      });
      input.addEventListener("blur", function () {
        if (input.value === current) return;
        if (refresh(true)) commit();
        else { input.value = current; refresh(); }
      });
    }
    return { refresh, resize, isAuto: () => step === "auto", reset: function () {
      step = "auto"; line.value = "solid"; input.value = ""; refresh();
    } };
  }
  const dgPanel = setupDaegangTools("daegang", "beats");
  const dgWizard = setupDaegangTools("ndDaegang", "ndBeats");

  // 아래는 전부 눈으로 보며 맞추는 값 — 치는 대로 바로 반영
  // 종이 폭·높이(사용자 지정)도 여기 — 눈으로 보며 비율을 맞추는 값이라 치는 대로 반영한다.
  // 범위(60~600mm) 밖의 '치는 도중 값'은 wireLive가 걸러 내고, paperSize()도 한 번 더 막는다.
  ["cellSize", "gakGap", "bandGap", "paperW", "paperH",
   "titleSize", "titleOffset", "titleOffsetX", "titleSpacing",
   "subSize", "subOffset", "subOffsetX", "subSpacing",
   "gakNameSize", "gakNameGap", "tempoSize", "tempoSpacing"].forEach(id => wireLive($(id), render));
  // 체크박스·셀렉트·제목 텍스트는 예전처럼 즉시 반영
  ["stackAuto", "title", "titleLayout", "titleGakWidth", "wantJangdan"].forEach(id => {
    $(id).addEventListener("input", onFormChange);
    $(id).addEventListener("change", onFormChange);
  });
  ["sizeScale", "pageFill", "noteScale", "lyricsScale", "subtitle",
   "titleFont", "lyricsFont", "header", "frame", "lyricsLane", "noteMode", "yulFont", "paperSize", "orientation", "pageNumPos", "gakNumMode", "gakNumPos",
   "gakNameHanja", "tempoNumStyle", "scoreView"].forEach(id => {
    $(id).addEventListener("input", render);
    $(id).addEventListener("change", render);
  });
  // 표기 모드가 바뀌면 팔레트도 이미지↔한자로 다시 그림
  $("noteMode").addEventListener("change", buildPalette);
  // 율명 서체도 — 기기 서체로 돌리면 변형자 가림(octHanja의 canGlyph)이 달라진다
  $("yulFont").addEventListener("change", function () { syncYulFont(); buildPalette(); });
  // 조(악조) 선택 → 표 팔레트를 그 조의 구성음만으로 다시 그림
  $("joPreset").addEventListener("change", function () { buildPalette(); saveState(); });
  // 악기 선택(시김새·가사 기호 팔레트 우선순위) — 두 군데(직접 입력 창·에디터 팔레트) 셀렉트 동기화
  document.querySelectorAll(".orn-instrument").forEach(function (sel) {
    sel.addEventListener("change", function () { setOrnInstrument(sel.value); });
  });
  // 공통 기호는 입력 카드의 선택과 한글 조합을 그대로 둔다.
  document.querySelectorAll("#melMarks button").forEach(function (b) {
    b.addEventListener("mousedown", function (e) { e.preventDefault(); });
    b.addEventListener("click", function () {
      disarmOrnAdd();
      if (palView === "orn" || $("palInsert").checked) insertToken(b.dataset.token);
    });
  });
  // 팔레트 보기 전환 (율명 / 시김새)
  document.querySelectorAll(".pal-view").forEach(function (b) {
    // 버튼에 초점이 가면 blur가 정간 카드를 닫아 글자 사이의 삽입 위치도 잃는다.
    b.addEventListener("mousedown", function (e) {
      if (cellEditInput && cellEditDomain === "mel") e.preventDefault();
    });
    b.addEventListener("click", function () {
      if (palView !== b.dataset.view) disarmOrnAdd();
      exitOrnEditMode();   // 율명/시김새 보기를 바꾸는 것도 '다른 조작' — 미세조정 끔
      palView = b.getAttribute("data-view");
      document.querySelectorAll(".pal-view").forEach(function (x) { x.classList.toggle("active", x === b); });
      buildPalette();
      // 크기는 보기마다 값이 따로라 **보기를 바꿀 때 다시 입혀야** 한다 — 안 그러면 창 하나에
      // 마지막으로 쓴 배율이 그대로 남아, 율명에서 키운 값이 시김새에도 묻어난다.
      applyPalZoom();
      saveState();
    });
  });

  // 보기 확대/축소 (화면만, 출력에는 영향 없음) — 시작 배율은 150%
  let viewZoom = 1.5;
  let viewFitMode = null;
  function applyZoom() {
    $("sheet").style.transform = "scale(" + viewZoom + ")";
    $("zoomVal").textContent = Math.round(viewZoom * 100) + "%";
    // 이동(팬)으로 밀어둔 시트를 새 배율의 여유 범위 안으로 — 커져서 여유가 없어지면 0으로 복귀
    clampSheetShift();
  }
  function setZoom(v) { viewFitMode = null; viewZoom = Math.max(0.3, Math.min(6, +v.toFixed(2))); applyZoom(); }
  $("zoomIn").addEventListener("click", () => setZoom(viewZoom + 0.1));
  $("zoomOut").addEventListener("click", () => setZoom(viewZoom - 0.1));
  // Ctrl/⌘ + 휠 — 브라우저 화면 확대 대신 악보 배율을 바꾼다(맥 트랙패드의 오므리기·벌리기도
  // ctrlKey가 붙은 wheel로 들어온다). 아래 Ctrl/⌘ + −/＋ 와 같은 까닭이다(2026-11-19 게시판 제안).
  // 커서 아래 자리가 제자리에 남도록 배율을 바꾼 뒤 스크롤을 같은 비율로 옮긴다.
  $("sheetArea").addEventListener("wheel", function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const area = $("sheetArea"), r = area.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const before = viewZoom;
    setZoom(viewZoom * Math.exp(-e.deltaY * 0.0025));
    const k = viewZoom / before;
    if (k !== 1) {
      area.scrollLeft = (area.scrollLeft + px) * k - px;
      area.scrollTop = (area.scrollTop + py) * k - py;
    }
  }, { passive: false });
  // Ctrl/⌘ + − / ＋ 를 브라우저 확대 대신 '보기 배율'(악보 줌)에 연결한다. 종이(SVG)는 높이가
  // 뷰포트(100vh) 기준이라 브라우저 줌을 하면 종이와 고정 px UI가 서로 반대로 어긋난다 —
  // 여기서 가로채(preventDefault) −/＋ 버튼처럼 악보만 매끄럽게 확대·축소한다.
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key;
    if (k === "-" || k === "Subtract") { e.preventDefault(); setZoom(viewZoom - 0.1); }
    else if (k === "=" || k === "+" || k === "Add") { e.preventDefault(); setZoom(viewZoom + 0.1); }
  });
  // 세로/가로 맞춤: 현재 페이지의 원본(100%) 크기 대비, 화면에서 실제로 쓸 수 있는 폭/높이에 맞는 배율을 계산
  function fitZoom(dim) {
    const svg = $("sheet").querySelector(".page svg");
    if (!svg) return;
    const cs = getComputedStyle(svg);
    const naturalW = parseFloat(cs.width), naturalH = parseFloat(cs.height);
    const area = $("sheetArea");
    const areaStyle = getComputedStyle(area);
    const padX = parseFloat(areaStyle.paddingLeft) + parseFloat(areaStyle.paddingRight);
    const padY = parseFloat(areaStyle.paddingTop) + parseFloat(areaStyle.paddingBottom);
    const availW = area.clientWidth - padX, availH = area.clientHeight - padY;
    if (availW <= 0 || availH <= 0 || !naturalW || !naturalH) return;
    viewFitMode = dim;
    const ratio = dim === "width" ? availW / naturalW : availH / naturalH;
    viewZoom = Math.max(0.3, Math.min(6, Math.floor(ratio * 100) / 100));
    applyZoom();
  }
  // 맞춤을 선택한 동안만 창·팔레트 크기 변화에 맞춰 배율을 유지한다.
  let fitResizeFrame = 0;
  new ResizeObserver(function () {
    cancelAnimationFrame(fitResizeFrame);
    fitResizeFrame = requestAnimationFrame(function () {
      if (viewFitMode) fitZoom(viewFitMode);
      else clampSheetShift();
      if (listenSession) followListenPosition();
    });
  }).observe($("sheetArea"));
  $("sheet").addEventListener("transitionend", function (e) {
    if (listenSession && e.target === $("sheet") && e.propertyName === "transform") followListenPosition();
  });
  // 배율만 바꿔 작은 점과 획을 구별할 수 있게 한다. 페이지 크기·인쇄 설정에는 손대지 않는다.
  $("zoomCell").addEventListener("click", function () {
    const pos = currentCellPosition() || { gi: 0, ci: 0 };
    const cg = cellGeom[pos.gi] && cellGeom[pos.gi][pos.ci];
    const svg = cg && pageSvgs[cg.page];
    if (!svg) return;
    const vb = svg.viewBox.baseVal;
    const h = parseFloat(getComputedStyle(svg).height) * cg.h / vb.height;
    if (!(h > 0)) return;
    const area = $("sheetArea"), sheet = $("sheet");
    // 트랜지션 중간 좌표로 스크롤하면 목표 지점이 밀린다.
    const transition = sheet.style.transition;
    sheet.style.transition = "none";
    setZoom(Math.max(viewZoom, 60 / h));
    const sr = svg.getBoundingClientRect(), ar = area.getBoundingClientRect();
    area.scrollLeft += sr.left - ar.left + (cg.x + cg.w / 2 - vb.x) * sr.width / vb.width - area.clientWidth / 2;
    area.scrollTop += sr.top - ar.top + (cg.y + cg.h / 2 - vb.y) * sr.height / vb.height - area.clientHeight * 0.35;
    sheet.style.transition = transition;
  });
  $("zoomFitH").addEventListener("click", () => { fitZoom("height"); });
  $("zoomFitW").addEventListener("click", () => { fitZoom("width"); });
  $("zoom100").addEventListener("click", () => setZoom(1));
  applyZoom();

  // 떠 있는 창의 이동 손잡이 — 끌어서 원하는 위치에 놓기 (#main 안에서만).
  // 문서 크기·재생 바는 상단바로 옮겨 고정됐고, 직접 입력 도구창들만 이걸 쓴다.
  function attachBarDrag(bar) {
    const grip = bar.querySelector(".bar-grip"), main = $("main");
    if (!grip) return;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    grip.addEventListener("pointerdown", function (e) {
      dragging = true; sx = e.clientX; sy = e.clientY;
      const br = bar.getBoundingClientRect(), mr = main.getBoundingClientRect();
      ox = br.left - mr.left; oy = br.top - mr.top;
      try { grip.setPointerCapture(e.pointerId); } catch (_e) {}
      e.preventDefault();
    });
    grip.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      const mr = main.getBoundingClientRect(), br = bar.getBoundingClientRect();
      const nx = Math.max(4, Math.min(mr.width - br.width - 4, ox + e.clientX - sx));
      const ny = Math.max(4, Math.min(mr.height - br.height - 4, oy + e.clientY - sy));
      bar.style.right = "auto";   // 처음에 right 기준으로 놓인 바(재생 바)도 끌면 left 기준으로
      bar.style.left = nx + "px";
      bar.style.top = ny + "px";
    });
    const stop = function (e) { dragging = false; try { grip.releasePointerCapture(e.pointerId); } catch (_e) {} };
    grip.addEventListener("pointerup", stop);
    grip.addEventListener("pointercancel", stop);
  }
  // 직접 입력 모드의 도구창 6개(기본 도구바 + 5개 팔레트) 다 각자 독립적으로 뜨고
  // (그립이 그때만 보임) 따로 끌 수 있음 — 피날레 팔레트처럼.
  attachBarDrag($("melodyRibbon"));
  attachBarDrag($("paletteCol"));
  attachBarDrag($("jangdanArea"));
  attachBarDrag($("lyricsArea"));
  attachBarDrag($("textArea"));
  attachBarDrag($("cellStyleWin"));
  // 모드 탭 전환
  document.querySelectorAll(".tab").forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyActiveTab(btn.getAttribute("data-tab"));
      saveState();
    });
  });
  segThumb(document.querySelector("#sidebar > .tabs"), ".tab.active");

  // 설정 폼 접기/펼치기
  // 설정 패널 — 상단바 버튼은 늘 보이는 토글(열려 있으면 .on), 사이드바 안 ✕는 닫기 전용.
  // **기본은 닫힘**: 문서를 열었을 때 먼저 보여야 하는 건 설정 폼이 아니라 악보다(주소로
  // 받은 남의 악보라면 더욱). 마지막으로 둔 상태는 이 브라우저에 기억한다 — 다크·테마·
  // 오선보 배율과 같은 자리(localStorage)인 건 그것이 '이 악보가 어떤 악보인가'가 아니라
  // '내가 이 브라우저에서 어떻게 보는가'라서다. 문서 상태에 넣으면 남이 내 악보를 열 때
  // 내 보기 방식이 따라간다.
  const SIDE_LS_KEY = "jgb_sidebar_v1";
  function applySidebarBtn() {
    $("sidebarOpen").classList.toggle("on", !document.body.classList.contains("sidebar-collapsed"));
  }
  // remember=false면 상태만 바꾸고 기억은 안 한다(투어가 잠깐 열었다 닫을 때)
  // 좁은 창(900px 이하, 직접 입력)에서는 설정 패널과 왼쪽 입력 패널이 둘 다 악보 위에 겹쳐
  // 떠서, 둘을 함께 열면 악보가 176px만 남았다(2026-10-12 검토). 그 폭에서는 **한쪽을 열면
  // 다른 쪽을 닫는다.** 둘러보기는 제가 펼 것을 스스로 정하므로 비켜선다.
  function narrowPanels() {
    // (tourWorkspace는 아래에서 let으로 선언돼 init 중엔 TDZ — 둘러보기 여부는 DOM으로 본다)
    return inputMode === "direct" && $("tourLayer").style.display !== "block" &&
      window.matchMedia && window.matchMedia("(max-width: 900px)").matches;
  }
  function setSidebarOpen(on, remember) {
    if (on && narrowPanels() && document.querySelector(".direct-win.win-open")) activateDirectPanel(null);
    document.body.classList.toggle("sidebar-collapsed", !on);
    if (remember) { try { localStorage.setItem(SIDE_LS_KEY, on ? "1" : "0"); } catch (e) {} }
    applySidebarBtn();
  }
  $("sidebarToggle").addEventListener("click", function () { setSidebarOpen(false, true); });
  $("sidebarOpen").addEventListener("click", function () {
    setSidebarOpen(document.body.classList.contains("sidebar-collapsed"), true);
  });
  (function () {
    let saved = null;
    try { saved = localStorage.getItem(SIDE_LS_KEY); } catch (e) {}
    setSidebarOpen(saved === "1", false);
  })();

  // 텍스트 에디터 페이지 넘김 (선율/가사 헤더 공용) — 악보 미리보기도 그 페이지로 따라간다
  document.querySelectorAll(".ed-pager .ed-prev").forEach(function (b) {
    b.addEventListener("click", function () { setEdPage(edPage - 1); });
  });
  document.querySelectorAll(".ed-pager .ed-next").forEach(function (b) {
    b.addEventListener("click", function () { setEdPage(edPage + 1); });
  });

  // 선율/장단/가사/텍스트 탭(dockRail) — 에디터 모드 전용, 편집기 하나씩만 표시.
  // 직접 입력 모드에선 이 탭이 숨고 대신 아래 .win-toggle로 여러 도구창을 동시에 연다.
  document.querySelectorAll(".domain-tab").forEach(function (b) {
    b.addEventListener("click", function () {
      exitOrnEditMode();   // 선율/장단/가사/… 탭 전환 시 미세조정 끔
      const panelId = b.getAttribute("data-panel");
      document.querySelectorAll(".domain-tab").forEach(function (x) {
        x.classList.toggle("active", x.getAttribute("data-panel") === panelId);
      });
      const lyBefore = lyricsLaneOn();
      document.querySelectorAll(".dock-panel").forEach(function (p) {
        p.classList.toggle("active", p.id === panelId);
      });
      // 곁줄 탭을 고르고 벗어날 때 빈 곁줄이 생기고 사라진다(직접 입력의 창 여닫이와 같은 규칙)
      if (lyBefore !== lyricsLaneOn()) render();
      refreshCursorBtns();   // 정간 서식 탭을 오가면 마우스 모드가 따라 바뀐다(selectModeOn)
      updateHighlight();
    });
  });

  // 직접 입력 모드 도구창 전환 — 창 자체는 예전처럼 악보 위에 뜨지만(호버 창, CSS 참고),
  // 다른 탭을 누르면 이전에 열려 있던 창이 자동으로 닫혀 한 번에 하나만 뜬다.
  // 이미 열린 탭을 다시 누르면 그냥 닫힌다(별도 닫기 버튼 없음).
  // 에디터 모드의 .dock-panel.active 상태는 건드리지 않는다 — 뜬 창의 표시 여부는
  // .win-open 클래스만으로 결정되므로 두 모드의 상태가 서로 새지 않는다.
  let lastDirectPanel = "paletteCol";
  let lastInputPanel = "paletteCol";
  function activateDirectPanel(targetId) {
    if (listenSession && targetId) exitListenMode();
    if (targetId) lastDirectPanel = targetId;
    if (targetId && narrowPanels() && !document.body.classList.contains("sidebar-collapsed")) setSidebarOpen(false, false);
    const openingInput = CURSOR_INPUT_WINS.includes(targetId);
    const resetSelection = openingInput && $("tourLayer").style.display !== "block" && hasSel();
    if (openingInput) {
      lastInputPanel = targetId;
      // 둘러보기의 임시 패널 전환은 작업 모드를 바꾸지 않는다.
      if ($("tourLayer").style.display !== "block") {
        cursorMode = "input";
        cursorStashedWin = null;
        document.body.classList.remove("pan-mode");
        melSelActive = false; melSelDidDrag = false; melSelRectFrom = null; melSelClickPart = null;
        if (resetSelection) clearSel();
      }
    }
    // 章·텍스트 창은 여닫이에 따라 악보 위 하이라이트(각/장 이름·빠르기 / 제목·부제·자유텍스트)가
    // 켜지고 꺼지므로, 둘 중 하나라도 열림 상태가 바뀌면 다시 그린다.
    // 곁줄 창은 한 걸음 더 나아가 여닫이가 '빈 곁줄이 보이나'를 정한다(lyricsLaneOn) —
    // 내용이 없을 때 창을 열면 빈 줄이 생기고 닫으면 사라지므로 반드시 다시 그려야 한다.
    const gakBefore = !!document.querySelector("#gakNameArea.win-open");
    const txtBefore = !!document.querySelector("#textArea.win-open");
    const lyBefore = lyricsLaneOn();
    document.querySelectorAll(".win-toggle").forEach(function (b) {
      const tid = b.getAttribute("data-target");
      const t = $(tid);
      if (t) t.classList.toggle("win-open", tid === targetId);
      b.classList.toggle("on", tid === targetId);
      b.setAttribute("aria-pressed", String(tid === targetId));
    });
    dockDirectWins();   // 기능바 왼쪽 도킹이면 열린 창을 #leftDock 안으로 (아니면 원위치)
    if (resetSelection || gakBefore !== !!document.querySelector("#gakNameArea.win-open") ||
        txtBefore !== !!document.querySelector("#textArea.win-open") ||
        lyBefore !== lyricsLaneOn()) render();
    // 정간 서식 창을 여닫으면 마우스 모드가 따라 바뀐다(selectModeOn) — 버튼 표시도,
    // 노란 '편집 자리' 표시도 그 자리에서 함께 맞춘다(이 창은 render()를 안 타는 길이다).
    refreshCursorBtns();
    updateHighlight();
  }
  // 정간 서식은 켜고 끄는 도구다 — 열려 있을 때 그 버튼을 다시 누르면 닫히고, 열기 **직전에 보이던
  // 것**으로 돌아간다(입력 팔레트였으면 그 팔레트, 선택·이동 모드라 아무 창도 없었으면 빈 채로).
  // 다른 탭은 왼쪽 도킹에서 다시 눌러도 그대로다 — 탭 줄이 '지금 무엇을 넣나'를 늘 보여야 해서.
  // 정간 서식은 넣는 도구가 아니라 선택 모드의 짝이라(selectModeOn) 끌 길이 버튼에 있어야 했다
  // (2026-10-02 사용자 요청: 그만하려면 다른 탭을 눌러야 했다).
  let panelBeforeCellStyle = null;
  document.querySelectorAll(".win-toggle").forEach(function (b) {
    b.addEventListener("click", function () {
      exitOrnEditMode();   // 도구창(율명/시김새/장단/…) 전환 시 미세조정 끔
      const tid = b.getAttribute("data-target");
      const t = $(tid);
      const isOpen = !!(t && t.classList.contains("win-open"));
      if (tid === "cellStyleWin") {
        if (isOpen) { activateDirectPanel(panelBeforeCellStyle); return; }
        const cur = document.querySelector(".direct-win.win-open, #paletteCol.win-open");
        panelBeforeCellStyle = cur && cur.id !== "cellStyleWin" ? cur.id : null;
        activateDirectPanel(tid);
        return;
      }
      const docked = document.body.classList.contains("ribbon-left");
      activateDirectPanel(!docked && isOpen ? null : tid);
    });
  });
  // 직접 입력 도구창마다 오른쪽 위 닫기(X) 버튼 — 누르면 그 창을 닫는다(한 번에 하나만
  // 열리므로 activateDirectPanel(null)이 곧 지금 창 닫기). 리본의 여닫기 버튼(.on)도 같이 꺼진다.
  document.querySelectorAll(".direct-win").forEach(function (win) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "direct-win-close";
    x.title = "닫기";
    x.setAttribute("aria-label", "도구창 닫기");
    x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    x.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      activateDirectPanel(null);
    });
    win.appendChild(x);
  });

  // 편집창 높이 조절 (위로 드래그 → 커짐 / 아래로 → 작아짐) — 선율·장단·가사 각 탭의 편집줄에 적용
  (function () {
    const rez = $("melodyResizer");
    let startY = 0, startH = 0, dragging = false, row = null;
    rez.addEventListener("pointerdown", function (e) {
      row = document.querySelector(".dock-panel.active div[id$='Row']");
      if (!row) return;
      dragging = true; startY = e.clientY; startH = row.offsetHeight;
      rez.setPointerCapture(e.pointerId); e.preventDefault();
    });
    rez.addEventListener("pointermove", function (e) {
      if (!dragging || !row) return;
      const dy = startY - e.clientY;
      const h = Math.max(90, Math.min(window.innerHeight * 0.6, startH + dy));
      row.style.height = h + "px";
    });
    const stop = function (e) { dragging = false; try { rez.releasePointerCapture(e.pointerId); } catch (_) {} };
    rez.addEventListener("pointerup", stop);
    rez.addEventListener("pointercancel", stop);
  })();

  // 선율 팔레트 ↔ 텍스트 에디터 나눔선 (좌우 드래그로 팔레트 쪽 너비 조절)
  (function () {
    const split = $("melodySplit"), col = $("paletteCol"), row = $("melodyRow");
    let startX = 0, startW = 0, dragging = false;
    split.addEventListener("pointerdown", function (e) {
      dragging = true; startX = e.clientX; startW = col.offsetWidth;
      split.setPointerCapture(e.pointerId); e.preventDefault();
    });
    split.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      const w = Math.max(180, Math.min(row.offsetWidth * 0.6, startW + (e.clientX - startX)));
      col.style.width = w + "px";
    });
    const stop = function (e) { dragging = false; try { split.releasePointerCapture(e.pointerId); } catch (_) {} };
    split.addEventListener("pointerup", stop);
    split.addEventListener("pointercancel", stop);
  })();

  // 건반 높이를 팔레트 영역에 맞춤 — 위아래 스크롤 없이, 편집창 크기를 조절하면 따라 커지고 작아진다
  function fitPianoHeight() {
    const kb = document.querySelector("#notePalette .piano-kb");
    if (!kb) return;
    // notePalette에 zoom이 걸려 있으므로 zoom으로 나눠 계산. 18 = .palette 패딩(8×2)+테두리(1×2)
    const h = Math.max(80, $("paletteWrap").clientHeight / palZoom - 18);
    kb.style.height = h + "px";
  }
  new ResizeObserver(fitPianoHeight).observe(document.getElementById("paletteWrap"));

  // 팔레트·에디터 글자 크기 조절 — 값은 저장 상태에 함께 보관.
  // 율명 표와 시김새 칩은 적정 크기가 달라 **보기마다 값을 따로** 둔다(palZoom / ornPalZoom).
  // 창은 하나뿐이므로 지금 보기의 값을 그 한 창에 입힌다.
  function palZoomCur() { return palView === "orn" ? ornPalZoom : palZoom; }
  function applyPalZoom() {
    $("notePalette").style.zoom = palZoomCur();
    fitPianoHeight();
  }
  // 옛 이름 — 호출부가 여럿이라 얇게 남겨 둔다(이제 크기는 한 곳에서 갈린다)
  function applyOrnPalZoom() { applyPalZoom(); }
  function applyEdFont() {
    $("melody").style.fontSize = edFontPx + "px";
    $("melodyHlBack").style.fontSize = edFontPx + "px";
    updateMelodyHl();
  }
  // 크기 ± 는 **지금 보기의 값**을 움직인다 — 율명 표와 시김새 칩은 적정 크기가 달라서.
  // 창이 하나로 합쳐진 뒤에도 값을 둘로 유지하는 이유가 이것이고, 옛 저장분의 두 값이 그대로 산다.
  function bumpPalZoom(d) {
    const v = Math.max(0.6, Math.min(2, +((palZoomCur() + d).toFixed(2))));
    if (palView === "orn") ornPalZoom = v; else palZoom = v;
    applyPalZoom(); saveState();
  }
  $("palSizeDown").addEventListener("click", function () { bumpPalZoom(-0.1); });
  $("palSizeUp").addEventListener("click", function () { bumpPalZoom(0.1); });
  $("edFontDown").addEventListener("click", function () { edFontPx = Math.max(10, edFontPx - 1); applyEdFont(); saveState(); });
  $("edFontUp").addEventListener("click", function () { edFontPx = Math.min(26, edFontPx + 1); applyEdFont(); saveState(); });

  // 멜로디 편집 → 그리드 재정렬 + 렌더 + 현재 정간 하이라이트 갱신
  // 에디터 모드의 선율 글상자에도 같은 붙여넣기 규칙(직접 입력의 정간 카드는 openCellEditor에서)
  wireHanjaPaste($("melody"));
  $("melody").addEventListener("input", function () {
    reformatMelodyEditor();
    syncFullFromEditor(); render(); syncActiveFromCursor(); updateMelodyHl();
  });
  $("melody").addEventListener("compositionstart", function () { melodyComposing = true; });
  $("melody").addEventListener("compositionend", function () {
    // 조합 확정 직전의 input 이벤트가 이미 렌더까지 마쳤으므로,
    // 미뤄뒀던 정렬이 실제로 값을 바꿨을 때만 다시 동기화·렌더한다
    melodyComposing = false;
    const before = this.value;
    reformatMelodyEditor();
    if (this.value !== before) { syncFullFromEditor(); render(); }
    syncActiveFromCursor(); updateMelodyHl();
  });
  // 그리드처럼 동작하는 키들 —
  // →: 다음 정간(다음 | 또는 줄바꿈 뒤)으로 점프. 정간 안 분박(스페이스) 입력은 그대로.
  // Backspace/Delete: 정간 구분선(|)과 정렬 탭은 지우지 않고 건너뛴다(칸 구조 유지).
  $("melody").addEventListener("keydown", function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    // Cmd/Ctrl+Enter: 커서 각 뒤에 빈 각 삽입 (가사 동반)
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault(); insertGakBelow(false); return;
    }
    if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    // Enter: 커서 자리에서 각 나누기 — 가사에도 같은 자리에 빈 줄을 넣어 어긋나지 않게
    if (e.key === "Enter") {
      e.preventDefault(); insertGakBelow(true); return;
    }
    const v = this.value;
    if (e.key === "ArrowRight") {
      let p = -1;
      for (let i = this.selectionEnd; i < v.length; i++) {
        if (v[i] === "|" || v[i] === "\n") { p = i + 1; break; }
      }
      if (p < 0) return;   // 마지막 정간이면 기본 동작
      e.preventDefault();
      this.setSelectionRange(p, p);
      syncActiveFromCursor();
      return;
    }
    if (e.key === "Backspace" && this.selectionStart === this.selectionEnd) {
      let p = this.selectionStart;
      if (p > 0 && (v[p - 1] === "|" || v[p - 1] === "\t")) {
        e.preventDefault();
        if (v[p - 1] === "|") p--;                       // | 하나만 건너뛰고
        while (p > 0 && v[p - 1] === "\t") p--;          // 그 앞 정렬 탭도 함께
        this.setSelectionRange(p, p);
        syncActiveFromCursor();
        return;
      }
    }
    if (e.key === "Delete" && this.selectionStart === this.selectionEnd) {
      let p = this.selectionEnd;
      if (p < v.length && (v[p] === "|" || v[p] === "\t")) {
        e.preventDefault();
        while (p < v.length && v[p] === "\t") p++;
        if (v[p] === "|") p++;
        this.setSelectionRange(p, p);
        syncActiveFromCursor();
        return;
      }
    }
  });
  $("melody").addEventListener("scroll", function () {
    $("melodyHlBack").scrollTop = this.scrollTop;
    $("melodyHlBack").scrollLeft = this.scrollLeft;
  });
  ["keyup", "click", "select", "focus"].forEach(function (ev) {
    // 직접 입력 중 글상자 내용을 갱신하면 비동기 select가 뒤늦게 발생한다.
    // 노란 표시와 '현재 각'을 이 글상자의 마지막 칸으로 덮어쓰지 않는다.
    $("melody").addEventListener(ev, function () {
      if (inputMode === "editor") syncActiveFromCursor();
    });
  });
  $("gakInsertBtn").addEventListener("click", function () { insertGakBelow(false); });
  $("gakDeleteBtn").addEventListener("click", function () { deleteGakAtCursor(); });

  // 장단 편집 → 렌더 + 장단 칸 하이라이트 갱신
  $("jangdan").addEventListener("input", function () { render(); syncJangdanFromCursor(); });
  ["keyup", "click", "select", "focus"].forEach(function (ev) {
    $("jangdan").addEventListener(ev, syncJangdanFromCursor);
  });
  attachGakGridGuard("jangdan", syncJangdanFromCursor);
  $("jangdanReset").addEventListener("click", resetJangdan);
  // 장단 선택 — 고른 뒤 칸을 '선택'으로 되돌린다. 지금 악보의 장단이 목록의 어느 것인지를
  // 이 칸이 말해 주지는 않기 때문이다(고른 뒤에 손으로 고칠 수 있으므로 이름이 남으면
  // 거짓말이 된다). 명령을 내리는 칸이지 상태를 보여주는 칸이 아니다.
  if ($("jangdanPreset")) {
    $("jangdanPreset").addEventListener("change", function () {
      const v = this.value;
      this.value = "";
      if (v !== "") applyJangdanPreset(parseInt(v, 10));
    });
  }

  // 가사 편집 → 렌더 + 가사 줄 하이라이트 갱신
  $("lyrics").addEventListener("input", function () { syncLyricsFromEditor(); render(); syncLyricsFromCursor(); });
  ["keyup", "click", "select", "focus"].forEach(function (ev) {
    $("lyrics").addEventListener(ev, syncLyricsFromCursor);
  });
  attachGakGridGuard("lyrics", syncLyricsFromCursor);
  $("lyricsReset").addEventListener("click", resetLyrics);

  // 시김새 크기/위치 미세조정 모드 — 직접 입력 모드(#ornEditToggle)와 에디터 모드
  // (#ornEditToggleEd) 두 버튼이 같은 ornEditMode를 공유한다. 어느 쪽을 눌러도 두 버튼의
  // 켜짐 표시(.on)를 함께 맞춘다.
  function setOrnEditMode(on) {
    ornEditMode = on;
    document.querySelectorAll(".orn-edit-toggle").forEach(function (b) {
      b.classList.toggle("on", on);
    });
    if (!ornEditMode) { ornSel = null; hideOrnPanel(); }
    render();
  }
  // 다른 입력 동작(팔레트 클릭·탭 전환 등)을 하면 미세조정 모드를 저절로 끈다 —
  // 켜둔 걸 깜빡하고 엉뚱한 데를 만지는 실수를 막는다. 켜져 있지 않으면 아무 일도 안 함.
  function exitOrnEditMode() { if (ornEditMode) setOrnEditMode(false); }
  document.querySelectorAll(".orn-edit-toggle").forEach(function (b) {
    b.addEventListener("click", function () { setOrnEditMode(!ornEditMode); });
  });
  // 시김새 숫자 단축키(1~0)는 직접 입력 모드에서 늘 살아 있다(별도 켜기 없음) —
  // 이 버튼은 번호마다 어떤 시김새를 배정할지 바꾸는 줄(#ornAddMapBar)만 열고 닫는다.
  $("ornMapToggle").addEventListener("click", function () {
    const bar = $("ornAddMapBar");
    const open = !bar.classList.contains("open");
    bar.classList.toggle("open", open);
    $("ornMapToggle").classList.toggle("on", open);
  });
  // 구간 지우기 — 토글이 아니라 즉시 실행 버튼. 지금 선택된 구간(드래그로 고른 것)이
  // 있어야 동작하고, 없으면 아무 일도 안 한다(refreshMelSelBtns가 매 렌더 disabled 처리).
  // 고른 구간이 없으면 지울 것을 고르러 가는 길을 연다 — 선택 모드로 넘기고 안내 줄을 띄운다.
  // 그 자리에서 바로 지우지는 않는다(고른 뒤 한 번 더 누르는 것이 곧 '지운다'는 확인이다).
  $("rangeClearToggle").addEventListener("click", function () {
    if (!hasMelSel()) {
      if (cursorMode !== "select") setCursorMode("select");
      clearArmHint = true;
      refreshMelSelBtns();
      return;
    }
    clearMelodySel();
  });
  // 정간 구간을 고른 채 Delete·Backspace = [내용 지우기]. 글자를 치는 중이거나(입력칸)
  // 시김새를 골라 둔 상태(위의 시김새 삭제 단축키가 맡는다)면 비켜선다.
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
    if (listenSession || (ornEditMode && ornSel) || !hasMelSel()) return;
    e.preventDefault();
    clearMelodySel();
  });
  $("octaveUp").addEventListener("click", () => shiftSelectedOctave(1));
  $("octaveDown").addEventListener("click", () => shiftSelectedOctave(-1));
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        !selectModeOn() || !hasMelSel() || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    if (e.target.closest("input,textarea,select,[contenteditable=true],.modal-overlay")) return;
    e.preventDefault();
    if (!e.repeat) shiftSelectedOctave(e.key === "ArrowUp" ? 1 : -1);
  });
  // 구간 복사·오려두기·붙여넣기 (⌘/Ctrl+C·X·V) — 드래그로 고른 구간이 대상이고,
  // 붙여넣기는 **고른 구간의 첫 칸부터** 덮어쓴다. 버튼은 두지 않기로 했다.
  // **정간과 곁줄은 서로 안 섞인다**: 지금 고른 줄(melSelLane)의 것만 담고 그 줄에만 붙는다.
  // 글자를 치는 중(input/textarea)이거나 글을 고른 상태면 브라우저 기본 동작에 양보한다 —
  // 도움말·안내문은 user-select가 살아 있어 거기서 ⌘C가 먹어야 한다.
  document.addEventListener("keydown", function (e) {
    if (listenSession || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const k = (e.key || "").toLowerCase();
    if (k !== "c" && k !== "x" && k !== "v") return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (window.getSelection && String(window.getSelection())) return;
    const lane = melSelLane;
    if (lane === "ly") {
      const r = selRange();
      if (!r) return;
      if (k === "v") {
        if (!lyClip || !lyClip.length) return;
        e.preventDefault();
        const lastSeq = Math.max(0, gakCellOffset(parseMelodyOffsets(melodyFull).length) - 1);
        const end = Math.min(r.lo + lyClip.length - 1, lastSeq);
        melSelRanges = [];
        melSelStart = seqToCell(r.lo); melSelEnd = seqToCell(end);
        pasteLyCells(r.lo, lyClip);
        return;
      }
      e.preventDefault();
      copyLyRange(k === "x");
      return;
    }
    // 정간 — 총보 네모면 파트별 덩이, 파트보면 덩이 하나(같은 길을 지난다)
    if (!selByPart().length) return;
    if (k === "v") {
      if (!melClip || !melClip.block || !melClip.block.length) return;
      e.preventDefault();
      // 붙인 만큼으로 선택을 넓혀 무엇이 들어갔는지 눈에 보이게 한다(악보 끝에서 잘린 만큼은 빼고).
      const groups = selByPart();
      const startP = groups[0].p, startSeq = groups[0].ranges[0].lo;
      const nCells = melClip.block[0].length;
      const lastSeq = Math.max(0, gakCellOffset(parseMelodyOffsets(melodyFull).length) - 1);
      const end = Math.min(startSeq + nCells - 1, lastSeq);
      pasteMelClip();
      // 붙인 자리만 보이게 — 흩어져 골라 두었던 것은 여기서 걷는다
      if (melSelRect) {
        const pHi = Math.min(parts.length - 1, startP + melClip.block.length - 1);
        const a = seqToCell(startSeq), b = seqToCell(end);
        melSelRect = { pLo: startP, pHi: pHi, gLo: a.gi, gHi: b.gi, rLo: a.ci, rHi: b.ci };
        syncRectToRanges();
      } else {
        melSelRanges = [];
        melSelStart = seqToCell(startSeq); melSelEnd = seqToCell(end);
      }
      render();
      return;
    }
    e.preventDefault();
    copyMelRange(k === "x");
  });
  // 셀 서식 — 배경색/테두리 각각 칠하기·지우기 버튼 4개. 전부 '지금 선택된 구간'에 즉시
  // 적용되는 실행 버튼(토글 아님). 색은 그냥 '지금 고른 값'일 뿐이라 여러 색을 번갈아
  // 칠해도 칠하기/지우기 버튼 자체는 서로 안 헷갈리게 분리해둔다.
  $("cellFillPaintToggle").addEventListener("click", function () {
    if (!hasMelSel()) return;
    applyCellFillSel(cellStylePendingColor);
  });
  // 버튼은 전부 '즉시 실행' — 악보에서 정간을 먼저 드래그로 고른 뒤 누르면 바로 적용된다.
  function applyBorderToSelection(spec, mode) {
    if (!hasMelSel()) return;
    applyCellBorderSel(spec, mode);
  }
  $("cellStyleColorPicker").addEventListener("change", function () {
    cellStylePendingColor = $("cellStyleColorPicker").value;
  });
  // 합치기 — 고른 칸들 '사이'의 가로줄만 style:"none"으로 덮어 한 칸처럼 보이게 한다.
  // 바깥(고르지 않은 칸과 맞닿은) 줄은 mode "inner"가 애초에 안 고르므로 그대로 남는다.
  // 나누기는 그 자리를 지워(spec=null) 원래 격자선으로 되돌린다.
  $("cellMergeBtn").addEventListener("click", function () {
    applyBorderToSelection({ width: "medium", style: "none" }, "inner");
  });
  $("cellUnmergeBtn").addEventListener("click", function () {
    applyBorderToSelection(null, "inner");
  });
  // 없애기 — 좌우 벽과 사이 줄을 style:"none"으로 덮어 고른 구간을 각에서 도려낸 빈 자리로.
  // 위아래 이웃과 맞닿는 가로줄은 mode "erase"가 안 고르므로 남는다(그 줄은 이웃 칸의 벽이기도
  // 해서 같이 지우면 남의 칸이 열린다). 되돌리는 길은 [초기화](네 변을 다 지움).
  $("cellEraseBtn").addEventListener("click", function () {
    applyBorderToSelection({ width: "medium", style: "none" }, "erase");
  });
  // 가로줄 방향 토글(위/아래) — 둘 다 끄면 모양 버튼이 할 일이 없으므로, 마지막 하나는
  // 꺼지지 않게 막는다(끄고서 왜 아무 일도 안 일어나는지 헤매지 않도록).
  ["Top", "Bottom"].forEach(function (Side) {
    const key = Side.toLowerCase();
    $("cellBorderSide" + Side).addEventListener("click", function () {
      const other = key === "top" ? "bottom" : "top";
      if (cellBorderSides[key] && !cellBorderSides[other]) return;   // 마지막 하나는 유지
      cellBorderSides[key] = !cellBorderSides[key];
      $("cellBorderSide" + Side).classList.toggle("on", cellBorderSides[key]);
    });
  });
  // 모양 버튼이 곧 실행 버튼 — 고른 정간의 위/아래(토글) 가로줄을 그 모양으로.
  Object.keys(CELL_BORDER_SHAPES).forEach(function (key) {
    const id = "cellBorderShape" + key.charAt(0).toUpperCase() + key.slice(1);
    $(id).addEventListener("click", function () {
      applyBorderToSelection(CELL_BORDER_SHAPES[key], "sides");
    });
  });
  // 초기화 — 고른 정간에 해둔 걸 전부 물린다: 배경색 + 네 변의 테두리(합치기·없애기가 씌운
  // style:"none"까지). 예전엔 '색 지우기'와 '기본'(테두리 지우기) 두 버튼이었는데, '이 칸에
  // 해둔 걸 물리고 싶다'는 하나의 마음에 버튼이 둘이라 매번 어느 쪽인지 생각해야 했다.
  // 네 변을 다 지우는 건(위/아래 토글 무시) 의도한 것 — UI가 좌우를 못 만드는 만큼, 옛 파일이
  // 물고 있는 좌우 테두리를 걷어낼 유일한 길이라 일부러 'all'이다.
  $("cellStyleResetBtn").addEventListener("click", function () {
    if (!hasMelSel()) return;
    applyCellFillSel(null);
    applyBorderToSelection(null, "all");
  });
  // 정간 구간 선택 — 드래그(다른 칸으로 번짐)로 확정되면 선택을 유지, 안 번지면(그냥 클릭)
  // 그 칸을 편집한다. 손을 뗀 위치가 정간 밖이어도 여기서 판가름한다.
  // 단, 셀 서식 모드(도구창/탭이 열려 있음)에서는 클릭도 '한 칸 선택'으로 유지 —
  // 내용 편집(노란 입력창)이 아니라 서식 적용 대상을 고르는 중이므로.
  // 파트보에서 **각 아래·위로 끌면 저절로 다음 각·이전 각으로 이어진다**(2026-08-26 사용자 요청).
  // 정간보는 다음 각이 **왼쪽**에 있어, 스프레드시트처럼 아래로만 끌면 그 각의 맨 아래에서
  // 멈춘다 — 이어가려면 손을 왼쪽 위로 올려야 했다. 여기서는 아래로 넘친 만큼을 '다음 각의
  // 그만큼'으로 옮겨 읽는다(글줄이 다음 줄로 넘어가듯). 위로 넘치면 이전 각의 끝 쪽으로 간다.
  //
  // 칸 위에 있는 동안은 예전처럼 mouseenter가 맡는다 — 여기는 **칸 밖으로 나갔을 때만** 든다.
  // 총보는 열이 파트마다 있어 '아래로 넘친 만큼'이 어느 열로 가야 하는지가 정해지지 않으므로
  // 대상이 아니다(총보는 네모 선택이 따로 있다).
  let melSelOverTarget = null;   // 같은 칸이면 다시 그리지 않으려고 기억해 둔다
  document.addEventListener("mousemove", function (e) {
    if (!selectModeOn() || !melSelActive || melSelLane !== "mel" || lyDragFrom || melSelRectFrom || scoreViewOn()) return;
    // 포인터가 놓인 쪽(page)의 SVG 좌표로 옮긴다
    let svg = null;
    for (let i = 0; i < pageSvgs.length; i++) {
      const r = pageSvgs[i].getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        svg = pageSvgs[i]; break;
      }
    }
    if (!svg) return;
    const pi = pageSvgs.indexOf(svg);
    const pt = svgPointFromEvent(svg, e);
    // 그 쪽에서 포인터의 x가 걸리는 각(열)을 찾는다 — 열 하나는 각 하나다(파트보라 P=1).
    let hitGak = null, top = 0, h = 0, n = 0;
    Object.keys(cellGeom).forEach(function (gk) {
      if (hitGak !== null) return;
      const row = cellGeom[gk], keys = Object.keys(row);
      if (!keys.length) return;
      const c0 = row[keys[0]];
      if (c0.page !== pi) return;
      if (pt.x < c0.x || pt.x > c0.x + c0.w) return;
      hitGak = parseInt(gk, 10); top = c0.y; h = c0.h; n = keys.length;
    });
    if (hitGak === null || !h) return;
    const rel = Math.floor((pt.y - top) / h);
    if (rel >= 0 && rel < n) return;        // 칸 위 — mouseenter가 맡는다
    const base = melCellSeq(hitGak, 0);
    const lastSeq = Math.max(0, gakCellOffset(parseMelodyOffsets(melodyFull).length) - 1);
    const target = Math.max(0, Math.min(lastSeq, base + rel));
    if (target === melSelOverTarget) return;
    melSelOverTarget = target;
    melSelDidDrag = true;
    melSelEnd = seqToCell(target);
    render();
  });

  document.addEventListener("mouseup", function () {
    melSelOverTarget = null;
    if (!melSelActive) return;
    melSelActive = false;
    // 곁줄에서 시작한 제스처 — 번지지 않았으면(그냥 한 번 누름) 입력 모드에선
    // **아무것도 안 건드린다**(곁줄 편집은 더블클릭이라, 여기서 다시 그리면 두 번째 눌림이
    // 새 요소에 떨어져 편집이 안 열린다). 선택 모드에선 그 한 칸을 고른다.
    if (lyDragFrom && !melSelDidDrag) {
      const from = lyDragFrom; lyDragFrom = null;
      if (selectModeOn()) { beginLySel(); melSelStart = from; melSelEnd = from; toggleSelectedCell(); render(); }
      return;
    }
    lyDragFrom = null;
    // 총보 네모 — 번졌으면 그대로 두고, 그냥 눌렀으면 예전처럼 그 파트로 갈아타고 편집을 연다
    if (melSelRectFrom) {
      const click = melSelClickPart;
      melSelRectFrom = null; melSelClickPart = null;
      if (melSelDidDrag) { render(); return; }
      if (click) {
        melSelRect = null; melSelRanges = [];
        switchPart(click.p);   // stash→전환→render까지 — 좌표가 새로 잡힌 뒤에 연다
        // 선택 모드면 갈아탄 파트의 그 칸을 골라 둔다(switchPart가 선택을 비우므로 뒤에)
        if (selectModeOn()) { setRectFrom(click, click); render(); return; }
        if (inputMode === "editor") CELL_EDIT.mel.setCursor(click.g, click.r, true);
        else openCellEditor("mel", click.g, click.r);
        return;
      }
      // 활성 파트 열을 그냥 누른 경우 — 선택 모드면 한 칸 선택으로 남기고, 아니면 편집
      if (selectModeOn()) { render(); return; }
      const c = melSelRect;
      melSelRect = null; melSelRanges = []; render();
      if (c) {
        if (inputMode === "editor") CELL_EDIT.mel.setCursor(c.gLo, c.rLo, true);
        else openCellEditor("mel", c.gLo, c.rLo);
      }
      return;
    }
    toggleSelectedCell();
    if (!melSelDidDrag && !selectModeOn() && !melSelAdd) {
      const s = melSelStart;
      melSelStart = null; melSelEnd = null;
      render();
      if (inputMode === "editor") CELL_EDIT.mel.setCursor(s.gi, s.ci, true);
      else openCellEditor("mel", s.gi, s.ci);
    } else {
      // 구간이 잡히면 **입력칸에서 포커스를 뗀다.** ⌘C·⌘X·⌘V 핸들러는 글자를 치는 중이면
      // (target이 input/textarea) 브라우저 기본 동작에 양보하는데, 에디터 모드는 정간을
      // 한 번만 눌러도 선율 textarea에 포커스가 남으므로 그 뒤 드래그로 구간을 골라도
      // 단축키가 그 칸으로 가 버렸다 — 파란 선택이 눈에 보이는데 복사·붙여넣기는 아무 일도
      // 안 하니 기능이 없는 것처럼 보였다(2026-08-26 사용자 제보). 악보에서 구간을 끄는
      // 것과 글자를 치는 것은 다른 일이니, 손을 뗀 자리에서 포커스도 악보로 넘어와야 한다.
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT")) ae.blur();
      render();
    }
  });
  $("ornClose").addEventListener("click", function () { ornSel = null; hideOrnPanel(); render(); });
  $("ornReset").addEventListener("click", function () { updateOrnParams(0, 0, 0, true); });
  $("ornDelete").addEventListener("click", deleteSelectedOrn);
  // 시김새 미세조정 모드에서 시김새를 고른 뒤 Backspace/Delete로 바로 삭제
  document.addEventListener("keydown", function (e) {
    if (!ornEditMode || !ornSel) return;
    if (e.key !== "Backspace" && e.key !== "Delete") return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;   // 텍스트 입력 중엔 글자 지우기로 그대로 둠
    e.preventDefault();
    deleteSelectedOrn();
  });
  document.querySelectorAll("#ornPanel .orn-row button").forEach(function (b) {
    b.addEventListener("click", function () {
      // 좌우·상하는 악보에서 직접 끄는 것으로 대신한다(패널에서 뺌) — updateOrnParams의
      // dDx·dDy 인자는 '위치·크기 초기화'가 아직 쓰므로 그대로 둔다.
      const a = b.getAttribute("data-a");
      if (a === "sz+") updateOrnParams(10, 0, 0);
      else if (a === "sz-") updateOrnParams(-10, 0, 0);
    });
  });

  // 크기·간격을 처음 값으로 초기화 (제목·선율 등 내용과 문서 구조는 그대로)
  // pageFill 50 = index.html 슬라이더 초깃값과 한 쌍 — 새 문서가 페이지를 어느 정도 채운
  // 상태로 시작하게 한 값이라 초기화도 같은 곳으로 돌아와야 한다.
  const LAYOUT_DEFAULTS = { sizeScale: 1, pageFill: 50, noteScale: 1, lyricsScale: 1, cellSize: 11, gakGap: 7, bandGap: 10 };
  $("layoutReset").addEventListener("click", function () {
    Object.keys(LAYOUT_DEFAULTS).forEach(function (id) { $(id).value = LAYOUT_DEFAULTS[id]; });
    render();
  });

  // 텍스트 추가 팝오버 + 크기·삭제 패널
  // 아래 편집 독 '텍스트' 탭의 추가 입력줄
  $("textAddBtn").addEventListener("click", function () {
    addCustomText($("textAddInput").value);
    $("textAddInput").value = "";
    $("textAddInput").focus();
  });
  $("textAddInput").addEventListener("keydown", function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter") { e.preventDefault(); $("textAddBtn").click(); }
  });
  // 목록 맨 위 제목·부제 항목의 내용 칸 → 설정 › 문서 탭(정본)
  wireTextMirror("titleMirror", "title");
  wireTextMirror("subMirror", "subtitle");
  // 각 이름 도구창 — 각 번호(1부터)와 이름으로 추가 (악보에서 각 위를 직접 클릭해도 됨)
  $("gakNameAddBtn").addEventListener("click", function () {
    const num = parseInt($("gakNameAddGak").value);
    if (!num || num < 1) { $("gakNameAddGak").focus(); return; }
    setGakName(num - 1, $("gakNameAddInput").value);
    $("gakNameAddInput").value = "";
    $("gakNameAddInput").focus();
  });
  $("gakNameAddInput").addEventListener("keydown", function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter") { e.preventDefault(); $("gakNameAddBtn").click(); }
  });
  $("textPanelClose").addEventListener("click", function () { textSel = null; hideTextPanel(); render(); });
  $("textPanelDelete").addEventListener("click", function () { if (textSel != null) deleteCustomText(textSel); });
  document.querySelectorAll("#textPanel .orn-row button").forEach(function (b) {
    b.addEventListener("click", function () {
      const a = b.getAttribute("data-a");
      if (a === "sz+") updateTextSize(1);
      else if (a === "sz-") updateTextSize(-1);
    });
  });

  // 재생 버튼 = 상태 토글: 멈춰 있으면 재생, 재생 중이면 일시정지, 일시정지면 이어하기
  $("btnPlay").addEventListener("click", function () {
    if (!playing) playMelody(); else togglePause();
  });
  $("btnStop").addEventListener("click", stopPlayback);
  // 진행 막대 — 끄는 동안은 시간 글자만 따라가고, 놓는 순간(change) 그 자리부터 이어 듣는다.
  // 놓은 뒤 포커스를 떼야 스페이스바가 다시 재생·일시정지로 먹는다(입력칸이면 비켜서므로).
  $("playSeekRange").addEventListener("input", function () {
    seekDragging = true;
    $("playSeekNow").textContent = fmtPlayTime(parseFloat($("playSeekRange").value) || 0);
  });
  $("playSeekRange").addEventListener("change", function () {
    seekDragging = false;
    const t = parseFloat($("playSeekRange").value) || 0;
    const loop = playState?.loop;
    if (loop && (t < loop.from || t >= loop.end)) setListenLoop(null);
    seekTo(t);
    $("playSeekRange").blur();
  });
  // 스페이스바 = 재생 버튼과 같다: 멈춰 있으면 재생, 재생 중이면 일시정지 ↔ 이어하기.
  // (예전엔 재생 중에만 먹었는데 '스페이스로 재생도 시작하게' 해 달라는 제안이 있었다 — 2026-11-19
  // 문의·제안 게시판.) 글자를 치는 자리에서는 띄어쓰기라 비켜선다. 방금 누른 버튼에 포커스가
  // 남아 있으면 브라우저가 스페이스를 그 버튼 클릭으로도 처리해 두 번 뒤집히므로 포커스를 뗀다.
  document.addEventListener("keydown", function (e) {
    if (e.key !== " ") return;
    if (e.isComposing || e.keyCode === 229 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const t = e.target;
    const tag = (t && t.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (t && t !== document.body && typeof t.blur === "function") t.blur();
    // 모달(새 문서·도움말·게시 창 등)이 떠 있으면 재생을 시작하지 않는다 — 거기서 친 스페이스다
    if (!playing && [].some.call(document.querySelectorAll(".modal-overlay"), function (m) {
      return getComputedStyle(m).display !== "none"; })) return;
    if (!playing) playMelody(); else togglePause();
  });
  // 기준음(황 음고) 변경 → 저장 + 팔레트의 황 음고 셀렉트·피아노 건반 라벨도 따라감
  $("hwangPitch").addEventListener("change", function () {
    $("pianoBase").value = $("hwangPitch").value;
    saveState();
    if (palView === "yul" && yulMode === "piano") buildPalette();
  });
  // 개인의 청취 설정은 문서에 넣지 않는다. 다른 악보를 열어도 같은 선택을 유지한다.
  const soundChoice = $("playSound"), defaultChoice = $("playDefaultInstrument");
  const defaultKey = "jgb_play_default_instrument_v1";
  Object.keys(INSTRUMENT_PRIORITY).forEach(name => defaultChoice.add(new Option(name, name)));
  function describeSound() {
    defaultChoice.disabled = !instrumentSound() || !window.jgbInstruments.setDefaultInstrument;
    $("playSoundHint").textContent = instrumentSound()
      ? "악기를 정하지 않은 파트에만 적용됩니다."
      : "모든 파트의 선율을 사인파로 재생합니다.";
  }
  let savedInstrument;
  try {
    if (localStorage.getItem("jgb_play_sound_v1") === "sine") soundChoice.value = "sine";
    savedInstrument = localStorage.getItem(defaultKey);
  } catch (e) {}
  defaultChoice.value = window.jgbInstruments?.setDefaultInstrument?.(savedInstrument) || "가야금";
  describeSound();
  defaultChoice.addEventListener("change", function () {
    const name = window.jgbInstruments.setDefaultInstrument(defaultChoice.value);
    try { localStorage.setItem(defaultKey, name); } catch (e) {}
    if (ornInstrument === "all") previewSerial++;
    const request = playState || playPending;
    if (instrumentSound() && request?.built.events.some(e => e.instrument === "all")) refreshPlaybackSound();
  });
  soundChoice.addEventListener("change", function () {
    try { localStorage.setItem("jgb_play_sound_v1", soundChoice.value); } catch (e) {}
    describeSound();
    previewSerial++;
    refreshPlaybackSound();
  });
  // 장구와 시김새 설정은 다음 재생부터 반영한다.
  $("playJanggu").addEventListener("change", saveState);
  $("playSigimsae").addEventListener("change", saveState);
  // 시작 각 — 범위 밖 값은 떠날 때 1 이상으로 당긴다(곡보다 큰 번호는 재생할 때 처음부터로 친다)
  $("playFromGak").addEventListener("change", function () {
    const v = Math.max(1, parseInt($("playFromGak").value, 10) || 1);
    $("playFromGak").value = v;
    if (listenSession && !listenSession.loop) { listenSession.start = null; updateListenHint(); }
    updatePlayButtons();
    saveState();
  });
  // [현재 각] — 편집 중인(노란 표시) 각을 시작 각으로. 편집 중인 칸이 없으면 처음부터.
  $("playFromHere").addEventListener("click", function () {
    const position = currentCellPosition();
    $("playFromGak").value = position ? position.gi + 1 : 1;
    $("playFromGak").dispatchEvent(new Event("change"));
  });
  function currentCellPosition() {
    if (listenSession) return listenSession.spot || listenSession.start;
    if (selectModeOn() && hasSel()) {
      const ranges = melSelLane === "ly" ? selRangeList() : selByPart().flatMap(g => g.ranges);
      if (ranges.length) return seqToCell(Math.min(...ranges.map(r => r.lo)));
    }
    const g = cellGeom[activeGak];
    return g && g[activeCellIdx] ? { gi: activeGak, ci: activeCellIdx } : null;
  }
  function playCurrentCell() {
    const position = currentCellPosition();
    if (!position || playPending) return;
    if (playing) stopPlayback();
    playMelody(position);
  }
  $("melInputPos").addEventListener("mousedown", e => e.preventDefault());
  $("melInputPos").addEventListener("click", playCurrentCell);
  $("rangePlay").addEventListener("click", playCurrentCell);
  // 입력·소리 토글 상태 저장
  $("palSound").addEventListener("change", saveState);
  $("palInsert").addEventListener("change", saveState);
  // 입력 모드 전환 (에디터 / 직접 입력) — 선율·장단·가사 전역 공통.
  // 직접 입력이면 선율만 추가로: 왼쪽 율명 팔레트 고정 + 오른쪽에 시김새 팔레트 상시 표시
  // (텍스트 에디터 대신) — 장단·가사는 팔레트 배치가 원래도 간단해 레이아웃을 바꿀 게 없다.
  // ed-head '?' 아이콘 — 텍스트 에디터의 문법 규칙 안내. #editorCol(이 아이콘이 속한 자리)은
  // 직접 입력 모드에선 통째로 숨겨지므로(CSS의 .mel-direct #editorCol) 이 문구는 에디터
  // 모드에서만 보이면 된다.
  const ED_MODE_TIP =
    "텍스트 입력 규칙\n" +
    "· 음 = 한글 율명(황·태·협…)\n" +
    "· 줄바꿈 = 각 구분\n" +
    "· | = 정간 구분\n" +
    "· 스페이스 = 한 정간 안 소박(음 여러 개)\n" +
    "· 음 뒤 < = 숨표\n" +
    "· 시김새 = 음 뒤 괄호 {}·[]·() 중 아무거나\n" +
    "· 분박 첫머리에서 {떠이어표}청임은 청임 왼쪽에 붙여 한 음으로 연주합니다.\n" +
    "예: 황 태|협<|임  (정간 3개 — 1번째는 황·태 소박, 2번째는 협+숨표)";
  function applyInputMode() {
    const direct = inputMode === "direct";
    // 상단바 버튼 글씨는 배율의 '100%'처럼 지금 값을 보여준다(기호는 body.input-direct로 CSS가 바꿈)
    if ($("modeToggleLbl")) $("modeToggleLbl").textContent = direct ? "직접 입력" : "에디터";
    if (!direct && cellEditInput) commitCellEditor(false);   // 에디터 모드로 돌아가면 열린 입력창 정리
    // 선율·장단·가사 리본이 뜬 바로 바뀌는 것도 이 클래스 하나로 같이 처리(CSS 참고)
    document.body.classList.toggle("input-direct", direct);
    $("melodyArea").classList.toggle("mel-direct", direct);
    if ($("edModeTip")) $("edModeTip").setAttribute("data-tip", ED_MODE_TIP);
    // 시김새 숫자 단축키(1~0)는 직접 입력에서 항상 활성 — 칩에 번호 배지가 늘 보이고,
    // 숫자키로 고른 뒤 악보의 음을 클릭하면 붙는다. 에디터 모드로 나가면 자동으로 꺼진다.
    ornAddMode = direct;
    if (!direct) ornAddArmed = null;
    refreshOrnAddBadges();
    // 구간 지우기·셀 서식(칠하기/지우기/프리셋)은 이제 에디터·직접 입력 두 모드 모두에서 쓸 수 있다
    // — 악보를 드래그로 고르는 동작 자체는 모드와 무관하기 때문. 셀 서식 도구창을 여닫는
    // winToggleCellStyle 버튼만 '뜬 도구창' 개념이라 직접 입력 전용으로 남고(CSS에서 숨김),
    // 에디터 모드에서는 대신 레일 탭(#dockRail의 '셀 서식')으로 같은 내용을 도킹해서 본다.
    // 기능바(#melodyRibbon) 위치 — 직접 입력: 악보를 직접 만지므로 악보 바로 위(#main
    // 최상단)에 고정. 에디터: 작업 영역이 아래 독(텍스트 에디터·팔레트)이므로 독 맨 위
    // (리사이저 아래, 탭 내용 위)에 붙인다 — 어느 탭에서든 보이면서 손도 가깝게.
    const ribbon = $("melodyRibbon");
    if (direct) {
      // 공통 편집 도구는 악보 위에 고정하고, 입력 팔레트와 폭을 공유하지 않는다.
      const main = $("main");
      if (ribbon.parentNode !== main) main.prepend(ribbon);
    } else {
      const dock = $("editorDock");
      const dockBody = dock.querySelector(".dock-body");
      if (ribbon.parentNode !== dock || ribbon.nextSibling !== dockBody) {
        dock.insertBefore(ribbon, dockBody);
      }
    }
    if (direct) {
      // 예전엔 여기서 palView를 율명으로 되돌렸다 — 직접 입력엔 시김새 창이 따로 있었으니
      // 왼쪽 팔레트는 율명만 맡으면 됐다. 이제 한 창이 둘을 다 맡으므로 되돌리면 안 된다
      // (시김새를 보다가 모드를 오갈 때마다 율명으로 튄다).
      buildPalette();
      buildOrnAddMapBar();
      applyPalZoom();
      // 에디터에서 직접 입력으로 '전환한 순간'에만 율명 창을 기본으로 열어준다.
      // - 첫 로드/새로고침(lastApplied=null)에는 열지 않는다 — 직접 입력이 기본값이 되면서
      //   매번 율명 창이 저절로 떠 있던 문제. 악보만 깨끗하게 보이는 게 맞다.
      // - 모드가 안 바뀐 재적용(예: 전역 되돌리기의 상태 복원)에서도 지금 열려 있는
      //   도구창을 그대로 둔다 — 안 그러면 Cmd+Z를 누를 때마다 열어둔 창이 율명으로 튄다.
      if (lastAppliedInputMode === "editor") activateDirectPanel("paletteCol");
    }
    applyPaletteDock();   // 직접 입력은 왼쪽 탭 패널 하나로 통일
    lastAppliedInputMode = inputMode;
  }
  let lastAppliedInputMode = null;   // applyInputMode가 마지막으로 적용한 모드(전환 감지용)
  // 입력 방식 메뉴(#modePop) — 예전엔 <select>의 change였다. 메뉴 여닫기는 wireTopMenu가 맡고
  // (아래 상단바 드롭다운 절), 여기선 두 항목이 각자 모드를 고른다.
  function setInputMode(mode) {
    const next = mode === "editor" ? "editor" : "direct";
    if (next === inputMode) return;   // 같은 걸 다시 고르면 아무 일도 없어야 한다(분석 이벤트도 안 남김)
    exitOrnEditMode();   // 입력 방식(에디터↔직접) 전환 시 미세조정 끔
    inputMode = next;
    track("input_mode", { v: inputMode });
    applyInputMode();
    saveState();
  }
  $("modeDirect").addEventListener("click", function () { setInputMode("direct"); });
  $("modeEditor").addEventListener("click", function () { setInputMode("editor"); });

  // ---------- 기능바 도킹 위치 (위쪽 가로 / 왼쪽 세로, 직접 입력 전용) ----------
  // body.ribbon-left 클래스 하나로 CSS가 갈라진다(#main 가로 배치·#leftDock 세로 열).
  // 왼쪽 모드에서는 상단 도구줄과 분리한 #leftDock 탭 패널에 팔레트를 도킹한다.
  // dockDirectWins()가 열린 창을 옮기고, 닫히거나 떠 있는 창 모드로 돌아가면
  // 원래 자리(placeholder 주석 노드)로 되돌린다.
  // 왼쪽 도킹 열의 사용자 지정 폭(px). null = 마우스 도구 오른쪽 구분선에 정렬.
  // 손잡이(#leftDockResizer)를 끌면 정해지고, 더블클릭하면 자동으로 돌아간다.
  let leftDockW = null;
  const LEFTDOCK_MIN = 240;   // 최소 가로폭 보장
  function applyLeftDockW() {
    const ld = $("leftDock");
    if (!ld) return;
    if (typeof leftDockW === "number") {
      document.body.classList.add("leftdock-custom");
      ld.style.width = leftDockW + "px";
    } else {
      document.body.classList.remove("leftdock-custom");
      // 재생 모드 버튼이 추가돼도 기본 입력 패널 폭은 유지한다.
      if (listenSession) return;
      const ribbon = $("melodyRibbon"), divider = $("gakToolsDivider") || $("mouseToolsDivider");
      const aligned = document.body.classList.contains("ribbon-left") && window.innerWidth > 900;
      const r = divider.getBoundingClientRect(), main = $("main").getBoundingClientRect();
      const listenWidth = $("cursorPlay").getBoundingClientRect().right - $("cursorPan").getBoundingClientRect().right;
      const width = r.left + r.width / 2 + ribbon.scrollLeft - main.left - 4 - listenWidth;
      ld.style.width = aligned && r.width > 0 ? Math.max(LEFTDOCK_MIN, width) + "px" : "";
    }
  }
  (function () {
    const rz = $("leftDockResizer");
    if (!rz) return;
    rz.addEventListener("mousedown", function (e) {
      e.preventDefault();
      rz.classList.add("dragging");
      const startX = e.clientX;
      const startW = $("leftDock").getBoundingClientRect().width;
      function move(ev) {
        const maxW = Math.max(LEFTDOCK_MIN, window.innerWidth * 0.6);
        leftDockW = Math.round(Math.max(LEFTDOCK_MIN, Math.min(maxW, startW + (ev.clientX - startX))));
        applyLeftDockW();
      }
      function up() {
        rz.classList.remove("dragging");
        document.removeEventListener("mousemove", move);
        document.removeEventListener("mouseup", up);
        saveState();
      }
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    });
    rz.addEventListener("dblclick", function () { leftDockW = null; applyLeftDockW(); saveState(); });
  })();
  const DIRECT_WIN_HOME = new Map();   // 창 → 원래 자리 표시용 주석 노드
  const inputToolGroup = $("melodyRibbon").querySelector(".win-toggle-group");
  const inputToolHome = document.createComment("input-tools-home");
  inputToolGroup.before(inputToolHome);
  const toolbarLayoutObserver = new ResizeObserver(function () {
    $("main").style.setProperty("--edit-toolbar-height", $("melodyRibbon").offsetHeight + "px");
    applyLeftDockW();
  });
  toolbarLayoutObserver.observe($("melodyRibbon"));
  toolbarLayoutObserver.observe($("melodyRibbon").querySelector(".mouse-mode-tabs"));
  document.querySelectorAll(".direct-win").forEach(function (w) {
    const ph = document.createComment("win-home:" + w.id);
    w.parentNode.insertBefore(ph, w);
    DIRECT_WIN_HOME.set(w, ph);
  });
  function dockDirectWins() {
    const leftMode = document.body.classList.contains("ribbon-left");
    const anyOpen = !!document.querySelector(".direct-win.win-open");
    document.body.classList.toggle("palette-collapsed", leftMode && !anyOpen);
    $("paletteToggle").setAttribute("aria-expanded", String(leftMode && anyOpen));
    $("paletteToggle").title = (leftMode && anyOpen) ? "입력 도구 접기" : "입력 도구 펼치기";
    if (leftMode) {
      if (inputToolGroup.parentNode !== $("paletteTabs")) $("paletteTabs").appendChild(inputToolGroup);
    } else if (inputToolGroup.parentNode !== inputToolHome.parentNode) {
      inputToolHome.after(inputToolGroup);
    }
    document.querySelectorAll(".direct-win").forEach(function (w) {
      if (leftMode && w.classList.contains("win-open")) {
        if (w.parentNode !== $("paletteDockBody")) $("paletteDockBody").appendChild(w);
        // 떠 있을 때 끌어둔 인라인 좌표는 도킹(position:relative)에서 어긋남 유발 — 지운다
        w.style.top = ""; w.style.left = "";
      } else {
        const ph = DIRECT_WIN_HOME.get(w);
        if (ph && w.previousSibling !== ph) ph.parentNode.insertBefore(w, ph.nextSibling);
      }
    });
  }
  function applyPaletteDock() {
    document.body.classList.toggle("ribbon-left", inputMode === "direct");
    dockDirectWins();
    applyLeftDockW();
  }
  $("paletteToggle").addEventListener("click", function () {
    exitOrnEditMode();
    activateDirectPanel(document.querySelector(".direct-win.win-open") ? null : lastInputPanel);
  });
  // 율명 입력 방식 전환 (표 / 건반)
  document.querySelectorAll("#yulModeSeg .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      yulMode = b.getAttribute("data-mode");
      document.querySelectorAll("#yulModeSeg .seg-btn").forEach(function (x) {
        x.classList.toggle("active", x === b);
      });
      buildPalette();
    });
  });
  // 피아노 탭의 황 위치(E♭/C) = 재생 기준음과 같은 값 하나로 연동
  $("pianoBase").addEventListener("change", function () {
    $("hwangPitch").value = $("pianoBase").value;
    saveState();
    buildPalette();
  });
  // 템포(BPM)는 재생뿐 아니라 템포 표시(악보)에도 쓰이므로 바뀌면 다시 그림
  // 빠르기 숫자들은 눈으로 보며 맞추는 값이라 즉시 반영 — min이 20이라 한 자릿수(1·6…)는
  // 저절로 걸러져 '一分・一井' 같은 이상한 중간 표기가 안 나온다.
  wireLive($("tempoBpm"), render);
  // 각/장 창의 빠르기(BPM) 미러 — 재생 설정(#tempoBpm)과 양방향 연동. 확정 시 정본에 써넣고 렌더
  // (render가 다시 정본→미러를 맞추지만, 미러는 지금 포커스 중이라 그 단계는 건너뛴다).
  wireLive($("tempoBpmGak"), function () { syncPlayBpmFromLabel(); render(); });
  // 최대(선택) — 비우면 한 값 표기로 돌아간다
  if ($("tempoBpmGakMax")) wireLive($("tempoBpmGakMax"), function () { render(); });
  // 재생 설정에서 직접 만지면 그때부터 악보 표기와 끊어진다
  ["change", "input"].forEach(function (ev) {
    $("tempoBpm").addEventListener(ev, function () { tempoBpmUserSet = true; });
  });
  $("wantTempo").addEventListener("change", render);
  $("wantTempo").addEventListener("input", render);
  // 휴대전화에서는 상단바가 접혀 재생 버튼이 줄의 왼쪽에도 오른쪽에도 올 수 있다.
  function placePlayPop() {
    const pop = $("playPop");
    if (!pop.classList.contains("on")) return;
    const bar = $("playBar").getBoundingClientRect();
    const left = Math.min(bar.right, window.innerWidth - 8) - pop.offsetWidth;
    pop.style.left = Math.max(8, left) - bar.left + "px";
    pop.style.maxHeight = Math.max(0, window.innerHeight - pop.getBoundingClientRect().top - 8) + "px";
  }
  function setPlayPop(open) {
    const pop = $("playPop"), btn = $("playSettingsToggle");
    pop.classList.toggle("on", open);
    btn.classList.toggle("on", open);
    btn.setAttribute("aria-expanded", String(open));
    if (open) { placePlayPop(); pop.scrollTop = 0; }
  }
  window.addEventListener("resize", placePlayPop);
  $("playSettingsToggle").addEventListener("click", function (e) {
    e.stopPropagation();
    setPlayPop(!$("playPop").classList.contains("on"));
  });
  document.addEventListener("click", function (e) {
    // 둘러보기 카드를 누른 것은 '바깥'이 아니다 — 둘러보기가 열어 보여 주는 중이다
    if (e.target.closest && e.target.closest("#tourLayer")) return;
    if ($("playPop").classList.contains("on") && !$("playPop").contains(e.target) && e.target !== $("playSettingsToggle")) {
      setPlayPop(false);
    }
  });
  // 글자 크기 팝업(기능바 #sizeToggle → #sizePop) — 율명·곁줄 크기 슬라이더 둘을 담는다.
  // 재생 설정과 같은 문법(안을 눌러도 안 닫힘 — 슬라이더를 끄는 자리라서)이고, 자리만 fixed로
  // 버튼 아래에 잰다: 기능바는 에디터 독 안에도 들어가는데 그 상자가 넘침을 자르면 absolute
  // 팝업이 잘린다. 아래가 모자라면 위로 뒤집고 좌우는 화면 안으로 당긴다.
  function placeSizePop() {
    const pop = $("sizePop"), r = $("sizeToggle").getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let top = r.bottom + 8;
    if (top + h > vh - 8 && r.top - h - 8 >= 8) top = r.top - h - 8;
    pop.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + "px";
    pop.style.top = Math.max(8, top) + "px";
  }
  function setSizePop(on) {
    $("sizePop").classList.toggle("on", on);
    $("sizeToggle").classList.toggle("on", on);
    if (on) placeSizePop();
  }
  $("sizeToggle").addEventListener("click", function (e) {
    e.stopPropagation();
    setSizePop(!$("sizePop").classList.contains("on"));
  });
  $("sizeReset").addEventListener("click", function () {
    $("noteScale").value = 1; $("lyricsScale").value = 1;
    render();
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("#tourLayer")) return;
    if ($("sizePop").classList.contains("on") && !$("sizePop").contains(e.target) && !$("sizeToggle").contains(e.target)) setSizePop(false);
  });
  // 열려 있는 동안 버튼이 움직이면(창 크기·스크롤) 따라간다 — fixed라 가만두면 따로 논다
  window.addEventListener("resize", function () { if ($("sizePop").classList.contains("on")) placeSizePop(); });
  document.addEventListener("scroll", function () { if ($("sizePop").classList.contains("on")) placeSizePop(); }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && $("sizePop").classList.contains("on")) setSizePop(false);
  });
  // 상단바 드롭다운(배율 ▾·파일 ⋯) — 재생 설정 팝오버와 같은 열고닫기 문법.
  // 차이 하나: 메뉴는 항목을 고르면 할 일이 끝나므로 안을 클릭해도 닫는다.
  function wireTopMenu(btnId, popId) {
    $(btnId).addEventListener("click", function (e) {
      e.stopPropagation();
      const on = $(popId).classList.toggle("on");
      $(btnId).classList.toggle("on");
      // 아래가 모자라면 위로 뒤집는다 — 오선보 [출력]처럼 화면 아래쪽에 사는 메뉴는
      // 창을 낮추면 아래로 펼 자리가 없어 열려도 안 보인다(도구창 ? 안내의 placeGuide와
      // 같은 취지). 상단바 메뉴들은 늘 자리가 남아 이 가지를 안 탄다.
      if (on) {
        const pop = $(popId);
        pop.style.top = ""; pop.style.bottom = ""; pop.style.left = "";   // 먼저 제자리로 두고 재야 참값이 나온다
        // 스크롤 상자 안에 사는 메뉴(오른쪽 레일)는 CSS가 position:fixed로 띄운다 — absolute면
        // 상자 밖으로 나간 메뉴가 잘려 열려도 안 보인다. 그때는 자리를 여기서 재어 넣는다:
        // 버튼 **왼쪽**에 붙이고(레일이 화면 오른쪽 끝이라), 위아래는 화면 안으로 눌러 넣는다.
        if (getComputedStyle(pop).position === "fixed") {
          const r = $(btnId).getBoundingClientRect();
          const w = pop.offsetWidth, h = pop.offsetHeight;
          pop.style.left = Math.max(8, r.left - w - 8) + "px";
          pop.style.top = Math.max(8, Math.min(r.top, window.innerHeight - h - 8)) + "px";
          return;
        }
        if (pop.getBoundingClientRect().bottom > window.innerHeight - 8) {
          pop.style.top = "auto";
          pop.style.bottom = "calc(100% + 10px)";
        }
      }
    });
    $(popId).addEventListener("click", function (e) {
      // 메뉴 안의 고르는 칸(오선보 출력의 '오선 크기')은 누른다고 닫히면 안 된다 — 열자마자
      // 닫혀 값을 고를 수가 없다. 명령 버튼만 누르면 닫히는 것이 이 메뉴의 규칙이다.
      if (e.target.closest && e.target.closest("select, label, input, [data-keep]")) return;
      $(popId).classList.remove("on");
      $(btnId).classList.remove("on");
    });
    document.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("#tourLayer")) return;   // 둘러보기가 열어 둔 메뉴는 카드를 눌러도 안 닫힌다
      if ($(popId).classList.contains("on") && !$(popId).contains(e.target) && !$(btnId).contains(e.target)) {
        $(popId).classList.remove("on");
        $(btnId).classList.remove("on");
      }
    });
  }
  wireTopMenu("zoomVal", "zoomPop");
  wireTopMenu("viewToggle", "viewPop");   // 보기 전환(총보/파트보) — 악기 둘 이상일 때만 노출
  wireTopMenu("modeToggle", "modePop");
  wireTopMenu("screenToggle", "screenPop");   // 색상 메뉴 — 색상 테마 + 다크 전환
  // BETA 배지·저장 안내 팝오버는 타악 정간보(js/percussion.js)로 옮겼다(2026-11-16).
  // btnPrint(상단바 1급 버튼)·btnPng/btnExport/btnImport(오른쪽 레일)는 각자 제자리에 살고
  // 여기가 유일한 배선이다. 예전엔 사이드바 '출력' 탭에 진짜 버튼이 있고 상단바 더보기의
  // m* 항목이 그걸 대신 눌러주는 위임 구조였는데, 같은 명령이 두 군데 있는 게 헷갈려
  // 상단바로 일원화했다(사이드바 '보관' 탭엔 임시 저장만 남음).
  $("btnPng").addEventListener("click", downloadPng);
  $("btnPrint").addEventListener("click", () => { track("export_print"); window.print(); });
  // 출력 메뉴(오른쪽 레일) — 정간보 · 오선보 · 나란히를 한 자리에 모은 곳.
  // 메뉴 안 [정간보 인쇄]는 상단바 [인쇄]와 **같은 명령**이다(밖에 지름길이 하나 더 있는 것 —
  // 1급 버튼 예외라 그 하나만 두 자리에 산다, CLAUDE.md 참고).
  wireTopMenu("outToggle", "outPop");
  $("outPrintJgb").addEventListener("click", () => { track("export_print"); window.print(); });
  // 인쇄 → 'PDF로 저장'의 기본 파일명은 탭 제목(document.title)에서 오므로, 인쇄하는
  // 동안만 곡 제목으로 바꿨다가 되돌린다. beforeprint/afterprint 이벤트를 쓰므로
  // 인쇄 버튼뿐 아니라 브라우저 메뉴·Cmd/Ctrl+P로 인쇄할 때도 똑같이 적용된다.
  const APP_DOC_TITLE = document.title;
  // 인쇄창에 머문 시간 — **추정용**이다. 브라우저는 사용자가 종이에 뽑았는지 PDF로 저장했는지
  // 그냥 닫았는지 알려주지 않는다(규격이 일부러 막아 둔 것). 그래서 셀 수 있는 것은 '창을
  // 열었다'(export_print)까지인데, 열어보고 곧장 닫은 것과 무언가 고른 것 정도는 머문 시간으로
  // 어림잡을 수 있다. 이름에 closed·quick/used를 넣어 **추정임이 드러나게** 한다 — 대시보드에서
  // 이 값을 '진짜 인쇄된 장수'로 읽으면 안 된다.
  // 인쇄를 다루는 자리가 하나이도록 제목 바꾸기와 같은 리스너에 붙인다.
  const PRINT_QUICK_SEC = 3;
  let printOpenedAt = 0;
  window.addEventListener("beforeprint", function () {
    printOpenedAt = Date.now();
    const t = $("title").value.trim();
    if (t) document.title = t;
  });
  window.addEventListener("afterprint", function () {
    document.title = APP_DOC_TITLE;
    if (!printOpenedAt) return;   // beforeprint 없이 afterprint만 오는 경우는 세지 않는다
    const sec = (Date.now() - printOpenedAt) / 1000;
    printOpenedAt = 0;
    track("print_closed", { v: sec < PRINT_QUICK_SEC ? "quick" : "used" });
  });
  // [저장]은 메뉴(파일로 저장 · 임시 저장)를 연다 — 2026-10-12, 임시 저장이 보관 탭에서 옮겨 왔다
  $("exportFileBtn").addEventListener("click", exportFile);
  wireTopMenu("btnExport", "exportPop");
  $("btnExport").addEventListener("click", function () {
    if ($("exportPop").classList.contains("on")) setTimeout(function () { $("snapName").focus({ preventScroll: true }); }, 0);
  });
  $("btnMusicXml").addEventListener("click", exportMusicXml);
  if ($("btnMei")) $("btnMei").addEventListener("click", exportMei);
  // [불러오기] — 임시 저장이 하나도 없으면 고를 것이 파일뿐이라 메뉴 없이 곧장 파일 고르기를 연다.
  // 있으면 메뉴(파일에서 열기 + 임시 저장 목록)를 연다. 이 처리가 wireTopMenu보다 **먼저** 붙어야
  // 메뉴가 열리기 전에 가로챌 수 있다.
  $("btnImport").addEventListener("click", function (e) {
    if (!loadSnaps().length) { e.stopImmediatePropagation(); $("fileImport").click(); return; }
    renderSnapList();
  });
  wireTopMenu("btnImport", "importPop");
  $("importFileBtn").addEventListener("click", function () { $("fileImport").click(); });
  $("fileImport").addEventListener("change", function (e) {
    if (e.target.files && e.target.files[0]) importFile(e.target.files[0]);
    e.target.value = "";
  });

  // 입력 방법 가이드(?) 팝오버
  // 안내(?) 팝오버 공통 — 버튼 클릭으로 열고 닫기, 바깥 클릭으로 닫기
  // (선율/장단/가사/텍스트 입력 방법 · 시김새 조정 설명)
  // ? 안내 패널 자리잡기 — 패널이 position:fixed라 **화면 좌표**로 넣는다(까닭은 styles.css
  // .melody-guide 주석: 도구창이 overflow:auto라 absolute면 창 경계에서 잘렸다).
  // 자리 규칙은 '버튼 아래 왼쪽 맞춤'이 기본이고, 세 방향을 차례로 챙긴다:
  //   ① 가로 — 폭 240px가 화면 오른쪽을 넘으면 안으로 당긴다(왼쪽 여백도 지킨다).
  //   ② 세로 — 아래가 모자라면 버튼 위로 뒤집는다.
  //   ③ 위아래 둘 다 모자라면 넓은 쪽을 골라 max-height로 눌러 패널 안에서 스크롤시킨다.
  // (에디터 모드는 ? 버튼이 하단 독에 있어 아래가, 직접 입력은 도구창이 위쪽에 떠 있어
  //  위가 모자랄 수 있다 — 방향을 고정하면 어느 한쪽이 반드시 잘린다.)
  const GUIDE_M = 8;      // 화면 가장자리 여백
  const GUIDE_GAP = 6;    // 버튼과 패널 사이
  function placeGuide(g, btn) {
    g.style.maxHeight = ""; g.style.overflowY = "";
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const b = btn.getBoundingClientRect();
    const w = g.offsetWidth, h = g.offsetHeight;
    const left = Math.max(GUIDE_M, Math.min(b.left, vw - w - GUIDE_M));
    const below = vh - b.bottom - GUIDE_M - GUIDE_GAP;
    const above = b.top - GUIDE_M - GUIDE_GAP;
    let top;
    if (h <= below) top = b.bottom + GUIDE_GAP;
    else if (h <= above) top = b.top - GUIDE_GAP - h;
    else {
      const useUp = above > below;
      const cap = Math.max(120, useUp ? above : below);
      g.style.maxHeight = cap + "px"; g.style.overflowY = "auto";
      top = useUp ? Math.max(GUIDE_M, b.top - GUIDE_GAP - Math.min(h, cap)) : b.bottom + GUIDE_GAP;
    }
    g.style.left = left + "px";
    g.style.top = top + "px";
  }
  function makeGuideToggle(guideId, btnId) {
    const fn = function (show) {
      const on = typeof show === "boolean" ? show : !$(guideId).classList.contains("on");
      $(guideId).classList.toggle("on", on);
      $(btnId).classList.toggle("on", on);
      if (on) placeGuide($(guideId), $(btnId));
    };
    $(btnId).addEventListener("click", function (e) { e.stopPropagation(); fn(); });
    document.addEventListener("click", function (e) {
      if ($(guideId).classList.contains("on") && !$(guideId).contains(e.target) && e.target !== $(btnId)) {
        fn(false);
      }
    });
    // 열려 있는 동안 창 크기가 바뀌거나 어딘가 스크롤되면 버튼이 움직인다 — fixed 패널은
    // 따라가지 않으므로 다시 잡아 준다(스크롤은 도구창 안쪽에서도 나므로 캡처 단계로 듣는다).
    const follow = function () {
      const g = $(guideId);
      if (g && g.classList.contains("on")) placeGuide(g, $(btnId));
    };
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return fn;
  }
  const toggleMelodyGuide = makeGuideToggle("melodyGuide", "melodyGuideToggle");   // 처음 방문 안내에 재사용
  makeGuideToggle("inputModeGuide", "inputModeGuideToggle");
  // 시김새 전용 안내(#ornGuide)는 없앴다 — 창이 합쳐지며 #melodyGuide가 둘 다 다룬다.
  makeGuideToggle("jangdanGuide", "jangdanGuideToggle");
  makeGuideToggle("lyricsGuide", "lyricsGuideToggle");
  makeGuideToggle("textGuide", "textGuideToggle");
  makeGuideToggle("gakNameGuide", "gakNameGuideToggle");
  makeGuideToggle("shortcutsGuide", "shortcutsGuideToggle");

  // 사이드바 안내(?) 접기 — 설정 패널의 .hint(회색 작은 글씨)를 항목 이름 옆 ? 버튼 안으로.
  // 값보다 설명이 길어 무엇을 정하는 자리인지가 안 보였다. 마크업은 그대로 두고(문구를
  // 고칠 땐 index.html의 그 자리에서 고친다) 여기서 손잡이만 붙여 접는다.
  // 도구창의 ?(makeGuideToggle)와 달리 띄우지 않고 제자리에서 편다 — 까닭은 styles.css
  // .hint-btn 주석 참고. 새 .hint를 사이드바에 더하면 아무 배선 없이 같이 접힌다.
  function foldSidebarHints() {
    const QMARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
    document.querySelectorAll("#sidebar .hint").forEach(function (h) {
      // 붙일 자리는 '이 설명이 누구 것인가'로 정한다: 제 .field의 이름표(label) →
      // 이름표가 없는 칸(임시 저장처럼 label 없이 입력줄만 있는 곳)은 바로 위 묶음 머리글(.sec).
      // 둘 다 없으면 **접지 않는다** — 펼 손잡이가 없으면 글이 영영 안 보인다.
      // :scope > label — 칸 안쪽에 딸린 라벨(#stackCount의 '자동' 체크박스, 임시 저장 목록이
      // 나중에 그리는 것들)이 아니라 그 칸의 **이름표**만 집으려는 것.
      const field = h.closest(".field");
      let anchor = field && field.querySelector(":scope > label");
      if (!anchor) {
        let p = (field || h).previousElementSibling;
        while (p && !p.classList.contains("sec")) p = p.previousElementSibling;
        anchor = p;
      }
      if (!anchor) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "icon-btn hint-btn";
      btn.title = "설명 보기";
      btn.setAttribute("aria-label", "설명 보기");
      btn.innerHTML = QMARK;
      anchor.appendChild(btn);
      h.classList.add("folded");
      btn.addEventListener("click", function (e) {
        // 체크박스 항목은 이름표가 <label class="chk">라 그 안의 클릭이 체크박스를 뒤집는다 —
        // 안내를 여닫는 것만으로 설정이 바뀌면 안 되므로 여기서 끊는다.
        e.preventDefault(); e.stopPropagation();
        const on = !h.classList.contains("on");
        h.classList.toggle("on", on);
        btn.classList.toggle("on", on);
      });
    });
  }
  foldSidebarHints();

  // 버튼 호버 설명(.tip + data-tip) — 모두 body 바로 아래 뜬 공유 말풍선(#ribbonTipFloat)
  // 하나로 띄운다. CSS ::after 방식은 overflow 있는 조상(리본·도구창) 안에서 잘리고,
  // 화면 가장자리 버튼(맨 왼쪽 '새 문서' + 등)에선 가운데 정렬 때문에 창 밖으로 나갔다.
  // 여기는 뷰포트 기준으로 좌우를 밀어 넣고(클램핑) 위 공간이 없으면 아래로 뒤집는다.
  (function () {
    const float = $("ribbonTipFloat");
    if (!float) return;
    let hideTimer = null;
    function showFor(btn) {
      const tipText = btn.getAttribute("data-tip");
      if (!tipText) return;
      clearTimeout(hideTimer);
      float.textContent = tipText;
      const margin = 8;
      // 문구 길이에 따라 실제 높이가 달라지므로, 일단 띄워서 크기부터 잰다(위치는 아직 미정 —
      // top/left를 안 정한 상태론 화면 밖에 안 그려지니 켜자마자 바로 재도 무해하다).
      float.classList.add("on");
      const r = btn.getBoundingClientRect();
      const fr = float.getBoundingClientRect();
      // 버튼 위에 띄울 공간이 실제로 부족하면(뷰포트 맨 위 쪽) 아래로 뒤집는다
      const openDown = r.top - fr.height - margin < 0;
      float.classList.toggle("dir-up", !openDown);
      float.classList.toggle("dir-down", openDown);
      let left = r.left + r.width / 2 - fr.width / 2;
      left = Math.max(margin, Math.min(left, window.innerWidth - fr.width - margin));
      const top = openDown ? r.bottom + margin : r.top - margin - fr.height;
      float.style.left = left + "px";
      float.style.top = top + "px";
    }
    function hide() { float.classList.remove("on"); }
    document.querySelectorAll(".tip").forEach(function (btn) {
      btn.addEventListener("mouseenter", function () { showFor(btn); });
      btn.addEventListener("mouseleave", function () { hideTimer = setTimeout(hide, 30); });
      btn.addEventListener("mousedown", hide);
    });
  })();

  // ---------- 도움말 센터 · 둘러보기 · 첫 방문 환영 ----------
  // 상단바 ? 버튼(#btnHelp) → 도움말 모달(4탭), 그 안의 버튼 → 둘러보기(투어),
  // 진짜 첫 방문에만 환영 카드. 세 흐름 모두 마지막엔 새 문서 마법사로 수렴한다.
  const WELCOME_LS_KEY = "jgb_welcome_v1";

  // -- 도움말 센터 --
  // onClose: 첫 방문 흐름에서 "도움말을 닫으면 마법사"를 잇기 위한 1회용 콜백
  let helpOnClose = null;
  function showHelpPane(name) {
    // #helpModal 스코프 안에서만 토글 — 전역 .tab/.tabpanel(사이드바)과 절연
    document.querySelectorAll("#helpModal .help-tab").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-help") === name);
    });
    document.querySelectorAll("#helpModal .help-pane").forEach(function (p) {
      p.classList.toggle("active", p.getAttribute("data-help") === name);
    });
  }
  function openHelpModal(opts) {
    helpOnClose = (opts && opts.onClose) || null;
    track("help_open");
    $("helpModal").style.display = "flex";
  }
  function closeHelpModal() {
    $("helpModal").style.display = "none";
    const cb = helpOnClose; helpOnClose = null;
    if (cb) cb();
  }
  $("btnHelp").addEventListener("click", function () { openHelpModal(); });
  $("helpClose").addEventListener("click", closeHelpModal);
  $("helpModal").addEventListener("click", function (e) {
    if (e.target === $("helpModal")) closeHelpModal();
  });
  document.querySelectorAll("#helpModal .help-tab").forEach(function (btn) {
    btn.addEventListener("click", function () { showHelpPane(btn.getAttribute("data-help")); });
  });
  // **?** 한 키로 단축키 표를 연다(다시 누르거나 Esc로 닫는다). 도움말 창 → '단축키' 탭
  // 두 걸음이던 것을 한 걸음으로 — 단축키를 찾는 사람은 단축키로 찾는다.
  // 글자를 치는 중이면 그냥 '?'를 적어야 하므로 입력칸에서는 비켜선다(⌘C·V와 같은 규칙).
  document.addEventListener("keydown", function (e) {
    if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.isComposing || e.keyCode === 229) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    e.preventDefault();
    const open = $("helpModal").style.display === "flex";
    const onKeys = document.querySelector("#helpModal .help-pane[data-help=\"keys\"].active");
    if (open && onKeys) { closeHelpModal(); return; }
    if (!open) openHelpModal();
    showHelpPane("keys");
  });
  // 도해 2(정간 해부)의 시김새 표식 — 손그림 곡선 대신 실제 시김새 이미지(흘림표)를 끼운다.
  (function () {
    const fig = $("helpFigSigim"), url = symURL("flow");
    if (fig && url) {
      fig.setAttribute("href", url);
      fig.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", url);
    }
  })();
  $("helpTourBtn").addEventListener("click", function () {
    // closeHelpModal()을 쓰면 onClose(마법사)가 즉시 실행돼 버림 — 콜백을 투어 끝으로 넘긴다
    const cb = helpOnClose; helpOnClose = null;
    $("helpModal").style.display = "none";
    startTour(cb);
  });

  // -- 둘러보기(투어) --
  // 대상은 두 입력 모드에 공통으로 존재(리본은 모드에 따라 위치만 이동 — 매번 셀렉터로 재탐색)
  // 본문은 줄글 대신 • 글머리표 한 줄씩(\n 줄바꿈 — #tourCard p의 white-space:pre-line이 받는다).
  // 한 줄 = 한 정보. '여기서/거기서' 같은 가리키는 말 대신 대상 이름을 그대로 쓴다.
  // '정간에 쓰기' 단계의 예시 이미지 — 앱이 실제 그린 정간의 캡처(PNG 데이터 URL).
  // 재캡처 방법은 TOUR_STEPS 해당 단계 주석 참고.
  const TOUR_CELL_IMGS = {
    one: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALYAAAC2CAYAAAB08HcEAAAQAElEQVR4AeydBbBVRRjHv3mKyOgodozxjDHGwm4UaxTEwe4O7C7slrE7sBW7FbADux0TW+zOESwQ328v575zbp5z88SfYe/2nt3//u/ePd/37b6OSfonBFKIQIfpnxBIIQIidgonVUMy6xg1apR5bsSIETZs2LAi5+XL78ZKWLQPi1IcHT9+fOD73DFgwADz3MCBA23w4MFFzsuX342VsGgfFqU4Onz48CCxAzFFEoiAulwKAe2xS6GitMQjIGInfgo1gFIIiNilUFFa4hFAQWNd8nnnxowZUzSgnj17ujyvjPxJwmNSezGAk4VE7du3byBJK3YADkXSgkCiiJ0W0DWO5iMgYjcfYz2hDQiI2G0AXY9sPgIidvMx1hPagICI3QbQ9cjmIyBiNx9jPaEbgZaFROyWQa0HtRIBEbuVaOtZLUNAxG4Z1HpQKxEQsVuJtp7VMgRE7JZBrQe1EgERu1loq922IiBitxV+PbxZCIjYzUJW7bYVARG7rfDr4c1CQMRuFrJqt60IiNhthV8PbxYCjSB2s/qmdoVAzQiI2DVDp4pxRkDEjvPsqG81IyBi1wydKsYZARE7zrOjvtWMgIhdM3Rpqpi+sYjY6ZtTjagLARG7CwT9Tx8CInb65lQj6kJAxO4CQf/Th4CInb451Yi6EMgcsbvGrP8ZQEDEzsAkZ3GIInYWZz0DYxaxMzDJWRyiiJ3FWc/AmEXsDExyyoYYajgidiiYVChpCIjYSZsx9TcUAiJ2KJhUKGkIiNhJmzH1NxQCInYomFQoaQiI2HGeMfWtZgRE7JqhU8U4IyBix3l21LeaERCxa4ZOFeOMgIgd59lR32pGQMSuGTpVjDMCcSF2nDFS3xKIgIidwElTl6sjIGJXx0glEoiAiJ3ASVOXqyMgYlfHSCUSiICIncBJi2eX49UrETte86HeNAgBEbtBQKqZeCEgYrdpPl566SW78cYb7YMPPmhTD9L9WBG7TfN7/PHH23777WcrrbSS7bDDDvbRRx+1qSfpfKyI3aZ5XXHFFfNPHjFihK2wwgp255135tMUqA8BEbsG/BpRZbvttitqZvfdd7c333yzKF0J0REQsaNjFqjx8ccf2wYbbGCbbbaZnXzyyXb//ffbuHHjAmVKRRZccEFbYIEFirLeeuutojQlREdAxI6OWaDGpEmT7MUXX7THH3/czj33XNtxxx1t7rnnttNPPz1QrlSEcoXpfEkK0xSPjoCIHR2zQA1W3j322COQRuTMM8+0N954g2BZ98cffwTyBg8ebDPOOGMgTZHaEBCxa8MtUAsJR2dnZyCNyDTTTINX1n322WeBPKQkJPzzzz/23nvv2ejRo+2dd94hSS4iAiJ2RMBKFe/Vq5ddcsklRVmlyO4VGj9+vP3www9e1PmXXnqprbfeejb77LPbKqusYhtvvLGtvvrqtswyy9gNN9zgyugjHAJViB2uEZUyJ49ebLHF8lDMMsssNuWUU+bjEyZMsE8++cQeffRRu+yyy+zggw/O53mBiy++2F555RUvmvfHjh1rBxxwgD344IP5NAUqIyBiV8YnUu5GG22UL89qfMYZZ9huu+1mK6+8ss0666y23HLL2RZbbGFHHXWU3XbbbfmyYQPTTTdd2KKZLydiR6TAv//+a19++aW9/fbb9thjj9l1111np5xyiiPwhRdeGGht6NChdtddd9n7778fSC8VWWqppWzDDTe0XXbZxY444gjj5ZOVffjw4fbwww8bYkW2J6XqKq0YARG7GJOKKYsvvrgtueSS1rdvX9t8883toIMOsnPOOccRuFDKQUPTTjutW6m33HJLR9iLLrrI7rvvPiOdfNyRRx5pTzzxhF1//fV21llnuXK77rqrW9379+/v6s8wwwwUlQuJgIgdEiiv2IEHHhggpZeOv/DCC+Pl3TPPPGOff/65W3F5MWQl3mabbdx+3P8lWGeddfJ1FGgMAiJ2RBz32msv9xL47LPP2pVXXmnXXnutPfnkk/bFF1/Y888/71ZXr0kkH17Y7/sNnuacc05beuml/dmNDWe0tY6MjruuYSPtWHTRRW2TTTYxXhjZmngy6/nnn9+8f999950XdP7ff/9tzz33nB133HEuzsfvv/9uP/74I0G5BiIgYjcQTJry23/cfffd7iVw3333tX79+tkcc8zhXhAR+VEWx5bk1FNPJSjXQARE7AaCSVOLLLIInnNIRLAZuemmmyqq11nxXQV9NAwBEbthUOYawq46F8p9on3E9hpR3s4772yHH364Id9Gjv3yyy/b999/70R8udLdn4gVUbmzdeGkzYknnugOJKy99trGSyoaSnzaxAiru6ZCICBig0ID3Wyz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",
    split: "data:image/png;base64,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",
    joined: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALYAAAC2CAYAAAB08HcEAAAQAElEQVR4AeydB7gTRReGT/jtHSsq9t47Ygd7w94VBey9V0BQwUYRpdlAEOwdBASVLthAFESlCCiIBUVABUHgz7swYXayucnem5vs5h6eO+z0nf3my+yZM2dmqy21/vXu3XupiPhc/fr1rRzqVQSKjwCcdHkKd+2WVUtm0D9FoOQQUGKXXJfqA4GAEhsU1JUcAkrskutSfSAQyErs1157TWrUqKEushhUvb6Bk5C3LJeV2AsWLJBffvlFnWIQGQ7AybJITVpWYh977LEyaNAgdYpBZDgAJyFvWS4rsTfZZBOpU6eOOsUgMhyAk2WRmrSsxCaTOkUgbggosePWY9renBCIFbFzeiLNpAgkEVBiJ0HQv9JDQIlden2qT5REQImdBEH/Sg8BJXbp9ak+URIBJXYSBP0rGAIFu5ESu2BQ640KiYASu5Bo670KhoASu2BQ640KiYASu5Bo670KhoASu2BQ640KiYASu7LQ1nqLioASu6jw680rCwEldmUhq/UWFQEldlHh15tXFgJK7MpCVustKgJK7KLCrzevLATyQezKapvWqwiUGwEldrmhi0/B77//XjiLY9iwYTJ37tz4NLwCLa1yxH7xxRdl/fXXlxNOOEHeeecdWbJkSQXgi0fR66+/Xq688ko59dRTZeuttxbCX375ZTwaX85WVjliz5kzx4Pqk08+kYYNG8oxxxwj06ZN8+JK9b8DDjjA92gvvPCC1K1bV+68804xePgylECgyhH78MMP93XbF198IYcddph88803vvhSCtxxxx2y3XbbpT3SM888IzfccENafClExJbYCxculCFDhggjbxi5cbfddpMDDzzQ13d//fWXPP300764UgqsscYacu+99wY+Uu/evWX+/PmBaXGOjC2xP//8czn99NM9WXnrpNzI6/aRRx6Rn3/+OWt/7L333ml5atasmRZXShGHHHJI4OPwQ1999dUD0+IcGVti16pVy/d6nTx5skBs4jlEs6xOWWWVVdKSL7744rS4UopgwrzRRhulPdJ5552XFlcKEbEl9korrSRPPPFEWh8gVowdOzYt3o74/fff7aBcffXVEtTpvkwlENhss83SnoI3XVpkCUTElthgf9BBB3mkxG+7bbfd1g6m+Rnd7UhG66+//lpQBTZu3FjOOeccueCCC+T555+X3377zc4aa3/Qj3eHHXaI9TNlanysic1DQcS11loLb8oFjUwmcf78+QKJTZgrPxA0I9ddd5107txZPvjgA3nvvffkpptukp122sk7Ppd8cXeuCAZu1atXj/tjBbY/9sRmxn/SSSf5Hm611VaTWbNmyaeffuqNwvfdd583Au+7776y+eabC+KKr0CWwOOPP54lRzySV155ZV9Dd955Z1+4lAKxJzaigquj3XLLLWXHHXeU448/XhiFISYj8NSpU3PuO0Yz6j355JPlrrvuyrlclDP+/fffvubxfL6IEgpUi8uzvPnmm/Loo496q2UXXXSRt6jCTB9R4cEHH/Q9RqYRGRHFljPxt2vXzhvVET9YZv7xxx+FyeUPP/wgn332mSdn165d21d/XAM8l932rZNqUjtcSv5YEHvx4sWCvPvwww8Lq2V9+/ZNk5PtTmGkvv3226V9+/aePcioUaME/fa4cePE1ufWq1dPmDiSHzFliy22kDXXXFMSiYRdXcn4Z8+e7XuWUtbdx4LY//vf/7wJHWq5ffbZJ9U5LC6ce+653khujz633HKL3H333XLhhRd6I/s222wjZuKE3G0qwBDK+KvClXmH/ZxKbBuNIvmRmVu2bCkffvih/Prrr97kEDNMtBiXXXaZ7L777qmW/fTTTym/7WHUttMOPfRQO7mk/f/991/apDkXYs+bN0++++47mTBhgvzxxx9RsIbMqZ9iMWK7T8LiTLVq/qYzKpt8TCjxY5I6bdo06d+/vzRt2lRYlSTeOMQa4y/1a5A9TRCx//zzT0984+3IJHyrrbYS1KHMM7bffnvP7BWxEOOxKGPmZ0eUW5qlbfZCw2OPPSasqG244YaC6HL++edLx44d00asJ598MkutpZMMYe2nQXRbddVVhRF56NCh0qZNGznllFOExa2GDRvKK6+8koYX5ZmYs3B11FFHybPPPktUJF3JEBt52yCMuOGuLpo0rqi5zjrrrJw7hskr8immrYg/w4cP9yaj1BUX59pd8zx169YVRuTTTjtNEPN4rjDPgzksb8UwZQqVt2SIjYyN+g7gMEu9+eabvc5iVGZbFLL5mDFjPPkcNR5mqrxeyY9jRXLSpEmeKWzPnj0FFWKjRo281zD1IuOjUWEXCiPbrrvuKiwMjRgxguKRccjSqCw//vhjT435wAMPeJqf+vXr+9rIyIt60xcZMsAPwhUJQ1ZRadlLhtisqkFeCM2rEpkaORG7DzYX8NFLZG8WapCtmzVr5u2g4ZWKLMmKJDI4prAY37du3Vrefvttb+KUCf2RI0cKCzjo1zPlyXf86NGjvWV/LBl5httuu00uueQSz3yXH/fGG28se+21l5x44one4hRi2bvvviu8xcK0BVHlyCOPFNYM2GmDqAKuYMKXmtlH2bVr1zBVFjRv7InNSDt16lRv+Rx9NaMr8jSjLZ8mZgEHUtPpbANDb01HGR03kyBGr4qgjn6de1ekjsCyAZHcC/sYiM0zQC42C7DhIgx5EccgPz9+3k49evQQCIsGhIUcfkCvv/66Z0EJXsjd/IgZJPjhrLfeegGti05UJInN6xRwJ06cKLxS6bguXboIncpoyijMTN2MtCyusMgC+Pfcc4/XGYwsbEZglM4VbpbRGamYcDJasYCDLA4BUA3SoaS79VFunXXWcaMrJYx5wNFHH51T3bSVZ4CYboHBgwcLIhey9VVXXeWJVTwfA0MikXCzxy5cdGJjoISsinUdBIWsvE7RciArQypetawk8sqnM1j+ZmQJM9LSYTfeeKPcf//90qFDB3n55ZdlwIAB3kjPDwjdOMvojFSINIxW3bt397aMcc9evXp5Ixrp6HNRI2IlyCuZcrS3EL2/6aabyquvvuqp5BhB+VFxX8wFCDP69uvXT3iL0Vae4cwzzySLz6EN8UWUWKDoxIagyKqQhM7Ilay8Shm5GKWbNGnikZUOZyQaP368dOrUyddV6GyRSTGKwtYaMWX//fcXdLMbbLCBoBv3FcgSWHvttQWSFeuVzECAzMuPCg0H5gKEGX0ZEOw3CJoc93FYnXXjSilcdGIjJyIPm5HHBRfyolZCFGEkNStgaDYgMpMaOgmyknfPPfeUGjVqyB577OGrau+99/aFTYBtZMiWzz33nDDRQuzJ9cdl6ij2NZtmAtzcNjKJBj83vlTCRSc2oyUaCF7pgN2uXTvh9cmiAeIB4N91113exl1kXxZdcgHfHrHIz6sa1RwiyEMPPeSpwJhQ7rLLLsKr+tZbbxVUY4g9++23n6BJkBL4x25+jMaCHgWNCmYGQWlxjys6sZcD6IkCqNvQWjDhgXSueLBo0SKT3Xf9999/PZkS4vJDaNu2raeHtjMxSUIGveaaa6RVq1YecTNpEZhw0o7mzZsLizN2PXHzI2fbbWauce2113pRvJl423mBEvsvMsTOhitL5KjtmFwiH6OtMJoRZF0mnhAXGbNFixbeknC2OrOls1kYI6ts+aKczpvPbh8Y8XYyoh9vSQYDO08p+GNDbJZ+AZxRBjXewIEDvcUTwsTbjk5DdWXHIUMzsWSSxcocYg4qxRkzZghytZ3X9n/77bd2MFb+pUuXpj0bakwmvGiHzMOUokgSG2IHnWSEZuTSSy8VRAYMct5//31hWRxNAZNN03FcGeWZWCJrs5kAMSeRSAiHxbBUToeTz3VxflX36dMnbUMG9iE8IyuKLF7hZ3BAu4Q8TrgUXGyIDSkvv/xyH+aQFXmZRZszzjhDmPSxXYxMrnEOBEZ3y2TJTSM/emmutkPfjbWbHRcXP/MR1gjs9oIfm5+J44fNghd+HCuXmCHgLwUXG2IDNhsKuBqX6WAciOtODJHNEWcwXkKzwu4ZRnle1+iBXWtA1Ic4c6+4XTkjxX0mdhTZz3HEEUcIK7YmDhsayplwuGu0cseK2KzusfhgIMRaDz+qQiZ5GMBj1ARxsTwjzThet8bPlREK/Th6bHTixNkOudMOx8nPbnRWIO02gxtvPTsOPypOrsaxgIX9jAnH9RorYgMyIy1XHGRFtGBmj2EQK2/ZOgUZm1GKJXrsSVjMce2Q0RxsHeMd3PzIUVmCkXFBcxTSmKegRcJv3HnnnRf7E7BiR+zazlEILMkjorz00kve+R9YqzHhQx1oOgq1IOSdPn26oBXhdctmXyzVyMOXDbgax4TU+ON2hdDuaM1cBAwyPcsVV1whmBeYdOpgzoKIZuLido0dsV01Hkvs7EA/7rjjBNGChRhsR7CrNp3BJgFkazNxMvFcGeFteRxVYVkkoExUHVaRGHq57bNVe24aYSaSTJTxG4ftDgtlkNzExekaO2KzT69OnTopjDF4SgUsD51sguht8aPOYtT+6quvBLkcW27sQ0gzjs7kh2LCcboiLyOW2W1mFZYfth0X5CePq0XhbYh1JeJeUJkox8WO2ICJbTRXHCTlahyEZtGFkdzEIWowCiNPM4Hih8Grl10zrk1ILpoQU2+UrnxXBoMyt00sZiFzMwK7aW4YMQ57HDsezQrktt9qdnpU/bEkNnYkBlBECciINoR4bLmx7EMkMXmmTp3qrVKacKYr5GexJlN6VOMhNV8Cs9vHghMLMMwnmFhj5srzEUbFaec1fkQSdh+ZsLmCH3MbrCBNXNSvsSQ2o64NLK9fCJ7LqIIREJoAZGm7Dvzuq5i4qDtGaZfUaH0gO/s/7fYjWqDOw4Ixk3HXzjvvLKzk2uXwo4HCCpJFHIzOiIuyiyWxESkYfQywEBVbbGbyWO8xWnfr1s2z4EMbgiYE+xB2vtC56K1ZdmenCeo/6kE+RTzBHwfHfIGRmM0TdntRVWIXw1wEzRAjt52OH/GLPY74gxzWf0Zj5KYzovPDwXTBTYtSOJbEBkBWyRhhUdshB7I3ktG4QYMG3lcOOCLh4IMPFrQhkBf7EMrhIASdDun5AXz00UdCZ5IWBzdlyhRvVzqys91eftjYyEBq4tmAgLYj6O3E9jryBDnOSuTYiqBy5OfYBkyMwRFjMuKi5mJLbMjKK5htZYDKq/Kpp57yjjHDfoS4TG7BggWCdSAjOzpeNrti4Zfp9ZypnmLEY2KKTQyil7k/BGQrHGelcAyFiefK2w3TAfy2mzlzph1M81OOHfBpCVYEPyxEF952vA2tpKJ7sxC76O0rswHI1oMHD07Lww4ZlpXTEpZHoNdliXl5UBi5kTuZIKFBiSLBOYWKERl7c9NurrQb0wJWCxmhiXMdP150+3Z8pq1ydh7EO1Zo7bggPypT9o5iVIWIF5Sn0HGxJTakRhsSBBhihnkdB6UjlrBFwo3mfAAADW5JREFULEi1hfkmizvYkASVLXQcIyFb49DW2D9ijnQDA0hlLBrLahsTSd5wJg8qPOMv6wqxg+T0oDKcIsAPBvx5AxZzkhlLYqOyCiI1q5J0Pq9kVFdB4Ju4ddddV/hKgktu0hnBmTwVe5MBk1uIwvPQLhwke+ONN4SdMci5xOXiEomEMCdBn43uH/VoLuXAEVGGCXou+cmDmMebBKM1JrdM2IkvpIsVsZEL2YuIysoFidGIEcxVBbr57DDkhiRB5GYpmQklCz52mUL6kaeZOzCfwHKRQ+s574TNAolEolxNYRsdR1GEKczKLYNAWMMw2o46Eg0W5cPcs6J5Y0FsZF5m+7x+UVXZDw3YvPYYjcoSP+wytp9Oy0RuJmiMmnb+QvrRTDDaoa7EOg85tpD3t+/FZ0w4xoH5CQMBE1Y7PciPloqRnpVi+/zyoLz5jos8sXl1MvlB1nMfniVgxAbkTzctTBhyM6IE6bG5f5i68pmXHyrkqFCdeSxcvXp176BLCM4kERsSbG7YfYQZA/MS9pEyL8Dxo2TNgFO0+DHksSlZq4ossTFQYnRgKZiR034S9utxCCTquiCLPTtvrn4jltjaEsrSOVzVpSOAsRiDAqdisfUOVWMiUT4RKb32isVEktgsHjBpateuXerpePWxZw+jHo5FqIxXGx2EDMsEzdx4tdVWM169xgiBSBKbY8uYvEFmdKksvDBycnRuZW+uRRWI1gUVG5M2jh6OUX9qU5cjEElis2WLjbpTp071ThY9++yzvWMSlre50i+8Ytm0wKSNRZFKv6HeIO8IRJLYTJqwlc60kpZ3FLTCkkMgksQuJ8paTBFIIaDETkGhnlJCQIldSr2pz5JCQImdgkI9pYSAEruUelOfJYWAEjsFhXqKj0D+WqDEzh+WWlOEEFBiR6gztCn5Q0CJnT8staYIIaDEjlBnaFPyh4ASO39Yak0RQkCJXaTO0NtWLgJK7MrFV2svEgJK7CIBr7etXASU2JWLr9ZeJASU2HkAnoNhOBqBza1hq+OEWD70NHv27LBFNX8ZCCixywAn1yTO/+AEUg7AbNSokXD+Sa5lOVaND0ZxTAHHlHG4Zq5lNV9mBApA7Mw3L5UUe6cP29rY6T5s2LCcHm+rrbZK5RswYIBw9BiH/5R19mCqgHoyIqDEzghN7glz5871ZeYEpFNPPVXYUe9LCAgEHdXGoe3169cPyK1RuSKgxM4VqTLycRJqUPLo0aODon1xnOPti1ge4AxCDqVZHtRLSASU2CEBc7Nzth/ihxtPmOMjuJbl2LSc6ZQkDvEpq6ymZUZAiZ0Zm5xSRowYIYgebuY6deoIk0E3PijMmYRuPB9GUmK7qOQeVmLnjlVgTr734iZw3h6fErEnlW4eOxx02CTnFdp5iuqP4c2V2BXoNA5k5AsIbhUczbbBBhu40RnDQce17bvvvhnza0J2BJTY2THKmMM+kN1kQp+NXtqEc7kGiRxBZM+lLs2zDAEl9jIcQv/P5/WCiM33b8JWFjTJtPXbYevT/CJK7HKygAMy3aIce1weQgYdhbzOOuu41Ws4BAJK7BBgmawcBs+JrCbMFc3GlVdeiTe044RXuxCnvCYSCTtK/SERUGL7AcsaWrJkiTRu3DgtHxNGDj5PS8ghwh2x0apkK7Z06VJBh54tX1VNV2KH7PmuXbt6X+yyi/Gpuf3228+OCuV3R2yX6FQ2a9YsGTJkiPADOueccwSRZ+ONNxYmqj169JBFixaRTd1yBJTYy4HI5TJx4kTh3Gw7L5/gu/POO+2o0H73qwmQtG/fvtKqVSvhK2ks1uy4447C9yeR4/nig1kUwuT1xhtvFAyv+Gpa6JuXaAEldo4dC9ncr+JSlIUYDorHbxxiwrx580ww8Ir1HjYm/fv3F74OZmfCeIrv7KBh4StpfN3BTg/yc0g+BlWISdiHB+WpSnFK7Bx7my/guh95atGihQStGh533HGeqMAiC0TjA6CMtFdccYUnOjAC83k5vnZ2/vnnyz333JO1FXz2j6+aZbIrMRV07txZOnXqZIJV9qrEzqHrITTfCXezspweNJoa0YJRFKIhviAb8+EmRAe3jKvHRqzo06ePZ/aKhR+flsNSEHttPkXXvXt3tym+MKO8L6JKBZY9rBJ7GQ4Z/+ezfIy0QRkmT54caOh06623BmUX5HEmfny4iVEckk6aNEkgr12AieFBBx0kfEjKJT35sum4b7nlFrJVaafEztL9zZs3FwhsZ+OrZibMaI5e24S5HnHEEYLYgN84rP0GDRrkydOM4Hy0CbFi/fXXT1PbZVMbTp8+3VTru6Im5Mdy0kkn+eKrYkCJXUavt23bVpgc2lneeustYXeMHTdmzBg76PkvueQS72r+Ywne+N3rwoULfVHuZNSXmAzwY0pefH+M7P369RN+LL6EKhpQYmfo+C5dugiTQzuZSRmjsat3DiLiUUcdZRcVPsfsi7ACrhbDyOhWFp8XOd0XkQygy0Z0SXr1L4mAEjsJgvvHrvPbb7/dF83obTYOuERGnPBlTgZq1KghaDKSXu8PvTPyuhdw/nOJXZYowhEPrujTpEkT4QfnVFulg0psp/t5nbv6ajbXNmjQIJUzkfDbcSDbphItDxNAKyisHtph4w8jirA4Y8pxRZa/4YYb8KqzEFBiW2AMHTpULrzwwlQMcisqNpatU5FJD/YiyUvqr3r16im/7UELYoddNZ9JY/HH+LlmGrE5VMdVO3bs2FFWWmkliqmzEFBiLwdj1KhRctpppy0PiXCAzcCBA9O0G2RwRQd+AMS7Dos/Oy4Tsd0Re86cOcLJUr169RKIi1jEj4s2cXKUqZP71qxZ0wT1aiGgxE6CMWHCBM8OI+n1/rDPGDJkSOCqIhn++ecfLikXZLREIiuMXI1DbYjemg3AbCljKb1Zs2bStGlTk8W7MkllJ06DBg28NCayQRNG5PZu3bp5ZfQ/PwJK7CQeLVu29HaaMwKymsgqYSayJrOLOwl0J5PkwW244YZiy99M8mrVqiUnn3yyNGzY0FtKb9++vfBmIH9YR3tdDU3YOko1vxI72bPopdkRM378+DQddTI57c8ldiLhn0zaBVget8NBfghqxx999NEe6ZGnO3ToIN27dxf058j7I0eOlLFjxwobiadNm+ZZ/9ll1b8MgZgQe1ljK+t/VgEvv/xycQmW6X42sbOVqVu3bqoalrqx4+Bcv3HjxsmMGTMEOxCIm8qU9KBWvO2224SlfCz26tWr56nz0IAg3nDIznrrrSeJROYfVLKaKv2nxC5H99vEzma3YS/UIH4cfPDBwqSS7V+rr766d3d38phJK+Jl1v9yQkCJnRNM/kz25NGQ059jRWjLLbcUjgZmlGakXZGywucSO5PMvqKE+rIhoMTOhlBAur08nk0UoTi7Xxil8Qc5V4+txA5CKVycEjscXl5u27oum12HVyDLfwsWLPDl0AUXHxzlCiixywEbkz5TbNVVVzXecl/d3eb5qLPcjamsggWuV4ldDsCnTJmSKpWPEduVsXXymIK33B4ldkjoWE7HpsQUy8fo6hI7H3Wa9lXVqxI7ZM+7mwqyaUVyqZ4fi50vH3Xa9VVFvxI7ZK+jurOL5EOD4WpFylrOt++t/swIKLEzYxOYwpK2nZAPsUFHbBvR/PiV2CFwXLx4sWCZZxcJWHm0k3PyK7FzgilUJiV2CLjYloWpqF0kHwe0u6KIakVshMvnV2KHwI1DIN3snAHixoUN21oR28w1bD2afwUCSuwVWGT1MZJiUmpnzDexgzYG2/dTf24IKLFzwymV67DDDkv5sRPBSi8VUU6PLWNvsskm5axFi9kIKLFtNHLwc0SZyYY/H3YdtiiiI7ZBt2LXihG7YveOZWlGVHazNGrUKO2s7PI+kE3sTTfdtLzVaDkLASW2BUauXg6nad26tQRNJnOtw85nEzsfWha77qrqV2JHoOdtGds+PSoCTYttE5TYEeg6W4+96667RqBF8W+CEjsCfYgakWagYcHhV1cxBJTYFcMvL6WZkFIRH0/iWkhXqvdSYkegZ41u3D1TOwJNi20TlNgR6DqOZZg5c2bGI9Ui0MTYNUGJHZEuy4f5a0QeJRLNUGJHohu0EflGQImdb0S1vkggUIWIHQm8tREFQkCJXSCg9TaFRUCJXVi89W4FQkCJXSCg9TaFRUCJXVi89W4FQkCJXSCg9TZ5QCBEFUrsEGBp1vggoMSOT19pS0MgoMQOAZZmjQ8CSuz49JW2NAQCSuwQYGnW+CCgxI5mX2mrKoiAEruCAGrxaCKgxI5mv2irKoiAEruCAGrxaCJQrX79+mJcmzZt0lo5fPjwVLrJp9cVmCkWhccCTrpEhbu9e/dORVfr2bOnGDd48OBUgvHwhSyTrtcVWCkWxcMCThp+mqvL3eKLIqZlelUE8oiAEjuPYGpV0UFAiR2dvtCW5BEBJXYewdSqooOAEjs6faEtySMC1Xr16iXGNW3aNK3qunXrptJNPr2uwEyx6CWFxgBOukSFu/aHqarVq1dPjKtVq5abX2rWrJlKN/n0ugIzxaLwWMBJl6hwt3bt2qloFUVSUKinlBD4PwAAAP//Kb9/NAAAAAZJREFUAwDnfdVFWxptqQAAAABJRU5ErkJggg==",
    orn: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALYAAAC2CAYAAAB08HcEAAAQAElEQVR4AeydBZAcRRSG3x3ECgqCSyGHFFJYcA8XrCBI4YEEd9cET7gjQQp3dwnBLcEhBHcqQRI8aHArQoAY+82l92bn9lbn9kb+1Pa1THdPz//+7e1573Wnfqbv3/jx42eaWU7o1q2br4aSQqDzEYCTQZ5OmDAhZ2D1mQr6CIHEIVA/fPhwc2HkyJFtHnDGjBnZ666e4lbMhEXtsYCTQaLC3UmTJmWL6wcMGGAuDBo0KHvBJaZOnZq97uopbsVMWNQeCzjp+OnigQMH2ujRo13WtBTJQqFEkhAQsWMvTT1APgRE7HyoqCz2CIjYsRehHiAfAiJ2PlRUFnsEROzYi1APkA+B+ilTppgLY8eObVMnY+XJXnf1FLdiJixqjwWcDBJ13Lhx1r9//2xxfffu3c2Frl27Zi/4E+56Z8e6f6us0oyFn5suHeSuliIOGcWJQkDETpQ49TAOARHbIaE4UQiI2IkSpx7GISBiOyQU1wKBmt1DxK4Z1LpRLREQsWuJtu5VMwRE7JpBrRvVEgERu5Zo6141Q0DErhnUulEtERCxOwpt9dupCIjYnQq/bt5RCIjYHYWs+u1UBETsToVfN+8oBETsjkJW/XYqAiJ2p8Kvm3cUAmEQu6PGpn6FQMUIiNgVQ6eGUUZAxI6ydDS2ihEQsSuGTg2jjICIHWXpaGwVIyBiVwxdkhom71lE7OTJVE+UQUDEzoCgT/IQELGTJ1M9UQYBETsDgj7JQ0DETp5M9UQZBFJH7Mwz65MCBETsFAg5jY8oYqdR6il4ZhE7BUJO4yOK2GmUegqeWcROgZAT9oglPY6IXRJMqhQ3BETsuElM4y0JARG7JJhUKW4IiNhxk5jGWxICInZJMKlS3BAQsaMsMY2tYgRE7IqhU8MoIyBiR1k6GlvFCIjYFUOnhlFGQMSOsnQ0tooRELErhk4No4xAVIgdZYw0thgiIGLHUGgacnEEROziGKlGDBEQsWMoNA25OAIidnGMVCOGCIjYMRRaNIccrVGJ2NGSh0YTEgIidkhAqptoISBid5I83njjDbvzzjvt448/7qQRJPu2InYnyfeMM86wo446ytZbbz3be++97dNPP+2kkSTztiJ2J8l13XXXzd555MiRts4669j999+fLVOiOgRE7ArwC6PJnnvu2aabgw46yMaNG9emXAXlIyBil49ZTovPPvvMtt56a9tll11s6NCh9uijj9rkyZNz6uTLLLvssrbMMsu0ufTee++1KVNB+QiI2OVjltNi5syZ9vrrr9tzzz1nF198se2zzz62+OKL2znnnJNTL1+GesFyviTBMuXLR0DELh+znBbMvAcffHBOGZnzzz/fxo4dS7Ld8Ndff+VcO+SQQ2zeeefNKVOmMgRE7Mpwy2mFhqOhoSGnjMwcc8xB1G748ssvc66hJaHgv//+swkTJtiYMWPsgw8+oEihTARE7DIBy1e9R48edtVVV7W5lI/srtLff/9tP/30k8t68dVXX21bbrmlLbzwwrbBBhvYjjvuaBtvvLGtscYadvvtt3t19Kc0BIoQu7ROVMs8ffRKK62UhWKBBRaw2WefPZufNm2aff755/bMM8/YNddcY8cff3z2mktceeWV9tZbb7lsNp44caIdc8wx9sQTT2TLlCiMgIhdGJ+yrm6//fbZ+szG5513nh144IG2/vrr24ILLmhrrbWW7bbbbnbqqafaPffck61bamKuueYqtWrq64nYZVJg6tSp9s0339j7779vzz77rN166602bNgwj8CXX355Tm/nnnuuPfDAA/bRRx/llOfLrLbaarbtttva/vvvbyeddJLx8snMfscdd9hTTz1lqBVZnuRrq7K2CIjYbTEpWLLyyivbqquuar1797Zdd93VjjvuOLvooos8Age1HHQ055xzejN1v379PMJeccUV9sgjjxjlXCecfPLJNnr0aLvtttvsggsu8OodcMAB3uzet29fr/0888xDVYUSERCxSwTKVTv22GNzSOnKiZdffnmibHjppZfsq6++8mZcXgyZifv37++tx/1fgs033zzbJuzEiy++6BmQzj777LC7jnR/InaZ4jnssMO8l8CXX37ZbrjhBrvlllvs+eeft6+//tpeffVVb3Z1XaL5cGl/7Hd4WnTRRW311Vf3Xw4t3dzcbL0zvyy8dJ522mlGPrTOI95RfcTHF8nhoe1YccUVbaeddjJeGFmaOJ310ksvbe7fDz/84JJe/O+//9orr7xiQ4YM8fL8+fPPP+3nn38m2eGBL2CH3yQiNxCxQxaE3//jwQcf9F4CjzzySOvTp48tssgi3gsiKj93W5YkZ511lsuGGjc1NeX019jYmJNPckbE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"
  };
  TOUR_CELL_IMGS.tie = "data:image/png;base64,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";
  // '장단 쓰기'·'가사 쓰기' 단계의 예시 이미지 — 위와 같은 방법으로 뜬 캡처.
  // 재캡처: 선율 "황 | 태 | 중" + 장단 "덩 | 기덕 | 더러러러" + 가사 "달 | 아 | 라"를 넣고
  // 해당 칸을 클릭해 편집 하이라이트 rect(#ffe680)로 칸 좌표를 얻어 viewBox 크롭
  // (가사는 선율 정간 + 오른쪽 가사 줄까지 폭 16.3mm). 이하 데이터 URL은 16px/mm 렌더.
  // 정간 서식 '가로줄 모양' 예시 — 앱이 실제로 그린 악보의 캡처(정간 아래 가로줄에
  // 굵게/점선/이중선을 입힌 상태). 재캡처: cellStyles에 border를 넣은 상태로 렌더한 페이지
  // SVG를 경계선 중심으로 viewBox 크롭(칸폭+2.4mm x 칸높이 1.1배) → canvas PNG(16px/mm).
  const TOUR_BORDER_IMGS = {
    thick: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGkAAABeCAYAAAAg/TovAAAChUlEQVR4AeyTMY4qMRAFRxsQQMAFSLgN3IM7wm1IuAAJAcns9kgTWnZbpu3H1tfv3dGO2/2mSv0zZ/5dLpd5mqZ5t9tlTvLaQ8B4Glfjm+v7+TvI/8EJIGlwQRYPSUZh8ELS4IIsHpKMwuCFpMEFWTwkGYXBC0mDC7J4SDIKroo/jKR45u6JSHIji29AUjxz90QkuZHFNyApnrl7IpLcyOIbkBTP3D0RSW5k8Q1Iimfunigvyf3Fgg1IEpCGJCQJEBCIyCYhSYCAQEQ2CUkCBAQisklIEiAgELHxJgl8sWBEJAlIQxKSBAgIRGSTkCRAQCAim4QkAQICEdkkJAkQ6B2xYD6bVACp9xEk9TZQMB9JBZB6H0FSbwMF85FUAKn3kWJJ2+22d9avmu/hmZX0eDwWOO/3e7rdblQjBsbTwK587TlVWUn3+33pfT6f0/l8phoxMJ4GduVrz6nKSko18vc4AllJx+NxSbPf76fr9frtFfZ9xtPArnztOVVZSYfDYendbDbT6XSiGjEwngZ25WvPqcpKWhtfr9f6yO8GBDw8iyU1yMUVlQSQVAkusg1JkbQrZyGpElxkG5IiaVfOQlIluMg2JEXSrpw1tqTKj/q2NiQJGEUSkgQICERkk5AkQEAgIpuEJAECAhHZJCQJEBCI6Nkkgc/5zohIEvCKJCQJEBCIyCYhSYCAQEQ2CUkCBAQisklIEiDw0YhtLmeT2nD86C1I+ijeNpcXS5rnuc1EblkIeHgWS1pu5kcXAkjqgt03FEk+Xl1OI6kLdt9QJPl4dTmNpC7YfUP/lSQfmnFOI2kcF8kkSEqiGecFksZxkUyCpCSacV4gaRwXySRISqIZ58UvAAAA//+WZl7nAAAABklEQVQDAJwMqeyel2XlAAAAAElFTkSuQmCC",
    dashed: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGkAAABeCAYAAAAg/TovAAADSElEQVR4AeycXarqMBSFe86zgvjmNJyAOiUnII5MnYDT8E0EB+DJChRaSJvskuxmH9fFVNvsv34fgQsX7u8n8ud4PH6apvksFotIJLclBMATXME3lvfrAvmpnAAlVS4I41ESKFS+KKlyQRiPkkCh8kVJlQvCeMmS3F8TEc+ViYCEZ7KkTLOxzAQClCSGpp9ASfrMxR0pSYxMP4GS9JmLO1KSGJl+AiXpMxd3pCQxMv0EStJnLu5ISWJk+gmUpM9c3NG8JPEbG0ygJAPSKImSDBAwMCJPEiUZIGBgRJ4kSjJAwMCIPEmUZICAgREznyQDb2xwREoyII2SKMkAAQMj8iRRkgECBkbkSaIkAwQMjMiTREkGCMw9YkJ/nqQESHOHUNLcBhL6U1ICpLlDKGluAwn9KSkB0twhyZLW6/Xcs/6r/hKeUUmPx8PDeb/fzfV6DS4f4C7Xgf32uQvxn/Z+6NsHucvQfve5C/Of7rPQbx/kLqG97jMX4j/dZ0O/faC7DO23z12I/7T3+AZP/zDhkizp9Xo1h8MhuNAHjYf22+eIQez5fA7WaeOwj7jb7TYah3jEoS5+jy3EIPacuTdqjvXFXqg3eCL3fr/ja3RFJY1mc1OFQFTSdrv1g6xWq+ZyuQQXAvb7fXCvm4MYxJ5Op9HY3W6HsCYWh9oIRF38HluIQWykZiPtjZpjfbEX6g2eyN1sNvgaXVFJbfZyuWzQLLTamNBe91lqHHJSY3PHafUGT8yeVdLz+URNrkwEJDyTT1Km2VhmAgFKmgBNO4WStIlP6EdJE6Bpp1CSNvEJ/ShpAjTtFErSJj6hX92SJrzQf0yhpJmt/vz8RCegpCiisgEp/2EuJZV1kKU6JWXBWLYIJZXlm6U6JWXBWLYIJZXlm6U6JWXBWLYIJZXlm6W6RFKWhiwiJ0BJcmbqGZSkjlzekJLkzNQzKEkdubwhJcmZqWdQkjpyeUNKkjNTz6AkdeTyhpQkZybIyBNKSXk4Fq1CSUXx5imeLCnl3+LzjPQdVSQ8kyV9B7o635KS6vTSm4qSejjqvKGkOr30pqKkHo46byipTi+9qb5KUu/NDd1QkgFZlERJBggYGJEniZIMEDAwIk+SAUl/AAAA//9QB4cSAAAABklEQVQDACJgZUCa2BmJAAAAAElFTkSuQmCC",
    double: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGkAAABeCAYAAAAg/TovAAACp0lEQVR4AeyWUaryMBBGg2/iqxtwDbokwT25JXUNbsB3EcT+/wR8DM2UdJrPey53SrFJ5us5DHQ1jPwdj8chpTRsNpuRlTz2EDCextX4ju1b/V/If+cEkNS5IIuHJKPQeSGpc0EWD0lGofNCUueCLB6SjELnhaTOBVk8JBkFV8UvRlI8c3dHJLmRxW9AUjxzd0ckuZHFb0BSPHN3RyS5kcVvQFI8c3dHJLmRxW9AUjxzd0d5Se43FtyAJAFpSEKSAAGBiEwSkgQICERkkpAkQEAgIpOEJAECAhEbT5LAGwtGRJKANCQhSYCAQEQmCUkCBAQiMklIEiAgEJFJQpIAgaUjVvSvnqTX65VOpxPViIHxrPCTl1RLer/f6Xw+U40YGM9soOJSLWm1WqXD4UA1YmA8K/zkJdWS1ut1ulwuVCMGxjMbqLhUS6o4iyUzEUDSTGBbHjsq6fF45H6fzyfdbjeqEQPjaWC/fO2+VKOS7vd73vt8PvloaPTRYB9gxtPAfvnafalGJZU28nscgVFJu90up7Gvkev1mn68wt7PeBrYL1+7L9WopO12m/fad/1+v09UGwbG08B++dp9qUYllTbyexwBJMWxntwJSZPRxW1EUhzryZ2QNBld3EYkxbGe3AlJk9HFbURSHOvJnfqWNPm1fmsjkgR8IglJAgQEIjJJSBIgIBCRSUKSAAGBiEwSkgQICET0TJLA6/xmRCQJeEUSkgQICERkkpAkQEAgIpOEJAECAhGZJCQJEJg1YpvDmaQ2HGc9BUmz4m1zeLWkYRjadOSUTMDDs1pSPpnLIgSQtAh2X1Mk+XgtshpJi2D3NUWSj9ciq5G0CHZf0z8lyYemn9VI6sdFMQmSimj6eYCkflwUkyCpiKafB0jqx0UxCZKKaPp58A8AAP//MY5iIwAAAAZJREFUAwChpKIK4SDXxwAAAABJRU5ErkJggg=="
  };
  const TOUR_JD_IMGS = {
    deong: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAOT0lEQVR4AexdV4gVSRS9464b2WVhd9kEuyzsLut+OJjBjIoOZhRzmg8jmEDM6IeYAxg+dAyYxfBhzjmLCUXMiuFDRQXBrBh2Tj91fO9V9fSbl7qqjlj9um/drr733OO1urq6utRb/iECFiFQSgr/7NmzR2bMmKEtBQUFsm/fPhZikDUOgIN+HN29e3chk0U8Qp85c0b69u2rLT179pRatWqxEIOscQAc9OMoOAxGl8rJyfGIjAMWImA6Al6GNt0J2k8E3iNAQr9HwvpfNxwkod2IszNektDOhNoNR0tt3rxZevXq5Ya39NJ6BErl5eVJbm6ur6MtWrSQqVOnshCDrHGgZcuWvhwtXbq0V+91OcqUKeMd6DY1a9aUfv36sRCDrHEAz0F0/IT8v//+w0/kwYq35/CGrtuDgJeh7XGHnriOAAntOgMs85+EtiygrrtDQrvOAMv8J6EtC6jr7hRDaNfhof+mIUBCmxYx2uuLAAntCw8rTUOAhDYtYrTXFwES2hceVpqGAAltWsTSZa8l7ZLQlgSSbkQQIKEjOHBrCQIktCWBpBsRBEjoCA7cWoIACW1JIOlGBAESOoKD35Z1BiFAQhsULJpaPAIkdPEYUcMgBEhog4JFU4tHgIQuHiNqGIQACW1QsGhq8QgkR+ji26cGEcgoAiR0RuHmxdKNAAmdboTZfkYRIKEzCjcvlm4ESOh0I8z2M4oACZ1RuM29mCmWk9CmRIp2BkKAhA4EE5VMQYCENiVStDMQAiR0IJioZAoCJLQpkaKdgRAgoQPB5KfEujAhQEKHKRq0JWkESOikIWQDYUKAhA5TNGhL0giQ0ElDyAbChAAJHaZo0JakEUgroZO2jg0QgQQRIKETBIzq4UaAhA53fGhdggiQ0AkCRvVwI0BChzs+tC5BBEjoBAGjuhKB0AhJ6NCEgoakAgESOhUoso3QIEBCpzgUr169kjNnzsjKlSuladOmUr9+falTp45XsA/ZihUrPB3opvjyzjdHQidJAZBy/fr10r9/f6lUqZKULl1aypYtK23atBHIt2/fLrt37/YK9iFr27atpwPdihUreueuW7dO0FaS5jh/OgldQgqAnF26dJFvv/3Wy8TTpk2T48ePJ9zaiRMnBOc2a9ZMvvnmG0Gb27ZtS7gdnhBBgISO4BB4u2jRIi8To/uA/WfPnvmfm0Dt8+fPBW02aNBAkLkXLlyYwNlUBQIkNFAIUNBVQJcCGbQkmTjAJaJUkLnz8/M9YqM7ElXJAy0CJLQWmkjF/fv3vW4AbuYyQeTIVYu2IDa6I507d5Z79+4VVXBPiQAJrYQlIkRWzs3N9boBEUnw7T///KNV9qvTnbR48WKBLczWOoQichI6gkPcdsKECd7N3q1bt+LqVILq1avL6NGj5cCBA/Ly5UtBZlXpQXbs2DFPB7pjxoyRGjVqQFxsuX37tiBbjx8/vlhdVxVIaEXkMQQ3ZMgQRU206Pvvv5dhw4bJxYsXZf/+/TJ8+HCpVq2aN3QXrRl/hCE76OL8ffv2yaVLl7zzf/jhh3jlGMnQoUOlX79+MVIeAoFsEhrXD13p2bOnN4zmZ9iXX37pZWNkTGTYknQhYtv/+++/o9r86quvYlWijqdPny7du3ePkvFAhIT+iAXIzAUFBR9J4nc7dOggly9f9rIpsmy8RnKSTz/91Mv6uEbHjh19G5szZw4zdQxCJPQ7QNBnxgOOd4fKH5B9yZIl8ttvvynrUyn89ddfBTeCs2fP9m0WmZp96iKISOhCLDCa4ddn/v33372bvWz8F9+tWzc5ePCg/PHHH4WWqv+iT7127Vp1pWNS5wmNcWb0m3Vx//fffwWPuXEDp9NJt7xq1aqyY8cOKVOmjPZSvXr14jh1ITrOE3rAgAGiG5pDZkbmS8VNnyT556+//hKMQesyNW5Q4UuSl0nT6Zlr1mlCo6uBuRM6uJctWyZhIPN7+0Bq2JSTk/NeFPWLPjf+AUYJHTtwmtCjRo3Shhs3Y9nsZugMQ/cDtunq/XzSnWOT3FlCIzPr5mZgaA43Y2ENdNeuXUU3pHfy5ElZsGBBWE1Pu13OEnrGjBlKcPFAA0N4ysoQCSdOnChff/210iKdb0ply4ROEhqjFrrsjMfXmRhnTpZHv/zyi/dwR9UOsvTWrVtVVdbLnCQ0Ho6oIot5FAMHDlRVpU2WTMOw9ccff1Q2ofNRqWyR0DlC4729VatWKUOIByfpeJytvFgKhHhM3qNHD2VL8BGz/pSVFgudI/SmTZtE99pUfn6+caHGGzQqo1+8eCGbN29WVVktc47Qu3btUgYUc5Ix401ZGWIhxqZr1qyptHDnzp1Kuc1C5wiNeRGqgObl5anERsh0tut8NcKpEhrpFKHRf9aNbtSuXbuEEGb/NJ3tGO1wrR8dYkKnnijnz5/XNlq5cmVtXdgrYHtOjvpxuJ/PYferJPY5Rehr164pMcKMOowYKCsNEH7yySfamXjXr183wIPUmegUoe/cuaNETjeDTakcUiFmBqpMwyw8ldxWmVOEfvDggTKOuocTSuWQCnU+6HwOqRtJm+UUobHUlgoxzN9QyU2S6XzQ+WySb4nY6hShEwGGuhlEIIWXcorQX3zxhRK6p0+fKuUmCXU+6Hw2ybdEbHWK0N99950SGxvWjMO7kSrndD6rdG2QOUVoTLlUBe3mzZsqsVGyGzduKO3V+axUtkDoFKH//PNPZcjw8AFPEZWVBghfv34tFy5cUFqq81mpbIHQKUL7LQNw9OhRY8MJ29+8eaO0389n5QmGC50iNJ4GVqhQQRmyPXv2KOVZFga6/N69e5V65cqVk88++0xZZ6vQKUIjiLo3ubds2YJqI4tu3jOW+DXSoSSMdo7QdevWVcKF5XCxQKKyMsTCq1evCpbjVZmIz8mp5DbLnCN0w4YNRTc2a+JHenRLFqCrAV9tJq/Kt0CEzslRT01UNRh2GfrRrVq1UpqJ1UVNGu3A6IZu0ZnWrVs7139GUAMRGoo2Fd0iLXg4gfUuTPF10qRJcvfuXaW5WCxHWWG50FxCJxGY+vXri260Ayvy6xZvTOKSKT8VU2Fhq6phjG7kGfxKmcqnoDInCQ1w+vTpg5+4gjkRgwcPjpOHTTBo0CB5/Pix0qy+ffsq5S4InSU0Xv/XZWks0jJ37tzQxn/evHne6v4qA5GdTVyOQeVLSWTOEhpgjRw5Ej/KgsUaDx06pKzLpvDIkSO+Hwvy8ymbdmfq2k4TGl+H7dSpkxbr9u3by5UrV7T1ma7AmHO7du1E95gbN7vNmzfPtFmhup7ThEYkpkyZIroZaZjBBtKHgdQgM2zRvfT6888/y+TJk+GSdSURh5wnNN7FmzVrlhYzzMSrV6+eZLP7gW4GbDh37pzWzpkzZ8pPP/2krXelwnlCI9DIfOPGjcOusiBTY15ENm4UcQOI+Se6zAyDx44dK653NYADCgkNFAoLPuvmN9z19u1bwY0i+tyZWBoA48ydO3cWrNav6zMXmi29e/cWfNYN+yzCL8l+TAJ8eBOk/VgWu48hPSzqiIyejsfkeJyND2niGvgIUOz1Pz4G2V1erf9jLN7vM0O/R+LdL+ZG+GVqqD158sT7fDG+9jpixIiUjITgpg9toU1kXN1DE1wfBZkZn0bGPksRAiR0ERYf9pCpkYE/CDQ7eLl29OjRgmxaq1YtwTmHDx8WZFnNKR/E0IEusjHOxbK4aEs3N+PDiYU76DNHMnPhAf9GIUBCR8FRdIA+9Zo1a7RDekWakT3MSR42bJjgs2v4CkClSpUiFYptlSpVvJlw0EU2xrkKtTgRhuZWr17NPnMcMkUCEroIi7i9Zs2ayenTpwU3gnGVPgLcQOpeWsVpqPO70YNObMFDk1OnTnE0IxaYmGMSOgaQ2EOMU+ObhsjW5cuXj61O+zHmZiAr4waR48zFw01CF4+Rp4FsfeLECZk/f75kgtggMq6FRcs5xuyFINCGhA4EU5FSfn6+gNh4qRbdgM8//7yoMsk9vDaFNvHSK4iMayXZpHOnW0vodEeyQYMG3hTOhw8fCrojmF9dksyNTIxz0a149OiR16ark/NTETMSOkkUkVXRHZk+fbqXufE5Ndy8LV++XBo1aiR48xrDcijYx4urS5cuFehAF5kY56JbgbaSNMf500noFFMApMzNzZU2bdrIhg0bBJ9WwyI2KNjfuHGjYFoqdKCb4ss73xwJ7TwF7AKAhLYrns57Q0I7TwHjAYhygISOgoMHpiNAQpseQdofhQAJHQUHD0xHgIQ2PYK0PwoBEjoKDh6YjgAJbXoE/ex3sI6EdjDoNrtMQtscXQd9I6EdDLrNLpPQNkfXQd9IaAeDbrPLrhLa5pg67RsJ7XT47XOehLYvpk57REI7HX77nCeh7Yup0x6R0E6H3z7n4wltn4/0yCEESGiHgu2CqyS0C1F2yEcS2qFgu+AqCe1ClB3ykYR2KNixrtp4TELbGFWHfSKhHQ6+ja6T0DZG1WGfSGiHg2+j6yS0jVF12CcSWhl8Ck1FgIQ2NXK0W4kACa2EhUJTESChTY0c7VYiQEIrYaHQVARIaFMjR7uVCCRMaGUrFBKBkCBAQockEDQjNQiQ0KnBka2EBAESOiSBoBmpQYCETg2ObCUkCJDQIQlECM0w0iQS2siw0WgdAiS0DhnKjUSAhDYybDRahwAJrUOGciMRIKGNDBuN1iFAQuuQ8ZOzLrQIkNChDQ0NKwkCJHRJUOM5oUUgEKELCgqkcePGLMQgaxwAB4P8KwpE6HPnzsnGjRtZiEHWOHD27NkgfJZAhK5Xr54MGTKEhRhkjQPgYBBGByJ0kyZNZNy4cUEKdYhTWjjQtGnTIHwOlqEDtUQlIhACBAJl6BDYSROIQCAESOhAMFHJFAT+BwAA///ezAiHAAAABklEQVQDANG84X4UFixwAAAAAElFTkSuQmCC",
    gideok: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAHgUlEQVR4Aeyav0odQRSHx0AeIi8QTJEXCCFFEkgVE21V0FLBP9hooY1aaGGhoKCVNhYiqKCggqi92olv4Dtokzje6rp3787eO3vnnJkvZOXu7NkzZ77fZ0DJu38vf66vr/8ZY3Kv1dXVlyr+QiAcgbW1tVw/rbtXV1evw717ueEvBKIhgNDRRMlBLAGEthS4oiHgJPTJyYmZm5vjgkEwB6yDLt91TkKfn5+bxcVFLtUMdOd3dnbm4rNxErq7u9v8+vWLCwbBHPj06ZM/oUdGRszp6SkXDII5YB10MdrpX2iXRtRAQAIBhJaQAjN4I4DQ3lDSSAIBhDbGSAiCGfwQQGg/HOkihABCCwmCMfwQQGg/HOkihABCCwmCMfwQQGg/HOkihECB0EKmZAwIOBJAaEdQlOkggNA6cmJKRwII7QiKMh0EEFpHTkzpSAChHUFFXxbJARE6kiA5Ro0AQtc48DUSAggdSZAco0YAoWsc+BoJAYSOJEiOUSOA0DUOzb7yTBEBhFYUFqMWE0DoYkZUKCKA0IrCYtRiAghdzIgKRQQQWlFYjFpMoD2hi/tTAYGOEkDojuJms6oJIHTVhOnfUQII3VHcbFY1AYSumjD9O0oAoTuKW+9mWiZHaC1JMacTAYR2wkSRFgIIrSUp5nQigNBOmCjSQgChtSTFnE4EENoJU7MinkkigNCS0mCWtgkgdNsIaSCJAEJLSoNZ2iaA0G0jpIEkAggtKQ1maZtApUK3PR0NIFCSAEKXBEa5bAIILTsfpitJAKFLAqNcNgGElp0P05UkgNAlgVHekICYRYQWEwWD+CCA0D4o0kMMAYSuOIrLy0uzvLz8etnPFW+XfHuErkiB5+dn09fXZ75//25mZmZeL/u5t7fXPD09VbQrbRG6IgcGBwfNwcFBpvvh4aEZGBjIrLPghwBC++FY1+Xu7s7s7e3V1hp83d/fNzc3Nw2esNQuAYRul2CD929vbxus1i+51NS/wZ0LAYR2oVSy5v3794VvuNQUNqEgQwChM0jaX/jy5UthE5eawiYUZAggdAZJ+wsfP3404+PjuY3GxsZMd3d37nMetE4AoVtn1/TN1dVVMzU1lamxa2tra5l1FvwQCCm0nxMI7rKysmIeHx+N/VWd/RWe/WzXBI+sfjSErjjCDx8+mD9//pi/f/8a+7ni7ZJvj9DJKxAXAISuMM/d3V0zOTlpJiYmXi/72a5VuGXyrRG6IgWGh4dNf3+/sT8c2h8C7WU/27WhoaGKdqUtQlfggP1fddvb27mdd3Z2zMXFRe7z+B507kQIXQHrh4eHwq4uNYVNKMgQQOgMEhY0E0Bozekxe4YAQmeQsKCZAEJrTo/ZMwQQOoOkswvs5pcAQvvlSbfABBA6cABs75cAQvvlSbfABBA6cABs75cAQvvlSbfABAQLHZgM26skgNAqY2PoPAIInUeGdZUEEFplbAydRwCh88iwrpIAQquMLbKhPR4HoT3CpFV4AggdPgMm8EgAoT3CpFV4AggdPgMm8EgAoT3CpFV4AggdPoNmE/CsJAGELgmMctkEEFp2PkxXkgBClwRGuWwCCC07H6YrSQChSwKjXDYBvULL5sp0gQggdCDwbFsNAYSuhitdAxFA6EDg2bYaAghdDVe6BiKA0IHAs607gTKVCF2GFrXiCSC0+IgYsAwBhC5Di1rxBBBafEQMWIYAQpehRa14AggtPqJmA/LsLQGEfkuEe9UEEFp1fAz/lgBCvyXCvWoCCF1BfF1dXYVdu7qKawqbUJAhgNAZJO0vfP78ubCJS01hEwoyBKIVOnPSDi58/frVjI6O5u44MjJivn37lvucB60TQOjW2TV9c3193RwdHZm5uTkzOzv7etnPdm1jY6PpuzxsnQBCt86u8M2enh4zPz9vFhYWXi/72a4VvkhBywQQumV0vCiRAEJLTIWZWiaA0C2j40UhBOrGQOg6HNxoJ4DQ2hNk/joCCF2HgxvtBBBae4LMX0cAoetwcKOdAEJrT7DZ/Ak+Q+gEQ4/5yAgdc7oJng2hEww95iMjdMzpJng2hE4w9JiPnKrQMWea9NkQOun44zs8QseXadInQuik44/v8AgdX6ZJnwihk44/vsNnhY7vjJwoIQIInVDYKRwVoVNIOaEzInRCYadwVIROIeWEzojQCYX99qgx3iN0jKkmfCaETjj8GI+O0DGmmvCZEDrh8GM8OkLHmGrCZ0LohuGzqJUAQmtNjrkbEkDohlhY1EoAobUmx9wNCSB0QywsaiWA0FqTY+6GBEoL3bALixAQQgChhQTBGH4IILQfjnQRQgChhQTBGH4IILQfjnQRQgChhQQhcAyVIyG0ytgYOo8AQueRYV0lAYRWGRtD5xFA6DwyrKskgNAqY2PoPAIInUem2TrPxBJAaLHRMFgrBBC6FWq8I5aAk9BbW1vm9+/fXDAI5sDm5qbTN5GT0Pf39+b4+JgLBsEcsA66GO0k9I8fP8z09DQXDII58PPnTxefjZPQPT09ZmlpyeWiBk6VOGAddDHaSWiXRtRAQAIBhJaQAjN4I4DQ3lDSSAKB/wAAAP//hqh4zAAAAAZJREFUAwCx7bdRBX5YfwAAAABJRU5ErkJggg==",
    deureo: "data:image/png;base64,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"
  };
  const TOUR_LY_IMGS = {
    dal: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARAAAAC0CAYAAABc8HNZAAAQAElEQVR4AeydBbwVRRTGz30K2B3YLRb6s+MHCqiIigomNqgotiIqNoiKLQYGoGJiCyiCYvDs7sQCu8XArvdf3MfefXvz3bt1P37s293ZmdmZ7+z99sw5Z2br/tU/ISAEhECZCNSZ/gkBISAEykRABFImcComBISAWV0mk7FMRlsmIwwyGWGQyRSPQSajvNJA9BoRAkKgbAREIGVDp4JCQAiIQPQMCAEhUDYCIpCyoavtguq9EACBuvHjx5u7tWrVirSsbdiwYY3X3Xzaz8RMWISHxZgxY7KeTfdk1KhRekY9v+Mwn8m6Ll26mLvV1TVVSNq3b9943c2n/UzMhEV4WHTu3NnljKx9p06d9Ix6fsdhPpNNGSNLNDoRAkJACORGQASSG5ucV3RBCAiBGQiIQGbgoL9CQAiUgYAIpAzQVEQICIEZCIhAZuCgv0JACJSBQMkEUsY9VEQICIGUIiACSalg1S0hEAYCIpAwUNY9hEBKERCBpFSw6lYMEUhhk0QgKRSquiQEwkJABBIW0rqPEEghAiKQFApVXRICYSEgAgkL6Vq/j/qfSgREIKkUqzolBMJBQAQSDs66ixBIJQIikFSKVZ0SAuEgIAIJA2fdQwikFAERSEoFq24JgTAQEIGEgbLuIQRSioAIJKWCVbeEQBgIVJ9AwuiF7iEEhEAkCIhAIoFdNxUC6UBABJIOOaoXQiASBEQgkcCumwqBYhCIfx4RSPxlpBYKgdgiIAKJrWjUMCEQfwREIPGXkVooBGKLgAgktqKp9Yap/0lAQASSBCmpjUIgpgiIQGIqGDVLCCQBARFIEqSkNgqBmCIgAomlYNQoIZAMBEQgyZCTWikEYomACCSWYlGjhEAyEBCBJENOaqUQiCUCMSSQWOKkRgkBIRCAgAgkABQlCQEhUBwCIpDicFIuISAEAhAQgQSAoiQhkFAEQm+2CCR0yHVDIZAeBEQg6ZGleiIEQkdABBI65LqhEEgPAiKQ9Miy1nui/keAgAgkAtB1SyGQFgREIGmRpPohBCJAQAQSAei6pRBICwIikHRIUr0QApEgIAKJBHbdVAikAwERSDrkqF4IgUgQEIFEArtuKgTSgUAaCCQdklAvhEACERCBJFBoarIQiAsCIpC4SELtEAIJREAEEoHQvvjiC5s8ebJNnTo1grvrlkJgJgLNPRKBNBfBMspfeumlttFGG9naa69te+yxh7399ttl1KIiQiB6BEQgEcigbdu2jXedMGGCbbLJJnbttdc2pulACCQFARFIBJLq2rWrzTXXXFl3PuaYY2zs2LFZaToRAnFHQATSDAn99ddfdvjhh9t+++1nF154oT344IP266+/FqwR8thmm22a5Kuvr2+SpoTqIaCam4+ACKQZGP7zzz82ZswYGz16tJ1xxhm266672hJLLGEnnXSS/fbbb3lrJp8/w/bbb+9P0nmCEJg+fboNGjTIeamcffbZdvvtt9tnn32WoB6U3lQRSOmYNZZo2bKlDRgwoPHcPbjiiivszjvvdE8D97///ntW+uqrr26bbrppVppOkoXAo48+aqeeeqpddtlldsIJJzS+UDp37mw33nij+WWerN4Ft1YEEoxL0am9evWyTp06Nck/yyyzNEnzJnz66afeUzvuuOMsk8k4aT/88IO98cYb9v777zvn+pMMBDbeeGNbcsklmzR24sSJtvfee9uKK67oaKxNMiQ4QQTSTOFlMhkbMmRIk1pWXnnlJmnehPfee897alOmTLEDDzzQ1lhjDVtuueWsffv2tv766zvb8OHDjeFSVoFmnqh45RGYb7757JFHHrG55547sPJPPvnEunXr5tjLAjMkMFEEUgGh8dbZa6+9smpafPHFs84xrqJV4Gm54IILHA3Dm+G0006zO+64o8mYGS3k+OOPtyuvvNKbXccxRQAt45lnnrFFFlkkZwvxuE2bNi3n9SRdEIFUSFrbbrttVk3XX3+9DRw40Hr06OFoFRhN0Sp69uxpZ555ZlbeYk6kgRSDUjzyrLrqqoY9JB+JfPnll/FobDNbIQIpEUAMYYSiv/7660YQ2IgRIwztAcOptyqs8BdffLE98MADTbQKbz6OF154YScqlfgQbCpoHJAM5SGiJ554wg455BCyaksIAm3atDHklms4k49cEtJFp5k1SSBOz8v4g+q52GKL2WqrreZ4TAhDx/hJaDpvnKAqIYd27doZQ5xTTjnFIBxC2N28HTp0sHfeecceeughgywY3kAgBx98sGN4g1R4o9XVSVQuZlHsGX5effXVNnToUHv88cft33//LdgMhjOXX355YL75558/MD1piXoqS5AYblaCwIKK+NPPPfdc+/zzzx1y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",
    a: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARAAAAC0CAYAAABc8HNZAAAQAElEQVR4AeydZ5AU1RqGv+WaEHMuc8asZVkiQVlMYEABc14QFcyKwioG0FXXXBhRCrXMEYFCwVSu6Yc5YWEWc85hzVze3pq1u6d7wu5Mp3koeqdP6BOer+ed0yd1l3muf127dp1nZp5jzpw5rhicQiA+Aq2trZ57M3evfvnll/EVqsZz7jLfCPyHAAQg0CECCEiHsHERBCAgAgiIKHBAoAMEuMSsqIBMmDDBzjzzTA4YxH4PjB8/nu9swggUFZCJEydaU1MTBwxivweam5sT9vWhOEUFpE+fPta/f38OGMR+D+y00058YxNGoKiATJo0yWbNmsUBA889EMc9MX369IR9fShOUQEBEQQgAIEwAghIGBn8IQCBogQQkKKIiAABCIQRQEDCyBTwJwgCEGgjgIC0ceAvBCDQAQIISAegcQkEINBGAAFp48BfCECgAwTKFpAO5MElEIBARgkgIBk1LNWCQBQEEJAoKJMHBDJKAAHJqGGpVgIJZLBICEgGjUqVIBAVAQQkKtLkA4EMEkBAMmhUqgSBqAggIFGRrvV8qH8mCSAgmTQrlYJANAQQkGg4kwsEMkkAAcmkWakUBKIhgIBEwZk8IJBRAghIRg1LtSAQBQEEJArK5AGBjBJAQDJqWKoFgSgIVF9AoqgFeUAAArEQQEBiwU6mEMgGAQQkG3akFhCIhQACEgt2MoVAKQSSHwcBSb6NKCEEEksAAUmsaSgYBJJPAAFJvo0oIQQSSwABSaxpar1g1D8NBBCQNFiJMkIgoQQQkIQahmJBIA0EEJA0WIkyQiChBBCQRBqGQkEgHQQQkHTYiVJCIJEEEJBEmoVCQSAdBBCQdNiJUkIgkQQSKCCJ5EShIACBAAIISAAUvCAAgdIIICClcSIWBCAQQAABCYCCFwRSSiDyYiMgkSMnQwhkhwACkh1bUhMIRE4AAYkcORlCIDsEEJDs2LLWa0L9YyCAgMQAnSwhkBUCCEhWLEk9IBADAQQkBuhkCYGsEEBAsmFJagGBWAggILFgJ1MIZIMAApINO1ILCMRCAAGJBTuZQiAbBLIgINmwBLWAQAoJICApNBpFhkBSCCAgSbEE5YBACgkgIFUy2jvvvGNDhw61YcOG2VVXXWUfffRRlXIiWQh0nEBnr0RAOksw5PrXX3/dpk2bZlOnTrWzzjrLtthiCzvwwANtzpw5IVfgDYH0EUBAqmSznXfe2ZZffnlP6rNmzbLevXvbFVdc4fHHAYG0EkBAqmS5xRZbzK6//vrA1MeNG2dvv/12YBieEEgTAQSkitbq27evrbPOOoE5fP7554H+eEZHgJw6TwAB6TzDgin07NkzL1ytk2222SbPH490E3jiiSfslFNOsVGjRtl1111njz/+uP3xxx/prlSR0iMgRQB1Nnj11VfPS2K33XazhRdeOM8fj3QTOPnkk+3SSy+1yy67zEaMGGHbb7+90w92+umn27vvvpvuyoWUHgEJAVMp7xVXXDEvqc033zzPD4/0E9h7773zKvHzzz/bBRdcYOutt56NHTvWWltbLUv/EJAqW7Nbt255OXTv3j3PL2oP8qs8gVNPPdUaGhpCEz7//PNNw/mfffZZaJy0BSAgVbbYggsumJfDGmuskeeHR/oJLLDAAjZ58mQ78cQTQyuj0bf9998/NDxtAQhIlS3277//5uWwyiqr5PnhkQ0CXbp0scsvv9zGjx8fWqGnnnrKsjIKh4CEmrkyAT/99JMnIU0uowPVgySTDs0+1mhMWOV++eWXsKBU+dekgERpoe+//96THf0fHhyZdlx00UW2yy67BNZxmWWWCfRPmycCUmWL/fDDD54c6P/w4Mi0Q48zWkgZVMkll1wyyDt1fghIlU3mb4EEzQupchFIPkYCa665ZmDudXV1gf5p80RAqmyxclogb775prN+ZsyYMbbvvvvaoEGDnAlJTU1N9txzz1lQh2yVi0/yEPAS8LkQEB+QSju//fZbT5Jrr712u1uTjDT9+YwzzrBNNtnEevXqZY2NjTZp0iR79NFH7cknn7S7777bmdk4YMAAZyXva6+91n49J5UngEiXxxQBKY9X2bG//vprzzUvvfSSMyOxX79+pv6QwYMH2zXXXGOlTC566623nD1F/v77b0+aODpOQBs/XXzxxXbQQQeZOrj/97//WV1dnbMIUqKtPowPPvig4xlk/EoEpMIG/ueff+yTTz4xjfXffPPN9umnn3pyUAvj2muvtVdffdXjX6pDw8J//fVXqdGJF0Lgt99+c+ZqrL/++jZ69Gi7/fbbPVssvP/++/bQQw/ZcccdZ2o1ap2L/3E0JOma8kZASjS3xu3nzp1rs2fPtmeffdYee+wxmzJlil155ZXOY8fBBx9s2267rbN4arPNNrM999zTmZGo60rMwhNN80W0ZkYbE2kns6OOOsqam5tt5syZ1rVrV09cHOURePHFF23TTTc17ctS6pWaHNajR4/MTAArtd7F4iEgxQjND9ejg0ZPttxyS9tuu+2csf199tnHhg8fbmeffbbT8fnggw/aG2+8MT92af+1T4iayEceeaSde+65duONN9rDDz/stEw0S1F5ajn4nXfe6eypqgVZirvxxhuXlgGxAglob9pdd93V1MIIjFDAU9PQ6+vr7ddffy0Qq7aCEJAS7K0m7O67715CzP+iaM+P/1xtZxpd0UiLOlaff/55p9msVsUxxxzjtFi22morW2211Vjq34ar4n/VGhw4cKB99dVXgWlr+b1+GBoaGpwO66BIEhH1WQWF1aIfAlKC1bUgTv0Zt9xyi+mxwn+JHjc07Hreeec5Gymr9aBfOr/oqPWwwgorOJ10/jRwV5+A+jmCRrHUz/HFF184j6Ua9VJr8Omnn3b6smRXf8nUYqQ/pI0KAtLGoaS/2ghIjxVqPehGmzFjhmn3dQnGxIkTbeTIke39IH/++acp3J2wNptJbQeouyIpPb/33nvzSn7//fc7m1wH7duiRY933XWXnXPOOZ7rNPzOxthtSBCQNg5l/VX/xY477ujM29BNFnTxyy+/nOetkRcNC+YF4FF1ApoR/Mgjj3jyufDCC53Jeh7PAMdpp51m/i0o77vvvoCYteeFgFTJ5pogFpS0mr+8GyaITHX9Pv7447wMNHKW5xngoX0+jj32WE+IHoXmzZvn8atFBwJSJatrDoE7aQ3H5txHH320MRksRyOaz6Ave9BjS1hpNtpoo7wg9ZvkedaYBwJSisHLjKPmsv8RRrt05zpg9Sij+SNlJkv0ThBYaaWV8q5WKyLPM8RDE/j8QcxQNUNA/HdFBdyahepOpr6+3rR8W3M5cv48yuRIRPOpkbLFF1/ck5kmh5W69mX69Omea+X48ccf9VHTBwJSYfPrhtSN6U52jz32cJzqiNMKW8cx/8+wYcOYlDSfQxT/tTfH4Ycf7slKw/KNjY0evyCHVkLrVQ3+sFyL0u9fS24EpMLWnjp1qjOb1J3soEGD2p2auZpzaPhXnXNBz+e5OHxWjoBm8vpT00K6IUOGmCb4+cPkfuaZZ0yTz3TuPjS5cOWVV3Z7lX2uiW2afaxRngEDBlifPn2cF1NpaNm/CLPsxCO6oLiARFSQLGSjt5BpL0x3XbSOZamllmr30gpcvb0s5zFt2jRnHkLOzWf1CGy44YYWtP5FX1iFHXrooc7KaH2p77nnHjv++OOdL3XQzNX99tuvUwXVIj49UvXv3980G1md7hIrzRWSoGmqQEtLS6fyiOJiBKSClDVb1b8sv6GhIS8HzXzUM3kuQDt4a4Jazs1n9QjoLXFBLQrlqEcaLSvQl1ozUMM6uvUo6m5J6tpyj2JrcTRZTfvElJtu1PERkAoRV4eaOkbdyalZqvUtbj+d65fHf3MedthhRq++6FT30LIELVAM2+y4WO5aiqBJZFHsrK+9SoqVJ+5wBKRCFrj66qtNz7Tu5Ar9gmheiB5vcvF1rX71tBI358dndQgsuuii9sADDzgvgZKYl5qLWh56rCi97yM8Zd0b+tEIml+Su0qbHOXOk/qJgFTAMq+88opdcsklnpSGDh1qhW4ORdZep+5Hmffee8+03kYbEimco3oE6urqTKNgmhWsvVuK5aQWoxbYqa+kWNxSwtVavemmm5wtIH7//Xen412PULonTjrpJGcrS/ewfylpxhEHAekkdc1G9HeoqQPMvwArKBt1rk6YMMETNHfuXNOjz4cffujxx1EdAlrLpJEzjXporYze5aJXT6p1qB8F7U373XffmUbLtN1hNUqhxyFtQqWp9WPHjnX2wNW2AvKvRn6VTBMB6QTN1tZWO+CAA0w3nzuZpZde2vRropaJtjh0h/nPJRZ+AVJHrB5xinW0+dPC3XECyy23nGmBpF6Qfccdd9htt91merPcDjvsYLJnx1POv7Kcx6b8q5Plg4B00B6a2qwvvqalu5Po2bOnvfDCC6befm1Qo8lGamVoD053PPe59hFxP8ooTKJUX1/v7Mspd/oOShxGIEtbUiIgYVYu4K8vt56b9UzsjqbeeT3Xuv3UmtAwbd++fZ0NatxhuXO95lAik3PnPtWxqhaOdjLTc3LOn890E9Cja7pr8F/pEZD/WJR0pqE1zRPwtzw0Iaxfv37OpspBW96pg9Q9gcyfmR5ljjjiCL+349Z7YpS2OvwcD/6kmoC/tZnmyiAgZVhPz8U9evQwdXS6L9NO6dqRPeenTjj39PWcv2Y4arZqzu3/HDdunPNuEr+/3Jr23rt3b+edMuq4lR9HOgmoxZnOkueXGgHJZ5Lno/0vNeSnGaTuQLUa1FEqUXH7m5nTkx40X6DQPiB6NtZ+nP603G69U0bDw3os+uabb9xBnCeQQF1dXV6pll122Ty/tHogIAUspy+7RlM0xKahvlxUNUFvvfVWZ1d1ve4h5+/+1HOu9k11+2mndomE289/vsEGGzivtvT7+93qM9F6Cs0b8LeI/HFxx0egri5fQMrZyCi+kpeWMwISwkkLm9TvcMIJJ3hmmMqt11Pq3SIhl7Z7q6WgvhEJhzwPOeQQ07JynRc69tprLwtaORp0jZaZ6301WoClvOhsDaIUr59/2FbzhOItUeVyR0B8LDVvY8SIEc4S7tyLoiQAjY2NpiXfWkTVrVs331XhTvWNqONVgqTh2vCY3hDNVNS8BK9vuKulpcU0+1WtEk1GUlnDYxMSJQF/q3OttdaKMvuq5lUFAalqeaueuGYdagMZZaTJXJMnTzYJwOjRo00LqeRf7qEZheVOgdairxtuuME0r6Sc/DT0q36SXr16OW+6K+da4laHgH6A3Cl3797d7Uz1OQLiM5/6NyQg2gNCqzYHDx4c25vidONNmTLF9M4ZvaQqqFNWxVc8HSq7msdaAaz4Yf0zuoYjOgLa1T2X26qrruq8fTDnTvsnAhJgQRlcR0BQ5F5qvWiVrvYamT17tqmFpIlsej2mznXoLXg6NNSrl15puFjx1SEbeYHJ1d3kgwAAA2xJREFUMI/AIoss0u6nOUTtjgycICApNKIWddXV5ffup7AqNVFk94+RXs5eoNKpC0JAUmcyCpw2AgsttFB7kdU31e7IwAkCkgEjUoVkE1CLUSVUJ/y6666r08wcCEhmTElFkkogN/dHfVlJLWNHy4WAdJQc11WaQGbTy3WiakQva5VEQLJmUeqTOAJLLLGEafhWWzpYxv4hIBkzKNVJHgFNQtS7Z3J9IckrYcdLhIB0nB1XQqAkAltvvbVpcl9JkVMWCQFJhsEoBQRSSQABSaXZKDQEkkEAAUmGHSgFBFJJAAFJpdkoNASSQSAJApIMEpQCAhAomwACUjYyLoAABHIEEJAcCT4hAIGyCSAgZSPjAggkh0DcJUFA4rYA+UMgxQQQkBQbj6JDIG4CCEjcFiB/CKSYAAKSYuPVetGpf/wEEJD4bUAJIJBaAghIak1HwSEQPwEEJH4bUAIIpJYAApJS01FsCCSBAAKSBCtQBgiklAACklLDUWwIJIEAApIEK1AGCKSUQCoFJKWsKTYEMkcAAcmcSakQBKIjgIBEx5qcIJA5AghI5kxKhSBQgECFgxCQCgMlOQjUEgEEpJasTV0hUGECCEiFgZIcBGqJAAJSS9au9bpS/4oTQEAqjpQEIVA7BBCQ2rE1NYVAxQkgIBVHSoIQqB0CCEit2Jp6QqAKBBCQKkAlSQjUCgEEpFYsTT0hUAUCCEgVoJIkBGqFQG0ISK1Yk3pCIGICCEjEwMkOAlkigIBkyZrUBQIRE0BAIgZOdhBIF4HCpUVACvMhFAIQKEAAASkAhyAIQKAwAQSkMB9CIQCBAgQQkAJwCKp1AtS/GAEEpBghwiEAgVACCEgoGgIgAIFiBBCQYoQIhwAEQgkgIKFoaj2A+kOgOAEEpDgjYkAAAiEEEJAQMHhDAALFCSAgxRkRAwIQCCGAgASCwRMCECiFAAJSCiXiQAACgQQQkEAseEIAAqUQQEBKoUQcCEAgkECAgHjjjRw50gYOHMgBg9jvgSFDhnhvTlyxEygqIC0tLTZjxgwOGMR+D8ycOTP2LwwF8BIoKiDDhw+3MWPGcMAg9ntg1KhR3rsXV+wEigqIjNbc3GwcMIj7Hmhqaor9C1OkADUXXFRAao4IFYYABEomgICUjIqIEICAnwAC4ieCGwIQKJnA/wEAAP//CnvSnwAAAAZJREFUAwCkXzGAOG4IIwAAAABJRU5ErkJggg=="
  };
  // '빠르기·각·장' 단계의 움직이는 예시 — 앱이 실제 그린 첫 각 윗부분의 캡처(12px/mm).
  // 재캡처: 빈 문서에 빠르기 표기(60 / 60~80)나 각 이름(대여음 / 1장)만 넣고, 첫 각의
  // 정간 열(.tour-lane-mel)을 기준으로 가로 = 각 폭 + 좌우 3mm, 세로 = 각 윗변 위 35mm ~ 아래 4mm를
  // viewBox 크롭 → canvas PNG. 세로쓰기라 길쭉해서 무대에서는 키 큰 상자(tall)에 담는다.
  const TOUR_GAK_IMGS = {
    t60: "data:image/png;base64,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",
    t6080: "data:image/png;base64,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",
    dae: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMwAAAHUCAYAAAB20MewAAAQAElEQVR4AeydCdwVVRnG3wsu2CKEkoaWuJuJZmlqmaGiolhSLpmWgqISylIqKqTkikkiYuKGgHtl5pobKbRYYFGapRhgihlZKVggGKl9/4G5zJ3v3u9uM3fOzDz8vrn3zDlnzjnzf+/DmbNOp3f1TwREoGYCnUz/REAEaiYgwdSMShFFwEyC0a9ABOogIMHUAUtRRSAgGMEQARGoRkCCqUZI4SIQICDBBGDIKQLVCEgw1QgpXAQCBCSYAAw5RaAagfKCqXaVwkUgpwQkmJwaXrfdGAEJpjFuuiqnBCSYnBpet90YAQmmMW66KqcEqgomp1x02yJQloAEUxaLPEWgPAEJpjwX+YpAWQISTFks8hSB8gQkmPJc5CsCZQnUI5iyCchTBPJEQILJk7V1r00TkGCaRqgE8kRAgsmTtXWvTROQYJpGqATyRKBBweQJke5VBNYSkGDWspBLBKoSkGCqIlIEEVhLQIJZy0IuEahKQIKpikgRRGAtgeYFszYtuUQg8wQkmMybWDcYJQEJJkqaSivzBCSYzJtYNxglAQkmSppKK/MEIhVM5mnpBnNPQILJ/U9AAOohIMHUQ0txc09Agsn9T0AA6iEgwdRDS3FzTyAuweQerABkk4AEk0276q5iIiDBxARWyWaTgASTTbvqrmIiIMHEBFbJZpNACwSTTXC6q3wSkGDyaXfddYMEJJgGwemyfBKQYPJpd911gwQkmAbB6bJ8EmitYPLJWHedIQISTIaMqVuJn4AEEz9j5ZAhAhJMhoypW4mfgAQTP2PlkCECiQkmQwx1KzkiIMHkyNi61eYJSDDNM1QKOSIgweTI2LrV5glIMM0zVAo5IuCCYHKEW7eadgISTNotqPK3lIAE01LcyiztBCSYtFtQ5W8pAQmmpbiVWdoJOCaYtONU+bNOQILJuoV1f5ESkGAixanEsk5Agsm6hXV/kRKQYCLFqcSyTsBdwWSdvO4vlQQkmFSaTYVOioAEkxR55ZtKAhJMKs2mQidFQIJJirzyTSWBVAgmlWRV6EwSkGAyaVbdVFwEJJi4yCrdTBKQYDJpVt1UXAQkmLjIKt1MEkibYDJpBN1UeghIMOmxlUrqAAEJxgEjqAjpISDBpMdWKqkDBCQYB4ygIqSHQIoFkx7IKml2CEgw2bGl7qQFBCSYFkBWFtkhIMFkx5a6kxYQkGBaAFlZZIdANgSTHXvoThwnIME4biAVzy0CEoxb9lBpHCcgwThuIBXPLQISjFv2UGkcJ5A5wTjOW8VLOQEJJuUGVPFbS0CCaS1v5ZZyAhJMyg2o4reWgATTWt7KLeUEsiyYlJtGxXeRgATjolVUJmcJSDDOmkYFc5GABOOiVVQmZwlIMM6aRgVzkUBOBOMiepUpjQQkmDRaTWVOjIAEkxh6ZZxGAhJMGq2mMidGQIJJDL0yTiOB/AkmjVZSmZ0hIME4YwoVJA0EJJg0WElldIaABOOMKVSQNBCQYNJgJZXRGQK5FowzVlBBUkNAgkmNqVRQFwhIMC5YQWVIDQEJJjWmUkFdICDBuGAFlSE1BCSY1abSpwjURECCqQmTIonAagISzGoO+hSBmghIMDVhUiQRWE1AglnNQZ8iUBMBCaYdJnmIQGUCEkxlNgoRgXYEJJh2SOQhApUJSDCV2ShEBNoRkGDaIZGHCFQmIMFUZmOmMBEIEZBgQkB0KgIdEZBgOqKjMBEIEZBgQkB0KgIdEZBgOqKjMBEIEZBgQkAqncpfBCAgwUBBhwjUSECCqRGUookABCQYKOgQgRoJSDA1glI0EYCABAOF+g7FzjEBCSbHxtet109Agqmfma7IMQEJJsfG163XT0CCqZ+ZrsgxAQmmKePr4rwRkGDyZnHdb1MEJJim8OnivBGQYPJmcd1vUwQkmKbw6eK8EZBgorK40skFAQkmF2bWTUZFQIKJiqTSyQUBCSYXZtZNRkVAgomKpNLJBQEJJgYzK8nsEpBgsmtb3VkMBCSYGKAqyewSkGCya1vdWQwEJJgYoCrJ7BKQYOK1rVLPGAEJJmMG1e3ES0CCiZevUs8YAQkmYwbV7cRLQIKJl69SzxgBCaZlBlVGWSAgwWTBirqHlhGQYFqGWhllgYAEkwUr6h5aRkCCaRlqZZQFAhJMElZUnqklIMGk1nQqeBIEJJgkqCvP1BKQYFJrOhU8CQISTBLUlWdqCUgwCZtO2aeLgASTLnuptAkTkGASNoCyTxcBCSZd9lJpEyYgwSRsAGWfLgISjDv2UklSQECCSYGRVER3CEgw7thCJUkBAQkmBUZSEd0hIMG4YwuVJAUEJBgnjaRCuUpAgnHVMiqXkwQkGCfNokK5SkCCcdUyKpeTBCQYJ82iQrlKQIJx1TJ+ufTtFAEJxilzqDCuE5BgXLeQyucUAQnGKXOoMK4TkGBct5DK5xQBCcYpc3RcGIUmT0CCSd4GKkGKCEgwKTKWipo8AQkmeRuoBCkiIMGkyFgqavIEJJjkbdBICXRNQgQkmITAK9t0EpBg0mk3lTohAhJMQuCVbToJSDDptJtKnRABCSYh8NFlq5RaSUCCaSVt5ZV6AhJM6k2oG2glAQmmlbSVV+oJSDCpN6FuoJUEJJhW0o47L6UfOwEJJnbEyiBLBCSYLFlT9xI7AQkmdsTKIEsEJJgsWVP3EjsBCSZ2xMlkoFzjISDBxMNVqWaUgASTUcPqtuIhIMHEw1WpZpSABJNRw+q24iEgwcTD1aVUVZYICUgwEcJUUtknIMFk38a6wwgJSDARwlRS2ScgwWTfxrrDCAlIMBHCdD8plbBZAhJMswSbvP4vf/mL7b333rb11lvboYceat/73vds2bJlTaaqy+MiIMHERbbGdN966y174okn7IUXXrCf/OQnNmzYMOvZs6ddffXV9u6779aYiqK1ioAE0yrSFfLZYYcdbOzYsSWh//nPf+y0006zww47zFatWlUSppNkCUgwyfL3cj/77LNtu+2289zBj/vvv9/uuOOOoJfcCROQYBI2ANl36dLFzjrrLJztjvnz57fzi8RDiTREQIJpCFv0F+21115lE/3sZz9b1l+eyRCQYJLh3i7X7bff3t7//veX+H/wgx+0/fbbr8RPJ8kSkGCS5V/MvVOnTrb77rsXz3EcddRRts466+DU4QgBCcYRQ1CMzp0781U8ynUEFAPlSISABJMI9vKZhruQGY8pHzNaX6VWOwEJpnZWscdcvnx5SR60YUo8dJI4AQkmcROsLcAbb7yx9qTN1b1797ZP/blEQIJxyBqLFy8uKc0HPvCBknOdJE9AgkneBl4JVqxYYUyJ8U7WfOiRbA0Ih74kGEeMsWjRopKS7LjjjlW7lJmcOW/ePJs6daoNHTrULrzwQnvmmWdK0qnzRNGrEJBgqgBqVfBLL71UkhW1y4IFC2z27NneLObp06fb+PHjvSk0gwYNskMOOcS6du1qH/3oR+3EE0+0a665xs477zzbeeed7eSTT7YlS5aUpKeTaAhIMNFwrDuVlStXGrUDU/qvuOIK++53v1uSxqxZs2zbbbc1psywTgaRjBo1yi677DJDPA899FC7Rzg/gRtuuMH23HNPQ3C+n76jISDBRMPRS+X3v/+9jR492i655BJvPQs/7ClTptjll1/uTeFnrQs/fhaLbbDBBl7twPk3v/lNmzFjhpdGVB9//vOfbeDAgVElp3TWEJBg1oCI4uvvf/+7jRs3zsaMGeOtZ6FWOOmkk+yMM86wCy64wFtNSY3CYrFq+TGvjDYJNcqkSZPs2muvteuuu86ojfBndjPtlq997WvefLPNN9+8XZIsTGvnKY+mCEgwTeErvfjggw82HpVof5SGlJ594hOfsCFDhtjkyZNt5syZ9tRTT5VGaDujx4xFZGeeeaa3CvOUU07x2iYjR460b33rW3bppZd6tdjNN99sjz32mL388svG6s0//OEPdvvtt9vEiRPt6aefbkup0T9dV46ABFOOShN+/fr1s+eff95rnAeToSZgQRij+XPnzvUa6V//+tetT58+9sc//jEYteieNm1a0V2LY7311rPevXvbV77yFRsxYoTXAVDLdYpTOwEJpnZWNcfs1q2bVwMwcj9nzhx77bXXjJqA9sp73vOedunce++97fzwoBYJzy/DX0dyBCSYGNlvuOGG9qlPfco6muLy5ptv2p133lm2FP/4xz/srrvuKhsmz2QISDDJcC/m+rOf/azo9h1333237/R61xBV0UOORAlIMIniN7vvvvtKSsAisgEDBhhjLgTQPUwjH3dihzIuEpBgiiha73j99de97uJgznRFc854Dl3LuOlKpicMt45kCUgwCfJnl8tw9kcccYTnxbQXxl+8k7aPY445RtNd2jgk/SfBJGQB5nqFp8OwcV+PHj2KJaIrmjEbPOgAGD58OE4dCRKQYBKCz1awDE4Gs2fkPnjOGn9G+H2/W2+91Tj8c323noAE03rmtnTpUm8SZTDro48+2g488MCgl+emEyBYs1DrPP74415YEh95z1OCSeAXcNVVV5XMNKZxf+WVV1YsCfPQgtNt9t9/f2OiZ8ULFBAbAQkmNrTlE37yySe9dSvBUOaUBQURDMNNBwBxcPsHU3AWLlzon+q7RQQkmBaBJhumyBx++OE4iwcTNr/61a8Wzys5uK5///7FYDoBeIR79dVXi35yxE9AgomfsZfDO++8Y8cff7z99a9/9c79D1ZK+u5q3+FuaJYJ7LPPPsZLmapdq/BoCEgw0XCsmgrrWlgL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",
    jang: "data:image/png;base64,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gAH24osv2u23327nn3++HXzwwbbVVltFH/62tjabffbZbZlllrH111/fttlmG9t1111tr732soMOOsiOOeYYu/zyy+25556zwYMH27Bhw+zRRx+1/fbbz9ZZZx3r3bt38g2JpwanS0GYJtPTr18/O+WUU+yiiy6yW265JfqgDxo0yMaOHWt//fWXjRs3zkaNGmVffvml9e3b155//nm7//777ZprrrGzzjrLDj300EiGJZZYwmaYYQZbZJFFbN1117XddtvNjj32WLv00kvtoYcesrfffjv68FsLfz799FPbcsst7brrrmuhFHYVAYQRhSZeQ4YMsRtuuMF69eplxx9/fPRBX2211Wyeeeax2Wabzeaaay5beOGFbZVVVrFNN93U9thjDzvssMPsjDPOsCuvvNIeeOABkwwjR45sovbmdjnttNOiI1Bze7OXCCCMKDTx0mnQCSec0MSe9e+y4IILRsJtsskmttNOO9kuu+xiPXr0sGWXXdbmmGOO+gsq2lJ9naJZJhskgDANAits3tbWZjfeeGPU3ygsq+ddH/TNNtssOu266aab7OWXX7b+/fvb559/bt9//72NGTPGJk6caFOnTo1O6XSa9+6770bbqX+jbYcOHRqd8k2aNCnaXv0VnfbdfPPNUX9m8cUXrxqK9qm6khU1CSBMTURdb3D00UfbwIEDo451tS333XffqAP+008/RR/0Pn362K233hqdyunIoaPGqquuaurP6JROfZpqZRUv7969e3QKqIGAjTfe2I477jh78MEHbcSIETZ69Gh79dVX7ZJLLomOTDoq6Uh10kknFRfh+LR74SFMDDlZY4017L333jP1aVZccUXTqdQhhxxir7/+uk2YMMEee+yxaLRKfZoYqquriAUWWMC23357O++886IBCR2VdKTSaV1dBbBRRQLdKi5lYcMEZpxxRtP/3l9//XV0KqURsW233dZmmmmmhstiB3cJIIy7uSEyBwkgjINJISR3CSCMu7khsmICjkwjjCOJIAw/CCCMH3kiSkcIIIwjiSAMPwggjB95IkpHCCCMI4kgjPoJZLklwmRJn7q9I4Aw3qWMgLMkgDBZ0qdu7wggjHcpI+AsCSBMlvSpu1UCqe+PMKkjp0KfCSCMz9kj9tQJIEzqyKnQZwII43P2iD11AgiTOnIqTIZAOqUiTDqcqSUQAggTSCJpRjoEECYdztQSCAGECSSRNCMdAgiTDmdqSZNAgnUhTIJwKTo8AggTXk5pUYIEECZBuBQdHgGECS+ntChBAgiTIFyKzp5A3BEgTNxEKS9oAggTdHppXNwEECZuonWWpx+O/fbbb00/sjR+/HibPHmy/fjjj9EPyOpHZvV7mGuuuabNOeecttJKK9muu+5qTzzxRJ2ls1lSBBAmKbI1yj3xxBOj36pcdNFFbfbZZ49+SXmxxRaLfkBWPzKr35fRrx//8ccfNnjwYHvppZca/nnAGiGwugkCCNMEtDh2ueqqq+zMM8+sWZR+0ezAAw80/Zirfsms5g5sUI1ALMsRJhaMjRcy77zz2pVXXml//vmnvfzyy9HP+j3//PP25ptvmo4sv/zyi02ZMsX0i2YPPfSQHXXUUVb4yb9Ro0bZZ599ZjqVa7xm9miFAMK0Qi+GfWebbTbbaaedbN9997XddtvNttpqK1t99dVtvvnms7a2tqgGiTNkyJDolGzdddeNxNHvaupUbrnllrMLL7zQ1CeKNuafRAkgTKJ4pxXep08fO+CAA0ydef14rI4eEydOjFbqfcyYMfbNN99EPyz73HPPRWKcc8450T4bbLCBde/e3VZYYQU79thjbcCAAdF+hX+GDRtmF198sT3yyCOFRbwnSABhEoRbKFr/+z/66KOmzvxGG21k+oXj//3vf9ERRO86mqivonU9e/aMascCHAAADBFJREFUxLjiiitM+3z44YeFYqq+b7LJJrbDDjtUXc+K+AggTHwsq5a04447Rn2UqhtUWbHsssuaZChffffdd5uOWp988omNHTvW9HPiSy65ZPlmzFcl0PwKhGmeXUN7qo/yww8/2Mknn2xzzDFHyb46ulx99dX21FNP2ccff2w6ZVO/ZejQoda7d29bcMEFS7bXCNvKK69suk4z11xzlaxjJlkCCJMs35LSdc3l+uuvN/VZiiXQxUudUu255562zjrrlHT4n376aRs9enRJObouc+2115YsYyYdAgiTDueSWmaYYQY78sgjO5bp4uQRRxzRMV+Y0LDxqaeeWpjteNcRqmd7X6djAROpEUCY1FCXVnTooYeWLFDnXkcaLdTp2K+//mqnnHKKjRw5UotKXnfeeWd0jUYjbv369Yv6M7p+89prr9krr7xiL774YnRngK7VTJgwoWRfZlojgDCt8Wtqbx05/v777059mbXWWssWWmihaBh5/vnnt7vuuqti+fvtt180GKBRNQ0KbLHFFrbNNttEI2U777xzdD1H957pWo1O/S6//HIbN25cxbJyv7BBAAjTILDizfW//1lnnWWXXHKJ3XffffbGG29EnXaNWul/+scffzz60KtDf8IJJ9j2228fCaELjuqw61SsuDz1VfQqXlY8rVOxxRdfvJNoxduUT6uOc88919Zff/3oWk/5euYbI4AwjfEq2Xrq1KnR7S0XXHCBHX744bbddtvZeuutZ5tttpnpf3odCXRLi+4Zu/nmm+31118v6cBLAH2Q999//+i+Mg0ISDINGX/11VfRncy///676eKm6tJRYsSIEfbbb79Fp2EaVtbrgQceiEbfevToURJf8YwGCnTxtHgZ040TQJjGmXXsscQSS9hbb71V1//4GjqWPLfddlt0C7+OJBLggw8+iK7S674yDTnvs88+kXC6pV/3jun2fg0S6PZ/3Q2gK/q6fWbzzTc3ncK9//77dvDBB5tk69+/v6nP8s4770RX/3W61hFs+4T6SbqI2j7J3yYJIEyT4Aq7bbnlljZo0CDbZZddCos63nWPmG6cVB9i1VVXtaWXXjrqa2y88cbR1f6ODdsndATRcPMXX3xh6rzfe++9piOXjgq6f0zSSDrduSwh2neJ/h599NGm8qOZ9n9mmmmm6BGB888/P7qgqSOUjmwPP/ywDRw40Gadddb2rfjbLAGEaZZc0X460mhk6tVXXzUdJfQBHj58eHQXsj7giyyyiD3zzDOm+8P0odcNk3vvvXf0UNimm25q2r9bt27R9ReJpWsyGmZW30i3xxTuH9MpXFG1HZPqo9xwww0d88UTOkJtu+220X1pGgQoXsd0KYF65hCmHkp1bqNOvU6Nzj77bFtqqaU69jrooIOiUa3CAt0w+eSTT0ZDv3379o2GjtWZ193Kuu6i07YXXnghOnVTX0a38//777/RSJeOROojFcoqvGsIWkPLhXnekyGAMMlwLSlVdxtrFK1kYfuMhnzV79D9YOrM63kYXcE/5phjoqOPBhBmmWUW00iXOv7tu0SPMusZGU2Xv6655pryRczHTABhYgZarTjdnq87kIvXa3hZI1u6H0xHDg1Tq/+ioWqdmqk/oiPV8ssvb3puRs/8a5BBAwbF5RSm1dcpTPOeDAGESYZrxVLVQS9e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"
  };
  // ── 움직이는 예시(TOUR_DEMOS) ──
  // 글이 많아 읽히지 않는다는 지적(2026-09-29)으로, fig가 있는 단계엔 카드 맨 위에 작은 무대를
  // 두고 '무엇을 치면 무엇이 그려지나'를 **직접 보여 준다**: 입력칸에 글자가 한 자씩 쳐지고,
  // 옆 정간이 그 결과로 바뀐다. 그림은 위의 캡처(앱이 실제로 그린 정간) 그대로라 실제 모양과
  // 어긋나지 않는다. 장면 하나 = { in: 입력칸 글자, img: 결과 그림 } 에 꾸밈 하나를 더할 수 있다:
  //   chip: {label, sym}  — 팔레트 칩을 누르는 장면(글자가 한 번에 들어간다)
  //   key: "1"            — 숫자를 누른 채 음을 클릭하는 장면
  //   fresh: true         — 앞 글자를 다 지우고 새 칸에 치는 장면(곁줄의 다음 음 등)
  // 장면마다 밑에 뜨는 한 줄은 tour-text.js의 steps[id].demo(사람이 고치는 문구)에서 온다.
  // lab은 입력칸 이름표, 입력칸이 없는 장면 묶음(정간 서식)은 in을 비운다.
  // 동작 줄이기(prefers-reduced-motion)면 무대 대신 예전의 정지 그림(fig)을 보여 준다.
  const TOUR_DEMOS = {
    yul: { lab: "정간", frames: [
      { in: "황", img: TOUR_CELL_IMGS.one },
      { in: "황 태", img: TOUR_CELL_IMGS.split },
      { in: "황태 중", img: TOUR_CELL_IMGS.joined },
      { in: "황태 -황", img: TOUR_CELL_IMGS.tie }] },
    ornPalette: { lab: "정간", frames: [
      { in: "황", img: TOUR_CELL_IMGS.one },
      { in: "황{미는표}", img: TOUR_CELL_IMGS.orn },
      { in: "황", img: TOUR_CELL_IMGS.one },
      { in: "황{미는표}", img: TOUR_CELL_IMGS.orn, chip: { label: "미는표", sym: "push" } }] },
    ornShortcut: { lab: "정간", frames: [
      { in: "황", img: TOUR_CELL_IMGS.one },
      { in: "황{미는표}", img: TOUR_CELL_IMGS.orn, key: "1" }] },
    lyrics: { lab: "곁줄", frames: [
      { in: "달", img: TOUR_LY_IMGS.dal, fresh: true },
      { in: "아", img: TOUR_LY_IMGS.a, fresh: true }] },
    jangdan: { lab: "장단", frames: [
      { in: "덩", img: TOUR_JD_IMGS.deong, fresh: true },
      { in: "기덕", img: TOUR_JD_IMGS.gideok, fresh: true },
      { in: "더러러러", img: TOUR_JD_IMGS.deureo, fresh: true }] },
    // 빠르기·각·장 — 입력칸 이름표가 장면마다 바뀐다(lab). 결과가 세로쓰기라 키 큰 상자(tall).
    gakName: { lab: "빠르기", tall: true, frames: [
      { lab: "빠르기", in: "60", img: TOUR_GAK_IMGS.t60, fresh: true },
      { lab: "빠르기", in: "60~80", img: TOUR_GAK_IMGS.t6080 },
      { lab: "각 이름", in: "대여음", img: TOUR_GAK_IMGS.dae, fresh: true },
      { lab: "각 이름", in: "1장", img: TOUR_GAK_IMGS.jang, fresh: true }] },
    cellStyle: { frames: [
      { img: TOUR_BORDER_IMGS.thick, chip: { label: "굵게" } },
      { img: TOUR_BORDER_IMGS.dashed, chip: { label: "점선" } },
      { img: TOUR_BORDER_IMGS.double, chip: { label: "이중선" } }] }
  };
  // 무대 ↔ 본문 줄 맞추기(TOUR_DEMO_BEATS[id][박자] = [첫 장면, 끝 장면]) — 그 줄이 떠 있는 동안
  // **그 줄이 말하는 장면만** 되풀이한다(2026-09-29 사용자 요청: 내용과 맞춰 재생). 관련 장면이
  // 아직 안 나온 앞 줄에선 무대가 옅게 멈춰 있고(첫 장면), 관련 없는 뒤 줄에선 방금 장면에서 멈춘다.
  // 줄 차례(tour-text.js)나 장면(TOUR_DEMOS)을 바꾸면 여기도 함께 볼 것.
  const TOUR_DEMO_BEATS = {
    yul: { 2: [0, 0], 3: [1, 3] },
    ornPalette: { 0: [0, 3] },
    ornShortcut: { 0: [0, 1] },
    lyrics: { 1: [0, 1], 2: [0, 1] },
    jangdan: { 1: [0, 2] },
    gakName: { 0: [0, 1], 1: [2, 3] },
    cellStyle: { 2: [0, 2] }
  };
  // 둘러보기 장(章) — 카드 위 칩 줄로 늘 보이는 큰 목차. 단계마다 ch(장 번호 0~)를 달고
  // 표기는 1-2 꼴(대번호-소번호, TOUR_LABELS에서 자동 계산). 칩을 누르면 그 장 첫 단계로.
  // 장 이름·단계 문구는 js/tour-text.js(사람이 직접 고치는 파일)에서 온다 — 여기(TOUR_STEPS)는
  // 구조만: 어디를 비추나(sel·also)·창 열기(prep)·예시 그림(fig)·장 배속(ch)·잇는 열쇠(id).
  const TOUR_CHAPTERS = (window.TOUR_TEXT && window.TOUR_TEXT.chapters) || ["기초", "중간", "심화"];
  const TOUR_STEPS = [
    // 본문 규칙(2026-07-24): 각 단계 첫 줄은 '뭘 할 수 있는지' — 여는 위치(기능바 어느 버튼)는
    // 컷아웃·링이 이미 가리키므로 글로 되풀이하지 않는다. 예외는 장단·가사처럼 창을 연 뒤
    // 안의 체크를 한 번 더 켜야 하는 경우뿐(그 한 단계는 박스가 못 보여줘서 적는다).
    // 분량은 단계당 2~4줄 — 세부 문법·응용은 도움말·창의 ? 안내로 위임한다.
    // 장 구조(2026-11-05 사용자 확정 — 예전 개요·입력·꾸미기·마무리에서 수준별로 다시 짬):
    //   1 기초 = 악보 하나를 처음부터 끝까지(정간보 → 악보 → 율명 → 시김새 → 들어보기 → 구간 반복 → 파일)
    //   2 중간 = 곡다운 악보(기능바 → 설정 → 곁줄 → 장단 → 빠르기/각/장 → 텍스트 → 게시·공유마당)
    //   3 심화 = 빠르고 정교하게(숫자 단축키 → 시김새 위치·크기 → 구간 선택 → 정간 서식 → 구간 복사·이동)
    // 장 범위는 ch가 같은 단계의 처음~끝(tourChRange)이라 **같은 장끼리 붙어 있어야** 한다.
    // 새 단계는 '처음 악보 하나를 내는 데 꼭 필요한가'(기초) → '곡의 모양을 갖추나'(중간) →
    // '익숙해진 뒤 손을 줄이거나 다듬나'(심화) 잣대로 장을 고를 것. 도움말 단계는 끝 화면 한 줄로 접었다.
    // 에디터 모드 임시 비활성화 — #modeBox가 display:none이라 어차피 자동 건너뛰지만,
    // 그러면 단계 수(N / length)가 헛돌아서 배열에서 아예 뺀다. 되살릴 때 주석 해제:
    // { sel: "#modeBox", title: "입력 방식",
    //   body: "• 직접 입력 — 악보의 정간을 클릭해 그 자리에서 씁니다 (기본)\n• 에디터 — 곡 전체를 텍스트로 한 번에 고칩니다\n• 언제든 서로 바꿀 수 있습니다" },
    // 첫 단계는 '무슨 도구가 모인 곳인가'만 알리는 개요다 — 팔레트 쓰는 법(직접 타이핑/골라넣기)은
    // ④ 정간 입력·⑤~⑨ 각 팔레트에서, 정간 서식은 ⑪에서 자세히 다루므로 여기서 되풀이하지 않는다.
    // 다른 단계에 없는 것(각 삽입/삭제·내용 지우기·글자 크기)만 남긴다.
    // 첫 장은 '정간보란 무엇인가' — 앱 이야기를 꺼내기 전에 악보 읽는 법부터.
    // 한 각만 밝혔더니 나머지 악보가 너무 어두워 '이게 정간보'라는 그림이 안 보였다 —
    // 악보 전체를 밝히고, 정간·대강·각을 짚는 일은 아래 '악보' 단계의 이름표 상자가 맡는다.
    { ch: 0, sel: "#sheetArea", id: "Jeongganbo",
      // 글이 정간·각·대강을 말하므로 **바로 이 장에서** 셋을 상자로 짚는다 — 무엇을 가리키는
      // 말인지 모른 채 넘어가면 뒤가 다 헛돈다. 셋은 각기 다른 각에 있고 색도 다르다.
      also: [{ union: ".tour-lane-mel", label: "각", tone: "a" },
             { union: ".tour-lane-dg", label: "대강", labelPos: "side", tone: "b" },
             { union: ".tour-lane-cell", label: "정간", labelPos: "side", tone: "c" }] },
    // 악보(여기에 적는다)를 도구 이름(기능바)보다 먼저 — 칸을 눌러 적는 법을 알아야 도구가 읽힌다
    { ch: 0, sel: "#sheetArea", id: "sheet", },
    // 정간 입력 예시 — '무엇을 치면 무엇이 그려지는지'를 그림(fig)으로. 첫 방문자가 투어만
    // 보고 바로 써 볼 수 있게 악보 단계 바로 다음. 이미지는 손그림이 아니라 **앱이 실제로
    // 그린 악보**의 캡처다: 에디터에 "황 | 황 태 | 황태 중 | 황{미는표} | 황태 -황"을 넣고
    // 렌더된 페이지 SVG를 정간별로 viewBox 크롭 → canvas로 PNG 데이터 URL화(16px/mm,
    // 흰 배경, 편집 하이라이트 rect 제거). 렌더 모양이 바뀌면 같은 방법으로 다시 떠서 교체할 것.
    // 2장 시작 — 입력 그룹 팔레트 6개(律·飾·長·詞·文·章)를 기능바 순서대로 하나씩.
    // 첫 단계는 율명: 정간 입력 문법과 율명 팔레트를 함께 소개한다(팔레트를 열어 두고).
    // 구멍은 **악보의 첫 각(정간 줄) 자체**에 — '정간'이 어느 자리를 말하는지, 어디를 눌러
    // 적는지가 말이 아니라 화면으로 보여야 한다(render가 첫 각 칸에 .tour-lane-mel을 단다).
    // 악보가 아직 안 그려졌으면 예전처럼 악보 영역 전체로 물러선다.
    { ch: 0, sel: [{ union: ".tour-lane-mel" }, "#sheetArea"], id: "yul",
      need: { win: "paletteCol", view: "yul" },
      // 율명·시김새는 한 버튼(井)·한 창이라 강조도 하나다 — 창 안의 '율명 | 시김새'
      // 토글까지 함께 가리켜 '여기서 갈아 끼운다'가 보이게 한다.
      also: ["#winToggleYul", "#paletteCol .pal-views", "#paletteCol"],
      fig: [
        { t: "황", cap: "한 음", img: TOUR_CELL_IMGS.one },
        { t: "황 태", cap: "소박", img: TOUR_CELL_IMGS.split },
        { t: "황태 중", cap: "첫 소박 좌우 분할", img: TOUR_CELL_IMGS.joined },
        { t: "황{미는표}", cap: "시김새", img: TOUR_CELL_IMGS.orn },
        { t: "황태 -황", cap: "이음(-)", img: TOUR_CELL_IMGS.tie }
      ] },
    // 시김새 3단계 — 팔레트(악기 선택)·숫자 단축키·미세 조정. 정간 입력 바로 다음인 건
    // 시김새가 선율에 붙는 것이라 '음을 넣었으면 꾸민다'는 차례라서. 캡처 없이 글로만 —
    // 셋 다 악보 그림이 아니라 조작(어디를 눌러 어떻게 쓰나)에 대한 안내라서.
    // need가 팔레트를 열고 **시김새 보기로 바꿔** 두므로 also의 것들이 실제로 보인다.
    // 대상은 팔레트 머리줄(.pal-top) — 악기·크기 컨트롤이 다 이 줄에 있어 구멍 하나로 다
    // 밝아진다. 기능바의 여는 버튼은 also 링으로.
    { ch: 0, sel: "#paletteCol .pal-top", id: "ornPalette", need: { win: "paletteCol", view: "orn" },
      also: ["#winToggleYul", "#paletteCol .orn-instrument", "#paletteCol .size-ctl"], },
    // 듣기 — 상단바 1급 버튼 셋(재생·정지·재생 설정)인데 예전 투어엔 통째로 빠져 있었다.
    // 악보 다음에 두는 건 '써 넣었으면 들어본다'는 차례라서(설정·인쇄보다 앞).
    { ch: 0, sel: "#playBar", id: "play" },
    { ch: 0, sel: ["#cursorPlay", "#sheetArea"], id: "listen" },
    // '설정' 단계는 뺐다(2026-07-17) — '레이아웃 잡기'가 이미 사이드바를 통째로 비춰
    // 겹쳤고, 문서 탭(제목·종이 방향)은 따로 가르칠 만큼 헷갈리지 않다. 보관 탭의
    // 임시 저장만 아래 '인쇄 · 파일' 단계에 한 줄로 흡수.
    // 새 문서·인쇄는 상단바에, 나머지 파일 명령은 오른쪽 레일에 — 둘을 함께 짚는다
    { ch: 0, sel: "#outBox", id: "files", also: ["#appRail"] },
    { ch: 1, sel: "#melodyRibbon", id: "ribbon", },
    // 설정 — 정간 입력법보다 먼저. 악보의 짜임(정간·각 수·배치)과 문서(종이 방향·제목)를
    // 어디서 바꾸는지부터 알아야 내용을 채울 판이 선다. prep이 사이드바를 '레이아웃' 탭으로 연다.
    // need — 이 단계가 보여 주려면 열려 있어야 하는 것(설정 패널·도구창·팔레트 보기).
    // 눌러야 열리는 것은 **닫힌 채로 여는 버튼부터** 비추고 그 버튼을 눌러 연다(tourGo의
    // 두 박자). need에 없는 것은 그 단계에서 닫힌다 — 아래 'need' 절 참고.
    { ch: 1, sel: "#sidebar", id: "Setting", need: { side: true } },
    // 장단·가사 — '켜면 이렇게 되고 이렇게 쓴다'를 실제 렌더 캡처와 함께.
    // 정간 입력 다음 순서인 건 실제 작성 차례(선율 → 장단·가사)를 따라가는 것.
    // 창은 닫힌 채 켜는 버튼부터 비추고 눌러서 연 뒤 창을 가리킨다(need의 두 박자) —
    // 예전엔 구멍이 버튼에만 있어 창 안(팔레트·머리줄)을 말하는 본문과 따로 놀았다.
    // 결과 모습은 fig 캡처가 보여준다.
    { ch: 1, sel: "#lyricsArea", id: "lyrics", need: { win: "lyricsArea" },
      // 곁줄이 정간 어느 쪽에 붙는지·어디를 더블클릭하면 되는지를 악보에서 함께 밝힌다.
      // .tour-lane-ly는 곁줄 칸에도, 곁줄이 아직 없을 때의 '진입로'(정간 오른쪽 빈 자리)에도
      // 붙어 있어 두 경우 다 가리킨다.
      also: ["#winToggleLyrics", { union: ".tour-lane-ly" }],
      fig: [
        { t: "달", cap: "황 옆에 '달'", img: TOUR_LY_IMGS.dal },
        { t: "아", cap: "태 옆에 '아'", img: TOUR_LY_IMGS.a }
      ] },
    { ch: 1, sel: "#jangdanArea", id: "jangdan", need: { win: "jangdanArea" },
      // 장단이 이미 켜져 있으면 악보의 **장단 줄**도 함께 밝혀 어디에 생기는지 보이게 한다.
      // 꺼져 있으면 그 줄이 없으니 rectOfSpec이 null을 주고 조용히 넘어간다.
      also: ["#winToggleJangdan", { union: ".tour-lane-jd" }],
      fig: [
        { t: "덩", img: TOUR_JD_IMGS.deong },
        { t: "기덕", img: TOUR_JD_IMGS.gideok },
        { t: "더러러러", img: TOUR_JD_IMGS.deureo }
      ] },
    // 빠르기 표기·각 이름 — 章 창(입력 그룹). #5 피드백: 빠르기 조절을 못 찾았고, '빠르기'가
    // 재생 설정(듣는 속도)과 여기(악보에 찍는 표기) 두 곳이라 헷갈렸다. 장단·가사와 같은
    // 켜는 자리(버튼)를 눌러 창을 연다(need).
    { ch: 1, sel: "#gakNameArea", id: "gakName", need: { win: "gakNameArea" },
      also: ["#winToggleGakName"] },
    // 텍스트(文) — 제목·부제 서식과 악보 글자 크기(기능바 슬라이더)를 함께 다룬다.
    { ch: 1, sel: "#textArea", id: "text", need: { win: "textArea" },
      also: ["#winToggleText"] },
    // 게시·공유마당 — 악보를 사람들과 나누는 자리(레일 ② 무리). 게시 기능이 꺼진 배포에선
    // 두 버튼이 숨으므로(cloud.js) 대상이 없어 이 단계는 저절로 건너뛴다.
    { ch: 1, sel: [{ union: "#btnPublish, #btnBrowse" }], id: "share", also: ["#btnPublish", "#btnBrowse"] },
    { ch: 2, sel: "#paletteCol", id: "ornShortcut", need: { win: "paletteCol", view: "orn" },
      also: ["#ornMapToggle"], },
    { ch: 2, sel: "#ornEditToggleEd", id: "ornEdit", need: { win: "paletteCol", view: "orn" } },
    { ch: 2, sel: ["#cursorSelect", "#sheetArea"], id: "range" },
    // 정간 서식 — 창을 열어 둔 채(prep) 배경색·정간·가로줄·초기화 네 구획을 짚는다.
    // #1 피드백: 각 끝/정간 위아래의 마디선·덧줄(이중선)을 어디서 긋는지 못 찾았다.
    // 내용(선율~각 이름)을 다 넣은 뒤 '꾸미는' 차례라 章 다음·들어보기 앞에 둔다.
    { ch: 2, sel: "#cellStyleWin", id: "cellStyle", need: { win: "cellStyleWin" },
      also: ["#winToggleCellStyle"],
      fig: [
        { t: "굵게", img: TOUR_BORDER_IMGS.thick },
        { t: "점선", img: TOUR_BORDER_IMGS.dashed },
        { t: "이중선", img: TOUR_BORDER_IMGS.double }
      ] },
    // 구간 복사·이동 — 예전엔 '악보' 단계의 한 줄이었는데 기초/중간/심화로 나누며(2026-11-05)
    // 심화로 뗐다. 연출(tourFxCopy)도 함께 옮겨 왔다.
    { ch: 2, sel: [{ union: ".tour-lane-mel" }, "#sheetArea"], id: "copy" }
    // 도움말 단계(한 줄뿐)는 끝 화면('다 보았습니다')의 한 줄로 접었다
  ];
  let tourIdx = -1, tourOnEnd = null, tourHideTimer = 0;
  let tourWorkspace = null;
  // 하이라이트 대상 하나를 사각형으로. 세 가지 꼴을 받는다:
  //   "선택자"            — 첫 번째로 잡히는 요소(예전부터의 기본)
  //   { union: "선택자" } — 잡히는 것 **전부를 감싸는** 한 상자. 정간 줄·곁줄 줄처럼 칸이
  //                        여럿으로 쪼개져 그려지는 것을 '줄 하나'로 가리킬 때 쓴다.
  //   [스펙, 스펙, …]     — 앞에서부터 잡히는 첫 번째(악보가 비어 대상이 없을 때의 대비책)
  function rectOfSpec(spec) {
    if (!spec) return null;
    if (Array.isArray(spec)) {
      for (let i = 0; i < spec.length; i++) { const r = rectOfSpec(spec[i]); if (r) return r; }
      return null;
    }
    if (spec.union) {
      let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
      document.querySelectorAll(spec.union).forEach(function (e) {
        const r = e.getBoundingClientRect();
        if (!r.width && !r.height) return;
        L = Math.min(L, r.left); T = Math.min(T, r.top);
        R = Math.max(R, r.right); B = Math.max(B, r.bottom);
      });
      return L === Infinity ? null : { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T };
    }
    const el = document.querySelector(spec);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return (r.width || r.height) ? r : null;   // rect 0 = 화면에 없음 → 그 단계는 건너뜀
  }
  // tourOpener — 지금 단계에서 '눌러서 열' 버튼(없으면 null). tourOpenerStage는 그 첫 박자
  // (아직 안 누름)이고, 그동안은 주 대상 대신 그 버튼을 비춘다.
  let tourOpener = null, tourOpenerStage = false;
  function tourRect(step) {
    // 여는 버튼이 화면에 없으면(아직 닫힌 패널 안의 탭 등) 아래 보통 자리로 물러난다 —
    // 예전엔 여기서 null을 돌려 positionTour가 둘러보기를 통째로 끝냈다(2026-11-05: 설정 단계에서
    // 패널이 열리기 전에 [다음]을 누르면 꺼졌다).
    if (tourOpenerStage && tourOpener && TOUR_STEPS[tourIdx] === step) {
      const ro = rectOfSpec(tourOpener);
      if (ro) return ro;
    }
    // 지금 박자(줄)가 가리키는 자리 — 그 자리가 화면에 없으면 단계의 sel로 물러난다
    const bs = TOUR_STEPS[tourIdx] === step && TOUR_BEAT_SEL[step.id];
    if (bs && bs[tourBeat]) {
      const target = bs[tourBeat];
      let r = rectOfSpec(target);
      if (r && step.id === "Setting") {
        // 낮은 화면에서는 ‘각 번호 위치’가 탭 아래쪽에 가려진다. 설정 패널만 스크롤한다.
        const panel = $("sidebar"), box = panel.getBoundingClientRect();
        if (r.top < box.top || r.bottom > box.bottom) {
          panel.scrollTop += r.top - box.top - Math.max(8, (box.height - r.height) / 2);
          r = rectOfSpec(target);
        }
      }
      if (r) return r;
    }
    return rectOfSpec(step.sel);
  }
  // 단계 준비(prep) — 시김새 3단계처럼 '눌러야 하는 버튼'이 접힌 도구창 안에 있으면
  // 창을 먼저 열어 보여준다. 뭘 열었는지 기억해 뒀다가 endTour에서 원래 창으로 복원.
  // 문구 붙이기 — tour-text.js의 steps[id]에서 title·body를 가져온다. 파일이 빠졌거나
  // id가 어긋나면 제목 자리에 id가 그대로 보여 눈에 띄게 했다(조용히 사라지는 것보다 낫다).
  TOUR_STEPS.forEach(function (s) {
    const t = ((window.TOUR_TEXT && window.TOUR_TEXT.steps) || {})[s.id] || {};
    s.title = t.title || s.id;
    s.body = t.body || "";
    if (TOUR_DEMOS[s.id]) { s.demo = TOUR_DEMOS[s.id]; s.demoCaps = t.demo || []; }
  });
  // 단계 라벨(1-2 꼴) — ch가 바뀔 때 소번호가 1로 돌아간다. 배열 순서에서 한 번만 계산.
  // 건너뛴 단계도 번호를 유지한다(동적 재번호는 '아까 2-3이 지금은 2-2'가 되어 더 헷갈림).
  const TOUR_LABELS = (function () {
    const out = []; let prev = -1, minor = 0;
    TOUR_STEPS.forEach(function (s) {
      if (s.ch !== prev) { prev = s.ch; minor = 1; } else minor++;
      out.push((s.ch + 1) + "-" + minor);
    });
    return out;
  })();
  // ── 단계가 필요로 하는 화면(need) ──
  // 화면 상태는 셋으로 본다: 설정 패널(side) · 열린 도구창(win) · 율/시김새 보기(view).
  // 단계마다 need에 적힌 것만 열고 **나머지는 닫는다** — 앞 단계에서 연 창이 뒤 단계까지
  // 남아 있으면 지금 무엇을 가리키는지 흐려진다(2026-09-29 사용자 요청: "그 전이나 그 뒤에는
  // 닫힌 상태로"). 투어 전 상태는 tourSnap0에 떠 두었다가 endTour가 되돌린다.
  let tourSnap0 = null;
  function sidebarIsOpen() { return !document.body.classList.contains("sidebar-collapsed"); }
  function tourSnap() {
    const w = document.querySelector(".direct-win.win-open");
    return { side: sidebarIsOpen(), win: w ? w.id : null, view: palView };
  }
  function tourSetView(v) {
    if (!v || palView === v) return;
    const b = document.querySelector('.pal-view[data-view="' + v + '"]');
    if (b) b.click();
  }
  function tourApplySnap(sn) {
    if (sidebarIsOpen() !== sn.side) setSidebarOpen(sn.side, false);   // 기억(localStorage)은 안 건드린다
    const w = document.querySelector(".direct-win.win-open");
    if ((w ? w.id : null) !== sn.win) activateDirectPanel(sn.win);
    tourSetView(sn.view);
  }
  // need를 채운 상태 / 여는 버튼을 누르기 직전 상태(need에 없는 것만 닫고 있는 것은 그대로)
  function tourNeedSnap(need, cur) {
    need = need || {};
    return { side: !!need.side, win: need.win || null, view: need.view || cur.view };
  }
  function tourStageSnap(need, from) {
    need = need || {};
    return { side: need.side ? from.side : false, win: need.win ? from.win : null, view: from.view };
  }
  // from 상태에서 need로 가려면 무엇을 눌러야 하나(없으면 null = 이미 열려 있음).
  // 도구창 탭은 입력 도구 칸 안에 있어 칸이 접혀 있으면 안 보인다 — 그때는 패널 손잡이(#paletteToggle)부터.
  function tourOpenerFor(need, from) {
    if (!need) return null;
    if (need.side && !from.side) return "#sidebarOpen";
    if (need.win && from.win !== need.win) {
      const t = '.win-toggle[data-target="' + need.win + '"]';
      return rectOfSpec(t) ? t : "#paletteToggle";
    }
    if (need.view && from.view !== need.view) return '.pal-view[data-view="' + need.view + '"]';
    return null;
  }
  // 둘러보기에서만 탭을 바꾼다. 설정을 저장하지 않고, 종료할 때 탭과 스크롤을 복원한다.
  function tourSettingsTab(tab) {
    applyActiveTab(tab);
    $("sidebar").scrollTop = 0;
  }
  function tourApplyNeed(s) {
    tourApplySnap(tourNeedSnap(s.need, tourSnap()));
    const tabs = TOUR_BEAT_TAB[s.id];
    if (tabs) tourSettingsTab(tabs[TOUR_STEPS[tourIdx] === s ? tourBeat : 0]);
    if (s.prep) s.prep();
  }
  function stepAvailable(i) {
    const s = TOUR_STEPS[i];
    try { tourApplyNeed(s); } catch (_e) {}   // 대상 rect 재기 전에 — 닫힌 창이면 rect 0이라 건너뛰어버림
    return !(s.skipIf && s.skipIf()) && !!tourRect(s);
  }
  // 보조 하이라이트 링(step.also) — 컷아웃 구멍은 하나뿐이라, 본문이 가리키는 나머지
  // '실제 누를 버튼'들엔 살짝 테두리만 두른다(pointer-events 없음).
  // 링은 **단계가 바뀔 때만 새로 만들고** 같은 단계의 자리 다시 잡기(60ms 뒤·resize)에선
  // 그대로 둔 채 좌표만 옮긴다 — 매번 새로 만들면 나타나는 움직임이 두 번 재생된다.
  // 어떤 스펙에서 나온 링인지 el._spec에 적어 두고 다시 잴 때 그걸 본다.
  function buildTourRings(step) {
    document.querySelectorAll(".tour-ring").forEach(function (n) { n.remove(); });
    // 여는 버튼 링은 **맨 앞**에 둔다 — 두 박자 사이에 좌표표의 1번 자리를 지켜야 그 링이
    // 제자리에 머물고, 뒤에 나타나는 링들은 버튼 자리에서 자라 나온다(tourAnimateTo).
    const specs = [];
    const openEl = tourOpener && document.querySelector(tourOpener);
    if (openEl) {
      specs.push({ union: tourOpener, _opener: true,
        label: window.JGB_EDITOR_EN.text(/pal-view/.test(tourOpener) ? "눌러서 바꾸기" : "눌러서 열기"),
        labelPos: "below" });   // 옆에 두면 이웃 탭(곁줄·장단…)을 덮는다
    }
    (step.also || []).forEach(function (sel) {
      // **한 번에 한 곳만** 밝힌다(2026-09-30 사용자 지적: 여기저기 밝아 정신이 없다). 줄마다 강조가
      // 제 자리로 옮겨 가므로(TOUR_BEAT_SEL) 늘 떠 있는 보조 링은 군더더기다 — 이름표가 달린 링
      // (정간·대강·각처럼 링 자체가 설명인 것)만 남긴다. also 목록은 그대로 둬도 그려지지 않는다.
      if (!(sel && sel.label)) return;
      // 여는 버튼과 같은 것을 가리키는 보조 링은 겹쳐 그리지 않는다
      const one = typeof sel === "string" ? sel : (sel && sel.union);
      if (openEl && one && document.querySelector(one) === openEl) return;
      specs.push(sel);
    });
    specs.forEach(function (sel) {
      const d = document.createElement("div");
      // tone — 상자가 여럿일 때 색으로 갈라 준다(기본은 강조색). 정간·대강·각처럼 나란히
      // 놓이는 상자들이 한 색이면 이름표를 일일이 읽어야 한다.
      d.className = "tour-ring" + (sel && sel.tone ? " tone-" + sel.tone : "");
      // 이름표(label) — 상자가 무엇을 가리키는지 글로 붙인다. 겹치지 않게 자리를 고를 수 있다
      // (labelPos: "top" 기본 · "side"=오른쪽 바깥). 정간·대강처럼 상자가 포개질 때 쓴다.
      if (sel && sel.label) {
        const lab = document.createElement("span");
        lab.className = "tour-ring-lab" + (sel.labelPos === "side" ? " at-side"
          : sel.labelPos === "below" ? " at-below" : "");
        lab.textContent = sel.label;
        d.appendChild(lab);
      }
      d._spec = sel;
      d.style.display = "none";
      // 카드보다 '앞'에 끼워야(z 순서) 링이 말풍선 위로 그려지지 않는다
      $("tourLayer").insertBefore(d, $("tourCard"));
    });
  }
  // 지금 링들의 목표 자리 — 대상이 화면에 없으면(rect null) 그 링은 숨긴다.
  function tourRingTargets() {
    const out = [];
    document.querySelectorAll(".tour-ring").forEach(function (d) {
      // 첫 박자(아직 안 누름)엔 여는 버튼 링만 — 나머지는 열린 뒤에야 화면에 있다
      // 여는 버튼 링은 누른 뒤(.opened)엔 할 일을 다 했으므로 걷는다 — 열린 창 하나만 밝게
      const r = (tourOpenerStage && !d._spec._opener) || d.classList.contains("opened") ? null : rectOfSpec(d._spec);
      d.style.display = r ? "" : "none";
      const P = TOUR_RING_PAD;
      if (r) out.push({ el: d, g: { x: r.left - P, y: r.top - P, w: r.width + P * 2, h: r.height + P * 2 } });
    });
    return out;
  }
  // 둘러보기 본문 렌더 — \n마다 div, 줄 앞 "## " 소제목·"!! " 팁, **굵게**.
  // innerHTML 없이 노드로 조립(본문에 황{미는표}·< 같은 문자가 그대로 들어가도 안전).
  // 단계 카드와 완료 축하 카드가 함께 쓴다.
  function renderTourBody(el, body) {
    el.textContent = "";
    (body || "").split("\n").forEach(function (ln) {
      ln = ln.trim();
      if (!ln) return;
      const d = document.createElement("div");
      if (ln.slice(0, 3) === "## ") { d.className = "tour-sub"; ln = ln.slice(3); }
      else if (ln.slice(0, 3) === "!! ") { d.className = "tour-tip"; ln = ln.slice(3); }
      else if (/^•\s*/.test(ln)) { d.className = "tour-item"; ln = ln.replace(/^•\s*/, ""); }
      ln.split("**").forEach(function (seg, k) {
        if (!seg) return;
        if (k % 2) { const b = document.createElement("b"); b.textContent = seg; d.appendChild(b); }
        else d.appendChild(document.createTextNode(seg));
      });
      el.appendChild(d);
    });
  }
  // #tourSpot 마스크의 '밝은 구멍'(검은 사각형 = 그 자리 어둠을 뺌) — 개수만 맞춰 두고
  // 좌표는 매 프레임 applyTourGeom이 쓴다. 흰 배경 rect(마스크의 첫 자식)는 그대로 둔다.
  function buildSpotlight(holes) {
    const mask = document.getElementById("tourSpotMask");
    if (!mask) return;
    const have = mask.querySelectorAll(".tour-spot-hole");
    for (let k = holes.length; k < have.length; k++) have[k].remove();
    const NS = "http://www.w3.org/2000/svg";
    for (let k = have.length; k < holes.length; k++) {
      const rc = document.createElementNS(NS, "rect");
      rc.setAttribute("class", "tour-spot-hole");
      rc.setAttribute("rx", String(TOUR_RADIUS + TOUR_FEATHER)); rc.setAttribute("fill", "#000");
      rc.setAttribute("filter", "url(#tourSpotSoft)");
      mask.appendChild(rc);
    }
    const all = mask.querySelectorAll(".tour-spot-hole");
    // 흐린 가장자리가 대상 안쪽을 어둡게 먹지 않도록 흐림 폭만큼 넓혀 뚫는다
    const F = TOUR_FEATHER;
    holes.forEach(function (h, k) {
      all[k].setAttribute("x", h.x - F); all[k].setAttribute("y", h.y - F);
      all[k].setAttribute("width", Math.max(0, h.w + F * 2)); all[k].setAttribute("height", Math.max(0, h.h + F * 2));
    });
  }
  // ── 강조 상자 움직임 ──
  // 단계를 넘길 때 주 대상 테두리·보조 링·어둠 구멍이 **앞 단계 자리에서 새 자리로
  // 미끄러져** 간다(예전엔 순간이동이라 눈이 새 자리를 다시 찾아야 했다). 셋이 한 좌표표
  // (tourGeom: 0번 = 주 대상, 1번부터 = 보조 링)를 나눠 쓰고 한 박자에 같이 움직이므로
  // 어둠 구멍과 테두리가 어긋나지 않는다.
  //  · 앞 단계에 없던 링은 **앞 단계의 주 대상 자리에서 자라 나온다** — '방금 보던 곳에서
  //    여기로'가 눈에 보이게.
  //  · 도중에 다시 불리면(60ms 뒤 재측정·resize) 지금 그려진 자리에서 새 목표로 이어 간다.
  //  · 동작 줄이기(prefers-reduced-motion)를 켠 사람에겐 곧장 자리로 간다.
  //  · rAF가 안 도는 환경(백그라운드 탭·프리뷰)에서도 끝 자리는 setTimeout이 보장한다.
  let tourGeom = null, tourAnimId = 0;
  // 대상과 테두리 사이 여백 — 넉넉하면 상자가 대상보다 커 보여 지저분했다(2026-09-29).
  // 어둠 구멍도 이 테두리와 같은 사각형·같은 모서리(TOUR_RADIUS, CSS와 짝)로 뚫는다.
  const TOUR_HOLE_PAD = 3, TOUR_RING_PAD = 2, TOUR_RADIUS = 6;
  const TOUR_FEATHER = 3;   // 어둠 구멍 가장자리 흐림 폭(editor.html #tourSpotSoft와 짝)
  const TOUR_MOVE_MS = 460;
  function tourReduceMotion() {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_e) { return false; }
  }
  function tourEase(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function applyTourGeom(g, rings) {
    const hole = $("tourHole");
    hole.style.left = g[0].x + "px"; hole.style.top = g[0].y + "px";
    hole.style.width = g[0].w + "px"; hole.style.height = g[0].h + "px";
    rings.forEach(function (rg, k) {
      const q = g[k + 1], st = rg.el.style;
      st.left = q.x + "px"; st.top = q.y + "px"; st.width = q.w + "px"; st.height = q.h + "px";
    });
    buildSpotlight(g);
  }
  let tourXfading = false;
  function tourAnimateTo(target, rings, fresh) {
    const prev = tourGeom;
    // 교차 페이드 중에 같은 자리로 다시 불리면(60ms 뒤 재측정 등) 그대로 두어 끝까지 스며들게 한다
    if (tourXfading && prev && prev.length === target.length && prev.every(function (f, k) {
      const t = target[k];
      return Math.abs(f.x - t.x) + Math.abs(f.y - t.y) + Math.abs(f.w - t.w) + Math.abs(f.h - t.h) < 1;
    })) { applyTourGeom(target, rings); return true; }
    const id = ++tourAnimId;
    const from = target.map(function (t, k) {
      if (prev && prev[k] && !(fresh && k > 0)) return prev[k];
      // 새로 나타난 링: 앞 단계 주 대상 자리에서 출발. 첫 단계면 제자리(나타나기만 한다).
      return (prev && prev[0]) || t;
    });
    const same = from.every(function (f, k) {
      const t = target[k];
      return Math.abs(f.x - t.x) + Math.abs(f.y - t.y) + Math.abs(f.w - t.w) + Math.abs(f.h - t.h) < 1;
    });
    const finish = function () {
      if (id !== tourAnimId) return;
      tourGeom = target; applyTourGeom(target, rings);
    };
    if (same || tourReduceMotion() || !window.requestAnimationFrame) { finish(); return false; }
    // 크기가 크게 다른 곳으로 옮길 때(악보 전체 ↔ 작은 버튼)는 늘이고 줄이지 않고 **제자리에서
    // 교차로 스며든다** — 커다란 구멍이 확 쪼그라들거나 부풀면 눈이 흔들린다(2026-09-29 사용자 지적).
    const areaOf = function (g) { return Math.max(1, g.w * g.h); };
    const ratio = Math.max(areaOf(from[0]), areaOf(target[0])) / Math.min(areaOf(from[0]), areaOf(target[0]));
    if (prev && ratio > TOUR_XFADE_RATIO) { tourCrossfade(id, prev, target, rings); return true; }
    const t0 = performance.now();
    const cur = from.map(function (f) { return { x: f.x, y: f.y, w: f.w, h: f.h }; });
    tourGeom = cur;   // 도중에 다시 불리면 여기서 이어 간다
    const frame = function (now) {
      if (id !== tourAnimId) return;
      const p = Math.min(1, (now - t0) / TOUR_MOVE_MS), e = tourEase(p);
      target.forEach(function (t, k) {
        const f = from[k];
        cur[k].x = f.x + (t.x - f.x) * e; cur[k].y = f.y + (t.y - f.y) * e;
        cur[k].w = f.w + (t.w - f.w) * e; cur[k].h = f.h + (t.h - f.h) * e;
      });
      applyTourGeom(cur, rings);
      if (p < 1) requestAnimationFrame(frame); else finish();
    };
    applyTourGeom(cur, rings);
    requestAnimationFrame(frame);
    setTimeout(finish, TOUR_MOVE_MS + 120);
    return true;
  }
  const TOUR_XFADE_RATIO = 5, TOUR_XFADE_MS = 380;
  function tourCrossfade(id, prev, target, rings) {
    const mask = document.getElementById("tourSpotMask");
    const NS = "http://www.w3.org/2000/svg", F = TOUR_FEATHER;
    // 앞 자리의 구멍을 잠깐 남겨(유령) 흐려지게 하고, 새 자리의 구멍은 옅게 시작해 짙어진다
    const ghosts = prev.map(function (h) {
      const rc = document.createElementNS(NS, "rect");
      rc.setAttribute("class", "tour-spot-ghost");
      rc.setAttribute("x", h.x - F); rc.setAttribute("y", h.y - F);
      rc.setAttribute("width", Math.max(0, h.w + F * 2)); rc.setAttribute("height", Math.max(0, h.h + F * 2));
      rc.setAttribute("rx", String(TOUR_RADIUS + F)); rc.setAttribute("fill", "#000");
      rc.setAttribute("filter", "url(#tourSpotSoft)");
      if (mask) mask.appendChild(rc);
      return rc;
    });
    tourGeom = target; applyTourGeom(target, rings);
    const holes = mask ? mask.querySelectorAll(".tour-spot-hole") : [];
    const hole = $("tourHole");
    const setA = function (e) {
      ghosts.forEach(function (g) { g.setAttribute("fill-opacity", String(1 - e)); });
      holes.forEach(function (h) { h.setAttribute("fill-opacity", String(e)); });
      hole.style.opacity = String(e);
    };
    const done = function () {
      ghosts.forEach(function (g) { g.remove(); });
      holes.forEach(function (h) { h.removeAttribute("fill-opacity"); });
      hole.style.opacity = "";
      tourXfading = false;
    };
    tourXfading = true;
    setA(0);
    const t0 = performance.now();
    const step = function () {
      if (id !== tourAnimId) { done(); return; }
      const p = Math.min(1, (performance.now() - t0) / TOUR_XFADE_MS);
      setA(tourEase(p));
      if (p < 1) setTimeout(step, 16); else done();
    };
    setTimeout(step, 16);
  }
  // 도착 표시 — 상자가 제자리에 닿으면 테두리 바깥으로 빛이 한 번 번지고 사라진다.
  // 단계마다 한 번뿐이다(계속 깜빡이면 글을 읽는 눈을 뺏는다).
  function tourPing(delay) {
    const hole = $("tourHole");
    const my = tourIdx;
    setTimeout(function () {
      if (tourIdx !== my) return;
      hole.classList.remove("ping", "beacon"); void hole.offsetWidth; hole.classList.add("ping", "beacon");
    }, delay);
  }
  let tourPosStep = -1;
  // ── 휴대전화(좁은 창)의 둘러보기 (2026-10-12) ──
  // 폭 600px 이하에서는 카드가 작업 화면을 밀어 올리지 않고 그 위에 떠 있다 — 상단바·기능바가
  // 세 줄로 접혀 화면 절반을 먹는 데다 카드가 아래 띠를 또 차지하면 악보·팔레트가 한 뼘도 안
  // 남았다. 대신 비추는 자리의 가운데가 화면 아래쪽 절반에 있으면 카드를 위로 올린다.
  // 카드 자리가 레이아웃을 안 바꾸므로(밀어내기 없음) 재고 옮기는 일이 되먹임 없이 한 번에 끝난다.
  const TOUR_PHONE_MQ = "(max-width: 600px)";
  function tourPhone() {
    try { return window.matchMedia(TOUR_PHONE_MQ).matches; } catch (_e) { return false; }
  }
  function tourPhoneSide(r) {
    const card = $("tourCard");
    const floating = r && tourPhone();
    const top = floating && r.top > window.innerHeight - r.bottom;
    document.body.classList.toggle("tour-card-top", !!top);
    // 위·아래 중 넓은 쪽을 쓰되, 강조한 정간이나 설정 항목을 덮지 않는다.
    if (floating) {
      const room = (top ? r.top : window.innerHeight - r.bottom) - 18;
      card.style.setProperty("--tour-room", Math.max(220, room) + "px");
    } else card.style.removeProperty("--tour-room");
  }
  function positionTour() {
    if (tourIdx < 0) return;
    const step = TOUR_STEPS[tourIdx];
    const r = tourRect(step);
    if (!r) { endTour(); return; }
    tourPhoneSide(r);
    const fresh = tourPosStep !== tourIdx;
    if (fresh) { tourPosStep = tourIdx; buildTourRings(step); }
    const rings = tourRingTargets();
    const pad = TOUR_HOLE_PAD;
    const target = [{ x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 }]
      .concat(rings.map(function (rg) { return rg.g; }));
    // 작은 대상(버튼 하나)은 구멍만으론 눈에 덜 띈다 — 둘레로 잔잔한 물결(비콘)을 몇 번 띄운다
    $("tourHole").classList.toggle("small", target[0].w < 120 && target[0].h < 80);
    const moved = tourAnimateTo(target, rings, fresh);
    if (fresh) {
      // 링은 자라 나오는 동안 옅게 시작해 도착과 함께 또렷해진다(CSS .tour-ring.enter)
      rings.forEach(function (rg) {
        rg.el.classList.remove("enter"); void rg.el.offsetWidth; rg.el.classList.add("enter");
      });
      tourPing(moved ? TOUR_MOVE_MS - 60 : 120);
    }
  }
  // ── 박자(beat) — 한 단계 안에서 글을 한 줄씩 ──
  // 카드에 글이 한꺼번에 다 떠 있으면 '읽을 게 많다'로 보여 넘겨 버린다(2026-09-29 사용자 지적).
  // 글을 줄이는 대신 **한 번에 한 줄만 새로 보이게** 한다: [다음]은 먼저 이 단계의 다음 줄을
  // 펴고, 줄을 다 편 뒤에야 다음 단계로 간다. [이전]은 거꾸로 한 줄씩 접는다.
  //  · 한 박자 = 본문 한 줄. "## 소제목"은 바로 다음 줄과 한 박자로 묶는다.
  //  · 편 줄은 흐리게 남고(맥락) 지금 줄만 또렷하다.
  //  · TOUR_BEAT_SEL[id][박자] — 그 줄이 말하는 자리로 강조가 옮겨 간다(null이면 단계의 sel).
  //  · 본문을 누르면 남은 줄을 한 번에 편다(빨리 읽는 사람용).
  //  · 뒤로 돌아온 단계는 다 편 채로 보여 준다.
  const TOUR_BEAT_SEL = {
    Jeongganbo: [null, { union: ".tour-lane-mel" }, null],
    // 줄 차례 = 화면에서 놓인 차례(왼→오른쪽, 위→아래) — 강조가 앞뒤로 튀지 않게(2026-09-29).
    // 본문(tour-text.js)의 줄 차례를 바꾸면 여기도 함께 바꿀 것.
    ribbon: ["#paletteToggle", ".mouse-mode-tabs", ".ribbon-group:has(#gakInsertBtn)",
             ".ribbon-group:has(#rangeClearToggle)"],
    text: [null, null, null, "#sizePop"],
    sheet: [{ union: ".tour-lane-mel" }, { union: ".tour-lane-mel" }],
    listen: ["#cursorPlay", { union: "#tourFx .fx-sel" }, { union: "#tourFx .fx-sel" }, "#cursorPlay"],
    range: ["#cursorSelect", { union: "#tourFx .fx-sel" }, { union: "#tourFx .fx-sel" }, { union: "#tourFx .fx-sel" }],
    Setting: ["#sidebar .tabs", "#sidebar .dg-field", '#sidebar .tabpanel[data-tab="parts"]',
              { union: "#sidebar .field:has(#gakNumMode), #sidebar .field:has(#gakNumPos)" }],
    // 율명 네 줄은 모두 팔레트 — 예시는 카드의 무대가 보여 주므로 악보(첫 각)로 옮겨 가지 않는다
    yul: ["#paletteCol", "#melMarks", "#paletteCol", "#paletteCol"],
    ornPalette: [null, "#paletteCol .orn-instrument", "#paletteCol .sym-search", "#paletteCol .sym-category"],
    ornShortcut: [null, "#ornMapToggle", null],
    lyrics: [{ union: ".tour-lane-ly" }, { union: ".tour-lane-ly" }, "#lyricsArea"],
    jangdan: [{ union: ".tour-lane-jd" }, null],   // '장단 켜기'는 장단 줄이 생기는 자리(없으면 장단 창)
    play: ["#btnPlay", "#playPop", "#playPop"],
    files: ["#btnNewDoc", "#btnPrint", "#outPop", null],
    share: ["#btnPublish", "#btnPublish", "#btnBrowse"]
  };
  let tourBeat = 0, tourBeats = [];
  function buildTourBeats() {
    tourBeats = [];
    let pend = [];
    Array.from($("tourBody").children).forEach(function (d) {
      if (d.classList.contains("tour-sub")) { pend.push(d); return; }
      tourBeats.push(pend.concat([d])); pend = [];
    });
    if (pend.length) tourBeats.push(pend);
    const more = $("tourMore");
    if (more) more.remove();
    const m = document.createElement("button");
    m.type = "button"; m.id = "tourMore";
    m.addEventListener("click", function (e) { e.stopPropagation(); tourNextBeat(); });
    $("tourBody").after(m);
  }
  // ── 타자(한 글자씩) ──
  // 줄이 나타날 때 글자가 한 자씩 빠르게 쳐진다(2026-09-29 사용자 요청). 문장 끝(. ! ?)에서
  // 살짝 쉬어 한 줄 안에서도 문장 단위로 읽힌다. 줄이 차지할 높이는 미리 잡아 두어(min-height)
  // 치는 동안 아래 줄이 들썩이지 않는다. 치는 중에 [다음]을 누르면 그 줄을 한 번에 다 보인다.
  const TYPE_MS = 12, TYPE_SENT_PAUSE = 200;
  let tourTypeTok = 0, tourTyping = null;   // tourTyping = 끝내기 함수(치는 중일 때만)
  function tourTypeFinish() { if (tourTyping) tourTyping(); }
  function tourTypeLine(els) {
    tourTypeFinish();
    if (tourReduceMotion()) return;
    const my = ++tourTypeTok;
    const nodes = [];
    els.forEach(function (el) {
      el.style.minHeight = el.offsetHeight + "px";
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) { nodes.push({ n: n, full: Array.from(n.nodeValue), at: 0 }); n.nodeValue = ""; }
    });
    let ni = 0;
    const finish = function () {
      if (tourTypeTok === my) tourTypeTok++;
      nodes.forEach(function (x) { x.n.nodeValue = x.full.join(""); });
      els.forEach(function (el) { el.style.minHeight = ""; });
      tourTyping = null;
    };
    tourTyping = finish;
    const tick = function () {
      if (tourTypeTok !== my) return;
      while (ni < nodes.length && nodes[ni].at >= nodes[ni].full.length) ni++;
      if (ni >= nodes.length) { finish(); return; }
      const x = nodes[ni], ch = x.full[x.at++];
      x.n.nodeValue += ch;
      const nextCh = x.full[x.at];
      const sentEnd = /[.!?]/.test(ch) && (nextCh === undefined || nextCh === " ");
      setTimeout(tick, sentEnd ? TYPE_SENT_PAUSE : TYPE_MS);
    };
    setTimeout(tick, 60);
  }
  function showTourBeat(b, animate) {
    tourTypeFinish();
    const forward = b > tourBeat;
    tourBeat = Math.max(0, Math.min(b, tourBeats.length - 1));
    tourBeats.forEach(function (els, k) {
      els.forEach(function (d) {
        d.classList.toggle("tb-hide", k > tourBeat);
        d.classList.toggle("tb-past", k < tourBeat);
        d.classList.toggle("tb-cur", k === tourBeat);
        // 나타나기 애니메이션(fill both)이 opacity를 붙잡으므로 지금 줄이 아니면 떼어 흐려지게 한다
        if (k !== tourBeat) d.classList.remove("tb-in");
        else if (animate) { d.classList.remove("tb-in"); void d.offsetWidth; d.classList.add("tb-in"); }
      });
    });
    const left = tourBeats.length - 1 - tourBeat;
    const more = $("tourMore");
    if (more) {
      more.style.display = left > 0 ? "" : "none";
      more.textContent = window.JGB_LANG.text("다음 줄 ▸  ", "Next line ▸  ") + (tourBeat + 1) + " / " + tourBeats.length;
    }
    const i = tourIdx, n = TOUR_STEPS.length;
    if ($("tourProgressFill")) $("tourProgressFill").style.width =
      ((i + (tourBeat + 1) / Math.max(1, tourBeats.length)) / n * 100) + "%";
    $("tourNext").textContent = left ? "다음" : tourSingle ? "목록으로" : i === n - 1 ? "완료" : "다음";
    // 맨 앞의 [이전]은 장 고르기로 돌아간다(투어를 끝내지 않게)
    $("tourPrev").disabled = false;
    $("tourPrev").style.display = "";
    if (tourIdx >= 0) tourMenuSync();   // 이 줄에 딸린 팝업(재생 설정·출력)을 열거나 닫는다
    // 구간 예시가 그린 칸에 맞춰 강조 영역을 잰다.
    if (tourIdx >= 0) tourFxRun();
    if (animate && tourIdx >= 0) { positionTour(); tourPing(TOUR_MOVE_MS - 60); }
    if (animate && tourIdx >= 0) tourDemoSync(false);   // 무대도 이 줄의 장면으로
    const cur = tourBeats[tourBeat] && tourBeats[tourBeat][tourBeats[tourBeat].length - 1];
    if (cur && animate) {
      // 지금 줄이 카드 안에서 보이도록(카드만 스크롤 — 화면은 안 움직인다)
      const box = $("tourContent"), r = cur.getBoundingClientRect(), br = box.getBoundingClientRect();
      if (r.bottom > br.bottom - 8) box.scrollTop += r.bottom - br.bottom + 40;
    }
    // 새로 편 줄은 한 글자씩(앞으로 갈 때만 — 되돌아가거나 한꺼번에 펼 땐 곧장)
    if (animate && (forward || b === 0) && tourBeats[tourBeat] && !tourBeatAll) tourTypeLine(tourBeats[tourBeat]);
  }
  // ── 장 고르기(tourScope) ──
  // 모든 단계를 다 봐야 한다는 부담에 넘겨 버리는 것을 막으려고, 시작할 때 '정간보 편집기 사용 안내'로
  // 장을 고르게 한다(2026-09-29). 장을 고르면 그 장만 보고, 끝나면 이어 볼지·다른 장을 고를지·
  // 시작할지 묻는다. null = 전부 보기(예전 그대로). 이 두 화면(tourPanel)은 단계가 아니라서
  // tourIdx는 -1이고 강조 구멍 없이 어둠만 깔린다.
  let tourScope = null, tourPanel = null, tourSingle = false;
  function tourChText() { return (window.TOUR_TEXT && window.TOUR_TEXT.chooser) || {}; }
  function tourChRange(ch) {
    let first = -1, last = -1;
    TOUR_STEPS.forEach(function (st, k) { if (st.ch === ch) { if (first < 0) first = k; last = k; } });
    return { first: first, last: last };
  }
  function tourShowPanel(kind) {
    tourTypeFinish(); tourFxStop(); ++tourMenuTok; tourMenusClose();
    tourPanel = kind; tourSingle = false;
    tourIdx = -1;
    stopTourDemo();
    ++tourAnimId; tourGeom = null; tourPosStep = -1;
    tourOpener = null; tourOpenerStage = false;
    buildSpotlight([]);
    $("tourHole").style.display = "none";
    document.querySelectorAll(".tour-ring").forEach(function (n) { n.remove(); });
    tourApplySnap(tourNeedSnap(null, tourSnap()));   // 창·설정 패널은 닫아 둔다
    tourPhoneSide(null);   // 고르기·끝 화면은 늘 아래
    $("tourFig").style.display = "none";
    const more = $("tourMore"); if (more) more.style.display = "none";
    const card = $("tourCard");
    card.classList.add("tour-panel");
    card.classList.remove("swap-next", "swap-prev"); void card.offsetWidth; card.classList.add("swap-next");
    const T = tourChText(), body = $("tourBody");
    body.textContent = "";
    $("tourContent").scrollTop = 0;
    const opt = function (ch, onClick, extraCls) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "tour-opt" + (extraCls || "");
      const r = tourChRange(ch);
      b.innerHTML = '<span class="to-num"></span><span class="to-main"><b></b><small></small></span><span class="to-n"></span>';
      b.querySelector(".to-num").textContent = ch + 1;
      b.querySelector("b").textContent = TOUR_CHAPTERS[ch];
      b.querySelector("small").textContent = (T.desc || [])[ch] || "";
      b.querySelector(".to-n").textContent = (r.last - r.first + 1) + window.JGB_LANG.text("단계", " steps");
      // 본문(#tourBody) 클릭은 '남은 줄 다 펴기'라, 거기까지 올라가면 고른 장이 끝 줄에서 열린다
      b.addEventListener("click", function (e) { e.stopPropagation(); onClick(); });
      return b;
    };
    const sub = document.createElement("div"); sub.className = "tour-panel-sub";
    body.appendChild(sub);
    if (kind === "chooser") {
      $("tourStepNum").textContent = "둘러보기";
      $("tourTitle").textContent = T.title || "정간보 편집기 사용 안내";
      sub.textContent = T.sub || "";
      if (tourPhone() && T.mobileNote) {
        const note = document.createElement("div"); note.className = "tour-mobile-note";
        note.textContent = T.mobileNote;
        body.appendChild(note);
      }
      TOUR_CHAPTERS.forEach(function (_n, ch) {
        body.appendChild(opt(ch, function () { tourScope = ch; tourGo(tourChRange(ch).first, 1); }));
      });
      // 짧은 사용법은 장 전체를 순서대로 넘기지 않고도 다시 볼 수 있게 한다.
      const links = document.createElement("nav");
      links.className = "tour-shortcuts";
      links.setAttribute("aria-label", "기능별 바로 보기");
      (T.shortcuts || []).forEach(function ([id, label]) {
        const i = TOUR_STEPS.findIndex(st => st.id === id);
        if (i < 0) return;
        const btn = document.createElement("button");
        btn.type = "button"; btn.textContent = label;
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          tourScope = null; tourSingle = true;
          tourGo(i, 1);
          $("tourNext").focus({ preventScroll: true });
        });
        links.appendChild(btn);
      });
      if (links.childElementCount) body.appendChild(links);
      $("tourNext").textContent = T.all || "처음부터 전부 보기";
      $("tourPrev").style.display = "none";
      if ($("tourProgressFill")) $("tourProgressFill").style.width = "0%";
    } else if (kind === "done") {
      $("tourStepNum").textContent = "둘러보기";
      $("tourTitle").textContent = T.doneTitle || "둘러보기 완료";
      sub.textContent = T.doneSub || "";
      const again = document.createElement("button");
      again.type = "button"; again.className = "tour-opt tour-opt-plain";
      again.textContent = T.again || "다른 단계 선택";
      again.addEventListener("click", function (e) { e.stopPropagation(); tourShowPanel("chooser"); });
      body.appendChild(again);
      $("tourNext").textContent = T.done || "시작하기";
      $("tourPrev").style.display = ""; $("tourPrev").disabled = false;
      if ($("tourProgressFill")) $("tourProgressFill").style.width = "100%";
    } else {
      const ch = tourScope, name = TOUR_CHAPTERS[ch] || "";
      $("tourStepNum").textContent = (ch + 1) + " · " + name;
      $("tourTitle").textContent = (T.endTitle || "'{장}' 장을 다 보았습니다").replace("{장}", name);
      sub.textContent = T.endSub || "";
      if (ch + 1 < TOUR_CHAPTERS.length) {
        const nx = opt(ch + 1, function () { tourScope = ch + 1; tourGo(tourChRange(ch + 1).first, 1); });
        nx.querySelector(".to-n").textContent = (T.next || "이어서 보기") + " ▸";
        body.appendChild(nx);
      }
      const again = document.createElement("button");
      again.type = "button"; again.className = "tour-opt tour-opt-plain";
      again.textContent = T.again || "다른 단계 선택";
      again.addEventListener("click", function (e) { e.stopPropagation(); tourShowPanel("chooser"); });
      body.appendChild(again);
      $("tourNext").textContent = T.done || "시작하기";
      $("tourPrev").style.display = "";
      $("tourPrev").disabled = false;
    }
    document.querySelectorAll("#tourChips button").forEach(function (b, ci) {
      b.classList.toggle("on", kind === "end" && ci === tourScope);
    });
    const bar = $("tourChipBar");
    if (bar) bar.style.opacity = kind === "end" ? "" : "0";
    if (kind !== "chooser" && tourScope != null) moveTourChipBar(tourScope);
  }
  function tourLeavePanel() {
    tourPanel = null;
    $("tourCard").classList.remove("tour-panel");
    $("tourHole").style.display = "";
    const bar = $("tourChipBar"); if (bar) bar.style.opacity = "";
  }
  let tourBeatAll = false;   // 본문 클릭으로 남은 줄을 한꺼번에 펼 때(타자 없이)
  // ── 줄에 딸린 악보 위 연출(TOUR_BEAT_FX) ──
  // 글로는 방향이 안 보이는 줄이 있다 — '읽는 법'이 그렇다(2026-09-29 사용자 지적). 그 줄이
  // 떠 있는 동안 **진짜 악보 위에** 읽는 길을 그어 보인다: 빛 점이 첫 각(맨 오른쪽)의 정간을
  // 위에서 아래로 하나씩 지나며 가는 선과 번호(1·2·3…)를 남기고, 각 끝에서 왼쪽 각 맨 위로
  // 곡선을 그리며 건너가 절반쯤 더 내려간다. 다 돌면 잠깐 쉬었다 되풀이한다.
  // 칸 자리는 cellGeom(그려진 정간 좌표)을 화면 좌표로 옮겨 쓰므로 어떤 악보에서든 칸 위를 지난다.
  // 동작 줄이기면 다 그어진 길을 한 번에 보여 준다. 다른 줄·단계로 가면 걷힌다(tourFxStop).
  const TOUR_BEAT_FX = {
    Jeongganbo: { 2: tourReadPath },
    ornPalette: { 1: function () { tourFxInstList(); } },
    sheet: { 0: function () { tourFxInput(); }, 1: function () { tourFxUndo(); } },
    listen: { 1: tourFxRange, 2: tourFxRange },
    range: { 1: tourFxRange, 2: tourFxRange, 3: tourFxRange },
    copy: { 0: function () { tourFxCopy(); } }
  };
  let tourFxTok = 0;
  function tourFxStop() {
    ++tourFxTok;
    const o = $("tourFx"); if (o) o.remove();
    $("tourLayer").classList.remove("fx-on");
  }
  function tourFxRun() {
    tourFxStop();
    const st = TOUR_STEPS[tourIdx], fx = st && TOUR_BEAT_FX[st.id];
    if (fx && fx[tourBeat]) fx[tourBeat]();
  }
  function tourCellCenters(gi, maxN) {
    const row = cellGeom[gi]; if (!row) return [];
    const out = [];
    Object.keys(row).map(Number).sort(function (a, b) { return a - b; }).slice(0, maxN).forEach(function (ci) {
      const g = row[ci], svg = pageSvgs[g.page];
      if (!svg || !svg.getScreenCTM) return;
      const m = svg.getScreenCTM(); if (!m) return;
      const pt = svg.createSVGPoint();
      pt.x = g.x + g.w / 2; pt.y = g.y + g.h / 2;
      const a = pt.matrixTransform(m);
      pt.x = g.x + g.w; pt.y = g.y + g.h;
      const b = pt.matrixTransform(m);
      out.push({ x: a.x, y: a.y, hw: b.x - a.x, hh: b.y - a.y });
    });
    return out;
  }
  function tourReadPath() {
    const my = tourFxTok;
    const g0 = tourCellCenters(0, 99), g1 = tourCellCenters(1, 99);
    if (g0.length < 2) return;
    const g1Part = g1.slice(0, Math.max(2, Math.ceil(g1.length / 2)));
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.id = "tourFx"; svg.setAttribute("aria-hidden", "true");
    const mk = function (tag, cls) { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute("class", cls); svg.appendChild(e); return e; };
    const line = function (ps) { return "M" + ps.map(function (p) { return p.x + "," + p.y; }).join(" L"); };
    // 길은 세 토막 — 읽는 곳(각 안)은 실선, 다음 각으로 건너가는 곳은 옅은 점선
    // (줄 끝에서 다음 줄 첫머리로 돌아가는 것과 같은 '건너뜀'이라 읽는 선과 다르게 보여야 한다)
    const segA = mk("path", "fx-path"); segA.setAttribute("d", line(g0));
    const hasB = g1Part.length > 0;
    const jump = mk("path", "fx-jump"), segB = mk("path", "fx-path");
    if (hasB) {
      jump.setAttribute("d", line([g0[g0.length - 1], g1Part[0]]));
      segB.setAttribute("d", line(g1Part));
    }
    const pts = g0.concat(g1Part);
    const nums = pts.map(function (p, k) {
      const t = mk("text", "fx-num");
      t.setAttribute("x", p.x); t.setAttribute("y", p.y + 4); t.textContent = k + 1;
      return t;
    });
    const dot = mk("circle", "fx-dot"); dot.setAttribute("r", "6");
    $("tourLayer").insertBefore(svg, $("tourCard"));
    $("tourLayer").classList.add("fx-on");
    const LA = segA.getTotalLength(), LJ = hasB ? jump.getTotalLength() : 0, LB = hasB ? segB.getTotalLength() : 0;
    segA.style.strokeDasharray = LA; segB.style.strokeDasharray = LB || 1;
    // 번호가 켜지는 자리(길 위 누적 길이) — 각 안에선 칸 간격, 둘째 각은 건너뜀 뒤부터
    const at = [0];
    for (let k = 1; k < g0.length; k++) at.push(at[k - 1] + Math.hypot(g0[k].x - g0[k - 1].x, g0[k].y - g0[k - 1].y));
    if (hasB) {
      at.push(LA + LJ);
      for (let k = 1; k < g1Part.length; k++) at.push(at[at.length - 1] + Math.hypot(g1Part[k].x - g1Part[k - 1].x, g1Part[k].y - g1Part[k - 1].y));
    }
    const TOTAL = LA + LJ + LB;
    const show = function (len) {
      segA.style.strokeDashoffset = LA - Math.min(len, LA);
      jump.classList.toggle("on", hasB && len > LA);
      segB.style.strokeDashoffset = LB - Math.max(0, Math.min(len - LA - LJ, LB));
      let q;
      if (len <= LA || !hasB) q = segA.getPointAtLength(Math.min(len, LA));
      else if (len <= LA + LJ) q = jump.getPointAtLength(len - LA);
      else q = segB.getPointAtLength(Math.min(len - LA - LJ, LB));
      dot.setAttribute("cx", q.x); dot.setAttribute("cy", q.y);
      nums.forEach(function (n, k) { n.classList.toggle("on", at[k] <= len + 0.5); });
    };
    if (tourReduceMotion()) { show(TOTAL); dot.style.display = "none"; return; }
    // 시간표 — 칸마다 일정하게, 건너뜀만 빠르게(읽는 게 아니라 옮겨 가는 것이라)
    const PER = 170, JUMP_MS = 380;
    const tA = PER * (g0.length - 1), tB = PER * Math.max(0, g1Part.length - 1);
    const lenAt = function (ms) {
      if (ms <= tA) return LA * (ms / tA);
      if (!hasB) return LA;
      if (ms <= tA + JUMP_MS) { const u = (ms - tA) / JUMP_MS; return LA + LJ * (u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2); }
      return LA + LJ + LB * Math.min(1, (ms - tA - JUMP_MS) / (tB || 1));
    };
    const dur = tA + (hasB ? JUMP_MS + tB : 0);
    const loop = function () {
      if (tourFxTok !== my) return;
      svg.classList.remove("fade");
      const t0 = performance.now();
      const step = function () {
        if (tourFxTok !== my) return;
        const ms = performance.now() - t0;
        show(lenAt(Math.min(ms, dur)));
        if (ms < dur) setTimeout(step, 16);
        else setTimeout(function () {
          if (tourFxTok !== my) return;
          svg.classList.add("fade");
          setTimeout(function () { if (tourFxTok === my) { show(0); loop(); } }, 450);
        }, 1500);
      };
      step();
    };
    show(0);
    setTimeout(loop, 350);
  }
  // ── '악보' 단계의 세 장면 — 모두 **화면 위에 그리기만** 한다(문서는 한 글자도 안 바뀐다) ──
  // 가짜 율명은 칸 크기의 흰 바탕 위에 그려, 이미 적힌 내용이 있어도 겹쳐 보이지 않게 한다.
  // 선택 상자 색은 악보의 실제 구간 선택(파란 상자)과 같은 값이다.
  function tourFxMake() {
    const my = tourFxTok, NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.id = "tourFx"; svg.setAttribute("aria-hidden", "true");
    $("tourLayer").insertBefore(svg, $("tourCard"));
    $("tourLayer").classList.add("fx-on");
    const mk = function (tag, attrs, parent) {
      const e = document.createElementNS(NS, tag);
      Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
      (parent || svg).appendChild(e); return e;
    };
    return { my: my, svg: svg, mk: mk, alive: function () { return tourFxTok === my; } };
  }
  // 칸 위의 가짜 율명(한자) — show/hide로 켜고 끈다
  function tourFxNote(fx, c, ch) {
    const g = fx.mk("g", { "class": "fx-note" });
    fx.mk("rect", { x: c.x - c.hw + 1.5, y: c.y - c.hh + 1.5, width: c.hw * 2 - 3, height: c.hh * 2 - 3, fill: "#fff" }, g);
    const t = fx.mk("text", { x: c.x, y: c.y + c.hh * 0.36, "text-anchor": "middle" }, g);
    t.style.fontFamily = yulFam; t.style.fontSize = (c.hh * 2 * 0.62) + "px";
    t.textContent = ch;
    return g;
  }
  function tourFxBadge(fx, c, label) {
    const g = fx.mk("g", { "class": "fx-badge" });
    const w = 12 + label.length * 9, h = 24, x = c.x - c.hw - 10 - w, y = c.y - h / 2;
    fx.mk("rect", { x: x, y: y, width: w, height: h, rx: 5 }, g);
    fx.mk("text", { x: x + w / 2, y: y + 16, "text-anchor": "middle" }, g).textContent = label;
    return g;
  }
  function tourFxSelBox(fx, c) {
    return fx.mk("rect", { "class": "fx-sel", x: c.x - c.hw, y: c.y - c.hh, width: c.hw * 2, height: c.hh * 2 });
  }
  // 시간표 돌리기 — [ms, 할 일] 목록을 차례로, total ms 뒤 옅어졌다가 reset 후 되풀이
  function tourFxLoop(fx, steps, total, reset) {
    const run = function () {
      if (!fx.alive()) return;
      fx.svg.classList.remove("fade"); reset();
      steps.forEach(function (st) { setTimeout(function () { if (fx.alive()) st[1](); }, st[0]); });
      setTimeout(function () {
        if (!fx.alive()) return;
        fx.svg.classList.add("fade");
        setTimeout(run, 450);
      }, total);
    };
    if (tourReduceMotion()) { reset(); steps.forEach(function (st) { st[1](); }); return; }   // 끝난 모습만
    setTimeout(run, 250);
  }
  const fxOn = function (el, on) { el.classList.toggle("on", !!on); };
  // ① 정간 입력 — 칸을 누르면 입력 카드가 뜨고, 한글로 치면 한자 율명이 칸에 들어간다
  function tourFxInput() {
    const cs = tourCellCenters(0, 2); if (cs.length < 2) return;
    const fx = tourFxMake();
    const notes = [tourFxNote(fx, cs[0], "黃"), tourFxNote(fx, cs[1], "太")];
    const rip = fx.mk("circle", { "class": "fx-ripple", r: 4 });
    const card = fx.mk("g", { "class": "fx-card" });
    const cr = fx.mk("rect", { width: 70, height: 30, rx: 6 }, card);
    const ct = fx.mk("text", { }, card);
    const place = function (c) {
      rip.setAttribute("cx", c.x); rip.setAttribute("cy", c.y);
      const x = c.x - c.hw - 12 - 70, y = c.y - 15;
      cr.setAttribute("x", x); cr.setAttribute("y", y);
      ct.setAttribute("x", x + 10); ct.setAttribute("y", y + 20);
    };
    const click = function (c) { place(c); rip.classList.remove("go"); void rip.getBBox(); rip.classList.add("go"); };
    const typing = function (seq) { return seq.map(function (t, k) { return [k * 90, function () { ct.textContent = t; }]; }); };
    const at = function (base, list) { return list.map(function (st) { return [base + st[0], st[1]]; }); };
    tourFxLoop(fx, [].concat(
      [[0, function () { click(cs[0]); }], [250, function () { ct.textContent = ""; fxOn(card, true); }]],
      at(420, typing(["ㅎ", "화", "황"])),
      [[900, function () { fxOn(notes[0], true); fxOn(card, false); }]],
      [[1500, function () { click(cs[1]); }], [1750, function () { ct.textContent = ""; fxOn(card, true); }]],
      at(1920, typing(["ㅌ", "태"])),
      [[2320, function () { fxOn(notes[1], true); fxOn(card, false); }]]
    ), 3800, function () { notes.forEach(function (n) { fxOn(n, false); }); fxOn(card, false); });
  }
  // ② 구간 복사·붙여넣기 — 세 칸을 끌어 고르고 ⌘C, 다음 각 첫 칸을 골라 ⌘V
  function tourFxCopy() {
    const a = tourCellCenters(0, 3), b = tourCellCenters(1, 3); if (a.length < 3 || b.length < 3) return;
    const fx = tourFxMake();
    const src = [tourFxNote(fx, a[0], "黃"), tourFxNote(fx, a[1], "太"), tourFxNote(fx, a[2], "仲")];
    const dst = [tourFxNote(fx, b[0], "黃"), tourFxNote(fx, b[1], "太"), tourFxNote(fx, b[2], "仲")];
    const sel = tourFxSelBox(fx, a[0]), sel2 = tourFxSelBox(fx, b[0]);
    const kc = tourFxBadge(fx, a[1], "⌘C"), kv = tourFxBadge(fx, b[1], "⌘V");
    const grow = function (box, cs, n) {   // 선택 상자를 n칸까지 늘린다
      const top = cs[0].y - cs[0].hh, bot = cs[n - 1].y + cs[n - 1].hh;
      box.setAttribute("height", bot - top);
    };
    tourFxLoop(fx, [
      [0, function () { fxOn(sel, true); }],
      [250, function () { grow(sel, a, 2); }], [500, function () { grow(sel, a, 3); }],
      [950, function () { fxOn(kc, true); }],
      [1700, function () { fxOn(kc, false); fxOn(sel, false); fxOn(sel2, true); }],
      [2200, function () { fxOn(kv, true); }],
      [2450, function () { grow(sel2, b, 3); dst.forEach(function (n) { fxOn(n, true); }); }],
      [3300, function () { fxOn(kv, false); }]
    ], 4300, function () {
      src.forEach(function (n) { fxOn(n, true); }); dst.forEach(function (n) { fxOn(n, false); });
      grow(sel, a, 1); grow(sel2, b, 1); [sel, sel2, kc, kv].forEach(function (e) { fxOn(e, false); });
    });
  }
  // 선택·재생 예시는 화면 위에서만 진행한다. 실제 악보, 선택 범위, 오디오에는 손대지 않는다.
  function tourFxRange() {
    const play = TOUR_STEPS[tourIdx].id === "listen";
    const horizontal = !play && tourBeat === 1;
    const first = tourCellCenters(0, 4);
    // 첫 칸보다 한 칸 아래에서 시작해 중간 정간을 지정하는 모습을 보여 준다.
    const row = first.length > 3 ? 1 : 0;
    const cells = horizontal
      ? [first[row], tourCellCenters(1, 2)[row], tourCellCenters(2, 2)[row]]
          .filter(c => c && first[row] && Math.abs(c.y - first[row].y) < 1)
      : first.slice(row, row + 3);
    if (cells.length < 2) return;
    // 좁은 화면이나 악보 중간에서 시작해도 시연할 정간은 악보 영역 안에 보이게 한다.
    // 둘러보기를 닫을 때 원래 스크롤 위치로 돌아간다.
    const area = $("sheetArea"), bounds = area.getBoundingClientRect();
    const left = Math.min(...cells.map(c => c.x - c.hw)), right = Math.max(...cells.map(c => c.x + c.hw));
    const top = Math.min(...cells.map(c => c.y - c.hh)), bottom = Math.max(...cells.map(c => c.y + c.hh));
    const x0 = area.scrollLeft, y0 = area.scrollTop;
    if (left < bounds.left + 8 || right > bounds.right - 8)
      area.scrollLeft += (left + right - bounds.left - bounds.right) / 2;
    if (top < bounds.top + 8 || bottom > bounds.bottom - 8)
      area.scrollTop += (top + bottom - bounds.top - bounds.bottom) / 2;
    cells.forEach(c => { c.x += x0 - area.scrollLeft; c.y += y0 - area.scrollTop; });
    const fx = tourFxMake();
    const notes = cells.map((c, i) => tourFxNote(fx, c, "黃太仲"[i]));
    const boxes = cells.map(c => tourFxSelBox(fx, c));
    const last = cells.length - 1;
    const label = play ? window.JGB_EDITOR_EN.text(tourBeat === 1 ? "여기부터" : "구간 반복")
      : horizontal ? "Shift" : tourBeat === 2 ? "⌘ / Ctrl" : "Shift + ↑";
    const loop = play && tourBeat === 2;
    const anchor = horizontal ? last : play && !loop ? 0 : 1;
    const badge = tourFxBadge(fx, cells[anchor], label);
    const steps = [];
    const cursor = play ? tourFxSelBox(fx, cells[0]) : null;
    if (loop || !play) {
      boxes.forEach((box, i) => {
        if (loop) box.classList.add("fx-loop");
        steps.push([i * 240, () => fxOn(box, true)]);
      });
    }
    if (play) {
      // 한 번은 선택한 정간부터 내려가고, 반복은 마지막 정간에서 처음으로 돌아간다.
      cursor.classList.add("fx-playing");
      for (let i = 0; i < cells.length * (loop ? 2 : 1); i++) {
        const c = cells[i % cells.length];
        steps.push([(loop ? 850 : 200) + i * 490, () => {
          cursor.setAttribute("y", c.y - c.hh);
          fxOn(cursor, true);
        }]);
      }
    } else if (tourBeat === 2) {
      steps.push([1250, () => fxOn(boxes[1], false)]);
    } else if (tourBeat === 3) {
      steps.push([1250, () => notes.forEach((n, i) => { n.querySelector("text").textContent = "潢汰㳞"[i]; })]);
    }
    tourFxLoop(fx, steps, loop ? 4050 : 2750, () => {
      notes.forEach((n, i) => { n.querySelector("text").textContent = "黃太仲"[i]; fxOn(n, true); });
      boxes.forEach(b => fxOn(b, false));
      if (cursor) fxOn(cursor, false);
      fxOn(badge, true);
    });
  }
  // ③ 되돌리기 — 잘못 친 한 음이 ⌘Z로 사라지고 ⌘⇧Z로 돌아온다
  function tourFxUndo() {
    const cs = tourCellCenters(0, 4); if (cs.length < 4) return;
    const fx = tourFxMake();
    const base = [tourFxNote(fx, cs[0], "黃"), tourFxNote(fx, cs[1], "太"), tourFxNote(fx, cs[2], "仲")];
    const oops = tourFxNote(fx, cs[3], "林");
    const kz = tourFxBadge(fx, cs[3], "⌘Z"), ky = tourFxBadge(fx, cs[3], "⌘⇧Z");
    tourFxLoop(fx, [
      [150, function () { fxOn(oops, true); }],
      [1000, function () { fxOn(kz, true); }],
      [1250, function () { fxOn(oops, false); }],
      [1900, function () { fxOn(kz, false); }],
      [2300, function () { fxOn(ky, true); }],
      [2550, function () { fxOn(oops, true); }],
      [3200, function () { fxOn(ky, false); }]
    ], 3900, function () {
      base.forEach(function (n) { fxOn(n, true); }); fxOn(oops, false); fxOn(kz, false); fxOn(ky, false);
    });
  }
  // ── 줄에 딸린 팝업 메뉴(TOUR_BEAT_MENU) ──
  // 재생 설정·[출력]처럼 눌러야 뜨는 팝업은 그 줄이 말할 때 **버튼을 눌러 열어** 보인다
  // (2026-09-29 사용자 요청). 버튼을 먼저 비추고 → 눌리는 움직임 → 팝업이 열리고 → 강조가
  // 팝업으로 옮겨 간다. 그 줄을 벗어나면(다른 줄·단계·끝) 닫는다. 팝업은 둘러보기 안의 클릭엔
  // 안 닫히게 해 두었다(재생 설정·wireTopMenu의 바깥 클릭 처리).
  const TOUR_MENUS = {
    play: { btn: "#playSettingsToggle", pop: "#playPop" },
    out: { btn: "#outToggle", pop: "#outPop" },
    size: { btn: "#sizeToggle", pop: "#sizePop" }
  };
  const TOUR_BEAT_MENU = { play: { 1: "play", 2: "play" }, files: { 2: "out" }, text: { 3: "size" } };
  const TOUR_BEAT_TAB = { Setting: ["doc", "doc", "parts", "layout"] };
  let tourMenuTok = 0;
  function tourMenuOpen(name) { const m = TOUR_MENUS[name], p = m && document.querySelector(m.pop); return !!(p && p.classList.contains("on")); }
  function tourMenusClose(except) {
    Object.keys(TOUR_MENUS).forEach(function (k) {
      if (k === except || !tourMenuOpen(k)) return;
      if (k === "play") { setPlayPop(false); return; }
      document.querySelector(TOUR_MENUS[k].pop).classList.remove("on");
      document.querySelector(TOUR_MENUS[k].btn).classList.remove("on");
    });
  }
  // 이 줄에 필요한 팝업을 맞춘다 — 열어야 하면 true(그동안 강조는 버튼에 머문다)
  function tourTabSync(my) {
    const st = TOUR_STEPS[tourIdx], tab = st && TOUR_BEAT_TAB[st.id] && TOUR_BEAT_TAB[st.id][tourBeat];
    if (!tab) return false;
    const btn = document.querySelector('.tab[data-tab="' + tab + '"]');
    if (!btn || btn.classList.contains("active")) return false;
    $("sidebar").scrollTop = 0;
    // 탭 버튼이 아직 안 보이면(설정 패널이 '눌러서 열기' 연출 중이라 닫혀 있음) 비출 수가 없으니
    // 연출 없이 탭만 바꿔 둔다 — 패널이 열리면 그 탭으로 열린다.
    const br = btn.getBoundingClientRect();
    if (tourReduceMotion() || (!br.width && !br.height)) { tourSettingsTab(tab); return false; }
    tourOpener = '.tab[data-tab="' + tab + '"]'; tourOpenerStage = true;   // 먼저 탭 버튼을 비춘다
    setTimeout(function () {
      if (tourMenuTok !== my) return;
      btn.classList.remove("tour-press"); void btn.offsetWidth; btn.classList.add("tour-press");
      setTimeout(function () {
        if (tourMenuTok !== my) return;
        tourSettingsTab(tab);
        tourOpenerStage = false;
        positionTour(); tourPing(TOUR_MOVE_MS - 60);
        setTimeout(function () { if (tourMenuTok === my) positionTour(); }, 60);
      }, 180);
    }, TOUR_MOVE_MS + 250);
    return true;
  }
  function tourMenuSync() {
    const st = TOUR_STEPS[tourIdx], want = st && TOUR_BEAT_MENU[st.id] && TOUR_BEAT_MENU[st.id][tourBeat];
    const my = ++tourMenuTok;
    // 빠르게 다음/이전을 눌러 취소한 팝업·탭의 강조가 남지 않게 한다.
    if (tourOpener && (tourOpener.startsWith(".tab[") || Object.values(TOUR_MENUS).some(m => m.btn === tourOpener))) tourOpenerStage = false;
    if (tourTabSync(my)) return true;
    tourMenusClose(want);
    if (!want || tourMenuOpen(want)) return false;
    const m = TOUR_MENUS[want], btn = document.querySelector(m.btn);
    if (!btn) return false;
    if (tourReduceMotion()) { btn.click(); return false; }
    tourOpener = m.btn; tourOpenerStage = true;   // 첫 박자: 버튼을 비춘다(tourRect가 본다)
    setTimeout(function () {
      if (tourMenuTok !== my) return;
      btn.classList.remove("tour-press"); void btn.offsetWidth; btn.classList.add("tour-press");
      setTimeout(function () {
        if (tourMenuTok !== my) return;
        if (!tourMenuOpen(want)) btn.click();
        tourOpenerStage = false;
        positionTour(); tourPing(TOUR_MOVE_MS - 60);
        setTimeout(function () { if (tourMenuTok === my) positionTour(); }, 60);
      }, 180);
    }, TOUR_MOVE_MS + 350);
    return true;
  }
  // ④ 악기별 정렬 — 악기 칸 아래로 목록을 **그림으로** 펼쳐 차례로 훑는다(진짜 select를 열면
  // 브라우저마다 다르게 굴고, 고르면 문서의 악기 설정이 바뀐다 — 여기선 보여 주기만)
  function tourFxInstList() {
    const selEl = document.querySelector("#paletteCol .orn-instrument");
    if (!selEl) return;
    const r = selEl.getBoundingClientRect();
    if (!r.width) {   // 시김새 보기가 아직 열리는 중(눌러서 바꾸기)이면 칸이 보일 때까지 잠깐 기다린다
      const my = tourFxTok, tries = (tourFxInstList.tries = (tourFxInstList.tries || 0) + 1);
      if (tries < 12) setTimeout(function () { if (tourFxTok === my) tourFxInstList(); }, 250);
      return;
    }
    tourFxInstList.tries = 0;
    const opts = Array.from(selEl.options).map(function (o) { return o.textContent; });
    const fx = tourFxMake();
    const W = Math.max(r.width, 96), H = 26, x = r.left, y = r.bottom + 4;
    const box = fx.mk("g", { "class": "fx-list" });
    fx.mk("rect", { x: x, y: y, width: W, height: H * opts.length + 8, rx: 6, "class": "fx-list-bg" }, box);
    const hi = fx.mk("rect", { x: x + 4, y: y + 4, width: W - 8, height: H, rx: 4, "class": "fx-list-hi" }, box);
    opts.forEach(function (t, k) {
      fx.mk("text", { x: x + 12, y: y + 4 + H * k + 17 }, box).textContent = t;
    });
    const to = function (k) { hi.setAttribute("y", y + 4 + H * k); };
    const steps = [[0, function () { fxOn(box, true); to(0); }]];
    for (let k = 1; k < opts.length; k++) steps.push([300 + k * 330, (function (kk) { return function () { to(kk); }; })(k)]);
    tourFxLoop(fx, steps, 300 + opts.length * 330 + 900, function () { fxOn(box, false); to(0); });
  }
  function tourNextBeat() {
    if (!tourWorkspace) return;   // 투어가 끝난 뒤(걷히는 중)엔 아무것도 안 한다
    if (tourTyping) { tourTypeFinish(); return; }   // 치는 중이면 먼저 그 줄을 다 보인다
    if (tourPanel === "chooser") { tourScope = null; tourGo(0, 1); return; }
    if (tourPanel === "end" || tourPanel === "done") { track("tour_done"); endTour(); return; }
    if (tourBeat < tourBeats.length - 1) showTourBeat(tourBeat + 1, true);
    else if (tourSingle) tourShowPanel("chooser");
    else tourGo(tourIdx + 1, 1);
  }
  function tourPrevBeat() {
    if (!tourWorkspace || tourPanel === "chooser") return;
    if (tourPanel === "end") { tourGo(tourChRange(tourScope).last, -1); return; }
    if (tourPanel === "done") { tourGo(TOUR_STEPS.length - 1, -1); return; }
    if ((tourSingle || tourIdx === 0) && tourBeat === 0 && tourScope == null) { tourShowPanel("chooser"); return; }
    if (tourBeat > 0) showTourBeat(tourBeat - 1, true);
    else tourGo(tourIdx - 1, -1);
  }
  // 무대 재생기 — 단계가 바뀌거나 투어가 끝나면 tourDemoToken이 바뀌어 예약된 동작이 모두 멈춘다.
  let tourDemoToken = 0;
  function tourDemoEl() {
    let el = $("tourDemo");
    if (el) return el;
    el = document.createElement("div");
    el.id = "tourDemo";
    el.setAttribute("aria-hidden", "true");   // 같은 내용이 본문·정지 그림(fig)에 글로 있다
    el.innerHTML =
      '<div class="td-stage">' +
        '<div class="td-left">' +
          '<div class="td-field"><span class="td-lab"></span><span class="td-text"></span><i class="td-caret"></i></div>' +
          '<div class="td-act"></div>' +
        '</div>' +
        '<div class="td-arrow">→</div>' +
        '<div class="td-cell"><img alt=""><img alt=""><i class="td-cursor"></i></div>' +
      '</div>' +
      '<div class="td-foot"><div class="td-cap"></div><div class="td-dots"></div></div>';
    $("tourContent").insertBefore(el, $("tourContent").firstChild);
    return el;
  }
  function stopTourDemo() {
    ++tourDemoToken;
    const el = $("tourDemo");
    if (el) el.style.display = "none";
  }
  function playTourDemo(step, startAt, range) {
    const my = ++tourDemoToken;
    const demo = step.demo, frames = demo.frames, caps = step.demoCaps || [];
    const el = tourDemoEl();
    el.style.display = "";
    el.classList.remove("idle");
    const lo = range ? range[0] : 0, hi = range ? range[1] : frames.length - 1;
    const q = function (c) { return el.querySelector(c); };
    const field = q(".td-field"), textEl = q(".td-text"), act = q(".td-act");
    const imgs = el.querySelectorAll(".td-cell img"), cell = q(".td-cell"), capEl = q(".td-cap");
    q(".td-lab").textContent = demo.lab || "";
    field.style.display = demo.lab ? "" : "none";
    el.classList.toggle("no-field", !demo.lab);
    el.classList.toggle("tall", !!demo.tall);
    let chars = [], front = 0, k = 0;
    const later = function (ms, fn) { setTimeout(function () { if (tourDemoToken === my) fn(); }, ms); };
    const setText = function (arr) { chars = arr; textEl.textContent = arr.join(""); };
    const showImg = function (src, instant) {
      const back = imgs[1 - front];
      back.src = src;
      if (instant) back.style.transition = "none";
      back.classList.add("on"); imgs[front].classList.remove("on");
      if (instant) { void back.offsetWidth; back.style.transition = ""; }
      front = 1 - front;
    };
    const showCap = function (i) {
      capEl.classList.remove("in"); void capEl.offsetWidth;
      capEl.textContent = caps[i] || ""; capEl.classList.add("in");
    };
    // 점 — 장면 차례. 누르면 그 장면으로 건너뛴다(그 뒤로 다시 저절로 흐른다).
    const dots = q(".td-dots");
    dots.textContent = "";
    frames.forEach(function (_f, i) {
      const d = document.createElement("button");
      d.type = "button"; d.tabIndex = -1;
      d.addEventListener("click", function () { jump(i); });
      dots.appendChild(d);
    });
    const markDot = function (i) {
      dots.querySelectorAll("button").forEach(function (d, j) { d.classList.toggle("on", j === i); });
    };
    const HOLD = 1500, TYPE = 130, DEL = 55;
    // 한 장면 — 글자를 지우고(앞이 같은 만큼은 남긴다) 새로 쳐서 원하는 글자로 만든 뒤 그림을 바꾼다.
    const runFrame = function (i) {
      const f = frames[i];
      k = i; markDot(i); showCap(i);
      // 멈출 때(tourDemoHold) 이 장면을 다 된 모습으로 세우는 손잡이
      el._settle = function () {
        setText(Array.from(f.in || "")); field.classList.add("done"); act.textContent = "";
        if (!imgs[front].classList.contains("on") || imgs[front].getAttribute("src") !== f.img) showImg(f.img, true);
      };
      if (f.lab) q(".td-lab").textContent = f.lab;   // 장면마다 입력칸이 다를 때(빠르기 ↔ 각 이름)
      act.textContent = ""; field.classList.remove("done");
      const target = Array.from(f.in || "");
      const done = function () {
        field.classList.add("done");
        showImg(f.img);
        // 다음 장면 — 맞춘 범위 안에서만 돈다. 한 장면짜리 범위는 빈 칸에서 다시 친다(안 그러면 멈춰 보인다)
        later(HOLD + (i === hi ? 900 : 0), function () {
          if (lo === hi) setText([]);
          runFrame(i + 1 > hi ? lo : i + 1);
        });
      };
      if (f.chip || f.key) {
        // 누르는 장면 — 칩(또는 숫자 키)이 먼저 나타나고, 눌리면 글자가 한 번에 바뀐다
        const b = document.createElement("span");
        b.className = f.key ? "td-key" : "td-chip";
        if (f.chip && f.chip.sym && typeof symURL === "function" && symURL(f.chip.sym)) {
          const im = document.createElement("img"); im.src = symURL(f.chip.sym); im.alt = "";
          b.appendChild(im);
        }
        b.appendChild(document.createTextNode(f.key || f.chip.label));
        act.appendChild(b);
        if (f.key) {
          const hint = document.createElement("span"); hint.className = "td-plus"; hint.textContent = "+ 클릭";
          act.appendChild(hint);
        }
        later(420, function () { b.classList.add("press"); });
        if (f.key) later(520, function () { cell.classList.remove("click"); void cell.offsetWidth; cell.classList.add("click"); });
        later(f.key ? 900 : 640, function () { setText(target); done(); });
        return;
      }
      // 치는 장면
      let keep = 0;
      if (!f.fresh) while (keep < chars.length && keep < target.length && chars[keep] === target[keep]) keep++;
      const del = function () {
        if (chars.length > keep) { setText(chars.slice(0, -1)); later(DEL, del); return; }
        type();
      };
      const type = function () {
        if (chars.length < target.length) { setText(target.slice(0, chars.length + 1)); later(TYPE, type); return; }
        later(260, done);
      };
      later(chars.length > keep ? 250 : 120, del);
    };
    const jump = function (i) { if (tourDemoToken === my) playTourDemo(step, i, null); };
    // 시작 — 처음이면 빈 칸에서 친다(그림은 치고 나서 나타난다). 점을 눌러 건너뛴 경우엔
    // 바로 앞 장면의 글자·그림을 깔아 두고 그 장면을 친다 — 앞에서 이어지는 것처럼 보이게.
    const start = startAt != null ? startAt : lo;
    imgs.forEach(function (im) { im.classList.remove("on"); });
    if (start > 0) {
      const pf = frames[start - 1];
      setText(Array.from(pf.in || ""));
      showImg(pf.img, true);
    } else setText([]);
    runFrame(start);
  }
  // 줄이 바뀔 때 무대를 맞춘다 — 범위가 같으면 그대로 두어 장면이 끊기지 않게
  let tourDemoRangeKey = null;
  function tourDemoIdle(step, k) {
    ++tourDemoToken;
    const el = tourDemoEl(), f = step.demo.frames[k];
    el.style.display = ""; el.classList.add("idle");
    el.classList.toggle("tall", !!step.demo.tall);
    const lab = el.querySelector(".td-lab"); lab.textContent = f.lab || step.demo.lab || "";
    el.querySelector(".td-field").style.display = step.demo.lab ? "" : "none";
    el.classList.toggle("no-field", !step.demo.lab);
    el.querySelector(".td-text").textContent = f.in || "";
    el.querySelector(".td-act").textContent = "";
    el.querySelector(".td-cap").textContent = "";
    const imgs = el.querySelectorAll(".td-cell img");
    imgs[0].src = f.img; imgs[0].classList.add("on"); imgs[1].classList.remove("on");
    el.querySelectorAll(".td-dots button").forEach(function (d) { d.classList.remove("on"); });
  }
  function tourDemoSync(force) {
    const st = TOUR_STEPS[tourIdx];
    if (!st || !st.demo || tourReduceMotion()) return;
    const m = TOUR_DEMO_BEATS[st.id];
    if (!m) { if (force) { tourDemoRangeKey = "all"; playTourDemo(st); } return; }
    const r = m[tourBeat];
    if (r) {
      const key = tourIdx + ":" + r.join("-");
      if (!force && key === tourDemoRangeKey) return;
      tourDemoRangeKey = key; playTourDemo(st, null, r);
      return;
    }
    let seen = false;
    for (let k = 0; k < tourBeat; k++) if (m[k]) seen = true;
    if (seen && !force) {
      // 관련 없는 뒤 줄 — 방금 장면을 **다 된 모습으로** 세우고 멈춘다(치다 만 글자로 굳지 않게)
      ++tourDemoToken; tourDemoRangeKey = "hold";
      const el = $("tourDemo");
      if (el) { el.classList.remove("idle"); if (el._settle) el._settle(); }
      return;
    }
    // 관련 장면이 아직 안 나온 줄 — 첫 관련 범위의 첫 장면을 옅게 세워 둔다
    const firstK = Object.keys(m).map(Number).sort(function (a, b) { return a - b; })[0];
    tourDemoRangeKey = "idle"; tourDemoIdle(st, m[firstK][0]);
  }
  function tourGo(i, dir) {
    // 고른 장 밖으로 나가면: 앞쪽이면 장 고르기로, 뒤쪽이면 '장을 다 보았습니다'로
    if (tourScope != null) {
      const r = tourChRange(tourScope);
      if (i > r.last) { tourShowPanel("end"); return; }
      if (i < r.first) { tourShowPanel("chooser"); return; }
    }
    const wasPanel = !!tourPanel;
    if (tourPanel) tourLeavePanel();
    const from = tourSnap();   // 앞 단계가 남긴 화면 — 여는 버튼을 고르는 기준
    while (i >= 0 && i < TOUR_STEPS.length && !stepAvailable(i)) i += dir;
    if (i >= TOUR_STEPS.length) { tourShowPanel("done"); return; }   // 전부 다 보면 '다 보았습니다' 화면
    if (i < 0) { endTour(); return; }
    const tourDir = wasPanel ? dir : tourIdx < 0 ? 0 : (i >= tourIdx ? 1 : -1);
    tourIdx = i;
    $("tourFinale").style.display = "none";   // 뒤로 돌아오면 축하 카드 걷고 단계 카드로
    $("tourCard").style.display = "";
    $("tourHole").style.display = "";
    const s = TOUR_STEPS[i];
    // 번호는 '장-순번'(2-1) 고정식 — 장을 골라 보는 둘러보기라 전체 몇째보다 장 안의 자리가 맞다
    $("tourStepNum").textContent = TOUR_LABELS[i] + " · " + TOUR_CHAPTERS[s.ch];
    // 장 칩(현재 장 강조)·전체 진행 바
    document.querySelectorAll("#tourChips button").forEach(function (b, ci) {
      b.classList.toggle("on", ci === s.ch);
    });
    $("tourTitle").textContent = s.title;
    // 본문은 \n마다 줄(div) 하나 — 통짜 textContent + pre-line이 아니라 줄 단위 블록이라야
    // 긴 글머리표가 접힐 때 둘째 줄이 • 밑이 아니라 글자 밑에 맞는다(내어쓰기, CSS #tourBody div).
    // 미니 문법 셋: **굵게**(짝수 번째 ** 사이만 <b>), 줄 앞 "## "은 소제목(.tour-sub —
    // 한 단계 안에서 글머리표 묶음이 둘일 때 나눔), 줄 앞 "!! "은 팁(.tour-tip — 기능 안내가
    // 아니라 권장 사용법, 연한 강조 배경 상자). innerHTML 대신 노드 조립 —
    // 본문에 황{미는표}·< 같은 문자가 그대로 들어가 이스케이프 사고를 피하려고.
    tourTypeFinish(); tourFxStop(); ++tourMenuTok; tourMenusClose();
    renderTourBody($("tourBody"), s.body);
    $("tourContent").scrollTop = 0;
    // 박자 — 앞으로 오면 첫 줄부터, 뒤로 돌아오면 다 편 채로(positionTour 전에 정해야 강조 자리가 맞다)
    buildTourBeats();
    tourBeat = tourDir < 0 ? tourBeats.length - 1 : 0;
    // 예시 그림(fig 있는 단계만) — {t:입력, cap:설명, img:캡처 데이터 URL} 배열을
    // '입력 칩 ↓ 캡처 이미지 / 설명' 세로 묶음의 가로 그리드(.tf-grid)로 그린다.
    // positionTour보다 먼저 넣어야 카드 높이에 반영된다.
    const figEl = $("tourFig");
    figEl.textContent = "";
    if (s.fig) {
      const grid = document.createElement("div");
      grid.className = "tf-grid";
      s.fig.forEach(function (ex) {
        const item = document.createElement("div");
        const t = document.createElement("span"); t.className = "tf-in"; t.textContent = ex.t;
        const a = document.createElement("span"); a.className = "tf-arrow"; a.textContent = "↓";
        const im = document.createElement("img"); im.src = ex.img; im.alt = ex.t + window.JGB_LANG.text(" 입력 결과", " on the score");
        item.appendChild(t); item.appendChild(a); item.appendChild(im);
        if (ex.cap) {   // 캡션은 있을 때만 — 입력 칩만으로 설명이 끝나는 예시(장단 등)는 생략
          const c = document.createElement("span"); c.className = "tf-cap"; c.textContent = ex.cap;
          item.appendChild(c);
        }
        grid.appendChild(item);
      });
      figEl.appendChild(grid);
    }
    // 움직이는 예시가 있으면 정지 그림 대신 무대를 띄운다(동작 줄이기면 정지 그림 그대로)
    const demoOn = !!s.demo && !tourReduceMotion();
    figEl.style.display = s.fig && !demoOn ? "" : "none";
    tourDemoRangeKey = null;
    if (demoOn) { $("tourDemo") && ($("tourDemo").style.display = ""); } else stopTourDemo();
    $("tourPrev").style.display = "";
    showTourBeat(tourBeat, false);
    if (demoOn) tourDemoSync(true);   // 무대를 이 줄에 맞춰 세운다
    if (tourDir >= 0) tourTypeLine(tourBeats[0] || []);   // 들어오면 첫 줄부터 쳐진다
    // 글 갈아 끼우기 — 번호·제목·본문이 읽는 방향 쪽에서 살짝 밀려 들며 차례로 떠오른다
    // (다음 = 오른쪽에서, 이전 = 왼쪽에서). 첫 단계는 카드째 들어오므로(tour-enter) 건너뛴다.
    const card = $("tourCard");
    card.classList.remove("swap-next", "swap-prev");
    if (tourDir) { void card.offsetWidth; card.classList.add(tourDir > 0 ? "swap-next" : "swap-prev"); }
    moveTourChipBar(s.ch);
    // 두 박자 — 이 단계가 연 것이 '눌러야 열리는 것'이면 닫힌 채로 여는 버튼부터 비추고,
    // 도착한 뒤 버튼을 '눌러' 연다. stepAvailable이 대상을 재려고 이미 열어 두었으므로
    // 누르기 직전 상태(tourStageSnap)로 되돌려 놓고 시작한다.
    tourOpener = null; tourOpenerStage = false;
    if (s.need && !tourReduceMotion()) {
      const stage = tourStageSnap(s.need, from);
      tourApplySnap(stage);
      tourOpener = tourOpenerFor(s.need, stage);
      if (!tourOpener) { try { tourApplyNeed(s); } catch (_e) {} }
    }
    if (tourOpener) {
      tourOpenerStage = true;
      const mine = tourIdx;
      setTimeout(function () {
        if (tourIdx !== mine) return;
        const btn = document.querySelector(tourOpener);
        if (btn) { btn.classList.remove("tour-press"); void btn.offsetWidth; btn.classList.add("tour-press"); }
        setTimeout(function () {
          if (tourIdx !== mine) return;
          tourOpenerStage = false;
          try { tourApplyNeed(s); } catch (_e) {}
          positionTour();
          // 열린 뒤 나타난 링은 옅게 시작해 또렷해진다(첫 박자의 여는 버튼 링은 그대로)
          document.querySelectorAll(".tour-ring").forEach(function (d) {
            // 여는 버튼 링은 남기되 이름표는 걷는다 — 할 말을 다 했고, 열린 창·탭 위에 남으면 가린다
            if (d._spec._opener) { d.classList.add("opened"); positionTour(); return; }
            d.classList.remove("enter"); void d.offsetWidth; d.classList.add("enter");
          });
          tourPing(TOUR_MOVE_MS - 60);
          setTimeout(function () { if (tourIdx === mine) positionTour(); }, 60);
        }, 180);
      }, TOUR_MOVE_MS + 650);
    }
    positionTour();
    // prep이 방금 도구창을 열었다면 이 시점 레이아웃이 아직 낡았을 수 있다(특히 프리뷰
    // 환경) — 한 틱 뒤 같은 단계면 한 번 더 자리 잡기. rAF는 프리뷰에서 안 돌아 setTimeout.
    const my = tourIdx;
    setTimeout(function () { if (tourIdx === my) positionTour(); }, 60);
  }
  function startTour(onEnd) {
    if (listenSession) exitListenMode();
    if (tourWorkspace) return;
    // 겹침 방지 — 모달(z 500)들이 투어(z 800) 밑에 깔린 채 남지 않게 먼저 닫는다
    $("helpModal").style.display = "none";
    $("welcomeModal").style.display = "none";
    tourOnEnd = onEnd || null;
    tourWorkspace = {
      tab: document.querySelector("#sidebar .tab.active")?.dataset.tab,
      zoom: viewZoom, fit: viewFitMode, focus: document.activeElement, lastPanel: lastDirectPanel, lastInputPanel: lastInputPanel,
      scrolls: ["sheetArea", "paletteDockBody", "sidebar", "appRail", "melodyRibbon"].map(function (id) {
        const el = $(id); return el ? { el: el, left: el.scrollLeft, top: el.scrollTop } : null;
      }).filter(Boolean)
    };
    viewFitMode = null;
    document.body.classList.add("tour-active");
    // 휴대전화에선 150% 악보가 화면 밖으로 넘쳐 '악보' 단계에 흰 종이만 보였다 — 폭에 맞춘다(끝나면 되돌림)
    if (tourPhone()) fitZoom("width");
    track("tour_start");
    clearTimeout(tourHideTimer);
    tourIdx = -1; tourGeom = null; tourPosStep = -1;
    tourSnap0 = tourSnap();
    const layer = $("tourLayer");
    layer.classList.remove("tour-leave", "tour-enter");
    layer.style.display = "block";
    void layer.offsetWidth; layer.classList.add("tour-enter");   // 어둠이 내려앉고 카드가 들어온다
    tourScope = null;
    tourShowPanel("chooser");
    $("tourNext").focus({ preventScroll: true });
  }
  // 마지막 단계에서 '다음'(완료)을 누르면 — 건너뛰기가 아니라 끝까지 본 사람에게만 —
  // 축하 카드를 띄운다. 전체 어둡게(구멍 0개)·단계 카드 숨김·가운데 축하 카드.
  // 문구는 tour-text.js의 finale에서 고친다. '시작하기'가 endTour로 마무리(→ 첫 방문이면 마법사).
  function showTourFinale() {
    const t = (window.TOUR_TEXT && window.TOUR_TEXT.finale) || {};
    tourIdx = -1;   // 단계 밖 — resize 시 positionTour가 안 돌게(가드 tourIdx<0)
    buildSpotlight([]);
    document.querySelectorAll(".tour-ring").forEach(function (n) { n.remove(); });
    $("tourHole").style.display = "none";
    $("tourCard").style.display = "none";
    if ($("tourFinaleTitle")) $("tourFinaleTitle").textContent = t.title || "축하합니다!";
    renderTourBody($("tourFinaleBody"), t.body || "");
    if ($("tourFinaleBtn")) $("tourFinaleBtn").textContent = t.button || "시작하기";
    const fin = $("tourFinale");
    fin.style.display = "";
    // 팝인 애니메이션 재시작(같은 카드를 두 번 봐도 매번 튀어오르게)
    fin.classList.remove("pop"); void fin.offsetWidth; fin.classList.add("pop");
    track("tour_done");
  }
  function endTour() {
    // 건너뛰기·Escape·완료(축하 카드의 시작하기)·모두 이 경로 — onEnd(첫 방문이면 마법사)는 딱 한 번
    tourIdx = -1;
    if ($("tourFinale")) $("tourFinale").style.display = "none";
    $("tourCard").style.display = "";
    $("tourHole").style.display = "";
    // 투어 전 화면(설정 패널·도구창·팔레트 보기)으로 되돌린다(작업 공간 존중)
    tourOpener = null; tourOpenerStage = false;
    if (tourSnap0) { tourApplySnap(tourSnap0); tourSnap0 = null; }
    if (tourWorkspace?.tab) applyActiveTab(tourWorkspace.tab);
    // 끝낼 때도 뚝 끊지 않고 어둠·카드가 함께 걷힌다. 걷히는 동안은 포인터를 안 받아
    // (CSS .tour-leave) 바로 이어지는 새 문서 창을 누를 수 있다.
    ++tourAnimId; tourGeom = null; tourPosStep = -1;
    stopTourDemo();
    tourTypeFinish(); tourFxStop(); ++tourMenuTok; tourMenusClose();
    if (tourPanel) tourLeavePanel();
    tourScope = null;
    const layer = $("tourLayer");
    layer.classList.remove("tour-enter");
    const hideLayer = function () {
      layer.style.display = "none"; layer.classList.remove("tour-leave");
      document.querySelectorAll(".tour-ring").forEach(function (n) { n.remove(); });
    };
    clearTimeout(tourHideTimer);
    if (tourReduceMotion()) hideLayer();
    else { layer.classList.add("tour-leave"); tourHideTimer = setTimeout(hideLayer, 240); }
    document.body.classList.remove("tour-active", "tour-card-top");
    const workspace = tourWorkspace; tourWorkspace = null;
    if (workspace) {
      lastDirectPanel = workspace.lastPanel;
      lastInputPanel = workspace.lastInputPanel;
      viewZoom = workspace.zoom; viewFitMode = workspace.fit; applyZoom();
      workspace.scrolls.forEach(function (s) { s.el.scrollLeft = s.left; s.el.scrollTop = s.top; });
      if (workspace.focus && workspace.focus.isConnected) workspace.focus.focus({ preventScroll: true });
    }
    const cb = tourOnEnd; tourOnEnd = null;
    if (cb) cb();
  }
  $("tourNext").addEventListener("click", tourNextBeat);
  $("tourPrev").addEventListener("click", tourPrevBeat);
  // 본문을 누르면 남은 줄을 한 번에 편다
  $("tourBody").addEventListener("click", function () {
    if (tourIdx < 0) return;
    tourTypeFinish();
    if (tourBeat < tourBeats.length - 1) {
      tourBeatAll = true; showTourBeat(tourBeats.length - 1, true); tourBeatAll = false;
    }
  });
  // 장 칩 만들기(한 번) — 누르면 그 장의 첫 단계로 이동(사용 불가 단계면 tourGo가 앞으로 건너뜀)
  (function () {
    const wrap = $("tourChips");
    if (!wrap) return;
    TOUR_CHAPTERS.forEach(function (name, ci) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = (ci + 1) + " " + name;
      b.addEventListener("click", function () {
        const first = TOUR_STEPS.findIndex(function (s) { return s.ch === ci; });
        tourSingle = false;
        if (tourScope != null || tourPanel === "chooser") tourScope = ci;   // 장만 보는 중이면 그 장으로 갈아탄다
        if (first >= 0) tourGo(first, 1);
      });
      wrap.appendChild(b);
    });
    // 지금 장을 받치는 바탕 — 칩마다 바탕을 켜고 끄는 대신 한 조각이 옆 장으로 미끄러진다
    const bar = document.createElement("i");
    bar.id = "tourChipBar";
    wrap.appendChild(bar);
  })();
  function moveTourChipBar(ch) {
    const bar = $("tourChipBar"), b = document.querySelectorAll("#tourChips button")[ch];
    if (!bar || !b) return;
    const first = !bar.style.width;   // 처음 자리는 미끄러지지 않고 곧장 앉는다
    if (first) bar.style.transition = "none";
    bar.style.left = b.offsetLeft + "px";
    bar.style.width = b.offsetWidth + "px";
    if (first) { void bar.offsetWidth; bar.style.transition = ""; }
  }
  window.JGB_HELP_EN?.bind(TOUR_CHAPTERS, TOUR_STEPS, function () {
    if (tourPanel) tourShowPanel(tourPanel);
    else if (tourIdx >= 0) {
      const beat = tourBeat;
      tourGo(tourIdx, 1); tourTypeFinish(); showTourBeat(beat, false); tourDemoSync(true); positionTour();
    }
  });
  $("tourSkip").addEventListener("click", endTour);
  if ($("tourFinaleBtn")) $("tourFinaleBtn").addEventListener("click", endTour);   // 축하 카드 '시작하기'
  // 화살표로도 넘긴다(→ 다음 줄 · ← 이전 줄). 스페이스·엔터는 포커스가 가 있는 [다음] 버튼이 받는다.
  document.addEventListener("keydown", function (e) {
    if ((tourIdx < 0 && !tourPanel) || e.isComposing) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); tourNextBeat(); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); tourPrevBeat(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (tourIdx >= 0 || tourPanel) { endTour(); return; }
    if ($("helpModal").style.display !== "none") closeHelpModal();
  });
  window.addEventListener("resize", function () {
    if (tourIdx < 0) return;
    tourFxRun();   // 폭을 바꾸면 정간 좌표도 바뀐다
    positionTour(); moveTourChipBar(TOUR_STEPS[tourIdx].ch);
  });

  // -- 첫 방문 환영 카드 --
  function showWelcome() {
    $("welcomeModal").style.display = "flex";
    // 표시하는 순간 기록 — 어떤 버튼을 누르든, 새로고침하든 다시 뜨지 않는다
    try { localStorage.setItem(WELCOME_LS_KEY, "1"); } catch (e) {}
  }
  $("wcSkip").addEventListener("click", function () {
    $("welcomeModal").style.display = "none";
    openNewDocWizard(applyNewDocAnswers);
  });
  $("wcTour").addEventListener("click", function () {
    $("welcomeModal").style.display = "none";
    startTour(function () { openNewDocWizard(applyNewDocAnswers); });
  });
  $("wcHelp").addEventListener("click", function () {
    $("welcomeModal").style.display = "none";
    openHelpModal({ onClose: function () { openNewDocWizard(applyNewDocAnswers); } });
  });

  // ?first=1 — 온보딩(환영 카드 → 둘러보기)을 '처음 접속한 사람'처럼 다시 보기 위한 뒷문.
  // Cmd+Shift+R은 HTTP 캐시만 비우고 localStorage는 그대로 두므로 아무리 새로고침해도 첫 방문이
  // 될 수 없다(브라우저가 '지금 강력 새로고침'인지 JS에 알려주지도 않아 그 동작을 훅으로 잡을 수도
  // 없다). 진짜 첫 방문과 100% 같은 건 시크릿 창이고, 이건 '지금 창에서 빠르게 확인'용이다.
  //  · 보관(jgb_snapshots_v1)과 화면 설정(jgb_dark_v1·jgb_theme_v1·jgb_staff_v1·jgb_sidebar_v1)은
  //    **일부러 남긴다** —
  //    온보딩과 무관한데 지우면 남의 자료·설정이 날아간다. 그래서 localStorage.clear()를 쓰지 않는다.
  //  · 지금 편집 중인 곡(LS_KEY)은 지울 수밖에 없다(남아 있으면 restored라 환영 카드가 안 뜬다)
  //    → confirm()으로 한 번 묻는다.
  //  · 파라미터는 쓰자마자 주소에서 뗀다 — 안 그러면 이 주소를 북마크·공유해 두고 새로고침할
  //    때마다 작업이 날아간다.
  function consumeFirstVisitParam() {
    if (EMBED) return;
    let on = false;
    try { on = new URLSearchParams(location.search).has("first"); } catch (e) { return; }
    if (!on) return;
    try {
      const current = new URL(location.href);
      current.searchParams.delete("first");
      history.replaceState(history.state, "", current.href);
    } catch (e) {}
    if (!confirmEditor("첫 방문 안내를 다시 표시합니다.\n\n" +
                 "• 편집 중인 악보는 삭제됩니다.\n" +
                 "• 임시 저장본과 테마 설정은 유지됩니다.\n\n계속하시겠습니까?")) return;
    try {
      [LS_KEY, NEWDOC_PENDING_KEY, WELCOME_LS_KEY, "jgb_guide_seen_v1"]
        .forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
  }
  consumeFirstVisitParam();

  // 이전 작업 복구(localStorage) — 저장된 게 없어도(첫 방문) 입력 모드 힌트 문구는 채워야 한다
  let restored = false;
  try { const raw = localStorage.getItem(LS_KEY); if (raw) { applyState(JSON.parse(raw)); restored = true; } } catch (e) {}
  if (!restored) applyInputMode();
  // 주소에 악보가 실려 왔는가 — 링크(#s=) 또는 게시물(#v=·관리자 열기 #va=, js/cloud.js).
  // **해시를 떼기 전에** 봐 둬야 한다. 받은 악보가 실제로 화면에 들어오는 건 압축 풀이·서버
  // 응답을 기다리느라 한 박자 뒤인데, 그 사이에 아래 새 문서 마법사가 열리면 [만들기]를
  // 누르는 순간 applyNewDocAnswers가 방금 받은 악보의 제목·정간 수·각 수를 덮어쓴다.
  // 형식을 늘릴 땐 이 낱말도 함께 늘릴 것.
  // `#handoff`는 다른 페이지(오선보 입력)가 sessionStorage에 문서를 놓고 보낸 것이다(consumeDocHandoff).
  // 끼워 보기도 문서가 곧 실려 오므로 같은 갈래다.
  const incomingDoc = EMBED || location.hash === "#handoff" || /^#(s|va?)=/.test(location.hash);
  consumeShareHash(restored);
  consumeDocHandoff(restored);   // 링크(#s=…)로 받은 악보 열기 — 비동기, 작업 중이면 confirm 후 교체
  // 새 문서 마법사 결과 적용(방금 '새 문서'로 리로드된 직후 한 번) — 없으면 저장된 작업이
  // 아예 없는 첫 실행인지 보고, 맞으면 같은 마법사를 바로 띄운다(임시저장 물어볼 것도 없음).
  let newDocPending = null;
  try {
    const pendingRaw = localStorage.getItem(NEWDOC_PENDING_KEY);
    if (pendingRaw) { newDocPending = JSON.parse(pendingRaw); localStorage.removeItem(NEWDOC_PENDING_KEY); }
  } catch (e) {}
  // 진짜 첫 방문 판정 — 저장된 작업도, 환영 카드를 본 기록도, 옛 가이드 기록(jgb_guide_seen_v1,
  // 레거시 사용자 표식으로 읽기만 유지)도 전혀 없을 때만. 첫 방문이면 마법사 대신 환영 카드가 먼저.
  let firstVisit = false;
  try {
    firstVisit = !restored && !newDocPending
      && !localStorage.getItem(WELCOME_LS_KEY)
      && !localStorage.getItem("jgb_guide_seen_v1");
  } catch (e) {}
  // 저장된 작업이 없는 첫 화면은 **한 줄(8각)** 로 연다. 예전엔 페이지를 꽉 채워(20각·두 줄)
  // 시작했는데, 아직 아무것도 정하지 않은 사람에게 빈 격자가 두 줄이나 깔리면 '이걸 다 채워야
  // 하나' 싶어 부담스럽다. gakUserSet을 켜 두는 건 페이지 채움(capacity)이 이 값을 덮지 않게
  // 하려는 것 — 사용자가 총 각 수를 직접 적은 것과 같은 상태다.
  // 아래 마법사가 돌면 그쪽 답이 이 값을 덮는다(마법사도 기본 8각).
  // 주소·다른 페이지로 악보가 실려 오면(incomingDoc) 그 문서의 각 수를 그대로 둔다 — #handoff는
  // 위 consumeDocHandoff가 await 없이 곧장 들이므로, 여기서 8을 쓰면 방금 들인 각 수를 덮는다.
  if (!restored && !incomingDoc) { $("gakCount").value = 8; gakUserSet = true; }
  if (newDocPending) applyNewDocAnswers(newDocPending);
  else if (!restored && !firstVisit && !incomingDoc) openNewDocWizard(applyNewDocAnswers);

  buildPalette();
  buildJangdanPalette();
  buildJangdanPresetMenu();
  buildLyricSymPal();
  renderGakNameList();
  fillDaegangPreset();
  reconcileMelody();
  reconcileJangdan();
  reconcileLyrics();
  render();
  refreshEditorSlices();
  renderTextList();

  // 첫 방문이면 환영 카드 — 옛 "선율 가이드 자동 열기"를 대체(가이드는 ? 버튼으로 여전히 사용).
  // 둘러보기/도움말/바로 시작 중 무엇을 골라도 마지막엔 새 문서 마법사로 이어진다.
  // 악보를 받아 온 사람(공유 링크·게시물)에게는 환영 카드도 띄우지 않는다 — 어떤 선택을 해도
  // 새 문서 마법사로 수렴해 방금 받은 악보를 덮기 때문이다. 카드는 다음에 그냥 들어올 때 뜬다.
  if (firstVisit && !incomingDoc) showWelcome();
  if (EMBED) startEmbed();
  else window.JGB_LANG.onChange(updateViewMenu);
  // 이제 지금 모양이 다 섰다 — editor.html head가 감춰 둔 #appRow를 보인다(jgb-boot).
  document.documentElement.classList.remove("jgb-boot");
})();
