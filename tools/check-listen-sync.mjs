// 감상 도구의 시간 셈(js/listen-sync.js) 검사 — node tools/check-listen-sync.mjs
import { readFileSync } from "fs";
import vm from "vm";
import assert from "assert/strict";

const box = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL("../js/listen-timing.js", import.meta.url), "utf8"), box);
vm.runInNewContext(readFileSync(new URL("../js/listen-sync.js", import.meta.url), "utf8"), box);
const S = box.module.exports;
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);

// 각별 정간 수: 기본 20, 첫 각 15
const doc = { controls: { beats: 20, gakBeats: "1:15", gakCount: 3 }, parts: [{ melody: "a\nb\nc" }] };
const beats = S.gakBeatsOf(doc);
eq(beats, [15, 20, 20], "gakBeats 예외");
eq(S.gakStarts(beats), [0, 15, 35, 55], "각 시작");

// 맞춤 둘: 0초=0각, 15초=1각 → 1정간/초
const A = [{ t: 0, gak: 0 }, { t: 15, gak: 1 }];
eq(S.spotAt(-1, A, beats), null, "첫 맞춤 앞은 비움");
eq(S.spotAt(0, A, beats), { gak: 0, cell: 0 }, "시작");
eq(S.spotAt(14.9, A, beats), { gak: 0, cell: 14 }, "첫 각 끝");
eq(S.spotAt(15, A, beats), { gak: 1, cell: 0 }, "둘째 각 시작");
eq(S.spotAt(20.5, A, beats), { gak: 1, cell: 5 }, "끝 뒤는 마지막 빠르기로");
eq(S.spotAt(60, A, beats), null, "곡 끝을 넘으면 비움");
// 각 길이가 달라도 정간 단위로 보간한다: 0초=1각, 10초=2각 → 2정간/초
eq(S.spotAt(5, [{ t: 0, gak: 1 }, { t: 10, gak: 2 }], beats), { gak: 1, cell: 10 }, "정간 단위 보간");
// 맞춤 하나면 fallbackRate
eq(S.spotAt(3, [{ t: 1, gak: 2 }], beats, 2), { gak: 2, cell: 4 }, "맞춤 하나");

// 소수 자리: 2.25초 = 2.25정간 → 0각 2정간의 1/4 지점. 각 경계(15정간)는 다음 각의 맨 위
eq(S.posAt(2.25, A, beats), 2.25, "소수 자리");
eq(S.spotOfPos(2.25, beats), { gak: 0, cell: 2, frac: 0.25 }, "정간 안 몫");
eq(S.spotOfPos(15, beats), { gak: 1, cell: 0, frac: 0 }, "각 경계");
eq(S.spotOfPos(55, beats), null, "곡 끝");

// 짐작: 같은 정간보를 길이 1:1로 나눈 두 음원
const sib = [{ num: "0001", duration: 100 }, { num: "0002", duration: 100 }];
const b4 = [10, 10, 10, 10];
eq(S.guessAnchors(sib[0], sib, b4), [{ t: 0, gak: 0 }, { t: 100, gak: 2 }], "앞 음원");
eq(S.guessAnchors(sib[1], sib, b4), [{ t: 0, gak: 2 }, { t: 100, gak: 4 }], "뒤 음원");

// 장이 빠져도 그 음원의 범위를 쓴다. 수록본이나 정간 수가 달라지면 녹음별 값을 쓰지 않는다.
function recorded(num, beats, changes) {
  const r = box.JGB_LISTEN_TIMING[num];
  const song = { num, score: r.name, duration: r.duration, ...changes };
  return S.guessAnchors(song, [song], beats);
}
const pyeong = Array(17).fill(20);
eq(recorded("0008", pyeong)[0].gak, 11, "평조회상 상령산 4장");
eq(recorded("0008", pyeong, { duration: 230 })[0].gak, 0, "다른 길이");
eq(recorded("0008", pyeong, { score: "다른 악보" })[0].gak, 0, "다른 악보");
eq(recorded("0008", [...pyeong.slice(1), 18])[0].gak, 0, "달라진 정간 수");
const sang = [15, ...Array(13).fill(20)], first = recorded("0001", sang);
eq(S.spotAt(8.5, first, sang), null, "장단 전주");
eq(S.spotAt(17.6, first, sang), { gak: 0, cell: 5 }, "피리 진입");
eq(S.spotAt(24.8, first, sang), { gak: 0, cell: 9 }, "대금 진입");
eq(S.spotAt(35.55, first, sang), { gak: 1, cell: 0 }, "둘째 각");
eq(S.spotAt(41, first, sang), { gak: 1, cell: 6 }, "각 안의 빠르기 변화");
eq(S.spotAt(130, first, sang), null, "반복 전주");
eq(S.spotAt(136.35, first, sang), { gak: 0, cell: 0 }, "두 번째 연주");

