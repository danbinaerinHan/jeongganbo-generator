#!/usr/bin/env node
// 메모리 안에 새 PostgreSQL을 만든다. 서버 주소·계정이 필요 없다.
// tmp=$(mktemp -d) && npm install --prefix "$tmp" @electric-sql/pglite@0.6.4
// NODE_PATH="$tmp/node_modules" node tools/check-board-images-sql.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite");
const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");
const db = new PGlite({ extensions: { pgcrypto } });
const sql = name => readFileSync(new URL("../server/" + name + ".sql", import.meta.url), "utf8");
const ask = async (expr, ...args) => Object.values((await db.query("select " + expr, args)).rows[0])[0];
const fails = (code, promise) => assert.rejects(promise, { code });
const key = "a".repeat(48), other = "b".repeat(48);
const uid = "00000000-0000-4000-8000-000000000001";
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAASABIAAD/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9sAQwACAgICAgIDAgIDBQMDAwUGBQUFBQYIBgYGBgYICggICAgICAoKCgoKCgoKDAwMDAwMDg4ODg4PDw8PDw8PDw8P/90ABAAB/9oACAEBAAA/APwDr//Z";

// 1×1 JPEG의 주석 구간을 늘려 정확히 512KiB와 1바이트 초과를 검사한다.
function sizedJPEG(bytes) {
  const b = Buffer.from(jpeg.split(",")[1], "base64");
  const chunks = [b.subarray(0, 20)];
  for (let left = bytes - b.length; left > 0;) {
    const comment = Buffer.alloc(Math.min(left, 65536), 32);
    comment.writeUInt16BE(0xfffe);
    comment.writeUInt16BE(comment.length - 2, 2);
    chunks.push(comment);
    left -= comment.length;
  }
  return "data:image/jpeg;base64," + Buffer.concat([...chunks, b.subarray(20)]).toString("base64");
}

