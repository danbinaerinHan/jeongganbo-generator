-- 우물사이 게시판에 이미지 첨부 추가 (이미 board-setup.sql을 적용한 서버용)
-- server/schema.sql에서 그림에 필요한 변경과 권한만 떼어 냈다. 여러 번 실행해도 된다.
-- Supabase SQL Editor에서 전체 실행 후 server/check-grants.sql의 결과가 0행인지 확인한다.
begin;
set local lock_timeout = '5s';

-- 글·댓글이 이미 있는 서버에도 적용한다. NULL이면 첨부 없음.
alter table public.board_posts add column if not exists image bytea check (octet_length(image) <= 524288);
alter table public.board_replies add column if not exists image bytea check (octet_length(image) <= 524288);

create or replace function public.board_get(p_id text, p_key text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_ip text := public.caller_ip_hash();
  v_kh text := case when coalesce(p_key, '') = '' then null else public.hash_token(p_key) end;
  p    public.board_posts;
begin
  select * into p from public.board_posts where id = p_id;
  if not found then
    raise exception '없는 글입니다.' using errcode = 'P0002';
  end if;
  if p.hidden_at is not null then
    raise exception '운영자가 내린 글입니다. 사유: %', coalesce(p.hidden_reason, '—')
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'post', jsonb_build_object(
      'id', p.id, 'title', p.title, 'body', p.body, 'author', p.author,
      'has_image', p.image is not null,
      'author_tag', p.author_tag, 'mine', v_kh is not null and p.key_hash = v_kh,
      'votes', p.vote_count, 'replies', p.reply_count,
      'created_at', p.created_at, 'edited_at', p.edited_at,
      'voted', exists (select 1 from public.board_votes v
                        where v.post_id = p.id and v.ip_hash = v_ip)),
    'replies', coalesce((
      select jsonb_agg(
               case when r.hidden_at is null then
                 jsonb_build_object('id', r.id, 'body', r.body, 'author', r.author,
                                    'has_image', r.image is not null,
                                    'author_tag', r.author_tag, 'is_staff', r.is_staff,
                                    'mine', v_kh is not null and r.key_hash is not distinct from v_kh,
                                    'created_at', r.created_at)
               else
                 jsonb_build_object('id', r.id, 'hidden', true, 'created_at', r.created_at)
               end order by r.created_at)
        from public.board_replies r where r.post_id = p.id), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- 글·댓글에 그림 한 장. 본문과 같은 행이라 함께 저장·삭제되고 열쇠와 숨김 규칙도 같다.
-- 원래 RPC는 그대로 둔다. 특히 예전 클라이언트로 본문만 고쳐도 그림이 사라지지 않는다.
-- ---------------------------------------------------------------------------

-- 브라우저에서 다시 그린 정지 PNG/JPEG만 받는다. 주소·파일명은 저장하지 않는다.
-- 기존 글쓰기 한도와 별도로 교체까지 합쳐 한 IP에서 시간당 30장까지.
create or replace function public.board_image_bytes(p_image text)
returns bytea
language plpgsql
set search_path = public, extensions
as $$
declare
  b bytea;
  n integer;
  w integer;
  h integer;
  pos integer := 2;
  marker integer;
  seg integer;
  png boolean;
begin
  -- 512 KiB를 base64로 쓰면 최대 699052자. 디코딩하기 전에도 한도를 둔다.
  if p_image is null or octet_length(p_image) > 699052 + 23 then
    raise exception '이미지는 512KB 이내의 PNG 또는 JPEG여야 합니다.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('board_image:' || public.caller_ip_hash(), 0));
  perform public.board_throttle('image');
  png := left(p_image, 22) = 'data:image/png;base64,';
  if not png and left(p_image, 23) <> 'data:image/jpeg;base64,' then
    raise exception 'PNG 또는 JPEG 이미지를 선택해 주세요.' using errcode = '22023';
  end if;
  begin
    b := decode(substr(p_image, case when png then 23 else 24 end), 'base64');
  exception when invalid_parameter_value then
    raise exception '이미지 파일을 확인해 주세요.' using errcode = '22023';
  end;
  n := octet_length(b);
  if n > 524288 then
    raise exception '이미지는 512KB 이내의 PNG 또는 JPEG여야 합니다.' using errcode = '22023';
  end if;

  -- 크기는 가로·세로 각각 4096px 이내. PNG의 32비트 폭·높이는 상위 2바이트가 0이어야 한다.
  if png and n >= 57
     and substr(b, 1, 18) = decode('89504e470d0a1a0a0000000d494844520000', 'hex')
     and substr(b, 21, 2) = decode('0000', 'hex')
     and substr(b, n - 11) = decode('0000000049454e44ae426082', 'hex')
     and position(decode('49444154','hex') in b) > 0
     and position(decode('6163544c','hex') in b) = 0 then
    w := get_byte(b,18) * 256 + get_byte(b,19);
    h := get_byte(b,22) * 256 + get_byte(b,23);
  elsif not png and n >= 25 and substr(b, 1, 2) = decode('ffd8', 'hex')
     and substr(b, n - 1) = decode('ffd9', 'hex') then
    -- JPEG는 고정 위치가 없다. APP·양자화표 등을 건너뛰고 SOF에서 크기를 읽는다.
    for i in 1..128 loop
      exit when pos + 4 >= n or get_byte(b,pos) <> 255;
      marker := get_byte(b,pos + 1);
      seg := get_byte(b,pos + 2) * 256 + get_byte(b,pos + 3);
      exit when seg < 2 or pos + 2 + seg > n - 2;
      if marker in (192,193,194) and seg >= 11 then
        h := get_byte(b,pos + 5) * 256 + get_byte(b,pos + 6);
        w := get_byte(b,pos + 7) * 256 + get_byte(b,pos + 8);
        exit;
      end if;
      exit when marker in (217,218);
      pos := pos + 2 + seg;
    end loop;
  end if;
  if w is null or w not between 1 and 4096 or h not between 1 and 4096 then
    raise exception '이미지 형식과 크기를 확인해 주세요. 가로·세로 각각 4096픽셀까지 가능합니다.'
      using errcode = '22023';
  end if;
  return b;
end $$;

-- 목록과 상세에는 그림 본문을 싣지 않는다. 요청할 때마다 글과 댓글의 공개 상태를 확인한다.
create or replace function public.board_image(p_post text, p_reply bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  b bytea;
begin
  if p_reply is null then
    select image into b from public.board_posts where id = p_post and hidden_at is null;
  else
    select r.image into b
      from public.board_replies r join public.board_posts p on p.id = r.post_id
     where p.id = p_post and r.id = p_reply and p.hidden_at is null and r.hidden_at is null;
  end if;
  if b is null then return null; end if;
  return jsonb_build_object('image',
    case when get_byte(b,0) = 137 then 'data:image/png;base64,' else 'data:image/jpeg;base64,' end
    || replace(encode(b,'base64'), chr(10), ''));
end $$;

-- 한 RPC 안에서 원래의 권한·길이·빈도 검사를 거친 뒤 그림을 붙인다.
-- 그림 검사에서 멈추면 글·댓글과 통계, 운영 기록도 함께 취소된다.
create or replace function public.board_post_image(
  p_title text, p_body text, p_author text, p_key text, p_image text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  result jsonb := public.board_post(p_title, p_body, p_author, p_key);
begin
  update public.board_posts set image = public.board_image_bytes(p_image)
   where id = (result ->> 'id');
  return result;
end $$;

-- null은 기존 그림을 지우겠다는 뜻. 그림 변경이 없으면 원래 board_update를 쓴다.
create or replace function public.board_update_image(
  p_id text, p_key text, p_title text, p_body text, p_image text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  result jsonb := public.board_update(p_id, p_key, p_title, p_body);
begin
  update public.board_posts
     set image = case when p_image is not null then public.board_image_bytes(p_image) end
   where id = p_id;
  return result;
end $$;

create or replace function public.board_reply_image(
  p_post text, p_body text, p_author text, p_key text, p_image text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  result jsonb := public.board_reply(p_post, p_body, p_author, p_key);
begin
  update public.board_replies set image = public.board_image_bytes(p_image)
   where id = (result ->> 'id')::bigint;
  return result;
end $$;

create or replace function public.admin_board_reply_image(p_post text, p_body text, p_image text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  result jsonb;
begin
  perform public.require_admin();
  result := public.admin_board_reply(p_post, p_body);
  update public.board_replies set image = public.board_image_bytes(p_image)
   where id = (result ->> 'id')::bigint;
  return result;
end $$;

revoke all on function public.board_get(text, text)                          from public, anon, authenticated;
revoke all on function public.board_image_bytes(text) from public, anon, authenticated;
revoke all on function public.board_image(text, bigint) from public, anon, authenticated;
revoke all on function public.board_post_image(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.board_update_image(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.board_reply_image(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_board_reply_image(text, text, text) from public, anon, authenticated;
grant execute on function public.board_get(text, text)                        to anon, authenticated;
grant execute on function public.board_image(text, bigint) to anon, authenticated;
grant execute on function public.board_post_image(text, text, text, text, text) to anon, authenticated;
grant execute on function public.board_update_image(text, text, text, text, text) to anon, authenticated;
grant execute on function public.board_reply_image(text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_board_reply_image(text, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
