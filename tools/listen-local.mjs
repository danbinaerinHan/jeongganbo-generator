// 감상 도구(listen.html)를 띄우는 로컬 전용 서버.
//
//   node tools/listen-local.mjs [--port 4176]      → http://localhost:4176/
//
// ── 무엇을 잇는가
// NIA 「국악합주곡 디지털 음원 데이터」(AI Hub 71955)의 악기별 트랙과 국악원 OMR 정간보(총보)를
// 한 화면에서 함께 듣고 본다. 음원은 ~/data/nia-gugak/m4a/<번호>/ (process.py가 원천 zip을
// AAC로 바꿔 둔 것), 정간보는 국악원OMR데이터셋/_우물사이/*.jgb.json, 곡의 짝은 같은 폴더의
// OMR-대응표.csv다(tools/listen-map.mjs가 만든다).
//
// ── 음원은 두 곳에서 찾는다
// ① ~/data/nia-gugak/m4a/<번호>/ — AI Hub에서 곡별 zip을 받아 AAC로 바꿔 둔 것(DONE 표식이 있는 번호만).
// ② NIA 원천 FLAC 폴더 — 데이터셋을 통째로 가진 컴퓨터(~/데이터셋/29.국악 합주곡 디지털 음원 데이터/…/원천데이터,
//    다른 곳이면 NIA_FLAC 환경 변수). 곡 폴더 안 _master/·_multitrack/의 FLAC을 바꾸지 않고 그대로 내준다
//    (크롬·사파리 둘 다 FLAC을 튼다). 같은 번호가 둘 다 있으면 ①이 먼저다.
// 번호 체계가 같아서(AI Hub TS_0001_… = 원천 폴더 0001_…) 각 맞춤 파일은 어느 컴퓨터에서 짚었든 그대로 쓴다.
//
// ── 왜 로컬인가
// 음원은 AI Hub 승인을 받아 내려받은 것이고 정간보 변환물은 CC BY-NC-SA라, 둘 다 리포·배포본에
// 싣지 않는다(.gitignore). 이 서버는 이 컴퓨터 안에서 그 둘을 읽어 내줄 뿐이다.
// 127.0.0.1에만 묶는다 — 0.0.0.0으로 열지 말 것(남에게 음원을 내주는 창구가 된다).
//
// ── 각 맞춤(anchors)
// 음원의 어느 시각이 정간보의 몇째 각 시작인지를 사람이 짚어 ~/data/nia-gugak/anchors/<번호>.json에
// 적는다. 감상 도구의 따라가기가 이것을 쓰고, 다음 개발 후보 A(음원–정간보 정렬)의 정답 자료가 된다.

import { createServer } from "http";
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync, createReadStream } from "fs";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { homedir } from "os";
import { dirname, join, resolve, sep, extname } from "path";
import { concertData } from "./concert-data.mjs";
import { audioLanes, gayageumBook } from "./listen-gayageum.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const PORT = Number(argv[argv.indexOf("--port") + 1]) || 4176;
const NIA = join(homedir(), "data", "nia-gugak");
const M4A = join(NIA, "m4a");
const ANCHORS = join(NIA, "anchors");
const MAP_CSV = join(NIA, "OMR-대응표.csv");
const FLAC = process.env.NIA_FLAC || join(homedir(), "데이터셋", "29.국악 합주곡 디지털 음원 데이터",
  "3.개방데이터", "2.데이터(NIA)", "원천데이터");
