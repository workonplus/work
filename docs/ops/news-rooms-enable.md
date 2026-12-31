# 정한 텔레그램 방 켜기 (이슈 #5430)

방 목록은 이 저장소에 두지 않는다. 커맨드센터가 프로젝트 문서의 목록을 아래 틀의 `('방번호','links',null)` 자리에 채워 운영에서만 돌리고, 채운 SQL은 저장소·PR·이슈·로그에 붙이지 않는다. 설계는 `docs/design/news-rooms.md`.


> 2026-12-31 사용자 결정(요청 #5420): 앱에 대화 사본을 두지 않으므로 방식은 `links`(기사 링크만)만 쓴다. `posts`로 켜지 않는다. 이미 `posts`인 방을 바꾸는 SQL은 [../design/tg-ai-off.md](../design/tg-ai-off.md) 7절.

## 값 채우는 법

| 칸 | 넣는 값 |
| --- | --- |
| 방번호 | 수집 폴더 이름 맨 앞 숫자 **그대로**(글자로). 서버의 `room_key`와 같은 값이다 — 앱 스크립트 `tgFeedRoomInfo`가 폴더 이름 `<방 번호>_<방 이름>`에서 앞 번호를 떼어 바꾸지 않고 보낸다. HMAC으로 바꾸는 것은 **보낸 사람 번호**뿐이고 방 번호에는 쓰지 않는다. 앞에 `-`나 `-100`이 붙어 있으면 그것까지 넣는다. |
| 방식 | `links` = 기사 링크만(언론·스크랩), `posts` = 올린 글까지(노조·단체·정당) |
| 단체 키 | 그 단체의 홈페이지 글을 이미 모으고 있으면 `supabase/functions/_shared/outside-catalog.ts`의 `key`(예: `'kctu'`), 없으면 `null`. 홈페이지 글과 겹침을 보는 데만 쓴다 |

## 차례

1. merge → DB `20270120000000_news_rooms` 적용 → Edge 네 개 배포가 끝난 뒤에 한다(승인형 workflow는 main에 있는 파일만 돌리므로 merge가 먼저다).
2. ③ 확인을 먼저 돌려 개수를 본다. `방 줄 없음`이 0이 아니면 그 방은 아직 텔레그램 소식 표에 방 줄이 없는 것이다(아래 '방 줄이 없을 때').
3. ② 켜기를 돌리고 ③을 다시 돌려 `켜짐`이 `목록`에서 거절·없음을 뺀 수와 같은지 본다.
4. 앱 스크립트 `TG_FEED_ROOMS`가 `*`이면 `TG_FEED_ROOMS_EXCLUDE`에, 목록이면 `TG_FEED_ROOMS`에 이 방들이 어떻게 적혀 있는지 본다. 매시 보내기에서 빠진 방은 켜도 글이 오지 않는다.
5. (2026-12-31 없앰) 수집함 사본을 두지 않아 `TG_ARCHIVE_ON`은 볼 필요가 없다. 새 글은 제목과 텔레그램 주소만 보인다.
6. `TG_SCRAP_ROOMS`(채널 스크랩)에 이미 있는 방은 켠 뒤 거기서 뺀다. 안 빼도 같은 기사는 한 줄이지만, 스크랩 쪽 몫은 방마다 하루 상한에 들지 않는다.

```sql
-- ② 켜기. 새 쿼리 창에서. 서버가 거절하는 방(1:1·종류 모름·가족 방·주소록 사람·채널 아닌 글까지)은 바꾸지 않는다.
begin;
set local lock_timeout = '5s';
with want(room_key, mode, source) as (
  values
    ('방번호','links',null)
), ws as (
  select f.workspace_id from public.app_operator_features f where f.feature = 'telegram'
)
update public.app_feed_rooms r
   set news_at = coalesce(r.news_at, now()), news_mode = w.mode, news_source = w.source::text, updated_at = now()
  from want w, ws
 where r.workspace_id = ws.workspace_id
   and (select count(*) from ws) = 1
   and r.room_key = w.room_key
   and w.mode in ('links', 'posts')
   and private.app_news_room_refused(r.workspace_id, r.room_key, r.chat_kind) is null
   and (w.mode = 'links' or (r.chat_kind = 'channel' and r.room_key ~ '^(-100)?[0-9]{5,20}$'));
commit;
```

```sql
-- ③ 확인. SELECT만, 개수만(방 이름·번호는 결과에 없음).
with want(room_key, mode, source) as (
  values
    ('방번호','links',null)
), ws as (
  select f.workspace_id from public.app_operator_features f where f.feature = 'telegram'
), x as (
  select w.mode, r.room_key, r.chat_kind, r.news_at, r.news_mode,
         case when r.room_key is not null then private.app_news_room_refused(r.workspace_id, r.room_key, r.chat_kind) end as why
    from want w cross join ws left join public.app_feed_rooms r on r.workspace_id = ws.workspace_id and r.room_key = w.room_key
)
select '목록' as item, count(*) as value from x
union all select '켜짐', count(*) from x where news_at is not null
union all select '켜짐 · 글까지', count(*) from x where news_at is not null and news_mode = 'posts'
union all select '방 줄 없음', count(*) from x where room_key is null
union all select '거절 · 1:1이거나 종류 모름', count(*) from x where why = 'KIND'
union all select '거절 · 가족 방', count(*) from x where why = 'FAMILY'
union all select '거절 · 주소록 사람', count(*) from x where why = 'PERSON'
union all select '거절 · 글까지는 채널만', count(*) from x where why is null and room_key is not null and mode = 'posts' and (chat_kind <> 'channel' or room_key !~ '^(-100)?[0-9]{5,20}$')
union all select '목록 밖에서 켜진 방', count(*) from public.app_feed_rooms r join ws on ws.workspace_id = r.workspace_id
   where r.news_at is not null and r.room_key not in (select room_key from want);
```

들어온 양 보기(개수만):

```sql
select f.news_mode, count(*) as rooms, sum(case when f.news_day = (now() at time zone 'Asia/Seoul')::date then f.news_links_n else 0 end) as links_today,
       sum(case when f.news_day = (now() at time zone 'Asia/Seoul')::date then f.news_posts_n else 0 end) as posts_today
  from public.app_feed_rooms f where f.news_at is not null group by f.news_mode;
select count(*) as posts, count(m.id) as with_body
  from public.app_outside_articles a
  left join public.app_tg_archive_messages m on m.workspace_id = a.tg_workspace_id and m.room_key = a.tg_room_key and m.message_id = a.tg_message_id and m.body is not null
 where a.tg_workspace_id is not null;
```

## 방 줄이 없을 때

방 줄은 그 방의 묶음이 매시 보내기로 한 번 들어오면 저절로 생긴다(#5448의 `app_feed_room_touch`, 종류까지 함께 적힘). 그래서 먼저 다음 매시 보내기를 기다린다. 그래도 줄이 없으면 매시 보내기에서 빠진 방인지 본 뒤(위 차례 4), CC가 **그 방이 채널인 것을 수집 폴더의 `room.json`에서 확인한 뒤에만** 한 줄 넣는다. 확인하지 못했으면 넣지 않는다(1:1 방을 채널로 적는 길이 되지 않게).

```sql
-- 방 줄 넣기(수집함에 이미 글이 있는 방만). 넣은 뒤 ②를 돌린다.
insert into public.app_feed_rooms (workspace_id, room_key, room_label, chat_kind)
select distinct on (m.room_key) m.workspace_id, m.room_key, m.room_label, 'channel'
  from public.app_tg_archive_messages m
  join public.app_operator_features f on f.workspace_id = m.workspace_id and f.feature = 'telegram'
 where m.room_key in ('방번호')
 order by m.room_key, m.message_id desc
on conflict (workspace_id, room_key) do nothing;
```

## 모두 끄기

이미 들어간 기사·글은 남는다.

```sql
update public.app_feed_rooms set news_at = null, news_mode = null, updated_at = now() where news_at is not null;
```
