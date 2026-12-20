begin;
-- PLANTFIND ②(요청 #4187, 설계 docs/design/plants.md 4-5절): '이 식물 같은 사진' 물음 — 옛 원드라이브 사진 중 같은 식물로 보이는 것을 사람에게 묻고 답을 남긴다.
--   사진을 보고 고르는 일은 앱·서버가 하지 않는다(유료 AI 없음). 운영자가 따로 고른 결과를 SQL로 넣고, 화면은 묻고 답만 적는다.
-- 기존 표를 쓰지 않은 이유: app_photo_words는 낱말(30자)이 찾기에 걸리고, app_photo_word_skips는 '싫음' 하나뿐이며, 노트 metadata에 수백 장을 넣으면 식물 목록이 무거워진다.
--  1) public.app_plant_asks(새): 줄 하나 = (식물 노트, 원드라이브 사진) 물음 하나. score 0~1(클수록 확실), state ask(물음)·yes(맞음)·no(아님).
--     기본 키(note_id, item_key)라 같은 물음은 하나다 — 다시 넣을 때 on conflict do nothing이면 '아님'이라고 한 사진은 그대로 '아님'(다시 묻지 않음).
--     노트를 완전히 지우면 함께 사라진다(휴지통에 있는 동안은 그대로).
-- 권한: 새 표 1개만. authenticated: 작업공간 주인만(정책 둘: 읽기·고치기, 주인 확인은 질의마다 한 번 — 20261219060000_rls_owner_once의 함수) 읽기와 state 한 칸 고치기. 넣기·지우기 없음(화면이 물음을 만들지 못함).
--   anon·PUBLIC·service_role: 없음. 공유(app_collab_*)로 열리지 않는다.
-- 안 하는 것: 함수·트리거·기존 표·기존 자료 변경. 사진 이름·식물 이름은 이 표에 없다.
-- 짝 파일: docs/20261220130000_plant_asks.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220130000')
     or to_regclass('public.app_workspaces') is null
     or to_regclass('public.app_notes') is null
     or to_regclass('public.app_plant_asks') is not null
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_owner_workspaces()') and prosecdef) then
    raise exception 'PLANT_ASKS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_plant_asks (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  note_id uuid not null references public.app_notes(id) on delete cascade,
  item_key text not null,
  score real,
  state text not null default 'ask',
  created_at timestamptz not null default now(),
  constraint app_plant_asks_pkey primary key (note_id, item_key),
  constraint app_plant_asks_key_check check (char_length(item_key) between 1 and 300 and item_key !~ '[[:cntrl:][:space:]]'),
  constraint app_plant_asks_score_check check (score is null or (score >= 0 and score <= 1)),
  constraint app_plant_asks_state_check check (state in ('ask', 'yes', 'no'))
);

alter table public.app_plant_asks enable row level security;
revoke all on table public.app_plant_asks from public, anon, authenticated, service_role;

grant select on table public.app_plant_asks to authenticated;
grant update (state) on table public.app_plant_asks to authenticated;

create policy plant_asks_owner_read on public.app_plant_asks for select to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())));
create policy plant_asks_owner_answer on public.app_plant_asks for update to authenticated
  using (workspace_id = any (array(select private.app_my_owner_workspaces())))
  with check (workspace_id = any (array(select private.app_my_owner_workspaces())));

do $$
declare t regclass := 'public.app_plant_asks'::regclass;
begin
  if not (select relrowsecurity from pg_class where oid = t)
     or has_table_privilege('anon', t, 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('anon', t, 'select,insert,update,references')
     or has_table_privilege('service_role', t, 'select,insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('service_role', t, 'select,insert,update,references')
     or not has_table_privilege('authenticated', t, 'select')
     or has_table_privilege('authenticated', t, 'insert,update,delete,truncate,references,trigger')
     or has_any_column_privilege('authenticated', t, 'insert')
     or not has_column_privilege('authenticated', t, 'state', 'update')
     or has_column_privilege('authenticated', t, 'workspace_id', 'update')
     or has_column_privilege('authenticated', t, 'note_id', 'update')
     or has_column_privilege('authenticated', t, 'item_key', 'update')
     or has_column_privilege('authenticated', t, 'score', 'update')
     or (select count(*) from pg_policy where polrelid = t) <> 2
     or exists (select 1 from pg_policy where polrelid = t and not (polroles = array[to_regrole('authenticated')::oid])) then
    raise exception 'PLANT_ASKS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220130000', 'plant_asks', array['PLANTFIND 2 (#4187): app_plant_asks (note, onedrive photo key, score, state ask/yes/no), owner RLS read + state-only update, rows written by SQL only, no anon/PUBLIC/service_role']);
commit;
