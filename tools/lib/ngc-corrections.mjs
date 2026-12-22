// 정악보의 곡·악기·각·정간으로 교정한다. 번호는 원보처럼 1부터 센다.
// 원보 발췌와 교정 목록은 국악원OMR데이터셋/_교정에만 둔다.
const canonical = title => title.normalize("NFC").replace(/^영산회상 /, "현악영산회상 ");

export function applyNgcCorrections(docs, sheet) {
  if (sheet?.version !== 1 || !Array.isArray(sheet.cells)) throw new Error("알 수 없는 정간 교정 목록입니다.");
  const byTitle = new Map();
  for (const doc of docs) {
    const title = canonical(doc.controls.title);
    if (byTitle.has(title)) throw new Error("곡 이름 중복 " + title);
    byTitle.set(title, doc);
  }
  const changed = new Map();
  const seen = new Set();
  let applied = 0;
  for (const { title, instrument, gak, cell, before, after } of sheet.cells) {
    const where = [canonical(title), instrument, gak + "각", cell + "정간"].join(" ");
    if (seen.has(where)) throw new Error("교정 위치 중복 " + where);
    seen.add(where);
    if (![gak, cell].every(n => Number.isSafeInteger(n) && n > 0) ||
        ![before, after].every(t => typeof t === "string" && !/[|\r\n]/.test(t) && t.trim() === t)) {
      throw new Error("교정값 형식 오류 " + where);
    }
    const parts = byTitle.get(canonical(title))?.parts.filter(p => p.instrument === instrument);
    if (parts?.length !== 1) throw new Error("파트를 하나로 정할 수 없습니다. " + where);
    const part = parts[0];
    if (!changed.has(part)) changed.set(part, part.melody.split("\n").map(s => s.split("|")));
    const row = changed.get(part)[gak - 1];
    const old = row?.[cell - 1];
    if (old == null) throw new Error("악보 범위 밖 " + where);
    if (old.trim() === after) continue;
    if (old.trim() !== before) throw new Error("교정 전과 다른 내용 " + where + " " + old.trim());
    // 빈칸을 지우더라도 구분자 두 개가 붙어 각 경계(||)로 읽히면 안 된다.
    row[cell - 1] = (cell > 1 ? " " : "") + after + (cell < row.length ? " " : "");
    applied++;
  }
  // 모든 위치를 확인한 뒤 한꺼번에 반영한다. 곁줄과 레이아웃은 그대로 둔다.
  for (const [part, rows] of changed) part.melody = rows.map(row => row.join("|")).join("\n");
  return applied;
}