try {
  // Supabase에서 주는 역할과 auth.uid()만 대역이다. 실제 권한 검사·운영 기록·IP별 제한을 쓴다.
  await db.exec(`create role anon; create role authenticated; create schema extensions; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
  await db.exec(sql("schema"));
  const definitions = async () => (await db.query(`select proname, pg_get_functiondef(oid) as def
    from pg_proc where pronamespace = 'public'::regnamespace
    and (proname = 'board_get' or proname like '%board%image%') order by proname`)).rows;
  const fresh = await definitions();
  // 그림 기능이 없던 상태에서 기존 글과 댓글이 있는 경우를 재현한다.
  await db.exec(`insert into public.admins(uid) values ('${uid}');
    drop function board_get, board_image, board_image_bytes, board_post_image,
      board_reply_image, board_update_image, admin_board_reply_image;
    alter table board_posts drop column image;
    alter table board_replies drop column image;
    set role anon;`);
  const { id: old } = await ask("board_post('기존 글','본문','',$1)", key);
  await ask("board_reply($1,'글자만','',$2)", old, key);
  await db.exec("reset role");
  await db.exec(sql("board-images"));
  assert.deepEqual(await definitions(), fresh);
  await db.exec("set role anon");
  const detail = id => ask("board_get($1,$2)", id, key);
  const image = (id, reply = null) => ask("board_image($1,$2)", id, reply);
  assert.equal((await detail(old)).post.has_image, false);
  assert.equal((await detail(old)).replies[0].has_image, false);
  assert.equal(await image(old), null);

  const post = data => ask("board_post_image('대금보','첫 본문','',$1,$2)", key, data);
  await fails("22023", post(null));
  assert.equal((await ask("board_list()")).total, 1);
  const { id } = await post(png);
  const update = (data, k = key) => ask("board_update_image($1,$2,'수정한 제목','수정한 본문',$3)", id, k, data);
  const reply = data => ask("board_reply_image($1,'댓글','운영자',$2,$3)", id, other, data);
  const staff = data => ask("admin_board_reply_image($1,'운영자 답변',$2)", id, data);
  const { id: r } = await reply(jpeg);
  await db.exec("reset role");
  await db.exec(sql("board-images")); // 첨부를 저장한 뒤 재실행해도 내용과 권한이 같아야 한다.
  assert.deepEqual((await db.query(sql("check-grants"))).rows, []);
  await db.exec("set role anon");
  const info = await detail(id);
  assert.equal(info.post.has_image, true);
  assert.equal(info.replies[0].has_image, true);
  assert.equal(info.replies[0].is_staff, false);
  assert.doesNotMatch(JSON.stringify([info, await ask("board_list()")]), /data:image|"image":|key_hash/);
  assert.deepEqual(await image(id), { image: png });
  assert.deepEqual(await image(id, r), { image: jpeg });
  assert.equal(await image(old, r), null);

  await fails("42501", update(null, other));
  await fails("42501", staff(png));
  await fails("42501", ask("board_image_bytes($1)", png));
  await fails("42501", db.query("select image from board_posts"));
  const wide = Buffer.from(png.split(",")[1], "base64");
  wide.writeUInt32BE(4097, 16);
  for (const bad of [null, "data:image/svg+xml;base64,AA==", "data:image/png;base64,!!",
    "data:image/png;base64," + wide.toString("base64"), jpeg.slice(0, -4),
    png.replace("png", "jpeg"), sizedJPEG(524289), png + "A".repeat(700000)]) {
    await fails("22023", reply(bad));
  }
  await fails("22023", update("invalid"));
  assert.deepEqual(await detail(id), info); // 실패한 요청은 본문·댓글 수·시각까지 되돌린다.
  await ask("board_update($1,$2,'글자만 수정','본문')", id, key);
  assert.deepEqual(await image(id), { image: png });
  const limit = sizedJPEG(524288);
  await update(limit);
  assert.ok((await image(id)).image === limit);
  await update(null);
  assert.equal(await image(id), null);
  assert.equal((await detail(id)).post.has_image, false);
  await update(png);

  await db.exec(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';`);
  await fails("42501", staff(png)); // 로그인만 한 계정
  await fails("42501", ask("board_image_bytes($1)", jpeg));
  await db.exec(`set request.jwt.claim.sub = '${uid}'`);
  await fails("22023", staff("invalid"));
  assert.equal((await detail(id)).post.replies, 1);
  const { id: s } = await staff(png);
  assert.ok((await detail(id)).replies.find(x => x.id === s).is_staff);
  await ask("admin_board_hide_reply($1,true,'확인 중')", s);
  assert.equal(await image(id, s), null);
  assert.deepEqual(Object.keys((await detail(id)).replies.find(x => x.id === s)).sort(), ["created_at", "hidden", "id"]);
  await ask("admin_board_hide_reply($1,false)", s);
  await ask("admin_board_set($1,true,'확인 중')", id);
  assert.equal(await image(id), null);
  assert.equal(await image(id, r), null);
  await fails("P0002", detail(id));
  await fails("P0002", reply(png));
  await fails("42501", update(null));
  await ask("admin_board_set($1,false)", id);
  await db.exec("reset role");
  assert.equal(await ask("count(*)::int from admin_log where action='board_reply'"), 1);
  const uploads = await ask("count(*)::int from board_log where what='image'");
  assert.equal(uploads, 5);
  await db.exec("set role anon");
  assert.deepEqual(await image(id, s), { image: png });
  for (let i = uploads; i < 30; i++) await update(jpeg);
  await fails("53400", update(png));
  assert.deepEqual(await image(id), { image: jpeg });
  await fails("42501", ask("board_reply_delete($1,$2)", r, key));
  await ask("board_reply_delete($1,$2)", r, other);
  assert.equal(await image(id, r), null);
  await ask("board_delete($1,$2)", id, key);
  assert.equal(await image(id), null);
  assert.equal(await image(id, s), null);
  await db.exec("reset role");
  assert.equal(await ask("count(*)::int from board_replies where post_id=$1", id), 0);
  await db.exec(sql("board-setup"));
  assert.deepEqual(await definitions(), fresh);
  console.log("게시판 이미지 통과 — 마이그레이션·재실행, 권한, 첨부·교체·삭제, 숨김, 크기·빈도 제한");
} finally {
  await db.close();
}
