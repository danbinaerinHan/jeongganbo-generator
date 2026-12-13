// 오선보 가져오기(js/mxl-import.js)가 쓰는 아주 작은 XML 읽개.
//
// DOMParser를 안 쓰는 까닭: 변환기는 브라우저와 Node(검사 tools/check-mxl-import.mjs)에서
// **같은 코드**로 돌아야 한다. Node에는 DOMParser가 없고, 외부 라이브러리는 안 쓴다.
// MusicXML은 이름공간·혼합 내용이 거의 없는 얌전한 XML이라 이 정도로 충분하다.
//
//   parse(xmlString) → 뿌리 요소 { name, attrs, children:[요소…], text }
//   text  = 그 요소 바로 안의 글자(자식 요소의 글자는 안 들어간다), 앞뒤 공백 걷음
//   child(el, name) · kids(el, name) · textOf(el, name)
//
// 받는 것: 요소·속성·글자·주석·CDATA·<?…?>·<!DOCTYPE …[…]>·기본 엔티티와 숫자 참조.
// 틀린 XML(짝이 안 맞는 꼬리표)은 오류를 던진다 — 부르는 쪽이 사람 말로 바꿔 알린다.
(function (root) {
  "use strict";

  const ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

  function decode(s) {
    if (s.indexOf("&") < 0) return s;
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, function (m, e) {
      if (e[0] === "#") {
        const n = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m;
    });
  }

  const ATTR_RE = /([^\s=\/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  function readAttrs(src) {
    const out = {};
    let m;
    ATTR_RE.lastIndex = 0;
    while ((m = ATTR_RE.exec(src))) out[m[1]] = decode(m[3] != null ? m[3] : m[4]);
    return out;
  }

  // <! 로 시작하는 것(주석·CDATA·DOCTYPE)을 건너뛰고 끝 자리와 (CDATA면) 글자를 준다
  function skipBang(xml, i) {
    if (xml.startsWith("<!--", i)) {
      const e = xml.indexOf("-->", i + 4);
      if (e < 0) throw new Error("주석이 닫히지 않았습니다");
      return { end: e + 3, text: "" };
    }
    if (xml.startsWith("<![CDATA[", i)) {
      const e = xml.indexOf("]]>", i + 9);
      if (e < 0) throw new Error("CDATA가 닫히지 않았습니다");
      return { end: e + 3, text: xml.slice(i + 9, e) };
    }
    // DOCTYPE — 안쪽 [ … ] 묶음을 건너뛴다
    let depth = 0, j = i + 2;
    for (; j < xml.length; j++) {
      const c = xml[j];
      if (c === "[") depth++;
      else if (c === "]") depth--;
      else if (c === ">" && depth <= 0) return { end: j + 1, text: "" };
    }
    throw new Error("DOCTYPE이 닫히지 않았습니다");
  }

  function finishText(el) {
    el.text = el._buf.join("").trim();
    delete el._buf;
  }

  function parse(xml) {
    const src = String(xml || "");
    const stack = [];
    let rootEl = null, i = 0;
    while (i < src.length) {
      const lt = src.indexOf("<", i);
      const top = stack[stack.length - 1];
      const chunk = lt < 0 ? src.slice(i) : src.slice(i, lt);
      if (top && chunk) top._buf.push(decode(chunk));
      if (lt < 0) break;
      if (src.startsWith("<?", lt)) {
        const e = src.indexOf("?>", lt);
        if (e < 0) throw new Error("처리 지시가 닫히지 않았습니다");
        i = e + 2; continue;
      }
      if (src.startsWith("<!", lt)) {
        const b = skipBang(src, lt);
        if (top && b.text) top._buf.push(b.text);
        i = b.end; continue;
      }
      const gt = src.indexOf(">", lt);
      if (gt < 0) throw new Error("꼬리표가 닫히지 않았습니다");
      const body = src.slice(lt + 1, gt);
      i = gt + 1;
      if (body[0] === "/") {
        const name = body.slice(1).trim();
        const el = stack.pop();
        if (!el || el.name !== name) throw new Error("꼬리표 짝이 맞지 않습니다: " + name);
        finishText(el);
        continue;
      }
      const selfClose = body[body.length - 1] === "/";
      const inner = selfClose ? body.slice(0, -1) : body;
      const sp = inner.search(/\s/);
      const name = sp < 0 ? inner : inner.slice(0, sp);
      const el = { name: name, attrs: sp < 0 ? {} : readAttrs(inner.slice(sp)), children: [], text: "", _buf: [] };
      if (top) top.children.push(el);
      else if (!rootEl) rootEl = el;
      if (selfClose) finishText(el);
      else stack.push(el);
    }
    if (stack.length) throw new Error("닫히지 않은 꼬리표가 있습니다: " + stack[stack.length - 1].name);
    if (!rootEl) throw new Error("XML 요소가 없습니다");
    return rootEl;
  }

  function child(el, name) {
    if (!el) return null;
    for (let i = 0; i < el.children.length; i++) if (el.children[i].name === name) return el.children[i];
    return null;
  }
  function kids(el, name) {
    return el ? el.children.filter(function (c) { return !name || c.name === name; }) : [];
  }
  function textOf(el, name) {
    const c = child(el, name);
    return c ? c.text : null;
  }

  const api = { parse: parse, child: child, kids: kids, textOf: textOf };
  root.JGB_MXL_XML = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
