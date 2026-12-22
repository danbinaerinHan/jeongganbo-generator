// Romanized controls insert the original Korean tokens via the editor's usual click handlers.
(() => {
  "use strict";
  const lang = window.JGB_LANG;
  const pitch = {황:"Hwang",대:"Dae",태:"Tae",협:"Hyeop",고:"Go",중:"Jung",유:"Yu",임:"Im",이:"I",남:"Nam",무:"Mu",응:"Eung"};
  const names = {
    미는표:"Push", 흘림표:"Slide down", 겹흘림표:"Double slide", 농음표:"Vibrato", 풀어내림표:"Pureonaerim", 떠이어표:"Tteoieo",
    싸랭:"Ssaraeng", 슬기둥1:"Seulgidung 1", 슬기둥2:"Seulgidung 2", 슬기둥3:"Seulgidung 3", 전성:"Jeonseong",
    자출:"Jachul", 잉어질표:"Ingeojil", 루러표:"Rureo", 시루표:"Siru", 낮게:"Lower", 서침표:"Seochim",
    안칭:"Anching", 채굴림:"Chaegullim", 나니나:"Nanina", 나느나:"Naneuna", 니레:"Nire", 니라:"Nira", 니로:"Niro",
    노네:"No-ne", 너녜:"Neonye", 노니로:"Noniro", 노리노:"Norino", 네로네:"Nerone", 느네느:"Neuneneu",
    나니로:"Naniro", 느니라:"Neunira", 느로니르:"Neuronireu", 느니르:"Neunireu", 니루니:"Niruni", 나니르노니르:"Nanireunonireu",
    끊는표:"Staccato", 특강표:"Accent", 늘임표:"Fermata", 덧길이표:"Double length", 반길이표:"Half length",
    뜰:"Tteul", 모지:"Thumb", 노:"No", 니:"Ni", 로:"Ro", 리:"Ri", 니나:"Nina", 느나:"Neuna", 노라:"Nora", 느니:"Neuni",
    노라느니:"Noraneuni", 니레나:"Nirena", 네로나:"Nerona", 니로나:"Nirona", 니느라니:"Nineurani", 느나니나:"Neunanina",
    느나르나니:"Neunareunani", 요성표:"Yoseong", 겹요성표:"Double yoseong", 같은음표:"Same pitch", 퇴성:"Toeseong", 추성:"Chuseong",
    본래속도로:"A tempo", 점점느리게:"Slow down", 점점속하게:"Speed up", 조금느리게:"Slower", 조금속하게:"Faster",
    가로표:"Horizontal", 세로표:"Vertical", 장지:"Middle finger", 튕김:"Twinggim", 연튕김:"Yeontwinggim", 압성:"Apseong",
    덩:"Deong", 작은덩:"Soft deong", 기덕:"Gideok", 궁:"Gung", 덕:"Deok", 다:"Da", 더러러러:"Deoreoreoreo",
    겹늘임표:"Long fermata", "길이표·점위":"Upper dot", "길이표·점아래":"Lower dot", 반복표:"Repeat"
  };
  const aliases = {
    미는표:"mineun pyo mineunpyo push up", 흘림표:"heullim pyo heullimpyo slide down", 농음표:"nongeum pyo",
    떠이어표:"tteoieopyo tteoieo pyo roll grace", 잉어질표:"ingeojilpyo", 루러표:"rureopyo luleo",
    노네:"none no ne", 모지:"moji", 장지:"jangji", 끊는표:"kkeunneunpyo", 늘임표:"neulimpyo hold",
    덧길이표:"deotgiri", 반길이표:"bangiri", 본래속도로:"original tempo", 점점느리게:"ritardando", 점점속하게:"accelerando"
  };
  const display = ko => names[ko] || ko;
  const search = ch => [display(ch.ko), aliases[ch.ko] || "", ch.id.replace(/-/g," ")].join(" ");
  const registers = ["−2","−1","Mid","+1","+2"];
  let octave = 0;
  function registerBar(wrap) {
    const row = document.createElement("div");
    row.className = "pitch-register"; row.dataset.notation = "";
    row.setAttribute("role","group"); row.setAttribute("aria-label","Pitch register");
    const title = document.createElement("b");
    title.textContent = "Octave";
    row.append(title);
    registers.forEach((text,i) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.textContent = text; btn.dataset.octave = i-2;
      btn.setAttribute("aria-pressed",String(octave === i-2));
      btn.title = ["Habae · 하배","Bae · 배","Middle · 중성","Cheong · 청","Jungcheong · 중청"][i];
      btn.addEventListener("mousedown",event => event.preventDefault());
      btn.addEventListener("click",()=>{
        octave = i-2;
        for (const b of row.querySelectorAll("button")) b.setAttribute("aria-pressed",String(+b.dataset.octave === octave));
        for (const r of wrap.querySelectorAll(".pitch-row")) r.classList.toggle("shown",+r.dataset.octave === octave);
      });
      row.append(btn);
    });
    wrap.append(row);
  }
  function registerRow(row, oct) {
    row.classList.add("pitch-row"); row.dataset.octave = oct;
    row.classList.toggle("shown",oct === octave);
  }
  function identify(el,ko,en,token) {
    el.dataset.notation = "";
    el.dataset.koTitle = el.title;
    el.dataset.enTitle = en+" · "+ko+"\n→ "+token;
    el.dataset.koAria = el.getAttribute("aria-label") || "";
    el.dataset.enAria = en+" · "+ko;
    relabel(el);
  }
  function relabel(el) {
    el.title = lang.text(el.dataset.koTitle,el.dataset.enTitle);
    const label = lang.text(el.dataset.koAria,el.dataset.enAria);
    if (label) el.setAttribute("aria-label", label);
    else el.removeAttribute("aria-label");
  }
  function caption(el, text) {
    const em = document.createElement("span");
    em.className = "palette-en"; em.lang = "en"; em.textContent = text;
    el.append(em);
  }
  function note(el, base, oct, token) {
    const key = pitch[base];
    const en = key + (oct ? (oct > 0 ? " +" : " ") + oct : "");
    identify(el,token,en,token);
    caption(el,oct === -3 ? key+" −3" : key);
  }
  function symbol(el,ch,token) {
    const en = display(ch.ko);
    if (en === ch.ko) return;
    identify(el,ch.ko,en,token);
    caption(el,en);
  }
  function shortcut(option,ko) {
    option.dataset.notation = "";
    option.dataset.ornament = ko;
    option.textContent = lang.en && display(ko)!==ko ? display(ko)+" · "+ko : ko;
  }
  window.JGB_PAL_EN = {registerBar,registerRow,note,symbol,search,shortcut,display};
  lang.onChange(()=>{
    document.querySelectorAll("[data-en-aria]").forEach(relabel);
    document.querySelectorAll("option[data-ornament]").forEach(el=>shortcut(el,el.dataset.ornament));
  });
})();
