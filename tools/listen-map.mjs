// NIA 정악 곡 ↔ 국악원 OMR 정간보 대응표를 만든다 → ~/data/nia-gugak/OMR-대응표.csv
//
//   node tools/listen-map.mjs [--meta <메타데이터_통합.csv>] [--dry]
//
// 감상 도구(tools/listen-local.mjs)가 이 표로 곡 목록을 짓는다. 번호는 NIA 원천 폴더 앞 네 자리
// (AI Hub의 TS_0001_… 와 같은 번호)라 m4a로 받은 컴퓨터와 FLAC 원천을 가진 컴퓨터가 같은 번호를 쓴다
// — 각 맞춤(anchors/<번호>.json)을 두 컴퓨터가 그대로 나눠 쓸 수 있다.
//
// ── 짝짓는 규칙(이름만 본다)
// · 영산회상 셋: "관악영산회상(…) 중 상령산 1장" → "관악영산회상 상령산". 관악의 '삼현도드리'는
//   OMR에서 '상현도드리'로 적혔다. 현악은 "현악영산회상(중광지곡) 상령산 1장" → "현악영산회상 상령산".
// · 취타 계열: 만파정식지곡(취타)·절화(길군악)·일승월향(길타령)·금전악(별우조타령) → "취타 …".
// · 천년만세·수제천·동동은 이름 그대로.
// · 가곡은 NIA 라벨에 남창·여창이 없다. **OMR에 같은 이름의 곡이 하나뿐일 때만** 짝짓고 근거에
//   '남녀창 미확인'을 적는다(둘 이상이면 짝짓지 않는다 — 짐작으로 틀린 정간보를 띄우지 않는다).
// 짝이 없는 정악 곡도 표에 남긴다(OMR 곡 칸이 빈 채로) — 감상 도구가 '정간보 없음'으로 보여 준다.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "fs";
import { homedir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const META = opt("--meta", join(homedir(), "데이터셋", "29.국악 합주곡 디지털 음원 데이터",
  "3.개방데이터", "2.데이터(NIA)", "메타데이터_통합.csv"));
const OUT = join(homedir(), "data", "nia-gugak", "OMR-대응표.csv");
const SCORE_DIR = join(ROOT, "국악원OMR데이터셋", "_우물사이");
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
const csvCell = (v) => /[",\n]/.test(String(v)) ? "\"" + String(v).replace(/"/g, "\"\"") + "\"" : String(v);

const scores = new Set(readdirSync(SCORE_DIR).filter((f) => f.endsWith(".jgb.json")).map((f) => nfc(f.slice(0, -9))));
// 가곡: 곡 이름(마지막 낱말) → OMR 곡들
const byTail = new Map();
for (const s of scores) {
  if (!/^(남창|여창)/.test(s)) continue;
  const tail = s.split(" ").pop();
  if (!byTail.has(tail)) byTail.set(tail, []);
  byTail.get(tail).push(s);
}
const GAGOK_ALIAS = { "소용": "소용이" };

function match(title) {
  const t = nfc(title).replace(/\s+/g, " ").trim();
  // '중 '은 '…지곡) 중 상령산'의 이음말이다 — 띄어쓰기를 요구해야 '중령산'의 '중'을 안 먹는다
  let m = /^(관악영산회상|평조회상|현악영산회상)\([^)]*\)\s*(?:중\s+)?(\S+?)\s*\d/.exec(t)
       || /^(관악영산회상|평조회상|현악영산회상)\([^)]*\)\s*(?:중\s+)?(\S+)$/.exec(t);
  if (m) {
    let piece = m[2].replace(/\d.*$/, "");
    if (m[1] === "관악영산회상" && piece === "삼현도드리") piece = "상현도드리";
    const name = m[1] + " " + piece;
    return scores.has(name) ? [name, "이름"] : ["", "OMR에 " + name + " 없음"];
  }
  m = /^천년만세 중 (\S+)$/.exec(t);
  if (m) { const name = "천년만세 " + m[1]; return scores.has(name) ? [name, "이름"] : ["", "OMR에 " + name + " 없음"]; }
  const CHWITA = { "만파정식지곡(취타)": "취타 취타", "절화(길군악)": "취타 길군악", "일승월향(길타령)": "취타 길타령",
    "금전악(별우조타령)": "취타 별우조타령" };
  if (CHWITA[t]) return scores.has(CHWITA[t]) ? [CHWITA[t], "이름(취타 계열)"] : ["", ""];
  if (/^수제천/.test(t) && scores.has("수제천")) return ["수제천", "이름"];
  if (t === "동동" && scores.has("동동")) return ["동동", "이름"];
  // 가곡: "우락(조다가 낚시대를)" · "계면조 평롱(북두칠성)" · "평조 두거(…)"
  // 괄호가 빠진 곡명이 있어('언락벽사창이 …)') 괄호 대신 OMR 곡 이름으로 앞머리를 끊는다.
  // '평조 ○○'는 OMR의 우조·계면 어느 쪽인지 이름으로 못 가르므로 짝짓지 않는다.
  m = /^(?:(계면조|평조)\s*)?([가-힣]+)/.exec(t);
  const tails = [...byTail.keys(), ...Object.keys(GAGOK_ALIAS)].sort((a, b) => b.length - a.length);
  const head = m && tails.find((k) => m[2].startsWith(k) && /^[(가-힣]/.test(t.slice(t.indexOf(k) + k.length) || "("));
  if (m && head && /\(|\)/.test(t)) {
    const tail = GAGOK_ALIAS[head] || head;
    let cands = byTail.get(tail) || [];
    if (m[1] === "계면조") cands = cands.filter((s) => s.includes("계면"));
    if (m[1] === "평조") return ["", "가곡 '평조' — OMR 우조·계면 중 어느 쪽인지 이름으로 못 가림"];
    if (cands.length === 1) return [cands[0], "가곡 이름 유일(남녀창 미확인)"];
    if (cands.length > 1) return ["", "가곡 후보 " + cands.length + "곡(" + cands.join("·") + ") — 남녀창 미확인"];
    return ["", ""];
  }
  return ["", ""];
}

const meta = parseCsv(readFileSync(META, "utf8"));
const rows = [];
for (const r of meta) {
  if (r.genreMajor !== "정악") continue;
  const num = r.folder_name.slice(0, 4);
  const [omr, why] = match(r.title);
  rows.push({ 번호: num, "NIA 곡명": r.title, "OMR 곡": omr, tempoBpm: r.tempoBpm, timeSignature: r.timeSignature,
    악기: r.stems_actual, 길이: r["오디오 길이(초)"], 근거: why });
}
const head = Object.keys(rows[0]);
const text = "﻿" + [head.join(","), ...rows.map((r) => head.map((h) => csvCell(r[h])).join(","))].join("\n") + "\n";
const paired = rows.filter((r) => r["OMR 곡"]);
console.log(`정악 ${rows.length}곡 중 정간보 짝 ${paired.length}곡 · OMR 곡 ${new Set(paired.map((r) => r["OMR 곡"])).size}종`);
for (const r of rows) console.log(`  ${r.번호} ${r["NIA 곡명"].slice(0, 36).padEnd(36)} → ${r["OMR 곡"] || "-"}${r.근거 ? "  (" + r.근거 + ")" : ""}`);
if (!argv.includes("--dry")) {
  mkdirSync(dirname(OUT), { recursive: true });
  if (existsSync(OUT)) writeFileSync(OUT + ".bak", readFileSync(OUT));
  writeFileSync(OUT, text);
  console.log("→ " + OUT);
}