const SCORE_DIR = join(ROOT, "국악원OMR데이터셋", "_우물사이");
const nfc = (s) => s.normalize("NFC");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ico": "image/x-icon",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".flac": "audio/flac", ".wasm": "application/wasm", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const FAKE_CFG = "window.JGB_CLOUD = { url: \"\", key: \"\", browse: false, accounts: false };\n";
// 국악원 정악보가 공유마당에 올라간 게시물 id(파일 이름 → id). 감상 화면의 [편집기에서 열기]와 공유마당의
// '▶ 합주 듣기'가 같은 악보를 가리키게 하려는 것이다. 토큰 파일(커밋 금지)에서 **id만** 읽는다 — id는 공개 주소에
// 이미 실리는 값이고 토큰(수정 열쇠)은 응답에 절대 싣지 않는다.
const NGC_TOKENS = join(ROOT, "server", "ngc-tokens.local.json");
function pubIds() {
  const out = new Map();
  try {
    for (const s of JSON.parse(readFileSync(NGC_TOKENS, "utf8")).scores || []) if (s.id && s.file) out.set(nfc(s.file), s.id);
  } catch {}
  return out;
}

// ---- 대응표 (따옴표 안 쉼표가 있는 CSV) ----
function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === "\"" && text[i + 1] === "\"") { cur += "\""; i++; } else if (ch === "\"") q = false; else cur += ch; }
    else if (ch === "\"") q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n") { row.push(cur.replace(/\r$/, "")); rows.push(row); row = []; cur = ""; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift().map((h) => h.replace(/^\uFEFF/, ""));
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

function scoreFiles() {
  const m = new Map();
  if (!existsSync(SCORE_DIR)) return m;
  for (const f of readdirSync(SCORE_DIR)) if (f.endsWith(".jgb.json")) m.set(nfc(f.slice(0, -9)), f);
  return m;
}
// 대응표의 OMR 곡 이름과 정간보 파일 이름이 조금 다르다(현악영산회상은 대응표에 '영산회상'으로 적혔다)
function scoreFor(omr, files) {
  for (const k of [omr, "현악" + omr]) if (files.has(k)) return files.get(k);
  return null;
}

function duration(path) {
  const out = execFileSync("afinfo", [path], { encoding: "utf8" });
  const m = out.match(/estimated duration:\s*([\d.]+)/);
  return m ? Number(m[1]) : 0;
}

// ---- 음원 찾기 ----
// 번호 → { tracks: { 이름: 절대 경로 }, len } (이름 "master"는 마스터 믹스)
function m4aSource(num) {
  const dir = join(M4A, num);
  if (!existsSync(join(dir, "DONE"))) return null;
  const tracks = {};
  for (const f of readdirSync(dir)) if (f.endsWith(".m4a")) tracks[nfc(f.slice(0, -4))] = join(dir, f);
  return Object.keys(tracks).length ? { tracks, dir } : null;
}
let flacDirs = null;   // 번호 → 곡 폴더(한 번만 훑는다)
function flacSource(num) {
  if (!flacDirs) {
    flacDirs = new Map();
    if (existsSync(FLAC)) for (const d of readdirSync(FLAC)) if (/^\d{4}_/.test(d)) flacDirs.set(d.slice(0, 4), join(FLAC, d));
  }
  const dir = flacDirs.get(num);
  if (!dir) return null;
  const tracks = {};
  for (const sub of readdirSync(dir)) {
    const subDir = join(dir, sub), kind = nfc(sub).endsWith("_master") ? "master" : nfc(sub).endsWith("_multitrack") ? "stem" : "";
    if (!kind || !statSync(subDir).isDirectory()) continue;
    for (const f of readdirSync(subDir)) {
      if (!f.endsWith(".flac")) continue;
      // 파일 이름 = <폴더 이름>_<악기>.flac (마스터는 악기 꼬리가 없다)
      const name = kind === "master" ? "master" : nfc(f.slice(0, -5)).split("_").pop();
      tracks[name] = join(subDir, f);
    }
  }
  return Object.keys(tracks).length ? { tracks, dir: null } : null;
}
const sourceOf = (num) => m4aSource(num) || flacSource(num);

