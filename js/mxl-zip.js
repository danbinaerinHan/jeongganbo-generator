// 압축 MusicXML(.mxl) 풀기 — 외부 라이브러리 없이 브라우저 내장 DecompressionStream("deflate-raw")로.
//
// .mxl은 zip 묶음이다. 안의 META-INF/container.xml이 악보 파일 이름(rootfile full-path)을 알려 주고,
// 없으면 META-INF 밖의 첫 .xml/.musicxml을 쓴다. 파일 크기가 '데이터 설명자'에만 적힌 zip도 있어
// 로컬 머리말이 아니라 **중앙 디렉터리**에서 크기·자리를 읽는다.
//
//   JGB_MXL_ZIP.readMxl(bytes) → Promise<XML 문자열>     (bytes = ArrayBuffer | Uint8Array)
//   JGB_MXL_ZIP.decodeXml(bytes) → 문자열                 (UTF-8 · UTF-16 BOM을 가려 읽는다)
//   JGB_MXL_ZIP.isZip(bytes) → 참/거짓
(function (root) {
  "use strict";

  function u8(bytes) { return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); }
  function le16(b, i) { return b[i] | (b[i + 1] << 8); }
  function le32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }

  function isZip(bytes) {
    const b = u8(bytes);
    return b.length > 4 && le32(b, 0) === 0x04034b50;
  }

  function decodeXml(bytes) {
    const b = u8(bytes);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(b.subarray(2));
    return new TextDecoder("utf-8").decode(b).replace(/^﻿/, "");
  }

  // 끝에서부터 '중앙 디렉터리 끝' 표지를 찾는다(주석이 붙으면 끝에서 떨어져 있다)
  function findEocd(b) {
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
      if (le32(b, i) === 0x06054b50) return i;
    }
    throw new Error("zip 파일의 끝 표지를 찾지 못했습니다.");
  }

  function entries(b) {
    const eocd = findEocd(b);
    const count = le16(b, eocd + 10);
    let p = le32(b, eocd + 16);
    const out = [];
    const dec = new TextDecoder("utf-8");
    for (let k = 0; k < count; k++) {
      if (le32(b, p) !== 0x02014b50) throw new Error("zip 중앙 디렉터리가 깨져 있습니다.");
      const nameLen = le16(b, p + 28), extraLen = le16(b, p + 30), commLen = le16(b, p + 32);
      out.push({
        method: le16(b, p + 10), size: le32(b, p + 20),
        name: dec.decode(b.subarray(p + 46, p + 46 + nameLen)), local: le32(b, p + 42)
      });
      p += 46 + nameLen + extraLen + commLen;
    }
    return out;
  }

  async function inflate(data) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("이 브라우저는 압축 MusicXML(.mxl)을 풀 수 없습니다. 압축하지 않은 .musicxml로 내보내 주십시오.");
    }
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readEntry(b, e) {
    if (le32(b, e.local) !== 0x04034b50) throw new Error("zip 파일 머리말이 깨져 있습니다.");
    const start = e.local + 30 + le16(b, e.local + 26) + le16(b, e.local + 28);
    const data = b.subarray(start, start + e.size);
    if (e.method === 0) return data;
    if (e.method === 8) return inflate(data);
    throw new Error("이 압축 방식(" + e.method + ")은 풀 수 없습니다.");
  }

  function rootfileName(containerXml) {
    const m = /<rootfile\b[^>]*\bfull-path\s*=\s*"([^"]+)"/.exec(containerXml);
    return m ? m[1] : null;
  }

  async function readMxl(bytes) {
    const b = u8(bytes);
    const list = entries(b);
    const byName = {};
    list.forEach(function (e) { byName[e.name] = e; });
    let target = null;
    if (byName["META-INF/container.xml"]) {
      const name = rootfileName(decodeXml(await readEntry(b, byName["META-INF/container.xml"])));
      target = name && byName[name];
    }
    if (!target) {
      target = list.find(function (e) { return !/^META-INF\//.test(e.name) && /\.(xml|musicxml)$/i.test(e.name); });
    }
    if (!target) throw new Error(".mxl 안에서 악보 파일을 찾지 못했습니다.");
    return decodeXml(await readEntry(b, target));
  }

  const api = { readMxl: readMxl, decodeXml: decodeXml, isZip: isZip };
  root.JGB_MXL_ZIP = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
