// 오선보 입력 — [마디 수] 칸(JGB_SI_BARS). 셈은 js/staff-input-measures.js(JGB_SI_MEASURES)가 한다.
//
//   · 마디 수 — 개수를 정하는 값이라 Enter 또는 포커스를 옮길 때 적는다(편집기 wireConfirm과 같은 규칙: 치는 도중의
//     '1'이 곧장 적용되면 악보가 한 마디로 줄었다 늘었다 한다). 입력 중인 수는 적용하지 않는다.
//   · 못갖춘마디는 두지 않는다(2026-12-13 사용자 확정) — 마디는 모두 박자표 길이다.
(function (root) {
  "use strict";

  const MS = root.JGB_SI_MEASURES;

  // ctx = { $, get(): 지금 상태, dispatch(next), focus() }
  function wire(ctx) {
    const bars = ctx.$("siBars");
    function applyCount() {
      if (Number(bars.value) !== MS.shownCount(ctx.get())) ctx.dispatch(MS.setMeasureCount(ctx.get(), bars.value));
      bars.value = String(MS.shownCount(ctx.get()));
    }
    bars.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      applyCount();
      ctx.focus();
    });
    bars.addEventListener("change", applyCount);

    function sync(st) {
      if (document.activeElement !== bars) bars.value = String(MS.shownCount(st));
    }
    return { sync: sync };
  }

  root.JGB_SI_BARS = { wire: wire };
})(typeof window !== "undefined" ? window : globalThis);