// 곡 목록 — 대응표에 있고 음원이 있는 번호만. 길이는 대응표에 적힌 값, 없으면 한 번 재서 둔다.
const durCache = new Map();
function songList() {
  if (!existsSync(MAP_CSV)) return [];
  const files = scoreFiles(), pubs = pubIds();
  const out = [];
  for (const row of parseCsv(readFileSync(MAP_CSV, "utf8"))) {
    const num = row["번호"];
    const src = NUM_RE.test(num) && sourceOf(num);
    if (!src) continue;
    const names = Object.keys(src.tracks);
    let len = Number(row["길이"]) || durCache.get(num);
    if (!len && src.dir) {   // m4a 쪽은 예전처럼 meta.json에 적어 둔다
      const metaPath = join(src.dir, "meta.json");
      const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : null;
      len = meta && meta.duration;
    }
    if (!len) len = duration(src.tracks.master || src.tracks[names[0]]);
    durCache.set(num, len);
    const meta = { tracks: ["master", ...names.filter((n) => n !== "master").sort((a, b) => a.localeCompare(b, "ko"))]
      .filter((n) => src.tracks[n]), duration: len };
    const score = row["OMR 곡"] ? scoreFor(row["OMR 곡"], files) : null;
    out.push({
      num, title: row["NIA 곡명"], omr: row["OMR 곡"], score: score ? nfc(score.slice(0, -9)) : null,
      bpm: Number(row.tempoBpm) || null, timeSig: row.timeSignature || "",
      tracks: meta.tracks, duration: meta.duration, why: row["근거"] || "",
      pub: score ? pubs.get(nfc(score)) || null : null,
      anchored: existsSync(join(ANCHORS, num + ".json")),
    });
  }
  return out;
}

