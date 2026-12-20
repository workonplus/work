begin;
-- 식물 기록 = 글·사진·영상 조각을 차례로 쌓은 것(요청 #4187, 설계 docs/design/plants.md '기록 조각' 절) — 순서를 담는 칸 하나.
-- 무엇: public.app_note_timeline에 빈 칸 1개 pieces jsonb(비어 있으면 옛 방식 = memo + photo_files 그대로).
--   모양: 조각 1~80개의 배열. {t:'text', text} · {t:'photo', id, memo?} · {t:'video', id, ms?, memo?}. id = 그 노트 첨부의 Drive 파일 번호. 전체 24KB까지.
--   memo·photo_files는 화면이 함께 채운다(백업·합치기·찾기 등 옛 칸을 읽는 곳이 그대로 맞게).
-- 권한: 표의 정책·RLS·기존 권한은 그대로. 새 칸은 이 표가 칸 단위 권한이라 로그인 사용자에게 그 칸 하나의 넣기·고치기만 준다(행 범위는 기존 주인만 정책).
-- 안 하는 것: 새 표·새 함수·트리거·정책 변경, anon·PUBLIC·service_role 권한, 기존 자료 변경(옮기지 않음), rtw_*.
-- 짝: docs/20261220110000_note_timeline_pieces.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220110000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261217030000' and name = 'note_timeline') <> 1
     or to_regclass('public.app_note_timeline') is null
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_note_timeline'))
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_note_timeline') and attname = 'pieces' and not attisdropped)
     or exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_note_timeline') and conname = 'app_note_timeline_pieces_check') then
    raise exception 'NOTE_TIMELINE_PIECES_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_note_timeline add column pieces jsonb;
alter table public.app_note_timeline add constraint app_note_timeline_pieces_check check (
  pieces is null or case when jsonb_typeof(pieces) = 'array'
    then jsonb_array_length(pieces) between 1 and 80 and octet_length(pieces::text) <= 24576
      and jsonb_array_length(jsonb_path_query_array(pieces, '$[*] ? ((@.t == "text" && @.text.type() == "string") || ((@.t == "photo" || @.t == "video") && @.id like_regex "^[A-Za-z0-9_-]{1,255}$"))')) = jsonb_array_length(pieces)
    else false end);

grant insert (pieces) on table public.app_note_timeline to authenticated;
grant update (pieces) on table public.app_note_timeline to authenticated;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.app_note_timeline'::regclass)
     or has_any_column_privilege('anon', 'public.app_note_timeline', 'select,insert,update,references')
     or has_any_column_privilege('service_role', 'public.app_note_timeline', 'select,insert,update,references')
     or has_table_privilege('authenticated', 'public.app_note_timeline', 'insert,update,delete,truncate,references,trigger')
     or has_column_privilege('authenticated', 'public.app_note_timeline', 'workspace_id', 'insert')
     or has_column_privilege('authenticated', 'public.app_note_timeline', 'note_id', 'update')
     or not has_column_privilege('authenticated', 'public.app_note_timeline', 'pieces', 'insert')
     or not has_column_privilege('authenticated', 'public.app_note_timeline', 'pieces', 'update')
     or (select count(*) from pg_policy where polrelid = 'public.app_note_timeline'::regclass) <> 1
     or (select count(*) from pg_trigger where tgrelid = 'public.app_note_timeline'::regclass and not tgisinternal) <> 1
     or (select count(*) from pg_constraint where conrelid = 'public.app_note_timeline'::regclass and conname = 'app_note_timeline_pieces_check') <> 1 then
    raise exception 'NOTE_TIMELINE_PIECES_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220110000', 'note_timeline_pieces', array['Plant record pieces (request 4187): nullable column app_note_timeline.pieces jsonb (ordered text/photo/video pieces, 1-80 items, 24KB, shape check); authenticated gets column insert/update on that column only; no policy, RLS, trigger, function or existing grant change, no anon, PUBLIC or service_role grant, no data change']);
commit;
