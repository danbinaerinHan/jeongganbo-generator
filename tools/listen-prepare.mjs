// 감상 도구용 음원 준비 — NIA 원천 FLAC을 AAC(m4a)로 바꿔 ~/data/nia-gugak/m4a/<번호>/에 둔다.
//
//   node tools/listen-prepare.mjs            → 대응표에서 정간보 짝이 있는 곡만
//   node tools/listen-prepare.mjs --all      → 대응표의 모든 곡
//   node tools/listen-prepare.mjs 0013 0140  → 이 번호만
//
// 왜 FLAC을 그대로 안 틀고 바꾸나: NIA 원천 FLAC에는 탐색표(SEEKTABLE)가 없다. 브라우저는 그런 FLAC에서
// 자리를 옮길 때 위치를 어림으로 찾아, 트랙 여러 개를 한 시계에 묶는 재생기(js/listen-player.js)가
// 어긋남을 고치려 currentTime을 옮길 때마다 엉뚱한 자리로 튄다(2026-12-20 헤드리스 크롬 실측).
// m4a는 표본 단위 색인이 있어 그 일이 없다. AI Hub에서 zip으로 받는 컴퓨터의 결과물과 같은 꼴이다
// (트랙 이름 = 악기 이름, 마스터는 master.m4a, 다 끝나면 DONE).
//
// 인코더는 macOS 내장 afconvert(AAC 160kbps). 원천 폴더는 읽기만 한다.

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync, renameSync } from "fs";
import { execFile } from "child_process";
import { homedir, cpus } from "os";
import { join } from "path";

const argv = process.argv.slice(2);
const NIA = join(homedir(), "data", "nia-gugak");
const M4A = join(NIA, "m4a");
const MAP_CSV = join(NIA, "OMR-대응표.csv");
const FLAC = process.env.NIA_FLAC || join(homedir(), "데이터셋", "29.국악 합주곡 디지털 음원 데이터",
  "3.개방데이터", "2.데이터(NIA)", "원천데이터");
const JOBS = Math.max(1, Math.min(8, cpus().length - 2));
const nfc = (s) => s.normalize("NFC");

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
  const head = rows.shift().map((h) => h.replace(/^﻿/, ""));
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

if (!existsSync(MAP_CSV)) { console.error("대응표가 없습니다 — node tools/listen-map.mjs 먼저"); process.exit(1); }
if (!existsSync(FLAC)) { console.error("원천 FLAC 폴더가 없습니다: " + FLAC + " (NIA_FLAC로 지정)"); process.exit(1); }
const rows = parseCsv(readFileSync(MAP_CSV, "utf8"));
const picked = argv.filter((a) => /^\d{4}$/.test(a));
const nums = picked.length ? picked
  : rows.filter((r) => argv.includes("--all") || r["OMR 곡"]).map((r) => r["번호"]);
const songDir = new Map(readdirSync(FLAC).filter((d) => /^\d{4}_/.test(d)).map((d) => [d.slice(0, 4), join(FLAC, d)]));

// 할 일: [번호, 트랙 이름, 원본, 결과]
const jobs = [], songs = new Map();
for (const num of nums) {
  const dir = songDir.get(num);
  if (!dir) { console.log(`  ${num} 원천 폴더 없음 — 건너뜀`); continue; }
  const out = join(M4A, num);
  if (existsSync(join(out, "DONE"))) continue;
  const list = [];
  for (const sub of readdirSync(dir)) {
    const s = nfc(sub), subDir = join(dir, sub);
    const kind = s.endsWith("_master") ? "master" : s.endsWith("_multitrack") ? "stem" : "";
    if (!kind || !statSync(subDir).isDirectory()) continue;
    for (const f of readdirSync(subDir)) {
      if (!f.endsWith(".flac")) continue;
      const name = kind === "master" ? "master" : nfc(f.slice(0, -5)).split("_").pop();
      list.push([num, name, join(subDir, f), join(out, name + ".m4a")]);
    }
  }
  if (!list.length) continue;
  mkdirSync(out, { recursive: true });
  songs.set(num, { left: list.length, tracks: list.map((j) => j[1]), master: list.find((j) => j[1] === "master") });
  jobs.push(...list.filter((j) => !existsSync(j[3])));
  if (!jobs.some((j) => j[0] === num)) songs.get(num).left = 0;
}

const run = (src, dst) => new Promise((ok, no) => {
  const tmp = dst.replace(/\.m4a$/, ".part.m4a");
  execFile("afconvert", ["-f", "m4af", "-d", "aac", "-b", "160000", src, tmp], (e) => {
    if (e) return no(e);
    renameSync(tmp, dst); ok();
  });
});
function finish(num) {
  const s = songs.get(num), out = join(M4A, num);
  const row = rows.find((r) => r["번호"] === num);
  writeFileSync(join(out, "meta.json"), JSON.stringify({ tracks: s.tracks, duration: Number(row && row["길이"]) || 0 }));
  writeFileSync(join(out, "DONE"), new Date().toISOString() + "\n");
}
for (const [num, s] of songs) if (!s.left || !jobs.some((j) => j[0] === num)) { s.left = 0; finish(num); }

console.log(`${songs.size}곡 · 트랙 ${jobs.length}개 변환 (동시 ${JOBS}) → ${M4A}`);
let done = 0, failed = 0;
const left = new Map([...songs].map(([n]) => [n, jobs.filter((j) => j[0] === n).length]));
const t0 = Date.now();
async function worker() {
  while (jobs.length) {
    const [num, name, src, dst] = jobs.shift();
    try { await run(src, dst); } catch (e) { failed++; console.error(`!! ${num} ${name}: ${e.message}`); left.set(num, -Infinity); continue; }
    done++;
    left.set(num, left.get(num) - 1);
    if (left.get(num) === 0) { finish(num); console.log(`  ${num} 끝 (${done}트랙, ${((Date.now() - t0) / 1000).toFixed(0)}초)`); }
  }
}
await Promise.all(Array.from({ length: JOBS }, worker));
console.log(`완료 — 트랙 ${done}개${failed ? `, 실패 ${failed}개(그 곡은 DONE을 안 적었다 — 다시 돌리면 이어서 한다)` : ""}`);