// ---- 응답 ----
function sendJSON(res, obj, code = 200) {
  const b = Buffer.from(JSON.stringify(obj), "utf8");
  res.writeHead(code, { "Content-Type": MIME[".json"], "Cache-Control": "no-store", "Content-Length": b.length });
  res.end(b);
}
function sendText(res, body, type, code = 200) {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "Content-Length": b.length });
  res.end(b);
}
// <audio>가 자리를 옮기려면 Range 요청에 206으로 답해야 한다(안 그러면 currentTime을 못 바꾼다)
function sendFileRange(req, res, abs) {
  const size = statSync(abs).size;
  const type = MIME[extname(abs)] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (!m) {
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    return createReadStream(abs).pipe(res);
  }
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${size}` });
    return res.end();
  }
  res.writeHead(206, { "Content-Type": type, "Content-Length": end - start + 1,
    "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" });
  createReadStream(abs, { start, end }).pipe(res);
}
const readBody = (req) => new Promise((ok, no) => {
  const bits = []; let n = 0;
  req.on("data", (c) => { n += c.length; if (n > 1024 * 1024) { no(new Error("너무 큽니다")); req.destroy(); } bits.push(c); });
  req.on("end", () => ok(Buffer.concat(bits).toString("utf8")));
  req.on("error", no);
});

const NUM_RE = /^\d{4}$/;

// 각 맞춤 파일 꼴: { num, score, anchors: [{ t: 초, gak: 0부터 }], at }
function validAnchors(body) {
  if (!body || !Array.isArray(body.anchors) || body.anchors.length > 2000) return null;
  const list = [];
  for (const a of body.anchors) {
    const t = Number(a && a.t), gak = Number(a && a.gak);
    if (!Number.isFinite(t) || t < 0 || t > 36000 || !Number.isInteger(gak) || gak < 0 || gak > 5000) return null;
    list.push({ t: Math.round(t * 1000) / 1000, gak });
  }
  return list.sort((a, b) => a.t - b.t);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = decodeURIComponent(url.pathname);
  try {
    if (req.method === "GET" && path.startsWith("/nia/concert/v1/")) {
      // 한 번 연 공연도 교정한 악보로 다시 열리게 한다. 미리보기 중 시각·곁줄이 바뀔 수도 있다.
      const data = concertData()[path.slice("/nia/concert/v1/".length)];
      return data ? sendJSON(res, data) : sendJSON(res, {message:"공연을 찾을 수 없습니다."}, 404);
    }
    if (path === "/nia/songs") {
      const songs = songList();
      const gayageum = url.searchParams.get("lanes") === "1" ? audioLanes(gayageumBook(), songs) : undefined;
      return sendJSON(res, { songs, gayageum });
    }

    // /nia/audio/<번호>/<트랙 이름> — 확장자는 서버가 고른다(m4a든 flac이든)
    let m = /^\/nia\/audio\/(\d{4})\/([^/]+)$/.exec(path);
    if (m) {
      const src = sourceOf(m[1]);
      const abs = src && src.tracks[nfc(m[2]).replace(/\.(m4a|flac)$/, "")];
      if (!abs) return sendText(res, "없습니다", MIME[".txt"], 404);
      return sendFileRange(req, res, abs);
    }

    m = /^\/nia\/score\/(.+)$/.exec(path);
    if (m) {
      const f = scoreFiles().get(nfc(m[1]));
      if (!f) return sendJSON(res, { message: "그런 정간보가 없습니다" }, 404);
      return sendText(res, readFileSync(join(SCORE_DIR, f)), MIME[".json"]);
    }

    m = /^\/nia\/anchors\/(\d{4})$/.exec(path);
    if (m && NUM_RE.test(m[1])) {
      const file = join(ANCHORS, m[1] + ".json");
      if (req.method === "GET") {
        return sendJSON(res, existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { num: m[1], anchors: [] });
      }
      if (req.method === "PUT") {
        const body = JSON.parse(await readBody(req));
        const anchors = validAnchors(body);
        if (!anchors) return sendJSON(res, { message: "각 맞춤 값이 올바르지 않습니다" }, 400);
        mkdirSync(ANCHORS, { recursive: true });
        const doc = { num: m[1], score: String(body.score || "").slice(0, 200), anchors, at: new Date().toISOString() };
        writeFileSync(file, JSON.stringify(doc, null, 1));
        return sendJSON(res, { ok: true, count: anchors.length });
      }
      return sendJSON(res, { message: "GET·PUT만 됩니다" }, 405);
    }

    // 게시 서버 설정은 **끼워 보기(감상 화면 안의 정간보)에만** 비워 준다 — 그 창에서 게시·공유마당 단추가 뜰 일이 없게.
    // 공유마당(browse.html)·편집기를 이 서버로 열면 진짜 설정을 그대로 준다(공유마당 목록을 읽고 #v= 주소를 열어야 한다).
    if (path === "/js/cloud-config.js" && /[?&]embed=1/.test(req.headers.referer || "")) return sendText(res, FAKE_CFG, MIME[".js"]);

    if (req.method !== "GET") return sendJSON(res, { message: "GET만 됩니다" }, 405);
    const rel = path === "/" ? "/index.html" : path;
    const abs = resolve(ROOT, "." + rel);
    if (!abs.startsWith(ROOT + sep) || abs.startsWith(join(ROOT, "국악원OMR데이터셋")))
      return sendText(res, "안 됩니다", MIME[".txt"], 403);
    if (!existsSync(abs) || statSync(abs).isDirectory()) return sendText(res, "없습니다: " + rel, MIME[".txt"], 404);
    return sendText(res, readFileSync(abs), MIME[extname(abs)] || "application/octet-stream");
  } catch (e) {
    console.error("!! " + e.message);
    return sendJSON(res, { message: "서버에서 처리하지 못했습니다" }, 500);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`감상 도구  http://localhost:${PORT}/   (127.0.0.1 전용 · Ctrl+C로 멈춤)`);
  console.log(`음원 ${M4A}${existsSync(M4A) ? "" : " (없음)"}`);
  console.log(`     ${FLAC}${existsSync(FLAC) ? "" : " (없음)"}`);
  console.log(`대응표 ${MAP_CSV}${existsSync(MAP_CSV) ? "" : " (없음 — node tools/listen-map.mjs)"}`);
});
