// 오선보 가져오기(MusicXML → 정간보, js/mxl-import*.js)가 말이 되는지 검사한다.
//
//   node tools/check-mxl-import.mjs            (자세히: --verbose)
//
// 보는 것은 넷이다:
//   ① 표가 app.js와 같은가 — 율명·옥타브 앞머리·조 프리셋·특수 율명(가져오기는 app.js 없이 돌아서 한 벌 더 둔다)
//   ② 손으로 쓴 MusicXML 조각 — 붙임줄·셋잇단·쉼표·못갖춘마디·박자 바뀜·여러 파트·가사·꾸밈음·화음·
//      음계 밖 음·적을 수 없는 리듬·'중'+'청…' 붙여쓰기·.mxl 압축
//   ③ **왕복** — 리포에 있는 정간보 문서를 앱의 내보내기(app.js buildMusicXml → js/musicxml.js, 이름으로
//      떼어 와 그대로 돌린다)로 MusicXML로 만들고, 가져오기로 되돌린 뒤 다시 내보내 두 MusicXML의
//      정간마다 음높이·리듬을 견준다. 꾸밈음(붙임 시김새)은 가져오기가 버리므로 견주지 않는다.
//   ④ 가져온 선율은 편집기의 문법 검사(app.js melodyBadFlags)에 한 곳도 안 걸려야 한다 — 두 갈래
//      (절대음·오음 음계) 모두.
import { readFileSync, readdirSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { deflateRawSync } from "zlib";
import { loadApp } from "./lib/app-sandbox.mjs";
import { loadLinter } from "./lib/lint-doc.mjs";
import { mx, mx1 } from "./lib/mxl-fixtures.mjs";
import { makeRoundTrip } from "./lib/mxl-roundtrip.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VERBOSE = process.argv.includes("--verbose");
for (const f of ["mxl-zip", "mxl-import-xml", "mxl-import-score", "mxl-import-pitch", "mxl-import-cell",
                 "mxl-import-line", "mxl-import", "mxl-import-convert"]) await import(`../js/${f}.js`);
const CORE = globalThis.JGB_MXL_IMPORT_CORE;
const M = globalThis.JGB_MXL_IMPORT, P = globalThis.JGB_MXL_PITCH, Z = globalThis.JGB_MXL_ZIP;
const lint = await loadLinter();

let pass = 0, fail = 0;
function ok(label, cond, detail) {
  if (cond) { pass++; if (VERBOSE) console.log(`  ✓ ${label}`); }
  else { fail++; console.log(`  ✗ ${label}${detail ? "\n      " + detail : ""}`); }
}
function eq(label, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  ok(label, g === w, `나온 값: ${g}\n      바란 값: ${w}`);
}
const mel = (xml, opts) => M.convert(xml, Object.assign({ pitchMode: "absolute" }, opts)).doc.parts[0].melody;
const warnsOf = (xml, opts) => M.convert(xml, Object.assign({ pitchMode: "absolute" }, opts)).warnings.map((w) => w.msg).join(" / ");
const badCount = (text) => lint.badRuns(text).length;

// ─────────────────────────────────────────────────────────────────────────
console.log("① 표가 app.js와 같은가");
{
  const app = await loadApp(["const:SCALE", "const:OCT_ROWS", "const:JO_PRESETS", "const:SPECIAL_NOTES",
                             "octPrefix"], {});
  const src = readFileSync(join(ROOT, "js/app.js"), "utf8");
  const take = (name) => new Function(src.match(new RegExp("\\n  const " + name + " = ([\\s\\S]*?\\n  [}\\]]);"))[1]
    .replace(/^/, "return ").replace(/;$/, ""))();
  const SCALE = take("SCALE"), JO = take("JO_PRESETS"), SP = take("SPECIAL_NOTES");
  eq("12율 차례", P.SCALE, SCALE);
  [-2, -1, 0, 1, 2].forEach((o) => eq(`옥타브 ${o} 앞머리`, P.OCT_PREFIX[String(o)], app.fn("octPrefix")(o)));
  eq("조 프리셋", P.SCALES.map((s) => [s.id, s.name, s.notes]),
     Object.keys(JO).map((k) => [k, JO[k].label, JO[k].notes]));
  eq("특수 율명", Object.keys(P.SPECIAL).map((k) => P.SPECIAL[k]), Object.keys(SP));
}

// ─────────────────────────────────────────────────────────────────────────
console.log("② 손으로 쓴 조각");
{
  // 6/8 · divisions 2 → 정간 = 점4분음표 = 3. 황=E♭4
  const base = { div: 2, time: [6, 8], fifths: -3 };
  eq("점4분음표 정간: 4분+8분 = 황 - 태", mel(mx1([{ ...base, notes: ["E-4:2", "F4:1", "B-4:3"] }])), "황 - 태 | 임");
  eq("쉼표 + 음", mel(mx1([{ ...base, notes: ["r:1", "B-4:2", "C5:3"] }])), "쉼표 임 - | 남");
  eq("16분 여섯 = 3행 × 2칸", mel(mx1([{ div: 4, time: [6, 8], notes: ["E-4:1", "F4:1", "G4:1", "B-4:1", "C5:1", "E-5:1", "E-4:6"] }])),
     "황태 고임 남청황 | 황");
  eq("음이 정간을 넘어 이어지면 빈 정간", mel(mx1([{ ...base, notes: ["E-4:6", "F4:3", "r:3"] }], {})), "황 |  | 태 | 쉼표");
  // 2/4 · 4분음표 정간
  const q = { div: 6, time: [2, 4], fifths: -3 };
  eq("각을 넘는 연속 쉼은 처음에만 세모, 다음 쉼에는 새 세모", mel(mx1([
    { ...q, notes: ["r:6", "r:6"] }, { notes: ["r:6", "F4:6"] }, { notes: ["r:12"] }
  ]), { beatUnit: "quarter" }), "쉼표 | \n | 태\n쉼표 | ");
  eq("분박으로 넘어가는 쉼은 세모 없이 자리를 유지", mel(mx1([
    { ...q, notes: ["r:9", "F4:3"] }
  ]), { beatUnit: "quarter" }), "쉼표 | - 태");
  eq("4분음표 정간: 8분 둘 = 2행", mel(mx1([{ ...q, notes: ["E-4:3", "F4:3", "G4:6"] }]), { beatUnit: "quarter" }), "황 태 | 고");
  eq("셋잇단 8분 = 3행", mel(mx1([{ ...q, notes: ["E-4:2", "F4:2", "G4:2", "B-4:6"] }]), { beatUnit: "quarter" }), "황 태 고 | 임");
  eq("16분 넷 = 2행 × 2칸", mel(mx1([{ div: 4, time: [2, 4], notes: ["E-4:1", "F4:1", "G4:1", "B-4:1", "C5:4"] }]), { beatUnit: "quarter" }),
     "황태 고임 | 남");
  {
    const doc = M.convert(mx1([{ ...q, notes: ["E-4:3^@아", "E-4:3_@리", "F4:6@랑"] }]),
      { pitchMode: "absolute", beatUnit: "quarter" }).doc;
    eq("붙임줄의 소리는 잇고 두 음표의 가사는 따로 옮긴다", [doc.parts[0].melody, doc.parts[0].lyrics], ["황 | 태", "아 리 | 랑"]);
  }
  eq("붙임줄로 이은 같은 음은 한 음", mel(mx1([{ ...q, notes: ["E-4:3^", "E-4:3_", "F4:6"] }]), { beatUnit: "quarter" }), "황 | 태");
  {
    const xml = mx1([{ ...q, notes: ["E-4:6", "F4:6^"] }, { notes: ["F4:6_", "G4:6"] }]);
    eq("마디를 넘는 붙임줄 — 각 머리는 이음(빈 정간)", mel(xml, { beatUnit: "quarter" }), "황 | 태\n | 고");
    ok("… 그리고 경고", /붙임줄이 각 경계/.test(warnsOf(xml, { beatUnit: "quarter" })));
  }
  {
    const xml = mx1([{ ...q, implicit: true, notes: ["B-4:6"] }, { notes: ["E-4:6", "F4:6"] }]);
    const d = M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter" }).doc;
    eq("못갖춘마디 — 첫 각 1정간(gakBeats)", [d.controls.beats, d.controls.gakBeats], ["2", "1:1"]);
    eq("… 선율", d.parts[0].melody, "임\n황 | 태");
  }
  {
    const xml = mx1([{ div: 6, time: [3, 8], fifths: -3, implicit: true, notes: ["B-4:3"] }, { notes: ["E-4:9"] }]);
    eq("정간으로 안 떨어지는 못갖춘마디는 앞을 쉼표로", mel(xml, { beatUnit: "dotted-quarter" }), "쉼표 - 임\n황");
    eq("3/8은 저절로 8분음표 정간", mel(xml), "임\n황 |  | ");
  }
  {
    const xml = mx1([{ ...q, time: [3, 4], notes: ["E-4:6", "F4:6", "G4:6"] }, { time: [2, 4], notes: ["B-4:12"] }]);
    const d = M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter" }).doc;
    eq("박자 바뀜 — 각별 정간 수", [d.controls.beats, d.controls.gakBeats, d.controls.gakCount], ["3", "2:2", "2"]);
  }
  {
    const xml = mx({ title: "합주", parts: [
      { name: "대금", measures: [{ ...q, notes: ["E-4:6", "F4:6"] }] },
      { name: "가야금", measures: [{ ...q, notes: ["E-3:12"] }] }] });
    const d = M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter" }).doc;
    eq("여러 파트 → parts[] · 총보", [d.parts.length, d.parts.map((p) => p.name), d.controls.scoreView, d.controls.title],
       [2, ["대금", "가야금"], true, "합주"]);
    eq("… 둘째 파트(한 옥타브 아래)", d.parts[1].melody, "배황 | ");
    eq("… partIds로 하나만", M.convert(xml, { pitchMode: "absolute", partIds: ["P2"] }).doc.parts.map((p) => p.name), ["가야금"]);
  }
  {
    const xml = mx1([{ ...q, notes: ["E-4:3@아", "F4:3@리", "G4:6@랑"] }]);
    eq("가사 → 곁줄(행마다)", M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter" }).doc.parts[0].lyrics, "아 리 | 랑");
    eq("… lyricsToGyeotjul:false면 비움",
       M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter", lyricsToGyeotjul: false }).doc.parts[0].lyrics, "");
  }
  {
    const xml = mx1([{ ...q, notes: ["F4:0*g", "E-4:6", "G4:6", "B-4:6*c"] }]);
    eq("꾸밈음은 빼고 화음은 맨 위 음", mel(xml, { beatUnit: "quarter" }), "황 | 임");
    const w = warnsOf(xml, { beatUnit: "quarter" });
    ok("… 꾸밈음·화음 경고", /꾸밈음 1개/.test(w) && /화음 1곳/.test(w), w);
  }
  {
    const xml = mx1([{ ...q, staves: 2, notes: ["E-4:12", "<<12", "E-3:12/v5/s2"] }]);
    eq("두 보표면 위 보표만", mel(xml, { beatUnit: "quarter" }), "황 | ");
    ok("… 다른 보표 경고", /다른 성부·보표/.test(warnsOf(xml, { beatUnit: "quarter" })));
  }
  {
    // 32분음표 여덟은 정간 나눔(행·칸 셋까지)으로 못 적는다
    const xml = mx1([{ div: 8, time: [1, 4], notes: ["E-4:1", "F4:1", "G4:1", "B-4:1", "C5:1", "E-5:1", "F5:1", "G5:1"] }]);
    const r = M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter" });
    ok("적을 수 없는 리듬은 옮기고 경고한다(조용히 바꾸지 않는다)",
       r.warnings.some((w) => /옮겼습니다|뺐습니다/.test(w.msg)), JSON.stringify(r.warnings));
    eq("… 그래도 문법은 맞다", badCount(r.doc.parts[0].melody), 0);
  }
  {
    // 중(A♭4) 다음 청황(E♭5)을 한 행에 붙이면 '중청황'(두 옥타브 위 황)으로 읽힌다
    const xml = mx1([{ div: 4, time: [1, 4], notes: ["A-4:1", "E-5:1", "A-4:1", "E-5:1"] }]);
    const m = mel(xml, { beatUnit: "quarter" });
    ok("'중'+'청…'을 한 행에 붙여 쓰지 않는다", !/(^|[^배청])중청/.test(m), m);
  }
  {
    const xml = mx1([{ ...q, notes: ["E4:6", "F4:6"] }]);
    eq("절대음 — 음계 밖 음도 12율명", mel(xml, { beatUnit: "quarter" }), "대 | 태");
    const r = M.convert(xml, { pitchMode: "scale", scale: ["황", "태", "중", "임", "남"], beatUnit: "quarter" });
    ok("오음 음계 — 틀 밖 음은 가까운 율명 + 경고", r.warnings.some((w) => /음계 밖/.test(w.msg)) ||
       /^[황태중임남청배]/.test(r.doc.parts[0].melody), JSON.stringify(r));
  }
  {
    // 사장조 가락(G A B D E)은 황종 평조에 꼭 맞고, 중려 평조로 고르면 가장 낮은 음이 중 이상
    const xml = mx1([{ div: 1, time: [4, 4], notes: ["G4:1", "A4:1", "B4:1", "D5:1"] }, { notes: ["E5:1", "D5:1", "B4:1", "G4:1"] }]);
    const a = M.analyze(xml);
    const hp = a.scaleFits.find((s) => s.id === "hwang-pyeong");
    eq("analyze — 황종 평조에 다 들어맞는다", hp.fitRatio, 1);
    const r = M.convert(xml, { pitchMode: "scale", scale: ["중", "임", "무", "황", "태"], beatUnit: "quarter" });
    const names = r.doc.parts[0].melody.split(/[\s|\n]+/).filter(Boolean);
    ok("중려 평조 — 모든 음이 틀 안(중·임·무·황·태)", names.every((n) => /[중임무황태]$/.test(n)), names.join(" "));
    // 사장조 5음(도레미솔라)은 중려 평조(솔라도레미)에서 G=도=무로 앉는다. 옥타브는 가장 낮은 음이
    // 틀의 첫 음(중성 중)부터 한 옥타브 안 — 그래서 첫 음 G4는 (중성) 무.
    eq("… 가장 낮은 음이 중성 중~청고 안(G4 → 무)", names[0], "무");
    eq("… 문서의 조 프리셋", r.doc.controls.joPreset, "jung-pyeong");
  }
  {
    const xml = mx1([{ ...q, tempo: 90, notes: ["E-4:12"] }], { title: "빠르기" });
    const c = M.convert(xml, { pitchMode: "absolute", beatUnit: "quarter" }).doc.controls;
    eq("빠르기 — 4분음표 90 → 정간 90", [c.tempoBpm, c.tempoBpmGak], ["90", "90"]);
  }
  {
    // .mxl — zip 묶음(META-INF/container.xml이 가리키는 파일)
    const xml = mx1([{ ...q, notes: ["E-4:12"] }]);
    const bytes = zipOf([["META-INF/container.xml", `<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>`],
                         ["score.xml", xml]]);
    ok(".mxl 알아보기", Z.isZip(bytes));
    eq(".mxl 풀기 → 같은 XML", await Z.readMxl(bytes), xml);
  }
}

// 아주 작은 zip 만들개(deflate) — 검사 전용
function zipOf(files) {
  const enc = new TextEncoder();
  const locals = [], centrals = [];
  let off = 0;
  files.forEach(([name, text]) => {
    const nm = enc.encode(name), raw = enc.encode(text), data = deflateRawSync(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, data); centrals.push(ch, nm);
    off += 30 + nm.length + data.length;
  });
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

// ─────────────────────────────────────────────────────────────────────────
console.log("②-2 정간보 짜임 — 한 각 마디 수·못갖춘마디·대강·장단·악기");
{
  const q = { div: 6, time: [2, 4], fifths: -3 };
  const conv = (xml, o) => M.convert(xml, Object.assign({ pitchMode: "absolute", beatUnit: "quarter" }, o)).doc;
  {
    const mixed = mx1([6,4,4,6,3,2,2,3].map(b => ({ ...q, time:[b,4], notes:["E-4:" + b*6] })));
    const d = conv(mixed, { measuresPerGak: 4, barMode: "daegang" });
    eq("변박의 실제 마디 길이로 각 길이별 대강 구성", [d.controls.beats, d.controls.gakBeats, d.controls.daegang, d.controls.staffBar],
       ["20", "2:10", "6 4 4 6, 10: 3 2 2 3", "daegang"]);
  }
  const three = mx1([{ ...q, notes: ["E-4:12"] }, { notes: ["F4:12"] }, { notes: ["G4:12"] }]);
  {
    const d = conv(three, { measuresPerGak: 2 });
    eq("한 각 2마디 — 4정간 각, 끝 묶음은 쉼표로 채움", [d.controls.beats, d.controls.gakBeats, d.controls.gakCount], ["4", "", "2"]);
    eq("… 선율", d.parts[0].melody, "황 |  | 태 | \n고 |  | 쉼표 | ");
  }
  {
    const d = conv(three, { measuresPerGak: 0.5 });
    eq("한 각 ½마디 — 1정간 각 여섯", [d.controls.beats, d.controls.gakCount], ["1", "6"]);
    eq("… 선율", d.parts[0].melody, "황\n\n태\n\n고\n");
  }
  {
    const odd = mx1([{ ...q, time: [3, 4], notes: ["E-4:18"] }]);
    const r = M.convert(odd, { pitchMode: "absolute", beatUnit: "quarter", measuresPerGak: 0.5 });
    eq("½ — 홀수 정간 마디는 가르지 않음", r.doc.controls.beats, "3");
    ok("… 그리고 알림", r.warnings.some((w) => /홀수/.test(w.msg)));
  }
  const pick = mx1([{ ...q, implicit: true, notes: ["B-4:6"] }, { notes: ["E-4:6", "F4:6"] }, { notes: ["G4:12"] }]);
  {
    const d = conv(pick, { pickupMode: "pad" });
    eq("못갖춘마디 — 온 각으로 채우기(앞 쉼표)", [d.controls.beats, d.controls.gakBeats, d.parts[0].melody],
       ["2", "", "쉼표 | 임\n황 | 태\n고 | "]);
  }
  {
    const d = conv(pick, { pickupMode: "pad", measuresPerGak: 2 });
    eq("… 한 각 2마디면 못갖춘마디도 4정간 각", [d.controls.beats, d.controls.gakBeats, d.controls.gakCount], ["4", "", "2"]);
    eq("… 선율", d.parts[0].melody, "쉼표 |  |  | 임\n황 | 태 | 고 | ");
  }
  {
    const d = conv(pick, { measuresPerGak: 2 });
    eq("짧은 첫 각 + 한 각 2마디", [d.controls.beats, d.controls.gakBeats, d.controls.gakCount], ["4", "1:1", "2"]);
  }
  {
    const r = M.convert(three, { pitchMode: "absolute", beatUnit: "quarter", measuresPerGak: 2,
      daegang: "2 2", jangdan: "{덩} | {덕} | {쿵} | {덕}", instrument: "대금" });
    eq("대강·장단·악기", [r.doc.controls.daegang, r.doc.daegangAuto, r.doc.controls.wantJangdan, r.doc.jangdan, r.doc.parts[0].instrument],
       ["2 2", "", true, "{덩} | {덕} | {쿵} | {덕}", "대금"]);
    const bad = M.convert(three, { pitchMode: "absolute", beatUnit: "quarter", daegang: "3 3", jangdan: "덩 | 덕 | 쿵" });
    eq("… 합이 안 맞는 대강·칸 수가 다른 장단은 싣지 않음", [bad.doc.controls.daegang, bad.doc.jangdan, bad.doc.controls.wantJangdan], ["", "", false]);
    ok("… 그리고 알림 둘", bad.warnings.filter((w) => /대강 분절|장단의 정간 수/.test(w.msg)).length === 2);
    const d12 = conv(mx1([{ div: 1, time: [12, 4], fifths: -3, notes: ["E-4:12"] }]), {});
    eq("대강을 비우면 편집기 기본(12정간 → 3 3 3 3)", [d12.controls.beats, d12.controls.daegang, d12.daegangAuto], ["12", "3 3 3 3", "3 3 3 3"]);
  }
  {
    const src = readFileSync(join(ROOT, "js/app.js"), "utf8");
    const m = src.match(/const DAEGANG_PRESET = (\{[^}]*\});/);
    eq("대강 기본표가 app.js와 같음", CORE.DAEGANG_PRESET, new Function("return " + m[1])());
  }
}

// ─────────────────────────────────────────────────────────────────────────
console.log("③ 왕복 — 정간보 → (앱의 내보내기) → MusicXML → (가져오기) → 정간보 → MusicXML");
const rt = await makeRoundTrip(lint);
const scaleTot = { pitch: { cells: 0, same: 0, plainCells: 0, plainSame: 0 },
                   rhythm: { cells: 0, same: 0, plainCells: 0, plainSame: 0 }, fit: 0, docs: 0, pure: 0 };
const CORPORA = [["samples", "samples"], ["교과서 표준악보", "교과서표준악보집/_우물사이"],
                 ["국악원 OMR", "국악원OMR데이터셋/_우물사이"]];
const totals = { cells: 0, same: 0, plainCells: 0, plainSame: 0, docs: 0, bad: 0, scaleBad: 0, scaleOut: 0 };
for (const [label, dir] of CORPORA) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) { console.log(`    (${label}: 폴더 없음 — 건너뜀)`); continue; }
  const files = readdirSync(abs).filter((f) => f.endsWith(".jgb.json"));
  const sum = { cells: 0, same: 0, plainCells: 0, plainSame: 0, bad: 0, miss: [], plainMiss: [] };
  for (const f of files) {
    const doc = JSON.parse(readFileSync(join(abs, f), "utf8"));
    const r = rt.run(doc, M);
    sum.cells += r.cells; sum.same += r.same; sum.bad += r.bad;
    sum.plainCells += r.plainCells; sum.plainSame += r.plainSame;
    if (r.plainExample) sum.plainMiss.push(`${f.replace(".jgb.json", "")} — ${r.plainExample}`);
    if (r.same < r.cells) sum.miss.push(`${f.replace(".jgb.json", "")} ${r.cells - r.same}/${r.cells}` + (r.example ? ` 예: ${r.example}` : ""));
    // 오음 음계 갈래 — 가장 잘 맞는 틀로
    const best = M.analyze(r.xml).scaleFits.slice().sort((a, b) => b.fitRatio - a.fitRatio)[0];
    const sc = rt.runScale(doc, M, best.scale);
    totals.scaleBad += sc.bad;
    ["cells", "same", "plainCells", "plainSame"].forEach((k) => {
      scaleTot.pitch[k] += sc.pitch[k]; scaleTot.rhythm[k] += sc.rhythm[k];
    });
    scaleTot.fit += best.fitRatio; scaleTot.docs++; if (best.fitRatio === 1) scaleTot.pure++;
    sc.doc.parts.forEach((p) => {
      const set = new Set(best.scale);
      totals.scaleOut += (p.melody.match(/(하하배|하배|중청|배|청)?[황대태협고중유임이남무응]/g) || [])
        .filter((t) => !set.has(t.replace(/^(하하배|하배|중청|배|청)/, ""))).length;
    });
  }
  totals.cells += sum.cells; totals.same += sum.same; totals.docs += files.length; totals.bad += sum.bad;
  totals.plainCells += sum.plainCells; totals.plainSame += sum.plainSame;
  const pct = (a, b) => (100 * a / Math.max(1, b)).toFixed(2) + "%";
  console.log(`    ${label}: ${files.length}곡 · 정간 ${sum.cells} 중 ${sum.same} 일치 (${pct(sum.same, sum.cells)})` +
              ` · 시김새 없는 정간 ${sum.plainCells} 중 ${sum.plainSame} (${pct(sum.plainSame, sum.plainCells)})`);
  sum.plainMiss.slice(0, 5).forEach((m) => console.log("      ! 시김새 없는 정간 어긋남: " + m));
  if (VERBOSE || sum.miss.length <= 5) sum.miss.slice(0, VERBOSE ? 99 : 5).forEach((m) => console.log("      · " + m));
  else console.log(`      · 어긋난 곡 ${sum.miss.length}개 (--verbose로 보기) — ${sum.miss.slice(0, 3).join(" | ")}`);
}
const rate = totals.same / Math.max(1, totals.cells);
const plainRate = totals.plainSame / Math.max(1, totals.plainCells);
console.log(`    합계: ${totals.docs}곡 · 정간 ${totals.cells} 중 ${totals.same} 일치 (${(100 * rate).toFixed(2)}%)` +
            ` · 시김새 없는 정간 ${totals.plainCells} 중 ${totals.plainSame} (${(100 * plainRate).toFixed(2)}%)`);
// 시김새가 정간을 고르지 않게 가르는 자리(느니 1:2·1:1·… 붙임 seq)는 정간 나눔으로 못 적는다 —
// 가져오기는 시김새를 만들지 않으므로(1판) 거기만 어긋날 수 있다. 시김새 없는 정간은 다 맞아야 한다.
eq("왕복 — 시김새 없는 정간은 모두 일치(절대음)", totals.plainSame, totals.plainCells);
ok("왕복 — 전체 일치율 98.5% 이상(시김새 정간 포함)", rate >= 0.985, `${(100 * rate).toFixed(2)}%`);

{
  const pct = (a, b) => (100 * a / Math.max(1, b)).toFixed(2) + "%";
  console.log(`    오음 음계 갈래(곡마다 가장 잘 맞는 틀): 평균 들어맞음 ${pct(scaleTot.fit, scaleTot.docs)} · 다 맞는 곡 ${scaleTot.pure}/${scaleTot.docs}`);
  console.log(`      리듬 일치 ${pct(scaleTot.rhythm.same, scaleTot.rhythm.cells)} (시김새 없는 정간 ${pct(scaleTot.rhythm.plainSame, scaleTot.rhythm.plainCells)})` +
              ` · 음높이(원음 + 이조량) 일치 ${pct(scaleTot.pitch.same, scaleTot.pitch.cells)} (시김새 없는 정간 ${pct(scaleTot.pitch.plainSame, scaleTot.pitch.plainCells)})`);
  eq("오음 음계 — 시김새 없는 정간의 리듬은 모두 일치", scaleTot.rhythm.plainSame, scaleTot.rhythm.plainCells);
}

console.log("④ 가져온 선율의 문법");
eq("절대음 — 편집기 문법 검사에 걸린 곳", totals.bad, 0);
eq("오음 음계 — 편집기 문법 검사에 걸린 곳", totals.scaleBad, 0);
eq("오음 음계 — 고른 틀 밖의 율명", totals.scaleOut, 0);

console.log(`\n${fail ? "✗" : "✓"} ${pass}개 통과 · ${fail}개 실패`);
process.exit(fail ? 1 : 0);
