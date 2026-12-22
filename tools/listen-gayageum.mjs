// 원보 대조용 이미지와 악보는 로컬에 두고, 감상에 쓰는 주법만 전송한다.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const home = new URL("../시안/가야금-곁줄/", import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, home), "utf8"));
const digest = text => createHash("sha256").update(text).digest("hex");
const rows = text => text.split("\n");
const cells = line => line.split("|").length;

export function gayageumBook() {
  if (!existsSync(new URL("lanes.json", home))) return {};
  const lanes = read("lanes.json");
  return Object.fromEntries(read("summary.json").pieces.map(({ title, path }) => {
    const { lyrics, melodySHA256 } = lanes[title];
    const { melody } = read(path).parts[0];
    assert.equal(digest(melody), melodySHA256, title);
    assert.deepEqual(rows(lyrics).map(cells), rows(melody).map(cells), title);
    return [title, { melody, lyrics, melodySHA256 }];
  }));
}

// 같은 악보를 여러 장의 음원에서 사용한다. 선율은 공유마당에서 원래대로 받는다.
export function audioLanes(book, songs) {
  const names = new Set(songs.map(song => song.score || song.omr?.replace(/^영산회상 /, "현악영산회상 ")));
  return Object.fromEntries(Object.entries(book).filter(([title]) => names.has(title))
    .map(([title, { lyrics, melodySHA256 }]) => [title, { lyrics, melodySHA256 }]));
}

export function concertLanes(doc, key, book) {
  const title = doc.controls.title;
  const source = book[title === "현악도드리" ? "웃도드리" : title];
  if (!source) return doc;
  const parts = doc.parts.map(part => {
    if (part.instrument !== "가야금" || /[^|\s-]/.test(part.lyrics || "")) return part;
    const original = rows(source.melody), markings = rows(source.lyrics), played = rows(part.melody);
    // 원보 각 번호는 1부터 시작한다. 길군악처럼 앞부분만 연주한 곡도 있다.
    const order = played.map((_, i) => (doc.sourceGaks?.[i] ?? i + 1) - 1);
    if (!doc.sourceGaks && key === "YYGyC1qnr78") {
      if (title === "천년만세 양청도드리") order.splice(59, 0, ...order.splice(63, 1));
      if (title === "천년만세 우조가락도드리") order.splice(18, 0, ...order.splice(26, 1));
    }
    const lyrics = order.map((index, i) => {
      const where = key + " " + title + " " + (i + 1) + "각";
      assert.equal(original[index]?.replace(/\s/g, ""), played[i].replace(/\s/g, ""), where);
      assert.equal(cells(markings[index]), cells(played[i]), where);
      return markings[index];
    }).join("\n");
    return { ...part, lyrics };
  });
  return { ...doc, parts };
}
