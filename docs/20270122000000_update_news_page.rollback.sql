begin;
-- 20270122000000_update_news_page의 짝 되돌리기(SQL Editor 전용: 함수를 이전 본문으로 다시 정의하므로 승인형 workflow rollback 모드 대상 아님).
-- 화면은 먼저 되돌리지 않아도 된다: 새 함수가 없으면 화면이 옛 목록(최근 200개)으로 보인다. 이 파일은 새 쿼리 창(+)에서 실행한다.
-- 되돌리는 것: app_release_notes_put을 이전 본문으로, 새 함수 둘과 분류 칸(area)·그 검사 삭제, 기록 1행 삭제.
-- 남는 것: 보낸 소식·읽음·시작 날짜는 그대로. 분류는 기록 글에서 다시 정할 수 있는 값이라 지워도 잃는 것이 없다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20270122000000' and name = 'update_news_page') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('public.app_release_notes_put(jsonb,text)') and md5(prosrc) = 'fc8fea05dcfcc68fc4c9be5cae73c0b0')
     or to_regprocedure('private.app_update_news_area_sync(jsonb)') is null
     or to_regprocedure('public.app_update_news_page(text,text,timestamptz,uuid)') is null then
    raise exception 'UPDATE_NEWS_PAGE_ROLLBACK_BLOCKED: migration record or functions differ';
  end if;
end
$$;

create or replace function public.app_release_notes_put(p_notes jsonb, p_commit text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_auto integer;
begin
  if p_notes is null or pg_catalog.jsonb_typeof(p_notes) <> 'object' or (p_notes ->> 'schema') is distinct from '1'
     or pg_catalog.jsonb_typeof(p_notes -> 'notes') <> 'array'
     or pg_catalog.jsonb_array_length(p_notes -> 'notes') > 20000
     or pg_catalog.octet_length(p_notes::text) > 8000000 then
    raise exception using errcode = '22023', message = 'RELEASE_NOTES_SHAPE';
  end if;
  if p_commit is null or p_commit !~ '^[0-9a-f]{40}$' then
    raise exception using errcode = '22023', message = 'RELEASE_NOTES_COMMIT';
  end if;
  select r.notes into v_old from public.app_release_notes r where r.id = 1 for update;
  insert into public.app_release_notes (id, notes, commit_sha, updated_at)
  values (1, p_notes, p_commit, pg_catalog.now())
  on conflict (id) do update set notes = excluded.notes, commit_sha = excluded.commit_sha, updated_at = excluded.updated_at
    where public.app_release_notes.id = 1;
  v_auto := private.app_update_news_auto(v_old, p_notes);
  return pg_catalog.jsonb_build_object('ok', true, 'count', pg_catalog.jsonb_array_length(p_notes -> 'notes'), 'auto', v_auto);
end
$$;

drop function if exists public.app_update_news_page(text,text,timestamptz,uuid);
drop function if exists private.app_update_news_area_sync(jsonb);
alter table public.app_update_news drop constraint if exists app_update_news_area;
alter table public.app_update_news drop column if exists area;

delete from supabase_migrations.schema_migrations where version = '20270122000000' and name = 'update_news_page';
commit;
