// 정간보 짜임 칸(JGB_MXL_OPTIONS_UI) — 한 각 마디 수 · 못갖춘마디 · 대강 · 장단 · 악기.
//
// 오선보 입력(staff-input.html)과 오선보 가져오기(staff-import.html)가 같은 칸을 쓴다.
// 문구·항목은 js/mxl-options.js(JGB_MXL_OPTIONS), 장단 목록은 js/jangdan-presets.js(JGB_JANGDAN),
// 대강 합 검사는 변환기(JGB_MXL_IMPORT_CORE.daegangCheck) — 여기서는 칸을 그리고 고른 값을 알릴 뿐이다.
//
//   const ui = JGB_MXL_OPTIONS_UI.build(box, "siJg", onChange)   // onChange(patch)
//   ui.sync({ info, daegang, time, unit, choice, beats, hasPickup, instruments })
(function (root) {
  "use strict";

  const O = root.JGB_MXL_OPTIONS;

  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }

  function field(cls, label, control, id) {
    const f = el("div", { class: cls + "-field", id: id + "Box" });
    f.appendChild(el("label", { class: cls + "-label", for: id }, label));
    f.appendChild(control);
    f.appendChild(el("p", { class: cls + "-hint", id: id + "Hint" }));
    return f;
  }

  function fillSelect(sel, items, value) {
    sel.textContent = "";
    items.forEach(function (it) {
      const o = el("option", { value: it.value }, it.label);
      if (it.disabled) o.disabled = true;
      sel.appendChild(o);
    });
    sel.value = value;
  }

  function core() { return root.JGB_MXL_IMPORT_CORE; }

  // 두 화면에서 항상 보이는 세 칸. 실제 마디 묶음은 변환 때와 같은 셈으로 정한다.
  function quickControls(p, onChange) {
    const wrap = document.getElementById(p + "Quick");
    function make(label, id) {
      const item = el("div", { class: "mxl-control" });
      const sel = el("select", { id });
      item.append(el("label", { for: id }, label), sel);
      wrap.appendChild(item);
      return sel;
    }
    const bar = make("한 마디", p + "Bar");
    const per = make("한 각", p + "PerGak");
    const unit = make("한 정간", p === "siFr" ? "siUnit" : p + "Unit");
    const count = el("input", { type: "number", min: "2", step: "1", inputmode: "numeric",
      id: p + "Count", "aria-label": "한 각의 대강 수", hidden: "" });
    per.after(count);
    let group;
    function reset(patch) { onChange(Object.assign({ jangdan: "", daegang: "" }, patch)); }
    bar.addEventListener("change", () => reset({ bar: bar.value, perGak: String(group.count) }));
    function setCount(value) { reset({ bar: "daegang", perGak: String(value) }); }
    per.addEventListener("change", () => {
      if (per.value !== "other") { setCount(per.value); return; }
      count.value = String(group.count);
      count.max = String(group.max);
      count.title = "2–" + group.max + "대강";
      count.hidden = false;
      per.hidden = true;
      count.focus();
      count.select();
    });
    function finish(cancel) {
      if (count.hidden) return;
      const apply = !cancel && count.value !== "" && count.checkValidity() && count.valueAsNumber !== group.count;
      count.hidden = true;
      per.hidden = false;
      per.value = String(group.count);
      if (apply) setCount(count.valueAsNumber);
    }
    count.addEventListener("blur", () => finish(false));
    count.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      if (e.key === "Enter" && !count.reportValidity()) return;
      finish(e.key === "Escape");
      (document.getElementById("siStaff") || per).focus({ preventScroll: true });
    });
    unit.addEventListener("change", () => {
      const patch = { unit: unit.value };
      if (group.bar === "custom") patch.bar = "daegang";
      reset(patch);
    });
    function sync(s) {
      const choice = s.choice || {};
      group = O.grouping(choice, s.info);
      const modes = [{ value: "daegang", label: "한 대강", disabled: group.max < 2 },
        { value: "gak", label: "한 각" }, { value: "half", label: "두 각", disabled: !group.half }];
      if (group.bar === "custom") modes.push({ value: "custom", label: "직접 설정" });
      fillSelect(bar, modes, group.bar);
      per.disabled = group.per <= 1;
      const items = per.disabled ? [{ value: group.per, label: group.per === 1 ? "1마디" : "½마디" }] :
        [...new Set([2, 3, 4, 6, group.count])].sort((a,b) => a-b).filter(n => n <= group.max)
          .map(n => ({ value: n, label: n + (group.bar === "custom" ? "마디" : "대강") }));
      if (!per.disabled && group.max >= 5) items.push({ value: "other", label: "직접 입력…" });
      fillSelect(per, items, String(group.per));
      const names = O.UNITS.map(it => ({ value: it.value, label: it.label.split(" ")[0] }));
      const suggested = names.find(it => it.value === s.info.suggestedBeatUnit);
      fillSelect(unit, [{ value: "", label: "자동 · " + suggested.label }].concat(names), choice.unit || "");
      unit.title = O.unitHint(s.time, s.unit);
      return group;
    }
    return { sync };
  }

  // cls = 페이지의 칸 클래스 머리('si-jg' · 'si'), p = id 머리
  function build(box, p, onChange, cls) {
    const c = cls || "si-jg";
    const ids = { pick: p + "Pickup", dg: p + "Daegang", jd: p + "Jangdan", inst: p + "Inst" };
    const $ = function (id) { return document.getElementById(id); };
    const quick = quickControls(p, onChange);
    box.appendChild(field(c, O.LABELS.pickup, el("select", { id: ids.pick }), ids.pick));
    box.appendChild(field(c, O.LABELS.daegang, el("input", { id: ids.dg, type: "text", inputmode: "numeric",
      autocomplete: "off", spellcheck: "false" }), ids.dg));
    box.appendChild(field(c, O.LABELS.jangdan, el("select", { id: ids.jd }), ids.jd));
    box.appendChild(field(c, O.LABELS.instrument, el("select", { id: ids.inst }), ids.inst));
    let jdItems = [], beats = 0, group, pattern;

    // 수동 분절을 고르면 마디선 자동 대응과 충돌하지 않도록 구분한다.
    function setPattern(text, patch) {
      let bar = group.bar;
      if (group.per > 1) {
        if (!text || (group.bar === "daegang" && text === pattern)) bar = "daegang";
        else bar = "custom";
      }
      onChange(Object.assign({ bar, perGak: String(group.count), daegang: bar === "daegang" ? "" : text }, patch));
    }
    $(ids.pick).addEventListener("change", function () { onChange({ pickupMode: this.value }); });
    $(ids.dg).addEventListener("change", function () { setPattern(this.value.trim().slice(0, 80), { jangdan: "" }); });
    $(ids.dg).addEventListener("keydown", function (e) { if (e.key === "Enter") this.blur(); });
    $(ids.dg).addEventListener("input", function () { warnDaegang(this.value); });
    $(ids.jd).addEventListener("change", function () {
      const v = this.value, it = jdItems.find(function (x) { return x.value === v; });
      if (it) setPattern(it.daegang, { jangdan: v });
      else onChange({ jangdan: "" });
    });
    $(ids.inst).addEventListener("change", function () { onChange({ instrument: this.value }); });

    function warnDaegang(text) {
      const k = core().daegangCheck(text, beats);
      const h = $(ids.dg + "Hint");
      h.textContent = k.ok ? O.DAEGANG_HINT : "합이 " + k.sum + "입니다 — 한 각 " + beats + "정간과 같아야 적용됩니다.";
      h.classList.toggle("warn", !k.ok);
    }

    function syncJangdan(choice) {
      jdItems = O.jangdanItems(beats, root.JGB_JANGDAN);
      const none = { value: "", label: jdItems.length ? "없음" : "없음 — " + beats + "정간 장단이 목록에 없습니다" };
      const has = jdItems.some(function (x) { return x.value === choice.jangdan; });
      fillSelect($(ids.jd), [none].concat(jdItems), has ? choice.jangdan : "");
      $(ids.jd + "Hint").textContent = "정간 수가 같은 장단만 보입니다. 고르면 대강도 함께 채웁니다.";
    }

    function syncInstruments(list, value) {
      $(ids.inst + "Box").hidden = !list || !list.length;
      if (!list || !list.length) return;
      const items = [{ value: O.INSTRUMENT_ALL, label: "정하지 않음" }].concat(list.map(function (n) { return { value: n, label: n }; }));
      fillSelect($(ids.inst), items, list.indexOf(value) >= 0 ? value : O.INSTRUMENT_ALL);
      $(ids.inst + "Hint").textContent = "편집기의 악기 칸과 같습니다. 시김새 팔레트의 차례가 이 악기를 따릅니다.";
    }

    function sync(s) {
      const ch = s.choice || {};
      beats = s.beats;
      group = quick.sync(s);
      pattern = s.daegang || "";
      $(ids.pick + "Box").hidden = !s.hasPickup;
      fillSelect($(ids.pick), O.PICKUP, ch.pickupMode === "pad" ? "pad" : "short");
      $(ids.pick + "Hint").textContent = O.PICKUP_HINT[ch.pickupMode === "pad" ? "pad" : "short"];
      const dg = $(ids.dg);
      if (document.activeElement !== dg) dg.value = ch.daegang || "";
      dg.placeholder = group.bar === "daegang" ? pattern : core().DAEGANG_PRESET[beats] || "없음";
      warnDaegang(dg.value);
      syncJangdan(ch);
      syncInstruments(s.instruments, ch.instrument);
    }

    return { sync: sync };
  }

  root.JGB_MXL_OPTIONS_UI = { build: build };
})(typeof window !== "undefined" ? window : globalThis);
