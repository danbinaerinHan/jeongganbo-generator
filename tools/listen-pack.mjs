// 로컬 감상 서버에서 정간보와 정렬한 녹음만 골라 저장소 밖에 스트리밍용 파일을 만든다.
// FFMPEG=... node tools/listen-pack.mjs http://127.0.0.1:4187
import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import vm from "node:vm";
import { audioLanes, gayageumBook } from "./listen-gayageum.mjs";
const exec = promisify(execFile);
const base = new URL(process.argv[2] || "http://127.0.0.1:4176");
if (base.hostname !== "127.0.0.1") throw Error("로컬 서버 주소를 지정하세요.");
const root = join(homedir(), "data", "nia-gugak");
const out = join(root, "stream-v1");
fs.mkdirSync(out, { recursive: true, mode: 0o700 });
const lib = {};
for (const name of ["timing", "sync"]) vm.runInNewContext(fs.readFileSync(new URL("../js/listen-" + name + ".js", import.meta.url), "utf8"), lib);
const sync = lib.JGB_LISTEN_SYNC;
const rows = (await (await fetch(new URL("/nia/songs", base))).json()).songs;
const songs = [], queue = [];
for (const { num, title, score, pub, duration, tracks } of rows) {
  if (!lib.JGB_LISTEN_TIMING[num] || !score || !pub) continue;
  const doc = await (await fetch(new URL("/nia/score/" + encodeURIComponent(score), base))).json();
  const beats = sync.gakBeatsOf(doc);
  const playback = sync.forListening({ num, score, duration });
  if (!sync.guessAnchors(playback, [], beats).at(-1)?.end) throw Error(num);
  const keep = new Set(["master", ...doc.parts.map(p => p.instrument || p.name)]);
  if (doc.controls.wantJangdan && /[^\s|]/.test(doc.jangdan || "")) keep.add("장구");
  const list = tracks.filter(n => keep.has(n));
  if (list[0] !== "master" || list.length < 2) throw Error(num);
  songs.push({ num, title, score, pub, duration: playback.duration, tracks: list });
  list.forEach((track, i) => queue.push({ num, track, duration, i }));
}
if (songs.length !== Object.keys(lib.JGB_LISTEN_TIMING).length) throw Error("녹음 또는 게시된 악보가 빠졌습니다.");
// 48kHz MPEG-1 Layer III, 고정 길이 프레임과 독립적인 비트 저장. 350프레임=8.4초.
// 구간마다 앞 3프레임과 인코더·디코더 지연 1105샘플을 재생기에서 걷어낸다.
async function encode() {
  while (queue.length) {
    const { num, track, duration, i } = queue.shift();
    const f = join(root, "m4a", num, track + ".m4a");
    const path = join(out, num + "-" + i + ".bin");
    if (fs.existsSync(path) && fs.statSync(path).mtimeMs > fs.statSync(f).mtimeMs) continue;
    const rate = i ? 96 : 128;
    await exec(process.env.FFMPEG || "ffmpeg", ["-loglevel","error","-i",f,"-map_metadata","-1","-af",
      "aresample=48000,adelay=3456S:all=1,apad=pad_dur=0.25", "-c:a","libmp3lame","-ar","48000",
      "-b:a",rate+"k","-reservoir","0","-write_xing","0","-id3v2_version","0","-f","mp3","-y",path+".part"]);
    const data = fs.readFileSync(path+".part");
    const bytes = rate * 3;
    if (data.length % bytes || data.length / bytes < Math.ceil(duration / 0.024) + 4) throw Error(path);
    for (let j = 0; j < data.length; j += bytes) {
      if (data[j] !== 255 || data[j+1] !== 251 || data[j+2] !== (i ? 0x74 : 0x94)) throw Error(path+" @ "+j);
    }
    fs.renameSync(path+".part", path);
  }
}
fs.writeFileSync(join(out, "songs.json"), JSON.stringify({ songs, gayageum: audioLanes(gayageumBook(), songs) }));
console.log(songs.length, queue.length);
await Promise.all(Array.from({ length: 5 }, encode));
console.log("준비 완료", out);