eq(S.prevGak(0, 0, first), -1, "첫 전주에 이전 각 없음");
eq(S.prevGak(35.55, 1, first), 0, "둘째 각에서 첫 각을 표시");
eq(S.prevGak(130, 0, first), 3, "반복 전주에는 직전 연주의 마지막 각");
eq(S.prevGak(136.35, 0, first), 3, "두 번째 연주 시작");
eq(S.prevGak(0, 11, recorded("0008", pyeong)), -1, "장 중간부터 시작하는 녹음의 첫 각");
eq(S.prevGak(217.8, 16, recorded("0008", pyeong)), 15, "마지막 여운에도 이전 각 유지");

const garak = [...Array(9).fill(10), 8], third = recorded("0036", garak);
eq(third.length, 18, "가락덜이 3장 아홉 번");
for (let k = 1; k < 9; k++) {
  const t = third[2 * k].t;
  eq(S.spotAt(t - 0.001, third, garak), { gak: 9, cell: 7 }, "반복 직전");
  eq(S.nextGak(t - 0.001, 9, third), 7, "반복 미리 보기");
  eq(S.prevGak(t, 7, third), 9, "반복할 때 이전에 들은 마지막 각");
  eq(S.spotAt(t, third, garak), { gak: 7, cell: 0 }, "같은 시각에 처음으로");
}
eq(S.nextGak(325, 9, third), -1, "마지막 연주에는 미리 보기 없음");
eq(S.spotAt(326, third, garak), null, "마지막 여운");
const ujo = Array(36).fill(12);
ujo[26] = 6;
const moved = recorded("0048", ujo);
for (const [t, gak, next] of [[108.1,17,26], [108.2,26,18], [111.2,18,19], [159.1,25,27], [159.2,27,28]]) {
  eq(S.spotAt(t, moved, ujo).gak, gak, "우조가락도드리 연주 순서");
  eq(S.nextGak(t, gak, moved), next, "우조가락도드리 다음 각");
}

for (const [t, gak, prev] of [[108.2,26,17], [111.2,18,26], [159.2,27,25]]) {
  eq(S.prevGak(t, gak, moved), prev, "우조가락도드리 실제 연주 순서로 이전 각 표시");
}

// 원본과 감상용 길이 모두 검사한다. 전주·장 구분을 유지하고 두 번째 연주로 이동하지 않는다.
const catalog = Object.values(box.JGB_LISTEN_TIMING);
eq(catalog.filter(r => r.firstEnd).length, 22, "첫 연주까지만 제공하는 녹음 수");
for (const r of catalog) {
  const raw = { num: r.num, score: r.name, duration: r.duration };
  const song = S.forListening(raw);
  assert.equal(!!song.firstOnly, r.count > 1, r.num);
  assert.equal(song.duration, r.firstEnd || r.duration, r.num);
  assert.equal(S.forListening({ ...raw, duration: song.duration }).duration, song.duration);
  assert.equal(raw.duration, r.duration);
  if (!r.firstEnd) continue;
  assert.ok(song.duration > r.start && song.duration < r.duration, r.num);
  const beats = Array(r.size).fill(1);
  beats[r.to - 1] += r.cells - (r.to - r.from);
  const firstPlay = S.guessAnchors(song, [song], beats);
  eq(firstPlay.filter(a => a.end).length, 1, r.num + " 한 번만 연주");
  eq(firstPlay[0].t, Math.round(r.start * 1e6) / 1e6, r.num + " 진입 시각 유지");
  eq(firstPlay.at(-1).gak, r.to, r.num + " 마지막 각 유지");
  assert.ok(firstPlay.at(-1).t <= r.firstEnd);
  eq(S.nextGak(r.firstEnd - 1, r.to - 1, firstPlay), -1, r.num + " 반복 예고 없음");
  eq(S.spotAt(song.duration, firstPlay, beats), null, r.num + " 끝");
}
const cut = S.forListening({ num: "0001", score: "관악영산회상 상령산", duration: 255.6 });
eq(cut.duration, 127.32, "상령산 1장 두 번째 장구 진입 전 종료");
eq(S.spotAt(35.55, S.guessAnchors(cut, [cut], sang), sang), { gak: 1, cell: 0 }, "상령산 첫 연주 정렬 유지");
eq(S.forListening({ ...cut, duration: 300 }).duration, 300, "다른 녹음에는 적용하지 않음");

// 녹음별 표의 단위, 연주 범위, 경계 순서 검사. 음원 파일 없이도 실행한다.
for (const r of Object.values(box.JGB_LISTEN_TIMING)) {
  assert.ok(0 <= r.from && r.from < r.to && r.to <= r.size, r.num);
  assert.ok(r.start >= 0 && r.unit > 0 && r.count >= 1, r.num);
  const pts = r.points || [[0, 0], [r.cells, r.cells]];
  eq(pts[0], [0, 0], r.num);
  eq(pts.at(-1)[1], r.cells, r.num);
  const length = pts.at(-1)[0] * r.unit;
  const period = r.period || length;
  assert.ok(period >= length && r.start + (r.count - 1) * period + length <= r.duration + 0.25, r.num);
  for (let i = 1; i < pts.length; i++) {
    const [pulse, cell] = pts[i], [prev, before] = pts[i - 1];
    assert.ok(pulse >= prev && cell >= 0 && cell <= r.cells, r.num);
    assert.ok(pulse === prev || cell > before, r.num);
  }
}
console.log("check-listen-sync: 통과");
