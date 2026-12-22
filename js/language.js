// UI language is a viewer preference. Score text, document fields and source keys stay Korean.
(function () {
  "use strict";
  const root = document.documentElement;
  const key = "umulsai.language";
  const valid = value => value === "ko" || value === "en";
  const requested = () => new URLSearchParams(location.search).get("lang");
  function preferred() {
    if (valid(requested())) return requested();
    try { return localStorage.getItem(key) === "en" ? "en" : "ko"; } catch { return "ko"; }
  }
  let lang = root.lang = preferred();
  const text = (ko, en) => lang === "en" ? en : ko;

  // Display names of the catalog, never a transliteration pass over user content.
  const names = {
    가야금:"Gayageum", 거문고:"Geomungo", 해금:"Haegeum", 아쟁:"Ajaeng", 양금:"Yanggeum",
    편종:"Pyeonjong", 편경:"Pyeongyeong", 방향:"Banghyang", 태평소:"Taepyeongso",
    대금:"Daegeum", 피리:"Piri", 단소:"Danso", 소금:"Sogeum", 장구:"Janggu", 좌고:"Jwago",
    생황:"Saenghwang", 박:"Bak", 장단:"Jangdan", 징:"Jing", 북:"Buk", 꽹과리:"Kkwaenggwari",
    풍류가야금:"Pungnyu gayageum", 정악대금:"Jeongak daegeum", 정악장구:"Jeongak janggu",
    "7현아쟁":"7-string ajaeng", "9현아쟁":"9-string ajaeng", 향피리:"Hyangpiri", 세피리:"Sepiri", 당피리:"Dangpiri",
    "피리 2대":"Two piri", "그 밖의 곡":"Other pieces", 현악기:"Strings", 관악기:"Winds", 타악기:"Percussion",
    영산회상:"Yeongsanhoesang", 현악영산회상:"Hyeonak Yeongsanhoesang", 관악영산회상:"Gwanak Yeongsanhoesang",
    평조회상:"Pyeongjohoesang", 천년만세:"Cheonnyeonmanse", 현악취타:"Hyeonak Chwita", 현악도드리:"Hyeonak Dodeuri",
    현악:"Hyeonak", 관악:"Gwanak", 삼현육각:"Samhyeon yukgak", 단회상:"Danhoesang",
    삼현영산회상:"Samhyeon Yeongsanhoesang", 표정만방지곡:"Pyojeongmanbangjigok", 중광지곡:"Junggwangjigok",
    유초신지곡:"Yuchosinjigok", 상령산:"Sangnyeongsan", 중령산:"Jungnyeongsan", 세령산:"Seryeongsan",
    가락덜이:"Garakdeori", 삼현도드리:"Samhyeon Dodeuri", 상현도드리:"Sanghyeon Dodeuri",
    하현도드리:"Hahyeon Dodeuri", 염불도드리:"Yeombul Dodeuri", 타령:"Taryeong", 군악:"Gunak",
    계면가락도드리:"Gyemyeon Garak Dodeuri", 양청도드리:"Yangcheong Dodeuri", 우조가락도드리:"Ujo Garak Dodeuri",
    동동:"Dongdong", 수제천:"Sujecheon", 빗가락정읍:"Bitgarak Jeongeup", 보허자:"Boheoja", 장춘불로지곡:"Jangchunbullojigok",
    취타:"Chwita", 길군악:"Gilgunak", 길타령:"Giltaryeong", 별우조타령:"Byeol Ujo Taryeong",
    만파정식지곡:"Manpajeongsikjigok", 절화:"Jeolhwa", 일승월향:"Ilseungwolhyang", 금전악:"Geumjeonak",
    웃도드리:"Utdodeuri", 밑도드리:"Mitdodeuri", 도드리:"Dodeuri", 자진한잎:"Jajinhannip",
    염양춘:"Yeomyangchun", 수룡음:"Suryongeum", 계락:"Gyerak", 경풍년:"Gyeongpungnyeon",
    우조두거:"Ujo Dugeo", 변조두거:"Byeonjo Dugeo", 남창우조:"Namchang Ujo", 여창우조:"Yeochang Ujo",
    남창반우반계:"Namchang Banu Bangye", 여창반우반계:"Yeochang Banu Bangye", 남창계면:"Namchang Gyemyeon",
    여창계면:"Yeochang Gyemyeon", 남창:"Namchang", 여창:"Yeochang", 우조:"Ujo", 계면:"Gyemyeon",
    평거:"Pyeonggeo", 이수대엽:"Isudaeyeop", 초수대엽:"Chosudaeyeop", 두거:"Dugeo", 반엽:"Banyeop",
    편수대엽:"Pyeonsudaeyeop", 태평가:"Taepyeongga", 중거:"Junggeo", 우편:"Upyeon", 우롱:"Urong",
    우락:"Urak", 언락:"Eollak", 소용이:"Soyongi", 평롱:"Pyeongnong", 언편:"Eonpyeon",
    새야새야:"Saeya Saeya", 매롱이소리:"Maerongi Sori", 꿩꿩장서방:"Kkwong Kkwong Jang Seobang",
    나물노래:"Namul Norae", 개구리소리:"Gaeguri Sori", 한글뒤풀이:"Hangeul Dwipuri", 구아리랑:"Gu Arirang",
    너영나영:"Neoyeong Nayeong", 도라지타령:"Doraji Taryeong", 밀양아리랑:"Miryang Arirang", 아리랑:"Arirang",
    늴리리야:"Nwiliria", 베틀가:"Beteulga", 몽금포타령:"Monggeumpo Taryeong", 오나라:"Onara", 뱃노래:"Baennorae",
    "북천이 맑다커늘":"Bukcheoni Makdakeoneul", "어이 얼어자리":"Eoi Eoreojari", 어깨동무:"Eokkaedongmu",
    해주아리랑:"Haeju Arirang", 옹헤야:"Ongheya", 초장:"Section 1", 초급:"Beginner", 중급:"Intermediate", 고급:"Advanced",
    국립국악원:"National Gugak Center", 국립부산국악원:"Busan National Gugak Center"
  };
  const own = (table, k) => Object.prototype.hasOwnProperty.call(table, k);
  const compound = /피리 2대|그 밖의 곡|북천이 맑다커늘|어이 얼어자리|[79]현아쟁|[가-힣]+/g;
  function name(value) {
    const raw = String(value ?? "").normalize("NFC");
    if (own(names, raw)) return names[raw];
    return raw.replace(/\s+중\s+/g, " · ")
      .replace(/(\d+)장?\s*~\s*(\d+)장/g, "Sections $1–$2")
      .replace(/(\d+)장\s*(?:accel\.\s*부분|빨라지는 부분)\s*~\s*(\d+)장/g, "Section $1 (from accel.) to $2")
      .replace(/(?:accel\.\s*전까지|빨라지기 전까지)/g, "until accel.")
      .replace(/(\d+)장/g, "Section $1")
      .replace(compound, k => own(names, k) ? names[k] : k)
      .replace(/\)(?=Section)/g, ") ").replace(/([a-z])\(/gi, "$1 (");
  }
  const fold = s => String(s ?? "").normalize("NFC").toLowerCase().replace(/[\s·.,’'~()\-–_/:]/g, "");
  const queries = new Map(Object.entries(names).map(([ko, en]) => [fold(en), ko]));
  const aliases = {
    sangryeongsan:"상령산", sangryongsan:"상령산", jungryeongsan:"중령산",
    seryongsan:"세령산", garakdeoli:"가락덜이", garakdeolgi:"가락덜이", jajinhanip:"자진한잎",
    nilririya:"늴리리야", nilliriya:"늴리리야", yeongsan:"영산", kayagum:"가야금", gayagum:"가야금",
    komungo:"거문고", geomungo:"거문고", taegum:"대금", changgo:"장구", janggu:"장구", janggo:"장구",
    sujechon:"수제천", suhjecheon:"수제천", yongsanhoesang:"영산회상", suyeonjangjigok:"밑도드리"
  };
  for (const [en, ko] of Object.entries(aliases)) queries.set(fold(en), ko);
  // Match the longest name first ("Gwanak Yeongsanhoesang" is a single title).
  // Parentheses and the suite/movement separator carry meaning in textbook titles.
  function phrase(phrase) {
    const words = phrase.trim().split(/\s+/);
    const result = [];
    for (let i = 0; i < words.length;) {
      let end = Math.min(i + 5, words.length);
      while (end > i && !queries.has(fold(words.slice(i, end).join("")))) end--;
      if (end === i) result.push(words[i++]);
      else {
        result.push(queries.get(fold(words.slice(i, end).join(""))));
        i = end;
      }
    }
    return result.join(" ");
  }
  function koreanQuery(value) {
    const q = String(value ?? "").trim().normalize("NFC");
    if (!/[a-z]/i.test(q)) return q;
    return q.replace(/Section 1\b/gi, "초장").replace(/ · /g, " 중 ")
      .replace(/[a-zA-Z][a-zA-Z'’\-]*(?:\s+[a-zA-Z'’\-]+)*/g, phrase);
  }
  function matches(value, query) {
    const q = fold(query);
    return !q || fold(value).includes(q) || fold(name(value)).includes(q) ||
      fold(value).includes(fold(koreanQuery(query)));
  }

  const pages = /\/(?:index|browse|listen|concert|listen-audio|instruments|editor|percussion|staff-import|staff-input)\.html$/;
  function url(href) {
    if (!href || href[0] === "#" || !/^(?:https?:|file:|\.?\.?\/|[a-z-]+\.html|[?])/i.test(href)) return href;
    const target = new URL(href, location.href);
    if (target.origin !== location.origin || !pages.test(target.pathname)) return href;
    const hashAt = href.indexOf("#");
    const path = (hashAt === -1 ? href : href.slice(0, hashAt)).split("?")[0];
    if (lang === "en" || requested() === "ko") target.searchParams.set("lang", lang);
    else target.searchParams.delete("lang");
    return path + target.search + (hashAt === -1 ? "" : href.slice(hashAt));
  }

  const listeners = new Set();
  const originals = new WeakMap();
  const fields = ["", "title", "aria-label", "alt", "placeholder", "content", "aria-description", "src"];
  const selector = fields.map(key => "[data-en" + (key ? "-" + key : "") + "]").join(",");
  function translateStatic() {
    for (const el of document.querySelectorAll(selector)) {
      let original = originals.get(el);
      if (!original) originals.set(el, original = {});
      for (const attr of fields) {
        const english = el.getAttribute("data-en" + (attr ? "-" + attr : ""));
        if (english === null) continue;
        if (!own(original, attr)) original[attr] = attr ? el.getAttribute(attr) : el.textContent;
        const value = text(original[attr], english);
        if (attr && value === null) el.removeAttribute(attr);
        else if (attr) { if (el.getAttribute(attr) !== value) el.setAttribute(attr, value); }
        else if (el.textContent !== value) el.textContent = value;
      }
    }
    for (const button of document.querySelectorAll("[data-language-switch]")) {
      button.textContent = text("EN", "한국어");
      button.lang = text("en", "ko");
      button.title = text("Switch to English", "한국어로 전환");
      button.setAttribute("aria-label", button.title);
    }
    for (const link of document.querySelectorAll("a[href]:not([download])")) {
      const before = link.getAttribute("href");
      const after = url(before);
      if (before !== after) link.setAttribute("href", after);
    }
    for (const word of document.querySelectorAll("#brandWord,.hm-word svg")) {
      word.setAttribute("aria-label", text("우물사이", "Umulsai"));
    }
  }

  function syncFrame(frame) {
    if (!(frame instanceof HTMLIFrameElement)) return;
    const doc = frame.contentDocument;
    if (!doc?.body) return;
    if (doc.body.classList.contains("embed")) doc.documentElement.lang = lang;
    else if (!frame.closest("#staffEntry")) return;
    doc.dispatchEvent(new CustomEvent("jgb-language", {detail: window.JGB_LANG}));
  }
  function change(next, remember) {
    if (!valid(next) || lang === next) return;
    lang = root.lang = next;
    if (remember) {
      try { localStorage.setItem(key, next); } catch {}
    }
    // Preserve the score, mixer, dialog state, and the current history entry.
    const current = new URL(location.href);
    if (next === "en") current.searchParams.set("lang", next);
    else current.searchParams.delete("lang");
    try { history.replaceState(history.state, "", current.href); } catch {}
    translateStatic();
    document.querySelectorAll("iframe").forEach(syncFrame);
    listeners.forEach(fn => fn());
  }

  window.JGB_LANG = {
    get en() { return lang === "en"; },
    text, name, matches, koreanQuery, url,
    onChange(fn) { listeners.add(fn); fn(); return () => listeners.delete(fn); }
  };
  document.addEventListener("DOMContentLoaded", translateStatic, {once:true});
  document.addEventListener("click", e => {
    if (e.target.closest("[data-language-switch]")) change(text("en", "ko"), true);
  });
  // A direct ?lang=en visit can override a saved Korean preference. Switching back
  // writes the same value, so storage events alone cannot keep the staff dock in sync.
  if (window.parent !== window && new URLSearchParams(location.search).get("dock") === "1") {
    document.addEventListener("jgb-language", e => change(e.detail.en ? "en" : "ko", false));
  }
  document.addEventListener("load", e => syncFrame(e.target), true);
  window.addEventListener("storage", e => { if (e.key === key) change(e.newValue, false); });
  window.addEventListener("pageshow", e => { if (e.persisted) change(preferred(), false); });
})();
