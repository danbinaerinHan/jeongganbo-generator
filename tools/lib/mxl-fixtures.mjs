// 오선보 가져오기 검사(tools/check-mxl-import.mjs)가 쓰는 손으로 쓴 MusicXML 조각 만들개.
//
// 음표 하나를 짧은 글로 적는다:  "E-4:2"  = E♭4, 길이 2(divisions 단위)
//   음이름 C~B · 임시표 # / - (겹은 ## / --) · 옥타브 숫자 · ":" 길이
//   "r:2" 쉼표 · 뒤에 붙이는 표시:  ^ 붙임줄 시작 · _ 붙임줄 끝 · *g 꾸밈음(길이 없음) · *c 화음
//   · @가사 · /v2 성부 2 · /s2 보표 2
//   보기: "G4:1^@아" · "B-4:2_" · "D5:0*g" · "C5:2*c"

const STEP = /^([A-G])(#{1,2}|-{1,2})?(-?\d)$/;

function noteXml(spec) {
  const [head, ...flagParts] = spec.split("*");
  const flags = flagParts.join("*");
  const lyric = (head.match(/@([^/^_]*)/) || [])[1];
  const voice = (head.match(/\/v(\d+)/) || [])[1] || "1";
  const staff = (head.match(/\/s(\d+)/) || [])[1];
  const core = head.replace(/@[^/^_]*/, "").replace(/\/[vs]\d+/g, "");
  const tieStart = core.includes("^"), tieStop = core.includes("_");
  const [pitchStr, durStr] = core.replace(/[\^_]/g, "").split(":");
  const out = ["<note>"];
  if (flags.includes("g")) out.push("<grace/>");
  if (flags.includes("c")) out.push("<chord/>");
  if (pitchStr === "r") out.push("<rest/>");
  else {
    const m = STEP.exec(pitchStr);
    if (!m) throw new Error("음 표기를 못 읽음: " + spec);
    const alter = !m[2] ? 0 : m[2][0] === "#" ? m[2].length : -m[2].length;
    out.push(`<pitch><step>${m[1]}</step>${alter ? `<alter>${alter}</alter>` : ""}<octave>${m[3]}</octave></pitch>`);
  }
  if (!flags.includes("g")) out.push(`<duration>${durStr}</duration>`);
  if (tieStop) out.push(`<tie type="stop"/>`);
  if (tieStart) out.push(`<tie type="start"/>`);
  out.push(`<voice>${voice}</voice>`);
  if (staff) out.push(`<staff>${staff}</staff>`);
  if (tieStart || tieStop) {
    out.push(`<notations>${tieStop ? '<tied type="stop"/>' : ""}${tieStart ? '<tied type="start"/>' : ""}</notations>`);
  }
  if (lyric) out.push(`<lyric number="1"><syllabic>single</syllabic><text>${lyric}</text></lyric>`);
  out.push("</note>");
  return out.join("");
}

// measure = { time:[beats,type]?, div?, implicit?, backup?, notes:[…] } — notes 안에 "<<3"을 넣으면 <backup>3
function measureXml(m, i) {
  const attrs = [];
  if (m.div) attrs.push(`<divisions>${m.div}</divisions>`);
  if (m.fifths != null) attrs.push(`<key><fifths>${m.fifths}</fifths></key>`);
  if (m.time) attrs.push(`<time><beats>${m.time[0]}</beats><beat-type>${m.time[1]}</beat-type></time>`);
  if (m.staves) attrs.push(`<staves>${m.staves}</staves>`);
  const body = m.notes.map((n) => n.startsWith("<<") ? `<backup><duration>${n.slice(2)}</duration></backup>` : noteXml(n));
  return `<measure number="${i + 1}"${m.implicit ? ' implicit="yes"' : ""}>` +
    (attrs.length ? `<attributes>${attrs.join("")}</attributes>` : "") +
    (m.tempo ? `<direction><sound tempo="${m.tempo}"/></direction>` : "") + body.join("") + "</measure>";
}

export function mx({ title = "검사", parts }) {
  const list = parts.map((p, i) => `<score-part id="P${i + 1}"><part-name>${p.name || ""}</part-name></score-part>`);
  const body = parts.map((p, i) => `<part id="P${i + 1}">${p.measures.map(measureXml).join("")}</part>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n` +
    `<score-partwise version="4.0"><work><work-title>${title}</work-title></work><part-list>${list.join("")}</part-list>${body.join("")}</score-partwise>`;
}

// 한 파트짜리 지름길
export function mx1(measures, extra = {}) {
  return mx({ title: extra.title, parts: [{ name: extra.name || "", measures }] });
}
